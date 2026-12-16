// -- the dock at the foot of the page: say it, dictate it, or hand it a file ------------------------
const ICON = {
  clip: 'M21.4 11.1l-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5',
  mic: 'M12 2.5a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0v-6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v4',
  up: 'M12 19.5v-15M5.5 11L12 4.5 18.5 11',
  down: 'M6 9.5l6 6 6-6',
  upchev: 'M6 14.5l6-6 6 6',
  x: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  find: 'M10.8 17.3a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5l4.7 4.7',
  back: 'M9 14.5L4 9.5l5-5M4 9.5h10.5a5.5 5.5 0 0 1 0 11H11'
}
const Icon = ({ name, size }) => h('svg', { width: size || 17, height: size || 17, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
  strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: ICON[name] }))

/** A reply, set plainly: paragraphs, bullets and bold. Lines that only draw a card in a chat are left out. */
function Words({ text }) {
  const clean = String(text || '').replace(/^[ \t]*::stoa-[a-z]+\{[^}\n]*\}[ \t]*$/gm, '').trim()
  const bold = line => line.split(/(\*\*[^*]+\*\*)/g).map((part, index) => (/^\*\*[^*]+\*\*$/.test(part) ? h('b', { key: index }, part.slice(2, -2)) : part))
  const plain = h('div', { className: 'stoa-reply' }, clean.split(/\n{2,}/).map((block, index) => h('p', { key: index },
    block.split('\n').map((line, at) => h('span', { key: at, style: { display: 'block' } }, bold(line.replace(/^\s*[-*]\s+/, '•  ').replace(/^#+\s+/, '')))))))
  // Hermes's own renderer where the app gives it: tables, lists, code and links then look as they do in a chat.
  if (!MessageTextContent) return plain
  return h(Guard, { what: 'the app\'s message renderer', fallback: plain }, h('div', { className: 'stoa-reply stoa-reply-app' }, h(MessageTextContent, { text: clean })))
}

// Dictation is the browser's own speech recognition, where it has one (Chrome, Edge and Safari do;
// the Desktop app does not, and there the microphone in the full chat is the one to use).
const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null

/** Which model one of the page's conversations runs on: the desk's (under the talk box) or the map's research (beside
    Map facts). The menu is Hermes's own, the one the real chat box opens: search, providers, favourites, a custom
    model by name, and how hard to think on each row. What a pick MEANS is ours: it is kept for that conversation
    and set on it (see pickModel and pickEffort). */
function ModelPick({ lane = 'desk' }) {
  return APP_MENU ? h(Guard, { what: 'the app\'s model menu', fallback: h(ModelPickPlain, { lane }) }, h(ModelPickApp, { lane })) : h(ModelPickPlain, { lane })
}

function ModelPickApp({ lane }) {
  const picked = useValue($model)[lane]
  const talk = useValue($talk)
  const [open, setOpen] = useState(false)
  const query = useQuery({ queryKey: ['stoa', 'models'], queryFn: () => host.request('model.options', {}), staleTime: 60000, retry: false })      // only for the name of Hermes's default
  const data = query.data || {}
  const usual = data.model && data.provider ? { model: String(data.model), provider: String(data.provider) } : null
  const short = name => String(name || '').replace(/^.*\//, '')
  const now = picked || usual || { model: '', provider: '' }
  const maps = lane === 'maps'
  const controller = {
    allowSpeed: false,
    current: { model: now.model, provider: now.provider, effort: (picked && picked.effort) || '', fast: false },
    presetFor: () => ({}),      // what the chat box last used for a model is the chat box's; a pick here starts on Hermes's default depth
    applyPreset: () => {},
    // Thinking depth, from the row's own submenu. Speed is not offered (allowSpeed): there is no way to carry it here yet.
    setOptions: (patch, row) => { if (patch.effort !== undefined) pickEffort(row, patch.effort, lane) },
    select: (model, provider) => pickModel({ model, provider }, false, null, lane)
  }
  const row = (key, label, sub, onSelect) => h(DropdownMenuItem, { key, className: 'stoa-appmenurow', onSelect }, h('span', null, label), sub ? h('small', null, sub) : null)
  return h(DropdownMenu, { open, onOpenChange: setOpen },
    h(DropdownMenuTrigger, { asChild: true },
      h('button', { type: 'button', className: maps ? 'stoa-btn' : 'stoa-footbtn', 'aria-label': maps ? 'The model for map research' : 'The model for the desk\'s conversation',
        title: maps ? 'The model Hermes researches your maps with: starting a map, growing it, filling in what is missing. It is kept apart from the talk box\'s model, and has a conversation of its own.'
          : 'The model the desk\'s conversation runs on. Map research has its own, beside Map facts on the GTM tab.' },
        (maps ? 'Research: ' : '') + (short(now.model) || 'Model'), '\u00a0', h('span', { className: 'stoa-menucaret', 'aria-hidden': true }, '▾'))),
    h(DropdownMenuContent, { align: maps ? 'end' : 'start', side: maps ? 'bottom' : 'top', className: 'w-72 p-0' },
      h(ModelMenuCloseContext.Provider, { value: () => setOpen(false) },
        h(ModelCatalogMenu, { controller, request: (method, params) => host.request(method, params || {}),
          footer: [
            picked && usual ? row('usual', 'Use Hermes\'s default', short(usual.model), () => pickModel(null, false, usual, lane)) : null,
            maps && hasTalk('maps') ? row('fresh', 'New research conversation', 'The next request starts afresh; the maps keep everything', () => freshTalk('maps')) : null,
            talk.busy ? h('div', { key: 'busy', className: 'stoa-sub', style: { padding: '6px 10px' } }, 'Hermes is answering; a change waits until it is done.') : null] }))))
}

/** The same choice on a Hermes whose app does not hand a plugin its model menu: a plain list of every model Hermes names. */
function ModelPickPlain({ lane = 'desk' }) {
  const picked = useValue($model)[lane]
  const talk = useValue($talk)
  const query = useQuery({ queryKey: ['stoa', 'models'], queryFn: () => host.request('model.options', {}), staleTime: 60000, retry: false })      // no conversation named: the profile's own default, which is what "Hermes's default" means here
  const data = query.data || {}
  const usual = data.model ? String(data.model) : ''
  const short = name => String(name || '').replace(/^.*\//, '')
  const price = (row, model) => {
    const cost = row.pricing && row.pricing[model]
    if (!cost) return ''
    if (cost.free) return 'free'
    return cost.input && cost.output ? cost.input + ' in · ' + cost.output + ' out, per million tokens' : ''
  }
  const rows = (data.providers || []).filter(row => row.authenticated !== false && (row.models || []).length)
  const name = picked ? short(picked.model) : usual ? short(usual) : 'Model'
  const maps = lane === 'maps'
  return h(Menu, { kind: maps ? '' : 'foot', up: !maps, right: maps, label: maps ? 'Research: ' + name : name,
    title: maps ? 'The model Hermes researches your maps with: starting a map, growing it, filling in what is missing. It is kept apart from the talk box\'s model, and has a conversation of its own.'
      : 'The model the desk\'s conversation runs on. Map research has its own, beside Map facts on the GTM tab.' },
    h(MenuItem, { title: 'Hermes\'s default', sub: picked ? 'Whatever this profile is set to use' : (usual ? short(usual) + ' · in use' : 'In use'), on: !picked,
      onClick: () => { if (picked) pickModel(null, false, data.model && data.provider ? { model: String(data.model), provider: String(data.provider) } : null, lane) } }),
    query.isLoading ? h('div', { className: 'stoa-sub', style: { padding: '8px 10px' } }, 'Asking Hermes for its models…') : null,
    query.error ? h('div', { className: 'stoa-sub', style: { padding: '8px 10px' } }, 'Hermes did not give its list of models: ' + why(query.error)) : null,
    rows.map(row => [h('div', { key: row.slug + ':rule', className: 'stoa-menurule' }),
      h('div', { key: row.slug + ':name', className: 'stoa-eyebrow', style: { padding: '4px 10px 2px' } }, row.name || row.slug),
      (row.models || []).map(model => h(MenuItem, { key: row.slug + ':' + model, title: short(model), sub: price(row, model), on: Boolean(picked) && picked.model === model && picked.provider === row.slug,
        onClick: () => pickModel({ model, provider: row.slug }, false, null, lane) }))]),
    maps && hasTalk('maps') ? [h('div', { key: 'rule', className: 'stoa-menurule' }),
      h(MenuItem, { key: 'fresh', title: 'New research conversation', sub: 'The next request starts afresh; the maps keep everything', onClick: () => freshTalk('maps') })] : null,
    talk.busy ? h('div', { className: 'stoa-sub', style: { padding: '6px 10px' } }, 'Hermes is answering; a change waits until it is done.') : null)
}

// The Mac's own dictation (and anything else that types through an input method) keeps the words marked while it
// listens and puts its final transcript in afterwards, at the cursor. If they were sent in between, the box filled up
// again with what had just been sent. So: where words were still marked as they went, the caret leaves
// the box for a moment and what comes late has nowhere to land. What anyone says or types is never read or compared.
function lateWords() {
  // One for the window, and the same one for Stoa's other box: a box can be gone by the time its last words arrive.
  const watch = globalThis.__stoaLateWords || (globalThis.__stoaLateWords = { until: 0, box: null, timer: 0 })
  let composing = false, at = 0, keyed = false, pressed = 0          // keyed: composed with keys (an input method), so not dictation
  const idle = () => !document.activeElement || document.activeElement === document.body
  // The caret comes back only where nothing has been focused since it left: to nothing, or to the row whose click left
  // the box. Anything focused since (a button, a field, a frame) is where the person is, and its keys are its own.
  const free = () => idle() || (document.activeElement === watch.from && !document.querySelector('[aria-modal="true"], dialog[open]') &&
    !document.activeElement.matches('input, textarea, select, [contenteditable], iframe, webview') && !document.activeElement.closest('[role="dialog"], [role="menu"], [role="listbox"]'))
  const unwatch = () => {
    if (watch.key) document.removeEventListener('keydown', watch.key, true)          // whichever box put it there
    watch.key = null
  }
  const back = () => {
    clearTimeout(watch.timer)
    unwatch()
    const el = watch.box
    watch.until = 0
    watch.box = null
    if (el && el.isConnected && !el.disabled && !document.querySelector('[aria-modal="true"], dialog[open]') && free()) el.focus()
  }
  // Typing puts the caret back at once, and the key lands in the box. (An input method is not engaged until the caret
  // is back: the first key typed through one inside that moment lands as the plain letter.)
  function key(event) {
    const typed = event.key.length === 1 || event.key === 'Backspace' || event.keyCode === 229
    const paste = event.code === 'KeyV' || event.key.toLowerCase() === 'v'          // whatever the case or the layout
    if (event.key === ' ' && !idle() && document.activeElement.matches('button, a')) return         // Space presses that
    if (event.metaKey || event.ctrlKey ? paste : typed) back()          // typing anywhere ends the wait; back() moves no caret unless free()
  }
  const away = el => {
    clearTimeout(watch.timer)
    unwatch()
    watch.until = Date.now() + 2500
    watch.box = el || null
    if (el) el.blur()
    watch.from = document.activeElement
    document.addEventListener('keydown', watch.key = key, true)
    watch.timer = setTimeout(back, 2500)
  }
  return {
    marks: {
      onCompositionStart: () => { composing = true; keyed = Date.now() - pressed < 100 },       // Chromium: the key comes first
      onKeyDownCapture: event => { if (event.keyCode === 229) { keyed = true; pressed = Date.now() } },
      onCompositionUpdate: () => { composing = true },
      onCompositionEnd: () => { composing = false; at = Date.now() }
    },
    /** Return sends, also while dictated words are still marked, but not a Return an input method took for itself (229). */
    sends: event => event.key === 'Enter' && !event.shiftKey && event.keyCode !== 229 && (!event.nativeEvent.isComposing || event.keyCode === 13),
    /** The box's words are being sent. Call it before the box is emptied. */
    sending: el => { if (composing && !keyed) { composing = false; away(el) } },
    /** The box is being left for another conversation or screen. True if words were still marked in it (the click that
        left it ends the marking a moment before). */
    leaving: el => {
      if (keyed || !(composing || Date.now() - at < 1000)) return false
      composing = false
      at = 0
      away(el)
      return true
    },
    /** Put the caret in a box, unless it is being kept out for a moment: then it follows. `unlessBusy`: nor when the
        person has moved on to something else (words given back must not take their next Return). */
    focus: (el, unlessBusy) => {
      if (!el) return
      if (Date.now() < watch.until) {
        watch.box = el
        if (!unlessBusy) watch.from = document.activeElement          // the click that chose this box
      } else if (!unlessBusy || idle()) el.focus()
    }
  }
}

function Dock({ state }) {
  const talk = useValue($talk)
  const files = useValue($attached)
  const { asking } = useValue($model)
  const modelQuery = useQuery({ queryKey: ['stoa', 'models'], queryFn: () => host.request('model.options', {}), staleTime: 60000, retry: false })
  const hasModel = Boolean(modelQuery.data && (modelQuery.data.model || (modelQuery.data.providers || []).some(row => row.authenticated === true || (row.authenticated !== false && (row.models || []).length))))
  const curTab = useValue($tab)
  const activeDeal = useValue($activeDeal)
  const [text, setText] = useState('')
  const [listening, setListening] = useState(false)
  const [dockFocus, setDockFocus] = useState(false)
  const dockRef = useRef(null), area = useRef(null), picker = useRef(null), sheet = useRef(null), ear = useRef(null), before = useRef('')
  const draft = useValue($draft)
  const [late] = useState(lateWords)
  const held = useRef('')
  held.current = text
  // Keep the dock expanded while interacting with it (including portaled model menus), collapsing cleanly on outside click.
  useEffect(() => {
    if (!dockFocus) return undefined
    const onDown = event => {
      const t = event.target
      if (!t || (dockRef.current && dockRef.current.contains(t))) return
      if (t.closest && t.closest('[role="menu"], [data-radix-popper-content-wrapper], .stoa-menulist')) return
      setDockFocus(false)
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [dockFocus])
  // Left with words still marked: they stay out of the box on the next screen, and are here when this one is back.
  useEffect(() => () => { if (late.leaving(null) && held.current) $draft.set(held.current) }, [])
  useEffect(() => {
    if (!draft) return
    setText(draft)
    $draft.set('')
    const el = area.current
    if (el) { late.focus(el, true); setTimeout(() => el.setSelectionRange(draft.length, draft.length), 0) }
  }, [draft])
  useEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 132) + 'px'
  }, [text])
  useEffect(() => {
    if (sheet.current) sheet.current.scrollTop = sheet.current.scrollHeight
  }, [talk.turns, talk.open])
  useEffect(() => () => { try { if (ear.current) ear.current.abort() } catch { /* already stopped */ } }, [])
  const hush = () => { try { if (ear.current) ear.current.stop() } catch { /* already stopped */ } }
  // What was said has been sent as it stood in the box: the recogniser's last transcript of it, which can come a
  // second later, is not wanted, and would fill the box again.
  const unhear = () => {
    const was = ear.current
    if (!was) return
    ear.current = null
    was.onresult = was.onerror = was.onend = null
    setListening(false)
    try { was.abort() } catch { /* already stopped */ }
  }
  const send = line => {
    const words = typeof line === 'string' ? line : text
    if (isCommand(words) && !files.length) {          // a command is for a chat, not for the agent (see typeInChat)
      unhear()
      late.sending(area.current)
      held.current = ''           // it went: this box can be gone before it is next drawn empty
      setText('')
      typeInChat(words.trim())
      return
    }
    if ((!words.trim() && !files.length) || talk.busy) return
    unhear()
    late.sending(area.current)
    held.current = ''
    say(words, files, 'desk', typeof line !== 'string')
    setText('')
    $attached.set([])
  }
  const dictate = () => {
    if (listening) return hush()
    try {
      const hearing = new Recognition()
      hearing.lang = navigator.language || 'en-US'
      hearing.interimResults = true
      hearing.continuous = true
      before.current = text.trim() ? text.replace(/\s*$/, ' ') : ''
      hearing.onresult = event => {
        let said = ''
        for (let index = 0; index < event.results.length; index++) said += event.results[index][0].transcript
        setText(before.current + said)
      }
      hearing.onerror = event => {
        setListening(false)
        if (event.error === 'no-speech' || event.error === 'aborted') return
        host.notify({ kind: 'warning', message: event.error === 'not-allowed' || event.error === 'service-not-allowed'
          ? (STANDALONE ? 'Stoa is not allowed to use the microphone. Allow it in System Settings, under Privacy & Security, Microphone.' : 'The browser did not allow the microphone.') : 'Dictation is not available here. The microphone in the full chat works everywhere.' })
      }
      hearing.onend = () => setListening(false)
      hearing.start()
      ear.current = hearing
      setListening(true)
    } catch {
      setListening(false)
    }
  }
  const terms = (state && state.playbook && state.playbook.terms) || { deal: 'deal', deals: 'deals' }
  const pillarKey = curTab === 'activity' ? 'today' : curTab === 'database' ? 'pipeline' : curTab
  const hints = activeDeal
    ? [
        ['Summarize ' + activeDeal.name.split(' ')[0], 'Summarize where things stand with ' + activeDeal.name + ' and what matters next.'],
        ['Draft follow-up', 'Draft a concise follow-up for ' + activeDeal.name + ' from the record and its log.'],
        ['Prep for call', 'Give me a 3-bullet call prep brief for ' + activeDeal.name + '.']
      ]
    : pillarKey === 'pipeline'
      ? [
          ['Stalled ' + terms.deals, 'Which open ' + terms.deals + ' look stalled or need a nudge right now?'],
          ['What moved this week?', 'What moved this week?'],
          ['Pipeline report', 'Pipeline report']
        ]
      : pillarKey === 'market'
        ? [
            ['Find 5 lookalikes', 'Suggest 5 strong lookalike companies for this market map and why they fit.'],
            ['Scan buying signals', 'Check the top-fit companies on this map for recent buying signals.'],
            ['Summarize map', 'Summarize what this market map says about where to focus next.']
          ]
        : pillarKey === 'cash'
          ? [
              ['Overdue reminders', 'List overdue invoices and offer to draft polite payment reminders.'],
              ['Uninvoiced wins', 'Which won ' + terms.deals + ' still need to be invoiced?'],
              ['60-day cash outlook', 'Summarize expected cash coming in over the next 60 days.']
            ]
          : pillarKey === 'reports'
            ? [
                ['Win rate by owner', 'Show me win rate and pipeline value by owner.'],
                ['Stage bottlenecks', 'Where are ' + terms.deals + ' getting stuck or lost by stage?'],
                ['Pipeline report', 'Pipeline report']
              ]
            : [
                ['What needs me today?', 'What needs me today?'],
                ['Who has gone quiet?', 'Who has gone quiet?'],
                ['Morning brief', 'Morning brief']
              ]
  const expanded = Boolean(dockFocus || text.trim() || files.length || talk.busy || talk.open || listening)
  return h('div', { className: 'stoa-dockzone' }, h('div', { className: 'stoa-dock', ref: dockRef, 'data-active': expanded ? '1' : '0', onFocusCapture: () => setDockFocus(true) },
    h(UndoBar),
    talk.turns.length && talk.open ? h('div', { className: 'stoa-glass stoa-sheet', ref: sheet },
      h('div', { className: 'stoa-sheethead' },
        h('span', { className: 'stoa-eyebrow' }, 'Stoa desk'),
        h('span', { style: { display: 'flex', gap: 2 } },
          h(Btn, { kind: 'quiet', onClick: openTalk }, 'Open the conversation'),
          h(Btn, { kind: 'quiet', 'aria-label': 'Hide the conversation', title: 'Hide the conversation (Esc). It carries on, and the desk updates when Hermes is done.', onClick: () => setTalk({ open: false }) }, 'Hide', h(Icon, { name: 'down', size: 13 })))),
      talk.turns.map((turn, index) => h('div', { key: index, className: 'stoa-turn' },
        h('div', { className: 'stoa-youline' }, h('span', { className: 'stoa-you' }, turn.you, turn.file ? h('small', null, turn.file) : null, turn.lane === 'maps' ? h('small', null, 'Map research') : null)),
        turn.reply ? h(Words, { text: turn.reply }) : null,
        turn.note ? h('div', { className: 'stoa-sub stoa-working', style: { marginTop: 8 } }, turn.note) : null,
        turn.error ? h('div', { style: { marginTop: 8, color: 'var(--ui-red-text, var(--ui-red))' } },
          h('div', null, turn.error),
          (turn.code === 'no_model' || /no model is connected|has no key any more/i.test(String(turn.error || '')))
            ? h('div', { className: 'stoa-btns', style: { marginTop: 8 } },
              h(Btn, { kind: 'primary', onClick: () => host.navigate('/settings?tab=models') }, 'Open Settings'))
            : null) : null,
        turn.hint ? h('div', { className: 'stoa-turnhint', role: 'note' }, turn.hint) : null,
        turn.instant ? h('div', { className: 'stoa-turninstant' }, h('span', null, turn.instant),
          hasModel ? h('button', { type: 'button', className: 'stoa-linkbtn', disabled: talk.busy, title: 'Send the same question to Hermes, which reads the desk with its tools and answers in its own words',
            onClick: () => say(turn.you, null, 'desk', false, true) }, 'Ask Hermes instead') : null) : null)))
      : talk.turns.length ? h('div', { className: 'stoa-hints' },
        h('button', { type: 'button', className: 'stoa-hint', onClick: () => setTalk({ open: true }) }, 'Show the conversation'))
        : !text && !files.length ? h('div', { className: 'stoa-hints', 'data-suggest': '1' }, hints.map(pair =>
          h('button', { type: 'button', key: pair[0], className: 'stoa-hint', disabled: talk.busy, onClick: () => send(pair[1]) }, pair[0]))) : null,
    asking ? h('div', { className: 'stoa-glass stoa-ask', role: 'alertdialog', 'aria-label': 'Confirm the model' },
      h('span', { className: 'stoa-askwords' }, asking.message.replace(/^[!\s]+[A-Z ]+[!\s]+/, '')),
      h(Btn, { kind: 'primary', title: 'Leaves this conversation as it is and begins a new one on the model you picked, so nothing long is re-read. The desk keeps everything.',
        onClick: () => { const lane = asking.lane || 'desk'; keep(lane, { model: asking.pick }); setModel({ [lane]: asking.pick, asking: null }); freshTalk(lane) } }, 'Start a new conversation on it'),
      h(Btn, { onClick: () => pickModel(asking.pick, true, asking.usual, asking.lane || 'desk') }, 'Switch this conversation'),
      h(Btn, { kind: 'quiet', onClick: () => setModel({ asking: null }) }, 'Cancel')) : null,
    h('div', { className: 'stoa-glass stoa-composer', 'data-expanded': expanded ? '1' : '0' },
      files.length ? h('div', { className: 'stoa-filechips' }, files.map(item => h('div', { key: item.name, className: 'stoa-filechip', title: typeof item.text === 'string' ? 'Goes in the message as text' : item.image ? 'Hermes is shown this picture with your message' : 'Handed to Hermes with your message, to read with its own tools' },
        h(Icon, { name: 'clip', size: 13 }), item.name,
        h('button', { type: 'button', className: 'stoa-icon', style: { width: 22, height: 22 }, 'aria-label': 'Remove ' + item.name, onClick: () => $attached.set($attached.get().filter(other => other !== item)) }, h(Icon, { name: 'x', size: 13 }))))) : null,
      h('div', { className: 'stoa-composerrow' },
        h('button', { type: 'button', className: 'stoa-icon', title: 'Hand it a file. A CSV becomes a review to approve. Anything else (a PDF, a Word file, a spreadsheet, a picture, a text file) goes to Hermes with your next message.', 'aria-label': 'Attach a file',
          onClick: () => picker.current && picker.current.click() }, h(Icon, { name: 'clip' })),
        h('input', { ref: picker, type: 'file', hidden: true, multiple: true,
          onChange: async event => { const picked = [...event.target.files]; event.target.value = ''; for (const one of picked) await takeFile(one) } }),
        activeDeal ? h('span', { className: 'stoa-dockscope', title: 'Context attached: ' + activeDeal.name + (activeDeal.company ? ' · ' + activeDeal.company : '') },
          h('i', { 'aria-hidden': true }), h('span', null, activeDeal.name)) : h('span', { className: 'stoa-prompt', 'aria-hidden': true }, '›'),
        h('textarea', { ref: area, rows: 1, value: text, disabled: talk.busy, 'aria-label': 'Talk to the desk',
          placeholder: listening ? 'Listening…' : activeDeal ? 'Ask about ' + activeDeal.name + ', log a note, or draft a follow-up…' : 'Tell Stoa what happened, ask anything, or drop a CSV…',
          ...late.marks,
          onChange: event => setText(event.target.value),
          onKeyDown: event => {
            if (late.sends(event)) { event.preventDefault(); send() }
            else if (event.key === 'Escape') {
              if (talk.open) { event.preventDefault(); setTalk({ open: false }) }
              else if (!text.trim()) { event.currentTarget.blur(); setDockFocus(false) }
            }
          } }),
        Recognition ? h('button', { type: 'button', className: 'stoa-icon', 'data-on': listening ? '1' : '0', disabled: talk.busy,
          title: listening ? 'Stop dictating' : STANDALONE ? 'Talk: the Mac writes down what you say, for as long as you talk' : 'Dictate (your browser\'s speech recognition)', 'aria-label': listening ? 'Stop dictating' : 'Dictate', onClick: dictate },
          h(Icon, { name: 'mic' })) : null,
        h('button', { type: 'button', className: 'stoa-icon', 'data-kind': 'send', disabled: talk.busy || (!text.trim() && !files.length), title: 'Send', 'aria-label': 'Send',
          onClick: () => send() }, h(Icon, { name: 'up' }))),
      h('div', { className: 'stoa-composerfoot' },
        h(ModelPick, { lane: 'desk' }),
        SDK.EffortPick ? h(SDK.EffortPick, { foot: true }) : null,
        h('span', { className: 'stoa-grow' }),
        talk.turns.length || hasTalk() ? h('button', { type: 'button', className: 'stoa-footbtn', disabled: talk.busy,
          title: 'Begin a new conversation with the next thing you say. Hermes re-reads the whole conversation on every step, so a long one costs more each time; the desk itself keeps everything, so nothing is lost by starting again.',
          onClick: () => freshTalk('desk') }, 'New conversation') : null))))
}
