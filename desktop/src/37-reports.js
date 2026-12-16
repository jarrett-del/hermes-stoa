// -- reports ----------------------------------------------------------------------------------------
// Every figure on this tab is counted by the plugin from the desk's own records (/reports): nothing here asks a
// model for a number. Hermes comes into it only on a press: "Ask for a report" and "Change it in words" (it saves
// one from your words, as a draft you keep or discard) and "Ask Hermes about it".
const $rep = atom({ period: '90', compare: true, list: false, open: '', making: false })
const setRep = patch => {
  const next = { ...$rep.get(), ...patch }
  $rep.set(next)
  if (storage && ('period' in patch || 'compare' in patch)) storage.set('reports', { period: next.period, compare: next.compare })
}
const repQuery = rep => '?period=' + encodeURIComponent(rep.period) + '&compare=' + (rep.compare ? 1 : 0)
const csvText = (header, rows) => [header].concat(rows).map(row => row.map(csvCell).join(',')).join('\n') + '\n'
const fileName = text => String(text || 'report').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'report'
const reached = row => (row.parts || []).filter(part => part.k === 'won' || part.k === 'late').reduce((sum, part) => sum + part.count, 0)

async function repAct(id, body, done) {
  try {
    const out = await rest('/reports/' + encodeURIComponent(id), { method: 'POST', body })
    if (out && out.ok === false) host.notify({ kind: 'warning', message: out.error || 'That could not be done.' })
    else if (done) done(out)
    refresh()
    return out
  } catch (error) {
    host.notifyError(error, 'Stoa could not change the report')
    return null
  }
}

/** A report's rows as dotted bars. With few enough records each one is a square of its own; `big` is the opened report. */
function RepBars({ result, pb, big, sel, onPick, rows }) {
  const list = rows || result.rows || []
  const most = Math.max(1, ...list.map(row => Math.max(row.n || 0, row.mark || 0)))
  const pitch = big ? 14 : 10
  const squares = Boolean(result.squares) && result.unit === 'records' && Math.max(0, ...list.map(row => row.count || 0)) <= (big ? 36 : 20)
  const late = (result.legend || []).find(item => item.k === 'late')
  const ended = (result.legend || []).some(item => item.k === 'lost') ? (result.legend || []).find(item => item.k === 'won') : null
  const right = row => {
    if (result.unit === 'days') return h('b', null, row.n === null || row.n === undefined ? '–' : Math.round(row.n) + 'd')
    if (result.unit === 'money') return h('b', null, money(row.n, pb.currency) || '0')
    // A bar coloured by how far its records got says what share got somewhere; one coloured by how they ended, its win rate.
    const count = k => ((row.parts || []).find(part => part.k === k) || { count: 0 }).count
    const closed = ended ? count('won') + count('lost') : 0
    const share = late && row.count ? Math.round((100 * reached(row)) / row.count) : closed ? Math.round((100 * count('won')) / closed) : null
    return [h('b', { key: 'n' }, String(row.count)),
      result.staged && row.value ? ' · ' + money(row.value, pb.currency) : '',
      share !== null ? h('span', { key: 's', title: late ? 'The share that ' + late.label : 'Of the ' + closed + ' that closed, the share that were ' + ended.label }, ' · ' + share + '%') : null]
  }
  const was = row => {
    if (!big || !row.before || !result.before) return null
    const parts = (row.before.parts || []).filter(part => part.count).map(part => part.count + ' ' + ((result.legend || []).find(item => item.k === part.k) || { label: part.k }).label)
    return h('small', { className: 'stoa-repwas' }, result.before.label + ': ' + (row.before.count
      ? (result.unit === 'money' ? money(row.before.n, pb.currency) : plural(row.before.count, pb.terms.deal, pb.terms.deals)) + (parts.length ? ' · ' + parts.join(' · ') : '') : 'none'))
  }
  const about = row => {
    if (!big || result.unit !== 'days') return null
    const bits = [plural(row.count, pb.terms.deal, pb.terms.deals) + ' here now', 'quiet after ' + row.mark + 'd']
    if (row.quiet) bits.push(row.quiet + ' gone quiet')
    if (row.left) bits.push('left after ' + Math.round(row.left.days) + 'd on average (' + row.left.count + ')')
    return h('small', { className: 'stoa-repwas' }, bits.join(' · '))
  }
  return h('div', { className: 'stoa-reprows', 'data-big': big ? '1' : '0' }, list.map(row => {
    const parts = row.parts && row.parts.length ? row.parts.filter(part => part.n > 0) : [{ k: '', n: row.n || 0, count: row.count || 0 }]
    const picked = Boolean(sel) && sel === row.key
    const can = Boolean(onPick) && Boolean(row.records) && row.records.length > 0
    const track = squares
      ? h('div', { className: 'stoa-repsqs' }, parts.map(part => h('i', { key: part.k, className: 'stoa-repsq', 'data-k': part.k || undefined, style: { width: part.count * pitch } })))
      : h('div', { className: 'stoa-reptrack' },
        parts.filter(part => part.n > 0).map(part => h('i', { key: part.k, className: 'stoa-repfill', 'data-k': part.k || undefined, style: { width: (100 * part.n) / most + '%' } })),
        h('i', { className: 'stoa-represt' }),
        row.mark ? h('u', { className: 'stoa-repmark', style: { left: Math.min(100, (100 * row.mark) / most) + '%' }, title: 'Quiet after ' + row.mark + ' days' }) : null)
    return h('div', { key: row.key, className: 'stoa-reprow', 'data-on': picked ? '1' : '0', 'data-tone': row.tone || '', 'data-heat': row.heat === undefined ? undefined : Math.min(6, row.heat) },
      can ? h('button', { type: 'button', className: 'stoa-replabel', 'aria-pressed': picked, title: 'See the ' + pb.terms.deals + ' behind ' + row.label, onClick: () => onPick(picked ? '' : row.key) }, row.label)
        : h('span', { className: 'stoa-replabel', title: row.label }, row.label),
      track, h('span', { className: 'stoa-repnum' }, right(row)), was(row), about(row))
  }))
}

function RepLegend({ result }) {
  const items = (result.legend || []).map(item => h('span', { key: item.k }, h('i', { 'data-k': item.k }), item.label))
  if (result.unit === 'days') items.push(h('span', { key: 'mark' }, h('u', null), 'the stage\'s quiet mark'))
  return items.length ? h('div', { className: 'stoa-replegend' }, items) : null
}

