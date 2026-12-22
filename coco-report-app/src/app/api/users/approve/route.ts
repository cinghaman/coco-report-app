import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'
import { sendApprovedEmail } from '@/lib/user-emails'

export async function POST(request: NextRequest) {
  try {
    const auth = await requireUser(request)
    if (!auth.ok) return auth.response
    const { admin, user } = auth
    if (!user.isSuperAdmin) {
      return NextResponse.json({ error: 'Super admin access required' }, { status: 403 })
    }

    const { userId, approved } = await request.json()
    if (!userId || typeof approved !== 'boolean') {
      return NextResponse.json(
        { error: 'Missing required fields: userId, approved' },
        { status: 400 }
      )
    }

    const { data: updated, error } = await admin
      .from('users')
      .update({
        approved,
        approved_by: approved ? user.id : null,
        approved_at: approved ? new Date().toISOString() : null,
      })
      .eq('id', userId)
      .select('email, display_name')
      .single()
    if (error) throw error

    if (approved) {
      await sendApprovedEmail({ email: updated.email, displayName: updated.display_name })
    }
    return NextResponse.json({ success: true })
  } catch (error: unknown) {
    console.error('Error updating user approval:', error)
    return NextResponse.json({ error: 'Failed to update user approval' }, { status: 500 })
  }
}
