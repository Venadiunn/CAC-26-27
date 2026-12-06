import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export const corpusFiles = ['sources.json', 'cases.json', 'document-holdout.json'];
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function verifyFrozenBenchmark(manifest, files) {
  assert.equal(manifest.schemaVersion, 1, 'Unknown benchmark manifest schema');
  assert.match(manifest.snapshot, /^p0-\d{4}-\d{2}-\d{2}(?:-v[1-9]\d*)?$/, 'Invalid snapshot name');
  for (const name of corpusFiles) {
    assert.match(manifest.files[name] ?? '', /^[a-f0-9]{64}$/, 'Missing frozen hash: ' + name);
    assert.equal(sha256(files[name]), manifest.files[name], 'Benchmark drift: ' + name + '. Freeze a new version; do not relabel old runs.');
  }
  const coreDigest = sha256(Buffer.concat(corpusFiles.slice(0, 2).map((name) => files[name])));
  const withDocumentsDigest = sha256(Buffer.concat(corpusFiles.map((name) => files[name])));
  assert.equal(coreDigest, manifest.coreDigest, 'Core manifest digest mismatch');
  assert.equal(withDocumentsDigest, manifest.withDocumentsDigest, 'Document manifest digest mismatch');
  return { coreDigest, withDocumentsDigest };
}

export async function loadFrozenBenchmark(root = new URL('./', import.meta.url)) {
  const manifest = JSON.parse(await readFile(new URL('p0-manifest.json', root), 'utf8'));
  const files = Object.fromEntries(await Promise.all(corpusFiles.map(async (name) =>
    [name, await readFile(new URL(name, root))])));
  const digests = verifyFrozenBenchmark(manifest, files);
  const archived = Object.fromEntries(await Promise.all(corpusFiles.map(async (name) =>
    [name, await readFile(new URL(`archive/${manifest.snapshot}/${name}`, root))])));
  verifyFrozenBenchmark(manifest, archived);
  return { manifest, files, ...digests };
}
