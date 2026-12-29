// GRID Open Access adapter (Riot's official esports data program, free for
// non-commercial use, live data on a 5 minute delay). Sign up at
// https://grid.gg/riot-open-access and put the key in .env.local as
// GRID_API_KEY. The Vite dev server proxies /grid/* and adds the key, so the
// key never reaches the browser.
//
// NOTE: written against GRID's public GraphQL schema without a key to test
// with. Field names may need small fixes once a real key is in place.
import type { Play, Window, League, Match, MatchState, Player, PlayerLine, Role, Snapshot, Team, TeamLine, Game } from './types'
import { ROLES } from './types'
import { championTags, knownPlayers } from './images'
import { inferRoles } from './roles'

const CENTRAL = '/grid/central-data/graphql'
const SERIES_STATE = '/grid/live-data-feed/series-state/graphql'
const LOL_TITLE_ID = '3'
/** Open Access data starts with Worlds 2026. */
const GRID_START = Date.UTC(2026, 8, 1)

// ---- request budget -------------------------------------------------------
// GRID Open Access limits (grid.helpjuice.com/2283003):
//   Central Data  20 requests/minute   <- the tight one
//   Series State 180 requests/minute (6 per series)
// Every call waits for room in a rolling one-minute window kept a bit under
// those limits, identical requests are shared, 429s pause that endpoint,
// and answers are cached (memory + localStorage) so revisits cost nothing.
const BUDGET: Record<string, number> = { [CENTRAL]: 15, [SERIES_STATE]: 150 }
// kept in localStorage so reloads and other open tabs share the same budget
const SENT_KEY = 'grid:sent'
const loadSent = (): Record<string, number[]> => {
  try { const v = JSON.parse(localStorage.getItem(SENT_KEY) ?? 'null'); if (v?.[CENTRAL] && v?.[SERIES_STATE]) return v } catch { /* ignore */ }
  return { [CENTRAL]: [], [SERIES_STATE]: [] }
}
let sent = loadSent()
const pausedUntil: Record<string, number> = {}
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
let queueTail: Record<string, Promise<void>> = {}

/** Wait until `url` has room in its one-minute budget, then record the request. */
function slot(url: string): Promise<void> {
  const prev = queueTail[url] ?? Promise.resolve()
  const mine = prev.then(async () => {
    for (;;) {
      const now = Date.now()
      sent = loadSent() // pick up requests from other tabs
      const log = sent[url] = sent[url].filter(t => t > now - 60000)
      const pause = (pausedUntil[url] ?? 0) - now
      if (pause > 0) { await sleep(pause); continue }
      if (log.length < BUDGET[url]) {
        log.push(now)
        try { localStorage.setItem(SENT_KEY, JSON.stringify(sent)) } catch { /* ignore */ }
        notify(); return
      }
      await sleep(log[0] + 60000 - now + 50)
    }
  })
  queueTail = { ...queueTail, [url]: mine }
  return mine
}

/** Requests sent in the last minute, per endpoint (shown by the dev meter). */
export function gridUsage() {
  const now = Date.now()
  return {
    central: (sent = loadSent())[CENTRAL].filter(t => t > now - 60000).length, centralLimit: 20,
    state: sent[SERIES_STATE].filter(t => t > now - 60000).length, stateLimit: 180,
  }
}
const listeners = new Set<() => void>()
export function onGridUsage(f: () => void) { listeners.add(f); return () => { listeners.delete(f) } }
function notify() { listeners.forEach(f => f()) }

export let gridRequestCount = 0
const pending = new Map<string, Promise<unknown>>()
const CACHE_PREFIX = 'grid:v1:'

function cacheGet<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key)
    if (!raw) return undefined
    const { exp, data } = JSON.parse(raw)
    if (exp && exp < Date.now()) { localStorage.removeItem(CACHE_PREFIX + key); return undefined }
    return data as T
  } catch { return undefined }
}
function cacheSet(key: string, data: unknown, ttlMs: number | null) {
  try { localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ exp: ttlMs ? Date.now() + ttlMs : 0, data })) }
  catch { /* storage full: skip caching */ }
}

/** POST a GraphQL query. `ttlMs`: cache the answer that long (null = forever, 0 = never). */
async function gql<T>(url: string, query: string, variables: Record<string, unknown>, ttlMs: number | null = 0): Promise<T> {
  const key = url + JSON.stringify(variables) + query.length
  if (ttlMs !== 0) { const hit = cacheGet<T>(key); if (hit !== undefined) return hit }
  if (pending.has(key)) return pending.get(key) as Promise<T>
  const run = (async () => {
    for (let attempt = 0; ; attempt++) {
      await slot(url)
      gridRequestCount++
      const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }) })
      if (res.status === 429 && attempt < 2) {
        const retry = Number(res.headers.get('retry-after')) || 60
        pausedUntil[url] = Date.now() + retry * 1000 // pause this endpoint
        continue
      }
      if (res.status === 429) throw new Error('GRID rate limit reached, try again in a minute')
      if (!res.ok) throw new Error(`GRID ${res.status}`)
      const body = await res.json()
      if (body.errors?.length) throw new Error(body.errors[0].message)
      if (ttlMs !== 0) cacheSet(key, body.data, ttlMs)
      return body.data as T
    }
  })()
  pending.set(key, run)
  try { return await run } finally { pending.delete(key) }
}

