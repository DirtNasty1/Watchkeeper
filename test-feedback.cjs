// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {prepare}=require('./feedback-model.js');
test('Bug and suggestion drafts produce only plain text for the clipboard',()=>{
 for(const [kind,label] of [['bug','Bug'],['suggestion','Suggestion']]){
  const title="Water & ice? #2 'waves' 🚢",details='line 1\r\n&labels=wrong#link\n<script>abc</script> 100%';
  const draft=prepare(kind,title,details,'0.1.0-beta.2');
  assert.deepEqual(draft,{text:'['+label+'] '+title+'\n\n'+details.replace('\r\n','\n')+'\n\nWatchkeeper v0.1.0-beta.2'});
 }
});
test('Long drafts preserve the full clipboard text and reject invalid metadata',()=>{
 const draft=prepare('bug','test','⚓'.repeat(3000),'file:///private');
 assert.equal(draft.url,undefined);
 assert.ok(draft.text.includes('⚓'.repeat(3000)));
 assert.doesNotMatch(draft.text,/private/);
 assert.match(draft.text,/version unavailable/);
});
test('Incomplete or malformed drafts are rejected',()=>{
 for(const args of [['bug',' ','test'],['bug','x','\n'],['new','x','y'],['bug','x\nfoo','y'],
   ['bug','x','\u0000t'],['bug','x'.repeat(101),'y'],['suggestion','x','y'.repeat(3001)]])
  assert.throws(()=>prepare(...args));
});

// The Feedback dialog itself, run without a browser. Elements are plain
// objects created from the ids in the dialog markup; the host is a fake that
// counts reports and lets a test hold a native file dialog open while time passes.
function feedbackDialog({send=true,oversize=null}={}){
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
  host.html=html;
  for(const m of html.matchAll(/<(\w+)([^>]*?)\sid="([^"]+)"([^>]*)>/g))els[m[3]]=new El(m[1],m[2]+' '+m[4]);
  els.reportLevel.value='standard';
 };
 // Virtual time for AbortSignal.timeout, so a two-minute wait takes no time.
 let now=0;const timers=[];
 const VirtualSignal={timeout(ms){const c=new AbortController();timers.push({at:now+ms,c});return c.signal}};
 const advance=ms=>{now+=ms;for(const t of timers)if(!t.c.signal.aborted&&t.at<=now)
  t.c.abort(new DOMException('signal timed out','TimeoutError'))};
 const host={previews:0,copies:[],requests:[],shots:[],dialog:null,oversize};
 const shot=n=>({sha256:String(n).padStart(64,'0'),width:800,height:600,bytes:1000,name:'Shot '+n});
 const shotsJson=()=>({shots:host.shots.slice(),max:3});
 let nextShot=1;
 async function answer(path,init){
  const body=init&&init.body?JSON.parse(init.body):{};
  switch(path){
   case '/api/update-info':return {version:'0.1.0-beta.11'};
   case '/api/report/info':return {levels:['basic','standard','extended'],screenshots:true,send};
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
  }
  throw Error('unexpected '+path);
 }
 const fetch=(path,init={})=>new Promise((resolve,reject)=>{
  host.requests.push({path,init});
  const signal=init.signal;
  if(signal){if(signal.aborted)return reject(signal.reason);signal.addEventListener('abort',()=>reject(signal.reason))}
  answer(path,init).then(data=>resolve({ok:true,json:async()=>data}),reject);
 });
 const context={fetch,navigator:{clipboard:{writeText:async text=>host.copies.push(text)}},AbortSignal:VirtualSignal,requestAnimationFrame:f=>setTimeout(f,0),setTimeout,DOMException,
  document:{createElement:tag=>new El(tag)},encodeURIComponent,console,
  WatchkeeperFeedback:require('./feedback-model.js'),WatchkeeperReport:require('./report-model.js'),WatchkeeperRelease:require('./release.js')};
 const make=vm.runInNewContext(fs.readFileSync(__dirname+'/feedback.js','utf8')+'\nmakeFeedback',context);
 const open=make({$,modal,icon:()=>'',context:()=>null});
 const ui={$,host,advance,els,
  async open(){await open();els.feedbackTitle.value='Map stops';els.feedbackDetails.value='It froze.';els.feedbackTitle.oninput()},
  click:async name=>{await els[name].onclick()},
  status:()=>els.feedbackStatus.textContent,
  summary:()=>els.reportSummary.textContent,
  shown:()=>!els.reportView.hidden,
  saved:()=>host.requests.filter(r=>r.path==='/api/report/export').map(r=>JSON.parse(r.init.body))
 };
 return ui;
}
const settle=()=>new Promise(r=>setTimeout(r,5));
function shownReport(ui,id,label){
 assert.ok(ui.shown(),label+': preview shown');
 assert.match(ui.summary(),new RegExp('Report '+id+' '),label+': shows '+id);
 assert.equal(ui.els.reportSave.disabled,false,label+': Save is available');
 assert.equal(ui.els.reportPreviewShots.children.length,ui.host.shots.length,label+': exact screenshot count');
}

