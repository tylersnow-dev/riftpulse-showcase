import { useEffect, useState } from 'react'
import { demoSnapshot } from './demo'
import { gridLatestBefore, gridSeriesTimes, gridSnapshot, gridTeamHistory } from './grid'
import { onPlayerInfo } from './images'
import { leaguepediaLatestBefore, leaguepediaMatchTimes, leaguepediaSnapshot } from './leaguepedia'
import type { Game, PlayerSeasonStats, Snapshot, Window } from './types'

// demo | leaguepedia | grid
export const SOURCE: string = import.meta.env?.VITE_DATA_SOURCE || 'leaguepedia'
const POLL_MS = SOURCE === 'demo' ? 5000 : SOURCE === 'grid' ? 60000 : 5 * 60000
const DAY = 86400000

/** How many days of history load with a chosen date (for stats and the day strip). */
// GRID is rate-limited, so it loads just the chosen day.
export const HISTORY_DAYS = SOURCE === 'grid' ? 1 : 7

export const todayKey = () => dayKey(Date.now())
export function dayKey(t: number) {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export function dayStart(key: string) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).getTime()
}

/** The chosen day plus the week before it; "today" also includes the week ahead. */
export function windowFor(key: string): Window {
  const start = dayStart(key)
  const isToday = key === todayKey()
  return { from: start - (HISTORY_DAYS - 1) * DAY, to: start + (isToday && SOURCE !== 'grid' ? 8 : 1) * DAY - 1 }
}

async function load(win: Window): Promise<Snapshot> {
  const clip = (s: Snapshot): Snapshot => ({
    ...s, matches: s.matches.filter(m => { const t = new Date(m.startTime).getTime(); return t >= win.from && t <= win.to }),
  })
  // plays are filtered against the kept matches by the pages
  if (SOURCE === 'demo') return clip(demoSnapshot())
  try {
    return clip(SOURCE === 'grid' ? await gridSnapshot(win) : await leaguepediaSnapshot(win))
  } catch (e) {
    console.warn(`${SOURCE} unavailable, falling back to demo data`, e)
    const s = clip(demoSnapshot())
    return { ...s, delayNote: `Couldn't load real data (${(e as Error).message}). Showing demo data.` }
  }
}

/** Most recent day with pro games on or before `key`, for the "jump" button. */
export async function latestDayBefore(key: string): Promise<string | null> {
  const t = dayStart(key) + DAY - 1
  if (SOURCE === 'demo') return dayKey(Date.now())
  const iso = SOURCE === 'grid' ? await gridLatestBefore(t) : await leaguepediaLatestBefore(t)
  return iso ? dayKey(new Date(iso).getTime()) : null
}

/** How far back the date dropdown looks. */
export const DROPDOWN_DAYS_BACK = 365

/** A day with games; `leagues` counts that day's matches per league (by short name). */
export interface GameDay { key: string; matches: number; leagues: Record<string, number> }

let daysCache: Promise<GameDay[]> | null = null
async function loadGameDays(): Promise<GameDay[]> {
  const now = Date.now()
  const from = now - DROPDOWN_DAYS_BACK * DAY, to = now + 14 * DAY
  let entries: { time: string; league: string }[]
  if (SOURCE === 'demo') {
    const snap = demoSnapshot()
    entries = snap.matches.map(m => ({ time: m.startTime, league: snap.leagues.find(l => l.id === m.leagueId)?.short ?? 'Other' }))
  } else if (SOURCE === 'grid') entries = await gridSeriesTimes(from, to)
  else entries = await leaguepediaMatchTimes(from, to)
  const days = new Map<string, GameDay>()
  for (const e of entries) {
    const key = dayKey(new Date(e.time).getTime())
    const d = days.get(key) ?? { key, matches: 0, leagues: {} }
    d.matches++
    d.leagues[e.league] = (d.leagues[e.league] ?? 0) + 1
    days.set(key, d)
  }
  return [...days.values()].sort((a, b) => b.key.localeCompare(a.key))
}

/** Every day (newest first) that has at least one match. Fetched once per page load. */
export function useGameDays(): { days: GameDay[] | null; error: string | null } {
  const [state, setState] = useState<{ days: GameDay[] | null; error: string | null }>({ days: null, error: null })
  useEffect(() => {
    let alive = true
    daysCache ??= loadGameDays()
    daysCache.then(days => alive && setState({ days, error: null }))
      .catch(e => { setTimeout(() => { daysCache = null }, 5 * 60000); if (alive) setState({ days: [], error: (e as Error).message }) })
    return () => { alive = false }
  }, [])
  return state
}

const snapshots = new Map<string, { snap: Snapshot; updated: number }>()
const pendingSnapshots = new Map<string, Promise<Snapshot>>()

// Opted into only by the phone client. Never persist live scores or account data.
const phoneCache = 'rift-finished-v1'
let remember = false
export function restoreDays() {
  if (SOURCE !== 'grid') return
  remember = true
  try {
    const data = JSON.parse(localStorage.getItem(phoneCache) || '[]')
    for (const [key, item] of data.slice(-4)) {
      if (item.snap.source === 'grid' && Date.now()-item.updated < DAY &&
          item.snap.matches.every((m: Snapshot['matches'][number]) => dayKey(Date.parse(m.startTime)) === key))
        snapshots.set(key,item)
    }
  } catch { /* Storage unavailable or expired format. */ }
}

