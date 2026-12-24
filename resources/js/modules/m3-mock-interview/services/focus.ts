// "Practise my weak spot": finds the weakest skill in the latest finished sessions (GET /api/interview/trends)
// and sets up a short session aimed at it. Rule-based, no extra API cost.
import type { EvaluationResult, InterviewType, Persona } from "../types"

export type FocusSkill = "relevance" | "clarity" | "specificity" | "technical" | "fillers"

export const FOCUS_SKILLS: FocusSkill[] = ["relevance", "clarity", "specificity", "technical", "fillers"]

export const isFocusSkill = (value: unknown): value is FocusSkill => FOCUS_SKILLS.includes(value as FocusSkill)

/** The per-session numbers the weak-spot check needs (a subset of the trend endpoint's rows). */
export interface SkillPoint {
  relevance: number
  clarity: number
  specificity: number
  technical: number
  filler_rate: number | null
}

interface FocusInfo {
  label: string
  /** What the session does about it, shown on the setup page. */
  plan: string
  /** Shown above each question in the room, in the session language. */
  tip: { en: string; ms: string }
  /** Interview type for the drill; null keeps the type of the latest session. */
  type: InterviewType | null
  persona: Persona
}

export const FOCUS: Record<FocusSkill, FocusInfo> = {
  specificity: {
    label: "Specificity & STAR",
    plan: "Behavioural questions with Encik Faiz, who asks a follow-up whenever the result or a number is missing.",
    tip: {
      en: "Focus: give one real example, say what you did, and end with a result in numbers.",
      ms: "Fokus: beri satu contoh sebenar, nyatakan apa yang anda lakukan, dan akhiri dengan hasil dalam angka.",
    },
    type: "behavioral",
    persona: "strict",
  },
  relevance: {
    label: "Relevance",
    plan: "Questions like your latest session, with Ms. Mei Ling. Answer the exact question in your first sentence.",
    tip: {
      en: "Focus: answer the question in your first sentence, using its key words, then explain.",
      ms: "Fokus: jawab soalan dalam ayat pertama, guna kata kunci soalan, kemudian huraikan.",
    },
    type: null,
    persona: "neutral",
  },
  clarity: {
    label: "Clarity",
    plan: "Behavioural questions with Aisyah, so you can practise short, clear sentences without pressure.",
    tip: {
      en: "Focus: short sentences, one idea each. Pause instead of rushing.",
      ms: "Fokus: ayat pendek, satu idea setiap ayat. Berhenti seketika, jangan tergesa-gesa.",
    },
    type: "behavioral",
    persona: "friendly",
  },
  technical: {
    label: "Role knowledge",
    plan: "Technical questions for your role with Encik Faiz, who asks for a real project and the trade-offs.",
    tip: {
      en: "Focus: use the proper terms for the role and mention a project where you used them.",
      ms: "Fokus: guna istilah yang betul untuk jawatan ini dan sebut projek di mana anda menggunakannya.",
    },
    type: "technical",
    persona: "strict",
  },
  fillers: {
    label: "Filler words",
    plan: "Behavioural questions with Aisyah. Speak your answers: a short pause sounds better than \"um\".",
    tip: {
      en: "Focus: when you need a moment, pause quietly instead of saying \"um\" or \"like\".",
      ms: "Fokus: bila perlu berfikir, berhenti seketika tanpa menyebut \"emm\" atau \"macam\".",
    },
    type: "behavioral",
    persona: "friendly",
  },
}

/** Filler rate (per 100 words) on the same 0-10 scale as the rubric: 0 fillers = 10, 6+ per 100 words = 1. */
const fillerScore = (rate: number) => Math.max(1, Math.min(10, Math.round((10 - rate * 1.5) * 10) / 10))

/** One skill's value on a 0-10 scale (higher is better). */
export function skillValue(point: SkillPoint, skill: FocusSkill): number | null {
  if (skill === "fillers") return point.filler_rate === null ? null : fillerScore(point.filler_rate)
  return point[skill]
}

/**
 * The weakest skill over the latest sessions (average of up to 3), or null when every skill is 8/10 or better.
 * `points` are oldest first, as the trend endpoint returns them.
 */
export function findWeakSpot(points: SkillPoint[], recent = 3): { skill: FocusSkill; value: number } | null {
  const latest = points.slice(-recent)
  if (!latest.length) return null
  let weakest: { skill: FocusSkill; value: number } | null = null
  for (const skill of FOCUS_SKILLS) {
    const values = latest.map((p) => skillValue(p, skill)).filter((v): v is number => v !== null)
    if (!values.length) continue
    const value = Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10
    if (!weakest || value < weakest.value) weakest = { skill, value }
  }
  return weakest && weakest.value < 8 ? weakest : null
}

/** The focus skill's 0-10 average across one session's scored answers (for the report). */
export function sessionSkillValue(evaluations: EvaluationResult[], skill: FocusSkill): number | null {
  const values = evaluations
    .map((e) => {
      if (skill === "fillers") return e.speechMetrics ? fillerScore(e.speechMetrics.fillerAnalysis.ratePer100Words) : null
      return skill === "technical" ? e.scores.technicalAccuracy : e.scores[skill]
    })
    .filter((v): v is number => typeof v === "number")
  return values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null
}

/** Where a finished interview sends the user to learn: STAR resources, or the skill gaps of the role for a technical one. */
export const learningLink = (type: InterviewType) => (type === "technical" ? "/learning" : "/learning?skill=star-method")
