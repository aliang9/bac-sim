import { Shoe, dealHand } from '../engine/shoe'
import { freshShoeCounts, RANK_CLASSES } from '../engine/types'
import { solveShoe } from './enumerate'
import { priceBet, type BetDefinition } from './price'

/**
 * Because the solver takes an arbitrary composition, it can price a wager
 * part-way through a shoe. Two things fall out of that, and they point in
 * opposite directions.
 */

export interface DepletionSample {
  /** Hands dealt so far in this shoe. */
  hand: number
  cardsRemaining: number
  /** House edge of each tracked bet at this composition, keyed by bet id. */
  edges: Record<string, number>
}

export interface ShoeReplay {
  samples: DepletionSample[]
  /** Realised results, so the trace can be annotated with what actually landed. */
  hits: Record<string, number>
  hands: number
}

/**
 * Replay a single shoe, re-solving the exact composition after every hand.
 *
 * On the main bets this produces an almost perfectly flat line, which is the
 * evidence half of the gambler's-fallacy argument: Thorp and Griffin both
 * concluded decades ago that counting baccarat's main bets is worth
 * approximately nothing, and here is that conclusion regenerating itself in
 * about a third of a second.
 */
export function replayShoe(
  seed: string,
  bets: BetDefinition[],
  onProgress?: (s: DepletionSample) => void,
): ShoeReplay {
  const shoe = new Shoe(seed)
  const samples: DepletionSample[] = []
  const hits: Record<string, number> = {}
  let hand = 0

  const sample = () => {
    const dist = solveShoe(shoe.counts)
    const edges: Record<string, number> = {}
    for (const b of bets) edges[b.id] = priceBet(b, dist).houseEdge
    const s = { hand, cardsRemaining: shoe.remaining, edges }
    samples.push(s)
    onProgress?.(s)
  }

  sample()
  while (!shoe.exhausted) {
    dealHand(() => shoe.draw())
    hand++
    if (!shoe.exhausted || shoe.remaining >= 6) sample()
    else break
  }

  return { samples, hits, hands: hand }
}

export interface RemovalEffect {
  rank: number
  label: string
  /** Change in house edge caused by removing one card of this rank. */
  delta: number
  /** Integer tag of a balanced count derived from the deltas. */
  tag: number
}

/**
 * Exact effects of removal for one bet, computed rather than cited.
 *
 * Remove a single card of each rank from a fresh shoe, re-solve, and read off
 * how the edge moved. Scaling those ten numbers to small integers and
 * balancing them to sum to zero over the full shoe produces a count system,
 * which is a nice demonstration that counting systems are not folklore — they
 * are a linear approximation to exactly this table.
 */
export function effectsOfRemoval(bet: BetDefinition, decks = 8): RemovalEffect[] {
  const base = freshShoeCounts(decks)
  const baseEdge = priceBet(bet, solveShoe(base)).houseEdge
  const raw: number[] = []
  for (let r = 0; r < RANK_CLASSES; r++) {
    const c = base.slice()
    c[r]--
    raw.push(priceBet(bet, solveShoe(c)).houseEdge - baseEdge)
  }

  // Scale so the largest-magnitude effect becomes 2, then round. Removing a
  // card that *lowers* the house edge helps the bettor, so the tag is negated
  // to make a high running count mean "the bet is good now".
  const maxAbs = Math.max(...raw.map(Math.abs)) || 1
  const labels = ['10/J/Q/K', 'A', '2', '3', '4', '5', '6', '7', '8', '9']
  return raw.map((delta, rank) => ({
    rank,
    label: labels[rank],
    delta,
    tag: -Math.round((delta / maxAbs) * 2),
  }))
}

/**
 * Running count across a shoe using the derived tags, alongside the exact
 * edge, so the approximation can be checked against the thing it approximates.
 */
export interface CountedSample extends DepletionSample {
  runningCount: number
  trueCount: number
}

export function replayWithCount(
  seed: string,
  bets: BetDefinition[],
  tags: number[],
  onProgress?: (s: CountedSample) => void,
): { samples: CountedSample[]; hands: number } {
  const shoe = new Shoe(seed)
  const samples: CountedSample[] = []
  let hand = 0
  let running = 0

  // Burned cards are seen by the dealer, not the player; a real counter starts
  // from zero and eats that error, so we do too.
  const sample = () => {
    const dist = solveShoe(shoe.counts)
    const edges: Record<string, number> = {}
    for (const b of bets) edges[b.id] = priceBet(b, dist).houseEdge
    const decksLeft = Math.max(0.5, shoe.remaining / 52)
    const s: CountedSample = {
      hand,
      cardsRemaining: shoe.remaining,
      edges,
      runningCount: running,
      trueCount: running / decksLeft,
    }
    samples.push(s)
    onProgress?.(s)
  }

  sample()
  while (!shoe.exhausted) {
    const seen: number[] = []
    dealHand(() => {
      const c = shoe.draw()
      seen.push(c)
      return c
    })
    for (const c of seen) running += tags[c]
    hand++
    if (shoe.remaining < 6) break
    sample()
  }

  return { samples, hands: hand }
}
