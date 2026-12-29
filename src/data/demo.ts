// Demo data source: fictional teams and players, with games simulated
// minute by minute from a seeded random generator so the same match always
// plays out the same way. The live game advances while the page is open.
import type {
  Game, League, Match, Play, Player, PlayerLine, Role, Snapshot, Team, TeamLine,
} from './types'
import { ROLES } from './types'

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
type Rand = ReturnType<typeof rng>
const pick = <T,>(r: Rand, xs: T[]) => xs[Math.floor(r() * xs.length)]
function weighted<T>(r: Rand, xs: T[], w: number[]) {
  const total = w.reduce((a, b) => a + b, 0)
  let x = r() * total
  for (let i = 0; i < xs.length; i++) { x -= w[i]; if (x <= 0) return xs[i] }
  return xs[xs.length - 1]
}
function hash(str: string) {
  let h = 2166136261
  for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return h >>> 0
}

export const LEAGUES: League[] = [
  { id: 'lck', name: 'LCK', short: 'LCK', region: 'Korea' },
  { id: 'lpl', name: 'LPL', short: 'LPL', region: 'China' },
  { id: 'lec', name: 'LEC', short: 'LEC', region: 'EMEA' },
  { id: 'lta', name: 'LTA', short: 'LTA', region: 'Americas' },
]

const TEAM_DEFS: [string, string, string, string, number][] = [
  // id, name, code, color, strength
  ['hwa', 'Hwarang Storm', 'HWS', '#e8475f', 0.62],
  ['bsn', 'Busan Tide', 'BTD', '#3fa7f5', 0.55],
  ['jdx', 'Jade Lantern', 'JDL', '#2ec27e', 0.6],
  ['qlg', 'Qilin Gaming', 'QLG', '#f5a623', 0.5],
  ['nrd', 'Nordlys Esports', 'NRD', '#8f7cff', 0.52],
  ['vlk', 'Valkyr Five', 'VK5', '#ff7a45', 0.48],
  ['cnd', 'Condor Crown', 'CDC', '#00c2b8', 0.5],
  ['msa', 'Mesa Wolves', 'MSW', '#c2a878', 0.45],
]
const TEAM_LEAGUE: Record<string, string> = {
  hwa: 'lck', bsn: 'lck', jdx: 'lpl', qlg: 'lpl', nrd: 'lec', vlk: 'lec', cnd: 'lta', msa: 'lta',
}
const STRENGTH: Record<string, number> = Object.fromEntries(TEAM_DEFS.map(d => [d[0], d[4]]))

export const TEAMS: Team[] = TEAM_DEFS.map(([id, name, code, color]) => ({
  id, name, code, color, leagueId: TEAM_LEAGUE[id],
}))

const HANDLES: Record<string, string[]> = {
  hwa: ['Granite', 'Moth', 'Seolhwa', 'Arrow', 'Kettle'],
  bsn: ['Breaker', 'Nami0', 'Fathom', 'Gull', 'Anchor'],
  jdx: ['Peony', 'Xiaolong', 'Ink', 'Yuanfen', 'Lantern'],
  qlg: ['Bastion', 'Hare', 'Cipher', 'Tuo', 'Mist'],
  nrd: ['Fjell', 'Rune', 'Aurora', 'Skadi', 'Hygge'],
  vlk: ['Shieldwall', 'Raven', 'Sigil', 'Ember', 'Halt'],
  cnd: ['Andes', 'Quetzal', 'Solano', 'Pico', 'Brisa'],
  msa: ['Butte', 'Coyote', 'Arroyo', 'Rattler', 'Sage'],
}
export const PLAYERS: Player[] = TEAMS.flatMap(t =>
  HANDLES[t.id].map((handle, i) => ({
    id: `${t.id}-${handle.toLowerCase()}`, handle, teamId: t.id, role: ROLES[i],
  })),
)
const ROSTER = (teamId: string) => PLAYERS.filter(p => p.teamId === teamId)

const CHAMPS: Record<Role, string[]> = {
  TOP: ['Aatrox', 'Renekton', 'Gnar', 'Jax', "K'Sante", 'Rumble', 'Ornn', 'Gragas'],
  JNG: ['Vi', 'Xin Zhao', 'Sejuani', 'Lee Sin', 'Maokai', 'Viego', 'Wukong', 'Skarner'],
  MID: ['Azir', 'Orianna', 'Ahri', 'Sylas', 'Taliyah', 'Yone', 'Viktor', 'Corki'],
  BOT: ["Kai'Sa", 'Varus', 'Ezreal', 'Xayah', 'Jinx', 'Zeri', 'Ashe', 'Kalista'],
  SUP: ['Rakan', 'Nautilus', 'Rell', 'Alistar', 'Leona', 'Braum', 'Renata Glasc', 'Poppy'],
}
const CS_RATE: Record<Role, number> = { TOP: 8.4, JNG: 6.1, MID: 9.0, BOT: 9.6, SUP: 1.2 }
const DMG_RATE: Record<Role, number> = { TOP: 560, JNG: 400, MID: 720, BOT: 780, SUP: 220 }
const KILL_W: Record<Role, number> = { TOP: 1.1, JNG: 1.0, MID: 1.4, BOT: 1.6, SUP: 0.25 }
const MULTI = ['', '', 'Double kill', 'Triple kill', 'Quadra kill', 'PENTAKILL']

