// Local fixture build only. Use a loopback Supabase URL identical to the web origin.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
const origin = new URL(process.argv[2] || 'http://127.0.0.1:4194').origin;
assert.equal(new URL(origin).hostname, '127.0.0.1');
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.setDefaultTimeout(10000);
let registration = false;
let complete = true;
const user = { id: 'test-user', email: 'local@example.test', app_metadata: {}, user_metadata: {} };
let cloud = ['education'];
let offline = false;
await page.route('**/*', route => {
  const req = route.request();
  const url = new URL(req.url());
  if (url.origin !== origin) return route.abort();
  const path = url.pathname;
  if (path === '/auth/v1/otp' || path === '/auth/v1/recover') return route.fulfill({ json: {} });
  if (path === '/auth/v1/user') return route.fulfill({ json: user });
  if (path === '/rest/v1/rpc/set_account_username') {
    complete = true;
    return route.fulfill({ json: {} });
  }
  if (path === '/auth/v1/token' || path === '/auth/v1/verify') return route.fulfill({ json: {
    access_token: 'fixture', refresh_token: 'fixture', expires_in: 3600, token_type: 'bearer',
    user,
  } });
  if (path === '/auth/v1/logout') return route.fulfill({ status: 204 });
  if (path === '/rest/v1/account_profiles') return route.fulfill({ json: complete ? [{ username: 'sample', completed_at: '2026-01-01' }] : [] });
  if (path === '/rest/v1/civic_interests') {
    if (offline) return route.fulfill({ status: 400, json: { message: 'offline' } });
    if (req.method() === 'POST') {
      assert.equal(req.postDataJSON().user_id, 'test-user');
      cloud = req.postDataJSON().topics;
      return route.fulfill({ status: 201 });
    }
    assert.equal(url.searchParams.get('user_id'), 'eq.test-user');
    return route.fulfill({ json: registration && !cloud.length ? [] : [{ topics: cloud }] });
  }
  if (path === '/rest/v1/saved_issues') return route.fulfill({ status: 400, json: {message:'Unavailable'} });
  if (path === '/rest/v1/advocacy_drafts') return route.fulfill({ json: [{
    client_id: 'draft-1', content: JSON.stringify({subject:'Test draft',createdAt:'2026-01-01',body:'Example draft text'}),
  }] });
  if (path.startsWith('/rest/')) return route.fulfill({ json: [] });
  return route.continue();
});
const goto = path => page.goto(origin + path);
const by = (role, name) => page.getByRole(role, { name, exact: true });
const click = name => by('button', name).click();
const topic = name => by('checkbox', name);
const wait = name => page.getByText(name, { exact: true }).first().waitFor();
try {
  await goto('/');
  await by('link', 'Choose interests').click();
  await topic('Environment').click();
  await click('Save interests');
  await click('View dashboard');
  await by('heading','Agricultural runoff').waitFor();
  await by('textbox','Search civic issue topics').fill('campaign finance');
  await wait('Campaign finance transparency');
  await goto('/interests');
  await wait('Topics · 1 of 5');
  assert(await topic('Environment').isChecked());
  for (const width of [320,360,390,430,768,1024,1280,1440,1920]) {
    await page.setViewportSize({ width, height: width < 680 ? 844 : 900 });
    const bounds = await topic('Environment').boundingBox();
    assert(Math.abs(bounds.x + bounds.width / 2 - width / 2) <= 1);
    assert(bounds.x >= 0);
    if (process.argv[3] && [390,1280].includes(width)) await page.screenshot({path: resolve(process.argv[3], 'interests-' + width + '.png')});
  }
  await goto('/news');
  await click('For you');
  await wait('River cleanup opens volunteer registration');
  const body = await page.locator('body').innerText();
  assert(body.indexOf('River cleanup') < body.indexOf('Town hall'));
  await by('textbox', 'Search civic news').fill('library');
  await wait('Public library adds hands-on technology workshops');
  assert.equal(await by('button','For you').count(),0);
  console.log('Guest persistence, nine widths, ranking and explicit search passed');
  await goto('/auth?next=/dashboard');
  await by('textbox','Username or email address').fill('local@example.test');
  await page.getByLabel('Password',{exact:true}).fill('fixture-only');
  await click('Sign in');
  await page.waitForURL(origin + '/dashboard');
  await wait('Test draft');
  await wait('Some saved items could not load. Reopen Saved to try again.');
  await goto('/interests');
  await wait('Your interests sync with your account.');
  assert(await topic('Education').isChecked());
  assert(!await topic('Environment').isChecked());
  await click('Add guest interests');
  assert.deepEqual(cloud,['education']);
  offline = true;
  await click('Save interests');
  await wait('Saved on this device. Your account update is waiting for a connection.');
  await page.reload();
  await click('Retry sync');
  await wait('Saved on this device. Your account update is waiting for a connection.');
  offline = false;
  await click('Retry sync');
  await wait('Your interests sync with your account.');
  assert.deepEqual(cloud,['education','environment']);
  await goto('/auth');
  await click('Sign out');
  await wait('You are signed out.');
  await goto('/interests');
  await wait('Guest interests stay on this device.');
  assert(!await topic('Education').isChecked());
  assert(await topic('Environment').isChecked());
  registration = true;
  complete = false;
  cloud = [];
  await page.setViewportSize({width: 390,height:844});
  await goto('/auth?next=/advocacy');
  await click('Create an account');
  await page.getByLabel('Email address',{exact:true}).fill(user.email);
  await click('Send verification code');
  await page.getByLabel('Email verification code').fill('123456');
  await click('Verify and continue');
  const fill = (name,value) => page.getByLabel(name,{exact:true}).fill(value);
  await fill('Choose a username','sample');
  await fill('Choose a password','fixture-only');
  await fill('Confirm your password','fixture-only');
  await click('Finish account setup');
  await click('Choose interests');
  await topic('Mental Health').click();
  await click('Save interests');
  await click('Continue');
  await page.waitForURL(origin + '/advocacy');
  assert.deepEqual(cloud,['mental-health']);
  await goto('/auth');
  await click('Sign out');
  await click('Forgot password?');
  await fill('Password reset email address',user.email);
  await click('Send reset code');
  await fill('Password reset code','123456');
  await click('Verify reset code');
  await fill('New password','fixture-change');
  await fill('Confirm new password','fixture-change');
  await click('Update password');
  await wait('Password updated. Sign in with your new password.');
  console.log('Registration, verification, optional interests, return to advocacy and recovery passed');
  assert.deepEqual(errors, []);
  console.log('Local account fixture, return route, optional import, pending restart, retry and sign-out isolation passed');
} catch (error) {
  console.log(page.url(), (await page.locator('body').innerText()).slice(0,450),errors);
  throw error;
} finally { await browser.close(); }
