import { useState, type FormEvent } from "react"
import { Link, useSearchParams } from "@/lib/router"
import { Loader2, MailCheck } from "lucide-react"
import { Button } from "@/components/shadcn/button"
import { errorMessage } from "@/lib/format"
import { AUTH_BUTTON, AuthAlert, AuthDivider, AuthField, AuthLayout, GoogleIcon, PasswordField } from "../components/AuthLayout"
import { adminTestAccount, authService, passwordStrength, testAccount } from "../services/authService"

const STRENGTH_BAR = ["bg-red-500", "bg-red-500", "bg-amber-500", "bg-emerald-500", "bg-emerald-600"]

export default function RegisterPage() {
  const [params] = useSearchParams()
  // /register?test=1 pre-fills the shared test account, /register?test=admin the admin test account (both from .env)
  const testParam = params.get("test")
  const prefill = testParam === "admin" ? adminTestAccount : testParam === "1" ? testAccount : null
  const prefillTest = Boolean(prefill?.enabled)
  const [fullName, setFullName] = useState(prefillTest ? prefill!.name : "")
  const [email, setEmail] = useState(prefillTest ? prefill!.email! : "")
  const [password, setPassword] = useState("")
  const [agree, setAgree] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmationSentTo, setConfirmationSentTo] = useState<string | null>(null)
  const strength = passwordStrength(password)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (fullName.trim().length < 2) return setError("Enter your full name.")
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Enter a valid email address.")
    if (password.length < 8) return setError("Password must be at least 8 characters.")
    if (!agree) return setError("Tick the box to agree before you continue.")
    setSubmitting(true)
    try {
      const result = await authService.signUp(fullName.trim(), email.trim(), password)
      if (result.needsConfirmation) setConfirmationSentTo(email.trim())
      // Otherwise the session is active and GuestRoute redirects to the dashboard.
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  const google = async () => {
    setError(null)
    setGoogleLoading(true)
    try {
      await authService.signInWithGoogle()
    } catch (err) {
      setError(errorMessage(err))
      setGoogleLoading(false)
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
    <AuthLayout title="Create your account" subtitle="It takes less than a minute.">
      {error && <AuthAlert tone="error">{error}</AuthAlert>}

      <form className="space-y-5" onSubmit={submit} noValidate>
        <AuthField label="Full name" value={fullName} onChange={setFullName} autoComplete="name" />
        <AuthField
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          autoComplete="email"
          placeholder="you@example.com"
        />
        <div className="space-y-2">
          <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="new-password" />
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
        <Button type="submit" className={AUTH_BUTTON} disabled={submitting || googleLoading}>
          {submitting && <Loader2 className="animate-spin" aria-hidden="true" />}
          {submitting ? "Creating account…" : "Create account"}
        </Button>
      </form>

      <AuthDivider>or</AuthDivider>

      <Button variant="outline" className={AUTH_BUTTON} onClick={google} disabled={googleLoading || submitting}>
        {googleLoading ? <Loader2 className="animate-spin" aria-hidden="true" /> : <GoogleIcon aria-hidden="true" />}
        Sign up with Google
      </Button>

      <p className="text-center text-[15px] text-muted-foreground">
        Already have an account?{" "}
        <Link to="/login" className="inline-flex min-h-11 items-center font-semibold text-foreground underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  )
}
