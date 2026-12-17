// -- a client: the company the work is for, its searches, and how it is billed when that is by the month ----
/** Whether the desk keeps money for clients billed by the month: then there is a Production tab even where records are never billed. */
const hasClientMoney = data => Boolean(data.cash && (((data.cash.strip || {}).to_bill || { count: 0 }).count || (data.cash.invoices || []).some(item => item.client)))
  || (data.clients || []).some(row => row.terms && row.terms.kind)

async function billClient(client, body) {
  try {
    const result = await rest('/client/bill', { method: 'POST', body: { client, ...body } })
    refresh()
    return result
  } catch (error) {
    host.notifyError(error, 'Stoa could not save that')
    return null
  }
}

const monthLabel = period => { const d = new Date(period + '-15T12:00:00'); return isNaN(d) ? period : d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) }
const termsLine = (terms, currency, client) => {
  if (!terms || !terms.kind) return ''
  const to = terms.bill_to && !sameName(terms.bill_to, client) ? ' to ' + terms.bill_to : ''
  return terms.kind === 'hourly'
    ? exact(terms.rate, currency) + ' an hour · ' + terms.hours_week + ' h a week · billed monthly' + to
    : exact(terms.rate, currency) + ' a month · billed monthly' + to
}

/** A month that has ended and is not billed: what it comes to, and the invoice recorded in one go (or the month skipped). */
function BillMonth({ row, pb, showClient, openClient }) {
  const hourly = row.kind === 'hourly'
  const [open, setOpen] = useState(false)
  const [hours, setHours] = useState(hourly ? String(row.hours) : '')
  const [amount, setAmount] = useState(String(row.amount))
  const [number, setNumber] = useState('')
  const [busy, setBusy] = useState(false)
  const total = hourly ? Math.round((Number(hours) || 0) * row.rate * 100) / 100 : Number(amount) || 0
  const record = () => {
    if (busy || !(total > 0)) return
    setBusy(true)
    billClient(row.client, { verb: 'add', period: row.period, number: number.trim(), ...(hourly ? { hours: Number(hours) } : { amount: Number(amount) }) })
      .then(result => { setBusy(false); if (result) { setOpen(false); host.notify({ kind: 'success', message: row.label + ' recorded for ' + row.client + ': ' + exact(total, pb.currency) + '.' }) } })
  }
  const skip = () => { setBusy(true); billClient(row.client, { verb: 'skip', period: row.period }).then(() => setBusy(false)) }
  const enter = event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) record(); if (event.key === 'Escape') setOpen(false) }
  return h('div', { className: 'stoa-irow' },
    h('span', { className: 'stoa-grow' },
      h('span', { className: 'stoa-name', style: { display: 'block' } },
        showClient ? h('button', { type: 'button', className: 'stoa-proplink stoa-name', onClick: () => openClient(row.client) }, row.client) : null,
        showClient ? h('span', { className: 'stoa-sub', style: { fontWeight: 400 } }, '  ·  ') : null, row.label),
      h('span', { className: 'stoa-sub', style: { display: 'block' } },
        (hourly ? row.hours + ' h × ' + exact(row.rate, pb.currency) : 'Retainer') + (row.bill_to && !sameName(row.bill_to, row.client) ? '  ·  to ' + row.bill_to : ''))),
    h('span', { className: 'stoa-num' }, exact(row.amount, pb.currency)),
    h('span', { className: 'stoa-tacts' },
      h(Btn, { kind: 'go', disabled: busy, onClick: () => setOpen(!open) }, open ? 'Close' : 'Record invoice'),
      h(Btn, { disabled: busy, title: 'Not billed for this month: time off, a pause. It can be billed later from the client.', onClick: skip }, 'Skip')),
    open ? h('div', { className: 'stoa-billform' },
      hourly ? h(Field, { label: 'Hours in ' + row.label.split(' ')[0], type: 'number', min: 0, step: 'any', autoFocus: true, value: hours, onChange: event => setHours(event.target.value), onKeyDown: enter })
        : h(Field, { label: 'Amount', type: 'number', min: 0, step: 'any', autoFocus: true, value: amount, onChange: event => setAmount(event.target.value), onKeyDown: enter }),
      h(Field, { label: 'Invoice number', value: number, placeholder: 'optional', onChange: event => setNumber(event.target.value), onKeyDown: enter }),
      h('div', { className: 'stoa-billtotal' }, h('small', { className: 'stoa-eyebrow' }, 'The invoice'), h('b', null, exact(total, pb.currency))),
      h(Btn, { kind: 'primary', disabled: busy || !(total > 0), onClick: record }, 'Record it'),
      h('span', { className: 'stoa-sub', style: { gridColumn: '1 / -1' } }, 'Stoa keeps the record; send the invoice itself the way you always do.')) : null)
}

