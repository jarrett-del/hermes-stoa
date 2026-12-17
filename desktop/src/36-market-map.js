// -- the market map: one picture of a market, to read, act on, grow and adjust ---------------------------------------
// The same companies are drawn three ways (by segment, by who to call first, by what they use today). A mark is a
// disc of dots: its colour is how well the company fits, its size is whatever "Size by" says. Picking marks (a click,
// shift-click or a drag) is how anything is done to them.
const MAP_BANDS = ['1–49', '50–199', '200–999', '1,000+']
const bandOf = count => (!count ? '' : count < 50 ? MAP_BANDS[0] : count < 200 ? MAP_BANDS[1] : count < 1000 ? MAP_BANDS[2] : MAP_BANDS[3])
const WEIGHT_WORDS = ['Off', 'Nice', 'Matters', 'Must']
// The ways to slice the map are the dial's (DIAL_LENSES): by segment, or by what each company uses today. Priority is the dial itself.
const MAP_SIZES = [['people', 'People there', 'How many people work at the company'], ['named', 'People named', 'How many people you have named there'], ['same', 'Same size', 'Every company the same']]
const squaresOf = score => Math.max(1, Math.ceil(score / 20))
const hashOf = text => { let n = 2166136261; for (let i = 0; i < text.length; i++) { n ^= text.charCodeAt(i); n = Math.imul(n, 16777619) } return n >>> 0 }
/** How long ago a reason to call happened, in words; nothing when it carries no date. */
const agoWords = days => (days === null || days === undefined ? '' : days === 0 ? 'today' : days === 1 ? 'yesterday' : days < 60 ? days + ' days ago' : Math.round(days / 30) + ' months ago')
/** What every company Hermes adds to a map should carry, said the same way wherever the page asks for more. */
const RECORD = 'For each one record its source, its headcount, what it uses today for the job we do, and any signal with the date it happened.'
const namesOf = list => (list.length <= 2 ? list.map(c => c.company).join(' and ') : list[0].company + ', ' + list[1].company + ' and ' + (list.length - 2) + ' more')

/** Every company on a map, with what the picture needs worked out: a fit out of 100 (Hermes's judgement, or the
    requirements weighed the way the person set them), whether there is a reason to call now, and who the buyer is. */
function mapCompanies(market, weights, seenAt) {
  const own = Object.values(weights || {}).some(weight => weight !== 2)
  // "New" is a company that arrived since you last had this map open: what Hermes has just found, not the whole of a map you are seeing for the first time.
  const isFresh = c => { const at = Date.parse(c.added_at || '') || 0; return Boolean(at) && Boolean(seenAt) && at > seenAt }
  const out = []
  for (const segment of market.segments) {
    for (const c of segment.companies) {
      let score = Math.max(1, Math.min(5, Number(c.fit) || 3)) * 20, weighed = false
      const reqs = c.requirements || []
      if (own && reqs.length) {
        let total = 0, got = 0, missed = false
        for (const req of reqs) {
          const weight = weights[req.label] === undefined ? 2 : weights[req.label]
          if (!weight) continue
          total += weight
          if (req.shown) got += weight
          else if (weight === 3) missed = true
        }
        if (total) { score = Math.round(100 * got / total); if (missed) score = Math.min(score, 35); weighed = true }
      }
      const buyer = (c.people || [])[0] || null
      // Timing: how fresh the reason to call is. A dated one fades over about two months; one with no date sits just above
      // the middle; no reason at all is 0. `spread` is only where such a dot is drawn along the bottom of the chart, so
      // that they do not all sit on one spot: it is never shown as a number and never counted in the rank.
      const days = c.signal && c.signal_date ? Math.max(0, Math.round((Date.now() - new Date(c.signal_date + 'T12:00:00').getTime()) / 86400000)) : null
      const timing = !c.signal ? 0 : days === null || isNaN(days) ? 58 : Math.max(30, Math.min(100, Math.round(100 - days * 0.9)))
      out.push({ ...c, segment: c.segment || segment.name, score, weighed, buyer, reason: Boolean(c.signal), days: isNaN(days) ? null : days, timing, spread: 6 + hashOf(c.id) % 14,
        fresh: c.status === 'new' && isFresh(c), band: bandOf(c.headcount), uses: c.uses || '', rank: Math.round(score * 0.65 + timing * 0.35) + (buyer ? 2 : 0) })
    }
  }
  return out
}

/** The picture itself: the map drawn as a dial (DialPicture, below). It only draws and reports what was picked; what a pick means is the map's business. */
function MapPicture(given) { return h(DialPicture, given) }

/** A button that opens a short list beneath it. It closes on a choice, a click anywhere else, or Escape. */
function Menu({ label, title, kind, up, right, children }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const away = event => { if (box.current && !box.current.contains(event.target)) setOpen(false) }
    const key = event => { if (event.isComposing || event.keyCode === 229) return; if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key) }
  }, [open])
  return h('div', { ref: box, className: 'stoa-menu', 'data-up': up ? '1' : '0', 'data-right': right ? '1' : '0' },
    h('button', { type: 'button', className: kind === 'title' ? 'stoa-menutitle' : kind === 'foot' ? 'stoa-footbtn' : 'stoa-btn', title, 'aria-haspopup': 'menu', 'aria-expanded': open, onClick: () => setOpen(!open) },
      label, '\u00a0', h('span', { className: 'stoa-menucaret', 'aria-hidden': true }, '▾')),
    open ? h('div', { className: 'stoa-menulist', role: 'menu', onClick: event => { if (event.target.closest('[role="menuitem"]')) setOpen(false) } }, children) : null)
}
const MenuItem = ({ title, sub, on, danger, onClick }) => h('button', { type: 'button', role: 'menuitem', className: 'stoa-menuitem', 'data-on': on ? '1' : '0', 'data-danger': danger ? '1' : '0', onClick },
  h('span', null, title), sub ? h('small', null, sub) : null)

/** Save a map as an RFC 4180 formula-safe CSV. With `share`, buyers' names/titles and pipeline status are omitted. */
function saveCsv(market, share, pipe) {
  return rest('/market/' + encodeURIComponent(market.id) + '/csv?share=' + (share ? 1 : 0), pipe ? inPipe(pipe) : undefined)
    .then(file => {
      download(file.filename, file.csv, 'text/csv;charset=utf-8')
      host.notify({ kind: 'success', message: share ? 'Exported shareable CSV (' + plural(file.rows || 0, 'row', 'rows') + '): no buyers\' names or pipeline status.' : 'Exported CSV (' + plural(file.rows || 0, 'row', 'rows') + ').' })
    })
    .catch(error => host.notifyError(error, 'Stoa could not export the CSV'))
}

const MAP_CSV_MAX_BYTES = 2_000_000
const MAP_CSV_BATCH = 60

/** Minimal RFC 4180 CSV parser supporting quoted fields, embedded commas, escaped quotes, and CRLF/LF newlines. */
function parseCsvText(raw) {
  const text = String(raw || '').replace(/^\ufeff/, '')
  const rows = []
  let row = [], cell = '', inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++ }
        else inQuotes = false
      } else cell += ch
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(cell); cell = ''
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell); cell = ''
      if (row.some(v => v.trim() !== '')) rows.push(row)
      row = []
    } else {
      cell += ch
    }
  }
  row.push(cell)
  if (row.some(v => v.trim() !== '')) rows.push(row)
  return rows
}

const MAP_CSV_ALIASES = {
  company: ['company', 'name', 'company name', 'account', 'account name', 'organization', 'org', 'candidate', 'candidate name', 'person', 'full name'],
  domain: ['domain', 'website', 'website domain', 'url', 'company domain', 'web', 'site'],
  segment: ['segment', 'pool', 'category', 'vertical', 'sector', 'tier', 'group'],
  size: ['size', 'headcount', 'employees', 'employee count', 'people', 'company size', 'title', 'current title', 'role', 'job title'],
  location: ['location', 'city', 'hq', 'headquarters', 'region', 'geography', 'country'],
  uses: ['uses', 'uses today', 'incumbent', 'incumbent tool', 'current tool', 'tool', 'vendor', 'stack', 'employer', 'current employer', 'works at', 'current company'],
  signal: ['signal', 'buying signal', 'why now', 'trigger', 'reason to move'],
  signal_date: ['signal date', 'date'],
  why: ['why', 'why fit', 'notes', 'note', 'reason', 'summary'],
  source: ['source', 'source url', 'link'],
  fit: ['fit', 'fit score', 'score'],
  buyer_name: ['buyer', 'buyer name', 'contact', 'contact name'],
  buyer_title: ['buyer title', 'contact title']
}

/** Parse CSV text into Market Map target rows and report recognized vs ignored columns. */
function parseMapCsv(text, peopleMap) {
  const grid = parseCsvText(text)
  if (grid.length < 2) return { error: 'The CSV needs a header row and at least one data row.' }
  const headers = grid[0].map(h => h.trim())
  const norm = s => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const colFor = {}
  const matched = []
  const ignored = []
  headers.forEach((rawHeader, idx) => {
    const key = norm(rawHeader)
    let found = ''
    for (const [field, aliases] of Object.entries(MAP_CSV_ALIASES)) {
      if (colFor[field] !== undefined) continue
      if (aliases.includes(key)) { found = field; break }
    }
    if (found) {
      colFor[found] = idx
      matched.push({ field: found, header: rawHeader })
    } else if (rawHeader) {
      ignored.push(rawHeader)
    }
  })
  if (colFor.company === undefined) {
    return { error: 'No “company” or “name” column was found. Include a column named company or name.' }
  }
  const rows = []
  let skipped = 0
  for (let i = 1; i < grid.length; i++) {
    const line = grid[i]
    const get = field => (colFor[field] !== undefined ? String(line[colFor[field]] || '').trim() : '')
    const company = get('company')
    if (!company) { skipped++; continue }
    const entry = { company }
    const domain = get('domain')
    if (domain && !peopleMap) entry.domain = domain
    const segment = get('segment')
    if (segment) entry.segment = segment
    const size = get('size')
    if (size) entry.size = size
    const location = get('location')
    if (location) entry.location = location
    const uses = get('uses')
    if (uses) entry.uses = uses
    const signal = get('signal')
    if (signal) entry.signal = signal
    const signalDate = get('signal_date')
    if (signalDate) entry.signal_date = signalDate
    const why = get('why')
    if (why) entry.why = why
    const source = get('source')
    if (source) entry.source = source
    const rawFit = get('fit')
    if (rawFit) {
      const n = Number(rawFit)
      if (!isNaN(n) && n > 0) entry.fit = n > 5 ? Math.max(1, Math.min(5, Math.round(n / 20))) : Math.max(1, Math.min(5, Math.round(n)))
    }
    const bName = get('buyer_name'), bTitle = get('buyer_title')
    if (!peopleMap && (bName || bTitle)) entry.people = [{ name: bName, title: bTitle }]
    rows.push(entry)
  }
  if (!rows.length) return { error: 'Every row in that CSV had an empty company name.' }
  return { headers, matched, ignored, rows, skipped }
}

/** Upload parsed rows to POST /market/{id}/targets in sequential batches of 60. */
async function uploadMapTargetsBatched(marketId, rows, pipe, onProgress) {
  const totalBatches = Math.max(1, Math.ceil(rows.length / MAP_CSV_BATCH))
  const acc = { added: [], updated: [], held: [], problems: [], limit: '', total: 0 }
  for (let b = 0; b < totalBatches; b++) {
    if (onProgress) onProgress(b + 1, totalBatches)
    const chunk = rows.slice(b * MAP_CSV_BATCH, (b + 1) * MAP_CSV_BATCH)
    const res = await rest('/market/' + encodeURIComponent(marketId) + '/targets', {
      method: 'POST', body: { companies: chunk }, ...(pipe ? inPipe(pipe) : {})
    })
    acc.added.push(...(res.added || []))
    acc.updated.push(...(res.updated || []))
    acc.held.push(...(res.held || res.not_added || []))
    acc.problems.push(...(res.problems || []))
    if (res.limit) acc.limit = res.limit
    if (res.total !== undefined) acc.total = res.total
  }
  return acc
}

function enrichImportedPrompt(marketName, names, peopleMap) {
  const sample = names.length <= 20 ? names.join(', ') : names.slice(0, 20).join(', ') + ' and ' + (names.length - 20) + ' more'
  if (peopleMap) {
    return 'Enrich the ' + names.length + ' newly imported candidates on my candidate map “' + marketName + '” (' + sample
      + '): check each against the role requirements with evidence and source links, and fill in missing current title, current employer, location, and any reason to move with its date where public sources show them. Keep what is already recorded.'
  }
  return 'Enrich the ' + names.length + ' newly imported companies on my market map “' + marketName + '” (' + sample
    + '): check each against the map\'s requirements with evidence and source links, and fill in missing headcount, what each uses today, buying signals with dates, and likely buyers where public sources show them. Keep what is already recorded.'
}

/** Shared CSV confirmation preview + import result + Enrich imported rows component. */
function MapCsvPreview({ parsed, fileName, peopleMap, busy, progress, result, onConfirm, onCancel, onEnrich, confirmLabel }) {
  const fieldLabels = peopleMap
    ? { company: 'Candidate', segment: 'Pool', size: 'Current title', uses: 'Current employer', location: 'Location', signal: 'Reason to move', signal_date: 'Signal date', why: 'Why', source: 'Source', fit: 'Fit' }
    : { company: 'Company', domain: 'Domain', segment: 'Segment', size: 'Headcount', uses: 'Uses today', location: 'Location', signal: 'Buying signal', signal_date: 'Signal date', why: 'Why', source: 'Source', fit: 'Fit', buyer_name: 'Buyer', buyer_title: 'Buyer title' }
  if (result) {
    const imported = result.added.concat(result.updated)
    return h('div', { className: 'sd-csv-done' },
      h('div', { className: 'sd-csv-stats' },
        h('span', { className: 'stoa-chip', 'data-tone': 'good' }, result.added.length + ' added'),
        result.updated.length ? h('span', { className: 'stoa-chip' }, result.updated.length + ' updated') : null,
        result.held.length ? h('span', { className: 'stoa-chip', 'data-tone': 'warn' }, result.held.length + ' held') : null),
      result.limit ? h('p', { className: 'stoa-sub', style: { margin: '8px 0 0' } }, result.limit) : null,
      h('div', { className: 'stoa-btns', style: { marginTop: 10 } },
        imported.length && onEnrich ? h(Btn, { kind: 'primary', onClick: () => onEnrich(imported) }, 'Enrich imported rows') : null,
        h(Btn, { kind: imported.length ? 'quiet' : 'primary', onClick: onCancel }, 'Done')))
  }
  const batches = Math.max(1, Math.ceil(parsed.rows.length / MAP_CSV_BATCH))
  const sample = parsed.rows.slice(0, 5)
  return h('div', { className: 'sd-csv-preview' },
    h('div', { className: 'sd-csv-summary' },
      h('b', null, fileName),
      h('span', { className: 'stoa-sub' },
        plural(parsed.rows.length, 'row', 'rows') + ' ready · ' + plural(batches, 'batch', 'batches') + ' of up to ' + MAP_CSV_BATCH
        + (parsed.skipped ? ' · ' + plural(parsed.skipped, 'blank row', 'blank rows') + ' skipped' : ''))),
    h('div', { className: 'sd-csv-cols' },
      parsed.matched.map(m => h('span', { key: m.field, className: 'sd-csv-col' },
        h('b', null, fieldLabels[m.field] || m.field), ' ← ', m.header)),
      parsed.ignored.length ? h('span', { className: 'stoa-sub' }, 'Ignored: ' + parsed.ignored.slice(0, 6).join(', ') + (parsed.ignored.length > 6 ? ' +' + (parsed.ignored.length - 6) : '')) : null),
    h('div', { className: 'sd-csv-tablewrap' },
      h('table', { className: 'sd-csv-table' },
        h('thead', null, h('tr', null,
          h('th', null, peopleMap ? 'Candidate' : 'Company'),
          !peopleMap ? h('th', null, 'Domain') : null,
          h('th', null, peopleMap ? 'Pool' : 'Segment'),
          h('th', null, peopleMap ? 'Current title' : 'Headcount'),
          h('th', null, peopleMap ? 'Current employer' : 'Uses today'),
          h('th', null, peopleMap ? 'Reason to move' : 'Buying signal'))),
        h('tbody', null, sample.map((r, i) => h('tr', { key: i },
          h('td', null, h('b', null, r.company)),
          !peopleMap ? h('td', null, r.domain || '—') : null,
          h('td', null, r.segment || '—'),
          h('td', null, r.size || '—'),
          h('td', null, r.uses || '—'),
          h('td', null, r.signal || '—')))))),
    parsed.rows.length > 5 ? h('p', { className: 'stoa-sub', style: { margin: '6px 0 0' } }, 'Showing first 5 of ' + parsed.rows.length + ' rows.') : null,
    h('div', { className: 'stoa-btns', style: { marginTop: 10 } },
      h(Btn, { kind: 'primary', disabled: busy, onClick: onConfirm },
        busy ? (progress || 'Importing…') : (confirmLabel || ('Import ' + plural(parsed.rows.length, 'row', 'rows')))),
      h(Btn, { kind: 'quiet', disabled: busy, onClick: onCancel }, 'Cancel')))
}

