<script setup lang="ts">
import type { Space } from '../../types/v6'

const { t } = useI18n()
const { deadlineRows, notificationRows, dismissInvitation } = useNotificationFeed()

const shareTarget = ref<Space | null>(null)
const isShareOpen = ref(false)

function openShare(space: Space): void {
  shareTarget.value = space
  isShareOpen.value = true
}
</script>

<template>
  <article class="space-y-12 w-full max-w-4xl mx-auto md:py-8">
    <header>
      <h1 class="text-2xl font-bold" tabindex="-1" data-page-title>{{ t('notifications') }}</h1>
    </header>

    <UiEmptyState
      v-if="deadlineRows.length === 0 && notificationRows.length === 0"
      :title="t('dashboard.empty')"
    />

    <section v-if="deadlineRows.length > 0" aria-labelledby="home-deadlines-heading">
      <header class="mb-2 flex items-center justify-between gap-4">
        <h2 id="home-deadlines-heading" class="text-muted font-bold">
          {{ t('dashboard.deadlines') }}
        </h2>
        <UButton
          to="/tasks"
          variant="ghost"
          color="neutral"
          size="sm"
          trailing-icon="i-iconoven-arrow-right"
          :label="t('dashboard.open_tasks')"
        />
      </header>

      <ul class="space-y-2">
        <HomeActivityItem v-for="row in deadlineRows" :key="row.key" :row="row" />
      </ul>
    </section>

    <section v-if="notificationRows.length > 0" aria-labelledby="home-notifications-heading">
      <header class="mb-2 flex items-center justify-between gap-4">
        <h2 id="home-notifications-heading" class="font-bold text-muted">
          {{ t('dashboard.notifications') }}
        </h2>
        <UButton
          to="/spaces"
          variant="ghost"
          color="neutral"
          size="sm"
          trailing-icon="i-iconoven-arrow-right"
          :label="t('dashboard.manage_spaces')"
        />
      </header>

      <ul class="space-y-2">
        <HomeActivityItem
          v-for="row in notificationRows"
          :key="row.key"
          :row="row"
          @review="openShare"
          @dismiss-invitation="dismissInvitation"
        />
      </ul>
    </section>

    <ShareDialog v-if="shareTarget" v-model="isShareOpen" :space="shareTarget" />
  </article>
</template>
