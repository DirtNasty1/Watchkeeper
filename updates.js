// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// One background check per desktop session. The host owns confirmation,
// verification and installation. The startup path never requests an install.
// The viewer can request only the version offered by the last successful check.
function makeUpdateChecker({$,modal,icon,esc,get,set}){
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
 let started=false,pending=null,notice=null;
 const active=n=>n===serial&&$('#dialog').open&&$('#updateBody');
 const button=(action,label)=>`<button class="secondary" data-action="${action}">${esc(label)}</button>`;
 function display(title,text,options={}){
  const box=$('#updateBody');
  if(!box)return;
  const details=options.release;
  const close=$('#dialogin button[data-action="close"]');
  if(close)close.disabled=installing;
  const setup=details?.setup;
  const link=setup?.url||(details?details.url.replace('/releases/tag/','/releases/download/')+'/Watchkeeper-Windows-'+details.version+'.zip':'');
  const checksum=setup?setup.sha256:details?.sha256;
  const download=setup?'Setup':'Windows ZIP';
  box.innerHTML=`<div class="updateMeta"><span>Installed</span><b>${version?'v'+esc(version):'Reading version…'}</b></div>
   ${source&&!options.configure?`<div class="updateMeta"><span>GitHub</span><b>${esc(source)}</b></div>`:''}
   <div role="status" class="updateNotice ${options.error?'issue':''}">
    <h3>${esc(title)}</h3>${text?`<p>${esc(text)}</p>`:''}
    ${installing?`<progress aria-label="${esc(title)}"></progress>`:''}</div>
   ${options.configure?`<label for="updateRepo">Public GitHub repository</label>
    <input type="text" id="updateRepo" class="box" value="${esc(source)}" autocomplete="off" spellcheck="false" placeholder="https://github.com/username/Watchkeeper" maxlength="180">
    <p class="updateSmall">Use the publisher’s repository. Only its public releases will be checked. Never paste a password or token.</p>`:''}
   ${offer?`<button type="button" class="primary updateInstall" data-action="installUpdate">${icon('download')}Download &amp; Install Update</button>
    <p class="updateSmall">Watchkeeper keeps your layouts, settings and pins. ${setup?'Use Setup for mod updates or to change automatic launch.':'If the notes mention a mod update, install it separately from the Windows ZIP.'}</p>`:''}
   ${details?`
    ${options.current?'':`<section class="updateNotes"><h3>What changed</h3><p>${esc(details.notes||'See the release page for details.')}</p></section>`}
    ${offer?'':`<p class="updateSmall">${setup?'Close the game and Watchkeeper before running Setup.':'Close the game and Watchkeeper before replacing the app files. Keep your viewer profile to preserve layouts, settings and pins.'}</p>`}
    ${checksum?`<details><summary>SHA-256 for ${setup?'Setup':'the Windows ZIP'}</summary><code>${esc(checksum)}</code></details>`:''}
   `:''}
   ${options.wait?'':`<div class="updateButtons">${details?`
    <a class="${offer?'':'primary'}" target="_blank" rel="noopener noreferrer" href="${esc(link)}">${offer?'':icon('download')}Download ${download}</a>
    <a target="_blank" rel="noopener noreferrer" href="${esc(details.url)}">View release</a>${notice?button('checkAgain','Check again'):''}`:button(options.retry?'updates':'checkAgain',options.configure?'Check and save':'Check again')}
    ${!fixed&&!options.configure&&!options.retry?button('changeSource','Change repository'):''}
    <button class="sectionlink" data-action="close">${details&&!options.current?'Later':'Close'}</button></div>`}`;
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
  return data;
 }
 function remember(result){
  if(notice===result)return;
  notice=result;
  const control=$('#checkUpdates');
  if(!control)return;
  control.classList.toggle('updateReady',!!notice);
  control.title=notice?'Review Watchkeeper v'+notice.latest.version+' before installing':'Check for updates';
  control.innerHTML=notice?icon('download')+'Update available':icon('refresh')+'Check for updates';
 }
 function startup(){
  if(started||serial)return pending;
  started=true;
  pending=(async()=>{
   try{
    const data=await readBuild();
    if(data.canInstall!==true||!data.repository)return null;
    const rows=await request('/api/updates?repo='+data.repository,true);
    if(!Array.isArray(rows))return null;
    const latest=api.github(rows,data.repository);
    const result={data,latest};
    if(latest&&api.compare(latest.version,data.version.replace(/^v/,''))>0)remember(result);
    return result;
   }catch{return null} // Offline play and GitHub rate limits stay quiet.
   finally{pending=null}
  })();
  return pending;
 }
 function showRelease(latest){
  if(!latest){
   display('No Windows release yet','Check again after the publisher releases a Windows build.');return;
  }
  const diff=api.compare(latest.version,version);
  if(diff>0){
   if(canInstall){
    remember({data:{version,repository:fixed,canInstall},latest});
    if(latest.sha256)offer=latest;
   }
   display('Update available · v'+latest.version,offer
    ?'Close the game first. After you confirm, Watchkeeper will verify the download, install it and restart.'
    :latest.setup?'Download Setup to install this release.':'Download the Windows ZIP to install this release manually.',{release:latest});
  }
  else if(latest.version===version&&latest.setup)display('You’re up to date',
   'Run Setup to change live tracking or automatic launch.',{release:latest,current:true});
  else if(diff===0)display('You’re up to date','This is the latest published Windows version.');
  else display('No newer release','The newest published version is v'+latest.version+'. Your installed version is newer.');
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
  remember(null);
  display('Checking for updates…','Looking for published Windows releases, including betas.',{wait:true});
  try{
   const rows=await request('/api/updates?repo='+repo,true);
   if(!active(id))return;
   if(!Array.isArray(rows)){
    const why=Object.hasOwn(messages,rows?.error)?messages[rows.error]:messages.invalid;
    display('Check unsuccessful',why,{error:true});return;
   }
   const latest=api.github(rows,repo);
   if(!fixed)set('releaseRepo',repo);
   showRelease(latest);
  }catch(error){
   if(active(id))display('Check unsuccessful',error.name==='TimeoutError'?messages.timeout:messages.unavailable,{error:true});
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
   const result=pending?await pending:notice;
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
 return {open,check,configure,install,startup,get installing(){return installing}};
}
