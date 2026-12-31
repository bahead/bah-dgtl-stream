'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto'),{ratings,imdbId}=require('./metadata.cjs'),{evaluate}=require('./taste.js');
const UA='BAH-STREAM/0.46 (personal local media catalog)';
const RATINGS='https://datasets.imdbws.com/title.ratings.tsv.gz',MAX_GZIP=16*1024*1024,DAY=86400000;
const qid=s=>typeof s==='string'&&/^Q[1-9]\d{0,14}$/.test(s)?s:null;
const str=(v,n=300)=>typeof v==='string'?v.trim().slice(0,n):'';
const distinct=xs=>[...new Set(xs.filter(Boolean))];
function claims(e,p){return (e?.claims?.[p]||[]).filter(s=>s.rank!=='deprecated'&&s.mainsnak?.snaktype==='value').map(s=>s.mainsnak.datavalue?.value).filter(v=>v!==undefined)}
function label(e){return str(e?.labels?.ru?.value||e?.labels?.en?.value)}
async function fetchBounded(url,fetcher,signal,cap,accept,metrics){
 const u=new URL(url);if(u.protocol!=='https:'||!['datasets.imdbws.com','query.wikidata.org','www.wikidata.org'].includes(u.hostname))throw Error('Unexpected source host');
 metrics.requests++;const r=await fetcher(u.href,{redirect:'error',headers:{'User-Agent':UA,Accept:accept},signal:AbortSignal.any([signal,AbortSignal.timeout(25000)])});
 if(!r.ok){const e=Error('HTTP '+r.status);e.httpStatus=r.status;e.sourceHost=u.hostname;e.requestCount=metrics.requests;e.retryAfter=r.headers.get('retry-after');await r.body?.cancel();throw e;}const ct=r.headers.get('content-type')||'';if(Number(r.headers.get('content-length'))>cap||!r.body){await r.body?.cancel();throw Error('Response limit')}
 if(accept.includes('json')&&!/^application\/(?:sparql-results\+json|json)\b/i.test(ct)){await r.body.cancel();throw Error('Invalid JSON response')}
 const rd=r.body.getReader(),chunks=[];let n=0;try{for(;;){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>cap)throw Error('Response limit');chunks.push(Buffer.from(value))}}finally{await rd.cancel().catch(()=>{})}
 metrics.bytes+=n;return {body:Buffer.concat(chunks),modified:r.headers.get('last-modified')};
}
async function discover({profile,fetcher=fetch,now=new Date(),alive=()=>true,snapshot,seriesOnly=false}){
 const signal=AbortSignal.timeout(70000),metrics={requests:0,bytes:0,feedRows:0,rated:0,eligible:0,posterClaims:0},until=new Date(now.getTime()+DAY).toISOString().slice(0,10),from=new Date(now.getTime()-(seriesOnly?90:30)*DAY).toISOString().slice(0,10);
 const type=seriesOnly?'Q5398426':'Q11424',dateProperty=seriesOnly?'P580':'P577';const query='SELECT DISTINCT ?film ?imdb ?date WHERE { hint:Query hint:optimizer "None". ?film wdt:'+dateProperty+' ?date. hint:Prior hint:rangeSafe true. FILTER(?date >= "'+from+'T00:00:00Z"^^xsd:dateTime && ?date < "'+until+'T00:00:00Z"^^xsd:dateTime) ?film wdt:P31 wd:'+type+'; wdt:P345 ?imdb. } LIMIT 100';
 const url=new URL('https://query.wikidata.org/sparql');url.searchParams.set('format','json');url.searchParams.set('query',query);
 const result=await fetchBounded(url.href,fetcher,signal,512*1024,'application/sparql-results+json',metrics);const rows=JSON.parse(result.body).results?.bindings;if(!Array.isArray(rows)||rows.length>100)throw Error('Invalid discovery response');metrics.feedRows=rows.length;
 const byImdb=new Map(),byQ=new Map();for(const r of rows){const id=imdbId(r.imdb?.value),q=qid(String(r.film?.value||'').match(/^https?:\/\/www\.wikidata\.org\/entity\/(Q\d+)$/)?.[1]);if(!id||!q)continue;if(!byImdb.has(id))byImdb.set(id,new Set());byImdb.get(id).add(q);if(!byQ.has(q))byQ.set(q,new Set());byQ.get(q).add(id)}
 const eligible=[...byImdb].filter(([id,qs])=>qs.size===1&&byQ.get([...qs][0]).size===1).map(([id,qs])=>({id,q:[...qs][0]}));
 const ids=distinct([...eligible.map(x=>x.id),...snapshot.items.map(x=>imdbId(x.imdbId))]);if(!ids.length)return {candidates:[],imdbMatches:{},ratingProof:null,metrics};
 const dataset=path.join(profile,'imdb-auto-ratings.tsv.gz');let dataFile=dataset,downloaded=false,modified=null;
 try{const st=fs.statSync(dataset);if(!st.isFile()||st.size>MAX_GZIP||now.getTime()-st.mtimeMs>=DAY||st.mtimeMs-now.getTime()>60000)throw Error('Stale dataset')}catch{
  if(!alive())throw Error('Closed');const response=await fetchBounded(RATINGS,fetcher,signal,MAX_GZIP,'application/octet-stream',metrics);
  if(response.body[0]!==31||response.body[1]!==139)throw Error('Expected gzip');dataFile=path.join(profile,'imdb-auto-'+randomUUID()+'.tsv.gz');fs.writeFileSync(dataFile,response.body,{flag:'wx'});downloaded=true;modified=response.modified;
 }
 let rr;try{rr=await ratings(dataFile,ids);if(downloaded)fs.renameSync(dataFile,dataset)}catch(e){if(downloaded)try{fs.unlinkSync(dataFile)}catch{}throw e}
 const matches=rr.matches;const rank=eligible.filter(x=>matches[x.id]?.votes>=50&&matches[x.id]?.rating>=(seriesOnly?snapshot.seriesMin:snapshot.threshold)).sort((a,b)=>matches[b.id].rating-matches[a.id].rating||matches[b.id].votes-matches[a.id].votes||a.id.localeCompare(b.id)).slice(0,16);metrics.rated=eligible.filter(x=>matches[x.id]).length;
 async function entities(ids,props){const found={};for(let i=0;i<ids.length;i+=40){const u=new URL('https://www.wikidata.org/w/api.php');for(const [k,v] of Object.entries({action:'wbgetentities',ids:ids.slice(i,i+40).join('|'),props,languages:'ru|en',format:'json'}))u.searchParams.set(k,v);const r=await fetchBounded(u.href,fetcher,signal,4*1024*1024,'application/json',metrics);const j=JSON.parse(r.body);if(!j.entities||j.error)throw Error('Invalid entity response');Object.assign(found,j.entities)}return found}
 const films=await entities(rank.map(x=>x.q),'claims|labels');const fields={director:'P57',actors:'P161',country:'P495',genre:'P136'};const links=distinct(Object.values(films).flatMap(e=>Object.entries(fields).flatMap(([k,p])=>claims(e,p).slice(0,k==='actors'?4:6).map(v=>qid(v?.id)))));
 const labels=await entities(links,'labels');const candidates=[];
 for(const a of rank){
  const e=films[a.q];if(!e||!claims(e,'P31').some(v=>v?.id===type)||distinct(claims(e,'P345').map(imdbId)).length!==1||imdbId(claims(e,'P345')[0])!==a.id)continue;
  const dates=distinct(claims(e,dateProperty).filter(v=>v?.precision>=9&&/^\+\d{4}-\d{2}-\d{2}T/.test(v.time||'')).map(v=>v.time.slice(1,11))).sort();
  if(!dates.length||dates[0].slice(0,4)!==now.toISOString().slice(0,4)&&Number(dates[0].slice(0,4))<now.getUTCFullYear()-1||dates[0]>now.toISOString().slice(0,10))continue;
  const y=Number(dates[0].slice(0,4)),title=label(e);if(!title||!Number.isInteger(y)||y<1880||y>now.getUTCFullYear())continue;
  const c={wikidataId:a.q,imdbId:a.id,title,year:y,kind:seriesOnly?'Сериал':'Фильм',tmdbRating:null,source:'https://www.wikidata.org/wiki/'+a.q};
  const titles=distinct(claims(e,'P1476').map(v=>str(v?.text)));if(titles.length===1)c.originalTitle=titles[0];const ruTitles=distinct(claims(e,'P1476').filter(v=>v?.language==='ru').map(v=>str(v.text)));if(ruTitles.length===1)c.localizedTitle=ruTitles[0];else if(e.labels?.ru?.value)c.localizedTitle=str(e.labels.ru.value);if(c.localizedTitle)c.title=c.localizedTitle;
  for(const [k,p] of Object.entries(fields)){const values=claims(e,p).slice(0,k==='actors'?4:6).map(v=>{const id=qid(v?.id);return id==='Q159'?'Россия':id==='Q884'?'Южная Корея':id==='Q668'?'Индия':label(labels[id])});c[k]=distinct(values).join(', ')}
  const poster=distinct(claims(e,'P3383').map(v=>str(v,500)));if(poster.length===1){c.wikidataPosterFile=poster[0];metrics.posterClaims++}
  const review=evaluate({...c,imdb:matches[a.id].rating,kp:null},snapshot.tasteProfile,{filmMinimum:snapshot.threshold,seriesMinimum:snapshot.seriesMin});if(review.lane==='reject')continue;
  candidates.push(c);if(candidates.length>=8)break;
 }
 metrics.eligible=candidates.length;
 return {candidates,imdbMatches:matches,ratingProof:{mtime:fs.statSync(dataset).mtimeMs,idKey:require('node:crypto').createHash('sha256').update(ids.sort().join(',')).digest('hex'),checkedAt:rr.importedAt,fileModifiedAt:modified&&Number.isFinite(Date.parse(modified))?new Date(modified).toISOString():rr.fileModifiedAt},metrics};
}
module.exports={discover,fetchBounded,claims};
