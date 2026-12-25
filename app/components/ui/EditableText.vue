<script setup lang="ts">
const fontSizeClasses = {
  xs: 'text-xs',
  sm: 'text-sm',
  md: 'text-base',
  base: 'text-base',
  lg: 'text-lg',
  xl: 'text-xl',
  '2xl': 'text-2xl',
  '3xl': 'text-3xl',
  '4xl': 'text-4xl',
  '5xl': 'text-5xl',
  '6xl': 'text-6xl',
  '7xl': 'text-7xl',
  '8xl': 'text-8xl',
  '9xl': 'text-9xl'
} as const

const props = defineProps<{
  placeholder: string
  /** Accessible name for the edit field; defaults to the placeholder. */
  editLabel?: string
  /** Marks the displayed heading as the route's focus target. */
  pageTitle?: boolean
  multiline?: boolean
  tag?: string
  size?: keyof typeof fontSizeClasses
  maxlength?: number
}>()

const emit = defineEmits<{
  cancel: []
}>()

const model = defineModel<string>({ required: true })
const draft = ref('')
const textarea = useTemplateRef('textarea')
const input = useTemplateRef('input')
const isEditing = ref<boolean>(false)

const fontSizeClass = computed(() => {
  return props.size ? fontSizeClasses[props.size] : 'text-base'
})

async function handleClick() {
  draft.value = model.value
  isEditing.value = true
}

function handleCommit() {
  if (!isEditing.value) return

  isEditing.value = false
  if (draft.value !== model.value) {
    model.value = draft.value
  }
}

function handleCancel() {
  if (!isEditing.value) return

  isEditing.value = false
  emit('cancel')
}

const linesCountClass = computed(() => {
  if (props.multiline) {
    return 'line-clamp-2'
  }
  return 'line-clamp-1'
})

const textareaUi = computed(() => ({
  base: `${fontSizeClass.value} p-2 break-all resize-none growable`
}))

const inputUi = computed(() => ({
  base: `${fontSizeClass.value} p-2`
}))
</script>

<template>
  <div class="flex items-center">
    <UTextarea
      v-if="isEditing && multiline"
      ref="textarea"
      v-model="draft"
      :ui="textareaUi"
      :aria-label="editLabel || placeholder"
      :placeholder="placeholder"
      :maxlength="maxlength"
      fixed
      :autofocus="true"
      @blur="handleCommit"
      @keydown.esc="handleCancel"
      @keydown.enter="handleCommit"
    />
    <UInput
      v-else-if="isEditing"
      ref="input"
      v-model="draft"
      :ui="inputUi"
      :aria-label="editLabel || placeholder"
      :placeholder="placeholder"
      :maxlength="maxlength"
      fixed
      :autofocus="true"
      @blur="handleCommit"
      @keydown.esc="handleCancel"
      @keydown.enter="handleCommit"
    />
    <component
      :is="tag || 'p'"
      v-else
      :tabindex="pageTitle ? -1 : undefined"
      :data-page-title="pageTitle ? '' : undefined"
      class="w-full h-full text-ellipsis overflow-hidden m-0 break-all"
      :class="[fontSizeClass, linesCountClass, { 'min-h-[2lh]': multiline }]"
    >
      <button
        type="button"
        class="w-full h-full cursor-pointer text-start py-2 break-all rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        @click="handleClick"
      >
        <span v-if="model">{{ model }}</span>
        <span v-else class="text-muted">{{ placeholder }}</span>
      </button>
    </component>
  </div>
</template>
