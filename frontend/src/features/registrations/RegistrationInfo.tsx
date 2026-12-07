import { CheckCircle2 } from 'lucide-react'
import { StatusBadge } from '../../components/ui'
import { formatEventDate } from '../events/format'
import type { Registration } from './types'

export default function RegistrationInfo({ registration }: { registration: Registration }) {
  return <dl className="grid gap-4 text-sm sm:grid-cols-2">
    <div><dt className="text-xs font-medium text-muted">Registration status</dt><dd className="mt-1.5"><StatusBadge status={registration.status} /></dd></div>
    <div><dt className="text-xs font-medium text-muted">Attendance</dt><dd className="mt-1.5 text-body">{registration.attended_at ? <span className="inline-flex items-start gap-1.5"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" /><time dateTime={registration.attended_at}>{formatEventDate(registration.attended_at)}</time></span> : 'Not marked attended'}</dd></div>
    <div><dt className="text-xs font-medium text-muted">Fee requirement</dt><dd className="mt-1.5 text-body">{registration.fee_required ? 'Fee required' : 'No fee required'}</dd></div>
    <div><dt className="text-xs font-medium text-muted">Payment status</dt><dd className="mt-1.5 text-body">{registration.payment_status ? registration.payment_status.charAt(0).toUpperCase() + registration.payment_status.slice(1) : 'Not applicable'}</dd></div>
    <div className="sm:col-span-2"><dt className="text-xs font-medium text-muted">Registered on</dt><dd className="mt-1.5 text-body"><time dateTime={registration.created_at}>{formatEventDate(registration.created_at)}</time></dd></div>
  </dl>
}
