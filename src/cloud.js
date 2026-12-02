/* ---------- ☁ Bulut: akkaunt, loyihani onlayn saqlash va boshqa kompyuterda davom ettirish (Soundtrap kabi) ----------
   Uyda ishlaysiz → har o'zgarishdan bir necha soniya keyin loyiha bulutga yoziladi → ishxonada shu akkaunt bilan kirasiz → «Bulutdagi loyihalar»dan ochasiz.
   Ovoz fayllari SHA-256 bo'yicha bir marta yuklanadi; keyingi saqlashlarda faqat loyiha tuzilishi (bir necha KB) yuboriladi.
   Lokal baza (Documents / Sahna Ovozi) va .sahna fayllar joyida qoladi — internet bo'lmasa pult odatdagidek ishlaydi. */
const CLOUD=(()=>{
 const K=k=>'sahnaOvozi.'+k;
 const LSJ=(k,v)=>{try{if(v===undefined)return JSON.parse(localStorage.getItem(K(k))||'null');if(v===null)localStorage.removeItem(K(k));else localStorage.setItem(K(k),JSON.stringify(v));}catch(_){}return null;};
 const api=()=>LIC.api()+'/api/cloud';
 let acc=LSJ('cloud');          // {tok, login, name}
 let link=LSJ('cloudLink');     // {id, rev, name} — joriy loyiha qaysi bulut loyihasiga bog'langan
 let opt=LSJ('cloudOpt')||{auto:true};
 let me=null,state='off',stateMsg='',busy=false,pending=false,dT=null,lastPush=0,lastCheck=0,newer=null,conflictShown=false;
 const hashCache=new Map();     // asset id → {len, name, hash}
 const platform=()=>NATIVE?(window.azNative.platform||'desktop'):(isStandalone()?'pwa':'web');
 const fmtMB=b=>(b/1048576).toFixed(b>=1073741824?0:1)+' MB';
 const fmtT=t=>{try{return new Date(t).toLocaleString(AZL(),{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});}catch(_){return '';}};
 const devName=d=>d?LIC.fmtDev(d):'—';
 const isMe=d=>d===LIC.dev();

 async function call(path,o){
  o=o||{};const h=Object.assign({},o.headers||{});
  if(acc&&acc.tok)h.Authorization='Bearer '+acc.tok;
  let body=o.body;if(o.json!==undefined){h['Content-Type']='application/json';body=JSON.stringify(o.json);}
  let r;try{r=await fetch(api()+path,{method:o.method||(body?'POST':'GET'),headers:h,body,cache:'no-store'});}
  catch(e){throw Object.assign(new Error('Internet yo\'q yoki server javob bermadi'),{code:'net'});}
  if(o.raw&&r.ok)return r;
  let j={};try{j=await r.json();}catch(_){}
  if(r.status===401&&j.error==='auth'){acc=null;LSJ('cloud',null);me=null;setState('off');}
  if(!r.ok)throw Object.assign(new Error(j.msg||('Server xatosi '+r.status)),{code:j.error||r.status,data:j,status:r.status});
  return j;
 }
 function setState(s,msg){state=s;stateMsg=msg||'';badge();}
 function badge(){
  const b=document.getElementById('cloudBtn');if(!b)return;
  b.dataset.st=state;const t=b.querySelector('.cbl');
  const L={off:'Bulut',idle:'Bulut',ok:'Saqlandi',sync:'Yuklanmoqda…',wait:'Kutilmoqda',err:'Xato',net:'Oflayn',newer:'Yangisi bor'};
  if(t)t.textContent=L[state]||'Bulut';
  b.title=state==='off'?'☁ Bulut: onlayn saqlash va boshqa kompyuterda davom ettirish — kirish':
   (acc?acc.login+' · ':'')+(link?'«'+link.name+'» bulutda'+(link.at?' · '+fmtT(link.at):''):'joriy loyiha bulutga ulanmagan')+(stateMsg?' · '+stateMsg:'');
 }

 // ---------- loyiha → bulut ----------
 async function hashOf(id,sv){
  const len=sv.data.byteLength,c=hashCache.get(id);
  if(c&&c.len===len&&c.name===sv.name)return c.hash;
  const d=await crypto.subtle.digest('SHA-256',sv.data);
  const hash=[...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,'0')).join('');
  hashCache.set(id,{len,name:sv.name,hash});return hash;
 }
 async function buildHead(){
  const saved=await Store.all();const assets=[],blobs={};
  for(const id of usedAssets()){const sv=saved[id];if(!sv||!sv.data)continue;
   const hash=await hashOf(id,sv);blobs[hash]=sv.data;
   assets.push({id,kind:META[id].kind==='user'?'user':'override',title:META[id].title,group:META[id].group||null,name:sv.name,hash,size:sv.data.byteLength});}
  show.pos={cur,next,bank};
  return {head:{show:JSON.parse(JSON.stringify(show)),assets},blobs};
 }
 async function upload(missing,blobs,quiet){
  let i=0,tot=missing.reduce((s,h)=>s+(blobs[h]?blobs[h].byteLength:0),0),done=0;
  for(const h of missing){const d=blobs[h];if(!d)continue;i++;
   setState('sync',i+'/'+missing.length+' fayl · '+fmtMB(done)+' / '+fmtMB(tot));
   if(!quiet)toast('☁ Ovoz fayllari yuklanmoqda: '+i+'/'+missing.length+' ('+fmtMB(done)+' / '+fmtMB(tot)+')');
   await call('/blob/'+h,{method:'PUT',body:d,headers:{'Content-Type':'application/octet-stream'}});done+=d.byteLength;}
 }
 async function push(o){
  o=o||{};
  if(!acc||busy){if(busy)pending=true;return false;}
  if(!navigator.onLine){setState('net','Internet yo\'q — ulanganda o\'zi yuklaydi');pending=true;return false;}
  busy=true;pending=false;setState('sync');
  try{
   const {head,blobs}=await buildHead();
   const {missing}=await call('/have',{json:{hashes:Object.keys(blobs)}});
   if(missing.length)await upload(missing,blobs,o.quiet);
   const nm=o.name||(link&&link.name)||(proj.name!=='Nomsiz loyiha'?proj.name:(show.title.replace(/[\[\]]/g,'').trim()||'Loyiha'));
   let r;
   for(let k=0;k<2;k++){
    try{r=await call('/save',{json:{id:o.asNew?null:(link&&link.id),name:nm,baseRev:link?link.rev:0,force:!!o.force,snapshot:!!o.snapshot,head}});break;}
    catch(e){if(e.code==='missing'&&k===0){await upload(e.data.missing||[],blobs,o.quiet);continue;}throw e;}
   }
   link={id:r.id,rev:r.rev,name:r.name,at:r.updated};LSJ('cloudLink',link);lastPush=Date.now();newer=null;conflictShown=false;
   // loyiha fayli ulanmagan bo'lsa — bulutdagi nusxa asosiy saqlash joyi: nomi va «saqlangan» holati shundan
   if(!proj.handle){if(proj.name==='Nomsiz loyiha'||o.asNew||o.name)proj.name=r.name;if(proj.dirty)proj.dirty=false;renderProj();storeProj();}
   setState('ok','oxirgi saqlash '+fmtT(r.updated));
   if(!o.quiet)toast('☁ Bulutga saqlandi: '+r.name);
   logEvent('Bulutga saqlandi: '+r.name+' · versiya '+r.rev);
   if(me)refreshMe();
   return true;
  }catch(e){
   if(e.code==='conflict'){setState('newer','bulutda yangiroq versiya');if(!conflictShown||!o.quiet){conflictShown=true;conflictDlg(e.data);}}
   else if(e.code==='net'){setState('net',e.message);pending=true;}
   else if(e.code==='noproj'||(e.status===400&&/belgisi/.test(e.message))){link=null;LSJ('cloudLink',null);setState('err',e.message);}
   else{setState('err',e.message);if(!o.quiet)toast('☁ '+e.message);}
   return false;
  }finally{busy=false;if(pending&&state!=='net'&&state!=='newer'&&state!=='err')schedule(4000);}
 }
 function schedule(ms){clearTimeout(dT);dT=setTimeout(()=>{const wait=15000-(Date.now()-lastPush);if(wait>0){schedule(wait);return;}push({quiet:true});},ms);}
 function touch(){if(!acc||!link||!opt.auto||projLoading)return;if(state!=='newer'){setState('wait','o\'zgarish bor — bir necha soniyada bulutga yoziladi');}else return;schedule(6000);}

 function conflictDlg(d){
  openModal('☁ Bulutda yangiroq versiya bor','<p class="hint" style="font-size:14px;color:var(--text)">«'+esc(d.name||link.name)+'» loyihasi <b>'+(isMe(d.dev)?'shu kompyuterda':'boshqa qurilmada ('+esc(devName(d.dev))+')')+'</b> '+esc(fmtT(d.updated))+' da saqlangan — bu siz ochgan versiyadan yangiroq.</p><p class="hint">Avtomatik saqlash to\'xtatildi, hech narsa yo\'qolmadi. Tanlang:</p>',
   [{label:'Bekor',fn:()=>{}},{label:'Meniki ustidan yozilsin',cls:'danger',fn:()=>{push({force:true,snapshot:true});}},{label:'Bulutdagini ochish',cls:'primary',fn:()=>{setTimeout(()=>openCloud(link.id),30);}}]);
 }

 // ---------- bulut → loyiha ----------
 async function openCloud(id,rev){
  if(!acc){loginDlg();return;}
  const go=async()=>{
   try{
    setState('sync','loyiha ochilmoqda');toast('☁ Loyiha bulutdan olinmoqda…');
    const r=await call('/project?id='+encodeURIComponent(id)+(rev?'&rev='+rev:''),{raw:true});
    const curRev=+r.headers.get('X-Rev')||0;const head=await r.json();
    const saved=await Store.all();const data={};
    const need=[];
    for(const a of head.assets){const sv=saved[a.id];
     if(sv&&sv.data&&sv.data.byteLength===a.size&&(await hashOf(a.id,sv))===a.hash){data[a.hash]=sv.data;continue;}
     if(!data[a.hash])need.push(a);}
    let i=0;const tot=need.reduce((s,a)=>s+a.size,0);let done=0;
    for(const a of need){if(data[a.hash])continue;i++;
     setState('sync',i+'/'+need.length+' fayl');toast('☁ Ovoz fayllari olinmoqda: '+i+'/'+need.length+' ('+fmtMB(done)+' / '+fmtMB(tot)+')');
     const b=await call('/blob/'+a.hash,{raw:true});data[a.hash]=await b.arrayBuffer();done+=a.size;}
    await applyProjectHead(head,a=>{const d=data[a.hash];if(!d)throw 0;return d;},head.name,null);
    for(const a of head.assets)if(data[a.hash])hashCache.set(a.id,{len:a.size,name:a.name,hash:a.hash});
    link={id,rev:curRev||head.rev,name:head.name,at:Date.now()};LSJ('cloudLink',link);newer=null;conflictShown=false;
    setState('ok',rev?'versiya '+rev+' ochildi':'bulutdan ochildi');
    if(rev)toast('☁ '+rev+'-versiya ochildi. O\'zgartirsangiz, u joriy versiya bo\'lib saqlanadi.');
    logEvent('Bulutdan ochildi: '+head.name+(rev?' · versiya '+rev:''));
    if(!$('#hub').hidden)hideHub();
   }catch(e){setState('err',e.message);toast('☁ Ochib bo\'lmadi: '+e.message);}
  };
  // bulutga ulangan loyiha bulutda saqlangan bo'lsa (yoki shu loyihaning o'zi qayta ochilsa) — «faylga saqlanmagan» so'rovi kerak emas
  if(proj.dirty&&!(link&&(link.id===id||state==='ok')))guardDirty(go);else go();
 }
 function onLoaded(l){ // fayldan ochilgan / yangi loyiha → bulut bog'lanishi uziladi
  if(l)return;link=null;LSJ('cloudLink',null);newer=null;clearTimeout(dT);setState(acc?'idle':'off');}

 // ---------- akkaunt ----------
 async function refreshMe(){
  if(!acc)return null;
  try{me=await call('/me');acc.name=me.user.name;LSJ('cloud',acc);
   if(link){const p=me.projects.find(x=>x.id===link.id);
    if(!p){link=null;LSJ('cloudLink',null);}
    else if(p.rev>link.rev&&!isMe(p.dev)){newer=p;setState('newer',devName(p.dev)+' da '+fmtT(p.updated)+' saqlangan');}
    else if(state==='off'||state==='idle'||state==='net')setState('ok');}
   else if(state==='off'||state==='net')setState('idle');
   lastCheck=Date.now();return me;
  }catch(e){if(e.code==='net')setState('net',e.message);else if(acc)setState('err',e.message);return null;}
 }
 function newerToast(){
  if(!newer||!link)return;
  openModal('☁ Bulutda yangiroq versiya',"<p class=\"hint\" style=\"font-size:14px;color:var(--text)\">«"+esc(link.name)+"» loyihasi <b>"+esc(devName(newer.dev))+"</b> qurilmada "+esc(fmtT(newer.updated))+" da o'zgartirilgan. Davom ettirish uchun yangi versiyani oching.</p>",
   [{label:'Keyinroq',fn:()=>{}},{label:'Yangi versiyani ochish',cls:'primary',fn:()=>{setTimeout(()=>openCloud(link.id),30);}}]);
 }
 function loginDlg(mode,err,devices,prev){
  mode=mode||'login';prev=prev||{};
  if(IS_FRAME){toast('☁ Bulut o\'rnatilgan ilovada yoki brauzerda (sahna-ovozi.pages.dev) ishlaydi');return;}
  const reg=mode==='register';
  const body=(err?'<div class="warn">'+esc(err)+'</div>':'')+
   '<p class="hint" style="font-size:14px;color:var(--text)">Bulut akkaunti bilan loyihangiz <b>uyda ham, ishxonada ham</b> bir xil bo\'ladi: uyda o\'zgartirasiz — ishxonada kirib, shu joyidan davom ettirasiz. Bitta to\'lov akkauntdagi <b>3 tagacha</b> qurilmada ishlaydi.</p>'+
   '<div class="frow"><button type="button" class="btn'+(reg?'':' primary')+'" data-cmode="login">Kirish</button><button type="button" class="btn'+(reg?' primary':'')+'" data-cmode="register">Ro\'yxatdan o\'tish</button></div>'+
   '<div class="field"><label for="clLogin">Login — telefon raqami, email yoki nom</label><input class="inp" id="clLogin" autocomplete="username" value="'+esc(prev.login||'')+'" placeholder="901234567 yoki ism@mail.uz"></div>'+
   (reg?'<div class="field"><label for="clName">Ismingiz (ixtiyoriy)</label><input class="inp" id="clName" value="'+esc(prev.name||'')+'"></div>':'')+
   '<div class="field"><label for="clPass">Parol (kamida 6 belgi)</label><input class="inp" id="clPass" type="password" autocomplete="'+(reg?'new-password':'current-password')+'"></div>'+
   (devices?'<div class="field"><span class="flabel">Akkauntdagi qurilmalar — uziladiganini belgilang</span>'+devices.map(d=>'<label class="chk"><input type="checkbox" data-cunl="'+d.dev+'"> '+esc(devName(d.dev))+' · '+esc(d.platform||'')+' · oxirgi: '+esc(fmtT(d.last))+'</label>').join('')+'</div>':'')+
   (reg?'':'<p class="hint">Parolni unutdingizmi? «✉ Administrator» ga loginingizni yozing — parol tiklab beriladi.</p>');
  openModal(reg?'☁ Bulut — ro\'yxatdan o\'tish':'☁ Bulutga kirish',body,[{label:'Bekor',fn:()=>{}},{label:reg?'Ro\'yxatdan o\'tish':'Kirish',cls:'primary',fn:()=>{doAuth(reg?'register':'login');return false;}}],
   {click:(e,b)=>{if(b.dataset.cmode){const p={login:val('clLogin'),name:val('clName')};closeModal();setTimeout(()=>loginDlg(b.dataset.cmode,null,null,p),20);}}});
  const p=document.getElementById('clPass');if(p)p.addEventListener('keydown',e=>{if(e.key==='Enter')doAuth(reg?'register':'login');});
 }
 async function doAuth(action){
  const login=val('clLogin').trim(),pass=val('clPass'),name=val('clName');
  const unlink=[...document.querySelectorAll('[data-cunl]:checked')].map(x=>x.dataset.cunl);
  if(!login||!pass){toast('Login va parolni yozing');return;}
  toast('☁ Tekshirilmoqda…');
  try{const r=await call('/auth',{json:{action,login,pass,name,dev:LIC.dev(),platform:platform(),unlink}});
   acc={tok:r.token,login:r.user.login,name:r.user.name};LSJ('cloud',acc);closeModal();
   toast('☁ Xush kelibsiz, '+r.user.name+'!');logEvent('Bulutga kirildi: '+r.user.login);
   setState('idle');await refreshMe();
   if(LIC.check)LIC.check();
   setTimeout(()=>panel(),60);
   renderHub();
  }catch(e){closeModal();setTimeout(()=>loginDlg(action,e.message,e.code==='devices'?e.data.devices:null,{login,name}),20);}
 }
 async function logout(){
  try{await call('/auth',{json:{action:'logout'}});}catch(_){}
  acc=null;me=null;LSJ('cloud',null);link=null;LSJ('cloudLink',null);setState('off');toast('☁ Bulutdan chiqildi (loyihalar bulutda qoladi)');renderHub();
 }

 // ---------- oynalar ----------
 function projRow(p){
  const cur=link&&link.id===p.id;
  return '<div class="cprow'+(cur?' cur':'')+'"><span class="cpi"><b>'+esc(p.name)+(cur?' <span class="okc">· ochiq</span>':'')+'</b><span class="muted">'+esc(p.title||'—')+' · '+p.cues+' cue · '+p.sounds+' ovoz · '+fmtMB(p.size)+'</span><span class="muted">'+esc(fmtT(p.updated))+' · '+(isMe(p.dev)?'shu qurilmada':esc(devName(p.dev)))+' · v'+p.rev+'</span></span>'+
   '<button type="button" class="btn primary" data-copen="'+p.id+'">'+(cur?'Qayta ochish':'Ochish')+'</button><button type="button" class="btn" data-cver="'+p.id+'">Versiyalar</button><button type="button" class="btn" data-cren="'+p.id+'">✎</button><button type="button" class="btn danger" data-cdel="'+p.id+'">🗑</button></div>';
 }
 async function panel(){
  if(IS_FRAME){toast('☁ Bulut o\'rnatilgan ilovada yoki brauzerda (sahna-ovozi.pages.dev) ishlaydi');return;}
  if(!acc){loginDlg();return;}
  openModal('☁ Bulut','<p class="hint">Yuklanmoqda…</p>',[{label:'Yopish',fn:()=>{}}]);
  await refreshMe();
  if(!acc){closeModal();loginDlg();return;}
  if(!me){$('#mBody').innerHTML='<div class="warn">'+esc(stateMsg||'Server bilan bog\'lanib bo\'lmadi')+'</div>';return;}
  const u=me.user,pct=Math.min(100,Math.round(u.used/u.quota*100));
  const curInfo=link?'<div class="warn" style="background:#16181D;border-color:var(--line2);color:var(--text)"><b>Joriy loyiha: «'+esc(link.name)+'»</b> — bulutga ulangan · versiya '+link.rev+'<br><span class="muted" style="font-size:12px">'+esc({ok:'✓ Hammasi saqlangan',sync:'Yuklanmoqda…',wait:'O\'zgarish bor — bir necha soniyada yoziladi',net:'Internet yo\'q — ulanganda o\'zi yuklaydi',newer:'Bulutda yangiroq versiya bor',err:'Xato: '+stateMsg,idle:''}[state]||'')+'</span></div>'+
   '<div class="frow"><button type="button" class="btn primary" id="clPush">Hozir saqlash</button><button type="button" class="btn" id="clSnap">Versiya nusxasini olish</button><button type="button" class="btn" id="clAsNew">Yangi bulut loyihasi qilib saqlash</button><button type="button" class="btn" id="clUnlinkP">Bulutdan uzish</button></div>'
   :'<div class="warn" style="background:#16181D;border-color:var(--line2);color:var(--text)"><b>Joriy loyiha «'+esc(proj.name)+'» bulutda emas.</b> Yuklang — keyin har o\'zgarish avtomatik bulutga yoziladi.</div><div class="frow"><button type="button" class="btn primary" id="clUp">☁ Joriy loyihani bulutga yuklash</button></div>';
  const body=curInfo+
   '<div class="field"><label class="chk"><input type="checkbox" id="clAuto"'+(opt.auto?' checked':'')+'> Avto-sinxron: har o\'zgarishdan keyin bulutga saqlash (Soundtrap kabi)</label></div>'+
   '<div class="field"><span class="flabel">Bulutdagi loyihalar ('+me.projects.length+')</span>'+(me.projects.length?me.projects.map(projRow).join(''):'<div class="empty">Hali bulutda loyiha yo\'q</div>')+'</div>'+
   '<div class="field"><span class="flabel">Joy: '+fmtMB(u.used)+' / '+fmtMB(u.quota)+'</span><div class="cbar"><i style="width:'+pct+'%"></i></div><div class="frow"><button type="button" class="btn" id="clClean">Joyni tozalash</button></div></div>'+
   '<div class="field"><span class="flabel">Qurilmalar ('+me.devices.length+' / 3) — bitta to\'lov hammasida ishlaydi</span>'+me.devices.map(d=>'<div class="cprow"><span class="cpi"><b>'+esc(devName(d.dev))+(isMe(d.dev)?' <span class="okc">· shu qurilma</span>':'')+'</b><span class="muted">'+esc(d.platform||'')+' · oxirgi: '+esc(fmtT(d.last))+'</span></span>'+(isMe(d.dev)?'':'<button type="button" class="btn danger" data-cunlink="'+d.dev+'">Uzish</button>')+'</div>').join('')+'</div>'+
   '<p class="hint">Akkaunt: <b>'+esc(u.login)+'</b>'+(u.name&&u.name!==u.login?' · '+esc(u.name):'')+'</p>';
  openModal('☁ Bulut',body,[{label:'Chiqish',cls:'danger',fn:()=>{logout();}},{label:'Yopish',cls:'primary',fn:()=>{}}],{
   change:e=>{if(e.target.id==='clAuto'){opt.auto=e.target.checked;LSJ('cloudOpt',opt);if(opt.auto&&link)touch();}},
   click:async(e,b)=>{const d=b.dataset;
    if(b.id==='clUp'||b.id==='clAsNew'){closeModal();await push({asNew:b.id==='clAsNew',snapshot:true});panel();}
    else if(b.id==='clPush'){closeModal();await push({snapshot:false});}
    else if(b.id==='clSnap'){closeModal();await push({snapshot:true});}
    else if(b.id==='clUnlinkP'){onLoaded(null);closeModal();toast('Joriy loyiha bulutdan uzildi — bulutdagi nusxa joyida qoladi');}
    else if(b.id==='clClean'){toast('☁ Tozalanmoqda…');try{const r=await call('/clean',{json:{}});toast('☁ '+r.removed+' ta keraksiz fayl o\'chirildi · '+fmtMB(r.freed)+' bo\'shadi');panel();}catch(er){toast('☁ '+er.message);}}
    else if(d.copen){closeModal();openCloud(d.copen);}
    else if(d.cver){versions(d.cver);}
    else if(d.cren){const p=me.projects.find(x=>x.id===d.cren);const n=prompt('Yangi nom:',p?p.name:'');if(!n||!n.trim())return;try{await call('/project',{json:{id:d.cren,name:n.trim()}});if(link&&link.id===d.cren){link.name=n.trim();LSJ('cloudLink',link);}panel();}catch(er){toast('☁ '+er.message);}}
    else if(d.cdel){const p=me.projects.find(x=>x.id===d.cdel);if(!confirm('«'+(p?p.name:'')+'» bulutdan butunlay o\'chirilsinmi? (Kompyuterdagi nusxaga tegilmaydi)'))return;try{await call('/project?id='+d.cdel,{method:'DELETE'});if(link&&link.id===d.cdel)onLoaded(null);toast('☁ O\'chirildi');panel();}catch(er){toast('☁ '+er.message);}}
    else if(d.cunlink){if(!confirm(devName(d.cunlink)+' akkauntdan uzilsinmi? U qurilmada bulut va akkaunt orqali berilgan litsenziya o\'chadi.'))return;try{await call('/auth',{json:{action:'unlink',target:d.cunlink}});panel();}catch(er){toast('☁ '+er.message);}}
   }});
 }
 async function versions(id){
  const p=me&&me.projects.find(x=>x.id===id);
  openModal('☁ Versiyalar'+(p?' · '+p.name:''),'<p class="hint">Yuklanmoqda…</p>',[{label:'Orqaga',fn:()=>{setTimeout(panel,20);}}]);
  try{const r=await call('/project?id='+id+'&versions=1');
   $('#mBody').innerHTML='<p class="hint">Har 10 daqiqalik ishdan bitta nusxa saqlanadi (oxirgi 30 ta). Eski versiyani ochsangiz va o\'zgartirsangiz — u yangi joriy versiya bo\'ladi.</p>'+
    (r.versions.length?r.versions.map(v=>'<div class="cprow"><span class="cpi"><b>v'+v.rev+(v.rev===r.rev?' <span class="okc">· joriy</span>':'')+'</b><span class="muted">'+esc(fmtT(v.at))+' · '+(isMe(v.dev)?'shu qurilma':esc(devName(v.dev)))+'</span></span><button type="button" class="btn" data-vopen="'+v.rev+'">Ochish</button></div>').join(''):'<div class="empty">Versiya yo\'q</div>');
   mctx.click=(e,b)=>{if(b.dataset.vopen){closeModal();openCloud(id,+b.dataset.vopen);}};
  }catch(e){$('#mBody').innerHTML='<div class="warn">'+esc(e.message)+'</div>';}
 }
 // Bosh sahifadagi «Bulutdagi loyihalar» bloki
 async function hubBlock(el){
  if(!el||IS_FRAME)return;
  if(!acc){el.innerHTML='<div class="between"><h2>☁ Bulutdagi loyihalar</h2></div><div class="warn" style="background:#16181D;border-color:var(--line2);color:var(--text)">Uyda boshlagan ishni ishxonada davom ettirish uchun bulut akkauntiga kiring. <button type="button" class="btn primary" data-cloudlogin style="margin-left:8px">☁ Kirish / Ro\'yxatdan o\'tish</button></div>';return;}
  if(!me||Date.now()-lastCheck>20000)await refreshMe();
  if(!me){el.innerHTML='<div class="between"><h2>☁ Bulutdagi loyihalar</h2></div><div class="warn">'+esc(stateMsg||'Server bilan bog\'lanib bo\'lmadi')+'</div>';return;}
  const L=me.projects.slice(0,8);
  el.innerHTML='<div class="between"><h2>☁ Bulutdagi loyihalar</h2><button type="button" class="btn" data-cloudpanel>Bulut →</button></div>'+
   (L.length?'<div class="pgrid">'+L.map(p=>'<div class="pcard'+(link&&link.id===p.id?' cur':'')+'"><button type="button" class="popen" data-cloudopen="'+p.id+'" aria-label="'+esc(p.name)+' — bulutdan ochish">'+coverHtml({name:p.name,types:p.types,cues:p.cues})+
    '<span class="pinfo"><span class="pname2">☁ '+esc(p.name)+'</span><span class="psub">'+esc(p.title||'—')+'</span><span class="psub">'+p.sounds+' ovoz · '+fmtMB(p.size)+' · '+esc(fmtT(p.updated))+'</span><span class="psub">'+(isMe(p.dev)?'shu qurilmada saqlangan':'saqlangan: '+esc(devName(p.dev)))+'</span></span></button></div>').join('')+'</div>'
    :'<div class="empty">Hali bulutda loyiha yo\'q — loyihani oching va ☁ Bulut → «Joriy loyihani bulutga yuklash»</div>');
 }

 function init(){
  // Store.put orqali fayl almashsa — xesh keshi yangilanadi
  const put=Store.put.bind(Store),del=Store.del.bind(Store);
  Store.put=(k,v)=>{hashCache.delete(k);return put(k,v);};Store.del=k=>{hashCache.delete(k);return del(k);};
  const b=document.getElementById('cloudBtn');
  if(b)b.addEventListener('click',()=>{if(state==='newer'&&newer)newerToast();else panel();});
  document.addEventListener('click',e=>{const t=e.target.closest('[data-cloudopen],[data-cloudlogin],[data-cloudpanel]');if(!t)return;
   if(t.dataset.cloudopen)openCloud(t.dataset.cloudopen);else if(t.hasAttribute('data-cloudlogin'))loginDlg();else panel();});
  if(IS_FRAME){if(b)b.hidden=true;return;}
  setState(acc?(link?'ok':'idle'):'off');
  if(acc)setTimeout(async()=>{await refreshMe();if(newer)newerToast();},2500);
  window.addEventListener('online',()=>{if(acc){refreshMe();if(pending&&link)schedule(2000);}});
  // boshqa kompyuterda saqlanganini sezish: oyna faol bo'lganda har daqiqada tekshiradi
  setInterval(()=>{if(acc&&link&&!document.hidden&&!busy&&Date.now()-lastCheck>60000&&state!=='wait'&&state!=='sync')refreshMe();},20000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&acc&&link&&Date.now()-lastCheck>15000)refreshMe().then(()=>{if(newer)newerToast();});});
  window.addEventListener('beforeunload',()=>{if(acc&&link&&(state==='wait'||pending))push({quiet:true});});
 }
 return {init,touch,onLoaded,openCloud,panel,hubBlock,push,get linked(){return !!link;},get state(){return state;}};
})();
