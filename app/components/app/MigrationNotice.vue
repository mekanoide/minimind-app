<script setup lang="ts">
import { getActiveDatabase, onActiveDatabaseChange } from '../../services/db'
import {
  dismissMigrationSummary,
  shouldShowMigrationSummary,
  verifyMigration
} from '../../services/migration-status'
import type { MigrationVerification } from '../../services/migration-status'

const { t } = useI18n()

const visible = ref(false)
const verification = ref<MigrationVerification | null>(null)
let stopWatching: (() => void) | null = null
let generation = 0

const missingRows = computed(
  () =>
    verification.value?.missing.reduce(
      (total, mismatch) => total + (mismatch.expected - mismatch.actual),
      0
    ) ?? 0
)

const documentsLabel = computed(() => {
  const count = verification.value?.summary?.documents.total ?? 0
  return count === 1
    ? t('migrationNotice.document_one')
    : t('migrationNotice.document_many', { count })
})

const spacesLabel = computed(() => {
  const count = verification.value?.summary?.spaces ?? 0
  return count === 1
    ? t('migrationNotice.space_one')
    : t('migrationNotice.space_many', { count })
})

const rowsLabel = computed(() =>
  missingRows.value === 1
    ? t('migrationNotice.row_one')
    : t('migrationNotice.row_many', { count: missingRows.value })
)

const title = computed(() =>
  verification.value?.ok === false
    ? t('migrationNotice.warning_title')
    : t('migrationNotice.title')
)

const description = computed(() => {
  const result = verification.value
  if (!result?.summary) return ''
  if (result.ok === false) {
    return t('migrationNotice.warning', { rows: rowsLabel.value })
  }
  return t('migrationNotice.success', {
    documents: documentsLabel.value,
    spaces: spacesLabel.value
  })
})

async function refresh(): Promise<void> {
  const current = ++generation
  const database = getActiveDatabase()
  const shouldShow = await shouldShowMigrationSummary(database)
  if (current !== generation) return
  if (!shouldShow) {
    visible.value = false
    verification.value = null
    return
  }

  const result = await verifyMigration(database)
  if (current !== generation) return
  verification.value = result
  visible.value = true
}

async function dismiss(): Promise<void> {
  await dismissMigrationSummary(getActiveDatabase())
  visible.value = false
  verification.value = null
}

onMounted(() => {
  void refresh()
  stopWatching = onActiveDatabaseChange(() => void refresh())
})

onBeforeUnmount(() => stopWatching?.())
</script>

<template>
  <UAlert
    v-if="visible && verification?.summary"
    :color="verification?.ok ? 'primary' : 'error'"
    variant="soft"
    :icon="verification?.ok ? 'i-iconoven-check-circle' : 'i-iconoven-alert-triangle'"
    :title="title"
    :description="description"
    close
    :aria-label="$t('migrationNotice.region')"
    @update:open="dismiss"
  />
</template>
