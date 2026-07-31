# 莊 — Baccarat Lab

**A playable, provably-correct baccarat simulator that teaches why the worst bets are the most fun ones.**

Design doc v1 · handoff spec for implementation

---

## 1. Context

Arthur played EZ Baccarat and a Fortune-style variant at Bally's Chicago (machine and live shoe) over a weekend and noticed something that the standard "just bet Banker" advice fails to explain: **the biggest players at the high-limit tables were table-minimum on Banker and maxed on every side bet, every hand.** They were buying variance, not expected value. Over the course of one shoe he and a friend saw ~6 Dragon 7s hit, learned the peeling/squeeze culture, and had a much better time on the -10% bets than they would have had grinding the -1% one.

This app is the honest version of that story. Most gambling-math content on the web stops at "Banker has the lowest house edge, don't take side bets." That's true and it's also an incomplete model of why people play. The app should teach the exact math *and* the reason the math doesn't settle the question.

**One job:** let someone who has never heard of baccarat sit down, squeeze a card, hit a Dragon 7, and then understand — from data they generated themselves — exactly what that moment cost them and why they'd do it again.

### A correction to carry into the copy

The banker bet's house edge is **1.06%**, not 0.6%. (0.6% is roughly craps pass-line-with-odds; ~0.5% is basic-strategy blackjack.) Baccarat's real claim to fame is that it's the lowest-edge game requiring *zero skill* — there's no strategy to get wrong, which is a different and more interesting virtue. The app should make that distinction explicitly, since it's the first thing a new player mis-learns.

---

## 2. Non-goals

- Not real-money, not a casino, no wallet, no crypto, no "get an edge" advice.
- No pattern-based betting systems presented as viable. The app should be able to *simulate* Martingale / Paroli / trend-following on request and show them dying, but must never frame them as strategy.
- Not a general casino suite. Baccarat only, done properly.
- No account system in v1.

---

## 3. Modules

### M0 — Solver (the foundation; build first)

An exact combinatorial solver for baccarat over an arbitrary shoe composition. Everything else in the app reads from this. **No hardcoded house edges anywhere in the UI** — every number displayed is computed, so that new paytables and depleted shoes are handled for free.

Algorithm:

1. Represent the shoe as counts over 10 rank classes: A(1) through 9, and a single 0-value class containing all 10/J/Q/K (128 cards in an 8-deck shoe of 416).
2. Enumerate rank sequences for the first four cards: 10⁴ = 10,000 branches. Weight each by the exact hypergeometric probability (product of falling factorials over remaining counts — order matters, so no binomial coefficients).
3. Apply the standard fixed drawing rules (player stands 6–7; banker's draw depends on its total and the player's third card). Enumerate the 5th and 6th cards where drawn: ≤10⁶ leaves total. Fully tractable in milliseconds-to-seconds; memoize on the count-vector.
4. Aggregate into: P(banker), P(player), P(tie), plus every side-bet triggering event (banker 3-card 7, player 3-card 8, natural/non-natural win margins, total-based bonuses, etc.).
5. Return, per bet: probability of each payout tier, expected value, house edge, element of risk, standard deviation per unit, and hit frequency.

Paytables live in a JSON registry (`games/*.json`), never in code. Each entry declares its resolution predicates and payout tiers so the solver can price a bet it has never seen. This matters because I could not verify the exact rules of the second variant Arthur played — see Open Questions — and a config-driven solver makes that a data-entry problem rather than a rewrite.

**Acceptance tests.** The solver must reproduce published 8-deck figures within 1e-4. Treat these as targets, and re-verify against the Wizard of Odds tables during implementation rather than trusting this table:

| Bet | Probability | House edge |
|---|---|---|
| Banker (5% commission) | 0.458597 | 1.0579% |
| Player | 0.446247 | 1.2351% |
| Tie (8:1) | 0.095156 | 14.36% |
| Banker, EZ (no commission, 3-card-7 push) | — | 1.018% |
| Dragon 7 (40:1) | ≈0.02253 | 7.61% |
| Panda 8 (25:1) | ≈0.03454 | 10.19% |
| Dragon Bonus — Player | — | 2.65% |
| Dragon Bonus — Banker | — | 9.37% |

A second, independent test: a seeded Monte Carlo of 10⁸ hands must converge to the solver's numbers within its own confidence interval. Two implementations agreeing is the real proof.

### M1 — The table

Playable EZ Baccarat against a real 8-deck shoe with a cut card and shuffle points. Chips, bet spots, table min/max, commission handling, correct third-card rule animation.

