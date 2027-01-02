import { useCallback, useEffect, useState, type ReactNode } from "react"
import { Activity, RefreshCw } from "lucide-react"
import { Alert, Button, Card, EmptyState, PageIntro } from "@/components/ui"
import { PageSkeleton } from "@/components/PageSkeleton"
import { Link } from "@/lib/router"
import { errorMessage, timeAgo } from "@/lib/format"
import { SKILLS } from "@/lib/skills"
import { cn } from "@/lib/utils"
import { ActivityChart } from "../components/ActivityChart"
import { getAdminDashboard, type AdminDashboard, type RecentActivity } from "../services/adminDashboardService"

/** Small line next to a number: how it moved over the last eight weeks. */
function Sparkline({ values }: { values: (number | null)[] }) {
  const known = values.flatMap((value, i) => (value === null ? [] : [{ value, i }]))
  if (known.length < 2) return null
  const max = Math.max(1, ...known.map((point) => point.value))
  const spots = known.map(({ value, i }) => [4 + (i * 76) / (values.length - 1), 32 - (value / max) * 26])
  const [x, y] = spots[spots.length - 1]
  return (
    <svg viewBox="0 0 84 38" className="h-[38px] w-[84px] shrink-0 text-bar" aria-hidden="true">
      <polyline points={spots.map((spot) => spot.join(",")).join(" ")} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x} cy={y} r={3.5} fill="currentColor" />
    </svg>
  )
}

function Figure({ label, value, change, values, same = "None this week" }: { label: string; value: string; change: number | null; values: (number | null)[]; same?: string }) {
  return (
    <Card className="p-4 sm:p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="mt-0.5 font-heading text-3xl leading-tight font-bold tabular-nums">{value}</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {change ? (
              <>
                <span className={cn("font-semibold", change > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400")}>
                  {change > 0 ? "+" : "−"}
                  {Math.abs(change)}
                </span>{" "}
                this week
              </>
            ) : (
              same
            )}
          </p>
        </div>
        <Sparkline values={values} />
      </div>
    </Card>
  )
}

function Panel({ title, text, className, children }: { title: string; text: string; className?: string; children: ReactNode }) {
  return (
    <Card className={cn("p-5 sm:p-5", className)}>
      <h2 className="font-heading text-base leading-tight font-semibold">{title}</h2>
      <p className="mt-1 mb-4 text-sm text-muted-foreground">{text}</p>
      {children}
    </Card>
  )
}

function Bar({ share }: { share: number }) {
  return (
    <span aria-hidden="true" className="block h-5 overflow-hidden rounded bg-muted">
      <span className="block h-full rounded-r bg-bar transition-[width] duration-500" style={{ width: `${share * 100}%` }} />
    </span>
  )
}

const DOT: Record<RecentActivity["kind"], string> = {
  interview: "bg-bar",
  resume: "bg-[#b8860b] dark:bg-[#7ea6e6]",
  course: "bg-emerald-600 dark:bg-emerald-400",
  joined: "border-2 border-muted-foreground bg-card",
}

function activityText({ kind, score, title }: RecentActivity) {
  const result = score === null ? "" : `, ${score} / 100`
  if (kind === "interview") return `finished an interview${result}`
  if (kind === "resume") return `analysed a resume${result}`
  if (kind === "course") return `completed ${title}`
  return "created an account"
}

function Recent({ items }: { items: RecentActivity[] }) {
  if (!items.length) return <EmptyState icon={Activity} title="No activity yet" text="Interviews, resumes and new accounts will show here." />
  return (
    <ol>
      {items.map((item, i) => (
        <li key={`${item.kind}-${item.userId}-${item.at}-${i}`} className="relative pb-4 pl-6 last:pb-0">
          {i < items.length - 1 && <span aria-hidden="true" className="absolute top-3 -bottom-1.5 left-[5px] w-px bg-border" />}
          <span aria-hidden="true" className={cn("absolute top-1.5 left-0 size-[11px] rounded-full", DOT[item.kind])} />
          <p className="text-sm leading-snug [overflow-wrap:anywhere]">
            <Link to={`/admin/users/${item.userId}`} className="font-semibold underline-offset-4 hover:underline">
              {item.name}
            </Link>{" "}
            {activityText(item)}
          </p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">{timeAgo(item.at)}</p>
        </li>
      ))}
    </ol>
  )
}

const JOURNEY: { key: keyof AdminDashboard["journey"]; label: string }[] = [
  { key: "signedUp", label: "Signed up" },
  { key: "resume", label: "Resume" },
  { key: "interview", label: "Interview" },
  { key: "readiness", label: "Readiness" },
  { key: "learning", label: "Learning" },
]

function Journey({ journey }: { journey: AdminDashboard["journey"] }) {
  const most = Math.max(1, ...Object.values(journey))
  return (
    <ul className="space-y-3">
      {JOURNEY.map(({ key, label }) => (
        <li key={key} className="grid grid-cols-[5.25rem_1fr_2rem] items-center gap-3 text-sm">
          <span>{label}</span>
          <Bar share={journey[key] / most} />
          <span className="text-right font-semibold tabular-nums">{journey[key]}</span>
        </li>
      ))}
    </ul>
  )
}

