import { NextResponse, type NextRequest } from 'next/server'
import { createServerSupabaseClient } from '@/lib/auth'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { isSuperAdminEmail } from '@/lib/super-admin'
import type { UserRole } from '@/lib/supabase'

export type ApiUser = {
  id: string
  email: string
  role: UserRole
  venueIds: string[]
  isSuperAdmin: boolean
}

type AuthResult =
  | { ok: true; user: ApiUser; admin: NonNullable<typeof supabaseAdmin> }
  | { ok: false; response: NextResponse }

const deny = (error: string, status: number): AuthResult => ({
  ok: false,
  response: NextResponse.json({ error }, { status }),
})

/**
 * Identify the caller from their Supabase session and check their role.
 * Never trust a user id or role sent in the request body.
 *
 * The access token header is tried first because session cookies are not always
 * visible to API routes right after the proxy refreshes them.
 */
export async function requireUser(
  request: NextRequest,
  roles?: UserRole[]
): Promise<AuthResult> {
  const admin = supabaseAdmin
  if (!admin) return deny('Supabase admin client not configured', 500)

  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim()
  let authUser = token ? (await admin.auth.getUser(token)).data.user : null
  if (!authUser) {
    const supabase = await createServerSupabaseClient()
    authUser = (await supabase.auth.getUser()).data.user
  }
  if (!authUser?.email) return deny('Unauthorized', 401)

  const { data: profile } = await admin
    .from('users')
    .select('role, venue_ids, approved')
    .eq('id', authUser.id)
    .maybeSingle()

  const isSuperAdmin = isSuperAdminEmail(authUser.email)
  if (!profile || (!profile.approved && !isSuperAdmin)) return deny('Access denied', 403)

  const role = profile.role as UserRole
  if (roles && !roles.includes(role) && !isSuperAdmin) return deny('Access denied', 403)

  return {
    ok: true,
    admin,
    user: {
      id: authUser.id,
      email: authUser.email,
      role,
      venueIds: profile.venue_ids ?? [],
      isSuperAdmin,
    },
  }
}
