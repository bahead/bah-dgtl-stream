'use strict';const {randomUUID}=require('node:crypto'),fs=require('node:fs'),path=require('node:path');const {imdbId}=require('./metadata.cjs');
const base='https://api.tvmaze.com',norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim(),str=(s,n)=>typeof s==='string'?s.slice(0,n).trim():'';
function allowedImage(s){try{const u=new URL(s);return u.protocol==='https:'&&u.hostname==='static.tvmaze.com'&&!u.username&&!u.password&&!u.port&&/^\/uploads\/images\/(medium_portrait|original_untouched)\/[0-9]+\/[0-9]+\.(jpg|jpeg|png)$/i.test(u.pathname)&&!u.search&&!u.hash?u.href:null}catch{return null}}
function allowedCommonsUrl(s){try{const u=new URL(s);return u.protocol==='https:'&&(u.hostname==='upload.wikimedia.org'||u.hostname==='commons.wikimedia.org')&&!u.username&&!u.password&&!u.port?u.href:null}catch{return null}}
function isAllowedCommonsLicense(extmeta){
 if(!extmeta||typeof extmeta!=='object')return null;
 const raw=[extmeta.LicenseShortName?.value,extmeta.License?.value,extmeta.UsageTerms?.value].filter(v=>typeof v==='string').join(' | ').replace(/<[^>]*>/g,' ').trim();
 if(!raw)return null;
 if(/(fair\s*use|non-?commercial|copyrighted|all\s*rights\s*reserved|\bnc\b|\bnd\b|attribution-noncommercial|no\s*derivatives)/i.test(raw))return null;
 const short=String(extmeta.LicenseShortName?.value||'').replace(/<[^>]*>/g,' ').trim();
 const target=short||raw;
 if(/^(?:CC0|CC-Zero|Public\s+domain|PDM(?:\s+1\.0)?|CC[- ]BY(?:[- ]SA)?(?:\s*[0-9.]+)?(?:\s+unported|\s+generic|\s+international)?)$/i.test(target))return target;
 return null;
}
function plain(s){return str(s,12000).replace(/<[^>]*>/g,' ').replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39);/g,x=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&nbsp;':' ','&#39;':"'"})[x]).replace(/\s+/g,' ').trim().slice(0,2000)}
async function bytes(url,fetcher,cap,kind){const r=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(7000),headers:{Accept:kind==='json'?'application/json':'image/jpeg, image/png'}});if(!r.ok)throw Error('TVmaze HTTP '+r.status);const ct=r.headers.get('content-type')||'';if(kind==='json'?!/^application\/json\b/i.test(ct):!/^image\/(jpeg|png)\b/i.test(ct))throw Error('Неверный тип ответа TVmaze');if(Number(r.headers.get('content-length'))>cap){await r.body?.cancel();throw Error('Ответ слишком большой')}const parts=[];let size=0;const reader=r.body.getReader();try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>cap)throw Error('Ответ слишком большой');parts.push(Buffer.from(value))}}finally{await reader.cancel().catch(()=>{})}return Buffer.concat(parts)}
function candidates(raw,item){if(!Array.isArray(raw))throw Error('Неизвестный формат TVmaze');const results=[],seen=new Set();for(const row of raw.slice(0,30)){const s=row?.show;if(!s||!Number.isSafeInteger(s.id)||s.id<=0||seen.has(s.id))continue;seen.add(s.id);const title=str(s.name,300),year=Number(String(s.premiered||'').slice(0,4))||null,imdb=imdbId(s.externals?.imdb);if(!title)continue;const known=imdbId(item.imdbId);if(known&&imdb!==known)continue;if(item.year&&Number(item.year)!==year)continue;const match=known===imdb&&!!known||[item.title,item.originalTitle].some(x=>norm(x)===norm(title));results.push({id:s.id,title,year,imdb,match,summary:plain(s.summary),language:str(s.language,50),genres:Array.isArray(s.genres)?s.genres.filter(x=>typeof x==='string').slice(0,8).map(x=>x.slice(0,50)):[],image:allowedImage(s.image?.medium)||allowedImage(s.image?.original),url:'https://www.tvmaze.com/shows/'+s.id})}return results.sort((a,b)=>Number(b.match)-Number(a.match)).slice(0,8)}
function create({db,posterDir,nativeImage,fetcher=fetch}){const pending=new Map();let busy=false,last=0;const get=id=>{const s=db.load(),item=s?.items.find(x=>x.id===id);if(!item||item.kind!=='Сериал')throw Error('TVmaze поддерживает только сериалы');return {s,item}};
async function search(id,query){const {item}=get(id);if(typeof query!=='string'||!query.trim()||query.length>200)throw Error('Введи название сериала');if(busy||Date.now()-last<1000)throw Error('Подожди секунду перед новым поиском');busy=true;last=Date.now();try{const u=new URL('/search/shows',base);u.searchParams.set('q',query.trim());const raw=JSON.parse((await bytes(u.href,fetcher,1024*1024,'json')).toString('utf8'));const list=candidates(raw,item);const now=Date.now();for(const [k,v] of pending)if(v.expires<now||v.itemId===id)pending.delete(k);while(pending.size>40)pending.delete(pending.keys().next().value);return list.map(x=>{const token=randomUUID();pending.set(token,{itemId:id,identity:JSON.stringify([item.title,item.year,item.imdbId,item.kind]),candidate:x,expires:now+300000});return {token,title:x.title,year:x.year,match:x.match,summary:x.summary,language:x.language,genres:x.genres,hasPoster:!!x.image,url:x.url}})}finally{busy=false}}
async function apply(id,token){const p=pending.get(token);if(!p||p.itemId!==id||p.expires<Date.now())throw Error('Повтори поиск');pending.delete(token);const current=get(id);if(JSON.stringify([current.item.title,current.item.year,current.item.imdbId,current.item.kind])!==p.identity)throw Error('Карточка изменилась; повтори поиск');const c=p.candidate;let image=null,warning=null;if(c.image&&!current.item.poster&&!current.item.posterDismissed){try{const b=await bytes(c.image,fetcher,4*1024*1024,'image');const im=nativeImage.createFromBuffer(b);const {width,height}=im.getSize();if(im.isEmpty()||width<100||height<100||width*height>12e6||width/height>.95)throw Error('Неподходящая обложка');const scale=Math.min(1,480/width,720/height);image=im.resize({width:Math.round(width*scale),height:Math.round(height*scale)}).toJPEG(82);if(image.length>500000)throw Error('Обложка слишком большая')}catch{warning='Обложка недоступна; остальные данные можно сохранить';image=null}}
const {s,item}=get(id);if(JSON.stringify([item.title,item.year,item.imdbId,item.kind])!==p.identity)throw Error('Карточка изменилась');const stamp=new Date().toISOString(),prov={provider:'TVmaze',url:c.url,importedAt:stamp,license:'CC BY-SA 4.0'};let changed=false,file=null;if(!item.synopsis&&!item.description&&c.summary){item.synopsis=c.summary;item.synopsisProvenance={...prov,language:c.language};changed=true}if(!item.originalTitle){item.originalTitle=c.title;changed=true}if(!item.imdbId&&c.imdb){item.imdbId=c.imdb;changed=true}if(!item.tvmazeId){item.tvmazeId=c.id;item.tvmazeProvenance=prov;changed=true}if(image&&!item.poster&&!item.posterDismissed){const id=randomUUID();file=path.join(posterDir,id+'.jpg');fs.writeFileSync(file,image,{flag:'wx'});item.poster={id,source:'TVmaze',sourcePage:c.url,imageUrl:c.image,importedAt:stamp,license:'CC BY-SA 4.0',personalOnly:true};changed=true}try{if(changed)db.save(s,s.revision);return {changed,warning,poster:!!item.poster}}catch(e){if(file)fs.unlinkSync(file);throw e}}
return {search,apply}}
module.exports={create,candidates,allowedImage,plain,isAllowedCommonsLicense};
/* Automatic exact-ID enrichment, restricted to the existing personal series catalog. */
async function enrichAuto({db,posterDir,nativeImage,fetcher=fetch,now=new Date(),alive=()=>true,cache={}}){
 const out={added:0,updated:0,posters:0,localized:0,requests:0,matched:0,checked:0,changed:false,status:'cached'},ms=now.getTime(),stamp=now.toISOString(),DAY=86400000;
 const attempts={...(cache.tvmazeAttempts||{})};let retryAfter=cache.tvmazeRetryAfter||null;
 const fresh=t=>Number.isFinite(Date.parse(t))&&ms-Date.parse(t)>=0&&ms-Date.parse(t)<DAY;
 const finish=()=>({...out,attempts:Object.fromEntries(Object.entries(attempts).sort((a,b)=>Date.parse(b[1])-Date.parse(a[1])).slice(0,200)),retryAfter});
 if(!nativeImage||!alive()||Number.isFinite(Date.parse(retryAfter))&&ms<Date.parse(retryAfter))return finish();
 const queue=db.load().items.filter(x=>x.kind==='Сериал'&&imdbId(x.imdbId)&&(!x.poster&&!x.posterDismissed||!x.localizedTitle||!x.tvmazeId)&&!fresh(attempts[x.imdbId])).slice(0,8);
 if(!queue.length)return finish();
 out.status='updated';const staged=[];let lastRequest=0;
 async function request(url,kind,cap,lookup=false){
  const u=new URL(url),image=kind==='image';if(image?!allowedImage(u.href):u.protocol!=='https:'||u.hostname!=='api.tvmaze.com'||u.username||u.password||u.port)throw Error('Invalid source URL');
  if(lastRequest){const gap=600-(Date.now()-lastRequest);if(gap>0)await new Promise(r=>setTimeout(r,gap))}lastRequest=Date.now();out.requests++;const r=await fetcher(u.href,{redirect:'manual',signal:AbortSignal.timeout(10000),headers:{Accept:image?'image/jpeg, image/png':'application/json','User-Agent':'BAH-STREAM/0.46 (personal local media catalog)'}});
  if(lookup&&[301,302,303,307,308].includes(r.status)){const target=new URL(r.headers.get('location')||'',u);await r.body?.cancel();if(target.origin!==base||!/^\/shows\/[1-9]\d*$/.test(target.pathname)||target.search||target.hash)throw Error('Invalid lookup redirect');return request(target.href,kind,cap)}
  if(r.status===404){await r.body?.cancel();return null}
  if(!r.ok){const e=Error('HTTP '+r.status);e.status=r.status;e.after=r.headers.get('retry-after');await r.body?.cancel();throw e}
  if(!(image?/^image\/(?:jpeg|png)\b/i:/^application\/json\b/i).test(r.headers.get('content-type')||'')||Number(r.headers.get('content-length'))>cap||!r.body){await r.body?.cancel();throw Error('Invalid response')}
  const reader=r.body.getReader(),parts=[];let n=0;try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>cap)throw Error('Response limit');parts.push(Buffer.from(value))}}finally{await reader.cancel().catch(()=>{})}
  const b=Buffer.concat(parts);return image?b:JSON.parse(b.toString('utf8'));
 }
 for(const x of queue){if(!alive())break;out.checked++;attempts[x.imdbId]=stamp;
  try{
   const u=new URL('/lookup/shows',base);u.searchParams.set('imdb',x.imdbId);const s=await request(u.href,'json',512*1024,true);if(!s)continue;
   if(imdbId(s.externals?.imdb)!==x.imdbId||!Number.isSafeInteger(s.id)||s.id<=0||x.tvmazeId&&x.tvmazeId!==s.id||Number(String(s.premiered||'').slice(0,4))!==Number(x.year))continue;
   out.matched++;const prov={provider:'TVmaze',url:'https://www.tvmaze.com/shows/'+s.id,checkedAt:stamp,license:'CC BY-SA 4.0'},c={itemId:x.id,imdbId:x.imdbId,year:x.year,showId:s.id,title:str(s.name,300),prov,ru:null,jpeg:null,image:null};
   if(!x.localizedTitle){const aliases=await request(base+'/shows/'+s.id+'/akas','json',512*1024);if(Array.isArray(aliases)){const ru=[...new Set(aliases.filter(a=>a.country?.code==='RU'&&typeof a.name==='string'&&/[А-Яа-яЁё]/.test(a.name)).map(a=>str(a.name,300)).filter(Boolean))];if(ru.length===1)c.ru=ru[0]}}
   if(!x.poster&&!x.posterDismissed){const url=allowedImage(s.image?.medium)||allowedImage(s.image?.original);if(url){const b=await request(url,'image',4*1024*1024);if(b){const im=nativeImage.createFromBuffer(b),{width,height}=im.getSize();if(!im.isEmpty()&&width>=100&&height>=150&&width/height<=.9&&width*height<=12e6){const scale=Math.min(1,480/width,720/height),jpeg=im.resize({width:Math.round(width*scale),height:Math.round(height*scale)}).toJPEG(82);if(jpeg.length<=500000&&require('./poster-cache.cjs').dimensions(jpeg)){c.jpeg=jpeg;c.image=url}}}}}
   staged.push(c);
  }catch(e){if(e.status===429){const raw=e.after||'',until=/^\d+$/.test(raw)?ms+Number(raw)*1000:Date.parse(raw);retryAfter=new Date(Math.max(ms+1800000,Number.isFinite(until)&&until<=8640000000000000?until:0)).toISOString();out.status='retry-later';break}out.status='partial';}
 }
 if(!alive())return finish();
 const s=db.load(),created=[];
 try{for(const c of staged){const x=s.items.find(x=>x.id===c.itemId);if(!x||x.kind!=='Сериал'||x.imdbId!==c.imdbId||x.year!==c.year||x.tvmazeId&&x.tvmazeId!==c.showId||s.items.some(y=>y.id!==x.id&&(y.imdbId===c.imdbId||y.tvmazeId===c.showId)))continue;
 const old=JSON.stringify(x);if(!x.tvmazeId){x.tvmazeId=c.showId;x.tvmazeProvenance=c.prov}
 if(!x.originalTitle&&c.title){x.originalTitle=c.title;x.factsProvenance={...x.factsProvenance,originalTitle:c.prov}}
 if(!x.localizedTitle&&c.ru){x.localizedTitle=c.ru;x.factsProvenance={...x.factsProvenance,localizedTitle:{...c.prov,url:base+'/shows/'+c.showId+'/akas'}};out.localized++}
 if(c.jpeg&&!x.poster&&!x.posterDismissed){const id=randomUUID(),file=path.join(posterDir,id+'.jpg');fs.writeFileSync(file,c.jpeg,{flag:'wx'});created.push(file);x.poster={id,source:'TVmaze',sourcePage:c.prov.url,imageUrl:c.image,importedAt:stamp,personalOnly:true,rightsNote:'TVmaze API permits local image caching; underlying image copyright is not assigned.'};out.posters++}
 if(JSON.stringify(x)!==old)out.updated++}
 if(out.updated){db.save(s,s.revision);out.changed=true}
 }catch(e){for(const f of created)try{fs.unlinkSync(f)}catch{}throw e}
 return finish();
}
/* Strictly license-gated Wikimedia Commons poster acquisition from Wikidata P3383 claims. */
async function enrichCommonsPosters({db,posterDir,nativeImage,fetcher=fetch,now=new Date(),alive=()=>true,cache={}}){
 const out={added:0,updated:0,posters:0,requests:0,checked:0,rejectedLicense:0,changed:false,status:'cached'},ms=now.getTime(),stamp=now.toISOString(),DAY=86400000;
 const attempts={...(cache.commonsAttempts||{})};let retryAfter=cache.commonsRetryAfter||null;
 const fresh=t=>Number.isFinite(Date.parse(t))&&ms-Date.parse(t)>=0&&ms-Date.parse(t)<DAY;
 const finish=()=>({...out,attempts:Object.fromEntries(Object.entries(attempts).sort((a,b)=>Date.parse(b[1])-Date.parse(a[1])).slice(0,200)),retryAfter});
 if(!nativeImage||!alive()||(Number.isFinite(Date.parse(retryAfter))&&ms<Date.parse(retryAfter)))return finish();
 const queue=db.load().items.filter(x=>!x.poster&&!x.posterDismissed&&typeof x.wikidataPosterFile==='string'&&x.wikidataPosterFile.trim()&&!fresh(attempts[x.id])).slice(0,6);
 if(!queue.length)return finish();
 out.status='updated';const staged=[];
 for(const x of queue){
  if(!alive())break;out.checked++;attempts[x.id]=stamp;
  const fileName=x.wikidataPosterFile.replace(/^File:/i,'').trim();
  if(!fileName||fileName.length>400)continue;
  try{
   const api=new URL('https://commons.wikimedia.org/w/api.php');
   for(const [k,v] of Object.entries({action:'query',titles:'File:'+fileName,prop:'imageinfo',iiprop:'url|extmetadata|mime|size',iiurlwidth:'480',format:'json'}))api.searchParams.set(k,v);
   out.requests++;
   const r=await fetcher(api.href,{redirect:'error',signal:AbortSignal.timeout(10000),headers:{Accept:'application/json','User-Agent':'BAH-STREAM/0.46 (personal local media catalog)'}});
   if(r.status===429){const raw=r.headers.get('retry-after')||'',until=/^\d+$/.test(raw)?ms+Number(raw)*1000:Date.parse(raw);retryAfter=new Date(Math.max(ms+1800000,Number.isFinite(until)&&until<=8640000000000000?until:0)).toISOString();out.status='retry-later';await r.body?.cancel();break}
   if(!r.ok){await r.body?.cancel();continue}
   const j=await r.json();const pages=j?.query?.pages?Object.values(j.query.pages):[];const ii=pages[0]?.imageinfo?.[0];
   if(!ii||!/^image\/(?:jpeg|png)$/i.test(ii.mime||''))continue;
   const license=isAllowedCommonsLicense(ii.extmetadata);
   if(!license){out.rejectedLicense++;continue}
   const imgUrl=allowedCommonsUrl(ii.thumburl||ii.url),pageUrl=allowedCommonsUrl(ii.descriptionurl);
   if(!imgUrl||!pageUrl)continue;
   out.requests++;
   const ir=await fetcher(imgUrl,{redirect:'error',signal:AbortSignal.timeout(10000),headers:{Accept:'image/jpeg, image/png','User-Agent':'BAH-STREAM/0.46 (personal local media catalog)'}});
   if(!ir.ok){await ir.body?.cancel();continue}
   const ct=ir.headers.get('content-type')||'';if(!/^image\/(?:jpeg|png)\b/i.test(ct)||Number(ir.headers.get('content-length'))>4*1024*1024){await ir.body?.cancel();continue}
   const buf=Buffer.from(await ir.arrayBuffer());if(!buf.length||buf.length>4*1024*1024)continue;
   const im=nativeImage.createFromBuffer(buf),{width,height}=im.getSize();
   if(im.isEmpty()||width<150||height<200||width/height>.9||width*height>12e6)continue;
   const scale=Math.min(1,480/width,720/height),jpeg=im.resize({width:Math.round(width*scale),height:Math.round(height*scale)}).toJPEG(82);
   if(!jpeg.length||jpeg.length>500000||!require('./poster-cache.cjs').dimensions(jpeg))continue;
   staged.push({itemId:x.id,jpeg,imageUrl:imgUrl,sourcePage:pageUrl,license});
  }catch{out.status='partial'}
 }
 if(!alive()||!staged.length)return finish();
 const s=db.load(),created=[];
 try{
  for(const c of staged){
   const x=s.items.find(i=>i.id===c.itemId);if(!x||x.poster||x.posterDismissed)continue;
   const id=randomUUID(),file=path.join(posterDir,id+'.jpg');
   fs.writeFileSync(file,c.jpeg,{flag:'wx'});created.push(file);
   x.poster={id,source:'Wikimedia Commons',sourcePage:c.sourcePage,imageUrl:c.imageUrl,license:c.license,importedAt:stamp,personalOnly:true};
   out.posters++;out.updated++;
  }
  if(out.updated){db.save(s,s.revision);out.changed=true}
 }catch(e){for(const f of created)try{fs.unlinkSync(f)}catch{}throw e}
 return finish();
}
module.exports.enrichAuto=enrichAuto;
module.exports.enrichCommonsPosters=enrichCommonsPosters;
module.exports.isAllowedCommonsLicense=isAllowedCommonsLicense;
