// -- Setup: what is connected, the rules in force, and how to work the desk ------------------------
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

const SAY = ['Add Priya Raman from Lumen Health, met at the conference, call her Friday', 'I spoke to Dana: she wants the proposal by Thursday',
  'Add their CFO, Lena Ortiz, to the Kestrel deal', 'Who do we know at Kestrel?', 'Undo that',
  'I invoiced Kestrel 12k today, net 30', 'Kestrel paid half of invoice 1042', 'How is cash looking, and what is likely to close this month?',
  'Move Marcus to the next stage and draft the email', 'Who has gone quiet, and what should I send each of them?', 'Here are my leads (then drop a CSV on the page)',
  'Map the market for us and add the three best fits', 'Write me a playbook for selling to dental practices']
const BY_HAND = ['Drag a card to another column to move it; drop it on the last column to close it as won.', 'Changed your mind? Undo appears above the box at the foot of the page, and on the record.',
  'Press a stage in the funnel to pick out its column on the board; press it again to let go.', 'Press a company name on a record, or Companies on the pipeline, for everything at that company.',
  'Press a card or a row to open the record: advance it, mark the step done, snooze it, or edit any fact.', 'Drop a CSV anywhere on the page. It comes back as a review; nothing is written until you apply.',
  'Use the microphone in the box at the foot of the page to dictate.']
const TYPED = [['/gtm', 'the board, in any Hermes chat'], ['/gtm today', 'what needs you, most pressing first'],
  ['/gtm cash', 'won, invoiced, collected, overdue, and the forecast'], ['/gtm brief', 'the morning brief'], ['/gtm quiet, week, report', 'who has gone quiet, what moved this week, each pipeline by stage: every pipeline, no model'],
  ['/gtm <name>', 'one record as a card'],
  ['/gtm map', 'your market map'], ['!gtm …', 'the same in Slack, which keeps the slash for itself'], ['/blueprint', 'switch on an automation'], ['hermes stoa status', 'in a terminal: what is connected']]
const TYPED_STANDALONE = [['/today', 'what needs you today (instant, no model)'], ['/quiet', 'who has gone quiet across every pipeline (instant)'],
  ['/week', 'what moved this week (instant)'], ['/brief', 'the morning brief (instant)'], ['/report', 'every pipeline by stage (instant)'],
  ['/calls', 'call notes and voice notes waiting to be filed'], ['/draft', 'draft a follow-up for a record'], ['/log', 'log a call, email, or meeting on a record'],
  ['/motions', 'review active motions and lists'], ['/notes', 'open your notes inbox'], ['/new', 'start a fresh chat'],
  ['Ctrl+Opt+Space', 'talk to Stoa from anywhere on your Mac']]
const ALWAYS = ['Keeps one ledger: every change to a record or a person, what it replaced and what it left. Lines are never altered.',
  'Keeps each person once, however many records they are on.', 'Gives each record one next step and a date, and tells you when the date comes.',
  'Calls a record quiet when nothing has happened for longer than its stage allows.', 'Holds any list, and anything Hermes suggests, for your yes or no, with what it rests on.',
  'Remembers a no, and does not ask again.', 'Lets you take a change back, whoever made it, unless that would overwrite a later one.',
  'Takes a record off the desk without destroying it, so it can be put back.',
  'Logs what it finds in your email, calls and Slack on the right record, whoever on it sent it.', 'Posts cards in Slack whose buttons act at once, and only for the people allowed to press them.',
  'Keeps the invoices on a record in whole cents, and tells you what is late and what was won but never billed.',
  'Lets you snooze anything until a date, and export everything at any time.']

/** An error from the desk's backend, as a line a person can pass on: its message, and the status if there is one. */
function why(error) {
  if (!error) return ''
  const parts = [error.status || (error.response && error.response.status) || '', error.detail || (error.body && error.body.detail) || '', error.message || String(error)]
  return [...new Set(parts.map(part => String(part || '').trim()).filter(Boolean))].join(' · ').slice(0, 400) || 'No reason was given.'
}

function Lamp({ on }) {
  return h('i', { className: 'stoa-lamp', 'data-on': on === true ? '1' : on === false ? '0' : '', 'aria-label': on === true ? 'on' : on === false ? 'off' : 'not checked' })
}

/** The pipelines on this desk: each has its own records and its own playbook. Add one, rename one, remove an empty one. */
function Pipelines({ state, setup, go }) {
  const pipes = state.pipelines || []
  const [renaming, setRenaming] = useState('')
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const send = (body, said) => {
    setBusy(true)
    return rest('/pipeline', { method: 'POST', body })
      .then(result => { refresh(); if (said) host.notify({ kind: 'success', message: said }); return result })
      .catch(error => { host.notifyError(error, 'Stoa could not do that'); return null })
      .then(result => { setBusy(false); return result })
  }
  const rename = id => {
    if (!title.trim() || busy) return
    send({ verb: 'rename', id, name: title.trim() }).then(result => { if (result) setRenaming('') })
  }
  return h('div', { className: 'stoa-setbox', 'data-wide': '0' }, h('div', { className: 'stoa-box' },
    h('div', { className: 'stoa-sechead', style: { padding: '0 0 8px' } }, h('span', { className: 'stoa-eyebrow' }, 'Pipelines'),
      h('span', { className: 'stoa-sub' }, pipes.length > 1 ? pipes.length + ' side by side' : 'one')),
    pipes.map(item => h('div', { key: item.id, className: 'stoa-piperow' },
      renaming === item.id
        ? h('input', { className: 'stoa-field stoa-grow', autoFocus: true, value: title, 'aria-label': 'Name', onChange: event => setTitle(event.target.value),
          onKeyDown: event => { if (event.key === 'Enter') rename(item.id); if (event.key === 'Escape') setRenaming('') } })
        : h('span', { className: 'stoa-grow' }, h('span', { className: 'stoa-name', style: { display: 'block' } }, item.name),
          h('span', { className: 'stoa-sub' }, item.title + ' · ' + item.open + ' open' + (item.id === state.pipeline ? ' · on screen' : ''))),
      renaming === item.id
        ? h(Btn, { kind: 'primary', disabled: busy || !title.trim(), onClick: () => rename(item.id) }, 'Save')
        : h(Btn, { kind: 'quiet', disabled: busy, onClick: () => { setRenaming(item.id); setTitle(item.name) } }, 'Rename'),
      !item.first && !item.open && renaming !== item.id ? h(Btn, { kind: 'quiet', disabled: busy, title: 'Only a pipeline with nothing in it can be removed',
        onClick: () => send({ verb: 'remove', id: item.id }, item.name + ' was removed.') }, 'Remove') : null)),
    h('p', { className: 'stoa-sub', style: { margin: '10px 0 0' } }, 'Each pipeline has its own records, its own playbook and its own autonomy setting: your own sales beside the work you do for clients, say. In a chat, name the pipeline; left out, Hermes means the first.'),
    pipes.length < 6 ? h('div', { className: 'stoa-btns', style: { marginTop: 10 } }, h(Btn, { onClick: () => { const flow = { mode: 'add', step: 'shape' }; if (go) go('flow', flow); $setupFlow.set(flow) } }, '+  Pipeline')) : null))
}