const HOUR = 3600000

interface SeriesNode {
  id: string
  startTimeScheduled: string
  format: { nameShortened: string } | null
  tournament: { id: string; name: string; nameShortened?: string } | null
  teams: { baseInfo: { id: string; name: string; nameShortened?: string; colorPrimary?: string; logoUrl?: string } }[]
}

const SERIES_QUERY = `
query Series($gte: String!, $lte: String!) {
  allSeries(first: 50, orderBy: StartTimeScheduled, orderDirection: DESC,
    filter: { titleId: ${LOL_TITLE_ID}, types: ESPORTS, startTimeScheduled: { gte: $gte, lte: $lte } }) {
    edges { node {
      id startTimeScheduled
      format { nameShortened }
      tournament { id name nameShortened }
      teams { baseInfo { id name nameShortened colorPrimary __LOGO__ } }
    } }
  }
}`

// Bump when STATE_QUERY asks for new fields, so finished series cached
// before don't hide them. Older copies are cleared to free storage.
const STATE_CACHE = 'state4:'
try {
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i)
    if (k && /state[0-3]:/.test(k) && k.startsWith(CACHE_PREFIX)) localStorage.removeItem(k)
  }
} catch { /* ignore */ }
let logosSupported = (() => { try { return localStorage.getItem('grid:v1:noLogos') !== '1' } catch { return true } })()

const STATE_QUERY = `
query State($id: ID!) {
  seriesState(id: $id) {
    started finished
    teams { id name score won }
    games {
      sequenceNumber started finished
      clock { currentSeconds }
      teams { id side won kills netWorth __OBJECTIVES__
        players { id name kills deaths killAssistsGiven netWorth character { name } __PLAYER_EXTRA__ __PLAYER_OBJ__ }
      }
    }
  }
}`
// Objectives aren't in every GRID schema version. Ask for them, and if GRID
// rejects the fields, remember that and use the plain query from then on.
const OBJECTIVE_FIELDS = 'objectives { id type completedFirst completionCount } structuresDestroyed firstKill multikills { numberOfKills count }'
const PLAYER_OBJ_FIELDS = 'firstKill multikills { numberOfKills count }'
let objectivesSupported = (() => { try { return localStorage.getItem('grid:v1:noObjectives') !== '1' } catch { return true } })()

// CS and damage field names differ between GRID schema versions, so the app
// asks GRID's schema once (cached forever) and requests whichever exist.
interface Extras { player: string; cs?: string; csList?: string; damage?: string }
let extrasPromise: Promise<Extras> | null = null
const CS_FIELDS = ['minionKills', 'creepScore', 'totalMinionsKilled', 'lastHits', 'cs']
const DMG_FIELDS = ['damageDealtToChampions', 'totalDamageDealtToChampions', 'damageToChampions', 'damageDealt', 'totalDamageDealt']

function discoverExtras(): Promise<Extras> {
  const hit = cacheGet<Extras>('extras:v1')
  if (hit) return Promise.resolve(hit)
  return (async () => {
    type F = { name: string; type: { kind: string; name: string | null; ofType?: { kind: string; name: string | null; ofType?: { kind: string; name: string | null } } } }
    const r = await gql<{ __schema: { types: { name: string; fields: F[] | null }[] } }>(SERIES_STATE,
      '{ __schema { types { name fields { name type { kind name ofType { kind name ofType { kind name } } } } } } }', {})
    const types = r.__schema.types
    const fieldsOf = (name: string) => types.find(t => t.name === name)?.fields ?? []
    const scalar = (f: F) => [f.type, f.type.ofType, f.type.ofType?.ofType].some(t => t?.kind === 'SCALAR' && /Int|Float/.test(t.name ?? ''))
    const base = fieldsOf('GamePlayerState')
    const lol = types.find(t => /^GamePlayerState.*Lol|^GamePlayerStateLeague/i.test(t.name))
    const pick = (list: string[]) => {
      for (const n of list) {
        const b = base.find(f => f.name === n && scalar(f)); if (b) return { name: n, onLol: false }
        const l = lol?.fields?.find(f => f.name === n && scalar(f)); if (l) return { name: n, onLol: true }
      }
      return null
    }
    const cs = pick(CS_FIELDS), dmg = pick(DMG_FIELDS)
    const unitKills = !cs && [...base, ...(lol?.fields ?? [])].some(f => f.name === 'unitKills')
    const direct: string[] = [], onLol: string[] = []
    for (const f of [cs, dmg]) if (f) (f.onLol ? onLol : direct).push(f.name)
    if (unitKills) direct.push('unitKills { unitName count }')
    const extras: Extras = {
      player: [...direct, onLol.length && lol ? `... on ${lol.name} { ${onLol.join(' ')} }` : ''].join(' '),
      cs: cs?.name, csList: unitKills ? 'unitKills' : undefined, damage: dmg?.name,
    }
    console.info('GRID extra player fields:', extras)
    cacheSet('extras:v1', extras, null)
    return extras
  })()
}

