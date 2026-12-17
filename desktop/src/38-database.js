// -- the database: every account, deal and person on the desk, to look through ------------------------
// The Pipeline tab shows work by stage. This shows everything that is kept, as rows: search it, filter it, sort it,
// group it, choose the columns, and keep a way of looking as a view. The rows come from the plugin's backend; all of
// the looking is done here, so it answers as fast as you can click.
const DB_THINGS = [['accounts', 'Accounts'], ['deals', 'Deals'], ['people', 'People']]
const DB_OPS = {
  text: [['contains', 'contains'], ['not_contains', 'does not contain'], ['is', 'is'], ['is_not', 'is not'], ['empty', 'is empty'], ['not_empty', 'is not empty']],
  pick: [['is', 'is'], ['is_not', 'is not'], ['empty', 'is empty'], ['not_empty', 'is not empty']],
  number: [['gt', 'is at least'], ['lt', 'is at most'], ['is', 'is exactly']],
  date: [['next', 'is due within (days)'], ['last', 'was in the last (days)'], ['older', 'was more than (days) ago'], ['before', 'is before'], ['after', 'is after'], ['empty', 'is empty'], ['not_empty', 'is not empty']],
  yes: [['is', 'is']]
}
const DB_BARE = ['empty', 'not_empty']                    // these need no value
const DB_DAYS = ['next', 'last', 'older']                  // these take a number of days
const $db = atom({ thing: 'deals', accounts: null, deals: null, people: null })      // what is being looked at, kept while the page is open

const dbValue = (row, key) => (key.startsWith('fields.') ? (row.fields || {})[key.slice(7)] : row[key])
const dbText = value => (value === true ? 'Yes' : value === false ? 'No' : value === null || value === undefined ? '' : String(value))
const dbDay = offset => { const d = new Date(); d.setDate(d.getDate() + offset); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }
const dbKind = col => (col.type === 'money' || col.type === 'number' ? 'number' : col.type === 'date' ? 'date' : col.type === 'yes' ? 'yes' : col.type === 'pick' ? 'pick' : 'text')

/** The columns of each kind of row. `on` marks the ones shown until a person chooses otherwise. */
function dbColumns(thing, data, pb) {
  const terms = pb.terms, one = pb.group_is_company
  if (thing === 'deals') return [
    { key: 'name', label: cap(terms.deal), type: 'text', on: true },
    { key: 'company', label: cap(terms.company || 'company'), type: 'pick', on: true },
    { key: 'group', label: cap(terms.group), type: 'pick', on: !one },
    { key: 'status', label: 'Status', type: 'pick', on: true, order: ['Open', pb.won.label, pb.lost.label] },
    { key: 'stage', label: 'Stage', type: 'pick', on: true, order: data.stages },
    { key: 'delivery', label: 'After the win', type: 'pick', order: data.delivery },
    ...(noFees() ? [] : [{ key: 'value', label: cap(terms.value || 'value'), type: 'money', on: true }]),
    { key: 'owner', label: cap(terms.owner || 'owner'), type: 'pick', on: true },
    { key: 'next_step', label: 'Next step', type: 'text', on: true },
    { key: 'next_due', label: 'Due', type: 'date', on: true },
    { key: 'contact', label: 'Main contact', type: 'text', on: true },
    { key: 'contact_title', label: 'Contact title', type: 'text' },
    { key: 'email', label: 'Email', type: 'text' },
    { key: 'phone', label: 'Phone', type: 'text' },
    { key: 'linkedin', label: 'LinkedIn', type: 'text' },
    { key: 'people', label: 'People', type: 'number' },
    { key: 'source', label: 'Source', type: 'pick' },
    { key: 'close_on', label: 'Expected close', type: 'date' },
    { key: 'last_touch', label: 'Last touch', type: 'date', on: true },
    { key: 'stage_at', label: 'In stage since', type: 'date' },
    { key: 'created_at', label: 'Added', type: 'date' },
    { key: 'lost_reason', label: 'Lost because', type: 'pick' },
    { key: 'notes', label: 'Notes', type: 'text' }
  ].concat((data.fields || []).map(field => ({ key: 'fields.' + field.key, label: field.label, type: 'text' })))
  if (thing === 'accounts') return [
    { key: 'name', label: one ? cap(terms.group) : 'Company', type: 'text', on: true },
    { key: 'status', label: 'Status', type: 'pick', on: true, order: ['Customer', 'Open', 'Lost', 'On a map'] },
    { key: 'open', label: 'Open ' + terms.deals, type: 'number', on: true },
    { key: 'open_value', label: 'Open value', type: 'money', on: true },
    { key: 'won', label: pb.won.label, type: 'number' },
    { key: 'won_value', label: 'Won value', type: 'money', on: true },
    { key: 'lost', label: pb.lost.label, type: 'number' },
    { key: 'deals', label: 'All ' + terms.deals, type: 'number' },
    { key: 'people', label: 'People', type: 'number', on: true },
    { key: 'owners', label: cap(terms.owner || 'owner'), type: 'pick', many: true },
    { key: 'next_step', label: 'Next step', type: 'text', on: true },
    { key: 'next_due', label: 'Due', type: 'date', on: true },
    { key: 'last_touch', label: 'Last touch', type: 'date', on: true },
    { key: 'sources', label: 'Source', type: 'pick', many: true },
    { key: 'domain', label: 'Website', type: 'text' },
    { key: 'location', label: 'Location', type: 'text' },
    { key: 'size', label: 'Size', type: 'text' },
    { key: 'segment', label: 'Segment', type: 'pick' },
    { key: 'fit', label: 'Fit', type: 'number' },
    { key: 'maps', label: 'Market map', type: 'pick', many: true },
    { key: 'signal', label: 'Signal', type: 'text' },
    { key: 'note', label: 'Notes', type: 'text' },
    { key: 'created_at', label: 'Added', type: 'date' },
    { key: 'in_pipeline', label: 'In the pipeline', type: 'yes' }
  ]
  return [
    { key: 'name', label: 'Name', type: 'text', on: true },
    { key: 'title', label: 'Title', type: 'text', on: true },
    { key: 'company', label: 'Company', type: 'pick', on: true },
    { key: 'email', label: 'Email', type: 'text', on: true },
    { key: 'phone', label: 'Phone', type: 'text' },
    { key: 'linkedin', label: 'LinkedIn', type: 'text' },
    { key: 'role', label: 'Role', type: 'text', on: true },
    { key: 'record_names', label: 'On', type: 'text', on: true },
    { key: 'record_count', label: cap(terms.deals), type: 'number' },
    { key: 'open', label: 'Open ' + terms.deals, type: 'number' },
    { key: 'kind', label: 'Kind', type: 'pick' },
    { key: 'last_touch', label: 'Last touch', type: 'date', on: true },
    { key: 'created_at', label: 'Added', type: 'date' },
    { key: 'note', label: 'Notes', type: 'text' }
  ]
}

