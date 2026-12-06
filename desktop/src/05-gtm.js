const GTM = (() => {
// Motions: the campaigns and ideas that carry the go-to-market.
//
// A motion is a play to break into a market (an outbound push, an event, digital ads…). It is aimed at a market map
// or some of its segments, and it is judged by what it brought into the pipeline. Everything about motions is this
// app's own (stoadesk/motions.py); the GTM tab (gtm.js) draws this view beside the market maps.
//
// It is drawn inside the Stoa page, so it uses the page's own classes (stoa-box, stoa-btn, stoa-eyebrow…) for the
// plain parts and its own (sd-mo-…, in gtm.css) for the rest.

// What the GTM tab is showing. These are shared, so the map can open a motion and a motion can open its map.
const $gtmView = atom('maps')                 // set from what was pinned when the page starts (register)
const $motionOpen = atom('')             // the motion that is open, by id
const $motionAsk = atom('')              // a motion asked for from elsewhere (its map, the search box): opened once the Motions view is up
const $motionDraft = atom(null)          // a new motion being started: { market } when it was started from a map

const KEY = ['stoa', 'gtm', 'motions']        // under ['stoa']: the page's refresh reaches it
const again = () => queryClient.invalidateQueries({ queryKey: KEY })

const today = () => new Date().toLocaleDateString('en-CA')

/** Money as the rest of the desk writes it: $1,200 · $129k · $2.5M. */
function gtmMoney(value, currency) {
  const amount = Number(value || 0)
  if (!amount) return '—'
  let sign = '$'
  try { sign = new Intl.NumberFormat(undefined, { style: 'currency', currency: currency || 'USD', maximumFractionDigits: 0 }).formatToParts(0).find(part => part.type === 'currency').value } catch { /* an unknown currency: the plain sign */ }
  const short = (number, unit) => sign + (number >= 100 ? Math.round(number) : Math.round(number * 10) / 10) + unit
  if (amount >= 1e6) return short(amount / 1e6, 'M')
  if (amount >= 1e4) return short(amount / 1e3, 'k')
  return sign + Math.round(amount).toLocaleString()
}
const count = value => (value ? Number(value).toLocaleString() : '—')
const times = value => (value ? (value >= 10 ? Math.round(value) : value) + '×' : '—')
const days = motion => [motion.start_on, motion.end_on].filter(Boolean).map(day => new Date(day + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })).join(' – ')
const aimedAt = motion => (motion.market_name ? (motion.segments.length ? motion.segments.join(', ') : 'All of ' + motion.market_name) : 'No map yet')

const usePath = () => (path => path)        // motions belong to the whole desk: the same whichever pipeline is showing
// The desk's routes, as the app named them: the app's own words are kept beside them so the two stay easy to compare.
const api = (path, options) => rest(path.replace(/^\/app/, ''), options)

function Figure({ label, value, sub, tone }) {
  return h('div', { className: 'sd-m-fig' }, h('div', { className: 'stoa-eyebrow' }, label), h('b', { 'data-tone': tone || '' }, value), sub ? h('small', null, sub) : null)
}

// -- the form for a new motion, or to change one -----------------------------------------------------------------
function MotionForm({ data, motion, preset, path, done }) {
  const [form, setForm] = useState(() => ({ name: '', kind: 'outbound', status: 'idea', goal: '', market: (preset && preset.market) || (data.maps[0] || {}).key || '', segments: [], owner: '', start_on: '', end_on: '', budget: '',
    ...(motion ? { ...motion, market: motion.market_key || '', budget: motion.budget || '' } : {}), tags: motion ? (motion.tags || []).join(', ') : '' }))
  const [busy, setBusy] = useState(false)
  const set = patch => setForm(now => ({ ...now, ...patch }))
  const map = data.maps.find(one => one.key === form.market)
  const toggle = name => set({ segments: form.segments.includes(name) ? form.segments.filter(each => each !== name) : form.segments.concat([name]) })
  const save = async () => {
    setBusy(true)
    const body = { name: form.name, kind: form.kind, status: form.status, goal: form.goal, market: form.market, segments: form.market ? form.segments : [], owner: form.owner,
      start_on: form.start_on, end_on: form.end_on, budget: Number(form.budget) || 0, tags: form.tags.split(',').map(word => word.trim()).filter(Boolean) }
    try {
      const saved = await api(path(motion ? '/app/motions/' + motion.id : '/app/motions'), { method: 'POST', body })
      again()
      done(saved.id)
    } catch (error) { host.notifyError(error, 'Not saved') }
    setBusy(false)
  }
  const field = (label, props, wide) => h('label', { 'data-wide': wide ? '1' : '0' }, h('small', { className: 'stoa-eyebrow' }, label), h('input', { className: 'stoa-field', ...props }))
  const pick = (label, value, options, onChange) => h('label', null, h('small', { className: 'stoa-eyebrow' }, label),
    h('select', { className: 'stoa-field', value, onChange: event => onChange(event.target.value) }, options.map(([id, text]) => h('option', { key: id, value: id }, text))))
  return h('div', { className: 'stoa-box sd-m-form' },
    h('div', { className: 'stoa-eyebrow' }, motion ? 'Change this motion' : 'A new motion'),
    h('div', { className: 'stoa-form' },
      field('What is it called?', { value: form.name, autoFocus: true, placeholder: 'Outbound to neobanks, Fraud summit dinner…', onChange: event => set({ name: event.target.value }) }, true),
      pick('Kind', form.kind, Object.entries(data.kinds), kind => set({ kind })),
      pick('Where it stands', form.status, Object.entries(data.statuses), status => set({ status })),
      pick('Aimed at', form.market, [['', 'No market map']].concat(data.maps.map(one => [one.key, one.name + (one.pipeline_name ? '  ·  ' + one.pipeline_name : '')])), market => set({ market, segments: [] })),
      field('Owner', { value: form.owner, onChange: event => set({ owner: event.target.value }) }),
      map && map.segments.length ? h('label', { 'data-wide': '1' }, h('small', { className: 'stoa-eyebrow' }, 'Which segments? None ticked means the whole map'),
        h('div', { className: 'sd-m-segs' }, map.segments.map(segment => h('button', { type: 'button', key: segment.name, className: 'stoa-btn', 'aria-pressed': form.segments.includes(segment.name),
          'data-on': form.segments.includes(segment.name) ? '1' : '0', onClick: () => toggle(segment.name) }, segment.name, h('small', null, ' ' + segment.companies))))) : null,
      h('label', { 'data-wide': '1' }, h('small', { className: 'stoa-eyebrow' }, 'What is it for, and why should it work?'),
        h('textarea', { className: 'stoa-field sd-m-area', rows: 2, value: form.goal, placeholder: 'What on the map led to it, and what you expect back.', onChange: event => set({ goal: event.target.value }) })),
      h('label', { 'data-wide': '1' }, h('small', { className: 'stoa-eyebrow' }, 'Words to watch for, besides its name'),
        h('input', { className: 'stoa-field', value: form.tags, placeholder: 'A campaign code, the event\'s name… separated by commas', onChange: event => set({ tags: event.target.value }) }),
        h('small', { className: 'stoa-sub', style: { display: 'block', marginTop: 4 } }, 'Stoa credits a record to this motion when its Source or a note on it mentions one of these.')),
      field('Starts', { type: 'date', value: form.start_on, onChange: event => set({ start_on: event.target.value }) }),
      field('Ends', { type: 'date', value: form.end_on, onChange: event => set({ end_on: event.target.value }) }),
      field('Budget (' + data.currency + ')', { type: 'number', min: 0, step: 'any', value: form.budget, onChange: event => set({ budget: event.target.value }) })),
    h('div', { className: 'stoa-btns' },
      h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'primary', disabled: busy || !form.name.trim(), onClick: save }, motion ? 'Save' : 'Add the motion'),
      h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'quiet', onClick: () => done('') }, 'Cancel')))
}

// -- one motion, opened ---------------------------------------------------------------------------------------------
function Results({ motion, data, path, set }) {
  const [row, setRow] = useState({ metric: 'spend', value: '', on: today(), note: '' })
  const post = async body => {
    try { set(await api(path('/app/motions/' + motion.id + '/results'), { method: 'POST', body })); again() } catch (error) { host.notifyError(error, 'Not saved') }
  }
  const add = async () => { await post({ metric: row.metric, value: Number(row.value), on: row.on, note: row.note }); setRow({ ...row, value: '', note: '' }) }
  const label = metric => data.metrics[metric] || metric
  const shown = entry => (entry.metric === 'spend' ? gtmMoney(entry.value, data.currency) : Number(entry.value).toLocaleString())
  const list = motion.impact.results || []
  return h('div', { className: 'stoa-box' },
    h('div', { className: 'stoa-eyebrow' }, 'Results, as it runs'),
    h('div', { className: 'sd-m-addrow' },
      h('select', { className: 'stoa-field', value: row.metric, 'aria-label': 'What the number is', onChange: event => setRow({ ...row, metric: event.target.value }) },
        Object.entries(data.metrics).map(([id, text]) => h('option', { key: id, value: id }, text))),
      h('input', { className: 'stoa-field', type: 'number', step: 'any', placeholder: row.metric === 'spend' ? 'Amount' : 'How many', value: row.value, 'aria-label': 'The number',
        onChange: event => setRow({ ...row, value: event.target.value }), onKeyDown: event => { if (event.key === 'Enter' && row.value !== '') add() } }),
      h('input', { className: 'stoa-field', type: 'date', value: row.on, 'aria-label': 'The day it is for', onChange: event => setRow({ ...row, on: event.target.value }) }),
      h('input', { className: 'stoa-field', placeholder: 'A few words (optional)', value: row.note, 'aria-label': 'Note', onChange: event => setRow({ ...row, note: event.target.value }) }),
      h('button', { type: 'button', className: 'stoa-btn', disabled: row.value === '', onClick: add }, 'Log')),
    list.length ? list.map(entry => h('div', { key: entry.id, className: 'sd-m-line' },
      h('span', { className: 'stoa-num' }, entry.on_date.slice(5)), h('span', { className: 'stoa-grow' }, label(entry.metric), entry.note ? h('span', { className: 'stoa-sub' }, '  ' + entry.note) : null),
      h('b', { className: 'stoa-num' }, shown(entry)),
      h('button', { type: 'button', className: 'sd-m-x', title: 'Remove this entry', 'aria-label': 'Remove this entry', onClick: () => post({ remove: entry.id }) }, '×')))
      : h('p', { className: 'stoa-sub', style: { margin: '10px 0 0' } }, 'Nothing logged yet. Log what you spend, how many people it reaches, who answers and the meetings that come of it.'))
}

function Records({ motion, state, data, path, set, open }) {
  const [who, setWho] = useState('')
  const post = async body => {
    try { set(await api(path('/app/motions/' + motion.id + '/records'), { method: 'POST', body })); again(); setWho('') } catch (error) { host.notifyError(error, 'Not saved') }
  }
  const impact = motion.impact, records = impact.records || [], aside = impact.aside || []
  const names = [...new Set((state.deals || []).map(deal => deal.name).filter(Boolean))].sort()
  const one = (data.terms && data.terms.deal) || 'record', many = (data.terms && data.terms.deals) || 'records'
  return h('div', { className: 'stoa-box' },
    h('div', { className: 'stoa-eyebrow' }, cap(many) + ' it is credited with'),
    h('p', { className: 'stoa-sub', style: { margin: '6px 0 4px' } }, impact.tracking
      ? 'Stoa works these out from the desk and says why. Confirm one to fix it in place, or set it aside if it is not this motion\'s.'
      : 'Stoa is not looking yet: this motion has not started. Set it running or give it a start date, and records are credited as they come in.'),
    records.map(record => h('div', { key: record.key, className: 'sd-m-rec' },
      h('div', { className: 'sd-m-line' },
        h('button', { type: 'button', className: 'sd-m-open stoa-grow', onClick: () => open(record.id, record.pipeline), title: 'Open this record' },
          h('span', { className: 'stoa-name' }, record.name), record.company && record.company !== record.name ? h('span', { className: 'stoa-sub' }, '  ' + record.company) : null,
          record.from_lead ? h('span', { className: 'stoa-sub' }, '  ·  was the lead ' + record.from_lead) : null),
        record.pipeline_name ? h('span', { className: 'stoa-chip' }, record.pipeline_name) : null,
        h('span', { className: 'stoa-chip', 'data-tone': record.how === 'sourced' ? 'good' : '' }, record.how),
        h('span', { className: 'stoa-chip', 'data-tone': record.status === 'won' ? 'good' : record.status === 'lost' ? 'bad' : '' }, record.status === 'open' ? record.stage : record.status === 'won' ? record.won_label : record.status),
        h('b', { className: 'stoa-num' }, gtmMoney(record.value, data.currency)),
        record.auto ? h('button', { type: 'button', className: 'sd-m-x', 'data-kind': 'yes', title: 'Yes, this motion ' + record.how + ' it', 'aria-label': 'Confirm ' + record.name, onClick: () => post({ deal: record.key, how: record.how }) }, '✓') : null,
        record.auto ? h('button', { type: 'button', className: 'sd-m-x', title: 'Not this motion\'s: set it aside', 'aria-label': 'Set aside ' + record.name, onClick: () => post({ deal: record.key, how: 'none' }) }, '×')
          : h('button', { type: 'button', className: 'sd-m-x', title: 'Take back what was said by hand; Stoa judges it again', 'aria-label': 'Take back ' + record.name, onClick: () => post({ deal: record.key, remove: true }) }, '↺')),
      h('div', { className: 'sd-m-why' }, record.auto ? null : h('b', null, 'Confirmed. '), record.auto ? record.why : record.why.replace(/^Confirmed by hand\.\s*/, '')))),
    aside.length ? h('div', { className: 'stoa-sub', style: { marginTop: 8 } }, 'Set aside: ', aside.map((record, index) => [index ? ', ' : '',
      h('button', { type: 'button', key: record.key, className: 'sd-m-back', title: 'Bring it back: Stoa judges it again', onClick: () => post({ deal: record.key, remove: true }) }, record.name)])) : null,
    h('div', { className: 'sd-m-addrow', style: { gridTemplateColumns: 'minmax(0, 1fr) auto auto' } },
      h('input', { className: 'stoa-field', list: 'sd-m-names', placeholder: 'One Stoa missed? Name the ' + one, value: who, 'aria-label': 'A record to put down to this motion',
        onChange: event => setWho(event.target.value), onKeyDown: event => { if (event.key === 'Enter' && who.trim()) post({ deal: who.trim(), how: 'sourced' }) } }),
      h('datalist', { id: 'sd-m-names' }, names.map(name => h('option', { key: name, value: name }))),
      h('button', { type: 'button', className: 'stoa-btn', disabled: !who.trim(), onClick: () => post({ deal: who.trim(), how: 'sourced' }) }, 'Sourced'),
      h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'quiet', disabled: !who.trim(), onClick: () => post({ deal: who.trim(), how: 'influenced' }) }, 'Influenced')))
}

