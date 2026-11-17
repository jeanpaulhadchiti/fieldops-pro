import { useRef } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button, Card, Field } from '../../components/ui'
import { inputClassName } from '../../components/ui/styles'
import { getErrorMessage } from '../../services/api'
import type { EventRecord } from '../../types/api'
import { changeBudgetStatus, createBudget, createEntry, updateBudget, updateEntry, voidEntry } from './api'
import { budgetFormSchema, createOperationTracker, entryFormSchema, formatMoney, reasonSchema } from './formSchemas'
import { currencies, type Budget, type FinancialEntry } from './types'
import { useFinanceMutation, useFinanceWriteAccess } from './useFinanceMutation'
import { useFinancePanelFocus } from './useFinancePanelFocus'

function SaveError({ error }: { error: unknown }) {
  return error ? <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-800">{getErrorMessage(error)} Retry unchanged values to safely repeat the same operation. If the record changed, close this editor and reopen the refreshed record.</p> : null
}
const reasonField = z.object({ reason: reasonSchema })
interface FormProps { organizationId: string; onClose: () => void; onSaved: (message: string) => void }

export function BudgetForm({ organizationId, budget, events, onClose, onSaved }: FormProps & { budget?: Budget; events: EventRecord[] }) {
  const heading = useFinancePanelFocus()
  const canWrite = useFinanceWriteAccess(organizationId)
  const operation = useRef(createOperationTracker())
  const schema = budgetFormSchema.extend({ reason: budget ? reasonSchema : z.string() })
  type Values = z.infer<typeof schema>
  const { register, handleSubmit, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: {
    name: budget?.name ?? '', event_id: budget?.event_id ?? '', currency: budget?.currency ?? 'USD', planned_amount: budget?.planned_amount ?? '', reason: '',
  } })
  const save = useFinanceMutation({ organizationId, mutationFn: (values: Values) => {
    if (budget) {
      const body = { name: values.name, planned_amount: values.planned_amount, reason: values.reason, expected_version: budget.version }
      return updateBudget(budget.id, organizationId, { ...body, operation_id: operation.current(body) })
    }
    const body = { organization_id: organizationId, name: values.name, event_id: values.event_id || null, currency: values.currency, planned_amount: values.planned_amount }
    return createBudget({ ...body, operation_id: operation.current(body) })
  }, onSuccess: () => onSaved('Budget saved.') })
  return <Card className="p-5 sm:p-6"><h2 ref={heading} tabIndex={-1} className="text-xl font-semibold outline-none">{budget ? 'Edit budget' : 'Create budget'}</h2>
    <p className="mt-2 text-sm leading-6 text-slate-500">A budget covers either one event or general organization activity. Its event and currency cannot change after creation.</p>
    <form noValidate onSubmit={handleSubmit(values => save.mutate(values))} className="mt-5 space-y-5">
      <SaveError error={save.error} />
      <fieldset disabled={save.isPending || !canWrite} className="grid min-w-0 gap-5 sm:grid-cols-2"><legend className="sr-only">Budget details</legend>
        <Field label="Budget name" htmlFor="budget-name" error={errors.name?.message}><input id="budget-name" className={inputClassName} maxLength={150} aria-invalid={!!errors.name} aria-describedby={errors.name ? 'budget-name-error' : undefined} {...register('name')} /></Field>
        <Field label="Planned amount" htmlFor="budget-amount" error={errors.planned_amount?.message}><input id="budget-amount" inputMode="decimal" className={inputClassName} aria-invalid={!!errors.planned_amount} aria-describedby={errors.planned_amount ? 'budget-amount-error' : undefined} {...register('planned_amount')} /></Field>
        {budget ? <><input type="hidden" {...register('event_id')} /><input type="hidden" {...register('currency')} /><p className="text-sm text-slate-600 sm:col-span-2">{budget.currency} · {budget.event_id ? events.find(event => event.id === budget.event_id)?.title ?? `Event ${budget.event_id} (unavailable)` : 'General organization activity'}</p></> : <>
          <Field label="Event" htmlFor="budget-event" error={errors.event_id?.message}><select id="budget-event" className={inputClassName} {...register('event_id')}><option value="">General organization activity</option>{events.map(event => <option key={event.id} value={event.id}>{event.title}</option>)}</select></Field>
          <Field label="Currency" htmlFor="budget-currency" error={errors.currency?.message}><select id="budget-currency" className={inputClassName} {...register('currency')}>{currencies.map(currency => <option key={currency}>{currency}</option>)}</select></Field>
        </>}
        {budget && <div className="sm:col-span-2"><Field label="Reason for change" htmlFor="budget-reason" error={errors.reason?.message}><textarea id="budget-reason" maxLength={500} className={inputClassName} aria-invalid={!!errors.reason} aria-describedby={errors.reason ? 'budget-reason-error' : undefined} {...register('reason')} /></Field></div>}
      </fieldset>
      <div className="flex flex-wrap justify-end gap-3"><Button variant="ghost" onClick={onClose} disabled={save.isPending}>Cancel</Button><Button type="submit" busy={save.isPending} disabled={!canWrite}>Save budget</Button></div>
    </form>
  </Card>
}

