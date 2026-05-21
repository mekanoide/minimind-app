# Minimind

Personal note-taking, task management, and list app with offline-first local storage and optional E2EE cloud sync.

## Language

**Import**:
Bringing content from an external `.md` or `.txt` file into the app as a new Note.
_Avoid_: Upload, load, open file

**Export**:
Downloading a Note (or all data as a ZIP archive) as `.md` files for external use.
_Avoid_: Save as, download

**Note**:
A single document with a title, Markdown content, a computed preview, optional labels, and a favourite flag. Belongs to exactly one Context.
_Avoid_: Document, page, entry

**Context**:
A labelled grouping space (e.g. "Life", "Work") that organises Notes, Tasks, Lists, and Journal Entries. Every content entity belongs to exactly one Context.
_Avoid_: Space, folder, category

**Label**:
A user-defined tag that can be attached to Notes, Tasks, and Lists for cross-context filtering.
_Avoid_: Tag, category
