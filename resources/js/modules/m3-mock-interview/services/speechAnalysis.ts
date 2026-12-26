import type { SpeechMetrics } from "../types"

/**
 * Filler words and phrases. Hesitation sounds (um, uh, er, erm, ah, eh, em, hmm, mm, aa ...) are matched by
 * VOCAL_FILLER_PATTERN below in any length ("ummmm", "uhm", "hmmmm"), so they are not listed here.
 * Keep this list identical to app/Services/Interview/FillerDetector.php.
 */
export const FILLER_WORDS = [
  // English
  "like",
  "you know",
  "i mean",
  "sort of",
  "kind of",
  "basically",
  "actually",
  "you see",
  "how to say",
  "what to say",
  "so yeah",
  "or something",
  "i guess",
  "okay so",
  "ok so",
  "well",
  "right",
  // Malay
  "ha",
  "haa",
  "haah",
  "kot",
  "tahu tak",
  "macam",
  "apa tu",
  "apa ni",
  "apa benda",
  "apa nama",
  "tu lah",
  "maksud saya",
  "apa orang kata",
  "sebenarnya",
  "lah",
  "kan",
  "apa ya",
  "nak cakap apa",
  "macam mana nak cakap",
]

/** Hesitation sounds in any length: um, umm, uhm, uh, er, erm, eh, em, ah, aa, eee, hmm, mm. */
export const VOCAL_FILLER_PATTERN = "u+h*m+|u+h+|e+r+m*|e+h+|e+m+|a+h+|a{2,}|e{3,}|h+m+|m{2,}"

/** One name per hesitation sound, so "ummm" and "umm" both count as "um". */
export function vocalFillerName(word: string): string {
  const w = word.toLowerCase()
  if (/^u+h*m+$/.test(w)) return "um"
  if (/^u+h+$/.test(w)) return "uh"
  if (/^e+r+m+$/.test(w)) return "erm"
  if (/^e+r+$/.test(w)) return "er"
  if (/^e+h+$/.test(w)) return "eh"
  if (/^e+m+$/.test(w)) return "em"
  if (/^a+h+$/.test(w)) return "ah"
  if (/^a+$/.test(w)) return "aa"
  if (/^e+$/.test(w)) return "ee"
  if (/^h+m+$/.test(w)) return "hmm"
  return "mm"
}

/** A gap between recognised phrases this long (or longer) counts as a long pause. */
export const LONG_PAUSE_MS = 3000