export function EntryForm({ organizationId, entry, budgets, selectedBudgetId, onClose, onSaved }: FormProps & { entry?: FinancialEntry; budgets: Budget[]; selectedBudgetId?: string }) {
  const heading = useFinancePanelFocus()
  const canWrite = useFinanceWriteAccess(organizationId)
  const operation = useRef(createOperationTracker())
  const schema = entryFormSchema.extend({ reason: entry ? reasonSchema : z.string() })
  type Values = z.infer<typeof schema>
  const { register, handleSubmit, control, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: {
    budget_id: entry?.budget_id ?? selectedBudgetId ?? '', kind: entry?.kind ?? 'expense', category: entry?.category ?? '', description: entry?.description ?? '', amount: entry?.amount ?? '', occurred_on: entry?.occurred_on ?? new Date().toLocaleDateString('en-CA'), reason: '',
  } })
  const budgetId = useWatch({ control, name: 'budget_id' })
  const selected = budgets.find(budget => budget.id === budgetId)
  const save = useFinanceMutation({ organizationId, mutationFn: (values: Values) => {
    if (!budgets.some(budget => budget.id === values.budget_id && !budget.archived)) throw new Error('Choose an active budget. Restore archived budgets before changing their records.')
    const fields = { category: values.category, description: values.description, amount: values.amount, occurred_on: values.occurred_on }
    if (entry) {
      const body = { ...fields, reason: values.reason, expected_version: entry.version }
      return updateEntry(entry.id, organizationId, { ...body, operation_id: operation.current(body) })
    }
    const body = { ...fields, organization_id: organizationId, budget_id: values.budget_id, kind: values.kind }
    return createEntry({ ...body, operation_id: operation.current(body) })
  }, onSuccess: () => onSaved('Financial record saved.') })
  return <Card className="p-5 sm:p-6"><h2 ref={heading} tabIndex={-1} className="text-xl font-semibold outline-none">{entry ? 'Edit financial record' : 'Record income or expense'}</h2>
    <p className="mt-2 text-sm leading-6 text-slate-500">The budget determines the event and currency. Income is tracked separately; it does not increase the planned spending allowance.</p>
    <form noValidate onSubmit={handleSubmit(values => save.mutate(values))} className="mt-5 space-y-5">
      <SaveError error={save.error} />
      <fieldset disabled={save.isPending || !canWrite} className="grid min-w-0 gap-5 sm:grid-cols-2"><legend className="sr-only">Financial record details</legend>
        {entry ? <><input type="hidden" {...register('budget_id')} /><input type="hidden" {...register('kind')} /><p className="text-sm text-slate-600 sm:col-span-2">{selected?.name ?? entry.budget_id} · {entry.kind} · {entry.currency}</p></> : <>
          <Field label="Budget" htmlFor="entry-budget" error={errors.budget_id?.message}><select id="entry-budget" className={inputClassName} aria-invalid={!!errors.budget_id} aria-describedby={errors.budget_id ? 'entry-budget-error' : undefined} {...register('budget_id')}><option value="">Choose a budget</option>{budgets.filter(budget => !budget.archived).map(budget => <option key={budget.id} value={budget.id}>{budget.name} ({budget.currency})</option>)}</select></Field>
          <Field label="Type" htmlFor="entry-kind" error={errors.kind?.message}><select id="entry-kind" className={inputClassName} {...register('kind')}><option value="expense">Expense</option><option value="income">Income</option></select></Field>
        </>}
        <Field label="Description" htmlFor="entry-description" error={errors.description?.message}><input id="entry-description" maxLength={1000} className={inputClassName} aria-invalid={!!errors.description} aria-describedby={errors.description ? 'entry-description-error' : undefined} {...register('description')} /></Field>
        <Field label="Category" htmlFor="entry-category" error={errors.category?.message} hint="Use a consistent label, such as Transport, Supplies or Donations."><input id="entry-category" maxLength={100} className={inputClassName} aria-invalid={!!errors.category} aria-describedby={errors.category ? 'entry-category-error' : 'entry-category-hint'} {...register('category')} /></Field>
        <Field label="Amount" htmlFor="entry-amount" error={errors.amount?.message} hint={selected ? `Currency: ${selected.currency}. Enter at most two decimal places.` : undefined}><input id="entry-amount" inputMode="decimal" className={inputClassName} aria-invalid={!!errors.amount} aria-describedby={errors.amount ? 'entry-amount-error' : 'entry-amount-hint'} {...register('amount')} /></Field>
        <Field label="Record date" htmlFor="entry-date" error={errors.occurred_on?.message}><input id="entry-date" type="date" className={inputClassName} aria-invalid={!!errors.occurred_on} aria-describedby={errors.occurred_on ? 'entry-date-error' : undefined} {...register('occurred_on')} /></Field>
        {entry && <div className="sm:col-span-2"><Field label="Reason for change" htmlFor="entry-reason" error={errors.reason?.message}><textarea id="entry-reason" maxLength={500} className={inputClassName} aria-invalid={!!errors.reason} aria-describedby={errors.reason ? 'entry-reason-error' : undefined} {...register('reason')} /></Field></div>}
      </fieldset>
      <div className="flex flex-wrap justify-end gap-3"><Button variant="ghost" onClick={onClose} disabled={save.isPending}>Cancel</Button><Button type="submit" busy={save.isPending} disabled={!canWrite}>Save record</Button></div>
    </form>
  </Card>
}

