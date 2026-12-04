// Shared ESLint flat config for every workspace.
// Workspaces have no config of their own: ESLint finds this file by walking up from each linted file.
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig([
  globalIgnores([
    '**/node_modules/',
    '**/dist/',
    '**/cdk.out/',
    '**/coverage/',
    'app/web/src/gql/',
    'app/api/src/generated/',
    'design/',
  ]),

  // TypeScript everywhere: type-aware rules (e.g. no-floating-promises, which matters on Lambda).
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },

  // Plain JS config files: no type information.
  {
    files: ['**/*.{js,mjs,cjs}'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },

  // Web: browser + React rules.
  {
    files: ['app/web/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
    languageOptions: { globals: globals.browser },
  },

  // API and infrastructure: Node.
  {
    files: ['app/api/**/*.ts', 'app/infra/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
]);
