// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Keep separate drafts for this session. The only data requested is the
// installed build number from Watchkeeper's local metadata endpoint.
function makeFeedback({$,modal,icon}){
 const drafts={
  bug:{title:'',details:''},
  suggestion:{title:'',details:''}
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
  let version='',loading=true,prepared=null,undo=null;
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
   drafts[kind]={title:title.value,details:details.value};
   refresh();
  };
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
  if(!active())return;
  loading=false;
  $('#feedbackVersion').textContent=version?'v'+version:'Version unavailable';
  refresh();
 };
}
