import {
  bankerDrawsAfterPlayerDraws,
  bankerDrawsAfterPlayerStands,
  playerDraws,
} from '../engine/rules'
import { type Counts, OUTCOME_SPACE, RANK_CLASSES } from '../engine/types'

/**
 * Exact combinatorial solution of a baccarat shoe.
 *
 * Enumerates every rank sequence the tableau can produce and weights each by
 * its exact hypergeometric probability. Because we draw without replacement,
 * the weight of an ordered sequence is a product of falling factorials over
 * the remaining counts — order matters, so there are no binomial coefficients
 * anywhere in here.
 *
 * Branch count: 10^4 for the first four cards, times up to 10^2 for the two
 * possible third cards, so at most 10^6 leaves. Naturals (about a third of
 * branches) terminate at four cards, so the real figure is well under that and
 * a full solve runs in single-digit milliseconds.
 *
 * The result is a probability distribution over only 400 cells — every wager
 * baccarat has ever offered resolves on (playerTotal, bankerTotal, playerCards,
 * bankerCards). Pricing a new paytable is therefore a pure function of this
 * array and costs nothing; the enumeration never has to run again.
 */
export function solveShoe(counts: Counts): Float64Array {
  const dist = new Float64Array(OUTCOME_SPACE)
  const c = new Int32Array(RANK_CLASSES)
  let n = 0
  for (let r = 0; r < RANK_CLASSES; r++) {
    c[r] = counts[r]
    n += c[r]
  }
  if (n < 6) return dist

  const d0 = n
  const d1 = n - 1
  const d2 = n - 2
  const d3 = n - 3
  const d4 = n - 4
  const d5 = n - 5

  // Player's first card.
  for (let a = 0; a < RANK_CLASSES; a++) {
    if (c[a] === 0) continue
    const w1 = c[a] / d0
    c[a]--
    // Player's second card.
    for (let b = 0; b < RANK_CLASSES; b++) {
      if (c[b] === 0) continue
      const w2 = w1 * (c[b] / d1)
      c[b]--
      const pt = (a + b) % 10
      // Banker's first card.
      for (let e = 0; e < RANK_CLASSES; e++) {
        if (c[e] === 0) continue
        const w3 = w2 * (c[e] / d2)
        c[e]--
        // Banker's second card.
        for (let f = 0; f < RANK_CLASSES; f++) {
          if (c[f] === 0) continue
          const w4 = w3 * (c[f] / d3)
          c[f]--
          const bt = (e + f) % 10

          // Cell index is pt*40 + bt*4 + 2*(playerCards-2) + (bankerCards-2);
          // it is written out longhand here because this is the hot loop.
          if (pt >= 8 || bt >= 8) {
            // Natural. Both hands stand, hand over.
            dist[pt * 40 + bt * 4] += w4
          } else if (playerDraws(pt)) {
            for (let g = 0; g < RANK_CLASSES; g++) {
              if (c[g] === 0) continue
              const w5 = w4 * (c[g] / d4)
              const pt3 = (pt + g) % 10
              if (bankerDrawsAfterPlayerDraws(bt, g)) {
                c[g]--
                const base = pt3 * 40 + 3
                for (let h = 0; h < RANK_CLASSES; h++) {
                  if (c[h] === 0) continue
                  const bt3 = bt + h
                  dist[base + (bt3 < 10 ? bt3 : bt3 - 10) * 4] += w5 * (c[h] / d5)
                }
                c[g]++
              } else {
                dist[pt3 * 40 + bt * 4 + 2] += w5
              }
            }
          } else if (bankerDrawsAfterPlayerStands(bt)) {
            const base = pt * 40 + 1
            for (let h = 0; h < RANK_CLASSES; h++) {
              if (c[h] === 0) continue
              const bt3 = bt + h
              dist[base + (bt3 < 10 ? bt3 : bt3 - 10) * 4] += w4 * (c[h] / d4)
            }
          } else {
            dist[pt * 40 + bt * 4] += w4
          }

          c[f]++
        }
        c[e]++
      }
      c[b]++
    }
    c[a]++
  }

  return dist
}

/** P(banker), P(player), P(tie) from a solved distribution. */
export function winProbabilities(dist: Float64Array) {
  let banker = 0
  let player = 0
  let tie = 0
  for (let i = 0; i < OUTCOME_SPACE; i++) {
    const p = dist[i]
    if (p === 0) continue
    const rest = i >> 2
    const pt = (rest / 10) | 0
    const bt = rest % 10
    if (bt > pt) banker += p
    else if (pt > bt) player += p
    else tie += p
  }
  return { banker, player, tie }
}

export function distributionMass(dist: Float64Array): number {
  let s = 0
  for (let i = 0; i < OUTCOME_SPACE; i++) s += dist[i]
  return s
}
