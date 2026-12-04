// -- look ------------------------------------------------------------------------------------------
// -- recruiting: candidates on the map, searches, and how a pipeline is paid for ----------------------------------
// On a recruiting playbook (shape "roles") a market map is a map for one role and each row on it is a CANDIDATE: a
// person, with their own fit, their own checks against the role and their own reason to move. Rows are kept in a
// map's company fields: `company` is the person, `size` their title, `uses` where they work now. What a map's rows
// are is written on the map and comes with it as `rows` ("people" or "companies"); it is never worked out from what
// is on the map. A recruiting map of companies (the older kind, people named under each) is read as that.
const MAP_COMPANIES = { people: false, thing: 'company', things: 'companies', thingCap: 'Company', find: 'Find a company', gone: 'Hermes does not propose a dismissed company again.' }
const MAP_SALES = { ...MAP_COMPANIES, recruiting: false, reason: 'a reason to call', inPipe: ' in the pipeline' }
const MAP_ROLES = {
  ...MAP_COMPANIES, recruiting: true, reason: 'a reason to move', inPipe: ' already candidates',
  lens: { seg: 'Pools', pri: 'Priority', held: 'Works with' },
  how: { seg: 'Each ring is a pool of talent that would get a different pitch. The best fit sits in the middle.',
    pri: 'Further right is a better fit; higher up is a fresher reason to move. The top right is who to approach first.',
    held: 'Grouped by what each company’s people work with today.' },
  suggestAsk: here => 'Suggest two neighbouring pools of talent for' + here + ': who is in them, and why they would be worth mapping for this role. Do not add anything yet; I will say which.'
}
const CANDIDATE_ROW = 'Every row on this map is one candidate: `company` = their full name, `size` = their current title, `uses` = the company they work at now by name alone, '
  + '`location`, `segment` = their pool, `fit` 1 to 5 for the role, `why` = the evidence, `requirements` checked for that person, `signal` and `signal_date` = why they would move now, '
  + 'and `source` = the public page you found them on. No `people`, `domain` or headcount. Only people a source shows.'
const MAP_PEOPLE = {
  ...MAP_ROLES, people: true, thing: 'candidate', things: 'candidates', thingCap: 'Candidate', find: 'Find a candidate', gone: 'Hermes does not propose a dismissed candidate again.',
  inPipe: ' in your pipeline',
  lens: { seg: 'Pools', pri: 'Priority', held: 'Employer' },
  how: { seg: 'Each dot is a candidate, and each ring a pool that would get a different pitch. The best fit sits in the middle.',
    pri: 'Each dot is a candidate. Further right is a better fit; higher up is a fresher reason to move. The top right is who to approach first.',
    held: 'Each dot is a candidate, grouped by where they work now.' },
  // What the buttons on a candidate ask for. The page's own requests speak of companies and their buyers.
  draftAsk: (here, names) => (names.length === 1
    ? 'Draft a first approach to ' + names[0] + ', a candidate on' + here + ', about the role. Lead with why they in particular fit it, from the evidence on the map, and with their reason to move if the map has one. Show me the draft. Do not send anything.'
    : 'Draft a first approach about the role to each of these candidates on' + here + ', each leading with why that person fits and their own reason to move: ' + names.join(', ') + '. Show me the drafts. Do not send anything.'),
  moreAsk: (here, room, names) => 'Find up to ' + room + ' more ' + (room === 'one' ? 'candidate' : 'candidates') + ' like ' + names + ' for' + here + '. ' + CANDIDATE_ROW
    + ' Keep to what the role needs and check each person against it with the evidence. Add them to the map, then tell me who you added and why.',
  growAsk: (here, room, pool) => 'Find up to ' + room + ' more ' + (room === 'one' ? 'candidate' : 'candidates') + ' for the “' + pool + '” pool of' + here + '. ' + CANDIDATE_ROW
    + ' Keep to what the role needs and check each person against it with the evidence. Add them to the map, then tell me who you added and why.',
  requireAsk: (here, text) => 'Add this to what the role needs on' + here + ' and check every candidate on it against it, with the evidence: ' + text
}
/** What a map's rows are, as it says itself: 'people', 'companies', or '' on a pipeline that is not recruiting. */
const rowsOf = market => String((market && (market.rows || (market.numbers && market.numbers.rows))) || '')
const mapWords = (shape, market) => (shape !== 'roles' ? MAP_SALES : rowsOf(market) === 'people' ? MAP_PEOPLE : MAP_ROLES)

/** What Hermes is asked for when a new map is started on a recruiting pipeline: the candidates for the role described.
    `search`: the search the map is for, if the person chose one. `web` false: only the people named in the request. */
