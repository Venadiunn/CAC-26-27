import assert from 'node:assert/strict';
import test from 'node:test';
import { handleAi } from './ai.ts';
import { getPreviewArticle } from './fixtures.ts';

const actor = 'a'.repeat(64);
const issueId = 'education-school-transportation-access';
const articleId = 'preview-bus-stop-access';
const request = (data, method = 'POST') => new Request('https://voice.test/api/ai', {
  method,
  headers: { 'Content-Type': 'application/json' },
  ...(method === 'POST' ? { body: JSON.stringify(data) } : {}),
});
const providerResponse = (payload) => Response.json({ choices: [{ message: { content: JSON.stringify(payload) } }] });
const pilot = (extras = {}) => ({
  mode: 'pilot', actor, accountId: 'b'.repeat(32), token: 'test-token', reserve: async () => true,
  loadArticle: async (id) => getPreviewArticle(id),
  ...extras,
});

test('fixture mode covers all five interactive paths without spending model quota', async () => {
  const cases = [
    [{ kind: 'summarize_article', articleId }, 'overview'],
    [{ kind: 'explain_issue', issueId }, 'sections'],
    [{ kind: 'ask_companion', question: 'How does a bill become law?' }, 'answer'],
    [{ kind: 'ask_civic_helper', question: 'How do state districts work?' }, 'answer'],
    [{ kind: 'generate_advocacy_draft', issueId, requestedAction: 'Please review the bus routes.' }, 'body'],
  ];
  for (const [input, key] of cases) {
    const response = await handleAi(request(input), {
      ...pilot(), mode: 'mock',
      fetch: async () => assert.fail('Fixture mode contacted the model'),
      reserve: async () => assert.fail('Fixture mode spent quota'),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.ok(result[key]);
    assert.equal(result.mock, true);
    assert.equal(result.requestId, undefined);
  }
});

test('pilot authenticates, rejects personal info, and avoids model calls without evidence', async () => {
  const missingActor = await handleAi(request({}), pilot({ actor: undefined }));
  const noKey = await handleAi(request({ kind: 'ask_civic_helper', question: 'How does a bill become law?' }), pilot({ token: undefined }));
  const personal = await handleAi(request({ kind: 'ask_civic_helper', question: 'My email is student@example.com.' }), pilot());
  const missingEvidence = await handleAi(request({ kind: 'explain_issue', issueId }), pilot({
    reserve: async () => assert.fail('A catalog fallback spent quota'),
  }));
  assert.equal(missingActor.status, 401);
  assert.equal(noKey.status, 503);
  assert.equal(personal.status, 400);
  assert.equal((await missingEvidence.json()).grounding, 'insufficient');
});

test('pilot uses the shared Workers AI token and server evidence and validates model citation IDs', async () => {
  let reserved = 0;
  const input = { kind: 'summarize_article', articleId, article: { summary: 'forged client text' } };
  const completed = await handleAi(request(input), pilot({
    reserve: async (id) => { assert.equal(id, actor); reserved += 1; return true; },
    fetch: async (url, options) => {
      assert.equal(url, `https://api.cloudflare.com/client/v4/accounts/${'b'.repeat(32)}/ai/v1/chat/completions`);
      assert.equal(new Headers(options.headers).get('Authorization'), 'Bearer test-token');
      assert.equal(options.redirect, 'error');
      const body = JSON.parse(options.body);
      assert.equal(body.model, '@cf/openai/gpt-oss-120b');
      assert.ok(body.messages[1].content.includes('public meeting'));
      assert.ok(!body.messages[1].content.includes('forged client text'));
      return providerResponse({
        status: 'ok', sourceIds: [articleId], overview: 'The proposal will be discussed in public.',
        bullets: ['The proposal addresses bus stop access.'], caution: 'Check the publisher for updates.',
      });
    },
  }));
  assert.equal(completed.status, 200);
  const result = await completed.json();
  assert.equal(result.citations[0].id, articleId);
  assert.ok(result.requestId);
  assert.equal(reserved, 1);

  const forged = await handleAi(request(input), pilot({
    fetch: async () => providerResponse({ status: 'ok', sourceIds: ['made-up'] }),
  }));
  assert.equal(forged.status, 502);
});

test('quota exhaustion, provider rate limits, and invalid provider responses are handled', async () => {
  const input = { kind: 'ask_civic_helper', question: 'How does a bill become law?' };
  const overQuota = await handleAi(request(input), pilot({
    reserve: async () => false,
    fetch: async () => assert.fail('Exhausted quota still contacted the model'),
  }));
  const rateLimited = await handleAi(request(input), pilot({ fetch: async () => new Response(null, { status: 429 }) }));
  const invalid = await handleAi(request(input), pilot({ fetch: async () => new Response('invalid') }));
  assert.equal(overQuota.status, 429);
  assert.equal(rateLimited.status, 429);
  assert.equal(invalid.status, 502);
});
