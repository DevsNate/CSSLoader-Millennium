import assert from 'node:assert/strict';
import { createLoader } from './lib/load-ts.mjs';

const requests = [], notices = [];
const api = createLoader({
  './logic': createLoader()('src/logic/generateParamStr.ts'),
  './python': { toast: title => notices.push(title) },
})('src/api.ts');
const state = { apiUrl: 'https://example.test', apiFullToken: 'fixture', apiTokenExpireDate: Date.now() + 60000 };
api.setStateClass({
  getPublicState: () => state, getGlobalState: key => state[key],
  setGlobalState: (key, value) => { state[key] = value; },
});
api.setServer({ fetchNoCors: (url, opts) => new Promise(resolve => requests.push({
  url: new URL(url), headers: opts.headers,
  reply: body => resolve({ success: true, result: { status: 200, body: JSON.stringify(body) } }),
})) });
const search = (search, prev) => api.getThemes({ page: 1, perPage: 1, order: 'New', filters: 'All', search },
  '/users/me/stars', 'results', () => {}, true, prev);
const text = 'A & B #3 + 日本語';
const older = search('old'), fresh = search(text);
await Promise.resolve();
assert.equal(requests[1].url.searchParams.get('search'), text);
requests[1].reply({ total: 3, items: [1] });
await fresh;
requests[0].reply({ total: 1, items: [0] });
await older;
assert.deepEqual(state.results.items, [1]);
const more = search(text, state.results);
await search(text, state.results);
assert.equal(requests.length, 3);
assert.equal(requests[2].headers.Authorization, 'Bearer fixture');
assert.equal(requests[2].url.searchParams.get('page'), '2');
assert.equal(requests[2].url.searchParams.get('filters'), 'BPM-CSS.-Preset');
requests[2].reply({ total: 3, items: [2] });
await more;
assert.deepEqual(state.results.items, [1, 2]);
const bad = search(text, state.results);
await Promise.resolve();
requests[3].reply({ error: 'unavailable' });
await bad;
assert.equal(notices.length, 1);
assert.deepEqual(state.results.items, [1, 2]);
console.log('Store query escaping, ordering, authenticated paging, duplicate requests and failure passed.');
