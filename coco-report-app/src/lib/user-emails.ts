import type { SupabaseClient } from '@supabase/supabase-js'
import { APP_URL } from '@/lib/app-url'
import { escapeHtml } from '@/lib/html'
import { sendMailgunEmails } from '@/lib/mailgun-send'
import { SUPER_ADMIN_EMAILS } from '@/lib/super-admin'

const button = (href: string, label: string) =>
  `<p><a href="${href}" style="background-color: #10b981; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block; margin: 20px 0;">${label}</a></p>`

const signOff = '<p>Best regards,<br>Coco Reporting Team</p>'

/** Account emails must never break the action that triggered them. */
async function send(to: string | string[], subject: string, html: string): Promise<boolean> {
  try {
    const { sent } = await sendMailgunEmails({ to, subject, html })
    return sent > 0
  } catch (error) {
    console.error(`Could not send "${subject}":`, error)
    return false
  }
}

async function adminRecipients(admin: SupabaseClient): Promise<string[]> {
  const { data } = await admin.from('users').select('email').in('role', ['admin', 'owner'])
  const emails = (data ?? []).map((u) => u.email as string).filter(Boolean)
  return [...new Set([...emails, ...SUPER_ADMIN_EMAILS])]
}

export async function sendSignupNotice(
  admin: SupabaseClient,
  user: { email: string; displayName?: string | null }
) {
  return send(
    await adminRecipients(admin),
    `New User Signup - ${user.displayName || user.email}`,
    `<h2>New User Signup</h2>
     <p>A new user has signed up and is awaiting approval.</p>
     <p><strong>Name:</strong> ${escapeHtml(user.displayName) || 'N/A'}</p>
     <p><strong>Email:</strong> ${escapeHtml(user.email)}</p>
     ${button(`${APP_URL}/admin`, 'Review Users')}`
  )
}

export async function sendApprovedEmail(user: { email: string; displayName?: string | null }) {
  return send(
    user.email,
    'Account Approved - Coco Reporting System',
    `<h2>Account Approved</h2>
     <p>Hello ${escapeHtml(user.displayName || user.email)},</p>
     <p>Your account has been approved by an administrator. You can now log in.</p>
     ${button(`${APP_URL}/login`, 'Log In')}
     ${signOff}`
  )
}

export async function sendUserCreatedEmails(
  admin: SupabaseClient,
  user: { email: string; displayName: string; password: string; role: string; createdBy: string }
) {
  const [adminSent, welcomeSent] = await Promise.all([
    adminRecipients(admin).then((to) =>
      send(
        to,
        `New User Created - ${user.displayName}`,
        `<h2>New User Created</h2>
         <p><strong>Name:</strong> ${escapeHtml(user.displayName)}</p>
         <p><strong>Email:</strong> ${escapeHtml(user.email)}</p>
         <p><strong>Role:</strong> ${escapeHtml(user.role)}</p>
         <p><strong>Created by:</strong> ${escapeHtml(user.createdBy)}</p>
         <p>The user has been automatically approved and can now log in.</p>`
      )
    ),
    send(
      user.email,
      'Welcome to Coco Reporting System',
      `<h2>Welcome to Coco Reporting System!</h2>
       <p>Hello ${escapeHtml(user.displayName)},</p>
       <p>Your account has been created. Your login details:</p>
       <ul>
         <li><strong>Email:</strong> ${escapeHtml(user.email)}</li>
         <li><strong>Password:</strong> ${escapeHtml(user.password)}</li>
       </ul>
       <p>Please change your password after your first login, using "Forgot your password?" on the login page.</p>
       ${button(`${APP_URL}/login`, 'Log In')}
       ${signOff}`
    ),
  ])
  return { adminSent, welcomeSent }
}

export async function sendUserDeletedNotice(
  admin: SupabaseClient,
  user: { email: string; displayName?: string | null; role: string; deletedBy: string }
) {
  return send(
    await adminRecipients(admin),
    `User Deleted - ${user.displayName || user.email}`,
    `<h2>User Deleted</h2>
     <p><strong>Name:</strong> ${escapeHtml(user.displayName) || 'N/A'}</p>
     <p><strong>Email:</strong> ${escapeHtml(user.email)}</p>
     <p><strong>Role:</strong> ${escapeHtml(user.role)}</p>
     <p><strong>Deleted by:</strong> ${escapeHtml(user.deletedBy)}</p>
     <p>Their reports were kept and moved to the account that deleted them.</p>`
  )
}

export async function sendPasswordResetEmail(email: string, link: string) {
  return send(
    email,
    'Password Reset Request - Coco Reporting System',
    `<h2>Password Reset Request</h2>
     <p>We received a request to reset your Coco Reporting System password.</p>
     ${button(link, 'Reset Password')}
     <p>Or copy and paste this link into your browser:</p>
     <p style="word-break: break-all;">${link}</p>
     <p>This link expires in 1 hour. If you didn't ask for it, please ignore this email.</p>
     ${signOff}`
  )
}