async function getExtras(): Promise<Extras> {
  extrasPromise ??= discoverExtras().catch(e => { console.warn('GRID schema lookup failed', e); return { player: '' } })
  return extrasPromise
}

async function fetchState(id: string): Promise<SeriesState | null> {
  const extras = await getExtras()
  const q = STATE_QUERY.replace('__PLAYER_EXTRA__', extras.player)
  if (objectivesSupported) {
    try {
      const r = await gql<{ seriesState: SeriesState }>(SERIES_STATE, q.replace('__OBJECTIVES__', OBJECTIVE_FIELDS).replace('__PLAYER_OBJ__', PLAYER_OBJ_FIELDS), { id }, 60000)
      return r.seriesState
    } catch (e) {
      if (!/objectives|structuresDestroyed|Cannot query field/i.test(String(e))) throw e
      console.warn('GRID: objective fields not available, falling back', e)
      objectivesSupported = false
      try { localStorage.setItem('grid:v1:noObjectives', '1') } catch { /* ignore */ }
    }
  }
  const r = await gql<{ seriesState: SeriesState }>(SERIES_STATE, q.replace('__OBJECTIVES__', '').replace('__PLAYER_OBJ__', ''), { id }, 60000)
  return r.seriesState
}

interface Multikill { numberOfKills: number; count: number }
interface StatePlayer { id: string; name: string; kills: number; deaths: number; killAssistsGiven: number; netWorth: number; character?: { name: string }; unitKills?: { unitName: string; count: number }[]; firstKill?: boolean; multikills?: Multikill[]; [extra: string]: unknown }
interface StateTeam { id: string; side?: string; won?: boolean; kills: number; netWorth: number; players: StatePlayer[]; objectives?: { id: string; type?: string; completedFirst?: boolean; completionCount: number }[]; structuresDestroyed?: number; firstKill?: boolean; multikills?: Multikill[] }
interface SeriesState {
  started: boolean; finished: boolean
  teams: { id: string; name: string; score: number; won: boolean }[]
  games: { sequenceNumber: number; started: boolean; finished: boolean; clock?: { currentSeconds: number }; teams: StateTeam[] }[]
}

const LATEST_QUERY = `
query Latest($lte: String!) {
  allSeries(first: 1, orderBy: StartTimeScheduled, orderDirection: DESC,
    filter: { titleId: ${LOL_TITLE_ID}, types: ESPORTS, startTimeScheduled: { lte: $lte } }) {
    edges { node { startTimeScheduled } }
  }
}`

const DAYS_QUERY = `
query Days($gte: String!, $lte: String!, $after: Cursor) {
  allSeries(first: 50, after: $after, orderBy: StartTimeScheduled, orderDirection: DESC,
    filter: { titleId: ${LOL_TITLE_ID}, types: ESPORTS, startTimeScheduled: { gte: $gte, lte: $lte } }) {
    pageInfo { hasNextPage endCursor }
    edges { node { startTimeScheduled tournament { name } } }
  }
}`

/** A GRID tournament is one stage ("Worlds - 2026 (Knockouts: Knockouts)");
 *  the part before " - " is the league or event people filter by ("Worlds", "LCK"). */
export function leagueOfTournament(name: string | null | undefined) {
  return (name ?? '').split(/\s+-\s+/)[0].replace(/\s+\d{4}.*$/, '').trim() || 'Other'
}
export interface DayEntry { time: string; league: string; node?: SeriesNode }
let includeEvents = false
export function enableEvents() { includeEvents = true }
export const eventName = (stage:string) => stage.replace(/\s*\([^()]*\)$/, '').trim()
let catalog: SeriesNode[] = []
export function events() {
  return [...new Set(catalog.map(n=>eventName(n.tournament?.name || '')).filter(Boolean))]
}
export async function eventSnapshot(event:string) {
  const nodes = catalog.filter(n=>eventName(n.tournament?.name || '')===event && Date.parse(n.startTimeScheduled)<=Date.now())
  if (!nodes.length) throw Error('No series available')
  return buildSnapshot(nodes,true)
}


let cursorType: 'Cursor' | 'String' = 'Cursor'

/** Start times of every series in the range (for the calendar dots).
 *  Days more than 2 days old never change, so they're stored permanently and
 *  later visits only ask GRID for the last couple of days onward. */
