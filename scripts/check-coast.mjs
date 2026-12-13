import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const base=process.argv[2]||'http://127.0.0.1:5173/', before=process.argv.includes('before'), dir=before?'before':'after'
const b=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']})
try {
const p=await b.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true})
p.setDefaultTimeout(150000)
const errors=[]
p.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
await p.addInitScript(()=>localStorage.setItem('dakarrek.quality','medium'))
await p.goto(base+'?debug&touch&heure=17&money=99999999'+(before?'':'&coast'),{waitUntil:'domcontentloaded'})
await p.waitForFunction(()=>window.__dakar?.pos?.().hub)
if(before) await p.evaluate(()=>{let d=window.__dakar; d.teleport('almadies');d.berline.own();d.teleport('almadies',-55,70,0);d.berline.place(-57,70,0)})
const shot=async name=>{await p.waitForTimeout(1700);await p.screenshot({path:dir+'-'+name+'.jpg',quality:88})}
const info=()=>p.evaluate(()=>[__dakar.pos(),__dakar.berline.at(),__dakar.focus()?.id,document.querySelector('#coast')?.textContent])
await shot('walk')
console.log(await info())
if(!before){
 await p.locator('#coast').tap()
 await shot('offers')
 await p.getByText('Le dernier colis',{exact:true}).first().tap()
}
await p.waitForTimeout(1800)
console.log(await info())
await p.locator('#act').tap({timeout:8000})
await p.waitForFunction(()=>__dakar.berline.at()?.driving,null,{timeout:30000})
await shot('drive')
console.log(await p.evaluate(async()=>{let t=performance.now();for(let i=0;i<10;i++)await new Promise(requestAnimationFrame);let {render,memory}=__dakar.rda();return [render,memory,(performance.now()-t)/10,performance.memory?.usedJSHeapSize]}))
assert.deepEqual(errors,[])
}finally{await b.close()}
