import type { BetDefinition } from '../solver/price'

/**
 * The paytable registry. Every JSON file in this directory contributes bets;
 * dropping a new file in is the whole procedure for teaching the app a wager
 * it has never seen. No house edge is ever written down here — only the
 * conditions and the payouts, because the numbers are the solver's job.
 */
const modules = import.meta.glob<{ bets: BetDefinition[] }>('./*.json', { eager: true })

export const BETS: BetDefinition[] = Object.keys(modules)
  .sort()
  .flatMap((path) => modules[path].bets ?? [])

export const BETS_BY_ID: Record<string, BetDefinition> = Object.fromEntries(
  BETS.map((b) => [b.id, b]),
)

export function betsFor(variant: 'ez' | 'commission'): BetDefinition[] {
  const bankerId = variant === 'ez' ? 'banker_ez' : 'banker'
  return BETS.filter((b) => b.slot !== 'banker' || b.id === bankerId)
}

/**
 * Felt layout, in reading order. The banker slot resolves to whichever
 * ruleset is in play, so switching between EZ and the commission game swaps
 * the spot rather than adding one.
 */
export function feltOrder(variant: 'ez' | 'commission'): string[] {
  return [
    'player',
    variant === 'ez' ? 'banker_ez' : 'banker',
    'tie',
    'dragon7',
    'panda8',
    'dragon_bonus_player',
    'dragon_bonus_banker',
    'super6',
  ]
}