/** The views that come with the tab. A person's own are kept by the backend and listed after these. */
function dbStarters(thing, data, pb) {
  const f = (field, op, value) => ({ field, op, value: value === undefined ? '' : String(value) })
  if (thing === 'deals') return [
    { id: '@all', name: 'All ' + pb.terms.deals, filters: [] },
    { id: '@open', name: 'Open', filters: [f('status', 'is', 'Open')], sort: { field: 'value', dir: 'desc' } },
    { id: '@due', name: 'Due this week', filters: [f('next_due', 'next', 7)], sort: { field: 'next_due', dir: 'asc' } },
    { id: '@unplanned', name: 'No next step', filters: [f('status', 'is_not', pb.lost.label), f('next_step', 'empty')] },
    { id: '@quiet', name: 'Quiet for two weeks', filters: [f('status', 'is', 'Open'), f('last_touch', 'older', 14)], sort: { field: 'last_touch', dir: 'asc' } }
  ].concat(data.delivery.length ? [{ id: '@won', name: 'After the win', filters: [f('status', 'is', pb.won.label)], group: 'delivery' }] : [{ id: '@won', name: pb.won.label, filters: [f('status', 'is', pb.won.label)] }])
    .concat([{ id: '@lost', name: pb.lost.label, filters: [f('status', 'is', pb.lost.label)], group: 'lost_reason' }, { id: '@stage', name: 'By stage', filters: [f('status', 'is', 'Open')], group: 'stage' }])
  if (thing === 'accounts') return [
    { id: '@in', name: 'In the pipeline', filters: [f('in_pipeline', 'is', 'Yes')] },
    { id: '@customers', name: 'Customers', filters: [f('status', 'is', 'Customer')], sort: { field: 'won_value', dir: 'desc' } },
    { id: '@nobody', name: 'Nobody named yet', filters: [f('in_pipeline', 'is', 'Yes'), f('people', 'is', 0)] },
    { id: '@map', name: 'On a map, not in the pipeline', filters: [f('status', 'is', 'On a map')], sort: { field: 'fit', dir: 'desc' },
      columns: ['name', 'status', 'segment', 'fit', 'size', 'location', 'signal', 'maps'] },
    { id: '@all', name: 'All accounts', filters: [] }
  ]
  return [
    { id: '@all', name: 'All people', filters: [] },
    { id: '@active', name: 'On open ' + pb.terms.deals, filters: [f('open', 'gt', 1)] },
    { id: '@noemail', name: 'No email yet', filters: [f('email', 'empty')] },
    { id: '@company', name: 'By company', filters: [], group: 'company' }
  ]
}

/** Whether a row passes one filter. */
function dbPass(row, filter, col) {
  const raw = dbValue(row, filter.field), text = dbText(raw).trim(), want = String(filter.value || '').trim()
  const kind = dbKind(col), nothing = kind === 'number' ? !Number(raw) : text === ''
  if (filter.op === 'empty') return nothing
  if (filter.op === 'not_empty') return !nothing
  if (want === '') return true                                   // a filter still being filled in holds nothing back
  const low = text.toLowerCase(), wanted = want.toLowerCase()
  const parts = col.many ? low.split(',').map(part => part.trim()) : [low]
  if (kind === 'number') {
    const n = Number(raw) || 0, w = Number(want)
    if (isNaN(w)) return true
    return filter.op === 'gt' ? n >= w : filter.op === 'lt' ? n <= w : filter.op === 'is_not' ? n !== w : n === w
  }
  if (kind === 'date') {
    const days = Math.max(0, Math.round(Number(want)) || 0), day = text.slice(0, 10)
    if (filter.op === 'next') return Boolean(day) && day <= dbDay(days)
    if (filter.op === 'last') return Boolean(day) && day >= dbDay(-days) && day <= dbDay(0)
    if (filter.op === 'older') return Boolean(day) && day < dbDay(-days)
    if (filter.op === 'before') return Boolean(day) && day < want
    if (filter.op === 'after') return Boolean(day) && day > want
    return true
  }
  if (filter.op === 'is') return parts.includes(wanted)
  if (filter.op === 'is_not') return !parts.includes(wanted)
  if (filter.op === 'contains') return low.includes(wanted)
  if (filter.op === 'not_contains') return !low.includes(wanted)
  return true
}

/** The rows a way of looking shows: several "is" on one column are either-or, everything else must all hold. */
function dbShown(rows, look, columns, shownCols) {
  const byKey = new Map(columns.map(col => [col.key, col]))
  const live = look.filters.filter(filter => byKey.has(filter.field))
  const either = new Map()
  const rest_ = []
  for (const filter of live) {
    if (filter.op === 'is' && String(filter.value || '').trim()) either.set(filter.field, (either.get(filter.field) || []).concat([filter]))
    else rest_.push(filter)
  }
  const words = look.search.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const searched = shownCols.map(col => col.key).concat(['name', 'company', 'email'])
  let out = rows.filter(row => rest_.every(filter => dbPass(row, filter, byKey.get(filter.field)))
    && [...either.values()].every(list => list.some(filter => dbPass(row, filter, byKey.get(filter.field))))
    && (!words.length || (() => { const hay = searched.map(key => dbText(dbValue(row, key))).join(' \n ').toLowerCase(); return words.every(word => hay.includes(word)) })()))
  const col = look.sort && byKey.get(look.sort.field)
  if (col) {
    const way = look.sort.dir === 'desc' ? -1 : 1, num = dbKind(col) === 'number'
    const rank = col.order ? new Map(col.order.map((label, index) => [label, index])) : null
    out = out.map((row, index) => [row, index]).sort((a, b) => {
      const x = dbValue(a[0], col.key), y = dbValue(b[0], col.key)
      const xe = num ? x === '' || x == null : !dbText(x), ye = num ? y === '' || y == null : !dbText(y)
      if (xe !== ye) return xe ? 1 : -1                         // nothing there goes last, whichever way it is sorted
      let d = 0
      if (num) d = (Number(x) || 0) - (Number(y) || 0)
      else if (rank && rank.has(x) && rank.has(y)) d = rank.get(x) - rank.get(y)
      else d = dbText(x).localeCompare(dbText(y), undefined, { numeric: true, sensitivity: 'base' })
      return d * way || a[1] - b[1]
    }).map(pair => pair[0])
  }
  return out
}

