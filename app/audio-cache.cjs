'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto'),{execFile}=require('node:child_process'),{promisify}=require('node:util');const exec=promisify(execFile);const {inspect}=require('./codec-tools.cjs');
const ffmpeg=process.platform==='win32'?path.join(process.env.LOCALAPPDATA||'','Microsoft','WinGet','Links','ffmpeg.exe'):(['/opt/homebrew/bin/ffmpeg','/usr/local/bin/ffmpeg','/usr/bin/ffmpeg'].find(p=>fs.existsSync(p))||'ffmpeg');
const GB=1e9;
function create(root,{maxBytes=8*GB,reserveBytes=2*GB}={}){
 const dir=fs.mkdtempSync(path.join(root,'audio-session-'));const entries=new Map();let busy=false,closed=false;
 function used(){return [...entries.values()].reduce((n,x)=>n+x.bytes,0)}
 async function prepare(id,file,index){
 if(closed||busy)throw Error('Подготовка дорожки уже выполняется или завершена');if(!Number.isSafeInteger(index)||index<0||index>10000)throw Error('Некорректная дорожка');
 if(!path.isAbsolute(file)||file.startsWith('\\\\'))throw Error('Только локальные файлы');const st=fs.statSync(file);if(!st.isFile())throw Error('Файл недоступен');
 const existing=[...entries.values()].find(x=>x.id===id&&x.index===index&&x.source===file&&x.mtime===st.mtimeMs&&x.sourceSize===st.size);if(existing)return {token:existing.token,index,bytes:existing.bytes};
 busy=true;let out;try{
 const info=await inspect(file),audio=info.tracks.find(t=>t.type==='audio'&&t.index===index),video=info.tracks.find(t=>t.type==='video');
 if(!audio||!video||!info.duration)throw Error('Дорожка или длительность не определена');
 const stat=fs.statfsSync(dir,{bigint:true}),free=Number(stat.bavail*stat.bsize);const cap=Math.floor(Math.min(maxBytes-used(),free-reserveBytes));
 const estimate=st.size+Math.ceil(info.duration*64000)+10_000_000;if(cap<estimate)throw Error('Недостаточно места или исчерпан лимит временных копий (8 ГБ на сеанс)');
 const token=randomUUID();out=path.join(dir,token+'.mkv');
 await exec(ffmpeg,['-nostdin','-v','error','-protocol_whitelist','file,pipe','-i',file,'-map','0:'+video.index,'-map','0:'+index,'-map_metadata','-1','-map_chapters','-1','-c:v','copy','-c:a','aac','-b:a','192k','-fs',String(cap),'-n',out],{windowsHide:true,timeout:180000,maxBuffer:1024*1024});
 const bytes=fs.statSync(out).size,check=await inspect(out),after=fs.statSync(file);
 if(after.size!==st.size||after.mtimeMs!==st.mtimeMs||!bytes||bytes>cap||!check.duration||Math.abs(check.duration-info.duration)>1||check.tracks.filter(t=>t.type==='audio').length!==1||!check.tracks.some(t=>t.type==='video'&&t.codec===video.codec))throw Error('Временная копия не прошла проверку');
 if(closed)throw Error('Сеанс закрыт');
 entries.set(token,{token,id,index,file:out,bytes,source:file,mtime:st.mtimeMs,sourceSize:st.size});out=null;return {token,index,bytes}
 }finally{busy=false;if(out)try{fs.unlinkSync(out)}catch{}if(closed)try{fs.rmSync(dir,{recursive:true,force:true})}catch{}}
 }
 function resolve(token){const e=entries.get(token);if(!e)return null;try{const s=fs.statSync(e.source);if(s.size!==e.sourceSize||s.mtimeMs!==e.mtime||fs.statSync(e.file).size!==e.bytes)return null;return {id:e.id,file:e.file,bytes:e.bytes,type:'video/x-matroska'}}catch{return null}}
 function close(){closed=true;entries.clear();if(!busy)try{fs.rmSync(dir,{recursive:true,force:true})}catch{}}
 return {prepare,resolve,close,dir,used};
}
module.exports={create};