/** Win rate: the figure, how it moved, and one square for each record that closed, month by month. */
function RepRate({ result }) {
  const figure = result && result.figure
  if (!figure) return null
  const rows = Array.isArray(result.rows) ? result.rows : []
  const wonLabel = (rows[0] && rows[0].label) || 'Won'
  const lostLabel = (rows[1] && rows[1].label) || 'Lost'
  const dots = (count, k, title) => Array.from({ length: Math.min(Math.max(0, Number(count) || 0), 48) }, (_, index) => h('i', { key: k + index, 'data-k': k, title }))
  return h('div', null,
    h('div', { className: 'stoa-repfig' }, h('b', { className: 'stoa-repbig' }, figure.text || '0%'),
      h('span', null, figure.label ? h('small', null, figure.label) : null, figure.change ? h('small', { 'data-tone': figure.up ? 'good' : 'bad' }, figure.change) : null)),
    (result.months || []).length ? h('div', { className: 'stoa-repmonths' }, result.months.map(month => h('div', { key: month.key },
      h('div', { className: 'stoa-repdots' }, dots(month.won, 'won', wonLabel), dots(month.lost, 'lost', lostLabel)),
      h('small', { className: 'stoa-eyebrow' }, month.label)))) : null)
}

function RepTiles({ figures }) {
  return h('div', { className: 'stoa-reptiles' }, figures.map(figure => h('div', { key: figure.label, 'data-tone': figure.tone || '' }, h('b', null, figure.text), h('small', null, figure.label))))
}

function RepBody({ result, pb, big, sel, onPick }) {
  if (result.draw === 'rate') return h(RepRate, { result })
  if (result.draw === 'figures') {
    const strip = (result.strip || []).filter(part => part.n > 0), total = strip.reduce((sum, part) => sum + part.n, 0)
    return h('div', null, h(RepTiles, { figures: result.figures || [] }),
      total ? h('div', { className: 'stoa-repstrip', role: 'img', 'aria-label': strip.map(part => part.n + ' ' + part.label).join(', ') },
        strip.map(part => h('i', { key: part.k, className: 'stoa-repsq', 'data-k': part.k, title: part.n + ' ' + part.label, style: { width: Math.min(part.n, 60) * 14 } }))) : null)
  }
  return h('div', null, h(RepBars, { result, pb, big, sel, onPick }),
    (result.figures || []).length ? h('div', { style: { marginTop: 14 } }, h(RepTiles, { figures: result.figures })) : null)
}

const RepSays = ({ says }) => (says && (says[0] || says[1]) ? h('p', { className: 'stoa-repsays' }, h('b', null, says[0]), says[1] ? (says[0] ? ' ' : '') + says[1] : '') : null)

function ReportCard({ card, pb, open }) {
  if (!card.ok) {
    return h('section', { className: 'stoa-repcard' }, h('div', { className: 'stoa-rephead' }, h('h3', { className: 'stoa-eyebrow' }, card.title)),
      h('p', { className: 'stoa-sub' }, 'This one could not be worked out: ' + card.error))
  }
  const wide = card.draw === 'figures' || card.id === 'stages' || (card.legend || []).length > 0
  return h('section', { className: 'stoa-repcard', 'data-wide': wide ? '1' : '0' },
    h('div', { className: 'stoa-rephead' }, h('h3', { className: 'stoa-eyebrow' }, card.title),
      h('button', { type: 'button', className: 'stoa-proplink stoa-sub', title: 'Open it: the ' + pb.terms.deals + ' behind each figure, and how it is made', onClick: () => open(card.id) }, 'Open ›')),
    card.empty ? h('p', { className: 'stoa-sub', style: { margin: 0 } }, card.empty) : h(RepBody, { result: card, pb }),
    card.empty ? null : h(RepLegend, { result: card }),
    h(RepSays, { says: card.says }))
}

/** The few choices a report is made from. A person sets them here with no model involved. */
function RepBuilder({ choices, start, pb, busy, onSave, onCancel, saveLabel }) {
  const spec = (start && start.spec) || { count: 'records', by: 'source', when: 'entered', split: 'none', only: {} }
  const [form, setForm] = useState(() => ({ title: (start && start.title) || '', count: spec.count, by: spec.by, when: spec.when, split: spec.split,
    status: (spec.only || {}).status || '', owner: (spec.only || {}).owner || '', min: (spec.only || {}).min_value ? String((spec.only || {}).min_value) : '' }))
  const set = (key, value) => setForm(now => ({ ...now, [key]: value }))
  const pick = (key, options, label, wide) => h(Field, { label, wide }, h('select', { className: 'stoa-select', value: form[key], onChange: event => set(key, event.target.value) },
    options.map(option => h('option', { key: option[0], value: option[0] }, option[1]))))
  const lostOnly = form.by === 'reason', openOnly = form.when === 'open'
  const save = () => onSave({ title: form.title.trim(), count: form.count, by: form.by, when: form.when, split: openOnly && form.split === 'outcome' ? 'none' : form.split,
    only: { ...(spec.only || {}), status: lostOnly ? 'lost' : form.status, owner: form.owner, min_value: form.min } })
  return h('div', null,
    h('div', { className: 'stoa-repform' },
      h(Field, { label: 'Title', wide: true, value: form.title, placeholder: 'Win rate by owner', maxLength: 80, onChange: event => set('title', event.target.value) }),
      pick('count', choices.count, 'Counts'), pick('by', choices.by, 'Grouped by'), pick('when', choices.when, 'Which ' + pb.terms.deals),
      pick('split', openOnly ? choices.split.filter(option => option[0] !== 'outcome') : choices.split, 'Coloured by'),
      lostOnly ? null : pick('status', openOnly ? choices.status.filter(option => option[0] === '' || option[0] === 'open') : choices.status, 'Only'),
      (choices.owners || []).length > 1 ? pick('owner', [['', 'Anyone']].concat(choices.owners.map(name => [name, name])), 'Only owner') : null,
      h(Field, { label: 'Only worth at least', value: form.min, placeholder: '50k', inputMode: 'decimal', onChange: event => set('min', event.target.value) })),
    h('div', { className: 'stoa-actions', style: { marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' } },
      h(Btn, { kind: 'go', disabled: busy || !form.title.trim(), onClick: save }, saveLabel || 'Save'),
      onCancel ? h(Btn, { kind: 'quiet', onClick: onCancel }, 'Cancel') : null))
}

/** One record's missing source, typed in the report itself. Saved on Enter or on leaving the box; the record then moves to its own bar. */
function SourceBox({ record }) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    const text = value.trim()
    if (!text || busy) return
    setBusy(true)
    await act(record.id, { verb: 'update', source: text })
    setBusy(false)
  }
  return h('input', { className: 'stoa-field', style: { marginTop: 0, minWidth: 130 }, list: 'stoa-rep-sources', 'aria-label': 'Where ' + record.name + ' came from', placeholder: 'Referral, an event…',
    value, disabled: busy, onChange: event => setValue(event.target.value), onBlur: save, onKeyDown: event => { if (event.key === 'Enter') { event.preventDefault(); save() } } })
}

