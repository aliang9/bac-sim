import { useCallback, useEffect, useState } from 'react'
import { scaleLinear } from 'd3-scale'
import { line } from 'd3-shape'
import { AxisBottom, AxisLeft, Frame, Legend, M } from '../Chart'
import { ask } from '../../workers/client'
import type { CountedSample } from '../../solver/depletion'
import type { RemovalEffect } from '../../solver/depletion'
import { pct } from '../format'
import type { Game } from '../useGame'

const W = 720
const H = 250

interface Payload {
  samples: CountedSample[]
  tags: number[]
}

/**
 * M4 — depletion.
 *
 * The same machinery, pointed at a shoe part-way through. On the main bets it
 * produces a nearly flat line, which is the evidence half of the argument
 * against every "the shoe is due" story ever told at a table: Thorp and
 * Griffin both concluded decades ago that counting baccarat's main bets is
 * worth approximately nothing, and the solver regenerates that conclusion in
 * about a third of a second.
 *
 * The Dragon 7 is the exception, and it is worth being precise about how small
 * an exception it is.
 */
export function Depletion({ game }: { game: Game }) {
  const [data, setData] = useState<Payload | null>(null)
  const [effects, setEffects] = useState<RemovalEffect[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [shoeSeed, setShoeSeed] = useState(`${game.seed}/depletion`)

  const betIds = ['banker_ez', 'player', 'dragon7']

  const run = useCallback(async () => {
    setBusy(true)
    setData(null)
    try {
      const [d, e] = await Promise.all([
        ask<Payload>({
          kind: 'depletion',
          seed: shoeSeed,
          betIds,
          countBetId: 'dragon7',
        }),
        ask<{ effects: RemovalEffect[] }>({ kind: 'eor', betId: 'dragon7' }),
      ])
      setData(d)
      setEffects(e.effects)
    } finally {
      setBusy(false)
    }
  }, [shoeSeed])

  useEffect(() => {
    void run()
  }, [run])

  const samples = data?.samples ?? []
  const positive = samples.filter((s) => s.edges.dragon7 < 0)
  const bestEdge = samples.length ? Math.min(...samples.map((s) => s.edges.dragon7)) : 0
  // The last few hands of a shoe sit on twenty-odd cards, where every figure
  // swings hard and honestly. Quoting the banker's stability over the whole
  // shoe would let that tail flatter the headline, so the range below covers
  // the part of the shoe you would actually spend the evening in.
  const body = samples.filter((s) => s.cardsRemaining >= 52)
  const bankerRange = body.length
    ? [Math.min(...body.map((s) => s.edges.banker_ez)), Math.max(...body.map((s) => s.edges.banker_ez))]
    : null

  return (
    <>
      <div className="prose">
        <p>
          Because the solver takes an arbitrary composition, it can price a bet in the middle of a
          shoe. Watch the banker and player lines as a real shoe drains: they barely move. Whatever
          the scoreboard on the right of the table appears to be saying, the game is not changing.
        </p>
      </div>

      <div className="controls" style={{ marginBottom: '1.2rem' }}>
        <button className="btn" onClick={() => setShoeSeed(`${game.seed}/${Date.now()}`)} disabled={busy}>
          Deal another shoe
        </button>
        {busy && <span className="busy">Solving the shoe, hand by hand…</span>}
        {!busy && samples.length > 0 && (
          <span className="busy">
            {samples.length - 1} hands · {samples.length} exact solves
          </span>
        )}
      </div>

      <EdgeTrace samples={samples} />

      <div className="stat-row">
        <div className="stat">
          <span>Hands with a Dragon 7 edge</span>
          <b>{samples.length ? pct(positive.length / samples.length, 1) : '—'}</b>
        </div>
        <div className="stat accent">
          <span>Best edge reached</span>
          <b>{bestEdge < 0 ? `+${pct(-bestEdge, 2)}` : '—'}</b>
        </div>
        <div className="stat">
          <span>Banker edge, first seven decks</span>
          <b>{bankerRange ? `${pct(bankerRange[0], 2)}–${pct(bankerRange[1], 2)}` : '—'}</b>
        </div>
        <div className="stat">
          <span>Dragon 7 σ per unit</span>
          <b>{game.pricingById.dragon7?.sd.toFixed(2) ?? '—'}</b>
        </div>
      </div>

      {effects && <RemovalTable effects={effects} />}

      <p className="note">
        The wild swings at the right-hand edge are real, not a glitch: the last hands of a shoe
        are dealt from twenty-odd cards, and on that composition a Dragon 7 can genuinely be worth
        betting. You get to make that bet perhaps twice per shoe, at the table minimum, having
        counted every card for an hour.
      </p>
      <p className="note">
        This is a lovely piece of applied combinatorics and it is not a living. The advantage is
        thin, it appears late in the shoe and rarely, and the standard deviation of a 40-to-1 bet
        is about {game.pricingById.dragon7?.sd.toFixed(1) ?? '6'} units per hand — so even in a
        genuinely positive window, the number of hands needed for the edge to outrun that variance
        is far larger than the number of hands the window lasts. The count is real. The play is
        not.
      </p>
    </>
  )
}

function EdgeTrace({ samples }: { samples: CountedSample[] }) {
  if (samples.length < 2) {
    return (
      <div className="chart-frame">
        <p className="road-empty">Solving…</p>
      </div>
    )
  }

  const maxHand = samples[samples.length - 1].hand
  const x = scaleLinear().domain([0, maxHand]).range([M.left, W - M.right])
  const all = samples.flatMap((s) => [s.edges.dragon7, s.edges.banker_ez, s.edges.player])
  const y = scaleLinear()
    .domain([Math.min(-0.02, Math.min(...all) - 0.005), Math.max(...all) + 0.005])
    .range([H - M.bottom, M.top])

  const mk = (key: string) =>
    line<CountedSample>()
      .x((d) => x(d.hand))
      .y((d) => y(d.edges[key]))(samples) ?? ''

  // Intervals where the Dragon 7 has crossed into positive expectation.
  const windows: [number, number][] = []
  let start: number | null = null
  for (const s of samples) {
    if (s.edges.dragon7 < 0 && start === null) start = s.hand
    if (s.edges.dragon7 >= 0 && start !== null) {
      windows.push([start, s.hand])
      start = null
    }
  }
  if (start !== null) windows.push([start, maxHand])

  return (
    <div className="chart-frame">
      <Frame width={W} height={H} label="House edge of three bets across one shoe">
        {windows.map(([a, b], i) => (
          <rect
            key={i}
            x={x(a)}
            width={Math.max(1.5, x(b) - x(a))}
            y={M.top}
            height={H - M.bottom - M.top}
            fill="var(--brass)"
            opacity={0.16}
          />
        ))}
        <AxisLeft
          scale={y}
          x={M.left}
          ticks={y.ticks(6)}
          format={(v) => pct(v, 1)}
          gridWidth={W - M.right - M.left}
        />
        <AxisBottom scale={x} y={H - M.bottom} ticks={x.ticks(8)} format={(v) => String(v)} />
        <line
          className="zero"
          x1={M.left}
          x2={W - M.right}
          y1={y(0)}
          y2={y(0)}
          stroke="var(--rule-strong)"
        />
        <path d={mk('dragon7')} fill="none" stroke="var(--brass)" strokeWidth={1.5} />
        <path d={mk('banker_ez')} fill="none" stroke="var(--oxblood)" strokeWidth={1.5} />
        <path d={mk('player')} fill="none" stroke="var(--jade)" strokeWidth={1.5} />
        <text x={M.left + 4} y={y(0) - 5} fill="var(--dim)">
          break-even
        </text>
      </Frame>
      <Legend
        items={[
          { color: 'var(--brass)', label: 'Dragon 7' },
          { color: 'var(--oxblood)', label: 'Banker (EZ)' },
          { color: 'var(--jade)', label: 'Player' },
        ]}
      />
      <p className="squeeze-hint" style={{ textTransform: 'none', letterSpacing: 0, padding: '0.3rem 0 0.5rem' }}>
        Shaded intervals are hands where the Dragon 7 was a positive-expectation bet.
      </p>
    </div>
  )
}

/**
 * Effects of removal, computed rather than cited: remove one card of each rank
 * from a fresh shoe, re-solve, read off how the edge moved. The integer tags
 * are those ten numbers scaled and rounded, which is all a counting system has
 * ever been.
 */
function RemovalTable({ effects }: { effects: RemovalEffect[] }) {
  const order = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0]
  return (
    <div className="two-col" style={{ marginTop: '1.5rem' }}>
      <div>
        <h3 style={{ fontSize: '1.05rem', marginBottom: '0.6rem' }}>
          Where the Dragon 7 edge comes from
        </h3>
        <p className="prose" style={{ fontSize: '0.86rem' }}>
          Removing one card of each rank from a fresh shoe and re-solving gives the exact effect of
          removal. Eights and nines are what the bet wants gone; fours, fives, sixes and sevens are
          what it wants left. Scale those ten numbers to small integers and you have derived a
          counting system from first principles, which is a more honest way to meet one than being
          handed a table of tags.
        </p>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Rank removed</th>
              <th>Δ house edge</th>
              <th>Count tag</th>
            </tr>
          </thead>
          <tbody>
            {order.map((r) => {
              const e = effects[r]
              if (!e) return null
              return (
                <tr key={r}>
                  <td className="label">{e.label}</td>
                  <td className={e.delta < 0 ? 'ok' : ''}>
                    {e.delta >= 0 ? '+' : '−'}
                    {(Math.abs(e.delta) * 100).toFixed(4)}%
                  </td>
                  <td className={e.tag > 0 ? 'ok' : 'muted'}>
                    {e.tag > 0 ? `+${e.tag}` : e.tag}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
