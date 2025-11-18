export function normalizeUrl(input: string): string | undefined {
  if (!input) {
    return
  }

  let potentialUrl = input.trim()

  if (!/^(?:f|ht)tps?:\/\//.test(potentialUrl)) {
    potentialUrl = 'https://' + potentialUrl
  }

  try {
    const urlObject = new URL(potentialUrl)

    if (!urlObject.hostname.includes('.')) {
      return
    }
    return urlObject.href
  } catch (error) {
    console.error(error)
  }
}

/**
 * Generates a link preview by calling our Nuxt API.
 *
 * @param url - The URL to generate a preview for.
 *
 * @remarks
 * If the URL is invalid (no http/https) or if the API call fails, the preview
 * is set to `null`.
 */
export async function generatePreview(url: string): Promise<{
  url: string
  title: string
  description: string
  imageUrl?: string
} | null> {
  const validUrl = normalizeUrl(url)
  console.log('URL', validUrl)

  if (!validUrl) {
    return null
  }

  try {
    // Llamamos a nuestra API de Nuxt
    const data = await $fetch('/api/preview-link', {
      params: { url: validUrl }
    })

    if (!data) return null

    return data
  } catch (error) {
    console.error(error)
    return null
  }
}
