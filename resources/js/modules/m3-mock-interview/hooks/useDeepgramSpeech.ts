import { useCallback, useEffect, useRef, useState } from "react"
import type { Language } from "../types"
import { LONG_PAUSE_MS } from "../services/speechAnalysis"
import { getLiveTranscriptionToken } from "../services/interviewService"
import { waitUntilSilent } from "./useSpeechRecognition"

type RecognitionError = "not-allowed" | "network" | "other" | null

/** How long to wait for Deepgram to accept the connection before giving up on it. */
const CONNECT_TIMEOUT_MS = 6000
/** How long `stop` waits for the last words after the audio ends. */
const FLUSH_TIMEOUT_MS = 2500
const NO_FILLERS: Record<string, number> = {}

export const deepgramSupported = () =>
  typeof window !== "undefined" &&
  typeof WebSocket !== "undefined" &&
  typeof MediaRecorder !== "undefined" &&
  Boolean(navigator.mediaDevices?.getUserMedia)

/**
 * Live speech-to-text streamed straight from the browser to Deepgram (Nova-2, which keeps "um" / "uh"; Nova-3 drops them), for the candidate's answer.
 * Same shape as useSpeechRecognition, so the room can use either. Unlike the browser recogniser it keeps
 * "um" / "uh", works in every modern browser, and handles Malay.
 * - The server hands out a 30-second token; the real key never reaches the browser.
 * - `start` resolves to false when Deepgram cannot be reached, so the caller can fall back to the browser.
 * - `onDrop` is called if the connection breaks while the candidate is still answering.
 * - `stop` sends the end of the audio and keeps the last words that come back; `abort` drops them.
 */
