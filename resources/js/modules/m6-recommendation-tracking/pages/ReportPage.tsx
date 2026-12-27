import { useEffect, useState } from "react"
import { ArrowRight, Award, BookOpen, FileText, Layers, Lock, Mic, Printer, Target, TrendingDown, TrendingUp, UserCheck, type LucideIcon } from "lucide-react"
import { Link, useNavigate } from "@/lib/router"
import { api } from "@/lib/api"
import { Alert, Badge, Button, Card, PageIntro, ScoreRing } from "@/components/ui"
import { PageSkeleton } from "@/components/PageSkeleton"
import { errorMessage } from "@/lib/format"
import { completedSessions, deriveSkillGaps, fetchLearningProgress, fetchResources, fetchResumes, fetchSessions, openSkillGaps } from "@/lib/insights"
import { TARGET_ROLES } from "@/lib/skills"
import type { InterviewSessionSummary, LearningProgressRow, LearningResource, ReadinessLevel, ResumeRow } from "@/lib/types"
import { useAuth } from "@/modules/m1-user-management/context/AuthContext"
import { COMPONENT_LABELS, COMPONENT_WEIGHTS, LEVEL_META, computeReadiness, type ComponentScores } from "@/modules/m4-interview-readiness/services/assessmentEngine"
import { currentTarget, syncReadinessCheck } from "@/modules/m4-interview-readiness/services/readinessCheck"
import type { TrendPoint } from "@/modules/m3-mock-interview/components/SkillTrend"
import { SkillRadar, skillAxes, strengthsAndFocus } from "../components/SkillProfile"

/**
 * Career Readiness Report (Module 6): one printable page that brings every module together.
 * Read-only: it uses the same APIs as the dashboard and the interview history, and stores nothing.
 *
 * The readiness score is Module 4's (computeReadiness), so this page and Readiness never disagree.
 * Before the first readiness check it is an estimate from the evidence alone, and says so.
 */

interface Data {
  resumes: ResumeRow[]
  sessions: InterviewSessionSummary[]
  learning: LearningProgressRow[]
  resources: LearningResource[]
  trends: TrendPoint[]
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)))

