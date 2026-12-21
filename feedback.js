// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Keep separate drafts for this session. The only data requested is the
// installed build number from Watchkeeper's local metadata endpoint.
function makeFeedback({$,modal,icon,context}){
 const drafts={
  bug:{title:'',details:'',level:'standard'},
  suggestion:{title:'',details:'',level:'basic'}
 };
 let kind='bug';
 return async function openFeedback(){
  modal('Feedback',`
   <div id="feedbackBody">
    <div class="seg" role="group" aria-label="Feedback type">
     <button id="feedbackKindBug">${icon('bug')}Report a bug</button>
     <button id="feedbackKindSuggestion">${icon('idea')}Suggest a feature</button>
    </div>
    <div>
     <div class="between"><label id="feedbackTitleLabel" for="feedbackTitle"></label><span id="feedbackVersion"></span></div>
     <input class="box" id="feedbackTitle" type="text" autocomplete="off" maxlength="100" required>
    </div>
    <div>
     <div class="between"><label id="feedbackDetailsLabel" for="feedbackDetails"></label><span id="feedbackCount"></span></div>
     <textarea id="feedbackDetails" rows="5" autocomplete="off" maxlength="3000" required></textarea>
    </div>
    <div id="reportBox" hidden>
     <label for="reportLevel">Diagnostic information</label>
     <select id="reportLevel">
      <option value="basic">Basic: Watchkeeper, game and Windows versions</option>
      <option value="standard">Standard: also setup, mods, hardware and logs</option>
      <option value="extended">Extended: also the full UE4SS log and file lists</option>
     </select>
     <div id="reportShotBox" hidden>
      <div class="between"><span class="reportShotLabel">Screenshots (optional)</span><span id="reportShotCount"></span></div>
      <div class="reportShots" id="reportShots"></div>
      <div class="feedbackActions"><button id="reportCapture" class="secondary">Capture Watchkeeper window</button><button id="reportAttach" class="secondary">Attach screenshot…</button></div>
     </div>
     <p class="feedbackPrivacy" id="reportPrivacy">Preview shows every file exactly as it will be saved. Your Windows user name, Steam account names, profile folders, IDs and network addresses are removed automatically. Your Steam names are read from Steam on this PC only for this, and are never included, saved or sent. Nothing is uploaded: the ZIP stays on this PC until you share it.</p>
     <div class="feedbackActions"><button id="reportPreview" class="secondary">Preview report</button></div>
    </div>
    <div id="reportView" hidden>
     <p id="reportSummary"></p>
     <div id="reportFiles"></div>
     <div class="reportShots" id="reportPreviewShots"></div>
     <div id="reportSendBox" hidden>
      <label><input type="checkbox" id="reportConsent"> <span id="reportConsentText">Send this report and every file listed above to the Watchkeeper developers.</span></label>
      <p class="feedbackPrivacy">Reports pass through Watchkeeper’s relay on Cloudflare, which sees your IP address but keeps only a scrambled form of it for two days to limit abuse. They are posted to a private channel on the Watchkeeper Discord server that only the developers can read, and are deleted after 90 days. For unresolved problems the developers may keep the written summary, without the files or screenshots. Cloudflare’s and Discord’s privacy policies apply. To have a report removed sooner, ask with its report ID.</p>
     </div>
     <div class="feedbackActions"><button id="reportSend" class="primary" hidden disabled>Send report</button><button id="reportSave" class="primary">Save ZIP</button><button id="reportBack" class="sectionlink">Close preview</button></div>
    </div>
    <p class="feedbackPrivacy">Opening the draft sends your text and app version to GitHub. Sign in there to review and submit it publicly. Leave out personal details, logs and save files.</p>
    <div class="feedbackActions">
     <a id="feedbackGitHub" class="primary" role="link" target="_blank" rel="noopener noreferrer">Open on GitHub ${icon('external')}</a>
     <button id="feedbackCopy" class="secondary">${icon('copy')}Copy for Discord</button>
     <button id="feedbackClear" class="sectionlink">Clear draft</button>
    </div>
    <p id="feedbackStatus" role="status"></p>
    <textarea id="feedbackFallback" hidden readonly aria-label="Feedback to copy"></textarea>
   </div>`);
  const body=$('#feedbackBody'),title=$('#feedbackTitle'),details=$('#feedbackDetails');
  const bug=$('#feedbackKindBug'),suggestion=$('#feedbackKindSuggestion');
  const link=$('#feedbackGitHub'),copy=$('#feedbackCopy'),clear=$('#feedbackClear');
  const status=$('#feedbackStatus'),fallback=$('#feedbackFallback');
  const level=$('#reportLevel'),reportBox=$('#reportBox'),reportView=$('#reportView');
  const previewButton=$('#reportPreview'),save=$('#reportSave');
  const send=$('#reportSend'),consent=$('#reportConsent'),sendBox=$('#reportSendBox');
  const shotBox=$('#reportShotBox'),capture=$('#reportCapture'),attach=$('#reportAttach');
  let version='',loading=true,prepared=null,undo=null,report=null,busy=false,ticket=0,canSend=false,sent=false,arrived=false;
  let shots=[],maxShots=3,shotBusy=false;
  const active=()=>$('#dialog').open && $('#feedbackBody')===body;
  function message(text){
   if(status.textContent!==text)status.textContent=text;
  }
  function refresh(){
   prepared=null;
   fallback.hidden=true;
   fallback.value='';
   link.removeAttribute('href');
   link.ariaDisabled='true';
   copy.disabled=true;
   closePreview();
   clear.textContent=undo?'Undo clear':'Clear draft';
   clear.disabled=!undo && !title.value && !details.value;
   $('#feedbackCount').textContent=details.value.length+' / 3000';
   if(loading)return message('Reading the installed version…');
   if(!title.value.trim() || !details.value.trim())return message('Complete both fields to share your draft.');
   try{
    prepared=WatchkeeperFeedback.prepare(kind,title.value,details.value,version);
    link.href=prepared.url || 'https://github.com/DirtNasty1/Watchkeeper/issues/new';
    link.ariaDisabled='false';
    copy.disabled=false;
    previewButton.disabled=busy;
    message(prepared.url?'Review the draft on GitHub or paste a copy into Discord.':
     'This draft is too long for a link. Copy it first, then paste it on GitHub or Discord.');
   }catch(error){message(error.message)}
  }
  function show(){
   const issue=kind==='bug';
   bug.ariaPressed=String(issue);
   suggestion.ariaPressed=String(!issue);
   $('#feedbackTitleLabel').textContent=issue?'Bug summary':'Feature name';
   title.placeholder=issue?'Map marker stops turning while sailing':'Show nearby fuel stations';
   $('#feedbackDetailsLabel').textContent=issue?'What happened?':'How would it help?';
   details.placeholder=issue?'Which view were you using? Describe what you did, what you expected and what happened instead.':'Describe what you would like Watchkeeper to do and when you would use it.';
   title.value=drafts[kind].title;
   details.value=drafts[kind].details;
   level.value=drafts[kind].level;
   refresh();
  }
  function choose(next){
   if(kind===next)return;
   kind=next;
   undo=null;
   show();
  }
  bug.onclick=()=>choose('bug');
  suggestion.onclick=()=>choose('suggestion');
  title.oninput=details.oninput=()=>{
   undo=null;
   drafts[kind]={title:title.value,details:details.value,level:level.value};
   refresh();
  };
  level.onchange=()=>{drafts[kind].level=level.value;refresh()};
  // A preview belongs to one draft. Editing the draft discards it.
  function closePreview(){
   ticket++;
   report=null;
   // Consent belongs to one report: every new preview starts unticked.
   sent=false;arrived=false;
   consent.checked=false;
   consent.disabled=false;
   send.disabled=true;
   send.textContent='Send report';
   reportView.hidden=true;
   $('#reportFiles').textContent='';
   $('#reportPreviewShots').textContent='';
   previewButton.disabled=true;
  }
  // Screenshots: each is shown from the bytes the host holds, which are the
  // bytes that will be saved or sent. Remove takes one out; in the preview
  // that builds a new report without it, so consent starts again.
  function shotList(target,list,onRemove){
   target.textContent='';
   target.append(...list.map((x,i)=>{
    const item=document.createElement('figure'),img=document.createElement('img'),cap=document.createElement('figcaption'),remove=document.createElement('button');
    img.src='/api/report/shot?sha256='+encodeURIComponent(x.sha256);
    img.alt='Screenshot '+(i+1);
    img.loading='lazy';
    cap.textContent=(x.name||('Screenshot '+(i+1)))+' \u00b7 '+x.width+'\u00d7'+x.height+' \u00b7 '+WatchkeeperReport.size(x.bytes)+(x.source?' \u00b7 '+x.source:'');
    remove.className='sectionlink';
    remove.textContent='Remove';
    remove.setAttribute('aria-label','Remove screenshot '+(i+1));
    remove.onclick=()=>onRemove(x);
    item.append(img,cap,remove);
    return item;
   }));
  }
  function drawShots(){
   shotList($('#reportShots'),shots,async x=>{await removeShot(x)});
   $('#reportShotCount').textContent=shots.length+' / '+maxShots;
   capture.disabled=attach.disabled=shotBusy||busy||shots.length>=maxShots;
  }
  function useShots(data){
   if(Array.isArray(data.shots))shots=data.shots;
   if(Number.isInteger(data.max))maxShots=data.max;
   drawShots();
  }
  // A screenshot change builds a new report, so the one shown can no longer be
  // sent or saved from the moment the change begins, even if it is cancelled.
  let consentLocked=false;
  function shotChange(){
   shotBusy=true;
   consent.checked=false;
   consentLocked=consent.disabled;
   consent.disabled=true;
   send.disabled=true;
   save.disabled=true;
   drawShots();
  }
  // If nothing changed (for example Attach was cancelled), the same report
  // stays, and the player ticks the box again to send it.
  function shotDone(){
   shotBusy=false;
   consent.checked=false;
   consent.disabled=consentLocked && !(arrived && !sent);
   send.disabled=true;
   save.disabled=busy;
   drawShots();
  }
  async function removeShot(x,again){
   if(shotBusy||busy)return;
   shotChange();
   try{useShots(await post('/api/report/shots/remove',{sha256:x.sha256}))}
   catch(error){message(error.message)}
   finally{shotDone()}
   // A new report without it: consent is asked again.
   closePreview();refresh();
   if(again&&prepared)previewButton.onclick();
  }
  capture.onclick=async()=>{
   if(shotBusy||busy)return;
   shotChange();
   const dialog=$('#dialog');
   message('Capturing the Watchkeeper window\u2026');
   // Hide this dialog so the capture shows Watchkeeper itself, then bring it back.
   dialog.classList.add('capturing');
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(r,120))));
   try{
    const data=await post('/api/report/shots/capture',{});
    dialog.classList.remove('capturing');
    useShots(data);closePreview();refresh();
    message('Screenshot added. Check it below; remove it if it shows anything you don\u2019t want to share.');
   }catch(error){dialog.classList.remove('capturing');message(error.message)}
   finally{dialog.classList.remove('capturing');shotDone()}
  };
  attach.onclick=async()=>{
   if(shotBusy||busy)return;
   shotChange();
   try{
    const before=shots.length;
    useShots(await post('/api/report/shots/attach',{},0));
    if(shots.length!==before){closePreview();refresh();message('Screenshot added. It was resized and its hidden details (such as location and camera data) were removed.')}
   }catch(error){message(error.message)}
   finally{shotDone()}
  };
  // Saving and attaching wait for a Windows file dialog, which may stay open
  // for as long as the player likes, and sending is bounded by the host for
  // each upload; only those requests have no time limit here.
  async function post(path,body,limit=120000){
   const response=await fetch(path,{method:'POST',cache:'no-store',signal:limit?AbortSignal.timeout(limit):undefined,
    headers:{'Content-Type':'application/json','X-Watchkeeper-Report':'1'},body:JSON.stringify(body)});
   if(!response.ok)throw Error('Watchkeeper couldn\u2019t prepare the report.');
   const data=await response.json();
   if(data.error)throw Error(data.error);
   return data;
  }
  previewButton.onclick=async()=>{
   if(!prepared||busy||shotBusy)return;
   // Every preview is a new report with a new ID: the earlier one, and the
   // consent given for it, are discarded before anything new is collected.
   closePreview();
   const mine=ticket;
   busy=true;previewButton.disabled=true;drawShots();
   message('Collecting diagnostics\u2026');
   try{
    const view=typeof context==='function'?(()=>{try{return context()}catch{return null}})():null;
    const data=await post('/api/report/preview',WatchkeeperReport.request(kind,title.value,details.value,level.value,view));
    if(!active()||mine!==ticket)return;
    report=data;
    const files=$('#reportFiles');
    files.textContent='';
    files.append(...data.files.map(f=>{
     // Report text is shown as text, never as HTML.
     const item=document.createElement('details'),head=document.createElement('summary'),body=document.createElement('pre');
     head.textContent=f.name+' \u00b7 '+WatchkeeperReport.size(f.bytes);
     body.textContent=f.text;
     item.append(head,body);
     return item;
    }));
    const pics=Array.isArray(data.screenshots)?data.screenshots:[];
    shotList($('#reportPreviewShots'),pics,x=>removeShot(x,true));
    $('#reportConsentText').textContent=pics.length?'Send this report, every file listed above and the '+(pics.length===1?'screenshot':pics.length+' screenshots')+' shown to the Watchkeeper developers.':
     'Send this report and every file listed above to the Watchkeeper developers.';
    $('#reportSummary').textContent='Report '+data.id+' \u00b7 '+data.files.length+' files \u00b7 '+WatchkeeperReport.size(data.bytes)+' ZIP'+
     (pics.length?' \u00b7 '+pics.length+(pics.length===1?' screenshot':' screenshots'):'');
    consent.checked=false;send.disabled=true;
    reportView.hidden=false;
    // Too large to send: explained before consent. Saving still works.
    if(canSend&&typeof data.oversize==='string'){consent.disabled=true;send.disabled=true;message(data.oversize);return;}
    message((canSend?'Check each file, then send the report or save the ZIP. Report ID: ':'Check each file, then save the ZIP. Report ID: ')+data.id);
   }catch(error){
    if(active()&&mine===ticket)message(error.message);
   }finally{
    busy=false;
    if(active()&&prepared)previewButton.disabled=false;
    drawShots();
   }
  };
  save.onclick=async()=>{
   if(!report||busy||shotBusy)return;
   const mine=ticket,id=report.id;
   busy=true;save.disabled=true;
   try{
    const data=await post('/api/report/export',{id},0);
    if(active()&&mine===ticket)message(data.status==='saved'?'Saved '+data.file+' to '+data.folder+'. Report ID: '+id:'The report was not saved.');
   }catch(error){
    if(active()&&mine===ticket)message(error.message);
   }finally{busy=false;save.disabled=false}
  };
  consent.onchange=()=>{send.disabled=!consent.checked||busy||shotBusy||sent};
  // Sends the previewed ZIP. The host refuses without the consent flag and
  // reaches the network only here; saving keeps working whatever happens.
  send.onclick=async()=>{
   if(!report||busy||shotBusy||sent||!consent.checked)return;
   const mine=ticket,id=report.id;
   busy=true;send.disabled=true;save.disabled=true;consent.disabled=true;
   send.textContent='Sending\u2026';
   message('Sending report '+id+'\u2026');
   try{
    const data=await post('/api/report/send',{id,consent:true},0);
    if(!active()||mine!==ticket)return;
    sent=data.sent===true;
    // Diagnostics arrived but a screenshot didn't: Try again sends only what is missing.
    arrived=data.arrived===true;
    message(data.message||'The report could not be sent. You can still save the ZIP.');
   }catch(error){
    if(active()&&mine===ticket)message(error.message+' You can still save the ZIP.');
   }finally{
    busy=false;save.disabled=false;
    if(active()&&mine===ticket){
     consent.disabled=sent||arrived;
     send.textContent=sent?'Sent':arrived?'Try again (screenshots)':'Try again';
     send.disabled=sent||!consent.checked;
    }
   }
  };
  $('#reportBack').onclick=()=>{closePreview();refresh()};
  clear.onclick=()=>{
   if(undo){drafts[kind]=undo;undo=null}
   else{undo=drafts[kind];drafts[kind]={title:'',details:''}}
   show();
   title.focus();
  };
  copy.onclick=async()=>{
   const draft=prepared;
   if(!draft)return;
   try{
    await navigator.clipboard.writeText(draft.text);
    if(active() && prepared===draft)status.textContent=draft.url?
     'Copied. Paste it into Discord when you’re ready.':'Copied. Open GitHub and paste it into the blank issue, or paste it into Discord.';
   }catch{
    if(!active() || prepared!==draft)return;
    status.textContent='Press Ctrl+C to copy the selected text, then paste it into GitHub or Discord.';
    fallback.value=draft.text;
    fallback.hidden=false;
    fallback.focus();
    fallback.select();
   }
  };
  show();
  $('#dialog').scrollTop=0;
  $('#feedbackVersion').textContent='Reading version…';
  try{
   const response=await fetch('/api/update-info',{cache:'no-store',signal:AbortSignal.timeout(3000)});
   if(response.ok){
    const info=await response.json();
    if(WatchkeeperRelease.valid(info.version))version=info.version.replace(/^v/,'');
   }
  }catch{ /* Offline drafts work without a version. */ }
  try{
   if(typeof WatchkeeperReport==='object'){
    const response=await fetch('/api/report/info',{cache:'no-store',signal:AbortSignal.timeout(3000)});
    const info=response.ok?await response.json():null;
    if(info&&Array.isArray(info.levels))reportBox.hidden=false;
    if(info&&info.screenshots===true){
     shotBox.hidden=false;
     try{const r=await fetch('/api/report/shots',{cache:'no-store',signal:AbortSignal.timeout(3000)});if(r.ok)useShots(await r.json())}catch{}
    }
    if(info&&info.send===true){
     canSend=true;
     sendBox.hidden=false;
     send.hidden=false;
     $('#reportPrivacy').textContent='Preview shows every file and screenshot exactly as it will be sent or saved. Your Windows user name, Steam account names, profile folders, IDs and network addresses are removed automatically; screenshots are not, so check what they show. Your Steam names are read from Steam on this PC only for this, and are never included, saved or sent. Nothing is uploaded unless you tick the box and choose Send report.';
    }
   }
  }catch{ /* The browser viewer has no report builder. */ }
  if(!active())return;
  loading=false;
  $('#feedbackVersion').textContent=version?'v'+version:'Version unavailable';
  refresh();
 };
}
