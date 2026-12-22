/** PLN with visible thousands commas: 1,081,769.27 zł */
export function formatPln(amount: number): string {
  const value = Number(amount) || 0
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
  return `${formatted} zł`
}

/**
 * Parse a typed amount. Accepts "12.50", "12,50", "1 234,50", "1,234.50" and "1.234,50".
 * Empty input is 0; anything that is not a number is NaN so the form can reject it.
 */
export function parseMoney(raw: string): number {
  let text = raw.replace(/[\s\u00a0]|zł/gi, '')
  if (text === '') return 0

  const comma = text.lastIndexOf(',')
  const dot = text.lastIndexOf('.')
  if (comma !== -1 && dot !== -1) {
    // Both present: the last one is the decimal separator
    text = comma > dot ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '')
  } else if (/^-?\d{1,3}(,\d{3})+$/.test(text)) {
    text = text.replace(/,/g, '') // 1,234 as the app itself displays thousands
  } else {
    text = text.replace(',', '.')
  }
  return /^-?(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN
}
