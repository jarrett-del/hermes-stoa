// -- a record, a group, a company: each on a page of its own, laid out the way a CRM is read ----------
// Across the top: what it is, where it stands, and what to do next. Below it, three columns: the details on the
// left, what happened in the middle, and what it is connected to on the right. On a narrow screen they stack.

const isEmpty = value => value === null || value === undefined || value === ''
const sameName = (a, b) => Boolean(a) && Boolean(b) && String(a).trim().toLowerCase() === String(b).trim().toLowerCase()
const dayLabel = stamp => {
  const d = new Date(stamp)
  if (isNaN(d)) return ''
  const now = new Date()
  if (d.toDateString() === now.toDateString()) return 'Today'
  if (d.toDateString() === new Date(Date.now() - 864e5).toDateString()) return 'Yesterday'
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' })
}
const clock = stamp => { const d = new Date(stamp); return isNaN(d) ? '' : d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) }
const daysSince = stamp => { const then = Date.parse(stamp || ''); return then ? Math.max(0, Math.floor((Date.now() - then) / 864e5)) : null }
const webLink = url => (/^https?:\/\//i.test(url) ? url : 'https://' + url)
const bareLink = url => String(url || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')

function BackRow({ back, label, crumbs, onJump }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const moreRef = useRef(null)
  const hasCrumbs = Array.isArray(crumbs) && crumbs.length >= 2 && typeof onJump === 'function'
  const collapsed = hasCrumbs && crumbs.length > 5
  const crumbSig = hasCrumbs ? crumbs.map(c => c.label).join('|') : ''
  useEffect(() => { setMenuOpen(false) }, [crumbSig])
  useEffect(() => {
    if (!menuOpen) return undefined
    const onDown = event => { if (moreRef.current && !moreRef.current.contains(event.target)) setMenuOpen(false) }
    const onEsc = event => { if (event.key === 'Escape') { event.stopPropagation(); setMenuOpen(false) } }
    document.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onEsc, true)
    return () => { document.removeEventListener('pointerdown', onDown, true); window.removeEventListener('keydown', onEsc, true) }
  }, [menuOpen])
  if (!hasCrumbs) {
    return h('div', { className: 'stoa-backrow' },
      h('button', { type: 'button', className: 'stoa-back', onClick: back, title: 'Back to ' + label }, h('span', { 'aria-hidden': true }, '‹'), ' ' + label))
  }
  const hidden = collapsed ? crumbs.slice(1, crumbs.length - 2).map((item, idx) => ({ item, index: idx + 1 })) : []
  const items = []
  const pushSep = key => items.push(h('li', { key: 'sep-' + key, className: 'stoa-crumb-sep', 'aria-hidden': true }, '/'))
  const pushLink = (item, index) => items.push(h('li', { key: 'c-' + index, className: 'stoa-crumb-item' },
    h('button', { type: 'button', className: 'stoa-crumb', onClick: () => onJump(index), title: item.label }, item.label)))
  if (collapsed) {
    pushLink(crumbs[0], 0)
    pushSep('0')
    items.push(h('li', { key: 'more', className: 'stoa-crumb-item stoa-crumb-more-wrap', ref: moreRef },
      h('button', {
        type: 'button',
        className: 'stoa-crumb stoa-crumb-more',
        'aria-label': 'Show ' + hidden.length + ' hidden ancestor' + (hidden.length === 1 ? '' : 's'),
        'aria-haspopup': 'menu',
        'aria-expanded': menuOpen,
        title: hidden.map(entry => entry.item.label).join(' / '),
        onClick: () => setMenuOpen(v => !v)
      }, '…'),
      menuOpen ? h('div', { className: 'stoa-crumb-menu', role: 'menu', 'aria-label': 'Hidden breadcrumbs' },
        hidden.map(entry => h('button', {
          type: 'button',
          key: 'm-' + entry.index,
          role: 'menuitem',
          className: 'stoa-crumb-opt',
          onClick: () => { setMenuOpen(false); onJump(entry.index) }
        }, entry.item.label))) : null))
    pushSep('more')
    pushLink(crumbs[crumbs.length - 2], crumbs.length - 2)
    pushSep('last')
  } else {
    for (let i = 0; i < crumbs.length - 1; i++) {
      pushLink(crumbs[i], i)
      pushSep(String(i))
    }
  }
  const current = crumbs[crumbs.length - 1]
  items.push(h('li', { key: 'cur', className: 'stoa-crumb-item stoa-crumb-item-cur' },
    h('span', { className: 'stoa-crumb-cur', 'aria-current': 'page', title: current.label }, current.label)))
  return h('div', { className: 'stoa-backrow', 'data-crumbs': '1' },
    h('button', { type: 'button', className: 'stoa-back stoa-back-step', onClick: back, title: 'Back to ' + label, 'aria-label': 'Back to ' + label },
      h('span', { 'aria-hidden': true }, '‹'), ' Back'),
    h('span', { className: 'stoa-backrow-div', 'aria-hidden': true }),
    h('nav', { className: 'stoa-crumbs', 'aria-label': 'Breadcrumb' },
      h('ol', { className: 'stoa-crumblist' }, items)))
}

function Section({ title, aside, children, main }) {
  return h('section', { className: 'stoa-box stoa-rpsec', 'data-main': main ? '1' : '0' },
    h('div', { className: 'stoa-rpsechead' }, h('h3', null, title), aside || null),
    children)
}

/** Label and value, one under the other; an empty one says so, so you can see what is not known yet. */
function Facts({ rows }) {
  return h('dl', { className: 'stoa-dl' }, rows.flatMap(row => [
    h('dt', { key: row[0] + ':k' }, row[0]),
    h('dd', { key: row[0] + ':v', 'data-empty': isEmpty(row[1]) ? '1' : '0' }, isEmpty(row[1]) ? '—' : row[1])]))
}

/** Records in a short list: name, where it stands, the next step, and what it is worth. */
function RecordList({ rows, pb, openRecord, showCompany, underStage }) {
  return h('div', { className: 'stoa-rlist' }, rows.map(record => {
    const open = record.status === 'open'
    const due = open && record.next_due && record.next_due <= today()
    return h('button', { type: 'button', key: record.id, className: 'stoa-rrow', 'data-closed': open ? '0' : '1', onClick: () => openRecord(record.id) },
      h('span', { className: 'stoa-grow' },
        h('span', { className: 'stoa-name stoa-clip', style: { display: 'block' } }, record.name,
          showCompany && record.company && !sameName(record.company, record.name) ? h('span', { className: 'stoa-sub' }, '  ' + record.company) : null),
        h('span', { className: 'stoa-sub stoa-clip', style: { display: 'block' } },
          [underStage && open ? '' : record.stage_label, open ? record.next_step || (underStage ? 'Nothing planned' : '') : ''].filter(Boolean).join(' · '))),
      due ? h(Chip, { tone: record.next_due < today() ? 'bad' : 'warn' }, record.next_due < today() ? 'overdue' : 'today') : null,
      record.value ? h('span', { className: 'stoa-num' }, money(record.value, pb.currency)) : null)
  }))
}

function StagePicker({ deal, pb, dotTone, busy, run }) {
  const [open, setOpen] = useState(false)
  const wrap = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const onDown = event => { if (wrap.current && !wrap.current.contains(event.target)) setOpen(false) }
    const onEsc = event => { if (event.key === 'Escape') { event.stopPropagation(); setOpen(false) } }
    document.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onEsc, true)
    return () => { document.removeEventListener('pointerdown', onDown, true); window.removeEventListener('keydown', onEsc, true) }
  }, [open])
  const pick = stageId => {
    setOpen(false)
    if (stageId && stageId !== deal.stage) run({ verb: 'move', stage: stageId })
  }
  return h('div', { className: 'stoa-stagepick-wrap', ref: wrap },
    h('button', { type: 'button', className: 'stoa-stagepick', disabled: busy, 'aria-haspopup': 'listbox', 'aria-expanded': open,
      'aria-label': 'Current stage: ' + (deal.stage_label || deal.stage), onClick: () => setOpen(v => !v) },
      h('i', { className: 'stoa-path-dot', 'data-tone': dotTone, 'aria-hidden': true }),
      h('span', null, deal.stage_label || deal.stage),
      h('svg', { className: 'stoa-stagepick-chev', width: 11, height: 11, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M4.5 6.5 8 10l3.5-3.5' }))),
    open ? h('div', { className: 'stoa-stagemenu', role: 'listbox', 'aria-label': 'Move to stage' },
      pb.stages.map((stage, index) => {
        const cur = stage.id === deal.stage
        const done = index < deal.position
        return h('button', { type: 'button', key: stage.id, role: 'option', 'aria-selected': cur, className: 'stoa-stageopt', 'data-on': cur ? '1' : '0',
          onClick: () => pick(stage.id) },
          h('span', { className: 'stoa-stageopt-mark' }, cur ? '●' : done ? '✓' : String(index + 1)),
          h('span', { className: 'stoa-stageopt-lbl' }, stage.label))
      }),
      h('div', { className: 'stoa-stagesep', role: 'separator' }),
      h('button', { type: 'button', role: 'option', 'aria-selected': false, className: 'stoa-stageopt', 'data-won': '1',
        onClick: () => pick('won') },
        h('span', { className: 'stoa-stageopt-mark' }, '✓'),
        h('span', { className: 'stoa-stageopt-lbl' }, pb.won.label))) : null)
}

/** The stages as one bar, the record's place on it plain to see. A stage pressed moves it there (and can be taken back). */
function Path({ deal, pb, busy, run, compact }) {
  const open = deal.status === 'open'
  const inStage = open ? daysSince(deal.stage_at) : null
  const dotTone = deal.due && deal.next_due < today() ? 'bad' : (deal.due || deal.stale) ? 'warn' : 'ok'
  if (compact) {
    const meta = open && deal.position >= 0 ? (deal.position + 1) + ' of ' + pb.stages.length
      : deal.status === 'won' ? (deal.delivery_label || 'Won') : (deal.lost_reason || '')
    return h('div', { className: 'stoa-stagebar', 'aria-label': 'Stage' },
      open
        ? h(StagePicker, { deal, pb, dotTone, busy, run })
        : h('span', { className: 'stoa-stagepill', 'data-state': deal.status === 'won' ? 'won' : 'lost' },
            deal.status === 'won' ? '✓  ' + pb.won.label : pb.lost.label),
      h('div', { className: 'stoa-stagetrack', role: 'list', 'aria-label': 'Stage progress' },
        pb.stages.map((stage, index) => {
          const at = deal.status === 'won' ? 'won' : deal.status === 'lost' ? 'lost' : index < deal.position ? 'done' : index === deal.position ? 'now' : 'todo'
          return h('button', { type: 'button', key: stage.id, role: 'listitem', className: 'stoa-stageseg', 'data-state': at,
            disabled: busy || !open || at === 'now', style: heatAt(index, pb.stages.length),
            title: open && at !== 'now' ? 'Move to ' + stage.label : stage.label, 'aria-label': stage.label,
            onClick: () => run({ verb: 'move', stage: stage.id }) }, h('i', null))
        })),
      meta ? h('span', { className: 'stoa-stagemeta' }, meta) : null)
  }
  const end = deal.status === 'won' ? ['won', '✓  ' + pb.won.label] : deal.status === 'lost' ? ['lost', pb.lost.label + (deal.lost_reason ? ': ' + deal.lost_reason : '')] : ['todo', pb.won.label]
  return h('div', { className: 'stoa-path', role: 'list', 'aria-label': 'Stages' },
    pb.stages.map((stage, index) => {
      const at = deal.status === 'won' || (open && index < deal.position) ? 'done' : open && index === deal.position ? 'now' : 'todo'
      return h('button', { type: 'button', key: stage.id, role: 'listitem', 'data-state': at, disabled: busy || !open || at === 'now', style: heatAt(index, pb.stages.length + 1),
        title: open && at !== 'now' ? 'Move to ' + stage.label : stage.label, onClick: () => run({ verb: 'move', stage: stage.id }) },
      at === 'done' ? h('i', { className: 'stoa-path-chk', 'aria-hidden': true }, '✓')
        : at === 'now' ? h('i', { className: 'stoa-path-dot', 'data-tone': dotTone, 'aria-hidden': true }) : null,
      h('span', null, stage.label),
      at === 'now' && inStage !== null ? h('small', { className: 'stoa-path-days' }, inStage === 0 ? 'new' : inStage + 'd') : null)
    }),
    h('span', { className: 'stoa-pathend', role: 'listitem', 'data-state': end[0], style: heatAt(pb.stages.length, pb.stages.length + 1) }, h('span', null, end[1])))
}

/** Every fact on a record, in one form: the playbook's own fields included. */
function DetailsForm({ deal, pb, state, done }) {
  const terms = pb.terms, open = deal.status === 'open'
  const base = { name: deal.name || '', company: deal.company || '', group: deal.group || '', email: deal.email || '', phone: deal.phone || '',
    linkedin: deal.linkedin || '', owner: deal.owner || '', value: deal.value ? String(deal.value) : '', close_on: deal.close_on || '', source: deal.source || '' }
  const baseFields = Object.fromEntries(pb.fields.map(field => [field.key, String((deal.fields || {})[field.key] || '')]))
  const [v, setV] = useState(base)
  const [f, setF] = useState(baseFields)
  const [busy, setBusy] = useState(false)
  const set = key => event => setV({ ...v, [key]: event.target.value })
  const save = () => {
    if (!v.name.trim() || busy) return
    const body = { verb: 'update' }
    for (const key of Object.keys(v)) {
      const now = String(v[key]).trim()
      if (now !== base[key]) body[key] = key === 'value' ? Number(now) || 0 : now
    }
    const fields = {}
    for (const key of Object.keys(f)) if (String(f[key]).trim() !== baseFields[key]) fields[key] = String(f[key]).trim()
    if (Object.keys(fields).length) body.fields = fields
    if (Object.keys(body).length === 1) return done()
    setBusy(true)
    act(deal.id, body).then(result => { setBusy(false); if (result) done() })
  }
  const enter = event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) save(); if (event.key === 'Escape') done() }
  return h('div', null,
    h('div', { className: 'stoa-form', 'data-one': '1' },
      h(Field, { label: 'Name', value: v.name, onChange: set('name'), onKeyDown: enter }),
      h(Field, { label: cap(terms.company), value: v.company, onChange: set('company'), onKeyDown: enter }),
      h(Field, { label: cap(terms.group), list: 'stoa-edit-groups', value: v.group, onChange: set('group'), onKeyDown: enter }),
      h(Field, { label: 'Email', type: 'email', value: v.email, onChange: set('email'), onKeyDown: enter }),
      h(Field, { label: 'Phone', type: 'tel', value: v.phone, onChange: set('phone'), onKeyDown: enter }),
      h(Field, { label: 'LinkedIn', value: v.linkedin, placeholder: 'linkedin.com/in/…', onChange: set('linkedin'), onKeyDown: enter }),
      h(Field, { label: cap(terms.owner), list: 'stoa-edit-owners', value: v.owner, onChange: set('owner'), onKeyDown: enter }),
      noFees(state) ? null : h(Field, { label: cap(terms.value), type: 'number', min: 0, value: v.value, onChange: set('value'), onKeyDown: enter }),
      open ? h(Field, { label: 'Expected close', type: 'date', value: v.close_on, title: 'The forecast puts it in this month', onChange: set('close_on') }) : null,
      pb.fields.map(field => h(Field, { key: field.key, label: field.label, value: f[field.key], onChange: event => setF({ ...f, [field.key]: event.target.value }), onKeyDown: enter })),
      h(Field, { label: 'Source', value: v.source, placeholder: 'Referral, LinkedIn, an event…', onChange: set('source'), onKeyDown: enter })),
    h('datalist', { id: 'stoa-edit-groups' }, uniq((state.deals || []).map(item => item.group)).map(name => h('option', { key: name, value: name }))),
    h('datalist', { id: 'stoa-edit-owners' }, uniq((state.deals || []).map(item => item.owner)).map(name => h('option', { key: name, value: name }))),
    h('div', { className: 'stoa-btns' },
      h(Btn, { kind: 'primary', disabled: busy || !v.name.trim(), onClick: save }, 'Save'),
      h(Btn, { kind: 'quiet', disabled: busy, onClick: done }, 'Cancel')))
}

