// -- interactive CSV column mapper (zero-LLM, deterministic) --------------------------------------
const CSV_KEEP_NOTES = '__notes__'
const CSV_SKIP = '__skip__'

function openCsvMapper(payload) {
  if (!payload || !payload.result) return
  $csvMap.set(payload)
}
if (typeof window !== 'undefined') window.__stoaOpenCsvMapper = openCsvMapper

/** Hidden file picker + button that routes a picked .csv or .tsv file through takeFile(). */
function ImportCsvBtn({ kind = 'quiet', label = 'Import CSV', title = 'Import records from a CSV or TSV file', disabled = false }) {
  const picker = useRef(null)
  return h('span', { className: 'stoa-importbtn' },
    h('input', {
      ref: picker,
      type: 'file',
      hidden: true,
      accept: '.csv,.tsv,text/csv,text/tab-separated-values',
      onChange: event => {
        const file = event.target.files && event.target.files[0]
        event.target.value = ''
        if (file) takeFile(file)
      },
    }),
    h(Btn, { kind, disabled, title, onClick: () => picker.current && picker.current.click() }, label))
}

function CsvMapperModal() {
  const session = useValue($csvMap)
  const [map, setMap] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const firstSelect = useRef(null)

  const result = (session && session.result) || {}
  const headers = useMemo(() => (Array.isArray(result.headers) && result.headers.length
    ? result.headers
    : (Array.isArray(result.columns) ? result.columns : [])), [session])
  const sampleRows = Array.isArray(result.sample_rows) ? result.sample_rows : []
  const suggested = result.suggested_mapping && typeof result.suggested_mapping === 'object' ? result.suggested_mapping : {}
  const unmappedSet = useMemo(() => new Set(Array.isArray(result.unmapped_headers) ? result.unmapped_headers : []), [session])
  const canonicalFields = useMemo(() => (Array.isArray(result.canonical_fields) && result.canonical_fields.length
    ? result.canonical_fields
    : [
        { key: 'name', label: 'Name', required: true },
        { key: 'first_name', label: 'First name' },
        { key: 'last_name', label: 'Last name' },
        { key: 'company', label: 'Company' },
        { key: 'group', label: 'Group' },
        { key: 'email', label: 'Email' },
        { key: 'phone', label: 'Phone' },
        { key: 'stage', label: 'Stage' },
        { key: 'value', label: 'Value' },
        { key: 'owner', label: 'Owner' },
        { key: 'source', label: 'Source' },
        { key: 'note', label: 'Note' },
      ]), [session])

  useEffect(() => {
    if (!session) return
    const init = {}
    for (const header of headers) {
      const pick = suggested[header]
      init[header] = pick || CSV_KEEP_NOTES
    }
    setMap(init)
    setBusy(false)
    setError('')
    setTimeout(() => { if (firstSelect.current) firstSelect.current.focus() }, 20)
  }, [session])

  useEffect(() => {
    if (!session) return undefined
    const onEsc = event => {
      if (event.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape' && !busy) {
        event.preventDefault()
        event.stopPropagation()
        $csvMap.set(null)
      }
    }
    window.addEventListener('keydown', onEsc, true)
    return () => window.removeEventListener('keydown', onEsc, true)
  }, [Boolean(session), busy])

  if (!session) return null

  const close = () => { if (!busy) $csvMap.set(null) }
  const values = headers.map(header => map[header] || CSV_KEEP_NOTES)
  const hasName = values.includes('name') || (values.includes('first_name') && values.includes('last_name'))
  const mappedCount = values.filter(v => v && v !== CSV_KEEP_NOTES && v !== CSV_SKIP).length
  const nameField = canonicalFields.find(f => f.key === 'name')
  const nameLabel = (nameField && nameField.label) ? nameField.label : 'Name'
  const rowCount = Number((result.counts && result.counts.total) || 0) || Number((result.counts && result.counts.problem) || 0) || sampleRows.length

  const submit = async () => {
    if (!hasName || busy) return
    setBusy(true)
    setError('')
    const mapping = {}
    for (const header of headers) {
      const choice = map[header] || CSV_KEEP_NOTES
      if (choice === CSV_SKIP) mapping[header] = 'skip'
      else if (choice === CSV_KEEP_NOTES) mapping[header] = 'notes'
      else mapping[header] = choice
    }
    try {
      const next = await rest('/intake', { method: 'POST', body: { name: session.name, text: session.text, mapping } })
      if (next && (next.needs_mapping || next.unread)) {
        setError('No rows had a value in the mapped ' + nameLabel.toLowerCase() + ' column. Choose another column for ' + nameLabel + '.')
        setBusy(false)
        return
      }
      $csvMap.set(null)
      if (typeof session.onDone === 'function') session.onDone(next)
    } catch (err) {
      const msg = (err && err.message) || 'Stoa could not map that list.'
      setError(msg)
      host.notifyError(err, 'Stoa could not map that list')
    }
    setBusy(false)
  }

  return h('div', { className: 'stoa-csvmap-back', onMouseDown: event => { if (event.target === event.currentTarget) close() } },
    h('div', { className: 'stoa-csvmap', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'stoa-csvmap-title' },
      h('div', { className: 'stoa-csvmap-head' },
        h('div', { className: 'stoa-grow', style: { minWidth: 0 } },
          h('h2', { id: 'stoa-csvmap-title', className: 'stoa-csvmap-title' }, 'Map columns from ' + (session.name || 'CSV')),
          h('p', { className: 'stoa-csvmap-sub' },
            (rowCount ? plural(rowCount, 'row', 'rows') + ' detected · ' : '') +
            'Match at least one column to ' + nameLabel + ' name (or First + Last name) to continue.')),
        h('button', { type: 'button', className: 'stoa-icon', style: { width: 28, height: 28 }, 'aria-label': 'Close', disabled: busy, onClick: close }, h(Icon, { name: 'x', size: 14 }))),
      h('div', { className: 'stoa-csvmap-body' },
        h('table', { className: 'stoa-csvmap-table' },
          h('thead', null,
            h('tr', null,
              h('th', { className: 'stoa-csvmap-col-h' }, 'CSV column'),
              h('th', { className: 'stoa-csvmap-col-s' }, 'Sample values'),
              h('th', { className: 'stoa-csvmap-col-f' }, 'Stoa field'))),
          h('tbody', null,
            headers.map((header, idx) => {
              const choice = map[header] || CSV_KEEP_NOTES
              const isUnmapped = choice === CSV_KEEP_NOTES || choice === CSV_SKIP
              const wasUnmapped = unmappedSet.has(header)
              const isNameChoice = choice === 'name' || (!values.includes('name') && (choice === 'first_name' || choice === 'last_name'))
              const samples = sampleRows
                .slice(0, 3)
                .map(row => (row && row[header] !== undefined && row[header] !== null ? String(row[header]).trim() : ''))
                .filter(Boolean)
              const sampleText = samples.join(' · ')
              return h('tr', { key: header + ':' + idx, className: 'stoa-csvmap-row', 'data-unmapped': isUnmapped ? '1' : '0' },
                h('td', { className: 'stoa-csvmap-hdr' },
                  h('span', { className: 'stoa-name' }, header),
                  wasUnmapped && isUnmapped ? h('span', { className: 'stoa-csvmap-dot', title: 'Unrecognized header' }) : null),
                h('td', { className: 'stoa-csvmap-samples', title: sampleText || 'No sample values' },
                  sampleText || h('span', { className: 'stoa-sub' }, '—')),
                h('td', { className: 'stoa-csvmap-target' },
                  h('select', {
                    ref: idx === 0 ? firstSelect : undefined,
                    className: 'stoa-select stoa-csvmap-select',
                    'data-req': isNameChoice ? '1' : '0',
                    'data-muted': isUnmapped ? '1' : '0',
                    'aria-label': 'Map ' + header,
                    value: choice,
                    disabled: busy,
                    onChange: event => { setMap(prev => ({ ...prev, [header]: event.target.value })); setError('') },
                  },
                    h('optgroup', { label: 'Stoa fields' },
                      canonicalFields.map(field => h('option', { key: field.key, value: field.key },
                        field.required ? field.label + ' (Required)' : field.label))),
                    h('optgroup', { label: 'Other' },
                      h('option', { value: CSV_KEEP_NOTES }, 'Keep in notes'),
                      h('option', { value: CSV_SKIP }, 'Skip'))),
                  choice === CSV_KEEP_NOTES
                    ? h('div', { className: 'stoa-csvmap-note' }, 'Unmapped · stored in notes')
                    : choice === CSV_SKIP
                      ? h('div', { className: 'stoa-csvmap-note' }, 'Skipped · left out of import')
                      : null))
            }))),
        error ? h('div', { className: 'stoa-csvmap-err', role: 'alert' }, error) : null,
        !hasName ? h('div', { className: 'stoa-csvmap-hint', role: 'status' },
          'Map at least one column to ', h('b', null, nameLabel + ' (Required)'), ' — or both ', h('b', null, 'First name'), ' and ', h('b', null, 'Last name'), ' — to enable Continue to review.') : null),
      h('div', { className: 'stoa-csvmap-foot' },
        h('span', { className: 'stoa-csvmap-count' },
          mappedCount + ' of ' + headers.length + ' columns mapped · Zero AI tokens used'),
        h('div', { className: 'stoa-csvmap-acts' },
          h(Btn, { kind: 'quiet', disabled: busy, onClick: close }, 'Cancel'),
          h(Btn, { kind: 'primary', disabled: busy || !hasName, onClick: submit }, busy ? 'Preparing review…' : 'Continue to review')))))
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
