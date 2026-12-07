import { useEffect, useState } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'

type Preference = 'system' | 'light' | 'dark'

export function ThemeSelect() {
  const [preference, setPreference] = useState<Preference>(() => {
    const initial = document.documentElement.dataset.preference
    return initial === 'dark' || initial === 'light' ? initial : 'system'
  })
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      document.documentElement.dataset.preference = preference
      document.documentElement.dataset.theme = preference === 'system' ? (media.matches ? 'dark' : 'light') : preference
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [preference])
  const Icon = preference === 'dark' ? Moon : preference === 'light' ? Sun : Monitor
  return <label className="theme-control" title="Color theme">
    <Icon size={16} aria-hidden="true" />
    <span aria-hidden="true">{preference}</span>
    <select aria-label="Color theme" value={preference} onChange={event => {
      const value = event.target.value as Preference
      setPreference(value)
      try { localStorage.setItem('fieldops.theme', value) } catch { /* keep the in-memory choice */ }
    }}>
      <option value="light">Light</option><option value="dark">Dark</option><option value="system">System</option>
    </select>
  </label>
}
