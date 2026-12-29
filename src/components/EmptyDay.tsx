import { useState } from 'react'
import { useDate } from '../App'
import { dayStart, latestDayBefore } from '../data/store'

/** Shown when the chosen day has no games: offers a jump to the latest day that does. */
export default function EmptyDay({ what = 'pro games' }: { what?: string }) {
  const { date, setDate } = useDate()
  const [state, setState] = useState<'idle' | 'looking' | 'none'>('idle')
  const jump = async () => {
    setState('looking')
    try {
      // look before the start of the chosen day so we never land on the same day
      const prev = new Date(dayStart(date) - 1)
      const key = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}-${String(prev.getDate()).padStart(2, '0')}`
      const found = await latestDayBefore(key)
      if (found) { setDate(found); setState('idle') } else setState('none')
    } catch { setState('none') }
  }
  return (
    <div className="empty-state">
      <div>No {what} on this day.</div>
      {state === 'none'
        ? <p className="muted small">Couldn't find any earlier games in this data source.</p>
        : <button onClick={jump} disabled={state === 'looking'}>{state === 'looking' ? 'Looking…' : 'Jump to the most recent games'}</button>}
    </div>
  )
}
