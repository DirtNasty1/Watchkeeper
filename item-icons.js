// SPDX-License-Identifier: GPL-3.0-or-later
// Original Watchkeeper artwork. Only developer-authored paths go into SVG.
// Names from saves, tracking and search are lookup keys, never markup.
'use strict';
globalThis.ItemIcons=(()=>{
 const art=new Map(), families=new Map(), searchNames=new Map();
 function key(name){
  return String(name??'').toLowerCase()
   .replace(/^da_(?:(?:material|part|itemloot|item|consumable)_)?/,'')
   // Loot furniture such as TrashTrash10 differs from loose Trash_Trash_10.
   // The save and live parsers both preserve this boundary before the digits.
   .replace(/^trash[ _]+trash[ _]+(10|11|13)$/,'trashbag$1')
   .replace(/[^a-z0-9]/g,'');
 }
 function svg(body){
  return '<svg class="itemIcon" viewBox="-2 -1.5 68 51" aria-hidden="true" focusable="false" fill="none" stroke-linejoin="round" stroke-linecap="round">'+body+'</svg>';
 }
 function add(names,body){
  const icon=svg(body);
  for(const name of names)art.set(key(name),icon);
 }
 // Only named variants of a single item are search aliases. Unrelated items
 // often share an illustration or a fallback family.
 function addNamed(names,body){
  add(names,body);
  const labels=Object.freeze(names);
  for(const name of labels)searchNames.set(key(name),labels);
 }
 function family(prefix,body){families.set(key(prefix),svg(body))}
 // Utility colors follow the game connections. Keep these separate from
 // general accents on ammo, equipment and the dashboard itself.
 const utilityColors={Electric:'#328aff',Fuel:'#ff851e',Water:'#f5f8fb',Gas:'#46db68',Data:'#ffda24'};

 const teddy=`
  <g fill="#b97437" stroke="#623b21">
   <ellipse cx="32" cy="32" rx="12" ry="13"/>
   <ellipse cx="19" cy="29" rx="5" ry="9" transform="rotate(34 19 29)"/>
   <ellipse cx="45" cy="29" rx="5" ry="9" transform="rotate(-34 45 29)"/>
   <circle cx="19" cy="39" r="7"/><circle cx="45" cy="39" r="7"/>
   <circle cx="20" cy="9" r="6"/><circle cx="44" cy="9" r="6"/></g>
  <ellipse cx="32" cy="34" rx="7" ry="8" fill="#e9b776"/>
  <g fill="#714729"><circle cx="20" cy="9" r="3"/><circle cx="44" cy="9" r="3"/>
   <circle cx="19" cy="39" r="4"/><circle cx="45" cy="39" r="4"/></g>
  <ellipse cx="32" cy="15" rx="14" ry="12" fill="#d4934c"/>
  <ellipse cx="32" cy="19" rx="7" ry="5" fill="#ffdc99"/>
  <g fill="#221b17"><circle cx="26" cy="13" r="1.8"/><circle cx="38" cy="13" r="1.8"/>
   <path d="M29 16H35Q34 19 32 19T29 16"/></g>
  <path fill="#55c5cf" stroke="#165571" d="M24 23 32 26 40 23V31L32 28 24 31Z"/>`;
 add(['crate'],`
  <path fill="#405e71" stroke="#8caabc" d="M6 13 32 4 58 13V35L32 45 6 35Z"/>
  <path fill="#7894a7" d="M6 13 32 4 58 13 32 23Z"/>
  <path fill="#223e50" d="M32 23 58 13V35L32 45Z"/>
  <path stroke="#b5d0da" d="M6 13 32 23 58 13M32 23V45M12 16V37M26 21V42M39 21V42M52 16V37"/>
  <path fill="#ffc078" d="M21 8 45 18 45 26 50 24 50 16 27 6Z"/>`);

 // Resources
 // Shared geometric details for original tools, parts and materials.
 function shape(color,d,edge='none',width=1){
  return `<path fill="${color}" d="${d}" stroke="${edge}" stroke-width="${width}"/>`;
 }
 function line(color,d,width=2){return shape('none',d,color,width)}
 function disc(x,y,r,color,edge='none',width=1){
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="${edge}" stroke-width="${width}"/>`;
 }
 function group(transform,body){return `<g transform="${transform}">${body}</g>`}
 function repeat(n,create){return Array.from({length:n},(_,i)=>create(i)).join('')}
 // Refined stock arrives in bound bales. Surface marks distinguish similar
 // metals, composites and liquids even when the app is using small icons.
 {
  const shade='#162633',white='#f4fbff';
  const textures={
   sheet:line('#fff8','M12 16L25 8M14 20L32 7M40 28L53 19M42 31L54 23',1.5),
   gloss:shape('#fff7','M10 16L22 7 30 6 12 21ZM32 36L51 16 56 19 42 34Z'),
   fibre:repeat(8,i=>line('#ffffff50','M'+(13+5*i)+' '+(18-Math.min(8,i*2))+'l-3 16',1.3)),
   foil:shape('#fff7','M11 21L16 12 23 14 27 8 30 17ZM35 30L51 16 54 24 45 27 43 33Z'),
   weave:line('#fff5','M10 20L22 9M12 24L30 7M19 29L41 8M27 31L48 12M36 32L54 17M44 32L54 22',2),
   grain:repeat(16,i=>disc(13+((i*13)%39),13+((i*11)%17),i%2?1:1.7,i%3?'#07172044':'#fff6','none')),
   coil:repeat(5,i=>'<ellipse cx="32" cy="21" rx="'+(23-i*3.5)+'" ry="'+(14-i*2.6)+'" stroke="#ffe4dd" stroke-width="1.2"/>')
  };
  function bale(c,shadow,finish,band='#47505a'){
   return shape(shadow,'M5 20Q5 11 18 8L30 5Q41 3 51 8Q59 12 59 22V29Q58 36 44 40L29 44Q19 46 9 39Q5 36 5 30Z',shade,1.5)+
    shape(c,'M5 20Q5 13 16 9L30 5Q41 2 52 9Q60 14 58 21Q56 28 45 31L29 36Q19 38 9 31Q5 28 5 20Z')+
    line('#ffffff88','M8 17Q10 12 20 10L33 6M9 30Q15 36 23 36',1.5)+textures[finish]+
    line('#ffffff36','M9 35Q18 42 26 40L47 34',1.4)+
    shape(band,'M12 11L19 8 53 27 54 35 48 39 47 31ZM39 4L47 6 19 35 19 44 13 42 13 33Z',shade,1)+
    line('#ffffff63','M15 11L46 29M42 6L34 15M26 23L16 34',1.5)+shape('#9aa4a8','M19 27L23 23 28 26 24 30Z')+disc(24,26,1.8,shade);
  }
  for(const [names,color,shadow,finish,band] of [
   [['Aluminium','Aluminum'],'#bdc2c8','#747e89','sheet'],
   [['Carbon Fiber','Carbon Fibre'],'#202733','#09121d','weave','#747880'],
   [['Copper','Copper Wire','Wire'],'#dc9265','#863f26','grain'],
   [['Fabric','Cloth'],'#ff7819','#b7380d','fibre'],
   [['Glass','Glass pane'],'#6b9fb6','#2a5569','gloss'],
   [['Gold'],'#dcac37','#99701e','foil'],
   [['Iron'],'#898d91','#51575c','grain'],
   [['Neutronium'],'#e021b5','#811773','foil'],
   [['Plasma Gel'],'#45e2fa','#149cc8','gloss'],
   [['Plastic','Polymer'],'#b4d939','#749c29','grain'],
   [['Polyurethane'],'#ffb423','#bb6e0f','grain'],
   [['Rubber','Rubber sheet'],'#33383e','#10151a','fibre','#88919a'],
   [['Silicon','Silica','Quartz'],'#faf9f6','#c7cacc','foil'],
   [['Stainless Steel','Steel'],'#dce5ed','#6e8599','gloss'],
   [['Titanium'],'#879cba','#354672','sheet','#9ca5b5'],
   [['Cardboard'],'#c49058','#86552e','fibre','#363333'],
   [['Graphene'],'#485159','#222a30','weave','#ebebdf'],
   [['Marble'],'#d9cbb9','#afa392','grain'],
   [['Nanotubes'],'#dd4340','#902c32','coil','#a5a3a1'],
   [['Polycarbonate'],'#47878c','#225563','weave'],
   [['Quantum Crystal'],'#3dd653','#117038','foil'],
   [['Recovered Ferrofluid'],'#27cce4','#007694','foil']
  ])add(names,bale(color,shadow,finish,band));
 }

 // Salvage retains material-specific details instead of using a refined bale.
 {
  const dark='#17232f',light='#d5e3ec',rust='#c46732';
  function scrap(c,shadow,accent){
   return shape(shadow,'M4 33L16 16 25 21 37 6 55 12 48 27 60 33 54 40 27 44Z',dark)+
    shape(c,'M9 21L22 7 38 12 32 19 25 18 21 27ZM27 34L33 22 49 17 56 28 42 34 37 41Z')+
    line('#ffffffbb','M9 21L22 7 37 12M33 22L49 17 55 27',1.6)+line(shadow,'M36 28L47 23M21 18L28 13')+
    shape(accent,'M6 31L17 27 29 31 26 40 11 37Z',dark)+disc(16,33,2,shadow);
  }
  function mechanism(c,edge){
   return shape('#43505a','M15 20L27 7 53 11 57 29 38 40 11 37Z',light)+
    group('rotate(-20 32 24)',shape(c,'M22 4H39V29H22Z',dark,2)+line(edge,'M28 7V19',4)+
     line(light,'M20 8H41M20 18H41M12 28H50',3))+
    disc(24,30,13,'#283440',edge,3)+disc(24,30,7,dark,c,3)+disc(46,27,9,dark,light,3)+
    line(c,'M43 32L50 25M45 21L51 27',3)+line('#fff9','M11 25L17 18',2);
  }
  for(const [name,body,extra=[]] of [
   ['Aluminium',scrap('#ebf2f7','#8b99a2','#d1d9dc')+line('#65778b','M34 26L48 21M35 30L49 25M37 34L51 29',1.6),['Aluminum Scraps']],
   ['Metal',mechanism('#88959f','#a9bac6')],['Copper',mechanism(rust,'#dfb99d')],
   ['Glass',scrap('#9af5ff','#357da0','#6abeda'),['Broken Glass']],
   ['Plastic',scrap('#ffab40','#6e7b81','#f4e8cf')+line('#8fd2ef','M6 26L21 10',4)],
   ['Fabric',scrap('#e4c5a6','#94745c','#d2a273')],
   ['Rubber',repeat(3,i=>group('rotate('+(i*29-32)+' 32 24)',shape('#313b44','M11 38Q13 8 47 12L54 24Q27 19 23 41Z','#657078',1.5)+line('#171d23','M15 31Q22 15 41 16',3)))],
   ['Tech',mechanism('#ff9d3d','#e0e2e4')+disc(46,27,4,'#ffb648')],
   ['Hi Tech',mechanism('#344354','#cbd2d9')+line('#9cabb7','M25 7L15 3 12 16M44 10L54 4 59 15',3),['High-Tech Scraps']]
  ])add([name+' Scraps',name+' Scrap',...extra],body);
  add(['Wire Scraps'],repeat(4,i=>group('rotate('+(i*29-38)+' 32 24)',line(['#80aaff','#f89d5c','#ffcc51','#dbecf3'][i],'M10 30Q1 16 19 16C50 15 60 39 37 38S13 5 42 12L55 23',3))));
  for(const [name,title,c,ink] of [
   ['Fabric','United States Survival Dollar','#c3c4b7','#565952'],
   ['Plastic','Continental Reserve Note','#7794b6','#152d57']
  ]){
   const note=shape(c,'M8 11H53V37H8Z',ink,2)+line(ink,'M12 15H49V32H12Z')+
    disc(30,23,7,ink)+line(c,'M28 22H33M28 25H33',1.4)+shape('#fffbda','M37 11H43V37H37Z');
   add(['Cash '+name+' Scraps',title],group('translate(-3 7) scale(.85) rotate(14 32 24)',note)+
    group('translate(8 -1) scale(.92) rotate(-18 32 24)',note));
  }

  const wing=shape('#bac8cd','M23 19Q9 20 2 36L22 29Z',dark)+line('#737d85','M6 32L21 23');
  const mosquito=disc(33,24,17,'#a75d31','#472f23',2)+line('#4c3127','M16 24L46 13M22 11L38 39',3)+
   wing+disc(46,29,10,'#453b39','#d89261',2)+disc(50,29,4,dark)+line('#895439','M36 36L46 41 57 37',3);
  add(['Robot Mosquito 00','Broken Mosquito'],mosquito);
  add(['Robot Mosquito 01'],group('translate(63 0) scale(-1 1)',mosquito));
  family('Robot Mosquito',mosquito);
  add(['Swarm Electric','Broken Sweetheart'],line('#899298','M29 33L22 43H14M31 32L42 43H49',5)+
   disc(31,21,17,'#bec2c1','#596067',2)+line('#fff8','M19 18Q20 9 34 8',3)+disc(39,24,9,'#787a79')+disc(41,24,6,'#362827')+disc(43,22,1.7,'#ff9766'));
  add(['Swarm Night','Broken Nocturne Nematode'],repeat(9,i=>group('rotate('+(i*20-80)+' 32 34)',
   shape('#373b40','M26 12L31 8 38 12 36 24 27 25Z','#121c27',1.5)+line('#74797d','M27 15L30 12 35 13',1.5)))+disc(51,34,3,'#963d32'));
 }

 // Mined ore has a rough profile. Refined nuggets are low and rounded.
 {
  const dark='#142333';
  const ore=(color,shade,variant)=>{
   const rough=shape(color,'M7 30L14 24 18 11 27 10 31 3 45 6 48 14 54 17 57 30 49 35 44 42 27 46 22 38 13 40Z',dark,1.8)+
    shape(shade,'M7 30L18 27 23 33 42 27 54 17 57 30 49 35 44 42 27 46 22 38 13 40ZM18 11L30 16 23 21 14 24Z')+
    shape('#ffffff5c','M18 12L27 10 31 4 45 6 36 9 31 17ZM20 24L31 19 26 28ZM35 25L43 14 52 17Z')+
    line('#ffffff6b','M14 30L20 28 26 33M35 33L41 32 44 28',1.7);
   if(variant==='crystal')return shape(shade,'M19 41L15 24 24 17 37 16 49 28 43 44 30 47Z',dark)+
    shape(color,'M21 14L29 1 39 5 42 21 28 33Z',dark)+shape('#fff8','M23 13L30 3 32 20 28 27Z')+
    shape(color,'M14 33L20 25 27 31 22 39ZM32 37L39 24 46 29 42 37Z');
   if(variant==='cluster')return repeat(5,i=>group('rotate('+(i*34-68)+' 32 33)',
    shape(color,'M24 15L29 6 36 7 41 14 37 32 29 38Z',shade,1.7)+line('#fffa','M29 15L32 10 34 11M29 20L31 26',2)))+
    shape(shade,'M14 34L33 30 51 34 42 41 24 43Z');
   return variant==='wide'?group('translate(0 11) scale(1 .66)',rough):variant==='tall'?group('translate(10 0) scale(.69 1)',rough):rough;
  };
  for(const [name,color,shadow,profile] of [
   ['Chromite','#749542','#384c29'],['Cobalt','#587ae2','#27458c','tall'],
   ['Copper','#bd895c','#704828'],['Gold','#e3b52a','#855e07'],
   ['Graphite','#777c83','#363a3c','tall'],['Hematite','#e06c55','#92392d'],
   ['Iron','#97a9c1','#43556b','tall'],['Quantum Crystal','#4ef521','#12610c','crystal'],
   ['Rutile','#988578','#4e4644','tall'],['Titanium','#c99bdc','#72488c','cluster'],
   ['Markerstone','#a2dffe','#24435d'],['Reference Core','#a1d4f8','#264661']
  ]){
   const nugget=shape(color,'M5 29Q4 19 12 15L23 8 39 9Q50 12 56 21L59 32 50 39 19 41Q8 40 5 29Z',dark,2)+
    shape(shadow,'M6 29L14 31 20 25 33 30 49 22 57 24 58 32 50 39 19 41 9 37Z')+
    shape('#fff7','M12 19L24 10 36 11 27 15 23 23 16 19ZM36 21L44 13 52 20 42 18Z')+
    line('#fff6','M13 27L16 24 23 23M35 29L41 25 47 27M26 36L32 33',1.9);
   add([name+' Nugget'],nugget);
   if(name==='Reference Core')continue;
   const labels=[name+' Ore','Trash Ore '+name];
   if(['Copper','Gold','Iron','Quantum Crystal','Titanium'].includes(name))labels.push('Trash Ore '+name+' Large');
   if(name==='Markerstone'){
    labels.push('Trash Ore Marker Stone A');
    add(['Trash Ore Marker Stone B'],ore(color,shadow,'wide'));
   }
   add(labels,ore(color,shadow,profile));
  }
 }

 // A component kit shows a dark diagram on a pale inventory case.
 {
  const ink='#202934',paper='#f9f7ef';
  function kit(names,d,format='upright'){
   const wide=format==='wide',dark=format==='sealed';
   const w=wide?43:36,y=wide?10:5,x=wide?14:18,h=wide?34:40;
   const side=dark?'#354651':'#8595a2';
   const shell=shape(side,'M'+(x-9)+' '+(y-3)+'h'+w+'l9 3v'+h+'H'+x+'l-9-6Z',ink,1.5)+
    shape(dark?'#51626e':'#bdc9cf','M'+x+' '+y+'h'+w+'v'+h+'h-'+w+'Z',ink)+
    shape('#d5dfe1','M'+(x-9)+' '+(y-3)+'h'+w+'l9 3H'+x+'Z')+
    line(side,'M'+(x-1)+' '+(y+5)+'h'+(w+2),5)+
    shape(paper,'M'+(x+3)+' '+(y+8)+'h'+(w-6)+'v'+(h-11)+'h-'+(w-6)+'Z')+
    line('#ffffff94','M'+x+' '+(y+4)+'h'+w,1.5);
   const diagram=group('translate('+(x+w/2)+' '+(y+h/2+2.5)+') scale('+(wide?'.94 .81':'.82 .92')+')',line(ink,d,2.7));
   add(names,shell+diagram);
  }
  const fan='M-14-12H14V12H-14ZM0-9A9 9 0 1 0 .1-9M-8-4L8 4M4-8L-4 8';
  kit(['Advanced Alloy Mesh'],'M-15-10H15V10H-15ZM-5-10V10M5-10V10M-15-3H15M-15 4H15','wide');
  kit(['Alloy Frame'],'M-13-11H13V11H-13ZM-8-6H8V6H-8Z');
  kit(['Battery Cell'],'M-6-9V-13H6V-9M-10-9H10V12H-10ZM-5-3H5M-5 2H5M-5 7H5');
  kit(['Compression Pump'],'M-16-6H-9V6H-16ZM-9-3H-2M-9 3H-2M-2-8H12V8H-2ZM3-8V8M13-4H17V4H13','wide');
  kit(['Connector Ports'],'M-16-4H0V4H-16ZM6-3H16V3H6ZM-12 0H-5M-7 9H10');
  kit(['Cooling System'],fan);
  kit(['Filtering System'],'M-16-6H11V6H-16ZM-9-6V6M7-6V6M12 0H17M1-6V-10H9','wide');
  kit(['Grenade Ignition'],'M-10-3A5 5 0 1 0-10.1-3M-7-5L7 7M-1 7L10-4 16 2 5 13Z','wide');
  kit(['Logic Chip'],'M-13-10H13V2H-13ZM-9-6H8M-10 2V11M-4 2V11M3 2V11M10 2V11');
  kit(['Nano Fabric Mesh','Nano Mesh'],'M-15-7H15M-15 0H15M-15 7H15M-9-11V11M-3-11V11M3-11V11M9-11V11','wide');
  kit(['Solar Cell','Solar Cells'],'M-15-3L7-10 15 3-7 10ZM-4-6L4 6M-11 3L11-4');
  kit(['Storage Cylinder'],'M-9-10H9L12-6V6L9 10H-9L-12 6V-6ZM-12-6H12M-12 6H12M-7-6V6M7-6V6');
  kit(['Turbine Blade'],'M-8-13V12M-8-8Q10-10 6 3H-8M-13 12H13M-8 7H10');
  kit(['Conduit Wiring'],'M-13-9H4Q11-9 11-2V12H4V-1H-13ZM-5-9V-1M4 5H11');
  kit(['Cooling Radiator'],'M-15-9H15V10H-15ZM-10-9V10M-5-9V10M0-9V10M5-9V10M10-9V10','wide');
  kit(['Data Storage Chip'],'M-15-4L4-11 15 3-4 10ZM-7-3L2-6 7 1-2 4ZM-7 9V13M0 7V11');
  kit(['Display Screen'],'M-13-11H9V11H-13ZM9-6H14V2H9M-7 7H2');
  kit(['Isotope Stabilizer'],'M-9-9H9V10H-9ZM-4-9V-13H4V-9M-9-5L9 0-9 5 9 10','sealed');
  kit(['Magnetic Coil'],'M-9-10H9V10H-9ZM-14-6H14M-14 0H14M-14 6H14M-5-10V10M5-10V10','wide');
  kit(['Optical Lens'],'M1-11A11 11 0 1 0 1.1-11M1-6A6 6 0 1 0 1.1-6M-14-8V8M15-8V8');
  kit(['Power Core'],'M-14-7H14V10H-14ZM-9-7V-11H9V-7M-7 0L0-5 7 0 0 7Z','wide');
  kit(['Storage Matrix'],'M-8-8L0-13 8-8V10H-8ZM-4-3H4V4H-4ZM-8 8H8','sealed');
  kit(['AI','Reactive Core'],'M-12-10H12V10H-12ZM-3-6L0-1 3-6ZM-7 5L-3 0-1 5ZM7 5L3 0 1 5Z','sealed');
  kit(['Control Knobs & Buttons'],'M-15-6H-6V3H-15ZM0-3H14V3H0ZM-15 7H14M7-3V3');
  kit(['Durable Plastic Casing','Plastic Casing'],'M-12-11H12V11H-12ZM-12-2H12M-7 3H7M-7 7H7');
  for(const [type,c] of Object.entries({Electric:'#f05833',O2:'#68cc77',Petrol:'#208adc'})){
   add(['Grenade Ignition '+type],group('rotate(-33 32 24)',shape('#717b80','M21 10H43V31H38L32 43 26 31H21Z',ink,2)+
    shape(c,'M24 4H40V18H24Z',ink)+line(paper,'M19 13H45M20 23H44',3)+line('#a06e42','M23 28H41',4)));
  }
  add(['Reference Core'],disc(32,24,19,'#15202b','#83ddfa',3)+line('#97e3ff','M21 24L32 10 43 24 32 38Z',4));
  add(['Solar Panel','Broken solar panel'],group('translate(13 3) skewX(-13)',shape('#20518d','M0 6H46V37H0Z',paper,3)+
    line('#93d3ff','M1 16H45M1 27H45M11 7V36M23 7V36M35 7V36',1.4)));
 }

 // Food, portable supplies and plants
 {
  const ice='#f4fbff',ink='#132032',steel='#97aabd';
  const oval=(y,rx,ry,c)=>`<ellipse cx="32" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}"/>`;
  // Portable cells share one blue case. Their diameter and rim count identify the size.
  function portable(width,rings){
   return group(`translate(${32-width} 0) scale(${width/16} 1) translate(-16 0)`,
    shape('#2848ab','M16 6H48V41Q48 46 32 46T16 41Z','#708fcd')+
    shape('#4978db','M17 8H34V44Q17 44 17 40Z')+shape('#172974','M41 9H47V40L41 44Z')+
    line('#88b3fa','M20 11V39',2.5)+oval(6,16,4,'#9eb6de')+oval(6,11,3,ink)+oval(6,7,2,ice)+
    repeat(rings,i=>line(steel,`M17 ${10+3*i}q14 5 30 0`,1.4))+
    line(ice,'M21 27H38M29 19V35',3.8));
  }
  add(['Battery','Consumable Battery','Battery Small'],portable(16,1));
  add(['Battery Medium','Consumable Medium Battery'],portable(13,2));
  add(['Battery Large','Large Battery','Consumable Large Battery'],portable(10,3));
  for(const [id,name,c] of [
   ['Charge Injector','Charge Injector','#6bee59'],['Ferrofluid Injector Carry','Servo Coil Lubricant Injector','#f25844'],
   ['Ferrofluid Injector Cold','Cold Resistance Injector','#69d8ff'],['Ferrofluid Injector Speed','Speed Booster Injector','#ffcf22'],
   ['Ferrofluid Injector Stabilizer','Frame Stabilizer Injector','#505764']
  ]){
   const names=[id,name];
   if(name==='Speed Booster Injector')names.push('Speed Booster Injection');
   add(names,shape('#10141b','M26 4H38V24L39 26V43L36 46H28L25 43V26L26 24Z','#7690a0')+
    shape(steel,'M26 24H38V42H26Z')+line(ice,'M28 26V40',2)+line('#535d67','M29 8V20M33 17H37M33 12H37',2)+
    shape(c,'M26 2H38V6H26ZM25 21H39V26H25ZM25 32H39V39H25Z')+line(ice,'M27 34H30M27 23H30',1.6));
  }
  add(['Recall Primer','Caretaker Recall Primer','Prop Recall Primer Scan'],group('rotate(16 32 24)',
   shape('#182737','M6 12H55L61 18V30L55 36H6L3 32V16Z',steel)+
   shape('#ebe8db','M5 13H21V35H5ZM43 13H54V35H43Z')+disc(54,24,8,ink,ice,2)+
   line('#456582','M24 18H39M24 30H39',3)+line(ink,'M5 23H15M45 16V21M45 27V32',3)));
  // Powders are identified by the fill color and the lid finish.
  const lids={white:['#f8f8ef','#a2b2bb'],steel:['#9da4ad','#555557'],dark:['#29232a','#cb9c4a']};
  function jar(color,cap){
   const [rim,edge]=lids[cap];
   return shape(rim,'M19 10H45V40Q45 45 32 45T19 40Z',edge,1.8)+
    shape(color,'M21 14Q32 18 43 14V38Q32 44 21 38Z')+
    shape('#08132640','M37 16L43 14V38L37 40Z')+line('#ffffff88','M24 19V35',2.6)+
    line('#ffffff6b','M30 26l1 1M34 31l1 1M36 22l1 1',2.6)+
    shape(edge,'M17 7H47V13Q32 20 17 13Z')+shape(rim,'M18 7H46V12Q32 18 18 12Z')+
    oval(7,15,5,rim)+oval(7,10,3,edge)+oval(7,7,1.7,rim)+line(ice,'M20 7V12',1.7);
  }
  for(const [name,color,cap,alias] of [
   ['Endura Growth','#ffd568','white'],['High Fat Energy','#ffbd29','steel','High Fat'],
   ['Immune Boost','#c3e56a','white'],['Mind Surge','#c54c4a','steel'],['Muscle Fortification','#ff70b8','white'],
   ['Nutri Core','#e4bfa3','steel'],['Neuro Boost','#f3fcff','steel'],['Physique Fuel','#a9dc96','steel'],
   ['Bone Fortify','#5989be','white'],['Digestive Overdrive','#86552f','white'],
   ['Ultimate Genesis','#ffce55','dark','Food Genesis Prime'],['Hyper Evolution','#6dce43','dark'],
   ['Mitochondrial Surge','#ed4624','dark'],['Nanite Infusion','#5ae3ec','dark']
  ])addNamed(['Food '+name,name,...(alias?[alias]:[])],jar(color,cap));
  family('Food',jar('#97cfc5','white'));
  add(['Food Mega Fat','[DEV] Mega fat'],line('#ef5e35','M13 44 51 4',4)+repeat(3,i=>
   disc(18+14*i,39-14*i,8,'#c18849','#ffd785',2)));
  // Recipe ingredients use tied blocks.
  for(const [name,color,strap,alias] of [
   ['Carbohydrate','#f0efeb','#dedbdb'],['Fat','#f3ab22','#bb7824'],['Protein','#e9d8bc','#b29c7b'],
   ['Bioregulator','#cee4cf','#b0cab7'],['Calcium','#fff9ef','#d8cfc3'],
   ['Human Growth Hormone','#b6132d','#650e1c','Synthetic human growth hormone'],
   ['Mitochondrial Amplifier','#087bb7','#06426c'],['Nanite Nutrient','#292131','#100e15'],
   ['Omega-3','#e7ba61','#b69052'],['Vitamin D','#b89723','#836b22']
  ])addNamed([name,'Food '+name,...(alias?[alias]:[])],
   shape(color,'M9 10 21 4 55 9 56 37 44 45 9 39Z',strap,1.6)+
   shape('#ffffff40','M9 10 21 4 55 9 44 16Z')+shape('#0f182d40','M44 16 55 9 56 37 44 45Z')+
   line(strap,'M9 24 44 30 55 23M38 7 26 13V42',3)+line('#ffffff66','M12 13 21 15M12 28V35',2.5));
  // Organic fragments vary in texture and tone.
  for(const [kind,c,light,shadow] of [
   ['Dark','#423129','#a2896d','#191517'],['Flesh','#a91024','#f37679','#530814'],
   ['Light','#d4ac8e','#fff5df','#845844'],['Organic','#a64b13','#ed9b41','#50210d'],
   ['Sea Weed','#447533','#c0ed84','#183c20'],['Waste','#733a22','#d78a57','#39180e'],
   ['Cold','#219a94','#77f4e4','#0d5059']
  ]){
   const names=['Bio '+kind];
   if(kind==='Organic')names.push('Bio M');
   if(kind==='Sea Weed')names.push('Kelp','Seaweed');
   const spikes=['Cold','Organic','Sea Weed'].includes(kind);
   add(names,shape(shadow,'M12 23 17 16 16 12 26 9 31 4 41 8 50 12 49 19 55 26 48 30 46 39 39 39 34 45 21 41 20 36 11 32Z',c,2)+
    shape(c,'M14 22 18 13 30 6 47 13 41 19 50 24 42 35 33 31 25 37 15 31 22 26Z')+
    shape(light,'M15 21 21 12 29 8 32 13 24 14ZM32 18 39 12 46 14 39 15ZM20 27 24 21 30 20 26 25Z')+
    line(shadow,'M29 32 33 23 39 20M37 26 41 23',2.5)+
    (spikes?repeat(7,i=>group(`rotate(${i*51} 32 24)`,shape(i%2?c:light,'M26 10 31 2 34 13 30 10Z'))):''));
  }

  // The seed ID for Orchard Seed still contains the internal name Coffee.
  function dome(metal,leaves,plant){
   return shape('#40627b59','M17 29V18C17-2 47-2 47 18V29Z','#8eb1be',1.7)+
    line('#dcf5ff','M20 17Q20 10 26 8',2)+shape(metal,'M15 27H49V40Q49 46 32 46T15 40Z','#273b48')+
    shape('#0a0e1f66','M37 29H48V41L37 45Z')+line('#fff6c891','M19 30V41M15 35Q32 41 49 35',2.4)+
    oval(27,17,5,'#dedecb')+oval(27,10,3,'#b1ad8b')+line('#72673a','M32 27 31 16',2.8)+shape(leaves,plant);
  }
  const sprout='M31 21Q18 20 24 14Q30 13 31 21ZM31 17Q33 9 41 12Q41 19 31 17Z';
  const pine='M32 6 25 15H28L22 23H42L36 15H39Z';
  for(const [crop,id,metal,tone,plant] of [
   ['Orchard','Coffee','#b78a24','#90bf3b',sprout],
   ['Elysium Aleppo Pine','Aleppo Pine','#758441','#72984f',pine],
   ['Elysium Cold Pine','Xmas Pine','#758441','#72984f',pine],
   ['Elysium Bamboo','Bamboo','#ba621d','#c4d16f','M30 23 27 9 30 10 32 14 37 10 39 15 33 16 34 23Z'],
   ['Elysium Birch','Birch','#925825','#bed873',sprout],
   ['Elysium Cherry','Cherry Tree','#b7374f','#ffb6ce',sprout],
   ['Pine','Pine','#bb6126','#86964b',pine]
  ])add([crop+' Seed',crop+' Seeds','Seed '+crop,'Seed '+id,...(crop==='Pine'?['Pine Tree']:[])],dome(metal,tone,plant));
  family('Seed',dome('#906b3c','#79cb69',sprout));
  // Several crops share the same root vegetable picture.
  const root=shape('#f37c22','M9 42Q21 17 31 11C38 6 51 19 45 26Q36 34 9 42Z','#b84618',2)+
   line('#ffd084','M14 37 32 15',2.5)+line('#bad24d','M42 14 47 5M44 17 55 10M43 15 55 4',3);
  for(const crop of ['Corn','Potato','Truffles','Wheat'])add([crop+' Seed',crop+' Seeds','Seed '+crop,...(crop==='Truffles'?['Seed Truffle']:[])],root);
  const apple=shape('#cd2437','M32 14C10-2 5 39 25 43L32 41 39 43C59 39 54-2 32 14Z','#f04442',2)+
   line(ice,'M20 16Q15 19 17 25',2.7)+line('#87bf39','M32 15Q31 4 40 5',4);
  add(['Apple Seed','Apple Seeds','Seed Apple Old','Seed Apple','Apple Tree'],apple);
  add(['Apple','Tree Fruit Apple'],shape('#50372b','M11 19 32 6 53 19 45 44H19Z','#9f704b',2)+
   shape('#edb42b','M32 11C22 17 14 36 32 38S42 17 32 11Z')+disc(27,28,3,'#ffeb92')+shape('#6cb74d',sprout));
  add(['Tree Fruit Pear','Child of the Orchard'],shape('#a4b43b','M34 6C27 6 29 12 23 18S9 42 29 45 52 25 44 18 42 5 34 6Z','#758324')+
   line('#e6e981','M22 25 31 13',4)+line('#806239','M35 9 37 3',3));
  add(['Rose Bush','Seed Rose Bush'],shape('#61bf60',sprout)+disc(32,20,10,'#e0416b','#f9a6b7',2)+disc(32,19,5,'#fa869e')+
   line('#61bf60','M32 30V41M32 39 19 33M32 37 45 31',4));
  add(['Saussurea laniceps','Saussurea Lanicep'],shape('#89c29a','M30 42 12 22 26 28 32 20 40 27 51 21 37 42Z')+
   disc(32,17,12,'#f5ecdb')+disc(32,17,6,'#d89fe7'));
  add(['Pine'],shape('#65bea7','M32 3 16 22H23L11 39H53L41 22H48Z','#99e7ce')+line('#b78955','M32 39V45',5));
 }

 // Paints
{
 // A save ID and its in-game label use one drawing. Keep the small swatch
 // on the lid so the main color remains visible behind a busy label.
 const ink='#101c2b',ice='#f4f8fc',gold='#ffcf49',red='#e82a29',pink='#ff78b6';
 const cut=(d,c=ice)=>'<path fill="'+c+'" fill-rule="evenodd" d="'+d+'"/>';
 const pen=(d,c=ice,w=3)=>'<path stroke="'+c+'" stroke-width="'+w+'" stroke-linecap="round" d="'+d+'"/>';
 const dot=(x,y,r,c=ice)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
 const oval=(cy,rx,ry,c)=>'<ellipse cx="32" cy="'+cy+'" rx="'+rx+'" ry="'+ry+'" fill="'+c+'"/>';
 function tin(color,mark,rim='#afbdc2'){
  return oval(41,18,5.5,rim)+cut('M14 7H50V39Q32 46 14 39Z',color)+
   group('translate(17 14)',mark)+
   '<path fill="#000" opacity=".3" d="M43 8H50V39L43 41Z"/>'+
   '<path fill="#fff" opacity=".25" d="M16 10L20 12V41L16 39Z"/>'+
   pen('M15 39Q31 46 49 39',rim,1.5)+oval(8,19,6,ink)+oval(7,19,5.5,rim)+
   oval(7,10,3,ink)+oval(7.5,9,2.5,color)+pen('M17 6Q23 2 32 3',ice,1.5);
 }
 function paint(id,label,...style){add(['Paint '+id,label],tin(...style))}
 const skull=cut('M9 17C-1 10 5 1 15 1s16 9 6 16v4H9ZM7 9l6 1v4H9Zm16 0-6 1v4h4Z');
 const wave=pen('M2 18q3-4 7-1t7 0 7 0l4 1',ice);
 const tricolor=cut('M10 -1h10v24H10Z')+cut('M20 -1h11v24H20Z',red);
 const bloom=(c,core)=>[dot(15,5,5,c),dot(8,10,5,c),dot(22,10,5,c),dot(11,16,5,c),dot(19,16,5,c),dot(15,11,4,core)].join('');
 const fish=cut('M2 10Q12-2 22 8l7-6v16l-7-6Q12 20 2 10Z',gold)+dot(8,9,2,ink);
 family('Paint',tin('#286c96',cut('M15 0Q4 12 7 17c3 7 15 6 16-2q0-4-8-15Z')));
 paint('Dino Nite','RexWreck','#94b428',cut('M0 4L30 9V20L0 11Z',ink)+cut('M2 5L7 6 5 11ZM9 7L15 8 12 13ZM17 8L22 9 19 15ZM24 10H29L26 17Z'),'#b9bd77');
 paint('Electric','High Volt','#ffcb1c',cut('M0 0H8L0 19ZM30 2V22H22ZM15 1h8l-7 9h6L8 22l5-9H7Z',ink),'#efd774');
 paint('Exo Built','EXO Standard','#ff8d26',cut('M0 0H30V22H0Z',ink)+cut('M2 2h7l6 6 6-6h7L19 11l9 9h-7l-6-6-6 6H2l9-9Z','#ff9b37'),'#ffb774');
 paint('Fossil','Ammonite','#6b3226',pen('M26 14C28-1 4-2 5 12s19 9 15 0q-3-7-8-1l2 3','#ffdfa4',3.8));
 paint('France','Tricolor Run','#163a96',tricolor,'#dd8393');
 paint('Holland','Drowned city','#da3129',cut('M0 16V6h6v4h4V0h7v12h3V5h8v11Z','#bec6c4')+wave,'#fe5742');
 paint('Mermaid','Tide Girl','#306caf',dot(15,5,5,gold)+cut('M15 6 4 16h22Z','#e9a564')+wave);
 paint('Octopus2','Bubble Octo','#3978c7',dot(15,8,8,pink)+pen('M10 11 5 18 2 15m13-3v8m5-9 5 7 3-3',pink,4)+dot(12,8,2,ice)+dot(18,8,2,ice),'#789cd9');
 paint('Rebel','Outer Rim','#862622',cut('M0 -1H6L18 23H12Z','#fff2cf')+cut('M16 -1H30V23H28Z','#d2aa66'));
 paint('Sandman','Night shift','#1860b1',cut('M21 0A11 11 0 1 0 25 18Q9 18 21 0Z',gold)+dot(24,6,2,gold),'#6eaadd');
 paint('Skull','Dead Mark','#151925',skull+pen('M2 13L6 17M28 13L24 17',gold,2));
 paint('Skull2','Pink Bone','#ff4376',skull+pen('M7 4l16 13',ink,3),'#f987a5');
 paint('Suomi','North home','#ecece1',cut('M8 -1h6v9h16v6H14v9H8v-9H0V8h8Z','#132753'));
 paint('Viking','Sea Raid','#ffce0d',cut('M0 0l9 7q6-5 12 0l9-7-3 10-3 2v5h-7v5h-4v-5H6v-5l-3-2Z','#be2524')+pen('M8 13H11M19 13H22',ink),'#ebcc5e');
 paint('Canada','Last leaf','#cd1f2a',cut('M4 0h22v22H4Z')+cut('M15 1l3 6 4-1-1 5 3 1-7 4v4h-4v-4l-7-4 3-1-1-5 4 1Z',red),'#ec5447');
 paint('Flower','Salt Bloom','#da751e',bloom('#ffecbd','#cb3b1e'),'#cf994b');
 paint('Moses','Exodus Stamp','#324e79',cut('M13 0h4l7 22H5Z')+pen('M2 13l4-5m21 5-4-5',ice));
 paint('Old Timey','Ink Strip','#20232b',cut('M4 2h22v6h-4l-2 11-3-11h-4l-2 13L8 8H4Z'));
 paint('Puzzle','Shapes only','#c89129',cut('M5 5h7a4 4 0 1 1 6 0h6v5a4 4 0 1 0 0 6v5H5Z',gold)+dot(6,5,4,'#619397'));
 paint('Razzle','Confuse the sea','#f0f5fb',cut('M0 0h9l6 10L19 0h9L19 16l10 5H14L5 9l-4 9Z',ink));
 paint('Undersea','Goofy fins','#175baa',fish+dot(5,1,1.8,pink)+dot(24,4,3,pink),'#6285b3');
 paint('Wall Art','Beat Tag','#245195',cut('M0 0H15V22H0Z',pink)+pen('M1 11h6l4-9 7 18 4-9h7',gold),'#bb7a65');
 paint('Catalonia','Senyera Run','#ffdb32',pen('M1 0L13 22M16 0L28 22',red,6),'#c99e3e');
 paint('Circus','Last Circus','#bb212e',dot(15,10,10)+dot(15,12,4,red)+pen('M6 3L12 5M24 3L18 5','#139ebc',4));
 paint('Comic Monster','Krakon','#ed2a25',pen('M2 19C16 18 5 2 18 3q11 2 4 10',ice,5)+dot(20,6,2,ink),'#e55542');
 paint('Dragon','Sea Dragon','#507c33',cut('M1 15 9 5l-1-5 10 4 10-3-5 8 5 9-14-6 3 8H7Z','#b7d565')+dot(11,9,3,ice),'#89ac5e');
 paint('Flames','Checker run','#15171c',cut('M0 0h8v7H0Zm16 0h8v7h-8ZM8 7h8v7H8Zm16 0h6v7h-6ZM0 14h8v7H0Zm16 0h8v7h-8Z'));
 paint('Future Now','VHS wave','#763394',pen('M1 6h12l5 10h11',pink,4)+pen('M1 13h8l4 6m5-16 4 7h7',gold),'#cc9fd3');
 paint('Gaudi','Catalan Modernisme','#db4020',cut('M1 1h12v8H1Zm14 0h14l-7 10ZM1 11h11v10H1Zm18 0 10 10H15Z',ink),'#e69258');
 paint('Italy','Old Flag','#078636',tricolor,'#a5856d');
 paint('Jungle','Leaf Wall','#103249',cut('M14 14Q3 15 1 2q14 0 13 12ZM16 14Q16 0 29 2 27 15 16 14Z','#48d6dd')+pen('M15 12v8','#48d6dd'));
 paint('Kids','Playtime','#f32db5',cut('M4 4h22l4 16-10-6H10L0 20Z','#62bbfd')+pen('M6 9h6M9 6v6',ink,2)+dot(21,9,3,'#6ece72'),'#c9b5ce');
 paint('Life Guard','Patrol','#edc42b',cut('M0 16H30V21H0ZM12 0H18V4H23V10H18V14H12V10H7V4H12Z','#b92224'),'#d7bc5d');
 paint('Octopus','Abyss Hands','#26c1d0',pen('M3 4l6 11 6 5 6-5 6-11M10 1l3 14m7-14-3 14','#701657',3.5),'#6ccbd4');
 paint('Pirate','Captain Giggle','#e58421',dot(15,11,10,ink)+pen('M9 12q6 10 12 0M11 7h1m6 0h1',ice),'#d88442');
 paint('Psychodelia','Sunburst panel','#f4c428',bloom('#e62b81','#58dcda')+dot(2,17,3,'#56c769'),'#e5c64b');
 paint('Rust Graffiti','Rust Tag','#655246',cut('M2 1h15l12 10-12 10H2ZM6 8v6h5V8Z','#e7d7ca')+dot(18,10,5,ink));
 paint('Xmas','Festive Paint',red,pen('M15 0V22M5 5L25 17M5 17L25 5',ice,3),'#e66964');
 add(['Test Paint 1'],tin('#5c7a94',dot(15,11,10,'#875034')+dot(15,10,6,'#ffe2ae')));
 add(['Test Paint 2','Test Paint 3'],tin('#fa68aa',dot(9,12,7,ice)+dot(22,10,6,ice)+dot(11,12,3,ink)+dot(24,10,3,ink),pink));

 // Straight-sided pigment jars with dark ribbed lids.
 for(const [name,color,cap] of [
  ['Carbon Black','#19181b','#edefed'],['Chromium Oxide Green','#10b832','#171d21'],
  ['Cobalt Aluminate Blue','#397ffc','#8799ab'],['Iron Oxide Red','#f43723','#201e1c'],
  ['Titanium Dioxide White','#d6d5d2','#21212b']
 ]){
  const jar=oval(40,15,5,color)+cut('M17 9H47V40H17Z',color)+cut('M17 6H47V14H17Z',cap)+
   oval(6,15,4.5,cap)+oval(6,11,3,color)+pen('M20 11V13M24 11V13M28 11V13',ice,1)+
   '<path fill="#000" opacity=".27" d="M40 9L47 6V40L40 44Z"/>'+
   '<path stroke="#fff" opacity=".5" stroke-width="3" d="M21 16V39"/>';
  add(['Pigment '+name,name],jar);
 }
 family('Pigment',tin('#8662bc',bloom('#c9a2ff',ice)));
}

 // Gear
 // Field gear. Only constants from these tables enter the SVG markup.
 {
  const ink='#0d1c2b', shell='#42596c', steel='#92adbc', silver='#d7e8ef', gold='#ffbf4a',
        hot='#ff743e', cyan='#55ecdc', ice='#61c7ff', pink='#ff6793', lime='#b0ef56', violet='#bd96ff';
  const path=(d,fill,stroke=ink,w=1.3)=>'<path d="'+d+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+w+'"/>',
        line=(d,color,w=1.6)=>path(d,'none',color,w),
        circle=(x,y,r,fill,stroke=ink,w=1.4)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+w+'"/>',
        group=(tx,body)=>'<g transform="'+tx+'">'+body+'</g>',
        slant=svg=>group('rotate(-22 32 24)',svg),
        plate=(d,color)=>path(d,color,'none'),
        spark='M34 14 24 27H31L29 36 40 22H33Z';
  function tin(c){
   return path('M7 16 46 11 57 16V37L17 43 7 37Z',shell)+
    plate('M17 23 56 18V36L17 42Z','#243b50')+
    path('M5 12 45 6 59 12V19L17 25 5 19Z',steel)+plate('M6 12 45 7 57 12 17 18Z',silver)+
    line('M17 18V42M25 18V28M49 14V24',ink,3)+
    line('M23 35 51 31',c,6)+line('M26 33 46 30',silver,1.2);
  }
  // Tall rifle rounds, single sniper rounds and short pistol rounds.
  // Reserve the tin for box IDs, since their public names match loose ammo.
  function rounds(count,w,h,tip,body,glint){
   const row=[];
   for(let i=0;i<count;i++){
    const x=32+(i-(count-1)/2)*(w+2);
    row.push(group('translate('+x+' 24) scale('+(w/12)+' '+(h/40)+')',
     path('M-5 -8V-12Q-4 -17 0 -21 4 -17 5 -12V-8Z',tip,'#bd9f87',.85)+
     path('M-6 19V-6L-4 -10H4L6 -6V19Z',body,glint,.95)+
     line('M-2 -16 -3 -12M-3 -5V13',glint,2.4)+line('M-5 15H5',ink,2)+
     line('M-5 19H5',glint,1.5)));
   }
   return row.join('');
  }
  const brass='#d5995e',copper='#ad6236',carbon='#242532',red='#ff4536';
  const ammo=[
   ['Bolt Rifle 762','Rifle Slam','Heavy Duty Slammers',3,12,40,brass,carbon,'#ab8865'],
   ['Bolt Sniper 127 Lux','Sniper Lux','Lux Core Penetrators',1,14,43,copper,carbon,brass],
   ['Bolt Sniper Rod','Sniper Rod','The Rod',1,9,44,steel,carbon,'#b6afa3'],
   ['Flex Impact','Pistol Flex','Flex Impact',6,8,23,silver,'#703922',brass],
   ['Shard Storm','Pistol Shard','Shard Storm',5,8,18,copper,carbon,silver],
   ['Tracer','Rifle Trace','Tracer',3,11,37,red,'#5b2121','#ff7849'],
   ['Tri Composite','Rifle Tri','Tri Composite',3,12,38,shell,'#147bca',ice]
  ];
  for(const [id,label,box,count,w,h,tip,body,glint] of ammo){
   addNamed(['Ammo '+id,label],rounds(count,w,h,tip,body,glint));
   add(['Ammo Box '+box],tin(tip));
  }
  family('Ammo Box',tin(gold));
  family('Ammo',rounds(3,12,40,gold,carbon,brass));

  // Utility runs are named in a different word order by the save parser.
  // Register each thickness explicitly so the family fallback never loses its color.
  function coil(c){
   const ring='M14 28C2 19 16 8 32 8S60 19 50 26C42 34 21 35 13 27';
   const wrap=group('rotate(-9 32 24)',line(ring,ink,12)+line(ring,c,9)+
    group('translate(0 -2)',line(ring,'#ffffff4d',2.5))+line('M12 15L21 20M42 12L37 21',shell,5));
   return group('translate(0 8)',wrap)+wrap+
    path('M22 8L37 13 34 24 19 19Z',shell)+line('M24 11L22 18M33 14L31 21',silver,2.5);
  }
  function mounted(c,width){
   const run='M9 39H33Q46 39 46 26V8';
   return line(run,ink,width+3)+line(run,c,width)+group('translate(-1 -1.4)',line(run,'#ffffff55',1.7))+
    path('M6 32H13V46H6ZM39 4H53V11H39Z',shell,steel)+
    line('M8 33V45M40 6H52',silver,2)+line('M18 34V44M41 16H51',ink,2.5);
  }
  function socket(c,type){
   const mark=type==='Electric'||type==='Data'?line('M27 28L32 18 37 28Z',silver,2.6):circle(32,24,6,ink,steel,2);
   return path('M10 9L16 3H50L55 9V38L49 45H16L10 38Z',c,steel)+
    plate('M10 9L16 3H50L55 9Z','#ffffff70')+plate('M10 38H55L49 45H16Z','#00142377')+
    circle(32,24,15,ink,shell,4)+circle(32,24,12,ink,silver,1.2)+mark;
  }
  function junction(c,indicator='#94e650',wireless=false){
   const port=circle(20,28,10,ink,steel,3)+circle(46,28,10,ink,steel,3);
   return path('M9 12L31 4 55 12V36L32 45 9 36Z',c,steel)+plate('M9 12L32 19V45L9 36Z','#07122450')+
    plate('M9 12L31 4 55 12 32 19Z','#ffffff65')+port+
    (wireless?line('M41 27Q46 21 51 27M44 30Q46 27 48 30',indicator,2.4):circle(45,28,4,shell,c,2))+
    path('M23 6H40L45 10 40 14H23L18 10Z',ink)+line('M24 9H39',indicator,4);
  }
  for(const [type,c] of Object.entries(utilityColors)){
   const id=type==='Electric'?'Electricity':type;
   const label=type+(['Electric','Data'].includes(type)?' Cable':' Hose');
   add(['Cable '+id,'Cable '+type,type+' Cable'],coil(c));
   add(['Cable Extender '+id,'Cable Extender '+type,type+' Cable Extender'],junction(type==='Data'?'#e6e8e7':c,type==='Data'?c:'#94e650'));
   add(['Mounted Cable '+type,'Mounted '+label],mounted(c,7));
   for(const [size,width] of [['Thin',4],['Thick',11]]){
    add(['Mounted Cable '+type+' '+size,size+' Mounted '+label],mounted(c,width));
   }
   add(['Module Wall Socket '+type,type+' Wall Socket'],socket(c,type));
  }
  add(['Hook Cable','Cable Hook','Cable Harpoon','Cable Mooring','Mooring Cable'],coil(utilityColors.Electric));
  const dock=path('M4 30L18 10H57L60 27 48 39H10Z',shell,steel)+
   plate('M5 28L18 10H57L45 29Z',steel)+line('M14 35H42M51 31L56 25',gold,3)+circle(31,20,10,ink,shell,3);
  add(['Harpoon Attachment','Hook Attachment'],dock);
  add(['Mooring Socket'],dock+line('M26 16L36 23M36 16L26 23',silver,3));
  add(['Cable Extender','Wall Extender'],junction(steel));
  add(['Steam Wall Transfer','Cable Extender Wall Multiple Socket Level Only'],junction(utilityColors.Electric,'#eb6861'));
  add(['Wireless Electric Socket','Module Wireless Resource Transmitter Socket Electricity'],junction(utilityColors.Electric,'#7cef8a',true));
  add(['Wireless Relay','Module Wireless Relay','Wireless Resource Transmitter','Module Wireless Resource Transmitter'],
   junction(utilityColors.Electric,'#de7970',true));
  family('Cable',coil(steel));
  family('Mounted Cable',mounted(steel,7));

  // Packs use the blue shell or one, two or three fuel cylinders.
  function pack(n){
   const shellBlue=['#85bcf1','#6ba7ea','#5685be'][n-1];
   const h=23+5*n,w=18+4*n;
   return group('translate('+(32-w/2)+' '+(24-h/2)+')',
    path('M5 5H'+w+'l6 5v'+(h-10)+'l-4 2H5Z',ink,steel)+
    path('M0 5L5 0H'+(w-5)+'l5 5v'+(h-10)+'l-6 5H6L0 '+(h-6)+'Z',shellBlue)+
    line('M3 7L6 3h'+(w-12),silver,3)+line('M'+w+' 6v'+(h-8),shell,4)+
    Array.from({length:n},(_,i)=>line('M'+(w-8)+' '+(h-7-i*6)+'h5',ink,3)).join(''));
  }
  function fuelPack(n){
   const tank=path('M-4 5V2H4V5L8 9V31L4 35H-4L-8 31V9Z',steel)+
    plate('M-7 10H7V29H-7Z',red)+line('M-4 7H4M-4 13V23','#ffe7de',2.5)+
    line('M-6 31H6',ink,3);
   return path('M19 12L25 6H39L45 12V39L39 45H25L19 39Z',shell,steel)+
    line('M24 39H40',ink,3)+Array.from({length:n},(_,i)=>
     group('translate('+(32+(i-(n-1)/2)*15)+' '+(2+i)+')',tank)).join('');
  }
  for(const [i,size] of ['Small','Medium','Large'].entries()){
   add(['Equipment Back Battery '+size,'ONi '+['SparkCell','VoltPlus','MegaCell'][i]],pack(i+1));
   add(['Equipment Back Petrol '+size,'ONi '+['FuelLite','PetroFlow','PetroMax'][i]],fuelPack(i+1));
  }
  const lens=(x,y,r,c)=>circle(x,y,r,ink,steel,2)+circle(x,y,r*.7,c)+circle(x-r*.22,y-r*.24,r*.24,'#fff','none');
  const ocular=x=>group('translate('+x+' 0)',path('M7 8H18L24 31H0Z',silver,steel)+
   line('M10 12H16M7 17L5 25',shell,3)+lens(12,31,11,'#1f6186'));
  add(['Equipment Binoculars','Field Binoculars'],line('M14 24H50',steel,10)+ocular(6)+ocular(34));
  add(['Equipment Night Vision','Night Sight'],slant(path('M15 9H45L54 15V33L45 39H15Z',shell,steel)+
   line('M30 13H46M39 21H51',steel,3)+lens(19,24,15,'#76fc38')));
  function torch(c,caseColor,head,detail=''){
   return slant(path('M12 15H54L59 19V29L54 33H12Z',caseColor,steel)+
    line('M17 18H51',silver,2)+line('M46 16V32M52 16V32',ink,3)+detail+lens(14,24,head,c));
  }
  add(['Equipment Head Light','Torch'],torch(silver,ink,10));
  add(['Equipment Light Lancer Head Light','Lancer'],torch('#f9faf0',ink,11,line('M26 15V32M40 15V32',gold,2)));
  add(['Equipment UV Head Light','UV Light'],torch('#e5ccff',ink,11,line('M26 15V32M40 15V32',violet,2)));
  add(['Equipment Flashlight','Handheld Spotlight'],torch('#fff3c9',shell,15,line('M31 14V34',silver,5)));
  add(['Equipment Eclipse Head Light','Eclipse'],torch(ink,silver,13,line('M28 16V32M35 16V32',shell,3)));
  add(['Equipment Nebula Head Light','Nebula'],path('M17 32L21 8 25 4H39L43 8 47 32V39L41 44H23L17 39Z',shell,steel)+
   plate('M21 11H43L46 32H18Z','#fbffff')+line('M21 17H43M20 24H44M19 31H45',steel,2)+line('M21 38H43',ink,4));
  add(['Equipment UV Light Vision','DarkVision'],slant(path('M8 9H52L57 14V37H8Z','#394075',steel)+
    line('M19 13H47M19 34H49',steel,3)+path('M7 9H17V37H7Z','#fff',pink,2)));
  function rod(c){
   return group('rotate(35 32 24)',path('M26 8H38V41L35 45H29L26 41Z',c,shell,2)+
    line('M31 13V41','#f9ffff',3)+path('M25 5H39V13H25ZM26 39H38L35 45H29Z',ink,steel)+line('M29 5V2H35V5',silver,2));
  }
  add(['Equipment Glowstick','Glow Stick'],rod('#42ff32'));
  add(['Equipment Depth Glow','Depth Glow'],rod('#499fff'));
  add(['Equipment Abyss Glow','Abyss Glow'],rod('#ff816e'));
  const handle=line('M11 37 38 15',ink,11)+line('M11 37 38 15',shell,8)+line('M14 32 32 18',steel,2);
  add(['Equipment Dismantle Tool','Dismantle Tool'],handle+
   path('M21 22L42 5 53 4 59 11 53 21 31 32Z','#fc9f29')+circle(47,13,6,ink)+circle(11,37,6,ink,gold,3));
  add(['Equipment Repair Tool','Repair Tool'],handle+
   path('M22 21L37 9 45 13 52 7 61 16 53 23 45 20 33 32Z','#ffe043')+
   line('M32 17L39 24M40 11L47 18',ink,4)+circle(11,37,6,ink,'#ffe043',3));
  add(['Equipment Melee Crowbar','Crowbar'],slant(path('M6 30 12 23H44C46 9 61 8 61 21L55 17Q49 16 49 29H14L7 34Z',ink,steel)+line('M17 26H40','#d78430',5)));
  add(['Equipment Telescope','Brass Telescope'],slant(path('M6 20H19V17H36V14H55V34H36V31H19V28H6Z','#936836')+
   line('M8 22H51','#f0db9a',4)+line('M17 18V30M34 16V32M53 13V35',ink,4)+line('M56 15V33',brass,4)));
  add(['Equipment Farming Tool','Farming Tool'],slant(line('M8 32 45 19',steel,6)+path('M36 12 48 9 57 26 45 32Z',lime)+line('M49 30 54 37M55 27 60 34',silver,3)));
  add(['Equipment Scan Tool','Replica Scanner'],path('M18 6H46V18H29V33L42 36V42H15L18 36H21V16H18Z',shell,steel)+
   line('M16 41H42M19 8H41',silver,2)+path('M39 4H48V20H39Z',ink,steel));
  add(['Equipment Bot Controller','Bot Controller'],line('M24 22V9Q24 2 30 5V19 5Q34 0 37 6V20 9Q40 4 44 10V22 15Q47 11 51 15V30Q50 44 34 44 17 44 15 29V19Q18 14 22 19L25 25Q32 26 32 32',silver,3.6));
  add(['Equipment Recovery Generator','Recovery Generator'],path('M10 13L42 5 55 14V34L24 43 10 34Z','#8d262a',ink,2)+
   path('M10 13L42 5 55 14V22L24 31 10 22Z','#be3c36')+line('M24 14 41 19M27 22 38 11',silver,5));
  const jet=x=>group('translate('+x+' 0)',path('M-10 34V11L-7 5H7L10 11V34L6 39H-6Z',silver)+
   path('M-7 25V9H7V25Z','#c5262e')+circle(0,13,4,shell)+circle(0,36,8,ink,red,3));
  const jetHandle=line('M6 26V16H58V26',ink,7)+line('M6 26V16H58V26',steel,3);
  add(['Equipment Water Jet','TideRipper(tm) Hand Jet'],jetHandle+jet(32));
  add(['Equipment Water Jet V2','TideRipper(tm) Twin Jet'],jetHandle+jet(21)+jet(43));

  // The armor grades share artwork. Keep both save IDs and short names.
  const helmet=path('M12 30L15 12 25 5H39L49 12 52 30 34 44H30Z',ink,silver,3)+
   plate('M29 4H35V19H29ZM14 15L30 22V40L25 35V26L15 22ZM50 15L34 22V40L39 35V26L49 22Z','#fff');
  const chest=path('M8 10L20 5Q32 12 44 5L56 10 51 24 48 41 34 43 16 39 13 24Z',shell,steel)+
   plate('M9 11L20 6 32 10 44 6 54 11 47 26 32 22 17 26Z','#abbdd4')+
   line('M15 25L31 22 48 25M24 33H40',ink,3);
  const leg=path('M19 6L32 3 46 9V32L38 44H23L17 33Z',shell,steel)+
   plate('M19 8L32 5 37 9 34 33H20ZM39 10L45 12V27L37 32Z','#afbdd1')+line('M22 37H33',steel,2);
  for(const [piece,labels,body] of [
   ['Chest',['Chest Armor','ABC Chest Armor'],chest],
   ['Head',['Head Armor','Medium Head Armor','Reinforced Head Armor','Heavy Head Armor'],helmet],
   ['Legs',['Leg Armor','Bug Stompers (Leg Armor)','Equipment Armor Legs Bug Stompers'],leg]
  ]){
   for(const grade of ['','Light','Medium','Heavy','Reinforced']){
    labels.push('Equipment Armor '+piece+' '+grade,'Armor '+piece+' '+grade,piece+' Armor '+grade);
   }
   add(labels,body);
  }
  add(['Equipment Armor Shoulder','Shoulder Armor'],slant(path('M17 8L26 5H38L46 12 41 41H23L17 28Z',shell,steel)+
   plate('M22 9L35 7 43 14 39 30 27 33Z',silver)+line('M27 35H39',ink,2)));
  family('Equipment',pack(1));

  // Bolt, electric and flame series have ivory, blue and red bodies.
  const stock=path('M2 17H20V24H11L6 31H2Z',ink,steel);
  const scope=path('M21 15V10H18V6H39V11H34V15Z',shell,steel)+line('M39 6V11',ice,2);
  const grip=path('M16 21H26L23 38H13L17 27H12Z',ink,shell,2)+line('M17 32H22',shell,2);
  function gun(kind,c,front=''){
   const long=kind!=='pistol';
   const mag=path('M27 24H36L39 36H31Z',steel)+line('M31 33H38',ink,2);
   const body=path('M9 14H39V26H28L24 30H15V26H9Z',c,ink)+
    line('M13 13H33',steel,3)+line('M13 17H30',silver,2)+line('M29 21H35',shell,3);
   const barrel=path('M38 17H60V23H38Z',kind==='sniper'?ink:c,steel)+line('M56 16V24',ink,3);
   return slant((long?stock+mag:'')+grip+body+(kind==='sniper'?scope:'')+
    (front||(long?barrel:path('M39 16H51V25H39Z',c)+line('M49 16V24',shell,4))));
  }
  const flame=path('M39 14H50L57 18V23L50 27H39Z',ink,steel)+
    line('M41 16H49M41 25H49',hot,3)+line('M59 17V24',silver,3);
  const electric=path('M37 15H52V26H37Z','#3267a1',steel)+line('M39 16V24M45 16V24',ice,2)+line('M52 16V24',silver,3);
  add(['Weapon Bolt Gun','Bolt Rifle'],gun('rifle',silver));
  add(['Weapon Bolt Gun Pistol','Bolt Pistol'],gun('pistol','#eff3f6'));
  add(['Weapon Bolt Gun Sniper','Bolt Sniper'],gun('sniper',silver));
  add(['Weapon Electric Pistol','Electric Pistol'],gun('pistol','#217cc2',electric));
  add(['Weapon Electric Rifle','Electric Rifle'],gun('rifle','#217cc2'));
  add(['Weapon Flamethrower','Flamethrower'],gun('rifle','#e85130',flame));
  add(['Weapon Flamethrower Pistol','Flamer Pistol'],gun('pistol',red,flame));
  add(['Equipment Melee Pickaxe','FLO TP-9 Thermal Axe'],line('M21 43 36 10',shell,7)+
   line('M28 27 36 10',gold,5)+path('M20 4L41 6 55 16 40 13 31 11 17 12Z',steel));
  add(['Weapon Petrol Grinder','Rhino Dismantler'],slant(path('M7 21V13H24V21Z',ink,steel)+
   path('M6 19H42L48 28H16Z','#ffa533')+circle(47,26,12,shell,steel,3)+circle(47,26,5,gold)));
  add(['Equipment Melee Fists','Fists'],path('M8 14 14 9 25 7 34 4 51 10 55 25 46 36V42H18V37L8 28Z',steel)+
   line('M19 9 21 23M31 7 32 19M42 8 43 19',ink,3)+path('M14 20H33L31 26H22L25 36H17Z',silver));
  // Compact and heavy explosives have different casings.
  function canister(c,big,detail){
   const casing=path('M22 10V5H42V10L51 16V37L45 44H19L13 37V16Z',c,steel)+
    line('M22 10H42M15 32H49',ink,3)+line('M18 17H46M19 38H44',silver,2)+detail;
   return big?casing:group('translate(7 4) scale(.78 .84)',casing);
  }
  add(['Weapon Grenade Electric','Electric Grenade'],canister('#37577a',false,
   line('M17 37V13L23 8H40',gold,3)+line('M39 20V31','#ebffff',6)));
  add(['Weapon Grenade Electric Big','Electric Big Explosive'],canister('#6584a0',true,
   line('M21 12H43','#ebffff',5)+line('M26 23V29M37 23V29',ink,4)));
  add(['Weapon Grenade Petrol','Petrol Grenade'],canister('#655948',false,
    line('M41 7L48 28M18 36H46',red,6)));
  add(['Weapon Grenade Petrol Big','Big Fire Grenade'],canister('#695542',true,
    plate('M14 16L22 10H42L50 16V23H14Z',red)+line('M22 28H41',ink,5)));
  function orb(r){
   return circle(32,24,r,'#93b971',steel)+circle(32,24,r*.75,'#73974d')+
    circle(32-r*.52,24,r*.54,ink,steel,2)+circle(32-r*.52,24,r*.23,steel)+line('M37 24H42',ink,3);
  }
  add(['Weapon Grenade Oxygen','O2 Orb'],orb(15));
  add(['Weapon Grenade Oxygen Big','O2 Big Explosive'],orb(21));
  add(['Weapon Grenade Decoy','Decoy Deployment Pod'],path('M8 16H56V34L45 40H19L8 34Z',shell,steel)+
   path('M8 16L20 11H44L56 16V25H8Z',silver)+circle(32,13,10,ink)+line('M25 17H39',red,3)+line('M20 28V37M44 28V37',ink,4));
  add(['Weapon Grenade Swarm Sweetheart','Friendly Sweetheart'],line('M8 41L15 26H49L56 41M26 24L21 44M38 24L43 44',steel,5)+
    circle(32,18,15,silver)+lens(25,20,9,ice));
  family('Weapon Grenade',canister(steel,false,plate(spark,gold)));
  family('Weapon',gun('pistol',steel));

  // Barrel accessories, sights and magazines.
  function barrel(c,detail){
   return slant(path('M9 18H19V14H54V34H19V30H9Z',shell,steel)+
    line('M20 18H52',c,4)+line('M15 18V30M23 15V33',ink,3)+detail);
  }
  add(['Weapon Attachment Barrel Breacher','Breacher Barrel'],barrel(steel,line('M31 17V27M39 17V27M47 17V27',ink,4)));
  add(['Weapon Attachment Barrel Supressor','Suppressor Barrel','Weapon Attachment Barrel Suppressor'],
   slant(path('M6 16H55L59 20V28L55 32H6Z','#656a74',steel)+
   line('M9 19H53',silver,3)+line('M15 16V32M46 16V32',ink,3)+circle(55,24,6,ink,steel)));
  add(['Weapon Attachment Barrel Extender','Extender Barrel'],slant(path('M4 19H46V16H58V32H46V29H4Z',ink,steel)+
    line('M7 21H44',steel,2)+line('M26 19V29M32 19V29M38 19V29',shell,3)+line('M54 17V31',silver,4)));
  add(['Weapon Attachment Barrel Stabilizer','Stabilizer Barrel'],barrel(silver,
   path('M27 20H35V29H27ZM38 20H46V29H38Z',ink)+circle(54,24,8,ink,steel,3)));
  const sightBase=path('M13 31H51V41H13Z',steel)+line('M17 36H47',ink,2);
  add(['Weapon Attachment Laser','Laser Sight'],sightBase+slant(
    path('M9 13H48L55 19V29H9Z','#414c69',steel)+line('M15 17H44',silver,3)+lens(51,21,9,silver)));
  add(['Weapon Attachment Flash Light','Flashlight'],sightBase+path('M7 17L19 12H36L44 21H57V34H7Z',shell,steel)+
    line('M11 17H26',silver,3)+path('M28 18L39 16 59 21 55 29H37Z','#ffefbd',silver));
  add(['Weapon Attachment Resource Display','Resource Display'],slant(
   path('M6 12H56L59 18V36H9L6 33Z',shell,steel)+path('M6 12H56V32H6Z',ink,silver,2)+line('M10 15H51',shell,2)));
  add(['Weapon Attachment Sight Red Dot','Red Dot Sight'],sightBase+
   path('M16 31V14L23 7H41L48 14V31Z',shell,steel)+plate('M21 29V15L25 11H39L43 15V29Z',ink)+circle(32,20,4,'#ff5147'));
  add(['Weapon Attachment Sight Optical','Optical Sight'],slant(path('M24 22H39V37H24ZM7 14H16L25 19H53V29H25L16 34H7Z',shell,steel)+
    line('M24 21H51',silver,2)+line('M37 17V31M46 18V30',ink,3)+lens(10,24,10,shell)));
  add(['Weapon Attachment Iron Sight','Iron Sight'],sightBase+path('M21 31 29 10H35L43 31Z',shell,steel)+line('M32 11V18',silver,4));
  add(['Weapon Attachment Back Iron Sight','Back Iron Sight'],sightBase+path('M14 31V13H24V24H40V13H50V31Z',shell,steel)+line('M16 16H22M42 16H48',silver,3));
  // The legacy 900_8 save ID represents the 12-round magazine.
  function magazine(width,height,curve,slots){
   const side='M0 0H'+width+'v'+height/2+'l'+curve+' '+height/2+'h-'+width+'L0 '+height/2+'Z';
   const casing=path(side,slots?'#414e6a':'#646974',steel,2)+
    line('M3 3h'+(width-6),silver,3)+line('M3 7h'+(width-6),ink,2);
   const ribs=slots?Array.from({length:slots},(_,i)=>
    line('M4 '+(11+i*7)+'h'+(width-8),steel,2)).join(''):
    line('M5 10V'+height/2+'l'+curve+' '+(height/2-4),steel,2);
   return group('translate('+(32-(width+curve)/2)+' '+(24-height/2)+')',casing+ribs);
  }
  for(const [id,name,w,h,curve,slots] of [
   ['127 5','5 round BMG magazine',34,30,0,0],
   ['762 30','30 round rifle magazine',16,39,-6,0],
   ['900 8','12 round pistol magazine',21,33,-2,0],
   ['900 20','20 round pistol magazine',14,38,0,3],
   ['900 100','100 round pistol magazine',14,42,0,4]
  ]){
   add(['Weapon Attachment Magazine '+id,name],magazine(w,h,curve,slots));
  }
  family('Weapon Attachment',barrel(steel,''));
 }

 // Collectibles
// Keepsakes. Use object silhouettes, and cover art to distinguish titles at list size.
{
 const path=(fill,d)=>'<path fill="'+fill+'" d="'+d+'"/>';
 const line=(stroke,w,d)=>'<path stroke="'+stroke+'" stroke-width="'+w+'" stroke-linecap="round" d="'+d+'"/>';
 const dot=(fill,x,y,r)=>'<circle fill="'+fill+'" cx="'+x+'" cy="'+y+'" r="'+r+'"/>';
 const turn=(a,s)=>'<g transform="rotate('+a+' 32 24)">'+s+'</g>';
 const white='#fff3d7',night='#142d43';
 const memory=(label,art,...aliases)=>addNamed(['Memory '+label,...aliases],art);
 const bear=teddy.replace('#55c5cf','#f47139').replace('#165571','#673d24');
 add(['Teddy','Teddy Bear','Prop Teddy Scan Item','Teddy 01','Teddy Bear 01'],bear);
 add(['Teddy 02','Teddy Bear 02'],bear.replace('#b97437','#bcc5ca').replace('#d4934c','#e8edf1')
  .replace('#e9b776','#e4e6e4').replace('#ffdc99','#ffffff').replace('#714729','#a07965').replace('#623b21','#51616b'));

 const ball=color=>dot('#28334a',32,24,22)+dot(color,32,23,21)+
  path('#0f2d5359','M13 32Q40 43 50 13A21 21 0 0 1 13 32')+line('#ffffff80',2,'M17 16Q21 8 30 7');
 const basket=color=>ball(color)+turn(-23,line(night,2.7,'M11 24H53M32 3V44M16 10Q32 23 16 37M48 10Q32 23 48 37'));
 memory('Basket Ball Blue',basket('#297db7'),'Blue Basketball');
 memory('Basket Ball',basket('#f59442'),'Basketball');
 memory('Bowling Ball',ball('#69389f')+dot(night,27,14,3.4)+dot(night,37,13,3.4)+dot(night,34,22,3.6),'Bowling Ball');
 memory('Bowling Pin',turn(15,path('#c4d6df','M23 44Q18 37 25 23Q30 15 26 10A7 7 0 1 1 38 10Q34 15 39 23Q46 37 41 44Z')+
  path(white,'M24 40Q21 36 26 24Q31 16 27 10Q26 4 33 3Q30 14 35 25Q39 36 34 40Z')+
  path('#e34d39','M27 13H37V16H27ZM27 18H37L39 22H25Z')),'Bowling Pin');
 memory('Camera',path('#869cae','M6 12H21L25 6H40L44 12H58V40H6Z')+path('#273c4b','M6 17H58V37H6Z')+
  path('#dfd8c4','M6 12H58V16H6ZM10 8H18V12H10Z')+path('#f77a43','M10 20H17V24H10Z')+
  dot('#132332',34,26,16)+dot('#afc8d4',34,26,13)+dot('#1e4d70',34,26,10.5)+dot('#122139',35,27,7)+
  dot('#8df0fc',30,22,4)+dot('#c4e1ee',39,29,1.8),'Camera');
 // Two open cases, one for field navigation and one for presentation.
 function cased(rim,panel,face){
  return path(rim,'M14 4H49L51 23 56 39V45H10V39L14 23Z')+path(panel,'M18 7H45L47 21H17Z')+
   path('#101828','M16 25H48L51 39H13Z')+line('#d1d8b4',2,'M27 42H38')+
   group('translate(32 31) scale(1 .7)',dot('#101828',0,0,16)+dot('#cbbc94',0,0,14)+dot('#dce8ea',0,0,12)+face);
 }
 memory('Compass',cased('#64704c','#485541',path('#bb3329','M-7 7L-3 -3 7 -8 3 3Z')+path(night,'M-7 7L-3 -3 3 3Z')),'Compass');
 memory('Stopwatch',cased('#47465f','#adb0bd',line(night,2.5,'M-6 -3L0 0 4 -8')+dot('#b76834',0,0,2)),'Stopwatch');
 const pencils=['#f46145','#fad340','#429246','#368cdc','#a84c9c'].map((color,i)=>
  group('translate('+(12+8*i)+' 0)',path(color,'M0 20V9L4 3 8 9V20Z')+line('#fff9',1.5,'M2 10V17'))).join('');
 memory('Crayon',turn(7,path('#795937','M10 18V3H54V18Z')+pencils+path('#b0d3c9','M10 15H54V43H10Z')+
  path(night,'M15 20H49V28H15Z')+line(night,3,'M21 35H43')),'Crayons','Crayon');
 memory('Guitar',path('#c88840','M31 14C24 7 17 12 16 19C-3 26 11 50 26 43C33 40 31 36 36 33Q47 28 37 21Z')+
  path('#f6b456','M32 16C23 10 20 13 18 21Q4 26 15 38Q25 47 31 33L38 28Z')+
  dot('#824223',25,27,7)+dot('#1b202d',25,27,5)+path('#6b442e','M26 23 48 5 53 10 32 29Z')+
  path('#e1a35f','M45 7 56 1 61 7 51 13Z')+line(white,1.4,'M17 34L55 4M19 36L57 6')+
  line('#673b2c',3,'M14 30L22 39'),'Guitar','Acoustic Guitar');
 memory('Mirror',turn(-6,path('#272626','M18 3H46V45H18Z')+path('#89a6ac','M20 5H44V43H20Z')+
  path('#584e3a','M20 32L35 21 44 28V43H20Z')+path('#d6fcff','M20 17L31 5H39L20 26ZM20 30L43 5H44V10L20 35Z')),'Mirror','Hand Mirror');
 memory('Mystery Box',turn(6,path('#a1a59c','M14 6L23 3H51V40L43 45H14Z')+
  path('#d9dedb','M14 6H43V45H14Z')+line(night,4,'M21 18Q21 10 28 10C39 10 37 20 31 23Q27 25 27 30')+dot(night,27,37,2.7)),'Mystery Box');
 const dome=path('#315063','M14 31V20A18 18 0 0 1 50 20V31Z')+line('#bcddd9',1.7,'M15 26V19A17 17 0 0 1 49 19V26')+
  line('#925934',3,'M32 33V21L26 16M32 23L39 15')+dot('#749851',24,17,5)+dot('#b4ca68',39,14,6)+
  line(white,2.5,'M20 15L24 10')+path('#797663','M13 30H51L54 40Q32 49 10 40Z')+line('#becaba',3,'M14 32H50');
 memory('Small Tree2',dome,'Small Tree2','Small Tree','Memory Small Tree','Potted Tree');
 // Covers and sketched pages share a 20x20 inset for their pictograms.
 const mark=(ink,d)=>line(ink,2.5,d);
 const inset=(x,y,art)=>'<g transform="translate('+x+' '+y+')">'+art+'</g>';
 const book=(cover,glyph)=>turn(-9,
  path(cover,'M15 8Q15 4 20 4H49V44H20Q15 44 15 39Z')+
  path('#0004','M15 8Q15 4 20 4H23V43H20Q15 43 15 39Z')+
  line('#ffffff88',1.4,'M18 34V8Q18 6 21 6H47M22 5V36')+
  path(white,'M20 36H48V41H20Q16 38 20 36')+line('#c7ae94',1,'M23 39H47')+
  path('#f99751','M36 36H42V46L39 43 36 46Z')+inset(26,10,glyph));
 const cross=path('#fff','M7 0H13V7H20V13H13V20H7V13H0V7H7Z');
 const star=ink=>path(ink,'M10 0 13 7 21 8 15 13 17 21 10 17 3 21 5 13 -1 8 7 7Z');
 const staff=ink=>path(ink,'M5 3 19 0V14H16V5L8 7V16H5Z')+dot(ink,4,16,4)+dot(ink,15,14,4);
 const grid=mark(white,'M1 1H19V19H1ZM7 1V19M13 1V19M1 7H19M1 13H19');
 const globe=line(white,2,'M1 10A9 9 0 1 0 19 10A9 9 0 1 0 1 10M1 10H19M10 1Q1 9 10 19Q19 10 10 1');
 const books=[
  ['Encyclopedia','#774238',globe,'Encyclopedia'],
  ['First Aid','#ca3a41',cross,'First Aid'],
  ['Meditation','#e3e1dd',path('#cd8758','M0 8Q7 9 9 16Q3 19 0 8M20 8Q13 9 11 16Q17 19 20 8M10 0Q16 7 10 14Q4 7 10 0'),'Meditation'],
  ['Programming','#dfc557',mark('#196453','M5 5 0 10 5 15M15 5 20 10 15 15M12 2 8 18'),'Programming manual'],
  ['Sudoku','#759eb6',grid+path(white,'M1 1H7V7H1ZM13 7H19V13H13ZM7 13H13V19H7Z'),'Sudoku book'],
  ['Sun Tzu','#762936',mark('#ffce7c','M2 2 18 18M2 18 18 2M0 13 7 20M13 20 20 13'),'The Art of War'],
  ['Tommy','#e3e1dd',dot('#e34447',10,6,5)+path('#406b55','M3 19Q4 6 10 13Q16 6 17 19Z'),"Where's Tommy"]
 ];
 for(const [title,tint,art,label] of books)memory('Books '+title,book(tint,art),label);
 family('Memory Books',book('#376981',mark(white,'M1 5H19M5 10H15')));
 memory('Ash Notebook',book('#a33436',mark(white,'M2 6H18M2 10H13M2 14H16')),'Ash Notebook');
 memory('Star Child',ball('#c5993c')+inset(22,14,star('#f6d787')),'Star Child','Memory Star Child Memory');
 const sheet=(paper,ink,glyph)=>turn(7,
  path('#8394a5','M11 9H47L51 44H13Z')+
  path(paper,'M15 3H43L51 11V42H15Z')+(ink==='#a83336'?line(ink,3,'M16 4H42L50 12V41H16Z'):'')+path('#0c223740','M43 3L42 12 51 11Z')+
  line(ink,1.6,'M20 8H33M20 35H45M20 38H37')+inset(22,12,glyph));
 const sketch=(label,glyph,alias,ink='#2a5482',paper='#f8ebcd')=>memory('Drawings '+label,sheet(paper,ink,glyph),alias);
 sketch('Biology',path('#3f865e','M2 17Q-3 2 20 0Q18 22 2 17')+line(white,2,'M1 19L13 7'),'Biology Notes','#c7d6df','#606972');
 sketch('Blueprints',mark('#d1f5ff','M0 0H20V20H0ZM8 0V10H20M8 16V20'),'Blueprints','#afe8ff','#387abe');
 sketch('Cards',path('#b73349','M10 0 18 10 10 20 2 10Z'),'Cards');
 sketch('Diagrams',mark(night,'M3 2H17V7H3ZM10 7V12M2 18V12H18V18')+dot('#ed6448',2,18,3)+dot('#398594',18,18,3),'Assembly Instructions');
 sketch('Kids',path('#ffae50','M3 9H17V20H3Z')+path('#eb5544','M0 10 10 1 20 10Z')+path(night,'M8 20V13H12V20Z'),'Small Human Art');
 sketch('Letters',path('#c43c56','M10 19C-13 2 7 -5 10 5C13 -5 33 2 10 19'),'Love Letters','#63361d','#bd966a');
 sketch('Logs',mark(night,'M10 2V19M5 6H15M1 12Q10 26 19 12')+dot(night,10,3,3),"Commander's Log");
 sketch('M Cogni',mark('#73449c','M1 4 10 17 18 3Z')+dot('#5055b2',1,4,3)+dot('#974c99',10,17,3)+dot('#215d83',18,3,3),'Cognitive Cards','#17442f','#67bc7b');
 sketch('M Survival',mark('#235941','M0 18 10 1 20 18Z M5 18 10 10 15 18'),'Survival Diagrams','#235941','#d3e7c3');
 sketch('Maps',mark('#638e57','M0 1Q15 2 6 9T19 19')+mark('#bb3932','M10 1L19 10M19 1L10 10'),'Maps');
 sketch('Music',staff(night),'Music Notes');
 memory('Drawings Notes',sheet('#e2e1db',night,mark('#656184','M0 2H19M0 7H16M0 12H19M0 17H10')),'Notes','Travel Journal','Memory Travel Journal');
 sketch('Plans',mark('#864524','M0 19V3H20V19ZM0 10H10V3M14 10H20'),'Plans','#a83336','#efc1b4');
 family('Memory Drawings',sheet(white,night,mark(night,'M1 18 7 7 12 14 17 11 20 18')));
 // The toys include a dinosaur in a cap and a pale sheep figurine.
 memory('Toy',path('#579352','M13 17Q9 7 29 7Q42 7 40 23Q47 36 55 21Q57 36 39 40L40 45H28L30 37L24 26H12Z')+
  path('#b5ce8b','M12 19H30V23H12ZM27 27L35 28 36 36 29 35Z')+dot(night,23,14,2.6)+
  path('#cb4432','M17 9Q23 -1 34 3Q40 4 40 10H7Z'),'Tommy');
 const ghost='#c5ccfc';
 memory('Dolly',line(ghost,6,'M18 25V39M26 26V37M35 27V39M42 25V37')+
  dot(ghost,20,23,10)+dot(ghost,29,22,11)+dot(ghost,38,23,10)+dot('#dddfff',46,15,9)+dot(night,48,14,1.9),'Dolly');
 memory('Anna Echo',dot(ghost,32,9,7)+path(ghost,'M27 16H37L43 31H20Z')+
  line(ghost,4,'M28 29V43M35 29V43M27 19L21 25M37 19L42 25')+line('#959ccf',2,'M30 15L35 24'),'Anna Echo');
 memory('Life Jacket',path('#d78a42','M15 6H26L32 19 38 6H49Q46 18 54 21V42H10V21Q18 18 15 6')+
  path(white,'M17 12H25V20H17ZM39 12H47V20H39Z')+line(night,4,'M10 26H54M10 35H54M32 18V42'),'Life Jacket');
 memory('Care Directive',ball('#7f7768')+dot('#514a42',32,24,16)+dot('#aaa090',29,17,6)+dot('#aaa090',39,23,4)+
  path('#aaa090','M19 26Q22 19 33 26L43 28Q35 47 19 26Z'),'Oath Token','Memory Oath Token');
 memory('Pig Horn',turn(9,dot('#c1b998',10,24,8)+dot(night,10,24,6)+line('#1d2027',8,'M20 24H56')+
  line('#b8bdbb',2,'M19 21H57M45 23V28')),'Porcine Vocal Interface','Memory Porcine Vocal Interface');
 const photo=turn(-10,path(white,'M11 6H53V42H11Z')+path('#3c86a5','M15 10H49V34H15Z')+
  dot('#ffd06b',39,18,5)+path('#20465c','M15 33 25 16 36 30 42 23 49 33Z'));
 memory('Recycle Me',photo,'Recyclable Memory','Memory Recyclable Memory');
 memory('Family Photos',path('#909a9a','M14 11H44V45H14Z')+line(white,2,'M14 38H47M14 41H47')+group('translate(4 0) scale(.85)',photo),'Family Photos');
 family('Memory',photo);
 const shoe=path('#c25741','M9 17H25L32 26 47 31V36H9Z')+line(white,4,'M9 36H47')+line(white,2,'M26 21L21 25M30 25L25 29');
 memory('Shoes',inset(9,-10,shoe)+inset(-3,5,shoe),'Shoes');
 const tape=color=>path('#4e657c','M6 9H58V41H6Z')+path(color,'M9 12H55V31H9Z')+
  line(night,10,'M20 22H44')+dot(white,21,22,4)+dot(white,43,22,4)+path(night,'M14 41 17 34H47L50 41Z');
 memory('Training Cassete',turn(9,tape('#f5aa6d')),'Training Cassette','Drone Photo','Memory Training Cassette');
 const xylo=['#f66962','#f19939','#ffe584','#65db89','#76d8ef','#928cd9','#ffc9d1'].map((color,i)=>
  line(color,6,'M'+(11+i*7)+' '+(10+i)+'v'+(29-2*i))).join('');
 add(['Leader sound maker2','Leader sound maker'],turn(14,line('#c89959',5,'M7 19H57M7 29H57')+xylo));
 memory('Aron',sheet('#d4bd95','#826d5c',mark('#926b47','M0 3H19M0 8H12M0 13H15')),'A Future without Him','Memory A Future without Him');
 memory('Board Game2',turn(-9,path('#fac257','M8 8H56V39H8Z')+line('#de5242',3,'M13 13H51V34H13Z')+dot('#34b4c4',23,22,6)+dot('#e4597c',40,24,6)),'Board Game');
 memory('Calculator',turn(10,path('#83ce46','M16 4H48V44H16Z')+path('#172b21','M18 7H46V17H18Z')+
  path('#ed6544','M20 21H44V40H20Z')+line('#fde599',2,'M20 27H44M20 33H44M28 21V40M36 21V40')),'Calculator');
 memory('Coordinate Painter',turn(-7,path('#33c5e4','M8 8H56V40H8Z')+path('#c8cbd8','M13 11H51V31H13Z')+
  dot(white,13,35,3)+dot(white,51,35,3)),'Coordinate Painter');
 memory('Drawings Newspapers',sheet('#cfd5d6',night,mark(night,'M1 3H19M1 9H19M1 14H8M12 14H19')),'News Data Sheet');
 memory('Drawings Photos',photo,'Photo Journal');
 memory('Drawings S Photos',photo,'Survival Photos','Memory Survival Photos');
 memory('Encyclopedia2',book('#edcfb3',star('#ce7562')),'Encyclopedia 2');
 memory('LP Record',turn(-7,path('#6365a1','M13 5H51V43H13Z')+dot('#92c4fa',32,24,14)+inset(22,14,staff(night))),'LP Record');
 memory('Magnet VHS2',ball('#8f9599')+dot('#343a40',32,24,17)+dot('#93989f',32,24,7)+
  line('#969ea4',3,'M13 23H51M22 8L42 40M22 40L42 8'),'Magnetic Reel');
 memory('Piano2',turn(14,path('#61d1e8','M4 13H60V36H4Z')+path(white,'M8 19H56V33H8Z')+
  line(night,4,'M13 19V27M20 19V27M33 19V27M40 19V27M47 19V27')+dot('#f6b429',10,16,3)),'Piano Board');
 memory('Plushy Shark2',path('#dfd6c6','M4 30Q9 18 24 17L32 5V16L47 22L59 10 56 24 61 34 46 29 34 33 26 43 23 34Q6 38 4 30Z')+
  dot(night,14,25,2.4),'Shark Plush');
 memory('Sheet Music',sheet('#ede1c7','#867860',staff(night)),'Sheet Music');
 memory('Toy 3',path('#d8e2ed','M4 21H14L20 11H38L45 21H59V34H4Z')+path('#386aba','M23 13H35L40 22H18Z')+
  dot('#191e26',16,34,8)+dot('#191e26',46,34,8)+dot('#98a6b2',16,34,3)+dot('#98a6b2',46,34,3),'Toy Truck');
 memory('VHS Tape',ball('#26242a')+dot('#eb938c',32,24,7)+dot(night,32,24,2),'Vinyl');
 memory('Workshop Manual2',book('#f2d951',mark('#8b5f25','M3 19L17 3M10 1L14 7 20 8')),'Workshop Manual');

 // Illustrated cartridge sleeves use a shared series palette and a different
 // pictogram per title to distinguish versions with similar cover artwork.
 const sleeve=(color,glyph,frame='#181e2a')=>turn(8,
  path(frame,'M15 3H49V45H15Z')+path(color,'M17 11H47V39H17Z')+
  path('#12223f60','M17 35L47 19V39H17Z')+line('#ffbc59',2,'M21 7H43M30 41L48 36')+
  line('#ffffff70',1.2,'M16 38V4H48')+inset(22,15,glyph));
 const wave=mark(white,'M0 8Q5 2 10 8T20 8M0 15Q5 9 10 15T20 15');
 const carts=[
  ['100 M Dash','PECO Athletics - 100m Dash','#cf783a',mark(white,'M0 5H15M4 10H20M0 15H13')],
  ['Javelin','PECO Athletics - Javelin','#cf783a',path(white,'M0 19 11 5 21 0 16 10 2 21Z')],
  ['Triple Jump','PECO Athletics - Triple Jump','#cf783a',mark(white,'M0 18Q2 5 6 16Q9 0 12 14Q17 -7 20 7')],
  ['Mod Jogeir Chiptropolis','Chiptropolis','#426aa4',path(white,'M0 18V9H5V18ZM7 18V2H12V18ZM15 18V6H20V18Z')],
  ['Mod Jogeir Guitar Slinger','Guitar Slinger','#426aa4',dot('#ffd369',6,14,6)+line('#ffd369',4,'M7 13L18 2')+dot(night,6,14,2)],
  ['Mod Jogeir Key','Keys to Imagination','#426aa4',dot(white,6,6,6)+dot('#553b99',6,6,3)+mark(white,'M10 10L19 19 19 14')],
  ['Mod Jogeir Poushki','Poushki','#426aa4',staff(white)],
  ['Mod Jogeir Touchin The Chip',"Touchin' the Chip",'#426aa4',grid],
  ['Mod PM Second Reality','Second Reality','#833db1',globe],
  ['Mod PM Starshine','Starshine','#833db1',star('#ffe777')],
  ['Mod PM Turbulence','Turbulence','#833db1',mark(white,'M0 3H20M3 8H17M6 13H14M9 18H12')],
  ['Mod Roz roz Breakdown','Breakdown','#5640ad',path('#ffe8ae','M11 0 2 12H9L6 21 19 7H12L16 0Z')],
  ['Mod Roz roz Fluctuations','Fluctuations','#5640ad',mark(white,'M0 11H4L7 1 12 19 16 11H20')],
  ['Mod Roz roz Lonelies','Lonelies','#5640ad',dot(white,10,10,9)+dot('#354887',15,6,8)],
  ['Amiga Boing Ball','Amiga Boing Ball','#cf783a',dot(white,10,10,9)+path('#ba4737','M3 4H10V10H3ZM10 10H17V16H10Z'),'Cartridge Boing Ball'],
  ['Mod Roz roz Angerkoski','Angerkoski','#5640ad',wave,'Cartridge Angerkoski'],
  ['Multima XI','Multima XI','#cf783a',mark(white,'M1 2 19 18M19 2 1 18')],
  ['Last Bastions','PECO - Rising Tide','#346790',dot('#e56a52',8,5,4)+wave,'Last Bastions','Cartridge Rising Tide'],
  ['Mosetris','Rising Tides','#346790',dot('#ffb966',11,5,5)+wave,'Cartridge Rising Tides'],
  ['Mod Test 1','Test arps','#813da3',mark(white,'M1 7V13M7 2V18M13 4V16M19 8V12')],
  ['Mod Mix Tape','Mixtape','#65549a',staff('#ffc95d'),'Cartridge Mixtape'],
  ['Mod Xmas Silent Night','Silent night','#b7302b',star(white)],
  ['Mod Xmas Sleigh Ride','Sleigh Ride','#b7302b',staff(white)]
 ];
 for(const [id,label,color,glyph,...aliases] of carts){
  const frame=id.startsWith('Mod Xmas')?'#236242':id.startsWith('Mod ')?color:'#181e2a';
  add(['Cartridge '+id,label,...aliases],sleeve(color,glyph,frame));
 }
 add(['Cartridge Mod Manifest Chant','Cartridge Manifest Chant','The Manifest Chant'],sheet('#c5a67a','#624e33',staff(night)));
 add(["Best 90' Holiday Songs Vol.21","Weapon Attachment Cassette B"],tape('#a29b91'));
 add(['Pop Metal Vol.1','Weapon Attachment Cassette A'],tape('#b3bac6'));
 family('Cartridge',sleeve('#366277',staff(white)));
}

 // Modules
// Ship machinery, portable stores and mission hardware.
{
 const steel='#748597',edge='#b9c8d2',shade='#394957',ink='#111d28',ice='#edf4f5',
       sun='#f1b52c',red='#f54c29',blue='#5189d9',amber='#ff9244',green='#729784';
 const face=shape,wire=line,dot=disc;
 const at=(x,y,s,body)=>group('translate('+x+' '+y+') scale('+s+')',body);
 const oval=(x,y,w,h,c)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+w+'" ry="'+h+'" fill="'+c+'"/>';
 const unit=(name,body,...aliases)=>add(['Module '+name,...aliases],body);
 const base=face(shade,'M6 37 15 32H58V39L49 45H6Z')+wire(edge,'M6 37H49L58 32');
 const foot=wire(ink,'M18 35V41H24M46 35V41H40',5);
 const shine=face('#ffffff55','M16 12H22V37L16 36Z');
 const rim=wire('#ffffff88','M18 10H37',2.3);

 // Small SU cylinders, portable barrels and full tanks have distinct profiles.
 const tanks={Battery:blue,Diesel:sun,Petrol:red,Oxygen:'#d9dcda','Fresh Water':'#8fbfe0',
  Methane:green,CO2:'#9198b4',Oil:'#687078','Salt Water':'#38c7c0'};
 function small(c){
  return face(ink,'M24 2H40V7L44 11V42Q32 48 20 42V11L24 7Z')+
   face(c,'M20 11H44V41Q32 45 20 41Z')+
   face('#0c111b44','M36 12H44V41L36 43Z')+wire('#ffffff66','M23 14V38',2)+
   face(edge,'M20 11 24 6H40L44 11Z')+oval(32,5,9,3,shade)+oval(32,4,7,2,c)+oval(32,4,4,1.6,ink)+
   face(ink,'M21 17 30 18V28L21 27Z')+wire(ice,'M22 16 30 17M33 36H39',1.3)+dot(38,30,1.6,sun);
 }
 for(const name of ['Battery','Diesel','Petrol','Oxygen','Fresh Water','Methane']){
  const title='Small '+name+(name==='Battery'?'':' Container');
  add(['SU Module '+name+' Small',title],small(tanks[name]));
 }
 function drum(c,band=ink){
  return face(ink,'M14 14Q14 4 32 4T50 14V38Q50 45 32 45T14 38Z')+
   face(c,'M14 14Q14 6 32 6T50 14V36Q50 42 32 42T14 36Z')+shine+
   face('#111a2d44','M38 7Q50 8 50 14V37L38 42Z')+
   wire(band,'M15 15Q32 20 49 15M15 34Q32 39 49 34',3)+oval(32,8,13,4,shade)+
   oval(32,6,8,3,edge)+oval(32,5,5,2,ink)+face(ink,'M20 20 25 21V32L20 31Z')+dot(41,30,2,shade);
 }
 const port=(x,y,c)=>dot(x,y,6,steel)+dot(x,y,4.5,ink)+dot(x,y,2.4,c);
 const upright=c=>face(ink,'M19 5Q31-1 45 5V43Q32 49 19 43Z')+
  face(c,'M19 8H45V40Q32 44 19 40Z')+face('#18243d55','M37 8H45V40L37 42Z')+
  wire('#ffffff77','M22 11V36',2.5)+oval(32,7,13,4,steel)+oval(32,6,9,3,edge)+oval(32,5,6,2,ink)+
  face(shade,'M27 12H31V31H27Z')+port(26,37,edge);
 unit('Large O2 Tank',upright(tanks.Oxygen),'Oxygen Tank');
 unit('Medium Battery',upright(blue),'Medium Battery');
 unit('Large Battery',upright('#6aaff5')+wire(shade,'M20 11H44M20 34H44',3),'Bulk Battery');
 unit('Large Methane Tank',upright(green)+dot(32,11,11,green)+wire(ice,'M26 4 23 8'),'Methane Tank');
 unit('Large Oil Tank',drum(tanks.Oil,red),'Oil Tank');
 unit('Portal Battery',upright('#465a99')+wire(sun,'M29 21V29'), 'Module Portal Battery Testing');
 for(const [name,c] of Object.entries(tanks)){
  const id=name==='Battery'?name:(name==='Fresh Water'?'Water':name==='Oxygen'?'O2':name)+' Tank';
  unit('Portable '+id,drum(c,name==='Oil'?red:name==='CO2'?'#b0c359':ink),name+' Barrel');
 }
 const cylinder=(c,bands=2)=>foot+face(c,'M15 8H50Q62 8 62 23T50 38H15Z')+
  face('#131f3355','M21 27H62Q61 38 50 38H15Z')+wire('#ffffff99','M15 12H55',2.5)+
  repeat(bands,i=>group('translate('+(25+i*25/(bands-1))+' 0)',wire(ink,'M0 8Q10 21 0 38',4)))+
  oval(15,23,13,15,c)+oval(13,24,9,11,'#0002')+port(11,25,edge);
 const slant=body=>group('rotate(-12 32 24)',body);
 for(const [name,c] of [['Diesel',sun],['Petrol','#ff6129'],['Water','#b1d5e7'],['Salt Water','#80c9bf']]){
  unit('Large '+name+' Tank',slant(cylinder(c)),name+' Tank');
  if(name==='Petrol'||name==='Diesel')unit('Extra Large '+name+' Tank',slant(cylinder(c,3)),'Bulk '+name+' Tank');
 }
 unit('Large Petrol Reserve',slant(cylinder('#ff6129')));
 const sphere=dot(32,24,19,steel)+dot(29,21,14,edge)+dot(24,17,6,ice)+
  wire(shade,'M14 25Q31 34 50 25',3)+port(28,33,'#bb8acf')+oval(32,7,11,4,shade);
 unit('CO2 Tank Small',foot+sphere,'CO2 Tank');
 unit('CO2 Tank Large',foot+at(9,14,.72,sphere)+at(9,-3,.72,sphere),'CO2 Reactor Tank');

 // Blue electric blocks and yellow or orange combustion cylinders.
 function block(c,side,top=edge){
  return face(c,'M10 10 33 3 55 10V38L33 45 10 38Z')+
   face(side,'M33 17 55 10V38L33 45Z')+face(top,'M10 10 33 3 55 10 33 17Z')+
   wire('#ffffff88','M11 11 32 18 54 11M32 18V43',1.5);
 }
 const vents=wire(ink,'M15 20 27 24M15 25 27 29M15 30 27 34M38 24 50 20M38 29 50 25M38 34 50 30',3);
 for(const [i,variant] of ['',' Booster',' Super Booster',' Eco',' Cheat Booster'].entries()){
  const trim=i===2?sun:i===3?'#9bd8ac':i===4?edge:steel;
  const cube=block('#6ca4e1','#2451a2','#96c3f5')+oval(32,10,11,4,trim)+wire(ink,'M26 10H38',2)+
   (i?vents+wire(trim,'M14 17 29 22M36 22 51 17',2.5):wire(blue,'M14 18V34L27 38',2));
  add(['Electric Engine Cylinder'+variant,...(i===0?['Basic Electric Engine Cylinder']:[])],cube);
  for(const [name,c] of [['Petrol','#ff571b'],['Diesel',sun]]){
   const body=face(ink,'M17 11H47V35L38 40V45H26V40L17 35Z')+
    face(c,'M17 9H47V33Q31 41 17 33Z')+oval(32,9,15,6,c)+oval(32,8,10,3,trim)+
    face('#0003','M36 14 47 9V34L36 37Z')+wire(ink,'M18 14Q32 19 46 14',i?4:2)+
    wire('#ffffff77','M21 10V31',2)+(i?wire(shade,'M22 22V32M42 22V32',6)+wire(trim,'M19 20H25M39 20H45',3):'');
   add([name+' Engine Cylinder'+variant,...(i===4&&name==='Petrol'?['Petrol Cheat Booster']:[])],body);
  }
 }


 // Fabrication and onboard plant. Reserve the generic unit for unknown IDs.
 const casing=(c,front)=>foot+face(shade,'M5 13 16 6H58V33L47 40H5Z')+
  face(c,'M5 13H47V40H5Z')+face(edge,'M5 13 16 6H58L47 13Z')+
  wire(ink,'M51 18 55 15M51 25 55 22M51 32 55 29',2.5)+front;
 const grill=face(ink,'M10 18H42V35H10Z')+wire(steel,'M14 22H38M14 27H38M14 32H38',2);
 const turbine=c=>foot+drum('#576a84',c)+wire(c,'M18 9H46',3)+port(27,25,c)+
  wire(edge,'M46 26H54V8H43',3);
 const tower=(c,t)=>base+at(3,-1,.91,upright(c))+wire(t,'M20 10H44M20 34H44',3)+
  wire(shade,'M17 28H10V37M42 18H50V30',4)+dot(48,18,3,t);
 const dieselRefinery=tower('#415367',sun)+wire(ink,'M31 14V34',7)+port(24,21,sun);
 unit('Diesel Generator',dieselRefinery,'Diesel Refinery');
 unit('Water Purifier',dieselRefinery+wire(edge,'M42 34H56',4),'Water Purifier');
 unit('Distillation Tower',tower(edge,'#ce6840'),'Distillation Tower');
 unit('Heater',tower(edge,sun),'Steam Heater');
 unit('Methane Extractor',tower(green,sun),'FLO MX-5 Sub-Ice Extractor');
 unit('Boiler',turbine(sun),'FLO BH-60 Boiler','Module Steam Turbine');
 unit('Boiler Large',turbine(sun)+wire(ink,'M34 12V36',3));
 unit('Boat Stabilizer',base+at(3,1,.92,slant(cylinder(red)))+wire(edge,'M25 14 38 11M26 19 39 16M27 24 40 21',3),'Hull Stabilizer Mk.I');
 const power=(c,ports)=>casing(c,wire(shade,'M27 14V39',5)+port(16,26,edge)+
  (ports?port(38,26,ink):wire(ink,'M33 22H42M33 29H42',3)));
 unit('Electric Generator',power(red,false),'Large Electric Generator');
 unit('Electric Generator Multi Fuel',power(red,true),'ONi Gigagen');
 unit('Electric Generator Oxy Fuel',power('#ff6950',true),'Petagen');
 unit('Portable Electric Generator',casing('#ff632e',grill+port(21,26,steel)),'Portable Electric Generator');
 unit('O2 Generator',slant(cylinder(sun))+port(36,27,red),'Sabatier Reactor');
 unit('Portable O2 Generator',at(2,2,.91,slant(cylinder(shade)))+wire(sun,'M20 15 25 35',7)+wire(red,'M28 14 33 33',4),'Portable Oxygen Extractor');
 const hopper=face(edge,'M18 4H46L37 17V22H27V17Z')+oval(32,5,15,4,ice)+oval(32,5,10,2,steel);
 unit('Portable Petrol Generator',at(8,12,.75,casing(shade,wire(red,'M8 29H45',6)+port(19,28,ink)))+hopper,'Portable Petrol Refinery');
 unit('Petrol Generator',casing(red,grill));
 const furnace=(c,trim)=>block(c,shade)+face(ink,'M15 18 28 22V36L15 32Z')+
  wire(trim,'M17 22 26 25M17 26 26 29M17 30 26 33')+wire(trim,'M12 13 32 19 54 13M32 19V42',3);
 unit('Heater Large',furnace(edge,amber),'FLO TH-30 Area Heater');
 unit('Heater Medium',furnace(steel,amber),'FLO TH-15 Room Heater');
 unit('Heater Electric',furnace(steel,'#99d6ff'),'FLO EH-15 Electric Heater');
 unit('Heater Small',casing(amber,grill),'FLO TH-5 Local Heater');
 unit('Cooler',furnace(shade,amber),'FLO TC-15 Room Cooler');
 const waterColumn=dot(32,31,14,'#478db1')+wire('#aec6cf','M24 16V4H40V16',3)+
  face('#5783a7aa','M24 4H40V20H24Z')+oval(32,4,9,2,shade)+dot(25,27,2,red)+port(31,37,steel);
 unit('Dehumidifier',waterColumn,'Dehumidifier');
 unit('Conveyor Belt',waterColumn+port(43,33,edge),'Conveyor Belt','Module Conveyor Junction','Conveyor Junction');
 const bed=face('#8e6849','M4 24 39 11 61 21 26 34Z')+wire('#d9a274','M12 24 38 15M22 27 48 18M27 30 52 22');
 add(['Eden Farming Bed Small'],bed);
 add(['Farming Bed','Farming Bed V2','Elysium Bed','Elysium Bed Atmos'],bed+
  face('#758559','M4 24 26 34 61 21V32L26 45 4 35Z')+wire(edge,'M4 24 26 34 61 21M4 24 39 11 61 21',3)+port(15,35,steel));
 const processor=(c,door)=>base+face(c,'M12 9 22 3H57V17L48 23V34H9V24Z')+
  face(shade,'M44 10 57 3V17L48 23V34H44Z')+wire(ink,'M19 8 24 5H49',3)+
  face(door,'M16 12H40V29H10Z')+wire(steel,'M13 31H40')+dot(44,25,2,sun);
 unit('Compost',processor('#9baf5b',ink),'Soilforge');
 unit('Compost Mark2',processor(ice,ink),'Soilforge Prime');
 unit('Fabricator',processor(ice,shade),'Fabricator');
 unit('Food Processor',processor('#80a94b','#53632f'),'Food Processor');
 unit('Recycler',processor(steel,shade)+wire(edge,'M17 14 13 27M25 14 21 27M33 14 29 27',3),'Recycler');
 unit('Ground Recycler',casing(steel,grill+wire(edge,'M12 26H39',4)));
 unit('Dumpster',casing('#7498b2',grill)+wire(shade,'M42 13V3H58V12',5),'Recovery Grinder');
 const display=face(edge,'M10 4H51L45 25H4Z')+face(ink,'M13 7H47L43 22H8Z')+wire(ice,'M13 5H47');
 unit('Sonar',base+face('#917e54','M17 8H52V39H16Z')+display+port(26,32,blue));
 unit('Grid Scan',base+wire(steel,'M12 39 23 14H43L50 39',4)+display,'PECO Grid Scan 2000');
 unit('Fill Station',base+face(steel,'M20 4H44V36H20Z')+face(ink,'M24 12H40V26H24Z')+wire(edge,'M24 8H40')+dot(27,30,2,red),'Fill Station');
 unit('Harpoon',at(3,5,.85,base)+wire(amber,'M16 38 21 12 40 17',7)+dot(21,12,6,sun)+dot(21,12,3,shade)+
  wire(edge,'M39 16 54 18 60 23M40 19 48 26 56 26',4)+dot(40,17,5,shade),'Surface Retrieval Arm');
 unit('Winch',wire('#c79b63','M9 19V9H53V19',3)+at(3,1,.94,cylinder('#cfa366'))+wire(steel,'M26 12V34M31 12V34M36 12V34M41 12V34',4),'Winch');
 unit('Oil Pump',base+at(3,-2,.9,cylinder('#537697'))+port(16,21,blue)+wire(edge,'M25 10 37 5 49 17',3),'Oil Pump');

 const panel=face('#173e76','M12 3H59L51 23H4Z')+
  wire('#6baeff','M24 4 16 22M35 4 27 22M47 4 39 22M9 13H54')+
  wire(edge,'M12 3H59L51 23H4Z')+face('#9cd3ff','M13 5H21L12 12H10Z');
 const pole=oval(32,43,10,3,steel)+wire(shade,'M32 12V42',5)+wire(edge,'M31 20V39');
 unit('Ground Solar Panel',group('rotate(-20 32 24)',at(0,9,1,panel))+port(32,36,steel),'LumiLite');
 unit('Boat Solar Panel',group('rotate(35 32 24)',at(0,9,1,panel))+port(47,32,steel));
 unit('Pole Solar Panel',pole+panel,'LumiMid');
 unit('Pole Solar Paneltier3',pole+at(0,18,.82,panel)+at(10,0,.82,panel),'LumiMax');
 for(const [i,suffix] of ['',' Medium',' Small'].entries()){
  const rotor=wire(edge,'M23 3H41M23 23H41M32 2V23',2)+
   wire(steel,'M23 4Q24 12 41 22M41 4Q40 12 23 22',3)+dot(32,23,2,sun);
  unit('Wind Turbine'+suffix,pole+at(-i*3,0,1+i*.1,rotor),['Typhoon','Cyclone','Whisper'][i]);
 }
 unit('Forklift',face(shade,'M3 22H39V38H3Z')+face(sun,'M4 23H18L24 29H37V37H4Z')+
  wire(amber,'M10 23 13 7H30L34 26',3)+wire(edge,'M41 4V36H60M46 8V32H56',3)+
  dot(12,38,7,ink)+dot(12,38,3,steel)+dot(33,37,8,ink)+dot(33,37,4,steel),'Donk-Lift 3200');
 const blueBarrel=drum('#5276ae')+wire(sun,'M21 25H27',3);
 unit('Amphibious',blueBarrel,'Module Barge','Module Lightning Rod');
 unit('Jet Ski',face(red,'M3 28H15L25 15H41L62 34L48 40H13Z')+wire(ink,'M20 18H38L49 8H42',5)+wire(ice,'M6 32 23 36H50L59 33',3),'CS-17 Courier Skimmer');
 unit('Gyro Copter',wire(steel,'M6 8H59M32 8V29M6 43 21 32 49 42',3)+wire(sun,'M11 36 30 22 52 30',7)+dot(27,27,7,ink),'Salvage Gyro');
 unit('Drone Charger',base+oval(32,28,27,10,blue)+oval(32,27,16,7,steel)+oval(32,26,10,4,ink),'Drone Charge Pad');
 unit('Player Portal',wire(steel,'M10 43H54V9L49 4H15L10 9Z',5)+wire(ice,'M11 39V11L16 5H48L53 11V39')+wire(blue,'M16 6H23M41 6H48',4),'Module Player Portal World Only','Local Transfer Gate','Calibration Gate');
 add(['Boat Extension Heli Pad','Boat Extension Gyro Deck'],face('#679280','M10 2H54V46H10Z',edge,1.5)+
  dot(32,24,17,'none',sun,2)+wire(ice,'M25 14V34M39 14V34M25 24H39',3));
 add(['Camera Drone','Photo Drone','Photodrone Plus','Prop Photodrone Plus','Photodrone Longwatch Body'],dot(32,24,18,edge)+dot(29,21,13,ice)+wire(shade,'M16 16 7 10M47 32 56 38',6)+dot(24,26,10,ink)+dot(24,26,5,'#6ce7ff'));
 add(['NPC Roller Boi Proc Walk Mini','FELIS Unit'],wire(steel,'M15 39 9 25H55L49 39',6)+dot(32,23,17,shade)+dot(25,22,3,blue)+dot(39,22,3,blue));
 add(['NPC Teddy','Teddy Companion'],dot(32,32,10,'#9e5b38')+wire('#d29161','M24 30 19 37M40 30 45 37M27 38V44M37 38V44',6)+
  dot(21,8,6,'#945231')+dot(43,8,6,'#945231')+dot(32,15,13,'#d29760')+dot(27,14,2,ink)+dot(37,14,2,ink)+dot(32,20,5,'#ffe4c3')+dot(32,18,2,ink));
 add(['Prop Boom Box','Data Recovery Deck'],wire('#3c69b6','M20 13V4H44V13',4)+casing(edge,grill+dot(19,26,9,steel)+port(19,26,shade)+wire(blue,'M32 19H41',6)));
 add(['Rocket Capsule','Rocket Payload Module'],face(steel,'M18 42Q18 11 32 2Q46 11 46 42Z')+oval(32,42,14,3,shade)+wire(edge,'M25 16V37',3)+dot(39,25,2,ink));
 add(['Teddy Beacon','Safe Point Marker'],oval(32,39,22,7,edge)+wire(amber,'M24 37 32 12 39 37',6)+dot(32,10,8,amber)+dot(32,10,4,shade));
 // This record's picture is a work light despite its internal name.
 add(['Ladder'],wire(steel,'M32 14V31L16 44M32 31 48 44',4)+face(ink,'M18 4H46V20H18Z',steel,2)+dot(26,12,4,ice)+dot(38,12,4,ice));

 // Plug-in enhancements use compact, latched metal cases.
 const casework=(c,s,body)=>face(c,'M15 8 30 3 49 7V40L34 45 15 41Z')+
  face(s,'M34 12 49 7V40L34 45Z')+face('#ffffff55','M15 8 30 3 49 7 34 12Z')+
  wire(ink,'M16 12 33 16 48 11M16 38 33 41 48 36')+wire(edge,'M17 9V40M33 13V43M47 10V38')+body;
 const tag=face(ink,'M18 16 31 19V26L18 24Z')+wire(ice,'M21 19V22M25 20V23M28 20V23',1);
 const grille=wire(ink,'M37 18 44 16M37 24 44 22M37 30 44 28',3);
 const rails=wire(steel,'M20 13V40M28 15V41',2);
 for(const [name,c,s,mark] of [
  ['Conservation Coil','#96c9f7','#31598e',tag],
  ['Efficiency Matrix',edge,shade,tag],
  ['Resource Optimizer',edge,steel,tag+grille+wire('#a67147','M21 28V34M27 29V35',4)],
  ['Voltage Minimizer','#c79163','#914d29',tag],
  ['Quantum Duplicator',steel,'#197928',rails+tag+wire('#86ff87','M37 10 43 8',3)+wire(edge,'M19 31 30 33',4)],
  ['Entanglement Lens',steel,'#297d40',rails+dot(25,26,8,sun)+dot(25,26,6,ice)],
  ['Flash Array',edge,shade,tag+wire(red,'M16 32 33 35 48 30',3)],
  ['Pulse Timing Regulator',edge,shade,tag+grille]
 ])unit('Enhancer '+name,casework(c,s,mark),name);
 unit('Sonar Upgrade V1',casework('#bbae98','#857d6a',grille+rails),'Deep Scan-500 Add-On');
 const freight=block(edge,steel,ice)+face(ink,'M14 17 29 22V34L14 30Z')+dot(31,10,2,red);
 unit('Item Filter',at(5,12,.83,freight)+at(15,-2,.51,upright(edge)),'DataFreight Filter');
 unit('Item Request',pole+at(8,0,.73,freight),'DataFreight Requester');
 unit('Item Stock Controller',pole+at(13,0,.59,freight)+dot(26,15,3,red),'DataFreight Stock Controller');
 unit('Vacuum',at(2,2,.97,freight)+wire(ink,'M40 28 55 36',8),'DataFreight Converter');

 // Control boxes share a silver housing. Pins and face markings identify them.
 const control=(symbol='',left=null,right=null,top='#d3d5d6')=>
  face(steel,'M7 15 32 2 57 15V33L32 46 7 33Z')+face(shade,'M32 28 57 15V33L32 46Z')+
  face(top,'M7 15 32 2 57 15 32 28Z',edge,2)+wire(edge,'M8 16V32L32 45V29M56 16V32',2)+
  (left?port(18,30,left):'')+(right?port(46,30,right):'')+symbol;
 const sig=d=>wire(shade,d,2.4);
 const gates=sig('M24 10 40 20M24 20 40 10M22 15a10 6 0 1 0 20 0a10 6 0 1 0-20 0');
 for(const [kind,c] of [['Electricity','#2263c5'],['Gas',steel],['Fuel','#cd432e'],['Water','#8cc7e8']]){
  const label=kind==='Electricity'?'Electric':kind;
  unit('Gate '+kind,control(gates,blue,c),label+' transistor');
  unit('Valve '+kind,control(gates,shade,c),label+' signal valve');
 }
 unit('Actuator Electricity',control('',blue,null,steel),'Electric actuator');
 unit('Actuator Signal',control(sig('M25 15H39M28 12V18'),shade),'Signal actuator');
 unit('Logic Gate Electricity',control(gates,blue,blue)+port(30,36,blue),'Electric logic gate');
 unit('Data Port',face(steel,'M6 26 32 10 58 26 32 42Z',edge,2)+oval(32,25,14,9,ink)+sig('M25 27 32 20 39 27'),'Data port');
 for(const [name,d,title] of [
  ['Depth Sensor','M23 10V19M20 13 23 10 26 13M29 12H41M29 16H38M29 20H35','Depth sounder'],
  ['Heading Sensor','M21 15a11 6 0 1 0 22 0a11 6 0 1 0-22 0M29 17 37 12','Heading sensor'],
  ['Item Stock Sensor','M23 15 32 10 41 15 32 20Z','Stock sensor'],
  ['Light Sensor','M30 15H34M32 8V10M32 20V22M21 15H25M39 15H43M24 10 26 12M38 18 40 20','Light sensor'],
  ['Proximity Sensor','M22 19Q25 7 43 10M27 20Q29 12 40 14M32 20Q34 17 38 18','Proximity sensor'],
  ['Thermometer','M24 19 40 10M23 17 28 20','Thermometer'],
  ['Wind Sensor','M20 15H38Q44 15 40 11M26 11H33M27 19H38','Wind and wave sensor'],
  ['Signal Filter','M23 10 41 13 32 16 28 21Z','Signal filter'],
  ['Signal Sequencer','M32 8 28 12 36 15 29 18 34 22','Signal sequencer'],
  ['Signal Timer','M22 15a10 6 0 1 0 20 0a10 6 0 1 0-20 0M32 11V15H37','Signal timer'],
  ['Signal Chip L','M24 11 39 14 36 19 21 16Z','Signal chip L'],
  ['Signal Chip S','M26 12 37 14 35 18 24 16Z','Signal chip S'],
  ['Signal Processor','M24 10 40 20M24 20 40 10','Signal processor']
 ])unit(name,control(sig(d),name.startsWith('Signal')?ink:null),title);
 unit('Signal Switch',control(wire(sun,'M32 17 24 7',4),null,null,shade),'Signal switch','Anna Reconstruction Unit Switch','Anna Reconstruction Unit');
 unit('Signal Display',control('',null,null,'#05080a'),'Signal display');
 unit('Signal Color Display',control('',null,null,'#131922'),'Color display');
 unit('Signal Number Display',control('',null,null,'#475769'),'Number display');

 // Quest capsules and triodes use separate bands, including scannable forms.
 const capsule=(c,glass)=>face(ink,'M22 11Q22 3 32 3T42 11V37L36 45H28L22 37Z')+
  face(glass,'M22 10H42V35H22Z')+oval(32,9,10,6,steel)+oval(29,7,5,3,edge)+
  wire('#ffffff77','M25 13V31',2)+wire(c,'M23 31Q32 35 41 31',4)+wire(steel,'M26 39H38');
 for(const [name,c] of [['Adaptability','#a2f3cf'],['Communication','#b7e8ff'],['Creativity','#f794d8'],
  ['Empathy','#ffcb85'],['Leadership','#cea4fb'],['Wisdom',ice]]){
  add([name+' Module','Prop '+name+' Module Scannable'],capsule(c,'#4d4a36'));
 }
 add(['Continuity Token','Prop Continuity Token Scannable'],face('#b1855e','M21 6 30 2 43 5V42L33 46 21 42Z')+
  face('#75492a','M33 10 43 5V42L33 46Z')+repeat(3,i=>group('translate(0 '+i*9+')',wire(ink,'M22 13 33 17 42 13'))));
 for(const [i,id] of [336,437,268,108].entries()){
  const c=['#5fce79','#ebd660','#ed6044','#679de9'][i];
  add(['Power Triode '+id,'Prop Nixie Tube Var '+('ABCD'[i])],
   group('translate(32 0) scale(1.38 1) translate(-32 0)',capsule(c,'#687581')));
 }
 family('SU Module',small(tanks.Battery));
 family('Module',block(steel,shade)+vents);
}


 // Salvage
// Salvage, furnishings and machinery. Numbered wrecks use their model family.
{
 const ink='#112434',deep='#2c475d',steel='#607f96',silver='#abc4d2',light='#deeff0';
 const amber='#ffad4a',rust='#af5e36',sea='#43d6ca',red='#fa6650',blue='#4bb3ff';
 const path=(fill,d,edge='')=>`<path fill="${fill}"${edge?' stroke="'+edge+'"':''} d="${d}"/>`;
 const line=(color,w,d)=>`<path stroke="${color}" stroke-width="${w}" stroke-linecap="round" d="${d}"/>`;
 const oval=(cx,cy,rx,ry,fill,edge=ink)=>`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${edge}"/>`;
 const group=(transform,body)=>`<g transform="${transform}">${body}</g>`;
 const small=(s,body)=>group(`translate(${32*(1-s)} ${24*(1-s)}) scale(${s})`,body);

 const wheel=x=>oval(x,34,8,8,ink,silver)+oval(x,34,3.5,3.5,silver);
 add(['Car'],path('#528aa0','M4 32V23L14 19 24 8H43L50 20 60 23V34H4Z',silver)+
  path(ink,'M18 20 25 11H32V20ZM35 11H42L47 20H35Z')+
  line(light,2,'M6 24H53M26 28H30')+line(amber,4,'M56 26H59')+wheel(16)+wheel(48));
 add(['Car Door'],path(steel,'M10 41V17L23 5H50L53 22V40Z',silver)+
  path(ink,'M14 19 25 8H46L48 19Z')+path('#43778d','M25 9H41L27 18H16Z')+
  line(light,2,'M12 22H51M39 27H46')+line(deep,4,'M15 36H48'));
 const tire=oval(36,23,18,20,deep,silver)+oval(28,25,18,20,ink,steel)+
  oval(28,25,10,12,steel,silver)+oval(27,25,7,9,ink)+
  line(silver,2,'M36 7 43 6M43 13 50 11M46 21 53 19M46 29 53 27M43 36 50 34');
 add(['Tire A','Rubber Tire','Prop Tire Large'],tire);
 add(['Tire B'],group('rotate(32 32 24)',tire+oval(27,25,4,6,rust,amber)));

 const chest=(trim,size)=>small(size,path(deep,'M5 13 45 13 59 6V37L45 44H5Z',silver)+
  path(steel,'M5 13H45V44H5Z')+path(silver,'M5 13 19 6H59L45 13Z')+
  line(ink,3,'M6 23H45L58 16M12 30V38M18 30V38M32 30V38M38 30V38')+
  path(trim,'M6 16H44V20H6ZM20 21H30V29H20Z')+line(light,2,'M24 24H26'));
 const locker=path(deep,'M5 14 46 14 59 7V37L46 44H5Z',silver)+
   path('#f3f2e9','M5 14 20 6H59L46 14V42H5Z',ink)+
   path(silver,'M6 15H45V23H6Z')+line(ink,3,'M6 23H45L58 16M8 15V19M43 15V19M8 36V41M43 36V41')+
   path('#34424c','M21 19H31V29H21Z')+line(light,2,'M24 23H28M50 28V35M55 25V32');
 const aliases={Small:['Durapack','Inventory Container Small','Rocket Reward Box'],Medium:['StorTite'],Large:['FortiHold']};
 for(const [size,scale] of [['Small',.75],['Medium',.88],['Large',1]]){
  add(['Player Box '+size,...aliases[size]],small(scale,locker));
  if(size!=='Medium')add(['Crate '+size],chest(amber,scale));
 }
 const panel=path(steel,'M5 21 35 6 59 14V29L28 43 5 35Z',silver)+path(silver,'M5 21 35 6 59 14 28 28Z')+
  path(deep,'M28 28 59 14V29L28 43Z')+line(light,1.5,'M7 22 28 28 58 15');
 add(['Trash Metal Box 01'],panel+oval(21,19,5,3,ink)+oval(35,14,5,3,ink));
 add(['Trash Metal Box 02'],panel+oval(43,29,8,6,ink,silver));
 const carton=path('#bc824b','M9 14 32 4 55 14V36L32 45 9 35Z',ink)+
  path('#f0bc77','M9 14 32 4 55 14 32 24Z')+path('#875132','M32 24 55 14V36L32 45Z')+
  path('#f2dea8','M18 10 24 7 46 18V26L40 28V20Z')+line(ink,1.5,'M13 31 21 35');
 family('Trash Cardboard Box',carton);
 add(['Shipping Box','Holiday Gift','Holiday Gift Found'],carton);
 add(['Calibration Room Reward 01','Calibration Cube'],path(silver,'M11 13 32 3 53 13V35L32 45 11 35Z',light)+
  path(steel,'M32 22 53 13V35L32 45Z')+line(deep,3,'M12 14 32 23 52 14M32 23V43')+line(light,3,'M17 21V29'));
 add(['Calibration Cube A','Cube'],path(steel,'M13 5H51V43H13Z',light)+
  path(silver,'M13 5H25V11H39V5H51V18H45V30H51V43H39V37H25V43H13V30H19V18H13Z',deep)+oval(32,24,9,9,deep,light));
 const screen=(color,broken)=>path(steel,'M27 29H37V39L46 41V44H18V41L27 39Z',silver)+
  path(deep,'M5 5H59V35H5Z',silver)+path('#0a303d','M9 9H55V30H9Z')+
  line(color,2,'M13 14H32M13 19H22M13 24H29M48 32H52')+
  (broken?line(light,1.6,'M28 6 37 15 32 21 42 24 47 33M37 15 48 10M32 21 26 29'):
   path(sea,'M36 26V21H39V26ZM42 26V17H45V26ZM48 26V13H51V26Z'));
 add(['Scoreboard'],screen(sea,false));
 add(['Prop Broken Display','Display Broken A','Display Broken New','Display Broken B','Broken Display'],screen(red,true));
 add(['Scifi 01','LCD Monitor'],path(ink,'M5 6Q32 11 59 6V33Q32 38 5 33Z',silver)+
  line(steel,4,'M32 36V41M20 43H44')+line(deep,2,'M12 12 8 20M18 12 10 27'));
 const monitor=path(steel,'M6 10 17 4H47L58 13V32L45 41H6Z',silver)+
  path(silver,'M6 10H45V41H6Z',light)+path(ink,'M10 14H41V34H10Z')+line(deep,2,'M49 15V23M53 16V23M13 37H24');
 add(['Monitor','Tech 04'],monitor);
 add(['Old Monitor','Tech 11'],monitor+line(light,2,'M33 14 27 20 31 25 21 29'));
 add(['Computer','Tech 05'],path(steel,'M15 9 26 3H49V39L38 45H15Z',silver)+
  path('#dbd8c7','M15 9H38V45H15Z')+line(deep,3,'M19 14H34M19 20H34M19 36H34M19 40H34')+oval(30,28,3,3,steel));
 add(['Tech 12'],group('translate(9 -1) scale(.78)',monitor)+
  path('#dbd8c7','M9 32H50L57 43H3Z',silver)+line(deep,2,'M12 36H48M9 39H50'));
 const cylinder=path(silver,'M16 13H48V39Q32 48 16 39Z',light)+oval(32,13,16,5,steel,silver)+
  path(deep,'M37 18 48 14V39L37 43Z')+line(light,3,'M21 19V38')+line(ink,3,'M16 23Q32 29 48 23M16 33Q32 39 48 33');
 add(['Gas Boiler Part'],cylinder+path(steel,'M25 4H39V13H25Z',light)+line(ink,2,'M25 7H39M25 11H39M33 18V40M39 18V40'));
 add(['Lazarus Tech 1','Aged Lazarus Vial'],group('translate(11 0) scale(.64 1)',cylinder)+path('#888475','M24 3H40V11H24Z',silver));
 add(['Lazarus Tech 2','Aged Lazarus Cylinder'],small(.91,cylinder));
 add(['Lazarus Tech 3','Aged Lazarus Seed Container'],cylinder+oval(32,9,14,6,light)+line(steel,2,'M26 19V40M31 19V41M36 19V40'));
 add(['Lazarus Tech 4','Empty Human Seed Container'],path(steel,'M10 10 24 4H54V36L42 44H10Z',light)+path(silver,'M10 10H42V44H10Z')+
  oval(26,26,12,12,deep,steel)+oval(26,26,7,7,ink,silver)+oval(48,21,4,8,ink,silver));
 add(['Display Broken Small'],small(.8,screen(amber,true)));
 add(['Echo Horn','Horn Buildable'],path(steel,'M7 20H27L47 5V39L27 27H7Z',silver)+
  oval(48,22,10,18,ink,silver)+oval(46,22,5,9,deep,steel)+
  path(amber,'M15 18H23V30H15Z')+line(light,2,'M27 22 39 16')+line(silver,4,'M20 32V40M14 41H30'));
 add(['House Plant 01','Artificial Plant'],path('#258f73','M30 31Q9 30 8 12 27 12 30 31M30 31Q15 11 33 2 43 13 30 31M34 31Q37 10 57 9 56 29 34 31',sea)+
  line('#a4e59f',1.5,'M31 29 16 18M32 29 32 9M35 29 50 15')+
  path(rust,'M17 27H47L42 45H22Z',ink)+line('#f9b46c',5,'M18 29H46')+line('#dc8356',3,'M24 34 26 42'));
 add(['Lazarus Pod','Human Pod'],path(steel,'M13 37V12L21 3H43L51 12V37L43 45H21Z',silver)+
  oval(32,24,15,19,ink,light)+oval(32,24,12,16,'#196276',sea)+oval(32,18,5,6,'#85eddd')+
  path('#85eddd','M24 33Q24 24 32 24T40 33Q32 40 24 33')+line(light,2,'M22 18 26 12')+
  line(amber,3,'M14 22V28M50 22V28'));
 const tripod=line(steel,4,'M32 18V43M31 27 15 43M33 27 49 43')+line(light,1,'M31 20V41');
 const flood=(x,y)=>group('translate('+x+' '+y+')',path('#ebad33','M-12 0H12V16H-12Z',light)+
  path(ink,'M-10 2H10V14H-10Z')+path('#fff6cf','M-8 4H8V12H-8Z'));
 add(['Pole Light','Basic Standing Light','Floor Light'],tripod+flood(32,4));
 add(['Pole Light 2','Advanced Standing Light'],tripod+path(deep,'M10 4H54V22H10Z',silver)+line(light,5,'M15 9H49M15 17H49'));
 add(['Pole Light 3','360 Standing Light'],tripod+path(light,'M23 6Q32 0 41 6V22H23Z',silver)+line(deep,3,'M23 7H41M23 20H41'));
 add(['Pole Light 4','Double Standing Light'],tripod+line(steel,4,'M18 20H46')+flood(18,3)+flood(46,3));

 const barrel=(color,band)=>path(color,'M15 9H49V38Q32 48 15 38Z',silver)+
  path('#10243366','M36 12 48 9V38L36 42Z')+oval(32,9,17,5,silver,light)+
  oval(25,8,3,1.7,deep)+line(band,3,'M15 17Q32 24 49 17M15 30Q32 37 49 30')+
  line('#ffffff88',2,'M21 15V39');
 add(['Prop Barrel Metal','Metal Canister'],barrel(steel,light));
 add(['Prop Barrel Metal B','Metal Barrel'],barrel(ink,'#ffcd36'));
 add(['Prop Barrel Metal Rusty A','Prop Barrel Metal Rusty B','Rusty Barrel'],barrel(rust,amber));
 add(['Explosive Barrel'],barrel('#bc3734',ink));
 add(['Trash Trash18','Prop Bollard','Traffic Pole'],path(light,'M26 5H38V38H47V43H17V38H26Z',steel)+
  line('#f47731',5,'M28 13H36M28 24H36')+line(silver,1.5,'M36 6V38'));
 add(['Prop Bollard Slippery','Caution Sign'],path('#e5a51b','M20 5H43L55 43H42L31 15Z',amber)+
  path('#ffdb3e','M20 5H43L36 44H9Z',light)+line(ink,3,'M25 10H36M26 21 24 29M23 35V36'));
 add(['Prop Bollard Traffic'],path('#ff7735','M28 5H36L47 36H55L59 43H5L9 36H17Z',amber)+
  path(light,'M25 13H39L42 21H22ZM20 28H44L46 34H18Z')+line(rust,3,'M17 37H47'));
 const kettle=color=>line(silver,4,'M19 23Q17 4 32 4T45 23')+
  path(color,'M16 28 5 15H13L22 21 26 15H38Q53 24 47 39Q32 45 17 39Z',light)+
  path(deep,'M39 18Q51 26 46 38L38 40Q44 30 39 18')+line(light,2,'M22 29 25 23M22 37H36')+
  line(amber,4,'M25 15H39');
 add(['Prop Coffee Kettle','Coffee Kettle'],kettle('#bf7144'));
 add(['Prop Kettle','Kettle'],kettle(steel));
 const pan=(h,color)=>line(silver,5,'M38 26 59 10')+
  path(color,`M5 24H43V${h}Q24 ${h+10} 5 ${h}Z`,silver)+
  oval(24,24,19,9,ink,light)+oval(24,25,14,5,deep);
 add(['Prop Fryingpan','Frying Pan'],pan(29,steel));
 add(['Prop Pan','Pan'],pan(36,rust));
 add(['Prop Pot','Pot'],line(silver,4,'M6 23H58')+
  path(steel,'M13 17H51V37Q32 47 13 37Z',silver)+oval(32,17,19,6,silver,light)+
  line(ink,4,'M28 14V11H36V14')+line(light,3,'M20 25V36'));
 const pallet=wood=>path(deep,'M4 23 25 10 60 17V25L39 39 4 32Z',silver)+
  path(wood,'M4 23 25 10 60 17 39 31Z')+line(ink,2,'M13 25 33 12M22 27 42 14M31 29 51 16M9 28 18 30M26 32 35 34M44 32 55 25')+
  line(light,1,'M4 23 39 31 59 17');
 add(['Prop Forklift Pallet','Donk Pallet'],pallet('#efba70'));
 add(['Prop Plastic Pallet','Plastic Pallet'],pallet(steel));
 add(['Prop Plastic Pallet B'],pallet(silver));
 const beam=path(steel,'M4 24 45 3 59 7V10L54 13V22L59 24V27L18 46 4 42V39L9 37V29L4 27Z',silver)+
  path(silver,'M4 24 45 3 59 7 18 28Z')+path(deep,'M13 30 53 11V21L13 40Z')+
  line(light,1.5,'M5 25 18 28M14 40 54 21');
 add(['Prop Iron Beam Long','Iron Beam','Long Iron Beam'],beam);
 add(['Prop Iron Beam Medium'],small(.8,beam));
 family('Trash Metal Beam',beam);
 const pipe=color=>path(color,'M7 24 42 4Q58 1 59 20L21 43Z',silver)+
  path('#ffffff66','M11 23 44 5 50 7 17 26Z')+oval(15,33,10,12,steel,light)+oval(15,33,7,8,ink,silver);
 add(['Steel Tube A New','Broken Steel Tube'],pipe(silver));
 add(['Steel Tube B','Steel Tube','Prop Brass Pipe'],pipe(rust));
 const sleeve=scale=>group('translate(0 '+(24*(1-scale))+') scale(1 '+scale+')',
  path(steel,'M16 12 50 8Q65 18 53 33L16 41Z',silver)+path(silver,'M16 12 50 8 55 14 16 22Z')+
  oval(16,26,11,15,silver,light)+oval(16,26,8,12,deep)+line(light,1,'M25 15 49 11'));
 for(const [n,s] of [[1,.65],[2,1],[3,.48],[5,.85]])add(['Trash Metal Cylinder 0'+n],sleeve(s));
 add(['Trash Metal Cylinder 04'],oval(32,27,22,11,steel)+oval(32,22,22,11,silver,light)+oval(32,22,13,6,ink,steel));
 add(['Trash Metal Stack 02'],group('translate(0 6)',sleeve(.45))+group('translate(2 -5)',sleeve(.45)));
 const plate=y=>group('translate(0 '+y+')',path(steel,'M5 22 38 5 59 12V17L26 34 5 27Z',silver)+
  path(silver,'M5 22 38 5 59 12 26 29Z')+line(light,1.5,'M9 22 26 27 54 13'));
 family('Trash Metal Plate',plate(4));
 family('Trash Metal Stack',plate(11)+plate(5)+plate(-1));
 add(['Study Plate'],oval(32,26,25,13,steel)+oval(32,23,25,13,silver,light)+oval(32,23,19,9,steel,light));
 const grate=path(steel,'M13 4H51V44H13Z',silver)+path(ink,'M17 8H47V40H17Z')+
  line(silver,3,'M20 12H44M20 18H44M20 24H44M20 30H44M20 36H44');
 add(['Metal 05'],group('translate(32 24) rotate(90) scale(.58 1.25) translate(-32 -24)',grate));
 add(['Metal 07','Air Vent Plate','Prop Ventilation Plate Small','Prop Ventilation Plate Extra Small'],grate);
 add(['Metal Stair 02','Wall Step','Metal Stair 012','Metal Stair'],grate+line(light,3,'M14 6V43H7M50 6V43H57M26 10V38M38 10V38'));
 const scrap=path(steel,'M3 31 19 23 14 15 25 6 38 7 39 18 55 13 60 32 43 43 30 36 12 39Z',silver)+
  path(deep,'M6 32 25 27 39 18 36 33 44 40 30 35 12 38Z')+
  path(rust,'M11 24 30 14 37 19 18 30Z',amber)+line(light,2,'M43 26 53 20 56 28M19 13 27 9');
 family('Metal 0',scrap);
 family('Metal Trash',scrap);
 add(['Trash Metal Underwater Scrap'],path(rust,'M7 27 38 11 44 3 55 9 59 22 45 25 14 43Z','#da8458')+
  line('#663622',3,'M14 25 21 38M21 22 28 35M28 18 35 31M37 12 44 25')+line(amber,2,'M45 6 54 11'));
 family('Metal Stair',path(steel,'M7 43V34H19V24H31V14H43V4H56V14L19 43Z',silver)+
  line(light,2,'M7 34H19M19 24H31M31 14H43M43 4H55'));

 const shelf=path(deep,'M9 4H55V44H9Z',silver)+line(steel,4,'M12 6V42M52 6V42')+
  line(silver,3,'M10 6H54M10 18H54M10 30H54M10 42H54')+path(amber,'M16 22H29V28H16ZM34 33H47V40H34Z');
 family('Trash Shelf',shelf);
 add(['Prop Shelf Wall Small','Small wall shelf'],line(steel,4,'M11 21V36L22 21M42 21 53 36V21')+
  path(silver,'M4 17 13 11H60L53 17V22H4Z',light)+line(steel,3,'M5 20H52'));
 const bed=color=>path(color,'M6 20H58V30H6Z',light)+
  path(light,'M9 16H26L28 20H9Z')+line(steel,4,'M6 14V39M58 20V39M7 32H57');
 add(['Tech Bed','Rest Frame'],bed(sea));
 const bunk=group('translate(0 -4)',bed(steel))+line(steel,4,'M6 5V43M58 8V43')+
  path(steel,'M7 33H57V40H7Z',light)+line(silver,2,'M41 11V45M54 11V45M41 19H54M41 26H54M41 33H54');
 family('Trash Bunk Bed',bunk);
 add(['Trash Bunk Bed Bunker 01'],bed('#aaa599'));
 const table=color=>line(steel,5,'M11 23V41M51 23V41M21 14V32M43 14V32')+
  path(color,'M4 19 14 9H50L60 19V25H4Z',light)+path(deep,'M4 20H60V25H4Z');
 family('Prop Control Room Table',table(steel));
 add(['Prop Control Room Table 04','Control room corner table'],line(steel,5,'M7 20V40M56 20V40M32 27V44')+
  path(deep,'M5 9H59V22H36V31H5Z',silver)+line(steel,3,'M7 28H33V19H56'));
 const wood='#bc8655';
 add(['Prop Plastic Wooden Table','Artificial Wide Desk','Prop Plastic Dinner Table','Artificial Table'],table(wood));
 add(['Prop Plastic Wooden Table Small','Artificial Desk'],small(.8,table(wood)));
 add(['Prop Plastic Wooden Bench','Artificial Bench'],table(wood)+path(wood,'M7 3H57V13H7Z','#f2c68e'));
 add(['Prop Old Lamp','Artificial Lamp'],line(wood,5,'M32 16V41M22 43H42')+oval(32,34,5,6,rust)+
  path('#ebd0a1','M21 5H43L53 25H11Z',light)+line('#af9269',1.5,'M26 6 22 24M38 6 42 24'));
 const stool=path(steel,'M28 15H36V39H47V43H17V39H28Z',silver);
 add(['Trash Small Table 04','Trash Trash22'],stool+oval(32,17,23,10,rust)+oval(32,14,23,10,'#e98b46',amber));
 family('Trash Small Table',small(.85,table(wood)));
 const sofa=color=>path(color,'M9 35V12Q9 8 14 8H50Q55 8 55 12V35Z',silver)+
  path(deep,'M7 33H57V42H51V39H13V42H7Z',ink)+
  path(ink,'M4 22H14V29H50V22H60V37H4Z',steel)+line(color,6,'M16 30H48')+line(amber,1.5,'M15 26H49M32 11V24');
 const cushion='#db7434',seat=group('translate(9.6 0) scale(.7 1)',sofa(cushion));
 family('Trash Couch',sofa(cushion));
 family('Trash Sofa Chair',seat);
 add(['Office Couch','Trash Trash1','Trash Trash2'],sofa(cushion));
 add(['Trash Trash23','Sofa Chair'],seat);
 const chair=(color,office)=> (office?stool+oval(19,43,3,3,ink,steel)+oval(45,43,3,3,ink,steel):
  line(steel,4,'M20 28V43M44 28V43M24 14V25M40 14V25'))+
  path(color,'M19 6Q32 2 45 6L42 21H22ZM20 24H44L49 31H15Z',silver)+line(ink,2,'M17 32H47');
 add(['Trash Trash','Trash Trash11','Office Chair'],chair(cushion,true));
 add(['Trash Trash10','Chair'],chair(cushion,false));
 add(['Trash Trash15'],chair('#377bc3',false));
 add(['Prop Plastic Wooden Chair','Artificial Chair'],chair(wood,false));
 const seats=path('#287cc3','M0 0H11L10 12H1ZM1 14H10L12 20H0Z',silver);
 add(['Trash Trash24','Trash Trash25','Plastic Bench'],line(steel,4,'M6 31H58M12 31V40M52 31V40')+
  [5,19,33,47].map(x=>group('translate('+x+' 9)',seats)).join(''));
 const divider=path(steel,'M6 7 32 13 58 7V39L32 45 6 39Z',light)+path(deep,'M32 13 58 7V39L32 45Z')+
  line(silver,2,'M10 12 27 16M36 16 54 12M32 14V43');
 add(['Trash Room Divider 1m'],small(.8,divider));
 add(['Trash Room Divider 2m','Room Divider'],divider);
 add(['Curtain'],line(silver,4,'M7 5H57')+path('#487557','M10 6H54V43Q42 38 32 43T10 43Z','#95b38d')+
  line('#2c513f',5,'M18 7 16 41M31 7V42M44 7 46 39'));
 const bin=color=>path(color,'M13 12H51L47 44H17Z',silver)+line(ink,3,'M24 19 26 38M40 19 38 38')+
  line(light,3,'M10 11H54M26 9V5H38V9')+line('#ffffff66',1.5,'M18 17 21 40');
 const wasteBin=color=>path(ink,'M18 13Q32 -5 46 13V40Q32 48 18 40Z',steel)+
  path(color,'M18 12Q32 -5 46 12V21Q32 26 18 21Z')+oval(32,14,9,4,ink)+line(color,4,'M20 37Q32 42 44 37');
 add(['Trashbin Bio'],wasteBin('#ffcc38'));
 add(['Trashbin Glass'],wasteBin('#33c5da'));
 add(['Trashbin Plastic'],wasteBin('#a4d847'));
 add(['Metal 02','Trash Can','Metal Trash can'],bin(steel));

 const head=color=>path(steel,'M11 18 19 10H45L53 18V32L44 40H20L11 32Z',silver)+
  path(ink,'M15 20 22 16H42L49 20V29L42 32H22L15 29Z')+
  line(color,4,'M21 24H27M37 24H43')+line(light,2,'M21 13H39')+line(deep,3,'M26 36H38');
 add(['Robot Head 02'],oval(32,23,22,20,light,steel)+oval(32,34,11,6,silver)+oval(23,22,6,7,ink)+oval(41,22,6,7,ink));
 const angel=path(silver,'M27 22 4 7 7 26 25 34ZM37 22 60 7 57 26 39 34Z',light)+
  small(.78,head(sea))+oval(32,8,13,4,'none',amber);
 family('Robot Angel',angel);
 add(['Laser Bob','Broken Laser Bob'],oval(27,24,19,19,steel,silver)+oval(33,24,13,13,ink,light)+
  oval(35,24,8,8,red)+line(red,4,'M36 24H61')+line(light,1.5,'M35 24H61'));
 add(['Rollerboi','Broken Roller Boy'],oval(32,24,20,20,steel,light)+oval(29,23,16,17,deep,silver)+
  oval(29,23,9,10,ink)+oval(29,23,5,6,amber)+line(light,2,'M17 16 23 10M36 36 42 29'));
 add(['Shark','Rotten Shark','Broken Shark','Broken Rotting Shark'],
  path('#437f87','M5 25 17 16 27 15 30 4 40 17 49 20 60 11 57 24 60 35 49 28 34 33 28 42 25 34 11 31Z',silver)+
  path(light,'M7 26 27 28 46 25 27 33 11 30Z')+oval(18,22,3,3,red)+line(ink,2,'M24 19 26 25M29 19 31 25'));
 add(['Sea Mine','Sea Mine Core'],line(silver,5,'M32 4V44M11 24H53M17 9 47 39M17 39 47 9')+
  oval(32,24,16,16,deep,steel)+oval(30,22,10,10,ink,silver)+oval(30,22,6,6,red)+line(light,2,'M26 21 29 18'));
 add(['NPC Egg Sack Night Water','Eggsack'],oval(32,24,18,21,'#513866','#b898ef')+
  oval(25,18,7,9,'#a372d6',light)+oval(39,28,8,10,'#8e77d7',silver)+oval(24,32,5,5,sea));
 const tech=color=>path(deep,'M6 15 18 5H47L58 15V35L47 43H18L6 35Z',silver)+
  path(steel,'M6 15H58L47 5H18Z')+line(light,2,'M10 16H53M13 22V32M51 22V32')+
  path(ink,'M18 19H46V36H18Z')+line(color,3,'M23 31H29L34 24H41');
 family('Tech 0',tech(sea));
 family('Tech 1',tech(blue));
 family('Scifi',tech('#d78afb'));

 // Alternative display names for matching world objects.
 add(['Junk Car'],path(steel,'M4 33V22L16 20 25 10H43L52 22H60V34Z',silver)+
  path(rust,'M19 21 27 12H41L48 21Z')+wheel(16)+wheel(48));
 add(['Metal Container','Prop Ceramic Container','Used oil canister'],barrel(deep,amber));
 add(['Large Crate','Crate Large Heavy','Large Box','Prop Large Crate','Shipping Container','Container',
  ...['A','B','C','D'].flatMap(type=>['',' Angle',' Vert'].map(post=>'Shipping Container '+type+post))],chest(amber,1));
 add(['Small Box','Prop Small Box','Inventory Container Socket','Socket Container'],chest(amber,.75));
 add(['Metal 06','Metal Plate','Large Iron Plate','Prop Iron Plate Large','Aluminium Plate','Prop Aluminium Plate'],plate(4));
 add(['Metal Junk'],scrap);
 add(['Shelf'],shelf);
 add(['Bunk Bed'],bunk);
 add(['Control room table','Work table','Prop Work Table','Trash Trash16','Trash Trash20','Trash Trash21'],table(steel));
 add(['Glass Table','Trash Trash14'],table('#91adba'));
 add(['Glass Bench','Trash Trash13'],small(.84,table('#91adba')));
 add(['Coffee Table'],small(.85,table(wood)));
 add(['Robot Head','Robot Head 01'],head(amber));
 add(['Prop Jerry Can'],path('#798155','M12 15 22 5H45L52 16V42H12Z','#aeb78a')+
  path(ink,'M24 9H42L45 14H21Z')+line('#444b34',3,'M19 20 45 37M19 37 45 20')+line(steel,5,'M11 10 18 4'));
 add(['Tire Small','Small Marine Fender','Prop Tire Small'],small(.84,tire+line(amber,4,'M11 25H17M38 25H52')));
 add(['Painting A','Painting'],path('#996c45','M6 5H58V43H6Z',amber)+path('#88c6d9','M10 9H54V39H10Z')+
  oval(43,16,5,5,'#fbea97',light)+path('#45654e','M10 30 22 17 34 30 42 24 54 32V39H10Z'));
 add(['Trash Metal Bucket'],path(steel,'M13 16H51L46 40Q32 47 18 40Z',silver)+
  oval(32,16,19,7,deep,light)+line(silver,2,'M14 19Q32 -11 50 19M21 26 23 39'));
 // The station variants have no dependable inventory thumbnail.
 add(['Vital Station A','Vital Station B'],path(steel,'M13 4H51V42H13Z',silver)+
  path(deep,'M17 8H47V32H17Z')+line(sea,3,'M18 20H24L29 13 34 27 39 20H46')+
  line(silver,3,'M23 38H41'));
 add(['Save Station','Save Station Broken','Broken save station'],path('#df7435','M10 9H54V40H10Z',light)+
  line(light,5,'M11 15H53M11 34H53')+line(ink,5,'M18 9V40M46 9V40')+path(deep,'M24 18H40V31H24Z',silver));
 const shell=path('#c1ad92','M12 5H52V43H12Z','#ede0d2')+line('#79695d',2,'M15 9H49V40H15Z');
 add(['Trash Cabinet','Cabinet'],shell+line(deep,2,'M32 10V39M27 20V27M37 20V27'));
 add(['Trash Kitchen Table','Kitchen Table'],shell+line(light,4,'M9 6H55')+line(deep,2,'M15 20H49M27 15H37M27 25H37'));
 add(['Trash Washer','Washer'],shell+oval(32,28,12,12,steel,light)+oval(32,28,8,8,ink)+line(deep,3,'M20 13H31M41 13H44'));
 add(['Trash Kitchen Stove','Kitchen Stove'],shell+oval(24,13,5,4,ink)+oval(40,13,5,4,ink)+path(deep,'M18 21H46V37H18Z',steel)+line(light,2,'M23 24H41'));
 add(['Broken Angel'],angel);
 add(['Loudspeaker'],oval(32,24,19,19,deep,silver)+oval(32,24,13,13,ink,light)+oval(32,24,8,8,steel,silver));
}

 // Decor
// Workshop appliances, decorations and marine accessories.
{
 const dark='#183145',mid='#66869d',metal='#a8c5d8',white='#e7f7f9',gold='#ffae45',orange='#d65b31',cyan='#5de0d5';
 const p=(d,c=mid,s=metal)=>`<path fill="${c}" stroke="${s}" d="${d}"/>`;
 const l=(d,c=white,w=2)=>`<path d="${d}" stroke="${c}" stroke-width="${w}"/>`;
 const o=(x,y,r,c=dark,s=metal)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="${s}"/>`;
 const box=p('M12 3H52V45H12Z',metal,white)+p('M15 7H49V41H15Z',dark);
 const crack=l('M29 7 24 19 35 22 25 32 32 40M24 19 16 14',gold);
 const fan=o(22,24,12)+p('M22 24Q14 12 23 15ZM22 24Q34 15 31 25ZM22 24Q30 36 20 33ZM22 24Q10 31 13 22Z',cyan);
 const ac=p('M4 8H60V40H4Z',metal,white)+fan+l('M40 16H55M40 22H55M40 28H55M40 34H55',dark,3);
 const fans=p('M17 3H47V45H17Z',metal,white)+[13,34].map(y=>'<g transform="translate(14 '+(y-19.2)+') scale(.8)">'+fan+'</g>').join('');
 add(['Tech 08','Air condition unit'],fans);
 add(['Tech 00','Broken air conditioning unit'],fans+crack);
 add(['Tech 07','Broken Condenser Unit'],ac+crack);
 const sunPanel=p('M7 11H43L56 32H20Z','#24507b')+l('M16 12 28 32M25 12 37 32M34 12 46 32M13 21H49',metal,1.4);
 add(['Tech 09'],sunPanel+l('M27 11 23 21 34 26 30 32',white));
 add(['Tech 10'],l('M32 31V42M19 43H45',metal,4)+sunPanel);
 add(['Metal 00','Broken Electric Motor'],p('M8 33V14L18 7H47V39H18Z')+l('M49 25H58',metal,7)+fan+l('M39 10V35',orange,4));
 const breaker=box+p('M32 10 20 26H30L27 38 43 20H34L38 10Z',gold,gold);
 add(['Tech 02','Breaker box'],breaker);
 add(['Tech 03','Industrial breaker box'],breaker+l('M6 11V37M58 11V37',gold,4));
 add(['Metal 04','Broken electric controller'],box+p('M18 10H46V24H18Z','#266775')+l('M22 31H32M22 36H42',cyan)+crack);
 add(['Metal 03','Old heating element'],box+l('M19 37V14Q23 6 27 14V34Q31 42 35 34V14Q39 6 43 14V37',orange,4));
 add(['Tech 06','Printer'],p('M16 5H48V21H16Z',white)+p('M5 17H59V35H5Z')+l('M14 29H50',dark,6)+
  p('M18 29H46L50 44H14Z',white)+l('M21 34H42M21 39H36',mid)+o(51,22,2,cyan));
 const keys=l('M17 25H46M13 30H50M22 35H41',metal,2)+l('M21 23V32M27 23V32M33 23V32M39 23V32M45 23V32',dark,2);
 add(['Tech 16','Tech 18','Keyboard'],p('M12 19H52L61 39H3Z',dark)+keys+l('M32 19V14Q32 8 45 8',metal));
 add(['Tech 17'],p('M16 3H48V45H16Z',dark)+p('M20 7H44V16H20Z',cyan)+l('M22 23H30M22 30H30M22 37H30',white,4)+l('M40 23V37',gold,5));
 const reel=x=>o(x,12,10,mid,white)+o(x,8,2)+o(x-4,15,2)+o(x+4,15,2);
 const projector=p('M8 22H46V40H8Z')+p('M46 28 59 22V40L46 34Z',dark)+l('M13 28H25',gold,3);
 add(['Tech 15','Reel Projector'],projector+reel(16)+reel(38));
 add(['Tech 13','Empty Reel Projector'],projector+l('M15 22V11M37 22V11',metal,4));
 add(['Tech 01','Rusty transmission antennas'],l('M10 43 31 5 53 43M18 30H45L15 42H50L19 31',orange,3)+
  l('M13 5Q4 16 12 23M51 5Q60 16 52 23M19 9Q14 16 19 20M45 9Q50 16 46 20',cyan)+o(31,7,4,gold));
 const statue=p('M21 39 17 24 26 20 24 10 29 4H38L42 9 39 18 35 20 48 25 41 39Z',white)+
  p('M29 39 26 23 34 29 45 24 38 39Z',metal)+l('M29 12H33M36 12H38M17 42H47',mid,3);
 add(['Statue Augustus Small','Statue Sebastiano Small','Augustus of Prima Porta','Marble Statue Sebastiano'],statue);
 add(['Statue Dancing Small','Statue Hope Small','Dancing Girl','Marble Statue Hope'],statue+l('M15 17 24 6 33 6 44 17',gold));
 add(['Statue Vulcan Small','Statue Moses Small','Moses','Vulcan, God of the Forge','Moses Statue'],statue+p('M24 16 33 19 41 16 37 26 32 31 27 25Z',mid));
 add(['Statue Comedy Small','Marble Statue Comedy'],statue+l('M28 16Q33 21 38 16',dark));
 const plan=mark=>p('M8 6H56V42H8Z','#2472ac')+l('M13 11H51V37H13ZM15 32H26',cyan,1)+l(mark);
 add(['Prop Electric Heater Scan Object','Prop Player Portal Scan Object','Prop Gyro Blueprint A','Prop Gyro Blueprint B','Prop Gyro Blueprint C','Prop Gyropad Dumpster Blades BP','Prop Gyropad Dumpster Body BP','Blueprint'],plan('M20 25 32 15 44 25M24 21V31H39V21'));
 add(['Prop Gyropad Boat Extension BP','Boat Extension - Gyropad Blueprint'],plan('M17 23H47M32 13V33')+o(32,23,8,'none',white));
 add(['Prop Portable Container Blueprint','Barrel Prototype Blueprint'],plan('M23 14H41V33H23ZM21 19H43M21 28H43'));
 add(['Prop Bulk Prototype Blueprint','Bulk Prototype Blueprint'],plan('M19 27V19H29V27ZM34 27V19H44V27Z'));
 add(['Prop Hammer','Hammer'],p('M8 36 39 10 45 16 16 44Z',orange,gold)+p('M25 12 36 3 55 22 45 32Z',metal,white));
 add(['Prop Oil Can','Oil Can'],p('M14 20H45L54 10H59L46 28V41H14Z','#cb4135',gold)+l('M17 17V11H32V18',metal,4)+p('M28 22Q41 37 28 37T28 22Z',dark,dark));
 const pillow=r=>p('M12 '+(24-r)+'H51Q61 24 51 '+(24+r)+'H12Z','#be4834','#f79265')+
  '<ellipse cx="12" cy="24" rx="7" ry="'+r+'" fill="#8d332e" stroke="#ffc093"/>'+l('M23 20H49','#ff916e');
 add(['Couch Pillow','Trash Trash19'],pillow(13));
 add(['Trash Trash6'],pillow(8));
 const bedding=c=>p('M5 23 38 6 59 15V26L23 43 5 35Z',c)+l('M5 23 23 32 59 15M23 32V43','#735b38');
 add(['Trash Trash7','Trash Trash9','Sleeping Bag'],bedding('#d1a332')+l('M13 19 33 28M22 15 42 24M31 11 51 20','#f0cc68',3));
 add(['Trash Trash8','Mattress'],bedding('#ccad82')+l('M31 11 51 20',white,4));
 const duffle=c=>l('M19 21V14Q32 0 45 14V21',metal,4)+p('M6 23 13 17H51L58 23V40H6Z',c)+
  l('M18 18V40M46 18V40M23 22H41',dark,5)+l('M10 28V36M52 28V36',dark,2);
 add(['Duffle Bag','Trash Trash3'],duffle(mid));
 add(['Trash Trash4'],duffle('#dbb436'));
 add(['Trash Trash5'],duffle(white));
 add(['Trash Trash12'],p('M15 23C16 13 31 13 34 22Q42 35 25 42Q6 49 6 35Q5 28 15 23Z','#bf8052')+
  l('M23 28 52 6',gold,6)+o(23,28,5)+l('M14 33 20 39M47 4 55 12',metal,3));
 const wheels=o(16,37,7)+o(42,37,7);
 add(['Tech 14','Forklift'],p('M4 35V22H15V7H32L40 24V35Z',gold)+p('M19 11H30L34 22H19Z',dark)+l('M44 5V35H60',metal,4)+wheels);
 add(['Cart'],l('M4 7H12L18 33H48',metal,3)+p('M13 12H57L51 28H17Z')+wheels);
 add(['Wheelbarrow'],l('M7 8 46 34M20 22 16 40 28 29',gold,3)+p('M13 12H58L46 29H24Z',orange)+o(44,37,7));
 add(['EXO PHS-4 Polar Haul Sled','Sled'],l('M4 25Q5 36 13 36H58M12 19 4 11M21 22V34M47 22V34',metal,4)+l('M12 20H57',orange,6));
 const platform=p('M6 17H58V27H6Z')+l('M10 20H54',gold,3)+l('M10 28V41M54 28V41',metal,4);
 add(['Industrial Platform'],platform);
 add(['Industrial building set'],platform+l('M11 15V5H53V15M22 6V14M43 6V14',metal,3));
 add(['Short Iron Beam'],p('M8 15 45 4 57 9 52 14V25L57 30 19 43 7 38 13 33V20Z')+l('M15 20 51 9M15 33 50 23'));
 const buoy=o(32,25,17,orange,white)+l('M17 26H47',white,6)+l('M32 6V11',gold,5);
 add(['Buoy Electrical Supplies','Buoy Rocket','Buoy','Small Buoy'],buoy);
 add(['Marine Fender'],p('M21 10 32 2 43 10V38L32 46 21 38Z',white)+l('M21 13H43M21 35H43',mid,6));
 add(['Rocket Nozzle','Prop Rocket Nozzle'],p('M24 6H40V19L53 41H11L24 19Z')+l('M22 14H42M20 20H44',gold,4)+l('M16 38H48',dark,4));
 add(['Human Seed'],box+o(32,24,12,'#308575')+o(32,19,5,cyan)+l('M27 28Q38 21 35 32',white));
 add(['Trash Depleted Decoy','Depleted Decoy Pod'],o(32,24,21,mid,white)+o(32,24,15,dark)+o(32,24,8,mid)+l('M14 20H20M44 20H50',white,4));
 add(['Body light','Equipment Body Light'],p('M7 29 34 12 45 27 17 44Z',dark)+p('M28 14 44 4 58 23 41 32Z',mid)+
  o(48,14,10,dark)+o(48,14,7,white)+l('M14 29 22 39M20 25 28 35',mid,3));
 const cap=c=>p('M8 36Q24 -7 46 10L55 24 43 19 40 36Z',c,white)+
  p('M6 34H43V43H6Z',white)+o(54,25,6,white);
 add(['Equipment Xmas Hat','Red hat'],cap('#d53e38'));
 add(['Equipment Xmas Hat Green','Green hat'],cap('#35945b'));
 add(['Equipment Xmas Hat Lights','Blinking hat'],cap('#d53e38')+o(19,29,3,cyan)+o(26,23,3,gold)+o(36,19,3,'#77ec5b'));
 add(['Equipment Antlers Hat','Antlers'],l('M26 38 21 21 11 12 9 5M21 21 22 7M17 17 7 19M38 38 43 21 53 12 55 5M43 21 42 7M47 17 57 19','#cd8956',4)+l('M16 43Q32 28 48 43','#f3bc89',5));
 const state=p('M6 13 14 8H50L58 14V34L50 40H14L6 34Z',dark)+
  p('M12 9H22V39H12ZM42 9H52V39H42Z',white)+p('M24 14H40V34H24Z','#dcb543',gold)+
  l('M28 17V30',white,3)+l('M10 14H20M10 34H20M44 14H54M44 34H54',mid,3);
 add(['Caretaker Last State','Keeper Last State','Warden Last State'],state);
 add(['Sea Pole','Sea Pole A'],l('M32 5V43',white,8)+l('M32 7V13M32 23V29M32 39V42','#cf5135',8));
 const frame=l('M5 34 32 5 58 34 32 43ZM5 34 32 25 58 34M32 5V43',metal,3)+l('M13 26 32 32 51 26',white,2);
 add(['Building Eden Frame Small','Eden Frame - Small','Prop Eden Model','Project Eden Model'],frame);
 const tile=p('M4 15 32 3 60 15V21L32 33 4 21Z',mid)+p('M4 15 32 3 60 15 32 27Z',white);
 const soil=p('M11 15 32 6 53 15 32 24Z','#c3a17a','#a68a60')+l('M21 18 40 10M28 21 47 13','#886848');
 for(const [id,label,base] of [['Beam','',l('M8 19 32 33 56 19',metal,7)],
  ['Beam Pillar',' - Pillar',l('M32 24V43M24 43H40',metal,6)],
  ['Corner',' - Corner',l('M54 16V40M47 41H59',metal,6)]]){
  const raw='Building Eden Tile Floor 8x8 '+id, name='Eden Tile'+label;
  add([raw,name],base+tile);
  add([raw+' Farm',name+' - Growing Bed'],base+tile+soil);
 }
 add(['Building Eden Tile Extender 4x2','Eden Tile - Extender - 4x2'],'<g transform="translate(0 12) scale(1 .64)">'+tile+'</g>');
 add(['Building Eden Tile Stair Extension','Eden Tile - Stairs Extension'],tile+
  p('M4 22 32 33V39L4 28ZM4 30 32 41V46L4 35Z',metal,white));
}

 // Debris
 {
  const edge='#243548',iron='#657684',rim='#b0bcc1',paper='#e2e7e5',rust='#bc6e46',
        gold='#e7b751',dark='#141d25',oxide='#83462d';
  const p=(d,f,s=edge,w=1.4)=>shape(f,d,s,w),ln=(d,c,w=2)=>line(c,d,w),
        ring=(x,y,r,f,s=rim,w=1.5)=>disc(x,y,r,f,s,w),
        spin=(i,n,body)=>repeat(n,j=>group('rotate('+i*j+' 32 24)',body)),
        tilt=(angle,body)=>group('rotate('+angle+' 32 24)',body),
        oval=(x,y,rx,ry,fill,s=rim)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'" fill="'+fill+'" stroke="'+s+'" stroke-width="1.5"/>',
        casework=p('M10 10 15 5H49L54 10V38L49 43H15L10 38Z',iron,rim)+p('M15 10H49V38H15Z',dark),
        split=ln('M23 5 33 19 26 23 39 30 34 43',dark,4)+ln('M25 5 35 19 29 23 41 30 36 42',rust,1.5);
  const tube=(width,c,fill)=>'<g transform="translate(32 0) scale('+width+' 1) translate(-32 0)">'+
    p('M16 9H48V40H16Z',iron,rim)+p('M19 13H45V35H19Z',fill)+
    ln('M23 14V33',paper,2)+ln('M16 6H48M16 41H48',c,5)+ln('M18 5H45M18 40H45',paper,1)+'</g>';
  add(['Ferrofluid Container','Prop Cold Resistance Scan','Prop Frame Stabilizer Scan',
       'Prop Servo Coil Lubricant Scan','Prop Speed Booster Scan'],tube(1,rim,dark)+p('M22 33 24 21 28 27 33 16 36 28 40 21 42 33Z','#a795e3'));
  add(['Empty Bottle'],p('M26 5H38V16L44 23V43H20V23L26 16Z','#386972',rim)+ln('M25 6H39M24 25V39',paper,3));
  add(['Hard Plastic Cover'],casework+p('M18 12H46V36H18Z',rim)+ln('M21 15H43',paper));

  // Salvaged tanks are open, with tarnished rims. Their lids are separate items.
  for(const [type,c] of [['Battery','#75869e'],['Diesel','#bd8c46'],['Petrol','#c0473a'],
    ['Oxygen','#d1bebd'],['Fresh Water','#8aadc4'],['Methane','#859281']]){
   const name=type==='Fresh Water'?'Water':type;
   add(['Trash SU Module '+type+' Small','Empty '+name+' Container'],
    p('M18 10H46V39Q44 46 32 46T18 39Z',c,iron)+
    p('M36 15 46 10V39Q44 45 36 45Z','#15161e66','none')+
    ln('M24 15V37',paper,2)+ln('M19 22 28 26M39 29 44 27',oxide,3)+
    ln('M18 37Q32 44 46 37',rust,3)+oval(32,10,14,7,oxide,rim)+oval(32,10,10,5,dark,rust));
   if(type==='Methane')continue;
   add(['SU Module '+type+' Lid',type==='Battery'?'Empty Battery Lid':'Empty '+name+' Container Lid'],
    tilt(14,p('M8 30 19 17H45L56 30Q56 36 32 36T8 30Z',iron,rim)+
     ln('M11 28Q32 37 53 28',type==='Battery'?'#497ac6':c,4)+oval(32,18,14,5,c)+
     p('M24 18V11H40V18Q32 22 24 18Z',dark,iron)+oval(32,11,8,3,edge)));
  }

  // Numbered metal junk has a different silhouette from loose metal scraps.
  const metal=(num,name,icon)=>add(['Metal Trash '+String(num).padStart(2,'0'),...name],icon);
  const plate=p('M9 13H55V38H9Z',iron,rim)+ln('M10 14H54',paper)+ln('M11 37H54',dark,4);
  metal(0,['Metal cover plate'],tilt(-27,plate+ln('M14 20V31H48V19',edge,4)+ln('M18 33H48',rust,2)));
  const hinge=p('M10 10H25V18H17V30H27V38H10ZM22 18H38V31H22Z',iron,rim)+
    ring(40,23,14,iron)+ring(40,23,9,dark,paper)+ln('M31 12 34 34',rim,4);
  metal(1,['Broken metallic joint'],tilt(-21,hinge));
  metal(2,['Rusty metal joint'],p('M24 10H40V37H24Z',oxide,rust)+
    oval(32,35,14,6,rust,oxide)+oval(32,14,13,6,'#c24634',oxide)+ring(32,10,5,dark,rust)+ln('M25 19V29','#e4472b',4));
  metal(3,['Broken Valve'],p('M13 27 33 19 51 27V36L31 44 13 37Z',oxide,rust)+ring(18,32,9,dark,rust,3)+
    ln('M32 8V27',rust,6)+oval(32,10,15,6,'none',gold)+ln('M19 10H45M28 5 36 15',gold,2.5));
  metal(4,['Bolted Pipe Cover'],oval(32,31,25,12,iron)+
    p('M21 30V13H43V30Q32 37 21 30Z',edge,rim)+oval(32,13,11,6,iron)+ring(32,13,4,dark,paper)+
    ln('M13 29H15M23 38H25M39 38H41M49 29H51',paper,3));
  metal(5,['Metal bracket'],tilt(19,p('M9 24H55V35H9Z',oxide,rust)+
    p('M19 24Q20 4 34 13L43 24Z',rust,oxide)+ring(28,19,5,dark,rust)+ring(14,30,3,dark,rust)+ring(50,30,3,dark,rust)));
  metal(6,['Broken metal joint'],p('M8 35 25 25H56L39 42H8Z',iron,rim)+p('M17 31V10H42V31Z',iron,rim)+
    ring(42,21,13,edge)+ring(42,21,8,dark,iron)+ln('M23 13V30',paper,3));
  metal(7,['Metal L-bracket'],p('M8 31 33 20 56 26 30 43Z',rust,rim)+p('M30 42V18L56 5V26Z',oxide,rust)+
    ln('M9 31 30 42V18L56 5',paper)+ring(49,16,3,dark)+ring(37,29,3,dark)+ring(21,32,3,dark));
  metal(8,['Metal part'],tilt(22,p('M10 18H54V30H10Z','#a8781e',gold)+
    ring(11,24,7,dark,gold,3)+ring(53,24,7,dark,gold,3)+ln('M23 21 29 27 35 21 41 27',edge,3)));
  metal(9,['Metal Antikythera Mechanism'],oval(32,32,22,10,oxide,rim)+oval(32,29,21,10,dark,rust)+
    oval(32,24,16,7,rust,paper)+p('M24 24V10H40V24Q32 31 24 24Z',oxide,rim)+oval(32,10,8,5,dark));
  metal(10,['Broken Metal Lever'],tilt(-19,p('M10 16H54V33H10Z',iron,rim)+ln('M17 24H47',dark,9)+
    ring(12,24,8,dark,iron,4)+ring(52,24,8,dark,iron,4)+ln('M22 24H39',paper,3)));
  metal(11,['Loose dishwasher backplate'],tilt(-20,plate+ln('M14 19H48V31H15M21 22V30M42 22V30',dark,3)));
  metal(12,['Rusty pipe connector'],p('M10 34 29 26 54 33 35 44Z',rim)+p('M18 13H46V34L32 38 18 34Z',iron)+
    p('M10 14 29 4 54 13 35 24Z',rim,iron)+oval(32,14,13,6,dark,oxide));
  metal(13,['V8 engine part'],tilt(-24,p('M7 34 12 14H53L58 34Z','#926355',rim)+
    repeat(4,i=>ring(17+i*10,24,4,dark,'#edb4a0',2))+ln('M11 33H54','#e4afa0')));
  const vent=p('M14 10 33 4Q52 18 52 34L27 43Z',iron,rim)+p('M14 10Q32 17 27 43L11 36Z',edge,rim)+
    ln('M14 17 26 22M14 23 26 28M14 29 26 34',rim)+ln('M21 9 34 6',paper,3);
  metal(14,['Vent Cover','Air Vent Cover'],vent);
  metal(15,[],group('translate(64 0) scale(-1 1)',vent));
  add(['Broken Vent'],vent+split);
  metal(16,['Broken Breaker Box'],tilt(-13,plate+p('M17 18H47V34H17Z',dark)+ln('M21 21V29M28 21V29M35 21V28',iron,4)+ln('M42 26V30',rust,3)));
  metal(17,['Pipe Seal'],ring(32,24,19,edge,rim,4)+ring(32,24,14,dark,rust,3)+spin(45,8,ln('M32 4V8',iron,4)));
  metal(18,['Metal pipe'],ln('M11 17 25 31Q32 36 39 31L53 17',rim,12)+ln('M11 17 17 23M47 23 53 17','#345482',13)+ln('M15 13 30 28Q32 30 35 28L49 13',paper,2));
  metal(19,['Rusty Electric Engine'],p('M11 11 34 5 48 12V35L27 42 11 33Z',iron,rim)+
    p('M11 11 34 5 48 12 27 19Z',rim)+ln('M26 19V39M15 20V30',rust,3)+ring(44,28,13,edge)+ring(44,28,7,dark,iron,3)+ln('M46 28H55',rim,6));
  metal(20,['Engine Gaskets'],tilt(18,p('M6 16H58V32H6Z',iron,rim)+repeat(4,i=>ring(14+12*i,24,5,dark,rim))));
  metal(21,['Broken Catalytic Converter'],tilt(24,ln('M6 24H58',oxide,9)+p('M15 14H49V34H15Z','#9d7634',gold)+
    repeat(6,i=>ln('M'+(18+5*i)+' 18v12',gold,2))+ln('M12 17V31M52 16V32',iron,4)));
  metal(22,['Metal pipe fitting'],p('M10 17H54V34Q32 45 10 34Z',iron,rim)+oval(32,17,22,11,rim)+oval(32,17,15,8,dark,iron)+ln('M16 24V34M48 24V34',dark,3));
  metal(23,['Metal Joint Connector'],hinge);

  // The numbered salvage droids share a chassis. Their posture and packs vary.
  const shell=ring(32,24,18,'#495866',iron,2)+p('M15 23Q18 6 32 6Q44 6 48 18L39 17 29 10Z','#83909f','none')+
    ln('M16 30Q32 35 48 30',edge)+[24,39].map(x=>ring(x,22,5,dark,edge)+ring(x,22,2.5,paper,'#649bff',2)).join('');
  add(['Rollerbaby Shell','F.E.L.I.S. Shell'],shell);
  add(['Rollerbaby Shell Scanitem'],p('M21 19 11 14 4 20V29L11 24 14 34 8 40 15 43 25 31M43 19 53 14 60 20V29L53 24 50 34 56 40 49 43 39 31',iron,rim)+shell);
  add(['Swarm Default','Broken Baby'],p('M5 26 12 15 26 10 43 13 58 24 54 33 37 39 15 34Z','#414823',dark)+
    ln('M12 27Q15 13 31 14M38 16 52 25','#899045',3)+ln('M15 23 21 31M29 17 37 28 51 29',dark,3)+
    ring(16,19,5,dark,iron)+ring(14,18,1.5,paper,paper)+ln('M11 29 6 35M31 37 23 42M46 34 54 40',iron,3));
  const torso=tilt(-15,p('M7 12H46L55 22 46 35H8Z',iron,rim)+ring(13,24,11,edge)+ring(13,24,6,dark)+
    ring(48,24,11,edge)+ring(48,24,5,dark,iron)+ln('M25 10V36M39 13V35',dark,4)+ln('M26 13H37M23 25 17 34',paper,3));
  add(['Robot 06','Robot New','Broken Robot Torso'],torso);
  function droid(pose,pack=false){
   const [arms,legs]={
    flat:['M12 14 20 21 26 16M38 16 43 22 53 19','M28 27 22 35 18 42M36 27 39 36 46 42'],
    stand:['M26 16 21 23 19 29M38 16 42 23 43 30','M29 27 28 35 27 43M35 27 37 35 38 43'],
    seat:['M26 16 22 24 16 21M38 16 35 23 29 20','M28 27 18 30 16 41M35 27 28 32 27 43'],
    kneel:['M26 16 20 22 19 29M38 16 34 23 30 26','M29 27 22 37 32 38M36 27 32 39 44 40']
   }[pose];
   return ln(legs,dark,7)+ln(legs,rim,4)+ln(legs,iron,1)+ln(arms,dark,6)+ln(arms,rim,3.5)+
    p('M25 14H39L38 23 36 28H28L26 23Z',rim,edge,2)+ln('M29 17H35M30 20H34',paper,2)+
    ln('M28 25H36',dark,3)+ring(32,9,6,paper,iron)+ln('M28 10L33 11',dark,3)+
    (pack?p('M38 13 44 10 48 13V26L40 28Z','#518bca',edge)+ln('M41 14V23','#a8d3fb',2):'');
  }
  function wrecks(nums,pose,angle,pack=false){
   const body=droid(pose,pack);
   const model=pose==='flat'?group('translate(2.56 1.92) scale(.92)',body):body;
   add(nums.map(n=>'Robot '+String(n).padStart(2,'0')),tilt(angle,model));
  }
  wrecks([1,5,7,8,18,30,42],'flat',59);
  wrecks([2,4,17,29],'seat',-16);
  wrecks([3,39,40,41],'kneel',-20,true);
  wrecks([9,21,33,45,46,50,51,52,59,61,63],'stand',0);
  wrecks([10,22,34],'stand',180);
  wrecks([11,12,13,23,24,25,35],'flat',-104);
  wrecks([14,15,20,26,27,32],'flat',-146);
  wrecks([16,28],'kneel',-10);
  wrecks([19,31,43,'Full'],'flat',79);
  wrecks([36,37,38,44],'flat',-113,true);
  wrecks([47,48,49,53,55,57],'seat',-7);
  wrecks([54,56,58],'seat',-7,true);
  wrecks([60,62,64],'stand',5,true);
  add(['Broken Robot','Mechanical Light Broken A','Mechanical Light Broken B'],tilt(62,droid('flat')));

  // Static ID mappings take precedence over the broad wire and trash families.
  const refuse=p('M12 39Q9 25 31 13L35 3 43 6 39 13Q56 20 50 38L36 44Z',dark,iron)+
    p('M14 36Q17 23 30 18L22 35 36 41ZM36 17Q49 22 47 34Z','#435361','none')+
    ln('M28 13 41 16M22 26 31 18',rim,2);
  family('Trash Trash',refuse);
  add(['Trash Bag','Wrapped General Trash','Trash Wrapped General Trash',
   ...['01','02','03','04','05','07','08','13'].map(n=>'Trash Trash '+n)],refuse);
  add(['Trash Trash 00','Plastic Crate'],p('M13 16 37 6 56 18 52 37 29 44 10 31Z',iron,rim)+
    p('M15 21 31 13 50 28 32 42 17 34Z','#b17431',gold)+ln('M6 22 15 10 25 18M31 14 38 21 55 10',paper,3));
  const wireBundle=ln('M10 35Q4 20 29 17C57 12 58 37 35 39S3 28 16 24L50 16',gold,4)+
    ln('M7 23C12 5 56 14 50 29S14 41 18 25L40 6','#86bcef',3)+
    ln('M17 6 48 29Q52 38 22 33T15 16L40 31','#e28346',4)+ln('M12 8 36 32 58 31M12 34 21 26',paper,2)+
    ln('M5 26 10 23M49 31 57 34M16 8 20 11',iron,4);
  add(['Trash Trash 06','Trash Trash 09','Trash Trash 10','Trash Trash 11',
   'Trash Wires','Electric wires','Wires','Stripped wires','Tangled wires'],wireBundle);
  add(['Trash Discarded Fabrics','Discarded Fabrics'],p('M4 35 10 14 22 20 40 11 60 28 53 39 29 41Z','#baad9e',iron)+
    p('M5 26 18 14 32 21 51 11 56 25 40 27 24 37Z','#ecd2b0',rim)+ln('M8 21 19 25 31 27M39 37 51 31','#cb8061',4)+
    ln('M12 29 25 32 38 24 44 17',paper,4));
  add(['Ultra Tech Scrap','Ultra Tech Scraps'],tilt(22,p('M12 7H52V30H12Z',iron,rim)+ln('M14 11H50M19 8V24M45 8V24',paper,3)+
    ring(22,31,11,iron,gold,3)+ring(22,31,6,'#fcf9b6',paper,3)+ring(43,28,13,iron,gold,3)+ring(43,28,7,'#fff2a3',paper,4)));
  add(['Trash Glass Trash','Glass Trash'],tilt(-26,p('M23 18H41V42H23Z','#889080',rim)+
    ring(32,17,13,'#747962')+ring(32,17,9,rim,iron,3)+ln('M33 17 39 15M42 19 55 22',dark,3)+ln('M27 34V39',paper,3)));

  const deck=p('M6 15 24 7 58 15V31L41 41 6 31Z',iron)+p('M6 15 24 6 58 15 41 26Z',rim)+
    p('M41 26 58 15V31L41 41Z',edge)+ln('M10 20 36 28',paper);
  add(['Trash Electronic Parts','Broken Hard Drive'],deck+ln('M16 15 27 10 45 15M10 28 37 36',iron,3));
  add(['Trash Tech 00','Broken Gaming Apparatus'],deck+repeat(5,i=>ln('M'+(16+4*i)+' '+(16+i)+'l9 -5',iron,2))+
    ln('M44 30 54 23M19 26 28 29',dark,3));
  add(['Trash Tech 01','Broken Wireless Device'],group('translate(0 13) scale(1 .7)',deck)+
    ln('M14 30 10 6M30 23V3',dark,5)+ln('M14 30 10 6M30 23V3',iron,2)+ln('M20 28 46 20','#416e9c',6));
  add(['Trash Tech 02','Broken Disk Drive'],deck+p('M18 15 27 11 45 16 37 21Z',dark,iron)+ln('M23 15 32 17','#477452',3));
  add(['Trash Tech 05','Worn out Film Reel'],group('translate(0 7) scale(1 .75)',
   ring(32,25,21,dark,iron,3)+ring(32,21,21,rim,iron)+spin(90,4,oval(32,8,8,4,dark,iron))+ring(32,23,6,edge)));
  add(['Trash Tech 06','Used Air Filter'],tilt(-24,p('M12 13H52V35H12Z',rim,iron)+
    repeat(7,i=>ln('M'+(14+5*i)+' 16l4 15',iron,2))+ln('M13 20H50M13 26H50',dark,1.5)+
    oval(52,24,6,11,iron)+oval(12,24,7,11,dark)));
  add(['Boulder','Large Rock','Rock'],p('M4 32 14 13 35 5 49 12 59 34 41 43 17 41Z',iron,rim)+
   p('M14 14 35 6 49 12 31 22Z',rim,'none')+p('M31 22 49 12 58 34 41 42Z',edge,'none'));
  family('Rock Single',p('M6 34 16 14 34 5 51 14 57 34 40 42 18 40Z',iron,rim)+p('M16 14 34 5 51 14 31 23Z',rim,'none'));
 }

 // Specific variants win over family defaults, e.g. different-size cells,
 // both numbered teddies and individual cartridge labels.
 const prefixes=[...families.keys()].sort((a,b)=>b.length-a.length);
 function render(name){
  const id=key(name);
  if(art.has(id))return art.get(id);
  const group=prefixes.find(prefix=>id.startsWith(prefix));
  return group?families.get(group):art.get('crate');
 }
 return Object.freeze({render,aliases:name=>searchNames.get(key(name))});
})();
