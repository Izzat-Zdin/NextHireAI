import { useRef, useState, type RefObject } from "react"
import { cn } from "@/lib/utils"
import { AsciiJourney } from "./AsciiJourney"

/** Shared look of the panel beside the sign-in forms (large screens only). */
export const PANEL_CLASS = "m-4 mr-0 hidden min-h-0 flex-col overflow-hidden rounded-3xl p-9 lg:flex"
export const PANEL_MESSAGE = "max-w-md font-heading text-2xl leading-[1.2] font-bold tracking-tight text-balance xl:text-[34px]"

/** One message per picture in AsciiJourney, in the same order. */
const MESSAGES = [
  "See how well your resume fits the job.",
  "Practise out loud with an AI interviewer.",
  "Know your weak skills and what to learn next.",
]

/** NextHire wordmark (text placeholder logo, no invented brand mark). */
export function Brand({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <span
        aria-hidden="true"
        className="grid size-8 place-items-center rounded-lg bg-[var(--logo,var(--primary))] font-heading text-base font-extrabold text-[var(--logo-fg,var(--primary-foreground))]"
      >
        N
      </span>
      <span className="font-heading text-base font-bold tracking-tight">NextHire AI</span>
    </div>
  )
}

export type Bars = RefObject<(HTMLSpanElement | null)[]>

/** One line per message; the caller fills them by setting `scale` on each bar. */
export function MessageBars({ bars, count }: { bars: Bars; count: number }) {
  return (
    <div aria-hidden="true" className="mt-6 flex gap-2">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-foreground/15">
          <span
            ref={(element) => {
              bars.current[i] = element
            }}
            className="block h-full origin-left scale-x-0 rounded-full bg-ring"
          />
        </span>
      ))}
    </div>
  )
}

/** What NextHire AI does, one message at a time, with a small moving picture beside it. */
export function JourneyMessages() {
  const [step, setStep] = useState(0)
  const bars: Bars = useRef([])

  const showProgress = (current: number, progress: number) => {
    setStep(current)
    bars.current.forEach((bar, i) => {
      if (bar) bar.style.scale = `${i < current ? 1 : i === current ? progress : 0} 1`
    })
  }

  return (
    <>
      <p className="sr-only">{MESSAGES.join(" ")}</p>
      {/* The picture is never taller than the text beside it. Three lines of text fit, so the panel does not move. */}
      <div className="flex min-h-[134px] items-end justify-between gap-4 xl:min-h-[159px] 2xl:min-h-[118px]">
        <div className="min-w-0">
          <p aria-hidden="true" className={PANEL_MESSAGE}>
            {MESSAGES[step]}
          </p>
          <p className="mt-3 text-base text-balance text-muted-foreground">NextHire AI helps graduates get ready for a job.</p>
        </div>
        <AsciiJourney className="h-24 w-36 shrink-0 xl:h-[116px] xl:w-44" onProgress={showProgress} />
      </div>
      <MessageBars bars={bars} count={MESSAGES.length} />
    </>
  )
}
