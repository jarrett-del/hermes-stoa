// -- the search box: one search over everything on the desk -------------------------------------------
// It asks the desk (GET /search, search.py), which looks through every pipeline at once: the records, the people on
// them, the groups, companies and clients, the maps and who is on them, the motions, the assets and what was written
// on a record. Nothing is asked of a model. Each thing found opens where it lives (the page's `go`).

/** A name, with what was typed marked in it. */
function Marked({ text, words }) {
  const parts = useMemo(() => {
    const wanted = words.filter(Boolean).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    if (!wanted.length) return [String(text)]
    try { return String(text).split(new RegExp('(' + wanted.join('|') + ')', 'ig')) } catch { return [String(text)] }
  }, [text, words.join(' ')])
  return parts.map((part, at) => (at % 2 ? h('mark', { key: at }, part) : part))
}

function Search({ go, terms }) {
  const [text, setText] = useState('')
  const [asked, setAsked] = useState('')          // what is being looked for: the words typed, a moment after the typing stops
  const [open, setOpen] = useState(false)
  const [pick, setPick] = useState(0)
  const [last, setLast] = useState(null)          // the last answer, kept on show until the next arrives so the list does not blink
  const box = useRef(null), field = useRef(null), list = useRef(null)
  const wanted = useValue($find)
  useEffect(() => {
    if (!wanted || Date.now() - wanted > 1500 || !field.current) return
    field.current.focus()
    field.current.select()
    setOpen(true)
  }, [wanted])
  useEffect(() => { const timer = setTimeout(() => setAsked(text.trim()), 130); return () => clearTimeout(timer) }, [text])
  useEffect(() => { setPick(0) }, [asked])
  const query = useQuery({ queryKey: ['stoa', 'search', asked], queryFn: () => rest('/search?q=' + encodeURIComponent(asked)), enabled: open && Boolean(asked), staleTime: 4000 })
  useEffect(() => { if (query.data) setLast(query.data) }, [query.data])
  useEffect(() => {
    if (!open) return undefined
    const away = event => { if (box.current && !box.current.contains(event.target)) setOpen(false) }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])
  const answer = asked ? last : null
  const rows = (answer && answer.found) || []
  const on = rows.length ? Math.min(pick, rows.length - 1) : -1
  // The list ends above the talk box at the foot of the page, which is drawn over everything else, and scrolls inside itself.
  useEffect(() => {
    const el = open ? list.current : null
    if (!el) return
    const page = el.closest('.stoa-page'), dock = page && page.querySelector('.stoa-dock')
    const floor = dock ? dock.getBoundingClientRect().top : window.innerHeight
    el.style.maxHeight = Math.max(170, Math.min(470, Math.floor(floor - el.getBoundingClientRect().top - 14))) + 'px'
  }, [open, rows.length, asked])
  useEffect(() => {
    const row = open && list.current ? list.current.querySelector('[data-on="1"]') : null
    if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' })
  }, [on, open])
  const choose = hit => {
    setOpen(false)
    setText('')
    if (field.current) field.current.blur()
    go(hit)
  }
  const onKeyDown = event => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      if (rows.length) setPick((Math.max(on, 0) + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length)
    } else if (event.key === 'Enter' && open && rows[on]) {
      event.preventDefault()
      choose(rows[on])
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (text) setText('')
      else { setOpen(false); event.currentTarget.blur() }
    }
  }
  const words = asked.toLowerCase().split(/\s+/)
  const more = answer ? answer.total - rows.length : 0
  return h('div', { className: 'stoa-find', ref: box },
    h('label', { className: 'stoa-findbox' },
      h(Icon, { name: 'find', size: 14 }),
      h('input', { ref: field, type: 'text', value: text, placeholder: 'Search the desk', 'aria-label': 'Search everything on the desk', spellCheck: false, autoComplete: 'off',
        role: 'combobox', 'aria-expanded': open, 'aria-controls': 'stoa-findlist', 'aria-autocomplete': 'list', 'aria-activedescendant': open && on >= 0 ? 'stoa-found-' + on : undefined,
        onChange: event => { setText(event.target.value); setOpen(true) }, onFocus: () => setOpen(true), onKeyDown }),
      text ? h('button', { type: 'button', className: 'stoa-findclear', 'aria-label': 'Clear the search', onClick: () => { setText(''); if (field.current) field.current.focus() } }, h(Icon, { name: 'x', size: 12 }))
        : h('kbd', { className: 'stoa-key', title: 'Press / anywhere on the page to search' }, '/')),
    open ? h('div', { className: 'stoa-findlist', id: 'stoa-findlist', ref: list, role: 'listbox', 'aria-label': 'What the search found' },
      !asked ? h('p', { className: 'stoa-findnote' }, 'Every pipeline at once: ' + terms.deals + ', people, ' + terms.groups + ', companies, market maps, motions, assets, and what was written on a record.')
        : !answer ? h('p', { className: 'stoa-findnote' }, query.error ? 'The search could not be run. Restart Hermes if you have just updated Stoa.' : 'Looking…')
          : !rows.length ? h('p', { className: 'stoa-findnote' }, query.isFetching && answer.query !== asked ? 'Looking…' : 'Nothing on the desk matches “' + asked + '”.')
            : [rows.map((hit, at) => h('button', { type: 'button', key: hit.kind + ':' + (hit.pipeline || '') + ':' + hit.id + ':' + at, id: 'stoa-found-' + at, role: 'option', 'aria-selected': at === on,
              className: 'stoa-findrow', 'data-on': at === on ? '1' : '0', 'data-kind': hit.kind, onMouseMove: () => { if (at !== on) setPick(at) },
              onMouseDown: event => event.preventDefault(), onClick: () => choose(hit) },
            h('span', { className: 'stoa-chip' }, hit.label),
            h('span', { className: 'stoa-findmain' }, h('b', null, h(Marked, { text: hit.name, words })), hit.sub ? h('small', null, hit.sub) : null),
            h('span', { className: 'stoa-findgo', 'aria-hidden': true }, '↵'))),
            h('div', { key: 'foot', className: 'stoa-findfoot' },
              h('span', null, more > 0 ? more + ' more. Keep typing to narrow it down.' : rows.length === 1 ? 'The one thing that matches' : 'All ' + rows.length + ' that match'),
              h('span', { 'aria-hidden': true }, '↑↓ move  ·  ↵ open  ·  esc close'))]) : null)
}

const ACT_FILTERS = [
  ['all', 'All'],
  ['stages', 'Stages'],
  ['notes', 'Notes & Calls'],
  ['updates', 'Updates']
]

/** The Log tab: chronological activity grouped by date, with kind filters, quick deal jump, and undo/restore. */
function ActivityLog({ state, openRecord }) {
  const [kindFilter, setKindFilter] = useState('all')
  const [upTo, setUpTo] = useState(100)
  const pipe = useContext(InPipe)
  const entries = state.activity || []
  // The page's own feed is only the desk's latest lines. The log is read for itself, so a filter shows every line of
  // its kind and older lines can be asked for. It is read again when something new is logged.
  const newest = entries.length ? entries[0].id : 0
  const query = useQuery({ queryKey: ['stoa', 'activity', 'log', pipe || '', kindFilter, upTo, newest],
    queryFn: () => rest('/activity?limit=' + upTo + (kindFilter === 'all' ? '' : '&kind=' + kindFilter), inPipe(pipe)), staleTime: 1500 })
  const lastRead = useRef(null)
  if (query.data) lastRead.current = { kind: kindFilter, ...query.data }
  const read = query.data || (lastRead.current && lastRead.current.kind === kindFilter ? lastRead.current : null)
  const dealIds = useMemo(() => new Set((state.deals || []).map(item => item.id)), [state.deals])
  const matchesKind = entry => {
    const k = String(entry.kind || '').toLowerCase()
    if (kindFilter === 'stages') return k === 'stage' || k === 'created' || k === 'restored'
    if (kindFilter === 'notes') return k === 'call' || k === 'meeting' || k === 'email' || k === 'note'
    if (kindFilter === 'updates') return k === 'updated' || k === 'person' || k === 'invoice' || k === 'undo' || k === 'removed'
    return true
  }
  const filtered = read ? read.activity : entries.filter(matchesKind)
  const groups = []
  let curDay = null
  for (const entry of filtered) {
    const label = dayLabel(entry.at) || 'Earlier'
    if (!curDay || curDay.label !== label) {
      curDay = { label, items: [] }
      groups.push(curDay)
    }
    curDay.items.push(entry)
  }
  if (!entries.length) {
    return h('div', { className: 'stoa-act' },
      h('p', { className: 'stoa-sub' }, 'Everything that happens on the desk is logged here: who did it, when, and what changed.'))
  }
  return h('div', { className: 'stoa-act' },
    h('div', { className: 'stoa-actbar' },
      h('div', { className: 'stoa-actpills', role: 'group', 'aria-label': 'Filter log entries' },
        ACT_FILTERS.map(item => h('button', { type: 'button', key: item[0], className: 'stoa-actpill',
          'data-on': kindFilter === item[0] ? '1' : '0', 'aria-pressed': kindFilter === item[0],
          onClick: () => setKindFilter(item[0]) }, item[1]))),
      h('span', { className: 'stoa-num' }, read && read.more ? 'latest ' + filtered.length : plural(filtered.length, 'entry', 'entries'))),
    filtered.length ? groups.map(group => h('div', { key: group.label },
      h('div', { className: 'stoa-actday' },
        h('span', { className: 'stoa-eyebrow' }, group.label),
        h('span', { className: 'stoa-num' }, String(group.items.length))),
      group.items.map(entry => h('div', { key: entry.id, className: 'stoa-actrow', 'data-undone': entry.undone ? '1' : '0' },
        h('span', { className: 'stoa-actkind', 'data-k': entry.undone ? 'undo' : entry.kind }, entry.undone ? 'taken back' : (LOG_KINDS[entry.kind] || entry.kind)),
        h('div', { className: 'stoa-grow', style: { minWidth: 0 } },
          h('div', null,
            dealIds.has(entry.deal)
              ? h('button', { type: 'button', className: 'stoa-proplink stoa-name', onClick: () => openRecord(entry.deal) }, entry.name)
              : h('span', { className: 'stoa-name' }, entry.name),
            h('span', { className: 'stoa-acttext' }, '  ' + entry.text)),
          h('div', { className: 'stoa-sub' }, [clock(entry.at), ago(entry.at), entry.by].filter(Boolean).join(' · '))),
        h('div', { className: 'stoa-actacts' },
          entry.can_undo ? h(Btn, { kind: 'quiet', title: 'This is the last change on ' + entry.name + ': put it back as it was', onClick: () => undo(entry.deal, entry.op) },
            h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6 } }, h(Icon, { name: 'back', size: 13 }), 'Undo')) : null,
          entry.can_restore ? h(Btn, { kind: 'quiet', title: entry.name + ' was taken off the desk, not destroyed', onClick: () => putBack(entry.deal) }, 'Put back') : null)))))
      : h('p', { className: 'stoa-sub' }, read ? 'Nothing of this kind has been logged yet.' : 'Reading the log…'),
    read && read.more ? h('div', { style: { marginTop: 10 } },
      h(Btn, { kind: 'quiet', disabled: query.isFetching, onClick: () => setUpTo(upTo + 200) }, query.isFetching ? 'Reading…' : 'Show earlier')) : null)
}

