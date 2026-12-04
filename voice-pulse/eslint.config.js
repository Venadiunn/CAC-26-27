const expo = require('eslint-config-expo/flat');

module.exports = [
  ...expo,
  { ignores: ['dist/**', '.expo/**', '.venv/**', '.wrangler/**', 'extractor/**', 'supabase/functions/**'] },
  {
    files: ['cloudflare/**/*.ts'],
    rules: { 'import/no-unresolved': ['error', { ignore: ['^cloudflare:workers$'] }] },
  },
];
