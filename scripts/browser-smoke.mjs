import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright';
const version=JSON.parse(fs.readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
const root=path.resolve('dist/client');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer((req,res)=>{
 const file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname.replace(/\/$/,'/index.html'));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
 res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url=`http://127.0.0.1:${server.address().port}/`;
const browser=await chromium.launch(process.env.SAFE_BROWSER_PATH?{executablePath:process.env.SAFE_BROWSER_PATH}:{});
const errors=[],passed=[];
const fixture='ip=203.0.113.10\nvisit_scheme=https\ntls=TLSv1.3\nsni=plaintext\nhttp=http/2\n';
async function pageFor(mode='success'){
 const context=await browser.newContext({acceptDownloads:true});
 let count=0;
 await context.route('https://www.cloudflare.com/cdn-cgi/trace?**',async route=>{
  count++;
  if(mode==='cancel')await new Promise(r=>setTimeout(r,1000));
  await route.fulfill({body:mode==='failure'?'<html>Unavailable</html>':fixture,headers:{'access-control-allow-origin':'*'}}).catch(()=>{});
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(url);
 return{context,page,count:()=>count};
}
const run=async(page,label)=>{
 const newCheck=page.getByRole('button',{name:'New check',exact:true});
 if(await newCheck.count())await newCheck.click();
 await page.getByLabel('Label this check').fill(label);
 await page.getByRole('button',{name:'Check my WiFi',exact:true}).click();
 await page.locator('.report-summary').waitFor();
 assert.equal(await page.locator('.report-overview > .card').count(),2);
 assert.equal(await page.locator('.report-overview .unknown-list p').count(),4);
 assert(await page.locator('.report-overview .evidence-unknown').isVisible());
};
const nav=async(page,label)=>{
 if(await page.getByRole('button',{name:'Open navigation',exact:true}).isVisible())await page.getByRole('button',{name:'Open navigation',exact:true}).click();
 await page.locator('nav .side-link').filter({hasText:label}).click();
 await page.getByRole('heading',{name:label,exact:true}).waitFor();
};
async function checkTabSync(width){
 const {context,page,count}=await pageFor();
 try{
  await page.setViewportSize({width,height:900});
  const peer=await context.newPage();
  peer.on('pageerror',e=>errors.push(e.message));
  await peer.goto(url);
  // Older schema 1 records may lack a cached summary and optional sample fields.
  const legacy=['a','b','c','d','e'].map((id,i)=>({
   id,label:'Demo '+id,schema:1,timestamp:'2026-01-0'+(5-i)+'T00:00:00Z',browser:{},
   samples:Array(3).fill({ok:true,tls:'TLSv1.3',elapsedMs:(i+1)*10})
  }));
  const write=raw=>peer.evaluate(value=>localStorage.setItem('safe.checks.v1',value),raw);
  const read=()=>page.evaluate(()=>localStorage.getItem('safe.checks.v1'));
  const raw=JSON.stringify(legacy);
  await write(raw);
  await Promise.all([page.reload(),peer.reload()]);
  await nav(peer,'Your checks');
  await nav(page,'Compare checks');
  const selects=page.locator('.compare-selectors select');
  const pair=async(before,after,timing)=>{
   assert.equal(await selects.first().inputValue(),before);
   assert.equal(await selects.last().inputValue(),after);
   assert((await page.locator('.finding-list').innerText()).includes(timing));
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  };
  const remove=async id=>{
   await peer.getByRole('button',{name:new RegExp('^Remove Demo '+id+' from')}).click();
   await selects.first().locator('option[value="'+id+'"]').waitFor({state:'detached'});
  };
  // The first visible pair counts even if neither selector was touched.
  await pair('b','a','20 ms before · 10 ms after');
  assert.equal(await read(),raw);
  await nav(page,'Your checks');
  await page.getByRole('button',{name:/^Remove Demo a from/}).click();
  await nav(page,'Compare checks');
  await pair('b','c','20 ms before · 30 ms after');
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await selects.first().locator('option[value="a"]').waitFor({state:'attached'});
  await pair('b','c','20 ms before · 30 ms after');

  // Replace Before while away, then reorder history without moving either choice.
  await nav(page,'Your checks');
  await write(JSON.stringify(legacy.slice(2).reverse()));
  await page.getByRole('button',{name:/^Remove Demo b from/}).waitFor({state:'detached'});
  await write(raw);
  await page.getByRole('button',{name:/^Remove Demo b from/}).waitFor();
  await nav(page,'Compare checks');
  await pair('d','c','40 ms before · 30 ms after');
  await selects.first().selectOption('c');
  await selects.last().selectOption('e');
  await pair('c','e','30 ms before · 50 ms after');
  assert.equal(await read(),raw);
  await remove('c');
  await pair('b','e','20 ms before · 50 ms after');
  await selects.first().selectOption('d');
  await remove('e');
  await pair('d','a','40 ms before · 10 ms after');
  const remaining=await read();
  assert.deepEqual(JSON.parse(remaining).map(check=>check.id),['a','b','d']);
  await write('{bad');
  await page.getByRole('status').filter({hasText:'unavailable'}).waitFor();
  await pair('d','a','40 ms before · 10 ms after');
  assert.equal(await read(),'{bad');
  await run(page,'Fictional session check');
  assert.equal(await read(),'{bad');
  await nav(page,'Compare checks');
  await pair('d','a','40 ms before · 10 ms after');
  const restored=JSON.stringify([legacy[2],legacy[0],legacy[1],legacy[3]]);
  await write(restored);
  await selects.first().locator('option[value="c"]').waitFor({state:'attached'});
  await pair('d','a','40 ms before · 10 ms after');
  assert.equal(await read(),restored);
  await nav(page,'Your checks');
  await page.getByRole('button',{name:/^Remove Demo b from/}).click();
  const undo=page.getByRole('button',{name:'Undo',exact:true});
  await undo.waitFor();
  await write('{bad');
  await page.getByRole('status').filter({hasText:'unavailable'}).waitFor();
  assert.equal(await undo.count(),0);
  assert.equal(await read(),'{bad');
  assert.equal(count(),3);
 }finally{await context.close();}
}
try{
 const iconContext=await browser.newContext();
 const iconPage=await iconContext.newPage();const iconErrors=[],missingAssets=[];
 iconPage.on('console',message=>{if(message.type()==='error')iconErrors.push(message.text());});
 iconPage.on('response',response=>{if(response.url().startsWith(url)&&response.status()>=400)missingAssets.push({path:new URL(response.url()).pathname,status:response.status()});});
 await iconPage.goto(url);
 const icon=iconPage.locator('link[rel="icon"]');
 assert.equal(await icon.getAttribute('type'),'image/svg+xml');assert.equal(await icon.getAttribute('href'),'/favicon.svg');
 const decoded=await iconPage.evaluate(()=>new Promise((resolve,reject)=>{
  const image=new Image();image.onload=()=>resolve({width:image.naturalWidth,height:image.naturalHeight});image.onerror=()=>reject(Error('Favicon failed to decode'));image.src=document.querySelector('link[rel="icon"]').href;
 }));
 assert.deepEqual(decoded,{width:64,height:64});assert.deepEqual(iconErrors,[]);assert.deepEqual(missingAssets,[]);
 passed.push('Explicit built favicon loads and decodes with no console errors or missing same-origin assets');await iconContext.close();
 const offline=await browser.newContext({serviceWorkers:'block'});
 const blocked=[];
 await offline.route('**/*',route=>{
  if(route.request().url().startsWith(url))return route.continue();
  blocked.push(route.request().resourceType());
  return route.abort();
 });
 const demo=await offline.newPage();
 await demo.goto(url+'#example');
 const linked=demo.getByRole('dialog',{name:'Fictional WiFi report'});
 await linked.waitFor();
 assert((await linked.innerText()).includes(`Safe ${version}`));
 assert.match(await linked.innerText(),/Example café/);
 assert.match(await linked.innerText(),/Interactive simulation/);
 assert.match(await linked.innerText(),/This is not a recorded network check/);
 assert.match(await linked.innerText(),/This simulation sends no test requests and adds nothing to your checks/);
 await demo.keyboard.press('Escape');
 await demo.waitForURL(url);
 assert.equal(await demo.evaluate(()=>localStorage.getItem('safe.checks.v1')),null);
 await demo.reload();
 await demo.getByRole('button',{name:'Try offline example'}).waitFor();
 assert.equal(await linked.isVisible(),false);
 assert.equal(await demo.locator('.version').textContent(),`Safe ${version}`);
 await offline.setOffline(true);
 await demo.getByLabel('Label this check').fill('Fictional draft');
 const openExample=demo.getByRole('button',{name:'Try offline example'});
 for(const width of [1440,390,320]){
  await demo.setViewportSize({width,height:844});
  await openExample.press('Enter');
  const dialog=demo.getByRole('dialog',{name:'Fictional WiFi report'});
  const summary=await dialog.locator('.finding-body > p').innerText();
  assert.match(summary,/median is 48 ms\. It reflects only completed requests\. It does not measure WiFi speed or signal strength\./);
  await dialog.getByLabel('Fictional condition').selectOption('partial');
  assert.match(await dialog.innerText(),/2 of 3 requests completed/);
  assert.match(await dialog.innerText(),/median is 118 ms/);
  await dialog.getByLabel('Fictional condition').selectOption('failed');
  assert.match(await dialog.innerText(),/0 of 3 requests completed/);
  assert.match(await dialog.innerText(),/There is no median or observed TLS version/);
  await dialog.getByLabel('Fictional condition').selectOption('cafe');
  await dialog.getByText('Why this matters').click();
  assert.equal(await dialog.locator('.unknown-list p').count(),4);
  assert.equal(await dialog.locator('.evidence-measured').count(),0);
  assert(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth));
  if(width===390)await demo.keyboard.press('Escape');
  else await dialog.getByRole('button',{name:'Close example'}).click();
  await dialog.waitFor({state:'hidden'});
  assert.equal(await demo.getByLabel('Label this check').inputValue(),'Fictional draft');
  assert.equal(await demo.evaluate(()=>localStorage.getItem('safe.checks.v1')),null);
 }
 assert.deepEqual(blocked,[]);
 await offline.close();
 passed.push('Offline fictional example preserves draft and history with zero external requests');
 const normal=await pageFor();
 await run(normal.page,'Fictional before');await run(normal.page,'Fictional after');
 assert.equal(normal.count(),6);await nav(normal.page,'Compare checks');
 assert.match(await normal.page.locator('.finding-list').innerText(),/same public IP/);
 await normal.page.reload();assert.match(await normal.page.locator('.finding-list').innerText(),/IP comparison is unavailable/);
 await nav(normal.page,'Your checks');await normal.page.getByRole('button',{name:'View report',exact:true}).first().click();
 const pending=normal.page.waitForEvent('download');await normal.page.getByRole('button',{name:'Export report',exact:true}).click();
 const download=await pending;const exported=fs.readFileSync(await download.path(),'utf8');
 assert(!exported.includes('203.0.113.10'));assert(!/"ip"\s*:/.test(exported));assert.equal(JSON.parse(exported).version,version);
 passed.push('Two controlled UI checks, same-session comparison, reload and real JSON download without addresses');
 const page=normal.page;
 await nav(page,'Your checks');
 await page.getByRole('button',{name:'View report',exact:true}).last().click();
 await page.getByRole('button',{name:'Compare saved checks',exact:true}).click();
 const selectors=page.locator('.compare-selectors select');
 await selectors.first().waitFor();
 const selectedLabels=()=>selectors.evaluateAll(items=>items.map(item=>item.selectedOptions[0].textContent.split(' · ')[0]));
 assert.deepEqual(await selectedLabels(),['Fictional after','Fictional before']);
 assert.match(await page.locator('.finding-list').innerText(),/IP comparison is unavailable/);
 await selectors.last().selectOption({index:0});
 await page.getByText('Choose two different checks to compare.').waitFor();
 await selectors.last().selectOption({index:1});
 passed.push('An older report opens with a distinct comparison and deliberate duplicates still warn');
 await page.setViewportSize({width:320,height:900});
 await run(page,'Fictional newest');await nav(page,'Compare checks');
 await selectors.last().selectOption({index:0});
 await nav(page,'Your checks');
 await page.getByRole('button',{name:/^Remove Fictional after from/}).click();
 await nav(page,'Compare checks');
 assert.deepEqual(await selectedLabels(),['Fictional before','Fictional newest']);
 assert.match(await page.locator('.finding-list').innerText(),/IP comparison is unavailable/);
 assert.equal(await page.locator('.finding-list .evidence-measured').count(),2);
 assert.equal(await page.locator('.finding-list .evidence-unknown').count(),1);
 passed.push('Removing the selected Before report keeps the visible choices and comparison in sync');
 for(const width of [1440,390,320])await checkTabSync(width);
 passed.push('Local and remote changes preserve comparison choices across Undo, reordering and malformed updates at 1440/390/320');
 for(const raw of ['','{bad','x'.repeat(100001)]){
  const bad=await pageFor();await bad.page.evaluate(v=>localStorage.setItem('safe.checks.v1',v),raw);await bad.page.reload();
  await run(bad.page,'Fictional recovery');assert.equal(await bad.page.evaluate(()=>localStorage.getItem('safe.checks.v1')),raw);
  assert.match(await bad.page.getByRole('status').innerText(),/left unchanged/);await nav(bad.page,'Privacy & data');
  await bad.page.getByRole('button',{name:'Reset saved data',exact:true}).click();assert.equal(await bad.page.evaluate(()=>localStorage.getItem('safe.checks.v1')),'[]');
  await bad.page.getByRole('button',{name:'New check',exact:true}).click();await run(bad.page,'Fictional after reset');
  assert.equal(await bad.page.evaluate(()=>JSON.parse(localStorage.getItem('safe.checks.v1')).length),1);await bad.context.close();
 }
 passed.push('Empty, corrupt and oversize saved bytes preserved until explicit reset, then saving recovers');
 const cancel=await pageFor('cancel');await cancel.page.getByRole('button',{name:'Check my WiFi',exact:true}).click();
 await cancel.page.getByRole('button',{name:'Cancel',exact:true}).click();await cancel.page.getByRole('status').filter({hasText:'Check cancelled'}).waitFor();
 assert.equal(await cancel.page.evaluate(()=>localStorage.getItem('safe.checks.v1')),null);await cancel.context.close();
 passed.push('Cancellation leaves no saved report');
 const failed=await pageFor('failure');await run(failed.page,'Fictional failure');assert.match(await failed.page.locator('.report-summary').innerText(),/couldn’t complete/);
 assert.match(await failed.page.locator('.stats-grid').innerText(),/Unavailable/);await failed.context.close();passed.push('Malformed endpoint responses stay inconclusive');
 for(const width of [1440,390,320]){
  await normal.page.setViewportSize({width,height:900});await nav(normal.page,'Your checks');
  assert(await normal.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 await normal.page.setViewportSize({width:390,height:844});await normal.page.getByRole('button',{name:'Open navigation',exact:true}).focus();await normal.page.keyboard.press('Enter');
 assert(await normal.page.getByRole('link',{name:'Privacy & data',exact:true}).isVisible());await normal.page.keyboard.press('Escape');
 assert(!(await normal.page.getByRole('link',{name:'Privacy & data',exact:true}).isVisible()));
 passed.push('1440/390/320 layouts and keyboard navigation');await normal.context.close();
 assert.deepEqual(errors,[]);console.log(JSON.stringify({mode:'Controlled fictional responses only; no actual network or VPN measurements',browser:browser.version(),passed,errors,status:'PASS'},null,2));
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