function RecordsBehind({ result, row, pb, openRecord, sources }) {
  const records = row.records || []
  const days = result.unit === 'days'
  // The bar of records with no source is the one place to give them one, without opening each.
  const fill = Boolean(result.spec) && result.spec.by === 'source' && row.key === 'not recorded'
  const save = () => download('stoa-' + fileName(result.title + ' ' + row.label) + '.csv', csvText(
    ['Name', 'Company', cap(pb.terms.group), 'Stage', 'Value', 'Entered', 'Closed', 'Owner', 'Reason'],
    records.map(r => [r.name, r.company, r.group, r.stage, r.value, r.entered, r.closed, r.owner, r.reason])), 'text/csv')
  return h(Section, { title: 'The ' + plural(records.length, pb.terms.deal, pb.terms.deals) + ' behind ' + row.label,
    aside: h(Btn, { kind: 'quiet', onClick: save }, 'Download these') },
  fill ? h('p', { className: 'stoa-sub', style: { margin: '0 0 8px' } }, 'Type where each came from and press Enter. It is saved on the ' + pb.terms.deal + ', which then moves to its own bar; the change can be undone.') : null,
  fill ? h('datalist', { id: 'stoa-rep-sources' }, (sources || []).map(name => h('option', { key: name, value: name }))) : null,
  h('div', { className: 'stoa-repscroll' }, h('table', { className: 'stoa-reptable' },
    h('thead', null, h('tr', null, h('th', null, cap(pb.terms.deal)), h('th', null, 'Stage'), h('th', { 'data-num': '1' }, 'Value'),
      h('th', null, days ? 'In the stage' : 'Entered'), h('th', null, fill ? 'Source' : 'Owner'))),
    h('tbody', null, records.map(r => h('tr', { key: r.id },
      h('td', null, h('button', { type: 'button', className: 'stoa-proplink stoa-name', onClick: () => openRecord(r.id) }, r.name), h('small', null, r.company || r.group)),
      h('td', null, h('i', { 'data-k': r.k || '' }), r.stage, r.reason ? h('small', null, r.reason) : null),
      h('td', { 'data-num': '1' }, money(r.value, pb.currency) || '–'),
      h('td', { 'data-num': days ? '1' : '0' }, days ? r.days + 'd' : shortDate(r.entered)),
      h('td', null, fill ? h(SourceBox, { record: r }) : r.owner || '–')))))))
}

