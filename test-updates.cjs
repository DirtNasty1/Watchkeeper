// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const release=require('./release.js');
const viewer=fs.readFileSync(require.resolve('./updates.js'),'utf8');
function app({memory={},canPrompt,version='0.1.0-beta.11',patchNotes,read}={}){
 const fields={'#dialog':{open:false}},calls=[];
 // Old profile settings, a stale installer flag or a URL in metadata must
 // never enable online behavior in this edition.
 const source={version,patchNotes,repository:'old/repo',canInstall:true};
 const api=vm.runInNewContext(viewer+'\nmakeAbout',{
  WatchkeeperRelease:release,AbortSignal,
  fetch:async(path,init)=>{
   calls.push([path,init]);
   return read?read(source):{ok:true,json:async()=>source};
  }
 })({$:name=>fields[name],modal:(title,content)=>{
   fields['#dialog'].open=true;
   fields['#dialog'].title=title;
   fields['#updateBody']={innerHTML:content};
  },
  canPrompt,esc:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;'),
  get:key=>memory[key],set:(key,value)=>{memory[key]=value}});
 return {api,fields,calls,memory,get html(){return fields['#updateBody']?.innerHTML||''}};
}
function assertLocal(ui,count=1){
 assert.deepEqual(ui.calls.map(([path])=>path),Array(count).fill('/api/update-info'));
 assert.ok(ui.calls.every(([,init])=>(init.method||'GET')==='GET'&&!init.body));
 assert.doesNotMatch(ui.html,/<a\b|href=|installUpdate|updateRepo|Update available|Download Setup|Download Windows ZIP/i);
}
function assertQuiet(ui){
 assert.equal(ui.fields['#dialog'].open,false);
 assert.equal(ui.html,'');
 assertLocal(ui);
}
test('About reads the installed version once, ignoring legacy repository and installer settings',async()=>{
 const memory={releaseRepo:'other/repo'};
 const ui=app({memory});
 await ui.api.startup();
 assertQuiet(ui);
 for(let i=0;i<10;i++)ui.api.tick();
 await ui.api.open();
 assert.match(ui.fields['#dialog'].title,/About Watchkeeper/);
 assert.match(ui.html,/Nexus edition/);
 assert.match(ui.html,/Manual updates/);
 assert.match(ui.html,/Nexus Mods/);
 assert.match(ui.html,/0\.1\.0-beta\.11/);
 assert.doesNotMatch(ui.html,/Patch notes/);
 assertLocal(ui);
 assert.deepEqual(memory,{releaseRepo:'other/repo'});
});
test('Bundled patch notes open once per installed version and remain available for review',async()=>{
 const opts={memory:{},patchNotes:'- **Launch Game** opens Steam.\n- A & B'};
 const ui=app(opts);
 await ui.api.startup();
 assert.equal(ui.fields['#dialog'].open,true);
 assert.match(ui.html,/Patch notes/i);
 assert.match(ui.html,/Launch Game opens Steam/);
 assert.match(ui.html,/A &amp; B/);
 ui.fields['#dialog'].open=false;
 ui.api.tick();assert.equal(ui.fields['#dialog'].open,false);
 assertLocal(ui);
 const reopened=app(opts);
 await reopened.api.startup();assertQuiet(reopened);
 await reopened.api.open();
 assert.equal(reopened.fields['#dialog'].open,true);
 assert.match(reopened.html,/Launch Game opens Steam/);
 assertLocal(reopened);
 const next=app({...opts,version:'0.1.0-beta.12'});
 await next.api.startup();
 assert.equal(next.fields['#dialog'].open,true);
 assert.match(next.html,/0\.1\.0-beta\.12/);
 assertLocal(next);
});
test('Bundled notes wait for an idle window and do not interrupt another dialog',async()=>{
 let busy=true;
 const ui=app({patchNotes:'Local release notes',canPrompt:()=>!busy});
 await ui.api.startup();assertQuiet(ui);
 busy=false;ui.fields['#dialog'].open=true;
 ui.api.tick();assert.equal(ui.html,'');
 ui.fields['#dialog'].open=false;
 ui.api.tick();
 assert.equal(ui.fields['#dialog'].open,true);
 assert.match(ui.html,/Local release notes/);
 ui.fields['#dialog'].open=false;
 ui.api.tick();assert.equal(ui.fields['#dialog'].open,false);
 assertLocal(ui);
});
test('Manual review dismisses deferred notes',async()=>{
 let busy=true;
 const ui=app({patchNotes:'Local release notes',canPrompt:()=>!busy});
 await ui.api.startup();assertQuiet(ui);
 await ui.api.open();
 assert.match(ui.html,/Local release notes/);
 ui.fields['#dialog'].open=false;busy=false;
 ui.api.tick();assert.equal(ui.fields['#dialog'].open,false);
 assertLocal(ui);
});
test('Startup and About share metadata and late responses cannot replace a dismissed dialog',async()=>{
 let finish;
 const ui=app({patchNotes:'Local notes',read:source=>new Promise(resolve=>{finish=()=>resolve({ok:true,json:async()=>source})})});
 const starting=ui.api.startup(),opening=ui.api.open();
 ui.fields['#dialog'].open=false;
 finish();await Promise.all([starting,opening]);ui.api.tick();
 assert.equal(ui.fields['#dialog'].open,false);
 assert.doesNotMatch(ui.html,/Local notes/);
 assert.deepEqual(ui.memory,{});
 await ui.api.open();
 assert.match(ui.html,/Local notes/);
 assertLocal(ui);
});
test('Unreachable, invalid or missing build metadata stays quiet, supports retry and never requests a release',async()=>{
 for(const failure of [()=>{throw Error('offline')},()=>({ok:false}),()=>({ok:true,json:async()=>null}),
  ()=>({ok:true,json:async()=>({version:'<b>bad</b>',patchNotes:'Bogus'})})]){
  let down=true;
  const ui=app({read:source=>down?failure():{ok:true,json:async()=>source}});
  await ui.api.startup();assertQuiet(ui);
  await ui.api.open();
  assert.match(ui.html,/Version unavailable/);
  assert.match(ui.html,/Nexus Mods/);
  assert.doesNotMatch(ui.html,/Bogus|bad/);
  down=false;await ui.api.open();
  assert.match(ui.html,/0\.1\.0-beta\.11/);
  assertLocal(ui,3);
 }
});
test('Patch notes show plain text, escape markup, and strip remote Markdown links',async()=>{
 const ui=app({patchNotes:'## Patch notes\n- [Map](https://example.invalid/) <img src=x> & icons\n## Install\nSkip this'});
 await ui.api.startup();
 assert.match(ui.html,/Map &lt;img src=x> &amp; icons/);
 assert.doesNotMatch(ui.html,/https?:|<img|Skip this/);
 assertLocal(ui);
});
test('Patch notes show markdown italics as plain words and keep real asterisks and underscores',async()=>{
 // Keep Beta 10's original wording as a regression fixture, independent of future release copy.
 const notes=[
  '- Personal details visible *inside* a screenshot are not removed, and _never_ sent.',
  '- **Bold** and ***both*** and *two words* here.',
  '- Keep 5 * 3 * 2, a* b*, file_name_here.txt, my_save_1 and 2*x*y as they are.'
 ].join('\n');
 const ui=app({memory:{},version:'0.1.0-beta.10',patchNotes:notes});
 await ui.api.startup();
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
 assert.equal(bullets.length,3);
 const ui=app({patchNotes:body});
 await ui.api.startup();
 const shown=ui.html.match(/<section class="updateNotes">([\s\S]*?)<\/section>/);
 assert.ok(shown,'missing patch notes in the update dialog');
 assert.equal((shown[1].match(/<li>/g)||[]).length,bullets.length);
 assert.doesNotMatch(shown[1],/## /);
});
