import { useId, useState } from "react"
import { Eye, EyeOff } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/shadcn/dialog"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/shadcn/input-group"
import { Button, Spinner } from "@/components/ui"
import { errorMessage } from "@/lib/format"
import { cn } from "@/lib/utils"
import { authService } from "../services/authService"

const MIN_LENGTH = 8
const STRENGTH = ["Weak password", "Fair password", "Good password", "Strong password"]

/** 1 to 4, from length and variety. A guide only: the server asks for 8 characters. */
function strengthOf(password: string): number {
  if (new Set(password).size < 5) return 1
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z\d]/].filter((kind) => kind.test(password)).length
  return 1 + Number(password.length >= 12) + Number(kinds >= 2) + Number(kinds >= 3 || password.length >= 16)
}

function PasswordInput({
  label,
  value,
  onChange,
  autoComplete,
  describedBy,
  invalid,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  autoComplete: string
  describedBy?: string
  invalid?: boolean
}) {
  const [visible, setVisible] = useState(false)
  const id = useId()
  return (
    <div className="flex flex-col gap-2.5">
      <label htmlFor={id} className="text-sm leading-none text-muted-foreground">
        {label}
      </label>
      <InputGroup className="h-11 bg-transparent">
        <InputGroupInput
          id={id}
          className="h-full"
          type={visible ? "text" : "password"}
          value={value}
          required
          autoComplete={autoComplete}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-sm"
            className="h-11 w-11 rounded-none rounded-r-md"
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

function ChangePasswordForm({ saving, setSaving, onDone }: { saving: boolean; setSaving: (saving: boolean) => void; onDone: () => void }) {
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [error, setError] = useState<string | null>(null)
  const hintId = useId()
  const errorId = useId()

  const longEnough = next.length >= MIN_LENGTH
  const same = longEnough && next === current
  const ready = current !== "" && longEnough && !same
  const strength = longEnough && !same ? strengthOf(next) : 0
  const hint = !longEnough ? `At least ${MIN_LENGTH} characters` : same ? "Choose one that is different from your current password" : STRENGTH[strength - 1]

  const submit = async () => {
    if (!ready || saving) return
    setError(null)
    setSaving(true)
    try {
      await authService.updatePassword(current, next)
      onDone()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <div>
        <PasswordInput
          label="Current password"
          value={current}
          onChange={(value) => {
            setCurrent(value)
            setError(null)
          }}
          autoComplete="current-password"
          describedBy={error ? errorId : undefined}
          invalid={error !== null}
        />
        {error && (
          <p id={errorId} role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">
            {error} Forgot it? Log out, then choose “Forgot password” on the sign-in page.
          </p>
        )}
      </div>
      <div>
        <PasswordInput label="New password" value={next} onChange={setNext} autoComplete="new-password" describedBy={hintId} />
        <div aria-hidden="true" className="mt-2.5 h-[3px] overflow-hidden rounded-full bg-muted">
          <div
            className={cn("h-full rounded-full transition-[width] duration-200", strength >= 3 ? "bg-success" : "bg-amber-600 dark:bg-amber-400")}
            style={{ width: `${strength * 25}%` }}
          />
        </div>
        <p
          id={hintId}
          aria-live="polite"
          className={cn("mt-2 text-sm", strength >= 3 ? "text-success" : strength > 0 ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}
        >
          {hint}
        </p>
      </div>
      <Button type="submit" className="h-11 w-full" disabled={saving || !ready}>
        {saving ? <Spinner label="Updating…" /> : "Update password"}
      </Button>
    </form>
  )
}

/** Change password popup (Module 1). The form is mounted only while open, so nothing typed is kept after closing. */
export function ChangePasswordDialog({ open, onOpenChange, onChanged }: { open: boolean; onOpenChange: (open: boolean) => void; onChanged: () => void }) {
  const [saving, setSaving] = useState(false)
  return (
    <Dialog open={open} onOpenChange={(value) => !saving && onOpenChange(value)}>
      <DialogContent className="gap-5 rounded-2xl bg-card p-7 sm:max-w-[25rem]">
        <DialogHeader className="text-left">
          <DialogTitle className="font-heading text-xl">Change password</DialogTitle>
          <DialogDescription className="sr-only">Enter your current password, then a new one.</DialogDescription>
        </DialogHeader>
        <ChangePasswordForm
          saving={saving}
          setSaving={setSaving}
          onDone={() => {
            onOpenChange(false)
            onChanged()
          }}
        />
      </DialogContent>
    </Dialog>
  )
}
