import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { requireUser, type ApiUser } from '@/lib/api-auth'
import type { SupabaseClient } from '@supabase/supabase-js'
import { sendUserCreatedEmails, sendUserDeletedNotice } from '@/lib/user-emails'
import { isSuperAdminEmail } from '@/lib/super-admin'

/**
 * Only owners and super admins may touch owner accounts or grant the owner role.
 * Super admin accounts can only be changed by a super admin.
 */
async function ownerGuard(
  admin: SupabaseClient,
  caller: ApiUser,
  target: { userId?: string; newRole?: string }
): Promise<NextResponse | null> {
  if (caller.isSuperAdmin) return null
  const denied = (error: string) => NextResponse.json({ error }, { status: 403 })

  if (target.newRole === 'owner' && caller.role !== 'owner') {
    return denied('Only an owner can assign the owner role')
  }
  if (target.userId) {
    const { data } = await admin
      .from('users')
      .select('role, email')
      .eq('id', target.userId)
      .maybeSingle()
    if (!data) return NextResponse.json({ error: 'User not found' }, { status: 404 })
    if (isSuperAdminEmail(data.email)) return denied('This account is protected')
    if (data.role === 'owner' && caller.role !== 'owner') {
      return denied('Only an owner can change an owner account')
    }
  }
  return null
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireUser(request, ['admin', 'owner'])
    if (!auth.ok) return auth.response
    const { admin } = auth

    const [{ data: users, error }, { data: authData }] = await Promise.all([
      admin.from('users').select('*').order('email'),
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    ])
    if (error) throw error

    const authById = new Map((authData?.users ?? []).map((u) => [u.id, u]))
    return NextResponse.json(
      (users ?? []).map((user) => ({
        ...user,
        email_confirmed_at: authById.get(user.id)?.email_confirmed_at,
        last_sign_in_at: authById.get(user.id)?.last_sign_in_at,
      }))
    )
  } catch (error: unknown) {
    console.error('Error fetching users:', error)
    return NextResponse.json({ error: 'Failed to fetch users' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireUser(request, ['admin', 'owner'])
    if (!auth.ok) return auth.response
    const { admin, user: caller } = auth

    const { email, display_name, role, venue_ids } = await request.json()

    if (!email || !display_name || !role) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }
    if (!['staff', 'admin', 'owner'].includes(role)) {
      return NextResponse.json({ error: 'Invalid role' }, { status: 400 })
    }

    const denied = await ownerGuard(admin, caller, { newRole: role })
    if (denied) return denied

    // The handle_new_user trigger creates the profile in the same transaction.
    const { data: created, error: authError } = await admin.auth.admin.createUser({
      email,
      // Never shown to anyone: the user chooses their own through the welcome email
      password: `${randomUUID()}Aa1!`,
      email_confirm: true,
      user_metadata: { full_name: display_name, name: display_name, display_name, role },
    })
    if (authError) {
      return NextResponse.json({ error: authError.message }, { status: 400 })
    }

    const { error: profileError } = await admin.rpc('upsert_user_profile', {
      p_user_id: created.user.id,
      p_email: email,
      p_display_name: display_name,
      p_role: role,
      p_approved: true,
      p_approved_by: caller.id,
      p_approved_at: new Date().toISOString(),
      p_venue_ids: Array.isArray(venue_ids) ? venue_ids : [],
    })
    if (profileError) {
      // Do not leave a login behind without a usable profile
      await admin.auth.admin.deleteUser(created.user.id)
      throw profileError
    }

    const emails = await sendUserCreatedEmails(admin, {
      email,
      displayName: display_name,
      role,
      createdBy: caller.email,
    })

    return NextResponse.json({ id: created.user.id, email, ...emails })
  } catch (error: unknown) {
    console.error('Error creating user:', error)
    return NextResponse.json({ error: 'Failed to create user' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await requireUser(request, ['admin', 'owner'])
    if (!auth.ok) return auth.response
    const { admin: supabaseAdmin, user: caller } = auth

    const { userId, display_name, role, venue_ids, password } = await request.json()

    if (!userId) {
      return NextResponse.json(
        { error: 'User ID is required' },
        { status: 400 }
      )
    }

    if (role !== undefined && !['staff', 'admin', 'owner'].includes(role)) {
      return NextResponse.json({ error: 'Invalid role' }, { status: 400 })
    }

    const denied = await ownerGuard(supabaseAdmin, caller, { userId, newRole: role })
    if (denied) return denied

    // Update user profile
    const updateData: Record<string, unknown> = {}
    if (display_name !== undefined) updateData.display_name = display_name
    if (role !== undefined) updateData.role = role
    if (venue_ids !== undefined) updateData.venue_ids = venue_ids

    const { data: userData, error: profileError } = await supabaseAdmin
      .from('users')
      .update(updateData)
      .eq('id', userId)
      .select()
      .single()

    if (profileError) throw profileError

    // Update password if provided
    if (password) {
      const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(userId, {
        password
      })

      if (authError) throw authError
    }

    return NextResponse.json(userData)
  } catch (error: unknown) {
    console.error('Error updating user:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to update user' },
      { status: 500 }
    )
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireUser(request, ['admin', 'owner'])
    if (!auth.ok) return auth.response
    const { admin, user: caller } = auth

    const userId = request.nextUrl.searchParams.get('userId')
    if (!userId) {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400 })
    }
    if (userId === caller.id) {
      return NextResponse.json({ error: 'You cannot delete your own account' }, { status: 400 })
    }

    const denied = await ownerGuard(admin, caller, { userId })
    if (denied) return denied

    const { data: target } = await admin
      .from('users')
      .select('email, display_name, role')
      .eq('id', userId)
      .single()

    // Reports outlive their author: hand them to the person doing the deletion.
    // Both tables reference the author, so skipping one would block the deletion.
    for (const table of ['daily_reports', 'cash_reports']) {
      const { error } = await admin
        .from(table)
        .update({ created_by: caller.id })
        .eq('created_by', userId)
      if (error) throw error
    }

    const { error: profileError } = await admin.from('users').delete().eq('id', userId)
    if (profileError) throw profileError

    const { error: authError } = await admin.auth.admin.deleteUser(userId)
    if (authError && authError.status !== 404) throw authError

    if (target) {
      await sendUserDeletedNotice(admin, {
        email: target.email,
        displayName: target.display_name,
        role: target.role,
        deletedBy: caller.email,
      })
    }

    return NextResponse.json({ success: true })
  } catch (error: unknown) {
    console.error('Error deleting user:', error)
    return NextResponse.json({ error: 'Failed to delete user' }, { status: 500 })
  }
}
