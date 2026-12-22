/**
 * Public address used in email links. VERCEL_URL is deliberately not used: it is
 * the address of one deployment, not of the live site.
 */
export const APP_URL = (
  process.env.NEXT_PUBLIC_APP_URL || 'https://coco-report-app.vercel.app'
).replace(/\/$/, '')
