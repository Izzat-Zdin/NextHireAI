import { useCallback, useEffect, useRef, useState } from "react"
import type { Language } from "../types"
import { useSpeechRecognition } from "./useSpeechRecognition"
import { useDeepgramSpeech } from "./useDeepgramSpeech"

export type SpeechEngine = "deepgram" | "browser"

/**
 * The candidate's live transcript. With `deepgramEnabled`, answers are streamed to Deepgram (keeps "um"/"uh",
 * works in any browser, handles Malay); if Deepgram cannot be reached or the connection drops, it switches to
 * the browser's own recogniser for the rest of the session, keeping the words heard so far.
 * Same shape as useSpeechRecognition, plus `engine`.
 */
export function useLiveSpeech(language: Language, deepgramEnabled: boolean) {
  const browser = useSpeechRecognition(language)
  const wantListening = useRef(false)
  const [cloudFailed, setCloudFailed] = useState(false)
  const switchToBrowser = useRef<() => void>(() => {})
  const cloud = useDeepgramSpeech(language, () => switchToBrowser.current())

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
  }
}
