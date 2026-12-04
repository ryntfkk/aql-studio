// Run against a running local studio: node tests/dtf-large.mjs
// A real A3 / 1200-DPI export. Decompression checks every alpha byte in a
// stream; this test never holds the 1.1 GB uncompressed image in memory.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createInflate} from 'node:zlib';
import {Readable} from 'node:stream';
import {crc32} from '../public/dtf-png.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const base=process.env.DTF_TEST_URL||'http://127.0.0.1:3001';
const output=path.join(root,'test-results','dtf-a3-1200.png');
const browserPath=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const started=performance.now();
const browser=await chromium.launch({headless:true,executablePath:browserPath});
let peakNodeRSS=process.memoryUsage().rss;
const sampleRSS=()=>{peakNodeRSS=Math.max(peakNodeRSS,process.memoryUsage().rss);};
const sampling=setInterval(sampleRSS,1000);
try {
  await fs.mkdir(path.dirname(output),{recursive:true});
  const context=await browser.newContext({acceptDownloads:true});
  const page=await context.newPage();
  await page.goto(base+'/dtf.html');
  await page.exposeFunction('reportProgress',progress=>console.log(`Export ${progress}% · ${((performance.now()-started)/1000).toFixed(1)}s`));
  const downloaded=page.waitForEvent('download',{timeout:900000});
  const exportInfo=await page.evaluate(()=>new Promise((resolve,reject)=>{
    const worker=new Worker('/dtf-worker.js',{type:'module'});
    const source={width:99,height:140,data:new Uint8ClampedArray(99*140*4)};
    for(let y=0;y<source.height;y++)for(let x=0;x<source.width;x++){
      const i=(y*source.width+x)*4;
      source.data[i]=234;source.data[i+1]=143;source.data[i+2]=57;
      const nx=(x-49)/44,ny=(y-69.5)/65;
      source.data[i+3]=Math.round(255*Math.max(0,Math.min(1,(1-nx*nx-ny*ny)*2)));
    }
    let last=-20;
    const timer=setTimeout(()=>{worker.terminate();reject(new Error('Large export timed out after 15 minutes.'));},900000);
    worker.onerror=event=>{clearTimeout(timer);worker.terminate();reject(new Error(event.message));};
    worker.onmessage=({data:m})=>{
      if(m.type==='progress'&&m.progress>=last+20){last=m.progress;window.reportProgress(m.progress);}
      if(m.type==='error'){clearTimeout(timer);worker.terminate();reject(new Error(m.message));}
      if(m.type==='export'){
        clearTimeout(timer);worker.terminate();
        const link=document.createElement('a');link.href=URL.createObjectURL(m.blob);link.download='dtf-a3-1200.png';link.click();
        resolve({coverage:m.coverage,width:m.settings.width,height:m.settings.height,size:m.blob.size});
      }
    };
    worker.postMessage({type:'render',id:'large-test',source,preview:false,settings:{widthCm:29.7,dpi:1200,lpi:30,angle:22.5,mode:'full',shape:'round',density:80,minDotMm:.15,gapMm:.15}});
  }));
  await (await downloaded).saveAs(output);
  const exportSeconds=(performance.now()-started)/1000;
  console.log(`Export complete: ${exportInfo.width}×${exportInfo.height}, ${(exportInfo.size/1048576).toFixed(2)} MiB · ${exportSeconds.toFixed(1)}s`);
  assert.equal(exportInfo.width,14031);assert.equal(exportInfo.height,19843);
  await context.close();

  const handle=await fs.open(output,'r');
  let offset=0,seenIHDR=false,seenPhys=false,seenIEND=false;
  const read=async length=>{const result=Buffer.alloc(length);const{bytesRead}=await handle.read(result,0,length,offset);assert.equal(bytesRead,length,'Unexpected EOF');offset+=length;return result;};
  assert.deepEqual(await read(8),Buffer.from([137,80,78,71,13,10,26,10]));
  const chunks=async function*(){
    while(!seenIEND){
      const header=await read(8),length=header.readUInt32BE(0),type=header.toString('ascii',4,8);
      assert(length<16*1048576,'Unexpectedly large PNG chunk');
      const data=await read(length),checksum=(await read(4)).readUInt32BE(0);
      assert.equal(crc32(Buffer.concat([header.subarray(4),data])),checksum,`${type} CRC`);
      if(type==='IHDR'){seenIHDR=true;assert.equal(data.readUInt32BE(0),14031);assert.equal(data.readUInt32BE(4),19843);assert.equal(data[8],8);assert.equal(data[9],6);}
      if(type==='pHYs'){seenPhys=true;assert.equal(data.readUInt32BE(0),47244);assert.equal(data.readUInt32BE(4),47244);assert.equal(data[8],1);}
      if(type==='IDAT')yield data;
      if(type==='IEND'){assert.equal(length,0);seenIEND=true;}
    }
  };
  let decodedBytes=0,rowPosition=0,rows=0,opaque=0,transparent=0;
  const rowBytes=14031*4+1;
  try{
    const inflated=Readable.from(chunks()).pipe(createInflate());
    for await(const bytes of inflated){
      decodedBytes+=bytes.length;let start=0;
      while(start<bytes.length){
        const count=Math.min(rowBytes-rowPosition,bytes.length-start);
        if(rowPosition===0)assert.equal(bytes[start],0,'PNG row filter must be None');
        const nextAlpha=rowPosition<=4?4:rowPosition+(4-rowPosition%4)%4;
        for(let pos=nextAlpha;pos<rowPosition+count;pos+=4){const alpha=bytes[start+pos-rowPosition];if(alpha===255)opaque++;else if(alpha===0)transparent++;else assert.fail(`Partial alpha ${alpha} in row ${rows}`);}
        start+=count;rowPosition+=count;
        if(rowPosition===rowBytes){rows++;rowPosition=0;}
      }
      sampleRSS();
    }
  }finally{await handle.close();}
  assert(seenIHDR&&seenPhys&&seenIEND);assert.equal(rowPosition,0);assert.equal(rows,19843);
  assert.equal(decodedBytes,rowBytes*19843);assert.equal(opaque+transparent,14031*19843);
  assert(opaque>0&&transparent>0);assert(Math.abs(opaque/(14031*19843)*100-exportInfo.coverage)<1e-9);
  console.log(JSON.stringify({result:'PASS',width:14031,height:19843,dpi:1200,pixels:opaque+transparent,opaque,transparent,semiTransparent:0,decodedBytes,pngBytes:exportInfo.size,exportSeconds:Number(exportSeconds.toFixed(2)),totalSeconds:Number(((performance.now()-started)/1000).toFixed(2)),peakNodeRSSMiB:Number((peakNodeRSS/1048576).toFixed(2)),memoryNote:'Node test/decode RSS only; excludes Chrome process memory.',output},null,2));
}finally{clearInterval(sampling);await browser.close();}
