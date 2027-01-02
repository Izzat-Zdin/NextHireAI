import { useState, type FormEvent } from "react"
import { Link, useSearchParams } from "@/lib/router"
import { Loader2, MailCheck } from "lucide-react"
import { Button } from "@/components/shadcn/button"
import { errorMessage } from "@/lib/format"
import { AUTH_BUTTON, AUTH_LINK, AuthAlert, AuthField, AuthLayout, PasswordField } from "../components/AuthLayout"
import { SignInOptions } from "../components/SignInOptions"
import { adminTestAccount, authService, passwordStrength, testAccount } from "../services/authService"

const STRENGTH_BAR = ["bg-red-500", "bg-red-500", "bg-amber-500", "bg-emerald-500", "bg-emerald-600"]

export default function RegisterPage() {
  const [params] = useSearchParams()
  // /register?test=1 pre-fills the shared test account, /register?test=admin the admin test account (both from .env)
  const testParam = params.get("test")
  const prefill = testParam === "admin" ? adminTestAccount : testParam === "1" ? testAccount : null
  const prefillTest = Boolean(prefill?.enabled)
  const [firstName, setFirstName] = useState(prefillTest ? prefill!.name.split(" ")[0] : "")
  const [lastName, setLastName] = useState(prefillTest ? prefill!.name.split(" ").slice(1).join(" ") : "")
  const [email, setEmail] = useState(prefillTest ? prefill!.email! : "")
  const [password, setPassword] = useState("")
  const [agree, setAgree] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [otherBusy, setOtherBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmationSentTo, setConfirmationSentTo] = useState<string | null>(null)
  const strength = passwordStrength(password)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    // Saved as one full name. The last name can stay empty: not everyone has one.
    const fullName = `${firstName.trim()} ${lastName.trim()}`.trim()
    if (!firstName.trim() || fullName.length < 2) return setError("Enter your first name.")
    if (fullName.length > 120) return setError("Your name must be 120 characters or fewer.")
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Enter a valid email address.")
    if (password.length < 8) return setError("Password must be at least 8 characters.")
    if (!agree) return setError("Tick the box to agree before you continue.")
    setSubmitting(true)
    try {
      const result = await authService.signUp(fullName, email.trim(), password)
      if (result.needsConfirmation) setConfirmationSentTo(email.trim())
      // Otherwise the session is active and GuestRoute redirects to the dashboard.
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  if (confirmationSentTo) {
    return (
      <AuthLayout title="Check your inbox" subtitle="One more step to activate your account.">
        <div className="space-y-4 rounded-lg border bg-background p-6 text-center">
          <MailCheck className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
          <h2 className="font-heading text-lg font-bold">Confirmation email sent</h2>
          <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
            We sent a confirmation link to <strong className="text-foreground">{confirmationSentTo}</strong>. Click it to
            activate your account, then sign in.
          </p>
          <Button asChild className={AUTH_BUTTON}>
            <Link to="/login">Back to sign in</Link>
          </Button>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Create an account"
      subtitle={
        <>
          Already have an account?{" "}
          <Link to="/login" className={AUTH_LINK}>
            Log in
          </Link>
        </>
      }
    >
      {error && <AuthAlert tone="error">{error}</AuthAlert>}

      <form className="space-y-4" onSubmit={submit} noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <AuthField label="First name" hideLabel value={firstName} onChange={setFirstName} autoComplete="given-name" />
          <AuthField label="Last name" hideLabel value={lastName} onChange={setLastName} autoComplete="family-name" />
        </div>
        <AuthField label="Email" hideLabel type="email" value={email} onChange={setEmail} autoComplete="email" />
        <div className="space-y-2">
          <PasswordField label="Password" hideLabel placeholder="Enter your password" value={password} onChange={setPassword} autoComplete="new-password" />
          <div className="flex items-center justify-between gap-3 text-[13px] text-muted-foreground">
            <p>{password.length < 8 ? "At least 8 characters" : `${strength.label} password`}</p>
            {password.length >= 8 && (
              <div className="flex gap-1" aria-hidden="true">
                {[1, 2, 3, 4].map((bar) => (
                  <span key={bar} className={`h-1 w-5 rounded-full ${strength.score >= bar ? STRENGTH_BAR[strength.score] : "bg-foreground/15"}`} />
                ))}
              </div>
            )}
          </div>
        </div>
        <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm leading-normal text-muted-foreground">
          <input
            type="checkbox"
            checked={agree}
            onChange={(event) => setAgree(event.target.checked)}
            className="mt-0.5 size-[18px] shrink-0 cursor-pointer accent-(--primary) dark:[color-scheme:dark]"
          />
          I agree that NextHire may store my profile, resume and interview data to give me feedback.
        </label>
        <Button type="submit" className={AUTH_BUTTON} disabled={submitting || otherBusy}>
          {submitting && <Loader2 className="animate-spin" aria-hidden="true" />}
          {submitting ? "Creating account…" : "Create account"}
        </Button>
      </form>

      <SignInOptions label="Or register with" disabled={submitting} onBusyChange={setOtherBusy} onError={setError} />
    </AuthLayout>
  )
}
