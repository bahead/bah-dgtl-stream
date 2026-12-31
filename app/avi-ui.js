/* Local AVI compatibility playback; called by the library and consumed by CinemaPlayer. */
(()=>{'use strict';
const api=window.streamAvi,v=document.getElementById('video'),p=window.CinemaPlayer;
if(!api||!p||!v)return;
let session=null,starting=false,epoch=0,checkpoint=null,stopping=null;
const sleep=n=>new Promise(r=>setTimeout(r,n));
function remember(s){
 if(s?.played&&v.readyState>=2&&Number.isFinite(v.currentTime)){
  checkpoint={row:s.row,position:Math.max(0,Math.min(s.duration,s.offset+v.currentTime)),duration:s.duration,ended:v.ended};
 }
}
async function release(s){
 if(session===s)session=null;
 v.pause();v.removeAttribute('src');v.load();URL.revokeObjectURL(s.url);
 await api.stop(s.token).catch(()=>{});
}
function stop(){
 if(stopping)return stopping;
 ++epoch;
 const s=session;
 v.pause();remember(s);
 const saved=checkpoint;checkpoint=null;
 stopping=(async()=>{
  let error=null;
  try{if(saved)await window.streamMedia.progress(saved.row.id,saved.position,saved.duration,saved.ended,saved.row.progress_rev)}
  catch(e){error=e}
  finally{if(s)await release(s)}
  if(error){p.streamError('Позиция не сохранена: '+error.message+'. Повторный выход закроет плеер без сохранения.');p.sync();return false}
  return true;
 })().finally(()=>{stopping=null});
 return stopping;
}
async function openAt(row,position,ticket,{openPlayer,autoplay=true,played=false}={}){
 let meta;
 try{
  meta=await api.start(row.id,position);
  if(ticket!==epoch||(!openPlayer&&!p.screen.open)){await api.stop(meta.token).catch(()=>{});return false}
  const ms=new MediaSource(),url=URL.createObjectURL(ms),s={...meta,row,url,played,autoplay};
  session=s;
  const item=window.streamCatalog.load()?.items.find(x=>x.id===row.item_id);
  const opened=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Тайм-аут MediaSource')),6000);ms.addEventListener('sourceopen',()=>{clearTimeout(timer);resolve()},{once:true})});
  v.src=url;
  if(openPlayer)p.openStream(stop);
  p.compatStatus({title:item?.localizedTitle||item?.title||row.label,duration:s.duration,offset:s.offset});
  await opened;
  if(session!==s||ticket!==epoch)return false;
  const sb=ms.addSourceBuffer(s.mime);
  const update=fn=>new Promise((resolve,reject)=>{let timer;const clean=()=>{clearTimeout(timer);sb.removeEventListener('updateend',done);sb.removeEventListener('error',bad);sb.removeEventListener('abort',bad)},done=()=>{clean();resolve()},bad=()=>{clean();reject(Error('Ошибка буфера AVI'))};timer=setTimeout(()=>{clean();reject(Error('Тайм-аут буфера AVI'))},6000);sb.addEventListener('updateend',done);sb.addEventListener('error',bad);sb.addEventListener('abort',bad);try{fn()}catch(e){clean();reject(e)}});
  (async()=>{try{for(;;){if(session!==s||ticket!==epoch)return;while(v.buffered.length&&v.buffered.end(v.buffered.length-1)-v.currentTime>6){await sleep(100);if(session!==s||ticket!==epoch)return}if(v.buffered.length&&v.currentTime-v.buffered.start(0)>12)await update(()=>sb.remove(0,v.currentTime-6));const chunk=await api.pull(s.token);if(session!==s||ticket!==epoch)return;if(chunk.base64)await update(()=>sb.appendBuffer(Uint8Array.from(atob(chunk.base64),c=>c.charCodeAt(0))));if(s.autoplay&&v.buffered.length&&v.buffered.end(0)>1)await v.play();if(chunk.complete){ms.endOfStream();await api.stop(s.token);return}}}catch(e){if(session===s&&ticket===epoch){p.streamError(e.message);await stop()}}})();
  return row;
 }catch(e){if(meta?.token){if(session?.token===meta.token)await release(session);else await api.stop(meta.token).catch(()=>{})}throw e}
}
async function start(row,resume){
 if(starting||stopping||session||p.screen.open)throw Error('Закрой текущий просмотр');
 starting=true;const ticket=++epoch;
 try{await window.StreamLibrary.suspend();if(ticket!==epoch)return false;return await openAt(row,resume&&!row.completed?row.position:0,ticket,{openPlayer:true,autoplay:true,played:false})}
 finally{starting=false}
}
async function seek(position){
 if(starting||stopping||!session||!Number.isFinite(position)||!p.screen.open)return false;
 starting=true;const ticket=++epoch,old=session,target=Math.max(0,Math.min(position,Math.max(0,old.duration-2))),autoplay=!v.paused,played=old.played;
 try{remember(old);await release(old);p.sync();if(ticket!==epoch||!p.screen.open)return false;return await openAt(old.row,target,ticket,{openPlayer:false,autoplay,played})}
 catch(e){if(ticket===epoch)p.streamError(e.message);throw e}
 finally{starting=false}
}
v.addEventListener('play',()=>{if(session){session.played=true;session.autoplay=false;remember(session)}});
for(const event of ['timeupdate','loadeddata'])v.addEventListener(event,()=>remember(session));
window.AviPlayer={start,stop,seek,closeWindow:()=>starting||session||checkpoint||stopping?stop():true,status:()=>session?{playing:!v.paused,played:session.played,time:v.currentTime,offset:session.offset,duration:session.duration,error:v.error?.message||null}:null};
})();
