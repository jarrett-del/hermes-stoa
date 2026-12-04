// -- money: invoices on a record, where won work stands, and what is likely to come in ---------------
// Stoa sends no invoices and moves no money. It keeps the account of them, so the desk can say what
// is owed, what is late, and what was won but never billed.
const $billing = atom('') // the record whose "new invoice" form should be open when its panel appears
const BILL_TONE = { overdue: 'bad', partial: 'warn', paid: 'good' }
const BILL_WORD = { overdue: 'overdue', partial: 'part paid', sent: 'sent', draft: 'draft', paid: 'paid', void: 'void' }

/** An amount in full: an invoice is not rounded to the nearest thousand. */
function exact(value, currency) {
  const number = Number(value || 0)
  const text = number.toLocaleString(undefined, { minimumFractionDigits: Number.isInteger(number) ? 0 : 2, maximumFractionDigits: 2 })
  const sign = SYMBOL[currency] ?? ''
  return sign ? sign + text : text + ' ' + (currency || '')
}

const inDays = days => { const d = new Date(Date.now() + days * 864e5); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }

async function bill(dealId, body, pipe) {
  try {
    const result = await rest('/deal/' + encodeURIComponent(dealId) + '/invoice', { method: 'POST', body, ...inPipe(pipe) })
    refresh()
    if (result.last) offerUndo(result.last)
    return result
  } catch (error) {
    host.notifyError(error, 'Stoa could not save that')
    return null
  }
}

/** One invoice, with the moves that fit where it stands. */
function Invoice({ invoice, dealId, client, currency, name, onOpen }) {
  const pipe = useContext(InPipe)
  const [busy, setBusy] = useState(false)
  const [part, setPart] = useState(null) // null, or the amount being typed for a part payment
  const run = body => {
    setBusy(true)
    return (client ? billClient(client, { invoice: String(invoice.id), ...body }) : bill(dealId, { invoice: String(invoice.id), ...body }, pipe))
      .then(result => { setBusy(false); return result })
  }
  const owing = invoice.state === 'sent' || invoice.state === 'partial' || invoice.state === 'overdue'
  const takePart = () => { const amount = Number(part); if (amount > 0) run({ verb: 'pay', amount }).then(result => { if (result) setPart(null) }) }
  const when = invoice.state === 'paid' ? (invoice.paid_on ? 'paid ' + shortDate(invoice.paid_on) : 'paid')
    : invoice.state === 'overdue' ? invoice.days_overdue + 'd late'
      : invoice.due_on && owing ? 'due ' + shortDate(invoice.due_on) : ''
  return h('div', { className: 'stoa-irow', 'data-state': invoice.state },
    h('span', { className: 'stoa-grow', style: { minWidth: 0 } },
      name ? h('button', { type: 'button', className: 'stoa-proplink stoa-name stoa-clip', style: { display: 'block', maxWidth: '100%' }, title: 'Open the record', onClick: onOpen }, name) : null,
      h('span', { className: name ? 'stoa-sub' : 'stoa-name' }, (invoice.number ? '#' + invoice.number + ' · ' : '') + exact(invoice.amount, currency)),
      invoice.state === 'partial' || (invoice.state === 'overdue' && invoice.paid) ? h('span', { className: 'stoa-sub' }, ' · ' + exact(invoice.owed, currency) + ' still owed') : null,
      invoice.note ? h('span', { className: 'stoa-sub', style: { display: 'block' } }, invoice.note) : null),
    when ? h('span', { className: 'stoa-num', 'data-tone': BILL_TONE[invoice.state] || '' }, when) : null,
    h(Chip, { tone: BILL_TONE[invoice.state] || '' }, BILL_WORD[invoice.state] || invoice.state),
    h('span', { className: 'stoa-tacts' },
      part !== null ? [
        h('input', { key: 'amount', className: 'stoa-field', type: 'number', min: 0, step: 'any', autoFocus: true, value: part, placeholder: 'Amount received', 'aria-label': 'Amount received',
          style: { width: 124, marginTop: 0 }, onChange: event => setPart(event.target.value),
          onKeyDown: event => { if (event.key === 'Enter') takePart(); if (event.key === 'Escape') setPart(null) } }),
        h(Btn, { key: 'ok', kind: 'go', disabled: busy || !(Number(part) > 0), onClick: takePart }, 'Record'),
        h(Btn, { key: 'no', kind: 'quiet', onClick: () => setPart(null), 'aria-label': 'Cancel' }, '×')
      ] : [
        owing ? h(Btn, { key: 'paid', kind: 'go', disabled: busy, title: 'Everything still owed came in', onClick: () => run({ verb: 'pay' }) }, 'Paid') : null,
        owing ? h(Btn, { key: 'part', disabled: busy, title: 'Part of it came in', onClick: () => setPart('') }, 'Part') : null,
        invoice.state === 'draft' ? h(Btn, { key: 'send', kind: 'go', disabled: busy, onClick: () => run({ verb: 'send' }) }, 'Mark sent') : null,
        h('select', { key: 'more', className: 'stoa-select', value: '', disabled: busy, 'aria-label': 'More', style: { maxWidth: 74 },
          onChange: event => { const verb = event.target.value; if (verb) run({ verb }) } },
        [h('option', { key: '', value: '' }, 'More…')].concat(invoice.state !== 'void' && invoice.state !== 'paid' ? [h('option', { key: 'void', value: 'void' }, 'Void it')] : [],
          [h('option', { key: 'remove', value: 'remove' }, 'Remove (entered by mistake)')]))
      ]))
}