/** Who the motion is run on: anyone, from the map or from any pipeline, each with how far they have got. */
function List({ motion, state, data, path, set, open, toMap }) {
  const [who, setWho] = useState('')
  const members = motion.impact.members || [], tally = motion.impact.list || {}, stages = data.stages || {}
  const post = async (body, after) => {
    try { const fresh = await api(path('/app/motions/' + motion.id + '/members'), { method: 'POST', body }); set(fresh); again(); if (after) after(fresh) } catch (error) { host.notifyError(error, 'Not saved') }
  }
  const add = () => post({ deals: [who.trim()] }, fresh => {
    setWho('')
    if ((fresh.unknown || []).length) host.notify({ kind: 'warning', message: 'Not found on the desk: ' + fresh.unknown.join(', ') })
    else if ((fresh.already || []).length && !(fresh.added || []).length) host.notify({ kind: 'info', message: fresh.already[0] + ' is already on the list.' })
  })
  const names = [...new Set((state.deals || []).map(deal => deal.name).filter(Boolean))].sort()
  const one = (data.terms && data.terms.deal) || 'record'
  return h('div', { className: 'stoa-box' },
    h('div', { className: 'stoa-eyebrow' }, 'Who it is run on'),
    h('p', { className: 'stoa-sub', style: { margin: '6px 0 4px' } }, members.length
      ? [plural(tally.total, 'on the list', 'on the list'), tally.reached + ' reached', tally.replied + ' replied', plural(tally.meeting, 'meeting', 'meetings'), tally.won ? tally.won + ' won' : ''].filter(Boolean).join(' · ')
      : 'Nobody yet. Pick companies on the map and press Add to motion (each becomes a lead), or name a ' + one + ' from any pipeline below.'),
    members.map(row => h('div', { key: row.key, className: 'sd-m-line sd-m-member' },
      h('button', { type: 'button', className: 'sd-m-open stoa-grow', onClick: () => open(row.id, row.pipeline), title: 'Open this ' + one + (row.via === 'map' ? ' (added from the map)' : '') },
        h('span', { className: 'stoa-name' }, row.name), row.company && row.company !== row.name ? h('span', { className: 'stoa-sub' }, '  ' + row.company) : null,
        row.person ? h('span', { className: 'stoa-sub' }, '  ·  ' + row.person) : null),
      row.pipeline_name ? h('span', { className: 'stoa-chip' }, row.pipeline_name) : null,
      h('span', { className: 'stoa-chip', 'data-tone': row.record_status === 'won' ? 'good' : row.record_status === 'lost' ? 'bad' : '' }, row.stage),
      h('select', { className: 'stoa-select sd-m-stat', value: row.status, 'aria-label': 'How far ' + row.name + ' has got',
        title: row.status !== row.said ? 'A ' + (row.status === 'meeting' ? 'meeting' : 'call or email') + ' was logged on it since it was added' : 'How far it has got',
        onChange: event => post({ mark: row.key, status: event.target.value }) },
      Object.entries(stages).map(([key, text]) => h('option', { key, value: key }, text))),
      h('button', { type: 'button', className: 'sd-m-x', title: 'Take it off the list. The ' + one + ' stays where it is.', 'aria-label': 'Take ' + row.name + ' off the list', onClick: () => post({ drop: row.key }) }, '×'))),
    h('div', { className: 'sd-m-addrow', style: { gridTemplateColumns: motion.market && toMap ? 'minmax(0, 1fr) auto auto auto' : 'minmax(0, 1fr) auto auto' } },
      h('input', { className: 'stoa-field', list: 'sd-m-members', placeholder: 'Add a ' + one + ' from any pipeline', value: who, 'aria-label': 'A ' + one + ' to put on the list',
        onChange: event => setWho(event.target.value), onKeyDown: event => { if (event.key === 'Enter' && who.trim()) add() } }),
      h('datalist', { id: 'sd-m-members' }, names.map(name => h('option', { key: name, value: name }))),
      h('button', { type: 'button', className: 'stoa-btn', disabled: !who.trim(), onClick: add }, 'Add'),
      h('button', { type: 'button', className: 'stoa-btn', disabled: !who.trim(), title: 'Someone not on the desk yet: added as a new lead (in your lead pipeline, if you have one), then put on the list. “Name, Company” names the company too.',
        onClick: () => { const [name, ...rest] = who.split(','); post({ new: { name: name.trim(), company: rest.join(',').trim() } }, () => setWho('')) } }, 'New lead'),
      motion.market && toMap ? h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'quiet', title: 'Pick companies on the map, then Add to motion', onClick: () => toMap(motion) }, 'Pick on the map') : null))
}

/** Put companies picked on a map on a motion's list. Each becomes a lead in the map's pipeline first. */
function AddToMotion({ companies, market, pipe, done }) {
  const listed = useMotions().data
  const [busy, setBusy] = useState(false)
  const live = ((listed && listed.motions) || []).filter(motion => ['idea', 'planned', 'running'].includes(motion.status))
  const go = async motion => {
    setBusy(true)
    try {
      const fresh = await api('/app/motions/' + motion.id + '/members', { method: 'POST', body: { targets: companies.map(c => c.id), market: (pipe || '') + ':' + market.id } })
      const leads = companies.filter(c => c.status !== 'tracked').length
      host.notify({ kind: 'success', title: 'On the list of ' + motion.name, message: [(fresh.added || []).length ? plural(fresh.added.length, 'added', 'added') : '',
        leads ? plural(leads, 'new lead', 'new leads') + ' in the pipeline' : '', (fresh.already || []).length ? fresh.already.length + ' already on it' : ''].filter(Boolean).join(' · ') })
      again(); queryClient.invalidateQueries({ queryKey: ['stoa'] })
      if (done) done()
    } catch (error) { host.notifyError(error, 'Not added') }
    setBusy(false)
  }
  if (!live.length) return h(Btn, { disabled: true, title: 'Start a motion under Motions on the GTM tab, then pick companies here to put them on its list' }, 'Add to motion')
  return h(Menu, { label: busy ? 'Adding…' : companies.length === 1 ? 'Add to motion' : 'Add ' + companies.length + ' to motion',
    title: 'Put them on a motion’s list. Any not in the pipeline yet are added as leads first.' },
  live.map(motion => h(MenuItem, { key: motion.id, title: motion.name, sub: [motion.status_label, (motion.impact.list || {}).total ? motion.impact.list.total + ' on its list' : 'nobody on its list yet'].join(' · '),
    onClick: () => go(motion) })))
}

/** On a record's page: the motions it is on the list of, and putting it on another. */
function RecordMotions({ deal }) {
  const listed = useMotions().data
  const on = deal.motions || []
  const [person, setPerson] = useState('')
  const live = ((listed && listed.motions) || []).filter(motion => ['idea', 'planned', 'running'].includes(motion.status) && !on.some(row => row.id === motion.id))
  const people = (deal.people || []).map(row => row.name).filter(Boolean)
  const add = async motion => {
    try {
      await api('/app/motions/' + motion.id + '/members', { method: 'POST', body: { deals: [deal.id], pipeline: (deal.pipeline && deal.pipeline.id) || '', person } })
      again(); queryClient.invalidateQueries({ queryKey: ['stoa', 'deal', deal.id] })
    } catch (error) { host.notifyError(error, 'Not added') }
  }
  if (!on.length && !live.length) return null
  return h('section', { className: 'stoa-box stoa-rpsec' },
    h('div', { className: 'stoa-sechead', style: { padding: '0 0 6px' } }, h('span', { className: 'stoa-eyebrow' }, 'Motions')),
    on.map(row => h('div', { key: row.id, className: 'sd-m-line' }, h('span', { className: 'stoa-name stoa-grow' }, row.name, row.person ? h('span', { className: 'stoa-sub' }, '  ·  ' + row.person) : null),
      h('span', { className: 'stoa-chip' }, row.status_label), h('span', { className: 'stoa-sub' }, ' since ' + row.added))),
    live.length ? h('div', { className: 'sd-m-line', style: { marginTop: on.length ? 8 : 0 } },
      people.length ? h('select', { className: 'stoa-select', value: person, 'aria-label': 'Who on it the motion is aimed at', onChange: event => setPerson(event.target.value) },
        [h('option', { key: '', value: '' }, deal.name)].concat(people.map(name => h('option', { key: name, value: name }, name)))) : null,
      h(Menu, { label: 'Add to a motion', title: 'Put it on a motion’s list' }, live.map(motion => h(MenuItem, { key: motion.id, title: motion.name, sub: motion.status_label, onClick: () => add(motion) })))) : null)
}

function Audience({ motion, open, toMap }) {
  const impact = motion.impact, companies = impact.companies || []
  if (!motion.market) return h('div', { className: 'stoa-box' }, h('div', { className: 'stoa-eyebrow' }, 'Who it is for'),
    h('p', { className: 'stoa-sub', style: { margin: '8px 0 0' } }, 'This motion is not aimed at a market map yet. Change it to pick a map and its segments, and Stoa will show who it is for and which of them have come into the pipeline.'))
  return h('div', { className: 'stoa-box' },
    h('div', { className: 'stoa-eyebrow' }, 'Who it is for'),
    h('div', { className: 'stoa-name', style: { marginTop: 6 } }, aimedAt(motion)),
    h('div', { className: 'stoa-sub' }, toMap ? h('button', { type: 'button', className: 'sd-m-back', title: 'Open this map', onClick: () => toMap(motion) }, motion.market_name) : motion.market_name,
      ' · ' + companies.length + ' companies · ' + impact.audience_in_pipeline + ' in the pipeline'),
    h('div', { className: 'sd-m-dots', role: 'img', 'aria-label': impact.audience_in_pipeline + ' of ' + companies.length + ' companies are in the pipeline' },
      companies.map(company => h('i', { key: company.id, 'data-in': company.record ? '1' : '0', title: company.company }))),
    h('div', { className: 'sd-m-cos' }, companies.map(company => (company.record
      ? h('button', { type: 'button', key: company.id, className: 'stoa-chip sd-m-co', 'data-tone': 'good', title: 'In the pipeline: open it', onClick: () => open(company.record, company.record_pipeline) }, company.company)
      : h('span', { key: company.id, className: 'stoa-chip', title: company.signal || company.segment }, company.company)))))
}

function MotionPage({ id, data, state, path, back, open, toMap }) {
  const query = useQuery({ queryKey: KEY.concat(['one', id, state.pipeline || '']), queryFn: () => api(path('/app/motions/' + id)), staleTime: 1000 })
  const [editing, setEditing] = useState(false)
  const [sure, setSure] = useState(false)
  const set = fresh => queryClient.setQueryData(KEY.concat(['one', id, state.pipeline || '']), fresh)
  if (query.error) return h('div', null, h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'quiet', onClick: back }, '‹  All motions'), h('p', { className: 'stoa-sub' }, String(query.error.message || query.error)))
  const motion = query.data
  if (!motion) return h('p', { className: 'stoa-sub' }, 'Opening…')
  const impact = motion.impact, cur = data.currency
  const status = async value => { try { set(await api(path('/app/motions/' + id), { method: 'POST', body: { status: value } })); again() } catch (error) { host.notifyError(error, 'Not changed') } }
  const remove = async () => {
    if (!sure) { setSure(true); setTimeout(() => setSure(false), 3000); return }
    try { await api(path('/app/motions/' + id + '/remove'), { method: 'POST', body: {} }); again(); back() } catch (error) { host.notifyError(error, 'Not removed') }
  }
  const most = Math.max(1, impact.won, ...impact.funnel.flatMap(group => group.stages.map(stage => stage.count)))
  const several = impact.funnel.length > 1
  return h('div', { className: 'sd-m-page' },
    h('button', { type: 'button', className: 'stoa-btn sd-mo-back', 'data-kind': 'quiet', onClick: back }, '‹  All motions'),
    h('div', { className: 'sd-m-title' },
      h('div', { className: 'stoa-grow' },
        h('div', { className: 'sd-mo-kind' }, h(KindMark, { kind: motion.kind }), motion.kind_label + (days(motion) ? ' · ' + days(motion) : '') + (motion.owner ? ' · ' + motion.owner : '')),
        h('h2', null, motion.name),
        motion.goal ? h('p', { className: 'sd-m-goal' }, motion.goal) : null,
        h('p', { className: 'stoa-sub', style: { margin: '6px 0 0' } }, motion.window.from
          ? 'Crediting ' + ((data.terms && data.terms.deals) || 'records') + ' that come in from ' + motion.window.from + (motion.window.to ? ' to ' + motion.window.to + ' (thirty days past its end)' : ' on')
          : 'Not started: nothing is credited by timing yet', ' · watching for ', motion.watching.map(word => '“' + word + '”').join(', '))),
      h('select', { className: 'stoa-select', value: motion.status, 'aria-label': 'Where this motion stands', onChange: event => status(event.target.value) },
        Object.entries(data.statuses).map(([key, text]) => h('option', { key, value: key }, text))),
      h('button', { type: 'button', className: 'stoa-btn', onClick: () => setEditing(!editing) }, editing ? 'Close' : 'Change'),
      h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'quiet', onClick: remove }, sure ? 'Remove it?' : 'Remove')),
    editing ? h(MotionForm, { data, motion, path, done: () => { setEditing(false); queryClient.invalidateQueries({ queryKey: KEY }) } }) : null,
    h('div', { className: 'stoa-box sd-m-impact' },
      h('div', { className: 'stoa-eyebrow' }, 'What it brought in'),
      h('div', { className: 'sd-m-figs' },
        h(Figure, { label: 'Sourced', value: count(impact.sourced), sub: [impact.leads ? impact.leads + ' still leads' : '', impact.handed_over ? impact.handed_over + ' handed over' : '',
          impact.influenced ? impact.influenced + ' more influenced' : '', impact.found ? impact.found + ' found by Stoa' : ''].filter(Boolean).join(' · ') || 'brought into the pipeline' }),
        h(Figure, { label: 'In the pipeline', value: gtmMoney(impact.pipeline_value, cur), sub: impact.open + ' open ' + (impact.open === 1 ? 'deal' : 'deals')
          + (impact.from_list ? ' · counting ' + impact.from_list + ' from its list that were already in a pipeline' : '') }),
        h(Figure, { label: 'Won', value: gtmMoney(impact.won_value, cur), sub: impact.won + ' won' + (impact.win_rate !== null ? ' · ' + Math.round(impact.win_rate * 100) + '% win rate' : ''), tone: impact.won ? 'good' : '' }),
        h(Figure, { label: 'Spent', value: gtmMoney(impact.spend, cur), sub: impact.budget ? 'of ' + gtmMoney(impact.budget, cur) + ' budget' : 'no budget set', tone: impact.budget && impact.spend > impact.budget ? 'bad' : '' }),
        h(Figure, { label: 'Cost for each', value: gtmMoney(impact.cost_per_record, cur), sub: impact.cost_per_win ? gtmMoney(impact.cost_per_win, cur) + ' for each win' : 'record sourced' }),
        h(Figure, { label: 'Came back', value: times(impact.return), sub: impact.pipeline_return ? times(impact.pipeline_return) + ' counting the open pipeline' : 'won for each ' + cur + ' spent', tone: impact.return >= 1 ? 'good' : '' })),
      impact.sourced ? h('div', { className: 'sd-m-stages' },
        // where what it sourced sits now, a pipeline at a time: leads first become deals, deals are won
        impact.funnel.slice().sort((a, b) => (a.kind === 'lead' ? 0 : 1) - (b.kind === 'lead' ? 0 : 1)).map(group => [
          several ? h('div', { key: group.pipeline + ':name', className: 'stoa-sub sd-m-group' }, group.name) : null,
          group.stages.map(stage => h('div', { key: group.pipeline + ':' + stage.id, className: 'sd-m-stage' },
            h('span', { className: 'stoa-eyebrow' }, stage.label), h('span', { className: 'sd-m-bar' }, h('i', { style: { width: Math.round(100 * stage.count / most) + '%' } })),
            h('b', { className: 'stoa-num' }, String(stage.count))))]),
        h('div', { className: 'sd-m-stage' }, h('span', { className: 'stoa-eyebrow' }, 'Won'),
          h('span', { className: 'sd-m-bar' }, h('i', { style: { width: Math.round(100 * impact.won / most) + '%' }, 'data-won': '1' })), h('b', { className: 'stoa-num' }, String(impact.won)))) : null,
      h('div', { className: 'stoa-sub', style: { marginTop: 12 } }, 'Counted from the desk while it ran: ',
        [[impact.counted.meetings, 'meeting'], [impact.counted.calls, 'call'], [impact.counted.emails, 'email']].map(([n, word]) => n + ' ' + word + (n === 1 ? '' : 's')).join(' · '),
        impact.audience ? ' · ' + impact.counted.companies_reached + ' of ' + impact.audience + ' companies reached' : ''),
      Object.keys(impact.totals).some(metric => metric !== 'spend') ? h('div', { className: 'stoa-sub', style: { marginTop: 4 } }, 'Logged by hand: ',
        Object.entries(impact.totals).filter(([metric]) => metric !== 'spend').map(([metric, value]) => (data.metrics[metric] || cap(metric)) + ' ' + Number(value).toLocaleString()).join(' · '),
        impact.response_rate !== null ? ' · ' + (impact.response_rate * 100).toFixed(1) + '% answered' : '') : null),
    h('div', { className: 'sd-m-cols' },
      h('div', null, h(List, { motion, state, data, path, set, open, toMap }), h(Records, { motion, state, data, path, set, open }), h(Results, { motion, data, path, set })),
      h(Audience, { motion, open, toMap })))
}

