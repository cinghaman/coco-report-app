'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import type { User, Venue, CashReportLine } from '@/lib/supabase'
import {
  closingCash,
  fetchCashReportVenues,
  fetchOpeningCashForNewReport,
  netFromLines,
} from '@/lib/cash-report'
import { APP_URL } from '@/lib/app-url'
import { escapeHtml } from '@/lib/html'
import { formatPln as formatMoney, parseMoney } from '@/lib/money'
import { requestVenueEmail, saveErrorMessage } from '@/lib/notify-client'
import { replaceLines } from '@/lib/replace-lines'
import { filterVenuesForUser } from '@/lib/venue-access'
import Notice from '@/components/ui/Notice'
import Spinner from '@/components/ui/Spinner'

/** Amounts stay as typed text so partial input like "12," is not rewritten while typing. */
type LineDraft = {
  id: string
  document_number: string
  details: string
  income: string
  expense: string
}

const toText = (value: unknown) => (Number(value) ? String(value) : '')

const toAmounts = (line: LineDraft) => ({
  income: parseMoney(line.income) || 0,
  expense: parseMoney(line.expense) || 0,
})

interface CashReportFormProps {
  user: User
  reportId?: string
}

function newLine(): LineDraft {
  return {
    id: crypto.randomUUID(),
    document_number: '',
    details: '',
    income: '',
    expense: '',
  }
}

