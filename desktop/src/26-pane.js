// -- the pane beside the conversation ------------------------------------------------------------
function Row({ deal, sub, right, tone, open, onClick }) {
  return h('button', { type: 'button', className: 'stoa-row', 'data-open': open ? '1' : '0', onClick },
    h('i', { className: 'stoa-dot', 'data-tone': tone || '' }),
    h('span', { className: 'stoa-grow' },
      h('span', { className: 'stoa-name stoa-clip', style: { display: 'block' } }, deal.name),
      sub ? h('span', { className: 'stoa-sub stoa-clip', style: { display: 'block' } }, sub) : null),
    right ? h('span', { className: 'stoa-num', 'data-tone': tone || '' }, right) : null)
}

/** The pane while the desk page is open beside it: not the same lists twice, but what the page is not showing. */
function Beside({ state }) {
  const tab = useValue($tab)
  const day = state.today || {}
  const byId = new Map(state.deals.map(deal => [deal.id, deal]))
  const coming = tab === 'today' ? [] : (day.coming || []).filter(row => byId.has(row.id))
  const lately = tab === 'activity' ? [] : (state.activity || []).slice(0, 30)
  return h('div', { className: 'stoa stoa-pane' }, h(Style),
    h('div', { className: 'stoa-scroll' },
      h('div', { style: { padding: '0 8px' } },
        state.tour ? h('div', { className: 'stoa-tourline' }, 'Sample data · nothing here is real') : null,
        h('div', { className: 'stoa-eyebrow' }, 'Stoa · beside the desk'),
        h('p', { className: 'stoa-sub', style: { margin: '6px 0 0' } }, 'The desk is open, so this shows what the page is not showing. Press a name to open it there.'),
        h('div', { className: 'stoa-rule' })),
      coming.length ? h('div', { className: 'stoa-sec' },
        h('div', { className: 'stoa-sechead' }, h('span', { className: 'stoa-eyebrow' }, 'Coming up this week'), h('span', { className: 'stoa-num' }, String(coming.length))),
        coming.slice(0, 7).map(row => h(Row, { key: row.id, deal: byId.get(row.id), sub: byId.get(row.id).next_step || byId.get(row.id).stage_label,
          right: shortDate(row.due), onClick: () => $want.set(row.id) }))) : null,
      lately.length ? h('div', { className: 'stoa-sec' },
        h('div', { className: 'stoa-sechead' }, h('span', { className: 'stoa-eyebrow' }, 'Lately on the desk')),
        lately.map(entry => h('div', { key: entry.id, className: 'stoa-row', style: { cursor: 'default' } },
          h('i', { className: 'stoa-dot', 'data-tone': entry.kind === 'stage' && !entry.undone ? 'good' : '' }),
          h('span', { className: 'stoa-grow', style: entry.undone ? { opacity: 0.55 } : undefined },
            byId.has(entry.deal) ? h('button', { type: 'button', className: 'stoa-proplink stoa-name', title: 'Open the record on the desk', onClick: () => $want.set(entry.deal) }, entry.name)
              : h('span', { className: 'stoa-name' }, entry.name),
            h('span', { style: { display: 'block', overflowWrap: 'anywhere', textDecoration: entry.undone ? 'line-through' : undefined } }, entry.text),
            h('span', { className: 'stoa-sub', style: { display: 'block' } }, ago(entry.at) + ' · ' + (entry.undone ? 'taken back' : entry.kind) + (entry.by ? ' · ' + entry.by : '')))))) : null,
      !coming.length && !lately.length ? h('p', { className: 'stoa-sub', style: { padding: 8 } }, 'Nothing has happened on the desk yet.') : null))
}

