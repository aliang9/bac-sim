import { PCG32 } from '../engine/rng'
import { FastShoe, dealFast } from './dealer'

export interface ConvergencePoint {
  n: number
  /** Realised mean result per unit staked, after n hands. */
  mean: number
}

export interface ConvergenceResult {
  points: ConvergencePoint[]
  hands: number
  /** Realised hit count for the bet, for the "you saw six of these" line. */
  hits: number
}

/** Log-spaced checkpoints from 1 to maxHands, deduplicated. */
export function logCheckpoints(maxHands: number, perDecade = 24): number[] {
  const out: number[] = []
  const decades = Math.log10(maxHands)
  for (let i = 0; i <= decades * perDecade; i++) {
    const n = Math.round(10 ** (i / perDecade))
    if (n <= maxHands && out[out.length - 1] !== n) out.push(n)
  }
  if (out[out.length - 1] !== maxHands) out.push(maxHands)
  return out
}

/**
 * One long trace of a single bet's realised average, checkpointed on a log
 * grid. The teaching beat is that this line pins itself to the solver's value
 * long before any individual session would notice.
 */
export function runConvergence(
  seed: string,
  payouts: Float64Array,
  maxHands: number,
  onProgress?: (done: number, points: ConvergencePoint[]) => void,
): ConvergenceResult {
  const rng = new PCG32(seed, 0x51ed270b)
  const shoe = new FastShoe(rng)
  const checkpoints = logCheckpoints(maxHands)
  const points: ConvergencePoint[] = []
  let sum = 0
  let hits = 0
  let ci = 0
  let lastReport = 0

  for (let n = 1; n <= maxHands; n++) {
    const idx = dealFast(shoe)
    const pay = payouts[idx]
    sum += pay
    if (pay > 0) hits++
    while (ci < checkpoints.length && checkpoints[ci] === n) {
      points.push({ n, mean: sum / n })
      ci++
    }
    if (onProgress && n - lastReport >= 250_000) {
      lastReport = n
      onProgress(n, points.slice())
    }
  }

  return { points, hands: maxHands, hits }
}

/**
 * P(a flat bettor is ahead after n hands), under the normal approximation with
 * the bet's exact per-hand mean and standard deviation.
 *
 * This is the number that explains the casino floor. It decays like
 * Phi(-sqrt(n) * mu / sigma), so on the banker bet — where mu/sigma is about
 * 1/88 — a player is still ahead about 45% of the time after a thousand hands
 * and about 36% of the time after ten thousand. The edge converges fast; the
 * outcome does not.
 */
export function probabilityAhead(mean: number, sd: number, n: number): number {
  if (sd === 0) return mean > 0 ? 1 : 0
  return 1 - normalCdf((-mean * Math.sqrt(n)) / sd)
}

/** Abramowitz & Stegun 7.1.26, plenty for a chart axis. */
export function normalCdf(z: number): number {
  const sign = z < 0 ? -1 : 1
  const x = Math.abs(z) / Math.SQRT2
  const t = 1 / (1 + 0.3275911 * x)
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-x * x)
  return 0.5 * (1 + sign * y)
}

/** Empirical P(ahead) at a set of checkpoints, by running independent bettors. */
export function empiricalAhead(
  seed: string,
  payouts: Float64Array,
  checkpoints: number[],
  trials: number,
): { n: number; pAhead: number }[] {
  const maxN = checkpoints[checkpoints.length - 1]
  const ahead = new Int32Array(checkpoints.length)
  const rng = new PCG32(seed, 0x2545f491)
  const shoe = new FastShoe(rng)
  for (let t = 0; t < trials; t++) {
    let sum = 0
    let ci = 0
    for (let n = 1; n <= maxN; n++) {
      sum += payouts[dealFast(shoe)]
      while (ci < checkpoints.length && checkpoints[ci] === n) {
        if (sum > 0) ahead[ci]++
        ci++
      }
    }
  }
  return checkpoints.map((n, i) => ({ n, pAhead: ahead[i] / trials }))
}