/** Every motion with its figures, and the maps one can be aimed at. One reading, shared by all who ask. */
const useMotions = () => useQuery({ queryKey: KEY.concat(['list']), queryFn: () => api('/app/motions'), staleTime: 1500, refetchInterval: 30000 })

/** Ask Hermes, in the page's conversation for map research (or the open chat, from a card). */
function askStoa(words, working) {
  if (toChat(words, null, 'maps') !== false) host.notify({ kind: 'info', message: working })
}

// A small drawing for each kind of play, in the line the rest of the page is drawn in.
const MARKS = {
  outbound: 'M3 11 11 3M5.5 3H11v5.5',
  event: 'M2.5 4.5h9v7h-9zM2.5 7h9M5 2.5v3M9 2.5v3',
  ads: 'M2.5 8.5v-3l6-2.5v8zM8.5 5.2c1.6.2 2.5.9 2.5 1.8s-.9 1.6-2.5 1.8M4.5 8.8v2.4',
  content: 'M3.5 2.5h5l2 2v7h-7zM5.5 6.5h3M5.5 8.8h3',
  partner: 'M5.3 9.6a2.6 2.6 0 1 1 0-5.2 2.6 2.6 0 0 1 0 5.2zM8.7 9.6a2.6 2.6 0 1 1 0-5.2 2.6 2.6 0 0 1 0 5.2z',
  referral: 'M4 5.5a1.6 1.6 0 1 1 0-3.2 1.6 1.6 0 0 1 0 3.2zM10 11.7a1.6 1.6 0 1 1 0-3.2 1.6 1.6 0 0 1 0 3.2zM5.2 5.1 8.8 8.9',
  community: 'M7 4.6a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zM3.3 11a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zM10.7 11a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zM6.3 4.4 4 8.2M7.7 4.4 10 8.2M4.8 9.5h4.4',
  other: 'M7 2.5 11.5 7 7 11.5 2.5 7z'
}
function KindMark({ kind }) {
  return h('svg', { className: 'sd-mo-mark', width: 14, height: 14, viewBox: '0 0 14 14', 'aria-hidden': 'true' }, h('path', { d: MARKS[kind] || MARKS.other }))
}

/** Where a motion is in its dates: words, and how far through it is (0 to 1), when that can be said. */
function timing(motion) {
  if (!motion.start_on) return null
  const day = 86400000, start = new Date(motion.start_on + 'T00:00:00'), now = new Date(), short = d => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const into = Math.floor((now - start) / day) + 1
  if (into < 1) return { words: 'Starts ' + short(start) + ' · in ' + (1 - into) + (into === 0 ? ' day' : ' days'), part: null }
  if (!motion.end_on) return { words: 'Day ' + into + ' · no end date', part: null }
  const end = new Date(motion.end_on + 'T00:00:00'), length = Math.max(1, Math.round((end - start) / day) + 1), left = length - into
  return { words: left > 0 ? 'Day ' + into + ' of ' + length + ' · ' + left + (left === 1 ? ' day left' : ' days left') : left === 0 ? 'Day ' + into + ' of ' + length + ' · ends today' : 'Ended ' + short(end),
    part: Math.max(0, Math.min(1, into / length)) }
}

function Aim({ motion, toMap }) {
  if (!motion.market_name) return h('div', { className: 'sd-mo-aim', 'data-none': '1' }, h('span', { className: 'stoa-eyebrow' }, 'Aimed at'), h('span', null, 'No market map yet'))
  const words = motion.segments.length ? motion.segments.join(' · ') : 'All of ' + motion.market_name
  return h('div', { className: 'sd-mo-aim' }, h('span', { className: 'stoa-eyebrow' }, 'Aimed at'),
    h('button', { type: 'button', className: 'sd-mo-map', title: 'Open the map: ' + motion.market_name, onClick: event => { event.stopPropagation(); toMap(motion) } }, words),
    motion.impact.audience ? h('span', { className: 'sd-mo-reach' }, motion.impact.audience_in_pipeline + ' of ' + motion.impact.audience + ' in the pipeline') : null)
}

const Status = ({ motion }) => h('span', { className: 'sd-mo-status', 'data-status': motion.status }, h('i', null), motion.status_label)
const Cell = ({ label, value, sub, tone }) => h('div', { className: 'sd-mo-cell' }, h('small', null, label), h('b', { 'data-tone': tone || '' }, value), sub ? h('span', null, sub) : null)

/** A motion that is running or planned: what it is, who it is for, where it stands, and what it has brought in. */
function MotionCard({ motion, data, open, toMap }) {
  const [expanded, setExpanded] = useState(false)
  const impact = motion.impact, cur = data.currency, live = motion.status === 'running', when = timing(motion)
  const over = impact.budget && impact.spend > impact.budget
  const list = impact.list || {}
  const counted = impact.counted || {}
  const funnel = impact.funnel || []
  const hasDetail = Boolean(list.total || counted.meetings || counted.calls || counted.emails || funnel.length)
  const maxStage = Math.max(1, impact.won || 0, ...funnel.flatMap(g => (g.stages || []).map(s => s.count || 0)))
  return h('article', { className: 'sd-mo-card', 'data-status': motion.status, tabIndex: 0, role: 'button', 'aria-label': 'Open ' + motion.name, onClick: open,
    onKeyDown: event => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); open() } } },
  h('header', null, h('span', { className: 'sd-mo-kind' }, h(KindMark, { kind: motion.kind }), [motion.kind_label, days(motion), motion.owner].filter(Boolean).join(' · ')), h(Status, { motion })),
  h('h3', null, motion.name),
  motion.goal ? h('p', { className: 'sd-mo-goal' }, motion.goal) : null,
  h(Aim, { motion, toMap }),
  when ? h('div', { className: 'sd-mo-when' }, when.part !== null ? h('span', { className: 'sd-mo-track', role: 'img', 'aria-label': when.words }, h('i', { style: { width: Math.round(when.part * 100) + '%' } })) : null, h('span', null, when.words)) : null,
  live && list.total && !expanded ? h('div', { className: 'sd-mo-when' }, h('span', null, [list.total + ' on the list', list.reached + ' reached', list.replied + ' replied',
    plural(list.meeting, 'meeting', 'meetings')].join(' · '))) : null,
  hasDetail ? h('button', { type: 'button', className: 'sd-mo-inline-btn', 'aria-expanded': expanded,
    onClick: event => { event.stopPropagation(); setExpanded(v => !v) } },
  expanded ? 'Hide funnel & list ▴' : 'Funnel & list ▾') : null,
  expanded ? h('div', { className: 'sd-mo-inline', onClick: event => event.stopPropagation() },
    list.total ? h('div', { className: 'sd-mo-inline-row' },
      h('span', null, h('b', null, String(list.total)), ' on list'),
      h('span', null, h('b', null, String(list.reached || 0)), ' reached'),
      h('span', null, h('b', null, String(list.replied || 0)), ' replied'),
      h('span', null, h('b', null, String(list.meeting || 0)), ' meetings'),
      list.won ? h('span', null, h('b', null, String(list.won)), ' won') : null) : null,
    (counted.meetings || counted.calls || counted.emails) ? h('div', { className: 'sd-mo-inline-row' },
      h('span', null, 'Desk activity:'),
      h('span', null, h('b', null, String(counted.meetings || 0)), ' meetings'),
      h('span', null, h('b', null, String(counted.calls || 0)), ' calls'),
      h('span', null, h('b', null, String(counted.emails || 0)), ' emails')) : null,
    funnel.length ? h('div', { className: 'sd-m-stages', style: { marginTop: 6 } },
      funnel.flatMap(group => (group.stages || []).map(stage => h('div', { key: group.pipeline + ':' + stage.id, className: 'sd-m-stage' },
        h('span', { className: 'stoa-eyebrow' }, stage.label),
        h('span', { className: 'sd-m-bar' }, h('i', { style: { width: Math.round((100 * (stage.count || 0)) / maxStage) + '%' } })),
        h('b', { className: 'stoa-num' }, String(stage.count || 0))))),
      impact.won ? h('div', { className: 'sd-m-stage' },
        h('span', { className: 'stoa-eyebrow' }, 'Won'),
        h('span', { className: 'sd-m-bar' }, h('i', { style: { width: Math.round((100 * impact.won) / maxStage) + '%' }, 'data-won': '1' })),
        h('b', { className: 'stoa-num' }, String(impact.won))) : null) : null) : null,
  live ? h('div', { className: 'sd-mo-cells' },
    h(Cell, { label: 'Sourced', value: count(impact.sourced), sub: impact.leads ? impact.leads + ' still leads' : impact.influenced ? '+' + impact.influenced + ' influenced' : '' }),
    h(Cell, { label: 'Pipeline', value: gtmMoney(impact.pipeline_value, cur), sub: impact.open ? impact.open + ' open' : '' }),
    h(Cell, { label: 'Won', value: gtmMoney(impact.won_value, cur), sub: impact.won ? impact.won + ' won' : '', tone: impact.won ? 'good' : '' }),
    h(Cell, { label: 'Spent', value: gtmMoney(impact.spend, cur), sub: impact.budget ? 'of ' + gtmMoney(impact.budget, cur) : '', tone: over ? 'bad' : '' }),
    h(Cell, { label: 'Came back', value: times(impact.return), sub: !impact.return && impact.pipeline_return ? times(impact.pipeline_return) + ' if won' : '', tone: impact.return >= 1 ? 'good' : '' }))
    : h('div', { className: 'sd-mo-cells' },
      h(Cell, { label: 'Budget', value: gtmMoney(motion.budget, cur) }),
      h(Cell, { label: 'Who it is for', value: impact.audience ? String(impact.audience) : '—', sub: impact.audience ? 'companies on the map' : '' }),
      h(Cell, { label: 'On the list', value: String(list.total || 0), sub: list.total ? 'ready to run on' : 'nobody yet' })))
}

/** An idea: lighter than a motion that is under way, with the one thing to do about it. */
function IdeaCard({ motion, open, toMap, plan }) {
  return h('article', { className: 'sd-mo-card sd-mo-idea', tabIndex: 0, role: 'button', 'aria-label': 'Open ' + motion.name, onClick: open,
    onKeyDown: event => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); open() } } },
  h('header', null, h('span', { className: 'sd-mo-kind' }, h(KindMark, { kind: motion.kind }), motion.kind_label)),
  h('h3', null, motion.name),
  motion.goal ? h('p', { className: 'sd-mo-goal' }, motion.goal) : null,
  h(Aim, { motion, toMap }),
  h('footer', null, h('button', { type: 'button', className: 'stoa-btn', title: 'Move it to Planned', onClick: event => { event.stopPropagation(); plan() } }, 'Plan it'),
    h('span', { className: 'sd-mo-open' }, 'Open  ›')))
}

function FinishedRow({ motion, currency, open }) {
  const impact = motion.impact
  return h('button', { type: 'button', className: 'sd-mo-row', onClick: open, title: motion.goal || 'Open this motion' },
    h(Status, { motion }),
    h('span', { className: 'sd-mo-what' }, h('b', null, motion.name), h('span', null, [motion.kind_label, aimedAt(motion), days(motion)].filter(Boolean).join(' · '))),
    h(Cell, { label: 'Sourced', value: count(impact.sourced) }), h(Cell, { label: 'Won', value: gtmMoney(impact.won_value, currency), tone: impact.won ? 'good' : '' }),
    h(Cell, { label: 'Spent', value: gtmMoney(impact.spend, currency) }), h(Cell, { label: 'Came back', value: times(impact.return), tone: impact.return >= 1 ? 'good' : '' }))
}

const GROUPS = [['running', 'Running now', 'In market today. Stoa credits what comes in while each one runs.'], ['planned', 'Planned', 'Decided, and not started yet.'],
  ['idea', 'Ideas', 'Worth considering. Plan the ones you believe in.'], ['finished', 'Finished', 'Done or stopped, with what each one brought in.']]

