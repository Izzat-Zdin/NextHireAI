// Resume persistence via the Laravel API: the original file goes to the private
// `resumes` disk (storage/app/private/resumes/<user_id>/<file>) and the analysis to public.resume.
//
// TODO (Shafinaz): bina semula fail ini. Ikut corak resources/js/modules/m3-mock-interview/services/interviewService.ts.
// Anda akan perlukan: import { api, qs } from "@/lib/api"
// Constants asal: const MAX_STORED_TEXT = 20_000; const FEEDBACK_SUGGESTIONS = 3
import { api, qs } from "@/lib/api";
import type { ResumeRow } from "@/lib/types"
import type { ResumeAnalysis } from "../types"


/** Plain-text feedback stored in resume.feedback: the summary followed by the top suggestions. */
const FEEDBACK_SUGGESTIONS = 3;
const MAX_STORED_TEXT = 20_000;

export function buildFeedback(
  analysis: Pick<ResumeAnalysis, "summary" | "suggestions">
): string {

  const suggestions = analysis.suggestions
    .slice(0, FEEDBACK_SUGGESTIONS)
   .map(
  (item) =>
    `• ${item.title}: ${item.detail}`
);

  return [
    analysis.summary?.trim() ?? "",
    ...suggestions,
  ]
    .filter(Boolean)
    .join("\n");
}

export function sanitizeFileName(name: string) {

  const dot = name.lastIndexOf(".");

  const base =
    dot > 0
      ? name.substring(0, dot)
      : name;

  const ext =
    dot > 0
      ? name
          .substring(dot)
          .toLowerCase()
          .replace(/[^a-z0-9.]/g, "")
      : "";

  const safeBase =
    base
      .normalize("NFKD")
      .replace(/[^a-zA-Z0-9._-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^[-.]+|[-.]+$/g, "")
      .slice(0, 80) || "resume";

  return `${safeBase}${ext}`;
}

export interface SaveResumeInput {
  userId: string
  file?: File | null
  text: string
  targetRole: string
  jobDescription?: string | null
  analysis: ResumeAnalysis
  /** ISO timestamp of when the analysis finished (defaults to the time of saving). */
  analyzedAt?: string
}

export interface SaveResumeResult {
  row: ResumeRow
  /** Set when the analysis was saved but the original file could not be stored. */
  warning: string | null
}

export async function uploadAndSave({
  file,
  text,
  targetRole,
  jobDescription,
  analysis,
  analyzedAt,
}: SaveResumeInput): Promise<SaveResumeResult> {

  const form = new FormData();

  if (file) {
    form.append(
      "file",
      file,
      sanitizeFileName(file.name)
    );
  }

  form.append(
    "file_name",
    file?.name ?? "Pasted resume.txt"
  );

  form.append(
    "file_size",
    String(
      file?.size ??
      new Blob([text]).size
    )
  );

  form.append(
    "target_role",
    targetRole
  );

  form.append(
    "job_description",
    jobDescription?.trim() ?? ""
  );

  form.append(
    "extracted_text",
    text.slice(0, MAX_STORED_TEXT)
  );

  form.append(
    "analysis",
    JSON.stringify(analysis)
  );

  form.append(
    "feedback",
    buildFeedback(analysis)
  );

  form.append(
    "analyzed_at",
    analyzedAt ??
      new Date().toISOString()
  );

  return api.postForm<SaveResumeResult>(
    "/api/resumes",
    form
  );
}

export async function getResume(
  id: string
): Promise<ResumeRow | null> {

  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (!uuidRegex.test(id)) {
    return null;
  }

 return api.getOrNull<ResumeRow>(
  `/api/resumes/${id}`
);
}

export function listResumes(
  _userId: string,
  limit = 50
): Promise<ResumeRow[]> {

 return api.get<ResumeRow[]>(
  `/api/resumes${qs({ limit })}`
);
}

export async function deleteResume(
  row: Pick<ResumeRow, "analysis_id" | "file_path">
): Promise<void> {

  await api.delete(
    `/api/resumes/${row.analysis_id}`
  );
}

/** Signed, short-lived download link for the stored file (the backend streams it to the owner only). */
export async function getDownloadUrl(
  path: string
): Promise<string> {

  const { url } =
    await api.get<{ url: string }>(
      `/api/resumes/download-url${qs({
        path,
      })}`
    );

  return url;
}

export const resumeService = { uploadAndSave, getResume, listResumes, deleteResume, getDownloadUrl }
