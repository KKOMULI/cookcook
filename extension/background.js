import { postJson, supportedUrl, matchesDomain } from "./shared.js";
import {
  STORAGE_KEY, MIGRATION_BACKUP_KEY, FOCUS_INTERVAL_MS, EXHIBITION_IDLE_SECONDS, resetExhibition, freshState, migrateState, running, startSession, setMode, advance,
  setLauncherPosition, hasCompleteDailyTimes, interactWithCat, finishLoss, recover, MODES, todaySummary, completionView, requestCompletion, deleteTodayRecord, setFirstUseSeen, setCautionSites,
} from "./session.js";

let state;
let storageIssue = "";
let notice = "";
let context = null;
let checkpoint = null;
let idle = "active";
let resetWhileIdle = false;
const LOCK_RESET_ALARM = "cookcook-exhibition-lock-reset";
let activeUi = null;
let wizardOpen = false;
let welcomeEntryId = null;
let lastRefreshMono = -Infinity;
let tail = Promise.resolve();
const surfaces = new Map();

const ready = (async () => {
  try {
    await chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
    const stored = await chrome.storage.local.get([STORAGE_KEY, MIGRATION_BACKUP_KEY]);
    const saved = stored[STORAGE_KEY];
    try { state = recover(migrateState(saved)); wizardOpen = state.wizardOpen; }
    catch (error) { storageIssue = error.message; state = freshState(); }
    if (!storageIssue && saved?.version !== 4) {
      const update = { [STORAGE_KEY]: state };
      if (saved !== undefined && stored[MIGRATION_BACKUP_KEY] === undefined) update[MIGRATION_BACKUP_KEY] = saved;
      await chrome.storage.local.set(update);
    }
    chrome.idle.setDetectionInterval(EXHIBITION_IDLE_SECONDS);
    idle = await idleState();
    if (!await chrome.alarms.get("cookcook-v3-recover")) await chrome.alarms.create("cookcook-v3-recover", { periodInMinutes: 1 });
  } catch {
    state = freshState();
    storageIssue = "저장소에 접근할 수 없어 측정을 멈췄어요. 확장 프로그램을 다시 로드해주세요.";
  }
})();

function serial(task) {
  const result = tail.then(() => ready).then(task);
  tail = result.catch(() => {});
  return result;
}
function event(task) { serial(task).catch(() => {}); }
function idleState() { return new Promise(resolve => chrome.idle.queryState(EXHIBITION_IDLE_SECONDS, resolve)); }

async function resetIdleExhibition() {
  if (storageIssue || resetWhileIdle) return;
  if (!state.session && !state.lastResult && !wizardOpen && !state.setup.firstUseSeen) {
    resetWhileIdle = true;
    return;
  }
  invalidate();
  resetExhibition(state);
  wizardOpen = true;
  welcomeEntryId = crypto.randomUUID();
  notice = "";
  await commit();
  resetWhileIdle = true;
}

async function checkExhibitionIdle() {
  idle = await idleState();
  if (idle === "active") {
    resetWhileIdle = false;
    await chrome.alarms.clear(LOCK_RESET_ALARM);
  } else if (idle === "idle") {
    await resetIdleExhibition();
    return true;
  } else if (!resetWhileIdle && !await chrome.alarms.get(LOCK_RESET_ALARM)) {
    // queryState reports only "locked", not the last input time. Allow five
    // minutes after lock; an unlock/input cancels this persisted alarm.
    await chrome.alarms.create(LOCK_RESET_ALARM, { delayInMinutes: EXHIBITION_IDLE_SECONDS / 60 });
  }
  return false;
}

function sample() {
  const point = { wall: Date.now(), mono: performance.now() };
  if (checkpoint && !advance(state, checkpoint.wall, point.wall, point.mono - checkpoint.mono)) notice = "확인하지 못한 시간은 기록에서 제외했어요.";
  checkpoint = null;
  return point;
}

function invalidate() {
  context?.controller?.abort();
  context = null;
  checkpoint = null;
}

