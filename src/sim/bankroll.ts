import { PCG32 } from '../engine/rng'
import { FastShoe, dealFast } from './dealer'

export interface BetAllocation {
  betId: string
  /** Units staked on this bet every hand. */
  units: number
  payouts: Float64Array
}

export interface StrategySpec {
  label: string
  allocations: BetAllocation[]
}

export interface SessionStats {
  label: string
  trials: number
  /** Units staked per hand across the whole mix. */
  perHandStake: number
  /** Mean final bankroll, in units. */
  meanFinal: number
  medianFinal: number
  /** Mean total loss over the session, in units. Positive means the customer lost. */
  expectedLoss: number
  pRuin: number
  pReachedGoal: number
  pFinishedAtGoal: number
  /** Mean number of hands survived, for the "shortens the median session" line. */
  meanHandsPlayed: number
  /** Histogram of final bankrolls: [binStart, count] over a shared axis. */
  histogram: number[]
  histMin: number
  histMax: number
  finals: Float64Array
}

export interface SessionConfig {
  seed: string
  bankroll: number
  hands: number
  goalMultiple: number
  trials: number
  /** Bins for the outcome histogram. */
  bins?: number
  /**
   * Upper edge of the shared histogram axis. Both strategies must be binned on
   * the same range or the two distributions cannot be read against each other.
   * The top bin collects everything above it.
   */
  histMax?: number
}

/**
 * Play out a full session many times and report the shape of the outcome, not
 * just its mean.
 *
 * The mean is the boring part: it is fixed by the house edge and the total
 * handle, and no arrangement of bets improves it. Everything interesting here
 * is in the tail, which is why the histogram and P(reached goal) are first-
 * class outputs rather than derived footnotes.
 */
export function runSessions(strategy: StrategySpec, cfg: SessionConfig): SessionStats {
  const bins = cfg.bins ?? 60
  const rng = new PCG32(`${cfg.seed}:${strategy.label}`, 0x7f4a7c15)
  const shoe = new FastShoe(rng)
  const perHandStake = strategy.allocations.reduce((a, x) => a + x.units, 0)
  const goal = cfg.bankroll * cfg.goalMultiple

  const finals = new Float64Array(cfg.trials)
  let ruined = 0
  let reachedGoal = 0
  let finishedAtGoal = 0
  let handsPlayedTotal = 0

  for (let t = 0; t < cfg.trials; t++) {
    let bankroll = cfg.bankroll
    let peak = bankroll
    let played = 0
    for (let h = 0; h < cfg.hands; h++) {
      // You cannot make the bet you cannot cover. That is what ruin means at a
      // table: not zero, but "below the minimum".
      if (bankroll < perHandStake) break
      const idx = dealFast(shoe)
      let delta = 0
      for (let a = 0; a < strategy.allocations.length; a++) {
        const alloc = strategy.allocations[a]
        delta += alloc.units * alloc.payouts[idx]
      }
      bankroll += delta
      played++
      if (bankroll > peak) peak = bankroll
    }
    finals[t] = bankroll
    handsPlayedTotal += played
    if (bankroll < perHandStake) ruined++
    if (peak >= goal) reachedGoal++
    if (bankroll >= goal) finishedAtGoal++
  }

  const sorted = finals.slice().sort()
  const median = sorted[Math.floor(cfg.trials / 2)]
  let sum = 0
  for (let i = 0; i < cfg.trials; i++) sum += finals[i]
  const meanFinal = sum / cfg.trials

  const histMin = 0
  const histMax = cfg.histMax ?? Math.max(goal * 1.4, cfg.bankroll * 2)
  const histogram = new Array(bins).fill(0)
  for (let i = 0; i < cfg.trials; i++) {
    const b = Math.min(bins - 1, Math.floor(((finals[i] - histMin) / (histMax - histMin)) * bins))
    histogram[Math.max(0, b)]++
  }

  return {
    label: strategy.label,
    trials: cfg.trials,
    perHandStake,
    meanFinal,
    medianFinal: median,
    expectedLoss: cfg.bankroll - meanFinal,
    pRuin: ruined / cfg.trials,
    pReachedGoal: reachedGoal / cfg.trials,
    pFinishedAtGoal: finishedAtGoal / cfg.trials,
    meanHandsPlayed: handsPlayedTotal / cfg.trials,
    histogram,
    histMin,
    histMax,
    finals,
  }
}
