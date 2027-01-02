import { useEffect, useRef, useState } from "react"
import { cn } from "@/lib/utils"
import learnImage from "../../assets/brief-learn.webp"
import progressImage from "../../assets/brief-progress.webp"
import readyImage from "../../assets/brief-ready.webp"
import resumeImage from "../../assets/brief-resume.webp"
import { Brand, JourneyMessages, MessageBars, PANEL_CLASS, PANEL_MESSAGE, type Bars } from "../JourneyMessages"
import { InterviewPreview } from "./InterviewPreview"
import { makeRoom, type Corner, type RoomColours } from "./room"

/**
 * The modules, in the order of the objects in the room: monitor, poster, sofa, bookshelf and plant.
 * The monitor shows all of them, one at a time. The interview has no picture: it runs live.
 */
const BRIEFING: { title: string; text: string; seconds: number; image?: string; focus?: string }[] = [
  { title: "Mock interview", text: "Answer out loud and get live tips from your interviewer.", seconds: 13 },
  { title: "Resume check", text: "See your resume score and what to fix first.", seconds: 6, image: resumeImage, focus: "78% 34%" },
  { title: "Career readiness", text: "One score from your interviews, skills and resume.", seconds: 6, image: readyImage, focus: "30% 30%" },
  { title: "Learning", text: "Find courses that build the skills you need.", seconds: 6, image: learnImage, focus: "30% 60%" },
  { title: "Progress", text: "See how your scores change over time.", seconds: 6, image: progressImage, focus: "40% 50%" },
]

/** Size of the page shown on the monitor, before it is fitted onto the 3D screen. */
const PAGE = { width: 988, height: 577 }

/** CSS transform that puts the flat page exactly on the four corners of the 3D screen. */
function fitToCorners([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]: Corner[]) {
  const a = x1 - x2
  const b = x3 - x2
  const c = x0 - x1 + x2 - x3
  const d = y1 - y2
  const e = y3 - y2
  const f = y0 - y1 + y2 - y3
  const area = a * e - b * d
  const g = (c * e - b * f) / area
  const h = (a * f - c * d) / area
  const { width: w, height: t } = PAGE
  const columns = [
    (x1 - x0 + g * x1) / w,
    (y1 - y0 + g * y1) / w,
    0,
    g / w,
    (x3 - x0 + h * x3) / t,
    (y3 - y0 + h * y3) / t,
    0,
    h / t,
    0,
    0,
    1,
    0,
    x0,
    y0,
    0,
    1,
  ]
  return `matrix3d(${columns.join(",")})`
}

/** The room's colours come from the theme (`--login-…`); these are used when it sets none. */
const ROOM: RoomColours = { room: "#4a1712", wall: "#e2c3b3", sofa: "#4c231f", window: "#82473a", lamp: "#ffa763", accent: "#dcad77" }
const roomColours = () => {
  const style = getComputedStyle(document.documentElement)
  const colours = { ...ROOM }
  for (const part of Object.keys(ROOM) as (keyof RoomColours)[]) colours[part] = style.getPropertyValue(`--login-${part}`).trim() || ROOM[part]
  return colours
}

/** Title and one line of text for a module. */
function ModuleText({ step }: { step: number }) {
  return (
    <div className="flex min-h-[134px] flex-col justify-end xl:min-h-[159px] 2xl:min-h-[118px]">
      <p className={PANEL_MESSAGE}>{BRIEFING[step].title}</p>
      <p className="mt-3 text-base text-balance text-muted-foreground">{BRIEFING[step].text}</p>
    </div>
  )
}

/** The module on the monitor, with progress bars. */
function BriefingText({ step, onDone }: { step: number; onDone: () => void }) {
  const bars: Bars = useRef([])
  const done = useRef(onDone)
  done.current = onDone

  useEffect(() => {
    const started = performance.now()
    let frame = 0
    const run = (now: number) => {
      const progress = (now - started) / 1000 / BRIEFING[step].seconds
      bars.current.forEach((bar, i) => {
        if (bar) bar.style.scale = `${i < step ? 1 : i === step ? Math.min(1, Math.max(0, progress)) : 0} 1`
      })
      if (progress >= 1) done.current()
      else frame = requestAnimationFrame(run)
    }
    frame = requestAnimationFrame(run)
    return () => cancelAnimationFrame(frame)
  }, [step])

  return (
    <>
      <ModuleText step={step} />
      <MessageBars bars={bars} count={BRIEFING.length} />
    </>
  )
}

/**
 * The 3D office beside the sign-in forms. Drag to turn it, scroll to zoom, and click an object to see its module.
 * The monitor (or the chair) shows all the modules, one after another.
 */
