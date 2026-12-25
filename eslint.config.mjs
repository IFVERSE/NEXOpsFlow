import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['.next/**', '.agents/**', '.browser-check/**', 'next-env.d.ts', 'playwright-report/**', 'test-results/**'] },
  {
    files: ['**/*.mjs'],
    ...eslint.configs.recommended,
    languageOptions: {
      globals: Object.fromEntries([
        'process', 'console', 'Buffer', 'URL', 'URLSearchParams', 'crypto', 'fetch', 'AbortSignal',
        'setTimeout', 'clearTimeout', 'structuredClone', 'document',
      ].map((name) => [name, 'readonly'])),
    },
  },
  {
    files: ['scripts/perf-lab.mjs', 'tests/e2e/interaction.spec.mjs'],
    languageOptions: {
      globals: {
        window: 'readonly', performance: 'readonly', PerformanceObserver: 'readonly', MutationObserver: 'readonly',
        requestAnimationFrame: 'readonly', getComputedStyle: 'readonly',
      },
    },
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    extends: [eslint.configs.recommended, ...tseslint.configs.recommended],
    rules: { 'no-empty': ['error', { allowEmptyCatch: true }] },
  },
);
