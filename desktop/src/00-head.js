/**
 * Stoa in the Hermes Desktop app and the Webapp.
 *
 * One file for the app to load, with no build step for whoever installs the plugin. It is made from the files in
 * desktop/src by desktop/build.py and kept in the repository: edit those files, run the script, commit both.
 *
 * It adds a Stoa page (Today, the pipeline, the market map, the activity
 * log and Setup), a live pane that sits beside the conversation, and five components the agent
 * can draw inside a reply: a record card, a market map, the review of a list someone sent in, the
 * day (Today's lists, with their buttons) and one report. Each names its pipeline when the desk has
 * more than one, so it shows that pipeline whatever the page is showing.
 *
 * Everything here talks to the plugin's own backend (/api/plugins/stoa, the same routes the web
 * dashboard tab uses) through ctx.rest. A button or a form saves at once, with no model involved;
 * when a click calls for writing, one line is sent into the open chat (host.composer.submit, the
 * same as typing it) and the agent writes the draft there. The page, which has no chat beside it,
 * keeps a conversation of its own for its talk box (see "talking to the desk" below).
 */
import * as SDK from '@hermes/plugin-sdk'
import { atom, host, queryClient, useQuery, useValue } from '@hermes/plugin-sdk'
import { Component, createContext, createElement as h, useContext, useEffect, useMemo, useRef, useState } from 'react'

let rest = null // ctx.rest, set in register()
let storage = null // ctx.storage, set in register()
// The talk box is a thin shell over Hermes's own parts wherever the app hands them to a plugin: the model menu the
// real chat box uses, the app's message renderer, and the gateway's own way of attaching a file. Each is looked up
// rather than assumed, so on a Hermes without one the page falls back to its own plain version instead of breaking.
const { ModelCatalogMenu, ModelMenuCloseContext, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, MessageTextContent } = SDK
const APP_MENU = Boolean(ModelCatalogMenu && ModelMenuCloseContext && DropdownMenu && DropdownMenuContent && DropdownMenuItem && DropdownMenuTrigger)
const STANDALONE = Boolean(SDK.STANDALONE)
// A host may add to the page. Each of these is looked up where it is used and used only if it is there, so under
// Hermes, which has none of them, the page is as it always was. The Stoa Mac app has them all (its web/sdk.js):
//   SDK.RecordRemove, SDK.RecordExtra, SDK.WelcomeExtra, SDK.EffortPick     parts it draws in the page's own places
//   SDK.onLooking, SDK.onNavState, SDK.onTab, SDK.onJump, SDK.onTour,       what the page tells it, and what it asks
//   SDK.onPreview, SDK.onDeskVisible, SDK.isDeskVisible, SDK.openSearch,    of the page
//   SDK.mapIntent
//   window.__stoaOpenSetup, window.__stoaCsvMap, window.__stoaOpenAsset     things it does in the page's place
//   window.__stoaSetup                                                      the Setup tab's own part, set here for it

/** Draws `children`; if they throw while drawing, draws `fallback` instead and says so once in the console. The app's
    parts are the app's to change, and a change there must cost the page a nicer menu, never the page. */
class Guard extends Component {
  constructor(props) { super(props); this.state = { failed: false } }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error) { console.warn('[stoa] ' + (this.props.what || 'a part of the app') + ' could not be drawn; using the plain one.', error) }
  render() { return this.state.failed ? this.props.fallback : this.props.children }
}

