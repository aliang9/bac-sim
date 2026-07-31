import { useMemo } from 'react'
import { freshShoeCounts } from '../../engine/types'
import { solveShoe, winProbabilities } from '../../solver/enumerate'
import { priceAll } from '../../solver/price'
import { BETS } from '../../games/registry'
import { oneIn, pct } from '../format'

/**
 * M0, shown rather than asserted.
 *
 * No house edge is hardcoded anywhere in this application. Every number below
 * is enumerated from a fresh eight-deck shoe when the page loads, and the
 * published column is there so the two can be compared in public. A simulator
 * that asks to be trusted about its arithmetic has not earned very much.
 */
export function Audit() {
  const { pricing, wins, elapsed } = useMemo(() => {
    const t0 = performance.now()
    const dist = solveShoe(freshShoeCounts(8))
    const pricing = priceAll(BETS, dist)
    return { pricing, wins: winProbabilities(dist), elapsed: performance.now() - t0 }
  }, [])

  const rows = [...pricing].sort((a, b) => a.houseEdge - b.houseEdge)

  return (
    <>
      <div className="prose">
        <p>
          Everything in this application reads from one exact combinatorial solver. It enumerates
          every rank sequence the drawing rules can produce — ten thousand branches for the first
          four cards, up to a hundred more for the third cards — and weights each by its exact
          hypergeometric probability. There is no simulation in these numbers and no house edge is
          written down anywhere in the source; a new paytable is a JSON file, and it gets priced
          for free.
        </p>
        <p>
          The table below was computed in this browser {elapsed.toFixed(0)} milliseconds ago. The
          published column is the figure from the literature, so you can check the work. The suite
          in <code>test/</code> holds the solver to a tolerance of 1e-4 against those figures, to
          five sigma against a two-million-hand Monte Carlo that deals real cards out of real
          shoes, and to 1e-12 against an independently written Python implementation.
        </p>
      </div>

      <div className="stat-row">
        <div className="stat">
          <span>P(banker)</span>
          <b>{wins.banker.toFixed(6)}</b>
        </div>
        <div className="stat">
          <span>P(player)</span>
          <b>{wins.player.toFixed(6)}</b>
        </div>
        <div className="stat">
          <span>P(tie)</span>
          <b>{wins.tie.toFixed(6)}</b>
        </div>
        <div className="stat accent">
          <span>Exact solve</span>
          <b>{elapsed.toFixed(1)} ms</b>
        </div>
      </div>

      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Bet</th>
              <th>House edge</th>
              <th>Published</th>
              <th>Δ</th>
              <th>Element of risk</th>
              <th>σ / unit</th>
              <th>Hit frequency</th>
              <th>How often</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const delta = p.published !== undefined ? p.houseEdge - p.published : null
              return (
                <tr key={p.id}>
                  <td className="label">
                    {p.name}
                    {p.note && (
                      <div style={{ color: 'var(--dimmer)', fontSize: '0.72rem', lineHeight: 1.4 }}>
                        {p.note}
                      </div>
                    )}
                  </td>
                  <td>{pct(p.houseEdge, 4)}</td>
                  <td className="muted">{p.published !== undefined ? pct(p.published, 4) : '—'}</td>
                  <td className={delta !== null && Math.abs(delta) < 5e-5 ? 'ok' : 'muted'}>
                    {delta !== null
                      ? `${delta >= 0 ? '+' : '−'}${(Math.abs(delta) * 1e4).toFixed(2)} bp⁄100`
                      : '—'}
                  </td>
                  <td>{pct(p.elementOfRisk, 3)}</td>
                  <td>{p.sd.toFixed(3)}</td>
                  <td>{pct(p.hitFrequency, 3)}</td>
                  <td className="muted">{oneIn(p.hitFrequency)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <p className="note">
        Element of risk is the edge measured against the money actually resolved rather than the
        money originally wagered, which is why it exceeds the house edge on any bet that can push.
        On the banker it is the difference between 1.06% and 1.17%, and which one you quote depends
        on whether you think a tie was a bet you made.
      </p>
    </>
  )
}
