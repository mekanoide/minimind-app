import type { JoinInvitationStatus } from '../../types/join'

export const useJoinStore = defineStore('join', () => {
  const invitationStatus = ref<JoinInvitationStatus | null>(null)

  function setInvitationStatus(status: JoinInvitationStatus | null) {
    invitationStatus.value = status
  }

  return { invitationStatus, setInvitationStatus }
})
