import { useId, useState, type ReactNode, type SyntheticEvent } from "react"
import { Link } from "@/lib/router"
import { Check, ClipboardList, FileText, History, ListRestart, Mic, Plus, RotateCcw, Target, UserRound, Video, VideoOff, Volume2, X } from "lucide-react"
import type { Difficulty, InterviewType, Language, Persona, ResumeContext, SetupConfig } from "../../types"
import { TARGET_ROLES } from "@/lib/skills"
import { PERSONAS, personaInfo } from "../../services/personas"
import { FOCUS } from "../../services/focus"
import type { ReviewQuestion } from "../../services/interviewService"
import { useMediaPreview } from "../../hooks/useMediaPreview"
import { useInterviewerVoice } from "../../hooks/useInterviewerVoice"
import { useVoiceInfo } from "../../hooks/interviewerVoices"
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
  /** Low-scored questions that fit the chosen type and language. */
  review?: ReviewQuestion[]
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

export function SetupPage({ config, onChange, onStart, loading, resume, canRepeat, onRepeat, review = [] }: SetupPageProps) {
  const ids = useId()
  const media = useMediaPreview()
  const voice = useInterviewerVoice(config.persona, config.language)
  const [cameraShape, setCameraShape] = useState(16 / 9)
  const readCameraShape = (e: SyntheticEvent<HTMLVideoElement>) => {
    const { videoWidth, videoHeight } = e.currentTarget
    // A phone held upright gives a tall picture: keep that frame square so the card does not grow too long.
    if (videoWidth && videoHeight) setCameraShape(Math.max(1, videoWidth / videoHeight))
  }
  const set = (patch: Partial<SetupConfig>) => onChange({ ...config, ...patch })
  const persona = personaInfo(config.persona)
  const voiceInfo = useVoiceInfo(config.language, persona.voice.prefer)
  const isMalay = config.language === "ms-MY"
  const role = config.role.trim()
  const roleIsChip = TARGET_ROLES.includes(role)

  const strings = getInterviewStrings("en-MY")
  const added = (config.reviewQuestions ?? []).filter((text) => review.some((q) => q.question_text === text))
  const toggleReview = () => set({ reviewQuestions: added.length ? [] : review.slice(0, 2).map((q) => q.question_text) })

  const toggleSource = (source: "resume" | "jobAd") => set({ source: config.source === source ? "none" : source })

  const micStatus = media.micProblem === "denied" ? "Blocked" : media.micProblem ? "Not found" : !media.micOn ? "Off" : media.micLevel > 6 ? "Good" : "Quiet"
  const micReady = media.micOn && !media.micProblem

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

      {review.length > 0 && (
        <section aria-label={strings.reviewTitle(review.length)} className="mt-4 flex flex-col gap-3 rounded-2xl border bg-card p-4 text-card-foreground sm:mt-6 sm:p-5">
          <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--iv-selected)] text-primary" aria-hidden="true">
              <ListRestart className="size-4" />
            </span>
            <div className="min-w-0 flex-1 basis-64">
              <h2 className="text-[15px] font-semibold">{strings.reviewTitle(review.length)}</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">{strings.reviewHint}</p>
            </div>
            <Button type="button" variant={added.length ? "default" : "outline"} size="sm" className="min-h-9" onClick={toggleReview} aria-pressed={added.length > 0}>
              {added.length ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />} {added.length ? strings.reviewAdded : strings.reviewAdd}
            </Button>
          </div>
          <ul className="flex flex-col divide-y rounded-xl border">
            {review.slice(0, 3).map((q) => (
              <li key={q.question_text} className="flex items-center gap-3 px-3.5 py-2.5 text-sm">
                <span className={cn("min-w-0 flex-1 [overflow-wrap:anywhere]", added.includes(q.question_text) && "font-medium")}>
                  {added.includes(q.question_text) && <Check className="mr-1.5 inline size-3.5 text-primary" aria-hidden="true" />}
                  {q.question_text}
                </span>
                <span className="shrink-0 text-xs font-semibold text-[var(--iv-warn-fg)] tabular-nums">{strings.reviewLastScore(q.score)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-4 grid min-w-0 items-start gap-4 sm:mt-6 sm:gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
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
          <section aria-labelledby={`${ids}-check`} className="flex flex-col gap-4 rounded-2xl border bg-card p-5 text-card-foreground">
            <div className="flex items-center justify-between gap-3">
              <h2 id={`${ids}-check`} className="text-base font-semibold">
                Camera & mic check
              </h2>
              <span
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
                  micReady ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-muted text-muted-foreground",
                )}
              >
                <span aria-hidden="true" className={cn("size-1.5 rounded-full", micReady ? "bg-emerald-500" : "bg-muted-foreground")} />
                {micReady ? "Ready" : "Not tested"}
              </span>
            </div>

            {/* The frame takes the shape of the camera picture, so nothing is cut off. */}
            <div
              className="relative flex items-center justify-center overflow-hidden rounded-xl bg-[var(--iv-panel)]"
              style={{ aspectRatio: media.cameraOn ? cameraShape : 16 / 9 }}
            >
              <video
                ref={media.setVideoElement}
                autoPlay
                playsInline
                muted
                onResize={readCameraShape}
                onLoadedMetadata={readCameraShape}
                className={cn("absolute inset-0 size-full -scale-x-100 object-contain", media.cameraOn ? "block" : "hidden")}
              />
              {media.cameraOn && (
                <svg viewBox="0 0 160 90" className="pointer-events-none absolute inset-0 size-full" aria-hidden="true">
                  <ellipse cx="80" cy="45" rx="23" ry="31" fill="none" stroke="white" strokeOpacity="0.85" strokeWidth="2" strokeDasharray="6 6" vectorEffect="non-scaling-stroke" />
                </svg>
              )}
              {!media.cameraOn && <UserRound className="size-10 text-[#8a9099]" aria-hidden="true" />}
              <span className="absolute top-2.5 left-2.5 rounded-full bg-black/55 px-2 py-0.5 text-xs text-white">Preview · never recorded</span>
              {media.micOn && (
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
            {media.cameraOn && (
              <p className="text-xs leading-relaxed text-muted-foreground">Keep your face inside the outline. Move back a little if it is too close.</p>
            )}
            {media.cameraProblem && (
              <p className="text-sm text-[var(--iv-warn-fg)]">
                {media.cameraProblem === "denied" ? "Camera access was blocked. You can still practise without it." : "No camera found. You can still practise without it."}
              </p>
            )}

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Microphone</span>
                <span className="font-semibold">{micStatus}</span>
              </div>
              <div
                className="h-1.5 overflow-hidden rounded-full bg-muted"
                role="meter"
                aria-label="Microphone level"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={media.micLevel}
              >
                <div className="h-full rounded-full bg-emerald-500 transition-[width] duration-75" style={{ width: `${media.micLevel}%` }} />
              </div>
            </div>
            {media.micProblem === "denied" && (
              <p className="text-sm text-[var(--iv-warn-fg)]">The browser blocked the microphone. Allow it from the lock icon in the address bar, or type your answers.</p>
            )}

            <div className="grid grid-cols-2 gap-2 [&>*:only-child]:col-span-2">
              {!media.micOn && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto min-h-11 min-w-0 whitespace-normal px-2 leading-tight"
                  onClick={() => {
                    void media.startMic()
                    void media.setCameraOn(true)
                  }}
                >
                  <Mic aria-hidden="true" /> Test camera and mic
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                className="h-auto min-h-11 min-w-0 whitespace-normal px-2 leading-tight"
                onClick={() => (voice.speaking ? voice.cancel() : void voice.speak(isMalay ? persona.greeting.ms : persona.greeting.en))}
                disabled={!voiceInfo.supported}
              >
                <Volume2 aria-hidden="true" /> {voice.speaking ? "Stop" : `Hear ${persona.name}`}
              </Button>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground" aria-live="polite">
              {!voiceInfo.supported
                ? "This browser cannot read questions aloud. They are shown on screen instead."
                : !voiceInfo.name
                  ? voiceInfo.loaded
                    ? "No voice for this language was found in this browser. Questions are shown on screen; Microsoft Edge can read them aloud."
                    : "Loading voices…"
                  : isMalay && !voiceInfo.matchesLanguage
                    ? `This browser has no Malay voice, so questions are read with ${voiceInfo.name}. Open NextHire in Microsoft Edge for a natural Malay voice.`
                    : `Questions are read aloud with ${voiceInfo.name}. Headphones help so ${persona.name}'s voice isn't picked up by your mic.`}
            </p>

            <div className="flex flex-col gap-2">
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
