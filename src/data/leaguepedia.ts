// Leaguepedia adapter: real pro results and per-player box scores from the
// community-run wiki's public Cargo API (https://lol.fandom.com). No key is
// needed; requests go through /lpedia (see vite.config.ts and worker/index.ts).
//
// Leaguepedia is filled in by volunteers shortly after each game, so this is
// great for results, schedules and player stats, but it is not a live feed.
// Content is CC BY-SA 3.0: keep the attribution shown in the app header.
import type { Window, Game, League, Match, MatchState, Play, Player, PlayerLine, Role, Snapshot, Team, TeamLine } from './types'

// '/lpedia' is forwarded by the Vite dev server locally and by the RiftPulse
// server (worker/index.ts) on the website, which also caches the answers.
const API = '/lpedia/api.php'

type Row = Record<string, string | null>

async function cargo(params: { tables: string; fields: string; where?: string; join_on?: string; order_by?: string; limit?: number; offset?: number }): Promise<Row[]> {
  const q = new URLSearchParams({
    action: 'cargoquery', format: 'json', origin: '*',
    tables: params.tables, fields: params.fields,
    where: params.where ?? '', join_on: params.join_on ?? '', order_by: params.order_by ?? '',
    limit: String(params.limit ?? 500), offset: String(params.offset ?? 0),
  })
  const res = await fetch(`${API}?${q}`)
  if (!res.ok) throw new Error(`Leaguepedia ${res.status}`)
  const body = await res.json()
  if (body.error) throw new Error(body.error.info ?? 'Leaguepedia error')
  return (body.cargoquery ?? []).map((r: { title: Row }) => r.title)
}

/** Page through a query (anonymous requests are capped at 500 rows). */
async function cargoAll(params: Parameters<typeof cargo>[0], maxRows = 3000): Promise<Row[]> {
  const out: Row[] = []
  for (let offset = 0; offset < maxRows; offset += 500) {
    const rows = await cargo({ ...params, limit: 500, offset })
    out.push(...rows)
    if (rows.length < 500) break
  }
  return out
}

const sqlDate = (t: number) => new Date(t).toISOString().slice(0, 19).replace('T', ' ')
const toIso = (s: string | null) => (s ? s.replace(' ', 'T') + 'Z' : new Date(0).toISOString())
const num = (s: string | null | undefined) => Number(s ?? 0) || 0
const quote = (s: string) => `"${s.replace(/"/g, '\\"')}"`

const ROLE_MAP: Record<string, Role> = { Top: 'TOP', Jungle: 'JNG', Mid: 'MID', Bot: 'BOT', Support: 'SUP' }
const ROLE_ORDER: Role[] = ['TOP', 'JNG', 'MID', 'BOT', 'SUP']

function colorFor(name: string) {
  let h = 0
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return `hsl(${h % 360} 62% 50%)`
}

/** "LCK/2026 Season/Spring Season" -> "LCK" */
function leagueOf(overviewPage: string | null) {
  const first = (overviewPage ?? 'Other').split('/')[0]
  return first.replace(/\s+\d{4}.*$/, '').trim() || 'Other'
}

/** Start times of every scheduled match in the range (for the date dropdown). */
export async function leaguepediaMatchTimes(from: number, to: number): Promise<{ time: string; league: string }[]> {
  const rows = await cargoAll({ tables: 'MatchSchedule=MS', fields: 'MS.DateTime_UTC, MS.OverviewPage',
    where: `MS.DateTime_UTC >= "${sqlDate(from)}" AND MS.DateTime_UTC <= "${sqlDate(to)}"`,
    order_by: 'MS.DateTime_UTC DESC' }, 5000)
  return rows.filter(r => r.DateTime_UTC).map(r => ({ time: toIso(r.DateTime_UTC!), league: leagueOf(r.OverviewPage ?? null) }))
}