const LEVEL_TEXT: Record<ReadinessLevel, string> = {
  highly_ready: "You are ready for real interviews. Keep practising to stay sharp.",
  ready: "You can start applying. A few focused improvements will make you stronger.",
  developing: "Good foundations. Work on the focus areas below, one at a time.",
  not_ready: "Start with your resume and a first mock interview to build your profile.",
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
      syncReadinessCheck(profile.user_id),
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
        {error ? <Alert tone="error">{error}</Alert> : <PageSkeleton kind="report" label="Building your report…" intro={false} />}
      </div>
    )

  // ---------------------------------------------------------------- the numbers
  const latestResume = data.resumes[0] ?? null
  const firstResume = data.resumes.at(-1) ?? null
  const done = completedSessions(data.sessions)
  const firstInterview = done.at(-1) ?? null
  const resumeScore = latestResume ? clamp(latestResume.overall_score) : null

  // The same role, gaps, formula and answers as the other modules, so every page shows the same numbers.
  const { role: targetRole, check } = currentTarget(profile.user_id, data)
  const role = targetRole ?? TARGET_ROLES[0]
  const gaps = deriveSkillGaps({ targetRole, latestResume, sessions: data.sessions, learning: data.learning, resources: data.resources })
  const openGaps = openSkillGaps(gaps)
  const finished = new Set(data.learning.filter((l) => l.status === "Completed").map((l) => l.resource_id))
  const readiness = computeReadiness({ role, ratings: check?.ratings ?? null, resumes: data.resumes, sessions: data.sessions, learning: data.learning, resources: data.resources })
  const index = readiness.overall_score
  const lvl = LEVEL_META[readiness.readiness_level]
  const scores = readiness.component_scores
  const weight = (key: keyof ComponentScores) => `${Math.round(COMPONENT_WEIGHTS[key] * 100)}%`

  // Skill profile from the last 3 finished sessions, plus the latest resume.
  const last = data.trends.slice(-3)
  const axes = skillAxes(data.trends, resumeScore)
  const { known, focus, strengths } = strengthsAndFocus(axes)

  // ---------------------------------------------------------------- next actions (weakest first, at most 3)
  const actions: { title: string; text: string; label: string; to: string }[] = []
  if (!latestResume) actions.push({ title: "Analyse your resume", text: `It is ${weight("resume")} of your readiness score.`, label: "Analyse resume", to: "/resume" })
  if (!done.length) actions.push({ title: "Do your first mock interview", text: `It is ${weight("interview")} of your readiness score.`, label: "Start interview", to: "/interview" })
  if (resumeScore !== null && resumeScore < 70)
    actions.push({ title: `Raise your resume from ${resumeScore} to 70+`, text: openGaps.length || !gaps.length ? "Add numbers to your results and the skills the role needs." : "List the skills you have studied: they are not on your resume yet.", label: "Improve resume", to: "/resume" })
  const weakSkill = focus.find((a) => a.label !== "Resume") ?? [...known].filter((a) => a.label !== "Resume").sort((a, b) => a.value - b.value)[0]
  if (weakSkill && weakSkill.value < 75)
    actions.push({ title: `Practise ${weakSkill.label.toLowerCase()} (${weakSkill.value}/100)`, text: weakSkill.tip, label: "Practise this", to: weakSkill.to })
  if (openGaps[0]) actions.push({ title: `Learn ${openGaps[0].label}`, text: `A ${openGaps[0].priority.toLowerCase()} priority skill for ${targetRole ?? "your role"}.`, label: "Find resources", to: "/learning" })
  if (!check && actions.length < 3 && done.length && latestResume) actions.push({ title: "Take the readiness check", text: "See how you would do in a real interview today.", label: "Check readiness", to: "/assessment" })

  // ---------------------------------------------------------------- milestones
  const best = done.length ? Math.max(...done.map((s) => Number(s.average_score))) : 0
  const milestones = [
    { label: "First resume analysed", got: data.resumes.length > 0 },
    { label: "A resume scored 70+", got: data.resumes.some((r) => r.overall_score >= 70) },
    { label: "First mock interview", got: done.length > 0 },
    { label: "5 mock interviews", got: done.length >= 5 },
    { label: "Interview score 80+", got: best >= 80 },
    { label: "5 resources finished", got: finished.size >= 5 },
    { label: "All skill gaps closed", got: latestResume !== null && openGaps.length === 0 },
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
            <ScoreRing value={index} label={check ? "Readiness" : "Estimate"} color="violet" />
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">
                {profile.full_name} · {role} · {today}
              </span>
              <strong className="font-heading text-2xl font-bold">{check ? "Readiness score" : "Estimated readiness"} {index}/100</strong>
              <div>
                <Badge tone={lvl.tone}>{lvl.label}</Badge>
              </div>
              <p className="max-w-md text-sm leading-relaxed text-muted-foreground">{LEVEL_TEXT[readiness.readiness_level]}</p>
              {!check && (
                <p className="max-w-md text-xs leading-relaxed text-muted-foreground">
                  Estimate without your self-assessment.{" "}
                  <Link to="/assessment" className="font-medium text-foreground underline underline-offset-4 print:hidden">
                    Take the readiness check
                  </Link>
                </p>
              )}
            </div>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-4 border-t pt-5 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-6">
            <Bar
              icon={Mic}
              label={COMPONENT_LABELS.interview}
              value={readiness.evidence.interviews ? scores.interview : null}
              weight={COMPONENT_WEIGHTS.interview}
              note={readiness.evidence.interviews ? `Average of your last ${readiness.evidence.interviews} mock interview${readiness.evidence.interviews === 1 ? "" : "s"}${readiness.evidence.roleInterviews ? ` for ${role}` : ""}` : "No finished interview yet"}
            />
            <Bar
              icon={Layers}
              label={COMPONENT_LABELS.skills}
              value={scores.skills}
              weight={COMPONENT_WEIGHTS.skills}
              note={check ? `Your ratings, resume and finished courses, against ${role} skills` : `Skills on your resume or studied, against ${role} skills`}
            />
            <Bar
              icon={FileText}
              label={COMPONENT_LABELS.resume}
              value={readiness.evidence.resume ? scores.resume : null}
              weight={COMPONENT_WEIGHTS.resume}
              note={readiness.evidence.resume ? `Latest analysis, ${readiness.evidence.resume.target_role}` : "No resume analysed yet"}
            />
            <Bar icon={UserCheck} label={COMPONENT_LABELS.self} value={check ? scores.self : null} weight={COMPONENT_WEIGHTS.self} note={check ? "From your readiness check" : "Not counted until you take the readiness check"} />
            <Bar icon={BookOpen} label={COMPONENT_LABELS.learning} value={scores.learning} weight={COMPONENT_WEIGHTS.learning} note={`${finished.size} resources finished`} />
          </div>
        </div>
      </Card>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-6">
        <Card title="Skill profile">
          {known.length ? (
            <>
              <SkillRadar axes={axes.map(({ label, value }) => ({ label, value }))} />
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

      <Card title="Your next steps">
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
          <Target size={13} aria-hidden="true" /> {`How the score is made: interviews ${weight("interview")}, skills ${weight("skills")}, resume ${weight("resume")}, self-assessment ${weight("self")}, learning ${weight("learning")}. The Readiness page uses the same score.`}
        </p>
      </Card>
    </div>
  )
}