// What the pane and the page are narrowed to. One store, so both show the same thing. `stage` is
// not a filter: it is the stage picked out on the board, where every column keeps its cards.
const NO_FILTER = { text: '', owner: '', group: '', stage: '', due: false, quiet: false }
const $filter = atom({ ...NO_FILTER })
function setFilter(patch) {
  const next = { ...$filter.get(), ...patch }
  $filter.set(next)
  // Only whose records and which group are remembered between visits. Anything that hides records
  // for a moment (a search, due, quiet, a picked-out stage) starts clear, so nothing looks missing.
  if (storage) storage.set('filter', { owner: next.owner, group: next.group })
}
const filtering = f => Boolean(f.text || f.owner || f.group || f.due || f.quiet)
function matches(deal, f) {
  if (f.owner && deal.owner !== f.owner) return false
  if (f.group && deal.group !== f.group) return false
  if ((f.due || f.quiet) && !((f.due && deal.due) || (f.quiet && deal.stale && !deal.due))) return false
  if (!f.text) return true
  return [deal.name, deal.company, deal.group, deal.next_step, deal.owner, deal.stage_label].join(' ').toLowerCase().includes(f.text.toLowerCase())
}
const STATE = ['stoa', 'state']
// The pipeline a part drawn in a chat belongs to ('main', 'p2', ...), handed down to the record, map and report inside it so
// every read and every button names it. Null on the page and in the pane: they follow the page's own pipeline ($pipe).
const InPipe = createContext(null)
const inPipe = pipe => (pipe ? { pipeline: pipe } : {})
const refresh = () => queryClient.invalidateQueries({ queryKey: ['stoa'] })
const $tab = atom('today') // the page's pillar: today | pipeline | market | cash | reports | setup (legacy aliases: database, activity)
const $todaySub = atom('briefing') // Today sub-view: briefing | activity
const $cashSub = atom('overview') // Cash sub-view: overview | delivery | invoices
const $activeDeal = atom(null) // deal currently inspected in drawer or open full-page: { id, name, company, stage_label }
const $pins = atom([]) // pinned records/accounts/companies/clients across sessions
const $recents = atom([]) // recently viewed records/accounts/companies/clients
const $createModal = atom(null) // universal quick-create modal: null | { kind: 'deal' | 'account' | 'person' | 'log' }
const $triage = atom(false) // distraction-free Morning Triage queue on Today (⌘E)
const $callMode = atom('') // deal ID currently open in Live Call Mode (⇧⌘C)
// A call that is still being written up, by record: the notes, the timer and the wrap-up choices. Kept as it is
// typed, so reloading the page or restarting the app does not lose it. It is kept with the host's own storage where
// the host has one: the Stoa app keeps that beside the desk, so the draft is there at the next launch and goes when
// the desk is erased. (It was kept in the browser's storage, which the Stoa app's window does not get back after a
// restart, and which is outside the desk's folder.) Where there is no such storage, the browser's is used.
const $callDrafts = (() => {
  const KEY = 'stoa.callDrafts'
  let kept = null, from          // what was read, and which storage it was read from
  const read = () => {
    try { return (storage ? storage.get('callDrafts', {}) : JSON.parse(localStorage.getItem(KEY) || '{}')) || {} } catch { return {} }      // nothing kept, or storage is off
  }
  const all = () => {
    if (!kept || from !== storage) { kept = new Map(Object.entries(read())); from = storage }       // the host's storage arrives a moment after the page starts
    return kept
  }
  const keep = () => {
    const plain = Object.fromEntries(all())
    try { if (storage) storage.set('callDrafts', plain); else localStorage.setItem(KEY, JSON.stringify(plain)) } catch { /* storage is off or full: the draft lasts while the page is open */ }
  }
  return {
    get: id => all().get(id),
    set: (id, draft) => { all().set(id, draft); keep() },
    delete: id => { all().delete(id); keep() },
  }
})()
const $savedViews = atom([]) // custom 1-click Board/Velocity views pinned in the sidebar
const $boardPicked = atom([]) // multi-selected deal IDs on Pipeline -> Board
const $ribbonMode = atom('value') // Live Pipeline Ribbon sizing metric: value | count | weighted
const $ribbonConv = atom(false) // Optional inline stage-to-stage conversion drawer on Pipeline -> Board
const ROLE_PRESETS = ['Economic Buyer', 'Champion', 'Technical Evaluator', 'Finance / Legal', 'Exec Sponsor', 'Blocker']
function roleInfo(text) {
  const raw = String(text || '').trim()
  if (!raw) return null
  const low = raw.toLowerCase()
  if (/block|skeptic|detract|competitor/.test(low)) return { kind: 'blocker', short: 'Blocker' }
  if (/budget|sign|economic|approv|cfo|decision|auth/.test(low)) return { kind: 'buyer', short: 'Economic Buyer' }
  if (/champion|advocate|internal|sponsor|exec/.test(low)) return { kind: 'champion', short: 'Champion' }
  if (/tech|eval|architect|security|infosec|\bit\b|eng|cto/.test(low)) return { kind: 'evaluator', short: 'Evaluator' }
  if (/procure|legal|finance|counsel|purchas|vendor/.test(low)) return { kind: 'finance', short: 'Finance / Legal' }
  return { kind: 'other', short: raw }
}
const plusDaysIso = days => {
  const d = new Date(Date.now() + days * 864e5)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}
