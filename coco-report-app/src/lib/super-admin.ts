/** Accounts that can always approve and manage users, whatever their role. */
export const SUPER_ADMIN_EMAILS = ['admin@thoughtbulb.dev', 'shetty.aneet@gmail.com']

export function isSuperAdminEmail(email: string | null | undefined): boolean {
  return Boolean(email && SUPER_ADMIN_EMAILS.includes(email.toLowerCase()))
}
