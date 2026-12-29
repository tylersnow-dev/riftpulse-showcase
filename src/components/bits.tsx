import { Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { useSnap } from '../App'
import type { Match, PlayKind, Team } from '../data/types'
import { useChampionIcon, usePlayerPhoto } from '../data/images'

export function useLookup() {
  const snap = useSnap()
  return {
    team: (id: string) => snap.teams.find(t => t.id === id)!,
    player: (id: string) => snap.players.find(p => p.id === id),
    league: (id: string) => snap.leagues.find(l => l.id === id),
  }
}

export function TeamBadge({ team, size = 34 }: { team: Team; size?: number }) {
  const [broken, setBroken] = useState(false)
  if (team.logo && !broken) return (
    <span className="badge logo" style={{ width: size, height: size }} title={team.name}>
      <img src={team.logo} alt={team.code} referrerPolicy="no-referrer" onError={() => setBroken(true)} />
    </span>
  )
  return (
    <span className="badge" style={{ background: team.color, width: size, height: size, fontSize: size * 0.32 }}>
      {team.code}
    </span>
  )
}

/** Game length as m:ss (to the second when the data has it). */
export function gameClock(g: { minute: number; seconds?: number }) {
  const s = g.seconds ?? g.minute * 60
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function LiveDot() { return <span className="live-dot">LIVE</span> }

export function timeLabel(iso: string) {
  const d = new Date(iso)
  const today = new Date()
  const sameDay = d.toDateString() === today.toDateString()
  const t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  return sameDay ? `Today ${t}` : `${d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} ${t}`
}

export function MatchCard({ match }: { match: Match }) {
  const { team, league } = useLookup()
  const [a, b] = match.teamIds.map(team)
  const live = match.games.find(g => g.state === 'live')
  const winner = match.state === 'completed' ? (match.score[0] > match.score[1] ? 0 : 1) : -1
  return (
    <Link to={`/match/${match.id}`} className={`card match-card ${match.state}`}>
      <div className="match-meta">
        <span>{league(match.leagueId)?.short} · {match.stage} · Bo{match.bestOf}</span>
        {match.state === 'live' ? <LiveDot /> : <span>{match.state === 'upcoming' ? timeLabel(match.startTime) : 'Final'}</span>}
      </div>
      {[a, b].map((t, i) => (
        <div key={t.id} className={`match-row ${winner === 1 - i ? 'lost' : ''}`}>
          <TeamBadge team={t} size={28} />
          <span className="team-name">{t.name}</span>
          <span className="score">{match.state === 'upcoming' ? '' : match.score[i]}</span>
        </div>
      ))}
      {live && (
        <div className="match-live-line">
          Game {live.number} · {gameClock(live)} · Kills {live.blue.kills}–{live.red.kills} · Gold {(live.blue.gold / 1000).toFixed(1)}k–{(live.red.gold / 1000).toFixed(1)}k
        </div>
      )}
    </Link>
  )
}

export const PLAY_ICON: Record<PlayKind, string> = {
  first_blood: '🩸', kill: '⚔️', multikill: '🔥', dragon: '🐉', baron: '👑', herald: '🦀',
  tower: '🏰', inhibitor: '💥', teamfight: '⚔️', nexus: '🏆',
}

/** Small persisted state, used for reactions and pick'em. */
export function useLocal<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : init } catch { return init }
  })
  useEffect(() => { localStorage.setItem(key, JSON.stringify(v)) }, [key, v])
  return [v, setV]
}

export function GoldChart({ diff, blue, red }: { diff: number[]; blue: Team; red: Team }) {
  if (diff.length < 3) return null
  const w = 320, h = 120, max = Math.max(2000, ...diff.map(Math.abs))
  const x = (i: number) => (i / (diff.length - 1)) * w
  const y = (v: number) => h / 2 - (v / max) * (h / 2 - 6)
  const path = diff.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
  const area = `${path}L${w},${h / 2}L0,${h / 2}Z`
  const last = diff[diff.length - 1]
  return (
    <figure className="gold-chart">
      <figcaption>
        Gold lead · <b style={{ color: last >= 0 ? blue.color : red.color }}>
          {last >= 0 ? blue.code : red.code} +{(Math.abs(last) / 1000).toFixed(1)}k
        </b>
      </figcaption>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label="Gold lead over time">
        <defs>
          <clipPath id="top"><rect x="0" y="0" width={w} height={h / 2} /></clipPath>
          <clipPath id="bot"><rect x="0" y={h / 2} width={w} height={h / 2} /></clipPath>
        </defs>
        <path d={area} fill={blue.color} opacity=".25" clipPath="url(#top)" />
        <path d={area} fill={red.color} opacity=".25" clipPath="url(#bot)" />
        <line x1="0" x2={w} y1={h / 2} y2={h / 2} className="axis" />
        <path d={path} fill="none" stroke="var(--fg)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="chart-legend"><span>{blue.code} ahead ↑</span><span>{diff.length - 1} min</span><span>↓ {red.code} ahead</span></div>
    </figure>
  )
}

export function ChampIcon({ name, size = 28 }: { name: string; size?: number }) {
  const icon = useChampionIcon()(name)
  const [broken, setBroken] = useState(false)
  if (!icon || broken) return <span className="champ-icon fallback" style={{ width: size, height: size, fontSize: size * 0.4 }} title={name}>{name.slice(0, 2)}</span>
  return <img className="champ-icon" src={icon} alt={name} title={name} width={size} height={size} loading="lazy" onError={() => setBroken(true)} />
}

/** Player photo with a team-colored initial as fallback. */
export function PlayerPhoto({ handle, team, photo, color = '#2a3240', size = 36 }: { handle: string; team?: string; photo?: string; color?: string; size?: number }) {
  const url = usePlayerPhoto(handle, team, photo)
  const [broken, setBroken] = useState(false)
  if (!url || broken) return (
    <span className="player-photo fallback" style={{ width: size, height: size, background: color, fontSize: size * 0.42 }}>
      {handle.slice(0, 1).toUpperCase()}
    </span>
  )
  return <img className="player-photo" src={url} alt={handle} width={size} height={size} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
}
