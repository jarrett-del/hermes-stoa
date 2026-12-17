// -- what Hermes proposes: one decision each, with what it rests on -------------------------------
const EVIDENCE = { email: 'Email', call: 'Call', slack: 'Slack', meeting: 'Meeting', note: 'Note', calendar: 'Calendar' }

function evidenceSvg(kind) {
  const k = String(kind || '').toLowerCase()
  if (k === 'email') return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
    h('rect', { x: 2, y: 3.5, width: 12, height: 9, rx: 1.5 }), h('path', { d: 'M2.5 4.2l5.5 4.3 5.5-4.3' }))
  if (k === 'call') return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
    h('path', { d: 'M3.5 2.5h2.6l1.2 3.1-1.6 1.2a8.2 8.2 0 0 0 3.5 3.5l1.2-1.6 3.1 1.2v2.6a1.4 1.4 0 0 1-1.5 1.4C6.2 13.5 2.5 9.8 2.1 4A1.4 1.4 0 0 1 3.5 2.5z' }))
  if (k === 'calendar' || k === 'meeting') return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
    h('rect', { x: 2.5, y: 3.5, width: 11, height: 10, rx: 1.5 }), h('path', { d: 'M5.5 2v2.5M10.5 2v2.5M2.5 6.5h11' }))
  return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
    h('rect', { x: 3, y: 2.5, width: 10, height: 11, rx: 1.5 }), h('path', { d: 'M5.5 6h5M5.5 8.5h5M5.5 11h3' }))
}

async function decide(item, verb) {
  try {
    const result = await rest('/intake/' + encodeURIComponent(item.intake) + '/row', { method: 'POST', body: { n: item.n, verb } })
    refresh()
    if (result.last) offerUndo(result.last)
    else if (result.note) host.notify({ kind: 'info', message: result.note })
    return result
  } catch (error) {
    host.notifyError(error, 'Stoa could not do that')
    return null
  }
}