interface SimGame { game: Game; plays: Play[] }

/** Simulate a game up to `upTo` minutes. Same seed => same game, so a live
 *  game shown at minute 20 is exactly the first 20 minutes of the full game. */
export function simulateGame(
  matchId: string, number: number, blueId: string, redId: string, upTo = Infinity,
): SimGame {
  const r = rng(hash(`${matchId}#${number}`))
  const duration = 25 + Math.floor(r() * 14)
  const edge = STRENGTH[blueId] - STRENGTH[redId] // >0 favours blue

  const mkLines = (teamId: string): PlayerLine[] =>
    ROSTER(teamId).map(p => ({
      playerId: p.id, champion: '', kills: 0, deaths: 0, assists: 0, cs: 0,
      gold: 500, damage: 0, level: 1, visionScore: 0,
    }))
  const blue: TeamLine = { teamId: blueId, side: 'blue', kills: 0, gold: 2500, towers: 0, dragons: 0, barons: 0, inhibitors: 0, players: mkLines(blueId) }
  const red: TeamLine = { teamId: redId, side: 'red', kills: 0, gold: 2500, towers: 0, dragons: 0, barons: 0, inhibitors: 0, players: mkLines(redId) }
  // draft: no champion twice in a game
  const taken = new Set<string>()
  for (const side of [blue, red]) side.players.forEach((pl, i) => {
    let c: string
    do c = pick(r, CHAMPS[ROLES[i]]); while (taken.has(c))
    taken.add(c); pl.champion = c
  })

  const plays: Play[] = []
  const goldDiff: number[] = [0]
  let firstBlood = false, soulTaken = false
  let nextDragon = 5, nextBaron = 20
  let blueBuffUntil = 0, redBuffUntil = 0 // baron buff
  const id = () => `${matchId}-g${number}-p${plays.length}`
  const handle = (pid: string) => PLAYERS.find(p => p.id === pid)!.handle
  const teamCode = (tid: string) => TEAMS.find(t => t.id === tid)!.code
  const end = Math.min(duration, upTo)
  let winner: TeamLine | undefined

  for (let m = 1; m <= duration; m++) {
    // momentum: gold lead + team strength + baron buff decide who wins fights
    const lead = (blue.gold - red.gold) / 4000
    const pBlue = Math.min(0.85, Math.max(0.15, 0.5 + edge * 1.2 + lead * 0.15 +
      (m <= blueBuffUntil ? 0.15 : 0) - (m <= redBuffUntil ? 0.15 : 0)))
    const minuteRolls = Array.from({ length: 12 }, () => r()) // fixed consumption per minute
    if (m > end) continue

    for (const side of [blue, red]) side.players.forEach((pl, i) => {
      const role = ROLES[i]
      const cs = Math.round(CS_RATE[role] * (0.85 + r() * 0.3) * (m < 2 ? 0.3 : 1))
      pl.cs += cs
      pl.gold += cs * 21 + 125
      pl.damage += Math.round(DMG_RATE[role] * (0.7 + r() * 0.6) * (1 + m / 30))
      pl.visionScore += role === 'SUP' ? 2 : role === 'JNG' ? 1 : r() < 0.5 ? 1 : 0
      pl.level = Math.min(18, 1 + Math.floor(Math.sqrt(m * 9.5)))
    })

    const fight = (winners: TeamLine, losers: TeamLine, kills: number, fightName?: string) => {
      const tally = new Map<string, number>()
      for (let k = 0; k < kills; k++) {
        const killer = weighted(r, winners.players, winners.players.map((_, i) => KILL_W[ROLES[i]]))
        const victim = pick(r, losers.players)
        killer.kills++; killer.gold += 300; victim.deaths++
        winners.players.filter(p => p !== killer && r() < 0.6).forEach(p => { p.assists++; p.gold += 75 })
        winners.kills++
        tally.set(killer.playerId, (tally.get(killer.playerId) ?? 0) + 1)
        if (!firstBlood) {
          firstBlood = true
          plays.push({ id: id(), matchId, gameNumber: number, minute: m, kind: 'first_blood', teamId: winners.teamId, playerId: killer.playerId,
            title: `First blood for ${handle(killer.playerId)}`,
            detail: `${killer.champion} draws first blood on ${victim.champion}.`, hype: 45 })
        }
      }
      const [topId, top] = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]
      if (top >= 2) {
        const champ = winners.players.find(p => p.playerId === topId)!.champion
        plays.push({ id: id(), matchId, gameNumber: number, minute: m, kind: 'multikill', teamId: winners.teamId, playerId: topId,
          title: `${MULTI[Math.min(5, top)]}: ${handle(topId)}`,
          detail: `${handle(topId)} on ${champ} takes over the fight.`, hype: [0, 0, 60, 78, 90, 100][Math.min(5, top)] })
      } else if (fightName) {
        plays.push({ id: id(), matchId, gameNumber: number, minute: m, kind: 'teamfight', teamId: winners.teamId,
          title: `${teamCode(winners.teamId)} win the fight ${kills}-${Math.floor(kills / 3)}`,
          detail: fightName, hype: 40 + kills * 6 })
      }
      if (kills > 1) {
        // the losing side usually trades back a little
        const back = Math.floor(kills / 3)
        for (let k = 0; k < back; k++) {
          const killer = pick(r, losers.players), victim = pick(r, winners.players)
          killer.kills++; killer.gold += 300; victim.deaths++; losers.kills++
        }
      }
    }

    // skirmishes
    if (minuteRolls[0] < 0.24 + m * 0.012) {
      const blueWins = minuteRolls[1] < pBlue
      fight(blueWins ? blue : red, blueWins ? red : blue, 1)
    }
    // teamfights from mid game
    if (m >= 14 && minuteRolls[2] < 0.12) {
      const blueWins = minuteRolls[3] < pBlue
      fight(blueWins ? blue : red, blueWins ? red : blue, 2 + Math.floor(minuteRolls[4] * 4),
        pick(r, ['Clean engage in the river.', 'Collapse around the objective.', 'Flank from fog wins it.', 'Huge 5v5 in mid lane.']))
    }
    // dragons
    if (m === nextDragon) {
      const taker = minuteRolls[5] < pBlue ? blue : red
      taker.dragons++; taker.gold += 400
      const elder = soulTaken
      const soul = !soulTaken && taker.dragons === 4
      if (soul) soulTaken = true
      plays.push({ id: id(), matchId, gameNumber: number, minute: m, kind: 'dragon', teamId: taker.teamId,
        title: soul ? `${teamCode(taker.teamId)} claim Dragon Soul` : elder ? `Elder Dragon to ${teamCode(taker.teamId)}` : `${teamCode(taker.teamId)} take dragon #${taker.dragons}`,
        detail: soul ? 'Soul secured. The map is theirs to play.' : elder ? 'Execute buff active. Any fight now could end it.' : 'Drake secured.', hype: soul ? 80 : elder ? 75 : 20 })
      nextDragon = m + 5
    }
    if (m === 14) {
      const taker = minuteRolls[6] < pBlue ? blue : red
      taker.gold += 300
      plays.push({ id: id(), matchId, gameNumber: number, minute: m, kind: 'herald', teamId: taker.teamId,
        title: `${teamCode(taker.teamId)} secure the Herald`, detail: 'Herald heads top lane.', hype: 15 })
    }
    if (m >= nextBaron && minuteRolls[7] < 0.35) {
      const taker = minuteRolls[8] < pBlue ? blue : red
      taker.barons++; taker.gold += 1500
      if (taker === blue) blueBuffUntil = m + 3; else redBuffUntil = m + 3
      plays.push({ id: id(), matchId, gameNumber: number, minute: m, kind: 'baron', teamId: taker.teamId,
        title: `Baron to ${teamCode(taker.teamId)}`, detail: minuteRolls[9] < 0.3 ? 'Stolen out of the pit!' : 'Clean Baron take.', hype: minuteRolls[9] < 0.3 ? 95 : 65 })
      nextBaron = m + 6
    }
    // towers & inhibs
    if (m >= 8 && minuteRolls[10] < 0.25 + m * 0.01) {
      const taker = minuteRolls[11] < pBlue ? blue : red
      if (taker.towers < 11) {
        taker.towers++; taker.gold += 550
        if (taker.towers >= 6 && taker.towers % 3 === 0 && taker.inhibitors < 3) {
          taker.inhibitors++
          plays.push({ id: id(), matchId, gameNumber: number, minute: m, kind: 'inhibitor', teamId: taker.teamId,
            title: `${teamCode(taker.teamId)} break an inhibitor`, detail: 'Super minions incoming.', hype: 35 })
        } else if (taker.towers === 1) {
          plays.push({ id: id(), matchId, gameNumber: number, minute: m, kind: 'tower', teamId: taker.teamId,
            title: `First tower to ${teamCode(taker.teamId)}`, detail: 'First turret falls.', hype: 15 })
        }
      }
    }
    blue.gold = 2500 + blue.players.reduce((a, p) => a + p.gold - 500, 0)
    red.gold = 2500 + red.players.reduce((a, p) => a + p.gold - 500, 0)
    goldDiff.push(blue.gold - red.gold)
  }

  const done = end >= duration
  if (done) {
    const lead = blue.gold - red.gold + (blue.towers - red.towers) * 400
    winner = lead + edge * 3000 > 0 ? blue : red
    plays.push({ id: id(), matchId, gameNumber: number, minute: duration, kind: 'nexus', teamId: winner.teamId,
      title: `${teamCode(winner.teamId)} win game ${number}`, detail: `Nexus down at ${duration}:00.`, hype: 55 })
  }
  return {
    game: {
      number, state: done ? 'completed' : 'live', minute: end, winnerTeamId: winner?.teamId,
      blue, red, goldDiff,
    },
    plays: plays.filter(p => p.minute <= end),
  }
}

