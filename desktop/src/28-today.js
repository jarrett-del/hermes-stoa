// -- Today: what wants you, most pressing first, one move per row ---------------------------------
const tomorrow = () => { const d = new Date(Date.now() + 864e5); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }
const shortDate = iso => { if (!iso) return ''; const s = String(iso); const d = new Date(s.includes('T') ? s : s + 'T12:00:00'); return isNaN(d) ? s : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) }
const asleep = deal => Boolean(deal.snoozed_until) && deal.snoozed_until > today()

/** What comes after a step is done, or the first step for a record that has none. Nothing is saved until the button. */
function NextStep({ deal, mode, close, lead }) {
  const pipe = useContext(InPipe)
  const [step, setStep] = useState('')
  const [due, setDue] = useState('')
  const [busy, setBusy] = useState(false)
  const save = () => {
    if (busy || (mode === 'plan' && !step.trim())) return
    setBusy(true)
    act(deal.id, { verb: mode === 'done' ? 'done' : 'update', next_step: step.trim(), next_due: due }, undefined, pipe).then(result => { setBusy(false); if (result) close() })
  }
  return h('div', { className: 'stoa-nextform' },
    mode === 'done' ? h('div', { className: 'stoa-sub', style: { gridColumn: '1 / -1' } }, 'Done: ' + deal.next_step + '. What comes next?') : null,
    mode !== 'done' && lead ? h('div', { className: 'stoa-sub', style: { gridColumn: '1 / -1' } }, lead) : null,
    h('input', { className: 'stoa-field', autoFocus: true, value: step, 'aria-label': 'The next step',
      placeholder: mode === 'done' ? 'The next step (leave empty if nothing is planned)' : 'The next step',
      onChange: event => setStep(event.target.value),
      onKeyDown: event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) save(); if (event.key === 'Escape') close() } }),
    h('input', { className: 'stoa-field', type: 'date', value: due, min: today(), 'aria-label': 'Due', onChange: event => setDue(event.target.value) }),
    h(Btn, { kind: 'primary', disabled: busy || (mode === 'plan' && !step.trim()), onClick: save }, mode === 'done' ? 'Mark done' : 'Save'),
    h(Btn, { kind: 'quiet', disabled: busy, onClick: close }, 'Cancel'))
}

/** Put a record aside for a while, or until a date. Until then it is on no list that asks for attention. */
function Snooze({ deal, busy, run }) {
  const [picking, setPicking] = useState(false)
  const [date, setDate] = useState('')
  if (picking) {
    return h('span', { className: 'stoa-pickdate' },
      h('input', { className: 'stoa-field', type: 'date', autoFocus: true, min: tomorrow(), value: date, 'aria-label': 'Snooze until', onChange: event => setDate(event.target.value),
        onKeyDown: event => { if (event.key === 'Escape') setPicking(false) } }),
      h(Btn, { disabled: busy || !date || date <= today(), onClick: () => { run({ verb: 'snooze', until: date }); setPicking(false) } }, 'Snooze'),
      h(Btn, { kind: 'quiet', onClick: () => setPicking(false), 'aria-label': 'Cancel' }, '×'))
  }
  const off = asleep(deal)
  return h('select', { className: 'stoa-select', value: '', disabled: busy, 'aria-label': 'Snooze',
    title: 'Put it aside: it leaves Today, the due list and the quiet list until then',
    onChange: event => {
      const pick = event.target.value
      if (pick === 'date') setPicking(true)
      else if (pick === 'wake') run({ verb: 'snooze', days: 0 })
      else if (pick) run({ verb: 'snooze', days: Number(pick) })
    } },
  [h('option', { key: 'none', value: '' }, off ? 'Snoozed to ' + shortDate(deal.snoozed_until) : 'Snooze…')]
    .concat(off ? [h('option', { key: 'wake', value: 'wake' }, 'Wake it now')] : [])
    .concat([['1', 'Until tomorrow'], ['3', '3 days'], ['7', 'A week'], ['14', 'Two weeks'], ['30', 'A month']].map(pair => h('option', { key: pair[0], value: pair[0] }, pair[1])))
    .concat([h('option', { key: 'date', value: 'date' }, 'Pick a date…')]))
}

/** Hand a record's next step to Hermes from the page: it writes in the dock's conversation. */
function draftFor(deal, quiet, sessionId, pipe, where) {
  if (quiet || !deal.next_step) return act(deal.id, { verb: 'draft' }, sessionId, pipe)
  toChat('On the Stoa desk' + (where || '') + ', ' + deal.name + ' (record ' + deal.id + ') has this next step due: “' + deal.next_step + '”. Draft what it needs and show me.', sessionId)
  return Promise.resolve(null)
}

// Each kind of thing that wants you is a group that opens. Closed, it is one line: how many, what, and who.
const $folds = atom({}) // which groups on Today are open, kept between visits: { overdue: true, … }
function setFold(id, open) {
  const next = { ...$folds.get(), [id]: open }
  $folds.set(next)
  if (storage) storage.set('folds', next)
}

/** The first few names and how many more: enough to know a group without opening it. */
function names(list, limit = 3) {
  const all = [...new Set(list.filter(Boolean))]
  if (all.length > limit) return all.slice(0, limit).join(', ') + ' and ' + (all.length - limit) + ' more'
  return all.length > 1 ? all.slice(0, -1).join(', ') + ' and ' + all[all.length - 1] : all.join('')
}

