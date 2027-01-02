import { useEffect, useMemo, useRef, useState } from "react"
import { AlertTriangle, CheckCircle2, CircleDashed, Lightbulb, XCircle, type LucideIcon } from "lucide-react"
import type { PDFDocumentProxy } from "pdfjs-dist"
import { Card } from "@/components/ui"
import { Skeleton } from "@/components/shadcn/skeleton"
import type { ResumeRow } from "@/lib/types"
import { cn } from "@/lib/utils"
import { loadResumePages, type PageBox, type ResumePage } from "../services/resumePages"
import { reviewResume, type ReviewLevel, type ReviewNote } from "../services/resumeReview"

/**
 * The resume itself, with the good, improvable and weak lines highlighted and a comment for each.
 * A PDF is drawn from the stored file. DOCX, TXT and pasted resumes show their text instead.
 */

const LEVELS: Record<ReviewLevel, { label: string; icon: LucideIcon; text: string; mark: string; active: string; dot: string }> = {
  good: {
    label: "Good",
    icon: CheckCircle2,
    text: "text-emerald-700 dark:text-emerald-400",
    mark: "bg-emerald-400/25 hover:bg-emerald-400/40",
    active: "bg-emerald-400/45 ring-2 ring-emerald-600",
    dot: "bg-emerald-600",
  },
  ok: {
    label: "Can be better",
    icon: AlertTriangle,
    text: "text-amber-700 dark:text-amber-400",
    mark: "bg-amber-400/30 hover:bg-amber-400/45",
    active: "bg-amber-400/50 ring-2 ring-amber-600",
    dot: "bg-amber-600",
  },
  weak: {
    label: "Weak",
    icon: XCircle,
    text: "text-red-700 dark:text-red-400",
    mark: "bg-red-400/25 hover:bg-red-400/40",
    active: "bg-red-400/45 ring-2 ring-red-600",
    dot: "bg-red-600",
  },
}
const ORDER: ReviewLevel[] = ["weak", "ok", "good"]

interface NumberedNote extends ReviewNote {
  number: number
}

interface ViewProps {
  notes: Map<number, NumberedNote>
  active: number | null
  onSelect: (line: number) => void
}

const markLabel = (note: NumberedNote) => `Comment ${note.number}, ${LEVELS[note.level].label}: ${note.title}`

function PageView({ page, firstLine, notes, active, onSelect, label }: ViewProps & { page: ResumePage; firstLine: number; label: string }) {
  const frame = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    if (!frame.current) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    observer.observe(frame.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const target = canvas.current
    if (!target || !width) return
    const scale = (width * Math.min(window.devicePixelRatio || 1, 2)) / page.page.getViewport({ scale: 1 }).width
    const viewport = page.page.getViewport({ scale })
    // Draw off screen first, so a resize never shows a blank page.
    const buffer = document.createElement("canvas")
    buffer.width = Math.round(viewport.width)
    buffer.height = Math.round(viewport.height)
    const context = buffer.getContext("2d")
    if (!context) return
    const task = page.page.render({ canvasContext: context, viewport })
    task.promise
      .then(() => {
        target.width = buffer.width
        target.height = buffer.height
        target.getContext("2d")?.drawImage(buffer, 0, 0)
      })
      // Cancelled by the next resize.
      .catch(() => undefined)
    return () => task.cancel()
  }, [page, width])

  // shrink-0: the scrolling panel is a flex column, and would squash the page to fit its height.
  return (
    <div ref={frame} className="relative w-full shrink-0 overflow-hidden rounded-sm bg-white shadow-md" style={{ aspectRatio: `1 / ${page.ratio}` }}>
      <canvas ref={canvas} className="absolute inset-0 size-full" role="img" aria-label={label} />
      {page.lines.map((line, index) => {
        const note = notes.get(firstLine + index)
        if (!note) return null
        return line.boxes.map((box: PageBox, part) => (
          <button
            key={`${index}-${part}`}
            type="button"
            data-line={part === 0 ? note.line : undefined}
            tabIndex={part === 0 ? 0 : -1}
            aria-hidden={part > 0}
            aria-label={part === 0 ? markLabel(note) : undefined}
            aria-pressed={part === 0 ? active === note.line : undefined}
            title={note.title}
            onClick={() => onSelect(note.line)}
            className={cn("absolute cursor-pointer rounded-[2px] mix-blend-multiply transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring", active === note.line ? LEVELS[note.level].active : LEVELS[note.level].mark)}
            style={{ left: `${box.left - 0.4}%`, top: `${box.top}%`, width: `${box.width + 0.8}%`, height: `${box.height}%` }}
          >
            {part === 0 && (
              <span className={cn("absolute top-1/2 right-full mr-0.5 grid size-4 -translate-y-1/2 place-items-center rounded-full text-[9px] leading-none font-bold text-white max-sm:size-1.5 max-sm:text-[0px]", LEVELS[note.level].dot)}>
                {note.number}
              </span>
            )}
          </button>
        ))
      })}
    </div>
  )
}

