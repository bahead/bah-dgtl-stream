'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const {imdbId,ratings}=require('./metadata.cjs'),{dimensions}=require('./poster-cache.cjs'),{evaluate}=require('./taste.js');
const TTL=24*3600000, RETRY=30*60000, LIMIT=8;
const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/ё/g,'е').trim().replace(/\s+/g,' ');
const text=(s,n)=>typeof s==='string'?s.trim().slice(0,n):'';
const year=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')?Number(s.slice(0,4)):null;
const validId=n=>Number.isSafeInteger(n)&&n>0;
const vacant=v=>v===undefined||v===null||v==='';
const countryNames=new Intl.DisplayNames(['ru'],{type:'region'});const countryName=c=>{const code=c.iso_3166_1;if(code==='KR')return 'Южная Корея';if(code==='RU')return 'Россия';if(typeof code==='string'&&/^[A-Z]{2}$/.test(code)){try{return countryNames.of(code)}catch{}}return text(c.name,100)};
function readCache(f){try{const st=fs.statSync(f);if(st.size>65536)return {};const s=JSON.parse(fs.readFileSync(f,'utf8'));return s&&typeof s==='object'?s:{}}catch{return {}}}
function saveCache(f,v){const tmp=f+'.'+randomUUID()+'.tmp';fs.writeFileSync(tmp,JSON.stringify(v,null,2),{flag:'wx'});try{fs.renameSync(tmp,f)}catch(e){try{fs.unlinkSync(tmp)}catch{}throw e}}
async function read(url,fetcher,headers,cap,kind,signal){const r=await fetcher(url,{headers,redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(6000)])});if(!r.ok)throw Error('HTTP '+r.status);const ct=r.headers.get('content-type')||'';if(!(kind==='json'?/^application\/json\b/i:/^image\/jpeg\b/i).test(ct)||Number(r.headers.get('content-length'))>cap){await r.body?.cancel();throw Error('Invalid response')}const reader=r.body.getReader(),parts=[];let n=0;try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>cap)throw Error('Response limit');parts.push(Buffer.from(value))}}finally{await r.cancel().catch(()=>{})}const b=Buffer.concat(parts);return kind==='json'?JSON.parse(b.toString('utf8')):b}
function findMatch(items,c){
 if(items.some(x=>x.kind!==c.kind&&((c.imdbId&&x.imdbId===c.imdbId)||(c.wikidataId&&x.wikidataId===c.wikidataId))))return {conflict:true};
 const same=items.filter(x=>x.kind===c.kind&&((c.tmdbId&&x.tmdbId===c.tmdbId)||(c.wikidataId&&x.wikidataId===c.wikidataId)||(c.imdbId&&x.imdbId===c.imdbId)||(Number(x.year)===c.year&&[x.title,x.originalTitle,x.localizedTitle].some(t=>t&&[c.title,c.originalTitle].some(v=>v&&norm(t)===norm(v))))));
 if(same.length>1)return {conflict:true};const x=same[0];
 if(x&&((c.tmdbId&&x.tmdbId&&x.tmdbId!==c.tmdbId)||(c.wikidataId&&x.wikidataId&&x.wikidataId!==c.wikidataId)||(c.imdbId&&x.imdbId&&x.imdbId!==c.imdbId)||(x.year&&Number(x.year)!==c.year)))return {conflict:true};
 if(!x&&items.some(v=>v.kind===c.kind&&!v.year&&[v.title,v.originalTitle].some(t=>t&&[c.title,c.originalTitle].some(n=>n&&norm(t)===norm(n)))))return {conflict:true};
 return {item:x};
}
function movie(d,expected,now){if(!validId(d?.id)||d.id!==expected||d.adult!==false||!year(d.release_date)||d.release_date>now.toISOString().slice(0,10))return null;
 const title=text(d.title,300),originalTitle=text(d.original_title,300);if(!title||!originalTitle)return null;
 return {tmdbId:d.id,imdbId:imdbId(d.imdb_id),title,originalTitle,year:year(d.release_date),kind:'Фильм',tmdbRating:typeof d.vote_average==='number'&&d.vote_average>=0&&d.vote_average<=10&&d.vote_count>0?d.vote_average:null,tmdbVotes:Number.isSafeInteger(d.vote_count)&&d.vote_count>=0?d.vote_count:null,
 synopsis:text(d.overview,2000),genre:(Array.isArray(d.genres)?d.genres:[]).slice(0,10).map(g=>text(g.name,80)).filter(Boolean).join(', '),country:(Array.isArray(d.production_countries)?d.production_countries:[]).slice(0,12).map(countryName).filter(Boolean).join(', '),director:(d.credits?.crew||[]).filter(g=>g.job==='Director').slice(0,5).map(g=>text(g.name,100)).filter(Boolean).join(', '),actors:(d.credits?.cast||[]).slice(0,8).map(g=>text(g.name,100)).filter(Boolean).join(', '),durationMinutes:Number.isSafeInteger(d.runtime)&&d.runtime>0&&d.runtime<=1000?d.runtime:null,posterPath:/^\/[A-Za-z0-9_-]+\.jpg$/.test(d.poster_path||'')?d.poster_path:null};
}
async function refresh({db,profile,posterDir,nativeImage,fetcher=fetch,token=process.env.TMDB_READ_ACCESS_TOKEN,key=process.env.TMDB_API_KEY,now=new Date(),alive=()=>true,keyless=false,seriesOnly=false}){
 const cacheFile=path.join(profile,'auto-refresh.json'),old=readCache(cacheFile),stamp=now.toISOString(),ms=now.getTime(),authorized=!!(token||key);
 if(!db.load()||!alive())return {status:'not-ready',changed:false};
 const useKeyless=!authorized&&keyless,successKey=useKeyless?(seriesOnly?'lastSeriesSuccess':'lastKeylessSuccess'):'lastSuccess',attemptKey=useKeyless?(seriesOnly?'lastSeriesAttempt':'lastKeylessAttempt'):'lastAttempt';
 const result={status:useKeyless?'keyless-updated':authorized?'updated':'no-auth',changed:false,added:0,updated:0,posters:0,conflicts:0,ratings:0,requests:0,checkedAt:stamp};
 const fresh=(authorized||useKeyless)&&old[successKey]&&ms-Date.parse(old[successKey])>=0&&ms-Date.parse(old[successKey])<TTL;
 const retry=(authorized||useKeyless)&&!fresh&&((old[attemptKey]&&ms-Date.parse(old[attemptKey])>=0&&ms-Date.parse(old[attemptKey])<RETRY)||(useKeyless&&Number.isFinite(Date.parse(old.keylessRetryAfter))&&ms<Date.parse(old.keylessRetryAfter)));
 const signal=AbortSignal.timeout(25000);
 let candidates=[],failed=false,keylessData=null;
 async function api(endpoint,params){const u=new URL('https://api.themoviedb.org/3/'+endpoint);for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);if(!token)u.searchParams.set('api_key',key);result.requests++;return read(u.href,fetcher,{Accept:'application/json',...(token?{Authorization:'Bearer '+token}:{})},1024*1024,'json',signal)}
 if(useKeyless&&!fresh&&!retry){saveCache(cacheFile,{...old,[attemptKey]:stamp});try{keylessData=await require('./keyless-source.cjs').discover({profile,fetcher,now,alive,snapshot:db.load(),seriesOnly});candidates=keylessData.candidates;result.requests=keylessData.metrics.requests;result.sourceMetrics=keylessData.metrics;}catch(e){failed=true;result.status='keyless-unavailable';result.error=/^HTTP \d+$/.test(e.message)?e.message:'Source response unavailable';result.requests=e.requestCount||0;if(e.sourceHost)result.sourceHost=e.sourceHost;if(e.httpStatus===429){const raw=e.retryAfter||'',until=/^\d+$/.test(raw)?ms+Number(raw)*1000:Date.parse(raw);const next=Math.max(ms+RETRY,Number.isFinite(until)&&until<=8640000000000000?until:0);result.retryAfter=new Date(next).toISOString()}}}else if(authorized&&!fresh&&!retry){saveCache(cacheFile,{...old,lastAttempt:stamp});try{
 const from=new Date(ms-365*86400000).toISOString().slice(0,10);
 const feed=await api('discover/movie',{language:'ru-RU',sort_by:'popularity.desc',include_adult:'false',include_video:'false','primary_release_date.gte':from,'primary_release_date.lte':stamp.slice(0,10),'vote_count.gte':'50','vote_average.gte':'6',page:'1'});
 if(!Array.isArray(feed.results))throw Error('Invalid feed');
 const ids=[...new Set(feed.results.filter(x=>x?.adult===false&&validId(x.id)).map(x=>x.id))].slice(0,LIMIT);
 for(const id of ids){const d=await api('movie/'+id,{language:'ru-RU',append_to_response:'credits'});const c=movie(d,id,now);if(c)candidates.push(c)}
 }catch(e){failed=true;result.status='source-unavailable';result.error=/^HTTP \d+$/.test(e.message)?e.message:'Source response unavailable';candidates=[]}
 }else if(fresh||retry)result.status=useKeyless?(fresh?'keyless-cached':'keyless-retry'):(fresh?'cached':'retry-later');
 // IMDb remains its own source. A pre-existing official dataset is optional.
 let imdbMatches=keylessData?.imdbMatches||{},ratingProof=keylessData?.ratingProof||null;const dataset=path.join(profile,'title.ratings.tsv.gz');
 if(!useKeyless)try{const st=fs.statSync(dataset),ids=[...new Set([...db.load().items.map(x=>imdbId(x.imdbId)),...candidates.map(x=>x.imdbId)].filter(Boolean))];const idKey=require('node:crypto').createHash('sha256').update(ids.sort().join(',')).digest('hex');if(ids.length&&(old.datasetMtime!==st.mtimeMs||old.datasetIds!==idKey)){const q=await ratings(dataset,ids);imdbMatches=q.matches;ratingProof={mtime:st.mtimeMs,idKey,checkedAt:q.importedAt,fileModifiedAt:q.fileModifiedAt}}}catch{}
 if(!alive())return {...result,status:'closed'};
 const staged=[];
 for(const c of candidates){const s=db.load(),m=findMatch(s.items,c);if(m.conflict){result.conflicts++;continue}if(!m.item&&s.history.some(h=>h.action==='removed'&&[c.title,c.originalTitle].some(t=>norm(t)===norm(h.title))))continue;
 const preview={...c,imdb:imdbMatches[c.imdbId]?.rating??null,kp:null};
 if(!m.item&&evaluate(preview,s.tasteProfile,{filmMinimum:s.threshold,seriesMinimum:s.seriesMin}).lane==='reject')continue;
 let jpeg=null;if(c.posterPath&&!m.item?.poster&&!m.item?.posterDismissed&&alive()){try{const b=await read('https://image.tmdb.org/t/p/w500'+c.posterPath,fetcher,{Accept:'image/jpeg'},4*1024*1024,'image',signal);result.requests++;const im=nativeImage.createFromBuffer(b),{width,height}=im.getSize();if(im.isEmpty()||width<150||height<200||width/height>.9||width*height>12e6)throw Error('Invalid poster');const scale=Math.min(1,480/width,720/height);jpeg=im.resize({width:Math.round(width*scale),height:Math.round(height*scale)}).toJPEG(82);if(!dimensions(jpeg)||jpeg.length>500000)jpeg=null}catch{jpeg=null}}
 staged.push({c,jpeg});
 }
 if(!alive())return {...result,status:'closed'};
 const s=db.load(),created=[];try{
 for(const {c,jpeg} of staged){const m=findMatch(s.items,c);if(m.conflict){result.conflicts++;continue}let x=m.item,isNew=!x;
 if(isNew){if(s.items.length>=10000||s.history.some(h=>h.action==='removed'&&[c.title,c.originalTitle].some(t=>norm(t)===norm(h.title))))continue;x={id:randomUUID(),title:c.title,year:c.year,kind:c.kind,imdb:null,kp:null};}
 const prior=JSON.stringify(x),url=useKeyless?c.source:'https://www.themoviedb.org/movie/'+c.tmdbId,prov={provider:useKeyless?'Wikidata':'TMDB',url,checkedAt:stamp};
 for(const k of ['tmdbId','wikidataId','imdbId','originalTitle','localizedTitle','synopsis','genre','country','director','actors','durationMinutes','wikidataPosterFile'])if(vacant(x[k])&&!vacant(c[k])&&(k!=='synopsis'||vacant(x.description))){x[k]=c[k];if(k==='synopsis')x.synopsisProvenance=prov;else{x.factsProvenance={...x.factsProvenance,[k]:prov}}}
 if(!useKeyless&&c.tmdbRating!==null&&(x.tmdbRating!==c.tmdbRating||x.tmdbVotes!==c.tmdbVotes)){x.tmdbRating=c.tmdbRating;x.tmdbVotes=c.tmdbVotes;x.tmdbRatingProvenance=prov}
 if(jpeg&&!x.poster&&!x.posterDismissed){const id=randomUUID(),file=path.join(posterDir,id+'.jpg');fs.writeFileSync(file,jpeg,{flag:'wx'});created.push(file);x.poster={id,source:'TMDB',sourcePage:url,imageUrl:'https://image.tmdb.org/t/p/w500'+c.posterPath,importedAt:stamp,personalOnly:true};result.posters++}
 if(isNew){s.items.push(x);result.added++}else if(JSON.stringify(x)!==prior)result.updated++;
 }
 for(const x of s.items){const m=imdbMatches[imdbId(x.imdbId)];if(m&&(vacant(x.imdb)||x.imdbRatingProvenance?.provider==='IMDb non-commercial datasets')&&(x.imdb!==m.rating||x.imdbVotes!==m.votes)){x.imdb=m.rating;x.imdbVotes=m.votes;x.imdbRatingProvenance={provider:'IMDb non-commercial datasets',url:'https://datasets.imdbws.com/title.ratings.tsv.gz',checkedAt:ratingProof.checkedAt,fileModifiedAt:ratingProof.fileModifiedAt};result.ratings++}}
 if(result.added||result.updated||result.ratings){db.save(s,s.revision);result.changed=true}
 }catch(e){for(const f of created)try{fs.unlinkSync(f)}catch{}throw e}
 const next={...old,lastStatus:result.status};if((authorized||useKeyless)&&!fresh&&!retry){next[attemptKey]=stamp;if(!failed){next[successKey]=stamp;if(useKeyless)delete next.keylessRetryAfter}if(useKeyless&&result.retryAfter)next.keylessRetryAfter=result.retryAfter}if(ratingProof&&!useKeyless){next.datasetMtime=ratingProof.mtime;next.datasetIds=ratingProof.idKey}saveCache(cacheFile,next);return result;
}
function refreshSources(opts,notify){return Promise.resolve().then(async()=>{const r=await refresh(opts);if(opts.seriesOnly||!opts.keyless||(opts.token??process.env.TMDB_READ_ACCESS_TOKEN)||(opts.key??process.env.TMDB_API_KEY)||!['keyless-updated','keyless-cached'].includes(r.status)||opts.alive?.()===false)return r;const t=await refresh({...opts,seriesOnly:true});let v={changed:false,updated:0,posters:0,requests:0,status:'skipped'};let cm={changed:false,updated:0,posters:0,requests:0,status:'skipped'};const mp=require('./metadata-provider.cjs');if(opts.nativeImage&&['keyless-updated','keyless-cached'].includes(t.status)&&opts.alive?.()!==false){const f=path.join(opts.profile,'auto-refresh.json'),old=readCache(f);const {attempts,retryAfter,...res}=await mp.enrichAuto({...opts,cache:old});v=res;let nextCache={...old,tvmazeAttempts:attempts,tvmazeRetryAfter:retryAfter};if(typeof mp.enrichCommonsPosters==='function'&&opts.alive?.()!==false){const {attempts:cAttempts,retryAfter:cRetry,...cRes}=await mp.enrichCommonsPosters({...opts,cache:nextCache});cm=cRes;nextCache={...nextCache,commonsAttempts:cAttempts,commonsRetryAfter:cRetry}}saveCache(f,nextCache);}return {...r,status:(v.changed||cm.changed)?'keyless-updated':r.status==='keyless-updated'&&t.status==='keyless-cached'?r.status:t.status,changed:r.changed||t.changed||v.changed||cm.changed,added:r.added+t.added,updated:r.updated+t.updated+v.updated+cm.updated,posters:r.posters+t.posters+v.posters+cm.posters,conflicts:r.conflicts+t.conflicts,ratings:r.ratings+t.ratings,requests:r.requests+t.requests+v.requests+cm.requests,movies:r,series:t,tvmaze:v,commons:cm}}).then(async r=>{await notify(r);return r}).catch(async()=>{const r={status:'refresh-error',changed:false};try{await notify(r)}catch{}return r})}
function notifFile(profile){return path.join(profile,'notifications.json')}
function readNotifications(profile,db=null,now=new Date()){
 const cur=readCache(notifFile(profile));
 const items=new Map((db?.load?.()?.items||[]).map(x=>[x.id,x])),minYear=new Date(now).getFullYear()-1;
 const stale=e=>{const x=items.get(e.itemId);return e.kind==='new_release'&&x&&Number(x.year)<minYear&&!x.favorite};
 const events=(Array.isArray(cur.events)?cur.events:[]).filter(e=>!stale(e)).slice(0,30);
 const lastCheckedAt=typeof cur.lastCheckedAt==='string'?cur.lastCheckedAt:null;
 if(!events.length&&db){
  try{
   const s=db.load();
   const nowMs=(now instanceof Date?now:new Date(now)).getTime();
   for(const x of (s?.items||[])){
    if(!x.digitalReleaseDate||x.watched)continue;
    const diffDays=Math.round((Date.parse(x.digitalReleaseDate+'T12:00:00Z')-nowMs)/86400000);
    if(diffDays>=-1&&diffDays<=3&&(x.favorite||x.waitRuAudio)){
     const nm=x.localizedTitle||x.title;
     const plat=x.digitalPlatform?' ('+x.digitalPlatform+')':'';
     events.push({id:'up:'+x.id+':'+x.digitalReleaseDate,kind:'upcoming_soon',itemId:x.id,title:nm,detail:'Выход в цифре '+x.digitalReleaseDate+plat+(x.waitRuAudio?' · ждём РУ озвучку':''),at:now.toISOString(),read:false});
    }
   }
  }catch{}
 }
 return {lastCheckedAt,intervalHours:cur.intervalHours||6,unreadCount:events.filter(e=>!e.read).length,events};
}
function recordNotifications({profile,db,newSeasonReadyTitles=[],ruDubReadyTitles=[],changedTitles=[],newFreshTitles=[],now=new Date()}){
 if(!profile)return {events:[],unreadCount:0};
 const f=notifFile(profile),cur=readCache(f),stamp=(now instanceof Date?now:new Date(now)).toISOString(),nowMs=(now instanceof Date?now:new Date(now)).getTime();
 const existing=Array.isArray(cur.events)?cur.events:[];
 const seen=new Set(existing.map(e=>e.id));
 const snap=db?.load?.()||null;
 const findByTitle=t=>{
  if(!snap?.items)return null;
  const clean=String(t||'').replace(/\s*\(S\d+\)\s*$/i,'').trim().toLowerCase();
  return snap.items.find(x=>String(x.localizedTitle||x.title||'').toLowerCase()===clean)||null;
 };
 const fresh=[];
 const pushEv=(ev)=>{if(!seen.has(ev.id)){seen.add(ev.id);fresh.push(ev)}};
 for(const t of newSeasonReadyTitles){
  const it=findByTitle(t);
  pushEv({id:'ns:'+t+':'+stamp.slice(0,10),kind:'new_season',itemId:it?.id||null,title:t,detail:'Вышел новый сезон',at:stamp,read:false});
 }
 for(const t of ruDubReadyTitles){
  const it=findByTitle(t);
  pushEv({id:'ru:'+t+':'+stamp.slice(0,10),kind:'ru_dub',itemId:it?.id||null,title:t,detail:'Появилась русская озвучка',at:stamp,read:false});
 }
 for(const t of changedTitles){
  if(newSeasonReadyTitles.includes(t)||ruDubReadyTitles.includes(t))continue;
  const it=findByTitle(t);
  pushEv({id:'rel:'+t+':'+stamp.slice(0,10),kind:'new_release',itemId:it?.id||null,title:t,detail:'Стало лучше качество',at:stamp,read:false});
 }
 const curY=new Date(nowMs).getFullYear();
 for(const t of newFreshTitles.slice(0,3)){
  const it=findByTitle(t);
  if(it&&Number(it.year)>=curY){
   pushEv({id:'fresh:'+t+':'+stamp.slice(0,10),kind:'new_release',itemId:it.id,title:t,detail:'Новинка в каталоге',at:stamp,read:false});
  }
 }
 for(const x of (snap?.items||[])){
  if(!x.digitalReleaseDate||x.watched)continue;
  const diffDays=Math.round((Date.parse(x.digitalReleaseDate+'T12:00:00Z')-nowMs)/86400000);
  if(diffDays>=-1&&diffDays<=3&&(x.favorite||x.waitRuAudio)){
   const nm=x.localizedTitle||x.title;
   const plat=x.digitalPlatform?' ('+x.digitalPlatform+')':'';
   pushEv({id:'up:'+x.id+':'+x.digitalReleaseDate,kind:'upcoming_soon',itemId:x.id,title:nm,detail:'Выход в цифре '+x.digitalReleaseDate+plat+(x.waitRuAudio?' · ждём РУ озвучку':''),at:stamp,read:false});
  }
 }
 // Отложил до выхода — узнаёшь один раз про кино и один раз про цифру
 for(const x of (snap?.items||[])){
  if(!x.favorite||x.watched)continue;
  for(const [date,tag,text] of [[x.digitalReleaseDate,'out','Вышел: уже можно смотреть дома'],[x.releaseDate,'cin','Вышел в кино']]){
   if(!/^\d{4}-\d\d-\d\d$/.test(date||''))continue;
   const ago=(nowMs-Date.parse(date+'T00:00:00Z'))/86400000;
   if(ago>=0&&ago<=10)pushEv({id:tag+':'+x.id+':'+date,kind:'new_release',itemId:x.id,title:x.localizedTitle||x.title,detail:text,at:stamp,read:false});
  }
 }
 const events=[...fresh,...existing].slice(0,30);
 const next={lastCheckedAt:stamp,intervalHours:6,events};
 try{saveCache(f,next)}catch{}
 return {lastCheckedAt:stamp,intervalHours:6,unreadCount:events.filter(e=>!e.read).length,events};
}
function markNotificationsRead(profile,id=null){
 if(!profile)return {events:[],unreadCount:0};
 const f=notifFile(profile),cur=readCache(f),events=Array.isArray(cur.events)?cur.events:[];
 for(const e of events){if(!id||e.id===id)e.read=true}
 const next={lastCheckedAt:cur.lastCheckedAt||null,intervalHours:cur.intervalHours||6,events};
 try{saveCache(f,next)}catch{}
 return {lastCheckedAt:next.lastCheckedAt,intervalHours:next.intervalHours,unreadCount:events.filter(e=>!e.read).length,events};
}
function clearNotifications(profile){
 if(!profile)return {events:[],unreadCount:0};
 const f=notifFile(profile),cur=readCache(f);
 const next={lastCheckedAt:cur.lastCheckedAt||null,intervalHours:cur.intervalHours||6,events:[]};
 try{saveCache(f,next)}catch{}
 return {lastCheckedAt:next.lastCheckedAt,intervalHours:next.intervalHours,unreadCount:0,events:[]};
}
async function refreshTmdbFresh({db,profile,posterDir,nativeImage,fetcher=fetch,now=new Date(),alive=()=>true,force=false}){
 if(!db?.load?.()||!profile||!alive())return {changed:false,added:0,updated:0,posters:0,newFreshTitles:[],status:'skipped'};
 const cacheFile=path.join(profile,'auto-refresh.json'),old=readCache(cacheFile),ms=now.getTime(),yr=now.getFullYear();
 if(!force&&old.lastTmdbFresh&&ms-Date.parse(old.lastTmdbFresh)>=0&&ms-Date.parse(old.lastTmdbFresh)<3*3600000)return {changed:false,added:0,updated:0,posters:0,newFreshTitles:[],status:'cached'};
 const tm=require('./tmdb.cjs');
 const fresh=await tm.discoverFresh({profile,fetcher,now});
 const snap=db.load();
 const findExisting=(c)=>snap.items.find(x=>x.kind===c.kind&&((c.tmdbId&&Number(x.tmdbId)===Number(c.tmdbId))||(c.imdbId&&x.imdbId===c.imdbId)||(Number(x.year)===c.year&&[x.title,x.originalTitle,x.localizedTitle].some(t=>t&&[c.title,c.originalTitle].some(v=>v&&norm(t)===norm(v))))));
 const removed=(c)=>snap.history.some(h=>h.action==='removed'&&[c.title,c.originalTitle].some(t=>t&&norm(t)===norm(h.title)));
 let added=0,updated=0,posters=0;
 const created=[],newFreshTitles=[];
 try{
  for(const c of fresh.items){
   if(!alive())break;
   const existing=findExisting(c);
   if(existing){
    const before=JSON.stringify(existing);
    if(vacant(existing.releaseDate)&&c.releaseDate)existing.releaseDate=c.releaseDate;
    if(vacant(existing.tmdbId)&&c.tmdbId)existing.tmdbId=c.tmdbId;
    if(c.tmdbRating!==null&&(existing.tmdbRating!==c.tmdbRating||existing.tmdbVotes!==c.tmdbVotes)){existing.tmdbRating=c.tmdbRating;existing.tmdbVotes=c.tmdbVotes}
    if(c.isCartoon){existing.isCartoon=true;existing.facts={...(existing.facts||{}),animated:true,audience:existing.facts?.audience||'family',checkedAt:existing.facts?.checkedAt||now.toISOString()}}
    if(vacant(existing.country)&&c.country)existing.country=c.country;
    else if(typeof existing.country==='string'&&/Соедин[её]нные Штаты/.test(existing.country))existing.country=existing.country.replace(/Соедин[её]нные Штаты/g,'США');
    if(JSON.stringify(existing)!==before)updated++;
    continue;
   }
   if(removed(c))continue;
   const preview={...c,imdb:null,kp:null};
   const ev=evaluate(preview,snap.tasteProfile,{filmMinimum:snap.threshold,seriesMinimum:snap.seriesMin});
   if(ev.lane==='reject')continue;
   let iid=null;
   try{iid=await tm.externalIds({profile,tmdbId:c.tmdbId,kind:c.kind,fetcher})}catch{}
   if(iid&&snap.items.some(x=>x.kind===c.kind&&x.imdbId===iid))continue;
   let poster=null;
   if(c.posterPath&&nativeImage&&posterDir){
    try{
     const b=await read('https://image.tmdb.org/t/p/w500'+c.posterPath,fetcher,{Accept:'image/jpeg'},4*1024*1024,'image',AbortSignal.timeout(8000));
     const im=nativeImage.createFromBuffer(b),{width,height}=im.getSize();
     if(!im.isEmpty()&&width>=150&&height>=200&&width/height<=0.9){
      const sc=Math.min(1,480/width,720/height);
      const jpeg=im.resize({width:Math.round(width*sc),height:Math.round(height*sc)}).toJPEG(82);
      if(dimensions(jpeg)&&jpeg.length<=500000){
       const pid=randomUUID(),pf=path.join(posterDir,pid+'.jpg');
       fs.writeFileSync(pf,jpeg,{flag:'wx'});created.push(pf);
       poster={id:pid,source:'TMDB',sourcePage:`https://www.themoviedb.org/${c.kind==='Сериал'?'tv':'movie'}/${c.tmdbId}`,imageUrl:'https://image.tmdb.org/t/p/w500'+c.posterPath,importedAt:now.toISOString(),personalOnly:true};
       posters++;
      }
     }
    }catch{}
   }
   const entry={
    id:randomUUID(),
    title:c.title,
    localizedTitle:c.localizedTitle||c.title,
    originalTitle:c.originalTitle||c.title,
    year:c.year,
    releaseDate:c.releaseDate||null,
    kind:c.kind,
    imdb:null,
    kp:null,
    tmdbId:c.tmdbId,
    imdbId:iid||null,
    tmdbRating:c.tmdbRating,
    tmdbVotes:c.tmdbVotes,
    synopsis:c.synopsis||'',
    genre:c.genre||'',
    country:c.country||'',
    isCartoon:Boolean(c.isCartoon),
    ...(c.isCartoon?{facts:{animated:true,audience:'family',checkedAt:now.toISOString()}}:{}),
    watched:false,
    favorite:false,
    source:'Новинки TMDB',
    newReleaseAt:now.toISOString(),
    ...(poster?{poster}:{})
   };
   snap.items.unshift(entry);
   added++;
   if(c.year>=yr-1&&newFreshTitles.length<5)newFreshTitles.push(entry.localizedTitle||entry.title);
  }
  if(added||updated)db.save(snap,snap.revision);
  saveCache(cacheFile,{...readCache(cacheFile),lastTmdbFresh:now.toISOString()});
  return {changed:added>0||updated>0,added,updated,posters,found:fresh.items.length,newFreshTitles,status:added?'tmdb-fresh-added':updated?'tmdb-fresh-updated':'tmdb-fresh-up-to-date'};
 }catch(e){
  for(const f of created)try{fs.unlinkSync(f)}catch{}
  return {changed:false,added:0,updated:0,posters:0,newFreshTitles:[],status:'tmdb-fresh-error',error:String(e.message||e)};
 }
}
async function startAutoRefresh(opts,notify){const fetcher=opts.fetcher||fetch,force=Boolean(opts.force);let torrentSync=null;if(opts.db&&opts.alive?.()!==false){try{torrentSync=require("./torrent-card-sync.cjs").syncQueueToCards({db:opts.db})}catch{torrentSync={changed:false,status:"torrent-sync-error"}}}let tmdbFresh=null;if(opts.db&&opts.profile&&opts.alive?.()!==false){try{tmdbFresh=await refreshTmdbFresh({...opts,fetcher,force})}catch(e){tmdbFresh={changed:false,added:0,updated:0,posters:0,newFreshTitles:[],status:"tmdb-fresh-error",error:String(e.message||e)}}}let feedScan=null;if(opts.db&&opts.profile&&opts.alive?.()!==false){try{feedScan=await require("./source-adapters.cjs").scanNewReleases({profile:opts.profile,db:opts.db,fetcher,alive:opts.alive,now:opts.now})}catch{feedScan={changed:false,status:"feed-scan-error"}}}let kpEnrich=null,kpDiscover=null,kpOpen=null,local=null,known=null;const kp=require("./kinopoisk-provider.cjs");if(opts.nativeImage&&kp.hasKey(opts.profile)&&opts.alive?.()!==false){try{kpDiscover=await kp.discoverNew({...opts,fetcher,force})}catch{kpDiscover={changed:false,status:'kp-discover-error'}}try{kpEnrich=await kp.enrichCatalog({...opts,fetcher,force})}catch{kpEnrich={changed:false,status:'kp-error'}}}if(opts.media&&opts.nativeImage){const e=require("./local-enrichment.cjs");try{local=e.importEmbedded(opts)}catch{local={changed:false,status:'local-import-error'}}if(opts.keyless)try{known=await e.enrichKnown({...opts,fetcher})}catch{known={changed:false,status:'metadata-error'}}}const r=await refreshSources({...opts,fetcher},()=>{});let identity=null;if(opts.media&&opts.keyless&&opts.alive?.()!==false)try{identity=await require("./local-identity.cjs").identifyLocal({...opts,fetcher})}catch{identity={changed:false,status:"identity-error"}}if(opts.nativeImage&&opts.keyless&&opts.alive?.()!==false)try{kpOpen=await require("./kp-open-enrichment.cjs").enrichOpenRussian({db:opts.db,profile:opts.profile,posterDir:opts.posterDir,nativeImage:opts.nativeImage,fetcher,now:opts.now,alive:opts.alive})}catch{kpOpen={changed:false,status:"kp-open-error"}}let imdbPosters=null;if(opts.nativeImage&&opts.keyless&&opts.alive?.()!==false)try{imdbPosters=await require("./imdb-poster-fallback.cjs").enrichMissingPosters({db:opts.db,profile:opts.profile,posterDir:opts.posterDir,nativeImage:opts.nativeImage,fetcher,now:opts.now,alive:opts.alive})}catch{imdbPosters={changed:false,status:"imdb-posters-error"}}let seasonCheck=null;if(opts.db&&opts.alive?.()!==false){try{seasonCheck=await require("./source-adapters.cjs").checkTrackedSeriesSeasons({db:opts.db,fetcher,alive:opts.alive,now:opts.now})}catch{seasonCheck={changed:false,status:"season-check-error",newSeasonReadyTitles:[]}}}const tf=tmdbFresh||{},ts=torrentSync||{},fsn=feedScan||{},sc=seasonCheck||{},l=local||{},k=known||{},i=identity||{},ko=kpOpen||{},ip=imdbPosters||{},ke=kpEnrich||{},kd=kpDiscover||{};const newSeasonReadyTitles=Array.isArray(sc.newSeasonReadyTitles)?sc.newSeasonReadyTitles:[];const changedTitles=[...newSeasonReadyTitles,...(fsn.changedTitles||[]),...(fsn.ruDubReadyTitles||[])].filter(Boolean).slice(0,10);const ruDubReadyTitles=Array.isArray(fsn.ruDubReadyTitles)?fsn.ruDubReadyTitles:[];const newFreshTitles=[...(tf.newFreshTitles||[]),...(kd.addedTitles||[])].filter(Boolean).slice(0,5);const notifications=recordNotifications({profile:opts.profile,db:opts.db,newSeasonReadyTitles,ruDubReadyTitles,changedTitles,newFreshTitles,now:opts.now||new Date()});const merged={...r,kpConfigured:kp.hasKey(opts.profile),changed:!!(r.changed||tf.changed||ts.changed||fsn.changed||sc.changed||l.changed||k.changed||i.changed||ko.changed||ip.changed||ke.changed||kd.changed),added:(r.added||0)+(tf.added||0)+(kd.added||0)+(ts.created||0),updated:(r.updated||0)+(tf.updated||0)+(ts.linked||0)+(fsn.updated||0)+(sc.updated||0)+(l.updated||0)+(k.updated||0)+(i.updated||0)+(ko.updated||0)+(ip.updated||0)+(ke.updated||0),posters:(r.posters||0)+(tf.posters||0)+(l.posters||0)+(ko.posters||0)+(ip.posters||0)+(ke.posters||0)+(kd.posters||0),ratings:(r.ratings||0)+(i.ratings||0)+(ko.ratings||0)+(ke.ratings||0),requests:(r.requests||0)+(k.requests||0)+(i.requests||0)+(ko.requests||0)+(ip.requests||0)+(ke.requests||0)+(kd.requests||0),changedTitles,ruDubReadyTitles,newSeasonReadyTitles,newFreshTitles,notifications,seasonCheck,tmdbFresh,torrentSync,feedScan,local,known,identity,kpOpen,imdbPosters,kp:{enrich:kpEnrich,discover:kpDiscover}};if((ke.changed||kd.changed)&&(merged.status==="keyless-cached"||merged.status==="cached"||merged.status==="no-auth"))merged.status="kp-updated";else if((tf.changed||ts.changed||fsn.changed||sc.changed||l.changed||k.changed||i.changed||ko.changed||ip.changed)&&["keyless-cached","cached","no-auth"].includes(r.status))merged.status="keyless-updated";await notify(merged);return merged}
module.exports={refresh,refreshTmdbFresh,startAutoRefresh,findMatch,movie,readNotifications,recordNotifications,markNotificationsRead,clearNotifications};
