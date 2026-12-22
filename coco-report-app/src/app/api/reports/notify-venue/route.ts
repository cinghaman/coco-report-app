import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'
import { notifyVenue } from '@/lib/notify-venue'

/**
 * Send a venue-scoped report notification. Recipients are resolved on the server
 * because staff cannot read other users' profiles.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireUser(request)
    if (!auth.ok) return auth.response
    const { admin, user } = auth

    const { venueId, subject, html } = (await request.json()) as Record<string, string | undefined>
    if (!venueId || !subject || !html) {
      return NextResponse.json(
        { error: 'Missing required fields: venueId, subject, html' },
        { status: 400 }
      )
    }
    if (user.role !== 'owner' && !user.venueIds.includes(venueId)) {
      return NextResponse.json({ error: 'Access denied for this venue' }, { status: 403 })
    }

    const { recipients, sent } = await notifyVenue(admin, venueId, subject, html)
    if (recipients > 0 && sent === 0) {
      return NextResponse.json({ error: 'Email could not be sent' }, { status: 502 })
    }
    return NextResponse.json({ recipients, sent })
  } catch (error: unknown) {
    console.error('notify-venue error:', error)
    return NextResponse.json({ error: 'Email could not be sent' }, { status: 500 })
  }
}
