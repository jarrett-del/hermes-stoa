// The dial inside a downloaded market map. One self-contained script: it reads the companies from the page itself,
// asks nothing of any server, and draws the map the way the GTM tab draws it: one round face, a slice for
// each segment, and who to call first nearest the centre.
//
// Where the marks sit is the GTM tab's own code: page.py writes `dialLayout` from desktop/plugin.js in where the line
// below says so, so the page and the tab cannot drift apart. How a company is scored and ranked follows
// mapCompanies in the plugin's page (a test holds the two together).
(() => {
'use strict';
const D = JSON.parse(document.getElementById('sm-data').textContent);
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const hashOf = text => { let n = 2166136261; for (let i = 0; i < text.length; i++) { n ^= text.charCodeAt(i); n = Math.imul(n, 16777619); } return n >>> 0; };
/*DIAL-LAYOUT*/
// The words come with the companies: a map kept with a recruiting pipeline is a talent map, and says so (page.py, SAY).
const SAY = D.say;
const BANDS = SAY.bands;
// A number set in dots, five across and seven down, the way the desk sets the figure at its head.
const DOTS = { 0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 2, 4, 8, 31], 3: [31, 2, 4, 2, 1, 17, 14], 4: [2, 6, 10, 18, 31, 2, 2],
  5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8], 8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12] };
function dotfig(text) {
  let x = 0, marks = '';
  [...String(text)].forEach(ch => { (DOTS[ch] || []).forEach((row, y) => { for (let col = 0; col < 5; col++) if ((row >> (4 - col)) & 1) marks += '<rect x="' + (x + col + 0.1) + '" y="' + (y + 0.1) + '" width=".8" height=".8"/>'; }); x += 6; });
  return '<svg class="stoa-dotfig" viewBox="0 0 ' + (x - 1) + ' 7" style="aspect-ratio:' + (x - 1) + ' / 7" role="img" aria-label="' + esc(text) + '">' + marks + '</svg>';
}
const HOW = {
  seg: SAY.how_seg,
  held: SAY.how_held,
  landscape: 'Grouped by sector into plain market plates — sized and sorted by call readiness.',
  proof: 'Every entry checked against each requirement. Click a header to filter, or a mark to inspect the evidence.',
  matrix: 'Fit score vertically against timing signal horizontally — upper right holds the best first calls.'
};
const S = { view: 'dial', lens: 'seg', sel: '', quick: 'all', find: '', facet: null, weights: {}, expanded: {}, proofPick: null, short: [], note: '', copied: false };
let LIST = [], L = null, ML = null, DELTA = {}, hover = '', drawn = false;
const box = $('sm-map'), svg = $('sm-svg'), over = $('sm-over'), tip = $('sm-tip'), side = $('sm-side');
const landBox = $('sm-land'), proofBox = $('sm-proof'), matBox = $('sm-matrix');
const f = v => Number(v.toFixed(1));
const squares = score => { const n = Math.max(1, Math.ceil(score / 20)); return '<span class="stoa-fit" data-fit="' + n + '" title="Fit ' + n + ' of 5">' + '■'.repeat(n) + '<s>' + '■'.repeat(5 - n) + '</s></span>'; };
const toneColor = score => toneOf(score) === 'good' ? 'var(--dial-good)' : toneOf(score) === 'okay' ? 'var(--dial-okay)' : 'var(--dial-weak)';
const weightWords = ['Off', 'Nice', 'Matters', 'Must'];

function deltaBadge(id) {
  const d = DELTA[id] || 0;
  if (!d) return '';
  return '<span class="pg-delta" data-dir="' + (d > 0 ? 'up' : 'down') + '" title="Rank change under current weights">' + (d > 0 ? '↑' + d : '↓' + Math.abs(d)) + '</span>';
}

function markSvg(c, picked, size) {
  const s = size || 18, r = s * 0.34, stroke = toneColor(c.score), tracked = c.status === 'tracked', cx = s / 2;
  return '<svg class="sd-mark-svg" width="' + s + '" height="' + s + '" viewBox="0 0 ' + s + ' ' + s + '" aria-hidden="true">' +
    (c.reason ? '<circle cx="' + cx + '" cy="' + cx + '" r="' + f(r + 3) + '" fill="none" stroke="var(--dial-amber)" stroke-width="1.2" stroke-dasharray="2.4 1.8"/>' : '') +
    '<circle cx="' + cx + '" cy="' + cx + '" r="' + f(r) + '" fill="' + (tracked ? stroke : 'var(--dial-face)') + '" stroke="' + stroke + '" stroke-width="' + (picked ? '2.2' : '1.8') + '"/>' +
    (picked ? '<circle cx="' + cx + '" cy="' + cx + '" r="' + f(r + 4.4) + '" fill="none" stroke="var(--ui-text-primary)" stroke-width="1.1"/>' : '') + '</svg>';
}

function proofGlyph(state) {
  const stroke = state === 'yes' ? 'var(--dial-good)' : state === 'miss' ? 'var(--dial-amber)' : 'color-mix(in oklab, var(--dial-ink) 26%, transparent)';
  return '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">' +
    '<circle cx="9" cy="9" r="6.2" fill="none" stroke="' + stroke + '" stroke-width="' + (state === 'yes' ? '1.5' : '1.2') + '"' + (state === 'none' ? ' stroke-dasharray="2.2 2"' : '') + '/>' +
    (state === 'yes' ? '<circle cx="9" cy="9" r="2.7" fill="var(--dial-good)"/>' : state === 'miss' ? '<line x1="6.4" y1="9" x2="11.6" y2="9" stroke="var(--dial-amber)" stroke-width="1.5" stroke-linecap="round"/>' : '') + '</svg>';
}

