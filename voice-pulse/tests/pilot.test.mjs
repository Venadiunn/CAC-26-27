import assert from 'node:assert/strict';
import test from 'node:test';
import { generateKeyPair, SignJWT } from 'jose';
import { getIdentity, isSameOrigin } from '../cloudflare/access.ts';
import { nextUsage, pauseNeurons, quotaFailure, settledUsage } from '../cloudflare/quota-policy.ts';

test('50 tester calls are allowed and the old global 100-call cap is removed', () => {
  const day = '2026-12-04';
  const actor = 'a'.repeat(64);
  let usage;
  for (let i = 0; i < 50; i += 1) usage = nextUsage(usage, day, actor);
  assert.equal(nextUsage(usage, day, actor), null);
  for (let i = 0; i < 100; i += 1) usage = nextUsage(usage, day, 'ingestion');
  assert.equal(usage.total, 150);
  assert.equal(nextUsage(usage, day, 'b'.repeat(64)).total, 151);
  assert.equal(nextUsage(usage, day, 'ingestion'), null);
  assert.equal(nextUsage(usage, '2026-12-05', actor).total, 1);
});

test('six requests per minute reset separately from the daily compute and tester caps', () => {
  const day='2026-12-06', actor='a'.repeat(64), now=Date.parse(day+'T01:00:00Z');
  let usage;
  for(let i=0;i<6;i++) usage=nextUsage(usage,day,actor,10,now);
  assert.equal(quotaFailure(usage,day,actor,10,now+59_999).reason,'minute_limit');
  assert.equal(nextUsage(usage,day,actor,10,now+59_999),null);
  assert.ok(nextUsage(usage,day,actor,10,now+60_000));
  assert.equal(quotaFailure({...usage,actors:{[actor]:50}},day,actor,10,now).reason,'tester_daily_limit');
  assert.equal(quotaFailure({...usage,reservedNeurons:8000},day,'b'.repeat(64),1,now).reason,'shared_compute_limit');
});

test('settlement is idempotent, preserves outstanding calls and cannot refund into another day', () => {
  const day='2026-12-06',actor='a'.repeat(64);
  let usage=nextUsage(undefined,day,actor,500);
  usage.reservations={first:{estimate:500,settled:false}};
  usage=nextUsage(usage,day,actor,500);
  usage.reservations.second={estimate:500,settled:false};
  const settled=settledUsage(usage,day,'first',25.2);
  assert.equal(settled.reservedNeurons,526);
  assert.equal(settled.reservations.second.settled,false);
  assert.equal(settledUsage(settled,day,'first',0),undefined);
  assert.equal(settledUsage(settled,'2026-12-07','second',0),undefined);
  assert.equal(settledUsage(settled,day,'unknown',0),undefined);
  assert.equal(settledUsage(settled,day,'second',-1),undefined);
  assert.equal(settledUsage(settled,day,'second',600).reservedNeurons,626);
});

test('the estimated model budget pauses before excess usage and resets daily', () => {
  const actor = 'a'.repeat(64);
  const day = '2026-12-04';
  const usage = nextUsage(undefined, day, actor, pauseNeurons - 10);
  assert.equal(usage.reservedNeurons, 7990);
  assert.equal(nextUsage(usage, day, actor, 11), null);
  assert.equal(nextUsage(usage, day, actor, 10).reservedNeurons, 8000);
  assert.equal(nextUsage(usage, '2026-12-05', actor, 300).reservedNeurons, 300);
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
