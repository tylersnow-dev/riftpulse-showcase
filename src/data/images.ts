// Pictures, from sources that don't touch the GRID budget:
// - Champion icons: Riot's Data Dragon CDN (free; allowed for fan projects).
// - Player photos: Leaguepedia's Players table (CC BY-SA), batched into one
//   small query per group of names and cached in localStorage for a week.
import { useEffect, useState } from 'react'
import { rosterLookup } from './roster'
import { SOURCE } from './store'

const DDRAGON = 'https://ddragon.leagueoflegends.com'
const DAY = 86400000

function readCache<T>(key: string, maxAge: number): T | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (v && Date.now() - v.at < maxAge) return v.data as T
  } catch { /* ignore */ }
  return undefined
}
function writeCache(key: string, data: unknown) {
  try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), data })) } catch { /* ignore */ }
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

// ---- champions ---------------------------------------------------------------
interface ChampData { version: string; ids: Record<string, string>; tags?: Record<string, string[]> } // normalized name -> image id, class tags
let champPromise: Promise<ChampData> | null = null

function loadChamps(): Promise<ChampData> {
  const hit = readCache<ChampData>('img:champs', DAY)
  if (hit?.tags) return Promise.resolve(hit)
  return (async () => {
    const versions: string[] = await (await fetch(`${DDRAGON}/api/versions.json`)).json()
    const version = versions[0]
    const json = await (await fetch(`${DDRAGON}/cdn/${version}/data/en_US/champion.json`)).json()
    const ids: Record<string, string> = {}
    const tags: Record<string, string[]> = {}
    for (const c of Object.values(json.data) as { id: string; name: string; tags?: string[] }[]) {
      ids[norm(c.name)] = c.id
      ids[norm(c.id)] = c.id
      tags[norm(c.name)] = tags[norm(c.id)] = c.tags ?? []
    }
    const data = { version, ids, tags }
    writeCache('img:champs', data)
    return data
  })()
}

/** Champion class tags from Riot's data ("Marksman", "Support", ...), keyed by
 *  normalized name; null if Riot's data can't be reached. Cached for a day. */
export async function championTags(): Promise<((name: string) => string[]) | null> {
  try {
    champPromise ??= loadChamps()
    const d = await champPromise
    return name => d.tags?.[norm(name)] ?? []
  } catch { champPromise = null; return null }
}

/** Returns a function mapping a champion name to its icon URL (or null). */
export function useChampionIcon(): (name: string) => string | null {
  const [data, setData] = useState<ChampData | null>(() => readCache<ChampData>('img:champs', DAY) ?? null)
  useEffect(() => {
    if (data) return
    champPromise ??= loadChamps()
    champPromise.then(setData).catch(() => { champPromise = null })
  }, [data])
  return (name: string) => {
    if (!data || !name) return null
    const id = data.ids[norm(name)]
    return id ? `${DDRAGON}/cdn/${data.version}/img/champion/${id}.png` : null
  }
}

// ---- player photos & roles ------------------------------------------------------
// First choice is the bundled roster (src/data/roster.json, `npm run roster`),
// which needs no network. Only players missing from it are looked up live.
// Leaguepedia's Players table has each player's photo and main role. Several
// players can share a handle, so a team name hint picks the right one.
const API = '/lpedia/api.php' // dev proxy locally, caching server on the website
export interface PlayerInfo { photo: string | null; role: string | null }
type InfoMap = Record<string, PlayerInfo> // normalized handle -> info
const INFO_KEY = 'img:players:v8'
// drop older caches, which could hold wrong roles from before the roster
try { for (let v = 1; v < 8; v++) localStorage.removeItem(`img:players:v${v}`) } catch { /* ignore */ }
let infos: InfoMap = readCache<InfoMap>(INFO_KEY, 7 * DAY) ?? {}
const wanted = new Map<string, { handle: string; team?: string }>()
const subscribers = new Set<() => void>()
let flushTimer: ReturnType<typeof setTimeout> | undefined
const ROLE: Record<string, string> = { top: 'TOP', jungle: 'JNG', mid: 'MID', bot: 'BOT', adc: 'BOT', support: 'SUP' }

/** Bundled roster first, then anything looked up live. */
function get(handle: string, team?: string): PlayerInfo | undefined {
  return rosterLookup(handle, team) ?? infos[norm(handle)]
}

function request(handle: string, team?: string) {
  const k = norm(handle)
  if (!k || rosterLookup(handle, team) || k in infos || wanted.has(k)) return
  wanted.set(k, { handle, team })
  clearTimeout(flushTimer)
  flushTimer = setTimeout(flush, 80) // batch everything asked for in one render
}

// Leaguepedia rate-limits by address, so its requests go one at a time with a
// gap, and a "ratelimited" answer pauses everything and retries.
let lpTail: Promise<unknown> = Promise.resolve()
let lpPausedUntil = 0
const LP_GAP_MS = 1500
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))

