import BackLink from '../components/BackLink'
import { useEffect } from 'react'
import { Discussion } from '../Community'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useDate, useSnap } from '../App'
import { ChampIcon, gameClock, GoldChart, LiveDot, PLAY_ICON, PlayerPhoto, TeamBadge, timeLabel, useLookup } from '../components/bits'
import { fmtGold, kda } from '../data/store'
import type { Game, Play, TeamLine } from '../data/types'


export default function MatchPage({ inSheet = false }: { inSheet?: boolean }) {
  const { id, number, pid } = useParams()
  const snap = useSnap()
  const { team, league } = useLookup()
  const { loading, date } = useDate()
  const match = snap.matches.find(m => m.id === id)
  const [query, change] = useSearchParams()
  const pickedGame = Number(number || query.get('game')) || null
  useEffect(()=>{
    if(pid) { if (!inSheet) window.scrollTo(0,0) }
    else if(query.has('focus')) document.getElementById('event-'+query.get('focus'))?.scrollIntoView({block:'center'})
  },[pid,query,!!match,inSheet])
  if (!match && loading) return <div className="loading">Loading match…</div>
  if (!match) return <div className="page"><p>Match not found. <Link to="/">Back to matches</Link></p></div>
  const [a, b] = match.teamIds.map(team)
  const current = pickedGame ?? match.games[match.games.length - 1]?.number
  const game = match.games.find(g => g.number === current)
  // finished games read top to bottom like a story; live games show the newest first
  const finished = match.games.find(g => g.number === current)?.state === 'completed'
  const plays = snap.plays.filter(p => p.matchId === match.id && p.gameNumber === current).sort((x, y) => finished ? x.minute - y.minute : y.minute - x.minute)

  const context = inSheet ? '?' + new URLSearchParams({match:match.id,game:String(current),date}) : ''
  if(pid){
    const play=plays.find(p=>p.id===pid)
    const back='/match/'+id+'?'+new URLSearchParams({game:String(current),focus:pid})
    return <div className="page">
      <Link className="return" to={back}>&larr; {a.code} vs {b.code} &middot; Game {current}</Link>
      {game && play ? <PlayDetail key={pid} game={game} play={play} context={context}/> :
        <p>{loading?'Loading play...':'This play is unavailable in the current match data.'}</p>}
    </div>
  }
  return (
    <div className="page">
      <BackLink to="/" label="Matches" />
      <div className="card scoreboard">
        <div className="match-meta">
          <span>{league(match.leagueId)?.name} · {match.stage} · Bo{match.bestOf}</span>
          {match.state === 'live' ? <LiveDot /> : <span>{match.state === 'upcoming' ? timeLabel(match.startTime) : 'Final'}</span>}
        </div>
        <div className="big-score">
          <div className="side"><TeamBadge team={a} size={52} /><span>{a.name}</span></div>
          <div className="nums">{match.state === 'upcoming' ? 'vs' : `${match.score[0]} – ${match.score[1]}`}</div>
          <div className="side"><TeamBadge team={b} size={52} /><span>{b.name}</span></div>
        </div>
      </div>

      {match.games.length > 0 && (
        <div className="segmented">
          {match.games.map(g => (
            <button key={g.number} className={g.number === current ? 'on' : ''} onClick={() => change({game:String(g.number)}, {replace:true})}>
              Game {g.number}{g.state === 'live' ? ' •' : ''}
            </button>
          ))}
        </div>
      )}
      {match.state === 'live' && match.games.every(g => g.state !== 'live') && (
        <p className="muted">Between games. Next game starts shortly.</p>
      )}

      {game && <GameView game={game} context={context} />}

      {game && (
        <section>
          <h2>Play-by-play</h2>
          {plays.length === 0 && <p className="muted">No plays recorded for this game.</p>}
          <ol className="timeline">
            {plays.map(p => <PlayItem key={p.id} play={p} game={game} />)}
          </ol>
        </section>
      )}
    </div>
  )
}

export function GameView({ game, context, summary }: { game: Game; context:string; summary?:boolean }) {
  const { team } = useLookup()
  const blue = team(game.blue.teamId), red = team(game.red.teamId)
  const stat = (label: string, x: number | string, y: number | string) => (
    <div className="stat-row"><b>{x}</b><span>{label}</span><b>{y}</b></div>
  )
  return (
    <>
      <div className="card">
        <div className="game-head">
          <span style={{ color: blue.color }}>{blue.code} (blue)</span>
          <span>{game.state === 'live' ? <><LiveDot /> {gameClock(game)}</> : `${gameClock(game)} · ${team(game.winnerTeamId!).code} win`}</span>
          <span style={{ color: red.color }}>{red.code} (red)</span>
        </div>
        {stat('Kills', game.blue.kills, game.red.kills)}
        {stat('Gold', fmtGold(game.blue.gold), fmtGold(game.red.gold))}
        {stat('Towers', game.blue.towers, game.red.towers)}
        {stat('Dragons', game.blue.dragons, game.red.dragons)}
        {stat('Barons', game.blue.barons, game.red.barons)}
        <GoldChart diff={game.goldDiff} blue={blue} red={red} />
      </div>
      {!summary && <PlayerTable context={context} line={game.blue} minute={game.minute} />}
      {!summary && <PlayerTable context={context} line={game.red} minute={game.minute} />}
    </>
  )
}

