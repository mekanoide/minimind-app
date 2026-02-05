export function useUsePersistentStorage() {
  const supported = 'storage' in navigator
  const isPersistentStorageSupported = ref<boolean>(false)

  async function requestPersistentStorage() {
    return await navigator.storage?.persist()
  }

  function checkPersistentStorage() {
    return navigator.storage && navigator.storage.persist
  }

  onMounted(() => {
    checkPersistentStorage()
  })

  const hasPersisted = await navigator.storage?.persisted()

  return {
    supported,
    isPersistentStorageSupported,
    requestPersistentStorage,
    hasPersisted
  }
}
