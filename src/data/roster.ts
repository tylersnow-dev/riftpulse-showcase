// Players' team, main role and photo, bundled with the app (src/data/roster.json,
// built by `npm run roster`). Lookups here need no network, so they can't be
// broken by Leaguepedia's rate limits.
import data from './roster.json'
import type { Role } from './types'

export interface RosterInfo { photo: string | null; role: Role | null }
type Entry = [name: string, team: string, role: string, photo: string | null]

// via unknown: TypeScript reads the JSON rows as loose arrays, not 4-item tuples
const players = (data as unknown as { players: Record<string, Entry[]> }).players
export const rosterSize = Object.keys(players).length
export const rosterNorm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const teamKey = (s: string) => rosterNorm(s.replace(/esports|gaming|team|club/gi, ''))
const sameTeam = (a: string, b: string) => { const x = teamKey(a), y = teamKey(b); return !!x && !!y && (x.includes(y) || y.includes(x)) }

/** The bundled entry for a player, preferring the one on `team` when a handle is shared. */
export function rosterLookup(handle: string, team?: string): RosterInfo | undefined {
  const list = players[rosterNorm(handle)]
  if (!list?.length) return undefined
  const pick = (team && list.find(e => sameTeam(e[1], team))) || (list.length === 1 || !team ? list[0] : undefined)
  return pick ? { photo: pick[3], role: pick[2] as Role } : undefined
}
