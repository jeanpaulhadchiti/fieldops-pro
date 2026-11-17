import { z } from 'zod'
import { currencies } from './types'

export const maxMoneyCents = 99999999999999n
export function moneyCents(value: string): bigint | null {
  if (!/^-?\d{1,12}(?:\.\d{1,2})?$/.test(value)) return null
  const negative = value.startsWith('-')
  const [whole, fraction = ''] = value.replace(/^-/, '').split('.')
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
  return negative ? -cents : cents
}
/** Formatting and comparisons never convert financial values to binary floats. */
export function formatMoney(value: string, currency: string) {
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(value)) return `${currency} —`
  const [whole, fraction = ''] = value.split('.')
  return `${currency} ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction.padEnd(2, '0')}`
}
const text = (max: number) => z.string().trim().min(1, 'This field is required.').max(max).refine(value => !value.includes('\0'), 'Invalid text.')
const amount = (positive: boolean) => z.string().trim().refine(value => {
  if (!/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(value)) return false
  const cents = moneyCents(value)
  return cents !== null && cents <= maxMoneyCents && (positive ? cents > 0n : cents >= 0n)
}, `Enter ${positive ? 'a positive amount' : 'zero or a positive amount'} up to 999999999999.99 with at most two decimal places.`)
export const reasonSchema = text(500)
export const budgetFormSchema = z.object({
  name: text(150),
  event_id: z.union([z.literal(''), z.uuid()]),
  currency: z.enum(currencies),
  planned_amount: amount(false),
})
export const entryFormSchema = z.object({
  budget_id: z.uuid('Choose a budget.'),
  kind: z.enum(['income', 'expense']),
  category: text(100),
  description: text(1000),
  amount: amount(true),
  occurred_on: z.iso.date('Enter a valid record date.'),
})
export type BudgetFormValues = z.infer<typeof budgetFormSchema>
export type EntryFormValues = z.infer<typeof entryFormSchema>

/** An unchanged retry keeps its operation ID, including after intermediate errors. */
export function createOperationTracker(newId: () => string = () => crypto.randomUUID()) {
  const operations = new Map<string, string>()
  return (payload: unknown): string => {
    const fingerprint = JSON.stringify(payload)
    const existing = operations.get(fingerprint)
    if (existing) return existing
    const id = newId()
    operations.set(fingerprint, id)
    return id
  }
}
