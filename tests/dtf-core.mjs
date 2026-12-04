import assert from 'node:assert/strict';
import{inflateSync}from'node:zlib';
import{normalizeSettings,renderStrip}from'../public/dtf-core.js';
import{createPngEncoder,crc32}from'../public/dtf-png.js';

const source=(width,height,fn)=>{const data=new Uint8ClampedArray(width*height*4);for(let y=0;y<height;y++)for(let x=0;x<width;x++)data.set(fn(x,y),(y*width+x)*4);return{width,height,data};};
const solid=source(64,48,()=>[220,140,80,255]);
const opts=(src,raw={})=>normalizeSettings({widthCm:src.width/300*2.54,minDotMm:0,gapMm:0,mode:'full',...raw},src.width,src.height);
const all=(src,raw={})=>{const s=opts(src,raw);return{...renderStrip(src,s,0,s.height),settings:s};};
const binary=data=>{for(let i=3;i<data.length;i+=4)assert(data[i]===0||data[i]===255,'Alpha must be exactly binary');};

// Physical dimensions are rounded independently; no hidden downscaling.
for(const [dpi,width,height]of[[300,3508,4961],[600,7016,9921],[1200,14031,19843]]){const s=normalizeSettings({widthCm:29.7,dpi},297,420);assert.equal(s.width,width);assert.equal(s.height,height);}
assert.throws(()=>normalizeSettings({widthCm:29.7,dpi:2400},297,420),/30.000/);
assert.throws(()=>normalizeSettings({widthCm:60,dpi:1200},1,1),/400 megapiksel/);
assert.equal(normalizeSettings({widthCm:2.54,dpi:2400},1,1).width,2400);
for(const settings of[{dpi:NaN},{density:101},{shape:'triangle'},{mode:'magic'},{knockoutColor:'red'},{crop:{x:0,y:0,width:65,height:48}}])assert.throws(()=>normalizeSettings(settings,64,48));
assert.throws(()=>normalizeSettings({mode:'full',lpi:120,gapMm:.3},64,48),/terlalu besar/);
assert.throws(()=>normalizeSettings({mode:'full',lpi:120,minDotMm:.2,gapMm:.1},64,48),/terlalu besar/);
assert.throws(()=>normalizeSettings({dpi:72,lpi:60,minDotMm:0,gapMm:0},64,48),/DPI terlalu rendah/);

// Semi-transparent fades produce opaque ink dots; empty input stays empty.
assert.equal(all(source(32,32,()=>[255,255,255,0])).inkPixels,0);
const fade=source(96,64,(x,y)=>[x*2,90,y*3,Math.round(x/95*255)]);
const screened=all(fade,{angle:31.7});binary(screened.data);assert(screened.inkPixels>0);assert(screened.inkPixels<96*64);
const noHalftone=all(solid,{mode:'alpha'});assert.equal(noHalftone.inkPixels,64*48);assert.deepEqual(noHalftone.data,solid.data);
const halfSolid=source(64,48,(x)=>[220,140,80,x<32?255:0]);const preserved=all(halfSolid,{mode:'alpha'});assert.deepEqual(preserved.data,source(64,48,x=>x<32?[220,140,80,255]:[0,0,0,0]).data);

// Fades are driven by alpha, not black/red/white luminosity. These regressions
// model the user's black illustration, red letters, and thin outlined type.
assert.equal(normalizeSettings({},64,48).mode,'alpha');
assert.equal(normalizeSettings({},64,48).density,100);
for(const rgb of[[0,0,0],[180,0,0],[128,128,128],[255,255,255]])for(const a of[255,254,250]){
 const art=source(37,29,()=>[...rgb,a]),out=all(art,{mode:'alpha'});assert.equal(out.inkPixels,37*29);
 for(let i=0;i<out.data.length;i+=4)assert.deepEqual([...out.data.slice(i,i+4)],[...rgb,255]);
}
const hairline=source(81,37,(x,y)=>x===2||y===5?[0,0,0,255]:[255,255,255,0]);
for(const mode of['alpha','solid'])assert.deepEqual(all(hairline,{mode}).data,source(81,37,(x,y)=>x===2||y===5?[0,0,0,255]:[0,0,0,0]).data);
const antialias=source(81,37,x=>x===2?[0,0,0,255]:x===3?[0,0,0,160]:[0,0,0,0]);
const edgeProtected=all(antialias,{mode:'alpha',protectEdges:true});assert.equal(edgeProtected.inkPixels,2*37);
assert(all(antialias,{mode:'alpha',protectEdges:false}).inkPixels<edgeProtected.inkPixels);
assert.equal(all(antialias,{mode:'solid'}).inkPixels,2*37);
assert.equal(all(source(81,37,()=>[0,0,0,100]),{mode:'solid'}).inkPixels,0);
// Flat alpha levels must approach solid continuously instead of capping at
// circle area (~78%) then jumping to solid only at alpha255.
for(const shape of['round','ellipse','square','diamond','line','cross']){
 let last=0;
 for(const a of[26,64,128,192,230,246]){
  const art=source(256,256,()=>[0,0,0,a]),out=all(art,{mode:'alpha',shape,angle:17,protectEdges:false,solidThreshold:100});
  const coverage=out.inkPixels/(256*256);assert(coverage>last);assert(Math.abs(coverage-a/255)<.018,`${shape}: alpha${a} coverage${coverage}`);last=coverage;
 }
}
for(const mode of['alpha','solid']){
 const settings=opts(antialias,{mode,angle:12}),whole=renderStrip(antialias,settings,0,settings.height),joined=new Uint8ClampedArray(whole.data.length);
 for(let y=0;y<settings.height;y+=6)joined.set(renderStrip(antialias,settings,y,Math.min(6,settings.height-y)).data,y*settings.width*4);
 assert.deepEqual(joined,whole.data);binary(joined);
}
// Solid mode ignores inapplicable screen limits; color knockout remains opt-in.
assert.doesNotThrow(()=>normalizeSettings({mode:'solid',dpi:72,lpi:120,gapMm:2,minDotMm:2},64,48));
assert.equal(all(source(32,32,()=>[0,0,0,255]),{mode:'alpha',knockout:true,knockoutColor:'#ffffff',tolerance:15,softness:15}).inkPixels,32*32);

