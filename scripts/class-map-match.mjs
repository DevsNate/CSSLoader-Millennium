// Proposes new class names for old ones neither Millennium's table nor ours
// has, for scripts/data/class-map-extra.json. Proposals still need checking in
// Steam's code before they go in (see that file's notes).
//
//   node scripts/class-map-match.mjs <old steamui> <new steamui> <millennium map.json> <audit.json> <out.json> [css_translations.json]
//
// <old steamui>: the last build with sp.js, e.g. SteamDatabase/SteamTracking's
// ClientExtracted/steamui at the commit before sp.js was removed.
// <audit.json>: scripts/class-map-audit.mjs output.
//
// Neighbours: an old CSS module's exports keep their order in the new build as
// a run of `name=`value`` declarations (unused ones dropped). Mapped classes
// anchor each run; the unknowns between two anchors are aligned in order with
// the unmapped new ones there, and their CSS must agree.
// CSS only (status "verify"): the best unique CSS match among classes Steam's
// code applies. Often wrong for small rules; check each in the code.
// Stale DeckThemes names: an old name the last old build doesn't have is
// looked up by its DeckThemes module and key in that build first.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [oldDir, newDir, mapFile, targetsFile, outFile, translationsFile] = process.argv.slice(2);
if (!outFile) { console.error('Usage: node scripts/class-map-match.mjs <old steamui> <new steamui> <millennium map.json> <audit.json> <out.json> [css_translations.json]'); process.exit(1); }
const millennium = JSON.parse(readFileSync(mapFile, 'utf8'));
const known = new Map();
const extra = JSON.parse(readFileSync(new URL('./data/class-map-extra.json', import.meta.url), 'utf8')).classes;
for (const [k, v] of Object.entries(millennium.map)) known.set(k, [v]);
for (const [k, v] of Object.entries(millennium.multi)) known.set(k, v);
for (const [k, v] of Object.entries(extra)) if (!known.has(k)) known.set(k, v.new);
const knownNew = new Set([...known.values()].flat());
const targets = JSON.parse(readFileSync(targetsFile, 'utf8')).map((r) => r.cls ?? r).filter((t) => !known.has(t));
const CLASS = /^-?[_a-zA-Z][\w-]*$/;

