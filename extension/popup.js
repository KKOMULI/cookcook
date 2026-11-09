import { postJson, validGoal, validKeywords, supportedUrl } from "./shared.js";
import { duration, dayKey } from "./session.js";
const goal = document.querySelector("#goal");
const status = document.querySelector("#status");
const startForm = document.querySelector("#start-form");
const consent = document.querySelector("#consent");
const fields = document.querySelector("#keyword-fields");
let suggestedGoal = "";
let busy = false;
let latest = null;
let completionElement = null, completionTimer = null, scheduledAt = 0;
if (globalThis.cookcookCompletion) {
  const style = document.createElement("style"); style.textContent = globalThis.cookcookCompletion.css; document.head.append(style);
  completionElement = globalThis.cookcookCompletion.create(); document.querySelector("#completion-view").append(completionElement);
}
function setText(selector, value) {
  const node = document.querySelector(selector); if (node.textContent !== value) node.textContent = value;
}
async function command(action, data = {}) {
  const response = await chrome.runtime.sendMessage({ type: "cookcook:control", action, ...data });
  if (!response?.ok) throw new Error(response?.error || "확장 프로그램을 다시 로드하고 시도해주세요.");
  return response.state;
}
function renderState(state) {
  latest = state;
  const today = state.dashboard || { focusMs: 0, distractedMs: state.dayDistractedMs || 0, bowls: 0, status: "empty" };
  const titles = { empty: "오늘 기록이 아직 없어요", running: "목표 진행 중", completed: "오늘의 기록", partial: "이전 기록을 일부 복원했어요", unavailable: "저장한 기록을 확인할 수 없어요" };
  setText("#dashboard-status", titles[state.storageIssue ? "unavailable" : today.status] || titles.empty);
  setText("#today-focus-label", today.incompleteFocus ? "오늘 집중(일부 기록)" : "오늘 집중");
  setText("#today-bowls-label", today.incompleteBowls ? "완료한 그릇(일부 기록)" : "완료한 그릇");
  setText("#today-focus", state.storageIssue ? "—" : duration(today.focusMs));
  setText("#today-distracted", state.storageIssue ? "—" : duration(today.distractedMs));
  setText("#today-bowls", state.storageIssue ? "—" : `${today.bowls}그릇`);
  document.querySelector("#migration-notice").hidden = !state.migrationNotice;
  setText("#migration-notice", state.migrationNotice || "");
  const result = state.lastResult;
  document.querySelector("#completion-panel").hidden = !result || !!state.storageIssue;
  document.querySelector("#show-result").hidden = state.running;
  if (result && completionElement) {
    setText("#completion-goal", result.goal); setText("#completion-date", `${result.date} · 최근 완료`);
    globalThis.cookcookCompletion.paint(completionElement, result, today);
  }
  const nextAt = result?.nextAt || 0;
  if (scheduledAt !== nextAt) {
    clearTimeout(completionTimer); scheduledAt = nextAt;
    if (nextAt) completionTimer = setTimeout(() => { scheduledAt = 0; command("get").then(renderState).catch(error => { status.textContent = error.message; }); }, Math.max(20, nextAt - Date.now()));
  }
  document.querySelector("#enable-sites").hidden = !state.running || state.session.automatic;
  document.querySelector("#goal-form").hidden = state.running || result?.phase === "settling";
  if (state.running) {
    startForm.hidden = true;
  }
  if (state.storageIssue) status.textContent = state.storageIssue;
  else if (state.running || state.lastResult) status.textContent = !state.running || ["excluded", "error"].includes(state.session?.mode) ? state.notice || "" : "";
}
const keywords = Array.from({ length: 5 }, (_, index) => {
  const row = document.createElement("div"); row.className = "keyword-row";
  const label = document.createElement("label"); label.htmlFor = `keyword-${index}`; label.textContent = `키워드 ${index + 1}`;
  const input = document.createElement("input"); input.id = label.htmlFor; input.required = true; input.maxLength = 80; input.autocomplete = "off";
  row.append(label, input); fields.append(row); return input;
});
function setBusy(value) {
  busy = value;
  document.querySelectorAll("button, input").forEach(node => { node.disabled = value; });
  document.querySelector("main").setAttribute("aria-busy", String(value));
}
goal.addEventListener("keydown", event => {
  if (event.key === "Enter" && event.isComposing) event.preventDefault();
});
function updateGoal(event) {
  if ([...goal.value].length > 40 && !event.isComposing) goal.value = [...goal.value].slice(0, 40).join("");
  document.querySelector("#goal-count").textContent = `${[...goal.value].length} / 40자`;
  startForm.hidden = true; consent.checked = false; suggestedGoal = "";
}
goal.addEventListener("input", updateGoal);
goal.addEventListener("compositionend", updateGoal);
document.querySelector("#goal-form").addEventListener("submit", async event => {
  event.preventDefault(); if (busy) return;
  if (!validGoal(goal.value)) { status.textContent = "목표를 3~40자로 입력해주세요."; return; }
  setBusy(true); startForm.hidden = true; consent.checked = false; status.textContent = "키워드를 정리하고 있어요…";
  try {
    const result = await postJson("/v1/goals/keywords", { goal: goal.value.trim() });
    if (!Array.isArray(result.keywords) || !result.keywords.every(word => typeof word === "string")) throw new Error("키워드 응답을 확인할 수 없어요. 다시 시도해주세요.");
    const words = [...new Set(result.keywords.map(word => word.trim()).filter(Boolean))].slice(0, 5);
    keywords.forEach((input, index) => { input.value = (words[index] || "").slice(0, 80); });
    suggestedGoal = goal.value.trim(); startForm.hidden = false;
    status.textContent = words.length < 5 ? "제안이 5개보다 적어요. 빈칸을 채우고 키워드를 확인해주세요." : "키워드를 확인한 뒤 이 페이지에서 시작해주세요.";
  } catch (error) { status.textContent = error.message; }
  finally { setBusy(false); if (!startForm.hidden) (keywords.find(input => !input.value) || keywords[0]).focus(); }
});
startForm.addEventListener("submit", async event => {
  event.preventDefault(); if (busy) return;
  const words = keywords.map(input => input.value.trim());
  if (!validGoal(goal.value) || goal.value.trim() !== suggestedGoal || !validKeywords(words) || !consent.checked) { status.textContent = "목표와 서로 다른 키워드 5개, 데이터 사용 확인이 필요해요."; return; }
  setBusy(true); status.textContent = "페이지에서 요리를 준비하고 있어요…";
  try {
    if (document.querySelector("#automatic").checked) {
      const granted = await chrome.permissions.request({ origins: ["http://*/*", "https://*/*"] });
      if (!granted) throw new Error("자동 실행 권한이 허용되지 않았어요. 체크를 해제하면 현재 탭에서 시작할 수 있어요.");
    }
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id && !tab.url) throw new Error("페이지 정보에 접근할 수 없어요. 사이트 접근 설정을 확인하고 페이지의 확장 아이콘을 다시 눌러주세요.");
    if (!tab?.id || !supportedUrl(tab.url)) throw new Error("이 페이지에서는 시작할 수 없어요. 일반 웹페이지에서 확장 아이콘을 다시 눌러주세요.");
    renderState(await command("start", { goal: suggestedGoal, keywords: words, automatic: document.querySelector("#automatic").checked }));
  } catch (error) { status.textContent = error.message; }
  finally { setBusy(false); }
});
document.querySelector("#enable-sites").addEventListener("click", async () => {
  if (busy) return;
  try {
    const granted = await chrome.permissions.request({ origins: ["http://*/*", "https://*/*"] });
    if (!granted) throw new Error("권한을 허용한 웹사이트에서만 자동 실행할 수 있어요.");
    renderState(await command("automatic"));
  } catch (error) { status.textContent = error.message; }
});
document.querySelector("#reset").addEventListener("click", async () => {
  if (busy || !confirm("목표, 날짜별 기록, 최근 완료 결과와 이전 버전 백업을 모두 삭제할까요?")) return;
  try { renderState(await command("reset")); goal.value = ""; updateGoal({}); status.textContent = "저장한 기록을 삭제했어요."; }
  catch (error) { status.textContent = error.message; }
});
document.querySelector("#show-result").addEventListener("click", async () => {
  try { renderState(await command("show-result")); } catch (error) { status.textContent = error.message; }
});
command("get").then(renderState).catch(error => { status.textContent = error.message; });
setInterval(() => {
  if (!busy && latest && (latest.running || (latest.lastResult && latest.lastResult.phase !== "result") || latest.dashboard?.date !== dayKey(Date.now()))) command("get").then(renderState).catch(error => { status.textContent = error.message; });
}, 1000);
