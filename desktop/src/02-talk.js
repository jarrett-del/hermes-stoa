// -- a command typed on the page ----------------------------------------------------------------------
// A line that starts with "/" is a Hermes command (/blueprint, /gtm today). The app's own chat box runs those. The
// desk's talk box cannot: it hands every line to the agent as words, where "/blueprint" means nothing. So a command
// is taken to a new chat, typed there and left for the person to send.
const isCommand = line => /^\/[a-z][\w:-]*(\s|$)/i.test(String(line || '').trim())      // "/gtm today" is one; "/Users/me/list.csv" is a path

async function typeInChat(line) {
  const composer = host.composer
  const pause = ms => new Promise(done => setTimeout(done, ms))
  try {
    if (composer && typeof composer.setDraft === 'function' && typeof host.newChat === 'function') {
      host.newChat()
      for (let tries = 0; tries < 24; tries++) {
        await pause(125)
        if (await composer.setDraft('new', line)) {
          if (typeof composer.focus === 'function') composer.focus('new')
          host.notify({ kind: 'info', message: 'Commands run in a chat, so here is one with ' + line + ' typed. Press Enter to run it.' })
          return true
        }
      }
    }
  } catch { /* an app without these: say how instead */ }
  let copied = false
  try { await navigator.clipboard.writeText(line); copied = true } catch { /* no clipboard here */ }
  host.notify({ kind: 'info', message: copied ? 'Copied ' + line + '. Commands run in a chat: open a new one and paste it there.'
    : 'Commands run in a chat: open a new one and type ' + line + ' there.' })
  return false
}

// -- talking to the desk from its own page -------------------------------------------------------
// The page has no conversation beside it, so it keeps one of its own: an ordinary session named
// "Stoa desk", made and resumed through the gateway the way the app makes any session, and listed
// in the sidebar like any other. What is typed (or dictated) into the dock at the foot of the page
// is submitted to it, and the reply is read off the gateway's event stream (see register) and
// shown above the dock.
const $talk = atom({ busy: false, open: false, turns: [] })
const $attached = atom([]) // files waiting to go with the next message: { name, text } for a small text file, { name, file, image } for anything else
// The page keeps two conversations of its own. The desk's is the talk box: what you say, and what the buttons on a
// record ask for. The map's is research: starting a map, growing it, filling it in. They are kept apart so each can
// run on the model that suits it (a small one is plenty for "what needs me today"; finding and checking companies
// wants the strongest) and so neither has to re-read the other's history at every step.
// `key` is where each is kept in the page's storage; `left` is the conversation New conversation walked away from,
// until the next one exists.
const LANES = {
  desk: { key: 'talk', title: 'Stoa desk', name: 'The desk\'s conversation', where: 'under the talk box' },
  maps: { key: 'research', title: 'Stoa map research', name: 'Map research', where: 'beside Map facts' }
}
const sessions = { desk: { runtime: '', stored: '', primed: false, left: '' }, maps: { runtime: '', stored: '', primed: false, left: '' } }
const talking = { turn: 0, lane: 'desk', unseen: [] }      // the turn in flight, which conversation it went to, and answers made with no model
// What the desk answered by itself (instant.py) never went to Hermes. It goes with the next message that does, so a
// follow-up ("draft a nudge to the first one") has the list it points at. Only the last few, and not too long.
const UNSEEN_MOST = 3, UNSEEN_CHARS = 2400
function unseenLines() {
  const kept = talking.unseen.slice(-UNSEEN_MOST)
  talking.unseen = []
  if (!kept.length) return ''
  let text = kept.map(one => 'Asked: ' + one.you + '\nAnswered from the desk: ' + one.text).join('\n\n')
  if (text.length > UNSEEN_CHARS) text = text.slice(text.length - UNSEEN_CHARS)
  return '(Before this, in the talk box, the desk answered by itself, without you. The person has seen it:\n' + text + ')\n\n'
}
const setTalk = patch => $talk.set({ ...$talk.get(), ...patch })
const kept = lane => (storage && storage.get(LANES[lane].key, {})) || {}
const keep = (lane, patch) => { if (storage) storage.set(LANES[lane].key, { ...kept(lane), ...patch }) }
// The model each conversation runs on. A conversation in Hermes keeps the model it began with, so the page keeps the
// person's pick on this computer and gives it to the conversation: the one it has, and any it starts afterwards.
// A pick is { model, provider }, or null for whatever Hermes's own default is; the map's research does not follow the
// desk's, so a cheap model picked for the talk box never does the market research. `asking` holds a pick Hermes
// wants a second yes for, with Hermes's own words for why.
const $model = atom({ desk: null, maps: null, asking: null })
const setModel = patch => $model.set({ ...$model.get(), ...patch })

