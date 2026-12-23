// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const fields={};
let clock=0,frame=null;
const env=vm.createContext({document:{querySelector:s=>fields[s]},performance:{now:()=>clock},
 requestAnimationFrame:fn=>{frame=fn;return 1}});
for(const file of ['helm.js','instruments.js'])vm.runInContext(fs.readFileSync(__dirname+'/'+file,'utf8'),env);
const instruments=env.makeInstruments({
 esc:s=>String(s??'').replaceAll('<','&lt;').replaceAll('"','&quot;'),
 degrees:n=>String(Math.round(n)%360).padStart(3,'0')+'°',
 lengthText:n=>Math.round(n)+' m',icon:k=>'<i>'+k+'</i>'
});
const {course,gauges,home,tanks,update}=instruments;
const position={x:1,y:2,yaw:-5},target={x:1+34*Math.sin(64*Math.PI/180),y:2-34*Math.cos(64*Math.PI/180),name:'Gamma "<cargo>"'};
const live={player:position,boat:position,vessel:{yaw:-5,driving:true,speed:6.38,diesel:1878,dieselMax:2000,battery:4200,batteryMax:6000}};
const readingNow=env.Helm.sample(live,null);
const s={live,readingNow,nav:readingNow.nav,target,limits:{diesel:200,battery:800}};
const boat=course(s);
assert.match(boat,/Port 21°/);
assert.match(boat,/Heading<b>085°.*\s+.*Bearing<b>064°.*\s+.*Distance<b>3400 m.*\s+.*ETA<b>9 min/);
assert.doesNotMatch(boat,/<cargo>/);
assert.match(boat,/data-track="Gamma &quot;&lt;cargo>&quot;"/);
const pinCourse=course({...s,target:{...target,cat:'Pin',id:'pin:2',name:'Ram Sharks'}});
assert.match(pinCourse,/data-track="pin:2"/);
assert.match(pinCourse,/data-place="pin:2" title="Ram Sharks"/);
assert.match(pinCourse,/<b>Ram Sharks<\/b>/);
assert.match(gauges(s),/>12\.4</);
assert.match(gauges(s),/>085°</);
assert.match(gauges(s),/>kn</);
assert.match(gauges(s),/wkTarget"[^>]+opacity:1;transform:rotate\(64/);
assert.match(gauges(s),/wkCorrection"[\s\S]+stroke-dasharray:21/);
assert.match(gauges({...s,nav:target}),/wkTarget"[^>]+opacity:0/);
assert.match(gauges({...s,target:{x:1,y:-520}}),/wkTarget"[^>]+opacity:0/);
assert.match(tanks(s),/>94%</);
assert.match(tanks(s),/>70%</);
assert.match(tanks(s),/>1,878.0 L</);
assert.match(tanks(s),/>4.20 kWh</);
assert.match(course({...s,nav:{...position,yaw:-46}}),/Starboard 20°/);
assert.match(course({...s,nav:{...position,yaw:-26}}),/On course/);
assert.match(course({...s,nav:target}),/Arrived/);
assert.match(course({...s,nav:{x:1,y:2}}),/Bearing 064°/);
assert.match(course({...s,nav:{x:2,y:-501}}),/Via gate/);
assert.match(course({target}),/No position/);
assert.match(course({}),/data-action="chooseCourse"/);
const reverse=(at,x,smooth=5)=>course({nav:{x,y:1,yaw:180},target:{x:11,y:1,name:'East'},
 readingNow:{at,session:'one',driving:true,smooth}});
assert.match(reverse(1000,1),/Moving away[\s\S]*ETA<b>—/);
assert.match(reverse(1100,1.0001),/Moving away/);
assert.match(reverse(1700,1.05),/ETA<b>4 min/); // reversing toward the target
assert.match(reverse(2500,1),/Moving away/);
assert.match(reverse(2800,1.06),/Moving away/); // ignore a short range fluctuation
assert.doesNotMatch(reverse(3150,1.07),/Moving away/);
assert.match(reverse(8200,1.15),/Moving away/); // ignore pre-disconnect range
assert.doesNotMatch(reverse(2600,1,0),/Moving away/);
assert.doesNotMatch(course({...s,nav:{x:0}}),/NaN|Infinity/);
assert.doesNotMatch(gauges({}),/NaN|undefined|Infinity/);
assert.match(gauges({}),/>—</);
assert.match(tanks({}),/No data/);
const truck={...s,readingNow:{...readingNow,runner:true,driving:false,direct:true,speed:12.5}};
assert.match(gauges(truck),/>45\.0</);
assert.match(gauges(truck),/>km\/h</);
assert.match(gauges(truck),/>8×8 speed</);
assert.match(course(truck),/Left 21°/);
assert.match(gauges({...truck,readingNow:{runner:true,estimated:true}}),/Est. 8×8 speed/);
assert.doesNotMatch(gauges({nav:position,navMode:'runner'}),/085°/);
assert.match(course({nav:position,navMode:'runner',target}),/No position/);
const mixed=tanks({...s,live:{boat:position,vessel:{diesel:50}},data:{battery:3800}});
assert.match(mixed,/Low diesel/);
assert.match(mixed,/Mixed/);
assert.match(mixed,/Saved · 3.80/);
assert.match(mixed,/data-action="fuel"/);
const expanded=tanks({...s,live:{boat:position,vessel:{diesel:50}},data:{battery:3800},
  stored:'<div class="wkStored">Saved reserves</div>'});
assert.match(expanded,/data-action="vesselReserves" aria-pressed="true"/);
assert.match(expanded,/data-action="alerts"/);
assert.doesNotMatch(expanded,/data-action="fuel"|Low diesel|Mixed|wkLevel|wkLive/);
assert.match(expanded,/Saved reserves/);
assert.doesNotMatch(expanded,/wkProfile/);
assert.match(tanks(s),/data-action="vesselGauges" aria-pressed="true"/);
assert.match(tanks(s),/wkProfile/);
const grid=tanks({...s,live:{boat:position,vessel:{diesel:3700,dieselScope:'grid'}}});
assert.match(grid,/Grid · 3700.0 L/);
assert.doesNotMatch(grid,/NaN|%|Infinity|>100%</);
assert.match(home({player:position,boat:target}),/3400 m[\s\S]*064°/);
// The top of the return compass always points forward, even on a north-up map.
function checkReturn(yaw,boat,arrow,rose,bearing,cue){
 for(const mapAngle of [0,90,113,NaN]){
  const html=home({player:{x:0,y:0,yaw},boat,mapAngle});
  for(const [name,expected] of [['wkHomeArrow',arrow],['wkHomeRose',rose]]){
   const group=html.split('class="'+name+'"')[1]?.split('>')[0];
   const rotation=Number(group?.match(/rotate\(([-+\d.e]+)deg\)/)?.[1]);
   const error=Math.abs(((rotation-expected)%360+540)%360-180);
   assert.ok(error<.001,name+' at yaw '+yaw+', chart '+mapAngle+': expected '+expected+'°, got '+rotation+'°');
  }
  assert.ok(html.includes('Bearing <b>'+bearing+'°</b>'));
  if(cue)assert.ok(html.includes(cue),cue);
  else assert.doesNotMatch(html,/wkHomeCue|Turn |Straight ahead/);
 }
}
const east={x:1,y:0},north={x:0,y:-1};
checkReturn(0,east,0,-90,'090','Straight ahead');
checkReturn(-90,east,90,0,'090','Turn right 90°');
checkReturn(90,east,-90,-180,'090','Turn left 90°');
checkReturn(0,north,-90,-90,'000','Turn left 90°');
checkReturn(0,{x:-1,y:0},180,-90,'270','Turn left 180°');
checkReturn(0,{x:0,y:1},90,-90,'180','Turn right 90°');
checkReturn(-91,north,1,1,'000','Straight ahead');
checkReturn(-89,north,-1,-1,'000','Straight ahead');
for(const yaw of [undefined,null,NaN])checkReturn(yaw,east,90,0,'090',null);
// Face a ship due north. A live 359° to 1° turn should pass through the
// top of the dial, never through its bottom, and settle at one degree left.
const liveHome=(yaw,seq)=>home({player:{x:0,y:0,yaw},boat:north,live:{seq,at:clock,session:'return'}});
const arrow=fields['.wkHomeArrow']={style:{}},rose=fields['.wkHomeRose']={style:{}};
liveHome(-91,1);
clock=100;
assert.match(liveHome(-89,2),/wkHomeArrow"[^>]*rotate\(1deg\)/);
function drawHome(ms){
 const cb=frame;frame=null;cb(clock+=ms);
 const read=el=>parseFloat(el.style.transform.slice(7));
 assert.equal((read(rose)+360)%360,read(arrow));
 return read(arrow);
}
assert.equal(drawHome(95),0);
assert.equal(drawHome(100),359);
assert.equal(frame,null);
assert.match(home({player:position,boat:target,mapAngle:85}),/Turn left 21°/);
assert.doesNotMatch(home({player:position,boat:position}),/wkHomeArrow|Turn /);
assert.match(home({player:position,boat:{x:0,y:-505}}),/Via gate/);
assert.match(home({player:position}),/Waiting for boat/);
const dial={};
fields['#wkDials']={querySelector:q=>dial[q]??={style:{},dataset:{}}};
for(const heading of [359,1]){
 update({...s,nav:{...position,yaw:heading-90}});
}
assert.equal(dial['.wkBearing'].style.transform,'rotate(361deg)');
assert.equal(dial['.wkHeading'].textContent,'001°');
assert.equal(dial['.wkTarget'].style.opacity,1);
update(truck);
assert.equal(dial['.wkType'].textContent,'8×8 speed');
assert.equal(dial['.wkRate'].textContent,'45.0');
assert.equal(dial['.wkUnit'].textContent,'km/h');
update({...truck,readingNow:{...truck.readingNow,speed:120}});
assert.equal(dial['.wkRate'].textContent,'432.0');
assert.equal(dial['.wkRate'].dataset.wide,'true');
assert.equal(dial['.wkNums'].dataset.step,80);
update({});
assert.equal(dial['.wkRate'].dataset.wide,'false');
assert.equal(dial['.wkRate'].textContent,'—');
assert.equal(dial['.wkBearing'].style.opacity,0);
assert.equal(dial['.wkTarget'].style.opacity,0);
console.log('Dark Helm instruments passed sailing, vehicle, live/save, route and return checks.');