const itemScope = state => (state && state.tour && state.tour.example ? 'tour:' + state.tour.example : 'own')
const makeItemKey = (scope, pipe, kind, id) => [scope || 'own', pipe || 'main', kind, id].join(':')
const NAV_TABS = ['today', 'pipeline', 'market', 'cash', 'reports', 'setup']
const NAV_TODAY_SUBS = ['briefing', 'activity']
const NAV_CASH_SUBS = ['overview', 'delivery', 'invoices']
const NAV_VIEWS = ['board', 'velocity', 'table', 'clients', 'groups', 'companies']
const NAV_GTM_VIEWS = ['maps', 'motions', 'assets']
const NAV_STACK_KINDS = ['record', 'group', 'company', 'client']
const NAV_INSPECT_KINDS = ['record', 'group', 'company', 'client', 'person']
const makeNavScopeKey = (scope, pipe) => (scope || 'own') + ':' + (pipe || 'main')
function sanitizeNavEntry(entry, allowPerson) {
  if (!entry || typeof entry !== 'object') return null
  const kinds = allowPerson ? NAV_INSPECT_KINDS : NAV_STACK_KINDS
  const kind = typeof entry.kind === 'string' ? entry.kind : ''
  const id = typeof entry.id === 'string' ? entry.id.trim() : ''
  if (!kinds.includes(kind) || !id) return null
  return { kind, id }
}
function sanitizeNavStack(list) {
  if (!Array.isArray(list)) return []
  const out = []
  for (const raw of list) {
    const item = sanitizeNavEntry(raw, false)
    if (!item) continue
    const prev = out[out.length - 1]
    if (prev && prev.kind === item.kind && prev.id === item.id) continue
    out.push(item)
  }
  return out.slice(-12)
}
function readNavStorage() {
  const empty = { tab: '', todaySub: '', cashSub: '', view: '', gtmView: '', repList: null, viaDirectory: false, lastScope: '', scoped: {} }
  if (!storage) return empty
  let raw = null
  try { raw = storage.get('nav', null) } catch { return empty }
  if (!raw || typeof raw !== 'object') return empty
  const scoped = {}
  if (raw.scoped && typeof raw.scoped === 'object') {
    for (const [k, v] of Object.entries(raw.scoped)) {
      if (typeof k !== 'string' || !k || !v || typeof v !== 'object') continue
      scoped[k] = {
        marketId: typeof v.marketId === 'string' ? v.marketId : '',
        stack: sanitizeNavStack(v.stack),
        inspect: sanitizeNavEntry(v.inspect, true)
      }
    }
  }
  return {
    tab: NAV_TABS.includes(raw.tab) ? raw.tab : '',
    todaySub: NAV_TODAY_SUBS.includes(raw.todaySub) ? raw.todaySub : '',
    cashSub: NAV_CASH_SUBS.includes(raw.cashSub) ? raw.cashSub : '',
    view: NAV_VIEWS.includes(raw.view) ? raw.view : '',
    gtmView: NAV_GTM_VIEWS.includes(raw.gtmView) ? raw.gtmView : '',
    repList: typeof raw.repList === 'boolean' ? raw.repList : null,
    viaDirectory: Boolean(raw.viaDirectory),
    lastScope: typeof raw.lastScope === 'string' ? raw.lastScope : '',
    scoped
  }
}
function writeNavStorage(patch) {
  if (!storage || !patch || typeof patch !== 'object') return
  const prev = readNavStorage()
  const next = {
    tab: NAV_TABS.includes(patch.tab) ? patch.tab : prev.tab,
    todaySub: NAV_TODAY_SUBS.includes(patch.todaySub) ? patch.todaySub : prev.todaySub,
    cashSub: NAV_CASH_SUBS.includes(patch.cashSub) ? patch.cashSub : prev.cashSub,
    view: NAV_VIEWS.includes(patch.view) ? patch.view : prev.view,
    gtmView: NAV_GTM_VIEWS.includes(patch.gtmView) ? patch.gtmView : prev.gtmView,
    repList: typeof patch.repList === 'boolean' ? patch.repList : prev.repList,
    viaDirectory: typeof patch.viaDirectory === 'boolean' ? patch.viaDirectory : prev.viaDirectory,
    lastScope: typeof patch.lastScope === 'string' ? patch.lastScope : prev.lastScope,
    scoped: { ...prev.scoped }
  }
  if (patch.scopeKey && typeof patch.scopeKey === 'string' && patch.scopeData && typeof patch.scopeData === 'object') {
    next.scoped[patch.scopeKey] = {
      marketId: typeof patch.scopeData.marketId === 'string' ? patch.scopeData.marketId : '',
      stack: sanitizeNavStack(patch.scopeData.stack),
      inspect: sanitizeNavEntry(patch.scopeData.inspect, true)
    }
    const keys = Object.keys(next.scoped)
    if (keys.length > 24) {
      for (const drop of keys.slice(0, keys.length - 24)) {
        if (drop !== patch.scopeKey) delete next.scoped[drop]
      }
    }
  }
  try { storage.set('nav', next) } catch { /* storage unavailable */ }
}
function togglePinItem(entry) {
  if (!entry || !entry.id) return
  const list = $pins.get()
  const exists = list.some(x => x.key === entry.key)
  const next = exists ? list.filter(x => x.key !== entry.key) : [entry, ...list].slice(0, 16)
  $pins.set(next)
  if (storage) storage.set('pins', next)
}
function unpinByKey(key) {
  const next = $pins.get().filter(x => x.key !== key)
  $pins.set(next)
  if (storage) storage.set('pins', next)
}
function removeBoardView(id) {
  const next = $savedViews.get().filter(v => v && v.id !== id)
  $savedViews.set(next)
  if (storage) storage.set('savedViews', next)
}
function pushRecentItem(entry) {
  if (!entry || !entry.id) return
  const list = $recents.get()
  const next = [entry, ...list.filter(x => x.key !== entry.key)].slice(0, 12)
  $recents.set(next)
  if (storage) storage.set('recents', next)
}
const $draft = atom('') // words put in the dock for the person to finish and send
let onPage = false // the Stoa page is what is on screen: a click that calls for writing goes to its dock
const $onPage = atom(false) // the same, for the pane to watch: beside the open desk it shows other things
const deskShowing = () => onPage && (typeof SDK.isDeskVisible === 'function' ? SDK.isDeskVisible() : true)
const $want = atom('') // a record picked in the pane while the desk is open: the page opens it
const $view = atom('board') // Pipeline sub-view: board | velocity | table | clients | groups | companies
const $pipe = atom('') // which pipeline the page is showing ('' = the first): an id from state.pipelines
const $last = atom(null) // what was just done, while it can be taken back: { deal, name, text, op }
const $find = atom(0) // when the caret was last asked into the search box: "/" on the page, or the app's own palette
const $mapPick = atom(null) // someone on a map to pick out once that map is showing: { market, id, at }
// Where the app the page is in has a search box of its own (SDK.openSearch), the page draws none and "/" opens that one.
const HOST_SEARCH = typeof SDK.openSearch === 'function'
const HOST_TOUR = typeof SDK.onTour === 'function'
const HOST_NAV = typeof SDK.onNavState === 'function'
const openSearch = () => (HOST_SEARCH ? SDK.openSearch() : $find.set(Date.now()))
let lastTimer = 0

