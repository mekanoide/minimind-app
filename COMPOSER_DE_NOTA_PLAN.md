# Composer de nota siempre visible en la cabecera del dashboard

## Contexto

Hoy crear una nota exige pulsar **Añadir nota** en escritorio (`app/pages/notes/index.vue:237-250`) o el FAB en móvil (`:309-316`); ambos crean una nota `New note` y navegan al editor. Se quiere un campo siempre presente bajo el título y las opciones de `DashboardHeader`: al pulsarlo se enfoca y se resalta; al escribir se expande y muestra contenido y etiquetas; no hace falta pulsar un botón de añadir. El componente debe servir después como entrada única de todo el contenido; ahora solo se monta en Notas.

Decisiones cerradas con el usuario:

- La línea siempre visible **es el título**. Al expandirse aparecen contenido y etiquetas.
- **Enter** en el título crea; **⌘/Ctrl+Enter** desde el contenido crea; hay además un botón explícito **Crear**.
- Tras crear se **permanece en la lista**: el compositor se vacía, la nota aparece en las tarjetas y un toast ofrece **Abrir**.
- **Sin deadline en Notas**: `Note` no tiene `dueDate`. El control de vencimiento llegará con la unificación de tipos; no se añade ahora ni se deja un slot vacío.

## Approach

### 1. `app/stores/notes.ts` — crear la nota con contenido, etiquetas y preview

Sustituir `addNewNote(newTitle)` por:

```ts
async function createNote(input: {
  title: string
  content?: string
  labels?: string[]
}): Promise<Note | null> {
  const content = input.content ?? ''
  return add({
    title: input.title,
    content,
    preview: createPreview(content),
    labels: input.labels ?? []
  } as Partial<Note>)
}
```

Motivo: `useEntityStore.add` no ejecuta `beforeUpdate`, así que sin calcular `preview` aquí la tarjeta recién creada saldría sin texto de previsualización (`beforeUpdate` solo corre en `update`). Reutilizar `createPreview` (ya existe en el store).

Actualizar el JSDoc, el objeto `return` (`addNewNote` → `createNote`) y **todos** los callsites; `rg -n "addNewNote" app test` devuelve exactamente:

- `app/stores/notes.ts:71` (definición) y `:168` (return)
- `app/pages/notes/index.vue:60` (se sustituye en el paso 3)
- `test/nuxt/read-only-guard.test.ts:53` (pasa a `store.createNote({ title: 'Read-only title' })`)

### 2. Nuevo `app/components/DashboardComposer.vue`

Componente de presentación sin acceso al store de notas: recibe textos y emite el payload. Auto-import de Nuxt, sin imports manuales de `UInput`, `UTextarea`, `LabelSelectionButton` ni `LabelList`.

```vue
<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    placeholder: string
    contentPlaceholder: string
    disabled?: boolean
  }>(),
  { disabled: false }
)

const emit = defineEmits<{
  (
    e: 'create',
    payload: { title: string; content: string; labels: string[] }
  ): void
}>()

const title = ref('')
const content = ref('')
const labels = ref<string[]>([])

const titleInput = useTemplateRef('titleInput')
const contentTextarea = useTemplateRef('contentTextarea')

/** El panel se abre en cuanto hay algo que guardar. */
const isExpanded = computed(
  () =>
    title.value.trim().length > 0 ||
    content.value.trim().length > 0 ||
    labels.value.length > 0
)

const canSubmit = computed(
  () =>
    !props.disabled &&
    (title.value.trim().length > 0 || content.value.trim().length > 0)
)

function focusTitle(): void {
  if (props.disabled) return
  titleInput.value?.inputRef?.focus()
}

async function focusContent(): Promise<void> {
  await nextTick()
  contentTextarea.value?.textareaRef?.focus()
}

function handleTitleKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.key !== 'Enter') return
  event.preventDefault()
  if (event.shiftKey) {
    void focusContent()
    return
  }
  handleSubmit()
}

function handleContentKeydown(event: KeyboardEvent): void {
  if (event.isComposing) return
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
    event.preventDefault()
    handleSubmit()
  }
}

function reset(): void {
  title.value = ''
  content.value = ''
  labels.value = []
}

async function handleSubmit(): Promise<void> {
  if (!canSubmit.value) return
  emit('create', {
    title: title.value.trim(),
    content: content.value,
    labels: [...labels.value]
  })
  reset()
  await nextTick()
  focusTitle()
}
</script>

<template>
  <div
    class="rounded-2xl border border-default bg-elevated/40 transition-[border-color,box-shadow] duration-200 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/40"
    :class="disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-text'"
    :title="disabled ? $t('spaces.badge.read_only') : undefined"
    @click.self="focusTitle"
  >
    <UInput
      ref="titleInput"
      v-model="title"
      variant="none"
      size="xl"
      class="w-full"
      :placeholder="placeholder"
      :disabled="disabled"
      :aria-label="$t('title_placeholder')"
      @keydown="handleTitleKeydown"
    />
    <div v-if="isExpanded" class="grid gap-2 border-t border-default p-2">
      <UTextarea
        ref="contentTextarea"
        v-model="content"
        variant="none"
        size="xl"
        class="w-full"
        autoresize
        :rows="3"
        :maxrows="8"
        :placeholder="contentPlaceholder"
        :aria-label="$t('content')"
        @keydown="handleContentKeydown"
      />
      <div class="flex flex-wrap items-center gap-2">
        <LabelSelectionButton v-model="labels" />
        <LabelList :labels="labels" />
        <div class="ms-auto flex items-center gap-2">
          <UButton
            size="lg"
            :label="$t('create')"
            :disabled="!canSubmit"
            @click="handleSubmit"
          />
          <UButton
            icon="i-mingcute-close-line"
            variant="ghost"
            color="neutral"
            size="lg"
            :aria-label="$t('cancel')"
            @click="reset"
          />
        </div>
      </div>
    </div>
  </div>
</template>
```

