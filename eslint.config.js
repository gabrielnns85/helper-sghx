import js from '@eslint/js';
import globals from 'globals';

// Só erros prováveis (recommended). Sem regras de estilo: o código existente
// segue o próprio padrão e lint não deve brigar com ele.
export default [
  {
    ignores: ['node_modules/**', 'dist/**', 'coverage/**', 'legacy/**', '.chrome/**'],
  },
  js.configs.recommended,
  {
    // `const { x, ...resto } = obj` usa `x` só para deixá-lo de fora de `resto`.
    rules: { 'no-unused-vars': ['error', { ignoreRestSiblings: true }] },
  },
  {
    files: ['src/**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.webextensions },
    },
  },
  {
    files: ['scripts/**/*.mjs', 'vitest.config.js', 'eslint.config.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.node,
    },
  },
  {
    // Testes rodam no jsdom (browser) ou em Node puro (// @vitest-environment node).
    files: ['tests/**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.node, ...globals.browser },
    },
  },
];
