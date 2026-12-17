import type { Language, Persona } from "../types"

/**
 * The interviewer's lines as Deepgram audio (POST /api/interview/speak): Aura-2 voices for English,
 * Flux Indonesian voices for Malay. Each line is fetched once per page and kept as a Blob, so
 * "Repeat question" is instant and questions can be prepared before they are asked.
 */
const cache = new Map<string, Promise<Blob>>()
const keyOf = (text: string, persona: Persona, language: Language) => `${persona}|${language}|${text.trim()}`

function csrfHeaders(): Record<string, string> {
  const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]*)/)
  return match?.[1] ? { "X-XSRF-TOKEN": decodeURIComponent(match[1]) } : {}
}

async function download(text: string, persona: Persona, language: Language): Promise<Blob> {
  const response = await fetch("/api/interview/speak", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", Accept: "audio/mpeg", "X-Requested-With": "XMLHttpRequest", ...csrfHeaders() },
    body: JSON.stringify({ text: text.trim(), persona, language: language === "ms-MY" ? "ms" : "en" }),
  })
  if (!response.ok) throw new Error(`voice ${response.status}`)
  const blob = await response.blob()
  if (!blob.size) throw new Error("voice empty")
  return blob
}

/** The audio for one line; started now if it is not already being prepared. A failure is not cached. */
export function interviewerAudio(text: string, persona: Persona, language: Language): Promise<Blob> {
  const key = keyOf(text, persona, language)
  let pending = cache.get(key)
  if (!pending) {
    pending = download(text, persona, language)
    pending.catch(() => cache.delete(key))
    cache.set(key, pending)
  }
  return pending
}

/** Prepares several lines in the background, two at a time (Malay voices take several seconds each). */
export async function prepareInterviewerAudio(texts: string[], persona: Persona, language: Language) {
  const queue = texts.filter((t) => t.trim())
  const worker = async () => {
    for (let text = queue.shift(); text; text = queue.shift()) {
      await interviewerAudio(text, persona, language).catch(() => undefined)
    }
  }
  await Promise.all([worker(), worker()])
}

/** True while an interviewer line is playing, so the microphone never opens over it. */
let playing = false
export const interviewerAudioPlaying = () => playing
export const setInterviewerAudioPlaying = (value: boolean) => {
  playing = value
}
