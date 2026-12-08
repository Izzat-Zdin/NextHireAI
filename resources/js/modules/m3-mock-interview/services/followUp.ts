// Follow-up questions: after the main answer, the interviewer may ask one short follow-up that targets
// the biggest gap in it (no result, no number, no personal action, no example). Rule-based and instant.
//
// The follow-up is stored inside the answer text, so no database change is needed:
//   <main answer>\n\n[Follow-up: <question>]\n<follow-up answer>
// Both scorers (services/evaluation.ts and app/Services/Interview/AnswerEvaluator.php) drop the bracketed
// question before scoring, so its words never count as the candidate's.
import type { InterviewType, Persona } from "../types"
import { checkStar } from "./starCheck"

const MARKER = /\n*\[Follow-up: ([^\]\n]*)\]\n?/
const MARKER_GLOBAL = /\[Follow-up:[^\]\n]*\]/g

/** Joins the main answer, the follow-up question and its answer into one stored answer text. */
export function withFollowUp(main: string, question: string, answer: string): string {
  const q = question.replace(/[\]\n\r]+/g, " ").trim()
  return `${main.trim()}\n\n[Follow-up: ${q}]\n${answer.trim()}`
}

/** Splits a stored answer text into the main answer and its follow-up (if any). */
export function splitFollowUp(text: string | null | undefined): { main: string; followUp: { question: string; answer: string } | null } {
  const value = text ?? ""
  const match = MARKER.exec(value)
  if (!match) return { main: value, followUp: null }
  return {
    main: value.slice(0, match.index).trim(),
    followUp: { question: match[1].trim(), answer: value.slice(match.index + match[0].length).trim() },
  }
}

/** The candidate's own words only (main answer and follow-up answer), for scoring and checks. */
export const stripFollowUp = (text: string) => text.replace(MARKER_GLOBAL, " ")

const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length

const EXAMPLE = /\b(for example|for instance|such as|in my|at my|during my|project|internship|when i|i (built|used|worked|implemented|wrote|designed)|contohnya|misalnya|projek|latihan industri|semasa saya|saya (bina|guna|buat|laksanakan))\b/i
const TRADE_OFF = /\b(trade-?offs?|instead of|rather than|downside|drawback|pros|cons|alternative|compared to|depends on|on the other hand|kelebihan|kekurangan|berbanding|sebaliknya|alternatif|bergantung)\b/i

type Lang = { en: string; ms: string }
const Q: Record<string, Lang> = {
  brief: {
    en: "That was quite brief. Walk me through one specific example. What exactly did you do?",
    ms: "Jawapan itu agak ringkas. Ceritakan satu contoh yang spesifik. Apa sebenarnya yang anda lakukan?",
  },
  action: {
    en: "What did you personally do there, not the team?",
    ms: "Apa yang anda sendiri lakukan, bukan pasukan?",
  },
  result: {
    en: "What was the result in the end, and how did you know it worked?",
    ms: "Apakah hasilnya akhirnya, dan bagaimana anda tahu ia berjaya?",
  },
  number: {
    en: "Can you put a number on that result? For example time saved, a percentage or a count.",
    ms: "Boleh anda nyatakan hasil itu dengan angka? Contohnya masa dijimatkan, peratus atau jumlah.",
  },
  situation: {
    en: "Give me the context first. Where was this, and what was at stake?",
    ms: "Beri saya latar belakangnya dahulu. Di mana ini berlaku, dan apa yang dipertaruhkan?",
  },
  techExample: {
    en: "Where have you actually used this? Tell me about one project.",
    ms: "Di mana anda pernah menggunakan ini? Ceritakan tentang satu projek.",
  },
  techTradeOff: {
    en: "What are the trade-offs? When would you choose a different approach?",
    ms: "Apakah kelebihan dan kekurangannya? Bila anda akan memilih cara lain?",
  },
  techImpact: {
    en: "Where did you apply this, and what difference did it make?",
    ms: "Di mana anda menggunakannya, dan apakah kesannya?",
  },
}

/**
 * Picks at most one follow-up for an answer, or null when none is needed.
 * Aisyah (friendly) never asks one; Ms. Mei Ling (neutral) probes on impact; Encik Faiz (strict) probes every gap.
 */
export function pickFollowUp(input: { persona: Persona; type: InterviewType; answer: string; isMalay: boolean }): string | null {
  const { persona, type, answer, isMalay } = input
  if (persona === "friendly") return null
  const text = answer.trim()
  if (!text) return null
  const words = wordCount(text)
  let key: keyof typeof Q | null = null

  if (type === "technical") {
    const hasExample = EXAMPLE.test(text)
    if (persona === "strict") key = !hasExample ? "techExample" : !TRADE_OFF.test(text) ? "techTradeOff" : null
    else key = !hasExample ? "techImpact" : null
  } else {
    const star = checkStar(text)
    if (persona === "strict") {
      if (words < 40) key = "brief"
      else if (!star.present.action) key = "action"
      else if (!star.present.result) key = "result"
      else if (star.resultWithoutNumber) key = "number"
      else if (!star.present.situation) key = "situation"
    } else {
      if (!star.present.result) key = "result"
      else if (star.resultWithoutNumber) key = "number"
    }
  }
  return key ? Q[key][isMalay ? "ms" : "en"] : null
}
