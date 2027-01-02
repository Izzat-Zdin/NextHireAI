import type { JSX } from "react"
import type { Persona } from "../../types"
import { personaInfo } from "../../services/personas"
import aisyahImage from "../../assets/interviewer-aisyah.webp?inline"
import faizImage from "../../assets/interviewer-faiz.webp?inline"
import meiLingImage from "../../assets/interviewer-meiling.webp?inline"

export type AvatarState = "idle" | "speaking" | "listening" | "thinking"

/* Animation rules from design-reference/avatar-states.html, prefixed iv- to avoid clashes. */
const AVATAR_CSS = `
@keyframes iv-blink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
@keyframes iv-nod{0%,100%{transform:rotate(0deg) translateY(0)}50%{transform:rotate(2.5deg) translateY(2px)}}
@keyframes iv-talk{0%,100%{transform:scaleY(.25)}50%{transform:scaleY(1)}}
@keyframes iv-breathe{0%,100%{transform:translateY(0)}50%{transform:translateY(1.5px)}}
.iv-eye{transform-box:fill-box;transform-origin:center;animation:iv-blink 4.2s infinite}
.iv-nod{transform-box:fill-box;transform-origin:50% 85%;animation:iv-nod 2.6s ease-in-out infinite}
.iv-talk{transform-box:fill-box;transform-origin:center;animation:iv-talk .3s ease-in-out infinite}
.iv-breathe{animation:iv-breathe 3.5s ease-in-out infinite}
@media (prefers-reduced-motion: reduce){.iv-eye,.iv-nod,.iv-talk,.iv-breathe{animation:none}}
`

const INDICATOR_CSS = `
@keyframes iv-bar{0%,100%{height:4px}50%{height:12px}}
@keyframes iv-dot{0%,80%,100%{opacity:.25}40%{opacity:1}}
.iv-bar{animation:iv-bar .7s ease-in-out infinite}
.iv-dot{animation:iv-dot 1.2s infinite}
@media (prefers-reduced-motion: reduce){.iv-bar,.iv-dot{animation:none}}
`

const STATE_LABEL: Record<AvatarState, string> = {
  idle: "idle",
  speaking: "speaking",
  listening: "listening",
  thinking: "thinking",
}

/** Smallest mouth opening (fraction of full) when driven by audio, so the mouth never vanishes. */
const MIN_MOUTH_OPEN = 0.2
/** Face positions on the pictures, in the 200 x 200 viewBox. */
const MIDDLE = 100.4
const EYE = { left: 83.8, right: 117.2, y: 64.4, rx: 5.1, ry: 6.9 }
const MOUTH_Y = 94

/** The picture has the head and clothes, without a face; the eyes, brows and mouth are drawn on it so they can move. */
interface Look {
  image: string
  background: string
  brow: { color: string; stern?: boolean }
  mouth: { rest: string; smile: string }
}

const SMILE = "M89.5 92 Q100.4 100.5 111.3 92"

const LOOKS: Record<Persona, Look> = {
  friendly: {
    image: aisyahImage,
    background: "radial-gradient(circle at 50% 30%, #3d6b66, #1d3836)",
    brow: { color: "#4f3529" },
    mouth: { rest: SMILE, smile: SMILE },
  },
  strict: {
    image: faizImage,
    background: "radial-gradient(circle at 50% 30%, #56617a, #262c3a)",
    brow: { color: "#2a1d19", stern: true },
    mouth: { rest: "M91.5 94.5 Q100.4 97 109.3 94.5", smile: "M91 93.5 Q100.4 98.5 109.8 93.5" },
  },
  neutral: {
    image: meiLingImage,
    background: "radial-gradient(circle at 50% 30%, #8a6a50, #3e2d22)",
    brow: { color: "#4a2e24" },
    mouth: { rest: "M90.5 92.5 Q100.4 99 110.3 92.5", smile: SMILE },
  },
}

/** Backdrop for a tile that shows the interviewer without the round frame. */
export const avatarBackground = (persona: Persona) => (LOOKS[persona] ?? LOOKS.friendly).background

/** Vertical brow offsets (left, right) per state; negative = raised. */
const BROW_LIFT: Record<AvatarState, [number, number]> = {
  idle: [0, 0],
  speaking: [-1, -1],
  listening: [0, 0],
  thinking: [-2, -4],
}

function browPath(look: Look, side: "l" | "r", lift: number): string {
  // Left brow from the outer end to the inner end; the right one is its mirror image.
  const [outer, middle, inner] = look.brow.stern ? [49.5, 46.5, 51.5] : [51.5, 46, 50]
  const x = (value: number) => (side === "l" ? value : 2 * MIDDLE - value)
  return `M${x(76)} ${outer + lift} Q${x(83.5)} ${middle + lift} ${x(91)} ${inner + lift}`
}

function Eye({ x, dx, dy, blink }: { x: number; dx: number; dy: number; blink: boolean }) {
  return (
    <g className={blink ? "iv-eye" : undefined}>
      <ellipse cx={x + dx} cy={EYE.y + dy} rx={EYE.rx} ry={EYE.ry} fill="#2b1b16" />
      <ellipse cx={x + dx - 1.6} cy={EYE.y + dy - 2.6} rx="1.4" ry="2" fill="#fff" />
    </g>
  )
}