Detalles que el implementador no debe reinterpretar:

- Sin `autofocus`: el campo está siempre presente y no debe robar el foco al cargar la página.
- El resaltado al enfocar es el `focus-within:` del contenedor. El `@click.self` solo enfoca al pulsar el relleno del contenedor, no al pulsar dentro del panel, los chips o los botones.
- `Shift+Enter` en el título expande y enfoca el contenido; `Enter` no lleva salto de línea porque el título es de una línea.
- `isComposing` evita crear mientras un IME compone (japonés, chino, etc.).
- El componente se vacía **inmediatamente** al emitir (mismo patrón que `JournalComposer` y `NewListItem`). Si el padre no puede crear la nota, el borrador no se recupera; el padre muestra el toast de error.
- `labels` es la única opción de metadatos de Notas. No se renderiza `DeadlinePicker` ni se añade un slot vacío: el panel crecerá con `DeadlinePicker`/`PrioritySelector` cuando el compositor se monte en Tareas.
- Botón de cerrar (`i-mingcute-close-line`): llama a `reset()` y colapsa; no emite nada.

### 3. `app/pages/notes/index.vue` — montar el compositor y retirar los botones de añadir

En `#subheader`, justo después de `</DashboardHeader>` y dentro del mismo `<template #subheader>`, añadir:

```vue
<DashboardComposer
  v-show="!searchStore.isOpen"
  class="mb-2"
  :placeholder="$t('notes.new_note_placeholder')"
  :content-placeholder="$t('content_markdown_placeholder')"
  :disabled="contextsStore.isCurrentContextReadOnly"
  @create="handleCreateNote"
/>
```

- `v-show` (no `v-if`) conserva el borrador mientras la búsqueda sustituye la cabecera (`DashboardHeader` oculta su fila con `searchStore.isOpen`). Al cerrar búsqueda, el texto sigue ahí.
- No tocar `DashboardHeader.vue`: el compositor es un hermano dentro del mismo slot `subheader`, que ya es `sticky` y tiene el `backdrop-blur` en `app/layouts/default.vue:29-33` y en `app/components/Mobile/Header.vue:53-58`.

Sustituir `handleAddNote` (`:57-69`) por:

```ts
async function handleCreateNote(payload: {
  title: string
  content: string
  labels: string[]
}): Promise<void> {
  const note = await notesStore.createNote({
    title: payload.title || t('notes.new'),
    content: payload.content,
    labels: payload.labels
  })
  if (!note) {
    useToast().add({
      title: t('sharing.error'),
      icon: 'i-mingcute-alert-line'
    })
    return
  }
  const toast = useToast()
  const toastInstance = toast.add({
    title: t('notes.created'),
    icon: 'i-mingcute-check-line',
    duration: 5000,
    actions: [
      {
        label: t('open'),
        size: 'md',
        onClick: () => {
          toast.remove(toastInstance.id)
          navigateTo(`/notes/${note.id}`)
        }
      }
    ]
  })
}
```

- `payload.title` ya viene recortado; si solo hay contenido, se usa `t('notes.new')` como título.
- Se elimina el `UButton` de añadir de `#right` (`:237-250`) y el bloque completo `<template #button> ... </template>` (`:309-316`). No queda FAB móvil: el compositor es el único punto de entrada.
- `isDesktop` sigue usándose para la variante del botón de importar y para `useBreakpoints`; no eliminar la variable. El componente `AddButton` sigue existiendo para Listas/Tareas/Diario.

### 4. i18n (`i18n/locales/en-GB.yaml`, `i18n/locales/es-ES.yaml`)

En la sección raíz, junto a `add`/`edit`/`cancel`:

- `en-GB.yaml`: `create: Create`, `open: Open`
- `es-ES.yaml`: `create: Crear`, `open: Abrir`

Bajo `notes:`, inmediatamente después de `deleted:`:

- `en-GB.yaml`: `created: Note created`
- `es-ES.yaml`: `created: Nota creada`

No se elimina `notes.add`, aunque el botón desaparezca de Notas.

### 5. Tests

- `test/nuxt/read-only-guard.test.ts:53`: `expect(await store.createNote({ title: 'Read-only title' })).toBeNull()`.
- `test/nuxt/notes-store.test.ts`: añadir un caso dentro de `describe('useNotesStore')` que pruebe el nuevo contrato observable:

