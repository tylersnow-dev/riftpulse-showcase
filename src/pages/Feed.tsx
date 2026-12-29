import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDate, useSnap } from '../App'
import EmptyDay from '../components/EmptyDay'
import { LiveDot, MatchCard, PLAY_ICON, TeamBadge, timeLabel, useLocal, useLookup } from '../components/bits'
import type { Match, Play } from '../data/types'

const REACTIONS = ['🔥', '😮', '😂', '🐐']

export default function FeedPage() {
  const snap = useSnap()
  const { isToday, league } = useDate()
  const { team } = useLookup()
  const [bigOnly, setBigOnly] = useState(true)
  const shortOf = (leagueId: string) => snap.leagues.find(l => l.id === leagueId)?.short
  const inLeague = (m: Match) => league === 'all' || shortOf(m.leagueId) === league

  const live = snap.matches.filter(m => m.state === 'live' && inLeague(m))
  const next = snap.matches.filter(m => isToday && m.state === 'upcoming' && inLeague(m))
    .sort((a, b) => a.startTime.localeCompare(b.startTime)).slice(0, 3)

  const posts = useMemo(() => {
    const byId = new Map(snap.matches.map(m => [m.id, m]))
    return snap.plays
      .filter(p => byId.has(p.matchId) && inLeague(byId.get(p.matchId)!) && (!bigOnly || p.hype >= 40))
      .map(p => ({ p, m: byId.get(p.matchId)! }))
      .map(x => ({ ...x, live: x.m.games.find(g => g.number === x.p.gameNumber)?.state === 'live' ? 1 : 0 }))
      .sort((a, b) => b.live - a.live || b.m.startTime.localeCompare(a.m.startTime) || b.p.gameNumber - a.p.gameNumber || b.p.minute - a.p.minute)
      .slice(0, 60)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap, league, bigOnly])

  return (
    <div className="page">

      {live.length > 0 && (
        <section>
          <h2>Live now</h2>
          <div className="hscroll">{live.map(m => <MatchCard key={m.id} match={m} />)}</div>
        </section>
      )}

      {next.length > 0 && (
        <section>
          <h2>Pick'em</h2>
          <div className="hscroll">{next.map(m => <PickCard key={m.id} match={m} />)}</div>
        </section>
      )}

      <section>
        <div className="section-head">
          <h2>Plays</h2>
          <label className="toggle"><input type="checkbox" checked={bigOnly} onChange={e => setBigOnly(e.target.checked)} /> Big moments only</label>
        </div>
        {!isToday && <p className="period-note">Plays from the chosen period.</p>}
        {posts.length === 0 && (snap.matches.some(m => m.games.length)
          ? <p className="muted">No standout plays in these games. {snap.source === 'grid' && 'Play-by-play needs an event feed; see the README.'}</p>
          : <EmptyDay what="games this week" />)}
        {posts.map(({ p, m }) => <PlayPost key={p.id} play={p} match={m} teamName={team(p.teamId).code} />)}
      </section>
    </div>
  )
}

function PlayPost({ play, match }: { play: Play; match: Match; teamName: string }) {
  const { team, league, player } = useLookup()
  const [mine, setMine] = useLocal<string | null>(`react:${play.id}`, null)
  const t = team(play.teamId)
  const [a, b] = match.teamIds.map(team)
  // seed counts from hype so the feed looks alive in demo mode
  const base = (i: number) => Math.round(play.hype * (4 - i) * 0.7) + (play.id.length * (i + 3)) % 17
  const isLiveGame = match.games.find(g => g.number === play.gameNumber)?.state === 'live'
  return (
    <article className="card post" style={{ borderLeftColor: t.color }}>
      <header>
        <TeamBadge team={t} size={30} />
        <div>
          <div className="post-title">{PLAY_ICON[play.kind]} {play.title}</div>
          <div className="post-sub">
            <Link to={`/match/${match.id}`}>{a.code} vs {b.code}</Link> · {league(match.leagueId)?.short} · Game {play.gameNumber}{play.approx ? '' : ` · ${play.minute}′`}
            {isLiveGame && <> · <LiveDot /></>}
          </div>
        </div>
      </header>
      <p>{play.detail} {play.playerId && player(play.playerId) && (
        <Link to={`/player/${play.playerId}`}>See {player(play.playerId)!.handle}'s stats →</Link>)}
      </p>
      <footer className="reactions">
        {REACTIONS.map((r, i) => (
          <button key={r} className={mine === r ? 'on' : ''} onClick={() => setMine(mine === r ? null : r)}>
            {r} {base(i) + (mine === r ? 1 : 0)}
          </button>
        ))}
      </footer>
    </article>
  )
}

function PickCard({ match }: { match: Match }) {
  const { team } = useLookup()
  const [pick, setPick] = useLocal<string | null>(`pick:${match.id}`, null)
  const [a, b] = match.teamIds.map(team)
  return (
    <div className="card pick-card">
      <div className="match-meta"><span>Bo{match.bestOf}</span><span>{timeLabel(match.startTime)}</span></div>
      <div className="pick-row">
        {[a, b].map(t => (
          <button key={t.id} className={pick === t.id ? 'on' : ''} style={{ ['--c' as string]: t.color }} onClick={() => setPick(pick === t.id ? null : t.id)}>
            <TeamBadge team={t} size={36} />
            <span>{t.code}</span>
          </button>
        ))}
      </div>
      <div className="muted small">{pick ? `You picked ${team(pick).code}` : 'Who wins?'}</div>
    </div>
  )
}
