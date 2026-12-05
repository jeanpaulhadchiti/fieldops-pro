type EventStatus = 'planned' | 'active' | 'completed' | 'cancelled'

export interface AnalyticsOverview {
  organization_id: string
  as_of: string
  events: {
    operational_total: number
    upcoming: number
    by_status: Record<EventStatus, number>
    schedule: { id: string; title: string; start_at: string; status: 'planned' | 'active' }[]
  }
  participation: {
    participants: number
    active_registrations: number
    attended: number
    attendance_eligible_registrations: number
    attendance_percentage: number | null
  }
  tasks: {
    total: number
    todo: number
    in_progress: number
    done: number
    overdue: number
    completion_percentage: number
    overdue_tasks: { id: string; event_id: string; event_title: string; title: string; due_at: string }[]
  }
  inventory: {
    active_items: number
    low_stock: number
    out_of_stock: number
    warning_count: number
    alerts: { id: string; name: string; unit: string; current_quantity: string; minimum_quantity: string }[]
  }
}
