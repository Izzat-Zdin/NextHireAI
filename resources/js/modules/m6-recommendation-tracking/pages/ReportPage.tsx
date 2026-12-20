import { useEffect, useState } from "react"
import { ArrowRight, Award, BookOpen, FileText, Lock, Mic, Printer, Target, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react"
import { useNavigate } from "@/lib/router"
import { api } from "@/lib/api"
import { Alert, Badge, Button, Card, LoadingState, PageIntro, ScoreRing } from "@/components/ui"
import { errorMessage } from "@/lib/format"
import { completedSessions, deriveSkillGaps, fetchLearningProgress, fetchResources, fetchResumes, fetchSessions, inferTargetRole } from "@/lib/insights"
import type { InterviewSessionSummary, LearningProgressRow, LearningResource, ResumeRow } from "@/lib/types"
import { useAuth } from "@/modules/m1-user-management/context/AuthContext"
import type { TrendPoint } from "@/modules/m3-mock-interview/components/SkillTrend"

/**
 * Career Readiness Report (Module 6): one printable page that brings every module together.
 * Read-only: it uses the same APIs as the dashboard and the interview history, and stores nothing.
 *
 * Readiness index = resume 35% + interview 40% + learning 25%
 *  - resume: latest resume analysis score
 *  - interview: average of the last 3 finished mock interviews
 *  - learning: share of priority skill gaps covered by finished resources (no gaps: 10 points per finished resource, up to 100)
 */

interface Data {
  resumes: ResumeRow[]
  sessions: InterviewSessionSummary[]
  learning: LearningProgressRow[]
  resources: LearningResource[]
  trends: TrendPoint[]
}

const WEIGHTS = { resume: 0.35, interview: 0.4, learning: 0.25 }
const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)))
const avg = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null)

function level(index: number) {
  if (index >= 80) return { label: "Interview-ready", tone: "green" as const, text: "You are ready for real interviews. Keep practising to stay sharp." }
  if (index >= 65) return { label: "Almost ready", tone: "blue" as const, text: "A few focused improvements will make you interview-ready." }
  if (index >= 45) return { label: "Developing", tone: "amber" as const, text: "Good foundations. Work on the focus areas below, one at a time." }
  return { label: "Getting started", tone: "slate" as const, text: "Start with your resume and a first mock interview to build your profile." }
}

