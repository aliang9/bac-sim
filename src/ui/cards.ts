import type { RankClass } from '../engine/types'

/**
 * The engine only knows point values; a card on the felt needs a face. The
 * display rank and suit are derived deterministically from the seed and the
 * card's position in the session, so a replayed seed deals not merely the same
 * totals but the same cards.
 */

const ZERO_FACES = ['10', 'J', 'Q', 'K']
const SUITS = ['♠', '♥', '♦', '♣']
const RANK_FACES = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9']

export interface CardFace {
  rank: RankClass
  label: string
  suit: string
  red: boolean
}

function mix(a: number, b: number): number {
  let h = (a ^ (b * 0x9e3779b1)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0
  return (h ^ (h >>> 16)) >>> 0
}

export function faceFor(rank: RankClass, salt: number): CardFace {
  const h = mix(rank + 1, salt)
  const suitIndex = h % 4
  const label = rank === 0 ? ZERO_FACES[(h >>> 3) % 4] : RANK_FACES[rank]
  return { rank, label, suit: SUITS[suitIndex], red: suitIndex === 1 || suitIndex === 2 }
}

/** Point value as printed under the pip — the whole trick of the game. */
export function pointLabel(rank: RankClass): string {
  return rank === 0 ? '0' : String(rank)
}
