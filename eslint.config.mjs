import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    // Checkouts of other branches, which Claude Code makes inside the repo
    '.claude/worktrees/**',
  ]),
  {
    // Plain CommonJS Node scripts (run directly via `node`, not bundled by
    // Next.js) - require() is the correct import style here, not an issue
    // the TS-oriented no-require-imports rule should flag.
    files: ['scripts/**/*.js'],
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  {
    // Allow an intentionally-unused function argument (e.g. a route
    // handler's `request` param required by Next.js's signature but not
    // read by the handler body) when explicitly marked with a `_` prefix.
    rules: {
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // Importing image-optimizer statically makes every route that reaches the
    // content sync module load sharp and its native binary. Use import().
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/*.test.{ts,tsx}', 'src/lib/image-optimizer.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/image-optimizer', 'sharp'],
              message: 'Load image-optimizer with `await import()` so only photo runs load sharp.',
            },
          ],
        },
      ],
    },
  },
]);

export default eslintConfig;