const newId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16)))

/** Whether the page has that conversation in hand: open now, or kept from an earlier visit. */
const hasTalk = (lane = 'desk') => Boolean(sessions[lane].runtime || sessions[lane].stored || kept(lane).stored)

/** Put a conversation on a model, the way the app's own picker does (`config.set model "<model> --provider <id> --session"`,
    the one form the app turns into a change to that conversation alone; a bare "reset" is refused, seen on a real run). */
async function modelTo(sessionId, pick, sure) {
  const result = await host.request('config.set', { key: 'model', session_id: sessionId, value: pick.model + ' --provider ' + pick.provider + ' --session', ...(sure ? { confirm_expensive_model: true } : {}) })
  if (pick.effort && !(result && result.confirm_required)) await effortTo(sessionId, pick.effort)
  return result || {}
}

/** How hard a conversation thinks, set the way the app's own menu sets it (`config.set reasoning <level>` for that
    conversation). A level Hermes will not take for the model is said, and the model pick stands. */
async function effortTo(sessionId, effort) {
  try { await host.request('config.set', { key: 'reasoning', session_id: sessionId, value: effort }) } catch (error) {
    host.notify({ kind: 'warning', message: 'Hermes did not set thinking to ' + effort + ': ' + why(error) })
  }
}

/** The person changed the thinking level on a row of the model menu. On the model in use it changes only that; on
    another row it is a pick of that model at that level. */
async function pickEffort(row, effort, lane = 'desk') {
  const now = $model.get()[lane]
  if (!row.isActive || !now || now.model !== row.model || now.provider !== row.provider) return pickModel({ model: row.model, provider: row.provider, effort }, false, null, lane)
  if ($talk.get().busy) { host.notify({ kind: 'info', message: 'Hermes is still on the last thing. Change it when it has answered.' }); return false }
  const pick = { ...now, effort }
  if (hasTalk(lane)) await effortTo(await talkOpen(true, lane), effort)
  keep(lane, { model: pick })
  setModel({ [lane]: pick })
  return true
}

/** The person picked a model for one of the page's conversations. Kept for later ones; the one in hand is switched
    now. `pick` null is "Hermes's default": nothing is kept, and the conversation in hand goes to `usual`, the
    profile's own model. */
async function pickModel(pick, sure, usual, lane = 'desk') {
  if ($talk.get().busy) { host.notify({ kind: 'info', message: 'Hermes is still on the last thing. Change the model when it has answered.' }); return false }
  const target = pick || usual
  try {
    if (hasTalk(lane) && target && target.model && target.provider) {
      const result = await modelTo(await talkOpen(true, lane), target, sure)
      if (result.confirm_required) { setModel({ asking: { lane, pick, usual, message: String(result.confirm_message || 'Hermes asks you to confirm this model.') } }); return true }
      if (result.warning) host.notify({ kind: 'warning', message: String(result.warning) })
    }
    keep(lane, { model: pick })
    setModel({ [lane]: pick, asking: null })
    host.notify({ kind: 'success', message: LANES[lane].name + (pick ? ' now runs on ' + pick.model + '.' : ' is back on Hermes\'s default model.') })
    return true
  } catch (error) {
    host.notifyError(error, 'Hermes could not change the model')
    return false
  }
}

