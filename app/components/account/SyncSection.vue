<script setup lang="ts">
import { isLapsedEntitlement } from '../../services/subscription'
import { billingErrorKey } from '../../utils/billing'

const { t, locale } = useI18n()
const route = useRoute()
const toast = useToast()
const { openConfirmation } = useConfirmation()
const { entitlement, status, hasSyncAccess, loading, loaded, error, refresh } = useSubscription()
const billing = useBilling()
const spaceSync = useSpaceContentSync()

const busy = ref<'checkout' | 'cancel' | 'reactivate' | 'refresh' | null>(null)
const actionError = ref<string | null>(null)

const checkoutReturn = computed(() => route.query.billing === 'success')
const awaitingConfirmation = computed(
  () => checkoutReturn.value && loaded.value && !hasSyncAccess.value
)
const isLapsed = computed(() => isLapsedEntitlement(entitlement.value))
const showLoadError = computed(() => !loading.value && !loaded.value && error.value !== null)
const showLoading = computed(() => !loaded.value && error.value === null)

const currentPeriodEnd = computed(() => formatDate(entitlement.value.currentPeriodEnd))

function formatDate(value: string | null): string | null {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(date)
}

async function refreshPending(): Promise<void> {
  if (busy.value) return
  busy.value = 'refresh'
  actionError.value = null
  try {
    await refresh()
    if (hasSyncAccess.value) {
      void spaceSync.syncAll({ announce: false })
    }
  } finally {
    busy.value = null
  }
}

onMounted(() => {
  if (checkoutReturn.value) void refreshPending()
})

function showActionError(cause: unknown, toastKey?: string): void {
  actionError.value = billingErrorKey(cause)
  toast.add({
    title: t(toastKey ?? actionError.value),
    ...(toastKey ? { description: t(actionError.value) } : {}),
    color: 'error',
    icon: 'i-iconoven-alert-circle'
  })
}

async function handleUpgrade(): Promise<void> {
  if (busy.value) return
  busy.value = 'checkout'
  actionError.value = null
  try {
    const { url } = await billing.startCheckout()
    window.location.assign(url)
  } catch (cause) {
    showActionError(cause)
  } finally {
    busy.value = null
  }
}

async function handleCancel(): Promise<void> {
  if (busy.value) return
  actionError.value = null

  const date = currentPeriodEnd.value
  const confirmed = await openConfirmation({
    title: t('billing.actions.cancel_confirm_title'),
    description: date
      ? t('billing.actions.cancel_confirm_description', { date })
      : t('billing.actions.cancel_confirm_description_unknown'),
    confirmMessage: t('billing.actions.cancel_confirm'),
    cancelMessage: t('cancel')
  })
  if (!confirmed) return

  busy.value = 'cancel'
  try {
    await billing.cancelSubscription()
    await refresh()
    toast.add({
      title: t('billing.actions.cancel_success'),
      icon: 'i-iconoven-check'
    })
  } catch (cause) {
    showActionError(cause, 'billing.toasts.cancel_failed')
  } finally {
    busy.value = null
  }
}

async function handleReactivate(): Promise<void> {
  if (busy.value) return
  busy.value = 'reactivate'
  actionError.value = null
  try {
    await billing.reactivateSubscription()
    await refresh()
    toast.add({
      title: t('billing.actions.reactivate_success'),
      icon: 'i-iconoven-check'
    })
  } catch (cause) {
    showActionError(cause, 'billing.toasts.reactivate_failed')
  } finally {
    busy.value = null
  }
}
</script>