const roleMapAsk = (said, search, web) => 'Map the candidates for a role I am recruiting for, and keep it on the desk as a map of its own: ' + said
  + (search ? ' It is for my search “' + search + '”: pass search="' + search.replace(/"/g, '') + '" to gtm_market(action="define") so its candidates join that search, name the map after it, and save the role'
    : ' Name the map after the role, and save the role')
  + ' and who fits it as the map\'s brief, written so the hiring manager could read it. Set the requirements from what the role needs: '
  + 'what someone must have done, the level, the place, and anything that rules a person out. Split the candidates into pools that would each get a different pitch. '
  + (web === false ? 'Put on the map ONLY the people I have named above, from what I have said about them: do not search the web, and do not add anyone else. '
    : 'Then find real people who could fill it, from public sources. ') + CANDIDATE_ROW + ' '
  + (web === false ? 'Give `source` as "my notes", and use only what I have told you about each person. ' : 'Never invent a person, a title or an employer. ') + 'Tell me when it is on the desk.'

// How the pipeline the page is showing is paid for, as the desk's state last said (a recruiting pipeline is
// "contingent", a fee for each placement, or "contract", by the hour and billed each month; any other has none).
const $paidHow = atom({})                   // by pipeline id
const pipeKey = pipe => (pipe === '' || pipe === null || pipe === undefined || pipe === 'main' ? 'main' : String(pipe))
const billingNow = () => $paidHow.get()[pipeKey($pipe.get())] || {}
/** On a contract pipeline no fee is shown or asked for anywhere but the money tab. `from`: the desk's state where the
    caller has it (a card in a chat is about its own pipeline, which need not be the one the page is showing). */
const noFees = from => ((from && from.billing) || billingNow()).type === 'contract'
const FEE_FACTS = ['fee_type', 'fee_pct', 'target_base', 'rate', 'hours', 'openings']        // what the recruiting playbook keeps on a search about money
// One key for a search however it is typed, as the desk has it (`store.group_key`): "Staff Backend · Northwind" and
// "staff backend - northwind" are one search, counted once.
const groupName = text => String(text || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** How many seats a search is hiring for, and how many it still has to fill (none once it is done or closed). */
const openingsOf = group => Math.max(1, Math.round(Number(((group || {}).fields || {}).openings) || 1))
const seatsLeft = group => (group.status === 'done' || group.status === 'closed' ? 0 : Math.max(0, openingsOf(group) - (group.won || 0)))
const SEATS = {}                            // by pipeline: the seats left in each search, wherever that is not one
/** What a list of open records has in play. On a contingent recruiting pipeline a search's fee counts once for each
    seat still to fill, however many candidates are in it (the desk adds its own totals up the same way: `store.once`).
    This is for the sums the page makes itself: the board's columns and Today's stages. */
function inPlay(deals, from) {
  const list = deals || []
  if (((from && from.billing) || billingNow()).type !== 'contingent') return list.reduce((sum, deal) => sum + (deal.value || 0), 0)
  const fees = new Map(), seats = SEATS[pipeKey(from && from.pipeline !== undefined ? from.pipeline : $pipe.get())] || {}
  let alone = 0
  for (const deal of list) {
    const search = groupName(deal.group)
    if (!search || (deal.status && deal.status !== 'open')) alone += deal.value || 0       // placed or passed: each was paid for, a plain sum
    else fees.set(search, (fees.get(search) || []).concat([deal.value || 0]))
  }
  for (const [search, mine] of fees) alone += mine.sort((a, b) => b - a).slice(0, Object.hasOwn(seats, search) ? seats[search] : 1).reduce((sum, fee) => sum + fee, 0)
  return alone
}
/** What some OPEN records have in play, a stage at a time, as a Map from stage id to amount. On a contingent recruiting
    pipeline a search counts once, in the stage of its furthest-along candidate (the next seat's in the stage of the
    next furthest), so the whole board's open columns add up to the number at the head of the page and a search with people at three
    stages is not counted three times (the desk does the same for the funnel: `store.by_stage`). On any other pipeline a
    stage is the plain sum of what is in it. */
function stageSums(deals, from) {
  const list = (deals || []).filter(deal => !deal.status || deal.status === 'open'), out = new Map()
  const add = (stage, amount) => out.set(stage, (out.get(stage) || 0) + (amount || 0))
  if (((from && from.billing) || billingNow()).type !== 'contingent') { list.forEach(deal => add(deal.stage, deal.value)); return out }
  const seats = SEATS[pipeKey(from && from.pipeline !== undefined ? from.pipeline : $pipe.get())] || {}
  const order = new Map((((from && from.playbook) || {}).stages || []).map((stage, index) => [stage.id, index]))
  const far = deal => (order.has(deal.stage) ? order.get(deal.stage) : -1)
  const searches = new Map()
  for (const deal of list) {
    const search = groupName(deal.group)
    if (!search) add(deal.stage, deal.value)
    else searches.set(search, (searches.get(search) || []).concat([deal]))
  }
  for (const [search, mine] of searches) {
    const take = Math.max(0, Math.min(mine.length, Object.hasOwn(seats, search) ? seats[search] : 1))
    const fees = mine.map(deal => deal.value || 0).sort((a, b) => b - a).slice(0, take)
    mine.map((deal, index) => [deal, index]).sort((a, b) => far(b[0]) - far(a[0]) || a[1] - b[1]).slice(0, take).forEach((pair, index) => add(pair[0].stage, fees[index]))
  }
  return out
}
const AMOUNT = /(^|_)value$/
function withoutFees(node, depth) {
  if (Array.isArray(node)) return node.map(item => withoutFees(item, depth + 1))
  if (!node || typeof node !== 'object' || depth > 5) return node
  const out = {}
  for (const key of Object.keys(node)) out[key] = AMOUNT.test(key) && typeof node[key] === 'number' ? 0 : withoutFees(node[key], depth + 1)
  return out
}
const MONEY_SIDE = /^\/(client|cash|production|pipeline\/billing)(\/|\?|$)/        // a client's billing and the money tab's own requests
/** Every answer the page is given passes through here. It notes how the pipeline is paid for and the seats its
    searches have left, and for a contract pipeline leaves every fee out of what the page sees (a fee that is on a
    record from before the pipeline was contract work then shows nowhere: not on the board, the record or the data
    table). What the money tab reads (`cash`) and a client's own billing are left as they are. */
function seenAnswer(path, pipe, answer) {
  if (!answer || typeof answer !== 'object') return answer
  const key = pipeKey(pipe), state = /^\/state(\?|$)/.test(path)
  if (state) {
    $paidHow.set({ ...$paidHow.get(), [key]: answer.billing || {} })
    if (Array.isArray(answer.groups)) SEATS[key] = Object.fromEntries(answer.groups.map(group => [groupName(group.name), seatsLeft(group)]).filter(pair => pair[1] !== 1))
  }
  if (($paidHow.get()[key] || {}).type !== 'contract' || MONEY_SIDE.test(path)) return answer
  if (!state) return withoutFees(answer, 0)
  const out = { ...answer }
  for (const side of ['deals', 'totals', 'flow', 'groups', 'companies', 'clients']) if (answer[side]) out[side] = withoutFees(answer[side], 0)
  // A record is not billed itself on contract work. One placed before the pipeline was contract work is: where there is
  // such a placement, or an invoice on any record here, the page keeps the place they are billed and paid.
  if (answer.playbook && !(answer.billing || {}).record_billing) out.playbook = { ...answer.playbook, billing: 'none' }
  return out
}

/** In the form that starts a new map on a recruiting pipeline: which search it is for, and whether to look for more people. */
function MapFor({ value, onChange, web, onWeb }) {
  const state = useDesk().data
  const rows = ((state && state.groups) || []).filter(row => row.status === 'open' || row.status === 'hold')
  const known = rows.some(row => row.name === value)
  return h('div', { className: 'stoa-mapfor' },
    rows.length ? h('label', null, h('span', { className: 'stoa-sub' }, 'Which search is it for?'),
      h('select', { className: 'stoa-select', value: known ? value : '', onChange: event => onChange(event.target.value) },
        h('option', { value: '' }, 'A new search, named after the role'),
        rows.map(row => h('option', { key: row.name, value: row.name }, row.name + (row.client && !row.name.toLowerCase().includes(row.client.toLowerCase()) ? '  ·  ' + row.client : ''))))) : null,
    h('label', { className: 'stoa-mapweb' }, h('input', { type: 'checkbox', checked: web !== false, onChange: event => onWeb(event.target.checked) }),
      h('span', null, 'Look for more candidates'), h('span', { className: 'stoa-sub' }, web !== false ? 'Each one found comes with the public page they were found on.' : 'Hermes is asked to put only the people you name above on the map.')))
}

/** At the head of a candidate map: the search its candidates join when they are added to the pipeline, and a way to
    point the map at another. Left alone, it is the search named after the map, which the first one added opens. */
function MapSearch({ market }) {
  const pipe = useContext(InPipe)
  const state = useDesk(pipe).data
  const [busy, setBusy] = useState(false)
  if (rowsOf(market) !== 'people' || !state) return null
  const groups = state.groups || [], goes = market.search || market.name
  const now = groups.find(group => groupName(group.name) === groupName(goes))
  const own = groupName(goes) === groupName(market.name)
  const set = search => {
    setBusy(true)
    rest('/market/' + encodeURIComponent(market.id) + '/search', { method: 'POST', body: { search }, ...inPipe(pipe) })
      .then(() => refresh()).catch(error => host.notifyError(error, 'Not changed')).then(() => setBusy(false))
  }
  return h('div', { className: 'stoa-mapsearch' },
    h('span', { className: 'stoa-eyebrow' }, cap(state.playbook.terms.group)),
    h('span', null, 'Candidates added from this map join'),
    h('select', { className: 'stoa-select', value: own ? '' : goes, disabled: busy, 'aria-label': 'The search this map’s candidates join', onChange: event => set(event.target.value) },
      h('option', { value: '' }, '“' + market.name + '”' + (own && !now ? '  ·  opened by the first one added' : '')),
      groups.filter(group => groupName(group.name) !== groupName(market.name)).map(group => h('option', { key: group.name, value: group.name },
        group.name + (group.client && !group.name.toLowerCase().includes(group.client.toLowerCase()) ? '  ·  ' + group.client : '') + (group.status === 'open' ? '' : '  ·  ' + group.status_label.toLowerCase())))),
    now ? h('span', { className: 'stoa-sub' }, now.client ? 'for ' + now.client : 'no client on it yet') : null)
}

/** Interactive requirement list in the target dossier: 1-click verify/unverify toggle + inline note editing + rescoring. */
function DossierRequirements({ c, market, pipe, onVerifyCell, title }) {
  const [busyKey, setBusyKey] = useState('')
  const [noteFor, setNoteFor] = useState('')
  const [noteVal, setNoteVal] = useState('')
  useEffect(() => { setNoteFor(''); setBusyKey('') }, [c.id])
  const existing = new Map((c.requirements || []).map(req => [req.label, req]))
  const allLabels = []
  const seen = new Set()
  for (const label of (market.requirements || (market.rates || []).map(r => r.label) || [])) {
    if (!seen.has(label)) { seen.add(label); allLabels.push(label) }
  }
  for (const req of (c.requirements || [])) {
    if (!seen.has(req.label)) { seen.add(req.label); allLabels.push(req.label) }
  }
  if (!allLabels.length) return null

  const updateReq = async (label, value, okMsg) => {
    setBusyKey(label)
    try {
      const res = await rest('/target/' + encodeURIComponent(c.id) + '/edit', { method: 'POST', body: { requirements: { [label]: value } }, ...inPipe(pipe) })
      if (res && res.ok === false) throw new Error(res.error || 'Not updated')
      refresh(); setNoteFor('')
      if (okMsg) host.notify({ kind: 'success', message: okMsg })
    } catch (error) { host.notifyError(error, 'Not saved') }
    setBusyKey('')
  }

  return [
    h('div', { key: 'h', className: 'stoa-sechead', style: { padding: '0 0 6px' } }, h('span', { className: 'stoa-eyebrow' }, title)),
    ...allLabels.map(label => {
      const req = existing.get(label)
      const shown = Boolean(req && req.shown)
      const checked = Boolean(req)
      const evidence = (req && req.evidence) || ''
      const editingNote = noteFor === label
      const busy = busyKey === label
      return h('div', { key: label, className: 'stoa-mapreq', 'data-on': shown ? '1' : '0' },
        h('button', {
          type: 'button',
          className: 'sd-req-badge sd-req-toggle',
          disabled: busy,
          'aria-pressed': shown,
          title: shown ? 'Click to mark not shown & rescore' : 'Click to mark verified & rescore',
          'aria-label': label + ': ' + (shown ? 'Verified — click to unverify' : 'Not shown — click to verify'),
          onClick: () => updateReq(label, shown ? false : (evidence || true))
        }, shown ? '✓' : checked ? '—' : '·'),
        h('span', null,
          h('b', null, label),
          editingNote
            ? h('form', { className: 'sd-req-evform', onSubmit: ev => { ev.preventDefault(); updateReq(label, noteVal.trim() ? noteVal.trim() : (shown ? true : false), 'Evidence updated.') } },
              h('input', { className: 'stoa-field', autoFocus: true, maxLength: 240, value: noteVal, placeholder: 'Evidence quote or note (leave empty to clear)',
                onChange: ev => setNoteVal(ev.target.value), onKeyDown: ev => { if (ev.key === 'Escape') setNoteFor('') } }),
              h('button', { type: 'submit', className: 'stoa-btn', style: { height: 26, padding: '0 8px', fontSize: 11.5 }, disabled: busy }, 'Save'),
              h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'quiet', style: { height: 26, padding: '0 7px', fontSize: 11.5 }, onClick: () => setNoteFor('') }, 'Cancel'))
            : h('span', { className: 'stoa-sub', style: { display: 'block' } },
              shown ? (evidence || 'Shown; source on map') : (checked ? 'No evidence found' : 'Not checked yet')),
          !editingNote ? h('div', { className: 'sd-req-acts' },
            h('button', { type: 'button', className: 'sd-req-verify', 'data-quiet': '1',
              onClick: () => { setNoteFor(label); setNoteVal(evidence) } }, evidence ? 'Edit note' : '+ Evidence'),
            !shown && onVerifyCell ? h('button', { type: 'button', className: 'sd-req-verify', onClick: () => onVerifyCell(c, label) }, 'Ask Stoa to verify') : null) : null))
    })
  ]
}

