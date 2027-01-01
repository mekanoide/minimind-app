import { describe, expect, it } from 'vite-plus/test'
import { ref } from 'vue'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import HomeActivityItem from '../../app/components/home/ActivityItem.vue'
import { buildHomeItem } from '../../app/utils/home-item'
import type { Space } from '../../types/v6'
import type { SharedSpaceNotification } from '../../app/utils/dashboard'

mockNuxtImport('useI18n', () => () => ({
  t: (key: string, params?: Record<string, unknown>) => {
    if (typeof key !== 'string') throw new SyntaxError('Invalid arguments')
    for (const value of Object.values(params ?? {})) {
      if (typeof value !== 'string' && typeof value !== 'number')
        throw new SyntaxError('Invalid arguments')
    }
    return key
  },
  locale: ref('en-GB')
}))

const CONTEXT = { now: Date.parse('2026-01-15T12:00:00'), locale: 'en-GB' }

function makeSpace(overrides: Partial<Space> = {}): Space {
  return {
    id: 'space-1',
    name: 'Team',
    color: '01',
    isDefault: false,
    position: 0,
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
    syncedAt: null,
    ...overrides
  }
}

const stubs = {
  NuxtTime: true,
  UIcon: { props: ['name'], template: '<i :data-icon="name" />' },
  UButton: {
    props: ['label'],
    emits: ['click'],
    template: '<button type="button" @click="$emit(\'click\')">{{ label }}</button>'
  }
}

describe('HomeActivityItem', () => {
  it('renders translated row content and emits review for a join request', async () => {
    const space = makeSpace()
    const notification: SharedSpaceNotification = {
      id: 'request:space-1',
      kind: 'request',
      space,
      count: 2
    }
    const row = buildHomeItem(
      { kind: 'notification', notification },
      CONTEXT
    )
    const wrapper = await mountSuspended(HomeActivityItem, {
      props: { row },
      global: { stubs }
    })

    expect(wrapper.text()).toContain('Team')
    expect(wrapper.text()).toContain('dashboard.pending_requests')
    await wrapper.find('button').trigger('click')
    expect(wrapper.emitted('review')).toEqual([[space]])

    wrapper.unmount()
  })

  it('emits dismissInvitation for a rejected invitation', async () => {
    const row = buildHomeItem(
      {
        kind: 'notification',
        notification: { id: 'invitation', kind: 'invitation', status: 'rejected' }
      },
      CONTEXT
    )
    const wrapper = await mountSuspended(HomeActivityItem, {
      props: { row },
      global: { stubs }
    })

    expect(wrapper.text()).toContain('dashboard.invitation_rejected')
    await wrapper.find('button').trigger('click')
    expect(wrapper.emitted('dismissInvitation')).toHaveLength(1)

    wrapper.unmount()
  })

  it('renders content names with the quiet title style', async () => {
    const row = buildHomeItem(
      {
        kind: 'deadline',
        document: {
          id: 'doc-1',
          spaceId: 'space-1',
          type: 'task',
          title: '',
          excerpt: 'A short content name',
          status: 'todo',
          due: Date.parse('2026-01-16T12:00:00'),
          priority: false,
          position: null,
          favourite: false,
          labels: [],
          createdAt: 1,
          updatedAt: 2,
          deletedAt: null,
          syncedAt: null
        }
      },
      CONTEXT
    )
    const wrapper = await mountSuspended(HomeActivityItem, {
      props: { row },
      global: { stubs }
    })

    expect(wrapper.text()).toContain('A short content name')
    expect(wrapper.find('.line-clamp-2').classes()).toContain('text-toned')
    expect(wrapper.find('.line-clamp-2').classes()).toContain('font-normal')

    wrapper.unmount()
  })
})