function Proposal({ item, busy, run, open, follow, expanded, onToggle, dealRecord, also }) {
  const what = item.kind === 'new' ? 'New' + (item.stage ? ' at ' + item.stage : '') : cap(item.changes.map(changeText).join(' · '))
  const where = [item.company !== item.name ? item.company : '', item.group !== item.company ? item.group : ''].filter(Boolean).join(' · ')
  const evList = item.evidence || []
  const bullets = Array.isArray(item.bullets) ? item.bullets : []
  const baseDraft = String(item.draft || item.reply || item.message || item.body || '').trim()
  const [draftText, setDraftText] = useState(baseDraft)
  const [leaving, leave] = useLeave()
  useEffect(() => { setDraftText(baseDraft) }, [baseDraft, item.intake, item.n])
  const hasDraft = baseDraft.length > 0
  const draftEdited = hasDraft && draftText.trim() !== baseDraft
  const hasDetails = Boolean(evList.length || hasDraft || item.case || item.quote || bullets.length || (item.warnings || []).length)
  const firstKind = evList[0] && evList[0].kind
  const recipient = (dealRecord && dealRecord.email) || (evList[0] && evList[0].who) || item.name
  // Approving a change that came with a follow-up puts that follow-up in the chat as a draft. It is never sent from
  // here, so the button does not say "send".
  const approveRow = () => leave(async () => {
    const result = await run('approve')
    if (result && hasDraft && draftText.trim()) {
      toChat('Follow-up draft for ' + item.name + (item.deal ? ' (record ' + item.deal + ')' : '') + ':\n\n' + draftText.trim())
    }
    return result
  })
  const declineRow = () => leave(() => run('decline'))
  const toggle = () => { if (onToggle) onToggle() }
  return h('div', { className: 'stoa-propitem', 'data-follow': follow ? '1' : '0', 'data-open': expanded ? '1' : '0', 'data-leaving': leaving ? '1' : '0' },
    h('div', { className: 'stoa-proprow' },
      h('button', { type: 'button', className: 'stoa-propcheck', disabled: busy || leaving, title: 'Approve' + (hasDraft ? ' and draft the follow-up (nothing is sent)' : ''), 'aria-label': 'Approve ' + item.name, onClick: approveRow },
        h('svg', { width: 11, height: 11, viewBox: '0 0 12 12', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
          h('path', { d: 'M2.5 6.2l2.3 2.3 4.7-4.8' }))),
      h('div', { className: 'stoa-propbody', onClick: event => { if (event.target && event.target.closest && event.target.closest('button, a, input, textarea, select')) return; toggle() } },
        h('div', { className: 'stoa-prophead' },
          follow ? h('span', { className: 'stoa-sub' }, 'Also for ' + item.name)
            : item.deal ? h('button', { type: 'button', className: 'stoa-proplink stoa-name', title: 'Open the record',
                onClick: event => { event.stopPropagation(); open() } }, item.name)
            : h('span', { className: 'stoa-name' }, item.name),
          !follow && where ? h('span', { className: 'stoa-sub stoa-clip' }, where) : null,
          also ? h('span', { className: 'stoa-proptag' }, also) : null),
        h('div', { className: 'stoa-propchange', role: 'button', tabIndex: 0, 'aria-expanded': Boolean(expanded), title: expanded ? undefined : what,
          onKeyDown: event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggle() } } }, what)),
      h('div', { className: 'stoa-propside' },
        h('span', { className: 'stoa-proptime', title: item.source }, ago(item.at)),
        h('div', { className: 'stoa-propacts' },
          h('button', { type: 'button', className: 'stoa-ev-btn', 'aria-expanded': Boolean(expanded), onClick: toggle },
            hasDetails ? 'Why' : 'Details',
            h('svg', { width: 12, height: 12, viewBox: '0 0 12 12', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
              h('path', { d: 'M3 4.5l3 3 3-3' }))),
          h(Btn, { kind: 'quiet', disabled: busy || leaving, title: 'Leave the desk as it is. Hermes will not propose this again.', onClick: declineRow }, 'Decline'),
          !(expanded && hasDraft) ? h(Btn, { kind: 'go', disabled: busy || leaving, onClick: approveRow }, hasDraft ? 'Approve & draft' : 'Approve') : null))),
    expanded ? h('div', { className: 'stoa-ev-drawer' },
      h('div', { className: 'stoa-ev-head' },
        h('span', { className: 'stoa-ev-src' }, evidenceSvg(firstKind), h('span', null, item.source || EVIDENCE[firstKind] || 'Evidence')),
        h('span', { className: 'stoa-sub' }, ago(item.at))),
      item.case ? h('div', { className: 'stoa-ev-case' }, item.case) : null,
      evList.map((entry, index) => h('div', { key: index, className: 'stoa-ev-entry' },
        h('div', { className: 'stoa-ev-meta' }, [EVIDENCE[entry.kind] || cap(entry.kind) || 'Evidence', entry.who, entry.at].filter(Boolean).join(' · ')),
        (entry.text || entry.quote || entry.summary) ? h('blockquote', { className: 'stoa-ev-quote' }, entry.text || entry.quote || entry.summary) : null)),
      !evList.length && item.quote ? h('blockquote', { className: 'stoa-ev-quote' }, item.quote) : null,
      bullets.length ? h('ul', { className: 'stoa-ev-bullets' }, bullets.map((bullet, index) => h('li', { key: index }, bullet))) : null,
      (item.warnings || []).map((warning, index) => h('div', { key: 'w' + index, className: 'stoa-sub', style: { marginTop: 6 } }, warning)),
      hasDraft ? h('div', { className: 'stoa-ev-draftblock' },
        h('div', { className: 'stoa-ev-drafthead' },
          h('span', null, 'Draft for ' + recipient),
          draftEdited ? h(Btn, { kind: 'quiet', onClick: () => setDraftText(baseDraft) }, 'Reset draft') : null),
        h('textarea', { className: 'stoa-ev-draft', value: draftText, 'aria-label': 'Draft message', onChange: event => setDraftText(event.target.value) })) : null,
      (item.deal || hasDraft) ? h('div', { className: 'stoa-ev-foot' },
        h('div', { className: 'stoa-ev-footleft' },
          item.deal ? h('button', { type: 'button', className: 'stoa-linkbtn', onClick: open }, 'Open record ›') : null),
        hasDraft ? h(Btn, { kind: 'primary', disabled: busy || leaving, onClick: approveRow, title: 'Approve the change and put the follow-up in the chat as a draft. Nothing is sent to ' + recipient + '.' }, 'Approve & draft') : null) : null) : null)
}

