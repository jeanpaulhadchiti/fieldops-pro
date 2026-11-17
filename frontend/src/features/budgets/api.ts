import { apiRequest } from '../../services/api'
import { getSession } from '../../services/session'
import type { EventRecord } from '../../types/api'
import type { Budget, BudgetCreate, BudgetUpdate, ChangeControl, EntryCreate, EntryUpdate, FinancialAudit, FinancialEntry, FinancialTotals } from './types'

const base = '/api/v1/finance'
const scopedPath = (resource: string, organizationId: string) => `${base}/${resource}?${new URLSearchParams({ organization_id: organizationId })}`
async function allPages<T extends { id: string; organization_id: string; budget_id?: string }>(resource: string, organizationId: string, signal?: AbortSignal, budgetId?: string): Promise<T[]> {
  const version = getSession().version
  const records = new Map<string, T>()
  for (let offset = 0; ; offset += 100) {
    signal?.throwIfAborted()
    if (getSession().version !== version) throw new Error('Your session changed. Reload budgets.')
    const page = await apiRequest<T[]>(`${scopedPath(resource, organizationId)}&limit=100&offset=${offset}`, { signal })
    signal?.throwIfAborted()
    if (getSession().version !== version) throw new Error('Your session changed. Reload budgets.')
    if (!Array.isArray(page) || page.length > 100 || page.some(row => row.organization_id !== organizationId || (budgetId && row.budget_id !== budgetId))) throw new Error('The financial response did not match this workspace or budget. Reload budgets.')
    page.forEach(row => records.set(row.id, row))
    if (page.length < 100) return [...records.values()]
  }
}
export const getBudgets = (organizationId: string, signal?: AbortSignal) => allPages<Budget>('budgets', organizationId, signal)
export const getEntries = (organizationId: string, signal?: AbortSignal) => allPages<FinancialEntry>('entries', organizationId, signal)
export const getHistory = (organizationId: string, budgetId: string, signal?: AbortSignal) => allPages<FinancialAudit>(`budgets/${encodeURIComponent(budgetId)}/history`, organizationId, signal, budgetId)
export async function getSummary(organizationId: string, signal?: AbortSignal) {
  const version = getSession().version
  const result = await apiRequest<FinancialTotals[]>(scopedPath('summary', organizationId), { signal })
  signal?.throwIfAborted()
  if (getSession().version !== version) throw new Error('Your session changed. Reload budgets.')
  if (!Array.isArray(result)) throw new Error('The financial summary could not be read. Reload budgets.')
  return result
}
export async function getBudgetEvents(organizationId: string, signal?: AbortSignal) {
  const version = getSession().version
  const records = new Map<string, EventRecord>()
  for (let page = 1; ; page++) {
    signal?.throwIfAborted()
    if (getSession().version !== version) throw new Error('Your session changed. Reload events.')
    const rows = await apiRequest<EventRecord[]>(`/api/v1/events?${new URLSearchParams({ organization_id: organizationId, page: String(page), page_size: '100' })}`, { signal })
    signal?.throwIfAborted()
    if (getSession().version !== version) throw new Error('Your session changed. Reload events.')
    if (!Array.isArray(rows) || rows.some(row => row.organization_id !== organizationId)) throw new Error('The events did not match this workspace.')
    rows.forEach(row => records.set(row.id, row))
    if (rows.length < 100) return [...records.values()]
  }
}
export const createBudget = (body: BudgetCreate) => apiRequest<Budget>(`${base}/budgets`, { method: 'POST', body })
export const updateBudget = (id: string, organizationId: string, body: BudgetUpdate) => apiRequest<Budget>(scopedPath(`budgets/${encodeURIComponent(id)}`, organizationId), { method: 'PATCH', body })
export const changeBudgetStatus = (id: string, organizationId: string, action: 'archive' | 'restore', body: ChangeControl) => apiRequest<Budget>(scopedPath(`budgets/${encodeURIComponent(id)}/${action}`, organizationId), { method: 'POST', body })
export const createEntry = (body: EntryCreate) => apiRequest<FinancialEntry>(`${base}/entries`, { method: 'POST', body })
export const updateEntry = (id: string, organizationId: string, body: EntryUpdate) => apiRequest<FinancialEntry>(scopedPath(`entries/${encodeURIComponent(id)}`, organizationId), { method: 'PATCH', body })
export const voidEntry = (id: string, organizationId: string, body: ChangeControl) => apiRequest<FinancialEntry>(scopedPath(`entries/${encodeURIComponent(id)}/void`, organizationId), { method: 'POST', body })
