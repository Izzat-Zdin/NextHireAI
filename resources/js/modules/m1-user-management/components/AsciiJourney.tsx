import { useEffect, useRef } from "react"

/**
 * Animated ASCII pictures for the sign-in side panel: birds flying across it, and a small picture of each
 * step (a resume being scanned, a microphone with sound waves, then a rising chart). Each scene is drawn as
 * plain shapes on a small hidden canvas, and every pixel of it becomes one character on the visible canvas.
 */
const STEP_SECONDS = 6
const RAMP = " .,:;-=+*oxO#%@"
const FRAME_MS = 42

type Ctx = CanvasRenderingContext2D
type Point = [number, number]

// The red channel marks the main colour and the green channel marks the accent colour.
const main = (strength: number) => `rgba(255,0,0,${strength})`
const accent = (strength: number) => `rgba(0,255,0,${strength})`

function line(d: Ctx, colour: string, width: number, points: Point[]) {
  d.strokeStyle = colour
  d.lineWidth = width
  d.lineCap = "round"
  d.beginPath()
  points.forEach(([x, y], i) => (i ? d.lineTo(x, y) : d.moveTo(x, y)))
  d.stroke()
}

function box(d: Ctx, colour: string | CanvasGradient, x: number, y: number, w: number, h: number, radius: number) {
  d.fillStyle = colour
  d.beginPath()
  d.roundRect(x, y, w, h, radius)
  d.fill()
}

function dot(d: Ctx, colour: string, x: number, y: number, radius: number) {
  d.fillStyle = colour
  d.beginPath()
  d.arc(x, y, radius, 0, Math.PI * 2)
  d.fill()
}

/** A fixed random-looking number from 0 to 1 for each character. */
const scatter = (index: number) => Math.abs(Math.sin(index * 12.9898) * 43758.5453) % 1

const clamp = (value: number) => Math.min(1, Math.max(0, value))

/** `p` is how far the step has run, from 0 to 1. */
function drawResume(d: Ctx, p: number) {
  const scan = p * 0.96
  const paper = d.createLinearGradient(-90, -130, 90, 130)
  paper.addColorStop(0, main(0.42))
  paper.addColorStop(1, main(0.26))
  box(d, paper, -95, -135, 190, 270, 12)
  dot(d, main(1), -55, -92, 20)
  box(d, main(1), -22, -106, 92, 11, 4)
  box(d, main(0.7), -22, -86, 62, 8, 4)
  const scanY = -135 + scan * 290
  const rows: Point[] = [[0, 140], [1, 120], [2, 134], [4, 140], [5, 104], [6, 128], [8, 140], [9, 92]]
  rows.forEach(([row, width]) => {
    const y = -50 + row * 18
    box(d, y < scanY ? accent(1) : main(0.75), -72, y, width, 8, 4)
  })
  if (scanY < 140) line(d, accent(1), 5, [[-122, scanY], [122, scanY]])
  const tick = clamp((scan - 0.84) * 12)
  if (tick > 0) {
    dot(d, "#000", 88, 118, 34 * tick)
    dot(d, accent(1), 88, 118, 29 * tick)
    line(d, "#000", 9 * tick, [[74, 118], [85, 130], [103, 106]])
  }
}

function drawMicrophone(d: Ctx, p: number) {
  const t = p * STEP_SECONDS
  const volume = 0.5 + 0.5 * Math.abs(Math.sin(t * 3.1) * Math.sin(t * 1.7))
  const body = d.createLinearGradient(-40, 0, 40, 0)
  body.addColorStop(0, main(0.55))
  body.addColorStop(0.35, main(1))
  body.addColorStop(1, main(0.45))
  box(d, body, -40, -130, 80, 150, 40)
  for (let i = 0; i < 5; i++) box(d, "#000", -30, -92 + i * 20, 60, 5, 2)
  const holder: Point[] = []
  for (let a = 0; a <= 20; a++) holder.push([Math.cos((a / 20) * Math.PI) * 66, -12 + Math.sin((a / 20) * Math.PI) * 62])
  line(d, main(0.8), 11, holder)
  line(d, main(0.8), 11, [[0, 52], [0, 98]])
  line(d, main(0.9), 13, [[-42, 102], [42, 102]])
  for (let i = 0; i < 7; i++) {
    const half = (14 + 46 * Math.abs(Math.sin(t * 4 - i * 0.8))) * volume * (1 - i * 0.09)
    for (const side of [1, -1]) {
      const x = side * (94 + i * 21)
      line(d, accent(0.95 - i * 0.1), 9, [[x, -40 - half], [x, -40 + half]])
    }
  }
}