export async function gridSeriesTimes(from: number, to: number): Promise<DayEntry[]> {
  const settled = Date.now() - 2 * 24 * HOUR
  const daysKey = includeEvents ? 'event-days-v1' : 'days2'
  const query = includeEvents ? DAYS_QUERY.replace('startTimeScheduled tournament { name }',
    'id startTimeScheduled format { nameShortened } tournament { id name } teams { baseInfo { id name nameShortened colorPrimary } }') : DAYS_QUERY
  const stored = cacheGet<{ through: number; times: DayEntry[] }>(daysKey) ?? { through: GRID_START, times: [] }
  from = Math.max(from, stored.through)
  const fresh: DayEntry[] = []
  let after: string | null = null
  for (let page = 0; page < 30; page++) {
    type R = { allSeries: { pageInfo: { hasNextPage: boolean; endCursor: string }; edges: { node: { startTimeScheduled: string; tournament?: { name: string } | null } }[] } }
    const vars = { gte: new Date(from).toISOString(), lte: new Date(to).toISOString(), after }
    let r: R
    try {
      r = await gql<R>(CENTRAL, query.replace('$after: Cursor', `$after: ${cursorType}`), vars)
    } catch (e) {
      if (page > 0 || cursorType === 'String' || !/cursor/i.test(String(e))) throw e
      cursorType = 'String' // the schema calls it String; remember that and retry once
      r = await gql<R>(CENTRAL, query.replace('$after: Cursor', '$after: String'), vars)
    }
    fresh.push(...r.allSeries.edges.map(e => ({ time: e.node.startTimeScheduled, node:includeEvents ? e.node as SeriesNode : undefined, league: leagueOfTournament(e.node.tournament?.name) })))
    if (!r.allSeries.pageInfo.hasNextPage) break
    after = r.allSeries.pageInfo.endCursor
  }
  const old = stored.times.filter(t => new Date(t.time).getTime() < from)
  const keep = [...old, ...fresh.filter(t => new Date(t.time).getTime() < settled)]
  cacheSet(daysKey, { through: Math.max(from, settled), times: keep }, null)
  const entries = [...old,...fresh]
  if (includeEvents) catalog = [...new Map(entries.flatMap(e=>e.node ? [[e.node.id,e.node] as const] : [])).values()]
  return entries
}

/** Start time of the most recent series before `t`, or null. */
export async function gridLatestBefore(t: number): Promise<string | null> {
  const { allSeries } = await gql<{ allSeries: { edges: { node: { startTimeScheduled: string } }[] } }>(
    CENTRAL, LATEST_QUERY, { lte: new Date(t).toISOString() }, 6 * HOUR)
  return allSeries.edges[0]?.node.startTimeScheduled ?? null
}

export async function gridSnapshot(win: Window): Promise<Snapshot> {
  const now = Date.now()
  if (win.to < GRID_START) return emptySnapshot()
  const past = win.to < now - 24 * HOUR
  const seriesVars = { gte: new Date(win.from).toISOString(), lte: new Date(win.to).toISOString() }
  const ttl = past ? 7 * 24 * HOUR : 10 * 60000
  type SR = { allSeries: { edges: { node: SeriesNode }[] } }
  // team logos: ask for logoUrl, and drop it for good if this schema lacks it
  let allSeries: SR['allSeries']
  try {
    if (!logosSupported) throw new Error('skip')
    allSeries = (await gql<SR>(CENTRAL, SERIES_QUERY.replace('__LOGO__', 'logoUrl'), seriesVars, ttl)).allSeries
  } catch (e) {
    if (logosSupported && !/logoUrl|Cannot query field/i.test(String(e))) throw e
    if (logosSupported) { logosSupported = false; try { localStorage.setItem('grid:v1:noLogos', '1') } catch { /* ignore */ } }
    allSeries = (await gql<SR>(CENTRAL, SERIES_QUERY.replace('__LOGO__', ''), seriesVars, ttl)).allSeries
  }
  return buildSnapshot(allSeries.edges.map(e => e.node))
}

