import { useCallback, useEffect, useMemo, useState } from "react"
import { Link, useSearchParams } from "@/lib/router"
import { ArrowDown, ArrowUp, ChevronsUpDown, ExternalLink, Library, Pencil, Plus, RotateCcw, Search, Trash2 } from "lucide-react"
import { Alert, Badge, Button, Card, EmptyState, Modal, PageIntro, Spinner, useFlash } from "@/components/ui"
import { RowsSkeleton } from "@/components/PageSkeleton"
import { Button as UiButton } from "@/components/shadcn/button"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/shadcn/input-group"
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/shadcn/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/shadcn/table"
import { errorMessage, formatDate } from "@/lib/format"
import { skillLabel } from "@/lib/skills"
import { cn } from "@/lib/utils"
import type { LearningResource } from "@/lib/types"
import { isSafeUrl, RESOURCE_TYPE_OPTIONS, typeLabel } from "@/modules/m5-learning-recommendation/resourceMeta"
import { ResourceForm } from "../components/ResourceForm"
import { adminResourceService, type ResourceInput } from "../services/adminResourceService"

const byTitle = (a: LearningResource, b: LearningResource) => a.title.localeCompare(b.title)

/**
 * When a resource was added, in milliseconds. The table has no date, but ids made by the app (UUID version 7) start
 * with the time. The first catalogue has other ids: null.
 */
function addedAt(item: LearningResource): number | null {
  const id = item.resource_id.replace(/-/g, "")
  return id[12] === "7" ? parseInt(id.slice(0, 12), 16) : null
}
const WEEK = 7 * 24 * 60 * 60 * 1000

type SortKey = "title" | "type" | "skill" | "added"
interface Sort {
  key: SortKey
  down: boolean
}
const NEWEST: Sort = { key: "added", down: true }
const SORT_LABELS: Record<string, string> = {
  "added-down": "Newest first",
  "added-up": "Oldest first",
  "title-up": "Title A to Z",
  "title-down": "Title Z to A",
  "type-up": "Type A to Z",
  "type-down": "Type Z to A",
  "skill-up": "Skill A to Z",
  "skill-down": "Skill Z to A",
}
const SORT_MENU = ["added-down", "added-up", "title-up", "title-down"]

function compare(a: LearningResource, b: LearningResource, { key, down }: Sort) {
  const order =
    key === "added"
      ? (addedAt(a) ?? 0) - (addedAt(b) ?? 0)
      : key === "type"
        ? typeLabel(a.resource_type).localeCompare(typeLabel(b.resource_type))
        : key === "skill"
          ? a.skill_name.localeCompare(b.skill_name)
          : byTitle(a, b)
  return (down ? -order : order) || byTitle(a, b)
}

