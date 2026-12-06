import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { recordAiFailure, recordAiReceipt, reportAiResponse } from '../cloudflare/ai-reports.ts';
import { aiFailureMessage } from '../lib/ai-errors.ts';
import { handleAi } from '../server/ai.ts';

test('citation failures retain only fixed diagnostic categories from API through SQLite', async (t) => {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  for (const name of ['0013_ai_failures.sql', '0014_ai_evidence_diagnostics.sql']) {
    sqlite.exec(readFileSync(new URL('../cloudflare/migrations/' + name, import.meta.url), 'utf8'));
  }
  const statement = (sql, values = []) => ({ bind: (...params) => statement(sql, params),
    run: async () => sqlite.prepare(sql).run(...values) });
  const cases = [
    [{ status: 'ok', sourceIds: 'private malformed citation' }, 'invalid_source_ids'],
    [{ status: 'ok', sourceIds: ['controlled', 'private extra source'] }, 'too_many_source_ids'],
    [{ status: 'ok', sourceIds: ['private invented source'] }, 'unknown_source_id'],
    [{ status: 'private invalid status', sourceIds: ['controlled'] }, 'invalid_evidence_status'],
    [{ status: 'ok', sourceIds: [] }, 'missing_citation'],
  ];
  for (const [payload, diagnostic] of cases) {
    const response = await handleAi(new Request('https://evaluation.test/api/ai', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'ask_companion', articleId: 'controlled', question: 'Has the board voted?' }),
    }), { mode: 'pilot', actor: 'controlled-actor',
      loadArticle: async () => ({ id: 'controlled', title: 'Controlled hearing', sourceName: 'Fictional public office',
        canonicalUrl: 'https://example.com/controlled', evidence: [{ text: 'The board scheduled a hearing. It has not voted.' }] }),
      generate: async () => ({ response: { ...payload, answer: 'private generated answer' } }),
    });
    assert.equal(response.status, 502);
    const body = await (await recordAiFailure(response, { prepare: statement })).json();
    assert.equal(body.code, 'AI_EVIDENCE_INVALID');
    assert.equal(body.diagnostic, diagnostic);
    assert.equal(body.autoReport, 'recorded');
    assert.ok(!JSON.stringify(body).includes('private'));
    const row = sqlite.prepare('SELECT * FROM ai_failures WHERE request_id=?').get(body.requestId);
    assert.equal(row.diagnostic, diagnostic);
    assert.ok(!JSON.stringify(row).includes('private'));
  }
  assert.equal(sqlite.prepare('SELECT count(*) AS total FROM ai_failures').get().total, 5);
  assert.throws(() => sqlite.prepare('UPDATE ai_failures SET diagnostic=?').run('private raw payload'), /CHECK/);

  const forged = { requestId: '33333333-3333-4333-8333-333333333333', code: 'AI_EVIDENCE_INVALID',
    diagnostic: 'private unapproved diagnostic', stage: 'validation', feature: 'ask_companion' };
  await recordAiFailure(Response.json(forged, { status: 502 }), { prepare: statement });
  assert.equal(sqlite.prepare('SELECT diagnostic FROM ai_failures WHERE request_id=?').get(forged.requestId).diagnostic, null);
});

test('additive citation diagnostics preserve basic reporting on an older database schema', async (t) => {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(readFileSync(new URL('../cloudflare/migrations/0013_ai_failures.sql', import.meta.url), 'utf8'));
  const statement = (sql, values = []) => ({ bind: (...params) => statement(sql, params),
    run: async () => sqlite.prepare(sql).run(...values) });
  const payload = { requestId: '44444444-4444-4444-8444-444444444444', code: 'AI_EVIDENCE_INVALID',
    diagnostic: 'unknown_source_id', stage: 'validation', feature: 'ask_companion' };
  const body = await (await recordAiFailure(Response.json(payload, { status: 502 }), { prepare: statement })).json();
  assert.equal(body.autoReport, 'recorded');
  assert.equal(sqlite.prepare('SELECT code FROM ai_failures').get().code, 'AI_EVIDENCE_INVALID');
});

test('a provider timeout reaches storage and the client message through the complete failure path', async (t) => {
  const sqlite = new DatabaseSync(':memory:');
  t.after(()=>sqlite.close());
  sqlite.exec(readFileSync(new URL('../cloudflare/migrations/0013_ai_failures.sql',import.meta.url),'utf8'));
  const statement=(sql,values=[])=>({bind:(...params)=>statement(sql,params),run:async()=>sqlite.prepare(sql).run(...values)});
  const response=await handleAi(new Request('https://helper.test/api/ai',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'ask_civic_helper',question:'Hello'}),
  }),{mode:'pilot',actor:'synthetic',generate:async()=>{throw new DOMException('sensitive provider details','TimeoutError');}});
  const body=await (await recordAiFailure(response,{prepare:statement})).json();
  const row=sqlite.prepare('SELECT * FROM ai_failures WHERE request_id=?').get(body.requestId);
  assert.equal(row.code,'AI_TIMEOUT');
  assert.equal(row.http_status,504);
  assert.equal(body.autoReport,'recorded');
  assert.match(aiFailureMessage(body),/took too long/);
  assert.match(aiFailureMessage(body),new RegExp(body.requestId));
  assert.ok(!JSON.stringify(row).includes('sensitive'));
});

