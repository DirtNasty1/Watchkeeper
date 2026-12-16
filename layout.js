// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// The chart stays mounted, including its viewport, trail and pointer handlers.
// Only an explicit Save writes the view currently being edited.
function makeLayouts({$,get,icon,notify,render,header,names,redrawMap}){
 const grid=LayoutGrid,board=$('#chart'),ocean=$('#ocean'),rail=$('#rail');
 const bar=$('#layoutBar'),picker=$('#layoutPicker'),handles=$('#mapLayoutHandles');
 const labels={map:'World chart',return:'Return to ship',pack:'Backpack',ship:'Ship storage',
  tanks:'Vessel status',nearby:'Nearby locations',quests:'Active quests',pinned:'Pinned quests',
  route:'Current course',voyage:'Voyage record'};
 const symbols={return:'boat',pack:'box',ship:'layers',tanks:'battery',nearby:'pin',
  quests:'flag',pinned:'pin',route:'route',voyage:'book'};
 const key=mode=>'layout.v1.'+mode;
 const copy=rows=>rows.map(row=>({...row}));
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const width=()=>Math.max(1,(board.clientWidth||window.innerWidth||1100)-16);
 const cell=id=>id==='map'?ocean:$('#tile-'+id);
 const stored={};
 let draft=null,view='',resizeStep=30,drag=null,autoFrame=0,allowDraw=false;
 let slots=[],lastMode='',animation=null;
 // Give the browser a persistent identity for each panel, even as the view
 // switches from a built-in sidebar to a completely different user grid.
 function transition(mode,paint){
  const changed=mode&&lastMode&&mode!==lastMode;
  lastMode=mode;
  if(!changed||draft||document.hidden||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
   if(!mode&&animation)animation.skipTransition();
   paint();return;
  }
  const update=()=>{
   board.scrollTop=0;rail.scrollTop=0;
   paint();redrawMap?.();
  };
  if(typeof document.startViewTransition!=='function'){
   // Older WebViews still interpolate shared panels using their two bounds.
   const idByClass={nearPanel:'nearby',activePanel:'quests',coursePanel:'route',voyagePanel:'voyage',homePanel:'return',shipPanel:'ship',packPanel:'pack'};
   const measure=()=>{
    const nodes=board.querySelectorAll('#ocean,.layoutCell[data-panel],#rail>.panel,.exploreGrid .panel');
    const map=new Map();
    for(const el of nodes){
     const cls=el.className.split(' ').at(-1);
     const id=el.id==='ocean'?'map':el.dataset.panel||el.id||idByClass[cls]||cls;
     if(id)map.set(id,{el,rect:el.getBoundingClientRect()});
    }
    return map;
   };
   const before=measure();update();
   for(const [id,{el,rect:b}] of measure()){
    const a=before.get(id)?.rect;
    if(!b.width||!b.height)continue;
    const from=a?{transform:`translate(${a.left-b.left}px,${a.top-b.top}px) scale(${a.width/b.width},${a.height/b.height})`}:
     {opacity:0,transform:'translateY(12px)'};
    el.animate?.([{...from,transformOrigin:'0 0'},{transform:'none',opacity:1,transformOrigin:'0 0'}],{duration:500,easing:'cubic-bezier(.22,.72,.18,1)'});
   }
   return;
  }
  animation?.skipTransition();
  board.classList.toggle('viewMotion',true);
  let done=false;
  const commit=()=>{
   if(done||mode!==lastMode||draft)return;
   done=true;update();
  };
  try{
   const motion=document.startViewTransition(commit);
   animation=motion;
   // Changing tabs or views in quick succession can skip an animation.
   motion.ready.catch(()=>{});
   const clearMotion=()=>{
    if(animation!==motion)return;
    animation=null;board.classList.toggle('viewMotion',false);
   };
   motion.finished.then(clearMotion,clearMotion);
  }catch{
   board.classList.toggle('viewMotion',false);
   animation=null;commit();
  }
 }
 const saved=mode=>{
  if(!Object.hasOwn(stored,mode)){
   const data=get(key(mode),null);
   stored[mode]=Array.isArray(data)&&data.length<=10&&data.some(r=>r?.id==='map')?data:null;
  }
  return stored[mode];
 };
 const redraw=()=>{
  allowDraw=true;
  try{render()}finally{allowDraw=false}
 };
 function history(rows,reset=false){
  draft.undo.push({rows:copy(rows),reset});
  if(draft.undo.length>50)draft.undo.shift();
 }
 function toolbar(){
  if(!draft)return header(view);
  return `<div class="layoutEditBar"><div class="layoutName">${icon('layout')}${names[draft.mode]}<small id="layoutHint">Drag panels · Resize from a corner</small></div>
   <div class="layoutActions">
    <button class="secondary" data-layout="panels">${icon('layers')}Panels</button>
    <button class="secondary" data-layout="undo" id="layoutUndo" aria-label="Undo layout change" title="Undo (Ctrl+Z)">${icon('undo')}</button>
    <button class="layoutText" data-layout="reset" title="Restore the original ${names[draft.mode]} view when you save">Reset</button>
    <button class="layoutText" data-layout="cancel">Cancel</button>
    <button class="primary" data-layout="save">${icon('check')}Save layout</button>
   </div></div>`;
 }
 function grip(id){
  if(!draft)return '';
  const title=labels[id];
  return `<button class="layoutMove" data-handle="move" data-panel="${id}" aria-label="Move ${title}" title="Drag to move · Arrow keys to move · Shift + arrows to resize">
   <span class="layoutGrip">${icon('grip')}${title}<span id="size-${id}"></span></span></button>
   <button class="layoutSize left" data-handle="left" data-panel="${id}" aria-label="Resize ${title} from the left" title="Drag to resize">${icon('resize')}</button>
   <button class="layoutSize right" data-handle="resize" data-panel="${id}" aria-label="Resize ${title}" title="Drag to resize">${icon('resize')}</button>`;
 }
 function updateControls(current){
  const undo=$('#layoutUndo'),hint=$('#layoutHint');
  if(undo)undo.disabled=!draft.undo.length;
  if(hint)hint.textContent=current|| (draft.reset?'Save to restore the original view':'Drag panels · Resize from a corner');
 }
 function apply(rows){
  const boardHeight=board.clientHeight||760;
  resizeStep=Math.max(26,Math.floor((boardHeight-(bar.offsetHeight||48)-16)*100/24)/100);
  board.style.gridAutoRows=(resizeStep-8)+'px';
  for(const row of rows){
   const el=cell(row.id);
   if(!el)continue;
   el.style.gridColumn=(row.x+1)+' / span '+row.w;
   el.style.gridRow=(row.y+2)+' / span '+row.h;
   if(draft){
    const size=$('#size-'+row.id);
    if(size)size.textContent=row.w+' × '+row.h;
   }
  }
  if(draft)updateControls();
 }
 function resize(){
  if(!view||board.hidden||drag)return;
  const rows=grid.normalize(draft?.rows||saved(view),width());
  if(draft)draft.rows=rows;
  apply(rows);
 }
 function attach(mode,content){
  view=mode;
  const scrolling=new Map(slots.map(id=>[id,$('#content-'+id)?.scrollTop||0]));
  const top=board.scrollTop;
  board.classList.toggle('layoutOn',true);
  board.classList.toggle('layoutEditing',!!draft);
  ocean.classList.toggle('layoutCell',true);
  const rows=grid.normalize(draft?.rows||saved(mode),width());
  if(draft)draft.rows=rows;
  bar.hidden=false;
  const html=toolbar();
  if(bar._layout!==html){bar.innerHTML=html;bar._layout=html}
  handles.hidden=!draft;
  handles.innerHTML=grip('map');
  for(const child of ocean.children||[])if(child!==handles)child.inert=!!draft;
  slots=rows.map(row=>row.id).filter(id=>id!=='map');
  rail.innerHTML=slots.map(id=>`<div id="tile-${id}" class="layoutCell" data-panel="${id}"><div id="content-${id}" class="layoutContent" ${draft?'inert':''}>${content[id]()}</div>${grip(id)}</div>`).join('');
  apply(rows);
  for(const id of slots){
   const el=$('#content-'+id);
   if(el)el.scrollTop=scrolling.get(id)||0;
  }
  board.scrollTop=top;
 }
 function clear(){
  if(!view)return;
  view='';slots=[];
  board.classList.toggle('layoutOn',false);
  board.classList.toggle('layoutEditing',false);
  ocean.classList.toggle('layoutCell',false);
  ocean.style.gridColumn=ocean.style.gridRow=board.style.gridAutoRows='';
  for(const child of ocean.children||[])child.inert=false;
  bar.hidden=handles.hidden=true;bar.innerHTML=bar._layout=handles.innerHTML='';
  board.scrollTop=0;
 }
 function choices(focus){
  $('#layoutTitle').textContent=names[draft.mode]+' panels';
  $('#layoutChoices').innerHTML=Object.keys(symbols).map(id=>{
   const on=draft.rows.some(p=>p.id===id);
   return `<button data-layout="toggle" data-panel="${id}" aria-pressed="${on}">${icon(symbols[id])}${labels[id]}<b>${icon(on?'check':'plus')}</b></button>`;
  }).join('');
  if(focus)$('#layoutChoices [data-panel="'+focus+'"]')?.focus({preventScroll:true});
 }
 function defaults(mode){
  let rows=grid.defaults(mode,width());
  if($('#rail .coursePanel'))rows=grid.add(rows,'route',width());
  if($('#rail .pinned'))rows=grid.add(rows,'pinned',width());
  return rows;
 }
 function finish(save){
  const {mode,reset,rows}=draft;
  if(save){
   const name='wk1.'+key(mode);
   try{
    if(reset)localStorage.removeItem(name);
    else localStorage.setItem(name,JSON.stringify(rows));
   }catch{notify('Could not save this layout. Your changes are still open.');return}
   stored[mode]=reset?null:copy(rows);
  }
  draft=null;board.scrollTop=0;
  if(picker.open)picker.close();
  redraw();
  if(save)notify(names[mode]+(reset?' layout restored':' layout saved'));
  $('[data-layout="edit"]')?.focus({preventScroll:true});
 }
 function action(data,mode){
  if(data.layout==='edit'&&!draft){
   lastMode='';animation?.skipTransition();
   const previous=saved(mode);
   draft={mode,rows:previous?grid.normalize(previous,width()):defaults(mode),undo:[],reset:false};
   board.scrollTop=0;redraw();$('#layoutBar [data-layout="panels"]')?.focus({preventScroll:true});
   return;
  }
  if(!draft||drag)return;
  switch(data.layout){
   case 'save':return finish(true);
   case 'cancel':return finish(false);
   case 'reset':
    history(draft.rows,draft.reset);
    draft.rows=grid.defaults(draft.mode,width());draft.reset=true;
    board.scrollTop=0;redraw();return;
   case 'undo':{
    const last=draft.undo.pop();
    if(last){draft.rows=last.rows;draft.reset=last.reset;redraw()}
    return;
   }
   case 'panels':choices();picker.showModal();return;
   case 'done':picker.close();return;
   case 'toggle':{
    const id=data.panel;
    if(!Object.hasOwn(symbols,id))return;
    history(draft.rows,draft.reset);draft.reset=false;
    const remove=draft.rows.some(p=>p.id===id);
    draft.rows=remove?draft.rows.filter(p=>p.id!==id):grid.add(draft.rows,id,width());
    redraw();choices(id);
    if(!remove)cell(id)?.scrollIntoView?.({block:'nearest'});
    return;
   }
  }
 }
 function adjust(rows,row,handle,x,y){
  const patch=handle==='move'?{x:row.x+x,y:row.y+y}:{w:row.w+x,h:row.h+y};
  if(handle==='left'){
   const end=row.x+row.w;
   patch.x=Math.max(0,Math.min(end-grid.minWidth(row.id,width()),row.x+x));
   patch.w=end-patch.x;
  }
  return grid.change(rows,row.id,patch,width());
 }
 function down(e){
  if(!draft||drag||picker.open||e.button!==0||e.isPrimary===false)return;
  const control=e.target.closest('[data-handle]');
  if(!control)return;
  const {panel,handle}=control.dataset,row=draft.rows.find(r=>r.id===panel);
  if(!row)return;
  e.preventDefault();control.focus?.({preventScroll:true});
  drag={row,handle,rows:copy(draft.rows),reset:draft.reset,pointer:e.pointerId,
   x:e.clientX,y:e.clientY,scroll:board.scrollTop,dx:0,dy:0,edge:0};
  board.setPointerCapture?.(e.pointerId);
  cell(panel)?.classList.toggle('layoutActive',true);
  board.classList.toggle('layoutDragging',true);
 }
 function updateDrag(){
  const dx=Math.round((drag.clientX-drag.x)*24/(width()+8));
  const dy=Math.round((drag.clientY-drag.y+board.scrollTop-drag.scroll)/resizeStep);
  if(dx===drag.dx&&dy===drag.dy)return;
  drag.dx=dx;drag.dy=dy;
  draft.rows=adjust(drag.rows,drag.row,drag.handle,dx,dy);
  draft.reset=drag.reset&&same(draft.rows,drag.rows);
  apply(draft.rows);
  const row=draft.rows.find(p=>p.id===drag.row.id);
  updateControls(labels[row.id]+' · '+row.w+' × '+row.h);
 }
 function scrollDrag(){
  autoFrame=0;
  if(!drag||!drag.edge)return;
  const before=board.scrollTop;
  board.scrollTop+=drag.edge;
  if(board.scrollTop!==before){updateDrag();autoFrame=requestAnimationFrame(scrollDrag)}
 }
 function move(e){
  if(!drag||drag.pointer!==e.pointerId)return;
  drag.clientX=e.clientX;drag.clientY=e.clientY;
  const rect=board.getBoundingClientRect?.();
  if(rect){
   drag.edge=e.clientY<drag.y-8&&e.clientY<rect.top+(bar.offsetHeight||48)+15?-8:
    e.clientY>drag.y+8&&e.clientY>rect.bottom-18?8:0;
   if(drag.edge&&!autoFrame)autoFrame=requestAnimationFrame(scrollDrag);
  }
  updateDrag();
 }
 function end(e,discard=false){
  if(!drag||e&&drag.pointer!==e.pointerId)return;
  const old=drag;drag=null;
  if(autoFrame){cancelAnimationFrame(autoFrame);autoFrame=0}
  if(discard){draft.rows=old.rows;draft.reset=old.reset}
  else if(!same(draft.rows,old.rows))history(old.rows,old.reset);
  if(board.hasPointerCapture?.(old.pointer))board.releasePointerCapture(old.pointer);
  cell(old.row.id)?.classList.toggle('layoutActive',false);
  board.classList.toggle('layoutDragging',false);
  apply(draft.rows);
 }
 function keyboard(e){
  if(!draft)return false;
  if(picker.open)return true;
  if(e.key==='Escape'){
   e.preventDefault();if(drag)end(null,true);else finish(false);return true;
  }
  if(drag)return true;
  if(e.ctrlKey&&e.key.toLowerCase()==='z'){e.preventDefault();action({layout:'undo'});return true}
  if(e.ctrlKey&&e.key.toLowerCase()==='s'){e.preventDefault();finish(true);return true}
  const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  const {handle,panel}=e.target.dataset||{};
  if(handle&&direction){
   e.preventDefault();
   const row=draft.rows.find(r=>r.id===panel);
   if(row){
    const next=adjust(draft.rows,row,e.shiftKey?'resize':handle,...direction);
    if(!same(draft.rows,next)){
     history(draft.rows,draft.reset);draft.reset=false;draft.rows=next;apply(next);
     cell(panel)?.scrollIntoView?.({block:'nearest'});
    }
   }
  }
  return true;
 }
 document.addEventListener('pointerdown',down);
 document.addEventListener('pointermove',move);
 document.addEventListener('pointerup',e=>end(e));
 document.addEventListener('pointercancel',e=>end(e,true));
 document.addEventListener('lostpointercapture',e=>end(e,true));
 addEventListener('blur',()=>end(null,true));
 addEventListener('resize',resize);
 picker.onclick=e=>{if(e.target===picker)picker.close()};
 return {
  action,keyboard,attach,clear,resize,transition,
  get editing(){return draft?.mode},
  get locked(){return !!draft&&!allowDraw},
  enabled:mode=>!!draft||!!saved(mode),
  has:(mode,id)=>(draft?.rows||saved(mode))?.some(r=>r?.id===id),
 };
}
