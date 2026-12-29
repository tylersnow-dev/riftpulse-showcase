import { Accounts, AccountButton } from './Community'
import { createContext, useContext, useEffect, useState } from 'react'
import { HashRouter, NavLink, Route, Routes } from 'react-router-dom'
import MatchLoading from './components/MatchLoading'
import DateBar from './components/DateBar'
import { useFilterPos, useWide } from './useWide'
import UsageMeter from './components/UsageMeter'
import Settings from './components/Settings'
import { latestDayBefore, todayKey, useSnapshot } from './data/store'
import type { Snapshot } from './data/types'
import FeedPage from './pages/Feed'
import MatchesPage from './pages/Matches'
import MatchPage from './pages/Match'
import PlayersPage from './pages/Players'
import PlayerPage from './pages/Player'

const SnapCtx = createContext<Snapshot | null>(null)
export const useSnap = () => useContext(SnapCtx)!

/** `league` is the league filter ('all' or a league's short name), shared by the date menu, Matches and Feed. */
interface DateCtxValue { date: string; setDate: (d: string) => void; isToday: boolean; loading: boolean; league: string; setLeague: (l: string) => void }
const DateCtx = createContext<DateCtxValue>(null!)
export const useDate = () => useContext(DateCtx)

// Opening day: today if it has games, otherwise the most recent day that did
// (so the off-season doesn't open on an empty page). A date picked earlier in
// this tab wins.
function linkedDay(){
  return location.hash.match(/^#\/match\/[^/]+\/play\/(\d{4}-\d{2}-\d{2})\//)?.[1]
}
export default function App() {
  const [start, setStart] = useState<string | null>(() => linkedDay() || sessionStorage.getItem('date'))
  useEffect(() => {
    if (start) return
    let alive = true
    const today = todayKey()
    latestDayBefore(today).then(d => d ?? today, () => today).then(d => { if (alive) setStart(d) })
    return () => { alive = false }
  }, [start])
  if (!start) return <main><div className="loading">Finding the latest games…</div></main>
  return <AppFor start={start} />
}

function AppFor({ start }: { start: string }) {
  const [date, setDate] = useState(start)
  useEffect(()=>{
    function sync(){const d=linkedDay();if(d)setDate(d)}
    window.addEventListener('hashchange',sync)
    return ()=>window.removeEventListener('hashchange',sync)
  },[])
  useEffect(() => { sessionStorage.setItem('date', date) }, [date])
  const [league, setLeague] = useState(() => sessionStorage.getItem('league') ?? 'all')
  useEffect(() => { sessionStorage.setItem('league', league) }, [league])
  const { snap, loading } = useSnapshot(date)
  const [pos, setPos] = useFilterPos()
  const side = useWide() && pos !== 'top'
  const dateCtx = { date, setDate, isToday: date === todayKey(), loading, league, setLeague }
  return (
    <DateCtx.Provider value={dateCtx}>
    <HashRouter><Accounts>
      <header className="topbar">
        <div className="brand">
          <svg viewBox="0 0 64 64" width="26" height="26" aria-hidden><path d="M8 36h12l6-16 10 28 6-14h14" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          RiftPulse
        </div>
        <AccountButton />
        <Settings pos={pos} setPos={setPos} />
        {snap?.delayNote && <div className="source-note">{snap.delayNote}</div>}
        {!side && <DateBar />}
      </header>
      {side && <DateBar side={pos} />}
      <main className={side ? `with-side ${pos}` : ''}>
        {!snap ? <MatchLoading key={date} /> : (<>
          <SnapCtx.Provider value={snap}>
            <Routes>
              {/* Matches is the home page; /matches stays for old links */}
              <Route path="/" element={<MatchesPage />} />
              <Route path="/matches" element={<MatchesPage />} />
              <Route path="/feed" element={<FeedPage />} />
              <Route path="/match/:id/play/:day/:number/:pid" element={<MatchPage />} />
              <Route path="/match/:id" element={<MatchPage />} />
              <Route path="/players" element={<PlayersPage />} />
              <Route path="/player/:id" element={<PlayerPage />} />
            </Routes>
          </SnapCtx.Provider>
        </>)}
      </main>
      <UsageMeter />
      <nav className="tabbar">
        <NavLink to="/" end>Matches</NavLink>
        <NavLink to="/feed">Feed</NavLink>
        <NavLink to="/players">Players</NavLink>
      </nav>
    </Accounts></HashRouter>
    </DateCtx.Provider>
  )
}
