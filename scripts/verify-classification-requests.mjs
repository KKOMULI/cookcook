import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import * as engine from '../extension/session.js';
import * as shared from '../extension/shared.js';

const source = (await readFile(new URL('../extension/background.js', import.meta.url), 'utf8'))
  .replace(/^import[\s\S]*?;\r?\n/gm, '');
const handlers = {};
const channel = name => ({ addListener(fn) { handlers[name] = fn; } });
let tab = { id: 1, url: 'https://example.test/a', status: 'complete', active: true };
let snapshotHook = null;
let settleRequest;
const calls = [];
const saved = engine.freshState();
engine.startSession(saved, '코드 공부', ['코드'], Date.now(), 'test-session');
const chrome = {
  storage: { local: {
    setAccessLevel: async () => {}, get: async () => ({ [engine.STORAGE_KEY]: saved }),
    set: async () => {},
  } },
  idle: { queryState: (_, callback) => callback('active'), onStateChanged: channel('idle') },
  alarms: { get: async () => true, onAlarm: channel('alarm') },
  windows: { getLastFocused: async () => ({ id: 1, focused: true }), onFocusChanged: channel('focus') },
  tabs: {
    query: async () => [{ ...tab }], sendMessage: async () => {},
    onActivated: channel('activated'), onUpdated: channel('updated'), onRemoved: channel('removed'),
  },
  scripting: { executeScript: async options => {
    const page = { ...tab };
    if (options.files?.[0] === 'snapshot.js') {
      if (snapshotHook) await snapshotHook();
      return [{ documentId: `doc-${page.id}`, result: { url: page.url, main_text: page.url } }];
    }
    return [{ documentId: `doc-${page.id}`, result: true }];
  } },
  runtime: {
    id: 'test', getURL: p => `chrome-extension://test/${p}`,
    onMessage: channel('message'), onStartup: channel('startup'), onInstalled: channel('installed'),
  },
  action: { onClicked: channel('clicked') },
};
const sandbox = vm.createContext({
  ...engine, ...shared, chrome, crypto, performance, AbortController, structuredClone, console,
  postJson: async (path, body, { signal }) => {
    calls.push({ path, body, signal });
    return new Promise(resolve => { settleRequest = resolve; });
  },
});
vm.runInContext(source, sandbox);
async function flush() {
  for (let i = 0; i < 15; i++) {
    await new Promise(resolve => setImmediate(resolve));
    await vm.runInContext('tail', sandbox);
  }
}
async function beat(sender, routeChanged = true) {
  await new Promise(resolve => handlers.message(
    { type: 'cookcook:heartbeat', visible: true, routeChanged },
    { id: 'test', frameId: 0, ...sender }, resolve,
  ));
  await flush();
}
await flush();
assert.equal(calls.length, 1);
handlers.updated(1, { url: tab.url }, { ...tab });
handlers.updated(1, { status: 'complete' }, { ...tab });
await beat({ tab: { id: 1 }, documentId: 'doc-1' });
assert.equal(calls.length, 1, 'URL, completion and heartbeat share an in-flight classification');

tab = { ...tab, url: 'https://example.test/b', status: 'loading' };
handlers.updated(1, { status: 'loading' }, { ...tab });
assert.equal(calls[0].signal.aborted, true, 'navigation cancels the old request immediately');
tab.status = 'complete';
handlers.updated(1, { status: 'complete' }, { ...tab });
await flush();
assert.equal(calls.length, 2);
await beat({ tab: { id: 99 }, documentId: 'old-document' });
assert.equal(calls.length, 2, 'old tab heartbeat cannot restart current analysis');

settleRequest({ label: 'related' });
await flush();
let releaseSnapshot;
snapshotHook = () => new Promise(resolve => { releaseSnapshot = resolve; });
tab = { ...tab, url: 'https://example.test/c' };
handlers.updated(1, { url: tab.url }, { ...tab });
await flush();
tab = { ...tab, id: 2, url: 'https://example.test/d' };
snapshotHook = null;
releaseSnapshot();
await flush();
assert.equal(calls.length, 3);
assert.equal(calls[2].body.main_text, tab.url, 'text captured before a tab switch must not be sent');
console.log('PASS classification deduplication, navigation cancellation, stale heartbeat and pre-send tab validation');
