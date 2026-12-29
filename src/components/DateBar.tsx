import { warmDayOnHover } from '../data/store'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useDate } from '../App'
import { dayStart, todayKey, useGameDays } from '../data/store'

const MAJOR = ['Worlds', 'MSI', 'First Stand', 'LCK', 'LPL', 'LEC', 'LTA', 'LCS', 'LCP', 'CBLOL']
const fmt = (key: string, opts: Intl.DateTimeFormatOptions) => new Date(dayStart(key)).toLocaleDateString([], opts)

/** League filter, then the game days. Phones get a swipeable row of day chips
 *  (oldest to newest, like a scores strip); desktops get a sidebar list grouped
 *  by month (newest first). Only days with games for the chosen league appear. */
export default function DateBar({ side }: { side?: 'left' | 'right' }) {
  const { date, setDate: setDay, league, setLeague: setLg } = useDate()
  // picking a day or league from a match or player page goes back to that day's matches
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const toList = () => { if (/^\/(match|player)\//.test(pathname)) navigate('/') }
  const setDate = (d: string) => { setDay(d); toList() }
  const setLeague = (l: string) => { setLg(l); toList() }
  const { days } = useGameDays() // newest first
  const today = todayKey()
  const all = days ?? []
  const list = (league === 'all' ? all : all.filter(d => d.leagues[league])).slice().reverse()
  // the big events and regions first, then the rest by number of matches
  const totals = new Map<string, number>()
  for (const d of all) for (const [l, n] of Object.entries(d.leagues)) totals.set(l, (totals.get(l) ?? 0) + n)
  const rank = (l: string) => { const i = MAJOR.indexOf(l); return i < 0 ? MAJOR.length : i }
  const leagues = [...totals.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || b[1] - a[1]).map(([l]) => l)
  const pickLeague = (l: string) => {
    setLeague(l)
    // jump to that league's latest game day if the current day has none of its games
    const pick = l === 'all' ? undefined : all.find(d => d.key <= today && d.leagues[l]) ?? all.find(d => d.leagues[l])
    if (pick && !all.find(d => d.key === date)?.leagues[l]) setDate(pick.key)
  }

  const leagueRef = useScrollRow<HTMLDivElement>()
  const dayRef = useScrollRow<HTMLDivElement>()
  const sideRef = useRef<HTMLDivElement>(null)
  const [moreLeagues, setMoreLeagues] = useState(false)
  // the sidebar starts right under the header, whatever its height
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>('.topbar')
    if (!side || !bar) return
    const set = () => document.documentElement.style.setProperty('--topbar-h', `${bar.offsetHeight}px`)
    set()
    const ro = new ResizeObserver(set)
    ro.observe(bar)
    return () => ro.disconnect()
  }, [side])
  // keep the chosen day in view
  useEffect(() => {
    if (side) {
      const box = sideRef.current, el = box?.querySelector<HTMLElement>('.on')
      if (box && el && (el.offsetTop < box.scrollTop || el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight))
        box.scrollTop = el.offsetTop - box.clientHeight / 2 + el.offsetHeight / 2
      return
    }
    const row = dayRef.current, el = row?.querySelector<HTMLElement>('.on')
    if (row && el) row.scrollLeft = el.offsetLeft - row.clientWidth / 2 + el.offsetWidth / 2
  }, [side, date, league, list.length, dayRef])

  const count = (d: (typeof all)[number]) => league === 'all' ? d.matches : d.leagues[league] ?? 0

  if (side) {
    // newest month first, newest day first within it
    const months: { label: string; days: typeof all }[] = []
    for (const d of list.slice().reverse()) {
      const label = fmt(d.key, { month: 'long', year: 'numeric' })
      if (months.at(-1)?.label !== label) months.push({ label, days: [] })
      months.at(-1)!.days.push(d)
    }
    return (
      <aside className={`sidebar ${side}`}>
        {leagues.length > 1 && (
          <div className="side-leagues" role="toolbar" aria-label="Filter by league">
            <button className={league === 'all' ? 'on' : ''} onClick={() => pickLeague('all')}>All leagues</button>
            {leagues.filter(l => moreLeagues || MAJOR.includes(l) || l === league).map(l =>
              <button key={l} className={league === l ? 'on' : ''} onClick={() => pickLeague(l)}>{l}</button>)}
            {leagues.some(l => !MAJOR.includes(l) && l !== league) && (
              <button className="more" onClick={() => setMoreLeagues(m => !m)}>
                {moreLeagues ? 'Fewer' : `+${leagues.filter(l => !MAJOR.includes(l) && l !== league).length} more`}
              </button>
            )}
          </div>
        )}
        <div className="side-days" ref={sideRef} aria-label="Game days">
          {!days && <p className="muted small">Loading game days…</p>}
          {days && list.length === 0 && <p className="muted small">No game days found.</p>}
          {months.map(m => (
            <section key={m.label}>
              <h4>{m.label}</h4>
              {m.days.map(d => {
                const n = count(d)
                return (
                  <button key={d.key} className={`${d.key === date ? 'on' : ''} ${d.key > today ? 'future' : ''}`} onPointerEnter={e => { if (e.pointerType === 'mouse' && d.key !== date) warmDayOnHover(d.key, e.currentTarget) }} onClick={() => setDate(d.key)}>
                    <span className="sd-wd">{d.key === today ? 'Today' : fmt(d.key, { weekday: 'short' })}</span>
                    <span className="sd-date">{fmt(d.key, { month: 'short', day: 'numeric' })}</span>
                    <span className="sd-n">{n}</span>
                  </button>
                )
              })}
            </section>
          ))}
        </div>
      </aside>
    )
  }

  return (
    <>
      {leagues.length > 1 && (
        <div className="chips league-bar scroll-row" ref={leagueRef} role="toolbar" aria-label="Filter by league">
          <button className={league === 'all' ? 'on' : ''} onClick={() => pickLeague('all')}>All leagues</button>
          {leagues.map(l => <button key={l} className={league === l ? 'on' : ''} onClick={() => pickLeague(l)}>{l}</button>)}
        </div>
      )}
      <div className="game-days scroll-row" ref={dayRef} role="toolbar" aria-label="Game days">
        {!days && <span className="muted small">Loading game days…</span>}
        {days && list.length === 0 && <span className="muted small">No game days found.</span>}
        {list.map(d => {
          const n = count(d)
          return (
            <button key={d.key} className={`${d.key === date ? 'on' : ''} ${d.key > today ? 'future' : ''}`} onPointerEnter={e => { if (e.pointerType === 'mouse' && d.key !== date) warmDayOnHover(d.key, e.currentTarget) }} onClick={() => setDate(d.key)}>
              <span className="gd-wd">{d.key === today ? 'Today' : fmt(d.key, { weekday: 'short' })}</span>
              <b>{fmt(d.key, { month: 'short', day: 'numeric' })}</b>
              <span className="gd-n">{n} match{n > 1 ? 'es' : ''}</span>
            </button>
          )
        })}
      </div>
    </>
  )
}

/** A horizontal row that also scrolls with a mouse wheel and by dragging. */
function useScrollRow<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return
      e.preventDefault()
      el.scrollLeft += e.deltaY
    }
    let startX = 0, startLeft = 0, down = false, moved = false
    const onDown = (e: PointerEvent) => { if (e.pointerType !== 'mouse') return; down = true; moved = false; startX = e.clientX; startLeft = el.scrollLeft }
    const onMove = (e: PointerEvent) => {
      if (!down) return
      const dx = e.clientX - startX
      if (Math.abs(dx) > 4) { moved = true; el.classList.add('dragging') }
      if (moved) el.scrollLeft = startLeft - dx
    }
    const onUp = () => { down = false; el.classList.remove('dragging') }
    // a drag shouldn't also click the chip it ended on
    const onClick = (e: MouseEvent) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false } }
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    el.addEventListener('click', onClick, true)
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      el.removeEventListener('click', onClick, true)
    }
  }, [])
  return ref
}