/** The Motions view of the GTM tab: every campaign and idea, by where it stands. */
function Motions({ state, open, toMap }) {
  const path = usePath()
  const query = useMotions()
  const openId = useValue($motionOpen), draft = useValue($motionDraft)
  const [kind, setKind] = useState('')
  useEffect(() => { $motionOpen.set(''); $motionDraft.set(null) }, [Boolean(state.tour)])
  // Asked for from elsewhere: opened here, after the line above has cleared the view as it does each time it comes up.
  const askedFor = useValue($motionAsk)
  useEffect(() => { if (askedFor) { $motionOpen.set(askedFor); $motionDraft.set(null); $motionAsk.set('') } }, [askedFor])
  const data = query.data
  if (!data) return h('p', { className: 'stoa-sub' }, query.error ? 'Motions could not be read: ' + String(query.error.message || query.error) : 'Opening…')
  if (openId) return h(MotionPage, { id: openId, data, state, path, back: () => $motionOpen.set(''), open, toMap })
  const totals = data.totals, cur = data.currency, map = data.maps[0], adding = Boolean(draft)
  const suggest = () => askStoa('Look at my market map “' + map.name + '” with gtm_market. Then suggest three motions for it with gtm_motion, each with status idea, aimed at the segments it fits, '
    + 'with a goal that says what on the map led to it. Tell me the three in a line each.',
  'Hermes is reading the map. Its suggestions will appear here as ideas; the talk box shows it working.')
  const plan = async motion => { try { await api('/app/motions/' + motion.id, { method: 'POST', body: { status: 'planned' } }); again() } catch (error) { host.notifyError(error, 'Not changed') } }
  const kinds = Object.keys(data.kinds).filter(each => data.motions.some(motion => motion.kind === each))
  const showing = data.motions.filter(motion => !kind || motion.kind === kind)
  const inGroup = id => showing.filter(motion => (id === 'finished' ? motion.status === 'done' || motion.status === 'stopped' : motion.status === id))
  const spent = totals.spend, back = spent && totals.won_value ? Math.round(totals.won_value / spent * 10) / 10 : 0
  return h('div', { className: 'sd-mo' },
    h('div', { className: 'sd-mo-bar' },
      kinds.length > 1 ? h('div', { className: 'sd-mo-kinds', role: 'group', 'aria-label': 'Show one kind of motion' },
        [['', 'All', data.motions.length]].concat(kinds.map(each => [each, data.kinds[each], data.motions.filter(motion => motion.kind === each).length])).map(([id, label, n]) =>
          h('button', { type: 'button', key: id || 'all', 'aria-pressed': kind === id, onClick: () => setKind(id) }, id ? h(KindMark, { kind: id }) : null, label, h('small', null, n)))) : h('span', null),
      h('div', { className: 'sd-mo-acts' },
        map && !adding ? h('button', { type: 'button', className: 'stoa-btn', onClick: suggest, title: 'Hermes reads the map and proposes motions as ideas' }, 'Suggest motions') : null,
        !adding ? h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'primary', onClick: () => $motionDraft.set({}) }, '+  New motion') : null)),
    adding ? h(MotionForm, { data, path, preset: draft, done: id => { $motionDraft.set(null); if (id) $motionOpen.set(id) } }) : null,
    !adding ? h('div', { className: 'sd-mo-totals' },
      h(Cell, { label: 'Running', value: String(totals.running || 0), sub: 'of ' + data.motions.length + (data.motions.length === 1 ? ' motion' : ' motions') }),
      h(Cell, { label: 'Sourced', value: data.motions.length ? count(totals.sourced) : '0', sub: [totals.leads ? totals.leads + ' still leads' : '', totals.influenced ? totals.influenced + ' influenced' : ''].filter(Boolean).join(' · ') }),
      h(Cell, { label: 'In the pipeline', value: gtmMoney(totals.pipeline_value, cur) }),
      h(Cell, { label: 'Won', value: gtmMoney(totals.won_value, cur), tone: totals.won_value ? 'good' : '' }),
      h(Cell, { label: 'Spent', value: gtmMoney(spent, cur) }),
      h(Cell, { label: 'Came back', value: times(back), tone: back >= 1 ? 'good' : '' })) : null,
    data.motions.length ? GROUPS.map(([id, title, what]) => {
      const rows = inGroup(id)
      if (!rows.length) return null
      return h('section', { key: id, className: 'sd-mo-group', 'data-group': id },
        h('div', { className: 'sd-mo-head' }, h('h3', null, title, h('sup', null, rows.length)), h('p', null, what)),
        id === 'finished' ? h('div', { className: 'sd-mo-rows' }, rows.map(motion => h(FinishedRow, { key: motion.id, motion, currency: cur, open: () => $motionOpen.set(motion.id) })))
          : h('div', { className: 'sd-mo-grid', 'data-kind': id }, rows.map(motion => (id === 'idea'
            ? h(IdeaCard, { key: motion.id, motion, toMap, open: () => $motionOpen.set(motion.id), plan: () => plan(motion) })
            : h(MotionCard, { key: motion.id, motion, data, toMap, open: () => $motionOpen.set(motion.id) })))))
    }) : adding ? null : h('div', { className: 'sd-mo-empty' },
      h('h3', null, 'No motions yet'),
      h('p', null, map ? 'A motion is one play to break into the market: an outbound push, an event, a run of ads. Aim it at the map, or at the segments worth going after. Once it is running, Stoa credits it with the '
        + ((data.terms && data.terms.deals) || 'records') + ' that come in from the companies it is aimed at, and with any whose Source or notes mention it. Log what it costs and Stoa shows what came back.'
        : 'A motion is one play to break into a market, and it is aimed at a market map. Map a market first, under Maps, then come back and plan how to break into it.'),
      h('div', { className: 'sd-mo-kindrow' }, Object.entries(data.kinds).filter(([id]) => id !== 'other').map(([id, label]) => h('span', { key: id }, h(KindMark, { kind: id }), label))),
      h('div', { className: 'stoa-btns' },
        h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'primary', onClick: () => $motionDraft.set({}) }, '+  New motion'),
        map ? h('button', { type: 'button', className: 'stoa-btn', onClick: suggest }, 'Suggest motions from the map') : null)))
}

// The GTM tab: how a team sells.
//
// Three views, chosen by name, and any of them can be pinned as the one the tab opens on:
//
//   Maps      where we play, how we win, and what has to be true: the market map, drawn as a dial (dial.js), under
//             the three answers read off it. The map is also what says what the business does.
//   Motions   the campaigns and ideas that carry the go-to-market (motions.js).
//   Assets    what the person reaches for when they sell: the deck, a one-pager, a case study, and its links.
//
// The Stoa page draws its own market map as before and hands it here as `children`. It also draws `MapStrategy`,
// from here, above the picture. All of this sits inside the page, so it uses the page's own classes for plain things.

// -- assets: the key files and the links ---------------------------------------------------------------------------
const HUB = ['stoa', 'gtm', 'hub']
const refreshHub = () => queryClient.invalidateQueries({ queryKey: HUB })
const useHub = () => useQuery({ queryKey: HUB, queryFn: () => api('/app/hub'), staleTime: 3000 })
const PIECE = 2 * 1024 * 1024, ASSET_MOST = 250 * 1000 * 1000
const base64Of = blob => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result).split(',')[1] || '')
  reader.onerror = () => reject(reader.error || new Error('The file could not be read'))
  reader.readAsDataURL(blob)
})
/** A file kept with the desk, saved to this computer: it comes in pieces, as it went. */
async function saveCopy(asset) {
  try {
    const pieces = []
    let parts = 1, name = asset.name || asset.label
    for (let part = 0; part < parts; part++) {
      const got = await api('/app/hub/assets/' + asset.id + '/file?part=' + part)
      parts = got.parts; name = got.name || name
      pieces.push(Uint8Array.from(atob(got.data), ch => ch.charCodeAt(0)))
    }
    const url = URL.createObjectURL(new Blob(pieces))
    const link = document.createElement('a')
    link.href = url; link.download = name
    document.body.appendChild(link); link.click(); link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
  } catch (error) { host.notifyError(error, 'Not saved') }
}
const bytes = size => (size >= 1e6 ? (size / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(size / 1e3)) + ' KB')

const AssetFileIcon = () => h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
  h('path', { d: 'M4 2.5h5.2L12.5 5.8v7.7a1 1 0 0 1-1 1h-7.5a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1Z' }),
  h('path', { d: 'M9 2.5V6h3.5M5.5 9h5M5.5 11.5h3.2' }))

const AssetLinkIcon = () => h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
  h('path', { d: 'M6.7 9.3a3.2 3.2 0 0 0 4.5 0l2-2a3.2 3.2 0 0 0-4.5-4.5L7.6 3.9' }),
  h('path', { d: 'M9.3 6.7a3.2 3.2 0 0 0-4.5 0l-2 2a3.2 3.2 0 0 0 4.5 4.5l1.1-1.1' }))

function Links({ hub, queryText, selectedKey, onSelect }) {
  const [adding, setAdding] = useState(false)
  const [row, setRow] = useState({ label: '', url: '' })
  const add = async () => {
    try {
      const next = await api('/app/hub/links', { method: 'POST', body: row })
      queryClient.setQueryData(HUB, next)
      const added = (next && next.links || []).slice(-1)[0]
      if (added && onSelect) onSelect('link:' + added.id)
      setRow({ label: '', url: '' }); setAdding(false)
    } catch (error) { host.notifyError(error, 'Not added') }
  }
  const q = String(queryText || '').trim().toLowerCase()
  const items = hub.links.filter(link => !q || (link.label + ' ' + link.url).toLowerCase().includes(q))
  return h('div', { className: 'sd-hub-list' },
    h('div', { className: 'stoa-sechead', style: { padding: '0 0 8px' } },
      h('h3', { style: { margin: 0 } }, 'Links'),
      h('span', { className: 'stoa-num' }, String(items.length))),
    !hub.links.length && !adding ? h('p', { className: 'stoa-sub', style: { margin: '6px 0 0' } }, 'The website, the booking page, the pricing page: one press away.') : null,
    hub.links.length && !items.length ? h('p', { className: 'stoa-sub', style: { margin: '6px 0 0' } }, 'No links match “' + queryText + '”.') : null,
    items.length ? h('div', { className: 'sd-asset-group', role: 'listbox', 'aria-label': 'Links' }, items.map(link => {
      const itemKey = 'link:' + link.id
      const selected = selectedKey === itemKey
      return h('button', {
        key: link.id,
        type: 'button',
        className: 'sd-asset-row',
        role: 'option',
        'aria-selected': selected,
        'data-asset-row': '1',
        'data-on': selected ? '1' : '0',
        onClick: () => onSelect && onSelect(itemKey),
      },
      h('div', { className: 'sd-asset-icon' }, h(AssetLinkIcon)),
      h('div', { className: 'sd-asset-body', title: link.url },
        h('span', { className: 'sd-asset-title stoa-name' }, link.label),
        h('span', { className: 'sd-asset-meta' }, link.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))))
    })) : null,
    adding ? h('div', { className: 'sd-hub-add' },
      h('input', { className: 'stoa-field', placeholder: 'Website, booking page…', value: row.label, autoFocus: true, 'aria-label': 'What the link is', onChange: event => setRow({ ...row, label: event.target.value }) }),
      h('input', { className: 'stoa-field', placeholder: 'https://', value: row.url, 'aria-label': 'The address', onChange: event => setRow({ ...row, url: event.target.value }),
        onKeyDown: event => { if (event.key === 'Enter' && row.url.trim()) add() } }),
      h('button', { type: 'button', className: 'stoa-btn', disabled: !row.url.trim(), onClick: add }, 'Add'),
      h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'quiet', onClick: () => setAdding(false) }, 'Cancel'))
      : h('button', { type: 'button', className: 'stoa-btn sd-hub-plus', 'data-kind': 'quiet', style: { marginTop: 10 }, onClick: () => setAdding(true) }, '+  Link'))
}

function Assets({ hub, queryText, selectedKey, onSelect }) {
  const [mode, setMode] = useState('')        // '' | 'link'
  const [row, setRow] = useState({ label: '', url: '', kind: 'deck' })
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState('')
  const picker = useRef(null)
  const upload = async files => {
    for (const file of [...files]) {
      setBusy('Keeping ' + file.name + '…')
      try {
        if (file.size > ASSET_MOST) throw new Error('That file is larger than 250 MB. Keep it where it is and add a link to it instead.')
        const upload = Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, '0')).join('')
        let answer = null
        for (let part = 0; ; part++) {
          const from = part * PIECE, last = from + PIECE >= file.size
          answer = await api('/app/hub/files', { method: 'POST', body: { upload, name: file.name, part, last, data: await base64Of(file.slice(from, from + PIECE)) } })
          if (last) break
          setBusy('Keeping ' + file.name + '… ' + Math.round(100 * (from + PIECE) / file.size) + '%')
        }
        queryClient.setQueryData(HUB, answer)
        const added = (answer && answer.assets || []).slice(-1)[0]
        if (added && onSelect) onSelect('asset:' + added.id)
      } catch (error) { host.notifyError(error, file.name + ' was not kept') }
    }
    setBusy('')
  }
  const addLink = async () => {
    try {
      const next = await api('/app/hub/assets', { method: 'POST', body: row })
      queryClient.setQueryData(HUB, next)
      const added = (next && next.assets || []).slice(-1)[0]
      if (added && onSelect) onSelect('asset:' + added.id)
      setRow({ label: '', url: '', kind: 'deck' }); setMode('')
    } catch (error) { host.notifyError(error, 'Not added') }
  }
  const carrying = event => Boolean(event.dataTransfer) && [...event.dataTransfer.types].includes('Files')
  const q = String(queryText || '').trim().toLowerCase()
  const items = hub.assets.filter(asset => !q || [asset.label, asset.kind_label, asset.name, asset.url].filter(Boolean).join(' ').toLowerCase().includes(q))
  return h('div', { className: 'sd-hub-list', 'data-over': over ? '1' : '0',
    // A file dropped here is an asset. The page around it takes dropped files for the agent, so the drop stops here.
    onDragOver: event => { if (carrying(event)) { event.preventDefault(); event.stopPropagation(); setOver(true) } },
    onDragLeave: event => { if (!event.currentTarget.contains(event.relatedTarget)) setOver(false) },
    onDrop: event => { if (!carrying(event)) return; event.preventDefault(); event.stopPropagation(); setOver(false); upload(event.dataTransfer.files) } },
  h('div', { className: 'stoa-sechead', style: { padding: '0 0 8px' } },
    h('h3', { style: { margin: 0 } }, 'Key assets'),
    h('span', { className: 'stoa-num' }, String(items.length))),
  items.length ? h('div', { className: 'sd-asset-group', role: 'listbox', 'aria-label': 'Key assets' }, items.map(asset => {
    const where = asset.url ? asset.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0] : bytes(asset.size)
    const meta = [asset.kind_label, where, asset.added ? 'Added ' + shortDate(asset.added) : ''].filter(Boolean).join(' · ')
    const itemKey = 'asset:' + asset.id
    const selected = selectedKey === itemKey
    return h('button', {
      key: asset.id,
      type: 'button',
      className: 'sd-asset-row',
      role: 'option',
      'aria-selected': selected,
      'data-asset-row': '1',
      'data-on': selected ? '1' : '0',
      onClick: () => onSelect && onSelect(itemKey),
    },
    h('div', { className: 'sd-asset-icon' }, asset.url ? h(AssetLinkIcon) : h(AssetFileIcon)),
    h('div', { className: 'sd-asset-body', title: asset.url || asset.name },
      h('span', { className: 'sd-asset-title stoa-name' }, asset.label),
      h('span', { className: 'sd-asset-meta' }, meta)))
  })) : null,
  !hub.assets.length && !mode ? h('p', { className: 'stoa-sub', style: { margin: '6px 0 0' } }, 'The pitch deck, a one-pager, a case study. Drop a file here, or link to where it lives.') : null,
  hub.assets.length && !items.length ? h('p', { className: 'stoa-sub', style: { margin: '6px 0 0' } }, 'No assets match “' + queryText + '”.') : null,
  busy ? h('p', { className: 'stoa-sub', style: { margin: '6px 0 0' } }, busy) : null,
  mode === 'link' ? h('div', { className: 'sd-hub-add sd-hub-add-asset', style: { marginTop: 10 } },
    h('input', { className: 'stoa-field', placeholder: 'Pitch deck, autumn', value: row.label, autoFocus: true, 'aria-label': 'What the asset is', onChange: event => setRow({ ...row, label: event.target.value }) }),
    h('input', { className: 'stoa-field', placeholder: 'https://', value: row.url, 'aria-label': 'Where it lives', onChange: event => setRow({ ...row, url: event.target.value }) }),
    h('select', { className: 'stoa-field', value: row.kind, 'aria-label': 'What kind of asset', onChange: event => setRow({ ...row, kind: event.target.value }) },
      Object.entries(hub.kinds).map(([id, text]) => h('option', { key: id, value: id }, text))),
    h('button', { type: 'button', className: 'stoa-btn', disabled: !row.label.trim() || !row.url.trim(), onClick: addLink }, 'Add'),
    h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'quiet', onClick: () => setMode('') }, 'Cancel'))
    : h('div', { className: 'sd-hub-plus', style: { marginTop: 10 } },
      h('input', { ref: picker, type: 'file', multiple: true, hidden: true, onChange: event => { upload(event.target.files); event.target.value = '' } }),
      h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'quiet', onClick: () => picker.current && picker.current.click() }, '+  File'),
      h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'quiet', onClick: () => setMode('link') }, '+  Link to one')))
}

const ASSET_PREVIEW_MAX = 4 * 1024 * 1024
const assetExt = name => {
  const m = String(name || '').toLowerCase().match(/\.([a-z0-9]{1,8})$/)
  return m ? m[1] : ''
}
const assetPreviewKind = name => {
  const ext = assetExt(name)
  if (ext === 'html' || ext === 'htm') return 'html'
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) return 'image'
  if (ext === 'pdf') return 'pdf'
  if (['md', 'markdown', 'txt', 'csv', 'tsv', 'json', 'yml', 'yaml', 'log'].includes(ext)) return 'text'
  return ''
}
const assetMime = ext => ({
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  pdf: 'application/pdf', md: 'text/plain; charset=utf-8', txt: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8', json: 'application/json; charset=utf-8'
}[ext] || 'application/octet-stream')