function ReportOpen({ id, state, choices, back, openRecord }) {
  const rep = useValue($rep), pb = state.playbook
  const query = useQuery({ queryKey: ['stoa', 'report', state.pipeline || '', id, rep.period, rep.compare],
    queryFn: () => rest('/reports/' + encodeURIComponent(id) + repQuery(rep)), staleTime: 1500 })
  const [sel, setSel] = useState('')
  const [shape, setShape] = useState('bars')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [words, setWords] = useState('')
  const [removing, setRemoving] = useState(false)
  const result = query.data
  // The first bar with records behind it is picked out, so the page opens showing what a bar is made of.
  useEffect(() => {
    if (!result || sel) return
    const first = (result.rows || []).find(row => row.records && row.records.length)
    if (first && result.draw === 'bars') setSel(first.key)
  }, [Boolean(result), id])
  if (query.error && !result) return h('div', { className: 'stoa-rep' }, h(BackRow, { back, label: 'Insights' }), h('p', { className: 'stoa-sub' }, 'That report is not here any more.'))
  if (!result) return h('div', { className: 'stoa-rep' }, h(BackRow, { back, label: 'Insights' }), h('p', { className: 'stoa-sub' }, 'Working it out…'))
  const row = (result.rows || []).find(item => item.key === sel) || null
  const run = async (body, done) => { setBusy(true); await repAct(result.id, body, done); setBusy(false) }
  const savePage = () => rest('/reports/' + encodeURIComponent(result.id) + '/page' + repQuery(rep))
    .then(file => { download(file.filename, file.html, 'text/html'); host.notify({ kind: 'success', message: 'Saved the report as one web page. It names no ' + pb.terms.deal + ', only the figures.' }) })
    .catch(error => host.notifyError(error, 'Stoa could not save the page'))
  const saveCsv = () => download('stoa-' + fileName(result.title) + '.csv', csvText(result.csv.header, result.csv.rows), 'text/csv')
  const askAbout = () => toChat('Read the Stoa report "' + result.title + '" with gtm_report (action "read", report "' + result.id + '", period "' + rep.period
    + '") and tell me what stands out and what you would do about it.')
  const change = event => {
    event.preventDefault()
    const text = words.trim()
    if (!text) return
    const sent = toChat(result.custom
      ? 'Change the Stoa report "' + result.title + '" like this: "' + text + '". Use gtm_report with action "save" and `replaces` set to "' + result.id + '", then tell me in a line what changed.'
      : 'Make a Stoa report like "' + result.title + '" but: "' + text + '". Use gtm_report with action "save" (a short title, and my words as `asked`), then tell me in a line what it shows.')
    if (sent) { setWords(''); host.notify({ kind: 'info', message: 'Hermes is on it. What it makes shows up here as a draft for you to keep or discard.' }) }
  }
  const views = [['bars', 'Bars'], ['table', 'Table']].concat(result.over && result.over.length > 1 ? [['time', 'Over time']] : [])
  const table = () => h('div', { className: 'stoa-repscroll' }, h('table', { className: 'stoa-reptable' },
    h('thead', null, h('tr', null, result.csv.header.map((name, index) => h('th', { key: index, 'data-num': index ? '1' : '0' }, name)))),
    h('tbody', null, result.csv.rows.map((cells, index) => h('tr', { key: index }, cells.map((cell, at) => h('td', { key: at, 'data-num': at ? '1' : '0' },
      at && result.csv.header[at] === 'Value' ? money(cell, pb.currency) || '–' : cell === '' || cell === null ? '–' : String(cell))))))))
  return h('div', { className: 'stoa-rep' },
    h(BackRow, { back, label: 'Insights' }),
    result.draft ? h('div', { className: 'stoa-repdraft', role: 'status' },
      h('span', null, h('b', null, result.replaces ? 'Hermes made a new version of a report.' : 'Hermes made this report.'),
        result.asked ? ' You asked: “' + result.asked + '”.' : '', ' It is a draft until you keep it.'),
      h('div', null, h(Btn, { kind: 'go', disabled: busy, onClick: () => run({ verb: 'keep' }, out => setRep({ open: (out && out.id) || result.id })) }, result.replaces ? 'Keep it in place of the old one' : 'Keep it'),
        h(Btn, { disabled: busy, onClick: () => run({ verb: 'discard' }, back) }, 'Discard'))) : null,
    h('div', { className: 'stoa-reptitle' },
      h('div', { style: { minWidth: 0 } }, h('div', { className: 'stoa-eyebrow' }, 'Report'), h('h2', null, result.title), h('p', null, result.line),
        h('div', { style: { display: 'flex', gap: 12, marginTop: 6, flexWrap: 'wrap' } },
          result.pinned ? h(Chip, { tone: 'good' }, 'on the dashboard') : null, result.custom && !result.draft ? h(Chip, null, 'made here') : null,
          result.draft ? h(Chip, { tone: 'warn' }, 'draft from Hermes') : null)),
      h('div', null,
        result.period ? h('select', { className: 'stoa-select', 'aria-label': 'Period', value: rep.period, onChange: event => setRep({ period: event.target.value }) },
          choices.periods.map(option => h('option', { key: option[0], value: option[0] }, option[1]))) : null,
        result.draw === 'bars' ? h('div', { className: 'stoa-tabs', style: { margin: 0 }, role: 'group', 'aria-label': 'How it is shown' }, views.map(item =>
          h('button', { type: 'button', key: item[0], className: 'stoa-tab', style: { height: 26, padding: '0 11px', fontSize: 12 }, 'data-on': shape === item[0] ? '1' : '0',
            'aria-pressed': shape === item[0], onClick: () => setShape(item[0]) }, item[1]))) : null,
        result.draft ? null : h(Btn, { disabled: busy, onClick: () => run({ verb: result.pinned ? 'unpin' : 'pin' }) }, result.pinned ? 'Take off the dashboard' : 'Put on the dashboard'),
        h(Menu, { label: 'Download', right: true },
          h(MenuItem, { title: 'As a page', sub: 'One file that opens in any browser and prints. Figures only.', onClick: savePage }),
          h(MenuItem, { title: 'As a spreadsheet', sub: 'The rows of this report, as a CSV.', onClick: saveCsv })))),
    h('div', { className: 'stoa-repopen' },
      h('div', null,
        h(Section, { title: result.draw === 'bars' && result.squares && result.unit === 'records' && shape === 'bars' ? plural(result.total.count, pb.terms.deal, pb.terms.deals) + ' · one square each' : 'What it shows',
          aside: shape === 'bars' || result.draw !== 'bars' ? h(RepLegend, { result }) : null },
        result.empty ? h('p', { className: 'stoa-sub' }, result.empty)
          : result.draw !== 'bars' ? h(RepBody, { result, pb, big: true })
            : shape === 'table' ? table()
              : shape === 'time' ? h(RepBars, { result, pb, big: true, rows: result.over })
                : h(RepBody, { result, pb, big: true, sel, onPick: setSel }),
        h(RepSays, { says: result.says })),
        result.draw === 'rate' && !result.empty ? h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } }, result.rows.filter(item => (item.records || []).length).map(item =>
          h(Btn, { key: item.key, kind: sel === item.key ? 'go' : '', onClick: () => setSel(sel === item.key ? '' : item.key) }, 'The ' + item.count + ' ' + item.label.toLowerCase()))) : null,
        row && row.records && row.records.length && shape !== 'time' ? h(RecordsBehind, { result, row, pb, openRecord, sources: choices.sources_in_use }) : null),
      h('div', null,
        h(Section, { title: 'How this report is made', aside: result.custom && !result.draft && !editing ? h(Btn, { kind: 'quiet', onClick: () => setEditing(true) }, 'Change') : null },
          editing && result.custom ? h(RepBuilder, { choices, start: result, pb, busy, saveLabel: 'Save', onCancel: () => setEditing(false),
            onSave: body => run({ ...body, verb: 'save' }, () => setEditing(false)) })
            : h('dl', { className: 'stoa-repmade' }, (result.made || []).flatMap(line => [h('dt', { key: line[0] + 'k' }, line[0]), h('dd', { key: line[0] + 'v' }, line[1])])
              .concat(result.asked ? [h('dt', { key: 'ak' }, 'Asked as'), h('dd', { key: 'av', style: { color: 'var(--ui-text-secondary)' } }, '“' + result.asked + '”')] : [])),
          h('p', { className: 'stoa-repsays', style: { marginTop: 12 } }, 'Stoa works this out from your desk each time you open it. No model is asked, and nothing is sent anywhere.')),
        result.draft ? null : h(Section, { title: result.custom ? 'Change it in words' : 'Ask for one like it' },
          h('form', { onSubmit: change },
            h('textarea', { className: 'stoa-field', style: { height: 'auto', padding: '7px 8px', fontFamily: 'var(--stoa-mono)', lineHeight: 1.5, resize: 'vertical' }, rows: 3, value: words,
              'aria-label': result.custom ? 'How to change this report' : 'What the new report should show', placeholder: 'Split it by owner. Or: only ' + pb.terms.deals + ' over 50k.', onChange: event => setWords(event.target.value) }),
            h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between', marginTop: 8 } },
              h('span', { className: 'stoa-sub', style: { flex: '1 1 160px' } }, 'This one goes to Hermes. What it makes waits here as a draft: you keep it or discard it.'),
              h(Btn, { type: 'submit', disabled: !words.trim() }, result.custom ? 'Change' : 'Make it')))),
        h(Section, { title: 'More' },
          h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8 } },
            h(Btn, { onClick: askAbout, title: 'Sends these figures to Hermes, in the talk box below' }, 'Ask Hermes about it'),
            result.custom && !result.draft && !removing ? h(Btn, { disabled: busy, onClick: () => setRemoving(true) }, 'Remove this report') : null,
            removing ? h(Btn, { disabled: busy, onClick: () => run({ verb: 'remove' }, back) }, 'Yes, remove it') : null,
            removing ? h(Btn, { kind: 'quiet', onClick: () => setRemoving(false) }, 'Keep it') : null),
          removing ? h('p', { className: 'stoa-sub', style: { margin: '8px 0 0' } }, 'Only the report goes. No ' + pb.terms.deal + ' is touched.') : null))))
}

