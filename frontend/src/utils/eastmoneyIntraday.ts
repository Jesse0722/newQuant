// These are the market IDs used by Eastmoney's independent h5 chart page,
// which differ from the IDs used by its quote APIs.
const CHART_MARKETS: Record<string, string> = { SH: '1', SZ: '2' }

export const eastmoneyIntradayUrl = (tsCode: string): string | null => {
  const match = /^(\d{6})\.(SH|SZ)$/.exec(tsCode)
  if (!match) return null
  const [, code, exchange] = match
  const params = new URLSearchParams({ code, market: CHART_MARKETS[exchange], type: 'r' })
  return `https://quote.eastmoney.com/basic/h5chart-iframe.html?${params}`
}
