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
let copied = "";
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
Object.defineProperty(window.navigator,'clipboard',{value:{async writeText(text){copied=text}}});
const result={sessionId:'done',goal:'논문 읽기',phase:'result',bowls:2,focusMs:600000,distractedMs:90000,completedAt:Date.now(),nextAt:0};
view={...view,wizard:false,completion:result,dashboard:{...dashboard,date:'2026-11-29',focusMs:600000,distractedMs:90000,bowls:2,completedSessions:1,records:[result]}};
let {root}=publish(view);
assert.match(root.querySelector('.pan-total').textContent,/2그릇/);assert.equal(root.querySelector('.result-note'),null);assert.doesNotMatch(root.querySelector('.body').textContent,/집중한 시간이 맛있는/);
assert.equal(root.querySelector('.body').querySelectorAll('[data-local="share"],[data-local="archive"],[data-action="new-task"]').length,3);
assert.equal(root.querySelector('[data-result="focus"]').textContent,'10:00');
root.querySelector('[data-local="share"]').click();await new Promise(r=>setTimeout(r,0));assert.match(copied,/파스타 2그릇/);assert.match(root.querySelector('.result-feedback').textContent,/복사/);
publish(view);assert.match(root.querySelector('.result-feedback').textContent,/복사/,'heartbeat retains share confirmation');
root.querySelector('[data-local="archive"]').click();assert.match(root.querySelector('.archive-pasta strong').textContent,/2그릇/);assert.match(root.querySelector('.record-stats').textContent,/파스타 2그릇/);
assert.doesNotMatch(root.querySelector('.body').textContent,/오늘 시간에는|완료하면 기록|오후|전체 세션/);let deletePrompt='';window.confirm=message=>{deletePrompt=message;return false;};
const actionsBefore=actions.length;root.querySelector('[data-delete-record]').click();assert.match(deletePrompt,/시간 합계는 남겨/);assert.equal(actions.length,actionsBefore,'cancelling legacy deletion sends no command');
publish({...view,dashboard:{...view.dashboard,records:[{...result,preserveTimesOnDelete:false}]}});root.querySelector('[data-delete-record]').click();assert.match(deletePrompt,/집중·딴짓 시간을/);assert.doesNotMatch(deletePrompt,/남겨/);window.confirm=()=>true;
root.querySelector('[data-local="back-main"]').click();assert.ok(root.querySelector('[data-view="result"]'));
root.querySelector('[data-action="new-task"]').click();await new Promise(r=>setTimeout(r,0));assert.equal(actions.at(-1),'new-task');assert.equal(view.dashboard.records.length,1);
view.setup.firstUseSeen=true;publish({...view,wizard:true,completion:null,welcomeEntryId:'new-home'});assert.ok(root.querySelector('[data-view="welcome"]'));assert.equal(view.dashboard.records.length,1);root.querySelector('[data-local="welcome-next"]').click();assert.ok(root.querySelector('#sf-goal'),'returning user starts a new goal from welcome');
view={...view,completion:{...result,sessionId:'zero',bowls:0}};publish(view);assert.ok(root.querySelector('.plate .design-cat'));assert.equal(root.querySelector('.result-note'),null);
view={...view,running:true,completion:null,session:{id:'active',goal:'다음 할 일',mode:'related',modeText:'집중 중',focusMs:300000,roundMs:0,distractedMs:0,panCount:1,catState:'home'}};publish(view);root.querySelector('[data-local="archive"]').click();assert.match(root.querySelector('.current-record').textContent,/파스타 1그릇/);assert.match(root.querySelector('.archive-pasta strong').textContent,/2그릇/);
publish({...view,dashboard:{...dashboard,date:'2026-11-29'}});assert.match(root.querySelector('.records').textContent,/첫 요리를 기다린다냥/);
dom.window.close();console.log('PASS step 4 DOM: result totals, zero bowls, share/copy feedback persistence, archive records, return navigation, restart action and ongoing pasta separation');
