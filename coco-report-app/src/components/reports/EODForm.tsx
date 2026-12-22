'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import EntryList, {
  inputClass,
  newEntry,
  sumEntries,
  type Entry,
} from '@/components/reports/EntryList'
import Notice from '@/components/ui/Notice'
import Spinner from '@/components/ui/Spinner'
import { buildDailyReportEmail } from '@/lib/daily-report-email'
import {
  dailyReportTotals,
  FORMULAS,
  SALES_FIELDS,
  type SalesField,
} from '@/lib/daily-report-totals'
import { formatPln, parseMoney } from '@/lib/money'
import { requestVenueEmail, saveErrorMessage } from '@/lib/notify-client'
import { replaceLines } from '@/lib/replace-lines'
import { supabase, type DailyReport, type User, type Venue } from '@/lib/supabase'
import { canEditReport, filterVenuesForUser } from '@/lib/venue-access'

type AmountField = SalesField | 'service_10_percent' | 'staff_spent'

const AMOUNT_FIELDS: AmountField[] = [
  ...SALES_FIELDS.map(([field]) => field),
  'service_10_percent',
  'staff_spent',
]

const ENTRY_TABLES = {
  withdrawals: 'report_withdrawals',
  serviceKwotowy: 'report_service_kwotowy',
  representacja1: 'report_representacja_1',
  strata: 'report_strata',
} as const

type EntryKey = keyof typeof ENTRY_TABLES
const ENTRY_KEYS = Object.keys(ENTRY_TABLES) as EntryKey[]

const toText = (value: unknown) => (Number(value) ? String(value) : '')

function Total({ label, value, formula }: { label: string; value: number; formula: string }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
      <div className="text-sm font-medium text-gray-600">{label}</div>
      <div className="text-xl font-bold tabular-nums text-gray-900">{formatPln(value)}</div>
      <div className="mt-1 text-xs text-gray-500">{formula}</div>
    </div>
  )
}