function SparklineSvg({ points, color, invertGood }) {
  const clean = (Array.isArray(points) ? points : []).filter(Number.isFinite)
  if (clean.length < 2) return null
  const w = 58, h_ = 20, padX = 2.5, padY = 3
  const minV = Math.min(...clean), maxV = Math.max(...clean), flat = maxV === minV, span = Math.max(maxV - minV, 1)
  const coords = clean.map((v, idx) => {
    const x = padX + (idx / (clean.length - 1)) * (w - padX * 2)
    const norm = (v - minV) / span
    const y = flat ? (h_ / 2) : (invertGood ? (padY + norm * (h_ - padY * 2)) : (h_ - padY - norm * (h_ - padY * 2)))
    return { x, y }
  })
  const lineD = coords.map((pt, idx) => (idx === 0 ? 'M' : 'L') + pt.x.toFixed(1) + ' ' + pt.y.toFixed(1)).join(' ')
  const areaD = lineD + ' L' + coords[coords.length - 1].x.toFixed(1) + ' ' + h_ + ' L' + coords[0].x.toFixed(1) + ' ' + h_ + ' Z'
  const last = coords[coords.length - 1]
  const safeColor = color || 'var(--stoa-accent)'
  return h('svg', { className: 'stoa-spark-svg', viewBox: '0 0 ' + w + ' ' + h_, 'aria-hidden': true },
    h('path', { d: areaD, fill: safeColor, fillOpacity: 0.12, stroke: 'none' }),
    h('path', { d: lineD, fill: 'none', stroke: safeColor, strokeWidth: 1.65, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    h('circle', { cx: last.x.toFixed(1), cy: last.y.toFixed(1), r: 2.2, fill: safeColor }))
}

function buildFallbackRhythm(activity) {
  const days = []
  const now = new Date()
  const map = new Map()
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
    const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
    const item = { day: key, short: String(d.getDate()), label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), calls: 0, emails: 0, approvals: 0, total: 0 }
    days.push(item)
    map.set(key, item)
  }
  for (const a of (activity || [])) {
    if (a.undone || a.kind === 'undo') continue
    const raw = String(a.at || '')
    let key = ''
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      key = raw
    } else {
      const dt = new Date(raw)
      key = !isNaN(dt)
        ? dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0')
        : raw.slice(0, 10)
    }
    const bucket = map.get(key)
    if (!bucket) continue
    if (a.kind === 'call' || a.kind === 'meeting') bucket.calls += 1
    else if (a.kind === 'email' || a.kind === 'note') bucket.emails += 1
    else bucket.approvals += 1
    bucket.total += 1
  }
  return days
}