/** The desk's own name: typed here, drawn at the head of the page as it is typed, and saved a moment after. */
function NameBox({ state }) {
  const sign = state.sign || { text: '', place: 'art', ink: 'auto' }, ink = ['color', 'mono'].includes(sign.ink) ? sign.ink : 'auto'
  const [text, setText] = useState(sign.text || '')
  const save = body => rest('/sign', { method: 'POST', body }).then(refresh).catch(error => host.notifyError(error, 'Stoa could not save the name'))
  useEffect(() => {
    if (text.trim() === (sign.text || '')) { $typing.set(null); return undefined }
    $typing.set(text)
    const timer = setTimeout(() => save({ text }), 700)
    return () => clearTimeout(timer)
  }, [text, sign.text])
  useEffect(() => () => $typing.set(null), [])
  return h('div', null,
    h('p', { className: 'stoa-sub', style: { margin: '0 0 10px' } }, 'Type your business name and it is drawn in dots at the head of the page, lit the way the stoa is. Leave it empty and the stoa stays. On Auto both are in color on a dark theme and in one ink on a light one; or keep them one way. Everyone who opens this desk sees it.'),
    h('div', { className: 'stoa-newgroup', style: { margin: 0, maxWidth: 'none', alignItems: 'flex-end' } },
      h('label', null, h('span', { className: 'stoa-eyebrow' }, 'Name'),
        h('input', { className: 'stoa-field', maxLength: 26, value: text, placeholder: 'Your business name', onChange: event => setText(event.target.value) })),
      h('div', { className: 'stoa-tabs', style: { margin: 0 }, role: 'group', 'aria-label': 'Where the name sits' },
        [['art', 'In place of the stoa'], ['beside', 'Beside the stoa']].map(item => h('button', { type: 'button', key: item[0], className: 'stoa-tab', style: { height: 28 },
          'data-on': (sign.place === 'beside' ? 'beside' : 'art') === item[0] ? '1' : '0', 'aria-pressed': (sign.place === 'beside' ? 'beside' : 'art') === item[0],
          onClick: () => save({ place: item[0] }) }, item[1]))),
      h('div', { className: 'stoa-tabs', style: { margin: 0 }, role: 'group', 'aria-label': 'What the stoa and the name are drawn in' },
        [['auto', 'Auto'], ['color', 'Color'], ['mono', 'One ink']].map(item => h('button', { type: 'button', key: item[0], className: 'stoa-tab', style: { height: 28 },
          title: item[0] === 'auto' ? 'Color on a dark theme, one ink on a light one' : undefined, 'data-on': ink === item[0] ? '1' : '0', 'aria-pressed': ink === item[0],
          onClick: () => save({ ink: item[0] }) }, item[1])))))
}

/** Where Hermes keeps this plugin's settings, its keys among them: its own form, which is where a key is saved. */
const openSettings = () => host.navigate('/settings?tab=plugins&agent=stoa')

/** The keys a person may add, each optional: what it is for, how to get one, whether it is set, and a test.
    Hermes keeps a key and Stoa only reads it, so adding one happens on Hermes's settings page, one press away. */
function Keys({ setup, only }) {
  const [tests, setTests] = useState({})
  const test = key => {
    setTests(now => ({ ...now, [key.id]: { busy: true } }))
    rest('/key/test', { method: 'POST', body: { service: key.id } })
      .then(result => setTests(now => ({ ...now, [key.id]: result })))
      .catch(error => setTests(now => ({ ...now, [key.id]: { ok: false, state: 'unreachable', message: 'Stoa could not run the test: ' + why(error) } })))
  }
  return h('div', null,
    (setup.keys || []).filter(key => !only || only.includes(key.id)).map(key => {
      const result = tests[key.id] || {}
      return h('div', { key: key.id, className: 'stoa-setrow' },
        h(Lamp, { on: key.set }),
        h('div', { className: 'stoa-grow' },
          h('div', null, h('span', { className: 'stoa-name' }, key.name), h('span', { className: 'stoa-sub' }, '  ' + key.kind)),
          h('div', null, key.unlocks),
          h('div', { className: 'stoa-sub', style: { marginTop: 2 } }, key.set ? [key.note, key.cost].filter(Boolean).join(' ') : key.without + ' ' + key.cost),
          key.set ? null : h('div', { className: 'stoa-sub', style: { marginTop: 2 } }, h('b', { style: { fontWeight: 500, color: 'var(--ui-text-secondary)' } }, 'To get one: '), key.steps),
          result.message ? h('div', { role: 'status', style: { marginTop: 6 } }, h(Chip, { tone: result.ok ? 'good' : result.state === 'unreachable' ? 'warn' : 'bad' }, result.ok ? 'works' : result.state === 'unreachable' ? 'no answer' : 'not working'), '  ' + result.message) : null,
          h('div', { className: 'stoa-btns', style: { marginTop: 8 } },
            key.set ? h(Btn, { disabled: Boolean(result.busy), title: key.check, onClick: () => test(key) }, result.busy ? 'Testing…' : 'Test') : null,
            h(Btn, { kind: key.set ? undefined : 'primary', title: 'Opens Hermes\'s settings for Stoa, where the key is saved', onClick: openSettings }, key.set ? 'Change key' : 'Add key'),
            h('a', { className: 'stoa-alink', style: { alignSelf: 'center', marginLeft: 4 }, href: key.get, target: '_blank', rel: 'noreferrer' }, key.set ? 'Open ' + key.where : 'Get a key'))))
    }))
}

/** One step of setting up, or one part of the desk's own settings: what it is and where it stands on one line,
    and, opened, the way to do it right here. Open or closed is remembered, like the groups on Today. */
function Step({ id, done, optional, plain, title, status, open: openFirst, children }) {
  const folds = useValue($folds), key = 'setup:' + id
  const open = key in folds ? Boolean(folds[key]) : Boolean(openFirst)
  return h('section', { className: 'stoa-step', 'data-done': done ? '1' : '0', 'data-open': open ? '1' : '0' },
    h('button', { type: 'button', className: 'stoa-stepmain', 'aria-expanded': open, onClick: () => setFold(key, !open) },
      plain ? null : h('i', { className: 'stoa-tick', role: 'img', 'aria-label': done ? 'Done' : 'Not done yet' }, done ? '✓' : ''),
      h('span', { className: 'stoa-grow' },
        h('span', { className: 'stoa-steptitle' }, title, optional && !done ? h('span', { className: 'stoa-stepopt' }, 'optional') : null),
        status ? h('span', { className: 'stoa-stepstatus' }, status) : null),
      h('span', { className: 'stoa-foldmark', 'aria-hidden': true }, open ? '[−]' : '[+]')),
    open ? h('div', { className: 'stoa-stepbody', 'data-plain': plain ? '1' : '0' }, children) : null)
}

