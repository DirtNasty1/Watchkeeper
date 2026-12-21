// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const release=require('./release.js');
delete process.env.WATCHKEEPER_REPOSITORY;
const {checkUpdates}=require('./server.cjs');
const viewer=fs.readFileSync(require.resolve('./updates.js'),'utf8');
const repo='example/Watchkeeper';
const row=(version,overrides={})=>({tag_name:'v'+version,draft:false,body:'Faster <b>maps</b> & storage',
 assets:[{name:'Watchkeeper-Windows-'+version+'.zip',state:'uploaded',digest:'sha256:'+'b'.repeat(64)}],...overrides});
function withSetup(version){
 const item=row(version);
 item.assets.push({name:'Watchkeeper-Setup-'+version+'.exe',state:'uploaded',size:123,digest:'sha256:'+'c'.repeat(64)});
 return item;
}
function app(fixed=repo,canInstall=false,{memory={},canPrompt,now=Date.now,version='0.1.0-beta.1',patchNotes}={}){
 const close={disabled:false},fields={'#dialog':{open:false},'#dialogin button[data-action="close"]':close};
 const button=fields['#checkUpdates']={innerHTML:'<i data-i="refresh"></i>Check for updates',title:'',
  classList:{toggle(){}},setAttribute(name,value){this[name]=value}};
 const calls=[],source={version,repository:fixed,canInstall,patchNotes};
 let markup='',reply=[row('0.1.0-beta.2')];
 const body={set innerHTML(text){
  markup=text;
  delete fields['#updateRepo'];
  if(text.includes('id="updateRepo"'))fields['#updateRepo']={value:'',focus(){}};
 }};
 const api=vm.runInNewContext(viewer+'\nmakeUpdateChecker',{
  WatchkeeperRelease:release,AbortSignal,Date:{now},
  fetch:async(path,init)=>{
   calls.push([path,init]);
   if(path!=='/api/update-info'&&reply instanceof Error)throw reply;
   return {ok:true,json:async()=>path==='/api/update-info'?source:reply};
  }
 })({$:name=>fields[name],modal:(title,content)=>{
   fields['#dialog'].open=true;fields['#dialog'].title=title;fields['#updateBody']=body;markup=content;
  },
  canPrompt,icon:()=>'',esc:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;'),
  get:key=>memory[key],set:(key,value)=>{memory[key]=value}});
 return {api,fields,calls,memory,close,button,get html(){return markup},set reply(value){reply=value}};
}
const metadata='/api/updates?repo='+repo;
function assertQuiet(ui){
 assert.equal(ui.fields['#dialog'].open,false);
 assert.equal(ui.html,'');
 assert.equal(ui.api.installing,false);
 assert.ok(ui.calls.every(([,init])=>(init.method||'GET')==='GET'));
}
test('Startup never contacts GitHub from browser, unbound or invalid builds, even with a saved repository',async()=>{
 for(const [fixed,enabled] of [[repo,false],[repo,'true'],['',true],['../other',true],['https://example.invalid/owner/project',true]]){
  const ui=app(fixed,enabled,{patchNotes:'Bundled notes'}),initial=ui.button.innerHTML;
  ui.memory.releaseRepo=repo;
  await ui.api.startup();
  assertQuiet(ui);
  assert.equal(ui.button.innerHTML,initial);
  assert.deepEqual(ui.calls.map(([path])=>path),['/api/update-info']);
 }
});
test('First launch shows bundled patch notes once even offline or ahead of GitHub, and supports manual review',async()=>{
 const version='0.1.0-beta.5';
 for(const reply of [[],new Error('offline'),{error:'limit'},[row('0.1.0-beta.4')],[withSetup(version)]]){
  const opts={memory:{},version,patchNotes:'- **Launch Game** opens Steam.\n- A & B'};
  const ui=app(repo,true,opts);
  ui.reply=reply;
  await ui.api.startup();
  assert.equal(ui.fields['#dialog'].open,true);
  assert.match(ui.fields['#dialog'].title+' '+ui.html,/Patch notes/i);
  assert.match(ui.fields['#dialog'].title+' '+ui.html,/0\.1\.0-beta\.5/);
  assert.match(ui.html,/Launch Game opens Steam/);
  assert.match(ui.html,/A &amp; B/);
  assert.doesNotMatch(ui.html,/Update available|installUpdate|Download Setup|Download Windows ZIP/);
  assert.match(ui.button.innerHTML,/Check for updates/);
  await ui.api.install();
  assert.ok(ui.calls.every(([,init])=>(init.method||'GET')==='GET'));
  ui.fields['#dialog'].open=false;
  await ui.api.tick();assert.equal(ui.fields['#dialog'].open,false);
  const reopened=app(repo,true,opts);
  reopened.reply=reply;await reopened.api.startup();assertQuiet(reopened);
  await reopened.api.open();
  assert.equal(reopened.fields['#dialog'].open,true);
  assert.match(reopened.html,/Launch Game opens Steam/);
  assert.doesNotMatch(reopened.html,/installUpdate/);
 }
});
test('Bundled notes wait for an idle window and do not interrupt another dialog',async()=>{
 let busy=true;
 const ui=app(repo,true,{patchNotes:'Local release notes',canPrompt:()=>!busy});
 ui.reply=[];await ui.api.startup();assertQuiet(ui);
 busy=false;ui.fields['#dialog'].open=true;
 await ui.api.tick();assert.equal(ui.html,'');
 ui.fields['#dialog'].open=false;
 await ui.api.tick();
 assert.equal(ui.fields['#dialog'].open,true);
 assert.match(ui.html,/Local release notes/);
 ui.fields['#dialog'].open=false;
 await ui.api.tick();assert.equal(ui.fields['#dialog'].open,false);
});
test('A newer release wins over local notes, and its notes do not pop up again after upgrading',async()=>{
 const memory={},version='0.1.0-beta.5';
 const ui=app(repo,true,{memory,version:'0.1.0-beta.4',patchNotes:'Previously installed version'});
 ui.reply=[row(version,{body:'New Steam launcher'})];
 await ui.api.startup();
 assert.match(ui.html,/New Steam launcher/);
 assert.match(ui.html,/installUpdate/);
 assert.doesNotMatch(ui.html,/Previously installed version/);
 ui.fields['#dialog'].open=false;
 await ui.api.tick();assert.equal(ui.fields['#dialog'].open,false);
 const upgraded=app(repo,true,{memory,version,patchNotes:'New Steam launcher'});
 upgraded.reply=new Error('offline');await upgraded.api.startup();assertQuiet(upgraded);
 await upgraded.api.open();assert.match(upgraded.html,/New Steam launcher/);
});
test('Startup opens patch notes, waits for an explicit install and still supports Later',async()=>{
 for(const hashed of [true,false]){
  const ui=app(repo,true),item=withSetup('0.2.0');
  if(!hashed)delete item.assets[0].digest;
  ui.reply=[item];
  await ui.api.startup();
  await ui.api.startup();
  assert.equal(ui.fields['#dialog'].open,true);
  assert.equal(ui.api.installing,false);
  assert.match(ui.html,/Patch notes/);
  assert.match(ui.html,/Later/);
  assert.ok(ui.calls.every(([,init])=>(init.method||'GET')==='GET'));
  assert.deepEqual(ui.calls.map(([path])=>path),['/api/update-info',metadata]);
  assert.equal(ui.calls[1][1].headers['X-Watchkeeper-Check'],'1');
  assert.match(ui.button.innerHTML,/Update available/);
  ui.fields['#dialog'].open=false;
  await ui.api.install();
  assert.equal(ui.calls.length,2);
  ui.reply={error:'unavailable'};
  await ui.api.open();
  assert.equal(ui.calls.length,2);
  assert.match(ui.html,/Update available.*v0\.2\.0/);
  assert.match(ui.html,/Faster maps &amp; storage/);
  assert.match(ui.html,/Download Setup/);
  if(hashed)assert.match(ui.html,/data-action="installUpdate"/);
  else assert.doesNotMatch(ui.html,/installUpdate/);
  ui.reply={status:'restarting'};
  await ui.api.install();
  assert.equal(ui.calls.length,hashed?3:2);
  if(hashed){
   assert.equal(ui.calls[2][0],'/api/install-update?version=0.2.0');
   assert.equal(ui.calls[2][1].method,'POST');
  }
 }
});
test('New release during a session waits for other dialogs and editing, then appears only once across restarts',async()=>{
 let now=0,busy=true;
 const opts={memory:{},now:()=>now,canPrompt:()=>!busy};
 const ui=app(repo,true,opts);
 ui.reply=[row('0.1.0-beta.1')];
 await ui.api.startup();assertQuiet(ui);
 now=30*60000-1;await ui.api.tick();
 assert.equal(ui.calls.length,2);
 const latest=row('0.2.0',{body:'## Patch notes\n- **Better** maps & storage\n- [Docs](https://example.org)\n<img src=x>\n## Updating\nSkip this guide.'});
 ui.reply=[latest];
 now++;await ui.api.tick();
 assertQuiet(ui);
 assert.match(ui.button.innerHTML,/Update available/);
 assert.equal(ui.calls.length,4);
 busy=false;ui.fields['#dialog'].open=true;
 await ui.api.tick();assert.equal(ui.html,'');
 ui.fields['#dialog'].open=false;
 await ui.api.tick();
 assert.equal(ui.fields['#dialog'].open,true);
 assert.match(ui.html,/Patch notes.*Better maps &amp; storage/s);
  assert.match(ui.html,/<ul><li>Better maps &amp; storage<\/li><li>Docs<\/li><\/ul>/);
 assert.doesNotMatch(ui.html,/Skip this guide|<img|example\.org|\*\*|##/);
 assert.ok(ui.html.indexOf('Patch notes')<ui.html.indexOf('installUpdate'));
 ui.fields['#dialog'].open=false;
 now+=30*60000;await ui.api.tick();
 assert.equal(ui.fields['#dialog'].open,false);
 const restarted=app(repo,true,opts);
 restarted.reply=[latest];await restarted.api.startup();
 assertQuiet(restarted);assert.match(restarted.button.innerHTML,/Update available/);
 await restarted.api.open();
 assert.match(restarted.html,/Better maps/);
 restarted.fields['#dialog'].open=false;
 restarted.reply=[row('0.3.0')];
 now+=30*60000;await restarted.api.tick();
 assert.equal(restarted.fields['#dialog'].open,true);
 assert.match(restarted.html,/Update available.*v0\.3\.0/);
 assert.ok(restarted.calls.every(([,init])=>(init.method||'GET')==='GET'));
});
test('Background checks recover from outages and never run during installation',async()=>{
 let now=0;
 const ui=app(repo,true,{now:()=>now});
 ui.reply=new Error('offline');await ui.api.startup();assertQuiet(ui);
 ui.reply=[row('0.4.0')];now+=30*60000;
 await ui.api.tick();
 assert.match(ui.html,/Patch notes/);
 ui.reply={status:'restarting'};await ui.api.install();
 const count=ui.calls.length;
 now+=30*60000;await ui.api.tick();assert.equal(ui.calls.length,count);
});
test('Closing Updates before startup finishes leaves the reminder without reopening the dialog',async()=>{
 const ui=app(repo,true);
 let resolve;
 ui.reply=new Promise(done=>resolve=done);
 const startup=ui.api.startup();
 await new Promise(done=>setImmediate(done));
 const manual=ui.api.open();
 ui.fields['#dialog'].open=false;
 resolve([row('0.2.0')]);
 await Promise.all([startup,manual]);await ui.api.tick();
 assert.equal(ui.fields['#dialog'].open,false);
 assert.match(ui.button.innerHTML,/Update available/);
 assert.equal(ui.calls.length,2);
});
test('Later survives a network failure, but a stale offer cannot install a withdrawn release',async()=>{
 let now=0;
 const ui=app(repo,true,{now:()=>now});
 await ui.api.startup();
 ui.fields['#dialog'].open=false;
 ui.reply={error:'limit'};now+=30*60000;await ui.api.tick();
 assert.match(ui.button.innerHTML,/Update available/);
 assert.equal(ui.fields['#dialog'].open,false);
 ui.reply=[];await ui.api.open();
 assert.match(ui.button.innerHTML,/Check for updates/);
 assert.doesNotMatch(ui.html,/installUpdate/);
 assert.equal(ui.calls.filter(([path])=>path===metadata).length,3);
});
test('Opening Updates during startup shares the pending GitHub request and shows its result',async()=>{
 const ui=app(repo,true);
 let resolve;
 ui.reply=new Promise(done=>resolve=done);
 const startup=ui.api.startup();
 await new Promise(done=>setImmediate(done));
 assertQuiet(ui);
 assert.equal(ui.calls.at(-1)[0],metadata);
 const manual=ui.api.open();
 resolve([row('0.2.0')]);
 await Promise.all([startup,manual]);
 assert.equal(ui.calls.filter(([path])=>path===metadata).length,1);
 assert.ok(ui.calls.every(([path])=>path==='/api/update-info'||path===metadata));
 assert.match(ui.html,/Faster maps &amp; storage/);
 assert.match(ui.html,/data-action="installUpdate"/);
});
test('Failed startup checks and feeds with no newer Windows build stay quiet and allow a fresh manual check',async()=>{
 for(const reply of [new Error('offline'),{error:'limit'},null,[],[row('0.1.0-beta.1')],[row('0.0.1')],
  [row('0.2.0',{draft:true})],[row('0.2.0',{assets:[]})]]){
  const ui=app(repo,true),initial=ui.button.innerHTML;
  ui.reply=reply;
  await ui.api.startup();
  await ui.api.startup();
  assertQuiet(ui);
  assert.equal(ui.button.innerHTML,initial);
  assert.deepEqual(ui.calls.map(([path])=>path),['/api/update-info',metadata]);
  ui.reply=[row('0.3.0')];
  await ui.api.open();
  assert.equal(ui.calls.filter(([path])=>path===metadata).length,2);
  assert.match(ui.html,/Update available.*v0\.3\.0/);
  assert.match(ui.html,/data-action="installUpdate"/);
 }
});
test('Explicit check reads the local build and offers a user-initiated ZIP and release page',async()=>{
 const ui=app();
 assert.equal(ui.calls.length,0);
 await ui.api.open();
 assert.deepEqual(ui.calls.map(([p])=>p),['/api/update-info','/api/updates?repo='+repo]);
 assert.equal(ui.calls[1][1].headers['X-Watchkeeper-Check'],'1');
 assert.match(ui.html,/v0\.1\.0-beta\.1/);
 assert.match(ui.html,/Update available · v0\.1\.0-beta\.2/);
 assert.match(ui.html,/Faster maps &amp; storage/);
 assert.ok(ui.html.includes('href="https://github.com/example/Watchkeeper/releases/download/v0.1.0-beta.2/Watchkeeper-Windows-0.1.0-beta.2.zip"'));
 assert.ok(ui.html.includes('href="https://github.com/example/Watchkeeper/releases/tag/v0.1.0-beta.2"'));
 assert.doesNotMatch(ui.html,/Change repository/);
 assert.doesNotMatch(ui.html,/installUpdate/);
 assert.ok(ui.html.includes('b'.repeat(64)));
});
test('Manual updates and reconfiguration offer Setup without running it or enabling a downgrade',async()=>{
 for(const version of ['0.2.0','0.1.0-beta.1']){
  const ui=app(repo,true),item=withSetup(version);
  if(version==='0.2.0')delete item.assets[0].digest;
  ui.reply=[item];
  await ui.api.open();
  assert.match(ui.html,/Download Setup/);
  assert.match(ui.html,/Close the game and Watchkeeper/);
  assert.ok(ui.html.includes('href="https://github.com/'+repo+'/releases/download/v'+version+'/Watchkeeper-Setup-'+version+'.exe"'));
  assert.ok(ui.html.includes('c'.repeat(64)));
  assert.doesNotMatch(ui.html,/installUpdate|Windows ZIP|replace the app files|b{64}/);
  if(version==='0.1.0-beta.1')assert.match(ui.html,/up to date.*live tracking/);
  await ui.api.install();
  assert.equal(ui.calls.length,2);
 }
 const ui=app(repo,true);
 ui.reply=[withSetup('0.1.0-beta.1+other'),withSetup('0.0.9')];
 await ui.api.open();
 assert.doesNotMatch(ui.html,/href=|installUpdate/);
});
test('Setup stays a manual alternative alongside verified updates and after a write error',async()=>{
 const ui=app(repo,true);
 ui.reply=[withSetup('0.2.0')];
 await ui.api.open();
 assert.match(ui.html,/Download &amp; Install Update/);
 assert.match(ui.html,/Download Setup/);
 assert.match(ui.html,/enabled live tracking through Setup/);
 assert.match(ui.html,/Use Setup to enable live tracking/);
 assert.doesNotMatch(ui.html,/Use Setup for mod updates/);
 assert.doesNotMatch(ui.html,/Windows ZIP/);
 ui.reply={error:'permission'};
 await ui.api.install();
 assert.equal(ui.calls.length,3);
 assert.equal(ui.calls[2][0],'/api/install-update?version=0.2.0');
 assert.equal(ui.calls[2][1].method,'POST');
 assert.match(ui.html,/Download Setup/);
 assert.doesNotMatch(ui.html,/installUpdate|Windows ZIP|app folder/);
 ui.reply=[withSetup('0.2.0')];
 await ui.api.check();
 ui.reply={error:'verification'};
 await ui.api.install();
 assert.doesNotMatch(ui.html,/href=|installUpdate/);
});
test('Only an explicitly enabled, bound desktop with a newer hashed ZIP offers installation',async()=>{
 const plain=row('0.2.0');
 delete plain.assets[0].digest;
 for(const [source,canInstall,releaseRow] of [
  [repo,false,row('0.2.0')],[repo,'true',row('0.2.0')],['',true,row('0.2.0')],
  [repo,true,plain],[repo,true,row('0.1.0-beta.1')],[repo,true,row('0.0.1')],
  [repo,true,row('0.2.0',{draft:true})]
 ]){
  const ui=app(source,canInstall);
  ui.reply=[releaseRow];
  ui.memory.releaseRepo=repo;
  await ui.api.open();
  assert.doesNotMatch(ui.html,/installUpdate/);
  if(releaseRow.tag_name==='v0.2.0'&&!releaseRow.draft){
   assert.match(ui.html,/Download Windows ZIP/);
   assert.match(ui.html,/View release/);
  }
  await ui.api.install();
  assert.equal(ui.calls.length,2);
 }
});
test('Explicit installation submits only the checked version, locks until restart and suppresses duplicate requests',async()=>{
 const ui=app(repo,true);
 ui.reply=[row('0.1.0-beta.3')];
 await ui.api.open();
 assert.match(ui.html,/Download &amp; Install Update/);
 assert.match(ui.html,/data-action="installUpdate"/);
 assert.match(ui.html,/Download Windows ZIP/);
 assert.match(ui.html,/View release/);
 assert.match(ui.html,/unmodified tracking script updates too/);
 assert.match(ui.html,/Custom scripts, UE4SS and automatic launch stay unchanged/);
 assert.equal(ui.calls.length,2);
 assert.equal(ui.close.disabled,false);
 let resolve;
 ui.reply=new Promise(ok=>resolve=ok);
 const first=ui.api.install();
 const [url,init]=ui.calls.at(-1);
 assert.equal(url,'/api/install-update?version=0.1.0-beta.3');
 assert.equal(init.method,'POST');
 assert.equal(init.headers['X-Watchkeeper-Install'],'1');
 assert.equal(init.body,undefined);
 assert.equal(init.cache,'no-store');
 assert.equal(ui.api.installing,true);
 assert.equal(ui.close.disabled,true);
 assert.match(ui.html,/progress/);
 assert.doesNotMatch(ui.html,/href=|installUpdate|data-action="close"/);
 await ui.api.install();await ui.api.open();await ui.api.check();
 assert.equal(ui.calls.length,3);
 resolve({status:'restarting'});
 await first;
 assert.match(ui.html,/Restarting Watchkeeper/);
 assert.equal(ui.api.installing,true);
 await ui.api.install();assert.equal(ui.calls.length,3);
});
test('Cancellation restores the offer and errors release the dialog without reusing the install target',async()=>{
 const ui=app(repo,true);
 await ui.api.open();
 ui.reply={error:'cancelled'};
 await ui.api.install();
 assert.equal(ui.close.disabled,false);
 assert.equal(ui.api.installing,false);
 assert.match(ui.html,/Installation cancelled/);
 assert.match(ui.html,/installUpdate/);
 for(const [error,message] of [
  ['game',/Close The Last Caretaker/],['verification',/could not be verified/],
  ['permission',/writable app folder/],['invalid',/no longer available/],
  ['busy',/in progress/],['network',/download failed/],['timeout',/timed out/],
  ['failed',/could not start/],['<img>',/could not start/]
 ]){
  ui.reply={error};
  await ui.api.install();
  assert.match(ui.html,message);
  assert.doesNotMatch(ui.html,/installUpdate|<img>|Restarting Watchkeeper/);
  assert.equal(ui.api.installing,false);
  assert.equal(ui.close.disabled,false);
  if(error==='permission')assert.match(ui.html,/Download Windows ZIP/);
  else assert.match(ui.html,/Check again/);
  const count=ui.calls.length;
  await ui.api.install();
  assert.equal(ui.calls.length,count);
  ui.reply=[row('0.2.0')];
  await ui.api.check();
 }
});
test('A stale or dismissed update cannot submit an installation',async()=>{
 const ui=app(repo,true);
 await ui.api.open();
 ui.fields['#dialog'].open=false;
 await ui.api.install();assert.equal(ui.calls.length,2);
 ui.fields['#dialog'].open=true;
 ui.reply=[];
 await ui.api.check();
 await ui.api.install();assert.equal(ui.calls.length,3);
 assert.doesNotMatch(ui.html,/installUpdate/);
});
test('Unconfigured builds check nothing remotely until a valid repository is provided',async()=>{
 const ui=app('');
 await ui.api.open();assert.equal(ui.calls.length,1);
 ui.fields['#updateRepo'].value='https://other.example/owner/project';
 await ui.api.check();assert.equal(ui.calls.length,1);
 ui.fields['#updateRepo'].value='https://github.com/'+repo+'/releases/';
 ui.reply={error:'missing'};await ui.api.check();
 assert.equal(ui.memory.releaseRepo,undefined);
 assert.match(ui.html,/unavailable/);
 ui.reply=[];await ui.api.check();assert.equal(ui.memory.releaseRepo,repo);
 await ui.api.open();assert.match(ui.html,/No Windows release yet/);
 assert.doesNotMatch(ui.html,/up to date/);
});
test('No downgrade, no false success on malformed, private or unreachable feeds',async()=>{
 const ui=app();
 for(const [reply,pattern] of [
  [[row('0.1.0-beta.1')],/up to date/],[[row('0.0.9')],/installed version is newer/],
  [[row('0.1.0',{draft:true})],/No Windows release/],[[row('0.2.0',{assets:[]})],/No Windows release/],
  [{error:'limit'},/limited requests/],[null,/Check unsuccessful/],[{error:'missing'},/unavailable/],
  [{error:'timeout'},/too long/],[{error:'unavailable'},/Could not reach/]]){
  ui.reply=reply;await ui.api.open();assert.match(ui.html,pattern);
  assert.doesNotMatch(ui.html,/href=|Download Windows ZIP/);
 }
});
test('Late results cannot replace a dismissed dialog',async()=>{
 const ui=app();
 let resolve;ui.reply=new Promise(ok=>resolve=ok);
 const task=ui.api.open();await new Promise(r=>setImmediate(r));
 ui.fields['#dialog'].open=false;
 resolve([row('0.2.0')]);await task;
 assert.doesNotMatch(ui.html,/Download Windows ZIP/);
});
test('Host limits outbound requests to public GitHub release metadata',async()=>{
 const payload=[row('0.1.1')];
 let requests=0;
 const fake=async(url,opts)=>{
  requests++;
  assert.equal(url,'https://api.github.com/repos/'+repo+'/releases?per_page=50');
  assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'omit');
  assert.deepEqual(Object.keys(opts.headers),['User-Agent','Accept']);
  return Response.json(payload);
 };
 for(const bad of ['https://github.com/'+repo,'../bad','owner/x/../y','127.0.0.1','a/b?foo=1',null]){
  assert.deepEqual(await checkUpdates(bad,fake),{error:'invalid'});
 }
 assert.equal(requests,0);
 assert.deepEqual(await checkUpdates(repo,fake),payload);assert.equal(requests,1);
 for(const [status,error] of [[403,'limit'],[404,'missing'],[429,'limit'],[500,'unavailable']]){
  assert.deepEqual(await checkUpdates(repo,async()=>new Response('',{status})),{error});
 }
 assert.deepEqual(await checkUpdates(repo,async()=>new Response('x'.repeat(2097153))),{error:'invalid'});
 const wait=checkUpdates(repo,async()=>{await new Promise(r=>setImmediate(r));return Response.json([])});
 assert.deepEqual(await checkUpdates(repo,fake),{error:'busy'});assert.deepEqual(await wait,[]);
});
test('Patch notes show markdown italics as plain words and keep real asterisks and underscores',async()=>{
 // Keep Beta 10's original wording as a regression fixture, independent of future release copy.
 const notes=[
  '- Personal details visible *inside* a screenshot are not removed, and _never_ sent.',
  '- **Bold** and ***both*** and *two words* here.',
  '- Keep 5 * 3 * 2, a* b*, file_name_here.txt, my_save_1 and 2*x*y as they are.'
 ].join('\n');
 const ui=app(repo,true,{memory:{},version:'0.1.0-beta.10',patchNotes:notes});
 ui.reply=[];await ui.api.startup();
 assert.doesNotMatch(ui.html,/\*inside\*|\*\*/);
 assert.match(ui.html,/visible inside a screenshot/);
 assert.match(ui.html,/and never sent\./);
 assert.match(ui.html,/<li>Bold and both and two words here\.<\/li>/);
 assert.match(ui.html,/Keep 5 \* 3 \* 2, a\* b\*, file_name_here\.txt, my_save_1 and 2\*x\*y as they are\./);
 assert.match(ui.html,/<h3>Patch notes<\/h3><div tabindex="0"><ul><li>/,'still a bullet list');
});

test('The update notice shows only the patch bullets from the release file',async()=>{
 const body=fs.readFileSync(__dirname+'/release-notes.md','utf8').replace(/\r\n/g,'\n');
 const section=body.split(/^## Patch notes[ \t]*\n/m)[1]?.split(/^## /m)[0];
 assert.ok(section,'missing patch notes section');
 const bullets=section.trim().split('\n').filter(line=>line.trim());
 assert.ok(bullets.length && bullets.every(line=>/^[-*+] \S/.test(line)));
 const ui=app(repo,true);
 ui.reply=[row('0.2.0',{body})];
 await ui.api.startup();
 const shown=ui.html.match(/<section class="updateNotes">([\s\S]*?)<\/section>/);
 assert.ok(shown,'missing patch notes in the update dialog');
 assert.equal((shown[1].match(/<li>/g)||[]).length,bullets.length);
 assert.doesNotMatch(shown[1],/## /);
});
