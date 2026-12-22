'use client'

import { useState } from 'react'
import { inputClass } from '@/components/reports/EntryList'
import type { UserRole, Venue } from '@/lib/supabase'

export type UserFormValues = {
  email: string
  password: string
  display_name: string
  role: UserRole
  venue_ids: string[]
}

const HELP: Record<UserRole, string> = {
  staff: 'Staff can only view and submit reports for the selected venues.',
  admin: 'Admins see reports and financial data, and get email alerts, for the selected venues only.',
  owner: 'Owners see every venue. The selected venues only decide which email alerts they get.',
}

export default function UserForm({
  initial,
  venues,
  canAssignOwner,
  onSubmit,
  onCancel,
}: {
  /** Leave out to create a user. */
  initial?: UserFormValues
  venues: Venue[]
  canAssignOwner: boolean
  onSubmit: (values: UserFormValues) => Promise<void>
  onCancel: () => void
}) {
  const [values, setValues] = useState<UserFormValues>(
    initial ?? { email: '', password: '', display_name: '', role: 'staff', venue_ids: [] }
  )
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<UserFormValues>) => setValues((prev) => ({ ...prev, ...patch }))

  const needsVenue = values.role !== 'owner' && values.venue_ids.length === 0
  const label = 'mb-1 block text-sm font-medium text-gray-700'

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        try {
          await onSubmit(values)
        } finally {
          setBusy(false)
        }
      }}
      className="space-y-4 rounded-lg bg-white p-6 shadow"
    >
      <h2 className="text-lg font-medium text-gray-900">
        {initial ? `Edit ${initial.email}` : 'Add user'}
      </h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {!initial && (
          <div>
            <label htmlFor="user-email" className={label}>Email</label>
            <input
              id="user-email"
              type="email"
              required
              value={values.email}
              onChange={(e) => set({ email: e.target.value })}
              className={inputClass}
            />
          </div>
        )}
        <div>
          <label htmlFor="user-name" className={label}>Name</label>
          <input
            id="user-name"
            required
            value={values.display_name}
            onChange={(e) => set({ display_name: e.target.value })}
            className={inputClass}
          />
        </div>
        {initial && (
          <div>
            <label htmlFor="user-password" className={label}>
              New password (leave blank to keep current)
            </label>
            <input
              id="user-password"
              type="password"
              autoComplete="new-password"
              minLength={6}
              value={values.password}
              onChange={(e) => set({ password: e.target.value })}
              className={inputClass}
            />
          </div>
        )}
        <div>
          <label htmlFor="user-role" className={label}>Role</label>
          <select
            id="user-role"
            value={values.role}
            onChange={(e) => set({ role: e.target.value as UserRole })}
            className={inputClass}
          >
            <option value="staff">Staff</option>
            <option value="admin">Admin</option>
            {(canAssignOwner || initial?.role === 'owner') && <option value="owner">Owner</option>}
          </select>
        </div>
      </div>

      {!initial && (
        <p className="text-sm text-gray-600">
          They&apos;ll get an email with a link to choose their own password.
        </p>
      )}

      <fieldset>
        <legend className={label}>Venues</legend>
        <p className="mb-2 text-xs text-gray-500">{HELP[values.role]}</p>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {venues.map((venue) => (
            <label key={venue.id} className="flex items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={values.venue_ids.includes(venue.id)}
                onChange={(e) =>
                  set({
                    venue_ids: e.target.checked
                      ? [...values.venue_ids, venue.id]
                      : values.venue_ids.filter((id) => id !== venue.id),
                  })
                }
                className="h-4 w-4 accent-emerald-600"
              />
              {venue.name}
            </label>
          ))}
        </div>
        {needsVenue && <p className="mt-2 text-sm text-red-700">Select at least one venue.</p>}
      </fieldset>

      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy || needsVenue}
          className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {busy ? 'Saving…' : initial ? 'Save changes' : 'Create user'}
        </button>
      </div>
    </form>
  )
}