function PlayerTable({ line, minute, context }: { context:string; line: TeamLine; minute: number }) {
  const { team, player } = useLookup()
  const t = team(line.teamId)
  const mins = Math.max(1, minute)
  const order = line.players.map(pl => ({ pl, role: player(pl.playerId)?.role ?? '' }))
  return (
    <div className="card table-card">
      <h3 style={{ color: t.color }}>{t.name}</h3>
      <table>
        <thead><tr><th>Player</th><th>K/D/A</th><th>CS</th><th>Gold</th><th>DPM</th></tr></thead>
        <tbody>
          {order.map(({ pl, role }) => {
            const p = player(pl.playerId)
            return (
              <tr key={pl.playerId}>
                <td>
                  <div className="pcell">
                    <span className="pics">
                      <PlayerPhoto handle={p?.handle ?? '?'} photo={p?.photo} team={t.name} color={t.color} size={46} />
                      <ChampIcon name={pl.champion} size={22} />
                    </span>
                    <div>
                      <Link to={`/player/${pl.playerId}${context}`}><b>{p?.handle}</b></Link>
                      <div className="muted small">{role ? `${role} · ` : ''}{pl.champion}</div>
                    </div>
                  </div>
                </td>
                <td>{pl.kills}/{pl.deaths}/{pl.assists}<div className="muted small">{kda(pl.kills, pl.deaths, pl.assists)}</div></td>
                <td>{pl.cs || '–'}{pl.cs > 0 && <div className="muted small">{(pl.cs / mins).toFixed(1)}/m</div>}</td>
                <td>{fmtGold(pl.gold)}</td>
                <td>{pl.damage ? Math.round(pl.damage / mins) : '–'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export function PlayItem({play,game,activity}:{play:Play,game:Game,activity?:import('react').ReactNode}){
  const {team}=useLookup()
  const {date}=useDate()
  return <li id={'event-'+play.id} className="play" style={{borderColor:team(play.teamId).color}}>
    <Link to={`/match/${play.matchId}/play/${date}/${game.number}/${encodeURIComponent(play.id)}`}>
      <span className="min">{play.approx?'':play.minute+'\u2032'}</span>
      <span>{PLAY_ICON[play.kind]} <b>{play.title}</b> <span className="muted">{play.detail}</span>{activity}</span>
      <span className="chev">&rsaquo;</span>
    </Link>
  </li>
}

function PlayDetail({ play, game, context }: { context:string; play: Play; game: Game }) {
  const { team, player } = useLookup()
  const snap = useSnap()
  const t = team(play.teamId)
  const side = [game.blue, game.red].find(s => s.teamId === play.teamId)
  const pl = play.playerId ? player(play.playerId) : undefined
  const line = play.playerId ? side?.players.find(x => x.playerId === play.playerId) : undefined
  const isKill = play.kind === 'first_blood' || play.kind === 'multikill' || play.kind === 'kill'
  return (
    <>
      <section className="card moment" style={{borderTopColor:t.color}}>
        <h2>{t.code} &middot; Game {game.number}{!play.approx && ` \u00b7 ${play.minute}\u2032`}</h2>
        <h1>{PLAY_ICON[play.kind]} {play.title}</h1>
        <p>{play.detail}</p>
        <div className="play-detail">
          {pl ? <PlayerPhoto handle={pl.handle} team={t.name} photo={pl.photo} color={t.color} size={72} /> : <TeamBadge team={t} size={56} />}
          <div className="who">
            {pl ? (
              <>
                <b><Link to={`/player/${pl.id}${context}`}>{pl.handle}</Link></b>
                <span className="muted small">{t.name} · {pl.role}</span>
                {line && <span className="small" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><ChampIcon name={line.champion} size={22} /> {line.champion}</span>}
                {line && (
                  <div className="stats">
                    <span><b>{line.kills}/{line.deaths}/{line.assists}</b> K/D/A</span>
                    <span><b>{line.cs}</b> CS</span>
                    <span><b>{fmtGold(line.gold)}</b> gold</span>
                    {line.damage > 0 && <span><b>{Math.round(line.damage / Math.max(1, game.minute))}</b> DPM</span>}
                  </div>
                )}
              </>
            ) : (
              <>
                <b>{t.name}</b>
                {side && (
                  <div className="stats">
                    <span><b>{side.kills}</b> kills</span>
                    <span><b>{fmtGold(side.gold)}</b> gold</span>
                    <span><b>{side.towers}</b> towers</span>
                    <span><b>{side.dragons}</b> dragons</span>
                    <span><b>{side.barons}</b> barons</span>
                  </div>
                )}
              </>
            )}
            {isKill && snap.source === 'grid' && <div className="note">Who was killed isn't in GRID's free data, so the victim can't be shown.</div>}
            {play.approx && <div className="note">Exact time not available for this play.</div>}
          </div>
        </div>
      </section>
      <Discussion play={JSON.stringify([snap.source,play.matchId,game.number,play.id])}/>
    </>
  )
}
