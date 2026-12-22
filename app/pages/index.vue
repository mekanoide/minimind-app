<script setup lang="ts">
import { useNow } from '@vueuse/core'
import { addDays } from 'date-fns'
import type { DocumentSummary, DocumentType, Space } from '../../types/v6'
import { boardStatusLabelKey } from '../constants/board'
import { hasJoinIntent } from '../constants/join'
import { HIGH_PRIORITY_ICON } from '../constants/priorities'
import {
  selectCloseDeadlines,
  selectRecentActivity,
  selectSharedNotifications
} from '../utils/dashboard'
import type { HomeDocumentActivity, HomeSpaceActivity } from '../utils/dashboard'
import { startOfLocalDay } from '../utils/document-views'

const { t, locale } = useI18n()
const spacesStore = useSpacesStore()
const { spaces } = storeToRefs(spacesStore)
const allDocuments = useAllDocumentSummaries()

/** Recompute the date windows while the app stays open across midnight. */
const now = useNow({ interval: 60_000 })

/** Documents of Spaces that are still active; deleted Spaces keep no deadlines. */
const documents = computed<DocumentSummary[]>(() => {
  const activeSpaceIds = new Set(spaces.value.map((space) => space.id))
  return allDocuments.value.filter((document) => activeSpaceIds.has(document.spaceId))
})

const spaceById = computed(() => new Map(spaces.value.map((space) => [space.id, space])))

const deadlines = computed(() =>
  selectCloseDeadlines(documents.value, now.value.getTime()).map((document) => ({
    document,
    due: document.due as number,
    space: spaceById.value.get(document.spaceId),
    status: document.status === null ? null : t(boardStatusLabelKey(document.status))
  }))
)

/** Session-only invitation intent, read after mount so the shell stays stable. */
const hasPendingInvitation = ref(false)
onMounted(() => {
  hasPendingInvitation.value = hasJoinIntent()
})

const notifications = computed(() => {
  const ownerSpaceIds = new Set(
    spaces.value
      .filter((space) => spacesStore.spaceKind(space.id) === 'owner')
      .map((space) => space.id)
  )

  return selectSharedNotifications({
    spaces: spaces.value,
    ownerSpaceIds,
    pendingRequests: spacesStore.pendingRequestCounts,
    readOnlySpaceIds: spacesStore.readOnlySpaceIds,
    hasPendingInvitation: hasPendingInvitation.value
  })
})

const recentActivity = computed(() => selectRecentActivity(documents.value, spaces.value))

const shareTarget = ref<Space | null>(null)
const isShareOpen = ref(false)

function openShare(space: Space): void {
  shareTarget.value = space
  isShareOpen.value = true
}

function formatDate(timestamp: number): string {
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(timestamp)
}

function toIso(timestamp: number): string {
  return new Date(timestamp).toISOString()
}

function isOverdue(due: number): boolean {
  return due < startOfLocalDay(now.value.getTime())
}

function dueLabel(due: number): string {
  const today = startOfLocalDay(now.value.getTime())
  const tomorrow = startOfLocalDay(addDays(now.value, 1).getTime())
  if (due < today) {
    return t('dashboard.overdue_on', { date: formatDate(due) })
  }
  if (due === today) return t('today')
  if (due === tomorrow) return t('tomorrow')
  return formatDate(due)
}

function dueClass(due: number): string {
  return isOverdue(due) ? 'text-error font-bold' : 'text-toned font-bold'
}

function documentTypeIcon(type: DocumentType): string {
  switch (type) {
    case 'task':
      return 'i-iconoven-kanban'
    case 'journal':
      return 'i-iconoven-timeline-posts'
    default:
      return 'i-iconoven-document'
  }
}

function documentActivityLabel(entry: HomeDocumentActivity): string {
  const key =
    entry.change === 'created'
      ? 'dashboard.activity.created_document'
      : 'dashboard.activity.updated_document'
  const type = t(`dashboard.activity.${entry.document.type}`)
  return t(key, { type })
}

function spaceActivityLabel(entry: HomeSpaceActivity): string {
  return entry.change === 'created'
    ? t('dashboard.activity.created_space')
    : t('dashboard.activity.updated_space')
}
</script>

