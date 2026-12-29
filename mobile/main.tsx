import { Accounts } from './Discussion'
import { enableEvents, gridUsage } from '../src/data/grid'
import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {HashRouter,NavLink,Routes,Route,Link,useLocation,useNavigate} from 'react-router-dom'
import {Data,Day,useDate,useSnap} from './state'
import {type GameDay,restoreDays,preloadDay,todayKey,dayStart,dayKey,useGameDays,useSnapshot,latestDayBefore} from '../src/data/store'
import {TeamBadge,useLookup,useLocal,gameClock} from '../src/components/bits'
import type {Match} from '../src/data/types'
import MatchLoading from '../src/components/MatchLoading'
import EmptyDay from '../src/components/EmptyDay'
import MatchPage from '../src/pages/Match'
import Feed from '../src/pages/Feed'
import GameScreen from './GameScreen'
import {Profile} from './Profile'
import {Fantasy, GamePlayer, Leaders} from './Fantasy'
import SwipeSheet from './SwipeSheet'
import '../src/index.css'
import './phone.css'

enableEvents()
restoreDays()
const sample=true
const storageKey=sample?'phone-sample-day':'phone-day'
function readDay(){try{return sessionStorage.getItem(storageKey)}catch{return null}}
function Boot(){
 const [slow,show]=useState(false)
 useEffect(()=>{const timer=setTimeout(()=>show(true),6000);return ()=>clearTimeout(timer)},[])
 return <div className="waiting">{sample?'Opening sample matches...':'Loading matches...'}
 {slow&&<p><a href="./">Retry</a></p>}</div>
}
const paths={
 account:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21v-2a8 6 0 0 1 16 0v2',
 matches:'M4 3h16v18H4z M4 9h16 M8 1v4 M16 1v4 M8 13h2m4 0h2m-8 4h2',
 feed:'M2 12h5l3-9 4 18 3-9h5',
 players:'M7 3h10v6a5 5 0 0 1-10 0z M7 5H3v2q0 5 5 5 M17 5h4v2q0 5-5 5 M12 14v6 M7 21h10',
 saved:'M5 3h14v18l-7-5-7 5z',
 refresh:'M20 5v6h-6 M20 11a8 8 0 1 0-1 6',
 left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',
 eye:'M2 12Q12 -3 22 12Q12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'
}
function Icon({k}:{k:keyof typeof paths}){
 return <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[k]}/></svg>
}
const fmt=(key:string,opts:Intl.DateTimeFormatOptions)=>new Date(dayStart(key)).toLocaleDateString('en-US',opts)
type Save={id:string,date:string,title:string,stage:string}

function canPreload() {
  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string }
  }).connection
  if (document.hidden || !navigator.onLine || connection?.saveData) return false
  if (connection?.effectiveType?.includes('2g')) return false
  const usage = gridUsage()
  return usage.central < 11 && usage.state < 80
}

const weekdayLabel = new Intl.DateTimeFormat('en-US',{weekday:'short'})
const monthLabel = new Intl.DateTimeFormat('en-US',{month:'short'})
const fullLabel = new Intl.DateTimeFormat('en-US',{dateStyle:'full'})
function readCalendar():GameDay[] | null {
 try {
   const cached=JSON.parse(localStorage.getItem('phone-calendar-v1') || 'null')
   if (!sample && cached?.today===todayKey() && Array.isArray(cached.days)) return cached.days
 } catch { /* A fresh calendar will arrive from GRID. */ }
 return null
}

