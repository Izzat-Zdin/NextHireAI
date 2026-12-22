// The answers of the last readiness check, kept in this browser (the ERD has no readiness table).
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

export function saveReadinessCheck(userId: string, check: ReadinessCheck) {
  try {
    window.localStorage.setItem(key(userId), JSON.stringify(check))
  } catch {
    // Storage blocked or full: the result still shows, it is just not remembered.
  }
}