function RecordDetails({ deal, pb, state, openGroup, openCompany }) {
  const [editing, setEditing] = useState(false)
  const terms = pb.terms, open = deal.status === 'open'
  const link = (text, onClick, title) => h('button', { type: 'button', className: 'stoa-proplink stoa-alink', title, onClick }, text)
  // Where an account or a client is the company, the two are one line, and it opens the one page about them.
  const oneLine = pb.group_is_company && deal.group && (!deal.company || sameName(deal.company, deal.group))
  const rows = [
    oneLine ? [cap(terms.group), link(deal.group, () => openGroup(deal.group), 'Everything about ' + deal.group)]
      : [cap(terms.company), deal.company ? link(deal.company, () => (pb.group_is_company && deal.group ? openGroup(deal.group) : openCompany(deal.company)), 'Everything at ' + deal.company) : ''],
    oneLine ? null : [cap(terms.group), deal.group ? link(deal.group, () => openGroup(deal.group), 'The ' + terms.group + ' it is in') : ''],
    ['Email', deal.email ? h('a', { className: 'stoa-alink', href: 'mailto:' + deal.email }, deal.email) : ''],
    ['Phone', deal.phone ? h('a', { className: 'stoa-alink', href: 'tel:' + deal.phone.replace(/[^+\d]/g, '') }, deal.phone) : ''],
    ['LinkedIn', deal.linkedin ? h('a', { className: 'stoa-alink', href: webLink(deal.linkedin), target: '_blank', rel: 'noreferrer' }, bareLink(deal.linkedin)) : ''],
    [cap(terms.owner), deal.owner],
    ...(noFees(state) ? [] : [[cap(terms.value), money(deal.value, pb.currency)]]),
    open ? ['Expected close', deal.close_on ? shortDate(deal.close_on) + (deal.close_on < today() ? ' (past)' : '') : ''] : null]
    .concat(pb.fields.map(field => [field.label, (deal.fields || {})[field.key]]))
    .concat([['Source', deal.source], ['Added', deal.created_at ? shortDate(deal.created_at.slice(0, 10)) : '']])
    .filter(Boolean)
  return h(Section, { title: 'Details', aside: h(Btn, { kind: 'quiet', onClick: () => setEditing(!editing) }, editing ? 'Close' : 'Edit') },
    editing ? h(DetailsForm, { deal, pb, state, done: () => setEditing(false) }) : h(Facts, { rows }))
}

