import { useEffect, useState } from 'react'
import { Card } from './Card'
import { BeadPlate, BigRoad } from './Roads'
import { feltOrder } from '../games/registry'
import { CJK, money, pct, signedMoney } from './format'
import type { Game } from './useGame'
import { STARTING_BANKROLL } from './useGame'

const CHIPS = [5, 25, 100, 500]

export function TableSection({ game }: { game: Game }) {
  const [chip, setChip] = useState(25)
  const [flare, setFlare] = useState(false)

  const {
    phase,
    hand,
    sequence,
    revealed,
    dragonLive,
    lastResult,
    stakes,
    pricingById,
    bankroll,
    totalStaked,
  } = game

  useEffect(() => {
    if (lastResult?.dragon) {
      setFlare(true)
      const t = setTimeout(() => setFlare(false), 1500)
      return () => clearTimeout(t)
    }
  }, [lastResult])

  const slot = sequence[revealed]
  const shown = (side: 'player' | 'banker', i: number) => {
    if (!hand) return false
    const pos = sequence.findIndex((s) => s.side === side && s.i === i)
    return pos >= 0 && pos < revealed
  }
  // The first four cards go down together, face down, the way a dealer puts
  // them there. Third cards arrive only when the tableau calls for them.
  const dealt = (side: 'player' | 'banker', i: number) => {
    if (!hand) return false
    if (i < 2) return true
    return sequence.findIndex((s) => s.side === side && s.i === i) <= revealed
  }

  const visibleTotal = (side: 'player' | 'banker') => {
    if (!hand) return null
    const cards = side === 'player' ? hand.playerCards : hand.bankerCards
    let t = 0
    let any = false
    cards.forEach((c, i) => {
      if (shown(side, i)) {
        t = (t + c) % 10
        any = true
      }
    })
    return any ? t : null
  }

  const spots = feltOrder(game.variant)
    .map((id) => pricingById[id])
    .filter(Boolean)
  const bestEdge = Math.min(...spots.map((s) => s.houseEdge))

  return (
    <section id="table" className="module" style={{ paddingTop: '2rem' }}>
      <div className="table-grid">
        <div>
          <div
            className={`felt${dragonLive ? ' hushed' : ''}${flare ? ' dragon-hit' : ''}`}
          >
            <div className="felt-arc" aria-hidden="true" />
            {flare && <div className="dragon-banner">龍七</div>}

            <div className="hands">
              <Hand
                side="player"
                cjk="閒"
                latin="Player"
                cards={hand?.playerCards ?? []}
                shown={shown}
                dealt={dealt}
                total={visibleTotal('player')}
                slot={slot}
                dragonLive={false}
                onReveal={game.revealNext}
                salt={game.salt}
                winner={phase === 'settled' && lastResult?.winner === 'player'}
              />
              <div className="centre-mark" aria-hidden="true">
                和
              </div>
              <Hand
                side="banker"
                cjk="莊"
                latin="Banker"
                cards={hand?.bankerCards ?? []}
                shown={shown}
                dealt={dealt}
                total={visibleTotal('banker')}
                slot={slot}
                dragonLive={dragonLive}
                onReveal={game.revealNext}
                salt={game.salt}
                winner={phase === 'settled' && lastResult?.winner === 'banker'}
              />
            </div>

            <p className="squeeze-hint" style={{ textAlign: 'center' }}>
              {phase === 'betting' && totalStaked === 0 && 'Place a bet to deal.'}
              {phase === 'betting' && totalStaked > 0 && `${money(totalStaked)} in action.`}
              {phase === 'revealing' && !dragonLive && 'Drag a card to squeeze it.'}
              {phase === 'revealing' && dragonLive && (
                <span className="live">A Dragon is live on this card.</span>
              )}
              {phase === 'settled' && lastResult && (
                <ResultLine
                  winner={lastResult.winner}
                  p={lastResult.playerTotal}
                  b={lastResult.bankerTotal}
                  net={lastResult.net}
                  dragon={lastResult.dragon}
                  panda={lastResult.panda}
                />
              )}
            </p>

            <div className="felt-foot">
              <div className="spots">
                {spots.map((s) => {
                  const staked = stakes[s.id] ?? 0
                  const won =
                    phase === 'settled' &&
                    staked > 0 &&
                    lastResult != null &&
                    (lastResult.stakes[s.id] ?? 0) > 0 &&
                    lastResult.net > 0
                  return (
                    <button
                      key={s.id}
                      className={`spot${staked ? ' staked' : ''}${won ? ' won' : ''}`}
                      disabled={phase !== 'betting'}
                      onClick={() => game.place(s.id, chip)}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        game.clearBets()
                      }}
                      title={s.note}
                    >
                      <span className="spot-name">
                        {s.cjk && <b className="spot-cjk">{s.cjk}</b>}
                        {s.short ?? s.name}
                      </span>
                      <span className="spot-edge">−{pct(s.houseEdge, 2)}</span>
                      <span className="spot-stake">{staked ? money(staked) : ''}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          <div className="controls">
            <div className="chips" role="group" aria-label="Chip denomination">
              {CHIPS.map((c) => (
                <button
                  key={c}
                  className={`chip${chip === c ? ' active' : ''}`}
                  onClick={() => setChip(c)}
                  aria-pressed={chip === c}
                >
                  {c}
                </button>
              ))}
            </div>

            {phase === 'betting' && (
              <>
                <button className="btn primary" onClick={game.deal} disabled={totalStaked <= 0}>
                  Deal
                </button>
                <button className="btn ghost" onClick={game.rebet}>
                  Rebet
                </button>
                <button className="btn ghost" onClick={game.clearBets} disabled={totalStaked === 0}>
                  Clear
                </button>
              </>
            )}
            {phase === 'revealing' && (
              <button className="btn" onClick={game.revealAll}>
                Turn them over
              </button>
            )}
            {phase === 'settled' && (
              <button className="btn primary" onClick={game.nextHand}>
                Next hand
              </button>
            )}

            <div className="segmented" role="group" aria-label="Ruleset">
              <button
                className={game.variant === 'ez' ? 'on' : ''}
                onClick={() => game.setVariant('ez')}
                disabled={phase !== 'betting'}
              >
                EZ
              </button>
              <button
                className={game.variant === 'commission' ? 'on' : ''}
                onClick={() => game.setVariant('commission')}
                disabled={phase !== 'betting'}
              >
                5% comm.
              </button>
            </div>

            <div className="purse">
              <div>
                <span>Bankroll</span>
                {money(bankroll)}
              </div>
              <div>
                <span>Session</span>
                <b
                  className={
                    bankroll > STARTING_BANKROLL
                      ? 'up'
                      : bankroll < STARTING_BANKROLL
                        ? 'down'
                        : ''
                  }
                >
                  {signedMoney(bankroll - STARTING_BANKROLL)}
                </b>
              </div>
            </div>
          </div>
        </div>

        <aside className="rail">
          <BeadPlate history={game.history} />
          <BigRoad history={game.history} />
          <LiveEdge game={game} bestEdge={bestEdge} />
        </aside>
      </div>
    </section>
  )
}

function ResultLine({
  winner,
  p,
  b,
  net,
  dragon,
  panda,
}: {
  winner: string
  p: number
  b: number
  net: number
  dragon: boolean
  panda: boolean
}) {
  return (
    <>
      <span style={{ letterSpacing: '0.2em' }}>{CJK[winner]}</span>{' '}
      <span className="mono">
        {p}–{b}
      </span>
      {dragon && <span className="live"> · Dragon 7</span>}
      {panda && <span className="live"> · Panda 8</span>}
      {' · '}
      <span className="mono" style={{ color: net > 0 ? 'var(--brass)' : 'inherit' }}>
        {signedMoney(net)}
      </span>
    </>
  )
}

function Hand({
  side,
  cjk,
  latin,
  cards,
  shown,
  dealt,
  total,
  slot,
  dragonLive,
  onReveal,
  salt,
  winner,
}: {
  side: 'player' | 'banker'
  cjk: string
  latin: string
  cards: number[]
  shown: (s: 'player' | 'banker', i: number) => boolean
  dealt: (s: 'player' | 'banker', i: number) => boolean
  total: number | null
  slot: { side: string; i: number } | undefined
  dragonLive: boolean
  onReveal: () => void
  salt: number
  winner: boolean
}) {
  return (
    <div className={`hand ${side}`}>
      <div className="hand-label">
        <span>{cjk}</span>
        <small>{latin}</small>
      </div>
      <div className="card-row">
        {cards.length === 0 &&
          [0, 1].map((i) => <span key={`g${i}`} className="card-ghost" aria-hidden="true" />)}
        {cards.map((c, i) =>
          dealt(side, i) ? (
            <Card
              key={i}
              rank={c as 0}
              salt={salt * 17 + (side === 'player' ? 0 : 3) + i}
              revealed={shown(side, i)}
              squeezable={slot?.side === side && slot?.i === i}
              dragonLive={dragonLive}
              onReveal={onReveal}
              label={latin}
            />
          ) : null,
        )}
      </div>
      <div className={`hand-total${winner ? ' hand-winner' : ''}`}>
        {total !== null ? (
          <>
            <b>{total}</b> {winner ? '· wins' : ''}
          </>
        ) : (
          <span style={{ opacity: 0.4 }}>—</span>
        )}
      </div>
    </div>
  )
}

/**
 * The live readout, solved from the cards actually left in the shoe.
 *
 * The drift column is the difference against a fresh eight-deck shoe, in basis
 * points. On the main bets it stays near zero all the way to the cut card. On
 * the Dragon 7 it moves visibly, which is module four's whole argument arriving
 * uninvited during a hand of cards.
 */
function LiveEdge({ game, bestEdge }: { game: Game; bestEdge: number }) {
  const rows = [...game.pricing].sort((a, b) => a.houseEdge - b.houseEdge)
  return (
    <div className="panel">
      <div className="panel-head">
        <span>Edge, live</span>
        <span className="cjk">{game.cardsRemaining} cards</span>
      </div>
      <div className="readouts">
        <div className="readout head">
          <span className="readout-name" />
          <span className="readout-value">edge</span>
          <span className="readout-drift">vs fresh</span>
        </div>
        {rows.map((p) => {
          const fresh = game.freshPricingById[p.id]
          const drift = fresh ? (p.houseEdge - fresh.houseEdge) * 10000 : 0
          return (
            <div key={p.id} className={`readout${p.houseEdge === bestEdge ? ' best' : ''}`}>
              <span className="readout-name">
                {p.cjk && <b className="rcjk">{p.cjk}</b>}
                {p.short ?? p.name}
              </span>
              <span className="readout-value">−{pct(p.houseEdge, 3)}</span>
              <span className={`readout-drift${drift < -0.5 ? ' good' : ''}`}>
                {Math.abs(drift) < 0.5 ? '—' : `${drift > 0 ? '+' : '−'}${Math.abs(drift).toFixed(0)}`}
              </span>
            </div>
          )
        })}
      </div>
      <p
        className="squeeze-hint"
        style={{ marginTop: '0.7rem', textTransform: 'none', letterSpacing: 0, lineHeight: 1.5 }}
      >
        Solved from the {game.cardsRemaining} cards still in the shoe, after every hand. Drift is in
        basis points against a fresh shoe.
      </p>
    </div>
  )
}
