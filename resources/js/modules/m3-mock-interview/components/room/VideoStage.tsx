import { useLayoutEffect, useRef, useState, type SyntheticEvent } from "react"
import { Eye, EyeOff, Lightbulb, MicOff, Pause, PhoneOff, Play, RotateCcw, UserRound, Video, VideoOff, Volume2 } from "lucide-react"
import type { Persona } from "../../types"
import type { InterviewStrings } from "../../i18n/interviewStrings"
import { personaInfo } from "../../services/personas"
import { AvatarStatusIndicator, type AvatarState } from "../avatar/InterviewerAvatar"
import { InterviewerVideo } from "../avatar/InterviewerVideo"
import { LENGTH_BANDS } from "./AnswerGuide"
import { InterviewerWave, VoiceMeter } from "./VoiceMeter"
import { cn } from "@/lib/utils"

const control =
  "grid size-11 place-items-center rounded-full text-white outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-white/60 disabled:opacity-40"

/** 75 → "1:15" */
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`

const SUBTITLE_WORDS = 12
const NEWEST_WORDS = 4

/** One quiet line with the last words heard, as wide as the voice wave under it. The full text is in the answer card. */
function Subtitle({ text, empty }: { text: string; empty: string }) {
  const line = useRef<HTMLParagraphElement>(null)
  const [cut, setCut] = useState(false)
  const shown = text.trim().split(/\s+/).filter(Boolean).slice(-SUBTITLE_WORDS)
  const older = shown.slice(0, -NEWEST_WORDS).join(" ")
  useLayoutEffect(() => {
    const el = line.current
    if (el) setCut((el.firstElementChild as HTMLElement).offsetWidth > el.clientWidth)
  }, [text, empty])
  return (
    // Right-to-left box around left-to-right text: when the line is too long, the oldest words are cut, not the newest.
    // The cut edge fades out instead of slicing a letter.
    <p
      ref={line}
      aria-hidden="true"
      className={cn(
        "w-0 min-w-full overflow-hidden text-left text-sm whitespace-nowrap text-[var(--iv-panel-muted)] [direction:rtl] @3xl:text-[15px]",
        cut && "[mask-image:linear-gradient(to_right,transparent,#000_32px)]",
      )}
    >
      <span className="inline-block [direction:ltr]">
        {shown.length === 0 ? (
          empty
        ) : (
          <>
            {older && <span className="text-[var(--iv-panel-dim)]">{older} </span>}
            {shown.slice(-NEWEST_WORDS).join(" ")}
          </>
        )}
      </span>
    </p>
  )
}

/**
 * Speak mode: your camera on the left (always 4:3) with the call buttons on it; the interviewer, the question,
 * live help and your voice on the right. Stacks (interviewer and question first) when the stage is narrow.
 */
export function VideoStage({
  s,
  persona,
  state,
  mouthOpen,
  questionLabel,
  questionText,
  tip,
  guide,
  spoken,
  seconds,
  asking,
  recording,
  paused,
  getVoiceStream,
  setVideoElement,
  cameraOn,
  eyeContact = null,
  onCameraToggle,
  onMicToggle,
  onRepeat,
  onAnswerNow,
  onEnd,
}: {
  s: InterviewStrings
  persona: Persona
  state: AvatarState
  mouthOpen?: number | null
  questionLabel: string
  questionText: string
  tip?: string | null
  /** The one thing to do next. */
  guide: string
  /** Everything heard so far, including words still being recognised. */
  spoken: string
  /** Answer time so far. */
  seconds: number
  /** The interviewer is still reading the question. */
  asking: boolean
  recording: boolean
  paused: boolean
  getVoiceStream: () => MediaStream | null
  setVideoElement: (el: HTMLVideoElement | null) => void
  cameraOn: boolean
  /** Live eye-contact reading from face tracking; null hides the badge. */
  eyeContact?: boolean | null
  onCameraToggle: () => void
  onMicToggle: () => void
  onRepeat: () => void
  onAnswerNow: () => void
  onEnd: () => void
}) {
  const info = personaInfo(persona)
  const [silent, setSilent] = useState(false)
  const [upright, setUpright] = useState(false)
  const readCameraPicture = (e: SyntheticEvent<HTMLVideoElement>) => {
    const { videoWidth, videoHeight } = e.currentTarget
    // Wide pictures fill the 4:3 frame; a phone held upright is shown whole, or too much would be cut off.
    if (videoWidth && videoHeight) setUpright(videoHeight > videoWidth)
  }

  return (
    <section aria-label={s.interviewerRegion} className="@container overflow-hidden rounded-2xl bg-[var(--iv-panel)] p-3 text-[var(--iv-panel-fg)] sm:p-4">
      <div className="grid gap-4 @lg:grid-cols-2 @3xl:gap-5">
        {/* Interviewer and question */}
        <div className="flex min-w-0 flex-col gap-4 @lg:order-last @3xl:gap-5">
          <div className="relative flex h-[104px] items-stretch gap-4 overflow-hidden rounded-xl bg-white/10 @lg:h-[120px] @3xl:h-[164px] @3xl:gap-6">
            <InterviewerVideo
              persona={persona}
              state={state}
              mouthOpen={mouthOpen}
              avatarSize={164}
              avatarClassName="h-full w-auto shrink-0"
              plain
              className="w-[112px] shrink-0 overflow-hidden @lg:w-[132px] @3xl:w-[184px]"
            />
            {state === "speaking" && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-[112px] rounded-l-xl ring-[3px] ring-[var(--iv-meter)] ring-inset @lg:w-[132px] @3xl:w-[184px]" />}
            <div className="flex min-w-0 flex-col justify-center gap-1 pr-3">
              <p className="truncate text-base font-semibold @3xl:text-xl">{info.name}</p>
              <p className="text-xs text-[var(--iv-panel-muted)] @3xl:text-[15px]" aria-live="polite">
                {s.aiInterviewer} · {s.status[state]}
              </p>
              <InterviewerWave active={state === "speaking"} />
            </div>
          </div>
          <div className="flex flex-1 flex-col justify-center gap-2">
            <p className="text-xs font-medium text-[var(--iv-panel-muted)] @3xl:text-sm">{questionLabel}</p>
            <h2 className="font-heading text-lg leading-snug font-semibold [overflow-wrap:anywhere] @3xl:text-[26px] @3xl:leading-tight">{questionText}</h2>
            {tip && <p className="text-xs leading-relaxed text-[var(--iv-panel-muted)] @3xl:text-sm">{tip}</p>}
            <p aria-live="polite" className={cn("mt-1 flex items-start gap-2 text-sm leading-relaxed font-medium @3xl:text-base", silent ? "text-[var(--iv-alert)]" : "text-[var(--iv-guide)]")}>
              {silent ? <MicOff className="mt-1 size-4 shrink-0" aria-hidden="true" /> : <Lightbulb className="mt-1 size-4 shrink-0" aria-hidden="true" />}
              <span>
                <span className="sr-only">{s.guideLabel}: </span>
                {silent ? s.coachSilent : guide}
              </span>
            </p>
          </div>
          <div className="flex items-end justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-1.5">
              <Subtitle text={spoken} empty={s.subtitleEmpty} />
              <VoiceMeter active={recording} getStream={getVoiceStream} onSilent={setSilent} />
            </div>
            <p className="shrink-0 pb-1.5 text-xs text-[var(--iv-panel-muted)] tabular-nums @3xl:text-sm" role="img" aria-label={s.timerLabel(seconds)}>
              <span className="text-[var(--iv-panel-fg)]">{clock(seconds)}</span> / {clock(LENGTH_BANDS.speak.max)}
            </p>
          </div>
        </div>

        {/* Your camera, with the call buttons on it */}
        <div
          className="relative flex aspect-[4/3] min-h-52 w-full items-center justify-center self-center overflow-hidden rounded-xl bg-[#2a2d33]"
        >
          <video
            ref={setVideoElement}
            autoPlay
            playsInline
            muted
            onResize={readCameraPicture}
            onLoadedMetadata={readCameraPicture}
            className={cn("absolute inset-0 size-full -scale-x-100", upright ? "object-contain" : "object-cover", !cameraOn && "hidden")}
          />
          {!cameraOn && <UserRound className="size-16 text-[#8a9099]" aria-hidden="true" />}

          <div className="absolute inset-x-2.5 top-2.5 flex flex-wrap items-start justify-between gap-1.5 text-xs text-white">
            {cameraOn && eyeContact !== null && (
              <span className={cn("flex items-center gap-1 rounded-full px-2.5 py-1 font-medium", eyeContact ? "bg-[#1e7a4a]" : "bg-[#9a5b00]")}>
                {eyeContact ? <Eye className="size-3.5 shrink-0" aria-hidden="true" /> : <EyeOff className="size-3.5 shrink-0" aria-hidden="true" />}
                {eyeContact ? s.eyeContactGood : s.eyeContactLook}
              </span>
            )}
            <span className="ml-auto rounded-full bg-black/65 px-2.5 py-1">{s.selfView}</span>
          </div>

          <div className="absolute inset-x-2 bottom-3 flex flex-wrap items-center justify-center gap-2 @3xl:gap-2.5">
            {asking ? (
              <button
                type="button"
                onClick={onAnswerNow}
                className="min-h-11 rounded-full bg-[var(--iv-bubble)] px-3.5 text-sm @3xl:px-5 font-semibold whitespace-nowrap text-[var(--iv-bubble-fg)] outline-none hover:bg-white focus-visible:ring-[3px] focus-visible:ring-white/60"
              >
                {s.startAnswering}
              </button>
            ) : (
              <button
                type="button"
                onClick={onMicToggle}
                aria-pressed={paused}
                aria-label={paused ? s.resume : s.pause}
                title={paused ? s.resume : s.pause}
                className={cn(control, paused ? "bg-white text-[#16181d]" : "bg-black/65 hover:bg-black/80")}
              >
                {paused ? <Play className="size-5" /> : <Pause className="size-5" />}
              </button>
            )}
            <button
              type="button"
              onClick={onCameraToggle}
              aria-pressed={cameraOn}
              aria-label={cameraOn ? s.cameraOff : s.cameraOn}
              title={cameraOn ? s.cameraOff : s.cameraOn}
              className={cn(control, "bg-black/65 hover:bg-black/80")}
            >
              {cameraOn ? <Video className="size-5" /> : <VideoOff className="size-5" />}
            </button>
            <button type="button" onClick={onRepeat} aria-label={s.repeatQuestion} title={s.repeatQuestion} className={cn(control, "bg-black/65 hover:bg-black/80")}>
              <RotateCcw className="size-5" />
            </button>
            <button type="button" onClick={onEnd} aria-label={s.endInterview} title={s.endInterview} className={cn(control, "bg-red-600 hover:bg-red-700")}>
              <PhoneOff className="size-5" />
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}

/** Type and Upload modes: no camera, just the interviewer and the question. */
export function QuestionCard({
  s,
  persona,
  state,
  questionLabel,
  questionText,
  tip,
  onRepeat,
}: {
  s: InterviewStrings
  persona: Persona
  state: AvatarState
  questionLabel: string
  questionText: string
  tip?: string | null
  onRepeat: () => void
}) {
  const info = personaInfo(persona)
  return (
    <section
      aria-label={s.interviewerRegion}
      className="flex flex-col gap-4 rounded-2xl bg-[var(--iv-panel)] p-4 text-[var(--iv-panel-fg)] sm:flex-row sm:items-center sm:gap-5 sm:p-5"
    >
      <div className="flex shrink-0 items-center gap-3 sm:w-28 sm:flex-col sm:gap-1.5 sm:text-center">
        <InterviewerVideo persona={persona} state={state} avatarSize={64} avatarClassName="max-sm:size-12" className="size-12 rounded-full bg-transparent sm:size-16" />
        <div className="min-w-0">
          <p className="text-sm font-semibold">{info.name}</p>
          <p className="flex items-center gap-1.5 text-xs text-[var(--iv-panel-muted)] sm:justify-center">
            <AvatarStatusIndicator state={state} />
            {state === "idle" ? s.waitingForYou : s.status[state]}
          </p>
        </div>
      </div>
      <div className="min-w-0 flex-1 rounded-xl bg-[var(--iv-bubble)] px-4 py-3 text-[var(--iv-bubble-fg)] sm:px-5 sm:py-4">
        <div className="mb-1 flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[var(--iv-bubble-fg)]">{questionLabel}</p>
          <button
            type="button"
            onClick={onRepeat}
            className="flex min-h-8 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-[var(--iv-bubble-fg)] outline-none hover:bg-black/5 focus-visible:ring-2 focus-visible:ring-[var(--iv-bubble-fg)]"
          >
            <Volume2 className="size-3.5" aria-hidden="true" /> {s.repeatQuestion}
          </button>
        </div>
        <h2 className="font-heading text-base leading-snug font-semibold [overflow-wrap:anywhere] sm:text-lg">{questionText}</h2>
        {tip && <p className="mt-1.5 text-xs text-[#4a4f59] sm:text-sm">{tip}</p>}
      </div>
    </section>
  )
}
