// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Dashboard geometry, independent of the DOM. Positions are zero based.
(function(root){
 const columns=24,gap=8,maxHeight=36,maxStart=96;
 // Minimum height, preferred width and height when adding a panel.
 const sizes={
  map:[13,14,24],gauges:[6,8,8],locator:[12,9,24],return:[4,8,4],route:[4,8,5],nearby:[5,8,6],
  tanks:[6,8,9],reserves:[16,8,17],voyage:[4,8,5],humans:[9,8,9],pack:[5,8,10],ship:[6,8,10],
  pinned:[5,8,8],quests:[6,8,12]
 };
 const known=id=>typeof id==='string'&&Object.hasOwn(sizes,id);
 const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
 const whole=(n,fallback)=>Number.isFinite(n)?Math.round(n):fallback;
 const board=width=>Number.isFinite(width)&&width>0?width:1024;
 function minWidth(id,width,compact=false){
  // A span of n covers n pitches minus the trailing gap.
  const compactDial=compact&&['gauges','route','tanks'].includes(id);
  const min=id==='map'?335:compactDial?222:250;
  return clamp(Math.ceil(columns*(min+gap)/(board(width)+gap)),1,columns);
 }
 const minHeight=id=>known(id)?sizes[id][0]:4;
 const end=r=>r.y+r.h;
 const right=r=>r.x+r.w;
 const intersects=(a,b)=>a.x<right(b)&&right(a)>b.x&&a.y<end(b)&&end(a)>b.y;
 const fits=(row,others)=>!others.some(p=>intersects(p,row));
 function bounded(row,width){
  const id=row.id;
  // Only explicit fine-placement layouts opt in to eighths of a grid cell.
  // Binary fractions keep repeated collision checks and restoration exact.
  const unit=row.fine===true?fine:whole;
  const w=clamp(unit(row.w,sizes[id][1]),minWidth(id,width,row.compact===true),columns);
  const h=clamp(unit(row.h,sizes[id][2]),minHeight(id),maxHeight);
  const box={id,x:clamp(unit(row.x,0),0,columns-w),y:Math.max(0,unit(row.y,0)),w,h};
  if(row.fine===true)box.fine=true;
  if(row.compact===true&&['gauges','route','tanks'].includes(id))box.compact=true;
  return box;
 }
 function fine(n,fallback){return Number.isFinite(n)?Math.round(n*8)/8:fallback}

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
   // Only registered IDs are possible, even in a damaged preference.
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

 // Presets share geometry with the editor. 24 rows fill one window.
 function helm(mode,width,withPins=false){
  const m=minWidth('map',width),n=minWidth('pack',width);
  const rows=[];
  function add(id,x,y,w,h){rows.push({id,x,y,w,h})}
  function stack(x,y,w,...panels){
   for(const [id,h] of panels){add(id,x,y,w,h);y+=h}
  }
  if(mode==='sailing'){
   const inset=withPins&&m+n<=24?Math.max(6,n):0;
   // Only the three instruments have a compact variant. Keep Classic's
   // minimum width, and preserve the preset through editor save/restore.
   const compact=n>8&&minWidth('gauges',width,true)<=8;
   const split=compact?14:16;
   add('map',0,0,24-inset,split);
   if(inset)add('pinned',24-inset,0,inset,split);
   if(n<=8||compact){
    for(const [i,id] of ['gauges','route','tanks'].entries()){
     add(id,i*8,split,8,24-split);
     if(compact)rows.at(-1).compact=true;
    }
   }else if(n<=12){
    add('gauges',0,16,12,9);add('route',12,16,12,9);add('tanks',0,25,24,9);
   }else stack(0,16,24,['gauges',9],['route',7],['tanks',10]);
  }else if(m+2*n<=24){
   const left=clamp(mode==='aboard'?8:9,m,24-2*n);
   const right=clamp(8,n,24-left-n),middle=24-left-right;
   if(mode==='aboard'){
    stack(0,0,left,['map',13],['tanks',11]);
    add('locator',left,0,middle,24);
    stack(24-right,0,right,['ship',10],['pack',withPins?8:14]);
    if(withPins)add('pinned',24-right,18,right,6);
   }else{
    stack(0,0,left,['map',19],['return',5]);
    stack(left,0,middle,['nearby',7],['quests',7],['tanks',10]);
    add('pack',24-right,0,right,withPins?17:24);
    if(withPins)add('pinned',24-right,17,right,7);
   }
  }else if(m+n<=24){
   const left=Math.max(12,m),right=24-left;
   if(mode==='aboard'){
    stack(0,0,left,['map',13],['pack',12],['tanks',10]);
    stack(left,0,right,['ship',11],['locator',24]);
   }else{
    stack(0,0,left,['map',17],['return',6],['tanks',10]);
    stack(left,0,right,['pack',15],['nearby',8],['quests',10]);
   }
  }else{
   stack(0,0,24,['map',15],...(mode==='aboard'?
    [['ship',11],['locator',22],['pack',12]]:[['return',6],['pack',14],['nearby',8],['quests',10]]),['tanks',10]);
  }
  if(withPins&&!rows.some(p=>p.id==='pinned'))add('pinned',0,Math.max(...rows.map(end)),24,7);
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
  const unit=row.fine?fine:whole;
  const x=unit(patch.x,row.x);
  const y=clamp(unit(patch.y,row.y),0,Math.max(maxStart,...rows.filter(p=>p!==row).map(end)));
  // A right-hand resize stays anchored on the left. A left-hand resize
  // supplies both x and w to keep the opposite edge fixed.
  const limit=Number.isFinite(patch.x)?columns:columns-row.x;
  const w=Math.min(unit(patch.w,row.w),limit),h=unit(patch.h,row.h);
  Object.assign(row,bounded({...row,x,y,w,h},width));
  // Resizing a shared edge shouldn't send an entire column below the map.
  // Trim only the intersected edge if the neighboring panel has room.
  if(row.w>old.w){
   for(const adjacent of rows){
    if(adjacent===row||!intersects(row,adjacent))continue;
    const min=minWidth(adjacent.id,width,adjacent.compact);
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
    if(rows.some(r=>r.fine))p.fine=true;
    if(!fits(p,rows))continue;
    while(p.w<row.w&&right(p)<columns&&fits({...p,w:p.w+1},rows))p.w++;
    while(p.h<row.h&&fits({...p,h:p.h+1},rows))p.h++;
    return [...rows,p];
   }
  }
  return rows;
 }
 const api={defaults,helm,normalize,change,add,minWidth,minHeight};
 root.LayoutGrid=api;
 if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window==='object'?window:globalThis);