/** How a client is billed by the month: the terms, the months waiting, and its invoices. */
function ClientBilling({ name, billing, pb, compact }) {
  const terms = billing.terms || {}
  const [editing, setEditing] = useState(false)
  const start = { kind: terms.kind || 'hourly', rate: terms.rate ? String(terms.rate) : '', hours_week: String(terms.hours_week || 40),
    bill_to: terms.bill_to || '', start: terms.start || new Date().toISOString().slice(0, 7), end: terms.end || '' }
  const [v, setV] = useState(start)
  const [busy, setBusy] = useState(false)
  const set = key => event => setV({ ...v, [key]: event.target.value })
  const save = clear => {
    setBusy(true)
    const body = clear ? { name, terms: { kind: '' } }
      : { name, terms: { kind: v.kind, rate: Number(v.rate), hours_week: v.kind === 'hourly' ? Number(v.hours_week) : undefined, bill_to: v.bill_to.trim(), start: v.start, end: v.end } }
    rest('/client', { method: 'POST', body })
      .then(() => { refresh(); setEditing(false); host.notify({ kind: 'success', message: clear ? 'Billing terms taken off ' + name + '.' : 'Billing terms saved on ' + name + '.' }) })
      .catch(error => host.notifyError(error, 'Stoa could not save those terms'))
      .then(() => setBusy(false))
  }
  const invoices = billing.invoices || []
  const totals = [billing.billed ? 'billed ' + exact(billing.billed, pb.currency) : '', billing.paid ? 'paid ' + exact(billing.paid, pb.currency) : '',
    billing.owed ? 'owed ' + exact(billing.owed, pb.currency) : ''].filter(Boolean).join(' · ')
  return h(Section, { title: 'Billing', aside: h(Btn, { kind: 'quiet', onClick: () => { setV(start); setEditing(!editing) } }, editing ? 'Close' : terms.kind ? 'Edit terms' : 'Set terms') },
    editing ? h('div', null,
      h('div', { className: 'stoa-form', 'data-one': '1', style: { marginTop: 0 } },
        h(Field, { label: 'Billed' }, h('select', { className: 'stoa-field', value: v.kind, onChange: set('kind') },
          h('option', { value: 'hourly' }, 'By the hour, every month'), h('option', { value: 'retainer' }, 'A fixed amount every month'))),
        h(Field, { label: v.kind === 'hourly' ? 'Rate per hour' : 'Amount each month', type: 'number', min: 0, step: 'any', value: v.rate, onChange: set('rate') }),
        v.kind === 'hourly' ? h(Field, { label: 'Usual hours a week', type: 'number', min: 1, max: 80, value: v.hours_week, onChange: set('hours_week') }) : null,
        h(Field, { label: 'Invoice goes to', value: v.bill_to, placeholder: name + ' (or the fund, a parent company…)', onChange: set('bill_to') }),
        h(Field, { label: 'First month billed', type: 'month', value: v.start, onChange: set('start') }),
        h(Field, { label: 'Last month (when it ends)', type: 'month', value: v.end, onChange: set('end') })),
      h('div', { className: 'stoa-btns' },
        h(Btn, { kind: 'primary', disabled: busy || !(Number(v.rate) > 0), onClick: () => save(false) }, 'Save terms'),
        terms.kind ? h(Btn, { kind: 'quiet', disabled: busy, onClick: () => save(true) }, 'Not billed by the month') : null))
      : terms.kind ? h('div', null,
        h('div', { className: 'stoa-name' }, termsLine(terms, pb.currency, name)),
        h('div', { className: 'stoa-sub' }, 'Since ' + monthLabel(terms.start) + (terms.end ? ', until ' + monthLabel(terms.end) : '')))
        : h('div', { className: 'stoa-sub' }, 'Not billed by the month. Set terms for contract hours or a retainer, and each month that ends is waiting on Today to be billed.'),
    (billing.to_bill || []).length ? h('div', { style: { marginTop: 12 } },
      h('small', { className: 'stoa-eyebrow' }, 'To bill'),
      billing.to_bill.map(row => h(BillMonth, { key: row.period, row, pb }))) : null,
    invoices.length ? h('div', { style: { marginTop: 12 } },
      h('small', { className: 'stoa-eyebrow' }, 'Invoices'),
      totals ? h('div', { className: 'stoa-sub', style: { margin: '2px 0 2px' } }, cap(totals)) : null,
      (compact ? invoices.slice(0, 6) : invoices).map(invoice => h(Invoice, { key: invoice.id, invoice, client: name, currency: pb.currency,
        name: invoice.period_label || '' }))) : null)
}