```ts
it('creates a note with content, labels and a stripped preview', async () => {
  const store = useNotesStore()
  const note = await store.createNote({
    title: 'Groceries',
    content: '<p>Milk & eggs</p>',
    labels: ['label-1']
  })

  expect(note?.title).toBe('Groceries')
  expect(note?.content).toBe('<p>Milk & eggs</p>')
  expect(note?.labels).toEqual(['label-1'])
  expect(note?.preview).toContain('Milk & eggs')
  expect(note?.preview).not.toContain('<p>')
})
```

- Nuevo `test/nuxt/dashboard-composer.test.ts`. Montar con `mountSuspended`, Pinia activa, el stub de `$t` de `test/nuxt/sidebar-menu.test.ts`, y `global.stubs: { LabelSelectionButton: true, LabelList: true }` para aislar el selector de etiquetas. Casos:
  1. Sin texto no hay `<textarea>`; tras `await input.setValue('Comprar pan')` aparece `<textarea>` (expansión al escribir).
  2. `input.trigger('keydown', { key: 'Enter' })` emite `create` con `{ title: 'Comprar pan', content: '', labels: [] }`, deja el input vacío y colapsa (`<textarea>` desaparece).
  3. Con título y contenido, `textarea.trigger('keydown', { key: 'Enter', ctrlKey: true })` emite el contenido.
  4. El botón cuyo texto es `create` (el `$t` de test devuelve la clave) emite el payload.
  5. `disabled: true`: el `<input>` tiene `disabled` y no se expande.

## Critical files & anchors

- `app/components/DashboardComposer.vue` — fichero nuevo; todo el componente.
- `app/pages/notes/index.vue:213-255` — slot `#subheader` (montaje) y `#right` (quitar botón); `:57-69` handler; `:309-316` FAB.
- `app/stores/notes.ts:71-79` y `:160-172` — `createNote` y exports.
- `i18n/locales/en-GB.yaml:1-17` y `:289-300`; equivalentes en `es-ES.yaml`.
- `test/nuxt/read-only-guard.test.ts:53`, `test/nuxt/notes-store.test.ts`, `test/nuxt/dashboard-composer.test.ts` (nuevo).

## Verification

1. Tests:

```bash
pnpm test:run test/nuxt/dashboard-composer.test.ts test/nuxt/notes-store.test.ts test/nuxt/read-only-guard.test.ts
```

Esperado: 3 ficheros en verde; el de compositor demuestra expansión, Enter, ⌘/Ctrl+Enter, botón y estado deshabilitado.

2. UI real con `pnpm dev` (sirve `https://localhost:3003`; aceptar el certificado autofirmado). No hace falta sesión: `app/plugins/init.client.ts` activa la base local sin usuario. En `https://localhost:3003/notes`:

- El compositor aparece bajo la fila de título/opciones. Al pulsarlo, el input toma foco y el contenedor muestra el anillo primario.
- Al teclear `Comprar pan`, se abre el panel con textarea de contenido, selector de etiquetas, chips y botón **Crear**; la lista baja sin recargar la página.
- Escribir contenido y pulsar ⌘/Ctrl+Enter: el compositor se vacía, el foco vuelve al título, aparece la tarjeta con título, preview y etiquetas, y el toast **Nota creada** con **Abrir**. **Abrir** navega a `/notes/<id>` y el editor muestra el contenido.
- Repetir solo con título + Enter: misma creación sin navegar.
- Seleccionar una etiqueta antes de crear y comprobar el chip en la tarjeta.
- Con un borrador escrito, abrir la búsqueda de la cabecera: el compositor se oculta; cerrar la búsqueda: el borrador sigue.
- Viewport < 1024 px (`lg`): el compositor está bajo el título en la cabecera móvil y no existe FAB de añadir.
- Space de solo lectura: si hay uno disponible en la barra lateral, el compositor se ve atenuado, deshabilitado, con tooltip de solo lectura; si no hay ninguno, ese camino queda cubierto por el test 5.

## Assumptions & contingencies

- `Note` no gana `dueDate`; el compositor de Notas no muestra deadline. Si más adelante se monta en Tareas, se añaden `DeadlinePicker` y `PrioritySelector` en la fila de opciones.
- El compositor se vacía al emitir, no al confirmar el padre; un fallo de creación (solo posible por carrera de contexto/read-only) pierde el borrador y muestra `sharing.error`. Es el mismo comportamiento de los compositores existentes.
- Si `mountSuspended` no resolviera `UInput`/`UTextarea` en el proyecto Nuxt, montar el componente con `shallow: false` y localizar los elementos nativos `input`/`textarea`; no sustituir el test por uno de instantáneas. Los componentes de `@nuxt/ui` están registrados globalmente por el módulo (`.nuxt/components.d.ts` los incluye), así que la vía esperada es la montura normal.
- El resaltado usa tokens existentes (`border-default`, `bg-elevated/40`, `ring-primary`); no se añaden colores ni CSS global nuevo.
