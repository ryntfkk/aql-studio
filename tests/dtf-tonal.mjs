import assert from 'node:assert/strict';
import{normalizeSettings,renderStrip}from'../public/dtf-core.js';
const source=(w,h,fn)=>{const data=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++)data.set(fn(x,y),(y*w+x)*4);return{width:w,height:h,data};};
const settings=(src,extra={})=>normalizeSettings({widthCm:src.width/300*2.54,dpi:300,mode:'tonal',lpi:30,angle:22.5,protectEdges:false,alphaCutoff:0,...extra},src.width,src.height);
const render=(src,extra={})=>{const s=settings(src,extra);return renderStrip(src,s,0,s.height);};
const binary=d=>{for(let i=3;i<d.length;i+=4)assert(d[i]===0||d[i]===255);};
const gray=source(256,256,(x)=>[x,x,x,255]);
for(const toneKnockout of ['none','dark','light']){
 const results=['more','balanced','less'].map(inkLevel=>render(gray,{inkLevel,toneKnockout}));
 results.forEach(r=>binary(r.data));
 assert(results[0].inkPixels>results[1].inkPixels&&results[1].inkPixels>results[2].inkPixels);
 // Every lower-ink pixel must also occur at higher ink with identical settings.
 for(let i=3;i<results[0].data.length;i+=4){assert(results[0].data[i]>=results[1].data[i]);assert(results[1].data[i]>=results[2].data[i]);}
}
for(const toneKnockout of ['dark','light'])for(const inkLevel of ['more','balanced','less']){
 for(const value of [0,255]){
  const s=source(128,128,()=>[value,value,value,255]),r=render(s,{toneKnockout,inkLevel});
  const removed=(toneKnockout==='dark'&&value===0)||(toneKnockout==='light'&&value===255);
  assert.equal(r.inkPixels,removed?0:128*128);
 }
}
// Colored endpoints and ink RGB survive the appropriate knockout.
for(const rgb of [[255,0,0],[0,0,0],[0,0,255]]){
 const s=source(128,96,()=>[...rgb,255]),r=render(s,{toneKnockout:'light'});
 assert.equal(r.inkPixels,128*96);assert.deepEqual(r.data,s.data);
}
for(const mode of ['tonal','alpha'])assert.equal(render(source(100,100,()=>[0,0,0,0]),{mode,toneKnockout:'light'}).inkPixels,0);
// Safe alpha mode, including supplied-style black/red, remains exact when no
// knockout is selected. Ink presets never weaken solid Fades artwork.
const colors=source(96,96,(x)=>x%3===0?[0,0,0,255]:x%3===1?[180,0,0,255]:[245,240,235,255]);
for(const inkLevel of ['more','balanced','less'])assert.deepEqual(render(colors,{mode:'alpha',inkLevel}).data,colors.data);
// Alpha-contour protection retains a one-pixel opaque stroke, without making
// the neighboring transparent area printable or filling a large opaque block.
const line=source(96,96,(x)=>x===17?[0,0,0,255]:[0,0,0,0]);
assert.deepEqual(render(line,{protectEdges:true}).data,line.data);
const block=source(128,128,()=>[0,0,0,255]);
assert(render(block,{protectEdges:true}).inkPixels<128*128);
assert(render(gray,{density:50,toneKnockout:'dark'}).inkPixels<render(gray,{density:100,toneKnockout:'dark'}).inkPixels);
assert(render(gray,{gamma:2,toneKnockout:'dark'}).inkPixels>render(gray,{gamma:1,toneKnockout:'dark'}).inkPixels);
// Smooth increasing gray bands have increasing mean coverage, not fixed dot caps.
const bands=source(400,500,(_,y)=>{const v=[0,64,128,192,255][Math.floor(y/100)];return[v,v,v,255];});
const b=render(bands,{toneKnockout:'dark'}).data,coverage=[];
for(let k=0;k<5;k++){let n=0;for(let y=k*100;y<(k+1)*100;y++)for(let x=0;x<400;x++)n+=b[(y*400+x)*4+3]/255;coverage.push(n/40000);}
for(let k=1;k<5;k++)assert(coverage[k]>coverage[k-1]);assert.equal(coverage[0],0);assert.equal(coverage[4],1);
// Strip and inspection windows reuse exact print coordinates at every shape.
for(const shape of ['round','ellipse','square','diamond','line','cross']){
 const s=settings(gray,{toneKnockout:'light',shape,mirror:true,crop:{x:10,y:20,width:200,height:180}}),full=renderStrip(gray,s,0,s.height).data,joined=new Uint8ClampedArray(full.length);
 for(let y=0;y<s.height;y+=17)joined.set(renderStrip(gray,s,y,Math.min(17,s.height-y)).data,y*s.width*4);
 assert.deepEqual(joined,full);const region=renderStrip(gray,s,20,40,10,35).data;
 for(let y=0;y<40;y++)assert.deepEqual(region.slice(y*35*4,(y+1)*35*4),full.slice(((y+20)*s.width+10)*4,((y+20)*s.width+45)*4));
}
assert.throws(()=>settings(gray,{inkLevel:'invalid'}));assert.throws(()=>settings(gray,{toneKnockout:'invalid'}));
// Keying a gray matte must not fade it twice: gray128 becomes a pattern of
// white on black, or black on white, whose area-average remains near128.
for(const toneKnockout of ['dark','light']){
 const src=source(400,400,()=>[128,128,128,255]);
 const out=render(src,{toneKnockout,inkLevel:'balanced'}).data;
 let total=0;for(let i=0;i<out.length;i+=4)total+=out[i+3]?out[i]:toneKnockout==='dark'?0:255;
 assert(Math.abs(total/160000-128)<2,`${toneKnockout}: matte compensation`);
}
console.log('PASS tonal: nested ink coverage, dark/light endpoints, saturated RGB, alpha safety, thin contours, gamma/density, six shapes, strip/detail parity.');
