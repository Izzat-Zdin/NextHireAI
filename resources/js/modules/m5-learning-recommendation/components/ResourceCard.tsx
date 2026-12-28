import { Link } from "@/lib/router"

import {
  Bookmark,
  BookmarkCheck,
  CircleCheck,
  ExternalLink,
  Sparkles,
} from "lucide-react"

import { Badge, Button } from "@/components/ui"
import { Button as UiButton } from "@/components/shadcn/button"
import { Card as UiCard } from "@/components/shadcn/card"

import { formatDate } from "@/lib/format"
import type { RankedResource } from "@/lib/insights"
import { skillLabel } from "@/lib/skills"
import type { LearningProgressRow } from "@/lib/types"

import type { LearningActions } from "../hooks/useLearningProgress"

import {
  DEFAULT_TYPE_ICON,
  isSafeUrl,
  PRIORITY_TONE,
  STATUS_LABEL,
  STATUS_TONE,
  TYPE_ICON,
  typeLabel,
} from "../resourceMeta"

export function ResourceCard({
  item,
  progress,
  pending,
  actions,
}: {
  item: RankedResource
  progress?: LearningProgressRow
  pending: boolean
  actions: LearningActions
  showProgressControls?: boolean
}) {
  const { resource, priority, reason } = item

  const TypeIcon =
    TYPE_ICON[resource.resource_type] ?? DEFAULT_TYPE_ICON

  const status = progress?.status

  const tags = resource.skill_tags.length
    ? resource.skill_tags.map(skillLabel)
    : [resource.skill_name || "General career skills"]

  const canSave = !status || status === "Not Started"

  const bookmarkTitle = !status
    ? "Save to plan"
    : canSave
      ? "Remove from plan"
      : "In your learning plan"

  // Open learning website and update learning status
  const handleOpenLearning = () => {
    if (!isSafeUrl(resource.resource_url) || pending) {
      return
    }

    // Open website in a new tab
    window.open(
      resource.resource_url,
      "_blank",
      "noopener,noreferrer"
    )

    // Change status to In Progress when opened
    if (!status || status === "Not Started") {
      void actions.start(resource)
    }
  }

  // Mark learning resource as completed
  const handleCompleteLearning = () => {
    if (pending || status !== "In Progress") {
      return
    }

    void actions.complete(resource)
  }

  return (
    <UiCard className="h-full min-w-0 gap-0 p-5">

      {/* Icon and type on the left, priority and status on the right */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-md border bg-muted text-foreground">
            <TypeIcon className="size-5" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <span className="truncate text-sm font-medium text-muted-foreground">{typeLabel(resource.resource_type)}</span>
        </div>

        <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
          {status !== "Completed" && <Badge tone={PRIORITY_TONE[priority]}>{priority} priority</Badge>}
          {status && <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>}
        </div>
      </div>

      <h3 className="mt-4 font-heading text-base leading-snug font-semibold [overflow-wrap:anywhere]">
        <Link
          to={`/learning/${resource.resource_id}`}
          className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {resource.title}
        </Link>
      </h3>

      <p className="mt-1.5 text-sm text-muted-foreground">
        <span className="font-medium text-foreground">Builds:</span> {resource.skill_name || tags[0]}
      </p>

      {/* What it covers */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {tags.slice(0, 3).map((tag) => (
          <Badge key={tag} tone="slate">
            {tag}
          </Badge>
        ))}
        {tags.length > 3 && <Badge tone="slate">+{tags.length - 3}</Badge>}
      </div>

      {/* Why it is recommended, only when it closes a skill gap */}
      {item.matchedGaps.length > 0 && (
        <p className="mt-3 flex items-start gap-2 text-sm leading-snug text-muted-foreground">
          <Sparkles className="mt-0.5 size-3.5 shrink-0 text-foreground" aria-hidden="true" />
          <span>{reason}</span>
        </p>
      )}

      {/* Actions */}
      <div className="mt-auto pt-4">
        <div className="flex flex-wrap items-center gap-2 border-t pt-4">
          <Button
            variant="secondary"
            size="icon"
            // Nothing to save once started: leave the room to the other buttons on phones
            className={canSave ? undefined : "max-sm:hidden"}
            title={bookmarkTitle}
            aria-label={bookmarkTitle}
            disabled={pending || !canSave}
            onClick={() => void actions.toggleSave(resource)}
          >
            {status ? <BookmarkCheck /> : <Bookmark />}
          </Button>

          {isSafeUrl(resource.resource_url) && (
            <UiButton
              type="button"
              variant={status === "In Progress" ? "default" : "outline"}
              className={status === "In Progress" ? "bg-blue-600 text-white hover:bg-blue-700" : undefined}
              disabled={pending}
              onClick={handleOpenLearning}
            >
              <ExternalLink className="size-4" />
              {status === "Completed" ? "Open again" : status === "In Progress" ? "Continue" : "Open"}
            </UiButton>
          )}

          {status === "In Progress" && (
            <UiButton
              type="button"
              className="ml-auto bg-green-700 text-white hover:bg-green-800"
              disabled={pending}
              onClick={handleCompleteLearning}
            >
              <CircleCheck className="size-4" />
              Mark completed
            </UiButton>
          )}

          {status === "Completed" && progress?.completed_at && (
            <span className="ml-auto text-sm text-muted-foreground">{formatDate(progress.completed_at)}</span>
          )}
        </div>
      </div>

    </UiCard>
  )
}
