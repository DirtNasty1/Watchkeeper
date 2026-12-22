// SPDX-License-Identifier: GPL-3.0-or-later
// Plain-text clipboard drafts stay on this device.
'use strict';
(function(root){
 function prepare(kind,title,details,version){
  if(kind!=='bug' && kind!=='suggestion')throw Error('Choose a feedback type.');
  if(typeof title!=='string' || typeof details!=='string' || !title.trim() || !details.trim())
   throw Error('Enter a summary and a description.');
  if(title.length>100 || details.length>3000)throw Error('Use up to 100 characters for the title and 3,000 for the description.');
  if(/[\r\n]/.test(title) || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(title+details))
   throw Error('Remove control characters from your draft.');
  const subject=(kind==='bug'?'[Bug] ':'[Suggestion] ')+title.trim();
  const build=typeof version==='string' && /^[0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.-]+)?$/.test(version) && version.length<=80
   ?'Watchkeeper v'+version:'Watchkeeper (version unavailable)';
  const body=details.trim().replace(/\r\n?/g,'\n')+'\n\n'+build;
  const text=subject+'\n\n'+body;
  return {text};
 }
 root.WatchkeeperFeedback={prepare};
 if(typeof module==='object' && module.exports)module.exports=root.WatchkeeperFeedback;
})(typeof window==='object'?window:globalThis);