/** Every client: what is open for them, and how each is billed. */
function Clients({ state, openClient }) {
  const filter = useValue($filter)
  const pb = state.playbook
  const text = filter.text.toLowerCase()
  const rows = (state.clients || []).filter(row => !text || row.name.toLowerCase().includes(text))
  if (!rows.length) return h('p', { className: 'stoa-sub' }, text ? 'No client matches “' + filter.text + '”.' : 'No client yet. Name the client on a ' + pb.terms.group + ' (open it, then Edit), and it is listed here.')
  return h('div', { className: 'stoa-tablewrap' }, h('div', { className: 'stoa-companies' },
    h('div', { className: 'stoa-crow stoa-chead', 'data-cols': '6' }, ['Client', cap(pb.terms.groups), 'Open', pb.won.label, 'Billing', 'Owed'].map(label => h('span', { key: label, className: 'stoa-eyebrow' }, label))),
    rows.map(row => h('button', { type: 'button', key: row.key, className: 'stoa-crow', 'data-cols': '6', onClick: () => openClient(row.name) },
      h('span', { className: 'stoa-name stoa-clip' }, row.name),
      h('span', { className: 'stoa-num' }, row.open_groups + (row.groups.length > row.open_groups ? ' of ' + row.groups.length : '')),
      h('span', { className: 'stoa-num' }, row.open ? row.open + (row.open_value ? ' · ' + money(row.open_value, pb.currency) : '') : '—'),
      h('span', { className: 'stoa-num' }, row.won ? String(row.won) : '—'),
      h('span', { className: 'stoa-clip stoa-sub' }, row.terms && row.terms.kind ? (row.terms.kind === 'hourly' ? exact(row.terms.rate, pb.currency) + '/h' : exact(row.terms.rate, pb.currency) + '/mo')
        + (row.to_bill ? ' · ' + row.to_bill + ' to bill' : '') : 'by placement'),
      h('span', { className: 'stoa-num', 'data-tone': row.overdue ? 'bad' : '' }, row.owed ? exact(row.owed, pb.currency) : '—')))))
}

