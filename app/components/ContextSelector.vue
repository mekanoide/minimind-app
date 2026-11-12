<script setup lang="ts">
import { useContextsStore } from '../stores/contexts'
import type { Context } from '../../types/content'
import { VueDraggable } from 'vue-draggable-plus'
import { MAX_CONTEXTS } from '../constants/contexts'
import { hasJoinIntent } from '../constants/join'

const contextsStore = useContextsStore()

const { t } = useI18n()

const emit = defineEmits<{
  (e: 'select'): void
}>()

const canAddNewContext = computed(() => {
  return contextsStore.contexts.length < MAX_CONTEXTS
})

// The invitee's unfinished join lives in sessionStorage; the selector only
// points back at /join, which owns the flow and the Space name.
const hasPendingInvitation = ref(false)

onMounted(() => {
  hasPendingInvitation.value = hasJoinIntent()
})

async function openPendingInvitation() {
  emit('select')
  await navigateTo('/join')
}

const contexts = computed({
  get: () =>
    [...contextsStore.contexts].toSorted(
      (a, b) => (a.position ?? 0) - (b.position ?? 0)
    ),
  set: (value) => contextsStore.updateContextOrder(value as Context[])
})

function handleAddNewContext() {
  if (!canAddNewContext.value) return
  contextsStore.addNewContext(t('contexts.new_context'))
}
</script>

<template>
  <section class="space-y-4">
    <VueDraggable
      v-model="contexts"
      :animation="200"
      :delay="200"
      ghost-class="ghost"
      chosen-class="chosen"
      class="space-y-2"
    >
      <ContextItem
        v-for="context in contexts"
        :key="context.id"
        :context="context"
        @select="emit('select')"
      />
    </VueDraggable>
    <footer class="flex flex-col items-center gap-2">
      <UButton
        color="neutral"
        size="lg"
        class="self-center rounded-3xl"
        variant="outline"
        :disabled="!canAddNewContext"
        :label="$t('contexts.new_context')"
        icon="i-mingcute-add-line"
        @click="handleAddNewContext"
      />
      <UButton
        v-if="hasPendingInvitation"
        color="primary"
        size="lg"
        class="self-center rounded-3xl"
        variant="ghost"
        :label="$t('spaces.pending_invitations')"
        icon="i-mingcute-mail-line"
        @click="openPendingInvitation"
      />
    </footer>
  </section>
</template>
