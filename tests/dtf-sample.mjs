// Visual regression using the artwork attached to this chat; no remote uploads.
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const input=process.argv[2];
if(!input)throw new Error('Berikan PNG ilustrasi hitam/merah berlatar terang: node tests/dtf-sample.mjs PATH_PNG');
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 const p=await b.newPage({viewport:{width:1500,height:700},deviceScaleFactor:1});await p.goto('http://127.0.0.1:3001/dtf.html');
 const result=await p.evaluate(async base=>{
  const {normalizeSettings,renderStrip}=await import('/dtf-core.js');
  const bitmap=await createImageBitmap(await(await fetch('data:image/png;base64,'+base)).blob());
  const src=document.createElement('canvas');src.width=bitmap.width;src.height=bitmap.height;const ctx=src.getContext('2d');ctx.drawImage(bitmap,0,0);
  const source={data:ctx.getImageData(0,0,src.width,src.height).data,width:src.width,height:src.height};
  const stats={width:src.width,height:src.height,opaque:0,partial:0,clear:0,black:0,corner:[...source.data.slice(0,4)]};
  for(let i=0;i<source.data.length;i+=4){const a=source.data[i+3];stats[a===255?'opaque':a===0?'clear':'partial']++;if(source.data[i]<30&&source.data[i+1]<30&&source.data[i+2]<30&&a===255)stats.black++;}
  const key='#'+stats.corner.slice(0,3).map(v=>v.toString(16).padStart(2,'0')).join('');
  const cases=[['Asli',null],['Full design · sebelumnya',{mode:'full',density:80,knockout:false}],['Fades & Shadows',{mode:'alpha',density:100,knockout:false}],['Fades + hapus warna latar',{mode:'alpha',density:100,knockout:true,knockoutColor:key,tolerance:8,softness:8}],['Teks / logo + hapus latar',{mode:'solid',knockout:true,knockoutColor:key,tolerance:8,softness:8}]];
  const outputs=[];
  for(const [title,options] of cases){let c=src,retained=stats.black;
   if(options){const s=normalizeSettings({...options,widthCm:src.width/300*2.54,dpi:300},src.width,src.height);const r=renderStrip(source,s,0,s.height);c=document.createElement('canvas');c.width=s.width;c.height=s.height;c.getContext('2d').putImageData(new ImageData(r.data,s.width,s.height),0,0);retained=0;for(let i=0;i<source.data.length;i+=4)if(source.data[i]<30&&source.data[i+1]<30&&source.data[i+2]<30&&source.data[i+3]===255&&r.data[i+3]===255&&r.data[i]===source.data[i]&&r.data[i+1]===source.data[i+1]&&r.data[i+2]===source.data[i+2])retained++;}
   outputs.push({title,png:c.toDataURL(),retained});
  }
  return{stats,outputs};
 },(await fs.readFile(input)).toString('base64'));
 assert.equal(result.outputs[2].retained,result.stats.black,'Fades preserves every solid dark source pixel at native size');
 assert.equal(result.outputs[3].retained,result.stats.black,'Light background knockout preserves every solid dark source pixel');
 assert.equal(result.outputs[4].retained,result.stats.black,'Text mode preserves every solid dark source pixel');
 await fs.mkdir('test-results',{recursive:true});
 for(let i=1;i<result.outputs.length;i++)await fs.writeFile(`test-results/dtf-sample-${i}.png`,Buffer.from(result.outputs[i].png.split(',')[1],'base64'));
 await p.setContent('<style>body{margin:0;padding:28px;font:14px Arial;background:#e5e7e5;color:#222}h1{font-size:23px;margin:0 0 10px}.grid{display:grid;grid-template-columns:repeat(5,1fr);gap:16px;margin-top:30px}.card{padding:12px;background:white;border-radius:10px}.card img{width:100%;height:280px;object-fit:contain}h2{font-size:15px;min-height:40px}small{font-size:12px;color:#555}p{line-height:1.6}</style><h1>Uji gambar Anda · detail hitam pada kain putih</h1><p>Perbandingan pada piksel sumber asli. Latar pratinjau putih; hasil tanpa latar tetap transparan.</p><div class="grid"></div>');
 await p.evaluate(outputs=>{for(const o of outputs){const card=document.createElement('div');card.className='card';const title=document.createElement('h2');title.textContent=o.title;const img=new Image();img.src=o.png;const note=document.createElement('p');note.textContent=`Piksel gelap solid terjaga: ${o.retained.toLocaleString('id-ID')}`;card.append(title,img,note);document.querySelector('.grid').append(card);}},result.outputs);
 await p.locator('img').last().waitFor();await p.screenshot({path:'test-results/dtf-sample-comparison.png',fullPage:true});
 console.log(JSON.stringify({stats:result.stats,results:result.outputs.map(({title,retained})=>({title,retained}))},null,2));
}finally{await b.close();}