/** Leave a conversation and begin another with the next thing sent to it. The old one stays in the sidebar. */
function freshTalk(lane = 'desk') {
  if ($talk.get().busy) return host.notify({ kind: 'info', message: 'Hermes is still on the last thing. Start a new conversation when it has answered.' })
  const session = sessions[lane]
  const left = session.stored || kept(lane).stored || session.left || ''
  Object.assign(session, { runtime: '', stored: '', primed: false, left })
  keep(lane, { stored: '', left })
  if (lane === 'desk') { $talk.set({ busy: false, open: false, turns: [] }); talking.unseen = [] }
  host.notify({ kind: 'success', message: lane === 'desk' ? 'The next thing you say starts a new conversation. The old one is still in the sidebar.'
    : 'The next thing you ask of a map starts a new research conversation. The old one is still in the sidebar.' })
}
const PRIME = 'This conversation is the talk box on the Stoa desk page. Act on the Stoa desk with the gtm tools, and answer in a few '
  + 'short lines: the page already shows the pipeline. What is said here is for the desk: do not also write it to another system '
  + '(a spreadsheet, another CRM, email) unless asked to. A message may start with what is on screen, in brackets: when it says "this" or '
  + '"here", that is what it means; it is for you to read, not to repeat.\n\n'
const PRIME_MAPS = 'This conversation is the Stoa page\'s research on market maps. Each request names the map it is about. Do the research with '
  + 'your web tools and gtm_market, record what you find on that map with its source, and answer in a few short lines: the page '
  + 'already shows the map. Never guess a fact; leave out what no source says.\n\n'

// What the person has in front of them: the page notes it each time it draws (the tab, and the record, group or
// company that is open), so a message typed on the desk carries it and "this" means something to the agent.
let seen = null
// What each place is called on the page, for the line that tells the agent what is on screen. They are the names the
// person reads down the side: an agent told "the Dashboard tab" sent people to a place the page no longer has.
const TAB_WORDS = { today: 'Today', market: 'GTM', pipeline: 'Pipeline', reports: 'Insights', database: 'the Directory', activity: 'Activity, under Today', cash: 'Cash', setup: 'Setup' }
const marketTabLabel = shape => (shape === 'roles' ? 'Sourcing' : 'GTM')
function onScreen() {
  if (!seen) return ''
  const page = seen, bits = [TAB_WORDS[page.tab] || page.tab]
  const pipes = page.pipelines || []
  const pipe = pipes.length > 1 ? ((pipes.find(one => one.id === page.pipeline) || {}).name || '') : ''
  if (page.tab === 'market') bits.push(...gtmLooking(page.market))
  else if (pipe) bits.push('the pipeline showing is “' + pipe + '”')
  if (page.open && page.paged) bits.push('the ' + page.open.kind + ' open is “' + (page.record || page.open.id) + '”' + (page.open.kind === 'record' ? ' (id ' + page.open.id + ')' : ''))
  else if (page.inspected) bits.push('the record open is “' + (page.inspectedName || page.inspected) + '” (id ' + page.inspected + ')')
  return bits.join('; ')
}

/** Change the turn being answered, which is always the last one. */
function setTurn(patch) {
  const talk = $talk.get()
  if (!talk.turns.length) return
  const turns = talk.turns.slice()
  const last = turns[turns.length - 1]
  turns[turns.length - 1] = { ...last, ...(typeof patch === 'function' ? patch(last) : patch) }
  $talk.set({ ...talk, turns })
}

