// One short line of help at a time while the candidate answers by voice. Rule-based, from the same STAR
// check as the report: a hint only, never part of the score.
import type { InterviewType } from "../types"
import { checkStar } from "./starCheck"

export type CoachStep = "start" | "situation" | "task" | "action" | "result" | "number" | "explain" | "enough" | "more" | "done" | "long"

const LONG_SECONDS = 120
/** Shorter than this is under the 1 to 2 minute target. */
const SHORT_SECONDS = 60

export function coachStep(type: InterviewType, answer: string, seconds: number): CoachStep {
  const spoken = answer.trim().length > 0
  if (type === "technical") return seconds > LONG_SECONDS ? "long" : seconds >= SHORT_SECONDS && spoken ? "enough" : "explain"

  const { present, resultWithoutNumber } = checkStar(answer)
  const complete = present.action && present.result && !resultWithoutNumber && (type === "hr" || (present.situation && present.task))
  if (complete) return seconds < SHORT_SECONDS ? "more" : "done"
  if (seconds > LONG_SECONDS) return "long"
  // HR questions ("Tell me about yourself", salary) are not always a story, so they start with the main point.
  if (type === "hr") {
    if (!spoken) return "start"
  } else {
    if (!present.situation) return "situation"
    if (!present.task) return "task"
  }
  if (!present.action) return "action"
  return present.result ? "number" : "result"
}
