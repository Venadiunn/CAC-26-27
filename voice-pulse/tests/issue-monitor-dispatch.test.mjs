import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import test from 'node:test';
import {build} from 'esbuild';

test('the regular intake Cron dispatches due issue watches only when monitoring is enabled', async()=>{
  const bundle=await build({entryPoints:['./cloudflare/pilot.ts'],bundle:true,write:false,format:'esm',platform:'node',plugins:[{
    name:'test-worker-base',setup(builder){
      builder.onResolve({filter:/^cloudflare:workers$/},()=>({path:'base',namespace:'test'}));
      builder.onLoad({filter:/.*/,namespace:'test'},()=>({contents:'export class DurableObject {}',loader:'js'}));
    },
  }]});
  const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
  const scheduledTime=Date.parse('2026-12-06T14:00:00.000Z');
  const jobs=[];
  let reads=0;
  const DB={prepare(sql){
    assert.match(sql,/SELECT id FROM issue_source_watches/);
    return {bind(at){assert.equal(at,new Date(scheduledTime).toISOString());return {all:async()=>{reads++;return {results:[{id:'watch-one'}]};}};}};
  }};
  const env={DB,PUBLISHED_DB:{},NEWS_QUEUE:{sendBatch:async batch=>jobs.push(...batch)},
    ISSUE_SOURCE_MONITOR_ENABLED:'true',NEWS_INGESTION_ENABLED:'false'};
  await worker.scheduled({cron:'0 */2 * * *',scheduledTime},env);
  assert.deepEqual(jobs,[{body:{kind:'issue-source',watchId:'watch-one',observedAt:'2026-12-06T14:00:00.000Z'}}]);
  assert.equal(reads,1);
  jobs.length=0;
  await worker.scheduled({cron:'0 */2 * * *',scheduledTime},{...env,ISSUE_SOURCE_MONITOR_ENABLED:'false'});
  assert.equal(jobs.length,0);
  assert.equal(reads,1);
});
