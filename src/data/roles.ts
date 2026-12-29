import type { Game, Player, Role } from './types'
import { ROLES } from './types'

/**
 * GRID doesn't say who plays which role. Most players' roles come from the
 * bundled roster or Leaguepedia; this fills in the rest instead of guessing
 * from GRID's player order (which put GALA in the jungle, for example).
 *
 * For each team, the roles its known players already hold are taken, and the
 * unknown players are given the remaining roles in the way that best fits
 * what they played across every loaded game:
 *  - champions: how often known players play that champion in each role,
 *    plus the champion's class (Marksman -> bot, Support -> support, ...)
 *  - farm: the support has the lowest CS on the team, the bot laner and
 *    mid laner the most.
 */
export function inferRoles(players: Map<string, Player>, known: Set<string>, games: Game[], tagsOf: ((champ: string) => string[]) | null) {
  const unknown = [...players.values()].filter(p => !known.has(p.id))
  if (!unknown.length) return

  // champion -> role counts, from players whose role we trust
  const champRole = new Map<string, Record<string, number>>()
  for (const g of games) for (const side of [g.blue, g.red]) for (const pl of side.players) {
    if (!known.has(pl.playerId) || !pl.champion) continue
    const role = players.get(pl.playerId)?.role
    if (!role) continue
    const c = champRole.get(pl.champion) ?? {}
    c[role] = (c[role] ?? 0) + 1
    champRole.set(pl.champion, c)
  }

  // score[player][role]: evidence summed over the player's games
  const score = new Map<string, Record<Role, number>>()
  const blank = () => Object.fromEntries(ROLES.map(r => [r, 0])) as Record<Role, number>
  for (const g of games) for (const side of [g.blue, g.red]) {
    const byCs = [...side.players].sort((a, b) => a.cs - b.cs).map(pl => pl.playerId)
    for (const pl of side.players) {
      if (known.has(pl.playerId)) continue
      const s = score.get(pl.playerId) ?? blank()
      const seen = champRole.get(pl.champion)
      if (seen) {
        const total = Object.values(seen).reduce((a, b) => a + b, 0)
        for (const r of ROLES) s[r] += 3 * (seen[r] ?? 0) / total
      }
      const tags = tagsOf?.(pl.champion) ?? []
      if (tags[0] === 'Marksman') s.BOT += 3
      else if (tags.includes('Marksman')) s.BOT += 1
      if (tags[0] === 'Support') s.SUP += 2.5
      else if (tags.includes('Support')) s.SUP += 1
      if (tags[0] === 'Mage' || tags[0] === 'Assassin') s.MID += 1.5
      if (tags[0] === 'Fighter' || tags[0] === 'Tank') { s.TOP += 1; s.JNG += 0.8 }
      if (side.players.length === 5) {
        const rank = byCs.indexOf(pl.playerId) // 0 = least farm
        if (rank === 0) s.SUP += 3
        else if (rank === 1) s.JNG += 1
        if (rank >= 3) { s.BOT += 0.8; s.MID += 0.8; s.TOP += 0.4 }
      }
      score.set(pl.playerId, s)
    }
  }

  // per team: put the unknown players into the free roles, best total score first
  const teams = new Set(unknown.map(p => p.teamId))
  for (const teamId of teams) {
    const roster = [...players.values()].filter(p => p.teamId === teamId)
    const taken = new Set(roster.filter(p => known.has(p.id)).map(p => p.role))
    const free = ROLES.filter(r => !taken.has(r))
    const todo = roster.filter(p => !known.has(p.id) && score.has(p.id))
    if (!todo.length) continue
    const pool = free.length >= todo.length ? free : [...ROLES] // more players than free roles: subs, allow repeats
    let best: { total: number; roles: Role[] } = { total: -Infinity, roles: [] }
    const walk = (i: number, used: Set<Role>, roles: Role[], total: number) => {
      if (i === todo.length) { if (total > best.total) best = { total, roles: [...roles] }; return }
      for (const r of pool) {
        if (pool === free && used.has(r)) continue
        used.add(r); roles.push(r)
        walk(i + 1, used, roles, total + score.get(todo[i].id)![r])
        roles.pop(); if (pool === free) used.delete(r)
      }
    }
    if (todo.length <= 6) walk(0, new Set(), [], 0)
    else best.roles = todo.map(p => ROLES.reduce((a, r) => (score.get(p.id)![r] > score.get(p.id)![a] ? r : a), ROLES[0]))
    todo.forEach((p, i) => { p.role = best.roles[i] ?? p.role })
  }
}
