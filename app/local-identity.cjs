'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID,createHash}=require('node:crypto'),{imdbId,ratings}=require('./metadata.cjs'),{fetchBounded,claims}=require('./keyless-source.cjs');
const DAY=86400000,LIMIT=12,langs=['en','ru','fr','de','it','es','da'],norm=s=>typeof s==='string'?s.normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('en-US'):'';
const names=x=>[...new Set([x.title,x.originalTitle,x.localizedTitle].filter(t=>typeof t==='string'&&t.trim()&&t.length<=300))];
const validYear=y=>Number.isInteger(Number(y))&&Number(y)>=1880&&Number(y)<=2100;
const key=x=>createHash('sha256').update(JSON.stringify([x.id,x.kind,x.year,names(x)])).digest('hex');
const read=f=>{try{if(fs.statSync(f).size<131072)return JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''))||{}}catch{}return {}};
function save(f,v){const t=f+'.'+randomUUID()+'.tmp';fs.writeFileSync(t,JSON.stringify(v),{flag:'wx'});fs.renameSync(t,f)}
function choose(x,entities){
 const want=new Set(names(x).map(norm)),type=x.kind==='Сериал'?'Q5398426':'Q11424',dp=x.kind==='Сериал'?'P580':'P577',matches=[];let uncertain=false;
 for(const e of entities){
  if(!claims(e,'P31').some(v=>v?.id===type))continue;
  const titles=[...Object.values(e.labels||{}).map(v=>v.value),...Object.values(e.aliases||{}).flatMap(v=>v.map(t=>t.value)),...claims(e,'P1476').map(v=>v?.text)];
  if(!titles.some(t=>want.has(norm(t))))continue;
  const years=claims(e,dp).filter(v=>v?.precision>=9&&/^\+\d{4}-/.test(v.time||'')).map(v=>Number(v.time.slice(1,5))).sort((a,b)=>a-b);
  if(!years.length){uncertain=true;continue}if(years[0]!==Number(x.year))continue;
  const ids=[...new Set(claims(e,'P345').map(imdbId).filter(Boolean))];if(ids.length!==1||!/^Q[1-9]\d*$/.test(e.id||'')){uncertain=true;continue}
  const ru=[...new Set(claims(e,'P1476').filter(v=>v?.language==='ru'&&typeof v.text==='string').map(v=>v.text.trim()).filter(v=>v&&/[А-Яа-яЁё]/.test(v)))],label=e.labels?.ru?.value;
  const localized=ru.length===1?ru[0]:ru.length===0&&typeof label==='string'&&/[А-Яа-яЁё]/.test(label)?label:null;
  matches.push({imdbId:ids[0],qid:e.id,localized:localized&&localized.length<=300?localized:null,matchedTitle:titles.find(t=>want.has(norm(t)))});
 }
 return !uncertain&&matches.length===1?{match:matches[0]}:{reason:uncertain||matches.length>1?'ambiguous':'no-exact-match'};
}
async function identifyLocal({db,media,profile,fetcher=fetch,now=new Date(),alive=()=>true}){
 const out={added:0,updated:0,identified:0,localized:0,ratings:0,posters:0,requests:0,conflicts:0,changed:false,status:'cached',checked:0,remaining:0,rows:[]},ms=now.getTime(),stamp=now.toISOString(),f=path.join(profile,'local-metadata-cache.json'),g=path.join(profile,'auto-refresh.json'),dataset=path.join(profile,'imdb-auto-ratings.tsv.gz');
 if(!media||!alive())return out;
 const c=read(f),global=read(g);if([c.retryAfter,global.keylessRetryAfter].some(t=>Number.isFinite(Date.parse(t))&&ms<Date.parse(t))){out.status='retry-later';return out}
 const attempts=c.identityAttempts||{},before=db.load(),linked=new Set(media.indexedFiles().map(x=>x.item_id)),missing=before.items.filter(x=>linked.has(x.id)&&!imdbId(x.imdbId)&&validYear(x.year)&&names(x).length&&['Фильм','Сериал'].includes(x.kind));
 out.remaining=missing.length;
 const queue=missing.filter(x=>{const t=attempts[key(x)]?.at;return !t||ms-Date.parse(t)>=DAY||ms<Date.parse(t)}).slice(0,LIMIT);
 const metrics={requests:0,bytes:0},signal=AbortSignal.timeout(60000),staged=[];
 if(queue.length){
 try{
 const tuples=[];for(let i=0;i<queue.length;i++){for(const n of names(queue[i])){const ls=/[А-Яа-яЁё]/.test(n)?['ru','en']:langs;for(const l of ls)tuples.push('('+JSON.stringify(String(i))+' '+JSON.stringify(n)+'@'+l+')')}}
 const query='SELECT DISTINCT ?k ?film WHERE { hint:Query hint:optimizer "None". VALUES (?k ?name) { '+tuples.join(' ')+' } { ?film rdfs:label ?name. } UNION { ?film skos:altLabel ?name. } UNION { ?film wdt:P1476 ?name. } ?film wdt:P31 ?type. VALUES ?type { wd:Q11424 wd:Q5398426 } } LIMIT 500';
 const u=new URL('https://query.wikidata.org/sparql');u.searchParams.set('format','json');u.searchParams.set('query',query);if(u.href.length>14000)throw Error('Query too large');
 const r=await fetchBounded(u.href,fetcher,signal,1024*1024,'application/sparql-results+json',metrics),bindings=JSON.parse(r.body).results?.bindings;if(!Array.isArray(bindings)||bindings.length>=500)throw Error('Incomplete mapping');
 const byKey=new Map();for(const b of bindings){const k=b.k?.value,q=String(b.film?.value||'').match(/^https?:\/\/www\.wikidata\.org\/entity\/(Q[1-9]\d*)$/)?.[1];if(/^\d+$/.test(k||'')&&Number(k)<queue.length&&q){if(!byKey.has(k))byKey.set(k,new Set());byKey.get(k).add(q)}}
 const ids=[...new Set([...byKey.values()].flatMap(x=>[...x]))];if(ids.length>160)throw Error('Too many candidates');
 const entities={};for(let i=0;i<ids.length;i+=40){const url=new URL('https://www.wikidata.org/w/api.php');for(const [k,v] of Object.entries({action:'wbgetentities',ids:ids.slice(i,i+40).join('|'),props:'claims|labels|aliases',languages:langs.join('|'),format:'json'}))url.searchParams.set(k,v);
 const res=await fetchBounded(url.href,fetcher,signal,8*1024*1024,'application/json',metrics),e=JSON.parse(res.body).entities;if(!e||ids.slice(i,i+40).some(q=>!e[q]||e[q].missing!==undefined))throw Error('Incomplete entities');Object.assign(entities,e)}
 for(let i=0;i<queue.length;i++){const x=queue[i],qs=[...(byKey.get(String(i))||[])],v=choose(x,qs.map(q=>entities[q]));staged.push({x,...v});}
 out.checked=queue.length;out.status='updated';
 }catch(e){out.status='source-unavailable';out.error=/^HTTP \d+$/.test(e.message)?e.message:String(e.message||'Source unavailable').slice(0,120);if(e.httpStatus===429){const raw=e.retryAfter||'',until=/^\d+$/.test(raw)?ms+Number(raw)*1000:Date.parse(raw);c.retryAfter=new Date(Math.max(ms+1800000,Number.isFinite(until)&&until<=8640000000000000?until:0)).toISOString();save(g,{...read(g),keylessRetryAfter:c.retryAfter})}for(const x of queue)attempts[key(x)]={at:stamp,status:'source-unavailable'};c.identityAttempts=attempts;save(f,c);out.requests=metrics.requests;return out}
 }
 if(!alive())return out;
 // A source ID already present or claimed by multiple cards is never reassigned.
 const s=db.load(),applied=[];
 for(const a of staged){const x=s.items.find(x=>x.id===a.x.id),m=a.match;let reason=a.reason;
 if(m&&(!x||imdbId(x.imdbId)||key(x)!==key(a.x)||s.items.some(y=>y.id!==x.id&&(y.imdbId===m.imdbId||y.wikidataId===m.qid))||staged.some(b=>b!==a&&b.match&&(b.match.imdbId===m.imdbId||b.match.qid===m.qid))))reason='duplicate-or-changed';
 if(!m||reason){if(reason==='ambiguous'||reason==='duplicate-or-changed')out.conflicts++;attempts[key(a.x)]={at:stamp,status:reason||'no-match'};out.rows.push({title:a.x.title,status:reason||'no-match'});continue}
 const prov={provider:'Wikidata',url:'https://www.wikidata.org/wiki/'+m.qid,checkedAt:stamp,match:'exact title, type, first release year'};
 x.imdbId=m.imdbId;x.wikidataId=m.qid;x.factsProvenance={...x.factsProvenance,imdbId:prov,wikidataId:prov};if(!x.localizedTitle&&m.localized){x.localizedTitle=m.localized;x.factsProvenance.localizedTitle=prov;out.localized++}
 if(x.identityStatus!=='title-matched')x.identityStatus='title-matched';
 attempts[key(a.x)]={at:stamp,status:'matched'};applied.push(x);out.identified++;out.rows.push({title:x.title,localizedTitle:x.localizedTitle||null,imdbId:x.imdbId,qid:x.wikidataId,status:'matched'});
 }
 // Only fill missing scores, from the official cached IMDb dataset, never KP.
 const rateTargets=s.items.filter(x=>linked.has(x.id)&&imdbId(x.imdbId)&&x.imdb==null&&!x.migrationConflicts?.imdb);
 let rr=null;if(rateTargets.length){try{const st=fs.statSync(dataset);if(st.isFile()&&ms-st.mtimeMs>=-60000&&ms-st.mtimeMs<DAY)rr=await ratings(dataset,rateTargets.map(x=>x.imdbId))}catch{}}
 const rated=new Set();if(rr){for(const x of rateTargets){const r=rr.matches[x.imdbId];if(!r)continue;x.imdb=r.rating;x.imdbVotes=r.votes;x.imdbRatingProvenance={provider:rr.provider,url:'https://datasets.imdbws.com/title.ratings.tsv.gz',checkedAt:rr.importedAt,fileModifiedAt:rr.fileModifiedAt};rated.add(x.id);out.ratings++}}
 if(!alive())return out;
 out.updated=new Set([...applied.map(x=>x.id),...rated]).size;if(out.updated){db.save(s,s.revision);out.changed=true;out.status='updated'}
 for(const row of out.rows){if(row.imdbId){const x=s.items.find(x=>x.imdbId===row.imdbId);row.imdb=x?.imdb??null;row.votes=x?.imdbVotes??null}}
 if(queue.length){c.identityAttempts=Object.fromEntries(Object.entries(attempts).sort((a,b)=>Date.parse(b[1].at)-Date.parse(a[1].at)).slice(0,200));save(f,c)}
 out.requests=metrics.requests;out.remaining=missing.length-out.identified;return out;
}
module.exports={identifyLocal,choose};
