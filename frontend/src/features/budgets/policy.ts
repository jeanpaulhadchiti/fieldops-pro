export function canReadFinance(role: string | undefined, status = 'active') {
  return status === 'active' && ['Owner', 'Treasurer', 'Admin'].includes(role ?? '')
}
export function canWriteFinance(role: string | undefined, status = 'active') {
  return status === 'active' && ['Owner', 'Treasurer'].includes(role ?? '')
}
