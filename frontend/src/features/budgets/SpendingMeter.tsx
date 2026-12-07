import type { FinancialTotals } from './types'

// API totals are fixed two-place decimals. Keep the full precision of sums
// even when they exceed the maximum amount allowed on an individual entry.
export function SpendingMeter({ totals }: { totals: FinancialTotals }) {
  const planned = BigInt(totals.planned_amount.replace('.', ''))
  const spent = BigInt(totals.spent.replace('.', ''))
  const percent = planned > 0n ? spent * 100n / planned : null
  const over = spent > planned
  const label = percent === null
    ? (over ? 'Spending with no planned budget' : 'No planned spending')
    : over ? 'Spending exceeds plan' : (spent > 0n && percent === 0n ? '<1' : percent.toString()) + '% of plan spent'
  const width = percent === null ? (over ? 100 : 0) : Number(percent > 100n ? 100n : percent)
  return <div className="spending-meter">
    <span className={over ? 'text-danger' : 'text-muted'}>{label}</span>
    <div className="meter-track" aria-hidden="true"><i style={{ width: width + '%' }} className={over ? 'bg-destructive' : 'bg-accent'} /></div>
  </div>
}
