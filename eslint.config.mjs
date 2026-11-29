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
  globalIgnores(['.next/**', 'out/**', 'build/**', 'coverage/**', 'next-env.d.ts', 'docs/**', '.gstack/**']),
])
