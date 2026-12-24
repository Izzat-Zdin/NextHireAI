// Rule-based Career Readiness engine. Combines real evidence (resume analyses,
// mock interviews, learning progress) with the candidate's self-assessment.
// The ERD has no readiness table, so results are computed live and never stored.
// This is the only readiness formula: the Career Readiness Report (Module 6) uses it too.
import { average, clamp } from "@/lib/format"
import { completedSessions, deriveSkillGaps, openSkillGaps, scoredInterviews, studiedSkills } from "@/lib/insights"
import { roleSkills, skillLabel } from "@/lib/skills"
import type { InterviewSessionSummary, LearningProgressRow, LearningResource, ReadinessGap, ReadinessLevel, ResumeRow } from "@/lib/types"

/** 0-100 score per readiness component. */
export interface ComponentScores {
  interview: number
  skills: number
  resume: number
  self: number
  learning: number
}

export interface SelfQuestion {
  id: string
  title: string
  hint: string
  /** skill tag for skill questions; undefined for soft/interview questions */
  tag?: string
}

export const SOFT_QUESTIONS: SelfQuestion[] = [
  { id: "star", title: "Structuring answers with STAR", hint: "I can explain Situation, Task, Action and Result clearly without notes." },
  { id: "communication", title: "Explaining ideas clearly", hint: "I can explain my work to non-technical people concisely." },
  { id: "company_research", title: "Researching employers", hint: "I research the company, product and role before every interview." },
  { id: "questions", title: "Asking good questions", hint: "I prepare thoughtful questions for the interviewer." },
  { id: "confidence", title: "Confidence under pressure", hint: "I stay calm with unexpected or difficult questions." },
  { id: "portfolio", title: "Evidence of work", hint: "I have projects, a portfolio or results I can show and talk about." },
]

export function skillQuestions(role: string): SelfQuestion[] {
  return roleSkills(role).map((tag) => ({
    id: `skill:${tag}`,
    tag,
    title: skillLabel(tag),
    hint: "Rate your current proficiency: 1 = no experience, 5 = can do it independently at work.",
  }))
}

export const COMPONENT_WEIGHTS: Record<keyof ComponentScores, number> = {
  interview: 0.35,
  skills: 0.3,
  resume: 0.2,
  self: 0.1,
  learning: 0.05,
}

export const COMPONENT_LABELS: Record<keyof ComponentScores, string> = {
  interview: "Interview performance",
  skills: "Skill alignment",
  resume: "Resume quality",
  self: "Self-assessed soft skills",
  learning: "Learning activity",
}

const ratingToScore = (rating?: number) => (rating ? (clamp(rating, 1, 5) - 1) * 25 : 0)

export interface AssessmentInput {
  role: string
  /** null = no self-assessment yet: an estimate from the evidence alone. */
  ratings: Record<string, number> | null
  resumes: ResumeRow[]
  sessions: InterviewSessionSummary[]
  learning: LearningProgressRow[]
  /** Needed to know which skills the finished resources teach. */
  resources: LearningResource[]
}

export interface AssessmentOutput {
  component_scores: ComponentScores
  overall_score: number
  readiness_level: ReadinessLevel
  strengths: string[]
  /** The gaps still to close, the same list as Home, Learning and Progress. */
  gaps: ReadinessGap[]
  /** Skills already studied that the resume does not show yet. */
  studied: string[]
  recommendations: string[]
  summary: string
  /** What the resume and interview scores are based on. */
  evidence: { resume: ResumeRow | null; interviews: number; /** Only interviews for the target role (or without a role) were counted. */ roleInterviews: boolean }
}

/** A computed (unsaved) assessment as shown on the result screen. */
export interface AssessmentResult extends AssessmentOutput {
  target_role: string
  assessed_at: string
}

