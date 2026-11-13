import type { TestProjectInlineConfiguration } from 'vite-plus'
import { defineConfig } from 'vite-plus'
import { defineVitestProject } from '@nuxt/test-utils/config'

export default defineConfig({
  fmt: {
    semi: false,
    singleQuote: true,
    trailingComma: 'none',
    printWidth: 100,
    tabWidth: 2,
    bracketSpacing: true,
    arrowParens: 'always',
    endOfLine: 'lf',
    insertFinalNewline: true,
    vueIndentScriptAndStyle: false,
    sortPackageJson: false,
    ignorePatterns: ['.nuxt/**', '.output/**', 'playwright-report/**', '.omo/**'],
  },
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['test/unit/*.{test,spec}.ts'],
          environment: 'node',
        },
      },
      // `defineVitestProject` is typed by the vitest copy that
      // `@nuxt/test-utils` resolves, which is not the one Vite+ ships, so the
      // two project types differ only in private field identity. Same version
      // at runtime: the cast only bridges the type identities.
      (await defineVitestProject({
        test: {
          name: 'nuxt',
          include: ['test/nuxt/*.{test,spec}.ts'],
          environment: 'nuxt',
          setupFiles: ['fake-indexeddb/auto'],
        },
      })) as unknown as TestProjectInlineConfiguration,
    ],
  },
})
