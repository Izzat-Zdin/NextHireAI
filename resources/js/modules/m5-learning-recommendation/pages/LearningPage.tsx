import { useCallback, useEffect, useMemo, useState } from "react"
import { Link, useSearchParams } from "@/lib/router"

import {
  BookMarked,
  Bookmark,
  CircleCheckBig,
  FileText,
  Info,
  Library,
  RotateCcw,
  Search,
  Target,
  X,
} from "lucide-react"

import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
} from "@/components/ui"
import { PageSkeleton } from "@/components/PageSkeleton"

import {
  Alert as UiAlert,
  AlertDescription as UiAlertDescription,
} from "@/components/shadcn/alert"

import { Button as UiButton } from "@/components/shadcn/button"
import { Card as UiCard } from "@/components/shadcn/card"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/shadcn/input-group"

import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/shadcn/tabs"

import { errorMessage } from "@/lib/format"

import {
  deriveSkillGaps,
  fetchLearningProgress,
  fetchResources,
  fetchResumes,
  fetchSessions,
  openSkillGaps,
  rankResources,
  type RankedResource,
} from "@/lib/insights"

import { skillLabel } from "@/lib/skills"

import { currentTarget, syncReadinessCheck } from "@/modules/m4-interview-readiness/services/readinessCheck"

import type {
  InterviewSessionSummary,
  LearningResource,
  LearningStatus,
  ResourceType,
  ResumeRow,
} from "@/lib/types"

import { useAuth } from "@/modules/m1-user-management/context/AuthContext"

import { ResourceCard } from "../components/ResourceCard"
import { useLearningProgress } from "../hooks/useLearningProgress"

import {
  PRIORITY_TONE,
  RESOURCE_TYPES,
  typeLabel,
} from "../resourceMeta"

// Four separate learning tabs
type Tab = "recommended" | "saved" | "plan" | "browse"

type TypeFilter = "All" | ResourceType

const RECOMMENDED_LIMIT = 12

const STATUS_ORDER: Record<LearningStatus, number> = {
  "In Progress": 0,
  "Not Started": 1,
  Completed: 2,
}

