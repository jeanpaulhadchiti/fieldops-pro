import { useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getSession, subscribeSession } from '../../services/session'
import { getBudgetEvents, getBudgets, getEntries, getHistory, getSummary } from './api'

export function useFinanceData(organizationId: string | undefined) {
  const session = useSyncExternalStore(subscribeSession, getSession)
  const enabled = Boolean(organizationId && session.token)
  const budgets = useQuery({ queryKey: ['finance', 'budgets', organizationId, session.version], enabled, queryFn: ({ signal }) => getBudgets(organizationId!, signal) })
  const entries = useQuery({ queryKey: ['finance', 'entries', organizationId, session.version], enabled, queryFn: ({ signal }) => getEntries(organizationId!, signal) })
  const summary = useFinanceSummary(organizationId)
  const events = useQuery({ queryKey: ['finance', 'events', organizationId, session.version], enabled, queryFn: ({ signal }) => getBudgetEvents(organizationId!, signal) })
  return { budgets, entries, summary, events }
}

export function useFinanceSummary(organizationId: string | undefined) {
  const session = useSyncExternalStore(subscribeSession, getSession)
  return useQuery({
    queryKey: ['finance', 'summary', organizationId, session.version],
    enabled: Boolean(organizationId && session.token),
    queryFn: ({ signal }) => getSummary(organizationId!, signal),
  })
}
export function useBudgetHistory(organizationId: string, budgetId: string) {
  const session = useSyncExternalStore(subscribeSession, getSession)
  return useQuery({ queryKey: ['finance', 'history', organizationId, session.version, budgetId], enabled: Boolean(organizationId && budgetId && session.token), queryFn: ({ signal }) => getHistory(organizationId, budgetId, signal) })
}
