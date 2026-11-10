/**
 * Formatting the editor can parse from HTML and write back as Markdown.
 * Highlight-only markup (`<span style="color: …">`, `<div>`, `<p>`, `<br>`)
 * is absent on purpose: a syntax-highlighted code view must fall back to
 * parsing its `text/plain` source as Markdown.
 */
const MARKDOWN_STYLE_SELECTOR = [
  'a[href]',
  'img',
  'picture',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'td',
  'th',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'ins',
  'mark',
  'sub',
  'sup',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'blockquote',
  'pre',
  'code',
  'hr'
].join(',')

export function htmlCarriesMarkdownStyles(html: string): boolean {
  if (!html) return false
  const root = document.createElement('div')
  root.innerHTML = html
  if (root.querySelector(MARKDOWN_STYLE_SELECTOR)) return true

  // Google Docs / Word express bold, italic and strike with inline styles.
  return Array.from(root.querySelectorAll<HTMLElement>('[style]')).some((el) => {
    const { fontWeight, fontStyle, textDecoration } = el.style
    return (
      (fontWeight !== '' && fontWeight !== 'normal' && fontWeight !== '400') ||
      (fontStyle !== '' && fontStyle !== 'normal') ||
      /underline|line-through/.test(textDecoration)
    )
  })
}
