import { authFetch } from '@/lib/auth-fetch'

/** Ask the server to email a venue's admins. Returns false instead of throwing: the report is already saved. */
export async function requestVenueEmail(venueId: string, subject: string, html: string): Promise<boolean> {
  try {
    const response = await authFetch('/api/reports/notify-venue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ venueId, subject, html }),
    })
    return response.ok
  } catch {
    return false
  }
}

/** Turn a Supabase save error into something the person filling in the form can act on. */
export function saveErrorMessage(error: unknown): string {
  const { code, message } = (error ?? {}) as { code?: string; message?: string }
  if (code === '23505') {
    return 'A report for this venue and date already exists. Open it from the dashboard to edit it.'
  }
  if (code === '42501') return 'You do not have permission to save a report for this venue.'
  return `The report was not completely saved${message ? `: ${message}` : ''}. Please try again.`
}
