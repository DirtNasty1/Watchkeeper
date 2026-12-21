// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// A shared selection connects the ship manifest to the inline deck plan.
// Only the selected ID and filter are held across readings, never a stale box.
function makeOnboard({icon,esc,openDeck}){
 let state,inventory,catalog,filtered,selected=null,query='',filterId=null;
 let marker,markerFrame=0;
 const move=Helm.markerMotion(1,()=>{
  if(!markerFrame)markerFrame=requestAnimationFrame(animateMarker);
 },true);
 const key=Deck.boxKey;
 const count=n=>n.toLocaleString('en-US');
 const metres=n=>Math.abs(n).toFixed(1)+' m';
 const coord=n=>+n.toFixed(2);
 const field=()=>document.querySelector('#shipSearch');
 const panel=()=>document.querySelector('#onboardLocator');

 function prepare(s){
  state=s;
  if(inventory!==s.inventory||!catalog){
   inventory=s.inventory;
   // Keep shore boxes and the backpack out of ship totals and search results.
   catalog=Cargo.catalog({boxes:inventory?.boxes?.filter(b=>b.aboard===true)});
   filtered=null;
  }
  // Don't search the entire manifest on each player pose update.
  const rows=filtered??=(filterId?catalog.ship.filter(row=>row.items.some(item=>item.id===filterId)):
   query.trim()?Cargo.matches(catalog.ship,query):catalog.ship);
  let row=selected?rows.find(b=>key(b.id)===selected):null;
  // Only an active search can choose a result automatically. Losing a
  // manually selected box must never send the player to a different one.
  if(!row&&query.trim()&&rows.length){
   if(rows.length>1){
    const located=new Set(deck(s,null).points.map(p=>key(p.box.id)));
    row=rows.find(b=>located.has(key(b.id)));
   }
   row??=rows[0];
  }
  selected=row?key(row.id):null;
  return {rows,row};
 }
 function match(row){
  if(!row||!query.trim())return null;
  if(filterId)return row.items.find(t=>t.id===filterId);
  const items=Cargo.matches(row.items,query);
  return items.length===1?items[0]:null;
 }
 function deck(s,row){
  return Deck.model(row?.id??null,s.inventory,s.data,s.live,s.manifest,s.inventoryPose);
 }
 // The drawing is a schematic. The illustrated hull has no assigned real
 // dimensions. Both axes and all markers use a single metres-to-SVG scale.
 const hull=`<g fill="none" stroke-linejoin="round" stroke-linecap="round" stroke="#83dbeb">
  <path d="M210 30Q134 74 124 160V463Q124 510 168 514H252Q296 510 296 463V160Q286 74 210 30Z" fill="#0a2834" fill-opacity=".75" stroke-width="2"/>
  <path d="M210 36Q141 76 130 160V462Q130 506 171 508H249Q290 506 290 462V160Q279 76 210 36Z"/>
  <g opacity=".68">
   <path d="M210 44Q147 83 136 162V460Q136 498 171 501H249Q284 498 284 460V162Q273 83 210 44Z"/>
   <path d="M130 194H290M136 199H284M166 442V285H254V442ZM171 437V290H249V437Z" opacity=".46" stroke-dasharray="5 5"/>
   <path d="M130 155H290M149 107H271M135 451H285M136 457H284"/>
   <path d="M124 174H118V215H124M296 174H302V215H296M124 286H118V327H124M296 286H302V327H296M124 398H118V439H124M296 398H302V439H296"/>
   <path d="M135 183H124M296 183H285M135 241H124M296 241H285M135 304H124M296 304H285M135 357H124M296 357H285M135 412H124M296 412H285"/>
  </g>
  <path d="M210 30V71M197 58H223M202 65H218M194 88L202 71H218L226 88Z" stroke-width="1.5"/>
  <path d="M157 120L172 91H248L263 120V183H157ZM164 125H256V176H164ZM184 134H236V164H184Z" fill="#0c2734" stroke-width="1.4"/>
  <path d="M179 95H241V101H179Z"/>
  <path d="M163 119L170 104H189L185 119ZM190 119L194 104H207V119ZM213 119V104H226L230 119ZM235 119L231 104H250L257 119Z" fill="#ff970c" stroke="none"/>
  <path d="M173 184V198M247 184V198M176 186H244M182 186V194M188 186V194M194 186V194M200 186V194M206 186V194M212 186V194M218 186V194M224 186V194M230 186V194M236 186V194"/>
  <g opacity=".75">
   <path d="M155 470H265M175 457V497M245 457V497M181 466V501H239V466ZM188 472H232V492H188Z"/>
   <path d="M188 498H232V518H188Z" fill="#09212b"/>
   <circle cx="155" cy="478" r="8"/><circle cx="155" cy="478" r="5"/>
   <circle cx="265" cy="478" r="8"/><circle cx="265" cy="478" r="5"/>
  </g>
  <g stroke="#b1eefc" opacity=".78" stroke-width="1.2">
   <path d="M210 38V47M195 45l5 8M225 45l-5 8M166 72l10 8M254 72l-10 8M146 102l10 5M274 102l-10 5"/>
   <path d="M178 125v51M242 125v51M192 125v9M228 125v9M192 164v12M228 164v12M173 90l-8-6h-9M247 90l8-6h9"/>
   <path d="M191 461h38${'m-38 5h38'.repeat(10)}"/>
   ${[0,1].map(side=>`<g transform="translate(${side?420:0} 0) scale(${side?-1:1} 1)">
    <circle cx="159" cy="97" r="3"/><circle cx="146" cy="134" r="4"/>
    <path d="M145 207V443M150 207V443M140 201h15v9h-15Z M140 432h15v9h-15Z"/>
    ${[168,199,230,261,292,323,354,385,416,447].map(y=>`<path d="M124 ${y}h12"/>`).join('')}
    <path d="M136 464h34v28h-25M139 498l7-7M153 508l4-12M167 513v-12"/>
   </g>`).join('')}
  </g>
 </g>`;
 function projection(points){
  // Leave headroom for the player's movement. Deck.model validates the pose.
  let scale=11.5;
  for(const p of points)scale=Math.min(scale,77/(Math.abs(p.starboard)+.75),182/(Math.abs(p.forward)+.75));
  return p=>[coord(210+p.starboard*scale),coord(274-p.forward*scale)];
 }
 // Animate in vessel-relative metres. A moving vessel should not drag a
 // stationary player across the deck. Only the SVG attributes change per frame.
 function markerAt(now){
  const {point,at,session,xy}=marker;
  const p=move(point,at,session,now,.001);
  if(!p)return null;
  const [x,y]=xy({starboard:p.x,forward:p.y});
  return {x,y,yaw:p.yaw};
 }
 function animateMarker(now){
  markerFrame=0;
  const host=panel(),g=host?.querySelector('.obPointer');
  if(!g||host.closest('[inert]'))return;
  const p=markerAt(now);
  if(!p)return;
  g.querySelector('g')?.setAttribute('transform',`translate(${p.x} ${p.y})`);
  if(Number.isFinite(p.yaw))g.querySelector(':scope > g > path')?.setAttribute('transform',`rotate(${coord(p.yaw%360)})`);
  if(marker.end)g.querySelector('.obLine')?.setAttribute('d',`M${p.x} ${p.y}L${marker.end}`);
 }
 function pointer({target,player,livePlayer,points},xy){
  const live=state.live;
  marker={xy,point:player&&{x:player.starboard,y:player.forward,yaw:player.yaw},
   at:live?.seq?live.at:null,session:live?.session,end:target&&xy(target).join(' ')};
  const pose=markerAt(performance.now());
  if(!pose)return '';
  const {x:px,y:py}=pose;
  const ray=target?`<path class="obLine" d="M${px} ${py}L${marker.end}" stroke="#62f9d4" stroke-dasharray="3 7" stroke-linecap="round" stroke-width="2.6"/>`:'';
  const clear=livePlayer&&!points.some(p=>{
   const [x,y]=xy(p);
   return Math.abs(x-px)<32&&Math.abs(y-(py-28))<22;
  });
  return ray+`<g transform="translate(${px} ${py})" fill="#56f4cd" stroke="#06181d" stroke-width="2.5"><title>${livePlayer?'You':'Last saved player position'}</title>
   ${clear?'<text text-anchor="middle" y="-22" class="obYou">YOU</text>':''}
   ${Number.isFinite(pose.yaw)?`<path transform="rotate(${coord(pose.yaw%360)})" d="M0 -16L11 11L0 6L-11 11Z"/>`:'<circle r="7"/>'}</g>`;
 }
 function highlight(target,xy){
  if(!target)return '';
  const [x,y]=xy(target),left=x<210,side=left?-1:1;
  // Keep the tag clear of the midship labels, even at the extremes.
  const label=String(target.box.name).match(/#-?\d{1,7}$/)?.[0]||'Selected';
  const tagY=y+(y<274?-34:34);
  const tagX=left?52:368;
  return `<g stroke="#ff990d" stroke-width="2" fill="none" data-ob-detail="">
   <path d="M${x+12*side} ${y}L${tagX-42*side} ${tagY}H${tagX}"/>
   <rect x="${tagX-44}" y="${tagY-14}" width="88" height="28" rx="5" fill="#0a1d27"/>
   <text text-anchor="middle" x="${tagX}" y="${tagY+5}" fill="#fff" stroke="none" font-size="16" font-weight="650">${label}</text>
   <g transform="translate(${x} ${y})" class="obTarget">
    <path d="M-9 -18H-18V-9M9 -18H18V-9M18 9V18H9M-9 18H-18V9" stroke-width="3"/>
    <rect x="-12" y="-12" width="24" height="24" rx="2" stroke="#422806" fill="#ff9d19"/>
    <path d="M-10 -10L10 10M-10 10L10 -10" stroke="#925312" stroke-width="1.3"/>
   </g></g>`;
 }
 function blueprint(view,rows){
  const xy=projection(view.points);
  const matches=new Set(query.trim()?rows.map(r=>key(r.id)):[]);
  const boxes=view.points.filter(p=>p!==view.target).map(p=>
   `<g transform="translate(${xy(p).join(' ')})" data-ob-box="${esc(p.box.id)}"${matches.has(key(p.box.id))?' class="obMatch"':''}>
     <title>${esc(p.box.name)} · ${p.source}${matches.has(key(p.box.id))?' · Search match':''}</title>
     <rect width="15" height="15" x="-7.5" y="-7.5" rx="1"/>
     <path d="M-6 -6L6 6M-6 6L6 -6"/>
    </g>`).join('');
  return `<div class="obPlot"><svg class="obPlan" viewBox="0 0 420 548" role="img" aria-label="Ship schematic. Bow up, port left, starboard right. Select a box in Ship storage for details.">
   <g text-anchor="middle" class="obLabels"><text x="210" y="19">BOW</text><text x="210" y="542">STERN</text>
   <text x="62" y="279">PORT</text><text x="360" y="279">STARBOARD</text></g>
   ${hull}<g class="obBoxes">${boxes}</g>
   <g class="obPointer">${pointer(view,xy)}</g>${highlight(view.target,xy)}
  </svg></div>`;
 }
 // All measurements use the same reference. Without a player, give the
 // horizontal ship offsets only. A missing Z coordinate never implies zero.
 function directions({target,player,livePlayer}){
  if(!target)return '';
  const ref=!player?'From ship origin':livePlayer?'From you':'From saved marker';
  const x=target.starboard-(player?.starboard??0),y=target.forward-(player?.forward??0);
  const height=Number.isFinite(target.up)&&Number.isFinite(player?.up);
  const z=height?target.up-player.up:null;
  const measure=(n,positive,negative,zero)=>`<span><b>${metres(n)}</b> ${Math.abs(n)<.05?zero:n>0?positive:negative}</span>`;
  return `<small>${ref}</small><div class="obAxes">
   ${measure(x,'Starboard','Port',player?'Aligned':'Centerline')}
   ${measure(y,'Forward','Aft',player?'Aligned':'Midship')}
   ${height?measure(z,'Above','Below','Level'):''}
  </div>`;
 }
 function preview(row){
  if(!Array.isArray(row.box.items))return '<small>Contents unavailable</small>';
  if(!row.items.length)return '<small>Empty box</small>';
  // Highlight the matched item first, without changing the catalog ordering.
  const found=match(row);
  const items=found?[found,...row.items.filter(item=>item!==found)]:row.items;
  const details=items.slice(0,2).map(item=>
   `<span>${ItemIcons.render(item.name)}<span title="${esc(item.name)}">${esc(item.name)}</span> <b>×${count(item.count)}</b></span>`).join('');
  return `<div class="obPreview">${details}${items.length>2?`<button data-cargo="ship" data-box="${esc(row.id)}">+${items.length-2} more</button>`:''}</div>`;
 }
 function locator(s){
  const {row,rows}=prepare(s),view=deck(s,row),{target,stack}=view;
  const missing=!inventory?'Waiting for inventory.':!catalog.ship.length?'No boxes detected aboard.':
   !row?(query.trim()?'No matching boxes.':'Select a box or search ship storage to highlight it.'):
   'No reliable position yet. Stop the boat or wait for a new save.';
  const source=target?target.source+(stack?(target.up>stack.up?' · Upper box':' · Lower box'):''):'';
  const clearLabel=query.trim()?'Clear search and highlights for '+esc(query):'Clear box selection';
  const filter=row||query.trim()?`<button class="obFilter" data-ob-clear title="${clearLabel}" aria-label="${clearLabel}">${query.trim()?'<span>'+esc(query)+'</span>':''}Clear ${icon('close')}</button>`:'';
  return `<div class="panel locatorPanel" id="onboardLocator">
   <div class="between"><h2>${icon('box')}Box locator</h2>${filter}${row?`<button class="sectionlink" data-ob-detail>Details ${icon('arrow')}</button>`:'<button class="sectionlink" data-cargo="ship">Storage '+icon('arrow')+'</button>'}</div>
   ${blueprint(view,rows)}
   <div class="obDetails">
    ${row?`<div class="obHeading"><button data-cargo="ship" data-box="${esc(row.id)}" title="View contents of ${esc(row.name)}">${icon('box')}<strong>${esc(row.name)}</strong></button>
     <small class="obSource" title="Schematic · ${source}">${source}</small></div>${preview(row)}`:''}
    ${target?`<div class="obLevel">${directions(view)}</div>`:`<p>${missing}</p>`}
   </div>
  </div>`;
 }

 // Slow cargo snapshots supply the boxes. The player can move between
 // snapshots, so update only the marker and offsets without disturbing focus.
 function tick(s){
  if(!s.live||s.live===state?.live&&s.inventory===inventory)return;
  const host=panel(),point=host?.querySelector('.obPointer');
  if(!point||host.closest('[inert]'))return;
  const {row}=prepare(s);
  const view=deck(s,row),next=pointer(view,projection(view.points));
  if(point._ob!==next){point.innerHTML=next;point._ob=next}
  const axes=host.querySelector('.obLevel'),html=directions(view);
  if(axes&&axes._ob!==html){axes.innerHTML=html;axes._ob=html}
 }
 function boxLine(row,mixed){
  const chosen=key(row.id)===selected,id=esc(row.id),name=esc(row.name);
  const item=match(row),capacity=Dashboard.capacity(row.box);
  const note=[row.box.estimatedAboard?'Est. aboard':'',mixed?(row.live?'Live':'Saved'):'',
   item?item.name:capacity.label].filter(Boolean).join(' · ');
  return `<div class="obBox" data-selected="${chosen}">
    <button data-ob-box="${id}" data-box="${id}" aria-pressed="${chosen}" title="Select ${name} on deck">${item?ItemIcons.render(item.name):icon('box')}
     <span><strong>${name}</strong><small>${esc(note)}</small></span>
     ${item?`<b>× ${count(item.count)}</b>`:''}
    </button>
    <button data-locate-box="${id}" title="Locate ${name} in detail" aria-label="Locate ${name} on ship">${icon('focus')}</button>
   </div>`;
 }
 function contents(s){
  const {rows}=prepare(s);
  if(!catalog.ship.length)return '<p>'+(inventory?'No boxes detected aboard.':'Waiting for inventory.')+'</p>';
  if(!rows.length)return '<p>No matching boxes or items aboard.</p>';
  if(s.shipPage==='boxes'||query.trim()){
   const mixed=Cargo.origin(catalog.locations.ship)==='Live + saved';
   // A box name or a broad search may match multiple materials. Never add
   // unrelated quantities or count the same grouped item more than once.
   let summary='';
   if(query.trim()){
    const matches=filterId?catalog.items.filter(item=>item.id===filterId):Cargo.matches(catalog.items,query);
    const item=matches.length===1&&matches[0].sources.length===rows.length?matches[0]:null;
    const total=item?`${count(item.count)} ${esc(item.name)} · `:'';
    summary=`<div class="obSummary" role="status">${total}${rows.length} ${rows.length===1?'box':'boxes'}</div>`;
   }
   return summary+rows.map(row=>boxLine(row,mixed)).join('');
  }
  return catalog.items.map(item=>`<button class="obItem" data-ob-item="${esc(item.id)}" title="Find ${esc(item.name)} in boxes">
   ${ItemIcons.render(item.name)}<span>${esc(item.name)}</span><b>${count(item.count)}</b>${icon('focus')}</button>`).join('')||'<p>Boxes empty.</p>';
 }
 function storage(s){
  const body=contents(s),source=Cargo.origin(catalog.locations.ship);
  return `<div class="panel shipPanel obStorage">
   <div class="between"><h2>${icon('box')}Ship storage</h2>
   <span class="sourceTag ${source==='Live'?'mint':''}">${source}</span>
   <button class="sectionlink" data-cargo="ship">View all ${icon('arrow')}</button></div>
   <label class="obSearch">${icon('search')}<input id="shipSearch" type="search" aria-label="Find a box or item aboard" aria-controls="shipRows" placeholder="Find a box or item" maxlength="120" autocomplete="off" value="${esc(query)}"></label>
   <div class="shipTabs" role="group" aria-label="Onboard storage" ${query.trim()?'hidden':''}>
    <button data-stow="items" aria-pressed="${s.shipPage!=='boxes'}">Items ${catalog.items.length}</button>
    <button data-stow="boxes" aria-pressed="${s.shipPage==='boxes'}">Boxes ${catalog.ship.length}</button></div>
   <div class="stockScroll" id="shipRows">${body}</div>
  </div>`;
 }
 function bind(refresh){
  function updateSearch(value,id=null){
   query=value;filterId=id;selected=null;filtered=null;
   const input=field(),rows=document.querySelector('#shipRows');
   if(input&&rows){
    if(input.value!==query)input.value=query;
    input.closest('.obStorage').querySelector('.shipTabs').hidden=!!query.trim();
    rows.innerHTML=contents(state);
    rows.scrollTop=0;
   }
   if(panel())panel().outerHTML=locator(state);
  }
  document.addEventListener('input',e=>{
   if(e.target.id==='shipSearch')updateSearch(e.target.value);
  });
  document.addEventListener('keydown',e=>{
   if(e.target.id!=='shipSearch'||e.isComposing)return;
   if(e.key==='Escape'){
    e.preventDefault();e.stopImmediatePropagation();
    if(query||selected)updateSearch('');else e.target.blur();
   }else if(e.key==='Enter'||e.key==='ArrowDown'){
    e.preventDefault();document.querySelector('#shipRows button')?.focus();
   }
  },true);
  document.addEventListener('click',e=>{
   const el=e.target.closest('[data-ob-item],[data-ob-box],[data-ob-detail],[data-ob-clear]');
   if(!el||el.closest('[inert]'))return;
   const {obBox,obItem,obDetail,obClear}=el.dataset;
   if(obClear!=null){
    updateSearch('');
    const next=field()||panel()?.querySelector('.sectionlink');
    next?.focus?.({preventScroll:true});
    return;
   }
   if(obItem!=null){
    const item=catalog.items.find(t=>t.id===obItem);
    if(item){updateSearch(item.name,item.id);field()?.focus({preventScroll:true})}
    return;
   }
   if(obBox!=null){
    // A marker may sit outside the current filter.
    if(query&&!prepare(state).rows.some(r=>key(r.id)===key(obBox)))updateSearch('');
    selected=key(obBox);
   }
   const {row}=prepare(state);
   if(!row)return;
   if(obDetail!=null||!panel()){openDeck(row.box,match(row));return}
   refresh();
   const pick=document.querySelector('#shipRows [aria-pressed="true"]');
   if(el.tagName==='BUTTON')pick?.focus({preventScroll:true});
   else pick?.scrollIntoView({block:'nearest'});
  });
 }
 return {locator,storage,bind,tick};
}
