/// <reference lib="webworker" />
import { BETS_BY_ID } from '../games/registry'
import { freshShoeCounts } from '../engine/types'
import { solveShoe } from '../solver/enumerate'
import { payoutTable, priceBet } from '../solver/price'
import { effectsOfRemoval, replayWithCount } from '../solver/depletion'
import { runConvergence, logCheckpoints, empiricalAhead } from '../sim/convergence'
import { runSessions, type SessionConfig } from '../sim/bankroll'

/**
 * Everything expensive happens here. The UI thread's job is to stay at 60fps
 * during the squeeze; it never solves, never simulates, and never sorts a
 * hundred thousand trial outcomes.
 */

type Request =
  | { id: number; kind: 'solve'; counts: number[] }
  | { id: number; kind: 'depletion'; seed: string; betIds: string[]; countBetId: string }
  | { id: number; kind: 'eor'; betId: string }
  | { id: number; kind: 'converge'; seed: string; betId: string; maxHands: number }
  | {
      id: number
      kind: 'sessions'
      config: SessionConfig
      strategies: { label: string; allocations: { betId: string; units: number }[] }[]
    }

const payoutCache = new Map<string, Float64Array>()
function payouts(betId: string): Float64Array {
  let t = payoutCache.get(betId)
  if (!t) {
    t = payoutTable(BETS_BY_ID[betId])
    payoutCache.set(betId, t)
  }
  return t
}

function post(id: number, type: 'progress' | 'done', payload: unknown) {
  ;(self as unknown as Worker).postMessage({ id, type, payload })
}

self.onmessage = (e: MessageEvent<Request>) => {
  const req = e.data
  try {
    switch (req.kind) {
      case 'solve': {
        const dist = solveShoe(req.counts)
        post(req.id, 'done', { dist })
        break
      }

      case 'eor': {
        post(req.id, 'done', { effects: effectsOfRemoval(BETS_BY_ID[req.betId]) })
        break
      }

      case 'depletion': {
        const bets = req.betIds.map((b) => BETS_BY_ID[b])
        const tags = effectsOfRemoval(BETS_BY_ID[req.countBetId]).map((e) => e.tag)
        let last = 0
        const { samples } = replayWithCount(req.seed, bets, tags, (s) => {
          if (s.hand - last >= 6) {
            last = s.hand
            post(req.id, 'progress', { sample: s })
          }
        })
        post(req.id, 'done', { samples, tags })
        break
      }

      case 'converge': {
        const table = payouts(req.betId)
        const result = runConvergence(req.seed, table, req.maxHands, (done, points) => {
          post(req.id, 'progress', { done, points })
        })
        // A handful of empirical P(ahead) points, to check the normal
        // approximation the chart draws as a smooth line.
        const checkpoints = logCheckpoints(10_000, 2).filter((n) => n >= 10)
        const ahead = empiricalAhead(`${req.seed}:ahead`, table, checkpoints, 600)
        post(req.id, 'done', { ...result, ahead })
        break
      }

      case 'sessions': {
        const results = req.strategies.map((s) =>
          runSessions(
            {
              label: s.label,
              allocations: s.allocations.map((a) => ({ ...a, payouts: payouts(a.betId) })),
            },
            req.config,
          ),
        )
        // finals is large and only needed inside the worker; drop it.
        post(
          req.id,
          'done',
          results.map(({ finals: _finals, ...rest }) => rest),
        )
        break
      }
    }
  } catch (err) {
    ;(self as unknown as Worker).postMessage({
      id: req.id,
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    })
  }
}

// Warm the solver so the first real request is not paying for JIT.
priceBet(BETS_BY_ID.banker, solveShoe(freshShoeCounts(8)))