function TextView({ lines, notes, active, onSelect }: ViewProps & { lines: string[] }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-sm bg-white p-5 text-sm leading-relaxed text-neutral-900 shadow-md sm:p-7">
      {lines.map((line, index) => {
        const note = notes.get(index)
        if (!note) return line ? <p key={index} className="[overflow-wrap:anywhere]">{line}</p> : null
        return (
          <button
            key={index}
            type="button"
            data-line={index}
            aria-label={`${markLabel(note)}. ${line}`}
            aria-pressed={active === index}
            onClick={() => onSelect(index)}
            className={cn("flex cursor-pointer items-start gap-2 rounded-sm px-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring", active === index ? LEVELS[note.level].active : LEVELS[note.level].mark)}
          >
            <span className={cn("mt-1 grid size-4 shrink-0 place-items-center rounded-full text-[9px] leading-none font-bold text-white", LEVELS[note.level].dot)}>{note.number}</span>
            <span className="min-w-0 [overflow-wrap:anywhere]">{line}</span>
          </button>
        )
      })}
    </div>
  )
}

function NoteCard({ note, active, onSelect }: { note: NumberedNote; active: boolean; onSelect?: (line: number) => void }) {
  const { icon: Icon, label, text, dot } = LEVELS[note.level]
  return (
    <button
      type="button"
      data-note={onSelect ? note.line : undefined}
      aria-pressed={active}
      onClick={() => onSelect?.(note.line)}
      className={cn(
        "flex w-full gap-3 rounded-lg border p-3 text-left transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        active ? "border-foreground/40 bg-accent" : "bg-card hover:bg-accent/50",
      )}
    >
      <span className={cn("grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white", dot)}>{note.number}</span>
      <span className="flex min-w-0 flex-col gap-1">
        <span className={cn("flex items-center gap-1 text-xs font-medium", text)}>
          <Icon className="size-3.5" aria-hidden="true" /> {label}
        </span>
        <strong className="text-sm font-semibold">{note.title}</strong>
        <span className="line-clamp-2 text-xs text-muted-foreground italic [overflow-wrap:anywhere]">{note.quote}</span>
        <span className="text-sm leading-relaxed text-muted-foreground">{note.reason}</span>
        {note.fix && (
          <span className="flex items-start gap-1.5 text-sm leading-relaxed">
            <Lightbulb className="mt-1 size-3.5 shrink-0" aria-hidden="true" /> {note.fix}
          </span>
        )}
      </span>
    </button>
  )
}

