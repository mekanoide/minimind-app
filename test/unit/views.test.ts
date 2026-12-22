import { describe, expect, it } from 'vite-plus/test'
import { VIEWS } from '../../app/constants/views'
import { viewForPath } from '../../app/utils/views'

describe('view definitions', () => {
  it('maps the three routes to their Views', () => {
    expect(VIEWS.map((view) => view.to)).toEqual([
      '/documents',
      '/journal',
      '/tasks'
    ])
    expect(viewForPath('/documents')?.id).toBe('documents')
    expect(viewForPath('/journal')?.id).toBe('journal')
    expect(viewForPath('/tasks/')?.id).toBe('tasks')
  })

  it('has no View for Notifications or the editor route', () => {
    expect(viewForPath('/notifications')).toBeUndefined()
    expect(viewForPath('/d/doc-1')).toBeUndefined()
  })
})
