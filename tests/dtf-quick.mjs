import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1100},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://localhost:3001/dtf.html');await page.locator('#color-proof').selectOption('rgb');
 await page.locator('#print-width').fill('2.54');
 const fixture=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=300;c.height=300;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,300,300);const ramp=g.createLinearGradient(0,0,300,0);ramp.addColorStop(0,'black');ramp.addColorStop(1,'white');g.fillStyle=ramp;g.fillRect(0,100,300,100);g.fillStyle='black';g.fillRect(0,0,100,100);g.font='bold 18px sans-serif';g.fillText('DETAIL / 123',20,250);g.fillStyle='#ff0000';g.fillRect(200,0,100,100);return c.toDataURL().split(',')[1];});
 await page.locator('#upload').setInputFiles({name:'tonal-fixture.png',mimeType:'image/png',buffer:Buffer.from(fixture,'base64')});
 const ready=()=>page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Pratinjau siap'));
 await ready();assert(await page.locator('[data-quick-ink=more]').isDisabled());assert.equal(await page.locator('[data-quick-knockout=none]').getAttribute('aria-pressed'),'true');
 await page.locator('[data-quick-mode=tonal]').click();assert.equal(await page.locator('[data-key=mode]').inputValue(),'tonal');
 const coverage=[];
 for(const ink of ['more','balanced','less']){await page.locator(`[data-quick-ink=${ink}]`).click();await ready();coverage.push(Number((await page.locator('#coverage').textContent()).match(/[\d.]+/)[0]));}
 assert(coverage[0]>coverage[1]&&coverage[1]>coverage[2]);
 await page.locator('[data-quick-ink=balanced]').click();
 const pixel=(x,y)=>page.locator('#preview').evaluate((c,{x,y})=>Array.from(c.getContext('2d').getImageData(x,y,1,1).data),{x,y});
 await page.locator('[data-quick-knockout=light]').click();await ready();assert.deepEqual(await pixel(30,30),[0,0,0,255]);assert.equal((await pixel(150,30))[3],0);assert.deepEqual(await pixel(250,30),[255,0,0,255]);
 await page.locator('[data-quick-knockout=dark]').click();await ready();assert.equal((await pixel(30,30))[3],0);assert.deepEqual(await pixel(150,30),[255,255,255,255]);
 await page.locator('[data-quick-knockout=none]').click();await page.locator('[data-quick-mode=alpha]').click();await ready();assert.deepEqual(await pixel(30,30),[0,0,0,255]);
 await page.locator('#quick-lpi').fill('47');assert.equal(await page.locator('[data-key=lpi]').inputValue(),'47');
 await page.locator('[data-quick-style=vintage]').click();assert.equal(await page.locator('[data-key=lpi]').inputValue(),'22');
 await page.locator('[data-quick-style=fine]').click();assert.equal(await page.locator('[data-key=lpi]').inputValue(),'50');
 await page.locator('[data-key=lpi]').fill('100');assert.match(await page.locator('#quick-lpi-value').textContent(),/100 LPI.*kustom/);
 await page.locator('[data-quick-style=standard]').click();
 await page.locator('[data-quick-mode=tonal]').click();await page.locator('[data-quick-knockout=light]').click();await page.locator('[data-quick-ink=more]').click();
 const save=page.waitForEvent('download');await page.locator('#save-recipe').click();const recipe=await fs.readFile(await(await save).path());const settings=JSON.parse(recipe).settings;assert.equal(settings.toneKnockout,'light');assert.equal(settings.inkLevel,'more');
 await page.locator('[data-quick-knockout=dark]').click();await page.locator('#undo').click();assert.equal(await page.locator('[data-quick-knockout=light]').getAttribute('aria-pressed'),'true');
 await page.locator('#reset').click();await page.locator('#recipe-file').setInputFiles({name:'saved.json',mimeType:'application/json',buffer:recipe});await ready();assert.equal(await page.locator('[data-quick-mode=tonal]').getAttribute('aria-pressed'),'true');assert.equal(await page.locator('[data-quick-ink=more]').getAttribute('aria-pressed'),'true');
 const preview=await page.locator('#preview').evaluate(c=>c.toDataURL());const exporting=page.waitForEvent('download');await page.locator('#export').click();const png=await fs.readFile(await(await exporting).path());
 const equal=await page.evaluate(async({a,b})=>{const decode=async s=>{const im=await createImageBitmap(await(await fetch(s)).blob());const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const g=c.getContext('2d');g.drawImage(im,0,0);return g.getImageData(0,0,c.width,c.height).data;};const p=await decode(a),q=await decode(b);return p.length===q.length&&p.every((v,i)=>v===q[i]);},{a:preview,b:'data:image/png;base64,'+png.toString('base64')});assert(equal);
 await page.locator('.quick-controls').scrollIntoViewIfNeeded();await fs.mkdir('test-results',{recursive:true});await page.screenshot({path:'test-results/dtf-quick-desktop.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.locator('.quick-controls').screenshot({path:'test-results/dtf-quick-mobile.png'});
 assert.deepEqual(errors,[]);console.log('PASS quick UI: real ink coverage',coverage,'knockout endpoints/colors, safe fades, LPI/style synchronization, custom values, undo, recipes, downloaded PNG equality, mobile layout.');
}finally{await browser.close();}
