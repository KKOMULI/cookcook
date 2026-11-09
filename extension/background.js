import { postJson, supportedUrl } from "./shared.js";
import { STORAGE_KEY, MIGRATION_BACKUP_KEY, freshState, migrateState, running, startSession, setMode, advance, finishLoss,
  recover, MODES, todaySummary, completionView, requestCompletion, finalizeCompletion } from "./session.js";

let state, storageIssue = "", context = null, checkpoint = null, idle = "active", notice = "";
let tail = Promise.resolve();
let singleTabId = null;
let lastRefreshMono = -Infinity;
const surfaces = new Map();
const ready = (async () => {
  try {
    await chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
    const stored = await chrome.storage.local.get([STORAGE_KEY, MIGRATION_BACKUP_KEY]), saved = stored[STORAGE_KEY];
    try { state = recover(migrateState(saved)); }
    catch (error) { storageIssue = error.message; state = freshState(); }
    if (!storageIssue) {
      const finalized = finalizeCompletion(state);
      if (saved?.version === 2) {
        const changes = { [STORAGE_KEY]: state };
        if (stored[MIGRATION_BACKUP_KEY] === undefined) changes[MIGRATION_BACKUP_KEY] = saved;
        await chrome.storage.local.set(changes);
      } else if (finalized) await chrome.storage.local.set({ [STORAGE_KEY]: state });
    }
    idle = await idleState();
    if (!await chrome.alarms.get("cookcook-recover")) await chrome.alarms.create("cookcook-recover", { periodInMinutes: 1 });
  } catch { state = freshState(); storageIssue = "저장소에 접근할 수 없어 측정을 멈췄어요. 확장 프로그램을 다시 로드해주세요."; }
})();
function serial(task) {
  const result = tail.then(() => ready).then(task);
  tail = result.catch(() => {});
  return result;
}
function event(task) { serial(task).catch(() => {}); }
// Input inactivity is allowed (reading/video). Only an actual screen lock pauses.
function idleState() { return new Promise(resolve => chrome.idle.queryState(60, value => resolve(value === "locked" ? "locked" : "active"))); }
function sample() {
  const point = { wall: Date.now(), mono: performance.now() };
  if (checkpoint) {
    if (!advance(state, checkpoint.wall, point.wall, point.mono - checkpoint.mono)) notice = "확인하지 못한 시간은 기록에서 제외했어요.";
  }
  checkpoint = null;
  return point;
}
function invalidate() { context?.controller.abort(); context = null; checkpoint = null; }
async function save() {
  if (storageIssue) throw new Error(storageIssue);
  try { await chrome.storage.local.set({ [STORAGE_KEY]: state }); }
  catch {
    checkpoint = null; if (running(state)) setMode(state, "error");
    storageIssue = "기록 저장에 실패해 측정을 멈췄어요. 저장한 기존 기록은 삭제하지 않았어요. 확장 프로그램을 다시 로드해주세요.";
    throw new Error(storageIssue);
  }
}
function view(full = false, surface = null) {
  const s = state.session;
  const active = !!context && context.visible !== false && (!surface || (context.tabId === surface.tabId && context.documentId === surface.documentId));
  const today = todaySummary(state), result = completionView(state);
  const completion = !running(state) && result?.sessionId === s?.id ? result : null;
  return {
    running: running(state), hidden: state.hidden, storageIssue, notice, migrationNotice: state.migrationNotice,
    dashboard: { ...today, status: storageIssue ? "unavailable" : running(state) ? "running" : today.incompleteFocus || today.incompleteBowls ? "partial" : today.hasRecords ? "completed" : "empty" },
    dayDistractedMs: today.distractedMs, completion,
    ...(full ? { lastResult: result && running(state) ? { ...result, phase: "result", nextAt: 0 } : result } : {}),
    session: !s ? null : {
      id: s.id, goal: s.goal, ...(full ? { keywords: s.keywords, startedAt: s.startedAt, automatic: s.automatic, endedAt: s.endedAt } : {}),
      mode: s.mode, modeText: MODES[s.mode], pause: s.pause, focusMs: s.focusMs, roundMs: s.roundMs,
      panCount: s.panCount, pendingLoss: active ? s.pendingLosses[0] || null : null,
      warningUntil: s.mode === "unrelated" ? s.warningUntil : 0, warningLevel: Math.min(s.warningCount, 4),
      corrected: active && !!context?.correction,
    },
    active,
  };
}
async function publish() {
  await Promise.allSettled([...surfaces].map(([tabId, documentId]) => chrome.tabs.sendMessage(tabId, {
    type: "cookcook:state", state: view(false, { tabId, documentId }),
  }, { documentId })));
}
async function commit() { await save(); await publish(); }
async function settleCompletion() {
  if (!storageIssue && finalizeCompletion(state)) await commit();
}
async function foreground() {
  const win = await chrome.windows.getLastFocused();
  if (!win.focused) return null;
  const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
  return tab || null;
}
async function refresh(force = false) {
  await settleCompletion();
  if (storageIssue || !running(state)) {
    if (!storageIssue && state.lastResult && context) await displayCompletion(false);
    else await publish();
    return;
  }
  const point = sample();
  lastRefreshMono = point.mono;
  idle = await idleState();
  const tab = await foreground();
  if (idle !== "active" || !tab) {
    invalidate(); setMode(state, idle !== "active" ? "idle" : "away"); await commit(); return;
  }
  if (!supportedUrl(tab.url)) {
    invalidate(); setMode(state, "excluded"); notice = "Chrome 내부 페이지 또는 접근 권한이 없는 페이지는 측정하지 않아요."; await commit(); return;
  }
  if (tab.status === "loading") {
    invalidate(); setMode(state, state.session.pause || "checking"); await commit(); return;
  }
  if (!state.session.automatic) {
    if (singleTabId === null) singleTabId = tab.id;
    if (tab.id !== singleTabId) {
      invalidate(); setMode(state, "excluded"); notice = "현재 탭 모드예요. 팝업에서 웹사이트 자동 실행을 허용할 수 있어요."; await commit(); return;
    }
  }
  if (!force && context?.tabId === tab.id && context.url === tab.url && tab.status !== "loading") {
    setMode(state, state.session.pause || context.correction || context.label);
    checkpoint = point; await commit(); return;
  }
  invalidate();
  setMode(state, state.session.pause || "checking"); notice = "";
  const current = { tabId: tab.id, url: tab.url, documentId: null, label: "checking", correction: null, controller: new AbortController() };
  context = current;
  try {
    const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["visuals.js", "completion-ui.js", "overlay.js"] });
    current.documentId = result.documentId;
    surfaces.set(tab.id, result.documentId);
  } catch {
    invalidate(); setMode(state, "excluded"); notice = "페이지 접근이 허용되지 않았어요. 사이트 접근 설정을 확인해주세요."; await commit(); return;
  }
  await commit();
  if (!state.session.pause) void analyze(current).catch(() => {});
}
async function displayCompletion(force) {
  const tab = await foreground();
  if (!tab || !supportedUrl(tab.url) || tab.status === "loading" || (!force && tab.id !== context?.tabId)) {
    if (context) context.visible = false;
    if (force) notice = "현재 페이지에는 결과를 표시할 수 없어요. 팝업에서 확인하거나 일반 웹페이지에서 다시 시도해주세요.";
    await publish(); return;
  }
  try {
    const [injected] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["visuals.js", "completion-ui.js", "overlay.js"] });
    if (!context || context.tabId !== tab.id || context.documentId !== injected.documentId) {
      invalidate(); context = { tabId: tab.id, documentId: injected.documentId, url: tab.url, label: "ended", correction: null, controller: new AbortController() };
    }
    surfaces.set(tab.id, injected.documentId);
    context.visible = true;
  } catch { if (context) context.visible = false; notice = "완료 결과는 팝업에서 확인할 수 있어요. 이 페이지에는 표시할 수 없어요."; }
  await publish();
}
async function analyze(current) {
  try {
    const [snapshot] = await chrome.scripting.executeScript({ target: { tabId: current.tabId, documentIds: [current.documentId] }, files: ["snapshot.js"] });
    if (context !== current || current.controller.signal.aborted) return;
    const mainText = snapshot.result?.main_text;
    if (typeof mainText !== "string") throw new Error("페이지 본문을 읽을 수 없어요.");
    if (!mainText.trim()) {
      await serial(async () => {
        if (context !== current || !running(state)) return;
        sample(); current.label = "excluded"; notice = "페이지 본문이 없어 측정에서 제외했어요.";
        setMode(state, state.session.pause || current.label); await commit();
      });
      return;
    }
    const result = await postJson("/v1/classifications", {
      confirmed_keywords: state.session.keywords, main_text: mainText,
    }, { signal: current.controller.signal });
    if (!result || !["related", "unrelated"].includes(result.label)) throw new Error("분석 응답이 올바르지 않아요. 오버레이에서 다시 분석해주세요.");
    await serial(async () => {
      if (context !== current || !running(state)) return;
      // Revalidate focus at completion; stale background-tab results never accrue.
      const tab = await foreground();
      if (!tab || tab.id !== current.tabId || tab.url !== current.url) { await refresh(); return; }
      sample(); current.label = result.label;
      notice = "";
      setMode(state, state.session.pause || current.correction || result.label);
      checkpoint = { wall: Date.now(), mono: performance.now() };
      await commit();
    });
  } catch (error) {
    await serial(async () => {
      if (context !== current || current.controller.signal.aborted || !running(state)) return;
      sample(); current.label = "error"; setMode(state, state.session.pause || current.correction || "error");
      notice = error.message; await commit();
    });
  }
}
async function heartbeat(message, sender) {
  if (!running(state) || storageIssue) return view(false, sender.tab && { tabId: sender.tab.id, documentId: sender.documentId });
  if ((!context && performance.now() - lastRefreshMono >= 10000) || message.routeChanged) await refresh(!!message.routeChanged);
  if (context?.tabId !== sender.tab.id || context.documentId !== sender.documentId) return view(false, { tabId: sender.tab.id, documentId: sender.documentId });
  const tab = await foreground();
  if (!tab || tab.id !== context.tabId || tab.url !== context.url || !message.visible || idle !== "active") {
    await refresh(); return view(false, { tabId: sender.tab.id, documentId: sender.documentId });
  }
  const point = sample();
  setMode(state, state.session.pause || context.correction || context.label);
  checkpoint = point;
  await commit();
  return view(false, { tabId: sender.tab.id, documentId: sender.documentId });
}
async function control(message, sender, popup) {
  const action = message.action;
  if (action === "get") return view(true);
  if (action === "reset" && popup) {
    invalidate(); state = freshState(); storageIssue = ""; notice = "";
    await save(); await chrome.storage.local.remove(MIGRATION_BACKUP_KEY); await publish(); return view(true);
  }
  if (storageIssue) throw new Error(storageIssue);
  if (action === "start" && popup) {
    singleTabId = null;
    startSession(state, message.goal, message.keywords, message.automatic === true, Date.now(), crypto.randomUUID());
    await save(); await refresh(true); return view(true);
  }
  if (action === "show-result" && popup && state.lastResult) {
    if (running(state)) throw new Error("진행 중인 목표가 있어요. 이전 결과는 팝업에서 확인해주세요.");
    state.hidden = false; await save(); await displayCompletion(true); return view(true);
  }
  if (!running(state) && state.lastResult && ["hide", "show", "end"].includes(action)) {
    if (action !== "end") state.hidden = action === "hide";
    await save(); await publish(); return view(popup);
  }
  if (!running(state)) throw new Error("먼저 목표를 시작해주세요.");
  sample();
  if (action === "end") {
    context?.controller.abort(); checkpoint = null;
    requestCompletion(state); await commit(); return view(popup);
  }
  if (action === "hide") state.hidden = true;
  else if (action === "show") state.hidden = false;
  else if (action === "pause" || action === "break") { context?.controller.abort(); state.session.pause = action === "pause" ? "paused" : "break"; setMode(state, state.session.pause); }
  else if (action === "resume") state.session.pause = null;
  else if (action === "related" || action === "unrelated") {
    const tab = await foreground();
    if (!tab || tab.id !== context?.tabId || tab.url !== context?.url) await refresh();
    if (!context?.documentId) throw new Error("접근 가능한 현재 페이지를 먼저 확인해주세요.");
    context.correction = action;
    notice = "이 페이지는 직접 선택한 판정을 사용해요.";
    setMode(state, state.session.pause || action);
  } else if (action === "auto") {
    if (context) context.correction = null;
    await refresh(true); return view(popup);
  } else if (action === "refresh") { await refresh(true); return view(popup); }
  else if (action === "automatic" && popup) state.session.automatic = true;
  else if (!["hide", "show", "pause", "break", "resume"].includes(action)) throw new Error("지원하지 않는 동작이에요.");
  await save();
  await refresh(action === "resume" && context?.label === "checking");
  return view(popup);
}
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !message || typeof message !== "object") return;
  const popup = sender.url === chrome.runtime.getURL("popup.html");
  const content = sender.tab && sender.frameId === 0 && sender.documentId;
  if (!popup && !content) return;
  if (!["cookcook:control", "cookcook:heartbeat", "cookcook:fan-ended"].includes(message.type)) return;
  serial(async () => {
    await settleCompletion();
    if (message.type === "cookcook:heartbeat" && content) return heartbeat(message, sender);
    if (message.type === "cookcook:fan-ended" && content) {
      if (context?.tabId === sender.tab.id && context.documentId === sender.documentId && finishLoss(state, message.id)) {
        finalizeCompletion(state); await commit();
      }
      return view(false, { tabId: sender.tab.id, documentId: sender.documentId });
    }
    if (message.type === "cookcook:control") {
      if (!popup && (context?.tabId !== sender.tab.id || context.documentId !== sender.documentId || !["hide", "show", "pause", "break", "resume", "related", "unrelated", "auto", "refresh", "end"].includes(message.action))) throw new Error("현재 페이지에서 다시 시도해주세요.");
      return control(message, sender, popup);
    }
    throw new Error("요청을 확인할 수 없어요.");
  }).then(result => sendResponse({ ok: true, state: result }), error => sendResponse({ ok: false, error: error.message }));
  return true;
});
chrome.tabs.onActivated.addListener(() => event(() => refresh()));
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (tab.active && (change.url || change.status === "complete" || change.status === "loading")) event(() => refresh(change.status === "loading" || !!change.url));
});
chrome.tabs.onRemoved.addListener(tabId => { surfaces.delete(tabId); if (context?.tabId === tabId) event(() => refresh(true)); });
chrome.windows.onFocusChanged.addListener(() => event(() => refresh()));
chrome.idle.onStateChanged.addListener(value => event(async () => {
  const next = value === "locked" ? "locked" : "active";
  if (idle === next) return;
  idle = next; await refresh();
}));
chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name === "cookcook-recover") event(() => refresh()); });
chrome.permissions.onRemoved.addListener(() => event(() => refresh(true)));
chrome.permissions.onAdded.addListener(() => event(() => refresh(true)));
chrome.runtime.onStartup.addListener(() => event(() => refresh(true)));
chrome.runtime.onInstalled.addListener(details => {
  if (details.reason === "install") void chrome.runtime.openOptionsPage();
  event(() => refresh(true));
});
event(() => refresh(true));
