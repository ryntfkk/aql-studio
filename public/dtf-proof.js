import {proofBase64,proofInfo} from './dtf-proof-lut.js';
const lut=Uint8Array.from(atob(proofBase64),c=>c.charCodeAt(0)),n=proofInfo.size;
// Trilinear interpolation in the ICC-derived sRGB -> CMYK proof -> sRGB cube.
// Alpha, geometry, source data, worker settings and exported PNG are untouched.
export function applyPrintProof(data){
 for(let i=0;i<data.length;i+=4){
  if(!data[i+3])continue;
  const r=data[i]*(n-1)/255,g=data[i+1]*(n-1)/255,b=data[i+2]*(n-1)/255;
  const r0=Math.min(n-2,Math.floor(r)),g0=Math.min(n-2,Math.floor(g)),b0=Math.min(n-2,Math.floor(b)),fr=r-r0,fg=g-g0,fb=b-b0;
  for(let c=0;c<3;c++){let value=0;for(let dr=0;dr<2;dr++)for(let dg=0;dg<2;dg++)for(let db=0;db<2;db++)value+=lut[(((r0+dr)*n+g0+dg)*n+b0+db)*3+c]*(dr?fr:1-fr)*(dg?fg:1-fg)*(db?fb:1-fb);data[i+c]=value;}
 }
 return data;
}