function AssetPreview({ entry, openAsset, onRemove }) {
  const [state, setState] = useState({ status: 'idle', kind: '', url: '', text: '', error: '' })
  const [copied, setCopied] = useState(false)
  const it = entry ? entry.item : null
  const isAsset = Boolean(entry && entry.kind === 'asset')
  const isUrl = Boolean(it && it.url)
  const fileKey = it && isAsset && !isUrl && it.file ? (it.id + ':' + (it.name || '') + ':' + (it.size || 0)) : ''

  useEffect(() => { setCopied(false) }, [entry && entry.key])

  useEffect(() => {
    if (!it || !isAsset || isUrl || !it.file) {
      setState({ status: 'idle', kind: '', url: '', text: '', error: '' })
      return undefined
    }
    const kind = assetPreviewKind(it.name || it.label)
    if (!kind) {
      setState({ status: 'unsupported', kind: '', url: '', text: '', error: '' })
      return undefined
    }
    if (it.size && it.size > ASSET_PREVIEW_MAX) {
      setState({ status: 'large', kind, url: '', text: '', error: '' })
      return undefined
    }
    let alive = true
    let blobUrl = ''
    setState({ status: 'loading', kind, url: '', text: '', error: '' })
    ;(async () => {
      try {
        const pieces = []
        let parts = 1
        for (let part = 0; part < parts; part++) {
          const got = await api('/app/hub/assets/' + it.id + '/file?part=' + part)
          if (!alive) return
          parts = got.parts || 1
          pieces.push(Uint8Array.from(atob(got.data || ''), ch => ch.charCodeAt(0)))
        }
        const blob = new Blob(pieces, { type: assetMime(assetExt(it.name || it.label)) })
        if (kind === 'html' || kind === 'text') {
          const raw = await blob.text()
          if (!alive) return
          setState({ status: 'ready', kind, url: '', text: kind === 'text' ? raw.slice(0, 40000) : raw, error: '' })
        } else {
          blobUrl = URL.createObjectURL(blob)
          if (!alive) { URL.revokeObjectURL(blobUrl); return }
          setState({ status: 'ready', kind, url: blobUrl, text: '', error: '' })
        }
      } catch (error) {
        if (!alive) return
        setState({ status: 'error', kind, url: '', text: '', error: why(error) })
      }
    })()
    return () => {
      alive = false
      if (blobUrl) URL.revokeObjectURL(blobUrl)
    }
  }, [fileKey])

  if (!entry || !it) {
    return h('aside', { className: 'sd-asset-preview', 'data-preview': '1', 'aria-label': 'Asset preview' },
      h('div', { className: 'sd-asset-pvempty' },
        h('div', { className: 'stoa-eyebrow' }, 'Preview'),
        h('h4', { className: 'sd-asset-pvtitle' }, 'Select an asset or link'),
        h('p', { className: 'stoa-sub', style: { margin: '6px 0 0' } }, 'Choose a file or link on the left to inspect it inline, open it, or hand it to Stoa.')))
  }

  const hostLabel = isUrl ? it.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0] : ''
  const kindLabel = isAsset ? (it.kind_label || 'Asset') : 'Link'
  const subBits = [
    kindLabel,
    isUrl ? hostLabel : (it.size ? bytes(it.size) : ''),
    it.added ? 'Added ' + shortDate(it.added) : ''
  ].filter(Boolean).join(' · ')
  const previewTarget = isAsset
    ? (it.url ? { kind: 'url', url: it.url, name: it.label } : { kind: 'asset', id: it.id, name: it.label, file: it.name })
    : { kind: 'url', url: it.url, name: it.label }
  const copyLink = () => {
    if (!it.url) return
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(it.url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800) }).catch(() => {})
    }
  }
  const askAbout = () => {
    const ref = isUrl ? (it.label + ' (' + it.url + ')') : (it.label + (it.name ? ' (' + it.name + ')' : ''))
    $draft.set('Using ' + ref + ': ')
    setTimeout(() => { const el = document.querySelector('.stoa-composer textarea'); if (el) el.focus() }, 20)       // the box itself: its frame cannot take the cursor
  }

  return h('aside', { className: 'sd-asset-preview', 'data-preview': '1', 'aria-label': 'Asset preview' },
    h('div', { className: 'sd-asset-pvtop' },
      h('div', { className: 'sd-asset-pvhead' },
        h('div', { className: 'sd-asset-pvicon' }, isUrl ? h(AssetLinkIcon) : h(AssetFileIcon)),
        h('div', { className: 'stoa-grow', style: { minWidth: 0 } },
          h('h4', { className: 'sd-asset-pvtitle' }, it.label),
          subBits ? h('div', { className: 'sd-asset-pvsub' }, subBits) : null)),
      h('div', { className: 'sd-asset-pvacts' },
        isUrl
          ? h('a', { className: 'stoa-btn', 'data-kind': 'primary', href: it.url, target: '_blank', rel: 'noopener noreferrer' }, 'Open ↗')
          : h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'primary', onClick: () => openAsset(it) }, 'Open'),
        SDK.onPreview ? h(Btn, { title: 'Open in full preview', 'aria-label': 'Preview ' + it.label, onClick: () => SDK.onPreview(previewTarget) }, 'Expand') : null,
        isUrl ? h(Btn, { kind: 'quiet', onClick: copyLink }, copied ? 'Copied ✓' : 'Copy link') : null,
        isAsset && it.file ? h(Btn, { kind: 'quiet', title: 'Save a copy', 'aria-label': 'Save a copy of ' + it.label, onClick: () => saveCopy(it) }, 'Save') : null,
        h(Btn, { kind: 'quiet', title: 'Reference in the composer', onClick: askAbout }, 'Ask Stoa'),
        h(Btn, { kind: 'quiet', title: 'Remove', 'aria-label': 'Remove ' + it.label, onClick: () => onRemove(it.id) }, 'Remove'))),

    isUrl ? h('div', { className: 'sd-asset-pvlink' },
      h('a', { href: it.url, target: '_blank', rel: 'noopener noreferrer', className: 'sd-asset-pvurl' }, it.url),
      h('p', { className: 'stoa-sub', style: { margin: '6px 0 0' } }, 'Stoa keeps this link to hand when drafting follow-ups and proposals.')) : null,

    !isUrl && state.status === 'loading' ? h('div', { className: 'sd-asset-stage sd-asset-stage-msg' }, 'Loading preview…') : null,
    !isUrl && state.status === 'ready' && state.kind === 'html' ? h('div', { className: 'sd-asset-stage' },
      h('iframe', { className: 'sd-asset-frame', sandbox: '', srcDoc: state.text, title: it.label })) : null,
    !isUrl && state.status === 'ready' && state.kind === 'image' ? h('div', { className: 'sd-asset-stage sd-asset-stage-img' },
      h('img', { className: 'sd-asset-img', src: state.url, alt: it.label })) : null,
    !isUrl && state.status === 'ready' && state.kind === 'pdf' ? h('div', { className: 'sd-asset-stage' },
      h('iframe', { className: 'sd-asset-frame', src: state.url, title: it.label })) : null,
    !isUrl && state.status === 'ready' && state.kind === 'text' ? h('div', { className: 'sd-asset-stage' },
      h('pre', { className: 'sd-asset-text' }, state.text)) : null,
    !isUrl && state.status === 'large' ? h('div', { className: 'sd-asset-stage sd-asset-stage-msg' },
      'Too large for inline preview (' + bytes(it.size) + '). Use Open or Save above.') : null,
    !isUrl && state.status === 'unsupported' ? h('div', { className: 'sd-asset-stage sd-asset-stage-msg' },
      (it.name || it.label) + ' · Stored with your desk. Use Open or Save above to view in its native app.') : null,
    !isUrl && state.status === 'error' ? h('div', { className: 'sd-asset-stage sd-asset-stage-msg' },
      'Preview unavailable (' + state.error + '). Use Open or Save above.') : null)
}

/** The Assets view of the GTM tab: what the person reaches for when they sell. Files kept with the desk, and links. */
function AssetsView() {
  const hub = useHub().data
  const [queryText, setQueryText] = useState('')
  const [selectedKey, setSelectedKey] = useState('')
  if (!hub) return h('p', { className: 'stoa-sub' }, 'Opening…')
  const q = String(queryText || '').trim().toLowerCase()
  const filteredAssets = hub.assets.filter(asset => !q || [asset.label, asset.kind_label, asset.name, asset.url].filter(Boolean).join(' ').toLowerCase().includes(q))
  const filteredLinks = hub.links.filter(link => !q || (link.label + ' ' + link.url).toLowerCase().includes(q))
  const allItems = [
    ...filteredAssets.map(asset => ({ kind: 'asset', key: 'asset:' + asset.id, item: asset })),
    ...filteredLinks.map(link => ({ kind: 'link', key: 'link:' + link.id, item: link })),
  ]
  const activeEntry = allItems.find(entry => entry.key === selectedKey) || allItems[0] || null
  const activeKey = activeEntry ? activeEntry.key : ''
  // A host that can open a kept file in its own app (the Stoa Mac app does, with whatever opens a deck there) says so
  // with window.__stoaOpenAsset; anywhere else a kept file is saved to the computer.
  const openAsset = asset => (asset.url ? window.open(asset.url, '_blank', 'noopener') : typeof window.__stoaOpenAsset === 'function' ? window.__stoaOpenAsset(asset.id) : saveCopy(asset))
  const removeItem = async id => {
    try { queryClient.setQueryData(HUB, await api('/app/hub/items/' + id + '/remove', { method: 'POST', body: {} })) } catch (error) { host.notifyError(error, 'Not removed') }
  }
  const total = hub.assets.length + hub.links.length
  return h('div', null,
    total > 3 ? h('div', { className: 'stoa-filters', style: { marginBottom: 14, maxWidth: 340 } },
      h('input', { className: 'stoa-input', type: 'search', value: queryText, placeholder: 'Filter assets & links…', 'aria-label': 'Filter assets and links',
        onChange: event => setQueryText(event.target.value) })) : null,
    h('div', { className: 'sd-assets' },
      h('div', { className: 'sd-assets-lists' },
        h(Assets, { hub, queryText, selectedKey: activeKey, onSelect: setSelectedKey, onRemove: removeItem }),
        h(Links, { hub, queryText, selectedKey: activeKey, onSelect: setSelectedKey, onRemove: removeItem })),
      h(AssetPreview, { entry: activeEntry, openAsset, onRemove: removeItem })))
}

// -- above the map: the three answers a map gives ------------------------------------------------------------------
const squares = fit => { const n = Math.max(1, Math.min(5, Math.round(fit))); return h('span', { className: 'stoa-fit', 'data-fit': n, title: 'Average fit ' + (Math.round(fit * 10) / 10) + ' of 5' }, '■'.repeat(n), h('s', null, '■'.repeat(5 - n))) }

// A map carries two notes. The external one is its brief: what you sell and who to, printed on the map wherever it
// is shared. The internal one is this app's own and is never printed or sent: positioning, pricing, what to say
// and what to leave out. Stoa's agent, and Claude, work from both and are told which is which.
const NOTES = ['stoa', 'gtm', 'mapnotes']
const useNotes = () => useQuery({ queryKey: NOTES, queryFn: () => api('/app/maps/notes'), staleTime: 3000 })

function Note({ label, tag, tone, words, empty, placeholder, hint, most, save }) {
  const [text, setText] = useState(null)        // null: reading; a string: writing
  const [busy, setBusy] = useState(false)
  const keep = async () => {
    setBusy(true)
    try { await save(text); setText(null) } catch (error) { host.notifyError(error, 'Not saved') }
    setBusy(false)
  }
  const head = h('div', { className: 'sd-note-head' }, h('span', { className: 'stoa-eyebrow' }, label), h('span', { className: 'sd-note-tag', 'data-tone': tone }, tag),
    text === null && words ? h('button', { type: 'button', className: 'sd-strat-edit', onClick: () => setText(words) }, 'Edit') : null)
  if (text !== null) return h('div', { className: 'sd-note' }, head,
    h('textarea', { className: 'stoa-field sd-m-area', rows: 4, autoFocus: true, maxLength: most, value: text, 'aria-label': label, placeholder, onChange: event => setText(event.target.value),
      onKeyDown: event => { if (event.key === 'Escape') setText(null); if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) keep() } }),
    h('p', { className: 'sd-strat-shared' }, hint),
    h('div', { className: 'stoa-btns', style: { marginTop: 8 } },
      h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'primary', disabled: busy || (!text.trim() && !words), onClick: keep }, 'Save'),
      h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'quiet', onClick: () => setText(null) }, 'Cancel')))
  return h('div', { className: 'sd-note' }, head,
    words ? h('p', { className: 'sd-strat-lead', title: words }, words)
      : h('button', { type: 'button', className: 'sd-note-empty', onClick: () => setText('') }, empty))
}

function MapNotes({ market, mapKey, words: say }) {
  const notes = useNotes().data || {}
  const key = mapKey || ':' + market.id
  return h('div', { className: 'sd-notes' },
    h(Note, { label: 'External', tag: 'printed on the map', tone: 'out', words: market.brief || '', most: 1200,
      empty: say.briefEmpty, placeholder: say.briefPlace, hint: say.briefHint,
      save: text => (text.trim() ? api('/app/maps/brief', { method: 'POST', body: { map: key, text } }) : Promise.reject(new Error(say.briefNeeded))) }),
    h(Note, { label: 'Internal', tag: 'never printed or sent to a client', tone: 'in', words: notes[key] || '', most: 4000,
      empty: say.notesEmpty, placeholder: say.notesPlace,
      hint: 'Never printed on the map, exported or posted. They do go to the model Hermes runs on, as part of what it works from, and it is told not to quote them.',
      save: async text => { queryClient.setQueryData(NOTES, await api('/app/maps/notes', { method: 'POST', body: { map: key, text } })) } }))
}

/** Where we play, how we win, and what has to be true, read off the map the page is showing. Pressing a row that
    names a group of companies lights them up on the dial below (the page's own way of doing that: `setFacet`).
    On a recruiting pipeline the same three are where to look, how to pitch the role, and what the role needs. */
