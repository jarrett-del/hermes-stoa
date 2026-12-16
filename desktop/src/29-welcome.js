// -- the way in: a desk nobody has set up yet --------------------------------------------------------
async function tour(action, example) {
  try {
    const result = await rest('/tour', { method: 'POST', body: { action, example: example || '' } })
    refresh()
    if (action === 'start') host.notify({ kind: 'info', message: 'Sample data: ' + result.title + '. Your own desk is untouched.' })
    else if (action === 'leave') host.notify({ kind: 'info', message: 'Back on your own desk.' })
    else host.notify({ kind: 'success', message: plural(result.removed || 0, 'sample record', 'sample records') + ' removed from your desk.' })
    return result
  } catch (error) {
    host.notifyError(error, 'Stoa could not do that')
    return null
  }
}

// -- setting a pipeline up: pick its shape, then its stages. One window, always in view ------------------
const $setupFlow = atom(null) // open: { mode: 'first' | 'add' | 'edit', step: 'shape' | 'stages' | 'done', shape }

function ShapeCard({ shape, picked, current, onPick }) {
  return h('button', { type: 'button', className: 'stoa-shape', 'data-on': picked ? '1' : '0', onClick: () => onPick(shape) },
    h('div', { className: 'stoa-shapehead' }, h('span', { className: 'stoa-shapetitle' }, shape.title), current ? h(Chip, { tone: 'good' }, 'now') : null),
    h('div', { className: 'stoa-sub', style: { marginTop: 3 } }, shape.motion),
    h('ul', { className: 'stoa-uses' }, shape.uses.map(use => h('li', { key: use }, use))),
    h('div', { className: 'stoa-chain', style: { marginBottom: 0 } }, shape.stages.map(stage => stage.label).concat([shape.won]).join('  →  ')))
}

/** The stages, in order, as a list to rename, reorder, add to and take from. */
function StageEditor({ stages, setStages, most, record }) {
  const move = (index, by) => {
    const next = stages.slice()
    const [item] = next.splice(index, 1)
    next.splice(index + by, 0, item)
    setStages(next)
  }
  return h('div', null,
    h('ol', { className: 'stoa-stagelist' }, stages.map((stage, index) => h('li', { key: stage.key },
      h('span', { className: 'stoa-stagenum' }, String(index + 1)),
      h('input', { className: 'stoa-field', value: stage.label, maxLength: 40, 'aria-label': 'Stage ' + (index + 1), placeholder: 'Stage name',
        onChange: event => setStages(stages.map((item, at) => (at === index ? { ...item, label: event.target.value } : item))) }),
      h('button', { type: 'button', className: 'stoa-icon', disabled: index === 0, title: 'Earlier', 'aria-label': 'Move earlier', onClick: () => move(index, -1) }, h(Icon, { name: 'upchev', size: 14 })),
      h('button', { type: 'button', className: 'stoa-icon', disabled: index === stages.length - 1, title: 'Later', 'aria-label': 'Move later', onClick: () => move(index, 1) }, h(Icon, { name: 'down', size: 14 })),
      h('button', { type: 'button', className: 'stoa-icon', disabled: stages.length <= 2, title: 'Remove this stage', 'aria-label': 'Remove', onClick: () => setStages(stages.filter((item, at) => at !== index)) },
        h(Icon, { name: 'x', size: 13 }))))),
    h('div', { className: 'stoa-btns', style: { marginTop: 6 } },
      h(Btn, { disabled: stages.length >= most, onClick: () => setStages(stages.concat([{ key: 'n' + Date.now(), id: '', label: '' }])) },
        stages.length >= most ? 'Seven stages is the most' : '+  Add a stage'),
      h('span', { className: 'stoa-sub', style: { alignSelf: 'center' } }, 'Every ' + record + ' moves through these, in order, until it is won or lost.')))
}