/** Inline CSV import panel inside an existing Market Map. */
function MapCsvImport({ market, pipe, peopleMap, onClose }) {
  const [fileName, setFileName] = useState('')
  const [parsed, setParsed] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [result, setResult] = useState(null)
  const inputRef = useRef(null)

  const pickFile = event => {
    const file = event.target.files && event.target.files[0]
    if (!file) return
    setResult(null); setError('')
    if (file.size > MAP_CSV_MAX_BYTES) {
      setParsed(null)
      setError('That file is over 2 MB (' + (file.size / 1e6).toFixed(1) + ' MB). Split it into smaller parts.')
      return
    }
    setFileName(file.name)
    file.text().then(text => {
      const out = parseMapCsv(text, peopleMap)
      if (out.error) { setParsed(null); setError(out.error) }
      else { setParsed(out); setError('') }
    }).catch(() => { setParsed(null); setError('Stoa could not read that file.') })
  }

  const runImport = async () => {
    if (!parsed || busy) return
    setBusy(true); setError('')
    try {
      const acc = await uploadMapTargetsBatched(market.id, parsed.rows, pipe, (cur, tot) => {
        setProgress(tot > 1 ? 'Importing batch ' + cur + ' of ' + tot + '…' : 'Importing…')
      })
      refresh()
      setResult(acc)
      host.notify({
        kind: acc.held.length && !acc.added.length && !acc.updated.length ? 'info' : 'success',
        message: 'Imported into ' + market.name + ': ' + acc.added.length + ' added'
          + (acc.updated.length ? ', ' + acc.updated.length + ' updated' : '')
          + (acc.held.length ? ', ' + acc.held.length + ' held by map limit' : '') + '.'
      })
    } catch (err) {
      setError(why(err) || 'Stoa could not import that CSV.')
      host.notifyError(err, 'CSV import failed')
    }
    setBusy(false); setProgress('')
  }

  const enrich = names => {
    const sent = toChat(enrichImportedPrompt(market.name, names, peopleMap), null, 'maps')
    if (sent) {
      host.notify({ kind: 'info', message: 'Hermes is enriching the imported rows on ' + market.name + '.' })
      onClose()
    }
  }

  return h('div', { className: 'stoa-box stoa-mapform sd-csv-panel' },
    h('div', { className: 'sd-csv-head' },
      h('div', null,
        h('div', { className: 'stoa-eyebrow' }, 'Import CSV'),
        h('div', { className: 'stoa-name' }, 'Add ' + (peopleMap ? 'candidates' : 'companies') + ' to “' + market.name + '”')),
      h(Btn, { kind: 'quiet', onClick: onClose }, 'Close')),
    !parsed && !result ? h('div', { style: { marginTop: 8 } },
      h('p', { className: 'stoa-sub', style: { margin: '0 0 10px' } },
        peopleMap
          ? 'Upload a CSV up to 2 MB with a candidate or name column (plus optional pool, title, employer, location, reason to move). Rows are uploaded in batches of 60.'
          : 'Upload a CSV up to 2 MB with a company or name column (plus optional domain, website, segment, headcount, location, uses, signal). Rows are uploaded in batches of 60.'),
      h('input', { ref: inputRef, type: 'file', accept: '.csv,text/csv', style: { display: 'none' }, onChange: pickFile }),
      h('div', { className: 'stoa-btns', style: { marginTop: 0 } },
        h(Btn, { kind: 'primary', onClick: () => inputRef.current && inputRef.current.click() }, 'Choose CSV file…'),
        h(Btn, { kind: 'quiet', onClick: onClose }, 'Cancel'))) : null,
    error ? h('p', { className: 'sd-csv-err' }, error) : null,
    parsed || result ? h(MapCsvPreview, {
      parsed, fileName, peopleMap, busy, progress, result,
      onConfirm: runImport, onCancel: onClose, onEnrich: enrich
    }) : null)
}

/** Side-rail drawer form to manually add a single company (or candidate) to a Market Map via POST /market/{id}/targets. */
function TargetAddForm({ market, shape, pipe, peopleMap, onDone, onImportCsv }) {
  const segList = []
  const seenSeg = new Set()
  for (const s of (market.defined_segments || market.segments || [])) {
    if (s.name && !seenSeg.has(s.name)) { seenSeg.add(s.name); segList.push(s.name) }
  }
  const [v, setV] = useState({
    company: '',
    domain: '',
    segment: segList[0] || '',
    size: '',
    location: '',
    uses: '',
    signal: '',
    fitVal: 'auto'
  })
  const [busy, setBusy] = useState(false)
  const set = key => ev => setV(now => ({ ...now, [key]: ev.target.value }))

  const submit = async ev => {
    ev.preventDefault()
    if (!v.company.trim() || busy) return
    setBusy(true)
    const body = {
      company: v.company.trim(),
      segment: v.segment.trim(),
      size: v.size.trim(),
      location: v.location.trim(),
      uses: v.uses.trim(),
      signal: v.signal.trim(),
      ...(v.fitVal !== 'auto' ? { fit: Number(v.fitVal) } : {})
    }
    if (!peopleMap && v.domain.trim()) body.domain = v.domain.trim()
    try {
      const res = await rest('/market/' + encodeURIComponent(market.id) + '/targets', { method: 'POST', body, ...(pipe ? inPipe(pipe) : {}) })
      refresh()
      if ((res.held || res.not_added || []).length && !(res.added || []).length && !(res.updated || []).length) {
        host.notify({ kind: 'info', message: res.limit || 'This map is at its company limit. Raise it under Map facts to add more.' })
      } else {
        const verb = (res.updated || []).length && !(res.added || []).length ? 'Updated ' : 'Added '
        host.notify({ kind: 'success', message: verb + v.company.trim() + ' on ' + market.name + '.' })
        onDone()
      }
    } catch (error) {
      host.notifyError(error, 'Could not add ' + (peopleMap ? 'candidate' : 'company'))
    }
    setBusy(false)
  }

  return h('div', { className: 'sd-target-add' },
    h('div', { className: 'stoa-eyebrow' }, peopleMap ? 'NEW CANDIDATE' : 'NEW TARGET'),
    h('div', { className: 'stoa-maph', style: { marginBottom: 10 } }, peopleMap ? 'Add candidate to map' : 'Add company to map'),
    h('form', { className: 'stoa-form sd-target-edit', onSubmit: submit },
      h('label', { 'data-wide': '1' },
        h('small', { className: 'stoa-eyebrow' }, peopleMap ? 'Candidate name' : 'Company name'),
        h('input', { className: 'stoa-field', autoFocus: true, required: true, value: v.company, placeholder: peopleMap ? 'Dana Whitfield' : 'Synctera', onChange: set('company') })),
      !peopleMap ? h('label', { 'data-wide': '1' },
        h('small', { className: 'stoa-eyebrow' }, 'Website domain'),
        h('input', { className: 'stoa-field', value: v.domain, placeholder: 'synctera.com', onChange: set('domain') })) : null,
      h('label', { 'data-wide': '1' },
        h('small', { className: 'stoa-eyebrow' }, peopleMap ? 'Pool' : 'Segment'),
        segList.length
          ? h('select', { className: 'stoa-field', value: v.segment, onChange: set('segment') },
              segList.map(name => h('option', { key: name, value: name }, name)))
          : h('input', { className: 'stoa-field', value: v.segment, placeholder: peopleMap ? 'Pool name' : 'Segment name', onChange: set('segment') })),
      h('label', null,
        h('small', { className: 'stoa-eyebrow' }, peopleMap ? 'Current title' : 'Headcount'),
        h('input', { className: 'stoa-field', value: v.size, placeholder: peopleMap ? 'VP Risk' : '180', onChange: set('size') })),
      h('label', null,
        h('small', { className: 'stoa-eyebrow' }, 'Location'),
        h('input', { className: 'stoa-field', value: v.location, placeholder: 'City, State', onChange: set('location') })),
      h('label', { 'data-wide': '1' },
        h('small', { className: 'stoa-eyebrow' }, peopleMap ? 'Current employer' : (shape === 'roles' ? 'Works with' : 'Uses today')),
        h('input', { className: 'stoa-field', value: v.uses, placeholder: peopleMap ? 'Current company' : 'Sardine', onChange: set('uses') })),
      h('label', { 'data-wide': '1' },
        h('small', { className: 'stoa-eyebrow' }, peopleMap ? 'Reason to move' : 'Buying signal'),
        h('input', { className: 'stoa-field', value: v.signal, placeholder: peopleMap ? 'Team reorg, open to VP roles' : 'Hiring Head of Risk Ops', onChange: set('signal') })),
      h('label', { 'data-wide': '1' },
        h('small', { className: 'stoa-eyebrow' }, 'Fit (optional)'),
        h('select', { className: 'stoa-field', value: v.fitVal, onChange: set('fitVal') },
          h('option', { value: 'auto' }, 'Default (3 · Okay)'),
          h('option', { value: '5' }, '5 · Strong (100)'),
          h('option', { value: '4' }, '4 · Good (80)'),
          h('option', { value: '3' }, '3 · Okay (60)'),
          h('option', { value: '2' }, '2 · Weak (40)'),
          h('option', { value: '1' }, '1 · Poor (20)'))),
      h('div', { className: 'stoa-btns', style: { gridColumn: '1 / -1', marginTop: 6 } },
        h(Btn, { type: 'submit', kind: 'primary', disabled: busy || !v.company.trim() }, busy ? 'Saving…' : (peopleMap ? 'Save candidate' : 'Save company')),
        h(Btn, { kind: 'quiet', onClick: onDone }, 'Cancel'))),
    onImportCsv ? h('div', { className: 'sd-target-addfoot' },
      h('button', { type: 'button', className: 'sd-strat-link', onClick: onImportCsv }, 'Or import a CSV list')) : null)
}

/** Starting a map: either describe the market for Hermes, or start directly from a CSV without an AI chat turn. */
function NewMap({ first, onClose, shape, onCreated }) {
  const role = shape === 'roles'
  const mapPipe = useContext(InPipe) || $pipe.get()        // on the page itself nothing names a pipeline but the one it is showing
  const [tab, setTab] = useState('prompt')                 // 'prompt' | 'csv'
  const [goes, setGoes] = useState(() => (role ? $filter.get().group || '' : ''))       // the search it is for: the one the pipeline is narrowed to, to begin with
  const [findMore, setFindMore] = useState(true)        // look on the web for candidates, or keep to the people named in the request
  const [text, setText] = useState('')
  const [mapName, setMapName] = useState('')
  const [fileName, setFileName] = useState('')
  const [parsed, setParsed] = useState(null)
  const [csvErr, setCsvErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [csvResult, setCsvResult] = useState(null)
  const [createdMap, setCreatedMap] = useState(null)
  const fileRef = useRef(null)
  // What is sent is what the form shows: a search remembered from the board's filter that is done, closed or another
  // pipeline's is not one of the choices, so the map is for a new search.
  const searches = ((useDesk().data || {}).groups || []).filter(row => row.status === 'open' || row.status === 'hold')
  const search = searches.some(row => row.name === goes) ? goes : ''
  const go = () => {
    const said = text.trim()
    if (!said) return
    const sent = toChat(role ? ((SDK.mapIntent && (onPage && $talk.get().busy ? false : SDK.mapIntent(mapPipe, search, findMore))), roleMapAsk(said, search, findMore)) : 'Map a new market for me and keep it on the desk as a map of its own: ' + said + ' Name the market, split it into segments that would each get a different pitch, set the requirements, '
      + 'then research companies. For each one record the evidence and its source, its headcount, what it uses today for the job we do, any signal with the date it happened, and the likely buyer if you come across one. Tell me when it is on the desk.', null, 'maps')
    if (!sent) return
    host.notify({ kind: 'info', message: 'Hermes is mapping it. The map appears here when it is saved, which takes a few minutes.' })
    setText('')
    if (onClose) onClose()
  }
  const pickCsv = event => {
    const file = event.target.files && event.target.files[0]
    if (!file) return
    setCsvResult(null); setCsvErr('')
    if (file.size > MAP_CSV_MAX_BYTES) {
      setParsed(null)
      setCsvErr('That file is over 2 MB (' + (file.size / 1e6).toFixed(1) + ' MB). Split it into smaller parts.')
      return
    }
    setFileName(file.name)
    if (!mapName.trim()) setMapName(file.name.replace(/\.csv$/i, '').replace(/[_-]+/g, ' ').trim())
    file.text().then(raw => {
      const out = parseMapCsv(raw, role)
      if (out.error) { setParsed(null); setCsvErr(out.error) }
      else { setParsed(out); setCsvErr('') }
    }).catch(() => { setParsed(null); setCsvErr('Stoa could not read that file.') })
  }
  const createFromCsv = async () => {
    const name = mapName.trim()
    if (!name || !parsed || busy) return
    setBusy(true); setCsvErr('')
    try {
      const segs = [...new Set(parsed.rows.map(r => r.segment).filter(Boolean))].slice(0, 12).map(s => ({ name: s }))
      const defineBody = { name, segments: segs }
      if (role) {
        defineBody.rows = 'people'
        if (search) defineBody.search = search
      }
      setProgress('Creating map…')
      const created = await rest('/market/create', { method: 'POST', body: defineBody, ...(mapPipe ? inPipe(mapPipe) : {}) })
      const marketId = created.market && created.market.id
      if (!marketId) throw new Error('Map was not created')
      setCreatedMap({ id: marketId, name: (created.market && created.market.name) || name })
      const acc = await uploadMapTargetsBatched(marketId, parsed.rows, mapPipe, (cur, tot) => {
        setProgress(tot > 1 ? 'Importing batch ' + cur + ' of ' + tot + '…' : 'Importing rows…')
      })
      refresh()
      setCsvResult(acc)
      if (onCreated) onCreated(marketId)
      host.notify({
        kind: 'success',
        message: 'Created “' + name + '” with ' + plural(acc.added.length, role ? 'candidate' : 'company', role ? 'candidates' : 'companies') + '.'
      })
    } catch (err) {
      setCsvErr(why(err) || 'Could not create map from CSV.')
      host.notifyError(err, 'Could not create map from CSV')
    }
    setBusy(false); setProgress('')
  }
  const enrichNew = names => {
    const name = (createdMap && createdMap.name) || mapName.trim()
    const sent = toChat(enrichImportedPrompt(name, names, role), null, 'maps')
    if (sent) {
      host.notify({ kind: 'info', message: 'Hermes is enriching the imported rows on ' + name + '.' })
      if (onClose) onClose()
    }
  }
  return h('div', { className: 'stoa-box stoa-mapform' },
    h('div', { className: 'sd-newmap-head' },
      h('label', { className: 'stoa-name', htmlFor: tab === 'prompt' ? 'stoa-newmap' : 'stoa-newmap-csvname' },
        role ? (first ? 'Map the candidates for a role' : 'A new candidate map') : first ? 'Map your first market' : 'A new map'),
      h('div', { className: 'stoa-tabs', style: { margin: 0 }, role: 'tablist', 'aria-label': 'How to start this map' },
        h('button', { type: 'button', role: 'tab', 'aria-selected': tab === 'prompt', className: 'stoa-tab', 'data-on': tab === 'prompt' ? '1' : '0', onClick: () => setTab('prompt') }, 'Ask Hermes'),
        h('button', { type: 'button', role: 'tab', 'aria-selected': tab === 'csv', className: 'stoa-tab', 'data-on': tab === 'csv' ? '1' : '0', onClick: () => setTab('csv') }, 'Start from CSV'))),
    tab === 'prompt'
      ? [
        h('p', { key: 'p', className: 'stoa-sub', style: { margin: '6px 0 8px' } }, role ? 'Describe the role and who would fit it. Hermes splits the candidates into pools, finds people who could fill the role from public sources, each with their own fit and the evidence for it, and saves them as a map of its own. It takes a few minutes, and you can keep working while it does.' : 'Say what you sell and who you are after. Hermes names the market, splits it into segments, researches companies and saves it as a map of its own. It takes a few minutes, and you can keep working while it does.'),
        h('textarea', { key: 'ta', id: 'stoa-newmap', className: 'stoa-field stoa-maptext', rows: 3, autoFocus: !first, value: text, placeholder: role ? 'A Head of Events for a 40-person trade association in Columbus. Has run a 3,000-person annual show end to end. $130–150k, hybrid.' : 'We sell a fraud prevention tool to fintechs and marketplaces in the US with a small risk team.', onChange: event => setText(event.target.value) }),
        role ? h(MapFor, { key: 'mf', pipe: mapPipe, value: search, onChange: setGoes, web: findMore, onWeb: setFindMore }) : null,
        h('div', { key: 'btns', className: 'stoa-btns' },
          h(Btn, { kind: 'primary', disabled: !text.trim(), onClick: go }, 'Have Hermes map it'),
          h(Btn, { onClick: () => setTab('csv') }, 'Start from CSV'),
          onClose ? h(Btn, { kind: 'quiet', onClick: onClose }, 'Cancel') : null)
      ]
      : [
        h('p', { key: 'cp', className: 'stoa-sub', style: { margin: '6px 0 8px' } },
          role ? 'Upload a CSV of candidates to create a map right away without waiting for Hermes. You can enrich missing fields afterward.' : 'Upload a CSV of target companies to create a map right away without waiting for Hermes. You can enrich missing fields afterward.'),
        h('label', { key: 'cn', style: { display: 'block', marginBottom: 8 } },
          h('small', { className: 'stoa-eyebrow' }, 'Map name'),
          h('input', { id: 'stoa-newmap-csvname', className: 'stoa-field', value: mapName, maxLength: 120, placeholder: role ? 'VP Engineering Candidates' : 'US Fintech Fraud Prevention', onChange: event => setMapName(event.target.value) })),
        h('input', { key: 'fi', ref: fileRef, type: 'file', accept: '.csv,text/csv', style: { display: 'none' }, onChange: pickCsv }),
        !parsed && !csvResult ? h('div', { key: 'cbtns', className: 'stoa-btns', style: { marginTop: 4 } },
          h(Btn, { kind: 'primary', onClick: () => fileRef.current && fileRef.current.click() }, 'Choose CSV file…'),
          onClose ? h(Btn, { kind: 'quiet', onClick: onClose }, 'Cancel') : null) : null,
        csvErr ? h('p', { key: 'ce', className: 'sd-csv-err' }, csvErr) : null,
        parsed || csvResult ? h(MapCsvPreview, {
          key: 'cprev', parsed, fileName, peopleMap: role, busy, progress, result: csvResult,
          confirmLabel: 'Create map & import ' + plural((parsed && parsed.rows.length) || 0, 'row', 'rows'),
          onConfirm: createFromCsv,
          onCancel: () => { setParsed(null); setCsvResult(null); setFileName(''); if (onClose) onClose() },
          onEnrich: enrichNew
        }) : null
      ])
}

/** A map by the numbers, in a window over the page: what is on it and how complete it is, where it came from, what it
    has cost so far, and the limits set on it. Hermes's cost is Hermes's own estimate, counted for the turns that worked on this map. */
function MapFacts({ market, onClose, onFill }) {
  const pipe = useContext(InPipe)
  const box = useRef(null)
  const query = useQuery({ queryKey: ['stoa', 'facts', market.id, pipe || ''], queryFn: () => rest('/market/' + encodeURIComponent(market.id) + '/facts', pipe ? inPipe(pipe) : undefined), staleTime: 2000 })
  const [typed, setTyped] = useState(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => { const el = box.current; if (el && !el.open && el.showModal) el.showModal() }, [])
  const facts = query.data
  useEffect(() => { if (facts && typed === null) setTyped(Object.fromEntries(Object.entries(facts.limits).map(([name, value]) => [name, value ? String(value) : '']))) }, [facts])
  const close = () => { const el = box.current; if (el && el.open) el.close(); else onClose() }
  const save = event => {
    event.preventDefault()
    setSaving(true)
    rest('/market/' + encodeURIComponent(market.id) + '/limits', { method: 'POST', ...inPipe(pipe), body: Object.fromEntries(Object.entries(typed || {}).map(([name, value]) => [name, Number(String(value).replace(/[^0-9.]/g, '')) || 0])) })
      .then(result => { refresh(); host.notify({ kind: result.ok ? 'success' : 'info', message: result.ok ? 'Limits saved for this map.' : result.error || 'Stoa could not save that.' }) })
      .catch(error => host.notifyError(error, 'Stoa could not save the limits')).then(() => setSaving(false))
  }
  const big = n => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : String(n))
  const usd = n => '$' + Number(n || 0).toFixed(2)
  const day = stamp => { const d = new Date(String(stamp || '').slice(0, 10) + 'T12:00:00'); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) }
  let body
  if (!facts) body = h('p', { className: 'stoa-sub' }, query.error ? 'The numbers could not be read: ' + why(query.error) : 'Counting…')
  else {
    const on = facts.on_it, cost = facts.cost, total = on.companies || 1
    const persons = (facts.rows || rowsOf(market)) === 'people'      // a candidate map: no headcount and no buyer, a title and an employer
    const cover = persons ? [['Checked against the role', on.checked, on.companies], ['With a source link', on.sourced, on.companies], ['Title known', on.sized, on.companies],
      ['Employer known', on.uses, on.companies], ['Reasons to move with a date', on.dated, on.signals]]
      : [['Checked against the requirements', on.checked, on.companies], ['With a source link', on.sourced, on.companies], ['Headcount known', on.sized, on.companies],
      ['What it uses today known', on.uses, on.companies], ['A buyer named', on.buyers, on.companies], ['Signals with a date', on.dated, on.signals]]
    const askable = facts.gaps.filter(gap => gap.ask)
    const limitRow = (name, label, hint, now) => h('label', { key: name, className: 'stoa-factlimit' },
      h('span', null, h('b', null, label), h('small', null, hint)),
      h('input', { className: 'stoa-field', inputMode: 'decimal', value: (typed || {})[name] || '', placeholder: 'No limit', 'aria-label': label, onChange: event => setTyped({ ...(typed || {}), [name]: event.target.value }) }),
      h('small', { className: 'stoa-factnow' }, now))
    body = [
      h('div', { key: 'grid', className: 'stoa-factgrid' },
        h('section', null, h('div', { className: 'stoa-sechead', style: { padding: '0 0 8px' } }, h('span', { className: 'stoa-eyebrow' }, 'What is on it')),
          h('div', { className: 'stoa-factfigs' }, [[persons ? 'Candidates' : 'Companies', on.companies], [persons ? 'Pools' : 'Segments', on.segments], ['In the pipeline', on.in_pipeline], ['Dismissed', on.dismissed]].map(pair =>
            h('div', { key: pair[0] }, h('b', null, pair[1]), h('small', null, pair[0])))),
          cover.map(row => h('div', { key: row[0], className: 'stoa-factrow' }, h('span', null, row[0]), h('span', { className: 'stoa-num' }, row[1] + ' of ' + row[2]),
            h('u', { className: 'stoa-mapmeter' }, h('i', { style: { width: (row[2] ? Math.round(100 * row[1] / row[2]) : 0) + '%' } })))),
          askable.length ? h('div', { className: 'stoa-btns', style: { marginTop: 12 } }, h(Btn, { title: 'Sends Hermes a line asking it to fill in ' + askable.map(gap => gap.what).join(', ') + ' where a source says so', onClick: () => { if (onFill(askable)) close() } }, 'Ask Hermes to fill in what is missing')) : null),
        h('section', null, h('div', { className: 'stoa-sechead', style: { padding: '0 0 8px' } }, h('span', { className: 'stoa-eyebrow' }, 'Where it came from')),
          facts.sources.links ? [h('p', { key: 'p', style: { margin: '0 0 8px' } }, plural(facts.sources.links, 'source link', 'source links') + ' from ' + plural(facts.sources.sites, 'site', 'sites') + '.'),
            facts.sources.top.map(row => h('div', { key: row.site, className: 'stoa-factrow', 'data-plain': '1' }, h('span', { style: { overflowWrap: 'anywhere' } }, row.site), h('span', { className: 'stoa-num' }, plural(row.links, 'link', 'links'))))]
            : h('p', { className: 'stoa-sub' }, 'No ' + (persons ? 'candidate' : 'company') + ' on this map has a source link yet.'),
          h('div', { className: 'stoa-sechead', style: { padding: '0 0 8px', marginTop: 18 } }, h('span', { className: 'stoa-eyebrow' }, 'What it has cost')),
          h('div', { className: 'stoa-factcost' },
            h('div', null, h('b', null, cost.runs ? (cost.usd === null ? 'No price known' : usd(cost.usd)) : usd(0)), h('small', null, 'Hermes\'s work, as Hermes estimates it')),
            h('p', { className: 'stoa-sub' }, cost.runs
              ? plural(cost.runs, 'turn', 'turns') + ' · ' + plural(cost.calls, 'model call', 'model calls') + ' · ' + cost.minutes + ' min of model time · ' + big(cost.tokens.in + cost.tokens.cache_read + cost.tokens.cache_write) + ' tokens in, ' + big(cost.tokens.out) + ' out'
                + (cost.usd !== null ? ' · ' + usd(cost.usd_month) + ' this month' : '') + (cost.unpriced && cost.usd !== null ? ' · ' + plural(cost.unpriced, 'call', 'calls') + ' had no price and is not in the figure' : '')
              : 'Nothing counted yet. Counting starts the next time Hermes works on this map.')),
          h('div', { className: 'stoa-factrow', 'data-plain': '1' }, h('span', null, 'People Data Labs lookups'), h('span', { className: 'stoa-num' }, cost.lookups_month + ' this month · ' + cost.lookups + ' in all')),
          h('div', { className: 'stoa-factrow', 'data-plain': '1' }, h('span', null, 'Exa searches through Stoa'), h('span', { className: 'stoa-num' }, cost.searches_month + ' this month · ' + cost.searches + ' in all')),
          h('p', { className: 'stoa-sub', style: { marginTop: 8 } }, 'The dollar figure is Hermes\'s own estimate from the provider\'s price list, for the turns that worked on this map' + (cost.since ? ' since ' + day(cost.since) : '') + '. It is not an invoice. Web research Hermes does with its own tools is inside that figure; only searches made through Stoa are counted on the Exa line.'))),
      h('form', { key: 'limits', className: 'stoa-factlimits', onSubmit: save },
        h('div', { className: 'stoa-sechead', style: { padding: '0 0 8px' } }, h('span', { className: 'stoa-eyebrow' }, 'Limits for this map'), h('span', { className: 'stoa-sub' }, 'leave a box empty for no limit')),
        limitRow('companies', (persons ? 'Candidates' : 'Companies') + ' on the map', 'Hermes stops adding when the map holds this many', on.companies + ' now'),
        limitRow('budget', 'Hermes\'s work a month, in dollars', 'By Hermes\'s estimate; past it, Stoa refuses new ' + (persons ? 'candidates' : 'companies') + ' and searches for this map', usd(cost.usd_month) + ' this month'),
        limitRow('lookups', 'People Data Labs lookups a month', 'For this map alone, inside the cap for the whole desk', cost.lookups_month + ' this month'),
        limitRow('searches', 'Exa searches a month', 'Searches made through Stoa for this map', cost.searches_month + ' this month'),
        h('p', { className: 'stoa-sub', style: { margin: '8px 0 0' } }, 'At a limit, Stoa refuses the next step and tells Hermes to stop and tell you. It cannot stop a turn that is already running.'),
        h('div', { className: 'stoa-btns' }, h(Btn, { type: 'submit', kind: 'primary', disabled: saving || typed === null }, saving ? 'Saving…' : 'Save limits')))]
  }
  return h('dialog', { ref: box, className: 'stoa-dialog', 'aria-modal': 'true', 'aria-label': 'Map facts: ' + market.name, onClose, onClick: event => { if (event.target === box.current) close() } },
    h('div', { className: 'stoa-dialogin' },
      h('div', { className: 'stoa-dialoghead' },
        h('div', { className: 'stoa-grow', style: { minWidth: 0 } }, h('div', { className: 'stoa-eyebrow' }, 'Map facts'), h('div', { className: 'stoa-maph' }, market.name),
          facts ? h('div', { className: 'stoa-sub' }, ['made ' + day(facts.created), 'last changed ' + day(facts.updated)].join(' · ')) : null),
        h(Btn, { kind: 'quiet', 'aria-label': 'Close', onClick: close }, 'Close')),
      body))
}