async function buildSnapshot(nodes: SeriesNode[], standings = false): Promise<Snapshot> {
  const now = Date.now()
  extrasNow = await getExtras()
  const allSeries = { edges: nodes.map(node => ({ node })) }
  // Series state: a finished series never changes, so it is cached forever.
  // Unfinished ones are re-asked at most once a minute.
  const states = new Map<string, SeriesState>()
  const started = allSeries.edges.map(e => e.node).filter(n => new Date(n.startTimeScheduled).getTime() <= now)
  await Promise.all(started.map(async n => {
    const done = cacheGet<{ seriesState: SeriesState }>(`${STATE_CACHE}${n.id}`)
    if (done) { states.set(n.id, done.seriesState); return }
    try {
      const st = await fetchState(n.id)
      if (!st) return
      states.set(n.id, st)
      if (st.finished) cacheSet(`${STATE_CACHE}${n.id}`, { seriesState: st }, null)
    } catch { /* not available for this series */ }
  }))
  const leagues = new Map<string, League>()
  const teams = new Map<string, Team>()
  const players = new Map<string, Player>()
  const matches: Match[] = []
  const plays: Play[] = []

  for (const { node } of allSeries.edges) {
    if (node.teams.length !== 2) continue
    const lgName = leagueOfTournament(node.tournament?.name)
    const lgId = `lg-${lgName}`
    leagues.set(lgId, { id: lgId, name: lgName, short: lgName, region: '' })
    for (const t of node.teams) {
      const b = t.baseInfo
      teams.set(b.id, { id: b.id, name: b.name, code: b.nameShortened || b.name.slice(0, 3).toUpperCase(), color: b.colorPrimary || '#8899aa', leagueId: lgId, logo: b.logoUrl || undefined })
    }
    const bestOf = Number(node.format?.nameShortened?.replace(/\D/g, '')) || 1
    const started = new Date(node.startTimeScheduled).getTime() <= now
    let state: MatchState = 'upcoming'
    let score: [number, number] = [0, 0]
    let games: Game[] = []
    const s = states.get(node.id)
    if (started && s) {
      {
        state = s.finished ? 'completed' : s.started ? 'live' : 'upcoming'
        const ids = node.teams.map(t => t.baseInfo.id)
        score = [s.teams.find(t => t.id === ids[0])?.score ?? 0, s.teams.find(t => t.id === ids[1])?.score ?? 0]
        const raw = s.games.filter(g => g.started)
        games = raw.map(g => toGame(g, lgId, players))
        if (!standings) games.forEach((g, i) => plays.push(...objectivePlays(node.id, g, teams), ...storyPlays(node.id, raw[i], g, teams)))
      }
    }
    matches.push({
      id: node.id, leagueId: lgId, stage: node.tournament?.name ?? '', startTime: node.startTimeScheduled,
      bestOf, state, score, games,
      teamIds: [node.teams[0].baseInfo.id, node.teams[1].baseInfo.id],
    })
  }
  // GRID doesn't say who plays which role: take each player's main role from
  // Leaguepedia (cached), then order every lineup top -> support.
  try {
    const info = knownPlayers([...players.values()].map(p => ({ handle: p.handle, team: teams.get(p.teamId)?.name })))
    const known = new Set<string>()
    for (const p of players.values()) { const r = info[p.handle]?.role; if (r) { p.role = r as Role; known.add(p.id) } }
    // anyone still unknown: work it out from champions and farm, not GRID's order
    inferRoles(players, known, matches.flatMap(m => m.games), await championTags())
    const rank = (id: string) => { const r = players.get(id)?.role; return r ? ROLES.indexOf(r) : 9 }
    for (const m of matches) for (const g of m.games) for (const side of [g.blue, g.red]) {
      side.players.sort((a, b) => rank(a.playerId) - rank(b.playerId))
    }
  } catch { /* keep GRID's order */ }
  try {
    const photos: Record<string,string|null> = standings ? {} : await gridPlayerPhotos([...players.keys()])
    for (const p of players.values()) if (photos[p.id]) p.photo = photos[p.id]!
  } catch (e) { console.info('GRID player photos unavailable', e) }
  return {
    source: 'grid',
    delayNote: 'Official data via GRID Open Access. Live data is delayed 5 minutes.',
    leagues: [...leagues.values()], teams: [...teams.values()], players: [...players.values()],
    matches, plays,
  }
}

// ---- player photos from GRID -------------------------------------------------
// If GRID's Player type has an image field, use it (no Leaguepedia needed).
// One schema check (cached forever), then one batched query per new set of
// players using GraphQL aliases; answers are cached for a week.
let photoFieldPromise: Promise<string | null> | null = null
function playerPhotoField(): Promise<string | null> {
  const known = cacheGet<{ field: string | null }>('playerPhotoField:v1')
  if (known) return Promise.resolve(known.field)
  photoFieldPromise ??= gql<{ __type: { fields: { name: string; type: { kind: string; name: string | null; ofType?: { name: string | null } } }[] } | null }>(
    CENTRAL, '{ __type(name: "Player") { fields { name type { kind name ofType { name } } } } }', {})
    .then(r => {
      const f = r.__type?.fields.find(f => /image|photo|avatar|picture|portrait/i.test(f.name) && (f.type.name ?? f.type.ofType?.name) === 'String')
      console.info('GRID player photo field:', f?.name ?? 'none')
      cacheSet('playerPhotoField:v1', { field: f?.name ?? null }, null)
      return f?.name ?? null
    })
  return photoFieldPromise
}

