'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import VenueCards from '@/components/dashboard/VenueCards'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Notice from '@/components/ui/Notice'
import Pagination from '@/components/ui/Pagination'
import Spinner from '@/components/ui/Spinner'
import TrashIcon from '@/components/ui/TrashIcon'
import { authFetch } from '@/lib/auth-fetch'
import { closingCash } from '@/lib/cash-report'
import { formatPln } from '@/lib/money'
import { statusColor } from '@/lib/report-status'
import { supabase, type DailyReport, type User, type Venue } from '@/lib/supabase'
import { getTodaysCash } from '@/lib/todays-cash'
import {
  canDeleteCashReports,
  canSeeFinancialTotals,
  canUseCashReports,
  filterVenuesForUser,
} from '@/lib/venue-access'

const PAGE_SIZE = 10
const FETCH = 1000

type Kind = 'daily' | 'cash'
type Meta = { kind: Kind; id: string; for_date: string; created_at: string }
type CashRow = {
  id: string
  for_date: string
  venue_id: string
  cash_from_previous_day: number
  cash_report_lines: { income: number; expense: number }[]
}
type ActivityRow =
  | { kind: 'daily'; report: DailyReport & { id: string } }
  | { kind: 'cash'; report: CashRow }

const TABLE = { daily: 'daily_reports', cash: 'cash_reports' } as const
const LINK = { daily: '/reports', cash: '/cash-report' } as const
const API = { daily: '/api/reports', cash: '/api/cash-reports' } as const

const formatDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('pl-PL')

/** Dates and ids only: enough to merge both report types into one ordered list. */
async function loadMeta(kind: Kind, venueIds: string[]): Promise<Meta[]> {
  const rows: Meta[] = []
  for (let from = 0; ; from += FETCH) {
    const { data, error } = await supabase
      .from(TABLE[kind])
      .select('id, for_date, created_at')
      .in('venue_id', venueIds)
      .order('for_date', { ascending: false })
      .order('id')
      .range(from, from + FETCH - 1)
    if (error) throw error
    rows.push(...data.map((row) => ({ kind, ...row })))
    if (data.length < FETCH) return rows
  }
}

async function loadRows(page: Meta[]): Promise<ActivityRow[]> {
  const ids = (kind: Kind) => page.filter((m) => m.kind === kind).map((m) => m.id)
  const [daily, cash] = await Promise.all([
    supabase.from('daily_reports').select('*').in('id', ids('daily')),
    supabase
      .from('cash_reports')
      .select('id, for_date, venue_id, cash_from_previous_day, cash_report_lines(income, expense)')
      .in('id', ids('cash')),
  ])
  if (daily.error || cash.error) throw daily.error ?? cash.error
  const byId = new Map<string, ActivityRow>()
  for (const report of daily.data ?? []) byId.set(report.id, { kind: 'daily', report })
  for (const report of cash.data ?? []) byId.set(report.id, { kind: 'cash', report })
  return page.map((m) => byId.get(m.id)).filter((row) => row !== undefined)
}