/** One filter, as a sentence you can change: the column, how it is compared, and with what. */
function DbFilter({ filter, columns, rows, change, remove }) {
  const col = columns.find(item => item.key === filter.field) || columns[0], kind = dbKind(col), ops = DB_OPS[kind]
  const values = useMemo(() => {
    if (kind !== 'pick' && kind !== 'yes') return []
    if (kind === 'yes') return ['Yes', 'No']
    const seen = new Set()
    for (const row of rows) for (const part of (col.many ? dbText(dbValue(row, col.key)).split(',') : [dbText(dbValue(row, col.key))])) if (part.trim()) seen.add(part.trim())
    const list = [...seen].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
    return col.order ? col.order.filter(label => seen.has(label)).concat(list.filter(label => !col.order.includes(label))) : list
  }, [rows, col.key])
  const setOp = op => change({ ...filter, op, value: DB_BARE.includes(op) ? '' : DB_DAYS.includes(op) !== DB_DAYS.includes(filter.op) || DB_BARE.includes(filter.op) ? (DB_DAYS.includes(op) ? '7' : '') : filter.value })
  const input = DB_BARE.includes(filter.op) ? null
    : (kind === 'pick' || kind === 'yes') ? h('select', { value: filter.value, 'aria-label': 'Value', onChange: event => change({ ...filter, value: event.target.value }) },
      [h('option', { key: '', value: '' }, 'choose…')].concat((values.includes(filter.value) || !filter.value ? values : [filter.value].concat(values)).map(value => h('option', { key: value, value }, value))))
      : kind === 'number' || DB_DAYS.includes(filter.op) ? h('input', { type: 'number', min: 0, value: filter.value, 'aria-label': DB_DAYS.includes(filter.op) ? 'Days' : 'Value', placeholder: DB_DAYS.includes(filter.op) ? 'days' : '0',
        onChange: event => change({ ...filter, value: event.target.value }) })
        : kind === 'date' ? h('input', { type: 'date', value: filter.value, 'aria-label': 'Date', onChange: event => change({ ...filter, value: event.target.value }) })
          : h('input', { value: filter.value, autoFocus: !filter.value, placeholder: 'type…', 'aria-label': 'Value', onChange: event => change({ ...filter, value: event.target.value }) })
  return h('span', { className: 'stoa-dbfilter' },
    h('b', null, col.label),
    h('select', { value: filter.op, 'aria-label': 'How ' + col.label + ' is compared', onChange: event => setOp(event.target.value) }, ops.map(pair => h('option', { key: pair[0], value: pair[0] }, pair[1]))),
    input,
    h('button', { type: 'button', className: 'stoa-icon', title: 'Remove this filter', 'aria-label': 'Remove the filter on ' + col.label, onClick: remove }, h(Icon, { name: 'x', size: 11 })))
}

/** What changing a cell saves, or null where the cell only shows something worked out from elsewhere.
 *  Every save goes the way the record's own page saves it, so it is logged there and can be taken back. */
function dbEditor(thing, row, col, pb, onConflict) {
  const key = col.key
  const send = (path, body) => rest(path, { method: 'POST', body }).then(result => { refresh(); if (result && result.last) offerUndo(result.last); return result || true })
    .catch(error => {
      const conflict = error && ((error.body && error.body.conflict) || error.conflict)
      if (conflict && onConflict) { onConflict(conflict); return null }
      host.notifyError(error, 'Stoa could not save that'); return null
    })
  const update = body => act(row.id, { verb: 'update', ...body })
  if (thing === 'deals') {
    if (key === 'stage') return row.state === 'open' ? { kind: 'choice', options: pb.stages.map(stage => [stage.id, stage.label]), value: row.stage_id, save: value => act(row.id, { verb: 'move', stage: value }) } : null
    if (key === 'delivery') return row.state === 'won' && (pb.delivery || []).length ? { kind: 'choice', options: pb.delivery.map(item => [item.id, item.label]), value: row.delivery_id, save: value => update({ delivery: value }) } : null
    if (key === 'next_step' || key === 'next_due') return row.working ? { kind: key === 'next_due' ? 'date' : 'text', save: value => update({ [key]: value }) } : null
    if (key === 'name') return { kind: 'text', must: true, save: value => update({ name: value }) }
    if (key === 'value') return { kind: 'number', save: value => update({ value: value === '' ? 0 : Number(value) }) }
    if (key === 'close_on') return { kind: 'date', save: value => update({ close_on: value }) }
    if (key === 'owner' || key === 'source') return { kind: 'suggest', save: value => update({ [key]: value }) }
    if (key === 'notes') return { kind: 'text', save: value => update({ notes: value }) }
    if (key.startsWith('fields.')) return { kind: 'text', save: value => update({ fields: { [key.slice(7)]: value } }) }
    return null
  }
  if (thing === 'people') {
    const how = row.edit || {}
    if (!['name', 'title', 'role', 'email', 'phone', 'linkedin'].includes(key)) return null
    const must = key === 'name'
    const kind = key === 'role' ? 'suggest' : 'text'
    if (how.record) return { kind, must, save: value => act(how.record, { verb: 'update', ...(key === 'title' || key === 'role' ? { fields: { [key]: value } } : { [key]: value }) }) }
    const body = value => ({ verb: 'update', person: how.person, [key === 'name' ? 'new_name' : key]: value })
    if (how.deal) return { kind, must, save: value => send('/deal/' + encodeURIComponent(how.deal) + '/person', body(value)) }
    if (how.group) return { kind, must, save: value => send('/group/person', { ...body(value), group: how.group }) }
    return null
  }
  if ((key === 'domain' || key === 'note') && row.in_pipeline) return { kind: 'text', save: value => send('/company', { name: row.name, [key]: value }) }
  return null
}

/** A cell while it is being changed. Enter or a click elsewhere saves; Escape leaves it as it was. */
function DbEdit({ editor, start, suggestions, done }) {
  const [value, setValue] = useState(start)
  const [busy, setBusy] = useState(false)
  const left = useRef(false)
  const commit = next => {
    if (busy || left.current) return
    const clean = typeof next === 'string' ? next.trim() : next
    if (String(clean) === String(start) || (editor.must && !clean)) { left.current = true; done(); return }
    setBusy(true)
    Promise.resolve(editor.save(clean)).then(result => { left.current = true; done(result ? clean : undefined) })
  }
  const keys = event => {
    if (event.key === 'Escape') { event.stopPropagation(); left.current = true; done() }
    else if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); commit(value) }
  }
  if (editor.kind === 'choice') return h('select', { className: 'stoa-dbedit', autoFocus: true, value, disabled: busy, 'aria-label': 'Change it',
    onChange: event => { setValue(event.target.value); commit(event.target.value) }, onBlur: () => { if (!busy && !left.current) { left.current = true; done() } }, onKeyDown: keys },
  editor.options.map(pair => h('option', { key: pair[0], value: pair[0] }, pair[1])))
  const listId = editor.kind === 'suggest' ? 'stoa-dbsuggest' : undefined
  return h('span', null,
    h('input', { className: 'stoa-dbedit', autoFocus: true, disabled: busy, value, list: listId, 'aria-label': 'Change it',
      type: editor.kind === 'number' ? 'number' : editor.kind === 'date' ? 'date' : 'text', min: editor.kind === 'number' ? 0 : undefined, step: editor.kind === 'number' ? 'any' : undefined,
      onFocus: event => { if (editor.kind !== 'date' && event.target.select) event.target.select() },
      onChange: event => setValue(event.target.value), onBlur: () => commit(value), onKeyDown: keys }),
    listId ? h('datalist', { id: listId }, (suggestions || []).map(item => h('option', { key: item, value: item }))) : null)
}

/** One cell, drawn for what it holds. A name opens what it names. A cell that can be changed is changed in place:
 *  press it. Everything can be selected and copied, a cell being changed included. */