async function gridPlayerPhotos(ids: string[]): Promise<Record<string, string | null>> {
  const field = await playerPhotoField()
  if (!field) return {}
  const out: Record<string, string | null> = {}
  const todo: string[] = []
  for (const id of ids) {
    const hit = cacheGet<{ url: string | null }>(`photo:${id}`)
    if (hit) out[id] = hit.url; else todo.push(id)
  }
  for (let i = 0; i < todo.length; i += 50) {
    const chunk = todo.slice(i, i + 50)
    const q = `{ ${chunk.map((id, j) => `p${j}: player(id: ${JSON.stringify(id)}) { ${field} }`).join(' ')} }`
    const r = await gql<Record<string, Record<string, string | null> | null>>(CENTRAL, q, {})
    chunk.forEach((id, j) => {
      const url = r[`p${j}`]?.[field] || null
      out[id] = url
      cacheSet(`photo:${id}`, { url }, 7 * 24 * HOUR)
    })
  }
  return out
}

function emptySnapshot(): Snapshot {
  return { source: 'grid', delayNote: 'Official data via GRID Open Access (from Worlds 2026 on).', leagues: [], teams: [], players: [], matches: [], plays: [] }
}

let extrasNow: Extras | null = null
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0)
function csOf(p: StatePlayer) {
  if (extrasNow?.cs) return num(p[extrasNow.cs])
  if (p.unitKills) return p.unitKills.filter(u => /minion|monster|jungle|camp|neutral|creep/i.test(u.unitName) && !/dragon|drake|baron|herald|grub|atakhan/i.test(u.unitName))
    .reduce((a, u) => a + (u.count || 0), 0)
  return 0
}

/** Count an objective by its exact GRID name, e.g. "slayBaron". Patterns are
 *  anchored on purpose: GRID also sends "destroyTurretPlateTop1" (plates, not
 *  towers) and per-type drakes ("slayOceanDrake") on top of the slayDragon total. */
function objCount(t: StateTeam, re: RegExp) {
  return (t.objectives ?? []).filter(o => re.test(o.type ?? '') || re.test(o.id)).reduce((a, o) => a + (o.completionCount || 0), 0)
}
const RE = {
  baron: /^slayBaron$/i, herald: /^slayRiftHerald$/i,
  // slayDragon is every dragon including Elder; the per-type drakes are a breakdown of it
  dragon: /^slayDragon$/i, drakeTypes: /^slay(\w+Drake|ElderDragon)$/i,
  tower: /^destroy(Tower|Turret)$/i, inhib: /^destroy(Fortifier|Inhibitor)$/i,
}
const dragonCount = (t: StateTeam) => objCount(t, RE.dragon) || objCount(t, RE.drakeTypes)
let loggedTypes = false

// GRID's series state has totals, not events. While a game is live, new
// objectives are spotted between polls and get a real minute; everything else
// comes from storyPlays below.
const lastSeen = new Map<string, Record<string, number>>()
const seenPlays = new Map<string, Play>()

function objectivePlays(matchId: string, g: Game, teams: Map<string, Team>): Play[] {
  const out: Play[] = []
  const code = (id: string) => teams.get(id)?.code ?? id
  for (const side of [g.blue, g.red]) {
    const key = `${matchId}-${g.number}-${side.teamId}`
    const now = { dragons: side.dragons, barons: side.barons, towers: side.towers, inhibitors: side.inhibitors }
    const before = lastSeen.get(key)
    lastSeen.set(key, now)
    const base = { matchId, gameNumber: g.number, teamId: side.teamId }
    if (before && g.state === 'live') {
      const add = (kind: Play['kind'], title: string, detail: string, hype: number) => {
        const id = `${key}-${kind}-${now[kind === 'baron' ? 'barons' : kind === 'dragon' ? 'dragons' : kind === 'tower' ? 'towers' : 'inhibitors']}`
        if (!seenPlays.has(id)) seenPlays.set(id, { ...base, id, minute: g.minute, kind, title, detail, hype })
      }
      if (now.barons > before.barons) add('baron', `Baron to ${code(side.teamId)}`, 'Baron Nashor down.', 70)
      if (now.dragons > before.dragons) add('dragon', now.dragons === 4 ? `${code(side.teamId)} claim Dragon Soul` : `${code(side.teamId)} take dragon #${now.dragons}`, 'Drake secured.', now.dragons === 4 ? 80 : 25)
      if (now.inhibitors > before.inhibitors) add('inhibitor', `${code(side.teamId)} break an inhibitor`, 'Super minions incoming.', 40)
      if (now.towers > before.towers && before.towers === 0 && (g.blue === side ? g.red : g.blue).towers === 0) add('tower', `First tower to ${code(side.teamId)}`, 'First turret falls.', 20)
    }
  }
  return g.state === 'live' ? [...out, ...[...seenPlays.values()].filter(p => p.matchId === matchId && p.gameNumber === g.number)] : out
}

// What GRID's per-game totals can tell us, for live and finished games alike:
// first blood, every multikill, firsts, dragons by type, grubs, heralds,
// barons, Elder, inhibitors and the result. GRID's free API has totals, not
// timestamps, so these plays are ordered by when they usually happen and
// marked approx (no minute shown).
const DRAKE_NAME: Record<string, string> = { Cloud: 'Cloud', Ocean: 'Ocean', Mountain: 'Mountain', Infernal: 'Infernal', Hextech: 'Hextech', Chemtech: 'Chemtech' }
const MULTI: Record<number, [string, number]> = { 2: ['Double kill', 35], 3: ['Triple kill', 55], 4: ['Quadra kill', 80], 5: ['PENTAKILL', 100] }

