import {normalizeSettings} from './dtf-core.js';
import {applyPrintProof} from './dtf-proof.js';

const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const defaults={widthCm:29.7,dpi:300,lpi:35,angle:22.5,shape:'round',mode:'alpha',density:100,minDotMm:.12,gapMm:.1,gamma:1,brightness:0,contrast:0,saturation:100,invert:false,knockout:false,knockoutColor:'#ffffff',tolerance:8,softness:8,alphaCutoff:2,edgeFadeMm:0,mirror:false,monochrome:false,inkColor:'#ffffff',sharpen:0,solidThreshold:98,protectEdges:true,inkLevel:'balanced',toneKnockout:'none'};
const presets={fades:{lpi:35,density:100,gapMm:.1,minDotMm:.12,mode:'alpha',shape:'round'},text:{mode:'solid',density:100},balanced:{lpi:30,density:80,gapMm:.15,minDotMm:.15,mode:'full',shape:'round'},vintage:{lpi:22,density:70,gapMm:.2,minDotMm:.2,mode:'full',shape:'round'},fine:{lpi:50,density:80,gapMm:.08,minDotMm:.08,mode:'full',shape:'round'}};
const modeHelp={tonal:'Full Design: transisi tonal mengikuti tingkat tinta dan knockout. None membuka celah tanpa memilih warna untuk dihapus; Dark menghapus hitam dan Light menghapus putih. Periksa detail kecil pada ukuran cetak.',alpha:'Fades & Shadows: warna solid, termasuk hitam, tetap utuh. Hanya transparansi/gradasi alpha yang diraster. Latar putih atau krem tidak dihapus otomatis.',solid:'Teks & logo: tanpa lubang raster. Alpha 50% ke atas dibuat solid untuk menjaga huruf dan garis; alpha lebih rendah dibuang. Gunakan Fades & Shadows untuk asap atau glow.',full:'Seluruh desain: membuka celah juga pada warna solid. Tulisan kecil, garis tipis, dan ukiran dapat terputus; pilih Fades & Shadows atau Teks & logo untuk menjaga detail.',luminance:'Luminansi: kecerahan warna menentukan raster. Area terang berubah menjadi celah, meski sumbernya opak. Mode ini mengubah tampilan desain.'};
const numericKeys=Object.keys(defaults).filter(k=>typeof defaults[k]==='number');
let state={...defaults},source=null,sourceName='desain',sourceCanvas=null,previewCanvas=null,inspection=false,view='result',background='transparent',picking=false,worker=null,job=0,timer=null,busy=false,exporting=false,loadSequence=0,history=[],future=[],lastSnapshot='',previewVersion=-1,revision=0,sourceAnalysis=null;
const canvas=$('#preview'),ctx=canvas.getContext('2d'),stage=$('#stage'),wrap=$('#canvas-wrap');
let previewFrame=null;
let loadingSource=false;
const proofControls=document.createElement('div');proofControls.className='proof-controls';proofControls.innerHTML='<label for="color-proof">Pratinjau warna</label><select id="color-proof"><option value="cmyk">Simulasi CMYK umum</option><option value="rgb">RGB asli</option></select><p id="proof-note">Perkiraan warna cetak · acuan SWOP untuk cetak offset, bukan profil mesin DTF. Hasil nyata dapat berbeda. Ekspor PNG tetap RGB.</p>';$('.preview-toolbar').after(proofControls);
$('#color-proof').addEventListener('change',()=>{updateProofNote();draw();});
function updateProofNote(){ $('#proof-note').textContent=$('#color-proof').value==='cmyk'?(view==='underbase'?'Mask putih hanya menunjukkan alpha dan tidak diberi simulasi warna. ':'')+'Perkiraan warna cetak · acuan SWOP untuk cetak offset, bukan profil mesin DTF. Hasil nyata dapat berbeda. Ekspor PNG tetap RGB.':'RGB asli · simulasi warna mati. Ekspor PNG tetap RGB.';}
const wholeView=document.createElement('button');wholeView.type='button';wholeView.textContent='Seluruh gambar';wholeView.id='whole-view';wholeView.hidden=true;$('#inspect').after(wholeView);wholeView.addEventListener('click',()=>{if(!exporting){$('#zoom').value='fit';render(true);}});
function snapshot(){return JSON.stringify(state);}
function pickPoint(u,v){
 const f=previewCanvas&&previewFrame;
 if(!f)return{x:Math.min(source.width-1,Math.floor(u*source.width)),y:Math.min(source.height-1,Math.floor(v*source.height))};
 const s=f.settings,c=s.crop,x=(f.inspection?f.x:0)+u*(f.inspection?canvas.width:s.width),y=(f.inspection?f.y:0)+v*(f.inspection?canvas.height:s.height);
 return{x:Math.min(c.x+c.width-1,Math.max(c.x,Math.floor(c.x+(s.mirror?1-x/s.width:x/s.width)*c.width))),y:Math.min(c.y+c.height-1,Math.max(c.y,Math.floor(c.y+y/s.height*c.height)))};
}
function status(message,error=false){$('#status').textContent=message;$('#status').classList.toggle('error',error);}
function syncControls(){
 for(const el of $$('[data-key]')){const v=state[el.dataset.key];if(el.type==='checkbox')el.checked=!!v;else{if(el.dataset.key==='dpi'&&![...el.options].some(o=>o.value===String(v))){const o=document.createElement('option');o.value=v;o.textContent=`${v} DPI · kustom`;el.append(o);}if(el!==document.activeElement||el.type!=='number')el.value=v;}}
 if(document.activeElement!==$('#print-width'))$('#print-width').value=Number((state.widthCm/($('#units').value==='inch'?2.54:1)).toFixed(4));
 const c=state.crop||{x:0,y:0,width:source?.width||1,height:source?.height||1};
 for(const k of ['x','y','width','height'])if(document.activeElement!==$('#crop-'+k))$('#crop-'+k).value=c[k];
 for(const el of $$('output[data-for]'))el.value=state[el.dataset.for]+(['density','saturation'].includes(el.dataset.for)?'%':'');
 $('#mode-help').textContent=(modeHelp[state.mode]||'')+(state.toneKnockout!=='none'?' Knockout tonal yang dipilih tetap diterapkan sebelum raster.':'');
 const geometrical=['full','luminance'].includes(state.mode);
 for(const key of ['minDotMm','gapMm'])$(`[data-key="${key}"]`).disabled=!geometrical;
 for(const key of ['lpi','angle','shape','density','gamma'])$(`[data-key="${key}"]`).disabled=state.mode==='solid';
 $('[data-key="solidThreshold"]').disabled=!['alpha','tonal'].includes(state.mode);$('[data-key="protectEdges"]').disabled=!['alpha','tonal'].includes(state.mode);
 $('[data-key="invert"]').disabled=state.mode!=='luminance';
 $('#screen-help').textContent=geometrical?'Ukuran titik/celah bersifat nominal; titik di kontur dapat terpotong. Cakupan aktual dibatasi bentuk dan celah.':state.mode==='tonal'?'Full Design memakai transisi cakupan hingga solid; minimum titik/celah tidak diterapkan. Cek Detail cetak 1:1 dan uji cetak bagian gradasi halus.':'Ukuran titik/celah minimum tidak diterapkan pada mode ini agar warna solid dan detail tidak dilubangi. Uji cetak diperlukan pada gradasi sangat halus.';
 syncQuickControls();updateHistory();updateDimensions();
}
function updateHistory(){$('#undo').disabled=!history.length;$('#redo').disabled=!future.length;}
const quickStyles={vintage:22,standard:35,fine:50};
function syncQuickControls(){
 const tonal=state.mode==='tonal',fades=state.mode==='alpha';
 $('#quick-state').textContent=tonal?'Full Design':fades?'Fades & Shadows':'Mode lanjutan';
 for(const b of $$('[data-quick-mode]'))b.setAttribute('aria-pressed',String(b.dataset.quickMode===state.mode));
 for(const b of $$('[data-quick-ink]')){b.setAttribute('aria-pressed',String(tonal&&b.dataset.quickInk===state.inkLevel));b.disabled=!tonal;}
 $('#quick-ink-value').textContent=tonal?({more:'More Ink',balanced:'Balanced',less:'Less Ink'}[state.inkLevel]):'Full Design saja';
 $('#quick-ink-help').textContent=tonal?'Tingkat tinta mengubah kurva transisi; warna asli tetap dipakai. Cakupan aktual terlihat pada pratinjau.':'Ink Level tidak diterapkan pada mode ini. Fades & Shadows menjaga area solid dan meraster transparansi.';
 $('#quick-mode-help').textContent=$('#mode-help').textContent;
 $('#quick-lpi').value=Math.max(15,Math.min(65,state.lpi));$('#quick-lpi').disabled=state.mode==='solid';
 $('#quick-lpi-value').value=`${state.lpi} LPI${state.lpi<15||state.lpi>65?' · kustom':''}`;
 $('#quick-lpi-help').textContent=state.mode==='solid'?'Teks & logo tidak memakai pola raster.':state.lpi<15||state.lpi>65?'Nilai kustom dari kontrol lanjutan. Menggeser slider memakai rentang 15–65 LPI.':'LPI mengikuti ukuran cetak, bukan zoom layar.';
 for(const b of $$('[data-quick-style]')){b.disabled=state.mode==='solid';b.setAttribute('aria-pressed',String(state.lpi===quickStyles[b.dataset.quickStyle]&&state.shape==='round'&&state.angle===22.5));}
 for(const b of $$('[data-quick-knockout]')){b.setAttribute('aria-pressed',String(!state.knockout&&b.dataset.quickKnockout===state.toneKnockout));}
 $('#quick-knockout-help').textContent=state.knockout?'Knockout warna kustom aktif di pengaturan lanjutan. Pilih None untuk menonaktifkannya.':state.toneKnockout==='dark'?'Dark areas untuk kain gelap: hitam menjadi transparan, termasuk teks hitam. Untuk baju putih pilih Light areas atau None.':state.toneKnockout==='light'?'Light areas untuk kain terang: putih menjadi transparan, hitam tetap menjadi tinta. Bagian terang di dalam desain ikut diproses.':'None tidak menghapus warna desain. Warna kain hanya mengubah latar pratinjau.';
}
function quickChanged(){ $('#preset').value='custom';changed(); }
for(const b of $$('[data-quick-mode]'))b.addEventListener('click',()=>{state.mode=b.dataset.quickMode;quickChanged();});
for(const b of $$('[data-quick-ink]'))b.addEventListener('click',()=>{state.inkLevel=b.dataset.quickInk;quickChanged();});
$('#quick-lpi').addEventListener('input',e=>{state.lpi=Number(e.target.value);quickChanged();});
for(const b of $$('[data-quick-style]'))b.addEventListener('click',()=>{state.lpi=quickStyles[b.dataset.quickStyle];state.shape='round';state.angle=22.5;quickChanged();});
for(const b of $$('[data-quick-knockout]'))b.addEventListener('click',()=>{state.toneKnockout=b.dataset.quickKnockout;state.knockout=false;quickChanged();});
function record(){const now=snapshot();if(now!==lastSnapshot){history.push(lastSnapshot);if(history.length>60)history.shift();future=[];lastSnapshot=now;}updateHistory();}
function fullCrop(){return{x:0,y:0,width:source.width,height:source.height};}
function getSettings(){return normalizeSettings(state,source.width,source.height);}
function updateDimensions(){
 let valid=true,warnings=[];
 if(!source){$('#export').disabled=true;return false;}
 try{
  const s=getSettings(),crop=state.crop||fullCrop(),heightCm=state.widthCm*crop.height/crop.width,sourceDpi=crop.width/(state.widthCm/2.54),pixels=s.width*s.height;
  $('#output-size').textContent=`${s.width.toLocaleString('id-ID')} × ${s.height.toLocaleString('id-ID')} px`;
  $('#height-info').textContent=`Tinggi ${(heightCm/($('#units').value==='inch'?2.54:1)).toFixed(2)} ${$('#units').value} · rasio terkunci`;
  $('#source-dpi').textContent=`Sumber efektif: ${Math.round(sourceDpi)} DPI · ${(pixels/1e6).toFixed(1)} MP keluaran`;
  $('#export-detail').textContent=`${state.widthCm.toFixed(2)} × ${heightCm.toFixed(2)} cm · ${state.dpi} DPI · ${(pixels/1e6).toFixed(1)} MP`;
  if(sourceDpi<state.dpi)warnings.push(`Sumber ${Math.round(sourceDpi)} DPI akan diperbesar; detail baru tidak tercipta.`);
  if(state.mode!=='solid'&&state.dpi/state.lpi<4)warnings.push('Kurang dari 4 piksel per sel raster; naikkan DPI untuk bentuk titik lebih presisi.');
  if(pixels>100e6)warnings.push('Ekspor besar: proses dan unduhan membutuhkan lebih banyak waktu serta memori. Batas 400 MP bergantung pada kapasitas perangkat.');
  if(state.mode==='alpha'&&sourceAnalysis?.opaque&&!state.knockout&&state.toneKnockout==='none'&&!state.edgeFadeMm)warnings.push('Sumber tidak memiliki transparansi. Fades & Shadows menjaga gambar utuh; gunakan knockout yang dipilih sendiri bila ingin menghapus latar.');
  if(['full','luminance','tonal'].includes(state.mode))warnings.push('Mode ini dapat memutus teks kecil dan garis tipis. Gunakan Fades & Shadows atau Teks & logo untuk menjaga detail.');
  if(state.toneKnockout==='dark')warnings.push('Dark areas aktif: warna hitam dihapus, termasuk teks hitam. Pilih Light areas atau None untuk desain hitam di kain putih.');
  if(state.toneKnockout==='light')warnings.push('Light areas aktif: warna putih dihapus; warna hitam dipertahankan sebagai tinta.');
  if(state.knockout)warnings.push(`Knockout aktif: ${state.knockoutColor.toUpperCase()} dihapus di seluruh gambar, termasuk warna yang sama di dalam desain.`);
  if(state.monochrome)warnings.push('Cetak satu warna aktif: warna asli diganti dengan warna tinta yang dipilih.');
  if(['full','luminance'].includes(state.mode)&&state.minDotMm>0)warnings.push('Titik di kontur gambar dapat terpotong lebih kecil dari diameter minimum.');
  $('#preflight').textContent=warnings.join(' ')||'Ukuran valid. Periksa detail raster sebelum mencetak.';
  $('#preflight').className='preflight'+(warnings.length?' warning':'');
 }catch(e){valid=false;$('#preflight').textContent=e.message;$('#preflight').className='preflight error';$('#output-size').textContent='Periksa pengaturan';}
 $('#export').disabled=!valid||exporting||loadingSource;$('#inspect').disabled=!valid||exporting||loadingSource;return valid&&!loadingSource;
}
function invalidate(){revision++;previewVersion=-1;$('#preview-state').textContent='Memperbarui pratinjau…';$('#coverage').textContent='Cakupan tinta —';if(source)status('Setelan berubah · menunggu pratinjau terbaru…');updateDimensions();}
function changed({remember=true}={}){if(remember)record();syncControls();invalidate();clearTimeout(timer);if(!exporting&&source){stopJob(false);timer=setTimeout(()=>render(true),240);}}
function setBusy(value,isExport=false){busy=value;exporting=value&&isExport;stage.setAttribute('aria-busy',String(value));$('#progress').hidden=!value;$('#cancel').hidden=!value;$('#settings').inert=exporting;$('#upload').disabled=exporting;$('#demo').disabled=exporting;$('#empty-upload').disabled=exporting;$('#inspect').disabled=exporting||!source;updateDimensions();}
function stopJob(announce=true){clearTimeout(timer);if(worker){worker.terminate();worker=null;}job++;const wasBusy=busy;setBusy(false);if(announce&&wasBusy){status('Proses dibatalkan. Setelan dan gambar tetap tersedia.');$('#preview-state').textContent='Pratinjau belum diperbarui';}}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
function render(preview=true,inspect=false){
 if(exporting&&preview)return;
 if(!source||!updateDimensions())return;
 stopJob(false);const id=++job,version=revision,settings=structuredClone(state);setBusy(true,!preview);$('#progress').value=0;status(inspect?'Mengolah detail pada resolusi cetak…':preview?'Mengolah pratinjau dari resolusi ekspor…':'Merender PNG pada resolusi penuh…');
 worker=new Worker('/dtf-worker.js',{type:'module'});
 worker.onerror=e=>{if(id!==job)return;stopJob(false);status('Pengolahan gagal. Coba ukuran cetak lebih kecil. '+(e.message||''),true);};
 worker.onmessage=({data:m})=>{
  if(m.id!==id||id!==job)return;
  if(m.type==='progress'){$('#progress').value=m.progress;return;}
  if(m.type==='error'){stopJob(false);status(m.message,true);return;}
  if(m.type==='preview'){
   previewCanvas=document.createElement('canvas');previewCanvas.width=m.width;previewCanvas.height=m.height;
   previewCanvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(m.data),m.width,m.height),0,0);
   inspection=!!m.inspection;previewVersion=version;previewFrame={settings:m.settings,x:m.x||0,y:m.y||0,inspection};
   if(inspection){$('#detail-x').value=m.x;$('#detail-y').value=m.y;}
   const coverage=Number(m.coverage);$('#coverage').textContent=Number.isFinite(coverage)?`Cakupan ${inspection?'detail':'pratinjau'} ${coverage.toFixed(1)}%`:'Cakupan tinta tersedia setelah proses';
   stopJob(false);draw();status(inspection?'Detail 1:1 siap. Satu piksel pratinjau = satu piksel ekspor.':'Pratinjau siap. Ekspor akan dirender ulang pada resolusi penuh.');
  }
  if(m.type==='export'){
   download(m.blob,`${sourceName}-dtf-${state.dpi}dpi.png`);stopJob(false);$('#coverage').textContent=`Cakupan ekspor ${Number(m.coverage).toFixed(1)}%`;status(`PNG selesai: ${m.settings?.width||getSettings().width} × ${m.settings?.height||getSettings().height} px, ${state.dpi} DPI. File siap di folder unduhan.`);
  }
 };
 const payload={type:inspect?'inspect':'render',id,source,settings,preview};
 if(inspect){const s=getSettings();Object.assign(payload,{x:Math.max(0,Math.min(s.width-1,Number($('#detail-x').value)||0)),y:Math.max(0,Math.min(s.height-1,Number($('#detail-y').value)||0)),width:512,height:512});}
 worker.postMessage(payload);
}
function sizeCanvas(){
 if(!source||!canvas.width)return;const zoom=$('#zoom').value;
 const scale=zoom==='fit'?Math.min((stage.clientWidth-48)/canvas.width,(stage.clientHeight-48)/canvas.height):Number(zoom);
 wrap.style.width=Math.max(1,Math.round(canvas.width*scale))+'px';wrap.style.height=Math.max(1,Math.round(canvas.height*scale))+'px';
 stage.style.placeItems=zoom==='fit'?'center':'start';
}
function draw(){
 if(!source)return;$('#empty').hidden=true;wrap.hidden=false;$('#preview-state').hidden=false;
 const left=stage.scrollLeft,top=stage.scrollTop;
 let image=previewCanvas;
 if(view==='original'&&previewCanvas&&previewFrame){
  const f=previewFrame,s=f.settings,c=s.crop,o=document.createElement('canvas');o.width=previewCanvas.width;o.height=previewCanvas.height;
  const g=o.getContext('2d'),x=f.inspection?f.x:0,y=f.inspection?f.y:0,w=f.inspection?o.width:s.width,h=f.inspection?o.height:s.height;
  if(s.mirror){g.translate(o.width,0);g.scale(-1,1);}
  g.drawImage(sourceCanvas,c.x+(s.mirror?s.width-x-w:x)/s.width*c.width,c.y+y/s.height*c.height,w/s.width*c.width,h/s.height*c.height,0,0,o.width,o.height);image=o;
 }
 if(!image){image=sourceCanvas;$('#preview-state').textContent='Sumber · hasil belum tersedia';}
 if(canvas.width!==image.width)canvas.width=image.width;if(canvas.height!==image.height)canvas.height=image.height;ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0);
 if(view==='underbase'&&previewCanvas){const p=ctx.getImageData(0,0,canvas.width,canvas.height);for(let i=0;i<p.data.length;i+=4)p.data[i]=p.data[i+1]=p.data[i+2]=255;ctx.putImageData(p,0,0);}
 if(view!=='underbase'&&$('#color-proof').value==='cmyk'){const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);applyPrintProof(pixels.data);ctx.putImageData(pixels,0,0);}
 updateProofNote();
 if(view==='original'){$('#preview-state').textContent=picking?'Klik warna untuk knockout':'Gambar asli · tanpa crop / koreksi';$('#preview-note').textContent='Tampilan sumber asli. Klik pipet untuk mengambil warna; warna kain tidak ikut diekspor.';}
 else{$('#preview-state').textContent=inspection?`DETAIL CETAK 1:1 · ${canvas.width} × ${canvas.height} PX`:previewVersion!==revision?'Hasil belum diperbarui':'PRATINJAU · MAKS. 1.200 PX';$('#preview-note').textContent=inspection?'Potongan hasil pada resolusi ekspor. Zoom 100% menampilkan piksel cetak 1:1. Pilih Hasil raster untuk kembali ke seluruh desain.':'Pola dihitung pada resolusi ekspor lalu diperkecil hingga 1.200 px; zoom memakai piksel pratinjau. Gunakan Detail cetak 1:1 untuk memeriksa titik asli. Latar tidak diekspor.';}
 if(view==='underbase')$('#preview-note').textContent+=' Mask putih menunjukkan cakupan alpha, bukan separasi white underbase RIP.';
 if(view==='original'){$('#preview-state').textContent=picking?'Klik warna untuk knockout':'Asli · posisi sejajar hasil';$('#preview-note').textContent='Warna asli pada crop, posisi cermin, zoom, dan area detail yang sama dengan hasil.';}
 else if(inspection)$('#preview-note').textContent='Area detail tetap sama saat berganti tampilan. Pilih Seluruh gambar untuk keluar dari detail.';
 if(previewVersion!==revision&&previewCanvas)$('#preview-state').textContent='Hasil lama · setelan terbaru belum selesai diproses';
 wholeView.hidden=!inspection;canvas.classList.toggle('picking',picking);sizeCanvas();stage.scrollLeft=left;stage.scrollTop=top;
}
function setView(next){view=next;for(const b of $$('[data-view]')){b.classList.toggle('selected',b.dataset.view===view);b.setAttribute('aria-pressed',String(b.dataset.view===view));}draw();}
function setBackground(color){background=color;for(const b of $$('[data-bg]')){b.classList.toggle('selected',b.dataset.bg===color);b.setAttribute('aria-pressed',String(b.dataset.bg===color));}wrap.style.backgroundColor=color==='transparent'?'':color;wrap.style.backgroundImage=color==='transparent'?'':'none';updateDimensions();}
function analyzeSource(){
 let transparent=0,partial=0;
 for(let i=3;i<source.data.length;i+=4){if(source.data[i]===0)transparent++;else if(source.data[i]<255)partial++;}
 const total=source.width*source.height,corners=[0,source.width-1,(source.height-1)*source.width,total-1].map(p=>Array.from(source.data.slice(p*4,p*4+4)));
 const candidate=corners.find(a=>a[3]===255&&corners.filter(b=>b[3]===255&&Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])<24).length>=3);
 sourceAnalysis={opaque:!transparent&&!partial,transparent,partial,background:candidate?'#'+candidate.slice(0,3).map(v=>v.toString(16).padStart(2,'0')).join(''):null};
 $('#source-alpha').textContent=sourceAnalysis.opaque?'Gambar opak penuh · latar ikut tersimpan dalam gambar.':`Alpha: ${(transparent/total*100).toFixed(1)}% transparan · ${(partial/total*100).toFixed(1)}% gradasi.`;
 $('#background-hint').hidden=!sourceAnalysis.background;
 if(sourceAnalysis.background){$('#background-info').textContent=`Sudut gambar serupa: ${sourceAnalysis.background.toUpperCase()}. Ini perkiraan warna latar; periksa sebelum menghapus.`;$('#remove-background').textContent=`Hapus warna latar ${sourceAnalysis.background.toUpperCase()}`;}
}
async function acceptFile(file){
 if(!file)return;if(!['image/png','image/jpeg','image/webp'].includes(file.type)){status('Format tidak didukung. Gunakan PNG, JPG, atau WebP.',true);return;}if(file.size>60*1024*1024){status('File melebihi 60 MB.',true);return;}
 const seq=++loadSequence;stopJob(false);loadingSource=true;updateDimensions();status('Membaca gambar…');
 let bitmap;try{bitmap=await createImageBitmap(file);if(seq!==loadSequence)return;if(bitmap.width*bitmap.height>40e6||bitmap.width>30000||bitmap.height>30000)throw new Error('Gambar sumber melebihi batas 40 MP / 30.000 px per sisi.');const c=document.createElement('canvas');c.width=bitmap.width;c.height=bitmap.height;c.getContext('2d').drawImage(bitmap,0,0);loadingSource=false;setSource(c,file.name);}catch(e){if(seq===loadSequence)status('Gambar tidak dapat dibuka: '+e.message,true);}finally{bitmap?.close();if(seq===loadSequence){loadingSource=false;updateDimensions();$('#upload').value='';}}
}
function setSource(c,name){
 previewFrame=null;sourceCanvas=c;const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height);source={data:pixels.data,width:c.width,height:c.height};sourceName=name.replace(/\.[^.]+$/,'').replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,70)||'desain';previewCanvas=null;inspection=false;state.crop=fullCrop();history=[];future=[];lastSnapshot=snapshot();$('#source-info').textContent=`${name} · ${c.width.toLocaleString('id-ID')} × ${c.height.toLocaleString('id-ID')} px`;analyzeSource();
 $('#trim').disabled=false;$('#reset-crop').disabled=false;const width=state.widthCm/2.54*state.dpi,height=width*source.height/source.width;$('#detail-x').value=Math.max(0,Math.floor(width/2-256));$('#detail-y').value=Math.max(0,Math.floor(height/2-256));setView('result');changed({remember:false});
}
function demo(){
 loadSequence++;loadingSource=false;
 const c=document.createElement('canvas');c.width=1400;c.height=1600;const g=c.getContext('2d');
 const grad=g.createRadialGradient(700,610,50,700,610,550);grad.addColorStop(0,'#e2d7a5');grad.addColorStop(.4,'#c8a56c');grad.addColorStop(.73,'#7c916b');grad.addColorStop(1,'#6f8b5900');g.fillStyle=grad;g.fillRect(70,50,1260,1150);
 g.strokeStyle='#f4edd5';g.lineWidth=4;for(let i=0;i<12;i++){g.beginPath();g.ellipse(700,570,185+i*17,220+i*25,.5,0,Math.PI*2);g.stroke();}
 g.fillStyle='#ece7d2';g.font='600 135px Manrope, sans-serif';g.textAlign='center';g.fillText('BREATHE',700,1190);g.font='24px Manrope, sans-serif';g.fillText('A Q L   /   D T F   T E S T   P A T T E R N',700,1250);
 const colors=['#fff','#d6d6d6','#a3a3a3','#555','#000','#b74d38','#4d6b92','#a9b67e'];colors.forEach((color,i)=>{g.fillStyle=color;g.fillRect(150+i*140,1330,120,90);});
 for(let i=0;i<10;i++){g.globalAlpha=(i+1)/10;g.fillStyle='#f1deb1';g.fillRect(150+i*112,1450,95,50);}g.globalAlpha=1;
 setSource(c,'Pola-uji-AQL.png');
}
$('#settings').addEventListener('submit',e=>e.preventDefault());
$('#settings').addEventListener('input',e=>{
 const el=e.target;if(el.dataset.key){if(['knockout','knockoutColor','tolerance','softness'].includes(el.dataset.key))state.toneKnockout='none';state[el.dataset.key]=el.type==='checkbox'?el.checked:numericKeys.includes(el.dataset.key)?Number(el.value):el.value;$('#preset').value='custom';changed();}
 else if(el.id==='print-width'){state.widthCm=Number(el.value)*($('#units').value==='inch'?2.54:1);changed();}
 else if(el.id.startsWith('crop-')&&source){state.crop={x:Number($('#crop-x').value),y:Number($('#crop-y').value),width:Number($('#crop-width').value),height:Number($('#crop-height').value)};changed();}
});
$('#units').addEventListener('change',syncControls);
$('#preset').addEventListener('change',()=>{if(presets[$('#preset').value]){const placement={widthCm:state.widthCm,dpi:state.dpi,...(state.crop?{crop:state.crop}:{})};state={...defaults,...presets[$('#preset').value],...placement};changed();}});
$('#reset').addEventListener('click',()=>{state={...defaults,...(source?{crop:fullCrop()}:{} )};$('#preset').value='fades';changed();});
$('#remove-background').addEventListener('click',()=>{if(!sourceAnalysis?.background)return;state.toneKnockout='none';state.knockout=true;state.knockoutColor=sourceAnalysis.background;state.tolerance=8;state.softness=8;$('#preset').value='custom';changed();status('Knockout warna latar aktif. Periksa detail bagian dalam; Urungkan membatalkan penghapusan.');});
$('#undo').addEventListener('click',()=>{if(!history.length)return;future.push(snapshot());state=JSON.parse(history.pop());lastSnapshot=snapshot();$('#preset').value='custom';changed({remember:false});});
$('#redo').addEventListener('click',()=>{if(!future.length)return;history.push(snapshot());state=JSON.parse(future.pop());lastSnapshot=snapshot();$('#preset').value='custom';changed({remember:false});});
$('#reset-crop').addEventListener('click',()=>{if(source){state.crop=fullCrop();changed();}});
$('#trim').addEventListener('click',()=>{if(!source)return;let left=source.width,top=source.height,right=-1,bottom=-1;for(let y=0;y<source.height;y++)for(let x=0;x<source.width;x++)if(source.data[(y*source.width+x)*4+3]>0){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}if(right<0){status('Gambar sepenuhnya transparan; tidak ada area untuk dipotong.',true);return;}state.crop={x:left,y:top,width:right-left+1,height:bottom-top+1};changed();});
$('#upload').addEventListener('change',e=>acceptFile(e.target.files[0]));$('#demo').addEventListener('click',demo);$('#empty-upload').addEventListener('click',()=>$('#upload').click());
for(const name of ['dragenter','dragover'])$('#drop-zone').addEventListener(name,e=>{e.preventDefault();if(!exporting)$('#drop-zone').classList.add('drag-over');});
for(const name of ['dragleave','drop'])$('#drop-zone').addEventListener(name,e=>{e.preventDefault();$('#drop-zone').classList.remove('drag-over');if(name==='drop'&&!exporting)acceptFile(e.dataTransfer.files[0]);});
$('#export').addEventListener('click',()=>render(false));$('#cancel').addEventListener('click',()=>stopJob());
for(const b of $$('[data-view]'))b.addEventListener('click',()=>{picking=false;$('#eyedropper').setAttribute('aria-pressed','false');setView(b.dataset.view);});
for(const b of $$('[data-bg]'))b.addEventListener('click',()=>setBackground(b.dataset.bg));$('#fabric-color').addEventListener('input',e=>setBackground(e.target.value));$('#zoom').addEventListener('change',sizeCanvas);new ResizeObserver(sizeCanvas).observe(stage);
$('#eyedropper').addEventListener('click',()=>{if(!source){status('Unggah gambar sebelum memakai pipet.',true);return;}picking=!picking;$('#eyedropper').setAttribute('aria-pressed',String(picking));if(picking)setView('original');else draw();});
canvas.addEventListener('click',e=>{if(!picking||!source)return;const r=canvas.getBoundingClientRect(),point=pickPoint((e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height),x=point.x,y=point.y,i=(y*source.width+x)*4;if(!source.data[i+3]){status('Piksel ini transparan. Pilih bagian berwarna.',true);return;}state.knockoutColor='#'+[...source.data.slice(i,i+3)].map(v=>v.toString(16).padStart(2,'0')).join('');state.toneKnockout='none';state.knockout=true;picking=false;$('#eyedropper').setAttribute('aria-pressed','false');setView('result');changed();});
$('#save-recipe').addEventListener('click',()=>download(new Blob([JSON.stringify({format:'aql-dtf-settings',version:1,settings:state},null,2)],{type:'application/json'}),'aql-dtf-setelan.json'));
$('#load-recipe').addEventListener('click',()=>$('#recipe-file').click());
$('#recipe-file').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>50000)throw new Error('File setelan terlalu besar.');const recipe=JSON.parse(await file.text());if(recipe.format!=='aql-dtf-settings'||recipe.version!==1||!recipe.settings||typeof recipe.settings!=='object')throw new Error('Format setelan AQL tidak valid.');const clean={...defaults};for(const key of Object.keys(defaults)){if(!(key in recipe.settings))continue;const value=recipe.settings[key];if(typeof value!==typeof defaults[key]||(typeof value==='number'&&!Number.isFinite(value)))throw new Error(`Nilai ${key} tidak valid.`);clean[key]=value;}if(recipe.settings.crop){const c=recipe.settings.crop;if(['x','y','width','height'].some(k=>!Number.isInteger(c[k])))throw new Error('Crop tidak valid.');clean.crop={x:c.x,y:c.y,width:c.width,height:c.height};}
 normalizeSettings(clean,source?.width||Math.max(1,(clean.crop?.x||0)+(clean.crop?.width||1400)),source?.height||Math.max(1,(clean.crop?.y||0)+(clean.crop?.height||1600)));state=clean;$('#preset').value='custom';changed();status('Setelan dimuat. Periksa ukuran dan crop pada gambar ini.');}catch(err){status('Setelan gagal dimuat: '+err.message,true);}finally{e.target.value='';}});
$('#inspect').addEventListener('click',()=>{setView('result');$('#zoom').value='1';render(true,true);});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(picking){picking=false;$('#eyedropper').setAttribute('aria-pressed','false');draw();}else if(busy)stopJob();}});
window.addEventListener('beforeunload',()=>worker?.terminate());
lastSnapshot=snapshot();syncControls();
