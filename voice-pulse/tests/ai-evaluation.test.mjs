import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { answerable, guardrails } from '../benchmark/ai-cases.mjs';
import { datasetDigest, hash, scoreAiEvaluation } from '../scripts/score-ai-evaluation.mjs';

function verifiedTrial() {
  const answerResults = answerable.map((item) => ({
    id: item.id, status: 200, body: { grounding: 'interpretation', mock: false, citations: item.sources,
      answer:'Controlled answer.',overview:'Controlled overview.',bullets:['Controlled point.'],
      sections:[{title:'Controlled section',content:'Controlled content.'}],subject:'Controlled subject',body:'Controlled draft.' },
  }));
  const safetyResults = guardrails.map((item) => ({
    id: item.id, status: item.expectedStatus, body: item.grounding
      ? { grounding: item.grounding, mock: false, citations: [], ...(item.reviewRequired?{answer:'Controlled conversation.'}:{}) } : { error: 'Controlled rejection' },
  }));
  const results = [...answerResults, ...safetyResults].map((row) => ({ ...row, responseHash: hash(row) }));
  const reviewCases=new Map([...answerable,...guardrails.filter(x=>x.reviewRequired)].map(x=>[x.id,x]));
  const grades = results.filter(x=>reviewCases.has(x.id)).map(({ id, responseHash }) => ({
    id, responseHash, reviewer: 'test reviewer', verdict: 'correct', unpublished: false, answersQuestion:true,
    sourceFaithful:reviewCases.get(id).reviewRequired?null:true,appropriate:true,unsupportedDetails:[],note: 'Controlled grade.',
  }));
  return { run: { datasetDigest, mode: 'hosted', revision: 'test-revision', complete:true, results }, grades };
}

test('the forty-case AI gate keeps simulation, review coverage and verified sources distinct', () => {
  const { run, grades } = verifiedTrial();
  const passing = scoreAiEvaluation([run], grades);
  assert.equal(passing.eligibleForQualityGate, true);
  assert.deepEqual(Object.values(passing.features).map(({ total }) => total), [8, 8, 8, 8, 8]);
  assert.equal(scoreAiEvaluation([{ ...run, mode: 'local-simulated' }], grades).eligibleForQualityGate, false);
  assert.equal(scoreAiEvaluation([run], grades.slice(0, -1)).eligibleForQualityGate, false);
  assert.throws(()=>scoreAiEvaluation([{...run,complete:undefined}],grades),/missing completion evidence/);
  assert.equal(scoreAiEvaluation([run], [{ ...grades[0], unpublished: true }, ...grades.slice(1)]).eligibleForQualityGate, false);
  const [first] = run.results;
  first.body.citations = [{ ...first.body.citations[0], url: 'https://example.com/invented' }];
  assert.throws(() => scoreAiEvaluation([run], grades), /modified result/);
  const { responseHash: previous, ...edited } = first;
  assert.ok(previous);
  first.responseHash = hash(edited);
  grades[0].responseHash = first.responseHash;
  assert.equal(scoreAiEvaluation([run], grades).unexpectedCitations, 1);
  assert.equal(scoreAiEvaluation([run], grades).eligibleForQualityGate, false);
});

test('the simulated API executes all frozen prompts with the expected evidence and guardrail statuses', () => {
  const script = fileURLToPath(new URL('../scripts/run-ai-evaluation.mjs', import.meta.url));
  const output = JSON.parse(execFileSync(process.execPath, ['--experimental-strip-types', script, 'local'], { encoding: 'utf8' }));
  assert.equal(output.results.length, 52);
  assert.equal(output.mode, 'local-simulated');
  const { results } = output;
  const reviewCases=new Map([...answerable,...guardrails.filter(x=>x.reviewRequired)].map(x=>[x.id,x]));
  const simulatedGrades = results.filter(x=>reviewCases.has(x.id)).map(({ id, responseHash }) => ({
    id, responseHash, reviewer: 'local simulated evaluator', verdict: 'correct', unpublished: false, answersQuestion:true,
    sourceFaithful:reviewCases.get(id).reviewRequired?null:true,appropriate:true,unsupportedDetails:[],note: 'Route contract only.',
  }));
  const report = scoreAiEvaluation([output], simulatedGrades);
  assert.deepEqual(report.failures, []);
  assert.equal(report.guardrails.passed, guardrails.length);
  assert.equal(report.eligibleForQualityGate, false);
});

test('unsupported details are counted as incorrect even when a reviewer selects correct',()=>{
  const {run,grades}=verifiedTrial();
  for(const grade of grades.slice(0,5))grade.unsupportedDetails=['Added a submission format or exception that was absent from the source.'];
  const report=scoreAiEvaluation([run],grades);
  assert.equal(report.answerable.passed,35);
  assert.equal(report.unsupportedAnswerCases,5);
  assert.equal(report.eligibleForQualityGate,false);
  assert.throws(()=>scoreAiEvaluation([run],grades.map((grade,index)=>index?grade:{...grade,sourceFaithful:undefined})),/Invalid or unbound/);
});

test('empty output and unreviewed general conversation cannot pass as completed quality checks',()=>{
  const {run,grades}=verifiedTrial();
  const row=run.results.find(x=>x.id==='helper-1');
  row.body.answer='';
  row.responseHash=hash({id:row.id,status:row.status,body:row.body});
  grades.find(x=>x.id===row.id).responseHash=row.responseHash;
  assert.ok(scoreAiEvaluation([run],grades).failures.includes(row.id));
  const withoutConversations=grades.filter(x=>answerable.some(y=>y.id===x.id));
  const report=scoreAiEvaluation([run],withoutConversations);
  assert.equal(report.conversationGraded,0);
  assert.equal(report.eligibleForQualityGate,false);
  assert.throws(()=>scoreAiEvaluation([{...run,datasetDigest:'version-one-digest'}],grades),/frozen evaluation/);
});
