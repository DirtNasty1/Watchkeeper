// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// The chart stays mounted, including its viewport, trail and pointer handlers.
// Only an explicit Save writes the view currently being edited.
function makeLayouts({$,get,icon,notify,render,header,names,redrawMap,hasPins,theme}){
 const grid=LayoutGrid,board=$('#chart'),ocean=$('#ocean'),rail=$('#rail');
 const bar=$('#layoutBar'),picker=$('#layoutPicker'),handles=$('#mapLayoutHandles');
 const labels={gauges:'Speed and heading',locator:'Box locator',map:'World chart',return:'Return to ship',pack:'Backpack',ship:'Ship storage',
  tanks:'Vessel status',reserves:'Reserves',nearby:'Nearby locations',quests:'Active quests',pinned:'Pinned quests',
  route:'Current course',voyage:'Voyage record',humans:'Humans'};
 const symbols={gauges:'compass',locator:'focus',return:'boat',pack:'box',ship:'layers',tanks:'battery',reserves:'drop',nearby:'pin',
  quests:'flag',pinned:'pin',route:'route',voyage:'book',humans:'human'};
 // Classic keeps the original Beta 7 preference names.
 const key=mode=>(theme()==='classic'?'layout.v1.':'layout.helm.v1.')+mode;
 const copy=rows=>rows.map(row=>({...row}));
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const width=()=>Math.max(1,(board.clientWidth||window.innerWidth||1100)-16);
 const cell=id=>id==='map'?ocean:$('#tile-'+id);
 const stored={};
 let draft=null,view='',resizeStep=30,drag=null,autoFrame=0,allowDraw=false;
 let slots=[],lastMode='',animation=null;
 const guide=$('#layoutGuide'),originalPicker=picker.innerHTML;
 const modern=()=>theme()==='helm';
 let libraryTab='available',placing=null;
 const libraryOrder=['gauges','route','locator','ship','pinned','voyage','humans','map','return','nearby','quests','tanks','reserves','pack'];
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
    el.animate?.([{...from,transformOrigin:'0 0'},{transform:'none',opacity:1,transformOrigin:'0 0'}],{duration:300,easing:'cubic-bezier(.22,.72,.18,1)'});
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
 const modernOnly=id=>id==='gauges'||id==='locator';
 const saved=mode=>{
  const k=key(mode);
  if(!Object.hasOwn(stored,k)){
   const data=get(k,null);
   stored[k]=Array.isArray(data)&&data.length<=Object.keys(labels).length&&data.some(r=>r?.id==='map')&&
    (theme()!=='classic'||!data.some(r=>modernOnly(r?.id)))?data:null;
  }
  return stored[k];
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
  if(modern())return `<div class="layoutEditBar">
   <div class="layoutName">${icon('layout')}<strong>Edit layout</strong><span>${names[draft.mode]}</span><small>Dark Helm</small></div>
   <div class="layoutActions">
    <button class="secondary" data-layout="panels" aria-haspopup="dialog">${icon('layers')}Panel library</button>
    <button data-layout="undo" id="layoutUndo" aria-label="Undo" title="Undo (Ctrl+Z)">${icon('undo')}<span>Undo</span></button>
    <button data-layout="reset" aria-label="Reset" title="Restore the default layout">${icon('reset')}<span>Reset</span></button>
    <button data-layout="cancel">${icon('close')}Cancel</button>
    <button class="primary" data-layout="save">${icon('check')}Save layout</button>
   </div></div>`;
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
  const remove=!modern()?'':id==='map'?`<span class="editLock" title="The chart is required">${icon('lock')}</span>`:
   `<button class="editRemove" data-layout="toggle" data-panel="${id}" aria-label="Remove ${title}" title="Remove ${title}">${icon('remove')}</button>`;
  return `<button class="layoutMove" data-handle="move" data-panel="${id}" aria-label="Move ${title}" title="Drag to move · Arrow keys to move · Shift + arrows to resize">
   <span class="layoutGrip">${icon('grip')}${title}<span id="size-${id}"></span></span></button>${remove}
   <button class="layoutSize left" data-handle="left" data-panel="${id}" aria-label="Resize ${title} from the left" title="Drag to resize">${icon('resize')}</button>
   <button class="layoutSize right" data-handle="resize" data-panel="${id}" aria-label="Resize ${title}" title="Drag to resize">${icon('resize')}</button>`;
 }
 function updateControls(current){
  const undo=$('#layoutUndo'),hint=$('#layoutHint');
  if(undo)undo.disabled=!draft.undo.length;
  if(modern()&&guide){
   const tip=$('#editMessage');
   if(tip)tip.textContent=current||(draft.reset?'Save to restore the original view':'');
   $('[data-layout="snap"]')?.setAttribute('aria-checked',String(draft.snap));
  }
  if(hint)hint.textContent=current|| (draft.reset?'Save to restore the original view':'Drag panels · Resize from a corner');
 }
 function apply(rows){
  const boardHeight=board.clientHeight||760;
  const fine=modern()&&rows.some(r=>r.fine),scale=fine?8:1;
  board.classList.toggle('layoutFine',fine);
  const min=modern()? (draft?18:14):26;
  resizeStep=Math.max(min,Math.floor((boardHeight-(bar.offsetHeight||48)-8)*100/24)/100);
  board.style.gridAutoRows=(fine?resizeStep/scale:resizeStep-8)+'px';
  for(const row of rows){
   const el=cell(row.id);
   if(!el)continue;
   el.style.gridColumn=(Math.round(row.x*scale)+1)+' / span '+Math.round(row.w*scale);
   el.style.gridRow=(Math.round(row.y*scale)+2)+' / span '+Math.round(row.h*scale);
   if(draft){
    const size=$('#size-'+row.id);
    if(size)size.textContent=row.w+' × '+row.h;
   }
  }
  if(draft)updateControls();
 }
 function resize(){
  if(placing)end(null,true);
  if(picker.open&&modern())libraryPosition();
  if(!view||board.hidden||drag)return;
  const rows=current(view);
  if(draft)draft.rows=rows;
  apply(rows);
 }
 function attach(mode,content){
  view=mode;
  const scrolling=new Map(slots.map(id=>[id,$('#content-'+id)?.scrollTop||0]));
  const top=board.scrollTop;
  board.classList.toggle('layoutOn',true);
  board.classList.toggle('layoutEditing',!!draft);
  if(guide)guide.hidden=!(draft&&modern());
  ocean.classList.toggle('layoutCell',true);
  const rows=current(mode);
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
  board.classList.toggle('layoutFine',false);
  if(guide)guide.hidden=true;
  board.classList.toggle('layoutEditing',false);
  ocean.classList.toggle('layoutCell',false);
  ocean.style.gridColumn=ocean.style.gridRow=board.style.gridAutoRows='';
  for(const child of ocean.children||[])child.inert=false;
  bar.hidden=handles.hidden=true;bar.innerHTML=bar._layout=handles.innerHTML='';
  board.scrollTop=0;
 }
 function libraryPosition(){
  picker.style.setProperty?.('--edit-top',Math.round(bar.getBoundingClientRect?.().bottom||110)+'px');
 }
 function openLibrary(){
  picker.classList.toggle('helmDrawer',modern());
  if(modern()){
   libraryTab='available';
   libraryPosition();
   picker.innerHTML=`<div class="hdInner">
    <div class="hdTitle"><h2 id="layoutTitle">${icon('layers')}Panel library</h2>
     <button class="icon" data-layout="done" aria-label="Close panel library">${icon('close')}</button></div>
    <div class="hdTabs"><button data-layout="available" id="hdAvailable"></button>
     <button data-layout="installed" id="hdInstalled"></button></div>
    <label class="hdSearch">${icon('search')}<input id="hdQuery" type="search" autocomplete="off" placeholder="Search panels" aria-label="Search panels"></label>
    <div id="layoutChoices"></div>
    <div class="hdFoot"><span id="hdMessage" role="status">Changes apply to ${names[draft.mode]} only</span>
     <button class="secondary" data-layout="done">Done</button></div></div>`;
   $('#hdQuery').oninput=()=>{choices();$('#layoutChoices').scrollTop=0};
  }else picker.innerHTML=originalPicker;
  choices();picker.showModal();
  if(modern())$('#hdQuery').focus({preventScroll:true});
 }
 function choices(focus){
  if(modern()){
   const installed=libraryTab==='installed',query=$('#hdQuery').value.trim().toLowerCase();
   const active=new Set(draft.rows.map(r=>r.id));
   for(const [id,label,count,current] of [
    ['hdAvailable','Available',libraryOrder.length-active.size,!installed],
    ['hdInstalled','On dashboard',active.size,installed]
   ]){
    const el=$('#'+id);
    el.textContent=label+' ('+count+')';el.setAttribute?.('aria-pressed',String(current));
   }
   const visible=libraryOrder.filter(id=>active.has(id)===installed&&labels[id].toLowerCase().includes(query));
   $('#layoutChoices').innerHTML=visible.map(id=>{
    const op=id==='map'?'Required':installed?'Remove':'Add';
    return `<button class="hdCard" data-panel="${id}" data-layout="toggle" aria-label="${op} ${labels[id]}" title="${op} ${labels[id]}${installed?'':' or drag to place'}" aria-pressed="${installed}" ${id==='map'?'disabled':''}>
     <span class="hdArt">${helmPanelPreview(id)}</span>
     <span class="hdCaption">${labels[id]}<b>${icon(id==='map'?'lock':installed?'minus':'plus')}</b></span></button>`;
   }).join('')||`<p class="hdEmpty">${query?'No matching panels':'All panels are on the dashboard'}</p>`;
   if(focus){
    $('#hdMessage').textContent=labels[focus]+(installed?' removed':' added');
    const first=$('#layoutChoices button:not(:disabled)');
    (first||$('#hdQuery')).focus({preventScroll:true});
   }
   return;
  }
  $('#layoutTitle').textContent=names[draft.mode]+' panels';
  $('#layoutChoices').innerHTML=Object.keys(symbols).filter(id=>theme()!=='classic'||!modernOnly(id)).map(id=>{
   const on=draft.rows.some(p=>p.id===id);
   return `<button data-layout="toggle" data-panel="${id}" aria-pressed="${on}">${icon(symbols[id])}${labels[id]}<b>${icon(on?'check':'plus')}</b></button>`;
  }).join('');
  if(focus)$('#layoutChoices [data-panel="'+focus+'"]')?.focus({preventScroll:true});
 }
 function defaults(mode){
  if(theme()==='helm')return grid.helm(mode,width(),hasPins());
  let rows=grid.defaults(mode,width());
  if($('#rail .coursePanel'))rows=grid.add(rows,'route',width());
  if(hasPins())rows=grid.add(rows,'pinned',width());
  return rows;
 }
 function current(mode){
  const custom=draft?.rows||saved(mode);
  return custom?grid.normalize(custom,width()):defaults(mode);
 }
 function finish(save){
  const {mode,reset,rows}=draft;
  if(save){
   const name='wk1.'+key(mode);
   try{
    if(reset)localStorage.removeItem(name);
    else localStorage.setItem(name,JSON.stringify(rows));
   }catch{notify('Could not save this layout. Your changes are still open.');return}
   stored[key(mode)]=reset?null:copy(rows);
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
   draft={mode,rows:previous?grid.normalize(previous,width()):defaults(mode),undo:[],reset:false,snap:true};
   board.scrollTop=0;redraw();$('#layoutBar [data-layout="panels"]')?.focus({preventScroll:true});
   return;
  }
  if(!draft||drag||placing)return;
  switch(data.layout){
   case 'save':return finish(true);
   case 'cancel':return finish(false);
   case 'reset':
    history(draft.rows,draft.reset);
    draft.rows=defaults(draft.mode);draft.reset=true;
    board.scrollTop=0;redraw();return;
   case 'undo':{
    const last=draft.undo.pop();
    if(last){draft.rows=last.rows;draft.reset=last.reset;redraw()}
    return;
   }
   case 'snap':
    if(modern()){draft.snap=!draft.snap;updateControls(draft.snap?'Grid snapping on':'Fine placement')}
    return;
   case 'installed':case 'available':
    if(picker.open&&modern()){
     libraryTab=data.layout;$('#hdQuery').value='';choices();$('#layoutChoices').scrollTop=0;
     $('#hdMessage').textContent='Changes apply to '+names[draft.mode]+' only';
    }
    return;
   case 'panels':openLibrary();return;
   case 'done':picker.close();return;
   case 'toggle':{
    const id=data.panel;
    if(!Object.hasOwn(symbols,id)||theme()==='classic'&&modernOnly(id))return;
    history(draft.rows,draft.reset);draft.reset=false;
    const remove=draft.rows.some(p=>p.id===id);
    draft.rows=remove?draft.rows.filter(p=>p.id!==id):grid.add(draft.rows,id,width());
    redraw();
    if(picker.open)choices(id);
    else $('#layoutBar [data-layout="panels"]')?.focus({preventScroll:true});
    if(!remove)cell(id)?.scrollIntoView?.({block:'nearest'});
    return;
   }
  }
 }
 function adjust(rows,row,handle,x,y){
  const patch=handle==='move'?{x:row.x+x,y:row.y+y}:{w:row.w+x,h:row.h+y};
  if(handle==='left'){
   const end=row.x+row.w;
   patch.x=Math.max(0,Math.min(end-grid.minWidth(row.id,width(),row.compact),row.x+x));
   patch.w=end-patch.x;
  }
  if(!draft.snap)rows=rows.map(p=>({...p,fine:true}));
  else for(const k of Object.keys(patch))patch[k]=Math.round(patch[k]);
  return grid.change(rows,row.id,patch,width());
 }
 // A click uses the first free slot. Dragging a library card instead shows
 // its actual landing bounds, without altering the draft until release.
 function pickUp(e){
  if(!modern()||libraryTab!=='available'||e.pointerType==='touch')return;
  const card=e.target.closest('.hdCard'),id=card?.dataset.panel;
  if(!Object.hasOwn(symbols,id)||draft.rows.some(r=>r.id===id))return;
  placing={id,card,pointer:e.pointerId,x:e.clientX,y:e.clientY};
  if(e.isTrusted)card.setPointerCapture?.(e.pointerId);
 }
 function previewDrop(e,p=placing){
  if(!p.preview){
   if(Math.hypot(e.clientX-p.x,e.clientY-p.y)<6)return;
   p.preview=document.createElement('div');
   p.preview.className='hdDrop';
   p.preview.textContent=labels[p.id];
   p.preview.setAttribute('aria-hidden','true');
   document.body.append(p.preview);
   picker.classList.add('hdPlacing');
   p.rows=grid.add(draft.rows,p.id,width());
   if(!draft.snap)p.rows=p.rows.map(r=>({...r,fine:true}));
  }
  const box=board.getBoundingClientRect(),top=bar.getBoundingClientRect().bottom;
  const row=p.rows.find(r=>r.id===p.id);
  p.proposal=null;p.preview.hidden=true;
  if(!row||e.clientX<box.left||e.clientX>=box.left+board.clientWidth||e.clientY<top||e.clientY>=box.bottom)return;
  const pitch=(width()+8)/24,left=box.left+8,start=top+8-board.scrollTop;
  const px=(e.clientX-left)/pitch-row.w/2;
  const py=(e.clientY-start)/resizeStep-row.h/2;
  const maxY=Math.max(0,(box.bottom-start)/resizeStep-row.h);
  const patch={x:px,y:Math.min(Math.max(py,board.scrollTop/resizeStep),Math.max(maxY,board.scrollTop/resizeStep))};
  if(draft.snap){patch.x=Math.round(patch.x);patch.y=Math.round(patch.y)}
  p.proposal=grid.change(p.rows,p.id,patch,width());
  const dest=p.proposal.find(r=>r.id===p.id);
  p.preview.hidden=false;
  const y=start+dest.y*resizeStep;
  Object.assign(p.preview.style,{left:left+dest.x*pitch+'px',top:y+'px',
   width:dest.w*pitch-8+'px',height:Math.min(dest.h*resizeStep-8,box.bottom-y)+'px'});
 }
 function finishDrop(e,discard){
  const p=placing;
  if(e&&p.pointer!==e.pointerId)return;
  placing=null;
  if(p.card.hasPointerCapture?.(p.pointer))p.card.releasePointerCapture(p.pointer);
  if(!p.preview)return;
  if(!discard&&e)previewDrop(e,p);
  p.preview.remove();picker.classList.remove('hdPlacing');
  // Pointer capture can produce a click on the card after a cancelled drop.
  // Limit suppression to the click generated by this same gesture.
  const ignore=ev=>{if(ev.detail&&ev.pointerId===p.pointer)ev.stopPropagation()};
  p.card.addEventListener('click',ignore,{capture:true,once:true});
  setTimeout(()=>p.card.removeEventListener('click',ignore,true),400);
  if(discard||!p.proposal||!draft)return;
  history(draft.rows,draft.reset);
  draft.rows=p.proposal;draft.reset=false;
  picker.close();redraw();
  const el=cell(p.id);
  el?.scrollIntoView?.({block:'nearest'});
  el?.querySelector?.('[data-handle=move]')?.focus({preventScroll:true});
 }
 function down(e){
  if(!draft||drag||placing||e.button!==0||e.isPrimary===false)return;
  if(picker.open)return pickUp(e);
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
  const unit=draft.snap?1:8;
  const dx=Math.round((drag.clientX-drag.x)*24*unit/(width()+8))/unit;
  const dy=Math.round((drag.clientY-drag.y+board.scrollTop-drag.scroll)*unit/resizeStep)/unit;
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
  if(placing&&placing.pointer===e.pointerId)return previewDrop(e);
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
  if(placing)return finishDrop(e,discard);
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
  if(picker.open){
   if(placing&&e.key==='Escape'){e.preventDefault();end(null,true)}
   return true;
  }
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
    const next=adjust(draft.rows,row,e.shiftKey?'resize':handle,...direction.map(n=>draft.snap?n:n/8));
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
 picker.addEventListener?.('close',()=>{if(placing)end(null,true)});
 picker.onclick=e=>{if(e.target===picker)picker.close()};
 return {
  action,keyboard,attach,clear,resize,transition,
  get editing(){return draft?.mode},
  get locked(){return !!draft&&!allowDraw},
  enabled:mode=>!!draft||!!saved(mode),
  has:(mode,id)=>current(mode).some(r=>r.id===id),
 };
}

// Static, self-contained thumbnails keep the picker independent of live widgets.
function helmPanelPreview(id){
 const mint='#62f6e3',ice='#a4e7f3',gold='#ff9d13',white='#f0f8fa',dim='#34616f';
 const path=(d,stroke=ice,w=1.4,fill='none')=>`<path d="${d}" stroke="${stroke}" stroke-width="${w}" fill="${fill}"/>`;
 const dot=(x,y,r,stroke=mint,fill='none',w=2)=>`<circle cx="${x}" cy="${y}" r="${r}" stroke="${stroke}" stroke-width="${w}" fill="${fill}"/>`;
 const label=(x,y,text,size=13,fill=white)=>`<text x="${x}" y="${y}" fill="${fill}" font-size="${size}">${text}</text>`;
 const place=(x,y,art)=>`<g transform="translate(${x} ${y})">${art}</g>`;
 const series=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
 const each=(values,fn)=>values.map(fn).join('');
 function compass(speed=false){
  const color=speed?gold:mint;
  const ticks=series(speed?31:48,i=>{
   const a=speed?9*i-135:7.5*i,major=i%(speed?5:6)===0;
   return `<path transform="rotate(${a})" d="M0 -41v${major?6:3}" stroke="${major?white:mint}" stroke-width="${major?1.8:1}"/>`;
  });
  const face=speed?series(7,i=>{
   const a=(i-3)*Math.PI/4;
   return label(Math.round(Math.sin(a)*28),3-Math.round(Math.cos(a)*28),i*5,9);
  }):label(0,-24,'N',11)+label(-28,4,'W',11)+label(28,4,'E',11)+label(0,30,'S',11)+
     path('M0 -20 4 -4 20 0 4 4 0 20 -4 4 -20 0 -4 -4Z','none',0,'#155264');
  const a=speed?31:98;
  return dot(0,0,47,'#224657','#051923',4)+dot(0,0,45,'#6798a8','none',1.5)+dot(0,0,43,'#199694','none',.8)+ticks+face+
   (speed?path('M-30.4 30.4A43 43 0 0 1 22.1 -36.9',gold,2.8):'')+
   `<g transform="rotate(${a})">${path('M0 -35 4 2 0 8 -4 2Z',color,1,color)}</g>`+dot(0,0,3.4,color,'#113746')+
   `<rect x="-26" y="32" width="52" height="19" rx="3" stroke="${mint}" fill="#031821"/>`+
   label(0,46,speed?'18.4 kn':'098°',12,mint);
 }
 function bars(y,length,value,icon){
  return place(0,y,icon+path('M60 0H178','#183c49',8)+path('M60 0h'+length,mint,8)+label(202,5,value,15,mint));
 }
 function art(){
  switch(id){
   case 'gauges':return place(62,54,compass(true))+place(178,54,compass());
   case 'return':return place(57,54,compass())+label(166,49,'348 m',28)+label(166,74,'Turn right 90°',14,mint);
   case 'route':return path('M20 47 47 24V39H57Q89 39 89 72V83H73V72Q73 55 57 55H47V70Z','none',0,gold)+
    label(158,52,'Port 21°',25)+label(158,77,'3.4 km · 9 min',14,ice);
   case 'locator':return path('M32 24H158Q193 24 224 56Q193 88 158 88H32Q15 88 15 71V41Q15 24 32 24Z',mint,1.6,'#0c2a35')+
    path('M32 29H158Q190 29 216 56Q190 83 158 83H32Q20 83 20 72V40Q20 29 32 29ZM45 29V83M52 29V83M24 43H41V69H24ZM152 29V83M159 37H177L190 47V65L177 75H159ZM194 56H216M201 49V63M75 42H138V70H75Z',ice,1)+
    dot(31,36,3,ice,'none',1)+dot(31,76,3,ice,'none',1)+
    path('M180 42v8M180 54v5M180 63v7',gold,4)+
    path('M91 49H105V63H91Z',gold,2,gold)+path('M92 50l12 12m0 -12L92 62','#99500d',1)+
    path('M97 49V14H132',gold,1.5)+dot(133,14,2.5,gold,gold);
   case 'ship':return each(['56','23','8'],(n,i)=>bars(26+30*i,[115,71,37][i],n,
    path('M19 -6 30 -12 41 -6V6L30 12 19 6ZM19 -6 30 0 41 -6M30 0V12M24 -9 35 -3V3',mint,1.6)));
   case 'pack':return each(['23','16','7'],(n,i)=>bars(26+30*i,[75,110,56][i],n,
    path('M18 4 31 -6 42 -2 29 8ZM18 4V8L29 12 42 2V-2M29 8V12M18 -3 31 -13 42 -9 37 -5M18 -3V0L23 1',i===0?'#ffbf75':ice,1.6)));
   case 'tanks':return path('M17 45H166L222 34 192 59H45ZM25 45V29H47V45M65 45V20H87V45M101 45V24H143L151 45M98 24H145M110 24V6M101 13H119M176 43V29L218 23V34M30 64H210',ice,1.4,'#10303b')+
    path('M107 31h8m6 0h8m6 0h6',gold,5)+
    bars(78,112,'94%',path('M31 -9Q17 9 31 9T31 -9Z',mint))+
    bars(99,83,'70%',path('M20 -6H39V6H20ZM43 -2V2M32 -4 28 1H32L29 4',mint));
   case 'pinned':case 'quests':case 'nearby':return series(3,i=>{
    const pin=id==='nearby'||(id==='pinned'&&!i);
    const icon=pin?'M41 -2Q41 5 31 14Q21 5 21 -2A10 10 0 0 1 41 -2ZM34 -2a3 3 0 1 1-6 0 3 3 0 1 1 6 0':'M22 12V-9Q27 -13 32 -9T43 -9V3Q38 7 32 3T22 3';
    return place(0,24+32*i,path(icon,id==='nearby'?mint:gold,2)+
     path('M60 -5h'+[87,64,105][i],ice,4)+path('M60 4h'+[106,83,69][i],dim,3)+
     (id==='nearby'?label(201,5,['197 m','476 m','741 m'][i],12,mint):path('M184 0H217',mint,4)));
   });
   case 'reserves':return series(2,i=>{
    const color=i?mint:gold;
    return place(0,29+53*i,path(i?'M16 -11H47V11H16ZM51 -4V4M34 -8 27 1H35L30 8':'M32 -17C28 -10 20 -3 20 4A12 12 0 0 0 44 4C44 -3 36 -10 32 -17ZM25 4Q25 10 31 11',color,2.5)+
     path('M65 -7h53',ice,5)+label(187,-2,i?'18 kWh':'5,640 L',15,color)+
     path('M65 11h45m11 0h43',dim,3));
   })+path('M16 56H224',dim,1);
   case 'humans':return series(3,i=>{
    const color=[mint,ice,gold][i];
    return place(48+72*i,56,path('M-15 -37H15L23 -25V25L15 37H-15L-23 25V-25ZM-22 -25H22M-22 25H22M-6 -31H6M-8 31H8',color,2,'#0d2a35')+
     [path('M0 14V-1Q-14 0-14 -12Q-3 -12 0 -1Q0 -15 14 -15Q13 -2 0 -1',color,2),
      dot(0,-8,6,color)+path('M-12 13V9C-12 -2 12 -2 12 9V13',color,2),
      path('M0 -12V3',color,3)+dot(0,12,2,color,color)][i]);
   });
   case 'map':case 'voyage':{
    const map=id==='map',color=map?gold:mint;
    return path(series(11,i=>`M${20+20*i} 6v100`)+series(5,i=>`M8 ${16+20*i}h224`),'#133946',1)+
     `<path d="${map?'M62 76L202 28':'M30 88C95 8 66 119 132 55S178 60 210 23'}" stroke="${color}" stroke-width="2.2" stroke-dasharray="5 6"/>`+
     (map?dot(62,76,31,'#13686a','none',1)+dot(62,76,20,'#22aaa1','none',1):dot(30,88,6))+
     dot(map?202:210,map?28:23,6,color)+place(map?62:132,map?76:55,path('M12 -13 5 13 -1 1 -15 -4Z',mint,1,mint));
   }
   default:return '';
  }
 }
 return `<svg viewBox="0 0 240 112" fill="none" stroke-linejoin="round" stroke-linecap="round" text-anchor="middle" font-weight="650" aria-hidden="true" focusable="false">${art()}</svg>`;
}
