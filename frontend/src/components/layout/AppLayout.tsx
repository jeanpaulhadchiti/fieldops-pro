import { ThemeSelect } from '../ui/ThemeSelect'
import { Brand } from '../ui/Brand'
import { AccountMenu } from './AccountMenu'
import { useEffect, useRef, useState } from 'react'
import { Building2, CalendarDays, ChevronDown, CircleDollarSign, ClipboardList, PanelLeftClose, PanelLeftOpen, ChevronRight, LayoutDashboard, Menu, Settings, Package, Users, X } from 'lucide-react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../features/auth/useAuth'
import { useOrganization } from '../../features/organizations/useOrganization'
import NotificationBell from '../../features/notifications/NotificationBell'
import { canReadFinance } from '../../features/budgets/policy'

export default function AppLayout() {
  const { user } = useAuth()
  const { organizations, organization, membership, selectOrganization, canManageEvents } = useOrganization()
  const location = useLocation()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('fieldops.sidebar') === 'collapsed' } catch { return false }
  })
  function toggleSidebar() {
    setCollapsed(!collapsed)
    try { localStorage.setItem('fieldops.sidebar', collapsed ? 'expanded' : 'collapsed') } catch { /* keep this tab's choice */ }
  }
  const [menuOpen, setMenuOpen] = useState(false)
  const menuTrigger = useRef<HTMLButtonElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const mobilePanel = useRef<HTMLDivElement>(null)

  function closeMenu() {
    setMenuOpen(false)
  }

  useEffect(() => {
    if (!menuOpen) return
    const trigger = menuTrigger.current
    closeButton.current?.focus()
    const oldOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const desktop = window.matchMedia('(min-width: 1024px)')
    function handleResize(event: MediaQueryListEvent) {
      if (event.matches) setMenuOpen(false)
    }
    desktop.addEventListener('change', handleResize)
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuOpen(false)
      }
      if (event.key === 'Tab') {
        const items = mobilePanel.current?.querySelectorAll<HTMLElement>('button, a[href]')
        if (!items?.length) return
        const first = items[0]
        const last = items[items.length - 1]
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
      }
    }
    document.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = oldOverflow
      document.removeEventListener('keydown', handleKey)
      desktop.removeEventListener('change', handleResize)
      trigger?.focus()
    }
  }, [menuOpen])


  const groups = [
    { name: 'Workspace', links: [
      { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
      { to: '/events', label: 'Events', icon: CalendarDays },
      { to: '/participants', label: 'Participants', icon: Users },
      { to: '/tasks', label: 'Tasks', icon: ClipboardList },
    ] },
    { name: 'Resources', links: [
      { to: '/inventory', label: 'Inventory', icon: Package },
      ...(canReadFinance(membership?.role, membership?.status ?? '') ? [{ to: '/budgets', label: 'Budgets', icon: CircleDollarSign }] : []),
    ] },
    { name: 'Management', links: [
      ...(canManageEvents || ['Owner', 'Admin'].includes(membership?.role ?? '') ? [{ to: '/settings/members', label: 'Settings', icon: Settings }] : []),
      { to: '/onboarding', label: 'Manage organizations', icon: Building2 },
    ] },
  ]
  const current = groups.flatMap(group => group.links).find(link => location.pathname.startsWith(link.to))?.label ?? 'Workspace'
  function navigation(compact: boolean) {
    return <nav aria-label="Main navigation" className={compact ? 'rail-nav compact' : 'rail-nav'}>
      {groups.map(group => <section key={group.name} aria-label={group.name}>
        {!compact && <h2>{group.name}</h2>}
        {group.links.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} aria-label={label} title={compact ? label : undefined} onClick={closeMenu}>
          <Icon size={17} aria-hidden="true" />{!compact && label}
        </NavLink>)}
      </section>)}
    </nav>
  }
  const brand = (compact: boolean) => <NavLink to="/dashboard" onClick={closeMenu} aria-label="FieldOps Pro home"><Brand compact={compact} /></NavLink>

  return <div className={collapsed ? 'shell is-collapsed' : 'shell'}>
    <a href="#main-content" inert={menuOpen} className="skip-link">Skip to content</a>
    <aside inert={menuOpen} className="desktop-rail">
      {brand(collapsed)}{navigation(collapsed)}
      <button className="collapse-trigger" onClick={toggleSidebar} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
        {collapsed ? <PanelLeftOpen size={17} /> : <><PanelLeftClose size={17} />Collapse sidebar</>}
      </button>
    </aside>
    {menuOpen && <div className="drawer-layer">
      <div className="drawer-backdrop" aria-hidden="true" onClick={closeMenu} />
      <div ref={mobilePanel} role="dialog" aria-label="Navigation menu" aria-modal="true" className="drawer">
        <div className="flex items-center justify-between">{brand(false)}<button ref={closeButton} onClick={closeMenu} className="icon-control" aria-label="Close navigation"><X size={18} /></button></div>
        {navigation(false)}
      </div>
    </div>}
    <div inert={menuOpen} className="shell-body">
      <header className="workspace-bar">
        <button ref={menuTrigger} className="mobile-trigger icon-control" onClick={() => setMenuOpen(true)} aria-label="Open navigation" aria-expanded={menuOpen}><Menu size={18} /></button>
        <label className="workspace-choice">
          <Building2 size={15} aria-hidden="true" /><select aria-label="Select organization" disabled={!organizations.length} value={organization?.id || ''} onChange={event => {
            selectOrganization(event.target.value)
            if (location.pathname.startsWith('/events/')) navigate('/events')
            else if (location.pathname.startsWith('/participants/')) navigate('/participants')
            else if (location.pathname === '/settings/members') navigate('/settings/members')
          }}>
            {!organizations.length && <option value="">No organizations</option>}
            {organizations.map(org => <option key={org.id} value={org.id}>{org.name}{org.archived_at ? ' (Archived)' : ''}</option>)}
          </select><ChevronDown size={13} className="pointer-events-none" aria-hidden="true" />
        </label>
        <div className="crumbs"><span>Workspace</span><ChevronRight size={12} /><strong>{current}</strong></div>
        <div className="bar-actions"><ThemeSelect />{user && <NotificationBell key={user.id} userId={user.id} />}<AccountMenu key={user?.id} role={membership?.role} /></div>
      </header>
      <main id="main-content" className="page-body" tabIndex={-1}><Outlet /></main>
    </div>
  </div>
}
