import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
const origin = new URL(process.argv[2] || 'http://127.0.0.1:4196').origin;
assert.equal(new URL(origin).hostname,'127.0.0.1');
const browser = await chromium.launch({channel:'chrome'});
try {
  const page = await browser.newPage({ viewport: {width:390,height:844}, reducedMotion:'reduce' });
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  page.setDefaultTimeout(15000);
  const button = name=>page.getByRole('button',{name,exact:true});
  const menu = button('Open navigation menu');
  const close = button('Close navigation menu');
  await page.goto(origin+'/');
  await menu.focus();
  await page.keyboard.press('Enter');
  await close.waitFor();
  await page.keyboard.press('Escape');
  await close.waitFor({state:'hidden'});
  assert(await menu.evaluate(el=>document.activeElement===el),'Menu focus restoration');
  const destinations = {
    Explore:'/explore','Civic Helper':'/helper',Officials:'/officials',Saved:'/dashboard',
    'Browse issues':'/issues','Civic news':'/news','Your interests':'/interests',
    'Development progress':'/progress',Home:'/',
  };
  for (const [label,path] of Object.entries(destinations)){
    await menu.click();
    await page.getByRole('link',{name:label,exact:true}).last().click();
    await page.waitForURL(origin+path);
    await close.waitFor({state:'hidden'});
  }
  console.log('Nine menu destinations and focus restoration passed');
  for(const [path,marker] of [['/','Campaign finance transparency'],['/officials','Bill Allen'],['/helper','Ask a civic question'],['/auth','Welcome back'],['/interests','Guest interests']]){
    await page.goto(origin+path);
    await page.getByText(marker,{exact:false}).first().waitFor();
    // Stress test text reflow at 200% in a phone-width viewport.
    const clipped=await page.evaluate(async()=>{
      const measurements=[...document.querySelectorAll('span,input,textarea')].map(el=>{
        const css=getComputedStyle(el);
        return [el,parseFloat(css.fontSize),parseFloat(css.lineHeight)];
      });
      for(const [el,size,line] of measurements){
        el.style.fontSize=size*2+'px';
        if(line)el.style.lineHeight=line*2+'px';
      }
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(1))));
      return [...document.querySelectorAll('[role=button],[role=link],[role=tab],[role=checkbox]')].filter(el=>{
        const r=el.getBoundingClientRect();
        if(!r.width)return false;
        for(let p=el.parentElement;p;p=p.parentElement)if(['auto','scroll'].includes(getComputedStyle(p).overflowX)&&p.scrollWidth>p.clientWidth)return false;
        return r.left < -1 || r.right>innerWidth+1 || el.scrollWidth>el.clientWidth+2;
      }).map(el=>el.getAttribute('aria-label')||el.innerText.slice(0,40));
    });
    console.log(path,'200% text',JSON.stringify([...new Set(clipped)]));
    if(clipped.length)errors.push(path+' enlarged text controls');
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
