import { useCallback, useEffect, useRef, useState } from "react"
import type { FaceLandmarker, FaceLandmarkerResult } from "@mediapipe/tasks-vision"
import type { FacialMetrics } from "../types"

/**
 * Eye contact and facial expression from the candidate's own camera, using MediaPipe Face Landmarker.
 * Everything runs in the browser: no frame or image ever leaves the device, only the final percentages
 * are saved with the answer.
 *
 * The model (~3.7 MB) and its WebAssembly runtime load the first time the camera is on in Speak mode.
 * If they cannot load (offline, old browser), the interview carries on without these numbers.
 */

const VERSION = "1.2.3" // keep in step with package.json
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task"

/** About 5 checks a second: enough for percentages, light on laptops. */
const INTERVAL_MS = 200
/** Fewer checks than this (about 2 s of camera time) and the answer gets no facial numbers. */
const MIN_SAMPLES = 10

// Head turned further than this, or eyes clearly to one side, counts as looking away.
// Looking at the screen just under the camera still counts as eye contact, as it does on a real video call.
// Tuned on sample portraits: faces looking at the camera read 0-9° yaw and up to ~23° pitch (the model reads
// most frontal faces as tilted slightly up), while a face turned to look past the camera read ~20° yaw.
const MAX_YAW_DEG = 15
const MAX_PITCH_DEG = 25
const MAX_SIDE_GAZE = 0.55
const MAX_UP_GAZE = 0.55
const MAX_DOWN_GAZE = 0.7
const SMILE = 0.35
const TENSE = 0.4

export type FaceTrackingStatus = "off" | "loading" | "ready" | "failed"

let landmarkerPromise: Promise<FaceLandmarker> | null = null

function loadLandmarker(): Promise<FaceLandmarker> {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision")
      const fileset = await FilesetResolver.forVisionTasks(WASM_URL)
      const options = (delegate: "GPU" | "CPU") => ({
        baseOptions: { modelAssetPath: MODEL_URL, delegate },
        runningMode: "VIDEO" as const,
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      })
      try {
        return await FaceLandmarker.createFromOptions(fileset, options("GPU"))
      } catch {
        return await FaceLandmarker.createFromOptions(fileset, options("CPU"))
      }
    })()
    // A failed load can be tried again later (for example after the network comes back).
    landmarkerPromise.catch(() => {
      landmarkerPromise = null
    })
  }
  return landmarkerPromise
}

export interface FaceFrame {
  face: boolean
  eyeContact: boolean
  smiling: boolean
  tense: boolean
}

/** Reads one landmarker result: is a face there, is it facing the camera, smiling, tense. */
export function readFrame(result: FaceLandmarkerResult): FaceFrame {
  if (!result.faceLandmarks.length) return { face: false, eyeContact: false, smiling: false, tense: false }

  const b: Record<string, number> = {}
  for (const c of result.faceBlendshapes[0]?.categories ?? []) b[c.categoryName] = c.score
  const v = (name: string) => b[name] ?? 0

  // Head pose from the 4x4 face transform (column-major): yaw = turn left/right, pitch = nod up/down.
  let yaw = 0
  let pitch = 0
  const m = result.facialTransformationMatrixes?.[0]?.data
  if (m && m.length >= 11) {
    yaw = (Math.asin(Math.max(-1, Math.min(1, -m[2]))) * 180) / Math.PI
    pitch = (Math.atan2(m[6], m[10]) * 180) / Math.PI
  }

  // Both eyes looking the same way (left or right) means the eyes are off to the side.
  const lookLeft = Math.min(v("eyeLookOutLeft"), v("eyeLookInRight"))
  const lookRight = Math.min(v("eyeLookInLeft"), v("eyeLookOutRight"))
  const side = Math.max(lookLeft, lookRight)
  const up = (v("eyeLookUpLeft") + v("eyeLookUpRight")) / 2
  const down = (v("eyeLookDownLeft") + v("eyeLookDownRight")) / 2
  const blink = (v("eyeBlinkLeft") + v("eyeBlinkRight")) / 2

  const facing = Math.abs(yaw) <= MAX_YAW_DEG && Math.abs(pitch) <= MAX_PITCH_DEG
  // A blink is not looking away; it keeps whatever the gaze was.
  const gazeOk = blink > 0.5 || (side <= MAX_SIDE_GAZE && up <= MAX_UP_GAZE && down <= MAX_DOWN_GAZE)

  const smiling = (v("mouthSmileLeft") + v("mouthSmileRight")) / 2 >= SMILE
  const tense =
    !smiling &&
    ((v("browDownLeft") + v("browDownRight")) / 2 >= TENSE || (v("mouthPressLeft") + v("mouthPressRight")) / 2 >= TENSE || v("browInnerUp") >= 0.55)

  return { face: true, eyeContact: facing && gazeOk, smiling, tense }
}

