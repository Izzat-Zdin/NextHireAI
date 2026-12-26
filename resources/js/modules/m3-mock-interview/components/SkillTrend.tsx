import { useEffect, useState } from "react"
import { ArrowDownRight, ArrowUpRight, Minus, Target } from "lucide-react"
import { Card } from "@/components/ui"
import { Button } from "@/components/shadcn/button"
import { useNavigate } from "@/lib/router"
import { FOCUS, findWeakSpot } from "../services/focus"
import { api } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"

/** One finished session's per-skill averages (GET /api/interview/trends), oldest first. */
export interface TrendPoint {
  session_id: string
  date: string
  role: string
  answers: number
  overall: number
  relevance: number
  clarity: number
  specificity: number
  technical: number
  filler_rate: number | null
  speaking_rate: number | null
  eye_contact: number | null
}

type MetricKey = "overall" | "relevance" | "clarity" | "specificity" | "technical" | "filler_rate" | "eye_contact"

interface Metric {
  key: MetricKey
  label: string
  hint: string
  /** Fixed y-range so a small wobble never looks like a cliff. null max = scale to the data. */
  min: number
  max: number | null
  format: (n: number) => string
  /** Lower is better (filler words). */
  lowerIsBetter?: boolean
}

const METRICS: Metric[] = [
  { key: "overall", label: "Overall score", hint: "Average answer score", min: 0, max: 100, format: (n) => `${Math.round(n)}` },
  { key: "relevance", label: "Relevance", hint: "Answers the question asked", min: 0, max: 10, format: (n) => n.toFixed(1) },
  { key: "clarity", label: "Clarity", hint: "Clear sentences, few fillers", min: 0, max: 10, format: (n) => n.toFixed(1) },
  { key: "specificity", label: "Specificity & STAR", hint: "Examples, numbers, a result", min: 0, max: 10, format: (n) => n.toFixed(1) },
  { key: "technical", label: "Role knowledge", hint: "Terms used for the role", min: 0, max: 10, format: (n) => n.toFixed(1) },
  { key: "filler_rate", label: "Filler words", hint: "Per 100 words · lower is better", min: 0, max: null, format: (n) => n.toFixed(1), lowerIsBetter: true },
  { key: "eye_contact", label: "Eye contact", hint: "Time facing the camera", min: 0, max: 100, format: (n) => `${Math.round(n)}%` },
]

const W = 240
const H = 64
const PAD_X = 6
const PAD_Y = 8
/** Horizontal place of session i inside the chart, shared by the line and the dates under it. */
const pointX = (i: number, count: number) => (count === 1 ? W / 2 : PAD_X + (i * (W - PAD_X * 2)) / (count - 1))

/** Small dates under a chart: the day of every session, and the month where it starts or changes. */
function DateAxis({ dates, active }: { dates: string[]; active: number | null }) {
  const months = dates.map((d) => formatDate(d, { month: "short" }))
  const shown = active ?? dates.length - 1
  return (
    <div className="relative h-7 text-[10px] leading-3 text-muted-foreground tabular-nums" aria-hidden="true">
      {dates.map((date, i) => (
        <span
          key={i}
          className={cn("absolute top-0 -translate-x-1/2 text-center", i === shown && "font-bold text-foreground")}
          style={{ left: `${(pointX(i, dates.length) / W) * 100}%` }}
        >
          {formatDate(date, { day: "numeric" })}
          {(i === 0 || months[i] !== months[i - 1]) && <span className="block font-medium">{months[i]}</span>}
        </span>
      ))}
    </div>
  )
}

function Sparkline({ values, metric, active, onActive, labels }: { values: (number | null)[]; metric: Metric; active: number | null; onActive: (i: number | null) => void; labels: string[] }) {
  const present = values.filter((v): v is number => v !== null)
  const max = metric.max ?? Math.max(1, ...present) * 1.15
  const x = (i: number) => pointX(i, values.length)
  const y = (v: number) => PAD_Y + (1 - (v - metric.min) / (max - metric.min || 1)) * (H - PAD_Y * 2)

  // Break the line where a session has no value (for example no camera).
  let d = ""
  values.forEach((v, i) => {
    if (v === null) return
    d += `${i === 0 || values[i - 1] === null ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`
  })
  const last = values.length - 1
  const step = values.length > 1 ? (W - PAD_X * 2) / (values.length - 1) : W

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-16 w-full overflow-visible" preserveAspectRatio="none" aria-hidden="true" onMouseLeave={() => onActive(null)}>
      {/* Recessive baseline and mid grid line */}
      <line x1={0} x2={W} y1={H - PAD_Y} y2={H - PAD_Y} stroke="var(--border)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      <line x1={0} x2={W} y1={H / 2} y2={H / 2} stroke="var(--border)" strokeWidth={1} strokeDasharray="2 4" vectorEffect="non-scaling-stroke" opacity={0.6} />
      {active !== null && <line x1={x(active)} x2={x(active)} y1={0} y2={H} stroke="var(--muted-foreground)" strokeWidth={1} vectorEffect="non-scaling-stroke" opacity={0.5} />}
      <path d={d} fill="none" stroke="var(--primary)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {values.map((v, i) =>
        v === null ? null : (
          <circle
            key={i}
            cx={x(i)}
            cy={y(v)}
            r={i === active || (active === null && i === last) ? 4 : 2}
            fill="var(--primary)"
            stroke="var(--card)"
            strokeWidth={i === active || (active === null && i === last) ? 2 : 0}
            vectorEffect="non-scaling-stroke"
          />
        ),
      )}
      {/* Hit targets wider than the marks: one column per session */}
      {values.map((_, i) => (
        <rect key={`hit-${i}`} x={x(i) - step / 2} y={0} width={step} height={H} fill="transparent" onMouseEnter={() => onActive(i)}>
          <title>{labels[i]}</title>
        </rect>
      ))}
    </svg>
  )
}

