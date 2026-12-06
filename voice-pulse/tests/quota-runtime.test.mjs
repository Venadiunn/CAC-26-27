import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { Buffer } from 'node:buffer';

test('concurrent reservations cannot overspend and duplicate settlements cannot create credit', async () => {
  const bundle = await build({entryPoints:['./cloudflare/quota.ts'],bundle:true,write:false,format:'esm',platform:'node',plugins:[{
    name:'test-durable-object-base',setup(builder){
      builder.onResolve({filter:/^cloudflare:workers$/},()=>({path:'base',namespace:'test'}));
      builder.onLoad({filter:/.*/,namespace:'test'},()=>({contents:'export class DurableObject { constructor(ctx) { this.ctx = ctx; } }',loader:'js'}));
    },
  }]});
  const { ModelQuota } = await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
  const values=new Map();
  const tx={get:async key=>structuredClone(values.get(key)),put:async(key,value)=>{values.set(key,structuredClone(value));}};
  let pending=Promise.resolve();
  const storage={...tx,transaction:fn=>{const next=pending.then(()=>fn(tx));pending=next.catch(()=>{});return next;}};
  const quota=new ModelQuota({storage});
  const reserve=()=>quota.fetch(new Request('https://quota.internal/reserve',{method:'POST',headers:{'X-Voice-Actor':'a'.repeat(64),'X-Voice-Neurons':'2000'}}));
  const responses=await Promise.all(Array.from({length:8},reserve));
  assert.equal(responses.filter(r=>r.status===200).length,4);
  const accepted=await Promise.all(responses.filter(r=>r.ok).map(r=>r.json()));
  assert.equal(values.get('usage').reservedNeurons,8000);
  const rejected=await responses.find(r=>r.status===429).json();
  assert.equal(rejected.reason,'shared_compute_limit');
  assert.ok(rejected.resetAt);
  const settle=(reservationId)=>quota.fetch(new Request('https://quota.internal/settle',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reservationId,neurons:25})}));
  await Promise.all([settle(accepted[0].reservationId),settle(accepted[0].reservationId),settle(accepted[1].reservationId)]);
  assert.equal(values.get('usage').reservedNeurons,4050);
  assert.equal(values.get('usage').actors['a'.repeat(64)],4);
});
