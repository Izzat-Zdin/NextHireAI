import { useEffect, useState } from "react"
import { Link, useNavigate } from "@/lib/router"
import { ArrowRight, Award, BarChart3, BookOpen, CheckCircle2, Circle, CircleDot, FileText, Layers, Mic, Play, Sparkles, Tag, Target, TrendingUp, type LucideIcon } from "lucide-react"
import { HOME_NAV, MODULE_NAV, MODULES, PROGRESS_NAV } from "@/components/navigation"
import { UserRound } from "lucide-react"

// Keyed by both the nav link and its match prefix, so /interview (nav link /interview/history) gets its own icon.
const MODULE_ICONS: Record<string, LucideIcon> = Object.fromEntries(
  [HOME_NAV, ...MODULE_NAV, PROGRESS_NAV].flatMap((item) => [[item.to, item.icon], ...(item.match ? [[item.match, item.icon]] : [])]),
)
import { Button as UiButton } from "@/components/shadcn/button"
import { Card as UiCard } from "@/components/shadcn/card"
import { Alert, Badge, Button, Card, EmptyState, ScoreRing, StatCard, TrendChart } from "@/components/ui"
import { PageSkeleton } from "@/components/PageSkeleton"
import { Skeleton } from "@/components/shadcn/skeleton"
import { errorMessage, formatDate, timeAgo } from "@/lib/format"
import { roleSkills, skillLabel } from "@/lib/skills"
import {
  completedSessions,
  deriveSkillGaps,
  fetchLearningProgress,
  fetchResources,
  fetchResumes,
  fetchSessions,
  openSkillGaps,
  rankResources,
  scoredInterviews,
  type RankedResource,
  type SkillGap,
} from "@/lib/insights"
import type { InterviewSessionSummary, LearningProgressRow, LearningResource, ResumeRow } from "@/lib/types"
import { useAuth } from "@/modules/m1-user-management/context/AuthContext"
import { typeLabel } from "@/modules/m5-learning-recommendation/resourceMeta"
import { api } from "@/lib/api"
import type { TrendPoint } from "@/modules/m3-mock-interview/components/SkillTrend"
import { LEVEL_META, computeReadiness } from "@/modules/m4-interview-readiness/services/assessmentEngine"
import { currentTarget, syncReadinessCheck } from "@/modules/m4-interview-readiness/services/readinessCheck"
import { SkillRadar, skillAxes, strengthsAndFocus } from "@/modules/m6-recommendation-tracking/components/SkillProfile"

interface Data {
  resumes: ResumeRow[]
  sessions: InterviewSessionSummary[]
  learning: LearningProgressRow[]
  resources: LearningResource[]
}

const DAY = 24 * 60 * 60 * 1000

function greeting() {
  const hour = new Date().getHours()
  if (hour < 12) return "Good morning"
  if (hour < 18) return "Good afternoon"
  return "Good evening"
}

const signed = (value: number) => (value > 0 ? `+${value}` : `${value}`)

