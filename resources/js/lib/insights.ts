// Shared read helpers + cross-module logic (skill gaps, recommendation ranking).
// Used by Dashboard, Readiness Assessment, Learning Recommendation and Progress Tracking.
import { api, qs } from "@/lib/api"
import { canonicalRole, roleSkills, skillLabel } from "@/lib/skills"
import type { InterviewSessionSummary, LearningProgressRow, LearningResource, ResumeRow } from "@/lib/types"

/** public.resume rows for the signed-in user, newest first (GET /api/resumes). */
export async function fetchResumes(_userId: string, limit = 50): Promise<ResumeRow[]> {
  return api.get<ResumeRow[]>(`/api/resumes${qs({ limit })}`)
}

/** Interview sessions with derived score/completion (VIEW interview_session_summaries), newest first. */
export async function fetchSessions(_userId: string, limit = 100): Promise<InterviewSessionSummary[]> {
  return api.get<InterviewSessionSummary[]>(`/api/interview/sessions${qs({ limit })}`)
}

/** All learning resources (the ERD has no active flag), A–Z. */
export async function fetchResources(): Promise<LearningResource[]> {
  return api.get<LearningResource[]>("/api/learning/resources")
}

export async function fetchLearningProgress(_userId: string): Promise<LearningProgressRow[]> {
  return api.get<LearningProgressRow[]>("/api/learning/progress")
}

/** Finished sessions that have at least one evaluated answer, newest first. */
export function completedSessions(sessions: InterviewSessionSummary[]) {
  return sessions
    .filter((session) => session.status === "Finish" && session.average_score !== null)
    .sort((a, b) => new Date(b.completed_at ?? b.created_at).getTime() - new Date(a.completed_at ?? a.created_at).getTime())
}

/** Interviews without a role are saved as "General". Their questions suit every role. */
const GENERAL_ROLE = "General"

/**
 * The interviews behind the interview score, the same set in every module: the last 3 finished ones
 * for the target role or without a role. When there are none, the last 3 for any role.
 */
export function scoredInterviews(sessions: InterviewSessionSummary[], role?: string | null) {
  const done = completedSessions(sessions)
  const forRole = role ? done.filter((session) => session.role === GENERAL_ROLE || canonicalRole(session.role) === role) : []
  const list = (forRole.length ? forRole : done).slice(0, 3)
  const score = list.length ? Math.round(list.reduce((sum, session) => sum + Number(session.average_score), 0) / list.length) : null
  return { list, score, forRole: forRole.length > 0 }
}

/**
 * The role the user is preparing for, the same in every module (no profile column in the ERD):
 * the newer of the latest resume analysis and the last readiness check, else the last interview with a role.
 */
export function inferTargetRole(input: {
  resumes?: ResumeRow[]
  sessions?: InterviewSessionSummary[]
  check?: { role: string; assessed_at: string } | null
}): string | null {
  const resume = input.resumes?.[0]
  const { check } = input
  if (check && (!resume || new Date(check.assessed_at) > new Date(resume.analyzed_at ?? resume.uploaded_at))) return check.role
  if (resume?.target_role) return resume.target_role
  const role = input.sessions?.find((session) => session.role !== GENERAL_ROLE)?.role
  return role ? canonicalRole(role) : null
}

export interface SkillGap {
  tag: string
  label: string
  /** 0-100 estimated proficiency */
  score: number
  priority: "High" | "Medium" | "Low"
  /** A finished resource teaches it: nothing left to learn, but the resume does not show it yet. */
  studied: boolean
}

/** Skill tags taught by the resources the user has finished. */
export function studiedSkills(learning: LearningProgressRow[], resources: LearningResource[]) {
  const finished = new Set(learning.filter((item) => item.status === "Completed").map((item) => item.resource_id))
  return new Set(resources.filter((resource) => finished.has(resource.resource_id)).flatMap((resource) => resource.skill_tags))
}

/** The gaps still to close. Every module counts and shows these. */
export const openSkillGaps = (gaps: SkillGap[]) => gaps.filter((gap) => !gap.studied)

/**
 * The only skill gap rule, used by every module. A skill of the target role that is on the latest
 * resume is not a gap; one that is not on it is a gap, marked "studied" once a finished resource teaches it.
 * Interview practice adds one more gap when it is missing or weak (the ERD stores no profile skills or saved assessments).
 */
