// Exercise the canvas chart's public interface without a browser or a live game.
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const labels=[],strokes=[];
let frame=null,t=0,selection,pin,theta=0,angles=[],oceanBuilds=0,paintedRim=false,guide=0;
const noop=()=>{};
const ctx={
 setTransform:noop,beginPath:noop,moveTo:noop,lineTo:noop,arc:noop,drawImage:img=>{if(img.width>500)paintedRim=true},fill:noop,fillRect:noop,
 createRadialGradient:()=>({addColorStop:noop}),measureText:s=>({width:s.length*6}),
 setLineDash:dashes=>{if(dashes.length)guide++},translate:noop,scale:noop,rotate:v=>theta+=v,
 save:()=>angles.push(theta),restore:()=>theta=angles.pop(),
 fillText:(...a)=>labels.push(a),strokeText:noop,stroke:p=>{if(p)strokes.push([p.d,theta])},
 createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:noop
};
const div={style:{},classList:{toggle:noop},getBoundingClientRect:()=>({top:0,left:0,right:0,bottom:0})};
const canvas={...div,clientWidth:800,clientHeight:600,getContext:()=>ctx,setPointerCapture:noop};
const env={
 document:{getElementById:id=>id==='map'?canvas:div,querySelector:()=>div,createElement:()=>({
  getContext(){if(this.width>500)oceanBuilds++;return ctx}
 })},
 performance:{now:()=>t},
 devicePixelRatio:1,requestAnimationFrame:cb=>{frame=cb;return 1},
 Path2D:class {constructor(d){this.d=d} moveTo(){}lineTo(){}},ResizeObserver:class{observe(){}}
};
for(const script of ['helm.js','chart-skin.js','chart.js'])vm.runInNewContext(fs.readFileSync(__dirname+'/'+script,'utf8'),env);
const chart=env.makeChart({close:noop,blank:noop,pinning:()=>false,select:p=>selection=p,pin:p=>pin=p});
const ray=()=>strokes.find(([path])=>path==='M-6 7L0 1L6 7');
const reticle=()=>strokes.some(([path])=>path?.startsWith('M0-31V-21'));
const event=(x,y)=>({offsetX:x,offsetY:y,button:0,pointerId:1,preventDefault:noop});
function paint(ms=16){
 paintedRim=false;guide=labels.length=strokes.length=0;
 const cb=frame;frame=null;cb(t+=ms);assert.equal(angles.length,0);
}
function settle(){let n=0;while(frame){assert.ok(++n<100,'rotation must settle');paint()}}
function click(x,y){selection=null;canvas.onpointerdown(event(x,y));canvas.onpointerup(event(x,y));settle();return selection}
function world(x,y){canvas.oncontextmenu(event(x,y));return pin}
function near(a,b){assert.ok(Math.abs(a-b)<1e-5,a+' != '+b)}
function colocated(a,b){near(a.x,b.x);near(a.y,b.y)}
const boat={x:10,y:15,yaw:0},player={x:10.1,y:15.1,yaw:60};
const site={x:11,y:15,name:'A',cat:'Dock',color:'#ffd396',discovered:true};
const model={player,boat,driving:true,navigation:boat,options:{headingUp:true,labels:true,trail:true,reveal:true},
  cells:[[10,15,0]],ports:[site],target:site,marks:{},active:new Set(),trail:[player,boat],hide:new Set()};
chart.set(model);chart.center(boat,100,true);settle();
assert.equal(chart.mapAngle(),90);
assert.equal(guide,1);assert.ok(reticle(),'selected target has a reticle');
assert.ok(!ray(),'when on course, keep the orange dashed line clear');
assert.ok(labels.some(([s])=>s==='BOAT'));
assert.ok(labels.some(([s,x,y])=>s==='N'&&x<750));
assert.ok(strokes.some(([d])=>d==='M-5 0L-1 4 5-4'));
assert.equal(click(400,300).cat,'Boat');assert.equal(click(400,200).name,'A');
// Same label, separate hit targets, course highlights and cleared flags.
const eastPin={x:11,y:15,cat:'Pin',name:'Ram Sharks',color:'#fb9ecb',id:'pin:1'};
const westPin={...eastPin,x:9,id:'pin:2'};
const school={...model,ports:[eastPin,westPin],target:westPin,options:{...model.options,cleared:true},
  marks:{[eastPin.id]:{cleared:true}}};