function SetupFlow() {
  const flow = useValue($setupFlow)
  const query = useQuery({ queryKey: ['stoa', 'shapes', $pipe.get()], queryFn: () => rest('/shapes'), staleTime: 2000, enabled: Boolean(flow) })
  const [step, setStep] = useState('shape')
  const [shape, setShape] = useState(null)
  const [name, setName] = useState('')
  const [stages, setStages] = useState([])
  const [won, setWon] = useState('')
  const [lost, setLost] = useState('')
  const [describe, setDescribe] = useState('')
  const [created, setCreated] = useState(null)
  const [busy, setBusy] = useState(false)
  const panel = useRef(null)
  const csvPicker = useRef(null)
  const data = query.data
  const close = () => { if (!busy) $setupFlow.set(null) }
  const begin = (chosen, current) => {
    setShape(chosen)
    const same = current && current.shape === chosen.id
    const list = same ? current.stages : chosen.stages
    setStages(list.map((stage, index) => ({ key: 's' + index + stage.id, id: stage.id, label: stage.label })))
    setWon(same ? current.won : chosen.won)
    setLost(same ? current.lost : chosen.lost)
    setStep('stages')
  }
  // open where it was asked to: at the shapes, or straight at the stages of a shape
  useEffect(() => {
    if (!flow || !data) return
    setName(flow.mode === 'first' ? '' : flow.mode === 'add' ? '' : data.current.pipeline)
    setDescribe('')
    setCreated(null)
    const wanted = data.shapes.find(item => item.id === (flow.shape || (flow.mode === 'edit' && flow.step === 'stages' ? data.current.shape : '')))
    if (flow.step === 'stages' && wanted) begin(wanted, flow.mode === 'edit' ? data.current : null)
    else { setShape(null); setStep('shape') }
  }, [flow, Boolean(data)])
  useEffect(() => {
    if (!flow) return undefined
    const key = event => {
      if (event.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape' && !document.querySelector('.sd-pal, .sd-preview, dialog[open]')) {
        event.preventDefault()
        event.stopPropagation()
        close()
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [flow, busy])
  useEffect(() => { if (panel.current) panel.current.scrollTop = 0 }, [step])
  if (!flow) return null
  const most = data ? data.most_stages : 7
  const words = shape ? shape.record : 'record'
  const named = stages.map(stage => stage.label.trim()).filter(Boolean)
  const repeated = new Set(named.map(label => label.toLowerCase())).size !== named.length
  const ready = shape && named.length === stages.length && named.length >= 2 && named.length <= most && !repeated && (flow.mode !== 'add' || name.trim())
  const verb = flow.mode
  const submit = async ask => {
    if (!ready || busy) return
    setBusy(true)
    try {
      const result = await rest('/pipeline/setup', { method: 'POST', body: { verb, shape: shape.id, name: name.trim(), won: won.trim(), lost: lost.trim(),
        stages: stages.map(stage => ({ id: stage.id, label: stage.label.trim() })) } })
      if (result.ask) toChat(result.ask)
      if (result.added) { $pipe.set(result.added.id); if (storage) storage.set('pipe', result.added.id) }
      refresh()
      if (verb === 'first' && !ask) {
        setCreated({ name: name.trim() || shape.title, stages: named, record: words })
        setStep('done')
      } else {
        $setupFlow.set(null)
        host.notify({ kind: 'success', message: verb === 'add' ? (name.trim() + ' is open: ' + shape.title.toLowerCase() + ', ' + named.length + ' stages.')
          : verb === 'first' ? 'Your pipeline is set up. Add your first ' + words + ', or drop a list on the page.' : 'Saved: ' + named.join(' → ') + '.' })
      }
      if (ask) say('Set up the stages of my ' + (name.trim() || (data && data.current.pipeline) || 'Stoa') + ' pipeline (' + shape.title.toLowerCase()
        + ') to fit how I work, at most ' + most + ' before it is won or lost. Ask me anything you need, then set them with gtm_playbook action stages. About my business: ' + ask)
    } catch (error) {
      host.notifyError(error, 'Stoa could not set that up')
    }
    setBusy(false)
  }
  const onPickCsv = async event => {
    const file = event.target.files && event.target.files[0]
    event.target.value = ''
    if (!file) return
    $setupFlow.set(null)
    await takeFile(file)
  }
  const openGoogle = () => {
    $setupFlow.set(null)
    if (typeof window.__stoaOpenGoogle === 'function') window.__stoaOpenGoogle()
    else if (typeof window.__stoaOpenSetup === 'function') window.__stoaOpenSetup()
    else $tab.set('setup')
  }
  const totalSteps = verb === 'first' ? 3 : 2
  const eyebrow = step === 'shape'
    ? ('Step 1 of ' + totalSteps)
    : step === 'done'
      ? ('Step 3 of 3 · Ready')
      : (flow.step === 'stages' && flow.mode === 'edit' ? shape && shape.title : 'Step 2 of ' + totalSteps + ' · ' + (shape ? shape.title : ''))
  const title = step === 'shape'
    ? (verb === 'add' ? 'A new pipeline: what kind of work is it for?' : verb === 'edit' ? 'Change what this pipeline is for' : 'What kind of work is your pipeline for?')
    : step === 'done'
      ? 'Your pipeline is ready'
      : (verb === 'edit' ? 'The stages of ' + ((data && data.current.pipeline) || 'this pipeline') : 'Name it, and set its stages')
  return h('div', { className: 'stoa stoa-modal', role: 'dialog', 'aria-modal': true, 'aria-label': title, onMouseDown: event => { if (event.target === event.currentTarget) close() } },
    h('div', { className: 'stoa-modalpanel', ref: panel },
      h('div', { className: 'stoa-modalhead' },
        h('div', null,
          h('div', { className: 'stoa-eyebrow' }, eyebrow),
          h('div', { className: 'stoa-modaltitle' }, title)),
        h('button', { type: 'button', className: 'stoa-icon', 'aria-label': 'Close', onClick: close }, h(Icon, { name: 'x' }))),
      !data ? h('p', { className: 'stoa-sub' }, query.error ? 'Stoa is not answering (' + why(query.error) + ').' : 'Loading…')
        : step === 'shape' ? h('div', { style: { paddingBottom: 22 } },
          h('p', { className: 'stoa-sub', style: { margin: '0 0 12px' } }, 'Pick the one closest to how the work moves. You set the stages next, in your own words.'),
          verb === 'edit' && data.current.open ? h('p', { className: 'stoa-warn' }, 'This pipeline has ' + plural(data.current.open, 'open record', 'open records') + '. A different shape only works if they are moved or closed first; for another kind of work, add a new pipeline instead.') : null,
          h('div', { className: 'stoa-shapes' }, data.shapes.map(item => h(ShapeCard, { key: item.id, shape: item, picked: shape && shape.id === item.id,
            current: verb === 'edit' && data.current.shape === item.id, onPick: chosen => begin(chosen, verb === 'edit' ? data.current : null) }))))
          : step === 'done' ? h('div', { style: { paddingBottom: 8 } },
            h('p', { className: 'stoa-sub', style: { margin: '0 0 14px' } },
              (created ? created.name : 'Your pipeline') + ' is set up with ' + (created ? created.stages.join(' → ') : 'your stages') + '. Bring in existing contacts or connect Google Workspace before heading to the desk.'),
            h('input', { ref: csvPicker, type: 'file', hidden: true, accept: '.csv,.tsv,text/csv', onChange: onPickCsv }),
            h('div', { className: 'stoa-shapes', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' } },
              h('div', { className: 'stoa-box', style: { margin: 0 } },
                h('div', { className: 'stoa-name' }, 'Import a spreadsheet'),
                h('p', { className: 'stoa-sub', style: { margin: '4px 0 12px' } }, 'Upload a CSV or TSV from HubSpot, Pipedrive, Folk, Salesforce, or LinkedIn. Stoa maps columns and previews every change before applying.'),
                h(Btn, { onClick: () => csvPicker.current && csvPicker.current.click() }, 'Import CSV')),
              h('div', { className: 'stoa-box', style: { margin: 0 } },
                h('div', { className: 'stoa-name' }, 'Connect Google Workspace'),
                h('p', { className: 'stoa-sub', style: { margin: '4px 0 12px' } }, 'See recent Gmail threads on records, today’s Calendar calls, and Drive docs — strictly read and draft only.'),
                h(Btn, { onClick: openGoogle }, 'Connect Google'))))
          : h('div', null,
            verb !== 'edit' ? h('div', { className: 'stoa-form', 'data-one': '1', style: { marginTop: 0, maxWidth: 420 } },
              h(Field, { label: verb === 'add' ? 'Name of the new pipeline' : 'Name your pipeline (you can change it later)', autoFocus: true, value: name,
                placeholder: shape && shape.id === 'roles' ? 'Contract searches' : shape && shape.id === 'leads' ? 'Client campaigns' : 'Sales',
                onChange: event => setName(event.target.value) })) : null,
            h('div', { className: 'stoa-modalsec' }, h('div', { className: 'stoa-name' }, 'Stages'),
              h('div', { className: 'stoa-sub', style: { marginBottom: 8 } }, 'Rename them to the words you use, put them in your order, add or take away. Two to ' + most + '.'),
              h(StageEditor, { stages, setStages, most, record: words }),
              repeated ? h('p', { className: 'stoa-warn' }, 'Two stages have the same name.') : null),
            h('div', { className: 'stoa-modalsec' },
              h('div', { className: 'stoa-form', style: { marginTop: 0, maxWidth: 520 } },
                h(Field, { label: 'When it is won, it is', value: won, placeholder: shape && shape.won, onChange: event => setWon(event.target.value) }),
                h(Field, { label: 'When it is lost, it is', value: lost, placeholder: shape && shape.lost, onChange: event => setLost(event.target.value) }))),
            h('details', { className: 'stoa-modalsec stoa-describe' },
              h('summary', null, 'Not sure? Describe your business and Hermes sets the stages'),
              h('textarea', { className: 'stoa-field stoa-notes', rows: 3, value: describe, placeholder: 'I am a contract recruiter for a VC fund; I place engineers and product people at its portfolio companies…',
                onChange: event => setDescribe(event.target.value) }),
              h('div', { className: 'stoa-btns' }, h(Btn, { disabled: !ready || busy || !describe.trim(), onClick: () => submit(describe.trim()) },
                verb === 'add' ? 'Open it, then ask Hermes' : 'Save these, then ask Hermes'),
              h('span', { className: 'stoa-sub', style: { alignSelf: 'center' } }, 'Hermes answers in the box at the foot of the page.')))),
      data && step === 'stages' ? h('div', { className: 'stoa-modalfoot' },
        flow.step === 'stages' && flow.mode === 'edit' ? h('span') : h(Btn, { kind: 'quiet', disabled: busy, onClick: () => setStep('shape') }, '‹  Back'),
        h('span', { className: 'stoa-grow' }),
        h(Btn, { kind: 'quiet', disabled: busy, onClick: close }, 'Cancel'),
        h(Btn, { kind: 'primary', disabled: !ready || busy, onClick: () => submit('') }, verb === 'add' ? 'Open the pipeline' : verb === 'first' ? 'Set it up' : 'Save stages')) : null,
      data && step === 'done' ? h('div', { className: 'stoa-modalfoot' },
        h('span', { className: 'stoa-grow' }),
        h(Btn, { kind: 'primary', onClick: close }, 'Go to desk')) : null))
}

function Welcome({ skip, ink }) {
  const query = useQuery({ queryKey: ['stoa', 'shapes', 'welcome'], queryFn: () => rest('/shapes'), staleTime: 5000 })
  const setupQuery = useQuery({ queryKey: ['stoa', 'setup'], queryFn: () => rest('/setup'), staleTime: 3000 })
  const [busy, setBusy] = useState(false)
  const data = query.data, setup = setupQuery.data
  if (!data) return h('p', { className: 'stoa-sub' }, query.error ? 'The desk is not answering yet (' + why(query.error) + '). Reload in a moment.' : 'Opening the desk…')
  return h('div', { className: 'stoa-welcome' },
    h('div', { className: 'stoa-hero' },
      h('div', { className: 'stoa-heroart' }, h(Art, { name: 'welcome', ink })),
      h('div', { className: 'stoa-eyebrow' }, 'Welcome to Stoa'),
      h('div', { className: 'stoa-herotitle' }, STANDALONE ? 'The CRM you talk to.' : 'The CRM Hermes runs for you.'),
      h('p', { className: 'stoa-reading', style: { marginTop: 0 } },
        STANDALONE
          ? 'You say what happened, in your own words. Stoa keeps the pipeline, drafts the follow-ups, and asks before anything changes. First: what kind of work is your pipeline for?'
          : 'You say what happened, in your own words. Hermes keeps the pipeline, logs your email and calls, drafts the follow-ups, and asks before anything changes. First: what kind of work is your pipeline for?')),
    SDK.WelcomeExtra ? h(SDK.WelcomeExtra, { onImportCsv: takeFile }) : null,
    h('div', { className: 'stoa-shapes', style: { marginTop: 14 } }, data.shapes.map(item => h(ShapeCard, { key: item.id, shape: item,
      onPick: chosen => $setupFlow.set({ mode: 'first', step: 'stages', shape: chosen.id }) }))),
    h('div', { className: 'stoa-sub', style: { marginTop: 10 } }, 'Two kinds of work? Set up one now; add the other as a second pipeline under Setup.'),
    h('div', { className: 'stoa-box', style: { marginTop: 16 } },
      h('div', { className: 'stoa-name' }, 'Or look around first'),
      h('div', { className: 'stoa-sub' }, 'A full pipeline of made-up people and companies, kept in a file of its own. Your desk stays empty, and one press brings you back.'),
      h('div', { className: 'stoa-btns' }, (setup ? setup.examples : []).map(example =>
        h(Btn, { key: example.id, disabled: busy, onClick: () => { setBusy(true); tour('start', example.id).then(() => setBusy(false)) } }, sampleName(example))),
        h(Btn, { kind: 'quiet', disabled: busy, onClick: skip }, 'Skip: I will set it up later'))))
}
