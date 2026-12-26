'use strict';const {contextBridge,ipcRenderer}=require('electron');
const call=(action,payload)=>{const r=ipcRenderer.sendSync('catalog:local',action,payload);if(!r?.ok)throw Error(r?.error||'Catalog unavailable');return r.value};
const invoke=async(channel,action,payload)=>{const r=await ipcRenderer.invoke(channel,action,payload);if(!r?.ok)throw Error(r?.error||'Unavailable');return r.value};
contextBridge.exposeInMainWorld('streamCatalog',{initialize:p=>call('initialize',p),load:()=>call('load'),save:(s,revision)=>call('save',{s,revision}),importRatings:ids=>invoke('metadata:local','ratings',ids),choosePoster:()=>invoke('metadata:local','poster'),readPoster:id=>invoke('metadata:local','readPoster',id)});
contextBridge.exposeInMainWorld('streamMedia',{list:()=>invoke('media:local','list'),attach:itemId=>invoke('media:local','attach',itemId),detach:id=>invoke('media:local','detach',id),progress:(id,position,duration,ended,revision)=>invoke('media:local','progress',{id,position,duration,ended,revision})});
contextBridge.exposeInMainWorld('streamShare',{status:()=>invoke('share:local','status'),start:()=>invoke('share:local','start'),stop:()=>invoke('share:local','stop'),rotate:()=>invoke('share:local','rotate'),open:()=>invoke('share:local','open')});

contextBridge.exposeInMainWorld('streamBudget',{status:()=>invoke('budget:local','status'),configure:p=>invoke('budget:local','configure',p),reconcile:n=>invoke('budget:local','reconcile',n),newCycle:n=>invoke('budget:local','newCycle',n)});

contextBridge.exposeInMainWorld('streamCodecs',{inspect:id=>invoke('codec:local','inspect',id),audio:async(id,index)=>{const r=await ipcRenderer.invoke('codec:local','audio',id,index);if(!r?.ok)throw Error(r?.error||'Audio unavailable');return r.value},subtitle:async(id,index)=>{const r=await ipcRenderer.invoke('codec:local','subtitle',id,index);if(!r?.ok)throw Error(r?.error||'Subtitle unavailable');return r.value},vlc:id=>invoke('codec:local','vlc',id)});

contextBridge.exposeInMainWorld('streamTorrents',{choose:itemId=>invoke('torrent:local','choose',itemId)});

contextBridge.exposeInMainWorld('streamWindow',{fullscreen:target=>invoke('window:local','fullscreen',target),state:()=>invoke('window:local','state'),onFullscreen:fn=>{const listener=(_e,value)=>fn(value);ipcRenderer.on('window:fullscreen',listener);return ()=>ipcRenderer.removeListener('window:fullscreen',listener)}});

contextBridge.exposeInMainWorld('streamProviders',{search:(id,query)=>invoke('provider:local','search',{id,query}),apply:(id,token)=>invoke('provider:local','apply',{id,token})});

contextBridge.exposeInMainWorld('streamReady',{attach:hash=>invoke('ready:local',hash)});

contextBridge.exposeInMainWorld('streamProgressive',{start:mode=>invoke('progressive:local','start',mode),pull:token=>invoke('progressive:local','pull',token),stop:token=>invoke('progressive:local','stop',token)});

contextBridge.exposeInMainWorld('streamRoute',{inspect:()=>invoke('route:local','inspect')});

contextBridge.exposeInMainWorld('streamGuard',{check:()=>invoke('guard:local','check')});

contextBridge.exposeInMainWorld('streamPoster',{acquire:id=>invoke('poster:acquire',id)});

contextBridge.exposeInMainWorld('streamLocalCollection',{importFolders:()=>invoke('collection:local','folders'),frames:()=>invoke('collection:local','frames')});
