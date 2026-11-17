import { useQueryClient } from '@tanstack/react-query'
import { useScopedMutation } from '../../hooks/useScopedMutation'
import { getSession } from '../../services/session'
import { useOrganization } from '../organizations/useOrganization'
import { canWriteFinance } from './policy'

export function useFinanceWriteAccess(organizationId: string) {
  const scope = useOrganization()
  return !scope.isLoading && !scope.error && scope.organization?.id === organizationId && !scope.organization.archived_at && canWriteFinance(scope.membership?.role, scope.membership?.status ?? '')
}
export function useFinanceMutation<TData, TVariables>({ organizationId, mutationFn, onSuccess }: {
  organizationId: string
  mutationFn: (variables: TVariables) => Promise<TData>
  onSuccess?: (data: TData, variables: TVariables) => void | Promise<void>
}) {
  const canWrite = useFinanceWriteAccess(organizationId)
  const queryClient = useQueryClient()
  return useScopedMutation({
    mutationFn: async (variables: TVariables) => {
      if (!canWrite) throw new Error('Financial changes require an active Owner or Treasurer in the selected active workspace.')
      const version = getSession().version
      try { return await mutationFn(variables) } finally {
        if (getSession().version === version) {
          const filters = { predicate: (query: { queryKey: readonly unknown[] }) => query.queryKey[0] === 'finance' && query.queryKey[2] === organizationId }
          await queryClient.cancelQueries(filters)
          if (getSession().version === version) await queryClient.invalidateQueries(filters)
        }
      }
    },
    onSuccess,
  })
}
