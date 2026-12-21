// SPDX-License-Identifier: GPL-3.0-or-later
// Runs the Python inside .github/workflows/discord-release.yml with GitHub and
// Discord replaced by fakes. Network connections are blocked: nothing is sent.
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');

const workflow=fs.readFileSync(path.join(__dirname,'.github/workflows/discord-release.yml'),'utf8').replace(/\r\n/g,'\n');
const block=workflow.match(/python3 <<'PY'\n([\s\S]*?)\n {10}PY\n/);
const script=block?block[1].split('\n').map(line=>line.replace(/^ {10}/,'')).join('\n'):'';

// The fake world: urlopen is replaced and every socket refuses to connect.
const harness=`
import json, os, socket, sys, urllib.request, io
def refuse(*a, **k):
    raise RuntimeError("network blocked in test")
socket.socket.connect = refuse
socket.create_connection = refuse
release = json.load(open(os.environ["FAKE_RELEASE"], encoding="utf-8"))
calls = []
class Reply(io.BytesIO):
    def __enter__(self): return self
    def __exit__(self, *a): return False
def urlopen(request, *a, **k):
    url = request.full_url
    entry = {"url": url, "method": request.get_method(), "headers": dict(request.header_items())}
    if request.data is not None:
        entry["payload"] = json.loads(request.data.decode())
    calls.append(entry)
    json.dump(calls, open(os.environ["FAKE_CALLS"], "w", encoding="utf-8"))
    if url.startswith("https://api.github.com/"):
        return Reply(json.dumps(release).encode())
    if os.environ.get("FAKE_FAIL") and os.environ["FAKE_FAIL"] in url:
        raise OSError("simulated failure for " + url)
    return Reply(json.dumps({"id": "1111"}).encode())
urllib.request.urlopen = urlopen
exec(compile(open(os.environ["WORKFLOW_SCRIPT"], encoding="utf-8").read(), "discord-release.yml", "exec"))
`;

function findPython(){
 for(const [cmd,...pre] of [['python3'],['python'],['py','-3']]){
  const r=spawnSync(cmd,[...pre,'--version'],{encoding:'utf8'});
  if(r.status===0&&/^Python 3\./.test((r.stdout||r.stderr).trim()))return [cmd,pre];
 }
 return null;
}
const python=findPython();
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wk-discord-'));
process.on('exit',()=>fs.rmSync(dir,{recursive:true,force:true}));
fs.writeFileSync(path.join(dir,'workflow.py'),script);
fs.writeFileSync(path.join(dir,'harness.py'),harness);

