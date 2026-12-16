'use strict';
// Run "node build.cjs" in this folder. Uses the existing local ooz-wasm dependency.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const vm = require('node:vm');
const here = file => path.join(__dirname, file);
const read = file => fs.readFileSync(here(file), 'utf8').replace(/\r\n/g, '\n');
const ooz = '../../node_modules/ooz-wasm/';
assert.equal(JSON.parse(read(ooz + 'package.json')).version, '2.0.0');
const wasm = read(ooz + 'build/ooz.js').match(/base64,([A-Za-z0-9+/=]{15000,})/)[1];
// This exact module exports the symbols mapped in browser.in.js.
assert.equal(crypto.createHash('sha256').update(Buffer.from(wasm, 'base64')).digest('hex'),
  'be3ceea0fc7b4a9ea24715781ea55de9645964a8f2347a1b06c0c859a2eb4bcd');

// Reuse all the current field logic, validation, compression framing and bounds.
// Only the async browser decoder calls and module wrappers differ.
const source = read('../../save.cjs');
const begin = source.indexOf('const MiB =');
const end = source.indexOf('// Oodle saves use a local WebAssembly decoder.');
assert(begin > 0 && end > begin, 'Unexpected parser layout');
let body = source.slice(begin, end);
function swap(oldText, newText) {
  assert.equal(body.split(oldText).length, 2, 'Unexpected parser source near ' + oldText);
  body = body.replace(oldText, () => newText);
}
swap('function unpack(src, decodeOodle) {',
     'async function unpack(src) {\n  let decodeOodle;');
swap('size <= 262144 && n <= 262160 && decodeOodle', 'size <= 262144 && n <= 262160');
swap('This save requires the Oodle decoder. Use parseSaveAsync with ooz-wasm installed.',
     'Oversized Oodle block');
swap('    const block = codec === 2 ?', [
  '    if (codec === 2 && !decodeOodle) decodeOodle = await (oozReady ||= initOoz());',
  '    const block = codec === 2 ?'
].join('\n'));
swap('inflateSync(encoded, {maxOutputLength: size})', 'await inflate(encoded, size)');
swap('function parseSave(buffer, decodeOodle) {', 'async function parseSave(buffer) {');
swap('const b = unpack(buffer, decodeOodle);', 'const b = await unpack(buffer);');
const script = read('browser.in.js').replace('@@WASM@@', () => wasm)
  .replace('/* @@PARSER@@ */', () => body.trimEnd());
assert(!/@@|<\/script|\b(?:import|require|fetch|XMLHttpRequest|eval)\s*\(/i.test(script),
  'Unexpected browser dependency or unexpanded placeholder');
new vm.Script(script, {filename: 'voyage.js'});
fs.copyFileSync(here(ooz + 'LICENSE'), here('ooz-wasm-LICENSE.txt'));
fs.writeFileSync(here('voyage.js'), script);
console.log('Built voyage.js (' + Buffer.byteLength(script) + ' bytes)');
