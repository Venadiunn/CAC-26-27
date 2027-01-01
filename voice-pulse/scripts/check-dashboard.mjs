// Run against an isolated web export with Chrome and playwright-core available.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
const base = new URL(process.argv[2] || 'http://127.0.0.1:4187');
assert(['127.0.0.1', 'localhost'].includes(base.hostname), 'Use a local guest build');
const output = process.argv[3];
if (output) mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });

try {
  const page = await browser.newPage({ hasTouch: true, reducedMotion: 'reduce' });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  // Exercise the bundled fallback. Never send requests to external services.
  await page.route('**/*', route => new URL(route.request().url()).origin === base.origin
    ? route.continue() : route.abort());
  const button = name => page.getByRole('button', { name, exact: true });
  const link = name => page.getByRole('link', { name, exact: true });
  const exact = text => page.getByText(text, { exact: true });
  const next = button('Next featured issue');
  const prev = button('Previous featured issue');
  const tabs = page.getByRole('tab');
  const search = page.getByPlaceholder('Search issue topics');
  const settle = () => page.evaluate(() => new Promise(done =>
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))));
  await page.goto(base.href);
  await exact('1 of 5').waitFor();
  await exact('View saved work').waitFor();
  assert.deepEqual(await tabs.evaluateAll(list => list.map(n => n.getAttribute('aria-label'))),
    ['Home', 'Explore', 'Civic Helper', 'Officials', 'Saved']);
  const photoFits = () => page.waitForFunction(() => {
    const box = document.querySelector('[aria-label="Photo credits"]')?.parentElement;
    const image = box?.querySelector('img');
    if (!image?.complete || !image.naturalWidth) return false;
    const frame = box.getBoundingClientRect();
    const shown = image.parentElement.getBoundingClientRect();
    return shown.width > 0 && shown.height > 0 &&
      Math.abs(frame.width - shown.width) <= 1 && Math.abs(frame.height - shown.height) <= 1;
  });
  for (const width of [320, 360, 430, 768, 1024, 1280, 1440, 1920, 390]) {
    await page.setViewportSize({ width, height: width >= 1024 ? 960 : 844 });
    await settle();
    await photoFits();
    const tab = await tabs.first().boundingBox();
    assert.equal(tab.y < 80, width >= 768);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    for (const control of [next, prev, tabs.first(), tabs.last(), button('Open navigation menu')]) {
      const rect = await control.boundingBox();
      assert(rect.x >= 0 && rect.x + rect.width <= width + 1 && rect.width >= 48 && rect.height >= 48);
    }
    if (output && [1440,390].includes(width)) {
      await page.screenshot({ path: resolve(output, 'after-' + width + '.png') });
    }
    console.log('Layout and navigation targets passed at', width);
  }
  const credits = button('Photo credits');
  for (const [index, author] of ['Trendscope / Simon Gagner', 'Ralf Roletschek', 'Onegentlemanofverona',
    'Jocelyn Augustino / FEMA', 'Dr.Farouk'].entries()) {
    await exact((index + 1) + ' of 5').waitFor();
    await credits.waitFor();
    await photoFits();
    await credits.click();
    await exact(author).waitFor();
    await link('View on Wikimedia Commons').waitFor();
    await page.keyboard.press('Escape');
    await button('Close photo credits').waitFor({ state: 'hidden' });
    await next.click();
  }
  console.log('Five local photos, credits and dialog dismissal passed');
  await next.focus();
  await page.keyboard.press('Enter');
  await exact('2 of 5').waitFor();
  assert(await next.evaluate(node => document.activeElement === node));
  await prev.click();
  await exact('1 of 5').waitFor();
  await prev.click();
  await exact('5 of 5').waitFor();
  await next.click();
  await exact('1 of 5').waitFor();
  const session = await page.context().newCDPSession(page);
  const y = (await next.boundingBox()).y - 86;
  for (const [type, x] of [['touchStart', 310], ['touchMove', 240], ['touchMove', 160], ['touchMove', 75], ['touchEnd', 0]]) {
    await session.send('Input.dispatchTouchEvent', { type, touchPoints: x ? [{ x, y }] : [] });
  }
  await exact('2 of 5').waitFor();
  console.log('Focus, Enter, previous, wraparound and touch swipe passed');
  await button('Education').click();
  await page.getByText(/^\d+ results?$/).waitFor();
  assert.equal(await next.count(), 0);
  await search.fill('zzzzzzzzzzzz');
  await exact('No matching issues').waitFor();
  await button('Clear search and filters').click();
  await exact('1 of 5').waitFor();
  assert.equal(await search.inputValue(), '');
  await button('Open navigation menu').click();
  await button('Close navigation menu').waitFor();
  await page.keyboard.press('Escape');
  await button('Close navigation menu').waitFor({ state: 'hidden' });
  console.log('Results, empty state, reset and menu dismissal passed');
  await link('Read issue overview').click();
  await page.waitForURL('**/issues/*');
  await button('Save issue').click();
  await button('Saved issue').waitFor();
  await page.evaluate(() => {
    localStorage.setItem('voice-pulse:saved-drafts', JSON.stringify([{ id: 'test', subject: 'Example draft', body: 'Sample', createdAt: new Date().toISOString() }]));
    localStorage.setItem('voice-pulse:saved-articles', JSON.stringify([{ id: 'test', title: 'Example article' }]));
  });
  await page.goto(base.href);
  await exact('Example draft').waitFor();
  await exact('Example article').waitFor();
  await exact('Saved issue · 1').waitFor();
  await link('View saved work').click();
  await page.waitForURL('**/dashboard');
  await exact('Example draft').waitFor();
  for (const [index, path] of ['', 'explore', 'helper', 'officials', 'dashboard'].entries()) {
    await tabs.nth(index).click();
    await page.waitForURL(new URL('/' + path, base).href);
    await settle();
    assert.equal(await tabs.nth(index).getAttribute('aria-selected'), 'true');
  }
  console.log('Guest save, device article and draft, reload and five destinations passed');
  const guide = { id: 'only', category: 'Education', title: 'Only guide', summary: 'Single-item case',
    subtopics: [], keywords: [], governmentLevels: [], affectedGroups: [], policyQuestions: [],
    sources: [], relatedIssues: [], claims: [], verificationStatus: 'awaiting-review' };
  await page.route('**/api/issues?*', route => route.fulfill({ json: { issues: [guide] } }));
  await page.goto(base.href);
  await exact('Only guide').waitFor();
  assert.equal(await next.count() + await prev.count(), 0);
  assert.deepEqual(errors, []);
  console.log('Single-item controls hidden. No uncaught browser errors.');
} finally {
  await browser.close();
}
