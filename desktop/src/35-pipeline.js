// -- the full page -------------------------------------------------------------------------------
// The board is worked by hand as well as by talking: drag a card to another column to move it.
const DRAG = 'text/stoa-deal'
const dragging = event => Boolean(event.dataTransfer) && [...event.dataTransfer.types].includes(DRAG)

/** How long records have sat in a column, beside how long the playbook allows before a nudge is due: said when the
 *  pointer rests on the column's name. It used to be a line of its own under every name. */
function paceSaid(column) {
  if (column.won || column.other || !column.stale_days) return ''
  const allows = 'A record here counts as quiet after ' + plural(column.stale_days, 'day', 'days') + ' with nothing logged (your playbook sets that).'
  const days = column.here.map(deal => (Date.now() - Date.parse(deal.stage_at || '')) / 864e5).filter(value => value >= 0)
  if (!days.length) return allows
  const average = Math.round(days.reduce((sum, value) => sum + value, 0) / days.length)
  return 'Records here have been in this stage ' + plural(average, 'day', 'days') + ' on average. ' + allows
}

function prefillBulkPrompt(nounPlural, rows) {
  if (!rows || !rows.length) return
  const names = rows.slice(0, 8).map(r => r.name + (r.id ? ' (' + r.id + ')' : r.company ? ' (' + r.company + ')' : '')).join(', ')
  const extra = rows.length > 8 ? ' and ' + (rows.length - 8) + ' more' : ''
  const line = 'For these ' + rows.length + ' ' + nounPlural + ' (' + names + extra + '): '
  $draft.set(line)
  setTimeout(() => {
    const el = document.querySelector('.stoa-composer textarea')       // the box itself: its frame cannot take the cursor
    if (el && typeof el.focus === 'function') {
      el.focus()
      if (typeof el.setSelectionRange === 'function') el.setSelectionRange(line.length, line.length)
    }
  }, 20)
}

/** What a change to several records left alone, in a sentence: `result.skipped` is `[{name, why}]`. */
const leftAsTheyWere = result => {
  const skipped = (result && result.skipped) || []
  return skipped.length ? '  ' + plural(skipped.length, 'was', 'were') + ' left as ' + (skipped.length === 1 ? 'it was' : 'they were') + ' (' + skipped[0].name + ': ' + skipped[0].why + (skipped.length > 1 ? ', and ' + (skipped.length - 1) + ' more' : '') + ').' : ''
}

async function batchSnoozeDeals(ids, days) {
  let count = 0, failed = 0, why = null
  for (const id of ids) {
    try {
      await rest('/deal/' + encodeURIComponent(id) + '/act', { method: 'POST', body: { verb: 'snooze', days } })
      count++
    } catch (error) { failed++; why = why || error }
  }
  refresh()
  // Say what happened to all of them. One that could not be changed is said, not passed over.
  const did = days > 0 ? count + ' snoozed for ' + plural(days, 'day', 'days') + '.' : count + ' woken up.'
  if (failed && !count) host.notifyError(why, days > 0 ? 'Stoa could not snooze ' + (failed === 1 ? 'that' : 'those') : 'Stoa could not wake ' + (failed === 1 ? 'that' : 'those'))
  else if (failed) host.notify({ kind: 'warning', message: did + '  ' + failed + ' could not be changed' + (why && why.message ? ' (' + why.message + ')' : '') + '.' })
  else if (count) host.notify({ kind: 'success', message: did })
  return count
}

/** One card on the board: who it is, what happens next, what it belongs to, and the one thing to know about how it
 *  stands. Whose it is and how long it has been in its stage are in the peek beside it, not on every card.
 *
 *  Nothing on a card comes or goes under the pointer but the two arrows, and they lie over the amount and take no
 *  room of their own. A card that changed its height when pointed at slid out from under the pointer, grew back, and
 *  was pointed at again: the board shook. */
function BoardCard({ deal, pb, column, open, picked, onTogglePick, onOpen, onDragEnd, onEnter, onLeave, prevStage, nextStage, hideFees }) {
  const live = !column.won || deal.in_delivery                     // its next step still counts
  const named = sameName(deal.name, deal.company) || sameName(deal.name, deal.group)      // the record is named for its company
  const search = pb.shape === 'roles' && deal.group && !sameName(deal.group, deal.company)       // a candidate: the search, and whose it is
  const who = named ? (deal.contact ? [deal.contact, deal.contact_title].filter(Boolean).join(' · ') : '')
    : search ? [deal.group, deal.client && !deal.group.toLowerCase().includes(String(deal.client).toLowerCase()) ? deal.client : ''].filter(Boolean).join(' · ')     // a search is often named with its client already
      : [deal.company, deal.group && !sameName(deal.group, deal.company) ? deal.group : ''].filter(Boolean).join(' · ')
  const late = live && deal.next_due && deal.next_due < today(), now = live && deal.next_due === today()
  const lateBy = late ? Math.max(1, Math.round((Date.parse(today()) - Date.parse(deal.next_due)) / 864e5)) : 0
  const quietFor = daysSince(deal.last_touch)
  // The one thing said about how it stands: the most pressing there is.
  const stands = late ? { tone: 'bad', text: 'overdue ' + lateBy + 'd', title: 'The next step was due ' + shortDate(deal.next_due) }
    : now ? { tone: 'warn', text: 'due today', title: 'The next step is due today' }
      : deal.pending ? { tone: 'good', text: 'draft waiting', title: 'Stoa has drafted something for this one, and it is waiting for you' }
        : deal.stale && !deal.due ? { tone: 'warn', text: 'quiet' + (quietFor ? ' ' + quietFor + 'd' : ''), title: 'Nothing logged for longer than this stage allows' }
          : column.won ? (deal.delivery_label ? { text: deal.delivery_label.toLowerCase() } : null)
            : column.other ? { text: deal.stage_label }
              : deal.next_due ? { text: shortDate(deal.next_due), title: 'The next step is due ' + shortDate(deal.next_due) } : null
  const showVal = !hideFees && deal.value
  const moves = !column.won && !column.other && (prevStage || nextStage)
  const move = (event, stage) => { event.stopPropagation(); onLeave(); act(deal.id, { verb: 'move', stage: stage.id }) }
  return h('article', { className: 'stoa-card', role: 'button', tabIndex: 0, 'data-open': open ? '1' : '0', 'data-picked': picked ? '1' : '0',
    'data-tone': (stands && stands.tone) || '', 'data-moves': moves ? '1' : '0', draggable: !column.won,
    'aria-label': deal.name + (showVal ? ', ' + money(deal.value, pb.currency) : '') + (stands && stands.tone ? ', ' + stands.text : ''),
    onDragStart: event => { onLeave(); event.dataTransfer.setData(DRAG, deal.id); event.dataTransfer.effectAllowed = 'move' }, onDragEnd,
    onMouseEnter: event => onEnter(deal.id, event.currentTarget), onMouseLeave: onLeave,
    onFocus: event => { if (event.target === event.currentTarget) onEnter(deal.id, event.currentTarget) }, onBlur: onLeave,
    onKeyDown: event => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); onOpen(Boolean(event.metaKey || event.ctrlKey)) } },
    onClick: event => {
      if (event && event.shiftKey && onTogglePick) { event.preventDefault(); onTogglePick(deal.id, true); return }
      onOpen(Boolean(event && (event.metaKey || event.ctrlKey)))
    } },
  h('div', { className: 'stoa-cardhead' },
    onTogglePick ? h('button', {
      type: 'button',
      className: 'stoa-cardcheck',
      'data-on': picked ? '1' : '0',
      title: (picked ? 'Deselect ' : 'Select ') + deal.name + ' (Shift+Click for range)',
      'aria-label': (picked ? 'Deselect ' : 'Select ') + deal.name,
      'aria-pressed': Boolean(picked),
      onClick: event => { event.stopPropagation(); onTogglePick(deal.id, Boolean(event.shiftKey)) }
    }, picked ? '✓' : '') : null,
    h('h5', null, deal.name),
    showVal ? h('span', { className: 'stoa-cardamt' }, money(deal.value, pb.currency)) : null,
    moves ? h('span', { className: 'stoa-cardmoves' },
      prevStage ? h('button', { type: 'button', className: 'stoa-cardmove', title: 'Move to ' + prevStage.label, 'aria-label': 'Move ' + deal.name + ' to ' + prevStage.label,
        onClick: event => move(event, prevStage) }, '‹') : null,
      nextStage ? h('button', { type: 'button', className: 'stoa-cardmove', title: 'Move to ' + nextStage.label, 'aria-label': 'Move ' + deal.name + ' to ' + nextStage.label,
        onClick: event => move(event, nextStage) }, '›') : null) : null),
  live ? h('div', { className: 'stoa-cardnext', 'data-none': deal.next_step ? '0' : '1' }, deal.next_step || 'Nothing planned') : null,
  who || stands || named ? h('div', { className: 'stoa-cardfoot' },
    h('span', { className: 'stoa-cardwho stoa-clip', 'data-none': who ? '0' : '1' }, who || (named ? 'No contact yet' : '')),
    stands ? h('span', { className: 'stoa-cardstat', 'data-tone': stands.tone || '', title: stands.title }, stands.text) : null) : null)
}