chart.set(school);settle();
assert.equal(strokes.filter(([path])=>path?.startsWith('M0-31V-21')).length,1,'Only the destination gets a reticle');
assert.equal(click(400,200)?.id,eastPin.id);
assert.equal(click(400,400)?.id,westPin.id);
chart.set({...school,options:{...model.options,cleared:false}});settle();
assert.equal(click(400,200),null);
assert.equal(click(400,400)?.id,westPin.id);
chart.set(model);settle();
colocated(world(400,200),site);
colocated(world(500,300),{x:10,y:16});
canvas.onpointerdown(event(400,200));canvas.onpointermove(event(450,205));canvas.onpointerup(event(450,205));
settle();colocated(world(450,205),site);
chart.zoomAt(1.5,450,205);settle();colocated(world(450,205),site);
assert.equal(click(450,205).name,'A');
chart.toggle();settle();colocated(world(400,300),boat);
for(const yaw of [-91,-89,30,150,-70]){
 boat.yaw=yaw;chart.set(model);settle();
 const a=(yaw+90)*Math.PI/180;
 colocated(world(400+150*Math.cos(a),300-150*Math.sin(a)),site);
 near(strokes.find(([d])=>d?.startsWith('M0 -20L10'))[1],0);
}
model.options.headingUp=false;chart.set(model);settle();colocated(world(550,300),site);
model.driving=false;model.navigation=player;chart.set(model);settle();
assert.ok(labels.some(([s])=>s==='YOU'));assert.equal(click(400,300).cat,'Player');
player.yaw=undefined;model.options.headingUp=true;chart.set(model);settle();
colocated(world(400,300),player);
// The truck is the active cursor, even when the original pawn is elsewhere.
// The barge remains a distinct, selectable marker while exploring.
const truck={x:9,y:15,yaw:90};
const seated={...model,runner:true,navigation:truck,options:{...model.options,headingUp:false}};
chart.set(seated);settle();
colocated(world(400,300),truck);
assert.equal(click(400,300).cat,'Runner');
assert.equal(selection.name,'Surface Runner (8×8)');
assert.equal(click(550,300).cat,'Boat');
assert.equal(click(565,315),null);
assert.ok(labels.some(([s])=>s==='8×8'));
assert.ok(!labels.some(([s])=>s==='YOU'||s==='BOAT'));
const body=strokes.find(([d])=>d?.startsWith('M-6 -13H6'));
assert.equal(body[0].split('v5h-3.5Z').length-1,8);
assert.ok(strokes.some(([d])=>d?.startsWith('M0 -21L7')));
chart.set({...seated,boat:null,navigation:{...truck,yaw:null}});settle();
assert.equal(click(400,300).cat,'Runner');
assert.ok(strokes.some(([d])=>d===body[0]));
assert.ok(!strokes.some(([d])=>d?.startsWith('M0 -21L7')),'no direction until heading arrives');
chart.set(model);settle();
assert.equal(click(400,300).cat,'Player');
assert.ok(!labels.some(([s])=>s==='8×8'));
// Only the default Explore course should point home. Explicit courses win,
// and there is no straight line between different oceans.
const onFoot={...model,explore:true,target:null,navigation:{x:9,y:15,yaw:0},options:{},ports:[]};
chart.set(onFoot);settle();
assert.equal(guide,1);assert.ok(labels.some(([s])=>s==='Ship'));
assert.ok(reticle(),'heading home highlights the boat');
chart.set({...onFoot,target:site});settle();
assert.equal(guide,1);assert.ok(!labels.some(([s])=>s==='Ship'));
for(const patch of [{boat:null},{boat:{x:9,y:-1050}},{explore:false},{boat:onFoot.navigation}]){
 chart.set({...onFoot,...patch});settle();assert.equal(guide,0);
}
canvas.clientHeight=440;chart.resize();settle();assert.equal(oceanBuilds,1);
assert.equal(paintedRim,true);
chart.set({...onFoot,theme:'classic'});settle();assert.equal(paintedRim,false);
chart.set(onFoot);settle();assert.equal(paintedRim,true);assert.equal(oceanBuilds,1);
canvas.clientHeight=600;chart.resize();settle();
// A heading line shows the bow direction, distinct from a course to the NE.
const helm={...model,theme:'helm',driving:true,navigation:boat,boat,options:{labels:true}};
boat.yaw=-5;
const fuel={...site,x:12,y:14,cat:'Fuel',name:'Fuel test'};
helm.target=fuel;helm.ports=[fuel];
chart.set(helm);chart.center(boat,100,true);settle();
assert.ok(reticle());near(ray()[1],85*Math.PI/180);assert.equal(guide,1);
assert.equal(click(600,200).name,fuel.name);
assert.ok(labels.find(([s])=>s===fuel.name),'readable destination badge');
chart.set({...helm,theme:'classic'});settle();
assert.ok(!reticle()&&!ray(),'Classic keeps its original chart');
assert.equal(guide,1);
chart.set({...helm,navigation:{...boat,yaw:null}});settle();
assert.ok(!ray(),'no synthetic heading when yaw is absent');
chart.set({...helm,ports:[fuel,{...site,x:10.64,y:15}]});settle();
assert.ok(!ray(),'a nearby marker blocks the heading line');
chart.set({...helm,options:{headingUp:true}});settle();
near(chart.mapAngle(),85);near(ray()[1],0);
chart.set({...helm,options:{headingUp:false}});settle();
near(chart.mapAngle(),0);
chart.fit(true);settle();assert.equal(chart.region(),true);
console.log('Chart checks passed: rotated terrain, boat/player/8×8, discovery, route, heading, hit tests, pin, pan and zoom.');