/** Shared concentric target glyph matching DialPicture semantics across Landscape and Proof. */
function MapMark({ c, sel, size = 22 }) {
  const state = c.status === 'tracked' ? 'in' : c.fresh ? 'fresh' : 'on'
  const tone = DIAL.toneOf(c.score)
  const r = c.status === 'tracked' || c.score >= 75 ? 5.6 : 4.8
  return h('svg', {
    className: 'sd-mark-svg stoa-mapco sd-dial-co',
    width: size, height: size, viewBox: '-12 -12 24 24',
    'data-state': state, 'data-tone': tone, 'data-band': '1',
    'data-sel': sel ? '1' : '0', 'data-hot': c.reason && c.days !== null && c.days <= 16 ? '1' : '0',
    'aria-hidden': true
  },
  h('circle', { className: 'sd-dial-base', r: (r + (c.reason ? 5 : 2)).toFixed(1) }),
  c.reason ? h('circle', { className: 'sd-dial-sig', r: (r + 3).toFixed(1) }) : null,
  h('circle', { className: 'sd-dial-disc', r: r.toFixed(1) }),
  h('circle', { className: 'sd-dial-edge', r: r.toFixed(1) }),
  h('path', { className: 'stoa-mapbrk', d: DIAL.brackets(c.reason ? 10 : 8) }))
}

/** Interactive 2D Fit x Buying Signal cartographic quadrant plot sharing Dial's mark language and blueprint well. */
function MapMatrix({ market, list, sizeBy, sel, shown, onPick, onLasso, onClear, say }) {
  const [hover, setHover] = useState('')
  const [lasso, setLasso] = useState(null)
  const wrapRef = useRef(null), drag = useRef(null), lassoed = useRef(false)
  const svgW = 828, svgH = 388, pL = 50, pR = 24, pT = 28, pB = 34
  const plotW = svgW - pL - pR, plotH = svgH - pT - pB
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
  const sx = val => pL + (clamp(val, 0, 100) / 100) * plotW
  const sy = val => pT + plotH - (clamp(val, 0, 100) / 100) * plotH
  const midX = sx(75), midY = sy(50)

  const sizeFor = c => {
    if (sizeBy === 'same') return 7.5
    if (sizeBy === 'named') return clamp(5.8 + Math.min(4, (c.people || []).length) * 1.4, 5.8, 11.4)
    return clamp(c.headcount ? 5.6 + Math.log10(Math.max(10, c.headcount)) * 1.35 : 7, 5.6, 11.2)
  }

  const placedBoxes = [
    { x1: svgW - pR - 110, y1: pT, x2: svgW - pR, y2: pT + 22 },
    { x1: pL, y1: pT, x2: pL + 118, y2: pT + 22 },
    { x1: svgW - pR - 110, y1: pT + plotH - 22, x2: svgW - pR, y2: pT + plotH },
    { x1: pL, y1: pT + plotH - 22, x2: pL + 90, y2: pT + plotH }
  ]
  const overlaps = (a, b) => !(a.x2 + 6 <= b.x1 || b.x2 + 6 <= a.x1 || a.y2 + 4 <= b.y1 || b.y2 + 4 <= a.y1)
  const sorted = list.slice().sort((a, b) => b.rank - a.rank)
  const rawNodes = sorted.map(c => ({
    c, r: sizeFor(c),
    cx: sx(c.score || 0), cy: sy(c.reason ? c.timing : c.spread),
    top: (c.score || 0) >= 75 && Boolean(c.reason)
  }))
  // Gentle collision separation keeping marks near true Fit × Signal coordinates
  for (let pass = 0; pass < 18; pass++) {
    for (let i = 0; i < rawNodes.length; i++) {
      for (let j = i + 1; j < rawNodes.length; j++) {
        const p = rawNodes[i], q = rawNodes[j]
        let dx = q.cx - p.cx, dy = q.cy - p.cy
        const d = Math.hypot(dx, dy) || 0.01
        const min = p.r + q.r + (p.c.reason || q.c.reason ? 7.5 : 4.5)
        if (d < min) {
          const push = (min - d) / 2
          dx /= d; dy /= d
          p.cx = clamp(p.cx - dx * push, pL + 10, pL + plotW - 10)
          p.cy = clamp(p.cy - dy * push, pT + 10, pT + plotH - 10)
          q.cx = clamp(q.cx + dx * push, pL + 10, pL + plotW - 10)
          q.cy = clamp(q.cy + dy * push, pT + 10, pT + plotH - 10)
        }
      }
    }
  }
  const nodes = rawNodes.map(n => {
    const { c, cx, cy, r } = n
    const anchor = cx > svgW - 165 ? 'end' : 'start'
    const ring = c.reason ? 5 : 1
    const lx = anchor === 'end' ? cx - r - ring - 5 : cx + r + ring + 5
    const ly = clamp(cy + 3.5, pT + 14, pT + plotH - 8)
    const short = c.company.length > 21 ? c.company.slice(0, 20).trimEnd() + '…' : c.company
    const estW = Math.max(54, short.length * 6.2)
    const box = anchor === 'end'
      ? { x1: lx - estW, y1: ly - 11, x2: lx, y2: ly + 3 }
      : { x1: lx, y1: ly - 11, x2: lx + estW, y2: ly + 3 }
    const showLbl = sel.has(c.id) || (shown(c) && !placedBoxes.some(b => overlaps(box, b)))
    if (showLbl) placedBoxes.push(box)
    return { ...n, anchor, lx, ly, short, showLbl }
  })

  const hovered = hover ? nodes.find(n => n.c.id === hover) : null
  const down = event => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || event.target.closest('.stoa-mapco, button')) return
    const b = wrapRef.current.getBoundingClientRect()
    const d = drag.current = { x: event.clientX - b.left, y: event.clientY - b.top, add: event.shiftKey, moved: false, rect: null }
    const move = ev => {
      const x = ev.clientX - b.left, y = ev.clientY - b.top
      if (Math.abs(x - d.x) + Math.abs(y - d.y) > 6) d.moved = true
      if (!d.moved) return
      d.rect = { l: Math.min(x, d.x), t: Math.min(y, d.y), w: Math.abs(x - d.x), h: Math.abs(y - d.y) }
      setLasso(d.rect)
    }
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
      drag.current = null; setLasso(null)
      if (!d.moved || !d.rect || !onLasso) return
      lassoed.current = true; setTimeout(() => { lassoed.current = false }, 0)
      const svgEl = wrapRef.current.querySelector('.sd-matrix-svg')
      const sRect = svgEl ? svgEl.getBoundingClientRect() : b
      const scaleX = svgW / Math.max(1, sRect.width), scaleY = svgH / Math.max(1, sRect.height)
      const rx1 = (d.rect.l - (sRect.left - b.left)) * scaleX, rx2 = (d.rect.l + d.rect.w - (sRect.left - b.left)) * scaleX
      const ry1 = (d.rect.t - (sRect.top - b.top)) * scaleY, ry2 = (d.rect.t + d.rect.h - (sRect.top - b.top)) * scaleY
      onLasso(nodes.filter(n => shown(n.c) && n.cx >= rx1 && n.cx <= rx2 && n.cy >= ry1 && n.cy <= ry2).map(n => n.c.id), d.add)
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  const tipStyle = n => {
    const b = wrapRef.current ? wrapRef.current.getBoundingClientRect() : { width: svgW, height: svgH }
    const px = (n.cx / svgW) * b.width, py = (n.cy / svgH) * b.height
    const rightSide = px > b.width * 0.62
    return {
      left: rightSide ? Math.max(8, px - 252) : Math.min(Math.max(8, b.width - 244), px + n.r + 16),
      top: Math.max(8, Math.min(Math.max(8, b.height - 140), py - 24))
    }
  }

  return h('div', {
    className: 'sd-canvas sd-matrix-wrap',
    'data-spot': hovered ? '1' : '0',
    ref: wrapRef,
    onPointerDown: down,
    onClick: event => { if (lassoed.current || event.target.closest('.stoa-mapco, button')) return; if (onClear) onClear() }
  },
  h('svg', { className: 'sd-matrix-svg', viewBox: '0 0 ' + svgW + ' ' + svgH, role: 'img', 'aria-label': say.recruiting ? '2D Fit versus Reason to move matrix' : '2D Fit versus Buying Signal matrix' },
    h('rect', { className: 'sd-matrix-face', x: pL, y: pT, width: plotW, height: plotH, rx: 6 }),
    h('rect', { className: 'sd-matrix-zone', x: midX.toFixed(1), y: pT, width: (pL + plotW - midX).toFixed(1), height: (midY - pT).toFixed(1) }),
    [25, 50].map(v => h('line', { key: 'vx' + v, className: 'sd-matrix-gridline', x1: sx(v).toFixed(1), y1: pT, x2: sx(v).toFixed(1), y2: pT + plotH })),
    [25, 75].map(v => h('line', { key: 'hy' + v, className: 'sd-matrix-gridline', x1: pL, y1: sy(v).toFixed(1), x2: pL + plotW, y2: sy(v).toFixed(1) })),
    h('line', { className: 'sd-matrix-mid', x1: midX.toFixed(1), y1: pT, x2: midX.toFixed(1), y2: pT + plotH }),
    h('line', { className: 'sd-matrix-mid', x1: pL, y1: midY.toFixed(1), x2: pL + plotW, y2: midY.toFixed(1) }),
    h('text', { className: 'sd-matrix-qlbl', 'data-call': '1', x: pL + plotW - 10, y: pT + 17, textAnchor: 'end' }, say.recruiting ? 'Approach first' : 'Call first'),
    h('text', { className: 'sd-matrix-qlbl', x: pL + 10, y: pT + 17, textAnchor: 'start' }, 'Opportunistic'),
    h('text', { className: 'sd-matrix-qlbl', x: pL + plotW - 10, y: pT + plotH - 10, textAnchor: 'end' }, 'Line up · Warm up'),
    h('text', { className: 'sd-matrix-qlbl', x: pL + 10, y: pT + plotH - 10, textAnchor: 'start' }, 'Watch'),
    h('text', { className: 'sd-matrix-axis', x: pL - 9, y: pT + 5, textAnchor: 'end' }, '100'),
    h('text', { className: 'sd-matrix-axis', x: pL - 9, y: (midY + 4).toFixed(1), textAnchor: 'end' }, '50'),
    h('text', { className: 'sd-matrix-axis', x: pL - 9, y: pT + plotH + 3, textAnchor: 'end' }, '0'),
    h('text', { className: 'sd-matrix-axis', x: 14, y: pT + plotH / 2, textAnchor: 'middle', transform: 'rotate(-90 14 ' + (pT + plotH / 2) + ')' }, say.recruiting ? 'Reason to move' : 'Buying signal'),
    h('text', { className: 'sd-matrix-axis', x: pL, y: svgH - 10, textAnchor: 'start' }, '0'),
    h('text', { className: 'sd-matrix-axis', x: midX.toFixed(1), y: svgH - 10, textAnchor: 'middle' }, 'Fit 75'),
    h('text', { className: 'sd-matrix-axis', x: pL + plotW, y: svgH - 10, textAnchor: 'end' }, 'Fit 100 →'),
    nodes.map(n => {
      const c = n.c, picked = sel.has(c.id), isHover = hovered && hovered.c.id === c.id
      const litState = !hovered ? '' : isHover ? 'hot' : 'off'
      return h('g', {
        key: c.id,
        className: 'stoa-mapco sd-dial-co',
        'data-state': c.status === 'tracked' ? 'in' : c.fresh ? 'fresh' : 'on',
        'data-sel': picked ? '1' : '0',
        'data-dim': shown(c) ? '0' : '1',
        'data-band': n.top ? '1' : '2',
        'data-tone': DIAL.toneOf(c.score),
        'data-hot': c.reason && c.days !== null && c.days <= 16 ? '1' : '0',
        'data-lit': litState,
        style: { transform: 'translate(' + n.cx.toFixed(1) + 'px,' + n.cy.toFixed(1) + 'px)' },
        tabIndex: 0, role: 'button', 'aria-pressed': picked,
        'aria-label': c.company + ', fit ' + c.score + (c.reason ? ', signal ' + c.timing : ', no signal') + (c.status === 'tracked' ? ', in pipeline' : ''),
        onClick: event => { event.stopPropagation(); onPick(c.id, event.shiftKey || event.metaKey || event.ctrlKey) },
        onKeyDown: event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onPick(c.id, event.shiftKey) } },
        onPointerEnter: event => { if (event.pointerType !== 'touch') setHover(c.id) },
        onPointerLeave: () => setHover(''),
        onFocus: () => setHover(c.id),
        onBlur: () => setHover('')
      },
      h('circle', { className: 'sd-dial-base', r: (n.r + (c.reason ? 6 : 2.4)).toFixed(1) }),
      c.reason ? h('circle', { className: 'sd-dial-sig', r: (n.r + 3.6).toFixed(1) }) : null,
      h('circle', { className: 'sd-dial-disc', r: n.r.toFixed(1) }),
      h('circle', { className: 'sd-dial-edge', r: n.r.toFixed(1) }),
      h('path', { className: 'stoa-mapbrk', d: DIAL.brackets(Math.round(n.r + (c.reason ? 8 : 5))) }))
    }),
    nodes.map(n => {
      const c = n.c, isHover = hovered && hovered.c.id === c.id, picked = sel.has(c.id)
      const show = (n.showLbl || picked || isHover) && shown(c)
      return h('text', {
        key: 'l' + c.id,
        className: 'sd-matrix-lbl',
        textAnchor: n.anchor,
        'data-on': show ? '1' : '0',
        'data-top': n.top ? '1' : '0',
        'data-sel': picked ? '1' : '0',
        'data-lit': !hovered ? '' : isHover ? 'hot' : 'off',
        style: { transform: 'translate(' + n.lx.toFixed(1) + 'px,' + n.ly.toFixed(1) + 'px)' }
      }, n.short)
    })),
  h('div', { className: 'stoa-mapover' },
    h('div', { className: 'stoa-maphint' }, 'Click to open · shift-click or drag to pick several'),
    hovered ? h('div', { className: 'stoa-maptip', style: tipStyle(hovered) },
      h('b', null, hovered.c.company),
      h(Fit, { value: squaresOf(hovered.c.score) }),
      h('span', { className: 'stoa-sub' }, '  fit ' + hovered.c.score + (hovered.c.size ? ' · ' + hovered.c.size : '') + (say.people && hovered.c.uses ? ' at ' + hovered.c.uses : '')),
      h('div', { className: 'sd-dial-tipband', 'data-band': hovered.top ? '1' : '2' }, hovered.c.segment, hovered.c.status === 'tracked' ? ' · in the pipeline' : ''),
      hovered.c.signal ? h('div', null, h('span', { className: 'stoa-chip', 'data-tone': 'warn', 'data-wrap': '1' }, hovered.c.signal), agoWords(hovered.c.days) ? h('span', { className: 'stoa-sub' }, '  ' + agoWords(hovered.c.days)) : null) : null,
      hovered.c.why ? h('div', { className: 'stoa-sub' }, hovered.c.why) : null) : null,
    lasso ? h('div', { className: 'stoa-maplasso', style: { left: lasso.l, top: lasso.t, width: lasso.w, height: lasso.h } }) : null))
}

