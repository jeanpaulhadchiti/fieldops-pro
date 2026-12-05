import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Card, ErrorState, LoadingState } from '../../components/ui'
import { formatMoney } from '../budgets/formSchemas'
import { useFinanceSummary } from '../budgets/queries'

export function FinancialOverview({ organizationId }: { organizationId: string }) {
  const summary = useFinanceSummary(organizationId)
  return <Card className="min-w-0 overflow-hidden">
    <div className="border-b border-slate-100 px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight text-slate-900">Financial summary</h2>
        <Link to="/budgets" className="inline-flex items-center gap-1.5 rounded-sm text-sm font-semibold text-teal-700 hover:text-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700">Open budgets<ArrowUpRight size={15} aria-hidden="true" /></Link>
      </div>
      <p className="mt-1 text-xs leading-5 text-slate-600">Remaining budget is planned budget less expenses. Net cash is income less expenses.</p>
    </div>
    <div className="p-4 sm:p-6">
      {summary.isPending ? <LoadingState label="Loading financial summary…" />
        : summary.isError ? <ErrorState title="Couldn’t load financial summary" error={summary.error} onRetry={() => void summary.refetch()} />
        : summary.data.length === 0 ? <p className="text-sm leading-6 text-slate-600">Financial totals will appear when budgets are added.</p>
        : <div className="grid min-w-0 gap-4 md:grid-cols-2">
          {summary.data.map(row => <section key={row.currency} aria-label={`${row.currency} financial totals`} className="min-w-0 rounded-xl border border-slate-200 p-3 sm:p-4">
            <h3 className="font-semibold text-teal-800">{row.currency}</h3>
            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
              {[
                ['Planned budget', row.planned_amount], ['Total income', row.income], ['Total expenses', row.spent],
                ['Remaining budget', row.remaining], ['Net cash', row.net],
              ].map(([label, amount]) => <div key={label} className="min-w-0">
                <dt className="text-xs leading-5 text-slate-600">{label}</dt>
                <dd className={`mt-0.5 text-sm font-semibold tabular-nums [overflow-wrap:anywhere] ${amount.startsWith('-') ? 'text-red-700' : 'text-slate-900'}`}>{formatMoney(amount, row.currency)}</dd>
              </div>)}
            </dl>
          </section>)}
        </div>}
    </div>
  </Card>
}
