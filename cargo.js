// Each inventory has its own source. A live backpack does not imply that a
// distant box is loaded. An empty live inventory is distinct from a missing one.
(() => {
  'use strict';
  const numbers = new Intl.NumberFormat('en-US', {maximumFractionDigits: 2});
  const alpha = new Intl.Collator('en-US', {numeric: true, sensitivity: 'base'});
  const clean = s => String(s ?? '').normalize('NFKD').replace(/\p{Mark}/gu, '')
    .toLowerCase().replace(/aluminium/g,'aluminum').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  // The desktop page loads item-icons before Cargo. Use the same registered
  // labels in the offline Node catalog for recipe, memory and ammo searches.
  if (typeof window==='undefined' && typeof require==='function') require('./item-icons.js');
  const art = (typeof window==='undefined'?globalThis:window).ItemIcons;
  function searchTerms(label){
    const words=clean(label);
    return words.includes(' ')?words+' '+words.replaceAll(' ',''):words;
  }
  const ordered = (a,b) => alpha.compare(a.name,b.name);
  const countText = (n,label) => numbers.format(n)+' '+label+(n===1?'':label==='box'?'es':'s');
  const aboard = box => box.aboard===true?(box.estimatedAboard?'Ship (estimated)':'Ship'):box.aboard===false?'Off ship':'';
  function origin(locations){
    if(!locations.length) return '';
    const n = locations.filter(p=>p?.live===true).length;
    return !n?'Saved':n===locations.length?'Live':'Live + saved';
  }
  // Slot use comes from actual occupied slots, never quantities or grouped
  // item types. Avoid showing a ratio for an incomplete set of capacities.
  function capacity(locations){
    const slots=locations.length&&locations.every(p=>Number.isSafeInteger(p?.usedSlots)&&p.usedSlots>=0);
    const used=slots?locations.reduce((n,p)=>n+p.usedSlots,0):null;
    if(slots&&locations.every(p=>Number.isSafeInteger(p.maxSlots)&&p.maxSlots>0&&p.maxSlots>=p.usedSlots)){
      const max=locations.reduce((n,p)=>n+p.maxSlots,0);
      return {used,max,text:numbers.format(used)+' / '+countText(max,'slot')};
    }
    const label=slots?countText(used,'slot')+' used':'';
    if(locations.length&&locations.every(p=>Number.isFinite(p?.weight)&&p.weight>=0&&Number.isFinite(p.maxWeight)&&p.maxWeight>0)){
      const weight=locations.reduce((n,p)=>n+p.weight,0),max=locations.reduce((n,p)=>n+p.maxWeight,0);
      const text=Math.round(weight/max*100)+'% of weight limit';
      return {used:weight,max,text:label?label+' · '+text:text};
    }
    return {text:label||'Capacity unknown'};
  }
  const placed = p => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);
  const away = (p,ref) => placed(p) && placed(ref) && (p.y < -500) !== (ref.y < -500);
  const meters = (p,ref) => !placed(p) || !placed(ref) || away(p,ref) ? Infinity :
    Math.hypot(p.x-ref.x,p.y-ref.y)*100;
  function range(p,ref){
    const m = meters(p,ref);
    if (away(p,ref)) return 'Via gate';
    if (!Number.isFinite(m)) return '—';
    return m >= 1000 ? (m/1000).toFixed(1)+' km' : Math.round(m)+' m';
  }
  function group(items){
    const byId = new Map();
    for (const row of items || []) {
      if (!row?.id || !Number.isFinite(row.count) || row.count <= 0) continue;
      if (!byId.has(row.id)) byId.set(row.id, {
        id:row.id, name:row.name || row.id, count:0,
        search:[row.name,row.id,...(art?.aliases?.(row.id)||[])].map(searchTerms).join(' ')
      });
      byId.get(row.id).count += row.count;
    }
    return [...byId.values()].sort(ordered);
  }
  function catalog(inventory){
    const boxes = (inventory?.boxes||[]).map((box,i) => {
      const items = group(box.items), name = box.name || 'Container';
      return {box,id:box.id ?? i, name, items, live:box.live===true,
        search:searchTerms(name+' '+(box.location||''))+' '+items.map(t=>t.search).join(' ')};
    });
    const ship = boxes.filter(row=>row.box.aboard===true);
    const carried = Array.isArray(inventory?.backpack) ? group(inventory.backpack) : null;
    const pack = carried ? inventory.pack||{} : null;
    const byId = new Map();
    function include(row,container){
      if (!byId.has(row.id)) byId.set(row.id,{...row,count:0,sources:[]});
      const item = byId.get(row.id);
      item.count += row.count;
      item.sources.push({container,count:row.count,live:(container||pack).live===true});
    }
    // When only the backpack has been seen, it may belong to a different
    // world. Keep it searchable in Backpack without adding it to saved stock.
    const separate=inventory?.boxMatch===null;
    if(!separate)for (const item of carried||[]) include(item,null);
    for (const box of boxes) for (const item of box.items) include(item,box);
    const items=[...byId.values()].sort(ordered);
    const locations={boxes:boxes.map(r=>r.box),ship:ship.map(r=>r.box),carried:pack?[pack]:[]};
    locations.items=separate?locations.boxes:[...locations.carried,...locations.boxes];
    return {boxes,ship,items,carried,pack,locations};
  }
  function matches(rows,query){
    const words = clean(query).split(' ');
    return rows.filter(r=>words.every(w=>r.search.includes(w)));
  }
  if (typeof window==='undefined') {
    if (typeof module!=='undefined') module.exports = {catalog,matches,range,origin,capacity};
    return;
  }
  const icons = {
    find:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
    box:'M3 7L12 2l9 5v10l-9 5-9-5Zm0 0 9 5 9-5m-9 5v10M7.5 4.5l9 5',
    bag:'M9 5V3h6v2M4 20V11a8 6 0 0 1 16 0v9q0 2-2 2H6q-2 0-2-2Zm4 2v-8h8v8m-8-5h8',
    pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
    chevron:'m9 6 6 6-6 6'
  };
  const icon = k => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[k]+'"/></svg>';
  const node = (tag,cls,text) => {
    const n = document.createElement(tag);
    n.className = cls;
    if (text!=null) n.textContent = text;
    return n;
  };
  const badge = kind => {
    const el=node('span','cg-badge'+(kind==='bag'?' cg-carried':''));
    el.innerHTML = icon(kind);
    return el;
  };
  const livePosition = p => p.live===true&&p.livePosition!==false;
  const shipPosition = p => p.aboard===true && Number.isFinite(p.shipLocal?.forward) && Number.isFinite(p.shipLocal?.starboard);
  function coords(p){
    if(placed(p))return (p.live&&!livePosition(p)?'Saved grid ':'')+p.x.toFixed(2)+', '+p.y.toFixed(2);
    if(shipPosition(p))return livePosition(p)?'Live ship position':'Saved ship position';
    return 'Location unknown';
  }
  const kinds = {items:'All items',ship:'Ship',boxes:'All boxes',carried:'Backpack'};
  const boxesView = () => mode==='boxes'||mode==='ship';
  function sourceTag(text){
    return node('span','cg-origin '+(text==='Live'?'cg-live':text==='Saved'?'cg-saved':'cg-mixed'),text);
  }
  function meter(summary){
    const bar=node('progress','cg-meter');
    bar.max=summary.max;bar.value=summary.used;
    bar.setAttribute('aria-label',summary.text);
    return bar;
  }
  let dom, model, reference, inventory, locate, savedAt, rows=[], mode='items', chosen;
  const distNodes = new Map();
  function distanceLabel(box){
    const el = node('span','cg-range',range(box,reference));
    el.title = livePosition(box)?'Horizontal distance to current coordinates':'Horizontal distance to saved coordinates';
    distNodes.set(el,box);
    return el;
  }
  function updatePosition(position){
    reference = position;
    if (!dom || dom.el.hidden) return;
    for(const [el,box] of distNodes) {
      const text = range(box,position);
      if(el.textContent!==text) el.textContent=text;
    }
  }
  const nearest = (a,b) => meters(a.box,reference) - meters(b.box,reference) || ordered(a,b);

  function mount(el){
    el.innerHTML = '<div class="cg-wrap"><div class="cg-top"><div><h1>Storage</h1><p id="cg-stamp"></p></div>'+
      '<label class="cg-search">'+icon('find')+'<input type="search" id="cargo-query" maxlength="120" autocomplete="off" aria-label="Search inventory" aria-controls="cg-list"><kbd>/</kbd></label></div>'+
      '<div class="cg-filter"><div class="seg" role="group" aria-label="Storage view"></div>'+
      '<span id="cg-count" role="status"></span></div>'+
      '<div class="cg-panels"><div id="cg-list" role="listbox" aria-label="Inventory"></div>'+
      '<div id="cg-detail" role="region" aria-label="Selected inventory details"></div></div></div>';
    const q = s => el.querySelector(s);
    dom={el,query:q('#cargo-query'),filters:q('.seg'),stamp:q('#cg-stamp'),
      count:q('#cg-count'),list:q('#cg-list'),detail:q('#cg-detail')};
    for(const [scope,label] of Object.entries(kinds)){
      const b=node('button','',label);
      b.type='button';
      b.dataset.scope=scope;
      b.append(node('span','cg-n'));
      b.onclick=()=>{if(mode!==scope){mode=scope;chosen=null;draw()}};
      dom.filters.append(b);
    }
    dom.query.oninput = () => {chosen=null;draw()};
    dom.query.onkeydown = e => {
      if (e.isComposing) return;
      if (e.key==='Escape' && dom.query.value){
        e.stopPropagation();e.preventDefault();
        dom.query.value='';chosen=null;draw();
      } else if (rows.length && ['Enter','ArrowDown'].includes(e.key)){
        e.preventDefault();select(0,true);
      }
    };
    dom.list.onkeydown = e => {
      const i = rows.findIndex(r=>r.id===chosen);
      if (i<0) return;
      const movement={ArrowUp:i-1,ArrowDown:i+1,Home:0,End:rows.length-1};
      if(Object.hasOwn(movement,e.key)){
        e.preventDefault();select(Math.max(0,Math.min(rows.length-1,movement[e.key])),true);
      }
      if (e.key==='Enter'){
        e.preventDefault();
        (dom.detail.querySelector('.cg-locate')||dom.detail.querySelector('button'))?.focus();
      }
    };
  }
  function summary(){
    const locations=model.locations[mode], source=origin(locations);
    const hasSave=locations.some(p=>!p.live);
    const stamp=hasSave&&Number.isFinite(savedAt)&&savedAt>0 ?
      new Date(savedAt).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}) : '';
    dom.stamp.replaceChildren();
    if(source)dom.stamp.append(sourceTag(source));
    if(stamp)dom.stamp.append(node('span','',stamp));
    if(!source)dom.stamp.append(node('span','',inventory?'No readings for this view':'Waiting for inventory'));
    else if(mode==='items'&&inventory?.boxMatch===null)dom.stamp.append(node('span','','Live backpack counted separately'));
    else if(source==='Live')dom.stamp.append(node('span','','Updating from the game'));
    const stats=dom.count;
    stats.replaceChildren();
    if(mode==='items'||dom.query.value.trim()){
      stats.textContent=countText(rows.length,boxesView()?'box':'item type');
    }else if(locations.length){
      const slots=capacity(locations);
      stats.append(node('span','',slots.text));
      if(slots.max)stats.append(meter(slots));
    }
  }
  // Restore the visible row even if items above it were inserted or removed.
  // Use IDs for focus too, as a source can move when the ship's position changes.
  function capture(list){
    const top=list.scrollTop;
    const first=Array.from(list.children).find(n=>n.dataset.key!=null&&n.offsetTop+n.offsetHeight>top);
    const focus=list.contains(document.activeElement)?document.activeElement.dataset.focusKey:null;
    return {top,focus,key:first?.dataset.key,offset:first?first.offsetTop-top:0};
  }
  function restore(list,state){
    const row=state.key!=null&&Array.from(list.children).find(n=>n.dataset.key===state.key);
    list.scrollTop=row?row.offsetTop-state.offset:state.top;
    if(state.focus!=null){
      const next=Array.from(list.querySelectorAll('button')).find(n=>n.dataset.focusKey===state.focus);
      (next||dom.list.querySelector('[aria-selected="true"]')||dom.query).focus({preventScroll:true});
    }
  }
  function draw(keepScroll=false){
    const left=keepScroll&&capture(dom.list),right=keepScroll&&capture(dom.detail);
    const previous=rows.findIndex(r=>r.id===chosen);
    const boxMode=boxesView();
    const label=mode==='ship'?'Search ship boxes or contents':boxMode?'Search boxes or contents':'Search '+(mode==='carried'?'backpack':'items');
    dom.query.placeholder=label;
    dom.query.setAttribute('aria-label',label);
    for (const b of dom.filters.children) {
      const scope=b.dataset.scope;
      b.setAttribute('aria-pressed',String(scope===mode));
      b.classList.toggle('on',scope===mode);
      b.lastChild.textContent=inventory && model[scope] ? numbers.format(model[scope].length) : '—';
    }
    const order=boxMode&&keepScroll?new Map(rows.map((r,i)=>[r.id,i])):null;
    rows=matches(model[mode]||[],dom.query.value);
    if(boxMode)rows.sort(order?(a,b)=>(order.get(a.id)??Infinity)-(order.get(b.id)??Infinity)||nearest(a,b):nearest);
    summary();
    dom.list.setAttribute('aria-label',kinds[mode]);
    distNodes.clear();
    dom.list.replaceChildren();
    dom.detail.replaceChildren();
    dom.list.parentElement.classList.toggle('cg-empty',!rows.length);
    if(!rows.length){
      const reason=!inventory?'No inventory readings yet. Load a game or choose a save.':
        model[mode]==null?'Backpack data is unavailable.':
        dom.query.value.trim()?'No matches. Try a shorter name or switch views.':
        mode==='carried'?(model.pack.live?'Your backpack is empty.':'Your backpack was empty at the last save.'):
        mode==='ship'?'No boxes detected aboard your ship.':
        boxMode?'No storage boxes found.':'No items found.';
      const blank=node('p','cg-blank',reason);
      blank.setAttribute('role','status');
      dom.detail.append(blank);
      if(keepScroll&&(left.focus!=null||right.focus!=null))dom.query.focus({preventScroll:true});
      return;
    }
    const frag=document.createDocumentFragment();
    rows.forEach((r,i)=>{
      const b=node('button','cg-row');
      b.type='button';b.tabIndex=-1;
      b.dataset.key=b.dataset.focusKey=String(r.id);
      b.setAttribute('role','option');b.setAttribute('aria-selected','false');
      if(!boxMode)b.insertAdjacentHTML('beforeend',window.ItemIcons.render(r.name));
      const item=node('span','cg-title',r.name);
      if(boxMode){
        const loc=mode==='ship'?(r.box.estimatedAboard?'Est. aboard':''):aboard(r.box);
        const types=r.items.length?countText(r.items.length,'item type'):'Empty';
        item.append(node('small','',[loc,r.box.location,types,r.live?'Live':'Saved'].filter(Boolean).join(' · ')));
      }else if(mode==='items'&&r.sources.some(s=>s.live)&&r.sources.some(s=>!s.live)){
        item.append(node('small','cg-mixed','Live + saved'));
      }
      b.append(item,boxMode?distanceLabel(r.box):node('span','cg-qty','× '+numbers.format(r.count)));
      b.insertAdjacentHTML('beforeend',icon('chevron'));
      b.onclick=()=>select(i,false);
      frag.append(b);
    });
    dom.list.append(frag);
    const index=rows.findIndex(r=>r.id===chosen);
    const selected=index>=0?index:keepScroll&&previous>0?Math.min(previous,rows.length-1):0;
    select(selected,false);
    if(keepScroll){
      restore(dom.list,left);
      if(index>=0)restore(dom.detail,right);
      else if(right.focus!=null)dom.list.children[selected].focus({preventScroll:true});
    }else dom.list.scrollTop=0;
  }
  function select(i,focus){
    const row=rows[i];
    if(!row) return;
    chosen=row.id;
    const prev=dom.list.querySelector('[aria-selected="true"]');
    if(prev){prev.tabIndex=-1;prev.setAttribute('aria-selected','false')}
    const curr=dom.list.children[i];
    curr.tabIndex=0;curr.setAttribute('aria-selected','true');
    if(focus) curr.focus();
    for(const el of distNodes.keys()) if(dom.detail.contains(el)) distNodes.delete(el);
    dom.detail.replaceChildren();
    dom.detail.scrollTop=0;
    if(boxesView()) describeBox(row);
    else describeItem(row);
  }
  function locateButton(row,item=null){
    const {box,id,name}=row;
    if (!locate || !(placed(box) || shipPosition(box))) return null;
    const ship=box.aboard===true;
    const label=ship?'Locate on ship':'Show on chart';
    const b=node('button','cg-locate',label);
    b.type='button';b.insertAdjacentHTML('afterbegin',icon('pin'));
    b.dataset.target=ship?'ship':'chart';
    b.dataset.focusKey='pin-'+id;
    b.title='Show the '+(livePosition(box)?'current':'saved')+' location of '+name;
    b.setAttribute('aria-label',label+' · '+name);
    b.onclick=()=>locate(box,item);
    return b;
  }
  function inspectButton(row){
    const b=node('button','cg-inspect',[row.name,row.box.location].filter(Boolean).join(' · '));
    b.type='button';b.insertAdjacentHTML('beforeend',icon('chevron'));
    b.dataset.focusKey='inspect-'+row.id;
    b.title='View contents of '+row.name;
    b.setAttribute('aria-label',b.title);
    b.onclick=()=>{
      // The same ID can have a different display name in a saved box.
      if(!matches([row],dom.query.value).length)dom.query.value='';
      mode='boxes';chosen=row.id;draw();
      dom.list.querySelector('[aria-selected="true"]')?.focus();
    };
    return b;
  }
  function heading(title,subtitle,tag,withItemIcon=false){
    const head=node('div','cg-head'),copy=node('div','cg-copy');
    if(withItemIcon)head.insertAdjacentHTML('beforeend',window.ItemIcons.render(title));
    copy.append(node('h2','',title),subtitle);
    head.append(copy);
    if(tag) head.append(tag);
    dom.detail.append(head);
  }
  function describeItem(item){
    const sources=item.sources ? [...item.sources].sort((a,b)=>
      !a.container?-1:!b.container?1:nearest(a.container,b.container)) : [{container:null,count:item.count,live:model.pack.live===true}];
    const type=origin(sources),subhead=node('p','cg-sub');
    if(type==='Live + saved'){
      const live=sources.reduce((n,s)=>n+(s.live?s.count:0),0);
      subhead.append(sourceTag(numbers.format(live)+' live + '+numbers.format(item.count-live)+' saved'));
    }else subhead.append(sourceTag(type));
    subhead.append(node('span','',countText(sources.length,'location')));
    heading(item.name,subhead,node('strong','cg-total','x '+numbers.format(item.count)),true);
    for (const {container,count,live} of sources){
      const line=node('div','cg-source');
      line.dataset.key=container?'box-'+container.id:'pack';
      const copy=node('div','cg-copy');
      const title=node('h3','',container?null:'Backpack');
      if(container)title.append(inspectButton(container));
      copy.append(title);
      const sub=node('div','cg-sub');
      sub.append(sourceTag(live?'Live':'Saved'));
      if(container){
        const location=aboard(container.box);
        if(location)sub.append(node('span','',location));
        if(placed(container.box))sub.append(distanceLabel(container.box));
        sub.append(node('span','',coords(container.box)));
      }else if(mode!=='carried')sub.append(node('span','',capacity([model.pack]).text));
      copy.append(sub);
      line.append(badge(container?'box':'bag'),copy,node('b','cg-qty','x '+numbers.format(count)));
      if(container){
        const loc=locateButton(container,{id:item.id,name:item.name,count});
        if(loc)line.append(loc);
      }
      dom.detail.append(line);
    }
  }
  function describeBox(row){
    const subhead=node('p','cg-sub'),where=aboard(row.box);
    subhead.append(sourceTag(row.live?'Live':'Saved'));
    if(where)subhead.append(node('span','',where));
    if(row.box.location)subhead.append(node('span','',row.box.location));
    subhead.append(node('span','',coords(row.box)));
    heading(row.name,subhead,locateButton(row));
    const slots=capacity([row.box]),use=node('div','cg-usage');
    use.append(node('span','',slots.text));
    if(slots.max)use.append(meter(slots));
    dom.detail.append(use);
    if(!row.items.length){
      dom.detail.append(node('p','cg-blank',row.live?'This box is empty.':'This box was empty at the last save.'));
      return;
    }
    for(const item of row.items){
      const b=node('button','cg-row');
      b.dataset.key=b.dataset.focusKey='item-'+item.id;
      b.type='button';b.title='Find '+item.name+' in all locations';
      b.insertAdjacentHTML('beforeend',window.ItemIcons.render(item.name));
      b.append(node('span','cg-title',item.name),node('span','cg-qty','x '+numbers.format(item.count)));
      b.insertAdjacentHTML('beforeend',icon('chevron'));
      b.onclick=()=>{
        mode='items';
        if(!matches([item],dom.query.value).length)dom.query.value='';
        chosen=item.id;draw();
        dom.list.querySelector('[aria-selected="true"]')?.focus();
      };
      dom.detail.append(b);
    }
  }
  function render(props){
    const {el,position,onLocate,scope,boxId}=props;
    const mounted=dom?.el===el && el.contains(dom.query);
    const jump=Object.hasOwn(kinds,scope);
    locate=onLocate;
    if(mounted && !jump && inventory===props.inventory && savedAt===props.savedAt){
      updatePosition(position);
      return;
    }
    if(!mounted) mount(el);
    reference=position;inventory=props.inventory;savedAt=props.savedAt;
    model=catalog(inventory);
    if(jump){
      mode=scope;chosen=boxId??null;dom.query.value='';
    }
    draw(mounted&&!jump);
    if(jump&&boxId!=null&&chosen===boxId)dom.list.querySelector('[aria-selected="true"]')?.scrollIntoView({block:'nearest'});
  }
  window.Cargo={render,updatePosition,catalog,matches,origin};
})();
