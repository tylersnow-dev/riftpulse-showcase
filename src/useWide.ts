import { useEffect, useState } from 'react'

/** True on desktop-width screens, where the filters live in a sidebar. */
export function useWide(query = '(min-width: 1024px)') {
  const [wide, setWide] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setWide(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return wide
}

export type FilterPos = 'left' | 'right' | 'top'
const KEY = 'filterPos'

/** Where the league and date picker sits on desktop, saved on this device. */
export function useFilterPos() {
  const [pos, setPos] = useState<FilterPos>(() => {
    const v = localStorage.getItem(KEY)
    return v === 'left' || v === 'right' ? v : 'top'
  })
  // only remember a choice the person made, so a new default still reaches everyone else
  const choose = (p: FilterPos) => { localStorage.setItem(KEY, p); setPos(p) }
  return [pos, choose] as const
}