async function save() {
  if (storageIssue) throw new Error(storageIssue);
  state.wizardOpen = wizardOpen;
  try { await chrome.storage.local.set({ [STORAGE_KEY]: state }); }
  catch {
    checkpoint = null;
    if (running(state)) setMode(state, "error");
    storageIssue = "기록 저장에 실패해 측정을 멈췄어요. 기존 기록은 삭제하지 않았어요.";
    throw new Error(storageIssue);
  }
}

function isActiveSurface(surface) {
  if (!surface) return false;
  return (activeUi?.tabId === surface.tabId && activeUi?.documentId === surface.documentId)
    || (context?.tabId === surface.tabId && context?.documentId === surface.documentId);
}

async function restoreActiveSurface(sender) {
  if (!sender.tab || isActiveSurface({ tabId: sender.tab.id, documentId: sender.documentId })) return;
  const tab = await foreground();
  if (!tab || tab.id !== sender.tab.id || !supportedUrl(tab.url)) return;
  try {
    const [current] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => true });
    if (current.documentId !== sender.documentId) return;
    surfaces.set(tab.id, sender.documentId);
    activeUi = { tabId: tab.id, documentId: sender.documentId };
  } catch { /* The page may have navigated while the worker was starting. */ }
}

function view(full = false, surface = null) {
  const session = state.session;
  const cookingInterval = session?.focusIntervalMs || FOCUS_INTERVAL_MS;
  const cookingProgress = (session?.focusMs || 0) % cookingInterval / cookingInterval;
  const today = todaySummary(state);
  const completion = completionView(state);
  const active = isActiveSurface(surface) && surface?.visible !== false;
  return {
    running: running(state), hidden: state.hidden, dismissed: state.dismissed, active, wizard: wizardOpen && !running(state), welcomeEntryId,
    storageIssue, notice, migrationNotice: state.migrationNotice,
    setup: { firstUseSeen: state.setup.firstUseSeen, cautionSites: [...state.setup.cautionSites], warningBannerEnabled: state.setup.warningBannerEnabled, launcherPosition: state.setup.launcherPosition ? { ...state.setup.launcherPosition } : null },
    dashboard: { ...today, records: today.records.map(record => ({ ...record, preserveTimesOnDelete: !hasCompleteDailyTimes(record) })) },
    completion: !running(state) && !wizardOpen ? completion : null,
    lastResult: full ? completion : undefined,
    session: !session ? null : {
      id: session.id, goal: session.goal, keywords: full ? [...session.keywords] : undefined,
      mode: session.mode, modeText: MODES[session.mode], pause: session.pause,
      focusMs: session.focusMs, roundMs: session.roundMs, distractedMs: session.distractedMs,
      breakMs: session.breakMs, unknownMs: session.unknownMs, panCount: session.panCount,
      pendingLoss: session.pendingLosses[0] ? { ...session.pendingLosses[0] } : null,
      warningUntil: session.mode === "unrelated" ? session.warningUntil : 0,
      catState: session.catState, warningCount: session.warningCount,
      warningLevel: Math.min(Math.max(session.warningCount, 1), 4),
      cookingPhase: cookingProgress < .4 ? "prep" : cookingProgress < .9 ? "stir" : "finish",
    },
  };
}

async function publish() {
  await Promise.allSettled([...surfaces.entries()].map(([tabId, documentId]) => chrome.tabs.sendMessage(tabId, {
    type: "cookcook:state", state: view(false, { tabId, documentId, visible: true }),
  }, { documentId })));
}
async function commit() { await save(); await publish(); }

async function foreground() {
  const win = await chrome.windows.getLastFocused();
  if (!win.focused) return null;
  const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
  return tab || null;
}

async function inject(tab) {
  const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["typography.js", "design-assets.js", "visuals.js", "overlay.js"] });
  surfaces.set(tab.id, result.documentId);
  activeUi = { tabId: tab.id, documentId: result.documentId };
  return result.documentId;
}

