import { SpendingMeter } from '../budgets/SpendingMeter'
import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Card, ErrorState, LoadingState } from '../../components/ui'
import { formatMoney } from '../budgets/formSchemas'
import { useFinanceSummary } from '../budgets/queries'

export function FinancialOverview({ organizationId }: { organizationId: string }) {
  const summary = useFinanceSummary(organizationId)
  return <Card className="min-w-0 overflow-hidden">
    <div className="border-b border-line px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight text-ink">Financial summary</h2>
        <Link to="/budgets" className="inline-flex items-center gap-1.5 rounded-sm text-sm font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">Open budgets<ArrowUpRight size={15} aria-hidden="true" /></Link>
      </div>
      <p className="mt-1 text-xs leading-5 text-body">Remaining budget is planned budget less expenses. Net cash is income less expenses.</p>
    </div>
    <div className="p-4 sm:p-5">
      {summary.isPending ? <LoadingState label="Loading financial summary…" />
        : summary.isError ? <ErrorState title="Couldn’t load financial summary" error={summary.error} onRetry={() => void summary.refetch()} />
        : summary.data.length === 0 ? <p className="text-sm leading-6 text-body">Financial totals will appear when budgets are added.</p>
        : <div className="finance-rows">
          {summary.data.map(row => <section key={row.currency} aria-label={`${row.currency} financial totals`} className="currency-line">
            <h3 className="font-semibold text-accent">{row.currency}</h3>
            <dl className="currency-values">
              {[
                ['Planned budget', row.planned_amount], ['Total income', row.income], ['Total expenses', row.spent],
                ['Remaining budget', row.remaining], ['Net cash', row.net],
              ].map(([label, amount]) => <div key={label} className="min-w-0">
                <dt className="text-xs leading-5 text-body">{label}</dt>
                <dd className={`mt-0.5 text-sm font-semibold tabular-nums [overflow-wrap:anywhere] ${amount.startsWith('-') ? 'text-danger' : 'text-ink'}`}>{formatMoney(amount, row.currency)}</dd>
              </div>)}
            </dl>
            <SpendingMeter totals={row} />
          </section>)}
        </div>}
    </div>
  </Card>
}
