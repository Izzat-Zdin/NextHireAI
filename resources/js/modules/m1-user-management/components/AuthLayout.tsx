import { useId, useState, type ComponentProps, type ReactNode } from "react"
import { AlertCircle, CheckCircle2, Eye, EyeOff } from "lucide-react"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/shadcn/input-group"
import { cn } from "@/lib/utils"
import { Brand } from "./JourneyMessages"
import { PanelSwitch, SidePanel, usePanelVersion } from "./SidePanel"

/** Auth page layout: the side picture on large screens, and a centred form on every screen. */
export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: ReactNode; children: ReactNode }) {
  const [version, setVersion] = usePanelVersion()
  return (
    <div className="auth-theme min-h-screen lg:grid lg:h-screen lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
      <SidePanel version={version} />
      <main className="flex min-h-screen flex-col px-6 py-10 sm:px-8 lg:min-h-0 lg:overflow-y-auto lg:pt-5 lg:pb-6">
        <PanelSwitch version={version} onChange={setVersion} />
        <div className="mx-auto w-full max-w-[460px] space-y-6 lg:my-auto lg:pt-4">
          <div className="space-y-3 pb-2 lg:hidden">
            <Brand />
            <p className="text-sm text-balance text-muted-foreground">Check your resume, practise interviews and track your progress.</p>
          </div>
          <div className="space-y-3">
            <h1 className="font-heading text-[32px] leading-tight font-bold tracking-tight sm:text-[40px]">{title}</h1>
            <p className="text-[15px] text-muted-foreground">{subtitle}</p>
          </div>
          {children}
        </div>
      </main>
    </div>
  )
}

/** Shared sizes so every auth form looks the same. */
export const AUTH_BUTTON = "h-12 w-full rounded-xl text-[15px] font-semibold"
const AUTH_INPUT = "h-12 rounded-xl border-transparent bg-foreground/8 shadow-none dark:bg-foreground/8"
/** Link inside the line under the title. */
export const AUTH_LINK = "font-semibold text-foreground underline underline-offset-4 hover:text-primary"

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
  hideLabel = false,
  ...inputProps
}: Omit<ComponentProps<"input">, "onChange" | "value"> & {
  label: string
  value: string
  onChange: (value: string) => void
  hint?: string
  /** Show the label inside the box instead of above it. Screen readers still read it. */
  hideLabel?: boolean
}) {
  const id = useId()
  return (
    <div className={cn("min-w-0", !hideLabel && "space-y-2")}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "block text-sm font-medium"}>
        {label}
      </label>
      <InputGroup className={AUTH_INPUT}>
        <InputGroupInput
          id={id}
          className="h-full px-3.5 text-base md:text-base"
          value={value}
          placeholder={hideLabel ? label : undefined}
          onChange={(event) => onChange(event.target.value)}
          {...inputProps}
        />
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
  hideLabel = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  autoComplete: string
  placeholder?: string
  hideLabel?: boolean
}) {
  const [visible, setVisible] = useState(false)
  const id = useId()
  return (
    <div className={cn(!hideLabel && "space-y-2")}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "block text-sm font-medium"}>
        {label}
      </label>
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
