// -- inline column mapper for custom-header CSV/TSV files (zero-LLM) ------------------------------
function CsvMapper({ job, onClose }) {
  const result = (job && job.result) || {}
  const headers = Array.isArray(result.headers) && result.headers.length
    ? result.headers
    : (Array.isArray(result.columns) ? result.columns : [])
  const sampleRows = Array.isArray(result.sample_rows) ? result.sample_rows.slice(0, 3) : []
  const canonicalFields = Array.isArray(result.canonical_fields) && result.canonical_fields.length
    ? result.canonical_fields
    : [
        { key: 'name', label: 'Deal', required: true },
        { key: 'first_name', label: 'First name' },
        { key: 'last_name', label: 'Last name' },
        { key: 'company', label: 'Company' },
        { key: 'email', label: 'Email' },
        { key: 'phone', label: 'Phone' },
        { key: 'stage', label: 'Stage' },
        { key: 'value', label: 'Value' },
        { key: 'owner', label: 'Owner' },
        { key: 'note', label: 'Note' },
      ]
  const suggested = (result.suggested_mapping && typeof result.suggested_mapping === 'object') ? result.suggested_mapping : {}
  const [mapping, setMapping] = useState(() => {
    const init = {}
    for (const header of headers) init[header] = String(suggested[header] || '')
    return init
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const jobKey = (job && job.name ? job.name : '') + ':' + headers.join('|')
  useEffect(() => {
    const init = {}
    for (const header of headers) init[header] = String(suggested[header] || '')
    setMapping(init)
    setError('')
    setBusy(false)
  }, [jobKey])
  if (!job) return null
  const nameField = canonicalFields.find(f => f && f.key === 'name')
  const dealWord = nameField && nameField.label ? String(nameField.label).toLowerCase() : 'deal'
  const mappedVals = new Set(Object.values(mapping).filter(Boolean))
  const hasName = mappedVals.has('name') || (mappedVals.has('first_name') && mappedVals.has('last_name'))
  const rowCount = Number((result.counts && result.counts.rows) || 0)
  const sampleFor = header => sampleRows
    .map(row => (row && typeof row === 'object' ? String(row[header] ?? '').trim() : ''))
    .filter(Boolean)
    .slice(0, 3)
    .join(' · ')
  const submit = async () => {
    if (busy || !hasName) return
    setBusy(true)
    setError('')
    try {
      const next = await rest('/intake', { method: 'POST', body: { name: job.name, text: job.text, mapping } })
      if (next && (next.needs_mapping || next.unread)) {
        setError('Pick which column holds the ' + dealWord + ' name (or First name + Last name), then try again.')
        setBusy(false)
        return
      }
      if (onClose) onClose()
      if (typeof job.onDone === 'function') job.onDone(next)
    } catch (err) {
      setError(String((err && err.message) || err || 'Stoa could not stage that list.'))
      setBusy(false)
    }
  }
  const fileName = String(job.name || 'list.csv')
  return h('section', { className: 'stoa-box stoa-csvmap', 'aria-label': 'Map columns from ' + fileName },
    h('div', { className: 'stoa-csvmap-head' },
      h('div', { className: 'stoa-eyebrow' }, 'MAP COLUMNS · ' + fileName),
      h('h2', { className: 'stoa-csvmap-title' }, 'Match columns from ' + fileName),
      h('p', { className: 'stoa-sub', style: { margin: '2px 0 0' } },
        'No model needed. Pick which column holds the ' + dealWord + ' name, then stage rows for approval.')),
    h('div', { className: 'stoa-csvmap-list' },
      headers.map(header => {
        const samples = sampleFor(header)
        return h('div', { key: header, className: 'stoa-csvmap-row' },
          h('div', { className: 'stoa-grow', style: { minWidth: 0 } },
            h('div', { className: 'stoa-name' }, header),
            h('div', { className: 'stoa-sub stoa-clip stoa-csvmap-samples' }, samples || 'No sample values')),
          h('select', {
            className: 'stoa-select stoa-csvmap-select',
            value: mapping[header] || '',
            disabled: busy,
            'aria-label': 'Map ' + header + ' column',
            onChange: event => {
              const val = event.target.value
              setMapping(now => ({ ...now, [header]: val }))
              if (error) setError('')
            }
          },
          canonicalFields.map(field => h('option', { key: field.key, value: field.key },
            field.required ? field.label + ' (Required)' : field.label))
            .concat([h('option', { key: '__ignore', value: '' }, 'Ignore')])))
      })),
    !hasName ? h('p', { className: 'stoa-csvmap-warn', role: 'status' },
      'Map one column to ' + (nameField ? nameField.label : 'Name') + ' (or map both First name and Last name) before staging.') : null,
    error ? h('p', { className: 'stoa-csvmap-err', role: 'alert' }, error) : null,
    h('div', { className: 'stoa-btns stoa-csvmap-foot' },
      h(Btn, { kind: 'primary', disabled: busy || !hasName, onClick: submit },
        busy ? 'Staging…' : (rowCount ? 'Stage ' + plural(rowCount, 'row', 'rows') + ' for review' : 'Stage rows for review')),
      h(Btn, { kind: 'quiet', disabled: busy, onClick: () => { if (onClose) onClose() } }, 'Cancel'),
      h('span', { className: 'stoa-sub', style: { alignSelf: 'center' } }, 'Nothing is written until you approve.')))
}

// -- a list sent in: tick what to keep, then Apply ------------------------------------------------
function changeText(change) {
  if (change.field === 'Person') return 'add ' + change.to
  if (change.field === 'Due') return change.from ? 'Due: ' + shortDate(change.from) + ' → ' + shortDate(change.to) : 'Due: ' + shortDate(change.to)
  if (change.field === 'Note') return 'note: ' + change.to
  return change.from ? change.field + ': ' + change.from + ' → ' + change.to : change.field + ': ' + change.to
}

function Review({ id }) {
  const query = useQuery({ queryKey: ['stoa', 'intake', id], queryFn: () => rest('/intake/' + encodeURIComponent(id)), staleTime: 1500 })
  const [off, setOff] = useState({})
  const [placed, setPlaced] = useState({}) // what to do with each column that has no place: notes (the default), field or skip
  const [busy, setBusy] = useState(false)
  const intake = query.data
  if (query.error) return h('div', { className: 'stoa-box stoa-sub' }, 'That list is no longer here.')
  if (!intake) return h('div', { className: 'stoa-box stoa-sub' }, 'Loading…')
  const open = intake.status === 'open'
  const usable = intake.rows.filter(row => (row.kind === 'new' || row.kind === 'update') && (!open || !row.done))
  const rest_ = intake.rows.filter(row => row.kind !== 'new' && row.kind !== 'update')
  const chosen = usable.filter(row => !off[row.n])
  const counts = intake.counts, result = intake.result || {}
  const send = verb => {
    setBusy(true)
    rest('/intake/' + encodeURIComponent(id) + '/' + verb, { method: 'POST', body: verb === 'apply' ? { rows: chosen.map(row => row.n), columns: placed } : {} })
      .then(done => {
        refresh()
        if (verb === 'apply' && done.applied) host.notify({ kind: 'success', message: done.added + ' added, ' + done.updated + ' updated' })
        else if (done.note) host.notify({ kind: 'info', message: done.note })
        if (done.problems && done.problems.length) host.notify({ kind: 'warning', message: done.problems[0] })
      })
      .catch(error => host.notifyError(error, 'Stoa could not apply that list'))
      .then(() => setBusy(false))
  }
  return h('div', { className: 'stoa-box' },
    h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' } },
      h('span', { className: 'stoa-eyebrow' }, (intake.origin === 'proposal' ? 'Proposed · ' : 'Intake · ') + intake.source),
      open ? null : h(Chip, { tone: intake.status === 'applied' ? 'good' : '' }, intake.status)),
    h('div', { className: 'stoa-name', style: { marginTop: 4 } },
      [counts.new ? counts.new + ' new' : '', counts.update ? counts.update + ' to update' : '', counts.same ? counts.same + ' already there' : '',
        counts.unclear ? counts.unclear + ' unclear' : '', counts.problem ? counts.problem + ' unusable' : ''].filter(Boolean).join(' · ') || 'Nothing to add'),
    usable.length ? h('div', { className: 'stoa-list' }, usable.map(row => h('label', { key: row.n, className: 'stoa-pick', 'data-off': open && off[row.n] ? '1' : '0' },
      open ? h('input', { type: 'checkbox', checked: !off[row.n], disabled: busy, onChange: () => setOff({ ...off, [row.n]: !off[row.n] }) })
        : h('i', { className: 'stoa-dot', 'data-tone': row.applied ? 'good' : '', title: row.applied ? 'applied' : row.done === 'declined' ? 'declined' : 'left out' }),
      h('span', { className: 'stoa-grow' },
        h('span', { className: 'stoa-name' }, row.name),
        h('span', { className: 'stoa-sub' }, '  ' + [row.company !== row.name ? row.company : '', row.group].filter(Boolean).join(' · ')),
        h('span', { className: 'stoa-sub', style: { display: 'block' } },
          row.kind === 'new' ? 'New' + (row.stage ? ' at ' + row.stage : '') : row.changes.map(changeText).join(' · ')),
        row.case ? h('span', { className: 'stoa-sub', style: { display: 'block' } }, row.case) : null,
        (row.warnings || []).map((warning, index) => h('span', { key: index, className: 'stoa-sub', style: { display: 'block' } }, warning))),
      h(Chip, { tone: row.kind === 'new' ? 'good' : '' }, row.kind === 'new' ? 'new' : 'update')))) : null,
    open && (intake.columns || []).length ? h('div', { className: 'stoa-placed' },
      h('div', { className: 'stoa-sub', style: { marginBottom: 4 } }, 'These columns have no place on the desk. What should happen to them?'),
      intake.columns.map(column => h('div', { key: column.name, className: 'stoa-placerow' },
        h('span', { className: 'stoa-grow' }, h('span', { className: 'stoa-name' }, column.name),
          h('span', { className: 'stoa-sub' }, '  e.g. ' + column.example)),
        h('select', { className: 'stoa-select', value: placed[column.name] || 'notes', disabled: busy, 'aria-label': 'What to do with ' + column.name,
          onChange: event => setPlaced({ ...placed, [column.name]: event.target.value }) },
        h('option', { value: 'notes' }, 'Keep in notes'), h('option', { value: 'field' }, 'Add as a field'), h('option', { value: 'skip' }, 'Leave out'))))) : null,
    rest_.length ? h('details', { className: 'stoa-rest' },
      h('summary', null, plural(rest_.length, 'row', 'rows') + ' left out'),
      rest_.map(row => h('p', { key: row.n }, (row.name || 'Row ' + row.n) + ': ' + row.why))) : null,
    open ? h('div', { className: 'stoa-btns' },
      h(Btn, { kind: 'primary', disabled: busy || !chosen.length, onClick: () => send('apply') }, 'Apply ' + chosen.length),
      h(Btn, { kind: 'quiet', disabled: busy, onClick: () => send('discard') }, 'Discard'),
      h('span', { className: 'stoa-sub', style: { alignSelf: 'center' } }, 'Nothing is written until you apply.'))
      : intake.status === 'applied' ? h('div', { className: 'stoa-sub', style: { marginTop: 10 } },
        (result.added || 0) + ' added · ' + (result.updated || 0) + ' updated' + (result.left ? ' · ' + result.left + ' left out' : '')) : null)
}

// -- narrowing what is shown ----------------------------------------------------------------------
function Filters({ state }) {
  const f = useValue($filter)
  const curView = useValue($view)
  const [saving, setSaving] = useState(null)
  const open = state.deals.filter(deal => deal.status === 'open')
  const owners = [...new Set(open.map(deal => deal.owner).filter(Boolean))].sort()
  const groups = [...new Set(open.map(deal => deal.group).filter(Boolean))].sort()
  const terms = state.playbook.terms
  const stageObj = f.stage ? state.playbook.stages.find(stage => stage.id === f.stage) : null
  const hasFilter = Boolean(filtering(f) || f.stage)
  const defaultName = () => [f.owner, f.group, stageObj ? stageObj.label : '', f.due ? 'Due' : '', f.quiet ? 'Quiet' : '', f.text ? f.text.trim() : ''].filter(Boolean).join(' · ') || 'Filtered view'
  const saveView = rawName => {
    const name = String(rawName || '').trim()
    if (!name) return
    const scope = itemScope(state), pipe = state.pipeline || 'main', sub = curView === 'velocity' ? 'velocity' : 'board'
    const curList = $savedViews.get()
    const existing = curList.find(v => v && v.scope === scope && v.pipeline === pipe && String(v.name || '').toLowerCase() === name.toLowerCase())
    const entry = {
      id: existing ? existing.id : ('bv:' + Date.now().toString(36)),
      source: 'board',
      scope,
      pipeline: pipe,
      sub,
      name,
      filter: { text: f.text || '', owner: f.owner || '', group: f.group || '', due: Boolean(f.due), quiet: Boolean(f.quiet), stage: f.stage || '' }
    }
    const next = existing ? curList.map(v => (v.id === existing.id ? entry : v)) : curList.concat([entry]).slice(-24)
    $savedViews.set(next)
    if (storage) storage.set('savedViews', next)
    setSaving(null)
    host.notify({ kind: 'success', message: 'Saved “' + name + '” to Views in the sidebar.' })
  }
  return h('div', { className: 'stoa-filters' },
    h('input', { className: 'stoa-input', value: f.text, placeholder: 'Filter…', 'aria-label': 'Filter by text', onChange: event => setFilter({ text: event.target.value }) }),
    owners.length > 1 ? h('select', { className: 'stoa-select', value: f.owner, 'aria-label': 'Owner', onChange: event => setFilter({ owner: event.target.value }) },
      [h('option', { key: '', value: '' }, 'Everyone')].concat(owners.map(owner => h('option', { key: owner, value: owner }, owner)))) : null,
    groups.length > 1 ? h('select', { className: 'stoa-select', value: f.group, 'aria-label': cap(terms.group), onChange: event => setFilter({ group: event.target.value }) },
      [h('option', { key: '', value: '' }, 'All ' + terms.groups)].concat(groups.map(group => h('option', { key: group, value: group }, group)))) : null,
    h('button', { type: 'button', className: 'stoa-toggle', 'data-on': f.due ? '1' : '0', onClick: () => setFilter({ due: !f.due }) }, 'Due'),
    h('button', { type: 'button', className: 'stoa-toggle', 'data-on': f.quiet ? '1' : '0', onClick: () => setFilter({ quiet: !f.quiet }) }, 'Quiet'),
    stageObj ? h('button', { type: 'button', className: 'stoa-toggle', 'data-on': '1',
      title: 'This stage is picked out on the board. Press to let go.', onClick: () => setFilter({ stage: '' }) },
    stageObj.label + '  ×') : null,
    hasFilter && saving === null ? h('button', { type: 'button', className: 'stoa-toggle', title: 'Save this filtered view to the sidebar', onClick: () => setSaving(defaultName()) }, '+  Save view') : null,
    saving !== null ? h('span', { className: 'stoa-viewsave' },
      h('input', { autoFocus: true, value: saving, placeholder: 'Name this view…', 'aria-label': 'View name', maxLength: 48,
        onChange: event => setSaving(event.target.value),
        onKeyDown: event => { if (event.key === 'Enter' && saving.trim()) saveView(saving); if (event.key === 'Escape') setSaving(null) } }),
      h(Btn, { kind: 'primary', disabled: !saving.trim(), onClick: () => saveView(saving) }, 'Save'),
      h(Btn, { kind: 'quiet', onClick: () => setSaving(null) }, 'Cancel')) : null,
    hasFilter ? h('button', { type: 'button', className: 'stoa-toggle', onClick: () => { setSaving(null); setFilter({ ...NO_FILTER }) } }, 'Clear') : null)
}