const HOOK={announce:'https://discord.invalid/api/webhooks/1/announce-secret',downloads:'https://discord.invalid/api/webhooks/2/downloads-secret',changelog:'https://discord.invalid/api/webhooks/3/changelog-secret'};
const SETUP='https://github.com/DirtNasty1/Watchkeeper/releases/download/v9.9.9/Watchkeeper-Setup-9.9.9.exe';
const PAGE='https://github.com/DirtNasty1/Watchkeeper/releases/tag/v9.9.9';
function release(body,extra={}){
 return {tag_name:'v9.9.9',html_url:PAGE,draft:false,body,
  assets:[{name:'Watchkeeper-Windows-9.9.9.zip',browser_download_url:'https://example.invalid/zip'},{name:'Watchkeeper-Setup-9.9.9.exe',browser_download_url:SETUP}],...extra};
}
let run=0;
function announce(rel,env={}){
 const n=++run,relFile=path.join(dir,`release${n}.json`),callFile=path.join(dir,`calls${n}.json`);
 fs.writeFileSync(relFile,JSON.stringify(rel));
 const r=spawnSync(python[0],[...python[1],path.join(dir,'harness.py')],{encoding:'utf8',env:{...process.env,
  PYTHONIOENCODING:'utf-8',FAKE_RELEASE:relFile,FAKE_CALLS:callFile,WORKFLOW_SCRIPT:path.join(dir,'workflow.py'),
  GH_TOKEN:'fake-token',REPO:'DirtNasty1/Watchkeeper',RELEASE_TAG:'v9.9.9',
  ANNOUNCEMENTS:HOOK.announce,DOWNLOADS:HOOK.downloads,CHANGELOG:HOOK.changelog,DOWNLOAD_MESSAGE_ID:'',...env}});
 const calls=fs.existsSync(callFile)?JSON.parse(fs.readFileSync(callFile,'utf8')):[];
 const post=key=>calls.find(c=>c.url.startsWith(HOOK[key]));
 return {status:r.status,out:r.stdout+r.stderr,calls,post,
  announce:post('announce')?.payload.embeds[0],changelog:post('changelog')?.payload.embeds[0],downloads:post('downloads')?.payload.embeds[0]};
}
const units=s=>Buffer.byteLength(s,'utf16le')/2;
const skip=python?false:'Python 3 is not installed';
const live=fs.readFileSync(path.join(__dirname,'release-notes.md'),'utf8').replace(/\r\n/g,'\n');
const patchBullets=live.split(/^## Patch notes[ \t]*\n/m)[1].split(/^## /m)[0].trim().split('\n');

test('The workflow script is found in the YAML',()=>{
 assert.ok(script.includes('def short_notes')&&script.includes('urllib.request.urlopen'),'workflow Python not found');
});

test('Announcement and changelog show only the short patch notes, with the installer and release links',{skip},()=>{
 // As published: a section above Patch notes, Windows line breaks.
 const body=('## ⚠️ Watchkeeper Not Opening? Read This First!\n\n1. Close the game.\n2. Rename `window.json`.\n\n'+live).replace(/\n/g,'\r\n');
 const r=announce(release(body));
 assert.equal(r.status,0,r.out);
 const bullets=patchBullets.join('\n');
 assert.equal(r.announce.description,bullets+`\n\n[Download Windows Installer](${SETUP})\n[Full Release Details](${PAGE})`);
 assert.equal(r.changelog.description,bullets+`\n\n[Full Release Details](${PAGE})`);
 assert.equal(r.changelog.url,PAGE);
 for(const d of [r.announce.description,r.changelog.description]){
  assert.doesNotMatch(d,/\r|Read This First|Report privacy|Before uninstalling|Privacy filtering/);
 }
 assert.equal(r.announce.title,'Watchkeeper v9.9.9 Released!');
 assert.equal(r.changelog.title,'Changelog - v9.9.9');
});

test('The downloads message keeps the automatic installer link and is edited in place when an ID is set',{skip},()=>{
 const fresh=announce(release('## Patch notes\n\n- One.'));
 assert.equal(fresh.post('downloads').method,'POST');
 assert.ok(fresh.post('downloads').url.endsWith('?wait=true'));
 assert.equal(fresh.downloads.description,`**Current version:** v9.9.9\n**Platform:** Windows\n\n[Download Windows Installer](${SETUP})\n\n[View GitHub Release](${PAGE})\n\nExisting users can update directly through Watchkeeper.`);
 assert.match(fresh.out,/DOWNLOAD MESSAGE ID: 1111/);
 const edit=announce(release('## Patch notes\n\n- One.'),{DOWNLOAD_MESSAGE_ID:'42'});
 assert.equal(edit.post('downloads').method,'PATCH');
 assert.equal(edit.post('downloads').url,HOOK.downloads+'/messages/42');
});

test('Oversized notes with emojis keep whole bullets only and point to the full notes',{skip},()=>{
 const bullets=Array.from({length:80},(_,i)=>`- 🚀 Change ${i} with emojis 🧭✨ and a long sentence that must never be cut in the middle of a word or a thought, ending here ${i}.`);
 const r=announce(release('## Patch notes\r\n\r\n'+bullets.join('\r\n')+'\r\n\r\n## Other\r\n\r\nDetails.'));
 assert.equal(r.status,0,r.out);
 for(const [embed,links] of [[r.announce,`\n\n[Download Windows Installer](${SETUP})\n[Full Release Details](${PAGE})`],[r.changelog,`\n\n[Full Release Details](${PAGE})`]]){
  const d=embed.description;
  assert.ok(units(d)<=4096,'within the Discord description limit: '+units(d));
  assert.ok(d.endsWith('\n\nMore details are in the full release notes.'+links),'shortened note and links at the end');
  const shown=d.split('\n\nMore details')[0].split('\n');
  assert.ok(shown.length>5&&shown.length<bullets.length);
  shown.forEach((line,i)=>assert.equal(line,bullets[i],'every shown bullet is complete and in order'));
  assert.doesNotMatch(d,/\r/);
 }
 assert.ok(units(r.announce.description)+units(r.announce.title)+units(r.announce.footer.text)<=6000,'whole embed within 6000');
});

test('Notes that fit are posted in full, with no shortened note',{skip},()=>{
 const r=announce(release('## Patch notes\n\n- Short 🎉 one.\n- Two.\n\nA closing paragraph.\n\n## Updating\n\nSteps.'));
 assert.equal(r.changelog.description,`- Short 🎉 one.\n- Two.\n\nA closing paragraph.\n\n[Full Release Details](${PAGE})`);
 assert.doesNotMatch(r.announce.description,/More details/);
});

test('A bullet that wraps onto indented lines stays whole',{skip},()=>{
 const r=announce(release('## Patch notes\n\n- First bullet\n  continues here.\n  - A sub-point.\n- Second.'));
 assert.equal(r.changelog.description,`- First bullet\n  continues here.\n  - A sub-point.\n- Second.\n\n[Full Release Details](${PAGE})`);
});

test('Without a Patch notes section, only a pointer and the links are posted, never the whole body',{skip},()=>{
 const r=announce(release('## Something else\n\nA very long body that should never be posted.'));
 assert.equal(r.status,0,r.out);
 assert.equal(r.announce.description,`See the full release notes for this version.\n\n[Download Windows Installer](${SETUP})\n[Full Release Details](${PAGE})`);
 assert.doesNotMatch(r.changelog.description,/very long body/);
 const empty=announce(release(null));
 assert.equal(empty.status,0,empty.out);
 assert.match(empty.changelog.description,/^See the full release notes/);
});

test('A single bullet too long for Discord is left out rather than cut',{skip},()=>{
 const huge='- '+'word '.repeat(1200).trim()+'.';
 const r=announce(release('## Patch notes\n\n'+huge+'\n- Short one.'));
 assert.equal(r.changelog.description,`More details are in the full release notes.\n\n[Full Release Details](${PAGE})`);
});

test('Webhook protections are kept: mentions suppressed, drafts and missing installers refused, URLs never printed',{skip},()=>{
 const r=announce(release('## Patch notes\n\n- Ping @everyone and <@123>.'));
 for(const key of ['announce','downloads','changelog'])assert.deepEqual(r.post(key).payload.allowed_mentions,{parse:[]});
 assert.equal(r.post('announce').headers['User-agent'],'Watchkeeper-Release-Bot');
 const draft=announce(release('## Patch notes\n\n- x',{draft:true}));
 assert.notEqual(draft.status,0);assert.match(draft.out,/Cannot announce a draft release/);
 assert.equal(draft.calls.filter(c=>c.url.includes('discord')).length,0);
 const noSetup=announce(release('## Patch notes\n\n- x',{assets:[]}));
 assert.notEqual(noSetup.status,0);assert.match(noSetup.out,/Windows installer not found/);
 assert.equal(noSetup.calls.filter(c=>c.url.includes('discord')).length,0);
 const failed=announce(release('## Patch notes\n\n- x'),{FAKE_FAIL:'announce-secret'});
 assert.notEqual(failed.status,0);
 assert.match(failed.out,/Discord webhook request failed/);
 assert.doesNotMatch(failed.out,/secret|discord\.invalid/,'no webhook URL in the log');
 const quiet=announce(release('## Patch notes\n\n- x'),{CHANGELOG:''});
 assert.equal(quiet.status,0,quiet.out);
 assert.equal(quiet.post('changelog'),undefined,'an unset webhook is skipped');
});

test('Nothing reaches the network: only the faked GitHub and Discord calls are made',{skip},()=>{
 const r=announce(release('## Patch notes\n\n- x'));
 assert.deepEqual(r.calls.map(c=>c.url.split('?')[0]),['https://api.github.com/repos/DirtNasty1/Watchkeeper/releases/tags/v9.9.9',HOOK.downloads,HOOK.announce,HOOK.changelog]);
});

test('Both descriptions retain every bullet when the final post fits exactly',{skip},()=>{
 const links='[Full Release Details]('+PAGE+')';
 for(const [channel,tail] of [['announce','\n\n[Download Windows Installer]('+SETUP+')\n'+links],['changelog','\n\n'+links]]){
  const last='\n- Fix.';
  const first='- ' + 'x'.repeat(4096-units(tail)-units(last)-2);
  const body=first+last;
  const r=announce(release('## Patch notes\n'+body));
  assert.equal(r.status,0,r.out);
  assert.equal(units(body+tail),4096);
  assert.ok(r[channel].description===body+tail,channel+' dropped a bullet that fit');
 }
});

test('A new top-level or second-level heading ends the notes even with Markdown whitespace',{skip},()=>{
 for(const heading of ['# Updating','   ## Report privacy','##\tBefore uninstalling']){
  const r=announce(release('## Patch notes\r\n- Public change.\r\n\r\n'+heading+'\r\nOther instructions.'));
  assert.equal(r.status,0,r.out);
  for(const embed of [r.announce,r.changelog]){
   assert.ok(embed.description.startsWith('- Public change.\n\n['),heading);
   assert.doesNotMatch(embed.description,/Other instructions/);
  }
 }
});

test('An indented second paragraph stays with its bullet when shortening',{skip},()=>{
 const body='## Patch notes\n- Keep this.\n- Second item.\n\n  ';
 const short=announce(release(body+'More about the second item.'));
 const long=announce(release(body+'x'.repeat(4200)));
 assert.equal(short.status,0,short.out);
 assert.equal(long.status,0,long.out);
 for(const channel of ['announce','changelog']){
  assert.match(short[channel].description,/Second item\.\n\n  More about the second item\./);
  assert.match(long[channel].description,/^- Keep this\.\n\nMore details are in the full release notes\./);
  assert.doesNotMatch(long[channel].description,/Second item/);
  assert.ok(units(long[channel].description)<=4096);
 }
});