/** Where call notes come from, on Setup. Pick where your notes live and it shows the way in for that tool; the folders,
    keys and connections in use are listed under it; and "what Stoa would pick up" shows the notes waiting and the record
    each looks to be about, before any sweep has run. Nothing here involves a model except the button that hands the
    waiting notes to Hermes. */
function NotesSources({ setup }) {
  const notes = setup.notes || {}
  const tools = notes.tools || []
  const folders = notes.folders || []
  const connections = notes.connections || []
  const anything = folders.length || notes.granola || notes.fireflies || connections.length
  const [pick, setPick] = useState('')
  const [path, setPath] = useState('')
  const [result, setResult] = useState(null)
  const [found, setFound] = useState(null)
  const [busy, setBusy] = useState('')
  const [looked, setLooked] = useState(false)
  const preview = useQuery({ queryKey: ['stoa', 'notes-preview'], queryFn: () => rest('/notes/preview'), enabled: looked, staleTime: 5000 })
  const tool = tools.find(item => item.id === pick)
  const call = (what, promise) => {
    setBusy(what)
    return promise.catch(error => ({ ok: false, message: 'Stoa could not do that: ' + why(error) })).then(answer => { setBusy(''); return answer })
  }
  const again = () => { refresh(); queryClient.invalidateQueries({ queryKey: ['stoa', 'notes-preview'] }) }
  const check = () => call('check', rest('/notes/check', { method: 'POST', body: { folder: path } })).then(setResult)
  const add = folder => call('save', rest('/notes/folder', { method: 'POST', body: { folder, verb: 'add' } })).then(answer => {
    setResult(answer)
    if (answer.ok) { setPath(''); setFound(null); setLooked(true); again() }      // and straight away: what is in it, and who it matches
  })
  const drop = folder => call('save', rest('/notes/folder', { method: 'POST', body: { folder, verb: 'remove' } })).then(answer => { setResult(answer); if (answer.ok) again() })
  const connect = names => call('connect', rest('/notes/connections', { method: 'POST', body: { connections: names } })).then(answer => { setResult(answer); if (answer.ok) again() })
  const look = () => call('look', rest('/notes/look')).then(answer => { setResult(null); setFound(answer.found || []) })
  const fileNow = () => {
    if (toChat('Go through the notes inbox on the Stoa desk. Read each waiting note, file it on the record it is about with a short summary and the next step it implies, and skip any that is not about the pipeline. Then tell me what you filed, and any stage change you would recommend. Do not change a stage yourself.'))
      host.notify({ kind: 'info', message: 'Hermes is going through your notes. The conversation above the talk box shows what it files.' })
  }
  const typed = path.trim()
  const day = stamp => { const d = new Date(String(stamp || '').slice(0, 10) + 'T12:00:00'); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) }
  const where = { folder: 'a folder', granola: 'Granola', fireflies: 'Fireflies' }
  const addRow = hint => h('div', null,
    h('div', { className: 'stoa-pathrow' },
      h('input', { className: 'stoa-field', value: path, placeholder: hint || '~/Documents/Meeting notes', 'aria-label': 'The folder your notes are saved in', spellCheck: false,
        onChange: event => { setPath(event.target.value); setResult(null) }, onKeyDown: event => { if (event.key === 'Enter' && typed) check() } }),
      h(Btn, { disabled: !typed || Boolean(busy), title: 'Says what is in the folder without changing anything', onClick: check }, busy === 'check' ? 'Checking…' : 'Check'),
      h(Btn, { kind: 'primary', disabled: !typed || Boolean(busy), onClick: () => add(path) }, busy === 'save' ? 'Adding…' : 'Add folder')),
    h('p', { className: 'stoa-sub', style: { margin: '6px 0 0' } }, 'Paste the folder\'s path. On a Mac: in Finder, right-click the folder, hold the Option key, and choose Copy as Pathname. ',
      h('button', { type: 'button', className: 'stoa-linkbtn', disabled: Boolean(busy), title: 'Looks in a few usual places on the computer Hermes runs on, such as Documents, Plaud and Obsidian. It counts the notes there and opens none.', onClick: look },
        busy === 'look' ? 'Looking…' : 'Or have Stoa look for a folder.')))
  const ways = tool ? h('div', { className: 'stoa-noteway' },
    h('p', { style: { margin: '0 0 6px' } }, tool.about),
    tool.route === 'key' ? h(Keys, { setup, only: [tool.key] })
      : [h('ol', { key: 'steps', className: 'stoa-notesteps' }, (tool.steps || []).map((step, index) => h('li', { key: index }, step))),
        h('div', { key: 'add' }, addRow(tool.folder)),
        !STANDALONE && tool.connection ? h('div', { key: 'conn', className: 'stoa-noteconn' },
          h('span', { className: 'stoa-eyebrow' }, 'Or with nothing to export'),
          h('p', { style: { margin: '4px 0 6px' } }, tool.connection.about + ' In Hermes, open Capabilities, then Connectors, add a connector with this address, and sign in to ' + tool.name + ' when it asks: ',
            h('code', { className: 'stoa-code' }, tool.connection.address)),
          h('p', { className: 'stoa-sub', style: { margin: '0 0 6px' } }, 'Then tell Stoa to have Hermes look there on each notes sweep. This way is new: Hermes reads the notes with the connector\'s own tools, so how well it works depends on that connector.'),
          h('div', { className: 'stoa-btns', style: { margin: 0 } },
            h(Btn, { onClick: () => host.navigate('/capabilities') }, 'Open Capabilities'),
            connections.includes(tool.connection.name)
              ? h(Btn, { kind: 'quiet', disabled: Boolean(busy), onClick: () => connect(connections.filter(name => name !== tool.connection.name)) }, 'Stop looking in ' + tool.name)
              : h(Btn, { disabled: Boolean(busy) || notes.can_save === false, onClick: () => connect(connections.concat([tool.connection.name])) }, 'Have Hermes look in ' + tool.name))) : null]) : null
  const waiting = preview.data
  return h('div', { className: 'stoa-notes' },
    h('p', { className: 'stoa-sub', style: { margin: '0 0 10px' } }, 'Each note is filed on the record it is about, with the next step it implies. Stoa reads what your recorder wrote (the summary, the transcript); it does not record or transcribe anything itself.'),
    h('div', { className: 'stoa-eyebrow' }, 'Where do your notes live?'),
    h('div', { className: 'stoa-notepick', role: 'group', 'aria-label': 'Where your notes live' }, tools.map(item =>
      h('button', { key: item.id, type: 'button', className: 'stoa-btn', 'data-on': pick === item.id ? '1' : '0', 'aria-pressed': pick === item.id,
        onClick: () => { setPick(pick === item.id ? '' : item.id); setResult(null); setFound(null); setPath('') } }, item.name))),
    ways,
    !tool && !anything ? h('p', { className: 'stoa-sub', style: { margin: '8px 0 0' } }, 'Pick one and it shows the steps. More than one is fine.') : null,
    result ? h('div', { role: 'status', style: { marginTop: 10 } }, h(Chip, { tone: result.ok ? 'good' : 'bad' }, result.ok ? (result.saved ? 'added' : result.folder ? 'found' : 'done') : 'not yet'), '  ' + (result.message || ''),
      result.elsewhere ? h(Btn, { style: { marginLeft: 8 }, onClick: openSettings }, 'Open Stoa\'s settings') : null) : null,
    found ? (found.length
      ? h('div', { style: { marginTop: 8 } }, found.map(row => h('div', { key: row.folder, className: 'stoa-setrow' },
        h('span', { className: 'stoa-grow' }, h('span', { className: 'stoa-name', style: { display: 'block', overflowWrap: 'anywhere' } }, row.folder),
          h('span', { className: 'stoa-sub' }, plural(row.count, 'note', 'notes') + ', the newest from ' + row.newest)),
        h(Btn, { disabled: Boolean(busy), onClick: () => add(row.folder) }, 'Use this'))))
      : h('p', { className: 'stoa-sub', style: { margin: '8px 0 0' } }, 'Nothing in the usual places (Documents, Plaud, Obsidian, Notes). Paste the folder\'s path instead.')) : null,

    anything ? [h('div', { key: 'eyebrow', className: 'stoa-eyebrow', style: { marginTop: 16 } }, 'What Stoa reads now'),
      folders.map(row => h('div', { key: row.folder, className: 'stoa-setrow' },
        h(Lamp, { on: row.ok && row.count > 0 ? true : row.ok ? null : false }),
        h('span', { className: 'stoa-grow' }, h('span', { className: 'stoa-name', style: { display: 'block', overflowWrap: 'anywhere' } }, row.folder),
          h('span', { className: 'stoa-sub' }, row.message)),
        h(Btn, { kind: 'quiet', disabled: Boolean(busy), onClick: () => drop(row.folder) }, 'Remove'))),
      notes.granola || notes.fireflies ? h(Keys, { key: 'keys', setup, only: [notes.granola ? 'granola' : '', notes.fireflies ? 'fireflies' : ''].filter(Boolean) }) : null,
      connections.map(name => h('div', { key: 'c:' + name, className: 'stoa-setrow' },
        h(Lamp, { on: null }),
        h('span', { className: 'stoa-grow' }, h('span', { className: 'stoa-name', style: { display: 'block' } }, cap(name) + ', through Hermes'),
          h('span', { className: 'stoa-sub' }, 'On a notes sweep Hermes looks there with that connector\'s own tools. Stoa cannot see into it, so it shows no count.')),
        h(Btn, { kind: 'quiet', disabled: Boolean(busy), onClick: () => connect(connections.filter(other => other !== name)) }, 'Remove'))),
      !tool && folders.length < 8 ? h('div', { key: 'more', style: { marginTop: 8 } }, addRow()) : null,

      h('div', { key: 'waiting', className: 'stoa-notewait' },
        h('div', { className: 'stoa-sechead', style: { padding: '0 0 6px' } }, h('span', { className: 'stoa-eyebrow' }, 'What Stoa would pick up'),
          h('span', { className: 'stoa-sub' }, 'the last ' + plural(notes.days || 7, 'day', 'days') + ', not yet filed')),
        !looked ? h('div', { className: 'stoa-btns', style: { margin: 0 } }, h(Btn, { onClick: () => setLooked(true) }, 'See what is waiting'))
          : !waiting ? h('p', { className: 'stoa-sub', style: { margin: 0 } }, preview.error ? 'The notes could not be listed: ' + why(preview.error) : 'Looking…')
            : h('div', null,
              (waiting.problems || []).map(problem => h('p', { key: problem, style: { margin: '0 0 6px', color: 'var(--ui-red-text, var(--ui-red))' } }, problem)),
              waiting.notes.length ? [
                h('p', { key: 'sum', style: { margin: '0 0 6px' } }, plural(waiting.waiting, 'note', 'notes') + ' waiting, ' + (waiting.matched === waiting.notes.length && waiting.waiting === waiting.notes.length ? 'each' : waiting.matched) + ' matched to a record'
                  + (waiting.waiting > waiting.notes.length ? ' among the newest ' + waiting.notes.length : '') + '.'),
                waiting.notes.map(note => h('div', { key: note.id, className: 'stoa-noterow' },
                  h('span', { className: 'stoa-num' }, day(note.when)),
                  h('span', { className: 'stoa-grow', style: { minWidth: 0 } }, h('span', { className: 'stoa-name', style: { display: 'block', overflowWrap: 'anywhere' } }, note.title),
                    h('span', { className: 'stoa-sub' }, [where[note.source] || note.source, note.parts > 1 ? note.parts + ' files, read as one' : '', note.handed ? 'a PDF: Hermes reads it' : ''].filter(Boolean).join(' · '))),
                  h('span', { className: 'stoa-notematch', 'data-on': note.suggested.length ? '1' : '0' }, note.suggested.length
                    ? [h('b', { key: 'n' }, note.suggested[0].name), h('small', { key: 'w' }, note.suggested[0].why)]
                    : h('small', null, 'no record matched yet')))),
                h('p', { key: 'unmatched', className: 'stoa-sub', style: { margin: '8px 0 0' } }, 'A note with no match is still read: Hermes works out who it is about from what it says, and asks before adding anyone new.'),
                h('div', { key: 'go', className: 'stoa-btns' },
                  h(Btn, { kind: 'primary', title: 'Sends Hermes a line asking it to read and file the waiting notes. It proposes stage changes; it does not make them.', onClick: fileNow }, 'Have Hermes file them now'),
                  h(Btn, { kind: 'quiet', onClick: () => queryClient.invalidateQueries({ queryKey: ['stoa', 'notes-preview'] }) }, 'Look again'))]
                : h('p', { className: 'stoa-sub', style: { margin: 0 } }, 'Nothing is waiting. A new note shows here as soon as it is saved, and is gone once it is filed or skipped.'),
              h('p', { className: 'stoa-sub', style: { margin: '8px 0 0' } }, 'To have this happen without asking, switch on File meeting notes in the next step but one, “Let Hermes keep the desk current”.')))] : null)
}

