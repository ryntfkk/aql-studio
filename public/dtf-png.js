// Streaming PNG encoder. Only a strip and compressed output are retained, never
// a full print-sized RGBA canvas. CompressionStream is built into modern browsers.
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
export function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return(c^0xffffffff)>>>0;}
export function pngChunk(type,data=new Uint8Array()){
 const chunk=new Uint8Array(data.length+12),view=new DataView(chunk.buffer);view.setUint32(0,data.length);
 for(let i=0;i<4;i++)chunk[i+4]=type.charCodeAt(i);chunk.set(data,8);view.setUint32(data.length+8,crc32(chunk.subarray(4,data.length+8)));return chunk;
}
export function createPngEncoder(width,height,dpi){
 if(typeof CompressionStream==='undefined')throw new Error('Browser ini belum mendukung ekspor PNG streaming. Gunakan Chrome atau Edge terbaru.');
 const ihdr=new Uint8Array(13),iv=new DataView(ihdr.buffer);iv.setUint32(0,width);iv.setUint32(4,height);ihdr[8]=8;ihdr[9]=6;
 const phys=new Uint8Array(9),pv=new DataView(phys.buffer),ppm=Math.round(dpi/0.0254);pv.setUint32(0,ppm);pv.setUint32(4,ppm);phys[8]=1;
 const parts=[new Uint8Array([137,80,78,71,13,10,26,10]),pngChunk('IHDR',ihdr),pngChunk('sRGB',new Uint8Array([0])),pngChunk('pHYs',phys)];
 const stream=new CompressionStream('deflate'),writer=stream.writable.getWriter(),reader=stream.readable.getReader();let rowsWritten=0;
 const reading=(async()=>{for(;;){const{value,done}=await reader.read();if(done)return;parts.push(pngChunk('IDAT',value));}})();
 return{
  async write(data){if(data.length%(width*4))throw new Error('Panjang strip PNG tidak valid.');const rows=data.length/(width*4);if(rowsWritten+rows>height)throw new Error('Terlalu banyak baris PNG.');const filtered=new Uint8Array(data.length+rows);for(let r=0;r<rows;r++)filtered.set(data.subarray(r*width*4,(r+1)*width*4),r*(width*4+1)+1);await writer.write(filtered);rowsWritten+=rows;},
  async finish(){if(rowsWritten!==height)throw new Error('Baris PNG belum lengkap.');await writer.close();await reading;parts.push(pngChunk('IEND'));return new Blob(parts,{type:'image/png'});}
 };
}
