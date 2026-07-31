import { useCallback, useEffect, useMemo, useState } from 'react'
import { scaleLinear } from 'd3-scale'
import { AxisBottom, AxisLeft, Frame, Legend, M } from '../Chart'
import { ask } from '../../workers/client'
import type { SessionStats } from '../../sim/bankroll'
import { compact, money, pct } from '../format'
import type { Game } from '../useGame'

type Stats = Omit<SessionStats, 'finals'>

const W = 720
const H = 250
const TRIALS = 20_000

/**
 * M3 — the side-bet paradox.
 *
 * Two customers sit down with the same money. One flat-bets the banker. The
 * other bets the table minimum on the banker and the maximum on every side
 * bet, which is what the biggest players at the high-limit tables were
 * actually doing. On expected loss and on survival the grinder wins, clearly
 * and by a lot. On P(walking out with five times the buy-in) the ordering
 * reverses, and that reversal is the honest answer to why anyone plays the
 * bad bets.
 *
 * This is the bold-play result of Dubins and Savage: in a subfair game, if the
 * objective is a large multiple of a small bankroll rather than survival, then
 * variance is the resource being bought and skewed high-variance wagers buy
 * more of it. The whales were not being innumerate. They had a different
 * objective function.
 */
const TABLE_MIN = 25

