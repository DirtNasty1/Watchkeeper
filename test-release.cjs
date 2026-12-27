// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {compare,valid,repository,github}=require('./release.js');
const repo='Example-Team/Watchkeeper';
const digest='0123456789abcdef'.repeat(4);
test('The app and Setup expose the same click-only Watchkeeper Discord invite',()=>{
 const read=file=>fs.readFileSync(require.resolve('./'+file),'utf8');
 const url='https://discord.gg/uJx9XTatUU';
 const html=read('index.html');
 const link=html.match(/<a id="joinDiscord"[^>]*>[\s\S]*?<\/a>/)?.[0];
 assert.ok(link?.includes('href="'+url+'"'));
 assert.match(link,/target="_blank" rel="noopener noreferrer"/);
 assert.match(link,/Join Discord/);
 assert.equal(html.split(url).length,2,'no preload or secondary invite');
 assert.ok(read('desktop/ReleaseFeed.cs').includes('const string DiscordInvite="'+url+'"'));
 assert.match(read('desktop/Watchkeeper.cs'),/if\(!a.IsUserInitiated \|\| !ReleaseFeed.CanOpen\(a.Uri\)\)return;/);
 const setup=read('desktop/SetupWindow.cs');
 assert.match(setup,/if\(!uninstall\)\s*{\s*discord=DiscordButton\(\);/);
 assert.match(setup,/LinkButton\(label,ReleaseFeed.DiscordInvite\)/);
 assert.match(setup,/if\(discord!=null\)discord.IsEnabled=false;/);
 assert.match(setup,/finally\s*\{[^}]*if\(discord!=null\)discord.IsEnabled=true;/);
 assert.doesNotMatch(setup,/discord\.Visibility\s*=\s*Visibility\.(Collapsed|Hidden)/,
  'The invite stays available when setup finishes');
 assert.match(setup,/button.Click \+= \(s,e\) => {\s*try { Process.Start\(new ProcessStartInfo\(url\){UseShellExecute=true}/);
});
function release(tag,overrides={}){
 const version=tag.replace(/^v/,'');
 return {tag_name:tag,draft:false,prerelease:version.includes('-'),body:'Updated.',
  assets:[{name:'Watchkeeper-Windows-'+version+'.zip',state:'uploaded',size:1234,digest:'sha256:'+digest}],...overrides};
}

test('Beta 11 finds the 11.1 hotfix and Beta 12 still supersedes it',()=>{
 const previous=release('v0.1.0-beta.11'),fix=release('v0.1.0-beta.11.1'),next=release('v0.1.0-beta.12');
 assert.equal(github([previous,fix],repo).version,'0.1.0-beta.11.1');
 assert.equal(github([fix,previous,next],repo).version,'0.1.0-beta.12');
 assert.equal(github([previous,{...fix,draft:true}],repo).version,'0.1.0-beta.11');
});

test('Browser and CommonJS use the same version and release rules',()=>{
 const window={};
 vm.runInNewContext(fs.readFileSync(require.resolve('./release.js'),'utf8'),{window});
 const api=window.WatchkeeperRelease;
 assert.equal(api.valid('v1.2.3'),true);
 assert.equal(api.repository('https://github.com/'+repo),repo);
 assert.equal(api.compare('v1.0.0','1.0.0+4'),0);
 assert.equal(api.github([release('v1.2.3')],repo).version,'1.2.3');
});

test('Strict semantic versions support prereleases, metadata, huge integers and optional v',()=>{
 for(const value of ['0.0.0','v1.2.3','1.2.3-00beta+001','1.2.3--','10.20.30-rc.0.1+nightly.4']){
  assert.equal(valid(value),true,value);
 }
 for(const value of [null,undefined,42,{},['0.1.0'],'','1.2','v.1.2.3','V1.0.0','1.2.3.4','1.2.3\n',' 1.2.3',
   '01.2.3','1.02.3','1.2.03','1.2.3-','1.2.3-01','1.2.3-beta.09','1.2.3-a..b','1.2.3-a.',
   '1.2.3+','1.2.3+meta..data','1.2.3+bad+hash','1.2.3-x_y','1.2.3+bad/path','1.2.3?x']){
  assert.equal(valid(value),false,String(value));
  assert.throws(()=>compare(value,'1.0.0'),TypeError);
 }
 const order=['0.9.99','1.0.0-alpha','1.0.0-alpha.1','1.0.0-alpha.beta','1.0.0-beta','1.0.0-beta.2',
  '1.0.0-beta.11','1.0.0-rc.1','1.0.0','1.0.1','1.2.30','1.10.0','2.0.0','9007199254740992.0.0',
  '9007199254740993.0.0'];
 for(const [i,a] of order.entries())for(const [j,b] of order.entries()){
  assert.equal(compare(a,b),Math.sign(i-j),a+' vs '+b);
 }
 assert.equal(compare('v2.3.4-beta.10+sha','2.3.4-beta.10+other'),0);
 assert.equal(compare('1.2.3-9007199254740992','1.2.3-9007199254740993'),-1);
 assert.equal(compare('1.2.3-Z','1.2.3-a'),-1);
});

test('Repository names accept only an exact owner and project or canonical GitHub page',()=>{
 for(const name of [repo,'abc123/a_b-9.0','example/.github']){
  assert.equal(repository(name),name);
  assert.equal(repository('https://github.com/'+name),name);
 }
 for(const name of [null,{},'',repo+'/',repo+'#tag',repo+'?key=x',repo+'.git','@'+repo,' '+repo,
  repo+'\r\n','bad--owner/project','-bad/project','bad-/project','owner/..','owner/.',
  'owner/a%2fb','owner\\repo','owner/repo/../other','owner/repo/releases',
  'http://github.com/'+repo,'https://github.com.example/'+repo,'https://github.com@evil.invalid/'+repo,
  'https://github.com:443/'+repo,'a'.repeat(40)+'/x','a/'+'b'.repeat(101)]){
  assert.equal(repository(name),'',String(name));
  assert.throws(()=>github([],name),TypeError);
 }
 assert.throws(()=>github({message:'rate limit'},repo),TypeError);
});

test('Select the newest complete Windows release, regardless of date or prerelease ordering',()=>{
 const beta=release('v1.2.0-beta.10');
 const result=github([release('v1.1.9'),release('v2.0.0',{draft:true}),beta,release('1.2.0-beta.2')],repo);
 assert.deepEqual(result,{version:'1.2.0-beta.10',url:'https://github.com/'+repo+'/releases/tag/v1.2.0-beta.10',
  notes:'Updated.',sha256:digest});
 assert.equal(github([beta,release('1.2.0')],repo).version,'1.2.0');
 const plain=release('1.2.3',{body:null});
 delete plain.assets[0].digest;
 assert.deepEqual(github([plain],repo),{version:'1.2.3',notes:'',sha256:'',
  url:'https://github.com/'+repo+'/releases/tag/1.2.3'});
});

test('Setup uses the selected release tag, exact asset name and its own checksum',()=>{
 for(const tag of ['v1.2.0-beta.2','1.2.0+build.5']){
  const version=tag.replace(/^v/,''),item=release(tag);
  const name='Watchkeeper-Setup-'+version+'.exe';
  const setup={name,state:'uploaded',size:15,digest:'sha256:'+'A'.repeat(64),browser_download_url:'https://example.invalid/'};
  item.assets.unshift(setup);
  const download='https://github.com/'+repo+'/releases/download/'+tag+'/'+name;
  const found=github([item],repo);
  assert.equal(found.sha256,digest);
  assert.deepEqual(found.setup,{url:download,sha256:'a'.repeat(64)});
  delete setup.digest;
  assert.deepEqual(github([item],repo).setup,{url:download,sha256:''});
  assert.equal(github([item,release('2.0.0')],repo).setup,undefined);
  assert.equal(github([{...item,assets:[setup]}],repo),null);
 }
});

test('Incomplete, ambiguous or mismatched Setup assets leave a valid ZIP release unchanged',()=>{
 const item=release('v1.2.3'),expected=github([item],repo);
 const setup={name:'Watchkeeper-Setup-1.2.3.exe',state:'uploaded',size:100};
 for(const patch of [{state:'new'},{size:0},{size:'20'},{digest:'sha256:bad'},{name:'Watchkeeper-Setup-1.2.4.exe'},
  {name:'Watchkeeper-setup-1.2.3.exe'},{name:setup.name+'.zip'},{name:'../'+setup.name}]){
  assert.deepEqual(github([{...item,assets:[...item.assets,{...setup,...patch}]}],repo),expected);
 }
 assert.deepEqual(github([{...item,assets:[...item.assets,setup,setup]}],repo),expected);
});

test('Draft, partial, mismatched and malformed releases cannot supersede an available build',()=>{
 const fixture=release('v1.0.0'),asset=fixture.assets[0];
 const broken=[null,{},release('../../invalid'),release('1.2.3',{draft:'false'}),release('1.0.0',{body:{}}),
  release('1.0.0',{assets:[]}),release('1.0.0',{assets:null})];
 for(const patch of [{name:'Watchkeeper-Source-1.0.0.zip'},{name:'Watchkeeper-Windows-1.0.1.zip'},
  {state:'starter'},{state:undefined},{size:0},{size:-1},{size:'1024'},{digest:'sha256:abc'},{digest:{}}]){
  broken.push({...fixture,assets:[null,{...asset,...patch}]});
 }
 broken.push({...fixture,assets:[{...asset,state:'starter'},asset]});
 assert.equal(github([],repo),null);
 assert.equal(github(broken,repo),null);
 assert.equal(github([...broken,release('0.4.2')],repo).version,'0.4.2');
});

test('Only the configured release page is exposed and notes stay bounded plain text',()=>{
 const item=release('v2.1.0',{html_url:'https://example.invalid/',
  body:'<b>Hello</b>\r\n\u202e<img src=x onerror="bad()">Updated.\0'+'x'.repeat(7000)});
 item.assets[0].browser_download_url='file:///unknown';
 item.assets[0].digest='sha256:'+digest.toUpperCase();
 const result=github([item],'https://github.com/'+repo);
 assert.equal(result.url,'https://github.com/'+repo+'/releases/tag/v2.1.0');
 assert.equal(result.sha256,digest);
 assert.ok(result.notes.startsWith('Hello\nUpdated.'));
 assert.ok(result.notes.length<=4000);
 assert.doesNotMatch(result.notes,/[<>\x00\r\u202e]/);
});

test('Beta 12 sees Beta 13 only after publication',()=>{
 const old=release('v0.1.0-beta.12'),clock=release('v0.1.0-beta.13');
 assert.equal(github([old,{...clock,draft:true}],repo).version,'0.1.0-beta.12');
 assert.equal(github([old,clock],repo).version,'0.1.0-beta.13');
});
