const OPEN_FENCE = /^(`{3,})[ \t]*mermaid[ \t]*$/
const CLOSE_FENCE = /^(`{3,})[ \t]*$/
const MERMAID_FENCE_START = /\n`{3,}[ \t]*mermaid\b/
const BACKTICK_RUN = /`+/g

/**
 * marked splits lines on `\n` and leaves the `\r` of CRLF files on each one;
 * compare and store lines without it, but keep the source length intact.
 */
function stripCr(line: string): string {
  return line.endsWith('\r') ? line.slice(0, -1) : line
}

/**
 * Parses a ```` ```mermaid ```` fence from the start of `src`.
 *
 * `raw` is the exact slice of the source the token consumed (marked advances by
 * `raw.length`), so it must not be normalised. No closing fence means `null`:
 * an unterminated block stays a plain code block.
 */
export function parseMermaidFence(src: string): { raw: string; code: string } | null {
  const lines = src.split('\n')
  const open = OPEN_FENCE.exec(stripCr(lines[0] ?? ''))
  if (!open) return null
  const fenceLength = open[1]!.length

  for (let index = 1; index < lines.length; index += 1) {
    const close = CLOSE_FENCE.exec(stripCr(lines[index] ?? ''))
    if (!close || close[1]!.length < fenceLength) continue
    return {
      raw: lines.slice(0, index + 1).join('\n'),
      code: lines
        .slice(1, index)
        .map(stripCr)
        .join('\n')
    }
  }
  return null
}

/**
 * Serialises diagram code as a fence that its own content cannot close: a
 * backtick run inside the diagram forces a longer delimiter.
 */
export function fenceForMermaid(code: string): string {
  const longest = Math.max(0, ...[...code.matchAll(BACKTICK_RUN)].map(run => run[0].length))
  return '`'.repeat(Math.max(3, longest + 1))
}

/**
 * Strips a Markdown fence a user may have pasted around the diagram source.
 *
 * The editor stores only the source, but pasting a whole ```` ```mermaid ````
 * block into the diagram dialog (or into a diagram node written by an older
 * build) is a normal mistake: Mermaid would reject the fence lines with
 * "Syntax error in text". A leading or trailing fence line is never part of the
 * diagram itself.
 */
export function normalizeMermaidSource(code: string): string {
  const lines = code.replace(/\r\n?/g, '\n').split('\n')
  while (lines.length > 0 && (lines[0] ?? '').trim() === '') lines.shift()
  while (lines.length > 0 && (lines[lines.length - 1] ?? '').trim() === '') lines.pop()
  if (OPEN_FENCE.test(stripCr(lines[0] ?? ''))) lines.shift()
  if (lines.length > 0 && CLOSE_FENCE.test(stripCr(lines[lines.length - 1] ?? ''))) {
    lines.pop()
  }
  return lines.join('\n').trim()
}

/**
 * Index of the opening backtick of the first `mermaid` fence after a newline,
 * or `-1`. Used as a tokenizer `start`: it lets a fence that follows a
 * paragraph without a blank line still be detected, without clipping paragraphs
 * that merely contain inline backticks.
 */
export function findMermaidFenceStart(src: string): number {
  const match = MERMAID_FENCE_START.exec(src)
  return match ? match.index + 1 : -1
}