// ---------- declaration normalization
const NAMED = { white: [255, 255, 255, 1], black: [0, 0, 0, 1], transparent: [0, 0, 0, 0], red: [255, 0, 0, 1] };
const rgba = ([r, g, b, a]) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${(+a).toFixed(2)})`;
function hsl2rgb(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [255 * f(0), 255 * f(8), 255 * f(4)];
}
const num = (x) => String(+(+x).toFixed(3));
const alpha = (x) => (x === undefined ? 1 : x.endsWith('%') ? parseFloat(x) / 100 : parseFloat(x));
function normValue(v, translate) {
  v = v.replace(/!important/i, '').trim();
  if (translate) v = v.replace(/-?[_a-zA-Z][\w-]{15,}/g, (t) => (known.has(t) && known.get(t).length === 1 ? known.get(t)[0] : t));
  v = v.replace(/#([0-9a-f]{3,8})\b/gi, (m, h) => {
    if (![3, 4, 6, 8].includes(h.length)) return m;
    const x = h.length <= 4 ? [...h].map((c) => c + c).join('') : h;
    return rgba([parseInt(x.slice(0, 2), 16), parseInt(x.slice(2, 4), 16), parseInt(x.slice(4, 6), 16), x.length === 8 ? parseInt(x.slice(6, 8), 16) / 255 : 1]);
  });
  v = v.replace(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)/gi, (_, r, g, b, a) => rgba([+r, +g, +b, alpha(a)]));
  v = v.replace(/hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%(?:[\s,/]+([\d.]+%?))?\s*\)/gi, (_, h, s, l, a) => rgba([...hsl2rgb(+h, +s, +l), alpha(a)]));
  v = v.replace(/\b(white|black|transparent)\b/gi, (m) => rgba(NAMED[m.toLowerCase()]));
  v = v.replace(/(-?\d*\.?\d+)ms\b/g, (_, n) => `${num(n / 1000)}s`);
  v = v.replace(/(?<![\w.#-])(-?\d*\.?\d+)(?=[a-z%]*)/gi, (_, n) => num(n));
  v = v.replace(/\b0(px|em|rem|vw|vh)\b/g, '0');
  return v.replace(/\s+/g, ' ').replace(/\s*([,()/])\s*/g, '$1').toLowerCase();
}
function declarations(body, translate) {
  const out = new Set();
  let depth = 0, start = 0;
  for (let i = 0; i <= body.length; i++) {
    const c = body[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if ((c === ';' || i === body.length) && depth <= 0) {
      const d = body.slice(start, i);
      start = i + 1;
      const colon = d.indexOf(':');
      if (colon < 0) continue;
      const prop = d.slice(0, colon).trim().toLowerCase();
      if (!prop || /[{}]/.test(prop)) continue;
      out.add(`${prop}:${normValue(d.slice(colon + 1), translate)}`);
    }
  }
  return out;
}

// ---------- CSS rules per class
function parseRules(css, translate, out) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let i = 0;
  const n = css.length;
  const skip = () => { let d = 1; while (i < n && d > 0) { if (css[i] === '{') d++; else if (css[i] === '}') d--; i++; } };
  (function block() {
    let start = i;
    while (i < n) {
      const c = css[i];
      if (c === '{') {
        const prelude = css.slice(start, i).trim();
        i++;
        const from = i;
        if (prelude.startsWith('@')) { if (/^@(media|supports|layer|container)/.test(prelude)) block(); else skip(); start = i; continue; }
        skip();
        const decls = declarations(css.slice(from, i - 1), translate);
        for (const sel of prelude.split(',')) out.push({ sel: sel.replace(/\s+/g, ' ').replace(/::/g, ':').trim(), decls });
        start = i;
        continue;
      }
      if (c === '}') { i++; return; }
      i++;
    }
  })();
}
function rulesByClass(dir, translate) {
  const rules = [];
  for (const f of readdirSync(join(dir, 'css'))) if (f.endsWith('.css')) parseRules(readFileSync(join(dir, 'css', f), 'utf8'), translate, rules);
  const by = new Map();
  for (const r of rules) {
    for (const c of new Set([...r.sel.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]))) {
      if (!by.has(c)) by.set(c, []);
      by.get(c).push(r);
    }
  }
  return by;
}
const oldRules = rulesByClass(oldDir, true);
const newRules = rulesByClass(newDir, false);
const jac = (a, b) => { let x = 0; for (const d of a) if (b.has(d)) x++; return a.size + b.size - x ? x / (a.size + b.size - x) : 0; };
// Average best match both ways; null when either side has no rules.
function cssScore(oldCls, newCls) {
  const a = (oldRules.get(oldCls) ?? []).filter((r) => r.decls.size);
  const b = (newRules.get(newCls) ?? []).filter((r) => r.decls.size);
  if (!a.length || !b.length) return null;
  const best = (xs, ys) => xs.reduce((s, x) => s + Math.max(...ys.map((y) => jac(x.decls, y.decls))), 0) / xs.length;
  return +((best(a, b) + best(b, a)) / 2).toFixed(2);
}

// ---------- old modules and new runs
const oldWhere = new Map();
const oldModules = [];
for (const f of readdirSync(oldDir)) {
  if (!f.endsWith('.js')) continue;
  const js = readFileSync(join(oldDir, f), 'utf8');
  for (const m of js.matchAll(/exports\s*=\s*\{([^{}]*)\}/g)) {
    const entries = [...m[1].matchAll(/(?:"([^"]+)"|([\w$]+))\s*:\s*"([^"]*)"/g)].map((e) => ({ key: e[1] ?? e[2], value: e[3] }));
    const mod = { file: f, entries };
    oldModules.push(mod);
    entries.forEach((e, index) => { if (!oldWhere.has(e.value)) oldWhere.set(e.value, { mod, index, key: e.key }); });
  }
}
const newWhere = new Map();
// Every word in Steam's code: a class it applies is one, in a run, inline or
// inside a template string. (Pairing backticks breaks on nested templates.)
const jsStrings = new Set();
for (const f of readdirSync(newDir)) {
  if (!f.endsWith('.js')) continue;
  const js = readFileSync(join(newDir, f), 'utf8');
  for (const t of js.split(/[^\w-]+/)) jsStrings.add(t);
  for (const m of js.matchAll(/(?:[\w$]+=`[^`$\\]*`,)*[\w$]+=`[^`$\\]*`/g)) {
    const values = [...m[0].matchAll(/[\w$]+=`([^`$\\]*)`/g)].map((e) => e[1]);
    if (values.length < 2) continue;
    const run = { file: f, values };
    values.forEach((v, index) => { if (!newWhere.has(v)) newWhere.set(v, []); newWhere.get(v).push({ run, index }); });
  }
}
const anchorsFor = (e) => known.get(e.value) ?? (!CLASS.test(e.value) || /^\d/.test(e.value) ? [e.value] : null);

