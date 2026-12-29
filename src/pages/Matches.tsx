import { useDate, useSnap } from '../App'
import { MatchCard } from '../components/bits'
import EmptyDay from '../components/EmptyDay'
import { dayKey } from '../data/store'

export default function MatchesPage() {
  const snap = useSnap()
  const { date, league } = useDate()
  const shortOf = (leagueId: string) => snap.leagues.find(l => l.id === leagueId)?.short
  const inLeague = (leagueId: string) => league === 'all' || shortOf(leagueId) === league

  const list = snap.matches
    .filter(m => inLeague(m.leagueId) && dayKey(new Date(m.startTime).getTime()) === date)
    .sort((a, b) => a.startTime.localeCompare(b.startTime))

  return (
    <div className="page">
      {list.length === 0 ? <EmptyDay what="matches" /> : <div className="grid">{list.map(m => <MatchCard key={m.id} match={m} />)}</div>}
    </div>
  )
}
