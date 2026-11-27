import katex from 'katex'
import type { KatexOptions } from 'katex'
import { escapeHtml } from './escape-html'

/**
 * The single definition of what counts as a formula. The editor's Markdown
 * tokenizer and the journal's renderer both read it from here, so a formula
 * written in one surface parses in the other.
 *
 * KaTeX is told to keep going on a bad formula (`throwOnError: false`) so a
 * half-typed expression renders in red instead of breaking the editor.
 */
export const KATEX_OPTIONS: KatexOptions = {
  throwOnError: false,
  strict: 'ignore',
  trust: false,
  output: 'htmlAndMathml'
}

/**
 * Inline formula: `$...$`.
 *
 * - `(^|[^\\$\w])` requires a boundary before the opening `$`, so `a$b$`,
 *   `\$x$` and the second `$` of `$$` never start a formula.
 * - `[^\s$](?:[^$\n]*[^\s$])?` forbids leading and trailing whitespace and
 *   empty formulas.
 * - `(?![\d$])` rejects currency pairs (`$100 and $200`) and `$$`.
 */
export const INLINE_MATH_PATTERN = /(^|[^\\$\w])\$([^\s$](?:[^$\n]*[^\s$])?)\$(?![\d$])/

/** Block formula: `$$`, then one or more lines, then `$$` at the end of a line. */
const BLOCK_MATH_PATTERN = /^\$\$([\s\S]*?)\$\$(?=\s*(?:\r?\n|$))/

export interface InlineMathMatch {
  /** Offset of the opening `$`, excluding the boundary character. */
  index: number
  /** The `$...$` source text. */
  text: string
  /** The LaTeX between the dollars. */
  latex: string
}

function matchAt(text: string, match: RegExpExecArray | null): InlineMathMatch | null {
  if (!match) return null
  const boundary = match[1] ?? ''
  return {
    index: match.index + boundary.length,
    text: match[0].slice(boundary.length),
    latex: match[2] ?? ''
  }
}

/**
 * First inline formula in `text`. A fresh `g` regex per call keeps no
 * `lastIndex` state between callers.
 */
export function findInlineMath(text: string): InlineMathMatch | null {
  return matchAt(text, new RegExp(INLINE_MATH_PATTERN.source, 'g').exec(text))
}

/**
 * The formula that ends at the cursor. The input rule's `find` is validated
 * against the whole textblock, so returning an earlier formula would stop a
 * second formula on the same line from ever converting.
 */
export function findInlineMathAtEnd(text: string): InlineMathMatch | null {
  const pattern = new RegExp(INLINE_MATH_PATTERN.source, 'g')
  let found: InlineMathMatch | null = null
  let match = pattern.exec(text)
  while (match !== null) {
    const candidate = matchAt(text, match)
    if (candidate && candidate.index + candidate.text.length === text.length) {
      found = candidate
    }
    match = pattern.exec(text)
  }
  return found
}

/**
 * Parses a `$$...$$` block from the start of `src`. `null` when the closing
 * dollars are missing, are not alone on their line, or hold no LaTeX — the
 * text then falls through to the regular paragraph/code handling.
 */
export function parseBlockMath(src: string): { raw: string; latex: string } | null {
  const match = BLOCK_MATH_PATTERN.exec(src)
  if (!match) return null
  const latex = (match[1] ?? '').trim()
  if (!latex) return null
  return { raw: match[0], latex }
}

/**
 * The kind a formula being written should take: a source with a line break is
 * a block, a single-line source stays inline. The dialog uses it while
 * inserting, where no node exists yet to carry a kind.
 */
export function mathKindFromSource(latex: string): 'inline' | 'block' {
  return latex.trim().includes('\n') ? 'block' : 'inline'
}

/**
 * A block formula written across several lines should render as several rows:
 * LaTeX itself treats a line break as plain whitespace, so the source would
 * come out as one long line. KaTeX spells a row break with `\\`, which needs an
 * environment around it. `aligned` keeps the display style (unlike `array`) and
 * a leading `&` puts each line in its left column, so the rows line up to the
 * left instead of centred one by one. A source that already separates its rows
 * (or brings its own environment) is left untouched.
 */
export function withRowBreaks(latex: string): string {
  if (!latex.includes('\n') || latex.includes('\\\\') || /\\begin\s*\{/.test(latex)) {
    return latex
  }
  const rows = latex
    .split(/\r?\n/)
    .map(row => row.trim())
    .filter(Boolean)
  if (rows.length < 2) return latex
  // An `&` the author wrote is their alignment point: leave that row as is.
  const body = rows.map(row => (row.includes('&') ? row : `&${row}`)).join(' \\\\ ')
  return `\\begin{aligned}${body}\\end{aligned}`
}

/**
 * Renders LaTeX as KaTeX markup. Never throws: a formula KaTeX rejects despite
 * `throwOnError: false` degrades to its escaped source.
 */
export function renderMathHtml(latex: string, displayMode: boolean): string {
  try {
    const source = displayMode ? withRowBreaks(latex) : latex
    return katex.renderToString(source, { ...KATEX_OPTIONS, displayMode })
  } catch {
    return `<code>${escapeHtml(latex)}</code>`
  }
}