export function computeReadiness({ role, ratings: answers, resumes, sessions, learning, resources }: AssessmentInput): AssessmentOutput {
  const ratings = answers ?? {}
  // Evidence
  const latestResume = resumes[0] ?? null
  const done = completedSessions(sessions)
  const interviews = scoredInterviews(sessions, role)
  const completedLearning = learning.filter((item) => item.status === "Completed").length
  const inProgressLearning = learning.filter((item) => item.status === "In Progress").length

  // Skill scores: blend self rating 50/50 with the evidence when present (on the resume = 65, studied = 45)
  const resumeSkills = new Set(latestResume?.detected_skills ?? [])
  const studiedTags = studiedSkills(learning, resources)

  const required = roleSkills(role)
  const skillScores = required.map((tag, index) => {
    const self = ratingToScore(ratings[`skill:${tag}`])
    const evidence = resumeSkills.has(tag) ? 65 : studiedTags.has(tag) ? 45 : 0
    const score = answers ? Math.round(evidence ? self * 0.5 + evidence * 0.5 : self * 0.7) : evidence
    return { tag, score, important: index < 3 }
  })
  const weightedSkill = skillScores.reduce((sum, item) => sum + item.score * (item.important ? 2 : 1), 0)
  const skillWeight = skillScores.reduce((sum, item) => sum + (item.important ? 2 : 1), 0)

  const component_scores: ComponentScores = {
    resume: latestResume ? Math.round(Number(latestResume.overall_score)) : 0,
    interview: interviews.score ?? 0,
    skills: skillWeight ? Math.round(weightedSkill / skillWeight) : 0,
    learning: clamp(completedLearning * 20 + inProgressLearning * 5),
    self: average(SOFT_QUESTIONS.map((question) => ratingToScore(ratings[question.id]))),
  }

  // Without a self-assessment its 10% is left out and the other weights are scaled up to 100%.
  const counted = (Object.keys(COMPONENT_WEIGHTS) as (keyof ComponentScores)[]).filter((key) => answers || key !== "self")
  const overall_score = Math.round(
    counted.reduce((sum, key) => sum + component_scores[key] * COMPONENT_WEIGHTS[key], 0) / counted.reduce((sum, key) => sum + COMPONENT_WEIGHTS[key], 0),
  )
  const readiness_level: ReadinessLevel =
    overall_score >= 80 ? "highly_ready" : overall_score >= 65 ? "ready" : overall_score >= 45 ? "developing" : "not_ready"

  // Gaps: the shared rule, so every module lists the same ones. Only the score shown includes the self ratings.
  const allGaps = deriveSkillGaps({ targetRole: role, latestResume, sessions, learning, resources })
  const scoreOf = new Map(skillScores.map((item) => [item.tag, item.score]))
  const gaps: ReadinessGap[] = openSkillGaps(allGaps).map((gap) => ({ skill: gap.label, tag: gap.tag, score: scoreOf.get(gap.tag) ?? gap.score, priority: gap.priority }))
  const studied = allGaps.filter((gap) => gap.studied).map((gap) => gap.label)

  // Strengths
  const strengths: string[] = []
  for (const key of Object.keys(component_scores) as (keyof ComponentScores)[]) {
    if (component_scores[key] >= 75) strengths.push(`${COMPONENT_LABELS[key]} is strong (${component_scores[key]}/100).`)
  }
  for (const item of skillScores.filter((s) => s.score >= 75).slice(0, 3)) strengths.push(`Solid ${skillLabel(item.tag)} for a ${role}.`)
  if (!strengths.length) strengths.push("You have taken the first step by measuring your readiness — keep building evidence.")

  // Recommendations
  const recommendations: string[] = []
  if (!latestResume) recommendations.push(`Upload your resume to the Resume Analyzer and target it at the ${role} role.`)
  else if (latestResume.overall_score < 70) recommendations.push(`Improve your resume (currently ${component_scores.resume}/100) — apply the high-priority suggestions and re-analyse.`)
  if (!done.length) recommendations.push("Complete at least one mock interview so your interview performance can be measured.")
  else if (component_scores.interview < 70) recommendations.push("Practise 2–3 more mock interviews focusing on STAR structure and measurable results.")
  if (studied.length) recommendations.push(`Add what you have studied to your resume: ${studied.slice(0, 3).join(", ")}.`)
  for (const gap of gaps.filter((g) => g.priority === "High").slice(0, 2)) recommendations.push(`Close your ${gap.skill} gap with a recommended course or practice project.`)
  if (!completedLearning && !inProgressLearning) recommendations.push("Start a recommended learning resource to build your weakest skills.")
  if (answers && ratingToScore(ratings.star) < 50) recommendations.push("Practise answering with STAR: Situation, Task, Action, Result.")
  if (answers && ratingToScore(ratings.communication) < 50) recommendations.push("Practise explaining your work in two or three simple sentences.")
  if (ratingToScore(ratings.company_research) < 50) recommendations.push("Before each interview, research the company's products, values and recent news.")
  if (!recommendations.length) recommendations.push("You are in great shape — keep practising advanced questions and start applying to roles.")

  const levelText = {
    highly_ready: "highly ready",
    ready: "ready",
    developing: "developing",
    not_ready: "not yet ready",
  }[readiness_level]
  const weakest = (Object.keys(component_scores) as (keyof ComponentScores)[]).sort((a, b) => component_scores[a] - component_scores[b])[0]
  const summary = `You are ${levelText} for ${role} roles with an overall score of ${overall_score}/100. Your biggest opportunity is ${COMPONENT_LABELS[weakest].toLowerCase()}${gaps[0] ? `, followed by ${gaps[0].skill}` : ""}.`

  return {
    component_scores,
    overall_score,
    readiness_level,
    strengths: strengths.slice(0, 5),
    gaps,
    studied,
    recommendations: recommendations.slice(0, 6),
    summary,
    evidence: { resume: latestResume, interviews: interviews.list.length, roleInterviews: interviews.forRole },
  }
}

export const LEVEL_META: Record<ReadinessLevel, { label: string; tone: "green" | "blue" | "amber" | "red" }> = {
  highly_ready: { label: "Highly ready", tone: "green" },
  ready: { label: "Interview ready", tone: "blue" },
  developing: { label: "Developing", tone: "amber" },
  not_ready: { label: "Not ready yet", tone: "red" },
}
