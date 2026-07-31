import { useCallback, useMemo, useRef, useState } from 'react'
import { Shoe, dealHand, handIndex } from '../engine/shoe'
import { freshShoeCounts, type DealtHand, type Winner } from '../engine/types'
import { solveShoe } from '../solver/enumerate'
import { priceAll, factsOf, tierFor, type BetPricing } from '../solver/price'
import { BETS, BETS_BY_ID, betsFor } from '../games/registry'

export type Variant = 'ez' | 'commission'
export type Phase = 'betting' | 'revealing' | 'settled'

export interface RevealSlot {
  side: 'player' | 'banker'
  i: number
}

export interface HandRecord {
  n: number
  winner: Winner
  index: number
  playerTotal: number
  bankerTotal: number
  net: number
  stakes: Record<string, number>
  dragon: boolean
  panda: boolean
}

export const TABLE_MIN = 25
export const TABLE_MAX = 2000
export const SIDE_MAX = 500
export const STARTING_BANKROLL = 2000

export interface GameState {
  seed: string
  variant: Variant
  bankroll: number
  stakes: Record<string, number>
  phase: Phase
  hand: DealtHand | null
  sequence: RevealSlot[]
  revealed: number
  history: HandRecord[]
  pricing: BetPricing[]
  pricingById: Record<string, BetPricing>
  shoeHands: number
  penetration: number
  cardsRemaining: number
  lastResult: HandRecord | null
  dragonLive: boolean
  totalStaked: number
  handled: number
}