function Mouth({ look, state, mouthOpen }: { look: Look; state: AvatarState; mouthOpen?: number | null }) {
  if (state === "speaking") {
    const driven = typeof mouthOpen === "number" && Number.isFinite(mouthOpen)
    const open = driven ? Math.min(1, Math.max(MIN_MOUTH_OPEN, mouthOpen)) : 1
    return (
      <g transform={`translate(${MIDDLE} ${MOUTH_Y}) scale(1 ${open})`}>
        <g className={driven ? undefined : "iv-talk"}>
          <path d="M-9.5 -4.5 Q0 -2 9.5 -4.5 Q8.5 7.5 0 7.5 Q-8.5 7.5 -9.5 -4.5 Z" fill="#7a1a17" />
          <path d="M-8 -3.8 Q0 -1.8 8 -3.8 L7.2 -1.2 Q0 0.6 -7.2 -1.2 Z" fill="#f4ece6" />
          <ellipse cx="0" cy="4.9" rx="4.6" ry="2.1" fill="#d9706a" />
        </g>
      </g>
    )
  }
  const d = state === "thinking" ? `M94 ${MOUTH_Y + 1} L107 ${MOUTH_Y - 1}` : state === "listening" ? look.mouth.smile : look.mouth.rest
  return <path d={d} stroke="#c4564d" strokeWidth="2.4" fill="none" strokeLinecap="round" />
}

export function InterviewerAvatar({
  persona,
  state,
  mouthOpen,
  size = 120,
  className,
  label,
  decorative = false,
  plain = false,
}: {
  persona: Persona
  state: AvatarState
  /** 0..1. When a number is given and state is "speaking", it drives the mouth opening directly (e.g. from TTS audio volume) instead of the looping CSS talk animation. */
  mouthOpen?: number | null
  /** px, default 120 */
  size?: number
  className?: string
  /** Accessible label. Default: `${name}, ${state label}` e.g. "Aisyah, speaking". Pass decorative to hide from screen readers. */
  label?: string
  decorative?: boolean
  /** No round frame or backdrop: the tile around it has its own (see avatarBackground). */
  plain?: boolean
}): JSX.Element {
  const look = LOOKS[persona] ?? LOOKS.friendly
  const [liftL, liftR] = BROW_LIFT[state]
  const thinking = state === "thinking"
  const figureClass = state === "listening" ? "iv-nod" : state === "speaking" ? undefined : "iv-breathe"
  const a11y = decorative
    ? { "aria-hidden": true as const }
    : { role: "img", "aria-label": label ?? `${personaInfo(persona).name}, ${STATE_LABEL[state]}` }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      className={className}
      focusable="false"
      style={plain ? undefined : { background: look.background, borderRadius: "50%" }}
      {...a11y}
    >
      <style>{AVATAR_CSS}</style>
      <g className={figureClass}>
        {/* Slightly larger than the frame, so a nod never shows the lower edge of the picture. */}
        <g transform="translate(-3 2) scale(1.03)">
          <image href={look.image} width="200" height="200" />
          {(["l", "r"] as const).map((side) => (
            <path
              key={side}
              d={browPath(look, side, side === "l" ? liftL : liftR)}
              stroke={look.brow.color}
              strokeWidth="3"
              fill="none"
              strokeLinecap="round"
            />
          ))}
          <Eye x={EYE.left} dx={thinking ? 1.5 : 0} dy={thinking ? -2 : 0} blink={!thinking} />
          <Eye x={EYE.right} dx={thinking ? 1.5 : 0} dy={thinking ? -2 : 0} blink={!thinking} />
          <Mouth look={look} state={state} mouthOpen={mouthOpen} />
        </g>
      </g>
    </svg>
  )
}

/** Small inline status for the panel: animated 3 bars for speaking, 3 dots for thinking, nothing for idle/listening. Decorative (aria-hidden). */
export function AvatarStatusIndicator({
  state,
  className,
}: {
  state: AvatarState
  className?: string
}): JSX.Element | null {
  if (state === "speaking") {
    return (
      <span aria-hidden="true" className={`inline-flex h-3 items-end gap-0.5 ${className ?? ""}`}>
        <style>{INDICATOR_CSS}</style>
        {[0, 0.15, 0.3].map((delay) => (
          <span
            key={delay}
            className="iv-bar block w-[3px] rounded-[1px] bg-[#7FB7B1]"
            style={{ height: 4, animationDelay: `${delay}s` }}
          />
        ))}
      </span>
    )
  }
  if (state === "thinking") {
    return (
      <span aria-hidden="true" className={`inline-flex items-center gap-[3px] ${className ?? ""}`}>
        <style>{INDICATOR_CSS}</style>
        {[0, 0.2, 0.4].map((delay) => (
          <span
            key={delay}
            className="iv-dot block size-[5px] rounded-full bg-[#7FB7B1]"
            style={{ animationDelay: `${delay}s` }}
          />
        ))}
      </span>
    )
  }
  return null
}
