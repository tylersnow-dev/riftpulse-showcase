import { useEffect, useState } from 'react'
import { gridUsage, onGridUsage } from '../data/grid'
import { SOURCE } from '../data/store'

/** Dev-only badge: GRID requests sent in the last minute vs the Open Access limits. */
export default function UsageMeter() {
  const [u, setU] = useState(gridUsage)
  useEffect(() => {
    const off = onGridUsage(() => setU(gridUsage()))
    const t = setInterval(() => setU(gridUsage()), 2000)
    return () => { off(); clearInterval(t) }
  }, [])
  if (SOURCE !== 'grid' || !import.meta.env.DEV) return null
  const hot = u.central >= 15 || u.state >= 150
  return (
    <div className={`usage ${hot ? 'hot' : ''}`} title="GRID requests in the last minute (dev only)">
      GRID/min · central {u.central}/{u.centralLimit} · state {u.state}/{u.stateLimit}
    </div>
  )
}
