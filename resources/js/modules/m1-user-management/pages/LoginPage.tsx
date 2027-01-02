import { useState, type FormEvent } from "react"
import { Link } from "@/lib/router"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/shadcn/button"
import { errorMessage } from "@/lib/format"
import { AUTH_BUTTON, AUTH_LINK, AuthAlert, AuthField, AuthLayout, PasswordField } from "../components/AuthLayout"
import { SignInOptions } from "../components/SignInOptions"
import { useAuth } from "../context/AuthContext"
import { authService } from "../services/authService"

export default function LoginPage() {
  const { authNotice, setAuthNotice } = useAuth()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [otherBusy, setOtherBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setAuthNotice(null)
    if (!email.includes("@")) return setError("Enter a valid email address.")
    if (!password) return setError("Enter your password.")
    setSubmitting(true)
    try {
      await authService.signIn(email.trim(), password)
      // GuestRoute redirects once the profile is loaded.
    } catch (err) {
      setError(errorMessage(err))
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      title="Welcome back"
      subtitle={
        <>
          New to NextHire?{" "}
          <Link to="/register" className={AUTH_LINK}>
            Create an account
          </Link>
        </>
      }
    >
      {authNotice && <AuthAlert tone="error">{authNotice}</AuthAlert>}
      {error && <AuthAlert tone="error">{error}</AuthAlert>}

      <form className="space-y-4" onSubmit={submit} noValidate>
        <AuthField label="Email" hideLabel type="email" value={email} onChange={setEmail} autoComplete="email" />
        <PasswordField label="Password" hideLabel placeholder="Enter your password" value={password} onChange={setPassword} autoComplete="current-password" />
        <div className="flex justify-end">
          <Link to="/forgot-password" className="-my-2 py-2 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" className={AUTH_BUTTON} disabled={submitting || otherBusy}>
          {submitting && <Loader2 className="animate-spin" aria-hidden="true" />}
          {submitting ? "Logging in…" : "Log in"}
        </Button>
      </form>

      <SignInOptions label="Or log in with" disabled={submitting} onBusyChange={setOtherBusy} onError={setError} />
    </AuthLayout>
  )
}
