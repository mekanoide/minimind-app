import { describe, expect, it } from 'vite-plus/test'
import { countMarkdownText, markdownToText } from '../../app/utils/markdown-stats'

describe('countMarkdownText', () => {
  it('treats missing content as empty', () => {
    expect(countMarkdownText(undefined)).toEqual({ characters: 0, words: 0 })
    expect(countMarkdownText(null)).toEqual({ characters: 0, words: 0 })
    expect(countMarkdownText('   \n\n')).toEqual({ characters: 0, words: 0 })
  })

  it('drops heading, emphasis and strike markers', () => {
    expect(countMarkdownText('# Hola **mundo** *cruel* ~~viejo~~')).toEqual({
      characters: 22,
      words: 4
    })
  })

  it('counts link text but not its target', () => {
    expect(
      countMarkdownText('Mira [este enlace](https://example.com/largo) ya')
    ).toEqual({
      characters: 19,
      words: 4
    })
  })

  it('does not count image alt text', () => {
    expect(countMarkdownText('Una ![foto grande](foto.png) aquí')).toEqual({
      characters: 8,
      words: 2
    })
  })

  it('counts lists, quotes and tables without their markers', () => {
    expect(countMarkdownText('- uno\n- dos')).toEqual({
      characters: 7,
      words: 2
    })
    expect(countMarkdownText('> una cita')).toEqual({
      characters: 8,
      words: 2
    })
    expect(countMarkdownText('| A | B |\n| - | - |\n| 1 | 2 |')).toEqual({
      characters: 7,
      words: 4
    })
  })

  it('counts code blocks and inline code as visible text', () => {
    expect(countMarkdownText('```js\nconst x = 1\n```')).toEqual({
      characters: 11,
      words: 4
    })
    expect(countMarkdownText('Usa `npm` ahora')).toEqual({
      characters: 13,
      words: 3
    })
  })

  it('drops raw HTML tags but keeps their text', () => {
    expect(countMarkdownText('texto <span>hola</span>')).toEqual({
      characters: 10,
      words: 2
    })
  })
})

describe('markdownToText', () => {
  it('exposes the readable text without Markdown markers', () => {
    expect(markdownToText('# Hola **mundo**\n\n- uno\n- dos')).toBe(
      'Hola mundo\nuno\ndos'
    )
  })

  it('treats missing content as empty', () => {
    expect(markdownToText(undefined)).toBe('')
    expect(markdownToText(null)).toBe('')
  })
})
