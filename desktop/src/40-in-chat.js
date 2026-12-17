// -- drawn inside a reply: ::stoa-card{id="…"} and ::stoa-map{market="…"} ------------------------
// Attributes are model output: checked, and nothing is drawn when they do not name something real.
// -- parts drawn in a conversation ------------------------------------------------------------------------
// The agent writes a line such as ::stoa-card{id="..."} and the app draws the live part there. On a desk with more than
// one pipeline the line also names its pipeline (pipeline="p2"), and the part shows that pipeline whatever the page is
// showing: a chat with a Bot that keeps one client's pipeline, say. A line without one (an older chat) is the page's.
const pipeAttr = attrs => {
  const pipe = String((attrs && attrs.pipeline) || '').trim()
  return /^(main|p[0-9]{1,3})$/.test(pipe) ? pipe : null
}

/** The name of the pipeline a desk state is for, when the desk has more than one ('' otherwise). */
function pipeName(state) {
  const pipes = (state && state.pipelines) || []
  if (pipes.length < 2) return ''
  const found = pipes.find(item => item.id === state.pipeline)
  return found ? found.name : ''
}

/** Open the Stoa page on one tab, showing the pipeline a part drawn in a chat is about. */
function openDesk(tab, pipe) {
  if (pipe) {
    const id = pipe === 'main' ? '' : pipe
    if ($pipe.get() !== id) { $pipe.set(id); if (storage) storage.set('pipe', id); refresh() }
  }
  $tab.set(tab)
  host.navigate('/stoa')
}

// Today in a chat: the lists about records, with the same buttons as the page. What needs the page (lists waiting for
// approval, months to bill) is counted at the foot, with a way there.
const CHAT_DAY = ['overdue', 'due_today', 'drafts', 'invoices_overdue', 'to_invoice', 'quiet', 'new', 'unplanned']
const CHAT_ROWS = 5

// A host that keeps every setting in one place (the Stoa Mac app, which sets `window.__stoaOpenSetup`) draws the Setup
// tab's own part there, by itself, and takes the tab off this page's bar. Under Hermes none of this is used.
function SetupAlone({ go }) {
  const state = useDesk('').data
  return h('div', { className: 'stoa stoa-alone' }, h(Style), h('div', { className: 'stoa-wrap' }, state ? h(Setup, { state, go: go || (() => {}) }) : h('p', { className: 'stoa-sub' }, 'Loading…')))
}
function SetupElsewhere({ back }) {
  useEffect(() => { window.__stoaOpenSetup(); back() }, [])
  return null
}
if (STANDALONE) window.__stoaSetup = SetupAlone