function ReportsInsights({ state, data }) {
  const [hoverDay, setHoverDay] = useState(null)
  const [selectedDay, setSelectedDay] = useState(null)
  const pb = state.playbook, totals = state.totals || {}, deals = state.deals || []
  const hideFees = noFees(state)
  const cards = data.cards || []
  const byId = new Map(cards.map(c => [c.id, c]))
  const winCard = byId.get('winrate'), timeCard = byId.get('time'), stagesCard = byId.get('stages'), hermesCard = byId.get('hermes')

  // What the open pipeline came to at the end of each of the last weeks. The desk reads it off its ledger (every
  // change to an amount, a stage or a record is kept there), so it is what was on the desk then, not a guess from
  // where records stand today. A desk younger than two weeks has no line yet.
  const history = Array.isArray(data.history) ? data.history : []
  const pipeTrend = history.length >= 2 ? history.map(point => (hideFees ? point.open : point.value) || 0) : null
  const pipeWeeks = history.length - 1
  const pipeDelta = pipeTrend && pipeTrend[0] > 0 ? Math.round(((pipeTrend[pipeTrend.length - 1] - pipeTrend[0]) / pipeTrend[0]) * 100) : null
  // Six weeks of what closed, from the day each record was won or lost.
  const nowMs = Date.now(), weekMs = 7 * 864e5
  const wonTrend = [], weeklyWin = []
  for (let w = 5; w >= 0; w--) {
    const endMs = nowMs - w * weekMs
    const startMs = endMs - weekMs
    let wonSum = 0, closedWon = 0, closedLost = 0
    for (const d of deals) {
      const sMs = Date.parse(d.stage_at || d.updated_at || '') || 0
      if (!((w === 5 ? sMs >= startMs : sMs > startMs) && sMs <= endMs)) continue
      if (d.status === 'won') { wonSum += hideFees ? 1 : (d.value || 0); closedWon += 1 }
      else if (d.status === 'lost') { closedLost += 1 }
    }
    wonTrend.push(wonSum)
    if (closedWon + closedLost > 0) weeklyWin.push(Math.round((100 * closedWon) / (closedWon + closedLost)))
  }
  const cash = state.cash

  const winMonths = (winCard && winCard.months) || []
  const winSeries = (winCard && winCard.figure)
    ? (winMonths.length >= 2
        ? winMonths.slice(-6).map(m => { const tot = (m.won || 0) + (m.lost || 0); return tot ? Math.round((100 * m.won) / tot) : 0 })
        : (weeklyWin.length >= 2 ? weeklyWin : null))
    : null

  const timeRows = (timeCard && timeCard.rows) || []
  const avgStageDays = (() => {
    const withCount = timeRows.filter(r => r.n !== null && r.n !== undefined && r.count > 0)
    if (withCount.length) {
      const totCnt = withCount.reduce((s, r) => s + r.count, 0)
      return totCnt ? Math.round(withCount.reduce((s, r) => s + r.n * r.count, 0) / totCnt) : 0
    }
    const openDays = deals.filter(d => d.status === 'open').map(d => daysSince(d.stage_at)).filter(v => v !== null)
    return openDays.length ? Math.round(openDays.reduce((s, v) => s + v, 0) / openDays.length) : 0
  })()
  const timeSeries = timeRows
    .filter(r => r.n !== null && r.n !== undefined && r.count > 0)
    .map(r => Math.max(0, Math.round(r.n)))
  const dealStagePace = timeSeries.length >= 2
    ? timeSeries
    : (pb.stages || []).map(st => {
        const ds = deals.filter(d => d.status === 'open' && d.stage === st.id).map(d => daysSince(d.stage_at)).filter(v => v !== null)
        return ds.length ? Math.round(ds.reduce((s, v) => s + v, 0) / ds.length) : null
      }).filter(v => v !== null)
  const paceSeries = dealStagePace.length >= 2 ? dealStagePace : null

  // Narrative read-back
  const saysPts = [stagesCard, winCard, timeCard, hermesCard]
    .filter(c => c && c.ok && Array.isArray(c.says) && (c.says[0] || c.says[1]))
    .map(c => [c.says[0], c.says[1]].filter(Boolean).join(' '))
    .slice(0, 3)
  const lead = (stagesCard && stagesCard.says && stagesCard.says[0])
    || (totals.open ? 'Pipeline holds ' + plural(totals.open, 'open ' + pb.terms.deal, 'open ' + pb.terms.deals) + (!hideFees && totals.open_value ? ' totaling ' + money(totals.open_value, pb.currency) : '') + '.' : 'Desk overview ready.')

  // 14-day rhythm
  const rhythm = (Array.isArray(data.rhythm) && data.rhythm.length) ? data.rhythm : buildFallbackRhythm(state.activity)
  const totalCaptured = rhythm.reduce((s, d) => s + (d.total || 0), 0)
  const maxDayTotal = Math.max(1, ...rhythm.map(d => d.total || 0))
  const defaultIdx = Math.max(0, rhythm.length - 1)
  const activeIdx = hoverDay !== null ? hoverDay : (selectedDay !== null && rhythm[selectedDay] ? selectedDay : defaultIdx)
  const activeDay = rhythm[activeIdx] || null

  return h('div', null,
    h('div', { className: 'stoa-repreadback', 'aria-label': 'Journal Read-back' },
      h('div', { className: 'stoa-eyebrow', style: { marginBottom: 6 } }, 'Journal Read-back'),
      h('p', { className: 'stoa-repreadback-lead' }, lead),
      h('p', { className: 'stoa-repreadback-body' },
        'Active pipeline stands at ', h('strong', null, !hideFees && totals.open_value ? money(totals.open_value, pb.currency) : plural(totals.open || 0, pb.terms.deal, pb.terms.deals)),
        !hideFees && cash && cash.forecast ? [' (', h('strong', { key: 'w' }, moneyOrZero(cash.forecast.weighted, pb.currency)), ' weighted)'] : null,
        !hideFees && cash && cash.strip ? [', with ', h('strong', { key: 'c' }, moneyOrZero(cash.strip.collected_month.value, pb.currency)), ' collected this month',
          cash.strip.overdue.value ? [' and ', h('strong', { key: 'o', style: { color: 'var(--ui-red-text, var(--ui-red))' } }, money(cash.strip.overdue.value, pb.currency)), ' overdue'] : ''] : null,
        '. ',
        totals.stale ? plural(totals.stale, pb.terms.deal, pb.terms.deals) + ' gone quiet.' : 'No stalled ' + pb.terms.deals + ' right now.'),
      saysPts.length ? h('ul', { className: 'stoa-repreadback-pts' }, saysPts.map((pt, idx) => h('li', { key: idx }, pt))) : null),
    h('div', { className: 'stoa-repstats', 'aria-label': 'Key performance indicators' },
      h('div', { className: 'stoa-repstat' },
        h('div', { className: 'stoa-repstat-lbl' }, !hideFees ? 'Active Pipeline' : 'Open ' + cap(pb.terms.deals)),
        h('div', { className: 'stoa-repstat-val' }, !hideFees ? moneyOrZero(totals.open_value, pb.currency) : String(totals.open || 0)),
        h('div', { className: 'stoa-repstat-foot' },
          pipeDelta !== null
            ? h('span', { className: 'stoa-repstat-sub', 'data-tone': pipeDelta >= 0 ? 'good' : '', title: 'Against what was open ' + plural(pipeWeeks, 'week', 'weeks') + ' ago, from the desk\'s ledger' },
                (pipeDelta >= 0 ? '+' : '') + pipeDelta + '% · ' + pipeWeeks + ' wk')
            : h('span', { className: 'stoa-repstat-sub' }, plural(totals.open || 0, 'open ' + pb.terms.deal, 'open ' + pb.terms.deals)),
          h(SparklineSvg, { points: pipeTrend, color: 'var(--stoa-accent)', invertGood: false }))),
      h('div', { className: 'stoa-repstat' },
        h('div', { className: 'stoa-repstat-lbl' }, !hideFees && cash ? 'Collected (Month)' : cap(pb.won.label)),
        h('div', { className: 'stoa-repstat-val' }, !hideFees && cash ? moneyOrZero(cash.strip.collected_month.value, pb.currency) : (!hideFees ? moneyOrZero(totals.won_value, pb.currency) : String(totals.won || 0))),
        h('div', { className: 'stoa-repstat-foot' },
          h('span', { className: 'stoa-repstat-sub' }, !hideFees && totals.won_value ? money(totals.won_value, pb.currency) + ' won total' : (totals.won || 0) + ' ' + pb.won.label.toLowerCase()),
          h(SparklineSvg, { points: wonTrend, color: 'var(--ui-green-bright, #34C759)', invertGood: false }))),
      h('div', { className: 'stoa-repstat' },
        h('div', { className: 'stoa-repstat-lbl' }, winCard && winCard.figure ? 'Win Rate' : 'Weighted Forecast'),
        h('div', { className: 'stoa-repstat-val' }, winCard && winCard.figure ? winCard.figure.text : (!hideFees && cash && cash.forecast ? moneyOrZero(cash.forecast.weighted, pb.currency) : String(totals.open || 0))),
        h('div', { className: 'stoa-repstat-foot' },
          h('span', { className: 'stoa-repstat-sub', 'data-tone': winCard && winCard.figure && winCard.figure.up ? 'good' : '' },
            (winCard && winCard.figure && (winCard.figure.change || winCard.figure.label)) || 'Live forecast'),
          h(SparklineSvg, { points: winSeries, color: 'var(--stoa-accent)', invertGood: false }))),
      h('div', { className: 'stoa-repstat' },
        h('div', { className: 'stoa-repstat-lbl' }, 'Stage Pace'),
        h('div', { className: 'stoa-repstat-val' }, avgStageDays + 'd avg'),
        h('div', { className: 'stoa-repstat-foot' },
          h('span', { className: 'stoa-repstat-sub', 'data-tone': totals.stale === 0 ? 'good' : '' }, totals.stale ? totals.stale + ' quiet' : 'All on pace'),
          h(SparklineSvg, { points: paceSeries, color: 'var(--ui-green-bright, #34C759)', invertGood: true })))),
    h('div', { className: 'stoa-reprhythm', role: 'region', 'aria-label': '14-Day Activity Rhythm' },
      h('div', { className: 'stoa-reprhythm-head' },
        h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 8 } },
          h('span', { className: 'stoa-eyebrow' }, '14-Day Activity Rhythm'),
          h('span', { className: 'stoa-num' }, totalCaptured + ' logged')),
        h('div', { className: 'stoa-reprhythm-keys' },
          h('span', null, h('span', { className: 'stoa-reprhythm-sw', 'data-k': 'calls' }), 'Calls & meetings'),
          h('span', null, h('span', { className: 'stoa-reprhythm-sw', 'data-k': 'emails' }), 'Emails & notes'),
          h('span', null, h('span', { className: 'stoa-reprhythm-sw', 'data-k': 'approvals' }), 'Stages & updates'))),
      h('div', { className: 'stoa-reprhythm-grid', onMouseLeave: () => setHoverDay(null) },
        rhythm.map((d, idx) => {
          const maxBarH = 44
          const callH = d.calls > 0 ? Math.max(3, Math.round((d.calls / maxDayTotal) * maxBarH)) : 0
          const emailH = d.emails > 0 ? Math.max(3, Math.round((d.emails / maxDayTotal) * maxBarH)) : 0
          const appH = d.approvals > 0 ? Math.max(3, Math.round((d.approvals / maxDayTotal) * maxBarH)) : 0
          const isAct = idx === activeIdx
          return h('button', { key: d.day, type: 'button', className: 'stoa-reprhythm-day', 'data-rhythm-day': d.day, 'data-on': isAct ? '1' : '0',
            'aria-pressed': isAct, 'aria-label': d.label + ': ' + d.total + ' activities',
            onMouseEnter: () => setHoverDay(idx), onFocus: () => setHoverDay(idx), onBlur: () => setHoverDay(null),
            onClick: () => setSelectedDay(idx) },
          h('div', { className: 'stoa-reprhythm-stack' },
            callH > 0 ? h('span', { className: 'stoa-reprhythm-seg', 'data-k': 'calls', style: { height: callH } }) : null,
            emailH > 0 ? h('span', { className: 'stoa-reprhythm-seg', 'data-k': 'emails', style: { height: emailH } }) : null,
            appH > 0 ? h('span', { className: 'stoa-reprhythm-seg', 'data-k': 'approvals', style: { height: appH } }) : null),
          h('span', { className: 'stoa-reprhythm-num' }, d.short))
        })),
      activeDay ? h('div', { className: 'stoa-reprhythm-detail', 'aria-live': 'polite' },
        h('span', null, h('b', null, activeDay.label), ' · ', activeDay.calls, ' calls · ', activeDay.emails, ' emails & notes · ', activeDay.approvals, ' moves & updates'),
        h('span', { className: 'stoa-sub' }, activeDay.total ? activeDay.total + ' total' : 'No logged activity')) : null))
}