export function deriveSkillGaps(input: {
  targetRole?: string | null
  latestResume?: ResumeRow | null
  sessions?: InterviewSessionSummary[]
  learning?: LearningProgressRow[]
  resources?: LearningResource[]
}): SkillGap[] {
  const { latestResume, sessions = [], learning = [], resources = [] } = input
  const role = input.targetRole || latestResume?.target_role
  const required = roleSkills(role)
  const evidence = new Set(latestResume?.detected_skills ?? [])

  const studied = studiedSkills(learning, resources)

  const gap = (tag: string, score: number, priority: SkillGap["priority"]): SkillGap => ({ tag, label: skillLabel(tag), score, priority, studied: studied.has(tag) })
  // The first 3 skills of a role matter most.
  const gaps = required.flatMap((tag, index) => (evidence.has(tag) ? [] : [gap(tag, latestResume ? 25 : 20, index < 3 ? "High" : "Medium")]))

  const interview = scoredInterviews(sessions, role).score
  if (interview === null) gaps.push(gap("interview-skills", 30, "Medium"))
  else if (interview < 70) gaps.push(gap("star-method", interview, interview < 55 ? "High" : "Medium"))

  const order = { High: 0, Medium: 1, Low: 2 }
  return gaps.sort((a, b) => Number(a.studied) - Number(b.studied) || order[a.priority] - order[b.priority] || a.score - b.score)
}

export interface RankedResource {
  resource: LearningResource
  score: number
  reason: string
  priority: "High" | "Medium" | "Low"
  matchedGaps: string[]
}

/** Ranks learning resources by how well their skill tags close the user's gaps. */
export function rankResources(
  resources: LearningResource[],
  gaps: SkillGap[],
  targetRole?: string | null,
  progress: LearningProgressRow[] = [],
): RankedResource[] {
  const gapWeight = new Map(gaps.map((gap) => [gap.tag, gap.priority === "High" ? 5 : gap.priority === "Medium" ? 3 : 1]))
  const roleTags = new Set(roleSkills(targetRole))
  const completed = new Set(progress.filter((item) => item.status === "Completed").map((item) => item.resource_id))

  return resources
    .map((resource) => {
      const matched = resource.skill_tags.filter((tag) => gapWeight.has(tag))
      let score = matched.reduce((sum, tag) => sum + (gapWeight.get(tag) ?? 0), 0)
      const roleRelevant = resource.skill_tags.some((tag) => roleTags.has(tag))
      if (roleRelevant) score += 1
      if (completed.has(resource.resource_id)) score -= 100

      const matchedLabels = matched.map(skillLabel)
      const reason = matched.length
        ? `Builds ${matchedLabels.slice(0, 2).join(" & ")} — ${matched.some((tag) => gapWeight.get(tag) === 5) ? "a priority gap" : "an identified gap"}`
        : roleRelevant && targetRole
          ? `Relevant for ${targetRole} candidates`
          : `Builds ${resource.skill_name || "general career skills"}`
      const priority: RankedResource["priority"] = score >= 5 ? "High" : score >= 2.5 ? "Medium" : "Low"
      return { resource, score, reason, priority, matchedGaps: matched }
    })
    .sort((a, b) => b.score - a.score)
}

/** Groups numeric points by month (last `months` months) → average per month. */
export function monthlyTrend(points: { date: string; value: number }[], months = 6) {
  const now = new Date()
  const buckets: { key: string; label: string; values: number[] }[] = []
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    buckets.push({
      key: `${d.getFullYear()}-${d.getMonth()}`,
      label: d.toLocaleDateString("en-MY", { month: "short" }),
      values: [],
    })
  }
  for (const point of points) {
    const d = new Date(point.date)
    const bucket = buckets.find((item) => item.key === `${d.getFullYear()}-${d.getMonth()}`)
    if (bucket) bucket.values.push(point.value)
  }
  const filled = buckets.filter((bucket) => bucket.values.length)
  return {
    labels: filled.map((bucket) => bucket.label),
    values: filled.map((bucket) => Math.round(bucket.values.reduce((s, v) => s + v, 0) / bucket.values.length)),
  }
}
