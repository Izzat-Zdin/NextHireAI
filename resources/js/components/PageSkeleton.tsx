import type { ReactNode } from "react"
import { Card as UiCard } from "@/components/shadcn/card"
import { Skeleton } from "@/components/shadcn/skeleton"
import { cn } from "@/lib/utils"

/** The rough shape of a page, shown in grey while it loads. */
export type SkeletonKind = "dashboard" | "history" | "report" | "form" | "cards" | "table"

/** Which shape a path gets, so the skeleton already looks like the page being opened. */
export function skeletonKind(pathname: string): SkeletonKind {
  if (pathname === "/") return "dashboard"
  if (pathname === "/admin/users" || pathname === "/admin/resources") return "table"
  if (pathname === "/progress" || pathname.endsWith("/history")) return "history"
  if (pathname === "/learning") return "cards"
  if (["/profile", "/resume", "/interview", "/assessment"].includes(pathname)) return "form"
  return "report"
}

const many = (count: number, item: (index: number) => ReactNode) => Array.from({ length: count }, (_, index) => item(index))

function Box({ children, className }: { children: ReactNode; className?: string }) {
  return <UiCard className={cn("min-w-0 gap-4 p-5 sm:p-6", className)}>{children}</UiCard>
}

function Stats({ count, className }: { count: number; className: string }) {
  return (
    <div className={cn("grid gap-3 sm:gap-4", className)}>
      {many(count, (i) => (
        <UiCard key={i} className="min-w-0 flex-row items-start gap-3 p-4 sm:p-5">
          <Skeleton className="size-9 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-3.5 w-3/4" />
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </UiCard>
      ))}
    </div>
  )
}

const BAR_HEIGHTS = ["h-[55%]", "h-[75%]", "h-[45%]", "h-[85%]", "h-[65%]", "h-[90%]"]

function Chart() {
  return (
    <Box>
      <Skeleton className="h-4 w-40" />
      <div className="flex h-48 items-end justify-around gap-3 border-b">
        {BAR_HEIGHTS.map((height) => (
          <Skeleton key={height} className={cn("w-[min(36px,12%)] rounded-b-none", height)} />
        ))}
      </div>
    </Box>
  )
}

export function RowsSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="flex flex-col divide-y">
      {many(count, (i) => (
        <div key={i} className="flex items-center gap-3 py-3.5">
          <Skeleton className="size-9 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-3.5 w-2/5" />
            <Skeleton className="h-3 w-3/5" />
          </div>
          <Skeleton className="h-6 w-14 shrink-0 rounded-full" />
        </div>
      ))}
    </div>
  )
}

function Lines({ count }: { count: number }) {
  return (
    <Box>
      <Skeleton className="h-4 w-36" />
      <div className="flex flex-col gap-3">
        {many(count, (i) => (
          <Skeleton key={i} className={cn("h-3.5", i % 3 === 2 ? "w-3/5" : i % 3 === 1 ? "w-11/12" : "w-full")} />
        ))}
      </div>
    </Box>
  )
}

function Intro() {
  return (
    <div className="mb-6 flex max-w-3xl flex-col gap-2.5">
      <Skeleton className="h-3.5 w-44" />
      <Skeleton className="h-8 w-64 max-w-full" />
      <Skeleton className="h-4 w-full max-w-xl" />
    </div>
  )
}

const BODY: Record<SkeletonKind, ReactNode> = {
  dashboard: (
    <>
      <Box className="sm:p-8 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-4">
          <Skeleton className="h-6 w-32 rounded-full" />
          <Skeleton className="h-9 w-72 max-w-full" />
          <Skeleton className="h-4 w-full max-w-lg" />
          <Skeleton className="h-9 w-40" />
        </div>
        <Skeleton className="size-32 shrink-0 rounded-full" />
      </Box>
      <Stats count={4} className="grid-cols-2 xl:grid-cols-4" />
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-6">
        <Chart />
        <Lines count={7} />
      </div>
    </>
  ),
  history: (
    <>
      <Stats count={4} className="grid-cols-1 min-[420px]:grid-cols-2 xl:grid-cols-4" />
      <Chart />
      <Box>
        <Skeleton className="h-4 w-28" />
        <RowsSkeleton />
      </Box>
    </>
  ),
  report: (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-6">
      <Box className="items-center self-start">
        <Skeleton className="size-32 rounded-full" />
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-3.5 w-full" />
        <Skeleton className="h-3.5 w-4/5" />
      </Box>
      <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
        <Lines count={5} />
        <Lines count={6} />
      </div>
    </div>
  ),
  form: (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-6">
      <Box className="gap-6">
        {many(4, (i) => (
          <div key={i} className="flex flex-col gap-2">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-11 w-full" />
          </div>
        ))}
        <Skeleton className="h-10 w-36" />
      </Box>
      <div className="max-lg:hidden">
        <Lines count={6} />
      </div>
    </div>
  ),
  cards: (
    <>
      <Skeleton className="h-11 w-full" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {many(6, (i) => (
          <Box key={i}>
            <Skeleton className="h-5 w-20 rounded-full" />
            <Skeleton className="h-5 w-4/5" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-2/3" />
            <Skeleton className="h-9 w-28" />
          </Box>
        ))}
      </div>
    </>
  ),
  table: (
    <>
      <Stats count={3} className="sm:grid-cols-3" />
      <Box>
        <Skeleton className="h-10 w-full" />
        <RowsSkeleton count={7} />
      </Box>
    </>
  ),
}

/** Grey outline of a page while it loads. `intro={false}` when the page already shows its own title. */
export function PageSkeleton({ kind, label = "Loading…", intro = true }: { kind: SkeletonKind; label?: string; intro?: boolean }) {
  return (
    <div role="status">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">
        {intro && kind !== "dashboard" && <Intro />}
        <div className="flex flex-col gap-4 sm:gap-6">{BODY[kind]}</div>
      </div>
    </div>
  )
}
