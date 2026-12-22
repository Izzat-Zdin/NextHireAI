// Refined by Izzat: rebuilds the lines of a PDF page.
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

const BULLET_START = /^([•●▪◦‣∙·■►➢✓✔*–—\-o]|\d{1,2}[.)])\s+/
const CONTACT = /@|https?:|www\.|\.(com|net|org|io|my|dev)\b/i

/** Page text with one line per line in the PDF. Wrapped lines are joined back, as they are in a DOCX paragraph. */
export function pdfItemsToText(items: PdfTextItem[]): string {
  const lines: string[] = []
  let line = ""
  /** Where the text so far ends on the page. */
  let end: { x: number; y: number; size: number } | undefined

  const endLine = () => {
    const text = line.replace(/\s+/g, " ").trim()
    if (text) lines.push(text)
    line = ""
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
    }
    if (item.hasEOL) endLine()
  }
  endLine()

  // A long line followed by one that starts in lower case is one sentence that wrapped.
  return lines
    .reduce<string[]>((out, text) => {
      const previous = out.at(-1)
      const wrapped =
        previous !== undefined && previous.length > 40 && /^\p{Ll}/u.test(text) && !BULLET_START.test(text) && !CONTACT.test(text.split(" ")[0])
      if (wrapped) out[out.length - 1] = `${previous} ${text}`
      else out.push(text)
      return out
    }, [])
    .join("\n")
}
