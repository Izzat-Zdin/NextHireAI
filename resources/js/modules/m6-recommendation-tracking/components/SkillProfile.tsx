// Skill profile radar, shared by the dashboard and the Career Readiness Report.
import type { TrendPoint } from "@/modules/m3-mock-interview/components/SkillTrend"

export interface SkillAxis {
  label: string
  /** 0-100, or null when there is no data yet. */
  value: number | null
  /** Where to practise it. */
  to: string
  tip: string
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)))
const avg = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null)

/** Six axes: four interview skills and delivery from the last 3 finished sessions (0-10 → 0-100), plus the latest resume score. */
export function skillAxes(trends: TrendPoint[], resumeScore: number | null): SkillAxis[] {
  const last = trends.slice(-3)
  const skill = (key: "relevance" | "clarity" | "specificity" | "technical") => {
    const v = avg(last.map((p) => Number(p[key])).filter((n) => Number.isFinite(n)))
    return v === null ? null : clamp(v * 10)
  }
  const fillerRate = avg(last.map((p) => p.filler_rate).filter((n): n is number => n !== null))
  return [
    { label: "Relevance", value: skill("relevance"), to: "/interview?focus=relevance", tip: "Answer the exact question first, then add detail." },
    { label: "Clarity", value: skill("clarity"), to: "/interview?focus=clarity", tip: "Short sentences, one idea each." },
    { label: "Specificity", value: skill("specificity"), to: "/interview?focus=specificity", tip: "Use STAR and end with a number in the result." },
    { label: "Role knowledge", value: skill("technical"), to: "/interview?focus=technical", tip: "Use the terms and tools of the role." },
    // 0 fillers per 100 words = 100; 10 or more = 0.
    { label: "Delivery", value: fillerRate === null ? null : clamp(100 - fillerRate * 10), to: "/interview?focus=fillers", tip: "Pause instead of saying um or uh." },
    { label: "Resume", value: resumeScore === null ? null : clamp(resumeScore), to: "/resume", tip: "Add numbers, action verbs and the skills the role needs." },
  ]
}

/** Strongest two and weakest two axes that have data. */
export function strengthsAndFocus(axes: SkillAxis[]) {
  const known = axes.filter((a): a is SkillAxis & { value: number } => a.value !== null)
  return {
    known,
    strengths: [...known].sort((a, b) => b.value - a.value).slice(0, 2),
    focus: [...known].sort((a, b) => a.value - b.value).slice(0, 2),
  }
}

/** Six-axis SVG radar. Values 0-100; null is drawn at 0 and labelled "no data". */
export function SkillRadar({ axes }: { axes: Pick<SkillAxis, "label" | "value">[] }) {
  const size = 300
  const c = size / 2
  const r = 105
  const point = (i: number, v: number) => {
    const a = (Math.PI * 2 * i) / axes.length - Math.PI / 2
    return [c + (Math.cos(a) * (r * v)) / 100, c + (Math.sin(a) * (r * v)) / 100]
  }
  const ring = (v: number) => axes.map((_, i) => point(i, v).join(",")).join(" ")
  const shape = axes.map((a, i) => point(i, a.value ?? 0).join(",")).join(" ")
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto w-full max-w-[320px]" role="img" aria-label={axes.map((a) => `${a.label} ${a.value ?? "no data"}`).join(", ")}>
      {[25, 50, 75, 100].map((v) => (
        <polygon key={v} points={ring(v)} fill="none" stroke="currentColor" className="text-border" strokeWidth={1} />
      ))}
      {axes.map((_, i) => {
        const [x, y] = point(i, 100)
        return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="currentColor" className="text-border" strokeWidth={1} />
      })}
      <polygon points={shape} className="fill-primary/20 stroke-primary" strokeWidth={2} strokeLinejoin="round" />
      {axes.map((a, i) => {
        const [x, y] = point(i, a.value ?? 0)
        return <circle key={a.label} cx={x} cy={y} r={4} className="fill-primary" />
      })}
      {axes.map((a, i) => {
        const [x, y] = point(i, 128)
        return (
          <text key={a.label} x={x} y={y} textAnchor="middle" dominantBaseline="middle" className="fill-foreground text-[11px] font-medium">
            <tspan x={x}>{a.label}</tspan>
            <tspan x={x} dy="13" className="fill-muted-foreground">
              {a.value === null ? "no data" : a.value}
            </tspan>
          </text>
        )
      })}
    </svg>
  )
}
