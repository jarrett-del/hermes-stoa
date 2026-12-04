// ==================================================================================================================
// The desk as a whole: the GTM tab (Maps, Motions, Assets), the map drawn as a dial, and every pipeline at once at the
// head of the Pipeline tab. These came from the Stoa Mac app, where they were first built, and are the plugin's own
// now: the backend is motions.py, assets.py, gtm.py and handoff.py, and the routes are the dashboard's. Each part is
// kept in a scope of its own (DIAL, GTM) so its small helpers never meet the page's.
// ==================================================================================================================

// The words a market map is spoken in, and what a dot on it is.
//
// A map kept with a sales pipeline is about companies to sell to: where we play, how we win, who to call first.
//
// A map kept with a recruiting pipeline (the "roles" shape) is a map for one role, and each dot on it is a
// CANDIDATE: a person, with their own fit for the role, their own checks against what it needs, and their own
// reason to be open to a move. The map's rows are the plugin's, which calls every row a company; on a candidate map
// the row's name is the person's, its `size` is their title, and its `uses` is where they work now (the desk and the
// agent's instructions put them there). So the "Held by" view is by employer, for nothing.
//
// A recruiting map made before that (companies, with people named under them) is still read as what it is: a talent
// map of companies. Which a map is, is WRITTEN ON THE MAP (market.py) and reaches the page with the map's
// numbers, as `numbers.rows`: "people" or "companies". It is never worked out from what is on the map, so a
// headcount on one row changes nothing. A person changes it from the map's menu.
//
// Everything that says any of this is here, so the three never drift: the answers above the map, the dial, its key,
// the numbers, the panel for one dot, and what Stoa is asked to go and find.
//
//   mapWords(shape, market)    the words for that map on a pipeline of that shape
const GTM_COMPANIES = { people: false, thing: 'company', things: 'companies', thingCap: 'Company', find: 'Find a company', next: '+ A neighbouring segment', tab: 'Where we play, how we win, and what has to be true.' }
const GTM_ROW = 'Every row on this map is one candidate: `company` = their full name, `size` = their current title, `uses` = the company they work at now by name alone, `location`, `segment` = their pool, `fit` 1 to 5 for the role, `why` = the evidence, `requirements` checked for that person, `signal` and `signal_date` = why they would move now, and `source` = the public page you found them on. No `people`, `domain` or headcount. Only people a source shows.'

const GTM_SALES = {
  ...GTM_COMPANIES, recruiting: false,
  play: 'Where we play', win: 'How we win', needs: 'What has to be true',
  needsLead: 'For a company to be worth the call. Each is checked against the map, with the evidence.',
  noNeeds: 'This map has no requirements yet. Add one under “What matters” below, in your own words, and Hermes checks every company against it.',
  noWin: 'Nothing is written yet about how to win this market. Hermes can read the map and say what it means.',
  readAsk: name => 'Read my market map “' + name + '” with gtm_market. Then save a reading of it and up to four implications: what the map says about how to win this market. '
    + 'Both are printed on the map when I share it, so write them as observations about the market that a client could read, with nothing internal. Tell me them in a line each.',
  readShort: name => 'Read my ' + name + ' map in Stoa and save what it means for how we win.',
  uses: 'Who you would be replacing', usesTitle: (count, of) => count + ' of ' + of + ' use it today. Press to light them up on the map.',
  now: count => count + ' to call now',
  bands: ['Call now', 'Line up', 'Watch'],
  first: 'Who to call first', reason: 'a reason to call', reasons: 'reasons to call', reasonCap: 'With a reason to call',
  nobody: 'Nobody to call yet', nobodyWhy: 'A company moves in here when it fits and something has happened there: funding, a hire, a launch.',
  inPipe: 'In the pipeline', solid: 'Solid is in the pipeline', ring: 'A ring is a reason to call',
  briefEmpty: '+  Say what you sell and who to', briefPlace: 'What you sell and who to, in a sentence or two.',
  briefHint: 'This is the map’s brief. It is printed under the map’s name when you download, export or post the map, so write it for a client to read.',
  briefNeeded: 'The external note cannot be left empty once it is written. Change the words instead.',
  notesEmpty: '+  Add notes for Hermes: positioning, pricing, what to leave out', notesPlace: 'How you really win here, pricing, what to say and what to leave out.',
  foot: 'Printed on the map when you download, export or post it: the brief, the points under “How we win”, and the requirements. Motions and your pipeline are not.',
  motions: true,
  lens: { seg: 'Segments', held: 'Held by' },
  how: { seg: 'Each slice is a segment that would get a different pitch. Nearer the centre is who to call first.',
    held: 'Sliced by what each company uses today: who you would be replacing. Nearer the centre is who to call first.' },
  reasonsAsk: (here, names) => 'On' + here + ', look for a reason to call at each of these companies: ' + names + '. '
    + 'A reason is something that has happened there lately that makes now a good time: new funding, a hire or a new executive for the problem we solve, a launch, a public incident. '
    + 'Save each one you find on the map as that company\'s signal, with the date it happened and its source. Leave out what no source says, and tell me who you found nothing for.',
  reasonsTitle: count => 'Hermes checks the ' + count + ' best fit for something that makes now a good time to call'
}

