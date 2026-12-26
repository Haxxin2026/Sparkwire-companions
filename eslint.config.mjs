// Lint for real bugs only (undefined names, unreachable code, bad comparisons...), never style.
// Prettier owns formatting. Run with `npm run lint`.
import js from '@eslint/js';
import globals from 'globals';

// Rules that catch bugs. Taken from eslint:recommended, minus the ones that only flag style or harmless leftovers.
const bugRules = {
  ...js.configs.recommended.rules,
  'no-unused-vars': 'off', // leftovers, not bugs
  'no-empty': 'off', // `catch (e) {}` is used on purpose to ignore optional failures
  'no-useless-escape': 'off',
  'no-prototype-builtins': 'off',
  'no-control-regex': 'off', // control-character regexes strip junk from window titles on purpose
  'no-misleading-character-class': 'off',
  'no-useless-assignment': 'off',
  'no-cond-assign': ['error', 'except-parens'],
  'no-unused-private-class-members': 'off',
  'preserve-caught-error': 'off',
  // extra bug catchers not in recommended
  'no-self-compare': 'error',
  'no-template-curly-in-string': 'error',
  'no-unmodified-loop-condition': 'error',
  'no-unreachable-loop': 'error',
  'array-callback-return': ['error', { checkForEach: false }],
  'no-constructor-return': 'error',
};

export default [
  {
    ignores: ['node_modules/**', 'dist/**', '_site/**', 'mobile/**', 'core/vendor/**', 'test-results/**', 'playwright-report/**', '**/.report/**', '**/.results/**', '**/*.min.js', '**/.wrangler/**'],
  },
  {
    files: ['**/*.js', '**/*.cjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'commonjs',
      globals: { ...globals.node },
    },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: bugRules,
  },
  {
    files: ['**/*.mjs'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.node } },
    rules: bugRules,
  },
  // Browser code: shared core (loaded with <script>, some files also required by Node tests), renderer pages and the site.
  {
    files: ['core/**/*.js', 'desktop/overlay.js', 'desktop/agent-ui.js', 'desktop/stats.js', 'desktop/tour.js', 'desktop/guide.js', 'desktop/permcoach.js', 'desktop/crashguard.js', 'site/**/*.js'],
    languageOptions: {
      sourceType: 'script',
      // SW is the shared namespace every core script hangs off; qrcode comes from core/vendor/qrcode.js.
      globals: { ...globals.browser, ...globals.node, SW: 'readonly', qrcode: 'readonly' },
    },
  },
  // `host.guide = () => (guideDragged = false) || SW.Guide.start(...)` resets a flag on purpose.
  {
    files: ['desktop/overlay.js'],
    rules: { 'no-constant-binary-expression': 'off' },
  },
  // Preload scripts run in Node with DOM access.
  {
    files: ['desktop/preload*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  // Tests may be written as ESM or CommonJS; parse them as modules (require still works as a global).
  {
    files: ['tests/**/*.js', 'e2e/**/*.js', '*.config.js'],
    languageOptions: { sourceType: 'module', globals: { ...globals.node, ...globals.browser } },
  },
  // Playwright E2E: `async ({}, testInfo) =>` is Playwright's required fixture form, and page.evaluate code uses the page's SW.
  {
    files: ['tests/e2e/**/*.js'],
    languageOptions: { globals: { SW: 'readonly' } },
    rules: { 'no-empty-pattern': 'off' },
  },
  // Cloudflare Workers are ES modules running with web/worker globals (fetch, Request, Response, crypto).
  {
    files: ['cloudflare/**/*.js'],
    languageOptions: { sourceType: 'module', globals: { ...globals.serviceworker } },
  },
  {
    files: ['tools/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser, SW: 'readonly' } },
  },
];