/** What is behind a card, shown beside it while the pointer rests there: its people, its notes, what happened last.
 *  It is only to read; pressing the card opens the record. */
function CardPeek({ deal, pb, at }) {
  const query = useQuery({ queryKey: ['stoa', 'deal', at.id], queryFn: () => rest('/deal/' + encodeURIComponent(at.id)), staleTime: 1500 })
  if (!deal) return null
  const full = query.data
  const people = full ? (full.people || []) : []
  // what happened, not the bookkeeping
  const log = full ? (full.activity || []).filter(entry => !entry.undone && !['created', 'updated', 'person', 'undo', 'restored'].includes(entry.kind)).slice(0, 3) : []
  const notes = String((full ? full.notes : deal.notes) || '').trim()
  const status = deal.status === 'won' ? pb.won.label + (deal.delivery_label ? ' · ' + deal.delivery_label : '') : deal.stage_label
  const here = daysSince(deal.stage_at)
  const works = deal.company && !sameName(deal.name, deal.company) ? deal.company : ''    // a candidate's own company, which their card leaves to the search
  const line = [works, status, deal.status === 'open' && here !== null ? (here === 0 ? 'since today' : here + 'd in this stage') : '', deal.value ? money(deal.value, pb.currency) : '', deal.owner].filter(Boolean).join('  ·  ')
  const bits = [deal.source ? 'From ' + deal.source : '', deal.created_at ? 'added ' + ago(deal.created_at) : '', deal.last_touch ? 'last touched ' + ago(deal.last_touch) : ''].filter(Boolean).join(' · ')
  return h('div', { className: 'stoa-peek', role: 'tooltip', style: { left: at.left, width: at.wide, top: at.top, bottom: at.bottom } },
    h('div', { className: 'stoa-peekhead' }, h('b', null, deal.name), h('span', { className: 'stoa-sub' }, line)),
    deal.next_step && (deal.status === 'open' || deal.in_delivery) ? h('div', { className: 'stoa-peeksec' }, h('small', { className: 'stoa-eyebrow' }, 'Next step'),
      h('div', null, deal.next_step, deal.next_due ? h('span', { className: 'stoa-sub' }, '  ' + dueLabel(deal)) : null)) : null,
    h('div', { className: 'stoa-peeksec' }, h('small', { className: 'stoa-eyebrow' }, 'People'),
      !full ? h('div', { className: 'stoa-sub' }, deal.contact || '…')
        : people.length ? people.slice(0, 3).map(person => h('div', { key: person.id, className: 'stoa-clip' }, h('span', { className: 'stoa-name' }, person.name),
          h('span', { className: 'stoa-sub' }, '  ' + [person.title || person.role, person.email].filter(Boolean).join(' · '))))
            .concat(people.length > 3 ? [h('div', { key: 'more', className: 'stoa-sub' }, 'and ' + (people.length - 3) + ' more')] : [])
          : h('div', { className: 'stoa-sub' }, deal.email ? deal.email : 'Nobody on it yet.')),
    notes ? h('div', { className: 'stoa-peeksec' }, h('small', { className: 'stoa-eyebrow' }, 'Notes'), h('div', { className: 'stoa-peektext' }, notes.length > 260 ? notes.slice(0, 260).trimEnd() + '…' : notes)) : null,
    h('div', { className: 'stoa-peeksec' }, h('small', { className: 'stoa-eyebrow' }, 'Lately'),
      !full ? h('div', { className: 'stoa-sub' }, '…')
        : log.length ? log.map((entry, index) => h('div', { key: index, className: 'stoa-peeklog' },
          h('span', { className: 'stoa-peekkind' }, LOG_KINDS[entry.kind] || cap(entry.kind)),
          h('span', { className: 'stoa-peektext' }, entry.text.length > 150 ? entry.text.slice(0, 150).trimEnd() + '…' : entry.text),
          h('span', { className: 'stoa-sub' }, ago(entry.at))))
          : h('div', { className: 'stoa-sub' }, 'Nothing logged yet.')),
    bits ? h('div', { className: 'stoa-peekfoot stoa-sub' }, bits) : null)
}

const BULK_MAX_EDIT = 200
const BULK_MAX_MOTION = 50

