<script setup lang="ts">
const props = defineProps<{
  isOffline: boolean
  spaceName: string
  memberCount: number
  /* Opens the native disclosure on mount; the user may close it afterwards. */
  open?: boolean
}>()

const emit = defineEmits<{
  (event: 'rotate-key'): void
  (event: 'delete-space'): void
}>()

const { t } = useI18n()

const isConfirmingRotate = ref(false)
const isConfirmingDelete = ref(false)
const deleteName = ref('')

const disabledReason = computed(() =>
  props.isOffline ? t('sharing.requires_connection') : undefined
)

const canDelete = computed(
  () =>
    deleteName.value.trim() === props.spaceName && !props.isOffline
)

function askRotateKey() {
  if (props.isOffline) return
  isConfirmingRotate.value = true
}

function confirmRotateKey() {
  if (props.isOffline) return
  isConfirmingRotate.value = false
  emit('rotate-key')
}

function askDeleteSpace() {
  deleteName.value = ''
  isConfirmingDelete.value = true
}

function confirmDeleteSpace() {
  if (!canDelete.value) return
  isConfirmingDelete.value = false
  deleteName.value = ''
  emit('delete-space')
}
</script>

<template>
  <details class="p-4 rounded-xl bg-elevated/80" :open="props.open || undefined">
    <summary class="text-base font-bold text-error cursor-pointer">
      {{ t('sharing.advanced') }}
    </summary>

    <div class="space-y-4 pt-4">
      <div class="space-y-2">
        <h4 class="text-base font-bold text-error">
          {{ t('sharing.danger.rotate_key') }}
        </h4>
        <p class="text-sm text-muted">{{ t('sharing.danger.rotate_key_body') }}</p>
        <div
          v-if="isConfirmingRotate"
          class="space-y-3 p-3 rounded-xl bg-elevated"
          role="group"
          :aria-label="t('sharing.danger.rotate_key')"
        >
          <div class="flex flex-wrap gap-2">
            <UButton
              size="lg"
              variant="outline"
              color="neutral"
              icon="i-iconoven-close"
              :label="t('cancel')"
              @click="isConfirmingRotate = false"
            />
            <UButton
              size="lg"
              color="error"
              icon="i-iconoven-lock"
              :label="t('sharing.danger.rotate_key')"
              :title="disabledReason"
              :disabled="isOffline"
              @click="confirmRotateKey"
            />
          </div>
        </div>
        <UButton
          v-else
          size="lg"
          variant="outline"
          color="error"
          icon="i-iconoven-lock"
          :label="t('sharing.danger.rotate_key')"
          :title="disabledReason"
          :disabled="isOffline"
          @click="askRotateKey"
        />
      </div>

      <div class="space-y-2">
        <h4 class="text-base font-bold text-error">
          {{ t('sharing.danger.delete_space') }}
        </h4>
        <div
          v-if="isConfirmingDelete"
          class="space-y-4 p-3 rounded-xl bg-elevated"
          role="group"
          :aria-label="t('sharing.danger.delete_space')"
        >
          <p class="text-base font-bold">
            {{ t('sharing.danger.delete_space_confirm', { space: props.spaceName }) }}
          </p>
          <p class="text-sm text-error">
            {{ t('sharing.danger.delete_space_body', { count: props.memberCount }) }}
          </p>
          <UFormField name="space-name" :label="t('sharing.danger.delete_space_hint')">
            <UInput
              v-model="deleteName"
              size="xl"
              class="w-full"
              autocomplete="off"
              :disabled="isOffline"
            />
          </UFormField>
          <div class="flex flex-wrap gap-2">
            <UButton
              size="xl"
              variant="outline"
              color="neutral"
              icon="i-iconoven-close"
              :label="t('cancel')"
              @click="isConfirmingDelete = false"
            />
            <UButton
              size="xl"
              color="error"
              icon="i-iconoven-trash"
              :label="t('sharing.danger.delete_space')"
              :disabled="!canDelete"
              @click="confirmDeleteSpace"
            />
          </div>
        </div>
        <UButton
          v-else
          size="lg"
          variant="ghost"
          color="error"
          icon="i-iconoven-trash"
          :label="t('sharing.danger.delete_space')"
          @click="askDeleteSpace"
        />
      </div>
    </div>
  </details>
</template>