test('automatic failure reports are idempotent, bounded, private and fail independently', async (t) => {
  const sqlite = new DatabaseSync(':memory:');
  t.after(()=>sqlite.close());
  sqlite.exec(readFileSync(new URL('../cloudflare/migrations/0013_ai_failures.sql',import.meta.url),'utf8'));
  const statement = (sql, values=[])=>({bind:(...params)=>statement(sql,params),run:async()=>sqlite.prepare(sql).run(...values)});
  const db = {prepare:statement};
  const id='11111111-1111-4111-8111-111111111111';
  const payload={requestId:id,code:'AI_TIMEOUT',stage:'provider',feature:'ask_civic_helper',elapsedMs:25000,error:'Timeout',prompt:'private prompt',answer:'private answer'};
  const failure=()=>Response.json(payload,{status:504});
  const recorded=await recordAiFailure(failure(),db);
  assert.equal(recorded.status,504);
  assert.equal((await recorded.json()).autoReport,'recorded');
  await recordAiFailure(failure(),db);
  const rows=sqlite.prepare('SELECT * FROM ai_failures').all();
  assert.equal(rows.length,1);
  assert.deepEqual(Object.keys(rows[0]).sort(),['request_id','code','stage','feature','http_status','elapsed_ms','created_at'].sort());
  assert.ok(!JSON.stringify(rows).includes('private'));
  sqlite.prepare("UPDATE ai_failures SET created_at=datetime('now','-31 days')").run();
  await recordAiFailure(Response.json({...payload,requestId:'22222222-2222-4222-8222-222222222222'},{status:504}),db);
  assert.equal(sqlite.prepare('SELECT count(*) AS total FROM ai_failures').get().total,1);
  const broken={prepare:()=>{throw new Error('private database failure');}};
  const unavailable=await recordAiFailure(failure(),broken);
  assert.equal(unavailable.status,504);
  const body=await unavailable.json();
  assert.equal(body.autoReport,'unavailable');
  assert.equal(body.requestId,id);
  assert.match(aiFailureMessage(body),/could not be confirmed/);
  assert.match(aiFailureMessage({...payload,autoReport:'recorded'}),/saved automatically/);
  assert.equal(aiFailureMessage({code:'invented',error:'private'}),undefined);
  const expected=Response.json({error:'limit'},{status:429});
  assert.equal(await recordAiFailure(expected,broken),expected);
});

test('reports require a recent response owned by the actor and retain no prompt or answer', async (t) => {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(readFileSync(new URL('../cloudflare/migrations/0002_ai_reports.sql', import.meta.url), 'utf8'));
  const statement = (sql, values = []) => ({
    bind: (...params) => statement(sql, params),
    first: async () => sqlite.prepare(sql).get(...values) ?? null,
    run: async () => sqlite.prepare(sql).run(...values),
  });
  const db = { prepare: statement };
  const id = '11111111-1111-4111-8111-111111111111';
  const actor = 'a'.repeat(64);
  const response = Response.json({ requestId: id, answer: 'Do not retain this answer.' });
  await recordAiReceipt(response, db, actor);
  assert.equal((await response.json()).requestId, id);
  const request = (reason = 'other', method = 'POST') => new Request('https://helper.test/api/ai/report', {
    method, headers: { 'Content-Type': 'application/json' },
    ...(method === 'POST' ? { body: JSON.stringify({ requestId: id, reason }) } : {}),
  });
  assert.equal((await reportAiResponse(request(), db, 'b'.repeat(64))).status, 404);
  assert.equal((await reportAiResponse(request('invalid'), db, actor)).status, 400);
  assert.equal((await reportAiResponse(request('other', 'GET'), db, actor)).status, 405);
  assert.equal((await reportAiResponse(request(), db, actor)).status, 202);
  assert.equal((await reportAiResponse(request(), db, actor)).status, 202);
  assert.deepEqual({ ...sqlite.prepare('SELECT * FROM ai_reports').get(), reported_at: '' }, {
    request_id: id, reason: 'other', reported_at: '',
  });
  sqlite.prepare("UPDATE ai_response_receipts SET created_at = datetime('now', '-8 days')").run();
  assert.equal((await reportAiResponse(request(), db, actor)).status, 404);
  assert.equal(sqlite.prepare('SELECT count(*) AS total FROM ai_reports').get().total, 1);
});
