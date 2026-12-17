import { useCallback, useEffect, useRef, useState } from "react"
import { usePage } from "@inertiajs/react"
import type { Language, Persona } from "../types"
import { personaInfo } from "../services/personas"
import { speechLocale } from "../i18n/interviewStrings"
import { interviewerAudio, prepareInterviewerAudio, setInterviewerAudioPlaying } from "../services/interviewerAudio"
import { pickVoice, waitForVoices } from "./interviewerVoices"

const isNaturalVoice = (voice: SpeechSynthesisVoice | null) => Boolean(voice && /natural|neural|online|^google/i.test(voice.name))

/** How long to wait for a Deepgram line before using the browser voice instead. */
const CLOUD_WAIT_MS = 15000

/**
 * The interviewer's voice.
 * - With the `interviewerVoice` feature on, lines are spoken by Deepgram (Aura-2 for English, Flux
 *   Indonesian voices for Malay; see services/interviewerAudio.ts). If that fails or is too slow, the
 *   line is read by the browser's speechSynthesis with the most natural voice available.
 * - `speak` resolves only when speech has really finished (or was cancelled), so callers can start
 *   the microphone afterwards without transcribing the interviewer.
 * - `prepare` fetches lines ahead of time so there is no wait when they are asked.
 * - `mouthOpen` follows word boundaries when the browser voice reports them; otherwise it stays null and
 *   the avatar uses its looping mouth animation from start to end.
 */
export function useInterviewerVoice(persona: Persona, language: Language) {
  const cloud = Boolean((usePage().props as { features?: { interviewerVoice?: boolean } }).features?.interviewerVoice)
  const [speaking, setSpeaking] = useState(false)
  const [mouthOpen, setMouthOpen] = useState<number | null>(null)
  const pendingResolve = useRef<(() => void) | null>(null)
  const pollRef = useRef<number | null>(null)
  const mouthTimer = useRef<number | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const speakToken = useRef(0)
  const browserVoice = typeof window !== "undefined" && "speechSynthesis" in window
  const supported = cloud || browserVoice

  const stopAudio = useCallback(() => {
    const audio = audioRef.current
    audioRef.current = null
    setInterviewerAudioPlaying(false)
    if (!audio) return
    audio.onended = null
    audio.onerror = null
    audio.pause()
    URL.revokeObjectURL(audio.src)
  }, [])

  const finish = useCallback(() => {
    if (pollRef.current) window.clearInterval(pollRef.current)
    if (mouthTimer.current) window.clearTimeout(mouthTimer.current)
    pollRef.current = null
    mouthTimer.current = null
    stopAudio()
    setSpeaking(false)
    setMouthOpen(null)
    const resolve = pendingResolve.current
    pendingResolve.current = null
    resolve?.()
  }, [stopAudio])

  const cancel = useCallback(() => {
    speakToken.current++
    if (browserVoice) window.speechSynthesis.cancel()
    finish()
  }, [finish, browserVoice])

  /** Reads `text` with the browser's own voice. */
  const speakInBrowser = useCallback(
    (text: string, token: number) => {
      if (!browserVoice) return finish()
      void waitForVoices().then(() => {
        if (token !== speakToken.current) return // a newer speak() or cancel() took over

        const info = personaInfo(persona)
        const voice = pickVoice(language, info.voice.prefer)
        const utterance = new SpeechSynthesisUtterance(text)
        utterance.lang = voice?.lang ?? speechLocale(language)
        if (voice) utterance.voice = voice
        // Neural voices sound unnatural when pitch-shifted; only older desktop voices get the persona pitch.
        utterance.pitch = isNaturalVoice(voice) ? 1 : info.voice.pitch
        utterance.rate = info.voice.rate

        let started = false
        utterance.onstart = () => {
          started = true
          setSpeaking(true)
        }
        utterance.onboundary = () => {
          setMouthOpen(1)
          if (mouthTimer.current) window.clearTimeout(mouthTimer.current)
          mouthTimer.current = window.setTimeout(() => setMouthOpen(0.25), 140)
        }
        utterance.onend = () => token === speakToken.current && finish()
        utterance.onerror = () => token === speakToken.current && finish()

        window.speechSynthesis.speak(utterance)

        // Safety net: some browsers never fire onend. Treat "no longer speaking" as finished,
        // and give up if speech never starts within a few seconds.
        const startedAt = Date.now()
        pollRef.current = window.setInterval(() => {
          if (token !== speakToken.current) return
          const busy = window.speechSynthesis.speaking || window.speechSynthesis.pending
          if (started && !busy) finish()
          else if (!started && !busy && Date.now() - startedAt > 4000) finish()
        }, 250)
      })
    },
    [browserVoice, finish, language, persona],
  )

  /** Plays the Deepgram line; falls back to the browser voice if it cannot be fetched or played. */
  const speakInCloud = useCallback(
    (text: string, token: number) => {
      const timeout = new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("slow")), CLOUD_WAIT_MS))
      Promise.race([interviewerAudio(text, persona, language), timeout])
        .then((blob) => {
          if (token !== speakToken.current) return
          const audio = new Audio(URL.createObjectURL(blob))
          audioRef.current = audio
          setInterviewerAudioPlaying(true)
          audio.onended = () => token === speakToken.current && finish()
          audio.onerror = () => {
            if (token !== speakToken.current) return
            stopAudio()
            speakInBrowser(text, token)
          }
          return audio.play()
        })
        .catch(() => {
          // Not available, too slow, or autoplay was blocked: read it with the browser voice.
          if (token !== speakToken.current) return
          stopAudio()
          speakInBrowser(text, token)
        })
    },
    [finish, language, persona, speakInBrowser, stopAudio],
  )

  const speak = useCallback(
    (text: string) =>
      new Promise<void>((resolve) => {
        if (!supported || !text.trim()) {
          resolve()
          return
        }
        // Stop anything still playing and release whoever waited on it.
        if (browserVoice) window.speechSynthesis.cancel()
        finish()
        const token = ++speakToken.current
        pendingResolve.current = resolve
        setSpeaking(true)
        if (cloud) speakInCloud(text, token)
        else speakInBrowser(text, token)
      }),
    [browserVoice, cloud, finish, speakInBrowser, speakInCloud, supported],
  )

  /** Fetches lines ahead of time (Deepgram only), so they play without a wait. */
  const prepare = useCallback(
    (texts: string[]) => {
      if (cloud) void prepareInterviewerAudio(texts, persona, language)
    },
    [cloud, language, persona],
  )

  useEffect(() => () => cancel(), [cancel])

  return { speak, cancel, prepare, speaking, mouthOpen, supported }
}