export default function CashReportForm({ user, reportId }: CashReportFormProps) {
  const router = useRouter()
  const isEdit = Boolean(reportId)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  // Set once the report row exists, so a retry after a partial failure updates it
  const [savedId, setSavedId] = useState(reportId)
  const [error, setError] = useState<string | null>(null)

  const [venues, setVenues] = useState<Venue[]>([])
  const [venueId, setVenueId] = useState<string | null>(null)
  const [venueName, setVenueName] = useState('')
  const [forDate, setForDate] = useState(() => new Date().toISOString().split('T')[0])
  const [cashFromPrevious, setCashFromPrevious] = useState(0)
  const [lines, setLines] = useState<LineDraft[]>([newLine()])

  const loadReport = useCallback(async () => {
    if (!supabase || !reportId) return
    setLoading(true)
    setError(null)
    try {
      const { data: report, error: re } = await supabase
        .from('cash_reports')
        .select('*, venues(name)')
        .eq('id', reportId)
        .single()
      if (re) throw re
      if (!report) throw new Error('Report not found')

      const { data: lineRows, error: le } = await supabase
        .from('cash_report_lines')
        .select('*')
        .eq('cash_report_id', reportId)
        .order('sort_order', { ascending: true })

      if (le) throw le

      // Fill the form only once everything has loaded: saving replaces the lines, so a
      // half-loaded form must stay unsaveable (it has no venue)
      const joinedVenue = report.venues as { name: string } | null
      setVenueId(report.venue_id)
      setVenueName(joinedVenue?.name ?? '')
      setForDate(report.for_date)
      setCashFromPrevious(Number(report.cash_from_previous_day) || 0)

      if (lineRows?.length) {
        setLines(
          lineRows.map((l: CashReportLine) => ({
            id: l.id,
            document_number: l.document_number ?? '',
            details: l.details ?? '',
            income: toText(l.income),
            expense: toText(l.expense),
          }))
        )
      } else {
        setLines([newLine()])
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load report')
    } finally {
      setLoading(false)
    }
  }, [reportId])

  useEffect(() => {
    ;(async () => {
      try {
        if (reportId) {
          await loadReport()
        } else {
          const allVenues = await fetchCashReportVenues(supabase)
          const venueList = filterVenuesForUser(user, allVenues)
          if (!venueList.length) {
            setError('No venues assigned to your account for cash reports.')
            setLoading(false)
            return
          }
          setVenues(venueList)
          if (venueList.length === 1) {
            setVenueId(venueList[0].id)
            setVenueName(venueList[0].name)
          }
          setLoading(false)
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to initialize')
        setLoading(false)
      }
    })()
  }, [reportId, loadReport, user])

  useEffect(() => {
    if (isEdit || !venueId || !forDate) return
    let cancelled = false
    ;(async () => {
      try {
        const opening = await fetchOpeningCashForNewReport(supabase, venueId, forDate)
        if (!cancelled) setCashFromPrevious(opening)
      } catch (err: unknown) {
        if (!cancelled) {
          console.error(err)
          setError(err instanceof Error ? err.message : 'Could not load opening cash')
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [isEdit, venueId, forDate])

  // Recomputed every render so closing cash tracks every line edit immediately
  const amounts = lines.map(toAmounts)
  const netMovement = netFromLines(amounts)
  const closing = closingCash(cashFromPrevious, amounts)

  const updateLine = (id: string, patch: Partial<LineDraft>) => {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  }

  const addRow = () => {
    setLines((prev) => [...prev, newLine()])
  }

  const removeRow = (id: string) => {
    setLines((prev) => (prev.length <= 1 ? prev : prev.filter((l) => l.id !== id)))
  }

  const handleSave = async () => {
    if (!venueId || !forDate) {
      setError(!venueId ? 'Select a venue' : 'Select a date')
      return
    }
    if (lines.some((l) => Number.isNaN(parseMoney(l.income)) || Number.isNaN(parseMoney(l.expense)))) {
      setError('Some amounts are not valid numbers. They are outlined in red.')
      return
    }

    setSaving(true)
    setError(null)
    try {
      const payload = {
        venue_id: venueId,
        for_date: forDate,
        cash_from_previous_day: cashFromPrevious,
        updated_at: new Date().toISOString(),
      }

      const query = savedId
        ? supabase.from('cash_reports').update(payload).eq('id', savedId)
        : supabase.from('cash_reports').insert({ ...payload, created_by: user.id })
      const { data: report, error: saveError } = await query.select('id').single()
      if (saveError) throw saveError
      setSavedId(report.id)

      await replaceLines(
        supabase,
        'cash_report_lines',
        'cash_report_id',
        report.id,
        lines.map((l, i) => ({
          sort_order: i,
          document_number: l.document_number.trim() || null,
          details: l.details.trim() || null,
          ...toAmounts(l),
        }))
      )

      const action = isEdit ? 'Updated' : 'Created'
      const subject = `Cash Report ${action} - ${venueName} - ${forDate}`

      const rowsHtml = lines
        .map(
          (l, i) =>
            `<tr>
              <td style="padding:8px;border:1px solid #ddd;">${i + 1}</td>
              <td style="padding:8px;border:1px solid #ddd;">${escapeHtml(l.document_number || '—')}</td>
              <td style="padding:8px;border:1px solid #ddd;">${escapeHtml(l.details || '—')}</td>
              <td style="padding:8px;border:1px solid #ddd;text-align:right;">${formatMoney(toAmounts(l).income)}</td>
              <td style="padding:8px;border:1px solid #ddd;text-align:right;">${formatMoney(toAmounts(l).expense)}</td>
            </tr>`
        )
        .join('')

      const html = `
        <h2>Cash Report ${action}</h2>
        <p><strong>Venue:</strong> ${escapeHtml(venueName)}</p>
        <p><strong>Date:</strong> ${forDate}</p>
        <p><strong>${action} by:</strong> ${escapeHtml(user.display_name || user.email)}</p>
        <p><strong>Cash from previous day:</strong> ${formatMoney(cashFromPrevious)}</p>

        <h3>Line items</h3>
        <table style="border-collapse:collapse;width:100%;max-width:720px;">
          <thead>
            <tr style="background:#f3f4f6;">
              <th style="padding:8px;border:1px solid #ddd;text-align:left;">#</th>
              <th style="padding:8px;border:1px solid #ddd;text-align:left;">Document no.</th>
              <th style="padding:8px;border:1px solid #ddd;text-align:left;">Details</th>
              <th style="padding:8px;border:1px solid #ddd;text-align:right;">Income</th>
              <th style="padding:8px;border:1px solid #ddd;text-align:right;">Expense</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>

        <p style="margin-top:16px;"><strong>Closing cash:</strong> ${formatMoney(closing)}</p>
        <p style="font-size:13px;color:#374151;">Opening cash plus total income minus total expenses from the line items.</p>

        <p style="margin-top:16px;font-size:14px;">
          <a href="${APP_URL}/cash-report/${report.id}" target="_blank">View cash report</a>
        </p>
      `

      const emailed = await requestVenueEmail(venueId, subject, html)
      router.push(`/cash-report?saved=${emailed ? '1' : 'no-email'}`)
    } catch (err: unknown) {
      console.error('Error saving cash report:', err)
      setError(saveErrorMessage(err))
      setSaving(false)
    }
  }

  if (loading) return <Spinner />

  return (
    <div className="bg-white shadow sm:rounded-lg border border-gray-200">
      <div className="px-4 py-5 sm:p-6 space-y-6">

        <div className="max-w-md space-y-4">
          {isEdit ? (
            <div>
              <span className="block text-sm font-medium text-gray-700">Venue</span>
              <p className="mt-1 text-sm font-medium text-gray-900">{venueName || '—'}</p>
            </div>
          ) : venues.length > 1 ? (
            <div>
              <label htmlFor="cr-venue" className="block text-sm font-medium text-gray-700">
                Venue *
              </label>
              <select
                id="cr-venue"
                value={venueId ?? ''}
                onChange={(e) => {
                  const id = e.target.value
                  setVenueId(id || null)
                  const venue = venues.find((v) => v.id === id)
                  setVenueName(venue?.name ?? '')
                }}
                className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-emerald-500 focus:ring-emerald-500 sm:text-sm"
              >
                <option value="">Select a venue</option>
                {venues.map((venue) => (
                  <option key={venue.id} value={venue.id}>
                    {venue.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <span className="block text-sm font-medium text-gray-700">Venue</span>
              <p className="mt-1 text-sm font-medium text-gray-900">{venues[0]?.name ?? '—'}</p>
            </div>
          )}

          <div>
            <label htmlFor="cr-date" className="block text-sm font-medium text-gray-700">
              Date *
            </label>
            <input
              id="cr-date"
              type="date"
              disabled={isEdit}
              value={forDate}
              onChange={(e) => setForDate(e.target.value)}
              className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-emerald-500 focus:ring-emerald-500 sm:text-sm disabled:bg-gray-100"
            />
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div className="text-sm font-medium text-slate-800">Cash from previous day</div>
          <p className="mt-1 text-xs text-slate-600">
            Opening balance carried from the prior cash report (that report&apos;s opening cash
            plus all income minus all expenses).
          </p>
          <div className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
            {formatMoney(cashFromPrevious)}
          </div>
        </div>

        <div>
          <h3 className="text-lg font-medium text-gray-900 mb-3">Income &amp; expenses</h3>

          <div className="border border-gray-200 rounded-lg sm:overflow-x-auto">
            {/* Each row becomes a small card on phones so the amounts are never off-screen */}
            <table className="block sm:table min-w-full divide-y divide-gray-200">
              <thead className="hidden sm:table-header-group bg-gray-50">
                <tr>
                  <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">
                    Doc. no.
                  </th>
                  <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">
                    Details
                  </th>
                  <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase tracking-wide w-28">
                    Income
                  </th>
                  <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase tracking-wide w-28">
                    Expense
                  </th>
                  <th className="px-2 py-2 w-10" />
                </tr>
              </thead>
              <tbody className="block sm:table-row-group divide-y divide-gray-200 bg-white">
                {lines.map((line, index) => (
                  <tr key={line.id} className="grid grid-cols-2 py-1 sm:table-row">
                    <td className="px-3 py-2 align-top">
                      <span className="mb-1 block text-xs text-gray-500 sm:hidden">Doc. no.</span>
                      <input
                        type="text"
                        value={line.document_number}
                        onChange={(e) =>
                          updateLine(line.id, { document_number: e.target.value })
                        }
                        className="block w-full min-w-[7rem] rounded border border-gray-300 px-2 py-1.5 text-sm text-gray-900"
                        placeholder="Optional"
                        aria-label={`Row ${index + 1} document number`}
                      />
                    </td>
                    <td className="px-3 py-2 align-top order-1 col-span-2">
                      <span className="mb-1 block text-xs text-gray-500 sm:hidden">Details</span>
                      <textarea
                        value={line.details}
                        onChange={(e) => updateLine(line.id, { details: e.target.value })}
                        rows={2}
                        className="block w-full min-w-[10rem] rounded border border-gray-300 px-2 py-1.5 text-sm text-gray-900"
                        placeholder="Description"
                        aria-label={`Row ${index + 1} details`}
                      />
                    </td>
                    <td className="px-3 py-2 align-top order-1">
                      <span className="mb-1 block text-xs text-gray-500 sm:hidden">Income</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        aria-label={`Row ${index + 1} income`}
                        aria-invalid={Number.isNaN(parseMoney(line.income))}
                        value={line.income}
                        onChange={(e) => updateLine(line.id, { income: e.target.value })}
                        className="block w-full min-w-[6rem] rounded border border-gray-300 px-2 py-1.5 text-base sm:text-sm text-right text-gray-900 tabular-nums aria-invalid:border-red-500"
                      />
                    </td>
                    <td className="px-3 py-2 align-top order-1">
                      <span className="mb-1 block text-xs text-gray-500 sm:hidden">Expense</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        aria-label={`Row ${index + 1} expense`}
                        aria-invalid={Number.isNaN(parseMoney(line.expense))}
                        value={line.expense}
                        onChange={(e) => updateLine(line.id, { expense: e.target.value })}
                        className="block w-full min-w-[6rem] rounded border border-gray-300 px-2 py-1.5 text-base sm:text-sm text-right text-gray-900 tabular-nums aria-invalid:border-red-500"
                      />
                    </td>
                    <td className="px-1 py-2 align-top text-right sm:text-center">
                      <button
                        type="button"
                        onClick={() => removeRow(line.id)}
                        disabled={lines.length <= 1}
                        className="text-red-600 hover:text-red-800 disabled:opacity-30 p-2 text-lg leading-none"
                        aria-label="Remove row"
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-3">
            <button
              type="button"
              onClick={addRow}
              className="inline-flex items-center rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white shadow-sm hover:bg-emerald-700"
            >
              Add row
            </button>
          </div>
        </div>

        <div
          className="rounded-lg border border-emerald-200 bg-emerald-50/80 p-4 space-y-3"
          aria-live="polite"
          aria-atomic="true"
        >
          <div className="text-sm font-medium text-emerald-900">Totals (live)</div>
          <p className="text-xs text-emerald-800">
            Closing cash updates as you edit income or expense on any row.
          </p>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-4 tabular-nums">
              <dt className="text-emerald-800">Opening cash</dt>
              <dd className="font-medium text-emerald-950">{formatMoney(cashFromPrevious)}</dd>
            </div>
            <div className="flex justify-between gap-4 tabular-nums">
              <dt className="text-emerald-800">Net from lines (Σ income − Σ expense)</dt>
              <dd
                className={`whitespace-nowrap font-medium ${
                  netMovement >= 0 ? 'text-emerald-800' : 'text-red-700'
                }`}
              >
                {netMovement >= 0 ? '+' : '−'}
                {formatMoney(Math.abs(netMovement))}
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-t border-emerald-200 pt-2 tabular-nums">
              <dt className="font-semibold text-emerald-950">Closing cash</dt>
              <dd className="text-lg font-bold text-emerald-950">{formatMoney(closing)}</dd>
            </div>
          </dl>
        </div>

        {error && <Notice tone="error">{error}</Notice>}

        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={() => router.push('/cash-report')}
            className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save report'}
          </button>
        </div>
      </div>
    </div>
  )
}
