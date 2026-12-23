// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
(function(root){
 const finite=Number.isFinite;
 const position=p=>p&&finite(p.x)&&finite(p.y);
 const valid=p=>p&&finite(p.forward)&&finite(p.starboard)&&Math.abs(p.forward)<50&&Math.abs(p.starboard)<25;
 // Saves and the live reader may differ by an underscore, never by the sign.
 const idKey=id=>typeof id==='string'?id.replace(/(_C)_(?=-?\d{1,20}$)/,'$1'):'';
 const heading=frame=>finite(frame?.vessel?.yaw)?frame.vessel.yaw:frame?.boat?.yaw;
 // World X and Y use chart cells (100 metres). Z and attachments use metres.
 // Rotate into the vessel frame. Positive Y is starboard, positive X is forward.
 function local(p,frame){
  const boat=frame?.boat,yaw=heading(frame);
  if(!position(p)||!position(boat)||!finite(yaw))return null;
  const a=yaw*Math.PI/180,dx=(p.x-boat.x)*100,dy=(p.y-boat.y)*100;
  return {forward:dx*Math.cos(a)+dy*Math.sin(a),starboard:dy*Math.cos(a)-dx*Math.sin(a),
   up:finite(p.z)&&finite(boat.z)?p.z-boat.z:null};
 }
 function playerPoint(frame,manifest){
  if(frame?.vessel?.driving===true||manifest?.aboard===false)return null;
  const p=local(frame?.player,frame);
  if(!valid(p)||Math.abs(p.forward)>18||Math.abs(p.starboard)>7.5||
   (finite(p.up)&&(p.up< -6||p.up>12)))return null;
  return {...p,yaw:finite(frame.player.yaw)?frame.player.yaw-heading(frame):null};
 }
 const gap=(a,b)=>Math.hypot(a.forward-b.forward,a.starboard-b.starboard);
 // A Beta 6 scan captures the barge and the cargo on the same game tick.
 // Older scans only have a safe reference if the barge was nearly still.
 function inventoryFrame(manifest,pose){
  if(manifest?.storageVersion===2)return manifest.boat?{boat:manifest.boat}:null;
  const speed=pose?.vessel?.speed;
  return pose&&manifest?.session&&pose.session===manifest.session&&
   Math.abs(pose.at-manifest.at*1000)<1800&&
   (finite(speed)?Math.abs(speed)<.25:pose.vessel?.driving===false)?pose:null;
 }
 // Loose cargo has no attachment in the save. Estimate membership only for
 // those boxes, in metres relative to the barge, with no player proximity
 // or dashboard hysteresis. Known ship and shore attachments take priority.
 function classify(inventory,savedBoat,liveFrame){
  const boxes=inventory?.boxes;
  if(!boxes?.some(b=>b.loose||b.parentBox))return inventory;
  const children=new Map(),points=new Map(),resolved=new Map(),queue=[],upper=[];
  function accept(box,estimated){
   const point=points.get(box);
   resolved.set(box,{...box,aboard:true,...(estimated?{estimatedAboard:true}:{}),
    ...(valid(point)?{deckOffset:point}:{})});
   queue.push(box);
  }
  for(const box of boxes){
   const p=box.live?(box.livePosition?local(box,liveFrame):null):local(box,{boat:savedBoat});
   points.set(box,p);
   if(typeof box.aboard==='boolean'){queue.push(box);continue}
   if(box.parentBox){
    const key=idKey(box.parentBox);
    if(!children.has(key))children.set(key,[]);
    children.get(key).push(box);
    continue;
   }
   // Allow the measured deck and hold, including the negative Z of the
   // lower deck. Higher loose tiers need a supporting box in the same scan.
   if(!box.loose||!valid(p)||!finite(p.up)||Math.abs(p.forward)>15.25||
      Math.abs(p.starboard)>6.1||p.up< -4.5||p.up>8)continue;
   if(p.up<=1.5)accept(box,true);
   else upper.push(box);
  }
  // Follow links outward from known roots. Cycles and missing parents
  // have no root and never enter the queue. Each box is counted once.
  for(const base of queue){
   const root=resolved.get(base)||base,foot=points.get(base);
   for(const child of children.get(idKey(base.id))||[]){
    if(resolved.has(child))continue;
    if(!root.aboard){
     resolved.set(child,{...child,aboard:false});
     queue.push(child);
     continue;
    }
    // Never give a live box a stale parent from the last save. A child
    // without a live reading can still use a confirmed mounting point.
    if(!!base.live!==!!child.live&&(child.live||root.estimatedAboard))continue;
    const top=points.get(child);
    if((top&&!valid(top))||(foot&&!valid(foot)))continue;
    if(foot&&top&&(gap(foot,top)>3||
       (finite(foot.up)&&finite(top.up)&&Math.abs(foot.up-top.up)>3)))continue;
    accept(child,root.estimatedAboard);
   }
   if(!root.aboard||!valid(foot)||!finite(foot.up))continue;
   for(const box of upper){
    if(resolved.has(box)||!!box.live!==!!base.live)continue;
    const top=points.get(box),rise=top.up-foot.up;
    if(rise>.3&&rise<=2.5&&gap(foot,top)<.75)accept(box,true);
   }
  }
  return resolved.size?{...inventory,boxes:boxes.map(b=>resolved.get(b)||b)}:inventory;
 }
 function locate(box,old,saved,pose){
  if(box?.aboard!==true)return null;
  if(valid(box.deckOffset))return {...box.deckOffset,source:box.live?'Live estimate':'Saved estimate'};
  if(box.estimatedAboard)return null;
  const fixed=old?.aboard===true&&valid(old.shipLocal)?old.shipLocal:null;
  const prior=fixed||(old?.aboard===true?local(old,saved):null);
  if(box.livePosition&&pose){
   const p=local(box,pose);
   if(valid(p)&&Math.abs(p.forward)<22&&Math.abs(p.starboard)<10){
    // A stable attachment is more accurate than a projection through waves.
    // Use the new reading if the box moved or changed height since the save.
    if(fixed&&gap(p,fixed)<.4&&(!finite(p.up)||Math.abs(p.up-fixed.up)<.5))
     return {...fixed,source:'Live match'};
    return {...p,source:'Live estimate'};
   }
  }
  return valid(prior)?{...prior,source:fixed?'Saved position':'Saved estimate'}:null;
 }
 function model(id,inventory,saved,live,manifest,pose){
  const key=idKey(id),boxes=inventory?.boxes||[];
  // A null ID requests the whole deck, with no destination or guidance line.
  const box=id===null?null:boxes.find(b=>idKey(b.id)===key);
  if(id!==null&&box?.aboard!==true)return {box,points:[]};
  const previous=new Map((inventory?.boxMatch===false?[]:saved?.inventory?.boxes||[]).map(b=>[idKey(b.id),b]));
  // The inventory clock is coarser than the vessel feed. Never pair a later
  // pose with the same scan or subtract the boat's travel from a fixed box.
  const paired=live?.session&&live.session===manifest?.session?inventoryFrame(manifest,pose):null;
  const points=[];
  let target=null;
  for(const b of boxes){
   if(b.aboard!==true)continue;
   const p=locate(b,b.live?previous.get(idKey(b.id)):b,saved,paired);
   if(!p)continue;
   const pt={...p,box:b};
   if(b===box)target=pt;
   points.push(pt);
  }
  const player=playerPoint(live||saved,manifest);
  const stack=target&&finite(target.up)?points.filter(p=>p!==target&&finite(p.up)&&
   gap(p,target)<.75&&Math.abs(p.up-target.up)>.55).sort((a,b)=>Math.abs(a.up-target.up)-Math.abs(b.up-target.up))[0]:null;
  return {box,points,target,stack,player,livePlayer:!!live};
 }
 const n=v=>+v.toFixed(2);
 const m=v=>Math.abs(v).toFixed(1)+' m';
 function direction(p){
  const x=p.starboard,y=p.forward;
  return {side:Math.abs(x)<.25?'Centerline':x<0?'Port · left':'Starboard · right',
   length:Math.abs(y)<.25?'Midship':y>0?'Toward bow':'Toward stern'};
 }
 // Use the same paired pose as the locator. Height alone cannot identify a deck.
 function labelPositions(inventory,saved,live,manifest,pose){
  if(!inventory?.boxes?.length)return inventory;
  const labels=new Map();
  for(const p of model(null,inventory,saved,live,manifest,pose).points){
   const d=direction(p);
   labels.set(p.box,d.side.split(' · ')[0]+' · '+d.length);
  }
  if(!labels.size)return inventory;
  return {...inventory,boxes:inventory.boxes.map(b=>labels.has(b)?{...b,location:labels.get(b)}:b)};
 }
 function marker(x,y,selected){
  return selected?`<g transform="translate(${n(x)} ${n(y)})"><circle r="15" fill="#ffbc6826" stroke="#ffbc68" stroke-width="1.6"/><rect x="-6" y="-6" width="12" height="12" rx="2" fill="#ffbd70" stroke="#26170b" stroke-width="2"/><path d="M0 -20v7 M0 13v7 M-20 0h7 M13 0h7" stroke="#ffcf99" stroke-width="1.6"/></g>`:
   `<rect x="${n(x-4)}" y="${n(y-4)}" width="8" height="8" rx="1.7" fill="#5492ac" stroke="#9ccce1" stroke-width=".8"/>`;
 }
 function person(x,y,player){
  return `<g transform="translate(${n(x)} ${n(y)})">${finite(player.yaw)?`<path d="M0 -12L8 9L0 5L-8 9Z" transform="rotate(${n(player.yaw%360)})" fill="#64e7ce" stroke="#061b24" stroke-width="2"/>`:'<circle r="5.5" fill="#64e7ce" stroke="#06222b" stroke-width="2"/>'}</g>`;
 }
 function plan({points,target,player}){
  const all=player?[...points,player]:points;
  const extent=(key,min)=>Math.max(min,...all.map(p=>Math.abs(p[key])+1.4));
  const half=extent('starboard',7.9),length=extent('forward',17);
  const scale=Math.min(99/half,185/length);
  const X=p=>150+p.starboard*scale,Y=p=>222-p.forward*scale;
  const w=n(half*scale),h=n(length*scale);
  // Size the schematic around the measured cargo. It does not imply a room outline.
  const ship=`M ${150-w} ${222-h+29} L ${150-w+21} ${222-h} H ${150+w-21} L ${150+w} ${222-h+29} V ${222+h-14} L ${150+w-14} ${222+h} H ${150-w+14} L ${150-w} ${222+h-14}Z`;
  const s=n(scale*2);
  return `<svg class="deckPlan" viewBox="0 0 300 444" role="img" aria-label="Top view of ship with the bow up and selected box in gold">
  <defs><pattern id="deckGrid" width="${s}" height="${s}" x="150" y="222" patternUnits="userSpaceOnUse"><path d="M0 ${s}V0H${s}" fill="none" stroke="#305260" stroke-width="1.1"/></pattern></defs>
  <path d="${ship}" fill="#122d3a" stroke="#7191a0" stroke-width="1.4"/>
  <path d="${ship}" fill="url(#deckGrid)"/>
  <path d="M150 ${222-h}V${222+h} M${150-w} 222H${150+w}" stroke="#78aec5" opacity=".68" stroke-dasharray="5 4"/>
  <path d="M142 ${237-h}l8 -6 8 6" fill="none" stroke="#9fc8d6" stroke-width="2"/>
  <g class="deckLabels" text-anchor="middle"><text x="150" y="23">BOW</text><text x="150" y="432">STERN</text>
  <text transform="translate(26 222) rotate(-90)">PORT</text><text transform="translate(274 222) rotate(90)">STARBOARD</text></g>
  ${points.filter(p=>p!==target).map(p=>marker(X(p),Y(p),false)).join('')}
  ${player?`<path d="M${n(X(player))} ${n(Y(player))}L${n(X(target))} ${n(Y(target))}" stroke="#64e7ce" stroke-dasharray="4 4" stroke-width="1.4"/>${person(X(player),Y(player),player)}`:''}
  ${marker(X(target),Y(target),true)}</svg>`;
 }
 function profile({target,points,player}){
  if(!finite(target.up))return '';
  const rows=points.filter(p=>finite(p.up)),all=finite(player?.up)?[...rows,player]:rows;
  const top=Math.max(0,...all.map(p=>p.up)),base=Math.min(-1,...all.map(p=>p.up));
  const length=Math.max(16,...all.map(p=>Math.abs(p.forward)));
  const X=p=>166+133*p.forward/length,Y=p=>24+75*(top-p.up)/(top-base);
  return `<svg class="deckProfile" viewBox="0 0 332 138" role="img" aria-label="Height of the box seen from the side, bow to the right">
   <path d="M12 12H320L305 111H27Z" fill="#112c38" stroke="#426776"/>
   <path d="M166 12V111 M23 ${n(Y(target))}H309" stroke="#638999" stroke-dasharray="4 4"/>
   ${rows.filter(p=>p!==target).map(p=>marker(X(p),Y(p),false)).join('')}
   ${finite(player?.up)?person(X(player),Y(player),{yaw:null}):''}
   ${marker(X(target),Y(target),true)}
   <g class="deckLabels"><text x="21" y="131">STERN</text><text x="311" y="131" text-anchor="end">BOW</text></g></svg>`;
 }
 function render(view,item,escape){
  const {box,target,player,stack}=view;
  if(!target){
   const reason=!box?'This box is no longer in the current inventory.':box.aboard!==true?
    'This box is no longer confirmed aboard. Check its location on the chart.':
    'No reliable ship position yet. Stop the boat for a fresh reading or wait for a new save.';
   return `<p class="deckMissing">${reason}</p>`;
  }
  const match=item&&box.items?.find(i=>i.id===item.id);
  const itemName=match?.name||item?.name;
  const itemLine=item?`<div class="deckMatch">${root.ItemIcons.render(itemName)}<strong>${escape(itemName)} <small>${box.live?'Live':'Saved'}</small></strong><b>${match?'× '+match.count.toLocaleString('en-US'):'No longer listed'}</b></div>`:'';
  const d=direction(target);
  const height=finite(player?.up)&&finite(target.up)?target.up-player.up:null;
  const level=height===null?'':Math.abs(height)<.4?'Near your marker’s height':m(height)+(height>0?' above':' below')+' your marker';
  const near=player?gap(target,player):null;
  const stacked=stack?`<div class="deckStack">${target.up>stack.up?'Upper':'Lower'} box · ${m(target.up-stack.up)} ${target.up>stack.up?'above':'below'} ${escape(stack.box.name)}</div>`:'';
  return `<div class="deckColumns"><div class="deckPlot">${plan(view)}</div>
  <div class="deckDetails">${itemLine}
   <div class="deckMeta"><span class="eyebrow">Box position</span><span class="deckBadge ${target.source.startsWith('Live')?'mint':''}">${target.source}</span></div>
   <div class="deckMeasures"><div>${d.side}<strong>${m(target.starboard)}</strong></div><div>${d.length}<strong>${m(target.forward)}</strong></div></div>
   <div class="deckNote">Measured from the ship’s center point.</div>
   ${player?`<div class="deckRange"><b>${near<.35?'Directly in line':m(near)+' horizontally'}</b>${level?`<span>${level}</span>`:''}</div>`:''}
   ${finite(target.up)?`<div class="eyebrow">Side view</div>${profile(view)}`:''}
   ${stacked}
   <div class="deckKey"><span>Selected</span><span>Other boxes</span>${player?`<span>${view.livePlayer?'You':'Saved player'}</span>`:''}</div>
   <div class="deckNote">Schematic only. Heights are approximate.</div>
  </div></div>`;
 }
 root.Deck={labelPositions,model,render,local,direction,inventoryFrame,classify,boxKey:idKey};
})(typeof window==='object'?window:globalThis);
