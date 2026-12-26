'use strict';
// Simulation-only gate. A future real engine must enforce network isolation independently.
const {setTimeout:delay}=require('node:timers/promises');
function create({budget,adapter,route,clock=Date.now,maxAge=1500,interval=50}){
if(adapter?.simulation!==true)throw Error('Only simulation adapter supported');
let state='idle',reason=null,steps=0,stopRequested=false,running=null,abort=null;
const status=()=>({state,reason,steps,simulation:true,realEngine:false});
function verified(r){const now=clock();return r?.verified===true&&Number.isFinite(r.at)&&r.at<=now&&now-r.at<=maxAge}
async function check(){let r;try{r=await route()}catch{return 'route-error'}if(stopRequested)return 'cancelled';if(!verified(r))return 'route-unverified';return null}
async function halt(why){reason=why;state='stopping';abort?.abort();try{if(await adapter.stop()!==true)throw Error('Unconfirmed stop');state='stopped'}catch{state='fault';reason='stop-unconfirmed'}return status()}
async function execute(){state='checking';try{let why=await check();if(why)return halt(why);const first=budget.assess(1,true);if(!first.allowed)return halt(first.reason);state='running';await adapter.start();for(;;){why=await check();if(why)return halt(why);const chunk=await adapter.next();if(stopRequested)return halt('cancelled');if(chunk===null)return halt('complete');why=await check();if(why)return halt(why);const cost=budget.charge(chunk,true);if(!cost.allowed)return halt(cost.reason);if(stopRequested)return halt('cancelled');await adapter.transfer(chunk,abort.signal);steps++;why=await check();if(why)return halt(why);if(cost.remaining===0)return halt('budget');await delay(interval,undefined,{signal:abort.signal})}}catch(e){return halt(stopRequested?'cancelled':'adapter-or-accounting-error')}}
function start(){if(running||state==='fault')throw Error('Session unavailable');stopRequested=false;reason=null;steps=0;abort=new AbortController();running=execute().finally(()=>{running=null});return running}
function cancel(){stopRequested=true;abort?.abort();return running||Promise.resolve(status())}
return {start,cancel,status}}
module.exports={create};