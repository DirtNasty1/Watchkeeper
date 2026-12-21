// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Background checks can offer patch notes. The host owns confirmation,
// verification and installation. No automatic check requests an install.
// The viewer can request only the version offered by the last successful check.
function makeUpdateChecker({$,modal,icon,esc,get,set,canPrompt=()=>true}){
 const api=WatchkeeperRelease;
 const messages={
  missing:'This repository is unavailable. Check that the address is correct and the repository is public.',
  limit:'GitHub has limited requests from this connection. Try again later.',
  timeout:'GitHub took too long to respond. Check your connection and try again.',
  unavailable:'Could not reach GitHub. Check your connection and try again.',
  busy:'An update check is still in progress. Try again in a moment.',
  invalid:'Watchkeeper could not verify the release information. Try again later.'
 };
 const installMessages={
  game:'Close The Last Caretaker, then check again to install the update.',
  invalid:'This release is no longer available for installation. Check again for the latest version.',
  busy:'Another update is in progress. Wait for it to finish before checking again.',
  verification:'The Windows ZIP could not be verified. Check again later for a valid release.',
  network:'The download failed. Check your connection and try again.',
  permission:'Watchkeeper needs a writable app folder.',
  timeout:'The update timed out. Check your connection and try again.',
  failed:'Watchkeeper could not start the update. Check your disk space and try again.'
 };
 let version='',fixed='',source='',serial=0,canInstall=false,offer=null,installing=false;
 let started=false,pending=null,notice=null,bundled=null,queued=false,seen='',nextCheck=Infinity;
 const interval=30*60*1000;
 // Release bodies may include a lengthy install guide. Prefer the patch
 // notes section, and never render HTML or follow links supplied in it.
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
  if(!body.length)return 'See the release page for details.';
  const bullet=/^[-*+]\s+/;
  if(body.every(line=>bullet.test(line)))
   return '<ul>'+body.map(line=>'<li>'+line.replace(bullet,'')+'</li>').join('')+'</ul>';
  return body.join('\n');
 }
 const notesSection=notes=>`<section class="updateNotes"><h3>Patch notes</h3><div tabindex="0">${patchNotes(notes)}</div></section>`;
 const active=n=>n===serial&&$('#dialog').open&&$('#updateBody');
 const button=(action,label)=>`<button class="secondary" data-action="${action}">${esc(label)}</button>`;
 function display(title,text,options={}){
  const box=$('#updateBody');
  if(!box)return;
  const details=options.release;
  const local=options.installed&&bundled;
  const close=$('#dialogin button[data-action="close"]');
  if(close)close.disabled=installing;
  const setup=details?.setup;
  const link=setup?.url||(details?details.url.replace('/releases/tag/','/releases/download/')+'/Watchkeeper-Windows-'+details.version+'.zip':'');
  const checksum=setup?setup.sha256:details?.sha256;
  const download=setup?'Setup':'Windows ZIP';
  box.innerHTML=`<div class="updateMeta"><span>Installed</span><b>${version?'v'+esc(version):'Reading version…'}</b></div>
   ${source&&!offer&&!options.configure?`<div class="updateMeta"><span>GitHub</span><b>${esc(source)}</b></div>`:''}
   <div role="status" class="updateNotice ${options.error?'issue':''}">
    <h3>${esc(title)}</h3>${text&&!offer?`<p>${esc(text)}</p>`:''}
    ${installing?`<progress aria-label="${esc(title)}"></progress>`:''}</div>
   ${options.configure?`<label for="updateRepo">Public GitHub repository</label>
    <input type="text" id="updateRepo" class="box" value="${esc(source)}" autocomplete="off" spellcheck="false" placeholder="https://github.com/username/Watchkeeper" maxlength="180">
    <p class="updateSmall">Use the publisher’s repository. Only its public releases will be checked. Never paste a password or token.</p>`:''}
   ${local?notesSection(local.patchNotes):details&&!options.current?notesSection(details.notes):''}
   ${offer?`<p class="updateSmall">${esc(text)}</p>
    <div class="updateChoice"><button type="button" class="primary updateInstall" data-action="installUpdate">${icon('download')}Download &amp; Install Update</button>${button('close','Later')}</div>
    <details><summary>More options</summary>
    <p class="updateSmall">Watchkeeper keeps your layouts, settings and pins. Custom scripts, UE4SS and automatic launch stay unchanged.${setup?' Use Setup to enable live tracking or change automatic launch.':''}</p>`:''}
   ${details?`
    ${offer?'':`<p class="updateSmall">${setup?'Close the game and Watchkeeper before running Setup.':'Close the game and Watchkeeper before replacing the app files. Keep your viewer profile to preserve layouts, settings and pins.'}</p>`}
    ${checksum?`<details><summary>SHA-256 for ${setup?'Setup':'the Windows ZIP'}</summary><code>${esc(checksum)}</code></details>`:''}
   `:''}
   ${options.wait?'':`<div class="updateButtons">${details?`
    <a class="${offer?'':'primary'}" target="_blank" rel="noopener noreferrer" href="${esc(link)}">${offer?'':icon('download')}Download ${download}</a>
    <a target="_blank" rel="noopener noreferrer" href="${esc(details.url)}">View release</a>${notice?button('checkAgain','Check again'):''}`:button(options.retry?'updates':'checkAgain',options.configure?'Check and save':'Check again')}
    ${!fixed&&!options.configure&&!options.retry?button('changeSource','Change repository'):''}
    ${offer?'':`<button class="sectionlink" data-action="close">${details&&!options.current?'Later':'Close'}</button>`}</div>`}
   ${offer?'</details>':''}`;
  if(local)markSeen(local.version,local.repository);
 }
 function configure(){
  if(fixed||installing)return;
  offer=null;
  serial++;
  display('Connect to GitHub Releases','Paste the repository address once. Future checks will use it on this device.',{configure:true});
  $('#updateRepo')?.focus();
 }
 async function request(path,remote){
  const res=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(remote?12500:3500),
   headers:remote?{'X-Watchkeeper-Check':'1'}:{}});
  if(!res.ok)throw Error('request failed');
  return res.json();
 }
 async function readBuild(){
  const data=await request('/api/update-info',false);
  if(!api.valid(data.version)||typeof data.repository!=='string'||api.repository(data.repository)!==data.repository)throw Error('invalid build');
  bundled=data.canInstall===true&&data.repository&&typeof data.patchNotes==='string'&&data.patchNotes.trim()?data:null;
  return data;
 }
 function remember(result){
  if(notice===result)return;
  notice=result;
  queued=false;
  const control=$('#checkUpdates');
  if(!control)return;
  control.classList.toggle('updateReady',!!notice);
  control.title=notice?'Review Watchkeeper v'+notice.latest.version+' before installing':'Check for updates';
  control.innerHTML=notice?icon('download')+'Update available':icon('refresh')+'Check for updates';
 }
 // The host clears its verified offer on a new request. Keep the reminder
 // through outages, but refresh before exposing Install again.
 function invalidate(){
  queued=false;
  if(notice)notice.stale=true;
 }
 function startup(){
  if(started)return pending;
  started=true;
  if(serial){nextCheck=Date.now()+interval;return pending}
  return background();
 }
 function fresh(version,repo){
  const last=seen||get('patchNotes.'+repo,'');
  return !api.valid(last)||api.compare(version,last)>0;
 }
 function markSeen(version,repo){
  if(!fresh(version,repo))return;
  seen=version;
  set('patchNotes.'+repo,seen);
 }
 function promptIfReady(){
  if(!queued||pending||installing||$('#dialog').open||!canPrompt())return;
  queued=false;
  if(notice){void open();return}
  if(!bundled||!fresh(bundled.version,bundled.repository))return;
  // The installed build has its own notes, even before publication or offline.
  // A release preview seen before the update counts as the same announcement.
  offer=null;
  modal("What's new in Watchkeeper",'<div id="updateBody"></div>');
  $('#updateBody').innerHTML=`<div class="updateMeta"><span>Installed</span><b>v${esc(bundled.version.replace(/^v/,''))}</b></div>
   ${notesSection(bundled.patchNotes)}
   <div class="updateButtons"><button class="primary" data-action="close">Got it</button></div>`;
  markSeen(bundled.version,bundled.repository);
 }
 // Called by the desktop's existing one-second heartbeat. Defer the dialog
 // while the player is working, without repeating requests to GitHub.
 function tick(){
  if(pending||installing||$('#dialog').open)return;
  if(Date.now()>=nextCheck)return background();
  promptIfReady();
 }
 function background(){
  const current=serial;
  nextCheck=Date.now()+interval;
  pending=(async()=>{
   try{
    const data=await readBuild();
    if(data.canInstall!==true||!data.repository){nextCheck=Infinity;return null}
    const rows=await request('/api/updates?repo='+data.repository,true);
    if(!Array.isArray(rows)){invalidate();return null}
    const latest=api.github(rows,data.repository);
    const result={data,latest};
    if(latest&&api.compare(latest.version,data.version)>0){
     remember(result);
     queued=current===serial&&fresh(latest.version,data.repository);
    }else remember(null);
    return result;
   }catch{invalidate();return null} // Offline play and GitHub rate limits stay quiet.
   finally{
    pending=null;
    if(!notice&&bundled)queued=current===serial&&fresh(bundled.version,bundled.repository);
    promptIfReady();
   }
  })();
  return pending;
 }
 function showRelease(latest){
  if(!latest){
   display('No Windows release yet','Check again after the publisher releases a Windows build.',{installed:true});return;
  }
  const diff=api.compare(latest.version,version);
  if(diff>0){
   if(canInstall){
    remember({data:{version,repository:fixed,canInstall},latest});
    if(latest.sha256)offer=latest;
    markSeen(latest.version,fixed);
   }
   display('Update available · v'+latest.version,offer
    ?'Keep the game closed until Watchkeeper restarts. If you enabled live tracking through Setup, your unmodified tracking script updates too.'
    :latest.setup?'Download Setup to install this release.':'Download the Windows ZIP to install this release manually.',{release:latest});
  }
  else if(latest.version===version&&latest.setup)display('You’re up to date',
   'Run Setup to change live tracking or automatic launch.',{release:latest,current:true,installed:true});
  else if(diff===0)display('You’re up to date','This is the latest published Windows version.',{installed:true});
  else display('No newer release','The newest published version is v'+latest.version+'. Your installed version is newer.',{installed:true});
 }
 async function check(){
  if(installing)return;
  offer=null;
  if(!version)return open();
  const field=$('#updateRepo');
  let repo=source;
  if(field&&!fixed){
   const input=field.value.trim().replace(/\/+$/,'').replace(/\/releases(?:\/latest)?$/,'');
   repo=api.repository(input);
   if(!repo){
    display('Check the address','Enter a GitHub repository link or an owner/repository name.',{configure:true,error:true});
    $('#updateRepo')?.focus();return;
   }
  }
  if(!repo)return configure();
  const id=++serial;
  source=repo;
  invalidate();
  display('Checking for updates…','Looking for published Windows releases, including betas.',{wait:true});
  try{
   const rows=await request('/api/updates?repo='+repo,true);
   if(!active(id))return;
   if(!Array.isArray(rows)){
    const why=Object.hasOwn(messages,rows?.error)?messages[rows.error]:messages.invalid;
    display('Check unsuccessful',why,{error:true,installed:true});return;
   }
   const latest=api.github(rows,repo);
   remember(null);
   if(!fixed)set('releaseRepo',repo);
   showRelease(latest);
  }catch(error){
   if(active(id))display('Check unsuccessful',error.name==='TimeoutError'?messages.timeout:messages.unavailable,{error:true,installed:true});
  }
 }
 async function install(){
  if(!offer||installing||!active(serial))return;
  const target=offer;
  const id=++serial;
  offer=null;
  installing=true;
  display('Updating to v'+target.version,'Confirm in the desktop window. Keep Watchkeeper open while it downloads and verifies the update.',{wait:true});
  let result;
  try{
   const res=await fetch('/api/install-update?version='+encodeURIComponent(target.version),{
    method:'POST',cache:'no-store',signal:AbortSignal.timeout(150000),
    headers:{'X-Watchkeeper-Install':'1'}
   });
   if(res.ok)result=await res.json();
  }catch(error){
   result={error:error.name==='TimeoutError'?'timeout':'network'};
  }
  if(!active(id)){installing=false;return}
  if(result?.status==='restarting'){
   display('Restarting Watchkeeper…','The download passed verification. Watchkeeper will reopen after installing v'+target.version+'.',{wait:true});
   return;
  }
  installing=false;
  if(result?.error==='cancelled'){
   offer=target;
   display('Update available · v'+target.version,'Installation cancelled. You can update later.',{release:target});
   return;
  }
  const reason=Object.hasOwn(installMessages,result?.error)?result.error:'failed';
  remember(null);
  const manual=reason==='permission'?target:null;
  display('Update unsuccessful',manual?.setup?'Download Setup to finish the update.':installMessages[reason],{error:true,release:manual});
 }
 async function open(){
  if(installing)return;
  const id=++serial;
  modal('Watchkeeper updates','<div id="updateBody"></div>');
  version=fixed=source='';
  offer=null;
  canInstall=false;
  display('Reading this build…','',{wait:true});
  try{
   // Join an in-flight startup check. A completed newer release can be
   // reviewed immediately. The host checks the asset again after consent.
   const result=pending?await pending:notice?.stale?null:notice;
   if(!active(id))return;
   const data=result?.data||await readBuild();
   if(!active(id))return;
   version=data.version.replace(/^v/,'');fixed=data.repository;
   canInstall=data.canInstall===true&&!!fixed;
   source=fixed||api.repository(get('releaseRepo',''));
   if(result)showRelease(result.latest);
   else if(!source)configure();else await check();
  }catch{
   if(active(id))display('Version unavailable','Reopen Watchkeeper and try again.',{error:true,retry:true});
  }
 }
 return {open,check,configure,install,startup,tick,get installing(){return installing}};
}