function RankDelta({ delta }) {
  if (!delta) return null
  return h('span', {
    className: 'sd-rank-delta',
    'data-dir': delta > 0 ? 'up' : 'down',
    title: (delta > 0 ? 'Up ' + delta : 'Down ' + Math.abs(delta)) + ' vs default thesis'
  }, (delta > 0 ? '↑' : '↓') + Math.abs(delta))
}

/** Live Thesis Simulator bar above the map canvas: 1-click weight cycling or full weight tuning + add requirement. */
function MapThesisBar({ market, weights, setWeights, weighed, facet, setFacet, open, setOpen, wanted, setWanted, onRequire }) {
  const rates = market.rates || []
  if (!rates.length) return null
  const cycleOrder = [2, 3, 1, 0]
  const cycleWeight = label => {
    const cur = weights[label] === undefined ? 2 : weights[label]
    const next = cycleOrder[(cycleOrder.indexOf(cur) + 1) % cycleOrder.length]
    setWeights({ ...weights, [label]: next })
  }
  const toggleFacet = label => {
    const on = Boolean(facet) && facet.kind === 'req' && facet.value === label
    setFacet(on ? null : { kind: 'req', value: label, label: 'Shows: ' + label })
  }
  return h('div', { className: 'sd-thesis', 'data-weighed': weighed ? '1' : '0' },
    h('div', { className: 'sd-thesis-bar' },
      h('div', { className: 'sd-thesis-left' },
        h('span', { className: 'sd-thesis-lbl' }, 'Thesis'),
        rates.map(rate => {
          const w = weights[rate.label] === undefined ? 2 : weights[rate.label]
          return h('button', {
            key: rate.label, type: 'button', className: 'sd-thesis-pill', 'data-w': String(w),
            title: rate.label + ' — ' + WEIGHT_WORDS[w] + ' (click to cycle Off / Nice / Matters / Must)',
            onClick: () => cycleWeight(rate.label)
          },
          h('span', { className: 'sd-thesis-pname' }, rate.label),
          h('span', { className: 'sd-thesis-pw' }, WEIGHT_WORDS[w]))
        })),
      h('div', { className: 'sd-thesis-right' },
        weighed ? h('button', { type: 'button', className: 'sd-thesis-reset', onClick: () => setWeights({}) }, 'Reset') : null,
        h('button', { type: 'button', className: 'sd-thesis-tune', 'data-on': open ? '1' : '0', 'aria-expanded': open, onClick: () => setOpen(!open) },
          open ? 'Tune ▴' : 'Tune ▾'))),
    open ? h('div', { className: 'sd-thesis-drawer' },
      rates.map(rate => {
        const w = weights[rate.label] === undefined ? 2 : weights[rate.label]
        const active = Boolean(facet) && facet.kind === 'req' && facet.value === rate.label
        return h('div', { key: rate.label, className: 'sd-thesis-row' },
          h('button', { type: 'button', className: 'sd-thesis-rname', 'aria-pressed': active,
            title: active ? 'Show every target again' : 'Spotlight targets matching ' + rate.label,
            onClick: () => toggleFacet(rate.label) }, rate.label),
          h('span', { className: 'sd-thesis-rate', title: rate.of ? (rate.shown + ' of ' + rate.of + ' show it') : 'Not checked yet' },
            h('u', null, h('i', { style: { width: Math.max(2, rate.rate || 0) + '%' } })),
            h('span', null, rate.of ? rate.rate + '%' : '—')),
          h('span', { className: 'stoa-tabs', style: { margin: 0 }, role: 'group', 'aria-label': 'Weight for ' + rate.label },
            WEIGHT_WORDS.map((word, index) => h('button', {
              key: word, type: 'button', className: 'stoa-tab', style: { height: 22, padding: '0 7px', fontSize: 10 },
              'data-on': w === index ? '1' : '0', 'aria-pressed': w === index,
              onClick: () => setWeights({ ...weights, [rate.label]: index })
            }, word))))
      }),
      h('form', { className: 'sd-thesis-add', onSubmit: event => { event.preventDefault(); if (wanted.trim() && onRequire(wanted.trim())) setWanted('') } },
        h('input', { className: 'stoa-field', value: wanted, placeholder: 'Add a requirement in your words and have Stoa check the map…', 'aria-label': 'Add a requirement', onChange: event => setWanted(event.target.value) }),
        h(Btn, { type: 'submit', disabled: !wanted.trim() }, 'Ask Hermes'))) : null)
}

/** Cartographic Sector Landscape Lens: numbered sector plates on Dial's blueprint canvas with MapMark concentric discs. */
function MapLandscape({ market, list, lens, sel, shown, onPick, onGrow, rankDeltaMap, say }) {
  const emptyHeld = say.people ? 'Employer not recorded' : 'Greenfield / Unknown'
  const groups = []
  if (lens === 'held') {
    const byUse = new Map()
    for (const c of list) {
      const k = (c.uses || '').trim() || emptyHeld
      if (!byUse.has(k)) byUse.set(k, { name: k, about: '', items: [], greenfield: k === emptyHeld, other: false })
      byUse.get(k).items.push(c)
    }
    groups.push(...[...byUse.values()].sort((a, b) => (Number(a.greenfield) - Number(b.greenfield)) || (b.items.length - a.items.length) || a.name.localeCompare(b.name)))
  } else {
    const segDefs = (market.defined_segments && market.defined_segments.length)
      ? market.defined_segments
      : (market.segments || []).map(s => ({ name: s.name, description: s.description || '' }))
    const seen = new Set()
    for (const seg of segDefs) {
      const items = list.filter(c => c.segment === seg.name)
      seen.add(seg.name)
      groups.push({ name: seg.name, about: seg.description || '', items, greenfield: false, other: false })
    }
    for (const seg of (market.segments || [])) {
      if (seen.has(seg.name)) continue
      seen.add(seg.name)
      const items = list.filter(c => c.segment === seg.name)
      if (items.length) groups.push({ name: seg.name, about: seg.description || '', items, greenfield: false, other: false })
    }
    const strays = list.filter(c => !seen.has(c.segment))
    if (strays.length) groups.push({ name: 'Other', about: '', items: strays, greenfield: false, other: true })
  }
  const total = Math.max(1, list.length)
  return h('div', { className: 'sd-canvas sd-land-wrap' },
    groups.length ? h('div', { className: 'sd-land-grid' },
      groups.map((g, gIdx) => {
        const items = g.items.slice().sort((a, b) => (b.rank - a.rank) || (b.score - a.score))
        const avgFit = items.length ? Math.round(items.reduce((s, c) => s + (c.score || 0), 0) / items.length) : 0
        const callNow = items.filter(c => c.rank >= 75 && c.status !== 'tracked').length
        const sharePct = Math.round((100 * items.length) / total)
        return h('section', { key: g.name, className: 'sd-land-card', 'data-greenfield': g.greenfield ? '1' : '0', 'aria-label': g.name },
          h('div', { className: 'sd-land-head' },
            h('div', { style: { minWidth: 0 } },
              h('span', { className: 'sd-land-idx' }, String(gIdx + 1).padStart(2, '0')),
              h('span', { className: 'sd-land-title' }, g.name),
              h('span', { className: 'sd-land-count' }, items.length + (lens === 'held' ? ' · ' + sharePct + '%' : ''))),
            h('div', { className: 'sd-land-hright' },
              callNow > 0 ? h('span', { className: 'sd-land-now', title: say.now ? say.now(callNow) : callNow + ' ready now' }, callNow + ' now') : null,
              items.length ? h('span', { className: 'sd-land-avg' }, 'Fit ' + avgFit) : null,
              lens === 'seg' && !g.other && onGrow ? h('button', { type: 'button', className: 'sd-land-grow', title: 'Ask Hermes for more in ' + g.name, onClick: () => onGrow(g.name) }, '+ Grow') : null)),
          g.about ? h('p', { className: 'sd-land-desc', title: g.about }, g.about) : null,
          h('div', { className: 'sd-land-bar', 'data-tone': items.length ? DIAL.toneOf(avgFit) : 'weak', 'aria-hidden': true }, h('i', { style: { width: Math.max(items.length ? 8 : 0, avgFit) + '%' } })),
          items.length ? h('div', { className: 'sd-land-list' },
            items.map(c => {
              const context = [
                lens === 'held' ? c.segment : (c.uses || (c.buyer && c.buyer.name) || c.size || ''),
                c.signal ? c.signal : ''
              ].filter(Boolean).join(' · ')
              const isIn = c.status === 'tracked'
              return h('button', {
                key: c.id, type: 'button', className: 'sd-land-tile',
                'data-sel': sel.has(c.id) ? '1' : '0',
                'data-dim': shown(c) ? '0' : '1',
                'data-in': isIn ? '1' : '0',
                'data-hot': c.reason ? '1' : '0',
                'aria-pressed': sel.has(c.id),
                onClick: event => onPick(c.id, event.shiftKey || event.metaKey || event.ctrlKey)
              },
              h(MapMark, { c, sel: sel.has(c.id), size: 22 }),
              h('div', { className: 'sd-land-main' },
                h('div', { className: 'sd-land-name' },
                  h('span', null, c.company),
                  h(RankDelta, { delta: rankDeltaMap ? (rankDeltaMap.get(c.id) || 0) : 0 })),
                context ? h('div', { className: 'sd-land-sub', title: context }, context) : null),
              h('div', { className: 'sd-land-score' },
                h('b', null, String(c.score)),
                h(Fit, { value: squaresOf(c.score) })))
            })) : h('p', { className: 'stoa-sub', style: { margin: '4px 0 0' } }, 'None mapped in this territory yet.'))
      })) : h('p', { className: 'stoa-sub', style: { margin: 0 } }, 'No territories on this map yet.'))
}

/** Precision Proof Mark Glyph matching Dial SVG colors & semantics inside MapProof cells. */
function ProofGlyph({ state, quote }) {
  const stroke = state === 'yes' ? 'var(--dial-good)' : state === 'miss' ? 'var(--ui-red)' : 'color-mix(in oklab, var(--dial-ink) 26%, transparent)'
  const fill = state === 'yes' ? 'color-mix(in oklab, var(--dial-good) 20%, var(--dial-face))' : state === 'miss' ? 'color-mix(in srgb, var(--ui-red) 10%, var(--dial-face))' : 'var(--dial-face)'
  return h('svg', { width: 20, height: 20, viewBox: '0 0 20 20', 'aria-hidden': true },
    h('circle', { cx: 10, cy: 10, r: 7.4, fill, stroke, strokeWidth: state === 'yes' ? 1.8 : 1.35, strokeDasharray: state === 'unk' ? '2.5 2.2' : undefined }),
    state === 'yes' ? h('path', { d: 'M6.8 10.2l2.1 2.2 4.3-4.6', fill: 'none', stroke: 'var(--dial-good)', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }) : null,
    state === 'no' ? h('path', { d: 'M7 10h6', fill: 'none', stroke: 'var(--ui-text-tertiary)', strokeWidth: 1.4, strokeLinecap: 'round' }) : null,
    state === 'miss' ? h('path', { d: 'M7.5 7.5l5 5M12.5 7.5l-5 5', fill: 'none', stroke: 'var(--ui-red)', strokeWidth: 1.4, strokeLinecap: 'round' }) : null,
    state === 'unk' ? h('circle', { cx: 10, cy: 10, r: 1.3, fill: 'var(--ui-text-quaternary)' }) : null,
    state === 'yes' && quote ? h('circle', { cx: 16.2, cy: 3.8, r: 2.1, fill: 'var(--dial-amber)', stroke: 'var(--dial-face)', strokeWidth: 1 }) : null)
}