const LOG_PLACEHOLDER = { note: 'A thought, something to remember…', call: 'What was said on the call…', email: 'What the email said…', meeting: 'What came out of the meeting…' }

/** What happened, newest first, a day at a time, with a line at the top to add to it. */
function Timeline({ deal, sessionId }) {
  const [kind, setKind] = useState('call')
  const [line, setLine] = useState('')
  const [saving, setSaving] = useState(false)
  const [undoing, setUndoing] = useState(false)
  const add = () => {
    const text = line.trim()
    if (!text || saving) return
    setSaving(true)
    act(deal.id, { verb: 'log', kind, text }, sessionId).then(result => { setSaving(false); if (result) setLine('') })
  }
  const entries = deal.activity || []
  let day = ''
  const items = []
  entries.forEach((entry, index) => {
    const label = dayLabel(entry.at)
    if (label !== day) { day = label; items.push(h('li', { key: 'day' + index, className: 'stoa-tlday' }, label)) }
    items.push(h('li', { key: index, className: 'stoa-tl', 'data-kind': entry.kind, 'data-undone': entry.undone ? '1' : '0' },
      h('span', { className: 'stoa-tlkind' }, LOG_KINDS[entry.kind] || cap(entry.kind)),
      h('div', { className: 'stoa-grow' },
        h('div', { className: 'stoa-tltext' }, entry.text),
        h('div', { className: 'stoa-sub' }, [clock(entry.at), entry.by, entry.undone ? 'taken back' : ''].filter(Boolean).join(' · ')))))
  })
  return h(Section, { main: true, title: 'Log',
    aside: deal.undo ? h(Btn, { kind: 'quiet', disabled: undoing, title: 'Put the record back as it was before: ' + deal.undo.text,
      onClick: () => { setUndoing(true); undo(deal.id, deal.undo.op).then(() => setUndoing(false)) } },
    h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6 } }, h(Icon, { name: 'back', size: 13 }), 'Take back the last change')) : null },
  h('div', { className: 'stoa-logbox' },
    h('select', { className: 'stoa-select', value: kind, 'aria-label': 'What it was', onChange: event => setKind(event.target.value) },
      [['call', 'Call'], ['email', 'Email'], ['meeting', 'Meeting'], ['note', 'Note']].map(pair => h('option', { key: pair[0], value: pair[0] }, pair[1]))),
    h('input', { className: 'stoa-field', value: line, disabled: saving, placeholder: LOG_PLACEHOLDER[kind], 'aria-label': 'Add to the log',
      onChange: event => setLine(event.target.value), onKeyDown: event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); add() } } }),
    h(Btn, { kind: 'primary', disabled: saving || !line.trim(), onClick: add }, 'Log it')),
  items.length ? h('ol', { className: 'stoa-timeline' }, items) : h('p', { className: 'stoa-sub' }, 'Nothing logged yet.'))
}

/** What the record is connected to: the group it is in and the others there, others at the same company, its people, its money. */
function RecordRelated({ deal, pb, state, openRecord, openGroup, openCompany, openClient }) {
  const deals = state.deals || []
  const inGroup = deal.group ? deals.filter(item => item.id !== deal.id && sameName(item.group, deal.group)) : []
  // Others at the same company that the group above does not already show (a candidate's colleagues, say).
  const atCompany = !pb.group_is_company && deal.company
    ? deals.filter(item => item.id !== deal.id && sameName(item.company, deal.company) && !(deal.group && sameName(item.group, deal.group)))
    : []
  const sortOpen = rows => rows.slice().sort((a, b) => (a.status !== 'open') - (b.status !== 'open') || (b.position || 0) - (a.position || 0) || a.name.localeCompare(b.name))
  const billed = pb.billing !== 'none' && (deal.status === 'won' || (deal.invoices || []).length > 0)
  const groupSub = deal.client || deal.group_status ? h('span', null,
    deal.client ? ['for ', h('button', { key: 'c', type: 'button', className: 'stoa-proplink', onClick: () => openClient(deal.client) }, deal.client)] : null,
    deal.group_status ? (deal.client ? ' · ' : '') + deal.group_status.toLowerCase() : null) : null
  return h('div', { className: 'stoa-rpcol' },
    deal.group ? h(Section, { title: cap(pb.terms.group), aside: h('button', { type: 'button', className: 'stoa-proplink stoa-sub', onClick: () => openGroup(deal.group) }, 'Open  ›') },
      h('button', { type: 'button', className: 'stoa-proplink stoa-name', style: { fontSize: 14 }, onClick: () => openGroup(deal.group) }, deal.group),
      groupSub ? h('div', { className: 'stoa-sub' }, groupSub) : null,
      inGroup.length ? h('div', { style: { marginTop: 10 } },
        h('small', { className: 'stoa-eyebrow' }, 'Also in it'),
        h(RecordList, { rows: sortOpen(inGroup).slice(0, 6), pb, openRecord, showCompany: !pb.group_is_company }),
        inGroup.length > 6 ? h('button', { type: 'button', className: 'stoa-proplink stoa-sub', onClick: () => openGroup(deal.group) }, 'and ' + (inGroup.length - 6) + ' more  ›') : null)
        : h('div', { className: 'stoa-sub', style: { marginTop: 6 } }, 'Nothing else in it yet.')) : null,
    atCompany.length ? h(Section, { title: 'Also at ' + deal.company, aside: h('button', { type: 'button', className: 'stoa-proplink stoa-sub', onClick: () => openCompany(deal.company) }, 'Open  ›') },
      h(RecordList, { rows: sortOpen(atCompany).slice(0, 5), pb, openRecord })) : null,
    billed ? h('section', { className: 'stoa-box stoa-rpsec' }, h(Money, { deal, pb })) : null)
}

const CALL_PROMPTS = [
  ['+ Goals & Pain', '• Goals & pain: '],
  ['+ Timeline & Budget', '• Budget & timeline: '],
  ['+ Decision Process', '• Decision process: '],
  ['+ Action Items', '• Action items: ']
]

const fmtClockSec = sec => {
  const s = Math.max(0, Math.floor(sec || 0))
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
}

