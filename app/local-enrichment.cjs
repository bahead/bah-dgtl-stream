'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID,createHash}=require('node:crypto'),{dimensions}=require('./poster-cache.cjs'),{imdbId,ratings}=require('./metadata.cjs');
const dir=path.join(__dirname,'embedded-intake'),hash=b=>createHash('sha256').update(b).digest('hex'),readJson=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'')),DAY=86400000;
function cleanRuwikiTitle(raw){
 if(typeof raw!=='string')return null;
 const trimmed=raw.trim();
 if(!trimmed||trimmed.length>300)return null;
 const cleaned=trimmed.replace(/\s*\((?:фильм|телесериал|сериал|мини-сериал|мультфильм|аниме|телефильм)[^)]*\)\s*$/i,'').trim();
 if(!cleaned||!/[А-Яа-яЁё]/.test(cleaned)||cleaned.length>300)return null;
 return cleaned;
}
function importEmbedded({db,media,posterDir,nativeImage,alive=()=>true}){
 const result={added:0,updated:0,posters:0,requests:0,ratings:0,conflicts:0,changed:false,skips:{}};
 const skip=k=>result.skips[k]=(result.skips[k]||0)+1;
 const f=path.join(dir,'manifest.json');if(!media||!nativeImage||!fs.existsSync(f)||!alive())return result;
 const m=readJson(f);if(m.schema!==1||!Array.isArray(m.rows)||m.rows.length>200||new Set(m.rows.map(r=>r.id)).size!==m.rows.length)throw Error('Invalid embedded manifest');
 const s=db.load(),linked=media.indexedFiles(),files=media.list(),created=[],existingHashes=new Set();
 for(const x of s.items){if(x.poster?.id&&/^[a-f0-9-]{36}$/.test(x.poster.id)){try{const p=path.join(posterDir,x.poster.id+'.jpg'),st=fs.lstatSync(p);if(st.isFile()&&!st.isSymbolicLink()&&st.size<=500000)existingHashes.add(hash(fs.readFileSync(p)))}catch{}}}
 try{for(const r of m.rows){
  if(!alive())throw Error('Closed');
  const x=s.items.find(x=>x.id===r.id);if(!x||x.title!==r.title||Number(x.year)!==Number(r.year)||x.kind!==r.kind){skip('identity');continue}
  if(x.poster||x.posterDismissed){skip('preserved');continue}
  if(r.visual!=='local-cover-reviewed'){skip('unreviewed');continue}
  const link=linked.filter(l=>l.item_id===r.id&&l.file===r.sourceFile);if(link.length!==1){skip('link');continue}
  const available=files.filter(l=>l.item_id===r.id&&l.available&&l.bytes===r.sourceBytes).map(l=>media.resolve(l.id)).filter(v=>v?.file===r.sourceFile);
  if(available.length!==1){skip('unavailable');continue}
  let st;try{st=fs.statSync(r.sourceFile)}catch{skip('unavailable');continue}
  if(!st.isFile()||st.size!==r.sourceBytes||st.mtimeMs!==r.sourceMtime){skip('changed-source');continue}
  if(r.asset!==r.id+'.jpg'||!/^[a-f0-9-]{36}\.jpg$/.test(r.asset)){skip('invalid-asset');continue}
  const p=path.join(dir,r.asset);let b;try{const l=fs.lstatSync(p);if(!l.isFile()||l.isSymbolicLink()||l.size!==r.bytes||l.size>500000)throw Error('Asset');b=fs.readFileSync(p)}catch{skip('invalid-asset');continue}
  const d=dimensions(b);if(!d||d.width!==r.dimensions.width||d.height!==r.dimensions.height||d.width/d.height>=.85||hash(b)!==r.sha256){skip('invalid-asset');continue}
  if(existingHashes.has(r.sha256)){skip('duplicate-image');continue}
  const im=nativeImage.createFromBuffer(b),size=im.getSize();if(im.isEmpty()||size.width!==d.width||size.height!==d.height){skip('decode');continue}
  const id=randomUUID(),target=path.join(posterDir,id+'.jpg');fs.writeFileSync(target,b,{flag:'wx'});created.push(target);existingHashes.add(r.sha256);
  x.poster={id,source:'Встроенная обложка',importedAt:new Date().toISOString(),personalOnly:true,sha256:r.sha256,embeddedSource:{cardId:r.id,originalSha256:r.originalSha256,sourceBytes:r.sourceBytes,sourceMtime:r.sourceMtime,visual:r.visual}};
  result.posters++;result.updated++;
 }
 if(result.updated){db.save(s,s.revision);result.changed=true}
 }catch(e){for(const p of created)try{fs.unlinkSync(p)}catch{}throw e}
 return result;
}
async function enrichKnown({db,media,profile,fetcher=fetch,now=new Date(),alive=()=>true}){
 const cacheFile=path.join(profile,'local-metadata-cache.json'),stamp=now.toISOString(),ms=now.getTime(),out={added:0,updated:0,posters:0,ratings:0,localized:0,requests:0,conflicts:0,changed:false,status:'cached'};
 let cache={};try{if(fs.statSync(cacheFile).size<65536)cache=readJson(cacheFile)}catch{}
 const save=()=>{const tmp=cacheFile+'.'+randomUUID()+'.tmp';fs.writeFileSync(tmp,JSON.stringify(cache),{flag:'wx'});fs.renameSync(tmp,cacheFile)};
 const globalFile=path.join(profile,'auto-refresh.json');let global={};try{global=readJson(globalFile)}catch{};if(!alive()||[cache.retryAfter,global.keylessRetryAfter].some(t=>Number.isFinite(Date.parse(t))&&ms<Date.parse(t)))return out;
 cache.attempts=cache.attempts||{};
 const linkedIds=new Set(media?.indexedFiles().map(x=>x.item_id)||[]),snapshot=db.load(),queue=snapshot.items.filter(x=>(linkedIds.has(x.id)||x.wikidataId)&&imdbId(x.imdbId)&&(!x.localizedTitle||!x.wikidataId||(!x.poster&&!x.posterDismissed&&!x.wikidataPosterFile))&&!(cache.attempts[x.imdbId]&&ms-Date.parse(cache.attempts[x.imdbId])>=0&&ms-Date.parse(cache.attempts[x.imdbId])<DAY)).slice(0,8);
 if(!queue.length)return out;
 const ids=[...new Set(queue.map(x=>imdbId(x.imdbId)))],signal=AbortSignal.timeout(45000),metrics={requests:0,bytes:0};
 const {fetchBounded,claims}=require('./keyless-source.cjs');
 for(const id of ids)cache.attempts[id]=stamp;
 cache.attempts=Object.fromEntries(Object.entries(cache.attempts).sort((a,b)=>Date.parse(b[1])-Date.parse(a[1])).slice(0,200));
 save();
 try{
 const query='SELECT DISTINCT ?film ?imdb WHERE { VALUES ?imdb { '+ids.map(id=>'"'+id+'"').join(' ')+' } ?film wdt:P345 ?imdb. } LIMIT 100';
 const u=new URL('https://query.wikidata.org/sparql');u.searchParams.set('format','json');u.searchParams.set('query',query);
 const result=await fetchBounded(u.href,fetcher,signal,512*1024,'application/sparql-results+json',metrics),rows=JSON.parse(result.body).results?.bindings;if(!Array.isArray(rows)||rows.length>=100)throw Error('Incomplete mapping');
 const found=new Map();for(const r of rows){const id=imdbId(r.imdb?.value),q=String(r.film?.value||'').match(/^https?:\/\/www\.wikidata\.org\/entity\/(Q[1-9]\d*)$/)?.[1];if(ids.includes(id)&&q){if(!found.has(id))found.set(id,new Set());found.get(id).add(q)}}
 const exact=[...found].filter(([id,qs])=>qs.size===1&&queue.filter(x=>x.imdbId===id).length===1).map(([id,qs])=>({id,q:[...qs][0]}));out.conflicts=ids.filter(id=>found.get(id)?.size>1||queue.filter(x=>x.imdbId===id).length>1).length;
 if(!exact.length){out.status='no-matches';return out}
 const url=new URL('https://www.wikidata.org/w/api.php');for(const [k,v] of Object.entries({action:'wbgetentities',ids:[...new Set(exact.map(x=>x.q))].join('|'),props:'claims|labels|sitelinks',sitefilter:'ruwiki',languages:'ru|en',format:'json'}))url.searchParams.set(k,v);
 const response=await fetchBounded(url.href,fetcher,signal,4*1024*1024,'application/json',metrics),entities=JSON.parse(response.body).entities;if(!entities)throw Error('Missing entities');
 if(!alive())return out;
 const s=db.load();
 for(const a of exact){const prior=queue.find(x=>x.imdbId===a.id),x=s.items.find(x=>x.id===prior.id),e=entities[a.q];if(!x||x.imdbId!==a.id||x.kind!==prior.kind||x.year!==prior.year||x.wikidataId&&x.wikidataId!==a.q||s.items.some(y=>y.id!==x.id&&(y.imdbId===a.id||y.wikidataId===a.q))){out.conflicts++;continue}
 const im=[...new Set(claims(e,'P345').map(imdbId).filter(Boolean))],types=claims(e,'P31').map(v=>v?.id),series=x.kind==='Сериал',dates=claims(e,series?'P580':'P577').filter(v=>v?.precision>=9&&/^\+\d{4}-/.test(v.time||'')).map(v=>Number(v.time.slice(1,5))).sort((a,b)=>a-b);
 if(im.length!==1||im[0]!==a.id||!types.includes(series?'Q5398426':'Q11424')||dates[0]!==Number(x.year)){out.conflicts++;continue}
 const old=JSON.stringify(x),prov={provider:'Wikidata',url:'https://www.wikidata.org/wiki/'+a.q,checkedAt:stamp};
 const ru=[...new Set(claims(e,'P1476').filter(v=>v?.language==='ru'&&typeof v.text==='string').map(v=>v.text.trim()).filter(v=>v&&/[А-Яа-яЁё]/.test(v)))],label=e?.labels?.ru?.value,ruwiki=cleanRuwikiTitle(e?.sitelinks?.ruwiki?.title);
 const hasRuLabel=typeof label==='string'&&/[А-Яа-яЁё]/.test(label);
 const localized=ru.length===1?ru[0]:hasRuLabel?label.trim():ruwiki;
 const usedRuwiki=ru.length!==1&&!hasRuLabel&&Boolean(ruwiki);
 const posterFiles=[...new Set(claims(e,'P3383').filter(v=>typeof v==='string').map(v=>v.trim()).filter(Boolean))];
 if(!x.wikidataId){x.wikidataId=a.q;x.factsProvenance={...x.factsProvenance,wikidataId:prov}}
 if(!x.localizedTitle&&localized&&localized.length<=300){x.localizedTitle=localized;x.factsProvenance={...x.factsProvenance,localizedTitle:usedRuwiki?{provider:'Wikidata/ruwiki',url:'https://ru.wikipedia.org/wiki/'+encodeURIComponent(e.sitelinks.ruwiki.title.replace(/ /g,'_')),checkedAt:stamp}:prov};out.localized++}
 if(!x.wikidataPosterFile&&posterFiles.length===1&&posterFiles[0].length<=500){x.wikidataPosterFile=posterFiles[0];x.factsProvenance={...x.factsProvenance,wikidataPosterFile:prov}}
 if(JSON.stringify(x)!==old)out.updated++;
 }
 if(out.updated){db.save(s,s.revision);out.changed=true}
 out.status='updated';delete cache.retryAfter;save();
 }catch(e){out.status='source-unavailable';out.error=/^HTTP \d+$/.test(e.message)?e.message:'Source response unavailable';if(e.httpStatus===429){const raw=e.retryAfter||'',until=/^\d+$/.test(raw)?ms+Number(raw)*1000:Date.parse(raw);cache.retryAfter=new Date(Math.max(ms+1800000,Number.isFinite(until)&&until<=8640000000000000?until:0)).toISOString();save();const tmp=globalFile+'.'+randomUUID()+'.tmp';fs.writeFileSync(tmp,JSON.stringify({...global,keylessRetryAfter:cache.retryAfter}),{flag:'wx'});fs.renameSync(tmp,globalFile)}}
 finally{out.requests=metrics.requests}
 return out;
}
module.exports={importEmbedded,enrichKnown,cleanRuwikiTitle};
