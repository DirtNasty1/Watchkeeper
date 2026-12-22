// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// The Nexus edition reads bundled notes from the local host only.
// It never schedules a release check, even on a profile with an old repository.
function makeAbout({$,modal,esc,get,set,canPrompt=()=>true}){
 const key='patchNotes.nexus';
 let pending=null,build=null,queued=false,opened=false;
 function patchNotes(notes){
  const lines=notes.split('\n');
  const start=lines.findIndex(line=>/^#{1,3}\s+(patch notes|what['’]s new|what changed)\s*$/i.test(line));
  const body=[];
  for(const line of lines.slice(start+1)){
   if(start>=0?/^#{1,2}\s/.test(line):/^#{1,2}\s+(install|updat|other files|download)/i.test(line))break;
   const text=line.replace(/^#{1,6}\s+/,'').replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g,'$1')
    .replace(/\*\*|`/g,'').replace(/(^|[^\w*])([*_])(?=\S)(.*?\S)\2(?![\w*])/g,'$1$3').trim();
   if(text)body.push(esc(text));
  }
  if(!body.length)return 'No patch notes included.';
  const bullet=/^[-*+]\s+/;
  if(body.every(line=>bullet.test(line)))
   return '<ul>'+body.map(line=>'<li>'+line.replace(bullet,'')+'</li>').join('')+'</ul>';
  return body.join('\n');
 }
 const notesSection=notes=>`<section class="updateNotes"><h3>Patch notes</h3><div tabindex="0">${patchNotes(notes)}</div></section>`;
 async function metadata(){
  if(build)return build;
  if(pending)return pending;
  pending=(async()=>{
   try{
    const response=await fetch('/api/update-info',{cache:'no-store',signal:AbortSignal.timeout(3500)});
    if(!response.ok)return null;
    const info=await response.json();
    if(!WatchkeeperRelease.valid(info?.version))return null;
    build={version:info.version.replace(/^v/,''),notes:typeof info.patchNotes==='string'?info.patchNotes.trim():''};
    return build;
   }catch{return null}
  })();
  try{return await pending}finally{pending=null}
 }
 function display(box,info){
  box.innerHTML=`<div class="updateMeta"><span>Nexus edition</span><b>${info?'v'+esc(info.version):'Version unavailable'}</b></div>
   <div class="updateNotice"><h3>Manual updates</h3><p>Download the latest Watchkeeper file from Nexus Mods. Close the game and Watchkeeper, then run Setup from the extracted folder.</p></div>
   ${info?.notes?notesSection(info.notes):''}
   <div class="updateButtons"><button class="primary" data-action="close">Got it</button></div>`;
  if(info?.notes)set(key,info.version);
 }
 function tick(){
  if(!queued||$('#dialog').open||!canPrompt())return;
  queued=false;
  modal("What's new in Watchkeeper",'<div id="updateBody"></div>');
  display($('#updateBody'),build);
 }
 async function startup(){
  const info=await metadata();
  if(!opened&&info?.notes&&get(key,'')!==info.version){queued=true;tick()}
 }
 async function open(){
  opened=true;
  queued=false;
  modal('About Watchkeeper','<div id="updateBody" role="status">Reading installed version...</div>');
  const box=$('#updateBody'),info=await metadata();
  if($('#dialog').open&&$('#updateBody')===box)display(box,info);
 }
 return {startup,tick,open};
}
