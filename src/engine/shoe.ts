import { PCG32 } from './rng'
import {
  addCard,
  bankerDrawsAfterPlayerDraws,
  bankerDrawsAfterPlayerStands,
  isNatural,
  playerDraws,
} from './rules'
import {
  type Counts,
  type DealtHand,
  type RankClass,
  RANK_CLASSES,
  freshShoeCounts,
  outcomeIndex,
  decodeOutcome,
  winnerOf,
} from './types'

/**
 * An 8-deck shoe with a cut card. Cards are drawn from the remaining-count
 * vector rather than from a materialised 416-card array; drawing rank r with
 * probability count[r]/N is distributionally identical to shuffling, and it
 * keeps the depletion API (which wants the count vector anyway) free.
 */
export class Shoe {
  readonly decks: number
  counts: Int32Array
  private rng: PCG32
  /** Cards dealt since the last shuffle. */
  dealt = 0
  /** Cut-card position: once dealt >= this, the shoe finishes after the hand. */
  cutAt: number
  /** Cards burned at the top of the shoe, for display. */
  burned: RankClass[] = []

  constructor(seed: string, decks = 8, penetrationCards = 14) {
    this.decks = decks
    this.rng = new PCG32(seed, 0x9e3779b9)
    this.counts = freshShoeCounts(decks)
    this.cutAt = decks * 52 - penetrationCards
    this.burn()
  }

  get remaining(): number {
    let n = 0
    for (let r = 0; r < RANK_CLASSES; r++) n += this.counts[r]
    return n
  }

  get exhausted(): boolean {
    return this.dealt >= this.cutAt || this.remaining < 6
  }

  /** Fraction of the shoe consumed, for the header readout. */
  get penetration(): number {
    return Math.min(1, this.dealt / this.cutAt)
  }

  /**
   * Casino procedure: turn the top card, burn that many more (a 0-value card
   * burns ten). Cosmetically irrelevant to the math, but the depletion module
   * is about exactly this kind of detail, so we do it properly.
   */
  private burn() {
    const first = this.draw()
    const n = first === 0 ? 10 : first
    this.burned = [first]
    for (let i = 0; i < n && this.remaining > 0; i++) this.burned.push(this.draw())
  }

  draw(): RankClass {
    const n = this.remaining
    if (n <= 0) throw new Error('shoe exhausted')
    let k = this.rng.nextInt(n)
    for (let r = 0; r < RANK_CLASSES; r++) {
      k -= this.counts[r]
      if (k < 0) {
        this.counts[r]--
        this.dealt++
        return r as RankClass
      }
    }
    throw new Error('unreachable')
  }

  /** Snapshot of the composition, for pricing mid-shoe. */
  composition(): Int32Array {
    return this.counts.slice()
  }
}

/**
 * Deal one complete hand from a source of cards. Kept separate from Shoe so
 * that the Monte Carlo, the table UI and the tests all settle hands through
 * exactly one code path.
 */
export function dealHand(draw: () => RankClass): DealtHand {
  const p: RankClass[] = [draw(), draw()]
  const b: RankClass[] = [draw(), draw()]
  let pt = addCard(p[0], p[1])
  let bt = addCard(b[0], b[1])

  if (!isNatural(pt, 2) && !isNatural(bt, 2)) {
    if (playerDraws(pt)) {
      const third = draw()
      p.push(third)
      pt = addCard(pt, third)
      if (bankerDrawsAfterPlayerDraws(bt, third)) {
        const bthird = draw()
        b.push(bthird)
        bt = addCard(bt, bthird)
      }
    } else if (bankerDrawsAfterPlayerStands(bt)) {
      const bthird = draw()
      b.push(bthird)
      bt = addCard(bt, bthird)
    }
  }

  const outcome = { playerTotal: pt, bankerTotal: bt, playerCards: p.length, bankerCards: b.length }
  return { playerCards: p, bankerCards: b, outcome, winner: winnerOf(outcome) }
}

export function handIndex(h: DealtHand): number {
  const o = h.outcome
  return outcomeIndex(o.playerTotal, o.bankerTotal, o.playerCards, o.bankerCards)
}

/** Deal from an explicit count vector using an RNG — used by the Monte Carlo. */
export function makeDrawer(counts: Counts, rng: PCG32): () => RankClass {
  let n = 0
  for (let r = 0; r < RANK_CLASSES; r++) n += counts[r]
  return () => {
    let k = rng.nextInt(n)
    for (let r = 0; r < RANK_CLASSES; r++) {
      k -= counts[r]
      if (k < 0) {
        counts[r]--
        n--
        return r as RankClass
      }
    }
    throw new Error('shoe exhausted')
  }
}

export { decodeOutcome }
