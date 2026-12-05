import { useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getSession, subscribeSession } from '../../services/session'
import { getAnalyticsOverview } from './api'

export function useAnalyticsOverview(organizationId: string | undefined) {
  const session = useSyncExternalStore(subscribeSession, getSession)
  return useQuery({
    queryKey: ['analytics', 'overview', organizationId, session.version],
    enabled: Boolean(organizationId && session.token),
    queryFn: ({ signal }) => getAnalyticsOverview(organizationId!, signal),
    // Revisiting the dashboard or returning focus picks up changes from other modules.
    staleTime: 0,
  })
}
