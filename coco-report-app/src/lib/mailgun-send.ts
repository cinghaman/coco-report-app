import Mailgun from 'mailgun.js'
import FormData from 'form-data'

export type MailgunSendResult = {
  recipient: string
  success: boolean
  id?: string
  error?: string
}

/** Send an email to each recipient separately, so addresses are not shared between them. */
export async function sendMailgunEmails(params: {
  to: string | string[]
  subject: string
  html: string
  fromName?: string
}): Promise<{ message: string; sent: number; results: MailgunSendResult[] }> {
  const key = process.env.MAILGUN_API_KEY
  if (!key) throw new Error('MAILGUN_API_KEY is not configured')

  const domain = process.env.MAILGUN_DOMAIN || 'coco-notifications.info'
  const fromEmail = process.env.MAILGUN_FROM_EMAIL || `postmaster@${domain}`
  const fromName =
    params.fromName?.trim() || process.env.MAILGUN_FROM_NAME || 'Coco Reporting'

  const mg = new Mailgun(FormData).client({
    username: 'api',
    key,
    url: process.env.MAILGUN_API_URL || 'https://api.eu.mailgun.net',
  })

  const recipients = [...new Set([params.to].flat())]
  const results = await Promise.all(
    recipients.map(async (recipient): Promise<MailgunSendResult> => {
      try {
        const data = await mg.messages.create(domain, {
          from: `${fromName} <${fromEmail}>`,
          to: recipient,
          subject: params.subject,
          html: params.html,
        })
        return { recipient, success: true, id: data.id }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unknown error'
        console.error('Mailgun send failed:', message)
        return { recipient, success: false, error: message }
      }
    })
  )

  const sent = results.filter((r) => r.success).length
  return { message: `Email sent to ${sent} of ${results.length} recipients`, sent, results }
}
