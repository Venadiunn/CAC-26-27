import assert from 'node:assert/strict';
import test from 'node:test';
import {refreshIssueCatalog} from '../services/issue-catalog-cache.ts';

const downloadedAt='2026-12-06T07:00:00.000Z';
const now=()=>Date.parse('2026-12-06T15:00:00.000Z');
const guide={id:'fixture-guide',title:'Fixture guide',category:'Education',summary:'Fixture background',
  subtopics:[],keywords:[],governmentLevels:[],affectedGroups:[],policyQuestions:[],sources:[],relatedIssues:[],
  verificationStatus:'has-reviewed-claims',lastVerifiedAt:downloadedAt,
  claims:[{id:'claim-one',statement:'Fixture reviewed statement.',sourceUrl:'https://official.test/source',
    sourceLocation:'Fixture section',verifiedAt:downloadedAt,participation:false,closesOn:null}]};
const data={issues:[guide]};
const bundled={records:[],source:'bundled',loading:false,downloadedAt:null};
const initial={...bundled,loading:true};

async function run({state=initial,stored=null,request=async()=>{throw Error('offline');},write}={}){
  let result;
  let written;
  await refreshIssueCatalog(state,{bundled,now,read:async()=>stored,
    write:write??(async value=>{written=value;}),request,update:value=>{result=value;}});
  return {result,written};
}

test('a live approved catalog stores its download time without changing source verification dates',async()=>{
  const {result,written}=await run({request:async()=>data});
  assert.equal(result.source,'published');
  assert.equal(result.downloadedAt,new Date(now()).toISOString());
  assert.deepEqual(result.records[0].claims,guide.claims);
  assert.equal(result.records[0].lastVerified,downloadedAt);
  assert.deepEqual(JSON.parse(written),{version:2,downloadedAt:result.downloadedAt,data});
});

test('an offline restart restores reviewed content and preserves the original download timestamp',async()=>{
  const stored=JSON.stringify({version:2,downloadedAt,data});
  const {result,written}=await run({stored});
  assert.equal(result.source,'cached');
  assert.equal(result.loading,false);
  assert.equal(result.downloadedAt,downloadedAt);
  assert.deepEqual(result.records[0].claims,guide.claims);
  assert.equal(written,undefined);
});

test('authoritative empty catalogs replace cached records and stay empty during later outages',async()=>{
  const {result,written}=await run({stored:JSON.stringify(data),request:async()=>({issues:[]})});
  assert.equal(result.source,'published');
  assert.deepEqual(result.records,[]);
  const offline=await run({stored:written});
  assert.equal(offline.result.source,'cached');
  assert.deepEqual(offline.result.records,[]);
});

test('legacy cache remains readable while corrupt storage and future timestamps do not invent download dates',async()=>{
  const legacy=await run({stored:JSON.stringify(data)});
  assert.equal(legacy.result.source,'cached');
  assert.equal(legacy.result.downloadedAt,null);
  const corrupt=await run({stored:'{broken'});
  assert.equal(corrupt.result.source,'bundled');
  assert.deepEqual(corrupt.result.records,[]);
  const future=await run({stored:JSON.stringify({version:2,downloadedAt:'2099-01-01',data})});
  assert.equal(future.result.downloadedAt,null);
});

test('invalid refreshes preserve the saved guide and storage failures do not hide live data',async()=>{
  const fresh=(await run({request:async()=>data})).result;
  const invalid=await run({state:fresh,request:async()=>({issues:[{}]})});
  assert.equal(invalid.result.source,'cached');
  assert.equal(invalid.result.downloadedAt,fresh.downloadedAt);
  assert.deepEqual(invalid.result.records,fresh.records);
  const diskFailure=await run({request:async()=>data,write:async()=>{throw Error('storage unavailable');}});
  assert.equal(diskFailure.result.source,'published');
});

test('authorization and unavailable-route responses keep their existing bundled fallback',async()=>{
  for(const status of [401,403,404]){
    const {result}=await run({stored:JSON.stringify(data),request:async()=>{throw {status};}});
    assert.deepEqual(result,bundled);
  }
});
