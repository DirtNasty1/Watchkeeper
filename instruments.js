// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Both dashboards consume the existing Helm samples. The dial faces stay put
// between fast position updates, including a turn across north.
function makeInstruments({icon,esc,lengthText,degrees}){
 const finite=Number.isFinite;
 const format=angle=>finite(angle)?degrees(angle):'—';
 const positioned=p=>finite(p?.x)&&finite(p?.y);
 const route=(a,b,speed)=>positioned(a)&&positioned(b)?Helm.route(a,b,speed):null;
 const axis=(radius,angle)=>{
  const rad=angle*Math.PI/180;
  return [100+radius*Math.sin(rad),100-radius*Math.cos(rad)].map(n=>n.toFixed(2));
 };
 function ticks(start,interval,count,major){
  let minorPath='',majorPath='';
  for(let i=0;i<count;i++){
   const angle=start+i*interval,big=i%major===0;
   const mark='M'+axis(89,angle)+'L'+axis(big?78:83,angle);
   if(big)majorPath+=mark;else minorPath+=mark;
  }
  return `<path stroke="#43babf" d="${minorPath}"/><path stroke="#bffff4" stroke-width="1.7" d="${majorPath}"/>`;
 }
 function labels(names,start,interval,radius){
  return names.map((name,i)=>{
   const [x,y]=axis(radius,start+i*interval);
   return `<text x="${x}" y="${y}" dy=".34em">${name}</text>`;
  }).join('');
 }
 // SVG gradients are fixed parts of each dial. Share no URL references
 // across panels so the faces remain intact during dashboard transitions.
 const rim=id=>`<defs>
  <linearGradient id="wkRim${id}" x2=".18" y2="1">
   <stop stop-color="#9fd9e9"/><stop offset=".17" stop-color="#254454"/>
   <stop offset=".58" stop-color="#102b39"/><stop offset="1" stop-color="#36808b"/>
  </linearGradient>
  <radialGradient id="wkFace${id}">
   <stop stop-color="#041b26"/><stop offset=".85" stop-color="#02161e"/>
   <stop offset=".98" stop-color="#073d46"/><stop offset="1" stop-color="#1c797f"/>
  </radialGradient>
 </defs>
 <circle cx="100" cy="100" r="98" fill="url(#wkRim${id})" stroke="#09232c"/>
 <circle cx="100" cy="100" r="93.5" stroke="#00151d" stroke-width="3.5"/>
 <circle cx="100" cy="100" r="91.5" fill="url(#wkFace${id})" stroke="#70dace"/>`;
 const speedArc='M'+axis(90,-135)+'A90 90 0 1 1 '+axis(90,135);
 const scales=rim('Speed')+ticks(-135,4.5,61,10);
 const rose=rim('Heading')+`<circle cx="100" cy="100" r="40" stroke="#15505a" stroke-width="1.5"/>
  <path d="M100 47 109 91 153 100 109 109 100 153 91 109 47 100 91 91Z" fill="#0a3945"/>
  <path d="M100 47V100L91 91ZM153 100H100L109 91ZM100 153V100L109 109ZM47 100H100L91 109Z" fill="#115462"/>`
  +ticks(0,5,72,9)+labels(['N','E','S','W'],0,90,67)
  +`<g class="wkIntercardinal">${labels(['NE','SE','SW','NW'],45,90,64)}</g>`;
 const numerals=step=>labels([0,1,2,3,4,5,6].map(n=>n*step),-135,45,66);
 function values({readingNow:r,nav,navMode,target}){
  const runner=r?.runner??(navMode==='runner');
  const speed=finite(r?.speed)&&r.speed>=0&&r.speed<=120?r.speed*(runner?3.6:1.943844):null;
  // Maintain six even divisions, scaling up if the vehicle exceeds the dial.
  let step=runner?20:5;
  while(speed>6*step)step*=2;
  const fraction=speed==null?0:speed/(6*step);
  // A save has a player pose but no truck pose. Never label the player's
  // camera angle as the truck's heading while waiting for live tracking.
  const heading=runner&&!r?null:Helm.yaw(nav);
  const aim=runner&&!r?null:route(nav,target);
  return {step,fraction,heading,to:aim?.to,turn:aim?.turn,unit:runner?'km/h':'kn',
   rate:speed==null?'—':speed.toFixed(1),bearing:format(heading),
   type:runner?(r&&!r.direct?'Est. 8×8 speed':'8×8 speed'):r?.driving?'Speed':'Boat speed',
   direction:r?.estimated?'Course':r&&!runner&&!r.driving?'Player heading':'Heading'};
 }
 function gauges(s){
  const v=values(s);
  return `<div class="panel wkInstrument wkGauges" id="wkDials">
   <button data-action="nav" title="Navigation settings">
    <svg class="wkDial" viewBox="0 0 200 222" fill="none" text-anchor="middle">
     <g aria-hidden="true">
      ${scales}
      <g class="wkNums" data-step="${v.step}">${numerals(v.step)}</g>
      <path class="wkArc" d="${speedArc}" stroke-width="5" pathLength="100" style="stroke-dashoffset:${100-v.fraction*100}"/>
      <path class="wkPointer wkNeedle" d="M97 9h6l-3 38Z" style="opacity:${v.rate==='—'?0:1};transform:rotate(${270*v.fraction-135}deg)"/>
     </g>
     <text class="wkRead wkRate" data-wide="${v.rate.length>4}" x="100" y="114">${v.rate}</text>
     <text class="wkUnit" x="100" y="140">${v.unit}</text>
     <text class="wkCaption wkType" x="100" y="216">${v.type}</text>
    </svg>
    <svg class="wkDial" viewBox="0 0 200 222" fill="none" text-anchor="middle">
     <g aria-hidden="true">
      ${rose}
      <path class="wkPointer wkCorrection" d="M100 10A90 90 0 1 1 99.99 10" pathLength="360"
       style="stroke-dasharray:${Math.abs(v.turn||0)} 360;transform:rotate(${(v.heading??0)+Math.min(0,v.turn||0)}deg)"/>
      <path class="wkPointer wkBearing" d="M94 9h12l-6 16Z" style="opacity:${v.heading==null?0:1};transform:rotate(${v.heading??0}deg)"/>
      <circle class="wkPointer wkTarget" cx="100" cy="10" r="4.5" style="opacity:${finite(v.to)?1:0};transform:rotate(${v.to??0}deg)"/>
     </g>
     <text class="wkRead wkHeading" x="100" y="112">${v.bearing}</text>
     <text class="wkCaption wkDirection" x="100" y="216">${v.direction}</text>
    </svg>
   </button></div>`;
 }
 function updateDials(dials,s){
  const nums=dials.querySelector('.wkNums');
  if(!nums)return;
  const v=values(s);
  if(+nums.dataset.step!==v.step){
   nums.dataset.step=v.step;nums.innerHTML=numerals(v.step);
  }
  for(const [key,text] of Object.entries({Rate:v.rate,Unit:v.unit,Type:v.type,Heading:v.bearing,Direction:v.direction})){
   const field=dials.querySelector('.wk'+key);
   if(field.textContent!==text){
    field.textContent=text;
    if(key==='Rate')field.dataset.wide=String(text.length>4);
   }
  }
  dials.querySelector('.wkArc').style.strokeDashoffset=100-v.fraction*100;
  const needle=dials.querySelector('.wkNeedle'),arrow=dials.querySelector('.wkBearing');
  needle.style.opacity=v.rate==='—'?0:1;
  needle.style.transform='rotate('+(270*v.fraction-135)+'deg)';
  function rotate(el,angle){
   el.style.opacity=finite(angle)?1:0;
   if(!finite(angle)){delete el._angle;return}
   const prev=el._angle??angle;
   el._angle=prev+Helm.angle(angle-prev+180)-180;
   el.style.transform='rotate('+el._angle+'deg)';
  }
  rotate(arrow,v.heading);
  rotate(dials.querySelector('.wkTarget'),v.to);
  const arc=dials.querySelector('.wkCorrection');
  arc.style.strokeDasharray=Math.abs(v.turn||0)+' 360';
  arc.style.transform='rotate('+((v.heading??0)+Math.min(0,v.turn||0))+'deg)';
 }

 // Solid direction signs remain recognizable even in compact layouts.
 const bend=right=>`<svg viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" transform="${right?'translate(64 0) scale(-1 1)':''}" d="M2 20 24 1v12h6c20 0 31 12 31 31v17H47V44c0-11-6-17-17-17h-6v12Z"/></svg>`;
 const azimuth=angle=>`<svg viewBox="0 0 64 64" aria-hidden="true" style="transform:rotate(${angle}deg)"><path fill="currentColor" d="m32 2 24 26-10 9-7-8v31H25V29l-7 8-10-9Z"/></svg>`;
 // Use measured range change when available. Bow / camera direction alone
 // can be misleading when reversing. Hold the last range trend between
 // samples and reset on a course change, pause or stale feed.
 let trend=null;
 function movingAway(r,target,sample){
  if(!finite(r?.seconds)||!finite(sample?.smooth)||sample.smooth<.4){
   trend=null;return false;
  }
  const {at,session,runner,driving}=sample;
  const facingAway=finite(r.turn)&&Math.abs(r.turn)>90;
  const elapsed=at-trend?.at;
  if(!finite(elapsed)||elapsed<0||elapsed>4000||trend.session!==session||
   trend.runner!==runner||trend.driving!==driving||trend.x!==target.x||trend.y!==target.y){
   trend={at,session,runner,driving,x:target.x,y:target.y,meters:r.meters,away:facingAway};
  }else if(elapsed>=600){
   const change=r.meters-trend.meters;
   trend.away=Math.abs(change)>.15?change>0:facingAway;
   trend.at=at;trend.meters=r.meters;
  }
  return trend.away;
 }
 function navigationStats(r,nav,away,estimated){
  const eta=!away&&finite(r.seconds)?Helm.eta(r.seconds).replace(/^(\d+)m$/,'$1 min'):'—';
  return `<span class="wkStats">
   <span>${estimated?'Course':'Heading'}<b>${format(Helm.yaw(nav))}</b></span>
   <span>Bearing<b>${format(r.to)}</b></span>
   <span>Distance<b>${lengthText(r.meters)}</b></span>
   <span>ETA<b>${eta}</b></span>
  </span>`;
 }
 function guidance({nav,target,readingNow,navMode}){
  const runner=readingNow?.runner??(navMode==='runner');
  const boat=!runner&&(readingNow?.driving??(navMode==='boat'));
  const r=route(runner&&!readingNow?null:nav,target,readingNow?.smooth);
  const away=movingAway(r,target,readingNow);
  let cue,sign,detail='';
  if(!target){
   cue='Set course';sign=icon('route');detail='Choose a destination';
  }else if(!r){
   const gate=positioned(nav)&&positioned(target)&&(!runner||readingNow);
   cue=gate?'Via gate':'No position';sign=icon('flag');
   detail=gate?'Transfer Gate at Lazarus':'Waiting for location';
  }else{
   const turn=r.turn,angle=Math.round(Math.abs(turn));
   if(r.arrived){cue='Arrived';sign=icon('tick')}
   else if(!finite(turn)){cue='Bearing '+format(r.to);sign=icon('flag')}
   else if(Math.abs(turn)<4){cue='On course';sign=azimuth(0)}
   else{
    const side=boat?(turn<0?'Port':'Starboard'):(turn<0?'Left':'Right');
    cue=side+' '+angle+'°';sign=bend(turn>0);
   }
   if(r.arrived)detail=lengthText(r.meters);
  }
  const name=esc(target?.name),key=esc(Helm.placeKey(target));
  return `<div class="wkCourseHead"><span class="wkLegend">Course</span>
   ${away?`<span class="wkAway">${icon('warn')}Moving away</span>`:''}
   ${target?`<button data-track="${key}" title="Clear route">Clear ${icon('close')}</button>`:''}</div>
   <button class="wkCourseBody" ${target?`data-place="${key}" title="${name}"`:'data-action="chooseCourse"'}>
    <span class="wkCommand">
     <span class="wkSign">${sign}</span>
     <span class="wkInstruction">
      <strong class="${cue.length>9?'wkLong':''}">${cue}</strong>
      ${target?`<b>${name}</b>`:''}
      ${detail?`<span>${detail}</span>`:''}
     </span>
    </span>
    ${r&&!r.arrived?navigationStats(r,nav,away,readingNow?.estimated):''}
   </button>`;
 }
 const homeFace=rim('Home');
 const homeMarks=ticks(0,5,72,9)+labels(['N','E','S','W'],0,90,68)+
  '<path d="M100 43 111 89 157 100 111 111 100 157 89 111 43 100 89 89Z" fill="#0d4651"/>'+
  '<path d="M100 43V100L89 89ZM157 100H100L111 89ZM100 157V100L111 111ZM43 100H100L89 111Z" fill="#176273"/>';
 // Top of the return dial is the player's forward direction, regardless
 // of the chart rotation or the ship's heading. Ease the relative position
 // and player yaw together. The numeric bearing stays referenced to north.
 let homePose,homeFrame=0;
 const moveHome=Helm.markerMotion(100,()=>{
  if(!homeFrame)homeFrame=requestAnimationFrame(animateHome);
 },true);
 function homeAngles(now){
  const {point,at,session}=homePose;
  const delta=moveHome(point,at,session,now);
  const heading=Helm.yaw(delta)??0;
  const bearing=Math.atan2(delta.x,-delta.y)*180/Math.PI;
  return {heading,turn:Helm.angle(bearing-heading)};
 }
 function animateHome(now){
  homeFrame=0;
  if(!homePose)return;
  const arrow=document.querySelector('.wkHomeArrow'),rose=document.querySelector('.wkHomeRose');
  if(!arrow||!rose)return;
  const {heading,turn}=homeAngles(now);
  rose.style.transform='rotate('+(-heading)+'deg)';
  arrow.style.transform='rotate('+turn+'deg)';
 }
 function compass(to,{heading,turn}){
  return `<svg class="wkDial wkCompass" viewBox="0 0 200 200" text-anchor="middle" fill="none" aria-hidden="true">
   ${homeFace}
   <g class="wkHomeRose" style="transform:rotate(${-heading}deg)">${homeMarks}</g>
   <g class="wkHomeArrow" data-bearing="${to}" style="transform:rotate(${turn}deg)">
    <path d="M100 39 112 61 104 58 103 102H97L96 58 88 61Z" fill="#ffa31a"/>
    <circle cx="100" cy="100" r="7" fill="#061b24" stroke="#ffa31a" stroke-width="3"/>
   </g>
  </svg>`;
 }
 function shipLocation({player,boat,live}){
  const title='<span class="wkLegend">Return to ship</span>';
  const r=route(player,boat);
  if(!r||r.arrived){
   homePose=null;
   moveHome(null);
  }else{
   homePose={point:{x:boat.x-player.x,y:boat.y-player.y,yaw:player.yaw},
    at:live?.seq?live.at:null,session:live?.session};
  }
  if(!positioned(player)||!positioned(boat))return title+'<p>Waiting for '+(!positioned(player)?'player':'boat')+' position</p>';
  const arrow=!r?icon('flag'):r.arrived?icon('tick'):compass(r.to,homeAngles(homePose.at==null?0:performance.now()));
  const cue=!finite(r?.turn)?'':Math.abs(r.turn)<4?'Straight ahead':
   'Turn '+(r.turn<0?'left ':'right ')+Math.round(Math.abs(r.turn))+'°';
  return `<button class="wkReturnBody" data-action="showBoat" title="Show player and ship on the chart">
   <span class="wkHomeDial">${arrow}</span>
   <span class="wkHomeData">${title}
    <strong>${r?lengthText(r.meters):'Via gate'}</strong>
    ${cue?`<span class="wkHomeCue">${Math.abs(r.turn)<4?azimuth(0):bend(r.turn>0)}${cue}</span>`:''}
    ${finite(r?.to)?`<span class="wkAzimuth">Bearing <b>${format(r.to)}</b></span>`:''}
   </span>
   <span class="wkBoth">Show both</span>
  </button>`;
 }

 // Original side elevation of the working vessel. Scale the entire drawing
 // uniformly to the space left between the header and the two readings.
 const hull=`<svg class="wkProfile" viewBox="0 0 448 125" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round" stroke-linecap="round">
  <path d="M6 117h419M50 121h310m20 0h10" opacity=".45"/>
  <path d="M15 83h300l118-19-34 35-35 14H65l-32-9Z" fill="#0e3442"/>
  <path d="M19 87h291l116-16M33 102h279l91-8M47 106h289l52-5M68 109h298M46 106l14-4m249-15 8 15m6-16 8 14M57 83v18H46V83m123 0v19h-12V83m120 0v19h-12V83"/>
  <path d="M20 83V60l18-10h53v33M23 63l19-9h41L31 80h54V63H23m15 0v20m18-33v33m12-33v33m11-33v33M13 83v-9h7m70-1h47V55H98v18m-5-5h43m-31-12v16m23-16v16"/>
  <path d="M142 83V45l9-10h12l-8 11v37m-14-34h18m-17 7h17M164 83V61h30v22m-30-11h30m-20-11v-9h12v9m-12-6h13"/>
  <path d="M190 83v-7h9V53h99l9 23h20v5M193 76h115M191 72h116M206 53l16-15h57l16 15m-94 0 13-15h8m-4 15 9-15m63 3 3-20m5 24 9-20M245 38V6m-27 32 27-25 26 25M230 21h32m-29-9h22m-18 17h20M193 50h111v4H193Z"/>
  <path d="M203 57h12v13h-12zm16 0h15v13h-15zm19 0h15v13h-15zm19 0h15v13h-15zm19 0h10l3 13h-13zm14 0h6l6 13h-9zm80 31 22-4-7 8-21 4Z" fill="var(--wkAmber)" stroke="none"/>
  <path d="M311 76V65h26l38-7 30-9 16 1-5 17M310 70l30-1 69-15m-87 11v15m17-15v14m14-17v14m18-17v15m20-20v17m15-21v19M205 76v7m16-7v7m52-7v7M80 91h63v6H80zm101 0h72v6h-72Z"/>
  <g fill="#87dee5"><circle cx="245" cy="5" r="2"/><circle cx="69" cy="95" r="1.4"/><circle cx="289" cy="94" r="1.4"/><circle cx="340" cy="90" r="1.4"/></g>
 </svg>`;
 const amountFormat=[1,2].map(digits=>new Intl.NumberFormat('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits}));
 function vesselHeader(label,reserves,classic=false){
  return `<div class="wkTankHead${classic?' tankhead':''}">
   <div class="wkVesselTabs" role="group" aria-label="Vessel status">
    <button data-action="vesselGauges" aria-pressed="${!reserves}">Vessel</button>
    <button data-action="vesselReserves" aria-pressed="${reserves}">Reserves</button>
   </div>
   ${reserves?'':`<span class="wkTankSource${label==='Live'?' wkLive':''}">${label}</span>`}
   <button class="wkAlertSwitch" data-action="alerts" aria-label="Alerts" title="Set low resource alerts">${icon('bell')}<span>Alerts</span></button>
  </div>`;
 }
 function levels({data,live,limits={},stored=''}){
  if(stored)return vesselHeader('',true)+stored;
  const t=Helm.tanks(data,live);
  const fresh=+t.diesel.fresh + +t.battery.fresh;
  const any=t.diesel.val!=null||t.battery.val!=null;
  const label=fresh===2?'Live':fresh?'Mixed':any?'Last save':'No data';
  function row(key,title,symbol,unit,factor){
   const {val,max,grid,fresh}=t[key];
   const source=val==null?'Missing':grid?'Grid':fresh?(live.vessel[key+'Scope']==='vessel'?'Boat':'Main'):'Saved';
   const low=val!=null&&limits[key]>0&&val<=limits[key],diesel=key==='diesel';
   const value=val==null?'—':(val/factor).toFixed(diesel?1:2);
   const pct=val!=null&&max?Math.min(100,100*val/max):null;
   const amount=val==null?'No reading':value+(max?' / '+(max/factor).toLocaleString('en-US'):'')+' '+unit;
   const actual=pct==null?'':amountFormat[diesel?0:1].format(Number(value))+' '+unit;
   const tooltip=title+' · '+source+' · '+amount;
   return `<div class="wkLevel${low?' wkLow':''}" title="${tooltip}">
    ${icon(symbol)}<span>${title}${source==='Boat'||val==null?'':`<small>${source}</small>`}</span>
    ${pct==null?`<b class="wkUnscaled">${amount}</b>`:
      `<span class="wkAmount">${actual}</span><b>${Math.round(pct)}%</b><span class="wkBar" role="meter" aria-label="${title}" aria-valuenow="${Math.round(pct)}" aria-valuetext="${tooltip}"><span style="width:${pct}%"></span></span>`}
   </div>${low?`<button class="wkLowLink" data-action="${diesel?'fuel':'alerts'}">${icon('warn')}${fresh?'':'Last save · '}Low ${title.toLowerCase()}<b>${diesel?'Find fuel':'Alerts'}</b>${icon('arrow')}</button>`:''}`;
  }
  return `${vesselHeader(label,false)}
   ${hull}
   ${row('diesel','Diesel','drop','L',1)}
   ${row('battery','Battery','battery','kWh',1000)}
   ${!any?`<button class="wkConnect" data-action="sync">${icon('signal')}Check connection</button>`:''}`;
 }
 const wrap=(id,classes,html)=>`<div class="panel wkInstrument ${classes}" id="${id}">${html}</div>`;
 const course=s=>wrap('wkGuidance','wkCourse',guidance(s));
 const home=s=>wrap('wkHome','wkReturn',shipLocation(s));
 const tanks=s=>wrap('tanks','wkTanks',levels(s));
 function refresh(id,render,s){
  const box=document.querySelector('#'+id);
  if(!box)return;
  paint(box,render(s));
 }
 function paint(box,html){
  // A reading may arrive between pointerdown and click. Leave the original
  // button mounted until the next sample so the click reaches its handler.
  if(box._instrument===html||box.querySelector('button:active'))return;
  // Preserve a focused action when distance, ETA or resource values change.
  const focus=box.querySelector('button:focus');
  const attr=focus&&['data-reserve-key','data-action','data-track','data-place'].find(a=>focus.hasAttribute(a));
  box.innerHTML=html;box._instrument=html;
  if(attr){
   const next=[...box.querySelectorAll('button')].find(b=>b.getAttribute(attr)===focus.getAttribute(attr));
   next?.focus({preventScroll:true});
  }
 }
 function update(s){
  const dials=document.querySelector('#wkDials');
  if(dials)updateDials(dials,s);
  refresh('wkGuidance',guidance,s);
  refresh('wkHome',shipLocation,s);
  refresh('tanks',levels,s);
 }
 return {gauges,course,home,tanks,update,vesselHeader,paint};
}
