import { describe, expect, it } from 'vitest'
import golden from '../reference/golden.json'
import { freshShoeCounts, OUTCOME_SPACE } from '../src/engine/types'
import { solveShoe, winProbabilities } from '../src/solver/enumerate'

/**
 * Cross-language agreement. reference/solver.py was written from the drawing
 * rules independently, with a different loop structure; if the banker's third-
 * card tableau were subtly wrong in one of them, these cells would not line up.
 */
describe('typescript solver vs python reference', () => {
  const dist = solveShoe(freshShoeCounts(8))
  const cells = golden.cells as Record<string, number>

  it('agrees cell by cell to 1e-12', () => {
    let compared = 0
    for (let i = 0; i < OUTCOME_SPACE; i++) {
      const ref = cells[String(i)] ?? 0
      expect(Math.abs(dist[i] - ref), `cell ${i}`).toBeLessThan(1e-12)
      if (ref > 0) compared++
    }
    expect(compared).toBeGreaterThan(200)
  })

  it('agrees on the headline probabilities', () => {
    const w = winProbabilities(dist)
    expect(w.banker).toBeCloseTo(golden.winProbabilities.banker, 12)
    expect(w.player).toBeCloseTo(golden.winProbabilities.player, 12)
    expect(w.tie).toBeCloseTo(golden.winProbabilities.tie, 12)
  })
})