function MapStrategy({ market, list, facet, setFacet, shape, pipe }) {
  const say = gtmWords(shape, market)
  const motions = useMotions().data
  const [editCol, setEditCol] = useState('')   // '' | 'segs' | 'win' | 'reqs'
  const [saving, setSaving] = useState(false)
  const [segDraft, setSegDraft] = useState([])
  const [winDraft, setWinDraft] = useState({ implications: [], reading: '' })
  const [reqDraft, setReqDraft] = useState([])
  // What each part of the map was when its editor opened. It is sent with the save, and the desk refuses a save over
  // a part that has changed since (the agent may be defining the map while someone edits it).
  const opened = useRef({})
  useEffect(() => { setEditCol('') }, [market.id])

  const lit = (kind, value) => Boolean(facet) && facet.kind === kind && facet.value === value
  const light = (kind, value, label) => setFacet(lit(kind, value) ? null : { kind, value, label })
  const segDefs = (market.defined_segments && market.defined_segments.length)
    ? market.defined_segments
    : (market.segments || []).map(s => ({ name: s.name, description: s.description || '' }))
  const segments = []
  const seenSeg = new Set()
  for (const segment of segDefs) {
    const here = list.filter(c => c.segment === segment.name)
    seenSeg.add(segment.name)
    segments.push({ name: segment.name, about: segment.description || '', count: here.length, fit: here.length ? here.reduce((sum, c) => sum + c.score, 0) / here.length / 20 : 0, now: here.filter(c => c.rank >= 75 && c.status !== 'tracked').length })
  }
  for (const segment of (market.segments || [])) {
    if (seenSeg.has(segment.name)) continue
    const here = list.filter(c => c.segment === segment.name)
    if (!here.length) continue
    segments.push({ name: segment.name, about: segment.description || '', count: here.length, fit: here.reduce((sum, c) => sum + c.score, 0) / here.length / 20, now: here.filter(c => c.rank >= 75 && c.status !== 'tracked').length })
  }
  const aimed = motions ? motions.motions.filter(motion => motion.market === market.id && motion.status !== 'stopped') : []
  const mapKey = motions ? (motions.maps.find(one => one.id === market.id) || {}).key || '' : ''
  const implications = (market.implications || []).slice(0, 5)
  const reading = String(market.reading || '').split('\n').filter(Boolean)[0] || ''
  const holds = (market.holds || []).slice(0, 5)
    // Where candidates work is worth a line only where two or more of them share an employer; eight employers of one each is the list again.
    .filter(hold => !say.people || hold.count > 1)
  const rates = market.rates || []
  const reqLabels = (market.requirements && market.requirements.length) ? market.requirements : rates.map(r => r.label)
  const read = () => askStoa(say.readAsk(market.name), 'Hermes is reading the map. What it finds appears here; the talk box shows it working.')
  const toMotion = id => { $motionAsk.set(id); $gtmView.set('motions') }
  const planOne = () => { $motionOpen.set(''); $motionDraft.set({ market: mapKey }); $gtmView.set('motions') }
  const toWeights = () => { const el = document.querySelector('.sd-maps .stoa-mapcols'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }) }

  const saveEdit = async (payload, okMsg) => {
    setSaving(true)
    try {
      const res = await rest('/market/' + encodeURIComponent(market.id) + '/edit', { method: 'POST', body: payload, ...inPipe(pipe) })
      if (res && res.ok === false) throw new Error(res.error || 'Not saved')
      refresh(); mapsAgain(); setEditCol('')
      if (okMsg) host.notify({ kind: 'success', message: okMsg })
    } catch (error) { host.notifyError(error, 'Not saved') }
    setSaving(false)
  }

  const openSegEdit = () => {
    opened.current = { segments: (market.defined_segments || []).map(s => s.name) }
    setSegDraft(segDefs.length ? segDefs.map(s => ({ from: s.name, name: s.name, description: s.description || '' })) : [{ from: '', name: '', description: '' }])
    setEditCol('segs')
  }
  const openWinEdit = () => {
    opened.current = { implications: (market.implications || []).slice(), reading: String(market.reading || '') }
    setWinDraft({ implications: implications.length ? implications.slice() : [''], reading: String(market.reading || '') })
    setEditCol('win')
  }
  const openReqEdit = () => {
    opened.current = { requirements: (market.requirements || []).slice() }
    setReqDraft(reqLabels.length ? reqLabels.map(lbl => ({ from: lbl, label: lbl })) : [{ from: '', label: '' }])
    setEditCol('reqs')
  }
  const moveReq = (idx, dir) => {
    const j = idx + dir
    if (j < 0 || j >= reqDraft.length) return
    const copy = reqDraft.slice(); const tmp = copy[idx]; copy[idx] = copy[j]; copy[j] = tmp
    setReqDraft(copy)
  }

  return h('section', { className: 'sd-strat', 'aria-label': 'What this map says' },
    h('div', { className: 'sd-strat-col' },
      h('div', { className: 'sd-strat-n' }, '01'),
      h('div', { className: 'sd-strat-colhead' }, h('h3', null, say.play)),
      h(MapNotes, { market, mapKey, words: say }),
      h('div', { className: 'sd-strat-subhead' },
        h('span', { className: 'sd-strat-sub', style: { margin: 0 } }, shape === 'roles' ? 'Pools' : 'Segments'),
        editCol !== 'segs' ? h('button', { type: 'button', className: 'sd-strat-edit', onClick: openSegEdit }, 'Edit') : null),
      editCol === 'segs' ? h('div', { className: 'sd-strat-editor' },
        segDraft.map((row, idx) => h('div', { key: idx, className: 'sd-strat-erow' },
          h('div', { className: 'sd-strat-eseg' },
            h('input', { className: 'stoa-field', value: row.name, maxLength: 80, placeholder: shape === 'roles' ? 'Pool name' : 'Segment name', 'aria-label': (shape === 'roles' ? 'Pool ' : 'Segment ') + (idx + 1) + ' name',
              onChange: ev => setSegDraft(cur => cur.map((x, i) => i === idx ? { ...x, name: ev.target.value } : x)) }),
            h('input', { className: 'stoa-field', value: row.description, maxLength: 240, placeholder: 'Short description (optional)', 'aria-label': (shape === 'roles' ? 'Pool ' : 'Segment ') + (idx + 1) + ' description',
              onChange: ev => setSegDraft(cur => cur.map((x, i) => i === idx ? { ...x, description: ev.target.value } : x)) })),
          h('div', { className: 'sd-strat-eacts' },
            h('button', { type: 'button', className: 'sd-strat-eico', 'data-danger': '1', disabled: segDraft.length <= 1, title: 'Remove', 'aria-label': 'Remove segment',
              onClick: () => setSegDraft(cur => cur.filter((_, i) => i !== idx)) }, '×')))),
        h('button', { type: 'button', className: 'sd-strat-link', style: { marginTop: 2 }, disabled: segDraft.length >= 12,
          onClick: () => setSegDraft(cur => cur.concat([{ from: '', name: '', description: '' }])) }, shape === 'roles' ? '+ Add pool' : '+ Add segment'),
        h('div', { className: 'stoa-btns', style: { marginTop: 6 } },
          h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'primary', disabled: saving || !segDraft.some(s => s.name.trim()),
            onClick: () => saveEdit({ segments: segDraft.filter(s => s.name.trim()).map(s => ({ from: s.from, name: s.name.trim(), description: s.description.trim() })), was: opened.current }, shape === 'roles' ? 'Pools saved.' : 'Segments saved.') }, saving ? 'Saving…' : 'Save'),
          h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'quiet', onClick: () => setEditCol('') }, 'Cancel')))
        : segments.map(segment => h('div', { key: segment.name, className: 'sd-strat-row sd-strat-seg' }, h('span', null, segment.name, segment.about ? h('small', null, segment.about) : null),
          segment.now ? h('em', null, say.now(segment.now)) : h('em', null), h('b', { title: segment.count + ' ' + (segment.count === 1 ? say.thing : say.things) }, segment.count), segment.count ? squares(segment.fit) : null))),
    h('div', { className: 'sd-strat-col' },
      h('div', { className: 'sd-strat-n' }, '02'),
      h('div', { className: 'sd-strat-colhead' },
        h('h3', null, say.win),
        editCol !== 'win' ? h('button', { type: 'button', className: 'sd-strat-edit', onClick: openWinEdit }, 'Edit') : null),
      editCol === 'win' ? h('div', { className: 'sd-strat-editor' },
        winDraft.implications.map((text, idx) => h('div', { key: idx, className: 'sd-strat-erow' },
          h('input', { className: 'stoa-field', value: text, maxLength: 320, placeholder: 'Point ' + (idx + 1) + '…', 'aria-label': 'Point ' + (idx + 1),
            onChange: ev => setWinDraft(cur => ({ ...cur, implications: cur.implications.map((x, i) => i === idx ? ev.target.value : x) })) }),
          h('div', { className: 'sd-strat-eacts' },
            h('button', { type: 'button', className: 'sd-strat-eico', 'data-danger': '1', title: 'Remove point', 'aria-label': 'Remove point',
              onClick: () => setWinDraft(cur => ({ ...cur, implications: cur.implications.length > 1 ? cur.implications.filter((_, i) => i !== idx) : [''] })) }, '×')))),
        winDraft.implications.length < 5 ? h('button', { type: 'button', className: 'sd-strat-link', style: { marginTop: 2 },
          onClick: () => setWinDraft(cur => ({ ...cur, implications: cur.implications.concat(['']) })) }, '+ Add point') : null,
        h('label', { style: { marginTop: 4 } },
          h('small', { className: 'stoa-eyebrow' }, 'Summary reading'),
          h('textarea', { className: 'stoa-field sd-m-area', rows: 3, maxLength: 1600, value: winDraft.reading, placeholder: 'What the map says overall about how to win this market.',
            onChange: ev => setWinDraft(cur => ({ ...cur, reading: ev.target.value })) })),
        h('div', { className: 'stoa-btns', style: { marginTop: 4 } },
          h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'primary', disabled: saving,
            onClick: () => saveEdit({ implications: winDraft.implications.map(x => x.trim()).filter(Boolean), reading: winDraft.reading.trim(), was: opened.current }, 'How to win saved.') }, saving ? 'Saving…' : 'Save'),
          h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'quiet', onClick: () => setEditCol('') }, 'Cancel')))
        : (implications.length ? h('ol', null, implications.map((text, index) => h('li', { key: index }, text)))
          : reading ? h('p', { className: 'sd-strat-lead', title: reading }, reading)
            : h('div', null, h('p', { className: 'sd-strat-lead', 'data-empty': '1' }, say.noWin),
              h('button', { type: 'button', className: 'stoa-btn', onClick: read }, 'Ask Hermes to read the map'))),
      holds.length ? [h('div', { key: 'h', className: 'sd-strat-sub' }, say.uses),
        h('div', { key: 'c', className: 'sd-strat-chips' }, holds.map(hold => h('button', { type: 'button', key: hold.name, 'aria-pressed': lit('uses', hold.name), title: say.usesTitle(hold.count, market.holds_of),
          onClick: () => light('uses', hold.name, (say.people ? 'Works at: ' : 'Uses: ') + hold.name) }, hold.name, h('small', null, hold.share + '%'))))] : null,
      // A motion is a play for selling into a market; a search for one role has no use for one.
      say.motions ? h('div', { className: 'sd-strat-sub' }, 'Motions aimed here') : null,
      !say.motions ? null : aimed.slice(0, 3).map(motion => h('button', { type: 'button', key: motion.id, className: 'sd-strat-row sd-strat-motion', title: motion.goal || 'Open this motion', onClick: () => toMotion(motion.id) },
        h('span', null, motion.name), h('em', { 'data-status': motion.status }, motion.status_label), h('b', null, motion.impact.sourced ? motion.impact.sourced + ' sourced' : '›'))),
      say.motions ? h('button', { type: 'button', className: 'sd-strat-link', onClick: planOne }, aimed.length ? '+  Plan another motion' : '+  Plan a motion for this map') : null),
    h('div', { className: 'sd-strat-col' },
      h('div', { className: 'sd-strat-n' }, '03'),
      h('div', { className: 'sd-strat-colhead' },
        h('h3', null, say.needs),
        editCol !== 'reqs' ? h('button', { type: 'button', className: 'sd-strat-edit', onClick: openReqEdit }, 'Edit') : null),
      editCol === 'reqs' ? h('div', { className: 'sd-strat-editor' },
        reqDraft.map((row, idx) => h('div', { key: idx, className: 'sd-strat-erow' },
          h('input', { className: 'stoa-field', value: row.label, maxLength: 80, placeholder: 'Requirement ' + (idx + 1), 'aria-label': 'Requirement ' + (idx + 1),
            onChange: ev => setReqDraft(cur => cur.map((x, i) => i === idx ? { ...x, label: ev.target.value } : x)) }),
          h('div', { className: 'sd-strat-eacts' },
            h('button', { type: 'button', className: 'sd-strat-eico', disabled: idx === 0, title: 'Move up', 'aria-label': 'Move up', onClick: () => moveReq(idx, -1) }, '↑'),
            h('button', { type: 'button', className: 'sd-strat-eico', disabled: idx === reqDraft.length - 1, title: 'Move down', 'aria-label': 'Move down', onClick: () => moveReq(idx, 1) }, '↓'),
            h('button', { type: 'button', className: 'sd-strat-eico', 'data-danger': '1', title: 'Remove requirement', 'aria-label': 'Remove requirement',
              onClick: () => setReqDraft(cur => cur.filter((_, i) => i !== idx)) }, '×')))),
        reqDraft.length < 8 ? h('button', { type: 'button', className: 'sd-strat-link', style: { marginTop: 2 },
          onClick: () => setReqDraft(cur => cur.concat([{ from: '', label: '' }])) }, '+ Add requirement') : null,
        h('p', { className: 'sd-strat-shared' }, 'Renaming keeps existing checks. Targets with automatic fit re-score immediately.'),
        h('div', { className: 'stoa-btns', style: { marginTop: 4 } },
          h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'primary', disabled: saving,
            onClick: () => saveEdit({ requirements: reqDraft.filter(r => r.label.trim()).map(r => ({ from: r.from, label: r.label.trim() })), was: opened.current }, 'Requirements saved & map rescored.') }, saving ? 'Saving…' : 'Save & rescore'),
          h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'quiet', onClick: () => setEditCol('') }, 'Cancel')))
        : (rates.length ? [h('p', { key: 'p', className: 'sd-strat-lead' }, say.needsLead),
          rates.map(rate => h('button', { type: 'button', key: rate.label, className: 'sd-strat-row sd-strat-rate', 'aria-pressed': lit('req', rate.label),
            title: (rate.of ? rate.shown + ' of ' + rate.of + ' companies show it. ' : 'Not checked yet. ') + 'Press to light them up on the map.', onClick: () => light('req', rate.label, 'Shows: ' + rate.label) },
          h('span', null, rate.label), h('i', { className: 'sd-strat-meter' }, h('i', { style: { width: Math.max(2, rate.rate) + '%' } })), h('b', null, rate.of ? rate.rate + '%' : '—'))),
          h('button', { key: 'w', type: 'button', className: 'sd-strat-link', onClick: toWeights }, 'Change how much each one counts  ↓')]
          : h('p', { className: 'sd-strat-lead', 'data-empty': '1' }, say.noNeeds))),
    // A map is something people send on, and the plugin prints these on it. Say so where they are read and written.
    h('p', { className: 'sd-strat-shared sd-strat-foot' }, say.foot))
}

// -- the head of a map: its numbers, and putting it away ---------------------------------------------------------
/** The map by the numbers, each one large, above what the map says and above the picture. */
function MapNumbers({ market, list, who, updated, shape }) {
  const say = gtmWords(shape, market)
  const named = list.filter(c => c.buyer).length
  const employers = new Set(list.map(c => (c.uses || '').toLowerCase()).filter(Boolean)).size
  const cap = text => text.replace(/^./, ch => ch.toUpperCase())
  const items = [[list.length, cap(list.length === 1 ? say.thing : say.things), ''],
    [market.numbers.in_pipeline, say.inPipe, say.recruiting ? 'Companies on this map that someone in your pipeline comes from' : 'Companies from this map that are records in your pipeline'],
    [list.filter(c => c.reason).length, say.reasonCap, say.recruiting ? 'Something has happened there that would make people open to a move' : 'Something has happened there that makes now a good time'],
    // On a candidate map every dot is a person, so "people named" says nothing: where they work does.
    say.people ? [employers, employers === 1 ? 'Employer' : 'Employers', 'The companies these candidates work at now'] : [named, cap(named === 1 ? who.one : who.many) + ' named', '']]
  return h('div', { className: 'sd-mapnums', role: 'group', 'aria-label': 'This map by the numbers' },
    items.map(item => h('div', { key: item[1], title: item[2] || undefined }, h('b', null, item[0]), h('small', null, item[1]))),
    updated ? h('div', { className: 'sd-mapnums-when' }, h('b', null, updated), h('small', null, 'Updated')) : null)
}

