import MarkdownIt from 'markdown-it'

export function useMarkdown(content: string) {
  const md = new MarkdownIt()
  const cache = new Map()

  // Verify if the content exists and is not empty
  if (!content || content.trim() === '') {
    return ''
  }

  if (!cache.has(content)) {
    cache.set(content, md.render(content))
  }
  return cache.get(content)
}