/** The money on one record: what was billed, what came in, and a form to add an invoice. */
function Money({ deal, pb }) {
  const pipe = useContext(InPipe)
  const billing = useValue($billing)
  const money = deal.money || { invoiced: 0, paid: 0, owed: 0, uninvoiced: 0 }
  const invoices = deal.invoices || []
  const suggested = deal.status === 'won' ? money.uninvoiced : Math.max(0, (deal.value || 0) - money.invoiced)
  const [adding, setAdding] = useState(false)
  const [v, setV] = useState({ amount: '', number: '', due: inDays(30), draft: false })
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (billing !== deal.id) return
    setAdding(true)
    $billing.set('')
  }, [billing, deal.id])
  useEffect(() => { if (adding) setV(now => ({ ...now, amount: now.amount || (suggested ? String(suggested) : '') })) }, [adding])
  const set = key => event => setV({ ...v, [key]: event.target.value })
  const add = () => {
    if (!(Number(v.amount) > 0) || busy) return
    setBusy(true)
    bill(deal.id, { verb: 'add', amount: Number(v.amount), number: v.number.trim(), due: v.due, status: v.draft ? 'draft' : 'sent' }, pipe).then(result => {
      setBusy(false)
      if (result) { setAdding(false); setV({ amount: '', number: '', due: inDays(30), draft: false }) }
    })
  }
  if (!invoices.length && deal.status !== 'won' && !adding) {
    return h('div', { className: 'stoa-log' }, h('div', { className: 'stoa-sechead', style: { padding: 0, alignItems: 'center' } },
      h('small', { className: 'stoa-eyebrow' }, 'Money'), h(Btn, { kind: 'quiet', onClick: () => setAdding(true) }, '+  Invoice')))
  }
  const line = [money.invoiced ? 'invoiced ' + exact(money.invoiced, pb.currency) : '', money.paid ? 'paid ' + exact(money.paid, pb.currency) : '',
    money.owed ? 'owed ' + exact(money.owed, pb.currency) : '', deal.status === 'won' && money.uninvoiced ? exact(money.uninvoiced, pb.currency) + ' not invoiced' : '']
    .filter(Boolean).join(' · ')
  return h('div', { className: 'stoa-log' },
    h('div', { className: 'stoa-sechead', style: { padding: 0, alignItems: 'center' } },
      h('small', { className: 'stoa-eyebrow' }, 'Money'), h(Btn, { kind: 'quiet', onClick: () => setAdding(!adding) }, adding ? 'Close' : '+  Invoice')),
    line ? h('div', { className: 'stoa-sub', style: { marginBottom: 2 } }, cap(line)) : null,
    deal.value ? h(BillBar, { value: deal.value, invoiced: money.invoiced, paid: money.paid }) : null,
    invoices.map(invoice => h(Invoice, { key: invoice.id, invoice, dealId: deal.id, currency: pb.currency })),
    adding ? h('div', null,
      h('div', { className: 'stoa-form', style: { marginTop: 8 } },
        h(Field, { label: 'Amount', type: 'number', min: 0, step: 'any', autoFocus: true, value: v.amount, onChange: set('amount') }),
        h(Field, { label: 'Number', value: v.number, placeholder: '1042', onChange: set('number') }),
        h(Field, { label: 'Due', type: 'date', value: v.due, onChange: set('due') }),
        h('label', { style: { alignSelf: 'end', display: 'flex', gap: 6, alignItems: 'center', height: 28, fontSize: 12 } },
          h('input', { type: 'checkbox', checked: v.draft, onChange: event => setV({ ...v, draft: event.target.checked }) }), 'Not sent yet')),
      h('div', { className: 'stoa-btns', style: { marginTop: 8 } },
        h(Btn, { kind: 'primary', disabled: busy || !(Number(v.amount) > 0), onClick: add }, 'Add invoice'),
        h('span', { className: 'stoa-sub', style: { alignSelf: 'center' } }, 'Stoa keeps the record. It does not send the invoice.'))) : null)
}

/** How much of a record's value has been billed, and how much of that has come in. */
function BillBar({ value, invoiced, paid }) {
  const of = Math.max(value || 0, invoiced || 0, 1)
  return h('div', { className: 'stoa-billbar', title: 'Paid, then invoiced, out of the full amount' },
    h('i', { 'data-kind': 'invoiced', style: { width: Math.min(100, (100 * (invoiced || 0)) / of) + '%' } }),
    h('i', { 'data-kind': 'paid', style: { width: Math.min(100, (100 * (paid || 0)) / of) + '%' } }))
}

const BASIS = {
  history: 'Each stage counts for how often records there have gone on to close on this desk.',
  playbook: 'Each stage counts for the odds your playbook gives it. Your own history takes over once twelve have closed.',
  even: 'Each stage counts for an even step toward closing. Your own history takes over once twelve have closed.'
}