function ClientPage({ name, state, back, backLabel, crumbs, jumpTo, openRecord, openGroup, drawer }) {
  const query = useQuery({ queryKey: ['stoa', 'client', name], queryFn: () => rest('/client', { method: 'POST', body: { name } }), staleTime: 1500 })
  const [note, setNote] = useState(null)
  const [domain, setDomain] = useState(null)
  const [busy, setBusy] = useState(false)
  const [opening, setOpening] = useState(false)
  const [newName, setNewName] = useState('')
  const data = query.data
  if (query.error) return h('div', null, drawer ? null : h(BackRow, { back, label: backLabel, crumbs, onJump: jumpTo }), h('div', { className: 'stoa-box stoa-sub' }, 'No client by that name is on the desk any more.'))
  if (!data) return h('div', null, drawer ? null : h(BackRow, { back, label: backLabel, crumbs, onJump: jumpTo }), h('div', { className: 'stoa-sub' }, 'Loading…'))
  const pb = state.playbook, client = data.client, term = pb.terms.group
  const changed = (note !== null && note !== client.note) || (domain !== null && domain.trim().toLowerCase() !== client.domain)
  const save = () => {
    setBusy(true)
    rest('/client', { method: 'POST', body: { name: client.name, note: note === null ? client.note : note, domain: domain === null ? client.domain : domain } })
      .then(() => { refresh(); setNote(null); setDomain(null); host.notify({ kind: 'success', message: 'Saved on ' + client.name + '.' }) })
      .catch(error => host.notifyError(error, 'Stoa could not save that'))
      .then(() => setBusy(false))
  }
  const openSearch = () => {
    const title = newName.trim()
    if (!title || busy) return
    setBusy(true)
    rest('/group', { method: 'POST', body: { name: title, new: true, client: client.name } })
      .then(result => { refresh(); setNewName(''); setOpening(false); openGroup(result.group.name) })
      .catch(error => host.notifyError(error, 'Stoa could not open that'))
      .then(() => setBusy(false))
  }
  const billing = data.billing || {}
  const stats = [['Open', data.open ? data.open + (data.open_value ? ' · ' + money(data.open_value, pb.currency) : '') : '0'],
    [cap(pb.terms.groups), String(data.searches.filter(row => row.status === 'open' || row.status === 'hold').length)],
    [pb.won.label, String(data.won)], ['Owed', billing.owed ? exact(billing.owed, pb.currency) : '—']]
  return h('div', { className: 'stoa-rp' },
    drawer ? null : h(BackRow, { back, label: backLabel, crumbs, onJump: jumpTo }),
    h('div', { className: 'stoa-rphead' },
      h('div', { className: 'stoa-grow' },
        h('div', { className: 'stoa-eyebrow' }, 'Client'),
        h('div', { className: 'stoa-rptitle-row' },
          h('h2', { className: 'stoa-rptitle' }, client.name),
          drawer ? null : h(PinBtn, { state, kind: 'client', id: client.name, name: client.name, sub: 'Client' })),
        h('div', { className: 'stoa-rpwhere stoa-sub' }, [termsLine(billing.terms, pb.currency, client.name), client.domain].filter(Boolean).join('  ·  ') || 'Billed by placement')),
      h('div', { className: 'stoa-rpstats' }, stats.map(pair => h('div', { key: pair[0] }, h('span', { className: 'stoa-eyebrow' }, pair[0]), h('b', null, pair[1]))))),
    h('div', { className: 'stoa-rpbar', 'data-plain': '1' },
      opening ? h('div', { className: 'stoa-newgroup', style: { margin: 0 } },
        h(Field, { label: 'New ' + term + ' for ' + client.name, autoFocus: true, value: newName, placeholder: 'Its name (the role)',
          onChange: event => setNewName(event.target.value), onKeyDown: event => { if (event.key === 'Enter') openSearch(); if (event.key === 'Escape') setOpening(false) } }),
        h(Btn, { kind: 'primary', disabled: busy || !newName.trim(), onClick: openSearch }, 'Open it'),
        h(Btn, { kind: 'quiet', onClick: () => setOpening(false) }, 'Cancel'))
        : h('div', { className: 'stoa-btns', style: { marginTop: 0 } }, h(Btn, { kind: 'primary', onClick: () => setOpening(true) }, '+  New ' + term))),
    h('div', { className: 'stoa-rpgrid' },
      h('div', { className: 'stoa-rpcol' },
        h(Section, { title: 'Details' },
          h('div', { className: 'stoa-form', 'data-one': '1', style: { marginTop: 0 } },
            h(Field, { label: 'Email domain', value: domain === null ? client.domain : domain, placeholder: 'fernway.com',
              title: 'Mail from anyone at this domain is recognised as coming from this client', onChange: event => setDomain(event.target.value) })),
          h('small', { className: 'stoa-eyebrow', style: { display: 'block', marginTop: 12 } }, 'Notes'),
          h('textarea', { className: 'stoa-field stoa-notes', rows: 4, value: note === null ? client.note : note,
            placeholder: 'What to know about them: who decides, how they hire, what was agreed…', onChange: event => setNote(event.target.value) }),
          changed ? h('div', { className: 'stoa-btns' }, h(Btn, { kind: 'primary', disabled: busy, onClick: save }, 'Save'),
            h(Btn, { kind: 'quiet', disabled: busy, onClick: () => { setNote(null); setDomain(null) } }, 'Cancel')) : null)),
      h('div', { className: 'stoa-rpcol' },
        h(Section, { main: true, title: cap(pb.terms.groups) + ' (' + data.searches.length + ')' },
          data.searches.length ? h('div', { className: 'stoa-rlist' }, data.searches.map(row => h('button', { type: 'button', key: row.name, className: 'stoa-rrow',
            'data-closed': row.status === 'open' || row.status === 'hold' ? '0' : '1', onClick: () => openGroup(row.name) },
          h('span', { className: 'stoa-grow' },
            h('span', { className: 'stoa-name stoa-clip', style: { display: 'block' } }, row.name),
            h('span', { className: 'stoa-sub stoa-clip', style: { display: 'block' } },
              [row.status === 'open' ? '' : row.status_label, plural(row.open, 'open', 'open'), row.won ? row.won + ' ' + pb.won.label.toLowerCase() : '']
                .concat(row.facts.slice(0, 2).map(fact => fact.label + ' ' + fact.value)).filter(Boolean).join(' · '))),
          row.open_value ? h('span', { className: 'stoa-num' }, money(row.open_value, pb.currency)) : null)))
            : h('p', { className: 'stoa-sub' }, 'None yet. Open one above.')),
        h(Section, { title: cap(pb.terms.deals) + ' (' + data.records.length + ')' }, h(ByStage, { records: data.records, pb, openRecord }))),
      h('div', { className: 'stoa-rpcol' },
        h(ClientBilling, { key: 'bill:' + client.name, name: client.name, billing, pb }),
        h(Section, { title: 'On their side' },
          data.people.length ? data.people.map(person => h(PersonLine, { key: person.on + person.id, person: { ...person, record_name: person.record_name || person.group }, openRecord }))
            : h('div', { className: 'stoa-sub' }, 'Nobody yet. Add them on a ' + term + '.')),
        h(Section, { title: 'Lately' }, h(Lately, { entries: data.activity || [], openRecord })))))
}

