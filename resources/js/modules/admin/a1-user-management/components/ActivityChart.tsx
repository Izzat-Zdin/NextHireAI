import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react"
import { cn } from "@/lib/utils"

const MIN_HEIGHT = 236
const LEFT = 30
const RIGHT = 14
const TOP = 12
const BOTTOM = 30

const SERIES = [
  { key: "interviews", label: "Interviews finished", short: "Interviews", color: "text-bar", fill: "bg-bar" },
  { key: "resumes", label: "Resumes analysed", short: "Resumes", color: "text-[#b8860b] dark:text-[#7ea6e6]", fill: "bg-[#b8860b] dark:bg-[#7ea6e6]" },
] as const

const shortDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })

/** Highest gridline: the smallest multiple of 4 that fits, so every gridline is a whole number. */
const ceiling = (values: number[]) => Math.max(4, Math.ceil(Math.max(...values) / 4) * 4)

/** Interviews and resumes per week. Hover, tap or use the arrow keys to read one week. */
export function ActivityChart({ weeks, interviews, resumes }: { weeks: string[]; interviews: number[]; resumes: number[] }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [{ width, height }, setSize] = useState({ width: 0, height: MIN_HEIGHT })
  const [active, setActive] = useState<number | null>(null)
  const data = { interviews, resumes }

  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    const observer = new ResizeObserver(() => setSize({ width: box.clientWidth, height: box.clientHeight }))
    observer.observe(box)
    return () => observer.disconnect()
  }, [])

  const last = weeks.length - 1
  const top = ceiling([...interviews, ...resumes])
  const x = (i: number) => LEFT + 14 + (i * (width - LEFT - RIGHT - 28)) / last
  const y = (value: number) => TOP + (1 - value / top) * (height - TOP - BOTTOM)
  const points = (values: number[]) => values.map((value, i) => `${x(i)},${y(value)}`).join(" ")
  const everyLabel = width >= 460

  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const from = event.clientX - event.currentTarget.getBoundingClientRect().left
    setActive(Math.min(last, Math.max(0, Math.round(((from - x(0)) / (x(last) - x(0))) * last))))
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0
    if (!step) return
    event.preventDefault()
    setActive((current) => (current === null ? last : Math.min(last, Math.max(0, current + step))))
  }

  return (
    <div className="flex flex-1 flex-col">
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        {SERIES.map((series) => (
          <li key={series.key} className="flex items-center gap-2">
            <span aria-hidden="true" className={cn("h-[3px] w-3.5 rounded-full", series.fill)} />
            {series.label}
          </li>
        ))}
      </ul>

      <div
        ref={boxRef}
        role="group"
        aria-label="Activity chart. Use the left and right arrow keys to read each week."
        tabIndex={0}
        className="relative flex-1 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        style={{ minHeight: MIN_HEIGHT }}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={() => setActive(null)}
        onBlur={() => setActive(null)}
        onKeyDown={onKeyDown}
      >
        {width > 0 && (
          <svg width={width} height={height} aria-hidden="true" className="absolute inset-0">
            {[0, 1, 2, 3, 4].map((line) => {
              const value = (top / 4) * line
              return (
                <g key={line}>
                  <line x1={LEFT} x2={width - RIGHT} y1={y(value)} y2={y(value)} className="stroke-border" />
                  <text x={LEFT - 10} y={y(value) + 4} textAnchor="end" className="fill-muted-foreground text-xs tabular-nums">
                    {value}
                  </text>
                </g>
              )
            })}
            {weeks.map((week, i) =>
              everyLabel || (last - i) % 2 === 0 ? (
                <text key={week} x={x(i)} y={height - 8} textAnchor="middle" className="fill-muted-foreground text-xs">
                  {shortDate(week)}
                </text>
              ) : null,
            )}
            <g className="text-bar">
              <polygon points={`${x(0)},${y(0)} ${points(interviews)} ${x(last)},${y(0)}`} fill="currentColor" opacity={0.1} />
            </g>
            {active !== null && <line x1={x(active)} x2={x(active)} y1={TOP} y2={y(0)} className="stroke-muted-foreground" strokeDasharray="3 3" />}
            {SERIES.map((series) => (
              <g key={series.key} className={series.color}>
                <polyline points={points(data[series.key])} fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />
                <circle cx={x(active ?? last)} cy={y(data[series.key][active ?? last])} r={5} fill="currentColor" strokeWidth={2} className="stroke-card" />
              </g>
            ))}
          </svg>
        )}
        {active !== null && width > 0 && (
          <div
            role="status"
            className="pointer-events-none absolute top-1 z-10 w-36 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-sm"
            style={active > last / 2 ? { right: width - x(active) + 12 } : { left: x(active) + 12 }}
          >
            <p className="mb-1 font-semibold">Week of {shortDate(weeks[active])}</p>
            {SERIES.map((series) => (
              <p key={series.key} className="flex items-center gap-2 leading-5">
                <span aria-hidden="true" className={cn("h-[3px] w-2.5 rounded-full", series.fill)} />
                <span className="flex-1 text-muted-foreground">{series.short}</span>
                <span className="font-semibold tabular-nums">{data[series.key][active]}</span>
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
