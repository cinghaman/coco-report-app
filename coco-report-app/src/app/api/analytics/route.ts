import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'
import {
  aggregateFinancialByDate,
  buildOperatingCosts,
  buildPaymentMix,
  emptyFinancialTotals,
  finalizeFinancialTotals,
  sumReportRow,
  type ApprovedReportRow,
  type FinancialPeriodRow,
  type VenueFinancialRow,
} from '@/lib/financial-report'
import { netFromLines } from '@/lib/cash-report'

function toDateOnly(isoOrDate: string): string {
  if (isoOrDate.includes('T')) return isoOrDate.split('T')[0]
  return isoOrDate.slice(0, 10)
}

const REPORT_FIELDS = `
  id, for_date, venue_id, status,
  total_sale_gross, gross_revenue, net_revenue,
  card_1, card_2, cash, flavor, cash_deposits,
  przelew, glovo, uber, wolt, pyszne, bolt,
  total_sale_with_special_payment,
  staff_cost, staff_spent, service_10_percent,
  locker_withdrawal, deposit, drawer, withdrawal
`

export async function POST(request: NextRequest) {
  try {
    const auth = await requireUser(request, ['admin', 'owner'])
    if (!auth.ok) return auth.response
    const { admin, user } = auth

    const { startDate, endDate, venueId } = await request.json()

    if (!startDate || !endDate) {
      return NextResponse.json({ error: 'Start date and end date are required' }, { status: 400 })
    }

    const scopedVenueIds: string[] | null =
      user.role === 'owner' ? null : user.venueIds

    if (scopedVenueIds && scopedVenueIds.length === 0) {
      return NextResponse.json({ error: 'No venues assigned to this account' }, { status: 403 })
    }

    const effectiveVenueId: string | null = venueId || null
    if (effectiveVenueId && scopedVenueIds && !scopedVenueIds.includes(effectiveVenueId)) {
      return NextResponse.json({ error: 'Access denied for this venue' }, { status: 403 })
    }

    const startStr = toDateOnly(startDate)
    const endStr = toDateOnly(endDate)

    const PAGE = 1000
    let offset = 0
    const reports: Array<ApprovedReportRow & { id: string; venue_id: string; status: string }> = []

    for (;;) {
      let q = admin
        .from('daily_reports')
        .select(REPORT_FIELDS)
        .gte('for_date', startStr)
        .lte('for_date', endStr)
        .eq('status', 'approved')
        .order('for_date')
        .order('id')
        .range(offset, offset + PAGE - 1)

      if (effectiveVenueId) {
        q = q.eq('venue_id', effectiveVenueId)
      } else if (scopedVenueIds) {
        q = q.in('venue_id', scopedVenueIds)
      }

      const { data, error } = await q
      if (error) throw error
      if (!data?.length) break
      reports.push(...(data as typeof reports))
      if (data.length < PAGE) break
      offset += PAGE
    }

    const reportIds = reports.map((r) => r.id)
    const extrasByReport = new Map<
      string,
      { serviceKwotowy: number; representacja1: number }
    >()

    for (const id of reportIds) {
      extrasByReport.set(id, { serviceKwotowy: 0, representacja1: 0 })
    }

    const loadExtras = async (
      table: 'report_service_kwotowy' | 'report_representacja_1',
      field: 'serviceKwotowy' | 'representacja1'
    ) => {
      if (!reportIds.length) return
      const CHUNK = 200
      for (let i = 0; i < reportIds.length; i += CHUNK) {
        const chunk = reportIds.slice(i, i + CHUNK)
        const { data, error } = await admin
          .from(table)
          .select('report_id, amount')
          .in('report_id', chunk)
        if (error) throw error
        for (const row of data ?? []) {
          const entry = extrasByReport.get(row.report_id)
          if (entry) entry[field] += Number(row.amount) || 0
        }
      }
    }

    await Promise.all([
      loadExtras('report_service_kwotowy', 'serviceKwotowy'),
      loadExtras('report_representacja_1', 'representacja1'),
    ])

    const { data: venues } = await admin
      .from('venues')
      .select('id, name')
      .eq('is_active', true)

    const venueNames = new Map((venues ?? []).map((v) => [v.id, v.name]))

    const summary = emptyFinancialTotals()
    const byDate = new Map<string, ReturnType<typeof emptyFinancialTotals>>()
    const byVenue = new Map<string, ReturnType<typeof emptyFinancialTotals>>()

    for (const report of reports) {
      const extras = extrasByReport.get(report.id)
      sumReportRow(summary, report, extras)
      sumReportRow(
        byDate.get(report.for_date.slice(0, 10)) ?? (() => {
          const t = emptyFinancialTotals()
          byDate.set(report.for_date.slice(0, 10), t)
          return t
        })(),
        report,
        extras
      )
      sumReportRow(
        byVenue.get(report.venue_id) ?? (() => {
          const t = emptyFinancialTotals()
          byVenue.set(report.venue_id, t)
          return t
        })(),
        report,
        extras
      )
    }

    finalizeFinancialTotals(summary)

    const dailyFinancial: FinancialPeriodRow[] = Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, totals]) => ({
        date,
        ...finalizeFinancialTotals({ ...totals }),
      }))

    const toDateTotals = (r: FinancialPeriodRow) => {
      const { date, ...totals } = r
      return { date, totals }
    }

    const weeklyFinancial = aggregateFinancialByDate(
      dailyFinancial.map(toDateTotals),
      'weekly'
    )
    const monthlyFinancial = aggregateFinancialByDate(
      dailyFinancial.map(toDateTotals),
      'monthly'
    )

    const venueFinancial: VenueFinancialRow[] = Array.from(byVenue.entries())
      .map(([venueIdKey, totals]) => ({
        venueId: venueIdKey,
        venueName: venueNames.get(venueIdKey) ?? 'Unknown venue',
        ...finalizeFinancialTotals({ ...totals }),
      }))
      .sort((a, b) => a.venueName.localeCompare(b.venueName))

    if (!effectiveVenueId) {
      const visibleVenues =
        scopedVenueIds != null
          ? (venues ?? []).filter((v) => scopedVenueIds.includes(v.id))
          : (venues ?? [])
      for (const v of visibleVenues) {
        if (!byVenue.has(v.id)) {
          venueFinancial.push({
            venueId: v.id,
            venueName: v.name,
            ...emptyFinancialTotals(),
          })
        }
      }
      venueFinancial.sort((a, b) => a.venueName.localeCompare(b.venueName))
    }

    let totalReportsQuery = admin
      .from('daily_reports')
      .select('*', { count: 'exact', head: true })
      .gte('for_date', startStr)
      .lte('for_date', endStr)
    if (effectiveVenueId) {
      totalReportsQuery = totalReportsQuery.eq('venue_id', effectiveVenueId)
    } else if (scopedVenueIds) {
      totalReportsQuery = totalReportsQuery.in('venue_id', scopedVenueIds)
    }
    const { count: totalReports } = await totalReportsQuery

    let pendingReportsQuery = admin
      .from('daily_reports')
      .select('*', { count: 'exact', head: true })
      .gte('for_date', startStr)
      .lte('for_date', endStr)
      .in('status', ['draft', 'submitted'])
    if (effectiveVenueId) {
      pendingReportsQuery = pendingReportsQuery.eq('venue_id', effectiveVenueId)
    } else if (scopedVenueIds) {
      pendingReportsQuery = pendingReportsQuery.in('venue_id', scopedVenueIds)
    }
    const { count: pendingReports } = await pendingReportsQuery

    const cashReportSummary = {
      reportCount: 0,
      totalOpening: 0,
      totalClosing: 0,
      totalIncome: 0,
      totalExpense: 0,
      netMovement: 0,
    }

    // Lines are fetched inside their report: a flat query over all lines would be
    // cut off at the API's 1,000-row limit and give wrong totals without an error.
    for (let from = 0; ; from += PAGE) {
      let cashQuery = admin
        .from('cash_reports')
        .select('id, cash_from_previous_day, cash_report_lines(income, expense)')
        .gte('for_date', startStr)
        .lte('for_date', endStr)
        .order('id')
        .range(from, from + PAGE - 1)
      if (effectiveVenueId) {
        cashQuery = cashQuery.eq('venue_id', effectiveVenueId)
      } else if (scopedVenueIds) {
        cashQuery = cashQuery.in('venue_id', scopedVenueIds)
      }
      const { data: cashReports, error: cashError } = await cashQuery
      if (cashError) throw cashError

      for (const report of cashReports ?? []) {
        const opening = Number(report.cash_from_previous_day) || 0
        cashReportSummary.reportCount += 1
        cashReportSummary.totalOpening += opening
        cashReportSummary.totalClosing += opening + netFromLines(report.cash_report_lines)
        for (const line of report.cash_report_lines) {
          cashReportSummary.totalIncome += Number(line.income) || 0
          cashReportSummary.totalExpense += Number(line.expense) || 0
        }
      }
      if ((cashReports?.length ?? 0) < PAGE) break
    }
    cashReportSummary.netMovement =
      cashReportSummary.totalIncome - cashReportSummary.totalExpense

    const activeDays = dailyFinancial.filter((d) => d.grossRevenue > 0).length
    const daysWithData = activeDays || 1 // divisor for the averages

    const result = {
      periodStart: startStr,
      periodEnd: endStr,
      daysInRange: dailyFinancial.length,
      daysWithReportData: activeDays,
      totalReports: totalReports ?? 0,
      approvedReports: summary.reportCount,
      pendingReports: pendingReports ?? 0,
      summary: finalizeFinancialTotals(summary),
      paymentMix: buildPaymentMix(summary),
      operatingCosts: buildOperatingCosts(summary),
      averages: {
        grossSales: summary.grossSales / daysWithData,
        grossRevenue: summary.grossRevenue / daysWithData,
        netRevenue: summary.netRevenue / daysWithData,
        todaysCash: summary.todaysCash / daysWithData,
      },
      venueFinancial,
      dailyFinancial,
      weeklyFinancial,
      monthlyFinancial,
      cashReportSummary,
    }

    return NextResponse.json(result)
  } catch (error: unknown) {
    console.error('Error fetching financial report:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to fetch financial report' },
      { status: 500 }
    )
  }
}
