// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Shared by the viewer, release tooling and tests. No network or file access.
(function(root){
 const prefix='https://github.com/';
 const numeric=/^[0-9]+$/;
 function parse(value){
  if(typeof value!=='string')return null;
  const match=/^v?([0-9]+)\.([0-9]+)\.([0-9]+)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/.exec(value);
  if(!match)return null;
  const core=match.slice(1,4),pre=match[4]?.split('.')||[];
  if(core.some(n=>/^0[0-9]/.test(n))||pre.some(s=>!s||/^0[0-9]+$/.test(s)))return null;
  if(match[5]?.split('.').some(s=>!s))return null;
  return {core,pre,version:value.replace(/^v/,'')};
 }
 const valid=value=>!!parse(value);
 function identifier(a,b){
  if(a===b)return 0;
  const na=numeric.test(a),nb=numeric.test(b);
  if(na!==nb)return na?-1:1;
  // Compare decimal strings exactly, even beyond Number.MAX_SAFE_INTEGER.
  if(na&&a.length!==b.length)return a.length<b.length?-1:1;
  return a<b?-1:1;
 }
 function compare(left,right){
  const a=parse(left),b=parse(right);
  if(!a||!b)throw new TypeError('Invalid release version.');
  for(let i=0;i<3;i++){
   const order=identifier(a.core[i],b.core[i]);
   if(order)return order;
  }
  if(!a.pre.length||!b.pre.length)return Math.sign(b.pre.length-a.pre.length);
  for(let i=0;i<Math.min(a.pre.length,b.pre.length);i++){
   const order=identifier(a.pre[i],b.pre[i]);
   if(order)return order;
  }
  return Math.sign(a.pre.length-b.pre.length);
 }
 // Validate the original text before any URL parser can normalize it.
 function repository(value){
  if(typeof value!=='string')return '';
  const name=value.startsWith(prefix)?value.slice(prefix.length):value;
  const parts=name.split('/');
  if(parts.length!==2)return '';
  const [owner,project]=parts;
  if(owner.length>39||!/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(owner))return '';
  if(!/^[A-Za-z0-9_.-]{1,100}$/.test(project)||/^\.+$|\.git$/i.test(project))return '';
  return name;
 }
 function requireRepo(value){
  const repo=repository(value);
  if(!repo)throw new TypeError('Invalid GitHub repository.');
  return repo;
 }
 const page=(repo,tag)=>prefix+repo+'/releases/tag/'+tag;
 // Return bounded plain text for textContent. Never interpret release notes as HTML.
 function notes(text){
  return (text||'').slice(0,4000).replace(/\r\n?/g,'\n')
   .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,'')
   .replace(/<[^<>]*>/g,'').replace(/[<>]/g,'').trim();
 }
 // An empty checksum permits manual downloads. Invalid or missing assets return null.
 function checksum(asset){
  if(asset?.state!=='uploaded'||asset.size!==undefined&&(!Number.isSafeInteger(asset.size)||asset.size<=0))return null;
  if(asset.digest==null)return '';
  return typeof asset.digest==='string'&&/^sha256:[a-fA-F0-9]{64}$/.test(asset.digest)
   ?asset.digest.slice(7).toLowerCase():null;
 }
 function github(releases,repo){
  const source=requireRepo(repo);
  if(!Array.isArray(releases))throw new TypeError('Invalid GitHub releases response.');
  let best=null;
  for(const release of releases){
   if(!release||release.draft!==false||!Array.isArray(release.assets))continue;
   const tag=release.tag_name,parsed=parse(tag);
   if(!parsed||release.body!=null&&typeof release.body!=='string')continue;
   const {version}=parsed;
   if(best&&compare(version,best.version)<=0)continue;
   const name='Watchkeeper-Windows-'+version+'.zip';
   const sha256=checksum(release.assets.find(a=>a?.name===name));
   if(sha256===null)continue;
   // Neither a release's html_url nor its assets can redirect the viewer.
   best={version,notes:notes(release.body),url:page(source,tag),sha256};
   const setupName='Watchkeeper-Setup-'+version+'.exe';
   const setup=release.assets.filter(a=>a?.name===setupName);
   const hash=setup.length===1?checksum(setup[0]):null;
   if(hash!==null)best.setup={url:prefix+source+'/releases/download/'+tag+'/'+setupName,sha256:hash};
  }
  return best;
 }
 const api={compare,valid,repository,github};
 root.WatchkeeperRelease=api;
 if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window==='object'?window:globalThis);