const RAIL_PATHS = {
  today: 'M12 3v2M12 19v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M3 12h2M19 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  pipeline: 'M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v12h-4z',
  market: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 3.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z',
  cash: 'M12 3v18M15.5 7.5c0-1.6-1.5-2.5-3.5-2.5s-3.5.9-3.5 2.5 1.5 2.2 3.5 2.7 3.5 1.1 3.5 2.8-1.5 2.5-3.5 2.5-3.5-.9-3.5-2.5',
  reports: 'M4 19h16M7 15v-4M12 15V8M17 15v-7',
  sliders: 'M4 7h16M4 12h16M4 17h16M9 5v4M15 10v4M11 15v4',
  sidebar: 'M4 5h16v14H4zM9 5v14'
}
function RailGlyph({ name, size = 15 }) {
  return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
    h('path', { d: RAIL_PATHS[name] || RAIL_PATHS.today }))
}

function isValidNavTarget(entry, state, dbData) {
  if (!entry || !state) return false
  if (entry.kind === 'record') return (state.deals || []).some(d => d.id === entry.id)
  if (entry.kind === 'group') return (state.groups || []).some(g => sameName(g.name, entry.id)) || (state.deals || []).some(d => sameName(d.group, entry.id))
  if (entry.kind === 'company') {
    if ((state.companies || []).some(c => sameName(c.name, entry.id)) || (state.deals || []).some(d => sameName(d.company, entry.id)) || (state.groups || []).some(g => sameName(g.name, entry.id))) return true
    if (!dbData) return true
    return (dbData.accounts || []).some(a => sameName(a.name, entry.id))
  }
  if (entry.kind === 'client') return (state.clients || []).some(c => sameName(c.name, entry.id)) || (state.deals || []).some(d => sameName(d.client, entry.id)) || (state.groups || []).some(g => sameName(g.client, entry.id))
  if (entry.kind === 'person') {
    if (!dbData) return true
    return (dbData.people || []).some(p => p.key === entry.id)
  }
  return false
}

function validateNavStack(list, state, dbData) {
  if (!Array.isArray(list) || !list.length || !state) return []
  const kept = []
  for (const item of list) {
    if (!isValidNavTarget(item, state, dbData)) continue
    const prev = kept[kept.length - 1]
    if (prev && prev.kind === item.kind && prev.id === item.id) continue
    kept.push(item)
  }
  return kept
}

function sameNavStack(a, b) {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i].kind !== b[i].kind || a[i].id !== b[i].id) return false
  }
  return true
}

