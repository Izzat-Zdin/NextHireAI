
import { api } from "@/lib/api"
import type {
  LearningProgressRow,
  LearningResource,
} from "@/lib/types"

export type ProgressPatch = Partial<
  Pick<
    LearningProgressRow,
    "status" | "progress_percent" | "completed_at"
  >
>

// Get current date and time
const now = () => new Date().toISOString()

// Ensure percentage stays between 0 and 100
const clampPercent = (value: number): number => {
  return Math.max(
    0,
    Math.min(
      100,
      Math.round(Number.isFinite(value) ? value : 0)
    )
  )
}

// Progress state transitions
export const progressPatches = {

  // Save resource to learning plan
  save(): ProgressPatch {
    return {
      status: "Not Started",
      progress_percent: 0,
      completed_at: null,
    }
  },

  // Start or resume learning
  start(current?: LearningProgressRow | null): ProgressPatch {
    const keepPercent =
      current && current.status !== "Completed"
        ? current.progress_percent
        : 0

    return {
      status: "In Progress",
      progress_percent: keepPercent,
      completed_at: null,
    }
  },

  // Complete learning resource
  complete(): ProgressPatch {
    return {
      status: "Completed",
      progress_percent: 100,
      completed_at: now(),
    }
  },

  // Update learning percentage
  percent(
    value: number,
    current?: LearningProgressRow | null
  ): ProgressPatch {
    const percent = clampPercent(value)

    if (percent >= 100) {
      return progressPatches.complete()
    }

    if (
      percent === 0 &&
      (!current || current.status === "Not Started")
    ) {
      return progressPatches.save()
    }

    return {
      status: "In Progress",
      progress_percent: percent,
      completed_at: null,
    }
  },
}

// Create or update progress in database
function upsertProgress(
  resourceId: string,
  patch: ProgressPatch
): Promise<LearningProgressRow> {
  return api.put<LearningProgressRow>(
    `/api/learning/resources/${resourceId}/progress`,
    patch
  )
}

// Save resource to learning plan
export function saveToPlan(
  resourceId: string
): Promise<LearningProgressRow> {
  return upsertProgress(
    resourceId,
    progressPatches.save()
  )
}

// Start learning
export function startResource(
  resourceId: string,
  current?: LearningProgressRow | null
): Promise<LearningProgressRow> {
  return upsertProgress(
    resourceId,
    progressPatches.start(current)
  )
}

// Complete learning
export function completeResource(
  resourceId: string
): Promise<LearningProgressRow> {
  return upsertProgress(
    resourceId,
    progressPatches.complete()
  )
}

// Update progress percentage
export function updateProgress(
  resourceId: string,
  percent: number,
  current?: LearningProgressRow | null
): Promise<LearningProgressRow> {
  return upsertProgress(
    resourceId,
    progressPatches.percent(percent, current)
  )
}

// Remove resource from learning plan
export async function removeFromPlan(
  resourceId: string
): Promise<void> {
  await api.delete(
    `/api/learning/resources/${resourceId}/progress`
  )
}

// Fetch a single learning resource
export async function fetchResource(
  resourceId: string
): Promise<LearningResource | null> {
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

  if (!uuidRegex.test(resourceId)) {
    return null
  }

  return api.getOrNull<LearningResource>(
    `/api/learning/resources/${resourceId}`
  )
}

// Export learning service
export const learningService = {
  saveToPlan,
  startResource,
  completeResource,
  updateProgress,
  removeFromPlan,
  fetchResource,
}