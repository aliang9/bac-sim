import { describe, expect, it } from 'vitest'
import { freshShoeCounts, OUTCOME_SPACE, decodeOutcome, outcomeIndex } from '../src/engine/types'
import { solveShoe, winProbabilities, distributionMass } from '../src/solver/enumerate'
import { priceBet, factsOf } from '../src/solver/price'
import { BETS_BY_ID } from '../src/games/registry'
import { PCG32 } from '../src/engine/rng'
import { dealHand, handIndex, makeDrawer } from '../src/engine/shoe'

const dist = solveShoe(freshShoeCounts(8))
const price = (id: string) => priceBet(BETS_BY_ID[id], dist)

describe('exact solver, 8-deck shoe', () => {
  it('produces a probability distribution', () => {
    expect(distributionMass(dist)).toBeCloseTo(1, 12)
    for (let i = 0; i < OUTCOME_SPACE; i++) expect(dist[i]).toBeGreaterThanOrEqual(0)
  })

  // Published 8-deck figures. The doc says to treat these as targets and
  // re-verify, so the tolerance is the doc's 1e-4 and nothing looser.
  it('reproduces published win probabilities', () => {
    const w = winProbabilities(dist)
    expect(w.banker).toBeCloseTo(0.458597, 4)
    expect(w.player).toBeCloseTo(0.446247, 4)
    expect(w.tie).toBeCloseTo(0.095156, 4)
    expect(w.banker + w.player + w.tie).toBeCloseTo(1, 12)
  })

  it('reproduces published house edges', () => {
    expect(price('banker').houseEdge).toBeCloseTo(0.010579, 4)
    expect(price('player').houseEdge).toBeCloseTo(0.012351, 4)
    expect(price('tie').houseEdge).toBeCloseTo(0.143596, 4)
    expect(price('banker_ez').houseEdge).toBeCloseTo(0.010179, 4)
    expect(price('dragon7').houseEdge).toBeCloseTo(0.0761, 4)
    expect(price('panda8').houseEdge).toBeCloseTo(0.1019, 4)
    expect(price('dragon_bonus_player').houseEdge).toBeCloseTo(0.0265, 4)
    expect(price('dragon_bonus_banker').houseEdge).toBeCloseTo(0.0937, 4)
  })

  it('reproduces published side-bet hit frequencies', () => {
    expect(price('dragon7').hitFrequency).toBeCloseTo(0.022534, 4)
    expect(price('panda8').hitFrequency).toBeCloseTo(0.034542, 4)
  })

  it('agrees with the published EZ/commission relationship', () => {
    // The barred hand is exactly the Dragon 7 event, so the EZ banker's
    // shortfall against an uncommissioned banker must be that probability.
    const d7 = price('dragon7').hitFrequency
    const ez = price('banker_ez')
    const barred = ez.tiers.find((t) => t.label.includes('barred'))!
    expect(barred.probability).toBeCloseTo(d7, 12)
  })

  it('prices every registered bet as a loss for the customer', () => {
    for (const id of Object.keys(BETS_BY_ID)) {
      expect(price(id).ev, id).toBeLessThan(0)
    }
  })

  it('element of risk exceeds house edge exactly where pushes exist', () => {
    const banker = price('banker')
    expect(banker.elementOfRisk).toBeGreaterThan(banker.houseEdge)
    expect(banker.elementOfRisk).toBeCloseTo(banker.houseEdge / (1 - banker.pushFrequency), 12)
    const d7 = price('dragon7')
    expect(d7.elementOfRisk).toBeCloseTo(d7.houseEdge, 12)
  })

  it('tier probabilities of each bet sum to one', () => {
    for (const id of Object.keys(BETS_BY_ID)) {
      const sum = price(id).tiers.reduce((a, t) => a + t.probability, 0)
      expect(sum, id).toBeCloseTo(1, 10)
    }
  })
})