function Fold({ id, count, tone, title, help, hint, summary, aside, defaultOpen, children }) {
  const folds = useValue($folds)
  const open = id in folds ? Boolean(folds[id]) : Boolean(defaultOpen)
  return h('section', { className: 'stoa-fold', 'data-open': open ? '1' : '0' },
    h('div', { className: 'stoa-foldhead' },
      h('button', { type: 'button', className: 'stoa-foldmain', 'aria-expanded': open, title: help, onClick: () => setFold(id, !open) },
        h('span', { className: 'stoa-foldmark', 'aria-hidden': true },
          h('svg', { width: 10, height: 10, viewBox: '0 0 10 10', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' },
            h('path', { d: 'M3.5 2l3 3-3 3' }))),
        h('span', { className: 'stoa-foldtitle' }, title),
        h('b', { className: 'stoa-foldcount', 'data-tone': tone || '' }, String(count)),
        h('span', { className: 'stoa-foldsum stoa-clip' }, open ? (hint || '') : summary)),
      open && aside ? h('span', { className: 'stoa-foldaside' }, aside) : null),
    open ? h('div', { className: 'stoa-foldbody' }, children) : null)
}

const TODAY_LISTS = [
  { key: 'overdue', title: 'Overdue', tone: 'bad', help: 'The next step had a date, and the date has passed.' },
  { key: 'due_today', title: 'Due today', tone: 'warn', help: 'The next step is dated today.' },
  { key: 'drafts', title: 'Writing waiting for Hermes', tone: 'good', help: 'A button asked for a draft and nobody has picked it up yet.' },
  { key: 'invoices_overdue', title: 'Invoices overdue', tone: 'bad', help: 'Sent, not paid in full, and past the due date.' },
  { key: 'to_invoice', title: 'Won, not invoiced', tone: 'warn', help: 'Won in the last two months with no invoice on the record. Shown once the desk keeps invoices at all.' },
  { key: 'quiet', title: 'Gone quiet', tone: '', help: 'No call, email, note or move for longer than the stage allows. Your playbook sets the days for each stage.' },
  { key: 'new', title: 'New, nothing planned', tone: '', help: 'Added in the last week, with no next step yet.' },
  { key: 'unplanned', title: 'Won, no next step yet', tone: 'warn', help: 'Won, and the work after the win has begun (onboarding, say), but nothing is planned for it. Plan its first step.' }
]

/** What a row on Today says under its name, and the figure on its right, for each list. */
const dayFacts = pb => ({
  overdue: (deal, row) => [deal.next_step || deal.stage_label, row.days + 'd overdue'],
  due_today: deal => [deal.next_step || deal.stage_label, 'today'],
  drafts: deal => [deal.stage_label + ' · a draft is waiting to be written', ''],
  invoices_overdue: (deal, row) => ['Invoice' + (row.number ? ' #' + row.number : '') + ' · ' + exact(row.owed, pb.currency) + ' owed', row.days + 'd late'],
  to_invoice: (deal, row) => [exact(row.amount, pb.currency) + ' · ' + pb.won.label.toLowerCase() + (row.days ? ' ' + row.days + 'd ago' : ' today'), ''],
  quiet: (deal, row) => [deal.stage_label + ' · nothing for ' + row.days + 'd', 'nudge due after ' + row.expected + 'd'],
  new: deal => [[deal.company, 'added ' + ago(deal.created_at)].filter(Boolean).join(' · '), ''],
  unplanned: (deal, row) => ['In ' + (row.delivery || 'delivery').toLowerCase() + ' · nothing planned', row.days ? row.days + 'd' : 'today']
})

const $pulsePeak = new Map() // key: tour/own + pipeline + date -> { approvals: n, needs: n }

const QUICK_DATES = [['Tomorrow', 1], ['+3 days', 3], ['Next week', 7], ['+2 weeks', 14]]

function buildTriageQueue(state) {
  if (!state || !state.today || !state.playbook) return []
  const day = state.today, pb = state.playbook
  const byId = new Map((state.deals || []).map(deal => [deal.id, deal]))
  const facts = dayFacts(pb)
  const out = []
  const rawApps = (day.approvals || []).filter(item => !item.list)
  const order = {}
  rawApps.forEach((item, index) => {
    const about = item.deal || (item.intake + ':' + item.n)
    if (!(about in order)) order[about] = index
  })
  rawApps.slice().sort((a, b) => (order[a.deal || (a.intake + ':' + a.n)] - order[b.deal || (b.intake + ':' + b.n)]))
    .forEach(item => {
      out.push({
        uid: 'approval:' + item.intake + ':' + item.n,
        kind: 'approval',
        category: 'Waiting for your approval',
        tone: 'good',
        meta: [item.source, ago(item.at)].filter(Boolean).join(' · '),
        item,
        deal: item.deal ? (byId.get(item.deal) || null) : null
      })
    })
  for (const list of TODAY_LISTS) {
    const entries = day[list.key] || []
    for (const row of entries) {
      const deal = byId.get(row.id)
      if (!deal) continue
      const [sub, right] = facts[list.key](deal, row)
      out.push({
        uid: list.key + ':' + deal.id + ':' + (row.invoice || ''),
        kind: list.key,
        category: list.key === 'to_invoice' ? pb.won.label + ', not invoiced' : list.title,
        tone: list.tone || '',
        meta: right || '',
        sub,
        row,
        deal
      })
    }
  }
  return out
}

/** Morning Triage Focus Mode (⌘E): step through every pending decision, overdue step, and quiet deal one card at a time. */
function TriageView({ state, inspectId, setOpenId, openCall, onExit, setTab }) {
  const pb = state.playbook
  const last = useValue($last)
  const queue = buildTriageQueue(state)
  const [cursor, setCursor] = useState(0)
  const [cleared, setCleared] = useState(0)
  const [busy, setBusy] = useState(false)
  const [completing, setCompleting] = useState(false)
  const [nextStep, setNextStep] = useState('')
  const [nextDue, setNextDue] = useState('')
  const [draftText, setDraftText] = useState('')
  const stepInputRef = useRef(null)

  const idx = queue.length ? Math.min(cursor, queue.length - 1) : 0
  const current = queue[idx] || null
  const curUid = current ? current.uid : ''
  const isPlanOnly = Boolean(current && (current.kind === 'new' || current.kind === 'unplanned' || (current.deal && !current.deal.next_step)))
  const baseDraft = current && current.kind === 'approval'
    ? String(current.item.draft || current.item.reply || current.item.message || current.item.body || '').trim() : ''

  useEffect(() => {
    const active = document.activeElement
    if (active && active.closest && active.closest('.stoa-composer')) active.blur()
  }, [])

  useEffect(() => {
    const autoPlan = Boolean(current && (current.kind === 'new' || current.kind === 'unplanned'))
    setCompleting(autoPlan)
    setNextStep('')
    setNextDue(plusDaysIso(3))
    setDraftText(baseDraft)
  }, [curUid])

  useEffect(() => {
    if (completing && stepInputRef.current) setTimeout(() => stepInputRef.current && stepInputRef.current.focus(), 20)
  }, [completing, curUid])

  const activeDealId = current && current.deal ? current.deal.id : ''
  const detailQ = useQuery({
    queryKey: ['stoa', 'deal', activeDealId],
    queryFn: () => rest('/deal/' + encodeURIComponent(activeDealId)),
    enabled: Boolean(activeDealId),
    staleTime: 5000
  })
  const fullDeal = (detailQ.data && detailQ.data.id === activeDealId) ? detailQ.data : (current && current.deal)

  const skip = delta => {
    if (!queue.length) return
    setCursor((idx + delta + queue.length) % queue.length)
  }
  const doApprove = async () => {
    if (!current || current.kind !== 'approval' || busy) return
    setBusy(true)
    const res = await decide(current.item, 'approve')
    if (res && baseDraft && draftText.trim()) {
      toChat('Follow-up draft for ' + current.item.name + (current.item.deal ? ' (record ' + current.item.deal + ')' : '') + ':\n\n' + draftText.trim())
    }
    setBusy(false)
    if (res) setCleared(c => c + 1)
  }
  const doDecline = async () => {
    if (!current || current.kind !== 'approval' || busy) return
    setBusy(true)
    const res = await decide(current.item, 'decline')
    setBusy(false)
    if (res) setCleared(c => c + 1)
  }
  const doCompleteStep = async () => {
    if (!current || !current.deal || busy) return
    if (isPlanOnly && !nextStep.trim()) return
    setBusy(true)
    const res = await act(current.deal.id, { verb: isPlanOnly ? 'update' : 'done', next_step: nextStep.trim(), next_due: nextDue })
    setBusy(false)
    if (res) setCleared(c => c + 1)
  }
  const doSnooze = async days => {
    if (!current || !current.deal || busy) return
    setBusy(true)
    const res = await act(current.deal.id, { verb: 'snooze', days })
    setBusy(false)
    if (res) setCleared(c => c + 1)
  }
  const doPaid = async () => {
    if (!current || current.kind !== 'invoices_overdue' || !current.deal || busy) return
    setBusy(true)
    const res = await bill(current.deal.id, { verb: 'pay', invoice: String(current.row.invoice) })
    setBusy(false)
    if (res) setCleared(c => c + 1)
  }
  const doDraft = () => {
    if (!current || !current.deal || busy) return
    if (current.kind === 'invoices_overdue') {
      const row = current.row
      toChat('On the Stoa desk, ' + current.deal.name + ' (record ' + current.deal.id + ') has an invoice'
        + (row.number ? ' #' + row.number : '') + ' with ' + exact(row.owed, pb.currency) + ' still owed, ' + row.days + ' days past due. Draft a short, polite payment reminder and show me.')
      return
    }
    if (current.kind === 'drafts') {
      toChat('Do the writing task waiting on ' + current.deal.name + ' on the Stoa desk (record ' + current.deal.id + ').')
      return
    }
    draftFor(current.deal, current.kind === 'quiet')
  }
  const doUndo = async () => {
    const l = $last.get()
    if (!l || busy) return
    setBusy(true)
    if (typeof l.run === 'function') { $last.set(null); await l.run() }
    else await undo(l.deal, l.op)
    setBusy(false)
    setCleared(c => Math.max(0, c - 1))
  }

  useEffect(() => {
    const onKey = event => {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || !deskShowing()) return
      if (inspectId || $callMode.get()) return
      if (document.querySelector('[aria-modal="true"], dialog[open], .stoa-stagemenu, .sd-create-menu, .sd-tour-menu')) return
      const el = event.target
      const inField = Boolean(el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName || '')))
      if (event.key === 'Escape') {
        event.preventDefault()
        if (completing && current && current.kind !== 'new' && current.kind !== 'unplanned') { setCompleting(false); return }
        onExit()
        return
      }
      if (inField || event.metaKey || event.ctrlKey || event.altKey) return
      const k = String(event.key || '').toLowerCase()
      if (k === 'j' || event.key === 'ArrowRight') { event.preventDefault(); skip(1); return }
      if (k === 'k' || event.key === 'ArrowLeft') { event.preventDefault(); skip(-1); return }
      if (event.repeat) return        // a held key moves along the list, but acts once: holding "a" must not approve one item after another
      if (k === 'z' && $last.get()) { event.preventDefault(); doUndo(); return }
      if (!current) return
      if (k === 'o' && current.deal) { event.preventDefault(); setOpenId(current.deal.id); return }
      if (k === 'm' && current.deal && openCall) { event.preventDefault(); openCall(current.deal.id); return }
      if (current.kind === 'approval') {
        if (k === 'a') { event.preventDefault(); doApprove() }
        else if (k === 'd') { event.preventDefault(); doDecline() }
        return
      }
      if (k === 'c') { event.preventDefault(); setCompleting(v => !v); return }
      if (k === 'f') { event.preventDefault(); doDraft(); return }
      if (k === 'p' && current.kind === 'invoices_overdue') { event.preventDefault(); doPaid(); return }
      if (k === '1') { event.preventDefault(); doSnooze(1); return }
      if (k === '3') { event.preventDefault(); doSnooze(3); return }
      if (k === '7') { event.preventDefault(); doSnooze(7) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const total = cleared + queue.length
  const pct = total > 0 ? Math.round((cleared / total) * 100) : 100

  return h('div', { className: 'stoa-triage', role: 'region', 'aria-label': 'Focus mode' },
    h('div', { className: 'stoa-triage-head' },
      h('div', { className: 'stoa-triage-stat' },
        h('b', null, queue.length ? ('Cleared ' + cleared + ' of ' + total) : 'All clear'),
        h('div', { className: 'stoa-triage-prog', 'aria-hidden': true }, h('i', { style: { width: pct + '%' } })),
        queue.length ? h('span', null, queue.length + ' left') : null),
      h('div', { className: 'stoa-triage-nav' },
        last ? h(Btn, { kind: 'quiet', disabled: busy, onClick: doUndo }, 'Undo ', h('kbd', { className: 'stoa-kbd' }, 'Z')) : null,
        queue.length > 1 ? h(Btn, { kind: 'quiet', disabled: busy, title: 'Previous item (K or ←)', onClick: () => skip(-1) }, '← ', h('kbd', { className: 'stoa-kbd' }, 'K')) : null,
        queue.length ? h('span', { className: 'stoa-sub', style: { padding: '0 4px', fontVariantNumeric: 'tabular-nums' } }, (idx + 1) + ' / ' + queue.length) : null,
        queue.length > 1 ? h(Btn, { kind: 'quiet', disabled: busy, title: 'Skip to next item (J or →)', onClick: () => skip(1) }, 'Next ', h('kbd', { className: 'stoa-kbd' }, 'J')) : null,
        h(Btn, { onClick: onExit }, 'Exit focus ', h('kbd', { className: 'stoa-kbd' }, 'Esc')))),
    !current
      ? h('div', { className: 'stoa-triage-zero' },
          h('div', { className: 'stoa-triage-zero-ico', 'aria-hidden': true }, '✓'),
          h('h2', { style: { margin: '0 0 6px', fontSize: 21, fontWeight: 700, letterSpacing: '-.02em' } }, 'Today is clear.'),
          h('p', { className: 'stoa-sub', style: { margin: '0 0 18px', fontSize: 13 } },
            cleared ? 'You cleared ' + plural(cleared, 'item', 'items') + ' in this triage session.' : 'Every approval and due step on this pipeline has been handled.'),
          h('div', { style: { display: 'inline-flex', gap: 8 } },
            h(Btn, { kind: 'primary', onClick: onExit }, 'Back to Briefing'),
            setTab ? h(Btn, { onClick: () => { onExit(); setTab('pipeline', 'board') } }, 'Open Pipeline Board →') : null))
      : current.kind === 'approval'
        ? (() => {
            const item = current.item
            const what = item.kind === 'new' ? 'New' + (item.stage ? ' at ' + item.stage : '') : cap((item.changes || []).map(changeText).join(' · '))
            const where = [item.company !== item.name ? item.company : '', item.group !== item.company ? item.group : ''].filter(Boolean).join(' · ')
            const evList = item.evidence || []
            const bullets = Array.isArray(item.bullets) ? item.bullets : []
            return h('div', { key: current.uid, className: 'stoa-triage-card' },
              h('div', { className: 'stoa-triage-top' },
                h('span', { className: 'stoa-triage-cat', 'data-tone': 'good' },
                  h('i', { className: 'stoa-dot', 'data-tone': 'good', style: { marginTop: 0 } }),
                  current.category,
                  current.meta ? h('span', { className: 'stoa-sub', style: { textTransform: 'none', letterSpacing: 0, fontWeight: 450 } }, '· ' + current.meta) : null),
                h('div', { className: 'stoa-triage-topacts' },
                  current.deal ? h(Btn, { kind: 'quiet', onClick: () => setOpenId(current.deal.id) }, 'Inspect ', h('kbd', { className: 'stoa-kbd' }, 'O')) : null,
                  current.deal && openCall ? h(Btn, { kind: 'quiet', onClick: () => openCall(current.deal.id) }, 'Call Mode ', h('kbd', { className: 'stoa-kbd' }, 'M')) : null)),
              h('div', { className: 'stoa-triage-body' },
                h('div', { className: 'stoa-triage-hrow' },
                  h('h2', { className: 'stoa-triage-title' }, item.name),
                  current.deal && current.deal.value ? h('span', { className: 'stoa-triage-val' }, money(current.deal.value, pb.currency)) : null),
                where ? h('div', { className: 'stoa-triage-meta' }, where) : null,
                h('div', { className: 'stoa-triage-box', 'data-tone': 'good' },
                  h('div', { className: 'stoa-eyebrow', style: { marginBottom: 4 } }, 'Proposed update'),
                  h('div', { className: 'stoa-triage-step' }, what),
                  item.case ? h('div', { className: 'stoa-sub', style: { marginTop: 6, color: 'var(--ui-text-secondary)' } }, item.case) : null,
                  evList.map((entry, eIdx) => h('div', { key: eIdx, className: 'stoa-ev-entry', style: { marginTop: 8 } },
                    h('div', { className: 'stoa-ev-meta' }, [EVIDENCE[entry.kind] || cap(entry.kind) || 'Evidence', entry.who, entry.at].filter(Boolean).join(' · ')),
                    (entry.text || entry.quote || entry.summary) ? h('blockquote', { className: 'stoa-ev-quote' }, entry.text || entry.quote || entry.summary) : null)),
                  !evList.length && item.quote ? h('blockquote', { className: 'stoa-ev-quote', style: { marginTop: 8 } }, item.quote) : null,
                  bullets.length ? h('ul', { className: 'stoa-ev-bullets', style: { marginTop: 8 } }, bullets.map((b, bIdx) => h('li', { key: bIdx }, b))) : null,
                  baseDraft ? h('div', { className: 'stoa-ev-draftblock', style: { marginTop: 10 } },
                    h('div', { className: 'stoa-ev-drafthead' }, h('span', null, 'Draft message')),
                    h('textarea', { className: 'stoa-ev-draft', value: draftText, 'aria-label': 'Draft message', onChange: e => setDraftText(e.target.value) })) : null)),
              h('div', { className: 'stoa-triage-foot' },
                h('div', { className: 'stoa-triage-pri' },
                  h(Btn, { kind: 'primary', disabled: busy, onClick: doApprove }, '✓  ' + (baseDraft ? 'Approve & Send ' : 'Approve '), h('kbd', { className: 'stoa-kbd' }, 'A')),
                  h(Btn, { disabled: busy, onClick: doDecline }, 'Decline ', h('kbd', { className: 'stoa-kbd' }, 'D'))),
                h('div', { className: 'stoa-triage-sec' },
                  queue.length > 1 ? h(Btn, { kind: 'quiet', disabled: busy, onClick: () => skip(1) }, 'Skip for now → ', h('kbd', { className: 'stoa-kbd' }, 'J')) : null)))
          })()
        : (() => {
            const deal = fullDeal || current.deal
            const recentTouches = ((deal && deal.activity) || []).filter(e => !e.undone).slice(0, 2)
            const peopleList = ((deal && deal.people) || []).slice(0, 3)
            const whereParts = [deal.company && deal.company !== deal.name ? deal.company : (deal.group || ''), deal.stage_label, deal.owner].filter(Boolean)
            return h('div', { key: current.uid, className: 'stoa-triage-card' },
              h('div', { className: 'stoa-triage-top' },
                h('span', { className: 'stoa-triage-cat', 'data-tone': current.tone },
                  h('i', { className: 'stoa-dot', 'data-tone': current.tone || 'good', style: { marginTop: 0 } }),
                  current.category,
                  current.meta ? h('span', { className: 'stoa-sub', style: { textTransform: 'none', letterSpacing: 0, fontWeight: 500 } }, '· ' + current.meta) : null),
                h('div', { className: 'stoa-triage-topacts' },
                  h(Btn, { kind: 'quiet', onClick: () => setOpenId(deal.id) }, 'Inspect ', h('kbd', { className: 'stoa-kbd' }, 'O')),
                  openCall ? h(Btn, { kind: 'quiet', onClick: () => openCall(deal.id) }, 'Call Mode ', h('kbd', { className: 'stoa-kbd' }, 'M')) : null)),
              h('div', { className: 'stoa-triage-body' },
                h('div', { className: 'stoa-triage-hrow' },
                  h('h2', { className: 'stoa-triage-title' }, deal.name),
                  deal.value ? h('span', { className: 'stoa-triage-val' }, money(deal.value, pb.currency)) : null),
                whereParts.length ? h('div', { className: 'stoa-triage-meta' }, whereParts.join(' · ')) : null,
                h('div', { className: 'stoa-triage-box', 'data-tone': current.tone },
                  h('div', { className: 'stoa-eyebrow', style: { marginBottom: 4 } },
                    current.kind === 'invoices_overdue' || current.kind === 'to_invoice' ? 'Billing action' : (deal.next_step ? 'Current next step' : 'Needs attention')),
                  h('div', { className: 'stoa-triage-step' },
                    current.kind === 'overdue' || current.kind === 'due_today' ? (deal.next_step || current.sub) : current.sub),
                  (peopleList.length || recentTouches.length || deal.notes) ? h('div', { className: 'stoa-triage-ctx' },
                    peopleList.length ? h('div', { className: 'stoa-triage-ctxrow' },
                      h('b', null, 'People'),
                      h('span', null, peopleList.map(p => p.name + (p.title ? ' (' + p.title + ')' : '')).join(' · '))) : null,
                    deal.notes ? h('div', { className: 'stoa-triage-ctxrow' },
                      h('b', null, 'Notes'),
                      h('span', { className: 'stoa-clamp' }, deal.notes)) : null,
                    recentTouches.map((t, tIdx) => h('div', { key: tIdx, className: 'stoa-triage-ctxrow' },
                      h('b', null, tIdx === 0 ? 'Latest' : 'Prior'),
                      h('span', null, (LOG_KINDS[t.kind] || cap(t.kind)) + ': ' + t.text + ' (' + ago(t.at) + ')')))) : null),
                completing ? h('div', { className: 'stoa-triage-plan' },
                  h('div', { className: 'stoa-eyebrow' },
                    isPlanOnly ? 'Set the next concrete move' : '✓ Marking “' + deal.next_step + '” done — what comes next?'),
                  h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 144px', gap: 8 } },
                    h('input', { ref: stepInputRef, className: 'stoa-field', style: { marginTop: 0 }, value: nextStep,
                      placeholder: isPlanOnly ? 'e.g. Send pricing options & book review call' : 'Next step (or leave empty if none yet)',
                      'aria-label': 'Next step', onChange: e => setNextStep(e.target.value),
                      onKeyDown: e => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); doCompleteStep() }
                        if (e.key === 'Escape' && !isPlanOnly) { e.preventDefault(); e.stopPropagation(); setCompleting(false) }
                      } }),
                    h('input', { className: 'stoa-field', style: { marginTop: 0 }, type: 'date', min: today(), value: nextDue,
                      'aria-label': 'Due date', onChange: e => setNextDue(e.target.value) })),
                  h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
                    h('div', { className: 'stoa-qdates' },
                      QUICK_DATES.map(([lbl, d]) => {
                        const iso = plusDaysIso(d)
                        return h('button', { type: 'button', key: lbl, className: 'stoa-qdate', 'data-on': nextDue === iso ? '1' : '0',
                          onClick: () => setNextDue(iso) }, lbl)
                      })),
                    h('div', { style: { display: 'inline-flex', gap: 6 } },
                      !isPlanOnly ? h(Btn, { kind: 'quiet', disabled: busy, onClick: () => setCompleting(false) }, 'Cancel') : null,
                      h(Btn, { kind: 'primary', disabled: busy || (isPlanOnly && !nextStep.trim()), onClick: doCompleteStep },
                        isPlanOnly ? 'Save step ↵' : 'Mark done & next ↵')))) : null),
              h('div', { className: 'stoa-triage-foot' },
                h('div', { className: 'stoa-triage-pri' },
                  current.kind === 'invoices_overdue'
                    ? h(Btn, { kind: 'primary', disabled: busy, onClick: doPaid }, '✓  Mark Paid ', h('kbd', { className: 'stoa-kbd' }, 'P'))
                    : current.kind === 'to_invoice'
                      ? h(Btn, { kind: 'primary', disabled: busy, onClick: () => { $billing.set(deal.id); setOpenId(deal.id) } }, '+  Add invoice')
                      : !completing
                        ? h(Btn, { kind: 'primary', disabled: busy, onClick: () => setCompleting(true) },
                            (isPlanOnly ? '+  Plan step ' : '✓  Complete '), h('kbd', { className: 'stoa-kbd' }, 'C'))
                        : null,
                  h(Btn, { kind: 'go', disabled: busy, onClick: doDraft },
                    '✦  ' + (current.kind === 'quiet' ? 'Draft nudge ' : current.kind === 'invoices_overdue' ? 'Draft reminder ' : 'Draft follow-up '),
                    h('kbd', { className: 'stoa-kbd' }, 'F'))),
                h('div', { className: 'stoa-triage-sec' },
                  current.kind !== 'drafts' ? [
                    h(Btn, { key: 's1', kind: 'quiet', disabled: busy, title: 'Snooze until tomorrow (1)', onClick: () => doSnooze(1) }, '1d ', h('kbd', { className: 'stoa-kbd' }, '1')),
                    h(Btn, { key: 's3', kind: 'quiet', disabled: busy, title: 'Snooze 3 days (3)', onClick: () => doSnooze(3) }, '3d ', h('kbd', { className: 'stoa-kbd' }, '3')),
                    h(Btn, { key: 's7', kind: 'quiet', disabled: busy, title: 'Snooze 1 week (7)', onClick: () => doSnooze(7) }, '1w ', h('kbd', { className: 'stoa-kbd' }, '7'))
                  ] : null,
                  queue.length > 1 ? h(Btn, { kind: 'quiet', disabled: busy, onClick: () => skip(1) }, 'Skip → ', h('kbd', { className: 'stoa-kbd' }, 'J')) : null)))
          })())
}

