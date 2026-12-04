const $=s=>document.querySelector(s),copy=o=>structuredClone(o),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let data=copy(window.DEFAULT_PRODUCT),projectId=null,active=1,dirty=false,frameReady=false,renderTimer,draftTimer,toastTimer,db,revision=0;
const labels=['Foto utama','Detail desain','Bahan','Konstruksi & fit','Ukuran','Perawatan'];
const help=['Ganti foto dan nama untuk rilis berikutnya.','Pakai crop foto utama atau unggah dua foto detail berbeda.','Spesifikasi ini dapat dipakai ulang untuk bahan yang sama.','Isi detail jahitan dan potongan sesuai produk.','Angka ukuran dalam cm. Acuan BB dalam kg.','Petunjuk perawatan yang tampil pada halaman terakhir.'];
const get=(obj,key)=>key.split('.').reduce((o,k)=>o?.[k],obj);
function set(obj,key,value){const keys=key.split('.');let o=obj;for(const k of keys.slice(0,-1))o=o[k];o[keys.at(-1)]=value;}
function field(label,key,options={}){const value=get(data,key);return `<label class="field"><span>${label}</span>${options.area?`<textarea data-key="${key}" maxlength="${options.max||220}" rows="3">${esc(value)}</textarea>`:`<input data-key="${key}" type="${options.number?'number':'text'}" ${options.number?'min="1" step="1"':''} maxlength="${options.max||70}" value="${esc(value)}">`}${options.note?`<small>${options.note}</small>`:''}</label>`;}
function upload(key,label,thumb){return `<div class="upload"><div class="upload-top"><img src="${esc(thumb||data.image)}" alt="Foto saat ini"><span>${label}</span></div><label class="upload-choice" for="file-${key}"><span>Pilih foto</span><input id="file-${key}" type="file" accept="image/png,image/jpeg,image/webp" data-upload="${key}"></label><p>PNG, JPG, atau WebP · maksimal 8 MB.</p>${key!=='image'?`<button type="button" data-clear="${key}">Gunakan foto utama</button>`:''}</div>`;}

