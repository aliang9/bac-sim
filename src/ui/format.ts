/** Formatting rules: tabular figures, fixed widths, nothing that reflows. */

export const pct = (x: number, dp = 3) => `${(x * 100).toFixed(dp)}%`

export const signedPct = (x: number, dp = 3) =>
  `${x >= 0 ? '+' : '−'}${(Math.abs(x) * 100).toFixed(dp)}%`

export const money = (x: number) =>
  `${x < 0 ? '−' : ''}$${Math.abs(Math.round(x)).toLocaleString('en-US')}`

export const signedMoney = (x: number) =>
  `${x > 0 ? '+' : x < 0 ? '−' : ''}$${Math.abs(Math.round(x)).toLocaleString('en-US')}`

export const compact = (n: number) => {
  if (n >= 1e9) return `${(n / 1e9).toFixed(n % 1e9 === 0 ? 0 : 1)}B`
  if (n >= 1e6) return `${(n / 1e6).toFixed(n % 1e6 === 0 ? 0 : 1)}M`
  if (n >= 1e3) return `${(n / 1e3).toFixed(n % 1e3 === 0 ? 0 : 1)}k`
  return String(n)
}

/** "1 in 44" reads better than "0.0225" for a thing you are waiting for. */
export const oneIn = (p: number) => (p > 0 ? `1 in ${Math.round(1 / p).toLocaleString()}` : '—')

export const CJK: Record<string, string> = {
  banker: '莊',
  player: '閒',
  tie: '和',
}
