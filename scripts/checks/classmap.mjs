// engine/classmap.lua: old Steam class names to the module build's, the way
// Millennium's theme_class_remapper rewrites its own themes. A small table for
// the rules, then the bundled one, then the switch on Steam's build.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createBackend } from './lib/lua-backend.mjs';

const lua = createBackend();
const rewrite = (css) => lua.call(`require('engine.classmap').rewrite`, css);

// 21 to 23 characters: the length of an old hashed class name.
const OLD = 'AaaaaaaaaaaaaaaaaaaA1';
const SPLIT = 'BbbbbbbbbbbbbbbbbbbB2';
const UNKNOWN = 'CccccccccccccccccccC3';
const KEYFRAMES = 'DdddddddddddddddddddD4';
const table = {
  build: 1,
  map: { [OLD]: 'new1-', [KEYFRAMES]: 'kf-' },
  multi: { [SPLIT]: ['s1-', 's2-'] },
  names: { DialogButton: ['db-'], Panel: ['p-'] },
};
lua.call(`require('engine.classmap').load`, JSON.stringify(table));
assert.equal(lua.evaluate(`require('engine.classmap').active()`), 'true');

const cases = [
  [`.${OLD}{color:red}`, '.new1-{color:red}', 'a renamed class'],
  [`.${SPLIT} > .x{}`, '.:is(.s1-,.s2-) > .x{}'.replace('.:is', ':is'), 'a class split in two'],
  [`.${UNKNOWN}{}`, `.${UNKNOWN}{}`, 'an unknown old class stays'],
  ['.DialogButton:hover{}', ':is(.DialogButton,.db-):hover{}', 'a readable name keeps itself and gains the new class'],
  ['.Panel{}', '.Panel{}', 'names on too many elements are left alone'],
  [`@media (max-width:10px){.${OLD}{}}`, '@media (max-width:10px){.new1-{}}', 'inside @media'],
  [`.a{background:url(x.${OLD}.png);content:".${OLD}"}`, `.a{background:url(x.${OLD}.png);content:".${OLD}"}`, 'values, strings and url() stay'],
  [`/* .${OLD} */.b{}`, `/* .${OLD} */.b{}`, 'comments stay'],
  [`[class*="${OLD}"]{}`, '[class*="new1-"]{}', 'class attribute selectors'],
  [`.a{animation:${KEYFRAMES} 1s}@keyframes ${KEYFRAMES}{from{opacity:0}}`, '.a{animation:kf- 1s}@keyframes kf-{from{opacity:0}}', 'animation names'],
  [`.a{--x:{.${OLD}}}`, `.a{--x:{.${OLD}}}`, 'custom property blocks stay'],
  [`.a{.${OLD}{}}`, '.a{.new1-{}}', 'nested rules'],
  ['.x{color:red', '.x{color:red', 'unfinished CSS'],
];
for (const [input, expected, label] of cases) assert.equal(rewrite(input), expected, label);

// The bundled table.
lua.run(`require('engine.classmap').reset()`);
lua.run(`require('engine.classmap').load(require('engine.classmap_data'))`);
assert.equal(rewrite('button.cXzBZxhPBl7fZs9LODEnc.DialogButton{}'), 'button.VCubv9Yx4Q0-:is(.DialogButton,.v23YCbae3-M-,._1DdCapSLcLM-){}', 'a theme selector from the bundled table');

// Our additions (scripts/data/class-map-extra.json) are in the bundled table,
// and its corrections replace Millennium's entries.
const extra = JSON.parse(readFileSync(new URL('../data/class-map-extra.json', import.meta.url), 'utf8'));
const selector = (classes) => (classes.length === 1 ? `.${classes[0]}` : `:is(${classes.map((c) => `.${c}`).join(',')})`);
for (const section of ['classes', 'corrections']) {
  for (const [old, entry] of Object.entries(extra[section] ?? {})) {
    assert.equal(rewrite(`.${old}{}`), `${selector(entry.new)}{}`, `${section}: ${old} (${entry.key})`);
  }
}
for (const old of Object.keys(extra.removed ?? {})) assert.ok(!(old in (extra.classes ?? {})), `${old} is both mapped and removed`);

// Switched on by Steam's build: off without steamui, off with sp.js, on with chunk files.
const steamui = 'C:/Steam/steamui';
const probe = () => {
  lua.run(`require('engine.classmap').reset()`);
  return lua.evaluate(`require('engine.classmap').load()`);
};
assert.equal(probe(), 'false', 'no Steam UI folder: off');
lua.setFile(`${steamui}/sp.js`, '');
lua.setFile(`${steamui}/chunk~1.js`, '');
assert.equal(probe(), 'false', 'the classic build (sp.js): off');
lua.run(`files['${steamui}/sp.js'] = nil`);
assert.equal(probe(), 'true', 'the module build: on');

console.log(`Class map check passed: rules, bundled table with ${Object.keys(extra.classes).length} of our classes and ${Object.keys(extra.corrections ?? {}).length} corrections, Steam build switch.`);
process.exit(0);