const ARCHIVED = ['stoa', 'gtm', 'archived']
const mapsAgain = () => { queryClient.invalidateQueries({ queryKey: ARCHIVED }); queryClient.invalidateQueries({ queryKey: ['stoa'] }); queryClient.invalidateQueries({ queryKey: KEY }) }
const putBack = key => api('/app/maps/restore', { method: 'POST', body: { key } })
  .then(done => { mapsAgain(); host.notify({ kind: 'success', message: '“' + done.name + '” is back among your maps.' }) }).catch(error => host.notifyError(error, 'Not put back'))
const companies = n => n + (n === 1 ? ' company' : ' companies')

/** At the foot of the Maps view, when any map is archived: each one, to put back or to delete for good. It is here as
    well as in a map's menu because with every map archived there is no map, and so no menu, to find them in. */
function ArchivedMaps() {
  const kept = useQuery({ queryKey: ARCHIVED, queryFn: () => api('/app/maps/archived'), staleTime: 3000 }).data || []
  const [sure, setSure] = useState('')
  if (!kept.length) return null
  const day = stamp => { const when = stamp ? new Date(stamp) : null; return when && !isNaN(when) ? when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '' }
  const destroy = row => api('/app/maps/destroy', { method: 'POST', body: { key: row.key } })
    .then(done => { setSure(''); mapsAgain(); host.notify({ kind: 'success', message: '“' + done.name + '” was deleted, with ' + companies(done.companies) + '.' }) }).catch(error => host.notifyError(error, 'Not deleted'))
  return h('section', { className: 'sd-maps-archived', 'aria-label': 'Archived maps' },
    h('div', { className: 'stoa-eyebrow' }, 'Archived maps'),
    kept.map(row => h('div', { key: row.key, className: 'sd-maps-arow' },
      h('span', null, h('b', null, row.name), h('small', null, [companies(row.companies), row.pipeline_name, day(row.at) ? 'archived ' + day(row.at) : ''].filter(Boolean).join(' · '))),
      h('button', { type: 'button', className: 'stoa-btn', onClick: () => putBack(row.key) }, 'Put back'),
      sure === row.key ? h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'danger', title: 'The map and every company on it go for good. Records already in your pipeline stay.', onClick: () => destroy(row) }, 'Delete it for good')
        : h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'quiet', onClick: () => { setSure(row.key); setTimeout(() => setSure(now => (now === row.key ? '' : now)), 5000) } }, 'Delete…'))))
}
/** In the map's menu: put this map away, and the maps already put away, each of which a press puts back. */
function MapArchive({ market, pipe }) {
  const kept = useQuery({ queryKey: ARCHIVED, queryFn: () => api('/app/maps/archived'), staleTime: 3000 }).data || []
  const again = mapsAgain, back = putBack
  const away = () => api('/app/market/' + encodeURIComponent(market.id) + '/archive', { method: 'POST', body: {}, pipeline: pipe || '' })
    .then(done => { again(); host.notify({ kind: 'success', title: '“' + done.name + '” was archived', message: 'Nothing on it was lost. It is under Archived maps at the foot of this tab, to put back or delete.' }) })
    .catch(error => host.notifyError(error, 'Not archived'))
  const count = companies
  return [
    h('button', { key: 'away', type: 'button', role: 'menuitem', className: 'stoa-menuitem', onClick: away }, h('span', null, 'Archive this map'), h('small', null, 'Out of your lists, with everything on it kept. It can be put back.')),
    kept.length ? h('div', { key: 'rule', className: 'stoa-menurule' }) : null,
    kept.length ? h('div', { key: 'head', className: 'sd-menuhead' }, 'Archived · press one to put it back') : null,
    ...kept.map(row => h('button', { key: row.key, type: 'button', role: 'menuitem', className: 'stoa-menuitem', title: 'Put “' + row.name + '” back among your maps', onClick: () => back(row.key) },
      h('span', null, row.name), h('small', null, [count(row.companies), row.pipeline_name].filter(Boolean).join(' · ')))),
    kept.length ? h('div', { key: 'rule2', className: 'stoa-menurule' }) : null]
}

// -- the tab ----------------------------------------------------------------------------------------------------
const VIEWS = [['maps', 'Maps', 'Where we play, how we win, and what has to be true.'], ['motions', 'Motions', 'The campaigns and ideas that carry the go-to-market.'],
  ['assets', 'Assets', 'What you reach for when you sell: the deck, a one-pager, a case study, and the links worth having to hand.']]

/** What the Stoa page draws on its market tab in this app: Maps, Motions or Assets. `children` is the page's own market map. */
function GtmTab({ state, openRecord, showPipe, children }) {
  const view = useValue($gtmView)
  const [pinned, setPinned] = useState(() => { const kept = storage ? storage.get('gtm.view', '') : ''; return VIEWS.some(item => item[0] === kept) ? kept : 'maps' })
  const motions = useMotions().data, hub = useHub().data
  // A record a motion is credited with may be in another pipeline than the one showing: show that one, then open it.
  const open = (id, pipeline) => {
    if (pipeline && pipeline !== state.pipeline && showPipe && (state.pipelines || []).some(one => one.id === pipeline)) showPipe(pipeline)
    openRecord(id)
  }
  // A motion's map may be in another pipeline too. The page shows the first map of a pipeline; with several, pick it from the map's own menu.
  const toMap = motion => {
    const pipeline = String(motion.market_key || '').split(':')[0]
    if (pipeline && pipeline !== state.pipeline && showPipe && (state.pipelines || []).some(one => one.id === pipeline)) showPipe(pipeline)
    $gtmView.set('maps')
  }
  const pin = () => { setPinned(view); try { storage.set('gtm.view', view) } catch { /* no storage: it opens on Maps */ } }
  const pipes = state.pipelines || []
  const now = VIEWS.find(item => item[0] === view) || VIEWS[0]
  const shape = (state.playbook || {}).shape
  const tabName = marketTabLabel(shape)
  return h('div', { className: 'sd-gtm' },
    h('div', { className: 'sd-gtm-meta' },
      h('p', { className: 'sd-gtm-what' }, view === 'maps' ? gtmWords(shape).tab : now[2]),
      h('button', { type: 'button', className: 'sd-gtm-pin', 'aria-pressed': pinned === view, disabled: pinned === view, onClick: pin,
        title: pinned === view ? tabName + ' opens on ' + now[1] : 'Make ' + now[1] + ' the view ' + tabName + ' opens on' },
      h('svg', { width: 12, height: 12, viewBox: '0 0 14 14', 'aria-hidden': 'true' }, h('path', { d: 'M5 1.8h4l-.5 4 2 2.2v1H3.5V8l2-2.2zM7 9v3.6' })),
      pinned === view ? 'Opens here' : 'Pin as opening view')),
    view === 'maps' ? h('div', { className: 'sd-maps', role: 'tabpanel', 'aria-labelledby': 'sd-gtm-maps' },
      // A market map is kept with the pipeline it was made in. With several pipelines, say which one's maps these are.
      pipes.length > 1 && showPipe ? h('div', { className: 'sd-gtm-pipes' }, h('span', { className: 'stoa-sub' }, 'Maps are kept with a pipeline, and “Add to pipeline” adds to that one. Showing:'),
        pipes.map(one => h('button', { type: 'button', key: one.id, className: 'stoa-btn', 'data-on': one.id === state.pipeline ? '1' : '0', 'aria-pressed': one.id === state.pipeline, onClick: () => showPipe(one.id) }, one.name))) : null,
      children, h(ArchivedMaps))
      : view === 'assets' ? h('div', { role: 'tabpanel', 'aria-labelledby': 'sd-gtm-assets' }, h(AssetsView))
        : h('div', { role: 'tabpanel', 'aria-labelledby': 'sd-gtm-motions' }, h(Motions, { state, open, toMap })))
}

// The head of the Pipeline tab: which pipeline is showing, which of its searches, and its figures.
//
// Every pipeline on the desk is there by name with what it holds (leads, deals, candidates) and how many are open.
// Up to four sit in a row, the one showing filled in; more than four fold into one button that opens the list, so
// a desk with many pipelines keeps a head of one line.
//
// A pipeline is a way of working: its own stages. What there are many of is inside it: on a recruiting pipeline the
// searches, one for each client's role (the playbook's "group", so an account or a project on other playbooks).
// Beside the pipelines is the picker for those: every one, under its client, with how many are open in it, a box to
// find one by name once there are more than a few, and a place to open a new one. Choosing one narrows the board,
// and the list to it: it sets the page's own filter, the one its small "All searches" menu sets. While one is
// chosen the figures under the pickers are that search's, and the page's funnel, which is always the whole
// pipeline's, is put away so that nothing on the tab counts something else.
//
// Under them are a line on what this kind of pipeline is for and the pipeline's figures. A lead pipeline also says
// which deal pipeline it hands over to: a lead that reaches its last stage becomes a deal there by itself.
//
// Drawn inside the Stoa page, above its own funnel and board, with the page's own classes. The page hands in
// `showPipe`, its way of switching to another pipeline, and `filter`, its store of what the board is narrowed to.

const PKEY = ['stoa', 'gtm', 'pipelines']
const pipesAgain = () => queryClient.invalidateQueries({ queryKey: PKEY })

// What each kind of pipeline is for, in a line.
const FOR = {
  leads: 'The long list: people to work before there is a deal. A lead that reaches the last stage becomes a deal by itself.',
  deals: 'What is real: one record for each piece of business, from the first conversation to closed.',
  roles: 'Recruiting: one record for each candidate, from the first approach to placed, kept in searches. One for each client’s role.'
}

const ROW_MOST = 4       // pipelines shown side by side; more than this and they fold into one button

/** A button that opens a list under it. The list closes on a press anywhere else, or Escape. `children` is given the way to close it. */
function Drop({ label, sub, title, on, name, children }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null), list = useRef(null)
  // The list opens under its button and stays inside the tab: where it would run past the right edge it is moved
  // back by that much (never past the left edge), and where the tab is narrower than it, it is as wide as the tab.
  // Its find box takes the keys once it is in place, without the page being scrolled to it.
  useEffect(() => {
    const el = list.current, around = box.current && box.current.closest('.sd-p')
    if (!open || !el || !around) return
    const room = around.getBoundingClientRect(), from = box.current.getBoundingClientRect()
    el.style.maxWidth = Math.floor(room.width) + 'px'
    const over = el.getBoundingClientRect().right - room.right
    el.style.left = (over > 0 ? Math.max(room.left - from.left, -over) : 0) + 'px'
    const find = el.querySelector('input')
    if (find) find.focus({ preventScroll: true })
  }, [open])
  useEffect(() => {
    if (!open) return undefined
    const away = event => { if (box.current && !box.current.contains(event.target)) setOpen(false) }
    const key = event => { if (event.isComposing || event.keyCode === 229) return; if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key) }
  }, [open])
  return h('div', { ref: box, className: 'sd-drop', 'data-name': name },
    h('button', { type: 'button', className: 'sd-pp-item sd-drop-btn', 'data-on': on ? '1' : '0', title, 'aria-haspopup': 'true', 'aria-expanded': open, onClick: () => setOpen(!open) },
      h('b', null, h('span', null, label), h('i', { 'aria-hidden': true }, '▾')), h('small', null, sub)),
    open ? h('div', { ref: list, className: 'sd-drop-list' }, children(() => setOpen(false))) : null)
}

const holds = card => cap(card.records) + ' · ' + card.open + ' open' + (card.due ? ' · ' + card.due + ' due' : '')

/** The pipeline picker: every pipeline, by name, with what it holds and how many are open. A row of up to four; a list to open beyond that. */
function Picker({ cards, showing, pick }) {
  if (cards.length > ROW_MOST) {
    const now = cards.find(card => card.id === showing) || cards[0]
    return h(Drop, { name: 'pipelines', label: now.name, sub: holds(now), on: true, title: 'Your ' + cards.length + ' pipelines: show another' }, close =>
      cards.map(card => h('button', { type: 'button', key: card.id, className: 'sd-drop-row', 'aria-current': card.id === showing ? 'true' : undefined, 'data-on': card.id === showing ? '1' : '0',
        onClick: () => { close(); if (card.id !== showing) pick(card.id) } }, h('b', null, card.name), h('small', null, holds(card)))))
  }
  return h('div', { className: 'sd-pp', role: 'tablist', 'aria-label': 'Which pipeline is showing' }, cards.map(card =>
    h('button', { type: 'button', key: card.id, role: 'tab', className: 'sd-pp-item', 'aria-selected': card.id === showing, 'data-on': card.id === showing ? '1' : '0',
      title: card.id === showing ? card.name + ' is showing' : 'Show ' + card.name, onClick: () => { if (card.id !== showing) pick(card.id) } },
    h('b', null, card.name),
    h('small', null, holds(card)))))
}

const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase()
const FIND_FROM = 8      // with this many, a box to find one by name

/** The picker for what a pipeline is divided into: its searches (or accounts, or projects), each under its client.
    Choosing one narrows the board to it; "All" shows everything again. A new one is opened from the foot of the list. */
