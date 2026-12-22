import { Marked } from 'marked'

/**
 * Character and word counts over the text a reader sees in a Markdown body.
 *
 * Formatting markers, link targets and HTML tags are dropped while the text of
 * headings, lists, quotes, tables, code and links stays in. Image alt text is
 * not rendered, so it is not counted.
 */
export type MarkdownTextStats = {
  characters: number
  words: number
}

type MarkdownToken = {
  type?: string
  text?: string
  tokens?: MarkdownToken[]
  items?: MarkdownToken[]
  header?: MarkdownToken[]
  rows?: MarkdownToken[][]
}

const lexer = new Marked({ gfm: true })

function inlineText(
  tokens: MarkdownToken[] | undefined,
  fallback = ''
): string {
  if (!tokens?.length) return fallback
  return tokens.map(tokenToText).join('')
}

function blockText(tokens: MarkdownToken[] | undefined): string {
  if (!tokens?.length) return ''
  return tokens
    .map(tokenToText)
    .filter((text) => text.length > 0)
    .join('\n')
}

function tokenToText(token: MarkdownToken): string {
  switch (token.type) {
    case 'space':
    case 'hr':
    case 'def':
    case 'checkbox':
    case 'image':
      return ''
    case 'br':
      return '\n'
    case 'html':
      // Inline tags arrive as separate tokens, but a raw HTML block carries
      // both the tags and its text in one token.
      return (token.text ?? '').replace(/<[^>]*>/g, '')
    case 'code':
    case 'codespan':
    case 'escape':
      return token.text ?? ''
    case 'list':
      return (token.items ?? []).map(tokenToText).join('\n')
    case 'table': {
      const rows = [token.header ?? [], ...(token.rows ?? [])]
      return rows
        .map((cells) =>
          cells
            .map((cell) => inlineText(cell.tokens, cell.text ?? ''))
            .join('\t')
        )
        .join('\n')
    }
    case 'blockquote':
    case 'list_item':
      return blockText(token.tokens) || token.text || ''
    default:
      return inlineText(token.tokens, token.text ?? '')
  }
}

/** The plain text a reader sees, with Markdown formatting stripped. */
export function markdownToText(source: string | null | undefined): string {
  const tokens = lexer.lexer(source ?? '') as unknown as MarkdownToken[]
  return (
    tokens
      .map(tokenToText)
      .filter((text) => text.length > 0)
      .join('\n')
      // Dropping an inline token (an image, a tag) can leave the spaces on both
      // sides touching; the reader sees one space, just like HTML collapses them.
      .replace(/[ \t]+/g, ' ')
      .trim()
  )
}

export function countMarkdownText(
  source: string | null | undefined
): MarkdownTextStats {
  const visible = markdownToText(source)

  return {
    characters: visible.length,
    words: visible ? visible.split(/\s+/).length : 0
  }
}
