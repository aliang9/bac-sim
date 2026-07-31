import { PCG32 } from '../engine/rng'
import { CARDS_PER_DECK_BY_CLASS, RANK_CLASSES } from '../engine/types'
import { bankerDrawsAfterPlayerDraws } from '../engine/rules'

/**
 * A materialised, shuffled shoe with a cut card, tuned for throughput.
 *
 * The Monte Carlo deals real cards out of real shoes rather than sampling from
 * the solver's answer. That costs speed, and it is the entire point: a
 * simulation that samples from the distribution it is meant to be checking has
 * proved nothing.
 */
export class FastShoe {
  readonly cards: Uint8Array
  readonly cut: number
  pos = 0
  shuffles = 0
  private rng: PCG32

  constructor(rng: PCG32, decks = 8, penetrationCards = 14) {
    const size = decks * 52
    this.cards = new Uint8Array(size)
    let k = 0
    for (let r = 0; r < RANK_CLASSES; r++) {
      const n = CARDS_PER_DECK_BY_CLASS[r] * decks
      for (let i = 0; i < n; i++) this.cards[k++] = r
    }
    this.cut = size - penetrationCards
    this.rng = rng
    this.shuffle()
  }

  shuffle() {
    const c = this.cards
    for (let i = c.length - 1; i > 0; i--) {
      const j = this.rng.nextInt(i + 1)
      const t = c[i]
      c[i] = c[j]
      c[j] = t
    }
    this.pos = 0
    this.shuffles++
    // Burn: turn the top card, discard that many more (a zero-value card burns ten).
    const first = c[this.pos++]
    this.pos += first === 0 ? 10 : first
  }

  /** True once the cut card has been reached; the caller reshuffles between hands. */
  get spent(): boolean {
    return this.pos >= this.cut
  }
}

/**
 * Deal one hand and return its 400-space outcome index. Written as a single
 * flat function with no allocation because it runs 10^7 times.
 */
export function dealFast(shoe: FastShoe): number {
  if (shoe.pos + 6 > shoe.cards.length) shoe.shuffle()
  const c = shoe.cards
  let i = shoe.pos
  const p1 = c[i++]
  const p2 = c[i++]
  const b1 = c[i++]
  const b2 = c[i++]
  let pt = (p1 + p2) % 10
  let bt = (b1 + b2) % 10
  let pc = 2
  let bc = 2

  if (pt < 8 && bt < 8) {
    if (pt <= 5) {
      const third = c[i++]
      pt = (pt + third) % 10
      pc = 3
      if (bankerDrawsAfterPlayerDraws(bt, third)) {
        bt = (bt + c[i++]) % 10
        bc = 3
      }
    } else if (bt <= 5) {
      bt = (bt + c[i++]) % 10
      bc = 3
    }
  }

  shoe.pos = i
  if (shoe.spent) shoe.shuffle()
  return ((pt * 10 + bt) * 2 + (pc - 2)) * 2 + (bc - 2)
}