function api(params: Record<string, string>): Promise<any> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const run = lpTail.then(async () => {
    for (let attempt = 0; ; attempt++) {
      const pause = lpPausedUntil - Date.now()
      if (pause > 0) await wait(pause)
      const res = await fetch(`${API}?${new URLSearchParams({ format: 'json', origin: '*', ...params })}`)
      await wait(LP_GAP_MS)
      const body = await res.json()
      if (body.error?.code === 'ratelimited' || res.status === 429) {
        // back off hard: retrying quickly just keeps the limit in place
        lpPausedUntil = Date.now() + 5 * 60000 * (attempt + 1)
        console.info(`Leaguepedia is rate limiting this computer; pausing photo lookups for ${5 * (attempt + 1)} min`)
        if (attempt < 1) continue
        throw new Error('ratelimited')
      }
      if (body.error) throw new Error(body.error.info ?? body.error.code)
      return body
    }
  })
  lpTail = run.catch(() => undefined)
  return run
}
// "Gen.G Esports" vs "Gen.G", "T1" vs "T1 Esports"...
const teamMatch = (a: string, b: string) => { const x = norm(a.replace(/esports|gaming|team/gi, '')), y = norm(b.replace(/esports|gaming|team/gi, '')); return !!x && !!y && (x.includes(y) || y.includes(x)) }
const quoteList = (xs: string[]) => xs.map(x => `"${x.replace(/"/g, '')}"`).join(',')
const yearOf = (s: string | null) => Math.max(0, ...((s ?? '').match(/20\d\d/g) ?? []).map(Number))

// Three small Leaguepedia requests per batch of players:
//  1. Players: role and the player's page name (handles aren't unique, e.g. "Bin")
//  2. PlayerImages: their profile photos; we take the newest one
//  3. imageinfo: turns file names into direct CDN thumbnail links
async function flush() {
  const items = [...wanted.values()]
  wanted.clear()
  const thisYear = new Date().getFullYear()
  for (let i = 0; i < items.length; i += 8) {
    const chunk = items.slice(i, i + 8)
    try {
      // Candidate pages for each handle. Handles aren't unique (five Knights,
      // several Rulers...), and top players' pages are disambiguated, e.g.
      // "Knight (Zhuo Ding)", so ask two ways and merge:
      //  - Players by ID catches disambiguated pages
      //  - PlayerRedirects catches renamed players
      type P = { AllName: string; OverviewPage: string | null; Role: string | null; Team: string | null; IsRetired: string | null }
      const names = quoteList(chunk.map(c => c.handle))
      const rows = <T,>(body: { cargoquery?: { title: T }[] }): T[] => body.cargoquery?.map(r => r.title) ?? []
      const [byId, byRedirect] = await Promise.all([
        api({ action: 'cargoquery', limit: '300', tables: 'Players=P',
          fields: 'P.ID=AllName, P.OverviewPage, P.Role, P.Team, P.IsRetired', where: `P.ID IN (${names})` }).then(b => rows<P>(b)),
        api({ action: 'cargoquery', limit: '300', tables: 'PlayerRedirects=PR, Players=P', join_on: 'PR.OverviewPage=P.OverviewPage',
          fields: 'PR.AllName, P.OverviewPage, P.Role, P.Team, P.IsRetired', where: `PR.AllName IN (${names})` }).then(b => rows<P>(b)),
      ])
      const candidates = new Map<string, P[]>() // handle -> unique pages
      for (const { handle } of chunk) {
        const seen = new Map<string, P>()
        for (const r of [...byId, ...byRedirect]) if (r.OverviewPage && norm(r.AllName) === norm(handle)) seen.set(r.OverviewPage, r)
        candidates.set(handle, [...seen.values()])
      }
      const pages = [...new Set([...candidates.values()].flat().map(p => p.OverviewPage!))]

      // Profile photos for every candidate page. Leaguepedia's IN match ignores
      // case, so keep only exact page matches. Rows aren't in date order:
      // the newest photo is the one with the highest year in its name/tournament.
      type I = { FileName: string; Link: string; Tournament: string | null }
      // Stars like Faker have 50+ photos and a query returns at most 500 rows,
      // so ask a few pages at a time and keep paging until it runs out.
      const images: I[] = []
      for (let j = 0; j < pages.length; j += 4) {
        const group = pages.slice(j, j + 4)
        for (let offset = 0; offset < 3000; offset += 500) {
          const batch = rows<I>(await api({
            action: 'cargoquery', limit: '500', offset: String(offset), tables: 'PlayerImages=PI', fields: 'PI.FileName, PI.Link, PI.Tournament',
            where: `PI.Link IN (${quoteList(group)}) AND PI.IsProfileImage="1"`,
          }))
          images.push(...batch)
          if (batch.length < 500) break
        }
      }
      const best = new Map<string, { file: string; year: number }>()
      for (const img of images) {
        if (!pages.includes(img.Link)) continue
        const year = Math.max(yearOf(img.Tournament), yearOf(img.FileName))
        const cur = best.get(img.Link)
        if (!cur || year > cur.year || (year === cur.year && img.FileName > cur.file)) best.set(img.Link, { file: img.FileName, year })
      }

      // Pick the right person: same team, still active, recent photos.
      const chosen = new Map<string, P | undefined>()
      for (const { handle, team } of chunk) {
        const score = (r: P) => {
          const y = best.get(r.OverviewPage!)?.year ?? 0
          return (team && r.Team && teamMatch(r.Team, team) ? 8 : 0) + (r.IsRetired === '1' ? 0 : 4) + (y >= thisYear - 1 ? 2 : 0) + y / 10000
        }
        chosen.set(handle, candidates.get(handle)!.sort((a, b) => score(b) - score(a))[0])
      }
      const missing = chunk.filter(c => !chosen.get(c.handle)).map(c => c.handle)
      if (missing.length) console.info('Leaguepedia: no page found for', missing)

      const files = [...new Set([...chosen.values()].map(p => p && best.get(p.OverviewPage!)?.file).filter((f): f is string => !!f))]
      const thumbs = new Map<string, string>()
      if (files.length) {
        const body = await api({ action: 'query', prop: 'imageinfo', iiprop: 'url', iiurlwidth: '160', titles: files.map(f => `File:${f}`).join('|') })
        const norms: { from: string; to: string }[] = body.query?.normalized ?? []
        for (const page of Object.values(body.query?.pages ?? {}) as { title: string; imageinfo?: { thumburl?: string; url?: string }[] }[]) {
          const url = page.imageinfo?.[0]?.thumburl ?? page.imageinfo?.[0]?.url
          if (!url) continue
          const original = norms.find(n => n.to === page.title)?.from ?? page.title
          thumbs.set(original.replace(/^File:/, ''), url)
          thumbs.set(page.title.replace(/^File:/, ''), url)
        }
      }

      for (const { handle } of chunk) {
        const p = chosen.get(handle)
        const file = p ? best.get(p.OverviewPage!)?.file : undefined
        infos[norm(handle)] = {
          photo: file ? thumbs.get(file) ?? thumbs.get(file.replace(/_/g, ' ')) ?? null : null,
          role: p?.Role ? ROLE[norm(p.Role)] ?? null : null,
        }
      }
    } catch (e) {
      // don't cache failures; ask again in a couple of minutes
      console.warn('Leaguepedia player lookup failed, retrying soon', e)
      const retryIn = Math.max(lpPausedUntil - Date.now(), 0) + 120000
      setTimeout(() => chunk.forEach(c => request(c.handle, c.team)), retryIn)
    }
  }
  infos = { ...infos }
  // only keep results where the player was found, so a bad lookup isn't stuck for a week
  writeCache(INFO_KEY, Object.fromEntries(Object.entries(infos).filter(([, v]) => v.photo || v.role)))
  subscribers.forEach(f => f())
}

