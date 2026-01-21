import pkg from './package.json'

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-11-06',
  devServer: {
    https: true
  },
  runtimeConfig: {
    public: {
      appVersion: pkg.version
    }
  },
  routeRules: {
    '/api/**': { ssr: true, cors: true },
    '/notes': { ssr: false },
    '/tasks': { ssr: false },
    '/links': { ssr: false },
    '/lists': { ssr: false },
    '/**': { ssr: false }
  },
  css: ['@/assets/css/main.css'],
  app: {
    head: {
      title: 'Minimind',
      meta: [
        {
          name: 'viewport',
          content:
            'width=device-width, initial-scale=1, interactive-widget=resizes-content'
        },
        { name: 'robots', content: 'none' },
        { property: 'og:site_name', content: 'Minimind' },
        { property: 'og:title', content: 'minimind' },
        { property: 'og:type', content: 'website' },
        { property: 'og:locale', content: 'en_EN' },
        { property: 'og:image', content: '/og.png' },
        { property: 'og:description', content: '' }
      ],
      link: [
        {
          rel: 'icon',
          type: 'image/svg',
          href: `data:image/svg+xml,<svg width="56" height="56" viewBox="0 0 56 56" xmlns="http://www.w3.org/2000/svg"><path fill="currentColor" d="M0 18C0 13.5817 3.58172 10 8 10C12.4183 10 16 13.5817 16 18L21.6569 12.3431C23.1571 10.8429 25.192 10 27.3137 10H28C32.4183 10 36 13.5817 36 18L41.6569 12.3431C43.1571 10.8429 45.192 10 47.3137 10H48C52.4183 10 56 13.5817 56 18V38C56 42.4183 52.4183 46 48 46C43.5817 46 40 42.4183 40 38V23.4242C40 21.4225 37.5799 20.4201 36.1645 21.8355C36.0592 21.9408 36 22.0837 36 22.2327V34C36 38.4183 32.4183 42 28 42C23.5817 42 20 38.4183 20 34V23.4242C20 21.4225 17.5799 20.4201 16.1645 21.8355C16.0592 21.9408 16 22.0837 16 22.2327V30C16 34.4183 12.4183 38 8 38C3.58172 38 0 34.4183 0 30V18Z" /></svg>`
        },
        {
          rel: 'manifest',
          href: '/manifest.webmanifest'
        },
        {
          rel: 'apple-touch-icon',
          href: '/icon-192x192.png'
        }
      ]
    }
  },
  modules: [
    '@nuxt/ui',
    '@vueuse/nuxt',
    '@nuxt/fonts',
    '@nuxtjs/i18n',
    '@pinia/nuxt',
    '@nuxtjs/color-mode',
    '@vite-pwa/nuxt',
    '@nuxt/eslint',
    '@nuxt/image',
    '@nuxtjs/supabase',
    '@nuxt/test-utils/module'
  ],
  vite: {
    optimizeDeps: {
      include: ['cookie'],
      exclude: []
    },
    ssr: {
      noExternal: ['cookie']
    }
  },
  build: {
    transpile: ['cookie']
  },
  pwa: {
    registerType: 'autoUpdate',
    manifest: {
      name: 'Minimind',
      short_name: 'Minimind',
      description: 'A tiny backup for your brain.',
      theme_color: '#18181b',
      display: 'standalone',
      background_color: '#18181b',
      orientation: 'any',
      scope: '/',
      start_url: '/',
      icons: [
        {
          src: '/icon-192x192.png',
          sizes: '192x192',
          type: 'image/png',
          purpose: ['any', 'maskable']
        },
        {
          src: '/icon-512x512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: ['any', 'maskable']
        }
      ]
    },
    client: {
      installPrompt: true,
      periodicSyncForUpdates: 20
    },
    workbox: {
      skipWaiting: true,
      clientsClaim: true,
      cleanupOutdatedCaches: true,
      navigateFallback: '/',
      navigateFallbackDenylist: [/^\/api\//],
      globPatterns: ['**/*.{js,css,html,png,jpg,jpeg,svg,webp,woff2}'],
      runtimeCaching: [
        // For pages
        {
          urlPattern: ({ request, url }) =>
            request.mode === 'navigate' && !url.pathname.startsWith('/api/'),
          handler: 'NetworkFirst',
          options: {
            cacheName: 'pages-cache',
            expiration: {
              maxEntries: 10,
              maxAgeSeconds: 60 * 60 * 24 * 7 // 7 days
            }
          }
        },
        // For API
        {
          urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
          handler: 'NetworkFirst',
          options: {
            cacheName: 'api-cache',
            expiration: {
              maxEntries: 50,
              maxAgeSeconds: 60 * 5 // 5 minutes
            },
            networkTimeoutSeconds: 10
          }
        },
        // For static assets
        {
          urlPattern: ({ request }) =>
            request.destination === 'image' || request.destination === 'font',
          handler: 'CacheFirst',
          options: {
            cacheName: 'static-assets',
            expiration: {
              maxEntries: 100,
              maxAgeSeconds: 60 * 60 * 24 * 30 // 30 days
            }
          }
        }
      ]
    },
    devOptions: {
      enabled: true,
      type: 'module'
    }
  },
  sourcemap: {
    server: true,
    client: true
  },
  devtools: {
    enabled: true,
    timeline: {
      enabled: true
    },
    componentInspector: true
  },
  colorMode: {
    preference: 'system',
    fallback: 'dark',
    classSuffix: '',
    storageKey: 'nuxt-color-mode'
  },
  supabase: {
    url: process.env.SUPABASE_URL,
    key: process.env.SUPABASE_ANON_KEY,
    useSsrCookies: false,
    redirect: false
  },
  ui: {},
  i18n: {
    locales: [
      {
        code: 'en-GB',
        iso: 'en-GB',
        name: 'English',
        file: 'en-GB.yaml'
      },
      {
        code: 'es-ES',
        iso: 'es-ES',
        name: 'Español',
        file: 'es-ES.yaml'
      }
    ],
    langDir: 'locales',
    strategy: 'no_prefix',
    defaultLocale: 'en-GB',
    detectBrowserLanguage: {
      useCookie: true,
      cookieKey: 'i18n',
      alwaysRedirect: false,
      fallbackLocale: 'en-GB',
      redirectOn: 'root'
    }
  }
})