/** Architectural Proof Grid Lens: Targets x Requirements blueprint matrix with verbatim source popovers and Edit proof mode. */
function MapProof({ market, list, weights, sel, shown, facet, setFacet, onPick, onToggleCell, busyCell, editMode, setEditMode, rankDeltaMap, say }) {
  const [groupSeg, setGroupSeg] = useState(false)
  const [pop, setPop] = useState(null)
  const wrapRef = useRef(null)
  const reqs = market.rates || []
  const sorted = list.slice().sort((a, b) => (b.rank - a.rank) || (b.score - a.score))
  const groups = groupSeg
    ? (market.segments || []).map(s => ({ name: s.name, rows: sorted.filter(c => c.segment === s.name) })).filter(g => g.rows.length)
      .concat((() => {
        const known = new Set((market.segments || []).map(s => s.name))
        const restRows = sorted.filter(c => !known.has(c.segment))
        return restRows.length ? [{ name: 'Other', rows: restRows }] : []
      })())
    : [{ name: '', rows: sorted }]

  const showPop = (c, req, entry, weight, event) => {
    const wrap = wrapRef.current
    if (!wrap) return
    const wRect = wrap.getBoundingClientRect()
    const tRect = event.currentTarget.getBoundingClientRect()
    const cx = tRect.left - wRect.left + tRect.width / 2
    const top = Math.min(wRect.height - 135, Math.max(8, tRect.bottom - wRect.top + 8))
    const alignRight = cx > wRect.width * 0.62
    const posStyle = alignRight
      ? { right: Math.max(10, wRect.width - (tRect.right - wRect.left) - 4), top }
      : { left: Math.max(10, Math.min(wRect.width - 320, cx - 130)), top }
    setPop({ c, req, entry, weight, posStyle })
  }

  let rankIdx = 0
  const toggleCol = label => {
    const on = Boolean(facet) && facet.kind === 'req' && facet.value === label
    setFacet(on ? null : { kind: 'req', value: label, label: 'Shows: ' + label })
  }

  return h('div', { className: 'sd-canvas sd-proof-wrap', ref: wrapRef },
    h('div', { className: 'sd-proof-bar' },
      h('span', { className: 'sd-proof-meta' },
        reqs.length
          ? (editMode
            ? 'Edit proof · click any circle to verify or unverify and live-rescore'
            : list.length + ' ' + (list.length === 1 ? say.thing : say.things) + ' × ' + reqs.length + ' requirements')
          : 'No requirements recorded on this map yet'),
      h('div', { className: 'sd-proof-controls' },
        reqs.length && onToggleCell ? h('div', { className: 'stoa-tabs', style: { margin: 0 }, role: 'group', 'aria-label': 'Proof matrix interaction mode' },
          [[false, 'Inspect'], [true, 'Edit proof']].map(([flag, lbl]) => h('button', {
            key: lbl, type: 'button', className: 'stoa-tab', style: { height: 24, padding: '0 9px', fontSize: 11 },
            'data-on': editMode === flag ? '1' : '0', 'aria-pressed': editMode === flag, onClick: () => setEditMode(flag)
          }, lbl))) : null,
        h('div', { className: 'stoa-tabs', style: { margin: 0 }, role: 'group', 'aria-label': 'Proof table order' },
          [[false, 'Ranked'], [true, 'By segment']].map(([flag, lbl]) => h('button', {
            key: lbl, type: 'button', className: 'stoa-tab', style: { height: 24, padding: '0 9px', fontSize: 11 },
            'data-on': groupSeg === flag ? '1' : '0', 'aria-pressed': groupSeg === flag, onClick: () => setGroupSeg(flag)
          }, lbl))))),

    h('div', { className: 'sd-proof-scroll' },
      h('table', { className: 'sd-proof-table' },
        h('thead', null,
          h('tr', null,
            h('th', { className: 'sd-proof-sticky' }, say.thingCap || 'Company'),
            h('th', { style: { width: 58 } }, 'Fit'),
            reqs.map(req => {
              const spot = Boolean(facet) && facet.kind === 'req' && facet.value === req.label
              const w = weights[req.label] === undefined ? 2 : weights[req.label]
              return h('th', { key: req.label },
                h('button', { type: 'button', className: 'sd-proof-thbtn', 'data-on': spot ? '1' : '0', title: req.label + ' — click to spotlight',
                  onClick: () => toggleCol(req.label) },
                h('span', { className: 'sd-proof-thlbl' }, req.label),
                h('span', { className: 'sd-proof-thstat' },
                  h('u', null, h('i', { style: { width: Math.max(2, req.rate || 0) + '%' } })),
                  h('span', null, req.of ? req.rate + '%' : '—'),
                  w !== 2 ? h('span', { className: 'sd-proof-thw', 'data-w': String(w) }, WEIGHT_WORDS[w]) : null)))
            }),
            h('th', null, say.recruiting ? 'Reason to move' : 'Why now'),
            h('th', null, say.people ? 'Works at' : 'Uses today'))),
        h('tbody', null,
          groups.map(grp => [
            grp.name ? h('tr', { key: 'g-' + grp.name, className: 'sd-proof-group' },
              h('td', { colSpan: 4 + reqs.length }, grp.name + ' · ' + grp.rows.length)) : null,
            grp.rows.map(c => {
              rankIdx += 1
              const reqMap = new Map((c.requirements || []).map(item => [item.label, item]))
              return h('tr', {
                key: c.id,
                'data-sel': sel.has(c.id) ? '1' : '0',
                'data-dim': shown(c) ? '0' : '1',
                onClick: event => { if (!event.target.closest('button')) onPick(c.id, event.shiftKey || event.metaKey || event.ctrlKey) }
              },
              h('td', { className: 'sd-proof-sticky' },
                h('div', { className: 'sd-proof-co' },
                  h('span', { className: 'sd-proof-rank' }, String(rankIdx).padStart(2, '0')),
                  h(MapMark, { c, sel: sel.has(c.id), size: 18 }),
                  h('span', { className: 'sd-proof-coname', title: c.company }, c.company),
                  h(RankDelta, { delta: rankDeltaMap ? (rankDeltaMap.get(c.id) || 0) : 0 })),
                c.segment && !groupSeg ? h('div', { className: 'sd-proof-cosub' }, c.segment) : null),
              h('td', { className: 'stoa-num' }, String(c.score)),
              reqs.map(req => {
                const entry = reqMap.get(req.label)
                const verified = Boolean(entry && entry.shown)
                const checked = Boolean(entry)
                const w = weights[req.label] === undefined ? 2 : weights[req.label]
                const missedMust = !verified && w === 3
                const spot = Boolean(facet) && facet.kind === 'req' && facet.value === req.label
                const state = verified ? 'yes' : checked ? (missedMust ? 'miss' : 'no') : 'unk'
                const cellKey = c.id + ':' + req.label
                return h('td', { key: req.label, className: 'sd-proof-td', 'data-spot': spot ? '1' : '0' },
                  h('button', {
                    type: 'button', className: 'sd-proof-mark', 'data-state': state,
                    'data-edit': editMode ? '1' : '0',
                    disabled: busyCell === cellKey,
                    'aria-label': c.company + ' — ' + req.label + ': ' + (verified ? 'Verified' : checked ? 'Not shown' : 'Not checked') + (editMode ? ' (click to toggle)' : ''),
                    onClick: event => {
                      event.stopPropagation()
                      if (editMode && onToggleCell) { setPop(null); onToggleCell(c, req.label, !verified, entry && entry.evidence) }
                      else onPick(c.id, event.shiftKey || event.metaKey || event.ctrlKey)
                    },
                    onMouseEnter: event => showPop(c, req, entry, w, event),
                    onFocus: event => showPop(c, req, entry, w, event),
                    onMouseLeave: () => setPop(null),
                    onBlur: () => setPop(null)
                  }, h(ProofGlyph, { state, quote: Boolean(entry && entry.evidence) })))
              }),
              h('td', null, c.signal ? h('span', { className: 'sd-proof-sig', title: c.signal }, h('i', { className: 'sd-proof-sigdot', 'aria-hidden': true }), c.signal) : h('span', { className: 'stoa-sub' }, '—')),
              h('td', null, c.uses ? h('span', { className: 'stoa-sub', style: { color: 'var(--ui-text-secondary)' } }, c.uses) : h('span', { className: 'stoa-sub' }, '—')))
            })
          ])))),

    pop ? h('div', { className: 'sd-proof-pop', role: 'status', style: pop.posStyle },
      h('div', { className: 'sd-proof-pophead' },
        h('b', null, pop.c.company),
        h(Chip, { tone: pop.entry && pop.entry.shown ? 'good' : (pop.weight === 3 && (!pop.entry || !pop.entry.shown) ? 'bad' : '') },
          pop.entry && pop.entry.shown ? 'Verified' : pop.entry ? 'Not shown' : 'Not checked')),
      h('div', { className: 'sd-proof-popreq' }, pop.req.label),
      h('div', { className: 'sd-proof-popquote' },
        pop.entry && pop.entry.evidence
          ? pop.entry.evidence
          : pop.entry && pop.entry.shown
            ? 'Verified against the brief; source recorded on this map.'
            : (editMode ? 'Click this circle to mark verified & rescore.' : 'No evidence found — open dossier or switch to Edit proof.')),
      pop.c.source ? h('div', { className: 'sd-proof-popsrc' }, 'Source: ' + bareLink(pop.c.source)) : null) : null)
}

/** Guided 5-chapter interactive walkthrough over the Market Map lenses, synced with keyboard arrows & dossiers. */
function MapBriefingBar({ step, setStep, chapters, onExit }) {
  const cur = chapters[step] || chapters[0]
  return h('section', { className: 'sd-brief', 'aria-label': 'Guided map briefing' },
    h('div', { className: 'sd-brief-top' },
      h('div', { className: 'sd-brief-steps', role: 'tablist', 'aria-label': 'Briefing chapters' },
        chapters.map((ch, idx) => h('button', {
          key: ch.key, type: 'button', role: 'tab', className: 'sd-brief-step',
          'data-on': idx === step ? '1' : '0', 'aria-selected': idx === step,
          onClick: () => setStep(idx)
        }, h('i', null, '0' + (idx + 1)), ch.tab))),
      h('div', { className: 'sd-brief-nav' },
        h('button', { type: 'button', className: 'stoa-btn', disabled: step <= 0, onClick: () => setStep(step - 1) }, '‹ Prev'),
        h('button', { type: 'button', className: 'stoa-btn', 'data-kind': step < chapters.length - 1 ? 'primary' : undefined,
          onClick: () => (step < chapters.length - 1 ? setStep(step + 1) : onExit()) },
        step < chapters.length - 1 ? 'Next ›' : 'Finish'),
        h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'quiet', onClick: onExit }, 'Exit briefing'))),
    h('div', { className: 'sd-brief-body' },
      h('div', { className: 'sd-brief-say' },
        h('div', { className: 'sd-brief-title' }, h('b', null, cur.title), h('span', null, cur.summary)),
        cur.pills && cur.pills.length ? h('div', { className: 'sd-brief-pills' },
          cur.pills.map(p => h('button', {
            key: p.key, type: 'button', className: 'sd-brief-pill',
            'data-on': p.on ? '1' : '0', 'aria-pressed': Boolean(p.on),
            onClick: p.onClick
          }, p.label, p.meta ? h('em', null, p.meta) : null))) : null),
      h('span', { className: 'sd-brief-kbd' }, step === 4 ? '← → chapters · 1–5 calls · Esc exit' : '← → step chapters · Esc exit')))
}

