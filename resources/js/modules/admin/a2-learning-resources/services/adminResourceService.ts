import { api } from "@/lib/api"
import type { LearningResource } from "@/lib/types"

export type ResourceInput = Pick<
  LearningResource,
  "title" | "resource_type" | "skill_name" | "resource_url" | "skill_tags"
>

export async function listAllResources(): Promise<LearningResource[]> {
  return api.get<LearningResource[]>("/api/learning/resources")
}

export async function createResource(
  input: ResourceInput
): Promise<LearningResource> {
  return api.post<LearningResource>("/api/admin/resources", input)
}

export async function updateResource(
  resourceId: string,
  input: Partial<ResourceInput>
): Promise<LearningResource> {
  return api.put<LearningResource>(
    `/api/admin/resources/${resourceId}`,
    input
  )
}

export async function deleteResource(
  resourceId: string
): Promise<void> {
  await api.delete(`/api/admin/resources/${resourceId}`)
}

export const adminResourceService = {
  list: listAllResources,
  create: createResource,
  update: updateResource,
  remove: deleteResource,
}