// Order-preserving best assignment of olds to news (weighted LCS).
function align(olds, news, weight) {
  const n = olds.length, m = news.length;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    const w = weight(olds[i], news[j]);
    dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1], w > 0 ? w + dp[i + 1][j + 1] : 0);
  }
  const pairs = new Map();
  let i = 0, j = 0;
  while (i < n && j < m) {
    const w = weight(olds[i], news[j]);
    if (w > 0 && dp[i][j] === w + dp[i + 1][j + 1]) { pairs.set(olds[i], news[j]); i++; j++; }
    else if (dp[i][j] === dp[i + 1][j]) i++;
    else j++;
  }
  return pairs;
}


// Full fingerprint for spotting copies of a module in another chunk.
const fileOf = new Map();
for (const f of readdirSync(join(newDir, 'css'))) for (const m of readFileSync(join(newDir, 'css', f), 'utf8').matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) if (!fileOf.has(m[1])) fileOf.set(m[1], f);
const fingerprint = (cls) => (newRules.get(cls) ?? []).map((r) => `${r.sel.replace(/\.(-?[_a-zA-Z][\w-]*)/g, (_, x) => (x === cls ? '.&' : '.*'))}{${[...r.decls].sort().join(';')}}`).sort().join('\n');
const byPrint = new Map();
for (const v of newRules.keys()) { const fp = fingerprint(v); if (!byPrint.has(fp)) byPrint.set(fp, []); byPrint.get(fp).push(v); }
// A copy of a module: another run of the same length whose every entry has
// the same CSS (or the same literal); the twin is at the same position.
const allRuns = new Set([...newWhere.values()].flat().map((l) => l.run));
const shapeOf = (run) => run.values.map((v) => (CLASS.test(v) ? fingerprint(v) || '?' : `=${v}`)).join('\u0000');
const byShape = new Map();
for (const run of allRuns) {
  if (run.values.length < 3) continue;
  const key = shapeOf(run);
  if (run.values.filter((v) => CLASS.test(v) && fingerprint(v)).length < 2) continue;
  if (!byShape.has(key)) byShape.set(key, []);
  byShape.get(key).push(run);
}
const twins = (v) => {
  const out = new Set();
  for (const { run, index } of newWhere.get(v) ?? []) {
    for (const other of byShape.get(shapeOf(run)) ?? []) {
      const t = other.values[index];
      if (t !== v && other.file !== run.file && !knownNew.has(t)) out.add(t);
    }
  }
  return [...out];
};

function neighbours(target) {
  const where = oldWhere.get(target);
  const found = [];
  const { mod, index } = where;
  const runs = new Set();
  for (const e of mod.entries) for (const nv of anchorsFor(e) ?? []) for (const loc of newWhere.get(nv) ?? []) runs.add(loc.run);
  for (const run of runs) {
    const pos = [];
    mod.entries.forEach((e, oi) => { for (const nv of anchorsFor(e) ?? []) { const p = run.values.indexOf(nv); if (p >= 0) pos.push([oi, p]); } });
    const before = pos.filter(([oi]) => oi < index).sort((x, y) => y[0] - x[0])[0];
    const after = pos.filter(([oi]) => oi > index).sort((x, y) => x[0] - y[0])[0];
    if (!before || !after || before[1] >= after[1]) continue;
    const olds = mod.entries.slice(before[0] + 1, after[0]).map((e) => e.value).filter((v) => !anchorsFor({ value: v }));
    const news = run.values.slice(before[1] + 1, after[1]).filter((v) => CLASS.test(v) && !knownNew.has(v));
    if (!news.length) continue;
    const exact = olds.length === news.length;
    const pairs = align(olds, news, (o, nw) => { const s = cssScore(o, nw); return s === null ? (exact ? 0.5 : 0.01) : s; });
    const got = pairs.get(target);
    if (!got) continue;
    const css = cssScore(target, got);
    if ((css !== null && css >= 0.6) || (css === null && exact)) found.push({ new: got, css, how: `neighbours ${olds.length}/${news.length} ${run.file}` });
  }
  return found;
}
function cssOnly(target) {
  if (!oldRules.has(target)) return [];
  // Only classes Steam's code applies; CSS-only copies never reach an element.
  const scored = [];
  for (const v of newRules.keys()) { if (knownNew.has(v) || !jsStrings.has(v)) continue; const s = cssScore(target, v); if (s !== null && s >= 0.9) scored.push({ new: v, css: s }); }
  scored.sort((a, b) => b.css - a.css);
  if (!scored.length) return [];
  const top = scored.filter((s) => s.css >= scored[0].css - 0.01);
  const runner = scored.find((s) => s.css < scored[0].css - 0.01)?.css ?? 0;
  const group = new Set([top[0].new, ...twins(top[0].new)]);
  if (top.some((t) => !group.has(t.new)) || runner > 0.6) return [];
  return [{ new: top[0].new, css: top[0].css, how: `css only, runner-up ${runner}` }];
}