function companies(weightsMap) {
  const wMap = weightsMap || S.weights;
  const own = Object.values(wMap).some(w => w !== 2), now = new Date(D.today + 'T12:00:00').getTime(), out = [];
  D.segments.forEach(segment => segment.companies.forEach(c => {
    let score = clamp(Number(c.fit) || 3, 1, 5) * 20, weighed = false;
    const reqs = c.requirements || [];
    if (own && reqs.length) {
      let total = 0, got = 0, missed = false;
      reqs.forEach(req => { const w = wMap[req.label] === undefined ? 2 : wMap[req.label]; if (!w) return; total += w; if (req.shown) got += w; else if (w === 3) missed = true; });
      if (total) { score = Math.round(100 * got / total); if (missed) score = Math.min(score, 35); weighed = true; }
    }
    const buyer = (c.people || [])[0] || null;                 // what the rank counts, as the Stoa page does
    const lead = (c.people || []).find(p => !p.gone) || null;      // who to ask for: someone still there
    const days = c.signal && c.signal_date ? Math.max(0, Math.round((now - new Date(c.signal_date + 'T12:00:00').getTime()) / 86400000)) : null;
    // No reason to call is 0. `spread` is only where such a dot is drawn, so they do not all sit on one spot: never shown, never ranked.
    const timing = !c.signal ? 0 : days === null || isNaN(days) ? 58 : clamp(Math.round(100 - days * 0.9), 30, 100);
    out.push(Object.assign({}, c, { segment: c.segment || segment.name, score, weighed, buyer, lead, reason: Boolean(c.signal), days: isNaN(days) ? null : days, timing, spread: 6 + hashOf(c.id) % 14, uses: c.uses || '',
      rank: Math.round(score * 0.65 + timing * 0.35) + (buyer ? 2 : 0) }));
  }));
  return out;
}

const BASE_RANK_POS = (() => {
  const pos = {};
  companies({}).sort((a, b) => b.rank - a.rank).forEach((c, i) => { pos[c.id] = i; });
  return pos;
})();

function computeDeltas() {
  if (!Object.values(S.weights).some(w => w !== 2)) { DELTA = {}; return; }
  const out = {};
  LIST.slice().sort((a, b) => b.rank - a.rank).forEach((c, i) => {
    const base = BASE_RANK_POS[c.id];
    if (base !== undefined && base !== i) out[c.id] = base - i;
  });
  DELTA = out;
}

function shown(c) {
  if (S.find && !(c.company + ' ' + (c.location || '') + ' ' + c.segment + ' ' + c.uses).toLowerCase().includes(S.find)) return false;
  if (S.quick === 'reason' && !c.signal) return false;
  if (S.quick === 'open' && c.status === 'tracked') return false;
  if (S.quick === 'best' && c.score < 80) return false;
  if (S.facet && S.facet.kind === 'uses' && c.uses !== S.facet.value) return false;
  if (S.facet && S.facet.kind === 'req' && !(c.requirements || []).some(r => r.label === S.facet.value && r.shown)) return false;
  return true;
}

function drawThesis() {
  const el = $('sm-thesis');
  if (!el) return;
  if (!D.requirements || !D.requirements.length) { el.hidden = true; return; }
  const weighed = Object.values(S.weights).some(w => w !== 2);
  el.hidden = false;
  el.dataset.weighed = weighed ? '1' : '0';
  const pills = D.requirements.map(label => {
    const w = S.weights[label] === undefined ? 2 : S.weights[label];
    return '<button type="button" class="pg-thesis-pill" data-act="cycle-w" data-label="' + esc(label) + '" data-w="' + w + '" title="Click to cycle weight (' + weightWords[w] + ')">' +
      '<span class="pg-thesis-pname">' + esc(label) + '</span><span class="pg-thesis-pw">' + weightWords[w] + '</span></button>';
  }).join('');
  el.innerHTML = '<div class="pg-thesis-left"><span class="pg-thesis-lbl">Thesis</span>' + pills + '</div>' +
    '<div class="pg-thesis-right">' +
    (weighed ? '<button type="button" class="pg-thesis-link" data-act="reset">Reset</button>' : '') +
    '<button type="button" class="pg-thesis-link" data-act="tune">Weights</button></div>';
}