function DbCell({ row, col, thing, pb, currency, open, editor, editing, patched, edit, done, suggestions }) {
  const raw = patched !== undefined ? patched : dbValue(row, col.key), text = dbText(raw)
  const number = dbKind(col) === 'number'
  if (editing && editor) return h('td', { 'data-num': '0', 'data-editing': '1' },
    h(DbEdit, { editor, start: editor.kind === 'choice' ? editor.value || '' : col.type === 'date' ? text.slice(0, 10) : number ? (Number(raw) ? String(raw) : '') : text, suggestions, done }))
  // Pressing a cell that can be changed changes it, unless the press was the end of selecting its text.
  const press = editor && col.key !== 'name' ? () => { if (!String(window.getSelection ? window.getSelection() : '').trim()) edit() } : undefined
  const props = { 'data-num': number ? '1' : '0', 'data-edit': editor && col.key !== 'name' ? '1' : '0', title: editor && col.key !== 'name' ? (text.length > 28 ? text + '\n' : '') + 'Press to change' : text.length > 28 ? text : undefined, onClick: press }
  if (col.key === 'name') return h('td', { 'data-num': '0' }, h('span', { className: 'stoa-dbname' },
    open && open.row ? h('button', { type: 'button', className: 'stoa-proplink stoa-name', onClick: open.row }, text || '—') : h('span', { className: 'stoa-name' }, text || '—'),
    editor ? h('button', { type: 'button', className: 'stoa-icon stoa-dbrename', title: 'Rename', 'aria-label': 'Rename ' + text, onClick: edit }, '✎') : null))
  if (!text || (number && !Number(raw))) return h('td', { ...props, 'data-empty': '1' }, col.type === 'number' && raw === 0 ? '0' : '—')
  if (col.type === 'money') return h('td', props, exact(Number(raw), currency) || '—')
  if (col.type === 'date') {
    const late = col.key === 'next_due' && text < today(), now = col.key === 'next_due' && text === today()
    return h('td', { ...props, 'data-tone': late ? 'bad' : now ? 'warn' : '' }, shortDate(text.slice(0, 10)) + (late ? ' · overdue' : now ? ' · today' : ''))
  }
  if (col.key === 'status') return h('td', props, h(Chip, { tone: text === pb.won.label || text === 'Customer' ? 'good' : '' }, text))
  if (col.key === 'role' && thing === 'people') return h('td', props, h(RoleBadge, { role: text }))
  if (col.key === 'fit') return h('td', { ...props, 'data-num': '0' }, h(Fit, { value: Number(raw) }))
  if (col.key === 'company' && open && open.company) return h('td', props, h('button', { type: 'button', className: 'stoa-proplink', onClick: event => open.company(text, Boolean(event && (event.metaKey || event.ctrlKey))) }, text))
  if (col.key === 'record_names' && thing === 'people' && open) return h('td', props, (row.records || []).map((item, index) => [index ? ', ' : null,
    h('button', { key: item.id, type: 'button', className: 'stoa-proplink', onClick: event => open.record(item.id, Boolean(event && (event.metaKey || event.ctrlKey))) }, item.name)]), row.record_count > (row.records || []).length ? ' and ' + (row.record_count - row.records.length) + ' more' : null)
  return h('td', props, text)
}

/** What can be done to the rows that are ticked: the same change to each, said once. */
function DbBulk({ thing, picked, pb, data, noun, suggestions, onDone, clear, exportRows, copyEmails, emails, onMerge }) {
  const [doing, setDoing] = useState(null)      // { kind, value, due } while a change is being filled in
  const [busy, setBusy] = useState(false)
  const n = picked.length
  const targets = thing === 'accounts' ? picked.flatMap(row => row.targets || []) : []
  const said = leftAsTheyWere
  const apply = (body, done) => {
    setBusy(true)
    rest('/database/change', { method: 'POST', body: { ids: picked.map(row => row.id), ...body } }).then(result => {
      setBusy(false)
      if (!result.ok) { host.notify({ kind: 'info', message: result.error }); return }
      refresh()
      setDoing(null)
      host.notify({ kind: 'success', message: done(result.changed) + said(result) + '  Each is logged on its record, where it can be taken back.' })
      onDone()
    }).catch(error => { setBusy(false); host.notifyError(error, 'Stoa could not make that change') })
  }
  const many = count => plural(count, noun[0], noun[1])
  const go = () => {
    const value = String(doing.value || '').trim()
    if (doing.kind === 'owner') apply({ set: { owner: value } }, count => (value ? value + ' now owns ' + many(count) + '.' : 'Owner cleared on ' + many(count) + '.'))
    else if (doing.kind === 'source') apply({ set: { source: value } }, count => 'Source set on ' + many(count) + '.')
    else if (doing.kind === 'next') apply({ set: { next_step: value, next_due: doing.due || '' } }, count => 'Next step set on ' + many(count) + '.')
    else if (doing.kind === 'close') apply({ set: { close_on: value } }, count => 'Expected close set on ' + many(count) + '.')
    else if (doing.kind === 'stage') apply({ stage: value }, count => many(count) + ' moved to ' + ((pb.stages.find(stage => stage.id === value) || {}).label || value) + '.')
    else if (doing.kind === 'lost') apply({ lost: value }, count => many(count) + ' closed as ' + pb.lost.label.toLowerCase() + '.')
  }
  const track = () => {
    setBusy(true)
    rest('/targets', { method: 'POST', body: { verb: 'track', ids: targets.slice(0, 50) } }).then(result => {
      setBusy(false); refresh(); onDone()
      const added = (result.added || []).length
      host.notify({ kind: added ? 'success' : 'info', message: added ? plural(added, 'company is', 'companies are') + ' now in the pipeline, each with what the map knows.' : 'Nothing was added: ' + ((result.skipped || [])[0] || 'they are already in the pipeline.') })
    }).catch(error => { setBusy(false); host.notifyError(error, 'Stoa could not add those') })
  }
  const ready = doing && (doing.kind === 'owner' || (doing.kind === 'next' ? Boolean(String(doing.value || '').trim() || doing.due) : Boolean(String(doing.value || '').trim())))
  const set = patch => setDoing({ ...doing, ...patch })
  const enter = event => { if (event.key === 'Enter' && ready && !busy) go(); if (event.key === 'Escape') setDoing(null) }
  const form = !doing ? null
    : doing.kind === 'stage' ? h('select', { className: 'stoa-select', autoFocus: true, value: doing.value, 'aria-label': 'Stage', onChange: event => set({ value: event.target.value }) },
      [h('option', { key: '', value: '' }, 'Move to…')].concat(pb.stages.map(stage => h('option', { key: stage.id, value: stage.id }, stage.label))))
      : doing.kind === 'lost' ? h('select', { className: 'stoa-select', autoFocus: true, value: doing.value, 'aria-label': 'Why', onChange: event => set({ value: event.target.value }) },
        [h('option', { key: '', value: '' }, 'Why…')].concat((pb.lost.reasons || []).concat(['Other']).map(reason => h('option', { key: reason, value: reason }, reason))))
        : doing.kind === 'close' ? h('input', { className: 'stoa-field', type: 'date', autoFocus: true, value: doing.value, 'aria-label': 'Expected close', onChange: event => set({ value: event.target.value }), onKeyDown: enter })
          : [h('input', { key: 'v', className: 'stoa-field', autoFocus: true, value: doing.value, list: doing.kind === 'next' ? undefined : 'stoa-dbbulklist', onKeyDown: enter,
            placeholder: doing.kind === 'owner' ? 'Who owns them (empty for nobody)' : doing.kind === 'source' ? 'Where they came from' : 'The next step', 'aria-label': 'Value', onChange: event => set({ value: event.target.value }) }),
            doing.kind === 'next' ? h('input', { key: 'd', className: 'stoa-field', type: 'date', value: doing.due || '', min: today(), 'aria-label': 'Due', style: { width: 140 }, onChange: event => set({ due: event.target.value }), onKeyDown: enter }) : null,
            doing.kind === 'next' ? null : h('datalist', { key: 'l', id: 'stoa-dbbulklist' }, (suggestions[doing.kind] || []).map(item => h('option', { key: item, value: item })))]
  const start = (kind, label) => h(Btn, { key: kind, disabled: busy, onClick: () => setDoing({ kind, value: '', due: '' }) }, label)
  const NAMES = { owner: 'Owner', source: 'Source', next: 'Next step', close: 'Expected close', stage: 'Stage', lost: pb.lost.label }
  return h('div', { className: 'stoa-dbbulk stoa-bulkbar', role: 'region', 'aria-label': 'What to do with the rows ticked' },
    h('span', { className: 'stoa-bulkcount' }, plural(n, noun[0], noun[1]) + ' selected'),
    doing
      ? [h('span', { key: 'what', className: 'stoa-eyebrow' }, NAMES[doing.kind]), h('span', { key: 'form', className: 'stoa-dbbulkform' }, form),
        h(Btn, { key: 'go', kind: doing.kind === 'lost' ? 'danger' : 'primary', disabled: busy || !ready, onClick: go }, busy ? 'Saving…' : 'Apply to ' + n),
        h(Btn, { key: 'no', kind: 'quiet', disabled: busy, onClick: () => setDoing(null) }, 'Cancel')]
      : (thing === 'deals' ? [
          start('owner', 'Set owner'),
          start('stage', 'Move to stage'),
          start('next', 'Set next step'),
          h('select', {
            key: 'snooze',
            className: 'stoa-select',
            value: '',
            disabled: busy,
            'aria-label': 'Snooze selected',
            onChange: async e => {
              const v = e.target.value
              if (!v) return
              setBusy(true)
              await batchSnoozeDeals(picked.map(r => r.id), Number(v))
              setBusy(false)
              onDone()
            }
          },
            h('option', { value: '' }, 'Snooze…'),
            h('option', { value: '1' }, 'Tomorrow (1d)'),
            h('option', { value: '3' }, 'In 3 days'),
            h('option', { value: '7' }, 'Next week (7d)'),
            h('option', { value: '0' }, 'Wake up')),
          start('source', 'Set source'),
          start('close', 'Set close'),
          start('lost', 'Close ' + pb.lost.label.toLowerCase())
        ] : [])
        .concat(targets.length ? [h(Btn, { key: 'track', kind: 'go', disabled: busy, title: 'Open a ' + pb.terms.deal + ' for each company that is on a map and not yet in the pipeline', onClick: track }, busy ? 'Adding…' : 'Add ' + targets.length + ' to the pipeline')] : [])
        .concat(n === 2 && onMerge ? [h(Btn, { key: 'merge', kind: 'primary', disabled: busy, title: 'Merge these 2 duplicate ' + noun[1], onClick: () => onMerge(picked) }, 'Merge 2')] : [])
        .concat([
          h(Btn, { key: 'ask', kind: 'go', disabled: busy, onClick: () => prefillBulkPrompt(noun[1], picked) }, '✦  Ask Stoa'),
          h('span', { key: 'gap', className: 'stoa-grow' }),
          emails.length ? h(Btn, { key: 'copy', kind: 'quiet', onClick: copyEmails }, 'Copy ' + plural(emails.length, 'email', 'emails')) : null,
          h(Btn, { key: 'csv', kind: 'quiet', onClick: exportRows }, 'Export CSV'),
          h(Btn, { key: 'clear', kind: 'quiet', onClick: clear }, 'Clear')
        ]))
}

