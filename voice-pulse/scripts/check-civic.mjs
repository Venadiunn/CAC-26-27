// Run against a local Expo export built with EXPO_PUBLIC_AI_MODE=fixture.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
const origin = new URL(process.argv[2] || 'http://127.0.0.1:4192/').origin;
assert(['127.0.0.1', 'localhost'].includes(new URL(origin).hostname));
const output = process.argv[3];
if (output) mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const issue = 'government-and-civic-engagement-campaign-finance-transparency';
const articles = ['Safer walks to school', 'Library workshops', 'Water quality review', 'Public meeting'].map((title, index) => ({
  id: 'story-' + index, title, tags: [index ? 'Environment' : 'Education'], sourceName: 'Example publisher',
  canonicalUrl: 'https://example.com/', sourceUrl: 'https://example.com/', jurisdictions: ['Missouri'],
  excerpt: 'Example for design testing.', publishedAt: '2026-01-0' + (5 - index) + 'T12:00:00Z',
  relatedIssueIds: [issue],
}));

try {
  const page = await browser.newPage({ hasTouch: true, reducedMotion: 'reduce' });
  page.setDefaultTimeout(8000);
  const errors = [];
  const requests = [];
  page.on('pageerror', e => errors.push(e.message));
  let news = articles;
  let offline = false;
  let feedRequests = 0;
  await page.route('**/*', route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    if (url.pathname === '/api/news') {
      feedRequests++;
      if (!offline) return route.fulfill({ json: { articles: news } });
    }
    if (url.pathname.startsWith('/api/news/')) {
      return route.fulfill({ json: { article: articles.find(a => url.pathname.endsWith('/' + a.id)) } });
    }
    if (url.pathname === '/api/ai') {
      const body = req.postDataJSON();
      requests.push(body);
      return route.fulfill({ json: {
        mock: true, citations: [{ title: 'Sample source', url: 'https://example.com/' }],
        answer: 'Sample answer', sections: [{ title: 'Sample section', content: 'Test explanation' }],
        caution: 'Example only', overview: 'Sample article overview', bullets: ['Sample bullet'],
        subject: 'Example subject', body: 'Dear [office or official],\nSample draft',
      } });
    }
    return route.fulfill({ status: 503, json: {} });
  });
  const goto = path => page.goto(origin + path);
  const by = (role, name) => page.getByRole(role, { name, exact: true });
  const button = name => by('button', name);
  const click = name => button(name).click();
  const field = name => by('textbox', name);
  const exact = value => page.getByText(value, { exact: true });
  const wait = value => exact(value).filter({ visible: true }).first().waitFor();
  const settle = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() =>
    requestAnimationFrame(() => requestAnimationFrame(() => done(true))))));
  const widths = [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920];
  for (const [path, marker] of [
    ['/helper', 'Who represents my community?'], ['/explore', 'Accessibility of instructional technology'],
    ['/news', articles[0].title], ['/officials', 'View office details'], ['/advocacy', 'Saved drafts'],
    ['/issues/' + issue, 'Questions to investigate'], ['/story/story-0', 'Original source'],
    ['/companion?feature=explain&issueId=' + issue, 'Explain this issue'], ['/', 'Campaign finance transparency'],
  ]) {
    await goto(path);
    await wait(marker);
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 680 ? 844 : 900 });
      await settle();
      const { offsets, overflow, headerHeight } = await page.evaluate(() => {
        const center = rect => Math.abs(rect.left + rect.width / 2 - innerWidth / 2);
        const offsets = { tabs: center(document.querySelector('[role="tablist"]').getBoundingClientRect()) };
        const logo = document.querySelector('[aria-label="VOICE Pulse home"]').getBoundingClientRect();
        if (innerWidth < 768) offsets.logo = center(logo);
        if (location.pathname === '/helper') {
          const first = document.querySelector('[aria-label^="Use suggestion"]');
          offsets.questions = center(first.parentElement.getBoundingClientRect());
          const input = document.querySelector('[aria-label="Civic question message input"]');
          const send = document.querySelector('[aria-label="Send message"]');
          const box = input.getBoundingClientRect(), icon = send.getBoundingClientRect();
          offsets.composer = Math.abs(box.y + box.height / 2 - icon.y - icon.height / 2);
        }
        const overflow = [...document.querySelectorAll('[role="button"],[role="link"],input,textarea')].filter(el => {
          const r = el.getBoundingClientRect();
          if (!r.width || (r.left >= -1 && r.right <= innerWidth + 1)) return false;
          for (let parent = el.parentElement; parent; parent = parent.parentElement) {
            if (['auto','scroll'].includes(getComputedStyle(parent).overflowX) && parent.scrollWidth > parent.clientWidth) return false;
          }
          return true;
        }).map(el => el.getAttribute('aria-label') || el.textContent.slice(0, 50));
        return { offsets, overflow, headerHeight: logo.height };
      });
      assert.deepEqual(overflow, [], path + ' overflow at ' + width + ' ' + overflow.join(','));
      assert(headerHeight <= 50, path + ' logo wrapping at ' + width);
      for (const [key, distance] of Object.entries(offsets)) {
        assert(distance < 1.1, path + ' ' + key + ' center off by ' + distance + ' at ' + width);
      }
      if (output && [390,1280].includes(width) && ['/helper','/'].includes(path)) {
        await page.screenshot({ path: resolve(output, 'center-' + (path.slice(1) || 'home') + '-' + width + '.png') });
      }
    }
    console.log(path.split('?')[0], 'center and bounds passed at nine widths');
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const beforeExplore = feedRequests;
  await goto('/explore');
  await click('Education');
  await click('Filters & sort');
  await click('State');
  await click('Title');
  await click('Hide filters');
  await wait('State · Title A–Z');
  assert.equal(feedRequests, beforeExplore, 'Hidden news must not fetch while Explore shows issues');
  await click('Civic news');
  await wait(articles[0].title);
  assert.equal(feedRequests, beforeExplore + 1);
  await field('Search civic news').fill('no matching publisher');
  await wait('No stories match your search.');
  await click('Clear search and topic');
  await wait(articles[0].title);
  await click('Next featured story');
  await wait(articles[1].title);
  await click('View all stories');
  assert.equal(await button('Next featured story').count(), 0);
  await click('Show featured');
  await click('Filter topics');
  await click('Environment');
  assert.equal(await button('Next featured story').count(), 0);
  await click('All topics');
  await click('Oldest');
  assert.equal(await button('Next featured story').count(), 0);
  await field('Search civic news').fill('library');
  await wait(articles[1].title);
  await click('Issues');
  await wait('State · Title A–Z');
  await click('Reset filters');
  await field('Search issue titles, keywords, or policy questions').fill('Campaign finance');
  await exact('Campaign finance transparency').click();
  await click('Explore this topic in more detail');
  await wait('Perspectives to consider');
  await click('Save issue');
  await button('Saved issue').waitFor();
  await click('Understand this issue');
  await click('More detail');
  await click('Explain this issue');
  await wait('Sample section');
  await wait('1. Sample source');
  assert.equal(requests.at(-1).issueId, issue);
  assert.equal(requests.at(-1).detailLevel, 'expanded');
  await click('Draft a message');
  await wait('Campaign finance transparency');
  await field('What concerns you about this issue?').fill('Test concern');
  await click('Fill message template');
  assert.match(await field('Message body').inputValue(), /Test concern/);
  await field('Subject').fill('Saved example');
  await click('Save draft');
  await wait('Saved example');
  await page.reload();
  await click('Edit draft');
  await field('Message body').fill('Updated content');
  await click('Update draft');
  await wait('Updated content');
  await page.reload();
  await wait('Updated content');
  assert.equal(await button('Edit draft').count(), 1);
  console.log('Filters, panel state, issue save, explanation, template, guest draft update and reload passed');
  await goto('/officials');
  await field('Search officials').fill('District 017');
  await by('link', 'View office details for Bill Allen').click();
  await click('Draft a message');
  await wait('Bill Allen');
  await click('Generate AI draft');
  await wait('Review the draft and edit it to match your views.');
  assert.match(await field('Message body').inputValue(), /Dear Bill Allen/);
  assert(requests.at(-1).officialId);
  await click('Clear recipient');
  await field('Find an official').fill('District 113');
  await page.getByRole('button', { name: /Phil Amato/ }).click();
  await wait('Phil Amato');
  console.log('Office search, recipient transfer and replacement passed');
  await goto('/helper');
  await click('Use suggestion: Who represents my community?');
  await click('Send message');
  await wait('Sample answer');
  await wait('1. Sample source');
  await click('Start a new conversation');
  await wait('Who represents my community?');
  await goto('/news');
  await click('Read story');
  await click('Save article');
  await button('Saved').waitFor();
  await click('Generate AI summary');
  await wait('Sample article overview');
  await wait('1. Sample source');
  await click('Campaign finance transparency');
  await wait('Questions to investigate');
  news = articles.slice(0, 1);
  await goto('/news');
  await wait(articles[0].title);
  assert.equal(await button('Next featured story').count(), 0);
  offline = true;
  await click('Refresh');
  await wait('Showing the last loaded stories. The feed could not refresh.');
  offline = false;
  news = [];
  await click('Try again');
  await wait('No stories have been published yet.');
  assert.deepEqual(errors, []);
  console.log('Helper, citations, story save and summary, related issue, single story, offline and empty feed passed');
} finally {
  await browser.close();
}
