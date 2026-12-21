// Public-mode local export with the sample news feed. External traffic is blocked.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
const origin = new URL(process.argv[2] || 'http://127.0.0.1:4200').origin;
assert.equal(new URL(origin).hostname,'127.0.0.1');
const output = process.argv[3];
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
page.setDefaultTimeout(15000);
const errors = [];
page.on('pageerror', e => errors.push(e.message));
let aiCalls = 0;
await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==origin)return route.abort();
  if(url.pathname.startsWith('/api/ai'))aiCalls++;
  return route.continue();
});
const goto = path => page.goto(origin + path);
const by = (role,name) => page.getByRole(role,{name,exact:true});
const click = name => by('button',name).click();
const text = name => page.getByText(name,{exact:true}).first().waitFor();
const issue = 'government-and-civic-engagement-campaign-finance-transparency';
async function inspect(state) {
  await page.addScriptTag({path:require.resolve(process.env.AXE_CORE_PATH || 'axe-core')});
  for(const width of [320,360,390,430,768,1024,1280,1440,1920]){
    await page.setViewportSize({width,height:width<680?844:900});
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(1))))));
    const bad=await page.evaluate(()=>Array.from(document.querySelectorAll('[role=link],[role=button],[role=heading],[role=tab]')).filter(e=>{
      const r=e.getBoundingClientRect();
      return r.width && (r.x < -1 || r.right>innerWidth+1 || e.scrollWidth>e.clientWidth+2);
    }).map(e=>e.innerText));
    assert.deepEqual(bad,[],state+' '+width+' overflow: '+bad);
    if([390,1280].includes(width)){
      if(output)await page.screenshot({path:resolve(output,state+'-'+width+'.png')});
      const violations=await page.evaluate(async()=> (await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})).violations.map(v=>v.id));
      assert.deepEqual(violations,[]);
    }
  }
  await page.setViewportSize({width:390,height:844});
}
try {
  await goto('/dashboard');
  await text('Nothing saved yet');
  await inspect('empty');
  await click('Sign in');
  await page.waitForURL(u=>u.pathname==='/auth' && u.searchParams.get('next')==='/dashboard');
  console.log('Empty Saved, sign-in return path and nine widths passed');
  await goto('/issues/'+issue);
  await click('Save issue');
  await by('button','Saved issue').waitFor();
  await goto('/story/sample-0');
  await click('Save article');
  await by('button','Saved').waitFor();
  await goto('/advocacy?issueId='+issue);
  await click('Fill message template');
  await by('textbox','Subject').fill('Question about campaign finance');
  await by('textbox','Message body').fill('Where can I find the latest public filings?');
  await click('Save draft');
  await text('Question about campaign finance');
  await goto('/dashboard');
  await text('Question about campaign finance');
  await text('Campaign finance transparency');
  await text('Town hall to discuss a safer walk to school');
  await inspect('saved');
  await by('link','Edit draft: Question about campaign finance').click();
  await text('Edit saved draft');
  const body=by('textbox','Message body');
  assert.equal(await body.inputValue(),'Where can I find the latest public filings?');
  await body.fill('Updated message for review.');
  await click('Update draft');
  await text('Updated message for review.');
  await page.reload();
  await text('Edit saved draft');
  assert.equal(await body.inputValue(),'Updated message for review.');
  assert.equal(await by('button','Edit draft').count(),1);
  console.log('Saved issue, article, draft, direct edit, update, reload and nine widths passed');
  for(const [path,feature] of [['/helper','Civic Helper'],['/companion?feature=explain&issueId='+issue,'the Issue Explainer'],['/story/sample-0','AI summaries'],['/advocacy','AI drafts']]){
    await goto(path);
    await text('Sign in to use '+feature);
    const preview=page.locator('[inert][aria-hidden="true"]');
    const details=await preview.evaluate(el=>{
      const control=el.querySelector('[tabindex="0"],input,textarea');
      control?.focus();
      return [getComputedStyle(el).filter,getComputedStyle(el).pointerEvents,el.contains(document.activeElement),!!control];
    });
    assert.deepEqual(details,['blur(5px)','none',false,true]);
    if(feature==='Civic Helper' && output)await page.screenshot({path:resolve(output,'protected-390.png')});
    await click('Sign in');
    await page.waitForURL(url=>url.pathname==='/auth');
    const destination=new URL(new URL(page.url()).searchParams.get('next'),origin);
    const expected=new URL(path,origin);
    assert.equal(destination.pathname,expected.pathname);
    expected.searchParams.forEach((v,k)=>assert.equal(destination.searchParams.get(k),v));
  }
  assert.equal(aiCalls,0);
  assert.deepEqual(errors,[]);
  console.log('Four protected previews, blur, pointer, focus, return context and no guest AI requests passed');
} catch(error) {
  console.log(page.url(),(await page.locator('body').innerText()).slice(0,480),errors);
  throw error;
} finally {await browser.close();}
