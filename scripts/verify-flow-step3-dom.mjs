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
const actions = [];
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
      if (message.action) actions.push(message.action);
      if (message.type === 'cookcook:heartbeat') return { ok: true, state: latest };
      if (message.action === 'suggest') return { ok: true, state: { ...latest, payload: { keywords: ['논문', '읽기'] } } };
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
const session = {id:'design',goal:'성격 심리학에 대한 논문 찾아보기',mode:'related',modeText:'집중 중',focusMs:300000,distractedMs:65000,roundMs:65000,panCount:1,catState:'home',warningCount:1,pause:null};
view={...view,running:true,wizard:false,session};
let {root}=publish(view);
assert.equal(root.querySelector('.shell').dataset.detail,'true');
assert.match(root.querySelector('.brand-label').src,/assets\/design/);
assert.match(root.querySelector('.brand-label').src,/logo.png/);
assert.equal(root.querySelector('[data-time="focus"]').textContent,'05:00');
assert.equal(root.querySelector('[data-time="distracted"]').textContent,'01:05');
assert.equal(root.querySelector('[data-bowls]').textContent,'1그릇');
assert.equal(root.querySelector('[data-local="finish"]').textContent,'할 일 다 했어!');
assert.match(root.querySelector('.bowl-art').style.backgroundImage,/pasta.png/);
root.querySelector('[data-action="hide"]').click();await new Promise(r=>setTimeout(r,0));assert.equal(actions.at(-1),'hide');
publish({...view,hidden:true});
assert.equal(root.querySelector('.shell').hidden,true);assert.equal(root.querySelector('.launcher').hidden,false);
assert.equal(root.querySelector('.launcher-time').textContent,'00:05:00');
assert.match(root.querySelector('.launcher-cat').style.backgroundImage,/cat.png/);
root.querySelector('.launcher').click();await new Promise(r=>setTimeout(r,0));assert.equal(actions.at(-1),'show');
publish({...view,hidden:true,session:{...session,mode:'unrelated',modeText:'딴짓 중',roundMs:5000}});
assert.equal(root.querySelector('.launcher-time').textContent,'00:01:05', 'compact timer shows total distraction despite a new 5-second round');
publish({...view,hidden:true,session:{...session,mode:'related',roundMs:0}});
assert.equal(root.querySelector('.launcher-time').textContent,'00:05:00');
publish({...view,hidden:true,session:{...session,mode:'unrelated',roundMs:1000,distractedMs:66000}});
assert.equal(root.querySelector('.launcher-time').textContent,'00:01:06','returning to distraction resumes accumulated time');
assert.match(root.querySelector('.launcher-cat').style.backgroundImage,/cat-angry.png/);
publish({...view,hidden:true,session:{...session,mode:'unrelated',catState:'runaway'}});
assert.equal(root.querySelector('.launcher-cat').style.visibility,'hidden');assert.ok(root.querySelector('.runaway-cat'));
publish({...view,session:{...session,mode:'break',pause:'break',modeText:'휴식 중'}});
assert.equal(root.querySelector('.runaway-cat'),null);assert.equal(root.querySelector('.detail-status').textContent,'휴식 중…');assert.equal(root.querySelector('[data-action="resume"]').textContent,'다시 시작하기');
publish({...view,session:{...session,goal:'<img src=x onerror=alert(1)>'.repeat(3)}});
assert.equal(root.querySelector('.goal-text img'),null);assert.match(root.querySelector('.goal-text').textContent,/<img/);
dom.window.close();console.log('PASS step 3 DOM: new assets, details, pasta count, focus/distraction timers, collapse/open actions, pause, roaming cat visibility and safe goal text');
