import { api } from "@/lib/api"

export interface RecentActivity {
  kind: "joined" | "interview" | "resume" | "course"
  userId: string
  name: string
  score: number | null
  /** Course title, for finished courses. */
  title: string | null
  at: string
}

export interface AdminDashboard {
  /** Monday of each week shown, oldest first (YYYY-MM-DD). */
  weeks: string[]
  users: { total: number; weekly: number[]; running: number[] }
  interviews: { total: number; weekly: number[] }
  resumes: { total: number; weekly: number[] }
  /** `previous` is the average before this week started. */
  score: { average: number | null; running: (number | null)[]; previous: number | null }
  journey: { signedUp: number; resume: number; interview: number; readiness: number; learning: number }
  scoreRanges: { label: string; count: number }[]
  missingSkills: { skill: string; resumes: number }[]
  coursesByTag: Record<string, number>
  recent: RecentActivity[]
}

export const getAdminDashboard = () => api.get<AdminDashboard>("/api/admin/dashboard")
