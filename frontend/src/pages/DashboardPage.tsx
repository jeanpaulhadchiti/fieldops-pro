import { useQuery } from '@tanstack/react-query'
import { Activity, Plus, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button, Card, ErrorState, LoadingState, PageHeader } from '../components/ui'
import { buttonClassName } from '../components/ui/styles'
import { AnalyticsOverview } from '../features/analytics/AnalyticsOverview'
import { FinancialOverview } from '../features/analytics/FinancialOverview'
import { useAnalyticsOverview } from '../features/analytics/queries'
import { canReadFinance } from '../features/budgets/policy'
import { formatEventDate } from '../features/events/format'
import { useOrganization } from '../features/organizations/useOrganization'
import { apiRequest } from '../services/api'

export default function DashboardPage() {
  const { organization, membership, canManageEvents } = useOrganization()
  const organizationId = membership ? organization?.id : undefined
  const analytics = useAnalyticsOverview(organizationId)
  const health = useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => apiRequest<{ status: string }>('/health', { signal, auth: false }),
    staleTime: 30_000,
  })

  return (
    <div className="min-w-0">
      <PageHeader
        eyebrow="Operations command center"
        title="Dashboard"
        description={organization?.name}
        action={canManageEvents ? <Link to="/events/new" className={buttonClassName()}><Plus size={17} aria-hidden="true" />Create event</Link> : undefined}
      />
      <div className="space-y-5">
        {analytics.isPending ? <Card><LoadingState label="Loading operations overview…" /></Card>
          : analytics.isError ? <ErrorState title="Couldn’t load operations overview" error={analytics.error} onRetry={() => void analytics.refetch()} />
          : <AnalyticsOverview data={analytics.data} />}

        {organizationId && canReadFinance(membership?.role, membership?.status) && <FinancialOverview organizationId={organizationId} />}

        <Card className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 text-xs text-slate-600 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <p className="flex items-center gap-2"><ShieldCheck size={16} className="text-teal-700" aria-hidden="true" />Your role <strong className="font-semibold text-slate-800">{membership?.role}</strong></p>
            {analytics.isSuccess && <p>Operations updated <time dateTime={analytics.data.as_of}>{formatEventDate(analytics.data.as_of)}</time></p>}
          </div>
          <div className="flex flex-wrap items-center gap-2" aria-live="polite">
            <Activity size={16} className="text-teal-700" aria-hidden="true" />
            {health.isPending ? 'Checking connection…' : health.isError ? <>
              <span className="text-rose-700">The service could not be reached.</span>
              <Button variant="ghost" onClick={() => void health.refetch()} disabled={health.isFetching}>Check again</Button>
            </> : health.data.status === 'ok' ? 'FieldOps Pro is connected' : 'Service needs attention'}
          </div>
        </Card>
      </div>
    </div>
  )
}
