// Line-by-line review of a resume. Rule-based, with the same rules as the score in resumeAnalysis.ts,
// so every highlight has a reason that can be explained. No external AI.
import { detectSkillTags, roleSkills, skillLabel } from "@/lib/skills"
import { SECTION_KEYS, SECTION_LABELS, type SectionKey } from "../types"
import {
  ACTION_VERB_SET,
  BULLET_RE,
  BUZZWORDS,
  EMAIL_RE,
  LINK_RE,
  WEAK_PHRASES,
  containsTerm,
  countWords,
  firstWord,
  hasPhone,
  headingKey,
  isQuantified,
  stripBullet,
} from "./resumeAnalysis"

export type ReviewLevel = "good" | "ok" | "weak"

export interface ReviewNote {
  /** Index of the reviewed line. */
  line: number
  level: ReviewLevel
  title: string
  reason: string
  /** What to do about it (not for good lines). */
  fix?: string
  /** The line itself, without its bullet. */
  quote: string
}

export interface MissingItem {
  title: string
  detail: string
}

export interface ResumeReview {
  notes: ReviewNote[]
  /** Things that are not on the page at all, so they cannot be highlighted. */
  missing: MissingItem[]
}

const SECTION_HELP: Record<SectionKey, string> = {
  contact: "Put your email and phone number at the top.",
  summary: "Write 2 or 3 lines at the top: who you are, your strongest skills and the role you want.",
  experience: "Add internships, part-time work or volunteering, with 2 to 4 bullets each.",
  education: "Add your institution, course, graduation year and CGPA if it is 3.0 or above.",
  skills: "List the tools and skills the role needs under a clear Skills heading.",
  projects: "Add 1 or 2 projects with the tools you used and the result.",
  certifications: "Add certificates, awards or competitions if you have any.",
}

/** How to rewrite a passive phrase, by what the phrase hides. */
function passiveFix(phrase: string) {
  if (/^(helped|assisted)/.test(phrase)) return "Say what you did yourself, for example Resolved or Trained, and how many people you helped."
  if (/^(involved|participated|worked)/.test(phrase)) return "Name what you delivered, for example Organised, Built or Presented, and what came out of it."
  return "Start with a verb such as Managed, Maintained or Coordinated, then say how many, how often or how fast."
}

const list = (values: string[], max = 3) => values.slice(0, max).join(", ")

type Verdict = Pick<ReviewNote, "level" | "title" | "reason" | "fix">

function reviewLine(line: string, section: SectionKey | null, roleTags: string[], targetRole: string): Verdict | null {
  const lower = line.toLowerCase()
  if (EMAIL_RE.test(line) || hasPhone(line)) return { level: "good", title: "Contact details", reason: "Recruiters and ATS can find how to reach you." }

  const skills = detectSkillTags(line)
  const buzzwords = BUZZWORDS.filter((word) => containsTerm(lower, word))
  if (buzzwords.length)
    return {
      level: "weak",
      title: "Claim without proof",
      reason: `Anyone can write "${list(buzzwords)}". It does not show what you did.`,
      fix: "Replace it with one real example and its result.",
    }

  if (section === "skills") {
    const matched = skills.filter((tag) => roleTags.includes(tag))
    if (matched.length) return { level: "good", title: "Skills the role needs", reason: `Shows ${list(matched.map(skillLabel), 4)} for ${targetRole}.` }
    if (countWords(line) >= 3) return { level: "ok", title: "Not key skills for this role", reason: `None of these is a key skill for ${targetRole}.`, fix: "Put the skills the role asks for first." }
    return null
  }

  const count = countWords(line)
  if (count < 5) return null

  const weakPhrase = WEAK_PHRASES.find((phrase) => containsTerm(lower, phrase))
  if (weakPhrase) {
    const start = `"${weakPhrase[0].toUpperCase()}${weakPhrase.slice(1)}" describes a duty, not what you achieved.`
    // Passive, but it does show a skill: worth rewriting rather than replacing.
    if (skills.length)
      return {
        level: "ok",
        title: "Good skill, passive wording",
        reason: `It shows ${list(skills.map(skillLabel))}, but ${start[0]}${start.slice(1)}`,
        fix: "Start with a verb such as Built, Designed or Tested, then say who used it or what improved.",
      }
    return { level: "weak", title: "Passive wording", reason: start, fix: passiveFix(weakPhrase) }
  }

  if (count > 40) return { level: "ok", title: "Too long", reason: `${count} words in one point is hard to scan.`, fix: "Split it into two points of about 20 words." }

  const action = ACTION_VERB_SET.has(firstWord(line))
  const number = isQuantified(line)
  if (action && number) return { level: "good", title: "Strong achievement", reason: "Starts with an action verb and shows a result with a number." }
  if (action)
    return {
      level: "ok",
      title: "Add a number",
      reason: "Good action verb, but the result is not measured.",
      fix: "Add how many people used it, how much time it saved or how much it improved.",
    }

  if (section === "summary") {
    if (skills.length || number) return { level: "good", title: "Clear summary", reason: skills.length ? `Mentions ${list(skills.map(skillLabel))} early.` : "Backs your profile with a number." }
    return { level: "ok", title: "Make it specific", reason: "It does not mention a skill or a result.", fix: `Name your strongest skills for ${targetRole}.` }
  }

  if ((section === "experience" || section === "projects") && BULLET_RE.test(line)) {
    if (number) return { level: "ok", title: "Start with a verb", reason: "It has a number, but not what you did.", fix: "Open with a verb such as Built, Improved or Led." }
    return { level: "weak", title: "No action or result", reason: "It does not say what you did or what changed.", fix: "Start with an action verb and add a result with a number." }
  }
  return null
}

export function reviewResume({ lines, targetRole, missingKeywords }: { lines: string[]; targetRole: string; missingKeywords: string[] }): ResumeReview {
  const roleTags = roleSkills(targetRole)
  const found = new Set<SectionKey>()
  const notes: ReviewNote[] = []
  let section: SectionKey | null = null

  lines.forEach((raw, index) => {
    const line = raw.trim()
    if (!line) return
    const heading = headingKey(line)
    if (heading) {
      section = heading
      found.add(heading)
      return
    }
    // Headings the score does not use still end the section before them.
    if (/^(interests?|hobbies|references?|referees|activities|languages|minat|rujukan)\b/i.test(line) && countWords(line) <= 3) {
      section = null
      return
    }
    if (EMAIL_RE.test(line) || hasPhone(line)) found.add("contact")
    const verdict = reviewLine(line, section, roleTags, targetRole)
    if (verdict) notes.push({ line: index, quote: stripBullet(line), ...verdict })
  })

  const missing: MissingItem[] = SECTION_KEYS.filter((key) => !found.has(key)).map((key) => ({ title: SECTION_LABELS[key], detail: SECTION_HELP[key] }))
  if (missingKeywords.length)
    missing.push({ title: `Skills for ${targetRole}`, detail: `No sign of ${list(missingKeywords, 5)}${missingKeywords.length > 5 ? " and more" : ""}. Add the ones you really have.` })
  if (!LINK_RE.test(lines.join("\n"))) missing.push({ title: "Portfolio link", detail: "Add your LinkedIn or GitHub link so recruiters can check your work." })

  return { notes, missing }
}