function Database({ state, openRecord, openGroup, openCompany, openPerson, openMap }) {
  const pb = state.playbook
  const query = useQuery({ queryKey: ['stoa', 'database', state.pipeline || ''], queryFn: () => rest('/database'), refetchInterval: 20000, staleTime: 1500 })
  const db = useValue($db)
  const [saving, setSaving] = useState(null)            // the name being typed for a view, or null
  const [shut, setShut] = useState({})                  // the groups folded away
  const [editing, setEditing] = useState(null)          // the cell being changed: { row, col }
  const [patches, setPatches] = useState({})            // what was just saved, shown until the desk answers with it
  const [picked, setPicked] = useState(() => new Set()) // the rows ticked
  const [collision, setCollision] = useState(null)      // contact email collision: { source, target, name, email }
  const lastPick = useRef(null)
  // Where you were (accounts, deals or people; the view, its filters and columns) is there when you come back.
  useEffect(() => {
    const kept = storage ? storage.get('database', null) : null
    if (kept && typeof kept === 'object' && DB_THINGS.some(pair => pair[0] === kept.thing)) $db.set({ thing: kept.thing, accounts: kept.accounts || null, deals: kept.deals || null, people: kept.people || null })
  }, [])
  useEffect(() => { if (storage) storage.set('database', db) }, [db])
  const data = query.data
  const thing = db.thing
  const columns = useMemo(() => (data ? dbColumns(thing, data, pb) : []), [data, thing, pb])
  const starters = useMemo(() => (data ? dbStarters(thing, data, pb) : []), [data, thing, pb])
  useEffect(() => { setPatches({}) }, [data])
  useEffect(() => {
    if (!picked.size) return undefined
    const onEsc = event => {
      if (event.key !== 'Escape' || event.defaultPrevented || !deskShowing()) return
      if (editing || saving !== null || document.querySelector('[aria-modal="true"], dialog[open], .stoa-insp')) return
      const el = event.target
      if (el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName || ''))) return
      event.preventDefault()
      setPicked(new Set())
    }
    window.addEventListener('keydown', onEsc)
    return () => window.removeEventListener('keydown', onEsc)
  }, [picked.size, Boolean(editing), saving !== null])
  if (!data) return h(Unavailable, { error: query.error, loading: query.isLoading })
  const rows = data[thing] || []
  const kept = (data.views || []).filter(view => view.object === thing)
  const views = starters.filter(view => view.id !== '@map' || (data.accounts || []).some(row => !row.in_pipeline)).concat(kept)
  const blank = view => ({ view: view.id, filters: (view.filters || []).map(item => ({ ...item })), search: view.search || '', sort: view.sort && view.sort.field ? { ...view.sort } : null,
    group: view.group || '', columns: view.columns && view.columns.length ? view.columns.slice() : null })
  const look = db[thing] || blank(views[0])
  const set = patch => $db.set({ ...db, [thing]: { ...look, ...patch } })
  const current = views.find(view => view.id === look.view) || views[0]
  const pick = view => { $db.set({ ...db, [thing]: blank(view) }); setSaving(null); setShut({}); setEditing(null) }
  const keyOf = row => row.id || row.key
  const shownCols = (look.columns ? look.columns.map(key => columns.find(col => col.key === key)).filter(Boolean) : columns.filter(col => col.on))
  const cols = shownCols.some(col => col.key === 'name') ? shownCols : [columns[0]].concat(shownCols)
  const shown = dbShown(rows, look, columns, cols)
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  const base = blank(current)
  const edited = !same({ ...look, view: '' }, { ...base, view: '' })
  const own = !String(current.id).startsWith('@')
  const noun = { accounts: ['account', 'accounts'], deals: [pb.terms.deal, pb.terms.deals], people: ['person', 'people'] }[thing]
  // what a name opens
  const open = {
    record: openRecord,
    company: (name, full) => { const row = (data.accounts || []).find(item => sameName(item.name, name)); if (row && row.in_pipeline && pb.group_is_company && row.group) openGroup(row.group, full); else openCompany(name, full) },
    row: null
  }
  const opener = row => (thing === 'deals' ? event => openRecord(row.id, Boolean(event && (event.metaKey || event.ctrlKey)))
    : thing === 'accounts' ? (row.in_pipeline ? event => open.company(row.name, Boolean(event && (event.metaKey || event.ctrlKey))) : row.map_id ? () => openMap(row.map_id) : null)
      : openPerson ? event => { if (event && (event.metaKey || event.ctrlKey) && row.records && row.records.length) { openRecord(row.records[0].id, true); return } openPerson(row.key) }
        : (row.records && row.records.length ? () => openRecord(row.records[0].id) : null))
  // a number worth adding up, for the foot of the table and each group
  const sumCol = columns.find(col => col.key === (thing === 'deals' ? 'value' : thing === 'accounts' ? 'open_value' : ''))
  const total = list => (sumCol ? list.reduce((sum, row) => sum + (Number(dbValue(row, sumCol.key)) || 0), 0) : 0)
  // the breakdown: the rows by one column, to see the spread and press into it
  const facetCol = columns.find(col => col.key === (look.group || { deals: 'stage', accounts: 'status', people: 'company' }[thing]))
  const facetOf = row => (facetCol ? (facetCol.many ? dbText(dbValue(row, facetCol.key)).split(',').map(part => part.trim()).filter(Boolean) : [dbText(dbValue(row, facetCol.key))]) : [])
  const facets = (() => {
    if (!facetCol) return []
    // counted over the rows the other filters leave, so the values not picked stay there to press
    const among = look.filters.some(filter => filter.field === facetCol.key) ? dbShown(rows, { ...look, sort: null, filters: look.filters.filter(filter => filter.field !== facetCol.key) }, columns, cols) : shown
    const count = new Map()
    for (const row of among) for (const label of (facetOf(row).length ? facetOf(row) : [''])) count.set(label, (count.get(label) || 0) + 1)
    const list = [...count.entries()].map(([label, n]) => ({ label, n })).filter(item => item.label)
    const rank = facetCol.order ? new Map(facetCol.order.map((label, index) => [label, index])) : null
    const place = label => (rank && rank.has(label) ? rank.get(label) : 999)         // the playbook's order where it has one, then the commonest
    list.sort((a, b) => place(a.label) - place(b.label) || b.n - a.n || a.label.localeCompare(b.label))
    return list.slice(0, 9)
  })()
  const most = Math.max(1, ...facets.map(item => item.n))
  const facetOn = label => look.filters.some(filter => filter.field === facetCol.key && filter.op === 'is' && filter.value === label)
  const toggleFacet = label => set({ filters: facetOn(label) ? look.filters.filter(filter => !(filter.field === facetCol.key && filter.op === 'is' && filter.value === label))
    : look.filters.concat([{ field: facetCol.key, op: 'is', value: label }]) })
  // groups
  const groupCol = look.group ? columns.find(col => col.key === look.group) : null
  const sections = (() => {
    if (!groupCol) return [{ label: '', rows: shown }]
    const by = new Map()
    for (const row of shown) { const label = dbText(dbValue(row, groupCol.key)); by.set(label, (by.get(label) || []).concat([row])) }
    const list = [...by.entries()].map(([label, list_]) => ({ label, rows: list_ }))
    const rank = groupCol.order ? new Map(groupCol.order.map((label, index) => [label, index])) : null
    const place = label => (rank && rank.has(label) ? rank.get(label) : 999)
    list.sort((a, b) => (!a.label) - (!b.label) || place(a.label) - place(b.label) || (dbKind(groupCol) === 'number' ? Number(b.label) - Number(a.label) : a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' })))
    return list
  })()
  const sortBy = key => set({ sort: !look.sort || look.sort.field !== key ? { field: key, dir: ['money', 'number', 'date'].includes(columns.find(col => col.key === key).type) && key !== 'next_due' ? 'desc' : 'asc' }
    : look.sort.dir === (['money', 'number', 'date'].includes(columns.find(col => col.key === key).type) && key !== 'next_due' ? 'desc' : 'asc') ? { field: key, dir: look.sort.dir === 'asc' ? 'desc' : 'asc' } : null })
  const toggleCol = key => { const now = cols.map(col => col.key); const next = now.includes(key) ? now.filter(item => item !== key) : columns.map(col => col.key).filter(item => now.includes(item) || item === key); set({ columns: next }) }
  const addFilter = col => { const kind = dbKind(col); set({ filters: look.filters.concat([{ field: col.key, op: DB_OPS[kind][0][0], value: kind === 'date' ? '7' : kind === 'yes' ? 'Yes' : '' }]) }) }
  const keep = (name, id) => rest('/database/view', { method: 'POST', body: { id: id || '', name, object: thing, filters: look.filters.filter(filter => DB_BARE.includes(filter.op) || String(filter.value).trim()),
    search: look.search, sort: look.sort || {}, group: look.group, columns: look.columns || [] } })
    .then(result => {
      if (!result.ok) { host.notify({ kind: 'info', message: result.error }); return }
      queryClient.setQueryData(['stoa', 'database', state.pipeline || ''], old => (old ? { ...old, views: result.views } : old))
      $db.set({ ...db, [thing]: { ...look, view: result.view.id, filters: result.view.filters.map(item => ({ ...item })) } })
      setSaving(null)
      host.notify({ kind: 'success', message: id ? '“' + name + '” now opens like this.' : 'Kept as “' + name + '”. It is with the other views, marked with a star.' })
    }).catch(error => host.notifyError(error, 'Stoa could not keep that view'))
  const drop = view => rest('/database/view', { method: 'POST', body: { remove: view.id } }).then(result => {
    if (!result.ok) { host.notify({ kind: 'info', message: result.error }); return }
    queryClient.setQueryData(['stoa', 'database', state.pipeline || ''], old => (old ? { ...old, views: result.views } : old))
    $db.set({ ...db, [thing]: blank(starters[0]) })
    host.notify({ kind: 'success', message: '“' + view.name + '” is no longer kept. Nothing on the desk changed.' })
  }).catch(error => host.notifyError(error, 'Stoa could not remove that view'))
  const ticked = shown.filter(row => picked.has(keyOf(row)))        // the ticked rows that are on screen
  const scope = ticked.length ? ticked : shown
  const csv = () => {
    const cell = value => csvCell(dbText(value))
    download('stoa-' + thing + '-' + today() + '.csv', [cols.map(col => cell(col.label)).join(',')].concat(scope.map(row => cols.map(col => cell(dbValue(row, col.key))).join(','))).join('\n'), 'text/csv')
  }
  const emails = [...new Set(scope.map(row => String(row.email || '').trim()).filter(Boolean))]
  const suggestions = { owner: [...new Set((data.deals || []).map(row => row.owner).filter(Boolean))].sort(), source: [...new Set((data.deals || []).map(row => row.source).filter(Boolean))].sort(), role: ROLE_PRESETS }
  const order = sections.flatMap(section => (shut[section.label || '—'] ? [] : section.rows))
  const tick = (row, event) => {
    const key = keyOf(row), next = new Set(picked), on = !picked.has(key)
    const from = event && event.shiftKey && lastPick.current ? order.findIndex(item => keyOf(item) === lastPick.current) : -1, to = order.findIndex(item => keyOf(item) === key)
    const span = from >= 0 && to >= 0 ? order.slice(Math.min(from, to), Math.max(from, to) + 1) : [row]      // Shift ticks every row between this one and the last
    for (const item of span) { if (on) next.add(keyOf(item)); else next.delete(keyOf(item)) }
    lastPick.current = key
    setPicked(next)
  }
  const allTicked = shown.length > 0 && ticked.length === shown.length
  const tickAll = () => setPicked(allTicked ? new Set() : new Set(shown.map(keyOf)))
  const copyEmails = async () => {
    try { await navigator.clipboard.writeText(emails.join(', ')); host.notify({ kind: 'success', message: plural(emails.length, 'address', 'addresses') + ' copied.' }) }
    catch { host.notify({ kind: 'info', message: 'This window would not let Stoa copy. Add the Email column and select the addresses in the table.' }) }
  }
  const figure = [plural(shown.length, noun[0], noun[1]) + (shown.length !== rows.length ? ' of ' + rows.length : ''), sumCol && total(shown) ? money(total(shown), data.currency) + ' ' + sumCol.label.toLowerCase() : ''].filter(Boolean).join('  ·  ')
  const head = h('thead', null, h('tr', null, [h('th', { key: '@tick', className: 'stoa-dbtick' },
    h('input', { type: 'checkbox', checked: allTicked, ref: el => { if (el) el.indeterminate = ticked.length > 0 && !allTicked }, title: allTicked ? 'Untick them all' : 'Tick every row shown',
      'aria-label': allTicked ? 'Untick every row' : 'Tick every row shown', onChange: tickAll }))].concat(cols.map(col => h('th', { key: col.key, 'data-num': dbKind(col) === 'number' && col.key !== 'fit' ? '1' : '0', 'data-sorted': look.sort && look.sort.field === col.key ? '1' : '0',
    'aria-sort': look.sort && look.sort.field === col.key ? (look.sort.dir === 'asc' ? 'ascending' : 'descending') : 'none' },
    h('button', { type: 'button', title: 'Sort by ' + col.label.toLowerCase(), onClick: () => sortBy(col.key) }, col.label,
      look.sort && look.sort.field === col.key ? h('span', { 'aria-hidden': true }, look.sort.dir === 'asc' ? '↑' : '↓') : null))))))
  const body = sections.flatMap(section => {
    const folded = Boolean(shut[section.label || '—'])
    const lead = groupCol ? [h('tr', { key: 'g:' + section.label, className: 'stoa-dbgroup', onClick: () => setShut({ ...shut, [section.label || '—']: !folded }) },
      h('td', { colSpan: cols.length + 1 }, h('span', null,
        h('span', { className: 'stoa-sub', 'aria-hidden': true }, folded ? '▸' : '▾'),
        h('b', null, section.label || 'No ' + groupCol.label.toLowerCase()),
        h('span', { className: 'stoa-num' }, [String(section.rows.length), sumCol && total(section.rows) ? money(total(section.rows), data.currency) : ''].filter(Boolean).join('  ·  ')))))] : []
    return lead.concat(folded ? [] : section.rows.map(row => {
      const key = keyOf(row), on = picked.has(key)
      return h('tr', { key, 'data-on': on ? '1' : '0' },
        [h('td', { key: '@tick', className: 'stoa-dbtick' }, h('input', { type: 'checkbox', checked: on, 'aria-label': (on ? 'Untick ' : 'Tick ') + (row.name || 'this row'),
          onChange: () => {}, onClick: event => tick(row, event) }))].concat(cols.map(col => {
          const editor = dbEditor(thing, row, col, pb, setCollision), here = Boolean(editing) && editing.row === key && editing.col === col.key
          return h(DbCell, { key: col.key, row, col, thing, pb, currency: data.currency, open: { ...open, row: opener(row) }, editor, editing: here,
            patched: (patches[key] || {})[col.key], suggestions: suggestions[col.key],
            edit: () => setEditing({ row: key, col: col.key }),
            done: value => {
              if (value !== undefined) setPatches(now => ({ ...now, [key]: { ...(now[key] || {}), [col.key]: editor.kind === 'choice' ? (editor.options.find(pair => pair[0] === value) || [0, value])[1] : value } }))
              setEditing(null)
            } })
        })))
    }))
  })
  return h('div', { className: 'stoa-dbpage' },
    h('div', { className: 'stoa-dbtop' },
      h('div', { className: 'stoa-tabs', role: 'tablist', 'aria-label': 'What to look through' }, DB_THINGS.map(pair =>
        h('button', { type: 'button', key: pair[0], role: 'tab', 'aria-selected': thing === pair[0], className: 'stoa-tab', 'data-on': thing === pair[0] ? '1' : '0',
          onClick: () => { $db.set({ ...db, thing: pair[0] }); setSaving(null); setShut({}); setEditing(null); setPicked(new Set()); lastPick.current = null } }, pair[0] === 'deals' ? cap(pb.terms.deals) : pair[0] === 'accounts' && pb.group_is_company ? cap(pb.terms.groups) : pair[1],
        h('small', null, String((data[pair[0]] || []).length))))),
      h('span', { className: 'stoa-sub' }, 'Click any name to open, or any cell to edit inline.')),
    h('div', { className: 'stoa-dbviews', role: 'group', 'aria-label': 'Views' },
      views.map(view => h('button', { type: 'button', key: view.id, className: 'stoa-dbview', 'data-on': current.id === view.id ? '1' : '0', 'data-own': String(view.id).startsWith('@') ? '0' : '1',
        'aria-pressed': current.id === view.id, title: String(view.id).startsWith('@') ? 'A view that comes with Stoa' : 'A view you kept', onClick: () => pick(view) },
      view.name, current.id === view.id && edited ? h('small', null, 'changed') : null)),
      saving === null
        ? [edited && own ? h(Btn, { key: 'update', kind: 'go', title: 'Keep these changes in “' + current.name + '”', onClick: () => keep(current.name, current.id) }, 'Save changes') : null,
          edited || !own ? h(Btn, { key: 'new', kind: edited && !own ? 'go' : 'quiet', title: 'Keep what you are looking at now (its filters, order, grouping and columns) as a view of your own', onClick: () => setSaving('') }, '+  Save as a view') : null,
          edited ? h(Btn, { key: 'reset', kind: 'quiet', onClick: () => pick(current) }, 'Reset') : null,
          own ? h(Btn, { key: 'drop', kind: 'quiet', title: 'Stop keeping this view. Nothing on the desk changes.', onClick: () => drop(current) }, 'Remove view') : null]
        : h('span', { className: 'stoa-dbsave' },
          h('input', { className: 'stoa-field', autoFocus: true, value: saving, placeholder: 'Name this view', 'aria-label': 'The name of the view', maxLength: 60,
            onChange: event => setSaving(event.target.value), onKeyDown: event => { if (event.key === 'Enter' && saving.trim()) keep(saving.trim()); if (event.key === 'Escape') setSaving(null) } }),
          h(Btn, { kind: 'primary', disabled: !saving.trim(), onClick: () => keep(saving.trim()) }, 'Keep'), h(Btn, { kind: 'quiet', onClick: () => setSaving(null) }, 'Cancel'))),
    facets.length > 1 || (facets.length === 1 && facetOn(facets[0].label)) ? h('div', { className: 'stoa-dbfacets', role: 'group', 'aria-label': 'By ' + facetCol.label.toLowerCase() }, facets.map(item =>
      h('button', { type: 'button', key: item.label, className: 'stoa-dbfacet', 'data-on': facetOn(item.label) ? '1' : '0', 'aria-pressed': facetOn(item.label),
        title: facetOn(item.label) ? 'Showing only these. Press to let go.' : 'Show only ' + facetCol.label.toLowerCase() + ' “' + item.label + '”', onClick: () => toggleFacet(item.label) },
      h('span', null, h('b', null, item.label), h('span', { className: 'stoa-num' }, String(item.n))),
      h('i', { style: { width: Math.max(6, Math.round(100 * item.n / most)) + '%' } })))) : null,
    h('div', { className: 'stoa-dbbar' },
      h('input', { className: 'stoa-input', value: look.search, placeholder: 'Search ' + noun[1] + '…', 'aria-label': 'Search', onChange: event => set({ search: event.target.value }) }),
      h(Menu, { label: '+  Filter', title: 'Show only the rows where a column is, contains or is past something' }, columns.map(col => h(MenuItem, { key: col.key, title: col.label, onClick: () => addFilter(col) }))),
      h(Menu, { label: groupCol ? 'Grouped by ' + groupCol.label.toLowerCase() : 'Group', title: 'Put the rows under a heading for each value of one column' },
        [h(MenuItem, { key: '', title: 'No grouping', on: !groupCol, onClick: () => { set({ group: '' }); setShut({}) } })].concat(columns.filter(col => col.type === 'pick' || col.type === 'yes' || col.key === 'fit')
          .map(col => h(MenuItem, { key: col.key, title: col.label, on: look.group === col.key, onClick: () => { set({ group: col.key }); setShut({}) } })))),
      h(Menu, { label: 'Columns  ' + cols.length, title: 'Choose what each row shows' },
        columns.map(col => h('label', { key: col.key, className: 'stoa-dbcheck' },
          h('input', { type: 'checkbox', checked: cols.some(item => item.key === col.key), disabled: col.key === 'name', onChange: () => toggleCol(col.key) }), col.label))
          .concat(look.columns ? [h('div', { key: 'rule', className: 'stoa-menurule' }), h(MenuItem, { key: 'reset', title: 'Back to the usual columns', onClick: () => set({ columns: current.columns && current.columns.length ? current.columns.slice() : null }) })] : [])),
      h('span', { className: 'stoa-grow' }),
      emails.length && !ticked.length ? h(Btn, { kind: 'quiet', title: 'Copy the email addresses of the rows shown', onClick: copyEmails }, 'Copy ' + plural(emails.length, 'email', 'emails')) : null,
      ticked.length ? null : h(Btn, { kind: 'quiet', disabled: !shown.length, title: 'Save the rows and columns shown as a spreadsheet file', onClick: csv }, 'Export CSV')),
    look.filters.length ? h('div', { className: 'stoa-dbfilters' },
      look.filters.map((filter, index) => h(DbFilter, { key: index + ':' + filter.field, filter, columns, rows,
        change: next => set({ filters: look.filters.map((item, at) => (at === index ? next : item)) }), remove: () => set({ filters: look.filters.filter((item, at) => at !== index) }) })),
      h(Btn, { kind: 'quiet', onClick: () => set({ filters: [] }) }, 'Clear filters')) : null,
    collision ? h('div', { className: 'stoa-collision-bar', role: 'alert' },
      h('span', null, h('b', null, collision.email || 'That email'), ' already belongs to ', h('b', null, collision.name || 'another contact'), ' on the desk.'),
      h('span', { className: 'stoa-collision-acts' },
        h(Btn, { kind: 'primary', onClick: () => openMergeModal({ kind: 'person', primaryId: collision.target, duplicateId: collision.source, onDone: () => setCollision(null) }) }, 'Merge contacts'),
        h(Btn, { kind: 'quiet', onClick: () => setCollision(null) }, 'Dismiss'))) : null,
    rows.length === 0
      ? h('div', { className: 'stoa-box stoa-sub' }, thing === 'people' ? 'Nobody is on the desk yet. People appear here as they are added to a ' + pb.terms.deal + '.' : 'Nothing here yet. It fills in as ' + pb.terms.deals + ' are added.')
      : shown.length === 0
        ? h('div', { className: 'stoa-box stoa-sub' }, 'No ' + noun[1] + ' match what you are looking for.  ',
          h('button', { type: 'button', className: 'stoa-proplink stoa-name', onClick: () => set({ filters: [], search: '' }) }, 'Show them all'))
        : [h('div', { key: 'table', className: 'stoa-dbwrap' }, h('table', { className: 'stoa-db' }, head, h('tbody', null, body))),
          ticked.length ? h(DbBulk, { key: 'bulk', thing, picked: ticked, pb, data, noun, suggestions, emails, onDone: () => {}, clear: () => setPicked(new Set()), exportRows: csv, copyEmails,
            onMerge: pair => {
              const mergeKind = thing === 'deals' ? 'deal' : thing === 'people' ? 'person' : 'org'
              const pId = mergeKind === 'org' ? pair[0].name : keyOf(pair[0])
              const dId = mergeKind === 'org' ? pair[1].name : keyOf(pair[1])
              openMergeModal({ kind: mergeKind, primaryId: pId, duplicateId: dId, onDone: () => setPicked(new Set()) })
            } }) : null],
    h('div', { className: 'stoa-dbfoot' }, h('span', { className: 'stoa-num' }, figure),
      h('span', { className: 'stoa-sub' }, look.sort ? 'Sorted by ' + (columns.find(col => col.key === look.sort.field) || { label: '' }).label.toLowerCase() + (look.sort.dir === 'asc' ? ', lowest first' : ', highest first') + '. Press a heading to change it.' : 'Press a heading to sort by it.')))
}
