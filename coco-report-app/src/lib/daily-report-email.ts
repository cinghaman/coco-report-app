import { APP_URL } from '@/lib/app-url'
import { FORMULAS, type DailyReportTotals } from '@/lib/daily-report-totals'
import { escapeHtml } from '@/lib/html'
import { formatPln } from '@/lib/money'

const table = (rows: [string, number, string][]) => `
  <table style="border-collapse: collapse; margin-bottom: 16px;">
    ${rows
      .map(
        ([label, amount, formula]) => `
    <tr><td style="padding: 6px 12px 6px 0;"><strong>${label}</strong></td><td style="padding: 6px 0;">${formatPln(amount)}</td></tr>
    <tr><td style="padding: 2px 12px 2px 0; font-size: 12px; color: #666;" colspan="2">${formula}</td></tr>`
      )
      .join('')}
  </table>`

export function buildDailyReportEmail(report: {
  id: string
  action: 'Created' | 'Updated'
  venueName: string
  date: string
  author: string
  totals: DailyReportTotals
}): { subject: string; html: string } {
  const { action, venueName, date, totals } = report
  return {
    subject: `EOD Report ${action} - ${venueName} - ${date}`,
    html: `
      <h2>EOD Report ${action}</h2>
      <p><strong>Venue:</strong> ${escapeHtml(venueName)}</p>
      <p><strong>Date:</strong> ${escapeHtml(date)}</p>
      <p><strong>${action} by:</strong> ${escapeHtml(report.author)}</p>
      <p><strong>Status:</strong> Submitted</p>
      <p><strong>Total Sales (Gross):</strong> ${formatPln(totals.grossSales)}</p>
      <p style="font-size: 12px; color: #666; margin-top: -8px;">${FORMULAS.grossSales}</p>
      <h3>Mini Calculations</h3>
      ${table([
        ['Total Service', totals.service, FORMULAS.service],
        ['Total Card Payment', totals.cards, FORMULAS.cards],
        ["Today's cash", totals.todaysCash, FORMULAS.todaysCash],
        ['Total Income from Delivery Apps', totals.delivery, FORMULAS.delivery],
      ])}
      <h3>End of Day Sales</h3>
      ${table([
        ['Gross Revenue', totals.grossRevenue, FORMULAS.grossRevenue],
        ['Net Revenue', totals.netRevenue, FORMULAS.netRevenue],
      ])}
      <p><a href="${APP_URL}/reports/${report.id}" target="_blank">View Report</a></p>`,
  }
}
