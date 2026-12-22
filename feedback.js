// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Separate session drafts. Reports and screenshots use only the local host.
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
     <p class="feedbackPrivacy" id="reportPrivacy">Preview every file before saving. Watchkeeper removes personal identifiers from diagnostics. Check screenshots for private details. The ZIP stays on this PC until you share it.</p>
     <div class="feedbackActions"><button id="reportPreview" class="secondary">Preview report</button></div>
    </div>
    <div id="reportView" hidden>
     <p id="reportSummary"></p>
     <div id="reportFiles"></div>
     <div class="reportShots" id="reportPreviewShots"></div>
     <div class="feedbackActions"><button id="reportSave" class="primary">Save ZIP</button><button id="reportBack" class="sectionlink">Close preview</button></div>
    </div>
    <p class="feedbackPrivacy">Copy your draft to share it yourself. Leave out personal details, logs and save files.</p>
    <div class="feedbackActions">
     <button id="feedbackCopy" class="primary">${icon('copy')}Copy text</button>
     <button id="feedbackClear" class="sectionlink">Clear draft</button>
    </div>
    <p id="feedbackStatus" role="status"></p>
    <textarea id="feedbackFallback" hidden readonly aria-label="Feedback to copy"></textarea>
   </div>`);
  const body=$('#feedbackBody'),title=$('#feedbackTitle'),details=$('#feedbackDetails');
  const bug=$('#feedbackKindBug'),suggestion=$('#feedbackKindSuggestion');
  const copy=$('#feedbackCopy'),clear=$('#feedbackClear');
  const status=$('#feedbackStatus'),fallback=$('#feedbackFallback');
  const level=$('#reportLevel'),reportBox=$('#reportBox'),reportView=$('#reportView');
  const previewButton=$('#reportPreview'),save=$('#reportSave');
  const shotBox=$('#reportShotBox'),capture=$('#reportCapture'),attach=$('#reportAttach');
  let version='',loading=true,prepared=null,undo=null,report=null,busy=false,ticket=0;
  let shots=[],maxShots=3,shotBusy=false;
  const active=()=>$('#dialog').open && $('#feedbackBody')===body;
  function message(text){
   if(status.textContent!==text)status.textContent=text;
  }
  function refresh(){
   prepared=null;
   fallback.hidden=true;
   fallback.value='';
   copy.disabled=true;
   closePreview();
   clear.textContent=undo?'Undo clear':'Clear draft';
   clear.disabled=!undo && !title.value && !details.value;
   $('#feedbackCount').textContent=details.value.length+' / 3000';
   if(loading)return message('Reading the installed version…');
   if(!title.value.trim() || !details.value.trim())return message('Complete both fields to share your draft.');
   try{
    prepared=WatchkeeperFeedback.prepare(kind,title.value,details.value,version);
    copy.disabled=false;
    previewButton.disabled=busy;
    message('Your draft is ready to copy.');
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
   reportView.hidden=true;
   $('#reportFiles').textContent='';
   $('#reportPreviewShots').textContent='';
   previewButton.disabled=true;
  }
  // Preview the same bytes the local host will save.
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
  // Block export while the selection changes. A cancelled file dialog
  // leaves the preview intact and re-enables export.
  function shotChange(){
   shotBusy=true;
   save.disabled=true;
   drawShots();
  }
  function shotDone(){
   shotBusy=false;
   save.disabled=busy;
   drawShots();
  }
  async function removeShot(x,again){
   if(shotBusy||busy)return;
   shotChange();
   try{useShots(await post('/api/report/shots/remove',{sha256:x.sha256}))}
   catch(error){message(error.message)}
   finally{shotDone()}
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
  // Windows file dialogs for Save and Attach may stay open indefinitely.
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
   // A new preview replaces the previous report and its ID.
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
    $('#reportSummary').textContent='Report '+data.id+' \u00b7 '+data.files.length+' files \u00b7 '+WatchkeeperReport.size(data.bytes)+' ZIP'+
     (pics.length?' \u00b7 '+pics.length+(pics.length===1?' screenshot':' screenshots'):'');
    reportView.hidden=false;
    message('Check each file, then save the ZIP.');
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
  $('#reportBack').onclick=()=>{closePreview();refresh()};
  clear.onclick=()=>{
   if(undo){drafts[kind]=undo;undo=null}
   else{undo=drafts[kind];drafts[kind]={title:'',details:'',level:level.value}}
   show();
   title.focus();
  };
  copy.onclick=async()=>{
   const draft=prepared;
   if(!draft)return;
   try{
    await navigator.clipboard.writeText(draft.text);
    if(active() && prepared===draft)status.textContent='Draft copied.';
   }catch{
    if(!active() || prepared!==draft)return;
    status.textContent='Press Ctrl+C to copy the selected text.';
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
   }
  }catch{ /* The browser viewer has no report builder. */ }
  if(!active())return;
  loading=false;
  $('#feedbackVersion').textContent=version?'v'+version:'Version unavailable';
  refresh();
 };
}
