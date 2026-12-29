import { Link, useLocation, useNavigate } from 'react-router-dom'

/** Back arrow that returns to the page you came from. When the page was opened
 *  directly (a shared link or a refresh with no history), it goes to `to` instead. */
export default function BackLink({ to, label }: { to: string; label: string }) {
  const navigate = useNavigate()
  const { key } = useLocation()
  const hasHistory = key !== 'default'
  return (
    <Link to={to} className="back" onClick={e => { if (hasHistory) { e.preventDefault(); navigate(-1) } }}>
      ← {hasHistory ? 'Back' : label}
    </Link>
  )
}
