import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import * as session from '../extension/session.js';
import * as shared from '../extension/shared.js';

const sessionSource = (await readFile(new URL('../extension/session.js', import.meta.url), 'utf8'))
  .replace(/import\s*\{[^}]*\}\s*from\s*["']\.\/shared\.js["'];/, '')
  .replace(/\bexport\s+/g, '');

const background = (await readFile(new URL('../extension/background.js', import.meta.url), 'utf8'))
  .replace(/import\s*\{[^}]*\}\s*from\s*["']\.\/shared\.js["'];/, '')
  .replace(/import\s*\{[^}]*\}\s*from\s*["']\.\/session\.js["'];/, '');
const event = () => {
  const listeners = [];
  return { addListener(fn) { listeners.push(fn); }, emit(...args) { return listeners.map(fn => fn(...args)); } };
};

async function harness(saved) {
  let now = new Date(2026, 11, 17, 12).getTime();
  let lastInput = now;
  let locked = false;
  let pendingAnalysis = false;
  let analysisSignal;
  let configuredInterval;
  const alarms = new Map();
  const stored = saved ? { [session.STORAGE_KEY]: structuredClone(saved) } : {};
  const sent = [];
  const tab = { id: 1, windowId: 1, active: true, status: 'complete', url: 'https://example.org/article' };
  const chrome = {
    runtime: { id: 'cookcook-test', getURL: p => `chrome-extension://cookcook-test/${p}`, onMessage: event(), onStartup: event(), onInstalled: event(), openOptionsPage() {} },
    storage: { local: {
      async setAccessLevel() {}, async get() { return structuredClone(stored); },
      async set(values) { Object.assign(stored, structuredClone(values)); },
      async remove(key) { delete stored[key]; },
    } },
    idle: {
      setDetectionInterval(seconds) { configuredInterval = seconds; },
      queryState(seconds, callback) { callback(locked ? 'locked' : now - lastInput >= seconds * 1000 ? 'idle' : 'active'); },
      onStateChanged: event(),
    },
    alarms: {
      async get(name) { return alarms.get(name); },
      async create(name, info) { alarms.set(name, { name, ...info }); },
      async clear(name) { return alarms.delete(name); },
      onAlarm: event(),
    },
    windows: { async getLastFocused() { return { id: 1, focused: true }; }, onFocusChanged: event() },
    tabs: {
      async query() { return [tab]; }, async sendMessage(id, message) { sent.push(structuredClone(message)); },
      onActivated: event(), onUpdated: event(), onRemoved: event(),
    },
    scripting: { async executeScript(options) {
      return [{ documentId: 'document-1', result: options.files?.includes('snapshot.js') ? { url: tab.url, main_text: 'Computer architecture and programming.' } : true }];
    } },
    action: { onClicked: event() },
  };
  class ClockDate extends Date { static now() { return now; } }
  const context = vm.createContext({
    ...shared, chrome, console, Date: ClockDate, crypto: webcrypto,
    AbortController, DOMException, structuredClone, performance: { now: () => now },
    postJson: async (path, body, options = {}) => {
      if (path.endsWith('/keywords')) return { keywords: ['Computer'] };
      analysisSignal = options.signal;
      if (pendingAnalysis) return new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true }));
      return { label: 'related' };
    },
  });
  vm.runInContext(sessionSource, context);
  vm.runInContext(background, context);
  async function settle() {
    for (let i = 0; i < 5; i++) { await vm.runInContext('tail', context); await new Promise(resolve => setImmediate(resolve)); }
  }
  await settle();
  const read = code => vm.runInContext(code, context);
  async function refresh() { chrome.alarms.onAlarm.emit({ name: 'cookcook-v3-recover' }); await settle(); }
  async function message(action, extra = {}) {
    let response;
    chrome.runtime.onMessage.emit({ type: 'cookcook:control', action, ...extra }, { id: chrome.runtime.id, tab, frameId: 0, documentId: 'document-1', url: tab.url }, value => { response = value; });
    await settle();
    assert.equal(response?.ok, true, response?.error);
    return response.state;
  }
  async function start() {
    chrome.action.onClicked.emit(tab); await settle();
    return message('start', { goal: 'Computer study', keywords: ['Computer'], sites: [] });
  }
  return {
    chrome, alarms, sent, stored, read, settle, refresh, message, start,
    get interval() { return configuredInterval; },
    get signal() { return analysisSignal; },
    advance(ms) { now += ms; },
    async input() { lastInput = now; locked = false; chrome.idle.onStateChanged.emit('active'); await settle(); },
    async idle() { chrome.idle.onStateChanged.emit('idle'); await settle(); },
    async lock() { locked = true; chrome.idle.onStateChanged.emit('locked'); await settle(); },
    set pending(value) { pendingAnalysis = value; },
  };
}