async function openOverlay(tab) {
  if (!tab?.id || !supportedUrl(tab.url)) throw new Error("일반 웹페이지에서 열어주세요.");
  const documentId = await inject(tab);
  state.hidden = false; state.dismissed = false;
  if (!running(state) && !wizardOpen) { wizardOpen = true; welcomeEntryId = crypto.randomUUID(); }
  await save();
  await chrome.tabs.sendMessage(tab.id, { type: "cookcook:state", state: view(false, { tabId: tab.id, documentId, visible: true }) }, { documentId });
}

async function refresh(force = false) {
  if (await checkExhibitionIdle()) return;
  if (storageIssue || !running(state)) { await publish(); return; }
  const point = sample();
  lastRefreshMono = point.mono;
  const tab = await foreground();
  if (idle !== "active" || !tab) {
    invalidate(); setMode(state, idle !== "active" ? "idle" : "away"); await commit(); return;
  }
  if (!supportedUrl(tab.url)) {
    invalidate(); setMode(state, "excluded"); notice = "Chrome 내부 페이지는 측정하지 않아요."; await commit(); return;
  }
  if (tab.status === "loading") {
    invalidate(); setMode(state, state.session.pause || "checking"); await commit(); return;
  }
  if (!force && context?.tabId === tab.id && context.url === tab.url) {
    setMode(state, state.session.pause || context.label);
    checkpoint = point; await commit(); return;
  }
  invalidate();
  setMode(state, state.session.pause || "checking");
  notice = "";
  const current = { tabId: tab.id, url: tab.url, documentId: null, label: "checking", controller: new AbortController() };
  context = current;
  try { current.documentId = await inject(tab); }
  catch {
    invalidate(); setMode(state, "excluded"); notice = "이 페이지에 요리 화면을 표시할 수 없어요."; await commit(); return;
  }
  await commit();
  if (state.session.pause) return;
  if (matchesDomain(tab.url, state.session.cautionSites)) {
    current.label = "unrelated";
    setMode(state, "unrelated");
    checkpoint = { wall: Date.now(), mono: performance.now() };
    await commit();
    return;
  }
  void analyze(current).catch(() => {});
}

async function analyze(current) {
  try {
    const [snapshot] = await chrome.scripting.executeScript({ target: { tabId: current.tabId, documentIds: [current.documentId] }, files: ["snapshot.js"] });
    if (context !== current || current.controller.signal.aborted) return;
    // A navigation or tab switch may occur while the snapshot is being read.
    // Check again before transmitting any page text, not only after the response.
    const tab = await foreground();
    if (context !== current || current.controller.signal.aborted || !running(state) || state.session.pause) return;
    if (!tab || tab.id !== current.tabId || tab.url !== current.url || tab.status === "loading"
      || snapshot.documentId !== current.documentId || snapshot.result?.url !== current.url) {
      await serial(() => refresh());
      return;
    }
    const mainText = snapshot.result?.main_text;
    if (typeof mainText !== "string" || !mainText.trim()) throw new Error("페이지 내용을 확인하기 어려워 미분류로 기록해요.");
    const result = await postJson("/v1/classifications", { confirmed_keywords: state.session.keywords, main_text: mainText }, { signal: current.controller.signal, pageUrl: current.url });
    if (!result || !["related", "unrelated"].includes(result.label)) throw new Error("판정 결과를 확인하기 어려워 미분류로 기록해요.");
    await serial(async () => {
      if (context !== current || !running(state)) return;
      const tab = await foreground();
      if (!tab || tab.id !== current.tabId || tab.url !== current.url) { await refresh(); return; }
      sample(); current.label = result.label; notice = "";
      setMode(state, state.session.pause || result.label);
      checkpoint = { wall: Date.now(), mono: performance.now() };
      await commit();
    });
  } catch (error) {
    await serial(async () => {
      if (context !== current || current.controller.signal.aborted || !running(state)) return;
      const tab = await foreground();
      if (!tab || tab.id !== current.tabId || tab.url !== current.url || tab.status === "loading") { await refresh(); return; }
      sample(); current.label = "unknown"; setMode(state, state.session.pause || "unknown");
      notice = error.message; checkpoint = { wall: Date.now(), mono: performance.now() }; await commit();
    });
  }
}