/** Live Call Mode (⇧⌘C): 3-second pre-call brief, persistent live scratchpad, and 1-click atomic wrap-up. */
function CallMode({ deal, pb, sessionId, onExit }) {
  const pipe = useContext(InPipe)
  const saved = $callDrafts.get(deal.id) || null
  const [startedAt] = useState(() => (saved && saved.startedAt) || Date.now())
  // This call's own name. The desk logs what was said on a call once, however many times Finish is pressed.
  const [callId] = useState(() => (saved && saved.callId) || 'call:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8))
  const [pausedSec, setPausedSec] = useState(() => (saved && saved.pausedSec !== undefined ? saved.pausedSec : null))
  const [nowTick, setNowTick] = useState(() => Date.now())
  const [briefOpen, setBriefOpen] = useState(true)
  const [kind, setKind] = useState(() => (saved && saved.kind) || 'call')
  const [notes, setNotes] = useState(() => (saved && saved.notes) || '')
  const [markPrevDone, setMarkPrevDone] = useState(() => (saved && saved.markPrevDone !== undefined ? saved.markPrevDone : Boolean(deal.next_step)))
  const [nextStep, setNextStep] = useState(() => (saved && saved.nextStep) || '')
  const [nextDue, setNextDue] = useState(() => (saved && saved.nextDue) || plusDaysIso(3))
  const [nextStage, setNextStage] = useState(() => (saved && saved.nextStage) || (deal.status === 'open' ? deal.stage : ''))
  const [addPersonOpen, setAddPersonOpen] = useState(() => Boolean(saved && saved.addPersonOpen))
  const [person, setPerson] = useState(() => (saved && saved.person) || { name: '', role: '', title: '', email: '' })
  const [saving, setSaving] = useState(false)
  const padRef = useRef(null)

  useEffect(() => {
    setTimeout(() => padRef.current && padRef.current.focus(), 25)
  }, [deal.id])

  useEffect(() => {
    if (pausedSec !== null) return undefined
    const id = setInterval(() => setNowTick(Date.now()), 1000)
    return () => clearInterval(id)
  }, [pausedSec])

  useEffect(() => {
    $callDrafts.set(deal.id, { callId, startedAt, pausedSec, kind, notes, markPrevDone, nextStep, nextDue, nextStage, addPersonOpen, person })
  }, [deal.id, callId, startedAt, pausedSec, kind, notes, markPrevDone, nextStep, nextDue, nextStage, addPersonOpen, person])

  const elapsedSec = pausedSec !== null ? pausedSec : Math.max(0, Math.floor((nowTick - startedAt) / 1000))
  const toggleTimer = () => {
    if (pausedSec !== null) {
      const resumedStart = Date.now() - pausedSec * 1000
      $callDrafts.set(deal.id, { ...($callDrafts.get(deal.id) || {}), startedAt: resumedStart, pausedSec: null })
      setPausedSec(null)
    } else {
      setPausedSec(elapsedSec)
    }
  }

  const insertPrompt = snippet => {
    const cur = notes
    const prefix = cur && !cur.endsWith('\n') ? '\n' : ''
    const next = cur + prefix + snippet
    setNotes(next)
    setTimeout(() => {
      if (padRef.current) {
        padRef.current.focus()
        padRef.current.selectionStart = padRef.current.selectionEnd = next.length
      }
    }, 10)
  }

  const canFinish = Boolean(
    notes.trim()
    || person.name.trim()
    || (markPrevDone && deal.next_step)
    || nextStep.trim()
    || (deal.status === 'open' && nextStage && nextStage !== deal.stage)
  )

  const finish = async () => {
    if (!canFinish || saving) return
    setSaving(true)
    try {
      // One save for the whole wrap-up: the desk writes all of it or none of it, so a Finish that fails part-way
      // leaves nothing behind, and pressing it again cannot log the call twice.
      const trimmedNext = nextStep.trim()
      await rest('/deal/' + encodeURIComponent(deal.id) + '/call', {
        method: 'POST',
        body: {
          call: callId,
          kind,
          text: notes.trim(),
          ...(person.name.trim() ? { person: { name: person.name.trim(), role: person.role.trim(), title: person.title.trim(), email: person.email.trim() } } : {}),
          ...(markPrevDone && deal.next_step ? { done: deal.next_step } : {}),
          next_step: trimmedNext,
          next_due: trimmedNext ? nextDue : '',
          ...(deal.status === 'open' && nextStage && nextStage !== deal.stage ? { stage: nextStage } : {}),
        },
        ...inPipe(pipe)
      })
      $callDrafts.delete(deal.id)
      refresh()
      await queryClient.refetchQueries({ queryKey: ['stoa', 'deal', deal.id] })
      host.notify({ kind: 'success', message: (kind === 'meeting' ? 'Meeting' : 'Call') + ' logged & record updated on ' + deal.name + '.' })
      onExit()
    } catch (error) {
      host.notifyError(error, 'Stoa could not finish saving this call')
    } finally {
      setSaving(false)
    }
  }

  const discard = () => {
    $callDrafts.delete(deal.id)
    onExit()
  }

  const onKeyDown = event => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && canFinish) {
      event.preventDefault()
      event.stopPropagation()
      finish()
    }
  }

  const people = deal.people || []
  const recentTouches = (deal.activity || []).filter(e => !e.undone).slice(0, 3)

  return h('div', { className: 'stoa-call', onKeyDown },
    h('div', { className: 'stoa-call-bar' },
      h('div', { className: 'stoa-call-barleft' },
        h('button', { type: 'button', className: 'stoa-call-timer', title: pausedSec !== null ? 'Resume timer' : 'Pause timer', onClick: toggleTimer },
          h('i', { className: 'stoa-call-dot', 'data-paused': pausedSec !== null ? '1' : '0', 'aria-hidden': true }),
          h('span', null, fmtClockSec(elapsedSec))),
        h('div', { className: 'stoa-tabs', style: { margin: 0 } },
          [['call', 'Call'], ['meeting', 'Meeting']].map(([k, lbl]) =>
            h('button', { type: 'button', key: k, className: 'stoa-tab', 'data-on': kind === k ? '1' : '0', onClick: () => setKind(k) }, lbl)))),
      h('div', { style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
        notes.trim() ? h(Btn, { kind: 'quiet', disabled: saving, title: 'Clear unsaved call notes and exit', onClick: discard }, 'Discard') : null,
        h(Btn, { kind: 'quiet', disabled: saving, title: notes.trim() ? 'Exit Call Mode (your draft notes stay saved)' : 'Exit Call Mode (Esc)', onClick: onExit },
          notes.trim() ? 'Minimize (keeps draft)' : 'Close Esc'))),
    h('div', { className: 'stoa-call-brief' },
      h('div', { className: 'stoa-call-bhead' },
        h('span', { className: 'stoa-eyebrow' }, 'Pre-call brief'),
        h('button', { type: 'button', className: 'stoa-proplink stoa-sub', onClick: () => setBriefOpen(v => !v) }, briefOpen ? 'Compact' : 'Show brief')),
      briefOpen ? [
        h('div', { key: 'who', className: 'stoa-call-people' },
          h('span', { className: 'stoa-call-person' },
            h('b', null, deal.name),
            h('small', null, deal.email || deal.company || 'Primary')),
          people.map(p => h('span', { key: p.id, className: 'stoa-call-person' },
            h('b', null, p.name),
            (p.role || p.title) ? h('small', null, [p.role, p.title].filter(Boolean).join(' · ')) : null))),
        deal.next_step ? h('div', { key: 'goal', className: 'stoa-call-goal' },
          'Agenda: ' + deal.next_step,
          deal.next_due ? h('span', { className: 'stoa-sub' }, ' · ' + dueLabel(deal)) : null) : null,
        deal.notes ? h('div', { key: 'notes', className: 'stoa-sub', style: { color: 'var(--ui-text-secondary)' } }, 'Notes: ' + deal.notes) : null,
        recentTouches.length ? h('ul', { key: 'tl', className: 'stoa-call-touches' },
          recentTouches.map((t, idx) => h('li', { key: idx },
            h('b', null, LOG_KINDS[t.kind] || cap(t.kind)),
            h('span', null, t.text + ' (' + ago(t.at) + ')')))) : null
      ] : null),
    h('div', { className: 'stoa-call-pad' },
      h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6 } },
        h('span', { className: 'stoa-eyebrow' }, 'Live scratchpad'),
        h('div', { className: 'stoa-call-prompts' },
          CALL_PROMPTS.map(([lbl, snip]) => h('button', { type: 'button', key: lbl, className: 'stoa-call-prompt', onClick: () => insertPrompt(snip) }, lbl)))),
      h('textarea', {
        ref: padRef,
        className: 'stoa-call-area',
        value: notes,
        placeholder: 'Type raw bullets during the call — goals, objections, budget, who else signs off, commitments…',
        'aria-label': 'Live call notes',
        onChange: e => setNotes(e.target.value)
      })),
    h('div', { className: 'stoa-call-wrap' },
      h('span', { className: 'stoa-eyebrow' }, 'Wrap-up & next move'),
      deal.status === 'open' ? h('div', null,
        h('div', { className: 'stoa-sub', style: { marginBottom: 5 } }, 'Stage after call'),
        h('div', { className: 'stoa-call-stages', role: 'group', 'aria-label': 'Stage after call' },
          pb.stages.map(s => h('button', { type: 'button', key: s.id, className: 'stoa-call-stage', 'data-on': nextStage === s.id ? '1' : '0',
            onClick: () => setNextStage(s.id) }, s.label)),
          h('button', { type: 'button', className: 'stoa-call-stage', 'data-won': '1', 'data-on': nextStage === 'won' ? '1' : '0',
            onClick: () => setNextStage('won') }, '✓ ' + pb.won.label))) : null,
      deal.next_step ? h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12, cursor: 'pointer', color: 'var(--ui-text-secondary)' } },
        h('input', { type: 'checkbox', checked: markPrevDone, onChange: e => setMarkPrevDone(e.target.checked) }),
        h('span', null, 'Mark current step complete: ', h('b', { style: { color: 'var(--ui-text-primary)', fontWeight: 550 } }, '“' + deal.next_step + '”'))) : null,
      h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 140px', gap: 8 } },
        h('input', { className: 'stoa-field', style: { marginTop: 0 }, value: nextStep,
          placeholder: 'Next concrete step after this call…', 'aria-label': 'Next step',
          onChange: e => setNextStep(e.target.value) }),
        h('input', { className: 'stoa-field', style: { marginTop: 0 }, type: 'date', min: today(), value: nextDue,
          'aria-label': 'Next step due date', onChange: e => setNextDue(e.target.value) })),
      h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
        h('div', { className: 'stoa-qdates' },
          QUICK_DATES.map(([lbl, d]) => {
            const iso = plusDaysIso(d)
            return h('button', { type: 'button', key: lbl, className: 'stoa-qdate', 'data-on': nextDue === iso ? '1' : '0',
              onClick: () => setNextDue(iso) }, lbl)
          })),
        h('button', { type: 'button', className: 'stoa-proplink stoa-sub', onClick: () => setAddPersonOpen(v => !v) },
          addPersonOpen ? '− Hide new stakeholder' : '+ Add stakeholder from call')),
      addPersonOpen ? h('div', { className: 'stoa-form', style: { marginTop: 2 } },
        h(Field, { label: 'Name', value: person.name, placeholder: 'e.g. Priya Raman', onChange: e => setPerson({ ...person, name: e.target.value }) }),
        h(Field, { label: 'Role on deal', value: person.role, placeholder: 'Economic buyer, security…', onChange: e => setPerson({ ...person, role: e.target.value }) }),
        h(Field, { label: 'Title', value: person.title, placeholder: 'VP Engineering', onChange: e => setPerson({ ...person, title: e.target.value }) }),
        h(Field, { label: 'Email', type: 'email', value: person.email, placeholder: 'name@company.com', onChange: e => setPerson({ ...person, email: e.target.value }) })) : null,
      h('div', { className: 'stoa-call-foot' },
        h('span', { className: 'stoa-sub' }, 'Saves notes, next step & stage together'),
        h(Btn, { kind: 'primary', disabled: !canFinish || saving, onClick: finish },
          saving ? 'Saving…' : ('✓  Finish & Log ' + (kind === 'meeting' ? 'Meeting ' : 'Call ')),
          h('kbd', { className: 'stoa-kbd' }, '⌘↵')))))
}

