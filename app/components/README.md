# Components

Every component is a `.vue` file at `components/<domain>/<Subject><Role>.vue`.
Nuxt registers the tag as `<Domain><Subject><Role>`, so `label/AddInput.vue` is
used as `<LabelAddInput>` and the folder prefix can never be forgotten.

## Domains

| Folder | What belongs here |
|---|---|
| `account/` | Seed recovery, seed rotation, sessions, logout guard |
| `app/` | Application shell and global flows: sidebar, menus, bars, search overlay, migration, consent, onboarding |
| `document/` | Composer, card, header and selection bar of a Document |
| `editor/` | Markdown editor, toolbars, and the math/diagram/table dialogs |
| `label/` | Label picker, chips, filter list and the manage dialog |
| `logo/` | Brand assets (exempt from the role vocabulary) |
| `share/` | Sharing dialogs, tabs, rows, cards and the danger section |
| `space/` | Space indicator, selector, item, and move/edit/delete dialogs |
| `ui/` | Generic building blocks with no product domain: dialog, popover, menu, drawer, empty state, card grid |
| `view/` | The fixed Views and their chrome: selector, per-View header and capture bar |

A folder is a product domain, never a place or a device. There is no `sidebar/`
or `mobile/`: the breakpoint lives inside `ui/Dialog`, `ui/Menu`, etc.

## Rules

1. The file name does not repeat the domain: `label/Selector.vue`, not
   `label/LabelSelector.vue`.
2. The name describes what the component **is**, not where it is rendered:
   `LabelFilterList`, not `SidebarLabels`; `DocumentComposer`, not
   `DashboardComposer`.
3. No verbs first: `label/ManageDialog.vue`, not `ManageLabelsDialog.vue`.
4. No page, device, breakpoint or implementation words: no `Dashboard`,
   `Mobile`, `Desktop`, `Page`, `Responsive`, `Sticky`. `app/Sidebar.vue` is the
   exception: it names the shell region itself.
5. If two components differ only by the page they appear on, unify them with a
   `variant` prop instead of duplicating the name (see `app/SearchOverlay.vue`).
6. Tags stay at two or three words.

## Role vocabulary

`Bar`, `Badge`, `Button`, `Card`, `Chips`, `Composer`, `Container`, `Dialog`,
`Drawer`, `Field`, `Grid`, `Header`, `Indicator`, `Input`, `Item`, `List`,
`Menu`, `Notice`, `Overlay`, `Panel`, `Picker`, `Popover`, `Row`, `Section`,
`Selector`, `State`, `Tab`, `Text`, `Toolbar`.

- `Selector` lists options to choose from; `Picker` opens a chooser for a value
  (date, colour); `Menu` offers actions or navigation.
- `List`/`Grid` lay out many items; `Item`, `Row` and `Card` are one entry.
- `Bar` is a horizontal strip; `Toolbar` is a strip of tools.
- `Notice` is a non-blocking message; `State` is a placeholder (empty, error).
- `Drawer`, `Dialog` and `Popover` are the three modal surfaces.

`test/unit/component-naming.test.ts` enforces the folder list, the no-repeat
rule, the banned prefixes and unique tags. Extend the vocabulary here before
introducing a new role.
