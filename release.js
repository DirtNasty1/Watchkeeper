// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Shared by the viewer, release tooling and tests. No network or file access.
(function(root){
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
  const name=value;
  const parts=name.split('/');
  if(parts.length!==2)return '';
  const [owner,project]=parts;
  if(owner.length>39||!/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(owner))return '';
  if(!/^[A-Za-z0-9_.-]{1,100}$/.test(project)||/^\.+$|\.git$/i.test(project))return '';
  return name;
 }
 const api={compare,valid};
 root.WatchkeeperRelease=api;
 if(typeof module==='object'&&module.exports)module.exports={...api,repository};
})(typeof window==='object'?window:globalThis);