function RecordPage({ id, state: shown, sessionId, back, gone, backLabel, crumbs, jumpTo, openRecord, openGroup, openCompany, openClient, drawer }) {
  const query = useQuery({ queryKey: ['stoa', 'deal', id], queryFn: () => rest('/deal/' + encodeURIComponent(id)), staleTime: 1500 })
  const callModeId = useValue($callMode)
  const [busy, setBusy] = useState(false)
  const [nextForm, setNextForm] = useState('') // '', 'done' or 'plan'
  const deal = query.data
  // The moment a record is won and its delivery begins, ask for the first step of that: the step it had was for the sale.
  const was = useRef('')
  const [justWon, setJustWon] = useState(false)
  useEffect(() => {
    if (!deal) return
    if (was.current === 'open' && deal.status === 'won' && deal.in_delivery) { setJustWon(true); setNextForm('plan') }
    was.current = deal.status
  }, [deal ? deal.status : ''])
  if (query.error) return h('div', null, drawer ? null : h(BackRow, { back, label: backLabel, crumbs, onJump: jumpTo }), h('div', { className: 'stoa-box stoa-sub' }, 'That record is no longer on the desk.'))
  if (!deal) return h('div', null, drawer ? null : h(BackRow, { back, label: backLabel, crumbs, onJump: jumpTo }), h('div', { className: 'stoa-sub' }, 'Loading…'))
  const elsewhere = Boolean(deal.pipeline && shown.pipeline && deal.pipeline.id !== shown.pipeline)
  const state = deal.playbook ? { ...shown, playbook: deal.playbook } : shown
  const pb = state.playbook, terms = pb.terms
  const open = deal.status === 'open', active = open || Boolean(deal.in_delivery)      // a win still in delivery keeps its next step
  const run = body => { setBusy(true); act(id, body, sessionId).then(() => setBusy(false)) }
  const inStage = daysSince(deal.stage_at)
  // Once it is won and in delivery, the step is that stage's: "Onboarding next step".
  const phase = (deal.delivery_label || 'delivery').toLowerCase(), stepName = !open && deal.in_delivery ? cap(phase) + ' next step' : 'Next step'
  const oneLine = pb.group_is_company && deal.group && (!deal.company || sameName(deal.company, deal.group))
  // Where it sits: "at" its company, "in" its group (and who that group is for, when the name does not already say).
  const where = []
  const forClient = deal.client && !pb.group_is_company
    ? h('span', null, ', for ', h('button', { type: 'button', className: 'stoa-proplink', onClick: () => openClient(deal.client) }, deal.client)) : null
  if (oneLine) where.push(h('span', { key: 'g' }, h('button', { type: 'button', className: 'stoa-proplink', onClick: () => openGroup(deal.group) }, deal.group)))
  else {
    if (deal.company) where.push(h('span', { key: 'c' }, 'at ', h('button', { type: 'button', className: 'stoa-proplink', onClick: () => (pb.group_is_company && deal.group ? openGroup(deal.group) : openCompany(deal.company)) }, deal.company)))
    if (deal.group) where.push(h('span', { key: 'g' }, 'in ', h('button', { type: 'button', className: 'stoa-proplink', onClick: () => openGroup(deal.group) }, deal.group), forClient))
  }
  const status = deal.status === 'won' ? pb.won.label + (deal.delivery_label ? ' · ' + deal.delivery_label : '') : deal.status === 'lost' ? pb.lost.label : ''
  const inCall = callModeId === deal.id
  const hasCallDraft = Boolean(($callDrafts.get(deal.id) || {}).notes && String($callDrafts.get(deal.id).notes).trim())
  const notesAndLog = [
    h(Section, { key: 'notes', title: 'Notes' }, h(RecordNotes, { key: 'notes-' + deal.id, deal, bare: true })),
    h('section', { key: 'people', className: 'stoa-box stoa-rpsec' }, h(People, { deal, term: pb.terms.deal, title: pb.shape === 'deals' ? 'People' : 'Other people', whole: pb.shape === 'deals' })),
    SDK.RecordExtra ? h(SDK.RecordExtra, { key: 'extra', deal }) : null,
    h(Timeline, { key: 'tl', deal, sessionId })
  ]
  return h('div', { className: 'stoa-rp' },
    drawer ? null : h(BackRow, { back, label: backLabel, crumbs, onJump: jumpTo }),
    h('div', { className: 'stoa-rphead' },
      h('div', { className: 'stoa-grow' },
        h('div', { className: 'stoa-eyebrow' }, [elsewhere ? deal.pipeline.name : '', cap(terms.deal)].filter(Boolean).join(' · ')),
        h('div', { className: 'stoa-rptitle-row' },
          h('h2', { className: 'stoa-rptitle' }, deal.name),
          drawer ? null : h(PinBtn, { state: shown, kind: 'record', id: deal.id, name: deal.name, sub: deal.company || deal.group || cap(terms.deal) })),
        where.length ? h('div', { className: 'stoa-rpwhere' }, where.flatMap((item, index) => (index ? [h('span', { key: 's' + index, className: 'stoa-rpsep', 'aria-hidden': true }, ' / '), item] : [item]))) : null,
        h('div', { className: 'stoa-chips' },
          status ? h(Chip, { tone: deal.status === 'won' ? 'good' : '' }, status) : null,
          deal.due ? h(Chip, { tone: dueTone(deal) }, deal.next_due < today() ? 'overdue' : 'due today') : null,
          deal.stale && !deal.due ? h(Chip, null, 'quiet') : null,
          asleep(deal) ? h(Chip, null, 'snoozed to ' + shortDate(deal.snoozed_until)) : null,
          deal.pending_task ? h(Chip, { tone: 'good' }, 'draft waiting') : null)),
      h('div', { className: 'stoa-rpfig' },
        deal.value ? h('b', null, money(deal.value, pb.currency)) : null,
        h('span', { className: 'stoa-sub' }, [deal.owner, open && inStage !== null ? (inStage === 0 ? 'in this stage since today' : inStage + 'd in ' + (deal.stage_label || 'stage')) : ''].filter(Boolean).join(' · ')))),
    inCall ? h(CallMode, { key: 'cm:' + deal.id, deal, pb, sessionId, onExit: () => $callMode.set('') }) : null,
    inCall ? null : h(Path, { deal, pb, busy, run, compact: Boolean(drawer) }),
    inCall ? null : h('div', { className: 'stoa-rpcmd' },
      h('div', { className: 'stoa-rpcmd-main' },
        h('div', { className: 'stoa-rpcmd-top' },
          h('small', { className: 'stoa-eyebrow' }, stepName),
          active && deal.next_step && deal.next_due ? h('span', { className: 'stoa-rpcmd-due', 'data-tone': dueTone(deal) }, dueLabel(deal)) : null),
        active ? (deal.next_step
          ? h('div', { className: 'stoa-rpcmd-step' }, deal.next_step)
          : h('div', { className: 'stoa-sub' }, open ? 'Nothing planned yet — set the next concrete move.' : 'Nothing planned for ' + phase + ' yet.'))
          : h('div', { className: 'stoa-sub' }, (deal.status === 'won' ? pb.won.label + (deal.delivery_label ? ' and ' + deal.delivery_label.toLowerCase() : '') + '. What follows goes on its people and its company.'
            : pb.lost.label + (deal.lost_reason ? ': ' + deal.lost_reason : '') + '. Nothing more to do here unless it is reopened.'))),
      h('div', { className: 'stoa-rpcmd-acts' },
        h('div', { className: 'stoa-rpcmd-pri' },
          active && deal.next_step ? h(Btn, { kind: 'primary', disabled: busy, title: 'Mark this step done and plan what comes next', onClick: () => setNextForm(nextForm === 'done' ? '' : 'done') }, '✓  Complete') : null,
          active && !deal.next_step ? h(Btn, { kind: 'primary', disabled: busy, onClick: () => { setJustWon(false); setNextForm(nextForm === 'plan' ? '' : 'plan') } }, '+  Plan ' + (open ? 'next' : phase) + ' step') : null,
          active ? h(Btn, { kind: 'go', disabled: busy, onClick: () => run({ verb: 'draft' }) }, '✦  Draft follow-up') : null,
          !drawer ? h(Btn, { disabled: busy, title: 'Open pre-call brief & live call scratchpad (⇧⌘C)', onClick: () => $callMode.set(deal.id) },
            hasCallDraft ? '●  Resume Call' : 'Call Mode') : null,
          open && deal.advance ? h(Btn, { disabled: busy, onClick: () => run({ verb: 'advance', extra: deal.stage }) }, deal.advance + '  →') : null),
        active && deal.next_step ? h(Btn, { kind: 'quiet', disabled: busy, onClick: () => { setJustWon(false); setNextForm(nextForm === 'plan' ? '' : 'plan') } }, 'Change') : null,
        active ? h(Snooze, { deal, busy, run }) : null,
        open ? h('select', { className: 'stoa-select', value: '', disabled: busy, 'aria-label': pb.lost.label,
          onChange: event => { if (event.target.value !== '') run({ verb: 'lost', extra: event.target.value }) } },
        [h('option', { key: 'none', value: '' }, pb.lost.label + '…')].concat(pb.lost.reasons.map((reason, index) => h('option', { key: index, value: String(index) }, reason)))) : null,
        deal.status === 'won' && (deal.delivery_stages || []).length ? h('select', { className: 'stoa-select', value: deal.delivery || '', disabled: busy,
          'aria-label': 'Where the work stands', title: 'Where the work stands', onChange: event => run({ verb: 'update', delivery: event.target.value }) },
        deal.delivery_stages.map(stage => h('option', { key: stage.id, value: stage.id }, stage.label))) : null,
        !open ? h(Btn, { kind: 'quiet', disabled: busy, onClick: () => run({ verb: 'reopen' }) }, 'Reopen') : null,
        (SDK.RecordRemove ? h(SDK.RecordRemove, { deal, pipeline: (shown && shown.pipeline) || '', close: gone || back }) : h(RemoveRecord, { deal, after: gone || back })))),
    !inCall && nextForm && active ? h('div', { className: 'stoa-box', style: { marginTop: 10 } }, h(NextStep, { deal, mode: nextForm === 'done' && deal.next_step ? 'done' : 'plan',
      lead: justWon ? pb.won.label + ', and now in ' + phase + '. What is the first ' + phase + ' step?' + (deal.next_step ? ' It replaces “' + deal.next_step + '”.' : '') : '',
      close: () => { setNextForm(''); setJustWon(false) } })) : null,
    inCall ? null : (drawer
      ? h('div', { className: 'stoa-rpcol', style: { marginTop: 14 } },
          ...notesAndLog,
          h(RecordDetails, { deal, pb, state, openGroup, openCompany }),
          h(RecordMotions, { deal }),
          h(RecordRelated, { deal, pb, state, openRecord, openGroup, openCompany, openClient }))
      : h('div', { className: 'stoa-rpgrid' },
          h('div', { className: 'stoa-rpcol' }, h(RecordDetails, { deal, pb, state, openGroup, openCompany }), h(RecordMotions, { deal })),
          h('div', { className: 'stoa-rpcol' }, ...notesAndLog),
          h(RecordRelated, { deal, pb, state, openRecord, openGroup, openCompany, openClient }))))
}