// A recruiting map of companies: where the people who could fill the role work.
const GTM_RECRUITING = {
  ...GTM_COMPANIES, recruiting: true, next: '+ A neighbouring pool', tab: 'Where to look, how to pitch the role, and what the role needs.',
  suggestAsk: here => 'Suggest two neighbouring pools of talent for' + here + ': who is in them, and why they would be worth mapping for this role. Do not add anything yet; I will say which.',
  play: 'Where to look', win: 'How to pitch the role', needs: 'What the role needs',
  needsLead: 'What makes someone a fit. Each is checked against the companies on the map, with the evidence.',
  noNeeds: 'This map has no requirements yet. Add what the role needs under “What matters” below, in your own words, and Hermes checks every company against it.',
  noWin: 'Nothing is written yet about how to pitch this role. Hermes can read the map and say where the talent is and what would move it.',
  readAsk: name => 'Read my talent map “' + name + '” with gtm_market. It is a map for a role I am recruiting for: the companies are where people who could fill it work today. '
    + 'Then save a reading of it and up to four implications: where the strongest people are, what the role offers that their current seat does not, and how to pitch it to each pool. '
    + 'Both are printed on the map when I share it with the hiring manager, so write them as observations a client could read, with nothing internal. Tell me them in a line each.',
  readShort: name => 'Read my ' + name + ' talent map in Stoa and save what it means for how we pitch the role.',
  uses: 'What they work with', usesTitle: (count, of) => count + ' of ' + of + ' work with it today. Press to light them up on the map.',
  now: count => count + ' to approach now',
  bands: ['Approach now', 'Line up', 'Watch'],
  first: 'Who to approach first', reason: 'a reason to move', reasons: 'reasons to move', reasonCap: 'With a reason to move',
  nobody: 'Nobody to approach yet', nobodyWhy: 'A company moves in here when its people fit the role and something has happened there: a layoff, a reorganisation, a leader leaving, an acquisition.',
  inPipe: 'Already candidates', solid: 'Solid already has a candidate', ring: 'A ring is a reason to move',
  briefEmpty: '+  Describe the role and who fits it', briefPlace: 'The role, its level, where it is based, what it pays, and what someone needs to have done to be a fit.',
  briefHint: 'This is the map’s brief: the role, and who fits it. It is printed under the map’s name when you download, export or post the map, so write it for the hiring manager to read.',
  briefNeeded: 'The role cannot be left empty once it is written. Change the words instead.',
  notesEmpty: '+  Add notes for Hermes: the real pay range, who to leave alone, what the client will not say out loud', notesPlace: 'The real range, companies that are off limits, what the hiring manager really wants, what to say and what to leave out.',
  foot: 'Printed on the map when you download, export or post it: the role’s brief, the points under “How to pitch the role”, and what the role needs. Your notes and your candidates are not.',
  motions: false,
  lens: { seg: 'Pools', held: 'Works with' },
  how: { seg: 'Each slice is a pool of talent that would get a different pitch. Nearer the centre is who to approach first.',
    held: 'Sliced by what each company’s people work with today. Nearer the centre is who to approach first.' },
  reasonsAsk: (here, names) => 'On' + here + ', look for a reason people would be open to a move at each of these companies: ' + names + '. '
    + 'A reason is something that has happened there lately that loosens people: a layoff or a hiring freeze, a reorganisation, a founder or a well-liked leader leaving, an acquisition, a down round, '
    + 'an order back to the office, a product cancelled. Save each one you find on the map as that company\'s signal, with the date it happened and its source. '
    + 'Leave out what no source says, and tell me who you found nothing for.',
  reasonsTitle: count => 'Hermes checks the ' + count + ' best fit for something that would make people there open to a move'
}

