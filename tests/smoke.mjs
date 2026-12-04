import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import JSZip from 'jszip';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),base='http://127.0.0.1:3001';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
let savedId;const errors=[];
try{
 const ctx=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 await fs.mkdir(path.join(root,'test-results'),{recursive:true});
 await page.goto(base);const preview=page.frameLocator('#preview');await preview.locator('#page-1.is-active').waitFor();
 assert.equal(await preview.locator('.page').count(),6);
 await page.locator('[data-key=name]').fill('QA Test Product');await page.waitForTimeout(350);assert.equal(await preview.locator('.cover h1').textContent(),'QA Test Product.');
 await page.locator('[data-page="2"]').click();
 // Upload actual local image into an independent detail slot; crop must update only that slot.
 await page.locator('#file-detailImage1').setInputFiles(path.join(root,'public/assets/product.png'));await page.waitForTimeout(400);
 await page.locator('[data-crop="1"][data-axis=zoom]').fill('45');await page.locator('[data-crop="1"][data-axis=x]').fill('60');await page.waitForTimeout(250);
 assert.match(await preview.locator('.rider image').getAttribute('href'),/^data:image\/png;base64,/);
 assert.equal(await preview.locator('.neck image').getAttribute('href'),'/assets/product.png');
 const crop=await preview.locator('.rider svg').getAttribute('viewBox');assert.notEqual(crop,'270 550 425 510');
 await page.locator('[data-page="3"]').click();await page.locator('[data-key=material]').fill('Cotton Combed 30s');await page.waitForTimeout(300);assert.equal(await preview.locator('.big-number').textContent(),'30s');
 await page.locator('[data-page="5"]').click();await page.locator('[data-key="sizes.0.width"]').fill('51');await page.waitForTimeout(250);assert.match((await preview.locator('tbody tr').allTextContents())[0],/51/);
 const savedResponse=page.waitForResponse(r=>r.url().endsWith('/api/projects')&&r.request().method()==='POST');await page.locator('#save-project').click();savedId=(await(await savedResponse).json()).id;assert(savedId);await page.waitForTimeout(500);
 await page.reload();await page.locator('[data-key=name]').waitFor();await page.waitForTimeout(600);assert.equal(await page.locator('[data-key=name]').inputValue(),'QA Test Product');
 // Server record must persist independently of browser draft storage.
 const record=await(await fetch(base+'/api/projects/'+savedId)).json();assert.equal(record.data.sizes[0].width,51);assert.match(record.data.detailImage1,/^data:image/);
 const newCtx=await browser.newContext();const other=await newCtx.newPage();await other.goto(base);await other.waitForTimeout(400);await other.locator('#projects').selectOption(savedId);await other.waitForTimeout(450);assert.equal(await other.locator('[data-key=name]').inputValue(),'QA Test Product');await newCtx.close();
 await page.locator('[data-page="2"]').click();const single=page.waitForEvent('download',{timeout:60000});await page.locator('#download-page').click();const dl=await single;const png=await fs.readFile(await dl.path());assert.equal(png.readUInt32BE(16),2160);assert.equal(png.readUInt32BE(20),2160);
 await page.locator('#download-all:not([disabled])').waitFor();const all=page.waitForEvent('download',{timeout:120000});await page.locator('#download-all').click();const zip=await JSZip.loadAsync(await fs.readFile(await(await all).path()));assert.equal(Object.keys(zip.files).length,6);for(const f of Object.values(zip.files)){const bytes=await f.async('nodebuffer');assert.equal(bytes.readUInt32BE(16),2160);assert.equal(bytes.readUInt32BE(20),2160);}
 await fs.writeFile(path.join(root,'test-results/export-main.png'),await zip.file('01-utama.png').async('nodebuffer'));
 await page.locator('[data-page="1"]').click();await page.screenshot({path:path.join(root,'test-results/desktop.png'),fullPage:true});
 await page.setViewportSize({width:390,height:844});await page.waitForTimeout(300);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:path.join(root,'test-results/mobile.png'),fullPage:true});
 const post=(url,body,extra={})=>fetch(base+url,{method:'POST',headers:{'Content-Type':'application/json',...extra},body:JSON.stringify(body)});
 assert.equal((await post('/api/export',{data:record.data,page:0})).status,400);
 assert.equal((await post('/api/export',{data:{...record.data,image:'http://example.com/image.png'},page:1})).status,400);
 assert.equal((await post('/api/projects',{data:record.data},{Origin:'https://example.com'})).status,403);
 assert.equal((await fetch(base+'/data/projects/'+savedId+'.json')).status,404);
 assert.equal((await fetch(base+'/%2e%2e%5cpackage.json')).status,403);
 assert.deepEqual(errors,[]);console.log('PASS: edit, upload/detail crop, material binding, sizes, save/reopen in fresh browser, draft recovery, PNG, six-page ZIP, mobile width, local API guards.');
}finally{await browser.close();if(savedId)await fs.unlink(path.join(root,'data','projects',savedId+'.json')).catch(()=>{});}
