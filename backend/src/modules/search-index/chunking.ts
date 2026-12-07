const PARAGRAPH_BREAK = /(\n{2,})/
const SENTENCE_END = /([.!?]+(?:["')\]]+)?\s+)/

function splitKeepingSeparator(text: string, separator: RegExp): string[] {
  const parts = text.split(separator)
  const pieces: string[] = []
  for (let i = 0; i < parts.length; i += 2) {
    const piece = parts[i] + (parts[i + 1] ?? '')
    if (piece) pieces.push(piece)
  }
  return pieces
}

function hardSplit(text: string, maxChars: number): string[] {
  const pieces: string[] = []
  for (let i = 0; i < text.length; i += maxChars) pieces.push(text.slice(i, i + maxChars))
  return pieces
}

function breakDown(unit: string, maxChars: number, bySentence: boolean): string[] {
  if (unit.length <= maxChars) return [unit]
  if (bySentence) {
    const sentences = splitKeepingSeparator(unit, SENTENCE_END)
    if (sentences.length > 1) return sentences.flatMap((s) => breakDown(s, maxChars, false))
  }
  return hardSplit(unit, maxChars)
}

function pack(units: string[], maxChars: number): string[] {
  const chunks: string[] = []
  let current = ''
  for (const unit of units) {
    if (current && current.length + unit.length > maxChars) {
      chunks.push(current)
      current = ''
    }
    current += unit
  }
  if (current) chunks.push(current)
  return chunks
}

export function splitText(text: string, maxChars: number): string[] {
  if (!text) return []
  const paragraphs = splitKeepingSeparator(text, PARAGRAPH_BREAK)
  const units = paragraphs.flatMap((p) => breakDown(p, maxChars, true))
  return pack(units, maxChars)
}
