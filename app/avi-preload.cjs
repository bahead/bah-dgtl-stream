'use strict';const {contextBridge,ipcRenderer}=require('electron');
const call=(action,payload)=>{const r=ipcRenderer.sendSync('catalog:local',action,payload);if(!r?.ok)throw Error(r?.error||'Catalog unavailable');return r.value};
const invoke=async(channel,action,payload)=>{const r=await ipcRenderer.invoke(channel,action,payload);if(!r?.ok)throw Error(r?.error||'Unavailable');return r.value};
const posterPromiseCache=new Map();
const readPosterCached=id=>{if(!id)return Promise.resolve(null);if(posterPromiseCache.has(id))return posterPromiseCache.get(id);const p=invoke('metadata:local','readPoster',id).then(res=>{if(!res)posterPromiseCache.delete(id);return res}).catch(err=>{posterPromiseCache.delete(id);throw err});posterPromiseCache.set(id,p);return p};
contextBridge.exposeInMainWorld('streamCatalogBridge',{initialize:p=>call('initialize',p),load:()=>call('load'),revision:()=>call('revision'),save:(s,revision)=>call('save',{s,revision}),saveText:(text,revision)=>call('saveText',{text,revision}),patchItem:(id,patch)=>invoke('catalog:patchItem',{id,patch}),restore:id=>call('restore',id),importRatings:ids=>invoke('metadata:local','ratings',ids),choosePoster:()=>invoke('metadata:local','poster'),readPoster:readPosterCached,refresh:()=>invoke('catalog:refresh','refresh')});
contextBridge.exposeInMainWorld('streamTv',{open:(id,bounds)=>invoke('tv:local','open',{id,bounds}),bounds:b=>invoke('tv:local','bounds',b),close:()=>invoke('tv:local','close'),mute:on=>invoke('tv:local','mute',on),stream:u=>invoke('tv:local','stream',u),playlist:u=>invoke('tv:local','playlist',u),onClose:fn=>ipcRenderer.on('tv:close',()=>fn()),onFail:fn=>ipcRenderer.on('tv:fail',()=>fn())});
contextBridge.exposeInMainWorld('streamSync',{status:()=>invoke('sync:local','status'),code:()=>invoke('sync:local','code'),join:c=>invoke('sync:local','join',c),run:()=>invoke('sync:local','run'),wipe:()=>invoke('sync:local','wipe'),onChange:fn=>ipcRenderer.on('sync:changed',()=>fn())});
contextBridge.exposeInMainWorld('streamTmdb',{status:()=>invoke('tmdb:local','status'),save:t=>invoke('tmdb:local','save',t),test:()=>invoke('tmdb:local','test'),fill:()=>invoke('tmdb:local','fill')});
contextBridge.exposeInMainWorld('streamMedia',{list:()=>invoke('media:local','list'),attach:itemId=>invoke('media:local','attach',itemId),detach:id=>invoke('media:local','detach',id),reveal:id=>invoke('media:local','reveal',id),trash:id=>invoke('media:local','trash',id),progress:(id,position,duration,ended,revision)=>invoke('media:local','progress',{id,position,duration,ended,revision})});
contextBridge.exposeInMainWorld('streamLookup',{search:query=>invoke('catalog:lookup','search',query),add:candidate=>invoke('catalog:lookup','add',candidate),people:query=>invoke('catalog:lookup','people',query),personFilms:name=>invoke('catalog:lookup','personFilms',name),familyPicks:()=>invoke('catalog:lookup','familyPicks'),goldPicks:()=>invoke('catalog:lookup','goldPicks'),media:id=>invoke('catalog:lookup','media',id),route:()=>invoke('catalog:lookup','route'),trailer:q=>invoke('catalog:lookup','trailer',q),discoverPerson:(name,role)=>invoke('catalog:lookup','discoverPerson',{name,role}),personCard:name=>invoke('catalog:lookup','personCard',name),details:q=>invoke('catalog:lookup','details',q),onPart:fn=>{ipcRenderer.on('film:part',(_e,m)=>fn(m))},onNet:fn=>{ipcRenderer.on('net:state',(_e,m)=>fn(m))},episodeCrew:id=>invoke('catalog:lookup','episodeCrew',id)});
contextBridge.exposeInMainWorld('streamShare',{status:()=>invoke('share:local','status'),start:()=>invoke('share:local','start'),stop:()=>invoke('share:local','stop'),rotate:()=>invoke('share:local','rotate'),open:()=>invoke('share:local','open')});

contextBridge.exposeInMainWorld('streamBudget',{status:()=>invoke('budget:local','status'),configure:p=>invoke('budget:local','configure',p),reconcile:n=>invoke('budget:local','reconcile',n),newCycle:n=>invoke('budget:local','newCycle',n)});

contextBridge.exposeInMainWorld('streamCodecs',{inspect:id=>invoke('codec:local','inspect',id),audio:async(id,index)=>{const r=await ipcRenderer.invoke('codec:local','audio',id,index);if(!r?.ok)throw Error(r?.error||'Audio unavailable');return r.value},subtitle:async(id,index)=>{const r=await ipcRenderer.invoke('codec:local','subtitle',id,index);if(!r?.ok)throw Error(r?.error||'Subtitle unavailable');return r.value},vlc:id=>invoke('codec:local','vlc',id)});


contextBridge.exposeInMainWorld('streamWindow',{
 fullscreen:target=>invoke('window:local','fullscreen',target),
 state:()=>invoke('window:local','state'),
 minimize:()=>invoke('window:local','minimize'),
 toggleMaximize:()=>invoke('window:local','toggleMaximize'),
 close:()=>invoke('window:local','close'),
 onFullscreen:fn=>{const listener=(_e,value)=>fn(value);ipcRenderer.on('window:fullscreen',listener);return ()=>ipcRenderer.removeListener('window:fullscreen',listener)},
 onMaximized:fn=>{const listener=(_e,value)=>fn(value);ipcRenderer.on('window:maximized',listener);return ()=>ipcRenderer.removeListener('window:maximized',listener)}
});

contextBridge.exposeInMainWorld('streamProviders',{search:(id,query)=>invoke('provider:local','search',{id,query}),apply:(id,token)=>invoke('provider:local','apply',{id,token})});



contextBridge.exposeInMainWorld('streamRoute',{inspect:()=>invoke('route:local','inspect'),local:()=>invoke('route:local','inspect')});


contextBridge.exposeInMainWorld('streamPoster',{acquire:id=>invoke('poster:acquire',id)});

contextBridge.exposeInMainWorld('streamLocalCollection',{importFolders:()=>invoke('collection:local','folders'),frames:()=>invoke('collection:local','frames')});

contextBridge.exposeInMainWorld('streamAvi',{start:(id,position)=>invoke('avi:local','start',{id,position}),pull:token=>invoke('avi:local','pull',token),stop:token=>invoke('avi:local','stop',token)});


contextBridge.exposeInMainWorld('streamKinopoisk',{
 status:()=>invoke('kp:local','status'),
 save:payload=>invoke('kp:local','save',payload),
 test:()=>invoke('kp:local','test'),
 enrich:()=>invoke('kp:local','enrich')
});

contextBridge.exposeInMainWorld('streamSources',{
 stills:payload=>invoke('sources:local','stills',payload),
 seasons:payload=>invoke('sources:local','seasons',payload)
});

contextBridge.exposeInMainWorld('streamNotifications',{
 list:()=>invoke('notifications:local','list'),
 markRead:id=>invoke('notifications:local','markRead',id),
 clear:()=>invoke('notifications:local','clear')
});
