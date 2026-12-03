import { describe, expect, it } from 'vite-plus/test'
import { VIEWS, viewForPath } from '../../app/constants/views'

describe('view definitions', () => {
  it('maps the three routes to their Views', () => {
    expect(VIEWS.map((view) => view.to)).toEqual(['/', '/flow', '/board'])
    expect(viewForPath('/')?.id).toBe('cards')
    expect(viewForPath('/flow')?.id).toBe('flow')
    expect(viewForPath('/board/')?.id).toBe('board')
  })

  it('has no View for the editor route', () => {
    expect(viewForPath('/d/doc-1')).toBeUndefined()
  })
})
