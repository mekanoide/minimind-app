export default defineNuxtPlugin(async () => {
  // Persist storage if supported
  if ('storage' in navigator && 'persist' in navigator.storage) {
    const isPersisted = await navigator.storage.persist()
    console.log(`📦 Storage persisted: ${isPersisted}`)

    if (!isPersisted) {
      console.warn('⚠️ Storage might be cleared by browser')
    }

    // Show storage usage
    if ('estimate' in navigator.storage) {
      const estimate = await navigator.storage.estimate()
      const percentUsed = ((estimate.usage || 0) / (estimate.quota || 1)) * 100
      console.log(`💾 Storage used: ${percentUsed.toFixed(2)}%`)
    }
  }
})