/** What sort of change a proposal is, by the heaviest thing it would do. */
const KINDS = [['steps', 'next step', 'next steps'], ['people', 'person', 'people'], ['stage', 'stage change', 'stage changes'],
  ['money', 'money entry', 'money entries'], ['new', 'new record', 'new records']]
function kindOf(item) {
  if (item.kind === 'new') return 'new'
  const fields = (item.changes || []).map(change => change.field)
  if (fields.includes('Invoice') || fields.includes('Payment')) return 'money'
  if (fields.includes('Stage')) return 'stage'
  if (fields.includes('Person')) return 'people'
  return 'steps'
}

/** The top of Today: everything waiting on a yes or a no. Nothing here has been written. */
function Approvals({ state, setOpenId, openKey, setOpenKey, sectionRef, alsoFor, defaultOpen = true }) {
  const items = (state.today && state.today.approvals) || []
  const [busy, setBusy] = useState('')
  const [localOpen, setLocalOpen] = useState('')
  const activeKey = setOpenKey ? openKey : localOpen
  const setActiveKey = setOpenKey || setLocalOpen
  if (!items.length) return null
  const byId = new Map((state.deals || []).map(deal => [deal.id, deal]))
  const key = item => item.intake + ':' + item.n
  // Suggestions about one record sit together, in the order the first of them arrived.
  const order = {}
  items.forEach((item, index) => { const about = item.list ? 'list:' + item.intake : item.deal || key(item); if (!(about in order)) order[about] = index })
  const sorted = items.map((item, index) => ({ item, index, at: order[item.list ? 'list:' + item.intake : item.deal || key(item)] }))
    .sort((a, b) => a.at - b.at || a.index - b.index).map(entry => entry.item)
  const proposals = sorted.filter(item => !item.list)
  const run = (item, verb) => { setBusy(key(item)); return decide(item, verb).then(res => { setBusy(''); return res }) }
  const many = async (which, label) => {
    setBusy(label)
    try {
      const result = await rest('/approvals', { method: 'POST', body: { verb: 'approve', items: which.map(item => ({ intake: item.intake, n: item.n })) } })
      refresh()
      host.notify({ kind: 'success', message: plural(result.applied, 'change', 'changes') + ' made.' + ((result.notes || []).length ? ' ' + result.notes[0] : '') })
    } catch (error) {
      host.notifyError(error, 'Stoa could not do that')
    }
    setBusy('')
  }
  const kinds = KINDS.map(kind => ({ id: kind[0], one: kind[1], several: kind[2], items: proposals.filter(item => kindOf(item) === kind[0]) })).filter(kind => kind.items.length > 1)
  return h('div', { ref: sectionRef, id: 'stoa-today-approvals' },
    h(Fold, { id: 'approvals', defaultOpen, count: items.length, tone: 'good', title: 'Decide',
      help: 'Changes Hermes suggests and lists you were sent. Nothing is written until you approve it.',
      hint: 'Nothing changes until you approve',
      summary: names(sorted.map(item => (item.list ? 'a list you were sent' : item.name))),
      aside: proposals.length > 1 ? h(Btn, { kind: 'quiet', disabled: Boolean(busy), onClick: () => many(proposals, 'all') }, 'Approve all') : null },
      kinds.length && kinds[0].items.length < proposals.length ? h('div', { className: 'stoa-kinds' }, kinds.map(kind =>
        h(Btn, { key: kind.id, disabled: Boolean(busy), title: 'Approve every waiting ' + kind.one + ' at once. Each can still be taken back by itself.',
          onClick: () => many(kind.items, kind.id) }, 'Approve ' + kind.items.length + ' ' + kind.several))) : null,
      h('div', { className: 'stoa-proplist' }, sorted.map((item, index) => item.list
        ? h('div', { key: item.intake, style: { marginBottom: 10 } }, h(Review, { id: item.intake }))
        : h(Proposal, { key: key(item), item, follow: index > 0 && !sorted[index - 1].list && Boolean(item.deal) && sorted[index - 1].deal === item.deal,
          busy: busy === 'all' || busy === kindOf(item) || busy === key(item), run: verb => run(item, verb), open: () => setOpenId(item.deal),
          expanded: activeKey === key(item), onToggle: () => setActiveKey(activeKey === key(item) ? '' : key(item)),
          dealRecord: item.deal ? byId.get(item.deal) : null,
          also: alsoFor && item.deal && (index === 0 || sorted[index - 1].deal !== item.deal) ? alsoFor.get(item.deal) : '' })))))
}

