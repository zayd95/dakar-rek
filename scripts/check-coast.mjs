// Run against a local, offline build. With "before", point to the original checkout.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { realTouch } from './lib/realTouch.mjs';
const base = process.argv[2] || 'http://127.0.0.1:5173/';
const before = process.argv.includes('before'), prefix = before ? 'before' : 'after';
const browser = await chromium.launch({executablePath:process.env.CHROME, args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try {
  const page = await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(420000);
  const errors = [];
  page.on('pageerror',e=>{ console.error(e.message); errors.push(e.message); });
  await page.addInitScript(()=>{
    localStorage.setItem('dakarrek.quality','medium');
    const raf=window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame=fn=>raf(t=>{window.__dakar?.pause?.(true);fn(t);});
  });
  await page.goto(base+'?debug&touch&heure=17&meteo=soleil'+(before?'&argent=99999999':'&coast'),{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__dakar?.pos?.().hub,null,{polling:250});
  const step=n=>page.evaluate(n=>window.__dakar.step(.05,n),n);
  const car=()=>page.evaluate(()=>window.__dakar.berline.at());
  const touch=await realTouch(page);
  async function shot(name) {
    console.log(name,await page.evaluate(()=>{
      const d=window.__dakar; d.render();
      const {render,memory}=d.rda();
      return [d.pos(),d.focus()?.id,render,memory,performance.memory?.usedJSHeapSize];
    }));
    await page.screenshot({path:prefix+'-'+name+'.jpg',quality:90});
  }
  if(before) await page.evaluate(()=>{
    const d=window.__dakar;
    d.teleport('almadies',-55,70,0);d.berline.own();d.berline.place(-57,70,0);
  });
  await step(4);
  await shot('walk');
  if(!before){
    await page.locator('#coast').tap();
    await step(1);
    await page.waitForTimeout(400);
    await page.screenshot({path:'after-offers.jpg',quality:90});
    await page.getByText('Le dernier colis',{exact:true}).first().tap();
    await step(6);
    await shot('pickup');
  }
  assert.equal(await page.evaluate(()=>window.__dakar.focus()?.id),'berline:parked');
  await touch.tap('#act');
  await step(40);
  assert.ok((await car()).driving);
  await shot('drive');
  const gas=await touch.centre('#ridepad .rp-gas');
  await touch.down(1,gas.x,gas.y);
  const start=await car();
  for(let i=0;i<6;i++){
    await step(7);
    console.log(await car());
    if(i===2||i===5) await shot('move-'+i);
  }
  await touch.up(1);
  assert.ok((await car()).z>start.z+2);
  if(!before) assert.equal(await page.evaluate(()=>window.__dakar.berline.info().owned),false);
  assert.deepEqual(errors,[]);
} finally {await browser.close();}
