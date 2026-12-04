// -- drawn in dots ---------------------------------------------------------------------------------
/** Where a piece sits on the heat ramp: place `index` of `count`, cold first. Read by the style block as --pos and --size. */
const heatAt = (index, count) => ({ '--size': Math.max(1, count) * 100 + '%', '--pos': (count > 1 ? (100 * index) / (count - 1) : 0) + '%' })

// The figure at the head of the desk is set in dots, five across and seven down, the way a sign board spells it.
// Each row is the five dots read as a number (16 is the left-hand dot); a narrow mark has two dots a row.
const DOTS = {
  0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 2, 4, 8, 31], 3: [31, 2, 4, 2, 1, 17, 14], 4: [2, 6, 10, 18, 31, 2, 2],
  5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8], 8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12],
  $: [4, 15, 20, 14, 5, 30, 4], '€': [6, 9, 28, 8, 28, 9, 6], '£': [6, 9, 8, 28, 8, 8, 31], k: [16, 16, 18, 20, 24, 20, 18], M: [17, 27, 21, 21, 17, 17, 17],
  '.': [0, 0, 0, 0, 0, 3, 3], ',': [0, 0, 0, 0, 3, 1, 2], ' ': null
}

function DotFigure({ text }) {
  const chars = [...String(text)]
  if (!chars.length || chars.some(ch => !(ch in DOTS))) return String(text)      // what it cannot spell is set in type
  const marks = []
  let x = 0
  chars.forEach((ch, at) => {
    const wide = DOTS[ch] && DOTS[ch].every(row => row < 4) ? 2 : 5
    ;(DOTS[ch] || []).forEach((row, y) => {
      for (let col = 0; col < wide; col++) {
        if ((row >> (wide - 1 - col)) & 1) marks.push(h('rect', { key: at + ':' + y + ':' + col, x: x + col + 0.1, y: y + 0.1, width: 0.8, height: 0.8 }))
      }
    })
    x += (DOTS[ch] ? wide : 2) + 1
  })
  return h('svg', { className: 'stoa-dotfig', viewBox: '0 0 ' + (x - 1) + ' 7', style: { aspectRatio: (x - 1) + ' / 7' }, role: 'img', 'aria-label': String(text) }, marks)
}

// The stoa itself. The plugin carries it as a grid of cells, one to a CSS pixel, and it is drawn here dot by dot
// on the screen's own pixels, so it is sharp at any size. A cell says how bright the stone is there, and whether
// it holds a dot on a dark theme and on a light one (see GET /art). On a dark theme the picture glows: a dot where
// the stone is bright. On a light theme the same stone is inked instead and the shade is left as paper, over a
// wash of its own colours. Either can be drawn in the heat colours or in one ink, the colour of the words. Left
// alone (`auto`) it is in colour on a dark theme and in one ink on a light one; the desk can fix it either way
// (Setup), and its name follows it.
const HEAT_AT = [0.33, 0.47, 0.59, 0.675, 0.78, 0.85, 0.925]      // the brightness at which each heat colour sits
const PAPER_RICH = 1.5, PAPER_DEEP = 0.66                         // on a light theme: how much richer, and how much deeper
const PAPER_WASH = 0.42, STONE_WASH = 0.3                         // and how strong the wash is under a name, and under the stoa
// One character is one cell, a number from 0 to 51: brightness * 4 + (a dot on a dark theme ? 2 : 0) + (a dot on a
// light theme ? 1 : 0). Brightness runs 1 to 11; 12 is an outline; 0 is nothing. The characters are the digits and
// the consonants and nothing else, so that no run of them can look like a word or a key to a scanner.
const CELL_OF = (() => {
  const of = new Uint8Array(128)
  ;[...'0123456789bcdfghjklmnpqrstvwxyzBCDFGHJKLMNPQRSTVWXYZ'].forEach((letter, value) => { of[letter.charCodeAt(0)] = value })
  return of
})()
const CELL_KINDS = 52, CELL_BRIGHTEST = 11, CELL_LINE = 12, CELL_WASH_FROM = 3