/** Offer to take back what was just done. The offer goes away by itself. */
function offerUndo(last) {
  if (!last || !deskShowing()) return
  $last.set(last)
  clearTimeout(lastTimer)
  lastTimer = setTimeout(() => { if ($last.get() === last) $last.set(null) }, 14000)
}

/** A record taken off the desk (its add was undone, or someone deleted it) comes back, log and all. */
async function putBack(dealId, pipe) {
  try {
    const result = await rest('/deal/' + encodeURIComponent(dealId) + '/restore', { method: 'POST', body: {}, ...inPipe(pipe) })
    refresh()
    host.notify({ kind: 'success', message: result.name + ' is back on the desk.' })
  } catch (error) {
    host.notifyError(error, 'Stoa could not put that back')
  }
}

async function undo(dealId, op, pipe) {
  try {
    const result = await rest('/deal/' + encodeURIComponent(dealId) + '/undo', { method: 'POST', body: { op: op || '' }, ...inPipe(pipe) })
    $last.set(null)
    refresh()
    host.notify({ kind: 'info', message: 'Taken back: ' + result.undid + (result.removed ? '. ' + result.name + ' is off the desk.' : '') })
    return result
  } catch (error) {
    $last.set(null)
    refresh()
    host.notifyError(error, 'Not taken back')     // nothing left to undo, or it would overwrite a later change (the message says which)
    return null
  }
}