/** The records in a group or at a company, a stage at a time in the playbook's order, the closed ones last. */
function ByStage({ records, pb, openRecord, showCompany }) {
  // A stage's amount, as on the board: on a contingent recruiting pipeline each search once, where its furthest-along record is.
  const staged = stageSums(records.filter(record => record.status === 'open'), { playbook: pb })
  const plain = list => list.reduce((sum, record) => sum + (record.value || 0), 0)
  const closed = status => records.filter(record => record.status === status)
  const sections = pb.stages.map(stage => [stage.label, records.filter(record => record.status === 'open' && record.stage === stage.id), staged.get(stage.id) || 0])
    .concat([[pb.won.label, closed('won'), plain(closed('won'))], [pb.lost.label, closed('lost'), plain(closed('lost'))]])
    .filter(pair => pair[1].length)
  if (!sections.length) return h('p', { className: 'stoa-sub' }, 'None yet.')
  return h('div', null, sections.map(pair => h('div', { key: pair[0], className: 'stoa-stagegroup' },
    h('div', { className: 'stoa-stagehead' }, h('span', { className: 'stoa-eyebrow' }, pair[0]),
      h('span', { className: 'stoa-sub' }, [String(pair[1].length), money(pair[2], pb.currency)].filter(Boolean).join(' · '))),
    h(RecordList, { rows: pair[1], pb, openRecord, showCompany, underStage: true }))))
}

/** Someone known there: their name, what they are, where they are on the desk. */
function PersonLine({ person, openRecord, openPerson, remove, busy }) {
  const where = person.primary ? '' : person.on === 'record' ? 'on ' + person.record_name : ''
  const roleClean = String(person.role || '').trim()
  return h('div', { className: 'stoa-person' },
    h('span', { className: 'stoa-grow' },
      h('span', { style: { display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 } },
        openPerson
          ? h('button', { type: 'button', className: 'stoa-proplink stoa-name', onClick: () => openPerson(person) }, person.name)
          : person.record && person.primary
            ? h('button', { type: 'button', className: 'stoa-proplink stoa-name', onClick: () => openRecord(person.record) }, person.name)
            : h('span', { className: 'stoa-name' }, person.name),
        roleClean ? h(RoleBadge, { role: roleClean }) : null,
        person.title ? h('span', { className: 'stoa-sub' }, person.title) : null),
      person.email || person.phone || where ? h('span', { className: 'stoa-sub', style: { display: 'block', overflowWrap: 'anywhere', marginTop: 2 } },
        [person.email, person.phone, where].filter(Boolean).join(' · ')) : null),
    remove ? h('button', { type: 'button', className: 'stoa-icon', style: { width: 24, height: 24 }, disabled: busy, title: 'Take ' + person.name + ' off',
      'aria-label': 'Remove ' + person.name, onClick: remove }, h(Icon, { name: 'x', size: 12 })) : null)
}

/** Recent activity across several records, each line naming its record. */
function Lately({ entries, openRecord }) {
  if (!entries.length) return h('p', { className: 'stoa-sub' }, 'Nothing logged yet.')
  return h('ol', { className: 'stoa-timeline' }, entries.map((entry, index) => h('li', { key: index, className: 'stoa-tl', 'data-kind': entry.kind },
    h('span', { className: 'stoa-tlkind' }, LOG_KINDS[entry.kind] || cap(entry.kind)),
    h('div', { className: 'stoa-grow' },
      h('div', { className: 'stoa-tltext' }, h('button', { type: 'button', className: 'stoa-proplink stoa-name', onClick: () => openRecord(entry.deal) }, entry.name), '  ' + entry.text),
      h('div', { className: 'stoa-sub' }, [ago(entry.at), entry.by].filter(Boolean).join(' · '))))))
}

