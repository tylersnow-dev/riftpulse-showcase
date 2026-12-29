import { demoSnapshot } from '../src/data/demo'
import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { PlayerPhoto, useLookup } from '../src/components/bits'
import { dayKey, fmtGold } from '../src/data/store'
import type { Game, Match, PlayerLine, Snapshot } from '../src/data/types'
import { events, eventName } from '../src/data/grid'
import { ROLES } from '../src/data/types'
import { useGameDays, useSnapshot } from '../src/data/store'
import { impact, useEvent } from './impact'
import { Favorite } from './Profile'
import Player from '../src/pages/Player'
import { Discussion } from './Discussion'
import { Data, useDate, useSnap } from './state'

type Performance = {
  match: Match
  game: Game
  teamId: string
  line: PlayerLine
  points: number
}

function performances(snap: Snapshot, date: string, league: string) {
  const rows = new Map<string, Performance[]>()
  for (const match of snap.matches) {
    if (date && dayKey(Date.parse(match.startTime)) !== date) continue
    if (league !== 'all' && !snap.leagues.some(l => l.id === match.leagueId && l.short === league)) continue
    for (const game of match.games) {
      if (game.state === 'upcoming') continue
      for (const side of [game.blue, game.red]) {
        for (const line of side.players) {
          const points = impact(line,side)
          const entries = rows.get(line.playerId) ?? []
          entries.push({ match, game, line, points, teamId: side.teamId })
          rows.set(line.playerId, entries)
        }
      }
    }
  }
  for (const entries of rows.values()) {
    entries.sort((a,b) => Date.parse(b.match.startTime) - Date.parse(a.match.startTime) || b.game.number - a.game.number)
  }
  return rows
}

function standings(snap:Snapshot,date='',league='all'){
  return [...performances(snap,date,league)].flatMap(([id, entries]) => {
    const finals = entries.filter(e => e.game.state === 'completed')
    if (!finals.length) return []
    const avg = finals.reduce((sum,e) => sum + e.points,0) / finals.length
    return [{id,avg,latest:finals[0],count:finals.length}]
  }).sort((a,b) => b.avg-a.avg || a.id.localeCompare(b.id))
}

export function Leaders(){
  const snap=useSnap(), {date,league}=useDate(), {player,team}=useLookup()
  const rows=useMemo(()=>standings(snap,date,league).slice(0,10),[snap,date,league])
  if(!rows.length)return null
  return <section className="leaders"><div className="line"><h3>Game day leaders</h3><Link to="/players">Tournament &rsaquo;</Link></div>
    <div>{rows.map(({id,avg,latest},i)=>{
      const p=player(id), t=team(latest.teamId)
      return <Link key={id} to={'/player/'+id+'?'+new URLSearchParams({match:latest.match.id,game:String(latest.game.number),date})}>
        <em>{i+1}</em><PlayerPhoto handle={p?.handle||id} photo={p?.photo} team={t.name} size={48} color={t.color}/>
        <b>{avg.toFixed(1)}</b><small>{p?.handle}</small>
      </Link>
    })}</div></section>
}

export function Fantasy() {
  const day=useSnap(), {league}=useDate()
  const {days,error}=useGameDays()
  const options=days ? events() : []
  const [choice,choose]=useState('')
  const preferred=eventName(day.matches.find(m=>league==='all'||m.leagueId==='lg-'+league)?.stage || '')
  const event=choice || (options.includes(preferred)?preferred:options[0]) || ''
  const result=useEvent(event)
  const demo=useMemo(()=>demoSnapshot(),[])
  const snap=day.source==='grid'?result.snap:demo
  const missing=day.source==='grid'?snap?.matches.filter(m=>!m.games.length).length:0
  return <section className="fantasy">
    <h1>Fantasy</h1>
    {options.length>0 && <select aria-label="Tournament" value={event} onChange={e=>choose(e.target.value)}>
      {options.map(x=><option key={x}>{x}</option>)}</select>}
    {snap ? <Data.Provider value={snap}>
      {!!missing && <p className="muted">{missing} series without game data. <button onClick={result.reload}>Retry</button></p>}
      <Board event={event}/></Data.Provider> :
      result.error || error || (days && !options.length) ? <p>Tournament unavailable. <button onClick={()=>location.reload()}>Retry</button></p> :
      <p className="muted">Loading tournament results...</p>}
  </section>
}

