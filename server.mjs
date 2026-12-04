import http from 'node:http';
import {readFile,writeFile,mkdir,readdir,realpath,rename} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright-core';
import JSZip from 'jszip';
const root=path.dirname(fileURLToPath(import.meta.url)),pub=path.join(root,'public'),dataDir=path.join(root,'data','projects');
await mkdir(dataDir,{recursive:true});
const port=Number(process.env.PORT||3001);let exporting=false;
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.ttf':'font/ttf','.txt':'text/plain; charset=utf-8'};
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const json=(res,data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
async function body(req){let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>35*1024*1024)throw fail('Ukuran proyek terlalu besar. Gunakan foto di bawah 8 MB.',413);chunks.push(chunk);}try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw fail('Data JSON tidak valid.');}}
const validId=id=>/^[a-f0-9-]{36}$/.test(id);
function validate(data){
 if(!data||typeof data!=='object'||Array.isArray(data)||typeof data.name!=='string'||!data.name.trim()||data.name.length>100)throw fail('Nama produk wajib diisi (maksimal 100 karakter).');
 for(const k of ['image','detailImage1','detailImage2'])if(data[k]&&!/^\/assets\/[a-z0-9_-]+\.png$/i.test(data[k])&&!/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(data[k]))throw fail('Foto harus berasal dari upload lokal.');
 if(!Array.isArray(data.sizes)||data.sizes.length!==4||data.sizes.some(s=>!s.size||typeof s.width!=='number'||!Number.isFinite(s.width)||s.width<=0||typeof s.length!=='number'||!Number.isFinite(s.length)||s.length<=0))throw fail('Isi empat ukuran dengan lebar dan panjang berupa angka positif.');
 for(const k of ['sourceWidth','sourceHeight','detailWidth1','detailHeight1','detailWidth2','detailHeight2'])if(!Number.isFinite(data[k])||data[k]<=0||data[k]>12000)throw fail('Dimensi foto tidak valid.');
 if(!Array.isArray(data.construction)||data.construction.length!==4||!Array.isArray(data.care)||data.care.length!==6)throw fail('Data konstruksi atau perawatan belum lengkap.');
 for(const key of ['riderCrop','neckCrop'])if(!Array.isArray(data[key])||data[key].length!==4||data[key].some(v=>!Number.isFinite(v))||data[key][2]<=0||data[key][3]<=0)throw fail('Crop foto tidak valid.');
 if(JSON.stringify(data).length>34*1024*1024)throw fail('Proyek terlalu besar.',413);
 return data;
}
const browserPath=()=>[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].filter(Boolean).find(existsSync);
async function exportImages(data,selected){
 const executablePath=browserPath();if(!executablePath)throw fail('Chrome atau Edge belum ditemukan. Instal salah satunya untuk ekspor PNG.',503);
 const browser=await chromium.launch({executablePath,headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1080,height:1080},deviceScaleFactor:2});
  await page.route('**/*',route=>{const u=route.request().url();return u.startsWith(`http://127.0.0.1:${port}/`)||u.startsWith('data:')?route.continue():route.abort();});
  await page.goto(`http://127.0.0.1:${port}/render.html`);
  await page.evaluate(d=>window.renderProduct(d),data);
  const ids=selected==='all'?[1,2,3,4,5,6]:[selected],outputs=[];
  for(const n of ids){await page.evaluate(n=>window.showPage(n),n);outputs.push({name:`${String(n).padStart(2,'0')}-${['utama','detail','bahan','konstruksi','ukuran','perawatan'][n-1]}.png`,bytes:await page.screenshot({type:'png',fullPage:false})});}
  if(selected!=='all')return{bytes:outputs[0].bytes,type:'image/png',ext:'png'};
  const zip=new JSZip();outputs.forEach(o=>zip.file(o.name,o.bytes));return{bytes:await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'}),type:'application/zip',ext:'zip'};
 }finally{await browser.close();}
}
const server=http.createServer(async(req,res)=>{
 try{
  // Bind loopback only; reject cross-origin writes and unexpected Host headers.
  if(!new Set([`localhost:${port}`,`127.0.0.1:${port}`]).has(req.headers.host))throw fail('Host tidak diizinkan.',403);
  if(req.method!=='GET'&&req.headers.origin&&!new Set([`http://localhost:${port}`,`http://127.0.0.1:${port}`]).has(req.headers.origin))throw fail('Origin tidak diizinkan.',403);
  const url=new URL(req.url,`http://127.0.0.1:${port}`),pathname=decodeURIComponent(url.pathname);
  if(req.method==='GET'&&pathname==='/api/health')return json(res,{ok:true});
  if(req.method==='GET'&&pathname==='/api/projects'){
   const projects=[];for(const file of await readdir(dataDir)){if(!file.endsWith('.json'))continue;try{const p=JSON.parse(await readFile(path.join(dataDir,file),'utf8'));projects.push({id:p.id,name:p.data.name,updatedAt:p.updatedAt});}catch{}}
   return json(res,{projects:projects.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))});
  }
  if(req.method==='POST'&&pathname==='/api/projects'){
   const b=await body(req),data=validate(b.data),id=b.id||randomUUID();if(!validId(id))throw fail('ID proyek tidak valid.');
   const project={id,data,updatedAt:new Date().toISOString()},temp=path.join(dataDir,`${id}-${randomUUID()}.tmp`);
   await writeFile(temp,JSON.stringify(project),'utf8');await rename(temp,path.join(dataDir,id+'.json'));
   return json(res,{id,name:data.name,updatedAt:project.updatedAt});
  }
  if(req.method==='GET'&&pathname.startsWith('/api/projects/')){const id=pathname.split('/').pop();if(!validId(id))throw fail('Proyek tidak ditemukan.',404);return json(res,JSON.parse(await readFile(path.join(dataDir,id+'.json'),'utf8')));}
  if(req.method==='POST'&&pathname==='/api/export'){
   if(exporting)throw fail('Ekspor lain sedang berlangsung. Tunggu sebentar.',409);
   const b=await body(req);if(b.page!=='all'&&(!Number.isInteger(b.page)||b.page<1||b.page>6))throw fail('Halaman ekspor tidak valid.');validate(b.data);
   // Body parsing yields; another request may acquire the export slot meanwhile.
   if(exporting)throw fail('Ekspor lain sedang berlangsung. Tunggu sebentar.',409);
   exporting=true;try{const out=await exportImages(b.data,b.page);res.writeHead(200,{'Content-Type':out.type,'Content-Disposition':`attachment; filename="aql-marketplace.${out.ext}"`,'Cache-Control':'no-store'});res.end(out.bytes);}finally{exporting=false;}return;
  }
  if(req.method!=='GET')throw fail('Metode tidak didukung.',405);
  const rel=pathname==='/'?'index.html':pathname.slice(1);if(rel.split(/[\\/]/).some(s=>s.startsWith('.'))||rel.includes('\\'))throw fail('Forbidden',403);
  const resolved=await realpath(path.join(pub,rel));if(!resolved.startsWith(pub+path.sep))throw fail('Forbidden',403);
  const ext=path.extname(resolved);if(!types[ext])throw fail('Forbidden',403);
  res.writeHead(200,{'Content-Type':types[ext],'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});res.end(await readFile(resolved));
 }catch(e){if(!res.headersSent)json(res,{error:e.code==='ENOENT'?'File atau proyek tidak ditemukan.':e.message},e.status|| (e.code==='ENOENT'?404:500));else res.end();}
});
server.requestTimeout=120000;server.listen(port,'127.0.0.1',()=>console.log(`AQL Marketplace Studio: http://localhost:${port}`));
server.on('error',e=>{console.error(e.code==='EADDRINUSE'?`Port ${port} sudah dipakai. Buka http://localhost:${port} atau pilih PORT lain.`:e.message);process.exit(1);});