export type StatusAction = { action: 'archive' | 'restore'; budget: Budget } | { action: 'void'; entry: FinancialEntry }
export function FinancialStatusForm({ organizationId, change, onClose, onSaved }: FormProps & { change: StatusAction }) {
  const heading = useFinancePanelFocus()
  const canWrite = useFinanceWriteAccess(organizationId)
  const operation = useRef(createOperationTracker())
  const { register, handleSubmit, formState: { errors } } = useForm<{ reason: string }>({ resolver: zodResolver(reasonField), defaultValues: { reason: '' } })
  const save = useFinanceMutation<unknown, { reason: string }>({ organizationId, mutationFn: ({ reason }) => {
    const record = change.action === 'void' ? change.entry : change.budget
    const body = { reason, expected_version: record.version }
    const payload = { ...body, operation_id: operation.current(body) }
    return change.action === 'void' ? voidEntry(record.id, organizationId, payload) : changeBudgetStatus(record.id, organizationId, change.action, payload)
  }, onSuccess: () => onSaved(change.action === 'void' ? 'Financial record voided. Audit history is preserved.' : `Budget ${change.action === 'archive' ? 'archived' : 'restored'}.`) })
  return <Card className="p-5 sm:p-6"><h2 ref={heading} tabIndex={-1} className="text-xl font-semibold capitalize outline-none">{change.action} {change.action === 'void' ? 'financial record' : 'budget'}</h2>
    <p className="mt-2 break-words text-sm leading-6 text-slate-600">{change.action === 'void' ? `${change.entry.description} · ${formatMoney(change.entry.amount, change.entry.currency)}. Voiding removes this record from totals and permanently retains its audit trail.` : `${change.budget.name}. ${change.action === 'archive' ? 'Archiving prevents further records and preserves this budget in financial totals.' : 'Restoring allows financial records again.'}`}</p>
    <form noValidate onSubmit={handleSubmit(values => save.mutate(values))} className="mt-5 space-y-5"><SaveError error={save.error} /><Field label="Reason for change" htmlFor="status-reason" error={errors.reason?.message}><textarea id="status-reason" maxLength={500} className={inputClassName} disabled={save.isPending || !canWrite} aria-invalid={!!errors.reason} aria-describedby={errors.reason ? 'status-reason-error' : undefined} {...register('reason')} /></Field>
      <div className="flex flex-wrap justify-end gap-3"><Button variant="ghost" onClick={onClose} disabled={save.isPending}>Cancel</Button><Button type="submit" variant={change.action === 'restore' ? 'primary' : 'danger'} busy={save.isPending} disabled={!canWrite}>Confirm {change.action}</Button></div>
    </form>
  </Card>
}