export default function OfficePanel({ onFail }: { onFail: () => void }) {
  const host = useRef<HTMLDivElement>(null)
  const free = useRef<HTMLDivElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const markers = useRef<(HTMLButtonElement | null)[]>([])
  const room = useRef<ReturnType<typeof makeRoom> | null>(null)
  const fail = useRef(onFail)
  fail.current = onFail
  /** The object in close-up (0 is the monitor); null while the whole room is shown. */
  const [spot, setSpot] = useState<number | null>(null)
  /** The object under the mouse or with keyboard focus. */
  const [hovered, setHovered] = useState<number | null>(null)
  /** Module on the monitor. */
  const [step, setStep] = useState(0)
  const [near, setNear] = useState(false)
  const briefing = spot !== null
  const onMonitor = spot === 0

  useEffect(() => {
    if (!host.current) return
    try {
      room.current = makeRoom(host.current, roomColours(), {
        area: () => [free.current?.offsetTop ?? 0, free.current?.offsetHeight ?? 0],
        markers: () => markers.current,
        onHover: setHovered,
        onEnter: (next) => {
          setStep(0)
          setSpot(next)
        },
        onLeave: () => setSpot(null),
        onNear: setNear,
        onCorners: (corners) => {
          if (page.current) page.current.style.transform = fitToCorners(corners)
        },
      })
    } catch {
      fail.current()
    }
    // Follows the theme when it changes while the page is open.
    let drawn = JSON.stringify(roomColours())
    const watch = new MutationObserver(() => {
      const next = roomColours()
      if (JSON.stringify(next) === drawn) return
      drawn = JSON.stringify(next)
      room.current?.paint(next)
    })
    watch.observe(document.documentElement, { attributes: true })
    return () => {
      watch.disconnect()
      room.current?.dispose()
      room.current = null
    }
  }, [])

  useEffect(() => {
    if (!briefing) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") room.current?.leave()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [briefing])

  return (
    <aside className={cn(PANEL_CLASS, "room-panel relative bg-[radial-gradient(90%_65%_at_55%_36%,var(--room-light)_0,var(--room)_48%,var(--room-deep)_100%)]")}>
      <div ref={host} className="absolute inset-0" />
      {/* Darkens the room around the monitor, then the edges where the text sits */}
      <div
        className={cn(
          "pointer-events-none absolute inset-0 bg-[radial-gradient(75%_60%_at_52%_42%,rgb(0_0_0/.2)_30%,rgb(0_0_0/.78)_100%)] transition-opacity duration-700",
          !onMonitor && "opacity-0",
        )}
      />
      <div
        ref={page}
        aria-hidden="true"
        inert
        className={cn(
          "pointer-events-none absolute top-0 left-0 origin-top-left overflow-hidden bg-background transition-opacity duration-300",
          !near && "opacity-0",
        )}
        style={PAGE}
      >
        {onMonitor && step === 0 && <InterviewPreview />}
        {BRIEFING.map(({ title, image, focus }, i) =>
          image ? (
            <img
              key={title}
              src={image}
              alt=""
              className={cn(
                "absolute inset-0 size-full transition-[opacity,scale] motion-reduce:scale-100",
                // The new page fades in over the old one; the old one goes away underneath.
                onMonitor && i === step ? "z-10 scale-[1.16] opacity-100 duration-[500ms,6000ms]" : "opacity-0 delay-500 duration-0",
              )}
              style={{ transformOrigin: focus }}
            />
          ) : null,
        )}
      </div>
      <div
        className={cn(
          "pointer-events-none absolute inset-0 bg-[linear-gradient(var(--room-deep),transparent_20%,transparent_54%,var(--room-deep)_78%)] transition-opacity duration-700",
          !briefing && "opacity-0",
        )}
      />

      {BRIEFING.map(({ title }, i) => (
        <button
          key={title}
          ref={(element) => {
            markers.current[i] = element
          }}
          type="button"
          tabIndex={briefing ? -1 : 0}
          aria-label={`Show ${title}`}
          onClick={() => room.current?.enter(i)}
          onPointerEnter={() => room.current?.hover(i)}
          onPointerLeave={() => room.current?.hover(-1)}
          onFocus={() => room.current?.hover(i)}
          onBlur={() => room.current?.hover(-1)}
          className={cn(
            "absolute top-0 left-0 -mt-3.5 -ml-3.5 grid size-7 cursor-pointer place-items-center rounded-full outline-none transition-opacity duration-300 focus-visible:ring-[3px] focus-visible:ring-ring/60",
            briefing && "pointer-events-none opacity-0",
            hovered === i && "z-10",
          )}
        >
          <span
            aria-hidden="true"
            className={cn("size-2.5 rounded-full bg-foreground ring-4 ring-foreground/20 transition-opacity", hovered === i && "opacity-0")}
          />
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 rounded-[10px] bg-primary px-3 py-2 text-sm font-semibold whitespace-nowrap text-primary-foreground shadow-lg transition-opacity",
              hovered !== i && "opacity-0",
            )}
          >
            {title}
          </span>
        </button>
      ))}

      <div className="pointer-events-none relative flex items-center justify-between gap-3">
        <Brand />
        <button
          type="button"
          onClick={() => (briefing ? room.current?.leave() : room.current?.enter(0))}
          className="pointer-events-auto min-h-9 cursor-pointer rounded-full bg-black/35 px-3.5 text-[13px] text-foreground outline-none hover:bg-black/55 focus-visible:ring-[3px] focus-visible:ring-ring/60"
        >
          {briefing ? (
            "← Back to the room"
          ) : (
            <>
              <span className="max-xl:hidden">Drag or scroll to look around · </span>
              <strong className="font-semibold text-[var(--room-accent)]">Click an object</strong>
            </>
          )}
        </button>
      </div>
      <div ref={free} className="pointer-events-none -mt-8 min-h-0 flex-1" />
      <div className="pointer-events-none relative">
        {spot === null ? (
          <JourneyMessages />
        ) : onMonitor ? (
          <BriefingText step={step} onDone={() => setStep((step + 1) % BRIEFING.length)} />
        ) : (
          <ModuleText step={spot} />
        )}
      </div>
    </aside>
  )
}
