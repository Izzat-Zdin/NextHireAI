import { api } from "@/lib/api"
import { inferTargetRole } from "@/lib/insights"
import type { InterviewSessionSummary, ResumeRow } from "@/lib/types"

// The answers of the last readiness check, kept in the account (readiness_checks, /api/readiness) with a
// copy in this browser. Every page calls syncReadinessCheck while it loads and then reads the copy.
// The score itself is never stored: Readiness and the Career Readiness Report both compute it from
// these answers and the current evidence, so they always show the same number.
export interface ReadinessCheck {
  role: string
  ratings: Record<string, number>
  assessed_at: string
}

const key = (userId: string) => `nexthire.readiness.${userId}`

export function loadReadinessCheck(userId: string): ReadinessCheck | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(key(userId)) ?? "null") as ReadinessCheck | null
    return value && typeof value.role === "string" && value.ratings && typeof value.ratings === "object" && !Number.isNaN(Date.parse(value.assessed_at)) ? value : null
  } catch {
    return null
  }
}

/**
 * The target role every module works with, and the readiness check when it was taken for that role.
 * A check for another role is left out: its skill ratings do not say anything about this one.
 */
export function currentTarget(userId: string, data: { resumes: ResumeRow[]; sessions: InterviewSessionSummary[] }) {
  const saved = loadReadinessCheck(userId)
  const role = inferTargetRole({ ...data, check: saved })
  return { role, check: saved && saved.role === role ? saved : null, otherCheck: saved && saved.role !== role ? saved : null }
}

function keepInBrowser(userId: string, check: ReadinessCheck) {
  try {
    window.localStorage.setItem(key(userId), JSON.stringify(check))
  } catch {
    // Storage blocked or full: the result still shows, it is just not remembered.
  }
}

interface AccountCheck {
  /** False until the readiness_checks table exists: the answers then stay in the browser. */
  available: boolean
  check: ReadinessCheck | null
}

/** Saves a check to the browser and the account. Resolves to false when it is only in the browser. */
export async function saveReadinessCheck(userId: string, check: ReadinessCheck): Promise<boolean> {
  keepInBrowser(userId, check)
  try {
    const saved = await api.post<AccountCheck>("/api/readiness", check)
    // Keep the time the server stored, so both copies count as the same check.
    if (saved.check) keepInBrowser(userId, saved.check)
    return saved.check !== null
  } catch {
    return false
  }
}

/**
 * Makes the browser and the account hold the same, newest check: one taken on another device comes in,
 * one that is only in this browser goes up. Never fails: without the account copy the browser copy is used.
 */
export async function syncReadinessCheck(userId: string): Promise<boolean> {
  try {
    const { available, check } = await api.get<AccountCheck>("/api/readiness")
    const local = loadReadinessCheck(userId)
    if (available && local && (!check || Date.parse(local.assessed_at) > Date.parse(check.assessed_at))) return await saveReadinessCheck(userId, local)
    if (check) keepInBrowser(userId, check)
    return available
  } catch {
    return false
  }
}

/** Every check in the account, newest first; only the browser's own check while the account has none. */
export async function fetchReadinessHistory(userId: string): Promise<ReadinessCheck[]> {
  await syncReadinessCheck(userId)
  const checks = await api.get<ReadinessCheck[]>("/api/readiness/history").catch(() => [] as ReadinessCheck[])
  const local = loadReadinessCheck(userId)
  return checks.length || !local ? checks : [local]
}