async function heartbeat(message, sender) {
  const surface = { tabId: sender.tab.id, documentId: sender.documentId, visible: message.visible };
  if (!running(state) || storageIssue) return view(false, surface);
  // Queued messages from a previous tab/document must not restart analysis.
  const foregroundTab = await foreground();
  if (!message.visible || !foregroundTab || foregroundTab.id !== sender.tab.id
    || surfaces.get(sender.tab.id) !== sender.documentId) return view(false, surface);
  if ((!context && performance.now() - lastRefreshMono >= 10000) || message.routeChanged) await refresh();
  if (context?.tabId !== sender.tab.id || context.documentId !== sender.documentId) return view(false, surface);
  const tab = await foreground();
  if (!tab || tab.id !== context.tabId || tab.url !== context.url || !message.visible || idle !== "active") {
    await refresh(); return view(false, surface);
  }
  const point = sample(); setMode(state, state.session.pause || context.label); checkpoint = point; await commit();
  return view(false, surface);
}

async function control(message, sender, popup) {
  const action = message.action;
  if (action === "get") return view(true, sender.tab && { tabId: sender.tab.id, documentId: sender.documentId, visible: true });
  if (storageIssue) throw new Error(storageIssue);
  if (action === "save-launcher-position") {
    if (!sender.tab || !isActiveSurface({ tabId: sender.tab.id, documentId: sender.documentId })) throw new Error("현재 페이지에서 고양이를 옮겨주세요.");
    setLauncherPosition(state, message.position);
    await commit();
    return view(false, { tabId: sender.tab.id, documentId: sender.documentId, visible: true });
  }
  if (action === "suggest") {
    const result = await postJson("/v1/goals/keywords", { goal: message.goal });
    return { payload: { keywords: Array.isArray(result.keywords) ? result.keywords : [] }, ...view(false, sender.tab && { tabId: sender.tab.id, documentId: sender.documentId, visible: true }) };
  }
  if (action === "ack-first-use") { setFirstUseSeen(state); await save(); return view(false, { tabId: sender.tab.id, documentId: sender.documentId, visible: true }); }
  if (action === "save-sites") {
    setCautionSites(state, message.sites || []);
    if (typeof message.warningBannerEnabled === "boolean") state.setup.warningBannerEnabled = message.warningBannerEnabled;
    if (running(state)) state.session.cautionSites = [...state.setup.cautionSites];
    await save();
    if (running(state)) await refresh(true); else await publish();
    return view(false, { tabId: sender.tab.id, documentId: sender.documentId, visible: true });
  }
  if (action === "disable-warning-banner") {
    state.setup.warningBannerEnabled = false;
    await save(); await publish();
    return view(false, sender.tab && { tabId: sender.tab.id, documentId: sender.documentId, visible: true });
  }
  if (action === "start") {
    setCautionSites(state, message.sites || state.setup.cautionSites);
    setFirstUseSeen(state);
    startSession(state, message.goal, message.keywords, Date.now(), crypto.randomUUID());
    wizardOpen = false;
    await save(); await refresh(true);
    return view(false, { tabId: sender.tab.id, documentId: sender.documentId, visible: true });
  }
  if (action === "new-task") {
    invalidate(); state.session = null; wizardOpen = true; welcomeEntryId = crypto.randomUUID(); state.hidden = false; state.dismissed = false; await save(); await publish();
    return view(false, { tabId: sender.tab.id, documentId: sender.documentId, visible: true });
  }
  if (action === "delete-record") {
    if (!deleteTodayRecord(state, message.sessionId)) throw new Error("삭제할 기록을 찾을 수 없어요.");
    await save(); await publish();
    return view(false, sender.tab && { tabId: sender.tab.id, documentId: sender.documentId, visible: true });
  }
  if (action === "reset" && popup) {
    invalidate(); state = freshState(); storageIssue = ""; notice = ""; wizardOpen = true;
    await save(); await chrome.storage.local.remove(MIGRATION_BACKUP_KEY); await publish(); return view(true);
  }
  if (action === "close") {
    state.hidden = false; state.dismissed = true;
    await save(); await publish();
    return view(false, sender.tab && { tabId: sender.tab.id, documentId: sender.documentId, visible: true });
  }
  if (!running(state)) {
    if (["show", "hide"].includes(action)) {
      state.hidden = action === "hide"; state.dismissed = false;
      await save(); await publish();
      return view(false, sender.tab && { tabId: sender.tab.id, documentId: sender.documentId, visible: true });
    }
    throw new Error("먼저 새 할 일을 시작해주세요.");
  }
  sample();
  if (["catch-cat", "return-cat"].includes(action)) {
    interactWithCat(state, action, message.sessionId, message.warningCount);
    checkpoint = { wall: Date.now(), mono: performance.now() };
    await commit();
    return view(false, { tabId: sender.tab.id, documentId: sender.documentId, visible: true });
  }
  if (action === "end") {
    context?.controller.abort(); checkpoint = null; requestCompletion(state); wizardOpen = false; await commit(); return view(false, { tabId: sender.tab.id, documentId: sender.documentId, visible: true });
  }
  if (action === "hide") { state.hidden = true; state.dismissed = false; }
  else if (action === "show") { state.hidden = false; state.dismissed = false; }
  else if (action === "break") { context?.controller.abort(); state.session.pause = "break"; setMode(state, "break"); checkpoint = { wall: Date.now(), mono: performance.now() }; }
  else if (action === "resume") { state.session.pause = null; }
  else if (action === "refresh") { await refresh(true); return view(false); }
  else throw new Error("지원하지 않는 동작이에요.");
  await save(); await refresh(action === "resume");
  return view(false, { tabId: sender.tab.id, documentId: sender.documentId, visible: true });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !message || typeof message !== "object") return;
  const popup = sender.url === chrome.runtime.getURL("popup.html") || sender.url === chrome.runtime.getURL("privacy.html");
  const content = sender.tab && sender.frameId === 0 && sender.documentId;
  if (!popup && !content) return;
  if (!["cookcook:control", "cookcook:heartbeat", "cookcook:loss-ended"].includes(message.type)) return;
  serial(async () => {
    if (content) await restoreActiveSurface(sender);
    if (message.type === "cookcook:heartbeat" && content) return heartbeat(message, sender);
    if (message.type === "cookcook:loss-ended" && content) {
      if (finishLoss(state, message.id)) await commit();
      return view(false, { tabId: sender.tab.id, documentId: sender.documentId, visible: true });
    }
    return control(message, sender, popup);
  }).then(result => sendResponse({ ok: true, state: result }), error => sendResponse({ ok: false, error: error.message }));
  return true;
});

