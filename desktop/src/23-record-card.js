// -- one record: what it is, what is next, and the buttons ---------------------------------------
function Record({ id, state: shown, sessionId, close, onCompany, onGroup }) {
  const pipe = useContext(InPipe)
  const query = useQuery({ queryKey: pipe ? ['stoa', 'deal', id, 'in', pipe] : ['stoa', 'deal', id],
    queryFn: () => rest('/deal/' + encodeURIComponent(id), pipe ? inPipe(pipe) : undefined), staleTime: 1500 })
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const deal = query.data
  if (query.error) return h('div', { className: 'stoa-box stoa-sub' }, 'That record is no longer on the desk.')
  if (!deal) return h('div', { className: 'stoa-box stoa-sub' }, 'Loading…')
  const elsewhere = Boolean(deal.pipeline && shown.pipeline && deal.pipeline.id !== shown.pipeline)     // from a pipeline the page is not showing
  const state = deal.playbook ? { ...shown, playbook: deal.playbook } : shown
  const pb = state.playbook
  const open = deal.status === 'open', active = open || Boolean(deal.in_delivery)      // a win still in delivery keeps its next step
  const run = body => { setBusy(true); act(id, body, sessionId, pipe).then(() => setBusy(false)) }
  const facts = [[cap(pb.terms.group), deal.group], ...(noFees(shown) ? [] : [[pb.terms.value, money(deal.value, pb.currency)]]), [cap(pb.terms.owner), deal.owner],
    ['Expected close', open && deal.close_on ? shortDate(deal.close_on) + (deal.close_on < today() ? ' (past)' : '') : '']]
    .concat(pb.fields.map(field => [field.label, (deal.fields || {})[field.key]]))
    .concat([['Email', deal.email], ['Phone', deal.phone]]).filter(pair => pair[1])
  return h('div', { className: 'stoa-box' },
    h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' } },
      h('div', { className: 'stoa-grow' },
        elsewhere ? h('div', { className: 'stoa-eyebrow', style: { marginBottom: 3 } }, deal.pipeline.name) : null,
        h('div', { className: 'stoa-name', style: { fontSize: 14 } }, deal.name),
        deal.company && onCompany ? h('div', null, h('button', { type: 'button', className: 'stoa-proplink stoa-sub', title: 'Everything at ' + deal.company, onClick: () => onCompany(deal.company) }, deal.company + '  ›'))
          : deal.company && deal.company !== deal.name ? h('div', { className: 'stoa-sub' }, deal.company) : null,
        deal.group && onGroup ? h('div', null, h('button', { type: 'button', className: 'stoa-proplink stoa-sub', title: 'The ' + pb.terms.group + ' this is in: its client, its terms and who is on their side',
          onClick: () => onGroup(deal.group) }, deal.group + (deal.client ? ' · for ' + deal.client : '') + (deal.group_status ? ' · ' + deal.group_status.toLowerCase() : '') + '  ›')) : null),
      close ? h(Btn, { kind: 'quiet', onClick: close, 'aria-label': 'Close' }, '×') : null),
    h('div', { className: 'stoa-meter' }, pb.stages.map((stage, index) =>
      h('i', { key: stage.id, style: heatAt(index, pb.stages.length), 'data-on': deal.status === 'won' || (open && index <= deal.position) ? '1' : '0' }))),
    h('div', { className: 'stoa-sub', style: { display: 'flex', justifyContent: 'space-between' } },
      h('span', null, deal.stage_label + (deal.lost_reason ? ' · ' + deal.lost_reason : '')),
      h('span', null, open && deal.position >= 0 ? deal.position + 1 + ' of ' + pb.stages.length : ago(deal.stage_at))),
    deal.due || deal.stale || deal.pending_task || asleep(deal) ? h('div', { className: 'stoa-chips' },
      deal.due ? h(Chip, { tone: dueTone(deal) }, deal.next_due < today() ? 'overdue' : 'due today') : null,
      deal.stale && !deal.due ? h(Chip, null, 'quiet') : null,
      asleep(deal) ? h(Chip, null, 'snoozed to ' + shortDate(deal.snoozed_until)) : null,
      deal.pending_task ? h(Chip, { tone: 'good' }, 'draft waiting') : null) : null,
    deal.next_step ? h('div', { className: 'stoa-next' }, h('small', { className: 'stoa-eyebrow' }, 'Next'),
      h('div', null, deal.next_step, deal.next_due ? h('span', { className: 'stoa-sub' }, '  ' + dueLabel(deal)) : null)) : null,
    h('div', { className: 'stoa-btns' },
      open && deal.advance ? h(Btn, { kind: 'primary', disabled: busy, onClick: () => run({ verb: 'advance', extra: deal.stage }) }, deal.advance + '  →') : null,
      active && deal.next_step ? h(Btn, { disabled: busy, title: 'The next step is done: log it and say what comes next', onClick: () => setFinishing(!finishing) }, 'Done') : null,
      active ? h(Btn, { disabled: busy, onClick: () => run({ verb: 'draft' }) }, 'Draft follow-up') : null,
      active ? h(Snooze, { deal, busy, run }) : null,
      open ? h('select', { className: 'stoa-select', value: '', disabled: busy, 'aria-label': pb.lost.label,
        onChange: event => { if (event.target.value !== '') run({ verb: 'lost', extra: event.target.value }) } },
        [h('option', { key: 'none', value: '' }, pb.lost.label + '…')].concat(pb.lost.reasons.map((reason, index) =>
          h('option', { key: index, value: String(index) }, reason)))) : null,
      deal.status === 'won' && (deal.delivery_stages || []).length ? h('select', { className: 'stoa-select', value: deal.delivery || '', disabled: busy,
        'aria-label': 'Where the work stands', title: 'Where the work stands', onChange: event => run({ verb: 'update', delivery: event.target.value }) },
        deal.delivery_stages.map(stage => h('option', { key: stage.id, value: stage.id }, stage.label))) : null,
      !open ? h(Btn, { kind: deal.status === 'won' ? '' : 'primary', disabled: busy, onClick: () => run({ verb: 'reopen' }) }, 'Reopen') : null,
      h(Btn, { kind: 'quiet', onClick: () => setEditing(!editing) }, editing ? 'Close editing' : 'Edit'),
      (SDK.RecordRemove ? h(SDK.RecordRemove, { deal, pipeline: pipe || (state && state.pipeline) || '', close }) : h(RemoveRecord, { deal, after: close }))),
    finishing && active && deal.next_step ? h(NextStep, { deal, mode: 'done', close: () => setFinishing(false) }) : null,
    editing ? h(Edit, { key: deal.stage, deal, state, done: () => setEditing(false) }) : null,
    facts.length ? h('div', { className: 'stoa-facts' }, facts.map(pair =>
      h('div', { key: pair[0], style: pair[0] === 'Email' || pair[0] === 'Phone' ? { gridColumn: '1 / -1' } : undefined }, h('small', { className: 'stoa-eyebrow' }, pair[0]), h('span', null, String(pair[1]))))) : null,
    pb.billing !== 'none' && (deal.status === 'won' || (deal.invoices || []).length) ? h(Money, { deal, pb }) : null,
    close ? h(People, { deal, term: pb.terms.deal }) : (deal.people || []).length ? h('div', { className: 'stoa-log' },
      h('small', { className: 'stoa-eyebrow' }, 'Also on this ' + pb.terms.deal),
      deal.people.map(person => h('p', { key: person.id }, person.name, h('span', { className: 'stoa-sub' }, '  ' + [person.role, person.title].filter(Boolean).join(' · '))))) : null,
    h(RecordNotes, { key: 'notes-' + deal.id, deal }),
    h(RecordActivity, { key: 'log-' + deal.id, deal, sessionId, full: Boolean(close) }),
    deal.undo ? h(Btn, { kind: 'quiet', disabled: busy, title: 'Put the record back as it was before: ' + deal.undo.text,
      onClick: () => { setBusy(true); undo(deal.id, deal.undo.op, pipe).then(() => setBusy(false)) } },
    h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6 } }, h(Icon, { name: 'back', size: 13 }), 'Take back the last change')) : null)
}

