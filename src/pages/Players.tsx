import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDate, useSnap } from '../App'
import { PlayerPhoto, TeamBadge, useLookup } from '../components/bits'
import { kda, seasonStats, windowFor } from '../data/store'
import EmptyDay from '../components/EmptyDay'
import type { PlayerSeasonStats, Role } from '../data/types'
import { ROLES } from '../data/types'

type SortKey = 'kda' | 'csPerMin' | 'dpm' | 'killParticipation' | 'kills'
const SORTS: { id: SortKey; label: string; get: (s: PlayerSeasonStats) => number; fmt: (s: PlayerSeasonStats) => string }[] = [
  { id: 'kda', label: 'KDA', get: s => (s.kills + s.assists) / Math.max(1, s.deaths), fmt: s => kda(s.kills, s.deaths, s.assists) },
  { id: 'dpm', label: 'DPM', get: s => s.dpm, fmt: s => Math.round(s.dpm).toString() },
  { id: 'csPerMin', label: 'CS/min', get: s => s.csPerMin, fmt: s => s.csPerMin.toFixed(1) },
  { id: 'killParticipation', label: 'KP', get: s => s.killParticipation, fmt: s => Math.round(s.killParticipation * 100) + '%' },
  { id: 'kills', label: 'Kills', get: s => s.kills, fmt: s => s.kills.toString() },
]

export default function PlayersPage() {
  const snap = useSnap()
  const { player, team } = useLookup()
  const stats = useMemo(() => seasonStats(snap), [snap])
  const { date } = useDate()
  const win = windowFor(date)
  const fmt = (t: number) => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' })
  const [role, setRole] = useState<Role | 'ALL'>('ALL')
  const [sort, setSort] = useState<SortKey>('kda')
  const [q, setQ] = useState('')
  const s = SORTS.find(x => x.id === sort)!
  const rows = [...stats.values()]
    .map(st => ({ st, p: player(st.playerId)! }))
    .filter(({ p }) => p && (role === 'ALL' || p.role === role) && p.handle.toLowerCase().includes(q.toLowerCase()))
    .sort((x, y) => s.get(y.st) - s.get(x.st))

  return (
    <div className="page">
      <p className="period-note">Stats from completed games {fmt(win.from)} – {fmt(Math.min(win.to, Date.now()))}. Change the date above to look at another day.</p>
      <input className="search" placeholder="Search players" value={q} onChange={e => setQ(e.target.value)} />
      <div className="chips">
        {(['ALL', ...ROLES] as const).map(r => <button key={r} className={role === r ? 'on' : ''} onClick={() => setRole(r)}>{r === 'ALL' ? 'All roles' : r}</button>)}
      </div>
      <div className="segmented">
        {SORTS.map(x => <button key={x.id} className={sort === x.id ? 'on' : ''} onClick={() => setSort(x.id)}>{x.label}</button>)}
      </div>
      <ol className="leaderboard">
        {rows.map(({ st, p }, i) => (
          <li key={p.id}>
            <Link to={`/player/${p.id}`} className="card lb-row">
              <span className="rank">{i + 1}</span>
              <span className="pics lb-pics">
                <PlayerPhoto handle={p.handle} photo={p.photo} team={team(p.teamId).name} color={team(p.teamId).color} size={46} />
                <TeamBadge team={team(p.teamId)} size={18} />
              </span>
              <span className="lb-name"><b>{p.handle}</b><span className="muted small">{team(p.teamId).code} · {p.role} · {st.games} games</span></span>
              <span className="lb-val">{s.fmt(st)}</span>
            </Link>
          </li>
        ))}
      </ol>
      {rows.length === 0 && (stats.size ? <p className="muted">No players match.</p> : <EmptyDay what="completed games this week" />)}
    </div>
  )
}