/** Unified floating bulk action bar shared by the Directory Table (`Database`) and Pipeline Board (`Board`). */
function BulkActionBar({ thing = 'deals', picked, pb, noun, suggestions = {}, totalVal = 0, emails = [], onDone, clear, exportRows, copyEmails, className = '' }) {
  const [doing, setDoing] = useState(null)      // { kind, value, due, domain, note } while a change or delete confirmation is open
  const [busy, setBusy] = useState(false)
  const motionsQuery = useQuery({ queryKey: ['stoa', 'gtm', 'motions', 'list'], queryFn: () => rest('/motions'), staleTime: 5000, enabled: thing === 'deals' || thing === 'people' })
  const liveMotions = ((motionsQuery.data && motionsQuery.data.motions) || []).filter(m => ['idea', 'planned', 'running'].includes(m.status))
  const n = picked.length
  const labelNoun = noun || (thing === 'people' ? ['person', 'people'] : thing === 'accounts' ? ['account', 'accounts'] : [pb.terms.deal, pb.terms.deals])
  const many = count => plural(count, labelNoun[0], labelNoun[1])
  const targets = thing === 'accounts' ? picked.flatMap(row => row.targets || []) : []
  const itemIds = () => picked.map(row => (thing === 'deals' ? row.id : row.key || row.id)).filter(Boolean)
  const motionDealIds = () => {
    if (thing === 'deals') return [...new Set(picked.map(row => row.id).filter(Boolean))]
    if (thing === 'people') {
      const seen = new Set(), out = []
      for (const row of picked) {
        for (const rec of (row.records || [])) {
          if (rec && rec.id && !seen.has(rec.id)) { seen.add(rec.id); out.push(rec.id) }
        }
        const ed = row.edit || {}
        for (const id of [ed.record, ed.deal]) {
          if (id && !seen.has(id)) { seen.add(id); out.push(id) }
        }
      }
      return out
    }
    return []
  }

  const apply = (body, done) => {
    const ids = itemIds().slice(0, BULK_MAX_EDIT)
    setBusy(true)
    rest('/database/change', { method: 'POST', body: { object: thing, ids, ...body } }).then(result => {
      setBusy(false)
      if (!result.ok) { host.notify({ kind: 'info', message: result.error }); return }
      refresh()
      setDoing(null)
      const capNote = picked.length > BULK_MAX_EDIT ? '  Only the first ' + BULK_MAX_EDIT + ' were changed.' : ''
      host.notify({
        kind: (result.skipped || []).length || capNote ? 'warning' : 'success',
        message: done(result.changed) + leftAsTheyWere(result) + capNote
      })
      if (onDone) onDone()
    }).catch(error => { setBusy(false); host.notifyError(error, 'Stoa could not make that change') })
  }

  const restoreBatch = (archivedIds, restoreObject) => {
    if (!archivedIds || !archivedIds.length) return Promise.resolve()
    return rest('/database/restore', { method: 'POST', body: { object: restoreObject, ids: archivedIds } }).then(result => {
      refresh()
      queryClient.invalidateQueries({ queryKey: ['stoa', 'removed'] })
      if (!result.ok) { host.notify({ kind: 'info', message: result.error || 'Nothing was restored.' }); return }
      const backNoun = restoreObject === 'people' ? ['person', 'people'] : [pb.terms.deal, pb.terms.deals]
      host.notify({
        kind: (result.skipped || []).length ? 'warning' : 'success',
        message: plural(result.changed, backNoun[0], backNoun[1]) + ' restored.' + leftAsTheyWere(result)
      })
    }).catch(error => host.notifyError(error, 'Stoa could not restore those'))
  }

  const confirmDelete = () => {
    const ids = itemIds().slice(0, BULK_MAX_EDIT)
    setBusy(true)
    rest('/database/remove', { method: 'POST', body: { object: thing, ids } }).then(result => {
      setBusy(false)
      if (!result.ok) { host.notify({ kind: 'info', message: result.error || 'Nothing was archived.' }); return }
      refresh()
      queryClient.invalidateQueries({ queryKey: ['stoa', 'removed'] })
      setDoing(null)
      if (clear) clear()
      if (onDone) onDone()
      const archivedIds = result.ids || []
      const restoreObject = result.object || (thing === 'accounts' ? 'deals' : thing)
      const archivedLabel = thing === 'accounts'
        ? plural(result.changed, pb.terms.deal, pb.terms.deals) + ' archived across ' + plural(result.accounts || 1, 'account', 'accounts')
        : plural(result.changed, labelNoun[0], labelNoun[1]) + ' archived'
      const capNote = picked.length > BULK_MAX_EDIT ? '  Only the first ' + BULK_MAX_EDIT + ' were archived.' : ''
      const undoRun = () => restoreBatch(archivedIds, restoreObject)
      host.notify({
        kind: (result.skipped || []).length || capNote ? 'warning' : 'success',
        message: archivedLabel + '.' + leftAsTheyWere(result) + capNote,
        action: archivedIds.length ? { label: 'Undo', run: undoRun } : undefined
      })
      if (archivedIds.length && !SDK.STANDALONE) {
        offerUndo({ name: archivedLabel, text: 'Click Undo to restore.', run: undoRun })
      }
    }).catch(error => { setBusy(false); host.notifyError(error, 'Stoa could not archive those') })
  }

  const enrollMotion = motion => {
    const allDeals = motionDealIds()
    if (!allDeals.length) {
      host.notify({ kind: 'info', message: 'None of the selected ' + labelNoun[1] + ' are linked to a ' + pb.terms.deal + ' to enroll.' })
      return
    }
    const batch = allDeals.slice(0, BULK_MAX_MOTION)
    const overflow = Math.max(0, allDeals.length - batch.length)
    setBusy(true)
    rest('/motions/' + encodeURIComponent(motion.id) + '/members', {
      method: 'POST',
      body: { deals: batch, pipeline: $pipe.get() || '' }
    }).then(fresh => {
      setBusy(false)
      queryClient.invalidateQueries({ queryKey: ['stoa', 'gtm', 'motions'] })
      refresh()
      const added = (fresh.added || []).length
      const already = (fresh.already || []).length
      const unknown = (fresh.unknown || []).length
      const parts = []
      if (added) parts.push(added + ' added')
      if (already) parts.push(already + ' already enrolled')
      if (unknown) parts.push(unknown + ' skipped (' + fresh.unknown.slice(0, 3).join(', ') + (unknown > 3 ? ', +' + (unknown - 3) + ' more' : '') + ')')
      if (overflow) parts.push(overflow + ' skipped (up to ' + BULK_MAX_MOTION + ' per call)')
      host.notify({
        kind: (unknown || overflow) ? 'warning' : added ? 'success' : 'info',
        title: motion.name,
        message: parts.length ? parts.join(' · ') + '.' : 'No changes made.'
      })
      if (onDone) onDone()
    }).catch(error => { setBusy(false); host.notifyError(error, 'Stoa could not enroll those in ' + motion.name) })
  }

  const go = () => {
    if (!doing) return
    if (doing.kind === 'delete') { confirmDelete(); return }
    const value = String(doing.value || '').trim()
    if (doing.kind === 'owner') apply({ set: { owner: value } }, count => (value ? value + ' now owns ' + many(count) + '.' : 'Owner cleared on ' + many(count) + '.'))
    else if (doing.kind === 'source') apply({ set: { source: value } }, count => 'Source set on ' + many(count) + '.')
    else if (doing.kind === 'next') apply({ set: { next_step: value, next_due: doing.due || '' } }, count => 'Next step set on ' + many(count) + '.')
    else if (doing.kind === 'close') apply({ set: { close_on: value } }, count => 'Expected close set on ' + many(count) + '.')
    else if (doing.kind === 'stage') apply({ stage: value }, count => many(count) + ' moved to ' + ((pb.stages.find(stage => stage.id === value) || {}).label || value) + '.')
    else if (doing.kind === 'lost') apply({ lost: value }, count => many(count) + ' closed as ' + pb.lost.label.toLowerCase() + '.')
    else if (doing.kind === 'role') apply({ set: { role: value } }, count => (value ? 'Role set to ' + value + ' on ' + many(count) + '.' : 'Role cleared on ' + many(count) + '.'))
    else if (doing.kind === 'title') apply({ set: { title: value } }, count => (value ? 'Title set to ' + value + ' on ' + many(count) + '.' : 'Title cleared on ' + many(count) + '.'))
    else if (doing.kind === 'account_meta') {
      const domain = String(doing.domain || '').trim()
      const note = String(doing.note || '').trim()
      const patch = {}
      if (domain) patch.domain = domain
      if (note) patch.note = note
      apply({ set: patch }, count => 'Updated ' + Object.keys(patch).join(' and ') + ' on ' + many(count) + '.')
    }
  }

  const track = () => {
    setBusy(true)
    rest('/targets', { method: 'POST', body: { verb: 'track', ids: targets.slice(0, 50) } }).then(result => {
      setBusy(false); refresh(); if (onDone) onDone()
      const added = (result.added || []).length
      host.notify({ kind: added ? 'success' : 'info', message: added ? plural(added, 'company is', 'companies are') + ' now in the pipeline, each with what the map knows.' : 'Nothing was added: ' + ((result.skipped || [])[0] || 'they are already in the pipeline.') })
    }).catch(error => { setBusy(false); host.notifyError(error, 'Stoa could not add those') })
  }

  const ready = doing && (
    doing.kind === 'delete'
    || doing.kind === 'owner'
    || doing.kind === 'role'
    || doing.kind === 'title'
    || (doing.kind === 'next' ? Boolean(String(doing.value || '').trim() || doing.due)
      : doing.kind === 'account_meta' ? Boolean(String(doing.domain || '').trim() || String(doing.note || '').trim())
        : Boolean(String(doing.value || '').trim()))
  )
  const set = patch => setDoing({ ...doing, ...patch })
  const onKey = event => { if (event.key === 'Enter' && ready && !busy) go(); if (event.key === 'Escape') { event.stopPropagation(); setDoing(null) } }
  const start = (kind, label) => h(Btn, { key: kind, disabled: busy, onClick: () => setDoing({ kind, value: '', due: '', domain: '', note: '' }) }, label)
  const NAMES = { owner: 'Owner', source: 'Source', next: 'Next step', close: 'Expected close', stage: 'Stage', lost: pb.lost.label, role: 'Role', title: 'Title', account_meta: 'Domain & note', delete: 'Archive' }

  const form = !doing ? null
    : doing.kind === 'delete'
      ? h('span', { className: 'stoa-bulkconfirm' }, 'Move ' + many(Math.min(n, BULK_MAX_EDIT)) + ' to archive? You can undo right after.')
      : doing.kind === 'stage'
        ? h('select', { className: 'stoa-select', autoFocus: true, value: doing.value, 'aria-label': 'Move to stage', onChange: event => set({ value: event.target.value }) },
          [h('option', { key: '', value: '' }, 'Move to…')].concat(pb.stages.map(stage => h('option', { key: stage.id, value: stage.id }, stage.label))))
        : doing.kind === 'lost'
          ? h('select', { className: 'stoa-select', autoFocus: true, value: doing.value, 'aria-label': 'Why', onChange: event => set({ value: event.target.value }) },
            [h('option', { key: '', value: '' }, 'Why…')].concat((pb.lost.reasons || []).concat(['Other']).map(reason => h('option', { key: reason, value: reason }, reason))))
          : doing.kind === 'close'
            ? h('input', { className: 'stoa-field', type: 'date', autoFocus: true, value: doing.value, 'aria-label': 'Expected close', onChange: event => set({ value: event.target.value }), onKeyDown: onKey })
            : doing.kind === 'account_meta'
              ? [h('input', { key: 'dom', className: 'stoa-field', autoFocus: true, value: doing.domain || '', placeholder: 'Website domain (optional)', 'aria-label': 'Domain', style: { width: 180 }, onChange: event => set({ domain: event.target.value }), onKeyDown: onKey }),
                 h('input', { key: 'nt', className: 'stoa-field', value: doing.note || '', placeholder: 'Account note (optional)', 'aria-label': 'Note', style: { width: 220 }, onChange: event => set({ note: event.target.value }), onKeyDown: onKey })]
              : [h('input', { key: 'v', className: 'stoa-field', autoFocus: true, value: doing.value, list: ['owner', 'source', 'role', 'title'].includes(doing.kind) ? 'stoa-dbbulklist' : undefined, onKeyDown: onKey,
                  placeholder: doing.kind === 'owner' ? 'Who owns them (blank to clear)'
                    : doing.kind === 'source' ? 'Where they came from'
                      : doing.kind === 'role' ? 'Role (e.g. Champion, Decision Maker)'
                        : doing.kind === 'title' ? 'Job title (e.g. VP Engineering)'
                          : 'The next step',
                  'aria-label': NAMES[doing.kind] || 'Value', onChange: event => set({ value: event.target.value }) }),
                 doing.kind === 'next' ? h('input', { key: 'd', className: 'stoa-field', type: 'date', value: doing.due || '', min: today(), 'aria-label': 'Due', style: { width: 140 }, onChange: event => set({ due: event.target.value }), onKeyDown: onKey }) : null,
                 ['owner', 'source', 'role', 'title'].includes(doing.kind)
                   ? h('datalist', { key: 'l', id: 'stoa-dbbulklist' }, (suggestions[doing.kind] || []).map(item => h('option', { key: item, value: item })))
                   : null]

  const motionPicker = (thing === 'deals' || thing === 'people')
    ? (liveMotions.length
      ? h(Menu, { key: 'motion', up: true, label: busy ? 'Enrolling…' : 'Add to Motion', title: 'Enroll up to ' + BULK_MAX_MOTION + ' ' + pb.terms.deals + ' into an active GTM Motion' },
        liveMotions.map(motion => h(MenuItem, {
          key: motion.id,
          title: motion.name,
          sub: [motion.status_label, (motion.impact && motion.impact.list && motion.impact.list.total) ? motion.impact.list.total + ' on list' : 'empty list'].join(' · '),
          onClick: () => enrollMotion(motion)
        })))
      : h(Btn, { key: 'motion', disabled: true, title: 'Create an active motion under GTM → Motions to enroll selected records' }, 'Add to Motion'))
    : null

  const objectControls = thing === 'deals'
    ? [
        start('stage', 'Move to stage'),
        start('owner', 'Set owner'),
        start('next', 'Set next step'),
        h('select', {
          key: 'snooze',
          className: 'stoa-select',
          value: '',
          disabled: busy,
          'aria-label': 'Snooze selected',
          onChange: async e => {
            const v = e.target.value
            if (!v) return
            setBusy(true)
            await batchSnoozeDeals(picked.map(r => r.id), Number(v))
            setBusy(false)
            if (onDone) onDone()
          }
        },
          h('option', { value: '' }, 'Snooze…'),
          h('option', { value: '1' }, 'Tomorrow (1d)'),
          h('option', { value: '3' }, 'In 3 days'),
          h('option', { value: '7' }, 'Next week (7d)'),
          h('option', { value: '0' }, 'Wake up')),
        start('source', 'Set source'),
        start('close', 'Set close'),
        start('lost', 'Close ' + pb.lost.label.replace(/^closed\s+/i, '').toLowerCase()),
        motionPicker
      ]
    : thing === 'people'
      ? [
          start('role', 'Set role'),
          start('title', 'Set title'),
          motionPicker
        ]
      : [
          start('account_meta', 'Set domain note'),
          h(Btn, {
            key: 'track',
            kind: targets.length ? 'go' : '',
            disabled: busy || !targets.length,
            title: targets.length
              ? 'Open a ' + pb.terms.deal + ' for each company on a map that is not yet in the pipeline'
              : 'All selected accounts are already in the pipeline',
            onClick: track
          }, busy ? 'Adding…' : targets.length ? 'Add to pipeline (' + targets.length + ')' : 'Add to pipeline')
        ]

  return h('div', { className: ('stoa-bulkbar ' + className).trim(), role: 'region', 'aria-label': 'Bulk actions for selected ' + labelNoun[1] },
    h('span', { className: 'stoa-bulkcount' }, many(n) + ' selected' + (totalVal ? ' · ' + money(totalVal, pb.currency) : '')),
    h('span', { className: 'stoa-bulksep', 'aria-hidden': true }),
    doing
      ? [
          doing.kind !== 'delete' ? h('span', { key: 'what', className: 'stoa-eyebrow' }, NAMES[doing.kind]) : null,
          h('span', { key: 'form', className: 'stoa-dbbulkform' }, form),
          h(Btn, { key: 'go', kind: doing.kind === 'lost' || doing.kind === 'delete' ? 'danger' : 'primary', disabled: busy || !ready, onClick: go },
            busy ? (doing.kind === 'delete' ? 'Archiving…' : 'Saving…') : (doing.kind === 'delete' ? 'Archive ' + Math.min(n, BULK_MAX_EDIT) : 'Apply to ' + Math.min(n, BULK_MAX_EDIT))),
          h(Btn, { key: 'no', kind: 'quiet', disabled: busy, onClick: () => setDoing(null) }, 'Cancel')
        ]
      : objectControls.concat([
          h(Btn, { key: 'delete', kind: 'danger', disabled: busy, title: 'Archive selected ' + labelNoun[1] + ' (can be undone)', onClick: () => setDoing({ kind: 'delete', value: '' }) }, 'Delete'),
          h(Btn, { key: 'ask', kind: 'go', disabled: busy, onClick: () => prefillBulkPrompt(labelNoun[1], picked) }, '✦  Ask Stoa'),
          h('span', { key: 'gap', className: 'stoa-grow' }),
          h('span', { key: 'sep2', className: 'stoa-bulksep', 'aria-hidden': true }),
          emails.length && copyEmails ? h(Btn, { key: 'copy', kind: 'quiet', onClick: copyEmails }, 'Copy ' + plural(emails.length, 'email', 'emails')) : null,
          exportRows ? h(Btn, { key: 'csv', kind: 'quiet', onClick: exportRows }, 'Export CSV') : null,
          h(Btn, { key: 'clear', kind: 'quiet', onClick: clear }, 'Clear')
        ]))
}

