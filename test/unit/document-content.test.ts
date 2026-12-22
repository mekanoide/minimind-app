import { describe, expect, it } from 'vite-plus/test'
import { JOURNAL_ENTRY_MAX_LENGTH } from '../../app/constants/journal'
import { limitDocumentContent } from '../../app/utils/document-content'

describe('limitDocumentContent', () => {
  it('clamps Journal entries at the journal maximum', () => {
    const body = `${'a'.repeat(JOURNAL_ENTRY_MAX_LENGTH)}tail`

    expect(limitDocumentContent('journal', body)).toBe(
      'a'.repeat(JOURNAL_ENTRY_MAX_LENGTH)
    )
  })

  it('leaves short Journal entries untouched', () => {
    expect(limitDocumentContent('journal', 'Short entry')).toBe('Short entry')
  })

  it('does not clamp other Document types', () => {
    const body = 'a'.repeat(JOURNAL_ENTRY_MAX_LENGTH + 100)

    expect(limitDocumentContent('document', body)).toBe(body)
    expect(limitDocumentContent('task', body)).toBe(body)
  })
})
