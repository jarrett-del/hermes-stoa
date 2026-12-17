// -- small helpers -------------------------------------------------------------------------------
/** One cell of a CSV the page writes. A spreadsheet runs a cell that starts with = + - or @ as a formula, and a name or
    a note can start with one: such a cell is given a leading apostrophe, which a spreadsheet shows as plain text. A
    number, and a telephone number or an amount with a sign, is left as it is. (store.py `spreadsheet_safe` is the same.) */
const csvCell = value => {
  let text = value === null || value === undefined ? '' : String(value)
  if (typeof value === 'string' && text && (/^[=@\t\r]/.test(text) || (/^[+-]/.test(text) && !/^[+-][\d\s().,/-]*$/.test(text)))) text = "'" + text
  return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
}
const SYMBOL = { USD: '$', EUR: '€', GBP: '£' }

function money(value, currency) {
  if (!value) return ''
  const sign = SYMBOL[currency] ?? ''
  const text = value >= 1e6 ? (value / 1e6).toFixed(1) + 'M' : value >= 1e4 ? Math.round(value / 1e3) + 'k' : Math.round(value).toLocaleString()
  return sign ? sign + text : text + ' ' + (currency || '')
}

function moneyOrZero(value, currency) {
  if (value) return money(value, currency)
  const sign = SYMBOL[currency] ?? ''
  return sign ? sign + '0' : (currency ? '0 ' + currency : '0')
}

function today() {
  const d = new Date()
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

function ago(stamp) {
  const then = Date.parse(stamp || '')
  if (!then) return ''
  const hours = (Date.now() - then) / 36e5
  if (hours < 1) return 'just now'
  if (hours < 24) return Math.floor(hours) + 'h ago'
  if (hours < 48) return 'yesterday'
  return Math.floor(hours / 24) + 'd ago'
}

function dueLabel(deal) {
  if (!deal.next_due) return ''
  if (deal.next_due < today()) return 'overdue'
  if (deal.next_due === today()) return 'today'
  const d = new Date(deal.next_due + 'T12:00:00')
  return isNaN(d) ? deal.next_due : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

const dueTone = deal => (deal.due ? (deal.next_due < today() ? 'bad' : 'warn') : '')
const cap = text => (text ? text.charAt(0).toUpperCase() + text.slice(1) : '')
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many)

/** The desk as the page shows it; with `pipe` (an id from state.pipelines), as that pipeline has it, whatever the page is showing. */
function useDesk(pipe) {
  const own = typeof pipe === 'string' && pipe !== ''
  return useQuery({ queryKey: own ? ['stoa', 'state', 'in', pipe] : STATE, queryFn: () => rest('/state', own ? { pipeline: pipe } : undefined),
    refetchInterval: 5000, staleTime: 1500 })
}

/** One market map in full (segments[].companies, dismissed targets, buyer titles, and limits), fetched on demand. */
function useMarket(marketId, pipe) {
  const own = typeof pipe === 'string' && pipe !== ''
  const pagePipe = useValue($pipe)
  const activePipe = own ? pipe : (pagePipe || '')
  return useQuery({
    queryKey: ['stoa', 'market', marketId || '', activePipe],
    queryFn: () => rest('/market/' + encodeURIComponent(marketId), own ? inPipe(pipe) : undefined),
    enabled: Boolean(marketId),
    staleTime: 1500
  })
}

/** Send one line into the chat, as if typed: the conversation the card is in, else the one in focus. */
function toChat(text, sessionId, lane) {
  if (deskShowing()) {
    if ($talk.get().busy) {
      host.notify({ kind: 'info', message: 'Hermes is still on the last thing. Ask again when it has answered.' })
      return false
    }
    say(text, null, lane === 'maps' ? 'maps' : 'desk')
    return true
  }
  const composer = host.composer
  let sent = false
  try {
    const focused = host.state.focusedSessionId ? host.state.focusedSessionId.get() : null
    for (const address of [sessionId, focused, null, 'new']) {
      if (sent || address === undefined || !composer) continue
      sent = composer.submit(address, text) === true
    }
  } catch {
    sent = false
  }
  if (!sent) host.notify({ kind: 'info', message: 'Saved. The draft is waiting on the record: open a chat and ask for it.' })
  return sent
}

async function act(dealId, body, sessionId, pipe) {
  try {
    const result = await rest('/deal/' + encodeURIComponent(dealId) + '/act', { method: 'POST', body, ...inPipe(pipe) })
    refresh()
    if (result && result.notice) host.notify({ kind: 'info', message: result.notice })
    if (result && result.ask) toChat(result.ask, sessionId)
    if (result && result.last) offerUndo(result.last)
    return result
  } catch (error) {
    host.notifyError(error, 'Stoa could not save that')
    return null
  }
}

async function track(target, sessionId, pipe) {
  try {
    const result = await rest('/target/' + encodeURIComponent(target.id) + '/track', { method: 'POST', body: {}, ...inPipe(pipe) })
    refresh()
    if (result && result.ask) toChat(result.ask, sessionId)
    else if (result && result.notice) host.notify({ kind: 'info', message: result.notice })
    else host.notify({ kind: 'success', message: target.company + ' is in the pipeline.' })
  } catch (error) {
    host.notifyError(error, 'Stoa could not add that company')
  }
}
