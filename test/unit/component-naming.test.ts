import { describe, expect, it } from 'vite-plus/test'
import { readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

/**
 * Guards the component naming system: `components/<domain>/<Subject><Role>.vue`.
 *
 * Nuxt builds the tag from the folder and the file (`label/AddInput.vue` ->
 * `<LabelAddInput>`), so the file never repeats the domain. The guidelines and
 * the role vocabulary live in `app/components/README.md`; these assertions catch
 * the cases that used to drift: a component outside a domain, a tag named after
 * a page or a device, and two files claiming the same tag.
 */

const COMPONENTS_DIR = join(process.cwd(), 'app/components')

const DOMAINS = ['account', 'app', 'document', 'editor', 'label', 'logo', 'share', 'space', 'ui', 'view']

/**
 * Words that leak where a component shows up, how it adapts or how it is built.
 * `Sidebar` alone is allowed: it names the shell region itself, not a compound.
 */
const BANNED_PREFIXES = [
  'Dashboard',
  'Desktop',
  'Mobile',
  'Page',
  'Responsive',
  'Sidebar',
  'Sticky'
]

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (full.endsWith('.vue')) out.push(full)
  }
  return out
}

function relativeToComponents(file: string): string {
  return relative(COMPONENTS_DIR, file)
}

/** `label/AddInput.vue` -> `LabelAddInput`, the tag Nuxt registers. */
function tagName(file: string): string {
  return relativeToComponents(file)
    .replace(/\.vue$/, '')
    .split('/')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('')
}

function fileName(file: string): string {
  return relativeToComponents(file).replace(/\.vue$/, '').split('/').pop() ?? ''
}

const files = walk(COMPONENTS_DIR)

describe('component naming', () => {
  it('keeps every component inside a known domain folder', () => {
    const stray = files
      .map(relativeToComponents)
      .filter((file) => !DOMAINS.includes(file.split('/')[0] ?? ''))

    expect(stray).toEqual([])
  })

  it('does not repeat the domain in the file name', () => {
    const repeated = files
      .map(relativeToComponents)
      .filter((file) => {
        const [domain, rest] = file.split('/')
        if (!domain || !rest) return false
        return rest.toLowerCase().startsWith(domain.toLowerCase())
      })

    expect(repeated).toEqual([])
  })

  it('never names a component after a place, a breakpoint or an implementation', () => {
    const banned = files
      .map(fileName)
      .filter((name) =>
        BANNED_PREFIXES.some((word) => name !== word && name.startsWith(word))
      )

    expect(banned).toEqual([])
  })

  it('registers no two components under the same tag', () => {
    const tags = files.map(tagName)
    const duplicates = tags.filter((tag, index) => tags.indexOf(tag) !== index)

    expect(duplicates).toEqual([])
  })
})
