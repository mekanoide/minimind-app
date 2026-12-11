import { describe, expect, it } from 'vite-plus/test'
import { VIEWS, viewForPath } from '../../app/constants/views'

describe('view definitions', () => {
  it('maps the three routes to their Views', () => {
    expect(VIEWS.map((view) => view.to)).toEqual([
      '/documents',
      '/feed',
      '/board'
    ])
    expect(viewForPath('/documents')?.id).toBe('documents')
    expect(viewForPath('/feed')?.id).toBe('feed')
    expect(viewForPath('/board/')?.id).toBe('board')
  })

  it('has no View for Home or the editor route', () => {
    expect(viewForPath('/')).toBeUndefined()
    expect(viewForPath('/d/doc-1')).toBeUndefined()
  })
})