function Page() {
  const query = useDesk()
  const rawTab = useValue($tab)
  const todaySub = useValue($todaySub)
  const cashSub = useValue($cashSub)
  const gtmView = useValue($gtmView)
  const rep = useValue($rep)
  const dbState = useValue($db)
  const pinsAll = useValue($pins)
  const recentsAll = useValue($recents)
  const boardViewsAll = useValue($savedViews)
  const triageOn = useValue($triage)
  const callModeId = useValue($callMode)
  const pipeWanted = useValue($pipe) || 'main'
  const tab = rawTab === 'activity' ? 'today' : rawTab === 'database' ? 'pipeline' : rawTab
  const initNavRef = useRef(null)
  if (!initNavRef.current) initNavRef.current = readNavStorage()
  const initNav = initNavRef.current
  const initScoped = initNav.lastScope && initNav.scoped[initNav.lastScope] ? initNav.scoped[initNav.lastScope] : null
  // What is open on a page of its own: a record, a group or a company, in the order they were opened, so Back
  // goes to the one before. Empty: the tab's own list is on screen.
  const [stack, setStack] = useState(() => (initScoped ? initScoped.stack : []))
  // The Directory (Accounts, Deals, People) and Pipeline > Table are the same table. Which of the two the person
  // came by is kept, so one place is lit in the panel on the left and not both.
  const [viaDirectory, setViaDirectory] = useState(() => Boolean(initNav.viaDirectory))
  const [inspect, setInspect] = useState(() => (initScoped ? initScoped.inspect : null)) // { kind: 'record' | 'group' | 'company' | 'client' | 'person', id }
  const inspectId = inspect && inspect.kind === 'record' ? inspect.id : ''
  const setInspectId = id => setInspect(id ? { kind: 'record', id } : null)
  const closeInspect = () => { $callMode.set(''); setInspect(null) }
  const inspectSig = inspect ? inspect.kind + ':' + inspect.id : ''
  const [adding, setAdding] = useState(false)
  const [marketId, setMarketId] = useState(() => (initScoped ? initScoped.marketId : ''))
  const hydratedScopeRef = useRef('')
  const savedView = useValue($view)
  const filterNow = useValue($filter)
  const [dropping, setDropping] = useState(false)
  const [welcomed, setWelcomed] = useState(() => Boolean(storage && storage.get('welcomed', false)))
  const [railOpen, setRailOpen] = useState(() => (storage ? storage.get('rail.open', true) !== false : true))
  const toggleRail = () => setRailOpen(v => { const next = !v; if (storage) storage.set('rail.open', next); return next })
  const split = useRef(null), inspBodyRef = useRef(null), inspNavRef = useRef(null)
  const typing = useValue($typing)
  useEffect(() => () => { $activeDeal.set(null) }, [])
  useEffect(() => {
    if (inspBodyRef.current) inspBodyRef.current.scrollTo({ top: 0 })
  }, [inspectSig])
  useEffect(() => {
    if (!inspectSig) return undefined
    const onKey = event => {
      if (event.defaultPrevented || !deskShowing()) return
      if (document.querySelector('[aria-modal="true"], dialog[open], .stoa-stagemenu, .sd-create-menu, .sd-tour-menu')) return
      const el = event.target
      const inField = Boolean(el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName || '')))
      if (inspectId && $callMode.get() === inspectId) {
        if (event.key === 'Escape' && !inField) {
          event.preventDefault()
          event.stopPropagation()
          $callMode.set('')
        }
        return
      }
      if (event.key === 'Escape' && !inField) {
        event.preventDefault()
        event.stopPropagation()
        setInspect(null)
        return
      }
      if (inField) return
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault()
        event.stopPropagation()
        if (inspNavRef.current) inspNavRef.current.expand()
        return
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === 'j' || event.key === 'ArrowDown') {
        if (inspNavRef.current && inspNavRef.current.step(1)) { event.preventDefault(); event.stopPropagation() }
      } else if (event.key === 'k' || event.key === 'ArrowUp') {
        if (inspNavRef.current && inspNavRef.current.step(-1)) { event.preventDefault(); event.stopPropagation() }
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [inspectSig, inspectId])
  // Normalize any legacy direct $tab.set('activity' | 'database') into the nested 5-pillar model.
  useEffect(() => {
    if (rawTab === 'activity') { $todaySub.set('activity'); $tab.set('today') }
    else if (rawTab === 'database') { $view.set('table'); $tab.set('pipeline') }
  }, [rawTab])
  const tourExample = query.data && query.data.tour ? query.data.tour.example : ''
  const tourTitle = query.data && query.data.tour ? query.data.tour.title : ''
  useEffect(() => {
    if (!HOST_TOUR) return undefined
    SDK.onTour(tourExample ? {
      example: tourExample,
      title: tourTitle,
      leave: () => { setStack([]); setInspectId(''); return tour('leave') },
      switchTo: example => { setStack([]); setInspectId(''); return tour('start', example) }
    } : null)
    return () => SDK.onTour(null)
  }, [tourExample, tourTitle])
  // While the page is on screen, a click that calls for writing goes to its own dock.
  useEffect(() => {
    onPage = true
    $onPage.set(deskShowing())
    const unsub = typeof SDK.onDeskVisible === 'function' ? SDK.onDeskVisible(() => $onPage.set(deskShowing())) : null
    return () => { if (unsub) unsub(); onPage = false; $onPage.set(false); $last.set(null) }
  }, [])
  // A record picked in the pane beside the desk opens here, on a tab that has room for it.
  const want = useValue($want)
  useEffect(() => {
    if (!want) return
    if (!['today', 'pipeline', 'database', 'cash', 'reports', 'activity'].includes($tab.get())) $tab.set('pipeline')
    setAdding(false)
    setStack([])
    setInspectId(want)
    $want.set('')
  }, [want])
  const top = stack.length ? stack[stack.length - 1] : null
  const activeDealId = (top && top.kind === 'record' ? top.id : inspectId) || ''
  const activeDealObj = activeDealId && query.data ? (query.data.deals || []).find(item => item.id === activeDealId) || null : null
  useEffect(() => {
    $activeDeal.set(activeDealObj ? { id: activeDealObj.id, name: activeDealObj.name, company: activeDealObj.company || activeDealObj.group || '' } : null)
  }, [activeDealObj ? activeDealObj.id + ':' + activeDealObj.name : ''])
  // Track recently viewed deals, accounts, companies, clients, and people (scoped cleanly between real desk and sample tours).
  const viewedTarget = top || inspect
  const dbQuery = useQuery({ queryKey: ['stoa', 'database', (query.data && query.data.pipeline) || ''], queryFn: () => rest('/database'), enabled: Boolean(query.data), staleTime: 15000 })
  const dbData = dbQuery.data
  const viewedSig = query.data && viewedTarget ? [itemScope(query.data), query.data.pipeline || 'main', viewedTarget.kind, viewedTarget.id].join(':') : ''
  useEffect(() => {
    if (!viewedSig || !query.data || !viewedTarget) return
    const d = query.data, pbNow = d.playbook, scope = itemScope(d), pipe = d.pipeline || 'main'
    let name = viewedTarget.id, sub = ''
    if (viewedTarget.kind === 'record') {
      const found = (d.deals || []).find(x => x.id === viewedTarget.id)
      if (!found) return
      name = found.name
      sub = found.company || found.group || cap(pbNow.terms.deal)
    } else if (viewedTarget.kind === 'group') {
      sub = cap(pbNow.terms.group)
    } else if (viewedTarget.kind === 'company') {
      sub = 'Company'
    } else if (viewedTarget.kind === 'client') {
      sub = 'Client'
    } else if (viewedTarget.kind === 'person') {
      const pRow = ((dbData && dbData.people) || []).find(x => x.key === viewedTarget.id)
      if (!pRow) return
      name = pRow.name
      sub = pRow.company || pRow.title || 'Person'
    }
    pushRecentItem({ key: makeItemKey(scope, pipe, viewedTarget.kind, viewedTarget.id), scope, pipeline: pipe, kind: viewedTarget.kind, id: viewedTarget.id, name, sub })
  }, [viewedSig, Boolean(dbData)])
  // A record, a group or a company opens at the top of the page.
  useEffect(() => {
    const page = split.current && split.current.closest ? split.current.closest('.stoa-shell-main, .stoa-page') : document.querySelector('.stoa-shell-main, .stoa-page')
    if (top && page) page.scrollTo({ top: 0 })
  }, [top ? top.kind + ':' + top.id : ''])
  // The form for a new record opens beside the list: bring it clear of the dock if it would sit under it.
  useEffect(() => {
    if (!adding) return undefined
    const timer = setTimeout(() => {
      const box = split.current && split.current.querySelector(':scope > .stoa-box')
      const page = split.current && split.current.closest('.stoa-shell-main, .stoa-page')
      if (!box || !page) return
      const frame = page.getBoundingClientRect(), rect = box.getBoundingClientRect()
      const hidden = rect.bottom - (frame.bottom - 150)
      if (hidden > 0) page.scrollBy({ top: Math.min(hidden, Math.max(0, rect.top - frame.top - 12)), behavior: 'smooth' })
    }, 260)
    return () => clearTimeout(timer)
  }, [adding, tab])
  // A desk whose records are never billed has no Cash pillar: if that was the last one shown, show Today.
  const cashShown = Boolean(query.data && query.data.playbook && (query.data.playbook.billing !== 'none' || hasClientMoney(query.data)))
  useEffect(() => {
    if (tab === 'cash' && query.data && !cashShown) $tab.set('today')
    if (tab === 'setup' && typeof window !== 'undefined' && window.__stoaOpenSetup) $tab.set('today')
  }, [tab, cashShown, Boolean(query.data)])
  // Persist top-level tab and sub-view navigation in ctx.storage whenever it changes.
  useEffect(() => {
    if (!NAV_TABS.includes(tab)) return
    if (tab === 'setup' && typeof window !== 'undefined' && window.__stoaOpenSetup) return
    writeNavStorage({ tab, todaySub, cashSub, view: savedView, gtmView, repList: Boolean(rep && rep.list), viaDirectory })
  }, [tab, todaySub, cashSub, savedView, gtmView, Boolean(rep && rep.list), viaDirectory])
  // Hydrate, validate, and persist workspace/pipeline-scoped stack, inspect, and marketId once Desk state matches the active pipeline.
  const loadedPipe = (query.data && query.data.pipeline) || 'main'
  const loadedScope = itemScope(query.data)
  const loadedNavScope = query.data ? makeNavScopeKey(loadedScope, loadedPipe) : ''
  const loadedPipes = (query.data && query.data.pipelines) || []
  const stateMatchesPipe = Boolean(query.data) && (loadedPipe === pipeWanted || !loadedPipes.some(p => p.id === pipeWanted))
  const stackSig = stack.map(item => item.kind + ':' + item.id).join('|')
  useEffect(() => {
    if (!query.data || !stateMatchesPipe || !loadedNavScope) return
    const d = query.data
    const markets = d.markets || []
    let nextStack = stack
    let nextInspect = inspect
    let nextMarketId = marketId
    if (!hydratedScopeRef.current) {
      const saved = readNavStorage()
      const scopedEntry = saved.scoped[loadedNavScope] || null
      if (saved.lastScope !== loadedNavScope) {
        nextStack = scopedEntry ? scopedEntry.stack : []
        nextInspect = scopedEntry ? scopedEntry.inspect : null
        nextMarketId = scopedEntry ? scopedEntry.marketId : ''
      }
      hydratedScopeRef.current = loadedNavScope
    } else if (hydratedScopeRef.current !== loadedNavScope) {
      hydratedScopeRef.current = loadedNavScope
    }
    const validStack = validateNavStack(nextStack, d, dbData)
    const validInspect = nextInspect && isValidNavTarget(nextInspect, d, dbData) ? nextInspect : null
    const validMarketId = nextMarketId && (wantMap.current === nextMarketId || markets.some(m => m.id === nextMarketId)) ? nextMarketId : ''
    if (!sameNavStack(validStack, stack)) setStack(validStack)
    if ((validInspect ? validInspect.kind + ':' + validInspect.id : '') !== inspectSig) setInspect(validInspect)
    if (validMarketId !== marketId) setMarketId(validMarketId)
    writeNavStorage({ lastScope: loadedNavScope, scopeKey: loadedNavScope, scopeData: { marketId: validMarketId, stack: validStack, inspect: validInspect } })
  }, [Boolean(query.data), stateMatchesPipe, loadedNavScope, stackSig, inspectSig, marketId, Boolean(dbData), (query.data && query.data.deals ? query.data.deals.length : -1), (query.data && query.data.markets ? query.data.markets.length : -1)])
  // A map that was not there a moment ago (Hermes has just saved it) is the one to show.
  const mapIds = query.data ? query.data.markets.map(item => item.id).join('|') : null
  const knownMaps = useRef(null)
  const wantMap = useRef('')          // a map the search box asked for in another pipeline: the one to show when that pipeline's maps arrive
  const showing = query.data ? query.data.pipeline : ''
  useEffect(() => {
    if (mapIds === null) return
    const ids = mapIds ? mapIds.split('|') : []
    if (wantMap.current && ids.includes(wantMap.current)) setMarketId(wantMap.current)
    else if (knownMaps.current) { const fresh = ids.find(id => !knownMaps.current.includes(id)); if (fresh) setMarketId(fresh) }
    wantMap.current = ''
    knownMaps.current = ids
  }, [mapIds, showing])
  // What the search box found is opened here (go, below). The app the page is in may ask for the same (SDK.onJump).
  const jump = useRef(null)
  useEffect(() => (typeof SDK.onJump === 'function' ? SDK.onJump(hit => (jump.current ? jump.current(hit) : false)) : undefined), [])
  const setTab = (name, sub) => {
    setStack([]); setInspectId(''); setAdding(false); $callMode.set(''); setViaDirectory(false)
    if (name !== 'today' || sub === 'activity' || name === 'activity') $triage.set(false)
    if (name === 'activity') { $todaySub.set('activity'); $tab.set('today'); return }
    if (name === 'database') { $view.set('table'); $tab.set('pipeline'); return }
    if (name === 'today' && sub) $todaySub.set(sub)
    else if (name === 'pipeline' && sub) $view.set(sub)
    else if (name === 'market' && sub) $gtmView.set(sub)
    else if (name === 'cash' && sub) $cashSub.set(sub)
    else if (name === 'reports') {
      if (sub === 'summary') setRep({ list: false, open: '', making: false })
      else if (sub === 'reports') setRep({ list: true, open: '', making: false })
    }
    $tab.set(name)
  }
  const switchPageTab = useRef(null)
  useEffect(() => (typeof SDK.onTab === 'function' ? SDK.onTab(target => (switchPageTab.current ? switchPageTab.current(target) : false)) : undefined), [])
  const PRIMARY_TABS = ['today', 'pipeline', 'market'].concat(cashShown ? ['cash', 'reports'] : ['reports'])
  const VALID_TABS = ['today', 'pipeline', 'market', 'cash', 'reports', 'database', 'activity', 'setup']
  switchPageTab.current = target => {
    let tabId = ''
    if (typeof target === 'number') {
      if (!Number.isInteger(target) || target < 0 || target >= PRIMARY_TABS.length) return false
      tabId = PRIMARY_TABS[target]
    } else if (typeof target === 'string') {
      const key = target.trim().toLowerCase()
      if (!VALID_TABS.includes(key)) return false
      if (key === 'cash' && !cashShown) return false
      tabId = key
    } else {
      return false
    }
    setTab(tabId)
    return true
  }
  const navGoRef = useRef(null)
  const goDirectory = thing => {
    setStack([]); setInspectId(''); setAdding(false); setViaDirectory(true)
    if (DB_THINGS.some(p => p[0] === thing)) $db.set({ ...$db.get(), thing })
    $view.set('table')
    $tab.set('pipeline')
  }
  const openCreateModal = kind => {
    if (kind === 'map') { setTab('market', 'maps'); return }
    $createModal.set({ kind: kind || 'deal', at: Date.now() })
  }
  const toggleTriage = () => {
    if (tab === 'today' && todaySub === 'briefing' && !stack.length && $triage.get()) {
      $triage.set(false)
      return
    }
    setStack([]); setInspectId(''); setAdding(false); $callMode.set('')
    $todaySub.set('briefing')
    $tab.set('today')
    $triage.set(true)
  }
  const startCall = dealId => {
    const dList = (query.data && query.data.deals) || []
    const targetId = dealId || activeDealId || (dList.find(d => d.status === 'open') || dList[0] || {}).id || ''
    if (!targetId) return
    if ($callMode.get() === targetId && (inspectId === targetId || (top && top.kind === 'record' && top.id === targetId))) {
      $callMode.set('')
      return
    }
    if (!(top && top.kind === 'record' && top.id === targetId)) {
      if ($tab.get() === 'setup') $tab.set('pipeline')
      setAdding(false)
      setStack([])
      setInspectId(targetId)
    }
    $callMode.set(targetId)
  }
  // Build the shared 5-pillar + Directory + Views + Pinned/Recent navigation model for StoaDesk (HOST_NAV) and standalone Hermes.
  const qData = query.data
  const qPb = qData && qData.playbook, qTot = qData && qData.totals, qDay = (qData && qData.today) || { counts: {}, needs: 0 }
  const qSigned = String(typing ?? ((qData && qData.sign && qData.sign.text) || '')).trim()
  const qWelcome = Boolean(qData && qData.fresh) && !welcomed
  const qWaiting = (qDay.counts && qDay.counts.approvals) || 0
  const qView = qPb && (savedView === 'companies' || savedView === 'clients') && qPb.group_is_company ? 'groups' : savedView
  const cashOverdueCount = (qData && qData.cash && qData.cash.strip && qData.cash.strip.overdue && qData.cash.strip.overdue.count) || 0
  const cashToBillCount = (qData && qData.cash && qData.cash.strip && qData.cash.strip.to_bill && qData.cash.strip.to_bill.count) || 0
  const cashAlert = cashOverdueCount + cashToBillCount
  const activeSub = tab === 'today' ? todaySub
    : tab === 'pipeline' ? (['board', 'velocity', 'table', 'clients'].includes(qView) ? qView : 'board')
    : tab === 'market' ? gtmView
    : tab === 'cash' ? (qPb && qPb.billing === 'none' && cashSub === 'delivery' ? 'overview' : cashSub)
    : tab === 'reports' ? (rep.list ? 'reports' : 'summary') : ''
  // A tab, and a view inside a tab, opens at its own top. The page is one scrolling area, and it used to open
  // wherever the view before was left: Pipeline and Motions opened scrolled past their own headings. Where each
  // view was left is kept, so going Back from a record returns to the place in the list it was opened from.
  const viewKey = [tab, activeSub, rawTab === 'database' ? (dbState && dbState.thing) || '' : '', top ? top.kind + ':' + top.id : ''].join('|')
  const leftAt = useRef(new Map())            // view -> how far down it was left
  const lastView = useRef({ key: viewKey, depth: stack.length })
  useEffect(() => {
    const page = split.current && split.current.closest ? split.current.closest('.stoa-shell-main, .stoa-page') : document.querySelector('.stoa-shell-main, .stoa-page')
    if (!page) return undefined
    const was = lastView.current
    if (was.key !== viewKey) {
      const back = stack.length < was.depth                       // a record was closed: back to the list
      page.scrollTo({ top: back ? (leftAt.current.get(viewKey) || 0) : 0 })
      lastView.current = { key: viewKey, depth: stack.length }
    }
    const note = () => { leftAt.current.set(viewKey, page.scrollTop) }
    page.addEventListener('scroll', note, { passive: true })
    return () => page.removeEventListener('scroll', note)
  }, [viewKey])
  const deskTitle = !qData ? 'Stoa' : (qWelcome ? 'Stoa' : (qSigned || qPb.title || 'Stoa'))
  const headline = !qData || qWelcome ? '' : (qTot.open_value ? money(qTot.open_value, qPb.currency) + ' in play' : plural(qTot.open, qPb.terms.deal, qPb.terms.deals) + ' open')
  const marketLabel = marketTabLabel(qPb && qPb.shape)
  const pillars = qData ? [
    { id: 'today', label: 'Today', kbd: '⌘1', badge: qDay.needs || 0, tone: qWaiting ? 'warn' : '',
      subs: [{ id: 'briefing', label: 'Briefing' }, { id: 'activity', label: 'Activity' }] },
    { id: 'pipeline', label: 'Pipeline', kbd: '⌘2', badge: qTot.open || 0, tone: '',
      subs: [{ id: 'board', label: 'Board' }, { id: 'velocity', label: 'Velocity' }, { id: 'table', label: 'Table' }]
        .concat(qPb.group_is_company ? [] : [{ id: 'clients', label: 'Clients' }]) },
    { id: 'market', label: marketLabel, kbd: '⌘3', badge: qTot.mapped || 0, tone: '',
      subs: [{ id: 'maps', label: 'Maps', idAttr: 'sd-gtm-maps', badge: (qData.markets || []).length || 0 },
        { id: 'motions', label: 'Motions', idAttr: 'sd-gtm-motions' },
        { id: 'assets', label: 'Assets', idAttr: 'sd-gtm-assets' }] },
  ].concat(cashShown ? [{
    id: 'cash', label: 'Cash', kbd: '⌘4', badge: cashAlert || 0, tone: cashOverdueCount ? 'bad' : cashAlert ? 'warn' : '',
    subs: [{ id: 'overview', label: 'Overview' }]
      .concat(qPb.billing !== 'none' ? [{ id: 'delivery', label: 'Delivery' }] : [])
      .concat([{ id: 'invoices', label: 'Invoices', badge: cashAlert || 0 }])
  }] : []).concat([{
    id: 'reports', label: 'Insights', kbd: cashShown ? '⌘5' : '⌘4', badge: 0, tone: '',
    subs: [{ id: 'summary', label: 'Summary' }, { id: 'reports', label: 'Reports' }]
  }]) : []
  const onTable = !stack.length && tab === 'pipeline' && activeSub === 'table'
  const fromDirectory = onTable && viaDirectory
  const directory = qData ? [
    { id: 'accounts', label: qPb.group_is_company ? cap(qPb.terms.groups) : 'Accounts', count: dbData ? (dbData.accounts || []).length : (qData.groups || []).length, active: fromDirectory && dbState.thing === 'accounts' },
    { id: 'deals', label: cap(qPb.terms.deals), count: dbData ? (dbData.deals || []).length : (qData.deals || []).length, active: fromDirectory && dbState.thing === 'deals' },
    { id: 'people', label: 'People', count: dbData ? (dbData.people || []).length : 0, active: fromDirectory && dbState.thing === 'people' }
  ] : []
  const curScope = itemScope(qData)
  const curPipe = (qData && qData.pipeline) || 'main'
  const curDealMap = new Map(((qData && qData.deals) || []).map(d => [d.id, d]))
  const hydrateSaved = list => !qData ? [] : list.filter(x => x && x.scope === curScope && !(x.pipeline === curPipe && x.kind === 'record' && !curDealMap.has(x.id)))
    .map(x => {
      if (x.pipeline === curPipe && x.kind === 'record') {
        const d = curDealMap.get(x.id)
        if (d) return { ...x, name: d.name, sub: d.company || d.group || x.sub }
      }
      return x
    })
  const shownPins = hydrateSaved(pinsAll)
  const pinKeySet = new Set(shownPins.map(x => x.key))
  // One line per thing: a person seen on their own and on their deal (same name, same company) is one recent.
  const recentLook = new Set(shownPins.map(x => String(x.name || '').toLowerCase() + '|' + String(x.sub || '').toLowerCase()))
  const shownRecents = hydrateSaved(recentsAll).filter(x => {
    if (pinKeySet.has(x.key)) return false
    const look = String(x.name || '').toLowerCase() + '|' + String(x.sub || '').toLowerCase()
    if (recentLook.has(look)) return false
    recentLook.add(look)
    return true
  }).slice(0, 4)
  const sameFilterObj = (a, b) => Boolean(a && b)
    && String(a.text || '') === String(b.text || '')
    && String(a.owner || '') === String(b.owner || '')
    && String(a.group || '') === String(b.group || '')
    && Boolean(a.due) === Boolean(b.due)
    && Boolean(a.quiet) === Boolean(b.quiet)
    && String(a.stage || '') === String(b.stage || '')
  const shownViews = qData ? [
    ...boardViewsAll.filter(v => v && v.scope === curScope && (v.pipeline || 'main') === curPipe).map(v => ({
      id: v.id,
      source: 'board',
      name: v.name,
      sub: v.sub === 'velocity' ? 'Velocity' : 'Board',
      icon: 'pipeline',
      active: !stack.length && tab === 'pipeline' && activeSub === (v.sub === 'velocity' ? 'velocity' : 'board') && sameFilterObj(filterNow, v.filter),
      raw: v
    })),
    ...((dbData && dbData.views) || []).map(tv => {
      const obj = tv.object || 'deals'
      const subLabel = obj === 'accounts' ? (qPb.group_is_company ? cap(qPb.terms.groups) : 'Accounts') : obj === 'people' ? 'People' : cap(qPb.terms.deals)
      return {
        id: 'tv:' + tv.id,
        rawId: tv.id,
        source: 'table',
        name: tv.name,
        sub: subLabel + ' table',
        icon: obj === 'accounts' ? 'building' : obj === 'people' ? 'users' : 'briefcase',
        active: Boolean(onTable && dbState.thing === obj && dbState[obj] && dbState[obj].view === tv.id),
        tableView: tv
      }
    })
  ] : []
  const openSavedView = v => {
    if (!v) return
    setStack([]); closeInspect(); setAdding(false); $callMode.set('')
    if (v.source === 'board' && v.raw) {
      setFilter({ ...NO_FILTER, ...(v.raw.filter || {}) })
      $view.set(v.raw.sub === 'velocity' ? 'velocity' : 'board')
      $tab.set('pipeline')
      return
    }
    if (v.source === 'table' && v.tableView) {
      const tv = v.tableView, obj = tv.object || 'deals'
      const nextLook = {
        view: tv.id,
        filters: (tv.filters || []).map(x => ({ ...x })),
        search: tv.search || '',
        sort: tv.sort && tv.sort.field ? { ...tv.sort } : null,
        group: tv.group || '',
        columns: tv.columns && tv.columns.length ? tv.columns.slice() : null
      }
      $db.set({ ...$db.get(), thing: obj, [obj]: nextLook })
      $view.set('table')
      $tab.set('pipeline')
    }
  }
  const removeSavedView = v => {
    if (!v) return
    if (v.source === 'board') {
      removeBoardView(v.id)
      return
    }
    if (v.source === 'table' && v.rawId) {
      rest('/database/view', { method: 'POST', body: { remove: v.rawId } }).then(res => {
        if (res && res.ok) queryClient.setQueryData(['stoa', 'database', (qData && qData.pipeline) || ''], old => (old ? { ...old, views: res.views } : old))
      }).catch(() => {})
    }
  }
  const createLabels = qData ? {
    deal: 'New ' + qPb.terms.deal,
    account: 'New ' + qPb.terms.group,
    person: 'New person',
    log: 'Log call or note',
    map: 'New market map'
  } : null
  const qTriageCount = qData ? buildTriageQueue(qData).length : 0
  const activeDealNav = activeDealObj ? { id: activeDealObj.id, name: activeDealObj.name } : null
  navGoRef.current = {
    go: (pillarId, subId) => setTab(pillarId, subId),
    goDirectory,
    openSaved: item => {
      if (!item || !jump.current) return
      jump.current({ kind: item.kind, id: item.id, record: item.kind === 'record' ? item.id : '', pipeline: item.pipeline })
    },
    unpin: key => unpinByKey(key),
    openView: openSavedView,
    removeView: removeSavedView,
    openCreate: kind => openCreateModal(kind),
    toggleTriage,
    startCall
  }
  const navSig = qData ? JSON.stringify({ deskTitle, headline, tab, activeSub, fromDirectory, qWaiting, pillars, directory, shownViews: shownViews.map(v => ({ id: v.id, name: v.name, sub: v.sub, active: v.active })), shownPins, shownRecents, createLabels, triageOn, qTriageCount, activeDealNav, callModeId }) : ''
  useEffect(() => {
    if (!HOST_NAV) return undefined
    if (!qData) { SDK.onNavState(null); return () => SDK.onNavState(null) }
    SDK.onNavState({
      deskTitle, headline, pillar: fromDirectory ? '' : tab, sub: fromDirectory ? '' : activeSub, waiting: qWaiting,
      pillars, directory, views: shownViews, pins: shownPins, recents: shownRecents, createLabels,
      triageActive: Boolean(triageOn && tab === 'today' && todaySub === 'briefing'),
      triageCount: qTriageCount,
      activeDeal: activeDealNav,
      callActive: Boolean(callModeId && activeDealNav && callModeId === activeDealNav.id),
      go: (p, s) => navGoRef.current && navGoRef.current.go(p, s),
      goDirectory: thing => navGoRef.current && navGoRef.current.goDirectory(thing),
      openSaved: item => navGoRef.current && navGoRef.current.openSaved(item),
      unpin: key => navGoRef.current && navGoRef.current.unpin(key),
      openView: v => navGoRef.current && navGoRef.current.openView(v),
      removeView: v => navGoRef.current && navGoRef.current.removeView(v),
      openCreate: kind => navGoRef.current && navGoRef.current.openCreate(kind),
      toggleTriage: () => navGoRef.current && navGoRef.current.toggleTriage(),
      startCall: id => navGoRef.current && navGoRef.current.startCall(id)
    })
    return undefined
  }, [navSig])
  useEffect(() => (HOST_NAV ? () => SDK.onNavState(null) : undefined), [])
  // "/" anywhere on the page puts the caret in the search box, unless something is being typed into.
  useEffect(() => {
    const key = event => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented || !deskShowing()) return
      const el = event.target
      if (el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName || ''))) return
      if (document.querySelector('[aria-modal="true"], dialog[open]')) return
      event.preventDefault()
      openSearch()
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])
  if (!query.data) return h('div', { className: 'stoa stoa-page' }, h(Unavailable, { error: query.error, loading: query.isLoading }))
  const state = query.data, pb = state.playbook, totals = state.totals
  const sign = state.sign || { text: '', place: 'art' }, ink = sign.ink || 'auto'
  const day = state.today || { counts: {}, needs: 0 }
  const market = state.markets.find(item => item.id === marketId) || state.markets[0]
  const add = () => openCreateModal('deal')
  const push = (kind, id) => {
    if (!id) return
    setAdding(false)
    setInspect(null)
    setStack(now => (now.length && now[now.length - 1].kind === kind && now[now.length - 1].id === id ? now : now.concat([{ kind, id }]).slice(-12)))
  }
  const openRecord = (id, full) => {
    if (!id) { closeInspect(); return }
    if (full || (stack.length && ['today', 'market', 'pipeline', 'database', 'cash', 'reports', 'activity'].includes(tab))) {
      push('record', id)
      return
    }
    setAdding(false)
    setInspect({ kind: 'record', id })
  }
  const openGroup = name => push('group', name)
  const openCompany = name => push('company', name)
  const openClient = name => push('client', name)
  const inspectGroup = (name, full) => {
    if (!name) { closeInspect(); return }
    if (full || (stack.length && ['today', 'market', 'pipeline', 'database', 'cash', 'reports', 'activity'].includes(tab))) {
      push('group', name)
      return
    }
    setAdding(false)
    setInspect({ kind: 'group', id: name })
  }
  const inspectCompany = (name, full) => {
    if (!name) { closeInspect(); return }
    if (full || (stack.length && ['today', 'market', 'pipeline', 'database', 'cash', 'reports', 'activity'].includes(tab))) {
      push('company', name)
      return
    }
    setAdding(false)
    setInspect({ kind: 'company', id: name })
  }
  const inspectClient = (name, full) => {
    if (!name) { closeInspect(); return }
    if (full || (stack.length && ['today', 'market', 'pipeline', 'database', 'cash', 'reports', 'activity'].includes(tab))) {
      push('client', name)
      return
    }
    setAdding(false)
    setInspect({ kind: 'client', id: name })
  }
  const inspectPerson = key => {
    if (!key) { closeInspect(); return }
    setAdding(false)
    setStack([])
    setInspect({ kind: 'person', id: key })
  }
  const inspectAccountByName = name => {
    if (!name) return
    const acc = ((dbData && dbData.accounts) || []).find(a => sameName(a.name, name))
    if (acc && acc.in_pipeline && pb.group_is_company && acc.group) inspectGroup(acc.group)
    else if (pb.group_is_company && (state.groups || []).some(g => sameName(g.name, name))) inspectGroup(name)
    else inspectCompany(name)
  }
  const back = () => setStack(now => now.slice(0, -1))
  const jumpTo = index => setStack(now => (index <= 0 ? [] : now.slice(0, index)))
  const renamed = name => setStack(now => now.slice(0, -1).concat([{ kind: 'group', id: name }]))
  // Where an account or a client is the company, there is one place to look: the group's own page. No separate list of companies.
  const view = qView
  const groups = state.groups || []
  const pipes = state.pipelines || []
  const showPipe = id => {
    if (id === state.pipeline) return
    $pipe.set(id === 'main' ? '' : id)
    if (storage) storage.set('pipe', id === 'main' ? '' : id)
    setStack([]); setInspect(null); setAdding(false)
    refresh()
  }
  // Open what the search found, where it lives: a record, a group, a company or a client on a page of its own (in
  // its own pipeline, which is shown first), a map with whoever was found picked out on it, a motion, the assets, a report.
  const go = hit => {
    if (!hit || !hit.kind) return false
    const elsewhere = Boolean(hit.pipeline) && hit.pipeline !== state.pipeline && pipes.some(one => one.id === hit.pipeline)
    const there = () => { if (elsewhere) showPipe(hit.pipeline) }
    const room = () => { if ($tab.get() === 'setup') $tab.set('pipeline') }          // every other tab can show a record's page
    const gtm = view => { $tab.set('market'); setStack([]); setAdding(false); $gtmView.set(view) }
    const map = (id, who) => {
      there()
      wantMap.current = elsewhere ? id : ''
      gtm('maps')
      setMarketId(id)
      if (who) $mapPick.set({ market: id, id: who, at: Date.now() })
    }
    if (hit.kind === 'record' || hit.kind === 'note') { there(); room(); openRecord(hit.record || hit.id) }
    else if (hit.kind === 'person') {
      there(); room()
      const rawKey = String(hit.id || '')
      const pKey = rawKey.startsWith('c:') || rawKey.startsWith('r:') ? rawKey : (rawKey ? 'c:' + rawKey : '')
      if (!elsewhere && pKey && dbData && (dbData.people || []).some(p => p.key === pKey)) inspectPerson(pKey)
      else if (hit.record) openRecord(hit.record)
      else if (hit.group) inspectGroup(hit.group)
      else return false
    }
    else if (hit.kind === 'group') { there(); room(); inspectGroup(hit.id) }
    else if (hit.kind === 'company') { there(); room(); inspectCompany(hit.id) }
    else if (hit.kind === 'client') { there(); room(); inspectClient(hit.id) }
    else if (hit.kind === 'map') map(hit.id)
    else if (hit.kind === 'target') map(hit.map, hit.id)
    else if (hit.kind === 'motion') { gtm('motions'); $motionAsk.set(hit.id) }
    else if (hit.kind === 'asset') gtm('assets')
    else if (hit.kind === 'report') { there(); $tab.set('reports'); setStack([]); setAdding(false); setRep({ open: hit.id, making: false }) }
    else return false
    return true
  }
  jump.current = go
  const waiting = qWaiting
  const welcome = qWelcome
  const skip = () => { setWelcomed(true); if (storage) storage.set('welcomed', true) }
  const side = adding ? h(NewRecord, { state, close: () => setAdding(false), opened: id => { setAdding(false); openRecord(id) } }) : null
  const renderStack = stateMatchesPipe ? validateNavStack(stack, state, dbData) : stack
  const renderTop = renderStack.length ? renderStack[renderStack.length - 1] : null
  const tabLabel = { today: todaySub === 'activity' ? 'Activity' : 'Today', pipeline: view === 'table' ? 'Table' : view === 'groups' ? cap(pb.terms.groups) : view === 'companies' ? 'Companies' : view === 'clients' ? 'Clients' : 'Pipeline', database: 'Table', cash: 'Cash', reports: 'Insights', activity: 'Activity', market: marketTabLabel(pb && pb.shape) }[tab] || 'Back'
  const stackItemLabel = item => (!item ? '' : item.kind === 'record' ? ((state.deals.find(d => d.id === item.id) || {}).name || item.id) : item.id)
  const before = renderStack.length > 1 ? renderStack[renderStack.length - 2] : null
  const backLabel = !before ? tabLabel : (stackItemLabel(before) || 'Back')
  const trail = renderStack.length
    ? [{ key: 'root:' + tab, label: tabLabel, kind: 'root', index: 0 }].concat(renderStack.map((item, idx) => ({
        key: item.kind + ':' + item.id + ':' + idx,
        label: stackItemLabel(item),
        kind: item.kind,
        id: item.id,
        index: idx + 1
      })))
    : []
  const sheet = !renderTop ? null
    : renderTop.kind === 'record' ? h(RecordPage, { key: 'r:' + renderTop.id, id: renderTop.id, state, back, backLabel, trail, onJump: jumpTo, openRecord, openGroup, openCompany, openClient,
        // taken off the desk from its own page: the panel beside the page may be showing the same record, and must let go of it too
        gone: () => { if (inspectId === renderTop.id) setInspectId(''); back() } })
      : renderTop.kind === 'group' ? h(GroupPage, { key: 'g:' + renderTop.id, name: renderTop.id, state, back, backLabel, trail, onJump: jumpTo, openRecord, openClient, onRenamed: renamed })
        : renderTop.kind === 'client' ? h(ClientPage, { key: 'cl:' + renderTop.id, name: renderTop.id, state, back, backLabel, trail, onJump: jumpTo, openRecord, openGroup })
          : h(CompanyPage, { key: 'c:' + renderTop.id, name: renderTop.id, state, back, backLabel, trail, onJump: jumpTo, openRecord, openGroup })
  const paged = Boolean(sheet) && ['today', 'market', 'pipeline', 'database', 'cash', 'reports', 'activity'].includes(tab)      // a record opened from the map or a motion, too
  if (SDK.onLooking) SDK.onLooking({ said: onScreen })
  const validInspect = !paged && inspect && (!stateMatchesPipe || isValidNavTarget(inspect, state, dbData)) ? inspect : null
  const activeInspect = validInspect
  const inspectedDeal = activeInspect && activeInspect.kind === 'record' ? (state.deals.find(deal => deal.id === activeInspect.id) || null) : null
  const inspectedPerson = activeInspect && activeInspect.kind === 'person' ? (((dbData && dbData.people) || []).find(p => p.key === activeInspect.id) || null) : null
  seen = { tab, paged, open: top ? { kind: top.kind, id: top.id } : null, pipeline: state.pipeline, pipelines: state.pipelines,
    market: market ? market.name : '', record: top && top.kind === 'record' ? ((state.deals.find(deal => deal.id === top.id) || {}).name || '') : '',
    inspected: activeInspect ? activeInspect.id : '', inspectedName: inspectedDeal ? inspectedDeal.name : (inspectedPerson ? inspectedPerson.name : (activeInspect ? activeInspect.id : '')) }
  // Ordered targets visible in the current view so J/K and ↑/↓ step smoothly through Deals, Accounts, or People.
  const dealIdSet = new Set((state.deals || []).map(d => d.id))
  const stepTargets = (() => {
    const kind = activeInspect ? activeInspect.kind : 'record'
    if (kind === 'person') {
      return ((dbData && dbData.people) || []).map(p => ({ kind: 'person', id: p.key }))
    }
    if (kind === 'group') {
      const names = onTable && dbData && dbData.accounts
        ? [...new Set(dbData.accounts.filter(a => a.in_pipeline && a.group).map(a => a.group))]
        : (state.groups || []).map(g => g.name)
      return names.map(name => ({ kind: 'group', id: name }))
    }
    if (kind === 'company') {
      const names = dbData && dbData.accounts ? dbData.accounts.filter(a => a.in_pipeline).map(a => a.name) : []
      return names.map(name => ({ kind: 'company', id: name }))
    }
    if (kind === 'client') {
      return (state.clients || []).map(c => ({ kind: 'client', id: c.name }))
    }
    const out = []
    const seenIds = new Set()
    const addId = id => { if (id && dealIdSet.has(id) && !seenIds.has(id)) { seenIds.add(id); out.push({ kind: 'record', id }) } }
    if (tab === 'today') {
      if (todaySub === 'activity') {
        for (const entry of (state.activity || [])) addId(entry.deal)
      } else {
        for (const prop of (day.approvals || [])) addId(prop.deal)
        for (const list of TODAY_LISTS) for (const row of (day[list.key] || [])) addId(row.id)
        for (const row of (day.coming || [])) addId(row.id)
      }
    } else if (tab === 'pipeline' && (view === 'board' || view === 'velocity')) {
      const openFiltered = (state.deals || []).filter(d => d.status === 'open' && matches(d, filterNow))
      for (const stage of pb.stages) for (const d of openFiltered) if (d.stage === stage.id) addId(d.id)
      for (const d of openFiltered) addId(d.id)
      for (const d of (state.deals || []).filter(d => d.status === 'won' && matches(d, { ...filterNow, due: false, quiet: false }))) addId(d.id)
    } else if (tab === 'cash' && state.cash) {
      if (cashSub === 'delivery' && state.cash.delivery) for (const r of (state.cash.delivery.records || [])) addId(r.id)
      for (const inv of (state.cash.invoices || [])) addId(inv.deal)
      if (state.cash.delivery) for (const r of (state.cash.delivery.records || [])) addId(r.id)
    }
    if (!out.length) for (const d of (state.deals || [])) addId(d.id)
    return out
  })()
  const inspIdx = activeInspect ? stepTargets.findIndex(t => t.kind === activeInspect.kind && t.id === activeInspect.id) : -1
  const stepInspector = delta => {
    if (!stepTargets.length) return false
    if (inspIdx < 0) { setInspect(stepTargets[0]); return true }
    const nextIdx = inspIdx + delta
    if (nextIdx < 0 || nextIdx >= stepTargets.length) return false
    setInspect(stepTargets[nextIdx])
    return true
  }
  const expandInspector = () => {
    if (!activeInspect) return
    if (activeInspect.kind === 'person') {
      if (inspectedPerson && inspectedPerson.records && inspectedPerson.records.length) push('record', inspectedPerson.records[0].id)
      else if (inspectedPerson && inspectedPerson.company) push(pb.group_is_company ? 'group' : 'company', inspectedPerson.company)
      return
    }
    push(activeInspect.kind, activeInspect.id)
  }
  inspNavRef.current = {
    step: stepInspector,
    expand: expandInspector
  }
  const nothing = h('div', { className: 'stoa-sub' },
    h('p', { style: { marginTop: 0 } }, 'Nothing on the desk yet. Add a ' + pb.terms.deal + ' with the button above, tell Stoa about one below, drop a list on the page, or ask it to map a market.'),
    h(Btn, { onClick: () => setTab('setup') }, 'See how it works, or look around with sample data'))
  const currentPillar = pillars.find(p => p.id === tab)
  const calmHead = tab === 'today' && todaySub !== 'activity' && !triageOn && !welcome
  const vheadTitle = calmHead ? greetingNow() : currentPillar ? currentPillar.label : (tab === 'setup' ? 'Setup' : 'Stoa')
  const vheadSubs = currentPillar && Array.isArray(currentPillar.subs) ? currentPillar.subs : []
  const vheadMeta = tab === 'today'
    ? longDate(day.date)
    : tab === 'pipeline'
      ? [totals.open ? plural(totals.open, pb.terms.deal, pb.terms.deals) + ' open' : '', totals.open_value ? money(totals.open_value, pb.currency) : ''].filter(Boolean).join(' · ')
      : tab === 'market'
        ? (totals.mapped ? totals.mapped + ' mapped' : '')
        : tab === 'cash' && state.cash && state.cash.strip
          ? [state.cash.strip.collected_month.value ? money(state.cash.strip.collected_month.value, pb.currency) + ' collected' : '',
            state.cash.strip.overdue.value ? money(state.cash.strip.overdue.value, pb.currency) + ' overdue' : ''].filter(Boolean).join(' · ')
          : ''
  // A file dragged in from the computer lands on the desk, wherever on the page it is let go.
  const carrying = event => Boolean(event.dataTransfer) && [...event.dataTransfer.types].includes('Files')
  const content = [
    dropping ? h('div', { key: 'drop', className: 'stoa-dropnote' }, 'Drop it on the desk: a CSV becomes a review to approve, anything else goes to Hermes with your next message') : null,
    h('div', { key: 'wrap', className: 'stoa-wrap' },
      !HOST_TOUR && state.tour ? h('div', { className: 'stoa-tour', role: 'status' },
        h('span', null, h('b', null, state.tour.example === 'recruiting' ? 'Recruiting Sample Data' : 'B2B Sample Data'), ' · ' + state.tour.title + '. Your own desk is untouched.'),
        h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
          h(Btn, { kind: 'quiet', onClick: () => { setStack([]); tour('start', state.tour.example === 'recruiting' ? 'saas' : 'recruiting') } }, 'Switch tour'),
          h(Btn, { onClick: () => { setStack([]); tour('leave') } }, 'Leave Tour'))) : null,
      pipes.length > 1 ? h('div', { className: 'stoa-pipes', role: 'tablist', 'aria-label': 'Pipelines' }, pipes.map(item =>
        h('button', { type: 'button', key: item.id, role: 'tab', 'aria-selected': item.id === state.pipeline, className: 'stoa-pipe', 'data-on': item.id === state.pipeline ? '1' : '0',
          title: item.title + ': its own ' + 'records and its own playbook', onClick: () => showPipe(item.id) }, item.name, h('small', null, String(item.open))))) : null,
      !paged && !(welcome && (tab === 'today' || tab === 'pipeline') && !waiting) ? h('header', { className: 'stoa-vhead' },
        h('div', { className: 'stoa-vhead-left' },
          !HOST_NAV ? h('button', { type: 'button', className: 'stoa-vhead-railbtn', title: railOpen ? 'Hide sidebar' : 'Show sidebar', 'aria-label': railOpen ? 'Hide sidebar' : 'Show sidebar', 'aria-pressed': railOpen, onClick: toggleRail }, h(RailGlyph, { name: 'sidebar', size: 15 })) : null,
          h('h1', { className: 'stoa-vhead-title', 'data-calm': calmHead ? '1' : '0' }, vheadTitle),
          vheadSubs.length > 1 ? h('div', { className: 'stoa-tabs stoa-vhead-seg', role: 'tablist', 'aria-label': vheadTitle + ' views' },
            vheadSubs.map(sub => h('button', { type: 'button', key: sub.id, id: sub.idAttr || undefined, role: 'tab', 'aria-selected': activeSub === sub.id,
              className: 'stoa-tab', 'data-on': activeSub === sub.id ? '1' : '0',
              onClick: () => setTab(tab, sub.id) }, sub.label, sub.badge ? h('small', null, String(sub.badge)) : null))) : null,
          vheadMeta ? h('span', { className: 'stoa-vhead-meta' }, vheadMeta) : null),
        h('div', { className: 'stoa-vhead-right' },
          waiting && tab !== 'today' && tab !== 'setup' ? h('button', { type: 'button', className: 'stoa-waiting',
            title: waiting + ' waiting for your approval — see Today', onClick: () => setTab('today', 'briefing') },
            h('b', null, String(waiting)), ' waiting', h('span', { className: 'stoa-sub' }, ' · Today ›')) : null,
          tab === 'today' && todaySub !== 'activity' && !welcome
            ? (triageOn
                ? h(Btn, { onClick: () => $triage.set(false) }, 'Exit focus')
                : qTriageCount > 0
                  ? h('button', { type: 'button', className: 'stoa-focus-launch', title: 'Work through Today one item at a time (⌘E)', onClick: () => $triage.set(true) },
                      h('span', null, 'Start focus'), h('kbd', null, '⌘E'))
                  : null)
            : null,
          welcome || HOST_SEARCH ? null : h(Search, { go, terms: pb.terms }),
          tab === 'pipeline' && !welcome ? h(Btn, { kind: 'primary', onClick: add }, '+  New ' + pb.terms.deal) : null)) : null,
      (tab === 'today' || tab === 'pipeline') && welcome && !waiting ? h(Welcome, { skip, ink }) : null,
      paged ? h('div', { ref: split }, sheet) : null,
      !paged && tab === 'today' && (!welcome || waiting) ? (
        todaySub === 'activity'
          ? h('div', { className: 'stoa-split', ref: split, 'data-side': side ? '1' : '0' },
              h(ActivityLog, { state, openRecord }), side)
          : triageOn
            ? h('div', { ref: split },
                h(TriageView, { state, inspectId, setOpenId: openRecord, openCall: startCall, onExit: () => $triage.set(false), setTab }))
            : h('div', { className: 'stoa-split', ref: split, 'data-side': side || state.deals.length ? '1' : '0' },
                state.deals.length || waiting || (day.to_bill || []).length ? h(Today, { state, openId: inspectId, setOpenId: openRecord, openClient, setTab, cashShown }) : nothing,
                side || (state.deals.length ? h(Ahead, { state, setOpenId: openRecord }) : null))
      ) : null,
      !paged && tab === 'pipeline' && (!welcome || waiting) ? (
        view === 'table'
          ? h('div', { className: 'stoa-split', ref: split, 'data-side': side ? '1' : '0' },
              h(Database, { state, openRecord, openGroup: inspectGroup, openCompany: inspectCompany, openPerson: inspectPerson, openMap: id => { setMarketId(id); setTab('market', 'maps') } }), side)
          : view === 'clients' && !pb.group_is_company
            ? h('div', { className: 'stoa-split', ref: split, 'data-side': side ? '1' : '0' }, h(Clients, { state, openClient: inspectClient }), side)
            : h('div', null,
                h(PipelinesHead, { state, showPipe, openGroup, hideFigures: view === 'board' && state.deals.length > 0, filter: { store: $filter, use: useValue, set: setFilter } }),
                state.deals.length && view === 'board' ? h(PipelineRibbon, { state, openVelocity: () => setTab('pipeline', 'velocity') }) : null,
                state.deals.length && view === 'velocity' ? h(Funnel, { state }) : null,
                state.deals.length || groups.length ? h('div', { className: 'stoa-viewrow' },
                  h('div', { className: 'stoa-grow', style: { maxWidth: 760 } }, h(Filters, { state }))) : null,
                h('div', { className: 'stoa-split', ref: split, 'data-side': side ? '1' : '0' },
                  view === 'groups' && (state.deals.length || groups.length) ? h(Groups, { state, current: '', openGroup: inspectGroup })
                    : !state.deals.length ? nothing : view === 'companies' ? h(Companies, { state, current: '', openCompany: inspectCompany })
                      : view === 'velocity' ? h(VelocityView, { state, openRecord })
                        : h(Board, { state, openId: inspectId, setOpenId: openRecord }), side))
      ) : null,
      !paged && tab === 'cash' ? h('div', { className: 'stoa-split', ref: split, 'data-side': '0' },
        h(Cash, { state, openId: inspectId, setOpenId: openRecord, openClient: inspectClient })) : null,
      tab === 'market' && !paged ? h(GtmTab, { state, openRecord, showPipe }, market
        ? h(MarketMap, { market, markets: state.markets, onMarket: setMarketId, shape: state.playbook.shape,
          // a company added as a lead may be in the lead pipeline, not this one: show that one, then open it
          openRecord: (id, pipe) => { if (pipe && pipe !== state.pipeline && (state.pipelines || []).some(one => one.id === pipe)) showPipe(pipe); openRecord(id) } })
        : h('div', { style: { maxWidth: 720 } }, h(NewMap, { first: true, shape: state.playbook.shape }))) : null,
      !paged && tab === 'reports' ? h(Reports, { state, openRecord }) : null,
    tab === 'setup' ? (window.__stoaOpenSetup ? h(SetupElsewhere, { back: () => setTab('today') }) : h(Setup, { state, go: what => { if (what === 'add') add() } })) : null),
    activeInspect ? h('div', { key: 'insp-scrim', className: 'stoa-insp-scrim', onClick: closeInspect }) : null,
    activeInspect ? h('aside', { key: 'insp', className: 'stoa-insp', 'data-call': Boolean(inspectId && callModeId === inspectId) ? '1' : '0', role: 'complementary', 'aria-label': 'Record inspector' },
      h('div', { className: 'stoa-insp-bar' },
        h('div', { className: 'stoa-insp-nav' },
          h('button', { type: 'button', className: 'stoa-insp-btn', title: 'Close inspector (Esc)', 'aria-label': 'Close inspector', onClick: closeInspect }, h(Icon, { name: 'x', size: 13 })),
          stepTargets.length > 1 ? h('button', { type: 'button', className: 'stoa-insp-btn', disabled: inspIdx <= 0, title: 'Previous (K or ↑)', 'aria-label': 'Previous item', onClick: () => stepInspector(-1) }, '↑') : null,
          stepTargets.length > 1 ? h('button', { type: 'button', className: 'stoa-insp-btn', disabled: inspIdx >= 0 && inspIdx >= stepTargets.length - 1, title: 'Next (J or ↓)', 'aria-label': 'Next item', onClick: () => stepInspector(1) }, '↓') : null,
          inspIdx >= 0 ? h('span', { className: 'stoa-insp-pos' }, (inspIdx + 1) + ' of ' + stepTargets.length) : null),
        h('div', { style: { display: 'inline-flex', alignItems: 'center', gap: 5 } },
          inspectedDeal ? h('button', {
            type: 'button',
            className: 'stoa-insp-btn',
            'data-on': callModeId === inspectId ? '1' : '0',
            'aria-pressed': callModeId === inspectId,
            title: 'Pre-call brief & live call notes (⇧⌘C)',
            onClick: () => $callMode.set(callModeId === inspectId ? '' : inspectId)
          },
            (callModeId === inspectId || Boolean(($callDrafts.get(inspectId) || {}).notes && String($callDrafts.get(inspectId).notes).trim()))
              ? h('i', { className: 'stoa-call-dot', 'data-paused': callModeId === inspectId ? '0' : '1', 'aria-hidden': true })
              : null,
            h('span', null, callModeId === inspectId ? 'In Call' : (Boolean(($callDrafts.get(inspectId) || {}).notes && String($callDrafts.get(inspectId).notes).trim()) ? 'Resume Call' : 'Call Mode'))) : null,
          inspectedDeal
            ? h(PinBtn, { state, kind: 'record', id: inspectedDeal.id, name: inspectedDeal.name, sub: inspectedDeal.company || inspectedDeal.group || cap(pb.terms.deal) })
            : activeInspect.kind === 'group'
              ? h(PinBtn, { state, kind: 'group', id: activeInspect.id, name: activeInspect.id, sub: cap(pb.terms.group) })
              : activeInspect.kind === 'company'
                ? h(PinBtn, { state, kind: 'company', id: activeInspect.id, name: activeInspect.id, sub: 'Company' })
                : activeInspect.kind === 'client'
                  ? h(PinBtn, { state, kind: 'client', id: activeInspect.id, name: activeInspect.id, sub: 'Client' })
                  : inspectedPerson
                    ? h(PinBtn, { state, kind: 'person', id: inspectedPerson.key, name: inspectedPerson.name, sub: inspectedPerson.company || inspectedPerson.title || 'Person' })
                    : null,
          activeInspect.kind !== 'person' || (inspectedPerson && ((inspectedPerson.records && inspectedPerson.records.length) || inspectedPerson.company))
            ? h('button', { type: 'button', className: 'stoa-insp-btn', title: 'Open full-page dossier (⌘Enter)', onClick: expandInspector },
                h('span', null, '⤢ Full page'), h('kbd', null, '⌘↵'))
            : null)),
      h('div', { className: 'stoa-insp-body', ref: inspBodyRef },
        activeInspect.kind === 'record'
          ? h(RecordPage, { key: 'ir:' + activeInspect.id, id: activeInspect.id, state, back: closeInspect, backLabel: '', openRecord, openGroup: inspectGroup, openCompany: inspectCompany, openClient: inspectClient, drawer: true })
          : activeInspect.kind === 'group'
            ? h(GroupPage, { key: 'ig:' + activeInspect.id, name: activeInspect.id, state, back: closeInspect, backLabel: '', openRecord, openClient: inspectClient, onRenamed: nextName => setInspect({ kind: 'group', id: nextName }), drawer: true })
            : activeInspect.kind === 'company'
              ? h(CompanyPage, { key: 'ic:' + activeInspect.id, name: activeInspect.id, state, back: closeInspect, backLabel: '', openRecord, openGroup: inspectGroup, drawer: true })
              : activeInspect.kind === 'client'
                ? h(ClientPage, { key: 'icl:' + activeInspect.id, name: activeInspect.id, state, back: closeInspect, backLabel: '', openRecord, openGroup: inspectGroup, drawer: true })
                : h(PersonInspector, { key: 'ip:' + activeInspect.id, personKey: activeInspect.id, state, dbData, openRecord, openAccount: inspectAccountByName, startCall }))) : null,
    h(CreateModal, { key: 'cmodal', state, openRecord, openGroup }),
    h(Dock, { key: 'dock', state }),
    h(SetupFlow, { key: 'flow' })
  ]
  const standaloneRail = !HOST_NAV ? h('aside', { key: 'rail', className: 'stoa-rail', 'data-open': railOpen ? '1' : '0', 'aria-label': 'Workspace navigation' },
    h('div', { className: 'stoa-rail-head', style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
      h('div', { style: { minWidth: 0 } },
        h('b', null, deskTitle),
        headline ? h('span', null, headline) : null),
      h('button', { type: 'button', className: 'stoa-vhead-railbtn', title: 'Create new…', 'aria-label': 'Create new', onClick: () => openCreateModal('deal') }, '+')),
    h('nav', { className: 'stoa-rail-nav', 'aria-label': 'CRM workspace' },
      pillars.map(pillar => {
        const on = tab === pillar.id
        return h('div', { key: pillar.id },
          h('button', { type: 'button', className: 'stoa-rail-item', 'data-on': on ? '1' : '0', 'aria-current': on ? 'page' : undefined,
            onClick: () => setTab(pillar.id) },
          h(RailGlyph, { name: pillar.id, size: 15 }),
          h('span', null, pillar.label),
          pillar.badge ? h('small', null, String(pillar.badge)) : null),
          on && pillar.subs && pillar.subs.length > 1 ? h('div', { className: 'stoa-rail-subs' }, pillar.subs.map(sub =>
            h('button', { type: 'button', key: sub.id, className: 'stoa-rail-sub', 'data-on': activeSub === sub.id ? '1' : '0',
              onClick: () => setTab(pillar.id, sub.id) },
            h('span', null, sub.label),
            sub.badge ? h('small', null, String(sub.badge)) : null))) : null)
      }),
      directory.length ? h('div', { className: 'stoa-rail-sec' },
        h('div', { className: 'stoa-rail-lbl' }, 'Directory'),
        directory.map(dir => h('button', { type: 'button', key: dir.id, className: 'stoa-rail-item', 'data-on': dir.active ? '1' : '0', onClick: () => goDirectory(dir.id) },
          h('span', null, dir.label),
          dir.count ? h('small', null, String(dir.count)) : null))) : null,
      shownViews.length ? h('div', { className: 'stoa-rail-sec' },
        h('div', { className: 'stoa-rail-lbl' }, 'Views'),
        shownViews.map(v => h('button', { type: 'button', key: v.id, className: 'stoa-rail-item', 'data-on': v.active ? '1' : '0', onClick: () => navGoRef.current.openView(v) },
          h('span', null, v.name)))) : null,
      shownPins.length ? h('div', { className: 'stoa-rail-sec' },
        h('div', { className: 'stoa-rail-lbl' }, 'Pinned'),
        shownPins.map(item => h('button', { type: 'button', key: item.key, className: 'stoa-rail-item', onClick: () => navGoRef.current.openSaved(item) },
          h('span', null, '★  ' + item.name)))) : null,
      shownRecents.length ? h('div', { className: 'stoa-rail-sec' },
        h('div', { className: 'stoa-rail-lbl' }, 'Recent'),
        shownRecents.map(item => h('button', { type: 'button', key: item.key, className: 'stoa-rail-item', onClick: () => navGoRef.current.openSaved(item) },
          h('span', null, item.name)))) : null),
    window.__stoaOpenSetup ? null : h('div', { className: 'stoa-rail-foot' },
      h('button', { type: 'button', className: 'stoa-rail-item', 'data-on': tab === 'setup' ? '1' : '0', onClick: () => setTab('setup') },
        h(RailGlyph, { name: 'sliders', size: 14 }), h('span', null, 'Setup')))) : null
  return h('div', { className: 'stoa stoa-page', 'data-drop': dropping ? '1' : '0', 'data-shell': HOST_NAV ? '0' : '1',
    onDragOver: event => { if (carrying(event)) { event.preventDefault(); if (!dropping) setDropping(true) } },
    onDragLeave: event => { if (!event.currentTarget.contains(event.relatedTarget)) setDropping(false) },
    onDrop: async event => { if (!carrying(event)) return; event.preventDefault(); setDropping(false); for (const one of [...event.dataTransfer.files]) await takeFile(one) } },
  h(Style),
  HOST_NAV ? content : [standaloneRail, h('div', { key: 'main', className: 'stoa-shell-main' }, content)])
}