interface Counts {
  samples: number
  face: number
  eye: number
  smile: number
  tense: number
}
const empty = (): Counts => ({ samples: 0, face: 0, eye: 0, smile: 0, tense: 0 })

/** Turns the counts for one answer into the numbers saved with it. Null when there was too little camera time. */
export function summarise(c: Counts): FacialMetrics | null {
  if (c.samples < MIN_SAMPLES) return null
  const pct = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 100) : 0)
  const eyeContactPercent = pct(c.eye, c.samples)
  const faceVisiblePercent = pct(c.face, c.samples)
  const smilePercent = pct(c.smile, c.face)
  const tensePercent = pct(c.tense, c.face)
  // An estimate, not a diagnosis: tense expressions weigh most, looking away adds a little.
  const nervousPercent = Math.min(100, Math.round(tensePercent * 0.7 + (100 - eyeContactPercent) * 0.3))
  const dominantExpression = faceVisiblePercent < 50 ? "Not visible" : smilePercent >= 30 ? "Smiling" : tensePercent >= 40 ? "Tense" : "Neutral"
  return { nervousPercent, dominantExpression, eyeContactPercent, smilePercent, faceVisiblePercent, samples: c.samples }
}

/**
 * @param getVideo  returns the self-view <video> element
 * @param enabled   camera is on in Speak mode: the model loads and the live eye-contact badge runs
 * @param counting  the answer is being recorded: frames count towards this answer's numbers
 */
export function useFaceTracking(getVideo: () => HTMLVideoElement | null, enabled: boolean, counting: boolean) {
  const [status, setStatus] = useState<FaceTrackingStatus>("off")
  /** Live: null = no reading yet (no face model, no camera), true/false = looking at the camera right now. */
  const [lookingNow, setLookingNow] = useState<boolean | null>(null)
  const counts = useRef<Counts>(empty())
  const countingRef = useRef(counting)
  countingRef.current = counting

  useEffect(() => {
    if (!enabled) {
      setStatus("off")
      setLookingNow(null)
      return
    }
    let alive = true
    let timer: number | null = null
    let lastTs = 0
    let last: boolean | null = null
    setStatus("loading")

    loadLandmarker()
      .then((landmarker) => {
        if (!alive) return
        setStatus("ready")
        timer = window.setInterval(() => {
          const video = getVideo()
          if (!video || video.readyState < 2 || !video.videoWidth) return
          // detectForVideo needs strictly increasing timestamps.
          const ts = Math.max(performance.now(), lastTs + 1)
          lastTs = ts
          let frame: FaceFrame
          try {
            frame = readFrame(landmarker.detectForVideo(video, ts))
          } catch {
            return
          }
          if (countingRef.current) {
            const c = counts.current
            c.samples++
            if (frame.face) c.face++
            if (frame.eyeContact) c.eye++
            if (frame.smiling) c.smile++
            if (frame.tense) c.tense++
          }
          if (frame.eyeContact !== last) {
            last = frame.eyeContact
            setLookingNow(frame.eyeContact)
          }
        }, INTERVAL_MS)
      })
      .catch(() => {
        if (alive) setStatus("failed")
      })

    return () => {
      alive = false
      if (timer !== null) window.clearInterval(timer)
    }
  }, [enabled, getVideo])

  /** This answer's numbers so far (null if the camera saw too little). */
  const snapshot = useCallback(() => summarise(counts.current), [])
  /** Start counting a new answer from zero. */
  const reset = useCallback(() => {
    counts.current = empty()
  }, [])

  return { status, lookingNow, snapshot, reset }
}