function ScoreRanges({ ranges }: { ranges: AdminDashboard["scoreRanges"] }) {
  const most = Math.max(1, ...ranges.map((range) => range.count))
  return (
    <ul className="flex h-48 items-stretch">
      {ranges.map(({ label, count }) => (
        <li key={label} className="flex flex-1 flex-col text-center text-[13px] text-muted-foreground">
          <div className="flex min-h-0 flex-1 flex-col justify-end border-b px-1.5">
            <span className="mb-1 text-sm font-semibold text-foreground tabular-nums">{count}</span>
            <span aria-hidden="true" className="w-full rounded-t bg-bar" style={{ height: `${(count / most) * 80}%` }} />
          </div>
          <span className="pt-2">{label}</span>
        </li>
      ))}
    </ul>
  )
}

/** Resumes store the skill's label or its tag; learning resources store the tag. */
function coursesFor(skill: string, coursesByTag: Record<string, number>) {
  const name = skill.toLowerCase()
  const tag = SKILLS.find((item) => item.label.toLowerCase() === name || item.tag === name)?.tag ?? name
  return coursesByTag[tag] ?? 0
}

function MissingSkills({ data }: { data: AdminDashboard }) {
  if (!data.missingSkills.length) return <p className="text-sm text-muted-foreground">No missing skills found yet.</p>
  const most = data.missingSkills[0].resumes
  const withoutCourse = data.missingSkills.find(({ skill }) => coursesFor(skill, data.coursesByTag) === 0)
  return (
    <>
      <ul className="space-y-2.5">
        {data.missingSkills.slice(0, 4).map(({ skill, resumes }) => {
          const courses = coursesFor(skill, data.coursesByTag)
          return (
            <li key={skill} className="text-sm">
              <div className="mb-1 flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate">{skill}</span>
                <span className="shrink-0 text-[13px] text-muted-foreground">
                  <span className="font-semibold text-foreground tabular-nums">{resumes}</span> ·{" "}
                  {courses ? `${courses} course${courses === 1 ? "" : "s"}` : "no course"}
                </span>
              </div>
              <span aria-hidden="true" className="block h-2 overflow-hidden rounded-full bg-muted">
                <span className="block h-full rounded-full bg-bar" style={{ width: `${(resumes / most) * 100}%` }} />
              </span>
            </li>
          )
        })}
      </ul>
      {withoutCourse && (
        <p className="mt-3 text-sm text-muted-foreground">
          <span className="font-semibold text-foreground">{withoutCourse.skill}</span> has no course yet.{" "}
          <Link to="/admin/resources?new=1" className="font-semibold text-foreground underline underline-offset-4">
            Add a resource
          </Link>
        </p>
      )}
    </>
  )
}

const thisWeek = (values: number[]) => values[values.length - 1] ?? 0

export default function AdminDashboardPage() {
  const [data, setData] = useState<AdminDashboard | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      setData(await getAdminDashboard())
    } catch (err) {
      setError(errorMessage(err, "Could not load the dashboard."))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const scoreChange = data && data.score.average !== null && data.score.previous !== null ? data.score.average - data.score.previous : null

  return (
    <div className="@container/page">
      <PageIntro title="Dashboard" description="See how NextHire is being used and what users need." />

      {error ? (
        <>
          <Alert tone="error">{error}</Alert>
          <Button variant="secondary" onClick={() => void load()}>
            <RefreshCw /> Try again
          </Button>
        </>
      ) : !data ? (
        <PageSkeleton kind="history" label="Loading the dashboard…" intro={false} />
      ) : (
        <div className="grid gap-3.5">
          <div className="grid gap-3.5 @md/page:grid-cols-2 @5xl/page:grid-cols-4">
            <Figure label="Total users" value={String(data.users.total)} change={thisWeek(data.users.weekly)} values={data.users.running} />
            <Figure label="Interviews finished" value={String(data.interviews.total)} change={thisWeek(data.interviews.weekly)} values={data.interviews.weekly} />
            <Figure label="Average interview score" value={data.score.average === null ? "—" : String(data.score.average)} change={scoreChange} values={data.score.running} same="No change" />
            <Figure label="Resumes analysed" value={String(data.resumes.total)} change={thisWeek(data.resumes.weekly)} values={data.resumes.weekly} />
          </div>

          <div className="grid items-stretch gap-3.5 @4xl/page:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Panel title="Activity each week" text="Last 8 weeks">
              <ActivityChart weeks={data.weeks} interviews={data.interviews.weekly} resumes={data.resumes.weekly} />
            </Panel>
            <Panel title="Recent activity" text="Open a user to see more.">
              <Recent items={data.recent} />
            </Panel>
          </div>

          <div className="grid items-stretch gap-3.5 @2xl/page:grid-cols-2 @4xl/page:grid-cols-3">
            <Panel title="User journey" text="How many users have used each part">
              <Journey journey={data.journey} />
            </Panel>
            <Panel title="Interview scores" text="Number of interviews in each score range">
              <ScoreRanges ranges={data.scoreRanges} />
            </Panel>
            <Panel title="Most missing skills" text="Number of resumes without the skill" className="@2xl/page:col-span-2 @4xl/page:col-span-1">
              <MissingSkills data={data} />
            </Panel>
          </div>
        </div>
      )}
    </div>
  )
}