function drawMap() {
  if (S.view !== 'dial') return;
  const W = box.clientWidth;
  if (!W) return;
  L = dialLayout(LIST, S.lens, W, D.segments, 'people', 'all');
  hover = ''; tip.hidden = true;
  box.style.height = L.H + 'px'; box.dataset.narrow = L.narrow ? '1' : '0'; box.dataset.spot = '0';
  svg.setAttribute('width', L.W); svg.setAttribute('height', L.H); svg.setAttribute('viewBox', '0 0 ' + L.W + ' ' + L.H);
  const at = (r, an) => [L.cx + Math.cos(an) * r, L.cy + Math.sin(an) * r];
  const spoke = an => { const p = at(L.R * 0.1, an), q = at(L.R, an); return '<line class="sd-dial-line" x1="' + f(p[0]) + '" y1="' + f(p[1]) + '" x2="' + f(q[0]) + '" y2="' + f(q[1]) + '"/>'; };
  const centre = 'cx="' + f(L.cx) + '" cy="' + f(L.cy) + '"';
  let s = '<defs><radialGradient id="sd-dial-shade"><stop offset="0" style="stop-color:var(--dial-face-hi)"/><stop offset="0.55" style="stop-color:var(--dial-face)"/><stop offset="1" style="stop-color:var(--dial-face-lo)"/></radialGradient></defs>' +
    '<circle class="sd-dial-rim" ' + centre + ' r="' + f(L.R) + '" fill="url(#sd-dial-shade)"/><circle class="sd-dial-zone" ' + centre + ' r="' + f(L.r1) + '"/><circle class="sd-dial-line" ' + centre + ' r="' + f(L.r2) + '" fill="none"/>';
  if (L.groups.length) s += spoke(L.groups[0].a0) + L.groups.map(g => spoke(g.a1)).join('');
  s += L.ns.map((n, i) => {
    const c = n.c, picked = S.sel === n.id;
    return '<g class="stoa-mapco sd-dial-co" data-id="' + esc(n.id) + '" data-state="' + (c.status === 'tracked' ? 'in' : 'on') + '" data-sel="' + (picked ? 1 : 0) + '" data-dim="' + (shown(c) ? 0 : 1) + '" data-band="' + n.band +
      '" data-tone="' + toneOf(c.score) + '" data-hot="' + (c.reason && c.days !== null && c.days <= 16 ? 1 : 0) + '" style="transform:translate(' + n.x.toFixed(1) + 'px,' + n.y.toFixed(1) + 'px)" tabindex="0" role="button" aria-pressed="' + picked +
      '" aria-label="' + esc(c.company + ', fit ' + c.score + ' of 100, ' + BANDS[n.band - 1].toLowerCase() + (c.status === 'tracked' ? ', ' + String(SAY.in_pipe_one || '').toLowerCase() : '') + (c.reason ? ', ' + SAY.has_reason : '')) + '">' +
      '<g' + (drawn ? '' : ' class="stoa-mappop" style="animation-delay:' + Math.min(i * 12, 500) + 'ms"') + '><circle class="sd-dial-base" r="' + f(n.r + (c.reason ? 6.6 : 2.6)) + '"/>' +
      (c.reason ? '<circle class="sd-dial-sig" r="' + f(n.r + 4) + '"/>' : '') + '<circle class="sd-dial-disc" r="' + f(n.r) + '"/><circle class="sd-dial-edge" r="' + f(n.r) + '"/>' +
      '<path class="stoa-mapbrk" d="' + brackets(Math.round(n.r + (c.reason ? 9 : 5))) + '"/></g></g>';
  }).join('');
  s += L.ns.map(n => '<text class="sd-dial-lbl" data-id="' + esc(n.id) + '" text-anchor="' + n.lbl.anchor + '" data-band="' + n.band + '" data-on="' + ((n.show || S.sel === n.id) && shown(n.c) ? 1 : 0) + '" data-sel="' + (S.sel === n.id ? 1 : 0) +
    '" style="transform:translate(' + n.lbl.tx.toFixed(1) + 'px,' + n.lbl.ty.toFixed(1) + 'px)">' + esc(shortName(n.c.company)) + '</text>').join('');
  svg.innerHTML = s;

  const count = g => plural(g.m.length, SAY.things[0], SAY.things[1]) + (S.lens === 'held' ? ' · ' + Math.round(100 * g.m.length / L.ns.length) + '%' : ' · fit ' + g.avg);
  const cap = g => (g.where === 'right' ? 'left:' + f(g.px) + 'px;top:' + f(g.py) + 'px;width:' + f(Math.max(60, Math.min(L.W - g.px - 8, 200))) + 'px;transform:translateY(-50%);text-align:left'
    : g.where === 'left' ? 'right:' + f(L.W - g.px) + 'px;top:' + f(g.py) + 'px;width:' + f(Math.max(60, Math.min(g.px - 8, 200))) + 'px;transform:translateY(-50%);text-align:right'
      : 'left:' + f(g.px) + 'px;top:' + f(g.py) + 'px;width:190px;transform:translate(-50%,' + (g.where === 'top' ? '-100%' : '0') + ');text-align:center');
  let o = '<div class="stoa-maphint">Press a ' + esc(SAY.things[0]) + ' for the evidence</div>';
  if (L.ns.length) o += '<div class="stoa-mapq sd-dial-band" style="left:' + f(L.cx) + 'px;top:' + f(L.cy - L.r1 + 8) + 'px"><strong>' + esc(BANDS[0]) + '</strong></div>' +
    '<div class="stoa-mapq sd-dial-band" style="left:' + f(L.cx) + 'px;top:' + f(L.cy - L.r2 + 8) + 'px">' + esc(BANDS[1]) + '</div><div class="stoa-mapq sd-dial-band" style="left:' + f(L.cx) + 'px;top:' + f(L.cy - L.R + 9) + 'px">' + esc(BANDS[2]) + '</div>';
  else o += '<div class="stoa-mapq sd-dial-band" style="left:' + f(L.cx) + 'px;top:' + f(L.cy - 8) + 'px">No ' + esc(SAY.things[1]) + ' on this map yet</div>';
  // The centre is for a company that fits and has a reason to call. With no reasons recorded it is empty, and says why.
  if (L.ns.length && !L.ns.some(n => n.band === 1)) o += '<div class="sd-dial-none" style="left:' + f(L.cx) + 'px;top:' + f(L.cy + 6) + 'px;width:' + f(Math.max(96, 2 * L.r1 - 36)) + 'px"><b>' + esc(SAY.nobody) + '</b>' +
    (L.r1 >= 96 ? '<span>' + esc(SAY.nobody_why) + '</span>' : '') + '</div>';
  o += L.groups.map((g, index) => {
    if (L.narrow) {
      const q = at(L.R + 11, g.mid), letter = String.fromCharCode(65 + index);
      return '<div class="sd-dial-cap" style="left:' + f(q[0]) + 'px;top:' + f(q[1]) + 'px;transform:translate(-50%,-50%)"><b>' + letter + '</b></div>' +
        '<div class="sd-dial-cap sd-dial-keyline" style="left:10px;top:' + f(L.cy + L.R + 24 + index * 21) + 'px;width:' + f(L.W - 20) + 'px"><b>' + letter + ' · ' + esc(g.name) + '</b> <span>' + count(g) + '</span></div>';
    }
    return '<div class="sd-dial-cap" data-where="' + g.where + '" data-group="' + index + '" style="' + cap(g) + '"><b>' + esc(g.name) + '</b><span>' + count(g) + '</span></div>';
  }).join('');
  over.innerHTML = o;
  drawn = true;
}

function drawLandscape() {
  if (!landBox || S.view !== 'landscape') return;
  const groups = D.segments.map((seg, idx) => {
    const items = LIST.filter(c => c.segment === seg.name).sort((a, b) => b.rank - a.rank);
    const avg = items.length ? Math.round(items.reduce((a, c) => a + c.score, 0) / items.length) : 0;
    const ready = items.filter(c => bandOf(c.rank) === 1).length;
    const greenfield = Boolean(SAY.in_pipe_one) && items.length > 0 && items.every(c => c.status !== 'tracked');
    const exp = Boolean(S.expanded[seg.name]), limit = exp || items.length <= 7 ? items.length : 6;
    const tiles = items.slice(0, limit).map(c => {
      const picked = S.sel === c.id, ok = shown(c);
      return '<button type="button" class="pg-land-tile" data-act="open-inline" data-id="' + esc(c.id) + '" data-sel="' + (picked ? 1 : 0) + '" data-dim="' + (ok ? 0 : 1) + '">' +
        markSvg(c, picked, 18) +
        '<div class="pg-land-main"><div class="pg-land-name"><span>' + esc(shortName(c.company)) + '</span>' + deltaBadge(c.id) + '</div>' +
        '<div class="pg-land-sub">' + esc(c.signal || c.size || c.location || BANDS[bandOf(c.rank) - 1]) + '</div></div>' +
        '<div class="pg-land-score"><b>' + c.score + '</b>' + squares(c.score) + '</div></button>';
    }).join('');
    return '<section class="pg-land-card" data-greenfield="' + (greenfield ? 1 : 0) + '">' +
      '<div class="pg-land-head"><div><span class="pg-land-idx">' + String(idx + 1).padStart(2, '0') + (greenfield ? ' · GREENFIELD' : '') + '</span>' +
      '<span class="pg-land-title">' + esc(seg.name) + '</span><span class="pg-land-count">' + items.length + '</span></div>' +
      '<div class="pg-land-hright">' + (ready ? '<span class="pg-land-now">' + ready + ' now</span>' : '') + '<span>fit ' + avg + '</span></div></div>' +
      (seg.description ? '<p class="pg-land-desc">' + esc(seg.description) + '</p>' : '') +
      '<div class="pg-land-bar" data-tone="' + toneOf(avg) + '"><i style="width:' + clamp(avg, 4, 100) + '%"></i></div>' +
      '<div class="pg-land-list">' + (tiles || '<p class="stoa-sub">None in this group.</p>') + '</div>' +
      (items.length > 7 ? '<button type="button" class="pg-land-grow" data-act="expand-seg" data-seg="' + esc(seg.name) + '">' + (exp ? 'Show top 6' : 'Show all ' + items.length + ' →') + '</button>' : '') +
      '</section>';
  }).join('');
  landBox.innerHTML = '<div class="pg-land-grid">' + groups + '</div>';
}