export interface FillerSpan {
  start: number
  end: number
  word: string
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
// Longest phrases first so "you know" wins over shorter overlaps.
const SORTED_FILLERS = [...FILLER_WORDS].sort((a, b) => b.length - a.length)
// Many fillers are also normal words ("I like coding", "what kind of work"), so the words around them decide.
// Keep these patterns identical to app/Services/Interview/FillerDetector.php.
const LIKE_NOT_FILLER = /^\s+(a|an|the|this|that|these|those|my|your|his|her|our|their|its|to|of|in|on|at|for|with|me|him|us|them|it|when|if)\b/i
const LIKE_TALK_BEFORE = /(\b(is|are|am|was|were|it's|and|but|so|then)|,)\s+$/i
const LIKE_TALK_AFTER = /^\s+(really|so|very|super|quite|too|maybe|around|about|not|oh|okay|ok|um+|uh+|i|we|you|he|she|they)\b/i
const SENTENCE_START = /(^|[.!?])\s*$/
/** A capital letter means a name: "tools, like Git", "syarikat, macam Petronas". */
const NAME_AFTER = /^\s+(?!I\b)\p{Lu}/u
const KIND_OF_NOT_FILLER = /\b(what|which|this|that|these|those|the|a|an|any|some|every|each|one|another|other|same|different|new|right|best|certain|all|my|your|our|their)\s+$/i
const YOU_KNOW_NOT_FILLER = /\b(do|does|did|don't|if|as|what|that|how|when|before|because|would|will|can|should|let|than|people|things?)\s+$/i
/** "macam mana", "macam ini", "macam biasa" and "macam-macam" are normal Malay, not fillers. */
const MACAM_NOT_FILLER = /^(\s+(mana|ini|itu|tu|biasa|biasanya|sekarang|dulu|kita|saya)\b|-)/i
const MACAM_TALK_AFTER = /^\s+(tak|tidak|susah|senang|nak|rasa|sikit|agak|kena|memang|lambat|cepat|teruk)\b/i
/** Words that are only fillers when they open a sentence or clause, or are used more than once. */
const CLAUSE_START_FILLERS = new Set(["actually", "basically", "sebenarnya"])
/** A small word said twice or more in a row: "I I I went", "the the office". */
const REPEATED_REGEX = /(?<![\p{L}\p{N}'-])(i|we|he|she|they|it|the|a|to|of|in|and|but|so|for|my|is|was|with|saya|kami|dia|yang|untuk|dan|di|ke|dengan)(?:[\s,]+\1)+(?![\p{L}\p{N}'-])/giu

/** Whether the phrase found between `before` and `after` is said as a filler there. */
function saidAsFiller(phrase: string, before: string, after: string, opensClause: boolean, occurrences: number): boolean {
  const comma = after.startsWith(",")
  switch (phrase) {
    case "like":
      if (comma) return true
      if (LIKE_NOT_FILLER.test(after)) return false
      return (SENTENCE_START.test(before) && !NAME_AFTER.test(after)) || (LIKE_TALK_BEFORE.test(before) && LIKE_TALK_AFTER.test(after))
    case "macam":
      if (MACAM_NOT_FILLER.test(after) || before.endsWith("-")) return false
      return comma || (opensClause && !NAME_AFTER.test(after)) || MACAM_TALK_AFTER.test(after)
    case "kind of":
    case "sort of":
      return !KIND_OF_NOT_FILLER.test(before)
    case "you know":
      return !YOU_KNOW_NOT_FILLER.test(before)
    case "you see":
      return opensClause
    case "well":
    case "right":
      return opensClause && (comma || after.trim() === "")
    default:
      return !CLAUSE_START_FILLERS.has(phrase) || opensClause || occurrences >= 2
  }
}
const VOCAL_REGEX = new RegExp(`(?<![\\p{L}\\p{N}'])(?:${VOCAL_FILLER_PATTERN})(?![\\p{L}\\p{N}'])`, "giu")
const isClauseStart = (text: string, start: number) => {
  const before = text.slice(0, start).trimEnd()
  return before === "" || /[.!?,;:]$/.test(before)
}

/**
 * Finds filler words in the text, with their positions. This is the single matcher used for both
 * the filler count and the inline highlighting, so the two always agree.
 */
export function findFillerSpans(text: string): FillerSpan[] {
  if (!text) return []
  const spans: FillerSpan[] = []
  const taken = new Array<boolean>(text.length).fill(false)

  for (const phrase of SORTED_FILLERS) {
    const pattern = phrase.split(/\s+/).map(escapeRegex).join("\\s+")
    const regex = new RegExp(`(?<![\\p{L}\\p{N}'])${pattern}(?![\\p{L}\\p{N}'])`, "giu")
    for (const match of text.matchAll(regex)) {
      const start = match.index ?? 0
      const end = start + match[0].length
      if (!saidAsFiller(phrase, text.slice(0, start), text.slice(end), isClauseStart(text, start), (text.match(regex) ?? []).length)) continue
      let overlaps = false
      for (let i = start; i < end; i++) if (taken[i]) overlaps = true
      if (overlaps) continue
      for (let i = start; i < end; i++) taken[i] = true
      spans.push({ start, end, word: phrase })
    }
  }

  for (const match of text.matchAll(VOCAL_REGEX)) {
    const start = match.index ?? 0
    const end = start + match[0].length
    let overlaps = false
    for (let i = start; i < end; i++) if (taken[i]) overlaps = true
    if (overlaps) continue
    for (let i = start; i < end; i++) taken[i] = true
    spans.push({ start, end, word: vocalFillerName(match[0]) })
  }

  for (const match of text.matchAll(REPEATED_REGEX)) {
    const start = match.index ?? 0
    const end = start + match[0].length
    if (taken.slice(start, end).some(Boolean)) continue
    const word = match[1].toLowerCase()
    spans.push({ start, end, word: `${word} ${word}` })
  }

  return spans.sort((a, b) => a.start - b.start)
}

export function detectFillers(transcript: string): {
  total: number
  perWord: Record<string, number>
  ratePer100Words: number
} {
  if (!transcript || !transcript.trim()) {
    return { total: 0, perWord: {}, ratePer100Words: 0 }
  }

  const spans = findFillerSpans(transcript)
  const totalWords = countWords(transcript)
  const counts: Record<string, number> = {}
  for (const span of spans) counts[span.word] = (counts[span.word] ?? 0) + 1

  return {
    total: spans.length,
    perWord: counts,
    ratePer100Words: totalWords > 0 ? Number(((spans.length / totalWords) * 100).toFixed(1)) : 0,
  }
}

export const countWords = (text: string) => text.trim().split(/\s+/).filter(Boolean).length

/** Hesitation sounds that browser speech recognition usually drops but a filler-aware transcriber keeps. */
const VOCAL_FILLERS = new Set(["um", "uh", "er", "erm", "eh", "em", "ah", "aa", "ee", "hmm", "mm"])

/** Hesitation sounds (um, uh, erm ...) in a piece of text, by name. */
export const vocalCounts = (text: string) => {
  const counts: Record<string, number> = {}
  for (const span of findFillerSpans(text)) if (VOCAL_FILLERS.has(span.word)) counts[span.word] = (counts[span.word] ?? 0) + 1
  return counts
}

/**
 * Adds hesitation sounds that were heard but are not in the final text: Chrome often shows "um" or "uh"
 * while the candidate is speaking, then drops it from the final transcript. Never lowers the count.
 */
export function addHeardFillers(metrics: SpeechMetrics, heard: Record<string, number>, text: string): SpeechMetrics {
  const extra = Object.values(heard).reduce((sum, n) => sum + n, 0)
  if (!extra) return metrics
  const perWord = { ...metrics.fillerAnalysis.perWord }
  for (const [word, n] of Object.entries(heard)) if (n > 0) perWord[word] = (perWord[word] ?? 0) + n
  const total = metrics.fillerAnalysis.total + extra
  const words = countWords(text)
  return { ...metrics, fillerAnalysis: { total, perWord, ratePer100Words: words > 0 ? Number(((total / words) * 100).toFixed(1)) : 0 } }
}

/**
 * Adds the hesitation sounds found in a filler-aware transcript of the same answer (for example
 * Deepgram with filler_words) that the browser transcript missed. Never lowers the count.
 */
export function mergeVocalFillers(metrics: SpeechMetrics, browserText: string, fillerAwareText: string, alreadyAdded: Record<string, number> = {}): SpeechMetrics {
  const fromBrowser = vocalCounts(browserText)
  for (const [word, n] of Object.entries(alreadyAdded)) fromBrowser[word] = (fromBrowser[word] ?? 0) + n
  const fromAudio = vocalCounts(fillerAwareText)
  const perWord = { ...metrics.fillerAnalysis.perWord }
  let extra = 0
  for (const [word, n] of Object.entries(fromAudio)) {
    const missing = n - (fromBrowser[word] ?? 0)
    if (missing > 0) {
      perWord[word] = (perWord[word] ?? 0) + missing
      extra += missing
    }
  }
  if (!extra) return metrics
  const total = metrics.fillerAnalysis.total + extra
  const words = countWords(browserText)
  return {
    ...metrics,
    fillerAnalysis: { total, perWord, ratePer100Words: words > 0 ? Number(((total / words) * 100).toFixed(1)) : 0 },
  }
}

/**
 * Speech metrics for an answer. Pass durationSeconds = null for typed answers: words per minute is
 * only reported when the answer was actually spoken and timed.
 */
export function analyzeTranscript(transcript: string, durationSeconds: number | null, longPauses: number | null = null): SpeechMetrics {
  const wordCount = countWords(transcript)
  const fillerAnalysis = detectFillers(transcript)
  const duration = durationSeconds && durationSeconds > 0 ? durationSeconds : null

  return {
    wordCount,
    durationSeconds: duration ? Math.round(duration) : 0,
    speakingRateWordsPerMinute: duration && wordCount > 0 ? Math.round(wordCount / (duration / 60)) : null,
    fillerAnalysis,
    longPauses,
  }
}

/** Metrics for a main answer and its follow-up together: words, time, fillers and pauses add up, rates are recomputed. */
export function combineMetrics(first: SpeechMetrics, second: SpeechMetrics): SpeechMetrics {
  const wordCount = first.wordCount + second.wordCount
  const perWord = { ...first.fillerAnalysis.perWord }
  for (const [word, n] of Object.entries(second.fillerAnalysis.perWord)) perWord[word] = (perWord[word] ?? 0) + n
  const total = first.fillerAnalysis.total + second.fillerAnalysis.total
  // Words per minute only counts the parts that were spoken and timed.
  const spoken = [first, second].filter((m) => m.speakingRateWordsPerMinute !== null && m.durationSeconds > 0)
  const spokenWords = spoken.reduce((sum, m) => sum + m.wordCount, 0)
  const spokenSeconds = spoken.reduce((sum, m) => sum + m.durationSeconds, 0)
  const pauses = first.longPauses == null && second.longPauses == null ? null : (first.longPauses ?? 0) + (second.longPauses ?? 0)
  return {
    wordCount,
    durationSeconds: first.durationSeconds + second.durationSeconds,
    speakingRateWordsPerMinute: spokenSeconds > 0 && spokenWords > 0 ? Math.round(spokenWords / (spokenSeconds / 60)) : null,
    fillerAnalysis: { total, perWord, ratePer100Words: wordCount > 0 ? Number(((total / wordCount) * 100).toFixed(1)) : 0 },
    longPauses: pauses,
  }
}
