'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import AuthCard, { authButton, authInput } from '@/components/layout/AuthCard'
import Notice from '@/components/ui/Notice'
import Spinner from '@/components/ui/Spinner'
import { supabase } from '@/lib/supabase'

const EXPIRED = 'This reset link is invalid or has expired. Please request a new one.'

export default function ResetPasswordPage() {
  const router = useRouter()
  // A token from the email link is exchanged for a session on submit; null means already exchanged
  const [token, setToken] = useState<string | null>(null)
  const [state, setState] = useState<'checking' | 'ready' | 'expired' | 'done'>('checking')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const check = async () => {
      const tokenHash = new URLSearchParams(window.location.search).get('token_hash')
      if (tokenHash) {
        setToken(tokenHash)
        return true
      }
      // Links sent before the token_hash format carry the session in the URL fragment
      const hash = new URLSearchParams(window.location.hash.slice(1))
      const access_token = hash.get('access_token')
      const refresh_token = hash.get('refresh_token')
      if (access_token && refresh_token) {
        const { data } = await supabase.auth.setSession({ access_token, refresh_token })
        if (data.session) return true
      }
      const { data } = await supabase.auth.getSession()
      return Boolean(data.session)
    }
    check()
      .catch(() => false)
      .then((ok) => setState(ok ? 'ready' : 'expired'))
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (password !== confirm) return setError('Passwords do not match.')

    setBusy(true)
    try {
      if (token) {
        const { error } = await supabase.auth.verifyOtp({ token_hash: token, type: 'recovery' })
        if (error) return setState('expired')
        setToken(null)
      }
      const { error } = await supabase.auth.updateUser({ password })
      if (error) return setError(error.message)
      setState('done')
      setTimeout(() => router.replace('/dashboard'), 1500)
    } finally {
      setBusy(false)
    }
  }

  if (state === 'checking') return <Spinner fullPage />

  return (
    <AuthCard title="Reset Your Password" subtitle="Choose a new password for your account.">
      {state === 'done' && <Notice tone="success">Password changed. Taking you to the dashboard…</Notice>}
      {state === 'expired' && <Notice tone="error">{EXPIRED}</Notice>}
      {state === 'ready' && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="password" className="mb-1 block text-sm font-medium text-gray-700">
              New password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={authInput}
            />
            <p className="mt-1 text-xs text-gray-500">At least 6 characters.</p>
          </div>
          <div>
            <label htmlFor="confirm" className="mb-1 block text-sm font-medium text-gray-700">
              Confirm password
            </label>
            <input
              id="confirm"
              type="password"
              autoComplete="new-password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className={authInput}
            />
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          <button type="submit" disabled={busy} className={authButton}>
            {busy ? 'Saving…' : 'Reset Password'}
          </button>
        </form>
      )}
      <Link href="/login" className="mt-4 block text-center text-sm text-emerald-700 hover:underline">
        Back to login
      </Link>
    </AuthCard>
  )
}
