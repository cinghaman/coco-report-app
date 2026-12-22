import type { SupabaseClient } from '@supabase/supabase-js'
import { sendMailgunEmails } from '@/lib/mailgun-send'
import {
  fetchVenueNameById,
  getVenueNotificationEmails,
  venueEmailFromName,
} from '@/lib/report-notifications'

/** Email the admins/owners assigned to a venue, from that venue's sender name. */
export async function notifyVenue(
  admin: SupabaseClient,
  venueId: string,
  subject: string,
  html: string
): Promise<{ recipients: number; sent: number }> {
  const { data: users, error } = await admin
    .from('users')
    .select('email, role, venue_ids')
    .in('role', ['admin', 'owner'])
  if (error) throw error

  const to = getVenueNotificationEmails(users ?? [], venueId)
  if (to.length === 0) return { recipients: 0, sent: 0 }

  const fromName = venueEmailFromName(await fetchVenueNameById(admin, venueId))
  const { sent } = await sendMailgunEmails({ to, subject, html, fromName })
  return { recipients: to.length, sent }
}
