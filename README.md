# 莊 — Baccarat Lab

**A playable, provably-correct baccarat simulator that teaches why the worst bets are the most fun ones.**

Sit down, squeeze a card, hit a Dragon 7, then find out — from data you generated yourself — exactly what that moment cost you and why you would do it again.

Not a casino. No real money, no wallet, no betting system. Every figure in the interface is enumerated from an exact solver at runtime; **no house edge is hardcoded anywhere in the source.**

---

## Running it

```bash
npm install
npm run dev            # http://localhost:5173
```

```bash
npm test               # 28 tests: solver, dealer, simulation
npm run build          # static bundle in dist/
npm run preview        # serve the built bundle
npm run reference      # regenerate reference/golden.json from the Python solver
```

Requires Node 20+. There is no backend and no configuration — `dist/` is a static directory that can be dropped on Cloudflare Pages, Vercel, or any file server.

**Playing.** Click a bet spot to place a chip, hit **Deal**, then *drag* a card's bottom-right corner to peel it. The card does not commit until you let go; release short of the threshold and it snaps shut having given nothing away. When the banker is drawing a third card and the player's total is under seven, a Dragon 7 is live — the peel stiffens and the room goes quiet. Keyboard: `Tab` to the card, `Enter` to turn it, arrow keys to peel by increments. `prefers-reduced-motion` gets tap-to-reveal.

**Seeds.** Every shoe descends from the seed in the header, which round-trips through the URL (`?seed=lacquer-jade-1204`). Paste a seed back in and you get the same cards, in the same order, with the same faces. A simulator that cannot be replayed is not an instrument.

---

## Is the math right?

That is the whole question, so it is answered three independent ways and the tests fail if any of them stops agreeing.

**1. Against the published figures**, to a tolerance of 1e-4:

| Bet | Solver | Published |
|---|---|---|
| Banker, 5% commission | 1.0579% | 1.0579% |
| Player | 1.2351% | 1.2351% |
| Tie (8:1) | 14.3596% | 14.3596% |
| Banker, EZ (3-card-7 push) | 1.0183% | 1.018% |
| Dragon 7 (40:1) | 7.6113% | 7.61% |
| Panda 8 (25:1) | 10.1876% | 10.19% |
| Dragon Bonus — Player | 2.6517% | 2.65% |
| Dragon Bonus — Banker | 9.3731% | 9.37% |

P(banker) = 0.458597, P(player) = 0.446247, P(tie) = 0.095156.

**2. Against a Monte Carlo that deals real cards.** Two separate dealers — one drawing from a count vector, one from a materialised shuffled shoe with a cut card — are held to five sigma against the solver on every registered bet, over 2M and 3M hands respectively. The simulation never samples from the distribution it is checking, because that would prove nothing.

**3. Against an independently written Python solver.** `reference/solver.py` was written from the drawing rules directly with a different loop structure, and its output is committed as `reference/golden.json`. The two implementations must agree cell-by-cell to **1e-12**. Every baccarat implementation goes wrong in the banker's third-card tableau; two independent enumerations landing on the same 400 numbers is the only cheap way to find out that yours didn't.

---

## How the solver works

The shoe is 10 rank classes, not 52 cards: `0` is the zero-value class (10/J/Q/K, 128 cards in 8 decks) and `1..9` are A through 9. Baccarat has no suits and no rank distinction beyond point value, so this is lossless.

Enumerate every rank sequence the tableau can produce — 10⁴ branches for the first four cards, up to 10² more for the third cards — weighting each by its exact hypergeometric probability. Drawing is without replacement, so a sequence's weight is a product of falling factorials; **order matters, and there are no binomial coefficients anywhere in the code.** A full 8-deck solve takes about **5 ms**.

The result is a distribution over only **400 cells**, because every baccarat wager ever offered resolves on `(playerTotal, bankerTotal, playerCards, bankerCards)`. Naturals are 2-card 8s and 9s; a Dragon 7 is a banker 3-card 7; Dragon Bonus pays on total differences. So pricing a paytable is a pure function of that array and costs nothing — the enumeration never runs twice.

Because it takes an arbitrary composition, the same function prices a shoe **mid-deal**. That is what the felt readouts and the depletion module both use.

### Paytables are data, not code

`src/games/*.json`. A bet declares an ordered list of tiers; each tier is a predicate over the settled hand plus a net payout. First match pays.

```json
{
  "id": "dragon7",
  "name": "Dragon 7",
  "tiers": [
    { "label": "Banker three-card 7",
      "when": { "winner": "banker", "bankerCards": 3, "bankerTotal": 7 },
      "payout": 40 },
    { "label": "Anything else", "when": {}, "payout": -1 }
  ]
}
```