/** Photo and main role for a player; undefined while loading. */
export function usePlayerInfo(handle: string | undefined, team?: string): PlayerInfo | undefined {
  const [, bump] = useState(0)
  useEffect(() => {
    const f = () => bump(x => x + 1)
    subscribers.add(f)
    // demo players are fictional, so don't look them up
    if (handle && SOURCE !== 'demo') request(handle, team)
    return () => { subscribers.delete(f) }
  }, [handle, team])
  return handle && SOURCE !== 'demo' ? get(handle, team) : undefined
}

export function usePlayerPhoto(handle: string | undefined, team?: string, direct?: string): string | null | undefined {
  const info = usePlayerInfo(direct ? undefined : handle, team)
  return direct ?? info?.photo
}

/** Info for several players at once (same cache and batching). */
export function usePlayerInfos(players: { handle: string; team?: string }[]): (PlayerInfo | undefined)[] {
  const [, bump] = useState(0)
  const key = players.map(p => p.handle).join('|')
  useEffect(() => {
    const f = () => bump(x => x + 1)
    subscribers.add(f)
    if (SOURCE !== 'demo') players.forEach(p => request(p.handle, p.team))
    return () => { subscribers.delete(f) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return players.map(p => (SOURCE !== 'demo' ? get(p.handle, p.team) : undefined))
}

/** What's already known about these players (from cache), without waiting.
 *  Unknown ones are looked up in the background; onPlayerInfo fires when they land. */
export function knownPlayers(players: { handle: string; team?: string }[]): Record<string, PlayerInfo> {
  if (SOURCE === 'demo') return {}
  const out: Record<string, PlayerInfo> = {}
  for (const p of players) {
    const i = get(p.handle, p.team)
    if (i) out[p.handle] = i; else request(p.handle, p.team)
  }
  return out
}
export function onPlayerInfo(f: () => void) { subscribers.add(f); return () => { subscribers.delete(f) } }
