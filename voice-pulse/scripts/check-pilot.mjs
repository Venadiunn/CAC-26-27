// Simulate two devices and two accounts in isolated contexts. No real sign-in or AI traffic.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
const base = new URL(process.argv[2] || 'http://127.0.0.1:4195');
assert.equal(base.hostname,'127.0.0.1');
const browser = await chromium.launch({channel:'chrome'});
const issue = 'government-and-civic-engagement-campaign-finance-transparency';
const cloud = new Map();
const errors = [];
let calls = 0;
async function device(width) {
  const context = await browser.newContext({viewport:{width,height:850}});
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror',e=>errors.push(e.message));
  let user;
  await context.route('**/*',route=>{
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    if(url.origin === 'https://example.com')return route.fulfill({body:'Local source stand-in'});
    if(url.origin !== base.origin)return route.abort();
    if(p==='/auth/v1/token'){
      user = req.postDataJSON().email.split('@')[0];
      return route.fulfill({json:{access_token:'fixture-'+user,refresh_token:'sample',expires_in:3600,
        token_type:'bearer',user:{id:user,email:user+'@example.test',app_metadata:{},user_metadata:{}}}});
    }
    if(p==='/auth/v1/logout')return route.fulfill({status:204});
    if(p==='/rest/v1/account_profiles')return route.fulfill({json:[{username:user,completed_at:'2026-01-01'}]});
    if(p==='/rest/v1/civic_interests'){
      assert.equal(req.headers().authorization,'Bearer fixture-'+user);
      if(req.method()==='POST'){
        const body=req.postDataJSON();
        assert.equal(body.user_id,user);
        cloud.set(user,body.topics);
        return route.fulfill({status:201});
      }
      assert.equal(url.searchParams.get('user_id'),'eq.'+user);
      return route.fulfill({json:cloud.has(user)?[{topics:cloud.get(user)}]:[]});
    }
    if(p.startsWith('/rest/'))return route.fulfill({json:[]});
    if(p==='/api/ai'){
      calls++;
      assert.equal(req.headers().authorization,'Bearer fixture-'+user);
      assert.equal(req.postDataJSON().issueId,issue);
      return route.fulfill({json:{sections:[{title:'Local explanation',content:'Test only.'}],citations:[{title:'Source test',url:'https://example.com/citation'}]}});
    }
    return route.continue();
  });
  const goto = path => page.goto(base.origin+path);
  const button = name => page.getByRole('button',{name,exact:true});
  const click = name => button(name).click();
  const checkbox = name=>page.getByRole('checkbox',{name,exact:true});
  const login = async name=>{
    await page.getByLabel('Username or email address',{exact:true}).fill(name+'@example.test');
    await page.getByLabel('Password',{exact:true}).fill('local-only');
    await click('Sign in');
  };
  const interests = async () => {
    await goto('/interests');
    await page.getByText('Your interests sync with your account.',{exact:true}).waitFor();
  };
  return {page,goto,button,click,checkbox,login,interests};
}
try{
  const one=await device(390);
  await one.goto('/helper');
  await one.page.getByText('Sign in to use Civic Helper',{exact:true}).waitFor();
  assert.equal(await one.button('Send message').count(),0);
  await one.goto('/companion?feature=explain&issueId='+issue);
  await one.page.getByText('Sign in to use the Issue Explainer',{exact:true}).waitFor();
  assert.equal(calls,0);
  await one.click('Sign in');
  await one.login('reader');
  await one.page.waitForURL(url=>url.pathname==='/companion' && url.searchParams.get('issueId')===issue);
  await one.click('Explain this issue');
  const popup=one.page.waitForEvent('popup');
  await one.click('1. Source test');
  const source=await popup;
  await source.waitForURL('https://example.com/citation');
  await source.close();
  assert.equal(calls,1);
  await one.interests();
  await one.checkbox('Education').click();
  await one.click('Save interests');
  await one.page.getByText('Your interests sync with your account.').waitFor();
  assert.deepEqual(cloud.get('reader'),['education']);
  const two=await device(1280);
  await two.goto('/auth?next=/dashboard');
  await two.login('reader');
  await two.page.waitForURL(base.origin+'/dashboard');
  await two.interests();
  assert(await two.checkbox('Education').isChecked());
  await two.goto('/auth');
  await two.click('Sign out');
  await two.page.getByText('You are signed out.').waitFor();
  await two.login('other');
  await two.page.waitForURL(base.origin+'/helper');
  await two.interests();
  assert(!await two.checkbox('Education').isChecked());
  assert.deepEqual(errors,[]);
  console.log('Guest gate, intended issue return, authenticated explanation, source target, second device and account switch passed');
} finally {await browser.close();}
