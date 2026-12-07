import { useEffect, useRef, useState } from 'react'
import { LogOut } from 'lucide-react'
import { useAuth } from '../../features/auth/useAuth'

export function AccountMenu({ role }: { role?: string }) {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const container = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus() }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  const initials = user?.name?.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()
  return <div className="relative" ref={container} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }}>
    <button ref={trigger} className="avatar" aria-label="Account options" title={user?.name} aria-expanded={open} onClick={() => setOpen(!open)}>{initials || 'FO'}</button>
    {open && <section aria-label="Account options" className="account-panel">
      <strong>{user?.name}</strong><p>{user?.email}</p><small>{role}</small>
      <button onClick={logout}><LogOut size={15} />Sign out</button>
    </section>}
  </div>
}
