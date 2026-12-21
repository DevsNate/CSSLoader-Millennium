// Applies backend/main.lua's patch to the installed Steam client's UI code (sp.js
// in older builds, hashed chunk~*.js files since December 2026) the way
// Millennium's loopback engine does, together with SteamGridDB's on the same
// spot if that repo is next to this one, and runs the patched CreatePopup tail.
// Set STEAM_PATH if Steam isn't in the default folder.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createBackend } from './lib/lua-backend.mjs';

const steam = process.env.STEAM_PATH ?? 'C:/Program Files (x86)/Steam';
const uiPath = join(steam, 'steamui');
const uiFiles = existsSync(uiPath) ? readdirSync(uiPath).filter((name) => name.endsWith('.js')) : [];
if (!uiFiles.length) {
  console.log(`Serve patch check skipped: no Steam UI code in ${uiPath}.`);
  process.exit(0);
}

// Chunk files are ES modules, sp.js is a classic script.
const tmp = mkdtempSync(join(tmpdir(), 'css-loader-serve-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const assertParses = (name, text) => {
  if (!/^\s*(?:import|export)\b/m.test(text)) {
    assert.doesNotThrow(() => new vm.Script(text, { filename: name }), `the patched ${name} must parse`);
    return;
  }
  const file = join(tmp, `${name.replace(/[^\w.-]/g, '_')}.mjs`);
  writeFileSync(file, text);
  assert.doesNotThrow(() => execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' }), `the patched ${name} must parse`);
};

// What a backend's patches look like to Millennium.
const luaPatches = (file) => {
  const backend = createBackend().start(readFileSync(file, 'utf8'));
  backend.run(`
local out = {}
for _, p in ipairs(plugin.patches) do
  local t = {}
  for _, x in ipairs(p.transforms) do t[#t+1] = {x.match, x.replace} end
  out[#out+1] = {p.file, p.find, t}
end
__patches = out`);
  // Strings and nested lists, without a JSON object in between.
  const read = (path) => {
    if (backend.evaluate(`type(${path})`) === 'string') return backend.evaluate(path);
    const list = [];
    const length = Number(backend.evaluate(`#${path}`));
    for (let index = 1; index <= length; index++) list.push(read(`${path}[${index}]`));
    return list;
  };
  return read('__patches');
};

// Millennium's expand_self and re2_to_rust_rep; JS replacement strings share Rust's `$N` and `$$`.
const replacement = (text, id) => text
  .replaceAll('#{{self}}', `window.PLUGIN_LIST['${id}']`)
  .replace(/\$|\\(\d)/g, (match, digit) => (digit ? `$${digit}` : '$$'));

// The one UI file a patch's find matches in, among those its file pattern selects.
const locate = (file, find) => {
  const names = uiFiles.filter((name) => new RegExp(file).test(name));
  assert.ok(names.length, `the file pattern must select Steam's UI code: ${file}`);
  const hits = names.flatMap((name) => {
    const count = [...readFileSync(join(uiPath, name), 'utf8').matchAll(new RegExp(find, 'g'))].length;
    return count ? [{ name, count }] : [];
  });
  assert.equal(hits.reduce((sum, hit) => sum + hit.count, 0), 1, `find must match once across ${names.length} files: ${find}`);
  return hits[0].name;
};

const apply = (code, patches, id, name) => {
  for (const [file, find, transforms] of patches) {
    if (!new RegExp(file).test(name)) continue;
    const found = new RegExp(find).exec(code);
    assert.ok(found, `find must match ${name}: ${find}`);
    let region = found[0];
    for (const [match, replace] of transforms) {
      assert.ok(new RegExp(match).test(region), `transform must match: ${match}`);
      region = region.replace(new RegExp(match, 'g'), replacement(replace, id));
    }
    code = code.slice(0, found.index) + region + code.slice(found.index + found[0].length);
  }
  return code;
};

const own = fileURLToPath(new URL('../../backend/main.lua', import.meta.url));
const patches = luaPatches(own);
assert.equal(patches.length, 1);
// Millennium v3.6.2 stops Steam from starting if the whole patch list outgrows
// a pipe of about 4 KB, so this has to stay small and fixed.
const patchBytes = patches[0][0].length + patches[0][1].length + patches[0][2].flat().join('').length;
assert.ok(patchBytes < 500, `the patch must stay small: ${patchBytes} bytes`);
// Rust's regex crate has no lookarounds or backreferences; one bad pattern drops every plugin's patches.
assert.ok(!/\(\?[=!<]|\\[1-9]/.test(patches[0][0]), 'the file pattern must be a plain Rust regex');
assert.ok(new RegExp(patches[0][0]).test('sp.js') && new RegExp(patches[0][0]).test('chunk~1fa4b8f2ff.js'), 'old and new UI file names');
const uiName = locate(patches[0][0], patches[0][1]);
const original = readFileSync(join(uiPath, uiName), 'utf8');

let patched = apply(original, patches, 'css-loader', uiName);
assert.ok(!/\$\d|\\\d/.test(patches[0][2].flat().join('').replace(/\\1/g, '')), 'no stray group references');
// Plugins are applied by name, so css-loader comes before steamgriddb.
const sgdb = fileURLToPath(new URL('../../../SteamGridDB-Millennium/backend/main.lua', import.meta.url));
let coexists = false;
if (existsSync(sgdb)) {
  const theirs = luaPatches(sgdb).filter(([, , transforms]) => transforms.some(([match]) => match.includes('popup')));
  patched = apply(patched, theirs, 'steamgriddb', uiName);
  coexists = true;
  assert.ok(patched.includes("window.PLUGIN_LIST['steamgriddb']"), 'SteamGridDB\'s patch must still apply');
}
assert.ok(patched.includes('__cssLoaderBoot'), 'our hook must survive');

// The patched file must still parse.
assertParses(uiName, patched);

// The hook itself, without Steam, reading the startup script from a fake localStorage.
const hook = /\(window\.__cssLoaderBoot\|\|[\s\S]*?\}\(\)\)\)\(arguments\[0\],([\w$]+)\)/.exec(patched);
assert.ok(hook, 'the hook must be findable in the patched code');
const expression = hook[0].slice(0, hook[0].lastIndexOf('(arguments[0],'));
// Nothing may wait on Millennium: a synchronous request to millennium.ftp froze
// Steam when Millennium's worker threads were busy (backend/main.lua).
assert.ok(!/XMLHttpRequest|fetch\(|millennium\.ftp/.test(expression), 'the hook makes no request');
const reads = [];
const storage = (value) => ({ getItem(key) { reads.push(key); if (value instanceof Error) throw value; return value; } });
const build = (target, value) => new Function('window', 'localStorage', `return ${expression};`)(target, storage(value));

const target = {};
const script = '(function(n,w){w.push(n)})';
const run = build(target, script);
assert.deepEqual(reads, ['css-loader:startup'], 'one read, when the hook is first defined');
const seen = [];
run('SP Desktop_uid0', seen);
assert.deepEqual(seen, ['SP Desktop_uid0'], 'the kept script handles the window');
assert.equal(new Function('window', 'localStorage', `return ${expression};`)(target, storage(null)), run, 'it is read only once');
for (const value of [null, '', 'not javascript(', 'undefined', '42', new Error('storage unavailable')]) {
  const cold = {};
  const fallback = build(cold, value);
  assert.doesNotThrow(() => fallback('SP Desktop_uid0', {}), `nothing kept, or something bad, means no styles, not an error: ${value}`);
  const late = [];
  cold.PLUGIN_LIST = { 'css-loader': { popupCreated: name => late.push(name) } };
  fallback('Steam', {});
  fallback('Steam again', {});
  assert.deepEqual(late, ['Steam', 'Steam again'], 'later windows still reach the loaded plugin');
}

console.log(`Serve patch check passed against the installed ${uiName} (${patchBytes} bytes)${coexists ? ', together with SteamGridDB\'s patch' : ''}.`);
