// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Screen-space decoration only. The moving, world-aligned reveal mask in
// chart.js is still driven by the save. These edge lines carry no depth data.
function oceanTexture(){
 const art=document.createElement('canvas');
 // Reuse one texture through every animation, pan, resize and DPR change.
 // A fixed working size also caps allocation on large/multi-monitor displays.
 art.width=1920;art.height=1080;
 const g=art.getContext('2d');
 const sea=g.createRadialGradient(940,535,0,940,535,1110);
 sea.addColorStop(0,'#00293d');sea.addColorStop(.66,'#002136');sea.addColorStop(1,'#001727');
 g.fillStyle=sea;g.fillRect(0,0,art.width,art.height);

 // A shared, deterministic profile at several wavelengths keeps neighboring
 // lines related. Offset each octave slightly to let the spacing ebb and flow.
 function corner(x,y,w,h,seed,intensity){
  g.save();g.translate(x,y);g.scale(w/850,h/460);
  const samples=Array.from({length:320},()=>{
   seed=(Math.imul(1664525,seed)+1013904223)>>>0;
   return seed/2147483648-1;
  });
  function noise(t){
   const j=Math.floor(t),f=t-j;
   return samples[j]+(samples[j+1]-samples[j])*f*f*(3-2*f);
  }
  // Blend the rims into the darker water on either side of each ridge.
  g.lineJoin='round';
  for(let i=15;i>=-15;i--){
   const base=i*(3.5+Math.abs(i)*.94);
   const contour=new Path2D();
   for(let u=-4;u<=1280;u+=2){
    const offset=base*(.95+.5*noise((u+516)/167));
    const t=u+400+offset*.45;
    const v=453-u*.54+offset+68*noise(t/219)+25*noise((t+offset*.26)/92)
     +11*noise(t/56)+4*noise((t+offset*.15)/24)+1.3*noise(t/11);
    if(u===-4)contour.moveTo(u,v);
    else contour.lineTo(u,v);
   }
   const power=Math.exp(-Math.abs(i)*.22)*intensity;
   g.strokeStyle='rgba(16,158,184,'+(.13*power)+')';
   g.lineWidth=56;g.stroke(contour);
   g.strokeStyle='rgba(4,218,223,'+(.15*power)+')';
   g.lineWidth=13;g.stroke(contour);
   g.strokeStyle='rgba(77,248,245,'+(.16*intensity+.58*power)+')';
   g.lineWidth=Math.abs(i)<2?1.8:1.4;g.stroke(contour);
  }
  g.restore();
 }
 // Keep the shape of the ridges but reduce the backlight behind place names.
 corner(0,0,620,340,471,.34);
 corner(1920,1080,-825,-512,937,.38);
 corner(0,1080,390,-280,126,.14);
 corner(1920,0,-235,177,81,.09);
 return art;
}

function makeOceanSkin(){
 const helm={
  grid:'#4cc1da40',dots:'#8edcea36',coordinate:'#aed6df',guide:'#ff9f12',
  text:'#f6fcff',accent:'#ffa022',cursor:'#4fffe2',stroke:'#04191e',projection:'#66ffea'
 };
 const classic={
  classic:true,grid:'#609eab42',dots:'#8ecedd38',coordinate:'#83a4b2',guide:'#ffc075',
  text:'#c7dce2',accent:'#ffc273',cursor:'#68ffe0',stroke:'#102a2e'
 };
 let art;
 return function drawOcean(ctx,width,height,north,theme){
  if(theme==='classic'){
   const x=width*.54,y=height*.48;
   const bg=ctx.createRadialGradient(x,y,10,x,y,Math.max(width,height)*.75);
   bg.addColorStop(0,north?'#183341':'#102f3b');bg.addColorStop(1,'#05141e');
   ctx.fillStyle=bg;ctx.fillRect(0,0,width,height);
   return classic;
  }
  if(!art)art=oceanTexture();
  ctx.drawImage(art,0,0,width,height);
  if(north){ctx.fillStyle='#9fe5ff1a';ctx.fillRect(0,0,width,height)}
  return helm;
 };
}