// Read the screen-up bearing through the pin projection and the marker angle
// from the actual rendered stroke. Neither depends on the animation algorithm.
const deg=180/Math.PI;
const wrap=a=>Math.atan2(Math.sin(a/deg),Math.cos(a/deg))*deg;
function renderedHeading(cursor,headingUp,map,reported){
 const c=world(400,300),n=world(400,200);
 const up=Math.atan2(n.x-c.x,c.y-n.y)*deg;
 assert.ok(reported>=0&&reported<360,'normalized external compass bearing');
 near(wrap(map.mapAngle()-up),0);near(wrap(reported-up),0);
 const prefix={boat:'M0 -20L10',player:'M0 -17L12',runner:'M0 -21L7'}[cursor];
 const marker=strokes.find(([path])=>path?.startsWith(prefix));
 assert.ok(marker,'missing '+cursor+' cursor');
 const angle=marker[1]*deg;
 assert.ok(Math.abs(wrap(headingUp?angle:up))<.1,headingUp?'cursor must point up':'north must remain up');
 return wrap(up+angle);
}

for(const cursor of ['player','boat','runner'])for(const headingUp of [false,true]){
 const driving=cursor==='boat',runner=cursor==='runner';
 const mode=cursor+' / '+(headingUp?'heading up':'north up');
 let reported;
 const map=env.makeChart({close:noop,blank:noop,pinning:()=>false,select:noop,pin:p=>pin=p,orient:v=>reported=v});
 const origin={x:9,y:18},session='test-'+mode;
 map.center(origin,100,true);
 let at=1700000000000;
 function sample(bearing,elapsed=250){
  const position={...origin,yaw:wrap(bearing-90)};
  map.set({...model,player:driving||runner?{...origin,yaw:15}:position,boat:driving?position:null,
   navigation:position,driving,runner,sampleAt:at+=elapsed,session,
   options:{headingUp},ports:[],target:null,trail:[],cells:[]});
 }
 const read=()=>renderedHeading(cursor,headingUp,map,reported);
 sample(359);settle();
 function turn(from,to,idle=0){
  const expected=wrap(to-from),sign=Math.sign(expected),distance=Math.abs(expected);
  const tag=mode+' '+from+' to '+to;
  let last=read(),moved=0,count=0,steps=0,first=0;
  assert.ok(Math.abs(wrap(last-from))<.1,tag+' initial position');
  // Frames stop while the chart is at rest. The new target only became known now.
  t+=idle;sample(to,idle||250);
  while(frame){
   assert.ok(++count<=150,tag+' failed to settle');
   paint();const next=read(),step=sign*wrap(next-last);last=next;
   assert.ok(step>=-.001,tag+' reversed direction');
   moved+=step;
   assert.ok(moved<=distance+.1,tag+' overshoot or wrong arc');
   if(count===1)first=step;
   if(step>.001)steps++;
  }
  assert.ok(Math.abs(wrap(last-to))<.1,tag+' never reached final heading');
  assert.ok(steps>=2,tag+' snapped to the new heading in one frame');
  if(idle)assert.ok(first<distance/3,tag+' first frame jumped '+first.toFixed(2)+' degrees after idle');
  return {first,steps,count};
 }
 turn(359,1);turn(1,359);
 const quarter=turn(359,89,1000);
 // During a held pan, incoming live headings must not move the point under
 // the mouse. On release the chart should pick up the new heading.
 const anchor=world(320,214);
 canvas.onpointerdown(event(320,214));canvas.onpointermove(event(353,215));
 sample(135);settle();colocated(world(353,215),anchor);
 canvas.onpointermove(event(368,263));sample(178);settle();colocated(world(368,263),anchor);
 canvas.onpointerup(event(368,263));settle();
 assert.ok(Math.abs(wrap(read()-178))<.1,mode+' did not resume after dragging');
 console.log(mode+' passed both north crossings and a 90-degree turn in '+quarter.count+
  ' frames, '+quarter.first.toFixed(2)+' degrees on the first frame after idle. Drag projection stayed anchored.');

 // A ten-hertz feed turns through the UE yaw discontinuity and true north.
 // Measure the screen on EVERY display refresh, including frames on which
 // the renderer failed to schedule a repaint (those count as zero movement).
 function continuous(hz){
  const tag=mode+' at '+hz+' Hz',dt=1000/hz,interval=hz/10,start=235,updates=22;
  const expected=10/interval,positions=[],steps=[];
  map.center(origin,100,true);sample(start,100);settle();
  let prev=read(),total=0;
  function advance(){
   if(frame)paint(dt);else t+=dt;
   const next=read(),step=wrap(next-prev);prev=next;total+=step;
   assert.ok(step>=-.001,tag+' moved backwards');
   assert.ok(total<=updates*10+.1,tag+' exceeded final heading');
   return step;
  }
  for(let i=0;i<updates*interval;i++){
   if(i%interval===0)sample(start+10*(1+i/interval),100);
   const step=advance();
   positions.push(total);
   if(i*dt>=250)steps.push(step);
  }
  const min=Math.min(...steps),max=Math.max(...steps);
  console.log(tag+' steady turn, min '+min.toFixed(4)+' and max '+max.toFixed(4)+' degrees per frame.');
  assert.ok(min>expected*.5&&max<expected*1.5,tag+' stalled or jumped during continuous motion');
  let remaining=hz*2;
  while(frame){assert.ok(remaining-- > 0,tag+' failed to settle');advance()}
  assert.ok(Math.abs(total-updates*10)<.1,tag+' did not complete the turn');
  return positions;
 }
 const sixty=continuous(60),oneTwenty=continuous(120);
 const mismatch=Math.max(...sixty.map((angle,i)=>Math.abs(angle-oneTwenty[2*i])));
 assert.ok(mismatch<1,mode+' heading differed by '+mismatch+' degrees at equal elapsed times');
 console.log(mode+' maximum 60/120 Hz difference '+mismatch.toFixed(4)+' degrees.');
}

