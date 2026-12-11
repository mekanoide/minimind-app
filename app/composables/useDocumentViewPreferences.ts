import { useDatabase } from './useDatabase'
import { DEFAULT_DOCUMENT_SORT } from '../utils/document-views'
import type { DocumentLayout, DocumentSort, DocumentSortField } from '../../types/views'

const LAYOUT_KEY = 'cards_layout'
const SORT_BY_KEY = 'cards_sort_by'
const SORT_ORDER_KEY = 'cards_sort_order'

/** The `cards_` prefix is historical: renaming it would drop saved preferences. */

const SORT_FIELDS: DocumentSortField[] = ['creation', 'title', 'updated']

function isSortField(value: string | null): value is DocumentSortField {
  return SORT_FIELDS.includes(value as DocumentSortField)
}

/**
 * Documents presents the same Documents with two layouts and four sort choices.
 * The preferences live in the account-scoped `preferences` table (the local
 * tier for anonymous users), so they follow the account, not the device, and
 * every Space shares them like v5 notes did.
 */
export function useDocumentViewPreferences() {
  const { getPreference, setPreference } = useDatabase()

  const layout = ref<DocumentLayout>('grid')
  const sort = ref<DocumentSort>({ ...DEFAULT_DOCUMENT_SORT })
  const loaded = ref(false)

  async function load(): Promise<void> {
    const [storedLayout, storedBy, storedOrder] = await Promise.all([
      getPreference(LAYOUT_KEY),
      getPreference(SORT_BY_KEY),
      getPreference(SORT_ORDER_KEY)
    ])

    layout.value = storedLayout === 'list' ? 'list' : 'grid'
    sort.value = {
      by: isSortField(storedBy) ? storedBy : DEFAULT_DOCUMENT_SORT.by,
      order: storedOrder === 'asc' ? 'asc' : 'desc'
    }
    loaded.value = true
  }

  async function setLayout(value: DocumentLayout): Promise<void> {
    layout.value = value
    await setPreference(LAYOUT_KEY, value)
  }

  async function setSort(value: DocumentSort): Promise<void> {
    sort.value = value
    await Promise.all([
      setPreference(SORT_BY_KEY, value.by),
      setPreference(SORT_ORDER_KEY, value.order)
    ])
  }

  return { layout, sort, loaded, load, setLayout, setSort }
}
