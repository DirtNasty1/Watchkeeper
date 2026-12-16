// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// The host calls ready after the first successful navigation and any update.
// Browser-only sessions have no system shortcuts and keep the button hidden.
function makeDashboardHotkey({$,modal,icon,get,set,toast}){
 const button=$('#singleMonitor');
 const choices=new Map([['f8','F8'],['f7','F7'],['ctrl-alt-w','Ctrl + Alt + W'],
  ['ctrl-shift-space','Ctrl + Shift + Space'],['off','Off']]);
 let ready=false,active='off',pending=false,warning='';
 function stored(){
  const key=get('dashboardKey','off');
  return choices.has(key)?key:'off';
 }
 function refresh(){
  const enabled=active!=='off',key=choices.get(active);
  button.hidden=!ready;
  button.classList.toggle('on',enabled);
  button.classList.toggle('keyFailed',!!warning&&!enabled);
  button.title=warning||('Single monitor'+(enabled?' · '+key+' to show or hide Watchkeeper':' · Set up a dashboard shortcut'));
  $('#monitorLabel').textContent=enabled?key:warning?'Check shortcut':'Single monitor';
 }
 function errorText(reason){
  return reason==='conflict'?'That shortcut is already in use. Choose another one.':
   reason==='busy'?'Finish updating Watchkeeper before changing the shortcut.':
   'Could not set the shortcut. Open Watchkeeper from the taskbar and try again.';
 }
 function report(){
  refresh();
  const message=$('#dashboardKeyMessage');
  if($('#dialog').open&&message)message.textContent=warning;
  else if(warning)toast(warning);
 }
 async function apply(key,remember){
  if(!ready||pending||!choices.has(key))return;
  const save=$('#saveDashboardKey'),select=$('#dashboardKey');
  pending=true;
  if(save)save.disabled=true;
  if(select)select.disabled=true;
  try{
   const headers={'X-Watchkeeper-Hotkey':'1'};
   if(!remember)headers['X-Watchkeeper-Restore']='1';
   const response=await fetch('/api/dashboard-hotkey?key='+key,{method:'POST',cache:'no-store',
    headers,signal:AbortSignal.timeout(5000)});
   if(!response.ok)throw Error();
   const result=await response.json();
   if(!choices.has(result.key))throw Error();
   active=result.key;
   warning=result.status==='ok'&&active===key?'':errorText(result.status);
   if(!warning&&remember){
    set('dashboardKey',active);
    if(save===$('#saveDashboardKey')&&$('#dialog').open)$('#dialog').close();
    toast(active==='off'?'Dashboard shortcut off':choices.get(active)+' · Show or hide Watchkeeper in game');
   }
  }catch{warning=errorText('error')}
  finally{
   pending=false;
   if(save)save.disabled=false;
   if(select)select.disabled=false;
   report();
  }
 }
 function open(){
  if(!ready||pending)return;
  const choice=active!=='off'?active:stored()!=='off'?stored():'f8';
  modal('Single monitor',`<div class="keySetup">
   <p>Press your shortcut in The Last Caretaker to open the full dashboard. Press it again to return to the game.</p>
   <label for="dashboardKey">${icon('monitor')} Dashboard shortcut</label>
   <select class="box" id="dashboardKey" aria-describedby="dashboardKeyMessage">
    ${[...choices].map(([key,label])=>`<option value="${key}"${key===choice?' selected':''}>${label}</option>`).join('')}
   </select>
   <div id="dashboardKeyMessage" role="alert"></div>
   <p>Keep Watchkeeper running. For the smoothest switch, use borderless or windowed mode in the game. Choose Off to release the shortcut.</p>
   <div class="keyActions"><button class="secondary" data-action="close">Cancel</button>
    <button class="primary" id="saveDashboardKey" data-action="saveDashboardKey">Save shortcut</button></div>
   </div>`);
  $('#dashboardKey').value=choice;
  $('#dashboardKeyMessage').textContent=warning;
 }
 window.watchkeeperHotkeyReady=()=>{
  if(ready||window.location?.origin!=='https://watchkeeper.invalid')return;
  ready=true;refresh();
  const key=stored();
  if(key!=='off')return apply(key,false);
 };
 window.watchkeeperHotkeyError=reason=>{
  if(!ready)return;
  active='off';warning=errorText(reason);report();
 };
 refresh();
 return {open,save:()=>apply($('#dashboardKey')?.value,true)};
}
