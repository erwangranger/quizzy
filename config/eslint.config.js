// ESLint flat config. Lives in config/ next to the other tool configs, so the
// lint script passes it explicitly with --config (see package.json).
//
// Scope: correctness and Vue SFC rules only. Formatting is owned by Prettier;
// eslint-config-prettier last turns off every stylistic rule that could fight it.
import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import pluginVue from 'eslint-plugin-vue'
import prettier from 'eslint-config-prettier'

export default tseslint.config(
  {
    // Generated output and tool caches. Source trees are linted in full.
    ignores: ['dist', 'dev-dist', 'coverage', 'test-results', 'playwright-report'],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  pluginVue.configs['flat/recommended'],
  {
    // Underscore-prefixed names are deliberately unused (e.g. a callback
    // parameter kept for signature shape).
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    // SFC <script lang="ts"> blocks are parsed by the TypeScript parser.
    files: ['**/*.vue'],
    languageOptions: {
      parserOptions: { parser: tseslint.parser },
    },
    rules: {
      // Scoped out: the app's single-word component names (About, Intro,
      // Questions, Starter, Tagline) are the project's naming. Renaming them
      // is a separate change that touches every import and test.
      'vue/multi-word-component-names': 'off',
    },
  },
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
  },
  prettier,
)