function storyPlays(matchId: string, raw: SeriesState['games'][number], g: Game, teams: Map<string, Team>): Play[] {
  const out: Play[] = []
  const code = (id: string) => teams.get(id)?.code ?? id
  const end = Math.max(g.minute, 1)
  const at = (frac: number) => Math.max(1, Math.round(end * frac))
  const live = g.state !== 'completed'
  for (const t of raw.teams) {
    const c = code(t.id)
    const base = { matchId, gameNumber: g.number, teamId: t.id, approx: true as const }
    const id = (s: string) => `${matchId}-${g.number}-${t.id}-${s}`
    const objs = t.objectives ?? []
    const get = (re: RegExp) => objs.filter(o => re.test(o.type ?? o.id))
    const first = (re: RegExp) => get(re).some(o => o.completedFirst)
    const count = (re: RegExp) => get(re).reduce((a, o) => a + (o.completionCount || 0), 0)

    const fb = t.players.find(p => p.firstKill)
    if (fb) out.push({ ...base, id: id('fb'), minute: at(0.08), kind: 'first_blood', playerId: fb.id, title: `First blood for ${fb.name}`, detail: `${fb.name}${fb.character?.name ? ` on ${fb.character.name}` : ''} draws first blood for ${c}.`, hype: 45 })

    const grubs = count(/^slayVoidGrub$/i)
    if (grubs && !live) out.push({ ...base, id: id('grubs'), minute: at(0.15), kind: 'herald', title: `${c} take ${grubs} Void Grub${grubs > 1 ? 's' : ''}`, detail: first(/^slayVoidGrub$/i) ? 'First to the grubs.' : 'Extra push damage on towers.', hype: 10 + grubs * 5 })

    if (!live && first(RE.tower)) out.push({ ...base, id: id('ft'), minute: at(0.3), kind: 'tower', title: `First tower to ${c}`, detail: 'The first turret of the game falls.', hype: 30 })

    const heralds = count(RE.herald)
    if (heralds && !live) out.push({ ...base, id: id('herald'), minute: at(0.35), kind: 'herald', title: `Rift Herald to ${c}`, detail: 'Herald secured for a push.', hype: 25 })

    // completedFirst on a drake type only means first of that type; slayDragon's means first dragon overall
    if (!live && first(RE.dragon)) out.push({ ...base, id: id('fd'), minute: at(0.18), kind: 'dragon', title: `First dragon to ${c}`, detail: 'The first drake of the game.', hype: 20 })
    let order = 0.2
    for (const o of live ? [] : get(/^slay(\w+)Drake$/i)) {
      const type = DRAKE_NAME[(o.type ?? o.id).replace(/^slay|Drake$/gi, '')] ?? (o.type ?? o.id).replace(/^slay|Drake$/gi, '')
      const n = o.completionCount
      out.push({ ...base, id: id(`drake-${type}`), minute: at(order), kind: 'dragon', title: `${c} slay ${n} ${type} Drake${n > 1 ? 's' : ''}`, detail: `${type} buff${n > 1 ? 's' : ''} stacked.`, hype: 20 + n * 5 })
      order += 0.08
    }
    const elementals = count(/^slay\w+Drake$/i)
    if (!live && elementals >= 4) out.push({ ...base, id: id('soul'), minute: at(0.6), kind: 'dragon', title: `${c} claim Dragon Soul`, detail: `${elementals} drakes for the soul.`, hype: 70 })

    const barons = count(RE.baron)
    if (barons && !live) out.push({ ...base, id: id('baron'), minute: at(0.7), kind: 'baron', title: barons > 1 ? `${c} take ${barons} Barons` : `Baron to ${c}`, detail: first(RE.baron) ? 'First Baron of the game.' : 'Baron Nashor down.', hype: 50 + Math.min(20, (barons - 1) * 10) })

    const elder = count(/^slayElderDragon$/i)
    if (elder && !live) out.push({ ...base, id: id('elder'), minute: at(0.85), kind: 'dragon', title: elder > 1 ? `${c} take ${elder} Elder Dragons` : `Elder Dragon to ${c}`, detail: 'Execute buff active. Any fight now could end it.', hype: 65 })

    const inhibs = count(RE.inhib)
    if (inhibs && !live) out.push({ ...base, id: id('inhib'), minute: at(0.9), kind: 'inhibitor', title: `${c} break ${inhibs} inhibitor${inhibs > 1 ? 's' : ''}`, detail: 'Super minions incoming.', hype: 35 + inhibs * 3 })

    for (const p of t.players) {
      for (const m of p.multikills ?? []) {
        const [label, hype] = MULTI[Math.min(5, m.numberOfKills)] ?? []
        if (!label || !m.count) continue
        out.push({ ...base, id: id(`mk-${p.id}-${m.numberOfKills}`), minute: at(0.5 + m.numberOfKills / 20), kind: 'multikill', playerId: p.id,
          title: `${label}${m.count > 1 ? ` ×${m.count}` : ''}: ${p.name}`, detail: `${p.name}${p.character?.name ? ` on ${p.character.name}` : ''} takes over the fight.`, hype })
      }
    }

    if (g.state === 'completed' && t.won) {
      const other = raw.teams.find(x => x !== t)
      const flawless = !!other && objCount(other, RE.tower) === 0
      const secs = g.seconds ?? end * 60
      out.push({ ...base, approx: undefined, id: id('win'), minute: end, kind: 'nexus',
        title: flawless ? `${c} win without losing a tower` : `${c} win game ${g.number}`,
        detail: `Nexus down at ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}. Kills ${t.kills}–${other?.kills ?? 0}.`, hype: flawless ? 75 : 50 })
    }
  }
  return out
}

