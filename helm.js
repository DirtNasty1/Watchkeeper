'use strict';
// Shared by the desktop viewer, the optional local server, and the unit tests.
(function(root){
 const numeric=Number.isFinite;
 const positive=v=>numeric(v)&&v>=0&&v<1e9;
 const angle=d=>((d%360)+360)%360;
 const distance=(a,b)=>a&&b?100*Math.hypot(a.x-b.x,a.y-b.y):Infinity;
 const bearing=(a,b)=>angle(Math.atan2(b.x-a.x,a.y-b.y)*180/Math.PI);
 const yaw=p=>numeric(p?.yaw)?angle(p.yaw+90):null;
 // Display only. Blend overlapping live deltas over two bridge ticks. The
 // latest reading is the endpoint, so stopping never starts a prediction.
 function markerMotion(metresPerUnit,redraw,rotate=false){
  let last=null,stamp,source,received;
  const steps=[];
  return function frame(p,at,key,now,minimum=0){
   if(!p||!numeric(at)){
    steps.length=0;last=null;return p;
   }
   if(!last||source!==key||stamp!==at){
    const dt=at-stamp,dx=p.x-last?.x,dy=p.y-last?.y;
    const d=Math.hypot(dx,dy);
    // Match the speed limit used by travel(). Never draw a path across a
    // warp, a long gap, a mode switch or two different play sessions.
    if(!last||source!==key||dt<=0||dt>400||now-received>450||d*metresPerUnit>dt*.12){
     steps.length=0;
    }else{
     const turn=rotate&&numeric(p.yaw)&&numeric(last.yaw)?angle(p.yaw-last.yaw+180)-180:0;
     if(rotate&&numeric(p.yaw)!==numeric(last.yaw))for(const step of steps)step.turn=0;
     if(d>minimum||Math.abs(turn)>.001)steps.push({dx,dy,turn,start:now});
    }
    last={x:p.x,y:p.y,yaw:p.yaw};stamp=at;source=key;received=now;
   }
   if(!steps.length)return p;
   const out={...p};
   for(let i=steps.length-1;i>=0;--i){
    const s=steps[i],f=Math.max(0,(now-s.start)/190);
    if(f>=1){steps.splice(i,1);continue}
    const remaining=1-f+Math.sin(2*Math.PI*f)/(2*Math.PI);
    out.x-=s.dx*remaining;out.y-=s.dy*remaining;
    if(s.turn)out.yaw-=s.turn*remaining;
   }
   if(steps.length)redraw();
   return out;
  };
 }
 function travel(previous,now,dt){
  const d=distance(previous,now);
  if(!(dt>0&&dt<=6)||!numeric(d)||d>dt*120)return null;
  // A fixed distance cutoff would hide a slow boat's course at 10 Hz.
  return {speed:d/dt,course:d>Math.max(.07,.75*Math.min(dt,1))?bearing(previous,now):null};
 }
 function smoothSpeed(raw,previous,dt){
  if(raw==null||raw<.25)return raw==null?null:0;
  const weight=.67**dt;
  return dt>0&&dt<=4&&previous>0?raw*(1-weight)+previous*weight:raw;
 }
 function sample(current,previous,mode='auto'){
  if(!current?.player)return null;
  const {at,player,boat,session,runner:truck}=current, v=current.vessel||{};
  const prev=previous?.session===session?previous:null;
  const dt=prev?(at-prev.at)/1000:0;
  const direct=numeric(truck?.x)&&numeric(truck?.y);
  if(mode==='runner'||(mode==='auto'&&direct)){
   // Older bridges only export player motion. Never borrow the barge's
   // velocity or the player's camera rotation to fill a missing truck field.
   const pos=direct?truck:player;
   const same=prev?.runner&&prev.direct===direct;
   const change=same?travel(prev.nav,pos,dt):null;
   const rate=direct?truck.speed:null;
   const speed=positive(rate)&&rate<=120&&!(rate===0&&change?.speed>.75)?rate:change?.speed??null;
   const facing=direct?yaw(truck):null;
   const heading=facing??change?.course??(change?prev.heading:null);
   const nav={...pos,yaw:heading==null?null:heading-90};
   const smooth=smoothSpeed(speed,change?prev.smooth:null,dt);
   return {at,player,boat,session,speed,driving:false,runner:true,direct,nav,heading,smooth,
    estimated:facing==null,auto:mode==='auto'};
  }
  const vessel=travel(prev?.boat,boat,dt),walk=travel(prev?.player,player,dt);
  const speed=boat&&positive(v.speed)&&v.speed<=120?v.speed:vessel?.speed??null;
  const near=distance(player,boat)<18,coMoving=near&&speed>0.65&&walk&&vessel&&Math.abs(speed-walk.speed)<3&&
   Math.hypot((player.x-prev.player.x)-(boat.x-prev.boat.x),(player.y-prev.player.y)-(boat.y-prev.boat.y))*100<1.6*dt;
  const moving=coMoving?Math.min((prev?.moving||0)+1,6):0;
  const inferred=!!(near&&(moving>=2||distance(player,boat)<1.2||(prev?.driving&&speed!==null&&speed<0.65&&distance(player,prev?.player)<1.5)));
  const driving=!!boat&&(mode==='boat'||(mode!=='player'&&(typeof v.driving==='boolean'?v.driving:inferred)));
  const bow=yaw(v)??yaw(boat);
  const course=bow??vessel?.course??(dt>0&&dt<6&&prev?.driving?prev.heading:null);
  const heading=driving?course:yaw(player);
  const nav=driving?{...boat,yaw:heading==null?null:heading-90}:player;
  const raw=driving?speed:prev?.runner?null:walk?.speed??null;
  const smooth=smoothSpeed(raw,prev?.driving===driving&&!prev.runner?prev.smooth:null,dt);
  return {at,player,boat,session,speed,driving,runner:false,moving,nav,heading,smooth,estimated:driving&&bow==null,auto:typeof v.driving!=='boolean'&&mode==='auto'};
 }
 function route(position,point,speed){
  if(!position||!point||(position.y<-500)!==(point.y<-500))return null;
  const meters=distance(position,point);
  if(meters<5)return {meters,arrived:true};
  const to=bearing(position,point),from=yaw(position);
  const turn=from===null?null:angle(to-from+180)-180;
  return {meters,to,turn,seconds:speed>=.4?meters/speed:null};
 }
 function eta(seconds){
  if(!positive(seconds))return '—';
  if(seconds<60)return Math.max(1,Math.round(seconds))+'s';
  const mins=Math.ceil(seconds/60);
  return mins<60?mins+'m':Math.floor(mins/60)+'h '+mins%60+'m';
 }
 function tanks(data,live){
  const v=live?.boat?live.vessel||{}:{};
  const tank=(key,standard)=>{
   const fresh=positive(v[key]), val=fresh?v[key]:data?.[key];
   const grid=fresh&&v[key+'Scope']==='grid',cap=v[key+'Max'];
   const max=fresh&&positive(cap)&&cap>0&&cap+.01>=val?cap:
     !grid&&positive(val)&&val<=standard+.1?standard:null;
   return {fresh,grid,val:positive(val)?val:null,max};
  };
  return {diesel:tank('diesel',2000),battery:tank('battery',6000)};
 }
 // A barge reading can already contain connected storage. Add only the
 // individually identified modules from one snapshot, never the live gauge.
 const reserveSizes={
  diesel:['portable','barrel','container','large'],
  petrol:['portable','barrel','container','large'],
  battery:['portable','battery','large']
 };
 // Saved modules expose their type and amount. Use rated capacity only for
// validated builds. Different bulk fuel ratings exist across game versions.
 const fuelRatings={main:2000,portable:200,barrel:500,container:2000};
 const storageRatings={diesel:fuelRatings,petrol:fuelRatings,
  battery:{main:6000,portable:500,battery:6000,large:30000}};
 // Only these classes have been checked against a real boat on this build.
 const verifiedUnits=new Map([
  ['BP_Module_Diesel_Container_C',['diesel','container']],
  ['BP_Module_Petrol_Barrel_C',['petrol','barrel']],
  ['BP_Module_Petrol_Container_C',['petrol','container']],
  ['BP_Module_Battery_C',['battery','battery']]
 ]);
 function liveReserves(raw,saved,build){
  if(build!==656598||!saved?.main||raw?.version!==1||!Number.isSafeInteger(raw.count)||
     raw.count<1||raw.count>128||!raw.units||typeof raw.units!=='object'||Array.isArray(raw.units))return null;
  const entries=Object.entries(raw.units);
  if(entries.length!==raw.count)return null;
  const result={main:saved.main,diesel:[],petrol:[],battery:[],partial:{}};
  for(const key of Object.keys(reserveSizes)){
   const kinds=new Set([...verifiedUnits.values()].filter(([resource])=>resource===key).map(([,kind])=>kind));
   if(!Array.isArray(saved[key])||saved[key].some(row=>!kinds.has(row?.kind))||
      (saved.partial?.[key]??[]).length!==0)return null;
  }
  for(const [id,row] of entries){
   const type=verifiedUnits.get(/^([A-Za-z_]+_C)-?\d{1,20}$/.exec(id)?.[1]);
   if(!type)return null;
   const [key,kind]=type;
   if(!positive(row?.amount)||row.capacity!==storageRatings[key][kind]||row.amount>row.capacity)return null;
   result[key].push({kind,amount:row.amount});
  }
  return result;
 }
 function reserves(snapshot,filters,build){
  if(!snapshot)return null;
  function resource(key){
   const sizes=reserveSizes[key],choice=filters?.[key];
   const min=sizes.includes(choice)?choice:sizes[0],includeMain=key!=='petrol'&&filters?.[key+'Main']!==false;
   const groups=sizes.map(kind=>({kind,count:0,missing:0,amount:0}));
   const ratings=build===656598?storageRatings[key]:null;
   let rated=includeMain?ratings?.main||0:0;
   let valid=!!ratings;
   const rows=snapshot[key],main=positive(snapshot.main?.[key])?snapshot.main[key]:null;
   if(includeMain&&main>rated)valid=false;
   const uncertain=snapshot.partial?.[key]??[];
   let unverified=!Array.isArray(uncertain)||
    uncertain.some(kind=>!sizes.includes(kind)||sizes.indexOf(kind)>=sizes.indexOf(min));
   if(!Array.isArray(rows)||rows.length>1024)unverified=true;
   else for(const row of rows){
    const group=groups[sizes.indexOf(row?.kind)];
    if(!group){unverified=true;continue}
    if(sizes.indexOf(group.kind)>=sizes.indexOf(min)){
     const cap=ratings?.[group.kind];
     if(!cap||(positive(row.amount)&&row.amount>cap))valid=false;
     else rated+=cap;
    }
    group.count++;
    if(positive(row.amount))group.amount+=row.amount;
    else group.missing++;
   }
   let extra=0,count=0,missing=0;
   for(const group of groups.slice(sizes.indexOf(min))){
    count+=group.count;extra+=group.amount;missing+=group.missing;
   }
   const known=count>missing||(includeMain&&main!==null);
   const total=known?extra+(includeMain?main??0:0):null;
   const partial=unverified||(includeMain&&main===null)||missing>0;
   const capacity=valid&&!partial&&rated>0&&total!==null&&total<=rated?rated:null;
   return {min,includeMain,main,groups,extra,count,missing,total,unverified,partial,
    capacity,fill:capacity===null?null:total/capacity};
  }
  return {diesel:resource('diesel'),battery:resource('battery'),petrol:resource('petrol')};
 }
 function quests(value){
  if(!Array.isArray(value)||!value.length||value.length>2048)return null;
  const ids=new Set(),out=[];
  for(const item of value){
   if(typeof item?.id!=='string'||!/^DA_Quest_\w{1,200}$/.test(item.id)||ids.has(item.id)||typeof item.status!=='string'||!/^[A-Za-z_]{1,50}$/.test(item.status))return null;
   ids.add(item.id);
   const tasks=Array.isArray(item.tasks)?item.tasks.filter(t=>Number.isInteger(t?.index)&&t.index>=0&&t.index<4096&&positive(t.value)).map(t=>({
    index:t.index,value:t.value,goal:positive(t.goal)&&t.goal>0?t.goal:null,name:typeof t.name==='string'?t.name.slice(0,150):''
   })).sort((a,b)=>a.index-b.index):[];
   out.push({id:item.id,status:item.status,tasks});
  }
  return out;
 }
 // Personal waypoint labels are display text. Fixed locations retain their
 // existing keys so their routes, discovery records and notes stay compatible.
 function placeKey(p){return p?.cat==='Pin'?p.id:p?.boxId?'box:'+p.boxId.replace(/(_C)_(?=-?\d+$)/,'$1'):p?.name}
 function discoveries(ids,ports){
  const aliases={Nomad_Tower:'Nomads Tower',Sector_A_Warehouse_Storage:'Central Warehouse Alpha',
   Brighton_Grave_Ruins:'Brighton Grave',Winston_Grave_Ruins:'Winston Grave',
   Dover_Grave_Ruins:'Dover Grave',Lincoln_Grave_Ruins:'Lincoln Grave',Hampton_Grave_Ruins:'Hampton Grave'};
  const normalize=s=>s.toLowerCase().replace(/[^0-9a-z]/g,'');
  const byName=new Map(ports.map(p=>[normalize(p.name),p]));
  return [...new Set(ids||[])].map(id=>{
   const code=id.replace(/^DA_Location_/,'');
   const name=code.replaceAll('_',' ').replace(/([a-z])([A-Z])/g,'$1 $2');
   const node=code.match(/^Habitat_Node_(\d+)$/);
   const place=byName.get(normalize(Object.hasOwn(aliases,code)?aliases[code]:name))||(node&&ports.find(p=>p.name.startsWith('Habitat Node '+node[1]+'-')))||null;
   return {id,name:place?.name||name,place};
  });
 }
 function addPoint(history,reading){
  if(!reading?.nav)return false;
  const {x,y}=reading.nav,prev=history.at(-1),d=distance(prev,reading.nav);
  const dt=prev?(reading.at-prev.at)/1000:0;
  const split=!prev||dt>15||dt<=0||prev.boat!==!!reading.driving||!!prev.runner!==!!reading.runner||prev.session!==reading.session||d>120*Math.max(1,dt);
  if(!split&&d<2)return false;
  history.push({x:+x.toFixed(5),y:+y.toFixed(5),at:reading.at,session:reading.session,break:split,boat:reading.driving,runner:!!reading.runner});
  if(history.length>12000)history.splice(0,history.length-12000);
  return true;
 }
 function summary(history){
  const groups=[];
  for(const p of history){
   if(p.break||!groups.length)groups.push({start:p.at,meters:0,points:0,end:p});
   const g=groups.at(-1);g.meters+=distance(p,g.end);g.end=p;g.points++;
  }
  return groups;
 }
 root.Helm={sample,route,eta,tanks,reserves,liveReserves,reserveSizes,quests,placeKey,discoveries,addPoint,summary,yaw,angle,distance,markerMotion};
})(typeof window==='object'?window:globalThis);
