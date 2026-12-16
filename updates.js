// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// No polling. Load the local version first and talk to GitHub only in response
// to a deliberate check. Never handle account tokens or run downloaded files.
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
 let version='',fixed='',source='',serial=0;
 const active=n=>n===serial&&$('#dialog').open&&$('#updateBody');
 const button=(action,label)=>`<button class="secondary" data-action="${action}">${esc(label)}</button>`;
 function display(title,text,options={}){
  const box=$('#updateBody');
  if(!box)return;
  const details=options.release;
  const file=details?'Watchkeeper-Windows-'+details.version+'.zip':'';
  const link=details?details.url.replace('/releases/tag/','/releases/download/')+'/'+file:'';
  box.innerHTML=`<div class="updateMeta"><span>Installed</span><b>${version?'v'+esc(version):'Reading version…'}</b></div>
   ${source&&!options.configure?`<div class="updateMeta"><span>GitHub</span><b>${esc(source)}</b></div>`:''}
   <div role="status" class="updateNotice ${options.error?'issue':''}">
    <h3>${esc(title)}</h3>${text?`<p>${esc(text)}</p>`:''}</div>
   ${options.configure?`<label for="updateRepo">Public GitHub repository</label>
    <input type="text" id="updateRepo" class="box" value="${esc(source)}" autocomplete="off" spellcheck="false" placeholder="https://github.com/username/Watchkeeper" maxlength="180">
    <p class="updateSmall">Use the publisher’s repository. Only its public releases will be checked. Never paste a password or token.</p>`:''}
   ${details?`<section class="updateNotes"><h3>What changed</h3><p>${esc(details.notes||'See the release page for details.')}</p></section>
    <p class="updateSmall">Close the game and Watchkeeper before replacing the app files. Keep your viewer profile to preserve layouts, settings and pins.</p>
    ${details.sha256?`<details><summary>SHA-256 for the Windows ZIP</summary><code>${esc(details.sha256)}</code></details>`:''}
    <div class="updateButtons"><a class="primary" target="_blank" rel="noopener noreferrer" href="${esc(link)}">${icon('down')}Download Windows ZIP</a>
    <a target="_blank" rel="noopener noreferrer" href="${esc(details.url)}">View release</a></div>`:''}
   ${options.wait?'':`<div class="updateButtons">${details?'':button(options.retry?'updates':'checkAgain',options.configure?'Check and save':'Check again')}
    ${!fixed&&!options.configure&&!options.retry?button('changeSource','Change repository'):''}
    <button class="sectionlink" data-action="close">${details?'Later':'Close'}</button></div>`}`;
 }
 function configure(){
  if(fixed)return;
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
 async function check(){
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
   if(!latest){
    display('No Windows release yet','No published Watchkeeper ZIP was found here. Check again after the publisher releases a build.');return;
   }
   const diff=api.compare(latest.version,version);
   if(diff>0)display('Update available · v'+latest.version,'Download when you’re ready. Installation is manual.',{release:latest});
   else if(diff===0)display('You’re up to date','This is the latest published Windows version.');
   else display('No newer release','The newest published version is v'+latest.version+'. Your installed version is newer.');
  }catch(error){
   if(active(id))display('Check unsuccessful',error.name==='TimeoutError'?messages.timeout:messages.unavailable,{error:true});
  }
 }
 async function open(){
  const id=++serial;
  modal('Watchkeeper updates','<div id="updateBody"></div>');
  version=fixed=source='';
  display('Reading this build…','',{wait:true});
  try{
   const data=await request('/api/update-info',false);
   if(!active(id))return;
   if(!api.valid(data.version)||typeof data.repository!=='string'||api.repository(data.repository)!==data.repository)throw Error('invalid build');
   version=data.version.replace(/^v/,'');fixed=data.repository;
   source=fixed||api.repository(get('releaseRepo',''));
   if(!source)configure();else await check();
  }catch{
   if(active(id))display('Version unavailable','Reopen Watchkeeper and try again.',{error:true,retry:true});
  }
 }
 return {open,check,configure};
}
