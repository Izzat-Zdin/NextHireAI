import { useState } from "react"
import { ArrowRight, BookOpen, Mic, RotateCcw, Sparkles, Square } from "lucide-react"
import type { EvaluationResult, InterviewType, Language } from "../types"
import type { InterviewStrings } from "../i18n/interviewStrings"
import { evaluateAnswerLocally } from "../services/evaluation"
import { starSentences } from "../services/starCheck"
import { useSpeechRecognition } from "../hooks/useSpeechRecognition"
import { improvementPoints, scoreTextClass } from "./room/RoomParts"
import { Button } from "@/components/shadcn/button"
import { Textarea } from "@/components/shadcn/textarea"
import { cn } from "@/lib/utils"

interface RetryPracticeProps {
  s: InterviewStrings
  question: string
  type: InterviewType
  role: string
  language: Language
  /** Score the saved answer got (0-100); null when it was skipped or not scored. */
  previousScore: number | null
  /** Rubric scores of the saved answer, when known (the feedback page has them, the history page does not). */
  previousScores?: EvaluationResult["scores"] | null
}

/**
 * "Retry this question": the candidate answers again and sees the old and the new score side by side.
 * Practice only: scored in the browser with the same rubric, never saved (finished sessions are locked).
 */
export function RetryPractice({ s, question, type, role, language, previousScore, previousScores }: RetryPracticeProps) {
  const r = s.report
  const speech = useSpeechRecognition(language)
  const [open, setOpen] = useState(false)
  const [result, setResult] = useState<EvaluationResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [scoredText, setScoredText] = useState("")
  const [compare, setCompare] = useState(false)

  const text = speech.listening && speech.interim ? `${speech.transcript} ${speech.interim}`.trim() : speech.transcript

  const score = () => {
    speech.stop()
    const answer = text.replace(/\s+/g, " ").trim()
    if (!answer) return setError(s.retryEmpty)
    setError(null)
    setScoredText(answer)
    setCompare(false)
    setResult(evaluateAnswerLocally({ question, answer, type, role, isMalay: language === "ms-MY" }))
  }

  const toggleDictate = () => {
    if (speech.listening) speech.stop()
    else void speech.start()
  }

  if (!open)
    return (
      <Button type="button" variant="outline" className="min-h-10 self-start" onClick={() => setOpen(true)}>
        <RotateCcw aria-hidden="true" /> {s.retryTitle}
      </Button>
    )

  const delta = result && previousScore !== null ? result.overallScore - previousScore : null
  const tip = result ? improvementPoints(result)[0] : null
  const rows = result
    ? [
        { label: r.relevance, before: previousScores?.relevance, after: result.scores.relevance },
        { label: r.clarity, before: previousScores?.clarity, after: result.scores.clarity },
        { label: r.specificity, before: previousScores?.specificity, after: result.scores.specificity },
        { label: r.technical, before: previousScores?.technicalAccuracy, after: result.scores.technicalAccuracy },
      ]
    : []

  return (
    <section aria-label={s.retryTitle} className="no-print flex flex-col gap-3 rounded-xl border bg-card p-4">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <RotateCcw className="size-4 text-primary" aria-hidden="true" /> {s.retryTitle}
        </h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{s.retryHint}</p>
      </div>

      {!result ? (
        <>
          <Textarea
            value={text}
            onChange={(event) => {
              speech.setTranscript(event.target.value)
              if (error) setError(null)
            }}
            readOnly={speech.listening}
            placeholder={s.retryPlaceholder}
            aria-label={s.retryPlaceholder}
            className="min-h-32 text-sm leading-relaxed"
          />
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex flex-wrap gap-2 [&>*]:max-sm:flex-1">
            {speech.supported && (
              <Button type="button" variant="outline" className="min-h-10" onClick={toggleDictate} aria-pressed={speech.listening}>
                {speech.listening ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}
                {speech.listening ? s.retryStop : s.retryDictate}
              </Button>
            )}
            <Button type="button" className="min-h-10 font-semibold" onClick={score}>
              {s.retryScore} <ArrowRight aria-hidden="true" />
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-4">
            <ScoreBox label={s.retryBefore} value={previousScore} />
            <ArrowRight className="size-4 text-muted-foreground" aria-hidden="true" />
            <ScoreBox label={s.retryAfter} value={result.overallScore} />
            {delta !== null && (
              <p
                role="status"
                className={cn(
                  "min-w-0 flex-1 basis-48 text-sm font-medium",
                  delta > 0 ? "text-emerald-700 dark:text-emerald-400" : delta < 0 ? "text-[var(--iv-warn-fg)]" : "text-muted-foreground",
                )}
              >
                {delta > 0 ? s.retryBetter(delta) : delta < 0 ? s.retryWorse(-delta) : s.retrySame}
              </p>
            )}
          </div>

          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {rows.map((row) => {
              const change = typeof row.before === "number" ? row.after - row.before : null
              return (
                <div key={row.label} className="rounded-lg bg-muted/40 px-3 py-2">
                  <dd className="text-base font-semibold tabular-nums">
                    {typeof row.before === "number" && <span className="text-muted-foreground">{row.before} → </span>}
                    {row.after}
                    <span className="text-xs font-normal text-muted-foreground">/10</span>
                    {change !== null && change !== 0 && (
                      <span className={cn("ml-1.5 text-xs", change > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-[var(--iv-warn-fg)]")}>
                        {change > 0 ? `+${change}` : change}
                      </span>
                    )}
                  </dd>
                  <dt className="text-xs text-muted-foreground">{row.label}</dt>
                </div>
              )
            })}
          </dl>

          {tip && (
            <p className="flex items-start gap-2 rounded-xl bg-[var(--iv-selected)] px-3.5 py-2.5 text-sm text-primary">
              <Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {tip}
            </p>
          )}

          {compare && result.exampleAnswer && (
            <div className="flex flex-col gap-2">
              <div className="grid gap-3 md:grid-cols-2">
                <StarAnnotated s={s} title={s.yourRetry} text={scoredText} star={type !== "technical"} />
                <StarAnnotated s={s} title={s.exampleAnswer} text={result.exampleAnswer} star={type !== "technical"} />
              </div>
              {type !== "technical" && <p className="text-xs text-muted-foreground">{s.starLegend}</p>}
            </div>
          )}

          <div className="flex flex-wrap gap-2 [&>*]:max-sm:flex-1">
            <Button type="button" variant="outline" className="min-h-10" onClick={() => setResult(null)}>
              <RotateCcw aria-hidden="true" /> {s.retryAgain}
            </Button>
            {result.exampleAnswer && (
              <Button type="button" variant="outline" className="min-h-10" onClick={() => setCompare((v) => !v)} aria-expanded={compare}>
                <BookOpen aria-hidden="true" /> {compare ? s.hideExample : s.compareExample}
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  )
}

/** An answer split into sentences, each labelled with the STAR parts it covers. */
function StarAnnotated({ s, title, text, star }: { s: InterviewStrings; title: string; text: string; star: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-lg border bg-muted/30 p-3">
      <h4 className="text-xs font-semibold text-muted-foreground">{title}</h4>
      {star ? (
        <ol className="flex flex-col gap-2 text-sm leading-relaxed">
          {starSentences(text).map((sentence, i) => (
            <li key={i} className="[overflow-wrap:anywhere]">
              {sentence.parts.map((part) => (
                <span key={part} className="mr-1.5 inline-flex h-5 items-center rounded bg-[var(--iv-selected)] px-1.5 align-[1px] text-[11px] font-semibold text-primary">
                  {s.starParts[part]}
                </span>
              ))}
              {sentence.text}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm leading-relaxed [overflow-wrap:anywhere]">{text}</p>
      )}
    </div>
  )
}

function ScoreBox({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="flex flex-col items-center">
      <span className={cn("font-heading text-2xl font-bold tabular-nums", value === null ? "text-muted-foreground" : scoreTextClass(value))}>{value ?? "–"}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  )
}
