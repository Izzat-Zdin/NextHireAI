// Rebuilds the lines of a PDF page.
// pdf.js returns loose pieces of text. Joining them with spaces put a whole page on one line, so the
// analyser could not see headings or bullets and scored a PDF lower than the same resume in DOCX.

/** The parts of a pdf.js text item that are needed here. */
export interface PdfTextItem {
  str: string
  /** [a, b, c, d, x, y] */
  transform: number[]
  width: number
  height: number
  hasEOL?: boolean
}

/** A rectangle in PDF units; y counts up from the bottom of the page. */
export interface PdfBox {
  x: number
  y: number
  width: number
  height: number
}

/** One line of the resume. A wrapped sentence is one line with several boxes. */
export interface PdfLine {
  text: string
  boxes: PdfBox[]
}

const BULLET_START = /^([•●▪◦‣∙·■►➢✓✔*–—\-o]|\d{1,2}[.)])\s+/
const CONTACT = /@|https?:|www\.|\.(com|net|org|io|my|dev)\b/i

/** The lines of a page with their position. Wrapped lines are joined back, as they are in a DOCX paragraph. */
export function pdfItemsToLines(items: PdfTextItem[]): PdfLine[] {
  const lines: PdfLine[] = []
  let line = ""
  let box: { left: number; right: number; y: number; size: number } | undefined
  /** Where the text so far ends on the page. */
  let end: { x: number; y: number; size: number } | undefined

  const endLine = () => {
    const text = line.replace(/\s+/g, " ").trim()
    if (text) {
      // From a little below the baseline (g, p, y) to the top of the capitals.
      const boxes = box ? [{ x: box.left, y: box.y - box.size * 0.25, width: box.right - box.left, height: box.size * 1.2 }] : []
      lines.push({ text, boxes })
    }
    line = ""
    box = undefined
    end = undefined
  }

  for (const item of items) {
    if (item.str) {
      const [x, y] = item.transform.slice(4)
      if (end) {
        const size = Math.max(item.height, end.size) || 10
        if (Math.abs(y - end.y) > size * 0.6) endLine()
        // Letters of one word can come as separate items: only a real gap is a space.
        else if (Math.abs(x - end.x) > size * 0.15) line += " "
      }
      line += item.str
      end = { x: x + item.width, y, size: item.height || end?.size || 0 }
      if (item.str.trim())
        box = {
          left: Math.min(box?.left ?? x, x),
          right: Math.max(box?.right ?? x, x + item.width),
          y: Math.min(box?.y ?? y, y),
          size: Math.max(box?.size ?? 0, item.height || 10),
        }
    }
    if (item.hasEOL) endLine()
  }
  endLine()

  // A long line followed by one that starts in lower case is one sentence that wrapped.
  return lines.reduce<PdfLine[]>((out, { text, boxes }) => {
    const previous = out.at(-1)
    const wrapped =
      previous !== undefined && previous.text.length > 40 && /^\p{Ll}/u.test(text) && !BULLET_START.test(text) && !CONTACT.test(text.split(" ")[0])
    if (wrapped) out[out.length - 1] = { text: `${previous.text} ${text}`, boxes: [...previous.boxes, ...boxes] }
    else out.push({ text, boxes })
    return out
  }, [])
}

/** Page text with one line per line in the PDF. */
export function pdfItemsToText(items: PdfTextItem[]): string {
  return pdfItemsToLines(items)
    .map((line) => line.text)
    .join("\n")
}