/** Start time of the most recent pro game before `t`, or null. */
export async function leaguepediaLatestBefore(t: number): Promise<string | null> {
  const rows = await cargo({ tables: 'ScoreboardGames=SG', fields: 'SG.DateTime_UTC',
    where: `SG.DateTime_UTC <= "${sqlDate(t)}"`, order_by: 'SG.DateTime_UTC DESC', limit: 1 })
  return rows[0]?.DateTime_UTC ? toIso(rows[0].DateTime_UTC) : null
}

export async function leaguepediaSnapshot(win: Window): Promise<Snapshot> {
  const now = Date.now()
  const since = sqlDate(win.from)
  const until = sqlDate(win.to)

  const [games, playerRows, schedule] = await Promise.all([
    cargoAll({
      tables: 'ScoreboardGames=SG',
      fields: 'SG.OverviewPage, SG.Team1, SG.Team2, SG.WinTeam, SG.DateTime_UTC, SG.Gamelength_Number, SG.Team1Kills, SG.Team2Kills, SG.Team1Gold, SG.Team2Gold, SG.Team1Towers, SG.Team2Towers, SG.Team1Dragons, SG.Team2Dragons, SG.Team1Barons, SG.Team2Barons, SG.Team1Inhibitors, SG.Team2Inhibitors, SG.MatchId, SG.GameId, SG.N_GameInMatch',
      where: `SG.DateTime_UTC >= "${since}" AND SG.DateTime_UTC <= "${until}"`,
      order_by: 'SG.DateTime_UTC DESC',
    }, 1000),
    cargoAll({
      tables: 'ScoreboardPlayers=SP',
      fields: 'SP.Link, SP.Champion, SP.Kills, SP.Deaths, SP.Assists, SP.Gold, SP.CS, SP.DamageToChampions, SP.VisionScore, SP.Team, SP.Role, SP.GameId, SP.Side',
      where: `SP.DateTime_UTC >= "${since}" AND SP.DateTime_UTC <= "${until}"`,
      order_by: 'SP.DateTime_UTC DESC',
    }, 10000),
    cargoAll({
      tables: 'MatchSchedule=MS',
      fields: 'MS.OverviewPage, MS.Team1, MS.Team2, MS.Winner, MS.Team1Score, MS.Team2Score, MS.DateTime_UTC, MS.BestOf, MS.MatchId, MS.Tab',
      where: `MS.DateTime_UTC >= "${since}" AND MS.DateTime_UTC <= "${until}"`,
      order_by: 'MS.DateTime_UTC ASC',
    }, 1000),
  ])

  // Teams: look up short codes in one query.
  const teamNames = new Set<string>()
  for (const g of games) { if (g.Team1) teamNames.add(g.Team1); if (g.Team2) teamNames.add(g.Team2) }
  for (const m of schedule) { if (m.Team1) teamNames.add(m.Team1); if (m.Team2) teamNames.add(m.Team2) }
  teamNames.delete('TBD')
  const shorts = new Map<string, string>()
  const names = [...teamNames]
  for (let i = 0; i < names.length; i += 60) {
    const chunk = names.slice(i, i + 60)
    const rows = await cargo({ tables: 'Teams=T', fields: 'T.Name, T.Short', where: `T.Name IN (${chunk.map(quote).join(',')})` })
    rows.forEach(r => r.Name && r.Short && shorts.set(r.Name, r.Short))
  }

  const leagues = new Map<string, League>()
  const teams = new Map<string, Team>()
  const players = new Map<string, Player>()
  const ensureTeam = (name: string, leagueId: string) => {
    if (!teams.has(name)) teams.set(name, {
      id: name, name, code: shorts.get(name) ?? name.split(/\s+/).map(w => w[0]).join('').slice(0, 4).toUpperCase(),
      color: colorFor(name), leagueId,
    })
    return name
  }
  const ensureLeague = (overview: string | null) => {
    const id = leagueOf(overview)
    if (!leagues.has(id)) leagues.set(id, { id, name: id, short: id, region: '' })
    return id
  }

  // Box scores grouped by game.
  const linesByGame = new Map<string, { team: string; side: number; role: Role; line: PlayerLine }[]>()
  for (const r of playerRows) {
    if (!r.GameId || !r.Link) continue
    const role = ROLE_MAP[r.Role ?? ''] ?? 'MID'
    const line: PlayerLine = {
      playerId: r.Link, champion: r.Champion ?? '?', kills: num(r.Kills), deaths: num(r.Deaths), assists: num(r.Assists),
      cs: num(r.CS), gold: num(r.Gold), damage: num(r.DamageToChampions), level: 18, visionScore: num(r.VisionScore),
    }
    const arr = linesByGame.get(r.GameId) ?? []
    arr.push({ team: r.Team ?? '', side: num(r.Side), role, line })
    linesByGame.set(r.GameId, arr)
  }

  // Completed games grouped into series by MatchId.
  const seriesGames = new Map<string, Row[]>()
  for (const g of games) {
    if (!g.MatchId) continue
    const arr = seriesGames.get(g.MatchId) ?? []
    arr.push(g); seriesGames.set(g.MatchId, arr)
  }

  const plays: Play[] = []
  const matches = new Map<string, Match>()

  for (const [matchId, gs] of seriesGames) {
    gs.sort((a, b) => num(a.N_GameInMatch) - num(b.N_GameInMatch))
    const first = gs[0]
    const leagueId = ensureLeague(first.OverviewPage)
    const tA = ensureTeam(first.Team1!, leagueId), tB = ensureTeam(first.Team2!, leagueId)
    const score: [number, number] = [0, 0]
    const gameList: Game[] = gs.map((g, i) => {
      const blueTeam = ensureTeam(g.Team1!, leagueId), redTeam = ensureTeam(g.Team2!, leagueId)
      const winner = g.WinTeam ?? undefined
      if (winner === tA) score[0]++; else if (winner === tB) score[1]++
      const lines = linesByGame.get(g.GameId ?? '') ?? []
      const side = (team: string, n: 1 | 2): TeamLine => {
        const ps = lines.filter(l => l.side === n || (!l.side && l.team === team))
          .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role))
        ps.forEach(p => { if (!players.has(p.line.playerId)) players.set(p.line.playerId, { id: p.line.playerId, handle: p.line.playerId.replace(/\s*\(.*\)$/, ''), teamId: team, role: p.role }) })
        const k = (f: string) => num(g[`Team${n}${f}`])
        return {
          teamId: team, side: n === 1 ? 'blue' : 'red', kills: k('Kills'), gold: k('Gold'), towers: k('Towers'),
          dragons: k('Dragons'), barons: k('Barons'), inhibitors: k('Inhibitors'), players: ps.map(p => p.line),
        }
      }
      const game: Game = {
        number: num(g.N_GameInMatch) || i + 1, state: 'completed', minute: Math.floor(num(g.Gamelength_Number)), seconds: Math.round(num(g.Gamelength_Number) * 60),
        winnerTeamId: winner, blue: side(blueTeam, 1), red: side(redTeam, 2), goldDiff: [],
      }
      plays.push(...performancesFrom(game, matchId))
      return game
    })
    matches.set(matchId, {
      id: matchId, leagueId, stage: (first.OverviewPage ?? '').split('/').slice(1).join(' · '),
      startTime: toIso(first.DateTime_UTC), bestOf: Math.max(gs.length, 1), state: 'completed',
      teamIds: [tA, tB], score, games: gameList,
    })
  }

  // Schedule adds upcoming and in-progress series, and fixes up best-of.
  for (const m of schedule) {
    if (!m.MatchId || !m.Team1 || !m.Team2 || m.Team1 === 'TBD' || m.Team2 === 'TBD') continue
    const existing = matches.get(m.MatchId)
    const bestOf = num(m.BestOf) || 1
    if (existing) {
      existing.bestOf = bestOf
      const need = Math.ceil(bestOf / 2)
      if (!m.Winner && Math.max(...existing.score) < need) existing.state = 'live'
      continue
    }
    const leagueId = ensureLeague(m.OverviewPage)
    const start = new Date(toIso(m.DateTime_UTC)).getTime()
    let state: MatchState = 'upcoming'
    if (m.Winner) state = 'completed'
    else if (start <= now && now - start < 5 * 3600000) state = 'live'
    else if (start <= now) continue // stale entry with no result
    matches.set(m.MatchId, {
      id: m.MatchId, leagueId, stage: m.Tab ?? '', startTime: toIso(m.DateTime_UTC), bestOf, state,
      teamIds: [ensureTeam(m.Team1, leagueId), ensureTeam(m.Team2, leagueId)],
      score: [num(m.Team1Score), num(m.Team2Score)], games: [],
    })
  }

  return {
    source: 'leaguepedia',
    delayNote: 'Real results and stats from Leaguepedia (CC BY-SA). Updated after each game, not live.',
    leagues: [...leagues.values()].sort((a, b) => a.name.localeCompare(b.name)),
    teams: [...teams.values()], players: [...players.values()],
    matches: [...matches.values()].sort((a, b) => b.startTime.localeCompare(a.startTime)),
    plays,
  }
}

