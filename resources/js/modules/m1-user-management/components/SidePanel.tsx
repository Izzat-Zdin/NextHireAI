import { lazy, Suspense, useEffect, useState, useSyncExternalStore, type ComponentType } from "react"
import { cn } from "@/lib/utils"
import { AsciiBirds } from "./AsciiJourney"
import { Brand, JourneyMessages, PANEL_CLASS } from "./JourneyMessages"

export type PanelVersion = "office" | "birds"
const STORAGE_KEY = "nexthire-login-panel"
const VERSIONS: { id: PanelVersion; label: string }[] = [
  { id: "office", label: "3D office" },
  { id: "birds", label: "Birds" },
]

/** The version this browser used last; the 3D office the first time. */
export function usePanelVersion() {
  const [version, setVersion] = useState<PanelVersion>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === "birds" ? "birds" : "office"
    } catch {
      return "office"
    }
  })
  const choose = (next: PanelVersion) => {
    setVersion(next)
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Private browsing can block storage; the choice then lasts until the page closes.
    }
  }
  return [version, choose] as const
}

const wide = "(min-width: 1024px)"
const watchWidth = (changed: () => void) => {
  const query = window.matchMedia(wide)
  query.addEventListener("change", changed)
  return () => query.removeEventListener("change", changed)
}

/** Runs `onFail` when the 3D part could not be downloaded, so the birds are shown instead. */
function DownloadFailed({ onFail }: { onFail: () => void }) {
  useEffect(onFail, [onFail])
  return null
}
const OfficePanel = lazy<ComponentType<{ onFail: () => void }>>(() => import("./office/OfficePanel").catch(() => ({ default: DownloadFailed })))

function BirdsPanel() {
  return (
    <aside className={cn(PANEL_CLASS, "room-panel bg-[var(--room)]")}>
      <Brand />
      <AsciiBirds className="-mx-9 my-4 min-h-0 w-[calc(100%+4.5rem)] flex-1" />
      <JourneyMessages />
    </aside>
  )
}

/** The picture beside the form. Not loaded on phones, where there is no room for it. */
export function SidePanel({ version }: { version: PanelVersion }) {
  const isWide = useSyncExternalStore(watchWidth, () => window.matchMedia(wide).matches)
  const [failed, setFailed] = useState(false)
  if (!isWide) return null
  if (version === "birds" || failed) return <BirdsPanel />
  return (
    <Suspense
      fallback={
        <aside className={cn(PANEL_CLASS, "room-panel bg-[var(--room)]")}>
          <Brand />
        </aside>
      }
    >
      <OfficePanel onFail={() => setFailed(true)} />
    </Suspense>
  )
}

/** Small switch above the form, so the team can compare the two versions. */
export function PanelSwitch({ version, onChange }: { version: PanelVersion; onChange: (version: PanelVersion) => void }) {
  return (
    <div role="group" aria-label="Side picture" className="ml-auto hidden gap-1 rounded-full border p-1 text-[13px] lg:flex">
      {VERSIONS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={version === id}
          onClick={() => onChange(id)}
          className={cn(
            "min-h-8 cursor-pointer rounded-full px-3 font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
            version === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
