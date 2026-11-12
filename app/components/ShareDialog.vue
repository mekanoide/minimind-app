<script setup lang="ts">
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
  loading?: boolean
  error?: string | null
  /* Delete opens the dialog straight into the danger section. */
  dangerOpen?: boolean
}>()

const open = defineModel<boolean>()

const emit = defineEmits<{
  approve: [requestId: string]
  reject: [requestId: string]
  remove: [membershipId: string]
  leave: [membershipId: string]
  'update-alias': [membershipId: string, alias: string]
  'create-link': []
  'revoke-link': []
  'rotate-link': []
  'rotate-key': []
  'delete-space': []
}>()

const { t } = useI18n()

const isOwner = computed(() => props.role === 'owner')
const pending = computed(() =>
  props.requests.filter((request) => request.status === 'pending')
)
const approved = computed(() =>
  props.requests.filter((request) => request.status === 'approved')
)
const hasMembers = computed(() => props.members.length > 1)
const hasRequests = computed(() => props.requests.length > 0)
const onlyYou = computed(
  () => props.members.length <= 1 && props.requests.length === 0
)
const isDeleteOpen = ref(false)
</script>

<template>
  <ResponsiveDialog
    v-model="open"
    :title="t('sharing.title', { space: spaceName })"
  >
    <div
      v-if="loading"
      class="flex items-center justify-center gap-3 py-10 text-muted"
    >
      <UIcon name="i-mingcute-loading-line" class="animate-spin text-2xl" />
      <span>{{ t('sharing.loading') }}</span>
    </div>
    <p v-else-if="error" class="text-sm text-error">
      {{ t(`sharing.errors.${error}`) }}
    </p>
    <section v-else class="space-y-6 max-h-[75dvh] overflow-y-auto pr-1">
      <ShareLinkCard
        v-if="isOwner"
        :active-link="activeLink"
        :past-links="pastLinks"
        :is-offline="isOffline"
        @create="emit('create-link')"
        @rotate="emit('rotate-link')"
        @revoke="emit('revoke-link')"
      />

      <p v-if="isOwner && onlyYou" class="text-sm text-muted">
        {{ t('sharing.members.only_you') }}
      </p>

      <section v-if="!isOwner || hasMembers" class="space-y-3">
        <h3 class="text-base font-bold">{{ t('sharing.tabs.members') }}</h3>
        <ShareMembersTab
          :members="members"
          :is-owner="isOwner"
          :offline="isOffline"
          @remove="emit('remove', $event)"
          @leave="emit('leave', $event)"
          @update-alias="(membershipId, alias) => emit('update-alias', membershipId, alias)"
        />
      </section>

      <section v-if="isOwner && hasRequests" class="space-y-3">
        <h3 class="text-base font-bold">{{ t('sharing.tabs.requests') }}</h3>
        <ShareRequestsTab
          :pending="pending"
          :approved="approved"
          :offline="isOffline"
          @approve="emit('approve', $event)"
          @reject="emit('reject', $event)"
        />
      </section>

      <ShareDangerSection
        v-if="isOwner && (!onlyYou || dangerOpen)"
        :is-offline="isOffline"
        :open="dangerOpen"
        @rotate-key="emit('rotate-key')"
        @delete-space="isDeleteOpen = true"
      />
    </section>

    <footer class="flex justify-end pt-4">
      <UButton
        variant="outline"
        color="neutral"
        size="xl"
        icon="i-mingcute-close-line"
        :label="t('close')"
        @click="open = false"
      />
    </footer>

    <ShareDeleteSpaceDialog
      v-model="isDeleteOpen"
      :space-name="spaceName"
      :member-count="members.length"
      :offline="isOffline"
      @confirm="emit('delete-space')"
    />
  </ResponsiveDialog>
</template>
