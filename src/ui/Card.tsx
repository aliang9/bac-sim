import { useCallback, useEffect, useRef, useState } from 'react'
import type { RankClass } from '../engine/types'
import { faceFor, pointLabel } from './cards'

const REDUCED = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** The zodiac stays a motif: it lives on the card back and nowhere else. */
function CardBack() {
  return (
    <svg viewBox="0 0 100 142" aria-hidden="true" preserveAspectRatio="none">
      <defs>
        <pattern id="zodiac-lattice" width="14" height="14" patternUnits="userSpaceOnUse">
          <path
            d="M7 0 L14 7 L7 14 L0 7 Z"
            fill="none"
            stroke="var(--brass)"
            strokeOpacity="0.32"
            strokeWidth="0.6"
          />
          <circle cx="7" cy="7" r="1.5" fill="var(--brass)" fillOpacity="0.22" />
        </pattern>
      </defs>
      <rect width="100" height="142" fill="var(--oxblood)" />
      <rect x="4" y="4" width="92" height="134" fill="url(#zodiac-lattice)" rx="2" />
      <rect
        x="4"
        y="4"
        width="92"
        height="134"
        fill="none"
        stroke="var(--brass)"
        strokeOpacity="0.4"
        strokeWidth="0.8"
        rx="2"
      />
      <text
        x="50"
        y="78"
        textAnchor="middle"
        fontFamily="var(--serif)"
        fontSize="30"
        fill="var(--brass)"
        fillOpacity="0.5"
      >
        莊
      </text>
    </svg>
  )
}

export interface CardProps {
  rank: RankClass
  salt: number
  /** Face-up cards are inert; face-down ones are inert unless squeezable. */
  revealed: boolean
  squeezable?: boolean
  /** A Dragon 7 is live on this card: heavier peel, and the room goes quiet. */
  dragonLive?: boolean
  small?: boolean
  onReveal?: () => void
  label?: string
}

/**
 * The squeeze.
 *
 * A card is not a button that flips. It is a thing you bend the corner of
 * until the pip comes out, and it does not commit until you let go. The peel
 * is driven directly by pointer position — no easing, no timeline — so the
 * card is exactly as far open as your thumb has pushed it, which is the entire
 * physical sensation being reproduced. Release past the commit threshold and
 * it opens the rest of the way; release short and it snaps shut with nothing
 * given away.
 *
 * When a Dragon 7 is live the transfer function stiffens: the same drag buys
 * less reveal, so the last centimetre takes real effort. That resistance is
 * the only place in the app where the interface editorialises, and it is
 * earned, because the event is roughly one hand in forty-four.
 */
export function Card({
  rank,
  salt,
  revealed,
  squeezable = false,
  dragonLive = false,
  small = false,
  onReveal,
  label,
}: CardProps) {
  const [t, setT] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; base: number } | null>(null)
  const committed = useRef(false)

  useEffect(() => {
    if (revealed) setT(1)
  }, [revealed])

  const commit = useCallback(() => {
    if (committed.current) return
    committed.current = true
    setT(1)
    onReveal?.()
  }, [onReveal])

  // Belt and braces: if a pointer is lost to a context menu, a scroll gesture
  // or the window losing focus, the card must not be left stuck half-open.
  useEffect(() => {
    if (!squeezable || revealed) return
    const release = () => {
      if (!drag.current) return
      drag.current = null
      setT((cur) => {
        if (cur > 0.58) {
          queueMicrotask(commit)
          return 1
        }
        return 0
      })
    }
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    return () => {
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
    }
  }, [squeezable, revealed, commit])

  const onPointerDown = (e: React.PointerEvent) => {
    if (!squeezable || revealed) return
    if (REDUCED()) {
      commit()
      return
    }
    // Capture on the card itself, never on e.target: the back face unmounts as
    // the peel completes, and capturing a node that disappears mid-drag loses
    // the pointerup entirely. A squeeze released off the edge of the card must
    // still count, because that is where a thumb naturally ends up.
    e.currentTarget.setPointerCapture?.(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, base: t }
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const el = ref.current
    const span = (el?.offsetWidth ?? 100) * 1.35
    // Pull along the card's diagonal — up and to the left, the way a thumb
    // actually lifts the bottom-right corner off the felt.
    const dx = d.x - e.clientX
    const dy = d.y - e.clientY
    const along = (dx + dy) / 2 / span
    const resistance = dragonLive ? 0.52 : 1
    setT(Math.max(0, Math.min(1, d.base + along * resistance)))
  }

  const onPointerUp = () => {
    if (!drag.current) return
    drag.current = null
    setT((cur) => {
      if (cur > 0.58) {
        queueMicrotask(commit)
        return 1
      }
      return 0
    })
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!squeezable || revealed) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      commit()
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault()
      setT((c) => Math.min(1, c + 0.12))
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault()
      setT((c) => Math.max(0, c - 0.12))
    }
  }

  const face = faceFor(rank, salt)
  const open = revealed ? 1 : t
  // The back recedes along a diagonal from the bottom-right corner. At t=0.5
  // exactly half the card is showing; at 1 the back is gone.
  const cut = open * 200
  const clip = `polygon(0 0, 100% 0, 100% ${100 - cut}%, ${100 - cut}% 100%, 0 100%)`
  const lift = open > 0 && open < 1

  return (
    <div
      ref={ref}
      className={`card${small ? ' small' : ''}${squeezable && !revealed ? ' squeezable' : ''}${
        dragonLive && squeezable && !revealed ? ' dragon-live' : ''
      }`}
      style={{
        transform: lift
          ? `rotate(${(-open * 1.8).toFixed(2)}deg) translateY(${(-open * 4).toFixed(1)}px)`
          : undefined,
        transition: drag.current ? 'none' : 'transform 0.35s cubic-bezier(.2,.8,.3,1)',
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      tabIndex={squeezable && !revealed ? 0 : -1}
      role={squeezable && !revealed ? 'button' : 'img'}
      aria-label={
        revealed
          ? `${label ? label + ' ' : ''}${face.label} of ${face.suit}, worth ${pointLabel(rank)}`
          : `Face-down card. Drag to squeeze, or press Enter to turn it over.${
              dragonLive ? ' A Dragon 7 is live on this card.' : ''
            }`
      }
    >
      <div className={`card-face${face.red ? ' red' : ''}`}>
        <span className="card-index">
          {face.label}
          <br />
          {face.suit}
        </span>
        <span className="card-pip">{face.suit}</span>
        <span className="card-index br">
          {face.label}
          <br />
          {face.suit}
        </span>
        <span className="card-value">{pointLabel(rank)}</span>
      </div>

      {open < 1 && (
        <>
          <div
            className="card-back"
            style={{
              clipPath: clip,
              WebkitClipPath: clip,
              transition: drag.current ? 'none' : 'clip-path 0.35s cubic-bezier(.2,.8,.3,1)',
            }}
          >
            <CardBack />
          </div>
          {open > 0.02 && (
            <div className="card-peel">
              <div
                className="card-peel-edge"
                style={{
                  left: `${100 - cut}%`,
                  top: `${100 - cut}%`,
                  transform: 'rotate(-45deg)',
                }}
              />
              <div className="card-peel-shadow" style={{ opacity: 0.35 + open * 0.4 }} />
            </div>
          )}
        </>
      )}
    </div>
  )
}