function roundedRectPath(x, y, w, h_, rTL, rTR, rBR, rBL) {
  if (h_ <= 0 || w <= 0) return ''
  const maxR = Math.min(w / 2, h_ / 2)
  const tl = Math.min(rTL, maxR), tr = Math.min(rTR, maxR), br = Math.min(rBR, maxR), bl = Math.min(rBL, maxR)
  return [
    'M', (x + tl).toFixed(2), y.toFixed(2),
    'H', (x + w - tr).toFixed(2),
    tr > 0 ? ('A ' + tr.toFixed(2) + ' ' + tr.toFixed(2) + ' 0 0 1 ' + (x + w).toFixed(2) + ' ' + (y + tr).toFixed(2)) : ('L ' + (x + w).toFixed(2) + ' ' + y.toFixed(2)),
    'V', (y + h_ - br).toFixed(2),
    br > 0 ? ('A ' + br.toFixed(2) + ' ' + br.toFixed(2) + ' 0 0 1 ' + (x + w - br).toFixed(2) + ' ' + (y + h_).toFixed(2)) : ('L ' + (x + w).toFixed(2) + ' ' + (y + h_).toFixed(2)),
    'H', (x + bl).toFixed(2),
    bl > 0 ? ('A ' + bl.toFixed(2) + ' ' + bl.toFixed(2) + ' 0 0 1 ' + x.toFixed(2) + ' ' + (y + h_ - bl).toFixed(2)) : ('L ' + x.toFixed(2) + ' ' + (y + h_).toFixed(2)),
    'V', (y + tl).toFixed(2),
    tl > 0 ? ('A ' + tl.toFixed(2) + ' ' + tl.toFixed(2) + ' 0 0 1 ' + (x + tl).toFixed(2) + ' ' + y.toFixed(2)) : ('L ' + x.toFixed(2) + ' ' + y.toFixed(2)),
    'Z'
  ].join(' ')
}

function niceCashScale(maxVal, minFloor = 10000) {
  const safeMax = Math.max(maxVal || 0, minFloor)
  const rawStep = safeMax / 4
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)))
  const norm = rawStep / mag
  const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10
  const step = Math.max(minFloor >= 10000 ? 2500 : 100, niceNorm * mag)
  const ticks = Math.max(3, Math.ceil(safeMax / step))
  return { max: ticks * step, step, ticks }
}

function filledOpenings(chances, openings) {
  let spread = [1]
  for (const raw of chances) {
    const c = Math.min(1, Math.max(0, raw))
    const next = new Array(spread.length + 1).fill(0)
    for (let n = 0; n < spread.length; n++) {
      next[n] += spread[n] * (1 - c)
      next[n + 1] += spread[n] * c
    }
    spread = next
  }
  let sum = 0
  for (let n = 0; n < spread.length; n++) sum += Math.min(openings, n) * spread[n]
  return sum
}