// A candidate map: each dot is a person.
const GTM_CANDIDATES = {
  ...GTM_RECRUITING, people: true, thing: 'candidate', things: 'candidates', thingCap: 'Candidate', find: 'Find a candidate',
  needsLead: 'What makes someone a fit. Each candidate is checked against it, with the evidence.',
  noNeeds: 'This map has no requirements yet. Add what the role needs under “What matters” below, in your own words, and Hermes checks every candidate against it.',
  noWin: 'Nothing is written yet about how to pitch this role. Hermes can read the map and say who is strongest and what would move them.',
  readAsk: name => 'Read my candidate map “' + name + '” with gtm_market. It is a map for a role I am recruiting for, and each row on it is a candidate. '
    + 'Then save a reading of it and up to four implications: where the strongest candidates are and what they have in common, what the role offers that their current seat does not, and how to pitch it to each pool. '
    + 'Both are printed on the map when I share it with the hiring manager, so write them as observations a client could read, with nothing internal. Tell me them in a line each.',
  readShort: name => 'Read my ' + name + ' candidate map in Stoa and save what it means for how we pitch the role.',
  uses: 'Where they work now', usesTitle: (count, of) => count + ' of ' + of + ' work there today. Press to light them up on the map.',
  nobodyWhy: 'A candidate moves in here when they fit the role and something makes now a good time: a layoff where they work, a leader they followed leaving, a long stretch in one seat.',
  inPipe: 'In your pipeline', solid: 'Solid is already in your pipeline',
  foot: 'Printed on the map when you download, export or post it: the role’s brief, the points under “How to pitch the role”, and what the role needs. Your notes are not.',
  lens: { seg: 'Pools', held: 'Employer' },
  how: { seg: 'Each dot is a candidate, and each slice a pool that would get a different pitch. Nearer the centre is who to approach first.',
    held: 'Each dot is a candidate, sliced by where they work now. Nearer the centre is who to approach first.' },
  reasonsAsk: (here, names) => 'On' + here + ', look for a reason each of these people would be open to a move now: ' + names + '. '
    + 'A reason is something that loosens a person: a layoff, a freeze or a reorganisation where they work, a leader they followed leaving, an acquisition, an order back to the office, '
    + 'a long stretch in one seat, or something they have said in public. Save each one you find on the map as that person\'s signal, with the date it happened and its source. '
    + 'Leave out what no source says, and tell me who you found nothing for.',
  reasonsTitle: count => 'Hermes checks the ' + count + ' best fit for something that would make them open to a move now',
  // What the buttons on a candidate ask for. The page's own requests speak of companies and their buyers.
  draftAsk: (here, names) => (names.length === 1
    ? 'Draft a first approach to ' + names[0] + ', a candidate on' + here + ', about the role. Lead with why they in particular fit it, from the evidence on the map, and with their reason to move if the map has one. Show me the draft. Do not send anything.'
    : 'Draft a first approach about the role to each of these candidates on' + here + ', each leading with why that person fits and their own reason to move: ' + names.join(', ') + '. Show me the drafts. Do not send anything.'),
  moreAsk: (here, room, names) => 'Find up to ' + room + ' more ' + (room === 'one' ? 'candidate' : 'candidates') + ' like ' + names + ' for' + here + '. ' + GTM_ROW
    + ' Keep to what the role needs and check each person against it with the evidence. Add them to the map, then tell me who you added and why.',
  growAsk: (here, room, pool) => 'Find up to ' + room + ' more ' + (room === 'one' ? 'candidate' : 'candidates') + ' for the “' + pool + '” pool of' + here + '. ' + GTM_ROW
    + ' Keep to what the role needs and check each person against it with the evidence. Add them to the map, then tell me who you added and why.',
  requireAsk: (here, text) => 'Add this to what the role needs on' + here + ' and check every candidate on it against it, with the evidence: ' + text
}



const gtmWords = (shape, market) => (shape !== 'roles' ? GTM_SALES : rowsOf(market) === 'people' ? GTM_CANDIDATES : GTM_RECRUITING)



const sampleName = example => ({ saas: 'B2B Sales Data', recruiting: 'Recruiting Data' }[example.id] || (example.title ? example.title.charAt(0).toUpperCase() + example.title.slice(1) : 'Sample data'))

