import { useState, type FormEvent } from "react"
import { Link } from "@/lib/router"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/shadcn/button"
import { errorMessage } from "@/lib/format"
import { AUTH_BUTTON, AuthAlert, AuthDivider, AuthField, AuthLayout, GoogleIcon, PasswordField } from "../components/AuthLayout"
import { useAuth } from "../context/AuthContext"
import { authService, testAccounts, type TestAccount } from "../services/authService"

export default function LoginPage() {
  const { authNotice, setAuthNotice } = useAuth()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [testLoading, setTestLoading] = useState<TestAccount["id"] | null>(null)
  const [failedTest, setFailedTest] = useState<TestAccount | null>(null)
  const enabledTestAccounts = testAccounts.filter((account) => account.enabled)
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

  const testLogin = async (account: TestAccount) => {
    setError(null)
    setAuthNotice(null)
    setFailedTest(null)
    setTestLoading(account.id)
    try {
      await authService.signInAsTestAccount(account)
    } catch (err) {
      setError(errorMessage(err))
      setFailedTest(account)
      setTestLoading(null)
    }
  }

  const busy = submitting || googleLoading || testLoading !== null

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to continue.">
      {authNotice && <AuthAlert tone="error">{authNotice}</AuthAlert>}
      {error && <AuthAlert tone="error">{error}</AuthAlert>}

      <form className="space-y-5" onSubmit={submit} noValidate>
        <AuthField
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          autoComplete="email"
          placeholder="you@example.com"
        />
        <PasswordField
          label="Password"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          action={
            <Link to="/forgot-password" className="-my-3 py-3 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
              Forgot password?
            </Link>
          }
        />
        <Button type="submit" className={AUTH_BUTTON} disabled={busy}>
          {submitting && <Loader2 className="animate-spin" aria-hidden="true" />}
          {submitting ? "Signing in…" : "Sign in"}
        </Button>
      </form>

      <AuthDivider>or</AuthDivider>

      <Button variant="outline" className={AUTH_BUTTON} onClick={google} disabled={busy}>
        {googleLoading ? <Loader2 className="animate-spin" aria-hidden="true" /> : <GoogleIcon aria-hidden="true" />}
        Continue with Google
      </Button>

      <div className="text-center">
        <p className="text-[15px] text-muted-foreground">
          New to NextHire?{" "}
          <Link to="/register" className="inline-flex min-h-11 items-center font-semibold text-foreground underline-offset-4 hover:underline">
            Create an account
          </Link>
        </p>
        {enabledTestAccounts.length > 0 && (
          <div className="flex flex-wrap items-center justify-center text-[13px] text-muted-foreground">
            Test access:
            {enabledTestAccounts.map((account) => (
              <button
                key={account.id}
                type="button"
                className="min-h-11 cursor-pointer px-2 underline underline-offset-4 hover:text-foreground disabled:cursor-default disabled:opacity-60"
                onClick={() => void testLogin(account)}
                disabled={busy}
              >
                {testLoading === account.id ? "Signing in…" : account.name}
              </button>
            ))}
          </div>
        )}
        {failedTest && error?.includes("does not exist yet") && (
          <Link to={`/register?${failedTest.registerQuery}`} className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4">
            Register the {failedTest.name} account now
          </Link>
        )}
      </div>
    </AuthLayout>
  )
}