function TodayInChat({ attrs, sessionId }) {
  const pipe = pipeAttr(attrs)
  const query = useDesk(pipe)
  const [openId, setOpenId] = useState('')
  const [form, setForm] = useState(null) // the row with its "what comes next" form open: { id, mode }
  const [busy, setBusy] = useState('')
  const state = query.data
  if (!state || !state.today || !state.playbook) return null
  const pb = state.playbook, day = state.today, counts = day.counts || {}
  const here = sessionId ?? null
  const byId = new Map((state.deals || []).map(deal => [deal.id, deal]))
  const run = (id, body) => { setBusy(id); return act(id, body, here, pipe).then(() => setBusy('')) }
  const facts = dayFacts(pb)
  const name = pipeName(state)
  const where = name ? ' (the ' + name + ' pipeline)' : ''
  const snooze = deal => h(Snooze, { key: 'snooze', deal, busy: busy === deal.id, run: body => run(deal.id, body) })
  const moves = {
    overdue: deal => [h(Btn, { key: 'done', kind: 'go', title: 'Log it as done and say what comes next', onClick: () => setForm({ id: deal.id, mode: 'done' }) }, '✓  Done'),
      h(Btn, { key: 'draft', title: 'Hermes drafts what this step needs', onClick: () => draftFor(deal, false, here, pipe, where) }, 'Draft it'), snooze(deal)],
    drafts: deal => [h(Btn, { key: 'write', kind: 'go', onClick: () => toChat('Do the writing task waiting on ' + deal.name + ' on the Stoa desk' + where + ' (record ' + deal.id + ').', here) }, 'Write it now')],
    invoices_overdue: (deal, row) => [
      h(Btn, { key: 'paid', kind: 'go', title: 'Everything still owed came in', onClick: () => bill(deal.id, { verb: 'pay', invoice: String(row.invoice) }, pipe) }, 'Paid'),
      h(Btn, { key: 'remind', title: 'Hermes drafts a payment reminder', onClick: () => toChat('On the Stoa desk' + where + ', ' + deal.name + ' (record ' + deal.id + ') has an invoice'
        + (row.number ? ' #' + row.number : '') + ' with ' + exact(row.owed, pb.currency) + ' still owed, ' + row.days + ' days past due. Draft a short, polite payment reminder and show me.', here) }, 'Draft a reminder'),
      snooze(deal)],
    to_invoice: deal => [h(Btn, { key: 'open', kind: 'go', title: 'Open the record: its invoices are at the foot', onClick: () => setOpenId(deal.id) }, 'Add invoice'), snooze(deal)],
    quiet: deal => [h(Btn, { key: 'draft', kind: 'go', title: 'Hermes drafts a follow-up from the record and its log', onClick: () => draftFor(deal, true, here, pipe, where) }, 'Draft a nudge'), snooze(deal)],
    new: deal => [h(Btn, { key: 'plan', kind: 'go', onClick: () => setForm({ id: deal.id, mode: 'plan' }) }, 'Plan the next step')],
    unplanned: (deal, row) => [h(Btn, { key: 'plan', kind: 'go', onClick: () => setForm({ id: deal.id, mode: 'plan' }) }, 'Plan the ' + (row.delivery || 'next').toLowerCase() + ' step')]
  }
  moves.due_today = moves.overdue
  const lists = CHAT_DAY.map(key => ({ ...TODAY_LISTS.find(item => item.key === key), rows: day[key] || [] })).filter(list => list.rows.length)
  const row = (list, item) => {
    const deal = byId.get(item.id)
    if (!deal) return null
    const [sub, right] = facts[list.key](deal, item)
    const opened = openId === deal.id
    return h('div', { key: list.key + deal.id + ':' + (item.invoice || ''), className: 'stoa-trow', 'data-open': opened ? '1' : '0' },
      h('button', { type: 'button', className: 'stoa-tmain', title: opened ? 'Close the record' : 'Open the record here', 'aria-expanded': opened, onClick: () => setOpenId(opened ? '' : deal.id) },
        h('i', { className: 'stoa-dot', 'data-tone': list.tone }),
        h('span', { className: 'stoa-grow' },
          h('span', { className: 'stoa-name stoa-clip', style: { display: 'block' } }, deal.name,
            deal.value ? h('span', { className: 'stoa-sub', style: { fontWeight: 400 } }, '  ' + money(deal.value, pb.currency)) : null),
          h('span', { className: 'stoa-sub stoa-clip', style: { display: 'block' } }, sub))),
      right ? h('span', { className: 'stoa-num', 'data-tone': list.tone }, right) : null,
      h('span', { className: 'stoa-tacts' }, (moves[list.key] || moves.new)(deal, item)),
      form && form.id === deal.id ? h(NextStep, { deal, mode: form.mode, close: () => setForm(null) }) : null,
      opened ? h('div', { className: 'stoa-chatrec' }, h(Record, { id: deal.id, state, sessionId: here, close: () => setOpenId('') })) : null)
  }
  const elsewhere = [
    counts.approvals ? plural(counts.approvals, 'list waiting for your approval', 'lists waiting for your approval') : '',
    (day.to_bill || []).length ? plural(day.to_bill.length, 'month to bill', 'months to bill') : '',
    (day.client_overdue || []).length ? plural(day.client_overdue.length, 'client invoice overdue', 'client invoices overdue') : '',
    counts.coming ? counts.coming + ' coming up this week' : '',
    counts.snoozed ? counts.snoozed + ' snoozed' : ''].filter(Boolean)
  return h(InPipe.Provider, { value: pipe }, h('div', { className: 'stoa stoa-box stoa-chatwide stoa-chatday' }, h(Style),
    h('div', { className: 'stoa-chathead' },
      h('div', { className: 'stoa-grow' },
        h('div', { className: 'stoa-eyebrow' }, 'Today' + (name ? ' · ' + name : '') + (state.tour ? ' · sample data' : '')),
        h('div', { className: 'stoa-name', style: { fontSize: 15, marginTop: 2 } },
          day.needs ? plural(day.needs, 'thing needs you', 'things need you') : 'Nothing needs you today'))),
    lists.length ? lists.map(list => h('section', { key: list.key, className: 'stoa-chatlist' },
      h('div', { className: 'stoa-chatlisthead', title: list.help },
        h('b', { className: 'stoa-foldcount', 'data-tone': list.tone || '' }, String(counts[list.key] || list.rows.length)),
        h('span', { className: 'stoa-eyebrow' }, list.key === 'to_invoice' ? pb.won.label + ', not invoiced' : list.title)),
      list.rows.slice(0, CHAT_ROWS).map(item => row(list, item)),
      list.rows.length > CHAT_ROWS ? h('div', { className: 'stoa-sub', style: { padding: '4px 0 0 23px' } }, 'and ' + (list.rows.length - CHAT_ROWS) + ' more on the desk') : null))
      : h('p', { className: 'stoa-sub', style: { margin: 0 } }, (state.deals || []).length ? 'No next step is due and nobody has gone quiet.' : 'The desk is empty.'),
    h('div', { className: 'stoa-chatfoot' },
      h('span', { className: 'stoa-sub' }, elsewhere.join(' · ')),
      h(Btn, { kind: 'quiet', onClick: () => openDesk('today', pipe) }, 'Open the desk  ›'))))
}

