import { NextResponse, type NextRequest } from 'next/server'
import { requireUser } from '@/lib/api-auth'
import { escapeHtml } from '@/lib/html'
import { formatPln } from '@/lib/money'
import { notifyVenue } from '@/lib/notify-venue'
import { fetchVenueNameById } from '@/lib/report-notifications'

const KINDS = {
  daily_reports: {
    label: 'Report',
    amounts: [
      ['Gross Revenue', 'gross_revenue'],
      ['Net Revenue', 'net_revenue'],
    ],
  },
  cash_reports: {
    label: 'Cash Report',
    amounts: [['Opening cash (prior day)', 'cash_from_previous_day']],
  },
} as const

/** Shared DELETE handler for daily and cash reports. Child rows cascade in the database. */
export async function deleteReport(
  request: NextRequest,
  table: keyof typeof KINDS,
  id: string
): Promise<NextResponse> {
  try {
    const auth = await requireUser(request, ['admin', 'owner'])
    if (!auth.ok) return auth.response
    const { admin, user } = auth

    const { data: report } = await admin.from(table).select('*').eq('id', id).maybeSingle()
    if (!report || (user.role !== 'owner' && !user.venueIds.includes(report.venue_id))) {
      return NextResponse.json({ error: 'Report not found' }, { status: 404 })
    }

    const { error } = await admin.from(table).delete().eq('id', id)
    if (error) throw error

    try {
      const { label, amounts } = KINDS[table]
      const venueName = await fetchVenueNameById(admin, report.venue_id)
      const date = new Date(report.for_date).toLocaleDateString('pl-PL')
      const rows = amounts
        .map(([name, key]) => `<p><strong>${name}:</strong> ${formatPln(report[key])}</p>`)
        .join('')
      await notifyVenue(
        admin,
        report.venue_id,
        `${label} Deleted - ${venueName} - ${date}`,
        `<h2>${label} Deleted</h2>
         <p><strong>Venue:</strong> ${escapeHtml(venueName)}</p>
         <p><strong>Date:</strong> ${date}</p>
         <p><strong>Deleted by:</strong> ${escapeHtml(user.email)}</p>
         ${rows}
         <p>This report and all its data have been permanently deleted.</p>`
      )
    } catch (emailError) {
      // The report is already gone; a failed email must not look like a failed delete
      console.error('Deletion email failed:', emailError)
    }

    return NextResponse.json({ success: true })
  } catch (error: unknown) {
    console.error(`Error deleting from ${table}:`, error)
    return NextResponse.json({ error: 'Failed to delete report' }, { status: 500 })
  }
}
