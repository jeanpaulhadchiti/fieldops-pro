import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { AlertCircle, CalendarDays, LoaderCircle, RefreshCw } from 'lucide-react'
import { getErrorMessage } from '../../services/api'
import { buttonClassName } from './styles'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  busy?: boolean
}

export function Button({ children, variant = 'primary', busy, disabled, className = '', type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={`${buttonClassName(variant)} ${className}`} disabled={disabled || busy} aria-busy={busy || undefined} {...props}>
    {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}{children}
  </button>
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`ui-card rounded-xl border border-line bg-surface ${className}`}>{children}</div>
}

export function PageHeader({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: ReactNode }) {
  return <div className="page-heading mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
    <div className="min-w-0">
      {eyebrow && <p className="mb-1 text-xs font-medium text-muted">{eyebrow}</p>}
      <h1 className="break-words text-[1.75rem] leading-tight font-semibold tracking-tight text-ink">{title}</h1>
      {description && <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">{description}</p>}
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
}

export function LoadingState({ label = 'Loading your workspace…' }: { label?: string }) {
  return <div role="status" className="flex min-h-24 flex-col items-center justify-center gap-3 p-8 text-sm text-muted">
    <LoaderCircle className="size-5 animate-spin text-accent" aria-hidden="true" />{label}
  </div>
}

export function ErrorState({ error, onRetry, title = 'We couldn’t load this information' }: { error: unknown; onRetry?: () => void; title?: string }) {
  return <div role="alert" className="rounded-xl border border-danger/30 bg-danger-soft p-6">
    <div className="flex gap-3"><AlertCircle className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" /><div>
      <h2 className="font-semibold text-danger">{title}</h2><p className="mt-1 text-sm leading-6 text-danger">{getErrorMessage(error)}</p>
      {onRetry && <Button variant="secondary" onClick={onRetry} className="mt-4"><RefreshCw className="size-4" aria-hidden="true" />Try again</Button>}
    </div></div>
  </div>
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="flex min-h-28 flex-col items-center justify-center px-4 py-5 text-center">
    <div className="mb-2 rounded-md bg-tint p-2 text-accent"><CalendarDays className="size-5" aria-hidden="true" /></div>
    <h2 className="text-base font-semibold text-ink">{title}</h2><p className="mt-2 max-w-md text-sm leading-6 text-muted">{description}</p>
    {action && <div className="mt-5">{action}</div>}
  </div>
}

export function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    planned: 'bg-info-soft text-info ring-info', active: 'bg-success-soft text-success ring-success/25',
    completed: 'bg-hover text-body ring-line', cancelled: 'bg-danger-soft text-danger ring-danger',
    todo: 'bg-hover text-body ring-line', in_progress: 'bg-warning-soft text-warning ring-warning',
    pending: 'bg-warning-soft text-warning ring-warning/25', approved: 'bg-success-soft text-success ring-success/25',
    rejected: 'bg-danger-soft text-danger ring-danger/25', done: 'bg-success-soft text-success ring-success/25',
  }
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${colors[status] || 'bg-hover text-body ring-line'}`}>
    <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />{status.replaceAll('_', ' ').replace(/^./, c => c.toUpperCase())}
  </span>
}

export function Field({ label, htmlFor, error, hint, children }: { label: string; htmlFor: string; error?: string; hint?: string; children: ReactNode }) {
  return <div><label className="mb-2 block text-sm font-semibold text-body" htmlFor={htmlFor}>{label}</label>
    {children}{hint && <p id={`${htmlFor}-hint`} className="mt-1.5 text-xs leading-5 text-muted">{hint}</p>}
    {error && <p id={`${htmlFor}-error`} role="alert" className="mt-1.5 text-xs font-medium text-danger">{error}</p>}
  </div>
}
