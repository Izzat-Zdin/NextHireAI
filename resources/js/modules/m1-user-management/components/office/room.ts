/**
 * The 3D office on the sign-in pages. Everything is modelled here from simple shapes, so there are no model files
 * to download. `makeRoom` adds a canvas to `host` and returns the controls; call `dispose` when the page closes.
 */
import * as T from "three"
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js"
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js"

type Ctx = CanvasRenderingContext2D
export type Corner = [number, number]

/** A fixed random-looking number from 0 to 1. */
const rnd = (i: number) => Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1
/** A picture painted on a canvas, used as the surface of an object. */
function tex(w: number, h: number, paint: (d: Ctx, w: number, h: number) => void) {
  const c = document.createElement("canvas")
  c.width = w
  c.height = h
  const d = c.getContext("2d")
  if (d) paint(d, w, h)
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 8
  return t
}
const grain = (d: Ctx, x: number, y: number, w: number, h: number, hue: number[], seed: number) => {
  d.fillStyle = `hsl(${hue[0]},${hue[1]}%,${hue[2] + rnd(seed) * 9 - 4}%)`
  d.fillRect(x, y, w, h)
  for (let i = 0; i < 16; i++) {
    d.strokeStyle = `rgba(30,12,4,${0.05 + rnd(seed + i * 3) * 0.13})`
    d.lineWidth = 0.6 + rnd(seed + i) * 1.6
    const v = y + rnd(seed * 2 + i * 7) * h
    d.beginPath()
    d.moveTo(x, v)
    d.bezierCurveTo(x + w * 0.3, v + rnd(i + seed) * 7 - 3, x + w * 0.6, v - rnd(i) * 6 + 3, x + w, v)
    d.stroke()
  }
}
const M = (color: number, o: T.MeshStandardMaterialParameters = {}) => new T.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...o })
const glow = (color: number, k = 1) => new T.MeshStandardMaterial({ color: 0, emissive: color, emissiveIntensity: k })
interface RoomOptions {
  /** Top and height (px) of the free part of the panel; the room is centred in it. */
  area: () => [number, number]
  /** The markers on the objects, in the order of SPOTS. The room keeps them in place while it turns. */
  markers: () => (HTMLElement | null)[]
  /** The mouse is on one of the objects (its place in SPOTS), or on none of them. */
  onHover: (spot: number | null) => void
  /** The view is moving in to an object, or back out to the room. */
  onEnter: (spot: number) => void
  onLeave: () => void
  /** The monitor is close enough to show a page on it, or not any more. */
  onNear: (near: boolean) => void
  /** Where the corners of the monitor's screen are on the panel, in pixels. */
  onCorners: (corners: Corner[]) => void
}

interface Spot {
  /** Where the marker sits. */
  at: [number, number, number]
  /** For a close-up: the point to look at, the direction to look from and the distance. */
  look: [number, number, number]
  from: [number, number, number]
  distance: number
}
/** The objects that open a module: monitor, poster, sofa, bookshelf and plant. The monitor has its own close-up. */
const SPOTS: Spot[] = [
  { at: [-0.1, 3, -3.1], look: [0, 0, 0], from: [0, 0, 1], distance: 0 },
  { at: [-3.88, 3, 2.1], look: [-3.88, 2.85, 2.1], from: [1, 0.1, -0.22], distance: 9.5 },
  { at: [-3, 1.95, 1.8], look: [-3, 1, 1.85], from: [1, 0.38, -0.12], distance: 13.5 },
  { at: [-3.3, 3.2, -2.3], look: [-3.5, 3.3, -2.35], from: [1, 0.12, 0.3], distance: 11 },
  { at: [3.1, 2.9, -2.75], look: [3, 2, -2.75], from: [-0.5, 0.25, 1], distance: 13.5 },
]

/** The theme colours of the room, as hex. */
export interface RoomColours {
  room: string
  wall: string
  sofa: string
  window: string
  lamp: string
  accent: string
}