// Strip and native-region renders must exactly match whole-image rendering.
for(const shape of['round','ellipse','square','diamond','line','cross']){
 const s=opts(fade,{shape,angle:22.5,gapMm:.12,minDotMm:.12}),full=renderStrip(fade,s,0,s.height),joined=new Uint8ClampedArray(full.data.length);
 for(let y=0;y<s.height;y+=7){const strip=renderStrip(fade,s,y,Math.min(7,s.height-y));joined.set(strip.data,y*s.width*4);}
 assert.deepEqual(joined,full.data);binary(joined);
 const region=renderStrip(fade,s,9,15,11,17);for(let y=0;y<15;y++)assert.deepEqual(region.data.slice(y*17*4,(y+1)*17*4),full.data.slice(((y+9)*s.width+11)*4,((y+9)*s.width+28)*4));
}
const unmirrored=all(fade,{angle:17}),mirrored=all(fade,{angle:17,mirror:true});for(let y=0;y<64;y++)for(let x=0;x<96;x++)assert.deepEqual(mirrored.data.slice((y*96+x)*4,(y*96+x+1)*4),unmirrored.data.slice((y*96+95-x)*4,(y*96+96-x)*4));

// Color knockout never restores removed pixels and supports a soft transition.
const key=source(64,48,x=>x<32?[0,0,0,255]:[255,255,255,255]);
const keyed=all(key,{mode:'alpha',knockout:true,tolerance:0,softness:0});assert.equal(keyed.inkPixels,32*48);for(let y=0;y<48;y++)for(let x=0;x<32;x++)assert.equal(keyed.data[(y*64+x)*4+3],0);
const mono=all(solid,{monochrome:true,inkColor:'#102030'});for(let i=0;i<mono.data.length;i+=4)if(mono.data[i+3])assert.deepEqual([...mono.data.slice(i,i+3)],[16,32,48]);
const white=source(64,48,()=>[255,255,255,255]);assert.equal(all(white,{mode:'luminance'}).inkPixels,0);assert(all(white,{mode:'luminance',invert:true}).inkPixels>0);
assert(all(solid,{density:25}).inkPixels<all(solid,{density:75}).inkPixels);
assert(all(solid,{gapMm:.4}).inkPixels<all(solid,{gapMm:.1}).inkPixels);
assert.equal(all(solid,{density:1,minDotMm:.2}).inkPixels,0);
assert(all(solid,{edgeFadeMm:1}).inkPixels<all(solid).inkPixels);
const cropped=all(source(64,48,x=>x<32?[0,0,0,0]:[255,100,30,255]),{crop:{x:32,y:0,width:32,height:48},widthCm:32/300*2.54,mode:'alpha'});assert.equal(cropped.inkPixels,32*48);

// PNG is lossless RGBA with physical DPI, correct CRCs and exact strip data.
const s=opts(fade,{dpi:600,widthCm:96/600*2.54}),expected=renderStrip(fade,s,0,s.height),encoder=createPngEncoder(s.width,s.height,s.dpi);
for(let y=0;y<s.height;y+=9)await encoder.write(renderStrip(fade,s,y,Math.min(9,s.height-y)).data);
const blob=await encoder.finish();assert.equal(blob.type,'image/png');const png=Buffer.from(await blob.arrayBuffer());assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10]);
let offset=8,compressed=[],types=[];
while(offset<png.length){const length=png.readUInt32BE(offset),type=png.toString('ascii',offset+4,offset+8),data=png.subarray(offset+8,offset+8+length);types.push(type);assert.equal(png.readUInt32BE(offset+8+length),crc32(png.subarray(offset+4,offset+8+length)));
 if(type==='IHDR'){assert.equal(data.readUInt32BE(0),96);assert.equal(data.readUInt32BE(4),64);assert.equal(data[8],8);assert.equal(data[9],6);}
 if(type==='pHYs'){assert.equal(data.readUInt32BE(0),Math.round(600/.0254));assert.equal(data.readUInt32BE(4),Math.round(600/.0254));assert.equal(data[8],1);}
 if(type==='IDAT')compressed.push(data);offset+=length+12;
}
assert.deepEqual(types.slice(0,3),['IHDR','sRGB','pHYs']);assert.equal(types.at(-1),'IEND');
const raw=inflateSync(Buffer.concat(compressed));assert.equal(raw.length,s.height*(s.width*4+1));for(let y=0;y<s.height;y++){const start=y*(s.width*4+1);assert.equal(raw[start],0);assert.deepEqual(new Uint8ClampedArray(raw.subarray(start+1,start+1+s.width*4)),expected.data.slice(y*s.width*4,(y+1)*s.width*4));}
console.log('PASS DTF: physical dimensions and limits; binary alpha; solid preservation; all shapes; strip/region invariance; mirror; knockout; monochrome; luminance; density/gap/min-dot; fade/crop; PNG CRC, RGBA, sRGB, DPI and exact decoded pixels.');
