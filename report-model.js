// SPDX-License-Identifier: GPL-3.0-or-later
// What the page adds to a bug report: listed display settings and what the
// chart currently shows. Notes, pins, the trail, positions, the selected
// save and anything typed elsewhere are never included. The desktop host
// adds the system diagnostics, removes personal details and builds the ZIP.
'use strict';
(function(root){
 const levels=['basic','standard','extended'];
 const short=(v,n=200)=>typeof v==='string'?v.slice(0,n):v;
 const bool=v=>v===true;
 const number=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
 // Only these stored settings, each reduced to the expected shape.
 function settings(get){
  const read=(key,fallback)=>{try{return get(key,fallback)}catch{return fallback}};
  const options=read('options',{}),limits=read('limits',{}),hide=read('hide',[]);
  const pick=(o,keys,f)=>Object.fromEntries(keys.filter(k=>o&&typeof o==='object'&&k in o).map(k=>[k,f(o[k])]));
  const repo=read('releaseRepo','');
  return {
   options:pick(options,['reveal','labels','quests','trail','cleared'],bool),
   hiddenCategories:Array.isArray(hide)?hide.filter(x=>typeof x==='string').slice(0,30).map(x=>x.slice(0,40)):[],
   navMode:short(String(read('navMode','auto')),20),
   limits:pick(limits,['diesel','battery','sound'],v=>typeof v==='boolean'?v:number(v)),
   paused:bool(read('paused',false)),
   dashboard:short(String(read('dashboard','auto')),20),
   dashboardKey:short(String(read('dashboardKey','off')),30),
   updateSource:repo?'custom':'default'
  };
 }
 // Status only: no coordinates, slot IDs, save names or session IDs.
 function viewer(s){
  const st=s.state||{};
  const diag=st.diagnostic||{};
  return {
   connection:s.offline?'offline':'connected',
   gameStatus:short(String(st.gameStatus??'unknown'),20),
   gameFound:bool(diag.game),loaderFound:bool(diag.loader),bridgeInstalled:bool(diag.bridge),loaderFatalError:bool(diag.failed),
   liveSignal:s.live?'receiving':'none',
   saves:Array.isArray(st.slots)?st.slots.length:0,
   saveLoaded:s.slot?short(String(s.slot.label),30):'none',
   saveBuild:s.data&&s.data.build!=null?short(String(s.data.build),20):'unknown',
   saveProblem:short(String(s.problem||'none')),
   saveError:short(String(s.saveError||'none')),
   window:typeof innerWidth==='number'?innerWidth+'x'+innerHeight+' at '+(root.devicePixelRatio||1)+'x':'unknown'
  };
 }
 function context(s){return {settings:settings(s.get),viewer:viewer(s)}}
 const defaultLevel=kind=>kind==='bug'?'standard':'basic';
 // Uses the Feedback dialog's own checks so both paths accept the same drafts.
 function request(kind,title,details,level,view){
  if(!levels.includes(level))throw Error('Choose how much diagnostic information to include.');
  root.WatchkeeperFeedback.prepare(kind,title,details,'');
  return {kind,title:title.trim(),details:details.trim(),level,viewer:view||null};
 }
 const size=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB';
 const api={levels,context,settings,viewer,defaultLevel,request,size};
 root.WatchkeeperReport=api;
 if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window==='object'?window:globalThis);