/** Inline dossier editor for any company or candidate on the map: modifies facts directly and triggers instant rescore. */
function TargetEditForm({ c, market, shape, who, pipe, peopleMap, onDone }) {
  const segList = []
  const seenSeg = new Set()
  for (const s of (market.defined_segments || market.segments || [])) {
    if (s.name && !seenSeg.has(s.name)) { seenSeg.add(s.name); segList.push(s.name) }
  }
  if (c.segment && !seenSeg.has(c.segment)) segList.push(c.segment)

  const [v, setV] = useState({
    company: c.company || '',
    segment: c.segment || segList[0] || '',
    fitVal: c.fit_set ? String(c.fit || 3) : 'auto',
    size: c.size || '',
    uses: c.uses || '',
    domain: c.domain || '',
    location: c.location || '',
    buyerName: (c.buyer && c.buyer.name) || '',
    buyerTitle: (c.buyer && c.buyer.title) || '',
    why: c.why || '',
    signal: c.signal || '',
    signal_date: c.signal_date || '',
    source: c.source || ''
  })
  const [busy, setBusy] = useState(false)
  const set = key => ev => setV(now => ({ ...now, [key]: ev.target.value }))
  const field = (labelText, key, opts = {}) => h('label', { 'data-wide': opts.wide ? '1' : '0' },
    h('small', { className: 'stoa-eyebrow' }, labelText),
    opts.area
      ? h('textarea', { className: 'stoa-field sd-m-area', rows: 2, value: v[key], placeholder: opts.placeholder || '', onChange: set(key) })
      : h('input', { className: 'stoa-field', type: opts.type || 'text', value: v[key], placeholder: opts.placeholder || '', onChange: set(key) }))

  const submit = async ev => {
    ev.preventDefault()
    if (!v.company.trim()) return
    setBusy(true)
    const body = {
      company: v.company.trim(),
      segment: v.segment,
      size: v.size.trim(),
      uses: v.uses.trim(),
      location: v.location.trim(),
      why: v.why.trim(),
      signal: v.signal.trim(),
      signal_date: v.signal.trim() ? v.signal_date : '',
      source: v.source.trim(),
      ...(v.fitVal === 'auto' ? { fit_mode: 'auto' } : { fit: Number(v.fitVal) })
    }
    if (!peopleMap) {
      body.domain = v.domain.trim()
      body.buyer = { name: v.buyerName.trim(), title: v.buyerTitle.trim() }
    }
    try {
      const res = await rest('/target/' + encodeURIComponent(c.id) + '/edit', { method: 'POST', body, ...inPipe(pipe) })
      if (res && res.ok === false) throw new Error(res.error || 'Not saved')
      refresh()
      host.notify({ kind: 'success', message: 'Saved & rescored ' + v.company.trim() + '.' })
      onDone()
    } catch (error) { host.notifyError(error, 'Not saved') }
    setBusy(false)
  }

  return h('form', { className: 'stoa-form sd-target-edit', onSubmit: submit },
    field(peopleMap ? 'Candidate name' : 'Company', 'company', { wide: true }),
    h('label', null,
      h('small', { className: 'stoa-eyebrow' }, peopleMap ? 'Pool' : 'Segment'),
      h('select', { className: 'stoa-field', value: v.segment, onChange: set('segment') },
        segList.map(name => h('option', { key: name, value: name }, name)))),
    h('label', null,
      h('small', { className: 'stoa-eyebrow' }, 'Fit & scoring'),
      h('select', { className: 'stoa-field', value: v.fitVal, onChange: set('fitVal') },
        h('option', { value: 'auto' }, 'Auto from brief'),
        h('option', { value: '5' }, '5 · Strong (100)'),
        h('option', { value: '4' }, '4 · Good (80)'),
        h('option', { value: '3' }, '3 · Okay (60)'),
        h('option', { value: '2' }, '2 · Weak (40)'),
        h('option', { value: '1' }, '1 · Poor (20)'))),
    field(peopleMap ? 'Title' : 'Headcount / size', 'size', { placeholder: peopleMap ? 'VP Operations' : '150 people' }),
    field(peopleMap ? 'Works at' : (shape === 'roles' ? 'Works with' : 'Uses today'), 'uses', { placeholder: peopleMap ? 'Current company' : 'Spreadsheets, Cvent…' }),
    !peopleMap ? field('Website domain', 'domain', { placeholder: 'company.com' }) : null,
    field('Location', 'location', { placeholder: 'City, State' }),
    !peopleMap ? field((who && who.Cap ? who.Cap : 'Buyer') + ' name', 'buyerName') : null,
    !peopleMap ? field((who && who.Cap ? who.Cap : 'Buyer') + ' title', 'buyerTitle') : null,
    field(peopleMap ? 'Why they fit the role' : 'Why they fit', 'why', { wide: true, area: true }),
    field(peopleMap ? 'Reason to move' : 'Buying signal', 'signal', { wide: true, placeholder: 'Hiring compliance team, Series B…' }),
    field('Signal date', 'signal_date', { type: 'date' }),
    field('Source', 'source', { placeholder: 'https://… or note' }),
    h('div', { className: 'stoa-btns', style: { gridColumn: '1 / -1', marginTop: 4 } },
      h(Btn, { type: 'submit', kind: 'primary', disabled: busy || !v.company.trim() }, busy ? 'Saving…' : 'Save & rescore'),
      h(Btn, { kind: 'quiet', onClick: onDone }, 'Cancel')))
}

