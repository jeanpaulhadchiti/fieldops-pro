export const currencies = ['USD', 'EUR', 'GBP', 'LBP'] as const
export type Currency = typeof currencies[number]

export interface FinancialTotals {
  currency: Currency
  planned_amount: string
  spent: string
  income: string
  remaining: string
  net: string
}
export interface Budget extends FinancialTotals {
  id: string
  organization_id: string
  event_id: string | null
  name: string
  archived: boolean
  version: number
  created_by: string
  created_at: string
  updated_at: string
}
export interface FinancialEntry {
  id: string
  organization_id: string
  budget_id: string
  event_id: string | null
  kind: 'income' | 'expense'
  category: string
  description: string
  amount: string
  occurred_on: string
  currency: Currency
  status: 'posted' | 'void'
  version: number
  created_by: string
  created_at: string
  updated_at: string
}
export interface FinancialAudit {
  id: string
  organization_id: string
  budget_id: string
  entry_id: string | null
  actor_id: string
  sequence_number: number
  action: string
  reason: string
  before: Record<string, unknown> | null
  after: Record<string, unknown>
  created_at: string
}
export interface ChangeControl { operation_id: string; expected_version: number; reason: string }
export interface BudgetCreate { operation_id: string; organization_id: string; name: string; event_id: string | null; currency: Currency; planned_amount: string }
export type BudgetUpdate = ChangeControl & { name: string; planned_amount: string }
export interface EntryCreate { operation_id: string; organization_id: string; budget_id: string; kind: 'income' | 'expense'; category: string; description: string; amount: string; occurred_on: string }
export type EntryUpdate = ChangeControl & Pick<EntryCreate, 'category' | 'description' | 'amount' | 'occurred_on'>