<template>
  <article class="mx-auto w-full max-w-4xl space-y-10 py-4">
    <header>
      <h1 class="text-2xl font-bold">{{ t('home') }}</h1>
    </header>

    <section v-if="deadlines.length > 0" aria-labelledby="home-deadlines-heading">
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
        <li v-for="item in deadlines" :key="item.document.id">
          <NuxtLink
            :to="`/d/${item.document.id}`"
            class="flex items-center gap-4 border border-default rounded-xl hover:bg-elevated/60 transition-all duration-200 p-4"
          >
            <UIcon
              :name="item.document.priority ? HIGH_PRIORITY_ICON : 'i-iconoven-task-clock'"
              class="shrink-0"
              :class="item.document.priority ? 'text-primary' : 'text-muted'"
              aria-hidden="true"
              size="24"
            />
            <span class="min-w-0 flex-1">
              <span class="block truncate font-bold">
                {{ item.document.title || t('untitled') }}
              </span>
              <span class="block truncate text-sm text-muted">
                <template v-if="item.space">{{ item.space.name }}</template>
                <template v-if="item.space && item.status">·</template>
                <template v-if="item.status">{{ item.status }}</template>
              </span>
            </span>
            <time
              :datetime="toIso(item.due)"
              class="shrink-0 text-sm tabular-nums"
              :class="dueClass(item.due)"
            >
              {{ dueLabel(item.due) }}
            </time>
          </NuxtLink>
        </li>
      </ul>
    </section>

    <section v-if="notifications.length > 0" aria-labelledby="home-notifications-heading">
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
        <li
          v-for="notification in notifications"
          :key="notification.id"
          class="flex flex-wrap items-center gap-4 rounded-xl bg-elevated/60 p-4"
        >
          <template v-if="notification.kind === 'invitation'">
            <UIcon
              name="i-iconoven-mail"
              class="shrink-0 text-xl text-primary"
              aria-hidden="true"
              size="24"
            />
            <span class="min-w-0 flex-1 font-bold">
              {{ t('dashboard.pending_invitation') }}
            </span>
            <UButton to="/join" size="sm" :label="t('join.title')" />
          </template>

          <template v-else-if="notification.kind === 'request'">
            <UIcon
              name="i-iconoven-user-plus"
              class="shrink-0 text-xl text-primary"
              aria-hidden="true"
              size="24"
            />
            <div class="min-w-0 flex-1">
              <p class="truncate font-bold">{{ notification.space.name }}</p>
              <p class="text-sm text-muted">
                {{
                  t('dashboard.pending_requests', {
                    count: notification.count
                  })
                }}
              </p>
            </div>
            <UButton
              size="sm"
              :label="t('dashboard.review_requests')"
              @click="openShare(notification.space)"
            />
          </template>

          <template v-else>
            <UIcon
              name="i-iconoven-lock"
              class="shrink-0 text-xl text-warning"
              aria-hidden="true"
            />
            <div class="min-w-0 flex-1">
              <p class="truncate font-bold">{{ notification.space.name }}</p>
              <p class="text-sm text-muted">
                {{ t('dashboard.read_only_notice') }}
              </p>
            </div>
            <UButton
              to="/spaces"
              size="sm"
              variant="outline"
              color="neutral"
              :label="t('dashboard.manage_spaces')"
            />
          </template>
        </li>
      </ul>
    </section>

    <section v-if="recentActivity.length > 0" aria-labelledby="home-activity-heading">
      <header class="mb-2 flex items-center justify-between gap-4">
        <h2 id="home-activity-heading" class="text-muted font-bold">
          {{ t('dashboard.recent_activity') }}
        </h2>
      </header>

      <ol class="space-y-2">
        <li v-for="entry in recentActivity" :key="`${entry.kind}:${entry.id}`">
          <NuxtLink
            v-if="entry.kind === 'document'"
            :to="`/d/${entry.document.id}`"
            class="flex items-center gap-4 border border-default rounded-xl hover:bg-elevated/60 transition-all duration-200 p-4"
          >
            <UIcon
              :name="documentTypeIcon(entry.document.type)"
              class="shrink-0 text-xl text-muted"
              aria-hidden="true"
              size="24"
            />
            <span class="min-w-0 flex-1">
              <span class="block truncate font-bold">
                {{ entry.document.title || t('untitled') }}
              </span>
              <span class="block truncate text-sm text-muted">
                {{ documentActivityLabel(entry) }} · {{ entry.space.name }}
              </span>
            </span>
            <NuxtTime
              :datetime="entry.at"
              :locale="locale"
              date-style="short"
              time-style="short"
              class="shrink-0 text-sm text-muted tabular-nums"
            />
          </NuxtLink>

          <div v-else class="flex items-center gap-4 rounded-xl p-4">
            <UIcon
              name="i-iconoven-folder"
              class="shrink-0 text-xl text-muted"
              aria-hidden="true"
            />
            <span class="min-w-0 flex-1">
              <span class="block truncate font-bold">
                {{ entry.space.name }}
              </span>
              <span class="block truncate text-sm text-muted">
                {{ spaceActivityLabel(entry) }}
              </span>
            </span>
            <NuxtTime
              :datetime="entry.at"
              :locale="locale"
              date-style="short"
              time-style="short"
              class="shrink-0 text-sm text-muted tabular-nums"
            />
          </div>
        </li>
      </ol>
    </section>

    <ShareDialog v-if="shareTarget" v-model="isShareOpen" :space="shareTarget" />
  </article>
</template>
