import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1100},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://localhost:3001/dtf.html');
 const check=await page.evaluate(async()=>{const{applyPrintProof}=await import('/dtf-proof.js');const a=new Uint8ClampedArray([255,0,0,255,0,255,0,128,0,0,255,0,255,255,255,255]);return Array.from(applyPrintProof(a));});
 assert.equal(check[3],255);assert.equal(check[7],128);assert.equal(check[11],0);assert.notDeepEqual(check.slice(0,3),[255,0,0]);assert.deepEqual(check.slice(8,12),[0,0,255,0]);
 await page.locator('#demo').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Pratinjau siap'));
 await page.locator('#print-width').fill('2.54');await page.waitForFunction(()=>document.querySelector('#output-size').textContent.startsWith('300'));
 await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Pratinjau siap'));
 const download=async()=>{const event=page.waitForEvent('download');await page.locator('#export').click();return fs.readFile(await(await event).path());};
 const proofPNG=await download();await page.locator('#color-proof').selectOption('rgb');const rgbPNG=await download();assert.deepEqual(proofPNG,rgbPNG,'proof never changes exported PNG');
 await page.locator('#zoom').selectOption('2');await page.locator('#stage').evaluate(s=>{s.scrollLeft=50;s.scrollTop=50});
 const frame=()=>page.locator('#preview').evaluate(c=>{const r=c.getBoundingClientRect(),s=document.querySelector('#stage');return[r.x,r.y,r.width,r.height,s.scrollLeft,s.scrollTop];});await page.locator('.workspace').evaluate(e=>e.scrollTop=0);const before=await frame();
 await page.locator('#color-proof').selectOption('cmyk');assert.deepEqual(await frame(),before);
 for(const view of ['original','underbase','result']){await page.locator(`[data-view=${view}]`).click();assert.deepEqual(await frame(),before);}
 await page.locator('[data-view=underbase]').click();assert(await page.locator('#preview').evaluate(c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let i=0;i<d.length;i+=4)if(d[i+3]&&d[i]!==255)return false;return true;}));
 await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);console.log('PASS ICC proof colors, alpha, identical export, white mask, fixed comparison geometry, mobile width.');
}finally{await browser.close();}