function BoardBulkBar({ deals, state, clear }) {
  const pb = state.playbook
  const totalVal = noFees(state) ? 0 : deals.reduce((sum, d) => sum + (Number(d.value) || 0), 0)
  const suggestions = {
    owner: [...new Set((state.deals || []).map(d => d.owner).filter(Boolean))].sort(),
    source: [...new Set((state.deals || []).map(d => d.source).filter(Boolean))].sort()
  }
  const exportCsv = () => {
    const esc = csvCell
    const header = ['Name', 'Company', 'Stage', 'Value', 'Owner', 'Next step', 'Due'].join(',')
    const lines = deals.map(d => [d.name, d.company || d.group || '', d.stage_label || '', d.value || '', d.owner || '', d.next_step || '', d.next_due || ''].map(esc).join(','))
    download('stoa-board-' + today() + '.csv', [header].concat(lines).join('\n'), 'text/csv')
  }
  return h(BulkActionBar, {
    thing: 'deals',
    picked: deals,
    pb,
    noun: [pb.terms.deal, pb.terms.deals],
    suggestions,
    totalVal,
    clear,
    exportRows: exportCsv
  })
}

function Board({ state, openId, setOpenId }) {
  const pb = state.playbook
  const filter = useValue($filter)
  const pickedRaw = useValue($boardPicked)
  const [over, setOver] = useState('')
  const board = useRef(null)
  const lastPick = useRef(null)
  // A stage picked out in the funnel: bring its column into view. Every column keeps its cards.
  useEffect(() => {
    const el = board.current
    const column = el && filter.stage ? el.querySelector('[data-spot="1"]') : null
    if (column) el.scrollTo({ left: Math.max(0, column.offsetLeft - el.offsetLeft - (el.clientWidth - column.clientWidth) / 2), behavior: 'smooth' })
  }, [filter.stage])
  const open = state.deals.filter(deal => deal.status === 'open' && matches(deal, filter))
  const won = state.deals.filter(deal => deal.status === 'won' && matches(deal, { ...filter, due: false, quiet: false }))
    .sort((a, b) => (a.stage_at < b.stage_at ? 1 : -1))
  const known = new Set(pb.stages.map(stage => stage.id))
  const strays = open.filter(deal => !known.has(deal.stage))
  const staged = stageSums(open, state)          // each search once, in the column of its furthest-along candidate
  const hideFees = noFees(state)
  // What has been won is a narrow strip at the end until it is opened: it is the past, and the board is about what is
  // in play. It says how many and how much in all; opened, it shows the latest eight.
  const wonOpen = Boolean(useValue($folds)['board:won'])
  const columns = pb.stages.map(stage => ({ ...stage, here: open.filter(deal => deal.stage === stage.id) }))
    .concat(strays.length ? [{ id: '~other', label: 'Other stages', other: true, here: strays }] : [])
    .concat([{ id: '~won', label: pb.won.label, won: true, here: wonOpen ? won.slice(0, 8) : [], count: won.length }])
    .map(column => ({ ...column, value: hideFees ? 0 : column.won ? inPlay(won, state) : column.other ? [...new Set(strays.map(deal => deal.stage))].reduce((sum, id) => sum + (staged.get(id) || 0), 0) : staged.get(column.id) || 0 }))
  const orderedIds = columns.flatMap(col => col.here.map(d => d.id))
  const orderedSet = new Set(orderedIds)
  const pickedIds = pickedRaw.filter(id => orderedSet.has(id))
  const pickedSet = new Set(pickedIds)
  const pickedDeals = pickedIds.map(id => state.deals.find(d => d.id === id)).filter(Boolean)
  const togglePick = (dealId, shiftKey) => {
    const next = new Set(pickedIds)
    const turningOn = !next.has(dealId)
    const fromIdx = shiftKey && lastPick.current ? orderedIds.indexOf(lastPick.current) : -1
    const toIdx = orderedIds.indexOf(dealId)
    const span = fromIdx >= 0 && toIdx >= 0 ? orderedIds.slice(Math.min(fromIdx, toIdx), Math.max(fromIdx, toIdx) + 1) : [dealId]
    for (const id of span) {
      if (turningOn) next.add(id)
      else next.delete(id)
    }
    lastPick.current = dealId
    $boardPicked.set([...next])
  }
  useEffect(() => {
    if (!pickedIds.length) return undefined
    const onEsc = event => {
      if (event.key !== 'Escape' || event.defaultPrevented || !deskShowing()) return
      if (openId || document.querySelector('[aria-modal="true"], dialog[open], .stoa-insp')) return
      const el = event.target
      if (el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName || ''))) return
      event.preventDefault()
      $boardPicked.set([])
    }
    window.addEventListener('keydown', onEsc)
    return () => window.removeEventListener('keydown', onEsc)
  }, [pickedIds.length, openId])
  const most = Math.max(1, ...columns.filter(column => !column.won).map(column => column.value))
  const drop = (event, column) => {
    const id = event.dataTransfer.getData(DRAG)
    setOver('')
    if (!id || column.other) return
    event.preventDefault()
    const deal = state.deals.find(item => item.id === id)
    const target = column.won ? pb.won.id : column.id
    if (deal && deal.stage !== target) act(id, { verb: 'move', stage: target })
  }
  const picked = filter.stage && known.has(filter.stage) ? filter.stage : ''       // a stage from another playbook picks out nothing
  // Resting on a card brings up what is behind it (its people, its notes, what happened last), beside the card.
  const wrap = useRef(null)
  const timer = useRef(0)
  const [peek, setPeek] = useState(null)
  const hide = () => { clearTimeout(timer.current); setPeek(null) }
  const show = (id, el) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      if (!wrap.current || !el.isConnected) return
      const box = wrap.current.getBoundingClientRect(), card = el.getBoundingClientRect(), wide = 330
      const right = card.right + 10 + wide <= Math.min(box.right, window.innerWidth) + 4
      const low = card.top > window.innerHeight * 0.52                  // low on the screen: grow upwards from the card's foot
      setPeek({ id, left: Math.max(0, right ? card.right - box.left + 10 : card.left - box.left - wide - 10), wide,
        top: low ? undefined : card.top - box.top, bottom: low ? box.bottom - card.bottom : undefined })
    }, 420)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  return h('div', { className: 'stoa-boardwrap', ref: wrap },
    h('div', { className: 'stoa-board', 'data-selecting': pickedDeals.length ? '1' : '0', ref: board, onScroll: hide }, columns.map((column, place) => {
      const stageIdx = pb.stages.findIndex(s => s.id === column.id)
      const prevStage = stageIdx > 0 ? pb.stages[stageIdx - 1] : null
      const nextStage = stageIdx >= 0 && stageIdx < pb.stages.length - 1 ? pb.stages[stageIdx + 1] : null
      const sum = (column.won ? column.count : column.here.length) + (!hideFees && column.value ? ' · ' + money(column.value, pb.currency) : '')
      const takes = {
        onDragOver: event => { if (dragging(event) && !column.other) { event.preventDefault(); if (over !== column.id) setOver(column.id) } },
        onDragLeave: event => { if (!event.currentTarget.contains(event.relatedTarget)) setOver('') },
        onDrop: event => drop(event, column) }
      if (column.won && !wonOpen) {
        return h('div', { key: column.id, className: 'stoa-col stoa-colrail', role: 'button', tabIndex: 0, 'aria-expanded': false, 'data-over': over === column.id ? '1' : '0',
          'aria-label': column.label + ', ' + sum + '. Show them', title: 'Show what has been ' + column.label.toLowerCase() + '. A card can be dropped here.',
          onClick: () => setFold('board:won', true),
          onKeyDown: event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setFold('board:won', true) } }, ...takes },
        h('i', { className: 'stoa-raildot' }), h('span', { className: 'stoa-railname' }, column.label), h('span', { className: 'stoa-num' }, sum))
      }
      return h('div', { key: column.id, className: 'stoa-col', 'data-over': over === column.id ? '1' : '0', 'data-dim': picked && column.id !== picked ? '1' : '0',
        'data-spot': picked && column.id === picked ? '1' : '0', ...takes },
      h('div', { className: 'stoa-colhead', title: paceSaid(column) || undefined }, h('span', { className: 'stoa-stagename stoa-clip' }, column.label),
        h('span', { className: 'stoa-num' }, sum),
        column.won ? h('button', { type: 'button', className: 'stoa-colfold', title: 'Fold ' + column.label + ' away', 'aria-label': 'Fold ' + column.label + ' away', 'aria-expanded': true,
          onClick: () => setFold('board:won', false) }, '›') : null),
      h('div', { className: 'stoa-weight', 'data-won': column.won ? '1' : '0' }, h('i', { style: { width: (column.won ? 100 : Math.round((100 * column.value) / most)) + '%', ...heatAt(place, columns.length) } })),
      column.here.length ? column.here.map(deal => h(BoardCard, { key: deal.id, deal, pb, column, open: openId === deal.id,
        picked: pickedSet.has(deal.id), onTogglePick: togglePick,
        prevStage, nextStage, hideFees,
        onOpen: full => { hide(); setOpenId(openId === deal.id && !full ? '' : deal.id, full) }, onDragEnd: () => setOver(''), onEnter: show, onLeave: hide }))
        : h('div', { className: 'stoa-empty' }, over === column.id ? 'Drop it here' : '—'))
    })),
    pickedDeals.length ? h(BoardBulkBar, { deals: pickedDeals, state, clear: () => $boardPicked.set([]) }) : null,
    peek ? h(CardPeek, { key: peek.id, deal: state.deals.find(item => item.id === peek.id), pb, at: peek }) : null)
}