**The squeeze is the centerpiece.** Card reveal is a drag/hold interaction with real physics — bend the corner, peel the pip out slowly, and the card only commits when released. On the third card of a Banker hand where a 7 would trigger a Dragon, the peel resistance increases and everything else on screen goes quiet. This is the "signature" moment of the whole product; it deserves more engineering than anything else in the UI. Cards must be squeezable one at a time, in the order a real player would take them.

A live bead plate and big road accumulate to the right of the table in the real notation (莊 / 閒 / 和), because the scoreboard is the actual visual vernacular of this game and it doubles as the app's first chart.

### M2 — Law of large numbers

The bridge from "I played 40 hands" to "here is what 40 million hands look like." The user's own session is the seed: their realized results are plotted, then the same bet is run 10³ → 10⁷ times in a Web Worker with the trace drawing live, converging visibly on the solver's exact value. Log-scale x-axis, confidence band narrowing as √n.

Key teaching beat: the *edge* converges fast, the *outcome* does not. Show P(a player is up after n hands) as a function of n — it stays meaningfully above zero for far longer than people expect, which is the entire economic basis of the casino floor.

### M3 — The side-bet paradox

The module that justifies the app existing. Take Arthur's observed strategy — table-min Banker plus max on all side bets — and compare it head-to-head against flat-min Banker for a fixed bankroll, over a fixed number of hands, on:

- expected loss (side bets lose, clearly and by a lot)
- risk of ruin
- **P(ending at ≥5× buy-in)**, where the ordering *reverses*

That reversal is the honest answer. Under a subfair game, if the goal is a large multiple of a small bankroll rather than survival, high-variance skewed bets maximize the probability of reaching it (the bold-play result of Dubins & Savage). The whales at the high-limit table were not being innumerate; they had a different objective function than EV maximization. State this plainly, then state the cost plainly: the same variance that opens the tail also shortens the median session.

Interactive: sliders for bankroll, goal multiple, session length, bet mix → live distribution of outcomes, with the tail past the goal line shaded. Let the user find the crossover point themselves.

### M4 — Depletion and the one countable bet

Because the solver accepts arbitrary shoe compositions, it can price bets *mid-shoe*. Two payoffs:

1. Kill the gambler's fallacy with evidence: replay a shoe and show the banker/player edge barely moving, hand after hand. Card counting the main bets in baccarat is famously worth almost nothing (Thorp and Griffin both concluded this decades ago).
2. The genuine exception: **the Dragon 7 side bet is countable.** Depleting the shoe of certain ranks pushes it positive. Show the running edge across a real shoe, mark the intervals where it crosses zero, and then be rigorous about why this is not a living: the advantage is thin, the positive windows are rare and late in the shoe, and variance on a 40:1 bet swamps it over any realistic number of hands. Frame it as a lovely piece of applied combinatorics, not a play.

### M5 — Instrumentation (optional, behind consent)

Arthur floated collecting data. Worth doing, but only if pre-registered — otherwise it's just analytics with a nice story attached.

Proposed hypothesis: *seeing an exact house-edge readout before betting reduces side-bet frequency less than seeing one's own cumulative realized loss on side bets.* Randomize users into (a) no readout, (b) prospective edge display, (c) retrospective personal loss ledger. Log anonymously: session id, bet vector per hand, bankroll trajectory, arm, whether the math panel was opened. Explicit opt-in banner, no PII, exportable and deletable. Ship v1 without it; add once the game is fun.

---

## 4. Stack

- **TypeScript + React + Vite.** Engine in pure TS with no DOM dependencies so it can be unit-tested and run in a Worker.
- Solver and Monte Carlo in **Web Workers**; UI never blocks. Seeded PCG32 RNG so every session is reproducible from a seed string — and expose the seed in the UI, because a simulator that can't be replayed isn't an instrument.
- Charts: **D3** directly, not a chart library. The bead-plate aesthetic requires custom marks and a library will fight it.
- Animation: CSS/Web Animations for ambient; hand-rolled pointer-driven interpolation for the squeeze.
- Static deploy — Cloudflare Pages or Vercel. Zero backend in v1. M5 adds a single Worker + D1 or Supabase table.
- Optional: a Python reference implementation of the solver (`reference/solver.py`) whose output is committed as a golden JSON fixture. Two languages agreeing catches the subtle third-card-rule bugs, which is where every baccarat implementation goes wrong.

Structure:

```
engine/     shoe, dealing rules, hand resolution, RNG
solver/     exact enumeration, per-bet pricing, depletion API
games/       *.json paytable + rule registry
sim/        Monte Carlo, bankroll trajectories, ruin/goal stats
ui/         table, squeeze, roads, charts, modules M2–M4
reference/  Python solver + golden fixtures
```

