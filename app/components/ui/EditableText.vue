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
  <div class="w-full flex items-center">
    <UTextarea
      v-if="isEditing && multiline"
      ref="textarea"
      v-model="draft"
      variant="none"
      class="input-field w-full"
      :ui="textareaUi"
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
      variant="none"
      class="input-field w-full"
      :ui="inputUi"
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
      class="w-full h-full cursor-pointer text-ellipsis overflow-hidden m-0 py-2 break-all"
      :class="[fontSizeClass, linesCountClass, { 'min-h-[2lh]': multiline }]"
      @click="handleClick"
    >
      <span v-if="model">{{ model }}</span>
      <span v-else class="opacity-50">{{ placeholder }}</span>
    </component>
  </div>
</template>

<style scoped>
.input-field {
  padding-inline: 0;
  animation: enter 200ms ease forwards;
}

@keyframes enter {
  from {
    padding-inline: 0;
  }
  to {
    padding-inline: 0.5rem;
  }
}
</style>
