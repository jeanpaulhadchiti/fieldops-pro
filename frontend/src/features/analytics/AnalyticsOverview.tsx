import { ArrowUpRight, CalendarDays, ClipboardCheck, Package, Users, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Card, StatusBadge } from '../../components/ui'
import { eventStatuses, formatEventDate, statusLabel } from '../events/format'
import { quantityCents } from '../inventory/quantity'
import { formatCount, formatPercentage, statusShare } from './format'
import type { AnalyticsOverview as Overview } from './types'

const moduleLink = 'inline-flex items-center gap-1.5 rounded-sm text-sm font-semibold text-teal-700 hover:text-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700'
const resourceLink = 'rounded-sm font-semibold text-slate-800 hover:text-teal-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700'

function KpiCard({ label, value, detail, icon: Icon, to }: {
  label: string; value: string; detail: string; icon: LucideIcon; to: string
}) {
  return <Link to={to} className="group block min-w-0 rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700">
    <Card className="flex h-full flex-col p-3.5 transition-colors group-hover:border-teal-400 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="rounded-xl bg-teal-50 p-2 text-teal-700"><Icon size={18} aria-hidden="true" /></span>
        <ArrowUpRight size={16} className="text-slate-500 group-hover:text-teal-700" aria-hidden="true" />
      </div>
      <dl>
        <dt className="text-sm font-semibold text-slate-700">{label}</dt>
        <dd className="mt-1 break-words text-3xl font-bold tracking-tight text-slate-950 tabular-nums">{value}</dd>
      </dl>
      <p className="mt-1 text-xs leading-5 text-slate-600">{detail}</p>
    </Card>
  </Link>
}

function Panel({ title, link, to, children }: { title: string; link: string; to: string; children: ReactNode }) {
  return <Card className="min-w-0 overflow-hidden">
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-100 px-4 py-4 sm:px-6">
      <h2 className="text-lg font-semibold tracking-tight text-slate-900">{title}</h2>
      <Link to={to} className={moduleLink}>{link}<ArrowUpRight size={15} aria-hidden="true" /></Link>
    </div>
    <div className="space-y-5 p-4 sm:p-6">{children}</div>
  </Card>
}

function Metrics({ values }: { values: [string, string][] }) {
  return <dl className="grid gap-x-3 gap-y-4 rounded-xl bg-slate-50 p-3 [grid-template-columns:repeat(auto-fit,minmax(min(5.25rem,100%),1fr))] sm:p-4">
    {values.map(([label, value]) => <div key={label} className="min-w-0">
      <dt className="text-xs leading-5 text-slate-600">{label}</dt>
      <dd className="mt-1 break-words text-lg font-semibold text-slate-900 tabular-nums">{value}</dd>
    </div>)}
  </dl>
}

function Preview({ title, empty, total, children }: { title: string; empty: string; total: number; children: ReactNode[] }) {
  return <div className="border-t border-slate-100 pt-4">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      {total > children.length && <span className="text-xs text-slate-600">Showing {children.length} of {formatCount(total)}</span>}
    </div>
    {children.length
      ? <ul className="mt-1 divide-y divide-slate-100">{children}</ul>
      : <p className="mt-2 text-sm leading-6 text-slate-600">{empty}</p>}
  </div>
}

export function AnalyticsOverview({ data }: { data: Overview }) {
  const { events, participation, tasks, inventory } = data
  const statuses = [
    { label: 'To do', count: tasks.todo, color: 'bg-slate-400' },
    { label: 'In progress', count: tasks.in_progress, color: 'bg-amber-500' },
    { label: 'Completed', count: tasks.done, color: 'bg-teal-600' },
  ]

  return <>
    <section aria-label="Key metrics" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      <KpiCard label="Upcoming events" value={formatCount(events.upcoming)} detail="Future scheduled starts" icon={CalendarDays} to="/events" />
      <KpiCard label="Organization participants" value={formatCount(participation.participants)} detail="Unique directory records" icon={Users} to="/participants" />
      <KpiCard label="Task completion" value={formatPercentage(tasks.completion_percentage)} detail={`${formatCount(tasks.done)} of ${formatCount(tasks.total)} tasks done`} icon={ClipboardCheck} to="/tasks" />
      <KpiCard label="Low-stock items" value={formatCount(inventory.low_stock)} detail="Below minimum quantity" icon={Package} to="/inventory" />
    </section>

    <div className="grid items-start gap-5 xl:grid-cols-2">
      <div className="grid min-w-0 gap-5">
        <Panel title="Events" link="Browse events" to="/events">
          <Metrics values={[[ 'Operational events', formatCount(events.operational_total)],
            ...eventStatuses.map((status): [string, string] => [statusLabel(status), formatCount(events.by_status[status])])]} />
          <Preview title="Upcoming schedule" total={events.upcoming} empty="No upcoming events are scheduled.">
            {events.schedule.map(event => <li key={event.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 text-sm">
              <div className="min-w-0">
                <Link to={`/events/${event.id}`} className={`${resourceLink} [overflow-wrap:anywhere]`}>{event.title}</Link>
                <time dateTime={event.start_at} className="mt-1 block text-xs text-slate-600">{formatEventDate(event.start_at)}</time>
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
          <div className="text-sm leading-6 text-slate-600">
            <p>{participation.attendance_percentage === null
              ? 'No registrations qualify for the attendance rate yet.'
              : `${formatCount(participation.attended)} of ${formatCount(participation.attendance_eligible_registrations)} eligible registrations checked in.`}</p>
            <p className="mt-1 text-xs leading-5">The rate uses active registrations for events with a recorded check-in or completed events whose start time has passed.</p>
          </div>
        </Panel>
      </div>

      <div className="grid min-w-0 gap-5">
        <Panel title="Task progress" link="Browse tasks" to="/tasks">
          <Metrics values={[[ 'Operational tasks', formatCount(tasks.total)], ['Overdue', formatCount(tasks.overdue)]]} />
          <div aria-label="Task status breakdown" role="group">
            <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
              {statuses.map(status => <div key={status.label} className={status.color} style={{ width: `${statusShare(status.count, tasks.total)}%` }} />)}
            </div>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-700">
              {statuses.map(status => <li key={status.label} className="flex items-center gap-1.5">
                <span className={`size-2 rounded-full ${status.color}`} aria-hidden="true" />
                {status.label} <strong className="tabular-nums">{formatCount(status.count)}</strong>
              </li>)}
            </ul>
          </div>
          <Preview title="Overdue tasks" total={tasks.overdue} empty={tasks.total ? 'No unfinished tasks are past their due date.' : 'No operational tasks have been added.'}>
            {tasks.overdue_tasks.map(task => <li key={task.id} className="py-3 text-sm">
              <Link to={`/events/${task.event_id}#tasks`} className={`${resourceLink} [overflow-wrap:anywhere]`}>{task.title}</Link>
              <p className="mt-1 text-xs leading-5 text-slate-600 [overflow-wrap:anywhere]">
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
                <p className="font-semibold text-slate-800">{item.name}</p>
                <p className="mt-1 text-xs text-slate-600">{item.current_quantity} {item.unit} available · Minimum {item.minimum_quantity}</p>
              </div>
              {quantityCents(item.current_quantity) === 0
                ? <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-medium text-red-800">Out of stock</span>
                : <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900">Low stock</span>}
            </li>)}
          </Preview>
        </Panel>
      </div>
    </div>
  </>
}