function drawProof() {
  if (!proofBox || S.view !== 'proof') return;
  const reqs = D.requirements || [];
  const headCols = reqs.map(label => {
    const checked = LIST.filter(c => (c.requirements || []).some(r => r.label === label)).length;
    const have = LIST.filter(c => (c.requirements || []).some(r => r.label === label && r.shown)).length;
    const pct = checked ? Math.round(100 * have / checked) : 0;
    const active = Boolean(S.facet && S.facet.kind === 'req' && S.facet.value === label);
    return '<th><button type="button" class="pg-proof-thbtn" data-facet="req" data-value="' + esc(label) + '" data-on="' + (active ? 1 : 0) + '" aria-pressed="' + active + '">' +
      '<span class="pg-proof-thlbl">' + esc(label) + '</span>' +
      '<span class="pg-proof-thstat"><span>' + have + '/' + checked + '</span><u><i style="width:' + pct + '%"></i></u></span></button></th>';
  }).join('');

  let rowsHtml = '', rankIdx = 0;
  D.segments.forEach(seg => {
    const items = LIST.filter(c => c.segment === seg.name).sort((a, b) => b.rank - a.rank);
    if (!items.length) return;
    rowsHtml += '<tr class="pg-proof-group"><td colspan="' + (reqs.length + 2) + '">' + esc(seg.name) + ' · ' + items.length + '</td></tr>';
    items.forEach(c => {
      rankIdx += 1;
      const picked = S.sel === c.id, ok = shown(c);
      const cells = reqs.map((label, ri) => {
        const req = (c.requirements || []).find(r => r.label === label);
        const state = !req ? 'none' : req.shown ? 'yes' : 'miss';
        return '<td class="pg-proof-td"><button type="button" class="pg-proof-mark" data-act="proof-pick" data-id="' + esc(c.id) + '" data-ri="' + ri + '" title="' + esc(label) + '">' + proofGlyph(state) + '</button></td>';
      }).join('');
      rowsHtml += '<tr data-act="open-inline" data-id="' + esc(c.id) + '" data-sel="' + (picked ? 1 : 0) + '" data-dim="' + (ok ? 0 : 1) + '">' +
        '<td class="pg-proof-sticky"><div class="pg-proof-co"><span class="pg-proof-rank">' + String(rankIdx).padStart(2, '0') + '</span>' + markSvg(c, picked, 16) +
        '<span class="pg-proof-coname">' + esc(c.company) + '</span>' + deltaBadge(c.id) + '</div>' +
        '<div class="pg-proof-cosub">' + (c.score + ' fit' + (c.signal ? ' · ' + esc(c.signal) : '')) + '</div></td>' +
        cells +
        '<td>' + (c.signal ? esc(c.signal) : '<span class="stoa-sub">—</span>') + '</td></tr>';
    });
  });

  let popHtml = '';
  if (S.proofPick) {
    const pc = LIST.find(x => x.id === S.proofPick.id), prLabel = reqs[S.proofPick.ri];
    const pr = pc && prLabel ? (pc.requirements || []).find(r => r.label === prLabel) : null;
    if (pc && prLabel) {
      const status = !pr ? 'Not assessed' : pr.shown ? 'Verified match' : 'No evidence found';
      popHtml = '<div class="pg-proof-pop"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b>' + esc(pc.company) + '</b>' +
        '<button type="button" class="pg-shortbtn" data-act="proof-close">Close</button></div>' +
        '<div class="pg-proof-popreq">' + esc(prLabel) + ' · ' + status + '</div>' +
        '<div class="pg-proof-popquote">' + esc(pr && pr.evidence ? pr.evidence : pr && pr.shown ? 'Shown against the brief.' : 'No qualifying evidence recorded yet.') + '</div></div>';
    }
  }

  const visCount = LIST.filter(shown).length;
  proofBox.innerHTML = '<div class="pg-proof-bar"><span>Showing ' + visCount + ' of ' + LIST.length + ' ' + esc(SAY.things[1]) + '</span><span>Click any header to filter · click a mark for evidence</span></div>' +
    '<div class="pg-proof-scroll"><table class="pg-proof-table"><thead><tr><th class="pg-proof-sticky">' + esc(SAY.things[3]) + '</th>' + headCols + '<th>Why now</th></tr></thead>' +
    '<tbody>' + rowsHtml + '</tbody></table></div>' + popHtml;
}

