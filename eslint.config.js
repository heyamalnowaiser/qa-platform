import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', 'e2e/generated/**', 'e2e/parity/**', 'e2e/android/generated/**', 'e2e/android/out/**', 'e2e/ios/generated/**', 'e2e/ios/out/**', 'e2e/ios/done/**', 'e2e/ios/wda/**', 'e2e/.results/**', 'benchmark/held-out/.out/**', 'playwright-report/**', 'test-results/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'off',
      eqeqeq: 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'no-eval': 'error',
      'no-implied-eval': 'error',
    },
  },
  {
    files: ['scripts/**/*.mjs', 'benchmark/**/*.mjs', 'apps/local/*.mjs', 'e2e/**/*.mjs', 'e2e/**/*.ts'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly', URL: 'readonly', Buffer: 'readonly', fetch: 'readonly', AbortSignal: 'readonly', setTimeout: 'readonly', window: 'readonly', document: 'readonly' } },
    rules: { 'no-console': 'off' },
  },
);
