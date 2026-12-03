// ESLint flat config for the Node.js (ESM) backend.
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/', 'eval/reports/'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-console': 'off',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'prefer-const': 'error',
      'no-var': 'error',
      'object-shorthand': 'warn',
      'no-implicit-coercion': ['warn', { allow: ['!!'] }],
      'no-return-await': 'off',
      'require-await': 'off',
    },
  },
  {
    files: ['test/**/*.js'],
    rules: { 'no-unused-vars': 'off' },
  },
];
