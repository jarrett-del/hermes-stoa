// -- the funnel: how many reach each stage, and what share moves on ------------------------------
// Press a stage to pick out its column on the board (the others stay, dimmed); press it again to let go.
function Funnel({ state }) {
  const flow = state.flow, pb = state.playbook
  const filter = useValue($filter)
  if (!flow || !flow.total) return null
  const hideFees = noFees(state)
  const steps = flow.stages.map((stage, index) => ({
    id: stage.id, label: stage.label, reached: stage.reached, here: stage.here, lost: stage.lost,
    value: hideFees ? 0 : (stage.value || 0), index
  })).concat([{ id: '', label: flow.won_label, reached: flow.won, here: flow.won, won: true, value: hideFees ? 0 : (flow.won_value || 0), index: flow.stages.length }])
  const closed = flow.won + flow.lost
  const activeStage = filter.stage ? steps.find(step => step.id === filter.stage) : null
  const W = 1040, H = 162, mid = 80, tall = 72, minH = 12, col = W / steps.length
  const padX = 8, block = Math.min(78, col * 0.44)
  const barH = step => Math.max(minH, Math.round((tall * step.reached) / Math.max(1, flow.total)))
  const links = [], groups = []
  steps.forEach((step, index) => {
    const colX = index * col, x = colX + padX, h1 = barH(step), next = steps[index + 1]
    const on = Boolean(step.id) && filter.stage === step.id
    const dim = Boolean(filter.stage) && !on
    if (next) {
      const h2 = barH(next), x1 = x + block - 2, x2 = (index + 1) * col + padX + 2, mx = (x1 + x2) / 2
      const y1t = mid - h1 / 2, y1b = mid + h1 / 2, y2t = mid - h2 / 2, y2b = mid + h2 / 2
      const pathD = 'M' + x1.toFixed(1) + ',' + y1t.toFixed(1)
        + ' C' + mx.toFixed(1) + ',' + y1t.toFixed(1) + ' ' + mx.toFixed(1) + ',' + y2t.toFixed(1) + ' ' + x2.toFixed(1) + ',' + y2t.toFixed(1)
        + ' L' + x2.toFixed(1) + ',' + y2b.toFixed(1)
        + ' C' + mx.toFixed(1) + ',' + y2b.toFixed(1) + ' ' + mx.toFixed(1) + ',' + y1b.toFixed(1) + ' ' + x1.toFixed(1) + ',' + y1b.toFixed(1) + ' Z'
      const movePct = step.reached ? Math.round((100 * next.reached) / step.reached) + '%' : '–'
      links.push(h('path', { key: 'l' + index, className: 'stoa-fn-link', 'data-won': next.won ? '1' : '0', 'data-dim': dim ? '1' : '0', d: pathD }))
      links.push(h('rect', { key: 'q' + index, className: 'stoa-fn-pill', x: (mx - 19).toFixed(1), y: (mid - 10).toFixed(1), width: 38, height: 20, rx: 10 }))
      links.push(h('text', { key: 'p' + index, className: 'stoa-fn-pct', x: mx.toFixed(1), y: (mid + 3.5).toFixed(1), textAnchor: 'middle' }, movePct))
    }
    const pct = Math.round((100 * step.reached) / Math.max(1, flow.total))
    const valText = !hideFees && step.value ? money(step.value, pb.currency) : ''
    const sub1 = step.won
      ? [valText, step.reached + ' won'].filter(Boolean).join(' · ')
      : [valText, step.here + ' here'].filter(Boolean).join(' · ')
    const sub2 = step.lost ? (step.lost + ' lost · ' + pct + '%') : (pct + '% of total')
    const shortName = step.label.length > Math.max(8, Math.floor((col - 36) / 6.8))
      ? step.label.slice(0, Math.max(7, Math.floor((col - 40) / 6.8))) + '…' : step.label
    const toggle = step.id ? () => setFilter({ stage: on ? '' : step.id }) : undefined
    groups.push(h('g', { key: step.id || 'won', className: 'stoa-fn-step', 'data-tone': String(Math.min(5, index)),
      'data-on': on ? '1' : '0', 'data-dim': dim ? '1' : '0', 'data-press': step.id ? '1' : '0',
      tabIndex: step.id ? 0 : undefined, role: step.id ? 'button' : undefined, 'aria-pressed': step.id ? on : undefined,
      'aria-label': step.label + ': ' + step.reached + ' reached, ' + step.here + ' here now' + (valText ? ', ' + valText : ''),
      onClick: toggle,
      onKeyDown: toggle ? event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggle() } } : undefined },
    h('title', null, step.id
      ? plural(step.reached, pb.terms.deal + ' has', pb.terms.deals + ' have') + ' reached ' + step.label + '. ' + step.here + ' here now.' + (step.lost ? ' ' + step.lost + ' lost here.' : '') + ' ' + (on ? 'Press to show all stages.' : 'Press to pick out its column on the board.')
      : step.label + ': ' + step.reached + (valText ? ' · ' + valText : '')),
    h('rect', { className: 'stoa-fn-hit', x: (colX + 1).toFixed(1), y: 1, width: Math.max(20, col - 8).toFixed(1), height: H - 2, rx: 10 }),
    h('circle', { className: 'stoa-fn-dot', 'data-won': step.won ? '1' : '0', cx: (x + 3.5).toFixed(1), cy: 17.5, r: 3.2,
      style: step.won ? undefined : { opacity: 0.36 + Math.min(0.64, index * 0.15) } }),
    h('text', { className: 'stoa-fn-label', x: (x + 11).toFixed(1), y: 21 }, shortName,
      h('tspan', { className: 'stoa-fn-num', dx: 6 }, String(step.reached))),
    h('rect', { className: step.won ? 'stoa-fn-won' : 'stoa-fn-block', x: x.toFixed(1), y: (mid - h1 / 2).toFixed(1), width: block.toFixed(1), height: h1, rx: 6,
      style: { animationDelay: index * 45 + 'ms' } }),
    h('text', { className: 'stoa-fn-sub', x: x.toFixed(1), y: 136 }, sub1),
    h('text', { className: 'stoa-fn-sub2', x: x.toFixed(1), y: 151 }, sub2)))
  })
  return h('div', { className: 'stoa-funnel' },
    h('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Stage conversion funnel: how many records reach each stage and what share moves on' }, links, groups),
    h('div', { className: 'stoa-funnel-foot' },
      h('div', { className: 'stoa-fn-flow' },
        h('span', null, h('b', null, closed ? Math.round((100 * flow.won) / closed) + '%' : '–'), ' win rate' + (closed ? ' (' + flow.won + ' of ' + closed + ' closed)' : '')),
        h('span', { 'aria-hidden': true }, '·'),
        h('span', null, h('b', null, Math.round((100 * flow.won) / flow.total) + '%'), ' of entered ' + flow.won_label.toLowerCase()),
        h('span', { 'aria-hidden': true }, '·'),
        h('span', null, 'Click any stage to isolate its column')),
      activeStage ? h('button', { type: 'button', className: 'stoa-fn-chip', onClick: () => setFilter({ stage: '' }) },
        h('span', null, 'Stage: ' + activeStage.label), h('span', { 'aria-hidden': true }, '×')) : null))
}