/** A schedule in words where it is one of the plain kinds ("30 8 * * 1-5" is weekdays at 8:30); otherwise as Hermes shows it. */
const fileSize = bytes => (bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : bytes >= 1024 ? Math.round(bytes / 1024) + ' KB' : bytes + ' bytes')

/** The copies Hermes keeps of files dropped in the talk box: which are still there, when each goes, and removing them now. */
function HandedFiles() {
  const KEY = ['stoa', 'files']
  const query = useQuery({ queryKey: KEY, queryFn: () => rest('/files'), staleTime: 3000 })
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const data = query.data
  if (!data) return null
  const send = async (path, body, done) => {
    setBusy(true)
    try {
      const out = await rest(path, { method: 'POST', body })
      if (out && out.ok === false) host.notify({ kind: 'warning', message: out.error || 'That could not be done.' })
      else { queryClient.setQueryData(KEY, out); if (done) done(out) }
    } catch (error) {
      host.notifyError(error, 'Stoa could not do that')
    }
    setBusy(false)
    setSure(false)
  }
  const days = data.keep_days
  const choices = [[1, 'a day'], [7, '7 days'], [30, '30 days'], [0, 'never, I will remove them']].concat([1, 7, 30, 0].includes(days) ? [] : [[days, days + ' days']])
  const all = data.folders.reduce((sum, folder) => sum + folder.files, 0), others = all - data.files.length
  const where = data.folders.length ? data.folders[0].path : ''
  const removed = out => host.notify({ kind: out.left && out.left.length ? 'warning' : 'success',
    message: plural(out.removed_now, 'file', 'files') + ' removed.' + (out.left && out.left.length ? ' Left: ' + out.left.map(item => item.name + ' (' + item.why + ')').join('; ') + '.' : '') })
  return h('div', { style: { marginTop: 14, paddingTop: 12, borderTop: '1px dotted var(--ui-stroke-primary)' } },
    h('small', { className: 'stoa-eyebrow', style: { display: 'block', marginBottom: 6 } }, 'Files dropped in the talk box'),
    h('div', { className: 'stoa-sub', style: { overflowWrap: 'anywhere' } },
      'Hermes keeps its own copy of a file you drop here, on the computer it runs on' + (where ? ' (' + where + ')' : '') + ', and nothing of Hermes\'s clears it. Stoa removes the copies its talk box caused after ',
      h('select', { className: 'stoa-select', style: { height: 24, padding: '0 6px', margin: '0 2px' }, 'aria-label': 'Remove dropped files after', value: String(days), disabled: busy || !data.can_save,
        onChange: event => send('/files/keep', { days: Number(event.target.value) }) }, choices.map(item => h('option', { key: item[0], value: String(item[0]) }, item[1]))),
      data.can_save ? '.' : '. Change it in Stoa\'s settings.', ' Your own file, where you had it, is never touched.'),
    data.files.length
      ? h('div', { style: { marginTop: 8 } }, data.files.slice(0, 8).map(file => h('div', { key: file.id, className: 'stoa-setrow', style: { alignItems: 'baseline', justifyContent: 'space-between' } },
        h('span', { style: { overflowWrap: 'anywhere' } }, file.name),
        h('span', { className: 'stoa-sub', style: { whiteSpace: 'nowrap' } }, fileSize(file.bytes) + ' · ' + ago(file.at) + (file.changed ? ' · changed since, left alone'
          : file.days_left === null ? '' : file.days_left <= 0 ? ' · goes today' : ' · goes in ' + plural(file.days_left, 'day', 'days'))))),
      data.files.length > 8 ? h('div', { className: 'stoa-sub', style: { marginTop: 4 } }, 'and ' + (data.files.length - 8) + ' more') : null,
      h('div', { className: 'stoa-btns' },
        sure ? h(Btn, { disabled: busy, onClick: () => send('/files/remove', {}, removed) }, 'Yes, remove ' + (data.files.length === 1 ? 'it' : 'all ' + data.files.length))
          : h(Btn, { disabled: busy, onClick: () => setSure(true) }, data.files.length === 1 ? 'Remove it now' : 'Remove them now'),
        sure ? h(Btn, { kind: 'quiet', onClick: () => setSure(false) }, 'Keep them') : null),
      sure ? h('div', { className: 'stoa-sub', style: { marginTop: 6 } }, 'Hermes will not be able to read ' + (data.files.length === 1 ? 'it' : 'them') + ' again in the conversation ' + (data.files.length === 1 ? 'it was' : 'they were') + ' dropped in.') : null)
      : h('div', { className: 'stoa-sub', style: { marginTop: 6 } }, 'None are there now.' + (data.removed ? ' ' + plural(data.removed, 'copy has', 'copies have') + ' been removed so far.' : '')),
    others > 0 ? h('div', { className: 'stoa-sub', style: { marginTop: 6, overflowWrap: 'anywhere' } },
      plural(others, 'other file is', 'other files are') + ' in Hermes\'s folders (' + data.folders.filter(folder => folder.files).map(folder => folder.files + ' in ' + folder.name + ', ' + fileSize(folder.bytes)).join('; ')
      + ' in all): from other chats, or dropped here before Stoa kept a list. Stoa does not touch those. Clear them yourself if they should not stay.') : null,
    data.elsewhere ? h('div', { className: 'stoa-sub', style: { marginTop: 6 } },
      plural(data.elsewhere, 'file', 'files') + ' went where Stoa does not reach (this profile keeps attachments in each conversation\'s workspace), so ' + (data.elsewhere === 1 ? 'it is' : 'they are') + ' not on the list.') : null)
}

