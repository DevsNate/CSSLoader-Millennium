// Runs every theme's CSS through the plugin's own translation (DeckThemes,
// then the bundled class map) and lists selector classes that exist nowhere in
// Steam's current build: not in its CSS, not in its code.
//
//   node scripts/class-map-audit.mjs <themes folder> <Steam's steamui folder> <out.json>
//
// The out file feeds scripts/class-map-match.mjs. Classes from plugins'
// own UI (CSS Loader's store, Decky plugins) show up too; they aren't Steam's.
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { createBackend } from './checks/lib/lua-backend.mjs';

const [THEMES, STEAMUI, OUT] = process.argv.slice(2);
if (!OUT) { console.error('Usage: node scripts/class-map-audit.mjs <themes folder> <steamui folder> <out.json>'); process.exit(1); }

// Classes Steam's build has: CSS selectors and string literals in its JS.
const live = new Set();
for (const f of readdirSync(join(STEAMUI, 'css'))) {
  const css = readFileSync(join(STEAMUI, 'css', f), 'utf8');
  for (const m of css.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) live.add(m[1]);
}
for (const f of readdirSync(STEAMUI)) {
  if (!f.endsWith('.js')) continue;
  const js = readFileSync(join(STEAMUI, f), 'utf8');
  for (const m of js.matchAll(/[`"']([\w -]{2,200})[`"']/g)) for (const t of m[1].split(' ')) if (t) live.add(t);
}

const lua = createBackend();
const themesInLua = 'C:/Users/T/homebrew/themes';
lua.setFile(`${themesInLua}/css_translations.json`, readFileSync(join(THEMES, 'css_translations.json'), 'utf8'));
lua.setFile('C:/Steam/steamui/chunk~1.js', '');
lua.run(`require('engine.classes').load_translations()`);
const translate = (css) => lua.call(`require('engine.classes').translate`, css);

const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""').replace(/url\([^)]*\)/gi, 'url()');
// Selector preludes: text before '{' that isn't inside a declaration block value.
function selectorClasses(css) {
  const out = new Set();
  const text = strip(css);
  for (const m of text.matchAll(/([^{};]*)\{/g)) {
    const prelude = m[1].trim();
    if (!prelude || prelude.startsWith('@') || /^(from|to|\d+%)/.test(prelude)) continue;
    for (const c of prelude.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) out.add(c[1]);
    for (const c of prelude.matchAll(/\[class[*^$|~]?=\s*["']?([\w-]+)/g)) out.add(c[1]);
  }
  return out;
}

const walk = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? walk(p) : p.endsWith('.css') ? [p] : [];
});

const missing = new Map(); // class -> Set(theme)
let files = 0;
for (const theme of readdirSync(THEMES)) {
  const dir = join(THEMES, theme);
  if (!statSync(dir).isDirectory()) continue;
  for (const file of walk(dir)) {
    files++;
    const translated = translate(readFileSync(file, 'utf8'));
    for (const cls of selectorClasses(translated)) {
      if (live.has(cls)) continue;
      if (!missing.has(cls)) missing.set(cls, new Set());
      missing.get(cls).add(theme);
    }
  }
}
const rows = [...missing].map(([cls, themes]) => ({ cls, themes: [...themes].sort() })).sort((a, b) => b.themes.length - a.themes.length || a.cls.localeCompare(b.cls));
writeFileSync(OUT, JSON.stringify(rows, null, 1));
const hashy = rows.filter((r) => /^[\w-]{21,23}$/.test(r.cls) && /[\d_-]/.test(r.cls));
console.log(`${files} CSS files: ${rows.length} classes Steam's build doesn't have (${hashy.length} look like old Steam names).`);
process.exit(0);
