import { useState } from "react"
import { Loader2 } from "lucide-react"
import { AuthDivider } from "@/components/auth-divider"
import { GoogleIcon } from "@/components/google-icon"
import { Button } from "@/components/shadcn/button"
import { errorMessage } from "@/lib/format"
import { Link } from "@/lib/router"
import { useAuth } from "../context/AuthContext"
import { authService, testAccounts, type TestAccount } from "../services/authService"

const SOCIAL_BUTTON = "h-12 rounded-xl text-[15px] font-semibold"

function AppleIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
    </svg>
  )
}

/** Everything under the main form button: Google, Apple (not ready yet) and the test accounts. */
export function SignInOptions({
  label,
  disabled,
  onBusyChange,
  onError,
}: {
  /** Text on the line above the buttons, e.g. "Or register with". */
  label: string
  /** The form is being sent. */
  disabled: boolean
  onBusyChange: (busy: boolean) => void
  onError: (message: string | null) => void
}) {
  const { setAuthNotice } = useAuth()
  const [loading, setLoading] = useState<"google" | TestAccount["id"] | null>(null)
  const [missingAccount, setMissingAccount] = useState<TestAccount | null>(null)
  const [appleNote, setAppleNote] = useState(false)
  const enabledTestAccounts = testAccounts.filter((account) => account.enabled)
  const busy = disabled || loading !== null

  const run = async (id: "google" | TestAccount["id"], action: () => Promise<unknown>) => {
    onError(null)
    setAuthNotice(null)
    setAppleNote(false)
    setMissingAccount(null)
    setLoading(id)
    onBusyChange(true)
    try {
      await action()
      // The page moves on by itself once the user is signed in.
    } catch (err) {
      const message = errorMessage(err)
      onError(message)
      if (message.includes("does not exist yet")) setMissingAccount(testAccounts.find((account) => account.id === id) ?? null)
      setLoading(null)
      onBusyChange(false)
    }
  }

  return (
    <>
      <AuthDivider>{label}</AuthDivider>

      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <Button
            type="button"
            variant="outline"
            className={SOCIAL_BUTTON}
            onClick={() => void run("google", () => authService.signInWithGoogle())}
            disabled={busy}
          >
            {loading === "google" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <GoogleIcon aria-hidden="true" />}
            Google
          </Button>
          <Button type="button" variant="outline" className={SOCIAL_BUTTON} onClick={() => setAppleNote(true)} disabled={busy}>
            <AppleIcon />
            Apple
          </Button>
        </div>
        <p role="status" className="text-center text-sm text-muted-foreground empty:hidden">
          {appleNote && "Apple sign-in is coming soon. Please use Google or your email."}
        </p>
      </div>

      {enabledTestAccounts.length > 0 && (
        <div className="flex flex-wrap items-center justify-center text-[13px] text-muted-foreground">
          Test access:
          {enabledTestAccounts.map((account) => (
            <button
              key={account.id}
              type="button"
              className="min-h-11 cursor-pointer px-2 underline underline-offset-4 hover:text-foreground disabled:cursor-default disabled:opacity-60"
              onClick={() => void run(account.id, () => authService.signInAsTestAccount(account))}
              disabled={busy}
            >
              {loading === account.id ? "Signing in…" : account.name}
            </button>
          ))}
          {missingAccount && (
            <Link
              to={`/register?${missingAccount.registerQuery}`}
              className="inline-flex min-h-11 w-full items-center justify-center text-sm font-medium underline underline-offset-4"
            >
              Register the {missingAccount.name} account now
            </Link>
          )}
        </div>
      )}
    </>
  )
}
