import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {existsSync} from 'node:fs';
const executablePath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p=>p&&existsSync(p));
const browser=await chromium.launch({executablePath,headless:true});
try{
 const page=await browser.newPage(); await page.goto('http://127.0.0.1:3001');
 const result=await page.evaluate(async()=>{
  const source={width:64,height:64,data:new Uint8ClampedArray(64*64*4)};
  for(let y=0;y<64;y++)for(let x=0;x<64;x++){const i=(y*64+x)*4;source.data.set([x*4,220,y*4,x<8?0:Math.round(y/63*255)],i);}
  return new Promise((resolve,reject)=>{
   const worker=new Worker('/dtf-worker.js',{type:'module'});
   worker.onerror=e=>{worker.terminate();reject(new Error(e.message));};
   worker.onmessage=async({data:m})=>{if(m.type==='error'){worker.terminate();reject(new Error(m.message));}if(m.type==='export'){worker.terminate();const b=new Uint8Array(await m.blob.arrayBuffer());let text='';for(let i=0;i<b.length;i+=8192)text+=String.fromCharCode(...b.subarray(i,i+8192));resolve({png:btoa(text),settings:m.settings,coverage:m.coverage});}};
   worker.postMessage({type:'render',id:1,source,settings:{widthCm:2.54,dpi:2400,lpi:30,mode:'full'},preview:false});
  });
 });
 const png=Buffer.from(result.png,'base64');let offset=8,parts=[],dpi;
 assert.equal(png.readUInt32BE(16),2400);assert.equal(png.readUInt32BE(20),2400);
 while(offset<png.length){const n=png.readUInt32BE(offset),type=png.toString('ascii',offset+4,offset+8),data=png.subarray(offset+8,offset+8+n);if(type==='pHYs'){dpi=data.readUInt32BE(0)*.0254;assert.equal(data[8],1);}if(type==='IDAT')parts.push(data);offset+=n+12;}
 assert(Math.abs(dpi-2400)<.02);
 const raw=inflateSync(Buffer.concat(parts));assert.equal(raw.length,(2400*4+1)*2400);
 let opaque=0,transparent=0;for(let y=0;y<2400;y++){const start=y*(9600+1);assert.equal(raw[start],0);for(let x=0;x<2400;x++){const alpha=raw[start+1+x*4+3];assert(alpha===0||alpha===255);if(alpha)opaque++;else transparent++;if(x<200)assert.equal(alpha,0);}}
 assert(opaque>0&&transparent>0);assert(Math.abs(opaque/(2400*2400)*100-result.coverage)<1e-8);
 console.log('PASS actual browser worker export: 2400 × 2400 at 2400 DPI; PNG decode, binary alpha, transparent margins, exact coverage.');
}finally{await browser.close();}