/** Small multiples: one line per skill across the latest finished sessions, with a shared hover. */
export function SkillTrend({ refreshKey }: { refreshKey: number }) {
  const [points, setPoints] = useState<TrendPoint[] | null>(null)
  const [active, setActive] = useState<number | null>(null)
  const [asTable, setAsTable] = useState(false)
  const navigate = useNavigate()

  useEffect(() => {
    api
      .get<TrendPoint[]>("/api/interview/trends?limit=12")
      .then(setPoints)
      .catch(() => setPoints([]))
  }, [refreshKey])

  if (!points) return null
  if (points.length < 2)
    return (
      <Card title="Skill trend">
        <p className="text-sm text-muted-foreground">Finish at least two interviews to see how each skill changes over time.</p>
      </Card>
    )

  const labels = points.map((p) => formatDate(p.date, { day: "numeric", month: "short" }))
  const metrics = METRICS.filter((m) => points.some((p) => p[m.key] !== null))
  const shown = active ?? points.length - 1
  const weak = findWeakSpot(points)

  return (
    <Card
      title={`Skill trend (last ${points.length} sessions)`}
      action={
        <button
          type="button"
          onClick={() => setAsTable((v) => !v)}
          aria-pressed={asTable}
          className="text-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {asTable ? "Show charts" : "Show as table"}
        </button>
      }
    >
      {weak && (
        <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border bg-muted/40 p-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-full border bg-background" aria-hidden="true">
            <Target className="size-4" />
          </span>
          <div className="min-w-0 flex-1 basis-60">
            <p className="text-sm font-semibold">
              Your weak spot: {FOCUS[weak.skill].label} · {weak.value.toFixed(1)}/10
            </p>
            <p className="text-xs text-muted-foreground">Average over your last {Math.min(3, points.length)} sessions. A short 3-question session aimed at it helps most.</p>
          </div>
          <Button
            type="button"
            className="min-h-10 max-sm:w-full"
            onClick={() => navigate(`/interview?focus=${weak.skill}&from=${weak.value}`)}
          >
            Practise {FOCUS[weak.skill].label}
          </Button>
        </div>
      )}

      {asTable ? (
        <div className="-mx-1 overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="px-1 py-2 font-medium">Session</th>
                {metrics.map((m) => (
                  <th key={m.key} className="px-1 py-2 text-right font-medium">
                    {m.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {points.map((p, i) => (
                <tr key={p.session_id} className="border-b last:border-b-0">
                  <td className="px-1 py-2">
                    {labels[i]} <span className="text-muted-foreground">· {p.role}</span>
                  </td>
                  {metrics.map((m) => (
                    <td key={m.key} className="px-1 py-2 text-right tabular-nums">
                      {p[m.key] === null ? "–" : m.format(p[m.key] as number)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <p className="mb-4 text-sm text-muted-foreground" aria-live="polite">
            {active === null ? "Latest session" : "Session"} · <span className="font-medium text-foreground">{labels[shown]}</span> · {points[shown].role}. Hover a chart to compare sessions.
          </p>
          <ul className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 xl:grid-cols-4">
            {metrics.map((m) => {
              const values = points.map((p) => p[m.key] as number | null)
              const present = values.filter((v): v is number => v !== null)
              const first = present[0]
              const latest = present[present.length - 1]
              const value = values[shown]
              const change = present.length > 1 ? latest - first : 0
              const better = m.lowerIsBetter ? change < 0 : change > 0
              const flat = Math.abs(change) < (m.max === 100 ? 1 : 0.1)
              const Icon = flat ? Minus : change > 0 ? ArrowUpRight : ArrowDownRight
              return (
                <li key={m.key} className="flex min-w-0 flex-col gap-1 rounded-xl border bg-card p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{m.label}</p>
                      <p className="text-xs text-muted-foreground">{m.hint}</p>
                    </div>
                    <strong className="shrink-0 font-heading text-xl font-bold tabular-nums">{value === null ? "–" : m.format(value)}</strong>
                  </div>
                  <Sparkline values={values} metric={m} active={active} onActive={setActive} labels={labels} />
                  <DateAxis dates={points.map((p) => p.date)} active={active} />
                  <p
                    className={cn(
                      "flex items-center gap-1 text-xs font-medium",
                      flat ? "text-muted-foreground" : better ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-300",
                    )}
                  >
                    <Icon className="size-3.5" aria-hidden="true" />
                    {flat ? "No change" : `${change > 0 ? "+" : "−"}${m.format(Math.abs(change))} since ${labels[values.indexOf(first)]}`}
                    <span className="sr-only">{flat ? "" : better ? "(better)" : "(worse)"}</span>
                  </p>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </Card>
  )
}
