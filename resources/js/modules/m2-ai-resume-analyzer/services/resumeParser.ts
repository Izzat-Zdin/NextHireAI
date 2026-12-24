import { GlobalWorkerOptions, getDocument } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import mammoth from "mammoth";

import type { TextItem } from "pdfjs-dist/types/src/display/api";

import type { ParsedResume } from "../types";
import { pdfItemsToText } from "./pdfText";

GlobalWorkerOptions.workerSrc = workerUrl;

export const MAX_FILE_SIZE = 5 * 1024 * 1024;

export const MIN_TEXT_LENGTH = 100;

export const ACCEPTED_EXTENSIONS = [
  ".pdf",
  ".docx",
  ".txt",
];

export const ACCEPT_ATTRIBUTE =
  ".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain";

const UNREADABLE_MESSAGE =
  "Could not read text — scanned PDFs are not supported; try DOCX or paste text.";

type FileKind = "pdf" | "docx" | "txt";

function fileKind(
  file: File
): FileKind | null {
  const name = file.name.toLowerCase();

  if (name.endsWith(".pdf")) {
    return "pdf";
  }

  if (name.endsWith(".docx")) {
    return "docx";
  }

  if (name.endsWith(".txt")) {
    return "txt";
  }

  return null;
}

export function formatFileSize(
  bytes?: number | null
): string {

  if (!bytes) {
    return "—";
  }

  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }

  return `${(
    bytes /
    (1024 * 1024)
  ).toFixed(1)} MB`;
}

export function validateResumeFile(
  file: File
): string | null {

  const name = file.name.toLowerCase();

  if (!fileKind(file)) {

    if (name.endsWith(".doc")) {
      return "Old .doc files are not supported. Save it as .docx or PDF and try again.";
    }

    return "Unsupported file type. Upload a PDF, DOCX or TXT file.";
  }

  if (file.size === 0) {
    return "This file is empty.";
  }

  if (file.size > MAX_FILE_SIZE) {
    return `File is too large (${formatFileSize(file.size)}). The maximum size is 5 MB.`;
  }

  return null;
}

export function normaliseText(
  raw: string
): string {

  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/\u00A0/g, " ")
    .replace(/[ \t\f\v]+/g, " ")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function extractDocx(
  file: File
): Promise<string> {

  const arrayBuffer =
    await file.arrayBuffer();

  const result =
    await mammoth.extractRawText({
      arrayBuffer,
    });

  return result.value;
}

/** Opens a PDF with the worker set up above. */
export function openPdf(data: Uint8Array) {
  return getDocument({ data }).promise;
}

async function extractPdf(
  file: File
): Promise<{
  text: string;
  pageCount: number;
}> {

  const data = new Uint8Array(
    await file.arrayBuffer()
  );

  const pdf =
    await openPdf(data);

  const pages: string[] = [];

  try {

    for (
      let pageNo = 1;
      pageNo <= pdf.numPages;
      pageNo++
    ) {

      const page =
        await pdf.getPage(pageNo);

      const content =
        await page.getTextContent();

      // Keep the line breaks, so headings and bullets are found.
      const text =
        pdfItemsToText(
          content.items.filter(
            (item): item is TextItem =>
              "str" in item
          )
        );

      pages.push(text);

      page.cleanup();
    }

    return {
      text: pages.join("\n\n"),
      pageCount: pdf.numPages,
    };

  } finally {

    void pdf.destroy();
  }
}

export async function parseResumeFile(
  file: File
): Promise<ParsedResume> {

  const invalid =
    validateResumeFile(file);

  if (invalid) {
    throw new Error(invalid);
  }

  const kind = fileKind(file);

  if (!kind) {
    throw new Error(
      "Unsupported file type."
    );
  }

  try {

    let raw = "";
    let pageCount:
      | number
      | undefined;

    if (kind === "pdf") {

      const result =
        await extractPdf(file);

      raw = result.text;
      pageCount =
        result.pageCount;

    } else if (
      kind === "docx"
    ) {

      raw =
        await extractDocx(file);

    } else {

      raw =
        await file.text();
    }

    const text =
      normaliseText(raw);

    if (
      text.replace(/\s/g, "")
        .length <
      MIN_TEXT_LENGTH
    ) {
      throw new Error(
        UNREADABLE_MESSAGE
      );
    }

    return {
      text,
      fileName: file.name,
      source: kind,
      pageCount,
    };

  } catch (error: any) {

    if (
      error?.name ===
      "PasswordException"
    ) {
      throw new Error(
        "This PDF is password-protected. Remove the password and try again."
      );
    }

    if (
      error?.name ===
      "InvalidPDFException"
    ) {
      throw new Error(
        "This PDF appears to be damaged or is not a valid PDF file."
      );
    }

    throw error;
  }
}

export function parsePastedText(
  raw: string
): ParsedResume {

  const text =
    normaliseText(raw);

  if (
    text.replace(/\s/g, "")
      .length <
    MIN_TEXT_LENGTH
  ) {

    throw new Error(
      `Paste at least ${MIN_TEXT_LENGTH} characters of resume text so we can analyse it.`
    );
  }

  return {
    text,
    fileName:
      "Pasted resume.txt",
    source: "paste",
  };
}