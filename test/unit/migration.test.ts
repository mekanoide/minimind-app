import { describe, expect, it } from 'vite-plus/test'
import {
  contextToSpace,
  entryToDocument,
  escapeMarkdown,
  labelToLabel,
  listItemsToMarkdown,
  listToDocument,
  noteToDocument,
  pickDefaultContext,
  taskToDocument
} from '../../app/utils/migration'
import type {
  Context,
  JournalEntry,
  Label,
  List,
  Note,
  Task
} from '../../types/content'

const timestamps = {
  createdAt: 1_000,
  updatedAt: 2_000,
  deletedAt: null as number | null,
  syncedAt: 3_000
}

const life: Context = {
  id: 'ctx-life',
  name: 'Life',
  color: '#22c55e',
  position: 0,
  ...timestamps
}

const work: Context = {
  id: 'ctx-work',
  name: 'Work',
  color: '#3b82f6',
  position: 1,
  ...timestamps
}

const archived: Context = {
  id: 'ctx-archived',
  name: 'Archived',
  color: '#9ca3af',
  position: 2,
  ...timestamps,
  deletedAt: 4_000
}

describe('pickDefaultContext', () => {
  it('picks the first active context by position', () => {
    expect(pickDefaultContext([work, life, archived])?.id).toBe('ctx-life')
  })

  it('ignores soft-deleted contexts', () => {
    expect(pickDefaultContext([archived, work])?.id).toBe('ctx-work')
  })

  it('returns null when every context is deleted', () => {
    expect(pickDefaultContext([archived])).toBeNull()
  })
})

describe('contextToSpace', () => {
  it('preserves identity, name, colour, position and timestamps', () => {
    expect(contextToSpace(life, true)).toEqual({
      id: 'ctx-life',
      name: 'Life',
      color: '#22c55e',
      isDefault: true,
      position: 0,
      ...timestamps
    })
  })

  it('marks non-default Spaces explicitly', () => {
    expect(contextToSpace(work).isDefault).toBe(false)
  })
})

describe('labelToLabel', () => {
  it('renames contextId to spaceId and preserves the rest', () => {
    const label: Label = {
      id: 'lbl-1',
      contextId: 'ctx-work',
      name: 'focus',
      ...timestamps
    }

    expect(labelToLabel(label)).toEqual({
      id: 'lbl-1',
      spaceId: 'ctx-work',
      name: 'focus',
      ...timestamps
    })
  })
})

describe('noteToDocument', () => {
  it('maps content to body and title to file name', () => {
    const note: Note = {
      id: 'note-1',
      contextId: 'ctx-life',
      title: 'My note',
      content: '# Hello',
      preview: 'Hello',
      favourite: true,
      labels: ['lbl-1'],
      ...timestamps
    }

    expect(noteToDocument(note)).toEqual({
      id: 'note-1',
      spaceId: 'ctx-life',
      type: 'document',
      title: 'My note',
      body: '# Hello',
      status: null,
      due: null,
      priority: false,
      position: null,
      favourite: true,
      labels: ['lbl-1'],
      ...timestamps
    })
  })

  it('defaults labels to an empty array when missing', () => {
    const note: Note = {
      id: 'note-2',
      contextId: 'ctx-life',
      title: '',
      content: '',
      preview: '',
      favourite: false,
      labels: [],
      ...timestamps
    }

    expect(noteToDocument(note).labels).toEqual([])
  })
})

describe('taskToDocument', () => {
  it('maps priority, due date, position and an open task to status todo', () => {
    const task: Task = {
      id: 'task-1',
      contextId: 'ctx-work',
      title: 'Plan the migration',
      description: 'Break it into tickets.',
      priority: 'high',
      completed: false,
      labels: ['lbl-1'],
      dueDate: 5_000,
      position: 2,
      ...timestamps
    }

    expect(taskToDocument(task)).toEqual({
      id: 'task-1',
      spaceId: 'ctx-work',
      type: 'task',
      title: 'Plan the migration',
      body: 'Break it into tickets.',
      status: 'todo',
      due: 5_000,
      priority: true,
      position: 2,
      favourite: false,
      labels: ['lbl-1'],
      ...timestamps
    })
  })

  it('maps a completed task to status done', () => {
    const task: Task = {
      id: 'task-2',
      contextId: 'ctx-life',
      title: 'Read the PRD',
      description: '',
      priority: null,
      completed: true,
      position: 0,
      ...timestamps
    }

    const document = taskToDocument(task)
    expect(document.status).toBe('done')
    expect(document.due).toBeNull()
    expect(document.labels).toEqual([])
  })
})

describe('listToDocument', () => {
  it('serialises items as a Markdown checklist in position order', () => {
    const items: List['items'] = [
      {
        id: 'item-2',
        title: 'Bread',
        checked: true,
        position: 1
      },
      {
        id: 'item-1',
        title: 'Milk [2L]',
        description: 'Oat *or* dairy',
        checked: false,
        position: 0
      }
    ]

    expect(listItemsToMarkdown(items)).toBe(
      [
        '- [ ] Milk \\[2L\\]',
        '  - Oat \\*or\\* dairy',
        '- [x] Bread'
      ].join('\n')
    )
  })

  it('keeps URLs as nested bullets', () => {
    const items: List['items'] = [
      {
        id: 'item-1',
        title: 'Bread',
        checked: false,
        position: 0,
        url: 'https://example.com/bread'
      }
    ]

    expect(listItemsToMarkdown(items)).toBe(
      ['- [ ] Bread', '  - https://example.com/bread'].join('\n')
    )
  })

  it('maps the list title and metadata to the Document', () => {
    const list: List = {
      id: 'list-1',
      contextId: 'ctx-life',
      title: 'Groceries',
      items: [],
      preview: '',
      favourite: true,
      labels: ['lbl-1'],
      ...timestamps
    }

    expect(listToDocument(list)).toEqual({
      id: 'list-1',
      spaceId: 'ctx-life',
      type: 'document',
      title: 'Groceries',
      body: '',
      status: null,
      due: null,
      priority: false,
      position: null,
      favourite: true,
      labels: ['lbl-1'],
      ...timestamps
    })
  })
})

describe('entryToDocument', () => {
  it('maps content as the body with no journal metadata', () => {
    const entry: JournalEntry = {
      id: 'entry-1',
      contextId: 'ctx-life',
      content: 'Today was good',
      ...timestamps
    }

    expect(entryToDocument(entry)).toEqual({
      id: 'entry-1',
      spaceId: 'ctx-life',
      type: 'journal',
      title: '',
      body: 'Today was good',
      status: null,
      due: null,
      priority: false,
      position: null,
      favourite: false,
      labels: [],
      ...timestamps
    })
  })
})

describe('escapeMarkdown', () => {
  it('escapes punctuation that would change the rendered list item', () => {
    expect(escapeMarkdown('Milk [2L] *now*')).toBe(
      'Milk \\[2L\\] \\*now\\*'
    )
  })

  it('leaves plain text and URLs untouched', () => {
    expect(escapeMarkdown('Bread and milk')).toBe('Bread and milk')
    expect(escapeMarkdown('https://example.com/bread')).toBe(
      'https://example.com/bread'
    )
  })
})