// Stale DeckThemes names: the same module (by its keys) and key in the old build.
const stale = new Map(); // DeckThemes name -> old build name
if (translationsFile) {
  const dt = new Map();
  const uidOf = new Map();
  for (const [u, vs] of Object.entries(JSON.parse(readFileSync(translationsFile, 'utf8')))) {
    const i = u.indexOf('_');
    const p = u.slice(0, i), key = u.slice(i + 1);
    if (!dt.has(p)) dt.set(p, new Set());
    dt.get(p).add(key);
    for (const v of vs) uidOf.set(v, { p, key });
  }
  for (const t of targets) {
    if (oldWhere.has(t) || !uidOf.has(t)) continue;
    const { p, key } = uidOf.get(t);
    let best = null, score = 0;
    for (const mod of oldModules) {
      const e = mod.entries.find((x) => x.key === key);
      if (!e) continue;
      const keys = new Set(mod.entries.map((x) => x.key));
      let inter = 0;
      for (const k of dt.get(p)) if (keys.has(k)) inter++;
      const s = inter / (dt.get(p).size + keys.size - inter);
      if (s > score) { score = s; best = e.value; }
    }
    if (best && score >= 0.4) stale.set(t, best);
  }
}

const results = new Map();
// Neighbours until nothing changes (each match anchors the next pass); then
// CSS-only proposals, which anchor nothing.
for (;;) {
  let added = 0;
  for (const target of targets) {
    if (results.has(target)) continue;
    const via = stale.get(target);
    const source = via ?? target;
    if (via && known.has(via)) {
      const news = known.get(via).filter((v) => jsStrings.has(v));
      if (news.length) {
        results.set(target, { old: target, via, new: news, status: 'mapped', evidence: [{ how: `DeckThemes module and key: ${via} in the old build` }] });
        added++;
      }
      continue;
    }
    if (!oldWhere.has(source)) continue;
    const found = neighbours(source);
    if (!found.length) continue;
    const news = new Set(found.map((f) => f.new));
    for (const f of [...news]) for (const t of twins(f)) news.add(t);
    results.set(target, { old: target, via, key: oldWhere.get(source).key, new: [...news], status: 'mapped', evidence: found });
    known.set(source, [...news]);
    for (const n of news) knownNew.add(n);
    added++;
  }
  if (!added) break;
}
for (const target of targets) {
  if (results.has(target)) continue;
  const source = stale.get(target) ?? target;
  if (!oldWhere.has(source)) continue;
  const found = cssOnly(source);
  if (found.length) results.set(target, { old: target, key: oldWhere.get(source).key, new: found.map((f) => f.new), status: 'verify', evidence: found });
}
const out = targets.map((t) => results.get(t) ?? {
  old: t,
  key: oldWhere.get(stale.get(t) ?? t)?.key,
  status: oldWhere.has(stale.get(t) ?? t) ? 'unmatched' : 'not in old build',
});
writeFileSync(outFile, JSON.stringify(out, null, 1));
const count = (s) => out.filter((r) => r.status === s).length;
console.log(`${out.length} classes: ${count('mapped')} mapped, ${count('verify')} to verify, ${count('unmatched')} unmatched, ${count('not in old build')} not in the old build.`);
