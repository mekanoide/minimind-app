import { load } from 'cheerio'
import type { LinkPreview } from '@@/types/link'

export default defineEventHandler(
  async (event): Promise<LinkPreview | null> => {
    const { url } = getQuery(event)

    if (!url || typeof url !== 'string') {
      throw createError({
        statusCode: 400,
        statusMessage: 'Missing url'
      })
    }
    try {
      const html = await $fetch<string>(url, {
        method: 'GET',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/58.0.3029.110 Safari/537.3',
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,image/apng,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9,es;q=0.8', // Puedes poner 'es-ES,es' primero
          'Accept-Encoding': 'gzip, deflate, br',
          Connection: 'keep-alive'
        }
      })
      /* const $ = await fromURL(url) */
      const $ = load(html)

      function getMetaTag(name: string) {
        return (
          $(`meta[name="${name}"]`).attr('content') ||
          $(`meta[property="og:${name}"]`).attr('content')
        )
      }

      const title = $('title').text() || url
      const description = getMetaTag('description')
      const imageUrl = getMetaTag('image')

      return {
        url,
        title: title?.trim() ?? url,
        description: description?.trim() ?? '',
        imageUrl: imageUrl ?? ''
      }
    } catch (error) {
      console.error(error)
      return null
    }
  }
)
