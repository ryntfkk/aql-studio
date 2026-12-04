// The screen is evaluated in physical print coordinates, independently of strip size.
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const TAU=Math.PI/180;
const prepared=new WeakMap();
const edgeMaps=new WeakMap();
function number(raw,key,fallback,min,max){
 const n=raw[key]===undefined?fallback:Number(raw[key]);
 if(!Number.isFinite(n)||n<min||n>max)throw new Error(`${key} harus antara ${min} dan ${max}.`);
 return n;
}
function color(value,fallback){const v=value??fallback;if(!/^#[0-9a-f]{6}$/i.test(v))throw new Error('Warna harus dalam format #RRGGBB.');return v;}
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
export function normalizeSettings(raw={},sourceWidth,sourceHeight){
 if(!Number.isInteger(sourceWidth)||!Number.isInteger(sourceHeight)||sourceWidth<1||sourceHeight<1)throw new Error('Dimensi gambar sumber tidak valid.');
 const c=raw.crop??{x:0,y:0,width:sourceWidth,height:sourceHeight};
 const crop={x:Number(c.x),y:Number(c.y),width:Number(c.width),height:Number(c.height)};
 if(Object.values(crop).some(v=>!Number.isInteger(v))||crop.x<0||crop.y<0||crop.width<1||crop.height<1||crop.x+crop.width>sourceWidth||crop.y+crop.height>sourceHeight)throw new Error('Area crop berada di luar gambar.');
 const s={crop,widthCm:number(raw,'widthCm',29.7,.1,250),dpi:number(raw,'dpi',300,72,2400),lpi:number(raw,'lpi',30,10,120),angle:number(raw,'angle',22.5,-180,180),density:number(raw,'density',100,1,100),minDotMm:number(raw,'minDotMm',.15,0,2),gapMm:number(raw,'gapMm',.15,0,2),gamma:number(raw,'gamma',1,.1,5),brightness:number(raw,'brightness',0,-100,100),contrast:number(raw,'contrast',0,-100,100),saturation:number(raw,'saturation',100,0,200),tolerance:number(raw,'tolerance',15,0,100),softness:number(raw,'softness',15,0,100),alphaCutoff:number(raw,'alphaCutoff',2,0,100),edgeFadeMm:number(raw,'edgeFadeMm',0,0,100),sharpen:number(raw,'sharpen',0,0,100),solidThreshold:number(raw,'solidThreshold',98,50,100),protectEdges:raw.protectEdges===undefined?true:!!raw.protectEdges,shape:raw.shape??'round',mode:raw.mode??'alpha',invert:!!raw.invert,knockout:!!raw.knockout,mirror:!!raw.mirror,monochrome:!!raw.monochrome,knockoutColor:color(raw.knockoutColor,'#000000'),inkColor:color(raw.inkColor,'#ffffff')};
 if(!['round','ellipse','square','diamond','line','cross'].includes(s.shape))throw new Error('Bentuk titik tidak dikenal.');
 s.inkLevel=raw.inkLevel??'balanced';s.toneKnockout=raw.toneKnockout??'none';
 if(!['more','balanced','less'].includes(s.inkLevel))throw new Error('Tingkat tinta tidak dikenal.');
 if(!['none','dark','light'].includes(s.toneKnockout))throw new Error('Pilihan knockout tonal tidak dikenal.');
 if(!['full','alpha','luminance','solid','tonal'].includes(s.mode))throw new Error('Mode raster tidak dikenal.');
 s.width=Math.max(1,Math.round(s.widthCm/2.54*s.dpi));s.height=Math.max(1,Math.round(s.widthCm/2.54*s.dpi*crop.height/crop.width));
 if(s.width>30000||s.height>30000||s.width*s.height>400000000)throw new Error('Ekspor melebihi batas 30.000 px per sisi atau 400 megapiksel. Kurangi ukuran cetak atau DPI; hasil tidak diperkecil otomatis.');
 const cellMm=25.4/s.lpi;
 if((s.mode==='full'||s.mode==='luminance')&&(s.gapMm>=cellMm||s.minDotMm>cellMm-s.gapMm||(s.shape==='ellipse'&&s.minDotMm>(cellMm-s.gapMm)*.65)))throw new Error('Jarak/titik minimum terlalu besar untuk LPI ini. Kurangi LPI, jarak, atau titik minimum.');
 s.heightCm=s.height/s.dpi*2.54;s.sourceDpi=crop.width/(s.widthCm/2.54);s.cellPixels=s.dpi/s.lpi;
 if(s.mode!=='solid'&&s.cellPixels<2)throw new Error('DPI terlalu rendah untuk LPI ini. Gunakan sedikitnya 2 piksel per sel raster (naikkan DPI atau turunkan LPI).');
 return s;
}
function prepare(source,s){
 const old=prepared.get(s);if(old?.source===source)return old.data;
 const input=source.data,out=new Uint8ClampedArray(input.length),key=rgb(s.knockoutColor),factor=Math.pow(2,s.contrast/50),sat=s.saturation/100;
 for(let i=0;i<input.length;i+=4){
  let a=input[i+3]/255;if(!a)continue;
  let r=input[i],g=input[i+1],b=input[i+2];
  if(s.knockout){const distance=Math.hypot(r-key[0],g-key[1],b-key[2])/(255*Math.sqrt(3))*100;const k=s.softness===0?(distance>s.tolerance?1:0):clamp((distance-s.tolerance)/s.softness,0,1);a*=k;}
  // Achromatic extraction keeps saturated hues: pure red survives light
  // knockout fully instead of being mistaken for a bright gray background.
  if(s.toneKnockout==='dark'){
   const remaining=Math.max(r,g,b)/255;a*=remaining;
   // Remove the black matte from RGB as well as alpha. Keeping gray RGB here
   // would attenuate the same tone twice when composited on a dark garment.
   if(remaining){r/=remaining;g/=remaining;b/=remaining;}
  }else if(s.toneKnockout==='light'){
   const matte=Math.min(r,g,b)/255,remaining=1-matte;a*=remaining;
   if(remaining){r=(r-255*matte)/remaining;g=(g-255*matte)/remaining;b=(b-255*matte)/remaining;}
  }
  if(a<=s.alphaCutoff/100)continue;
  if(s.sharpen){const pixel=i/4,x=pixel%source.width,y=Math.floor(pixel/source.width),amount=s.sharpen/100;let sums=[0,0,0],weight=0;for(const j of [x>0?i-4:i,x<source.width-1?i+4:i,y>0?i-source.width*4:i,y<source.height-1?i+source.width*4:i]){let w=input[j+3]/255,channels=[input[j],input[j+1],input[j+2]];if(s.toneKnockout==='dark'){const k=Math.max(...channels)/255;w*=k;channels=k?channels.map(v=>v/k):[0,0,0];}else if(s.toneKnockout==='light'){const m=Math.min(...channels)/255,k=1-m;w*=k;channels=k?channels.map(v=>(v-255*m)/k):[0,0,0];}weight+=w;for(let ch=0;ch<3;ch++)sums[ch]+=channels[ch]*w;}if(weight){r+=(r-sums[0]/weight)*amount;g+=(g-sums[1]/weight)*amount;b+=(b-sums[2]/weight)*amount;}}
  const l=.2126*r+.7152*g+.0722*b;
  r=l+(r-l)*sat;g=l+(g-l)*sat;b=l+(b-l)*sat;
  out[i]=clamp((r-127.5)*factor+127.5+s.brightness*2.55,0,255);out[i+1]=clamp((g-127.5)*factor+127.5+s.brightness*2.55,0,255);out[i+2]=clamp((b-127.5)*factor+127.5+s.brightness*2.55,0,255);out[i+3]=Math.round(a*255);
 }
 prepared.set(s,{source,data:out});return out;
}
// Premultiplied interpolation prevents hidden RGB in transparent pixels causing fringes.
function sample(data,sw,crop,x,y,result){
 x=clamp(x,crop.x,crop.x+crop.width-1);y=clamp(y,crop.y,crop.y+crop.height-1);
 const x0=Math.floor(x),y0=Math.floor(y),x1=Math.min(x0+1,crop.x+crop.width-1),y1=Math.min(y0+1,crop.y+crop.height-1),fx=x-x0,fy=y-y0;
 let a=0,r=0,g=0,b=0;
 let i=(y0*sw+x0)*4,w=(1-fx)*(1-fy)*data[i+3]/255;a+=w;r+=data[i]*w;g+=data[i+1]*w;b+=data[i+2]*w;
 i=(y0*sw+x1)*4;w=fx*(1-fy)*data[i+3]/255;a+=w;r+=data[i]*w;g+=data[i+1]*w;b+=data[i+2]*w;
 i=(y1*sw+x0)*4;w=(1-fx)*fy*data[i+3]/255;a+=w;r+=data[i]*w;g+=data[i+1]*w;b+=data[i+2]*w;
 i=(y1*sw+x1)*4;w=fx*fy*data[i+3]/255;a+=w;r+=data[i]*w;g+=data[i+1]*w;b+=data[i+2]*w;
 result[0]=a?r/a:0;result[1]=a?g/a:0;result[2]=a?b/a:0;result[3]=a;return result;
}

// A rank screen has uniform area coverage from zero to one. Unlike circles
// capped inside each cell, it approaches a solid shape continuously as alpha
// approaches one. Fades use the alpha at THIS pixel, never a distant cell center.
let ellipseRanks;
function threshold(shape,u,v){
 const a=Math.abs(u),b=Math.abs(v);
 if(shape==='square')return 4*Math.max(a,b)**2;
 if(shape==='diamond'){const d=a+b;return d<=.5?2*d*d:1-2*(1-d)**2;}
 if(shape==='line')return 2*a;
 if(shape==='cross'){const d=Math.min(a,b);return 4*d*(1-d);}
 if(shape==='ellipse'){
  // CDF of ellipse distance on a square cell. Built once, deterministic and
  // independent of image resolution/strip boundaries; no random threshold noise.
  const maximum=Math.hypot(.5,.5/.65),bins=2048;
  if(!ellipseRanks){const histogram=new Uint32Array(bins);for(let y=0;y<512;y++)for(let x=0;x<512;x++){const d=Math.hypot((x+.5)/512-.5,((y+.5)/512-.5)/.65);histogram[Math.min(bins-1,Math.floor(d/maximum*bins))]++;}ellipseRanks=new Float64Array(bins);let count=0;for(let i=0;i<bins;i++){count+=histogram[i];ellipseRanks[i]=count/(512*512);}}
  return ellipseRanks[Math.min(bins-1,Math.floor(Math.hypot(a,b/.65)/maximum*bins))];
 }
 const r=Math.hypot(a,b),r2=r*r;
 return r<=.5?Math.PI*r2:clamp(Math.PI*r2-4*(r2*Math.acos(.5/r)-.5*Math.sqrt(r2-.25)),0,1);
}
function sharpEdges(input,source,s){
 const old=edgeMaps.get(s);if(old?.input===input)return old.map;
 const map=new Uint8Array(source.width*source.height),c=s.crop,high=s.solidThreshold/100*255;
 for(let y=c.y;y<c.y+c.height;y++)for(let x=c.x;x<c.x+c.width;x++){
  let dark=false,light=false;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   const xx=x+dx,yy=y+dy;if(xx<c.x||yy<c.y||xx>=c.x+c.width||yy>=c.y+c.height)continue;
   const alpha=input[(yy*source.width+xx)*4+3];if(alpha>=high)light=true;if(alpha<=5)dark=true;
  }
  if(dark&&light)map[y*source.width+x]=1;
 }
 edgeMaps.set(s,{input,map});return map;
}
export function renderStrip(source,s,yStart,rows,xStart=0,columns=s.width){
 if(source.data.length!==source.width*source.height*4)throw new Error('Buffer gambar tidak valid.');
 if(!Number.isInteger(yStart)||!Number.isInteger(rows)||yStart<0||rows<1||yStart+rows>s.height)throw new Error('Strip di luar gambar.');
 if(!Number.isInteger(xStart)||!Number.isInteger(columns)||xStart<0||columns<1||xStart+columns>s.width)throw new Error('Kolom strip di luar gambar.');
 const input=prepare(source,s),out=new Uint8ClampedArray(columns*rows*4),c=s.crop,cell=s.dpi/s.lpi,co=Math.cos(s.angle*TAU),si=Math.sin(s.angle*TAU),maxR=(1-s.gapMm/(25.4/s.lpi))/2,minR=s.minDotMm/(25.4/s.lpi)/2,fade=s.edgeFadeMm*s.dpi/25.4,ink=rgb(s.inkColor),pixel=[0,0,0,0],center=[0,0,0,0];
 const edges=(s.mode==='alpha'||s.mode==='tonal')&&s.protectEdges?sharpEdges(input,source,s):null;
 let inkPixels=0,sourceAlphaSum=0;
 const alphaAt=(a,x,y)=>fade?a*clamp(Math.min(x,y,s.width-x,s.height-y)/fade,0,1):a;
 const sourceAt=(x,y,target)=>sample(input,source.width,c,c.x+x/s.width*c.width-.5,c.y+y/s.height*c.height-.5,target);
 for(let yy=0;yy<rows;yy++)for(let xx=0;xx<columns;xx++){
  const x=(s.mirror?s.width-xStart-xx-.5:xStart+xx+.5),y=yStart+yy+.5,i=(yy*columns+xx)*4;
  sourceAt(x,y,pixel);let alpha=alphaAt(pixel[3],x,y);sourceAlphaSum+=alpha;if(alpha<=s.alphaCutoff/100)continue;
  if(s.mode==='tonal'){
   const exponent=s.inkLevel==='more'?.7:s.inkLevel==='less'?1.5:1;
   // For no extraction, open gaps even in opaque ink. With extraction, retain
   // the white/black endpoint while smoothly adjusting only the intermediate tones.
   const ceiling=s.toneKnockout==='none'?(s.inkLevel==='more'?.90:s.inkLevel==='less'?.55:.75):1;
   const coverage=Math.pow(alpha,exponent/s.gamma)*ceiling*s.density/100;
   const sx=clamp(Math.floor(c.x+x/s.width*c.width),c.x,c.x+c.width-1),sy=clamp(Math.floor(c.y+y/s.height*c.height),c.y,c.y+c.height-1);
   // Preserve only high-alpha contour detail at full density. The rest of a
   // solid shape still gets screened. Removed pixels are never restored.
   const protectedEdge=s.density===100&&alpha>=s.solidThreshold/100&&alpha===pixel[3]&&!!edges?.[sy*source.width+sx];
   const u=(x*co+y*si)/cell,v=(-x*si+y*co)/cell;
   if(protectedEdge||coverage>=threshold(s.shape,u-Math.floor(u)-.5,v-Math.floor(v)-.5)){
    out[i]=s.monochrome?ink[0]:pixel[0];out[i+1]=s.monochrome?ink[1]:pixel[1];out[i+2]=s.monochrome?ink[2]:pixel[2];out[i+3]=255;inkPixels++;
   }
   continue;
  }
  if(s.mode==='solid'||s.mode==='alpha'){
   let solid=alpha>=(s.mode==='solid'?.5:s.solidThreshold/100);
   if(!solid&&s.mode==='alpha'){
    const sx=clamp(Math.floor(c.x+x/s.width*c.width),c.x,c.x+c.width-1),sy=clamp(Math.floor(c.y+y/s.height*c.height),c.y,c.y+c.height-1);
    // Preserve antialiased contours only where the neighborhood contains both
    // solid and clear pixels. A smooth glow/gradient does not meet this test.
    solid=alpha>=.5&&alpha===pixel[3]&&!!edges?.[sy*source.width+sx];
    if(!solid){const u=(x*co+y*si)/cell,v=(-x*si+y*co)/cell;const coverage=Math.pow(alpha,1/s.gamma)*s.density/100;solid=coverage>=threshold(s.shape,u-Math.floor(u)-.5,v-Math.floor(v)-.5);}
   }
   if(solid){out[i]=s.monochrome?ink[0]:pixel[0];out[i+1]=s.monochrome?ink[1]:pixel[1];out[i+2]=s.monochrome?ink[2]:pixel[2];out[i+3]=255;inkPixels++;}
   continue;
  }
  const u=(x*co+y*si)/cell,v=(-x*si+y*co)/cell,cu=Math.floor(u)+.5,cv=Math.floor(v)+.5,du=u-cu,dv=v-cv,cx=(cu*co-cv*si)*cell,cy=(cu*si+cv*co)*cell;
  // Centers outside the crop do not borrow alpha from a clamped image edge.
  if(cx<0||cy<0||cx>=s.width||cy>=s.height)continue;
  sourceAt(cx,cy,center);let centerAlpha=alphaAt(center[3],cx,cy);if(centerAlpha<=s.alphaCutoff/100)continue;
  let solid=false;
  if(!solid){
   let coverage=centerAlpha;
   if(s.mode==='luminance'){let l=(.2126*center[0]+.7152*center[1]+.0722*center[2])/255;coverage*=s.invert?l:1-l;}
   coverage=Math.pow(coverage,1/s.gamma)*s.density/100;
   let r;
   if(s.shape==='round')r=Math.sqrt(coverage/Math.PI);
   else if(s.shape==='ellipse')r=Math.sqrt(coverage/(Math.PI*.65));
   else if(s.shape==='square')r=Math.sqrt(coverage)/2;
   else if(s.shape==='diamond')r=Math.sqrt(coverage/2);
   else if(s.shape==='cross')r=maxR-Math.sqrt(Math.max(0,maxR*maxR-coverage/4));
   else r=coverage/2;
   r=Math.min(r,maxR);if(r<(s.shape==='ellipse'?minR/.65:minR)||r<=0)continue;
   solid=s.shape==='round'?du*du+dv*dv<=r*r:s.shape==='ellipse'?du*du+dv*dv/(.65*.65)<=r*r:s.shape==='square'?Math.max(Math.abs(du),Math.abs(dv))<=r:s.shape==='diamond'?Math.abs(du)+Math.abs(dv)<=r:s.shape==='cross'?Math.max(Math.abs(du),Math.abs(dv))<=maxR&&Math.min(Math.abs(du),Math.abs(dv))<=r:Math.abs(du)<=r;
  }
  if(!solid)continue;
  out[i]=s.monochrome?ink[0]:pixel[0];out[i+1]=s.monochrome?ink[1]:pixel[1];out[i+2]=s.monochrome?ink[2]:pixel[2];out[i+3]=255;inkPixels++;
 }
 return{data:out,inkPixels,sourceAlphaSum};
}