function Reports({ state, openRecord }) {
  const rep = useValue($rep), pb = state.playbook
  const query = useQuery({ queryKey: ['stoa', 'reports', state.pipeline || '', rep.period, rep.compare], queryFn: () => rest('/reports' + repQuery(rep)), refetchInterval: 20000, staleTime: 1500 })
  const [busy, setBusy] = useState(false)
  const [ask, setAsk] = useState('')
  const [tourBusy, setTourBusy] = useState(false)
  const csvPicker = useRef(null)
  const data = query.data
  // A draft that was not there a moment ago (Hermes has just made it) is the one to show.
  const draftIds = data ? data.reports.filter(item => item.draft).map(item => item.id).join('|') : null
  const known = useRef(null)
  useEffect(() => {
    if (draftIds === null) return
    const ids = draftIds ? draftIds.split('|') : []
    if (known.current) { const fresh = ids.find(id => !known.current.includes(id)); if (fresh) setRep({ open: fresh, making: false }) }
    known.current = ids
  }, [draftIds])
  // Another pipeline has its own reports: one opened here does not follow you there.
  const pipe = state.pipeline || ''
  const lastPipe = useRef(pipe)
  useEffect(() => { if (lastPipe.current !== pipe) { lastPipe.current = pipe; setRep({ open: '', making: false }) } }, [pipe])
  if (!data) return h('div', { className: 'stoa-rep' }, h('p', { className: 'stoa-sub' }, query.error ? 'The reports could not be loaded. Restart Hermes if you have just updated Stoa.' : 'Working them out…'))
  if (rep.open && data.reports.some(item => item.id === rep.open)) {
    return h(ReportOpen, { key: rep.open, id: rep.open, state, choices: data.choices, back: () => setRep({ open: '' }), openRecord })
  }
  const open = id => setRep({ open: id, making: false })
  const drafts = data.reports.filter(item => item.draft)
  const savePage = () => rest('/reports/page' + repQuery(rep))
    .then(file => { download(file.filename, file.html, 'text/html'); host.notify({ kind: 'success', message: 'Saved the dashboard as one web page. It names no ' + pb.terms.deal + ', only the figures.' }) })
    .catch(error => host.notifyError(error, 'Stoa could not save the page'))
  const make = async body => {
    setBusy(true)
    try {
      const out = await rest('/reports', { method: 'POST', body })
      if (out && out.ok === false) host.notify({ kind: 'warning', message: out.error || 'That could not be saved.' })
      else { refresh(); await query.refetch(); setRep({ open: out.id, making: false }) }
    } catch (error) {
      host.notifyError(error, 'Stoa could not save the report')
    }
    setBusy(false)
  }
  const send = event => {
    event.preventDefault()
    const text = ask.trim()
    if (!text) return
    const sent = toChat('Make a report on the Stoa desk for this: "' + text + '". Use gtm_report with action "save" (give it a short title, and pass my words as `asked`), then tell me in a line what it shows.')
    if (sent) { setAsk(''); host.notify({ kind: 'info', message: 'Hermes is on it. The report shows up here as a draft for you to keep or discard.' }) }
  }
  const hints = ['Value of open ' + pb.terms.deals + ' by owner', 'Lost ' + pb.terms.deals + ' by stage', 'New ' + pb.terms.deals + ' each month, and how they ended']
  const isEmpty = !state.deals.length && !state.tour
  const startSample = () => {
    if (tourBusy) return
    setTourBusy(true)
    tour('start', '').finally(() => setTourBusy(false))
  }
  return h('div', { className: 'stoa-rep' },
    h('input', { ref: csvPicker, type: 'file', hidden: true, accept: '.csv,.tsv,text/csv', onChange: event => { const file = event.target.files && event.target.files[0]; event.target.value = ''; if (file) takeFile(file) } }),
    h('div', { className: 'stoa-repbar' },
      h('div', null,
        h('select', { className: 'stoa-select', 'aria-label': 'Period', value: rep.period, onChange: event => setRep({ period: event.target.value }) },
          data.choices.periods.map(option => h('option', { key: option[0], value: option[0] }, option[1]))),
        data.period.before ? h(Btn, { kind: rep.compare ? 'go' : '', 'aria-pressed': rep.compare, title: 'Set each figure against the same stretch of time before it', onClick: () => setRep({ compare: !rep.compare }) },
          'Against ' + data.period.before) : null),
      h('div', null,
        h(Btn, { onClick: savePage, title: 'The dashboard as one web page: figures only, no ' + pb.terms.deal + ' is named' }, 'Download'),
        h(Btn, { onClick: () => setRep({ making: !rep.making }) }, '+  New report'))),
    isEmpty ? h('div', { className: 'stoa-box', style: { marginBottom: 14 } },
      h('div', { className: 'stoa-name' }, 'No ' + pb.terms.deals + ' to report on yet'),
      h('p', { className: 'stoa-sub', style: { margin: '4px 0 0' } }, 'Reports calculate automatically from your desk with no model calls. Add your first ' + pb.terms.deal + ', import a CSV, or explore sample data.'),
      h('div', { className: 'stoa-btns', style: { marginTop: 10 } },
        h(Btn, { kind: 'primary', onClick: () => $createModal.set({ kind: 'deal', at: Date.now() }) }, 'Add first ' + pb.terms.deal),
        h(Btn, { onClick: () => csvPicker.current && csvPicker.current.click() }, 'Import CSV'),
        h(Btn, { disabled: tourBusy, onClick: startSample }, tourBusy ? 'Loading…' : 'Try sample data'))) : null,
    drafts.length ? h('div', { className: 'stoa-repdraft', role: 'status' },
      h('span', null, h('b', null, drafts.length === 1 ? 'Hermes made a report: ' + drafts[0].title + '.' : 'Hermes made ' + drafts.length + ' reports.'), ' A draft until you keep it.'),
      h('div', null, drafts.slice(0, 3).map(item => h(Btn, { key: item.id, kind: 'go', onClick: () => open(item.id) }, drafts.length === 1 ? 'Look at it' : item.title)))) : null,
    rep.making ? h('section', { className: 'stoa-box', style: { marginBottom: 14 } },
      h('div', { className: 'stoa-rephead', style: { marginBottom: 10 } }, h('h3', { className: 'stoa-eyebrow' }, 'A new report'),
        h('span', { className: 'stoa-sub' }, 'Made here from a few choices. No model involved.')),
      h(RepBuilder, { choices: data.choices, pb, busy, saveLabel: 'Make it', onSave: make, onCancel: () => setRep({ making: false }) })) : null,
    rep.list
      ? h('div', { className: 'stoa-replist' }, data.reports.map(item => h('div', { key: item.id, className: 'stoa-repitem' },
        h('div', null, h('button', { type: 'button', className: 'stoa-proplink stoa-name', onClick: () => open(item.id) }, item.title), h('span', { className: 'stoa-sub' }, item.line)),
        h('div', null,
          item.draft ? h(Chip, { tone: 'warn' }, 'draft from Hermes') : item.custom ? h(Chip, null, 'made here') : null,
          item.draft ? null : h(Btn, { kind: 'quiet', onClick: () => repAct(item.id, { verb: item.pinned ? 'unpin' : 'pin' }) }, item.pinned ? 'Take off the dashboard' : 'Put on the dashboard'),
          item.pinned && !item.draft ? h(Btn, { kind: 'quiet', title: 'Move it earlier on the dashboard', 'aria-label': 'Move ' + item.title + ' earlier', onClick: () => repAct(item.id, { verb: 'up' }) }, '↑') : null,
          item.pinned && !item.draft ? h(Btn, { kind: 'quiet', title: 'Move it later on the dashboard', 'aria-label': 'Move ' + item.title + ' later', onClick: () => repAct(item.id, { verb: 'down' }) }, '↓') : null,
          h(Btn, { onClick: () => open(item.id) }, 'Open')))))
      : [h(ReportsInsights, { key: 'insights', state, data }),
        data.cards.length
          ? h('div', { key: 'grid', className: 'stoa-repgrid' }, data.cards.map(card => h(ReportCard, { key: card.id, card, pb, open })))
          : h('p', { key: 'empty', className: 'stoa-sub' }, 'Nothing is on the dashboard. Put a report on it from All reports.')],
    h('div', { className: 'stoa-repask' },
      h('label', { className: 'stoa-eyebrow', htmlFor: 'stoa-repask' }, 'Ask for a report'),
      h('form', { onSubmit: send },
        h('input', { id: 'stoa-repask', className: 'stoa-field', value: ask, placeholder: 'Win rate by owner this quarter', onChange: event => setAsk(event.target.value) }),
        h(Btn, { type: 'submit', disabled: !ask.trim() }, 'Make it')),
      h('div', { className: 'stoa-repchips' }, hints.map(text => h(Btn, { key: text, onClick: () => setAsk(text) }, text))),
      h('p', { className: 'stoa-sub', style: { margin: 0, maxWidth: '76ch' } }, 'Hermes turns the words into a saved report, once, and it waits as a draft for you to keep. After that Stoa works it out from your desk each time you open it: no model call, nothing sent anywhere.')))
}
