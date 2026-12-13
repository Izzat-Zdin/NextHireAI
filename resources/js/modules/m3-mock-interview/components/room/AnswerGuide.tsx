import { Check } from "lucide-react"
import type { InterviewStrings } from "../../i18n/interviewStrings"
import { checkStar, type StarPart } from "../../services/starCheck"
import { cn } from "@/lib/utils"

const PARTS: StarPart[] = ["situation", "task", "action", "result"]

/** Answer length bands: seconds when speaking, words when typing. */
export const LENGTH_BANDS = {
  speak: { min: 60, max: 120, barMax: 180 },
  type: { min: 120, max: 250, barMax: 350 },
} as const

/** Where an answer stands against its length band. */
export function lengthStatus(value: number, band: { min: number; max: number }): "short" | "good" | "long" {
  return value < band.min ? "short" : value > band.max ? "long" : "good"
}

/**
 * Live help while answering: which STAR parts the answer already has (behavioural and HR questions),
 * and whether its length is in the target band. A hint only, never part of the score.
 */
export function AnswerGuide({ s, text, star, length }: { s: InterviewStrings; text: string; star: boolean; length: { value: number; min: number; max: number } }) {
  const status = lengthStatus(length.value, length)
  const present = star ? checkStar(text).present : null
  if (!text.trim() && length.value === 0) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2" aria-live="polite">
      {present && (
        <ul aria-label={s.starCheck} className="flex flex-wrap gap-1.5">
          {PARTS.map((part) => (
            <li
              key={part}
              className={cn(
                "flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors",
                present[part] ? "border-primary/40 bg-[var(--iv-selected)] text-primary" : "border-dashed text-muted-foreground",
              )}
            >
              {present[part] && <Check className="size-3" strokeWidth={3} aria-hidden="true" />}
              {s.starParts[part]}
              <span className="sr-only">{present[part] ? s.guideFound : s.guideMissing}</span>
            </li>
          ))}
        </ul>
      )}
      <p
        className={cn(
          "text-xs font-medium",
          status === "good" ? "text-primary" : status === "long" ? "text-[var(--iv-warn-fg)]" : "text-muted-foreground",
        )}
      >
        {status === "short" ? s.lengthShort : status === "good" ? s.lengthGood : s.lengthLong}
      </p>
    </div>
  )
}
