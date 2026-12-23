'use strict';
// node test.cjs [save-file-or-directory] [expected-save-count]
// Default to the user's actual Voyage saves. Never write, upload or log their data.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const {parseSave, parseSaveAsync} = require('../../save.cjs');
const source = fs.readFileSync(path.join(__dirname, 'voyage.js'), 'utf8');
const compiled = new vm.Script(source, {filename: 'voyage.js'});

function viewer(worker = false) {
  // The VM has standard typed arrays and WebAssembly. Only inject browser APIs.
  const sandbox = {Blob, DecompressionStream, atob};
  if (!worker) sandbox.window = {};
  vm.createContext(sandbox, {codeGeneration: {strings: false, wasm: true}});
  compiled.runInContext(sandbox);
  assert.equal(vm.runInContext('[typeof Buffer, typeof require, typeof fetch, typeof process].join()', sandbox),
    'undefined,undefined,undefined,undefined');
  const decode = (worker ? sandbox : sandbox.window).decodeVoyage;
  assert.equal(typeof decode, 'function');
  return decode;
}
const decode = viewer();
const transfer = object => JSON.parse(JSON.stringify(object));

async function fixtures() {
  // Reuse existing locally generated fixtures, without running the original CLI.
  const text = fs.readFileSync(path.join(__dirname, '../../test-save.cjs'), 'utf8');
  const start = text.indexOf('function int(n)');
  const stop = text.indexOf('for (const data of [raw, framed, compressed])');
  assert(start > 0 && stop > start);
  const {raw, framed, compressed, pack} = vm.runInNewContext(
    text.slice(start, stop) + '\n({raw, framed, compressed, pack})',
    {Buffer, deflateSync: require('node:zlib').deflateSync});
  const expected = parseSave(raw);
  const oodle = pack(framed, 2);
  // Prefix/suffix sentinels verify that byteOffset and byteLength are respected.
  const guarded = new Uint8Array(framed.length + 24).fill(37);
  guarded.set(framed, 11);
  const cases = [raw, guarded.subarray(11, 11 + framed.length), compressed, oodle, oodle];
  const many = await Promise.all(cases.map(bytes => decode(bytes)));
  for (const result of many) assert.deepEqual(transfer(result), expected);
  assert.deepEqual(transfer(await viewer(true)(oodle)), expected);
  assert.equal(guarded[10], 37);
  assert.equal(guarded[11 + framed.length], 37);
  const truncated = compressed.subarray(0, 49 + compressed.readUInt32LE(17));
  const badStream = Buffer.from(compressed);
  badStream[53] ^= 0xff;
  const tooLarge = Buffer.from(compressed);
  const tooSmall = Buffer.from(compressed);
  for (const offset of [25, 41]) {
    tooLarge.writeUInt32LE(0xffffffff, offset);
    tooSmall.writeUInt32LE(17, offset);
  }
  for (const invalid of [null, 'text', new Uint32Array(1), new Uint8Array(0),
    framed.subarray(0,-1), compressed.subarray(0,-1), oodle.subarray(0,-1),
    truncated, badStream, tooLarge, tooSmall]) {
    await assert.rejects(() => decode(invalid));
  }
  assert.deepEqual(transfer(await decode(oodle)), expected, 'Decoder must recover after invalid inputs');
  console.log('Browser fixtures passed for raw, framed, zlib, Oodle, workers, subviews and invalid data.');
}

function getFiles(root) {
  if (!fs.existsSync(root)) return [];
  if (fs.statSync(root).isFile()) return [root];
  return fs.readdirSync(root, {recursive: true, withFileTypes: true})
    // Timestamped account backups also end in digits but are a different
    // archive class. Keep explicit file arguments strict for negative tests.
    .filter(entry => entry.isFile() && !/^Account_/i.test(entry.name) &&
      /(?:^|_)(AutoSave_)?\d+\.sav$/i.test(entry.name))
    .map(entry => path.join(entry.parentPath || entry.path, entry.name)).sort();
}
async function checkReal(file, index) {
  const before = fs.statSync(file);
  const input = fs.readFileSync(file);
  const reference = await parseSaveAsync(input);
  const bytes = new Uint8Array(input);
  const start = performance.now();
  const result = await decode(bytes);
  const elapsed = Math.round(performance.now() - start);
  assert.deepEqual(transfer(result), reference, 'Browser and Node disagree on save ' + index);
  assert.equal(input.equals(bytes), true, 'Viewer changed the source bytes');
  const after = fs.statSync(file);
  assert.equal(after.mtimeMs, before.mtimeMs, 'Save changed during verification');
  assert.equal(after.size, before.size, 'Save size changed during verification');
  const codec = input.readUInt32LE() === 0x9e2a83c1 ? ({2:'Oodle', 3:'zlib'})[input[16]] : 'raw';
  console.log('Save ' + index + ' matches Node exactly. ' + codec + ', build ' + result.build +
    ', ' + elapsed + ' ms in the browser VM.');
}
async function main() {
  await fixtures();
  if (process.argv[2] === '--fixtures') return;
  const candidates = [
    process.env.LOCALAPPDATA,
    process.env.USERPROFILE && path.join(process.env.USERPROFILE, 'AppData', 'Local')
  ].filter(Boolean).map(root => path.join(root, 'Voyage', 'Saved', 'SaveGames'));
  const folder = process.argv[2] || process.env.WATCH_SAVES || candidates.find(p => fs.existsSync(p));
  const files = folder ? getFiles(folder) : [];
  assert(files.length > 0, 'No saves for integration checks. Pass a save directory or file.');
  if (process.argv[3]) assert.equal(files.length, Number(process.argv[3]));
  for (const [i, file] of files.entries()) await checkReal(file, i + 1);
  console.log('All ' + files.length + ' real save comparisons passed.');
}
main().catch(err => { console.error(err); process.exitCode = 1; });