/** Throws when the browser cannot show 3D. */
export function makeRoom(host: HTMLElement, first: RoomColours, { area, markers, onHover, onEnter, onLeave, onNear, onCorners }: RoomOptions) {
  const canvas = document.createElement("canvas")
  canvas.className = "absolute inset-0 size-full touch-pan-y"
  canvas.setAttribute("aria-hidden", "true")
  const R = new T.WebGLRenderer({ canvas, alpha: true, antialias: true })
  R.setPixelRatio(Math.min(devicePixelRatio || 1, 2))
  R.shadowMap.enabled = true
  R.shadowMap.type = T.PCFSoftShadowMap
  R.toneMapping = T.ACESFilmicToneMapping
  const EXP = (R.toneMappingExposure = 1.05)
  host.append(canvas)
  const S = new T.Scene(),
    G = new T.Group()
  S.add(G)
  const add = (geo: T.BufferGeometry, mat: T.Material | T.Material[], x: number, y: number, z: number, p: T.Object3D = G) => {
    const m = new T.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.castShadow = m.receiveShadow = true
    p.add(m)
    return m
  }
  // y is the bottom of the box
  const box = (w: number, h: number, d: number, mat: T.Material, x: number, y: number, z: number, r = 0.03, p: T.Object3D = G) =>
    add(r ? new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)) : new T.BoxGeometry(w, h, d), mat, x, y + h / 2, z, p)
  const cyl = (a: number, b: number, h: number, mat: T.Material, x: number, y: number, z: number, p: T.Object3D = G, n = 40) =>
    add(new T.CylinderGeometry(a, b, h, n), mat, x, y + h / 2, z, p)
  const ball = (r: number, mat: T.Material, x: number, y: number, z: number, p: T.Object3D = G) =>
    add(new T.SphereGeometry(r, 28, 20), mat, x, y, z, p)
  const grp = (x: number, y: number, z: number, ry = 0) => {
    const g = new T.Group()
    g.position.set(x, y, z)
    g.rotation.y = ry
    G.add(g)
    return g
  }
  let accent = first.accent
  const wallM = M(0xe2c3b3, { roughness: 0.95 })

  // surfaces
  const floorTex = tex(1024, 1024, (d, w) => {
    const n = 18,
      h = w / n
    for (let r = 0; r < n; r++) {
      let x = -rnd(r + 2) * 420
      let k = 0
      while (x < w) {
        const L = 330 + rnd(r * 9 + k) * 260
        grain(d, x, r * h, L, h, [20, 30, 32], r * 31 + k * 7 + 1)
        d.fillStyle = "rgba(10,4,2,.65)"
        d.fillRect(x, r * h, 2, h)
        x += L
        k++
      }
      d.fillStyle = "rgba(10,4,2,.6)"
      d.fillRect(0, r * h, w, 2)
    }
  })
  const woodTex = tex(512, 256, (d, w, h) => {
    for (let i = 0; i < 4; i++) grain(d, 0, (i * h) / 4, w, h / 4 + 1, [24, 46, 33], i * 17 + 3)
  })
  const sliceTex = tex(256, 256, (d, w) => {
    d.fillStyle = "#d9b48a"
    d.fillRect(0, 0, w, w)
    for (let r = 124; r > 4; r -= 7) {
      d.strokeStyle = `rgba(110,64,30,${0.18 + rnd(r) * 0.3})`
      d.lineWidth = 1 + rnd(r + 1) * 2
      d.beginPath()
      for (let a = 0; a <= 40; a++) {
        const q = (a / 40) * 6.2832,
          k = r + Math.sin(q * 3) * 3 + Math.sin(q * 5 + 1) * 2
        d.lineTo(128 + Math.cos(q) * k, 128 + Math.sin(q) * k)
      }
      d.stroke()
    }
  })
  const paintPoster = (d: Ctx, w: number, h: number) => {
    d.fillStyle = "#e9ddd2"
    d.fillRect(0, 0, w, h)
    d.textAlign = "center"
    d.fillStyle = "#1d1a24"
    d.font = "700 24px DM Sans,Segoe UI,sans-serif"
    d.fillText("PRACTISE  TODAY", w / 2, 84)
    d.fillRect(70, 104, 300, 4)
    d.font = "italic 800 104px Georgia,serif"
    d.fillText("Get", w / 2, 224)
    d.fillText("hired", w / 2, 330)
    d.font = "800 52px DM Sans,Segoe UI,sans-serif"
    d.fillText("with confidence", w / 2, 408, 330)
    d.fillRect(70, 440, 300, 4)
    d.fillStyle = accent
    d.beginPath()
    d.roundRect(184, 474, 72, 72, 16)
    d.fill()
    d.fillStyle = "#1d1a24"
    d.font = "800 46px DM Sans,Segoe UI,sans-serif"
    d.fillText("N", w / 2, 527)
  }
  const posterTex = tex(440, 640, paintPoster)
  const paintScreen = (d: Ctx, w: number, h: number) => {
    d.textAlign = "left"
    d.fillStyle = "#14181f"
    d.fillRect(0, 0, w, h)
    d.fillStyle = accent
    d.beginPath()
    d.roundRect(28, 24, 44, 44, 10)
    d.fill()
    d.fillStyle = "#14181f"
    d.font = "800 30px Segoe UI"
    d.fillText("N", 39, 57)
    d.fillStyle = "#fff"
    d.font = "700 28px Segoe UI"
    d.fillText("Mock interview", 90, 56)
    d.fillStyle = "#232b3a"
    d.beginPath()
    d.roundRect(28, 92, 560, 330, 18)
    d.fill()
    d.fillStyle = "#f0c6a4"
    d.beginPath()
    d.arc(308, 210, 54, 0, 7)
    d.fill()
    d.fillStyle = "#3d6fd6"
    d.beginPath()
    d.ellipse(308, 380, 120, 96, 0, Math.PI, 0)
    d.fill()
    d.fillStyle = "#2c1c18"
    d.beginPath()
    d.arc(308, 192, 58, Math.PI * 0.95, Math.PI * 2.05)
    d.fill()
    d.fillStyle = "#232b3a"
    d.beginPath()
    d.roundRect(610, 92, 322, 330, 18)
    d.fill()
    d.strokeStyle = "#39435a"
    d.lineWidth = 18
    d.beginPath()
    d.arc(771, 220, 70, 0, 7)
    d.stroke()
    d.strokeStyle = accent
    d.beginPath()
    d.arc(771, 220, 70, -1.57, 3.7)
    d.stroke()
    d.fillStyle = "#fff"
    d.textAlign = "center"
    d.font = "800 50px Segoe UI"
    d.fillText("86", 771, 238)
    ;(
      [
        ["#5fd39a", 230],
        [accent, 180],
        ["#7fb0ff", 205],
      ] as [string, number][]
    ).forEach(([c, L], i) => {
      d.fillStyle = "#39435a"
      d.fillRect(650, 330 + i * 26, 242, 10)
      d.fillStyle = c
      d.fillRect(650, 330 + i * 26, L, 10)
    })
    d.fillStyle = accent
    for (let i = 0; i < 58; i++) {
      const k = 8 + Math.abs(Math.sin(i * 0.7) * Math.sin(i * 0.23)) * 76
      d.fillRect(32 + i * 15.6, 488 - k / 2, 7, k)
    }
  }
  const screenTex = tex(960, 560, paintScreen)

  const wood = M(0xffffff, { map: woodTex, roughness: 0.5 }),
    frame = M(0xb9763a, { roughness: 0.55 }),
    cap = M(0xd9d6e6, { roughness: 0.9 }),
    navy = M(0x343b52, { roughness: 0.95 }),
    navy2 = M(0x475069, { roughness: 0.95 }),
    black = M(0x272a35, { roughness: 0.5 }),
    metal = M(0x33363f, { metalness: 0.7, roughness: 0.35 }),
    white = M(0xe9e8f2, { roughness: 0.45 }),
    leafM = M(0xffffff, { roughness: 0.6, side: T.DoubleSide })

  // floor and walls
  box(8.6, 0.34, 8.6, cap, 0, -0.36, 0, 0)
  const fl = add(new T.PlaneGeometry(8, 8), M(0xffffff, { map: floorTex, roughness: 0.48 }), 0, 0.003, 0)
  fl.rotation.x = -Math.PI / 2
  fl.castShadow = false
  box(0.3, 5.2, 8.6, wallM, -4.15, -0.02, 0, 0)
  const sh = new T.Shape(
      [
        [-4, 0],
        [4.3, 0],
        [4.3, 5.2],
        [-4, 5.2],
      ].map(([x, y]) => new T.Vector2(x, y)),
    ),
    wins = [-2.45, 0, 2.45],
    WW = 1.95,
    W0 = 1.35,
    W1 = 4.65
  wins.forEach((x) =>
    sh.holes.push(
      new T.Path(
        [
          [x - WW / 2, W0],
          [x - WW / 2, W1],
          [x + WW / 2, W1],
          [x + WW / 2, W0],
        ].map(([x, y]) => new T.Vector2(x, y)),
      ),
    ),
  )
  add(new T.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: false }), wallM, 0, -0.02, -4.3)
  box(0.36, 0.1, 8.66, cap, -4.15, 5.18, 0, 0)
  box(8.66, 0.1, 0.36, cap, 0, 5.18, -4.15, 0)
  box(0.36, 5.5, 0.06, cap, -4.15, -0.3, 4.31, 0)
  box(0.06, 5.5, 0.36, cap, 4.31, -0.3, -4.15, 0)
  box(0.07, 0.24, 8, frame, -3.97, 0, 0, 0)
  box(8, 0.24, 0.07, frame, 0, 0, -3.97, 0)
  const glass = new T.MeshStandardMaterial({ color: 0x3e4fa8, emissive: 0x3d4fb4, emissiveIntensity: 0.75, roughness: 0.15 })
  wins.forEach((x) => {
    const g = add(new T.PlaneGeometry(WW, W1 - W0), glass, x, (W0 + W1) / 2, -4.16)
    g.castShadow = false
    for (const k of [-0.5, -1 / 6, 1 / 6, 0.5]) box(0.085, W1 - W0, 0.16, frame, x + k * (WW - 0.08), W0, -4.04, 0)
    for (const y of [W0, (W0 + W1) / 2 + 0.1, W1 - 0.085]) box(WW, 0.085, 0.16, frame, x, y, -4.04, 0)
    box(WW + 0.2, 0.07, 0.32, cap, x, W0 - 0.07, -3.95, 0.02)
  })

  // poster with a light behind it
  let count = G.children.length
  const added = () => {
    const list = G.children.slice(count)
    count = G.children.length
    return list
  }
  const neonM = glow(0xffffff, 1.9)
  const neon = add(new T.BoxGeometry(0.03, 2.16, 1.56), neonM, -3.97, 2.95, 2.1)
  neon.castShadow = false
  box(0.07, 2.06, 1.46, black, -3.92, 1.92, 2.1, 0.01)
  const po = add(new T.PlaneGeometry(1.34, 1.94), M(0xffffff, { map: posterTex, roughness: 0.8 }), -3.88, 2.95, 2.1)
  po.rotation.y = Math.PI / 2

  const posterParts = added()

  // shelves
  const shelf = (y: number, z: number, L: number) => box(0.95, 0.13, L, wood, -3.5, y, z, 0.02)
  shelf(2.75, -2.2, 2.9)
  shelf(3.65, -2.45, 2.9)
  const cols = [0xd8d2dc, 0x6d3f5d, 0xc9b7a8, 0x3c4668, 0xe9e1d6, 0x8b5a6b]
  for (let i = 0; i < 6; i++) box(0.55, 0.5 + rnd(i) * 0.12, 0.105, M(cols[i]), -3.55, 2.88, -1 - i * 0.12, 0.01)
  box(0.5, 0.34, 0.62, M(0xcaa79b), -3.5, 2.88, -2.15, 0.05)
  for (let i = 0; i < 5; i++) box(0.62 - rnd(i + 3) * 0.1, 0.1, 0.8 - rnd(i) * 0.14, M(cols[(i + 1) % 6]), -3.5, 2.88 + i * 0.1, -3.1, 0.01)
  const fr = grp(-3.5, 3.78, -1.75, Math.PI / 2)
  fr.rotation.z = 0
  const f1 = box(0.62, 0.74, 0.05, white, 0, 0, 0, 0.01, fr)
  f1.rotation.x = -0.18
  const f2 = add(new T.PlaneGeometry(0.5, 0.62), M(0x4a3b42), 0, 0.375, 0.032, fr)
  f2.rotation.x = -0.18
  cyl(0.28, 0.22, 0.5, white, -3.5, 3.78, -3.2)

  const shelfParts = added()

  // sofa
  const so = grp(-3, 0, 1.85)
  box(1.65, 0.42, 3.5, navy, 0, 0.2, 0, 0.1, so)
  box(0.46, 1.5, 3.5, navy, -0.66, 0.3, 0, 0.16, so)
  for (const z of [-0.72, 0.72]) box(1.2, 0.32, 1.4, navy2, 0.2, 0.6, z, 0.12, so)
  for (const z of [-1.62, 1.62]) {
    box(1.65, 0.84, 0.44, navy, 0.02, 0.22, z, 0.17, so)
    for (const x of [-0.6, 0.65]) cyl(0.05, 0.04, 0.22, metal, x, 0, z, so, 12)
  }
  const cushion = M(0xffffff, { roughness: 0.95 })
  const cu = box(0.24, 0.74, 0.74, cushion, -0.28, 0.9, 1, 0.11, so)
  cu.rotation.z = 0.22

  // desk
  const dk = grp(-0.35, 0, -2.95)
  box(4.1, 0.15, 1.6, wood, 0, 1.5, 0, 0.03, dk)
  box(1.1, 0.5, 1.35, wood, 1.35, 1, 0, 0.03, dk)
  box(0.9, 0.03, 0.03, metal, 1.35, 1.25, 0.69, 0.01, dk)
  for (const x of [-1.9, 1.9]) for (const z of [-0.65, 0.65]) box(0.1, 1.5, 0.1, metal, x, 0, z, 0.02, dk)
  const bezel = M(0xd6d8e2, { metalness: 0.3, roughness: 0.35 })
  const mo = new T.Group()
  mo.position.set(0.25, 1.65, -0.3)
  mo.rotation.y = 0.22
  dk.add(mo)
  cyl(0.34, 0.36, 0.04, white, 0, 0, 0, mo)
  box(0.13, 0.46, 0.07, white, 0, 0.02, -0.03, 0.02, mo)
  box(1.78, 1.2, 0.08, bezel, 0, 0.34, 0, 0.05, mo)
  const sc = add(new T.PlaneGeometry(1.66, 0.97), new T.MeshBasicMaterial({ map: screenTex, toneMapped: false }), 0, 1, 0.046, mo)
  sc.castShadow = false
  const kb = box(0.95, 0.035, 0.3, white, 0.3, 1.65, 0.42, 0.015, dk)
  kb.rotation.y = 0.1
  box(0.14, 0.05, 0.22, white, 1, 1.65, 0.42, 0.025, dk)
  box(0.55, 0.02, 0.75, M(0x23252e), 1.55, 1.65, 0.25, 0.01, dk)
  cyl(0.1, 0.08, 0.17, white, -0.85, 1.65, 0.3, dk)
  cyl(0.085, 0.085, 0.01, M(0x3c1f12), -0.85, 1.815, 0.3, dk)
  const ring = add(new T.TorusGeometry(0.055, 0.015, 8, 18), white, -0.74, 1.735, 0.3, dk)
  cyl(0.17, 0.19, 0.12, white, -1.5, 1.65, -0.25, dk)
  cyl(0.022, 0.022, 0.62, frame, -1.5, 1.72, -0.25, dk, 12)
  const bulbM = glow(0xffdca8, 3.4)
  const bulb = ball(0.2, bulbM, -1.5, 2.48, -0.25, dk)
  bulb.castShadow = false

  // chair
  const seat = navy.clone(),
    ch = grp(-0.35, 0, -0.85, 2.65)
  for (let i = 0; i < 5; i++) {
    const a = i * 1.2566,
      l = box(0.72, 0.06, 0.09, metal, Math.cos(a) * 0.34, 0.1, -Math.sin(a) * 0.34, 0.02, ch)
    l.rotation.y = a
    ball(0.065, black, Math.cos(a) * 0.68, 0.065, -Math.sin(a) * 0.68, ch)
  }
  cyl(0.05, 0.05, 0.7, metal, 0, 0.12, 0, ch, 16)
  box(1.12, 0.2, 1.08, seat, 0, 0.82, 0, 0.09, ch)
  const bk = box(1.06, 1.55, 0.17, seat, 0, 1.02, -0.56, 0.08, ch)
  bk.rotation.x = -0.13
  for (const x of [-0.6, 0.6]) {
    box(0.13, 0.08, 0.76, black, x, 1.28, -0.02, 0.035, ch)
    box(0.05, 0.46, 0.06, metal, x, 0.86, 0.18, 0.01, ch)
  }

  // round table
  const tb = grp(-0.35, 0, 2.15)
  const pts: T.Vector2[] = []
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * 6.2832,
      r = 0.86 + Math.sin(a * 3 + 1) * 0.035 + Math.sin(a * 5) * 0.025
    pts.push(new T.Vector2(Math.cos(a) * r, Math.sin(a) * r))
  }
  const top = add(
    new T.ExtrudeGeometry(new T.Shape(pts), { depth: 0.15, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 }),
    [M(0xffffff, { map: sliceTex, roughness: 0.55 }), M(0x4a2c1c)],
    0,
    0.98,
    0,
    tb,
  )
  top.rotation.x = Math.PI / 2
  sliceTex.wrapS = sliceTex.wrapT = T.RepeatWrapping
  sliceTex.repeat.set(0.56, 0.56)
  sliceTex.offset.set(0.5, 0.5)
  for (let i = 0; i < 3; i++)
    for (const s of [-0.13, 0.13]) {
      const a = i * 2.094 + 0.5 + s,
        m = cyl(0.018, 0.018, 0.86, metal, Math.cos(a) * 0.6, 0, Math.sin(a) * 0.6, tb, 8)
      m.rotation.z = -Math.cos(a) * 0.1
      m.rotation.x = Math.sin(a) * 0.1
    }
  cyl(0.13, 0.09, 0.17, black, -0.05, 1, -0.05, tb)
  const wax = cyl(0.11, 0.11, 0.01, glow(0xffb63d, 3), -0.05, 1.165, -0.05, tb)
  wax.castShadow = false

  // music corner
  const cs = grp(3.2, 0, 2.05)
  box(1.15, 0.2, 2.5, wood, 0, 0.62, 0, 0.02, cs)
  box(1, 0.5, 0.12, wood, 0, 0.12, -1.05, 0.02, cs)
  box(1, 0.5, 0.12, wood, 0, 0.12, 1.05, 0.02, cs)
  box(1.05, 0.1, 2.3, wood, 0, 0.06, 0, 0.02, cs)
  const ne = box(0.04, 0.07, 2.05, neonM, 0.46, 0.17, 0, 0.01, cs)
  ne.castShadow = false
  for (const z of [-1.72, 1.72]) {
    box(0.82, 2, 0.78, black, 0, 0, z, 0.04, cs)
    for (const [y, r] of [
      [0.6, 0.24],
      [1.15, 0.24],
      [1.62, 0.11],
    ]) {
      const c = cyl(r, r, 0.03, M(0x474c5c, { roughness: 0.6 }), 0.42, y - 0.015, z, cs)
      c.rotation.z = Math.PI / 2
      const e = cyl(r * 0.35, r * 0.35, 0.035, metal, 0.43, y - 0.015, z, cs)
      e.rotation.z = Math.PI / 2
    }
  }
  box(0.82, 0.12, 1.05, M(0xb47a45, { roughness: 0.5 }), 0, 0.82, -0.35, 0.03, cs)
  const disc = cyl(0.35, 0.35, 0.03, M(0x15161b, { roughness: 0.25 }), 0, 0.94, -0.43, cs)
  const labelM = M(0xe7a06a)
  const lab = cyl(0.12, 0.12, 0.034, labelM, 0, 0.94, -0.43, cs)
  const dot = box(0.05, 0.038, 0.02, white, 0.07, 0.94, -0.43, 0.005, cs)
  const arm = box(0.03, 0.03, 0.46, white, 0.28, 0.99, -0.02, 0.01, cs)
  arm.rotation.y = -0.35
  const leaf = new T.SphereGeometry(1, 8, 6),
    sprout = M(0x4c9a3f)
  cyl(0.13, 0.1, 0.18, white, -0.05, 0.82, 0.72, cs)
  for (let i = 0; i < 22; i++) {
    const a = i * 2.4,
      m = add(leaf, sprout, -0.05 + Math.cos(a) * 0.1 * (i % 3), 1.06 + rnd(i) * 0.1, 0.72 + Math.sin(a) * 0.1 * (i % 3), cs)
    m.scale.set(0.035, 0.1, 0.02)
    m.rotation.set(Math.sin(a) * 0.7, a, Math.cos(a) * 0.7)
  }

  // plant
  const pl = grp(3.1, 0, -2.75)
  cyl(0.5, 0.38, 0.85, white, 0, 0, 0, pl)
  cyl(0.45, 0.45, 0.02, M(0x2a1a12), 0, 0.84, 0, pl)
  const lg = new T.Shape()
  lg.moveTo(0, 0)
  lg.quadraticCurveTo(0.1, 0.32, 0, 0.92)
  lg.quadraticCurveTo(-0.1, 0.32, 0, 0)
  const LG = new T.ShapeGeometry(lg, 8),
    pa = LG.attributes.position
  for (let i = 0; i < pa.count; i++) {
    const y = pa.getY(i)
    pa.setZ(i, y * y * 0.42)
  }
  LG.computeVertexNormals()
  const heads = [
      [0, 3.3, 0],
      [0.38, 2.85, 0.18],
      [-0.36, 2.95, 0.1],
      [0.1, 2.6, -0.32],
      [-0.1, 2.45, 0.42],
    ],
    N = 30,
    LI = new T.InstancedMesh(LG, leafM, heads.length * N),
    o = new T.Object3D(),
    col = new T.Color()
  heads.forEach(([x, y, z], h) => {
    const a = new T.Vector3(x * 0.15, 0.8, z * 0.15),
      b = new T.Vector3(x, y, z),
      s = cyl(0.035, 0.055, a.distanceTo(b), M(0x6b4a30), 0, 0, 0, pl, 10)
    s.position.copy(a).lerp(b, 0.5)
    s.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize())
    for (let i = 0; i < N; i++) {
      const q = i * 2.39996,
        e = 0.35 + (i / N) * 1.45
      o.position.set(x, y, z)
      o.rotation.set(0, 0, 0)
      o.rotateY(q)
      o.rotateX(e)
      o.scale.setScalar(0.75 + rnd(i + h * 9) * 0.4)
      o.updateMatrix()
      LI.setMatrixAt(h * N + i, o.matrix)
      LI.setColorAt(h * N + i, col.setHSL(0.3 + rnd(i + h) * 0.05, 0.5, 0.36 + rnd(i * 3 + h) * 0.22))
    }
  })
  LI.castShadow = LI.receiveShadow = true
  pl.add(LI)

  // The objects of SPOTS. Under the mouse they get a bright edge: a slightly bigger copy, seen from the inside.
  const spotParts: T.Object3D[][] = [[ch, mo], posterParts, [so], shelfParts, [pl]],
    edgeM = new T.MeshBasicMaterial({ color: 0xffe3c2, side: T.BackSide, toneMapped: false }),
    edges = spotParts.map((parts) => {
      const solid: T.Mesh[] = []
      for (const o of parts)
        o.traverse((m) => {
          if (m instanceof T.Mesh && !(m instanceof T.InstancedMesh) && m.geometry.type !== "PlaneGeometry") solid.push(m)
        })
      return solid.map((m) => {
        const geo = m.geometry.clone(),
          p = geo.attributes.position,
          n = geo.attributes.normal
        for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * 0.04, p.getY(i) + n.getY(i) * 0.04, p.getZ(i) + n.getZ(i) * 0.04)
        const edge = new T.Mesh(geo, edgeM)
        edge.visible = false
        edge.raycast = () => {}
        m.add(edge)
        return edge
      })
    }),
    // what lights up a little with the edge, and how much
    warm: [number, T.MeshStandardMaterial, number][] = [
      [0, seat, 0.16],
      [0, bezel, 0.45],
      [2, navy, 0.16],
      [2, navy2, 0.16],
      [4, leafM, 0.14],
    ]

  // lights: cool evening outside, warm room
  const sky = new T.HemisphereLight(0xffffff, 0x3a2448, 1.15)
  S.add(sky)
  const sun = new T.DirectionalLight(0xc7c9ff, 1.25)
  sun.position.set(3.5, 11, 7)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 30 })
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.03
  sun.shadow.radius = 6
  S.add(sun)
  const P = (c: number, k: number, d: number, x: number, y: number, z: number, s = false) => {
    const l = new T.PointLight(c, k, d, 2)
    l.position.set(x, y, z)
    if (s) {
      l.castShadow = true
      l.shadow.mapSize.set(1024, 1024)
      l.shadow.bias = -0.004
      l.shadow.normalBias = 0.05
      l.shadow.radius = 5
    }
    G.add(l)
    return l
  }
  const lamps = [P(0xffa763, 26, 11, -1.85, 2.75, -2.9, true), P(0xffa763, 22, 10, -0.6, 4.4, -0.6)]
  const neonLights = [P(0xffffff, 1.5, 4, -3.5, 3, 2.1), P(0xffffff, 2.2, 3, 4, 0.35, 2.05)]
  const cd = P(0xffa23a, 2, 3, -0.4, 1.5, 2.1)
  const blob = tex(256, 256, (d) => {
    const g = d.createRadialGradient(128, 128, 30, 128, 128, 128)
    g.addColorStop(0, "rgba(255,255,255,.85)")
    g.addColorStop(0.55, "rgba(255,255,255,.5)")
    g.addColorStop(1, "rgba(255,255,255,0)")
    d.fillStyle = g
    d.fillRect(0, 0, 256, 256)
  })
  const gr = new T.Mesh(new T.PlaneGeometry(14.5, 14.5), new T.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }))
  gr.rotation.x = -Math.PI / 2
  gr.position.set(0, -0.5, 0)
  G.add(gr)

  /** Colours everything that follows the theme. Wood, plants and lamps keep their own colours. */
  const paint = (colours: RoomColours) => {
    accent = colours.accent
    const room = new T.Color(colours.room),
      light = new T.Color(accent),
      blend = (from: T.ColorRepresentation, to: T.Color, k: number) => new T.Color(from).lerp(to, k)
    wallM.color.set(colours.wall)
    navy.color.set(colours.sofa)
    navy2.color.copy(blend(colours.sofa, white.color, 0.1))
    seat.color.copy(navy.color)
    cap.color.copy(blend(0xe6dfda, light, 0.28))
    cushion.color.copy(light)
    labelM.color.copy(light)
    glass.color.set(colours.window)
    glass.emissive.set(colours.window)
    for (const l of lamps) l.color.set(colours.lamp)
    bulbM.emissive.copy(blend(colours.lamp, white.color, 0.5))
    for (const [, m] of warm) m.emissive.copy(light)
    neonM.emissive.copy(light)
    for (const l of neonLights) l.color.copy(light)
    sky.color.copy(blend(0xe8e4ff, light, 0.25))
    sky.groundColor.copy(blend(0x1a1210, room, 0.5))
    sun.color.copy(blend(0xe6e2ff, light, 0.2))
    gr.material.color.copy(room).multiplyScalar(0.18)
    for (const [t, draw] of [
      [posterTex, paintPoster],
      [screenTex, paintScreen],
    ] as const) {
      const d = t.image.getContext("2d")
      if (d) draw(d, t.image.width, t.image.height)
      t.needsUpdate = true
    }
  }
  paint(first)

  const C = new T.PerspectiveCamera(20, 1, 1, 120),
    O = new OrbitControls(C, canvas),
    home = new T.Vector3(1, 0.84, 1).normalize()
  O.target.set(0, 1.75, 0)
  O.enableZoom = O.enablePan = false
  O.enableDamping = true
  O.dampingFactor = 0.06
  O.rotateSpeed = 0.6
  O.minAzimuthAngle = Math.PI / 4 - 0.72
  O.maxAzimuthAngle = Math.PI / 4 + 0.72
  O.minPolarAngle = 0.55
  O.maxPolarAngle = 1.38
  C.position.copy(home).multiplyScalar(36).add(O.target)
  interface Flight {
    spot: number
    k: number
    goal: number
    on: boolean
    near: boolean
    from: T.Vector3
    look0: T.Vector3
    pos: T.Vector3
    look1: T.Vector3
  }
  let fly: Flight | null = null
  // The picture fills the whole panel, but is centred on the free area between the logo and the text.
  const size = () => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      [top, ah] = area()
    if (!w || !h || ah < 1) return
    R.setSize(w, h, false)
    C.aspect = w / ah
    C.setViewOffset(w, ah, 0, -top, w, h)
    C.updateProjectionMatrix()
    if (fly) return
    const t = Math.tan(T.MathUtils.degToRad(10)),
      dist = Math.max(11.9 / 2 / t, 13.3 / 2 / t / C.aspect)
    C.position.sub(O.target).setLength(dist).add(O.target)
  }
  const observer = new ResizeObserver(size)
  observer.observe(canvas)
  size()
  const calm = matchMedia("(prefers-reduced-motion:reduce)").matches
  // hover and click
  const ray = new T.Raycaster(),
    pt = new T.Vector2(),
    V = new T.Vector3(),
    /** The place in SPOTS of the object that `o` is part of, or -1. */
    part = (o: T.Object3D | null) => {
      for (; o; o = o.parent) for (let i = 0; i < spotParts.length; i++) if (spotParts[i].includes(o)) return i
      return -1
    }
  const hit = (e: PointerEvent) => {
    const b = canvas.getBoundingClientRect()
    pt.set(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2)
    ray.setFromCamera(pt, C)
    const h = ray.intersectObjects(G.children, true)[0]
    return h ? part(h.object) : -1
  }
  let held = false,
    hot = -1,
    down: Corner | null = null,
    sway = 0,
    mix = 1,
    last = 0
  const setHot = (spot: number) => {
    canvas.style.cursor = held ? "grabbing" : spot < 0 ? "grab" : "pointer"
    if (spot === hot) return
    edges[hot]?.forEach((edge) => (edge.visible = false))
    edges[spot]?.forEach((edge) => (edge.visible = true))
    hot = spot
    onHover(spot < 0 ? null : spot)
  }
  O.addEventListener("start", () => {
    held = true
  })
  O.addEventListener("end", () => {
    held = false
  })
  canvas.style.cursor = "grab"
  canvas.addEventListener("pointerdown", (e) => {
    down = [e.clientX, e.clientY]
  })
  canvas.addEventListener("pointermove", (e) => {
    if (fly) return
    const dragged = down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6
    setHot(dragged ? -1 : hit(e))
  })
  canvas.addEventListener("pointerleave", (e) => {
    // A marker reports its own hover, and does so before this event.
    if (!markers().some((marker) => marker && marker.contains(e.relatedTarget as Node | null))) setHot(-1)
  })
  canvas.addEventListener("pointerup", (e) => {
    const d = down
    down = null
    if (!d || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 6) return
    if (fly && fly.goal > 0.5) leave()
    else {
      const spot = hit(e)
      if (spot >= 0) enter(spot)
    }
  })
  const ease = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2)
  // goal: 0 = the whole room, 1 = the object, up to MAX = closer to it
  const MAX = 1.42,
    enter = (spot: number, goal = 1) => {
      if (fly) {
        // On the way back from another object: finish that first.
        if (fly.spot === spot) fly.goal = goal
        return
      }
      setHot(-1)
      O.enabled = false
      O.enableDamping = false
      G.updateMatrixWorld(true)
      const { look, from, distance } = SPOTS[spot],
        to = spot ? G.localToWorld(new T.Vector3(...look)) : sc.getWorldPosition(new T.Vector3()),
        n = spot
          ? new T.Vector3(...from).transformDirection(G.matrixWorld)
          : new T.Vector3(-0.1, 0.2, 1).normalize().transformDirection(sc.matrixWorld),
        away = spot ? distance * Math.max(1, 1.15 / C.aspect) : Math.max(3.05 / 0.3527 / C.aspect, 2.15 / 0.3527)
      fly = {
        spot,
        k: 0,
        goal,
        on: false,
        near: false,
        from: C.position.clone(),
        look0: O.target.clone(),
        pos: to.clone().addScaledVector(n, away),
        look1: to.clone().add(new T.Vector3(0, spot ? 0 : -0.12, 0)),
      }
    }
  const leave = () => {
    if (fly) fly.goal = 0
  }
  // wheel forward moves in, wheel back moves out; at either end the page scrolls as usual
  canvas.addEventListener(
    "wheel",
    (e) => {
      const now = fly ? fly.goal : 0,
        to = Math.max(0, Math.min(MAX, now - e.deltaY * (e.deltaMode ? 33 : 1) * 0.0022))
      if (to === now) return
      e.preventDefault()
      enter(fly ? fly.spot : 0, to < 0.03 ? 0 : to)
    },
    { passive: false },
  )
  const cor = (): Corner[] => {
    const b = canvas.getBoundingClientRect()
    return [
      [-0.83, 0.485],
      [0.83, 0.485],
      [0.83, -0.485],
      [-0.83, -0.485],
    ].map(([x, y]) => {
      V.set(x, y, 0).applyMatrix4(sc.matrixWorld).project(C)
      return [((V.x + 1) / 2) * b.width, ((1 - V.y) / 2) * b.height] as Corner
    })
  }
  /** Keeps the markers on their objects. */
  const placeMarkers = () => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    markers().forEach((marker, i) => {
      if (!marker) return
      G.localToWorld(V.set(...SPOTS[i].at)).project(C)
      marker.style.transform = `translate(${((V.x + 1) / 2) * w}px, ${((1 - V.y) / 2) * h}px)`
    })
  }
  let request = 0
  const frameFn = (n: number) => {
    const dt = Math.min(0.05, (n - last) / 1000 || 0)
    last = n
    if (!calm) {
      if (!fly) {
        mix += ((held || hot >= 0 ? 0 : 1) - mix) * dt * 2
        sway += dt * mix
        G.rotation.y = Math.sin(sway * 0.42) * 0.11
      }
      lab.rotation.y = disc.rotation.y -= dt * 2
      dot.position.set(Math.cos(-disc.rotation.y) * 0.07, dot.position.y, -0.43 + Math.sin(-disc.rotation.y) * 0.07)
      cd.intensity = 2 + Math.sin(n * 0.009) * 0.25 + Math.sin(n * 0.023) * 0.2
    }
    for (const [spot, m, k] of warm) m.emissiveIntensity += ((hot === spot ? k : 0) - m.emissiveIntensity) * Math.min(1, dt * 10)
    if (fly) {
      const gap = fly.goal - fly.k,
        step = calm ? 9 : dt / 1.5
      fly.k += Math.max(-step, Math.min(step, gap))
      const e = ease(Math.min(1, fly.k)),
        more = Math.max(0, fly.k - 1)
      C.position.lerpVectors(fly.from, fly.pos, e)
      V.lerpVectors(fly.look0, fly.look1, e)
      if (more) C.position.lerp(fly.look1, more * 0.9)
      C.lookAt(V)
      C.updateMatrixWorld()
      if (!fly.spot) {
        // The room gets darker around the monitor and the chair moves out of the way.
        R.toneMappingExposure = EXP - e * 0.77
        ch.position.set(-0.35 - e * 1.75, 0, -0.85 + e * 0.5)
        ch.rotation.y = 2.65 - e * 1.1
        if (fly.k > 0.8) onCorners(cor())
      }
      const on = fly.k > (fly.on ? 0.5 : 0.6),
        near = fly.k > 0.95
      if (on !== fly.on) {
        fly.on = on
        if (on) onEnter(fly.spot)
        else onLeave()
      }
      if (near !== fly.near) {
        fly.near = near
        onNear(near && !fly.spot)
      }
      if (fly.k <= 0 && fly.goal === 0) {
        fly = null
        R.toneMappingExposure = EXP
        O.enabled = O.enableDamping = true
      }
    } else {
      O.update()
      G.updateMatrixWorld()
      C.updateMatrixWorld()
      placeMarkers()
    }
    R.render(S, C)
    request = requestAnimationFrame(frameFn)
  }
  request = requestAnimationFrame(frameFn)
  const dispose = () => {
    cancelAnimationFrame(request)
    observer.disconnect()
    O.dispose()
    S.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      o.geometry.dispose()
      for (const m of [o.material].flat()) {
        m.map?.dispose()
        m.dispose()
      }
    })
    R.dispose()
    R.forceContextLoss()
    canvas.remove()
  }
  return { enter: (spot: number) => enter(spot), hover: (spot: number) => !fly && setHot(spot), leave, paint, dispose }
}
