# Draft: Journal Overlay Refactor

## Requirements (confirmed)
- Reemplazar el JournalComposer siempre visible por un botón "Nueva entrada" que abre un overlay
- El overlay debe ser similar al de creación de tareas (ResponsiveDialog: modal en desktop, sheet en mobile)
- Usar MarkdownEditor completo dentro del overlay
- Las entradas ya se muestran de más reciente a más antigua (ya implementado en store)
- El overlay debe ser fijo en capa superior como en la creación de tareas

## Technical Decisions
- **Patrón**: Copiar el flujo de `tasks/index.vue` → `ResponsiveDialog` + `QuickTask`
- **Overlay**: `ResponsiveDialog` (UModal desktop / StickyContainer mobile)
- **Compositor overlay**: Nuevo componente `QuickJournal.vue` similar a `QuickTask.vue` pero con MarkdownEditor
- **Gatillos**: Botón en DashboardHeader (desktop) + AddButton FAB (mobile)
- **Auto-scroll**: Eliminar el watch que scroll al cargar entradas (era para el patrón inverso)

## Research Findings
- **Patrón tasks**: `isShowingQuickTask` ref → `handleAddTask()` / `handleCloseQuickTask()` → `ResponsiveDialog` wrapping `QuickTask`
- **JournalComposer actual**: Sticky top-0, MarkdownEditor + botón submit, siempre visible
- **MarkdownEditor**: Componente compartido, se reutiliza tal cual
- **Store**: `entriesStore.addEntry(content)` ya existe y funciona

## Open Questions
- [RESUELTO] ¿MarkdownEditor completo o simplificado? → Completo (MarkdownEditor)

## Scope Boundaries
- INCLUDE: Refactor página journal, nuevo QuickJournal, overlay pattern
- INCLUDE: Eliminar JournalComposer de la página (el componente se mantiene por si acaso)
- INCLUDE: Eliminar watch de auto-scroll obsoleto
- EXCLUDE: Cambios en JournalEntry (edición inline se mantiene)
- EXCLUDE: Cambios en otros módulos (notas, listas, tareas)
- EXCLUDE: Nuevas funcionalidades (solo mover el composer a overlay)
