import { useQueryClient } from '@tanstack/react-query'
import { CalendarClock, Pencil } from 'lucide-react'
import { useState } from 'react'
import { Button, Card, StatusBadge } from '../../components/ui'
import { inputClassName } from '../../components/ui/styles'
import { useScopedMutation } from '../../hooks/useScopedMutation'
import { getErrorMessage } from '../../services/api'
import type { Membership } from '../../types/api'
import { useAuth } from '../auth/useAuth'
import { formatEventDate } from '../events/format'
import { useOrganization } from '../organizations/useOrganization'
import { updateTaskStatus } from './api'
import { taskKeys, useTaskAssignments } from './queries'
import TaskAssignments from './TaskAssignments'
import TaskForm from './TaskForm'
import { canChangeTaskStatus, taskLabel, taskStatuses } from './types'
import type { TaskRecord, TaskStatus } from './types'

export default function TaskCard({ task, members, cancelled }: { task: TaskRecord; members: Membership[]; cancelled: boolean }) {
  const { user } = useAuth()
  const { organization, membership, canManageEvents } = useOrganization()
  const [editing, setEditing] = useState(false)
  const [notice, setNotice] = useState('')
  const assignmentsQuery = useTaskAssignments(organization!.id, task.event_id, task.id)
  const queryClient = useQueryClient()
  const canUpdateStatus = canChangeTaskStatus(membership?.role, user?.id, assignmentsQuery.isSuccess ? assignmentsQuery.data : [])
  const statusMutation = useScopedMutation<TaskRecord, TaskStatus>({
    mutationFn: status => {
      if (!canUpdateStatus) throw new Error('You do not have permission to update this task’s status.')
      return updateTaskStatus(task.id, status)
    },
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: taskKeys.event(organization!.id, task.event_id) }); setNotice('Task status updated.') },
  })
  const overdue = !cancelled && task.status !== 'done' && task.due_at && new Date(task.due_at) < new Date()
  const priorityColors = { low: 'bg-hover text-body', medium: 'bg-warning-soft text-warning', high: 'bg-danger-soft text-danger' }

  return <Card className="task-entry min-w-0 p-4">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0"><div className="mb-1 flex flex-wrap gap-2"><StatusBadge status={task.status} /><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${priorityColors[task.priority]}`}>{taskLabel(task.priority)} priority</span></div><h3 className="break-words font-semibold text-ink">{task.title}</h3></div>
      {canManageEvents && !editing && <Button variant="ghost" aria-label={`Edit ${task.title}`} onClick={() => { setNotice(''); setEditing(true) }} className="shrink-0 px-2"><Pencil size={16} aria-hidden="true" /></Button>}
    </div>
    {notice && <p role="status" className="mt-4 rounded-lg border border-accent bg-tint px-3 py-2 text-sm text-accent">{notice}</p>}
    {editing ? <div className="mt-5"><TaskForm task={task} eventId={task.event_id} onSaved={message => { setEditing(false); setNotice(message) }} onCancel={() => setEditing(false)} /></div> : <>
      {task.description && <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-body">{task.description}</p>}
      <p className="mt-2 flex items-start gap-2 text-xs leading-6 text-muted"><CalendarClock size={15} className="mt-1 shrink-0" aria-hidden="true" />{task.due_at ? <span>{overdue ? <strong className="text-warning">Overdue </strong> : 'Due '}<time dateTime={task.due_at}>{formatEventDate(task.due_at)}</time></span> : 'No due date'}</p>
      {canUpdateStatus ? <div className="mt-4">
        <label htmlFor={`task-status-${task.id}`} className="mb-1.5 block text-xs font-semibold text-body">Update status</label>
        <select id={`task-status-${task.id}`} className={inputClassName} value={task.status} disabled={statusMutation.isPending} aria-busy={statusMutation.isPending} onChange={event => statusMutation.mutate(event.target.value as TaskStatus)}>
          {taskStatuses.map(status => <option key={status} value={status}>{taskLabel(status)}</option>)}
        </select>
      </div> : <p className="mt-4 text-xs leading-5 text-muted">{membership?.role === 'Viewer' ? 'Your Viewer role has read-only task access.' : 'Assigned members, Owners, and Admins can update task status.'}</p>}
      {statusMutation.isError && <p role="alert" className="mt-3 rounded-lg border border-danger/30 bg-danger-soft p-3 text-sm leading-6 text-danger">{getErrorMessage(statusMutation.error)}</p>}
    </>}
    <TaskAssignments task={task} members={members} query={assignmentsQuery} onNotice={setNotice} />
  </Card>
}
