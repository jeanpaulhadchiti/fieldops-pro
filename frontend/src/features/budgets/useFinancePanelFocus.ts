import { useEffect, useRef } from 'react'

export function useFinancePanelFocus() {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    heading.current?.focus()
    return () => { if (opener?.isConnected) opener.focus() }
  }, [])
  return heading
}