function drawGrowth(d: Ctx, p: number) {
  const grow = clamp(p * 1.5)
  const trend: Point[] = []
  ;[46, 74, 66, 112, 150, 196].forEach((height, i) => {
    const eased = 1 - (1 - clamp(grow * 7 - i)) ** 3
    const x = -140 + i * 54
    const bar = d.createLinearGradient(0, 110 - height, 0, 110)
    bar.addColorStop(0, main(i === 5 ? 1 : 0.85))
    bar.addColorStop(1, main(0.3))
    d.fillStyle = bar
    d.fillRect(x - 17, 110 - height * eased, 34, height * eased)
    if (eased > 0.87) trend.push([x, 80 - height])
  })
  line(d, main(0.7), 5, [[-172, 114], [160, 114]])
  if (trend.length > 1) line(d, accent(1), 7, trend)
  if (trend.length === 6) {
    const [x, y] = trend[5]
    d.fillStyle = accent(1)
    d.beginPath()
    d.moveTo(x + 20, y - 28)
    d.lineTo(x + 10, y + 8)
    d.lineTo(x - 18, y - 14)
    d.fill()
  }
}

function drawBird(d: Ctx, t: number) {
  const wing = -70 * Math.sin(t * 5)
  for (const side of [1, -1]) {
    d.fillStyle = main(side > 0 ? 1 : 0.55)
    d.beginPath()
    d.moveTo(22, -4)
    d.quadraticCurveTo(10 + side * 8, wing * 0.6 - 10, -18 + side * 14, wing)
    d.quadraticCurveTo(-26, wing * 0.35, -24, 4)
    d.fill()
  }
  const oval = (strength: number, x: number, y: number, w: number, h: number) => {
    d.fillStyle = main(strength)
    d.beginPath()
    d.ellipse(x, y, w, h, 0, 0, Math.PI * 2)
    d.fill()
  }
  const shape = (colour: string, points: Point[]) => {
    d.fillStyle = colour
    d.beginPath()
    points.forEach(([x, y], i) => (i ? d.lineTo(x, y) : d.moveTo(x, y)))
    d.fill()
  }
  oval(0.9, 0, 0, 46, 12)
  oval(1, 44, -5, 13, 10)
  shape(accent(1), [[54, -8], [74, -3], [54, 1]])
  shape(main(0.7), [[-38, -4], [-82, -14], [-72, 2], [-82, 14], [-38, 6]])
}

/** Where each bird starts (x), how high it flies (0 top, 1 bottom) and its size. */
const FLOCK = [[0, 0.42, 1.25], [-190, 0.24, 0.8], [-250, 0.7, 0.85], [-400, 0.42, 0.6], [-470, 0.82, 0.55], [-560, 0.18, 0.5]]

function drawFlock(d: Ctx, t: number, width: number, height: number) {
  const lap = width + 260
  FLOCK.forEach(([start, level, size], i) => {
    const x = ((((t * 46 + start + width * 0.72) % lap) + lap) % lap) - 130
    const scale = (size * width) / 680
    d.save()
    d.translate(x, height * level + Math.sin(t * 0.8 + i) * 14 - x * 0.05)
    d.rotate(-0.1)
    d.scale(scale, scale)
    drawBird(d, t + i * 0.7)
    d.restore()
  })
}

interface Cell {
  width: number
  height: number
  font: number
}

/** Every character drawn once in both colours, so a frame only copies small images. */
function makeGlyphs(colours: string[], ratio: number, cell: Cell) {
  const glyph = { width: cell.width + 3, height: cell.height + 4 }
  const sheet = document.createElement("canvas")
  sheet.width = Math.ceil(RAMP.length * glyph.width * ratio)
  sheet.height = Math.ceil(colours.length * glyph.height * ratio)
  const d = sheet.getContext("2d")
  if (d) {
    d.scale(ratio, ratio)
    d.font = `500 ${cell.font}px ui-monospace, Consolas, Menlo, monospace`
    d.textBaseline = "top"
    colours.forEach((colour, row) => {
      d.fillStyle = `rgb(${colour})`
      for (let i = 0; i < RAMP.length; i++) d.fillText(RAMP[i], i * glyph.width, row * glyph.height + 1)
    })
  }
  return { sheet, glyph }
}

/** Draws one moment of a scene in page pixels. Returns how many of the characters to show, from 0 to 1. */
type Scene = (shapes: Ctx, seconds: number, width: number, height: number) => number

