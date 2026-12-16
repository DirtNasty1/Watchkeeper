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
function app(fixed=repo){
 const fields={'#dialog':{open:false}},calls=[],memory={},source={version:'0.1.0-beta.1',repository:fixed};
 let markup='',reply=[row('0.1.0-beta.2')];
 const body={set innerHTML(text){
  markup=text;
  delete fields['#updateRepo'];
  if(text.includes('id="updateRepo"'))fields['#updateRepo']={value:'',focus(){}};
 }};
 const api=vm.runInNewContext(viewer+'\nmakeUpdateChecker',{
  WatchkeeperRelease:release,AbortSignal,
  fetch:async(path,init)=>{
   calls.push([path,init]);
   return {ok:true,json:async()=>path==='/api/update-info'?source:reply};
  }
 })({$:name=>fields[name],modal:()=>{fields['#dialog'].open=true;fields['#updateBody']=body},
  icon:()=>'',esc:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;'),
  get:key=>memory[key],set:(key,value)=>{memory[key]=value}});
 return {api,fields,calls,memory,get html(){return markup},set reply(value){reply=value}};
}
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
 assert.ok(ui.html.includes('b'.repeat(64)));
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