/** The Production tab: what came in and what is owed, what the open pipeline is likely to bring, and where won work stands. */
function Cash({ state, openId, setOpenId, openClient }) {
  const cash = state.cash, pb = state.playbook
  const cashSub = useValue($cashSub)
  const [over, setOver] = useState('')
  const [cashFilter, setCashFilter] = useState('all')      // all | paid | owing | overdue
  const [scenario, setScenario] = useState('base')         // conservative | base | upside
  const [selectedMonth, setSelectedMonth] = useState('')
  const [fcTip, setFcTip] = useState(null)
  if (!cash) return h('p', { className: 'stoa-sub' }, (STANDALONE ? 'The money side is not answering. Quit Stoa and open it again.' : 'The money side needs the gateway restarted after this update (hermes gateway restart).'))
  const strip = cash.strip, forecast = cash.forecast, lane = cash.delivery
  const records = pb.billing !== 'none'          // records themselves are billed here (not only clients by the month)
  const activeSub = !records && cashSub === 'delivery' ? 'overview' : cashSub
  const hideFees = noFees(state)
  const toBill = cash.to_bill || []
  const openInvoices = key => { setCashFilter(key || 'all'); $cashSub.set('invoices') }
  const openDelivery = () => { $cashSub.set('delivery') }
  const cols = [
    { key: 'won', label: pb.won.label + ' this month', val: strip.won_month.value, sub: plural(strip.won_month.count, pb.terms.deal, pb.terms.deals), tone: '', tip: 'What was closed as ' + pb.won.label.toLowerCase() + ' since the first of the month. Press to view Delivery.', onClick: openDelivery, active: false },
    { key: 'paid', label: 'Collected this month', val: strip.collected_month.value, sub: 'payments recorded', tone: 'good', tip: 'Every payment recorded on an invoice this month. Press to view paid invoices.', onClick: () => openInvoices('paid'), active: false },
    { key: 'owing', label: 'Invoiced, not yet paid', val: strip.owed.value, sub: plural(strip.owed.count, 'invoice', 'invoices'), tone: 'accent', tip: 'What is still owed on invoices that have been sent. Press to view owing invoices.', onClick: () => openInvoices('owing'), active: false },
    { key: 'overdue', label: 'Overdue', val: strip.overdue.value, sub: strip.overdue.count ? plural(strip.overdue.count, 'invoice', 'invoices') + ' past due' : 'All clear', tone: strip.overdue.count ? 'bad' : '', tip: 'Owed on invoices whose due date has passed. Press to view overdue invoices.', onClick: () => openInvoices('overdue'), active: false },
    { key: 'uninvoiced', label: pb.won.label + ', not invoiced', val: strip.uninvoiced.value, sub: plural(strip.uninvoiced.count, pb.terms.deal, pb.terms.deals), tone: strip.uninvoiced.count ? 'warn' : '', tip: 'Won work whose invoices add up to less than its value. Press to view Delivery.', onClick: openDelivery, active: false },
    { key: 'to_bill', label: 'To bill', val: (strip.to_bill || { value: 0 }).value, sub: plural((strip.to_bill || { count: 0 }).count, 'month', 'months') + ' ended, not billed', tone: (strip.to_bill || { count: 0 }).count ? 'warn' : '', tip: 'Months that have ended for clients billed by the month. Press to bill.', onClick: () => openInvoices('all'), active: false }
  ].filter(col => (records || (col.key !== 'won' && col.key !== 'uninvoiced'))
    && (col.key !== 'uninvoiced' || col.val > 0 || strip.uninvoiced.count > 0)
    && (col.key !== 'to_bill' || toBill.length || (cash.invoices || []).some(item => item.client)))

  // Collection progress bar (prevent double-counting overdue inside owed, clamp negatives)
  const paidVal = Math.max(0, Number(strip.collected_month?.value) || 0)
  const overdueVal = Math.max(0, Number(strip.overdue?.value) || 0)
  const invoicedNotOverdue = Math.max(0, (Number(strip.owed?.value) || 0) - overdueVal)
  const uninvoicedVal = records ? Math.max(0, Number(strip.uninvoiced?.value) || 0) : 0
  const colTotal = paidVal + invoicedNotOverdue + overdueVal + uninvoicedVal
  const colSegs = [
    { key: 'paid', label: 'collected', val: paidVal, filter: 'paid' },
    { key: 'owing', label: 'invoiced', val: invoicedNotOverdue, filter: 'owing' },
    { key: 'overdue', label: 'overdue', val: overdueVal, filter: 'overdue' },
    { key: 'uninvoiced', label: 'not invoiced', val: uninvoicedVal, filter: '' }
  ].filter(seg => seg.val > 0)

  // 4-month stacked SVG forecast (when records && !hideFees)
  const nowDate = new Date()
  const months = []
  for (let i = 0; i < 4; i++) {
    const d = new Date(nowDate.getFullYear(), nowDate.getMonth() + i, 1)
    const id = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
    months.push({ id, label: d.toLocaleDateString(undefined, { month: 'short' }), fullLabel: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), committed: 0, weighted: 0, total: 0, items: [] })
  }
  const mMap = new Map(months.map(m => [m.id, m]))
  // Base is the desk's own odds for each stage. The other two are what-ifs, not something the desk worked out: every
  // stage's odds cut by 30%, or raised by 15%. The box says so while one of them is on.
  const mult = scenario === 'conservative' ? 0.7 : scenario === 'upside' ? 1.15 : 1.0
  const whatIf = scenario === 'conservative' ? 'What if every stage closed 30% less often than your odds say. Invoices are counted in full.'
    : scenario === 'upside' ? 'What if every stage closed 15% more often than your odds say. Invoices are counted in full.' : ''
  const oddsMap = new Map(((forecast && forecast.odds) || []).map(item => [item.stage, (item.odds || 0) / 100]))
  const stageIdxMap = new Map((pb.stages || []).map((s, idx) => [s.id, idx]))
  if (records && !hideFees) {
    for (const inv of (cash.invoices || [])) {
      if (inv.state === 'paid' || inv.state === 'void' || !(inv.owed > 0)) continue
      const dueM = inv.due_on ? String(inv.due_on).slice(0, 7) : ''
      const target = mMap.get(dueM) || (dueM <= months[0].id ? months[0] : null)
      if (!target) continue
      target.committed += inv.owed
      target.items.push({ kind: 'invoice', invoice: inv, dealId: inv.deal, client: inv.client, title: inv.name || inv.client || ('Invoice #' + inv.number),
        subtitle: (inv.number ? '#' + inv.number + ' · ' : '') + (inv.due_on ? 'Due ' + shortDate(inv.due_on) : 'No due date'),
        statusLabel: inv.state === 'overdue' ? inv.days_overdue + 'd overdue' : BILL_WORD[inv.state] || inv.state, overdue: inv.state === 'overdue', amount: inv.owed })
    }
    for (const row of toBill) {
      if (!(row.amount > 0)) continue
      months[0].committed += row.amount
      months[0].items.push({ kind: 'to_bill', client: row.client, title: row.client, subtitle: row.label + ' · unbilled', statusLabel: 'to bill', overdue: false, amount: row.amount })
    }
  }
  let laterWeighted = 0, laterCount = 0
  const isContingent = ((state.billing || billingNow()).type === 'contingent')
  const seats = isContingent
    ? (Array.isArray(state.groups)
      ? Object.fromEntries(state.groups.map(g => [groupName(g.name), seatsLeft(g)]))
      : (SEATS[pipeKey(state.pipeline !== undefined ? state.pipeline : $pipe.get())] || {}))
    : {}
  if (records && !hideFees) {
    const searches = new Map()
    for (const deal of (state.deals || [])) {
      if (deal.status !== 'open') continue
      if (isContingent && !stageIdxMap.has(deal.stage)) continue
      const baseVal = deal.value || 0
      const stIdx = stageIdxMap.has(deal.stage) ? stageIdxMap.get(deal.stage) : (deal.position || 0)
      const baseOdds = oddsMap.has(deal.stage) ? oddsMap.get(deal.stage) : ((stIdx + 1) / ((pb.stages || []).length + 1))
      const adjOdds = Math.min(1, Math.max(0, baseOdds * mult))
      const closeM = deal.close_on ? String(deal.close_on).slice(0, 7) : ''
      let mIdx = 5
      if (closeM) {
        if (closeM <= months[0].id) mIdx = 0
        else {
          const foundIdx = months.findIndex(m => m.id === closeM)
          mIdx = foundIdx >= 0 ? foundIdx : 4
        }
      }
      if (isContingent) {
        const search = groupName(deal.group)
        const key = search || ('\x00' + deal.id)
        if (!searches.has(key)) searches.set(key, { search, list: [] })
        searches.get(key).list.push({ deal, baseVal, adjOdds, mIdx })
        continue
      }
      if (!(baseVal > 0)) continue
      const wVal = Math.round(baseVal * adjOdds)
      if (mIdx < 4) {
        months[mIdx].weighted += wVal
        months[mIdx].items.push({ kind: 'deal', dealId: deal.id, title: deal.name,
          subtitle: [deal.company || deal.group, deal.stage_label, Math.round(adjOdds * 100) + '%'].filter(Boolean).join(' · '),
          statusLabel: deal.close_on ? 'Close ' + shortDate(deal.close_on) : 'Expected', overdue: false, amount: wVal })
      } else {
        laterWeighted += wVal
        laterCount += 1
      }
    }
    if (isContingent) {
      for (const { search, list } of searches.values()) {
        const cap = search && Object.hasOwn(seats, search) ? seats[search] : 1
        const openings = Math.min(list.length, Math.max(0, cap))
        if (!openings) continue
        const top = list.map(x => x.baseVal).sort((a, b) => b - a).slice(0, openings).reduce((s, v) => s + v, 0)
        if (!(top > 0)) continue
        const expected = filledOpenings(list.map(x => x.adjOdds), openings)
        const wVal = Math.round((top / openings) * expected)
        const minM = list.reduce((mn, x) => Math.min(mn, x.mIdx), 5)
        const lead = list.slice().sort((a, b) => (a.mIdx - b.mIdx) || (b.adjOdds - a.adjOdds) || (b.baseVal - a.baseVal))[0]
        if (minM < 4) {
          months[minM].weighted += wVal
          const item = list.length === 1 || !search
            ? { kind: 'deal', dealId: lead.deal.id, title: lead.deal.name,
              subtitle: [lead.deal.company || lead.deal.group, lead.deal.stage_label, Math.round(lead.adjOdds * 100) + '%'].filter(Boolean).join(' · '),
              statusLabel: lead.deal.close_on ? 'Close ' + shortDate(lead.deal.close_on) : 'Expected', overdue: false, amount: wVal }
            : { kind: 'deal', dealId: lead.deal.id, title: (lead.deal.group || lead.deal.name) + ' · ' + lead.deal.name,
              subtitle: [plural(openings, 'opening', 'openings'), list.length + ' candidates', Math.round((expected / openings) * 100) + '% expected'].join(' · '),
              statusLabel: lead.deal.close_on ? 'Close ' + shortDate(lead.deal.close_on) : 'Expected', overdue: false, amount: wVal }
          months[minM].items.push(item)
        } else {
          laterWeighted += wVal
          laterCount += openings
        }
      }
    }
  }
  for (const m of months) {
    m.total = m.committed + m.weighted
    m.items.sort((a, b) => (b.overdue ? 1 : 0) - (a.overdue ? 1 : 0) || b.amount - a.amount)
  }
  const fourMonthTotal = months.reduce((sum, m) => sum + m.total, 0)
  const maxMonthVal = months.reduce((mx, m) => Math.max(mx, m.total), 0)
  const scale = niceCashScale(maxMonthVal)
  const svgW = 796, svgH = 194, padL = 56, padR = 18, padTop = 26, padBottom = 28
  const plotW = svgW - padLeftOr(padL) - padR, plotH = svgH - padTop - padBottom, baselineY = padTop + plotH
  function padLeftOr(v) { return v }
  const colW = plotW / months.length, barW = Math.min(68, Math.floor(colW * 0.42))
  const selMonthObj = selectedMonth ? months.find(m => m.id === selectedMonth) : null

  const stages = lane.stages.length ? lane.stages : [{ id: '', label: pb.won.label }]
  const invoiceProps = invoice => invoice.client
    ? { key: invoice.id, invoice, client: invoice.client, currency: pb.currency, name: invoice.client + (invoice.period ? ' · ' + monthLabel(invoice.period) : ''), onOpen: () => openClient(invoice.client) }
    : { key: invoice.id, invoice, dealId: invoice.deal, currency: pb.currency, name: invoice.name, onOpen: () => setOpenId(invoice.deal) }
  const allInvoices = cash.invoices || []
  const matchesCashFilter = inv => {
    if (cashFilter === 'paid') return inv.state === 'paid'
    if (cashFilter === 'overdue') return inv.state === 'overdue'
    if (cashFilter === 'owing') return inv.state !== 'paid' && inv.state !== 'void'
    return true
  }
  const shownInvoices = allInvoices.filter(matchesCashFilter)
  const owing = shownInvoices.filter(invoice => invoice.state !== 'paid')
  const settled = shownInvoices.filter(invoice => invoice.state === 'paid')
  const drop = (event, stage) => {
    const id = event.dataTransfer.getData(DRAG)
    setOver('')
    if (!id || !stage.id) return
    event.preventDefault()
    const record = lane.records.find(item => item.id === id)
    if (record && record.delivery !== stage.id) act(id, { verb: 'update', delivery: stage.id })
  }
  return h('div', { className: 'stoa-cash' },
    activeSub === 'overview' ? [
      h(ProductionHead, { state, openClient, showPipe: id => { $pipe.set(id === 'main' ? '' : id); if (storage) storage.set('pipe', id === 'main' ? '' : id); refresh() }, key: 'prodhead' }),
      h('div', { key: 'strip', className: 'stoa-cashstrip', role: 'group', 'aria-label': 'Production totals and ledger filters' }, cols.map(col =>
        h('button', { type: 'button', key: col.key, className: 'stoa-cashcol', 'data-tone': col.tone, 'data-on': col.active ? '1' : '0',
          'aria-pressed': col.active, title: col.tip, onClick: col.onClick },
        h('span', { className: 'stoa-cashcol-lbl' },
          col.tone ? h('span', { className: 'stoa-cashdot', 'data-tone': col.tone, 'aria-hidden': true }) : null,
          h('span', null, col.label)),
        h('span', { className: 'stoa-cashcol-val' }, moneyOrZero(col.val, pb.currency)),
        h('span', { className: 'stoa-cashcol-sub' }, col.sub)))),
      colTotal > 0 ? h('div', { key: 'colbar', className: 'stoa-colbar', 'aria-label': 'Collection breakdown' },
        h('div', {
          className: 'stoa-coltrack',
          role: 'progressbar',
          'aria-valuemin': 0,
          'aria-valuemax': 100,
          'aria-valuenow': Math.max(0, Math.min(100, Math.round((100 * paidVal) / Math.max(1, colTotal)))),
          'aria-label': 'Collection progress',
        }, colSegs.map(seg => {
          const pct = Math.max(2, Math.round((100 * seg.val) / colTotal))
          return h('button', { type: 'button', key: seg.key, className: 'stoa-colseg', 'data-k': seg.key, 'data-dim': '0',
            style: { flexGrow: seg.val, flexShrink: 1, flexBasis: 0 },
            title: seg.label + ': ' + exact(seg.val, pb.currency) + ' (' + pct + '%)',
            'aria-label': 'View ' + seg.label + ' (' + pct + '%)',
            onClick: seg.filter ? () => openInvoices(seg.filter) : openDelivery })
        })),
        h('div', { className: 'stoa-colmeta' },
          h('div', { className: 'stoa-collegend' }, colSegs.map(seg => {
            const pct = Math.round((100 * seg.val) / colTotal)
            const dotTone = seg.key === 'paid' ? 'good' : seg.key === 'overdue' ? 'bad' : seg.key === 'uninvoiced' ? 'warn' : 'accent'
            return h('button', { type: 'button', key: seg.key, className: 'stoa-colbtn', 'data-on': '0',
              onClick: seg.filter ? () => openInvoices(seg.filter) : openDelivery },
            h('span', { className: 'stoa-cashdot', 'data-tone': dotTone }),
            h('span', null, pct + '% ' + seg.label))
          })))) : null,
      records && !hideFees ? h('div', { key: 'fch', className: 'stoa-h2', style: { marginTop: 20 } }, 'Likely to come in') : null,
      records && !hideFees ? h('div', { key: 'fc', className: 'stoa-box' },
        h('div', { className: 'stoa-fchead' },
          h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '4px 12px' } },
            h('span', { className: 'stoa-name', style: { fontSize: 18, fontVariantNumeric: 'tabular-nums' } }, moneyOrZero(fourMonthTotal, pb.currency)),
            h('span', { className: 'stoa-sub' }, '4-month forecast' + (forecast && forecast.weighted ? ' · ' + moneyOrZero(forecast.weighted, pb.currency) + ' open weighted' : '')),
            laterCount ? h('span', { className: 'stoa-sub' }, '· ' + moneyOrZero(laterWeighted, pb.currency) + ' unscheduled/later (' + laterCount + ')') : null),
          h('div', { className: 'stoa-tabs', role: 'group', 'aria-label': 'Forecast scenario' },
            [['conservative', 'Conservative'], ['base', 'Base'], ['upside', 'Optimistic']].map(item =>
              h('button', { type: 'button', key: item[0], className: 'stoa-tab', style: { height: 24, padding: '0 10px', fontSize: 11.5 },
                'data-on': scenario === item[0] ? '1' : '0', 'aria-pressed': scenario === item[0], onClick: () => setScenario(item[0]) }, item[1])))),
        h('div', { className: 'stoa-fclegend' },
          h('div', { style: { display: 'flex', gap: 14, flexWrap: 'wrap' } },
            h('span', null, h('span', { className: 'stoa-fcswatch' }), 'Committed & invoiced'),
            h('span', null, h('span', { className: 'stoa-fcswatch', 'data-k': 'wtd' }), 'Weighted pipeline')),
          h('span', { className: 'stoa-sub' }, whatIf || (selMonthObj ? 'Inspecting ' + selMonthObj.fullLabel : 'Press any month bar to inspect deals & invoices'))),
        h('div', { className: 'stoa-fcwrap' },
          h('svg', { className: 'stoa-fcsv', viewBox: '0 0 ' + svgW + ' ' + svgH, role: 'img', 'aria-label': '4-month stacked cash forecast' },
            Array.from({ length: scale.ticks + 1 }, (_, t) => {
              const val = t * scale.step, y = baselineY - (val / scale.max) * plotH
              return h('g', { key: 'g' + t },
                h('line', { className: 'stoa-fcgrid', x1: padL, y1: y.toFixed(1), x2: svgW - padR, y2: y.toFixed(1) }),
                h('text', { className: 'stoa-fcaxis', x: padL - 10, y: (y + 3.5).toFixed(1), textAnchor: 'end' }, moneyOrZero(val, pb.currency)))
            }),
            months.map((m, idx) => {
              const colX = padL + idx * colW, centerX = colX + colW / 2, barX = centerX - barW / 2
              let commH = m.committed > 0 ? Math.max((m.committed / scale.max) * plotH, 4) : 0
              let weightH = m.weighted > 0 ? Math.max((m.weighted / scale.max) * plotH, 4) : 0
              const stackGap = (commH > 0 && weightH > 0) ? 2 : 0
              if (commH + weightH + stackGap > plotH) {
                const f = (plotH - stackGap) / (commH + weightH)
                commH *= f; weightH *= f
              }
              const commY = baselineY - commH, weightY = commY - stackGap - weightH
              const topY = weightH > 0 ? weightY : (commH > 0 ? commY : baselineY)
              const commPath = commH > 0 ? roundedRectPath(barX, commY, barW, commH, weightH > 0 ? 2 : 6, weightH > 0 ? 2 : 6, 3, 3) : ''
              const weightPath = weightH > 0 ? roundedRectPath(barX, weightY, barW, weightH, 6, 6, commH > 0 ? 2 : 3, commH > 0 ? 2 : 3) : ''
              const isSel = selectedMonth === m.id
              return h('g', { key: m.id, className: 'stoa-fccol', 'data-on': isSel ? '1' : '0', tabIndex: 0, role: 'button', 'aria-pressed': isSel,
                'aria-label': m.fullLabel + ' forecast: ' + exact(m.total, pb.currency),
                onClick: () => setSelectedMonth(now => (now === m.id ? '' : m.id)),
                onKeyDown: event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedMonth(now => (now === m.id ? '' : m.id)) } },
                onMouseEnter: () => setFcTip({ m, idx }), onFocus: () => setFcTip({ m, idx }),
                onMouseLeave: () => setFcTip(null), onBlur: () => setFcTip(null) },
              h('rect', { className: 'stoa-fccolbg', x: (colX + 6).toFixed(1), y: padTop - 16, width: (colW - 12).toFixed(1), height: plotH + 40, rx: 8 }),
              commPath ? h('path', { className: 'stoa-fccomm', d: commPath }) : null,
              weightPath ? h('path', { className: 'stoa-fcwtd', d: weightPath }) : null,
              m.total === 0 ? h('line', { x1: barX.toFixed(1), y1: baselineY - 1, x2: (barX + barW).toFixed(1), y2: baselineY - 1, stroke: 'var(--ui-stroke-primary)', strokeWidth: 2, strokeLinecap: 'round' }) : null,
              h('text', { className: 'stoa-fctotal', x: centerX.toFixed(1), y: Math.max(12, topY - 8).toFixed(1), textAnchor: 'middle' }, moneyOrZero(m.total, pb.currency)),
              h('text', { className: 'stoa-fcmonth', x: centerX.toFixed(1), y: (baselineY + 19).toFixed(1), textAnchor: 'middle' }, m.label))
            })),
          fcTip ? h('div', { className: 'stoa-svglayer-tip', role: 'status',
            style: fcTip.idx >= 2 ? { top: 8, right: fcTip.idx >= months.length - 1 ? 14 : '18%' } : { top: 8, left: Math.max(8, Math.min(((padL + (fcTip.idx + 0.5) * colW) / svgW) * 100 - 10, 66)).toFixed(1) + '%' } },
          h('b', null, fcTip.m.fullLabel),
          h('span', null, 'Committed: ' + exact(fcTip.m.committed, pb.currency)),
          h('span', null, 'Weighted: ' + exact(fcTip.m.weighted, pb.currency)),
          h('span', { style: { fontWeight: 600, marginTop: 3 } }, 'Total: ' + exact(fcTip.m.total, pb.currency)),
          h('em', null, selectedMonth === fcTip.m.id ? 'Click to close breakdown' : 'Click to inspect ' + fcTip.m.items.length + ' items')) : null),
        selMonthObj ? h('div', { className: 'stoa-cashdrill', role: 'region', 'aria-label': selMonthObj.fullLabel + ' breakdown' },
          h('div', { className: 'stoa-cashdrill-head' },
            h('div', null,
              h('div', { className: 'stoa-name' }, selMonthObj.fullLabel + ' · ' + exact(selMonthObj.total, pb.currency)),
              h('div', { className: 'stoa-sub' }, exact(selMonthObj.committed, pb.currency) + ' committed · ' + exact(selMonthObj.weighted, pb.currency) + ' weighted pipeline')),
            h(Btn, { kind: 'quiet', onClick: () => setSelectedMonth('') }, 'Close')),
          selMonthObj.items.length ? selMonthObj.items.map((it, idx) => h('div', { key: idx, className: 'stoa-cashdrill-row' },
            h('div', { className: 'stoa-grow', style: { minWidth: 0 } },
              h('div', { className: 'stoa-name stoa-clip' }, it.title),
              h('div', { className: 'stoa-sub stoa-clip' }, it.subtitle)),
            h('span', { className: 'stoa-num', 'data-tone': it.overdue ? 'bad' : '' }, it.statusLabel + ' · ' + exact(it.amount, pb.currency)),
            it.kind === 'invoice' && it.invoice
              ? h('span', { style: { display: 'inline-flex', gap: 6 } },
                h(Btn, { kind: 'go', onClick: () => (it.client ? billClient(it.client, { invoice: String(it.invoice.id), verb: 'pay' }) : bill(it.dealId, { invoice: String(it.invoice.id), verb: 'pay' })) }, 'Paid'),
                it.dealId || it.client ? h(Btn, { kind: 'quiet', onClick: () => (it.dealId ? setOpenId(it.dealId) : openClient(it.client)) }, 'Open ›') : null)
              : it.dealId ? h(Btn, { kind: 'quiet', onClick: () => setOpenId(it.dealId) }, 'Open ›')
                : it.client ? h(Btn, { kind: 'quiet', onClick: () => openClient(it.client) }, 'Open ›') : null))
            : h('p', { className: 'stoa-sub', style: { margin: '10px 0 2px' } }, 'No committed invoices or weighted deals scheduled for ' + selMonthObj.fullLabel + '.')) : null,
        h('div', { className: 'stoa-sub', style: { marginTop: 10 } }, ((forecast && BASIS[forecast.basis]) ? BASIS[forecast.basis] + ' ' : '') + 'A ' + pb.terms.deal + ' goes in a month by its expected close date (Edit on the record).'),
        forecast && Array.isArray(forecast.odds) && forecast.odds.length ? h('div', { className: 'stoa-chain', style: { margin: '6px 0 0' } }, forecast.odds.map(item => item.label + ' ' + item.odds + '%').join('  ·  ')) : null) : null
    ] : null,
    activeSub === 'delivery' && records ? [
      h('div', { key: 'delhead', id: 'stoa-cash-delivery', className: 'stoa-sub', style: { margin: '0 0 12px' } }, 'After the win — drag cards between delivery stages as won work moves forward.'),
      lane.records.length ? h('div', { key: 'delboard', className: 'stoa-board', style: { gridAutoColumns: 'minmax(200px, 1fr)' } }, stages.map(stage => {
        const here = lane.records.filter(record => (record.delivery || '') === stage.id)
        return h('div', { key: stage.id || 'won', className: 'stoa-col', 'data-over': over === stage.id && stage.id ? '1' : '0',
          onDragOver: event => { if (dragging(event) && stage.id) { event.preventDefault(); if (over !== stage.id) setOver(stage.id) } },
          onDragLeave: event => { if (!event.currentTarget.contains(event.relatedTarget)) setOver('') },
          onDrop: event => drop(event, stage) },
        h('div', { className: 'stoa-colhead' }, h('span', { className: 'stoa-eyebrow stoa-clip' }, stage.label), h('span', { className: 'stoa-num' }, String(here.length))),
        h('div', { className: 'stoa-weight' }),
        here.length ? here.map(record => h('button', { type: 'button', key: record.id, className: 'stoa-card', 'data-open': openId === record.id ? '1' : '0',
          draggable: Boolean(stage.id), title: stage.id ? 'Drag to another column as the work moves on' : undefined,
          onDragStart: event => { event.dataTransfer.setData(DRAG, record.id); event.dataTransfer.effectAllowed = 'move' }, onDragEnd: () => setOver(''),
          onClick: () => setOpenId(openId === record.id ? '' : record.id) },
        h('h5', null, h('span', { className: 'stoa-clip' }, record.name), !hideFees && record.value ? h('span', { className: 'stoa-num' }, money(record.value, pb.currency)) : null),
        h('div', { className: 'stoa-sub stoa-clip' }, record.company || ' '),
        record.next_step ? h('div', { className: 'stoa-clip', style: { marginTop: 6, fontSize: 12 } }, record.next_step, record.next_due ? h('span', { className: 'stoa-sub' }, '  ' + shortDate(record.next_due)) : null) : null,
        !hideFees && record.value ? h(BillBar, { value: record.value, invoiced: record.invoiced, paid: record.paid }) : null,
        h('div', { className: 'stoa-chips', style: { marginTop: 6 } },
          record.overdue ? h(Chip, { tone: 'bad' }, 'invoice overdue') : null,
          !record.invoiced && record.value ? h(Chip, { tone: 'warn' }, 'not invoiced')
            : record.uninvoiced ? h(Chip, null, (money(record.uninvoiced, pb.currency) || '') + ' to bill') : null,
          record.value && record.paid >= record.value ? h(Chip, { tone: 'good' }, 'paid') : record.owed && !record.overdue ? h(Chip, null, 'awaiting payment') : null)))
          : h('div', { className: 'stoa-empty' }, over === stage.id && stage.id ? 'Drop it here' : '—'))
      })) : h('p', { key: 'delempty', className: 'stoa-sub' }, 'Nothing has been ' + pb.won.label.toLowerCase() + ' yet. When something is, it lands here: where the work stands, and whether it has been billed.')
    ] : null,
    activeSub === 'invoices' ? [
      toBill.length ? h('div', { key: 'tbh', id: 'stoa-cash-tobill', className: 'stoa-h2', style: { marginTop: 0 } }, 'To bill') : null,
      toBill.length ? h('div', { key: 'tbl', style: { maxWidth: 980, marginBottom: 20 } }, toBill.map(row => h(BillMonth, { key: row.client + row.period, row, pb, showClient: true, openClient }))) : null,
      h('div', { key: 'invhead', id: 'stoa-cash-invoices', className: 'stoa-actbar' },
        allInvoices.length ? h('div', { className: 'stoa-actpills', role: 'group', 'aria-label': 'Filter invoices' },
          [['all', 'All'], ['owing', 'Owing'], ['overdue', 'Overdue'], ['paid', 'Paid']].map(item =>
            h('button', { type: 'button', key: item[0], className: 'stoa-actpill', 'data-on': cashFilter === item[0] ? '1' : '0',
              'aria-pressed': cashFilter === item[0], onClick: () => setCashFilter(item[0]) }, item[1]))) : h('span', null),
        allInvoices.length ? h('span', { className: 'stoa-num' }, shownInvoices.length === allInvoices.length ? plural(allInvoices.length, 'invoice', 'invoices') : shownInvoices.length + ' of ' + allInvoices.length) : null),
      allInvoices.length ? (owing.length || settled.length ? h('div', { key: 'ledger', className: 'stoa-cashledger', style: { maxWidth: 980 } },
        owing.map(invoice => h(Invoice, invoiceProps(invoice))),
        settled.length ? h('div', { className: 'stoa-eyebrow', style: { margin: '14px 0 4px' } }, 'Lately paid') : null,
        settled.map(invoice => h(Invoice, invoiceProps(invoice))))
        : h('div', { key: 'emptyf', className: 'stoa-box stoa-sub', style: { maxWidth: 980, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 } },
          h('span', null, cashFilter === 'overdue' ? 'No overdue invoices — everything is up to date.' : 'No invoices match this filter.'),
          h(Btn, { kind: 'quiet', onClick: () => setCashFilter('all') }, 'Show all invoices')))
        : h('p', { key: 'emptyi', className: 'stoa-sub' }, 'No invoices yet. Open a record and press + Invoice, or tell Stoa: “I invoiced Kestrel 12k today, net 30.”')
    ] : null)
}
