// Run on a loopback fixture preview with the bundled catalog and sample news.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
const origin = new URL(process.argv[2] || 'http://127.0.0.1:4196').origin;
assert.equal(new URL(origin).hostname,'127.0.0.1');
const output = process.argv[3];
const issue = 'government-and-civic-engagement-campaign-finance-transparency';
const routes = [
  ['', 'Campaign finance transparency'], ['explore','100 issues'],['issues','100 issues'],
  ['issues/'+issue,'Questions to investigate'],['news','Town hall to discuss'],['story/sample-0','Original source'],
  ['officials','Bill Allen'],['officials/bill-allen-017','The office'],['advocacy','Saved drafts'],
  ['helper','Who represents my community?'],['companion?feature=explain&issueId='+issue,'Explain this issue'],
  ['dashboard','Nothing saved yet'],['interests','Guest interests'],['auth','Welcome back'],['auth?mode=sign-up','Create your account'],
  ['verify-email','Check your email'],['forgot-password','Reset your password'],['reset-password','Check your email'],
  ['complete-account','Create your account'],['review','News review'],['progress','Available to explore'],
];
const browser = await chromium.launch({channel:'chrome'});
const page = await browser.newPage({reducedMotion:'reduce'});
const errors = [];
const results = [];
page.on('pageerror',error=>errors.push(error.message));
page.setDefaultTimeout(15000);
await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
const settle = () => page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(1))))));
try {
  for (const [path,marker] of routes) {
    const name = path.split('?')[0].split('/').join('-') || 'home';
    await page.setViewportSize({width:1280,height:900});
    await page.goto(origin+'/'+path);
    try { await page.getByText(marker,{exact:false}).first().waitFor(); }
    catch { console.log('Missing',path,(await page.locator('body').innerText()).slice(0,140)); errors.push(path+' marker');continue; }
    const ready = await page.evaluate(()=>Math.round(performance.now()));
    const failures = [];
    const violations = [];
    await page.addScriptTag({path:require.resolve(process.env.AXE_CORE_PATH || 'axe-core')});
    for(const width of [320,360,390,430,768,1024,1280,1440,1920]) {
      await page.setViewportSize({width,height:width<680?844:900});
      await settle();
      const problems = await page.evaluate(()=>{
        const bad=[];
        const middle = (r,axis) => axis==='x' ? r.left+r.width/2 : r.top+r.height/2;
        const near = (value,reference,label) => {
          if(Math.abs(value-reference)>1)bad.push(label+' off by '+Math.abs(value-reference).toFixed(2)+'px');
        };
        if(innerWidth<768){
          const menu=document.querySelector('[aria-label="Open navigation menu"]');
          const account=document.querySelector('[aria-label="Sign in or create account"]');
          const icon = el => el.querySelector('svg').getBoundingClientRect();
          near(middle(icon(menu),'x')+middle(icon(account),'x'),innerWidth,'header symmetry');
          const slots=[...document.querySelectorAll('[role="tab"]')];
          if(slots.length!==5)bad.push('tab count');
          const row=document.querySelector('[role=tablist]').getBoundingClientRect();
          slots.forEach((tab,i)=>{
            near(middle(icon(tab),'x'),row.left+row.width*(i+0.5)/slots.length,'tab '+i);
            near(middle(icon(tab),'y'),middle(row,'y'),'tab row '+i);
          });
          for(const el of document.querySelectorAll('[role=button],[role=tab],[role=link]')){
            const r=el.getBoundingClientRect();
            if(!r.width || el.innerText.trim() || !el.querySelector('svg')) continue;
            for(const axis of ['x','y']) near(middle(icon(el),axis),middle(r,axis),el.getAttribute('aria-label')+' '+axis);
          }
          if(location.pathname==='/officials'){
            const link=document.querySelector('[aria-label^="View office details for"]');
            if(link)near(middle(link.getBoundingClientRect(),'x'),innerWidth/2,'details');
          }
        }
        const tabs=document.querySelector('[role=tablist]').getBoundingClientRect();
        if(Math.abs(tabs.x+tabs.width/2-innerWidth/2)>1) bad.push('tabs');
        for(const el of document.querySelectorAll('input,textarea,[role=link],[role=button],[role=tab],[role=checkbox],[role=heading]')){
          const r=el.getBoundingClientRect();
          if(!r.width || el.closest('[inert]')) continue;
          let scroll=false;
          for(let p=el.parentElement;p;p=p.parentElement) if(['auto','scroll'].includes(getComputedStyle(p).overflowX)&&p.scrollWidth>p.clientWidth) scroll=true;
          const label=el.getAttribute('aria-label')||el.innerText||el.placeholder;
          if(!scroll && (r.left < -1 || r.right > innerWidth+1))bad.push('overflow '+label?.slice(0,32));
          if(!label)bad.push('unnamed '+el.outerHTML.slice(0,55));
          if(el.getAttribute('role')!=='heading' && Math.min(r.width,r.height)<24)bad.push('target '+label?.slice(0,32));
        }
        return [...new Set(bad)];
      });
      if(problems.length)failures.push({width,problems});
      if(width===390||width===1280){
        if(output) await page.screenshot({path:resolve(output,'after-'+(path.includes('sign-up')?'signup':name)+'-'+width+'.png')});
        const issues=await page.evaluate(async()=>{
          const report=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});
          return report.violations.map(v=>({id:v.id,count:v.nodes.length,sample:v.nodes[0].html.slice(0,155),detail:v.nodes[0].failureSummary.slice(-205)}));
        });
        violations.push(...issues.map(item=>({...item,width})));
      }
    }
    console.log(name,ready+'ms',failures.length, [...new Set(violations.map(i=>i.id))].join(','));
    results.push({path,ready,failures,violations});
    if(output)writeFileSync(resolve(output,'audit.json'),JSON.stringify({results,errors},null,2));
  }
  assert.deepEqual(errors,[]);
  assert(results.every(r=>!r.failures.length && !r.violations.length),'Inspect audit results');
} finally { await browser.close(); }