Predicates may reference `winner`, `playerTotal`, `bankerTotal`, `playerCards`, `bankerCards`, `playerNatural`, `bankerNatural`, `anyNatural`, `playerMargin`, `bankerMargin`, `totalCards`, with `in` / `gte` / `lte` / `gt` / `lt` / `ne` comparisons. Dropping a new JSON file into `src/games/` is the entire procedure for teaching the app a wager it has never seen — it gets priced, felted, simulated and audited with no code change. This mattered because the second variant played at Bally's could not be identified from memory, and adding it should be data entry rather than a rewrite.

---

## The five modules

Sections are marked with the roads, in the order a scoreboard derives them — 珠盤路, 大路, 大眼仔, 小路, 曱甴路 — because that is a real typed sequence in this game's vernacular, so the ordering carries information instead of just numbering things.

**珠盤路 · The table.** EZ Baccarat or the 5% commission game against a real 8-deck shoe with a burn and a cut card. Squeeze, chips, table limits, live bead plate and big road. Every edge on the felt is solved from the cards still in the shoe after every hand, with a drift column in basis points against a fresh shoe.

**大路 · Forty hands against forty million.** Your own session is plotted on the same log axis as a Monte Carlo running to 10⁷, against the exact ±2σ/√n envelope. Then: P(a flat bettor is ahead after *n* hands), which stays above a third for longer than anyone expects. The edge converges fast; the outcome does not, and the gap between those two facts is the entire economic basis of the floor.

**大眼仔 · The side-bet paradox.** The module that justifies the app existing. A grinder and a whale, same buy-in, same hands. On expected loss, median finish, risk of ruin and session length the grinder wins clearly and by a lot. On P(finishing at a large multiple of the buy-in) the ordering **reverses** — that is the bold-play result of Dubins & Savage: under a subfair game, a player whose objective is a large multiple of a small bankroll rather than survival maximises that probability with skewed, high-variance bets. The whales at the high-limit table were not being innumerate; they had a different objective function. Sliders let you find the crossover yourself.

By default the grinder is forced to put the *same money in action*, because otherwise the comparison is rigged — a table-minimum flat bettor cannot reach a large multiple by any sequence of events, so their probability is zero for uninteresting reasons. The doc's literal pairing is one click away.

**小路 · Depletion, and the one countable bet.** Replay a shoe, re-solving the exact composition after every hand. The banker and player lines are flat, which is the evidence half of the argument against every "the shoe is due" story ever told at a table. The Dragon 7 is the genuine exception: its effects of removal are **computed, not cited** — remove one card of each rank, re-solve, read off the shift — and scaling those ten numbers to small integers derives a counting system from first principles. Then the honest part: the advantage is thin, the windows are rare and late, and σ on a 40:1 bet is about 6 units a hand. The count is real. The play is not.

**曱甴路 · The solver, audited.** Every registered bet priced live in your browser, next to the published figure, with the delta in basis points.

---

## Layout

```
src/engine/    shoe, PCG32, the drawing tableau, hand resolution
src/solver/    exact enumeration, paytable pricing, depletion + effects of removal
src/games/     *.json paytable registry
src/sim/       throughput dealer, Monte Carlo, bankroll and ruin/goal statistics
src/ui/        table, squeeze, roads, charts, modules
src/workers/   everything expensive; the UI thread never solves or simulates
reference/     independent Python solver + committed golden fixture
test/          the acceptance suite
```

TypeScript + React + Vite. Charts are hand-drawn SVG with d3 scales rather than a chart library, because the house style is closer to a scoreboard than a dashboard. The engine has no DOM dependency, so it runs identically in a Worker and in the test suite.

---

## Design

Six colours, no gradients in the palette: `lacquer #12100F`, `oxblood #6B1D1D`, `jade #2C5F52`, `rice #E8E1D3`, `brass #A8834A`, `ink #1F1D1B`. The reference is a Macau high-limit salon and a Song-dynasty woodblock, not a Vegas neon dragon; red is earned rather than assumed. Noto Serif TC for display (the bead plate genuinely needs 莊/閒/和 set correctly), Archivo for body, IBM Plex Mono with tabular figures for every number that can change.

The bead plate's six-row grid is the structural spine, not decoration — each module is a variation on it. Motion is one orchestrated moment, the squeeze; everything else is near-still. On a Dragon 7 the brass accent is the only time the palette brightens, and it should feel earned, because it is about 1 in 44. The zodiac stays a motif on the card backs.

---

## Scope

Deliberately not included: real money, accounts, a general casino suite, and any framing of a betting system as viable. The engine can simulate Martingale or trend-following on request and show them dying; it will not call them strategy.

Open from the design doc: the second Bally's variant ("Fire's/Fortune's Treasure") is still unidentified — a photo of the paytable placard makes it a JSON file. Consented instrumentation (M5) is specified but unbuilt, and should stay unbuilt until the game is fun.
