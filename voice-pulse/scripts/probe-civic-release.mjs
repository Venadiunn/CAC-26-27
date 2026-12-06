import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { probeCivicRelease } from '../server/civic-probe.mjs';
export { civicProbeRoutes, probeCivicRoute, probeCivicRelease } from '../server/civic-probe.mjs';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [configPath] = process.argv.slice(2);
  if (!configPath) throw new Error('Supply the civic release probe configuration file.');
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  console.log(JSON.stringify(await probeCivicRelease(config)));
}