export default function LearningPage() {
  const { user } = useAuth()

  const userId = user?.id

  const {
    progress,
    setProgress,
    byResource,
    pending,
    error,
    setError,
    flash,
    setFlash,
    actions,
  } = useLearningProgress(userId)

  // Database data
  const [resources, setResources] = useState<LearningResource[]>([])

  const [latestResume, setLatestResume] =
    useState<ResumeRow | null>(null)

  const [sessions, setSessions] =
    useState<InterviewSessionSummary[]>([])

  const [loading, setLoading] = useState(true)

  const [loadError, setLoadError] =
    useState<string | null>(null)

  // Tabs and filters
  // /learning?skill=star-method (the interview report links here) opens the catalogue filtered by that skill.
  const [searchParams] = useSearchParams()
  const skillParam = searchParams.get("skill")

  const [tab, setTab] = useState<Tab>(skillParam ? "browse" : "recommended")

  const [search, setSearch] = useState("")

  const [typeFilter, setTypeFilter] =
    useState<TypeFilter>("All")

  const [skillFilter, setSkillFilter] =
    useState<string | null>(skillParam)

  // Load learning data
  const load = useCallback(async () => {
    if (!userId) return

    setLoading(true)
    setLoadError(null)

    try {
      const [
        resourceRows,
        progressRows,
        resumes,
        sessionRows,
      ] = await Promise.all([
        fetchResources(),
        fetchLearningProgress(userId),
        fetchResumes(userId, 1),
        fetchSessions(userId, 500),
        syncReadinessCheck(userId),
      ])

      setResources(resourceRows)
      setProgress(progressRows)
      setLatestResume(resumes[0] ?? null)
      setSessions(sessionRows)

    } catch (err) {
      setLoadError(
        errorMessage(
          err,
          "Could not load learning resources."
        )
      )
    } finally {
      setLoading(false)
    }
  }, [userId, setProgress])

  useEffect(() => {
    void load()
  }, [load])

  // Target role
  const targetRole = useMemo(
    () =>
      currentTarget(userId ?? "", {
        resumes: latestResume ? [latestResume] : [],
        sessions,
      }).role,
    [userId, latestResume, sessions]
  )

  // Skill gaps: the shared rule, so Home, Readiness and Progress count the same ones
  const gaps = useMemo(
    () =>
      deriveSkillGaps({
        targetRole,
        latestResume,
        sessions,
        learning: progress,
        resources,
      }),
    [targetRole, latestResume, sessions, progress, resources]
  )

  const openGaps = useMemo(
    () => openSkillGaps(gaps),
    [gaps]
  )

  // Ranked learning resources
  const ranked = useMemo(
    () =>
      rankResources(
        resources,
        openGaps,
        targetRole,
        progress
      ),
    [resources, openGaps, targetRole, progress]
  )

  const rankedById = useMemo(
    () =>
      new Map(
        ranked.map((item) => [
          item.resource.resource_id,
          item,
        ])
      ),
    [ranked]
  )

  // --------------------------------
  // Learning status categories
  // --------------------------------

  // Saved Resources:
  // Only resources that have not started
  const savedRows = progress.filter(
    (row) => row.status === "Not Started"
  )

  // My Learning Plan:
  // In Progress + Completed
  const planRows = progress.filter(
    (row) =>
      row.status === "In Progress" ||
      row.status === "Completed"
  )

  const inProgressCount = progress.filter(
    (row) => row.status === "In Progress"
  ).length

  const savedCount = savedRows.length

  const completedCount = progress.filter(
    (row) => row.status === "Completed"
  ).length

  // --------------------------------
  // Search and filtering
  // --------------------------------

  const query = search.trim().toLowerCase()

  const filtersActive =
    query !== "" ||
    typeFilter !== "All" ||
    skillFilter !== null

  const matches = useCallback(
    (resource: LearningResource) => {
      if (
        typeFilter !== "All" &&
        resource.resource_type !== typeFilter
      ) {
        return false
      }

      if (
        skillFilter &&
        !resource.skill_tags.includes(skillFilter)
      ) {
        return false
      }

      if (query) {
        const haystack = [
          resource.title,
          resource.skill_name,
          typeLabel(resource.resource_type),
          ...resource.skill_tags.map(skillLabel),
        ]
          .join(" ")
          .toLowerCase()

        if (!haystack.includes(query)) {
          return false
        }
      }

      return true
    },
    [typeFilter, skillFilter, query]
  )

  // --------------------------------
  // Recommended Resources
  // --------------------------------

  const recommended = useMemo(
    () =>
      ranked
        .filter(
          (item) =>
            byResource.get(
              item.resource.resource_id
            )?.status !== "Completed"
        )
        .filter((item) => matches(item.resource))
        .slice(0, RECOMMENDED_LIMIT),
    [ranked, byResource, matches]
  )

  // --------------------------------
  // Saved Resources
  // --------------------------------

  const savedItems = useMemo(
    () =>
      progress
        .filter(
          (row) => row.status === "Not Started"
        )
        .map((row) =>
          rankedById.get(row.resource_id)
        )
        .filter(
          (item): item is RankedResource =>
            !!item
        ),
    [progress, rankedById]
  )

  const filteredSaved = savedItems.filter(
    (item) => matches(item.resource)
  )

  // --------------------------------
  // My Learning Plan
  // --------------------------------

  const planItems = useMemo(
    () =>
      progress
        .filter(
          (row) =>
            row.status === "In Progress" ||
            row.status === "Completed"
        )
        .slice()
        .sort(
          (a, b) =>
            STATUS_ORDER[a.status] -
              STATUS_ORDER[b.status] ||
            b.progress_percent -
              a.progress_percent ||
            new Date(
              b.completed_at ?? 0
            ).getTime() -
              new Date(
                a.completed_at ?? 0
              ).getTime()
        )
        .map((row) =>
          rankedById.get(row.resource_id)
        )
        .filter(
          (item): item is RankedResource =>
            !!item
        ),
    [progress, rankedById]
  )

  const filteredPlan = planItems.filter(
    (item) => matches(item.resource)
  )

  // --------------------------------
  // Browse All
  // --------------------------------

  const browse = useMemo(
    () =>
      ranked
        .filter((item) =>
          matches(item.resource)
        )
        .sort((a, b) =>
          a.resource.title.localeCompare(
            b.resource.title
          )
        ),
    [ranked, matches]
  )

  // Select resources based on tab
  const visible =
    tab === "recommended"
      ? recommended
      : tab === "saved"
        ? filteredSaved
        : tab === "plan"
          ? filteredPlan
          : browse

  // Reset search filters
  const resetFilters = () => {
    setSearch("")
    setTypeFilter("All")
    setSkillFilter(null)
  }

  if (
    !userId ||
    (loading && !resources.length && !loadError)
  ) {
    return (
      <PageSkeleton kind="cards" label="Loading your learning recommendations…" />
    )
  }

  // Skill gap source
  const gapSource = latestResume
    ? `Estimated for ${
        targetRole ?? "your target role"
      } from your latest resume${
        sessions.length
          ? " and interviews"
          : ""
      }`
    : sessions.length
      ? "Estimated from your interview practice"
      : "General career skills"

  // --------------------------------
  // Summary Cards
  // --------------------------------

  const summary = [
    {
      icon: Target,

      title: `${
        openGaps.length
      } skill gap${
        openGaps.length === 1 ? "" : "s"
      } to close`,

      text: openGaps.length
        ? openGaps
            .slice(0, 3)
            .map((gap) => gap.label)
            .join(", ") +
          (openGaps.length > 3
            ? ` +${
                openGaps.length - 3
              } more`
            : "")
        : gaps.length
          ? "All studied. Add them to your resume"
          : "Your resume shows every skill, keep it up",
    },

    {
      icon: BookMarked,

      title: `${
        planRows.length
      } resource${
        planRows.length === 1
          ? ""
          : "s"
      } in your plan`,

      text: `${
        inProgressCount
      } in progress · ${
        completedCount
      } completed`,
    },

    {
      icon: Bookmark,

      title: `${
        savedCount
      } saved resource${
        savedCount === 1
          ? ""
          : "s"
      }`,

      text: savedCount
        ? "Saved for later learning"
        : "Save resources to access them later",
    },

    {
      icon: CircleCheckBig,

      title: `${
        completedCount
      } completed`,

      text: completedCount
        ? "Completed resources count towards your readiness"
        : "Finish a resource to see it here",
    },
  ]

  return (
    <div className="@container/page">

      {/* Page header: the module number is in the top bar, so it is not repeated here */}
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 max-w-3xl space-y-1.5">
          <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">Learning recommendations</h1>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            Explore recommended learning resources, save courses for later, and manage your learning plan.
          </p>
        </div>
        <UiButton asChild variant="outline" className="shrink-0 pointer-coarse:min-h-11">
          <Link to="/resume">
            <FileText />
            {latestResume ? "Analyse another resume" : "Analyse a resume"}
          </Link>
        </UiButton>
      </div>

      {/* Resume information */}
      {!latestResume && (
        <UiAlert
          role="note"
          className="mb-4"
        >
          <Info aria-hidden="true" />

          <UiAlertDescription className="block text-foreground">

            {targetRole
              ? `Recommendations are based on your ${targetRole} interview practice.`
              : "Recommendations are general for now."}{" "}

            <Link
              to="/resume"
              className="font-medium underline underline-offset-4"
            >
              Analyse a resume
            </Link>{" "}

            to personalise them to your skills and target role.

          </UiAlertDescription>
        </UiAlert>
      )}

      {/* Error messages */}
      {loadError && (
        <Alert
          tone="error"
          onClose={() =>
            setLoadError(null)
          }
        >
          {loadError}{" "}

          <button
            type="button"
            className="font-medium underline underline-offset-4"
            onClick={() =>
              void load()
            }
          >
            Try again
          </button>
        </Alert>
      )}

      {error && (
        <Alert
          tone="error"
          onClose={() =>
            setError(null)
          }
        >
          {error}
        </Alert>
      )}

      {flash && (
        <Alert
          tone="success"
          onClose={() =>
            setFlash(null)
          }
        >
          {flash}
        </Alert>
      )}

      {/* Summary cards */}
      <div className="mb-4 grid gap-3 @3xl/page:grid-cols-4">

        {summary.map(
          ({
            icon: Icon,
            title,
            text,
          }) => (

            <UiCard
              key={title}
              className="min-w-0 flex-row items-start gap-3 p-4"
            >

              <div className="grid size-9 shrink-0 place-items-center rounded-md border bg-muted text-foreground">

                <Icon
                  className="size-4"
                  aria-hidden="true"
                />

              </div>

              <div className="min-w-0">

                <p className="font-heading text-sm font-semibold">
                  {title}
                </p>

                <p className="mt-0.5 text-sm text-muted-foreground">
                  {text}
                </p>

              </div>

            </UiCard>

          )
        )}

      </div>

      {/* Skill gaps */}
      <Card
        title="Your skill gaps"
        action={
          <p className="text-xs leading-snug text-muted-foreground sm:text-right">
            {gapSource}
          </p>
        }
      >

        {gaps.length ? (
          <>
            <div className="flex flex-wrap gap-2">

              {gaps.map((gap) => (

                <UiButton
                  key={gap.tag}
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-pressed={
                    skillFilter === gap.tag
                  }
                  title={`Show resources that build ${gap.label}`}
                  className="pr-1.5 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground pointer-coarse:min-h-11 dark:aria-pressed:bg-primary dark:aria-pressed:text-primary-foreground"
                  onClick={() =>
                    setSkillFilter(
                      (current) =>
                        current === gap.tag
                          ? null
                          : gap.tag
                    )
                  }
                >

                  {gap.label}

                  <Badge
                    tone={
                      gap.studied
                        ? "green"
                        : PRIORITY_TONE[
                            gap.priority
                          ]
                    }
                  >
                    {gap.studied
                      ? "Studied"
                      : gap.priority}
                  </Badge>

                </UiButton>

              ))}

            </div>

            <p className="mt-3 text-sm text-muted-foreground">
              Tap a skill to filter resources that build it.
            </p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            No gaps detected for your target role.
            Browse the catalogue to keep growing.
          </p>
        )}

      </Card>

      {/* Learning tabs */}
      <Tabs
        value={tab}
        onValueChange={(value) =>
          setTab(value as Tab)
        }
        className="mt-6 gap-4"
      >

        <div className="overflow-x-auto [scrollbar-width:none] max-sm:-mx-4 max-sm:px-4 [&::-webkit-scrollbar]:hidden">

          <TabsList
            aria-label="Learning views"
            className="w-max pointer-coarse:h-11!"
          >

            {(
              [
                [
                  "recommended",
                  "Recommended",
                ],
                [
                  "saved",
                  `Saved (${savedItems.length})`,
                ],
                [
                  "plan",
                  `My plan (${planItems.length})`,
                ],
                [
                  "browse",
                  `Browse all (${resources.length})`,
                ],
              ] as const
            ).map(([key, label]) => (

              <TabsTrigger
                key={key}
                value={key}
                className="px-3"
              >
                {label}
              </TabsTrigger>

            ))}

          </TabsList>

        </div>

        <TabsContent
          value={tab}
          className="min-w-0"
        >

          {/* Search and type filters */}
          <div className="mb-4 flex flex-col gap-3 @5xl/page:flex-row @5xl/page:items-center">

            <InputGroup className="h-10 @5xl/page:max-w-xs pointer-coarse:h-11">

              <InputGroupAddon>
                <Search aria-hidden="true" />
              </InputGroupAddon>

              <InputGroupInput
                className="h-full"
                type="search"
                value={search}
                aria-label="Search resources"
                placeholder="Search title or skill"
                onChange={(event) =>
                  setSearch(
                    event.target.value
                  )
                }
              />

            </InputGroup>

            <div className="min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">

              <div
                className="flex w-max gap-1.5"
                role="group"
                aria-label="Resource type"
              >

                {(
                  [
                    "All",
                    ...RESOURCE_TYPES,
                  ] as TypeFilter[]
                ).map((type) => (

                  <UiButton
                    key={type}
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-pressed={
                      typeFilter === type
                    }
                    className="rounded-full aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground pointer-coarse:min-h-11 dark:aria-pressed:bg-primary dark:aria-pressed:text-primary-foreground"
                    onClick={() =>
                      setTypeFilter(type)
                    }
                  >

                    {type === "All"
                      ? "All"
                      : typeLabel(type)}

                  </UiButton>

                ))}

              </div>

            </div>

          </div>

          {/* Resource count */}
          {(filtersActive ||
            visible.length > 0) && (

            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-muted-foreground">

              <span>

                Showing {visible.length} resource{
                  visible.length === 1
                    ? ""
                    : "s"
                }

                {skillFilter && (
                  <>
                    {" "}that build{" "}

                    <span className="font-semibold text-foreground">
                      {skillLabel(
                        skillFilter
                      )}
                    </span>

                    <button
                      type="button"
                      className="ml-1 inline-grid size-6 place-items-center rounded-md align-middle text-muted-foreground hover:bg-accent hover:text-foreground"
                      aria-label="Clear skill filter"
                      onClick={() =>
                        setSkillFilter(null)
                      }
                    >
                      <X className="size-3.5" />
                    </button>
                  </>
                )}

                {tab === "recommended" &&
                  !filtersActive &&
                  " · ranked by how well they close your gaps"}

              </span>

              {filtersActive && (

                <Button
                  variant="ghost"
                  size="sm"
                  className="-mr-2"
                  onClick={resetFilters}
                >

                  <RotateCcw />
                  Reset filters

                </Button>

              )}

            </div>

          )}

          {/* Resource cards */}
          {visible.length ? (

            <div className="grid gap-4 @2xl/page:grid-cols-2 @7xl/page:grid-cols-3">

              {visible.map((item) => (

                <ResourceCard
                  key={
                    item.resource.resource_id
                  }
                  item={item}
                  progress={
                    byResource.get(
                      item.resource.resource_id
                    )
                  }
                  pending={
                    !!pending[
                      item.resource.resource_id
                    ]
                  }
                  actions={actions}
                />

              ))}

            </div>

          ) : (

            <Card>

              {!resources.length ? (

                <EmptyState
                  icon={Library}
                  title="No learning resources yet"
                  text="An administrator has not published any learning resources. Check back soon."
                />

              ) : filtersActive ? (

                <EmptyState
                  icon={Search}
                  title="No resources match your filters"
                  text="Try a different search term, type or skill."
                  action={
                    <Button
                      variant="secondary"
                      onClick={resetFilters}
                    >
                      <RotateCcw />
                      Reset filters
                    </Button>
                  }
                />

              ) : tab === "saved" ? (

                <EmptyState
                  icon={Bookmark}
                  title="No saved resources yet"
                  text="Save learning resources to access them later."
                  action={
                    <Button
                      onClick={() =>
                        setTab("browse")
                      }
                    >
                      Browse resources
                    </Button>
                  }
                />

              ) : tab === "plan" ? (

                <EmptyState
                  icon={Library}
                  title="Your learning plan is empty"
                  text="Open a learning resource to start your learning plan."
                  action={
                    <Button
                      onClick={() =>
                        setTab("recommended")
                      }
                    >
                      See recommendations
                    </Button>
                  }
                />

              ) : (

                <EmptyState
                  icon={CircleCheckBig}
                  title="You have completed every recommendation"
                  text="Great progress! Browse the full catalogue for more to learn."
                  action={
                    <Button
                      onClick={() =>
                        setTab("browse")
                      }
                    >
                      Browse all resources
                    </Button>
                  }
                />

              )}

            </Card>

          )}

        </TabsContent>

      </Tabs>

    </div>
  )
}