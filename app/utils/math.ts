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
 * Renders LaTeX as KaTeX markup. Never throws: a formula KaTeX rejects despite
 * `throwOnError: false` degrades to its escaped source.
 */
export function renderMathHtml(latex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(latex, { ...KATEX_OPTIONS, displayMode })
  } catch {
    return `<code>${escapeHtml(latex)}</code>`
  }
}
