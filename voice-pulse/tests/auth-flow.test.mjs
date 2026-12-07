import assert from 'node:assert/strict';
import test from 'node:test';
import { accountDestination, authErrorMessage, verificationCode } from '../lib/auth-flow.ts';

test('sign-in preserves the requested feature without accepting external redirects or auth loops', () => {
  for (const path of ['/helper', '/companion?issueId=school-funding&feature=explain', '/advocacy?articleId=story', '/story/story-id']) {
    assert.equal(accountDestination(path), path);
  }
  for (const path of ['//evil.test', 'https://evil.test/helper', '/auth', '/verify-email', '/helper\\evil', '/helper\n', ['/helper'], undefined]) {
    assert.equal(accountDestination(path), '/helper');
  }
});

test('code input tolerates pasted spacing and errors explain expiry and resend limits', () => {
  assert.equal(verificationCode('123 456\n'), '123456');
  assert.match(authErrorMessage({ code: 'otp_expired' }), /most recent|latest email/);
  assert.match(authErrorMessage({ code: 'over_email_send_rate_limit' }), /wait/);
  assert.equal(authErrorMessage(new Error('Network unavailable')), 'Network unavailable');
});