// One report in a chat: its chart, worked out from the desk each time it is drawn, the records behind a bar, and Keep or
// Discard while it is a draft Hermes made.
const CHAT_PERIODS = [['30', 'Last 30 days'], ['90', 'Last 90 days'], ['quarter', 'This quarter'], ['year', 'This year'], ['all', 'All time']]

function ReportInChat({ attrs, sessionId }) {
  const pipe = pipeAttr(attrs)
  const asked = String((attrs && attrs.id) || '').trim()
  const valid = /^[a-z0-9][a-z0-9-]{0,48}$/i.test(asked)
  const [id, setId] = useState(asked)
  const [period, setPeriod] = useState(() => (CHAT_PERIODS.some(item => item[0] === (attrs && attrs.period)) ? attrs.period : '90'))
  const [sel, setSel] = useState('')
  const [openId, setOpenId] = useState('')
  const [busy, setBusy] = useState(false)
  const [gone, setGone] = useState(false)
  const desk = useDesk(pipe)
  const own = pipe ? { pipeline: pipe } : {}
  const query = useQuery({ queryKey: ['stoa', 'report', 'in', pipe || '', id, period],
    queryFn: () => rest('/reports/' + encodeURIComponent(id) + '?period=' + encodeURIComponent(period) + '&compare=1', pipe ? own : undefined),
    enabled: valid && !gone, staleTime: 1500, retry: false })
  if (!valid) return null
  const frame = (...children) => h(InPipe.Provider, { value: pipe }, h('div', { className: 'stoa stoa-box stoa-chatwide stoa-rep' }, h(Style), ...children))
  if (gone) return frame(h('p', { className: 'stoa-sub', style: { margin: 0 } }, 'Discarded. Nothing on the desk was touched.'))
  const result = query.data, state = desk.data
  if (query.error && !result) return frame(h('p', { className: 'stoa-sub', style: { margin: 0 } }, 'That report is not on the desk any more.'))
  if (!result || !state || !state.playbook) return frame(h('p', { className: 'stoa-sub', style: { margin: 0 } }, 'Working it out…'))
  const pb = state.playbook, here = sessionId ?? null
  const press = async verb => {
    setBusy(true)
    try {
      const out = await rest('/reports/' + encodeURIComponent(result.id), { method: 'POST', body: { verb }, ...own })
      if (out && out.ok === false) host.notify({ kind: 'warning', message: out.error || 'That could not be done.' })
      else if (verb === 'discard') setGone(true)
      else {
        if (out && out.id && out.id !== id) setId(out.id)
        host.notify({ kind: 'success', message: 'Kept. It is under Insights.' })
      }
      refresh()
    } catch (error) {
      host.notifyError(error, 'Stoa could not change the report')
    }
    setBusy(false)
  }
  const picked = (result.rows || []).find(item => item.key === sel && (item.records || []).length) || null
  const name = pipeName(state)
  return frame(
    h('div', { className: 'stoa-chathead' },
      h('div', { className: 'stoa-grow', style: { minWidth: 0 } },
        h('div', { className: 'stoa-eyebrow' }, 'Report' + (name ? ' · ' + name : '')),
        h('div', { className: 'stoa-name', style: { fontSize: 15, marginTop: 2 } }, result.title),
        result.line ? h('div', { className: 'stoa-sub' }, result.line) : null),
      result.period ? h('select', { className: 'stoa-select', 'aria-label': 'Period', value: period, onChange: event => { setPeriod(event.target.value); setSel('') } },
        CHAT_PERIODS.map(item => h('option', { key: item[0], value: item[0] }, item[1]))) : null),
    result.draft ? h('div', { className: 'stoa-repdraft', role: 'status', style: { marginBottom: 10 } },
      h('span', null, h('b', null, result.replaces ? 'Hermes made a new version of a report.' : 'Hermes made this report.'), ' It is a draft until you keep it.'),
      h('div', null,
        h(Btn, { kind: 'go', disabled: busy, onClick: () => press('keep') }, result.replaces ? 'Keep it in place of the old one' : 'Keep it'),
        h(Btn, { disabled: busy, onClick: () => press('discard') }, 'Discard'))) : null,
    result.empty ? h('p', { className: 'stoa-sub', style: { margin: 0 } }, result.empty) : h(RepBody, { result, pb, sel, onPick: key => { setSel(key); setOpenId('') } }),
    result.empty ? null : h('div', { style: { marginTop: 8 } }, h(RepLegend, { result })),
    h(RepSays, { says: result.says }),
    picked ? h('div', { className: 'stoa-chatlist' },
      h('div', { className: 'stoa-chatlisthead' }, h('span', { className: 'stoa-eyebrow' }, 'The ' + plural(picked.records.length, pb.terms.deal, pb.terms.deals) + ' behind ' + picked.label)),
      picked.records.slice(0, 8).map(item => h('div', { key: item.id, className: 'stoa-trow', 'data-open': openId === item.id ? '1' : '0' },
        h('button', { type: 'button', className: 'stoa-tmain', 'aria-expanded': openId === item.id, onClick: () => setOpenId(openId === item.id ? '' : item.id) },
          h('i', { className: 'stoa-dot', 'data-tone': '' }),
          h('span', { className: 'stoa-grow' },
            h('span', { className: 'stoa-name stoa-clip', style: { display: 'block' } }, item.name),
            h('span', { className: 'stoa-sub stoa-clip', style: { display: 'block' } }, [item.stage, item.company || item.group].filter(Boolean).join(' · ')))),
        h('span', { className: 'stoa-num' }, result.unit === 'days' ? item.days + 'd' : money(item.value, pb.currency) || ''),
        openId === item.id ? h('div', { className: 'stoa-chatrec' }, h(Record, { id: item.id, state, sessionId: here, close: () => setOpenId('') })) : null)),
      picked.records.length > 8 ? h('div', { className: 'stoa-sub', style: { padding: '4px 0 0 23px' } }, 'and ' + (picked.records.length - 8) + ' more in the report on the desk') : null) : null,
    h('div', { className: 'stoa-chatfoot' },
      h('span', { className: 'stoa-sub' }, (result.rows || []).some(item => (item.records || []).length) && !picked ? 'Press a bar\'s name to see what is behind it.' : ''),
      h('span', { className: 'stoa-btns', style: { margin: 0 } },
        h(Btn, { kind: 'quiet', title: 'Sends these figures to Hermes in this chat', onClick: () => toChat('Read the Stoa report "' + result.title + '" with gtm_report (action "read", report "'
          + result.id + '", period "' + period + '"' + (name ? ', pipeline "' + name + '"' : '') + ') and tell me what stands out and what you would do about it.', here) }, 'Ask about it'),
        h(Btn, { kind: 'quiet', onClick: () => { setRep({ open: result.id, list: false, making: false, period }); openDesk('reports', pipe) } }, 'Open on the desk  ›'))))
}

