'use strict';
const {app,BrowserWindow,shell,session,ipcMain,protocol,Tray,Menu,Notification}=require('electron');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {pathToFileURL}=require('node:url');const {open}=require('./catalog-db.cjs');const {ratings,imdbId}=require('./metadata.cjs');const {dialog,nativeImage}=require('electron');const {randomUUID}=require('crypto');
const {open:openMedia,parseRange}=require('./media-library.cjs');const {Readable}=require('node:stream');protocol.registerSchemesAsPrivileged([{scheme:'bah-media',privileges:{standard:true,secure:true,stream:true,supportFetchAPI:true,corsEnabled:true}}]);const smoke=process.argv.includes('--smoke'),enduranceCheck=process.argv.includes('--endurance-check'),longCheck=process.argv.includes('--long-stream-check'),httpCheck=process.argv.includes('--http-check'),streamCheck=process.argv.includes('--stream-check')||longCheck||enduranceCheck||httpCheck,localPlayCheck=process.argv.includes('--local-play-check'),posterCheck=process.argv.includes('--poster-ui-check'),preview=process.argv.includes('--preview')||streamCheck||posterCheck||localPlayCheck,fullQA=process.argv.includes('--fullscreen-check');app.setName('BAH.DGTL STREAM');if(typeof app.setAppUserModelId==='function')app.setAppUserModelId('ru.bah.stream');
const argVal=p=>process.argv.find(a=>a.startsWith(p))?.slice(p.length);
const visualQA=process.argv.includes('--visual-qa'),watchE2E=process.argv.includes('--watch-e2e'),cacheOnly=process.argv.includes('--cache-only')||visualQA,showVisible=process.argv.includes('--show-visible');const combinedQA=process.argv.includes('--combined-view-qa');const cliProfile=argVal('--profile=');const profile=cliProfile?path.resolve(cliProfile):(process.env.BAH_STREAM_PROFILE?path.resolve(process.env.BAH_STREAM_PROFILE):(fullQA?fs.mkdtempSync(path.join(os.tmpdir(),'BAH-STREAM-FULLSCREEN-QA-')):preview?fs.mkdtempSync(path.join(os.tmpdir(),'BAH-STREAM-PREVIEW-')):smoke?fs.mkdtempSync(path.join(os.tmpdir(),'BAH-STREAM-QA46-')):(combinedQA?path.join(__dirname,'qa-combined-profile'):path.join(app.getPath('appData'),'BAH-STREAM'))));const winPos=(()=>{const raw=argVal('--pos=')||process.env.BAH_STREAM_WIN_POS||'';const m=raw.match(/^(-?\d+),(-?\d+)$/);return m?{x:Number(m[1]),y:Number(m[2])}:{}})();const winSize=(()=>{const raw=argVal('--size=')||'';const m=raw.match(/^(\d+),(\d+)$/);return m?{width:Number(m[1]),height:Number(m[2])}:{}})();
app.setPath('userData',profile);
if(!smoke&&!preview&&!fullQA&&!visualQA&&!watchE2E&&!app.requestSingleInstanceLock()){app.quit()}else{
let db,win,media,share,budget,audioCache,avi;
app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus()}});
app.whenReady().then(async()=>{
 try{
 fs.mkdirSync(profile,{recursive:true});db=open(path.join(profile,'catalog.sqlite'));media=openMedia(path.join(profile,'media.sqlite'));budget=require('./traffic-budget.cjs').open(path.join(profile,'traffic.sqlite'));
 audioCache=require('./audio-cache.cjs').create(profile);const index=path.join(__dirname,'index.html'),indexURL=pathToFileURL(index).href;
 const resolveIconPath=n=>{const p=path.join(__dirname,n);const u=p.includes('app.asar')?p.replace('app.asar','app.asar.unpacked'):p;return fs.existsSync(u)?u:p};
 const iconFile=resolveIconPath(process.platform==='darwin'?'stream-icon.png':'stream.ico');const appIconImg=nativeImage.createFromPath(iconFile);const winIcon=process.platform==='win32'?iconFile:(appIconImg.isEmpty()?iconFile:appIconImg);win=new BrowserWindow({width:1240,height:850,...winSize,...winPos,minWidth:760,minHeight:520,show:false,frame:false,transparent:true,backgroundColor:'#00000000',hasShadow:false,resizable:true,maximizable:true,icon:winIcon,autoHideMenuBar:true,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,offscreen:combinedQA||visualQA||watchE2E,preload:path.join(__dirname,'avi-preload.cjs')}});if(typeof win.setIcon==='function')win.setIcon(winIcon);
 // Окно прозрачное: Windows не отдаёт ему «развёрнуто», поэтому прежний размер помним сами.
 let backTo=null,fillAt=0,beforeFull=null;
 // Прозрачное окно врёт и про полный экран: размер до него храним сами и возвращаем сами
 const nap=(ms)=>new Promise(z=>setTimeout(z,ms));
 const isFull=()=>!!beforeFull||win.isFullScreen();
 const setFull=async(on)=>{
  if(on){
   const b=win.getBounds(),d=require('electron').screen.getDisplayMatching(b).bounds,fits=()=>{const c=win.getBounds();return c.width>=d.width&&c.height>=d.height};
   beforeFull=b;win.setFullScreen(true);
   for(let i=0;i<16&&!fits();i++)await nap(50);
   if(!win.isDestroyed()&&!fits())win.setBounds(d);
  }else{
   const b=beforeFull;
   if(win.isFullScreen()){win.setFullScreen(false);for(let i=0;i<20&&!win.isDestroyed()&&win.isFullScreen();i++)await nap(50)}
   beforeFull=null;
   if(b)for(const ms of [0,60]){await nap(ms);if(!win.isDestroyed())win.setBounds(b)}
  }
  if(!win.isDestroyed())win.webContents.send('window:fullscreen',isFull());
 };
 const filled=()=>!!backTo;
 const toggleFill=()=>{
  if(win.isDestroyed()||isFull()||win.isMinimized()||Date.now()-fillAt<350)return;fillAt=Date.now();
  if(backTo){const b=backTo;backTo=null;win.setBounds(b)}
  else{const b=win.getBounds();backTo=b;win.setBounds(require('electron').screen.getDisplayMatching(b).workArea)}
  win.webContents.send('window:maximized',filled());
 };
 win.on('will-resize',()=>{if(backTo){backTo=null;win.webContents.send('window:maximized',false)}});
 // Draggable regions are native non-client caption, so a DOM dblclick is not delivered.
 // Hook both WM_NCLBUTTONDBLCLK (0x00A3) on HTCAPTION (2) and WM_SYSCOMMAND SC_MAXIMIZE (0xF030)
 // so transparent frameless window always uses toggleFill() cleanly.
 if(process.platform==='win32' && typeof win.hookWindowMessage==='function'){
  win.hookWindowMessage(0x00A3,(wParam)=>{
   if(Buffer.isBuffer(wParam)&&wParam.length>=4&&wParam.readUInt32LE(0)===2)setImmediate(toggleFill);
  });
  win.hookWindowMessage(0x0112,(wParam)=>{
   if(Buffer.isBuffer(wParam)&&wParam.length>=4&&(wParam.readUInt32LE(0)&0xFFF0)===0xF030){
    setImmediate(()=>{if(!win.isDestroyed()){if(win.isMaximized())win.unmaximize();if(!filled())toggleFill();}});
   }
  });
 }
 // AVI window close: keep renderer and SQLite alive until the last position is saved.
 let closeApproved=false,closePending=false;
 win.on('close',event=>{
  if(closeApproved||win.webContents.getURL()!==indexURL)return;
  event.preventDefault();
  if(closePending)return;
  closePending=true;
  (async()=>{
   let timer,ok=false;
   try{ok=await Promise.race([
    win.webContents.executeJavaScript('window.AviPlayer?.closeWindow() ?? true'),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('AVI save timeout')),10000)})
   ])===true}
   catch(e){console.error('AVI window close:',e.message)}
   finally{clearTimeout(timer)}
   try{
    if(win.isDestroyed())return;
    if(!ok){const answer=await dialog.showMessageBox(win,{type:'warning',title:'BAH.DGTL STREAM',message:'Позиция AVI не подтверждена.',detail:'Закрыть приложение без сохранения?',buttons:['Оставить открытым','Закрыть без сохранения'],defaultId:0,cancelId:0,noLink:true});if(answer.response!==1)return}
    closeApproved=true;win.close();
   }catch(e){console.error('AVI close confirmation:',e.message)}
   finally{closePending=false}
  })();
 });
 const windowState=()=>({fullscreen:isFull(),maximized:filled(),bounds:win.getBounds()});let fullTransition=false;
 for(const event of ['enter-full-screen','leave-full-screen'])win.on(event,()=>{if(!win.isDestroyed())win.webContents.send('window:fullscreen',isFull())});
 for(const event of ['maximize','unmaximize'])win.on(event,()=>{
  if(win.isDestroyed())return;
  if(event==='maximize'&&win.isMaximized()){win.unmaximize();if(!filled())setImmediate(toggleFill);return}
  win.webContents.send('window:maximized',filled());
 });
 ipcMain.handle('window:local',async(event,action,target)=>{try{if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent)throw Error('Unauthorized window request');if(action==='state')return {ok:true,value:windowState()};if(action==='minimize'){win.minimize();return {ok:true,value:windowState()}}if(action==='toggleMaximize'){toggleFill();return {ok:true,value:windowState()}}if(action==='close'){win.close();return {ok:true,value:true}}if(action!=='fullscreen'||typeof target!=='boolean'||fullTransition)throw Error('Invalid fullscreen request');if(isFull()===target)return {ok:true,value:windowState()};fullTransition=true;try{await setFull(target);return {ok:true,value:windowState()}}finally{fullTransition=false}}catch(e){return {ok:false,error:String(e.message||e)}}});
 let loadCache=null;
 ipcMain.on('catalog:local',(event,action,payload)=>{try{
 if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent)throw Error('Unauthorized catalog request');
 if(payload&&(payload.text?.length??JSON.stringify(payload).length)>24_000_000)throw Error('Payload too large');
 // Та же ревизия — отдаём готовую строку: каталог читают на каждый клик.
 let value;if(action==='load'){const rev=db.revision();if(!loadCache||loadCache.rev!==rev)loadCache={rev,text:db.text()};value=loadCache.text}
 else if(action==='revision')value=db.revision()??0;
 else if(action==='initialize'){value=db.initialize(payload);}
 else if(action==='saveText')value=db.saveQuiet(JSON.parse(payload.text),payload.revision);
 else if(action==='save')value=db.save(payload.s,payload.revision);else if(action==='restore'){const r=db.restore(payload);if(r.from!==r.to)media.relink(r.from,r.to);value=r.item}else throw Error('Unknown action');
 event.returnValue={ok:true,value}
 }catch(e){event.returnValue={ok:false,error:String(e.message||e)}}});
 ipcMain.handle('catalog:patchItem',async(event,payload)=>{try{
  if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent)throw Error('Unauthorized catalog request');
  if(!payload||typeof payload.id!=='string'||!payload.patch||typeof payload.patch!=='object')throw Error('Invalid patch');
  return {ok:true,value:db.patchItem(payload.id,payload.patch)};
 }catch(e){return {ok:false,error:String(e.message||e)}}});
 session.defaultSession.protocol.handle('bah-media',async request=>{try{const u=new URL(request.url);if(!['GET','HEAD'].includes(request.method)||!/^\/[a-f0-9-]{36}$/.test(u.pathname))return new Response(null,{status:404});const id=u.pathname.slice(1),entry=media.get(id);if(!entry||!db.load()?.items.some(x=>x.id===entry.item_id))return new Response(null,{status:404});const original=media.resolve(id),token=u.searchParams.get('audio'),variant=token?audioCache.resolve(token):null;const r=token?(variant?.id===id&&original?variant:null):original;if(!r)return new Response(null,{status:404});const range=parseRange(request.headers.get('range'),r.bytes);if(range===false)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+r.bytes}});const h={'Content-Type':r.type,'Accept-Ranges':'bytes','Content-Length':String(range?range.end-range.start+1:r.bytes),'Cache-Control':'no-store'};if(range)h['Content-Range']='bytes '+range.start+'-'+range.end+'/'+r.bytes;return new Response(request.method==='HEAD'?null:Readable.toWeb(fs.createReadStream(r.file,range||{})),{status:range?206:200,headers:h})}catch{return new Response(null,{status:500})}});
 ipcMain.handle('media:local',async(event,action,payload)=>{try{if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent)throw Error('Unauthorized media request');let value;const ids=db;if(action==='list')value=media.list().filter(x=>ids.has(x.item_id));else if(action==='attach'){if(!ids.has(payload))throw Error('Unknown card');if(smoke&&process.env.BAH_STREAM_TEST_ATTACH==='1')return {ok:true,value:media.attach(payload,path.join(__dirname,'qa-local.webm'))};const pick=await dialog.showOpenDialog(win,{title:'Выбери локальное видео',properties:['openFile'],filters:[{name:'Video',extensions:['mp4','m4v','webm','mkv','mov','ogv','avi']}]});value=pick.canceled?null:media.attach(payload,pick.filePaths[0])}else if(action==='detach'){if(!ids.has(media.get(payload)?.item_id))throw Error('Unknown media');media.detach(payload);value=true}else if(action==='reveal'){const row=media.get(payload);if(!row||!ids.has(row.item_id))throw Error('Unknown media');const r=media.resolve(payload);if(!r)throw Error('Файл не найден на диске');shell.showItemInFolder(r.file);value=true}else if(action==='trash'){
  // Один файл или пачка: одно окно подтверждения, всё уходит в Корзину Windows.
  const rows=[...new Set([payload].flat())].slice(0,500).map(id=>{const m=media.get(id);if(!m||!ids.has(m.item_id))throw Error('Unknown media');return {id,item:m.item_id,bytes:m.bytes,r:media.resolve(id)}}).filter(x=>x.r);
  if(!rows.length)throw Error('Файл не найден на диске');
  const gb=(rows.reduce((n,x)=>n+x.bytes,0)/1e9).toFixed(1).replace('.',','),one=rows.length===1,left=new Set(db.load().items.filter(x=>!x.watched&&!x.favorite&&x.decision!=='не понравился').map(x=>x.id)),keep=[...new Set(rows.map(x=>x.item))].filter(id=>left.has(id)).length;
  const ans=await dialog.showMessageBox(win,{type:'warning',title:'Файлы в Корзину',message:one?'Переместить видеофайл в Корзину Windows?':'Переместить файлы в Корзину Windows: '+rows.length+' шт., '+gb+' ГБ?',detail:(one?rows[0].r.file+'\n'+gb+' ГБ\n\n':rows.slice(0,12).map(x=>path.basename(x.r.file)).join('\n')+(rows.length>12?'\n…и ещё '+(rows.length-12):'')+'\n\n')+'Карточки останутся в каталоге.'+(keep?' Непросмотренное добавлю в избранное'+(one?'.':': '+keep+'.'):'')+(one?'':'\nМесто освободится, когда очистишь Корзину. Если она переполнится, Windows сама сотрёт в ней самое старое.'),buttons:['Отмена','В Корзину'],defaultId:0,cancelId:0,noLink:true});
  value={trashed:0,failed:[],bytes:0};
  if(ans.response===1)for(const x of rows){try{await shell.trashItem(x.r.file);media.detach(x.id);value.trashed++;value.bytes+=x.bytes;if(left.delete(x.item))db.patchItem(x.item,{favorite:true})}catch(e){value.failed.push(path.basename(x.r.file))}}
 }else if(action==='progress'){if(!ids.has(media.get(payload?.id)?.item_id))throw Error('Unknown media');if(!Number.isSafeInteger(payload.revision)||payload.revision<0)throw Error('Invalid revision');value=media.progress(payload.id,payload.position,payload.duration,payload.ended,payload.revision)}else throw Error('Unknown action');return {ok:true,value}}catch(e){return {ok:false,error:String(e.message||e)}}});
 share=require('./lan-server.cjs').create({catalog:()=>db.load(),media:{list:()=>media.list(),resolve:id=>media.resolve(id),progress:(...args)=>media.progress(...args)},html:fs.readFileSync(path.join(__dirname,'lan-client-tv.html'),'utf8'),client:fs.readFileSync(path.join(__dirname,'lan-client-tv.js'),'utf8'),css:fs.readFileSync(path.join(__dirname,'lan-client-tv.css'),'utf8')});
 ipcMain.handle('share:local',async(event,action)=>{try{if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent)throw Error('Unauthorized share request');let value;if(action==='status')value=share.status();else if(action==='start')value=await share.start();else if(action==='stop')value=await share.stop();else if(action==='rotate')value=share.rotate();else if(action==='open'){value=share.status();if(value.running&&!smoke)await shell.openExternal(value.url)}else throw Error('Unknown share action');return {ok:true,value}}catch(e){return {ok:false,error:String(e.message||e)}}});
 const routeDiagnostics=require('./route-diagnostics.cjs').create();ipcMain.handle('route:local',async(event)=>{try{if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent)throw Error('Unauthorized route request');return {ok:true,value:{...await routeDiagnostics.inspect()}}}catch(e){return {ok:false,error:String(e.message||e)}}});
 ipcMain.handle('budget:local',async(event,action,payload)=>{try{if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent)throw Error('Unauthorized budget request');let value;if(action==='status')value=budget.status();else if(action==='configure')value=budget.configure(payload);else if(action==='reconcile')value=budget.reconcile(payload);else if(action==='newCycle')value=budget.newCycle(payload);else throw Error('Unknown budget action');return {ok:true,value}}catch(e){return {ok:false,error:String(e.message||e)}}});
 const codecs=require('./codec-tools.cjs');
 ipcMain.handle('codec:local',async(event,action,id,index)=>{try{if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent)throw Error('Unauthorized codec request');const e=media.get(id);if(!e||!db.has(e.item_id))throw Error('Unknown media');const r=media.resolve(id);if(!r)throw Error('File unavailable');let value;if(action==='inspect')value=await codecs.inspect(r.file);else if(action==='audio')value=await audioCache.prepare(id,r.file,index);else if(action==='subtitle')value=await require('./subtitle-tools.cjs').extract(r.file,index);else if(action==='vlc'){if(smoke)throw Error('VLC disabled in smoke');value=await codecs.launch(r.file,e.completed?0:e.position)}else throw Error('Unknown codec action');return {ok:true,value}}catch(e){return {ok:false,error:String(e.message||e)}}});
 const posterDir=path.join(profile,'posters');fs.mkdirSync(posterDir,{recursive:true});const posterCache=require('./poster-cache.cjs').create(posterDir,nativeImage);
 const provider=require('./metadata-provider.cjs').create({db,posterDir,nativeImage,...(smoke?{fetcher:async(url)=>{if(url.startsWith('https://api.tvmaze.com/search/shows?'))return new Response(JSON.stringify([{show:{id:99123,name:'QA Series',premiered:'2020-01-01',summary:'<p>Synthetic provider fixture.</p>',language:'English',externals:{imdb:'tt1234567'}}}]),{headers:{'content-type':'application/json'}});throw Error('QA disallows external requests')}}:{})});
 avi=require('./avi-stream.cjs').create();ipcMain.handle('avi:local',async(event,action,payload)=>{try{if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent)throw Error('Unauthorized AVI request');let value;if(action==='start'){const row=media.get(payload?.id),r=media.resolve(payload?.id);if(!row||!r||!db.has(row.item_id))throw Error('File unavailable');value=await avi.start(row.id,r.file,payload.position)}else if(action==='pull')value=await avi.pull(payload);else if(action==='stop')value=await avi.stop(payload);else throw Error('Unknown AVI action');return {ok:true,value}}catch(e){return {ok:false,error:String(e.message||e)}}});
 const localImport=require('./local-import.cjs'),collection=require('./local-collection.cjs');let collectionBusy=false;ipcMain.handle('collection:local',async(event,action)=>{try{if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent||collectionBusy)throw Error('Unauthorized or busy');collectionBusy=true;try{let value=null;if(action==='folders'){const pick=await dialog.showOpenDialog(win,{title:'Выбери папки с фильмами',properties:['openDirectory','multiSelections']});if(!pick.canceled){const plan=localImport.scan(pick.filePaths);const confirm=await dialog.showMessageBox(win,{type:'question',buttons:['Импортировать','Отмена'],defaultId:1,cancelId:1,title:'Импорт кино',message:'Найдено '+plan.rows.length+' кандидатов. Добавить ссылки на файлы без копирования?',detail:'Проверяются файлы с признаками кинорелиза в выбранных папках и подходящих вложенных папках. Названия предварительные.'});if(confirm.response===0){collection.backup(profile);value=localImport.importRows({db,media,rows:plan.rows});collection.enrich(db)}}}else if(action==='frames')value=await collection.frames({db,media,posterDir});else throw Error('Unknown action');return {ok:true,value}}finally{collectionBusy=false}}catch(e){return {ok:false,error:String(e.message||e)}}});
 const posterAcquire=require('./poster-acquire.cjs').create({db,posterDir,nativeImage,fetcher:posterCheck?async()=>{const b=nativeImage.createFromBitmap(Buffer.alloc(240*360*4,220),{width:240,height:360}).toJPEG(82);return new Response(b,{headers:{'content-type':'image/jpeg'}})}:(u,o)=>require('electron').net.fetch(u,o)});ipcMain.handle('poster:acquire',async(event,id)=>{try{if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent)throw Error('Unauthorized poster request');return {ok:true,value:await posterAcquire.acquire(id)}}catch(e){return {ok:false,error:String(e.message||e)}}});
 ipcMain.handle('provider:local',async(event,action,payload)=>{try{if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent)throw Error('Unauthorized provider request');if(!payload||typeof payload.id!=='string')throw Error('Invalid request');let value;if(action==='search')value=await provider.search(payload.id,payload.query);else if(action==='apply')value=await provider.apply(payload.id,payload.token);else throw Error('Unknown provider action');return {ok:true,value}}catch(e){return {ok:false,error:String(e.message||e)}}});
 ipcMain.handle('metadata:local',async(event,action,payload)=>{try{
 if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent)throw Error('Unauthorized metadata request');
 let value=null;
 if(action==='ratings'){if(!Array.isArray(payload)||payload.length>10000||payload.some(id=>!imdbId(id)))throw Error('Invalid IMDb IDs');const pick=await dialog.showOpenDialog(win,{title:'IMDb title.ratings.tsv.gz',properties:['openFile'],filters:[{name:'IMDb ratings',extensions:['gz','tsv']}]});if(!pick.canceled)value=await ratings(pick.filePaths[0],payload);}
 else if(action==='poster'){const pick=await dialog.showOpenDialog(win,{title:'Выбери изображение, которое имеешь право использовать',properties:['openFile'],filters:[{name:'Images',extensions:['png','jpg','jpeg','webp']}]});if(!pick.canceled){const file=pick.filePaths[0];if(fs.statSync(file).size>12_000_000)throw Error('Изображение больше 12 МБ');const im=nativeImage.createFromPath(file);if(im.isEmpty())throw Error('Не удалось прочитать изображение');const size=im.getSize();if(size.width*size.height>25_000_000)throw Error('Слишком большое разрешение');const ratio=Math.min(1,360/size.width,540/size.height);const image=im.resize({width:Math.max(1,Math.round(size.width*ratio)),height:Math.max(1,Math.round(size.height*ratio))}).toJPEG(82);const id=randomUUID();fs.writeFileSync(path.join(posterDir,id+'.jpg'),image,{flag:'wx'});value={id,source:'Локальный файл',importedAt:new Date().toISOString()}}}
 else if(action==='readPoster')value=await posterCache.readAsync(payload);
 else throw Error('Unknown action');return {ok:true,value}
 }catch(e){return {ok:false,error:String(e.message||e)}}});
 let refreshJob=null,tray=null,refreshTimer=null;
 function pickTrayRecommendations(){
  try{
   const s=db.load();if(!s?.items?.length)return {topFilm:null,topSeries:null};
   const T=require('./taste.js');
   const scoreItem=x=>{
    const e=T.evaluate(x,s.tasteProfile,{filmMinimum:s.threshold??5.5,seriesMinimum:s.seriesMin??7});
    if(e.lane==='watched'||e.lane==='reject')return -1;
    const y=Number(x.year)||0,r=Math.max(x.kp||0,x.imdb||0);
    return (e.lane==='priority'?40:e.lane==='normal'?22:e.lane==='wait'&&y>=2026?24:8)+(y>=2026?40:y===2025?18:0)+(x.favorite?28:0)+e.score*4+r*8;
   };
   const bestOf=kind=>s.items.filter(x=>x.kind===kind&&!x.watched).map(x=>({x,sc:scoreItem(x)})).filter(z=>z.sc>0).sort((a,b)=>b.sc-a.sc)[0]?.x||null;
   return {topFilm:bestOf('Фильм'),topSeries:bestOf('Сериал')};
  }catch{return {topFilm:null,topSeries:null}}
 }
 function showAndOpenItem(itemId){
  if(!win||win.isDestroyed())return;
  if(win.isMinimized())win.restore();
  win.show();win.focus();
  if(itemId)win.webContents.executeJavaScript('window.StreamFilm?.open('+JSON.stringify(itemId)+')').catch(()=>{});
 }
 function refreshTrayMenu(){
  if(!tray||tray.isDestroyed())return;
  const {topFilm,topSeries}=pickTrayRecommendations();
  const fName=topFilm?(topFilm.localizedTitle||topFilm.title):'';
  const sName=topSeries?(topSeries.localizedTitle||topSeries.title):'';
  tray.setToolTip('BAH.DGTL STREAM'+(fName?' · На вечер: '+fName:''));
  const items=[];
  if(topFilm)items.push({label:'Фильм на вечер: '+fName,click:()=>showAndOpenItem(topFilm.id)});
  if(topSeries)items.push({label:'Сериал на вечер: '+sName,click:()=>showAndOpenItem(topSeries.id)});
  if(items.length)items.push({type:'separator'});
  items.push(
   {label:'Проверить новинки и сезоны',click:()=>{if(!win.isDestroyed())void runRefresh()}},
   {label:'Показать BAH.DGTL STREAM',click:()=>showAndOpenItem(null)},
   {type:'separator'},
   {label:'Выйти',click:()=>{if(win&&!win.isDestroyed())win.close()}}
  );
  tray.setContextMenu(Menu.buildFromTemplate(items));
 }
 function runRefresh(force=false){
  if(refreshJob)return refreshJob;
  refreshJob=require('./auto-refresh.cjs').startAutoRefresh({db,media,profile,posterDir,nativeImage,fetcher:(u,o)=>typeof webFetch==='function'?webFetch(u,o):require('electron').net.fetch(u,o),keyless:true,force,alive:()=>!win.isDestroyed()},async r=>{
   if(win.isDestroyed())return;
   await win.webContents.executeJavaScript("window.dispatchEvent(new Event('stream-catalog-refresh'));window.dispatchEvent(new CustomEvent('stream-auto-refresh',{detail:"+JSON.stringify(r)+"}))");
   refreshTrayMenu();
   try{
    if(tray&&Notification.isSupported()&&(r.newSeasonReadyTitles?.length||r.ruDubReadyTitles?.length)){
     const parts=[];
     if(r.newSeasonReadyTitles?.length)parts.push('Новый сезон: '+r.newSeasonReadyTitles.slice(0,2).join(', '));
     if(r.ruDubReadyTitles?.length)parts.push('РУ озвучка: '+r.ruDubReadyTitles.slice(0,2).join(', '));
     const n=new Notification({title:'BAH.DGTL STREAM',body:parts.join(' · '),icon:appIconImg.isEmpty()?undefined:appIconImg});
     n.on('click',()=>showAndOpenItem(null));
     n.show();
    }
   }catch{}
  }).finally(()=>{refreshJob=null;void runCast()});
  return refreshJob;
 }
 ipcMain.handle('catalog:refresh',async(event)=>{try{
  if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent)throw Error('Unauthorized refresh');
  if(preview||smoke||fullQA||visualQA||cacheOnly||process.argv.includes('--import-personal-library'))throw Error('Обновление источников отключено в этом режиме');
  return {ok:true,value:await runRefresh(true)};
 }catch(e){return {ok:false,error:String(e.message||e)}}});
 const kpProvider=require('./kinopoisk-provider.cjs');
 const kpCast=require('./kp-cast.cjs');let castJob=null;
 // Состав с Кинопоиска порциями по 60, пока есть дневной лимит; окно обновляется один раз в конце.
 const facts=require('./film-facts.cjs');
 const runCast=()=>castJob??=(async()=>{let total=0,r;const alive=()=>!win.isDestroyed();try{if((await facts.refreshTop250({db,profile,fetcher:(u,o)=>require('electron').net.fetch(u,o)})).changed)total++}catch{}try{total+=(await facts.refreshFacts({db,alive,fetcher:(u,o)=>require('electron').net.fetch(u,o)})).updated}catch{}do{r=await kpCast.refreshCast({db,profile,fetcher:(u,o)=>require('electron').net.fetch(u,o),alive:()=>!win.isDestroyed()});total+=r.updated}while(r.status==='kp-cast'&&r.left>0&&r.requests>0&&!win.isDestroyed());if(r.status==='no-key'){r=await kpCast.refreshLeads({db,profile,fetcher:(u,o)=>require('electron').net.fetch(u,o),alive:()=>!win.isDestroyed()});total+=r.updated}
  if(total&&!win.isDestroyed())await win.webContents.executeJavaScript("window.dispatchEvent(new Event('stream-catalog-refresh'))");return {...r,updated:total}})().catch(e=>({status:'error',error:String(e.message||e),updated:0})).finally(()=>{castJob=null});
 ipcMain.handle('tmdb:local',async(event,action,payload)=>{try{
  if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent)throw Error('Unauthorized tmdb request');
  const tm=require('./tmdb.cjs');
  if(action==='status'){const it=db.load()?.items||[];return {ok:true,value:{...tm.status(profile),total:it.length,fromTmdb:it.filter(x=>x.tmdbId).length,noPoster:it.filter(x=>!x.poster).length}}}
  if(action==='save')return {ok:true,value:tm.save(profile,payload)};
  if(preview||smoke||fullQA||visualQA||cacheOnly)throw Error('Сеть отключена в этом режиме');
  if(action==='fill'){tmdbTried.clear();return {ok:true,value:{changed:await fillBare()}}}
  if(action==='test')return {ok:true,value:await tm.test(profile,(u,o)=>require('electron').net.fetch(u,o))};
  throw Error('Unknown tmdb action');
 }catch(e){return {ok:false,error:String(e.message||e)}}});
 ipcMain.handle('kp:local',async(event,action,payload)=>{try{
  if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent)throw Error('Unauthorized kp request');
  if(action==='status')return {ok:true,value:kpProvider.status(profile)};
  if(action==='save'){const st=kpProvider.saveConfig(profile,payload||{});if(st.configured&&!(preview||smoke||fullQA||visualQA||cacheOnly))void runCast();return {ok:true,value:st}}
  if(preview||smoke||fullQA||visualQA||cacheOnly)throw Error('Сетевой запрос Кинопоиска отключён в этом режиме');
  if(action==='test')return {ok:true,value:await kpProvider.testConnection({profile,fetcher:(u,o)=>require('electron').net.fetch(u,o)})};
  if(action==='enrich'){
   const cs=await runCast();
   const en=await kpProvider.enrichCatalog({db,profile,posterDir,nativeImage,fetcher:(u,o)=>require('electron').net.fetch(u,o),alive:()=>!win.isDestroyed()});
   const ds=await kpProvider.discoverNew({db,profile,posterDir,nativeImage,fetcher:(u,o)=>require('electron').net.fetch(u,o),alive:()=>!win.isDestroyed()});
   return {ok:true,value:{updated:en.updated,posters:en.posters+ds.posters,added:ds.added,ratings:en.ratings,requests:en.requests+ds.requests,cast:cs.updated,castStatus:cs.status,castLeft:cs.left,status:en.changed||ds.changed?'kp-updated':en.status}};
  }
  throw Error('Unknown kp action');
 }catch(e){return {ok:false,error:String(e.message||e)}}});
 const kpOpen=require('./kp-open-enrichment.cjs');
 // Сведения о фильмах и людях: при сбое тот же запрос идёт другим путём
 let viaRoute=null;const webFetch=(u,o)=>(viaRoute??=route.fetchVia((a,b)=>require('electron').net.fetch(a,b)))(u,o);
 async function enrichItem(id,onItem){
  const net=webFetch,det=require('./film-details.cjs'),cur=()=>db.item(id);
  let x=cur();if(!x)throw Error('Unknown item');
  const d=await det.filmDetails({profile,kpId:Number(x.kpId||x.kinopoiskId)||null,imdbId:/^tt\d{7,9}$/.test(x.imdbId||'')?x.imdbId:null,tmdbId:Number(x.tmdbId)||null,title:x.localizedTitle||x.title,originalTitle:x.originalTitle||x.title,year:Number(x.year)||null,kind:x.kind,fetcher:net,onPart:onItem&&(p=>{const now=cur();if(now){const {detailsAt,detailsFull,...more}=det.patchFor(now,p);if(p.late)db.patchItem(id,more);onItem({...now,...more})}})});
  x=cur();if(!x)return null;
  const text=d?det.patchFor(x,d):{};if(onItem&&d)onItem({...x,...text}); // сведения показываем сразу, обложка догонит
  const patch=text,pid=x.kpId||x.kinopoiskId||patch.kpId;
  if(!x.poster&&!x.posterDismissed&&pid){const p=await kpOpen.savePoster({posterDir,nativeImage,kpId:pid,fetcher:net});if(p)patch.poster=p}
  if(!x.poster&&!x.posterDismissed&&!patch.poster&&d?.posterUrl){const p=await kpOpen.savePosterFrom({posterDir,nativeImage,url:d.posterUrl,page:d.url,source:'TMDB',fetcher:net});if(p)patch.poster=p}
  if(!Object.keys(patch).length)return {item:x,changed:false,partial:!d||!!d.partial,offline:!d};
  let r;try{r=db.patchItem(id,patch)}catch{const {year,kind,localizedTitle,...rest}=patch;r=db.patchItem(id,rest)}
  return {item:r.item,changed:Object.keys(patch).some(k=>k!=='detailsAt'),offline:!d};
 }
 // Пустые карточки (без года, обложки или актёров) дозаполняем сами, понемногу и начиная с избранного.
 const tmdbTried=new Map();let filling=null;const fillBare=()=>filling??=fillOnce().finally(()=>{filling=null});
 async function fillOnce(){
  const {cleanTitle}=require('./film-facts.cjs');for(const x of db.load()?.items||[])if(x.localizedTitle&&cleanTitle(x.localizedTitle)!==x.localizedTitle)try{db.patchItem(x.id,{localizedTitle:cleanTitle(x.localizedTitle)})}catch{}
  const hasTmdb=!!require('./tmdb.cjs').token(profile); // ключ появился — старые неполные ответы не ждём, лимита нет
  const old=x=>hasTmdb&&(!x.tmdbId||!x.poster)?!(Date.now()-(tmdbTried.get(x.id)||0)<864e5):!(Date.now()-Date.parse(x.detailsAt||0)<(x.detailsFull?7:0.5)*864e5);
  const today=new Date().toISOString().slice(0,10),waits=x=>hasTmdb&&x.favorite&&!x.watched&&(Number(x.year)>=new Date().getFullYear()||x.releaseDate>today)&&!x.digitalReleaseDate&&!(Date.now()-(tmdbTried.get(x.id)||0)<864e5); // избранное, что ещё не вышло: раз в день сверяем дату
  const bare=(db.load()?.items||[]).filter(x=>waits(x)||(x.kpId||x.kinopoiskId||x.imdbId||hasTmdb&&x.year)&&(!x.year||!x.poster||!(x.synopsis||x.description)||!x.actors||hasTmdb&&!/[а-яё]/i.test(x.title+(x.localizedTitle||'')))&&old(x)).sort((a,b)=>Number(!!b.favorite)-Number(!!a.favorite)||Number(!b.year)-Number(!a.year)).slice(0,hasTmdb?160:20);
  let n=0;for(const x of bare){if(win.isDestroyed())break;tmdbTried.set(x.id,Date.now());try{if((await enrichItem(x.id))?.changed)n++}catch{}await new Promise(r=>setTimeout(r,400))}
  if(n&&!win.isDestroyed())win.webContents.executeJavaScript("window.dispatchEvent(new Event('stream-catalog-refresh'))").catch(()=>{});
  return n;
 }
 // Каждый запуск: копия базы за день, слить двойников, убрать записи о стёртых файлах.
 if(!smoke&&!preview&&!fullQA&&!visualQA&&!cacheOnly){try{if(db.load()){db.dailyCopy(path.join(profile,'backups'));for(const m of db.mergeTwins())media.relink(m.from,m.to);media.prune()}}catch(e){console.error('Уборка базы:',e.message)}}
 if(!smoke&&!preview&&!fullQA&&!visualQA&&!cacheOnly){setTimeout(()=>void fillBare().catch(()=>{}),12000);const ft=setInterval(()=>{if(win.isDestroyed())clearInterval(ft);else void fillBare().catch(()=>{})},45*60000)}
 ipcMain.handle('catalog:lookup',async(event,action,payload)=>{try{
  if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent)throw Error('Unauthorized lookup request');
  if(preview||smoke||fullQA||visualQA||cacheOnly)return {ok:true,value:action==='search'||action==='people'?[]:{existing:false,added:false,addedCount:0}};
  if(action==='search')return {ok:true,value:await kpOpen.lookupOnline({query:String(payload||''),fetcher:webFetch})};
  if(action==='add')return {ok:true,value:await kpOpen.addLookupItem({db,posterDir,nativeImage,candidate:payload,fetcher:webFetch})};
  if(action==='people')return {ok:true,value:await kpOpen.searchPeopleOnline({query:String(payload||''),fetcher:webFetch})};
  if(action==='discoverPerson')return {ok:true,value:await kpOpen.discoverByPerson({db,posterDir,nativeImage,person:String(payload?.name||''),role:String(payload?.role||'actor'),fetcher:webFetch})};
  if(action==='personCard'){const net=webFetch,tm=require('./tmdb.cjs'),name=String(payload?.name||payload||''),en=String(payload?.en||'');const [card,alt]=await Promise.all([kpCast.personCard({db,profile,name,fetcher:net}).catch(()=>null),name.length>1?tm.personPhoto(profile,name,net).then(p=>p||(en?tm.personPhoto(profile,en,net):null)).catch(()=>null):null]);return {ok:true,value:card||alt?{...card,photoUrl:alt||card?.photoUrl||null,altPhoto:alt?card?.photoUrl||null:null}:null}}
  if(action==='goldPicks'){
   const tm=require('./tmdb.cjs'),st=db.load(),ten=x=>typeof x.userRating!=='number'?(x.decision==='не понравился'?3:0):Math.round(x.userRatingScale===10||x.userRating>5?x.userRating:x.userRating*2);
   if(!tm.token(profile)||!st)return {ok:true,value:[]};
   const seeds=st.items.map(x=>({tmdbId:Number(x.tmdbId)||null,imdbId:x.imdbId,title:x.localizedTitle||x.title,originalTitle:x.originalTitle||x.title,year:Number(x.year)||null,kind:x.kind,name:x.localizedTitle||x.title,score:ten(x)})).filter(x=>x.score).sort((p,q)=>q.score-p.score).slice(0,420);
   const rows=await tm.recommend({profile,seeds,fetcher:webFetch});
   const n=v=>String(v||'').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim(),by=new Map();for(const x of st.items.concat(st.trash.map(t=>({...t,gone:true})))){if(x.tmdbId)by.set('tm'+x.kind+x.tmdbId,x);for(const t of [x.title,x.localizedTitle,x.originalTitle])if(t)by.set(n(t)+'|'+x.year,x)}
   const out=[];for(const r of rows){const x=by.get('tm'+r.kind+r.tmdbId)||[r.title,r.original].flatMap(t=>[0,1,-1].map(d=>by.get(n(t)+'|'+(r.year+d)))).find(y=>y&&y.kind===r.kind);if(x&&(x.gone||x.watched||x.favorite||x.userRating||x.decision==='не понравился'))continue;out.push(x?{...r,id:x.id,posterId:x.poster?.id||null,imdbId:x.imdbId,imdb:x.imdb||null}:r);if(out.length>=120)break}
   return {ok:true,value:out};
  }
  if(action==='personFilms'){const quick=!!payload?.quick;payload=typeof payload==='object'?payload?.name:payload;const card=await kpCast.personCard({db,profile,name:String(payload||''),fetcher:webFetch});const r=await facts.personFilms({quick,profile,name:String(payload||''),person:{kpId:card?.kpUrl?.match(/\d+/)?.[0]||null},fetcher:webFetch});return {ok:true,value:{...r,photoUrl:card?.photoUrl||null,kpUrl:card?.kpUrl||null}}}
  if(action==='familyPicks')return {ok:true,value:await facts.familyPicks({db,profile,fetcher:webFetch})};
  if(action==='details'){
   // По номеру карточки — дописываем её в базе; без номера — просто отдаём сведения для просмотра.
   const send=v=>{if(payload?.ticket&&!win.isDestroyed())win.webContents.send('film:part',{ticket:payload.ticket,...v})};
   if(payload?.id)return {ok:true,value:await enrichItem(payload.id,item=>send({item}))};
   return {ok:true,value:await require('./film-details.cjs').filmDetails({profile,kpId:Number(payload?.kpId)||null,imdbId:/^tt\d{7,9}$/.test(payload?.imdbId||'')?payload.imdbId:null,tmdbId:Number(payload?.tmdbId)||null,title:payload?.title,originalTitle:payload?.originalTitle,year:Number(payload?.year)||null,kind:payload?.kind,fetcher:webFetch,onPart:part=>send({part})})};
  }
  if(action==='episodeCrew')return {ok:true,value:await require('./film-details.cjs').episodeCrew({profile,tvmazeId:payload,fetcher:webFetch})};
  if(action==='trailer')return {ok:true,value:await facts.rutubeTrailer({profile,title:String(payload?.title||''),year:Number(payload?.year)||null,kind:payload?.kind,fetcher:webFetch})};
  if(action==='route')return {ok:true,value:await route.check()};
  if(action==='media'){const q=typeof payload==='object'?payload||{}:{kpId:payload};if(require('./tmdb.cjs').token(profile)){const d=await require('./film-details.cjs').filmDetails({profile,kpId:Number(q.kpId)||null,imdbId:q.imdbId||null,tmdbId:Number(q.tmdbId)||null,title:q.title,originalTitle:q.originalTitle,year:Number(q.year)||null,kind:q.kind,fetcher:webFetch}).catch(()=>null);if(d?.stills?.length)return {ok:true,value:{stills:d.stills,trailer:d.trailer}}}payload=q.kpId}
  if(action==='media')return {ok:true,value:await facts.kpMedia({profile,kpId:payload,fetcher:webFetch}).catch(()=>null)};
  throw Error('Unknown lookup action');
 }catch(e){return {ok:false,error:String(e.message||e)}}});
 const extras=require('./film-extras.cjs');
 ipcMain.handle('sources:local',async(event,action,payload)=>{try{
  if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent)throw Error('Unauthorized sources request');
  const o={...(payload||{}),fetcher:(u,o)=>require('electron').net.fetch(u,o)};
  if(action==='stills')return {ok:true,value:await extras.fetchStills(o)};
  if(action==='seasons')return {ok:true,value:await extras.fetchSeriesSeasons(o)};
  throw Error('Unknown sources action');
 }catch(e){return {ok:false,error:String(e.message||e)}}});
 ipcMain.handle('notifications:local',async(event,action,payload)=>{try{
  if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent)throw Error('Unauthorized notifications request');
  const ar=require('./auto-refresh.cjs');
  if(action==='list')return {ok:true,value:ar.readNotifications(profile,db)};
  if(action==='markRead')return {ok:true,value:ar.markNotificationsRead(profile,payload||null)};
  if(action==='clear')return {ok:true,value:ar.clearNotifications(profile)};
  throw Error('Unknown notifications action');
 }catch(e){return {ok:false,error:String(e.message||e)}}});
 const tv=require('./tv-window.cjs').create({win,setFull,isFull,fetcher:(u,o)=>require('electron').net.fetch(u,o)});
 ipcMain.handle('tv:local',async(event,action,payload)=>{try{
  if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent)throw Error('Unauthorized tv request');
  if(!['open','bounds','close','mute','stream','playlist'].includes(action))throw Error('Unknown tv action');
  return {ok:true,value:await(action==='open'?tv.open(String(payload?.id),payload?.bounds):tv[action](payload))??null};
 }catch(e){return {ok:false,error:String(e.message||e)}}});
 // Общая история с телефоном: обмен идёт только после того, как владелец сам связал устройства.
 const APP='https://bahead.github.io/bah-dgtl-stream/'; // мобильная версия живёт на GitHub Pages
 const SYNC=process.env.BAH_STREAM_SYNC||'https://stream.195-10-205-24.sslip.io';
 const sync=require('./sync-desktop.cjs').create({db,media,profile,base:SYNC+'/sync',fetcher:(u,o)=>require('electron').net.fetch(u,o),onChange:()=>{if(!win.isDestroyed())win.webContents.send('sync:changed')}});
 ipcMain.handle('sync:local',async(event,action,payload)=>{try{
  if(event.sender.id!==win.webContents.id||event.senderFrame?.url!==indexURL||event.senderFrame.parent)throw Error('Unauthorized sync request');
  if(action==='status')return {ok:true,value:sync.status()};
  if((preview||smoke||fullQA||visualQA||cacheOnly)&&!process.env.BAH_STREAM_SYNC)throw Error('Сеть отключена в этом режиме');
  if(action==='code'){const o=await sync.code();return {ok:true,value:{...o,url:APP}}}
  if(action==='join')return {ok:true,value:await sync.join(String(payload||'').slice(0,40))};
  if(action==='run'){await sync.run();return {ok:true,value:sync.status()}}
  if(action==='wipe')return {ok:true,value:await sync.wipe()};
  throw Error('Unknown sync action');
 }catch(e){return {ok:false,error:String(e.message||e)}}});
 if(!smoke&&!preview&&!fullQA&&!visualQA&&!cacheOnly)sync.start();
 const route=require('./net-route.cjs').create({session:require('electron').session,target:win.webContents.session,file:path.join(profile,'net-route.json'),onState:s=>{if(!win.isDestroyed())win.webContents.send('net:state',s)}});
 if(!smoke&&!preview&&!fullQA&&!visualQA){void route.check().catch(()=>{});const rt=setInterval(()=>{if(win.isDestroyed())clearInterval(rt);else void route.check().catch(()=>{})},5*60000)}
 // YouTube не играет встроенный ролик без адреса страницы, а у окна адрес file://.
 win.webContents.session.webRequest.onBeforeSendHeaders({urls:['https://www.youtube-nocookie.com/embed/*']},(d,cb)=>cb({requestHeaders:{...d.requestHeaders,Referer:'https://www.kinopoisk.ru/'}}));
 win.webContents.setWindowOpenHandler(({url})=>{if(/^https:\/\//i.test(url)&&!smoke)shell.openExternal(url);return {action:'deny'}});
 // Само окно никуда не уходит; в рамке трейлера — только Rutube и YouTube.
 const TRAILER=/^https:\/\/(rutube\.ru\/play\/embed\/|www\.youtube-nocookie\.com\/embed\/)/;
 win.webContents.on('will-frame-navigate',e=>{if(e.isMainFrame||(e.frame?.parent===win.webContents.mainFrame&&!TRAILER.test(e.url)&&e.url!=='about:blank'))e.preventDefault()});session.defaultSession.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
 if(smoke){win.webContents.on('paint',(_e,_dirty,img)=>{if(!img.isEmpty())fs.writeFileSync(path.join(__dirname,'alpha46-qa.png'),img.toPNG())});win.webContents.setFrameRate(30)}
 if(smoke){const sample=nativeImage.createFromPath(path.join(__dirname,'stream-icon.png')).resize({width:120,height:120}).toJPEG(80);fs.writeFileSync(path.join(posterDir,'00000000-0000-4000-8000-000000000006.jpg'),sample)}if(!smoke&&!preview&&!fullQA&&!visualQA){await route.prime().catch(()=>{});win.webContents.session.webRequest.onErrorOccurred({urls:['https://*/*']},d=>{if(d.error!=='net::ERR_ABORTED')route.trouble(d.url)})}
 // Окно показываем, когда готова сама страница: картинки из сети догрузятся, при сбое VPN их ждали бы по 20 секунд.
 const drawn=new Promise(r=>win.webContents.once('dom-ready',r)),loaded=win.loadFile(index);loaded.catch(()=>{});await Promise.race([drawn,loaded]);{if(showVisible){win.setAlwaysOnTop(true);win.showInactive();win.moveTop();setTimeout(()=>{if(win&&!win.isDestroyed())win.setAlwaysOnTop(false)},450);}else if(!smoke&&!preview&&!fullQA){win.show();}if(!smoke&&!preview&&!fullQA&&!cacheOnly&&!watchE2E){try{const trayIcon=process.platform==='win32'?iconFile:(appIconImg.isEmpty()?iconFile:appIconImg);tray=new Tray(trayIcon);tray.setToolTip('BAH.DGTL STREAM');tray.on('click',()=>showAndOpenItem(null));refreshTrayMenu();}catch(e){console.error('Tray init failed:',e);}refreshTimer=setInterval(()=>{if(win&&!win.isDestroyed())void runRefresh()},6*3600000);const factsTimer=setInterval(()=>{if(win&&!win.isDestroyed())void runCast();else clearInterval(factsTimer)},30*60000);win.on('closed',()=>{if(refreshTimer){clearInterval(refreshTimer);refreshTimer=null}if(tray&&!tray.isDestroyed()){tray.destroy();tray=null}});void runRefresh();}}win.setTitle('BAH.DGTL STREAM');
 }catch(e){require('electron').dialog.showErrorBox('BAH STREAM',String(e.message||e));app.exit(1)}
});
app.on('before-quit',event=>{if(win&&!win.isDestroyed()){event.preventDefault();win.close();return}try{avi?.close();share?.stop().catch(()=>{});db?.close();media?.close();budget?.close();audioCache?.close()}catch{}});app.on('window-all-closed',()=>app.quit());
// Процесс ещё доживает внутри Electron: замок отпускаем сразу, иначе новый запуск молча не откроется.
app.on('will-quit',()=>app.releaseSingleInstanceLock())
}
