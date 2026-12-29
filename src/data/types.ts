export type Role = 'TOP' | 'JNG' | 'MID' | 'BOT' | 'SUP'
export const ROLES: Role[] = ['TOP', 'JNG', 'MID', 'BOT', 'SUP']

export interface League {
  id: string
  name: string
  short: string
  region: string
}

export interface Team {
  id: string
  name: string
  code: string
  color: string
  leagueId: string
  logo?: string
}

export interface Player {
  id: string
  handle: string
  teamId: string
  role: Role
  /** direct photo URL when the data source has one */
  photo?: string
}

export type MatchState = 'upcoming' | 'live' | 'completed'

export interface PlayerLine {
  playerId: string
  champion: string
  kills: number
  deaths: number
  assists: number
  cs: number
  gold: number
  damage: number
  level: number
  visionScore: number
}

export interface TeamLine {
  teamId: string
  side: 'blue' | 'red'
  kills: number
  gold: number
  towers: number
  dragons: number
  barons: number
  inhibitors: number
  players: PlayerLine[]
}

export type PlayKind =
  | 'first_blood'
  | 'kill'
  | 'multikill'
  | 'dragon'
  | 'baron'
  | 'herald'
  | 'tower'
  | 'inhibitor'
  | 'teamfight'
  | 'nexus'

export interface Play {
  id: string
  matchId: string
  gameNumber: number
  minute: number
  kind: PlayKind
  teamId: string
  playerId?: string
  title: string
  detail: string
  /** 0-100: how big a moment this was, used to rank highlights */
  hype: number
  /** true when the data has no time for this play: `minute` is only for ordering, not shown */
  approx?: boolean
}

export interface Game {
  number: number
  state: MatchState
  /** minutes played so far (live) or total length (completed) */
  minute: number
  /** the same length to the second, when the source gives it */
  seconds?: number
  winnerTeamId?: string
  blue: TeamLine
  red: TeamLine
  /** blue-side gold lead at each minute (negative = red ahead) */
  goldDiff: number[]
}

export interface Match {
  id: string
  leagueId: string
  stage: string
  startTime: string
  bestOf: number
  state: MatchState
  teamIds: [string, string]
  score: [number, number]
  games: Game[]
}

export interface PlayerSeasonStats {
  playerId: string
  games: number
  wins: number
  kills: number
  deaths: number
  assists: number
  csPerMin: number
  dpm: number
  goldPerMin: number
  killParticipation: number
  champions: { name: string; games: number; wins: number }[]
}

/** Everything the UI needs, from whichever source is configured. */
export interface Snapshot {
  source: 'demo' | 'grid' | 'leaguepedia'
  delayNote?: string
  leagues: League[]
  teams: Team[]
  players: Player[]
  matches: Match[]
  plays: Play[]
}

/** Time range to load, in ms since epoch. */
export interface Window { from: number; to: number }