function unpack(piece) {
  const cells = new Uint8Array(piece.w * piece.h), text = piece.cells
  for (let i = 0; i < cells.length; i++) cells[i] = CELL_OF[text.charCodeAt(i) & 127]
  return cells
}

/** The theme as the pictures need it: whether the page is light, the colour of its words, and the heat colour for
    any brightness from 0 to 1 (as red, green and blue). */
function themeOf(el) {
  const style = getComputedStyle(el)
  // Any colour the theme can name, as red, green and blue: painted on one pixel and read back.
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  probe.canvas.width = probe.canvas.height = 1
  const see = colour => { probe.clearRect(0, 0, 1, 1); probe.fillStyle = colour; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3) }
  const mix = (from, to, k) => [0, 1, 2].map(i => from[i] + (to[i] - from[i]) * k)
  const stops = [1, 2, 3, 4, 5, 6, 7].map(n => see(style.getPropertyValue('--stoa-h' + n).trim()))
  const words = see(style.color)
  const paper = words[0] + words[1] + words[2] < 384        // dark words mean a light theme
  const heat = (t, inked) => {
    let at = 0
    while (at < 5 && t >= HEAT_AT[at + 1]) at++
    let colour = t <= HEAT_AT[0] ? mix([0, 0, 0], stops[0], 0.62 + (0.38 * t) / HEAT_AT[0])
      : t >= HEAT_AT[6] ? mix(stops[6], words, (0.7 * (t - HEAT_AT[6])) / (1 - HEAT_AT[6]))
        : mix(stops[at], stops[at + 1], (t - HEAT_AT[at]) / (HEAT_AT[at + 1] - HEAT_AT[at]))
    if (paper) {
      // On paper a dot has to be darker than the page to be seen at all, so each colour is made richer and
      // deeper; where a line is wanted (`inked`), the brightest are turned to ink as well.
      const grey = (colour[0] + colour[1] + colour[2]) / 3
      colour = colour.map(part => Math.min(255, Math.max(0, grey + (part - grey) * PAPER_RICH)) * PAPER_DEEP)
      if (inked && t >= HEAT_AT[5]) colour = mix(colour, words, 0.5)
    }
    return colour.map(Math.round)
  }
  return { paper, words, heat }
}

/** Whether to draw in one ink: the desk's choice, or by the theme when it has made none. */
const oneInk = (ink, paper) => ink === 'mono' || (ink !== 'color' && paper)

/** How strongly one ink shows for a brightness on a dark theme: the words' own colour, dimmer in shade. */
const glow = t => 0.34 + 0.66 * t

/** The fifteen brightnesses a name is drawn in, as colours. `inks[0]` is unused: 0 is no dot. */
function inksOf(el, ink) {
  const theme = themeOf(el), inks = [''], mono = oneInk(ink, theme.paper)
  for (let level = 1; level <= 15; level++) {
    inks.push(!mono ? 'rgb(' + theme.heat(level / 15, true).join(',') + ')'
      : 'rgba(' + theme.words.join(',') + ',' + (theme.paper ? 1 : glow(level / 15).toFixed(3)) + ')')
  }
  inks.paper = theme.paper
  inks.mono = mono
  return inks
}

/** Fit a canvas to its box on the screen's own pixels, cleared. Returns its size, or null while it has none. */
function fitted(el) {
  const ratio = window.devicePixelRatio || 1, box = el.getBoundingClientRect()
  const W = Math.round(box.width * ratio), H = Math.round(box.height * ratio)
  // Mid-layout a box can briefly measure far larger than it will settle at: drawing then would ask for more memory
  // than a canvas is given. Wait for the next size instead (the ResizeObserver in useDrawn calls again).
  if (!W || !H || W > 8192 || H > 8192 || W * H > 24e6) return null
  if (el.width !== W || el.height !== H) { el.width = W; el.height = H }
  const g = el.getContext('2d')
  if (!g) return null
  g.clearRect(0, 0, W, H)
  return { g, W, H, ratio }
}