export default function EODForm({ user, reportId }: { user: User; reportId?: string }) {
  const router = useRouter()
  const [venues, setVenues] = useState<Venue[]>([])
  const [existing, setExisting] = useState<DailyReport | null>(null)
  const [venueId, setVenueId] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0])
  const [amounts, setAmounts] = useState<Partial<Record<AmountField, string>>>({})
  const [entries, setEntries] = useState<Record<EntryKey, Entry[]>>(() => ({
    withdrawals: [newEntry()],
    serviceKwotowy: [newEntry()],
    representacja1: [newEntry()],
    strata: [newEntry()],
  }))
  const [previousCash, setPreviousCash] = useState(0)
  // Set once the report row exists, so a retry after a partial failure updates it
  const [savedId, setSavedId] = useState(reportId)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState<'draft' | 'submitted' | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const load = async () => {
      const { data: allVenues, error: venuesError } = await supabase
        .from('venues')
        .select('*')
        .eq('is_active', true)
        .order('name')
      if (venuesError) throw venuesError
      const available = filterVenuesForUser(user, allVenues as Venue[])
      if (!active) return
      setVenues(available)

      if (!reportId) {
        if (available.length === 1) setVenueId(available[0].id)
        return
      }

      const [{ data: report, error: reportError }, ...lists] = await Promise.all([
        supabase.from('daily_reports').select('*').eq('id', reportId).single(),
        ...ENTRY_KEYS.map((key) =>
          supabase
            .from(ENTRY_TABLES[key])
            .select('id, amount, reason')
            .eq('report_id', reportId)
            .order('created_at')
        ),
      ])
      if (reportError) throw reportError
      // Saving replaces these entries, so never open the form without them
      const failed = lists.find((list) => list.error)
      if (failed) throw failed.error
      if (!active) return
      if (!canEditReport(user, report)) {
        setLoadError('You do not have permission to edit this report.')
        return
      }

      setExisting(report)
      setVenueId(report.venue_id)
      setDate(report.for_date)
      setAmounts(Object.fromEntries(AMOUNT_FIELDS.map((f) => [f, toText(report[f])])))
      setEntries(
        Object.fromEntries(
          ENTRY_KEYS.map((key, i) => {
            const rows = (lists[i].data ?? []).map((row) => ({
              id: row.id as string,
              amount: toText(row.amount),
              reason: (row.reason as string) ?? '',
            }))
            return [key, rows.length > 0 ? rows : [newEntry()]]
          })
        ) as Record<EntryKey, Entry[]>
      )
    }
    load()
      .catch(() => active && setLoadError('Could not load the report. Please refresh the page.'))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [user, reportId])

  useEffect(() => {
    if (!venueId || !date) return
    let active = true
    supabase
      .rpc('fn_prev_day_cash', { p_venue: venueId, p_date: date })
      .then(({ data }) => active && setPreviousCash(Number(data) || 0))
    return () => {
      active = false
    }
  }, [venueId, date])

  const amount = (field: AmountField) => parseMoney(amounts[field] ?? '') || 0
  const sales = Object.fromEntries(
    SALES_FIELDS.map(([field]) => [field, amount(field)])
  ) as Record<SalesField, number>
  const totalWithdrawals = sumEntries(entries.withdrawals)
  const totals = dailyReportTotals(sales, {
    withdrawals: totalWithdrawals,
    serviceKwotowy: sumEntries(entries.serviceKwotowy),
    service10Percent: amount('service_10_percent'),
  })

  const validate = (): string | null => {
    if (!venueId) return 'Please select a venue.'
    if (!date) return 'Please select a date.'
    const typed = [
      ...AMOUNT_FIELDS.map((f) => amounts[f] ?? ''),
      ...ENTRY_KEYS.flatMap((key) => entries[key].map((e) => e.amount)),
    ]
    if (typed.some((text) => Number.isNaN(parseMoney(text)))) {
      return 'Some amounts are not valid numbers. They are outlined in red.'
    }
    if (totals.grossSales <= 0) return 'Total sales must be greater than 0.'
    return null
  }

  const save = async (status: 'draft' | 'submitted') => {
    const problem = validate()
    setError(problem)
    if (problem) return

    setSaving(status)
    try {
      const now = new Date().toISOString()
      const row: Partial<DailyReport> = {
        venue_id: venueId,
        for_date: date,
        ...sales,
        service_10_percent: amount('service_10_percent'),
        staff_spent: amount('staff_spent'),
        withdrawal: totalWithdrawals,
        total_sale_gross: totals.grossSales,
        gross_revenue: totals.grossRevenue,
        net_revenue: totals.netRevenue,
        cash_previous_day: previousCash,
        // Submitted reports count straight away; there is no separate approval step
        status: status === 'submitted' ? 'approved' : 'draft',
        ...(status === 'submitted' && { approved_at: now, approved_by: user.id }),
        ...(status === 'submitted' && !existing?.submitted_at && { submitted_at: now }),
        ...(savedId ? { updated_at: now } : { created_by: user.id }),
      }

      const query = savedId
        ? supabase.from('daily_reports').update(row).eq('id', savedId)
        : supabase.from('daily_reports').insert(row)
      const { data: report, error: saveError } = await query.select('id').single()
      if (saveError) throw saveError
      setSavedId(report.id)

      await Promise.all(
        ENTRY_KEYS.map((key) =>
          replaceLines(
            supabase,
            ENTRY_TABLES[key],
            'report_id',
            report.id,
            entries[key]
              .filter((e) => parseMoney(e.amount) !== 0 || e.reason.trim())
              .map((e) => ({ amount: parseMoney(e.amount), reason: e.reason.trim() || null }))
          )
        )
      )

      let notice = 'draft'
      if (status === 'submitted') {
        const { subject, html } = buildDailyReportEmail({
          id: report.id,
          action: reportId ? 'Updated' : 'Created',
          venueName: venues.find((v) => v.id === venueId)?.name ?? 'Unknown Venue',
          date,
          author: user.display_name || user.email,
          totals,
        })
        notice = (await requestVenueEmail(venueId, subject, html)) ? '1' : 'no-email'
      }
      router.push(`/reports/${report.id}?saved=${notice}`)
    } catch (e) {
      console.error('Error saving report:', e)
      setError(saveErrorMessage(e))
      setSaving(null)
    }
  }

  if (loading) return <Spinner />
  if (loadError) return <Notice tone="error">{loadError}</Notice>
  if (venues.length === 0) {
    return (
      <Notice tone="warning">
        No venues are assigned to your account. Ask an administrator to add one.
      </Notice>
    )
  }

  const amountInput = (field: AmountField, label: string) => {
    const text = amounts[field] ?? ''
    const invalid = Number.isNaN(parseMoney(text))
    return (
      <div key={field}>
        <label htmlFor={field} className="mb-1 block text-sm font-medium text-gray-700">
          {label}
        </label>
        <input
          type="text"
          inputMode="decimal"
          id={field}
          value={text}
          onChange={(e) => setAmounts((prev) => ({ ...prev, [field]: e.target.value }))}
          aria-invalid={invalid}
          placeholder="0.00"
          className={`${inputClass} text-right tabular-nums ${invalid ? 'border-red-500' : ''}`}
        />
      </div>
    )
  }

  const entryList = (key: EntryKey, title: string, addLabel: string) => (
    <EntryList
      title={title}
      addLabel={addLabel}
      entries={entries[key]}
      onChange={(next) => setEntries((prev) => ({ ...prev, [key]: next }))}
    />
  )

  const isSubmitted = Boolean(existing && existing.status !== 'draft')
  const section = 'space-y-6 border-t border-gray-200 pt-6'

  return (
    <form
      // Pressing Enter in a field must not submit the report and email everyone
      onSubmit={(e) => e.preventDefault()}
      className="space-y-6 rounded-lg bg-white px-4 py-5 shadow sm:p-6"
    >
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <div>
          <label htmlFor="venue_id" className="mb-1 block text-sm font-medium text-gray-700">
            Venue
          </label>
          <select
            id="venue_id"
            value={venueId}
            onChange={(e) => setVenueId(e.target.value)}
            className={inputClass}
          >
            <option value="">Select a venue</option>
            {venues.map((venue) => (
              <option key={venue.id} value={venue.id}>
                {venue.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="for_date" className="mb-1 block text-sm font-medium text-gray-700">
            Date
          </label>
          <input
            type="date"
            id="for_date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={inputClass}
          />
        </div>
      </div>

      {previousCash > 0 && (
        <p className="rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
          Previous day cash available:{' '}
          <span className="font-medium">{formatPln(previousCash)}</span>
        </p>
      )}

      <div className={section}>
        <h3 className="text-lg font-medium text-gray-900">Sales &amp; Payments</h3>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          {SALES_FIELDS.map(([field, label]) => amountInput(field, label))}
        </div>
        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-4" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-emerald-800">Total Sales (Gross)</span>
            <span className="text-2xl font-bold tabular-nums text-emerald-900">
              {formatPln(totals.grossSales)}
            </span>
          </div>
          <p className="mt-1 text-xs text-emerald-700">{FORMULAS.grossSales}</p>
        </div>
      </div>

      <div className={section}>
        <h3 className="text-lg font-medium text-gray-900">Expenditure</h3>
        {entryList('withdrawals', 'Withdrawals', 'Add withdrawal')}
        {entryList('serviceKwotowy', 'Service (Kwotowy)', 'Add service')}
        {amountInput('service_10_percent', 'Service (10%)')}
      </div>

      <div className={section}>
        <h3 className="text-lg font-medium text-gray-900">Management Info</h3>
        {entryList('representacja1', 'Representacja 1', 'Add representacja')}
        {amountInput('staff_spent', 'Staff Spent')}
        {entryList('strata', 'Strata', 'Add strata')}
      </div>

      <div className={section}>
        <h3 className="text-lg font-medium text-gray-900">Totals</h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Total label="Total Service" value={totals.service} formula={FORMULAS.service} />
          <Total label="Total Card Payment" value={totals.cards} formula={FORMULAS.cards} />
          <Total label="Today's cash" value={totals.todaysCash} formula={FORMULAS.todaysCash} />
          <Total label="Total Income from Delivery Apps" value={totals.delivery} formula={FORMULAS.delivery} />
          <Total label="Gross Revenue" value={totals.grossRevenue} formula={FORMULAS.grossRevenue} />
          <Total label="Net Revenue" value={totals.netRevenue} formula={FORMULAS.netRevenue} />
        </div>
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      <div className="flex flex-col-reverse gap-3 border-t border-gray-200 pt-6 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={() => router.back()}
          disabled={saving !== null}
          className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50 disabled:opacity-50"
        >
          Cancel
        </button>
        {/* Saving a submitted report as a draft would silently drop it from the Financial Report */}
        {!isSubmitted && (
          <button
            type="button"
            onClick={() => save('draft')}
            disabled={saving !== null}
            className="rounded-md border border-emerald-600 bg-white px-4 py-2 text-sm font-medium text-emerald-700 shadow-sm hover:bg-emerald-50 disabled:opacity-50"
          >
            {saving === 'draft' ? 'Saving…' : 'Save Draft'}
          </button>
        )}
        <button
          type="button"
          onClick={() => save('submitted')}
          disabled={saving !== null}
          className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
        >
          {saving === 'submitted' ? 'Saving…' : isSubmitted ? 'Save Changes' : 'Submit Report'}
        </button>
      </div>
    </form>
  )
}