---

## 5. Design direction

The brief calls for a Chinese zodiac / lacquer aesthetic. Take that seriously and specifically — the reference is a Macau high-limit salon and a Song-dynasty woodblock, not a Vegas neon dragon. Avoid casino red-and-gold as a default; earn any red that appears.

**Palette** (4–6 tokens, no gradients):

- `lacquer` `#12100F` — near-black ground, the whole app sits on it
- `oxblood` `#6B1D1D` — felt and the Banker column
- `jade` `#2C5F52` — Player column, the only cool tone
- `rice` `#E8E1D3` — card faces, primary type
- `brass` `#A8834A` — chips, rules, the single accent that marks a hit
- `ink` `#1F1D1B` — panel fills a shade off the ground

**Type**, three roles:

- Display: **Noto Serif TC** — a Song/Ming-style face, chosen because the bead plate genuinely needs 莊 / 閒 / 和 rendered correctly and the same family should then carry the Latin headings. Used large and sparingly.
- Body: **Archivo** — a slightly condensed grotesque, tight leading, no rounded softness.
- Data: **IBM Plex Mono** — every probability, edge, and bankroll figure. Tabular numerals mandatory; nothing should shift as digits change.

**Layout.** The bead plate is the structural spine, not decoration. Its grid — columns of six, filled top-to-bottom then rightward — sets the app's underlying rhythm, and each teaching module renders as a variation on that grid rather than as a generic dashboard card. The section marks are the roads themselves (bead plate, big road, big eye boy), which is a real typed sequence in this game's vernacular, so ordering them carries information instead of just numbering things.

```
┌──────────────────────────────────────────────┐
│  莊                        seed ▪ shoe 3/8   │  hairline brass rule
├───────────────────────────────┬──────────────┤
│                               │ ▪▪▪  ▪ ▪     │
│         squeeze area          │ ▪ ▪  ▪▪▪     │  bead plate
│      (cards, oversized)       │  ▪   ▪  ▪    │  accumulating
│                               ├──────────────┤
│   ┌─────┐ ┌─────┐ ┌─────┐     │  edge, live  │
│   │ 莊  │ │ 閒  │ │ D7  │     │  ────────    │  mono readouts
│   └─────┘ └─────┘ └─────┘     │  1.06%       │
├───────────────────────────────┴──────────────┤
│  the modules, each on the six-row grid       │
└──────────────────────────────────────────────┘
```

**Motion.** One orchestrated moment, not scattered effects: the squeeze. Everything else is near-still — chips settle, the road fills a cell, the Monte Carlo trace draws. On a Dragon 7 the brass accent is the *only* time the palette brightens, and it should feel earned because it is 1-in-44. Respect `prefers-reduced-motion` with a tap-to-reveal fallback for the squeeze.

**Copy voice.** Dry, precise, a little fond of the subject. Never scold the user for taking a side bet — show the number and move on. Errors and empty states in the interface's voice: an unplayed session reads "No hands yet. The math is waiting."

Quality floor, unannounced: responsive to mobile (squeeze must work on touch first), visible keyboard focus, tabular figures everywhere, no layout shift.

---

## 6. Milestones

1. **Engine + solver.** Rules correct, all reference values reproduced, Monte Carlo agrees. No UI. This milestone is the whole product's credibility — do not move on with failing tests.
2. **The table.** Playable, squeezable, bead plate live. Should be fun with zero charts present.
3. **M2 + M3.** Convergence and the paradox. Ship-able public v1.
4. **M4.** Depletion and the Dragon 7 count.
5. **M5.** Consented instrumentation, if still wanted.

---

## 7. Open questions

1. The second variant — recorded as "Fire's/Fortune's Treasure" — needs identifying, and "147s" as a table nickname for Dragon 7s needs confirming. Arthur, if you have a photo of the layout or the paytable placard, that resolves both.
2. Which side bets to price in v1 beyond Dragon 7 / Panda 8? Dragon Bonus and Lucky/Super 6 are well-documented; the progressive Blazing 7s style bets are not, and their paytables vary by property.
3. Commission-based baccarat as well as EZ, or EZ only for v1?
4. Include the machine (electronic terminal) variant, which often has different minimums and speed? Hands-per-hour is a big lever on total expected loss and would make a good addition to M3.
5. Zodiac: decorative or load-bearing? There's a version where the twelve animals index the twelve chapters of the teaching content — but only if the mapping means something. Otherwise it stays as motif in the card backs.
