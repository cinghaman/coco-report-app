import { NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/auth'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { sendSignupNotice } from '@/lib/user-emails'

/** Only allow redirects to a path on this site. */
function safePath(next: string | null, origin: string): string {
  if (!next?.startsWith('/')) return '/dashboard'
  const url = new URL(next, origin)
  return url.origin === origin ? url.pathname + url.search : '/dashboard'
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')

  if (code) {
    const supabase = await createServerSupabaseClient()
    const { data, error } = await supabase.auth.exchangeCodeForSession(code)

    if (!error && data.user) {
      if (searchParams.get('type') === 'signup' && supabaseAdmin) {
        const { data: profile } = await supabaseAdmin
          .from('users')
          .select('email, display_name, approved')
          .eq('id', data.user.id)
          .maybeSingle()
        if (profile && !profile.approved) {
          await sendSignupNotice(supabaseAdmin, {
            email: profile.email,
            displayName: profile.display_name,
          })
        }
      }
      return NextResponse.redirect(new URL(safePath(searchParams.get('next'), origin), origin))
    }
  }

  return NextResponse.redirect(new URL('/login?error=auth-code-error', origin))
}