/** Interactive SVG scatter plot: Days in Stage vs Deal Value (or stage progression when fees are hidden), plus Needs Attention. */
function VelocityView({ state, openRecord }) {
  const pb = state.playbook
  const filter = useValue($filter)
  const [stalledOnly, setStalledOnly] = useState(false)
  const [tip, setTip] = useState(null)
  const canvasRef = useRef(null)
  const hideFees = noFees(state)
  const stages = pb.stages || []
  const stageById = new Map(stages.map((s, idx) => [s.id, { ...s, index: idx }]))
  const oddsMap = new Map(((state.cash && state.cash.forecast && state.cash.forecast.odds) || []).map(item => [item.stage, (item.odds || 0) / 100]))
  const open = (state.deals || []).filter(deal => deal.status === 'open' && matches(deal, filter))
  const pointsRaw = open.map(deal => {
    const st = stageById.get(deal.stage) || { id: deal.stage, label: deal.stage_label || '', stale_days: 7, index: Number(deal.position) || 0 }
    const rawDays = daysSince(deal.stage_at)
    const days = Number.isFinite(rawDays) ? Math.max(0, rawDays) : 0
    const rawQuiet = daysSince(deal.last_touch || deal.updated_at)
    const quietDays = Number.isFinite(rawQuiet) ? Math.max(0, rawQuiet) : 0
    const target = Math.max(1, Number(st.stale_days) || 7)
    const isStalled = Boolean(deal.stale || quietDays >= target || days > target)
    const rawOdds = oddsMap.has(deal.stage) ? oddsMap.get(deal.stage) : (((Number(st.index) || 0) + 1) / (stages.length + 1))
    const odds = Number.isFinite(rawOdds) ? Math.max(0, Math.min(1, rawOdds)) : 0.25
    const rawVal = hideFees ? 0 : Number(deal.value)
    const val = Number.isFinite(rawVal) ? Math.max(0, rawVal) : 0
    return { deal, st, days, quietDays, target, isStalled, odds, val, weighted: Math.round(val * odds) }
  })
  const stalledDeals = pointsRaw.filter(pt => pt.isStalled).sort((a, b) => (b.val - a.val) || (b.days - a.days))
  // The line on the chart is the playbook's own number: after how many days with nothing logged a record counts as
  // quiet (the middle of its stages). Nobody set a target pace, so it is not called one.
  const staleList = stages.map(s => Number(s.stale_days) || 0).filter(v => v > 0).sort((a, b) => a - b)
  const targetPaceDays = staleList.length ? staleList[Math.floor(staleList.length / 2)] : 7
  const avgDays = pointsRaw.length ? Math.round(pointsRaw.reduce((sum, pt) => sum + pt.days, 0) / pointsRaw.length) : 0

  const svgW = 856, svgH = 324, padL = 72, padR = 26, padT = 34, padB = 40
  const plotW = svgW - padL - padR, plotH = svgH - padT - padB
  const maxDealDays = pointsRaw.reduce((mx, pt) => Math.max(mx, pt.days), 0)
  const maxX = Math.max(targetPaceDays + 6, Math.ceil((maxDealDays + 3) / 5) * 5)
  const maxAmt = pointsRaw.reduce((mx, pt) => Math.max(mx, pt.val), 0)
  const byValue = !hideFees && maxAmt > 0
  const yScale = byValue ? niceCashScale(maxAmt * 1.15, 400) : null
  const maxY = byValue ? yScale.max : Math.max(1, stages.length - 1)
  const xPos = days => padL + (Math.min(maxX, Math.max(0, Number(days) || 0)) / maxX) * plotW
  const yPos = pt => (byValue
    ? padT + plotH - (Math.min(maxY, Math.max(0, pt.val)) / maxY) * plotH
    : padT + plotH - (Math.min(maxY, Math.max(0, Number(pt.st.index) || 0)) / maxY) * plotH)

  const niceIntStep = (span, maxTicks = 8) => {
    const raw = Math.max(1, span) / Math.max(2, maxTicks)
    const mag = Math.pow(10, Math.floor(Math.log10(raw)))
    const norm = raw / mag
    const nice = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10
    return Math.max(1, Math.round(nice * mag))
  }
  const paceX = xPos(targetPaceDays)
  const stalledZoneW = Math.max(0, (svgW - padR) - paceX)
  const paceFlip = paceX < padL + 120
  const xTickStep = niceIntStep(maxX, 8)
  const xTicks = []
  for (let xd = 0; xd <= maxX; xd += xTickStep) xTicks.push(xd)

  const yTicks = byValue
    ? Array.from({ length: yScale.ticks + 1 }, (_, i) => { const v = i * yScale.step; return { y: padT + plotH - (v / maxY) * plotH, label: moneyOrZero(v, pb.currency) } })
    : stages.map((s, i) => ({ y: padT + plotH - (i / Math.max(1, stages.length - 1)) * plotH, label: s.label.slice(0, 12) }))

  const placedPoints = []
  const orderedRaw = pointsRaw.slice().sort((a, b) => (Number(b.isStalled) - Number(a.isStalled)) || (b.val - a.val) || (b.days - a.days) || String(a.deal.id).localeCompare(String(b.deal.id)))
  for (const pt of orderedRaw) {
    const baseCx = xPos(pt.days), baseCy = yPos(pt)
    const r = Math.round(7.5 + (pt.odds || 0.25) * 6)
    let cx = baseCx, cy = baseCy
    const hitsPeer = (x, y) => placedPoints.some(op => Math.hypot(x - op.cx, y - op.cy) < (r + op.r) * 0.72)
    if (hitsPeer(cx, cy)) {
      const clampX = x => Math.max(padL + r + 3, Math.min(svgW - padR - r - 3, x))
      const clampY = y => Math.max(padT + r + 3, Math.min(padT + plotH - r - 3, y))
      let placed = false
      for (const dist of [10, 17, 24]) {
        for (let a = 0; a < 8; a++) {
          const ang = (a * Math.PI) / 4
          const tx = clampX(baseCx + Math.cos(ang) * dist), ty = clampY(baseCy + Math.sin(ang) * dist)
          if (!hitsPeer(tx, ty)) { cx = tx; cy = ty; placed = true; break }
        }
        if (placed) break
      }
    }
    placedPoints.push({ ...pt, cx, cy, r })
  }
  const boxesOverlap = (a, b, px, py) => !(a.x2 + px <= b.x1 || b.x2 + px <= a.x1 || a.y2 + py <= b.y1 || b.y2 + py <= a.y1)
  const placedBoxes = [
    { x1: svgW - padR - 104, y1: padT, x2: svgW - padR, y2: padT + 22 },
    paceFlip
      ? { x1: paceX, y1: padT - 20, x2: paceX + 132, y2: padT + 6 }
      : { x1: paceX - 130, y1: padT - 20, x2: paceX + 6, y2: padT + 6 }
  ]
  const bubbles = placedPoints.map(pt => {
    const isDimmed = Boolean((filter.stage && pt.deal.stage !== filter.stage) || (stalledOnly && !pt.isStalled))
    const stroke = pt.isStalled ? 'var(--ui-orange, #FF9500)' : pt.odds >= 0.5 ? 'var(--stoa-accent)' : 'var(--ui-green-bright, #34C759)'
    const fill = pt.isStalled ? 'color-mix(in srgb, var(--ui-orange, #FF9500) 16%, var(--stoa-card-bg))'
      : pt.odds >= 0.5 ? 'color-mix(in srgb, var(--stoa-accent) 16%, var(--stoa-card-bg))'
        : 'color-mix(in srgb, var(--ui-green-bright, #34C759) 16%, var(--stoa-card-bg))'
    const dealName = String(pt.deal.name || 'Untitled')
    const shortLabel = dealName.length > 18 ? dealName.slice(0, 17) + '…' : dealName
    const subText = (byValue && pt.val ? money(pt.val, pb.currency) + ' · ' : '') + pt.days + 'd'
    const estW = Math.max(68, Math.max(shortLabel.length * 6.8, subText.length * 6.1) + 10), gap = pt.r + 8
    const midAnchor = pt.cx - estW / 2 < padL + 4 ? 'start' : pt.cx + estW / 2 > svgW - padR - 4 ? 'end' : 'middle'
    const midLx = midAnchor === 'start' ? Math.max(padL + 4, pt.cx - pt.r) : midAnchor === 'end' ? Math.min(svgW - padR - 4, pt.cx + pt.r) : pt.cx
    const midBoxX1 = midAnchor === 'start' ? midLx : midAnchor === 'end' ? midLx - estW : midLx - estW / 2
    const cands = [
      { anchor: 'start', lx: pt.cx + gap, ly: pt.cy - 2, sy: pt.cy + 10.5, box: { x1: pt.cx + gap, y1: pt.cy - 13, x2: pt.cx + gap + estW, y2: pt.cy + 14 } },
      { anchor: 'end', lx: pt.cx - gap, ly: pt.cy - 2, sy: pt.cy + 10.5, box: { x1: pt.cx - gap - estW, y1: pt.cy - 13, x2: pt.cx - gap, y2: pt.cy + 14 } },
      { anchor: midAnchor, lx: midLx, ly: pt.cy - pt.r - 15, sy: pt.cy - pt.r - 3, box: { x1: midBoxX1, y1: pt.cy - pt.r - 26, x2: midBoxX1 + estW, y2: pt.cy - pt.r } },
      { anchor: midAnchor, lx: midLx, ly: pt.cy + pt.r + 14, sy: pt.cy + pt.r + 26.5, box: { x1: midBoxX1, y1: pt.cy + pt.r + 3, x2: midBoxX1 + estW, y2: pt.cy + pt.r + 30 } },
      { anchor: 'start', lx: pt.cx + gap, ly: pt.cy - pt.r - 11, sy: pt.cy - pt.r + 1.5, box: { x1: pt.cx + gap, y1: pt.cy - pt.r - 22, x2: pt.cx + gap + estW, y2: pt.cy - pt.r + 5 } },
      { anchor: 'start', lx: pt.cx + gap, ly: pt.cy + pt.r + 12, sy: pt.cy + pt.r + 24.5, box: { x1: pt.cx + gap, y1: pt.cy + pt.r + 1, x2: pt.cx + gap + estW, y2: pt.cy + pt.r + 28 } },
      { anchor: 'end', lx: pt.cx - gap, ly: pt.cy - pt.r - 11, sy: pt.cy - pt.r + 1.5, box: { x1: pt.cx - gap - estW, y1: pt.cy - pt.r - 22, x2: pt.cx - gap, y2: pt.cy - pt.r + 5 } },
      { anchor: 'end', lx: pt.cx - gap, ly: pt.cy + pt.r + 12, sy: pt.cy + pt.r + 24.5, box: { x1: pt.cx - gap - estW, y1: pt.cy + pt.r + 1, x2: pt.cx - gap, y2: pt.cy + pt.r + 28 } },
      { anchor: 'start', lx: pt.cx + gap + 18, ly: pt.cy - 2, sy: pt.cy + 10.5, box: { x1: pt.cx + gap + 18, y1: pt.cy - 13, x2: pt.cx + gap + 18 + estW, y2: pt.cy + 14 }, leader: [pt.cx + pt.r + 2, pt.cy, pt.cx + gap + 14, pt.cy] },
      { anchor: 'end', lx: pt.cx - gap - 18, ly: pt.cy - 2, sy: pt.cy + 10.5, box: { x1: pt.cx - gap - 18 - estW, y1: pt.cy - 13, x2: pt.cx - gap - 18, y2: pt.cy + 14 }, leader: [pt.cx - pt.r - 2, pt.cy, pt.cx - gap - 14, pt.cy] }
    ]
    let best = null, bestScore = Infinity
    for (let ci = 0; ci < cands.length; ci++) {
      const cand = cands[ci]
      if (cand.box.x1 < padL + 4 || cand.box.x2 > svgW - padR - 4) continue
      if (cand.box.y1 < padT + 2 || cand.box.y2 > padT + plotH - 2) continue
      let blocked = false
      for (const op of placedPoints) {
        if (boxesOverlap(cand.box, { x1: op.cx - op.r, y1: op.cy - op.r, x2: op.cx + op.r, y2: op.cy + op.r }, 5, 4)) { blocked = true; break }
      }
      if (blocked) continue
      for (const pbBox of placedBoxes) {
        if (boxesOverlap(cand.box, pbBox, 8, 5)) { blocked = true; break }
      }
      if (blocked) continue
      const score = ci
      if (score < bestScore) { bestScore = score; best = cand }
    }
    if (best) placedBoxes.push(best.box)
    return { ...pt, isDimmed, stroke, fill, shortLabel, subText, best, showLabel: Boolean(best) }
  })

  const showTip = (b, event) => {
    const wrap = canvasRef.current
    if (!wrap) return
    const cRect = wrap.getBoundingClientRect(), tRect = event.currentTarget.getBoundingClientRect()
    const left = Math.max(10, Math.min(cRect.width - 240, (tRect.left - cRect.left) + tRect.width / 2 - 95))
    const rawTop = (tRect.top - cRect.top) - 74
    setTip({ b, left, top: rawTop < 8 ? (tRect.bottom - cRect.top) + 10 : rawTop })
  }

  return h('div', { className: 'stoa-vel' },
    h('div', { className: 'stoa-vel-bar' },
      h('div', { className: 'stoa-vel-legend' },
        h('span', { className: 'stoa-vel-key' }, h('i', { className: 'stoa-vel-dot', 'data-k': 'early' }), 'Early · on pace'),
        h('span', { className: 'stoa-vel-key' }, h('i', { className: 'stoa-vel-dot', 'data-k': 'late' }), 'Late stage · on pace'),
        h('span', { className: 'stoa-vel-key' }, h('i', { className: 'stoa-vel-dot', 'data-k': 'stalled' }), 'Quiet, or in its stage longer than that'),
        h('span', { className: 'stoa-sub' }, '· Avg ' + avgDays + 'd in stage')),
      h('button', { type: 'button', className: 'stoa-toggle', 'data-on': stalledOnly ? '1' : '0', 'aria-pressed': stalledOnly,
        onClick: () => setStalledOnly(v => !v) }, 'Stalled zone (' + stalledDeals.length + ')')),
    h('div', { className: 'stoa-vel-canvas', ref: canvasRef },
      open.length ? h('svg', { className: 'stoa-vel-svg', viewBox: '0 0 ' + svgW + ' ' + svgH, role: 'img',
        'aria-label': 'Pipeline velocity scatter plot: Days in Stage versus ' + (byValue ? 'Deal Value' : 'Stage') },
      yTicks.map((tick, idx) => h('g', { key: 'y' + idx },
        h('line', { className: 'stoa-vel-grid', x1: padL, y1: tick.y.toFixed(1), x2: svgW - padR, y2: tick.y.toFixed(1) }),
        h('text', { className: 'stoa-vel-axis', x: padL - 10, y: (tick.y + 3.5).toFixed(1), textAnchor: 'end' }, tick.label))),
      xTicks.map(xd => h('g', { key: 'x' + xd },
        h('line', { className: 'stoa-vel-grid', x1: xPos(xd).toFixed(1), y1: padT, x2: xPos(xd).toFixed(1), y2: padT + plotH, opacity: 0.55 }),
        h('text', { className: 'stoa-vel-axis', x: xPos(xd).toFixed(1), y: svgH - 17, textAnchor: 'middle' }, xd + 'd'))),
      h('rect', { className: 'stoa-vel-zone', 'data-on': stalledOnly ? '1' : '0', x: paceX.toFixed(1), y: padT, width: stalledZoneW.toFixed(1), height: plotH, rx: 4,
        onClick: () => setStalledOnly(v => !v) }),
      h('line', { className: 'stoa-vel-paceline', x1: paceX.toFixed(1), y1: padT, x2: paceX.toFixed(1), y2: padT + plotH }),
      h('text', { className: 'stoa-vel-axis', x: (paceFlip ? paceX + 6 : paceX - 6).toFixed(1), y: padT - 8, textAnchor: paceFlip ? 'start' : 'end' }, 'Quiet after · ' + targetPaceDays + 'd'),
      h('text', { className: 'stoa-vel-zonelbl', x: svgW - padR - 8, y: padT + 15, textAnchor: 'end' }, 'Stalled zone'),
      h('text', { className: 'stoa-vel-axis', x: (padL + plotW / 2).toFixed(1), y: svgH - 2, textAnchor: 'middle' }, 'Days in current stage'),
      bubbles.map(b => h('g', { key: b.deal.id, className: 'stoa-vel-node', 'data-dim': b.isDimmed ? '1' : '0', tabIndex: 0, role: 'button',
        'aria-label': b.deal.name + ', ' + (byValue && b.val ? money(b.val, pb.currency) + ', ' : '') + b.days + ' days in ' + b.st.label,
        onClick: () => openRecord(b.deal.id),
        onKeyDown: event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openRecord(b.deal.id) } },
        onPointerEnter: event => showTip(b, event), onMouseEnter: event => showTip(b, event), onFocus: event => showTip(b, event),
        onPointerLeave: () => setTip(null), onMouseLeave: () => setTip(null), onBlur: () => setTip(null) },
      b.isStalled && stalledOnly ? h('circle', { cx: b.cx.toFixed(1), cy: b.cy.toFixed(1), r: b.r + 6, fill: 'none', stroke: 'var(--ui-orange, #FF9500)', strokeWidth: 1.4, opacity: 0.6 }) : null,
      h('circle', { cx: b.cx.toFixed(1), cy: b.cy.toFixed(1), r: Math.max(15, b.r + 5), fill: 'transparent', style: { pointerEvents: 'all' } }),
      h('circle', { className: 'stoa-vel-circle', cx: b.cx.toFixed(1), cy: b.cy.toFixed(1), r: b.r, fill: b.fill, stroke: b.stroke, strokeWidth: 1.9 }),
      b.showLabel && b.best.leader ? h('line', { x1: b.best.leader[0].toFixed(1), y1: b.best.leader[1].toFixed(1), x2: b.best.leader[2].toFixed(1), y2: b.best.leader[3].toFixed(1), stroke: 'var(--ui-stroke-primary)', strokeWidth: 1 }) : null,
      b.showLabel ? h('text', { className: 'stoa-vel-lbl', x: b.best.lx.toFixed(1), y: b.best.ly.toFixed(1), textAnchor: b.best.anchor }, b.shortLabel) : null,
      b.showLabel ? h('text', { className: 'stoa-vel-sub', x: b.best.lx.toFixed(1), y: b.best.sy.toFixed(1), textAnchor: b.best.anchor }, b.subText) : null)))
        : h('p', { className: 'stoa-sub', style: { margin: '8px 4px' } }, 'No open ' + pb.terms.deals + ' match the current filter.'),
      tip ? h('div', { className: 'stoa-svglayer-tip', role: 'status', style: { left: tip.left, top: tip.top } },
        h('b', null, tip.b.deal.name + ' · ' + tip.b.st.label),
        byValue && tip.b.val ? h('span', null, money(tip.b.val, pb.currency) + ' · Weighted ' + money(tip.b.weighted, pb.currency)) : null,
        h('span', null, tip.b.days + 'd in stage (quiet after ' + tip.b.target + 'd)' + (tip.b.quietDays ? ' · Quiet ' + tip.b.quietDays + 'd' : '')),
        h('em', null, 'Click to open')) : null),
    h('div', { className: 'stoa-vel-risk' },
      h('div', { className: 'stoa-sechead', style: { padding: '0 0 6px' } },
        h('span', { className: 'stoa-eyebrow' }, 'Needs Attention (' + stalledDeals.length + ')'),
        h('span', { className: 'stoa-sub' }, 'Click any bubble above to open ' + pb.terms.deal)),
      stalledDeals.length ? stalledDeals.map(pt => h('div', { key: pt.deal.id, className: 'stoa-vel-rrow', 'data-on': stalledOnly ? '1' : '0' },
        h('div', { className: 'stoa-grow' },
          h('div', { className: 'stoa-name' }, pt.deal.name + (byValue && pt.val ? ' · ' + money(pt.val, pb.currency) : '')),
          h('div', { className: 'stoa-sub' }, [pt.deal.contact || pt.deal.company, pt.days + 'd in ' + pt.st.label + ' (target ' + pt.target + 'd)',
            pt.quietDays >= pt.target ? 'Quiet ' + pt.quietDays + 'd' : '', byValue && pt.weighted ? 'Weighted ' + money(pt.weighted, pb.currency) : ''].filter(Boolean).join(' · '))),
        h('div', { className: 'stoa-vel-racts' },
          h(Btn, { kind: 'quiet', onClick: () => openRecord(pt.deal.id) }, 'Open'),
          h(Btn, { kind: 'go', onClick: () => act(pt.deal.id, { verb: 'draft' }) }, 'Draft nudge'))))
        : h('p', { className: 'stoa-sub', style: { margin: '6px 0 0' } }, 'No active ' + pb.terms.deal + ' is quiet or has sat in its stage past the quiet-after days your playbook sets.')))
}

function Company({ company, sessionId }) {
  const pipe = useContext(InPipe)
  const [busy, setBusy] = useState(false)
  const buyer = (company.people || [])[0]
  return h('div', { className: 'stoa-company' },
    h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' } },
      h('span', { className: 'stoa-name stoa-clip' }, company.company), h(Fit, { value: company.fit })),
    h('div', { className: 'stoa-sub' }, [company.size, company.location, company.uses ? 'uses ' + company.uses : ''].filter(Boolean).join(' · ')),
    company.why ? h('div', { style: { marginTop: 4 } }, company.why) : null,
    buyer ? h('div', { className: 'stoa-sub', style: { marginTop: 4 } }, buyer.name + (buyer.title ? ', ' + buyer.title : '')) : null,
    h('div', { className: 'stoa-chips', style: { alignItems: 'center' } },
      company.status === 'tracked' ? h(Chip, { tone: 'good' }, 'in the pipeline')
        : company.status === 'dismissed' ? h(Chip, null, 'dismissed')
          : h(Btn, { disabled: busy, onClick: () => { setBusy(true); track(company, sessionId, pipe).then(() => setBusy(false)) } }, 'Add to pipeline'),
      company.signal ? h(Chip, { wrap: true }, company.signal) : null))
}
