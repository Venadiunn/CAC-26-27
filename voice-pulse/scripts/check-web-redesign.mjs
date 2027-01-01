import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

// Check the actual Expo output so a stale export cannot pass on the strength of its source tree.
const directory = join(process.argv[2] ?? 'dist', '_expo', 'static', 'js', 'web');
const expected = new Map([
  ['dashboard', 'Your civic dashboard'],
  ['interests', 'Your interests'],
  ['Civic Helper', 'Select a question to edit it before sending'],
]);
for (const file of await readdir(directory)) {
  if (!file.endsWith('.js')) continue;
  const bundle = await readFile(join(directory, file), 'utf8');
  for (const [screen, marker] of expected) {
    if (bundle.includes(marker)) expected.delete(screen);
  }
}
if (expected.size) {
  throw new Error(`Missing redesigned screens in web export: ${[...expected.keys()].join(', ')}. Check the branch and build output before release.`);
}
console.log('Web export includes the redesigned dashboard, interests and Civic Helper.');
