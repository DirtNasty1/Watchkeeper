// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Keep separate drafts for this session. Only bug reports use the diagnostic
// builder. A private suggestion is a separate, text-only request.
function newSuggestionId(){
 const alphabet='0123456789ABCDEFGHJKMNPQRSTVWXYZ';
 const date=new Date().toISOString().slice(2,10).replace(/-/g,'');
 const random=crypto.getRandomValues(new Uint8Array(6));
 return 'WK-'+date+'-'+Array.from(random,x=>alphabet[x&31]).join('');
}
function makeFeedback({$,modal,icon,context}){
 const invalidSuggestionText=/[\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u;
 const visibleText=/[^\s\p{Default_Ignorable_Code_Point}]/u;
 const drafts={
  bug:{title:'',details:'',level:'standard'},
  suggestion:{title:'',details:''}
 };
 // Remember only the last eight attempted suggestions in this app session.
 // Editing, clearing or reopening the form resets consent. Restoring the
 // exact same text recovers its request ID and delivery state, never a tick.
 const recentSuggestions=[];
 // A temporary host error must never turn a private draft into a GitHub link.
 let kind='bug',privateSuggestions=false;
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
    <div id="suggestionBox" hidden>
     <p class="feedbackPrivacy">Your idea goes to the developers’ private Discord channel. No files, screenshots or diagnostics are attached. Leave out personal details.</p>
     <details><summary>How suggestions are handled</summary>
      <p>Cloudflare sees your IP address and app version. The relay keeps a scrambled address for two days to limit abuse. Discord receives your text and a random request ID. Suggestions are deleted after 90 days unless pinned. Ask for earlier removal using your ID.</p>
     </details>
     <label><input type="checkbox" id="suggestionConsent" disabled> I agree to send the feature name and description above.</label>
     <button id="suggestionSend" class="primary" disabled>Send suggestion</button>
    </div>
    <p class="feedbackPrivacy" id="feedbackGitHubPrivacy">Opening the draft sends your text and app version to GitHub. Sign in there to review and submit it publicly. Leave out personal details, logs and save files.</p>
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
  const suggestionBox=$('#suggestionBox'),ideaConsent=$('#suggestionConsent'),ideaSend=$('#suggestionSend');
  const level=$('#reportLevel'),reportBox=$('#reportBox'),reportView=$('#reportView');
  const previewButton=$('#reportPreview'),save=$('#reportSave');
  const send=$('#reportSend'),consent=$('#reportConsent'),sendBox=$('#reportSendBox');
  const shotBox=$('#reportShotBox'),capture=$('#reportCapture'),attach=$('#reportAttach');
  let version='',loading=true,prepared=null,undo=null,report=null,busy=false,ticket=0,canSend=false,sent=false,arrived=false;
  let shots=[],maxShots=3,shotBusy=false,shotsLoaded=false;
  let canReport=false,canSuggest=false,canAttach=false;
  const active=()=>$('#dialog').open && $('#feedbackBody')===body;
  function message(text){
   if(status.textContent!==text)status.textContent=text;
  }
  function syncSuggestion(){
   const draft=drafts.suggestion;
   const enabled=canSuggest&&kind==='suggestion';
   suggestionBox.hidden=!enabled;
   link.hidden=$('#feedbackGitHubPrivacy').hidden=kind==='suggestion'&&(privateSuggestions||loading);
   const pending=kind==='suggestion'&&!!draft.pending;
   title.readOnly=details.readOnly=pending;
   clear.disabled=pending||(!undo&&!title.value&&!details.value);
   ideaConsent.disabled=!enabled||!prepared||pending||!!draft.sent||!!draft.exhausted;
   if(ideaConsent.disabled)ideaConsent.checked=false;
   ideaSend.disabled=ideaConsent.disabled||!ideaConsent.checked;
   ideaSend.textContent=pending?'Sending…':draft.sent?'Sent':draft.exhausted?'Retry limit reached':
    draft.id?'Try again':'Send suggestion';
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
   ideaConsent.checked=false;
   syncSuggestion();
   $('#feedbackCount').textContent=details.value.length+' / 3000';
   if(loading)return message('Reading the installed version…');
   if(!title.value.trim() || !details.value.trim())return message('Complete both fields to share your draft.');
   try{
    if(kind==='suggestion'&&canSuggest&&(/[\x00-\x1f\u2028\u2029]/.test(title.value)||
       invalidSuggestionText.test(title.value)||invalidSuggestionText.test(details.value)))
     throw Error('Remove hidden control characters or incomplete symbols from your suggestion.');
    if(kind==='suggestion'&&canSuggest&&(!visibleText.test(title.value)||!visibleText.test(details.value)))
     throw Error('Enter visible text in both fields.');
    prepared=WatchkeeperFeedback.prepare(kind,title.value,details.value,version);
    copy.disabled=false;
    if(kind==='suggestion'&&privateSuggestions){
     prepared={text:'[Suggestion] '+title.value+'\n\n'+details.value};
     syncSuggestion();
     if(!canSuggest)return message(drafts.suggestion.sent?drafts.suggestion.message:
      'Private sending is unavailable. Reopen Feedback to try again or copy your idea.');
     return message(drafts.suggestion.message||'Review your text before sending.');
    }
    link.href=prepared.url || 'https://github.com/DirtNasty1/Watchkeeper/issues/new';
    link.ariaDisabled='false';
    previewButton.disabled=kind!=='bug'||busy||shotBusy;
    message(prepared.url?'Review the draft on GitHub or paste a copy into Discord.':
     'This draft is too long for a link. Copy it first, then paste it on GitHub or Discord.');
   }catch(error){message(error.message)}
  }
  function show(){
   const issue=kind==='bug';
   reportBox.hidden=!issue||!canReport;
   shotBox.hidden=!issue||!canAttach;
   if(issue&&canAttach)loadShots();
   bug.ariaPressed=String(issue);
   suggestion.ariaPressed=String(!issue);
   $('#feedbackTitleLabel').textContent=issue?'Bug summary':'Feature name';
   title.placeholder=issue?'Map marker stops turning while sailing':'Show nearby fuel stations';
   $('#feedbackDetailsLabel').textContent=issue?'What happened?':'How would it help?';
   details.placeholder=issue?'Which view were you using? Describe what you did, what you expected and what happened instead.':'Describe what you would like Watchkeeper to do and when you would use it.';
   title.value=drafts[kind].title;
   details.value=drafts[kind].details;
   if(issue)level.value=drafts.bug.level;
   refresh();
   if(!issue&&drafts.suggestion.pending)watchSuggestion(drafts.suggestion);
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
   if(!active())return;
   if(drafts[kind].pending)return show();
   undo=null;
   if(title.value!==drafts[kind].title||details.value!==drafts[kind].details){
    const fields={title:title.value,details:details.value};
    drafts[kind]=kind==='bug'?{...fields,level:level.value}:
     recentSuggestions.find(d=>d.title===fields.title&&d.details===fields.details)??fields;
   }
   refresh();
  };
  level.onchange=()=>{if(kind==='bug'){drafts.bug.level=level.value;refresh()}};
  async function submitSuggestion(draft){
   try{
    const data=await post('/api/report/suggestion',{
     title:draft.title,details:draft.details,id:draft.id,consent:true
    },0);
    draft.sent=data.sent===true;
    draft.exhausted=!draft.sent&&data.code==='too-many-tries';
    draft.message=data.message||(draft.sent?'Suggestion sent.':
     draft.exhausted?'Retry limit reached. Copy your suggestion to share it manually.':
     data.code==='busy'?'Another report is sending. This suggestion was not sent. Try again when it finishes.':
     'Could not confirm delivery. Try again.');
   }catch{
    draft.message='Could not confirm delivery. Try again or copy your suggestion.';
   }finally{draft.pending=null}
  }
  async function watchSuggestion(draft){
   await draft.pending;
   if(active()&&kind==='suggestion'&&drafts.suggestion===draft)refresh();
  }
  ideaConsent.onchange=syncSuggestion;
  ideaSend.onclick=async()=>{
   const draft=drafts.suggestion;
   if(!active()||kind!=='suggestion'||!canSuggest||!prepared||!ideaConsent.checked||
     ideaConsent.disabled||draft.pending||draft.sent||draft.exhausted||title.value!==draft.title||details.value!==draft.details)return;
   try{draft.id??=newSuggestionId()}
   catch{message('Cannot create a request ID. Copy your suggestion instead.');return}
   const previous=recentSuggestions.indexOf(draft);
   if(previous!==-1)recentSuggestions.splice(previous,1);
   recentSuggestions.unshift(draft);
   if(recentSuggestions.length>8)recentSuggestions.pop();
   draft.message='Sending suggestion…';
   draft.pending=submitSuggestion(draft);
   refresh();
   await watchSuggestion(draft);
  };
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
   if(!active()||kind!=='bug')return;
   shotList($('#reportShots'),shots,async x=>{await removeShot(x)});
   $('#reportShotCount').textContent=shots.length+' / '+maxShots;
   capture.disabled=attach.disabled=shotBusy||busy||shots.length>=maxShots;
  }
  async function loadShots(){
   if(shotsLoaded){drawShots();return}
   shotsLoaded=true;
   try{
    const r=await fetch('/api/report/shots',{cache:'no-store',signal:AbortSignal.timeout(3000)});
    if(r.ok)useShots(await r.json());
   }catch{ /* The bug preview remains authoritative for attachments. */ }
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
   previewButton.disabled=kind!=='bug'||busy||!prepared;
   drawShots();
  }
  async function removeShot(x,again){
   if(!active()||kind!=='bug'||shotBusy||busy)return;
   shotChange();
   try{useShots(await post('/api/report/shots/remove',{sha256:x.sha256}))}
   catch(error){if(active()&&kind==='bug')message(error.message)}
   finally{shotDone()}
   if(!active()||kind!=='bug')return;
   // A new report without it: consent is asked again.
   closePreview();refresh();
   if(again&&prepared)previewButton.onclick();
  }
  capture.onclick=async()=>{
   if(!active()||kind!=='bug'||shotBusy||busy)return;
   shotChange();
   const dialog=$('#dialog');
   message('Capturing the Watchkeeper window\u2026');
   // Hide this dialog so the capture shows Watchkeeper itself, then bring it back.
   dialog.classList.add('capturing');
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(r,120))));
   try{
    if(!active()||kind!=='bug')return;
    const data=await post('/api/report/shots/capture',{});
    dialog.classList.remove('capturing');
    useShots(data);
    if(!active()||kind!=='bug')return;
    closePreview();refresh();
    message('Screenshot added. Check it below; remove it if it shows anything you don\u2019t want to share.');
   }catch(error){if(active()&&kind==='bug')message(error.message)}
   finally{dialog.classList.remove('capturing');shotDone()}
  };
  attach.onclick=async()=>{
   if(!active()||kind!=='bug'||shotBusy||busy)return;
   shotChange();
   try{
    const before=shots.length;
    useShots(await post('/api/report/shots/attach',{},0));
    if(!active()||kind!=='bug')return;
    if(shots.length!==before){closePreview();refresh();message('Screenshot added. It was resized and its hidden details (such as location and camera data) were removed.')}
   }catch(error){if(active()&&kind==='bug')message(error.message)}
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
   if(!active()||kind!=='bug'||!prepared||busy||shotBusy)return;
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
    if(active()&&kind==='bug'&&prepared)previewButton.disabled=false;
    drawShots();
   }
  };
  save.onclick=async()=>{
   if(!active()||kind!=='bug'||!report||busy||shotBusy)return;
   const mine=ticket,id=report.id;
   busy=true;save.disabled=true;
   try{
    const data=await post('/api/report/export',{id},0);
    if(active()&&mine===ticket)message(data.status==='saved'?'Saved '+data.file+' to '+data.folder+'. Report ID: '+id:'The report was not saved.');
   }catch(error){
    if(active()&&mine===ticket)message(error.message);
   }finally{
    busy=false;save.disabled=false;
    if(active()&&kind==='bug'&&prepared)previewButton.disabled=false;
    drawShots();
   }
  };
  consent.onchange=()=>{send.disabled=!consent.checked||busy||shotBusy||sent};
  // Sends the previewed ZIP. The host refuses without the consent flag and
  // reaches the network only here; saving keeps working whatever happens.
  send.onclick=async()=>{
   if(!active()||kind!=='bug'||!report||busy||shotBusy||sent||!consent.checked)return;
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
    if(active()&&kind==='bug'&&prepared)previewButton.disabled=false;
    drawShots();
    if(active()&&mine===ticket){
     consent.disabled=sent||arrived;
     send.textContent=sent?'Sent':arrived?'Try again (screenshots)':'Try again';
     send.disabled=sent||!consent.checked;
    }
   }
  };
  $('#reportBack').onclick=()=>{closePreview();refresh()};
  clear.onclick=()=>{
   if(!active()||drafts[kind].pending)return;
   if(undo){drafts[kind]=undo;undo=null}
   else{undo=drafts[kind];drafts[kind]={title:'',details:'',...(kind==='bug'?{level:'standard'}:{})}}
   show();
   title.focus();
  };
  copy.onclick=async()=>{
   const draft=prepared;
   if(!draft)return;
   try{
    await navigator.clipboard.writeText(draft.text);
    if(active() && prepared===draft)status.textContent=draft.url||kind==='suggestion'?
     'Copied. Paste it into Discord when you’re ready.':'Copied. Open GitHub and paste it into the blank issue, or paste it into Discord.';
   }catch{
    if(!active() || prepared!==draft)return;
    status.textContent=kind==='suggestion'&&canSuggest?'Press Ctrl+C to copy the selected text for Discord.':
     'Press Ctrl+C to copy the selected text, then paste it into GitHub or Discord.';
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
    if(!active())return;
    canReport=Array.isArray(info?.levels);
    canAttach=info?.screenshots===true;
    canSuggest=info?.send===true&&info.suggestions===true;
    if(canSuggest)privateSuggestions=true;
    if(kind==='bug'&&canAttach)await loadShots();
    if(!active())return;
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
  show();
 };
}