function scheduleWords(text) {
  const parts = String(text || '').trim().split(/\s+/)
  if (parts.length !== 5 || parts[2] !== '*' || parts[3] !== '*' || !/^\d+$/.test(parts[0]) || !/^\d+(,\d+)*$/.test(parts[1])) return String(text || '')
  const days = { '*': 'every day', '1-5': 'weekdays', '0': 'Sundays', '1': 'Mondays', '2': 'Tuesdays', '3': 'Wednesdays', '4': 'Thursdays', '5': 'Fridays', '6': 'Saturdays', '7': 'Sundays' }[parts[4]]
  if (!days) return String(text || '')
  const times = parts[1].split(',').map(hour => Number(hour) + ':' + parts[0].padStart(2, '0'))
  return days + ' at ' + (times.length > 1 ? times.slice(0, -1).join(', ') + ' and ' + times[times.length - 1] : times[0])
}

/** The jobs Hermes can run on a schedule for the desk, each with whether it is on, and what one may change by itself. */
function Automations({ setup }) {
  const next = stamp => { const d = new Date(stamp); return isNaN(d) ? '' : d.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) }
  if (STANDALONE) {
    return h('div', null,
      h('p', { className: 'stoa-sub', style: { margin: '0 0 8px' } }, 'Switch scheduled jobs on, pick when they run, and choose which model runs them from the Scheduled section in the left panel.'),
      h('div', { className: 'stoa-btns', style: { marginTop: 4 } }, h(Btn, { kind: 'primary', onClick: () => host.navigate('/cron') }, 'Open scheduled jobs')),
      h('div', { className: 'stoa-steplabel' }, 'What a scheduled job may change without asking'),
      h(Autonomy, { setup }))
  }
  return h('div', null,
    h('p', { className: 'stoa-sub', style: { margin: '0 0 4px' } }, 'Switch on… opens a chat with the command typed. Press Enter, and Hermes asks when it should run and where to report. That is all there is to it.'),
    (setup.automations || []).map(item => {
      const made = item.state === 'on' || item.state === 'paused'
      return h('div', { key: item.name, className: 'stoa-setrow' },
        h(Lamp, { on: item.state === 'on' ? true : item.state === 'unknown' ? null : false }),
        h('span', { className: 'stoa-grow' }, h('span', { className: 'stoa-name', style: { display: 'block' } }, item.title), h('span', { className: 'stoa-sub' }, item.description),
          made ? h('span', { className: 'stoa-stepstatus' }, [item.state === 'on' ? 'On' : 'Paused in Hermes', scheduleWords(item.schedule), item.state === 'on' && next(item.next) ? 'next ' + next(item.next) : ''].filter(Boolean).join(' · ')) : null),
        made ? h(Btn, { kind: 'quiet', title: 'Opens Hermes\'s scheduled jobs, where it is paused, changed or removed', onClick: () => host.navigate('/cron') }, 'Change…')
          : h(Btn, { title: 'Opens a chat with /blueprint stoa:' + item.name + ' typed. Nothing is switched on until you run it there.', onClick: () => typeInChat('/blueprint stoa:' + item.name) }, 'Switch on…'))
    }),
    h('div', { className: 'stoa-btns', style: { marginTop: 8 } }, h(Btn, { kind: 'quiet', onClick: () => host.navigate('/cron') }, 'See all of Hermes\'s scheduled jobs')),
    h('p', { className: 'stoa-sub', style: { margin: '8px 0 0' } }, 'The sweep of email, calls and Slack reads them through the tools Hermes itself is connected to. If it finds nothing, connect them under Capabilities.  ',
      h('button', { type: 'button', className: 'stoa-alink stoa-linkbtn', onClick: () => host.navigate('/capabilities') }, 'Open Capabilities')),
    h('div', { className: 'stoa-steplabel' }, 'What a scheduled job may change without asking'),
    h(Autonomy, { setup }))
}