// -- taking a change back ----------------------------------------------------------------------------
function UndoBar() {
  const last = useValue($last)
  if (!last) return null
  return h('div', { className: 'stoa-undobar', role: 'status' },
    h('span', { className: 'stoa-clip' }, h('b', null, last.name), '  ' + last.text),
    h(Btn, { onClick: () => undo(last.deal, last.op) }, 'Undo'),
    h('button', { type: 'button', className: 'stoa-icon', style: { width: 24, height: 24 }, 'aria-label': 'Dismiss', onClick: () => $last.set(null) }, h(Icon, { name: 'x', size: 12 })))
}

// -- the other people on a record ---------------------------------------------------------------------
function RoleBadge({ role, onClick, title }) {
  const info = roleInfo(role)
  if (!info) return null
  const Tag = onClick ? 'button' : 'span'
  return h(Tag, {
    type: onClick ? 'button' : undefined,
    className: 'stoa-rolebadge',
    'data-role': info.kind,
    title: title || undefined,
    onClick
  }, h('i', { 'aria-hidden': true }), h('span', null, String(role).trim()))
}

function RolePresets({ value, onPick }) {
  const cur = String(value || '').trim().toLowerCase()
  return h('div', { className: 'stoa-rolepicks', role: 'group', 'aria-label': 'Buying committee roles' },
    ROLE_PRESETS.map(preset => h('button', {
      type: 'button',
      key: preset,
      className: 'stoa-rolepick',
      'data-on': cur === preset.toLowerCase() ? '1' : '0',
      onClick: () => onPick(cur === preset.toLowerCase() ? '' : preset)
    }, preset)))
}