function GroupPick({ state, filter, openGroup, won, billing, currency }) {
  const terms = state.playbook.terms || {}
  const one = terms.group || 'group', many = terms.groups || 'groups'
  const groups = state.groups || []
  const f = filter.use(filter.store)
  const [find, setFind] = useState('')
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [client, setClient] = useState('')
  const [busy, setBusy] = useState(false)
  // How the pipeline is paid for decides what a new search is asked: on contract work the company is the one the
  // contract is with and there is no fee; on contingent work, the salary and the share of it that is the fee.
  const hourly = Boolean(billing && billing.type === 'contract'), fee = Boolean(billing && billing.type === 'contingent')
  const [salary, setSalary] = useState('')
  const [seatsSaid, setSeats] = useState('')
  const openings = Math.max(1, Math.round(Number(seatsSaid) || 1))
  const [said, setPct] = useState(null)         // the fee % typed for this search; until one is, the pipeline's usual
  const pct = said === null ? (billing && billing.fee_pct ? String(billing.fee_pct) : '') : said
  const each = fee && Number(salary) > 0 && Number(pct) > 0 ? Math.round(Number(salary) * Number(pct) / 100) : 0
  const whose = hourly && billing.client ? billing.client : client.trim()
  const chosen = f.group ? groups.find(group => same(group.name, f.group)) : null
  const running = groups.filter(group => group.status === 'open' || group.status === 'hold')
  // The board narrows by the name written on the records, so that is the name handed to it.
  const written = group => { const deal = (state.deals || []).find(d => same(d.group, group.name)); return deal ? deal.group : group.name }
  const choose = group => filter.set({ group: group ? written(group) : '' })
  const wanted = find.trim().toLowerCase()
  const shown = groups.filter(group => !wanted || group.name.toLowerCase().includes(wanted) || (group.client || '').toLowerCase().includes(wanted))
  const clients = [...new Set(groups.map(group => group.client).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  const live = shown.filter(group => group.status === 'open' || group.status === 'hold'), over = shown.filter(group => !live.includes(group))
  const sections = clients.map(who => [who, live.filter(group => group.client === who)]).concat([[clients.length ? 'No client yet' : '', live.filter(group => !group.client)]])
    .concat([['Finished', over]]).filter(section => section[1].length)
  const row = (group, close) => h('button', { type: 'button', key: group.key || group.name, className: 'sd-drop-row', 'data-on': chosen === group ? '1' : '0', 'data-dim': group.status === 'open' ? '0' : '1',
    'aria-current': chosen === group ? 'true' : undefined, onClick: () => { close(); choose(group) } },
  h('b', null, group.name), h('small', null, (group.status === 'open' ? '' : group.status_label + ' · ') + group.open + ' open' + (group.won ? ' · ' + group.won + ' ' + (won || 'won').toLowerCase() : '')))
  const add = async close => {
    setBusy(true)
    try {
      const made = await api('/group', { pipeline: state.pipeline || 'main', method: 'POST', body: Object.assign({ name: name.trim(), new: true }, whose ? { client: whose } : {},
        each ? { value: each, fields: { fee_type: 'Contingent', fee_pct: Number(pct) + '%', target_base: String(Number(salary)) } } : {}) })
      if (fee && openings > 1) await api('/group/openings', { pipeline: state.pipeline || 'main', method: 'POST', body: { name: (made && made.group && made.group.name) || name.trim(), openings } })
      queryClient.invalidateQueries({ queryKey: ['stoa'] })
      pipesAgain()
      filter.set({ group: (made && made.group && made.group.name) || name.trim() })
      setName(''); setClient(''); setSalary(''); setSeats(''); setAdding(false); close()
    } catch (error) { host.notifyError(error, 'Not opened') }
    setBusy(false)
  }
  if (!groups.length && state.playbook.shape !== 'roles') return null       // nothing to divide by, and not the kind that always is
  return h(Drop, { name: 'groups', on: Boolean(f.group), label: f.group ? (chosen ? chosen.name : f.group) : 'All ' + many,
    sub: f.group ? (chosen ? [chosen.client, chosen.open + ' open'].filter(Boolean).join(' · ') : 'nothing open in it') : running.length + ' running' + (clients.length > 1 ? ' · ' + clients.length + ' clients' : ''),
    title: 'Narrow the pipeline to one ' + one + ', or open a new one' }, close => [
    groups.length >= FIND_FROM ? h('input', { key: 'find', className: 'stoa-field sd-drop-find', value: find, placeholder: 'Find a ' + one + ' or a client', 'aria-label': 'Find a ' + one,
      onChange: event => setFind(event.target.value) }) : null,
    wanted ? null : h('button', { type: 'button', key: 'all', className: 'sd-drop-row', 'data-on': f.group ? '0' : '1', onClick: () => { close(); choose(null) } },
      h('b', null, 'All ' + many), h('small', null, 'the whole pipeline')),
    sections.map(([head, list]) => [head ? h('div', { key: 'h:' + head, className: 'sd-drop-head' }, head) : null, list.map(group => row(group, close))]),
    wanted && !shown.length ? h('p', { key: 'none', className: 'stoa-sub sd-drop-none' }, 'No ' + one + ' or client like that.') : null,
    chosen && openGroup ? h('button', { type: 'button', key: 'open', className: 'sd-drop-row sd-drop-act', onClick: () => { close(); openGroup(chosen.name) } },
      h('b', null, 'Open this ' + one + '’s page'), h('small', null, 'its client, its terms and who is on their side')) : null,
    adding ? h('div', { key: 'new', className: 'sd-drop-new' },
      h('input', { className: 'stoa-field', value: name, autoFocus: true, placeholder: state.playbook.shape === 'roles' ? 'The role: Head of Events' : 'Its name', 'aria-label': 'The new ' + one + '’s name',
        onChange: event => setName(event.target.value), onKeyDown: event => { if (event.key === 'Enter' && name.trim()) add(close) } }),
      hourly && billing.client ? h('p', { className: 'stoa-sub', style: { margin: 0 } }, 'For ' + billing.client + ', on the contract.')
        : h('input', { className: 'stoa-field', value: client, list: 'sd-drop-clients', placeholder: 'The client (optional)', 'aria-label': 'Its client',
          onChange: event => setClient(event.target.value), onKeyDown: event => { if (event.key === 'Enter' && name.trim()) add(close) } }),
      fee ? h('div', { className: 'sd-drop-pair', 'data-three': '1' },
        h('input', { className: 'stoa-field', type: 'number', min: 0, step: 'any', value: salary, placeholder: 'Salary for the role', 'aria-label': 'The salary for the role', onChange: event => setSalary(event.target.value) }),
        h('input', { className: 'stoa-field', type: 'number', min: 0, max: 100, step: 'any', value: pct, placeholder: 'Fee %', 'aria-label': 'The fee, as a percentage of the salary', onChange: event => setPct(event.target.value) }),
        h('input', { className: 'stoa-field', type: 'number', min: 1, max: 50, step: 1, value: seatsSaid, placeholder: 'Openings: 1', 'aria-label': 'How many seats the search is hiring for', onChange: event => setSeats(event.target.value) })) : null,
      fee ? h('p', { className: 'stoa-sub', style: { margin: 0 } }, each ? 'Each placement would bring ' + gtmMoney(each, currency) + (openings > 1 ? ', and there are ' + openings + ' openings: ' + gtmMoney(each * openings, currency) + ' in play once it has candidates.' : '.') : 'With a salary and a fee %, each candidate in it carries the fee they would bring.') : null,
      h('datalist', { id: 'sd-drop-clients' }, clients.map(who => h('option', { key: who, value: who }))),
      h('div', { className: 'stoa-btns' }, h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'primary', disabled: busy || !name.trim(), onClick: () => add(close) }, 'Open the ' + one),
        h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'quiet', onClick: () => setAdding(false) }, 'Cancel')))
      : h('button', { type: 'button', key: 'add', className: 'sd-drop-row sd-drop-act', onClick: () => setAdding(true) }, h('b', null, '+  New ' + one), h('small', null, 'for a client, in this pipeline'))])
}


// How a recruiting pipeline is paid for (web/billing.js): by the placement, or by the hour.
const contract = card => Boolean(card && card.billing && card.billing.type === 'contract')

/** The figures of the pipeline that is showing. A lead pipeline also says where its leads go when they are ready.
    A contract pipeline counts candidates: it has no money on this side. */
function Figures({ card, data }) {
  const lead = card.kind === 'lead', hours = contract(card)
  const setTarget = async to => {
    try { queryClient.setQueryData(PKEY, await api('/app/pipelines/handover', { method: 'POST', body: { pipeline: card.id, to } })) } catch (error) { host.notifyError(error, 'Not changed') }
  }
  return h('div', { className: 'sd-mo-totals sd-p-figs', 'data-kind': card.kind },
    h(Cell, { label: 'Open ' + card.records, value: String(card.open) }),
    lead || hours ? null : h(Cell, { label: 'In play', value: gtmMoney(card.value, card.currency), sub: card.billing && card.value ? 'each search once, for each opening left' : '' }),
    h(Cell, { label: 'Due', value: card.due ? String(card.due) : '—', tone: card.due ? 'warn' : '', sub: card.due ? 'a next step is due' : '' }),
    h(Cell, { label: card.won_label, value: lead ? String(card.won) : hours ? (card.won ? String(card.won) : '—') : gtmMoney(card.won_value, card.currency),
      sub: lead || hours ? '' : card.won ? card.won + ' closed' : '', tone: !lead && card.won ? 'good' : '' }),
    h(Cell, { label: 'Lost', value: card.lost ? String(card.lost) : '—' }),
    lead && !data.tour ? h('div', { className: 'sd-mo-cell sd-p-hand' }, h('small', null, 'At “' + card.won_label + '”, opens a deal in'),
      h('select', { className: 'stoa-select', value: card.hands_to || '', 'aria-label': 'The deal pipeline ' + card.name + ' hands over to', onChange: event => setTarget(event.target.value) },
        h('option', { value: '' }, 'nowhere'), data.deal_pipelines.map(one => h('option', { key: one.id, value: one.id }, one.name))),
      h('span', null, card.handed ? card.handed + ' handed over so far' : 'none handed over yet')) : null)
}

/** The figures of the one search (account, project) the pipeline is narrowed to. */
function GroupFigures({ group, card, one }) {
  const hours = contract(card), seats = openingsOf(group)
  return h('div', { className: 'sd-mo-totals sd-p-figs', 'data-kind': card.kind },
    h(Cell, { label: 'Open in this ' + one, value: String(group.open) }),
    card.kind === 'lead' || hours ? null : h(Cell, { label: 'In play', value: gtmMoney(group.open_value, card.currency),
      sub: !card.billing ? '' : !seatsLeft(group) ? (group.status === 'done' || group.status === 'closed' ? 'the search is ' + group.status_label.toLowerCase() : seats > 1 ? 'all ' + seats + ' openings filled' : 'its opening is filled')
        : seats > 1 ? seatsLeft(group) + ' of ' + seats + ' openings to fill' : '' }),
    h(Cell, { label: card.won_label, value: group.won ? String(group.won) : '—', sub: group.won_value && !hours ? gtmMoney(group.won_value, card.currency) : '', tone: group.won ? 'good' : '' }),
    h(Cell, { label: 'Lost', value: group.lost ? String(group.lost) : '—' }),
    h(Cell, { label: 'Client side', value: group.people ? String(group.people) : '—', sub: group.people ? (group.people === 1 ? 'person' : 'people') + ' named' : '' }))
}

function NewPipeline({ start, done }) {
  const [kind, setKind] = useState(start || 'leads')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const kinds = [['leads', 'Lead pipeline', 'A long list of people to work: identified, contacted, in conversation. When one is ready it is handed over to a deal pipeline.'],
    ['deals', 'Deal pipeline', 'Fewer, richer records: one for each deal with a company, from first call to closed.'],
    ['roles', 'Recruiting pipeline', 'For filling open roles: one record for each candidate, kept in searches. Paid by the placement, or by the hour: you say which next.']]
  const add = async () => {
    setBusy(true)
    try {
      const made = await api('/pipeline/setup', { method: 'POST', body: { verb: 'add', shape: kind, name: name.trim() } })
      pipesAgain()
      done(made && made.added ? made.added.id : '', kind)
    } catch (error) { host.notifyError(error, 'Not added') }
    setBusy(false)
  }
  return h('div', { className: 'stoa-box sd-p-new' },
    h('div', { className: 'stoa-eyebrow' }, 'A new pipeline'),
    h('div', { className: 'sd-p-kinds' }, kinds.map(([id, title, words]) => h('button', { type: 'button', key: id, className: 'sd-p-kind', 'aria-pressed': kind === id, 'data-on': kind === id ? '1' : '0', onClick: () => setKind(id) },
      h('b', null, title), h('span', { className: 'stoa-sub' }, words)))),
    h('div', { className: 'sd-p-newrow' },
      h('input', { className: 'stoa-field', value: name, autoFocus: true, placeholder: kind === 'leads' ? 'Outbound leads, Event leads…' : kind === 'deals' ? 'New business, Renewals…' : 'The client’s name, or Contract work…', 'aria-label': 'The pipeline\'s name',
        onChange: event => setName(event.target.value), onKeyDown: event => { if (event.key === 'Enter' && name.trim()) add() } }),
      h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'primary', disabled: busy || !name.trim(), onClick: add }, 'Add the pipeline'),
      h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'quiet', onClick: () => done('') }, 'Cancel')),
    h('p', { className: 'stoa-sub', style: { margin: '8px 0 0' } }, 'It starts with the usual stages for its kind. Change them on the Setup tab once it is open.'))
}

/** What the Stoa page draws at the head of its Pipeline tab in this app. The page's own funnel and board follow it. */
function PipelinesHead({ state, showPipe, filter, openGroup, hideFigures }) {
  const query = useQuery({ queryKey: PKEY, queryFn: () => api('/app/pipelines/overview'), staleTime: 1500, refetchInterval: 30000 })
  const [adding, setAdding] = useState(false)
  const f = filter ? filter.use(filter.store) : null
  const data = query.data
  if (!data) return null
  const cards = data.pipelines
  const card = cards.find(one => one.id === state.pipeline) || cards.find(one => one.id === data.showing) || cards[0]
  if (!card) return null
  const terms = (state.playbook || {}).terms || {}, one = terms.group || 'group', many = terms.groups || 'groups'
  const narrowed = f && f.group ? (state.groups || []).find(group => same(group.name, f.group)) : null
  const multi = cards.length > 1
  const canAddPipe = !data.tour && !adding
  const hasGroupPick = Boolean(filter && state.playbook)
  const showBar = multi || hasGroupPick || canAddPipe
  const hidingFigures = Boolean(hideFigures && !narrowed && !(card.kind === 'lead' && !data.tour))
  return h('div', { className: 'sd-p', 'data-narrowed': narrowed ? '1' : '0', 'data-compact-head': hidingFigures ? '1' : '0' },
    showBar ? h('div', { className: 'sd-pp-bar', 'data-compact': multi ? '0' : '1' },
      multi ? h('span', { className: 'stoa-eyebrow sd-pp-label' }, 'Pipelines') : null,
      multi ? h(Picker, { cards, showing: card.id, pick: showPipe }) : null,
      hasGroupPick ? h(GroupPick, { state, filter, openGroup, won: card.won_label, billing: card.billing, currency: card.currency }) : null,
      canAddPipe ? h('button', { type: 'button', className: 'stoa-btn sd-p-add', onClick: () => setAdding(true) }, '+  New pipeline') : null) : null,
    narrowed ? h('p', { className: 'sd-gtm-what sd-p-one' },
      h('b', null, narrowed.name), narrowed.client ? ' · for ' + narrowed.client : ' · no client on it yet', narrowed.status === 'open' ? '' : ' · ' + narrowed.status_label.toLowerCase(), ' ',
      openGroup ? h('button', { type: 'button', className: 'stoa-btn', onClick: () => openGroup(narrowed.name) }, 'Open the ' + one + '’s page') : null,
      card.billing && card.billing.type === 'contingent' ? h('label', { className: 'sd-p-seats', title: 'How many seats this ' + one + ' is hiring for. What is in play counts its fee once for each.' },
        h('span', { className: 'stoa-sub' }, 'Openings'),
        h('select', { className: 'stoa-select', value: String(Math.min(10, openingsOf(narrowed))), 'aria-label': 'Openings in this ' + one,
          onChange: async event => {
            try { await api('/group/openings', { pipeline: card.id, method: 'POST', body: { name: narrowed.name, openings: Number(event.target.value) } }); queryClient.invalidateQueries({ queryKey: ['stoa'] }) }
            catch (error) { host.notifyError(error, 'Not changed') }
          } },
          [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => h('option', { key: n, value: String(n) }, String(n))))) : null,
      h('button', { type: 'button', className: 'stoa-btn', 'data-kind': 'quiet', onClick: () => filter.set({ group: '' }) }, 'Show all ' + many))
      : null,
    card.billing ? h(Billing, { key: card.id, state }) : null,
    adding ? h(NewPipeline, { start: card.shape in FOR ? card.shape : 'deals',
      done: id => { setAdding(false); if (id) showPipe(id) } }) : null,
    narrowed ? h(GroupFigures, { group: narrowed, card, one }) : (hidingFigures ? null : h(Figures, { card, data })))
}
  /** What the GTM tab is showing, in words for the agent: the view, and the map or motion that is open. */
  function gtmLooking(market) {
    const view = $gtmView.get(), bits = [view === 'motions' ? 'the Motions view' : view === 'assets' ? 'the Assets view' : 'the Maps view']
    if (view === 'maps' && market) bits.push('the market map showing is “' + market + '”')
    if (view === 'motions' && $motionOpen.get()) {
      const listed = queryClient.getQueryData(KEY.concat(['list']))
      const motion = listed && (listed.motions || []).find(one => one.id === $motionOpen.get())
      if (motion) bits.push('the motion open is “' + motion.name + '”')
    }
    return bits
  }
  return { $gtmView, $motionAsk, GtmTab, MapStrategy, MapNumbers, MapArchive, PipelinesHead, gtmLooking, AddToMotion, RecordMotions }
})()
const { $gtmView, $motionAsk, GtmTab, MapStrategy, MapNumbers, MapArchive, PipelinesHead, gtmLooking, AddToMotion, RecordMotions } = GTM