function dimensions(n){return data['detailImage'+n]?[data['detailWidth'+n],data['detailHeight'+n]]:[data.sourceWidth,data.sourceHeight];}
function cropControls(n){const [w,h]=dimensions(n),c=data[n===1?'riderCrop':'neckCrop'];return `<div class="crop-controls"><label class="field"><span>Posisi horizontal</span><input type="range" min="0" max="100" data-crop="${n}" data-axis="x" value="${c[0]/Math.max(1,w-c[2])*100}"></label><label class="field"><span>Posisi vertikal</span><input type="range" min="0" max="100" data-crop="${n}" data-axis="y" value="${c[1]/Math.max(1,h-c[3])*100}"></label><label class="field"><span>Area yang terlihat · kecil = zoom dekat</span><input type="range" min="10" max="100" data-crop="${n}" data-axis="zoom" value="${c[2]/w*100}"></label></div>`;}
function renderFields(){
 $('#editor-title').textContent=labels[active-1];$('#preview-title').textContent=labels[active-1];$('#editor-help').textContent=help[active-1];$('#page-note').textContent=active<=2?'Khusus produk · ganti setiap rilis':'Template bersama · gunakan untuk spesifikasi yang sama';
 let html='';
 if(active===1)html=field('Nama produk','name',{max:42})+field('Warna','color',{max:36})+field('Potongan / fit','fit',{max:45})+upload('image','Foto utama produk');
 if(active===2)html=field('Judul detail','detailTitle',{max:44})+field('Deskripsi','detailDescription',{area:true,max:160})+'<h3 class="form-section">Detail besar</h3>'+upload('detailImage1','Foto detail pertama',data.detailImage1)+cropControls(1)+'<h3 class="form-section">Detail kecil</h3>'+upload('detailImage2','Foto detail kedua',data.detailImage2)+cropControls(2)+field('Teks utama / Arab','detailTwo',{max:50})+field('Keterangan','detailTwoCaption',{max:40})+field('Catatan detail','detailAccent',{area:true,max:90});
 if(active===3)html=field('Judul halaman','materialHeadline',{area:true,max:55})+field('Nama bahan','material',{max:40})+field('Pabrik / supplier','supplier',{max:35})+field('Gramasi (GSM)','gsm',{max:14})+field('Karakter bahan','materialNote',{max:45})+field('Keunggulan pertama','feature1',{max:42})+field('Keunggulan kedua','feature2',{max:42})+field('Catatan komposisi','purity',{max:85});
 if(active===4)html=field('Potongan / fit','fit',{max:45})+data.construction.map((s,i)=>`<h3 class="form-section">${['Kerah','Pundak','Leher','Ujung lengan & bawah'][i]}</h3>`+field('Detail',`construction.${i}.title`,{max:35})+field('Keterangan',`construction.${i}.text`,{area:true,max:90})).join('');
 if(active===5)html='<div class="size-row labels"><span>Size</span><span>Lebar</span><span>Panjang</span><span>BB (kg)</span></div>'+data.sizes.map((s,i)=>`<div class="size-row"><input aria-label="Ukuran ${i+1}" data-key="sizes.${i}.size" value="${esc(s.size)}" maxlength="4"><input aria-label="Lebar ${esc(s.size)}" data-key="sizes.${i}.width" type="number" min="1" max="120" value="${s.width}"><input aria-label="Panjang ${esc(s.size)}" data-key="sizes.${i}.length" type="number" min="1" max="150" value="${s.length}"><input aria-label="Berat badan ${esc(s.size)}" data-key="sizes.${i}.weight" maxlength="12" value="${esc(s.weight)}"></div>`).join('')+'<p class="field"><small>Ukur kaos dalam keadaan rata. Lebar diukur dari ketiak ke ketiak; acuan berat badan hanya perkiraan.</small></p>';
 if(active===6)html=data.care.map((s,i)=>`<h3 class="form-section">Petunjuk ${i+1}</h3>`+field('Judul',`care.${i}.title`,{max:30})+field('Keterangan',`care.${i}.text`,{area:true,max:85})).join('');
 $('#fields').innerHTML=html;
 document.querySelectorAll('#page-tabs button').forEach((b,i)=>b.setAttribute('aria-selected',String(i+1===active)));
}
function toast(message,error=false){$('#toast').textContent=message;$('#toast').style.display='block';$('#toast').style.background=error?'#e7b5a8':'#e8d8b8';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').style.display='none',4500);}
async function api(url,options){const r=await fetch(url,options);if(!r.ok){let b;try{b=await r.json();}catch{}throw new Error(b?.error||'Server tidak dapat dihubungi.');}return r;}
function status(text){$('#save-status').textContent=text;}
function changed(){revision++;dirty=true;status('Belum disimpan');clearTimeout(renderTimer);renderTimer=setTimeout(updatePreview,120);clearTimeout(draftTimer);draftTimer=setTimeout(storeDraft,500);}
async function updatePreview(){if(!frameReady)return;try{await $('#preview').contentWindow.renderProduct(copy(data),active);$('#export-status').classList.remove('error');}catch(e){toast('Preview: '+e.message,true);}}
function scalePreview(){
 const area=$('.preview-area'),style=getComputedStyle(area),mobile=matchMedia('(max-width:720px)').matches;
 const availableHeight=area.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom);
 const size=Math.max(0,Math.min(area.clientWidth,mobile?480:660,mobile?Infinity:availableHeight));
 const frame=$('#preview-frame');frame.style.width=size+'px';frame.style.height=size+'px';
 $('#preview').style.transform='scale('+frame.clientWidth/1080+')';
}
new ResizeObserver(scalePreview).observe($('.preview-area'));
window.addEventListener('resize',scalePreview);
function resetEditorScroll(){$('.editor-scroll').scrollTop=0;}
$('#preview').addEventListener('load',()=>{frameReady=true;updatePreview();scalePreview();});
$('#page-tabs').innerHTML=labels.map((label,i)=>`<button role="tab" aria-selected="${i===0}" data-page="${i+1}">${label}</button>`).join('');
$('#page-tabs').addEventListener('click',e=>{const b=e.target.closest('[data-page]');if(!b)return;active=Number(b.dataset.page);renderFields();resetEditorScroll();if(frameReady)$('#preview').contentWindow.showPage(active);});
$('#fields').addEventListener('submit',e=>e.preventDefault());
$('#fields').addEventListener('input',e=>{
 const t=e.target;if(t.dataset.key){set(data,t.dataset.key,t.type==='number'?Number(t.value):t.value);changed();}
 if(t.dataset.crop){const n=Number(t.dataset.crop),key=n===1?'riderCrop':'neckCrop',[w,h]=dimensions(n),c=data[key],v=Number(t.value)/100;
  if(t.dataset.axis==='x')c[0]=Math.round(v*Math.max(0,w-c[2]));
  if(t.dataset.axis==='y')c[1]=Math.round(v*Math.max(0,h-c[3]));
  if(t.dataset.axis==='zoom'){const ratio=n===1?552/565:370/320,oldW=c[2],oldH=c[3];c[2]=Math.min(w*v,h*ratio);c[3]=c[2]/ratio;c[0]=Math.max(0,Math.min(w-c[2],c[0]+(oldW-c[2])/2));c[1]=Math.max(0,Math.min(h-c[3],c[1]+(oldH-c[3])/2));const group=t.closest('.crop-controls');group.querySelector('[data-axis=x]').value=c[0]/Math.max(1,w-c[2])*100;group.querySelector('[data-axis=y]').value=c[1]/Math.max(1,h-c[3])*100;}
  changed();
 }
});
function defaultCrop(w,h,n){const ratio=n===1?552/565:370/320,width=Math.min(w,h*ratio),height=width/ratio;return[(w-width)/2,(h-height)/2,width,height];}
$('#fields').addEventListener('change',async e=>{
 const key=e.target.dataset.upload;if(!key)return;const f=e.target.files[0];if(!f)return;
 if(!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>8*1024*1024){toast('Pilih PNG, JPG, atau WebP maksimal 8 MB.',true);return;}
 try{const src=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(f);});const img=new Image();img.src=src;await img.decode();
 if(img.width>12000||img.height>12000)throw new Error('Dimensi foto terlalu besar. Maksimal 12000 piksel per sisi.');
 data[key]=src;if(key==='image'){data.sourceWidth=img.width;data.sourceHeight=img.height;for(const n of [1,2])if(!data['detailImage'+n])data[n===1?'riderCrop':'neckCrop']=defaultCrop(img.width,img.height,n);}
 else{const n=key.endsWith('1')?1:2;data['detailWidth'+n]=img.width;data['detailHeight'+n]=img.height;data[n===1?'riderCrop':'neckCrop']=defaultCrop(img.width,img.height,n);}
 changed();renderFields();toast('Foto diperbarui. Atur area detail dengan slider.');
 }catch(e){toast(e.message||'Foto tidak dapat dibaca.',true);}
});
$('#fields').addEventListener('click',e=>{const key=e.target.dataset.clear;if(!key)return;const n=key.endsWith('1')?1:2;data[key]='';data[n===1?'riderCrop':'neckCrop']=defaultCrop(data.sourceWidth,data.sourceHeight,n);changed();renderFields();});
function confirmAction(title,text){return new Promise(resolve=>{const d=$('#confirm-dialog');$('#confirm-title').textContent=title;$('#confirm-text').textContent=text;d.showModal();const finish=v=>{d.close();resolve(v);};$('#confirm-yes').onclick=()=>finish(true);$('#confirm-no').onclick=()=>finish(false);d.oncancel=e=>{e.preventDefault();finish(false);};});}
async function listProjects(){const {projects}=await(await api('/api/projects')).json();$('#projects').innerHTML='<option value="">Template / produk baru</option>'+projects.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('');$('#projects').value=projectId||'';}
$('#save-project').onclick=async()=>{const b=$('#save-project'),locked=[$('#projects'),$('#new-project'),$('#restore-template')];b.disabled=true;locked.forEach(e=>e.disabled=true);const savedRevision=revision;try{const result=await(await api('/api/projects',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:projectId,data})})).json();projectId=result.id;dirty=revision!==savedRevision;status(dirty?'Ada perubahan baru':'Tersimpan di komputer');await listProjects();await storeDraft();toast('Produk tersimpan.');}catch(e){toast(e.message,true);}finally{b.disabled=false;locked.forEach(e=>e.disabled=false);}};
$('#projects').onchange=async e=>{const id=e.target.value;if(dirty&&!await confirmAction('Buka produk lain?','Perubahan yang belum disimpan pada produk ini akan diganti.')){e.target.value=projectId||'';return;}try{data=id?(await(await api('/api/projects/'+id)).json()).data:copy(window.DEFAULT_PRODUCT);projectId=id||null;dirty=false;revision++;status(id?'Produk tersimpan':'Template Umar');renderFields();resetEditorScroll();await updatePreview();await storeDraft();}catch(err){toast(err.message,true);}};
$('#new-project').onclick=()=>{data=copy(data);projectId=null;data.name='Produk baru';changed();renderFields();$('#projects').value='';active=1;renderFields();resetEditorScroll();updatePreview();toast('Salinan siap. Isi nama dan foto produk baru.');};
$('#restore-template').onclick=async()=>{if(!await confirmAction('Kembali ke template Umar?','Isian saat ini akan diganti dengan template awal. Produk yang sudah disimpan tetap tersedia.'))return;data=copy(window.DEFAULT_PRODUCT);projectId=null;dirty=false;revision++;active=1;renderFields();updatePreview();$('#projects').value='';status('Template Umar');storeDraft();};
async function download(which){const buttons=[$('#download-page'),$('#download-all')];buttons.forEach(b=>b.disabled=true);$('#export-status').classList.remove('error');$('#export-status').textContent=which==='all'?'Menyiapkan enam gambar dan file ZIP…':'Menyiapkan PNG resolusi penuh…';try{
 const r=await api('/api/export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data,page:which})}),blob=await r.blob(),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=(data.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'aql')+(which==='all'?'-marketplace.zip':`-0${which}.png`);a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);$('#export-status').textContent=which==='all'?'Enam PNG 2160 × 2160 px berhasil diunduh.':'PNG 2160 × 2160 px berhasil diunduh.';
 }catch(e){$('#export-status').classList.add('error');$('#export-status').textContent=e.message;}finally{buttons.forEach(b=>b.disabled=false);}}
$('#download-page').onclick=()=>download(active);$('#download-all').onclick=()=>download('all');
async function initDB(){db=await new Promise((resolve,reject)=>{const r=indexedDB.open('aql-marketplace-studio',1);r.onupgradeneeded=()=>r.result.createObjectStore('draft');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});const draft=await new Promise(resolve=>{const r=db.transaction('draft').objectStore('draft').get('current');r.onsuccess=()=>resolve(r.result);r.onerror=()=>resolve(null);});if(draft?.data){data={...copy(window.DEFAULT_PRODUCT),...draft.data};projectId=draft.id;dirty=!!draft.dirty;status(dirty?'Draf dipulihkan':'Produk tersimpan');renderFields();updatePreview();}}
async function storeDraft(){if(!db)return;return new Promise(resolve=>{const t=db.transaction('draft','readwrite');t.objectStore('draft').put({data,id:projectId,dirty},'current');t.oncomplete=resolve;t.onerror=()=>{status('Draf gagal disimpan — klik Simpan produk');resolve();};});}
renderFields();initDB().catch(()=>status('Simpan produk untuk menyimpan perubahan')).finally(()=>listProjects().catch(e=>toast(e.message,true)));
