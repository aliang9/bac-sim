/**
 * The fixed drawing rules ("tableau"). No player decisions exist in baccarat;
 * this file is the entire strategy space of the game.
 *
 * This is where every baccarat implementation goes wrong, so it is written
 * once, exported, and used by both the exact solver and the Monte Carlo
 * dealer. If it is wrong, it is wrong identically in both, which is exactly
 * why the Python reference solver in reference/ exists as a third opinion.
 */

/** A natural is a two-card total of 8 or 9. Both hands stand immediately. */
export function isNatural(total: number, cards: number): boolean {
  return cards === 2 && total >= 8
}

/** Player draws on 0-5 and stands on 6-7 (given no natural is showing). */
export function playerDraws(playerTotal: number): boolean {
  return playerTotal <= 5
}

/** When the player stood on 6 or 7, the banker simply draws on 0-5. */
export function bankerDrawsAfterPlayerStands(bankerTotal: number): boolean {
  return bankerTotal <= 5
}

/**
 * When the player drew, the banker's decision depends on its own total and the
 * point value of the player's third card. Note that a 0-value third card
 * (10/J/Q/K) makes the banker draw only on 0-3.
 */
export function bankerDrawsAfterPlayerDraws(bankerTotal: number, playerThird: number): boolean {
  switch (bankerTotal) {
    case 0:
    case 1:
    case 2:
      return true
    case 3:
      return playerThird !== 8
    case 4:
      return playerThird >= 2 && playerThird <= 7
    case 5:
      return playerThird >= 4 && playerThird <= 7
    case 6:
      return playerThird === 6 || playerThird === 7
    default:
      // 7, 8, 9 — stands. 8 and 9 are unreachable here (natural ends the hand).
      return false
  }
}

export function addCard(total: number, card: number): number {
  return (total + card) % 10
}
