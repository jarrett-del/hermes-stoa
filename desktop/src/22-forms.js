// -- a form: one labelled input per fact ----------------------------------------------------------
function Field({ label, wide, children, ...props }) {
  return h('label', { 'data-wide': wide ? '1' : '0' }, h('small', { className: 'stoa-eyebrow' }, label),
    children || h('input', { className: 'stoa-field', ...props }))
}

const uniq = values => [...new Set(values.filter(Boolean))].sort()

/** Change a record by hand: its next step, its stage, its facts, and a line for the log. */
function Edit({ deal, state, done }) {
  const pipe = useContext(InPipe)
  const pb = state.playbook, terms = pb.terms
  const start = { next_step: deal.next_step || '', next_due: deal.next_due || '', value: deal.value ? String(deal.value) : '', owner: deal.owner || '',
    company: deal.company || '', group: deal.group || '', email: deal.email || '', close_on: deal.close_on || '' }
  const [v, setV] = useState(start)
  const [note, setNote] = useState('')
  const [kind, setKind] = useState('note')
  const [busy, setBusy] = useState(false)
  const set = key => event => setV({ ...v, [key]: event.target.value })
  const send = body => { setBusy(true); return act(deal.id, body, undefined, pipe).then(result => { setBusy(false); return result }) }
  const save = () => {
    const body = { verb: 'update' }
    for (const key of Object.keys(v)) {
      const now = String(v[key]).trim()
      if (now !== start[key]) body[key] = key === 'value' ? Number(now) || 0 : now
    }
    if (Object.keys(body).length === 1) return done()
    send(body).then(result => { if (result) done() })
  }
  const log = () => { if (note.trim()) send({ verb: 'log', kind, text: note.trim() }).then(result => { if (result) setNote('') }) }
  const open = deal.status === 'open', active = open || Boolean(deal.in_delivery)      // a win still in delivery keeps its next step
  return h('div', { className: 'stoa-edit' },
    h('div', { className: 'stoa-form' },
      h(Field, { label: 'Next step', wide: true, value: v.next_step, onChange: set('next_step') }),
      h(Field, { label: 'Due', type: 'date', value: v.next_due, onChange: set('next_due') }),
      open ? h(Field, { label: 'Stage' }, h('select', { className: 'stoa-field', value: deal.stage, disabled: busy,
        onChange: event => send({ verb: 'move', stage: event.target.value }) },
        pb.stages.map(stage => h('option', { key: stage.id, value: stage.id }, stage.label)))) : h('span'),
      noFees(state) ? null : h(Field, { label: cap(terms.value), type: 'number', min: 0, value: v.value, onChange: set('value') }),
      h(Field, { label: cap(terms.owner), value: v.owner, onChange: set('owner') }),
      h(Field, { label: cap(terms.company), value: v.company, onChange: set('company') }),
      h(Field, { label: cap(terms.group), value: v.group, onChange: set('group') }),
      open ? h(Field, { label: 'Expected close', type: 'date', value: v.close_on, title: 'The forecast puts it in this month', onChange: set('close_on') }) : h('span'),
      h(Field, { label: 'Email', type: 'email', value: v.email, onChange: set('email') })),
    h('div', { className: 'stoa-btns' },
      h(Btn, { kind: 'primary', disabled: busy, onClick: save }, 'Save'),
      h(Btn, { kind: 'quiet', disabled: busy, onClick: done }, 'Cancel')),
    h('div', { className: 'stoa-form' },
      h(Field, { label: 'Log what happened', wide: true, value: note, placeholder: 'Called her; she wants to see the comp range', onChange: event => setNote(event.target.value),
        onKeyDown: event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) log() } })),
    h('div', { className: 'stoa-btns', style: { marginTop: 8 } },
      h('select', { className: 'stoa-select', value: kind, 'aria-label': 'What it was', onChange: event => setKind(event.target.value) },
        ['note', 'call', 'email', 'meeting'].map(name => h('option', { key: name, value: name }, cap(name)))),
      h(Btn, { disabled: busy || !note.trim(), onClick: log }, 'Add to log')))
}

