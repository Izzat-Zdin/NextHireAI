import { router } from "@inertiajs/react"

// Most pages ask for the same few lists (resumes, interviews, learning, readiness). They are kept in
// memory for a short time, so opening another section shows them at once instead of asking again.
//
// The rule that keeps it correct: every write (any request that is not a GET, login and logout
// included) empties the cache, so a page opened after a change always asks the server.
// Only the lists below are kept. Nothing is written to disk, and a reload starts empty.
const CACHED = new Set([
  "/api/resumes",
  "/api/interview/sessions",
  "/api/interview/trends",
  "/api/learning/resources",
  "/api/learning/progress",
  "/api/readiness",
  "/api/readiness/history",
])

/** Older than this: ask the server again and wait for the answer. */
const MAX_AGE = 5 * 60_000
/** Older than this: show what is kept and ask again in the background, for the next page. */
const FRESH = 20_000

interface Entry {
  at: number
  /** Kept as text and parsed for every caller, so a page that sorts or edits its copy cannot change another page's. */
  text: Promise<string>
}

const entries = new Map<string, Entry>()

export const isCached = (url: string) => CACHED.has(url.split("?")[0])

/** Forgets everything. Called before and after each write: an answer that was on its way during the write may be old. */
export function clearApiCache() {
  entries.clear()
  // Pages fetched ahead (see prefetch in AppShell) carry the user's name and the paused-session dot.
  router.flushAll()
}

function load(url: string, fetchText: () => Promise<string>): Promise<string> {
  const entry: Entry = { at: Date.now(), text: fetchText() }
  entries.set(url, entry)
  // A failed request is not kept, so "Try again" really tries again.
  entry.text.catch(() => {
    if (entries.get(url) === entry) entries.delete(url)
  })
  return entry.text
}

export function cachedText(url: string, fetchText: () => Promise<string>): Promise<string> {
  const entry = entries.get(url)
  const age = entry ? Date.now() - entry.at : Infinity
  if (!entry || age > MAX_AGE) return load(url, fetchText)
  if (age > FRESH) {
    // Until the new answer is in, everyone keeps getting the one we have.
    entry.at = Date.now()
    void fetchText().then(
      (text) => {
        if (entries.get(url) === entry) entries.set(url, { at: Date.now(), text: Promise.resolve(text) })
      },
      () => {
        if (entries.get(url) === entry) entries.delete(url)
      },
    )
  }
  return entry.text
}

// Login, logout and register go through Inertia, not api.ts. The page is not reloaded then, so without
// this the next person to sign in on the same tab could see the previous person's lists.
if (typeof window !== "undefined") {
  router.on("start", (event) => {
    if (event.detail.visit.method !== "get") clearApiCache()
  })
  router.on("finish", (event) => {
    if (event.detail.visit.method !== "get") clearApiCache()
  })
}