function People({ deal, term, title, whole }) {
  const pipe = useContext(InPipe)
  const blank = { name: '', email: '', title: '', role: '', phone: '' }
  const [adding, setAdding] = useState(false)
  const [editRoleId, setEditRoleId] = useState(null)
  const [v, setV] = useState(blank)
  const [busy, setBusy] = useState(false)
  const [collision, setCollision] = useState(null)
  const set = key => event => setV({ ...v, [key]: event.target.value })
  const send = body => {
    setBusy(true)
    return rest('/deal/' + encodeURIComponent(deal.id) + '/person', { method: 'POST', body, ...inPipe(pipe) })
      .then(result => { setCollision(null); refresh(); if (result.last) offerUndo(result.last); return result })
      .catch(error => {
        const conflict = error && ((error.body && error.body.conflict) || error.conflict)
        if (conflict) { setCollision(conflict); return null }
        host.notifyError(error, 'Stoa could not save that'); return null
      })
      .then(result => { setBusy(false); return result })
  }
  const add = () => {
    if (!v.name.trim() || busy) return
    send({ verb: 'add', ...v }).then(result => {
      if (!result) return
      if (result.exists) host.notify({ kind: 'info', message: v.name.trim() + ' is already on this record.' })
      setV(blank)
      setAdding(false)
    })
  }
  const setPersonRole = (person, nextRole) => {
    setEditRoleId(null)
    if (String(person.role || '').trim() === String(nextRole || '').trim()) return
    send({ verb: 'update', person: String(person.id), role: nextRole })
  }
  const enter = event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) add() }
  const people = deal.people || []
  const covered = new Set(people.map(p => (roleInfo(p.role) || {}).kind).filter(k => k && k !== 'other'))
  const lateStage = deal.status === 'open' && (deal.position || 0) >= 1
  const needsBuyerWarn = deal.status === 'open' && (deal.position || 0) >= 3 && !covered.has('buyer')
  const singleThreaded = whole && lateStage && people.length === 0
  return h('div', { className: 'stoa-log' },
    h('div', { className: 'stoa-sechead', style: { padding: 0, alignItems: 'center' } },
      h('small', { className: 'stoa-eyebrow', title: 'Email, calls and messages from these people are filed on this record too' }, title || 'Also on this ' + term),
      h(Btn, { kind: 'quiet', onClick: () => setAdding(!adding) }, adding ? 'Close' : '+  Person')),
    collision ? h('div', { className: 'stoa-collision-bar', role: 'alert', style: { marginTop: 8 } },
      h('span', null, h('b', null, collision.email || 'That email'), ' already belongs to ', h('b', null, collision.name || 'another contact'), '.'),
      h('span', { className: 'stoa-collision-acts' },
        h(Btn, { kind: 'primary', onClick: () => openMergeModal({ kind: 'person', primaryId: collision.target, duplicateId: collision.source, onDone: () => setCollision(null) }) }, 'Merge contacts'),
        h(Btn, { kind: 'quiet', onClick: () => setCollision(null) }, 'Dismiss'))) : null,
    whole && (singleThreaded || people.length > 0) && !adding ? h('div', { className: 'stoa-committee', 'data-warn': singleThreaded || needsBuyerWarn ? '1' : '0' },
      singleThreaded
        ? [
            h('span', { key: 'st' }, 'Single-threaded · only primary contact in ' + (deal.stage_label || 'stage')),
            h('button', { key: 'btn', type: 'button', className: 'stoa-proplink', style: { fontWeight: 600 }, onClick: () => setAdding(true) }, '+ Map stakeholder')
          ]
        : [
            h('span', { key: 'cnt', className: 'stoa-committee-roles' },
              h('b', { style: { fontWeight: 600, color: 'var(--ui-text-primary)' } }, plural(people.length, 'stakeholder', 'stakeholders')),
              covered.has('buyer') ? h('span', null, '· Economic Buyer ✓') : (needsBuyerWarn ? h('span', null, '· No Economic Buyer yet') : null),
              covered.has('champion') ? h('span', null, '· Champion ✓') : null,
              covered.has('evaluator') ? h('span', null, '· Evaluator ✓') : null)
          ]) : null,
    people.map(person => h('div', { key: person.id },
      h('div', { className: 'stoa-person' },
        h('span', { className: 'stoa-grow' },
          h('span', { style: { display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 } },
            h('span', { className: 'stoa-name' }, person.name),
            person.role
              ? h(RoleBadge, { role: person.role, title: 'Click to change buying committee role', onClick: () => setEditRoleId(editRoleId === person.id ? null : person.id) })
              : h('button', { type: 'button', className: 'stoa-proplink stoa-sub', style: { fontSize: 11 }, onClick: () => setEditRoleId(editRoleId === person.id ? null : person.id) }, '+ role'),
            person.title ? h('span', { className: 'stoa-sub' }, person.title) : null),
          person.email || person.phone || person.linkedin || person.also_on ? h('span', { className: 'stoa-sub', style: { display: 'block', overflowWrap: 'anywhere', marginTop: 2 } },
            [person.email, person.phone, person.linkedin, person.also_on ? 'also on ' + plural(person.also_on, 'other record', 'other records') : ''].filter(Boolean).join(' · ')) : null),
        h('button', { type: 'button', className: 'stoa-icon', style: { width: 24, height: 24 }, disabled: busy, title: 'Take ' + person.name + ' off this record',
          'aria-label': 'Remove ' + person.name, onClick: () => send({ verb: 'remove', person: String(person.id) }) }, h(Icon, { name: 'x', size: 12 }))),
      editRoleId === person.id ? h('div', { style: { paddingBottom: 8 } },
        h(RolePresets, { value: person.role, onPick: nextRole => setPersonRole(person, nextRole) })) : null)),
    !people.length && !adding && !singleThreaded ? h('div', { className: 'stoa-sub' }, whole ? 'Nobody yet. Add the people on this ' + term + ' (the buyer, their boss, finance), and what they send is filed here too.'
      : 'Nobody else yet. Add the people around this ' + term + ' (a hiring manager, an assistant, finance), and what they send is filed here too.') : null,
    adding ? h('div', null,
      h('div', { className: 'stoa-form', style: { marginTop: 8 } },
        h(Field, { label: 'Name', autoFocus: true, value: v.name, onChange: set('name'), onKeyDown: enter }),
        h(Field, { label: 'Role here', value: v.role, placeholder: 'Economic buyer, champion…', onChange: set('role'), onKeyDown: enter }),
        h(Field, { label: 'Title', value: v.title, onChange: set('title'), onKeyDown: enter }),
        h(Field, { label: 'Email', type: 'email', value: v.email, onChange: set('email'), onKeyDown: enter }),
        h(Field, { label: 'Phone', type: 'tel', value: v.phone, onChange: set('phone'), onKeyDown: enter })),
      whole ? h(RolePresets, { value: v.role, onPick: role => setV({ ...v, role }) }) : null,
      h('div', { className: 'stoa-btns', style: { marginTop: 8 } }, h(Btn, { kind: 'primary', disabled: busy || !v.name.trim(), onClick: add }, 'Add'))) : null)
}

