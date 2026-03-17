import MarkdownIt from 'markdown-it'

const md = new MarkdownIt()
const cache = new Map<string, string>()

/**
 * Renders markdown content to HTML with caching.
 * The MarkdownIt instance and cache are shared across all invocations.
 * @param content - The raw markdown string to render.
 * @returns The rendered HTML string, or empty string if content is empty.
 */
export function useMarkdown(content: string): string {
  if (!content || content.trim() === '') {
    return ''
  }

  const cached = cache.get(content)
  if (cached) return cached

  const rendered = md.render(content)
  cache.set(content, rendered)
  return rendered
}