/** A dropdown in the toolbar: the current choice on the button, a tick beside it in the list. */
function MenuSelect({
  label,
  value,
  shown,
  options,
  onChange,
}: {
  label: string
  value: string
  shown: string
  options: { value: string; label: string; count?: number }[]
  onChange: (value: string) => void
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={`${label}: ${shown}`} className="h-10! w-full cursor-pointer gap-2 bg-card pointer-coarse:h-11! @3xl/page:w-auto">
        <span className="flex min-w-0 items-center gap-1.5">
          {label === "Sort" && <span className="hidden text-muted-foreground @md/page:inline">Sort:</span>}
          <span className="truncate font-medium">{shown}</span>
        </span>
      </SelectTrigger>
      <SelectContent position="popper" align="end" sideOffset={6} className="min-w-52 rounded-xl p-1">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value} className="min-h-9 cursor-pointer rounded-lg pl-3 data-[state=checked]:font-medium">
            {option.label}
            {option.count !== undefined && <span className="text-xs font-normal text-muted-foreground tabular-nums">{option.count}</span>}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export default function AdminResourcesPage() {
  // The dashboard links here with ?new=1 to open the "add" form straight away.
  const [params] = useSearchParams()
  const [resources, setResources] = useState<LearningResource[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [flash, setFlash] = useFlash(3500)

  const [search, setSearch] = useState("")
  const [type, setType] = useState("all")
  const [sort, setSort] = useState<Sort>(NEWEST)

  /** null = closed, "new" = create, resource = edit */
  const [editing, setEditing] = useState<LearningResource | "new" | null>(params.get("new") ? "new" : null)
  const [confirmDelete, setConfirmDelete] = useState<LearningResource | null>(null)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setResources(await adminResourceService.list())
    } catch (err) {
      setError(errorMessage(err, "Could not load learning resources."))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const skillNames = useMemo(
    () => Array.from(new Set(resources.map((item) => item.skill_name.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [resources],
  )
  const typeCount = new Set(resources.map((item) => item.resource_type)).size
  const withoutUrl = resources.filter((item) => !isSafeUrl(item.resource_url)).length

  const query = search.trim().toLowerCase()
  const filtered = useMemo(
    () =>
      resources
        .filter((item) => {
          if (type !== "all" && item.resource_type !== type) return false
          if (query) {
            const haystack = [item.title, item.skill_name, typeLabel(item.resource_type), ...item.skill_tags.map(skillLabel)].join(" ").toLowerCase()
            if (!haystack.includes(query)) return false
          }
          return true
        })
        .sort((a, b) => compare(a, b, sort)),
    [resources, type, query, sort],
  )
  const filtersActive = query !== "" || type !== "all"

  const resetFilters = () => {
    setSearch("")
    setType("all")
  }

  const upsertLocal = (row: LearningResource) =>
    setResources((list) =>
      (list.some((item) => item.resource_id === row.resource_id)
        ? list.map((item) => (item.resource_id === row.resource_id ? row : item))
        : [...list, row]
      ).sort(byTitle),
    )

  const handleSubmit = async (input: ResourceInput) => {
    if (editing && editing !== "new") {
      const row = await adminResourceService.update(editing.resource_id, input)
      upsertLocal(row)
      setFlash(`Updated "${row.title}".`)
    } else {
      const row = await adminResourceService.create(input)
      upsertLocal(row)
      // Back to the full list, newest first, so the new resource is at the top.
      resetFilters()
      setSort(NEWEST)
      setFlash(`Added "${row.title}".`)
    }
    setError(null)
    setEditing(null)
  }

  const removeResource = async () => {
    if (!confirmDelete) return
    setDeleting(true)
    setError(null)
    try {
      await adminResourceService.remove(confirmDelete.resource_id)
      setResources((list) => list.filter((item) => item.resource_id !== confirmDelete.resource_id))
      setFlash(`Deleted "${confirmDelete.title}".`)
      setConfirmDelete(null)
    } catch (err) {
      setError(errorMessage(err, "Could not delete the resource."))
      setConfirmDelete(null)
    } finally {
      setDeleting(false)
    }
  }

  const isNew = (item: LearningResource) => Date.now() - (addedAt(item) ?? 0) < WEEK
  const addedText = (item: LearningResource) => {
    const time = addedAt(item)
    return time === null ? "Original" : formatDate(new Date(time).toISOString())
  }

  const rowActions = (item: LearningResource) => (
    <div className="flex items-center justify-end gap-1">
      {isSafeUrl(item.resource_url) ? (
        <UiButton asChild variant="ghost" size="icon" className="pointer-coarse:size-11">
          <a href={item.resource_url} target="_blank" rel="noopener noreferrer" title={`Open ${item.title}`} aria-label={`Open ${item.title} in a new tab`}>
            <ExternalLink aria-hidden="true" />
          </a>
        </UiButton>
      ) : (
        <Badge tone="amber">No link</Badge>
      )}
      <Button variant="ghost" size="icon" title={`Edit ${item.title}`} onClick={() => setEditing(item)}>
        <Pencil />
      </Button>
      <Button variant="ghost" size="icon" title={`Delete ${item.title}`} onClick={() => setConfirmDelete(item)}>
        <Trash2 className="text-destructive" />
      </Button>
    </div>
  )

  const tagChips = (item: LearningResource) =>
    item.skill_tags.length ? (
      <span className="flex flex-wrap items-center gap-1">
        {item.skill_tags.slice(0, 2).map((tag) => (
          <Badge key={tag} tone="slate">
            {skillLabel(tag)}
          </Badge>
        ))}
        {item.skill_tags.length > 2 && (
          <span className="text-xs text-muted-foreground" title={item.skill_tags.slice(2).map(skillLabel).join(", ")}>
            +{item.skill_tags.length - 2}
          </span>
        )}
      </span>
    ) : (
      <span className="text-muted-foreground">—</span>
    )

  const newBadge = <span className="ml-2 inline-block rounded-full bg-sidebar-primary px-2 py-px align-middle text-[11px] font-semibold text-sidebar-primary-foreground">New</span>

  /** A column title that sorts the table; a second click turns the order around. */
  const sortHead = (key: SortKey, label: string, className?: string) => {
    const active = sort.key === key
    const Icon = !active ? ChevronsUpDown : sort.down ? ArrowDown : ArrowUp
    return (
      <TableHead scope="col" className={className} aria-sort={active ? (sort.down ? "descending" : "ascending") : "none"}>
        <button
          type="button"
          className={cn(
            "inline-flex items-center gap-1 rounded-md outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
            active ? "font-semibold text-foreground" : "text-muted-foreground",
          )}
          onClick={() => setSort({ key, down: active ? !sort.down : key === "added" })}
        >
          {label} <Icon className="size-3.5" aria-hidden="true" />
        </button>
      </TableHead>
    )
  }

  const typeOptions = [
    { value: "all", label: "All types", count: resources.length },
    ...RESOURCE_TYPE_OPTIONS.map((option) => ({ ...option, count: resources.filter((item) => item.resource_type === option.value).length })),
  ]
  const sortValue = `${sort.key}-${sort.down ? "down" : "up"}`

  return (
    <div className="@container/page">
      <PageIntro
        title="Learning resource management"
        description="Curate the courses, certifications and practice material that power learner recommendations. Tag each resource with skills so it reaches learners with matching gaps."
      />

      {error && (
        <Alert tone="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      {flash && (
        <Alert tone="success" onClose={() => setFlash(null)}>
          {flash}
        </Alert>
      )}

      <dl className="mb-4 flex flex-wrap gap-x-7 gap-y-2 text-sm">
        {(
          [
            [resources.length, resources.length === 1 ? "resource" : "resources"],
            [skillNames.length, "skills covered"],
            [typeCount, `of ${RESOURCE_TYPE_OPTIONS.length} types`],
            [withoutUrl, "without a link"],
          ] as const
        ).map(([value, label]) => (
          <div key={label} className="flex flex-row-reverse items-baseline gap-1.5">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-heading text-xl font-semibold tabular-nums">{loading ? "–" : value}</dd>
          </div>
        ))}
      </dl>

      <Card className="overflow-hidden p-0 sm:p-0">
        <div className="grid grid-cols-2 gap-2.5 border-b p-4 sm:px-5 @3xl/page:flex @3xl/page:items-center">
          <InputGroup className="col-span-2 h-10 min-w-0 flex-1 pointer-coarse:h-11">
            <InputGroupAddon>
              <Search aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              className="h-full"
              type="search"
              aria-label="Search title or skill"
              value={search}
              placeholder="Search title or skill"
              onChange={(event) => setSearch(event.target.value)}
            />
          </InputGroup>
          <MenuSelect label="Type" value={type} shown={type === "all" ? "All types" : typeLabel(type)} options={typeOptions} onChange={setType} />
          <MenuSelect
            label="Sort"
            value={sortValue}
            shown={SORT_LABELS[sortValue]}
            options={SORT_MENU.map((value) => ({ value, label: SORT_LABELS[value] }))}
            onChange={(value) => {
              const [key, direction] = value.split("-")
              setSort({ key: key as SortKey, down: direction === "down" })
            }}
          />
          <Button className="col-span-2 h-10" onClick={() => setEditing("new")}>
            <Plus /> Add resource
          </Button>
        </div>

        {loading ? (
          <div className="px-4 sm:px-5" role="status">
            <span className="sr-only">Loading resources…</span>
            <RowsSkeleton count={7} />
          </div>
        ) : !resources.length ? (
          <EmptyState
            icon={Library}
            title="No learning resources yet"
            text="Add your first resource so learners start receiving recommendations."
            action={
              <Button onClick={() => setEditing("new")}>
                <Plus /> Add resource
              </Button>
            }
          />
        ) : !filtered.length ? (
          <EmptyState
            icon={Search}
            title="No resources match your filters"
            text="Try a different search term or clear the filters."
            action={
              <Button variant="secondary" onClick={resetFilters}>
                <RotateCcw /> Reset filters
              </Button>
            }
          />
        ) : (
          <>
            <p className={cn("flex flex-wrap items-center gap-x-1 px-4 pt-3 text-sm text-muted-foreground sm:px-5", !filtersActive && "sr-only")}>
              Showing {filtered.length} of {resources.length} resource{resources.length === 1 ? "" : "s"}
              {filtersActive && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    className="font-medium text-foreground underline underline-offset-4 pointer-coarse:-my-3 pointer-coarse:py-3"
                    onClick={resetFilters}
                  >
                    Clear filters
                  </button>
                </>
              )}
            </p>

            {/* Phones: stacked rows. */}
            <ul className={cn("divide-y @4xl/page:hidden", filtersActive && "mt-2 border-t")}>
              {filtered.map((item) => {
                return (
                  <li key={item.resource_id} className="flex items-start gap-2 py-3 pr-2 pl-4">
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <Link
                        to={`/learning/${item.resource_id}`}
                        className="text-sm leading-snug font-medium underline-offset-4 [overflow-wrap:anywhere] hover:underline pointer-coarse:-my-3 pointer-coarse:py-3"
                        title="Preview as learner"
                      >
                        {item.title}
                        {isNew(item) && newBadge}
                      </Link>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                        <Badge tone="blue">{typeLabel(item.resource_type)}</Badge>
                        <span>{item.skill_name || "—"}</span>
                      </div>
                      {tagChips(item)}
                      <p className="text-xs text-muted-foreground">{addedAt(item) === null ? "Original catalogue" : `Added ${addedText(item)}`}</p>
                    </div>
                    {rowActions(item)}
                  </li>
                )
              })}
            </ul>

            {/* Tablet and desktop: table. */}
            <Table className="hidden @4xl/page:table">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  {sortHead("title", "Title", "pl-5")}
                  {sortHead("type", "Type")}
                  {sortHead("skill", "Skill")}
                  <TableHead scope="col" className="text-muted-foreground">Tags</TableHead>
                  {sortHead("added", "Added")}
                  <TableHead scope="col" className="pr-5 text-right text-muted-foreground">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((item) => {
                    return (
                    <TableRow key={item.resource_id}>
                      <TableCell className="min-w-48 py-3 pl-5 whitespace-normal">
                        <Link
                          to={`/learning/${item.resource_id}`}
                          className="font-medium underline-offset-4 hover:underline"
                          title="Preview as learner"
                        >
                          {item.title}
                        </Link>
                        {isNew(item) && newBadge}
                      </TableCell>
                      <TableCell>
                        <Badge tone="blue">{typeLabel(item.resource_type)}</Badge>
                      </TableCell>
                      <TableCell className="whitespace-normal">{item.skill_name || "—"}</TableCell>
                      <TableCell className="min-w-40 whitespace-normal">{tagChips(item)}</TableCell>
                      <TableCell className={cn("tabular-nums", addedAt(item) === null && "text-muted-foreground")} title={addedAt(item) === null ? "Part of the first catalogue. No date was saved." : undefined}>
                        {addedText(item)}
                      </TableCell>
                      <TableCell className="pr-4">{rowActions(item)}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </>
        )}
      </Card>

      {editing && (
        <ResourceForm
          resource={editing === "new" ? null : editing}
          skillNames={skillNames}
          onClose={() => setEditing(null)}
          onSubmit={handleSubmit}
        />
      )}

      {confirmDelete && (
        <Modal
          title="Delete resource?"
          onClose={() => {
            if (!deleting) setConfirmDelete(null)
          }}
          footer={
            <>
              <Button variant="secondary" disabled={deleting} onClick={() => setConfirmDelete(null)}>
                Cancel
              </Button>
              <Button variant="danger" disabled={deleting} onClick={() => void removeResource()}>
                {deleting ? (
                  <Spinner label="Deleting…" />
                ) : (
                  <>
                    <Trash2 /> Delete permanently
                  </>
                )}
              </Button>
            </>
          }
        >
          <p className="text-sm leading-relaxed text-muted-foreground">
            <span className="font-semibold text-foreground">{confirmDelete.title}</span> will be permanently deleted. Learners who
            saved or completed it will lose that progress entry. This cannot be undone.
          </p>
        </Modal>
      )}
    </div>
  )
}
