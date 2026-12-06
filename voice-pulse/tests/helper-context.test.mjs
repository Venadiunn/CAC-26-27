import assert from 'node:assert/strict';
import test from 'node:test';
import { approvedAiContext } from '../cloudflare/helper-context.ts';
import { handleAi } from '../server/ai.ts';

const article={id:'fixture-story',title:'Official fixture record',sourceName:'Official publisher',
  canonicalUrl:'https://dnr.mo.gov/public-notice/123',publishedAt:null,
  evidence:[{kind:'decision',text:'The board will review the proposal.',start:0,end:40}]};
const issue={id:'fixture-guide',title:'Fixture guide',summary:'Catalog background.',claims:[{
  id:'claim-one',statement:'The official board reviews the proposal.',sourceUrl:'https://dnr.mo.gov/public-notice/123',
  sourceLocation:'Overview',verifiedAt:new Date().toISOString(),participation:false,closesOn:null,
}]};
const request=(input)=>new Request('https://helper.test/api/ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});

test('all five AI actions use server-loaded approved context and one shared generator contract',async()=>{
  for(const kind of ['summarize_article','explain_issue','ask_companion','ask_civic_helper','generate_advocacy_draft']){
    const paths=[];
    const context=approvedAiContext({fetch:async(url)=>{
      const path=new URL(url).pathname;paths.push(path);
      return Response.json(path.includes('/news/')?{article}:{issue,relatedStories:[article,{...article,id:'link-only',evidence:[]}]});
    }});
    let calls=0;
    const input={kind,question:'What does the approved record establish?',
      ...(kind==='summarize_article'?{articleId:article.id}:{issueId:issue.id}),
      personalPerspective:'I care about this proposal.',requestedAction:'Please review the public input.',
      article:{evidence:[{text:'Unpublished client claim'}]},issue:{claims:['Unpublished client claim']}};
    const result=await handleAi(request(input),{mode:'pilot',actor:'tester',...context,generate:async(messages,actor)=>{
      calls++;assert.equal(actor,'tester');
      assert.ok(!messages[1].content.includes('Unpublished client claim'));
      const evidence=JSON.parse(messages[1].content).evidence;
      if(kind==='generate_advocacy_draft')assert.deepEqual(evidence,[]);
      else assert.ok(evidence.some(x=>x.id===(kind==='summarize_article'?article.id:'issue-claim-claim-one')));
      return {response:{status:'ok',sourceIds:kind==='generate_advocacy_draft'?[]:[evidence[0].id],
        answer:'The official board reviews the proposal.',overview:'The board will review the proposal.',
        bullets:['The proposal is under review.'],sections:[{title:'Approved record',content:'The board reviews the proposal.'}],
        caution:'Check the original record.',subject:'Public input',body:'Please review the public input.'}};
    }});
    assert.equal(result.status,200,kind+' '+await result.clone().text());
    assert.equal(calls,1);
    assert.equal(paths.length,1,'issue context is fetched once per request');
  }
});

test('missing published guides and service outages never revive a bundled guide',async()=>{
  const input={kind:'explain_issue',issueId:'education-school-funding-formulas'};
  for(const [status,expected]of [[404,404],[503,503]]){
    const context=approvedAiContext({fetch:async()=>Response.json({error:'not available'},{status})});
    const response=await handleAi(request(input),{mode:'pilot',actor:'tester',...context,generate:async()=>assert.fail('Unavailable context reached AI')});
    assert.equal(response.status,expected);
    if(status===503)assert.equal((await response.json()).code,'AI_CONTEXT_UNAVAILABLE');
  }
});

test('related link-only stories supply no AI evidence and mismatched server IDs fail closed',async()=>{
  const context=approvedAiContext({fetch:async()=>Response.json({issue,relatedStories:[{...article,evidence:[]}]})});
  assert.deepEqual(await context.loadIssueEvidence(issue.id),[]);
  const invalid=approvedAiContext({fetch:async()=>Response.json({issue:{...issue,id:'other'},relatedStories:[]})});
  await assert.rejects(invalid.loadIssue(issue.id),/incomplete/);
});