// Walk diagonally at 6.7 m/s. Recover the displayed position via the painted
// label and pin projection, so a jumping cursor or follow camera is observable.
for(const follow of [false,true])for(const hz of [60,120]){
 const map=env.makeChart({close:noop,pin:p=>pin=p});
 const origin={x:9,y:15},dt=1000/hz,interval=hz/10,tag=(follow?'follow':'detached')+' '+hz+' Hz';
 let at=1700000000000;
 function sample(i,extra={}){
  const p={x:origin.x+i*.006,y:origin.y+i*.003,yaw:0};
  map.set({...onFoot,theme:'helm',boat:null,player:p,navigation:p,session:'walk',fast:true,sampleAt:at+=100,...extra});
  return p;
 }
 map.center(origin,1000,follow);sample(0);settle();
 let last=origin,goal=origin;
 for(let i=0;i<interval*12;i++){
  if(i%interval===0)goal=sample(1+i/interval);
  if(frame)paint(dt);else t+=dt;
  const [,x,y]=labels.find(([name])=>name==='YOU');
  const pos=world(x,y+34),dx=pos.x-last.x;
  colocated(world(400,300),follow?pos:origin);
  near(pos.y-origin.y,(pos.x-origin.x)/2);
  assert.ok(dx>=-1e-8&&pos.x<=goal.x+1e-8,tag+' reversed or overshot');
  if(i>=3*interval){
   assert.ok(dx>0&&dx<.012/interval,tag+' stalled or jumped between poses');
   assert.ok(goal.x-pos.x<.009,tag+' fell more than 150 ms behind');
  }
  last=pos;
 }
 const stop=t;settle();assert.ok(t-stop<=300,tag+' kept drifting after stop');
 const [,x,y]=labels.find(([name])=>name==='YOU');
 colocated(world(x,y+34),goal);
 if(!follow)continue;
 const anchor=world(350,250);
 canvas.onpointerdown(event(350,250));canvas.onpointermove(event(375,260));
 sample(13);settle();colocated(world(375,260),anchor);
 canvas.onpointerup(event(375,260));map.toggle();settle();
 // Discontinuities must display their true position on the first frame.
 for(const [i,patch] of [[14,{session:'next'}],[15,{session:'next',runner:true}],
  [500,{session:'next',runner:true}],[501,{session:null,fast:false,sampleAt:null}]]){
  const dest=sample(i,patch);paint(dt);colocated(world(400,300),dest);settle();
 }
}
console.log('Player translation passed at 60/120 Hz, following, panning, mode changes, warps and live/save transitions.');
