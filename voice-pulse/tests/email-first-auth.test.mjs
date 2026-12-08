import assert from 'node:assert/strict';
import test from 'node:test';
import { finishAccount, replaceRecoveredPassword, requestAccountCode, signInAccount, verifyRecoveryCode } from '../lib/account-client.ts';
import { usernameSignIn } from '../supabase/functions/username-signin/handler.ts';

test('signup sends only an email code, then setup saves a password before claiming a normalized username', async () => {
  await requestAccountCode({ auth: { signInWithOtp: async value => {
    assert.deepEqual(value, { email: 'test@example.invalid', options: { shouldCreateUser: true } });
    assert.equal('password' in value, false); return { error: null };
  } } }, ' test@example.invalid ');
  const steps = [];
  const client = {
    auth: { updateUser: async value => { assert.deepEqual(value, { password: 'test-passphrase' }); steps.push('password'); return {}; } },
    rpc: async (name, value) => { assert.equal(name, 'set_account_username'); assert.deepEqual(value, { requested_username: 'civic_student' }); steps.push('username'); return {}; },
  };
  await finishAccount(client, ' Civic_Student ', 'test-passphrase');
  assert.deepEqual(steps, ['password', 'username']);
  await assert.rejects(finishAccount(client, 'bad@name', 'test-passphrase'), /3–24/);
  await assert.rejects(finishAccount({ auth: { updateUser: async () => ({ error: new Error('Password rejected') }) }, rpc: () => assert.fail() }, 'student', 'test-passphrase'), /Password rejected/);
});

test('setup can retry a taken username without requiring another different password', async () => {
  const client = { auth: { updateUser: async () => ({ error: { code: 'same_password' } }) }, rpc: async () => ({ error: { code: '23505' } }) };
  await assert.rejects(finishAccount(client, 'student', 'test-passphrase'), /username is taken/);
  client.rpc = async () => ({});
  await finishAccount(client, 'student_other', 'test-passphrase');
});

test('email sign-in stays with Auth; username sign-in exchanges the verified session without exposing email lookups', async () => {
  await signInAccount({ auth: { signInWithPassword: async input => {
    assert.deepEqual(input, { email: 'student@example.invalid', password: 'test-passphrase' }); return {};
  } } }, ' student@example.invalid ', 'test-passphrase');
  await signInAccount({
    functions: { invoke: async (name, options) => {
      assert.equal(name, 'username-signin'); assert.deepEqual(options.body, { username: 'student', password: 'test-passphrase' });
      return { data: { access_token: 'test-access', refresh_token: 'test-refresh' } };
    } }, auth: { setSession: async tokens => { assert.deepEqual(tokens, { access_token: 'test-access', refresh_token: 'test-refresh' }); return {}; } },
  }, 'Student', 'test-passphrase');
});

test('password recovery requires its recovery code and signs out refresh sessions after the password changes', async () => {
  await verifyRecoveryCode({ auth: { verifyOtp: async input => {
    assert.deepEqual(input, { email: 'student@example.invalid', token: '123456', type: 'recovery' });
    return { data: { session: { user: { id: 'test-user' } } } };
  } } }, 'student@example.invalid', '123456');
  await assert.rejects(verifyRecoveryCode({ auth: { verifyOtp: async () => ({ error: new Error('Expired') }) } }, 'test@example.invalid', '123456'), /Expired/);
  await assert.rejects(replaceRecoveredPassword({ auth: { updateUser: () => assert.fail() } }, 'test-passphrase', false), /Verify/);
  const steps = [];
  await replaceRecoveredPassword({ auth: {
    updateUser: async input => { assert.equal(input.password, 'new-test-passphrase'); steps.push('password'); return {}; },
    signOut: async input => { assert.deepEqual(input, { scope: 'global' }); steps.push('signout'); return {}; },
  } }, 'new-test-passphrase', true);
  assert.deepEqual(steps, ['password', 'signout']);
});

const env = { url: 'https://auth.example.invalid', serviceKey: 'private-test-service-key', publicKey: 'public-test-key' };
const login = (username = 'student', extra = {}) => new Request('https://auth.example.invalid/functions/v1/username-signin', {
  method: 'POST', headers: { apikey: env.publicKey, 'content-type': 'application/json', origin: 'https://voicepulse.us', ...extra },
  body: JSON.stringify({ username, password: 'test-passphrase' }),
});
test('username gateway authenticates passwords, hashes rate buckets and never returns email or service credentials', async () => {
  const response = await usernameSignIn(login(), env, async (url, init) => {
    const body = JSON.parse(init.body);
    if (url.endsWith('consume_username_signin_attempt')) {
      assert.match(body.ip_hash, /^[a-f0-9]{64}$/); assert.match(body.identifier_hash, /^[a-f0-9]{64}$/);
      assert.equal(init.headers.apikey, env.serviceKey); return Response.json(true);
    }
    if (url.endsWith('username_email')) return Response.json('private@example.invalid');
    assert.ok(url.endsWith('/auth/v1/token?grant_type=password'));
    assert.deepEqual(body, { email: 'private@example.invalid', password: 'test-passphrase' });
    assert.equal(init.headers.apikey, env.publicKey);
    return Response.json({ access_token: 'test-access', refresh_token: 'test-refresh', user: { email: 'private@example.invalid' } });
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { access_token: 'test-access', refresh_token: 'test-refresh' });
});
test('unknown usernames and wrong passwords have the same response, and rate limits stop password attempts', async () => {
  for (const email of [null, 'private@example.invalid']) {
    const result = await usernameSignIn(login(), env, async (url, init) => {
      if (url.endsWith('consume_username_signin_attempt')) return Response.json(true);
      if (url.endsWith('username_email')) return Response.json(email);
      if (email === null) assert.match(JSON.parse(init.body).email, /^[a-f0-9]{64}@invalid\.voicepulse\.us$/);
      return Response.json({ message: 'provider detail must stay private' }, { status: 400 });
    });
    assert.equal(result.status, 401);
    assert.deepEqual(await result.json(), { error: 'The username or password is incorrect.' });
  }
  const limited = await usernameSignIn(login(), env, async url => {
    assert.ok(url.endsWith('consume_username_signin_attempt')); return Response.json(false);
  });
  assert.equal(limited.status, 429); assert.ok(Number(limited.headers.get('retry-after')) > 0);
});
test('username gateway denies unapproved origins and missing keys and handles provider outages without leaking details', async () => {
  assert.equal((await usernameSignIn(login('student', { origin: 'https://evil.invalid' }), env, () => assert.fail())).status, 403);
  assert.equal((await usernameSignIn(login('student', { apikey: 'wrong' }), env, () => assert.fail())).status, 401);
  const unavailable = await usernameSignIn(login(), env, async () => { throw new Error('private infrastructure detail'); });
  assert.equal(unavailable.status, 503);
  assert.equal(JSON.stringify(await unavailable.json()).includes('private'), false);
});
