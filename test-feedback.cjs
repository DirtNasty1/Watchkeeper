// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {prepare}=require('./feedback-model.js');
test('A bug and a suggestion open the exact public review form, with no extra fields',()=>{
 for(const [kind,label] of [['bug','Bug'],['suggestion','Suggestion']]){
  const title="Water & ice? #2 'waves' 🚢",details='line 1\r\n&labels=wrong#link\n<script>abc</script> 100%';
  const draft=prepare(kind,title,details,'0.1.0-beta.2');
  const url=new URL(draft.url);
  assert.equal(url.origin+url.pathname,'https://github.com/DirtNasty1/Watchkeeper/issues/new');
  assert.equal(url.hash,'');
  assert.deepEqual([...url.searchParams.keys()],['title','body']);
  assert.equal(url.searchParams.get('title'),'['+label+'] '+title);
  assert.equal(url.searchParams.get('body'),details.replace('\r\n','\n')+'\n\nWatchkeeper v0.1.0-beta.2');
  assert.equal(draft.text,url.searchParams.get('title')+'\n\n'+url.searchParams.get('body'));
  assert.match(draft.url,/title=%5B(?:Bug|Suggestion)%5D%20/);
 }
});
test('Oversized links preserve the full clipboard draft and reject invalid metadata',()=>{
 const draft=prepare('bug','test','⚓'.repeat(3000),'file:///private');
 assert.equal(draft.url,null);
 assert.ok(draft.text.includes('⚓'.repeat(3000)));
 assert.doesNotMatch(draft.text,/private/);
 assert.match(draft.text,/version unavailable/);
});
test('Incomplete or malformed drafts cannot create links',()=>{
 for(const args of [['bug',' ','test'],['bug','x','\n'],['new','x','y'],['bug','x\nfoo','y'],
   ['bug','x','\u0000t'],['bug','x'.repeat(101),'y'],['suggestion','x','y'.repeat(3001)]])
  assert.throws(()=>prepare(...args));
});