/** Leaguepedia has box scores, not events, so the feed shows standout
 *  performances worked out from each game's stat lines. */
function performancesFrom(g: Game, matchId: string): Play[] {
  const out: Play[] = []
  for (const side of [g.blue, g.red]) {
    for (const p of side.players) {
      const name = p.playerId.replace(/\s*\(.*\)$/, '')
      const kda = (p.kills + p.assists) / Math.max(1, p.deaths)
      const base = { id: `${matchId}-${g.number}-${p.playerId}`, matchId, gameNumber: g.number, minute: g.minute, teamId: side.teamId, playerId: p.playerId }
      if (p.kills >= 8) {
        out.push({ ...base, kind: 'multikill', title: `${name} drops ${p.kills} kills on ${p.champion}`,
          detail: `${p.kills}/${p.deaths}/${p.assists} in ${g.minute} minutes.`, hype: Math.min(100, 40 + p.kills * 5) })
      } else if (p.deaths === 0 && p.kills + p.assists >= 10) {
        out.push({ ...base, kind: 'teamfight', title: `Deathless ${p.champion} from ${name}`,
          detail: `${p.kills}/0/${p.assists}. Never went down.`, hype: 45 + Math.min(40, p.kills + p.assists) })
      } else if (kda >= 12 && p.deaths > 0) {
        out.push({ ...base, kind: 'teamfight', title: `${name} goes ${p.kills}/${p.deaths}/${p.assists}`,
          detail: `${kda.toFixed(1)} KDA on ${p.champion}.`, hype: 42 })
      }
    }
  }
  if (g.winnerTeamId) {
    const winner = g.blue.teamId === g.winnerTeamId ? g.blue : g.red
    const loser = winner === g.blue ? g.red : g.blue
    if (loser.kills === 0 || (winner.towers >= 9 && loser.towers === 0)) {
      out.push({ id: `${matchId}-${g.number}-stomp`, matchId, gameNumber: g.number, minute: g.minute, kind: 'nexus', teamId: winner.teamId,
        title: `${winner.teamId} stomp game ${g.number}`, detail: `${winner.kills}-${loser.kills} kills, ${winner.towers}-${loser.towers} towers in ${g.minute} min.`, hype: 70 })
    } else if (winner.gold < loser.gold) {
      out.push({ id: `${matchId}-${g.number}-comeback`, matchId, gameNumber: g.number, minute: g.minute, kind: 'baron', teamId: winner.teamId,
        title: `${winner.teamId} win from behind in game ${g.number}`, detail: `Won despite trailing in total gold.`, hype: 60 })
    }
  }
  return out
}