// -- a calm Today: one sentence, three quiet numbers, and the work grouped by what it asks of you ------------
const NUM_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const countWords = (n, one, many) => (n < NUM_WORDS.length ? NUM_WORDS[n] : String(n)) + ' ' + (n === 1 ? one : many)
const joinWords = parts => (parts.length <= 1 ? parts.join('') : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1])
function greetingNow() {
  const hour = new Date().getHours()
  return hour >= 5 && hour < 12 ? 'Good morning' : hour >= 12 && hour < 17 ? 'Good afternoon' : 'Good evening'
}
function longDate(iso) {
  const d = iso ? new Date(iso + 'T12:00:00') : new Date()
  return isNaN(d) ? '' : d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
}
/** A date as a person says it, from today: Today, Tomorrow, Friday, or Dec 12. */
function calmDay(iso) {
  if (!iso) return 'Later'
  const then = Date.parse(iso + 'T12:00:00'), now = Date.parse(today() + 'T12:00:00')
  if (!then || !now) return shortDate(iso)
  const days = Math.round((then - now) / 864e5)
  if (days < 0) return 'Earlier'
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days < 7) return new Date(then).toLocaleDateString(undefined, { weekday: 'long' })
  return shortDate(iso)
}

/** A row that is on its way out: it fades and slides a little before the desk takes it away. */
function useLeave() {
  const [leaving, setLeaving] = useState(false)
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])
  const leave = fn => {
    setLeaving(true)
    return new Promise(resolve => setTimeout(resolve, 220))
      .then(() => Promise.resolve(fn()))
      .then(result => { if (alive.current && !result) setLeaving(false); return result })
      .catch(() => { if (alive.current) setLeaving(false); return null })
  }
  return [leaving, leave]
}

