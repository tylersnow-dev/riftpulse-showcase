import BackLink from '../components/BackLink'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useDate, useSnap } from '../App'
import { ChampIcon, gameClock, PLAY_ICON, PlayerPhoto, TeamBadge, useLookup } from '../components/bits'
import { dayKey, fmtGold, kda, seasonStats, SOURCE, teamHistory } from '../data/store'
import type { Game, Match, PlayerLine, Team } from '../data/types'

export default function PlayerPage() {
  const { id } = useParams()
  return <div className="player-enter" key={id}><PlayerProfile /></div>
}

function PlayerProfile() {
  const { id } = useParams()
  const snap = useSnap()
  const { player, team } = useLookup()
  const p = player(id!)
  const hist = usePlayerGames(p?.id ?? '', p?.teamId ?? '', snap.matches)
  const recent = hist.rows.slice(0, hist.shown)
  // stats and champion pool cover the games listed below, whatever series you came from
  const all = useMemo(() => seasonStats({ ...snap, matches: recent.map(r => ({ ...r.m, games: [r.g] })) }), [snap, recent])
  if (!p) return <div className="page"><p>Player not found. <Link to="/players">Back</Link></p></div>
  const st = all.get(p.id)
  const t = team(p.teamId)

  // role averages (from the same games), to show how this player compares to peers
  const roleOf = (pid: string) => player(pid)?.role ?? hist.players.get(pid)
  const peers = [...all.values()].filter(s => roleOf(s.playerId) === p.role)
  const avg = (f: (s: typeof peers[number]) => number) => peers.reduce((a, s) => a + f(s), 0) / Math.max(1, peers.length)

  const plays = snap.plays.filter(pl => pl.playerId === p.id && pl.hype >= 40).slice(-5).reverse()

  const tile = (label: string, val: string, peer?: number, mine?: number) => (
    <div className="tile">
      <div className="tile-val">{val}</div>
      <div className="tile-label">{label}</div>
      {peer !== undefined && mine !== undefined && (
        <div className={`tile-cmp ${mine >= peer ? 'up' : 'down'}`}>{mine >= peer ? '▲' : '▼'} vs {p.role} avg</div>
      )}
    </div>
  )

  return (
    <div className="page">
      <BackLink to="/players" label="Players" />
      <div className="card player-hero" style={{ borderTopColor: t.color }}>
        <span className="pics hero-pics">
          <PlayerPhoto handle={p.handle} photo={p.photo} team={t.name} color={t.color} size={96} />
          <TeamBadge team={t} size={26} />
        </span>
        <div>
          <h1>{p.handle}</h1>
          <div className="muted">{t.name} · {p.role}</div>
        </div>
      </div>
      {!st ? <p className="muted">No completed games yet.</p> : (
        <>
          <div className="tiles">
            {tile('KDA', kda(st.kills, st.deaths, st.assists), avg(s => (s.kills + s.assists) / Math.max(1, s.deaths)), (st.kills + st.assists) / Math.max(1, st.deaths))}
            {tile('Win rate', Math.round(st.wins / st.games * 100) + '%')}
            {tile('CS/min', st.csPerMin.toFixed(1), avg(s => s.csPerMin), st.csPerMin)}
            {tile('DPM', Math.round(st.dpm).toString(), avg(s => s.dpm), st.dpm)}
            {tile('Gold/min', Math.round(st.goldPerMin).toString(), avg(s => s.goldPerMin), st.goldPerMin)}
            {tile('Kill part.', Math.round(st.killParticipation * 100) + '%', avg(s => s.killParticipation), st.killParticipation)}
          </div>
          <section>
            <h2>Champion pool</h2>
            <div className="champ-list">
              {st.champions.map(c => (
                <div key={c.name} className="champ">
                  <ChampIcon name={c.name} size={36} />
                  <div>
                  <span>{c.name}</span>
                  <span className="muted small">{c.games} game{c.games === 1 ? "" : "s"} · {Math.round(c.wins / c.games * 100)}% WR</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
      {plays.length > 0 && (
        <section>
          <h2>Highlights</h2>
          {plays.map(pl => (
            <Link key={pl.id} to={`/match/${pl.matchId}`} className="card mini-play">{PLAY_ICON[pl.kind]} {pl.title} <span className="muted small">Game {pl.gameNumber}{pl.approx ? '' : ` · ${pl.minute}′`}</span></Link>
          ))}
        </section>
      )}
      <section>
        <h2>Recent games</h2>
        {recent.length > 0 && <GamesTable rows={recent} teamId={p.teamId} teamOf={id => hist.teams.get(id) ?? team(id)} />}
        {hist.err && <p className="muted small">Couldn't load games: {hist.err}</p>}
        {hist.busy && <p className="muted small">Loading games…</p>}
        {!hist.busy && hist.canMore && <button className="more-btn" onClick={hist.more}>Show more games ▾</button>}
        {!hist.busy && !hist.canMore && recent.length > 10 && <p className="muted small">That's every game we have for this player's team.</p>}
      </section>
    </div>
  )
}

type Row = { m: Match; g: Game; line: PlayerLine }

/** Every game in `matches` this player played, newest first. */
function gamesOf(matches: Match[], playerId: string): Row[] {
  return matches
    .flatMap(m => m.games.map(g => ({ m, g })))
    .map(({ m, g }) => {
      const line = [g.blue, g.red].flatMap(s => s.players).find(x => x.playerId === playerId)
      return line ? { m, g, line } : null
    })
    .filter((r): r is Row => r !== null)
    .sort((x, y) => y.m.startTime.localeCompare(x.m.startTime) || y.g.number - x.g.number)
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' })

function GamesTable({ rows, teamId, teamOf }: { rows: Row[]; teamId: string; teamOf: (id: string) => Team | undefined }) {
  const { setDate } = useDate()
  const snap = useSnap()
  const navigate = useNavigate()
  // a match from another day needs that day loaded before its page can show it
  const open = (m: Match) => (e: React.MouseEvent) => {
    if (snap.matches.some(x => x.id === m.id)) return
    e.preventDefault()
    setDate(dayKey(new Date(m.startTime).getTime()))
    navigate(`/match/${m.id}`)
  }
  return (
    <div className="card table-card">
      <table>
        <thead><tr><th>Game</th><th>Champ</th><th>K/D/A</th><th>CS</th><th>Gold</th></tr></thead>
        <tbody>
          {rows.map(r => {
            const opp = teamOf(r.m.teamIds.find(x => x !== teamId) ?? '')
            const res = r.g.state === 'live' ? 'LIVE' : r.g.winnerTeamId === teamId ? 'W' : 'L'
            return (
              <tr key={`${r.m.id}-${r.g.number}`}>
                <td><Link to={`/match/${r.m.id}`} onClick={open(r.m)}><span className={`res ${res}`}>{res}</span> vs {opp?.code ?? '?'}</Link><div className="muted small">{shortDate(r.m.startTime)} · G{r.g.number} · {gameClock(r.g)}</div></td>
                <td><span className="pcell"><ChampIcon name={r.line.champion} size={24} />{r.line.champion}</span></td>
                <td>{r.line.kills}/{r.line.deaths}/{r.line.assists}</td>
                <td>{r.line.cs}</td>
                <td>{fmtGold(r.line.gold)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

const PAGE = 10

/** The player's games, newest first, across every series and date. GRID pages
 *  back through the team's series on demand (5 at a time, cached); other
 *  sources only have the loaded days. Shows 10, then 10 more per click. */
function usePlayerGames(playerId: string, teamId: string, loaded: Match[]) {
  const [found, setFound] = useState<{ key: string; matches: Map<string, Match>; teams: Map<string, Team>; players: Map<string, string>; cursor: string | null; started: boolean }>()
  const [shownFor, setShownFor] = useState({ key: '', n: PAGE })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const key = `${playerId}|${teamId}`
  const cur = found?.key === key ? found : undefined
  const shown = shownFor.key === key ? shownFor.n : PAGE
  const grid = SOURCE === 'grid'

  const fetchUntil = useCallback(async (want: number, from: typeof cur) => {
    setBusy(true); setErr(null)
    const st = from ?? { key, matches: new Map<string, Match>(), teams: new Map<string, Team>(), players: new Map<string, string>(), cursor: null, started: false }
    const next = { ...st, matches: new Map(st.matches), teams: new Map(st.teams), players: new Map(st.players) }
    try {
      for (let page = 0; page < 6; page++) {
        if (next.started && !next.cursor) break
        if (gamesOf([...next.matches.values()], playerId).length >= want) break
        const r = await teamHistory(teamId, '2100-01-01T00:00:00Z', next.cursor)!
        r.snap.matches.forEach(m => next.matches.set(m.id, m))
        r.snap.teams.forEach(t => next.teams.set(t.id, t))
        r.snap.players.forEach(pl => next.players.set(pl.id, pl.role))
        next.cursor = r.next; next.started = true
      }
    } catch (e) { setErr(String((e as Error).message ?? e)) }
    setFound(next); setBusy(false)
  }, [key, playerId, teamId])

  // first 10 as soon as the page opens
  useEffect(() => { if (grid && playerId && !cur && !busy) fetchUntil(PAGE, undefined) }, [grid, playerId, cur, busy, fetchUntil])

  const all = new Map((cur?.matches ?? new Map<string, Match>()))
  for (const m of loaded) all.set(m.id, m) // the day on screen has the freshest (live) data
  const rows = gamesOf([...all.values()], playerId)
  const canMore = rows.length > shown || (grid && !!cur && (!cur.started || !!cur.cursor))
  const more = () => {
    const want = shown + PAGE
    setShownFor({ key, n: want })
    if (grid && rows.length < want && cur?.cursor) fetchUntil(want, cur)
  }
  return { rows, shown, more, busy, err, canMore, teams: cur?.teams ?? new Map<string, Team>(), players: cur?.players ?? new Map<string, string>() }
}
