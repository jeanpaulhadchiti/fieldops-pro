import { ChevronRight, MapPin } from 'lucide-react'
import { Link } from 'react-router-dom'
import { StatusBadge } from '../../components/ui'
import type { EventRecord } from '../../types/api'
import { formatEventDate } from './format'

export default function EventList({ events }: { events: EventRecord[] }) {
  return (
    <ul className="divide-y divide-line">
      {events.map((event) => (
        <li key={event.id}>
          <Link
            to={`/events/${event.id}`}
            className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:px-4"
          >
            <span className="date-stamp" aria-hidden="true"><small>{new Date(event.start_at).toLocaleDateString(undefined, { month: 'short' })}</small><b>{new Date(event.start_at).getDate()}</b></span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <h3 className="break-words font-semibold text-ink group-hover:text-accent">{event.title}</h3>
                <StatusBadge status={event.status} />
              </div>
              <p className="mt-1 text-xs leading-5 text-muted">
                <time dateTime={event.start_at}>{formatEventDate(event.start_at)}</time>
                <span className="px-1.5" aria-hidden="true">→</span>
                <time dateTime={event.end_at}>{formatEventDate(event.end_at)}</time>
              </p>
              <p className="flex items-start gap-1.5 text-xs text-muted"><MapPin size={14} className="mt-0.5 shrink-0" aria-hidden="true" /><span className="break-words">{event.location || 'Location to be confirmed'}</span></p>
            </div>
            <ChevronRight size={18} className="mt-1 shrink-0 text-muted group-hover:text-accent" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  )
}
