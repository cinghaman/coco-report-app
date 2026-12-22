'use client'

import TrashIcon from '@/components/ui/TrashIcon'
import { formatPln, parseMoney } from '@/lib/money'

/** `amount` stays as typed text so partial input like "12," is not rewritten while typing. */
export type Entry = { id: string; amount: string; reason: string }

export const newEntry = (): Entry => ({ id: crypto.randomUUID(), amount: '', reason: '' })

export const sumEntries = (entries: Entry[]) =>
  entries.reduce((sum, e) => sum + (parseMoney(e.amount) || 0), 0)

export const inputClass =
  'block w-full rounded-md border border-gray-300 px-3 py-2 text-base text-gray-900 placeholder-gray-400 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 sm:text-sm'

export default function EntryList({
  title,
  addLabel,
  entries,
  onChange,
}: {
  title: string
  addLabel: string
  entries: Entry[]
  onChange: (entries: Entry[]) => void
}) {
  const update = (id: string, patch: Partial<Entry>) =>
    onChange(entries.map((e) => (e.id === id ? { ...e, ...patch } : e)))

  return (
    <section className="space-y-3">
      <h4 className="font-medium text-gray-800">{title}</h4>
      {entries.map((entry, index) => {
        const invalid = Number.isNaN(parseMoney(entry.amount))
        return (
          <div key={entry.id} className="flex items-start gap-2">
            <div className="grid flex-1 grid-cols-[minmax(6rem,1fr)_2fr] gap-2">
              <input
                type="text"
                inputMode="decimal"
                value={entry.amount}
                onChange={(e) => update(entry.id, { amount: e.target.value })}
                aria-label={`${title} ${index + 1} amount`}
                aria-invalid={invalid}
                placeholder="0.00"
                className={`${inputClass} text-right tabular-nums ${invalid ? 'border-red-500' : ''}`}
              />
              <input
                type="text"
                value={entry.reason}
                onChange={(e) => update(entry.id, { reason: e.target.value })}
                aria-label={`${title} ${index + 1} reason`}
                placeholder="Reason"
                className={inputClass}
              />
            </div>
            {entries.length > 1 && <button
              type="button"
              onClick={() => onChange(entries.filter((e) => e.id !== entry.id))}
              aria-label={`Remove ${title} ${index + 1}`}
              className="rounded-md p-2 text-red-600 hover:bg-red-50"
            >
              <TrashIcon />
            </button>}
          </div>
        )
      })}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onChange([...entries, newEntry()])}
          className="rounded-md border border-emerald-600 px-3 py-1.5 text-sm font-medium text-emerald-700 hover:bg-emerald-50"
        >
          + {addLabel}
        </button>
        <p className="text-sm text-gray-600">
          Total{' '}
          <span className="font-semibold tabular-nums text-gray-900">
            {formatPln(sumEntries(entries))}
          </span>
        </p>
      </div>
    </section>
  )
}
