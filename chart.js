// Local chart projection. All positions use the game's 100 m grid.
function makeChart(actions){
 const canvas=document.getElementById('map'),ctx=canvas.getContext('2d'),tip=document.getElementById('tip');
 let W=0,H=0,zoom=9,cx=70,cy=0,following=false,drag,hover=null,model={},hits=[],terrain=null,schedule=0;
 // Y increases southward. Positive UE yaw turns clockwise from east.
 const rad=Math.PI/180, tau=Math.PI*2;
 let turn=0,cos=1,sin=0,heading=null,boatHeading=null,period=100,reset=false;
 const nav=()=>model.navigation||(model.driving&&model.boat)||model.player;
 const bearing=p=>Number.isFinite(p?.yaw)?(p.yaw+90)*rad:null;
 const delta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
 const project=(x,y)=>[W/2+((x-cx)*cos+(y-cy)*sin)*zoom,H/2+((y-cy)*cos-(x-cx)*sin)*zoom];
 const shift=(x,y)=>({x:(x*cos-y*sin)/zoom,y:(x*sin+y*cos)/zoom});
 function world(x,y){const d=shift(x-W/2,y-H/2);return {x:cx+d.x,y:cy+d.y}}
 const clamp=z=>Math.max(1,Math.min(1450,z));
 const draw=()=>{if(!schedule)schedule=requestAnimationFrame(paint)};
 // Spread each new angle over two sample intervals. The overlapping cosine
 // velocity curves sum to constant speed during a steady turn. Start clocks
 // on the first painted frame, so idle time never counts as time turning.
 function rotation(){
  let goal=null,value=null,steps=[];
  return function advance(next,now){
   if(next===null||value===null||reset){
    steps=[];goal=value=next;return value;
   }
   if(drag){steps=[];goal=value;return value}
   const angle=delta(goal,next);
   if(Math.abs(angle)>1e-7){
    steps.push({angle,start:now,duration:2*period});
    goal=next;
   }
   value=goal;
   for(let i=steps.length-1;i>=0;--i){
    const s=steps[i],f=(now-s.start)/s.duration;
    if(f>=1){steps.splice(i,1);continue}
    value-=s.angle*(1-f+Math.sin(tau*f)/tau);
   }
   if(steps.length)draw();
   return value;
  }
 }
 const cursorAngle=rotation(),mapAngle=rotation(),vesselAngle=rotation();
 function orientation(now){
  const target=bearing(nav());
  heading=cursorAngle(target,now);
  boatHeading=vesselAngle(model.driving?null:bearing(model.boat),now);
  const up=model.options.headingUp&&target!==null;
  turn=mapAngle(up?target:0,now);
  cos=Math.cos(turn);sin=Math.sin(turn);
  reset=false;
  // Keep the relative route arrow in step with the rendered cursor.
  if(actions.steer)actions.steer(heading===null||target===null?0:delta(heading,target)/rad);
 }
 function resize(){
  W=canvas.clientWidth;H=canvas.clientHeight;if(!W||!H)return;
  const d=Math.min(2,devicePixelRatio);
  if(canvas.width!==Math.round(W*d)||canvas.height!==Math.round(H*d)){
   canvas.width=Math.round(W*d);canvas.height=Math.round(H*d);ctx.setTransform(d,0,0,d,0,0);
  }
  draw();
 }
 new ResizeObserver(resize).observe(canvas);resize();
 const line=(x1,y1,x2,y2,color,w=1)=>{ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.strokeStyle=color;ctx.lineWidth=w;ctx.stroke()};
 function dot(x,y,r,color,fill,w=1){
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
  if(fill){ctx.fillStyle=fill;ctx.fill()}if(color){ctx.lineWidth=w;ctx.strokeStyle=color;ctx.stroke()}
 }
 function txt(str,x,y,size,color,align='center',halo=false,font='Consolas,monospace'){
  ctx.font=size+'px '+font;ctx.textAlign=align;ctx.textBaseline='middle';
  if(halo){ctx.lineJoin='round';ctx.strokeStyle='#081c25';ctx.lineWidth=4;ctx.strokeText(str,x,y)}
  ctx.fillStyle=color;ctx.fillText(str,x,y)
 }
 // Soften the game's explored-cell mask. Isolines follow the saved reveal values, not seabed depth.
 function reveal(cells,north){
  if(!cells?.length)return null;
  const x0=-105,y0=north?-1130:-185,w=365,h=north?230:365;
  let a=new Float32Array(w*h),b=new Float32Array(w*h);
  for(let [x,y,fog] of cells){
   x-=x0;y-=y0;if(x<1||x>=w-1||y<1||y>=h-1)continue;a[y*w+x]=1-fog/255;
  }
  for(let i=0;i<3;i++){
   for(let p=w;p<a.length-w;p++)b[p]=(a[p-1]+2*a[p]+a[p+1])/4;
   for(let p=w;p<a.length-w;p++)a[p]=(b[p-w]+2*b[p]+b[p+w])/4;
  }
  const img=document.createElement('canvas');img.width=w;img.height=h;
  const g=img.getContext('2d'),im=g.createImageData(w,h);
  for(let p=0;p<a.length;p++){im.data.set([29,107,123,Math.round(128*a[p])],4*p)}
  g.putImageData(im,0,0);
  const contours=[];
  for(const level of [.035,.13,.32,.58,.83]){
   const path=new Path2D();
   for(let y=0;y<h-1;y++)for(let x=0;x<w-1;x++){
    const p=y*w+x,t=a[p],r=a[p+1],u=a[p+w+1],l=a[p+w];
    if(Math.min(t,r,u,l)>=level||Math.max(t,r,u,l)<level)continue;
    const v=[];
    if((t>=level)!=(r>=level))v.push([(level-t)/(r-t),0]);
    if((r>=level)!=(u>=level))v.push([1,(level-r)/(u-r)]);
    if((u>=level)!=(l>=level))v.push([(level-l)/(u-l),1]);
    if((l>=level)!=(t>=level))v.push([0,(level-t)/(l-t)]);
    for(let k=0;k<v.length;k+=2){
     path.moveTo(x+v[k][0]+.5,y+v[k][1]+.5);path.lineTo(x+v[k+1][0]+.5,y+v[k+1][1]+.5)
    }
   }
   contours.push(path)
  }
  return {img,contours,x0,y0};
 }
 const symbols={
  Dock:'M0 -3 V6 M-5 1 Q-4 6 0 6 Q4 6 5 1 M-4 -1H4 M0 -3a2 2 0 1 0 -.01 0',
  Facility:'M-5 5V-3L0-6 5-3V5H-5ZM-1 5V1H1V5',
  Fuel:'M-5 5V-5H1V5M-6 5H2M-4 -1H0M1 0H3V3Q6 5 6 2V-2L4-4',
  Beacon:'M-4 5L0 -2L4 5ZM-4 -5Q-7 -3 -5 0M4 -5Q7 -3 5 0',
  Grave:'M0 -5V5M-4 -2H4',Tower:'M-5 5L0-6 5 5 M-4 2H4 M-4-2H4',
  Seed:'M-4 4Q-6-5 5-5Q5 5-4 4ZM-5 5L1-1',
  Habitat:'M-5-2L0-5 5-2V3L0 6-5 3ZM-2 0H2M0-2V2',
  Pin:'M-3 6V-6L5-3 -3 0',Cave:'M-6 4L-1-5 1-5 6 4H2L0 0-2 4Z',
  Node:'M-4 0H4M0 -4V4',Gyro:'M-4-4V4M4-4V4M-4 0H4',Settlement:'M-6 0L0-5 6 0M-4 0V5H4V0'
 };
 const paths=Object.fromEntries(Object.entries(symbols).map(([k,v])=>[k,new Path2D(v)]));
 const northTip=new Path2D('M0-17L5 3 0 0 -5 3Z'),southTip=new Path2D('M0 15L-5 3 0 1 5 3Z');
 const checkMark=new Path2D('M-5 0L-1 4 5-4'),moored=new Path2D('M-6 1L0-1 6 1 4 5H-4ZM-3 0V-4H3V0M0-4V-6');
 const arrow=new Path2D('M0 -17L12 12 0 7 -12 12Z');
 const hull=new Path2D('M0 -20L10 -6 8 14 -8 14 -10 -6Z');
 const cabin=new Path2D('M-5 -4L0 -7 5 -4 5 3 -5 3ZM-5 6H5V9H-5Z');
 // Fixed screen-space dimensions, like the boat. Leave the body symmetric
 // until a heading is available so a missing reading never points north.
 const runnerBody=new Path2D('M-6 -13H6V13H-6Z'+
  [-13,-6,1,8].map(y=>'M-11 '+y+'h3.5v5h-3.5ZM7.5 '+y+'h3.5v5h-3.5Z').join(''));
 const runnerCab=new Path2D('M-4 -10H4L5 -6H-5ZM-4 -1H4V10H-4Z');
 const runnerFront=new Path2D('M0 -21L7 -15H-7Z');
 function bearingCompass(x,y){
  ctx.save();ctx.translate(x,y);ctx.rotate(-turn);
  dot(0,0,21,'#557783','#081d28e8');
  line(-24,0,24,0,'#416573');line(0,-23,0,24,'#416573');
  ctx.fillStyle='#bceae6';ctx.fill(northTip);ctx.fillStyle='#4a7983';ctx.fill(southTip);ctx.restore();
  txt('N',x-31*sin,y-31*cos,11,'#d3fffa','center',true);
 }
 const fmt=n=>String(+n.toFixed(2));
 let track;
 function trailPath(points){
  // Turning the chart should not have to rebuild thousands of trail points.
  const last=points.at(-1);
  if(track&&track.first===points[0]&&track.last===last&&track.n===points.length)return track.line;
  const line=new Path2D();
  points.forEach((v,i)=>{
   if(!i||v.break||Math.hypot(v.x-points[i-1].x,v.y-points[i-1].y)>10)line.moveTo(v.x,v.y);
   else line.lineTo(v.x,v.y);
  });
  track={first:points[0],last,n:points.length,line};return line;
 }
 let scaleKey;
 function grid(step){
  // Draw the grid in world space. The coordinate labels stay horizontal,
  // moving to the other edge when a line is too oblique to label there.
  const rx=(W*Math.abs(cos)+H*Math.abs(sin))/2,ry=(W*Math.abs(sin)+H*Math.abs(cos))/2;
  const stride=step*zoom;
  const x0=Math.floor((cx-rx/zoom)/step),x1=Math.ceil((cx+rx/zoom)/step);
  const y0=Math.floor((cy-ry/zoom)/step),y1=Math.ceil((cy+ry/zoom)/step);
  ctx.save();ctx.translate(W/2,H/2);ctx.rotate(-turn);
  ctx.beginPath();
  for(let i=x0;i<=x1;i++){const x=(i*step-cx)*zoom;ctx.moveTo(x,-ry);ctx.lineTo(x,ry)}
  for(let j=y0;j<=y1;j++){const y=(j*step-cy)*zoom;ctx.moveTo(-rx,y);ctx.lineTo(rx,y)}
  ctx.strokeStyle='#609eab42';ctx.lineWidth=1;ctx.stroke();
  ctx.fillStyle='#8ecedd38';ctx.beginPath();
  for(let i=x0;i<x1;i++)for(let j=y0;j<y1;j++){
   const x=(i*step-cx)*zoom,y=(j*step-cy)*zoom;
   const dx=x*cos+y*sin,dy=y*cos-x*sin;
   if(Math.abs(dx)>W/2+stride*1.42||Math.abs(dy)>H/2+stride*1.42)continue;
   ctx.moveTo(x-3,y);ctx.lineTo(x+3,y);ctx.moveTo(x,y-3);ctx.lineTo(x,y+3);
   for(let a=0;a<5;a++)for(let b=0;b<5;b++)ctx.fillRect(x+a*stride/5-.5,y+b*stride/5-.5,1,1);
  }
  ctx.strokeStyle='#6895a38a';ctx.stroke();ctx.restore();
  function label(n,v,x,y){
   const name=(model.options.headingUp?n+' ':'')+fmt(v);
   if(Math.abs(x)>=Math.abs(y)){
    const px=W/2+((v-(n==='X'?cx:cy))*zoom+y*(H/2-10))/x;
    if(px>40&&px<W-26)txt(name,px,10,10,'#83a4b2');
   }else{
    const py=H/2+((v-(n==='X'?cx:cy))*zoom+x*(W/2-6))/y;
    if(py>22&&py<H-19)txt(name,6,py,10,'#83a4b2','left');
   }
  }
  for(let i=x0;i<=x1;i++)label('X',i*step,cos,-sin);
  for(let j=y0;j<=y1;j++)label('Y',j*step,sin,cos);
 }
 function paint(now){
  schedule=0;if(!W||!H||!model.ports)return;
  orientation(now);
  const {boat,target,ports,selected,active,trail,marks,hide,options,driving,runner}=model;
  const player=nav();
  const north=cy<-500;
  const bg=ctx.createRadialGradient(W*.54,H*.48,10,W*.54,H*.48,Math.max(W,H)*.75);
  bg.addColorStop(0,north?'#183341':'#102f3b');bg.addColorStop(1,'#05141e');ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
  if(options.reveal){
   if(!terrain||terrain.north!==north||terrain.cells!==model.cells)terrain={north,cells:model.cells,data:reveal(model.cells,north)};
   const mask=terrain.data;
   if(mask){
    ctx.save();ctx.translate(...project(mask.x0,mask.y0));ctx.rotate(-turn);ctx.scale(zoom,zoom);
    ctx.drawImage(mask.img,0,0);ctx.lineWidth=.85/zoom;
    mask.contours.forEach((path,i)=>{ctx.strokeStyle=['#37697e90','#42819765','#56a3af55','#63b5bc44','#5bbac033'][i];ctx.stroke(path)});ctx.restore()
   }
  }
  const step=[.05,.1,.2,.5,1,2,5,10,20,50,100,200].find(n=>n*zoom>=74)||200;
  grid(step);
  if(scaleKey!==zoom){
   scaleKey=zoom;
   const scale=document.getElementById('scale');
   scale.innerHTML=(step>=10?fmt(step/10)+' km':fmt(step*100)+' m')+'<span style="width:'+Math.round(step*zoom)+'px"></span>';
  }
  const sea=document.querySelector('#sea span'),seaName=north?'Frozen Sea':'Open Sea';
  if(sea.textContent!==seaName)sea.textContent=seaName;
  document.querySelector('[data-action=follow]').classList.toggle('on',following);
  const hasPlayer=player&&(player.y<-500)===north;
  const pp=hasPlayer?project(player.x,player.y):null;
  if(options.trail&&trail.length>1){
   ctx.save();ctx.translate(W/2,H/2);ctx.rotate(-turn);ctx.scale(zoom,zoom);ctx.translate(-cx,-cy);
   ctx.strokeStyle='#6ddfcea0';ctx.lineWidth=2/zoom;ctx.lineJoin='round';ctx.stroke(trailPath(trail));ctx.restore();
  }
  if(target&&pp&&(target.y<-500)===north){
   const end=project(target.x,target.y);
   ctx.setLineDash([8,6]);line(...pp,...end,'#ffc075',2);ctx.setLineDash([]);
  }
  const occupied=[],labels=[],items=[];hits=[];
  const box=(x,y,w,h)=>[x-w/2,y-h/2,x+w/2,y+h/2];
  function reserve(x,y,w,h,force=false){
   const b=box(x,y,w,h);
   if(!force&&(b[0]<8||b[2]>W-8||b[1]<18||b[3]>H-9||occupied.some(r=>r[2]>b[0]&&r[0]<b[2]&&r[1]<b[3]&&r[3]>b[1])))return false;
   occupied.push(b);return true;
  }
  const area=canvas.getBoundingClientRect(),bounds={};
  for(const s of ['.tools','#sea','#readout','.controls','#scale']){
   const b=document.querySelector(s).getBoundingClientRect();
   const rect=[b.left-area.left-4,b.top-area.top-4,b.right-area.left+4,b.bottom-area.top+4];
   occupied.push(rect);bounds[s]=rect;
  }
  const compass=options.headingUp||W>=540&&H>=460;
  if(compass){
   const y=bounds['#sea'][3]+42;
   const pt=y+38<bounds['.controls'][1]?[W-46,y]:[48,bounds['.tools'][3]+44];
   reserve(...pt,74,74,true);
   bearingCompass(...pt);
  }
  if(pp){reserve(...pp,40,42,true);reserve(pp[0],pp[1]-30,41,16,true)}
  const boatPt=boat&&(boat.y<-500)===north?project(boat.x,boat.y):null;
  const separate=!driving&&boatPt&&(!pp||Math.hypot(boatPt[0]-pp[0],boatPt[1]-pp[1])>34);
  if(separate)reserve(...boatPt,23,23,true);
  ports.forEach((p,i)=>{
   if((p.y<-500)!==north)return;
   let [x,y]=project(p.x,p.y);
   if(x<0||x>W||y<0||y>H)return;
   const quest=active.has(p.name)&&options.quests;
   const focus=selected===p.name||target?.name===p.name;
   if(!focus&&!quest&&(hide.has(p.cat)||(!options.cleared&&marks[p.name]?.cleared)))return;
   const large=focus||quest||p.cat==='Pin'||['Facility','Fuel','Beacon','Dock','Settlement'].includes(p.cat);
   const priority=(focus?300:0)+(quest?200:0)+(p.cat==='Pin'?155:0)+(large?100:0)+(i<12?20:0)+(hover===p.name?350:0);
   items.push({x,y,p,i,quest,focus,large,priority});
  });
  items.sort((a,b)=>b.priority-a.priority);
  const shown=[];
  for(const v of items){
   let {p,x,y,quest,focus,large}=v;
   const big=(large&&zoom>=4.2)||focus||quest||hover===p.name||zoom>21;
   const r=big?(focus?14:11):zoom>5?4:3;
   let shifted=false;
   if(pp&&Math.hypot(pp[0]-x,pp[1]-y)<r+16){
    const angle=Math.atan2(y-pp[1],x-pp[0])||0;
    x=pp[0]+(r+22)*Math.cos(angle);y=pp[1]+(r+22)*Math.sin(angle);shifted=true;
   }
   const near=shown.find(o=>Math.hypot(o.x-x,o.y-y)<o.r+r+3);
   if(near){
    if(!large&&zoom<20)continue;
    if((focus||quest||zoom>12)){x=near.x+near.r+r+4;shifted=true}else continue;
   }
   if(shifted)line(v.x,v.y,x,y,'#9ac3ca99');
   const color=focus||quest?'#ffc273':marks[p.name]?.cleared?'#7ca69e':p.color;
   const discovered=!!(p.discovered||marks[p.name]?.visited)&&!marks[p.name]?.cleared;
   const o={x,y,r,p,big,color,quest,focus,discovered};
   shown.push(o);reserve(x,y,r*2+3,r*2+3,true);
   if(((options.labels&&(big||zoom>14))||focus||quest)&&x>=8&&x<=W-8&&y>=8&&y<=H-8)labels.push(o);
  }
  for(const {x,y,p,r,color,big,focus,quest,discovered} of shown.slice().reverse()){
   if(focus||quest||hover===p.name)dot(x,y,r+5,color+'8a',color+'14');
   if(big){
    dot(x,y,r,color,focus||quest?'#382d21':'#0c202b',1.55);
    ctx.save();ctx.translate(x,y);ctx.strokeStyle=color;ctx.lineJoin='round';ctx.lineCap='round';ctx.lineWidth=1.45;
    ctx.stroke(marks[p.name]?.cleared?checkMark:paths[p.cat]||paths.Facility);ctx.restore();
    if(discovered){
     ctx.save();ctx.translate(x+r*.77,y-r*.77);
     dot(0,0,5.4,'#08232c','#73f7d7',1.3);ctx.scale(.57,.57);
     ctx.strokeStyle='#073031';ctx.lineWidth=2.6;ctx.stroke(checkMark);ctx.restore();
    }
   }else dot(x,y,r,discovered?'#73f7d7':'#0b2029',color,1.3);
   hits.push({x,y,r:r+5,p})
  }
  for(const {x,y,p,r,color,quest,focus} of labels){
   const name=p.name.replace('Navigation Beacon','Beacon').replace('Refuel Outpost','Refuel').replace('The Last Listener Station','Last Listener').replace('Central Warehouse Alpha','Warehouse Alpha').replace('Sanctuary Dock','Dock');
   const size=focus||quest?13:12,ff='"Segoe UI",Arial,sans-serif';
   ctx.font=size+'px '+ff;const w=ctx.measureText(name).width+10;
   for(const [a,b] of [[x,y+r+13],[x,y-r-13],[x+r+6+w/2,y],[x-r-6-w/2,y]]){
    if(!reserve(a,b,w,18))continue;
    txt(name,a,b,size,focus||quest?color:'#c7dce2','center',true,ff);
    hits.push({x:a,y:b,w,h:17,p});break;
   }
  }
  if(separate){
   ctx.save();ctx.translate(...boatPt);dot(0,0,12,'#d5f1fa','#153643',1.7);ctx.strokeStyle='#ecfcff';ctx.stroke(moored);
   if(boatHeading!==null){
    ctx.rotate(boatHeading-turn);ctx.fillStyle='#e1f7ff';
    ctx.beginPath();ctx.moveTo(0,-20);ctx.lineTo(4,-13);ctx.lineTo(-4,-13);ctx.fill();
   }
   ctx.restore();
   hits.push({x:boatPt[0],y:boatPt[1],r:14,p:{...boat,name:'Your boat',cat:'Boat'}})
  }
  if(pp){
   const [x,y]=pp;ctx.save();ctx.translate(x,y);
   const grad=ctx.createRadialGradient(0,0,4,0,0,65);grad.addColorStop(0,'#47f1db55');grad.addColorStop(1,'#47f1db00');
   dot(0,0,65,null,grad);dot(0,0,43,'#78ffdc38');dot(0,0,24,'#78ffdc80','#50ebce16',1.4);
   if(heading!==null)ctx.rotate(heading-turn);
   ctx.fillStyle='#68ffe0';ctx.strokeStyle='#102a2e';ctx.lineWidth=2;
   if(runner){
    ctx.stroke(runnerBody);ctx.fill(runnerBody);
    if(heading!==null){
     ctx.fillStyle='#115052';ctx.fill(runnerCab);
     ctx.fillStyle='#ddfff7';ctx.stroke(runnerFront);ctx.fill(runnerFront);
    }
   }else if(heading===null)dot(0,0,9,'#042929','#60fbe3',2);
   else if(driving){
    ctx.stroke(hull);ctx.fill(hull);ctx.fillStyle='#115052';ctx.fill(cabin);
   }else{ctx.stroke(arrow);ctx.fill(arrow)}
   ctx.restore();txt(runner?'8×8':driving?'BOAT':'YOU',x,y-34,11,'#88fbe1','center',true);
   hits.push({x,y,r:20,p:{...player,name:runner?'Surface Runner (8×8)':driving?'Your boat':'Your location',
    cat:runner?'Runner':driving?'Boat':'Player'}})
  }
 }
 function center(p,z,follow=false){if(!p)return;cx=p.x;cy=p.y;following=follow;zoom=clamp(z||zoom);draw()}
 function frame(dx,dy,w,h){
  // Leave enough room for both endpoints throughout a turn.
  if(model.options?.headingUp&&bearing(nav())!==null)return Math.min(w,h)/Math.hypot(dx,dy);
  return Math.min(w/dx,h/dy)
 }
 function fit(north=cy<-500){center(north?{x:60,y:-1008}:{x:70,y:-2},north?frame(95,94,W,H):frame(310,330,W,H))}
 function zoomAt(m,x=W/2,y=H/2){
  const a=world(x,y);zoom=clamp(zoom*m);if(!following){const d=shift(x-W/2,y-H/2);cx=a.x-d.x;cy=a.y-d.y}draw()
 }
 function pick(x,y){
  return hits.findLast(h=>h.r&&Math.hypot(x-h.x,y-h.y)<=h.r)?.p||hits.find(h=>h.w&&Math.abs(x-h.x)<h.w/2&&Math.abs(y-h.y)<h.h/2)?.p
 }
 canvas.onwheel=e=>{e.preventDefault();zoomAt(Math.exp(-Math.sign(e.deltaY)*.25),e.offsetX,e.offsetY);tip.hidden=true};
 canvas.onpointerdown=e=>{actions.close();if(e.button!==0)return;tip.hidden=true;drag={x:e.offsetX,y:e.offsetY,cx,cy};canvas.setPointerCapture(e.pointerId)};
 canvas.onpointermove=e=>{
  const {offsetX:x,offsetY:y}=e;
  if(drag){
   if(Math.hypot(x-drag.x,y-drag.y)>4||drag.moved){const d=shift(x-drag.x,y-drag.y);drag.moved=true;following=false;cx=drag.cx-d.x;cy=drag.cy-d.y;canvas.style.cursor='grabbing';draw()}return;
  }
  const hit=pick(x,y);
  if(hover!==hit?.name){hover=hit?.name;draw()}
  canvas.style.cursor=actions.pinning()?'crosshair':hit?'pointer':'grab';
  tip.hidden=!hit;if(!hit)return;
  tip.textContent=hit.name;
  const sub=document.createElement('small');sub.textContent=actions.describe(hit);tip.append(sub);
  tip.style.left=Math.min(x+15,W-tip.offsetWidth-8)+'px';tip.style.top=(y>95?y-tip.offsetHeight-12:y+18)+'px';
 };
 canvas.onpointerleave=()=>{tip.hidden=true;hover=null;draw()};
 canvas.onpointerup=e=>{
  if(!drag)return;
  const clicked=!drag.moved;drag=null;canvas.style.cursor='grab';tip.hidden=true;hover=null;draw();
  if(clicked){const p=pick(e.offsetX,e.offsetY);if(actions.pinning())actions.pin(world(e.offsetX,e.offsetY));else if(p)actions.select(p);else actions.blank()}
 };
 canvas.onpointercancel=()=>{drag=null;canvas.style.cursor='grab';draw()};
 canvas.oncontextmenu=e=>{e.preventDefault();actions.pin(world(e.offsetX,e.offsetY))};
 return {set(m){
   if(m.session!==model.session||!!m.sampleAt!==!!model.sampleAt){
    reset=true;period=100;
   }else if(m.sampleAt>model.sampleAt){
    const ms=m.sampleAt-model.sampleAt;
    period=ms>360?(m.fast?100:225):Math.max(90,Math.min(155,ms));
   }
   model=m;const p=nav();if(following&&p&&!drag){cx=p.x;cy=p.y}draw()},center,fit,zoomAt,resize,
  // A view transition captures the new map before the next animation frame.
  redrawNow(){resize();if(schedule)cancelAnimationFrame(schedule);paint(performance.now())},
  start(p){center(p||{x:70,y:0},Math.max(5,Math.min(W/97,H/74)),!!p)},
  toggle(){if(following){following=false;draw()}else center(nav(),Math.max(zoom,8),true)},
  region(){return cy<-500},view(){return {cx,cy,zoom}},route(a,b){
    if(!a||(a.y<-500)!==(b.y<-500))return center(b,10);
    center({x:(a.x+b.x)/2,y:(a.y+b.y)/2},Math.max(1,Math.min(26,frame(Math.abs(a.x-b.x)+2,Math.abs(a.y-b.y)+2,W-145,H-190))))}}
}