test('Even a legacy host advertising uploads only gets local requests and ZIP export',async()=>{
 for(const send of [true,false]){
  const ui=feedbackDialog({send});
  await ui.open();
  assert.doesNotMatch(ui.host.html,/reportSend|reportConsent|github|discord|<a\b|https?:/i);
  await ui.click('feedbackCopy');
  assert.deepEqual(ui.host.copies,['[Bug] Map stops\n\nIt froze.\n\nWatchkeeper v0.1.0-beta.11']);
  await ui.click('reportPreview');
  shownReport(ui,'WK-TEST-1','first preview');
  await ui.click('reportSave');
  assert.deepEqual(ui.saved(),[{id:'WK-TEST-1'}]);
  assert.deepEqual(ui.host.requests.map(r=>r.path),[
   '/api/update-info','/api/report/info','/api/report/shots','/api/report/preview','/api/report/export'
  ]);
 }
});

test('A new preview invalidates the old one immediately and only exports the current ID',async()=>{
 const ui=feedbackDialog();
 await ui.open();
 await ui.click('reportPreview');
 const pending=ui.els.reportPreview.onclick();
 assert.equal(ui.shown(),false);
 await ui.click('reportSave');
 assert.deepEqual(ui.saved(),[]);
 await pending;
 shownReport(ui,'WK-TEST-2','after collecting');
 await ui.click('reportSave');
 assert.deepEqual(ui.saved(),[{id:'WK-TEST-2'}]);
});

test('Screenshot, level, text and Close changes all invalidate the earlier preview',async()=>{
 const steps=[
  ['capture',async ui=>{await ui.click('reportCapture')}],
  ['attach',async ui=>{await ui.click('reportAttach')}],
  ['remove from list',async ui=>{await ui.click('reportCapture');await ui.click('reportPreview');
   await ui.els.reportShots.children[0].children[2].onclick();await settle()}],
  ['remove from preview',async ui=>{await ui.click('reportCapture');await ui.click('reportPreview');
   await ui.els.reportPreviewShots.children[0].children[2].onclick();await settle()}],
  ['level',async ui=>{ui.els.reportLevel.value='extended';ui.els.reportLevel.onchange()}],
  ['text',async ui=>{ui.els.feedbackDetails.value='It froze twice.';ui.els.feedbackDetails.oninput()}],
  ['close preview',async ui=>{await ui.click('reportBack')}]
 ];
 for(const [label,change] of steps){
  const ui=feedbackDialog();
  await ui.open();
  await ui.click('reportPreview');

  await change(ui);
  if(!ui.shown()){
   await ui.click('reportSave');
   assert.deepEqual(ui.saved(),[]);
   await ui.click('reportPreview');
  }
  assert.ok(ui.host.previews>=2,label);
  const id='WK-TEST-'+ui.host.previews;
  shownReport(ui,id,label);
  await ui.click('reportSave');
  assert.deepEqual(ui.saved(),[{id}],label);
 }
});

test('Legacy upload size limits do not block a local ZIP',async()=>{
 const ui=feedbackDialog({oversize:'Upload too large.'});
 await ui.open();
 await ui.click('reportPreview');
 await ui.click('reportPreview');
 assert.doesNotMatch(ui.status(),/upload/i);
 await ui.click('reportSave');
 assert.deepEqual(ui.saved(),[{id:'WK-TEST-2'}]);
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

test('Preparing a report still has a timeout',async()=>{
 const ui=feedbackDialog();
 await ui.open();
 await ui.click('reportPreview');
 const {signal}=ui.host.requests.find(r=>r.path==='/api/report/preview').init;
 assert.equal(signal.aborted,false);
 ui.advance(120000);
 assert.equal(signal.aborted,true);
});

test('Save stops the moment a screenshot change begins, before the host replies',async()=>{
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

  shownReport(ui,'WK-TEST-1',label);
  let release;ui.host.hold=ui.host.dialog=new Promise(r=>release=r);
  const pending=begin(ui);
  await settle();
  assert.equal(ui.els.reportSave.disabled,true,label+': Save disabled at once');
  await ui.click('reportSave');
  assert.deepEqual(ui.saved(),[],label+': the old report is never saved');
  release();await pending;await settle();
  if(ui.shown())shownReport(ui,'WK-TEST-'+ui.host.previews,label+' (after)');
  assert.equal(ui.els.reportSave.disabled,false,label+': Save available again');
 }
});

test('Cancelled Attach retains the same preview and restores saving',async()=>{
 const ui=feedbackDialog();
 await ui.open();
 await ui.click('reportPreview');
 ui.host.cancel=true;
 await ui.click('reportAttach');
 shownReport(ui,'WK-TEST-1','after cancellation');
 await ui.click('reportSave');
 assert.deepEqual(ui.saved(),[{id:'WK-TEST-1'}]);
});

test('Clearing a draft preserves the selected diagnostic level and Undo restores text',async()=>{
 const ui=feedbackDialog();
 await ui.open();
 ui.els.reportLevel.value='extended';ui.els.reportLevel.onchange();
 await ui.click('feedbackClear');
 assert.equal(ui.els.reportLevel.value,'extended');
 assert.equal(ui.els.feedbackCopy.disabled,true);
 await ui.click('feedbackClear');
 assert.equal(ui.els.feedbackTitle.value,'Map stops');
 assert.equal(ui.els.feedbackDetails.value,'It froze.');
 assert.equal(ui.els.reportLevel.value,'extended');
});
