'use client'

import { useCallback, useEffect, useState } from 'react'
import UserForm, { type UserFormValues } from '@/components/admin/UserForm'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Notice from '@/components/ui/Notice'
import Spinner from '@/components/ui/Spinner'
import { authFetch } from '@/lib/auth-fetch'
import { isSuperAdminEmail } from '@/lib/super-admin'
import { supabase, type User, type Venue } from '@/lib/supabase'

type ManagedUser = User & { email_confirmed_at?: string; last_sign_in_at?: string }

async function call(path: string, method = 'GET', body?: unknown) {
  const response = await authFetch(path, {
    method,
    ...(body !== undefined && {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Something went wrong. Please try again.')
  return result
}

const formatDate = (date?: string) =>
  date ? new Date(date).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' }) : 'Never'

export default function UserManagement({ user }: { user: User }) {
  const [users, setUsers] = useState<ManagedUser[] | null>(null)
  const [venues, setVenues] = useState<Venue[]>([])
  const [form, setForm] = useState<'new' | ManagedUser | null>(null)
  const [notice, setNotice] = useState<{ tone: 'error' | 'success'; text: string } | null>(null)
  const [toDelete, setToDelete] = useState<ManagedUser | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const superAdmin = isSuperAdminEmail(user.email)

  const load = useCallback(async () => {
    try {
      const [list, { data, error }] = await Promise.all([
        call('/api/admin/users'),
        supabase.from('venues').select('*').eq('is_active', true).order('name'),
      ])
      if (error) throw error
      // People waiting for approval come first
      setUsers([...list].sort((a, b) => Number(a.approved ?? true) - Number(b.approved ?? true)))
      setVenues(data)
    } catch {
      setNotice({ tone: 'error', text: 'Could not load users. Please refresh the page.' })
      setUsers((current) => current ?? [])
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the fetch
    load()
  }, [load])

  const run = async (action: () => Promise<unknown>, success: string) => {
    setNotice(null)
    try {
      await action()
      setNotice({ tone: 'success', text: success })
      await load()
      return true
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : 'Something went wrong.' })
      return false
    }
  }

  const submit = async (values: UserFormValues) => {
    const editing = form !== 'new' && form
    const ok = editing
      ? await run(
          () =>
            call('/api/admin/users', 'PUT', {
              userId: editing.id,
              display_name: values.display_name,
              role: values.role,
              venue_ids: values.venue_ids,
              ...(values.password && { password: values.password }),
            }),
          'User updated.'
        )
      : await run(async () => {
          const { welcomeSent } = await call('/api/admin/users', 'POST', values)
          if (!welcomeSent) {
            await load()
            setForm(null)
            throw new Error('User created, but the welcome email could not be sent. Ask them to use “Forgot your password?” on the login page.')
          }
        }, 'User created and welcome email sent.')
    if (ok) setForm(null)
  }

  const approve = async (target: ManagedUser, approved: boolean) => {
    setBusyId(target.id)
    await run(
      () => call('/api/users/approve', 'POST', { userId: target.id, approved }),
      approved ? 'User approved and notified by email.' : 'Access revoked.'
    )
    setBusyId(null)
  }

  const remove = async () => {
    if (!toDelete) return
    setBusyId(toDelete.id)
    await run(() => call(`/api/admin/users?userId=${toDelete.id}`, 'DELETE'), 'User deleted.')
    setBusyId(null)
    setToDelete(null)
  }

  if (!users) return <Spinner />

  const action = 'rounded-md px-2 py-1 text-sm font-medium disabled:opacity-40'
  const venueNames = (ids: string[] | null) =>
    venues.filter((v) => ids?.includes(v.id)).map((v) => v.name).join(', ') || 'No venues'

  return (
    <div className="space-y-6">
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}

      {form ? (
        <UserForm
          key={form === 'new' ? 'new' : form.id}
          initial={
            form === 'new'
              ? undefined
              : {
                  email: form.email,
                  password: '',
                  display_name: form.display_name ?? '',
                  role: form.role,
                  venue_ids: form.venue_ids ?? [],
                }
          }
          venues={venues}
          canAssignOwner={superAdmin || user.role === 'owner'}
          onSubmit={submit}
          onCancel={() => setForm(null)}
        />
      ) : (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setForm('new')}
            className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
          >
            Add user
          </button>
        </div>
      )}

      <ul className="divide-y divide-gray-200 rounded-md bg-white shadow">
        {users.map((item) => (
          <li
            key={item.id}
            className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-gray-900">
                {item.display_name || item.email}{' '}
                <span className="ml-1 rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-800">
                  {item.role}
                </span>
                {item.approved === false && (
                  <span className="ml-1 rounded-full bg-yellow-100 px-2 py-0.5 text-xs text-yellow-800">
                    waiting for approval
                  </span>
                )}
              </p>
              <p className="truncate text-sm text-gray-500">{item.email}</p>
              <p className="text-xs text-gray-500">
                {venueNames(item.venue_ids)} · Last sign in: {formatDate(item.last_sign_in_at)}
              </p>
            </div>
            <div className="flex shrink-0 gap-1">
              {superAdmin && item.id !== user.id && (
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => approve(item, !item.approved)}
                  className={`${action} text-emerald-700 hover:bg-emerald-50`}
                >
                  {item.approved ? 'Revoke access' : 'Approve'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setNotice(null)
                  setForm(item)
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
                className={`${action} text-gray-700 hover:bg-gray-100`}
              >
                Edit
              </button>
              {item.id !== user.id && (
                <button
                  type="button"
                  onClick={() => setToDelete(item)}
                  className={`${action} text-red-700 hover:bg-red-50`}
                >
                  Delete
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {toDelete && (
        <ConfirmDialog
          title="Delete user"
          busy={busyId === toDelete.id}
          onConfirm={remove}
          onCancel={() => setToDelete(null)}
        >
          Delete <strong>{toDelete.display_name || toDelete.email}</strong>? They lose access
          immediately. Their reports are kept and moved to your account. This cannot be undone.
        </ConfirmDialog>
      )}
    </div>
  )
}