function drawMatrix() {
  if (!matBox || S.view !== 'matrix') return;
  const W = Math.max(380, (matBox.clientWidth || 680) - 24);
  const H = Math.round(clamp(W * 0.62, 340, 500));
  const ml = 48, mr = 22, mt = 24, mb = 38, pw = W - ml - mr, ph = H - mt - mb;
  const px = t => ml + (clamp(t, 0, 100) / 100) * pw;
  const py = sc => mt + (1 - clamp(sc, 0, 100) / 100) * ph;
  const midX = px(50), midY = py(70);

  const placed = LIST.map(c => {
    const h = hashOf(c.id), ang = (h % 360) * Math.PI / 180, rad = ((h >> 8) % 9) - 2;
    const x = clamp(px(c.reason ? c.timing : c.spread) + Math.cos(ang) * rad, ml + 14, W - mr - 14);
    const y = clamp(py(c.score) + Math.sin(ang) * rad, mt + 14, H - mb - 14);
    const band = bandOf(c.rank), r = band === 1 ? 8.5 : band === 2 ? 7 : 5.8;
    return { c, id: c.id, x, y, r, band };
  });

  const nodes = placed.map(n => {
    const c = n.c, picked = S.sel === n.id;
    return '<g class="stoa-mapco sd-dial-co" data-id="' + esc(n.id) + '" data-state="' + (c.status === 'tracked' ? 'in' : 'on') + '" data-sel="' + (picked ? 1 : 0) + '" data-dim="' + (shown(c) ? 0 : 1) + '" data-band="' + n.band +
      '" data-tone="' + toneOf(c.score) + '" data-hot="' + (c.reason && c.days !== null && c.days <= 16 ? 1 : 0) + '" style="transform:translate(' + f(n.x) + 'px,' + f(n.y) + 'px)" tabindex="0" role="button" aria-pressed="' + picked + '">' +
      '<circle class="sd-dial-base" r="' + f(n.r + (c.reason ? 6 : 2.4)) + '"/>' +
      (c.reason ? '<circle class="sd-dial-sig" r="' + f(n.r + 3.6) + '"/>' : '') +
      '<circle class="sd-dial-disc" r="' + f(n.r) + '"/><circle class="sd-dial-edge" r="' + f(n.r) + '"/>' +
      '<path class="stoa-mapbrk" d="' + brackets(Math.round(n.r + (c.reason ? 8.5 : 4.5))) + '"/></g>';
  }).join('');

  const topIds = new Set(LIST.filter(shown).sort((a, b) => b.rank - a.rank).slice(0, 12).map(x => x.id));
  const labels = placed.map(n => {
    const showLbl = S.sel === n.id || (topIds.has(n.id) && shown(n.c));
    return '<text class="pg-matrix-lbl" data-id="' + esc(n.id) + '" data-on="' + (showLbl ? 1 : 0) + '" data-top="' + (n.band === 1 ? 1 : 0) + '" data-sel="' + (S.sel === n.id ? 1 : 0) +
      '" text-anchor="' + (n.x > ml + pw * 0.72 ? 'end' : 'start') + '" style="transform:translate(' + f(n.x + (n.x > ml + pw * 0.72 ? -n.r - 8 : n.r + 8)) + 'px,' + f(n.y + 3.5) + 'px)">' + esc(shortName(n.c.company)) + '</text>';
  }).join('');

  const hLines = [20, 40, 60, 80, 100].map(v => '<line class="pg-matrix-gridline" x1="' + ml + '" y1="' + f(py(v)) + '" x2="' + (W - mr) + '" y2="' + f(py(v)) + '"/>' +
    '<text class="pg-matrix-axis" x="' + (ml - 8) + '" y="' + f(py(v) + 3.5) + '" text-anchor="end">' + v + '</text>').join('');
  const vLines = [25, 50, 75, 100].map(v => '<line class="pg-matrix-gridline" x1="' + f(px(v)) + '" y1="' + mt + '" x2="' + f(px(v)) + '" y2="' + (H - mb) + '"/>').join('');

  matBox.dataset.spot = '0';
  ML = placed;
  matBox.innerHTML = '<svg id="sm-msvg" class="pg-matrix-svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' +
    '<rect class="pg-matrix-face" x="' + ml + '" y="' + mt + '" width="' + pw + '" height="' + ph + '"/>' +
    '<rect class="pg-matrix-zone" x="' + f(midX) + '" y="' + mt + '" width="' + f(W - mr - midX) + '" height="' + f(midY - mt) + '"/>' +
    hLines + vLines +
    '<line class="pg-matrix-mid" x1="' + f(midX) + '" y1="' + mt + '" x2="' + f(midX) + '" y2="' + (H - mb) + '"/>' +
    '<line class="pg-matrix-mid" x1="' + ml + '" y1="' + f(midY) + '" x2="' + (W - mr) + '" y2="' + f(midY) + '"/>' +
    '<text class="pg-matrix-qlbl" data-call="1" x="' + (W - mr - 8) + '" y="' + (mt + 15) + '" text-anchor="end">Act now · Fit + Signal</text>' +
    '<text class="pg-matrix-qlbl" x="' + (ml + 8) + '" y="' + (mt + 15) + '">Watch · Strong fit</text>' +
    '<text class="pg-matrix-qlbl" x="' + (W - mr - 8) + '" y="' + (H - mb - 8) + '" text-anchor="end">Signal only</text>' +
    '<text class="pg-matrix-qlbl" x="' + (ml + 8) + '" y="' + (H - mb - 8) + '">Longer horizon</text>' +
    '<text class="pg-matrix-axis" x="' + f(ml + pw / 2) + '" y="' + (H - 8) + '" text-anchor="middle">Timing &amp; signal →</text>' +
    '<text class="pg-matrix-axis" x="14" y="' + f(mt + ph / 2) + '" text-anchor="middle" transform="rotate(-90 14 ' + f(mt + ph / 2) + ')">Fit score →</text>' +
    nodes + labels + '</svg><div id="sm-mtip" class="stoa-maptip" hidden></div>';
}

/** Pointing at a mark names it, lights its slice and quiets the rest. Nothing is redrawn: only what is lit changes. */
function point(id) {
  if (!L || id === hover) return;
  hover = id;
  const n = id ? L.ns.find(x => x.id === id) : null;
  box.dataset.spot = n ? '1' : '0';
  svg.querySelectorAll('.sd-dial-co').forEach(el => { const m = n && L.ns.find(x => x.id === el.dataset.id); el.dataset.lit = !n ? '' : m === n ? 'hot' : m && m.g === n.g ? 'kin' : 'off'; });
  svg.querySelectorAll('.sd-dial-lbl').forEach(el => { const m = L.ns.find(x => x.id === el.dataset.id); el.dataset.lit = !n ? '' : m === n ? 'hot' : 'off';
    el.dataset.on = m && (m.show || S.sel === m.id || m === n) && shown(m.c) ? '1' : '0'; });
  over.querySelectorAll('.sd-dial-cap[data-group]').forEach(el => { el.dataset.lit = n && L.groups[Number(el.dataset.group)] === n.g ? '1' : '0'; });
  if (!n) { tip.hidden = true; return; }
  const c = n.c;
  tip.innerHTML = '<b>' + esc(c.company) + '</b>' + squares(c.score) + '<span class="stoa-sub">  fit ' + c.score + (c.size ? ' · ' + esc(c.size) : '') + (SAY.kind === 'people' && c.uses ? ' at ' + esc(c.uses) : '') + '</span>' +
    '<div class="sd-dial-tipband" data-band="' + n.band + '">' + BANDS[n.band - 1] + (c.status === 'tracked' ? ' · ' + esc(String(SAY.in_pipe_one || '').toLowerCase()) : '') + '</div>' +
    (c.signal ? '<div><span class="stoa-chip">' + esc(c.signal) + '</span>' + (agoWords(c.days) ? '<span class="stoa-sub">  ' + agoWords(c.days) + '</span>' : '') + '</div>' : '') +
    (c.why ? '<div class="stoa-sub">' + esc(c.why) + '</div>' : '');
  const right = Math.max(n.x + n.r + 16, n.lbl.x + n.lbl.w + 8), left = Math.min(n.x - n.r - 16, n.lbl.x - 8) - 232;
  tip.style.left = Math.max(4, right + 236 > L.W ? left : right) + 'px'; tip.style.top = Math.max(4, Math.min(L.H - 130, n.y - 24)) + 'px';
  tip.hidden = false;
}

