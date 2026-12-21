// All page operations are simulated. No browser or Steam connection.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const pageSource = readFileSync(new URL('../../frontend/delivery/cdp.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(pageSource + '\nexport { CdpTab, refresh };', {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
let attaches = 0, adds = 0, stale = false, subscriptions = 0, timer;
const client = {
  on() { subscriptions++; return () => { subscriptions--; }; },
  async send(method) {
    if (method === 'Target.attachToTarget') return { sessionId: String(++attaches) };
    if (method === 'Runtime.evaluate') {
      if (stale) throw Error('session not found');
      return { result: { value: JSON.stringify({context:{title:'fixture'}, ids:[], links:0}) } };
    }
    if (method === 'Page.addScriptToEvaluateOnNewDocument') {
      if (++adds === 1) throw Error('temporary failure');
      return { identifier: 'installed' };
    }
    return {};
  },
};
const exports = {};
const modules = {
  millennium: { ChromeDevToolsProtocol: client },
  './hub': { reconcileStyles() {}, hub: { register() {}, unregister() {}, syncTarget() {} } },
  './documents': { DIRECT_MARK:'data-css-loader' },
};
vm.runInNewContext(code, {
  exports, require: id => modules[id], console,
  setInterval(fn) { timer = fn; return 1; }, clearInterval() { timer = undefined; },
});
const tab = new exports.CdpTab({targetId:'mock', type:'page', title:'fixture', url:'about:blank'});
await exports.refresh(tab);
const styles = [{id:'first',css:'a{}'}];
await tab.sync(styles, false);
await tab.sync(styles, false);
await tab.sync(styles, false);
assert.equal(adds, 2, 'retry once then reuse the successful registration');
stale = true;
await exports.refresh(tab);
assert.equal(tab.sessionId, null);
stale = false;
await exports.refresh(tab);
await tab.sync(styles, false);
assert.equal(attaches, 2);
assert.equal(adds, 3, 'a new session needs a new script');
await exports.startCdp();
assert.equal(subscriptions, 3);
assert.equal(typeof timer, 'function');
exports.stopCdp();
assert.equal(subscriptions, 0);
assert.equal(timer, undefined);
console.log('Page recovery passed: registration retry, session replacement, timer and listener teardown.');
