<script setup lang="ts">
const props = defineProps<{
  placeholder: string
  multiline?: boolean
  tag?: string
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
}>()

const model = defineModel<string>({ required: true })
const textarea = useTemplateRef('textarea')
const input = useTemplateRef('input')
const isEditing = ref<boolean>(false)

const computedSize = computed(() => {
  return props.size ? `text-${props.size}` : ''
})

async function handleClick() {
  isEditing.value = true

  await nextTick()

  if (textarea.value) {
    textarea.value.textareaRef?.select()
  } else if (input.value) {
    input.value.inputRef?.select()
  }
}

function handleBlur() {
  isEditing.value = false
}

const linesCountClass = computed(() => {
  if (props.multiline) {
    return 'line-clamp-2'
  }
  return 'line-clamp-1'
})
</script>

<template>
  <div class="w-full flex items-center">
    <UTextarea
      v-if="isEditing && multiline"
      ref="textarea"
      v-model="model"
      variant="outline"
      class="w-full growable"
      :placeholder="placeholder"
      :size="size"
      :autofocus="true"
      @blur="handleBlur"
      @keydown.esc="handleBlur"
      @keydown.enter="handleBlur" />
    <UInput
      v-else-if="isEditing"
      ref="input"
      v-model="model"
      class="w-full"
      :placeholder="placeholder"
      :autofocus="true"
      :size="size"
      @blur="handleBlur"
      @keydown.esc="handleBlur"
      @keydown.enter="handleBlur" />
    <component
      :is="tag || 'p'"
      v-else
      class="w-full h-full cursor-pointer text-ellipsis overflow-hidden m-0 p-0 break-all"
      :class="[computedSize, linesCountClass]"
      @click="handleClick">
      <span v-if="model">{{ model }}</span>
      <span
        v-else
        class="opacity-50"
        >{{ placeholder }}</span
      >
    </component>
  </div>
</template>
