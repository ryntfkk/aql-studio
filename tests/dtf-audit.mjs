import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {inflateSync} from 'node:zlib';
import {chromium} from 'playwright-core';
import {normalizeSettings,renderStrip} from '../public/dtf-core.js';

const make=(w,h,fn)=>{const data=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++)data.set(fn(x,y),(y*w+x)*4);return{width:w,height:h,data};};
const render=(source,settings={})=>{const s=normalizeSettings({widthCm:source.width/300*2.54,dpi:300,...settings},source.width,source.height);return renderStrip(source,s,0,s.height);};
const binary=data=>{for(let i=3;i<data.length;i+=4)assert(data[i]===0||data[i]===255);};
// Fades is about opacity, not the darkness of the artwork. Thin fully solid
// black, gray, white and red strokes must survive even off the screen centers.
const lines=make(128,96,(x,y)=>x===1||x===19||y===11?[0,0,0,255]:x===23?[90,90,90,255]:x===31?[190,0,10,255]:x===48?[255,255,255,255]:[0,0,0,0]);
for(const mode of ['alpha','solid'])assert.deepEqual(render(lines,{mode}).data,lines.data);
const opaque=make(100,70,(x,y)=>[x*2,y*3,90,255]);
assert.deepEqual(render(opaque,{mode:'alpha'}).data,opaque.data);
const fades=make(100,100,(x,y)=>[0,0,0,Math.round(y/99*255)]);
const a=render(fades,{mode:'alpha',density:100,gapMm:0,minDotMm:0});binary(a.data);
assert(a.inkPixels>1000&&a.inkPixels<9000);
// Color corrections affect RGB, never opacity in Fades & Shadows.
const color=make(50,50,()=>[60,120,180,255]);
for(const change of [{brightness:20},{contrast:30},{saturation:0},{sharpen:100},{monochrome:true,inkColor:'#ba0011'}]){
 const out=render(color,{mode:'alpha',...change});assert.equal(out.inkPixels,2500);
 if(!('sharpen'in change))assert.notDeepEqual(out.data,color.data);binary(out.data);
}
const mono=render(color,{mode:'alpha',saturation:0}).data;assert.equal(mono[0],mono[1]);assert.equal(mono[1],mono[2]);
const physical=make(100,100,()=>[0,0,0,255]);
assert(render(physical,{mode:'full',density:80}).inkPixels<10000);
assert.equal(render(physical,{mode:'alpha',density:10}).inkPixels,10000,'density must not weaken solid artwork in Fades mode');
assert.equal(render(physical,{mode:'solid',density:10}).inkPixels,10000);
const textGray=make(100,100,(x)=>[0,0,0,x===50?254:0]);
assert.equal(render(textGray,{mode:'alpha'}).inkPixels,100,'near-opaque thin text must not disappear');
console.log('PASS independent semantics: solid/near-solid thin strokes, grayscale & color art, alpha-only fades, color adjustments, raster versus text modes.');

