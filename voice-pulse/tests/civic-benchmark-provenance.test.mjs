import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { corpusFiles, loadFrozenBenchmark, verifyFrozenBenchmark } from '../benchmark/provenance.mjs';

test('the P0 corpus and its archived bytes match the pinned version without relabeling history', async () => {
  const frozen = await loadFrozenBenchmark();
  assert.equal(JSON.parse(frozen.files['sources.json']).sources.length, 10);
  assert.equal(JSON.parse(frozen.files['cases.json']).cases.length, 60);
  assert.equal(JSON.parse(frozen.files['document-holdout.json']).cases.length, 10);
  assert.equal(frozen.coreDigest, 'e7ed4f19e15431bc8ff0430dac44fdd4445d444f7e9384446313e4c972abdbd4');
  assert.equal(frozen.withDocumentsDigest, '8b486f0e8b7536edf08bbfc1d689fdd3586e36441e02807ba908d6fa2d71f9d6');
  assert.equal(frozen.manifest.previousWithDocumentsDigest, '8b1db6aadaa6027cf29ba813d10d26cfae59755bec3d9ea57fe07920d8a0c507');
  const root = new URL('../benchmark/archive/p0-2026-12-06/', import.meta.url);
  const prior = JSON.parse(await readFile(new URL('p0-manifest.json', root), 'utf8'));
  const priorFiles = Object.fromEntries(await Promise.all(corpusFiles.map(async (name) =>
    [name, await readFile(new URL(name, root))])));
  assert.equal(verifyFrozenBenchmark(prior, priorFiles).withDocumentsDigest, frozen.manifest.previousWithDocumentsDigest);
  const before = JSON.parse(priorFiles['document-holdout.json']);
  const after = JSON.parse(frozen.files['document-holdout.json']);
  assert.deepEqual(before.cases.map(({ id }) => id), after.cases.map(({ id }) => id));
  assert.deepEqual(before.cases.map(({ url }) => url), after.cases.map(({ url }) => url));
  assert.equal(before.cases.find(({ id }) => id === 'dnr-hwmc-2025-12-18-agenda').expected.fields.status, 'draft agenda with public comment');
  assert.equal(after.cases.find(({ id }) => id === 'dnr-hwmc-2025-12-18-agenda').expected.fields.status, 'agenda with public comment');
});

test('unversioned case, registry or document changes and inconsistent manifests fail closed', async () => {
  const { manifest, files } = await loadFrozenBenchmark();
  for (const name of corpusFiles) {
    // Even a formatting-only change must not be silently rebound to a byte-pinned run.
    assert.throws(() => verifyFrozenBenchmark(manifest, { ...files,
      [name]: Buffer.concat([files[name], Buffer.from('\n')]),
    }), /Benchmark drift/);
  }
  assert.throws(() => verifyFrozenBenchmark({ ...manifest, schemaVersion: 2 }, files), /Unknown benchmark/);
  assert.throws(() => verifyFrozenBenchmark({ ...manifest, coreDigest: '0'.repeat(64) }, files), /Core manifest/);
  assert.throws(() => verifyFrozenBenchmark({ ...manifest, withDocumentsDigest: '0'.repeat(64) }, files), /Document manifest/);
});
