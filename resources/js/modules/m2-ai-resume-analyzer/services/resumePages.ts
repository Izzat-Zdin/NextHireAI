// Opens the stored PDF of a resume so its pages can be drawn with highlights on top.
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist"
import type { TextItem } from "pdfjs-dist/types/src/display/api"
import { pdfItemsToLines } from "./pdfText"
import { openPdf } from "./resumeParser"
import { getDownloadUrl } from "./resumeService"

/** A rectangle on the page, in percent, so it fits at every zoom. */
export interface PageBox {
  left: number
  top: number
  width: number
  height: number
}

export interface PageLine {
  text: string
  boxes: PageBox[]
}

export interface ResumePage {
  page: PDFPageProxy
  /** height / width */
  ratio: number
  lines: PageLine[]
}

export async function loadResumePages(filePath: string): Promise<{ pdf: PDFDocumentProxy; pages: ResumePage[] }> {
  const response = await fetch(await getDownloadUrl(filePath), { credentials: "same-origin" })
  if (!response.ok) throw new Error("The original file could not be opened.")
  const pdf = await openPdf(new Uint8Array(await response.arrayBuffer()))
  const pages: ResumePage[] = []
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number)
    const view = page.getViewport({ scale: 1 })
    const content = await page.getTextContent()
    const lines = pdfItemsToLines(content.items.filter((item): item is TextItem => "str" in item)).map(({ text, boxes }) => ({
      text,
      boxes: boxes.map((box) => {
        const [x1, y1, x2, y2] = view.convertToViewportRectangle([box.x, box.y, box.x + box.width, box.y + box.height])
        return {
          left: (Math.min(x1, x2) / view.width) * 100,
          top: (Math.min(y1, y2) / view.height) * 100,
          width: (Math.abs(x2 - x1) / view.width) * 100,
          height: (Math.abs(y2 - y1) / view.height) * 100,
        }
      }),
    }))
    pages.push({ page, ratio: view.height / view.width, lines })
  }
  return { pdf, pages }
}
