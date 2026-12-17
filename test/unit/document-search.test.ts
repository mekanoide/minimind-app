import { describe, expect, it } from 'vite-plus/test'
import { splitSearchCandidates } from '../../app/utils/document-search'

describe('splitSearchCandidates', () => {
  it('keeps title/excerpt matches out of the body-search list', () => {
    const split = splitSearchCandidates(
      [
        { id: 'title', title: 'Needle title', excerpt: '' },
        { id: 'excerpt', title: 'Other', excerpt: 'A needle excerpt' },
        { id: 'body', title: 'Plain', excerpt: 'Nothing here' }
      ],
      '  NEEDLE '
    )

    expect([...split.textMatchIds]).toEqual(['title', 'excerpt'])
    expect(split.bodyCandidateIds).toEqual(['body'])
  })

  it('needs no body search without candidates or an empty query', () => {
    const documents = [{ id: 'only', title: 'Needle', excerpt: '' }]

    expect(splitSearchCandidates(documents, 'needle')).toEqual({
      textMatchIds: new Set(['only']),
      bodyCandidateIds: []
    })
    expect(splitSearchCandidates(documents, '   ')).toEqual({
      textMatchIds: new Set(),
      bodyCandidateIds: []
    })
  })
})