function Setup({ state, go }) {
  const query = useQuery({ queryKey: ['stoa', 'setup'], queryFn: () => rest('/setup'), staleTime: 3000, refetchInterval: 15000 })
  const [busy, setBusy] = useState(false)
  const picker = useRef(null)
  const setup = query.data
  if (!setup) {
    if (!query.error) return h('p', { className: 'stoa-sub' }, 'Loading…')
    // Say what actually went wrong: this is the tab people open when something is wrong.
    return h('div', { className: 'stoa-box', style: { maxWidth: 720 } },
      h('div', { className: 'stoa-name' }, 'Setup is not answering'),
      h('p', { className: 'stoa-sub', style: { margin: '6px 0 0', overflowWrap: 'anywhere' } }, why(query.error)),
      h('p', { className: 'stoa-sub', style: { margin: '6px 0 0' } }, (STANDALONE ? 'The rest of the desk is not affected. If this stays, quit Stoa and open it again.' : 'The rest of the desk is not affected. If Stoa was just updated, restart the gateway (hermes gateway restart) and reload.')),
      h('div', { className: 'stoa-btns' }, h(Btn, { disabled: query.isFetching, onClick: () => query.refetch() }, query.isFetching ? 'Trying…' : 'Try again')))
  }
  const data = setup.data, sets = setup.playbook_sets
  const wait = promise => { setBusy(true); return Promise.resolve(promise).then(result => { setBusy(false); return result }) }
  const openFlow = flow => { if (go) go('flow', flow); $setupFlow.set(flow) }
  const draftPrompt = text => { if (go && go('draft', text) === true) return; $draft.set(text) }
  const runTour = (action, example) => wait(tour(action, example)).then(result => {
    if (result && (action === 'start' || action === 'leave') && go) go('tour', action)
    return result
  })
  const step = Object.fromEntries(setup.checklist.map(item => [item.id, item]))
  const rule = Object.fromEntries(setup.rules.map(item => [item.label, item.value]))
  const terms = state.playbook.terms
  const exportAll = () => wait(rest('/export').then(file => { download(file.filename, file.csv, 'text/csv'); host.notify({ kind: 'success', message: plural(file.rows, 'record', 'records') + ' exported.' }) })
    .catch(error => host.notifyError(error, 'Stoa could not export')))
  const ready = step.playbook.done && step.records.done
  const extraIds = STANDALONE ? ['keys', 'notes', 'sweep'] : ['keys', 'notes', 'slack', 'sweep']
  const extras = extraIds.filter(id => step[id] && step[id].done).length
  const label = text => h('div', { className: 'stoa-steplabel' }, text)
  return h('div', { className: 'stoa-setup2' },
    (setup.problems || []).length ? h('div', { className: 'stoa-box', style: { borderColor: 'var(--ui-orange)', marginBottom: 14 } },
      h('div', { className: 'stoa-name' }, 'Some of this could not be read'),
      setup.problems.map((line, index) => h('p', { key: index, className: 'stoa-sub', style: { margin: '4px 0 0', overflowWrap: 'anywhere' } }, line))) : null,
    h('div', { className: 'stoa-setintro' },
      h('h2', null, ready ? 'Your desk is set up' : 'Set up your desk'),
      h('p', null, ready ? 'The two things it needs are done. Everything under “Make it do more” is optional: ' + extras + ' of ' + extraIds.length + ' are on.'
        : 'Two steps make a working desk. The rest is optional and can wait.')),

    h('div', { className: 'stoa-setgroup' }, 'The two it needs'),
    h('div', { className: 'stoa-steps' },
      h(Step, { id: 'playbook', done: step.playbook.done, open: !step.playbook.done, title: 'Say what the desk is for', status: step.playbook.detail },
        h('div', { className: 'stoa-name', style: { fontSize: 14 } }, setup.playbook.shape_title || setup.playbook.title),
        h('div', { className: 'stoa-sub' }, setup.playbook.summary),
        h('div', { className: 'stoa-chain' }, sets.stages.join('  →  ')),
        setup.tour ? h('p', { className: 'stoa-sub', style: { margin: '6px 0 0' } }, 'Sample data is on show. Leave the tour (under “Your data” below) to set up your own desk.')
          : h('div', { className: 'stoa-btns', style: { marginTop: 4 } },
            step.playbook.done ? h(Btn, { kind: 'primary', onClick: () => openFlow({ mode: 'edit', step: 'stages' }) }, 'Edit stages')
              : h(Btn, { kind: 'primary', onClick: () => openFlow({ mode: state.fresh ? 'first' : 'edit', step: 'shape' }) }, 'Set it up'),
            step.playbook.done ? h(Btn, { onClick: () => openFlow({ mode: 'edit', step: 'shape' }) }, 'Change what it is for') : null,
            h(Btn, { kind: 'quiet', onClick: () => draftPrompt('Change my Stoa playbook: ') }, 'Ask Hermes for anything else (fields, drafts, timing)')),
        h('div', { className: 'stoa-facts', style: { marginTop: 12 } },
          [['The words', sets.words], ['A nudge is due after', sets.quiet.map(item => item.stage + ' ' + item.days + 'd').join(' · ')], ['Reasons for a loss', sets.lost_reasons.join(' · ')],
            ['Extra facts on a record', sets.fields.join(' · ') || 'none'], ['Hermes drafts when a record enters', sets.drafts.join(' · ') || 'nothing'],
            ['A lookup finds', sets.lookup === 'none' ? 'nothing (switched off)' : 'the ' + sets.lookup]].map(pair =>
            h('div', { key: pair[0], style: { gridColumn: '1 / -1' } }, h('small', { className: 'stoa-eyebrow' }, pair[0]), h('span', null, pair[1]))))),
      h(Step, { id: 'records', done: step.records.done, open: step.playbook.done && !step.records.done, title: 'Put your first ' + terms.deal + ' on it', status: step.records.detail },
        h('p', { className: 'stoa-sub', style: { margin: '0 0 8px' } }, 'Any of these works. Use whichever is closest to hand.'),
        h('div', { className: 'stoa-ways' },
          h('div', null, h('div', { className: 'stoa-name' }, 'Tell Hermes'), h('div', { className: 'stoa-sub' }, 'In the box at the foot of this page, in your own words.'),
            h('button', { type: 'button', className: 'stoa-sayline', style: { marginTop: 4 }, onClick: () => draftPrompt(SAY[0]) }, '“' + SAY[0] + '”')),
          h('div', null, h('div', { className: 'stoa-name' }, 'Bring a list'), h('div', { className: 'stoa-sub' }, 'A CSV from a spreadsheet or another CRM. Stoa shows what it would add, and nothing is written until you press Apply.'),
            h('input', { ref: picker, type: 'file', hidden: true, accept: '.csv,.tsv,text/csv', onChange: event => { takeFile(event.target.files[0], () => go && go('file')); event.target.value = '' } }),
            h('div', { className: 'stoa-btns', style: { marginTop: 6 } }, h(Btn, { disabled: Boolean(setup.tour), onClick: () => picker.current && picker.current.click() }, 'Choose a file…'), h('span', { className: 'stoa-sub', style: { alignSelf: 'center' } }, 'or drop one anywhere on the page'))),
          h('div', null, h('div', { className: 'stoa-name' }, 'Add one by hand'), h('div', { className: 'stoa-sub' }, 'A short form: a name is enough to start.'),
            h('div', { className: 'stoa-btns', style: { marginTop: 6 } }, h(Btn, { disabled: Boolean(setup.tour), onClick: () => go('add') }, '+  New ' + terms.deal))),
          h('div', null, h('div', { className: 'stoa-name' }, 'Or look around first'), h('div', { className: 'stoa-sub' }, setup.tour ? cap(setup.tour.title) + ' is on show. Your own desk is untouched.' : 'A full pipeline of made-up people, in a file of its own. Your desk is untouched.'),
            h('div', { className: 'stoa-btns', style: { marginTop: 6 } }, setup.tour ? h(Btn, { kind: 'primary', disabled: busy, onClick: () => runTour('leave') }, 'Leave the tour')
              : setup.examples.map(example => h(Btn, { key: example.id, disabled: busy, onClick: () => runTour('start', example.id) }, sampleName(example)))))))),

    h('div', { className: 'stoa-setgroup' }, 'Make it do more', h('span', null, 'each one is optional')),
    h('div', { className: 'stoa-steps' },
      h(Step, { id: 'keys', optional: true, done: step.keys.done, title: 'Find companies and fill in people', status: step.keys.detail },
        h('p', { className: 'stoa-sub', style: { margin: '0 0 4px' } }, 'Two outside services, each with a key. Hermes keeps your keys and Stoa only reads them: Add key opens Hermes\'s settings for Stoa, where you paste the key and press Save. Then come back and press Test.'),
        h(Keys, { setup, only: ['exa', 'pdl'] })),
      h(Step, { id: 'notes', optional: true, done: step.notes.done, title: 'Bring in your call notes', status: step.notes.detail },
        h(NotesSources, { setup })),
      !STANDALONE ? h(Step, { id: 'slack', optional: true, done: step.slack.done, title: 'Work from Slack', status: step.slack.detail },
        setup.slack ? h('div', null,
          h('p', { style: { margin: '0 0 6px' } }, 'In Slack, type ', h('code', { className: 'stoa-code' }, '!gtm'), ' for the board, ', h('code', { className: 'stoa-code' }, '!gtm today'), ' for what needs you, or ', h('code', { className: 'stoa-code' }, '!gtm'), ' and a name for that record\'s card. The buttons on a card move it at once.'),
          h('div', { className: 'stoa-facts', style: { marginTop: 8 } },
            [['Where the desk answers', rule['Where the desk answers']], ['Who may press a button', rule['Who may press a Slack button']]].map(pair =>
              h('div', { key: pair[0], style: { gridColumn: '1 / -1' } }, h('small', { className: 'stoa-eyebrow' }, pair[0]), h('span', null, pair[1])))),
          h('div', { className: 'stoa-btns' }, h(Btn, { onClick: openSettings }, 'Change either in Stoa\'s settings')),
          h('p', { className: 'stoa-sub', style: { margin: '8px 0 0' } }, 'Both settings take Slack\'s own ids. For a person: open their profile in Slack, press the three dots, and choose Copy member ID. For a channel: open the channel\'s details and copy the Channel ID at the bottom.'))
          : h('div', null,
            h('p', { style: { margin: '0 0 6px' } }, 'Open Messaging, choose Slack and follow its steps. When Hermes is in your Slack there is nothing more to do here: typing ', h('code', { className: 'stoa-code' }, '!gtm'), ' in Slack shows the board.'),
            h('div', { className: 'stoa-btns' }, h(Btn, { kind: 'primary', onClick: () => host.navigate('/messaging') }, 'Open Messaging')),
            setup.slack === false ? h('p', { className: 'stoa-sub', style: { margin: '8px 0 0' } }, 'Just connected it and this still says no? Restart Hermes once (hermes gateway restart) so Stoa\'s buttons are wired to Slack.') : null)) : null,
      h(Step, { id: 'sweep', optional: true, done: step.sweep.done, title: 'Let Hermes keep the desk current', status: step.sweep.detail },
        h(Automations, { setup }))),

    h('div', { className: 'stoa-setgroup' }, 'Your desk', h('span', null, 'change these whenever you like')),
    h('div', { className: 'stoa-steps' },
      h(Step, { id: 'name', plain: true, title: 'The name at the head of the page', status: state.sign && state.sign.text ? state.sign.text : 'The stoa, with no name on it' }, h(NameBox, { state })),
      setup.tour ? null : h(Step, { id: 'pipes', plain: true, title: 'Pipelines', status: (state.pipelines || []).length > 1 ? (state.pipelines || []).length + ' side by side' : 'One. Add another to keep, say, your own sales apart from client work.' },
        h(Pipelines, { state, setup, go })),
      h(Step, { id: 'rules', plain: true, title: 'The rules the desk keeps', status: 'Where it answers, what it may read and write, paid lookups' },
        setup.rules.filter(item => !item.own).map(item => h('div', { key: item.label, className: 'stoa-setrow', style: { display: 'block' } },
          h('small', { className: 'stoa-eyebrow', style: { display: 'block' } }, item.label), h('span', { style: { overflowWrap: 'anywhere' } }, item.value))),
        !STANDALONE ? h('div', { className: 'stoa-btns' }, h(Btn, { onClick: openSettings }, 'Change them in Stoa\'s settings')) : null),
      h(Step, { id: 'data', plain: true, title: 'Your data', status: (data.records ? plural(data.records, 'record', 'records') : 'Nothing on the desk yet') + (setup.tour ? ' · sample data is on show' : '') },
        h('div', { className: 'stoa-facts', style: { marginTop: 0, paddingTop: 0, borderTop: 0 } },
          [['Open', data.open], ['Won', data.won], ['Lost', data.lost], ['Log entries', data.activities], ['Market maps', data.maps], ['Lists waiting', data.lists_waiting],
            ['Changes on the ledger', data.ledger], ['Taken off the desk', data.archived]].map(pair =>
            h('div', { key: pair[0] }, h('small', { className: 'stoa-eyebrow' }, pair[0]), h('span', null, String(pair[1]))))),
        h('div', { className: 'stoa-sub', style: { marginTop: 10, overflowWrap: 'anywhere' } }, 'One file on the computer Hermes runs on: ' + data.path),
        h('div', { className: 'stoa-sub', style: { marginTop: 4, overflowWrap: 'anywhere' } }, data.backups && data.backups.count
          ? 'A copy is kept each day, the last fourteen: ' + plural(data.backups.count, 'copy', 'copies') + ' so far, the newest from ' + data.backups.newest + ', in ' + data.backups.folder + '.'
          : 'A copy of the file is kept each day once there is something on the desk, the last fourteen, in a backups folder beside it.'),
        h('div', { className: 'stoa-btns' }, h(Btn, { disabled: busy, onClick: exportAll }, setup.tour ? 'Export the sample data as CSV' : 'Export everything as CSV'),
          setup.tour ? h(Btn, { kind: 'primary', disabled: busy, onClick: () => runTour('leave') }, 'Leave the tour') : null),
        STANDALONE ? null : h(HandedFiles),
        STANDALONE ? null : h(TakenOff),
        data.samples && !setup.tour ? h('div', { style: { marginTop: 10 } },
          h('div', { className: 'stoa-sub' }, plural(data.samples, 'sample record is', 'sample records are') + ' mixed into your own desk (an earlier version of Stoa put them there).'),
          h('div', { className: 'stoa-btns', style: { marginTop: 6 } }, h(Btn, { disabled: busy, onClick: () => wait(tour('tidy')) }, 'Remove them from my desk'))) : null),
      h(Step, { id: 'howto', plain: true, title: 'How to work the desk', status: 'Things to say, press and type' },
        h('div', { className: 'stoa-cols', style: { gap: 22 } },
          h('div', null, h('div', { className: 'stoa-name' }, 'Say it'), h('div', { className: 'stoa-sub', style: { marginBottom: 6 } }, 'Press one to put it in the box below.'),
            SAY.map(line => h('button', { type: 'button', key: line, className: 'stoa-sayline', onClick: () => draftPrompt(line.replace(/ \(then.*\)$/, '')) }, '“' + line + '”'))),
          h('div', null, h('div', { className: 'stoa-name', style: { marginBottom: 6 } }, 'Or do it by hand'), BY_HAND.map(line => h('p', { key: line, className: 'stoa-tip' }, line))),
          h('div', null, h('div', { className: 'stoa-name' }, 'Or type it'), h('div', { className: 'stoa-sub', style: { marginBottom: 6 } }, STANDALONE ? 'Shortcuts in the chat box, or from anywhere on your Mac.' : 'In a chat. Typed in the box below, a command opens one.'),
            (STANDALONE ? TYPED_STANDALONE : TYPED).map(pair => h('p', { key: pair[0], className: 'stoa-tip' }, h('code', null, pair[0]), '  ' + pair[1]))))),
      h(Step, { id: 'always', plain: true, title: 'What the desk always does, and what your playbook decides', status: 'The parts that never change, and the parts that are yours' },
        h('div', { className: 'stoa-cols', style: { gap: 22 } },
          h('div', null, h('div', { className: 'stoa-name', style: { marginBottom: 6 } }, 'Always, whatever you sell'), ALWAYS.map(line => h('p', { key: line, className: 'stoa-tip' }, line))),
          h('div', null, h('div', { className: 'stoa-name', style: { marginBottom: 6 } }, 'Decided by your playbook'),
            [['What a record is called', sets.words], ['The stages', sets.stages.join(' → ')], ['How long before a nudge is due', 'per stage, ' + Math.min(...sets.quiet.map(item => item.days)) + ' to ' + Math.max(...sets.quiet.map(item => item.days)) + ' days'],
              ['Why records are lost', sets.lost_reasons.length + ' reasons to pick from'], ['The extra facts worth keeping', sets.fields.length ? sets.fields.join(', ') : 'none'],
              ['What Hermes writes at each stage', sets.drafts.length ? plural(sets.drafts.length, 'stage has', 'stages have') + ' a draft' : 'nothing yet']].map(pair =>
              h('p', { key: pair[0], className: 'stoa-tip' }, h('b', null, pair[0] + ': '), pair[1])))))),
    h('div', { className: 'stoa-sub', style: { textAlign: 'center', padding: '16px 0 4px' } }, 'Stoa ' + setup.version))
}
