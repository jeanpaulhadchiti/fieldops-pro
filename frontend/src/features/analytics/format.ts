const numberFormatter = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })

export const formatCount = (value: number) => numberFormatter.format(value)
export const formatPercentage = (value: number | null) => value === null ? '—' : `${formatCount(value)}%`
export const statusShare = (count: number, total: number) => total > 0 ? 100 * count / total : 0
