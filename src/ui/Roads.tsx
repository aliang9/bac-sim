import { useMemo } from 'react'
import type { Winner } from '../engine/types'
import type { HandRecord } from './useGame'
import { CJK } from './format'

/**
 * The scoreboard is not decoration. It is the visual vernacular of this game,
 * it is the first chart the app draws, and its grid — six rows, filled top to
 * bottom then rightward — is the rhythm every other module is laid out on.
 *
 * It is also, read honestly, a record of noise. The app renders it faithfully
 * and declines to draw a conclusion from it.
 */

const ROWS = 6

export function BeadPlate({ history }: { history: HandRecord[] }) {
  const columns = Math.max(6, Math.ceil(history.length / ROWS) + 1)
  const cells = columns * ROWS

  return (
    <div className="panel">
      <div className="panel-head">
        <span>Bead plate</span>
        <span className="cjk">珠盤路</span>
      </div>
      {history.length === 0 ? (
        <p className="road-empty">No hands yet. The math is waiting.</p>
      ) : (
        <div className="road-scroll">
          <div className="road" style={{ ['--row' as string]: ROWS }}>
            {Array.from({ length: cells }, (_, i) => {
              const h = history[i]
              if (!h) return <span key={i} className="bead empty" aria-hidden="true" />
              return (
                <span
                  key={i}
                  className={`bead ${h.winner}`}
                  title={`Hand ${h.n}: ${h.winner} ${h.playerTotal}–${h.bankerTotal}`}
                >
                  {CJK[h.winner]}
                  {(h.dragon || h.panda) && <i className="bead-dot" />}
                </span>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

interface BigCell {
  col: number
  row: number
  winner: Exclude<Winner, 'tie'>
  ties: number
}

/**
 * Classic big road: ties do not open a column, they tick the cell they landed
 * on; a streak longer than six rows turns and runs along the bottom.
 */
export function buildBigRoad(history: HandRecord[]): BigCell[] {
  const cells: BigCell[] = []
  const taken = new Set<string>()
  let col = -1
  let row = 0
  let last: Exclude<Winner, 'tie'> | null = null
  let maxCol = -1

  for (const h of history) {
    if (h.winner === 'tie') {
      if (cells.length) cells[cells.length - 1].ties++
      continue
    }
    const w = h.winner
    if (last === null || w !== last) {
      col = maxCol + 1
      row = 0
    } else if (row + 1 < ROWS && !taken.has(`${col},${row + 1}`)) {
      row += 1
    } else {
      col += 1
    }
    while (taken.has(`${col},${row}`)) col += 1
    taken.add(`${col},${row}`)
    cells.push({ col, row, winner: w, ties: 0 })
    maxCol = Math.max(maxCol, col)
    last = w
  }
  return cells
}

export function BigRoad({ history }: { history: HandRecord[] }) {
  const cells = useMemo(() => buildBigRoad(history), [history])
  const columns = Math.max(8, (cells.at(-1)?.col ?? 0) + 2)
  const byKey = useMemo(
    () => new Map(cells.map((c) => [`${c.col},${c.row}`, c])),
    [cells],
  )

  return (
    <div className="panel">
      <div className="panel-head">
        <span>Big road</span>
        <span className="cjk">大路</span>
      </div>
      {cells.length === 0 ? (
        <p className="road-empty">Nothing decided yet.</p>
      ) : (
        <div className="road-scroll">
          <div className="road" style={{ ['--row' as string]: ROWS }}>
            {Array.from({ length: columns * ROWS }, (_, i) => {
              const col = Math.floor(i / ROWS)
              const row = i % ROWS
              const c = byKey.get(`${col},${row}`)
              return (
                <span key={i} className="big-road-cell">
                  {c && (
                    <span
                      className={`big-ring ${c.winner}`}
                      title={c.ties ? `${c.ties} tie${c.ties > 1 ? 's' : ''}` : undefined}
                      style={
                        c.ties
                          ? { boxShadow: 'inset 0 0 0 1px var(--brass)' }
                          : undefined
                      }
                    />
                  )}
                </span>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
