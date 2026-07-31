import { useEffect, useState } from 'react'
import { useGame } from './ui/useGame'
import { TableSection } from './ui/Table'
import { Convergence } from './ui/modules/Convergence'
import { Paradox } from './ui/modules/Paradox'
import { Depletion } from './ui/modules/Depletion'
import { Audit } from './ui/modules/Audit'
import { randomSeed } from './engine/rng'
import { pct } from './ui/format'

/**
 * The sections are marked with the roads, in the order a scoreboard derives
 * them: bead plate, big road, big eye boy, small road, cockroach pig. That is
 * a real typed sequence in this game's vernacular, so the ordering carries
 * information instead of just numbering things.
 */
const ROADS = [
  { mark: '珠盤路', latin: 'Bead plate' },
  { mark: '大路', latin: 'Big road' },
  { mark: '大眼仔', latin: 'Big eye boy' },
  { mark: '小路', latin: 'Small road' },
  { mark: '曱甴路', latin: 'Cockroach pig' },
]

function initialSeed(): string {
  const fromUrl = new URLSearchParams(location.search).get('seed')
  return fromUrl && fromUrl.length <= 48 ? fromUrl : randomSeed()
}

export default function App() {
  const [seed0] = useState(initialSeed)
  const game = useGame(seed0)
  const [seedDraft, setSeedDraft] = useState(game.seed)

  useEffect(() => {
    setSeedDraft(game.seed)
    const url = new URL(location.href)
    url.searchParams.set('seed', game.seed)
    history.replaceState(null, '', url)
  }, [game.seed])

  // The correction in the opening copy is a claim about the standard game, so
  // it quotes a fresh eight-deck shoe and the commission banker — the bet the
  // 1.06% figure actually belongs to — rather than whatever the live shoe has
  // drifted to by the time you read it.
  const commissionBanker = game.freshPricingById.banker

  return (
    <>
      <a className="skip-link" href="#table">
        Skip to the table
      </a>

      <header className="masthead">
        <div className="shell masthead-inner">
          <span className="wordmark">莊</span>
          <span className="wordmark-latin">Baccarat Lab</span>
          <div className="masthead-meta">
            <form
              className="seed-field"
              onSubmit={(e) => {
                e.preventDefault()
                if (seedDraft.trim()) game.setSeed(seedDraft.trim())
              }}
            >
              <label htmlFor="seed">Seed</label>
              <input
                id="seed"
                className="seed-input"
                value={seedDraft}
                onChange={(e) => setSeedDraft(e.target.value)}
                onBlur={() => seedDraft.trim() && game.setSeed(seedDraft.trim())}
                spellCheck={false}
                aria-label="Session seed — every shoe replays from this"
              />
            </form>
            <div className="shoe-gauge" title={`${game.cardsRemaining} cards behind the cut card`}>
              <span className="mono">shoe</span>
              <div className="gauge-track">
                <div className="gauge-fill" style={{ width: `${game.penetration * 100}%` }} />
              </div>
              <span className="mono">{game.cardsRemaining}</span>
            </div>
          </div>
        </div>
      </header>

      <main className="shell">
        <section className="module" style={{ paddingTop: '3rem' }}>
          <h1 style={{ fontSize: 'clamp(1.7rem, 4vw, 2.6rem)', lineHeight: 1.15, maxWidth: '20ch' }}>
            The worst bets are the most fun ones. Here is exactly what that costs.
          </h1>
          <div className="prose" style={{ marginTop: '1.4rem' }}>
            <p>
              Baccarat has no decisions in it. You put money on one of two hands, the dealer follows
              a fixed tableau, and nothing you do changes the odds — which makes it the lowest-edge
              game in the building that requires <em>zero skill</em>. That, not the number itself,
              is its real claim to fame.
            </p>
            <p>
              The number, since everyone mis-learns it: the banker bet's house edge on a fresh
              eight-deck shoe is{' '}
              <strong>{commissionBanker ? pct(commissionBanker.houseEdge, 3) : '1.058%'}</strong>,
              not 0.6%. Roughly 0.6% is craps pass-line with odds; about 0.5% is basic-strategy
              blackjack. Baccarat is excellent, and it is not that excellent.
            </p>
            <p>
              What the standard advice — "just bet banker, skip the side bets" — cannot explain is
              why the biggest players at a high-limit table sit on the minimum for the banker and
              max every side bet on the layout. They are not confused about the arithmetic. They
              are buying something the arithmetic does not price. Play a few hands below, then let
              the rest of the page show you what you bought.
            </p>
          </div>
        </section>

        <Module road={0} title="The table" kicker="EZ Baccarat · 8 decks · live shoe">
          <TableSection game={game} />
        </Module>

        <Module
          road={1}
          title="Forty hands against forty million"
          kicker="Law of large numbers"
        >
          <Convergence game={game} />
        </Module>

        <Module road={2} title="The side-bet paradox" kicker="Bold play, Dubins & Savage">
          <Paradox game={game} />
        </Module>

        <Module road={3} title="Depletion, and the one countable bet" kicker="Mid-shoe pricing">
          <Depletion game={game} />
        </Module>

        <Module road={4} title="The solver, audited" kicker="Exact enumeration">
          <Audit />
        </Module>

        <footer className="footer">
          <span>
            Not a casino. No real money, no wallet, no system. Every figure on this page is
            enumerated, not looked up.
          </span>
          <span className="mono">seed · {game.seed}</span>
        </footer>
      </main>
    </>
  )
}

function Module({
  road,
  title,
  kicker,
  children,
}: {
  road: number
  title: string
  kicker: string
  children: React.ReactNode
}) {
  const r = ROADS[road]
  return (
    <section className="module">
      <div className="module-head">
        <span className="module-mark" title={r.latin}>
          {r.mark}
        </span>
        <h2 className="module-title">{title}</h2>
        <span className="module-kicker">{kicker}</span>
      </div>
      {children}
    </section>
  )
}
