import assert from 'node:assert/strict';
import test from 'node:test';
import {evaluationIntervalMs,runHostedEvaluationBatch} from '../scripts/ai-evaluation-runner.mjs';
import {datasetDigest,hash,scoreAiEvaluation} from '../scripts/score-ai-evaluation.mjs';

const selected=Array.from({length:3},(_,index)=>({id:'case-'+(index+1),input:{kind:'ask_civic_helper',question:'Synthetic evaluation question'}}));
function setup(overrides={}){
  let time=0;
  const starts=[],snapshots=[],delays=[];
  const options={selected,origin:new URL('https://voice-pulse-evaluation.example.workers.dev'),token:'SYNTHETIC-SECRET',revision:'fixture-revision',datasetDigest,
    clock:()=>time,wait:async(ms)=>{delays.push(ms);time+=ms;},checkpoint:async(snapshot)=>snapshots.push(snapshot),
    fetcher:async()=>{starts.push(time);time+=100;return Response.json({answer:'Controlled response'});},...overrides};
  return {options,starts,snapshots,delays};
}

test('hosted requests are serial, paced and checkpointed before and after each call',async()=>{
  const fixture=setup();
  const run=await runHostedEvaluationBatch(fixture.options);
  assert.equal(run.complete,true);
  assert.deepEqual(fixture.starts,[0,evaluationIntervalMs,evaluationIntervalMs*2]);
  assert.deepEqual(fixture.delays,[evaluationIntervalMs-100,evaluationIntervalMs-100]);
  assert.equal(fixture.snapshots.length,8);
  assert.ok(fixture.snapshots.some(x=>x.inFlight==='case-2'&&x.results.length===1));
  assert.equal(fixture.snapshots[0].complete,false);
  assert.equal(fixture.snapshots.at(-1).complete,true);
  assert.equal(fixture.snapshots[0].results.length,0,'saved snapshots are not mutated by later calls');
  for(const {responseHash,...result}of run.results)assert.equal(responseHash,hash(result));
  assert.ok(!JSON.stringify(run).includes('SYNTHETIC-SECRET'));
});

test('quota and authorization interruptions retain completed results and never retry',async()=>{
  for(const status of [302,401,403,429,503]){
    let calls=0;
    const fixture=setup({fetcher:async()=>++calls===1?Response.json({answer:'First response'}):new Response('Private provider or login text',{status})});
    const run=await runHostedEvaluationBatch(fixture.options);
    assert.equal(calls,2);
    assert.equal(run.complete,false);
    assert.equal(run.results.length,1);
    assert.equal(run.interruption.caseId,'case-2');
    assert.equal(run.interruption.status,status);
    assert.equal(fixture.snapshots.at(-1).interruption.status,status);
    assert.ok(!JSON.stringify(run).includes('Private provider'));
    assert.throws(()=>scoreAiEvaluation([run],[]),/Interrupted evaluation/);
  }
});

test('transport failures and invalid JSON are captured without leaking exception or response text',async()=>{
  for(const mode of ['transport','timeout','json']){
    let calls=0;
    const fixture=setup({fetcher:async()=>{
      if(++calls===1)return Response.json({answer:'First response'});
      if(mode==='json')return new Response('SYNTHETIC-SECRET not JSON');
      if(mode==='timeout')throw new DOMException('SYNTHETIC-SECRET','TimeoutError');
      throw Error('SYNTHETIC-SECRET connection details');
    }});
    const run=await runHostedEvaluationBatch(fixture.options);
    assert.equal(run.results.length,1);
    assert.equal(run.complete,false);
    assert.equal(calls,2);
    assert.equal(run.interruption.reason,mode==='json'?'invalid-json':mode==='timeout'?'request-timeout':'transport-unavailable');
    assert.ok(!JSON.stringify(fixture.snapshots).includes('SYNTHETIC-SECRET'));
  }
});

test('AI validation failures remain scored responses instead of being silently retried',async()=>{
  let calls=0;
  const fixture=setup({fetcher:async()=>++calls===1?Response.json({error:'Invalid model answer'},{status:502}):Response.json({answer:'Next response'})});
  const run=await runHostedEvaluationBatch(fixture.options);
  assert.equal(run.complete,true);
  assert.equal(calls,3);
  assert.equal(run.results[0].status,502);
});

test('checkpoint failure stops before another request and preserves the original interruption',async()=>{
  let calls=0;
  const before=setup({checkpoint:async()=>{throw Error('Disk unavailable');},fetcher:async()=>{calls++;}});
  const stopped=await runHostedEvaluationBatch(before.options);
  assert.equal(calls,0);
  assert.equal(stopped.interruption.reason,'checkpoint-unavailable');
  let writes=0;
  const after=setup({checkpoint:async()=>{if(++writes===3)throw Error('Disk unavailable');},fetcher:async()=>{calls++;return Response.json({answer:'First'});}});
  const partial=await runHostedEvaluationBatch(after.options);
  assert.equal(calls,1);
  assert.equal(partial.results.length,1);
  assert.equal(partial.complete,false);
  writes=0;
  const both=setup({checkpoint:async()=>{if(++writes===3)throw Error('Disk unavailable');},fetcher:async()=>new Response('',{status:429})});
  const interrupted=await runHostedEvaluationBatch(both.options);
  assert.equal(interrupted.interruption.reason,'rate-limited');
  assert.equal(interrupted.checkpointUnavailable,true);
});
