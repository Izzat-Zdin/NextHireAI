import { useId, useRef, useState, type ComponentProps, type ReactNode } from "react"
import { AlertCircle, CheckCircle2, Eye, EyeOff } from "lucide-react"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/shadcn/input-group"
import { cn } from "@/lib/utils"
import { AsciiBirds, AsciiJourney } from "./AsciiJourney"

export { AuthDivider } from "@/components/auth-divider"
export { GoogleIcon } from "@/components/google-icon"

/** NextHire wordmark (text placeholder logo, no invented brand mark). */
function Brand({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <span
        aria-hidden="true"
        className="grid size-8 place-items-center rounded-lg bg-primary font-heading text-base font-extrabold text-primary-foreground"
      >
        N
      </span>
      <span className="font-heading text-base font-bold tracking-tight">NextHire AI</span>
    </div>
  )
}

/** One message per picture in AsciiJourney, in the same order. */
const MESSAGES = [
  "See how well your resume fits the job.",
  "Practise out loud with an AI interviewer.",
  "Know your weak skills and what to learn next.",
]

/** Side panel on large screens: shows what NextHire AI does, one step at a time. */
function JourneyPanel() {
  const [step, setStep] = useState(0)
  const bars = useRef<(HTMLSpanElement | null)[]>([])

  const showProgress = (current: number, progress: number) => {
    setStep(current)
    bars.current.forEach((bar, i) => {
      if (bar) bar.style.scale = `${i < current ? 1 : i === current ? progress : 0} 1`
    })
  }

  return (
    <aside className="m-4 mr-0 hidden min-h-0 flex-col overflow-hidden rounded-3xl bg-secondary p-9 dark:bg-sidebar lg:flex">
      <Brand />
      <AsciiBirds className="-mx-9 my-4 min-h-0 w-[calc(100%+4.5rem)] flex-1" />
      <p className="sr-only">{MESSAGES.join(" ")}</p>
      {/* The picture sets the height of this row, so the panel does not move when the message changes. */}
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p aria-hidden="true" className="max-w-md font-heading text-2xl leading-[1.2] font-bold tracking-tight text-balance xl:text-[34px]">
            {MESSAGES[step]}
          </p>
          <p className="mt-3 text-base text-balance text-muted-foreground">NextHire AI helps graduates get ready for a job.</p>
        </div>
        <AsciiJourney className="h-36 w-44 shrink-0 xl:h-44 xl:w-64" onProgress={showProgress} />
      </div>
      <div aria-hidden="true" className="mt-6 flex gap-2">
        {MESSAGES.map((message, i) => (
          <span key={message} className="h-1 flex-1 overflow-hidden rounded-full bg-foreground/15">
            <span
              ref={(element) => {
                bars.current[i] = element
              }}
              className="block h-full origin-left scale-x-0 rounded-full bg-ring"
            />
          </span>
        ))}
      </div>
    </aside>
  )
}

/** Auth page layout: the journey panel on large screens, and a centred form on every screen. */
export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="auth-theme min-h-screen lg:grid lg:h-screen lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
      <JourneyPanel />
      <main className="flex min-h-screen flex-col px-6 py-10 sm:px-8 lg:min-h-0 lg:overflow-y-auto">
        <div className="mx-auto w-full max-w-sm space-y-6 lg:my-auto">
          <div className="space-y-3 pb-2 lg:hidden">
            <Brand />
            <p className="text-sm text-balance text-muted-foreground">Check your resume, practise interviews and track your progress.</p>
          </div>
          <div className="space-y-2">
            <h1 className="font-heading text-[28px] leading-tight font-bold tracking-tight">{title}</h1>
            <p className="text-base text-muted-foreground">{subtitle}</p>
          </div>
          {children}
        </div>
      </main>
    </div>
  )
}

/** Shared sizes so every auth form looks the same. */
export const AUTH_BUTTON = "h-12 w-full rounded-xl text-[15px] font-semibold"
const AUTH_INPUT = "h-12 rounded-xl bg-card"

/** Inline status message for the auth forms. */
export function AuthAlert({ tone, children }: { tone: "error" | "success"; children: ReactNode }) {
  const Icon = tone === "error" ? AlertCircle : CheckCircle2
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm leading-relaxed",
        tone === "error"
          ? "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
          : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200",
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 [overflow-wrap:anywhere]">{children}</div>
    </div>
  )
}

/** Labelled input, built on the shadcn InputGroup. */
export function AuthField({
  label,
  value,
  onChange,
  hint,
  ...inputProps
}: Omit<ComponentProps<"input">, "onChange" | "value"> & {
  label: string
  value: string
  onChange: (value: string) => void
  hint?: string
}) {
  const id = useId()
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <InputGroup className={AUTH_INPUT}>
        <InputGroupInput id={id} className="h-full px-3.5 text-base md:text-base" value={value} onChange={(event) => onChange(event.target.value)} {...inputProps} />
      </InputGroup>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

export function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  action,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  autoComplete: string
  placeholder?: string
  /** Shown on the right of the label, e.g. the "Forgot password?" link. */
  action?: ReactNode
}) {
  const [visible, setVisible] = useState(false)
  const id = useId()
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {action}
      </div>
      <InputGroup className={AUTH_INPUT}>
        <InputGroupInput
          id={id}
          className="h-full px-3.5 text-base md:text-base"
          type={visible ? "text" : "password"}
          value={value}
          required
          autoComplete={autoComplete}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-sm"
            className="h-11 w-11 rounded-xl"
            onClick={() => setVisible(!visible)}
            aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
            aria-pressed={visible}
          >
            {visible ? <EyeOff /> : <Eye />}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </div>
  )
}
