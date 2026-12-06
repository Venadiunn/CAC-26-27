import assert from 'node:assert/strict';
import test from 'node:test';
import { createOfficialDirectory, officeContext } from '../services/official-directory.ts';

test('a live directory record resolves in details and removal does not revive a bundled record', async () => {
  let records = [{ id: 'live-only-id', fullName: 'Example Member', jurisdiction: 'Missouri House District 103', level: 'state' }];
  const directory = createOfficialDirectory(async () => records);
  const [listed] = await directory.list();
  assert.deepEqual(await directory.find(listed.id), listed);
  records = [];
  assert.equal(await directory.find(listed.id), undefined);
});

test('directory failure is preserved in both views instead of substituting a seed officeholder', async () => {
  const directory = createOfficialDirectory(async () => { throw new Error('Directory unavailable'); });
  await assert.rejects(directory.list(), /Directory unavailable/);
  await assert.rejects(directory.find('a-seed-id'), /Directory unavailable/);
});

test('House responsibilities are separate from a person’s leadership title and never assigned to other offices', () => {
  const house = { level: 'state', jurisdiction: 'Missouri House District 103', officeTitle: 'Minority Floor Leader' };
  assert.equal(officeContext(house).name, 'Missouri House of Representatives');
  const city = officeContext({ ...house, level: 'city', officeTitle: 'Mayor', sourceUrl: 'https://example.test/city' });
  assert.equal(city.name, 'Mayor');
  assert.ok(!city.responsibilities.includes('state bills'));
});