/** A few lines kept on the record itself: what to know about it. Edited in place; saved like any other change, so it can be taken back. */
function RecordNotes({ deal, bare }) {
  const pipe = useContext(InPipe)
  const [text, setText] = useState(null) // null: showing what is saved
  const [busy, setBusy] = useState(false)
  const saved = deal.notes || ''
  const changed = text !== null && text.trim() !== saved.trim()
  const save = () => {
    setBusy(true)
    act(deal.id, { verb: 'update', notes: text }, undefined, pipe).then(result => { setBusy(false); if (result) setText(null) })
  }
  return h('div', { className: bare ? '' : 'stoa-log' },
    bare ? null : h('small', { className: 'stoa-eyebrow' }, 'Notes'),
    h('textarea', { className: 'stoa-field stoa-notes', style: bare ? { marginTop: 0 } : undefined, rows: saved ? Math.min(8, saved.split('\n').length + 1) : 2, maxLength: 4000,
      value: text === null ? saved : text, placeholder: 'What to know about them: how they found you, what they care about, what to avoid…',
      onChange: event => setText(event.target.value),
      onKeyDown: event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && changed) { event.preventDefault(); save() } } }),
    changed ? h('div', { className: 'stoa-btns', style: { marginTop: 8 } }, h(Btn, { kind: 'primary', disabled: busy, onClick: save }, 'Save notes'),
      h(Btn, { kind: 'quiet', disabled: busy, onClick: () => setText(null) }, 'Cancel')) : null)
}

