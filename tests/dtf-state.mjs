import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://localhost:3001/dtf.html');await page.locator('#demo').click();
 const width=page.locator('#print-width');await width.fill('');await width.pressSequentially('2.54');assert.equal(await width.inputValue(),'2.54');
 await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Pratinjau siap'));
 await page.locator('#inspect').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Detail 1:1 siap'));
 await width.fill('250');await page.locator('[data-key=dpi]').selectOption('2400');
 await page.locator('[data-view=original]').click();assert(await page.locator('#whole-view').isVisible());assert.match(await page.locator('#preview-state').textContent(),/Hasil lama/);
 await width.fill('2.54');await page.locator('[data-key=dpi]').selectOption('300');
 await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Pratinjau siap'));
 const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=10;c.height=10;return c.toDataURL().split(',')[1];});
 await page.evaluate(()=>{const decode=window.createImageBitmap.bind(window);window.createImageBitmap=async(...a)=>{await new Promise(r=>window.releaseDecode=r);return decode(...a);};});
 await page.locator('#upload').setInputFiles({name:'new.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 assert(await page.locator('#export').isDisabled());assert(await page.locator('#inspect').isDisabled());
 await page.evaluate(()=>window.releaseDecode());await page.waitForFunction(()=>document.querySelector('#source-info').textContent.includes('new.png')&&!document.querySelector('#export').disabled);
 await page.goto('http://localhost:3001');
 let release;await page.route('**/api/projects',async route=>{if(route.request().method()==='POST'){await new Promise(r=>release=r);await route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({error:'Uji gagal simpan'})});}else await route.continue();});
 await page.locator('#save-project').click();for(const id of ['projects','new-project','restore-template'])assert(await page.locator('#'+id).isDisabled());
 await page.waitForFunction(()=>document.querySelector('#save-project').disabled);while(!release)await new Promise(r=>setTimeout(r,10));release();
 await page.waitForFunction(()=>!document.querySelector('#save-project').disabled);for(const id of ['projects','new-project','restore-template'])assert(!(await page.locator('#'+id).isDisabled()));
 assert.deepEqual(errors,[]);console.log('PASS decimal entry, stale detail labeling, pending upload export guard, save switching lock and recovery.');
}finally{await browser.close();}
