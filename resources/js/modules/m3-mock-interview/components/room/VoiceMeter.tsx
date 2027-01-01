import { useEffect, useRef } from "react"
import { cn } from "@/lib/utils"

const BARS = 37
const STEP_MS = 70
/** Loudness (0 to 1) that counts as a voice; background noise stays under it. */
const VOICE_LEVEL = 0.012
/** Nothing heard at all for this long after the mic opens: say so. */
const SILENT_MS = 7000
const WAVE_CSS = `@keyframes iv-wave{from{transform:scaleY(.2)}to{transform:scaleY(1)}}.iv-wave{animation:iv-wave .5s ease-in-out infinite alternate}@media(prefers-reduced-motion:reduce){.iv-wave{animation:none}}`

/**
 * Sound wave of the candidate's own voice, drawn from the mic stream that is already open for the transcript.
 * Rests as dots while the mic is off.
 */
export function VoiceMeter({
  active,
  getStream,
  onSilent,
  className,
}: {
  /** The candidate is answering and the mic is open. */
  active: boolean
  getStream: () => MediaStream | null
  /** True when the mic is open but nothing has been heard. */
  onSilent: (silent: boolean) => void
  className?: string
}) {
  const box = useRef<HTMLSpanElement | null>(null)
  const silentRef = useRef(onSilent)
  silentRef.current = onSilent

  useEffect(() => {
    const stream = active ? getStream() : null
    const bars = box.current ? (Array.from(box.current.children) as HTMLElement[]) : []
    if (!stream?.getAudioTracks().length || !bars.length) return
    const Ctx = window.AudioContext || (window as any).webkitAudioContext
    if (!Ctx) return
    const ctx: AudioContext = new Ctx()
    void ctx.resume().catch(() => {})
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 1024
    const source = ctx.createMediaStreamSource(stream)
    source.connect(analyser)
    const data = new Uint8Array(analyser.fftSize)
    const levels = new Array<number>(BARS).fill(0)
    const openedAt = Date.now()
    let heard = false
    let silent = false
    // Written straight to the elements: re-rendering the room 14 times a second would be wasteful.
    const timer = window.setInterval(() => {
      analyser.getByteTimeDomainData(data)
      let sum = 0
      for (const value of data) sum += ((value - 128) / 128) ** 2
      const level = Math.sqrt(sum / data.length)
      if (level > VOICE_LEVEL) heard = true
      const nowSilent = !heard && ctx.state === "running" && Date.now() - openedAt > SILENT_MS
      if (nowSilent !== silent) {
        silent = nowSilent
        silentRef.current(silent)
      }
      levels.push(Math.min(1, Math.sqrt(Math.max(0, level - VOICE_LEVEL / 2) * 5)))
      levels.shift()
      bars.forEach((bar, i) => (bar.style.transform = `scaleY(${Math.max(0.1, levels[i])})`))
    }, STEP_MS)
    return () => {
      window.clearInterval(timer)
      silentRef.current(false)
      source.disconnect()
      void ctx.close().catch(() => {})
      bars.forEach((bar) => (bar.style.transform = ""))
    }
  }, [active, getStream])

  return (
    <span ref={box} aria-hidden="true" className={cn("flex h-8 min-w-0 items-center gap-[3px] @3xl:gap-1", className)} data-active={active}>
      {Array.from({ length: BARS }, (_, i) => (
        <span
          key={i}
          className={cn("block h-full w-[3px] shrink rounded-full [transform:scaleY(0.1)] @3xl:w-1", active ? "bg-[var(--iv-meter)]" : "bg-white/30")}
        />
      ))}
    </span>
  )
}

/** Height (px) and start delay (s) of each bar, so the wave looks uneven like a voice. */
const WAVE_BARS = [[8, 0], [14, 0.3], [18, 0.15], [12, 0.45], [18, 0.25], [10, 0.1], [14, 0.4]]

/** Small wave under the interviewer's name: moves while they speak, dots otherwise. */
export function InterviewerWave({ active }: { active: boolean }) {
  return (
    <span aria-hidden="true" className="flex h-[18px] items-center gap-[3px]">
      <style>{WAVE_CSS}</style>
      {WAVE_BARS.map(([height, delay], i) => (
        <span
          key={i}
          className={cn("block w-[3px] rounded-full", active ? "iv-wave bg-[var(--iv-meter)]" : "bg-white/25")}
          style={{ height: active ? height : 3, animationDelay: `-${delay}s` }}
        />
      ))}
    </span>
  )
}