function pointMatrix(id) {
  const mtip = $('sm-mtip'), msvg = $('sm-msvg');
  if (!ML || !mtip || !msvg) return;
  const n = id ? ML.find(x => x.id === id) : null;
  matBox.dataset.spot = n ? '1' : '0';
  msvg.querySelectorAll('.sd-dial-co').forEach(el => { el.dataset.lit = !n ? '' : el.dataset.id === n.id ? 'hot' : 'off'; });
  msvg.querySelectorAll('.pg-matrix-lbl').forEach(el => { const same = n && el.dataset.id === n.id; el.dataset.lit = !n ? '' : same ? 'hot' : 'off'; if (same) el.dataset.on = '1'; });
  if (!n) { mtip.hidden = true; return; }
  const c = n.c;
  mtip.innerHTML = '<b>' + esc(c.company) + '</b>' + squares(c.score) + '<span class="stoa-sub">  fit ' + c.score + (c.reason ? ' · signal ' + c.timing : ' · no signal') + '</span>' +
    '<div class="sd-dial-tipband" data-band="' + n.band + '">' + BANDS[n.band - 1] + '</div>' +
    (c.signal ? '<div><span class="stoa-chip">' + esc(c.signal) + '</span></div>' : '');
  const w = matBox.clientWidth || 600, left = n.x + 260 > w ? n.x - 252 : n.x + 18;
  mtip.style.left = Math.max(6, left) + 'px'; mtip.style.top = Math.max(6, Math.min(matBox.clientHeight - 120, n.y - 20)) + 'px';
  mtip.hidden = false;
}

function drawShortlist() {
  const inShort = new Set(S.short);
  document.querySelectorAll('[data-act="short"]').forEach(b => {
    const on = inShort.has(b.dataset.id);
    b.setAttribute('aria-pressed', on);
    b.textContent = on ? '★ Shortlisted' : '☆ Shortlist';
  });
  const bar = $('sm-shortlist');
  if (!bar) return;
  const picked = S.short.map(id => LIST.find(c => c.id === id)).filter(Boolean);
  if (!picked.length) { bar.hidden = true; return; }
  bar.hidden = false;
  const chips = picked.map(c =>
    '<span class="pg-shortchip"><button type="button" class="pg-open" data-act="open" data-id="' + esc(c.id) + '">' + esc(shortName(c.company)) + '</button>' +
    '<button type="button" class="pg-open" data-act="short" data-id="' + esc(c.id) + '" aria-label="Remove ' + esc(c.company) + '">×</button></span>'
  ).join('');
  if (!$('sm-shortnote')) {
    bar.innerHTML = '<span class="pg-shortbar-head" id="sm-shorthead"></span><div class="pg-shortbar-picks" id="sm-shortpicks"></div>' +
      '<input id="sm-shortnote" type="text" placeholder="Add a note for this shortlist…" aria-label="Shortlist note">' +
      '<div class="pg-shortbar-acts"><button type="button" class="pg-shortcopy" id="sm-shortcopy"></button><button type="button" class="pg-shortclear" data-act="short-clear">Clear</button></div>';
    $('sm-shortnote').value = S.note;
    $('sm-shortnote').addEventListener('input', e => { S.note = e.target.value; S.copied = false; drawShortlist(); });
    $('sm-shortcopy').addEventListener('click', copyShortlist);
  }
  if ($('sm-shortnote') && document.activeElement !== $('sm-shortnote')) $('sm-shortnote').value = S.note;
  $('sm-shorthead').textContent = picked.length + ' shortlisted';
  $('sm-shortpicks').innerHTML = chips;
  $('sm-shortcopy').textContent = S.copied ? 'Copied ✓' : 'Copy shortlist';
}

function copyShortlist() {
  const picked = S.short.map(id => LIST.find(c => c.id === id)).filter(Boolean);
  if (!picked.length) return;
  const lines = [D.name + ' — Shortlist (' + D.today + ')'];
  if (S.note.trim()) lines.push('Note: ' + S.note.trim());
  lines.push('');
  picked.forEach((c, i) => {
    lines.push((i + 1) + '. ' + c.company + ' (' + c.segment + ', fit ' + c.score + ')' + (c.signal ? ' — ' + c.signal : '') + (c.domain ? ' · ' + c.domain : ''));
  });
  const text = lines.join('\n');
  const markCopied = () => { S.copied = true; drawShortlist(); setTimeout(() => { S.copied = false; drawShortlist(); }, 1800); };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(markCopied, () => fallbackCopy(text, markCopied));
  } else fallbackCopy(text, markCopied);
}

function fallbackCopy(text, done) {
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); } catch (_) {}
  document.body.removeChild(ta);
  done();
}

/** The panel beside the dial. With nothing picked it says how to read the dial and who is nearest its centre, a line
    each, so it is never taller than the dial. With a company picked it is that company, and scrolls if it must. */
