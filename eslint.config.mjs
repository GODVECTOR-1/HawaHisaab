import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import tseslint from 'typescript-eslint'

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  { files: ['**/*.{ts,tsx,mts}'], extends: [tseslint.configs.strict] },
  // eslint-config-next already registers the jsx-a11y plugin (with a few rules); turn on its full recommended set.
  { rules: jsxA11y.flatConfigs.recommended.rules },
  // Size and complexity limits keep components and helpers readable. Tests are exempt: a describe block is one function.
  {
    files: ['app/**', 'components/**', 'lib/**', 'scripts/**'],
    rules: {
      'max-lines-per-function': ['error', { max: 150, skipBlankLines: true, skipComments: true }],
      // Every default value and ?? counts as a branch, so a props-with-defaults function scores ~20 on its own.
      complexity: ['error', 25],
      'max-depth': ['error', 4],
      'max-params': ['error', 6],
      'max-nested-callbacks': ['error', 4],
    },
  },
  globalIgnores(['.next/**', 'out/**', 'build/**', 'coverage/**', 'next-env.d.ts', 'docs/**', '.gstack/**']),
])
