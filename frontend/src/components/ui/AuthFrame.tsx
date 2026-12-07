import type { ReactNode } from 'react'
import { Brand } from './Brand'
import { ThemeSelect } from './ThemeSelect'

export function AuthFrame({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return <main className="auth-frame">
    <header><Brand /><ThemeSelect /></header>
    <section aria-labelledby="auth-title" className="auth-panel">
      <img src="/favicon.svg" alt="" width="38" height="38" />
      <h1 id="auth-title">{title}</h1><p className="text-muted">{description}</p>
      {children}
    </section>
  </main>
}