export default function DashboardPage() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Per-skill interview scores load on their own (slower endpoint), so the rest of the page does not wait.
  const [trends, setTrends] = useState<TrendPoint[] | null>(null)

  useEffect(() => {
    if (!profile) return
    Promise.all([fetchResumes(profile.user_id, 10), fetchSessions(profile.user_id, 500), fetchLearningProgress(profile.user_id), fetchResources(), syncReadinessCheck(profile.user_id)])
      .then(([resumes, sessions, learning, resources]) => setData({ resumes, sessions, learning, resources }))
      .catch((err) => setError(errorMessage(err)))
    api
      .get<TrendPoint[]>("/api/interview/trends?limit=12")
      .then(setTrends)
      .catch(() => setTrends([]))
  }, [profile])

  if (!profile) return null
  if (!data) return error ? <Alert tone="error">{error}</Alert> : <PageSkeleton kind="dashboard" label="Preparing your dashboard…" />

  const firstName = (profile.full_name || "there").split(" ")[0]
  const latestResume = data.resumes[0] ?? null
  const previousResume = data.resumes[1] ?? null
  const done = completedSessions(data.sessions)
  const latestSession = done[0]
  // Role, interview score and skill gaps come from the shared rules in lib/insights.ts, so every module shows the same.
  const { role: targetRole, check: readinessCheck } = currentTarget(profile.user_id, data)
  const interviews = scoredInterviews(data.sessions, targetRole)
  const recentScores = interviews.list
  const interviewAvg = interviews.score ?? 0
  // The same score as Readiness and the report. Without a readiness check it is an estimate from the resume, interviews and learning.
  const readiness =
    targetRole && (readinessCheck || latestResume || done.length) ? computeReadiness({ role: targetRole, ratings: readinessCheck?.ratings ?? null, ...data }) : null
  const bestScore = done.length ? Math.round(Math.max(...done.map((s) => Number(s.average_score)))) : 0
  const gaps: SkillGap[] = deriveSkillGaps({ targetRole, latestResume, sessions: data.sessions, learning: data.learning, resources: data.resources })
  const openGaps = openSkillGaps(gaps)
  // Skills the target job needs, and how many of them the latest resume shows.
  const jobSkills = roleSkills(targetRole)
  const matchedSkills = jobSkills.filter((tag) => latestResume?.detected_skills?.includes(tag))
  const ranked: RankedResource[] = rankResources(data.resources, openGaps, targetRole, data.learning)
  const learningDone = new Set(data.learning.filter((item) => item.status === "Completed").map((item) => item.resource_id))
  const gapNote = (gap: SkillGap) =>
    gap.tag === "star-method"
      ? `Recent interviews average ${gap.score}/100`
      : gap.tag === "interview-skills"
        ? "No mock interview yet"
        : gap.studied
          ? "Not on your resume yet"
          : latestResume
            ? "Not found on your resume"
            : "Analyse a resume to check"
  // Only recommend something that closes a gap or fits the role, and is not finished yet.
  const topPick = ranked.find((item) => item.score > 0 && !learningDone.has(item.resource.resource_id))
  const chronological = [...done].reverse().slice(-5)
  const lastScore = chronological.at(-1) ? Number(chronological.at(-1)!.average_score) : 0
  // Change in points from the very first interview (not just the first bar shown) to the latest.
  const firstEver = done.at(-1)
  const improvement = done.length > 1 && firstEver ? Math.round(lastScore - Number(firstEver.average_score)) : null
  const learningCompleted = data.learning.filter((item) => item.status === "Completed").length
  const learningInProgress = data.learning.filter((item) => item.status === "In Progress").length
  const resourceTitle = new Map(data.resources.map((resource) => [resource.resource_id, resource.title]))

  // The path to interview-ready: one goal per module. "open" = the readiness check was not taken yet.
  type GoalState = "done" | "todo" | "open"
  const goals: Record<string, { goal: string; now: string; state: GoalState }> = {
    "/profile": { goal: "Set up your profile", now: profile.full_name ? "Done" : "Add your name", state: profile.full_name ? "done" : "todo" },
    "/resume": {
      goal: "Resume score 70+",
      now: latestResume ? `Now ${Math.round(latestResume.overall_score)}/100` : "No resume yet",
      state: latestResume && latestResume.overall_score >= 70 ? "done" : "todo",
    },
    "/interview": {
      goal: "Interview score 75+",
      now: recentScores.length ? `Now ${interviewAvg}/100 over ${done.length} session${done.length > 1 ? "s" : ""}` : "No interview yet",
      state: recentScores.length && interviewAvg >= 75 ? "done" : "todo",
    },
    "/assessment": {
      goal: "Take the readiness check",
      now: readinessCheck ? `Taken ${timeAgo(readinessCheck.assessed_at)}` : done.length && latestResume ? "Ready to take" : "Needs a resume and an interview first",
      state: readinessCheck ? "done" : "open",
    },
    "/learning": {
      goal: "Close your skill gaps",
      now: gaps.length ? (openGaps.length ? `${openGaps.length} of ${gaps.length} left` : "All studied") : "No gaps left",
      state: openGaps.length ? "todo" : "done",
    },
  }
  const goalsDone = Object.values(goals).filter((g) => g.state === "done").length
  const goalsTotal = Object.values(goals).length

  const axes = skillAxes(trends ?? [], latestResume ? latestResume.overall_score : null)
  const skill = strengthsAndFocus(trends ? axes : [])

  const activity: { title: string; text: string; date: string; icon: LucideIcon }[] = [
    ...done.slice(0, 4).map((s) => ({ title: "Mock interview completed", text: `Scored ${Math.round(Number(s.average_score))} · ${s.role}`, date: s.completed_at ?? s.created_at, icon: Mic })),
    ...data.resumes.slice(0, 3).map((r) => ({ title: "Resume analysed", text: `${Math.round(r.overall_score)}/100 for ${r.target_role}`, date: r.analyzed_at ?? r.uploaded_at, icon: FileText })),
    ...data.learning
      .filter((l) => l.status === "Completed" && l.completed_at)
      .map((l) => ({ title: "Learning completed", text: resourceTitle.get(l.resource_id) ?? "Learning resource", date: l.completed_at!, icon: Award })),
  ]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 5)

  const lastInterviewAt = latestSession ? new Date(latestSession.completed_at ?? latestSession.created_at).getTime() : 0
  // The weakest interview skill below 75, once the skill scores have loaded.
  const weakSkill = [...skill.known].sort((a, b) => a.value - b.value).find((a) => a.label !== "Resume" && a.value < 75)
  const standing =
    readiness && readiness.overall_score >= 65 ? `You are ready for ${targetRole} roles.` : "Your resume and interviews are in good shape."
  // One next step, from the weakest area first.
  const resumeScore = latestResume ? Math.round(latestResume.overall_score) : 0
  const nextAction = !latestResume
    ? { text: "Start by analysing your resume against the role you're aiming for.", label: "Analyse resume", to: "/resume" }
    : !done.length
      ? { text: "Your resume is in. Now practise your first mock interview.", label: "Start mock interview", to: "/interview" }
      : Date.now() - lastInterviewAt > 14 * DAY
        ? { text: "It's been a while since your last mock interview. A short session keeps your answers sharp.", label: "Practise again", to: "/interview" }
        : resumeScore < 60
          ? { text: `Your latest resume scored ${resumeScore}/100. Improve it first: it is what employers see before any interview.`, label: "Improve resume", to: "/resume" }
          : interviewAvg < 60
            ? { text: `Your recent interviews average ${interviewAvg}/100. A few more practice sessions will lift it.`, label: "Practise again", to: "/interview" }
            : topPick?.priority === "High"
              ? { text: `${topPick.resource.title} covers a priority skill gap. Finish it, then add the skill to your resume.`, label: "Start learning", to: `/learning/${topPick.resource.resource_id}` }
              : readinessCheck
                ? weakSkill
                  ? { text: `${standing} ${weakSkill.label} is your lowest interview skill at ${weakSkill.value}/100, so practise it next.`, label: `Practise ${weakSkill.label.toLowerCase()}`, to: weakSkill.to }
                  : { text: `${standing} Keep your answers sharp with another mock interview.`, label: "Practise again", to: "/interview" }
                : { text: "Your resume and interviews are in good shape. Take the readiness check to see where you stand.", label: "Check readiness", to: "/assessment" }

  return (
    <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
      <UiCard className="min-w-0 gap-0 p-5 sm:p-6 lg:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 max-w-2xl flex-col gap-3">
            <Badge tone="slate">
              <Sparkles size={13} /> Your career brief
            </Badge>
            <h1 className="font-heading text-3xl leading-tight font-semibold [overflow-wrap:anywhere] sm:text-[2.875rem]">
              {greeting()}, <em className="text-primary">{firstName}</em>.
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">{nextAction.text}</p>
            <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:flex-wrap">
              <Button onClick={() => navigate(nextAction.to)}>
                <Play size={16} /> {nextAction.label}
              </Button>
              <Button variant="secondary" onClick={() => navigate("/learning")}>
                View learning plan
              </Button>
            </div>
          </div>
          <div className="flex min-w-0 items-center gap-4 rounded-lg border bg-muted/50 p-4 lg:w-[25rem] lg:shrink-0">
            <ScoreRing value={readiness?.overall_score ?? 0} label={readiness ? LEVEL_META[readiness.readiness_level].label : "No data"} />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Link to="/assessment" className="w-fit rounded-md font-heading text-base font-semibold hover:underline">
                Career readiness
              </Link>
              {readiness ? (
                <>
                  {(
                    [
                      ["Interview", readiness.component_scores.interview],
                      ["Resume", readiness.component_scores.resume],
                      ["Skills", readiness.component_scores.skills],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label} className="flex items-center gap-2 text-xs">
                      <span className="w-14 shrink-0 text-muted-foreground">{label}</span>
                      <span aria-hidden="true" className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--bar)]/15">
                        <span className="block h-full rounded-full bg-[var(--bar)]" style={{ width: `${value}%` }} />
                      </span>
                      <strong className="w-6 shrink-0 text-right font-semibold tabular-nums">{value}</strong>
                    </div>
                  ))}
                  <span className="text-xs text-muted-foreground">
                    {readinessCheck ? `Checked ${timeAgo(readinessCheck.assessed_at)}` : "Estimate. Take the readiness check for your full score."}
                  </span>
                </>
              ) : (
                <span className="text-sm text-muted-foreground">Analyse a resume or finish a mock interview to get a score.</span>
              )}
            </div>
          </div>
        </div>
      </UiCard>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4 max-sm:[&>[data-slot=card]]:flex-col max-sm:[&>[data-slot=card]]:gap-2">
        <StatCard
          icon={FileText}
          label="Latest resume score"
          value={latestResume ? `${Math.round(latestResume.overall_score)}/100` : "—"}
          meta={
            latestResume
              ? previousResume
                ? `${signed(Math.round(latestResume.overall_score - previousResume.overall_score))} vs previous`
                : latestResume.target_role
              : "Analyse your first resume"
          }
        />
        <StatCard
          icon={Mic}
          label="Mock interviews"
          value={String(done.length)}
          meta={latestSession ? `Best ${bestScore}/100 · last ${timeAgo(latestSession.completed_at ?? latestSession.created_at)}` : "No sessions yet"}
          tone="violet"
        />
        <StatCard
          icon={BookOpen}
          label="Learning completed"
          value={String(learningCompleted)}
          meta={`${learningInProgress} in progress`}
          tone="green"
        />
        <StatCard
          icon={Target}
          label="Job skills on your resume"
          value={latestResume ? `${matchedSkills.length}/${jobSkills.length}` : "—"}
          meta={
            !latestResume
              ? "Analyse a resume to check"
              : openGaps[0]
                ? `${openGaps.length} gap${openGaps.length === 1 ? "" : "s"} to close · ${openGaps[0].label} first`
                : gaps.length
                  ? "All studied. Update your resume"
                  : `Every ${targetRole ?? "target role"} skill`
          }
          tone="amber"
        />
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-6">
        <Card
          title={chronological.length > 1 ? `Interview score trend (last ${chronological.length})` : "Interview score trend"}
          action={
            <Link
              className="inline-flex items-center gap-1 rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground pointer-coarse:min-h-11"
              to="/progress"
            >
              View progress <ArrowRight size={14} />
            </Link>
          }
        >
          {chronological.length ? (
            <>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex flex-col">
                  <strong className="font-heading text-3xl font-bold leading-none tabular-nums">{Math.round(lastScore)}</strong>
                  <span className="mt-1 text-sm text-muted-foreground">Latest score</span>
                </div>
                {improvement !== null && (
                  <Badge tone={improvement >= 0 ? "green" : "red"}>
                    <TrendingUp size={13} /> {improvement >= 0 ? "+" : ""}
                    {improvement} points since your first interview
                  </Badge>
                )}
              </div>
              <TrendChart
                values={chronological.map((s) => Number(s.average_score))}
                labels={chronological.map((s) => formatDate(s.completed_at ?? s.created_at, { day: "numeric", month: "short" }))}
                details={chronological.map((s) => formatDate(s.completed_at ?? s.created_at, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }))}
                goal={{ value: 75, label: "75+ is interview-ready" }}
              />
            </>
          ) : (
            <EmptyState
              icon={Mic}
              title="No interview data yet"
              text="Complete a mock interview to start your score trend."
              action={
                <UiButton asChild className="pointer-coarse:min-h-11">
                  <Link to="/interview">Start practising</Link>
                </UiButton>
              }
            />
          )}
        </Card>
        <Card title={gaps.length ? "Priority skill gaps" : "Your job skills"}>
          {gaps.length ? (
            <div className="flex flex-col gap-4">
              {gaps.slice(0, 4).map((gap) => (
                <div key={gap.tag} className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium">{gap.label}</span>
                    <span className="text-xs text-muted-foreground">{gapNote(gap)}</span>
                  </div>
                  {gap.studied ? (
                    <Badge tone="green">Studied</Badge>
                  ) : (
                    <Badge tone={gap.priority === "High" ? "amber" : gap.priority === "Medium" ? "blue" : "slate"}>{gap.priority}</Badge>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <>
              <p className="text-sm leading-relaxed text-muted-foreground">Your latest resume shows every skill {targetRole ? `${/^[aeiou]/i.test(targetRole) ? "an" : "a"} ${targetRole}` : "your target role"} needs.</p>
              <ul className="mt-4 grid gap-x-4 gap-y-3 sm:grid-cols-2">
                {matchedSkills.map((tag) => (
                  <li key={tag} className="flex min-w-0 items-center gap-2 text-sm font-medium">
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span className="min-w-0">{skillLabel(tag)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {gaps.length > 0 && openGaps.length === 0 ? (
            <>
              <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
                You have studied {gaps.length === 1 ? "this skill" : `all ${gaps.length} missing skills`}, but your resume does not list {gaps.length === 1 ? "it" : "them"} yet. Adding them raises your resume score.
              </p>
              <Button className="mt-3 w-full" onClick={() => navigate("/resume")}>
                Update resume
              </Button>
            </>
          ) : (
            <Button variant="secondary" className="mt-5 w-full" onClick={() => navigate("/learning")}>
              Explore recommendations
            </Button>
          )}
        </Card>
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-6">
        <Card
          title="Skill profile"
          action={
            <Link className="inline-flex items-center gap-1 rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground pointer-coarse:min-h-11" to="/report">
              Full report <ArrowRight size={14} />
            </Link>
          }
        >
          {trends === null ? (
            <div className="grid min-h-64 place-items-center" role="status">
              <span className="sr-only">Loading your skills…</span>
              <Skeleton className="size-48 rounded-full" />
            </div>
          ) : skill.known.length ? (
            <>
              <SkillRadar axes={axes} />
              <p className="mt-2 text-xs text-muted-foreground">Interview skills from your last 3 sessions. Delivery: fewer filler words is higher. Resume: latest analysis.</p>
            </>
          ) : (
            <EmptyState icon={Target} title="No skill data yet" text="Finish a mock interview and analyse a resume to see your skill profile." />
          )}
        </Card>
        <Card title="Strengths and focus areas">
          {skill.known.length ? (
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">Strengths</span>
                {skill.strengths.map((a) => (
                  <div key={a.label} className="flex items-center justify-between gap-3 text-sm">
                    <strong>{a.label}</strong>
                    <span className="tabular-nums text-muted-foreground">{a.value}/100</span>
                  </div>
                ))}
              </div>
              <div className="flex flex-col gap-3">
                <span className="text-xs font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">Focus on</span>
                {skill.focus.map((a) => (
                  <div key={a.label} className="flex items-start justify-between gap-3">
                    <span className="flex min-w-0 flex-col">
                      <strong className="text-sm">
                        {a.label} · <span className="tabular-nums">{a.value}/100</span>
                      </strong>
                      <span className="text-xs text-muted-foreground">{a.tip}</span>
                    </span>
                    <Button size="sm" variant="secondary" className="shrink-0" onClick={() => navigate(a.to)}>
                      {a.label === "Resume" ? "Improve" : "Practise"}
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{trends === null ? "Loading…" : "Not enough data yet."}</p>
          )}
        </Card>
      </div>

      <Card title={`Your path to interview-ready · ${goalsDone} of ${goalsTotal} done`}>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {MODULES.map((module) => {
            const Icon = MODULE_ICONS[module.to] ?? UserRound
            const goal = goals[module.to]
            const StateIcon = goal?.state === "done" ? CheckCircle2 : goal?.state === "open" ? CircleDot : Circle
            return (
              <button
                key={module.to}
                type="button"
                className="group flex min-h-11 min-w-0 items-center gap-3 rounded-lg border bg-card p-3 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                onClick={() => navigate(module.to)}
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-md border bg-muted text-foreground">
                  <Icon size={18} aria-hidden="true" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <small className="truncate text-xs font-medium text-muted-foreground">
                    Module {module.number} · {module.name}
                  </small>
                  <strong className="truncate text-sm font-semibold">{goal?.goal ?? module.name}</strong>
                  <small className="truncate text-xs text-muted-foreground">{goal?.now}</small>
                </span>
                <StateIcon
                  size={18}
                  className={goal?.state === "done" ? "shrink-0 text-emerald-600 dark:text-emerald-400" : "shrink-0 text-muted-foreground"}
                  aria-label={goal?.state === "done" ? "Done" : goal?.state === "open" ? "Not tracked" : "Not yet"}
                />
              </button>
            )
          })}
          {/* Module 6 has no goal of its own: it shows what the other modules achieved. */}
          <button
            type="button"
            className="group flex min-h-11 min-w-0 items-center gap-3 rounded-lg border bg-card p-3 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            onClick={() => navigate(PROGRESS_NAV.to)}
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-md border bg-muted text-foreground">
              <PROGRESS_NAV.icon size={18} aria-hidden="true" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <small className="truncate text-xs font-medium text-muted-foreground">Module 6 · Progress Tracking</small>
              <strong className="truncate text-sm font-semibold">See how you improved</strong>
              <small className="truncate text-xs text-muted-foreground">
                {improvement === null ? "Your scores over time" : `${signed(improvement)} points since your first interview`}
              </small>
            </span>
            <ArrowRight size={18} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        </div>
      </Card>

      <div className="grid min-w-0 gap-4 lg:grid-cols-2 lg:gap-6">
        <Card title="Recommended for you">
          {topPick ? (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
              <div className="grid size-16 shrink-0 place-items-center rounded-lg border bg-muted text-muted-foreground">
                <BarChart3 size={28} />
              </div>
              <div className="flex min-w-0 flex-col items-start gap-2">
                <Badge tone={topPick.priority === "High" ? "violet" : "blue"}>{topPick.priority === "High" ? "Top priority" : "Recommended"}</Badge>
                <h3 className="font-heading text-base font-semibold leading-snug">{topPick.resource.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{topPick.reason}</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Layers size={14} /> {typeLabel(topPick.resource.resource_type)}
                  </span>
                  {topPick.resource.skill_name && (
                    <span className="inline-flex items-center gap-1.5">
                      <Tag size={14} /> {topPick.resource.skill_name}
                    </span>
                  )}
                </div>
                <Button size="sm" className="mt-1" onClick={() => navigate(`/learning/${topPick.resource.resource_id}`)}>
                  Start learning <ArrowRight size={14} />
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-sm leading-relaxed text-muted-foreground">
              {data.resources.length
                ? "You have finished the resources that match your gaps. Browse Learning for more, or update your resume."
                : "No learning resources available yet. An administrator can add them in the admin panel."}
            </p>
          )}
        </Card>
        <Card title="Recent activity">
          {activity.length ? (
            <ul className="flex flex-col divide-y">
              {activity.map((item, index) => (
                <li className="flex items-start gap-3 py-3 first:pt-0 last:pb-0" key={`${item.title}-${index}`}>
                  <span className="grid size-8 shrink-0 place-items-center rounded-full border bg-muted text-muted-foreground">
                    <item.icon size={15} />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                    <div className="min-w-0">
                      <strong className="block text-sm font-medium">{item.title}</strong>
                      <p className="truncate text-sm text-muted-foreground">{item.text}</p>
                    </div>
                    <small className="shrink-0 text-xs text-muted-foreground">{timeAgo(item.date)}</small>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm leading-relaxed text-muted-foreground">Your activity will appear here as you use NextHire.</p>
          )}
        </Card>
      </div>
    </div>
  )
}
