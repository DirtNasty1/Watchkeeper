// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
test('Nexus viewer keeps requests local and has no update or submission endpoints',()=>{
 const files=fs.readdirSync(__dirname).filter(f=>/\.(js|html|css)$/.test(f));
 assert.ok(files.includes('feedback.js')&&files.includes('app.js')&&files.includes('updates.js'));
 for(const file of files){
  const src=read(file).replace(/^\s*\/\/.*$/gm,'');
  assert.doesNotMatch(src,/WebSocket|sendBeacon|XMLHttpRequest|EventSource|window\.open\s*\(|\/api\/(?:updates|install-update|report\/(?:submit|send))|https?:\/\/(?!watchkeeper\.invalid|www\.w3\.org\/)/i,file);
  for(const [,url] of src.matchAll(/\bfetch\s*\(\s*([^,\n]+)/g)){
   assert.ok(/^['"]\/api\//.test(url)||(file==='feedback.js'&&url==='path'),file+' '+url);
  }
 }
 const feedback=read('feedback.js');
 for(const [,p] of feedback.matchAll(/await post\(([^,]+)/g))assert.match(p,/^'\/api\/report\/(preview|export|shots\/(capture|attach|remove))'$/);
 assert.match(feedback,/\/api\/report\/export/);
 assert.match(read('updates.js'),/Manual updates/);
});
test('Native host confines WebView requests, refuses new windows and contains no transport',()=>{
 const src=read('desktop/Watchkeeper.cs');
 for(const value of ['a.Cancel=a.Uri!=Origin','NewWindowRequested+=(s,a)=>{a.Handled=true;', 'AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All)',"connect-src 'self'",'body==null?404:200','api/report/export','api/update-info','api/live','api/state'])assert.ok(src.includes(value),value);
 for(const f of fs.readdirSync(path.join(__dirname,'desktop')).filter(f=>/\.cs$/.test(f)&&!f.startsWith('Test'))){
  assert.doesNotMatch(read('desktop/'+f),/System\.Net|HttpClient|WebClient|WebRequest|TcpClient|UdpClient|api\/updates|api\/report\/(?:submit|send)/i,f);
 }
 assert.match(read('desktop/ReleaseFeed.cs'),/repository="",canInstall=false/);
});
test('Release build cannot configure a relay and ships local notes only',()=>{
 const src=read('desktop/build.ps1');
 for(const value of ["$Repository=''","$RelayUrl=''","if($RelayUrl -or $RelayTest){throw"])assert.ok(src.includes(value),value);
 assert.ok(!src.includes('System.Net.Http.dll'));
 assert.ok(!read('package-source.ps1').includes("'relay/"));
 const notes=read('release-notes.md');
 assert.equal((notes.match(/^[-*] /gm)||[]).length,3);
 assert.doesNotMatch(notes,/https?:\/\//);
});