/** One thing on Today, quiet at rest: who, the one line that matters, and a small tag. Its moves appear on hover or focus. */
function CalmRow({ deal, pb, tone, tag, sub, open, onOpen, acts, form }) {
  const [leaving, leave] = useLeave()
  return h('div', { className: 'stoa-dayrow', 'data-open': open ? '1' : '0', 'data-leaving': leaving ? '1' : '0', 'data-form': form ? '1' : '0' },
    h('button', { type: 'button', className: 'stoa-crow-main', title: 'Open ' + deal.name, onClick: onOpen },
      h('i', { className: 'stoa-crow-dot', 'data-tone': tone || '', 'aria-hidden': true }),
      h('span', { className: 'stoa-crow-text' },
        h('span', { className: 'stoa-crow-name' }, h('span', { className: 'stoa-clip' }, deal.name),
          deal.value ? h('span', { className: 'stoa-crow-val' }, money(deal.value, pb.currency)) : null),
        sub ? h('span', { className: 'stoa-crow-sub' }, sub) : null)),
    h('span', { className: 'stoa-crow-side' },
      tag ? h('span', { className: 'stoa-crow-tag', 'data-tone': tone || '' }, tag) : null,
      h('span', { className: 'stoa-crow-acts' }, acts(leave))),
    form || null)
}