describe('outcome encoding', () => {
  it('round-trips', () => {
    for (let i = 0; i < OUTCOME_SPACE; i++) {
      const o = decodeOutcome(i)
      expect(outcomeIndex(o.playerTotal, o.bankerTotal, o.playerCards, o.bankerCards)).toBe(i)
    }
  })

  it('never assigns mass to impossible cells', () => {
    for (let i = 0; i < OUTCOME_SPACE; i++) {
      if (dist[i] === 0) continue
      const f = factsOf(decodeOutcome(i))
      // A natural ends the hand: nobody can hold a third card against one.
      if (f.playerNatural || f.bankerNatural) {
        expect(f.playerCards, `cell ${i}`).toBe(2)
        expect(f.bankerCards, `cell ${i}`).toBe(2)
      }
    }
  })
})

describe('depleted shoes', () => {
  it('still returns a valid distribution when ranks are missing', () => {
    const counts = freshShoeCounts(8)
    counts[7] = 0 // no sevens at all
    const d = solveShoe(counts)
    expect(distributionMass(d)).toBeCloseTo(1, 10)
    // No sevens means no banker three-card 7 is impossible? It is not — a
    // three-card total of 7 can be made from other ranks. But the Dragon 7
    // must move, and sharply.
    const p = priceBet(BETS_BY_ID.dragon7, d)
    expect(p.hitFrequency).not.toBeCloseTo(0.022534, 4)
  })

  it('single-deck shoe differs from eight-deck', () => {
    const one = solveShoe(freshShoeCounts(1))
    expect(distributionMass(one)).toBeCloseTo(1, 10)
    const w1 = winProbabilities(one)
    const w8 = winProbabilities(dist)
    expect(w1.banker).not.toBeCloseTo(w8.banker, 5)
  })
})

describe('monte carlo agreement', () => {
  // The independent check the doc asks for. 2e6 hands is what fits in a unit
  // test; the in-app worker runs to 1e7 and the tolerance below is a genuine
  // 5-sigma band, not a fudge factor.
  it('converges to the solver on 2e6 hands', () => {
    const rng = new PCG32('acceptance-test', 12345)
    const N = 2_000_000
    const counts = new Int32Array(10)
    const observed = new Float64Array(OUTCOME_SPACE)
    for (let i = 0; i < N; i++) {
      counts.set(freshShoeCounts(8))
      const draw = makeDrawer(counts, rng)
      observed[handIndex(dealHand(draw))]++
    }
    for (let i = 0; i < OUTCOME_SPACE; i++) observed[i] /= N

    const w = winProbabilities(observed)
    const exact = winProbabilities(dist)
    const sigma = (p: number) => Math.sqrt((p * (1 - p)) / N)
    expect(Math.abs(w.banker - exact.banker)).toBeLessThan(5 * sigma(exact.banker))
    expect(Math.abs(w.player - exact.player)).toBeLessThan(5 * sigma(exact.player))
    expect(Math.abs(w.tie - exact.tie)).toBeLessThan(5 * sigma(exact.tie))

    for (const id of ['banker_ez', 'dragon7', 'panda8', 'dragon_bonus_banker']) {
      const mc = priceBet(BETS_BY_ID[id], observed)
      const ex = priceBet(BETS_BY_ID[id], dist)
      expect(Math.abs(mc.ev - ex.ev), id).toBeLessThan((5 * ex.sd) / Math.sqrt(N))
    }
  }, 120_000)
})

describe('seeded rng', () => {
  it('is reproducible from a seed string', () => {
    const a = new PCG32('lacquer-jade-1204')
    const b = new PCG32('lacquer-jade-1204')
    for (let i = 0; i < 1000; i++) expect(a.nextUint32()).toBe(b.nextUint32())
  })

  it('differs across seeds', () => {
    const a = new PCG32('seed-one')
    const b = new PCG32('seed-two')
    let same = 0
    for (let i = 0; i < 1000; i++) if (a.nextUint32() === b.nextUint32()) same++
    expect(same).toBeLessThan(5)
  })

  it('is uniform enough over 32 buckets', () => {
    const rng = new PCG32('uniformity')
    const buckets = new Array(32).fill(0)
    const N = 320_000
    for (let i = 0; i < N; i++) buckets[rng.nextInt(32)]++
    const expected = N / 32
    const chi2 = buckets.reduce((a, o) => a + ((o - expected) ** 2) / expected, 0)
    expect(chi2).toBeLessThan(60) // 31 df, well past the 0.999 quantile
  })
})
