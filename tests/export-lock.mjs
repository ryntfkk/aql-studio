import {spawn} from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:'3009'},stdio:['ignore','pipe','pipe']});
try{
 await new Promise((resolve,reject)=>{child.stdout.on('data',d=>{if(String(d).includes('3009'))resolve();});child.on('exit',c=>reject(new Error('Test server exited '+c)));child.stderr.on('data',d=>reject(new Error(String(d))));});
 const scope={window:{}};vm.runInNewContext(await fs.readFile('public/default-product.js','utf8'),scope);
 const body=JSON.stringify({page:1,data:scope.window.DEFAULT_PRODUCT});
 const requests=[];
 const responses=[0,1].map(()=>new Promise((resolve,reject)=>{const req=http.request({hostname:'127.0.0.1',port:3009,path:'/api/export',method:'POST',headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});req.on('error',reject);req.write(body.slice(0,1));requests.push(req);}));
 // Both requests enter body parsing before either completes its upload.
 await new Promise(r=>setTimeout(r,200));requests.forEach(r=>r.end(body.slice(1)));
 assert.deepEqual((await Promise.all(responses)).sort(),[200,409]);console.log('PASS simultaneous export uploads: one export, one 409 busy.');
}finally{child.kill();}
