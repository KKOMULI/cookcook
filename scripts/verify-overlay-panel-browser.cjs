const {createRequire}=require('node:module');
const testRequire=createRequire(require('node:path').resolve('.test-deps/package.json'));
const {chromium}=testRequire('playwright-core');const path=require('path');const fs=require('fs');const http=require('http');const assert=require('node:assert/strict');
(async()=>{const server=http.createServer((q,r)=>{r.setHeader('Content-Security-Policy',"img-src 'self' data:;");r.setHeader('Cross-Origin-Embedder-Policy','require-corp');r.setHeader('Cross-Origin-Opener-Policy','same-origin');r.end('<!doctype html><html><body style="margin:0;background:#f2f4f8;font-family:Arial"><h2>cookcook browser verification</h2></body></html>')});await new Promise(r=>server.listen(0,'127.0.0.1',r));let c;try{
const ext=path.resolve('extension');c=await chromium.launchPersistentContext(path.resolve('.test-deps/edge-panel-profile'),{executablePath:process.env.COOKCOOK_BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${ext}`,`--load-extension=${ext}`],viewport:{width:1100,height:800}});
let worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');const id=new URL(worker.url()).host;await new Promise(resolve=>setTimeout(resolve,500));const page=await c.newPage();await page.goto(`http://127.0.0.1:${server.address().port}`);
await page.evaluate(id=>{let listener;window.testActions=[];const orig=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){return orig.call(this,{...o,mode:'open'})};window.chrome={runtime:{id,getURL:p=>`chrome-extension://${id}/${p}`,onMessage:{addListener:f=>listener=f,removeListener(){}},sendMessage:async m=>{testActions.push(m.action);if(m.action==='hide')testView.hidden=true;if(m.action==='show')testView.hidden=false;return {ok:true,state:testView}}}};window.testPublish=s=>{window.testView=s;listener({type:'cookcook:state',state:s},{},()=>{})};},id);
await page.addScriptTag({content:fs.readFileSync('extension/typography.js','utf8')});await page.addScriptTag({content:fs.readFileSync('extension/design-assets.js','utf8')});await page.addScriptTag({content:fs.readFileSync('extension/visuals.js','utf8')});await page.addScriptTag({content:fs.readFileSync('extension/overlay.js','utf8')});
const state={running:true,hidden:true,dismissed:false,active:true,wizard:false,storageIssue:'',notice:'',setup:{firstUseSeen:true,cautionSites:[]},dashboard:{focusMs:300000,distractedMs:2000,bowls:1,records:[]},completion:null,session:{id:'panel',goal:'고양이 근처 상세 화면 확인',mode:'related',modeText:'집중 중',focusMs:300000,distractedMs:2000,roundMs:0,panCount:1,catState:'home',warningCount:0,pause:null}};
await page.evaluate(()=>cookcookFontReady);const root=page.locator('[data-cookcook-v3]'),pet=root.locator('.launcher'),panel=root.locator('.shell');
const inside=async()=>{const b=await panel.boundingBox();const v=page.viewportSize();assert.ok(b.x>=-0.5&&b.y>=-0.5&&b.x+b.width<=v.width+0.5&&b.y+b.height<=v.height+0.5,JSON.stringify({b,v}));return b;};
for(const viewport of [{width:1100,height:800},{width:375,height:667},{width:320,height:420}]){
 await page.setViewportSize(viewport);
 for(const position of [{x:0,y:0},{x:9999,y:0},{x:0,y:9999},{x:9999,y:9999},{x:viewport.width/2-66,y:viewport.height/2-80}]){
  await page.evaluate(({s,position})=>testPublish({...s,hidden:true,setup:{...s.setup,launcherPosition:position}}),{s:state,position});const before=await pet.boundingBox();await pet.click();await panel.waitFor({state:'visible'});const b=await inside();const center={x:before.x+before.width/2,y:before.y+before.height/2};assert.ok(center.x>=b.x-1&&center.x<=b.x+b.width+1&&center.y>=b.y-1&&center.y<=b.y+b.height+1,'panel must cover the nearby pet anchor');
  await root.locator('[data-action="hide"]').click();await pet.waitFor({state:'visible'});const after=await pet.boundingBox();assert.ok(Math.abs(after.x-before.x)<1&&Math.abs(after.y-before.y)<1,'opening panel must not move saved pet');
 }
 console.log('PASS panel near pet and inside viewport at all corners/center:',JSON.stringify(viewport));
}
await page.setViewportSize({width:1100,height:800});await page.evaluate(s=>testPublish({...s,setup:{...s.setup,launcherPosition:{x:700,y:500}}}),state);await pet.click();await panel.waitFor({state:'visible'});await page.setViewportSize({width:360,height:350});await page.waitForTimeout(40);await inside();
await root.locator('[data-header-archive]').click();await inside();await root.locator('[data-logo-home]').click();await inside();
await root.locator('.goal-text').evaluate(e=>e.textContent='긴 할 일 '.repeat(30));await page.waitForTimeout(40);await inside();await page.setViewportSize({width:1100,height:800});await page.waitForTimeout(40);await inside();console.log('PASS panel re-clamps after resize, record navigation and asynchronous content-height changes');
// Drag the actual receipt header with real pointer input.
await page.setViewportSize({width:1100,height:800});
await page.evaluate(s=>testPublish({...s,hidden:false}),state);
const dragReceipt=async(dx,dy,cancel=false)=>{
 const h=await root.locator('.bar').boundingBox();
 await page.mouse.move(h.x+12,h.y+h.height/2);await page.mouse.down();
 await page.mouse.move(h.x+12+dx,h.y+h.height/2+dy,{steps:8});
 if(cancel)await root.locator('.bar').dispatchEvent('pointercancel',{pointerId:1});
 await page.mouse.up();
};
const beforeDrag=await inside();await dragReceipt(-200,-80);const dragged=await inside();
await page.screenshot({path:'.test-deps/receipt-drag.png'});
assert.ok(Math.abs(dragged.x-beforeDrag.x)>100,'receipt moves horizontally');
assert.ok(Math.abs(dragged.y-beforeDrag.y)>30,'receipt moves vertically');
assert.equal(await panel.getAttribute('data-dragging'),null);
await page.evaluate(()=>testPublish({...testView,session:{...testView.session,focusMs:301000}}));
let steady=await inside();assert.ok(Math.abs(steady.x-dragged.x)<1&&Math.abs(steady.y-dragged.y)<1,'heartbeat retains receipt position');
await root.locator('[data-header-archive]').click();await root.locator('[data-logo-home]').click();
steady=await inside();assert.ok(Math.abs(steady.x-dragged.x)<1&&Math.abs(steady.y-dragged.y)<1,'header buttons still work and navigation retains receipt position');
await root.locator('[data-action="hide"]').click();await pet.waitFor({state:'visible'});const foldedBefore=await pet.boundingBox();
assert.ok(Math.abs(foldedBefore.x+foldedBefore.width/2-(dragged.x+dragged.width/2))<1,'cat folds at moved receipt horizontal center');
assert.ok(Math.abs(foldedBefore.y+foldedBefore.height-(dragged.y+dragged.height))<1,'cat folds at moved receipt bottom');
assert.ok(await page.evaluate(()=>testActions.includes('save-launcher-position')),'receipt drag persists the cat position');
await pet.click();steady=await inside();assert.ok(Math.abs(steady.x-dragged.x)<1&&Math.abs(steady.y-dragged.y)<1,'reopening retains receipt position');
await dragReceipt(40,20,true);assert.equal(await panel.getAttribute('data-dragging'),null,'cancel releases drag state');
await root.locator('[data-header-archive]').click();await root.locator('[data-logo-home]').waitFor();await root.locator('[data-logo-home]').click();
await dragReceipt(-2000,-2000);await inside();await dragReceipt(2000,2000);const finalReceipt=await inside();
await root.locator('[data-action="hide"]').click();await pet.waitFor({state:'visible'});const foldedAfter=await pet.boundingBox();
assert.ok(Math.abs(foldedAfter.x+foldedAfter.width/2-(finalReceipt.x+finalReceipt.width/2))<1,'cat follows final receipt x position');
assert.ok(Math.abs(foldedAfter.y+foldedAfter.height-(finalReceipt.y+finalReceipt.height))<1,'cat follows final receipt y position');
await pet.click();
await page.setViewportSize({width:375,height:667});await page.waitForTimeout(60);await inside();
console.log('PASS receipt header dragging, heartbeat/navigation/reopen position, cancel recovery, buttons, viewport boundaries/resize and synchronized folded cat position');
await page.setViewportSize({width:1100,height:800});
await root.locator('[data-header-settings]').click();await root.locator('[data-local="open-help"]').click();
assert.equal(await root.locator('[data-local^="back-"]').count(),0);
await root.locator('[data-logo-home]').click();await root.locator('[data-view="running"]').waitFor();
await root.locator('[data-header-archive]').click();
const logo=await root.locator('[data-logo-home]').boundingBox();
await page.mouse.move(logo.x+logo.width/2,logo.y+logo.height/2);await page.mouse.down();
await page.mouse.move(logo.x+logo.width/2-80,logo.y+logo.height/2+30,{steps:8});await page.mouse.up();
await root.locator('[data-view="archive"]').waitFor();
assert.equal(await root.locator('[data-view="running"]').count(),0,'logo drag must not navigate');
await root.locator('[data-logo-home]').click();await root.locator('[data-view="running"]').waitFor();
await root.locator('[data-header-settings]').click();await root.locator('[data-logo-home]').focus();await root.locator('[data-logo-home]').press('Enter');
await root.locator('[data-view="running"]').waitFor();
console.log('PASS logo click/keyboard returns to main from nested help/settings/archive, logo drag does not navigate and back buttons are absent');
}finally{if(c)await c.close();await new Promise(r=>server.close(r))}})().catch(e=>{console.error(e);process.exitCode=1});
