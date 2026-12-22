import { format, parseISO } from 'date-fns'

export type AnalyticsGroupBy = 'daily' | 'weekly' | 'monthly'

export function defaultGroupByForRange(
  range: 'week' | 'biweek' | 'month' | 'quarter' | 'year' | 'last-year' | 'custom',
  dayCount: number
): AnalyticsGroupBy {
  if (range === 'week' || range === 'biweek') return 'daily'
  if (range === 'month' || range === 'quarter') return 'weekly'
  if (range === 'year' || range === 'last-year') return 'monthly'
  if (dayCount <= 14) return 'daily'
  if (dayCount <= 120) return 'weekly'
  return 'monthly'
}

export function formatPeriodLabel(date: string, groupBy: AnalyticsGroupBy): string {
  const parsed = parseISO(groupBy === 'monthly' ? `${date}-01` : date)
  if (groupBy === 'monthly') return format(parsed, 'MMM yyyy')
  if (groupBy === 'weekly') return `Week of ${format(parsed, 'd MMM yyyy')}`
  return format(parsed, 'd MMM yyyy')
}