function toGame(g: SeriesState['games'][number], _lg: string, players: Map<string, Player>): Game {
  if (!loggedTypes && g.teams.some(t => t.objectives?.length)) {
    loggedTypes = true // helps check the name matching above against real data
    console.info('GRID objective types:', [...new Set(g.teams.flatMap(t => (t.objectives ?? []).map(o => o.type ?? o.id)))])
  }
  const line = (t: StateTeam, side: 'blue' | 'red'): TeamLine => ({
    teamId: t.id, side, kills: t.kills, gold: t.netWorth,
    towers: objCount(t, RE.tower) || (t.objectives?.length ? 0 : Math.max(0, (t.structuresDestroyed ?? 0))),
    dragons: dragonCount(t), barons: objCount(t, RE.baron), inhibitors: objCount(t, RE.inhib),
    players: t.players.map((p, i): PlayerLine => {
      if (!players.has(p.id)) players.set(p.id, { id: p.id, handle: p.name, teamId: t.id, role: (ROLES[i] ?? 'MID') as Role })
      return {
        playerId: p.id, champion: p.character?.name ?? '?', kills: p.kills, deaths: p.deaths, assists: p.killAssistsGiven,
        cs: csOf(p), gold: p.netWorth, damage: num(extrasNow?.damage ? p[extrasNow.damage] : 0), level: 0, visionScore: 0,
      }
    }),
  })
  const blueT = g.teams.find(t => t.side === 'blue') ?? g.teams[0]
  const redT = g.teams.find(t => t !== blueT)!
  return {
    number: g.sequenceNumber,
    state: g.finished ? 'completed' : 'live',
    minute: Math.floor((g.clock?.currentSeconds ?? 0) / 60),
    seconds: g.clock ? Math.floor(g.clock.currentSeconds) : undefined,
    winnerTeamId: g.teams.find(t => t.won)?.id,
    blue: line(blueT, 'blue'), red: line(redT, 'red'),
    goldDiff: [blueT.netWorth - redT.netWorth],
  }
}

// ---- a team's older series (for a player's full game history) ---------------
const TEAM_SERIES_QUERY = `
query TeamSeries($team: ID!, $lt: String!, $after: Cursor) {
  allSeries(first: 5, after: $after, orderBy: StartTimeScheduled, orderDirection: DESC,
    filter: { titleId: ${LOL_TITLE_ID}, types: ESPORTS, teamIds: { in: [$team] }, startTimeScheduled: { lte: $lt } }) {
    pageInfo { hasNextPage endCursor }
    edges { node {
      id startTimeScheduled
      format { nameShortened }
      tournament { id name nameShortened }
      teams { baseInfo { id name nameShortened colorPrimary __LOGO__ } }
    } }
  }
}`

/** The next 5 series a team played before `before`, newest first, built like
 *  a day's snapshot. Pages are cached for 6 hours and finished series forever,
 *  so each "show more" costs at most one Central Data request. */
export async function gridTeamHistory(teamId: string, before: string, after: string | null): Promise<{ snap: Snapshot; next: string | null }> {
  type R = { allSeries: { pageInfo: { hasNextPage: boolean; endCursor: string }; edges: { node: SeriesNode }[] } }
  const lt = new Date(new Date(before).getTime() - 1000).toISOString()
  const q = TEAM_SERIES_QUERY.replace('__LOGO__', logosSupported ? 'logoUrl' : '').replace('$after: Cursor', `$after: ${cursorType}`)
  const r = await gql<R>(CENTRAL, q, { team: teamId, lt, after }, 6 * HOUR)
  const snap = await buildSnapshot(r.allSeries.edges.map(e => e.node))
  return { snap, next: r.allSeries.pageInfo.hasNextPage ? r.allSeries.pageInfo.endCursor : null }
}