export function Paradox({ game }: { game: Game }) {
  const [bankroll, setBankroll] = useState(5000)
  const [goal, setGoal] = useState(2)
  const [hands, setHands] = useState(300)
  const [sideUnits, setSideUnits] = useState(25)
  const [matched, setMatched] = useState(true)
  const [results, setResults] = useState<Stats[] | null>(null)
  const [busy, setBusy] = useState(false)

  const bankerBet = game.variant === 'ez' ? 'banker_ez' : 'banker'
  const sideBets = ['dragon7', 'panda8', 'dragon_bonus_banker']
  const whaleStake = TABLE_MIN + sideBets.length * sideUnits
  const grinderStake = matched ? whaleStake : TABLE_MIN

  const strategies = useMemo(
    () => [
      {
        label: 'Flat banker',
        allocations: [{ betId: bankerBet, units: grinderStake }],
      },
      {
        label: 'Min banker, max sides',
        allocations: [
          { betId: bankerBet, units: TABLE_MIN },
          ...sideBets.map((betId) => ({ betId, units: sideUnits })),
        ],
      },
    ],
    [bankerBet, sideUnits, grinderStake],
  )

  const run = useCallback(async () => {
    setBusy(true)
    try {
      const r = await ask<Stats[]>({
        kind: 'sessions',
        config: {
          seed: game.seed,
          bankroll,
          hands,
          goalMultiple: goal,
          trials: TRIALS,
          bins: 70,
          histMax: bankroll * Math.max(2.2, goal * 1.35),
        },
        strategies,
      })
      setResults(r)
    } finally {
      setBusy(false)
    }
  }, [game.seed, bankroll, hands, goal, strategies])

  useEffect(() => {
    void run()
  }, [run])

  const grind = results?.[0]
  const bold = results?.[1]
  const reversed = !!grind && !!bold && bold.pFinishedAtGoal > grind.pFinishedAtGoal

  return (
    <>
      <div className="prose">
        <p>
          Two customers, the same buy-in, the same number of hands. One flat-bets{' '}
          {money(grinderStake)} on the banker. The other bets {money(TABLE_MIN)} on the banker and{' '}
          {money(sideUnits)} on every side bet on the layout, every hand — which is what the
          largest players at the high-limit tables were actually doing.
        </p>
        <p>
          By default the grinder is made to put the <em>same</em> {money(whaleStake)} into action
          each hand, because otherwise the comparison is rigged: a customer flat-betting the table
          minimum cannot reach a large multiple of their buy-in by any sequence of events, so their
          probability of getting there is zero for uninteresting reasons. Switch to the table
          minimum below to see the pairing as it actually sits at a table.
        </p>
      </div>

      <div className="dials">
        <Dial
          label="Buy-in"
          value={money(bankroll)}
          min={1000}
          max={40000}
          step={500}
          raw={bankroll}
          onChange={setBankroll}
        />
        <Dial
          label="Goal, multiple of buy-in"
          value={`${goal.toFixed(2)}×`}
          min={1.1}
          max={10}
          step={0.05}
          raw={goal}
          onChange={setGoal}
        />
        <Dial
          label="Session length"
          value={`${hands} hands`}
          min={40}
          max={2000}
          step={20}
          raw={hands}
          onChange={setHands}
        />
        <Dial
          label="Stake per side bet"
          value={money(sideUnits)}
          min={5}
          max={500}
          step={5}
          raw={sideUnits}
          onChange={setSideUnits}
        />
      </div>

      <div className="controls" style={{ margin: '-0.4rem 0 1.4rem' }}>
        <span style={{ fontSize: '0.65rem', letterSpacing: '0.13em', color: 'var(--dimmer)', textTransform: 'uppercase' }}>
          The grinder bets
        </span>
        <div className="segmented">
          <button className={matched ? 'on' : ''} onClick={() => setMatched(true)}>
            Same {money(whaleStake)} in action
          </button>
          <button className={!matched ? 'on' : ''} onClick={() => setMatched(false)}>
            Table minimum
          </button>
        </div>
      </div>

      {busy && !results && <p className="busy">Playing {compact(TRIALS)} sessions…</p>}

      {grind && bold && (
        <>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Over {hands} hands</th>
                  <th>Flat banker</th>
                  <th>Min banker, max sides</th>
                  <th>Which is better</th>
                </tr>
              </thead>
              <tbody>
                <Row
                  label="Expected loss"
                  a={money(grind.expectedLoss)}
                  b={money(bold.expectedLoss)}
                  winner={grind.expectedLoss < bold.expectedLoss ? 'a' : 'b'}
                  verdict="Grinder"
                />
                <Row
                  label="Median finish"
                  a={money(grind.medianFinal)}
                  b={money(bold.medianFinal)}
                  winner={grind.medianFinal > bold.medianFinal ? 'a' : 'b'}
                  verdict={grind.medianFinal > bold.medianFinal ? 'Grinder' : 'Whale'}
                />
                <Row
                  label="Risk of ruin"
                  a={pct(grind.pRuin, 1)}
                  b={pct(bold.pRuin, 1)}
                  winner={grind.pRuin < bold.pRuin ? 'a' : 'b'}
                  verdict="Grinder"
                />
                <Row
                  label="Hands actually played"
                  a={grind.meanHandsPlayed.toFixed(0)}
                  b={bold.meanHandsPlayed.toFixed(0)}
                  winner={grind.meanHandsPlayed > bold.meanHandsPlayed ? 'a' : 'b'}
                  verdict="Grinder"
                />
                <Row
                  label={`P(finish at ≥ ${goal.toFixed(2)}× buy-in)`}
                  a={pct(grind.pFinishedAtGoal, 2)}
                  b={pct(bold.pFinishedAtGoal, 2)}
                  winner={grind.pFinishedAtGoal > bold.pFinishedAtGoal ? 'a' : 'b'}
                  verdict={reversed ? 'Whale' : 'Grinder'}
                  emphasise
                />
                <Row
                  label={`P(ever touch ${goal.toFixed(2)}× buy-in)`}
                  a={pct(grind.pReachedGoal, 2)}
                  b={pct(bold.pReachedGoal, 2)}
                  winner={grind.pReachedGoal > bold.pReachedGoal ? 'a' : 'b'}
                  verdict={bold.pReachedGoal > grind.pReachedGoal ? 'Whale' : 'Grinder'}
                />
              </tbody>
            </table>
          </div>

          <Distribution grind={grind} bold={bold} goal={bankroll * goal} bankroll={bankroll} />

          <p className="note">
            {reversed ? (
              <>
                At this goal the ordering has reversed: the mix that loses more money, faster,
                with a shorter median session is also the mix more likely to finish at{' '}
                {goal.toFixed(2)}× the buy-in — {pct(bold.pFinishedAtGoal, 2)} against{' '}
                {pct(grind.pFinishedAtGoal, 2)}. Under a subfair game, a player whose objective is
                a large multiple of a small bankroll rather than survival maximises that
                probability with bold, skewed bets. The cost is stated in the four rows above it,
                and it is not small.
              </>
            ) : (
              <>
                At this goal the grinder is still ahead on every row. Push the goal multiple up,
                or the session length down, and watch the last two rows change sides — the
                crossover is real and you can find where it sits.
              </>
            )}
          </p>
          <p className="note">
            Nothing here is a betting system. The mean is fixed by the house edge and the total
            handle; no arrangement of these bets improves it, and every arrangement of them loses.
            What changes is the shape of the loss, and shape is a thing a person is allowed to
            have a preference about.
          </p>
        </>
      )}
    </>
  )
}

