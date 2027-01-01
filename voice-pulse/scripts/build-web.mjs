import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const target = process.argv[2];
const mode = target === 'vercel' ? (process.env.VERCEL_ENV === 'preview' ? 'fixture' : 'off') : target === 'review' ? 'off' : target === 'account' ? 'pilot' : target;
if (!['off', 'pilot', 'fixture'].includes(mode)) {
  console.error('Choose a web build target: vercel, off, review, pilot, account, or fixture.');
  process.exit(1);
}

const env = {
  ...process.env, EXPO_PUBLIC_AI_MODE: mode, EXPO_PUBLIC_AI_API_URL: '', EXPO_NO_TELEMETRY: '1',
  EXPO_PUBLIC_NEWS_REVIEW: String(target === 'review'),
};
// Metro can reuse transformed code that was inlined for a different release mode.
const exportArgs = process.argv.slice(3);
if (exportArgs.length && (exportArgs.length !== 2 || exportArgs[0] !== '--output-dir' || !exportArgs[1])) {
  throw new Error('Expected --output-dir followed by the preview directory.');
}
const result = spawnSync(process.execPath, [require.resolve('expo/bin/cli'), 'export', '--platform', 'web', '--clear', ...exportArgs], {
  env,
  stdio: 'inherit',
});
if (result.error) console.error(result.error.message);
if (result.status === 0 && (target === 'account' || target === 'pilot')) {
  const check = spawnSync(process.execPath, ['scripts/check-web-redesign.mjs', exportArgs[1] ?? 'dist'], { stdio: 'inherit' });
  if (check.error) throw check.error;
  process.exit(check.status ?? 1);
}
process.exit(result.status ?? 1);
