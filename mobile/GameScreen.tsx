import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ChampIcon, TeamBadge, gameClock, useLookup } from '../src/components/bits'
import { GameView } from '../src/pages/Match'
import { fmtGold } from '../src/data/store'
import { useDate, useSnap } from './state'
import { Discussion } from './Discussion'
import { Timeline } from './Activity'
import { impact } from './impact'

export default function GameScreen(){
  const {id}=useParams()
  const [query,change]=useSearchParams()
  const snap=useSnap(), {date}=useDate(), {team,player,league}=useLookup()
  const match=snap.matches.find(m=>m.id===id)
  const [tab,pick]=useState(query.has('discussion')?'comments':query.has('focus')?'plays':'team')
  const focus=query.get('focus')
  useEffect(()=>{
    if(focus && tab==='plays')document.getElementById('event-'+focus)?.scrollIntoView({block:'center'})
  },[focus,tab])
  if(!match)return <Link className="back" to="/">← Matches</Link>
  const [a,b]=match.teamIds.map(team)
  const game=match.games.find(g=>g.number===Number(query.get('game')))||match.games.at(-1)
  const side=game && (game.blue.teamId===(tab==='other'?b:a).id?game.blue:game.red)
  const plays=snap.plays.filter(p=>p.matchId===id&&p.gameNumber===game?.number)
    .sort((x,y)=>game?.state==='live'?y.minute-x.minute:x.minute-y.minute)
  return <div className="game-screen">
    <div className="line"><Link className="back" to="/">← Matches</Link>
      <small>{league(match.leagueId)?.short} · Bo{match.bestOf} · {match.state==='completed'?'Final':match.state}</small></div>
    <div className="versus">
      <TeamBadge team={a} size={31}/><b>{a.code}</b>
      <strong>{match.state==='upcoming'?'vs':match.score.join(' – ')}</strong>
      <b>{b.code}</b><TeamBadge team={b} size={31}/>
    </div>
    {game && side ? <>
      <div className="segmented">{match.games.map(g=><button key={g.number} className={game.number===g.number?'on':''}
        onClick={()=>change({game:String(g.number)},{replace:true})}>Game {g.number}</button>)}</div>
      <div className="tabs">{[['team',a.code],['other',b.code],['stats','Stats'],['plays','Play-by-play'],['comments','Comments']].map(([key,label])=>
        <button key={key} aria-pressed={tab===key} onClick={()=>pick(key)}>{label}</button>)}</div>
      <div className="enter" key={game.number+tab}>
        <div className="game-note">{gameClock(game)} · {game.winnerTeamId?team(game.winnerTeamId).code+' win':game.state}</div>
        {tab==='stats'?<GameView summary context="" game={game}/>:
          tab==='comments'?<Discussion shareHash={'/match/'+match.id+'?game='+game.number+'&date='+date+'&discussion=1'}
            play={JSON.stringify([snap.source,match.id,game.number,'game'])}/>:
          tab==='plays'?<Timeline plays={plays} game={game} source={snap.source}/>:
          <>
            <h3>{team(side.teamId).name}</h3>
            <div className="roster"><span>Player</span><span>K/D/A</span><span>CS</span><span>Gold</span><span>PTS</span></div>
            {side.players.map(pl=>{
              const p=player(pl.playerId)
              const link='/player/'+pl.playerId+'?'+new URLSearchParams({match:match.id,game:String(game.number),date})
              return <Link className="roster" key={pl.playerId} to={link}>
                <div><ChampIcon name={pl.champion} size={29}/><div><b>{p?.handle}</b><small>{p?.role} · {pl.champion}</small></div></div>
                <b>{pl.kills}/{pl.deaths}/{pl.assists}</b><span>{pl.cs||'–'}</span><span>{fmtGold(pl.gold)}</span>
                <strong>{impact(pl,side).toFixed(1)}</strong>
              </Link>
            })}
            <div className="line game-note"><span>{side.kills} kills · {fmtGold(side.gold)} gold</span><button className="action" onClick={()=>pick('plays')}>All plays ›</button></div>
          </>}
      </div>
    </>:<p>Game details will appear when play begins.</p>}
  </div>
}