/** Play a whole series. In live mode, games from the "live" game onward share
 *  a clock of `liveMinute` minutes (with a 6 minute break between games). */
function playSeries(m: Omit<Match, 'games' | 'score' | 'state'>, mode: 'completed' | 'live', liveMinute = 0) {
  const need = Math.ceil(m.bestOf / 2)
  const score: [number, number] = [0, 0]
  const games: Game[] = []
  const plays: Play[] = []
  const liveFrom = mode === 'live' ? 1 + (hash(m.id) % need) : Infinity
  let clock = liveMinute
  let live = false
  for (let n = 1; score[0] < need && score[1] < need; n++) {
    const [blueId, redId] = n % 2 ? m.teamIds : [m.teamIds[1], m.teamIds[0]]
    if (n >= liveFrom && clock <= 0) { live = true; break } // between games
    const sim = simulateGame(m.id, n, blueId, redId, n >= liveFrom ? clock : Infinity)
    games.push(sim.game); plays.push(...sim.plays)
    if (sim.game.state === 'live') { live = true; break }
    if (n >= liveFrom) clock -= sim.game.minute + 6
    score[sim.game.winnerTeamId === m.teamIds[0] ? 0 : 1]++
  }
  return { match: { ...m, games, score, state: live ? 'live' : 'completed' } as Match, plays }
}

