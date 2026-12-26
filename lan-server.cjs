'use strict';
const http=require('node:http'),fs=require('node:fs'),crypto=require('node:crypto');const {parseRange}=require('./media-library.cjs');
const key=()=>crypto.randomBytes(24).toString('base64url');const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
function create({catalog,media,html,client,css}){
 let server=null,pending=false,port=0,pair=null,sessionToken=null,failures=0,lockedUntil=0;const sockets=new Set();
 const origin=()=> 'http://127.0.0.1:'+port;
 const allowed=()=>{const ids=new Map((catalog()?.items||[]).map(x=>[x.id,x.title]));return media.list().filter(x=>ids.has(x.item_id)&&x.available).map(x=>({id:x.id,title:ids.get(x.item_id),label:x.label,position:x.position,duration:x.duration,completed:x.completed,revision:x.progress_rev}))};
 function send(res,status,body='',type='text/plain; charset=utf-8',headers={}){res.writeHead(status,{'Content-Type':type,...headers});res.end(body)}
 function authorized(req){const cookie=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('stream_session='));return !!sessionToken&&equal(cookie?.slice('stream_session='.length),sessionToken)}
 async function handler(req,res){
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; media-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  if(req.headers.host!=='127.0.0.1:'+port||req.socket.remoteAddress!=='127.0.0.1')return send(res,403);
  const route=req.url;if(!route||route.length>200)return send(res,400);
  if(req.method==='GET'&&route==='/')return send(res,200,html,'text/html; charset=utf-8');
  if(req.method==='GET'&&route==='/client.js')return send(res,200,client,'text/javascript; charset=utf-8');
  if(req.method==='GET'&&route==='/client.css')return send(res,200,css,'text/css; charset=utf-8');
  if(req.method==='POST'&&route==='/pair'){
   if(req.headers.origin!==origin())return send(res,403);
   if(Date.now()<lockedUntil)return send(res,429,'Try again later');
   if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return send(res,415);
   let body='';for await(const chunk of req){body+=chunk.toString();if(body.length>512){send(res,413);return}}
   let token;try{token=JSON.parse(body).key}catch{return send(res,400)}
   if(!equal(token,pair)){if(++failures>=5){lockedUntil=Date.now()+30000;failures=0}return send(res,401,'Invalid code')}
   failures=0;sessionToken=key();return send(res,200,'{}','application/json',{'Set-Cookie':'stream_session='+sessionToken+'; HttpOnly; SameSite=Strict; Path=/'});
  }
  if(!authorized(req))return send(res,401,'Pair first');
  if(req.method==='GET'&&route==='/api/library')return send(res,200,JSON.stringify(allowed()),'application/json; charset=utf-8');
  if(req.method==='POST'&&route==='/api/progress'){
   if(req.headers.origin!==origin())return send(res,403);
   if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return send(res,415);
   let body='';for await(const chunk of req){body+=chunk.toString();if(Buffer.byteLength(body)>1024)return send(res,413)}
   if(!authorized(req))return send(res,401);
   let p;try{p=JSON.parse(body)}catch{return send(res,400)}
   if(!p||typeof p.id!=='string'||!Number.isSafeInteger(p.revision)||p.revision<0||!Number.isFinite(p.position)||!Number.isFinite(p.duration)||p.duration<=0||p.duration>604800||p.position<0||p.position>p.duration+1||typeof p.ended!=='boolean'||(p.ended&&p.position<p.duration-1))return send(res,400);
   if(!allowed().some(x=>x.id===p.id))return send(res,404);
   try{const r=media.progress(p.id,p.position,p.duration,p.ended,p.revision);return send(res,200,JSON.stringify({revision:r.progress_rev,position:r.position,duration:r.duration,completed:r.completed}),'application/json')}
   catch(e){if(e.code==='PROGRESS_CONFLICT')return send(res,409,'Playback conflict');return send(res,400,'Invalid progress')}
  }
  const match=/^\/media\/([a-f0-9-]{36})$/.exec(route);
  if(match&&['GET','HEAD'].includes(req.method)){
   if(!allowed().some(x=>x.id===match[1]))return send(res,404);
   const r=media.resolve(match[1]);if(!r)return send(res,404);
   const range=parseRange(req.headers.range,r.bytes);if(range===false)return send(res,416,'','text/plain',{'Content-Range':'bytes */'+r.bytes});
   const h={'Content-Type':r.type,'Accept-Ranges':'bytes','Content-Length':String(range?range.end-range.start+1:r.bytes)};if(range)h['Content-Range']='bytes '+range.start+'-'+range.end+'/'+r.bytes;
   res.writeHead(range?206:200,h);if(req.method==='HEAD')return res.end();
   const stream=fs.createReadStream(r.file,range||{});stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);return
  }
  return send(res,404);
 }
 return {status(){return {running:!!server&&!pending,url:server&&!pending?origin():null,key:server&&!pending?pair:null,mode:'loopback',lanEnabled:false}},async start(){if(pending)throw Error('Server starting');if(server)return this.status();pending=true;pair=key();sessionToken=null;failures=0;lockedUntil=0;const s=http.createServer((req,res)=>handler(req,res).catch(()=>{if(!res.headersSent)send(res,500);else res.destroy()}));s.maxConnections=12;s.requestTimeout=15000;s.headersTimeout=10000;s.keepAliveTimeout=3000;s.on('connection',socket=>{sockets.add(socket);socket.on('close',()=>sockets.delete(socket))});server=s;try{await new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',()=>{s.removeListener('error',reject);resolve()})});port=s.address().port;pending=false;return this.status()}catch(e){server=null;pending=false;pair=null;throw e}},async stop(){if(pending)throw Error('Server starting');const s=server;server=null;pair=null;sessionToken=null;if(s){const done=new Promise(resolve=>s.close(resolve));for(const socket of sockets)socket.destroy();await done}port=0;return this.status()},rotate(){if(!server||pending)throw Error('Server not running');pair=key();sessionToken=null;failures=0;lockedUntil=0;for(const socket of sockets)socket.destroy();return this.status()}}
}
module.exports={create};