import { useState, useSyncExternalStore } from 'react'
import { SpendingMeter } from '../features/budgets/SpendingMeter'
import { Plus, RefreshCw } from 'lucide-react'
import { Button, Card, EmptyState, ErrorState, Field, LoadingState, PageHeader } from '../components/ui'
import { inputClassName } from '../components/ui/styles'
import { useOrganization } from '../features/organizations/useOrganization'
import { getSession, subscribeSession } from '../services/session'
import BudgetHistory from '../features/budgets/BudgetHistory'
import { BudgetForm, EntryForm, FinancialStatusForm, type StatusAction } from '../features/budgets/FinanceForms'
import { formatMoney } from '../features/budgets/formSchemas'
import { canReadFinance } from '../features/budgets/policy'
import { useFinanceData } from '../features/budgets/queries'
import { useFinanceWriteAccess } from '../features/budgets/useFinanceMutation'
import type { Budget, FinancialEntry, FinancialTotals } from '../features/budgets/types'

type Editor = { type: 'budget'; budget?: Budget } | { type: 'entry'; entry?: FinancialEntry } | { type: 'status'; change: StatusAction } | { type: 'history'; budget: Budget }
function Totals({ totals, row = false }: { totals: FinancialTotals; row?: boolean }) {
  return <><dl className={row ? 'currency-values' : 'grid grid-cols-2 gap-x-3 gap-y-2 text-sm sm:grid-cols-3'}>
    {[
      ['Planned spending', totals.planned_amount], ['Actual expenses', totals.spent], ['Remaining budget', totals.remaining],
      ['Recorded income', totals.income], ['Net cash', totals.net],
    ].map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs leading-5 text-muted">{label}</dt><dd className={`mt-1 break-words font-semibold tabular-nums ${value.startsWith('-') ? 'text-danger' : 'text-ink'}`}>{formatMoney(value, totals.currency)}</dd></div>)}
  </dl><SpendingMeter totals={totals} /></>
}

export default function BudgetsPage() {
  const scope = useOrganization()
  const session = useSyncExternalStore(subscribeSession, getSession)
  if (scope.isLoading) return <LoadingState label="Loading financial permissions…" />
  if (scope.error) return <ErrorState error={scope.error} onRetry={scope.retry} />
  if (!scope.organization || !canReadFinance(scope.membership?.role, scope.membership?.status ?? '')) return <>
    <PageHeader title="Financial access restricted" description="Financial records are available to active Owners, Treasurers and Admins. Contact your organization's Owner if you need access." />
  </>
  return <BudgetWorkspace key={`${scope.organization.id}:${session.version}`} organizationId={scope.organization.id} />
}

function BudgetWorkspace({ organizationId }: { organizationId: string }) {
  const data = useFinanceData(organizationId)
  const canWrite = useFinanceWriteAccess(organizationId)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [message, setMessage] = useState('')
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState('')
  const [status, setStatus] = useState('')
  const [budgetFilter, setBudgetFilter] = useState('')
  const [eventFilter, setEventFilter] = useState('')
  const [budgetStatus, setBudgetStatus] = useState('')
  const [visibleRecords, setVisibleRecords] = useState(50)
  const queries = [data.budgets, data.entries, data.summary, data.events]
  const error = queries.find(query => query.error)?.error
  const pending = queries.some(query => query.isPending)
  const budgets = data.budgets.data ?? []
  const entries = data.entries.data ?? []
  const events = data.events.data ?? []
  const shownBudgets = budgets.filter(budget => !budgetStatus || (budgetStatus === 'archived') === budget.archived)
  const filtered = entries.filter(entry => (!kind || entry.kind === kind) && (!status || entry.status === status) && (!budgetFilter || entry.budget_id === budgetFilter) && (!eventFilter || (eventFilter === 'general' ? !entry.event_id : entry.event_id === eventFilter)) && (!search.trim() || `${entry.description} ${entry.category}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())))
  const knownEventIds = new Set(events.map(event => event.id))
  const missingEvents = [...new Set(budgets.flatMap(budget => budget.event_id && !knownEventIds.has(budget.event_id) ? [budget.event_id] : []))]
  const eventName = (id: string | null) => id ? events.find(event => event.id === id)?.title ?? `Event ${id} (unavailable)` : 'General organization activity'
  const refresh = () => { queries.forEach(query => { void query.refetch() }) }
  const edit = (value: Editor) => { setMessage(''); setEditor(value) }
  const saved = (value: string) => { setEditor(null); setMessage(value) }
  const resetFilters = () => { setSearch(''); setKind(''); setStatus(''); setBudgetFilter(''); setEventFilter(''); setVisibleRecords(50) }
  return <div className="min-w-0 space-y-6">
    <PageHeader eyebrow="Organization finances" title="Budget management" description="Plan event and general activity budgets, record income and expenses, and retain a clear history of every change." action={<div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={refresh} disabled={queries.some(query => query.isFetching)}><RefreshCw size={16} aria-hidden="true" />Refresh finances</Button>{canWrite && <Button onClick={() => edit({ type: 'budget' })} disabled={pending || !!error}><Plus size={16} aria-hidden="true" />Create budget</Button>}</div>} />
    {!canWrite && <p className="rounded-xl border border-info bg-info-soft p-4 text-sm text-info">Read-only financial access. Owners and Treasurers can create budgets and change financial records.</p>}
    {message && <p role="status" className="rounded-xl bg-tint p-4 text-sm text-accent">{message}</p>}
    {error && <ErrorState error={error} onRetry={refresh} title="Unable to load complete financial records" />}
    {/* Keep an open editor mounted through read failures so an uncertain save
        retains its entered values and operation ID for a safe retry. */}
    {editor?.type === 'budget' && canWrite && <BudgetForm key={`budget:${editor.budget?.id ?? 'new'}`} organizationId={organizationId} budget={editor.budget} events={events} onClose={() => setEditor(null)} onSaved={saved} />}
    {editor?.type === 'entry' && canWrite && <EntryForm key={`entry:${editor.entry?.id ?? 'new'}`} organizationId={organizationId} entry={editor.entry} budgets={budgets} selectedBudgetId={budgetFilter && budgets.some(budget => budget.id === budgetFilter && !budget.archived) ? budgetFilter : undefined} onClose={() => setEditor(null)} onSaved={saved} />}
    {editor?.type === 'status' && canWrite && <FinancialStatusForm key={`status:${editor.change.action}:${editor.change.action === 'void' ? editor.change.entry.id : editor.change.budget.id}`} organizationId={organizationId} change={editor.change} onClose={() => setEditor(null)} onSaved={saved} />}
    {editor?.type === 'history' && <BudgetHistory key={editor.budget.id} organizationId={organizationId} budget={editor.budget} onClose={() => setEditor(null)} />}
    {pending && !error ? <LoadingState label="Loading budgets and financial records…" /> : !error && <>
      <section aria-labelledby="finance-summary-title" className="space-y-4"><div><h2 id="finance-summary-title" className="text-xl font-semibold">Financial summary by currency</h2><p className="mt-2 max-w-4xl text-sm leading-6 text-muted">Totals include active and archived budgets, and exclude voided records. Each record belongs to exactly one budget. Remaining budget = planned spending − expenses. Net cash = income − expenses. Currencies are never combined.</p></div>
        {!data.summary.data?.length ? <Card><EmptyState title="No financial totals yet" description="Create an event budget or a general organization budget to begin." /></Card> : <Card className="px-4">{data.summary.data.map(totals =>
          <section className="currency-line" aria-label={`${totals.currency} financial totals`} key={totals.currency}>
            <h3 className="font-semibold text-accent">{totals.currency}</h3><Totals totals={totals} row />
          </section>)}</Card>}
      </section>
      <section aria-labelledby="budgets-title" className="space-y-4"><div className="flex flex-wrap items-end justify-between gap-4"><h2 id="budgets-title" className="text-xl font-semibold">Budgets <span className="text-sm font-normal text-muted">({shownBudgets.length})</span></h2><Field label="Budget status" htmlFor="budget-status"><select id="budget-status" className={inputClassName} value={budgetStatus} onChange={event => setBudgetStatus(event.target.value)}><option value="">All budgets</option><option value="active">Active budgets</option><option value="archived">Archived budgets</option></select></Field></div>
        {!shownBudgets.length ? <Card><EmptyState title="No budgets to display" description="Create a budget or change the status filter." /></Card> : <div className="grid min-w-0 gap-4 xl:grid-cols-2">{shownBudgets.map(budget => <Card key={budget.id} className={`min-w-0 p-5 ${budgetFilter === budget.id ? 'ring-2 ring-accent' : ''}`}><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h3 className="break-words text-lg font-semibold">{budget.name}</h3><p className="mt-1 break-words text-xs leading-5 text-muted">{eventName(budget.event_id)}</p></div><span className="rounded-full bg-hover px-2.5 py-1 text-xs text-body">{budget.archived ? 'Archived' : 'Active'}</span></div><div className="mt-5"><Totals totals={budget} /></div>{budget.remaining.startsWith('-') && <p className="mt-3 text-sm font-medium text-danger">Expenses exceed the planned budget.</p>}<div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4"><Button variant="secondary" aria-label={`Open budget ${budget.name}`} onClick={() => { setBudgetFilter(budget.id); setVisibleRecords(50) }}>View records</Button><Button variant="ghost" aria-label={`View history ${budget.name}`} onClick={() => edit({ type: 'history', budget })}>History</Button>{canWrite && <>{!budget.archived && <Button variant="ghost" aria-label={`Edit budget ${budget.name}`} onClick={() => edit({ type: 'budget', budget })}>Edit</Button>}<Button variant="ghost" aria-label={`${budget.archived ? 'Restore' : 'Archive'} budget ${budget.name}`} onClick={() => edit({ type: 'status', change: { action: budget.archived ? 'restore' : 'archive', budget } })}>{budget.archived ? 'Restore' : 'Archive'}</Button></>}</div></Card>)}</div>}
      </section>
      <section aria-labelledby="financial-records-title" className="min-w-0 space-y-4"><div className="flex flex-wrap items-center justify-between gap-4"><h2 id="financial-records-title" className="text-xl font-semibold">Financial records</h2>{canWrite && <Button onClick={() => edit({ type: 'entry' })} disabled={!budgets.some(budget => !budget.archived)}><Plus size={16} aria-hidden="true" />Record income or expense</Button>}</div>
        <Card className="p-5"><div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Field label="Search financial records" htmlFor="financial-search"><input id="financial-search" className={inputClassName} value={search} placeholder="Description or category" onChange={event => { setSearch(event.target.value); setVisibleRecords(50) }} /></Field>
          <Field label="Record type" htmlFor="financial-kind"><select id="financial-kind" className={inputClassName} value={kind} onChange={event => { setKind(event.target.value); setVisibleRecords(50) }}><option value="">Income and expenses</option><option value="expense">Expenses</option><option value="income">Income</option></select></Field>
          <Field label="Record status" htmlFor="financial-status"><select id="financial-status" className={inputClassName} value={status} onChange={event => { setStatus(event.target.value); setVisibleRecords(50) }}><option value="">Posted and voided</option><option value="posted">Posted</option><option value="void">Voided</option></select></Field>
          <Field label="Budget filter" htmlFor="financial-budget"><select id="financial-budget" className={inputClassName} value={budgetFilter} onChange={event => { setBudgetFilter(event.target.value); setVisibleRecords(50) }}><option value="">All budgets</option>{budgets.map(budget => <option key={budget.id} value={budget.id}>{budget.name} ({budget.currency}){budget.archived ? ' · Archived' : ''}</option>)}</select></Field>
          <Field label="Event filter" htmlFor="financial-event"><select id="financial-event" className={inputClassName} value={eventFilter} onChange={event => { setEventFilter(event.target.value); setVisibleRecords(50) }}><option value="">All events and general activity</option><option value="general">General organization activity</option>{events.map(event => <option key={event.id} value={event.id}>{event.title}</option>)}{missingEvents.map(id => <option key={id} value={id}>{eventName(id)}</option>)}</select></Field>
          <div className="flex items-end"><Button variant="secondary" onClick={resetFilters}>Clear filters</Button></div>
        </div><p className="mt-4 text-xs text-muted">{filtered.length} matching records of {entries.length} total. Filters do not change the financial summary.</p></Card>
        <Card className="min-w-0 overflow-hidden">{!filtered.length ? <EmptyState title="No matching financial records" description="Record income or expenses, or adjust your filters." /> : <><div className="max-w-full overflow-x-auto" tabIndex={0} role="region" aria-label="Financial records table"><table className="w-full min-w-[800px] text-left text-sm"><thead className="bg-subtle text-xs text-body"><tr>{['Date', 'Description / category', 'Budget / event', 'Type', 'Amount', 'Status', 'Actions'].map(label => <th key={label} scope="col" className="px-4 py-3 font-semibold">{label}</th>)}</tr></thead><tbody className="divide-y divide-line">{filtered.slice(0, visibleRecords).map(entry => <tr key={entry.id}><td className="whitespace-nowrap px-4 py-2.5 align-top">{entry.occurred_on}</td><td className="max-w-72 px-4 py-2.5 align-top"><p className="break-words font-medium">{entry.description}</p><p className="mt-1 break-words text-xs text-muted">{entry.category}</p></td><td className="max-w-64 px-4 py-2.5 align-top"><p className="break-words">{budgets.find(budget => budget.id === entry.budget_id)?.name ?? entry.budget_id}</p><p className="mt-1 break-words text-xs text-muted">{eventName(entry.event_id)}</p></td><td className="px-4 py-2.5 align-top capitalize">{entry.kind}</td><td className="whitespace-nowrap px-4 py-2.5 align-top font-medium tabular-nums">{formatMoney(entry.amount, entry.currency)}</td><td className="px-4 py-2.5 align-top capitalize">{entry.status === 'void' ? 'Voided' : 'Posted'}</td><td className="px-4 py-2.5 align-top">{canWrite && entry.status === 'posted' && budgets.some(budget => budget.id === entry.budget_id && !budget.archived) ? <div className="flex gap-1"><Button variant="ghost" aria-label={`Edit record ${entry.description}`} onClick={() => edit({ type: 'entry', entry })}>Edit</Button><Button variant="ghost" aria-label={`Void record ${entry.description}`} onClick={() => edit({ type: 'status', change: { action: 'void', entry } })}>Void</Button></div> : <span className="text-xs text-muted">Read only</span>}</td></tr>)}</tbody></table></div>{filtered.length > visibleRecords && <div className="p-4"><Button variant="secondary" onClick={() => setVisibleRecords(value => value + 50)}>Show more records</Button></div>}</>}</Card>
      </section>
    </>}
  </div>
}