const browser=await chromium.launch({headless:true,executablePath:[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p=>p&&existsSync(p))});
const samplePath=process.env.DTF_SAMPLE||process.argv[2];
if(!samplePath)throw new Error('Berikan PNG ilustrasi opak berwarna hitam/merah dengan latar terang: node tests/dtf-audit.mjs PATH_PNG');
try{
 const page=await browser.newPage({viewport:{width:1440,height:1050},acceptDownloads:true}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:3001/dtf.html');
 await page.locator('#color-proof').selectOption('rgb');
 assert.equal(await page.locator('[data-key=mode]').inputValue(),'alpha');
 await page.locator('#upload').setInputFiles(samplePath);
 await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Pratinjau siap'));
 await page.locator('[data-view=original]').click();
 const source=await page.evaluate(async base=>{const im=await createImageBitmap(await(await fetch('data:image/png;base64,'+base)).blob());const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const g=c.getContext('2d');g.drawImage(im,0,0);return{width:c.width,height:c.height,data:Array.from(g.getImageData(0,0,c.width,c.height).data)};},(await fs.readFile(samplePath)).toString('base64'));
 source.data=new Uint8ClampedArray(source.data);
 let sourceDark=0,sourceRed=0,opaquePixels=0;for(let i=0;i<source.data.length;i+=4){if(source.data[i+3]===255)opaquePixels++;if(source.data[i]<40&&source.data[i+1]<40&&source.data[i+2]<40)sourceDark++;if(source.data[i]>100&&source.data[i+1]<50&&source.data[i+2]<70)sourceRed++;}
 const exact=render(source,{mode:'alpha'});assert.deepEqual(exact.data,source.data);
 const bg='#'+Array.from(source.data.slice(0,3)).map(v=>v.toString(16).padStart(2,'0')).join('');
 const keyed=render(source,{mode:'alpha',knockout:true,knockoutColor:bg,tolerance:8,softness:8});
 let keptDark=0,keptRed=0;for(let i=0;i<source.data.length;i+=4){if(source.data[i]<40&&source.data[i+1]<40&&source.data[i+2]<40&&keyed.data[i+3])keptDark++;if(source.data[i]>100&&source.data[i+1]<50&&source.data[i+2]<70&&keyed.data[i+3])keptRed++;}
 assert.equal(keptDark,sourceDark);assert.equal(keptRed,sourceRed);assert.equal(keyed.data[3],0);binary(keyed.data);
 console.log(`PASS real sample ${source.width}×${source.height}: ${opaquePixels} opaque; ${sourceDark}/${keptDark} dark and ${sourceRed}/${keptRed} red pixels preserved before/after explicit ${bg} knockout.`);
 // Fabric color is preview-only, and cannot turn on black knockout.
 await page.locator('[data-bg="#f3f0e7"]').click();assert.equal(await page.locator('[data-key=knockout]').isChecked(),false);
 await page.locator('#print-width').fill(String(source.width/300*2.54));
 await page.locator('[data-view=result]').click();
 await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Pratinjau siap'));
 const downloading=page.waitForEvent('download');await page.locator('#export').click();const file=await downloading,bytes=await fs.readFile(await file.path());
 const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);assert.equal(width,source.width);assert.equal(height,source.height);
 let o=8,chunks=[];while(o<bytes.length){const n=bytes.readUInt32BE(o),type=bytes.toString('ascii',o+4,o+8);if(type==='IDAT')chunks.push(bytes.subarray(o+8,o+8+n));o+=n+12;}
 const raw=inflateSync(Buffer.concat(chunks));for(let y=0;y<height;y++){const offset=y*(width*4+1);assert.equal(raw[offset],0);assert.deepEqual(new Uint8ClampedArray(raw.subarray(offset+1,offset+1+width*4)),source.data.slice(y*width*4,(y+1)*width*4));}
 // Destructive edits cannot leak into a subsequently selected safe preset.
 await page.locator('[data-key=knockout]').check();await page.locator('details').filter({has:page.locator('[data-key=brightness]')}).locator('summary').click();await page.locator('[data-key=brightness]').fill('70');
 await page.locator('#preset').selectOption('fades');
 assert.equal(await page.locator('[data-key=knockout]').isChecked(),false);assert.equal(await page.locator('[data-key=brightness]').inputValue(),'0');
 assert.equal(await page.locator('[data-key=mode]').inputValue(),'alpha');
 await page.locator('#remove-background').click();
 assert.equal(await page.locator('[data-key=knockoutColor]').inputValue(),bg);
 assert.equal(await page.locator('[data-key=knockout]').isChecked(),true);
 await page.locator('#preset').selectOption('text');
 assert.equal(await page.locator('[data-key=mode]').inputValue(),'solid');
 assert.equal(await page.locator('[data-key=knockout]').isChecked(),false);
 // Real browser text has antialias alpha at glyph contours. The dedicated
 // text preset must retain every >=50% pixel, including thin punctuation.
 const textFixture=await page.evaluate(()=>{
  const c=document.createElement('canvas');c.width=640;c.height=160;const g=c.getContext('2d');
  g.fillStyle='#000000';g.font='24px sans-serif';g.fillText('BLACK TEXT / thin strokes · 123',12,35);
  g.font='14px sans-serif';g.fillText('Small type, punctuation: ! ? / —',12,65);
  g.fillStyle='#ba0011';g.font='bold 32px sans-serif';g.fillText('RED LOGO',12,115);
  return{png:c.toDataURL('image/png').split(',')[1],data:Array.from(g.getImageData(0,0,640,160).data)};
 });
 await page.locator('#upload').setInputFiles({name:'text-only.png',mimeType:'image/png',buffer:Buffer.from(textFixture.png,'base64')});
 await page.locator('#print-width').fill(String(640/300*2.54));
 await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Pratinjau siap'));
 const textDownload=page.waitForEvent('download');await page.locator('#export').click();const textPng=await fs.readFile(await(await textDownload).path());
 assert.equal(textPng.readUInt32BE(16),640);assert.equal(textPng.readUInt32BE(20),160);
 o=8;chunks=[];while(o<textPng.length){const n=textPng.readUInt32BE(o),type=textPng.toString('ascii',o+4,o+8);if(type==='IDAT')chunks.push(textPng.subarray(o+8,o+8+n));o+=n+12;}
 const textRaw=inflateSync(Buffer.concat(chunks));let retainedText=0;
 for(let y=0;y<160;y++)for(let x=0;x<640;x++){const i=(y*640+x)*4,j=y*(640*4+1)+1+x*4;assert.equal(textRaw[j+3],textFixture.data[i+3]>=128?255:0);if(textRaw[j+3]){retainedText++;assert.deepEqual([...textRaw.subarray(j,j+3)],textFixture.data.slice(i,i+3));}}
 assert(retainedText>1000);console.log(`PASS actual text-only PNG export: all ${retainedText} printable black/red glyph pixels retained; contours binary.`);
 // Invalid input produces a recoverable error, keeping the existing source.
 await page.locator('#upload').setInputFiles({name:'invalid.png',mimeType:'image/png',buffer:Buffer.from('not a PNG')});
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('tidak dapat dibuka'));
 assert.equal(await page.locator('#export').isDisabled(),false);
 await page.locator('#upload').setInputFiles({name:'invalid.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg/>')});
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Format tidak didukung'));
 assert.deepEqual(errors,[]);
 console.log('PASS UI real sample: safe default, white fabric separation, exact PNG pixels, preset reset, recoverable invalid images.');
}finally{await browser.close();}
