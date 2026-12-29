import { useEffect, useState } from 'react'

export default function MatchLoading({ mobile = false }: { mobile?: boolean }) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 6500)
    return () => clearTimeout(timer)
  }, [])
  return <section className="page match-loading" role="status">
    <span className="match-loading-label">Loading matches</span>
    <div className="grid" aria-hidden="true">
      {[0, 1].map(slot => <div key={slot} className="card match-placeholder">
        <span /><span /><span />
      </div>)}
    </div>
    {slow && <p className="muted">Fetching this day is taking longer than usual. {mobile && <a href="./?demo=1">Try sample matches</a>}</p>}
  </section>
}
