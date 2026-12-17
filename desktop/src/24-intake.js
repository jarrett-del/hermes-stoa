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
  const boardSort = useValue($boardSort)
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
    hasFilter ? h('button', { type: 'button', className: 'stoa-toggle', onClick: () => { setSaving(null); setFilter({ ...NO_FILTER }) } }, 'Clear') : null,
    curView === 'board' ? h('select', {
      className: 'stoa-select stoa-boardsort',
      value: boardSort,
      'aria-label': 'Sort board cards',
      title: 'Sort cards in each column',
      onChange: event => setBoardSort(event.target.value)
    }, BOARD_SORTS.map(([key, label]) => h('option', { key, value: key }, 'Sort: ' + label))) : null)
}
