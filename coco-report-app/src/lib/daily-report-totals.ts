import type { DailyReport } from '@/lib/supabase'
import { getTodaysCash } from '@/lib/todays-cash'

export const SALES_FIELDS = [
  ['card_1', 'Card 1'],
  ['card_2', 'Card 2'],
  ['cash', 'Cash'],
  ['flavor', 'Flavor sold'],
  ['cash_deposits', 'Cash Deposits'],
  ['przelew', 'Przelew'],
  ['glovo', 'Glovo'],
  ['uber', 'Uber'],
  ['wolt', 'Wolt'],
  ['pyszne', 'Pyszne'],
  ['bolt', 'Bolt'],
  ['total_sale_with_special_payment', 'Representacja 2'],
] as const

export type SalesField = (typeof SALES_FIELDS)[number][0]

/** Every figure derived from what the user typed. Formulas are shown next to the totals in the form. */
export function dailyReportTotals(
  sales: Pick<DailyReport, SalesField>,
  costs: { withdrawals: number; serviceKwotowy: number; service10Percent: number }
) {
  const cards = sales.card_1 + sales.card_2
  const delivery =
    (sales.przelew + sales.glovo + sales.uber + sales.wolt + sales.pyszne + sales.bolt) * 0.7
  const todaysCash = getTodaysCash(sales)
  const service = (costs.serviceKwotowy + costs.service10Percent) * 0.9
  const grossRevenue = cards + delivery + todaysCash
  return {
    grossSales: SALES_FIELDS.reduce((sum, [field]) => sum + sales[field], 0),
    cards,
    delivery,
    todaysCash,
    service,
    grossRevenue,
    netRevenue: grossRevenue - costs.withdrawals - service,
  }
}

export type DailyReportTotals = ReturnType<typeof dailyReportTotals>

export const FORMULAS = {
  grossSales: SALES_FIELDS.map(([, label]) => label).join(' + '),
  service: '(Service Kwotowy + Service 10%) × 0.90',
  cards: 'Card 1 + Card 2',
  todaysCash: 'Cash + Flavor sold + Cash Deposits + Representacja 2',
  delivery: '(Przelew + Glovo + Uber + Wolt + Pyszne + Bolt) × 0.70',
  grossRevenue:
    'Total Card Payment + Total Income from Delivery + Representacja 2 + Cash + Flavor sold + Cash Deposits',
  netRevenue: 'Gross Revenue - Total Withdrawals - Total Service',
}