async function talkOpen(bare, lane = 'desk') {
  const session = sessions[lane]
  if (session.runtime) return session.runtime
  const stored = session.stored || kept(lane).stored || ''
  if (!session.left) session.left = kept(lane).left || ''      // a reload between leaving one and starting the next
  // A new conversation begins on the pick. If Hermes will not take it (the model is gone, the key was removed) the
  // conversation still opens, on Hermes's default, and says so. `bare` is the picker opening the conversation to
  // set a model on it itself.
  const refused = (pick, error) => host.notify({ kind: 'warning', message: 'Hermes could not use ' + pick.model + ' (' + why(error) + '), so this is on its default model. Pick another ' + LANES[lane].where + '.' })
  if (stored) {
    try {
      const resumed = await host.request('session.resume', { session_id: stored, omit_messages: true })
      if (resumed && resumed.session_id) {
        // Nothing is set here. Hermes keeps a conversation's model with the conversation (it survives a restart), and
        // setting it again on every visit would push a long conversation onto another model without the warning
        // Hermes gives for that. A pick reaches a conversation when it is made, and when one is created.
        Object.assign(session, { runtime: resumed.session_id, stored, primed: true })
        return session.runtime
      }
    } catch { /* that conversation is gone: start another */ }
  }
  // A title is a conversation's identity in Hermes: asking for a new one called "Stoa desk" while one of that name
  // exists hands back the one that exists (seen on a real run). So the first carries the plain title and one begun
  // with New conversation carries the day and time, to the second if the minute is taken. The pick rides on the
  // request, so the conversation begins on that model; if Hermes will not have it, it begins on the default.
  const pick = bare ? null : $model.get()[lane]
  const left = session.left
  const stamp = seconds => new Date().toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}) })
  const create = async seconds => {
    const ask = { title: left ? LANES[lane].title + ' · ' + stamp(seconds) : LANES[lane].title, request_id: newId() }
    try {
      return await host.request('session.create', pick ? { ...ask, model: pick.model, provider: pick.provider, ...(pick.effort ? { reasoning_effort: pick.effort } : {}) } : ask)
    } catch (error) {
      if (!pick) throw error
      refused(pick, error)
      return host.request('session.create', ask)
    }
  }
  const same = made => Boolean(left) && Boolean(made) && [made.stored_session_id, made.session_id].includes(left)
  let made = await create(false)
  if (same(made)) made = await create(true)
  if (same(made)) throw new Error('Hermes handed back the conversation you just left instead of a new one')
  const runtime = (made && made.session_id) || ''
  if (!runtime) throw new Error('Hermes did not open a conversation')
  Object.assign(session, { runtime, stored: made.stored_session_id || runtime, primed: false, left: '' })
  keep(lane, { stored: session.stored, left: '' })
  return runtime
}

const readAsDataUrl = file => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result || ''))
  reader.onerror = () => reject(reader.error || new Error('the browser could not read ' + file.name))
  reader.readAsDataURL(file)
})

/** Hand files to Hermes the way the app's own chat box does, before the message that goes with them: an image is
    staged with `image.attach_bytes`, anything else is put in the conversation's workspace (`file.attach`) and comes
    back as a reference that goes at the head of the message, where Hermes's own file tools read it. Returns those
    references, and the pictures to name on the message itself: the gateway the Webapp and Desktop app talk to only
    stages a picture and answers with its path and type, and the message must then carry them (seen on a real run:
    without that the model is told nothing of the picture). An older gateway queues the picture itself and answers
    with no type, and then there is nothing to carry. */
// Hermes keeps its own copy of a file it is handed, and nothing of Hermes's clears it. The page tells the backend
// the path Hermes gave back, so the copy is on Stoa's list and goes after the days set (Setup, Your data).
const noteHanded = (path, name) => { if (path) rest('/files/handed', { method: 'POST', body: { path: String(path), name, lane: talking.lane } }).catch(() => {}) }

async function handOver(sessionId, files) {
  const refs = [], pictures = []
  for (const item of files) {
    setTurn({ note: 'Handing ' + item.name + ' to Hermes…' })
    const url = await readAsDataUrl(item.file)
    if (item.image) {
      const got = await host.request('image.attach_bytes', { session_id: sessionId, content_base64: url.replace(/^data:[^,]*,/, ''), filename: item.name }, 120000)
      if (!got || got.attached === false) throw new Error((got && got.message) || 'Hermes did not take ' + item.name)
      if (got.path && got.mime) pictures.push({ path: String(got.path), mime: String(got.mime) })
      noteHanded(got.path, item.name)
    } else {
      const got = await host.request('file.attach', { session_id: sessionId, data_url: url, name: item.name }, 120000)
      if (!got || !got.ref_text) throw new Error((got && got.message) || 'Hermes did not take ' + item.name)
      refs.push(got.ref_text)
      noteHanded(got.path, item.name)
    }
  }
  return { refs, pictures }
}

const isNoModel = error => Boolean(error && (error.code === 'no_model' || (error.body && error.body.code === 'no_model')
  || (error.status === 409 && /no model/i.test(String(error.detail || error.message || '')))))

/** Send a line to one of the page's conversations: the desk's, or (lane 'maps') the map's research. `file` is one
    file or several: a small text file rides in the message itself, anything else is handed to Hermes first. */
