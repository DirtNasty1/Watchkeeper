// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Dashboard geometry, independent of the DOM. Positions are zero based.
(function(root){
 const columns=24,gap=8,maxHeight=36,maxStart=96;
 // Minimum height, preferred width and height when adding a panel.
 const sizes={
  map:[15,14,24],return:[4,8,4],route:[4,8,5],nearby:[5,8,6],
  tanks:[6,8,9],voyage:[4,8,5],pack:[5,8,10],ship:[6,8,10],
  pinned:[5,8,8],quests:[6,8,12]
 };
 const known=id=>typeof id==='string'&&Object.hasOwn(sizes,id);
 const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
 const whole=(n,fallback)=>Number.isFinite(n)?Math.round(n):fallback;
 const board=width=>Number.isFinite(width)&&width>0?width:1024;
 function minWidth(id,width){
  // A span of n covers n pitches minus the trailing gap.
  return clamp(Math.ceil(columns*((id==='map'?335:250)+gap)/(board(width)+gap)),1,columns);
 }
 const minHeight=id=>known(id)?sizes[id][0]:4;
 const end=r=>r.y+r.h;
 const right=r=>r.x+r.w;
 const intersects=(a,b)=>a.x<right(b)&&right(a)>b.x&&a.y<end(b)&&end(a)>b.y;
 const fits=(row,others)=>!others.some(p=>intersects(p,row));
 function bounded(row,width){
  const id=row.id;
  const w=clamp(whole(row.w,sizes[id][1]),minWidth(id,width),columns);
  const h=clamp(whole(row.h,sizes[id][2]),minHeight(id),maxHeight);
  return {id,x:clamp(whole(row.x,0),0,columns-w),y:Math.max(0,whole(row.y,0)),w,h};
 }

 // Drop collisions only as far as necessary. Keep the caller's array order
 // stable for keyboard focus and leave every intentional gap in place.
 function settle(rows,anchor,old){
  const placed=anchor?[anchor]:[];
  const pending=rows.filter(r=>r!==anchor).sort((a,b)=>a.y-b.y);
  for(const row of pending){
   // Bound corrupt storage while allowing a long stack on narrow screens.
   row.y=Math.min(row.y,Math.max(maxStart,...placed.map(end)));
   const sideways=!anchor||intersects(row,anchor)&&(right(row)<=old.x||row.x>=right(old));
   if(sideways&&!fits(row,placed)){
    // A narrower window or a horizontal resize can make siblings overlap.
    // Slide into a free slot on this row before adding more vertical scroll.
    const others=rows.filter(p=>p!==row);
    const start=row.x;
    for(let d=1;d<=columns-row.w;d++){
     const x=[start+d,start-d].find(x=>x>=0&&x+row.w<=columns&&fits({...row,x},others));
     if(x!==undefined){row.x=x;break}
    }
   }
   for(;;){
    const blocker=placed.find(p=>intersects(p,row));
    if(!blocker)break;
    row.y=end(blocker);
   }
   placed.push(row);
  }
  return rows;
 }
 function normalize(input,width){
  const rows=[],seen=new Set();
  if(Array.isArray(input)){
   // Only ten registered IDs are possible, even in a damaged preference.
   for(const row of input.slice(0,100)){
    if(!known(row?.id)||seen.has(row.id))continue;
    seen.add(row.id);
    rows.push(bounded(row,width));
   }
  }
  return settle(rows);
 }

 function defaults(mode,width){
  const mapMin=minWidth('map',width),otherMin=minWidth('pack',width);
  const stacked=mapMin+otherMin>columns;
  const two=mode==='explore'&&board(width)>=950&&mapMin+2*otherMin<=columns;
  const desired=mode==='explore'?9:mode==='aboard'?14:16;
  const w=stacked?columns:clamp(desired,mapMin,columns-(two?2:1)*otherMin);
  const rows=[{id:'map',x:0,y:0,w,h:24}];
  function stack(x,span,panels){
   let y=stacked?24:0;
   for(const [id,h] of panels){
    rows.push({id,x,y,w:span,h});
    y+=h;
   }
  }
  const x=stacked?0:w,side=columns-x;
  if(two){
   const first=Math.floor(side/2);
   stack(x,first,[['return',4],['nearby',6],['tanks',9],['voyage',5]]);
   stack(x+first,side-first,[['pack',11],['quests',13]]);
  }else if(mode==='explore'){
   stack(x,side,[['return',4],['pack',10],['nearby',6],['tanks',8],['quests',11],['voyage',5]]);
  }else if(mode==='aboard'){
   stack(x,side,[['pack',8],['ship',10],['tanks',8],['quests',10],['voyage',5]]);
  }else{
   stack(x,side,[['tanks',9],['nearby',6],['quests',9],['voyage',5]]);
  }
  return rows;
 }

 // Try trading places when the covered panels fit inside the old footprint.
 // This also lets the map trade sides with a whole column of smaller boxes.
 function swap(rows,target,old){
  const hits=rows.filter(p=>p!==target&&intersects(target,p));
  if(!hits.length)return true;
  const dx=old.x-Math.min(...hits.map(p=>p.x));
  const dy=old.y-Math.min(...hits.map(p=>p.y));
  const moved=hits.map(p=>({...p,x:p.x+dx,y:p.y+dy}));
  if(moved.some(p=>right(p)>right(old)||end(p)>end(old)||intersects(target,p)))return false;
  hits.forEach((p,i)=>Object.assign(p,moved[i]));
  return true;
 }
 function change(input,id,patch,width){
  const rows=normalize(input,width),row=rows.find(p=>p.id===id);
  if(!row||!patch)return rows;
  const old={...row};
  const x=whole(patch.x,row.x);
  const y=clamp(whole(patch.y,row.y),0,Math.max(maxStart,...rows.filter(p=>p!==row).map(end)));
  // A right-hand resize stays anchored on the left. A left-hand resize
  // supplies both x and w to keep the opposite edge fixed.
  const limit=Number.isFinite(patch.x)?columns:columns-row.x;
  const w=Math.min(whole(patch.w,row.w),limit),h=whole(patch.h,row.h);
  Object.assign(row,bounded({id,x,y,w,h},width));
  // Resizing a shared edge shouldn't send an entire column below the map.
  // Trim only the intersected edge if the neighboring panel has room.
  if(row.w>old.w){
   for(const adjacent of rows){
    if(adjacent===row||!intersects(row,adjacent))continue;
    const min=minWidth(adjacent.id,width);
    if(adjacent.x>=right(old)&&right(adjacent)-right(row)>=min){
     adjacent.w=right(adjacent)-right(row);
     adjacent.x=right(row);
    }else if(right(adjacent)<=old.x&&row.x-adjacent.x>=min){
     adjacent.w=row.x-adjacent.x;
    }
   }
  }
  if(old.w!==row.w||old.h!==row.h||!swap(rows,row,old))
   settle(rows,row,old);
  // A move deep in a very long stack can open a gap beyond the normal
  // editing range. Apply the same boundary as a subsequent restore.
  return rows.some(p=>p.y>maxStart)?settle(rows):rows;
 }

 function add(input,id,width){
  const rows=normalize(input,width);
  if(!known(id)||rows.some(p=>p.id===id))return rows;
  const row=bounded({id},width),min=minWidth(id,width);
  // The first free rectangle begins at the top or below an existing panel.
  const starts=[0,...rows.map(end)].sort((a,b)=>a-b);
  for(const y of starts){
   for(let x=0;x<=columns-min;x++){
    const p={id,x,y,w:min,h:minHeight(id)};
    if(!fits(p,rows))continue;
    while(p.w<row.w&&right(p)<columns&&fits({...p,w:p.w+1},rows))p.w++;
    while(p.h<row.h&&fits({...p,h:p.h+1},rows))p.h++;
    return [...rows,p];
   }
  }
  return rows;
 }
 const api={defaults,normalize,change,add,minWidth,minHeight};
 root.LayoutGrid=api;
 if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window==='object'?window:globalThis);
