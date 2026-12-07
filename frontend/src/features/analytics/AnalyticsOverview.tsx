import { ArrowUpRight, CalendarDays, ClipboardCheck, Package, Users, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Card, StatusBadge } from '../../components/ui'
import { eventStatuses, formatEventDate, statusLabel } from '../events/format'
import { quantityCents } from '../inventory/quantity'
import { formatCount, formatPercentage, statusShare } from './format'
import type { AnalyticsOverview as Overview } from './types'

const moduleLink = 'inline-flex items-center gap-1.5 rounded-sm text-sm font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
const resourceLink = 'rounded-sm font-semibold text-ink hover:text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

function KpiCard({ label, value, detail, icon: Icon, to }: {
  label: string; value: string; detail: string; icon: LucideIcon; to: string
}) {
  return <Link to={to} className="kpi">
    <dl><dt><Icon size={15} aria-hidden="true" />{label}</dt><dd>{value}</dd></dl>
    <p>{detail}</p>
  </Link>
}

function Panel({ title, link, to, children }: { title: string; link: string; to: string; children: ReactNode }) {
  return <Card className="min-w-0 overflow-hidden">
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-3">
      <h2 className="text-base font-semibold tracking-tight text-ink">{title}</h2>
      <Link to={to} className={moduleLink}>{link}<ArrowUpRight size={15} aria-hidden="true" /></Link>
    </div>
    <div className="space-y-3 px-4 py-3">{children}</div>
  </Card>
}

function Metrics({ values }: { values: [string, string][] }) {
  return <dl className="grid gap-x-2 gap-y-2 [grid-template-columns:repeat(auto-fit,minmax(min(4.65rem,100%),1fr))]">
    {values.map(([label, value]) => <div key={label} className="row-span-2 grid min-w-0 grid-rows-subgrid gap-y-0">
      <dt className="text-xs leading-5 text-body">{label}</dt>
      <dd className="break-words text-xl font-semibold text-ink tabular-nums">{value}</dd>
    </div>)}
  </dl>
}

function Preview({ title, empty, total, children }: { title: string; empty: string; total: number; children: ReactNode[] }) {
  return <div className="border-t border-line pt-4">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {total > children.length && <span className="text-xs text-body">Showing {children.length} of {formatCount(total)}</span>}
    </div>
    {children.length
      ? <ul className="mt-1 divide-y divide-line">{children}</ul>
      : <p className="mt-2 text-sm leading-6 text-body">{empty}</p>}
  </div>
}