const LOG_KINDS = { call: 'Call', email: 'Email', meeting: 'Meeting', note: 'Note', slack: 'Slack', linkedin: 'LinkedIn', stage: 'Stage',
  created: 'Added', updated: 'Edited', task: 'Task', enriched: 'Lookup', invoice: 'Invoice', payment: 'Payment' }

/** What happened on the record, newest first, with a line to add to it. */
function RecordActivity({ deal, sessionId, full }) {
  const pipe = useContext(InPipe)
  const [all, setAll] = useState(false)
  const [line, setLine] = useState('')
  const [busy, setBusy] = useState(false)
  const entries = deal.activity || []
  const shown = all ? entries : entries.slice(0, full ? 6 : 4)
  const add = () => {
    const text = line.trim()
    if (!text) return
    setBusy(true)
    act(deal.id, { verb: 'log', kind: 'note', text }, sessionId, pipe).then(result => { setBusy(false); if (result) setLine('') })
  }
  return h('div', { className: 'stoa-log' },
    h('div', { className: 'stoa-sechead', style: { padding: 0, alignItems: 'center' } },
      h('small', { className: 'stoa-eyebrow' }, 'Activity'),
      entries.length > shown.length || all ? h('button', { type: 'button', className: 'stoa-proplink stoa-sub', onClick: () => setAll(!all) },
        all ? 'Fewer' : 'All ' + entries.length) : null),
    full ? h('div', { style: { display: 'flex', gap: 6, margin: '6px 0 8px' } },
      h('input', { className: 'stoa-field stoa-grow', value: line, disabled: busy, placeholder: 'Log a call, an email, a thought…', 'aria-label': 'Add to the log',
        onChange: event => setLine(event.target.value), onKeyDown: event => { if (event.key === 'Enter') { event.preventDefault(); add() } } }),
      line.trim() ? h(Btn, { disabled: busy, onClick: add }, 'Add') : null) : null,
    shown.length ? shown.map((entry, index) =>
      h('p', { key: index, style: entry.undone ? { textDecoration: 'line-through', opacity: 0.55 } : undefined },
        LOG_KINDS[entry.kind] && !['created', 'updated', 'stage'].includes(entry.kind) ? h('b', { style: { fontWeight: 550 } }, LOG_KINDS[entry.kind] + '  ') : null,
        entry.text,
        h('span', { className: 'stoa-sub' }, '  ' + ago(entry.at) + (entry.by ? ' · ' + entry.by : ''))))
      : h('p', { className: 'stoa-sub' }, 'Nothing logged yet.'))
}