/** Put someone or something new on the desk by hand. */
// The sources people have typed, for a box to suggest: not the marks Stoa puts there itself (a map, a list, an import, a sample).
const typedSources = deals => uniq(deals.map(deal => String(deal.source || '').trim()).filter(source => source && source !== 'stoa-demo' && !/^(market map|intake:|import$)/i.test(source)))

function NewRecord({ state, close, opened, preset }) {
  const pb = state.playbook, terms = pb.terms
  const [v, setV] = useState({ name: '', company: '', group: '', stage: pb.stages[0] ? pb.stages[0].id : '', value: '', owner: '', email: '', phone: '', source: '', next_step: '', next_due: '', ...(preset || {}) })
  const [busy, setBusy] = useState(false)
  const set = key => event => setV({ ...v, [key]: event.target.value })
  const save = () => {
    const body = {}
    for (const key of Object.keys(v)) {
      const now = String(v[key]).trim()
      if (now) body[key] = key === 'value' ? Number(now) || 0 : now
    }
    if (!body.name || busy) return
    setBusy(true)
    rest('/deal', { method: 'POST', body })
      .then(result => {
        refresh()
        host.notify({ kind: result && result.exists ? 'info' : 'success', message: result && result.exists ? body.name + ' is already on the desk.' : body.name + ' is on the desk.' })
        if (result && result.last) offerUndo(result.last)
        opened(result && result.deal ? result.deal.id : '')
      })
      .catch(error => host.notifyError(error, 'Stoa could not add that'))
      .then(() => setBusy(false))
  }
  return h('div', { className: 'stoa-box' },
    h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' } },
      h('div', { className: 'stoa-name', style: { fontSize: 14 } }, 'New ' + terms.deal),
      h(Btn, { kind: 'quiet', onClick: close, 'aria-label': 'Close' }, '×')),
    h('div', { className: 'stoa-form' },
      h(Field, { label: 'Name', wide: true, autoFocus: true, value: v.name, onChange: set('name') }),
      h(Field, { label: cap(terms.company), value: v.company, onChange: set('company') }),
      h(Field, { label: cap(terms.group), list: 'stoa-new-groups', value: v.group, onChange: set('group') }),
      h(Field, { label: 'Stage' }, h('select', { className: 'stoa-field', value: v.stage, onChange: set('stage') },
        pb.stages.map(stage => h('option', { key: stage.id, value: stage.id }, stage.label)))),
      noFees(state) ? null : h(Field, { label: cap(terms.value), type: 'number', min: 0, value: v.value, onChange: set('value') }),
      h(Field, { label: cap(terms.owner), list: 'stoa-new-owners', value: v.owner, onChange: set('owner') }),
      h(Field, { label: 'Email', type: 'email', value: v.email, onChange: set('email') }),
      h(Field, { label: 'Phone', type: 'tel', value: v.phone, onChange: set('phone') }),
      h(Field, { label: 'Source', wide: true, list: 'stoa-new-sources', placeholder: 'Where they came from: a referral, LinkedIn, an event…', value: v.source, onChange: set('source') }),
      h(Field, { label: 'Next step', wide: true, value: v.next_step, onChange: set('next_step') }),
      h(Field, { label: 'Due', type: 'date', value: v.next_due, onChange: set('next_due') })),
    h('datalist', { id: 'stoa-new-groups' }, uniq(state.deals.map(deal => deal.group)).map(name => h('option', { key: name, value: name }))),
    h('datalist', { id: 'stoa-new-owners' }, uniq(state.deals.map(deal => deal.owner)).map(name => h('option', { key: name, value: name }))),
    h('datalist', { id: 'stoa-new-sources' }, typedSources(state.deals).map(name => h('option', { key: name, value: name }))),
    h('div', { className: 'stoa-btns' },
      h(Btn, { kind: 'primary', disabled: busy || !v.name.trim(), onClick: save }, 'Add to the desk'),
      h(Btn, { kind: 'quiet', disabled: busy, onClick: close }, 'Cancel')))
}

