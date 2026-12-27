// Watchkeeper. Local game data stays on this computer. Only an explicit
// update check requests public release metadata from the GitHub API.
'use strict';
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const {createHash}=require('node:crypto'),{spawn}=require('node:child_process');
const {parseSaveAsync}=require('./save.cjs');
const join=path.join, env=process.env,exists=fs.existsSync;
const port=Number(env.WATCH_PORT||47637), host='127.0.0.1:'+port, url='http://'+host;
function safe(fn,fallback=null){try{return fn()}catch{return fallback}}
const opts=safe(()=>JSON.parse(fs.readFileSync(join(__dirname,'settings.json'),'utf8').replace(/^\uFEFF/,'')),{});
const primary=join(env.LOCALAPPDATA||'','Voyage','Saved');
const profile=join(env.USERPROFILE||'','AppData','Local','Voyage','Saved');
const root=exists(primary)||!exists(profile)?primary:profile;
const saves=env.WATCH_SAVES||opts.saves||join(root,'SaveGames');
const appFolder='Voyage', binary=join('Voyage','Binaries','Win64');
function locate(){
 if(env.WATCH_GAME||opts.game) return env.WATCH_GAME||opts.game;
 const libs=new Set([join(env['ProgramFiles(x86)']||'C:\\Program Files (x86)','Steam'),join(env.ProgramFiles||'C:\\Program Files','Steam')]);
 for(const base of libs){
  const txt=safe(()=>fs.readFileSync(join(base,'steamapps','libraryfolders.vdf'),'utf8'),'');
  for(const [,dest] of txt.matchAll(/"path"\s+"([^"]+)"/gi))libs.add(dest.replace(/\\\\/g,'\\'));
  const game=join(base,'steamapps','common',appFolder);
  if(exists(join(game,binary)))return game;
 }
 return '';
}
const game=locate(),mods=game&&join(game,binary,'ue4ss','Mods');
const candidates=env.WATCH_FEED?[env.WATCH_FEED]:[opts.feed,join(root,'watchkeeper.json'),mods&&join(mods,'Watchkeeper','watchkeeper.json')].filter(Boolean);
function scan(){
 const dirs=[saves,...safe(()=>fs.readdirSync(saves,{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>join(saves,d.name)),[])];
 const out=[];
 for(const dir of dirs)for(const name of safe(()=>fs.readdirSync(dir),[])){
  const match=name.match(/(?:^|_)(AutoSave_)?(\d+)\.sav$/i);
  if(!match)continue;
  const file=join(dir,name), stat=safe(()=>fs.lstatSync(file));
  if(!stat?.isFile())continue;
  const id=createHash('sha256').update(file).digest('hex').slice(0,14);
  const label=match[1]?'Autosave':'Manual '+(Number(match[2])+1);
  out.push({id,label,file,at:stat.mtimeMs,size:stat.size,tag:id+'-'+stat.mtimeMs+'-'+stat.size});
 }
 return out.sort((a,b)=>b.at-a.at);
}
function vec(pt){
 if(!pt||![pt.x,pt.y].every(v=>Number.isFinite(v)&&Math.abs(v)<2e8))return null;
 return {x:pt.x/10000,y:pt.y/10000,z:Number.isFinite(pt.z)?pt.z/100:null,yaw:Number.isFinite(pt.yaw)?pt.yaw:null};
}
const fresh=(now,at)=>Number.isFinite(at)&&Math.abs(now-at)<5500;
const seenFeeds=new Map();
let latest=null;
function readFeed(file,now){
 const fd=fs.openSync(file,'r');
 let before,bytes;
 try{
  before=fs.fstatSync(fd);
  if(!before.isFile()||before.size<2||before.size>524288||!fresh(now,before.mtimeMs))return;
  // The Lua writer truncates in place. Never consume a partial or changing file.
  bytes=Buffer.allocUnsafe(before.size);
  if(fs.readSync(fd,bytes,0,bytes.length,0)!==bytes.length)return;
  const after=fs.fstatSync(fd);
  if(before.size!==after.size||before.mtimeMs!==after.mtimeMs)return;
 }finally{fs.closeSync(fd)}
 // Compare bytes as well as time. Two writes may have identical timestamps.
 if(seenFeeds.get(file)?.equals(bytes))return;
 const raw=JSON.parse(bytes.toString('utf8'));
 if(!raw||!Number.isFinite(raw.at))return;
 const sourceAt=raw.at*1000, stamp=Math.trunc(before.mtimeMs), seq=raw.seq;
 if(!fresh(now,sourceAt)||seq!=null&&(!Number.isSafeInteger(seq)||seq<=0))return;
 const player=vec(raw.player),boat=vec(raw.boat),runner=vec(raw.runner),session=raw.session??null;
 if(!player)return;
 if(runner)runner.speed=Number.isFinite(raw.runner.speed)?raw.runner.speed:null;
 seenFeeds.set(file,bytes);
 let at=sourceAt;
 if(latest&&fresh(now,latest.stamp)){
  if(stamp<latest.stamp)return;
  if(seq!=null&&latest.seq!=null&&latest.session===session&&seq<=latest.seq)return;
 }
 if(seq!=null){
  // seq orders samples, it does not measure time. Use UTC file time for dt.
  at=stamp;
  if(latest&&fresh(now,latest.at)&&session===latest.session&&at<=latest.at)at=latest.at+1;
 }
 // Keep a sequence watermark even for an idle pawn on the title screen.
 const idle=!boat&&!runner&&player.x===0&&player.y===0&&player.z===0&&player.yaw===0;
 const value=idle?null:{at,player,boat,runner,vessel:raw.vessel??null,quests:raw.quests??null,session};
 if(value&&typeof raw.gameTime==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(raw.gameTime)){
   value.gameTime=raw.gameTime;
   for(const key of ['sunZ','moonZ'])if(Number.isFinite(raw[key])&&Math.abs(raw[key])<=1)value[key]=raw[key];
  }
 if(value&&seq!=null)value.seq=seq;
 latest={file,stamp,sourceAt,seq,at,session,value};
}
function position(){
 const now=Date.now();
 for(const file of candidates)safe(()=>readFeed(file,now));
 return latest&&fresh(now,latest.stamp)&&fresh(now,latest.sourceAt)&&fresh(now,latest.at)?latest.value:null;
}
// Cargo is a separate, slow snapshot. Never scan or return it on /api/live.
let cargo=null;
function inventory(live){
 if(typeof live?.session!=='string'||!live.session.trim())return cargo=null;
 const file=join(path.dirname(latest.file),'watchkeeper-inventory.json');
 const now=Date.now(),recent=ms=>Math.abs(now-ms)<8000;
 if(cargo&&(cargo.file!==file||cargo.data.session!==live.session||
    !recent(cargo.stamp)||!recent(cargo.data.at*1000)))cargo=null;
 const fallback=cargo?.data??null;
 try{
  // The exporter can be partway through truncating and replacing the JSON.
  // A short read must not refresh the original snapshot's expiration time.
  if(!fs.lstatSync(file).isFile())return cargo=null;
  const fd=fs.openSync(file,'r');
  let before,buf;
  try{
   before=fs.fstatSync(fd);
   if(!before.isFile()||before.size>1048576||!recent(before.mtimeMs))return cargo=null;
   if(before.size<2)return fallback;
   buf=Buffer.allocUnsafe(before.size);
   if(fs.readSync(fd,buf,0,buf.length,0)!==buf.length)return fallback;
   const after=fs.fstatSync(fd);
   if(before.size!==after.size||before.mtimeMs!==after.mtimeMs)return fallback;
  }finally{fs.closeSync(fd)}
  const data=JSON.parse(buf.toString('utf8'));
  if(data?.session!==live.session||!Number.isSafeInteger(data.at)||!recent(data.at*1000)||
     !(Array.isArray(data.backpack)||Array.isArray(data.boxes)||typeof data.aboard==='boolean'))return cargo=null;
  if(cargo&&data.at<cargo.data.at)return fallback;
  cargo={file,stamp:before.mtimeMs,data};
  return data;
 }catch(e){
  if(e.code==='ENOENT'||e.code==='ENOTDIR')return cargo=null;
  return fallback;
 }
}
function diagnostic(){
 const pathLog=mods&&join(mods,'..','UE4SS.log');
 const failed=!!pathLog&&safe(()=>{
  const f=fs.openSync(pathLog,'r');
  try{const b=Buffer.alloc(8192);fs.readSync(f,b,0,b.length,Math.max(0,fs.fstatSync(f).size-b.length));return /Fatal (?:Error|Exception)/i.test(b.toString());}
  finally{fs.closeSync(f)}
 },false);
 return {game:!!game,loader:!!mods&&exists(join(mods,'..','UE4SS.dll')),bridge:!!mods&&exists(join(mods,'Watchkeeper','Scripts','main.lua')),failed};
}
const cache=new Map();
function decode(slot){
 if(cache.has(slot.tag))return cache.get(slot.tag);
 if(slot.size<32||slot.size>192*1024*1024)throw Error('Save size outside supported range');
 const p=new Promise((ok,no)=>{
  const job=new Worker(__filename,{workerData:slot});
  const timer=setTimeout(()=>{job.terminate();no(Error('Timeout'))},30000);
  job.once('message',ok);job.once('error',no);
  job.once('exit',c=>{clearTimeout(timer);if(c)no(Error('Stopped'))});
 });
 cache.set(slot.tag,p);p.catch(()=>cache.delete(slot.tag));
 if(cache.size>4)cache.delete(cache.keys().next().value);
 return p;
}
const whitelist={'/':'index.html','/app.js':'app.js','/ports.js':'ports.js','/chart.js':'chart.js','/style.css':'style.css','/mark.svg':'mark.svg','/ship.svg':'ship.svg','/helm.js':'helm.js','/cargo.js':'cargo.js','/cargo.css':'cargo.css','/dashboard.js':'dashboard.js','/deck.js':'deck.js','/deck.css':'deck.css','/layout-grid.js':'layout-grid.js','/layout.js':'layout.js','/layout.css':'layout.css','/layout-panels.css':'layout-panels.css','/release.js':'release.js','/updates.js':'updates.js','/updates.css':'updates.css'};
const releases=require('./release.js');
for(const name of ['feedback-model.js','feedback.js','feedback.css','report-model.js','hotkey.js','item-icons.js','item-icons.css','chart-skin.js','dark-helm.css','field.css','field.js','instruments.css','instruments.js','onboard.css','onboard.js'])whitelist['/'+name]=name;
const updateInfo={version:require('./package.json').version,repository:releases.repository(env.WATCHKEEPER_REPOSITORY||'')};
let checking=false;
async function checkUpdates(repo,fetcher=fetch){
 if(!repo||releases.repository(repo)!==repo||updateInfo.repository&&repo!==updateInfo.repository)return {error:'invalid'};
 if(checking)return {error:'busy'};
 checking=true;
 try{
  const response=await fetcher('https://api.github.com/repos/'+repo+'/releases?per_page=50',{
   method:'GET',redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(10000),
   headers:{'User-Agent':'Watchkeeper-Update-Check/1.0','Accept':'application/vnd.github+json'}
  });
  if(response.status!==200){
   await response.body?.cancel();
   return {error:response.status===404?'missing':[403,429].includes(response.status)?'limit':'unavailable'};
  }
  const parts=[];let bytes=0;
  for await(const chunk of response.body){
   bytes+=chunk.byteLength;
   if(bytes>2097152)return {error:'invalid'};
   parts.push(chunk);
  }
  const rows=JSON.parse(Buffer.concat(parts).toString('utf8'));
  return Array.isArray(rows)?rows:{error:'invalid'};
 }catch(e){return {error:e.name==='TimeoutError'?'timeout':'unavailable'}}
 finally{checking=false}
}
function serve(){
 const server=http.createServer(async(req,res)=>{
  const send=(type,data,code=200)=>{
   res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
    'Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
    'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});
   res.end(data);
  };
  const json=(v,c)=>send('application/json',JSON.stringify(v),c);
  if(req.headers.host!==host||(req.headers.origin&&req.headers.origin!==url)||req.method!=='GET'||(req.headers['sec-fetch-site']==='cross-site'&&req.url!=='/'))return json({},403);
  try{
   const u=new URL(req.url,url),route=u.pathname;
   if(Object.hasOwn(whitelist,route)){
    const asset=whitelist[route];
    return send(({html:'text/html',js:'text/javascript',css:'text/css',svg:'image/svg+xml'})[asset.split('.').pop()],fs.readFileSync(join(__dirname,asset)));
   }
   if(route==='/api/update-info')return json(updateInfo);
   if(route==='/api/updates'){
    if(req.headers['x-watchkeeper-check']!=='1')return json({},403);
    return json(await checkUpdates(u.searchParams.get('repo')));
   }
   if(route==='/api/live')return json(position());
   if(route==='/api/state'){
    const live=position();
    return json({app:'watchkeeper',slots:scan().map(({file,...s})=>s),live,inventory:inventory(live),diagnostic:diagnostic()});
   }
   if(route==='/api/save'){
    const slot=scan().find(s=>s.tag===u.searchParams.get('tag'));
    if(!slot)return json({error:'Save changed. Retrying…'},409);
    const data=await decode(slot);
    return json(data);
   }
   return json({},404);
  }catch(err){console.error('Read failed:',err.message);return json({error:'Could not read this save. It may still be writing or use an unsupported format.'},422)}
 });
 server.on('error',async e=>{
  if(e.code==='EADDRINUSE'){
   const active=await fetch(url+'/api/state',{signal:AbortSignal.timeout(1500)}).then(r=>r.json()).catch(()=>null);
   if(active?.app==='watchkeeper'){openWindow();return}
  }
  console.error('Cannot start local viewer:',e.message);process.exitCode=1;
 });
 server.listen(port,'127.0.0.1',()=>{
  console.log('\n  WATCHKEEPER   /   The Last Caretaker\n\n  Local viewer   '+url+'\n  Keep this window open while playing. Close it to stop syncing.\n');
  openWindow();
 });
 return server;
}
function openWindow(){
 if(env.WATCH_NO_OPEN||process.platform!=='win32')return;
 const browsers=[join(env['ProgramFiles(x86)']||'','Microsoft','Edge','Application','msedge.exe'),join(env.ProgramFiles||'','Google','Chrome','Application','chrome.exe')];
 const exe=browsers.find(exists);
 const p=exe?spawn(exe,['--app='+url,'--window-size=1430,900'],{detached:true,stdio:'ignore'}):spawn('explorer.exe',[url],{detached:true,stdio:'ignore'});
 p.on('error',()=>console.log('Open '+url+' in a browser.'));p.unref();
}
async function loadInWorker(slot){
 const data=await parseSaveAsync(fs.readFileSync(slot.file));
 const st=fs.statSync(slot.file);
 if(st.size!==slot.size||st.mtimeMs!==slot.at)throw Error('Save changed while reading.');
 parentPort.postMessage(data);
}
if(!isMainThread)loadInWorker(workerData).catch(e=>{setImmediate(()=>{throw e})});
else if(require.main===module)serve();
module.exports={position,scan,diagnostic,locate,serve,checkUpdates};