chrome.action.onClicked.addListener(tab => event(() => openOverlay(tab)));
chrome.tabs.onActivated.addListener(() => event(async () => { if (running(state)) { state.hidden = true; await save(); } await refresh(); }));
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (!tab.active || !(change.url || change.status === "loading" || change.status === "complete")) return;
  // Cancel the old document promptly. Queued URL/complete notifications can
  // then share the current analysis instead of forcing duplicate requests.
  if (context?.tabId === tabId && (change.status === "loading" || (change.url && change.url !== context.url))) {
    sample(); invalidate();
  }
  event(() => refresh());
});
chrome.tabs.onRemoved.addListener(tabId => { surfaces.delete(tabId); if (activeUi?.tabId === tabId) activeUi = null; if (context?.tabId === tabId) event(() => refresh(true)); });
chrome.windows.onFocusChanged.addListener(() => event(() => refresh()));
chrome.idle.onStateChanged.addListener(() => event(() => refresh()));
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === "cookcook-v3-recover") event(() => refresh());
  if (alarm.name === LOCK_RESET_ALARM) event(async () => {
    idle = await idleState();
    if (idle !== "active") await resetIdleExhibition();
  });
});
chrome.runtime.onStartup.addListener(() => event(() => refresh(true)));
chrome.runtime.onInstalled.addListener(details => { if (details.reason === "install") void chrome.runtime.openOptionsPage(); event(() => refresh(true)); });
event(() => refresh(true));