function Dates(){
 const {date,setDate,league,setLeague,loading}=useDate()
 const {days:fetched}=useGameDays()
 const [cached]=useState(readCalendar)
 const days=fetched?.length ? fetched : cached
 useEffect(()=>{
   if(sample || !fetched?.length)return
   try{localStorage.setItem('phone-calendar-v1',JSON.stringify({today:todayKey(),days:fetched}))}catch{/* optional */}
 },[fetched])
 const strip=useRef<HTMLDivElement>(null)
 const options=[...new Set((days??[]).flatMap(d=>Object.keys(d.leagues)))].sort()
 const dates=(days??[]).filter(d=>league==='all'||d.leagues[league]).map(d=>d.key)
 if(!dates.includes(date))dates.push(date)
 dates.sort()
 const index = dates.indexOf(date)
 const earlier = dates[index - 1]
 const later = dates[index + 1]
 useEffect(() => {
   if (loading || sample) return
   const warm = (day?: string) => {
     if (day && day < todayKey() && canPreload()) void preloadDay(day)
   }
   const first = setTimeout(() => warm(earlier), 350)
   const second = setTimeout(() => warm(later), 1450)
   return () => {
     clearTimeout(first)
     clearTimeout(second)
   }
 }, [loading, earlier, later, date])
 useEffect(()=>{
   const el=strip.current?.querySelector<HTMLElement>('[aria-pressed=true]')
   if(el&&strip.current)strip.current.scrollLeft=el.offsetLeft-strip.current.clientWidth/2+el.clientWidth/2
 },[date,days,league])
 return <>
  <div className="line title"><h1>{fmt(date,{month:'long',year:'numeric'})}</h1>
  <select aria-label="League" value={league} onChange={e=>{
    const v=e.target.value;setLeague(v)
    if(v!=='all'&&!days?.find(d=>d.key===date)?.leagues[v]){
      const latest=days?.filter(d=>d.leagues[v]&&d.key<=todayKey()).map(d=>d.key).sort().pop()
      if(latest)setDate(latest)
    }
  }}><option value="all">All leagues</option>{options.map(l=><option key={l}>{l}</option>)}</select></div>
  <div ref={strip} className="dates" aria-label="Game days">{dates.map(d=>
    <button key={d} aria-label={fullLabel.format(dayStart(d))} aria-pressed={d===date}
      onPointerUp={() => { if (d !== date && canPreload()) void preloadDay(d) }}
      onClick={()=>setDate(d)}>
      <span>{monthLabel.format(dayStart(d))} {Number(d.slice(-2))}</span><strong>{weekdayLabel.format(dayStart(d))}</strong>
    </button>)}</div>
 </>
}
function Schedule({saved,toggle,hide,flip}:{saved:Save[],toggle:(v:Save)=>void,hide:boolean,flip:()=>void}){
 const {date,league}=useDate(),snap=useSnap()
 const {team,league:lookup}=useLookup()
 const list=snap.matches.filter(m=>dayKey(Date.parse(m.startTime))===date&&(league==='all'||lookup(m.leagueId)?.short===league)).sort((a,b)=>a.startTime.localeCompare(b.startTime))
 function card(m:Match){
  const teams=m.teamIds.map(team),on=saved.some(v=>v.id===m.id)
  const tournament=lookup(m.leagueId)?.short
  const phase=m.stage.match(/\(([^()]+)\)$/)?.[1]
  const stage=phase?[...new Set(phase.split(': '))].join(' \u00b7 '):m.stage
  const meta=[tournament,stage===tournament?null:stage,'Bo'+m.bestOf].filter(Boolean).join(' · ')
  const live=m.games.find(g=>g.state==='live')
  return <article className="fixture" key={m.id}>
   <Link to={'/match/'+m.id}>
    <div>{teams.map((t,i)=><div className="squad" key={t.id}>
      <TeamBadge team={t} size={24}/><b>{t.name}</b>
      <strong className={!hide&&m.score[i]>m.score[1-i]?'ahead':''}>{m.state==='upcoming'?'–':hide?'•':m.score[i]}</strong>
    </div>)}</div>
    <div className="status"><b>{live?'Live · Game '+live.number+' · '+gameClock(live):m.state==='completed'?'Final':new Date(m.startTime).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}</b><small>{meta}</small></div>
   </Link>
    <button aria-label={on?'Remove saved match':'Save match'} aria-pressed={on} onClick={()=>toggle({date,id:m.id,stage:meta,title:teams.map(t=>t.code).join(' vs ')})}><Icon k="saved"/></button>

  </article>
 }
 return <><div className="line label"><h2>{list.length} {list.length===1?'match':'matches'}</h2>
  <button aria-pressed={hide} onClick={flip}><Icon k="eye"/>{hide?'Show scores':'Hide scores'}</button></div>
 <div className="fixtures">{list.length?list.map(card):<EmptyDay what="matches"/>}</div>{!hide&&<Leaders/>}</>
}
function Shell({initial}:{initial:string}){
 const [date,setDate]=useState(initial),[league,setLeague]=useState('all')
 const {snap,loading}=useSnapshot(date)
 const [saved,save]=useLocal<Save[]>('phone-saves',[])
 const [hide,flip]=useLocal('phone-hide',false)
 const location = useLocation()
 const {pathname,search} = location
 const profile = pathname.startsWith('/player/')
 const playRoute = '/match/:id/play/:day/:number/:pid'
 const playPath = /^\/match\/([^/]+)\/play\/(\d{4}-\d\d-\d\d)\/(\d+)\/([^/]+)$/
 const play = playPath.exec(pathname)
 const match = /^\/match\/[^/]+$/.test(pathname)
 const overlay = profile || !!play || match
 const previous = useRef(location)
 const lastMatch = useRef<typeof location | null>(null)
 const lastPlay = useRef<typeof location | null>(null)
 const playLocation = play ? location : profile ? lastPlay.current : null
 const matchLocation = match ? location : (play || profile) ? lastMatch.current : null
 const playParams = playLocation && playPath.exec(playLocation.pathname)
 const background = overlay ? previous.current : location
 const screen = background.pathname
 const navigate=useNavigate()

 const list=screen==='/'||screen==='/matches'||screen==='/feed'
 const touch=useRef<number[]|null>(null)
 const [pull,setPull]=useState(0)
 useEffect(()=>{try{sessionStorage.setItem(storageKey,date)}catch{/* private storage unavailable */}},[date])
 useLayoutEffect(()=>{
   if (profile) return
   if (play) {
     lastPlay.current = location
     setDate(play[2])
     return
   }
   lastPlay.current = null
   if (match) {
     lastMatch.current = location
     return
   }
   lastMatch.current = null
   const returning = previous.current.key === location.key
   previous.current = location
   if (returning) return
   if(!search.includes('focus='))window.scrollTo(0,0)
 },[location,profile,play?.[2],match,search])
 function end(e:React.TouchEvent){
   const start=touch.current;touch.current=null;setPull(0)
   if(!start)return
   const dx=e.changedTouches[0].clientX-start[0],dy=e.changedTouches[0].clientY-start[1]
   if(start[2]<=0&&dy>110&&dy>Math.abs(dx)*2){window.location.reload();return}
 }
 function nextGame() {
   const m = snap?.matches.find(entry => entry.id === pathname.split('/')[2])
   if (!m) return
   const current = Number(new URLSearchParams(search).get('game')) || m.games.at(-1)?.number
   const next = m.games[m.games.findIndex(game => game.number === current) + 1]
   if (next) navigate(pathname + '?game=' + next.number, { replace: true })
 }

 return <Day.Provider value={{date,setDate,league,setLeague,isToday:date===todayKey(),loading}}>
 <div className="phone" onTouchStart={e=>{
  const t=e.touches[0]
  touch.current=overlay||e.touches.length!==1||t.clientX<26||(e.target as HTMLElement).closest('textarea,input,select,.dates,.table-card,.segmented,.hscroll')?null:[t.clientX,t.clientY,window.scrollY]
 }} onTouchMove={e=>{if(touch.current&&touch.current[2]<=0)setPull(Math.max(0,e.touches[0].clientY-touch.current[1]))}} onTouchEnd={end} onTouchCancel={()=>{touch.current=null;setPull(0)}}>
 <header className="mast line"><Link to="/"><Icon k="feed"/>RiftPulse</Link>
 <div className="line"><Link className="account-link" aria-label="Account" to="/account"><Icon k="account"/></Link>
 <button aria-label="Refresh matches" onClick={()=>window.location.reload()}><Icon k="refresh"/></button></div></header>
 {pull>32&&<div className="pull">{pull>110?'Release to refresh':'Pull to refresh'}</div>}
 {sample&&<div className="notice">Sample matches</div>}
 {list&&<Dates/>}
 {list&&snap?.delayNote&&<div className="notice">{snap.source==='grid' && snap.matches.length ? 'GRID Open Access \u00b7 Live scores delayed 5 min' : snap.delayNote}</div>}
 {!snap?<MatchLoading key={date} mobile/>:<Data.Provider value={snap}>
 <div className="enter" key={screen+date}><Routes location={background}>
  <Route path="/account" element={<Profile/>}/><Route path="/fan/:user" element={<Profile/>}/>
  {['/','/matches'].map(path=><Route key={path} path={path} element={<Schedule hide={hide} flip={()=>flip(!hide)} saved={saved} toggle={v=>save(saved.some(x=>x.id===v.id)?saved.filter(x=>x.id!==v.id):[v,...saved])}/>}/>)}
  <Route path="/feed" element={<Feed/>}/><Route path="/players" element={<Fantasy/>}/>
  <Route path="/match/:id" element={null}/><Route path={playRoute} element={null}/>
  <Route path="/player/:id" element={null}/>
  <Route path="/saved" element={<section className="library"><h1>Saved matches</h1>
   {!saved.length&&<div className="empty"><Icon k="saved"/><h3>No saved matches yet</h3><p>Tap the bookmark on a match to keep it on this device.</p><Link className="cta" to="/">Browse matches</Link></div>}
   {saved.map(v=><div className="card line" key={v.id}><Link onClick={()=>setDate(v.date)} to={'/match/'+v.id}><small>{fmt(v.date,{dateStyle:'medium'})}</small><h3>{v.title}</h3><small>{v.stage}</small></Link><button aria-label="Remove saved match" aria-pressed="true" onClick={()=>save(saved.filter(x=>x.id!==v.id))}><Icon k="saved"/></button></div>)}
  </section>}/>
 </Routes></div>
 {matchLocation && <Routes location={matchLocation}>
  <Route path="/match/:id" element={
    <SwipeSheet key={matchLocation.pathname} kind="match" label="Match details" inactive={profile || !!play}
      backTo="/" returnThroughHistory={!/^\/match\//.test(background.pathname) && background.key !== matchLocation.key}
      onSwipeLeft={nextGame}>
      <GameScreen />
    </SwipeSheet>
  } />
 </Routes>}
 {playLocation && playParams && <Routes location={playLocation}>
  <Route path={playRoute} element={
    <SwipeSheet key={playLocation.key} kind="play" label="Play details" inactive={profile}
      backTo={`/match/${playParams[1]}?game=${playParams[3]}&focus=${playParams[4]}`}
      returnThroughHistory={matchLocation?.pathname === `/match/${playParams[1]}`}>
      <MatchPage inSheet />
    </SwipeSheet>
  } />
 </Routes>}
 {profile && <Routes><Route path="/player/:id" element={
   <SwipeSheet key={location.key} kind="player" label="Player profile" backTo="/players"
     returnThroughHistory={location.key !== 'default'}>
     <GamePlayer />
   </SwipeSheet>
 } /></Routes>}
 </Data.Provider>}
 <nav className="dock">{(['matches','feed','players','saved'] as const).map(k=><NavLink key={k} className={({isActive})=>isActive||(k==='matches'&&pathname.startsWith('/match'))||(k==='players'&&pathname.startsWith('/player/'))?'chosen':''} to={k==='matches'?'/':'/'+k}><Icon k={k}/>{k==='players'?'Fantasy':k}</NavLink>)}</nav>
 </div></Day.Provider>
}
function Start(){
 useEffect(()=>{document.getElementById('startup')!.hidden=true},[])
 const [start,set]=useState(()=>location.hash.match(/\/play\/(\d{4}-\d\d-\d\d)\//)?.[1]||new URLSearchParams(location.hash.split('?')[1]).get('date')?.match(/^\d{4}-\d\d-\d\d$/)?.[0]||readDay())
 useEffect(()=>{if(!start)latestDayBefore(todayKey()).then(d=>set(d||todayKey()),()=>set(todayKey()))},[start])
 return start?<Shell initial={start}/>:<div className="boot"><Icon k="feed"/>RiftPulse<Boot/></div>
}
createRoot(document.getElementById('root')!).render(<HashRouter><Accounts><Start/></Accounts></HashRouter>)
