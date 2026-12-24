import { useCallback, useEffect, useState } from "react"
import { Alert, LoadingState, PageIntro } from "@/components/ui"
import { errorMessage } from "@/lib/format"
import { completedSessions, fetchLearningProgress, fetchResources, fetchResumes, fetchSessions } from "@/lib/insights"
import { TARGET_ROLES } from "@/lib/skills"
import type { InterviewSessionSummary, LearningProgressRow, LearningResource, ResumeRow } from "@/lib/types"
import { useAuth } from "@/modules/m1-user-management/context/AuthContext"
import { AssessmentResultView } from "../components/AssessmentResultView"
import { AssessmentWizard } from "../components/AssessmentWizard"
import { computeReadiness, type AssessmentResult } from "../services/assessmentEngine"
import { currentTarget, saveReadinessCheck, type ReadinessCheck } from "../services/readinessCheck"
import { moduleLabel } from "@/components/navigation"

interface Data {
  resumes: ResumeRow[]
  sessions: InterviewSessionSummary[]
  learning: LearningProgressRow[]
  resources: LearningResource[]
}

const assess = (check: ReadinessCheck, data: Data): AssessmentResult => ({
  ...computeReadiness({ role: check.role, ratings: check.ratings, ...data }),
  target_role: check.role,
  assessed_at: check.assessed_at,
})

export default function ReadinessPage() {
  const { profile } = useAuth()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The ERD has no readiness table: the answers are kept in this browser and the score is computed again.
  const [result, setResult] = useState<AssessmentResult | null>(null)
  const [mode, setMode] = useState<"wizard" | "result">("wizard")

  const load = useCallback(async () => {
    if (!profile) return
    try {
      const [resumes, sessions, learning, resources] = await Promise.all([
        fetchResumes(profile.user_id),
        // Same window as the report: cancelled sessions also count towards the limit.
        fetchSessions(profile.user_id, 500),
        fetchLearningProgress(profile.user_id),
        fetchResources(),
      ])
      const loaded = { resumes, sessions, learning, resources }
      setData(loaded)
      const { check } = currentTarget(profile.user_id, loaded)
      if (check) {
        setResult(assess(check, loaded))
        setMode("result")
      }
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [profile])

  useEffect(() => {
    void load()
  }, [load])

  if (!profile) return null
  if (!data) return error ? <Alert tone="error">{error}</Alert> : <LoadingState label="Loading readiness data…" />

  const { role: inferred, otherCheck } = currentTarget(profile.user_id, data)
  const defaultRole = result?.target_role ?? (inferred && TARGET_ROLES.includes(inferred) ? inferred : TARGET_ROLES[0])

  const submit = (role: string, ratings: Record<string, number>) => {
    setError(null)
    try {
      const check: ReadinessCheck = { role, ratings, assessed_at: new Date().toISOString() }
      setResult(assess(check, data))
      saveReadinessCheck(profile.user_id, check)
      setMode("result")
      window.scrollTo({ top: 0, behavior: "smooth" })
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const showResult = mode === "result" && result

  return (
    <>
      <PageIntro
        eyebrow={moduleLabel(4)}
        title={showResult ? "Your career readiness" : "Measure your career readiness"}
        description={
          showResult
            ? "See how ready you are for your target role, where you are strong, and exactly what to work on next."
            : "A short self-assessment combined with your resume, mock interview and learning evidence."
        }
      />
      {error && <Alert tone="error" onClose={() => setError(null)}>{error}</Alert>}

      {!result && otherCheck && inferred && (
        <Alert tone="info">
          Your last check was for {otherCheck.role}, but your latest resume is for {inferred}. Take the check again for {inferred}.
        </Alert>
      )}

      {showResult ? (
        <AssessmentResultView assessment={result} candidateName={profile.full_name || profile.email} onRetake={() => setMode("wizard")} />
      ) : (
        <AssessmentWizard
          key={result?.assessed_at ?? "first"}
          defaultRole={defaultRole}
          onCancel={result ? () => setMode("result") : undefined}
          onSubmit={submit}
          evidence={{
            resumeScore: data.resumes[0] ? Math.round(Number(data.resumes[0].overall_score)) : null,
            interviewCount: completedSessions(data.sessions).length,
            learningCompleted: data.learning.filter((item) => item.status === "Completed").length,
          }}
        />
      )}
    </>
  )
}