/** Six-axis skill profile, drawn as an SVG radar. Values 0-100; null = no data (drawn at 0, label says "no data"). */
function Radar({ axes }: { axes: { label: string; value: number | null }[] }) {
  const size = 300
  const c = size / 2
  const r = 105
  const point = (i: number, v: number) => {
    const a = (Math.PI * 2 * i) / axes.length - Math.PI / 2
    return [c + Math.cos(a) * (r * v) / 100, c + Math.sin(a) * (r * v) / 100]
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

function Bar({ icon: Icon, label, value, weight, note }: { icon: LucideIcon; label: string; value: number | null; weight: number; note: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="inline-flex items-center gap-2 font-medium">
          <Icon size={15} className="text-muted-foreground" aria-hidden="true" /> {label}
          <span className="text-xs font-normal text-muted-foreground">({Math.round(weight * 100)}%)</span>
        </span>
        <strong className="tabular-nums">{value === null ? "—" : `${value}/100`}</strong>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary" style={{ width: `${value ?? 0}%` }} />
      </div>
      <span className="text-xs text-muted-foreground">{note}</span>
    </div>
  )
}

function Change({ label, from, to, unit = "" }: { label: string; from: number | null; to: number | null; unit?: string }) {
  const diff = from !== null && to !== null ? Math.round(to - from) : null
  return (
    <div className="flex flex-col gap-1 rounded-lg border p-4">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="flex items-baseline gap-2">
        <span className="text-sm text-muted-foreground tabular-nums">{from === null ? "—" : `${Math.round(from)}${unit}`}</span>
        <ArrowRight size={14} className="text-muted-foreground" aria-hidden="true" />
        <strong className="font-heading text-2xl font-bold tabular-nums">{to === null ? "—" : `${Math.round(to)}${unit}`}</strong>
      </div>
      {diff !== null && from !== to ? (
        <span className={diff >= 0 ? "inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400" : "inline-flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400"}>
          {diff >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />} {diff >= 0 ? "+" : ""}
          {diff}
          {unit} since the first one
        </span>
      ) : (
        <span className="text-xs text-muted-foreground">{from === null ? "No data yet" : "Only one so far"}</span>
      )}
    </div>
  )
}

export default function ReportPage() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!profile) return
    Promise.all([
      fetchResumes(profile.user_id, 50),
      // Cancelled test sessions also count towards the limit, so ask for plenty.
      fetchSessions(profile.user_id, 500),
      fetchLearningProgress(profile.user_id),
      fetchResources(),
      api.get<TrendPoint[]>("/api/interview/trends?limit=12").catch(() => [] as TrendPoint[]),
    ])
      .then(([resumes, sessions, learning, resources, trends]) => setData({ resumes, sessions, learning, resources, trends }))
      .catch((err) => setError(errorMessage(err)))
  }, [profile])

  const intro = (
    <PageIntro
      eyebrow="Module 6 · Recommendation & Progress Tracking"
      title="Career Readiness Report"
      description="Everything NextHire knows about your progress, on one page: your readiness, skill profile, progress and next steps."
      action={
        <div className="flex gap-2 print:hidden">
          <Button variant="secondary" onClick={() => navigate("/progress")}>
            Progress trends
          </Button>
          <Button onClick={() => window.print()}>
            <Printer size={16} /> Print / save PDF
          </Button>
        </div>
      }
    />
  )

  if (!profile) return null
  if (!data)
    return (
      <div className="flex flex-col gap-4">
        {intro}
        {error ? <Alert tone="error">{error}</Alert> : <LoadingState label="Building your report…" />}
      </div>
    )

  // ---------------------------------------------------------------- the numbers
  const latestResume = data.resumes[0] ?? null
  const firstResume = data.resumes.at(-1) ?? null
  const done = completedSessions(data.sessions)
  const firstInterview = done.at(-1) ?? null
  const recent = done.slice(0, 3).map((s) => Number(s.average_score))
  const interviewScore = recent.length ? clamp(avg(recent)!) : null
  const resumeScore = latestResume ? clamp(latestResume.overall_score) : null

  const targetRole = inferTargetRole({ resumes: data.resumes, sessions: data.sessions })
  const gaps = deriveSkillGaps({ targetRole, latestResume, sessions: data.sessions })
  const finished = new Set(data.learning.filter((l) => l.status === "Completed").map((l) => l.resource_id))
  const studied = new Set(data.resources.filter((r) => finished.has(r.resource_id)).flatMap((r) => r.skill_tags))
  const openGaps = gaps.filter((g) => !studied.has(g.tag))
  const learningScore = gaps.length ? clamp(((gaps.length - openGaps.length) / gaps.length) * 100) : finished.size ? clamp(finished.size * 10) : null

  const parts = [
    { value: resumeScore, weight: WEIGHTS.resume },
    { value: interviewScore, weight: WEIGHTS.interview },
    { value: learningScore, weight: WEIGHTS.learning },
  ]
  // Missing parts count as 0, so the index only reaches "ready" with evidence from every module.
  const index = clamp(parts.reduce((sum, p) => sum + (p.value ?? 0) * p.weight, 0))
  const lvl = level(index)

  // Skill profile from the last 3 finished sessions (0-10 scores → 0-100), plus delivery and resume.
  const last = data.trends.slice(-3)
  const skill = (key: "relevance" | "clarity" | "specificity" | "technical") => {
    const v = avg(last.map((p) => Number(p[key])).filter((n) => Number.isFinite(n)))
    return v === null ? null : clamp(v * 10)
  }
  const fillerRate = avg(last.map((p) => p.filler_rate).filter((n): n is number => n !== null))
  const axes = [
    { label: "Relevance", value: skill("relevance"), to: "/interview?focus=relevance", tip: "Answer the exact question first, then add detail." },
    { label: "Clarity", value: skill("clarity"), to: "/interview?focus=clarity", tip: "Short sentences, one idea each." },
    { label: "Specificity", value: skill("specificity"), to: "/interview?focus=specificity", tip: "Use STAR and end with a number in the result." },
    { label: "Role knowledge", value: skill("technical"), to: "/interview?focus=technical", tip: "Use the terms and tools of the role." },
    // 0 fillers per 100 words = 100; 10 or more = 0.
    { label: "Delivery", value: fillerRate === null ? null : clamp(100 - fillerRate * 10), to: "/interview?focus=fillers", tip: "Pause instead of saying um or uh." },
    { label: "Resume", value: resumeScore, to: "/resume", tip: "Add numbers, action verbs and the skills the role needs." },
  ]
  const known = axes.filter((a) => a.value !== null) as ((typeof axes)[number] & { value: number })[]
  const strengths = [...known].sort((a, b) => b.value - a.value).slice(0, 2)
  const focus = [...known].sort((a, b) => a.value - b.value).slice(0, 2)

  // ---------------------------------------------------------------- next actions (weakest first, at most 3)
  const actions: { title: string; text: string; label: string; to: string }[] = []
  if (!latestResume) actions.push({ title: "Analyse your resume", text: "It is 35% of your readiness index.", label: "Analyse resume", to: "/resume" })
  if (!done.length) actions.push({ title: "Do your first mock interview", text: "It is 40% of your readiness index.", label: "Start interview", to: "/interview" })
  if (resumeScore !== null && resumeScore < 70)
    actions.push({ title: `Raise your resume from ${resumeScore} to 70+`, text: openGaps.length || !gaps.length ? "Add numbers to your results and the skills the role needs." : "List the skills you have studied: they are not on your resume yet.", label: "Improve resume", to: "/resume" })
  const weakSkill = focus.find((a) => a.label !== "Resume") ?? [...known].filter((a) => a.label !== "Resume").sort((a, b) => a.value - b.value)[0]
  if (weakSkill && weakSkill.value < 75)
    actions.push({ title: `Practise ${weakSkill.label.toLowerCase()} (${weakSkill.value}/100)`, text: weakSkill.tip, label: "Practise this", to: weakSkill.to })
  if (openGaps[0]) actions.push({ title: `Learn ${openGaps[0].label}`, text: `A ${openGaps[0].priority.toLowerCase()} priority skill for ${targetRole ?? "your role"}.`, label: "Find resources", to: "/learning" })
  if (actions.length < 3 && done.length && latestResume) actions.push({ title: "Take the readiness check", text: "See how you would do in a real interview today.", label: "Check readiness", to: "/assessment" })

  // ---------------------------------------------------------------- milestones
  const best = done.length ? Math.max(...done.map((s) => Number(s.average_score))) : 0
  const milestones = [
    { label: "First resume analysed", got: data.resumes.length > 0 },
    { label: "A resume scored 70+", got: data.resumes.some((r) => r.overall_score >= 70) },
    { label: "First mock interview", got: done.length > 0 },
    { label: "5 mock interviews", got: done.length >= 5 },
    { label: "Interview score 80+", got: best >= 80 },
    { label: "5 resources finished", got: finished.size >= 5 },
    { label: "All priority gaps studied", got: gaps.length > 0 && openGaps.length === 0 },
  ]

  const today = new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })

  return (
    <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
      {/* Print: only the report itself. */}
      <style>{`@media print { [data-slot=sidebar], [data-slot=sidebar-gap], header { display: none !important; } body { background: white; } }`}</style>
      {intro}

      <Card>
        <div className="flex flex-col gap-6 xl:flex-row xl:items-center">
          <div className="flex items-center gap-5">
            <ScoreRing value={index} label="Index" color="violet" />
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">
                {profile.full_name} · {targetRole ?? "No target role yet"} · {today}
              </span>
              <strong className="font-heading text-2xl font-bold">Readiness index {index}/100</strong>
              <div>
                <Badge tone={lvl.tone}>{lvl.label}</Badge>
              </div>
              <p className="max-w-md text-sm leading-relaxed text-muted-foreground">{lvl.text}</p>
            </div>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-4 border-t pt-5 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-6">
            <Bar icon={FileText} label="Resume" value={resumeScore} weight={WEIGHTS.resume} note={latestResume ? `Latest analysis, ${latestResume.target_role}` : "No resume analysed yet"} />
            <Bar icon={Mic} label="Mock interviews" value={interviewScore} weight={WEIGHTS.interview} note={recent.length ? `Average of your last ${recent.length} of ${done.length} sessions` : "No finished interview yet"} />
            <Bar
              icon={BookOpen}
              label="Learning"
              value={learningScore}
              weight={WEIGHTS.learning}
              note={gaps.length ? `${gaps.length - openGaps.length} of ${gaps.length} priority skills studied` : `${finished.size} resources finished`}
            />
          </div>
        </div>
      </Card>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-6">
        <Card title="Skill profile">
          {known.length ? (
            <>
              <Radar axes={axes.map(({ label, value }) => ({ label, value }))} />
              <p className="mt-2 text-xs text-muted-foreground">Interview skills from your last {last.length || "few"} sessions. Delivery: fewer filler words is higher. Resume: latest analysis.</p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Finish a mock interview and analyse a resume to see your skill profile.</p>
          )}
        </Card>
        <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
          <Card title="Strengths and focus areas">
            {known.length ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">Strengths</span>
                  {strengths.map((a) => (
                    <div key={a.label} className="flex flex-col">
                      <strong className="text-sm">
                        {a.label} · {a.value}
                      </strong>
                    </div>
                  ))}
                </div>
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">Focus on</span>
                  {focus.map((a) => (
                    <div key={a.label} className="flex flex-col">
                      <strong className="text-sm">
                        {a.label} · {a.value}
                      </strong>
                      <span className="text-xs text-muted-foreground">{a.tip}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Not enough data yet.</p>
            )}
          </Card>
          <Card title="Before and now">
            <div className="grid gap-3 sm:grid-cols-3">
              <Change label="Mock interview" from={firstInterview ? Number(firstInterview.average_score) : null} to={done[0] ? Number(done[0].average_score) : null} />
              <Change label="Resume" from={firstResume && data.resumes.length > 1 ? firstResume.overall_score : latestResume ? latestResume.overall_score : null} to={latestResume?.overall_score ?? null} />
              <div className="flex flex-col gap-1 rounded-lg border p-4">
                <span className="text-xs font-medium text-muted-foreground">Practice so far</span>
                <strong className="font-heading text-2xl font-bold tabular-nums">{done.length}</strong>
                <span className="text-xs text-muted-foreground">
                  interviews · {finished.size} resources finished · {data.resumes.length} resume{data.resumes.length === 1 ? "" : "s"}
                </span>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <Card title="Your next 3 steps">
        {actions.length ? (
          <ol className="grid gap-3 lg:grid-cols-3">
            {actions.slice(0, 3).map((a, i) => (
              <li key={a.title} className="flex flex-col gap-2 rounded-lg border p-4">
                <span className="grid size-7 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{i + 1}</span>
                <strong className="text-sm">{a.title}</strong>
                <span className="flex-1 text-sm text-muted-foreground">{a.text}</span>
                <Button size="sm" variant="secondary" className="self-start print:hidden" onClick={() => navigate(a.to)}>
                  {a.label} <ArrowRight size={14} />
                </Button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">You are on track. Keep practising to hold your level.</p>
        )}
      </Card>

      <Card title={`Milestones · ${milestones.filter((m) => m.got).length} of ${milestones.length}`}>
        <ul className="flex flex-wrap gap-2">
          {milestones.map((m) => (
            <li
              key={m.label}
              className={
                m.got
                  ? "inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                  : "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm text-muted-foreground"
              }
            >
              {m.got ? <Award size={14} aria-hidden="true" /> : <Lock size={13} aria-hidden="true" />} {m.label}
              <span className="sr-only">{m.got ? "achieved" : "not yet"}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Target size={13} aria-hidden="true" /> How the index is made: resume 35%, mock interviews 40%, learning 25%. A part with no data counts as 0.
        </p>
      </Card>
    </div>
  )
}