/** 360° Person Inspector: buying committee role, contact details, linked deals, and recent touchpoints. */
function PersonInspector({ personKey, state, dbData, openRecord, openAccount, startCall }) {
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [form, setForm] = useState(null)
  useEffect(() => { setEditing(false); setForm(null); setCopied(false) }, [personKey])
  const peopleRows = (dbData && dbData.people) || []
  const row = peopleRows.find(item => item.key === personKey) || peopleRows.find(item => sameName(item.name, personKey))
  // What was logged on the records this person is on, read from the log itself. The page's own feed is only the
  // desk's latest lines, so on a busy desk it had nothing for someone last spoken to a month ago.
  const onRecords = row ? (row.records || []).map(r => r.id).sort().join(',') : ''
  const theirs = useQuery({ queryKey: ['stoa', 'activity', 'of', onRecords], queryFn: () => rest('/activity?limit=8&deals=' + encodeURIComponent(onRecords)),
    enabled: Boolean(onRecords), staleTime: 1500 })
  if (!dbData) return h('div', { className: 'stoa-sub' }, 'Loading…')
  if (!row) return h('div', { className: 'stoa-box stoa-sub' }, 'That person is not on the desk any more.')
  const pb = state.playbook, how = row.edit || {}
  const recDeal = how.record ? ((dbData.deals || []).find(d => d.id === how.record) || null) : null
  const effectiveRole = String((recDeal && recDeal.fields && recDeal.fields.role) || row.role || '').trim()
  const linkedDeals = (row.records || [])
    .map(r => (state.deals || []).find(d => d.id === r.id) || { id: r.id, name: r.name, status: r.state || 'open', stage_label: cap(r.state || 'open') })
  const primaryDeal = linkedDeals.find(d => d.status === 'open') || linkedDeals[0] || null
  const linkedIds = new Set((row.records || []).map(r => r.id))
  const touches = theirs.data ? theirs.data.activity : (state.activity || []).filter(entry => entry.deal && linkedIds.has(entry.deal)).slice(0, 8)
  const savePatch = async patch => {
    if (busy) return false
    setBusy(true)
    try {
      if (how.record) {
        const body = { verb: 'update' }
        if (patch.name !== undefined) body.name = patch.name
        if (patch.email !== undefined) body.email = patch.email
        if (patch.phone !== undefined) body.phone = patch.phone
        if (patch.linkedin !== undefined) body.linkedin = patch.linkedin
        if (patch.title !== undefined || patch.role !== undefined) {
          body.fields = {}
          if (patch.title !== undefined) body.fields.title = patch.title
          if (patch.role !== undefined) body.fields.role = patch.role
        }
        await act(how.record, body)
      } else if (how.deal) {
        const body = { verb: 'update', person: how.person, ...patch }
        if (patch.name !== undefined) { body.new_name = patch.name; delete body.name }
        const result = await rest('/deal/' + encodeURIComponent(how.deal) + '/person', { method: 'POST', body })
        if (result && result.last) offerUndo(result.last)
        refresh()
      } else if (how.group) {
        const body = { verb: 'update', group: how.group, person: how.person, ...patch }
        if (patch.name !== undefined) { body.new_name = patch.name; delete body.name }
        const result = await rest('/group/person', { method: 'POST', body })
        if (result && result.last) offerUndo(result.last)
        refresh()
      }
      queryClient.invalidateQueries({ queryKey: ['stoa', 'database'] })
      setBusy(false)
      return true
    } catch (error) {
      host.notifyError(error, 'Stoa could not save that')
      setBusy(false)
      return false
    }
  }
  const openEdit = () => {
    setForm({
      name: row.name || '',
      role: effectiveRole,
      title: row.title || '',
      email: row.email || '',
      phone: row.phone || '',
      linkedin: row.linkedin || '',
      note: row.note || ''
    })
    setEditing(true)
  }
  const submitEdit = async () => {
    if (!form || !form.name.trim()) return
    const ok = await savePatch({
      name: form.name.trim(),
      role: form.role.trim(),
      title: form.title.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      linkedin: form.linkedin.trim(),
      ...(how.record ? {} : { note: form.note.trim() })
    })
    if (ok) { setEditing(false); setForm(null) }
  }
  const copyAddr = async () => {
    if (!row.email) return
    try {
      await navigator.clipboard.writeText(row.email)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
      host.notify({ kind: 'success', message: 'Copied ' + row.email })
    } catch {
      host.notify({ kind: 'info', message: row.email })
    }
  }
  const stats = [
    ['Open ' + pb.terms.deals, String(row.open || 0)],
    ['Total ' + pb.terms.deals, String(row.record_count || linkedDeals.length)],
    ['Last touch', row.last_touch ? shortDate(row.last_touch) : '—']
  ]
  const setF = key => event => setForm({ ...form, [key]: event.target.value })
  const onEnter = event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) submitEdit(); if (event.key === 'Escape') { setEditing(false); setForm(null) } }
  return h('div', { className: 'stoa-rp' },
    h('div', { className: 'stoa-rphead' },
      h('div', { className: 'stoa-grow' },
        h('div', { className: 'stoa-eyebrow' }, 'Person'),
        h('div', { className: 'stoa-rptitle-row', style: { flexWrap: 'wrap' } },
          h('h2', { className: 'stoa-rptitle' }, row.name || 'Unnamed'),
          effectiveRole ? h(RoleBadge, { role: effectiveRole }) : null),
        row.title || row.company ? h('div', { className: 'stoa-rpwhere' },
          row.title ? h('span', { className: 'stoa-sub' }, row.title) : null,
          row.title && row.company ? h('span', { className: 'stoa-rpsep', 'aria-hidden': true }, ' · ') : null,
          row.company ? h('button', { type: 'button', className: 'stoa-proplink', onClick: () => openAccount(row.company) }, row.company) : null) : null),
      h('div', { className: 'stoa-rpstats' }, stats.map(pair => h('div', { key: pair[0] }, h('span', { className: 'stoa-eyebrow' }, pair[0]), h('b', null, pair[1]))))),
    h('div', { className: 'stoa-rpcmd' },
      h('div', { className: 'stoa-rpcmd-main' },
        h('small', { className: 'stoa-eyebrow' }, 'Buying committee role'),
        h(RolePresets, { value: effectiveRole, onPick: nextRole => savePatch({ role: nextRole }) })),
      h('div', { className: 'stoa-rpcmd-acts' },
        h('div', { className: 'stoa-rpcmd-pri' },
          row.email ? h('a', { className: 'stoa-btn', 'data-kind': 'primary', href: 'mailto:' + row.email, style: { textDecoration: 'none' } }, '✉  Email') : null,
          row.email ? h(Btn, { onClick: copyAddr }, copied ? '✓  Copied' : 'Copy email') : null,
          primaryDeal && startCall ? h(Btn, { onClick: () => startCall(primaryDeal.id) }, 'Call Mode') : null,
          primaryDeal ? h(Btn, { kind: 'go', disabled: busy, onClick: () => act(primaryDeal.id, { verb: 'draft' }) }, '✦  Draft follow-up') : null),
        h(Btn, { kind: 'quiet', onClick: () => (editing ? setEditing(false) : openEdit()) }, editing ? 'Close edit' : 'Edit details'))),
    h('div', { className: 'stoa-rpcol', style: { marginTop: 14 } },
      editing && form ? h(Section, { title: 'Edit contact details' },
        h('div', { className: 'stoa-form', style: { marginTop: 0 } },
          h(Field, { label: 'Name', autoFocus: true, value: form.name, onChange: setF('name'), onKeyDown: onEnter }),
          h(Field, { label: 'Role', value: form.role, placeholder: 'Economic Buyer, Champion…', onChange: setF('role'), onKeyDown: onEnter }),
          h(Field, { label: 'Title', value: form.title, onChange: setF('title'), onKeyDown: onEnter }),
          h(Field, { label: 'Email', type: 'email', value: form.email, onChange: setF('email'), onKeyDown: onEnter }),
          h(Field, { label: 'Phone', type: 'tel', value: form.phone, onChange: setF('phone'), onKeyDown: onEnter }),
          h(Field, { label: 'LinkedIn', value: form.linkedin, placeholder: 'linkedin.com/in/…', onChange: setF('linkedin'), onKeyDown: onEnter })),
        !how.record ? h('div', { style: { marginTop: 10 } },
          h('small', { className: 'stoa-eyebrow', style: { display: 'block', marginBottom: 4 } }, 'Note'),
          h('textarea', { className: 'stoa-field stoa-notes', rows: 3, value: form.note, onChange: setF('note') })) : null,
        h('div', { className: 'stoa-btns', style: { marginTop: 10 } },
          h(Btn, { kind: 'primary', disabled: busy || !form.name.trim(), onClick: submitEdit }, busy ? 'Saving…' : 'Save'),
          h(Btn, { kind: 'quiet', disabled: busy, onClick: () => { setEditing(false); setForm(null) } }, 'Cancel')))
        : h(Section, { title: 'Contact details' },
            h('div', { className: 'stoa-props' },
              [
                ['Email', row.email || '—'],
                ['Phone', row.phone || '—'],
                ['Title', row.title || '—'],
                ['Role', effectiveRole || '—'],
                ['LinkedIn', row.linkedin || '—']
              ].map(pair => h('div', { key: pair[0], className: 'stoa-prop' },
                h('span', { className: 'stoa-sub' }, pair[0]),
                h('span', { style: { overflowWrap: 'anywhere' } }, pair[1]))),
              row.note ? h('div', { className: 'stoa-sub', style: { marginTop: 8, whiteSpace: 'pre-wrap' } }, row.note) : null)),
      h(Section, { main: true, title: cap(pb.terms.deals) + ' (' + linkedDeals.length + ')' },
        linkedDeals.length ? h(RecordList, { rows: linkedDeals, pb, openRecord, showCompany: true })
          : h('div', { className: 'stoa-sub' }, 'Not linked to a ' + pb.terms.deal + ' yet.')),
      h(Section, { title: 'Recent touchpoints' },
        touches.length ? h(Lately, { entries: touches, openRecord })
          : h('div', { className: 'stoa-sub' }, 'No logged touchpoints yet.'))))
}
