// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {compare,valid,repository}=require('./release.js');
const repo='Example-Team/Watchkeeper';
test('Browser and CommonJS use the same version and release rules',()=>{
 const window={};
 vm.runInNewContext(fs.readFileSync(require.resolve('./release.js'),'utf8'),{window});
 const api=window.WatchkeeperRelease;
 assert.equal(api.valid('v1.2.3'),true);
 assert.equal(api.repository,undefined);
 assert.equal(api.compare('v1.0.0','1.0.0+4'),0);
 assert.equal(api.github,undefined);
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

test('Release tooling accepts only an exact owner and project',()=>{
 for(const name of [repo,'abc123/a_b-9.0','example/.github']){
  assert.equal(repository(name),name);
  assert.equal(repository('https://github.com/'+name),'');
 }
 for(const name of [null,{},'',repo+'/',repo+'#tag',repo+'?key=x',repo+'.git','@'+repo,' '+repo,
  repo+'\r\n','bad--owner/project','-bad/project','bad-/project','owner/..','owner/.',
  'owner/a%2fb','owner\\repo','owner/repo/../other','owner/repo/releases',
  'http://github.com/'+repo,'https://github.com.example/'+repo,'https://github.com@evil.invalid/'+repo,
  'https://github.com:443/'+repo,'a'.repeat(40)+'/x','a/'+'b'.repeat(101)]){
  assert.equal(repository(name),'',String(name));

 }

});
