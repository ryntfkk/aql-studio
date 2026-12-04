import{normalizeSettings,renderStrip}from'./dtf-core.js';
import{createPngEncoder}from'./dtf-png.js';
self.onmessage=async({data:request})=>{
 if(!['render','inspect'].includes(request.type))return;const{id,source,preview}=request;
 try{
  const settings=normalizeSettings(request.settings,source.width,source.height);
  if(!(source.data instanceof Uint8ClampedArray))source.data=new Uint8ClampedArray(source.data);
  if(request.type==='inspect'){
   const width=Math.min(512,settings.width,Math.max(1,Math.round(Number(request.width)||512))),height=Math.min(512,settings.height,Math.max(1,Math.round(Number(request.height)||512)));
   const x=Math.max(0,Math.min(settings.width-width,Math.round(Number(request.x)||0))),y=Math.max(0,Math.min(settings.height-height,Math.round(Number(request.y)||0)));
   const strip=renderStrip(source,settings,y,height,x,width);
   self.postMessage({type:'preview',inspection:true,id,width,height,x,y,data:strip.data,coverage:strip.inkPixels/(width*height)*100,settings},[strip.data.buffer]);return;
  }
  let active=settings,previewWidth,previewHeight,accum;
  if(preview){
   // Render above display resolution, then area-average. Directly screening a
   // tiny preview aliases dots into missing strokes and misrepresents coverage.
   const scale=Math.min(1,1200/Math.max(settings.width,settings.height));
   previewWidth=Math.max(1,Math.round(settings.width*scale));previewHeight=Math.max(1,Math.round(settings.height*scale));
   const samples=Math.min(3,1/scale);
   active={...settings,width:Math.max(1,Math.round(previewWidth*samples)),height:Math.max(1,Math.round(previewHeight*samples)),dpi:settings.dpi*scale*samples};
   accum=new Float32Array(previewWidth*previewHeight*5);
  }
  const encoder=preview?null:createPngEncoder(active.width,active.height,settings.dpi);
  const stripRows=Math.max(1,Math.min(64,Math.floor(1048576/active.width)));let ink=0;
  for(let y=0;y<active.height;y+=stripRows){const rows=Math.min(stripRows,active.height-y),strip=renderStrip(source,active,y,rows);ink+=strip.inkPixels;
   if(preview){for(let row=0;row<rows;row++){const py=Math.min(previewHeight-1,Math.floor((y+row)*previewHeight/active.height));for(let x=0;x<active.width;x++){const px=Math.min(previewWidth-1,Math.floor(x*previewWidth/active.width)),j=(py*previewWidth+px)*5,i=(row*active.width+x)*4,a=strip.data[i+3]/255;accum[j]+=strip.data[i]*a;accum[j+1]+=strip.data[i+1]*a;accum[j+2]+=strip.data[i+2]*a;accum[j+3]+=a;accum[j+4]++;}}}
   else await encoder.write(strip.data);self.postMessage({type:'progress',id,progress:Math.round((y+rows)/active.height*100)});
  }
  const coverage=ink/(active.width*active.height)*100;
  if(preview){const pixels=new Uint8ClampedArray(previewWidth*previewHeight*4);for(let p=0;p<previewWidth*previewHeight;p++){const j=p*5,i=p*4,a=accum[j+3];if(a){pixels[i]=accum[j]/a;pixels[i+1]=accum[j+1]/a;pixels[i+2]=accum[j+2]/a;pixels[i+3]=255*a/accum[j+4];}}self.postMessage({type:'preview',id,width:previewWidth,height:previewHeight,data:pixels,coverage,settings},[pixels.buffer]);}
  else self.postMessage({type:'export',id,blob:await encoder.finish(),coverage,settings});
 }catch(error){self.postMessage({type:'error',id,message:error?.message||'Pemrosesan raster gagal.'});}
};
