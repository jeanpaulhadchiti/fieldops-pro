import { useState } from 'react'
import { Button, Card, EmptyState, ErrorState, LoadingState } from '../../components/ui'
import { useBudgetHistory } from './queries'
import { useFinancePanelFocus } from './useFinancePanelFocus'
import type { Budget } from './types'

export default function BudgetHistory({ organizationId, budget, onClose }: { organizationId: string; budget: Budget; onClose: () => void }) {
  const heading = useFinancePanelFocus()
  const history = useBudgetHistory(organizationId, budget.id)
  const [limit, setLimit] = useState(50)
  return <Card className="min-w-0 p-5 sm:p-6"><div className="flex items-start justify-between gap-4"><h2 ref={heading} tabIndex={-1} className="break-words text-xl font-semibold outline-none">Audit history: {budget.name}</h2><Button variant="ghost" onClick={onClose}>Close history</Button></div>
    <p className="mt-2 text-sm text-slate-500">Every change retains its actor, reason and original values. Actor identifiers remain available even when membership changes.</p>
    {history.isPending ? <LoadingState label="Loading financial history…" /> : history.error ? <ErrorState error={history.error} onRetry={() => { void history.refetch() }} /> : !history.data.length ? <EmptyState title="No audit history" description="Financial changes will appear here." /> : <>
      <ol className="mt-5 space-y-4">{history.data.slice(0, limit).map(row => <li key={row.id} className="min-w-0 rounded-xl border border-slate-200 p-4"><div className="flex flex-wrap justify-between gap-2"><p className="font-semibold capitalize">#{row.sequence_number} · {row.action.replaceAll('_', ' ')}</p><time className="text-xs text-slate-500" dateTime={row.created_at}>{new Date(row.created_at).toLocaleString()}</time></div><p className="mt-2 break-words text-sm">{row.reason || 'Initial record'}</p><p className="mt-1 break-all text-xs text-slate-500">Actor: {row.actor_id}{row.entry_id ? ` · Record: ${row.entry_id}` : ''}</p><details className="mt-3 text-sm"><summary className="cursor-pointer font-medium text-teal-700">View original and updated values</summary><div className="mt-2 grid min-w-0 gap-3 sm:grid-cols-2">{[['Before', row.before], ['After', row.after]].map(([label, values]) => <div key={String(label)} className="min-w-0"><p className="font-semibold">{String(label)}</p><pre className="mt-1 max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-slate-50 p-3 text-xs">{JSON.stringify(values, null, 2)}</pre></div>)}</div></details></li>)}</ol>
      {history.data.length > limit && <Button className="mt-4" variant="secondary" onClick={() => setLimit(value => value + 50)}>Show more history</Button>}
    </>}
  </Card>
}