function paint(el, piece, cells, ink) {
  const fit = fitted(el)
  if (!fit) return
  const { g, W, H, ratio } = fit
  const theme = themeOf(el), mono = oneInk(ink, theme.paper)
  // What each kind of cell looks like here: red, green, blue and how solid. Nothing where it stays 0.
  const look = new Uint8ClampedArray(CELL_KINDS * 4)
  for (let cell = 1; cell < CELL_KINDS; cell++) {
    const level = cell >> 2, dot = cell & (theme.paper ? 1 : 2), line = level === CELL_LINE, bright = level / CELL_BRIGHTEST
    let colour = null, solid = 1
    if (dot && mono) { colour = theme.words; solid = theme.paper || line ? 1 : glow(bright) }
    else if (dot) colour = line ? (theme.paper ? theme.words : theme.heat(0.93)) : theme.heat(bright)
    else if (theme.paper && !mono && level >= CELL_WASH_FROM && !line) { colour = theme.heat(bright); solid = STONE_WASH }
    if (colour) look.set([colour[0], colour[1], colour[2], 255 * solid], cell * 4)
  }
  const pitch = Math.max(1, Math.round(ratio))                      // a cell is one CSS pixel
  const left = W - piece.w * pitch, top = H - piece.h * pitch       // it sits in the right-hand foot of its box
  let image
  try { image = g.createImageData(W, H) } catch { return }          // no memory for it this moment: the next resize draws it
  const pixels = image.data
  for (let y = Math.max(0, Math.ceil(-top / pitch)); y < piece.h; y++) {
    for (let x = Math.max(0, Math.ceil(-left / pitch)); x < piece.w; x++) {
      const at = cells[y * piece.w + x] * 4
      if (!look[at + 3]) continue
      for (let j = 0; j < pitch; j++) {
        let to = ((top + y * pitch + j) * W + left + x * pitch) * 4
        for (let i = 0; i < pitch; i++, to += 4) { pixels[to] = look[at]; pixels[to + 1] = look[at + 1]; pixels[to + 2] = look[at + 2]; pixels[to + 3] = look[at + 3] }
      }
    }
  }
  g.putImageData(image, 0, 0)
}

/** Keep a canvas drawn: when it first shows, when its box changes size, when the fonts arrive, and when the theme
    changes. A theme change is seen from the canvas itself (the colour of its own text is looked at once a second),
    so nothing outside the plugin's own markup is watched. */
function useDrawn(canvas, draw, deps) {
  useEffect(() => {
    const el = canvas.current
    if (!el) return undefined
    let frame = 0
    const again = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => draw(el)) }
    again()
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(again)
    const size = new ResizeObserver(again)
    size.observe(el)
    let words = getComputedStyle(el).color
    const watch = setInterval(() => {
      if (document.hidden) return
      const now = getComputedStyle(el).color
      if (now !== words) { words = now; again() }
    }, 1000)
    return () => { cancelAnimationFrame(frame); size.disconnect(); clearInterval(watch) }
  }, deps)
}

function Art({ name, ink }) {
  const query = useQuery({ queryKey: ['stoa', 'art'], queryFn: () => rest('/art'), staleTime: Infinity, retry: false })
  const canvas = useRef(null)
  const piece = query.data && query.data.v === 3 && query.data[name]
  const cells = useRef(null)
  useDrawn(canvas, el => {
    if (!piece || !piece.cells) return
    if (!cells.current || cells.current.of !== piece) cells.current = { of: piece, grid: unpack(piece) }
    paint(el, piece, cells.current.grid, ink)
  }, [piece, ink])
  return h('canvas', { ref: canvas, className: 'stoa-art', 'aria-hidden': true })
}