<template>
  <div id="minimind-sync" class="space-y-3">
    <div
      v-if="showLoading"
      class="flex items-center gap-3 text-muted"
      role="status"
      aria-live="polite"
    >
      <UIcon name="i-iconoven-spinner" class="animate-spin text-xl" aria-hidden="true" />
      <span>{{ t('billing.loading') }}</span>
    </div>

    <div v-else-if="showLoadError" class="space-y-3" role="alert">
      <p class="text-sm text-error">{{ t('billing.errors.load_failed') }}</p>
      <UButton
        size="lg"
        variant="outline"
        color="neutral"
        icon="i-iconoven-refresh"
        :loading="busy === 'refresh'"
        :label="t('billing.refresh')"
        @click="refreshPending"
      />
    </div>

    <template v-else>
      <p v-if="error" role="alert" class="text-sm text-error">
        {{ t('billing.errors.load_failed') }}
      </p>
      <p v-if="actionError" role="alert" class="text-sm text-error">
        {{ t(actionError) }}
      </p>

      <div
        v-if="awaitingConfirmation"
        class="space-y-3 rounded-xl bg-elevated/80 p-4"
        role="status"
        aria-live="polite"
      >
        <p class="font-bold">{{ t('billing.pending_title') }}</p>
        <p class="text-toned">{{ t('billing.pending_description') }}</p>
        <UButton
          size="lg"
          variant="outline"
          color="neutral"
          icon="i-iconoven-refresh"
          :loading="busy === 'refresh'"
          :disabled="busy !== null"
          :label="t('billing.refresh')"
          @click="refreshPending"
        />
      </div>

      <div v-else-if="status === 'grandfathered'" class="space-y-2">
        <p class="font-bold">{{ t('billing.states.grandfathered_title') }}</p>
        <p class="text-toned">{{ t('billing.states.grandfathered_description') }}</p>
      </div>

      <div v-else-if="status === 'active'" class="space-y-3">
        <p class="font-bold">{{ t('billing.states.active_title') }}</p>
        <p class="text-toned">
          {{
            currentPeriodEnd
              ? t('billing.states.active_renews', { date: currentPeriodEnd })
              : t('billing.states.active_renews_unknown')
          }}
        </p>
        <UButton
          size="lg"
          variant="outline"
          color="neutral"
          :loading="busy === 'cancel'"
          :disabled="busy !== null"
          :label="t('billing.actions.cancel')"
          @click="handleCancel"
        />
      </div>

      <div v-else-if="status === 'cancel_scheduled'" class="space-y-3">
        <p class="font-bold">{{ t('billing.states.cancel_title') }}</p>
        <p class="text-toned">
          {{
            currentPeriodEnd
              ? t('billing.states.cancel_description', { date: currentPeriodEnd })
              : t('billing.states.cancel_description_unknown')
          }}
        </p>
        <UButton
          size="lg"
          :loading="busy === 'reactivate'"
          :disabled="busy !== null"
          :label="t('billing.actions.reactivate')"
          @click="handleReactivate"
        />
      </div>

      <div v-else-if="status === 'past_due'" class="space-y-3">
        <p class="font-bold text-warning">{{ t('billing.states.past_due_title') }}</p>
        <p class="text-toned">{{ t('billing.states.past_due_description') }}</p>
        <UButton
          size="lg"
          variant="outline"
          color="neutral"
          to="mailto:hello@minimind.es"
          :label="t('billing.states.past_due_support')"
        />
      </div>

      <div v-else class="space-y-3">
        <template v-if="isLapsed">
          <p class="font-bold">{{ t('billing.states.lapsed_title') }}</p>
          <p class="text-toned">{{ t('billing.states.lapsed_description') }}</p>
        </template>
        <template v-else>
          <p class="font-bold">{{ t('billing.states.free_title') }}</p>
          <p class="text-toned">{{ t('billing.states.free_description') }}</p>
        </template>
        <p class="font-bold">
          {{ t('billing.price') }}
          <span class="font-normal text-muted">{{ t('billing.price_note') }}</span>
        </p>
        <UButton
          size="lg"
          color="primary"
          :loading="busy === 'checkout'"
          :disabled="busy !== null"
          :label="isLapsed ? t('billing.resubscribe') : t('billing.upgrade')"
          @click="handleUpgrade"
        />
      </div>
    </template>
  </div>
</template>
