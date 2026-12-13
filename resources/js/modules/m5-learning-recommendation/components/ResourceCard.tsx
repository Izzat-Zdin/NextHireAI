import { Link } from "@/lib/router"

import {
  Bookmark,
  BookmarkCheck,
  CircleCheck,
  CircleCheckBig,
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

  const tags = resource.skill_tags.map(skillLabel)

  const bookmarkTitle = !progress
    ? "Save to plan"
    : status === "Not Started"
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
    <UiCard className="h-full min-w-0 gap-0 p-0">

      {/* Resource icon and priority */}
      <div className="flex items-start justify-between gap-3 px-5 pt-5">

        <div className="grid size-10 shrink-0 place-items-center rounded-md border bg-muted text-foreground">

          <TypeIcon
            className="size-5"
            strokeWidth={1.75}
            aria-hidden="true"
          />

        </div>

        <div className="flex flex-wrap justify-end gap-1.5">

          <Badge tone={PRIORITY_TONE[priority]}>
            {priority} priority
          </Badge>

          {status && (
            <Badge tone={STATUS_TONE[status]}>
              {STATUS_LABEL[status]}
            </Badge>
          )}

        </div>
      </div>

      {/* Resource information */}
      <div className="flex flex-1 flex-col gap-3 p-5">

        <div className="flex flex-col gap-1.5">

          {/* Resource type */}
          <Badge tone="blue">
            {typeLabel(resource.resource_type)}
          </Badge>

          {/* Resource title */}
          <h3 className="font-heading text-base leading-snug font-semibold [overflow-wrap:anywhere]">

            <Link
              to={`/learning/${resource.resource_id}`}
              className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {resource.title}
            </Link>

          </h3>

          {/* Skill name */}
          <p className="text-sm text-muted-foreground">

            <span className="font-medium text-foreground">
              Builds:
            </span>{" "}

            {resource.skill_name ||
              tags[0] ||
              "General career skills"}

          </p>
        </div>

        {/* Skill tags */}
        {tags.length > 0 && (

          <div className="flex flex-wrap gap-1.5">

            {tags.slice(0, 3).map((tag) => (

              <Badge key={tag} tone="slate">
                {tag}
              </Badge>

            ))}

            {tags.length > 3 && (
              <Badge tone="slate">
                +{tags.length - 3}
              </Badge>
            )}

          </div>

        )}

        {/* Recommendation reason */}
        <p className="flex items-start gap-2 text-sm leading-snug text-muted-foreground">

          <Sparkles
            className="mt-0.5 size-3.5 shrink-0 text-foreground"
            aria-hidden="true"
          />

          <span>{reason}</span>

        </p>

        {/* Completed message */}
        {status === "Completed" && (

          <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400">

            <CircleCheckBig
              className="size-3.5 shrink-0"
              aria-hidden="true"
            />

            Completed{" "}

            {progress?.completed_at
              ? `on ${formatDate(progress.completed_at)}`
              : ""}

          </p>

        )}

        {/* ACTION BUTTONS */}
        <div className="mt-auto flex flex-wrap items-center gap-2 border-t pt-4">

          {/* BOOKMARK - LEFT */}
          <Button
            variant="secondary"
            size="icon"
            title={bookmarkTitle}
            disabled={
              pending ||
              (!!progress && status !== "Not Started")
            }
            onClick={() =>
              void actions.toggleSave(resource)
            }
          >

            {progress
              ? <BookmarkCheck />
              : <Bookmark />}

          </Button>

          {/* OPEN / CONTINUE LEARNING - LEFT */}
          {isSafeUrl(resource.resource_url) && (

            <UiButton
              type="button"
              variant="default"
              size="sm"
              disabled={pending}
              onClick={handleOpenLearning}
              className={`text-white ${
                status === "In Progress" ||
                status === "Completed"
                  ? "bg-blue-600 hover:bg-blue-700"
                  : "bg-black hover:bg-gray-800"
              }`}
            >

              <ExternalLink className="size-4" />

              {status === "Completed"
                ? "Open again"
                : status === "In Progress"
                  ? "Continue learning"
                  : "Open"}

            </UiButton>

          )}

          {/* MARK COMPLETED - RIGHT */}
          {status === "In Progress" && (

            <Button
              size="sm"
              disabled={pending}
              onClick={handleCompleteLearning}
              className="ml-auto bg-green-600 text-white hover:bg-green-700"
            >

              <CircleCheck className="size-4" />

              Mark completed

            </Button>

          )}

          {/* COMPLETED BADGE - RIGHT */}
          {status === "Completed" && (

            <div className="ml-auto">

              <Badge tone="green">

                <CircleCheckBig className="mr-1 size-3.5" />

                Completed

              </Badge>

            </div>

          )}

        </div>

      </div>

    </UiCard>
  )
}