function drawSide() {
  const c = S.sel ? LIST.find(x => x.id === S.sel) : null;
  let h;
  if (c) {
    const band = bandOf(c.rank), site = c.domain ? (/^https?:\/\//.test(c.domain) ? c.domain : 'https://' + c.domain) : '';
    const on = S.short.includes(c.id);
    h = '<div class="stoa-eyebrow">' + esc(c.segment) + (c.also ? ' · also fits ' + esc(c.also) : '') + '</div><h3>' + esc(c.company) + '</h3>' +
      (site ? '<a href="' + esc(site) + '" rel="noreferrer noopener">' + esc(c.domain) + '</a>' : '') +
      '<div class="pg-score"><span class="stoa-eyebrow">' + (c.weighed ? 'Fit, by these weights' : 'Fit') + ' · <span class="pg-bandtag" data-band="' + band + '">' + BANDS[band - 1] + '</span>' + deltaBadge(c.id) + '</span><b>' + c.score + '</b>' + squares(c.score) + '</div>' +
      (c.why ? '<p>' + esc(c.why) + '</p>' : '') +
      (c.signal ? '<div class="pg-now" style="grid-template-columns:minmax(0,1fr);gap:2px"><span>Why now</span><div>' + esc(c.signal) + '<small>' + esc(agoWords(c.days) || 'no date on it') + '</small></div></div>' : '') +
      ((c.requirements || []).length ? '<div style="margin-top:16px">' + c.requirements.map(req => '<div class="pg-req" data-on="' + (req.shown ? 1 : 0) + '"><span>' + (req.shown ? '✓' : '–') + '</span><span><b>' + esc(req.label) + '</b><br><span class="stoa-sub">' + (req.shown ? esc(req.evidence || 'Shown') : 'No evidence found') + '</span></span></div>').join('') + '</div>' : '') +
      '<dl class="pg-facts"><dt>' + (SAY.kind === 'people' ? 'Title' : 'Size') + '</dt><dd>' + esc(c.size || 'Not known') + '</dd>' + (c.location ? '<dt>Where</dt><dd>' + esc(c.location) + '</dd>' : '') + '<dt>' + esc(SAY.uses_fact) + '</dt><dd>' + esc(c.uses || 'Not known') + '</dd>' +
      (c.status === 'tracked' ? '<dt>Pipeline</dt><dd>Already a record</dd>' : '') +
      (c.lead ? '<dt>' + esc(SAY.ask_for || '') + '</dt><dd>' + esc([c.lead.name, c.lead.title].filter(Boolean).join(', ')) + '</dd>' : '') +
      (/^https?:\/\//.test(c.source || '') ? '<dt>Source</dt><dd><a href="' + esc(c.source) + '" rel="noreferrer noopener">' + esc(c.source.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').slice(0, 60)) + '</a></dd>' : '') + '</dl>' +
      '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:16px">' +
      '<button type="button" class="pg-shortbtn" data-act="short" data-id="' + esc(c.id) + '" aria-pressed="' + on + '">' + (on ? '★ Shortlisted' : '☆ Shortlist') + '</button>' +
      '<button class="pg-btn" style="margin-top:0" data-act="clear">← Back to the whole map</button></div>';
  } else {
    const seen = LIST.filter(shown), count = band => seen.filter(x => bandOf(x.rank) === band).length;
    const near = seen.slice().sort((a, b) => b.rank - a.rank).slice(0, 7);
    h = '<div class="stoa-eyebrow">How to read it</div><div class="pg-bands">' +
      BANDS.map((name, i) => [name, SAY.band_why[i]]).map((band, i) =>
        '<div class="pg-band" data-band="' + (i + 1) + '"><i></i><span><b>' + band[0] + '</b><small>' + band[1] + '</small></span><em>' + count(i + 1) + '</em></div>').join('') + '</div>' +
      '<div class="pg-near"><div class="stoa-eyebrow">Nearest the centre</div>' + (near.length ? near.map((x, i) => '<button class="pg-row" data-act="open" data-id="' + esc(x.id) + '" title="' + esc(x.company) + '"><i>' + String(i + 1).padStart(2, '0') + '</i><b>' + esc(x.company) + deltaBadge(x.id) + '</b>' + squares(x.score) + '</button>').join('')
        : '<p class="stoa-sub">No ' + esc(SAY.things[0]) + ' matches what is picked above.</p>') + '</div>' +
      '<p class="stoa-sub" style="margin:14px 0 0">Press a ' + esc(SAY.things[0]) + ', here or on the map, for the evidence.</p>';
  }
  side.innerHTML = h; side.scrollTop = 0;
}

/** Beside the dial the panel is as tall as the dial's card, so nothing is left empty under either. Under it, on a
    narrow page, it is as tall as what is in it. */
function fitSide() {
  side.style.height = '';
  if (window.matchMedia('(min-width: 980px)').matches && window.matchMedia('screen').matches) side.style.height = Math.max(460, $('sm-card').offsetHeight) + 'px';
}

/** Who to call first, on a map with nothing written down about it: the five nearest the centre, with the reason. */
function drawCalls() {
  const el = $('sm-calls');
  if (!el || el.dataset.auto !== '1') return;
  el.innerHTML = LIST.filter(c => c.status !== 'tracked').sort((a, b) => b.rank - a.rank).slice(0, 6).map((c, i) =>
    '<article class="pg-call"><span class="pg-call-n">' + dotfig(String(i + 1).padStart(2, '0')) + '</span><div><div class="stoa-eyebrow">' + esc(c.segment) + '</div>' +
    '<h3><button type="button" class="pg-open" data-act="open" data-id="' + esc(c.id) + '" title="Show it on the map">' + esc(c.company) + '</button>' + deltaBadge(c.id) + '</h3><p>' + esc(c.why || '') + '</p>' +
    '<div class="pg-call-foot">' +
    (c.signal ? '<span class="pg-mono">Why now · ' + esc(c.signal) + (agoWords(c.days) ? ' · ' + agoWords(c.days) : '') + '</span>' : '<span></span>') +
    '<button type="button" class="pg-shortbtn" data-act="short" data-id="' + esc(c.id) + '" aria-pressed="false" title="Add to your shortlist">☆ Shortlist</button></div></div></article>').join('');
}

function drawBar() {
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === S.view));
  const lensGroup = $('sm-lenses'); if (lensGroup) lensGroup.hidden = S.view !== 'dial';
  const leg = document.querySelector('.pg-legend'); if (leg) leg.hidden = S.view === 'landscape' || S.view === 'proof';
  box.hidden = S.view !== 'dial';
  if (landBox) landBox.hidden = S.view !== 'landscape';
  if (proofBox) proofBox.hidden = S.view !== 'proof';
  if (matBox) matBox.hidden = S.view !== 'matrix';

  document.querySelectorAll('[data-lens]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lens === S.lens));
  const facet = S.facet; S.facet = null;                       // each quick filter's count is of the whole map
  document.querySelectorAll('[data-quick]').forEach(b => { b.setAttribute('aria-pressed', b.dataset.quick === S.quick); const q = S.quick; S.quick = b.dataset.quick; b.querySelector('i').textContent = LIST.filter(shown).length; S.quick = q; });
  S.facet = facet;
  document.querySelectorAll('[data-facet]').forEach(b => b.setAttribute('aria-pressed', Boolean(S.facet) && S.facet.kind === b.dataset.facet && S.facet.value === b.dataset.value));
  const howTxt = S.view === 'dial' ? HOW[S.lens] : HOW[S.view];
  $('sm-how').textContent = howTxt + (S.facet ? '  Lit up: ' + S.facet.label + '. Press it again to light them all.' : '');
  document.querySelectorAll('[data-band-of]').forEach(el => { const c = LIST.find(x => x.id === el.dataset.bandOf); const band = c ? bandOf(c.rank) : 0; el.dataset.band = band; el.textContent = band ? BANDS[band - 1] : ''; });
  document.querySelectorAll('[data-now]').forEach(el => { const n = LIST.filter(c => c.segment === el.dataset.now && c.rank >= CALL && c.status !== 'tracked').length; el.textContent = n ? n + ' ' + SAY.now : ''; });
  drawThesis();
  if (!D.requirements.length) return;
  const weighed = Object.values(S.weights).some(w => w !== 2);
  $('sm-weights').innerHTML = D.requirements.map(label => { const w = S.weights[label] === undefined ? 2 : S.weights[label]; const checked = LIST.filter(c => (c.requirements || []).some(r => r.label === label)), have = checked.filter(c => c.requirements.find(r => r.label === label).shown).length;
    return '<div class="pg-weight"><span>' + esc(label) + '<small>' + (checked.length ? have + ' of ' + checked.length + ' show it' : 'not checked') + '</small></span><span class="pg-seg">' +
      weightWords.map((word, i) => '<button data-act="weight" data-label="' + esc(label) + '" data-w="' + i + '" aria-pressed="' + (w === i) + '">' + word + '</button>').join('') + '</span></div>'; }).join('') +
    (weighed ? '<button class="pg-btn" data-act="reset">Back to the fit as recorded</button>' : '');
  $('sm-weighnote').textContent = weighed ? 'Fit is worked out from these weights, for every company that was checked against the requirements.' : 'Change how much a requirement counts and the map re-scores itself. Nothing is saved; reload to start again.';
}

function render() {
  LIST = companies(S.weights);
  computeDeltas();
  if (S.sel && !LIST.some(c => c.id === S.sel)) S.sel = '';
  drawBar();
  drawMap();
  drawLandscape();
  drawProof();
  drawMatrix();
  drawSide();
  fitSide();
  drawCalls();
  drawShortlist();
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-view],[data-lens],[data-quick],[data-facet],[data-act]');
  if (!b) return;
  if (b.dataset.view) { S.view = b.dataset.view; S.proofPick = null; }
  else if (b.dataset.lens) S.lens = b.dataset.lens;
  else if (b.dataset.quick) S.quick = b.dataset.quick;
  else if (b.dataset.facet) { const on = S.facet && S.facet.kind === b.dataset.facet && S.facet.value === b.dataset.value; S.facet = on ? null : { kind: b.dataset.facet, value: b.dataset.value, label: (b.dataset.facet === 'uses' ? SAY.use_facet : 'companies that show: ') + b.dataset.value }; }
  else if (b.dataset.act === 'clear') S.sel = '';
  else if (b.dataset.act === 'open') S.sel = b.dataset.id;
  else if (b.dataset.act === 'open-inline') S.sel = S.sel === b.dataset.id ? '' : b.dataset.id;
  else if (b.dataset.act === 'expand-seg') S.expanded[b.dataset.seg] = !S.expanded[b.dataset.seg];
  else if (b.dataset.act === 'proof-pick') { e.stopPropagation(); S.sel = b.dataset.id; S.proofPick = { id: b.dataset.id, ri: Number(b.dataset.ri) }; }
  else if (b.dataset.act === 'proof-close') S.proofPick = null;
  else if (b.dataset.act === 'tune') { const tune = $('sm-what'); if (tune) { tune.open = true; tune.scrollIntoView({ behavior: 'smooth', block: 'center' }); } return; }
  else if (b.dataset.act === 'weight') S.weights[b.dataset.label] = Number(b.dataset.w);
  else if (b.dataset.act === 'cycle-w') { const cur = S.weights[b.dataset.label] === undefined ? 2 : S.weights[b.dataset.label]; const next = cur === 2 ? 3 : cur === 3 ? 1 : cur === 1 ? 0 : 2; S.weights[b.dataset.label] = next; }
  else if (b.dataset.act === 'reset') S.weights = {};
  else if (b.dataset.act === 'short') { const id = b.dataset.id, i = S.short.indexOf(id); if (i >= 0) S.short.splice(i, 1); else S.short.push(id); S.copied = false; drawShortlist(); return; }
  else if (b.dataset.act === 'short-clear') { S.short = []; S.note = ''; S.copied = false; drawShortlist(); return; }
  render();
  // Picked from somewhere else on the page (a first call, a company's entry, a requirement): go to the map, where it now shows.
  if ((b.dataset.facet && S.facet && !b.closest('#sm-live')) || (b.dataset.act === 'open' && !b.closest('#sm-live'))) $('map').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('sm-find').addEventListener('input', e => { S.find = e.target.value.toLowerCase().trim(); render(); });
const mark = e => (e.target.closest ? e.target.closest('.sd-dial-co') : null);
const pick = id => { S.sel = S.sel === id ? '' : id; render(); };
svg.addEventListener('click', e => { const g = mark(e); if (g) { e.stopPropagation(); pick(g.dataset.id); } });
svg.addEventListener('keydown', e => { const g = mark(e); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(g.dataset.id); } });
svg.addEventListener('pointerover', e => { const g = mark(e); if (g && e.pointerType !== 'touch') point(g.dataset.id); });
svg.addEventListener('pointerout', e => { const to = e.relatedTarget; if (!to || !to.closest || !to.closest('.sd-dial-co')) point(''); });
svg.addEventListener('focusin', e => { const g = mark(e); if (g) point(g.dataset.id); });
svg.addEventListener('focusout', () => point(''));
box.addEventListener('click', () => { if (S.sel) { S.sel = ''; render(); } });
if (matBox) {
  matBox.addEventListener('click', e => { const g = mark(e); if (g) { e.stopPropagation(); pick(g.dataset.id); } else if (S.sel) { S.sel = ''; render(); } });
  matBox.addEventListener('keydown', e => { const g = mark(e); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(g.dataset.id); } });
  matBox.addEventListener('pointerover', e => { const g = mark(e); if (g && e.pointerType !== 'touch') pointMatrix(g.dataset.id); });
  matBox.addEventListener('pointerout', e => { const to = e.relatedTarget; if (!to || !to.closest || !to.closest('.sd-dial-co')) pointMatrix(''); });
}
let lastW = 0, wait = 0;
new ResizeObserver(() => {
  const card = $('sm-card'), w = card ? card.clientWidth : box.clientWidth;
  if (Math.abs(w - lastW) < 2) return;
  lastW = w;
  clearTimeout(wait);
  wait = setTimeout(() => { drawMap(); drawMatrix(); fitSide(); }, 60);
}).observe($('sm-card') || box);
$('sm-live').hidden = false;
lastW = ($('sm-card') || box).clientWidth; render();
})();