function Pane() {
  const query = useDesk()
  const filter = useValue($filter)
  const beside = useValue($onPage)
  const [openId, setOpenId] = useState('')
  const [tourBusy, setTourBusy] = useState(false)
  const csvPicker = useRef(null)
  if (!query.data) return h(Unavailable, { error: query.error, loading: query.isLoading })
  if (beside) return h(Beside, { state: query.data })
  const state = query.data, pb = state.playbook, totals = state.totals
  const isEmpty = !state.deals.length
  const addDeal = () => {
    host.navigate('/stoa')
    $createModal.set({ kind: 'deal', at: Date.now() })
  }
  const startSample = () => {
    if (tourBusy) return
    setTourBusy(true)
    tour('start', '').finally(() => setTourBusy(false))
  }
  const onPickCsv = event => {
    const file = event.target.files && event.target.files[0]
    event.target.value = ''
    if (!file) return
    host.navigate('/stoa')
    takeFile(file)
  }
  const everyone = state.deals.filter(deal => deal.status === 'open')
  const open = everyone.filter(deal => matches(deal, filter))
  // due: open records, and wins still in delivery, whose next step counts until the work is through
  const due = state.deals.filter(deal => deal.due && (deal.status === 'open' || deal.in_delivery) && matches(deal, filter)).sort((a, b) => (a.next_due < b.next_due ? -1 : 1))
  const quiet = open.filter(deal => deal.stale && !deal.due)
  const toggle = id => setOpenId(openId === id ? '' : id)
  const listed = (deal, key, sub, right, tone) => [
    h(Row, { key, deal, sub, right, tone, open: openId === key, onClick: () => toggle(key) }),
    openId === key ? h('div', { key: key + ':detail', className: 'stoa-detail' }, h(Record, { id: deal.id, state })) : null]
  const calls = (state.markets[0] ? state.markets[0].first_calls : []).filter(call => call.status === 'new').slice(0, 3)
  return h('div', { className: 'stoa stoa-pane' }, h(Style),
    h('input', { ref: csvPicker, type: 'file', hidden: true, accept: '.csv,.tsv,text/csv', onChange: onPickCsv }),
    h('div', { className: 'stoa-scroll' },
      h('div', { style: { padding: '0 8px' } },
        state.tour ? h('div', { className: 'stoa-tourline' }, 'Sample data · nothing here is real') : null,
        h('div', { className: 'stoa-eyebrow' }, 'Stoa · ' + pb.title),
        h('div', { className: 'stoa-figure' }, h(DotFigure, { text: money(totals.open_value, pb.currency) || String(totals.open) }), h('small', null, totals.open_value ? 'in play' : pb.terms.deals + ' open')),
        h('div', { className: 'stoa-sub' }, [plural(totals.open, 'open', 'open'), totals.due ? totals.due + ' due' : '', totals.stale ? totals.stale + ' quiet' : '']
          .filter(Boolean).join(' · ')),
        h('div', { className: 'stoa-rule' }),
        state.deals.length ? h('div', { style: { marginTop: 10 } }, h(Filters, { state })) : null,
        filtering(filter) ? h('div', { className: 'stoa-sub', style: { marginTop: 6 } }, 'Showing ' + open.length + ' of ' + everyone.length) : null),
      (state.intakes || []).length ? h('div', { className: 'stoa-sec' },
        h('div', { className: 'stoa-sechead' }, h('span', { className: 'stoa-eyebrow' }, 'Waiting for your approval'), h('span', { className: 'stoa-num' }, state.intakes.length)),
        state.intakes.map(item => h('div', { key: item.id, style: { marginBottom: 8 } }, h(Review, { id: item.id })))) : null,
      isEmpty ? h('div', { style: { padding: '8px' } },
        h('p', { className: 'stoa-sub', style: { margin: 0 } },
          'Nothing on the desk yet. Tell Hermes about a ' + pb.terms.deal + ', send it a list, or ask it to map a market.'),
        h('div', { className: 'stoa-btns', style: { marginTop: 10 } },
          h(Btn, { onClick: addDeal }, '+ Add a ' + pb.terms.deal),
          !state.tour ? h(Btn, { disabled: tourBusy, onClick: startSample }, tourBusy ? 'Loading…' : 'Try sample data') : null)) : null,
      due.length || quiet.length ? h('div', { className: 'stoa-sec' },
        h('div', { className: 'stoa-sechead' }, h('span', { className: 'stoa-eyebrow' }, 'Needs you'), h('span', { className: 'stoa-num' }, due.length + quiet.length)),
        due.map(deal => listed(deal, 'due:' + deal.id, deal.next_step || deal.stage_label, dueLabel(deal), dueTone(deal))),
        quiet.map(deal => listed(deal, 'quiet:' + deal.id, deal.stage_label, 'quiet ' + ago(deal.last_touch || deal.updated_at).replace(' ago', '')))) : null,
      pb.stages.map(stage => {
        const here = open.filter(deal => deal.stage === stage.id)
        if (!here.length) return null
        const value = stageSums(open, state).get(stage.id) || 0
        return h('div', { className: 'stoa-sec', key: stage.id },
          h('div', { className: 'stoa-sechead' }, h('span', { className: 'stoa-eyebrow' }, stage.label),
            h('span', { className: 'stoa-num' }, here.length + (value ? ' · ' + money(value, pb.currency) : ''))),
          here.map(deal => listed(deal, stage.id + ':' + deal.id, [deal.company, deal.next_step].filter(Boolean).join(' · '), money(deal.value, pb.currency))))
      }),
      calls.length && !filtering(filter) ? h('div', { className: 'stoa-sec' },
        h('div', { className: 'stoa-sechead' }, h('span', { className: 'stoa-eyebrow' }, 'First calls'), h('span', { className: 'stoa-num' }, state.markets[0].name)),
        calls.map(call => h('div', { key: call.id, className: 'stoa-row', style: { cursor: 'default' } },
          h('span', { className: 'stoa-grow' },
            h('span', { className: 'stoa-name stoa-clip', style: { display: 'block' } }, call.company),
            h('span', { className: 'stoa-sub', style: { display: 'block' } }, call.why)),
          h(Btn, { onClick: () => track(call) }, 'Add')))) : null),
    h('div', { className: 'stoa-foot' },
      h(Btn, { onClick: () => host.navigate('/stoa') }, 'Open the desk'),
      isEmpty
        ? h(Btn, { kind: 'quiet', onClick: () => csvPicker.current && csvPicker.current.click() }, 'Import CSV')
        : h(Btn, { kind: 'quiet', onClick: () => toChat("What's on my plate today on the Stoa desk?") }, "What's on my plate?")))
}
