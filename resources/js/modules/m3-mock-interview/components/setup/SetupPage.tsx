import { useEffect, useId, useRef, useState, type ReactNode, type SyntheticEvent } from "react"
import { Link } from "@/lib/router"
import { Check, ClipboardList, FileText, History, Mic, RotateCcw, Target, UserRound, Video, VideoOff, Volume2, X } from "lucide-react"
import type { Difficulty, InterviewType, Language, Persona, ResumeContext, SetupConfig } from "../../types"
import { TARGET_ROLES } from "@/lib/skills"
import { PERSONAS, personaInfo } from "../../services/personas"
import { FOCUS } from "../../services/focus"
import { useMediaPreview } from "../../hooks/useMediaPreview"
import { useInterviewerVoice } from "../../hooks/useInterviewerVoice"
import { InterviewerAvatar } from "../avatar/InterviewerAvatar"
import { ChoiceGroup, SegmentedToggle } from "../shared/Choice"
import { Button } from "@/components/shadcn/button"
import { Textarea } from "@/components/shadcn/textarea"
import { cn } from "@/lib/utils"
import { PageIntro } from "@/components/ui"
import { getInterviewStrings } from "../../i18n/interviewStrings"
import { FlowBar } from "../room/RoomParts"

interface SetupPageProps {
  config: SetupConfig
  onChange: (next: SetupConfig) => void
  /** cameraOn: whether the user switched the camera preview on, so the room can keep it on. */
  onStart: (options: { cameraOn: boolean }) => void
  loading?: boolean
  /** undefined while loading, null when the user has no analysed resume */
  resume: ResumeContext | null | undefined
  canRepeat: boolean
  onRepeat: () => void
}

const TYPES: { id: InterviewType; label: string; desc: string }[] = [
  { id: "hr", label: "HR", desc: "Motivation, salary, why this company" },
  { id: "behavioral", label: "Behavioural", desc: "Past situations, told with STAR" },
  { id: "technical", label: "Technical", desc: "Skills for the role, like SQL" },
]
const TYPE_IDS = TYPES.map((t) => t.id)
const DIFFICULTIES: Difficulty[] = ["Easy", "Medium", "Hard"]
const COUNTS = ["1", "3", "5"] as const
const LANGUAGES = ["en-MY", "ms-MY"] as const

const focusRing = "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:border-ring"

