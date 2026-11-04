<script setup lang="ts">
import type { TabsItem } from '@nuxt/ui'
import type {
  SharingLinkView,
  SharingMemberView,
  SharingRequestView,
  SharingRole
} from '../../types/sharing'

const props = defineProps<{
  spaceName: string
  role: SharingRole
  members: SharingMemberView[]
  requests: SharingRequestView[]
  activeLink: SharingLinkView | null
  pastLinks: SharingLinkView[]
  isOffline: boolean
}>()

const open = defineModel<boolean>()

const emit = defineEmits<{
  (event: 'approve', requestId: string): void
  (event: 'reject', requestId: string): void
  (event: 'remove', membershipId: string): void
  (event: 'leave', membershipId: string): void
  (event: 'update-alias', membershipId: string, alias: string): void
  (event: 'create-link'): void
  (event: 'revoke-link'): void
  (event: 'rotate-link'): void
  (event: 'rotate-key'): void
  (event: 'delete-space'): void
}>()

const { t } = useI18n()

const isOwner = computed(() => props.role === 'owner')
const pending = computed(() =>
  props.requests.filter((request) => request.status === 'pending')
)
const approved = computed(() =>
  props.requests.filter((request) => request.status === 'approved')
)
const tabs = computed<TabsItem[]>(() => [
  { label: t('sharing.tabs.members'), slot: 'members' },
  ...(isOwner.value
    ? [
        { label: t('sharing.tabs.requests'), slot: 'requests' },
        { label: t('sharing.tabs.links'), slot: 'links' }
      ]
    : [])
])
const isDeleteOpen = ref(false)
</script>

<template>
  <ResponsiveDialog
    v-model="open"
    :title="t('sharing.title', { space: spaceName })"
  >
    <UTabs
      :key="role"
      :items="tabs"
      variant="link"
      size="xl"
      :ui="{ trigger: 'grow' }"
      class="w-full"
    >
      <template #members>
        <ShareMembersTab
          :members="members"
          :is-owner="isOwner"
          :offline="isOffline"
          @remove="emit('remove', $event)"
          @leave="emit('leave', $event)"
          @update-alias="(membershipId, alias) => emit('update-alias', membershipId, alias)"
        />
      </template>

      <template #requests>
        <ShareRequestsTab
          :pending="pending"
          :approved="approved"
          :offline="isOffline"
          @approve="emit('approve', $event)"
          @reject="emit('reject', $event)"
        />
      </template>

      <template #links>
        <ShareLinksTab
          :active-link="activeLink"
          :past-links="pastLinks"
          :is-offline="isOffline"
          @create="emit('create-link')"
          @rotate="emit('rotate-link')"
          @revoke="emit('revoke-link')"
          @rotate-key="emit('rotate-key')"
          @delete-space="isDeleteOpen = true"
        />
      </template>
    </UTabs>

    <ShareDeleteSpaceDialog
      v-model="isDeleteOpen"
      :space-name="spaceName"
      :member-count="members.length"
      :offline="isOffline"
      @confirm="emit('delete-space')"
    />
  </ResponsiveDialog>
</template>