/** The colonnade, drawn in a few lines: shown when Today has nothing left to ask. */
function ColonnadeMark() {
  return h('svg', { className: 'stoa-calm-mark', width: 64, height: 52, viewBox: '0 0 64 52', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
    h('path', { d: 'M6 15 L32 4 L58 15 Z' }),
    h('path', { d: 'M8 19 H56' }),
    h('path', { d: 'M13 23 V43 M23 23 V43 M32 23 V43 M41 23 V43 M51 23 V43' }),
    h('path', { d: 'M6 47 H58' }))
}

// What each kind of row says: its tag (on the right, at rest) and its one line (under the name).
const CALM_TAGS = (pb) => ({
  overdue: (deal, row) => [row.days + 'd overdue', deal.next_step || deal.stage_label],
  due_today: deal => ['due today', deal.next_step || deal.stage_label],
  drafts: deal => ['draft waiting', deal.stage_label],
  invoices_overdue: (deal, row) => [exact(row.owed, pb.currency) + ' · ' + row.days + 'd late', 'Invoice' + (row.number ? ' #' + row.number : '')],
  to_invoice: (deal, row) => [exact(row.amount, pb.currency) + ' to bill', pb.won.label + (row.days ? ' ' + row.days + 'd ago' : ' today')],
  quiet: (deal, row) => ['quiet ' + row.days + 'd', deal.stage_label + ' · nudge after ' + row.expected + 'd'],
  new: deal => ['new', [deal.company, 'added ' + ago(deal.created_at)].filter(Boolean).join(' · ')],
  unplanned: (deal, row) => ['no plan yet', 'In ' + (row.delivery || 'delivery').toLowerCase() + ' · nothing planned']
})

const TODAY_BUCKETS = [
  { id: 'do', title: 'Follow up', hint: 'Next steps that are due', lists: ['overdue', 'due_today', 'drafts'] },
  { id: 'money', title: 'Money', hint: 'Invoices to chase and wins to bill', lists: ['invoices_overdue', 'to_invoice'] },
  { id: 'checkin', title: 'Check in', hint: 'Quiet records, and new ones with no plan', lists: ['quiet', 'new', 'unplanned'] }
]

function Today({ state, openId, setOpenId, openClient, setTab, cashShown }) {
  const pb = state.playbook, day = state.today, totals = state.totals || {}
  const goTab = setTab || (name => $tab.set(name))
  const [form, setForm] = useState(null) // the row with its "what comes next" form open: { id, mode }
  const [busy, setBusy] = useState('')
  const [openProp, setOpenProp] = useState('')
  const byId = new Map(state.deals.map(deal => [deal.id, deal]))
  const listMeta = new Map(TODAY_LISTS.map(list => [list.key, list]))
  const tags = CALM_TAGS(pb)
  const run = (id, body) => { setBusy(id); return act(id, body).then(result => { setBusy(''); return result }) }
  const snooze = (deal, leave) => h(Snooze, { key: 'snooze', deal, busy: busy === deal.id, run: body => leave(() => run(deal.id, body)) })
  const moves = {
    overdue: (deal, row, leave) => [
      h(Btn, { key: 'done', kind: 'go', title: 'Log it as done and say what comes next', onClick: () => setForm({ id: deal.id, mode: 'done' }) }, '✓  Done'),
      h(Btn, { key: 'draft', kind: 'quiet', title: 'Hermes drafts what this step needs', onClick: () => draftFor(deal) }, 'Draft it'),
      snooze(deal, leave)],
    invoices_overdue: (deal, row, leave) => [
      h(Btn, { key: 'paid', kind: 'go', title: 'Everything still owed came in', onClick: () => leave(() => bill(deal.id, { verb: 'pay', invoice: String(row.invoice) })) }, 'Paid'),
      h(Btn, { key: 'remind', kind: 'quiet', title: 'Hermes drafts a payment reminder', onClick: () => toChat('On the Stoa desk, ' + deal.name + ' (record ' + deal.id + ') has an invoice'
        + (row.number ? ' #' + row.number : '') + ' with ' + exact(row.owed, pb.currency) + ' still owed, ' + row.days + ' days past due. Draft a short, polite payment reminder and show me.') }, 'Draft reminder'),
      snooze(deal, leave)],
    to_invoice: (deal, row, leave) => [
      h(Btn, { key: 'bill', kind: 'go', onClick: () => { $billing.set(deal.id); setOpenId(deal.id) } }, 'Add invoice'),
      snooze(deal, leave)],
    drafts: deal => [h(Btn, { key: 'write', kind: 'go', onClick: () => toChat('Do the writing task waiting on ' + deal.name + ' on the Stoa desk (record ' + deal.id + ').') }, 'Write it now')],
    quiet: (deal, row, leave) => [
      h(Btn, { key: 'draft', kind: 'go', title: 'Hermes drafts a follow-up from the record and its log', onClick: () => draftFor(deal, true) }, 'Draft a nudge'),
      snooze(deal, leave)],
    new: deal => [h(Btn, { key: 'plan', kind: 'go', onClick: () => setForm({ id: deal.id, mode: 'plan' }) }, 'Plan next step')],
    unplanned: (deal, row) => [h(Btn, { key: 'plan', kind: 'go', onClick: () => setForm({ id: deal.id, mode: 'plan' }) }, 'Plan the ' + (row.delivery || 'next').toLowerCase() + ' step')]
  }
  moves.due_today = moves.overdue

  // Decide: suggestions waiting for a yes. A record with one is shown there, once, with what else it owes.
  const approvalsRaw = day.approvals || []
  const approvalDeals = new Set(approvalsRaw.filter(item => !item.list && item.deal).map(item => item.deal))
  const alsoFor = new Map()
  for (const row of (day.overdue || [])) if (approvalDeals.has(row.id) && !alsoFor.has(row.id)) alsoFor.set(row.id, 'also ' + row.days + 'd overdue')
  for (const row of (day.due_today || [])) if (approvalDeals.has(row.id) && !alsoFor.has(row.id)) alsoFor.set(row.id, 'also due today')
  // The other groups, each record once, in the order that matters most.
  const seen = new Set(approvalDeals)
  const buckets = TODAY_BUCKETS.map(bucket => {
    const items = []
    for (const key of bucket.lists) {
      for (const row of (day[key] || [])) {
        const deal = byId.get(row.id)
        if (!deal) continue
        if (bucket.id !== 'money') { if (seen.has(deal.id)) continue; seen.add(deal.id) }
        const [tag, sub] = tags[key](deal, row)
        items.push({ key, row, deal, tag, sub, tone: (listMeta.get(key) || {}).tone || '' })
      }
    }
    const extra = bucket.id === 'money' ? (day.to_bill || []).length + (day.client_overdue || []).length : 0
    return { ...bucket, items, count: items.length + extra }
  })
  const bucketBy = Object.fromEntries(buckets.map(bucket => [bucket.id, bucket]))
  const decideN = approvalsRaw.length
  const doN = bucketBy.do.count, moneyN = bucketBy.money.count, checkN = bucketBy.checkin.count
  const total = decideN + doN + moneyN + checkN
  // What a person has got through today: once every decision is made, the line says so.
  const peakKey = (state.tour ? 'tour:' : 'own:') + (state.pipeline || 'main') + ':' + (day.date || today())
  const prevPeak = $pulsePeak.get(peakKey) || { approvals: 0, needs: 0 }
  const peak = { approvals: Math.max(prevPeak.approvals || 0, decideN), needs: Math.max(prevPeak.needs || 0, total) }
  $pulsePeak.set(peakKey, peak)
  const parts = []
  if (decideN) parts.push(countWords(decideN, 'decision', 'decisions'))
  if (doN) parts.push(countWords(doN, 'follow-up', 'follow-ups'))
  if (moneyN) parts.push(countWords(moneyN, 'invoice to sort', 'invoices to sort'))
  if (checkN) parts.push(countWords(checkN, 'check-in', 'check-ins'))
  const minutes = Math.max(5, Math.ceil((decideN * 1 + doN * 2 + moneyN * 2 + checkN * 1.5) / 5) * 5)
  const firstUp = decideN ? 'the decisions' : doN ? 'the follow-ups' : moneyN ? 'the money' : 'the check-ins'
  const subLine = [peak.approvals > 0 && !decideN ? 'Decisions done.' : '', 'About ' + minutes + ' minutes.', 'Start with ' + firstUp + '.'].filter(Boolean).join(' ')

  // Three quiet numbers: how the pipeline stands, what is owed, and how the week has gone.
  const openCount = totals.open ?? state.deals.filter(d => d.status === 'open').length
  const quietCount = (day.quiet || []).length
  const strip = (state.cash && state.cash.strip) || {}
  const overdueAmt = (strip.overdue && strip.overdue.value) || 0
  const toBillAmt = (strip.to_bill && strip.to_bill.value) || 0
  const collectedAmt = (strip.collected_month && strip.collected_month.value) || 0
  const cashTone = overdueAmt > 0 ? 'bad' : toBillAmt > 0 ? 'warn' : 'good'
  const openGroup = id => {
    setFold(id, true)
    setTimeout(() => { const el = document.getElementById('stoa-today-' + id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, 30)
  }
  const stats = h('div', { className: 'stoa-calm-stats', role: 'group', 'aria-label': 'At a glance' },
    h('button', { type: 'button', className: 'stoa-calm-stat', title: quietCount ? 'See who has gone quiet' : 'Open the pipeline', onClick: () => (quietCount ? openGroup('checkin') : goTab('pipeline')) },
      h('i', { 'data-tone': quietCount ? 'warn' : 'good', 'aria-hidden': true }),
      h('b', null, String(Math.max(0, openCount - quietCount))), ' on track',
      quietCount ? h('span', { className: 'stoa-calm-statsub' }, ' · ' + quietCount + ' quiet') : null),
    cashShown ? h('button', { type: 'button', className: 'stoa-calm-stat', title: 'Open Cash', onClick: () => goTab('cash') },
      h('i', { 'data-tone': cashTone, 'aria-hidden': true }),
      overdueAmt > 0 ? [h('b', { key: 'v' }, exact(overdueAmt, pb.currency)), ' overdue']
        : toBillAmt > 0 ? [h('b', { key: 'v' }, exact(toBillAmt, pb.currency)), ' to bill']
          : [h('b', { key: 'v' }, exact(collectedAmt, pb.currency) || moneyOrZero(0, pb.currency)), ' collected this month']) : null,
    h('button', { type: 'button', className: 'stoa-calm-stat', title: 'Open the pipeline', onClick: () => goTab('pipeline') },
      h('b', null, String(totals.new_week || 0)), ' new',
      h('span', { className: 'stoa-calm-statsub' }, ' · '), h('b', null, String(totals.moves_week || 0)), (totals.moves_week === 1 ? ' move' : ' moves') + ' this week'))

  if (!total) {
    const coming = day.coming || []
    const next = coming[0] ? byId.get(coming[0].id) : null
    return h('div', { className: 'stoa-today stoa-calm' },
      h('div', { className: 'stoa-calm-clear' },
        h(ColonnadeMark),
        h('h2', null, state.deals.length ? 'You’re clear for today.' : 'A quiet desk.'),
        h('p', null, !state.deals.length ? 'Add a ' + pb.terms.deal + ' or tell Stoa about one below, and Today fills in as the work arrives.'
          : coming.length && next ? cap(countWords(coming.length, 'thing', 'things')) + ' coming up this week — ' + next.name + ' ' + calmDay(coming[0].due).toLowerCase() + '.'
            : 'Nothing is due and nobody has gone quiet. Enjoy the calm.')),
      state.deals.length ? stats : null)
  }

  const rowFor = item => {
    const open = Boolean(form) && form.id === item.deal.id
    return h(CalmRow, { key: item.key + ':' + item.deal.id + ':' + (item.row.invoice || ''), deal: item.deal, pb, tone: item.tone, tag: item.tag, sub: item.sub,
      open: openId === item.deal.id || open, onOpen: () => setOpenId(openId === item.deal.id ? '' : item.deal.id),
      acts: leave => moves[item.key](item.deal, item.row, leave),
      form: open ? h(NextStep, { deal: item.deal, mode: form.mode, close: () => setForm(null) }) : null })
  }
  const summaryOf = bucket => {
    const most = Math.max(0, ...bucket.items.filter(item => item.key === 'overdue').map(item => item.row.days || 0))
    const owed = bucket.items.filter(item => item.key === 'invoices_overdue').reduce((sum, item) => sum + (item.row.owed || 0), 0)
      + (day.client_overdue || []).reduce((sum, row) => sum + (row.owed || 0), 0)
    const who = names(bucket.items.map(item => item.deal.name).concat((day.to_bill || []).map(row => row.client)))
    const tail = bucket.id === 'do' && most ? 'oldest ' + most + 'd' : bucket.id === 'money' && owed ? exact(owed, pb.currency) + ' owed' : ''
    return [who, tail].filter(Boolean).join(' · ')
  }
  const toneOf = bucket => (bucket.items.some(item => item.tone === 'bad') || (bucket.id === 'money' && (day.client_overdue || []).length) ? 'bad'
    : bucket.items.some(item => item.tone === 'warn') || (bucket.id === 'money' && (day.to_bill || []).length) ? 'warn' : '')
  const firstOpen = decideN ? 'approvals' : (buckets.find(bucket => bucket.count) || {}).id
  return h('div', { className: 'stoa-today stoa-calm' },
    h('div', { className: 'stoa-calm-intro' },
      h('h2', { className: 'stoa-calm-lede' }, cap(joinWords(parts)) + '.'),
      h('p', { className: 'stoa-calm-sub' }, subLine)),
    stats,
    h('div', { className: 'stoa-folds stoa-calm-groups' },
      h(Approvals, { state, setOpenId, openKey: openProp, setOpenKey: setOpenProp, alsoFor, defaultOpen: firstOpen === 'approvals' }),
      buckets.filter(bucket => bucket.count).map(bucket => h('div', { key: bucket.id, id: 'stoa-today-' + bucket.id },
        h(Fold, { id: bucket.id, count: bucket.count, tone: toneOf(bucket), title: bucket.title, help: bucket.hint, hint: bucket.hint,
          summary: summaryOf(bucket), defaultOpen: firstOpen === bucket.id },
        bucket.items.map(rowFor),
        bucket.id === 'money' ? (day.to_bill || []).map(row => h(BillMonth, { key: 'tb:' + row.client + row.period, row, pb, showClient: true, openClient })) : null,
        bucket.id === 'money' ? (day.client_overdue || []).map(row => h('div', { key: 'co:' + row.invoice, className: 'stoa-irow' },
          h('span', { className: 'stoa-grow' },
            h('button', { type: 'button', className: 'stoa-proplink stoa-name', onClick: () => openClient(row.client) }, row.client),
            h('span', { className: 'stoa-sub', style: { display: 'block' } }, [row.period ? monthLabel(row.period) : '', row.number ? '#' + row.number : '', exact(row.owed, pb.currency) + ' owed'].filter(Boolean).join(' · '))),
          h('span', { className: 'stoa-num', 'data-tone': 'bad' }, row.days + 'd late'),
          h('span', { className: 'stoa-tacts' }, h(Btn, { kind: 'go', onClick: () => billClient(row.client, { verb: 'pay', invoice: String(row.invoice) }) }, 'Paid')))) : null)))))
}

/** Beside Today: what is coming, a day at a time, and what was put aside. */
function Ahead({ state, setOpenId }) {
  const day = state.today
  const [all, setAll] = useState(false)
  const [asleepOpen, setAsleepOpen] = useState(false)
  const byId = new Map(state.deals.map(deal => [deal.id, deal]))
  const coming = (day.coming || []).filter(row => byId.has(row.id))
  const snoozed = (day.snoozed || []).filter(row => byId.has(row.id))
  const shown = all ? coming : coming.slice(0, 5)
  const groups = []
  for (const row of shown) {
    const label = calmDay(row.due)
    const last = groups[groups.length - 1]
    if (last && last.label === label) last.rows.push(row)
    else groups.push({ label, rows: [row] })
  }
  const line = (row, extra) => {
    const deal = byId.get(row.id)
    return h('div', { key: row.id, className: 'stoa-side-row' },
      h('button', { type: 'button', className: 'stoa-side-item', title: 'Open ' + deal.name, onClick: () => setOpenId(deal.id) },
        h('span', { className: 'stoa-side-name stoa-clip' }, deal.name),
        h('span', { className: 'stoa-side-sub stoa-clip' }, deal.next_step || deal.stage_label)),
      extra || null)
  }
  return h('aside', { className: 'stoa-box stoa-ahead', 'aria-label': 'Coming up' },
    h('div', { className: 'stoa-side-head' }, h('span', null, 'Coming up'), h('small', null, 'Next seven days')),
    groups.length ? groups.map(group => h('div', { key: group.label, className: 'stoa-side-day' },
      h('div', { className: 'stoa-side-daylbl' }, group.label),
      group.rows.map(row => line(row))))
      : h('p', { className: 'stoa-side-empty' }, 'Nothing is dated in the next seven days.'),
    coming.length > 5 ? h('button', { type: 'button', className: 'stoa-side-more', onClick: () => setAll(!all) }, all ? 'Show less' : 'See all ' + coming.length) : null,
    snoozed.length ? h('div', { className: 'stoa-side-asleep' },
      h('button', { type: 'button', className: 'stoa-side-toggle', 'aria-expanded': asleepOpen, onClick: () => setAsleepOpen(!asleepOpen) },
        h('span', { className: 'stoa-side-chev', 'data-open': asleepOpen ? '1' : '0', 'aria-hidden': true }, '›'),
        'Snoozed', h('small', null, String(snoozed.length))),
      asleepOpen ? snoozed.slice(0, 8).map(row => line(row,
        h(Btn, { kind: 'quiet', title: 'Bring it back now (snoozed to ' + shortDate(row.until) + ')', onClick: () => act(row.id, { verb: 'snooze', days: 0 }) }, 'Wake'))) : null) : null)
}
