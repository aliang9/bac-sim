/**
 * Core types for the baccarat engine.
 *
 * A shoe is represented as counts over 10 rank classes, not 52 card identities:
 * index 0 is the zero-value class (10/J/Q/K, 128 cards in an 8-deck shoe),
 * indices 1..9 are A through 9. Baccarat has no suits and no rank distinction
 * beyond point value, so this is a lossless representation for every question
 * the solver is ever asked.
 */

/** Baccarat point value of a card: 0 covers 10/J/Q/K. */
export type RankClass = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9

/** Counts of each rank class remaining, length 10. */
export type Counts = Int32Array | number[]

export const RANK_CLASSES = 10
export const CARDS_PER_DECK_BY_CLASS = [16, 4, 4, 4, 4, 4, 4, 4, 4, 4] as const

export function freshShoeCounts(decks = 8): Int32Array {
  const c = new Int32Array(RANK_CLASSES)
  for (let r = 0; r < RANK_CLASSES; r++) c[r] = CARDS_PER_DECK_BY_CLASS[r] * decks
  return c
}

export function totalCards(counts: Counts): number {
  let n = 0
  for (let r = 0; r < RANK_CLASSES; r++) n += counts[r]
  return n
}

/**
 * The complete result of a settled hand, from the point of view of anything
 * that could ever need to be paid.
 *
 * Everything any known baccarat wager resolves on is derivable from these four
 * numbers: naturals are 2-card totals of 8 or 9, Dragon 7 is a banker 3-card 7,
 * Panda 8 a player 3-card 8, Dragon Bonus margins are total differences. That
 * is why the solver's output distribution is only 400 cells wide.
 */
export interface Outcome {
  playerTotal: number
  bankerTotal: number
  /** 2 or 3 */
  playerCards: number
  /** 2 or 3 */
  bankerCards: number
}

export type Winner = 'banker' | 'player' | 'tie'

/** playerTotal(10) x bankerTotal(10) x playerCards(2) x bankerCards(2) */
export const OUTCOME_SPACE = 400

export function outcomeIndex(
  playerTotal: number,
  bankerTotal: number,
  playerCards: number,
  bankerCards: number,
): number {
  return ((playerTotal * 10 + bankerTotal) * 2 + (playerCards - 2)) * 2 + (bankerCards - 2)
}

export function decodeOutcome(index: number): Outcome {
  const bankerCards = (index % 2) + 2
  const playerCards = (Math.floor(index / 2) % 2) + 2
  const rest = Math.floor(index / 4)
  return {
    playerTotal: Math.floor(rest / 10),
    bankerTotal: rest % 10,
    playerCards,
    bankerCards,
  }
}

export function winnerOf(o: Outcome): Winner {
  if (o.bankerTotal > o.playerTotal) return 'banker'
  if (o.playerTotal > o.bankerTotal) return 'player'
  return 'tie'
}

/** A hand as actually dealt, for the table UI. Card values are rank classes. */
export interface DealtHand {
  playerCards: RankClass[]
  bankerCards: RankClass[]
  outcome: Outcome
  winner: Winner
}