/** Live Pipeline Ribbon on Board: proportional to what is currently in each stage (live-filtered), with
    Value / Deals / Weighted toggle, clickable Due/Quiet pills, hover detail popover, and an optional
    collapsible inline Conversion flow drawer. */
function PipelineRibbon({ state, openVelocity }) {
  const pb = state.playbook
  const flow = state.flow
  const filter = useValue($filter)
  const modeRaw = useValue($ribbonMode)
  const convOpen = useValue($ribbonConv)
  const [hoverId, setHoverId] = useState('')
  const hideFees = noFees(state)
  const mode = hideFees ? 'count' : modeRaw
  const allOpen = (state.deals || []).filter(deal => deal.status === 'open')
  const baseFilter = { ...filter, due: false, quiet: false }
  const scopeOpen = allOpen.filter(deal => matches(deal, baseFilter))
  const shownOpen = allOpen.filter(deal => matches(deal, filter))
  const wonDeals = (state.deals || []).filter(deal => deal.status === 'won' && matches(deal, baseFilter))
  const lostDeals = (state.deals || []).filter(deal => deal.status === 'lost' && matches(deal, baseFilter))
  const dueCount = scopeOpen.filter(deal => deal.due).length
  const quietCount = scopeOpen.filter(deal => deal.stale && !deal.due).length
  const staged = stageSums(shownOpen, state)
  const oddsMap = new Map(((state.cash && state.cash.forecast && state.cash.forecast.odds) || []).map(item => [item.stage, (item.odds || 0) / 100]))
  const flowStages = (flow && flow.stages) || []
  const flowMap = new Map(flowStages.map((s, idx) => [s.id, { ...s, idx }]))
  const known = new Set(pb.stages.map(s => s.id))
  const strays = shownOpen.filter(deal => !known.has(deal.stage))

  const rawStages = pb.stages.map((stage, index) => {
    const here = shownOpen.filter(deal => deal.stage === stage.id)
    const count = here.length
    const value = hideFees ? 0 : (staged.get(stage.id) || 0)
    const odds = oddsMap.has(stage.id) ? oddsMap.get(stage.id) : (index + 1) / (pb.stages.length + 1)
    const weighted = hideFees ? 0 : Math.round(value * odds)
    const dueHere = here.filter(deal => deal.due).length
    const quietHere = here.filter(deal => deal.stale && !deal.due).length
    const days = here.map(deal => (Date.now() - Date.parse(deal.stage_at || '')) / 864e5).filter(v => Number.isFinite(v) && v >= 0)
    const avgDays = days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : null
    const fs = flowMap.get(stage.id)
    const nextFs = fs ? (flowStages[fs.idx + 1] || (flow ? { label: flow.won_label, reached: flow.won, won: true } : null)) : null
    const convPct = fs && fs.reached && nextFs ? Math.round((100 * nextFs.reached) / fs.reached) : null
    const metric = mode === 'count' ? count : mode === 'weighted' ? weighted : value
    return {
      id: stage.id, label: stage.label, staleDays: stage.stale_days || 0, index,
      count, value, odds, weighted, dueHere, quietHere, avgDays,
      reached: fs ? fs.reached : 0, lostHere: fs ? (fs.lost || 0) : 0,
      convPct, nextLabel: nextFs ? nextFs.label : '', metric
    }
  })
  if (strays.length) {
    const val = hideFees ? 0 : [...new Set(strays.map(d => d.stage))].reduce((sum, id) => sum + (staged.get(id) || 0), 0)
    rawStages.push({
      id: '~other', label: 'Other', staleDays: 0, index: rawStages.length, other: true,
      count: strays.length, value: val, odds: 0.25, weighted: Math.round(val * 0.25),
      dueHere: strays.filter(d => d.due).length, quietHere: strays.filter(d => d.stale && !d.due).length,
      avgDays: null, reached: 0, lostHere: 0, convPct: null, nextLabel: '',
      metric: mode === 'count' ? strays.length : mode === 'weighted' ? Math.round(val * 0.25) : val
    })
  }

  const totalMetric = rawStages.reduce((sum, s) => sum + s.metric, 0)
  const totalInPlay = hideFees ? 0 : inPlay(shownOpen, state)
  const totalWeighted = hideFees ? 0 : rawStages.reduce((sum, s) => sum + s.weighted, 0)
  const totalWonVal = hideFees ? 0 : inPlay(wonDeals, state)
  const isFiltered = filtering(filter)
  const closedTotal = flow ? (flow.won + flow.lost) : (wonDeals.length + lostDeals.length)
  const winRate = flow && closedTotal ? Math.round((100 * flow.won) / closedTotal)
    : (closedTotal ? Math.round((100 * wonDeals.length) / closedTotal) : null)

  // Compute cumulative midpoint % for hover popover anchoring
  let cursor = 0
  const stages = rawStages.map(s => {
    const share = totalMetric > 0 ? (s.metric / totalMetric) : (1 / Math.max(1, rawStages.length))
    const midPct = (cursor + share / 2) * 100
    cursor += share
    return { ...s, sharePct: totalMetric > 0 ? Math.round((100 * s.metric) / totalMetric) : 0, midPct }
  })

  const activeStageId = filter.stage && known.has(filter.stage) ? filter.stage : ''
  const hovered = hoverId ? stages.find(s => s.id === hoverId) : null
  const primaryText = s => mode === 'count'
    ? String(s.count)
    : mode === 'weighted'
      ? (s.weighted ? money(s.weighted, pb.currency) : '—')
      : (s.value ? money(s.value, pb.currency) : (s.count ? '—' : '0'))
  const secondaryText = s => mode === 'count'
    ? (!hideFees && s.value ? money(s.value, pb.currency) : '')
    : mode === 'weighted'
      ? Math.round(s.odds * 100) + '%'
      : String(s.count)

  // Conversion drawer data (historical throughput across stages -> won)
  const convSteps = flow && flow.total
    ? flowStages.map((s, idx) => ({
      id: s.id, label: s.label, reached: s.reached, here: s.here, lost: s.lost || 0, idx
    })).concat([{ id: '', label: flow.won_label, reached: flow.won, here: flow.won, lost: 0, won: true, idx: flowStages.length }])
    : []
  const convTransitions = convSteps.slice(0, -1).map((step, i) => {
    const next = convSteps[i + 1]
    return step.reached ? Math.round((100 * next.reached) / step.reached) : null
  })
  const validRates = convTransitions.filter(v => v !== null)
  const minConvRate = validRates.length > 1 ? Math.min(...validRates) : null

  const toggleStage = s => {
    if (s.other || !s.id) return
    setFilter({ stage: activeStageId === s.id ? '' : s.id })
  }

  return h('section', { className: 'stoa-ribbon', 'aria-label': 'Live pipeline summary' },
    h('div', { className: 'stoa-rb-head' },
      h('div', { className: 'stoa-rb-stats' },
        h('span', { className: 'stoa-rb-stat' },
          h('b', null, String(shownOpen.length)),
          isFiltered && shownOpen.length !== allOpen.length ? ' of ' + allOpen.length + ' open' : ' open'),
        !hideFees ? h('span', { className: 'stoa-rb-stat' },
          h('b', null, totalInPlay ? money(totalInPlay, pb.currency) : money(0, pb.currency)), ' in play') : null,
        !hideFees && totalWeighted > 0 ? h('span', { className: 'stoa-rb-stat stoa-rb-muted',
          title: 'Probability-weighted value using each stage’s forecast odds' },
          h('b', null, money(totalWeighted, pb.currency)), ' weighted') : null,
        h('span', { className: 'stoa-rb-sep', 'aria-hidden': true }, '·'),
        dueCount > 0 || filter.due ? h('button', { type: 'button', className: 'stoa-rb-pill', 'data-tone': 'warn',
          'data-on': filter.due ? '1' : '0', 'aria-pressed': Boolean(filter.due),
          title: filter.due ? 'Showing due only — click to clear' : 'Filter board to due next steps',
          onClick: () => setFilter({ due: !filter.due }) },
          h('i', { className: 'stoa-rb-pdot', 'aria-hidden': true }),
          h('b', null, String(dueCount)), ' due') : null,
        quietCount > 0 || filter.quiet ? h('button', { type: 'button', className: 'stoa-rb-pill', 'data-tone': 'bad',
          'data-on': filter.quiet ? '1' : '0', 'aria-pressed': Boolean(filter.quiet),
          title: filter.quiet ? 'Showing quiet only — click to clear' : 'Filter board to quiet deals',
          onClick: () => setFilter({ quiet: !filter.quiet }) },
          h('i', { className: 'stoa-rb-pdot', 'aria-hidden': true }),
          h('b', null, String(quietCount)), ' quiet') : null,
        wonDeals.length > 0 ? h('span', { className: 'stoa-rb-stat stoa-rb-won',
          title: wonDeals.length + ' ' + pb.won.label.toLowerCase() + (lostDeals.length ? ' · ' + lostDeals.length + ' lost' : '') + (winRate !== null ? ' (' + winRate + '% win rate)' : '') },
          h('b', null, !hideFees && totalWonVal ? money(totalWonVal, pb.currency) : String(wonDeals.length)),
          ' ' + pb.won.label.toLowerCase()) : null),
      h('div', { className: 'stoa-rb-ctrls' },
        !hideFees ? h('div', { className: 'stoa-rb-seg', role: 'group', 'aria-label': 'Size ribbon by' },
          [['value', 'Value'], ['count', 'Deals'], ['weighted', 'Weighted']].map(([id, label]) =>
            h('button', { type: 'button', key: id, className: 'stoa-rb-segbtn', 'data-on': mode === id ? '1' : '0',
              'aria-pressed': mode === id, onClick: () => $ribbonMode.set(id) }, label))) : null,
        convSteps.length > 1 ? h('button', { type: 'button', className: 'stoa-rb-convbtn', 'data-on': convOpen ? '1' : '0',
          'aria-expanded': convOpen, title: convOpen ? 'Hide stage-to-stage conversion flow' : 'Show stage-to-stage conversion flow',
          onClick: () => $ribbonConv.set(!convOpen) },
          h('span', null, 'Conversion'),
          winRate !== null ? h('small', null, winRate + '%') : null,
          h('span', { className: 'stoa-rb-caret', 'aria-hidden': true }, convOpen ? '▴' : '▾')) : null)),

    h('div', { className: 'stoa-rb-barwrap' },
      totalMetric > 0
        ? h('div', { className: 'stoa-rb-track', role: 'group', 'aria-label': 'Live distribution across stages' },
          stages.map(s => {
            const on = Boolean(activeStageId && activeStageId === s.id)
            const isHover = hoverId === s.id
            const dim = Boolean(activeStageId && activeStageId !== s.id) || Boolean(!activeStageId && hoverId && hoverId !== s.id)
            const empty = s.metric <= 0
            return h('button', {
              key: s.id, type: 'button', className: 'stoa-rb-segbar',
              style: empty ? undefined : { flexGrow: s.metric },
              'data-tone': String(Math.min(4, s.index)),
              'data-empty': empty ? '1' : '0',
              'data-zero': empty && s.count > 0 ? '1' : '0',
              'data-on': on ? '1' : '0',
              'data-hover': isHover ? '1' : '0',
              'data-dim': dim ? '1' : '0',
              'aria-pressed': s.other ? undefined : on,
              'aria-label': s.label + ': ' + s.count + ' ' + (s.count === 1 ? pb.terms.deal : pb.terms.deals) + (!hideFees && s.value ? ', ' + money(s.value, pb.currency) : '') + ' (' + s.sharePct + '%)',
              onClick: () => toggleStage(s),
              onMouseEnter: () => setHoverId(s.id),
              onMouseLeave: () => setHoverId(''),
              onFocus: () => setHoverId(s.id),
              onBlur: () => setHoverId('')
            })
          }))
        : h('div', { className: 'stoa-rb-empty' }, 'No matching ' + pb.terms.deals + ' in active stages'),

      hovered ? h('div', { className: 'stoa-rb-peek', role: 'status',
        style: hovered.midPct >= 72
          ? { right: 0, left: 'auto', transform: 'none' }
          : hovered.midPct <= 24
            ? { left: 0, transform: 'none' }
            : { left: hovered.midPct.toFixed(1) + '%', transform: 'translateX(-50%)' } },
        h('div', { className: 'stoa-rb-peek-top' },
          h('span', { className: 'stoa-rb-peek-name' },
            h('i', { className: 'stoa-rb-dot', 'data-tone': String(Math.min(4, hovered.index)), 'aria-hidden': true }),
            hovered.label),
          h('span', { className: 'stoa-rb-peek-share' },
            totalMetric > 0 ? hovered.sharePct + '% of ' + (mode === 'count' ? 'open ' + pb.terms.deals : mode === 'weighted' ? 'weighted' : 'in play') : 'Empty')),
        h('div', { className: 'stoa-rb-peek-grid' },
          h('span', null, h('b', null, String(hovered.count)), ' ' + (hovered.count === 1 ? pb.terms.deal : pb.terms.deals)),
          !hideFees ? h('span', null, h('b', null, money(hovered.value, pb.currency)), ' in play') : null,
          !hideFees ? h('span', null, h('b', null, money(hovered.weighted, pb.currency)), ' wtd (' + Math.round(hovered.odds * 100) + '%)') : null),
        h('div', { className: 'stoa-rb-peek-meta' },
          hovered.avgDays !== null ? h('span', null, 'Avg ' + hovered.avgDays + 'd here' + (hovered.staleDays ? ' · quiet after ' + hovered.staleDays + 'd' : '')) : (hovered.staleDays ? h('span', null, 'Quiet after ' + hovered.staleDays + 'd') : null),
          hovered.dueHere > 0 ? h('span', { className: 'stoa-rb-peek-warn' }, hovered.dueHere + ' due') : null,
          hovered.quietHere > 0 ? h('span', { className: 'stoa-rb-peek-bad' }, hovered.quietHere + ' quiet') : null),
        hovered.convPct !== null ? h('div', { className: 'stoa-rb-peek-conv' },
          h('b', null, hovered.convPct + '%'), ' historically move to ' + hovered.nextLabel,
          hovered.lostHere ? ' · ' + hovered.lostHere + ' lost here' : '') : null,
        !hovered.other ? h('div', { className: 'stoa-rb-peek-hint' },
          activeStageId === hovered.id ? 'Click to show all stages' : 'Click to isolate column') : null) : null),

    h('div', { className: 'stoa-rb-legend' },
      stages.map(s => {
        const on = Boolean(activeStageId && activeStageId === s.id)
        const isHover = hoverId === s.id
        const dim = Boolean(activeStageId && activeStageId !== s.id)
        return h('button', {
          key: s.id, type: 'button', className: 'stoa-rb-item',
          'data-on': on ? '1' : '0',
          'data-hover': isHover ? '1' : '0',
          'data-dim': dim ? '1' : '0',
          'data-empty': s.count === 0 ? '1' : '0',
          'aria-pressed': s.other ? undefined : on,
          onClick: () => toggleStage(s),
          onMouseEnter: () => setHoverId(s.id),
          onMouseLeave: () => setHoverId(''),
          onFocus: () => setHoverId(s.id),
          onBlur: () => setHoverId('')
        },
        h('i', { className: 'stoa-rb-dot', 'data-tone': String(Math.min(4, s.index)), 'aria-hidden': true }),
        h('span', { className: 'stoa-rb-iname' }, s.label),
        h('b', { className: 'stoa-rb-ival' }, primaryText(s)),
        secondaryText(s) ? h('small', { className: 'stoa-rb-isub' }, secondaryText(s)) : null,
        s.quietHere > 0 ? h('i', { className: 'stoa-rb-flag', 'data-tone': 'bad', title: s.quietHere + ' quiet here', 'aria-hidden': true }) : null)
      }),
      activeStageId ? h('button', { type: 'button', className: 'stoa-rb-clear', onClick: () => setFilter({ stage: '' }) }, 'All stages ×') : null),

    convOpen && convSteps.length > 1 ? h('div', { className: 'stoa-rb-conv' },
      h('div', { className: 'stoa-rb-flow', role: 'group', 'aria-label': 'Historical stage-to-stage conversion flow' },
        convSteps.map((step, i) => {
          const on = Boolean(step.id && activeStageId === step.id)
          const dim = Boolean(activeStageId && step.id && activeStageId !== step.id)
          const barW = Math.max(6, Math.round((100 * step.reached) / Math.max(1, flow.total)))
          const rate = i < convTransitions.length ? convTransitions[i] : null
          const isDrop = rate !== null && minConvRate !== null && rate === minConvRate && rate < 75
          return [
            h('button', {
              key: 'n-' + (step.id || 'won'), type: 'button', className: 'stoa-rb-fnode',
              disabled: !step.id,
              'data-won': step.won ? '1' : '0',
              'data-on': on ? '1' : '0',
              'data-dim': dim ? '1' : '0',
              onClick: step.id ? () => setFilter({ stage: on ? '' : step.id }) : undefined
            },
            h('span', { className: 'stoa-rb-fnhead' },
              h('span', { className: 'stoa-rb-fnlabel' }, step.label),
              h('b', null, String(step.reached))),
            h('span', { className: 'stoa-rb-fnbar', 'aria-hidden': true },
              h('i', { style: { width: barW + '%' }, 'data-won': step.won ? '1' : '0', 'data-tone': String(Math.min(4, i)) })),
            h('span', { className: 'stoa-rb-fnsub' },
              step.won ? (step.reached + ' won') : (step.here + ' here' + (step.lost ? ' · ' + step.lost + ' lost' : '')))),
            i < convSteps.length - 1 ? h('span', { key: 'a-' + i, className: 'stoa-rb-fstep', 'data-drop': isDrop ? '1' : '0',
              title: isDrop ? 'Biggest drop-off step (' + rate + '% advance to ' + convSteps[i + 1].label + ')' : (rate !== null ? rate + '% advance to ' + convSteps[i + 1].label : '') },
              h('span', { className: 'stoa-rb-fpct' }, rate !== null ? rate + '%' : '–'),
              h('span', { className: 'stoa-rb-farr', 'aria-hidden': true }, '→')) : null
          ]
        })),
      h('div', { className: 'stoa-rb-convfoot' },
        h('div', { className: 'stoa-fn-flow' },
          h('span', null, h('b', null, winRate !== null ? winRate + '%' : '–'), ' win rate' + (closedTotal ? ' (' + flow.won + ' of ' + closedTotal + ' closed)' : '')),
          h('span', { 'aria-hidden': true }, '·'),
          h('span', null, h('b', null, Math.round((100 * flow.won) / Math.max(1, flow.total)) + '%'), ' of entered ' + flow.won_label.toLowerCase()),
          minConvRate !== null && minConvRate < 75 ? [h('span', { key: 'd1', 'aria-hidden': true }, '·'), h('span', { key: 'd2' }, 'Steepest drop highlighted')] : null),
        openVelocity ? h('button', { type: 'button', className: 'stoa-rb-velbtn', onClick: openVelocity }, 'Open Velocity →') : null)) : null)
}