export function useGame(initialSeed: string) {
  const [seed, setSeedState] = useState(initialSeed)
  const [variant, setVariant] = useState<Variant>('ez')
  const shoeRef = useRef<Shoe>(new Shoe(initialSeed))
  const saltRef = useRef(0)

  const [bankroll, setBankroll] = useState(STARTING_BANKROLL)
  const [stakes, setStakes] = useState<Record<string, number>>({})
  const [lastStakes, setLastStakes] = useState<Record<string, number>>({})
  const [phase, setPhase] = useState<Phase>('betting')
  const [hand, setHand] = useState<DealtHand | null>(null)
  const [revealed, setRevealed] = useState(0)
  const [history, setHistory] = useState<HandRecord[]>([])
  const [lastResult, setLastResult] = useState<HandRecord | null>(null)
  const [composition, setComposition] = useState<Int32Array>(() => shoeRef.current.composition())
  const [handled, setHandled] = useState(0)

  const bets = useMemo(() => betsFor(variant), [variant])

  /**
   * Every number on the felt is solved from the live shoe composition, not
   * looked up. A full solve is about five milliseconds, so it simply runs
   * after each hand; the readouts are therefore correct mid-shoe rather than
   * approximately correct.
   */
  const pricing = useMemo(() => priceAll(bets, solveShoe(composition)), [bets, composition])
  const pricingById = useMemo(
    () => Object.fromEntries(pricing.map((p) => [p.id, p])),
    [pricing],
  )

  /**
   * The same bets against an untouched eight-deck shoe. Keeping both around
   * lets the felt show how far the live composition has already drifted, which
   * is the difference between a confusing number and the point of module four.
   */
  const freshPricing = useMemo(() => priceAll(BETS, solveShoe(freshShoeCounts(8))), [])
  const freshPricingById = useMemo(
    () => Object.fromEntries(freshPricing.map((p) => [p.id, p])),
    [freshPricing],
  )

  const sequence = useMemo<RevealSlot[]>(() => {
    if (!hand) return []
    const s: RevealSlot[] = [
      { side: 'player', i: 0 },
      { side: 'player', i: 1 },
      { side: 'banker', i: 0 },
      { side: 'banker', i: 1 },
    ]
    if (hand.playerCards.length === 3) s.push({ side: 'player', i: 2 })
    if (hand.bankerCards.length === 3) s.push({ side: 'banker', i: 2 })
    return s
  }, [hand])

  const totalStaked = useMemo(
    () => Object.values(stakes).reduce((a, b) => a + b, 0),
    [stakes],
  )

  /**
   * A Dragon is live when the banker is taking a third card and the player's
   * final total is under seven — at that moment a banker 7 wins the hand and
   * pays the bet. This is knowable from the cards already face-up, so
   * signalling it gives nothing away; it is the same information the table
   * has, and it is why the room goes quiet before that particular card.
   */
  const dragonLive = useMemo(() => {
    if (!hand || phase !== 'revealing') return false
    const slot = sequence[revealed]
    if (!slot || slot.side !== 'banker' || slot.i !== 2) return false
    return hand.outcome.playerTotal < 7
  }, [hand, phase, sequence, revealed])

  const place = useCallback(
    (betId: string, amount: number) => {
      if (phase !== 'betting') return
      setStakes((cur) => {
        const def = BETS_BY_ID[betId]
        const cap = def.group === 'main' ? TABLE_MAX : SIDE_MAX
        const already = Object.values(cur).reduce((a, b) => a + b, 0)
        const room = Math.max(0, bankroll - already)
        const next = Math.min((cur[betId] ?? 0) + Math.min(amount, room), cap)
        if (next <= 0) return cur
        return { ...cur, [betId]: next }
      })
    },
    [phase, bankroll],
  )

  const clearBets = useCallback(() => {
    if (phase === 'betting') setStakes({})
  }, [phase])

  const rebet = useCallback(() => {
    if (phase !== 'betting') return
    const total = Object.values(lastStakes).reduce((a, b) => a + b, 0)
    if (total > 0 && total <= bankroll) setStakes(lastStakes)
  }, [phase, lastStakes, bankroll])

  const deal = useCallback(() => {
    if (phase !== 'betting' || totalStaked <= 0) return
    if (shoeRef.current.exhausted) shoeRef.current = new Shoe(`${seed}#${saltRef.current}`)
    saltRef.current += 1
    const h = dealHand(() => shoeRef.current.draw())
    setHand(h)
    setRevealed(0)
    setPhase('revealing')
    setLastResult(null)
  }, [phase, totalStaked, seed])

  const settle = useCallback(
    (h: DealtHand) => {
      const idx = handIndex(h)
      const facts = factsOf(h.outcome)
      let net = 0
      for (const [betId, amount] of Object.entries(stakes)) {
        const def = BETS_BY_ID[betId]
        const t = tierFor(def, facts)
        if (t >= 0) net += amount * def.tiers[t].payout
      }
      const record: HandRecord = {
        n: history.length + 1,
        winner: h.winner,
        index: idx,
        playerTotal: h.outcome.playerTotal,
        bankerTotal: h.outcome.bankerTotal,
        net,
        stakes,
        dragon: h.winner === 'banker' && h.outcome.bankerCards === 3 && h.outcome.bankerTotal === 7,
        panda: h.winner === 'player' && h.outcome.playerCards === 3 && h.outcome.playerTotal === 8,
      }
      setBankroll((b) => b + net)
      setHistory((prev) => [...prev, record])
      setLastResult(record)
      setLastStakes(stakes)
      setComposition(shoeRef.current.composition())
      setHandled((n) => n + 1)
      setPhase('settled')
    },
    [stakes, history.length],
  )

  const revealNext = useCallback(() => {
    if (!hand) return
    const next = revealed + 1
    setRevealed(next)
    if (next >= sequence.length) settle(hand)
  }, [hand, revealed, sequence.length, settle])

  const revealAll = useCallback(() => {
    if (!hand) return
    setRevealed(sequence.length)
    settle(hand)
  }, [hand, sequence.length, settle])

  const nextHand = useCallback(() => {
    setPhase('betting')
    setHand(null)
    setRevealed(0)
    setStakes({})
  }, [])

  const setSeed = useCallback((s: string) => {
    setSeedState(s)
    shoeRef.current = new Shoe(s)
    saltRef.current = 0
    setComposition(shoeRef.current.composition())
    setBankroll(STARTING_BANKROLL)
    setStakes({})
    setHistory([])
    setHand(null)
    setRevealed(0)
    setLastResult(null)
    setPhase('betting')
    setHandled(0)
  }, [])

  const newShoe = useCallback(() => {
    saltRef.current += 1
    shoeRef.current = new Shoe(`${seed}#${saltRef.current}`)
    setComposition(shoeRef.current.composition())
  }, [seed])

  return {
    seed,
    setSeed,
    variant,
    setVariant,
    bets,
    bankroll,
    stakes,
    lastStakes,
    phase,
    hand,
    sequence,
    revealed,
    history,
    pricing,
    pricingById,
    freshPricingById,
    lastResult,
    dragonLive,
    totalStaked,
    handled,
    composition,
    penetration: shoeRef.current.penetration,
    cardsRemaining: shoeRef.current.remaining,
    salt: saltRef.current,
    place,
    clearBets,
    rebet,
    deal,
    revealNext,
    revealAll,
    nextHand,
    newShoe,
  }
}

export type Game = ReturnType<typeof useGame>
