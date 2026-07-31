import { describe, expect, it } from 'vitest'
import { freshShoeCounts, OUTCOME_SPACE } from '../src/engine/types'
import { solveShoe, winProbabilities } from '../src/solver/enumerate'
import { priceBet, payoutTable } from '../src/solver/price'
import { BETS_BY_ID } from '../src/games/registry'
import { PCG32 } from '../src/engine/rng'
import { FastShoe, dealFast } from '../src/sim/dealer'
import { runSessions } from '../src/sim/bankroll'
import { logCheckpoints, normalCdf, probabilityAhead } from '../src/sim/convergence'

const exactDist = solveShoe(freshShoeCounts(8))

/**
 * The throughput dealer is a second, independent implementation of the tableau
 * that every teaching module reads from. If it drifted from the solver, the
 * charts would be confidently wrong, so it gets the same acceptance test the
 * solver does.
 */
describe('fast dealer', () => {
  const N = 3_000_000
  const observed = new Float64Array(OUTCOME_SPACE)
  const shoe = new FastShoe(new PCG32('dealer-acceptance', 7))
  for (let i = 0; i < N; i++) observed[dealFast(shoe)]++
  for (let i = 0; i < OUTCOME_SPACE; i++) observed[i] /= N

  it('reshuffles at the cut card rather than running off the end', () => {
    // An 8-deck shoe cut 14 cards from the end yields about 402 dealt cards at
    // roughly 4.94 cards a hand, so a shoe is worth about 81 hands.
    const handsPerShoe = N / shoe.shuffles
    expect(handsPerShoe).toBeGreaterThan(70)
    expect(handsPerShoe).toBeLessThan(90)
    expect(shoe.pos).toBeLessThanOrEqual(shoe.cards.length)
  })

  it('matches the exact win probabilities within five sigma', () => {
    const w = winProbabilities(observed)
    const e = winProbabilities(exactDist)
    const sigma = (p: number) => Math.sqrt((p * (1 - p)) / N)
    expect(Math.abs(w.banker - e.banker)).toBeLessThan(5 * sigma(e.banker))
    expect(Math.abs(w.player - e.player)).toBeLessThan(5 * sigma(e.player))
    expect(Math.abs(w.tie - e.tie)).toBeLessThan(5 * sigma(e.tie))
  })

  it('matches the exact expected value of every bet within five sigma', () => {
    for (const id of Object.keys(BETS_BY_ID)) {
      const mc = priceBet(BETS_BY_ID[id], observed)
      const ex = priceBet(BETS_BY_ID[id], exactDist)
      expect(Math.abs(mc.ev - ex.ev), id).toBeLessThan((5 * ex.sd) / Math.sqrt(N))
    }
  })

  it('never produces an outcome the solver considers impossible', () => {
    for (let i = 0; i < OUTCOME_SPACE; i++) {
      if (observed[i] > 0) expect(exactDist[i], `cell ${i}`).toBeGreaterThan(0)
    }
  })
}, 180_000)

describe('bankroll sessions', () => {
  const payouts = payoutTable(BETS_BY_ID.banker_ez)
  const base = {
    seed: 'session-test',
    bankroll: 100_000,
    hands: 500,
    goalMultiple: 2,
    trials: 4000,
  }

  it('loses the house edge times the handle, and nothing else', () => {
    // A bankroll large enough that ruin never truncates a session lets us check
    // the mean directly against edge x hands x stake.
    const stats = runSessions(
      { label: 'flat', allocations: [{ betId: 'banker_ez', units: 25, payouts }] },
      base,
    )
    const edge = priceBet(BETS_BY_ID.banker_ez, exactDist).houseEdge
    const predicted = edge * 25 * base.hands
    const se = (priceBet(BETS_BY_ID.banker_ez, exactDist).sd * 25 * Math.sqrt(base.hands)) /
      Math.sqrt(base.trials)
    expect(stats.meanHandsPlayed).toBeCloseTo(base.hands, 6)
    expect(stats.pRuin).toBe(0)
    expect(Math.abs(stats.expectedLoss - predicted)).toBeLessThan(4 * se)
  })

  it('reports ruin when the bankroll cannot cover the next bet', () => {
    const stats = runSessions(
      { label: 'doomed', allocations: [{ betId: 'banker_ez', units: 500, payouts }] },
      { ...base, bankroll: 500, hands: 5000 },
    )
    expect(stats.pRuin).toBeGreaterThan(0.9)
    expect(stats.meanHandsPlayed).toBeLessThan(5000)
  })

  it('bins both strategies on the same axis when histMax is given', () => {
    const a = runSessions(
      { label: 'a', allocations: [{ betId: 'banker_ez', units: 25, payouts }] },
      { ...base, histMax: 12345 },
    )
    expect(a.histMax).toBe(12345)
    expect(a.histogram.reduce((x, y) => x + y, 0)).toBe(base.trials)
  })
})

describe('convergence helpers', () => {
  it('produces strictly increasing log checkpoints ending at the target', () => {
    const c = logCheckpoints(1e6)
    expect(c[0]).toBe(1)
    expect(c.at(-1)).toBe(1e6)
    for (let i = 1; i < c.length; i++) expect(c[i]).toBeGreaterThan(c[i - 1])
  })

  it('has a normal cdf accurate enough for an axis', () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 6)
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 3)
    expect(normalCdf(-1.96)).toBeCloseTo(0.025, 3)
    expect(normalCdf(-3)).toBeCloseTo(0.00135, 4)
  })

  it('decays P(ahead) slowly, which is the entire point of the module', () => {
    const b = priceBet(BETS_BY_ID.banker_ez, exactDist)
    const at = (n: number) => probabilityAhead(b.ev, b.sd, n)
    expect(at(100)).toBeGreaterThan(0.44)
    expect(at(1000)).toBeGreaterThan(0.35)
    expect(at(10_000)).toBeGreaterThan(0.13)
    expect(at(1_000_000)).toBeLessThan(0.001)
    // Monotone decreasing.
    for (const n of [10, 100, 1000, 10_000, 100_000]) {
      expect(at(n * 10)).toBeLessThan(at(n))
    }
  })
})