function GroupPage({ name, state, sessionId, back, backLabel, crumbs, jumpTo, openRecord, openClient, onRenamed, drawer }) {
  const query = useQuery({ queryKey: ['stoa', 'group', name], queryFn: () => rest('/group', { method: 'POST', body: { name } }), staleTime: 1500 })
  const blank = { name: '', email: '', title: '', role: '', phone: '' }
  const [draft, setDraft] = useState(null) // null until something is edited
  const [editing, setEditing] = useState(false)
  const [note, setNote] = useState(null) // the notes, while being edited
  const [busy, setBusy] = useState(false)
  const [addingPerson, setAddingPerson] = useState(false)
  const [addingRecord, setAddingRecord] = useState(false)
  const [v, setV] = useState(blank)
  const data = query.data
  if (query.error) return h('div', null, drawer ? null : h(BackRow, { back, label: backLabel, crumbs, onJump: jumpTo }), h('div', { className: 'stoa-box stoa-sub' }, 'That one is no longer on the desk.'))
  if (!data) return h('div', null, drawer ? null : h(BackRow, { back, label: backLabel, crumbs, onJump: jumpTo }), h('div', { className: 'stoa-sub' }, 'Loading…'))
  const pb = state.playbook, group = data.group, term = pb.terms.group
  const company = data.company // set when a group here is a company: one place for both
  const was = { title: group.name, client: group.client, status: group.status, value: group.value ? String(group.value) : '', note: group.note, fields: {},
    domain: company ? company.domain : '' }
  const now = draft || was
  const set = patch => setDraft({ ...now, ...patch })
  const fact = item => (item.key in now.fields ? now.fields[item.key] : item.value)
  const send = (path, body, said) => {
    setBusy(true)
    return rest(path, { method: 'POST', body })
      .then(result => { refresh(); if (said) host.notify({ kind: 'success', message: said }); return result })
      .catch(error => { host.notifyError(error, 'Stoa could not save that'); return null })
      .then(result => { setBusy(false); return result })
  }
  const saveNote = () => send('/group', { name: group.name, note: note }, 'Notes saved on ' + group.name + '.').then(result => { if (result) setNote(null) })
  const save = async () => {
    const body = { name: group.name, status: now.status, fields: now.fields }
    if (!company) body.client = now.client
    if (now.value.trim() !== was.value) body.value = now.value.trim() === '' ? 0 : now.value.trim()
    if (company && now.domain.trim().toLowerCase() !== (company.domain || '')) { body.company = company.name; body.domain = now.domain.trim() }
    const saved = await send('/group', body, 'Saved on ' + group.name + '.')
    if (!saved) return
    const title = now.title.trim()
    setDraft(null)
    setEditing(false)
    if (title && title !== group.name) {
      const moved = await send('/group', { name: group.name, to: title }, 'Renamed to ' + title + '.')
      if (moved && onRenamed) onRenamed(moved.group.name)
    }
  }
  const addPerson = () => {
    if (!v.name.trim() || busy) return
    send('/group/person', { verb: 'add', group: group.name, ...v }).then(result => {
      if (!result) return
      if (result.exists) host.notify({ kind: 'info', message: v.name.trim() + ' is already here.' })
      setV(blank)
      setAddingPerson(false)
    })
  }
  const enter = event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) addPerson() }
  const field = key => event => setV({ ...v, [key]: event.target.value })
  const exportIt = share => send('/export', { group: group.name, share }).then(file => {
    if (!file) return
    download(file.filename, file.csv, 'text/csv')
    host.notify({ kind: 'success', message: plural(file.rows, pb.terms.deal, pb.terms.deals) + ' exported: only ' + group.name + (share ? ', without your own columns.' : '.') })
  })
  const stats = [['Open', data.open ? data.open + (data.open_value ? ' · ' + money(data.open_value, pb.currency) : '') : '0'],
    [pb.won.label, data.won ? data.won + (data.won_value ? ' · ' + money(data.won_value, pb.currency) : '') : '0'],
    [pb.lost.label, String(data.lost)], ['Last touch', ago(data.last_touch) || '—']]
  const sub = company ? [company.domain, group.status !== 'open' ? group.status_label.toLowerCase() : ''].filter(Boolean).join(' · ')
    : [group.client ? 'for ' + group.client : 'No client named yet', group.status !== 'open' ? group.status_label.toLowerCase() : ''].filter(Boolean).join(' · ')
  const ours = data.people.filter(person => person.on === 'group'), theirs = data.people.filter(person => person.on !== 'group')
  const covered = new Set(data.people.map(p => (roleInfo(p.role) || {}).kind).filter(k => k && k !== 'other'))
  const colDetails = h('div', { className: 'stoa-rpcol' },
    h(Section, { title: 'Details', aside: h(Btn, { kind: 'quiet', onClick: () => { setEditing(!editing); setDraft(null) } }, editing ? 'Close' : 'Edit') },
      editing ? h('div', null,
        h('div', { className: 'stoa-form', 'data-one': '1', style: { marginTop: 0 } },
          h(Field, { label: 'Name', value: now.title, onChange: event => set({ title: event.target.value }) }),
          company ? h(Field, { label: 'Email domain', value: now.domain, placeholder: 'kestrel.com', title: 'Mail from anyone at this domain is recognised as coming from here',
            onChange: event => set({ domain: event.target.value }) })
            : h(Field, { label: 'Client', value: now.client, placeholder: 'The company it is for', title: 'The company that pays: not always the company on a ' + pb.terms.deal,
              onChange: event => set({ client: event.target.value }) }),
          h(Field, { label: 'Status' },
            h('select', { className: 'stoa-field', value: now.status, onChange: event => set({ status: event.target.value }) },
              GROUP_STATUS.map(pair => h('option', { key: pair[0], value: pair[0] }, pair[1])))),
          noFees(state) ? null : h(Field, { label: cap(pb.terms.value) + ' for each ' + pb.terms.deal, value: now.value, placeholder: 'Left blank: each says its own',
            title: 'A new ' + pb.terms.deal + ' here takes this unless it brings its own', onChange: event => set({ value: event.target.value }) }),
          (group.facts || []).filter(item => !(noFees(state) && FEE_FACTS.includes(item.key))).map(item => h(Field, { key: item.key, label: item.label, value: fact(item), onChange: event => set({ fields: { ...now.fields, [item.key]: event.target.value } }) }))),
        h('div', { className: 'stoa-btns' }, h(Btn, { kind: 'primary', disabled: busy || !now.title.trim() || !draft, onClick: save }, 'Save'),
          h(Btn, { kind: 'quiet', disabled: busy, onClick: () => { setDraft(null); setEditing(false) } }, 'Cancel')))
        : h(Facts, { rows: [company ? ['Email domain', company.domain ? company.domain + (company.domain_known ? '' : ' (from their email)') : ''] : ['Client', group.client],
          ['Status', group.status_label], ...(noFees(state) ? [] : [[cap(pb.terms.value) + ' for each ' + pb.terms.deal, group.value ? money(group.value, pb.currency) : '']])]
          .concat((group.facts || []).filter(item => !(noFees(state) && FEE_FACTS.includes(item.key))).map(item => [item.label, item.value])) })),
    h(Section, { title: 'Notes' },
      h('textarea', { className: 'stoa-field stoa-notes', style: { marginTop: 0 }, rows: 4, value: note === null ? group.note : note,
        placeholder: 'What to know about them: how they decide, what was agreed, what to avoid…', onChange: event => setNote(event.target.value) }),
      company && company.note && company.note !== (note === null ? group.note : note) ? h('p', { className: 'stoa-sub', style: { margin: '8px 0 0', whiteSpace: 'pre-line' } }, 'Kept on the company before: ' + company.note) : null,
      note !== null && note !== group.note ? h('div', { className: 'stoa-btns' }, h(Btn, { kind: 'primary', disabled: busy, onClick: saveNote }, 'Save notes'),
        h(Btn, { kind: 'quiet', disabled: busy, onClick: () => setNote(null) }, 'Cancel')) : null))
  const colDeals = h('div', { className: 'stoa-rpcol' },
    addingRecord ? h(NewRecord, { state, preset: { group: group.name, company: company ? company.name : '' }, close: () => setAddingRecord(false),
      opened: id => { setAddingRecord(false); if (id) openRecord(id) } }) : null,
    h(Section, { main: true, title: cap(pb.terms.deals) + ' (' + data.records.length + ')' },
      h(ByStage, { records: data.records, pb, openRecord, showCompany: !company })))
  const colPeople = h('div', { className: 'stoa-rpcol' },
    company && data.billing ? h(ClientBilling, { key: 'bill:' + group.name, name: group.name, billing: data.billing, pb }) : null,
    h(Section, { title: company ? 'Buying committee & people' : 'On their side', aside: h(Btn, { kind: 'quiet', onClick: () => setAddingPerson(!addingPerson) }, addingPerson ? 'Close' : '+  Person') },
      company && data.people.length > 0 && !addingPerson ? h('div', { className: 'stoa-committee' },
        h('span', { className: 'stoa-committee-roles' },
          h('b', { style: { fontWeight: 600, color: 'var(--ui-text-primary)' } }, plural(data.people.length, 'contact', 'contacts')),
          covered.has('buyer') ? h('span', null, '· Economic Buyer ✓') : null,
          covered.has('champion') ? h('span', null, '· Champion ✓') : null,
          covered.has('evaluator') ? h('span', null, '· Evaluator ✓') : null)) : null,
      ours.map(person => h(PersonLine, { key: 'g' + person.id, person, openRecord, busy,
        remove: () => send('/group/person', { verb: 'remove', group: group.name, person: String(person.id) }) })),
      theirs.map(person => h(PersonLine, { key: 'r' + person.id, person, openRecord })),
      !data.people.length && !addingPerson ? h('div', { className: 'stoa-sub' }, company ? 'Nobody yet.' : 'Nobody yet. Add the people you deal with there, and what they send is recognised.') : null,
      addingPerson ? h('div', null,
        h('div', { className: 'stoa-form', 'data-one': '1' },
          h(Field, { label: 'Name', autoFocus: true, value: v.name, onChange: field('name'), onKeyDown: enter }),
          h(Field, { label: 'Role here', value: v.role, placeholder: company ? 'Economic buyer, champion…' : 'Hiring manager, sponsor…', onChange: field('role'), onKeyDown: enter }),
          h(Field, { label: 'Title', value: v.title, onChange: field('title'), onKeyDown: enter }),
          h(Field, { label: 'Email', type: 'email', value: v.email, onChange: field('email'), onKeyDown: enter }),
          h(Field, { label: 'Phone', type: 'tel', value: v.phone, onChange: field('phone'), onKeyDown: enter })),
        company ? h(RolePresets, { value: v.role, onPick: role => setV({ ...v, role }) }) : null,
        h('div', { className: 'stoa-btns' }, h(Btn, { kind: 'primary', disabled: busy || !v.name.trim(), onClick: addPerson }, 'Add'))) : null),
    h(Section, { title: 'Lately' }, h(Lately, { entries: data.activity || [], openRecord })))
  return h('div', { className: 'stoa-rp' },
    drawer ? null : h(BackRow, { back, label: backLabel, crumbs, onJump: jumpTo }),
    h('div', { className: 'stoa-rphead' },
      h('div', { className: 'stoa-grow' },
        h('div', { className: 'stoa-eyebrow' }, cap(term)),
        h('div', { className: 'stoa-rptitle-row' },
          h('h2', { className: 'stoa-rptitle' }, group.name),
          drawer ? null : h(PinBtn, { state, kind: 'group', id: group.name, name: group.name, sub: cap(term) })),
        !company && group.client ? h('div', { className: 'stoa-rpwhere' }, 'for ', h('button', { type: 'button', className: 'stoa-proplink', onClick: () => openClient(group.client) }, group.client),
          group.status !== 'open' ? h('span', { className: 'stoa-sub' }, '  ·  ' + group.status_label.toLowerCase()) : null)
          : sub ? h('div', { className: 'stoa-rpwhere stoa-sub' }, sub) : null),
      h('div', { className: 'stoa-rpstats' }, stats.map(pair => h('div', { key: pair[0] }, h('span', { className: 'stoa-eyebrow' }, pair[0]), h('b', null, pair[1]))))),
    h('div', { className: 'stoa-rpbar', 'data-plain': '1' },
      h('div', { className: 'stoa-btns', style: { marginTop: 0 } },
        h(Btn, { kind: 'primary', onClick: () => setAddingRecord(!addingRecord) }, addingRecord ? 'Close' : '+  New ' + pb.terms.deal + ' here'),
        data.records.length ? h(Btn, { disabled: busy, title: 'A CSV of the ' + pb.terms.deals + ' here and nothing else, with every column', onClick: () => exportIt(false) }, 'Export') : null,
        data.records.length && !company ? h(Btn, { disabled: busy, title: 'The copy to hand the client: no value, owner, next steps, dates or sources', onClick: () => exportIt(true) }, 'Copy to share') : null)),
    drawer
      ? h('div', { className: 'stoa-rpcol', style: { marginTop: 14 } }, colDeals, colPeople, colDetails)
      : h('div', { className: 'stoa-rpgrid' }, colDetails, colDeals, colPeople))
}

