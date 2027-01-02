import { useEffect, useState, type ReactNode } from "react"
import { Link } from "@/lib/router"
import { BookOpen, CalendarDays, ChevronRight, FileText, KeyRound, Mail, MessageSquareText, Pencil, Save, X, type LucideIcon } from "lucide-react"
import { buttonVariants } from "@/components/shadcn/button"
import { Alert, Badge, Button, Card, Field, PageIntro, Spinner, useFlash } from "@/components/ui"
import { errorMessage, formatDate } from "@/lib/format"
import { fetchLearningProgress, fetchResumes, fetchSessions } from "@/lib/insights"
import { cn } from "@/lib/utils"
import { ChangePasswordDialog } from "../components/ChangePasswordDialog"
import { ProfilePhotoEditor } from "../components/ProfilePhotoEditor"
import { useAuth } from "../context/AuthContext"
import { profileService } from "../services/profileService"

interface ActivityCounts {
  resumes: number
  interviews: number
  learning: number
}

function GoogleMark() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
    </svg>
  )
}

function StatCard({
  icon: Icon,
  label,
  value,
  to,
  linkLabel,
}: {
  icon: LucideIcon
  label: string
  value: string
  to: string
  linkLabel: string
}) {
  return (
    <li className="flex min-w-0 items-center gap-3 rounded-xl border bg-card p-4 text-card-foreground shadow-sm">
      <span className="grid size-11 shrink-0 place-items-center rounded-lg border bg-muted text-foreground">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-snug text-muted-foreground">{label}</p>
        <strong className="block font-heading text-2xl font-bold leading-tight tabular-nums">{value}</strong>
      </div>
      <Link
        to={to}
        className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "shrink-0 gap-1 px-2 text-primary has-[>svg]:px-2 pointer-coarse:min-h-11")}
        aria-label={`${linkLabel}: ${label}`}
      >
        {linkLabel} <ChevronRight aria-hidden="true" />
      </Link>
    </li>
  )
}

/** `stack` puts the value under its label on phones, for long values such as an email address. */
function DetailRow({ label, hint, stack, children }: { label: string; hint?: string; stack?: boolean; children: ReactNode }) {
  return (
    <div className={cn("flex min-h-15 min-w-0 items-center justify-between gap-4 py-2.5 text-sm", stack && "max-sm:flex-col max-sm:items-start max-sm:gap-1")}>
      <dt className="text-muted-foreground">
        {label}
        {hint && <span className="mt-0.5 block text-xs">{hint}</span>}
      </dt>
      <dd className={cn("min-w-0 text-right font-medium [overflow-wrap:anywhere]", stack && "max-sm:text-left")}>{children}</dd>
    </div>
  )
}

