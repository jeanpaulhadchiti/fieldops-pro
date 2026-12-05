import { apiRequest } from '../../services/api'
import { getSession } from '../../services/session'
import type { AnalyticsOverview } from './types'

export async function getAnalyticsOverview(organizationId: string, signal: AbortSignal) {
  const version = getSession().version
  const query = new URLSearchParams({ organization_id: organizationId })
  const overview = await apiRequest<AnalyticsOverview>(`/api/v1/analytics/overview?${query}`, { signal })
  signal.throwIfAborted()
  if (version !== getSession().version || overview.organization_id !== organizationId) {
    throw new Error('The analytics response did not match the current workspace. Refresh the dashboard.')
  }
  return overview
}