function CardInChat({ attrs, sessionId }) {
  const pipe = pipeAttr(attrs)
  const query = useDesk(pipe)
  const id = String((attrs && attrs.id) || '').trim()
  if (!id || id.length > 80 || /[\s/\\]/.test(id) || !query.data) return null
  return h(InPipe.Provider, { value: pipe }, h('div', { className: 'stoa stoa-inchat' }, h(Style), h(Record, { id, state: query.data, sessionId: sessionId ?? null })))
}

function MapInChat({ attrs, sessionId }) {
  const pipe = pipeAttr(attrs)
  const query = useDesk(pipe)
  const want = String((attrs && attrs.market) || '').trim().toLowerCase()
  if (!query.data || want.length > 120) return null
  const markets = query.data.markets
  const market = markets.find(item => item.id === want || item.name.toLowerCase() === want) || (want ? null : markets[0])
  if (!market) return null
  return h(InPipe.Provider, { value: pipe }, h('div', { className: 'stoa stoa-box', style: { margin: '6px 0', maxWidth: 760 } }, h(Style),
    h(Market, { market, sessionId: sessionId ?? null, compact: true })))
}

function ReviewInChat({ attrs }) {
  const id = String((attrs && attrs.id) || '').trim()
  if (!/^in-[0-9a-f]{8}$/.test(id)) return null
  return h('div', { className: 'stoa', style: { margin: '6px 0', maxWidth: 620 } }, h(Style), h(Review, { id }))
}

