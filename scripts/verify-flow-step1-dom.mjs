import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../.test-deps/package.json', import.meta.url));
const { JSDOM } = require('jsdom');
const [visuals, overlay] = await Promise.all([
  readFile(new URL('../extension/visuals.js', import.meta.url), 'utf8'),
  readFile(new URL('../extension/overlay.js', import.meta.url), 'utf8'),
]);
const dom = new JSDOM('<!doctype html><html><body><main>page</main></body></html>', { url: 'https://example.com', runScripts: 'outside-only', pretendToBeVisual: true });
const { window } = dom;
let listener = null;
let latest = null;
const attachShadow = window.Element.prototype.attachShadow;
window.Element.prototype.attachShadow = function (init) { return attachShadow.call(this, { ...init, mode: 'open' }); };
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.confirm = () => true;
window.chrome = {
  runtime: {
    id: 'test-extension',
    getURL: path => `chrome-extension://test/${path}`,
    onMessage: { addListener(fn) { listener = fn; }, removeListener() {} },
    async sendMessage(message) {
      if (message.type === 'cookcook:heartbeat') return { ok: true, state: latest };
      if (message.action === 'suggest') return { ok: true, state: { ...latest, payload: { keywords: ['논문', '읽기'] } } };
      if (message.action === 'ack-first-use') latest.setup.firstUseSeen = true;
      return { ok: true, state: latest };
    },
  },
};
window.eval(visuals);
assert.equal(window.cookcookVisuals.cooking.length, 64, 'all original cat frames are available');
assert.equal(window.cookcookVisuals.pasta.length, 12, 'all original pasta plates are available');
window.eval(overlay);
assert.ok(listener, 'overlay registered a runtime listener');

function publish(state) {
  latest = state;
  listener({ type: 'cookcook:state', state }, {}, () => {});
  const host = window.document.querySelector('[data-cookcook-v3]');
  return { host, root: host.shadowRoot };
}

const setup = { firstUseSeen: false, cautionSites: [] };
const dashboard = { focusMs: 0, distractedMs: 0, breakMs: 0, unknownMs: 0, bowls: 0, completedSessions: 0, records: [], hasRecords: false };
let view = { running: false, hidden: false, dismissed: false, active: true, wizard: true, storageIssue: '', notice: '', migrationNotice: '', setup, dashboard, completion: null, session: null };
let { root } = publish(view);
const click = selector => root.querySelector(selector).click();
const settle = () => new Promise(resolve => setTimeout(resolve, 0));
click('[data-local="welcome-next"]');
assert.match(root.textContent, /딴짓 30초면 도망간다냥/);
assert.match(root.textContent, /휴식 중엔 시간도 멈춘다냥/);
assert.doesNotMatch(root.textContent, /면이 화면 밖으로 날아/);
click('[data-local="help-ack"]'); await settle();
assert.equal(root.querySelector('[data-header-archive]').hidden,false);
assert.equal(root.querySelector('[data-header-settings]').hidden,false);
click('[data-header-archive]');assert.ok(root.querySelector('[data-view="archive"]'));click('[data-logo-home]');
click('[data-header-settings]');assert.equal(root.querySelector('[data-view="sites"]').dataset.context,'settings');click('[data-logo-home]');
assert.ok(root.querySelector('[data-view="welcome"]'), 'logo returns to main welcome, not previous goal screen');
click('[data-local="welcome-next"]');
const goal = root.querySelector('#sf-goal');
assert.equal(goal.placeholder, '예) 성격 심리학에 대한 논문 찾아보기');
goal.value = '논문 읽기';
goal.dispatchEvent(new window.Event('input', { bubbles: true }));
root.querySelector('[data-form="goal"]').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await settle();
assert.equal(root.querySelector('.bar-status').textContent, '문장과 키워드 확인');
assert.equal(root.querySelector('.confirmed-goal').textContent, '논문 읽기');
assert.equal(root.querySelectorAll('[data-remove-keyword]').length, 2);
function add(word) {
  root.querySelector('#sf-keyword').value = word;
  root.querySelector('[data-form="keyword"]').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
}
add('심리학');
assert.equal(root.querySelectorAll('[data-remove-keyword]').length, 3);
add('심리학');
assert.match(root.querySelector('.error').textContent, /이미 추가/);
add('가'.repeat(41));
assert.match(root.querySelector('.error').textContent, /1~40/);
click('[data-local="edit-goal"]');
assert.equal(root.querySelector('#sf-goal').value, '논문 읽기', 'edit opens original goal directly');
root.querySelector('[data-form="goal"]').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await settle();
assert.equal(root.querySelectorAll('[data-remove-keyword]').length, 3, 'unchanged goal retains manually edited keywords');
click('[data-logo-home]');
assert.ok(root.querySelector('[data-view="welcome"]'));
click('[data-local="welcome-next"]');
assert.equal(root.querySelector('#sf-goal').value, '논문 읽기');
root.querySelector('[data-form="goal"]').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await settle();
assert.equal(root.querySelectorAll('[data-remove-keyword]').length, 3, 'unchanged goal preserves edited keywords');
click('[data-local="confirm-keywords"]');
root.querySelector('#sf-site').value = 'youtube.com'; click('[data-local="add-site"]');
async function homeToKeywords() {
  assert.equal(root.querySelector('[data-local^="back-"]'), null, 'old back buttons are removed');
  click('[data-logo-home]'); assert.ok(root.querySelector('[data-view="welcome"]'));
  click('[data-local="welcome-next"]');
  root.querySelector('[data-form="goal"]').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await settle();
}
await homeToKeywords();
assert.equal(root.querySelectorAll('[data-remove-keyword]').length, 3);
click('[data-local="confirm-keywords"]');
assert.match(root.querySelector('.sites').textContent, /youtube.com/);
await homeToKeywords();
while (root.querySelector('[data-remove-keyword]')) click('[data-remove-keyword]');
click('[data-local="confirm-keywords"]');
assert.match(root.querySelector('.error').textContent, /한 개 이상/);
add('<img src=x onerror=alert(1)>');
assert.equal(root.querySelector('.keywords img'), null, 'keywords render as text');
publish({ ...view, welcomeEntryId: 'exhibition-idle-reset', setup: { ...setup, firstUseSeen: false } });
assert.ok(root.querySelector('[data-view="welcome"]'), 'idle reset returns from keyword editing to welcome');
click('[data-local="welcome-next"]');
assert.match(root.textContent, /딴짓 30초면 도망간다냥/, 'next visitor sees the introduction again');
click('[data-local="help-ack"]'); await settle();
assert.equal(root.querySelector('#sf-goal').value, '', 'idle reset clears the previous visitor goal draft');

dom.window.close();
console.log('PASS step 1: introduction, goal/keyword validation, logo returns to main welcome, back buttons removed and draft inputs retained');
