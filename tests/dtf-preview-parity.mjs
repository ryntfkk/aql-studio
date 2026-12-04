import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 const page=await browser.newPage();await page.goto('http://localhost:3001/dtf.html');
 const results=await page.evaluate(async()=>{
  const source={width:140,height:20,data:new Uint8ClampedArray(140*20*4)};
  for(let y=0;y<20;y++)for(let x=0;x<140;x++){const i=(y*140+x)*4;source.data.set([x%3?0:180,0,0,y<2?0:Math.round(255*x/139)],i);}
  const run=(preview,mode,extra)=>new Promise((resolve,reject)=>{const w=new Worker('/dtf-worker.js',{type:'module'});w.onerror=e=>reject(new Error(e.message));w.onmessage=({data:m})=>{if(m.type==='error'){w.terminate();reject(new Error(m.message));}else if(m.type==='preview'||m.type==='export'){w.terminate();resolve(m);}};w.postMessage({type:'render',id:1,source,preview,settings:{widthCm:17.78,dpi:600,lpi:47,angle:22.5,mode,knockout:false,minDotMm:.1,gapMm:.1,...extra}});});
  const results=[];
  const cases=['alpha','full','luminance','solid','tonal'].map(mode=>({mode}));
  for(const toneKnockout of ['dark','light'])for(const inkLevel of ['more','less'])cases.push({mode:'tonal',toneKnockout,inkLevel});
  for(const options of cases){
   const {mode}=options,preview=await run(true,mode,options),file=await run(false,mode,options),bitmap=await createImageBitmap(file.blob),c=document.createElement('canvas');c.width=bitmap.width;c.height=bitmap.height;const g=c.getContext('2d');g.drawImage(bitmap,0,0);const d=g.getImageData(0,0,c.width,c.height).data;
   const sums=new Float32Array(preview.width*preview.height*5);let ink=0;
   for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const i=(y*c.width+x)*4,j=(Math.floor(y*preview.height/c.height)*preview.width+Math.floor(x*preview.width/c.width))*5,a=d[i+3]/255;sums[j]+=d[i]*a;sums[j+1]+=d[i+1]*a;sums[j+2]+=d[i+2]*a;sums[j+3]+=a;sums[j+4]++;ink+=a;}
   const expected=new Uint8ClampedArray(preview.data.length);for(let p=0;p<expected.length/4;p++){const j=p*5,i=p*4,a=sums[j+3];if(a){expected[i]=sums[j]/a;expected[i+1]=sums[j+1]/a;expected[i+2]=sums[j+2]/a;expected[i+3]=255*a/sums[j+4];}}
   let differences=0;for(let i=0;i<expected.length;i++)if(expected[i]!==preview.data[i])differences++;
   results.push({...options,width:c.width,height:c.height,differences,coverageMatch:Math.abs(preview.coverage-file.coverage)<1e-10});
  }
  return results;
 });
 for(const r of results){assert.equal(r.width,4200);assert.equal(r.differences,0,JSON.stringify(r));assert(r.coverageMatch);}console.log('PASS: all modes and tonal ink/knockout variants match downsampled actual 4200px PNG byte-for-byte, identical coverage.',results);
}finally{await browser.close();}
