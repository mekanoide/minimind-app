import { randomUUID } from 'node:crypto'
import pkg from './package.json' with { type: 'json' }

/*
 * The navigation cache must not survive a deploy: the cached HTML points at
 * content-hashed chunks that the new build no longer serves (they 404 behind
 * the static host's HTML fallback), leaving the boot spinner on screen forever.
 * A per-build cache name forces every service worker to start from a clean
 * cache; the client plugin uses the same name to warm visited pages.
 */
const pwaPagesCacheName = `pages-${randomUUID().slice(0, 8)}`

/*
 * The app is local-first: cloud sync, sharing and accounts are optional. When
 * the Supabase credentials are absent the module still creates a client at
 * startup, so give it an unreachable placeholder instead of an empty URL/key
 * (which throws and prevents the app from mounting). The `.invalid` TLD never
 * resolves, so any attempted cloud request fails cleanly.
 */
const supabaseUrl = process.env.SUPABASE_URL?.trim()
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY?.trim()
const supabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-11-06',
  ssr: false,
  /* Fades the page between routes; the duration and the reduced-motion
     opt-out live in `app/assets/css/main.css`. */
  experimental: {
    viewTransition: true
  },
  devServer: {
    https: true
  },
  runtimeConfig: {
    public: {
      appVersion: pkg.version,
      pwaPagesCacheName,
      supabaseConfigured,
      /**
       * Public origin used to build share links, e.g. https://staging.minimind.es.
       * Set it per environment with NUXT_PUBLIC_APP_URL.
       */
      appUrl: ''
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
    '@nuxtjs/supabase',
    '@nuxt/test-utils/module'
  ],
  css: ['@/assets/css/main.css', 'katex/dist/katex.min.css'],
  app: {
    head: {
      title: 'Minimind | An easy backup for your brain',
      meta: [
        {
          name: 'viewport',
          content: 'width=device-width, initial-scale=1, interactive-widget=resizes-content'
        },
        // Deliberately no `text-scale` meta: with `scale`, the root font size
        // follows the OS/browser text scale and, since the whole shell sizes in
        // rem, a phone with enlarged system text inflates the entire interface.
        // Keep the legacy behaviour until the layouts are verified at 200%+.
        { name: 'robots', content: 'robots.txt' },
        { name: 'humans', content: 'humans.txt' },
        { property: 'og:site_name', content: 'Minimind' },
        {
          property: 'og:title',
          content: 'Minimind | An easy backup for your brain'
        },
        { property: 'og:type', content: 'website' },
        { property: 'og:locale', content: 'en_GB' },
        { property: 'og:image', content: 'https://minimind.es/og.png' },
        {
          property: 'og:description',
          content: 'Your ideas on any device. Offline-first. Your data is yours.'
        }
      ],
      link: [
        {
          // Static fallback: `useDynamicFavicon` repaints it with the active
          // context colour after hydration. The fill is a literal colour on
          // purpose — a favicon is an image document, where `currentColor`
          // has nothing to inherit and paints black.
          rel: 'icon',
          type: 'image/svg+xml',
          href: `data:image/svg+xml,<svg width="56" height="56" viewBox="0 0 56 56" xmlns="http://www.w3.org/2000/svg"><path fill="#ba0135" d="M0 18C0 13.5817 3.58172 10 8 10C12.4183 10 16 13.5817 16 18L21.6569 12.3431C23.1571 10.8429 25.192 10 27.3137 10H28C32.4183 10 36 13.5817 36 18L41.6569 12.3431C43.1571 10.8429 45.192 10 47.3137 10H48C52.4183 10 56 13.5817 56 18V38C56 42.4183 52.4183 46 48 46C43.5817 46 40 42.4183 40 38V23.4242C40 21.4225 37.5799 20.4201 36.1645 21.8355C36.0592 21.9408 36 22.0837 36 22.2327V34C36 38.4183 32.4183 42 28 42C23.5817 42 20 38.4183 20 34V23.4242C20 21.4225 17.5799 20.4201 16.1645 21.8355C16.0592 21.9408 16 22.0837 16 22.2327V30C16 34.4183 12.4183 38 8 38C3.58172 38 0 34.4183 0 30V18Z" /></svg>`
        },
        {
          rel: 'apple-touch-icon',
          href: '/icon-192x192.png'
        }
      ]
    }
  },
  /*
   * The manifest only exists in a production build: `pwa.devOptions.enabled` is
   * off, so the dev server does not generate or serve it and the SPA fallback
   * would answer `/manifest.webmanifest` with HTML. Keeping the link out of the
   * dev head avoids that constant manifest syntax error.
   */
  $production: {
    app: {
      head: {
        link: [
          {
            rel: 'manifest',
            href: '/manifest.webmanifest'
          }
        ]
      }
    }
  },
  icon: {
    // Offline-first: never ask the remote Iconify API for an icon. The iconoven
    // collection is installed from npm and every used icon is scanned into the
    // client bundle at build time; `provider: 'none'` disables any runtime fetch.
    provider: 'none',
    collections: ['iconoven'],
    clientBundle: {
      scan: {
        globInclude: ['**/*.{vue,jsx,tsx,ts,js,mjs,md,mdc,mdx,yml,yaml}'],
        // Iconoven is not in Iconify's built-in collection list, so tell the
        // scanner to recognise `i-iconoven-*` names explicitly.
        additionalCollections: ['iconoven']
      }
    }
  },
  fonts: {
    // Offline-first: only resolve fonts shipped with the app (font files in
    // `public/` or `app/assets/fonts/`). Never query Google Fonts, Fontsource,
    // jsDelivr or any other remote provider during dev or build.
    provider: 'local'
  },
  ui: {},
  vite: {
    // @supabase/ssr imports the CJS `cookie` package with named imports, which
    // Vite 8 does not interop in the browser. cookie-es is the ESM equivalent
    // with the same parse/serialize surface.
    resolve: {
      alias: {
        cookie: 'cookie-es'
      }
    },
    optimizeDeps: {
      // Vite 8 no longer pre-bundles dependencies discovered at runtime, and
      // serving them raw breaks CJS named exports. Declare the client deps
      // up front so the optimizer handles them.
      include: [
        '@supabase/ssr',
        '@supabase/supabase-js',
        '@tiptap/extension-code-block-lowlight',
        '@tiptap/extension-link',
        '@tiptap/extension-list',
        '@tiptap/extension-mathematics',
        '@tiptap/extension-typography',
        '@tiptap/markdown',
        '@tiptap/pm/model',
        '@tiptap/pm/state',
        '@tiptap/pm/view',
        '@tiptap/starter-kit',
        '@tiptap/vue-3',
        '@vue/devtools-core',
        '@vueuse/core',
        'cookie-es',
        'dexie',
        'highlight.js',
        'jszip',
        'katex',
        'lowlight',
        'marked',
        'vue-draggable-plus'
      ],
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
    strategies: 'generateSW',
    manifest: {
      name: 'Minimind',
      short_name: 'Minimind',
      description: 'Your ideas on any device. Offline-first. Your data is yours.',
      display: 'standalone',
      // The static colour of the installed window and its splash screen.
      // `useDynamicThemeColor` overrides it in the page once the active
      // space's palette has resolved; the manifest itself cannot change at
      // runtime.
      theme_color: '#18181b',
      background_color: '#18181b',
      orientation: 'natural',
      start_url: '/documents',
      scope: '/',
      icons: [
        {
          src: '/icon-192x192.png',
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any'
        },
        {
          src: '/icon-512x512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any'
        },
        {
          src: '/icon-maskable-192x192.png',
          sizes: '192x192',
          type: 'image/png',
          purpose: 'maskable'
        },
        {
          src: '/icon-maskable-512x512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable'
        }
      ]
    },
    client: {
      installPrompt: true,
      periodicSyncForUpdates: 20
    },
    workbox: {
      cleanupOutdatedCaches: true,
      clientsClaim: true,
      skipWaiting: true,
      // HTML is deliberately not precached: Workbox's precache route matches
      // navigation requests by URL and would serve an old app shell cache-first
      // after a deploy. Navigations go through the NetworkFirst route below so
      // every online entry shows the current build; the client keeps that cache
      // warm for offline launches.
      globPatterns: ['**/*.{js,css,png,svg,ico,woff,woff2}'],
      // These are public email templates, not app routes. The SPA route rename
      // maps all three to the same precache URL (`emails`), and Workbox rejects
      // the duplicate manifest, so the service worker never installs.
      globIgnores: ['**/emails/**'],
      // The Mermaid import() chunk is ~3 MB. Without a higher cap Workbox
      // refuses to precache it and diagrams break offline.
      maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      // @vite-pwa/nuxt defaults this to `/` when the key is missing, which
      // creates a cache-first NavigationRoute for an HTML entry we no longer
      // precache. `null` opts out; navigations fall through to runtimeCaching.
      navigateFallback: null,
      runtimeCaching: [
        {
          // Páginas y rutas: siempre red primero, caché solo como respaldo offline.
          // (El precache de assets con hash cubre JS, CSS, imágenes y fuentes.)
          urlPattern: ({ request }) => request.mode === 'navigate',
          handler: 'NetworkFirst',
          options: {
            // Scoped to this build: stale HTML from an older build must never
            // be used as the offline fallback.
            cacheName: pwaPagesCacheName,
            networkTimeoutSeconds: 5,
            expiration: {
              maxEntries: 50,
              maxAgeSeconds: 60 * 60 * 24 * 30 // 30 días
            }
          }
        },
        {
          // Imágenes
          urlPattern: /^https?.*\.(png|jpg|jpeg|svg|gif|webp|ico)$/,
          handler: 'CacheFirst',
          options: {
            cacheName: 'images-cache',
            expiration: {
              maxEntries: 50,
              maxAgeSeconds: 60 * 60 * 24 * 30 // 30 días
            }
          }
        },
        {
          // Fuentes
          urlPattern: /^https?.*\.(woff|woff2|ttf|otf)$/,
          handler: 'CacheFirst',
          options: {
            cacheName: 'fonts-cache',
            expiration: {
              maxEntries: 20,
              maxAgeSeconds: 60 * 60 * 24 * 365 // 1 año
            }
          }
        }
      ]
    },
    devOptions: {
      enabled: false,
      type: 'module'
    }
  },
  sourcemap: {
    server: true,
    client: true
  },
  devtools: {
    enabled: true
  },
  colorMode: {
    preference: 'system',
    fallback: 'dark',
    classSuffix: '',
    storageKey: 'nuxt-color-mode'
  },
  supabase: {
    url: supabaseConfigured ? supabaseUrl : 'https://supabase.invalid',
    key: supabaseConfigured ? supabaseAnonKey : 'offline',
    useSsrCookies: false,
    redirect: false
  },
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
      useCookie: false,
      alwaysRedirect: false,
      fallbackLocale: 'en-GB',
      redirectOn: 'root'
    }
  }
})
