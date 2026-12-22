import type { ViewDefinition } from '../../types/views'
import { VIEWS } from '../constants/views'

/** The View whose route matches `path`, ignoring trailing slashes. */
export function viewForPath(path: string): ViewDefinition | undefined {
  const normalized = path.replace(/\/+$/, '') || '/'
  return VIEWS.find((view) => view.to === normalized)
}