function AsciiCanvas({ className, cell, scene, stillAt }: { className?: string; cell: Cell; scene: Scene; stillAt: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sceneRef = useRef(scene)
  sceneRef.current = scene

  useEffect(() => {
    const canvas = canvasRef.current
    const view = canvas?.getContext("2d")
    const small = document.createElement("canvas")
    const shapes = small.getContext("2d", { willReadFrequently: true })
    if (!canvas || !view || !shapes) return

    let width = 0
    let height = 0
    let frame = 0
    let last = 0
    let ratio = 1
    let glyphs: ReturnType<typeof makeGlyphs> | null = null
    let glyphKey = ""
    const started = performance.now()
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)")

    const draw = (seconds: number) => {
      const { width: cols, height: rows } = small
      shapes.setTransform(1, 0, 0, 1, 0, 0)
      shapes.clearRect(0, 0, cols, rows)
      shapes.setTransform(1 / cell.width, 0, 0, 1 / cell.height, 0, 0)
      const shown = sceneRef.current(shapes, seconds, width, height)
      const pixels = shapes.getImageData(0, 0, cols, rows).data
      const style = getComputedStyle(canvas)
      const colours = [style.getPropertyValue("--ascii-main"), style.getPropertyValue("--ascii-accent")]
      const key = `${colours.join("|")}|${ratio}`
      if (!glyphs || key !== glyphKey) {
        glyphs = makeGlyphs(colours, ratio, cell)
        glyphKey = key
      }
      const { sheet, glyph } = glyphs

      view.clearRect(0, 0, width, height)
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const index = row * cols + col
          const red = pixels[index * 4]
          const green = pixels[index * 4 + 1]
          const value = (Math.max(red, green) / 255) * (pixels[index * 4 + 3] / 255)
          if (value <= 0.07 || (shown < 1 && scatter(index) > shown)) continue
          const flicker = (((col * 7 + row * 13 + Math.floor(seconds * 3 + col * row)) % 3) - 1) * 0.05
          const level = Math.min(1, Math.max(0.08, value + flicker))
          view.globalAlpha = 0.35 + 0.65 * value
          view.drawImage(
            sheet,
            Math.ceil(level * (RAMP.length - 1)) * glyph.width * ratio,
            (green > red ? glyph.height : 0) * ratio,
            glyph.width * ratio,
            glyph.height * ratio,
            col * cell.width,
            row * cell.height - 1,
            glyph.width,
            glyph.height,
          )
        }
      }
    }

    const loop = (now: number) => {
      if (now - last >= FRAME_MS) {
        last = now
        // The first frame can carry a time just before `started`.
        draw(Math.max(0, now - started) / 1000)
      }
      frame = requestAnimationFrame(loop)
    }

    // Stops when the panel is hidden (phones); shows one still picture when motion is reduced.
    const restart = () => {
      cancelAnimationFrame(frame)
      if (!width || !height) return
      if (calm.matches) draw(stillAt)
      else frame = requestAnimationFrame(loop)
    }

    const resize = () => {
      ratio = window.devicePixelRatio || 1
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      view.setTransform(ratio, 0, 0, ratio, 0, 0)
      small.width = Math.max(1, Math.ceil(width / cell.width))
      small.height = Math.max(1, Math.ceil(height / cell.height))
      restart()
    }

    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    calm.addEventListener("change", restart)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      calm.removeEventListener("change", restart)
    }
  }, [cell, stillAt])

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />
}

const LARGE: Cell = { width: 5, height: 8, font: 8.5 }
const SMALL: Cell = { width: 2.75, height: 4.25, font: 4.75 }

const flock: Scene = (d, seconds, width, height) => {
  drawFlock(d, seconds, width, height)
  return 1
}

/** Birds flying across the panel. */
export function AsciiBirds({ className }: { className?: string }) {
  return <AsciiCanvas className={className} cell={LARGE} scene={flock} stillAt={2} />
}

const STEPS = [drawResume, drawMicrophone, drawGrowth]

/** The small picture of the current step. */
export function AsciiJourney({
  className,
  onProgress,
}: {
  className?: string
  /** Called on every drawn frame with the current step and how far it has run (0 to 1). */
  onProgress: (step: number, progress: number) => void
}) {
  const scene: Scene = (d, seconds, width, height) => {
    const step = Math.floor(seconds / STEP_SECONDS) % STEPS.length
    const inStep = seconds % STEP_SECONDS
    const progress = inStep / STEP_SECONDS
    onProgress(step, progress)
    const scale = Math.min(width / 460, height / 300)
    d.translate(width / 2, height / 2)
    d.scale(scale, scale)
    STEPS[step](d, progress)
    // Characters appear and disappear one by one between steps.
    return Math.min(1, inStep / 0.7, (STEP_SECONDS - inStep) / 0.7)
  }
  return <AsciiCanvas className={className} cell={SMALL} scene={scene} stillAt={STEP_SECONDS * 1.4} />
}
