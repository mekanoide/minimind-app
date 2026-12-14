<script setup lang="ts">
import { useNow } from '@vueuse/core'
import { addDays } from 'date-fns'
import { boardStatusLabelKey } from '../constants/board'
import { selectDashboardSections } from '../utils/dashboard'
import { startOfLocalDay } from '../utils/document-views'

/**
 * The dashboard is parked until after the next deploy. The route stays here so
 * the page is not lost, but it redirects before the component is rendered.
 */
definePageMeta({
  layout: false,
  redirect: '/documents'
})

const { t, locale } = useI18n()
const spacesStore = useSpacesStore()
const documentsStore = useDocumentsStore()
const { documents } = storeToRefs(documentsStore)

/** Recompute the date windows while the app stays open across midnight. */
const now = useNow({ interval: 60_000 })

const sections = computed(() => {
  const selected = selectDashboardSections(documents.value, now.value.getTime())
  return [
    {
      id: 'high-priority',
      labelKey: 'dashboard.high_priority',
      ...selected.highPriority
    },
    {
      id: 'in-progress',
      labelKey: 'dashboard.in_progress',
      ...selected.inProgress
    },
    {
      id: 'due-soon',
      labelKey: 'dashboard.due_soon',
      ...selected.dueSoon
    },
    {
      id: 'overdue',
      labelKey: 'dashboard.overdue',
      ...selected.overdue
    },
    {
      id: 'recently-edited',
      labelKey: 'dashboard.recently_edited',
      ...selected.recentlyEdited
    }
  ]
})

function formatDate(timestamp: number): string {
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(timestamp)
}

function formatDateTime(timestamp: number): string {
  return new Intl.DateTimeFormat(locale.value, {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(timestamp)
}

function toIso(timestamp: number): string {
  return new Date(timestamp).toISOString()
}

function dueLabel(due: number): string {
  const today = startOfLocalDay(now.value.getTime())
  const tomorrow = startOfLocalDay(addDays(now.value, 1).getTime())
  if (due < today) return t('overdue')
  if (due === today) return t('today')
  if (due === tomorrow) return t('tomorrow')
  return formatDate(due)
}
</script>

<template>
  <NuxtLayout name="default">
    <article class="mx-auto w-full max-w-4xl">
      <header>
        <h1 class="font-bold text-xl">{{ $t('dashboard.title') }}</h1>
      </header>
      <p v-if="documents.length === 0">{{ $t('dashboard.empty') }}</p>

      <div v-else class="grid grid-cols-4">
        <section
          v-for="section in sections"
          :key="section.id"
          :aria-labelledby="`dashboard-${section.id}`"
        >
          <h2 :id="`dashboard-${section.id}`">{{ $t(section.labelKey) }} ({{ section.total }})</h2>

          <p v-if="section.documents.length === 0">
            {{ $t('dashboard.section_empty') }}
          </p>

          <template v-else>
            <ul>
              <li v-for="document in section.documents" :key="document.id">
                <article>
                  <h3>
                    <NuxtLink :to="`/d/${document.id}`">
                      {{ document.title || $t('untitled') }}
                    </NuxtLink>
                  </h3>

                  <ul>
                    <li v-if="document.status">
                      {{ $t('views.status') }}:
                      {{ $t(boardStatusLabelKey(document.status)) }}
                    </li>
                    <li v-if="document.priority">
                      {{ $t('priority.label') }}:
                      {{ $t(`priority.${document.priority}`) }}
                    </li>
                    <li v-if="document.due !== null">
                      {{ $t('views.due_date') }}: {{ dueLabel(document.due) }}
                    </li>
                    <li>
                      {{ $t('last_modified') }}:
                      <time :datetime="toIso(document.updatedAt)">
                        {{ formatDateTime(document.updatedAt) }}
                      </time>
                    </li>
                  </ul>
                </article>
              </li>
            </ul>

            <p v-if="section.total > section.documents.length">
              {{
                $t('dashboard.showing_first', {
                  count: section.documents.length,
                  total: section.total
                })
              }}
            </p>
          </template>
        </section>
      </div>
    </article>
  </NuxtLayout>
</template>