export default function DashboardContent({ user }: { user: User }) {
  const [venues, setVenues] = useState<Venue[] | null>(null)
  const [meta, setMeta] = useState<Meta[]>([])
  const [rows, setRows] = useState<ActivityRow[] | null>(null)
  const [page, setPage] = useState(1)
  const [version, setVersion] = useState(0)
  const [error, setError] = useState(false)
  const [toDelete, setToDelete] = useState<ActivityRow | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const showCash = canUseCashReports(user)
  const showTotals = canSeeFinancialTotals(user)
  const canDelete = canDeleteCashReports(user)

  const loadList = useCallback(async () => {
    const { data, error } = await supabase
      .from('venues')
      .select('*')
      .eq('is_active', true)
      .order('name')
    if (error) throw error
    const visible = filterVenuesForUser(user, data as Venue[])
    const ids = visible.map((v) => v.id)
    const lists = await Promise.all([
      ids.length > 0 ? loadMeta('daily', ids) : [],
      ids.length > 0 && showCash ? loadMeta('cash', ids) : [],
    ])
    setMeta(
      lists
        .flat()
        .sort(
          (a, b) =>
            b.for_date.localeCompare(a.for_date) || b.created_at.localeCompare(a.created_at)
        )
    )
    setVenues(visible)
  }, [user, showCash])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the fetch
    loadList().catch(() => setError(true))
  }, [loadList])

  useEffect(() => {
    if (!venues) return
    let active = true
    loadRows(meta.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE))
      .then((next) => active && setRows(next))
      .catch(() => active && setError(true))
    return () => {
      active = false
    }
  }, [venues, meta, page])

  const confirmDelete = async () => {
    if (!toDelete) return
    setDeleting(true)
    setDeleteError(null)
    try {
      const response = await authFetch(`${API[toDelete.kind]}/${toDelete.report.id}`, {
        method: 'DELETE',
      })
      if (!response.ok) throw new Error((await response.json()).error)
      const remaining = meta.filter((m) => m.id !== toDelete.report.id)
      setMeta(remaining)
      setPage(Math.max(1, Math.min(page, Math.ceil(remaining.length / PAGE_SIZE))))
      setVersion(version + 1)
      setToDelete(null)
    } catch (e) {
      setDeleteError((e instanceof Error && e.message) || 'Failed to delete report')
    } finally {
      setDeleting(false)
    }
  }

  if (error) {
    return (
      <Notice tone="error">Could not load your reports. Please refresh the page.</Notice>
    )
  }
  if (!venues || !rows) return <Spinner />

  const venueName = (id: string) => venues.find((v) => v.id === id)?.name ?? 'Unknown venue'
  const badge = 'rounded-full px-2.5 py-0.5 text-xs font-medium'

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">Dashboard</h1>
          <p className="mt-1 text-sm text-gray-500">
            Welcome back, {user.display_name || user.email}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/reports/new"
            className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-emerald-700"
          >
            New daily report
          </Link>
          {showCash && (
            <Link
              href="/cash-report/new"
              className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50"
            >
              New cash report
            </Link>
          )}
        </div>
      </div>

      {venues.length === 0 && (
        <Notice tone="warning">
          No venues are assigned to your account. Ask an administrator to add one.
        </Notice>
      )}

      <VenueCards venues={venues} showTotals={showTotals} version={version} />

      <section className="overflow-hidden rounded-md bg-white shadow">
        <h2 className="px-4 py-5 text-lg font-medium text-gray-900 sm:px-6">Recent activity</h2>
        <ul className="divide-y divide-gray-200 border-t border-gray-200">
          {rows.length === 0 && (
            <li className="px-4 py-10 text-center text-sm text-gray-500">No reports yet.</li>
          )}
          {rows.map((row) => (
            <li key={row.report.id} className="flex items-center">
              <Link
                href={`${LINK[row.kind]}/${row.report.id}`}
                className="flex min-w-0 flex-1 flex-col gap-2 px-4 py-4 hover:bg-gray-50 sm:flex-row sm:items-center sm:justify-between sm:px-6"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900">
                    {formatDate(row.report.for_date)}{' '}
                    <span className="text-emerald-800">{venueName(row.report.venue_id)}</span>
                  </p>
                  <div className="mt-1 flex gap-1.5">
                    {row.kind === 'daily' ? (
                      <>
                        <span className={`${badge} bg-slate-100 text-slate-800`}>Daily (EOD)</span>
                        <span className={`${badge} ${statusColor(row.report.status)}`}>
                          {row.report.status}
                        </span>
                      </>
                    ) : (
                      <span className={`${badge} bg-sky-100 text-sky-900`}>Cash report</span>
                    )}
                  </div>
                </div>
                <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm tabular-nums sm:text-right">
                  {(row.kind === 'cash'
                    ? [
                        ['Opening', row.report.cash_from_previous_day],
                        [
                          'Closing',
                          closingCash(row.report.cash_from_previous_day, row.report.cash_report_lines),
                        ],
                      ]
                    : [
                        ...(showTotals
                          ? [
                              ['Gross', row.report.gross_revenue],
                              ['Net', row.report.net_revenue],
                            ]
                          : []),
                        ["Today's cash", getTodaysCash(row.report)],
                      ]
                  ).map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-xs text-gray-500">{label}</dt>
                      <dd className="font-medium text-gray-900">{formatPln(Number(value))}</dd>
                    </div>
                  ))}
                </dl>
              </Link>
              {canDelete && (
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError(null)
                    setToDelete(row)
                  }}
                  aria-label={`Delete ${row.kind === 'cash' ? 'cash' : 'daily'} report for ${formatDate(row.report.for_date)}`}
                  className="mr-2 rounded-md p-2 text-red-600 hover:bg-red-50 hover:text-red-800 sm:mr-4"
                >
                  <TrashIcon />
                </button>
              )}
            </li>
          ))}
        </ul>
        <Pagination page={page} pageSize={PAGE_SIZE} total={meta.length} onChange={setPage} />
      </section>

      {toDelete && (
        <ConfirmDialog
          title={toDelete.kind === 'cash' ? 'Delete cash report' : 'Delete daily report'}
          busy={deleting}
          error={deleteError}
          onConfirm={confirmDelete}
          onCancel={() => setToDelete(null)}
        >
          Delete the {venueName(toDelete.report.venue_id)} report for{' '}
          <strong>{formatDate(toDelete.report.for_date)}</strong>? This cannot be undone.
        </ConfirmDialog>
      )}
    </div>
  )
}