const DIAL = (() => {
// The market map as a dial.
//
// One round face. Each slice is a group of companies: a segment that would get a different pitch, or what the
// companies use today. How near a company sits to the centre is how soon to call it: the inner disc is "call now",
// the ring round it "line up", the rim "watch". A mark's colour is how well the company fits, a solid mark is
// already in the pipeline, and a ring round one is a reason to call.
//
// The Stoa page works out everything about the companies (fit, timing, rank, what is picked, what a filter hides)
// and hands the drawing to `MapPicture` here, with exactly what it hands its own picture. So a pick, a lasso, a
// filter and "Size by" all behave as they always did; only where the marks sit, and how they look, is new.

/** The ways to slice the dial. The page's third view, Priority, is the dial itself, so it is not offered. */
const MapLenses = [
  ['seg', 'Segments', 'Each slice is a group that would get a different pitch. Nearer the centre is who to reach first.'],
  ['held', 'Held by', 'Sliced by what each company uses or works with today. Nearer the centre is who to reach first.']]

const CALL = 75, LINE = 50                      // a company's rank, out of about 100, at which it moves a band inward
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const heatOf = score => 1 + Math.min(6, Math.floor(score / 100 * 7))
/** Fit in three words, which is as finely as a colour should be asked to say it. */
const toneOf = score => { const k = heatOf(score); return k >= 6 ? 'good' : k >= 4 ? 'okay' : 'weak' }
const bandOf = rank => (rank >= CALL ? 1 : rank >= LINE ? 2 : 3)
const shortName = name => (String(name).length > 22 ? String(name).slice(0, 21).trimEnd() + '…' : String(name))
const agoWords = days => (days === null || days === undefined ? '' : days === 0 ? 'today' : days === 1 ? 'yesterday' : days < 60 ? days + ' days ago' : Math.round(days / 30) + ' months ago')
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many)

/** Where every mark sits at one width. The same companies and width always give the same picture. */
function dialLayout(list, lens, W, segments, sizeBy, naming) {
  const narrow = W < 620
  const radius = c => (sizeBy === 'same' ? 12 : sizeBy === 'named' ? Math.min(26, 9 + (c.people || []).length * 3.4) : c.headcount ? clamp(6.5 + Math.sqrt(c.headcount) * 0.62, 8.5, 27) : 11)
  const crowd = list.length > 70 ? 0.78 : list.length > 44 ? 0.88 : 1
  const k = (narrow ? 0.6 * 0.74 : 0.72) * crowd
  const ns = list.map(c => ({ c, id: c.id, r: radius(c) * k, show: false, band: bandOf(c.rank) }))
  // Beside the dial there is room kept for a slice's name and its count, which is one unbroken line.
  const R = Math.max(90, Math.min(W / 2 - (narrow ? 24 : 164), list.length > 44 ? 344 : 300))
  const cx = W / 2
  let top = narrow ? 30 : 58

  let groups
  if (lens === 'held') {
    const by = new Map()
    ns.forEach(n => { const key = n.c.uses || 'Not known yet'; if (!by.has(key)) by.set(key, []); by.get(key).push(n) })
    groups = [...by.entries()].map(([name, m]) => ({ name, m })).sort((a, b) => (a.name === 'Not known yet') - (b.name === 'Not known yet') || b.m.length - a.m.length)
  } else {
    groups = (segments || []).map(segment => ({ name: segment.name, m: ns.filter(n => n.c.segment === segment.name) })).filter(g => g.m.length)
    const placed = new Set(groups.flatMap(g => g.m))
    const rest = ns.filter(n => !placed.has(n))
    if (rest.length) groups.push({ name: 'No segment yet', m: rest })
  }

  // The gap at the top is where the three bands are named, so no company sits under the words.
  const notch = (narrow ? 48 : 34) * Math.PI / 180, total = 2 * Math.PI - notch, even = 1.5
  const names = groups.length > 5 || narrow ? 1 : 2
  const rad = rank => R * (0.11 + 0.83 * Math.pow(1 - clamp((rank - 18) / 82, 0, 1), 0.75))
  const r1 = rad(CALL), r2 = rad(LINE)
  // A slice named above or below the dial needs room for its name, which may run to three lines, and what is under it.
  const capTall = name => 14.5 * Math.ceil(String(name).length * 7.7 / 150) + 46       // long words break early, so count on a short line
  let under = 0
  if (!narrow) {
    let at = -Math.PI / 2 + notch / 2
    groups.forEach(g => {
      const span = total * (g.m.length + even) / (ns.length + even * groups.length), mid = at + span / 2
      at += span
      if (Math.abs(Math.cos(mid)) > 0.3) return
      if (Math.sin(mid) < 0) top = Math.max(top, capTall(g.name) + 14); else under = Math.max(under, capTall(g.name))
    })
  }
  const cy = top + R
  let a = -Math.PI / 2 + notch / 2
  groups.forEach(g => {
    const span = total * (g.m.length + even) / (ns.length + even * groups.length)
    g.a0 = a; g.a1 = a + span; g.mid = a + span / 2; a += span
    const pad = Math.min(0.1, span * 0.12), lo = g.a0 + pad, hi = g.a1 - pad
    g.m.sort((x, y) => y.c.rank - x.c.rank)
    g.m.forEach((n, i) => {
      const an = lo + (hi - lo) * ((0.5 + i * 0.618034) % 1)
      n.g = g; n.rr = rad(n.c.rank); n.lo = lo; n.hi = hi
      n.ax = cx + Math.cos(an) * n.rr; n.ay = cy + Math.sin(an) * n.rr
      if (i < names) n.show = true
    })
  })
  // Whoever is worth a call now is named, whichever slice they are in: the centre is what the eye is sent to.
  ns.filter(n => n.band === 1).sort((x, y) => y.c.rank - x.c.rank).slice(0, narrow ? 4 : 10).forEach(n => { n.show = true })
  ns.forEach(n => {
    n.cr = n.r + (n.show ? 11 : 3.5)
    // A mark stays inside its own band, so the three rings can be trusted. Where a band is too thin for the mark
    // (a narrow window), it sits on the band's middle.
    const inner = n.band === 1 ? R * 0.1 : (n.band === 2 ? r1 : r2) + n.r + 2.5
    const outer = (n.band === 1 ? r1 : n.band === 2 ? r2 : R) - n.r - 2.5
    n.dlo = inner <= outer ? Math.max(inner, n.rr - 12) : (inner + outer) / 2
    n.dhi = inner <= outer ? Math.max(n.dlo, Math.min(outer, n.rr + 12)) : n.dlo
  })

  ns.forEach((n, i) => { n.x = n.ax + ((i * 37) % 7 - 3) * 0.4; n.y = n.ay + ((i * 53) % 7 - 3) * 0.4 })
  for (let step = 0; step < 240; step++) {
    const pull = step < 170 ? 0.07 : 0.02
    for (const n of ns) { n.x += (n.ax - n.x) * pull; n.y += (n.ay - n.y) * pull }
    for (let i = 0; i < ns.length; i++) {
      for (let j = i + 1; j < ns.length; j++) {
        const p = ns[i], q = ns[j]
        let dx = q.x - p.x, dy = q.y - p.y
        const d = Math.hypot(dx, dy) || 0.01, min = p.cr + q.cr
        if (d < min) { const o = (min - d) / 2; dx /= d; dy /= d; p.x -= dx * o; p.y -= dy * o; q.x += dx * o; q.y += dy * o }
      }
    }
    for (const n of ns) {
      let an = Math.atan2(n.y - cy, n.x - cx)
      while (an < n.g.mid - Math.PI) an += 2 * Math.PI
      while (an > n.g.mid + Math.PI) an -= 2 * Math.PI
      an = clamp(an, n.lo, n.hi)
      const d = clamp(Math.hypot(n.x - cx, n.y - cy), n.dlo, n.dhi)
      n.x = cx + Math.cos(an) * d; n.y = cy + Math.sin(an) * d
    }
  }

  // A name goes where it is clear of the marks and of the names already down: under its mark, or over it, or
  // beside it. A name with nowhere clear to go is left off; pointing at the mark, or picking it, still shows it.
  const spot = (n, where) => {
    const w = Math.min(22, String(n.c.company).length) * 6.2 + 8, ring = n.c.reason ? 5 : 0
    if (where === 'below') return { x: n.x - w / 2, y: n.y + n.r + ring + 3, w, h: 14, tx: n.x, ty: n.y + n.r + ring + 14, anchor: 'middle' }
    if (where === 'above') return { x: n.x - w / 2, y: n.y - n.r - ring - 17, w, h: 14, tx: n.x, ty: n.y - n.r - ring - 6, anchor: 'middle' }
    if (where === 'right') return { x: n.x + n.r + ring + 4, y: n.y - 7, w, h: 14, tx: n.x + n.r + ring + 6, ty: n.y + 4, anchor: 'start' }
    return { x: n.x - n.r - ring - 4 - w, y: n.y - 7, w, h: 14, tx: n.x - n.r - ring - 6, ty: n.y + 4, anchor: 'end' }
  }
  const onMark = (b, self) => ns.some(m => {
    if (m === self) return false
    const reach = m.r + (m.c.reason ? 5.5 : 1.5), px = clamp(m.x, b.x, b.x + b.w), py = clamp(m.y, b.y, b.y + b.h)
    return Math.hypot(m.x - px, m.y - py) < reach
  })
  // The three band names are written in the gap at the top; a company's name keeps off them.
  const down = ns.length ? [r1, r2, R].map(r => ({ x: cx - 44, y: cy - r + 3, w: 88, h: 20 })) : []
  const onName = b => down.some(q => b.x < q.x + q.w && q.x < b.x + b.w && b.y < q.y + q.h && q.y < b.y + b.h)
  // A company's name stays on the face of the dial: off it are the slices' own names.
  const offFace = b => [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].some(corner => Math.hypot(corner[0] - cx, corner[1] - cy) > R - 3)
  ns.filter(n => n.show).sort((x, y) => y.c.rank - x.c.rank).forEach(n => {
    let found = null
    for (const where of ['below', 'above', 'right', 'left']) {
      const b = spot(n, where)
      if (!onMark(b, n) && !onName(b) && !offFace(b)) { found = b; break }
    }
    if (found) { n.lbl = found; down.push(found) } else n.show = false
  })
  // A page that is read, not worked (a map sent to someone), names every company it has a clear place for, the
  // nearest the centre first: there, nobody is pointing at marks to find out who they are.
  if (naming === 'all') ns.filter(n => !n.show).sort((x, y) => y.c.rank - x.c.rank).forEach(n => {
    for (const where of ['below', 'above', 'right', 'left']) {
      const b = spot(n, where)
      if (!onMark(b, n) && !onName(b) && !offFace(b)) { n.lbl = b; n.show = true; down.push(b); break }
    }
  })
  ns.forEach(n => { if (!n.lbl) n.lbl = spot(n, 'below') })

  // Each slice is named outside the rim, pushed out far enough that the corner of its caption clears the circle.
  groups.forEach(g => {
    const c = Math.cos(g.mid), s = Math.sin(g.mid), side = Math.abs(c) > 0.3
    let d = R + 12
    if (side) { const half = 26; while (Math.hypot(d * c, Math.max(0, d * Math.abs(s) - half)) < R + 12 && d < R + 80) d += 2 } else d = (R + 10) / Math.abs(s)
    g.px = cx + c * d; g.py = cy + s * d; g.where = !side ? (s < 0 ? 'top' : 'bottom') : c > 0 ? 'right' : 'left'
    g.avg = g.m.length ? Math.round(g.m.reduce((sum, n) => sum + n.c.score, 0) / g.m.length) : 0
  })
  return { W, H: Math.round(2 * R + top + (narrow ? 30 + groups.length * 21 : Math.max(66, under + 18))), narrow, ns, groups, cx, cy, R, r1, r2 }
}

const brackets = s => { const q = 5; return 'M' + -s + ',' + (-s + q) + 'V' + -s + 'H' + (-s + q) + 'M' + (s - q) + ',' + -s + 'H' + s + 'V' + (-s + q) + 'M' + s + ',' + (s - q) + 'V' + s + 'H' + (s - q) + 'M' + (-s + q) + ',' + s + 'H' + -s + 'V' + (s - q) }

function Squares({ score }) {
  const n = Math.max(1, Math.ceil(score / 20))
  return h('span', { className: 'stoa-fit', 'data-fit': n, title: 'Fit ' + n + ' of 5' }, '■'.repeat(n), h('s', null, '■'.repeat(5 - n)))
}

/** The picture. It draws, and reports what was picked; what a pick means is the map's business. */
function MapPicture({ market, list, lens, sizeBy, sel, shown, onPick, onLasso, onClear, onGrow, onSuggest, onReasons, shape }) {
  const say = gtmWords(shape, market)
  const box = useRef(null), drag = useRef(null), lassoed = useRef(false)
  const [W, setW] = useState(0)
  const [hover, setHover] = useState('')
  const [lasso, setLasso] = useState(null)
  useEffect(() => {
    const el = box.current
    if (!el) return undefined
    const read = () => setW(el.clientWidth)
    read()
    const watcher = new ResizeObserver(read)
    watcher.observe(el)
    return () => watcher.disconnect()
  }, [])
  const L = useMemo(() => (W ? dialLayout(list, lens, W, market.segments, sizeBy) : null), [list, lens, W, market.segments, sizeBy])
  const down = event => {
    if (!L || event.pointerType !== 'mouse' || event.button !== 0 || event.target.closest('.stoa-mapco, button')) return
    const b = box.current.getBoundingClientRect()
    const d = drag.current = { x: event.clientX - b.left, y: event.clientY - b.top, add: event.shiftKey, moved: false, r: null }
    const move = ev => {
      const x = ev.clientX - b.left, y = ev.clientY - b.top
      if (Math.abs(x - d.x) + Math.abs(y - d.y) > 6) d.moved = true
      if (!d.moved) return
      d.r = { l: Math.min(x, d.x), t: Math.min(y, d.y), w: Math.abs(x - d.x), h: Math.abs(y - d.y) }
      setLasso(d.r)
    }
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
      drag.current = null; setLasso(null)
      if (!d.moved || !d.r) return
      lassoed.current = true; setTimeout(() => { lassoed.current = false }, 0)
      onLasso(L.ns.filter(n => shown(n.c) && n.x >= d.r.l && n.x <= d.r.l + d.r.w && n.y >= d.r.t && n.y <= d.r.t + d.r.h).map(n => n.id), d.add)
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }
  const hovered = L && hover ? L.ns.find(n => n.id === hover) : null
  // The centre is for a company that fits and has a reason to call; fit alone leaves it one ring out. So on a map
  // where no reasons are recorded yet the centre is empty, and it says why and offers to go and look.
  const nobody = L && L.ns.length && !L.ns.some(n => n.band === 1)
  const toAsk = nobody ? list.filter(c => !c.reason && c.status !== 'tracked').sort((a, b) => b.score - a.score).slice(0, 6) : []
  const kin = n => hovered && n.g === hovered.g
  const f = v => Number(v.toFixed(1))
  const at = (r, an) => [L.cx + Math.cos(an) * r, L.cy + Math.sin(an) * r]
  const spoke = (an, key) => { const p = at(L.R * 0.1, an), q = at(L.R, an); return h('line', { key, className: 'sd-dial-line', x1: f(p[0]), y1: f(p[1]), x2: f(q[0]), y2: f(q[1]) }) }
  const capStyle = g => (g.where === 'right' ? { left: f(g.px), top: f(g.py), width: f(Math.max(60, Math.min(L.W - g.px - 8, 200))), transform: 'translateY(-50%)', textAlign: 'left' }
    : g.where === 'left' ? { right: f(L.W - g.px), top: f(g.py), width: f(Math.max(60, Math.min(g.px - 8, 200))), transform: 'translateY(-50%)', textAlign: 'right' }
      : { left: f(g.px), top: f(g.py), width: 190, transform: 'translate(-50%,' + (g.where === 'top' ? '-100%' : '0') + ')', textAlign: 'center' })
  // The note beside a mark stands clear of the mark and of its name, on whichever side has the room.
  const tipLeft = n => {
    const right = Math.max(n.x + n.r + 16, n.lbl.x + n.lbl.w + 8), left = Math.min(n.x - n.r - 16, n.lbl.x - 8) - 232
    return Math.max(4, right + 236 > L.W ? left : right)
  }
  const count = g => plural(g.m.length, say.thing, say.things) + (lens === 'held' ? ' · ' + Math.round(100 * g.m.length / L.ns.length) + '%' : ' · fit ' + g.avg)

  return h('div', { ref: box, className: 'stoa-map sd-dial', 'data-narrow': L && L.narrow ? '1' : '0', 'data-spot': hovered ? '1' : '0', style: { height: L ? L.H : 520 }, onPointerDown: down,
    onClick: event => { if (lassoed.current || event.target.closest('.stoa-mapco, button')) return; onClear() } },
  L ? h('svg', { className: 'stoa-mapsvg', width: L.W, height: L.H, viewBox: '0 0 ' + L.W + ' ' + L.H, role: 'group', 'aria-label': 'Market map: ' + market.name },
    h('defs', null, h('radialGradient', { id: 'sd-dial-shade' },
      h('stop', { offset: 0, style: { stopColor: 'var(--dial-face-hi)' } }), h('stop', { offset: 0.55, style: { stopColor: 'var(--dial-face)' } }), h('stop', { offset: 1, style: { stopColor: 'var(--dial-face-lo)' } }))),
    h('circle', { className: 'sd-dial-rim', cx: f(L.cx), cy: f(L.cy), r: f(L.R), fill: 'url(#sd-dial-shade)' }),
    h('circle', { className: 'sd-dial-zone', cx: f(L.cx), cy: f(L.cy), r: f(L.r1) }),
    h('circle', { className: 'sd-dial-line', cx: f(L.cx), cy: f(L.cy), r: f(L.r2), fill: 'none' }),
    L.groups.length ? [spoke(L.groups[0].a0, 's0')].concat(L.groups.map((g, index) => spoke(g.a1, 's' + (index + 1)))) : null,
    L.ns.map((n, index) => {
      const c = n.c, picked = sel.has(n.id)
      return h('g', { key: n.id, className: 'stoa-mapco sd-dial-co', 'data-state': c.status === 'tracked' ? 'in' : c.fresh ? 'fresh' : 'on', 'data-sel': picked ? '1' : '0', 'data-dim': shown(c) ? '0' : '1',
        'data-band': n.band, 'data-tone': toneOf(c.score), 'data-hot': c.reason && c.days !== null && c.days <= 16 ? '1' : '0', 'data-lit': !hovered ? '' : n === hovered ? 'hot' : kin(n) ? 'kin' : 'off',
        style: { transform: 'translate(' + n.x.toFixed(1) + 'px,' + n.y.toFixed(1) + 'px)' }, tabIndex: 0, role: 'button', 'aria-pressed': picked,
        'aria-label': c.company + ', fit ' + c.score + ' of 100, ' + say.bands[n.band - 1].toLowerCase() + (c.status === 'tracked' ? ', in the pipeline' : '') + (c.reason ? ', has ' + say.reason : ''),
        onClick: event => { event.stopPropagation(); onPick(n.id, event.shiftKey || event.metaKey || event.ctrlKey) },
        onKeyDown: event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onPick(n.id, event.shiftKey) } },
        onPointerEnter: event => { if (event.pointerType !== 'touch') setHover(n.id) }, onPointerLeave: () => setHover(''), onFocus: () => setHover(n.id), onBlur: () => setHover('') },
      h('g', { className: 'stoa-mappop', style: { animationDelay: Math.min(index * 12, 500) + 'ms' } },
        h('circle', { className: 'sd-dial-base', r: f(n.r + (c.reason ? 6.6 : 2.6)) }),
        c.reason ? h('circle', { className: 'sd-dial-sig', r: f(n.r + 4) }) : null,
        h('circle', { className: 'sd-dial-disc', r: f(n.r) }),
        h('circle', { className: 'sd-dial-edge', r: f(n.r) }),
        h('path', { className: 'stoa-mapbrk', d: brackets(Math.round(n.r + (c.reason ? 9 : 5))) })))
    }),
    L.ns.map(n => h('text', { key: 'l' + n.id, className: 'sd-dial-lbl', textAnchor: n.lbl.anchor, 'data-band': n.band,
      'data-on': (n.show || sel.has(n.id) || n === hovered) && shown(n.c) ? '1' : '0', 'data-sel': sel.has(n.id) ? '1' : '0', 'data-lit': !hovered ? '' : n === hovered ? 'hot' : 'off',
      style: { transform: 'translate(' + n.lbl.tx.toFixed(1) + 'px,' + n.lbl.ty.toFixed(1) + 'px)' } }, shortName(n.c.company)))) : null,
  L ? h('div', { className: 'stoa-mapover' },
    h('div', { className: 'stoa-maphint' }, 'Click to open · shift-click or drag to pick several'),
    L.ns.length ? [
      h('div', { key: 'b1', className: 'stoa-mapq sd-dial-band', style: { left: f(L.cx), top: f(L.cy - L.r1 + 8) } }, h('strong', null, say.bands[0])),
      h('div', { key: 'b2', className: 'stoa-mapq sd-dial-band', style: { left: f(L.cx), top: f(L.cy - L.r2 + 8) } }, say.bands[1]),
      h('div', { key: 'b3', className: 'stoa-mapq sd-dial-band', style: { left: f(L.cx), top: f(L.cy - L.R + 9) } }, say.bands[2])]
      : h('div', { className: 'stoa-mapq sd-dial-band', style: { left: f(L.cx), top: f(L.cy - 8) } }, 'No ' + say.things + ' on this map yet'),
    nobody ? h('div', { className: 'sd-dial-none', style: { left: f(L.cx), top: f(L.cy + 6), width: f(Math.max(96, 2 * L.r1 - 36)) } },
      h('b', null, say.nobody),
      L.r1 >= 96 ? h('span', null, say.nobodyWhy) : null,
      L.r1 >= 70 && onReasons && toAsk.length ? h('button', { type: 'button', className: 'stoa-btn', title: say.reasonsTitle(toAsk.length),
        onClick: () => onReasons(toAsk) }, 'Look for ' + say.reasons) : null) : null,
    L.groups.map((g, index) => {
      if (L.narrow) {
        const q = at(L.R + 11, g.mid), letter = String.fromCharCode(65 + index)
        return [h('div', { key: 'a' + g.name, className: 'sd-dial-cap', style: { left: f(q[0]), top: f(q[1]), transform: 'translate(-50%,-50%)' } }, h('b', null, letter)),
          h('div', { key: 'k' + g.name, className: 'sd-dial-cap sd-dial-keyline', style: { left: 10, top: f(L.cy + L.R + 24 + index * 21), width: f(L.W - 20) } }, h('b', null, letter + ' · ' + g.name), ' ', h('span', null, count(g)))]
      }
      return h('div', { key: lens + g.name, className: 'sd-dial-cap', 'data-where': g.where, 'data-lit': hovered && hovered.g === g ? '1' : '0', style: capStyle(g) },
        h('b', null, g.name), h('span', null, count(g)),
        lens !== 'held' && onGrow && g.name !== 'No segment yet' ? h('button', { type: 'button', className: 'stoa-btn sd-dial-grow', 'data-kind': 'quiet', title: 'Ask Hermes to find more companies for this segment', onClick: () => onGrow(g.name) }, '+ Grow') : null)
    }),
    lens !== 'held' && onSuggest && !L.narrow ? h('button', { type: 'button', className: 'stoa-btn sd-dial-more', 'data-kind': 'quiet', title: 'Ask Hermes who else has this problem', onClick: onSuggest }, say.next) : null,
    hovered ? h('div', { className: 'stoa-maptip', style: { left: tipLeft(hovered), top: Math.max(4, Math.min(L.H - 130, hovered.y - 24)) } },
      h('b', null, hovered.c.company), h(Squares, { score: hovered.c.score }),
      h('span', { className: 'stoa-sub' }, '  fit ' + hovered.c.score + (hovered.c.size ? ' · ' + hovered.c.size : '') + (say.people && hovered.c.uses ? ' at ' + hovered.c.uses : '')),
      h('div', { className: 'sd-dial-tipband', 'data-band': hovered.band }, say.bands[hovered.band - 1], hovered.c.status === 'tracked' ? ' · in the pipeline' : ''),
      hovered.c.signal ? h('div', null, h('span', { className: 'stoa-chip', 'data-tone': 'warn', 'data-wrap': '1' }, hovered.c.signal), agoWords(hovered.c.days) ? h('span', { className: 'stoa-sub' }, '  ' + agoWords(hovered.c.days)) : null) : null,
      hovered.c.why ? h('div', { className: 'stoa-sub' }, hovered.c.why) : null) : null,
    lasso ? h('div', { className: 'stoa-maplasso', style: { left: lasso.l, top: lasso.t, width: lasso.w, height: lasso.h } }) : null) : null)
}

/** The key to the marks, under the dial. */
function MapLegend({ shape, market }) {
  const say = gtmWords(shape, market)
  const key = (props, words) => h('span', null, h('i', { className: 'sd-dial-key', ...props }), words)
  return h('div', { className: 'sd-dial-legend' },
    key({ 'data-tone': 'good' }, 'Good fit'), key({ 'data-tone': 'okay' }, 'Okay'), key({ 'data-tone': 'weak' }, 'Weak'),
    key({ 'data-kind': 'in' }, say.solid), key({ 'data-kind': 'sig' }, say.ring), key({ 'data-kind': 'fresh' }, 'Dashed is new since you last looked'))
}
  return { MapLenses, MapPicture, MapLegend, dialLayout, toneOf, brackets }
})()
const DIAL_LENSES = DIAL.MapLenses, DialPicture = DIAL.MapPicture, MapLegend = DIAL.MapLegend
const MAP_LENSES = DIAL_LENSES
