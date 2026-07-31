import { useEffect, useMemo, useRef, useState } from 'react'
import { scaleLinear, scaleLog } from 'd3-scale'
import { line, area } from 'd3-shape'
import { AxisBottom, AxisLeft, Frame, Legend, M } from '../Chart'
import { ask } from '../../workers/client'
import { probabilityAhead } from '../../sim/convergence'
import { payoutTable } from '../../solver/price'
import { BETS_BY_ID } from '../../games/registry'
import { compact, pct } from '../format'
import type { Game } from '../useGame'

interface Point {
  n: number
  mean: number
}

interface Result {
  points: Point[]
  hands: number
  hits: number
  ahead: { n: number; pAhead: number }[]
}

const W = 720
const H = 260

/** The bets worth watching converge, in the order they are worth watching. */
const CHOICES = ['banker_ez', 'player', 'tie', 'dragon7', 'panda8']

/**
 * M2 — the bridge from "I played forty hands" to "here is what forty million
 * hands look like".
 *
 * The user's own session is drawn on the same axes as the simulation, at the
 * far left where forty hands actually live, which is the only way to make the
 * scale argument land. The band is the exact +/- 2 sigma / sqrt(n) envelope
 * computed from the solver's standard deviation, not fitted to the trace.
 */
export function Convergence({ game }: { game: Game }) {
  const [betId, setBetId] = useState('banker_ez')
  const [result, setResult] = useState<Result | null>(null)
  const [partial, setPartial] = useState<Point[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [maxHands, setMaxHands] = useState(1e5)

  /**
   * The reference line must come from a *fresh* shoe, because that is what the
   * Monte Carlo deals: it shuffles a full eight decks and plays to the cut
   * card, over and over. Pricing the line against the live table's depleted
   * composition would have the trace converging to a number it was never
   * aiming at.
   */
  const priced = game.freshPricingById[betId] ?? game.freshPricingById.banker_ez
  const exact = priced.ev
  const sd = priced.sd

  const runRef = useRef<(() => void) | null>(null)
  const run = async () => {
    setBusy(true)
    setResult(null)
    setPartial(null)
    try {
      const r = await ask<Result>(
        { kind: 'converge', seed: game.seed, betId, maxHands },
        (p: { points: Point[] }) => setPartial(p.points),
      )
      setResult(r)
    } finally {
      setBusy(false)
      setPartial(null)
    }
  }

  runRef.current = run
  // Arrive with something drawn. A hundred thousand hands takes a moment and
  // makes the point; the bigger runs are there for anyone who wants them.
  useEffect(() => {
    const t = setTimeout(() => runRef.current?.(), 400)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [betId])

  const points = result?.points ?? partial ?? []

  /**
   * The user's own hands, on the same axes. Forty hands sits at the very left
   * edge of a log scale that runs to ten million, and seeing your entire
   * evening occupy four pixels is the argument this module exists to make.
   */
  const session = useMemo(() => {
    const table = payoutTable(BETS_BY_ID[betId])
    let staked = 0
    let net = 0
    let hands = 0
    for (const h of game.history) {
      const s = h.stakes[betId] ?? 0
      if (s <= 0) continue
      hands++
      staked += s
      net += s * table[h.index]
    }
    return { hands, mean: staked > 0 ? net / staked : 0, net }
  }, [game.history, betId])

  // Start at ten hands and scale the frame so the two-sigma envelope exactly
  // fills it there. The funnel then does the explaining without any per-bet
  // tuning: the same code frames the banker and the Dragon 7 correctly even
  // though their standard deviations differ by a factor of six.
  const START = 10
  const x = scaleLog().domain([START, Math.max(100, maxHands)]).range([M.left, W - M.right])
  const spread = Math.max(0.02, (2 * sd) / Math.sqrt(START))
  const y = scaleLinear()
    .domain([exact - spread, exact + spread])
    .range([H - M.bottom, M.top])

  const bandTop = area<number>()
    .x((n) => x(n))
    .y0((n) => y(Math.min(exact + (2 * sd) / Math.sqrt(n), y.domain()[1])))
    .y1((n) => y(Math.max(exact - (2 * sd) / Math.sqrt(n), y.domain()[0])))

  const bandPoints = useMemo(() => {
    const out: number[] = []
    const lo = Math.log10(START)
    const hi = Math.log10(Math.max(100, maxHands))
    for (let i = 0; i <= 140; i++) out.push(10 ** (lo + (i / 140) * (hi - lo)))
    return out
  }, [maxHands])

  const drawn = points.filter((p) => p.n >= START)
  const trace = line<Point>()
    .x((d) => x(d.n))
    .y((d) => y(Math.max(y.domain()[0], Math.min(y.domain()[1], d.mean))))

  const xTicks = [10, 100, 1e3, 1e4, 1e5, 1e6, 1e7].filter((t) => t <= Math.max(100, maxHands))
  const yTicks = y.ticks(5)
  const landed = result?.points.at(-1)

  return (
    <>
      <div className="prose">
        <p>
          The house edge is not a prediction about your session. It is a limit, and the rate at
          which the limit arrives is the whole subject. Run the same bet a million times against
          real shoes and watch the realised average pin itself to the solver's number — then look
          at how wide the envelope still is at a thousand hands, which is more than most people
          play in a year.
        </p>
      </div>

      <div className="controls" style={{ marginBottom: '1.2rem' }}>
        <div className="segmented">
          {CHOICES.map((id) => {
            const p = game.freshPricingById[id]
            if (!p) return null
            return (
              <button key={id} className={betId === id ? 'on' : ''} onClick={() => setBetId(id)}>
                {p.short ?? p.name}
              </button>
            )
          })}
        </div>
        <div className="segmented">
          {[1e4, 1e5, 1e6, 1e7].map((n) => (
            <button key={n} className={maxHands === n ? 'on' : ''} onClick={() => setMaxHands(n)}>
              {compact(n)}
            </button>
          ))}
        </div>
        <button className="btn primary" onClick={run} disabled={busy}>
          {busy ? 'Dealing…' : `Deal ${compact(maxHands)} hands`}
        </button>
        {busy && partial && (
          <span className="busy">{compact(partial.at(-1)?.n ?? 0)} hands dealt</span>
        )}
      </div>

      <div className="chart-frame">
        <Frame width={W} height={H} label={`Realised average of the ${priced.name} bet against hands played`}>
          <path d={bandTop(bandPoints) ?? ''} fill="var(--faint)" />
          <line
            className="zero"
            x1={M.left}
            x2={W - M.right}
            y1={y(exact)}
            y2={y(exact)}
            stroke="var(--brass)"
          />
          <AxisLeft scale={y} x={M.left} ticks={yTicks} format={(v) => pct(v, 1)} />
          <AxisBottom scale={x} y={H - M.bottom} ticks={xTicks} format={compact} />
          {drawn.length > 1 && (
            <path d={trace(drawn) ?? ''} fill="none" stroke="var(--rice)" strokeWidth={1.2} />
          )}
          {session.hands > 0 && (
            <g>
              <circle
                cx={x(session.hands)}
                cy={y(Math.max(y.domain()[0], Math.min(y.domain()[1], session.mean)))}
                r={4}
                fill="var(--oxblood)"
                stroke="var(--rice)"
                strokeWidth={1}
              />
              <text
                x={x(session.hands) + 8}
                y={y(Math.max(y.domain()[0], Math.min(y.domain()[1], session.mean))) - 6}
                fill="var(--rice)"
              >
                your {session.hands} hand{session.hands === 1 ? '' : 's'}
              </text>
            </g>
          )}
          <text x={W - M.right} y={y(exact) - 6} textAnchor="end" fill="var(--brass)">
            exact {pct(exact, 4)}
          </text>
        </Frame>
        {landed && (
          <div className="stat-row" style={{ margin: '0.8rem 0 0.2rem' }}>
            <div className="stat">
              <span>Hands dealt</span>
              <b>{compact(landed.n)}</b>
            </div>
            <div className="stat">
              <span>Realised average</span>
              <b>{pct(landed.mean, 4)}</b>
            </div>
            <div className="stat accent">
              <span>Solver, exact</span>
              <b>{pct(exact, 4)}</b>
            </div>
            <div className="stat">
              <span>Difference</span>
              <b>{(Math.abs(landed.mean - exact) * 10000).toFixed(1)} bp⁄100</b>
            </div>
          </div>
        )}
        <Legend
          items={[
            { color: 'var(--rice)', label: 'realised average' },
            { color: 'var(--brass)', label: `solver's exact value` },
            { color: 'var(--dimmer)', label: '±2σ/√n' },
          ]}
        />
      </div>

      <AheadChart priced={{ ev: exact, sd, name: priced.name }} empirical={result?.ahead} />

      <p className="note">
        The edge converges quickly. The outcome does not, and the gap between those two facts is
        the entire economic basis of the floor: a customer can play a thousand hands of the best
        bet in the building and still be ahead {pct(probabilityAhead(exact, sd, 1000), 1)} of the
        time. That is not a loophole. It is the product.
      </p>
    </>
  )
}

const H2 = 200

function AheadChart({
  priced,
  empirical,
}: {
  priced: { ev: number; sd: number; name: string }
  empirical?: { n: number; pAhead: number }[]
}) {
  const x = scaleLog().domain([10, 1e5]).range([M.left, W - M.right])
  const y = scaleLinear().domain([0, 0.55]).range([H2 - M.bottom, M.top])

  const curve = useMemo(() => {
    const pts: [number, number][] = []
    for (let i = 0; i <= 160; i++) {
      const n = 10 ** (1 + (i / 160) * 4)
      pts.push([n, probabilityAhead(priced.ev, priced.sd, n)])
    }
    return pts
  }, [priced.ev, priced.sd])

  const l = line<[number, number]>()
    .x((d) => x(d[0]))
    .y((d) => y(Math.min(0.55, d[1])))

  return (
    <div className="chart-frame" style={{ marginTop: '1.2rem' }}>
      <Frame
        width={W}
        height={H2}
        label={`Probability a flat bettor on ${priced.name} is ahead after n hands`}
      >
        <AxisLeft
          scale={y}
          x={M.left}
          ticks={[0, 0.1, 0.2, 0.3, 0.4, 0.5]}
          format={(v) => pct(v, 0)}
          gridWidth={W - M.right - M.left}
        />
        <AxisBottom
          scale={x}
          y={H2 - M.bottom}
          ticks={[10, 100, 1e3, 1e4, 1e5]}
          format={compact}
        />
        <path d={l(curve) ?? ''} fill="none" stroke="var(--jade)" strokeWidth={1.6} />
        {empirical
          ?.filter((d) => d.n >= 10 && d.n <= 1e5)
          .map((d) => (
            <circle key={d.n} cx={x(d.n)} cy={y(Math.min(0.55, d.pAhead))} r={2.4} fill="var(--rice)" />
          ))}
      </Frame>
      <Legend
        items={[
          { color: 'var(--jade)', label: 'P(ahead), normal approximation' },
          { color: 'var(--rice)', label: 'P(ahead), simulated' },
        ]}
      />
    </div>
  )
}
