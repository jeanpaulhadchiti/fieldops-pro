export const inputClassName = 'block w-full rounded-md border border-control bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-3 focus:ring-accent/25 disabled:bg-hover disabled:text-muted aria-invalid:border-danger'

export function buttonClassName(variant: 'primary' | 'secondary' | 'ghost' | 'danger' = 'primary') {
  const colors = {
    primary: 'border-transparent bg-primary text-white hover:bg-primary-hover',
    secondary: 'border-line bg-surface text-body hover:bg-subtle',
    ghost: 'border-transparent bg-transparent text-body hover:bg-hover',
    danger: 'border-transparent bg-destructive text-white hover:bg-destructive-hover',
  }
  return `inline-flex min-h-9 items-center justify-center gap-2 rounded-md border px-3 py-1.5 text-sm font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50 ${colors[variant]}`
}
