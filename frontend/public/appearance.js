// Set the preference before the stylesheet paints. Storage may be unavailable.
(() => {
  let preference = 'system'
  try { preference = localStorage.getItem('fieldops.theme') || 'system' } catch { /* private browsing */ }
  const theme = ['light', 'dark'].includes(preference) ? preference : 'system'
  document.documentElement.dataset.preference = theme
  document.documentElement.dataset.theme = theme === 'system'
    ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : theme
})()