export default function ResumeReviewPanel({ resume }: { resume: ResumeRow }) {
  const isPdf = Boolean(resume.file_path) && resume.file_name.toLowerCase().endsWith(".pdf")
  const [pages, setPages] = useState<ResumePage[] | null>(null)
  const [state, setState] = useState<"loading" | "pdf" | "text">(isPdf ? "loading" : "text")
  const [filter, setFilter] = useState<ReviewLevel | null>(null)
  const [active, setActive] = useState<number | null>(null)
  const viewer = useRef<HTMLDivElement>(null)
  const comments = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isPdf || !resume.file_path) return
    let cancelled = false
    let opened: PDFDocumentProxy | null = null
    loadResumePages(resume.file_path)
      .then((result) => {
        if (cancelled) return void result.pdf.destroy()
        opened = result.pdf
        setPages(result.pages)
        setState("pdf")
      })
      .catch(() => !cancelled && setState("text"))
    return () => {
      cancelled = true
      void opened?.destroy()
    }
  }, [isPdf, resume.file_path])

  const lines = useMemo(() => (pages ? pages.flatMap((page) => page.lines.map((line) => line.text)) : (resume.extracted_text ?? "").split("\n")), [pages, resume.extracted_text])
  const review = useMemo(() => {
    const result = reviewResume({ lines, targetRole: resume.target_role, missingKeywords: resume.missing_keywords ?? [] })
    return { missing: result.missing, notes: result.notes.map((note, index): NumberedNote => ({ ...note, number: index + 1 })) }
  }, [lines, resume.target_role, resume.missing_keywords])

  const shown = filter ? review.notes.filter((note) => note.level === filter) : review.notes
  const byLine = new Map(shown.map((note) => [note.line, note]))
  const activeNote = active === null ? undefined : byLine.get(active)

  /** Scrolls only inside the panel, so the page itself stays where it is. */
  const reveal = (box: HTMLDivElement | null, selector: string) => {
    const target = box?.querySelector<HTMLElement>(selector)
    if (!box || !target) return
    const offset = target.getBoundingClientRect().top - box.getBoundingClientRect().top
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    box.scrollBy({ top: offset - box.clientHeight / 3, behavior: calm ? "auto" : "smooth" })
  }
  const selectFromResume = (line: number) => {
    setActive(line)
    reveal(comments.current, `[data-note="${line}"]`)
  }
  const selectFromComment = (line: number) => {
    setActive(line)
    reveal(viewer.current, `[data-line="${line}"]`)
    // On a phone the resume is above the comments: bring it back into view.
    if (window.matchMedia("(max-width: 1023px)").matches) viewer.current?.scrollIntoView({ block: "start", behavior: "smooth" })
  }

  const firstLines = pages?.map((_, index) => pages.slice(0, index).reduce((sum, page) => sum + page.lines.length, 0)) ?? []
  // Resumes read before line breaks were kept have their whole text on one line.
  const unreadable = state === "text" && lines.filter((line) => line.trim()).length < 5

  return (
    <section className="mt-8 sm:mt-10" aria-labelledby="resume-review-title">
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm font-medium text-muted-foreground">Resume review</p>
          <h2 id="resume-review-title" className="font-heading text-xl font-semibold tracking-tight">
            Your resume, line by line
          </h2>
          <p className="text-sm text-muted-foreground">Select a highlight to see why, or a comment to find it on the page.</p>
        </div>
        {state !== "loading" && !unreadable && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter comments">
            {ORDER.map((level) => {
              const { icon: Icon, label, text } = LEVELS[level]
              const count = review.notes.filter((note) => note.level === level).length
              return (
                <button
                  key={level}
                  type="button"
                  aria-pressed={filter === level}
                  disabled={!count}
                  onClick={() => {
                    setFilter(filter === level ? null : level)
                    setActive(null)
                  }}
                  className={cn(
                    "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50 pointer-coarse:min-h-11",
                    filter === level ? "border-foreground/40 bg-accent" : "bg-card hover:bg-accent/50",
                  )}
                >
                  <Icon className={cn("size-4", text)} aria-hidden="true" /> {label} <span className="tabular-nums">{count}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {state === "loading" ? (
        <Card>
          <div role="status">
            <span className="sr-only">Opening your resume…</span>
            <Skeleton className="h-96 w-full" />
          </div>
        </Card>
      ) : unreadable ? (
        <Card>
          <p className="text-sm text-muted-foreground">This report has no line-by-line review. Analyse the resume again to get one.</p>
        </Card>
      ) : (
        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-6">
          <div className="min-w-0">
            <div ref={viewer} className="flex max-h-[70vh] scroll-mt-20 flex-col gap-4 overflow-y-auto rounded-lg border bg-muted p-3 sm:p-5 lg:h-[48rem] lg:max-h-[85vh]">
              {pages ? (
                pages.map((page, index) => (
                  <PageView
                    key={index}
                    page={page}
                    firstLine={firstLines[index]}
                    notes={byLine}
                    active={active}
                    onSelect={selectFromResume}
                    label={`Page ${index + 1} of ${pages.length} of ${resume.file_name}`}
                  />
                ))
              ) : (
                <TextView lines={lines} notes={byLine} active={active} onSelect={selectFromResume} />
              )}
            </div>
            {/* On a phone the comments are below the fold, so the selected one shows right under the resume. */}
            {activeNote && (
              <div className="mt-3 lg:hidden" aria-live="polite">
                <NoteCard note={activeNote} active />
              </div>
            )}
          </div>

          <div ref={comments} className="flex min-w-0 flex-col gap-3 lg:h-[48rem] lg:max-h-[85vh] lg:overflow-y-auto lg:pr-1">
            {review.missing.length > 0 && !filter && (
              <div className="rounded-lg border border-dashed p-3">
                <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
                  <CircleDashed className="size-4" aria-hidden="true" /> Not on your resume yet
                </p>
                <ul className="flex flex-col gap-2">
                  {review.missing.map((item) => (
                    <li key={item.title} className="text-sm leading-relaxed text-muted-foreground">
                      <strong className="font-medium text-foreground">{item.title}.</strong> {item.detail}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {shown.map((note) => (
              <NoteCard key={note.line} note={note} active={active === note.line} onSelect={selectFromComment} />
            ))}
            {!review.notes.length && <p className="text-sm text-muted-foreground">No lines to comment on. Use bullet points under Experience and Projects.</p>}
          </div>
        </div>
      )}
    </section>
  )
}
