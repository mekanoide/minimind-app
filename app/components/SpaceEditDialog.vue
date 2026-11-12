<script lang="ts" setup>
import type { Context } from "../../types/content";

const props = defineProps<{
  context: Context;
}>();

const open = defineModel<boolean>();

const contextsStore = useContextsStore();
const { t } = useI18n();

const draftName = ref("");
const draftColor = ref("");

// Re-seed on every open so a cancelled edit never leaks into the next one.
watch(open, (value) => {
  if (!value) return;
  draftName.value = props.context.name;
  draftColor.value = props.context.color;
});

const canSave = computed(() => draftName.value.trim().length > 0);

async function handleSave() {
  if (!canSave.value) return;
  await contextsStore.updateContext({
    id: props.context.id,
    name: draftName.value.trim(),
    color: draftColor.value,
  });
  open.value = false;
}
</script>

<template>
  <ResponsiveDialog v-model="open" :title="t('contexts.context_edition')">
    <section class="space-y-4">
      <!-- The dialog title already says what this is: a single field keeps the
           name visible in the input, and the label is announced, not drawn. -->
      <UInput
        v-model="draftName"
        size="xl"
        class="w-full"
        type="text"
        autofocus
        :maxlength="32"
        autocomplete="off"
        :aria-label="t('contexts.context_name')"
        @keydown.enter.stop="handleSave"
      />
      <div class="space-y-2">
        <h4 class="text-sm font-bold text-muted">{{ t("contexts.pick_color") }}</h4>
        <ContextColorPicker :selected="draftColor" @select="draftColor = $event" />
      </div>
      <footer class="flex flex-wrap gap-2">
        <UButton
          variant="outline"
          color="neutral"
          size="xl"
          icon="i-mingcute-close-line"
          :label="t('cancel')"
          @click="open = false"
        />
        <UButton
          color="primary"
          size="xl"
          icon="i-mingcute-check-line"
          :label="t('save')"
          :disabled="!canSave"
          @click="handleSave"
        />
      </footer>
    </section>
  </ResponsiveDialog>
</template>