export default function ProfilePage() {
  const { profile, setProfile, user, refreshProfile } = useAuth()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(profile?.full_name ?? "")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [flash, setFlash] = useFlash()
  const [pwOpen, setPwOpen] = useState(false)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [activity, setActivity] = useState<ActivityCounts | null>(null)
  const [activityError, setActivityError] = useState(false)
  const userId = profile?.user_id
  // Admins do not use the resume, interview and learning modules, so they get no activity cards.
  const showActivity = profile?.role !== "admin"

  useEffect(() => {
    if (profile && !editing) setName(profile.full_name)
  }, [profile, editing])

  useEffect(() => {
    if (!userId || !showActivity) return
    let cancelled = false
    Promise.all([fetchResumes(userId, 500), fetchSessions(userId, 500), fetchLearningProgress(userId)])
      .then(([resumes, sessions, progress]) => {
        if (cancelled) return
        setActivity({
          resumes: resumes.length,
          interviews: sessions.filter((session) => session.status === "Finish").length,
          learning: progress.filter((item) => item.status === "Completed").length,
        })
      })
      .catch(() => {
        if (!cancelled) setActivityError(true)
      })
    return () => {
      cancelled = true
    }
  }, [userId, showActivity])

  if (!profile) return null

  const provider = user?.app_metadata?.provider
  const isGoogle = provider === "google"
  // Uploaded photo, or the Google photo for Google sign-ins (users.avatar_url).
  const avatarUrl = (user?.user_metadata?.avatar_url as string | undefined) ?? null
  const displayName = profile.full_name || profile.email

  const cancelEdit = () => {
    setEditing(false)
    setError(null)
    setName(profile.full_name)
  }

  const save = async () => {
    setError(null)
    const fullName = name.trim().replace(/\s+/g, " ")
    if (!fullName) return setError("Full name is required.")
    if (fullName.length > 120) return setError("Full name must be 120 characters or fewer.")
    if (fullName === profile.full_name) return setEditing(false)
    setSaving(true)
    try {
      const updated = await profileService.updateProfile(profile.user_id, { full_name: fullName })
      setProfile(updated)
      setEditing(false)
      setFlash("Name updated.")
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const count = (value: number | undefined) => (activityError ? "—" : value === undefined ? "…" : String(value))

  return (
    <>
      <PageIntro
        title="User profile management"
        description="Manage your name, sign-in details and password."
      />
      {flash && <Alert tone="success" onClose={() => setFlash(null)}>{flash}</Alert>}
      {photoError && <Alert tone="error" onClose={() => setPhotoError(null)}>{photoError}</Alert>}

      <Card className="mb-4">
        <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center">
          <ProfilePhotoEditor
            name={displayName}
            url={avatarUrl}
            onError={(message) => {
              setFlash(null)
              setPhotoError(message)
            }}
            onSaved={(updated, message) => {
              setPhotoError(null)
              setProfile(updated)
              setFlash(message)
              // The sidebar avatar reads the shared auth props, so reload them.
              void refreshProfile()
            }}
          />
          {editing ? (
            <form
              noValidate
              className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-end"
              onSubmit={(event) => {
                event.preventDefault()
                void save()
              }}
            >
              <div className="min-w-0 flex-1 sm:max-w-md">
                <Field label="Full name" value={name} onChange={setName} required autoComplete="name" />
              </div>
              <div className="flex gap-2 sm:ml-auto">
                <Button type="submit" disabled={saving}>
                  {saving ? <Spinner label="Saving…" /> : <><Save /> Save</>}
                </Button>
                <Button type="button" variant="secondary" onClick={cancelEdit} disabled={saving}>
                  <X /> Cancel
                </Button>
              </div>
            </form>
          ) : (
            <>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h2 className="min-w-0 font-heading text-xl font-semibold leading-tight tracking-tight [overflow-wrap:anywhere] sm:text-2xl">
                    {profile.full_name || "Unnamed user"}
                  </h2>
                  <Badge tone={profile.status === "active" ? "green" : "red"}>{profile.status === "active" ? "Active" : "Inactive"}</Badge>
                </div>
                <p className="mt-2 flex flex-col gap-x-5 gap-y-1 text-sm text-muted-foreground sm:flex-row sm:flex-wrap">
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <Mail className="size-4 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{profile.email}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
                    Joined {formatDate(profile.created_at)}
                  </span>
                </p>
              </div>
              <Button className="self-start sm:self-center" variant="secondary" onClick={() => setEditing(true)}>
                <Pencil /> Edit name
              </Button>
            </>
          )}
        </div>
        {error && <div className="mt-4"><Alert tone="error" onClose={() => setError(null)}>{error}</Alert></div>}
      </Card>

      {activityError && <p className="mb-3 text-sm text-muted-foreground">Activity could not be loaded right now.</p>}
      {showActivity && (
        <ul className="mb-4 grid gap-4 lg:grid-cols-3">
          <StatCard icon={FileText} label="Resumes analysed" value={count(activity?.resumes)} to="/resume/history" linkLabel="History" />
          <StatCard icon={MessageSquareText} label="Interviews finished" value={count(activity?.interviews)} to="/interview/history" linkLabel="History" />
          <StatCard icon={BookOpen} label="Learning completed" value={count(activity?.learning)} to="/progress" linkLabel="Progress" />
        </ul>
      )}

      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <Card title="Account details">
          <dl className="divide-y">
            <DetailRow label="Full name">{profile.full_name || "Unnamed user"}</DetailRow>
            <DetailRow label="Email address" hint="Managed by your sign-in account" stack>{profile.email}</DetailRow>
            <DetailRow label="Role">{profile.role === "admin" ? "Administrator" : "User"}</DetailRow>
            <DetailRow label="Last updated">{formatDate(profile.updated_at)}</DetailRow>
          </dl>
        </Card>

        <Card title="Sign-in & security">
          <dl className="divide-y">
            <DetailRow label="Sign-in method">
              <span className="inline-flex items-center gap-1.5">
                {isGoogle ? <GoogleMark /> : <Mail className="size-4 text-muted-foreground" aria-hidden="true" />}
                {isGoogle ? "Google" : "Email and password"}
              </span>
            </DetailRow>
            {isGoogle ? (
              <DetailRow label="Password">Managed in your Google account</DetailRow>
            ) : (
              <DetailRow label="Password" hint="At least 8 characters">
                <Button variant="secondary" onClick={() => setPwOpen(true)}>
                  <KeyRound /> Change password
                </Button>
              </DetailRow>
            )}
          </dl>
        </Card>
      </div>
      {!isGoogle && <ChangePasswordDialog open={pwOpen} onOpenChange={setPwOpen} onChanged={() => setFlash("Password updated.")} />}
    </>
  )
}