// The Feedback dialog itself, run without a browser. Elements are plain
// objects created from the ids in the dialog markup; the host is a fake that
// counts reports and lets a test hold a native file dialog open while time passes.
function feedbackDialog({send=true,suggestions=true,oversize=null}={}){
 const fs=require('node:fs'),vm=require('node:vm');
 class El{
  constructor(tag,attrs=''){
   this.tag=tag;this.children=[];this.attrs={};this.listeners={};
   this.hidden=/\bhidden\b/.test(attrs);this.disabled=/\bdisabled\b/.test(attrs);this.checked=/\bchecked\b/.test(attrs);
   this.value='';this._text='';this.classList={add(){},remove(){}};
  }
  get textContent(){return this._text}
  set textContent(v){this._text=String(v);this.children=[]}
  append(...c){this.children.push(...c)}
  setAttribute(k,v){this.attrs[k]=v}
  removeAttribute(k){delete this.attrs[k];delete this[k]}
  focus(){} select(){}
 }
 const els={dialog:Object.assign(new El('dialog'),{open:true,scrollTop:0})};
 const $=sel=>els[sel.replace(/^#/,'')];
 const modal=(title,html)=>{
  for(const m of html.matchAll(/<(\w+)([^>]*?)\sid="([^"]+)"([^>]*)>/g))els[m[3]]=new El(m[1],m[2]+' '+m[4]);
  els.reportLevel.value='standard';
 };
 // Virtual time for AbortSignal.timeout, so a two-minute wait takes no time.
 let now=0;const timers=[];
 const VirtualSignal={timeout(ms){const c=new AbortController();timers.push({at:now+ms,c});return c.signal}};
 const advance=ms=>{now+=ms;for(const t of timers)if(!t.c.signal.aborted&&t.at<=now)
  t.c.abort(new DOMException('signal timed out','TimeoutError'))};
 const host={previews:0,sends:[],ideas:[],contexts:0,requests:[],shots:[],dialog:null,oversize};
 const shot=n=>({sha256:String(n).padStart(64,'0'),width:800,height:600,bytes:1000,name:'Shot '+n});
 const shotsJson=()=>({shots:host.shots.slice(),max:3});
 let nextShot=1;
 async function answer(path,init){
  const body=init&&init.body?JSON.parse(init.body):{};
  switch(path){
   case '/api/update-info':return {version:'0.1.0-beta.10',repository:'DirtNasty1/Watchkeeper'};
   case '/api/report/info':
    if(host.infoOffline)throw Error('Host unavailable');
    return {levels:['basic','standard','extended'],screenshots:true,send,suggestions};
   case '/api/report/suggestion':
    host.ideas.push(body);
    if(host.suggestionHold)await host.suggestionHold;
    if(host.suggestionReply)return host.suggestionReply;
    if(host.uncertain)throw Error('Network unavailable');
    if(host.refused)return {sent:false,message:'Please try again in a minute.'};
    return {sent:true,message:'Suggestion sent. '+body.id};
   case '/api/report/shots':return shotsJson();
   case '/api/report/preview':{
    host.previews++;
    const r={id:'WK-TEST-'+host.previews,files:[{name:'report.txt',bytes:10,text:'diagnostics '+host.previews}],
     bytes:100,screenshots:host.shots.slice()};
    if(host.oversize)r.oversize=host.oversize;
    host.last=r.id;return r;
   }
   case '/api/report/shots/capture':if(host.hold)await host.hold;host.shots.push(shot(nextShot++));return shotsJson();
   case '/api/report/shots/attach':
    if(host.dialog)await host.dialog;
    if(!host.cancel)host.shots.push(shot(nextShot++));return shotsJson();
   case '/api/report/shots/remove':if(host.hold)await host.hold;host.shots=host.shots.filter(x=>x.sha256!==body.sha256);return shotsJson();
   case '/api/report/export':
    if(host.dialog)await host.dialog;
    return body.id===host.last?{status:'saved',id:body.id,file:'Watchkeeper-Report-'+body.id+'.zip',folder:'%USERPROFILE%\\Downloads'}:
     {error:'Preview the report again before saving it.'};
   case '/api/report/send':host.sends.push(body);
    if(host.partialOnce){host.partialOnce=false;return {sent:false,arrived:true,partial:true,message:'Screenshot pending.'}}
    return body.id===host.last&&body.consent===true?{sent:true,message:'Sent.'}:{error:'Preview the report again before sending it.'};
  }
  throw Error('unexpected '+path);
 }
 const fetch=(path,init={})=>new Promise((resolve,reject)=>{
  host.requests.push({path,init});
  const signal=init.signal;
  if(signal){if(signal.aborted)return reject(signal.reason);signal.addEventListener('abort',()=>reject(signal.reason))}
  answer(path,init).then(data=>resolve({ok:true,json:async()=>data}),reject);
 });
 const context={fetch,crypto:require('node:crypto').webcrypto,AbortSignal:VirtualSignal,requestAnimationFrame:f=>setTimeout(f,0),setTimeout,DOMException,
  document:{createElement:tag=>new El(tag)},encodeURIComponent,console,
  WatchkeeperFeedback:require('./feedback-model.js'),WatchkeeperReport:require('./report-model.js'),WatchkeeperRelease:require('./release.js')};
 const make=vm.runInNewContext(fs.readFileSync(__dirname+'/feedback.js','utf8')+'\nmakeFeedback',context);
 const open=make({$,modal,icon:()=>'',context:()=>{host.contexts++;return null}});
 const ui={$,host,advance,els,
  reopen:open,
  idea(title='Larger gauges',details='Allow resizing while sailing.'){
   els.feedbackTitle.value=title;els.feedbackDetails.value=details;els.feedbackDetails.oninput();
  },
  agree(on=true){els.suggestionConsent.checked=on;els.suggestionConsent.onchange()},
  async open(){await open();els.feedbackTitle.value='Map stops';els.feedbackDetails.value='It froze.';els.feedbackTitle.oninput()},
  click:async name=>{await els[name].onclick()},
  tick(on=true){els.reportConsent.checked=on;els.reportConsent.onchange()},
  status:()=>els.feedbackStatus.textContent,
  summary:()=>els.reportSummary.textContent,
  // What the player sees as the current report, and whether it can be sent.
  shown:()=>!els.reportView.hidden,
  sendable:()=>els.reportConsent.checked&&!els.reportSend.disabled
 };
 return ui;
}
const settle=()=>new Promise(r=>setTimeout(r,5));
function freshConsent(ui,id,label){
 assert.ok(ui.shown(),label+': preview shown');
 assert.match(ui.summary(),new RegExp('Report '+id+' '),label+': shows '+id);
 assert.equal(ui.els.reportConsent.checked,false,label+': consent starts unticked for '+id);
 assert.equal(ui.els.reportSend.disabled,true,label+': Send is disabled for '+id);
}

test('Private feature suggestions send only consent, request ID and text, even with an existing bug screenshot',async()=>{
 const ui=feedbackDialog(),e=ui.els,h=ui.host;
 await ui.open();
 await ui.click('reportAttach');
 await ui.click('reportPreview');
 ui.tick();
 const start=h.requests.length;
 await ui.click('feedbackKindSuggestion');
 assert.ok(e.reportBox.hidden&&e.reportShotBox.hidden&&e.reportView.hidden);
 assert.ok(e.feedbackGitHub.hidden&&e.suggestionConsent.disabled&&e.suggestionSend.disabled);
 assert.equal(e.suggestionBox.hidden,false);
 assert.equal(e.reportConsent.checked,false);
 ui.idea();
 assert.equal(e.feedbackCopy.disabled,false);
 await ui.click('feedbackCopy');
 assert.equal(e.feedbackFallback.value,'[Suggestion] Larger gauges\n\nAllow resizing while sailing.');
 assert.equal(e.suggestionConsent.disabled,false);
 assert.equal(e.suggestionSend.disabled,true);
 for(const btn of ['reportCapture','reportAttach','reportPreview','reportSend','reportSave','suggestionSend'])
  await ui.click(btn);
 assert.equal(h.requests.length,start);
 ui.agree();assert.equal(e.suggestionSend.disabled,false);
 await ui.click('suggestionSend');
 assert.deepEqual(h.requests.slice(start).map(r=>r.path),['/api/report/suggestion']);
 const req=h.requests.at(-1).init;
 assert.equal(req.headers['X-Watchkeeper-Report'],'1');
 assert.equal(req.signal,undefined);
 assert.equal(req.method,'POST');
 assert.equal(h.contexts,1,'only the bug preview obtained viewer state');
 assert.equal(h.previews,1);assert.equal(h.sends.length,0);
 const id=h.ideas[0].id;
 assert.match(id,/^WK-\d{6}-[0-9A-HJKMNP-TV-Z]{6}$/);
 assert.deepEqual(h.ideas,[{id,consent:true,title:'Larger gauges',details:'Allow resizing while sailing.'}]);
 assert.equal(e.suggestionConsent.checked,false);
 assert.equal(e.suggestionSend.disabled,true);
 assert.equal(e.suggestionSend.textContent,'Sent');
 ui.agree();await ui.click('suggestionSend');
 assert.equal(h.ideas.length,1);
 const before=h.requests.length;
 await ui.reopen();
 assert.equal(h.requests.slice(before).some(r=>r.path.includes('shots')),false);
 assert.equal(e.suggestionSend.disabled,true);
 assert.equal(e.suggestionSend.textContent,'Sent');
 await ui.click('feedbackKindBug');
 assert.equal(e.suggestionBox.hidden,true);
 assert.equal(e.reportShotBox.hidden,false);
 assert.equal(e.feedbackTitle.value,'Map stops');
 assert.equal(e.reportBox.hidden,false);
 await ui.click('reportPreview');
 assert.equal(e.reportPreviewShots.children.length,1);
 assert.equal(e.reportConsent.checked,false);
});

test('Suggestions require fresh consent on edits, mode changes, clear, undo and reopen',async()=>{
 const ui=feedbackDialog(),e=ui.els;
 await ui.open();await ui.click('feedbackKindSuggestion');
 ui.idea();
 const reset=async()=>{
  assert.ok(e.suggestionSend.disabled&&!e.suggestionConsent.checked);
  await ui.click('suggestionSend');assert.equal(ui.host.ideas.length,0);
  ui.agree();
 };
 await reset();ui.idea('A smaller chart');
 await reset();ui.idea('A smaller chart','Leave room for more quests.');
 await reset();await ui.click('feedbackKindBug');
 await reset();await ui.click('feedbackKindSuggestion');
 await reset();await ui.click('feedbackClear');
 await reset();await ui.click('feedbackClear');
 await reset();await ui.reopen();
 await reset();
 ui.agree(false);await reset();
 e.feedbackTitle.value='Unexpected edit';
 await ui.click('suggestionSend');
 assert.equal(ui.host.ideas.length,0,'never sends a different draft than the fields display');
});

test('Feature requests reject invalid text, permit complete text at both field limits and preserve multiline details',async()=>{
 const ui=feedbackDialog(),e=ui.els;
 await ui.open();await ui.click('feedbackKindSuggestion');
 for(const [title,body] of [['','test'],['t','  '],['x'.repeat(101),'x'],['t','x'.repeat(3001)],['bad\ttitle','x'],
  ['x','\u0085text'],['x','\u202econtrol'],['\u061c','text'],['x','\u200ftext'],['\ud800','details'],['\ud800','\udc00'],
  ['\u200b ','test'],['x','\u200d\u200c']]){
  ui.idea(title,body);ui.agree();await ui.click('suggestionSend');
  assert.equal(ui.host.ideas.length,0);
  assert.equal(e.suggestionConsent.checked,false);
  assert.equal(e.suggestionSend.disabled,true);
 }
 const details='🛥\n\t'+'a'.repeat(2996);
 ui.idea('b'.repeat(100),details);ui.agree();await ui.click('suggestionSend');
 assert.equal(ui.host.ideas[0].details,details);
});

test('A private suggestion stays private if the host becomes unavailable on reopen',async()=>{
 const ui=feedbackDialog(),e=ui.els,h=ui.host;
 await ui.open();await ui.click('feedbackKindSuggestion');ui.idea();ui.agree();
 h.uncertain=true;await ui.click('suggestionSend');
 h.infoOffline=true;await ui.reopen();
 assert.ok(e.feedbackGitHub.hidden&&!e.feedbackGitHub.href&&e.feedbackGitHubPrivacy.hidden);
 assert.ok(e.suggestionSend.disabled&&e.reportBox.hidden&&!e.feedbackCopy.disabled);
 assert.match(ui.status(),/Private sending is unavailable/);
 h.infoOffline=h.uncertain=false;await ui.reopen();
 assert.ok(!e.suggestionConsent.checked&&e.suggestionSend.disabled);
 ui.agree();await ui.click('suggestionSend');
 assert.equal(h.ideas.length,2);assert.deepEqual(h.ideas[0],h.ideas[1]);
 h.infoOffline=true;await ui.reopen();
 assert.ok(!e.feedbackGitHub.href&&e.feedbackGitHub.hidden);
 assert.match(ui.status(),/Suggestion sent/);
});

test('Old dialog handlers cannot send or save a bug report after reopening Feedback',async()=>{
 const ui=feedbackDialog(),e=ui.els;
 await ui.open();await ui.click('reportPreview');ui.tick();
 const send=e.reportSend.onclick,save=e.reportSave.onclick;
 await ui.reopen();await ui.click('feedbackKindSuggestion');
 await save();await send();
 assert.ok(!ui.host.requests.some(r=>/\/(send|export)$/.test(r.path)));
});

test('No direct send without suggestion support, even on a host with a diagnostic relay',async()=>{
 for(const flags of [{send:false},{suggestions:false}]){
  const ui=feedbackDialog(flags),e=ui.els;
  await ui.open();await ui.click('feedbackKindSuggestion');ui.idea();
  assert.ok(e.suggestionBox.hidden&&e.reportBox.hidden&&e.reportView.hidden&&e.reportShotBox.hidden);
  assert.equal(e.feedbackCopy.disabled,false);assert.equal(e.feedbackGitHub.hidden,false);
  assert.match(e.feedbackGitHub.href,/\[?%5BSuggestion%5D/);
  ui.agree();await ui.click('suggestionSend');await ui.click('reportPreview');
  assert.equal(ui.host.ideas.length+ui.host.previews,0);
 }
});

test('Pending and uncertain private sends keep one ID and require a fresh tick to retry, never a ZIP',async()=>{
 const ui=feedbackDialog(),e=ui.els,h=ui.host;
 await ui.open();await ui.click('feedbackKindSuggestion');ui.idea();ui.agree();
 let release;h.suggestionHold=new Promise(r=>release=r);h.uncertain=true;
 const pending=ui.click('suggestionSend');
 assert.ok(e.suggestionSend.disabled&&e.suggestionConsent.disabled&&e.feedbackClear.disabled);
 assert.equal(e.suggestionConsent.checked,false);
 assert.ok(e.feedbackTitle.readOnly&&e.feedbackDetails.readOnly);
 ui.idea('Changed while pending');
 assert.equal(e.feedbackTitle.value,h.ideas[0].title);
 await ui.click('feedbackClear');ui.agree();await ui.click('suggestionSend');
 await ui.reopen();ui.agree();await ui.click('suggestionSend');
 assert.equal(h.ideas.length,1);
 release();await pending;await settle();
 assert.doesNotMatch(ui.status(),/ZIP|screen|file/i);
 assert.equal(e.feedbackTitle.readOnly,false);
 assert.ok(e.suggestionSend.disabled&&!e.suggestionConsent.checked);
 h.uncertain=false;h.refused=true;ui.agree();await ui.click('suggestionSend');
 assert.equal(h.ideas.length,2);
 assert.deepEqual(h.ideas[1],h.ideas[0]);
 assert.match(ui.status(),/try again in a minute/);
 assert.ok(e.suggestionSend.disabled&&!e.suggestionConsent.checked);
 h.refused=false;
 ui.idea();ui.agree();await ui.click('suggestionSend');
 assert.deepEqual(h.ideas[2],h.ideas[0]);
 ui.idea('Custom map');ui.agree();await ui.click('suggestionSend');
 assert.notEqual(h.ideas[3].id,h.ideas[0].id);
 assert.equal(h.previews+h.sends.length,0);
});

test('Restoring an attempted suggestion recovers its ID and result, never its consent',async()=>{
 const ui=feedbackDialog(),e=ui.els,h=ui.host;
 await ui.open();await ui.click('feedbackKindSuggestion');ui.idea();ui.agree();
 h.uncertain=true;await ui.click('suggestionSend');
 const first=h.ideas[0];
 ui.idea(first.title,first.details+'!');ui.agree();ui.idea();
 assert.ok(!e.suggestionConsent.checked&&e.suggestionSend.disabled);
 await ui.click('suggestionSend');assert.equal(h.ideas.length,1);
 h.uncertain=false;h.refused=true;
 ui.agree();await ui.click('suggestionSend');
 assert.deepEqual(h.ideas[1],first);
 h.refused=false;
 ui.idea(first.title+'!');ui.agree();await ui.click('suggestionSend');
 assert.notEqual(h.ideas[2].id,first.id);
 ui.idea();await ui.reopen();
 assert.match(ui.status(),/try again in a minute/i);
 ui.agree();await ui.click('suggestionSend');assert.deepEqual(h.ideas[3],first);
 await ui.click('feedbackClear');ui.idea();
 assert.equal(e.suggestionSend.textContent,'Sent');
 ui.agree();await ui.click('suggestionSend');assert.equal(h.ideas.length,4);
});

test('Busy responses say the suggestion was not sent and allow a fresh consent retry',async()=>{
 const ui=feedbackDialog(),e=ui.els,h=ui.host;
 await ui.open();await ui.click('feedbackKindSuggestion');ui.idea();ui.agree();
 h.suggestionReply={sent:false,code:'busy'};await ui.click('suggestionSend');
 assert.match(ui.status(),/not sent/i);assert.doesNotMatch(ui.status(),/confirm delivery/i);
 assert.ok(!e.suggestionConsent.disabled&&!e.suggestionConsent.checked&&e.suggestionSend.disabled);
 h.suggestionReply=null;ui.agree();await ui.click('suggestionSend');
 assert.deepEqual(h.ideas[1],h.ideas[0]);
 assert.equal(e.suggestionSend.textContent,'Sent');
});

test('Retry exhaustion explains the limit, keeps Copy available and blocks repeat sends of that text',async()=>{
 const ui=feedbackDialog(),e=ui.els,h=ui.host;
 await ui.open();await ui.click('feedbackKindSuggestion');ui.idea();ui.agree();
 h.suggestionReply={sent:false,code:'too-many-tries',message:'Attempt limit reached. Copy your idea.'};
 await ui.click('suggestionSend');
 assert.equal(ui.status(),h.suggestionReply.message);
 assert.ok(e.suggestionConsent.disabled&&e.suggestionSend.disabled&&!e.feedbackCopy.disabled);
 ui.idea('Larger gauges!');ui.idea();await ui.reopen();ui.agree();await ui.click('suggestionSend');
 assert.equal(h.ideas.length,1);assert.equal(e.suggestionSend.textContent,'Retry limit reached');
 await ui.click('feedbackCopy');assert.match(e.feedbackFallback.value,/Larger gauges/);
 h.suggestionReply=null;ui.idea('Different idea');
 assert.ok(!e.suggestionConsent.disabled&&!e.suggestionConsent.checked);
 ui.agree();await ui.click('suggestionSend');
 assert.equal(h.ideas.length,2);assert.notEqual(h.ideas[1].id,h.ideas[0].id);
});

test('A suggestion finishing in the background leaves a new bug preview and consent untouched',async()=>{
 const ui=feedbackDialog(),e=ui.els,h=ui.host;
 await ui.open();await ui.click('feedbackKindSuggestion');ui.idea();ui.agree();
 let release;h.suggestionHold=new Promise(r=>release=r);
 const pending=ui.click('suggestionSend');
 await ui.click('feedbackKindBug');
 await ui.click('reportPreview');ui.tick();
 const status=ui.status();
 release();await pending;
 assert.equal(ui.status(),status);
 assert.ok(ui.shown()&&ui.sendable());
 await ui.click('feedbackKindSuggestion');
 assert.equal(e.suggestionSend.textContent,'Sent');
 assert.ok(e.suggestionSend.disabled&&!e.suggestionConsent.checked);
 assert.equal(h.ideas.length,1);
 assert.equal(h.sends.length,0);
});

test('A delayed bug attachment or preview cannot appear on a suggestion or affect its consent',async()=>{
 for(const action of ['reportAttach','reportPreview','reportCapture']){
  const ui=feedbackDialog(),e=ui.els,h=ui.host;
  await ui.open();
  let release;h.dialog=new Promise(r=>release=r);
  const pending=ui.click(action);
  e.feedbackKindSuggestion.onclick();
  ui.idea();ui.agree();
  release();await pending;
  if(action==='reportCapture')assert.equal(h.shots.length,0);
  assert.ok(e.reportBox.hidden&&e.reportView.hidden&&e.reportShotBox.hidden);
  assert.ok(e.suggestionConsent.checked&&!e.suggestionSend.disabled);
  assert.doesNotMatch(ui.status(),/screenshot|diagnostic|report/i);
  await ui.click('suggestionSend');
  assert.equal(h.ideas.length,1);assert.equal(h.sends.length,0);
 }
});

test('Every new report needs fresh consent: previewing again cannot reuse the earlier tick',async()=>{
 const ui=feedbackDialog();
 await ui.open();
 await ui.click('reportPreview');
 freshConsent(ui,'WK-TEST-1','first preview');
 ui.tick();
 assert.ok(ui.sendable(),'ticking enables Send');
 await ui.click('reportPreview');
 freshConsent(ui,'WK-TEST-2','preview again');
 // Clicking Send now must not send report 2 on the consent given for report 1.
 await ui.click('reportSend');
 assert.deepEqual(ui.host.sends,[],'nothing sent without fresh consent');
 ui.tick();
 await ui.click('reportSend');
 assert.deepEqual(ui.host.sends,[{id:'WK-TEST-2',consent:true}]);
});

test('The earlier consent is gone while a new preview is still being collected',async()=>{
 const ui=feedbackDialog();
 await ui.open();
 await ui.click('reportPreview');
 ui.tick();
 const pending=ui.els.reportPreview.onclick();
 assert.equal(ui.sendable(),false,'Send unavailable while report 2 is collected');
 await pending;
 freshConsent(ui,'WK-TEST-2','after collecting');
});

test('Screenshot, level, text and Close changes all build a report that needs fresh consent',async()=>{
 const steps=[
  ['capture',async ui=>{await ui.click('reportCapture')}],
  ['attach',async ui=>{await ui.click('reportAttach')}],
  ['remove from list',async ui=>{await ui.click('reportCapture');await ui.click('reportPreview');ui.tick();
   await ui.els.reportShots.children[0].children[2].onclick();await settle()}],
  ['remove from preview',async ui=>{await ui.click('reportCapture');await ui.click('reportPreview');ui.tick();
   await ui.els.reportPreviewShots.children[0].children[2].onclick();await settle()}],
  ['level',async ui=>{ui.els.reportLevel.value='extended';ui.els.reportLevel.onchange()}],
  ['text',async ui=>{ui.els.feedbackDetails.value='It froze twice.';ui.els.feedbackDetails.oninput()}],
  ['close preview',async ui=>{await ui.click('reportBack')}]
 ];
 for(const [label,change] of steps){
  const ui=feedbackDialog();
  await ui.open();
  await ui.click('reportPreview');
  ui.tick();
  await change(ui);
  assert.equal(ui.sendable(),false,label+': earlier consent cannot send');
  if(!ui.shown())await ui.click('reportPreview');
  const id='WK-TEST-'+ui.host.previews;
  freshConsent(ui,id,label);
  assert.match(ui.els.reportConsentText.textContent,ui.host.shots.length?/screenshot/:/every file listed above to/,label+': consent text names what is sent');
  await ui.click('reportSend');
  assert.deepEqual(ui.host.sends,[],label+': nothing sent');
 }
});

test('After a send attempt, a new preview asks for consent again',async()=>{
 const ui=feedbackDialog();
 await ui.open();
 await ui.click('reportPreview');
 ui.tick();
 await ui.click('reportSend');
 assert.equal(ui.els.reportSend.textContent,'Sent');
 await ui.click('reportPreview');
 freshConsent(ui,'WK-TEST-2','after sending');
 assert.equal(ui.els.reportSend.textContent,'Send report');
 assert.equal(ui.els.reportConsent.disabled,false);
});

test('An oversized report keeps consent and Send unavailable, also on a repeat preview',async()=>{
 const ui=feedbackDialog({oversize:'This report is too large to send. Save the ZIP instead.'});
 await ui.open();
 for(const id of ['WK-TEST-1','WK-TEST-2']){
  await ui.click('reportPreview');
  assert.match(ui.summary(),new RegExp(id));
  assert.equal(ui.els.reportConsent.disabled,true);
  assert.equal(ui.els.reportSend.disabled,true);
  assert.equal(ui.els.reportConsent.checked,false);
 }
});

test('Save ZIP and Attach screenshot wait for the file dialog however long it stays open',async()=>{
 for(const [label,button,expect] of [['save','reportSave',/^Saved Watchkeeper-Report-WK-TEST-1\.zip to /],['attach','reportAttach',/^Screenshot added/]]){
  const ui=feedbackDialog();
  await ui.open();
  await ui.click('reportPreview');
  let close;ui.host.dialog=new Promise(r=>close=r);
  const pending=ui.els[button].onclick();
  await settle();
  ui.advance(10*60*1000);
  await settle();
  assert.doesNotMatch(ui.status(),/timed out/i,label+': no timeout while the dialog is open');
  close();await pending;await settle();
  assert.match(ui.status(),expect,label+': reports the result after a long wait');
 }
});

test('Sending is not cut short at two minutes; preparing a report still is',async()=>{
 const ui=feedbackDialog();
 await ui.open();
 await ui.click('reportPreview');
 ui.tick();
 const limits=path=>ui.host.requests.filter(r=>r.path===path).map(r=>r.init.signal?'limited':'open');
 await ui.click('reportSend');
 assert.deepEqual(limits('/api/report/send'),['open'],'the host bounds each upload itself');
 assert.deepEqual(limits('/api/report/preview'),['limited']);
});

test('Consent, Send and Save stop the moment a screenshot change begins, before the host replies',async()=>{
 const changes=[
  ['remove from list',ui=>ui.els.reportShots.children[0].children[2].onclick()],
  ['remove from preview',ui=>ui.els.reportPreviewShots.children[0].children[2].onclick()],
  ['capture',ui=>ui.els.reportCapture.onclick()],
  ['attach',ui=>ui.els.reportAttach.onclick()]
 ];
 for(const [label,begin] of changes){
  const ui=feedbackDialog();
  await ui.open();
  await ui.click('reportCapture');
  await ui.click('reportPreview');
  ui.tick();
  assert.ok(ui.sendable(),label+': ready to send before the change');
  let release;ui.host.hold=ui.host.dialog=new Promise(r=>release=r);
  const pending=begin(ui);
  await settle();
  assert.equal(ui.els.reportConsent.checked,false,label+': consent withdrawn at once');
  assert.equal(ui.els.reportSend.disabled,true,label+': Send disabled at once');
  assert.equal(ui.els.reportSave.disabled,true,label+': Save disabled at once');
  assert.equal(ui.els.reportConsent.disabled,true,label+': the consent box is locked while it is pending');
  ui.tick();
  assert.equal(ui.els.reportSend.disabled,true,label+': ticking again cannot enable Send while it is pending');
  await ui.click('reportSend');
  await ui.click('reportSave');
  assert.deepEqual(ui.host.sends,[],label+': the old report is never sent');
  assert.equal(ui.host.requests.filter(r=>r.path==='/api/report/export').length,0,label+': nor saved');
  release();await pending;await settle();
  assert.equal(ui.host.sends.length,0);
  if(ui.shown())freshConsent(ui,'WK-TEST-'+ui.host.previews,label+' (after)');
  else assert.equal(ui.sendable(),false,label+': no report to send until previewed again');
  assert.equal(ui.els.reportSave.disabled,false,label+': Save available again');
 }
});

test('A tick made while Attach is open is discarded when it is cancelled',async()=>{
 const ui=feedbackDialog();
 await ui.open();
 await ui.click('reportPreview');
 ui.host.cancel=true;
 let close;ui.host.dialog=new Promise(r=>close=r);
 const pending=ui.els.reportAttach.onclick();
 await settle();
 ui.tick();
 close();await pending;await settle();
 assert.ok(ui.shown());
 assert.equal(ui.els.reportConsent.checked,false,'unticked again');
 assert.equal(ui.els.reportConsent.disabled,false,'and can be ticked');
 assert.equal(ui.els.reportSend.disabled,true);
});

test('An oversized report keeps the consent box locked after a cancelled Attach',async()=>{
 const ui=feedbackDialog({oversize:'Too large to send.'});
 await ui.open();
 await ui.click('reportPreview');
 ui.host.cancel=true;
 await ui.click('reportAttach');
 assert.equal(ui.els.reportConsent.disabled,true);
 assert.equal(ui.els.reportSend.disabled,true);
});

test('A cancelled Attach keeps the preview, but the player must tick consent again',async()=>{
 const ui=feedbackDialog();
 await ui.open();
 await ui.click('reportPreview');
 ui.tick();
 ui.host.cancel=true;
 await ui.click('reportAttach');
 assert.ok(ui.shown(),'the same preview is still shown');
 assert.match(ui.summary(),/WK-TEST-1 /);
 assert.equal(ui.sendable(),false,'consent was withdrawn when Attach began');
 ui.tick();
 await ui.click('reportSend');
 assert.deepEqual(ui.host.sends,[{id:'WK-TEST-1',consent:true}],'sent only after ticking again');
});


test('After partial delivery, cancelling Attach permits fresh consent for the same report ID', async()=>{
 const ui=feedbackDialog();
 await ui.open();
 await ui.click('reportAttach');
 await ui.click('reportPreview');
 ui.tick();
 ui.host.partialOnce=true;
 await ui.click('reportSend');
 assert.equal(ui.els.reportSend.textContent,'Try again (screenshots)');
 assert.equal(ui.els.reportSend.disabled,false);
 ui.host.cancel=true;
 await ui.click('reportAttach');
 assert.equal(ui.shown(),true);
 assert.equal(ui.els.reportConsent.checked,false);
 assert.equal(ui.els.reportSend.disabled,true);
 await ui.click('reportSend');
 assert.equal(ui.host.sends.length,1);
 assert.equal(ui.els.reportConsent.disabled,false,'fresh consent is possible after cancellation');
 ui.tick();
 assert.equal(ui.els.reportSend.disabled,false,'try again enabled');
 await ui.click('reportSend');
 assert.deepEqual(ui.host.sends.map(x=>x.id),['WK-TEST-1','WK-TEST-1']);
 assert.equal(ui.host.previews,1);
 assert.equal(ui.els.reportSend.textContent,'Sent');
 await ui.click('reportAttach');
 assert.equal(ui.els.reportConsent.disabled,true);
 assert.equal(ui.els.reportSend.disabled,true);
});
