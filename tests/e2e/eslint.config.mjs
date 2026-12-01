import playwright from 'eslint-plugin-playwright'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  {
    ignores: ['node_modules/**', 'test-results/**', 'playwright-report/**'],
  },
  {
    files: ['**/*.ts'],
    extends: [...tseslint.configs.recommended, playwright.configs['flat/recommended']],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/no-unnecessary-type-assertion': 'error',
      '@typescript-eslint/require-await': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
    },
  },
  {
    // The picker needs an API key, so it skips itself when one is absent. That is the
    // intended behaviour, not a forgotten skip.
    files: ['tests/experience-picker.spec.ts'],
    rules: { 'playwright/no-skipped-test': 'off' },
  },
  {
    // Assertions live in specs. Page objects, actions and fixtures hold none.
    files: ['pages/**/*.ts', 'actions/**/*.ts', 'fixtures/**/*.ts'],
    rules: {
      // These files are not tests. Branching on an optional argument is ordinary code
      // here, and the rule exists to keep branching out of test bodies.
      'playwright/no-conditional-in-test': 'off',
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.name='expect']",
          message: 'Assertions belong in specs, not in page objects, actions or fixtures.',
        },
      ],
    },
  },
)
