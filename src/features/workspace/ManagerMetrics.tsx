import { formatMoney } from '../../core/money'
import type { selectManagerDashboard } from '../../core/selectors'

export function ManagerMetrics({ dashboard }: { dashboard: ReturnType<typeof selectManagerDashboard> }) {
  return <section className="owner-section manager-dashboard" aria-labelledby="manager-dashboard-title"><h2 id="manager-dashboard-title">Today’s operations</h2><div className="manager-metric-grid">
    <article className="manager-metric"><span>Sales today</span><strong>{formatMoney(dashboard.todaySales, dashboard.currency)}</strong></article>
    <article className="manager-metric"><span>Orders today</span><strong>{dashboard.todayOrderCount}</strong></article>
    <article className={`manager-metric${dashboard.lateTickets ? ' is-late' : dashboard.warningTickets ? ' is-warning' : ''}`}><span>Kitchen tickets</span><strong>{dashboard.lateTickets} late</strong><small>{dashboard.warningTickets} need attention</small></article>
    <article className="manager-metric"><span>Top dishes today</span>{dashboard.topDishes.length ? <ol>{dashboard.topDishes.map(dish => <li key={dish.id}>{dish.name}<strong>×{dish.quantity}</strong></li>)}</ol> : <strong>None yet</strong>}</article>
    <article className="manager-metric"><span>Average prep today</span><strong>{dashboard.averagePrepMinutes === undefined ? '—' : `${dashboard.averagePrepMinutes.toFixed(1)} min`}</strong></article>
    <article className="manager-metric"><span>Average rating today</span><strong>{dashboard.averageRating === undefined ? '—' : `${dashboard.averageRating.toFixed(1)} / 5`}</strong><small>{dashboard.ratingCount} ratings</small></article>
  </div></section>
}