export default {
  id: 'stoa',
  name: 'Stoa',
  register(ctx) {
    storage = ctx.storage
    try { $pipe.set(String((storage && storage.get('pipe', '')) || '')) } catch { /* no storage: the first pipeline */ }
    // Every request names the pipeline the page is showing (an opaque id such as p2, never its name).
    // A part drawn in a chat may name its own: rest(path, { pipeline: 'p2', ... }). 'main' is the first.
    rest = (path, options) => {
      const { pipeline, ...rest_ } = options || {}
      const pipe = typeof pipeline === 'string' ? pipeline : $pipe.get()
      return ctx.rest(pipe && pipe !== 'main' ? path + (path.includes('?') ? '&' : '?') + 'pipeline=' + encodeURIComponent(pipe) : path, options ? rest_ : options)
        .then(answer => seenAnswer(path, pipe, answer))        // how the pipeline is paid for is noted, and a contract pipeline's fees are left out
    }
    try { $folds.set({ ...(storage.get('folds', {}) || {}) }) } catch { /* no storage: every group starts closed */ }
    try { const savedPins = storage.get('pins', []); if (Array.isArray(savedPins)) $pins.set(savedPins) } catch {}
    try { const savedRecents = storage.get('recents', []); if (Array.isArray(savedRecents)) $recents.set(savedRecents) } catch {}
    try { const savedBoardViews = storage.get('savedViews', []); if (Array.isArray(savedBoardViews)) $savedViews.set(savedBoardViews) } catch {}
    try { const view = storage.get('gtm.view', ''); if (['maps', 'motions', 'assets'].includes(view)) $gtmView.set(view) } catch { /* no storage: the GTM tab opens on Maps */ }
    try {
      const savedNav = readNavStorage()
      const skipSetup = typeof window !== 'undefined' && Boolean(window.__stoaOpenSetup)
      if (savedNav.tab && !(savedNav.tab === 'setup' && skipSetup)) $tab.set(savedNav.tab)
      if (savedNav.todaySub) $todaySub.set(savedNav.todaySub)
      if (savedNav.cashSub) $cashSub.set(savedNav.cashSub)
      if (savedNav.view) $view.set(savedNav.view)
      if (savedNav.gtmView) $gtmView.set(savedNav.gtmView)
      if (savedNav.repList !== null) $rep.set({ ...$rep.get(), list: savedNav.repList })
    } catch { /* no saved nav: defaults stand */ }
    for (const lane of Object.keys(LANES)) {
      const was = (ctx.storage.get(LANES[lane].key, {}) || {}).model
      if (was && typeof was.model === 'string' && typeof was.provider === 'string') setModel({ [lane]: { model: was.model, provider: was.provider, ...(typeof was.effort === 'string' && was.effort ? { effort: was.effort } : {}) } })
    }
    const lastRep = ctx.storage.get('reports', {}) || {}
    if (['30', '90', 'quarter', 'year', 'all'].includes(lastRep.period)) $rep.set({ ...$rep.get(), period: lastRep.period, compare: lastRep.compare !== false })
    const kept = ctx.storage.get('filter', {}) || {}      // an older version kept every filter, a picked-out stage included: take only these two
    $filter.set({ ...NO_FILTER, owner: typeof kept.owner === 'string' ? kept.owner : '', group: typeof kept.group === 'string' ? kept.group : '' })
    // While the app is open the desk knows it can draw cards and maps in the conversation here.
    const hello = () => { ctx.rest('/hello', { method: 'POST', body: {} }).catch(() => {}) }
    hello()
    ctx.setInterval(hello, 30000)
    // The agent, a Slack click or another window changed the desk: redraw now, not at the next poll.
    ctx.onEvent('plugin.stoa.changed', refresh)
    // The dock on the page: hear its own conversation, and nobody else's.
    const mine = event => Boolean(sessions[talking.lane].runtime) && $talk.get().busy
      && String((event && (event.session_id || event.sessionId)) || '') === sessions[talking.lane].runtime
    ctx.onEvent('message.delta', event => {
      const text = event && event.payload && event.payload.text
      if (mine(event) && typeof text === 'string') setTurn(last => ({ reply: last.reply + text, note: '' }))
    })
    ctx.onEvent('tool.start', event => {
      if (mine(event)) setTurn(last => ({ note: 'Working on the desk…', reply: last.reply && !last.reply.endsWith('\n') ? last.reply + '\n\n' : last.reply }))
    })
    // A model that will not take the thinking level picked for a conversation refuses every turn in it, and what
    // Hermes then says points at commands the talk box does not run. The box adds the way out that is on this page.
    const wayOut = text => {
      const pick = $model.get()[talking.lane]
      return pick && pick.effort && /reasoning[ _]effort|thinking (level|budget)|reasoning\.effort/i.test(String(text || ''))
        ? 'This conversation is set to think at “' + pick.effort + '”, which this model did not accept. Open the model menu ' + LANES[talking.lane].where + ', choose another level on the model\'s row, and send it again.' : ''
    }
    ctx.onEvent('message.complete', event => {
      if (!mine(event)) return
      const payload = (event && event.payload) || {}
      const failed = typeof payload.error === 'string' ? payload.error : ''
      setTurn(last => {
        const final = [payload.text, payload.rendered].find(value => typeof value === 'string' && value.trim()) || last.reply
        return { note: '', reply: final || (failed ? '' : 'Done.'), error: failed, hint: wayOut(final + ' ' + failed) }
      })
      setTalk({ busy: false })
      refresh()
    })
    ctx.onEvent('error', event => {
      if (!mine(event)) return
      const payload = (event && event.payload) || {}
      const said = String(payload.message || payload.error || 'Hermes could not answer that.')
      setTurn({ note: '', error: said, hint: wayOut(said) })
      setTalk({ busy: false })
    })
    ctx.registerMany([
      { id: 'pane', area: 'panes', title: 'Stoa', data: { placement: 'right', width: '340px' }, render: () => h(Pane) },
      { id: 'page', area: 'routes', data: { path: '/stoa' }, render: () => h(Page) },
      { id: 'nav', area: 'sidebar.nav', data: { path: '/stoa', label: 'Stoa', codicon: 'graph' } },
      { id: 'card', area: 'transcript.directives', data: { name: 'stoa-card', render: props => h(CardInChat, props) } },
      { id: 'map', area: 'transcript.directives', data: { name: 'stoa-map', render: props => h(MapInChat, props) } },
      { id: 'intake', area: 'transcript.directives', data: { name: 'stoa-intake', render: props => h(ReviewInChat, props) } },
      { id: 'today', area: 'transcript.directives', data: { name: 'stoa-today', render: props => h(TodayInChat, props) } },
      { id: 'report', area: 'transcript.directives', data: { name: 'stoa-report', render: props => h(ReportInChat, props) } },
      { id: 'open', area: 'palette', data: { id: 'stoa.open', label: 'Stoa: open the desk', keywords: ['pipeline', 'gtm', 'market map'], run: () => host.navigate('/stoa') } },
      { id: 'find', area: 'palette', data: { id: 'stoa.search', label: 'Stoa: search the desk', keywords: ['find', 'search', 'record', 'contact', 'company', 'note'],
        run: () => { host.navigate('/stoa'); ctx.setTimeout(openSearch, 80) } } }
    ])
  }
}