/** Every company on the desk, biggest open value first. Press one for the whole picture. */
function Companies({ state, current, openCompany }) {
  const filter = useValue($filter)
  const pb = state.playbook
  const text = filter.text.toLowerCase()
  const rows = (state.companies || []).filter(row => !text || row.name.toLowerCase().includes(text))
  if (!rows.length) return h('p', { className: 'stoa-sub' }, text ? 'No company matches “' + filter.text + '”.' : 'No company is named on any record yet.')
  return h('div', { className: 'stoa-tablewrap' }, h('div', { className: 'stoa-companies' },
    h('div', { className: 'stoa-crow stoa-chead' }, ['Company', 'Open', pb.won.label, 'People', 'Last touch'].map(label => h('span', { key: label, className: 'stoa-eyebrow' }, label))),
    rows.map(row => h('button', { type: 'button', key: row.key, className: 'stoa-crow', 'data-open': current && current.toLowerCase() === row.name.toLowerCase() ? '1' : '0', onClick: () => openCompany(row.name) },
      h('span', { className: 'stoa-name stoa-clip' }, row.name),
      h('span', { className: 'stoa-num' }, row.open ? row.open + (row.open_value ? ' · ' + money(row.open_value, pb.currency) : '') : '—'),
      h('span', { className: 'stoa-num' }, row.won ? row.won + (row.won_value ? ' · ' + money(row.won_value, pb.currency) : '') : '—'),
      h('span', { className: 'stoa-num' }, String(row.people)),
      h('span', { className: 'stoa-num' }, ago(row.last_touch) || '—')))))
}

// -- a group: a search, an account, a client. Who it is for, where it stands, its terms, who is on their side ----
const GROUP_STATUS = [['open', 'Open'], ['hold', 'On hold'], ['done', 'Done'], ['closed', 'Closed']]