function CompanyPage({ name, state, back, backLabel, crumbs, jumpTo, openRecord, openGroup, drawer }) {
  const query = useQuery({ queryKey: ['stoa', 'company', name], queryFn: () => rest('/company', { method: 'POST', body: { name } }), staleTime: 1500 })
  const [note, setNote] = useState(null) // null until edited
  const [domain, setDomain] = useState(null)
  const [busy, setBusy] = useState(false)
  const data = query.data
  if (query.error) return h('div', null, drawer ? null : h(BackRow, { back, label: backLabel, crumbs, onJump: jumpTo }), h('div', { className: 'stoa-box stoa-sub' }, 'Nothing on the desk is at that company any more.'))
  if (!data) return h('div', null, drawer ? null : h(BackRow, { back, label: backLabel, crumbs, onJump: jumpTo }), h('div', { className: 'stoa-sub' }, 'Loading…'))
  const pb = state.playbook, company = data.company || { name, domain: '', note: '' }
  const changed = (note !== null && note !== company.note) || (domain !== null && domain.trim().toLowerCase() !== company.domain)
  const save = () => {
    setBusy(true)
    rest('/company', { method: 'POST', body: { name: company.name, note: note === null ? company.note : note, domain: domain === null ? company.domain : domain } })
      .then(() => { refresh(); setNote(null); setDomain(null); host.notify({ kind: 'success', message: 'Saved on ' + company.name + '.' }) })
      .catch(error => host.notifyError(error, 'Stoa could not save that'))
      .then(() => setBusy(false))
  }
  const stats = [['Open', data.open ? data.open + (data.open_value ? ' · ' + money(data.open_value, pb.currency) : '') : '0'],
    [pb.won.label, data.won ? data.won + (data.won_value ? ' · ' + money(data.won_value, pb.currency) : '') : '0'],
    [pb.lost.label, String(data.lost || 0)], ['Last touch', ago(data.last_touch) || '—']]
  const groups = uniq((data.records || []).map(record => record.group))
  return h('div', { className: 'stoa-rp' },
    drawer ? null : h(BackRow, { back, label: backLabel, crumbs, onJump: jumpTo }),
    h('div', { className: 'stoa-rphead' },
      h('div', { className: 'stoa-grow' },
        h('div', { className: 'stoa-eyebrow' }, 'Company'),
        h('div', { className: 'stoa-rptitle-row' },
          h('h2', { className: 'stoa-rptitle' }, company.name),
          drawer ? null : h(PinBtn, { state, kind: 'company', id: company.name, name: company.name, sub: 'Company' })),
        h('div', { className: 'stoa-rpwhere stoa-sub' }, company.domain || 'No email domain known yet')),
      h('div', { className: 'stoa-rpstats' }, stats.map(pair => h('div', { key: pair[0] }, h('span', { className: 'stoa-eyebrow' }, pair[0]), h('b', null, pair[1]))))),
    h('div', { className: 'stoa-rpgrid' },
      h('div', { className: 'stoa-rpcol' },
        h(Section, { title: 'Details' },
          h('div', { className: 'stoa-form', 'data-one': '1', style: { marginTop: 0 } },
            h(Field, { label: 'Email domain', value: domain === null ? company.domain : domain, placeholder: 'kestrel.com',
              title: 'Mail from anyone at this domain is recognised as coming from this company', onChange: event => setDomain(event.target.value) })),
          groups.length ? h('div', { style: { marginTop: 12 } }, h('small', { className: 'stoa-eyebrow' }, cap(pb.terms.groups)),
            groups.map(item => h('div', { key: item }, h('button', { type: 'button', className: 'stoa-proplink stoa-alink', onClick: () => openGroup(item) }, item)))) : null,
          h('small', { className: 'stoa-eyebrow', style: { display: 'block', marginTop: 12 } }, 'Notes'),
          h('textarea', { className: 'stoa-field stoa-notes', rows: 4, value: note === null ? company.note : note, placeholder: 'What is worth remembering about them: how they buy, who decides, when their year ends…',
            onChange: event => setNote(event.target.value) }),
          changed ? h('div', { className: 'stoa-btns' }, h(Btn, { kind: 'primary', disabled: busy, onClick: save }, 'Save'),
            h(Btn, { kind: 'quiet', disabled: busy, onClick: () => { setNote(null); setDomain(null) } }, 'Cancel')) : null)),
      h('div', { className: 'stoa-rpcol' },
        h(Section, { main: true, title: cap(pb.terms.deals) + ' here (' + (data.records || []).length + ')' },
          h(ByStage, { records: data.records || [], pb, openRecord }))),
      h('div', { className: 'stoa-rpcol' },
        h(Section, { title: 'People there' },
          (data.people || []).length ? data.people.map((person, index) => h(PersonLine, { key: index, person: { ...person, on: 'record' }, openRecord }))
            : h('div', { className: 'stoa-sub' }, 'Nobody yet.')),
        h(Section, { title: 'Lately' }, h(Lately, { entries: (data.activity || []).map(entry => ({ ...entry, deal: entry.deal || entry.record })), openRecord })))))
}