function SectionCard({ step, title, optional, children }: { step: number; title: string; optional?: boolean; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-4 rounded-2xl border bg-card p-5 text-card-foreground sm:p-6">
      <h2 id={id} className="flex flex-wrap items-center gap-2.5 text-base font-semibold sm:text-[17px]">
        <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-[13px] text-primary-foreground">
          {step}
        </span>
        {title}
        {optional && <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">Optional</span>}
      </h2>
      {children}
    </section>
  )
}

const STATUS_TONE: Record<string, string> = {
  Good: "text-emerald-700 dark:text-emerald-300",
  Blocked: "text-[var(--iv-warn-fg)]",
  "Not found": "text-[var(--iv-warn-fg)]",
}

/** One line of the ready check: what is checked, its state (or a button), and help only when something is wrong. */
function CheckRow({
  icon,
  label,
  status,
  meter,
  action,
  children,
}: {
  icon: ReactNode
  label: string
  status?: string
  meter?: ReactNode
  action?: ReactNode
  children?: ReactNode
}) {
  const help = Array.isArray(children) ? children.some(Boolean) : Boolean(children)
  return (
    <li className="py-2.5 first:pt-0 last:pb-0">
      <div className="flex min-h-7 items-center gap-2.5">
        <span className="text-muted-foreground [&>svg]:size-4" aria-hidden="true">
          {icon}
        </span>
        <span className="min-w-0 truncate">{label}</span>
        <span className="flex min-w-0 flex-1 items-center">{meter}</span>
        {status && (
          <span className={cn("flex shrink-0 items-center gap-1 text-xs font-semibold", STATUS_TONE[status] ?? "text-muted-foreground")}>
            {status === "Good" && <Check className="size-3.5" aria-hidden="true" />}
            {status}
          </span>
        )}
        {action}
      </div>
      {help && (
        <p className="mt-1 text-xs leading-relaxed text-[var(--iv-warn-fg)]" role="status">
          {children}
        </p>
      )}
    </li>
  )
}

export function SetupPage({ config, onChange, onStart, loading, resume, canRepeat, onRepeat }: SetupPageProps) {
  const ids = useId()
  const media = useMediaPreview()
  const voice = useInterviewerVoice(config.persona, config.language)
  const [upright, setUpright] = useState(false)
  const readCameraPicture = (e: SyntheticEvent<HTMLVideoElement>) => {
    const { videoWidth, videoHeight } = e.currentTarget
    // Wide pictures fill the 4:3 frame; a phone held upright is shown whole, or too much would be cut off.
    if (videoWidth && videoHeight) setUpright(videoHeight > videoWidth)
  }
  const set = (patch: Partial<SetupConfig>) => onChange({ ...config, ...patch })
  const persona = personaInfo(config.persona)
  const isMalay = config.language === "ms-MY"
  const role = config.role.trim()
  const roleIsChip = TARGET_ROLES.includes(role)

  const toggleSource = (source: "resume" | "jobAd") => set({ source: config.source === source ? "none" : source })

  const micStatus = media.micProblem === "denied" ? "Blocked" : media.micProblem ? "Not found" : !media.micOn ? "Off" : media.micLevel > 6 ? "Good" : "Quiet"
  const testDevices = () => {
    void media.startMic()
    void media.setCameraOn(true)
  }
  const cameraStatus = media.cameraProblem === "denied" ? "Blocked" : media.cameraProblem ? "Not found" : media.cameraOn ? "Good" : "Off"
  const micReady = media.micOn && !media.micProblem
  const readyCount = Number(media.cameraOn) + Number(micReady)

  // Next to the steps, the ready check ends level with "Who interviews you?", so its start button lines up with that box.
  const interviewerRef = useRef<HTMLDivElement>(null)
  const [checkHeight, setCheckHeight] = useState<number>()
  useEffect(() => {
    const box = interviewerRef.current
    const steps = box?.parentElement
    if (!box || !steps) return
    const measure = () => {
      const height = box.getBoundingClientRect().bottom - steps.getBoundingClientRect().top
      const beside = window.matchMedia("(min-width: 64rem)").matches
      // The card sticks below the 80px top bar: never stretch it so far that the button leaves the screen.
      setCheckHeight(beside && height <= window.innerHeight - 96 ? Math.round(height) : undefined)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(steps)
    window.addEventListener("resize", measure)
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", measure)
    }
  }, [])

  return (
    <div className="interview-theme flex w-full min-w-0 flex-col">
      <PageIntro
        title="New mock interview"
        description="Pick the interview type and interviewer, check your camera and mic, then answer every question before you see your feedback."
        action={
          <>
            <Button type="button" variant="outline" className="pointer-coarse:min-h-11" onClick={onRepeat} disabled={!canRepeat}>
              <RotateCcw aria-hidden="true" /> Repeat last setup
            </Button>
            <Button asChild variant="outline" className="pointer-coarse:min-h-11">
              <Link to="/interview/history">
                <History aria-hidden="true" /> Past sessions
              </Link>
            </Button>
          </>
        }
      />

      <FlowBar step="setup" s={getInterviewStrings("en-MY")} />

      {config.focus && (
        <section
          aria-label="Focus practice"
          className="mt-4 flex flex-wrap items-start gap-x-4 gap-y-3 rounded-2xl border border-primary/30 bg-[var(--iv-selected)] p-4 sm:mt-6 sm:p-5"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground" aria-hidden="true">
            <Target className="size-4" />
          </span>
          <div className="min-w-0 flex-1 basis-64">
            <h2 className="text-[15px] font-semibold">
              Focus practice: {FOCUS[config.focus].label}
              {typeof config.focusBaseline === "number" && (
                <span className="font-normal text-muted-foreground"> · now {config.focusBaseline.toFixed(1)}/10</span>
              )}
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              3 questions. {FOCUS[config.focus].plan} You can still change anything below.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" className="min-h-9" onClick={() => set({ focus: null, focusBaseline: null })}>
            <X aria-hidden="true" /> Clear focus
          </Button>
        </section>
      )}

      <div className="mt-4 grid min-w-0 items-start gap-4 sm:mt-6 sm:gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)] 2xl:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <div className="flex min-w-0 flex-col gap-4 sm:gap-6">
          {/* 1. Job */}
          <SectionCard step={1} title="Which job are you practising for?" optional>
            <div role="group" aria-label="Common roles" className="flex flex-wrap gap-2">
              {TARGET_ROLES.map((chip) => {
                const selected = role === chip
                return (
                  <button
                    key={chip}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => set({ role: selected ? "" : chip })}
                    className={cn(
                      "min-h-11 rounded-full border px-4 text-sm transition-colors hover:bg-accent/60",
                      focusRing,
                      selected ? "border-2 border-primary bg-[var(--iv-selected)] font-semibold text-primary" : "bg-card font-medium",
                    )}
                  >
                    {chip}
                  </button>
                )
              })}
            </div>

            {/* BUANGG JAPP
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${ids}-role`} className="text-sm text-muted-foreground">
                Or type your own
              </label>
              <input
                id={`${ids}-role`}
                value={roleIsChip ? "" : config.role}
                maxLength={80}
                onChange={(e) => set({ role: e.target.value })}
                placeholder="e.g. Junior QA Engineer. Leave empty for general questions"
                className={cn(
                  "h-12 w-full min-w-0 rounded-lg border bg-background px-3.5 text-[15px] font-medium placeholder:font-normal placeholder:text-muted-foreground",
                  focusRing,
                )}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {resume === undefined ? (
                <div className="flex min-h-20 items-center gap-3 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                  <FileText className="size-5 shrink-0" aria-hidden="true" /> Checking for your resume…
                </div>
              ) : resume ? (
                <button
                  type="button"
                  aria-pressed={config.source === "resume"}
                  onClick={() => toggleSource("resume")}
                  className={cn(
                    "flex min-w-0 items-start gap-3 rounded-xl border p-4 text-left transition-colors hover:bg-accent/60",
                    focusRing,
                    config.source === "resume" ? "border-2 border-primary bg-[var(--iv-selected)]" : "bg-card",
                  )}
                >
                  <FileText className={cn("mt-0.5 size-5 shrink-0", config.source === "resume" ? "text-primary" : "text-muted-foreground")} aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">Use my resume</span>
                    <span className="mt-0.5 block text-sm text-muted-foreground [overflow-wrap:anywhere]">
                      Questions about your own skills. {resume.fileName}, score {Math.round(resume.score)}
                    </span>
                  </span>
                </button>
              ) : (
                <div aria-disabled="true" className="flex min-w-0 items-start gap-3 rounded-xl border border-dashed p-4">
                  <FileText className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="min-w-0 text-sm">
                    <span className="block font-semibold text-muted-foreground">Use my resume</span>
                    <span className="mt-0.5 block text-muted-foreground">
                      No analysed resume yet.{" "}
                      <Link to="/resume" className="font-medium text-primary underline underline-offset-4">
                        Upload one
                      </Link>
                    </span>
                  </span>
                </div>
              )}

              <button
                type="button"
                aria-pressed={config.source === "jobAd"}
                aria-expanded={config.source === "jobAd"}
                aria-controls={`${ids}-jobad`}
                onClick={() => toggleSource("jobAd")}
                className={cn(
                  "flex min-w-0 items-start gap-3 rounded-xl border p-4 text-left transition-colors hover:bg-accent/60",
                  focusRing,
                  config.source === "jobAd" ? "border-2 border-primary bg-[var(--iv-selected)]" : "bg-card",
                )}
              >
                <ClipboardList className={cn("mt-0.5 size-5 shrink-0", config.source === "jobAd" ? "text-primary" : "text-muted-foreground")} aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">Paste a job ad</span>
                  <span className="mt-0.5 block text-sm text-muted-foreground">Questions match what the company asks for</span>
                </span>
              </button>
            </div>

            {config.source === "jobAd" && (
              <div id={`${ids}-jobad`} className="flex flex-col gap-1.5">
                <label htmlFor={`${ids}-jobad-text`} className="text-sm font-medium">
                  Job ad text
                </label>
                <Textarea
                  id={`${ids}-jobad-text`}
                  value={config.jobAdText}
                  maxLength={5000}
                  onChange={(e) => set({ jobAdText: e.target.value })}
                  placeholder="Paste the requirements or the whole job ad"
                  className="min-h-28 bg-background"
                />
                <p className="text-xs text-muted-foreground">Used only to pick questions for this session. It is not saved.</p>
              </div>
            )}

            <p className="text-xs text-muted-foreground">
              Everything here is optional. With nothing picked, you get general questions for the interview type you choose below.
            </p>
          */}
          
          </SectionCard>
          {/* 2. Type */}
          <SectionCard step={2} title="What kind of interview?">
            <ChoiceGroup
              label="Interview type"
              value={config.type}
              options={TYPE_IDS}
              onChange={(type) => set({ type })}
              className="grid gap-3 sm:grid-cols-3"
              optionClassName="p-4"
              renderOption={(id) => {
                const item = TYPES.find((t) => t.id === id)!
                return (
                  <>
                    <span className="block text-[15px] font-semibold">{item.label}</span>
                    <span className="mt-1 block text-sm text-muted-foreground">{item.desc}</span>
                  </>
                )
              }}
            />
          </SectionCard>

          {/* 3. Interviewer */}
          <div ref={interviewerRef}>
            <SectionCard step={3} title="Who interviews you?">
              <ChoiceGroup
                label="Interviewer"
                value={config.persona}
                options={PERSONAS.map((p) => p.id) as Persona[]}
                onChange={(persona) => set({ persona })}
                className="grid gap-3 sm:grid-cols-3"
                optionClassName="flex flex-row items-center gap-3 p-4 sm:flex-col sm:text-center"
                renderOption={(id) => {
                  const info = personaInfo(id)
                  return (
                    <>
                      <InterviewerAvatar persona={id} state="idle" size={72} decorative className="shrink-0" />
                      <span className="min-w-0">
                        <span className="block text-[15px] font-semibold">{info.name}</span>
                        <span className="mt-0.5 block text-sm text-muted-foreground">{info.blurb.en}</span>
                      </span>
                    </>
                  )
                }}
              />
            </SectionCard>
          </div>

          {/* 4. Settings */}
          <SectionCard step={4} title="Settings">
            <div className="grid gap-5 sm:grid-cols-[1.25fr_0.8fr_1.3fr] sm:gap-4">
              <SegmentedToggle label="Difficulty" value={config.difficulty} options={DIFFICULTIES} onChange={(difficulty) => set({ difficulty })} />
              <SegmentedToggle
                label="Questions"
                value={String(config.questionCount) as (typeof COUNTS)[number]}
                options={COUNTS}
                onChange={(count) => set({ questionCount: Number(count) })}
              />
              <SegmentedToggle
                label="Language"
                value={(config.language === "ms-MY" ? "ms-MY" : "en-MY") as (typeof LANGUAGES)[number]}
                options={LANGUAGES}
                onChange={(language) => set({ language: language as Language })}
                format={(v) => (v === "ms-MY" ? "Bahasa Melayu" : "English")}
              />
            </div>
          </SectionCard>
        </div>

        {/* Camera check and session summary */}
        <aside className="flex min-w-0 flex-col gap-4 sm:gap-6 lg:sticky lg:top-20">
          <section
            aria-labelledby={`${ids}-check`}
            style={{ minHeight: checkHeight }}
            className="flex flex-col gap-4 rounded-2xl border bg-card p-5 text-card-foreground sm:pb-6"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 id={`${ids}-check`} className="text-base font-semibold">
                Ready check
              </h2>
              <span
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
                  readyCount === 2 ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-muted text-muted-foreground",
                )}
              >
                <span aria-hidden="true" className={cn("size-1.5 rounded-full", readyCount === 2 ? "bg-emerald-500" : "bg-muted-foreground")} />
                {readyCount === 2 ? "Ready" : `${readyCount} of 2 ready`}
              </span>
            </div>

            {/* Always 4:3, so the card keeps its size with the camera on or off and with any camera. */}
            <div
              className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl bg-[var(--iv-panel)]"
            >
              <video
                ref={media.setVideoElement}
                autoPlay
                playsInline
                muted
                onResize={readCameraPicture}
                onLoadedMetadata={readCameraPicture}
                className={cn("absolute inset-0 size-full -scale-x-100", upright ? "object-contain" : "object-cover", media.cameraOn ? "block" : "hidden")}
              />
              {media.cameraOn && (
                <svg viewBox="0 0 160 90" className="pointer-events-none absolute inset-0 size-full" aria-hidden="true">
                  <ellipse cx="80" cy="45" rx="23" ry="31" fill="none" stroke="white" strokeOpacity="0.85" strokeWidth="2" strokeDasharray="6 6" vectorEffect="non-scaling-stroke" />
                </svg>
              )}
              {!media.cameraOn && (
                <div className="flex flex-col items-center gap-2.5">
                  {media.micOn ? (
                    <UserRound className="size-10 text-[#8a9099]" aria-hidden="true" />
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={testDevices}
                        className="flex min-h-10 items-center gap-2 rounded-full bg-white px-4 text-sm font-medium whitespace-nowrap text-[#16181d] outline-none hover:bg-white/90 focus-visible:ring-[3px] focus-visible:ring-white/60"
                      >
                        <Video className="size-4" aria-hidden="true" /> Test camera & mic
                      </button>
                      <span className="text-xs text-white/70">Never recorded</span>
                    </>
                  )}
                </div>
              )}
              {media.cameraOn && <span className="absolute top-2.5 left-2.5 rounded-full bg-black/55 px-2 py-0.5 text-xs text-white">Never recorded</span>}
              {(media.micOn || media.cameraOn) && (
                <button
                  type="button"
                  onClick={() => void media.setCameraOn(!media.cameraOn)}
                  aria-pressed={media.cameraOn}
                  aria-label={media.cameraOn ? "Turn camera off" : "Turn camera on"}
                  className="absolute right-2.5 bottom-2.5 grid size-10 place-items-center rounded-full bg-black/55 text-white outline-none hover:bg-black/70 focus-visible:ring-[3px] focus-visible:ring-white/60"
                >
                  {media.cameraOn ? <VideoOff className="size-4" /> : <Video className="size-4" />}
                </button>
              )}
            </div>
            <p className="min-h-[2lh] text-xs leading-relaxed text-muted-foreground">
              {media.cameraOn
                ? "Keep your face inside the outline. Move back a little if it is too close."
                : "Turn the camera on to check your picture. You can also practise without it."}
            </p>

            <ul className="flex flex-col divide-y text-sm">
              <CheckRow icon={<Video />} label="Camera" status={cameraStatus}>
                {media.cameraProblem &&
                  (media.cameraProblem === "denied"
                    ? "Allow it from the lock icon in the address bar. You can still practise without it."
                    : "No camera found. You can still practise without it.")}
              </CheckRow>
              <CheckRow
                icon={<Mic />}
                label="Microphone"
                status={micStatus}
                meter={
                  media.micOn && (
                    <span
                      className="h-1.5 w-full max-w-24 overflow-hidden rounded-full bg-muted"
                      role="meter"
                      aria-label="Microphone level"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={media.micLevel}
                    >
                      <span className="block h-full rounded-full bg-emerald-500 transition-[width] duration-75" style={{ width: `${media.micLevel}%` }} />
                    </span>
                  )
                }
              >
                {media.micProblem &&
                  (media.micProblem === "denied" ? "Allow it from the lock icon in the address bar, or type your answers." : "No microphone found. You can type your answers.")}
                {/* The test button in the box is gone once the picture shows, so the retry sits here. */}
                {media.cameraOn && media.micProblem && (
                  <button type="button" onClick={() => void media.startMic()} className="ml-1 font-semibold text-primary underline underline-offset-2">
                    Test again
                  </button>
                )}
              </CheckRow>
              <CheckRow
                icon={<Volume2 />}
                label={`${persona.name}'s voice`}
                action={
                  voice.supported && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-9 rounded-full px-4 pointer-coarse:min-h-11"
                      aria-label={voice.speaking ? "Stop" : `Hear ${persona.name}`}
                      onClick={() => (voice.speaking ? voice.cancel() : void voice.speak(isMalay ? persona.greeting.ms : persona.greeting.en))}
                    >
                      {voice.speaking ? "Stop" : "Play"}
                    </Button>
                  )
                }
              >
                {!voice.supported && "This browser cannot read questions aloud. They are shown on screen instead."}
              </CheckRow>
            </ul>

            <div className="mt-auto flex flex-col gap-2">
              <p className="text-center text-xs text-muted-foreground">
                {TYPES.find((t) => t.id === config.type)?.label} · {config.questionCount} {config.questionCount === 1 ? "question" : "questions"} · {isMalay ? "Bahasa Melayu" : "English"}
              </p>
              <Button
                type="button"
                size="lg"
                className="min-h-12 text-[15px] font-semibold"
                onClick={() => {
                  const cameraOn = media.cameraOn
                  media.stopMic()
                  voice.cancel()
                  onStart({ cameraOn })
                }}
                disabled={loading || (config.source === "jobAd" && !config.jobAdText.trim())}
              >
                <Video aria-hidden="true" /> {loading ? "Preparing…" : "Start interview"}
              </Button>
              {config.source === "jobAd" && !config.jobAdText.trim() && (
                <p className="text-sm text-[var(--iv-warn-fg)]">Paste the job ad, or turn off "Paste a job ad", to start.</p>
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  )
}
