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
