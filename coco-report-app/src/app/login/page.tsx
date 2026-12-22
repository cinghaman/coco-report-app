'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import AuthCard, { authButton, authInput } from '@/components/layout/AuthCard'
import Notice from '@/components/ui/Notice'
import { supabase } from '@/lib/supabase'

export default function LoginPage() {
  const router = useRouter()
  const [mode, setMode] = useState<'login' | 'forgot' | 'setup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [resetSent, setResetSent] = useState(false)

  useEffect(() => {
    const query = new URLSearchParams(window.location.search)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the query string is only readable in the browser
    if (query.has('setup')) setMode('setup')
    if (query.has('error')) {
      setError('That sign-in link is invalid or has expired. Please sign in below.')
    }
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) router.replace('/dashboard')
    })
  }, [router])

  const switchTo = (next: 'login' | 'forgot') => {
    setMode(next)
    setError('')
    setResetSent(false)
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) {
      setError(
        error.code === 'invalid_credentials'
          ? 'Wrong email or password.'
          : `Login failed: ${error.message}`
      )
      setBusy(false)
      return
    }
    router.replace('/dashboard')
  }

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      if (!response.ok) throw new Error()
      setResetSent(true)
    } catch {
      setError('Could not request a link. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const forgot = mode !== 'login'
  const setup = mode === 'setup'

  return (
    <AuthCard
      title={setup ? 'Set Your Password' : forgot ? 'Reset Password' : 'Coco Reporting'}
      subtitle={
        forgot
          ? `Enter your email and we'll send you a link to ${setup ? 'choose' : 'reset'} your password.`
          : 'Sign in to your account'
      }
    >
      <form onSubmit={forgot ? handleForgot : handleLogin} className="space-y-4">
        <div>
          <label htmlFor="email" className="mb-1 block text-sm font-medium text-gray-700">
            Email address
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={authInput}
          />
        </div>
        {!forgot && (
          <div>
            <label htmlFor="password" className="mb-1 block text-sm font-medium text-gray-700">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={authInput}
            />
          </div>
        )}

        {error && <Notice tone="error">{error}</Notice>}
        {resetSent && (
          <Notice tone="success">
            If an account exists for this email, a link is on its way. Check your inbox.
          </Notice>
        )}

        <button type="submit" disabled={busy} className={authButton}>
          {forgot ? (busy ? 'Sending…' : 'Send Link') : busy ? 'Signing in…' : 'Sign in'}
        </button>
        <button
          type="button"
          onClick={() => switchTo(forgot ? 'login' : 'forgot')}
          className="block w-full text-center text-sm text-emerald-700 hover:underline"
        >
          {forgot ? 'Back to login' : 'Forgot your password?'}
        </button>
      </form>
    </AuthCard>
  )
}
