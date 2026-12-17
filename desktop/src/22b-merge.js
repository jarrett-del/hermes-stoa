// -- side-by-side record merge modal -----------------------------------------------------------------
function MergeModal({ state, openRecord }) {
  const modal = useValue($mergeModal)
  const [duplicateId, setDuplicateId] = useState('')
  const [search, setSearch] = useState('')
  const [swapped, setSwapped] = useState(false)
  const [picks, setPicks] = useState({})
  const [preview, setPreview] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const close = () => {
    if (busy) return
    $mergeModal.set(null)
  }

  useEffect(() => {
    if (!modal) return
    setDuplicateId(modal.duplicateId || '')
    setSearch('')
    setSwapped(false)
    setPicks({})
    setPreview(null)
    setError('')
  }, [modal])

  useEffect(() => {
    if (!modal) return undefined
    const onKey = event => { if (event.key === 'Escape') { event.stopPropagation(); close() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [Boolean(modal), busy])

  const kind = (modal && modal.kind) || 'deal'
  const leftId = (modal && modal.primaryId) || ''
  const rightId = duplicateId

  useEffect(() => {
    if (!modal || !leftId || !rightId) { setPreview(null); return }
    let cancelled = false
    setLoading(true)
    setError('')
    rest('/merge/preview', { method: 'POST', body: { kind, primary: leftId, duplicate: rightId } })
      .then(res => {
        if (cancelled) return
        setPreview(res)
        setLoading(false)
      })
      .catch(err => {
        if (cancelled) return
        setError(String((err && (err.detail || err.message)) || err || 'Could not load records to merge.'))
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [modal, kind, leftId, rightId])

  if (!modal) return null

  const pb = (state && state.playbook) || { terms: { deal: 'deal', deals: 'deals' }, currency: 'USD' }
  const cur = (preview && preview.currency) || pb.currency || 'USD'
  const fmtMoney = v => (typeof exact === 'function' ? exact(Number(v) || 0, cur) : moneyOrZero(Number(v) || 0, cur))

  const left = preview && preview.primary
  const right = preview && preview.duplicate
  const primarySide = swapped ? 'right' : 'left'
  const surviving = swapped ? right : left
  const archived = swapped ? left : right

  const fields = (() => {
    if (!left || !right) return []
    if (kind === 'deal') {
      const base = [
        { key: 'company', label: 'Company', left: left.company || '', right: right.company || '' },
        { key: 'stage', label: 'Stage', left: left.stage_label || left.stage || '', right: right.stage_label || right.stage || '', rawLeft: left.stage, rawRight: right.stage },
        { key: 'value', label: 'Value', left: fmtMoney(left.value), right: fmtMoney(right.value), rawLeft: left.value, rawRight: right.value },
        { key: 'next_step', label: 'Next step', left: left.next_step || '', right: right.next_step || '' },
        { key: 'main_contact', label: 'Main contact', left: left.main_contact || left.email || '', right: right.main_contact || right.email || '', rawLeft: left.email, rawRight: right.email }
      ]
      if ((left.owner || '') !== (right.owner || '')) base.push({ key: 'owner', label: 'Owner', left: left.owner || '', right: right.owner || '' })
      return base
    }
    if (kind === 'person') {
      return [
        { key: 'name', label: 'Name', left: left.name || '', right: right.name || '' },
        { key: 'email', label: 'Email', left: left.email || '', right: right.email || '' },
        { key: 'title', label: 'Title', left: left.title || '', right: right.title || '' },
        { key: 'phone', label: 'Phone', left: left.phone || '', right: right.phone || '' },
        { key: 'linkedin', label: 'LinkedIn', left: left.linkedin || '', right: right.linkedin || '' }
      ]
    }
    return [
      { key: 'name', label: 'Account name', left: left.name || '', right: right.name || '' },
      { key: 'domain', label: 'Domain', left: left.domain || '', right: right.domain || '' },
      { key: 'note', label: 'Note', left: left.note || '', right: right.note || '' }
    ]
  })()

  const choiceFor = key => picks[key] || primarySide

  const swapPrimary = () => {
    setSwapped(prev => !prev)
    setPicks({})
  }

  const submit = async () => {
    if (!left || !right || busy) return
    setBusy(true)
    setError('')
    const primaryKey = swapped ? rightId : leftId
    const dupKey = swapped ? leftId : rightId
    const overrides = {}
    for (const f of fields) {
      const side = choiceFor(f.key)
      const val = side === 'left' ? (f.rawLeft !== undefined ? f.rawLeft : f.left) : (f.rawRight !== undefined ? f.rawRight : f.right)
      if (f.key === 'main_contact') {
        const chosenRec = side === 'left' ? left : right
        if (chosenRec.email) overrides.email = chosenRec.email
        if (chosenRec.phone) overrides.phone = chosenRec.phone
        if (chosenRec.linkedin) overrides.linkedin = chosenRec.linkedin
      } else if (val !== undefined && val !== '') {
        overrides[f.key] = val
      }
    }
    try {
      let result
      if (kind === 'deal') {
        result = await rest('/deal/' + encodeURIComponent(primaryKey) + '/merge', { method: 'POST', body: { duplicate: dupKey, overrides } })
      } else if (kind === 'person') {
        result = await rest('/person/merge', { method: 'POST', body: { primary: primaryKey, duplicate: dupKey, overrides } })
      } else {
        result = await rest('/org/merge', { method: 'POST', body: { primary: surviving.name, duplicate: archived.name, overrides } })
      }
      refresh()
      const label = surviving.company || surviving.name || 'the surviving record'
      host.notify({ kind: 'success', message: 'Merged ' + (archived.name || 'duplicate') + ' into ' + label + '.' })
      const cb = modal.onDone
      $mergeModal.set(null)
      if (cb) cb(result)
      else if (kind === 'deal' && result && result.deal && openRecord) openRecord(result.deal.id)
    } catch (err) {
      setError(String((err && (err.detail || err.message)) || err || 'Could not complete merge.'))
    }
    setBusy(false)
  }

  const title = kind === 'deal' ? 'Merge duplicate ' + pb.terms.deals : kind === 'person' ? 'Merge duplicate people' : 'Merge duplicate accounts'
  const subtitle = kind === 'deal'
    ? 'Choose which record stays on the desk. All activities, people, and invoices from both records will combine on the surviving ' + pb.terms.deal + '.'
    : kind === 'person'
      ? 'Choose which person stays on the desk. Linked records, groups, and non-empty contact details will combine on the surviving person.'
      : 'Choose which account name stays on the desk. All deals, targets, and notes from both accounts will group under one account.'

  const metaLine = rec => {
    if (!rec) return ''
    if (kind === 'deal') return [fmtMoney(rec.value), rec.stage_label || rec.status, rec.owner].filter(Boolean).join(' · ')
    if (kind === 'person') return [rec.title, rec.company, rec.email].filter(Boolean).join(' · ')
    return [plural(rec.deals || 0, 'deal', 'deals'), plural(rec.people || 0, 'person', 'people'), rec.open_value ? fmtMoney(rec.open_value) : ''].filter(Boolean).join(' · ')
  }

  const summaryText = (() => {
    if (!preview || !preview.counts) return ''
    const c = preview.counts
    if (kind === 'deal') {
      return 'Combined on surviving record: ' + plural(c.activities || 0, 'activity', 'activities') + ' · ' +
        plural(c.people || 0, 'person', 'people') + ' · ' + plural(c.invoices || 0, 'invoice', 'invoices') + ' · All notes appended'
    }
    if (kind === 'person') {
      return 'Combined on surviving person: ' + plural(c.records || 0, 'linked record', 'linked records') + ' · Non-empty contact details preserved'
    }
    return 'Combined on surviving account: ' + plural(c.deals || 0, 'deal', 'deals') + ' · ' +
      plural(c.people || 0, 'person', 'people') + (c.open_value ? ' · ' + fmtMoney(c.open_value) + ' open value' : '')
  })()

  const candidates = (() => {
    if (rightId || kind !== 'deal') return []
    const q = search.trim().toLowerCase()
    return (state && state.deals ? state.deals : [])
      .filter(d => d.id !== leftId)
      .filter(d => !q || (d.name + ' ' + (d.company || '') + ' ' + (d.owner || '')).toLowerCase().includes(q))
      .slice(0, 30)
  })()

  const shortSurviving = surviving ? (kind === 'deal' && surviving.company ? surviving.company : surviving.name) : ''

  return h('div', { className: 'stoa-mmodal-back', onMouseDown: event => { if (event.target === event.currentTarget) close() } },
    h('div', { className: 'stoa-mmodal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'stoa-merge-modal-title' },
      h('div', { className: 'stoa-mmodal-head' },
        h('div', { className: 'stoa-grow' },
          h('h2', { id: 'stoa-merge-modal-title', className: 'stoa-mmodal-title' }, title),
          h('p', { className: 'stoa-mmodal-sub' }, subtitle)),
        left && right ? h(Btn, { onClick: swapPrimary, disabled: busy }, '⇄  Swap primary') : null),
      h('div', { className: 'stoa-mmodal-body' },
        error ? h('div', { style: { padding: '12px 24px', color: 'var(--ui-red-text, var(--ui-red))', fontSize: 12 } }, error) : null,
        !rightId && kind === 'deal'
          ? h('div', { className: 'stoa-mmodal-pick' },
              h('input', { className: 'stoa-input', autoFocus: true, value: search, placeholder: 'Search for the duplicate ' + pb.terms.deal + ' to merge…', 'aria-label': 'Search duplicate record', onChange: event => setSearch(event.target.value) }),
              candidates.length
                ? h('div', { className: 'stoa-mmodal-list' }, candidates.map(d =>
                    h('button', { key: d.id, type: 'button', className: 'stoa-mmodal-item', onClick: () => setDuplicateId(d.id) },
                      h('span', { className: 'stoa-grow' },
                        h('div', { className: 'stoa-name' }, d.name),
                        h('div', { className: 'stoa-sub' }, [d.company, d.stage_label || d.status, d.owner].filter(Boolean).join(' · '))),
                      d.value ? h('span', { className: 'stoa-num' }, fmtMoney(d.value)) : null)))
                : h('div', { className: 'stoa-sub' }, 'No other ' + pb.terms.deals + ' found.'))
          : loading
            ? h('div', { style: { padding: '32px 24px', textAlign: 'center' }, className: 'stoa-sub' }, 'Loading comparison…')
            : left && right
              ? [
                  h('div', { key: 'cols', className: 'stoa-mmodal-cols' },
                    h('div', { className: 'stoa-mmodal-col' },
                      h('div', { className: 'stoa-mmodal-coltop' },
                        h('span', { className: 'stoa-mmodal-colname', title: left.name }, left.name),
                        h('span', { className: 'stoa-mmodal-badge', 'data-role': swapped ? 'archive' : 'primary' }, swapped ? 'Will archive' : 'Primary (keeps ID)')),
                      h('div', { className: 'stoa-mmodal-colmeta' }, metaLine(left))),
                    h('div', { className: 'stoa-mmodal-col' },
                      h('div', { className: 'stoa-mmodal-coltop' },
                        h('span', { className: 'stoa-mmodal-colname', title: right.name }, right.name),
                        h('span', { className: 'stoa-mmodal-badge', 'data-role': swapped ? 'primary' : 'archive' }, swapped ? 'Primary (keeps ID)' : 'Will archive')),
                      h('div', { className: 'stoa-mmodal-colmeta' }, metaLine(right)))),
                  h('div', { key: 'rows' }, fields.map(f =>
                    h('div', { key: f.key, className: 'stoa-mmodal-row' },
                      h('label', { className: 'stoa-mmodal-opt' },
                        h('input', { type: 'radio', name: 'stoa_merge_' + f.key, value: 'left', checked: choiceFor(f.key) === 'left', onChange: () => setPicks({ ...picks, [f.key]: 'left' }) }),
                        h('span', { className: 'stoa-mmodal-opttext' },
                          h('span', { className: 'stoa-mmodal-optlabel' }, f.label),
                          h('span', { className: 'stoa-mmodal-optval', 'data-empty': f.left ? '0' : '1' }, f.left || '—'))),
                      h('label', { className: 'stoa-mmodal-opt' },
                        h('input', { type: 'radio', name: 'stoa_merge_' + f.key, value: 'right', checked: choiceFor(f.key) === 'right', onChange: () => setPicks({ ...picks, [f.key]: 'right' }) }),
                        h('span', { className: 'stoa-mmodal-opttext' },
                          h('span', { className: 'stoa-mmodal-optlabel' }, f.label),
                          h('span', { className: 'stoa-mmodal-optval', 'data-empty': f.right ? '0' : '1' }, f.right || '—'))))))
                ]
              : null),
      summaryText ? h('div', { className: 'stoa-mmodal-summary' }, h('div', { className: 'stoa-mmodal-pill' }, summaryText)) : null,
      h('div', { className: 'stoa-mmodal-foot' },
        h('span', { className: 'stoa-sub' }, 'The duplicate is archived and logged in the ledger.'),
        h('div', { className: 'stoa-mmodal-acts' },
          h(Btn, { onClick: close, disabled: busy }, 'Cancel'),
          left && right ? h(Btn, { kind: 'primary', disabled: busy, onClick: submit }, busy ? 'Merging…' : 'Merge into ' + shortSurviving) : null))))
}