export function AnalyticsOverview({ data }: { data: Overview }) {
  const { events, participation, tasks, inventory } = data
  const statuses = [
    { label: 'To do', count: tasks.todo, color: 'bg-chart-open' },
    { label: 'In progress', count: tasks.in_progress, color: 'bg-chart-progress' },
    { label: 'Completed', count: tasks.done, color: 'bg-accent' },
  ]

  return <>
    <section aria-label="Key metrics" className="kpi-strip">
      <KpiCard label="Upcoming events" value={formatCount(events.upcoming)} detail="Future scheduled starts" icon={CalendarDays} to="/events" />
      <KpiCard label="Organization participants" value={formatCount(participation.participants)} detail="Unique directory records" icon={Users} to="/participants" />
      <KpiCard label="Task completion" value={formatPercentage(tasks.completion_percentage)} detail={`${formatCount(tasks.done)} of ${formatCount(tasks.total)} tasks done`} icon={ClipboardCheck} to="/tasks" />
      <KpiCard label="Low-stock items" value={formatCount(inventory.low_stock)} detail="Below minimum quantity" icon={Package} to="/inventory" />
    </section>

    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="grid min-w-0 gap-4">
        <Panel title="Events" link="Browse events" to="/events">
          <Metrics values={[[ 'Operational events', formatCount(events.operational_total)],
            ...eventStatuses.map((status): [string, string] => [statusLabel(status), formatCount(events.by_status[status])])]} />
          <Preview title="Upcoming schedule" total={events.upcoming} empty="No upcoming events are scheduled.">
            {events.schedule.map(event => <li key={event.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 text-sm">
              <div className="min-w-0">
                <Link to={`/events/${event.id}`} className={`${resourceLink} [overflow-wrap:anywhere]`}>{event.title}</Link>
                <time dateTime={event.start_at} className="mt-1 block text-xs text-body">{formatEventDate(event.start_at)}</time>
              </div>
              <StatusBadge status={event.status} />
            </li>)}
          </Preview>
        </Panel>

        <Panel title="Participation & attendance" link="Participant directory" to="/participants">
          <Metrics values={[
            ['Active registrations', formatCount(participation.active_registrations)],
            ['Check-ins', formatCount(participation.attended)],
            ['Attendance rate', formatPercentage(participation.attendance_percentage)],
          ]} />
          <div className="text-sm leading-6 text-body">
            <p>{participation.attendance_percentage === null
              ? 'No registrations qualify for the attendance rate yet.'
              : `${formatCount(participation.attended)} of ${formatCount(participation.attendance_eligible_registrations)} eligible registrations checked in.`}</p>
            <p className="mt-1 text-xs leading-5">The rate uses active registrations for events with a recorded check-in or completed events whose start time has passed.</p>
          </div>
        </Panel>
      </div>

      <div className="grid min-w-0 gap-4">
        <Panel title="Task progress" link="Browse tasks" to="/tasks">
          <Metrics values={[[ 'Operational tasks', formatCount(tasks.total)], ['Overdue', formatCount(tasks.overdue)]]} />
          <div className="task-distribution" aria-label="Task status breakdown" role="group">
            <div className="task-wheel" aria-hidden="true" style={tasks.total ? {
              background: `conic-gradient(var(--chart-open) 0 ${statusShare(tasks.todo, tasks.total)}%, var(--chart-progress) 0 ${statusShare(tasks.todo + tasks.in_progress, tasks.total)}%, var(--accent) 0)`,
            } : undefined}><span>{formatPercentage(tasks.completion_percentage)}</span></div>
            <ul>{statuses.map(status => <li key={status.label}>
              <span className={`size-2 rounded-sm ${status.color}`} aria-hidden="true" />
              {status.label} <strong>{formatCount(status.count)}</strong>
            </li>)}</ul>
          </div>
          <Preview title="Overdue tasks" total={tasks.overdue} empty={tasks.total ? 'No unfinished tasks are past their due date.' : 'No operational tasks have been added.'}>
            {tasks.overdue_tasks.map(task => <li key={task.id} className="py-3 text-sm">
              <Link to={`/events/${task.event_id}#tasks`} className={`${resourceLink} [overflow-wrap:anywhere]`}>{task.title}</Link>
              <p className="mt-1 text-xs leading-5 text-body [overflow-wrap:anywhere]">
                {task.event_title} · Due <time dateTime={task.due_at}>{formatEventDate(task.due_at)}</time>
              </p>
            </li>)}
          </Preview>
        </Panel>

        <Panel title="Inventory" link="Open inventory" to="/inventory">
          <Metrics values={[
            ['Active items', formatCount(inventory.active_items)],
            ['Low stock', formatCount(inventory.low_stock)],
            ['Out of stock', formatCount(inventory.out_of_stock)],
          ]} />
          <Preview title="Inventory warnings" total={inventory.warning_count} empty={inventory.active_items ? 'No active items need a stock warning.' : 'No active inventory items have been added.'}>
            {inventory.alerts.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 text-sm">
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <p className="font-semibold text-ink">{item.name}</p>
                <p className="mt-1 text-xs text-body">{item.current_quantity} {item.unit} available · Minimum {item.minimum_quantity}</p>
              </div>
              {quantityCents(item.current_quantity) === 0
                ? <span className="rounded-full bg-danger-soft px-2.5 py-1 text-xs font-medium text-danger">Out of stock</span>
                : <span className="rounded-full bg-warning-soft px-2.5 py-1 text-xs font-medium text-warning">Low stock</span>}
            </li>)}
          </Preview>
        </Panel>
      </div>
    </div>
  </>
}
