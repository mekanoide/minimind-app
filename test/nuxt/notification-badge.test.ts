import { describe, expect, it } from 'vite-plus/test'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import AppNotificationBadge from '../../app/components/app/NotificationBadge.vue'

describe('AppNotificationBadge', () => {
  it('renders nothing when there are no notifications', async () => {
    const wrapper = await mountSuspended(AppNotificationBadge, {
      props: { count: 0 }
    })

    expect(wrapper.find('[data-slot="base"]').exists()).toBe(false)

    wrapper.unmount()
  })

  it('shows the counter and caps it at 99+', async () => {
    const single = await mountSuspended(AppNotificationBadge, {
      props: { count: 3 }
    })
    expect(single.text()).toBe('3')
    expect(single.find('[aria-hidden="true"]').exists()).toBe(true)
    single.unmount()

    const many = await mountSuspended(AppNotificationBadge, {
      props: { count: 120 }
    })
    expect(many.text()).toBe('99+')
    many.unmount()
  })
})
