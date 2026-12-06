const Style = () => h('style', null, CSS + CSS_RECRUITING + CSS_GTM)
// A tag is one short word or two and never breaks. `wrap` is for a tag that carries someone's own sentence (a signal), which must fold inside its box.
const Chip = ({ tone, wrap, children }) => h('span', { className: 'stoa-chip', 'data-tone': tone || '', 'data-wrap': wrap ? '1' : '0' }, children)
const Btn = ({ kind, children, ...props }) => h('button', { type: 'button', className: 'stoa-btn', 'data-kind': kind || '', ...props }, children)

/** Delete, beside a record's Edit. Two presses. The record is taken off the desk, not destroyed: everything on it is
 *  kept, and it is put back from Activity (under Today) or from Your data in Setup, where it can also be deleted for good. */
function RemoveRecord({ deal, after }) {
  const pipe = useContext(InPipe)
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (!sure) return undefined; const timer = setTimeout(() => setSure(false), 6000); return () => clearTimeout(timer) }, [sure])
  const remove = async () => {
    setBusy(true)
    // Leave the record first. The desk says "changed" the moment it is taken off, and a page still showing it then
    // asks for it again and gets "not found" (it did, twice, each time something was deleted).
    if (after) after()
    try {
      await rest('/deal/' + encodeURIComponent(deal.id) + '/remove', { method: 'POST', body: {}, ...inPipe(pipe) })
      refresh()
      host.notify({ kind: 'success', message: deal.name + ' was taken off the desk. Nothing on it was lost: put it back from Activity, under Today, or from Your data in Setup.' })
    } catch (error) {
      host.notifyError(error, 'Stoa could not take that off the desk')
    }
    setBusy(false)
  }
  if (!sure) return h(Btn, { kind: 'quiet', title: 'Take this record off the desk. It can be put back.', onClick: () => setSure(true) }, 'Delete')
  return h('span', { className: 'stoa-sub', style: { display: 'inline-flex', alignItems: 'center', gap: 8 } }, 'Delete ' + deal.name + '?',
    h(Btn, { kind: 'danger', disabled: busy, onClick: remove }, busy ? 'Deleting…' : 'Delete it'),
    h(Btn, { kind: 'quiet', disabled: busy, onClick: () => setSure(false) }, 'Keep'))
}

/** In Setup, under Your data: the records taken off the desk, each to be put back or deleted for good. */
function TakenOff() {
  const query = useQuery({ queryKey: ['stoa', 'removed'], queryFn: () => rest('/removed'), staleTime: 3000 })
  const [sure, setSure] = useState('')
  useEffect(() => { if (!sure) return undefined; const timer = setTimeout(() => setSure(''), 5000); return () => clearTimeout(timer) }, [sure])
  const rows = (query.data && query.data.records) || []
  if (!rows.length) return null
  const destroy = async row => {
    if (sure !== row.id) return setSure(row.id)
    try {
      await rest('/deal/' + encodeURIComponent(row.id) + '/destroy', { method: 'POST', body: {} })
      refresh()
    } catch (error) {
      host.notifyError(error, 'Stoa could not delete that')
    }
    setSure('')
  }
  return h('div', { style: { marginTop: 14 } },
    h('div', { className: 'stoa-name' }, 'Taken off the desk'),
    h('div', { className: 'stoa-sub', style: { marginBottom: 4 } }, 'Each is kept with everything on it until you delete it for good. Deleting for good cannot be undone.'),
    rows.map(row => h('div', { key: row.id, className: 'stoa-row', style: { cursor: 'default', alignItems: 'center' } },
      h('span', { className: 'stoa-grow' }, h('span', { className: 'stoa-name' }, row.name),
        h('span', { className: 'stoa-sub' }, '  ' + [row.company && row.company !== row.name ? row.company : '', row.stage, 'taken off ' + ago(row.removed_at)].filter(Boolean).join(' · '))),
      h(Btn, { kind: 'quiet', onClick: () => putBack(row.id) }, 'Put back'),
      h(Btn, { kind: sure === row.id ? 'danger' : 'quiet', title: 'The record, its log and its people\'s links are destroyed', onClick: () => destroy(row) }, sure === row.id ? 'Delete for good?' : 'Delete for good'))))
}

function Fit({ value }) {
  const n = Math.max(0, Math.min(5, Number(value) || 0))
  return h('span', { className: 'stoa-fit', 'data-fit': n, title: 'Fit ' + n + ' of 5' }, '■'.repeat(n), h('s', null, '■'.repeat(5 - n)))
}
