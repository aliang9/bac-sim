import { OUTCOME_SPACE, decodeOutcome, winnerOf, type Outcome, type Winner } from '../engine/types'

/**
 * Pricing a wager from a solved distribution.
 *
 * Paytables are data, never code (see src/games/*.json). A bet declares an
 * ordered list of tiers; each tier is a predicate over the settled hand plus a
 * net payout in units. The first matching tier pays. That is enough to express
 * every baccarat wager the author is aware of, including ones this codebase
 * has never seen, which is the point: the second variant Arthur played at
 * Bally's could not be identified from memory, so adding it must be data entry
 * rather than a rewrite.
 */

export interface RangeComparison {
  in?: (number | string)[]
  gte?: number
  lte?: number
  gt?: number
  lt?: number
  ne?: number | string
}

export type Comparison = number | string | boolean | RangeComparison

/** All keys are ANDed. An empty object matches everything (use as a catch-all). */
export type Condition = Record<string, Comparison>

export interface Tier {
  label: string
  when: Condition
  /** Net units won. -1 loses the stake, 0 pushes, 8 means "8 to 1". */
  payout: number
}

export interface BetDefinition {
  id: string
  name: string
  /** Compact label for the felt, where the full name will not fit. */
  short?: string
  /** Chinese label for the felt, where the game has one. */
  cjk?: string
  group: 'main' | 'side'
  /** Bets in the same slot are alternative rulesets for the same wager. */
  slot?: string
  note?: string
  /** Published house edge for the 8-deck game, used only by the audit view. */
  published?: number
  tiers: Tier[]
}

/** Every field a tier predicate may reference. Derived, nothing stored. */
export interface HandFacts extends Outcome {
  winner: Winner
  playerNatural: boolean
  bankerNatural: boolean
  anyNatural: boolean
  /** playerTotal - bankerTotal; negative when the banker wins. */
  playerMargin: number
  bankerMargin: number
  totalCards: number
}

export function factsOf(o: Outcome): HandFacts {
  const winner = winnerOf(o)
  const playerNatural = o.playerCards === 2 && o.playerTotal >= 8
  const bankerNatural = o.bankerCards === 2 && o.bankerTotal >= 8
  return {
    ...o,
    winner,
    playerNatural,
    bankerNatural,
    anyNatural: playerNatural || bankerNatural,
    playerMargin: o.playerTotal - o.bankerTotal,
    bankerMargin: o.bankerTotal - o.playerTotal,
    totalCards: o.playerCards + o.bankerCards,
  }
}

function matchOne(value: unknown, cmp: Comparison): boolean {
  if (cmp === null || typeof cmp !== 'object') return value === cmp
  if (cmp.in) return cmp.in.includes(value as string | number)
  const v = value as number
  if (cmp.gte !== undefined && !(v >= cmp.gte)) return false
  if (cmp.lte !== undefined && !(v <= cmp.lte)) return false
  if (cmp.gt !== undefined && !(v > cmp.gt)) return false
  if (cmp.lt !== undefined && !(v < cmp.lt)) return false
  if (cmp.ne !== undefined && value === cmp.ne) return false
  return true
}

export function matches(facts: HandFacts, when: Condition): boolean {
  for (const key of Object.keys(when)) {
    if (!(key in facts)) throw new Error(`unknown predicate field "${key}"`)
    if (!matchOne((facts as unknown as Record<string, unknown>)[key], when[key])) return false
  }
  return true
}

/** Index of the tier that pays this hand, or -1 if the bet declares no default. */
export function tierFor(def: BetDefinition, facts: HandFacts): number {
  for (let t = 0; t < def.tiers.length; t++) {
    if (matches(facts, def.tiers[t].when)) return t
  }
  return -1
}

/** Precomputed payout per outcome cell — the hot path for the Monte Carlo. */
export function payoutTable(def: BetDefinition): Float64Array {
  const table = new Float64Array(OUTCOME_SPACE)
  for (let i = 0; i < OUTCOME_SPACE; i++) {
    const t = tierFor(def, factsOf(decodeOutcome(i)))
    table[i] = t < 0 ? 0 : def.tiers[t].payout
  }
  return table
}

export interface TierResult {
  label: string
  payout: number
  probability: number
}

export interface BetPricing {
  id: string
  name: string
  short?: string
  cjk?: string
  group: 'main' | 'side'
  slot?: string
  note?: string
  published?: number
  tiers: TierResult[]
  /** Expected net units per unit staked. Negative for every bet on the floor. */
  ev: number
  /** -ev, expressed against the amount originally wagered. */
  houseEdge: number
  /** -ev against the amount actually resolved, i.e. excluding pushes. */
  elementOfRisk: number
  /** Standard deviation of the per-hand result, in units. */
  sd: number
  /** P(the bet pays anything at all). */
  hitFrequency: number
  pushFrequency: number
}

export function priceBet(def: BetDefinition, dist: Float64Array): BetPricing {
  const tiers: TierResult[] = def.tiers.map((t) => ({
    label: t.label,
    payout: t.payout,
    probability: 0,
  }))
  let ev = 0
  let ev2 = 0
  let hit = 0
  let push = 0

  for (let i = 0; i < OUTCOME_SPACE; i++) {
    const p = dist[i]
    if (p === 0) continue
    const t = tierFor(def, factsOf(decodeOutcome(i)))
    if (t < 0) continue
    tiers[t].probability += p
    const payout = def.tiers[t].payout
    ev += p * payout
    ev2 += p * payout * payout
    if (payout > 0) hit += p
    else if (payout === 0) push += p
  }

  const variance = Math.max(0, ev2 - ev * ev)
  return {
    id: def.id,
    name: def.name,
    short: def.short,
    cjk: def.cjk,
    group: def.group,
    slot: def.slot,
    note: def.note,
    published: def.published,
    tiers,
    ev,
    houseEdge: -ev,
    elementOfRisk: push < 1 ? -ev / (1 - push) : 0,
    sd: Math.sqrt(variance),
    hitFrequency: hit,
    pushFrequency: push,
  }
}

export function priceAll(defs: BetDefinition[], dist: Float64Array): BetPricing[] {
  return defs.map((d) => priceBet(d, dist))
}