/** The panel beside a candidate map for the one candidate picked. The panel for a company offers to look up a buyer
    there (a paid lookup, which on a person's name finds nothing and costs a credit) and has no place for a title or
    an employer. `actions` are the map's own buttons for the row. */
function MapPerson({ c, market, pipe, busy, actions, open, move, close, onVerifyCell, onResetFit }) {
  const [editing, setEditing] = useState(false)
  useEffect(() => { setEditing(false) }, [c.id])
  const fact = (label, value, link) => (value ? h('div', { key: label, style: { gridColumn: '1 / -1' } }, h('small', { className: 'stoa-eyebrow' }, label),
    link ? h('a', { className: 'stoa-alink', href: value, target: '_blank', rel: 'noreferrer', style: { display: 'block', overflowWrap: 'anywhere' } }, bareLink(value))
      : h('span', { style: { overflowWrap: 'anywhere' } }, value)) : null)
  const head = text => h('div', { className: 'stoa-sechead', style: { padding: '0 0 6px' } }, h('span', { className: 'stoa-eyebrow' }, text))
  return h('div', { className: 'stoa-mapperson' },
    h('div', { className: 'sd-dossier-head' },
      h('div', { className: 'stoa-eyebrow' }, c.segment + (c.also ? ' · also fits ' + c.also : '')),
      h('button', { type: 'button', className: 'sd-dossier-editbtn', onClick: () => setEditing(!editing) }, editing ? 'Done' : 'Edit')),
    h('div', { className: 'stoa-maph' }, c.company),
    editing
      ? h(TargetEditForm, { c, market, shape: 'roles', who: null, pipe, peopleMap: true, onDone: () => setEditing(false) })
      : [
        h('div', { key: 'sub1', className: 'stoa-sub' }, [c.size, c.uses ? 'at ' + c.uses : ''].filter(Boolean).join(' ') || 'Title and employer not known'),
        c.location ? h('div', { key: 'loc', className: 'stoa-sub' }, c.location) : null,
        h('div', { key: 'chips', className: 'stoa-chips' },
          c.status === 'tracked' ? h(Chip, { tone: 'good' }, 'in your pipeline') : c.fresh ? h(Chip, { tone: 'warn' }, 'new') : h(Chip, null, 'on the map'),
          c.signal ? h(Chip, { tone: 'warn', wrap: true }, c.signal) : null,
          c.signal ? h('span', { className: 'stoa-sub' }, agoWords(c.days) || 'no date on it') : null),
        h('div', { key: 'score', className: 'stoa-mapscore' },
          h('div', { className: 'sd-dossier-fitline' },
            h('span', { className: 'stoa-eyebrow' }, c.weighed ? 'Fit, by your weights' : c.fit_set ? 'Fit, pinned by hand' : 'Fit for the role'),
            c.fit_set && !c.weighed && onResetFit ? h('button', { type: 'button', className: 'sd-req-verify', onClick: onResetFit }, 'Reset to auto') : null),
          h('b', null, c.score), h(Fit, { value: squaresOf(c.score) })),
        c.why ? h('p', { key: 'why', style: { margin: '10px 0' } }, c.why) : null,
        h('div', { key: 'acts', className: 'stoa-btns' }, open ? h(Btn, { kind: 'primary', onClick: open }, 'Open the record') : null, actions),
        h(DossierRequirements, { key: 'reqs', c, market, pipe, onVerifyCell, title: 'Against the role' }),
        h('div', { key: 'fh', className: 'stoa-sechead', style: { padding: '0 0 6px' } }, h('span', { className: 'stoa-eyebrow' }, 'About them')),
        h('div', { key: 'facts', className: 'stoa-facts', style: { marginTop: 0, paddingTop: 0, borderTop: 0 } },
          fact('Title', c.size || 'Not known'), fact('Works at', c.uses || 'Not known'), fact('Based', c.location),
          /^https?:\/\//.test(c.source || '') ? fact('Found on', c.source, true) : fact('Found on', c.source)),
        c.status !== 'tracked' && market.segments.length > 1 ? [head('Adjust'), h('select', { key: 'move', className: 'stoa-select', value: c.segment, disabled: busy, 'aria-label': 'Move to another pool',
          onChange: event => move(event.target.value) }, market.segments.map(segment => h('option', { key: segment.name, value: segment.name }, (segment.name === c.segment ? 'In ' : 'Move to ') + segment.name)))] : null
      ],
    h('div', { className: 'stoa-btns' }, h(Btn, { kind: 'quiet', onClick: close }, 'Close')))
}

const BILLING_KINDS = [
  ['contingent', 'Contingent', 'A fee for each placement, a share of the salary. The pipeline counts in money: what is in play, what was placed.'],
  ['contract', 'Contract', 'Paid by the hour by one company, on any number of searches, and billed each month. The pipeline counts candidates; the money is on the Production tab only.']]

/** At the head of the Pipeline tab on a recruiting pipeline: one line on how it is paid for, and the form that changes
    it. A contract needs the company, the hourly rate and the hours a week: the Production tab bills from them. */
function Billing({ state }) {
  const billing = state.billing || {}
  const [open, setOpen] = useState(false)
  const [v, setV] = useState(null)
  const [busy, setBusy] = useState(false)
  if (!billing.type) return null
  const hourly = billing.type === 'contract', pb = state.playbook
  const start = () => { setV({ type: billing.type, client: billing.client || '', rate: billing.rate ? String(billing.rate) : '', hours: billing.hours_week ? String(billing.hours_week) : '',
    pct: billing.fee_pct ? String(billing.fee_pct) : '', from: billing.start || '', moved: false, clear: false }); setOpen(true) }
  const line = h('div', { className: 'stoa-billing' },
    h('span', { className: 'stoa-eyebrow' }, 'Billing'), h('b', null, hourly ? 'Contract' : 'Contingent'),
    hourly ? (billing.client ? h('span', null, 'with ' + billing.client) : null) : billing.fee_pct ? h('span', null, billing.fee_pct + '% of salary') : null,
    h('span', { className: 'stoa-sub' }, hourly ? 'Paid by the hour and billed each month. This side counts ' + pb.terms.deals + '; the hours and the bills are on the Production tab.'
      : 'A fee for each placement. What is in play counts each ' + pb.terms.group + ' once, for each opening left.'),
    billing.fixed || open ? null : h(Btn, { kind: 'quiet', onClick: start }, 'Change'))
  if (!open || !v) return line
  const set = key => event => setV({ ...v, [key]: event.target.value })
  const contract = v.type === 'contract'
  const ready = contract ? v.client.trim() && Number(v.rate) > 0 && Number(v.hours) > 0 : true
  const carried = billing.fees_kept || 0          // fees in the file, which a contract pipeline neither counts nor shows
  const save = () => {
    setBusy(true)
    rest('/pipeline/billing', { method: 'POST', body: { type: v.type, client: v.client.trim(), rate: Number(v.rate) || 0, hours_week: Number(v.hours) || 0, ...(v.moved && v.from ? { start: v.from } : {}), fee_pct: Number(v.pct) || 0, clear_fees: contract && v.clear } })
      .then(() => { setOpen(false); refresh() }).catch(error => host.notifyError(error, 'Not saved')).then(() => setBusy(false))
  }
  return h('div', null, line, h('div', { className: 'stoa-box stoa-payform' },
    h('div', { className: 'stoa-eyebrow' }, 'How this pipeline is paid for'),
    h('div', { className: 'stoa-billkinds' }, BILLING_KINDS.map(([id, title, words]) => h('button', { type: 'button', key: id, className: 'stoa-billkind', 'aria-pressed': v.type === id, 'data-on': v.type === id ? '1' : '0', onClick: () => setV({ ...v, type: id }) },
      h('b', null, title), h('span', { className: 'stoa-sub' }, words)))),
    contract ? h('div', { className: 'stoa-form' },
      h(Field, { label: 'The company the contract is with', value: v.client, onChange: set('client') }),
      h(Field, { label: 'Hourly rate, ' + (pb.currency || 'USD'), type: 'number', min: 0, value: v.rate, onChange: set('rate') }),
      h(Field, { label: 'Hours a week', type: 'number', min: 1, max: 80, value: v.hours, onChange: set('hours') }),
      h(Field, { label: 'Billed from the month of', type: 'month', value: v.from, onChange: event => setV({ ...v, from: event.target.value, moved: true }) }))
      : h('div', { className: 'stoa-form' }, h(Field, { label: 'Your usual fee, % of salary (optional)', type: 'number', min: 0, max: 100, value: v.pct, onChange: set('pct') })),
    h('p', { className: 'stoa-sub', style: { margin: '8px 0 0' } }, contract
      ? 'Each month that ends is put on the Production tab to bill: the rate times that month’s hours (the hours a week, over its working days), which you can correct before you record the invoice. A month that is not over shows there as the month in progress. Leave the month empty to start with this one; a company you already bill by the hour keeps the month it started. No fee is asked for or shown on a ' + pb.terms.deal + ' here.'
      : 'Give a ' + pb.terms.group + ' the fee each ' + pb.terms.deal + ' in it would bring, and how many openings it has; what is in play counts that fee once for each opening left.'),
    contract && carried ? h('label', { className: 'stoa-billclear' }, h('input', { type: 'checkbox', checked: v.clear, onChange: event => setV({ ...v, clear: event.target.checked }) }),
      h('span', null, 'Some ' + pb.terms.deals + ' or ' + pb.terms.groups + ' here carry fees from before. On contract work they are not counted or shown anywhere. Tick this to set them to zero (Undo on a record can bring its fee back; a search\'s has to be typed again). Left alone, open and passed ' + pb.terms.deals + '\' fees show again if this pipeline is made contingent.')) : null,
    h('div', { className: 'stoa-btns', style: { marginTop: 10 } }, h(Btn, { kind: 'primary', disabled: busy || !ready, onClick: save }, busy ? 'Saving…' : 'Save'), h(Btn, { kind: 'quiet', onClick: () => setOpen(false) }, 'Cancel'))))
}

/** At the head of the Production tab: every pipeline at once (a contract's month of hours beside the others' fees), then, on
    a contract pipeline, the contract itself and the month in progress. A month is put on the tab to bill only once it
    has ended, so without that the tab would have nothing to show for a contract until the first of next month. */
function ProductionHead({ state, openClient, showPipe }) {
  const all = useQuery({ queryKey: ['stoa', 'production'], queryFn: () => rest('/production'), staleTime: 3000, refetchInterval: 30000 }).data
  const rows = (all && all.pipelines) || [], billing = state.billing || {}, pb = state.playbook
  const cols = [['this_month', (all && all.month) || 'This month', ''], ['collected', 'Collected', 'good'], ['owed', 'Owed', ''], ['overdue', 'Overdue', 'bad'], ['to_bill', 'To bill', 'warn'], ['likely', 'Likely to come', '']]
  const cell = (row, key, tone, currency) => h('td', { key, 'data-num': '1', 'data-tone': row[key] && tone ? tone : '' }, row[key] ? money(row[key], row.currency || currency) : '—')
  const across = rows.length > 1 ? h('div', { key: 'all', className: 'stoa-prod' },
    h('div', { className: 'stoa-sechead', style: { padding: '0 0 8px' } }, h('span', { className: 'stoa-eyebrow' }, 'Across your ' + rows.length + ' pipelines'), h('span', { className: 'stoa-sub' }, 'Press one for its own')),
    h('div', { style: { overflowX: 'auto' } }, h('table', { className: 'stoa-prodtable' },
      h('thead', null, h('tr', null, h('th', null, 'Pipeline'), cols.map(col => h('th', { key: col[0], 'data-num': '1' }, col[1])))),
      h('tbody', null, rows.map(row => h('tr', { key: row.id, 'data-on': row.id === state.pipeline ? '1' : '0' },
        h('td', null, h('button', { type: 'button', className: 'stoa-prodname', disabled: row.id === state.pipeline, onClick: () => showPipe(row.id) }, row.name),
          h('small', null, [row.billing === 'contract' ? 'Contract' + (row.client ? ' · ' + row.client : '') : row.billing === 'contingent' ? 'Contingent' : '', row.this_month_note].filter(Boolean).join(' · '))),
        cols.map(col => cell(row, col[0], col[2], all.currency))))),
      all.totals ? h('tfoot', null, h('tr', null, h('td', null, 'All of them'), cols.map(col => cell(all.totals, col[0], col[2], all.currency)))) : null)),
    h('p', { className: 'stoa-sub', style: { margin: '8px 0 0' } }, ((all && all.month) || 'This month') + ' is what was won since the first, and for contract work the month in progress at the hours agreed. “Likely to come” weighs what is open by how far along it is.'
      + (all.totals ? '' : ' No totals: the pipelines are in different currencies.'))) : null
  const month = billing.month
  const contract = billing.type === 'contract' ? h('div', { key: 'contract', className: 'stoa-prod' },
    h('div', { className: 'stoa-sechead', style: { padding: '0 0 8px' } }, h('span', { className: 'stoa-eyebrow' }, 'Contract' + (billing.client ? ' · ' + billing.client : '')),
      billing.client && openClient ? h(Btn, { kind: 'quiet', onClick: () => openClient(billing.client) }, 'Its terms and invoices') : null),
    month ? h('div', { className: 'stoa-strip' },
      h('div', { className: 'stoa-tile' }, h('span', { className: 'stoa-eyebrow' }, 'Hourly rate'), h('b', null, money(billing.rate, pb.currency)), h('span', { className: 'stoa-sub' }, billing.hours_week + ' hours a week')),
      h('div', { className: 'stoa-tile' }, h('span', { className: 'stoa-eyebrow' }, 'This month'), h('b', null, month.running ? money(month.amount, pb.currency) : '—'),
        h('span', { className: 'stoa-sub' }, month.running ? month.label + ' · about ' + month.hours + ' hours' : 'outside the contract’s months')),
      h('div', { className: 'stoa-tile', 'data-tone': billing.to_bill ? 'warn' : '' }, h('span', { className: 'stoa-eyebrow' }, 'Waiting to be billed'), h('b', null, billing.to_bill ? String(billing.to_bill) : '0'),
        h('span', { className: 'stoa-sub' }, billing.to_bill ? (billing.to_bill === 1 ? 'month' : 'months') + ' ended, below' : 'no month has ended yet')))
      : h('p', { className: 'stoa-sub' }, 'Say who the contract is with, the hourly rate and the hours a week on the Pipeline tab, under Billing, and each month’s bill is worked out here.'),
    month ? h('p', { className: 'stoa-sub', style: { margin: '8px 0 0' } }, 'A month is put here to bill once it has ended, and you can correct the hours before you record the invoice. '
      + (month.running ? month.label + ' can be billed from ' + month.bills_from + '. ' : '') + 'Billing runs from ' + (billing.start_label || 'this month') + '.') : null) : null
  return [across, contract]
}