// -- your own name, drawn the way the colonnade is ---------------------------------------------------
// Any name is set in the app's mono capitals off screen, read back as a grid of dots, and lit like the building:
// the light comes from the upper left, so each stroke is shaded as a column is, bright where an edge catches the
// light, sparse and blue in shadow, with one warm patch part-way along. The name stays whole: only the stoa
// itself comes apart at its far end.
// The name and where it sits are kept with the desk (POST /sign), so everyone who opens it sees the same thing.
const $typing = atom(null) // a name being typed on Setup, shown at the head of the page before it is saved

function paintName(el, text, side, ink) {
  const fit = fitted(el)
  if (!fit) return
  const { g, W, H, ratio } = fit
  const inks = inksOf(el, ink)
  const pitch = Math.max(2, Math.round(1.5 * ratio))
  const cols = Math.floor(W / pitch), rows = Math.floor(H / pitch)
  if (cols < 24 || rows < 10) return
  // 1. The name as a shape: three samples a dot each way.
  const S = 3, mw = cols * S, mh = rows * S
  const off = document.createElement('canvas')
  off.width = mw
  off.height = mh
  const o = off.getContext('2d', { willReadFrequently: true })
  const label = [...text.toUpperCase()], family = getComputedStyle(el).fontFamily
  const face = px => '700 ' + px + 'px ' + family
  o.font = face(100)
  const step = (o.measureText('M').width / 100) * 0.94    // a letter's width in ems: the mono face, set a little tight
  const room = mw - 4 * S
  let size = mh * 1.02                                    // capitals about three quarters of the box high
  // A long name is narrowed a little before it is made smaller.
  const squeeze = Math.min(1, Math.max(0.8, room / (label.length * step * size)))
  if (label.length * step * size * squeeze > room) size = room / (label.length * step * squeeze)
  const wide = label.length * step * size * squeeze, cap = size * 0.73
  const start = side === 'right' ? mw - wide - 2 * S : 2 * S          // against the right of its box, or the left
  o.font = face(size)
  o.textAlign = 'center'
  o.lineJoin = 'round'
  o.lineWidth = size * 0.05                               // a little weight added, so a stroke has room for its shading
  label.forEach((letter, index) => {
    o.setTransform(squeeze, 0, 0, 1, start + (index + 0.5) * step * size * squeeze, 0)
    o.fillText(letter, 0, (mh + cap) / 2)
    o.strokeText(letter, 0, (mh + cap) / 2)
  })
  o.setTransform(1, 0, 0, 1, 0, 0)
  const alpha = o.getImageData(0, 0, mw, mh).data
  const cover = new Float32Array(cols * rows)
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      let sum = 0
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) sum += alpha[((y * S + j) * mw + x * S + i) * 4 + 3]
      cover[y * cols + x] = sum / (255 * S * S)
    }
  }
  // 2. A soft copy of the shape: its slope at any dot says which way the nearest edge faces.
  const reach = Math.max(2, Math.round((size * 0.09) / S))
  const blur = (from, across) => {
    const to = new Float32Array(from.length), n = across ? cols : rows, m = across ? rows : cols
    for (let line = 0; line < m; line++) {
      for (let k = 0; k < n; k++) {
        let sum = 0
        for (let d = -reach; d <= reach; d++) {
          const q = Math.min(n - 1, Math.max(0, k + d))
          sum += from[across ? line * cols + q : q * cols + line]
        }
        to[across ? line * cols + k : k * cols + line] = sum / (2 * reach + 1)
      }
    }
    return to
  }
  const soft = blur(blur(cover, true), false)
  const at = (field, x, y) => field[Math.min(rows - 1, Math.max(0, y)) * cols + Math.min(cols - 1, Math.max(0, x))]
  const inside = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows && cover[y * cols + x] >= 0.5
  const dither = (x, y) => { const v = 52.9829189 * ((0.06711056 * x + 0.00583715 * y) % 1); return v - Math.floor(v) }
  const chance = (x, y, salt) => { const v = Math.sin(x * 12.9898 + y * 78.233 + salt * 37.719) * 43758.5453; return v - Math.floor(v) }
  const x0 = Math.floor(start / S), x1 = Math.ceil((start + wide) / S)        // where the name starts and ends, in dots
  const along = x => (x - x0) / Math.max(1, x1 - x0)
  const dots = Array.from({ length: 16 }, () => []), ground = Array.from({ length: 16 }, () => []), rim = Array.from({ length: 16 }, () => [])
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (!inside(x, y)) continue
      const gx = at(soft, x + 1, y) - at(soft, x - 1, y), gy = at(soft, x, y + 1) - at(soft, x, y - 1)
      const steep = Math.hypot(gx, gy)
      const lit = steep > 1e-4 ? ((0.8 * gx + 0.6 * gy) / steep) * Math.min(1, steep * reach * 1.7) : 0
      const warm = Math.exp(-((along(x) - 0.26) ** 2) / 0.022)
      const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)
      let t = 0.5 + 0.27 * lit + 0.24 * warm + 0.06 * (chance(x, y, 1) - 0.5)
      let odds = Math.min(1, Math.max(0, (t - 0.02) / 0.58)) ** 1.15
      if (edge) {
        t = lit > 0.1 ? 0.9 + 0.1 * warm : 0.36
        odds = lit > 0.1 ? 1 : 0.74
      } else if (inks.paper) t = Math.min(t, 0.83)           // on paper only an edge is ink: the lit patch stays warm
      const level = Math.min(15, Math.max(1, Math.round(t * 15)))
      if (edge && inks.paper) rim[level].push(x, y)          // on paper every edge is a whole line, lit or not
      else {
        ground[level].push(x, y)
        if (dither(x, y) < odds) dots[level].push(x, y)
      }
    }
  }
  // On paper the gaps between dots are the page showing through, which thins a letter out. So each letter is
  // first laid in as a wash of its own colours, and the dots are printed over it.
  if (inks.paper) {
    g.globalAlpha = inks.mono ? 0.1 : PAPER_WASH             // in one ink the wash is only a breath of it
    for (let level = 1; level <= 15; level++) {
      g.fillStyle = inks[level]
      const list = ground[level]
      for (let i = 0; i < list.length; i += 2) g.fillRect(list[i] * pitch, list[i + 1] * pitch, pitch, pitch)
    }
    g.globalAlpha = 1
    for (let level = 1; level <= 15; level++) {
      g.fillStyle = inks[level]
      const list = rim[level]
      for (let i = 0; i < list.length; i += 2) g.fillRect(list[i] * pitch, list[i + 1] * pitch, pitch, pitch)
    }
  }
  for (let level = 1; level <= 15; level++) {
    g.fillStyle = inks[level]
    const dot = level > 12 && pitch > 2 ? pitch : pitch - 1
    const list = dots[level]
    for (let i = 0; i < list.length; i += 2) g.fillRect(list[i] * pitch, list[i + 1] * pitch, dot, dot)
  }
}

function NameArt({ text, side, ink }) {
  const canvas = useRef(null)
  useDrawn(canvas, el => paintName(el, text, side, ink), [text, side, ink])
  return h('canvas', { ref: canvas, className: 'stoa-art stoa-nameart', role: 'img', 'aria-label': text })
}

// (Setup and Welcome say why with `why(error)`.)
function Unavailable({ error, loading }) {
  return h('div', { className: 'stoa stoa-scroll' }, h(Style), h('div', { className: 'stoa-eyebrow' }, 'Stoa'),
    h('p', { className: 'stoa-sub', style: { marginTop: 8 } }, loading ? 'Opening the desk…'
      : (STANDALONE ? 'The desk is not answering. Quit Stoa and open it again.' : 'The desk is not answering. Enable the stoa plugin for this profile (hermes plugins enable stoa), restart the gateway, and it appears here.')),
    !loading && error ? h('p', { className: 'stoa-sub' }, String(error.message || error)) : null)
}
