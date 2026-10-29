import type {
  Context,
  JournalEntry,
  Label,
  List,
  Note,
  Reference,
  Task
} from '../../types/content'
import type { Change } from '../../types/database'
import type { Preference } from '../../types/preference'

/**
 * Deterministic v5 rows for every IndexedDB store. They cover the edge cases
 * the v6 migration must not lose: soft-deleted rows, an empty title, labels,
 * list items with Markdown-special characters and a pending sync outbox.
 */

const BASE_TIME = Date.UTC(2026, 0, 1)

export type V5Rows = {
  contexts: Context[]
  labels: Label[]
  notes: Note[]
  tasks: Task[]
  lists: List[]
  entries: JournalEntry[]
  references: Reference[]
  preferences: Preference[]
  changes: Change[]
}

const life: Context = {
  id: 'ctx-life',
  name: 'Life',
  color: '#22c55e',
  position: 0,
  createdAt: BASE_TIME,
  updatedAt: BASE_TIME,
  deletedAt: null,
  syncedAt: BASE_TIME
}

const work: Context = {
  id: 'ctx-work',
  name: 'Work',
  color: '#3b82f6',
  position: 1,
  createdAt: BASE_TIME + 1,
  updatedAt: BASE_TIME + 1,
  deletedAt: null,
  syncedAt: BASE_TIME + 1
}

const archived: Context = {
  id: 'ctx-archived',
  name: 'Archived',
  color: '#9ca3af',
  position: 2,
  createdAt: BASE_TIME + 2,
  updatedAt: BASE_TIME + 2,
  deletedAt: BASE_TIME + 100,
  syncedAt: null
}

const focus: Label = {
  id: 'lbl-focus',
  contextId: work.id,
  name: 'focus',
  createdAt: BASE_TIME + 3,
  updatedAt: BASE_TIME + 3,
  deletedAt: null,
  syncedAt: BASE_TIME + 3
}

const stale: Label = {
  id: 'lbl-stale',
  contextId: life.id,
  name: 'stale',
  createdAt: BASE_TIME + 4,
  updatedAt: BASE_TIME + 4,
  deletedAt: BASE_TIME + 104,
  syncedAt: null
}

const welcome: Note = {
  id: 'note-welcome',
  contextId: life.id,
  title: 'Welcome',
  content: '# Welcome\n\nYour first note.',
  preview: 'Your first note.',
  favourite: true,
  labels: [focus.id],
  createdAt: BASE_TIME + 10,
  updatedAt: BASE_TIME + 10,
  deletedAt: null,
  syncedAt: BASE_TIME + 10
}

const untitled: Note = {
  id: 'note-untitled',
  contextId: life.id,
  title: '',
  content: 'Captured without a title.',
  preview: 'Captured without a title.',
  favourite: false,
  labels: [],
  createdAt: BASE_TIME + 11,
  updatedAt: BASE_TIME + 11,
  deletedAt: null,
  syncedAt: null
}

const deletedNote: Note = {
  id: 'note-deleted',
  contextId: work.id,
  title: 'Old draft',
  content: 'Superseded.',
  preview: 'Superseded.',
  favourite: false,
  labels: [],
  createdAt: BASE_TIME + 12,
  updatedAt: BASE_TIME + 12,
  deletedAt: BASE_TIME + 112,
  syncedAt: BASE_TIME + 12
}

const planMigration: Task = {
  id: 'task-plan',
  contextId: work.id,
  title: 'Plan the migration',
  description: 'Break the v6 migration into tickets.',
  priority: 'high',
  completed: false,
  labels: [focus.id],
  dueDate: BASE_TIME + 86_400_000,
  position: 0,
  createdAt: BASE_TIME + 20,
  updatedAt: BASE_TIME + 20,
  deletedAt: null,
  syncedAt: BASE_TIME + 20
}

const doneTask: Task = {
  id: 'task-done',
  contextId: life.id,
  title: 'Read the PRD',
  description: '',
  priority: null,
  completed: true,
  position: 1,
  createdAt: BASE_TIME + 21,
  updatedAt: BASE_TIME + 21,
  deletedAt: BASE_TIME + 121,
  syncedAt: BASE_TIME + 21
}

const groceries: List = {
  id: 'list-groceries',
  contextId: life.id,
  title: 'Groceries',
  items: [
    {
      id: 'item-milk',
      title: 'Milk [2L]',
      description: 'Oat *or* dairy',
      checked: false,
      position: 0
    },
    {
      id: 'item-bread',
      title: 'Bread',
      description: 'Wholegrain',
      checked: true,
      position: 1,
      url: 'https://example.com/bread'
    }
  ],
  preview: 'Milk',
  favourite: false,
  labels: [],
  createdAt: BASE_TIME + 30,
  updatedAt: BASE_TIME + 30,
  deletedAt: null,
  syncedAt: BASE_TIME + 30
}

const deletedList: List = {
  id: 'list-deleted',
  contextId: work.id,
  title: 'Old checklist',
  items: [],
  preview: '',
  favourite: false,
  labels: [],
  createdAt: BASE_TIME + 31,
  updatedAt: BASE_TIME + 31,
  deletedAt: BASE_TIME + 131,
  syncedAt: null
}

const today: JournalEntry = {
  id: 'entry-today',
  contextId: life.id,
  content: 'Today I restarted the v6 implementation.',
  createdAt: BASE_TIME + 40,
  updatedAt: BASE_TIME + 40,
  deletedAt: null,
  syncedAt: BASE_TIME + 40
}

const deletedEntry: JournalEntry = {
  id: 'entry-deleted',
  contextId: life.id,
  content: 'Draft entry.',
  createdAt: BASE_TIME + 41,
  updatedAt: BASE_TIME + 41,
  deletedAt: BASE_TIME + 141,
  syncedAt: null
}

const styleGuide: Reference = {
  id: 'ref-style-guide',
  name: 'Style guide',
  description: 'Internal writing conventions.',
  createdAt: BASE_TIME + 60,
  updatedAt: BASE_TIME + 60,
  deletedAt: null,
  syncedAt: BASE_TIME + 60
}

const deletedReference: Reference = {
  id: 'ref-deleted',
  name: 'Old reference',
  description: '',
  createdAt: BASE_TIME + 61,
  updatedAt: BASE_TIME + 61,
  deletedAt: BASE_TIME + 161,
  syncedAt: null
}

export const v5Rows: V5Rows = {
  contexts: [life, work, archived],
  labels: [focus, stale],
  notes: [welcome, untitled, deletedNote],
  tasks: [planMigration, doneTask],
  lists: [groceries, deletedList],
  entries: [today, deletedEntry],
  references: [styleGuide, deletedReference],
  preferences: [
    { key: 'theme', value: 'dark' },
    { key: 'sort:notes', value: 'createdAt-desc' }
  ],
  changes: [
    { id: 'change-1', table: 'notes', itemId: welcome.id, timestamp: BASE_TIME + 50 },
    {
      id: 'change-2',
      table: 'tasks',
      itemId: planMigration.id,
      timestamp: BASE_TIME + 51
    }
  ]
}