export function useDeepgramSpeech(language: Language, onDrop?: () => void) {
  const supported = deepgramSupported()
  const [listening, setListening] = useState(false)
  const [transcript, setTranscriptState] = useState("")
  const [interim, setInterim] = useState("")
  const [longPauses, setLongPauses] = useState(0)
  const [error, setError] = useState<RecognitionError>(null)

  const transcriptRef = useRef("")
  const socketRef = useRef<WebSocket | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const startToken = useRef(0)
  const lastSpeechAt = useRef<number | null>(null)
  const langRef = useRef(language === "ms-MY" ? "ms" : "en")
  const onDropRef = useRef(onDrop)
  onDropRef.current = onDrop

  const setTranscript = useCallback((text: string) => {
    transcriptRef.current = text
    setTranscriptState(text)
  }, [])

  const releaseMic = useCallback(() => {
    const rec = recorderRef.current
    if (rec && rec.state !== "inactive") {
      rec.ondataavailable = null
      try {
        rec.stop()
      } catch {
        /* ignore */
      }
    }
    recorderRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
  }, [])

  /** Closes the connection now, without waiting for words still being processed. */
  const closeSocket = useCallback(() => {
    const ws = socketRef.current
    socketRef.current = null
    if (!ws) return
    ws.onmessage = null
    ws.onclose = null
    ws.onerror = null
    try {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "CloseStream" }))
      ws.close()
    } catch {
      /* ignore */
    }
  }, [])

  const handleMessage = useCallback(
    (event: MessageEvent) => {
      let data: any
      try {
        data = JSON.parse(String(event.data))
      } catch {
        return
      }
      if (data?.type !== "Results") return
      const text = String(data.channel?.alternatives?.[0]?.transcript ?? "").trim()
      if (text) {
        const now = Date.now()
        if (lastSpeechAt.current !== null && now - lastSpeechAt.current >= LONG_PAUSE_MS) setLongPauses((n) => n + 1)
        lastSpeechAt.current = now
      }
      if (data.is_final) {
        if (text) {
          const prev = transcriptRef.current.trim()
          setTranscript(prev ? `${prev} ${text}` : text)
        }
        setInterim("")
      } else {
        setInterim(text)
      }
    },
    [setTranscript],
  )

  /** Opens the mic and the Deepgram stream. Resolves to false if Deepgram could not be reached. */
  const start = useCallback(async (): Promise<boolean> => {
    if (!supported) return false
    const token = ++startToken.current
    setError(null)
    // Never listen while the interviewer is talking, or her words end up in the answer.
    await waitUntilSilent()
    if (token !== startToken.current) return true
    closeSocket()
    releaseMic()

    let media: MediaStream
    try {
      media = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false })
    } catch {
      setError("not-allowed")
      return true // the mic itself is blocked: the browser recogniser would fail the same way
    }
    if (token !== startToken.current) {
      media.getTracks().forEach((t) => t.stop())
      return true
    }

    let ws: WebSocket
    try {
      const grant = await getLiveTranscriptionToken()
      const params = new URLSearchParams({
        model: grant.model || "nova-2",
        language: langRef.current,
        interim_results: "true",
        punctuate: "true",
        smart_format: "true",
        filler_words: "true",
      })
      ws = new WebSocket(`wss://api.deepgram.com/v1/listen?${params}`, ["bearer", grant.token])
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error("timeout")), CONNECT_TIMEOUT_MS)
        ws.onopen = () => {
          window.clearTimeout(timer)
          resolve()
        }
        ws.onerror = ws.onclose = () => {
          window.clearTimeout(timer)
          reject(new Error("closed"))
        }
      })
    } catch {
      media.getTracks().forEach((t) => t.stop())
      return false
    }
    if (token !== startToken.current) {
      media.getTracks().forEach((t) => t.stop())
      ws.close()
      return true
    }

    socketRef.current = ws
    streamRef.current = media
    ws.onmessage = handleMessage
    ws.onerror = null
    ws.onclose = () => {
      // Closed by Deepgram or the network while the candidate is still answering.
      if (socketRef.current !== ws) return
      socketRef.current = null
      releaseMic()
      setListening(false)
      setInterim("")
      onDropRef.current?.()
    }

    const type = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t))
    const rec = new MediaRecorder(media, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined)
    rec.ondataavailable = (e) => {
      if (e.data.size > 0 && ws.readyState === WebSocket.OPEN) ws.send(e.data)
    }
    rec.start(250)
    recorderRef.current = rec
    lastSpeechAt.current = null
    setListening(true)
    return true
  }, [closeSocket, handleMessage, releaseMic, supported])

  /** Stops listening; words Deepgram is still working on are added when they arrive. */
  const stop = useCallback(() => {
    startToken.current++
    lastSpeechAt.current = null
    setListening(false)
    const ws = socketRef.current
    socketRef.current = null
    const rec = recorderRef.current
    const finish = () => {
      if (!ws) return
      ws.onclose = null
      try {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "CloseStream" }))
      } catch {
        /* ignore */
      }
      // Deepgram closes the stream itself once the last results are sent.
      window.setTimeout(() => {
        ws.onmessage = null
        if (ws.readyState === WebSocket.OPEN) ws.close()
        setInterim("")
      }, FLUSH_TIMEOUT_MS)
    }
    if (rec && rec.state !== "inactive") {
      rec.onstop = finish // the last audio chunk is sent before onstop fires
      try {
        rec.stop()
      } catch {
        finish()
      }
    } else finish()
    recorderRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
  }, [])

  /** Stops listening and drops anything still in flight (used when moving on or when the interviewer speaks). */
  const abort = useCallback(() => {
    startToken.current++
    lastSpeechAt.current = null
    closeSocket()
    releaseMic()
    setListening(false)
    setInterim("")
  }, [closeSocket, releaseMic])

  const reset = useCallback(
    (text = "") => {
      setTranscript(text)
      setInterim("")
      setLongPauses(0)
      setError(null)
    },
    [setTranscript],
  )

  useEffect(() => {
    langRef.current = language === "ms-MY" ? "ms" : "en"
  }, [language])

  useEffect(() => () => abort(), [abort])

  // Deepgram keeps "um" / "uh" in the words themselves, so nothing is missing from the transcript.
  const heardFillersNow = useCallback((_interim: string): Record<string, number> => NO_FILLERS, [])
  const getTranscript = useCallback(() => transcriptRef.current, [])
  /** The open mic, for the voice meter. */
  const getStream = useCallback(() => streamRef.current, [])

  return { supported, listening, transcript, interim, longPauses, heardFillers: NO_FILLERS, heardFillersNow, error, start, stop, abort, reset, setTranscript, getTranscript, getStream }
}
