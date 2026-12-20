// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
require('./feedback-model.js');
const report=require('./report-model.js');

const store={
 options:{reveal:false,labels:true,quests:true,trail:false,cleared:true,extra:'x'},
 limits:{diesel:150,battery:'600',sound:true,secret:1},
 hide:['Node','Gyro',7],
 navMode:'helm',paused:true,dashboard:'deck',dashboardKey:'Ctrl+Shift+W',releaseRepo:'someone/fork',
 notes:{pins:[{name:'My secret base',x:1,y:2}]},pinned:['a'],trail2:[[1,2]],slot:'abc123'
};
const get=(key,fallback)=>key in store?store[key]:fallback;

test('Only listed settings are reported, in their expected shape',()=>{
 const s=report.settings(get);
 assert.deepEqual(s,{
  options:{reveal:false,labels:true,quests:true,trail:false,cleared:true},
  hiddenCategories:['Node','Gyro'],navMode:'helm',
  limits:{diesel:150,battery:null,sound:true},
  paused:true,dashboard:'deck',dashboardKey:'Ctrl+Shift+W',updateSource:'custom'
 });
 const text=JSON.stringify(s);
 for(const secret of ['My secret base','abc123','someone/fork','pins','trail2'])assert.ok(!text.includes(secret),secret);
});

test('Missing or broken storage falls back to defaults',()=>{
 const s=report.settings(()=>{throw Error('storage blocked')});
 assert.equal(s.navMode,'auto');
 assert.equal(s.updateSource,'default');
 assert.deepEqual(s.hiddenCategories,[]);
});

test('Viewer status has no positions, save names or session IDs',()=>{
 const v=report.viewer({
  state:{gameStatus:'running',diagnostic:{game:true,loader:true,bridge:true,failed:false},slots:[{id:'x',label:'Manual 1',tag:'secret-tag'},{}],
   live:{player:{x:123.4,y:567.8},session:'secret-session'}},
  live:{player:{x:123.4,y:567.8},session:'secret-session'},
  slot:{label:'Autosave',id:'slot-id',tag:'secret-tag'},data:{build:656598,player:{x:9}},
  problem:'Read failed · Last good save shown',saveError:'Unreadable save',offline:false
 });
 assert.equal(v.gameStatus,'running');
 assert.equal(v.liveSignal,'receiving');
 assert.equal(v.saves,2);
 assert.equal(v.saveLoaded,'Autosave');
 assert.equal(v.saveBuild,'656598');
 assert.equal(v.saveError,'Unreadable save');
 const text=JSON.stringify(v);
 for(const secret of ['123.4','567.8','secret-session','secret-tag','slot-id'])assert.ok(!text.includes(secret),secret);
});

test('Report requests use the Feedback dialog rules',()=>{
 const r=report.request('bug',' Marker stops ',' It froze \n','standard',{settings:{}});
 assert.deepEqual(r,{kind:'bug',title:'Marker stops',details:'It froze',level:'standard',viewer:{settings:{}}});
 assert.throws(()=>report.request('bug','x','y','everything',null));
 for(const args of [['bug',' ','x'],['new','x','y'],['bug','x\nfoo','y'],['bug','x'.repeat(101),'y'],['suggestion','x','y'.repeat(3001)]])
  assert.throws(()=>report.request(...args,'basic',null));
 assert.equal(report.defaultLevel('bug'),'standard');
 assert.equal(report.defaultLevel('suggestion'),'basic');
 assert.equal(report.size(1536),'1.5 KB');
});

test('Both viewers load the report model, and report text is never inserted as HTML',()=>{
 const html=fs.readFileSync(__dirname+'/index.html','utf8');
 assert.ok(html.indexOf('report-model.js')>html.indexOf('feedback-model.js') && html.indexOf('report-model.js')<html.indexOf('feedback.js"'));
 assert.match(fs.readFileSync(__dirname+'/server.cjs','utf8'),/'report-model\.js'/);
 assert.match(fs.readFileSync(__dirname+'/desktop/Watchkeeper.cs','utf8'),/"report-model\.js","text\/javascript"/);
 const ui=fs.readFileSync(__dirname+'/feedback.js','utf8');
 assert.match(ui,/body\.textContent=f\.text/);
 assert.doesNotMatch(ui,/innerHTML\s*=\s*[^;]*\bf\.text/);
 assert.match(ui,/'X-Watchkeeper-Report':'1'/);
});

test('The Windows viewer keeps no form autofill and clears only old autofill entries',()=>{
 const cs=fs.readFileSync(__dirname+'/desktop/Watchkeeper.cs','utf8');
 assert.match(cs,/core\.Settings\.IsGeneralAutofillEnabled=false;/);
 assert.match(cs,/core\.Settings\.IsPasswordAutosaveEnabled=false;/);
 assert.ok(cs.indexOf('IsGeneralAutofillEnabled=false')<cs.indexOf('core.Navigate(Origin)'),'turned off before the page loads');
 const clears=cs.match(/ClearBrowsingDataAsync\([^)]*\)/g)||[];
 assert.deepEqual(clears,['ClearBrowsingDataAsync(CoreWebView2BrowsingDataKinds.GeneralAutofill)'],'never local storage, cookies or the whole profile');
});