const STAGES = ['Week 6', 'Week 7', 'Playoffs R1', 'Playoffs R2']
const pageOpenedAt = Date.now()

export function demoSnapshot(now = Date.now()): Snapshot {
  const day = 86400000
  const today = Math.floor(now / day) * day
  const matches: Match[] = []
  const plays: Play[] = []
  // Demo clock: the live game started 12 min in and runs 3x speed while open.
  // Loops every ~40 real minutes so there is always something live.
  const liveMinute = 12 + Math.floor((now - pageOpenedAt) / 20000) % 120

  for (const lg of LEAGUES) {
    const [a, b] = TEAMS.filter(t => t.leagueId === lg.id).map(t => t.id)
    const base = (i: number, offsetDays: number, hour: number, bo: number, teams: [string, string]) => ({
      id: `${lg.id}-${i}`, leagueId: lg.id, stage: STAGES[Math.min(3, i % 4)],
      startTime: new Date(today + offsetDays * day + hour * 3600000).toISOString(),
      bestOf: bo, teamIds: teams,
    })
    // history for stats
    for (let i = 0; i < 6; i++) {
      const { match, plays: p } = playSeries(base(i, i - 9, 9 + i % 3, 3, i % 2 ? [a, b] : [b, a]), 'completed')
      matches.push(match); plays.push(...p)
    }
    // one live series in two leagues; the others just finished
    const liveNow = lg.id === 'lck' || lg.id === 'lec'
    const { match, plays: p } = playSeries(base(6, 0, 0, 5, [a, b]),
      liveNow ? 'live' : 'completed', liveMinute)
    match.startTime = new Date(now - 90 * 60000).toISOString()
    matches.push(match); plays.push(...p)
    // upcoming
    for (let i = 7; i < 9; i++) {
      matches.push({ ...base(i, i - 6, 10 + i % 3, i === 8 ? 5 : 3, i % 2 ? [b, a] : [a, b]),
        state: 'upcoming', score: [0, 0], games: [] })
    }
  }
  matches.sort((x, y) => y.startTime.localeCompare(x.startTime))
  return {
    source: 'demo',
    delayNote: 'Demo data: fictional teams and players. The live game runs at 3x speed.',
    leagues: LEAGUES, teams: TEAMS, players: PLAYERS, matches, plays,
  }
}
