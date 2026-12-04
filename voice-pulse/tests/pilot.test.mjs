import assert from 'node:assert/strict';
import test from 'node:test';
import { generateKeyPair, SignJWT } from 'jose';
import { getIdentity, isSameOrigin } from '../cloudflare/access.ts';
import { nextUsage } from '../cloudflare/quota-policy.ts';

test('per-tester quota and shared daily total also include extraction', () => {
  const day = '2026-12-04';
  const actor = 'a'.repeat(64);
  let usage;
  for (let i = 0; i < 10; i += 1) usage = nextUsage(usage, day, actor);
  assert.equal(nextUsage(usage, day, actor), null);
  for (let i = 0; i < 90; i += 1) usage = nextUsage(usage, day, 'ingestion');
  assert.equal(usage.total, 100);
  assert.equal(nextUsage(usage, day, 'b'.repeat(64)), null);
  assert.equal(nextUsage(usage, day, 'ingestion'), null);
  assert.equal(nextUsage(usage, '2026-12-05', actor).total, 1);
});

test('pilot requires a signed Access assertion for the configured application audience', async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const issuer = 'https://team-test.cloudflareaccess.com';
  const env = { CF_ACCESS_TEAM_ORIGIN: issuer, CF_ACCESS_AUD: 'expected-audience', REVIEWER_EMAILS: 'reviewer@example.test' };
  const signed = await new SignJWT({ email: 'reviewer@example.test' })
    .setProtectedHeader({ alg: 'RS256' }).setSubject('reviewer-subject').setIssuer(issuer)
    .setAudience(env.CF_ACCESS_AUD).setExpirationTime('5m').sign(privateKey);
  const request = new Request('https://pilot.example.test', { headers: { 'Cf-Access-Jwt-Assertion': signed } });
  const getKey = async () => publicKey;
  assert.deepEqual(await getIdentity(request, env, getKey), { subject: 'reviewer-subject', reviewer: true });
  assert.deepEqual(await getIdentity(request, { ...env, REVIEWER_EMAILS: '' }, getKey), { subject: 'reviewer-subject', reviewer: false });
  assert.equal(await getIdentity(request, { ...env, CF_ACCESS_AUD: 'wrong' }, getKey), null);
  assert.equal(await getIdentity(new Request('https://pilot.example.test'), env, getKey), null);
  assert.equal(isSameOrigin(new Request('https://pilot.example.test', { headers: { Origin: 'https://untrusted.example.test' } })), false);
});