async function say(text, file, lane = 'desk', fromBox = false, toModel = false) {
  const line = String(text || '').trim()
  const files = [].concat(file || []).filter(Boolean)
  if ((!line && !files.length) || $talk.get().busy) return { ok: false }
  // A standing question ("What needs me today?") is answered from the desk, with no model (instant.py). Anything else,
  // anything with a file, and "Ask Hermes instead" go to Hermes as before.
  if (lane === 'desk' && !files.length && !toModel && line.length < 80) {
    setTalk({ busy: true })
    const quick = await rest('/instant', { method: 'POST', body: { text: line } }).catch(() => null)
    setTalk({ busy: false })
    if (quick && quick.kind) {
      ++talking.turn
      talking.unseen.push({ you: line, text: quick.text })
      $talk.set({ busy: false, open: true, turns: $talk.get().turns.slice(-7).concat([{ you: line, file: '', lane, reply: quick.text, note: '', error: '', instant: quick.said || 'No model used' }]) })
      return { ok: true }
    }
  }
  const turn = ++talking.turn
  talking.lane = lane
  const session = sessions[lane]
  const shown = line || (files.length === 1 ? 'Here is ' + files[0].name + '.' : 'Here are ' + files.length + ' files.')
  const typed = files.filter(item => typeof item.text === 'string').reduce((all, item) => all + '\n\nAttached file "' + item.name + '":\n```\n' + item.text + '\n```', shown)
  const whole = files.filter(item => item.file)
  const here = onScreen()
  const held = lane === 'desk' ? talking.unseen.slice() : []
  const before = lane === 'desk' ? unseenLines() : ''
  const sent = before + (here ? '(On screen on the Stoa page: ' + here + '.)\n\n' + typed : typed)
  $talk.set({ busy: true, open: true,
    turns: $talk.get().turns.slice(-7).concat([{ you: shown, file: files.map(item => item.name).join(', '), lane, reply: '', note: 'Sending…', error: '' }]) })
  let reached = false      // whether Hermes took the message: until it has, a failure gives the words and the files back
  const submit = async () => {
    const id = await talkOpen(false, lane)
    const { refs, pictures } = whole.length ? await handOver(id, whole) : { refs: [], pictures: [] }
    const body = [refs.join('\n'), sent].filter(Boolean).join('\n\n')      // the same order the app's chat box uses: references, then the words
    await host.request('prompt.submit', { session_id: id, text: session.primed ? body : (lane === 'maps' ? PRIME_MAPS : PRIME) + body, ...(pictures.length ? { attachments: pictures } : {}) })
    session.primed = true
    reached = true
  }
  try {
    try {
      await submit()
    } catch (first) {
      if (!session.runtime || isNoModel(first)) throw first
      session.runtime = '' // the gateway let the idle session go: resume it (or start another) and send once more
      await submit()
    }
    if (talking.turn === turn && $talk.get().busy) setTurn(last => (last.reply ? {} : { note: lane === 'maps' ? 'Hermes is researching…' : 'Hermes is working on it…' }))
    setTimeout(() => {
      if (talking.turn !== turn || !$talk.get().busy) return
      setTalk({ busy: false })
      setTurn({ note: 'Still working. Open the conversation to follow it; the desk updates when it is done.' })
    }, 180000)
    return { ok: true }
  } catch (error) {
    setTalk({ busy: false })
    const noModel = isNoModel(error)
    const back = !reached && lane === 'desk' && (files.length > 0 || fromBox)
    const said = String((error && (error.detail || error.message)) || error).trim()
    const suffix = (/[.!?]$/.test(said) ? '' : '.') + (back ? (files.length ? ' Your words and files are back in the box.' : ' Your words are back in the box.') : '')
    setTurn({ note: '', code: noModel ? 'no_model' : '', error: (noModel ? said : 'Hermes could not take that: ' + said) + suffix })
    if (!reached && held.length) talking.unseen = held.concat(talking.unseen)      // still unseen: they go with the next one
    if (back) {      // typed words and picked files are a person's work: a failed hand-over does not throw them away
      if (files.length && !$attached.get().length) $attached.set(files)
      if (line) $draft.set(line)
    }
    return { ok: false, code: noModel ? 'no_model' : 'error', error }
  }
}