let saveTimer: ReturnType<typeof setTimeout>
function saveDays() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try {
      const days = [...snapshots].filter(([key,{snap}]) => key < todayKey() &&
        snap.matches.length && snap.matches.every(m => m.state === 'completed')).slice(-4)
      while (days.length) {
        const json = JSON.stringify(days)
        if (json.length < 1500000) {
          localStorage.setItem(phoneCache,json)
          break
        }
        days.shift()
      }
    } catch { /* The memory cache still works in private browsing. */ }
  },500)
}

function loadDay(key: string) {
  const pending = pendingSnapshots.get(key)
  if (pending) return pending

  const request = load(windowFor(key)).then(snap => {
    if (snap.source !== SOURCE) return snapshots.get(key)?.snap ?? snap
    snapshots.delete(key)
    snapshots.set(key, { snap, updated: Date.now() })
    if (remember) saveDays()
    if (snapshots.size > 12) snapshots.delete(snapshots.keys().next().value!)
    return snap
  }).finally(() => pendingSnapshots.delete(key))
  pendingSnapshots.set(key, request)
  return request
}

function fresh(key: string) {
  const item = snapshots.get(key)
  if (!item) return false
  const settled = key < todayKey() && item.snap.matches.length > 0
    && item.snap.matches.every(match => match.state === 'completed')
  return Date.now() - item.updated < (settled ? 15 * 60000 : POLL_MS)
}

/** Only start a speculative read when the selected day's requests are done. */
export function preloadDay(key: string) {
  if (SOURCE !== 'grid' || snapshots.has(key) || pendingSnapshots.size) return
  return loadDay(key)
}

let lastPrefetch = -Infinity
export function warmDayOnHover(key: string, button: HTMLButtonElement) {
  if (SOURCE !== 'grid' || snapshots.has(key) || pendingSnapshots.has(key)) return
  setTimeout(() => {
    if (!button.isConnected || !button.matches(':hover') || document.visibilityState !== 'visible'
      || performance.now() - lastPrefetch < 15000 || pendingSnapshots.size || snapshots.has(key)) return
    lastPrefetch = performance.now()
    void loadDay(key)
  }, 250)
}

/** Show the selected day's cached data immediately. Poll only while its games are live. */
export function useSnapshot(key: string): { snap: Snapshot | null; loading: boolean } {
  const [state, setState] = useState<{ key: string; snap: Snapshot } | null>(null)
  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let debounce: ReturnType<typeof setTimeout> | undefined
    function accept(snap: Snapshot) {
      if (!alive) return
      setState({ key, snap })
      clearTimeout(timer)
      if (snap.matches.some(match => match.state === 'live')) timer = setTimeout(poll, POLL_MS)
    }
    function poll() {
      if (document.visibilityState === 'visible') void loadDay(key).then(accept)
      else timer = setTimeout(poll, POLL_MS)
    }
    if (fresh(key)) accept(snapshots.get(key)!.snap)
    else void loadDay(key).then(accept)
    const unsubscribe = onPlayerInfo(() => {
      clearTimeout(debounce)
      debounce = setTimeout(() => { void loadDay(key).then(accept) }, 300)
    })
    return () => {
      alive = false
      unsubscribe()
      clearTimeout(debounce)
      clearTimeout(timer)
    }
  }, [key])
  const snap = snapshots.get(key)?.snap ?? (state?.key === key ? state.snap : null)
  return { snap, loading: !snap }
}

export function seasonStats(snap: Snapshot): Map<string, PlayerSeasonStats> {
  const out = new Map<string, PlayerSeasonStats>()
  const games: Game[] = snap.matches.flatMap(m => m.games.filter(g => g.state === 'completed'))
  for (const g of games) {
    for (const side of [g.blue, g.red]) {
      for (const pl of side.players) {
        const s = out.get(pl.playerId) ?? {
          playerId: pl.playerId, games: 0, wins: 0, kills: 0, deaths: 0, assists: 0,
          csPerMin: 0, dpm: 0, goldPerMin: 0, killParticipation: 0, champions: [],
        }
        const n = s.games
        const mins = Math.max(1, g.minute)
        const avg = (prev: number, v: number) => (prev * n + v) / (n + 1)
        s.csPerMin = avg(s.csPerMin, pl.cs / mins)
        s.dpm = avg(s.dpm, pl.damage / mins)
        s.goldPerMin = avg(s.goldPerMin, pl.gold / mins)
        s.killParticipation = avg(s.killParticipation, side.kills ? (pl.kills + pl.assists) / side.kills : 0)
        s.games++
        const won = g.winnerTeamId === side.teamId
        if (won) s.wins++
        s.kills += pl.kills; s.deaths += pl.deaths; s.assists += pl.assists
        const c = s.champions.find(c => c.name === pl.champion)
        if (c) { c.games++; if (won) c.wins++ } else s.champions.push({ name: pl.champion, games: 1, wins: won ? 1 : 0 })
        out.set(pl.playerId, s)
      }
    }
  }
  for (const s of out.values()) s.champions.sort((a, b) => b.games - a.games)
  return out
}

export const kda = (k: number, d: number, a: number) => ((k + a) / Math.max(1, d)).toFixed(2)
export const fmtGold = (g: number) => (g / 1000).toFixed(1) + 'k'

/** Older series of a team, a page at a time (GRID only; other sources return null). */
export function teamHistory(teamId: string, before: string, cursor: string | null) {
  return SOURCE === 'grid' ? gridTeamHistory(teamId, before, cursor) : null
}