{
  const h = await harness();
  assert.equal(h.interval, 300, 'Chrome detects five minutes, not its default one minute');
  await h.start();
  h.advance(299999); await h.refresh();
  assert.ok(h.read('running(state)'), 'no reset before five minutes');
  await h.input();
  h.advance(299999); await h.refresh();
  assert.ok(h.read('running(state)'), 'fresh input restarts the inactivity threshold');
  h.advance(1); await h.idle();
  assert.equal(h.read('state.session'), null);
  assert.equal(h.read('state.setup.firstUseSeen'), false);
  assert.equal(h.read('wizardOpen'), true);
  assert.equal(h.read('state.hidden || state.dismissed'), false);
  assert.equal(h.read('state.lastResult'), null);
  const entry = h.read('welcomeEntryId');
  assert.ok(entry);
  await h.refresh();
  assert.equal(h.read('welcomeEntryId'), entry, 'idle alarms do not repeatedly recreate the welcome screen');
  assert.equal(h.stored[session.STORAGE_KEY].session, null, 'reset persists to storage');
  await h.input(); await h.start();
  assert.ok(h.read('running(state)'), 'the next visitor can start normally');
}

{
  const h = await harness();
  await h.start();
  await h.message('end');
  const records = JSON.stringify(h.read('state.day.records'));
  assert.equal(h.read('state.day.records.length'), 1);
  await h.start();
  h.advance(300000); await h.idle();
  assert.equal(JSON.stringify(h.read('state.day.records')), records, 'completed history survives idle reset');
  assert.equal(h.read('state.lastResult'), null, 'previous visitor result is not shown');
}

{
  const h = await harness();
  h.pending = true;
  await h.start();
  assert.equal(h.signal.aborted, false);
  h.advance(300000); await h.idle();
  assert.equal(h.signal.aborted, true, 'in-flight page analysis is cancelled');
  assert.equal(h.read('context'), null);
  assert.equal(h.read('checkpoint'), null);
  assert.equal(h.read('state.session'), null, 'cancelled requests cannot resurrect a session');
}

{
  const h = await harness();
  await h.start();
  await h.message('new-task');
  await h.message('ack-first-use');
  h.advance(300000); await h.idle();
  assert.equal(h.read('state.setup.firstUseSeen'), false, 'setup screens also reset');
  assert.equal(h.read('wizardOpen'), true);
  const restarted = await harness(h.stored[session.STORAGE_KEY]);
  assert.equal(restarted.read('state.session'), null, 'worker restart keeps the abandoned session cleared');
  assert.equal(restarted.read('wizardOpen'), true);
}

{
  const h = await harness();
  await h.start(); await h.lock();
  const name = 'cookcook-exhibition-lock-reset';
  assert.equal(h.alarms.get(name)?.delayInMinutes, 5);
  await h.input();
  assert.equal(h.alarms.has(name), false, 'unlocking/input cancels the lock reset deadline');
  await h.lock(); h.advance(300000);
  h.alarms.delete(name); h.chrome.alarms.onAlarm.emit({ name }); await h.settle();
  assert.equal(h.read('state.session'), null, 'five minutes locked also resets the exhibition');
}

console.log('PASS exhibition idle: 299999/300000 ms boundary, input extension, welcome reset, persistence, retained history, pending-request cancellation, setup, restart, and lock/unlock');
