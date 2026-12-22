import { NextRequest, NextResponse } from 'next/server'
import { APP_URL } from '@/lib/app-url'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { sendPasswordResetEmail } from '@/lib/user-emails'

export async function POST(request: NextRequest) {
  const { email } = await request.json().catch(() => ({ email: null }))
  if (typeof email !== 'string' || !email.trim()) {
    return NextResponse.json({ error: 'Email is required' }, { status: 400 })
  }

  try {
    if (!supabaseAdmin) throw new Error('Supabase admin client not configured')

    const { data, error } = await supabaseAdmin.auth.admin.generateLink({
      type: 'recovery',
      email: email.trim(),
    })
    if (error) throw error

    // The page exchanges the token itself when the new password is submitted, so
    // mail scanners that open links cannot use it up.
    const link = `${APP_URL}/auth/reset-password?token_hash=${encodeURIComponent(data.properties.hashed_token)}`
    await sendPasswordResetEmail(email.trim(), link)
  } catch (error: unknown) {
    console.error('Password reset failed:', error instanceof Error ? error.message : error)
  }

  // Same answer either way, so this cannot be used to find out who has an account
  return NextResponse.json({
    message: 'If an account exists with this email, a password reset link has been sent.',
  })
}
