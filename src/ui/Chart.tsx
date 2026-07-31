import type { ReactNode } from 'react'
import type { ScaleContinuousNumeric } from 'd3-scale'

/**
 * Charts are drawn as SVG directly rather than through a chart library,
 * because the house style here is closer to a scoreboard than to a dashboard
 * and a library would spend the whole time being argued with.
 */

export const M = { top: 14, right: 16, bottom: 26, left: 46 }

export function Frame({
  width,
  height,
  children,
  label,
}: {
  width: number
  height: number
  children: ReactNode
  label: string
}) {
  return (
    <svg
      className="chart"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      preserveAspectRatio="none"
      style={{ height }}
    >
      {children}
    </svg>
  )
}

type Scale = ScaleContinuousNumeric<number, number>

export function AxisBottom({
  scale,
  y,
  ticks,
  format,
}: {
  scale: Scale
  y: number
  ticks: number[]
  format: (v: number) => string
}) {
  return (
    <g className="axis">
      {ticks.map((t) => (
        <g key={t} transform={`translate(${scale(t)},${y})`}>
          <line y2={4} />
          <text y={15} textAnchor="middle">
            {format(t)}
          </text>
        </g>
      ))}
    </g>
  )
}

export function AxisLeft({
  scale,
  x,
  ticks,
  format,
  gridWidth,
}: {
  scale: Scale
  x: number
  ticks: number[]
  format: (v: number) => string
  gridWidth?: number
}) {
  return (
    <g className="axis">
      {ticks.map((t) => (
        <g key={t} transform={`translate(${x},${scale(t)})`}>
          {gridWidth ? <line className="grid-line" x2={gridWidth} stroke="var(--faint)" /> : null}
          <text x={-8} dy="0.32em" textAnchor="end">
            {format(t)}
          </text>
        </g>
      ))}
    </g>
  )
}

export function Legend({ items }: { items: { color: string; label: string; dash?: boolean }[] }) {
  return (
    <div className="chart-legend">
      {items.map((i) => (
        <span key={i.label}>
          <i
            style={{
              background: i.dash ? 'none' : i.color,
              borderTop: i.dash ? `1px dashed ${i.color}` : undefined,
              height: i.dash ? 0 : 2,
            }}
          />
          {i.label}
        </span>
      ))}
    </div>
  )
}
