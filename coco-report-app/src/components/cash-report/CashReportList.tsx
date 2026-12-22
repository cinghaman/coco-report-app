'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Notice from '@/components/ui/Notice'
import Pagination from '@/components/ui/Pagination'
import Spinner from '@/components/ui/Spinner'
import TrashIcon from '@/components/ui/TrashIcon'
import { authFetch } from '@/lib/auth-fetch'
import { closingCash } from '@/lib/cash-report'
import { formatPln } from '@/lib/money'
import { supabase, type User } from '@/lib/supabase'
import { canDeleteCashReports, getVenueScopeIds } from '@/lib/venue-access'

const PAGE_SIZE = 10

type Row = {
  id: string
  for_date: string
  cash_from_previous_day: number
  venues: { name: string } | null
  cash_report_lines: { income: number; expense: number }[]
}

const formatDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('pl-PL')

export default function CashReportList({ user }: { user: User }) {
  const saved = useSearchParams().get('saved')
  const [rows, setRows] = useState<Row[] | null>(null)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [error, setError] = useState<string | null>(null)
  const [toDelete, setToDelete] = useState<Row | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const scope = getVenueScopeIds(user)
    let query = supabase
      .from('cash_reports')
      .select('id, for_date, cash_from_previous_day, venues(name), cash_report_lines(income, expense)', {
        count: 'exact',
      })
      .order('for_date', { ascending: false })
      .order('id')
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)
    if (scope) query = query.in('venue_id', scope)

    const { data, error, count } = await query
    if (error) {
      setError('Could not load cash reports. Please refresh the page.')
      setRows((current) => current ?? [])
      return
    }
    setError(null)
    setRows(data as unknown as Row[])
    setTotal(count ?? 0)
  }, [user, page])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the fetch
    load()
  }, [load])

  const confirmDelete = async () => {
    if (!toDelete) return
    setDeleting(true)
    setDeleteError(null)
    try {
      const res = await authFetch(`/api/cash-reports/${toDelete.id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error((await res.json()).error)
      setToDelete(null)
      if (rows?.length === 1 && page > 1) setPage(page - 1)
      else await load()
    } catch (e) {
      setDeleteError((e instanceof Error && e.message) || 'Delete failed')
    } finally {
      setDeleting(false)
    }
  }

  if (!rows) return <Spinner />

  return (
    <div className="space-y-4">
      {saved === '1' && <Notice tone="success">Cash report saved.</Notice>}
      {saved === 'no-email' && (
        <Notice tone="warning">
          Cash report saved, but the notification email could not be sent.
        </Notice>
      )}
      {error && <Notice tone="error">{error}</Notice>}

      <div className="flex justify-end">
        <Link
          href="/cash-report/new"
          className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-emerald-700"
        >
          New cash report
        </Link>
      </div>

      <div className="overflow-hidden rounded-md border border-gray-200 bg-white shadow">
        <ul className="divide-y divide-gray-200">
          {rows.length === 0 && !error && (
            <li className="px-4 py-8 text-center text-sm text-gray-500">
              No cash reports yet. Create one to get started.
            </li>
          )}
          {rows.map((row) => (
            <li key={row.id} className="flex items-center">
              <Link
                href={`/cash-report/${row.id}`}
                className="flex min-w-0 flex-1 flex-col gap-2 px-4 py-4 hover:bg-gray-50 sm:flex-row sm:items-center sm:justify-between sm:px-6"
              >
                <div>
                  <p className="text-sm font-medium text-emerald-800">
                    {row.venues?.name ?? 'Unknown venue'}
                  </p>
                  <p className="text-sm text-gray-500">{formatDate(row.for_date)}</p>
                </div>
                <dl className="flex gap-6 text-sm sm:text-right">
                  <div>
                    <dt className="text-gray-500">Opening cash</dt>
                    <dd className="font-semibold tabular-nums text-gray-900">
                      {formatPln(row.cash_from_previous_day)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">Closing cash</dt>
                    <dd className="font-semibold tabular-nums text-gray-900">
                      {formatPln(closingCash(row.cash_from_previous_day, row.cash_report_lines))}
                    </dd>
                  </div>
                </dl>
              </Link>
              {canDeleteCashReports(user) && (
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError(null)
                    setToDelete(row)
                  }}
                  aria-label={`Delete cash report for ${formatDate(row.for_date)}`}
                  className="mr-2 rounded-md p-2 text-red-600 hover:bg-red-50 hover:text-red-800 sm:mr-4"
                >
                  <TrashIcon />
                </button>
              )}
            </li>
          ))}
        </ul>
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} onChange={setPage} />
      </div>

      {toDelete && (
        <ConfirmDialog
          title="Delete cash report"
          busy={deleting}
          error={deleteError}
          onConfirm={confirmDelete}
          onCancel={() => setToDelete(null)}
        >
          Delete the {toDelete.venues?.name} cash report for{' '}
          <strong>{formatDate(toDelete.for_date)}</strong>? All its line items will be removed. This
          cannot be undone.
        </ConfirmDialog>
      )}
    </div>
  )
}