/** The market map on the page: the picture, what is picked beside it, the brief you can weigh, and every company in a table. */
function MarketMap({ market, markets, onMarket, shape, openRecord }) {
  const pipe = useContext(InPipe)
  const kept = key => { try { return storage ? storage.get(key + ':' + market.id, null) : null } catch { return null } }
  const keep = (key, value) => { try { if (storage) storage.set(key + ':' + market.id, value) } catch { /* no storage: it lasts as long as the page */ } }
  const [lens, setLens] = useState('seg')
  const [pictureMode, setPictureMode] = useState(() => kept('mapview') || 'dial')
  const setViewMode = m => { setPictureMode(m); keep('mapview', m) }
  const [mode, setMode] = useState('')      // a form open under the map's name: new | rename | delete | facts | import
  const [draft, setDraft] = useState('')
  const [editingTarget, setEditingTarget] = useState('')
  const [addingTarget, setAddingTarget] = useState(false)
  const [proofEdit, setProofEdit] = useState(false)
  const [busyCell, setBusyCell] = useState('')
  const [briefStep, setBriefStep] = useState(null)
  const [briefCallIdx, setBriefCallIdx] = useState(0)
  const preBriefRef = useRef(null)
  const rail = useRef(null)
  const who = shape === 'roles' ? { one: 'person', many: 'people', Cap: 'Person', find: ['Find a person', 'Find people'], ask: 'Ask Hermes who to approach', likely: 'the best person to approach' }
    : { one: 'buyer', many: 'buyers', Cap: 'Buyer', find: ['Find a buyer', 'Find buyers'], ask: 'Ask Hermes who the buyer is', likely: 'the most likely buyer' }
  const [picked, setPicked] = useState([])
  const [quick, setQuick] = useState('all')
  const [find, setFind] = useState('')
  const [facet, setFacet] = useState(null)
  const [sort, setSort] = useState({ key: 'rank', dir: -1 })
  const [busy, setBusy] = useState('')
  const [saving, setSaving] = useState('')
  const [wanted, setWanted] = useState('')
  const [gone, setGone] = useState(false)
  const [thesisOpen, setThesisOpen] = useState(false)
  const [weights, setWeightsNow] = useState(() => kept('mapweights') || {})
  const [sizeBy, setSizeNow] = useState(() => kept('mapsize') || (shape === 'roles' ? 'named' : 'people'))
  const [seenAt, setSeenAt] = useState(() => Number(kept('mapseen')) || Date.now())
  useEffect(() => { const id = market.id; setSeenAt(Number(kept('mapseen')) || Date.now()); return () => { try { if (storage) storage.set('mapseen:' + id, Date.now()) } catch { /* no storage */ } } }, [market.id])
  const list = useMemo(() => mapCompanies(market, weights, seenAt), [market, weights, seenAt])
  const [stratOpen, setStratOpen] = useState(() => !((market.segments || []).some(s => (s.companies || []).length)) || Boolean(kept('mapstrat')))
  const toggleStrat = () => { const next = !stratOpen; setStratOpen(next); keep('mapstrat', next ? 1 : 0) }
  useEffect(() => {
    setWeightsNow(kept('mapweights') || {})
    setSizeNow(kept('mapsize') || (shape === 'roles' ? 'named' : 'people'))
    setPictureMode(kept('mapview') || 'dial')
    setStratOpen(!((market.segments || []).some(s => (s.companies || []).length)) || Boolean(kept('mapstrat')))
    setPicked([]); setFacet(null); setFind(''); setQuick('all'); setMode(''); setThesisOpen(false); setEditingTarget(''); setAddingTarget(false); setProofEdit(false); setBriefStep(null); preBriefRef.current = null
  }, [market.id])
  const setWeights = next => { setWeightsNow(next); keep('mapweights', next) }
  const setSize = next => { setSizeNow(next); keep('mapsize', next) }
  // When this map was last looked at, from the visit before this one. Companies that arrived after it are marked new for the whole of this visit.
  const mapSay = mapWords(shape, market)
  const byId = useMemo(() => new Map(list.map(c => [c.id, c])), [list])
  const sel = useMemo(() => new Set(picked.filter(id => byId.has(id))), [picked, byId])
  // Someone the search box found on this map: picked out, with nothing left narrowing the map that would hide them.
  const asked = useValue($mapPick)
  useEffect(() => {
    if (!asked) return
    if (Date.now() - asked.at > 15000) { $mapPick.set(null); return }       // the map it named never came up
    if (asked.market !== market.id || !byId.has(asked.id)) return
    setQuick('all'); setFind(''); setFacet(null); setPicked([asked.id])
    $mapPick.set(null)
    // The picture, and the panel beside it that says who was picked, are below the map's reading: bring them up.
    // (Not cancelled when this runs again: clearing the ask, just above, is what runs it again.)
    setTimeout(() => { const body = rail.current && rail.current.closest('.stoa-mapbody'); if (body) body.scrollIntoView({ block: 'start', behavior: 'smooth' }) }, 120)
  }, [asked, market.id, byId])
  const chosen = [...sel].map(id => byId.get(id))
  useEffect(() => {
    if (chosen.length !== 1 || chosen[0].id !== editingTarget) setEditingTarget('')
  }, [chosen.length === 1 ? chosen[0].id : ''])
  const weighed = Object.values(weights).some(weight => weight !== 2)
  const rankDeltaMap = useMemo(() => {
    if (!weighed) return new Map()
    const base = mapCompanies(market, {}, seenAt).slice().sort((a, b) => b.rank - a.rank)
    const basePos = new Map(base.map((c, i) => [c.id, i + 1]))
    const cur = list.slice().sort((a, b) => b.rank - a.rank)
    const deltas = new Map()
    cur.forEach((c, i) => {
      const prev = basePos.get(c.id) || (i + 1)
      deltas.set(c.id, prev - (i + 1))
    })
    return deltas
  }, [market, list, weighed, seenAt])
  const words = find.trim().toLowerCase()
  const shown = c => {
    if (words && !(c.company + ' ' + (c.location || '') + ' ' + c.segment + ' ' + c.uses).toLowerCase().includes(words)) return false
    if (quick === 'open' && c.status === 'tracked') return false
    if (quick === 'reason' && !c.reason) return false
    if (quick === 'nobuyer' && c.buyer) return false
    if (quick === 'fresh' && !c.fresh) return false
    if (facet) {
      if (facet.kind === 'uses' && c.uses.toLowerCase() !== facet.value.toLowerCase()) return false
      if (facet.kind === 'size' && c.band !== facet.value) return false
      if (facet.kind === 'req' && !(c.requirements || []).some(req => req.label === facet.value && req.shown)) return false
    }
    return true
  }
  const pick = (id, many) => { setAddingTarget(false); setPicked(now => (many ? (now.includes(id) ? now.filter(x => x !== id) : now.concat(id)) : now.length === 1 && now[0] === id ? [] : [id])) }
  const send = (verb, companies, extra, said) => {
    if (!companies.length || busy) return Promise.resolve(null)
    setBusy(verb)
    return rest('/targets', { method: 'POST', body: { verb, ids: companies.map(c => c.id), ...(extra || {}) }, ...inPipe(pipe) })
      .then(result => { refresh(); const line = said(result); if (line) host.notify({ kind: result.ok === false ? 'info' : 'success', message: line }); return result })
      .catch(error => { host.notifyError(error, 'Stoa could not do that'); return null })
      .then(result => { setBusy(''); return result })
  }
  const ask = line => toChat(line, null)                 // the desk's conversation: writing, such as a first note
  const research = line => toChat(line, null, 'maps')   // the map's own: finding, checking and filling in companies
  const here = ' my market map “' + market.name + '”'
  // How many more companies to ask Hermes for: five, or what the limits a person set on this map leave room for. At a
  // limit it says so and asks for nothing, so no research is paid for that the map would then refuse.
  const roomFor = () => {
    const room = market.room
    if (room && (room.stop || room.companies === 0)) {
      host.notify({ kind: 'info', message: room.stop ? 'This map has used the budget set for Hermes\'s work this month. Raise it under Map facts to carry on.' : 'This map is at its limit of ' + plural(room.limit, mapSay.thing, mapSay.things) + '. Raise it under Map facts, or dismiss a ' + mapSay.thing + ' to make room.' })
      return ''
    }
    return ['one', 'two', 'three', 'four', 'five'][Math.min(5, room && room.companies !== null ? room.companies : 5) - 1]
  }
  const act = {
    add: companies => send('track', companies.filter(c => c.status !== 'tracked'), null, result => {
      const added = result.added || [], filled = added.filter(a => a.existing).length, opened = added.length - filled
      if (!added.length) return 'Nothing was added: ' + ((result.skipped || [])[0] || 'they are already in the pipeline.')
      return [opened ? plural(opened, 'record', 'records') + ' opened in the pipeline, each with its evidence.' : '',
        filled ? plural(filled, mapSay.thing, mapSay.things) + ' already had a record, so the map filled ' + (filled === 1 ? 'it' : 'them') + ' in instead.' : ''].filter(Boolean).join(' ')
    }),
    dismiss: companies => send('dismiss', companies.filter(c => c.status !== 'tracked'), null, result => { setPicked([]); return (result.dismissed || []).length ? plural(result.dismissed.length, mapSay.thing, mapSay.things) + ' taken off the map. “Dismissed” above the map puts one back.' : 'Records already in the pipeline stay on the map.' }),
    // One person at each company, with a title like the buyers already named on this map: one lookup apiece, never more.
    // With a key but no buyer named yet there is no title to look for, so Hermes works out who the buyer is instead.
    buyers: companies => {
      const need = companies.filter(c => !c.buyer)
      if (!need.length) return null
      if (!(market.buyer_titles || []).length || !market.lookups) {
        return research('Work out who ' + who.likely + ' is at each of these companies on' + here + ': ' + need.map(c => c.company).join(', ') + '. Name one person at each, with their title and why them, and save each on the map. '
          + (market.lookups ? 'People Data Labs is set up: use it with the job titles that fit what we sell, and ask for one person per company.' : 'Use your web search; no paid lookup is set up.'))
      }
      return send('buyers', need, null, result => [(result.found || []).length ? 'Named a buyer at ' + plural(result.found.length, 'company', 'companies') + '.' : '',
        (result.none || []).length ? 'Nobody with a title like that at ' + result.none.join(', ') + '.' : '', result.problem || ''].filter(Boolean).join(' ') || 'Every company picked already has a buyer.')
    },
    move: (company, segment) => send('move', [company], { segment }, result => (result.ok ? result.company + ' now sits in ' + result.segment + '.' : result.error)),
    draft: companies => ask(mapSay.draftAsk ? mapSay.draftAsk(here, companies.map(c => c.company)) : companies.length === 1
      ? 'Draft a first outreach note to ' + (companies[0].buyer ? companies[0].buyer.name + ' at ' : who.likely + ' at ') + companies[0].company + ', leading with the evidence on' + here + '. Show me the draft. Do not send anything.'
      : 'Draft a first outreach note for each of these companies from' + here + ', each leading with its own evidence: ' + companies.map(c => c.company).join(', ') + '. Show me the drafts. Do not send anything.'),
    more: companies => roomFor() && research(mapSay.moreAsk ? mapSay.moreAsk(here, roomFor(), namesOf(companies)) : 'Find up to ' + roomFor() + ' more ' + (roomFor() === 'one' ? 'company' : 'companies') + ' like ' + namesOf(companies) + ' for' + here + '. Keep to the map\'s requirements and check each one against them with the evidence. ' + RECORD + ' Add them to the map, then tell me who you added and why.'),
    grow: segment => roomFor() && research(mapSay.growAsk ? mapSay.growAsk(here, roomFor(), segment) : 'Find up to ' + roomFor() + ' more ' + (roomFor() === 'one' ? 'company' : 'companies') + ' for the “' + segment + '” segment of' + here + '. Keep to the map\'s requirements and check each one against them with the evidence. ' + RECORD + ' Add them to the map, then tell me who you added and why.'),
    fill: gaps => research('On' + here + ', fill in what is missing. For each company that lacks it: ' + gaps.map(gap => gap.ask).join('; ') + '. Keep what is already there, give a source for anything you add, leave out what no source says, and tell me what you could not find.'),
    suggest: () => research(mapSay.suggestAsk ? mapSay.suggestAsk(here) : 'Suggest two neighbouring segments for' + here + ': who they are, and why they would be worth mapping. Do not add anything yet; I will say which.'),
    require: text => research(mapSay.requireAsk ? mapSay.requireAsk(here, text) : 'Add this requirement to' + here + ' and check every company on it against it, with the evidence: ' + text),
    verifyCell: (c, reqLabel) => research('Check whether ' + c.company + ' meets this requirement for' + here + ': “' + reqLabel + '”. Record any verbatim evidence and its source on the map.'),
    toggleCell: (c, reqLabel, nextShown, evidence) => {
      const key = c.id + ':' + reqLabel
      setBusyCell(key)
      return rest('/target/' + encodeURIComponent(c.id) + '/edit', { method: 'POST', body: { requirements: { [reqLabel]: nextShown ? (evidence || true) : false } }, ...inPipe(pipe) })
        .then(res => { if (res && res.ok === false) throw new Error(res.error || 'Not updated'); refresh() })
        .catch(error => host.notifyError(error, 'Not saved'))
        .then(() => setBusyCell(''))
    },
    resetFit: c => rest('/target/' + encodeURIComponent(c.id) + '/edit', { method: 'POST', body: { fit_mode: 'auto' }, ...inPipe(pipe) })
      .then(() => { refresh(); host.notify({ kind: 'success', message: 'Fit reset to automatic scoring for ' + c.company + '.' }) })
      .catch(error => host.notifyError(error, 'Not reset'))
  }
  const save = share => { setSaving(share ? 'share' : 'own'); savePage(market, share, pipe).then(() => setSaving('')) }
  const exportCsv = share => { setSaving(share ? 'csv-share' : 'csv'); saveCsv(market, share, pipe).then(() => setSaving('')) }
  const openAddDrawer = () => {
    setPicked([])
    setEditingTarget('')
    setAddingTarget(true)
    requestAnimationFrame(() => { const panel = rail.current; if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) })
  }
  const facetBtn = (kind, value, label, big, pct, text, small) => {
    const on = Boolean(facet) && facet.kind === kind && facet.value === value
    return h('button', { type: 'button', key: kind + value, className: 'stoa-mapfacet', 'aria-pressed': on, title: on ? 'Show every company again' : 'Light up these companies on the map',
      onClick: () => setFacet(on ? null : { kind, value, label }) },
    h('b', null, big), h('span', null, text, h('u', { className: 'stoa-mapmeter' }, h('i', { style: { width: Math.max(2, pct) + '%' } }))), h('small', null, small))
  }
  const count = key => list.filter(c => (key === 'open' ? c.status !== 'tracked' : key === 'reason' ? c.reason : key === 'nobuyer' ? !c.buyer : key === 'fresh' ? c.fresh : true)).length
  const showing = list.filter(shown)
  const filtered = quick !== 'all' || facet || words
  const calls = list.filter(c => c.status !== 'tracked').sort((a, b) => b.rank - a.rank).slice(0, 5)

  const briefChapters = useMemo(() => {
    const segs = (market.segments || []).slice().sort((a, b) => b.count - a.count)
    const topSeg = segs[0]
    const emptyUses = list.filter(c => !c.uses).length
    const holds = (market.holds || []).slice(0, 4)
    const rates = market.rates || []
    const rarest = rates.filter(r => r.of > 0).slice().sort((a, b) => a.rate - b.rate)[0] || null
    const callNow = list.filter(c => c.score >= 75 && c.reason && c.status !== 'tracked').length
    const warmUp = list.filter(c => c.score >= 75 && !c.reason && c.status !== 'tracked').length
    const safeCallIdx = Math.max(0, Math.min(calls.length - 1, briefCallIdx))
    const activeCall = calls[safeCallIdx] || null
    return [
      {
        key: 'territory', tab: 'Territory', title: mapSay.play,
        summary: plural(list.length, mapSay.thing, mapSay.things) + ' across ' + plural(segs.length, shape === 'roles' ? 'pool' : 'segment', shape === 'roles' ? 'pools' : 'segments')
          + (topSeg ? ' · Largest: ' + topSeg.name + ' (' + topSeg.count + ', fit ' + Math.round((topSeg.avg_fit || 0) * 20) + ')' : ''),
        pills: segs.slice(0, 5).map(s => {
          const topCo = list.filter(c => c.segment === s.name).sort((a, b) => b.rank - a.rank)[0]
          return { key: s.name, label: s.name, meta: String(s.count), on: Boolean(topCo && picked.length === 1 && picked[0] === topCo.id),
            onClick: () => { if (topCo) setPicked([topCo.id]) } }
        })
      },
      {
        key: 'turf', tab: 'Turf', title: mapSay.uses,
        summary: holds.length
          ? holds[0].name + ' holds ' + holds[0].share + '% of named turf · ' + emptyUses + ' greenfield / unrecorded'
          : plural(emptyUses, mapSay.thing, mapSay.things) + ' with no incumbent tool recorded yet',
        pills: holds.length ? [{ key: 'all', label: 'All turf', meta: String(list.length), on: !facet, onClick: () => setFacet(null) }]
          .concat(holds.map(hd => ({ key: hd.name, label: hd.name, meta: hd.share + '%',
            on: Boolean(facet) && facet.kind === 'uses' && facet.value === hd.name,
            onClick: () => setFacet(facet && facet.kind === 'uses' && facet.value === hd.name ? null : { kind: 'uses', value: hd.name, label: (mapSay.people ? 'Works at: ' : 'Uses: ') + hd.name }) }))) : []
      },
      {
        key: 'proof', tab: 'Proof', title: mapSay.needs,
        summary: rarest
          ? 'Scarcest signal: “' + rarest.label + '” (' + rarest.rate + '% · ' + rarest.shown + ' of ' + rarest.of + ' verified)'
          : 'No requirements verified against the map yet',
        pills: rates.map(r => ({ key: r.label, label: r.label, meta: r.of ? r.rate + '%' : '—',
          on: Boolean(facet) && facet.kind === 'req' && facet.value === r.label,
          onClick: () => setFacet(facet && facet.kind === 'req' && facet.value === r.label ? null : { kind: 'req', value: r.label, label: 'Shows: ' + r.label }) }))
      },
      {
        key: 'timing', tab: 'Timing', title: mapSay.recruiting ? 'Fit × Reason to move' : 'Fit × Buying Signal',
        summary: callNow + (mapSay.recruiting ? ' approach now' : ' call first') + ' (high fit + fresh timing) · ' + warmUp + ' high-fit waiting on a trigger',
        pills: [
          { key: 'reason', label: mapSay.recruiting ? 'With reason to move' : 'With signal', meta: String(list.filter(c => c.reason).length), on: quick === 'reason', onClick: () => setQuick('reason') },
          { key: 'all', label: 'All mapped', meta: String(list.length), on: quick === 'all', onClick: () => setQuick('all') }
        ]
      },
      {
        key: 'calls', tab: 'First calls', title: gtmWords(shape, market).first,
        summary: activeCall
          ? ('#' + (safeCallIdx + 1) + ' ' + activeCall.company + ' (' + activeCall.segment + ' · Fit ' + activeCall.score + (activeCall.signal ? ' · ' + activeCall.signal : '') + ')')
          : 'No open targets remaining outside the pipeline',
        pills: calls.map((c, idx) => ({
          key: c.id, label: '0' + (idx + 1) + ' ' + c.company, meta: String(c.score),
          on: picked.length === 1 && picked[0] === c.id,
          onClick: () => { setBriefCallIdx(idx); setPicked([c.id]) }
        }))
      }
    ]
  }, [market, list, calls, shape, mapSay, facet, quick, picked, briefCallIdx])

  const applyChapter = (stepIdx, callIdx = 0) => {
    setBriefStep(stepIdx)
    setBriefCallIdx(callIdx)
    if (stepIdx === 0) {
      setPictureMode('landscape'); setLens('seg'); setQuick('all'); setFacet(null); setPicked([])
    } else if (stepIdx === 1) {
      setPictureMode('landscape'); setLens('held'); setQuick('all'); setFacet(null); setPicked([])
    } else if (stepIdx === 2) {
      const rarest = (market.rates || []).filter(r => r.of > 0).slice().sort((a, b) => a.rate - b.rate)[0] || null
      setPictureMode('proof'); setQuick('all'); setPicked([])
      setFacet(rarest ? { kind: 'req', value: rarest.label, label: 'Shows: ' + rarest.label } : null)
    } else if (stepIdx === 3) {
      setPictureMode('matrix'); setFacet(null); setPicked([])
      setQuick(list.some(c => c.reason) ? 'reason' : 'all')
    } else if (stepIdx === 4) {
      const safe = Math.max(0, Math.min(calls.length - 1, callIdx))
      setPictureMode('dial'); setLens('seg'); setQuick('all'); setFacet(null)
      setPicked(calls[safe] ? [calls[safe].id] : [])
    }
  }
  const startBriefing = () => {
    preBriefRef.current = { pictureMode, lens, quick, facet, picked, stratOpen }
    setStratOpen(false)
    applyChapter(0, 0)
  }
  const exitBriefing = () => {
    const prev = preBriefRef.current
    setBriefStep(null)
    preBriefRef.current = null
    if (prev) {
      setPictureMode(prev.pictureMode); setLens(prev.lens); setQuick(prev.quick); setFacet(prev.facet); setPicked(prev.picked); setStratOpen(prev.stratOpen)
    }
  }
  useEffect(() => {
    if (briefStep === null) return undefined
    const onKey = ev => {
      if (ev.isComposing || ev.keyCode === 229) return
      const tag = (ev.target && ev.target.tagName) || ''
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (ev.target && ev.target.closest('dialog'))) return
      if (ev.key === 'Escape') { ev.preventDefault(); exitBriefing() }
      else if (ev.key === 'ArrowRight' && briefStep < briefChapters.length - 1) { ev.preventDefault(); applyChapter(briefStep + 1, 0) }
      else if (ev.key === 'ArrowLeft' && briefStep > 0) { ev.preventDefault(); applyChapter(briefStep - 1, 0) }
      else if (briefStep === 4 && /^[1-5]$/.test(ev.key)) {
        const idx = Number(ev.key) - 1
        if (calls[idx]) { ev.preventDefault(); setBriefCallIdx(idx); setPicked([calls[idx].id]) }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [briefStep, briefChapters.length, calls.length])
  const actions = companies => {
    const open = companies.filter(c => c.status !== 'tracked'), nobody = companies.filter(c => !c.buyer)
    return [
      open.length ? h(Btn, { key: 'add', kind: 'primary', disabled: Boolean(busy), onClick: () => act.add(companies) }, busy === 'track' ? 'Adding…' : companies.length === 1 ? 'Add to pipeline' : 'Add ' + open.length + ' to pipeline') : null,
      nobody.length && !mapSay.people ? (market.lookups && (market.buyer_titles || []).length
        ? h(Btn, { key: 'buy', disabled: Boolean(busy), title: 'One People Data Labs lookup per company, for one person ranked manager or above with a title like the buyers already on this map (' + market.buyer_titles.slice(0, 3).join(', ') + '). Read the title before you use the name. One person is one credit, so this spends at most ' + plural(nobody.length, 'credit', 'credits') + ', inside your monthly cap.',
          onClick: () => act.buyers(companies) }, busy === 'buyers' ? 'Looking…' : (companies.length === 1 ? who.find[0] : who.find[1]) + ' · ' + plural(nobody.length, 'lookup', 'lookups'))
        : h(Btn, { key: 'buy', title: market.lookups ? 'No buyer is named on this map yet, so there is no job title to look for. Hermes works out who the buyer is at each company.' : 'Hermes works out who the buyer is with its web search. A People Data Labs key (Setup) lets it look people up.',
          onClick: () => act.buyers(companies) }, who.ask)) : null,
      h(AddToMotion, { key: 'motion', companies, market, pipe, done: () => setPicked([]) }),
      h(Btn, { key: 'draft', onClick: () => act.draft(companies) }, 'Draft outreach'),
      h(Btn, { key: 'more', onClick: () => act.more(companies) }, companies.length === 1 ? 'More like this' : 'More like these'),
      open.length ? h(Btn, { key: 'no', kind: 'quiet', disabled: Boolean(busy), onClick: () => act.dismiss(companies) }, 'Dismiss') : null]
  }
  const status = c => (c.status === 'tracked' ? h(Chip, { tone: 'good' }, 'in the pipeline') : c.fresh ? h(Chip, { tone: 'warn' }, 'new') : h(Chip, null, 'on the map'))
  const label = text => h('div', { className: 'stoa-sechead', style: { padding: '0 0 6px' } }, h('span', { className: 'stoa-eyebrow' }, text))

  let side
  if (addingTarget) {
    side = h(TargetAddForm, {
      market, shape, pipe, peopleMap: Boolean(mapSay.people),
      onDone: () => setAddingTarget(false),
      onImportCsv: () => { setAddingTarget(false); setMode('import') }
    })
  } else if (chosen.length === 1 && mapSay.people) {
    const c = chosen[0]
    side = h(MapPerson, { c, market, pipe, busy: Boolean(busy), actions: actions([c]), open: c.status === 'tracked' && c.deal ? () => openRecord(c.deal, c.deal_pipeline) : null, move: segment => act.move(c, segment), close: () => setPicked([]), onVerifyCell: act.verifyCell, onResetFit: () => act.resetFit(c) })
  } else if (chosen.length === 1) {
    const c = chosen[0]
    const editing = editingTarget === c.id
    side = h('div', null,
      h('div', { className: 'sd-dossier-head' },
        h('div', { className: 'stoa-eyebrow' }, c.segment + (c.also ? ' · also fits ' + c.also : '')),
        h('button', { type: 'button', className: 'sd-dossier-editbtn', onClick: () => setEditingTarget(editing ? '' : c.id) }, editing ? 'Done' : 'Edit')),
      h('div', { className: 'stoa-maph' }, c.company),
      editing
        ? h(TargetEditForm, { c, market, shape, who, pipe, peopleMap: false, onDone: () => setEditingTarget('') })
        : [
          h('div', { key: 'dom', className: 'stoa-sub' }, [c.domain, c.location].filter(Boolean).join(' · ')),
          h('div', { key: 'chips', className: 'stoa-chips' }, status(c), c.signal ? h(Chip, { tone: 'warn', wrap: true }, c.signal) : null,
            c.signal ? h('span', { className: 'stoa-sub' }, agoWords(c.days) || 'no date on it') : null),
          h('div', { key: 'score', className: 'stoa-mapscore' },
            h('div', { className: 'sd-dossier-fitline' },
              h('span', { className: 'stoa-eyebrow' }, c.weighed ? 'Fit, by your weights' : c.fit_set ? 'Fit, pinned by hand' : 'Fit, Hermes\'s judgement'),
              c.fit_set && !c.weighed ? h('button', { type: 'button', className: 'sd-req-verify', onClick: () => act.resetFit(c) }, 'Reset to auto') : null),
            h('b', null, c.score), h(Fit, { value: squaresOf(c.score) })),
          c.why ? h('p', { key: 'why', style: { margin: '10px 0' } }, c.why) : null,
          h('div', { key: 'acts', className: 'stoa-btns' }, c.status === 'tracked' && c.deal ? h(Btn, { kind: 'primary', onClick: () => openRecord(c.deal, c.deal_pipeline) }, 'Open the record') : null, actions([c])),
          h(DossierRequirements, { key: 'reqs', c, market, pipe, onVerifyCell: act.verifyCell, title: 'Against your brief' }),
          h('div', { key: 'fh', className: 'stoa-sechead', style: { padding: '0 0 6px' } }, h('span', { className: 'stoa-eyebrow' }, 'Facts')),
          h('div', { key: 'facts', className: 'stoa-facts', style: { marginTop: 0, paddingTop: 0, borderTop: 0 } },
            [['Size', c.size || 'Not known'], [shape === 'roles' ? 'Works with' : 'Uses today', c.uses || 'Not known'], [who.Cap, c.buyer ? [c.buyer.name, c.buyer.title].filter(Boolean).join(', ') : 'Nobody named yet'],
              ['Source', c.source || 'None recorded']].map(pair => h('div', { key: pair[0], style: { gridColumn: '1 / -1' } }, h('small', { className: 'stoa-eyebrow' }, pair[0]),
              pair[0] === 'Source' && /^https?:\/\//.test(pair[1]) ? h('a', { className: 'stoa-alink', href: pair[1], target: '_blank', rel: 'noreferrer', style: { display: 'block', overflowWrap: 'anywhere' } }, bareLink(pair[1])) : h('span', { style: { overflowWrap: 'anywhere' } }, pair[1])))),
          c.status !== 'tracked' && market.segments.length > 1 ? [h('div', { key: 'ah', className: 'stoa-sechead', style: { padding: '0 0 6px' } }, h('span', { className: 'stoa-eyebrow' }, 'Adjust')),
            h('select', { key: 'move', className: 'stoa-select', value: c.segment, disabled: Boolean(busy), 'aria-label': 'Move to another segment',
              onChange: event => act.move(c, event.target.value) }, market.segments.map(segment => h('option', { key: segment.name, value: segment.name }, (segment.name === c.segment ? 'In ' : 'Move to ') + segment.name)))] : null
        ],
      h('div', { className: 'stoa-btns' }, h(Btn, { kind: 'quiet', onClick: () => setPicked([]) }, 'Close')))
  } else if (chosen.length > 1) {
    const avg = Math.round(chosen.reduce((sum, c) => sum + c.score, 0) / chosen.length)
    side = h('div', null,
      h('div', { className: 'stoa-eyebrow' }, 'Picked'), h('div', { className: 'stoa-maph' }, chosen.length + ' companies'),
      h('div', { className: 'stoa-sub' }, 'Average fit ' + avg + ' · ' + chosen.filter(c => c.reason).length + ' with a reason to call · ' + chosen.filter(c => !c.buyer).length + (shape === 'roles' ? ' with nobody named' : ' without a buyer')),
      h('div', { className: 'stoa-btns' }, actions(chosen)),
      label('Who'),
      chosen.slice().sort((a, b) => b.rank - a.rank).map(c => h('div', { key: c.id, className: 'stoa-setrow', style: { alignItems: 'center', padding: '6px 0' } },
        h('button', { type: 'button', className: 'stoa-maprow stoa-grow', onClick: () => setPicked([c.id]) }, h('b', null, c.company), ' ', h(Fit, { value: squaresOf(c.score) }), h('span', { className: 'stoa-sub', style: { display: 'block' } }, c.segment)),
        status(c), h(Btn, { kind: 'quiet', 'aria-label': 'Take ' + c.company + ' out of the picked ones', onClick: () => setPicked(now => now.filter(id => id !== c.id)) }, '×'))),
      h('div', { className: 'stoa-btns' }, h(Btn, { kind: 'quiet', onClick: () => setPicked([]) }, 'Clear')))
  } else {
    side = h('div', null,
      h('div', { className: 'stoa-sechead', style: { padding: '0 0 6px' } }, h('span', { className: 'stoa-eyebrow' }, gtmWords(shape, market).first),
        calls.length > 1 ? h(Btn, { disabled: Boolean(busy), onClick: () => act.add(calls) }, 'Add all ' + calls.length) : null),
      calls.length ? calls.map((c, index) => h('div', { key: c.id, className: 'stoa-setrow' },
        h('span', { className: 'stoa-stagenum', style: { width: 18, margin: 0 } }, '0' + (index + 1)),
        h('button', { type: 'button', className: 'stoa-maprow stoa-grow', onClick: () => setPicked([c.id]) }, h('b', null, c.company), ' ', h(Fit, { value: squaresOf(c.score) }), h(RankDelta, { delta: rankDeltaMap.get(c.id) || 0 }),
          h('span', { className: 'stoa-sub', style: { display: 'block' } }, [c.segment, c.signal, agoWords(c.days)].filter(Boolean).join(' · ')), c.why ? h('span', { style: { display: 'block' } }, c.why) : null),
        h(Btn, { disabled: Boolean(busy), onClick: () => act.add([c]) }, 'Add')))
        : h('p', { className: 'stoa-sub' }, 'Every company on the map is in your pipeline. Grow a segment to find more.'),
      market.reading ? [label('Reading the map'), String(market.reading).split('\n').filter(Boolean).map((text, index) => h('p', { key: index, style: { margin: '0 0 8px' } }, text))] : null)
  }

  const sortBy = key => setSort(now => ({ key, dir: now.key === key ? -now.dir : ['company', 'segment', 'uses'].includes(key) ? 1 : -1 }))
  const value = c => (sort.key === 'buyer' ? (c.buyer ? c.buyer.name : '~') : sort.key === 'headcount' ? (c.headcount || 0) : sort.key === 'reason' ? c.timing : c[sort.key])
  const rows = list.slice().sort((a, b) => { const x = value(a), y = value(b); return (typeof x === 'number' ? x - y : String(x || '').localeCompare(String(y || ''))) * sort.dir || b.rank - a.rank })
  const dismissed = market.dismissed || []
  const shortDay = stamp => { const d = new Date(String(stamp || '') + 'T12:00:00'); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) }
  // Picked from the table, the company's panel must be where the eye is. Beside a wide page it rides along as you
  // scroll; on a narrow one it sits under the map, so the page goes to it.
  const pickHere = (id, many) => {
    pick(id, many)
    requestAnimationFrame(() => { const panel = rail.current; if (panel && getComputedStyle(panel).position !== 'sticky') panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) })
  }
  const manage = (verb, body, said) => {
    setBusy(verb)
    return rest('/market/' + encodeURIComponent(market.id) + '/' + verb, { method: 'POST', body, ...inPipe(pipe) })
      .then(result => { if (result.ok) { setMode(''); host.notify({ kind: 'success', message: said(result) }) } else host.notify({ kind: 'info', message: result.error || 'Stoa could not do that.' }); refresh(); return result })
      .catch(error => { host.notifyError(error, 'Stoa could not do that'); return null })
      .then(result => { setBusy(''); return result })
  }
  const clamp = (text, lines) => h('span', { className: 'stoa-clamp', style: lines ? { WebkitLineClamp: lines } : undefined, title: text }, text)
  const cols = [['company', mapSay.thingCap || 'Company', '18%'], ['segment', mapSay.people ? 'Pool' : 'Segment', null], ['score', 'Fit', '104px'], ['reason', 'Why now', null], ['headcount', 'People', '74px'], ['uses', mapSay.people ? 'Works at' : shape === 'roles' ? 'Works with' : 'Uses today', null], ['buyer', mapSay.people ? 'Title' : who.Cap, null], ['status', 'Pipeline', '128px']].filter(col => !(mapSay.people && col[0] === 'headcount'))
  return h('div', { className: 'stoa-mapwrap' },
    h('div', { className: 'stoa-maptop' },
      h('div', { className: 'stoa-grow', style: { minWidth: 0 } },
        h(Menu, { kind: 'pick', label: h('span', { className: 'sd-mappick', title: market.name }, market.name), title: 'Your market maps: switch, start a new one, rename, archive or delete' },
          (markets || []).map(item => h(MenuItem, { key: item.id, on: item.id === market.id, title: item.name,
            sub: (shape === 'roles' ? item.counts.mapped + ' on the map' : plural(item.counts.mapped, 'company', 'companies')) + (shortDay(item.updated) ? ' · updated ' + shortDay(item.updated) : ''), onClick: () => onMarket(item.id) })),
          h('div', { className: 'stoa-menurule' }),
          h(MenuItem, { title: '+  New map…', sub: shape === 'roles' ? 'Describe the role, and the candidates for it are found and mapped' : 'Tell Hermes what you sell and who to, and it maps the market', onClick: () => setMode('new') }),
          h(MenuItem, { title: 'Rename this map…', onClick: () => { setDraft(market.name); setMode('rename') } }),
          rowsOf(market) ? h(MenuItem, { title: rowsOf(market) === 'people' ? 'Dots are candidates · change to companies' : 'Dots are companies · change to candidates',
            sub: rowsOf(market) === 'people' ? 'For a map of where the people work, with people named under each company' : 'For a map where every row is one person. Nothing on the map is changed, only how it is read',
            onClick: () => manage('rows', { rows: rowsOf(market) === 'people' ? 'companies' : 'people' }, result => (result.rows === 'people' ? 'This map’s dots are now candidates.' : 'This map’s dots are now companies.')) }) : null,
          h(MapArchive, { market, pipe: pipe || $pipe.get() }),
          h(MenuItem, { title: 'Delete this map…', danger: true, onClick: () => setMode('delete') })),
        null),
      h('div', { className: 'stoa-btns', style: { margin: 0 } },
        h(ModelPick, { lane: 'maps' }),
        h(Btn, { 'data-on': briefStep !== null ? '1' : '0', 'aria-pressed': briefStep !== null,
          title: 'Step through this map chapter by chapter: territory, incumbent turf, proof, timing, and first calls',
          onClick: () => (briefStep !== null ? exitBriefing() : startBriefing()) }, briefStep !== null ? 'Exit briefing' : 'Briefing'),
        h(Btn, { title: 'This map by the numbers: what is on it, where it came from, what it has cost, and its limits', onClick: () => setMode('facts') }, 'Map facts'),
        h(Btn, { title: 'Upload a CSV of ' + (mapSay.people ? 'candidates' : 'companies') + ' directly into this map', onClick: () => setMode(mode === 'import' ? '' : 'import') }, 'Import CSV'),
        h(Btn, { disabled: Boolean(saving), title: 'Download this map as a spreadsheet-safe CSV', onClick: () => exportCsv(false) }, saving === 'csv' ? 'Exporting…' : 'Export CSV'),
        SDK.onPreview ? h(Btn, { title: 'Preview the shareable map page inside Stoa', onClick: () => SDK.onPreview({ kind: 'map', id: market.id, name: market.name, pipeline: $pipe.get() || '' }) }, 'Preview') : null,
        h(Btn, { disabled: Boolean(saving), title: 'The whole map as one web page, with buyers\' names and what is in your pipeline', onClick: () => save(false) }, saving === 'own' ? 'Saving…' : 'Download page'),
        h(Menu, { label: 'Share', right: true, title: 'Download a client-ready copy without buyers\' names or pipeline status' },
          h(MenuItem, { title: 'Export shareable CSV', sub: 'Omits buyer names, titles, and pipeline status', onClick: () => exportCsv(true) }),
          h(MenuItem, { title: 'Download a copy to share', sub: 'Standalone HTML page without buyers\' names or pipeline status', onClick: () => save(true) })))),
    mode === 'facts' ? h(MapFacts, { market, onClose: () => setMode(''), onFill: act.fill }) : null,
    mode === 'import' ? h(MapCsvImport, { market, pipe, peopleMap: Boolean(mapSay.people), onClose: () => setMode('') }) : null,
    mode === 'new' ? h(NewMap, { shape, onClose: () => setMode(''), onCreated: id => { if (onMarket) onMarket(id); setMode('') } }) : null,
    mode === 'rename' ? h('form', { className: 'stoa-box stoa-mapform', onSubmit: event => { event.preventDefault(); if (draft.trim() && draft.trim() !== market.name) manage('rename', { name: draft.trim() }, result => 'The map is now called ' + result.name + '.') } },
      h('label', { className: 'stoa-name', htmlFor: 'stoa-mapname' }, 'What this map is called'),
      h('div', { className: 'stoa-pathrow', style: { marginTop: 8 } },
        h('input', { id: 'stoa-mapname', className: 'stoa-field', style: { fontFamily: 'inherit' }, autoFocus: true, maxLength: 120, value: draft, onChange: event => setDraft(event.target.value) }),
        h(Btn, { type: 'submit', kind: 'primary', disabled: Boolean(busy) || !draft.trim() || draft.trim() === market.name }, busy === 'rename' ? 'Saving…' : 'Save'),
        h(Btn, { kind: 'quiet', onClick: () => setMode('') }, 'Cancel'))) : null,
    mode === 'delete' ? h('div', { className: 'stoa-box stoa-mapform', role: 'alertdialog', 'aria-label': 'Delete this map' },
      h('div', { className: 'stoa-name' }, 'Delete “' + market.name + '”?'),
      h('p', { className: 'stoa-sub', style: { margin: '4px 0 0' } }, 'The map and the ' + plural(list.length + dismissed.length, mapSay.thing, mapSay.things) + ' on it go for good: this cannot be taken back from the page. '
        + (market.numbers.in_pipeline ? 'The ' + plural(market.numbers.in_pipeline, 'record', 'records') + ' already in your pipeline ' + (market.numbers.in_pipeline === 1 ? 'stays' : 'stay') + ' there.' : 'Nothing in your pipeline is touched.')),
      h('div', { className: 'stoa-btns' }, h(Btn, { kind: 'danger', disabled: Boolean(busy), onClick: () => manage('remove', {}, result => result.name + ' was deleted, with ' + plural(result.companies, mapSay.thing, mapSay.things) + '.') }, busy === 'remove' ? 'Deleting…' : 'Delete the map'),
        h(Btn, { autoFocus: true, onClick: () => setMode('') }, 'Keep it'))) : null,
    h(MapNumbers, { market, list, who, shape, updated: shortDay(market.updated) }),
    h(MapSearch, { market }),
    gone && dismissed.length ? h('div', { className: 'stoa-box', style: { marginBottom: 12 } }, h('div', { className: 'stoa-sub', style: { marginBottom: 6 } }, 'Taken off this map. ' + mapSay.gone),
      h('div', { className: 'stoa-chips' }, dismissed.map(row => h(Btn, { key: row.id, disabled: Boolean(busy), title: 'Put ' + row.company + ' back on the map',
        onClick: () => send('restore', [row], null, result => ((result.restored || []).length ? row.company + ' is back on the map.' : 'Nothing was put back.')) }, row.company + '  ↩')))) : null,
    h('div', { className: 'sd-strat-ribbon' },
      h('div', { className: 'sd-strat-rhead' },
        h('div', { className: 'sd-strat-rmain' },
          h('span', { className: 'stoa-eyebrow' }, 'Strategy'),
          h('span', { className: 'sd-strat-rbrief', title: market.brief || '' },
            market.brief || (market.implications && market.implications[0]) || gtmWords(shape, market).tab)),
        h('div', { className: 'sd-strat-rchips' },
          h('span', { className: 'sd-strat-rpill' }, ((market.defined_segments && market.defined_segments.length) || (market.segments || []).length) + ' ' + (shape === 'roles' ? 'pools' : 'segments')),
          (market.rates || []).length ? h('span', { className: 'sd-strat-rpill' }, (market.rates || []).length + ' requirements') : null,
          facet ? h('button', { type: 'button', className: 'sd-strat-rpill', 'data-on': '1', title: 'Clear spotlight filter', onClick: () => setFacet(null) }, facet.label + ' ×') : null,
          h('button', { type: 'button', className: 'stoa-btn sd-strat-toggle', 'data-on': stratOpen ? '1' : '0', 'aria-expanded': stratOpen, onClick: toggleStrat },
            'Strategy & notes ' + (stratOpen ? '▴' : '▾')))),
      stratOpen ? h('div', { className: 'sd-strat-drawer' },
        h(MapStrategy, { market, list, facet, setFacet, shape, pipe })) : null),
    briefStep !== null ? h(MapBriefingBar, { step: briefStep, setStep: idx => applyChapter(idx, 0), chapters: briefChapters, onExit: exitBriefing }) : null,
    h('div', { className: 'stoa-mapbody' },
      h('div', { className: 'stoa-mapa' },
        h('div', { className: 'stoa-mapbar' },
          h('div', { className: 'stoa-tabs', style: { margin: 0 }, role: 'group', 'aria-label': 'Map visualization mode' },
            [['dial', 'Dial'], ['landscape', 'Landscape'], ['proof', 'Proof'], ['matrix', 'Fit × Signal']].map(item => h('button', { type: 'button', key: item[0], className: 'stoa-tab', style: { height: 28 },
              'data-on': pictureMode === item[0] ? '1' : '0', 'aria-pressed': pictureMode === item[0], onClick: () => setViewMode(item[0]) }, item[1]))),
          pictureMode === 'dial' || pictureMode === 'landscape' ? h('div', { className: 'stoa-tabs', style: { margin: 0 }, role: 'group', 'aria-label': 'How the map is drawn' }, MAP_LENSES.map(item => h('button', { type: 'button', key: item[0], className: 'stoa-tab', style: { height: 28 },
            'data-on': lens === item[0] ? '1' : '0', 'aria-pressed': lens === item[0], onClick: () => setLens(item[0]) }, (mapSay.lens && mapSay.lens[item[0]]) || item[1]))) : null,
          h('div', { className: 'stoa-mapquick' },
            [['all', 'All'], ['open', 'Not in the pipeline'], ['reason', shape === 'roles' ? 'Reason to move' : 'Reason to call'], ['nobuyer', shape === 'roles' ? 'Nobody named' : 'No buyer named'], ['fresh', 'New']].filter(item => (item[0] !== 'fresh' || count('fresh')) && !(item[0] === 'nobuyer' && mapSay.people)).map(item =>
              h(Btn, { key: item[0], kind: 'quiet', 'aria-pressed': quick === item[0], 'data-on': quick === item[0] ? '1' : '0', onClick: () => setQuick(item[0]) }, item[1] + ' ' + count(item[0]))),
            facet ? h(Btn, { title: 'Show every company again', onClick: () => setFacet(null) }, facet.label + ' ×') : null,
            filtered && showing.length ? h(Btn, { onClick: () => setPicked(showing.map(c => c.id)) }, 'Pick these ' + showing.length) : null,
            dismissed.length ? h(Btn, { kind: 'quiet', 'aria-expanded': gone, onClick: () => setGone(!gone) }, dismissed.length + ' dismissed') : null)),
        h(MapThesisBar, { market, weights, setWeights, weighed, facet, setFacet, open: thesisOpen, setOpen: setThesisOpen, wanted, setWanted, onRequire: act.require }),
        h('div', { className: 'stoa-maphow' }, h('p', { className: 'stoa-sub' },
          pictureMode === 'matrix'
            ? (mapSay.recruiting ? 'Fit along the horizontal axis against reason-to-move freshness along the vertical axis. Top right is who to approach first.' : 'Fit along the horizontal axis against buying signal freshness along the vertical axis. Top right is who to call first.')
            : pictureMode === 'landscape'
              ? (lens === 'held'
                ? (mapSay.recruiting ? 'Grouped by current employer — see where talent sits today.' : 'Competitor turf & greenfield white space — grouped by what each company uses today.')
                : (mapSay.recruiting ? 'Candidate pools sized to your map, ordered by priority inside each pool.' : 'Market territories organized by segment, ordered highest priority first.'))
              : pictureMode === 'proof'
                ? (proofEdit ? 'Edit proof mode is active — click any requirement mark to toggle verified & rescore live.' : 'Every ' + (mapSay.thing || 'company') + ' checked against your requirements. Hover any mark for evidence; switch to Edit proof to grade inline.')
                : ((mapSay.how && mapSay.how[lens]) || MAP_LENSES.find(item => item[0] === lens)[2])),
        h('input', { className: 'stoa-field stoa-mapfind', type: 'search', value: find, placeholder: mapSay.find || 'Find a company', 'aria-label': mapSay.find || 'Find a company', onChange: event => setFind(event.target.value) })),
        pictureMode === 'landscape'
          ? h(MapLandscape, { market, list, lens, sel, shown, onPick: pickHere, onGrow: act.grow, rankDeltaMap, say: mapSay })
          : pictureMode === 'proof'
            ? h(MapProof, { market, list, weights, sel, shown, facet, setFacet, onPick: pickHere, onToggleCell: act.toggleCell, busyCell, editMode: proofEdit, setEditMode: setProofEdit, rankDeltaMap, say: mapSay })
            : pictureMode === 'matrix'
              ? h(MapMatrix, { market, list, sizeBy, sel, shown, onPick: pick, onLasso: (ids, add) => setPicked(now => (add ? [...new Set(now.concat(ids))] : ids)), onClear: () => setPicked(now => (now.length ? [] : now)), say: mapSay })
              : h(MapPicture, { say: mapSay, market, list, lens, sizeBy, sel, shown, onPick: pick,
                shape, onReasons: companies => research(gtmWords(shape, market).reasonsAsk(here, companies.map(c => c.company).join(', '))), onClear: () => setPicked(now => (now.length ? [] : now)), onGrow: act.grow, onSuggest: act.suggest,
                onLasso: (ids, add) => setPicked(now => (add ? [...new Set(now.concat(ids))] : ids)) }),
        h('div', { className: 'stoa-maplegend' },
          h(MapLegend, { shape, market }),
          pictureMode === 'proof'
            ? h('div', null, h('span', null, 'Amber dot = verbatim quote · Hover mark for evidence · Column header spotlights'))
            : pictureMode === 'landscape'
              ? h('div', null, h('span', null, 'Click to inspect · Shift-click to pick several'))
              : (mapSay.people ? null : h('div', null, h('span', null, 'Size by'), h('span', { className: 'stoa-tabs', style: { margin: 0 }, role: 'group', 'aria-label': 'What a mark\'s size shows' }, MAP_SIZES.map(item => h('button', { type: 'button', key: item[0], className: 'stoa-tab',
                style: { height: 22, padding: '0 8px', fontSize: 11 }, title: item[2], 'data-on': sizeBy === item[0] ? '1' : '0', 'aria-pressed': sizeBy === item[0], onClick: () => setSize(item[0]) }, item[1]))))))),
      h('aside', { ref: rail, className: 'stoa-box stoa-mapside', 'aria-live': 'polite' }, side),
      h('div', { className: 'stoa-mapb' },
        h('div', { className: 'stoa-mapcols' },
          h('div', null, label('What matters'),
            h('p', { className: 'stoa-sub stoa-mapnote' }, weighed ? 'Fit is worked out from your weights, for every company Hermes checked against the brief.' : 'Fit is Hermes\'s judgement. Change how much a requirement counts and the map re-scores itself.'),
            (market.rates || []).map(rate => { const weight = weights[rate.label] === undefined ? 2 : weights[rate.label]
              return h('div', { key: rate.label, className: 'stoa-mapweight' },
                h('div', { className: 'stoa-mapwlabel' }, rate.label),
                h('div', { className: 'stoa-mapwrow' },
                  h('span', { className: 'stoa-tabs', style: { margin: 0 }, role: 'group', 'aria-label': 'How much “' + rate.label + '” counts' }, WEIGHT_WORDS.map((word, index) =>
                    h('button', { type: 'button', key: word, className: 'stoa-tab', style: { height: 22, padding: '0 7px', fontSize: 10 }, 'data-on': weight === index ? '1' : '0', 'aria-pressed': weight === index,
                      onClick: () => setWeights({ ...weights, [rate.label]: index }) }, word))),
                  facetBtn('req', rate.label, 'Shows: ' + rate.label, rate.rate + '%', rate.rate, '', rate.of ? rate.shown + ' of ' + rate.of + ' show it' : 'not checked yet'))) }),
            weighed ? h('div', { className: 'stoa-btns', style: { marginTop: 10 } }, h(Btn, { onClick: () => setWeights({}) }, 'Back to Hermes\'s judgement')) : null,
            h('form', { className: 'stoa-pathrow', style: { marginTop: 12 }, onSubmit: event => { event.preventDefault(); if (wanted.trim() && act.require(wanted.trim())) setWanted('') } },
              h('input', { className: 'stoa-field', style: { fontFamily: 'inherit' }, value: wanted, placeholder: 'A new requirement, in your words', 'aria-label': 'A new requirement', onChange: event => setWanted(event.target.value) }),
              h(Btn, { type: 'submit', disabled: !wanted.trim(), title: 'Hermes adds the requirement and checks every company on the map against it' }, 'Ask Hermes'))),
          h('div', { 'data-sd': 'holds' }, label('Who holds this market'),
            (market.holds || []).length ? [h('p', { key: 'p', className: 'stoa-sub stoa-mapnote' }, 'What the ' + market.holds_of + ' companies we could place use today, and how many use each. Press one to light it up on the map.'),
              market.holds.map(hold => facetBtn('uses', hold.name, 'Uses: ' + hold.name, hold.share + '%', hold.share, hold.name, String(hold.count)))] : h('p', { className: 'stoa-sub stoa-mapnote' }, 'Nothing recorded yet about what these companies use today.')),
          h('div', null, label('How big they are'),
            MAP_BANDS.some(name => list.some(c => c.band === name)) ? [h('p', { key: 'p', className: 'stoa-sub stoa-mapnote' }, 'Share of companies by the people who work there, how many that is, and their average fit. Press one to light it up on the map.'),
              MAP_BANDS.map(name => { const group = list.filter(c => c.band === name); if (!group.length) return null
                return facetBtn('size', name, name + ' people', Math.round(100 * group.length / list.length) + '%', Math.round(100 * group.length / list.length), name + ' people', group.length + ' · fit ' + Math.round(group.reduce((sum, c) => sum + c.score, 0) / group.length)) })]
              : h('p', { className: 'stoa-sub stoa-mapnote' }, 'No headcounts recorded yet. Ask Hermes to add each company\'s size.'))),
        h('div', { className: 'stoa-sechead', style: { padding: '0 0 8px', marginTop: 22 } },
          h('span', { className: 'stoa-eyebrow' }, 'The ' + (mapSay.things || 'companies')),
          h('span', { className: 'stoa-sub' }, showing.length + ' of ' + list.length + ' showing'),
          h(Btn, { kind: 'primary', style: { marginLeft: 'auto' }, onClick: openAddDrawer }, '+ Add ' + (mapSay.people ? 'candidate' : 'company'))),
        h('div', { className: 'stoa-maptablewrap' }, h('table', { className: 'stoa-maptable' },
          h('colgroup', null, h('col', { style: { width: 36 } }), cols.map(col => h('col', { key: col[0], style: col[2] ? { width: col[2] } : undefined }))),
          h('thead', null, h('tr', null, h('th', null), cols.map(col =>
            h('th', { key: col[0], 'data-num': col[0] === 'headcount' ? '1' : '0' }, h('button', { type: 'button', 'aria-pressed': sort.key === col[0], onClick: () => sortBy(col[0]) }, col[1] + (sort.key === col[0] ? (sort.dir < 0 ? ' ↓' : ' ↑') : '')))))),
          h('tbody', null, rows.map(c => h('tr', { key: c.id, 'data-sel': sel.has(c.id) ? '1' : '0', 'data-dim': shown(c) ? '0' : '1', onClick: event => { if (!event.target.closest('button, input, a')) pickHere(c.id, event.shiftKey || event.metaKey || event.ctrlKey) } },
            h('td', null, h('input', { type: 'checkbox', checked: sel.has(c.id), 'aria-label': 'Pick ' + c.company, onChange: () => pickHere(c.id, true) })),
            h('td', null, h('b', null, clamp(c.company, 2)), c.location ? h('span', { className: 'stoa-sub stoa-clip', style: { display: 'block' }, title: c.location }, c.location) : null),
            h('td', null, clamp(c.segment, 2)),
            h('td', { style: { whiteSpace: 'nowrap' } }, h(Fit, { value: squaresOf(c.score) }), ' ', h('span', { className: 'stoa-num' }, c.score)),
            h('td', null, c.signal ? [h('span', { key: 's' }, clamp(c.signal, 2)), agoWords(c.days) ? h('span', { key: 'a', className: 'stoa-sub', style: { display: 'block' } }, agoWords(c.days)) : null] : h('span', { className: 'stoa-sub' }, 'None yet')),
            mapSay.people ? null : h('td', { className: 'stoa-num', 'data-num': '1' }, c.headcount ? c.headcount.toLocaleString() : ''),
            h('td', null, c.uses ? clamp(c.uses, 2) : null),
            h('td', null, mapSay.people ? (c.size ? clamp(c.size, 2) : null) : c.buyer ? [h('span', { key: 'n' }, clamp(c.buyer.name, 2)), c.buyer.title ? h('span', { key: 't', className: 'stoa-sub stoa-clamp', style: { WebkitLineClamp: 1 }, title: c.buyer.title }, c.buyer.title) : null] : h('span', { className: 'stoa-sub' }, 'Not named')),
            h('td', null, c.status === 'tracked' ? h(Chip, { tone: 'good' }, 'in the pipeline') : h(Btn, { disabled: Boolean(busy), title: 'Add ' + c.company + ' to the pipeline', onClick: () => act.add([c]) }, c.fresh ? 'Add · new' : 'Add'))))))),
        chosen.length > 1 ? h('div', { className: 'stoa-mapabar' }, h('b', null, chosen.length + ' picked'), actions(chosen), h(Btn, { kind: 'quiet', onClick: () => setPicked([]) }, 'Clear')) : null)))
}

/** Save a map as one web page: a file to keep, host or send. The copy to share leaves out buyers' names and the pipeline. */
function savePage(market, share, pipe) {
  return rest('/market/' + encodeURIComponent(market.id) + '/page?share=' + (share ? 1 : 0), pipe ? inPipe(pipe) : undefined)
    .then(file => {
      download(file.filename, file.html, 'text/html')
      host.notify({ kind: 'success', message: share ? 'Saved a copy to share: no buyers\' names, and nothing about your pipeline.' : 'Saved the map as one web page, buyers and pipeline included.' })
    })
    .catch(error => host.notifyError(error, 'Stoa could not save the page'))
}

function Market({ market, sessionId, compact }) {
  const pipe = useContext(InPipe)
  const numbers = market.numbers
  const [saving, setSaving] = useState('')
  const save = share => { setSaving(share ? 'share' : 'own'); savePage(market, share, pipe).then(() => setSaving('')) }
  const exportCsv = share => { setSaving(share ? 'csv-share' : 'csv'); saveCsv(market, share, pipe).then(() => setSaving('')) }
  return h('div', null,
    h('div', { className: 'stoa-name', style: { fontSize: compact ? 14 : 16 } }, market.name),
    h('div', { className: 'stoa-sub' }, [plural(numbers.companies, 'company', 'companies'), numbers.in_pipeline + ' in the pipeline',
      numbers.with_signal ? numbers.with_signal + ' with a signal' : '', numbers.buyers_named ? plural(numbers.buyers_named, 'buyer named', 'buyers named') : '']
      .filter(Boolean).join(' · ')),
    compact ? null : h('div', { className: 'stoa-btns', style: { margin: '8px 0 4px' } },
      h(Btn, { disabled: Boolean(saving), title: 'Download this map as a spreadsheet-safe CSV', onClick: () => exportCsv(false) }, saving === 'csv' ? 'Exporting…' : 'Export CSV'),
      h(Btn, { disabled: Boolean(saving), title: 'Download a shareable CSV without buyers\' names or pipeline status', onClick: () => exportCsv(true) }, saving === 'csv-share' ? 'Exporting…' : 'Share CSV'),
      h(Btn, { disabled: Boolean(saving), title: 'The whole map as one web page, with buyers\' names and what is in your pipeline', onClick: () => save(false) }, saving === 'own' ? 'Saving…' : 'Download page'),
      h(Btn, { disabled: Boolean(saving), title: 'The same page without buyers\' names or your pipeline: the one to host or send to a client', onClick: () => save(true) }, saving === 'share' ? 'Saving…' : 'Download a copy to share')),
    market.reading && !compact ? h('p', { className: 'stoa-reading' }, market.reading) : null,
    (market.first_calls || []).length ? h('div', null, h('div', { className: 'stoa-h2' }, 'First calls'),
      market.first_calls.slice(0, compact ? 3 : 7).map(call => h('div', { key: call.id, className: 'stoa-row', style: { cursor: 'default', padding: '6px 0' } },
        h(Fit, { value: call.fit }),
        h('span', { className: 'stoa-grow' }, h('span', { className: 'stoa-name' }, call.company),
          h('span', { className: 'stoa-sub' }, '  ' + [call.segment, call.buyer].filter(Boolean).join(' · ')),
          h('span', { style: { display: 'block' } }, call.why)),
        call.status === 'tracked' ? h(Chip, { tone: 'good' }, 'in the pipeline') : h(Btn, { onClick: () => track(call, sessionId, pipe) }, 'Add')))) : null,
    h('div', { className: 'stoa-h2' }, 'The map'),
    h('div', { className: 'stoa-cols' }, market.segments.map(segment => h('div', { key: segment.name, className: 'stoa-box' },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' } },
        h('span', { className: 'stoa-eyebrow' }, segment.name), h('span', { className: 'stoa-num' }, segment.count + ' · fit ' + segment.avg_fit)),
      segment.description && !compact ? h('div', { className: 'stoa-sub', style: { marginTop: 2 } }, segment.description) : null,
      segment.companies.slice(0, compact ? 4 : 30).map(company => h(Company, { key: company.id, company, sessionId }))))),
    compact ? null : h('div', { className: 'stoa-cols', style: { marginTop: 6 } },
      (market.rates || []).length ? h('div', null, h('div', { className: 'stoa-h2' }, 'How rare each requirement is'),
        market.rates.map(rate => h('div', { key: rate.label, className: 'stoa-rate' },
          h('span', { className: 'stoa-clip' }, rate.label), h('u', null, h('i', { style: { width: rate.rate + '%' } })),
          h('span', { className: 'stoa-num' }, rate.rate + '%')))) : null,
      (market.holds || []).length ? h('div', null, h('div', { className: 'stoa-h2' }, 'Who holds this market today'),
        market.holds.map(hold => h('div', { key: hold.name, className: 'stoa-rate' },
          h('span', { className: 'stoa-clip' }, hold.name), h('u', null, h('i', { style: { width: hold.share + '%' } })),
          h('span', { className: 'stoa-num' }, hold.share + '%')))) : null))
}
