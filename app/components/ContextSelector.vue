<script setup lang="ts">
import { useContextsStore } from '../stores/contexts'
import type { Context } from '../../types/content'
import { CONTEXT_COLOR_NAMES } from '../constants/colors'
import { MAX_CONTEXTS } from '../constants/contexts'

const contextsStore = useContextsStore()

const { t } = useI18n()

const open = ref<boolean>(false)
const isEditingContexts = ref<boolean>(false)
const colorPickerSelected = ref<string | null>(null)

const canAddNewContext = computed(() => {
  return contextsStore.contexts.length < MAX_CONTEXTS
})

const computedContexts = computed(() => {
  return contextsStore.contexts
})

function handleAddNewContext() {
  if (!canAddNewContext.value) return
  contextsStore.addNewContext(t('contexts.new_context'))
}

function selectContext(context: Context) {
  contextsStore.setCurrentContext(context)
  open.value = false
}

function handleOpenColorPicker(id: string) {
  colorPickerSelected.value = id
}

function handleCloseColorPicker() {
  colorPickerSelected.value = null
}

function handleFinishEditingContexts() {
  isEditingContexts.value = false
  colorPickerSelected.value = null
}

function handleSelectColor(color: string): void {
  if (!colorPickerSelected.value) return
  contextsStore.updateContext({ id: colorPickerSelected.value, color: color })
  colorPickerSelected.value = null
}
</script>

<template>
  <!-- Context editor -->
  <section v-if="isEditingContexts">
    <!-- Color picker -->
    <div
      v-if="colorPickerSelected"
      class="space-y-4"
    >
      <header class="flex gap-2 items-center">
        <UButton
          icon="i-tabler-arrow-left"
          variant="ghost"
          color="neutral"
          @click="handleCloseColorPicker"
        />
        <h3 class="font-semibold">{{ $t('contexts.pick_color') }}</h3>
      </header>
      <ul class="grid grid-cols-3 gap-2">
        <li
          v-for="colorName in CONTEXT_COLOR_NAMES"
          :key="colorName"
        >
          <button
            class="block w-full aspect-video rounded-3xl"
            :style="{ backgroundColor: `var(--color-context-${colorName})` }"
            @click="handleSelectColor(colorName)"
          />
        </li>
      </ul>
    </div>
    <!-- Context edition -->
    <div
      v-else
      class="space-y-4"
    >
      <header class="flex gap-2 justify-start items-center">
        <UButton
          icon="i-tabler-arrow-left"
          variant="ghost"
          color="neutral"
          :aria-label="$t('contexts.finish_editing')"
          @click="handleFinishEditingContexts"
        />
        <h3 class="font-semibold">
          {{ $t('contexts.context_edition') }}
        </h3>
      </header>
      <ul class="space-y-2">
        <ContextEditionItem
          v-for="context in computedContexts"
          :key="context.id"
          :context="context"
          @open="handleOpenColorPicker"
        />
      </ul>
      <footer class="w-full flex place-content-center">
        <UTooltip>
          <UButton
            color="neutral"
            class="self-center rounded-3xl"
            variant="outline"
            :disabled="!canAddNewContext"
            :label="$t('contexts.new_context')"
            icon="i-tabler-plus"
            @click="handleAddNewContext"
          />
        </UTooltip>
      </footer>
    </div>
  </section>
  <!-- Context selector -->
  <section
    v-else
    class="space-y-4"
  >
    <header class="flex gap-2 justify-between items-center">
      <h3 class="font-semibold flex-1">{{ $t('contexts.selector_title') }}</h3>
      <UButton
        variant="ghost"
        color="neutral"
        :label="$t('edit')"
        trailing-icon="i-tabler-pencil"
        @click="isEditingContexts = true"
      />
    </header>
    <ul class="space-y-2">
      <li
        v-for="context in computedContexts"
        :key="context.id"
        class="flex gap-1"
      >
        <UButton
          variant="solid"
          size="xl"
          class="w-full flex text-inverted items-center justify-between gap-2"
          :style="{ backgroundColor: `var(--color-context-${context.color})` }"
          @click="selectContext(context)"
        >
          <span class="flex-1 truncate text-left">{{ context.name }}</span>
          <UIcon
            v-if="context.id === contextsStore.currentContext?.id"
            name="i-tabler-circle-check-filled"
            class="ml-auto"
            size="24"
          />
        </UButton>
      </li>
    </ul>
  </section>
</template>