function Board({event}:{event:string}){
  const [role,filter]=useState('All')
  const [directory,showDirectory]=useState(false)
  const snap=useSnap(), {player,team}=useLookup()
  const all=useMemo(()=>standings(snap),[snap])
  const ranks=all.filter(r=>role==='All'||player(r.id)?.role===role)
  if(directory)ranks.sort((a,b)=>(player(a.id)?.handle||'').localeCompare(player(b.id)?.handle||''))
  let rank=0
  return <>
    <div className="segmented">
      <button className={!directory?'on':''} onClick={()=>showDirectory(false)}>Leaderboard</button>
      <button className={directory?'on':''} onClick={()=>showDirectory(true)}>Players</button>
    </div>
    <div className="tabs">{['All',...ROLES].map(r=><button key={r} aria-pressed={role===r} onClick={()=>filter(r)}>{r}</button>)}</div>
    <details><summary>{ranks.length} players &middot; How scoring works</summary>
      Average of finished games, scored from 0 to 100. Start at 50. Add kill participation (60), kill share (40) and fewer deaths (55) relative to your team average.
      Each share uses three extra team kills or deaths to soften small samples. Add 25 times the difference between damage share and gold share when available. No win bonus. Roles may be estimated.
    </details>
    <div key={event+role+directory} className="enter">
    {!ranks.length && <p className="muted">No finished games for this filter.</p>}
    {ranks.map(({id,avg,latest,count},i)=>{
      if(!i || ranks[i-1].avg.toFixed(1)!==avg.toFixed(1))rank=i+1
      const p=player(id), t=team(latest.teamId)
      const query=new URLSearchParams({event,match:latest.match.id,game:String(latest.game.number),date:dayKey(Date.parse(latest.match.startTime))})
      if(snap.source==='demo')query.set('saved','1')
      return <Link key={id} className="ranking" to={'/player/'+id+'?'+query}>
        <b>{directory?p?.role:rank}</b>
        <PlayerPhoto handle={p?.handle??id} team={t.name} photo={p?.photo} color={t.color} size={36}/>
        <div><b>{p?.handle??id}</b><small>{t.code} &middot; {p?.role} &middot; {count} {count===1?'game':'games'}</small></div>
        <strong>{avg.toFixed(1)}<small>AVG</small></strong>
      </Link>
    })}
    </div>
  </>
}

export function GamePlayer(){
  const [query]=useSearchParams()
  const event=query.get('event')||''
  const {days,error}=useGameDays()
  const result=useEvent(days?event:'')
  const saved=query.get('date')
  if(query.has('saved') && saved && /^\d{4}-\d\d-\d\d$/.test(saved))return <SavedPlayer date={saved}/>
  if(!event)return <PlayerView/>
  if(!result.snap)return <><Link className="back" to="/players">&larr; Back</Link><p>{result.error||error?'Tournament unavailable.':'Loading player...'}</p></>
  return <Data.Provider value={result.snap}><PlayerView/></Data.Provider>
}

function SavedPlayer({date}:{date:string}){
  const {snap}=useSnapshot(date)
  return snap?<Data.Provider value={snap}><PlayerView saved={date}/></Data.Provider>:<p>Loading player...</p>
}

function PlayerView({saved}:{saved?:string}){
  const {id=''} = useParams()
  const [query] = useSearchParams()
  const {date,league} = useDate()
  const snap = useSnap()
  const {player,team} = useLookup()
  const p = player(id)
  const [profile,showProfile] = useState(false)
  const [selected,select] = useState<string>()
  const entries = performances(snap,query.get('event')?'':saved||date,query.has('match')||saved?'all':league).get(id) ?? []
  const key = (e:Performance) => e.match.id+'/'+e.game.number
  const current = selected ? entries.find(e=>key(e)===selected) :
    query.has('match') ? entries.find(e=>e.match.id===query.get('match') && e.game.number===Number(query.get('game'))) :
    entries.find(e=>e.game.state==='live') ?? entries[0]
  if (!current || !p) return <Player/>
  const {game,match,line,points,teamId} = current
  const t = team(teamId)
  const opponent = (e:Performance) => team(e.match.teamIds.find(x=>x!==e.teamId)!).code
  return <>
    <div className="segmented">
      <button className={!profile?'on':''} onClick={()=>showProfile(false)}>In game</button>
      <button className={profile?'on':''} onClick={()=>showProfile(true)}>Full profile</button>
    </div>
    {profile ? <Player/> : <div className="page performance enter">
      <div className="line"><Link className="back" to="/players">← Back</Link><Favorite id={id} handle={p.handle} date={dayKey(Date.parse(match.startTime))}/></div>
      <div className="card enter" key={key(current)}>
        <div className="line">
          <PlayerPhoto handle={p.handle} team={t.name} color={t.color} photo={p.photo} size={60}/>
          <div><h1>{p.handle}</h1><small>{t.code} · {line.champion}</small></div>
          <strong>{points}<small>FANTASY</small></strong>
        </div>
        <div className="metrics">
          <b>{line.kills}/{line.deaths}/{line.assists}<small>K / D / A</small></b>
          <b>{line.cs || '–'}<small>CS</small></b>
          <b>{fmtGold(line.gold)}<small>Gold</small></b>
        </div>
        <select aria-label="Player game" value={key(current)} onChange={e=>select(e.target.value)}>
          {entries.map(e=><option key={key(e)} value={key(e)}>{e.match.startTime.slice(5,10)} vs {opponent(e)} · Game {e.game.number} · {e.game.state==='live'?'Live':e.teamId===e.game.winnerTeamId?'Win':'Loss'} · {e.points} pts</option>)}
        </select>
      </div>
      <h2>{p.handle} vs {opponent(current)} · Game {game.number}</h2>
      <Discussion key={key(current)}
        shareHash={'/player/'+id+'?'+new URLSearchParams({match:match.id,game:String(game.number),date:dayKey(Date.parse(match.startTime))})}
        play={JSON.stringify([snap.source,match.id,game.number,'player',id])}/>
    </div>}
  </>
}
