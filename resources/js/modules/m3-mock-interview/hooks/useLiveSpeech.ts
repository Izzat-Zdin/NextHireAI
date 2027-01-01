import { useCallback, useEffect, useRef, useState } from "react"
import type { Language } from "../types"
import { useSpeechRecognition } from "./useSpeechRecognition"
import { useDeepgramSpeech } from "./useDeepgramSpeech"

/** A second drop sooner than this after reconnecting means the connection is bad: stop trying. */
const RECONNECT_GAP_MS = 10_000

export type SpeechEngine = "deepgram" | "browser"

/**
 * The candidate's live transcript. With `deepgramEnabled`, answers are streamed to Deepgram (keeps "um"/"uh",
 * works in any browser, handles Malay). A dropped connection is opened again; if Deepgram cannot be reached or
 * keeps dropping, it switches to the browser's own recogniser for the rest of the session, keeping the words heard so far.
 * Same shape as useSpeechRecognition, plus `engine`.
 */
export function useLiveSpeech(language: Language, deepgramEnabled: boolean) {
  const browser = useSpeechRecognition(language)
  const wantListening = useRef(false)
  const [cloudFailed, setCloudFailed] = useState(false)
  const switchToBrowser = useRef<() => void>(() => {})
  const reconnect = useRef<() => void>(() => {})
  const lastReconnect = useRef(0)
  const cloud = useDeepgramSpeech(language, () => reconnect.current())

  const useCloud = deepgramEnabled && cloud.supported && !cloudFailed
  const useCloudRef = useRef(useCloud)
  useCloudRef.current = useCloud

  switchToBrowser.current = () => {
    if (!useCloudRef.current) return
    useCloudRef.current = false
    setCloudFailed(true)
    browser.setTranscript(cloud.getTranscript())
    if (wantListening.current) void browser.start()
  }

  // The words heard so far stay in the transcript while the connection is opened again.
  reconnect.current = () => {
    if (!wantListening.current) return
    const now = Date.now()
    if (now - lastReconnect.current < RECONNECT_GAP_MS) return switchToBrowser.current()
    lastReconnect.current = now
    void cloud.start().then((ok) => {
      if (!ok) switchToBrowser.current()
    })
  }

  const start = useCallback(async () => {
    wantListening.current = true
    if (useCloudRef.current) {
      if (await cloud.start()) return
      switchToBrowser.current()
      return
    }
    await browser.start()
  }, [browser.start, cloud.start])

  const stop = useCallback(() => {
    wantListening.current = false
    if (useCloudRef.current) cloud.stop()
    else browser.stop()
  }, [browser.stop, cloud.stop])

  const abort = useCallback(() => {
    wantListening.current = false
    cloud.abort()
    browser.abort()
  }, [browser.abort, cloud.abort])

  const reset = useCallback(
    (text = "") => {
      cloud.reset(text)
      browser.reset(text)
    },
    [browser.reset, cloud.reset],
  )

  const setTranscript = useCallback(
    (text: string) => {
      cloud.setTranscript(text)
      browser.setTranscript(text)
    },
    [browser.setTranscript, cloud.setTranscript],
  )

  // A new session starts on Deepgram again.
  useEffect(() => setCloudFailed(false), [language, deepgramEnabled])

  const active = useCloud ? cloud : browser
  return {
    engine: (useCloud ? "deepgram" : "browser") as SpeechEngine,
    supported: useCloud || browser.supported,
    listening: active.listening,
    transcript: active.transcript,
    interim: active.interim,
    longPauses: active.longPauses,
    heardFillers: active.heardFillers,
    heardFillersNow: active.heardFillersNow,
    error: active.error,
    start,
    stop,
    abort,
    reset,
    setTranscript,
    /** The open mic while Deepgram listens; the browser recogniser does not share its own. */
    getStream: cloud.getStream,
  }
}