/** Every group on the desk: who it is for, where it stands, what is open in it. Open ones first. */
function Groups({ state, current, openGroup }) {
  const filter = useValue($filter)
  const pb = state.playbook, term = pb.terms.group
  const [name, setName] = useState('')
  const [client, setClient] = useState('')
  const [busy, setBusy] = useState(false)
  const text = filter.text.toLowerCase()
  const rows = (state.groups || []).filter(row => !text || (row.name + ' ' + row.client).toLowerCase().includes(text))
  const open = () => {
    if (!name.trim() || busy) return
    setBusy(true)
    rest('/group', { method: 'POST', body: { name: name.trim(), new: true, client: client.trim() } })
      .then(result => { refresh(); setName(''); setClient(''); openGroup(result.group.name) })
      .catch(error => host.notifyError(error, 'Stoa could not open that'))
      .then(() => setBusy(false))
  }
  const enter = event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) open() }
  return h('div', { className: 'stoa-companies' },
    h('div', { className: 'stoa-newgroup' },
      h(Field, { label: 'New ' + term, value: name, placeholder: 'Its name', onChange: event => setName(event.target.value), onKeyDown: enter }),
      h(Field, { label: 'Client', value: client, placeholder: 'The company it is for', onChange: event => setClient(event.target.value), onKeyDown: enter }),
      h(Btn, { disabled: busy || !name.trim(), onClick: open }, 'Open it')),
    !rows.length ? h('p', { className: 'stoa-sub' }, text ? 'No ' + term + ' matches “' + filter.text + '”.' : 'No ' + term + ' yet. Open one above, or name one on a ' + pb.terms.deal + '.') : null,
    rows.length ? h('div', { className: 'stoa-tablewrap' }, h('div', { className: 'stoa-companies' },
      h('div', { className: 'stoa-crow stoa-chead', 'data-cols': '7' }, [cap(term), 'Client', 'Status', 'Open', pb.won.label, 'People', 'Last touch'].map(label =>
        h('span', { key: label, className: 'stoa-eyebrow' }, label))),
      rows.map(row => h('button', { type: 'button', key: row.key, className: 'stoa-crow', 'data-cols': '7', 'data-dim': row.status === 'open' ? '0' : '1',
        'data-open': current && current.toLowerCase() === row.name.toLowerCase() ? '1' : '0', onClick: () => openGroup(row.name) },
      h('span', { className: 'stoa-name stoa-clip' }, row.name),
      h('span', { className: 'stoa-clip' }, row.client || '—'),
      h('span', { className: 'stoa-num' }, row.status_label),
      h('span', { className: 'stoa-num' }, row.open ? row.open + (row.open_value ? ' · ' + money(row.open_value, pb.currency) : '') : '—'),
      h('span', { className: 'stoa-num' }, row.won ? row.won + (row.won_value ? ' · ' + money(row.won_value, pb.currency) : '') : '—'),
      h('span', { className: 'stoa-num' }, String(row.people)),
      h('span', { className: 'stoa-num' }, ago(row.last_touch) || '—'))))) : null)
}

// -- how much a scheduled job may change by itself ----------------------------------------------------
function Autonomy({ setup }) {
  const [busy, setBusy] = useState(false)
  const auto = setup.autonomy
  const pick = level => {
    if (level === auto.level || busy) return
    setBusy(true)
    rest('/autonomy', { method: 'POST', body: { level } })
      .then(result => { refresh(); host.notify({ kind: 'success', message: 'Scheduled jobs: ' + result.label + '.' }) })
      .catch(error => host.notifyError(error, 'Stoa could not change that'))
      .then(() => setBusy(false))
  }
  const forget = () => {
    setBusy(true)
    rest('/declined/forget', { method: 'POST', body: {} })
      .then(result => { refresh(); host.notify({ kind: 'info', message: plural(result.forgotten, 'declined proposal', 'declined proposals') + ' forgotten.' }) })
      .catch(error => host.notifyError(error, 'Stoa could not do that'))
      .then(() => setBusy(false))
  }
  return h('div', null,
    h('div', { className: 'stoa-sub', style: { marginBottom: 8 } }, 'In a chat, Hermes does what you ask. This is for the jobs that run when you are not there. Only you can change it here: Hermes has no way to.'),
    auto.levels.map(level => h('button', { type: 'button', key: level.id, className: 'stoa-level', 'data-on': level.id === auto.level ? '1' : '0', disabled: busy,
      'aria-pressed': level.id === auto.level, onClick: () => pick(level.id) },
    h(Lamp, { on: level.id === auto.level }),
    h('span', { className: 'stoa-grow' }, h('span', { className: 'stoa-name', style: { display: 'block' } }, level.label), h('span', { className: 'stoa-sub' }, level.summary)))),
    h('div', { className: 'stoa-edit', style: { paddingTop: 10 } },
      h('div', { className: 'stoa-sub' }, setup.declined ? plural(setup.declined, 'proposal you declined is', 'proposals you declined are') + ' remembered for 90 days and not made again.'
        : 'Anything it may not do is held on Today for your yes or no. A no is remembered for 90 days and not asked again.'),
      setup.declined ? h('div', { className: 'stoa-btns', style: { marginTop: 6 } }, h(Btn, { disabled: busy, onClick: forget }, 'Forget them')) : null))
}
