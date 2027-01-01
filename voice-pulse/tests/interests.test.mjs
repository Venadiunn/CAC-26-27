import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInterestStore, topicIds, topics, rankTopics, cleanTopics, topicFor } from '../lib/interests.ts';
import { issueCategories } from '../data/issues-data.js';

function device(cloud = new Map()) {
  const local = new Map();
  const io = {
    read: async key => local.get(key) ?? null,
    write: async (key, value) => local.set(key, value),
    fetch: async owner => cloud.get(owner),
    push: async (owner, value) => cloud.set(owner, value),
  };
  return { io, local, cloud, open: owner => createInterestStore(owner, io) };
}

test('topic IDs match the catalog and tag casing, rejecting unknown or repeated inputs', () => {
  assert.deepEqual(topicIds.map(id => topics[id]), issueCategories);
  for (const id of topicIds) assert.equal(topicFor(topics[id].toUpperCase()), id);
  assert.deepEqual(cleanTopics(['unknown', 'government', 'government', '__proto__']), ['government']);
});

test('saved activity breaks ties, explicit filters bypass ranking, source order is preserved', () => {
  const original = [['Health'], ['Environment'], ['Education'], ['Technology and AI'], ['Environment', 'Education']];
  const rank = filtered => rankTopics(original, item => item, ['environment'], ['education'], filtered);
  assert.deepEqual(rank(false), [original[4], original[1], original[2], original[0], original[3]]);
  assert.equal(rank(true), original);
  assert.deepEqual(original[0], ['Health']);
});

test('guest stays local, account loads first, explicit merge leaves guest intact', async () => {
  const d = device(new Map([['a', ['government']]]));
  await d.open(null).save(['environment']);
  const a = d.open('a');
  await a.refresh();
  assert.deepEqual(a.snapshot().selected, ['government']);
  assert.deepEqual(a.snapshot().guest, ['environment']);
  assert.deepEqual(d.cloud.get('a'), ['government']);
  await a.save([...a.snapshot().selected, ...a.snapshot().guest]);
  const second = device(d.cloud).open('a');
  await second.refresh();
  assert.deepEqual(second.snapshot().selected, ['government','environment']);
  const guest = d.open(null);
  await guest.refresh();
  assert.deepEqual(guest.snapshot().selected, ['environment']);
});

test('offline edit survives restart, stays scoped and retries on reconnect', async () => {
  const d = device(new Map([['a', ['environment']]]));
  const a = d.open('a');
  await a.refresh();
  const online = { ...d.io };
  d.io.fetch = d.io.push = async () => { throw Error('network down'); };
  await a.refresh();
  assert.equal(a.snapshot().status, 'offline');
  assert.deepEqual(a.snapshot().selected, ['environment']);
  await a.save(['education']);
  const b = d.open('b');
  await b.refresh();
  assert.deepEqual(b.snapshot().selected, []);
  const restart = d.open('a');
  await restart.refresh();
  assert.equal(restart.snapshot().status, 'pending');
  assert.deepEqual(restart.snapshot().selected, ['education']);
  Object.assign(d.io, online);
  await restart.refresh();
  assert.equal(restart.snapshot().status, 'saved');
  assert.deepEqual(d.cloud.get('a'), ['education']);
  assert.equal(d.cloud.has('b'), false);
});

test('late refresh cannot overwrite edits or leak data to the next account', async () => {
  const d = device();
  let release;
  const delayed = new Promise(resolve => { release = resolve; });
  d.io.fetch = key => key === 'first' ? delayed : Promise.resolve([]);
  const first = d.open('first');
  const second = d.open('second');
  const refresh = first.refresh();
  const save = first.save(['technology']);
  await second.refresh();
  release(['government']);
  await Promise.all([save,refresh]);
  assert.deepEqual(first.snapshot().selected, ['technology']);
  assert.deepEqual(second.snapshot().selected, []);
  assert.deepEqual(d.cloud.get('first'), ['technology']);
});

test('clearing preferences is durable, including after another device changes the account', async () => {
  const d = device();
  const a = d.open('a');
  await a.save(['education']);
  await device(d.cloud).open('a').save([]);
  await a.refresh();
  assert.deepEqual(a.snapshot().selected, []);
  assert.equal(a.snapshot().chosen, true);
});

test('bad cache recovers, storage failure does not report success', async () => {
  const d = device();
  d.io.read = async () => '{';
  d.io.write = async () => { throw Error('full'); };
  const guest = d.open(null);
  await guest.refresh();
  assert.equal(guest.snapshot().ready,true);
  await guest.save(['education']);
  assert.equal(guest.snapshot().status,'storage-error');
  assert.deepEqual(guest.snapshot().selected, []);
});