function Row({
  label,
  a,
  b,
  winner,
  verdict,
  emphasise,
}: {
  label: string
  a: string
  b: string
  winner: 'a' | 'b'
  verdict: string
  emphasise?: boolean
}) {
  return (
    <tr className={emphasise ? 'divider' : undefined}>
      <td className="label">{emphasise ? <strong>{label}</strong> : label}</td>
      <td className={winner === 'a' ? 'ok' : ''}>{a}</td>
      <td className={winner === 'b' ? 'ok' : ''}>{b}</td>
      <td className="muted">{verdict}</td>
    </tr>
  )
}

function Distribution({
  grind,
  bold,
  goal,
  bankroll,
}: {
  grind: Stats
  bold: Stats
  goal: number
  bankroll: number
}) {
  const max = Math.max(grind.histMax, bold.histMax)
  const x = scaleLinear().domain([0, max]).range([M.left, W - M.right])
  // The busted-out bin at zero can hold a third of all sessions and would
  // flatten everything else into the axis. It is drawn clipped, with its true
  // height stated in words, rather than being allowed to hide the tail that
  // this whole module is about.
  const peak = Math.max(
    ...grind.histogram.slice(1),
    ...bold.histogram.slice(1),
    1,
  )
  const y = scaleLinear().domain([0, peak]).range([H - M.bottom, M.top])
  const ruinBin = Math.max(grind.histogram[0], bold.histogram[0])
  const ruinClipped = ruinBin > peak

  const bars = (s: Stats, fill: string, opacity: number) => {
    const w = (s.histMax - s.histMin) / s.histogram.length
    return s.histogram.map((count, i) => {
      const x0 = x(s.histMin + i * w)
      const x1 = x(s.histMin + (i + 1) * w)
      const top = Math.max(M.top, y(count))
      return (
        <rect
          key={i}
          x={x0}
          width={Math.max(0.7, x1 - x0 - 0.6)}
          y={top}
          height={Math.max(0, H - M.bottom - top)}
          fill={fill}
          opacity={opacity}
        />
      )
    })
  }

  return (
    <div className="chart-frame">
      <Frame width={W} height={H} label="Distribution of session outcomes for both strategies">
        <defs>
          <clipPath id="tail-clip">
            <rect x={x(goal)} y={0} width={Math.max(0, W - M.right - x(goal))} height={H} />
          </clipPath>
        </defs>
        <AxisLeft
          scale={y}
          x={M.left}
          ticks={y.ticks(4)}
          format={(v) => pct(v / grind.trials, 1)}
          gridWidth={W - M.right - M.left}
        />
        <AxisBottom scale={x} y={H - M.bottom} ticks={x.ticks(7)} format={(v) => money(v)} />

        <g>{bars(grind, 'var(--jade)', 0.75)}</g>
        <g>{bars(bold, 'var(--oxblood)', 0.75)}</g>
        {/* The tail past the goal line, which is the only region the bold
            player is buying. */}
        <g clipPath="url(#tail-clip)" opacity={0.55}>
          {bars(bold, 'var(--brass)', 1)}
        </g>

        <line
          x1={x(bankroll)}
          x2={x(bankroll)}
          y1={M.top}
          y2={H - M.bottom}
          stroke="var(--dimmer)"
          strokeDasharray="2 3"
        />
        <line
          x1={x(goal)}
          x2={x(goal)}
          y1={M.top}
          y2={H - M.bottom}
          stroke="var(--brass)"
        />
        <text x={x(goal) + 5} y={M.top + 9} fill="var(--brass)">
          goal
        </text>
        <text x={x(bankroll) + 5} y={M.top + 9} fill="var(--dimmer)">
          buy-in
        </text>
        {ruinClipped && (
          <text x={M.left + 4} y={M.top - 3} fill="var(--dim)">
            busted: {pct(bold.pRuin, 1)} / {pct(grind.pRuin, 1)}
          </text>
        )}
      </Frame>
      <Legend
        items={[
          { color: 'var(--jade)', label: 'flat banker' },
          { color: 'var(--oxblood)', label: 'min banker, max sides' },
          { color: 'var(--brass)', label: 'past the goal line' },
        ]}
      />
    </div>
  )
}

function Dial({
  label,
  value,
  min,
  max,
  step,
  raw,
  onChange,
}: {
  label: string
  value: string
  min: number
  max: number
  step: number
  raw: number
  onChange: (v: number) => void
}) {
  return (
    <div className="dial">
      <label htmlFor={`dial-${label}`}>
        {label}
        <b>{value}</b>
      </label>
      <input
        id={`dial-${label}`}
        type="range"
        min={min}
        max={max}
        step={step}
        value={raw}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  )
}