/** Open, in the app's own chat, the conversation the last thing on the sheet went to. */
function openTalk() {
  const turns = $talk.get().turns
  const lane = (turns.length && turns[turns.length - 1].lane) || 'desk'
  const stored = sessions[lane].stored || kept(lane).stored
  if (stored) Promise.resolve(host.openSession(stored)).catch(() => {})
  else host.notify({ kind: 'info', message: 'Say something to the desk first; the conversation starts then.' })
}

// A file handed to the desk. A CSV is read by the desk itself and comes back as a review, with no
// model in between. A small text file rides along in the next message. Anything else (a PDF, a Word
// file, a spreadsheet, a picture) waits by the box and is handed to Hermes with the next message, the
// way the app's own chat box hands one over, so Hermes reads it with its own tools.
const LIST_FILE = /\.(csv|tsv)$/i
const TEXT_FILE = /\.(txt|md|markdown|json|vcf|log|ya?ml)$/i
const IMAGE_FILE = /\.(png|jpe?g|gif|webp)$/i      // what Hermes takes as a picture to look at; any other picture goes as a file
const MAX_FILES = 6
const MAX_FILE_BYTES = 25 * 1024 * 1024               // Hermes's own limit for a picture sent as bytes; kept for every file, so the box stays quick

async function takeFile(file) {
  if (!file) return
  try {
    if (LIST_FILE.test(file.name)) {
      if (file.size > 2e6) return host.notify({ kind: 'warning', message: 'That list is over 2 MB. Send it in parts.' })
      const text = await file.text()
      const result = await rest('/intake', { method: 'POST', body: { name: file.name, text } })
      refresh()
      if ((result.needs_mapping || result.unread) && typeof window.__stoaCsvMap === 'function') {
        return window.__stoaCsvMap({
          name: file.name,
          text,
          result,
          onDone: next => {
            refresh()
            host.notify({ kind: next && next.waiting ? 'success' : 'info', message: (next && next.headline) || 'Mapped and queued for review.' })
            const page = document.querySelector('.stoa-page')
            if (next && next.waiting) $tab.set('today')
            if (next && next.waiting && page) page.scrollTo({ top: 0, behavior: 'smooth' })
          },
        })
      }
      if (result.unread) { // the desk could not tell which column is the name: Hermes reads it, and asks if it cannot tell either
        if (text.length > 60000) return host.notify({ kind: 'info', message: 'Stoa could not tell which column of ' + file.name + ' holds the name. It is too long for the box here: press "Open the conversation" and drop it there.' })
        host.notify({ kind: 'info', message: result.headline })
        return say('Stoa could not tell which column of this list holds the name. Read it, work out which column is which, and put it on the desk as a list for my review. If you cannot tell, ask me.', { name: file.name, text })
      }
      host.notify({ kind: result.waiting ? 'success' : 'info', message: result.headline })
      const page = document.querySelector('.stoa-page')
      if (result.waiting) $tab.set('today') // where everything waiting for a yes or a no is
      if (result.waiting && page) page.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    const waiting = $attached.get()
    if (waiting.length >= MAX_FILES) return host.notify({ kind: 'info', message: 'That is ' + MAX_FILES + ' files already. Send these, then add more.' })
    if (waiting.some(item => item.name === file.name)) return host.notify({ kind: 'info', message: 'A file called ' + file.name + ' is already waiting by the box.' })
    if ((TEXT_FILE.test(file.name) || String(file.type || '').startsWith('text/')) && file.size <= 60000) {
      $attached.set(waiting.concat([{ name: file.name, text: await file.text() }]))
      return
    }
    if (!file.size) return host.notify({ kind: 'info', message: file.name + ' is empty.' })
    if (file.size > MAX_FILE_BYTES) return host.notify({ kind: 'warning', message: file.name + ' is over 25 MB, which is more than the box here hands over. Press "Open the conversation" and drop it there.' })
    $attached.set(waiting.concat([{ name: file.name, file, image: IMAGE_FILE.test(file.name) && String(file.type || '').startsWith('image/') }]))
  } catch (error) {
    host.notifyError(error, 'Stoa could not read that file')
  }
}