function PinBtn({ state, kind, id, name, sub }) {
  const pins = useValue($pins)
  const scope = itemScope(state)
  const pipe = (state && state.pipeline) || 'main'
  const key = makeItemKey(scope, pipe, kind, id)
  const pinned = pins.some(x => x.key === key)
  return h('button', { type: 'button', className: 'stoa-pinbtn', 'data-on': pinned ? '1' : '0', 'aria-pressed': pinned,
    title: pinned ? 'Unpin ' + name + ' from sidebar' : 'Pin ' + name + ' to sidebar',
    'aria-label': (pinned ? 'Unpin ' : 'Pin ') + name,
    onClick: event => { event.stopPropagation(); togglePinItem({ key, scope, pipeline: pipe, kind, id, name, sub: sub || '' }) } },
  h('svg', { width: 15, height: 15, viewBox: '0 0 24 24', fill: pinned ? 'currentColor' : 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
    h('path', { d: 'M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.1 6.6 20l1-6.1-4.4-4.3 6.1-.9z' })))
}

/** Universal Quick-Create Modal: create a Deal, Account/Search, Person, or Call/Note log from anywhere. */
function CreateModal({ state, openRecord, openGroup }) {
  const modal = useValue($createModal)
  const activeDeal = useValue($activeDeal)
  const [kind, setKind] = useState('deal')
  const [busy, setBusy] = useState(false)
  const pb = state.playbook, terms = pb.terms
  const deals = state.deals || [], groups = state.groups || []
  const defaultStage = pb.stages[0] ? pb.stages[0].id : ''
  const [dv, setDv] = useState({ name: '', company: '', group: '', stage: defaultStage, value: '', owner: '', email: '', phone: '', source: '', next_step: '', next_due: '' })
  const [av, setAv] = useState({ name: '', domain: '', client: '', note: '' })
  const [pv, setPv] = useState({ name: '', group: '', deal: '', title: '', role: '', email: '', phone: '', linkedin: '' })
  const [lv, setLv] = useState({ deal: '', kind: 'call', text: '' })

  useEffect(() => {
    if (!modal) return
    const k = ['deal', 'account', 'person', 'log'].includes(modal.kind) ? modal.kind : 'deal'
    setKind(k)
    const activeObj = activeDeal ? deals.find(d => d.id === activeDeal.id) : null
    const firstDealId = activeObj ? activeObj.id : (deals[0] ? deals[0].id : '')
    const defaultGroup = activeObj ? (activeObj.group || activeObj.company || '') : ''
    const presetStage = modal.stage && pb.stages.some(s => s.id === modal.stage) ? modal.stage : (pb.stages[0] ? pb.stages[0].id : '')
    setDv({ name: '', company: defaultGroup && pb.group_is_company ? defaultGroup : '', group: defaultGroup, stage: presetStage, value: '', owner: '', email: '', phone: '', source: '', next_step: '', next_due: '' })
    setAv({ name: '', domain: '', client: '', note: '' })
    setPv({ name: '', group: defaultGroup || (groups[0] ? groups[0].name : ''), deal: activeObj ? activeObj.id : '', title: '', role: '', email: '', phone: '', linkedin: '' })
    setLv({ deal: firstDealId, kind: 'call', text: '' })
  }, [modal])

  useEffect(() => {
    if (!modal) return undefined
    const onEsc = event => {
      if (event.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); $createModal.set(null) }
    }
    window.addEventListener('keydown', onEsc, true)
    return () => window.removeEventListener('keydown', onEsc, true)
  }, [Boolean(modal)])

  if (!modal) return null
  const close = () => { if (!busy) $createModal.set(null) }

  const saveDeal = async () => {
    const body = {}
    for (const key of Object.keys(dv)) {
      const val = String(dv[key] || '').trim()
      if (val) body[key] = val       // the amount goes as it was typed ("12,000", "$75k"): the desk reads it, as it does everywhere else
    }
    if (pb.group_is_company && body.group && !body.company) body.company = body.group
    if (pb.group_is_company && body.company && !body.group) body.group = body.company
    if (!body.name || busy) return
    setBusy(true)
    try {
      const res = await rest('/deal', { method: 'POST', body })
      refresh()
      host.notify({ kind: res && res.exists ? 'info' : 'success', message: res && res.exists ? body.name + ' is already on the desk.' : body.name + ' added to the desk.' })
      if (res && res.last) offerUndo(res.last)
      $createModal.set(null)
      if (res && res.deal && res.deal.id) openRecord(res.deal.id)
    } catch (error) {
      host.notifyError(error, 'Stoa could not add that')
    }
    setBusy(false)
  }

  const saveAccount = async () => {
    const name = av.name.trim()
    if (!name || busy) return
    setBusy(true)
    try {
      const body = { name, new: true }
      if (av.note.trim()) body.note = av.note.trim()
      if (pb.group_is_company && av.domain.trim()) { body.company = name; body.domain = av.domain.trim() }
      if (!pb.group_is_company && av.client.trim()) body.client = av.client.trim()
      const res = await rest('/group', { method: 'POST', body })
      refresh()
      host.notify({ kind: 'success', message: cap(terms.group) + ' “' + res.group.name + '” is open.' })
      $createModal.set(null)
      openGroup(res.group.name)
    } catch (error) {
      host.notifyError(error, 'Stoa could not create that ' + terms.group)
    }
    setBusy(false)
  }

  const savePerson = async () => {
    const name = pv.name.trim()
    const groupName = pv.group.trim()
    const dealId = pv.deal.trim()
    if (!name || (!groupName && !dealId) || busy) return
    setBusy(true)
    try {
      const fields = {}
      for (const k of ['title', 'role', 'email', 'phone', 'linkedin']) {
        if (pv[k] && pv[k].trim()) fields[k] = pv[k].trim()
      }
      if (dealId) {
        await rest('/deal/' + encodeURIComponent(dealId) + '/person', { method: 'POST', body: { verb: 'add', name, ...fields } })
        refresh()
        host.notify({ kind: 'success', message: name + ' added to the ' + terms.deal + '.' })
        $createModal.set(null)
        openRecord(dealId)
      } else {
        const existsGroup = groups.some(g => sameName(g.name, groupName))
        if (!existsGroup) await rest('/group', { method: 'POST', body: { name: groupName, new: true } })
        await rest('/group/person', { method: 'POST', body: { verb: 'add', group: groupName, name, ...fields } })
        refresh()
        host.notify({ kind: 'success', message: name + ' added to ' + groupName + '.' })
        $createModal.set(null)
        openGroup(groupName)
      }
    } catch (error) {
      host.notifyError(error, 'Stoa could not add that person')
    }
    setBusy(false)
  }

  const saveLog = async () => {
    const dealId = lv.deal.trim(), text = lv.text.trim()
    if (!dealId || !text || busy) return
    setBusy(true)
    const res = await act(dealId, { verb: 'log', kind: lv.kind, text })
    setBusy(false)
    if (res) {
      $createModal.set(null)
      openRecord(dealId)
    }
  }

  const groupNames = uniq(groups.map(g => g.name).concat(deals.map(d => d.group)))
  const clientNames = uniq((state.clients || []).map(c => c.name).concat(groups.map(g => g.client)))
  const matchingDeals = pv.group.trim()
    ? deals.filter(d => sameName(d.group, pv.group.trim()) || sameName(d.company, pv.group.trim()))
    : deals
  const dealChoices = matchingDeals.length ? matchingDeals : deals
  const submitNow = kind === 'deal' ? saveDeal : kind === 'account' ? saveAccount : kind === 'person' ? savePerson : saveLog
  const canSubmit = kind === 'deal' ? Boolean(dv.name.trim())
    : kind === 'account' ? Boolean(av.name.trim())
    : kind === 'person' ? Boolean(pv.name.trim() && (pv.group.trim() || pv.deal.trim()))
    : Boolean(lv.deal && lv.text.trim())
  const onEnter = event => {
    if (event.nativeEvent && event.nativeEvent.isComposing) return
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && canSubmit) { event.preventDefault(); submitNow() }
    else if (event.key === 'Enter' && event.target && event.target.tagName === 'INPUT' && canSubmit) { event.preventDefault(); submitNow() }
  }

  return h('div', { className: 'stoa-cmodal-back', onMouseDown: event => { if (event.target === event.currentTarget) close() } },
    h('div', { className: 'stoa-cmodal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Create new', onKeyDown: onEnter },
      h('div', { className: 'stoa-cmodal-head' },
        h('div', { className: 'stoa-tabs', role: 'tablist', 'aria-label': 'What to create' },
          [['deal', cap(terms.deal)], ['account', cap(terms.group)], ['person', 'Person'], ['log', 'Log note']].map(pair =>
            h('button', { type: 'button', key: pair[0], role: 'tab', 'aria-selected': kind === pair[0], className: 'stoa-tab', 'data-on': kind === pair[0] ? '1' : '0',
              onClick: () => setKind(pair[0]) }, pair[1]))),
        h('button', { type: 'button', className: 'stoa-icon', style: { width: 28, height: 28 }, 'aria-label': 'Close', onClick: close }, h(Icon, { name: 'x', size: 14 }))),
      h('div', { className: 'stoa-cmodal-body' },
        kind === 'deal' ? h('div', { className: 'stoa-form', style: { marginTop: 0 } },
          h(Field, { label: cap(terms.deal) + ' / primary contact name', wide: true, autoFocus: true, placeholder: pb.shape === 'deals' ? 'e.g. Sarah Jenkins or Northwind Expansion' : 'Full name', value: dv.name, onChange: e => setDv({ ...dv, name: e.target.value }) }),
          h(Field, { label: cap(pb.group_is_company ? terms.group : terms.company), list: 'stoa-cm-groups', placeholder: 'Company or account', value: pb.group_is_company ? dv.group : dv.company,
            onChange: e => setDv(pb.group_is_company ? { ...dv, group: e.target.value, company: e.target.value } : { ...dv, company: e.target.value }) }),
          !pb.group_is_company ? h(Field, { label: cap(terms.group), list: 'stoa-cm-groups', value: dv.group, onChange: e => setDv({ ...dv, group: e.target.value }) }) : null,
          h(Field, { label: 'Stage' }, h('select', { className: 'stoa-field', value: dv.stage, onChange: e => setDv({ ...dv, stage: e.target.value }) },
            pb.stages.map(s => h('option', { key: s.id, value: s.id }, s.label)))),
          noFees(state) ? null : h(Field, { label: cap(terms.value), type: 'number', min: 0, placeholder: '0', value: dv.value, onChange: e => setDv({ ...dv, value: e.target.value }) }),
          h(Field, { label: cap(terms.owner), list: 'stoa-cm-owners', value: dv.owner, onChange: e => setDv({ ...dv, owner: e.target.value }) }),
          h(Field, { label: 'Email', type: 'email', value: dv.email, onChange: e => setDv({ ...dv, email: e.target.value }) }),
          h(Field, { label: 'Next step', wide: true, placeholder: 'First call, send deck, book demo…', value: dv.next_step, onChange: e => setDv({ ...dv, next_step: e.target.value }) }),
          h(Field, { label: 'Due', type: 'date', value: dv.next_due, onChange: e => setDv({ ...dv, next_due: e.target.value }) })) : null,
        kind === 'account' ? h('div', { className: 'stoa-form', style: { marginTop: 0 } },
          h(Field, { label: cap(terms.group) + ' name', wide: true, autoFocus: true, placeholder: pb.group_is_company ? 'e.g. Acme Payments' : 'e.g. Staff Systems Engineer — Helios', value: av.name, onChange: e => setAv({ ...av, name: e.target.value }) }),
          pb.group_is_company
            ? h(Field, { label: 'Email domain', wide: true, placeholder: 'acmepayments.com (optional)', value: av.domain, onChange: e => setAv({ ...av, domain: e.target.value }) })
            : h(Field, { label: 'Client', wide: true, list: 'stoa-cm-clients', placeholder: 'Who this search is for', value: av.client, onChange: e => setAv({ ...av, client: e.target.value }) }),
          h(Field, { label: 'Notes', wide: true },
            h('textarea', { className: 'stoa-field stoa-notes', rows: 3, placeholder: 'Key context, buying process, or requirements…', value: av.note, onChange: e => setAv({ ...av, note: e.target.value }) }))) : null,
        kind === 'person' ? h('div', { className: 'stoa-form', style: { marginTop: 0 } },
          h(Field, { label: 'Full name', wide: true, autoFocus: true, placeholder: 'e.g. Elena Rostova', value: pv.name, onChange: e => setPv({ ...pv, name: e.target.value }) }),
          h(Field, { label: cap(terms.group) + ' (existing or new)', list: 'stoa-cm-groups', placeholder: 'Pick or type an ' + terms.group, value: pv.group, onChange: e => setPv({ ...pv, group: e.target.value }) }),
          h(Field, { label: 'Attach to ' + terms.deal + ' (optional)' },
            h('select', { className: 'stoa-field', value: pv.deal, onChange: e => setPv({ ...pv, deal: e.target.value }) },
              h('option', { value: '' }, cap(terms.group) + '-level contact'),
              dealChoices.map(d => h('option', { key: d.id, value: d.id }, d.name + (d.company && !sameName(d.name, d.company) ? ' · ' + d.company : ''))))),
          h(Field, { label: 'Title', placeholder: 'e.g. VP Engineering', value: pv.title, onChange: e => setPv({ ...pv, title: e.target.value }) }),
          h(Field, { label: 'Role', placeholder: 'e.g. Champion, CFO, Buyer', value: pv.role, onChange: e => setPv({ ...pv, role: e.target.value }) }),
          h(Field, { label: 'Email', type: 'email', placeholder: 'elena@company.com', value: pv.email, onChange: e => setPv({ ...pv, email: e.target.value }) }),
          h(Field, { label: 'Phone', type: 'tel', value: pv.phone, onChange: e => setPv({ ...pv, phone: e.target.value }) }),
          h(Field, { label: 'LinkedIn', wide: true, placeholder: 'linkedin.com/in/…', value: pv.linkedin, onChange: e => setPv({ ...pv, linkedin: e.target.value }) })) : null,
        kind === 'log' ? h('div', { className: 'stoa-form', style: { marginTop: 0 } },
          deals.length ? [
            h(Field, { key: 'd', label: cap(terms.deal) },
              h('select', { className: 'stoa-field', value: lv.deal, onChange: e => setLv({ ...lv, deal: e.target.value }) },
                deals.map(d => h('option', { key: d.id, value: d.id }, d.name + (d.company && !sameName(d.name, d.company) ? ' · ' + d.company : ''))))),
            h(Field, { key: 'k', label: 'Type' },
              h('select', { className: 'stoa-field', value: lv.kind, onChange: e => setLv({ ...lv, kind: e.target.value }) },
                [['call', 'Call'], ['email', 'Email'], ['meeting', 'Meeting'], ['note', 'Note']].map(p => h('option', { key: p[0], value: p[0] }, p[1])))),
            h(Field, { key: 't', label: 'What happened', wide: true },
              h('textarea', { className: 'stoa-field stoa-notes', rows: 3, autoFocus: true, placeholder: LOG_PLACEHOLDER[lv.kind], value: lv.text, onChange: e => setLv({ ...lv, text: e.target.value }) }))
          ] : h('p', { className: 'stoa-sub', style: { gridColumn: '1 / -1', margin: 0 } }, 'Add a ' + terms.deal + ' first before logging activity.')) : null,
        h('datalist', { id: 'stoa-cm-groups' }, groupNames.map(n => h('option', { key: n, value: n }))),
        h('datalist', { id: 'stoa-cm-owners' }, uniq(deals.map(d => d.owner)).map(n => h('option', { key: n, value: n }))),
        h('datalist', { id: 'stoa-cm-clients' }, clientNames.map(n => h('option', { key: n, value: n }))),
        h('div', { className: 'stoa-cmodal-foot' },
          h(Btn, { kind: 'quiet', disabled: busy, onClick: close }, 'Cancel'),
          h(Btn, { kind: 'primary', disabled: busy || !canSubmit, onClick: submitNow },
            busy ? 'Saving…' : kind === 'deal' ? 'Create ' + terms.deal : kind === 'account' ? 'Create ' + terms.group : kind === 'person' ? 'Add person' : 'Log ' + lv.kind)))))
}
