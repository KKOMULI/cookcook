import { validGoal, validKeywords } from "./shared.js";

export const STORAGE_KEY = "cookcookStateV2";
export const MIGRATION_BACKUP_KEY = "cookcookBeforeV3";
export const RUN_DURATION = 5000;
export const DROP_DURATION = 1200;
export const FIVE_MINUTES = 300000;
export const MAX_GAP = 5000;
export const MODES = {
  checking: "페이지를 확인하고 있어요", related: "목표와 관련 있어 보여요",
  unrelated: "목표와 관련이 낮아 보여요", uncertain: "아직 판단하기 어려워요",
  paused: "잠시 멈췄어요", break: "편하게 쉬어가세요", idle: "화면이 잠겨 있어요",
  away: "Chrome으로 돌아오면 이어갈게요", excluded: "이 페이지는 측정에서 제외해요",
  error: "분석을 기다리는 동안 시간을 멈췄어요", recovering: "저장한 목표를 다시 확인하고 있어요",
  finishing: "남은 파스타를 정리하고 있어요", ended: "이번 목표를 마쳤어요",
};
export function dayKey(now) {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function freshState(now = Date.now()) {
  return { version: 3, session: null, day: emptyDay(dayKey(now)), archive: {}, lastResult: null, migrationNotice: "", hidden: false };
}
function emptyDay(date) {
  return { date, focusMs: 0, distractedMs: 0, bowls: 0, completedSessions: 0, incompleteFocus: false, incompleteBowls: false };
}
const nonnegative = n => Number.isFinite(n) && n >= 0 && n <= Number.MAX_SAFE_INTEGER;
function validDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = new Date(`${value}T12:00:00`).getTime();
  return Number.isFinite(time) && dayKey(time) === value;
}
export function validLegacyState(state) {
  if (!state || state.version !== 2 || typeof state.hidden !== "boolean" || !state.day || !validDay(state.day.date) || !nonnegative(state.day.distractedMs)) return false;
  const s = state.session;
  if (s === null) return true;
  return !!s && typeof s.id === "string" && validGoal(s.goal) && validKeywords(s.keywords) && nonnegative(s.startedAt)
    && (s.endedAt === null || nonnegative(s.endedAt)) && Object.hasOwn(MODES, s.mode)
    && [null, "paused", "break"].includes(s.pause) && typeof s.automatic === "boolean"
    && ["focusMs", "roundMs", "distractedMs", "panCount", "focusAwards", "roundLosses", "lossSerial", "warningCount", "warningUntil", "nextWarningMs"].every(k => nonnegative(s[k]))
    && ["panCount", "focusAwards", "roundLosses", "lossSerial", "warningCount"].every(k => Number.isSafeInteger(s[k]))
    && s.focusAwards === Math.floor(s.focusMs / FIVE_MINUTES)
    && s.roundLosses === Math.floor(s.roundMs / FIVE_MINUTES)
    && s.panCount <= s.focusAwards && s.distractedMs >= s.roundMs
    && s.nextWarningMs >= FIVE_MINUTES && s.nextWarningMs > s.roundMs && Array.isArray(s.pendingLosses) && s.pendingLosses.length <= s.panCount
    && s.pendingLosses.every(id => typeof id === "string") && new Set(s.pendingLosses).size === s.pendingLosses.length;
}
function validStats(day) {
  return !!day && validDay(day.date) && ["focusMs", "distractedMs", "bowls", "completedSessions"].every(k => nonnegative(day[k]))
    && Number.isSafeInteger(day.bowls) && Number.isSafeInteger(day.completedSessions)
    && typeof day.incompleteFocus === "boolean" && typeof day.incompleteBowls === "boolean";
}
function validResult(result) {
  if (result === null) return true;
  if (!result || typeof result.sessionId !== "string" || !validGoal(result.goal) || !validDay(result.date)
    || !["endedAt", "focusMs", "distractedMs", "settleUntil"].every(k => nonnegative(result[k]))
    || typeof result.posted !== "boolean" || typeof result.legacy !== "boolean") return false;
  if (result.bowls === null) return !result.posted && result.finalizedAt === null && result.runUntil === null && result.dropUntil === null;
  return result.posted && Number.isSafeInteger(result.bowls) && result.bowls >= 0 && result.bowls <= Math.floor(result.focusMs / FIVE_MINUTES)
    && ["finalizedAt", "runUntil", "dropUntil"].every(k => nonnegative(result[k]))
    && result.runUntil === result.finalizedAt + RUN_DURATION && result.dropUntil === result.runUntil + DROP_DURATION;
}
export function validState(state) {
  if (!state || state.version !== 3 || !validLegacyState({ ...state, version: 2 }) || !validStats(state.day)
    || !state.archive || Array.isArray(state.archive) || typeof state.archive !== "object" || typeof state.migrationNotice !== "string"
    || !validResult(state.lastResult)) return false;
  if (!Object.entries(state.archive).every(([date, stats]) => validDay(date) && date !== state.day.date && validStats(stats) && stats.date === date)) return false;
  if (state.session && (state.session.endedAt === null ? ["ended", "finishing"].includes(state.session.mode) : !["ended", "finishing"].includes(state.session.mode))) return false;
  const s = state.session, result = state.lastResult;
  if (s && result?.sessionId === s.id) {
    if (!["goal", "endedAt", "focusMs", "distractedMs"].every(key => result[key] === s[key])) return false;
    if (result.posted && (result.bowls !== s.panCount || s.pendingLosses.length !== 0)) return false;
  }
  if (state.lastResult?.bowls === null) return state.session?.endedAt !== null && state.session?.id === state.lastResult.sessionId && state.session.mode === "finishing";
  return state.session?.mode !== "finishing";
}
function statsFor(state, date) {
  if (state.day.date === date) return state.day;
  if (!Object.hasOwn(state.archive, date)) state.archive[date] = emptyDay(date);
  return state.archive[date];
}
function rollDay(state, now) {
  const date = dayKey(now);
  if (state.day.date === date) return;
  state.archive[state.day.date] = state.day;
  state.day = Object.hasOwn(state.archive, date) ? state.archive[date] : emptyDay(date);
  delete state.archive[date];
}
export function todaySummary(state, now = Date.now()) {
  const date = dayKey(now);
  const stats = state.day.date === date ? state.day : state.archive[date] || emptyDay(date);
  return { ...stats, hasRecords: stats.focusMs > 0 || stats.distractedMs > 0 || stats.completedSessions > 0 };
}
export function completionView(state, now = Date.now()) {
  const result = state.lastResult;
  if (!result) return null;
  let phase = "result", nextAt = 0;
  if (result.bowls === null) { phase = "settling"; nextAt = result.settleUntil; }
  return { ...result, phase, nextAt };
}
export function migrateState(saved, now = Date.now()) {
  if (saved === undefined) return freshState(now);
  if (!saved || typeof saved !== "object") throw new Error("저장한 기록을 읽을 수 없어요. 기존 데이터는 보존했어요.");
  if (saved.version === 3) {
    if (!validState(saved)) throw new Error("저장한 기록의 일부가 없거나 손상되어 읽을 수 없어요. 기존 데이터는 보존했어요.");
    return structuredClone(saved);
  }
  if (!validLegacyState(saved) || saved.session?.mode === "finishing") throw new Error("이전 기록을 읽을 수 없어요. 기존 데이터는 보존했어요.");
  const state = freshState(now), s = saved.session ? structuredClone(saved.session) : null;
  state.hidden = saved.hidden; state.session = s;
  const oldDay = emptyDay(saved.day.date);
  oldDay.distractedMs = saved.day.distractedMs;
  const hadRecords = !!s || saved.day.distractedMs > 0;
  oldDay.incompleteFocus = hadRecords; oldDay.incompleteBowls = hadRecords;
  state.day = oldDay;
  if (s) {
    const end = s.endedAt ?? now;
    // Attribute only when the preserved session lies entirely within one day.
    if (dayKey(s.startedAt) === dayKey(end)) {
      const stats = statsFor(state, dayKey(end)); stats.focusMs += s.focusMs; stats.incompleteFocus = true;
    }
    else if (s.focusMs > 0) {
      statsFor(state, dayKey(end)).incompleteFocus = true;
      state.migrationNotice = "이전 세션의 날짜별 집중 시간을 나눌 수 없어 오늘 합계에 임의로 더하지 않았어요. 세션 전체 시간은 보존했어요.";
    }
    if (s.endedAt !== null) {
      s.mode = "ended"; s.pause = null; s.warningUntil = 0;
      s.panCount = Math.max(0, s.panCount - s.pendingLosses.length); s.pendingLosses = [];
      const date = dayKey(s.endedAt), stats = statsFor(state, date);
      stats.bowls += s.panCount; stats.completedSessions++;
      stats.incompleteFocus = true; stats.incompleteBowls = true;
      state.lastResult = { sessionId: s.id, goal: s.goal, date, endedAt: s.endedAt, focusMs: s.focusMs, distractedMs: s.distractedMs,
        bowls: s.panCount, settleUntil: s.endedAt, finalizedAt: s.endedAt, runUntil: s.endedAt + RUN_DURATION,
        dropUntil: s.endedAt + RUN_DURATION + DROP_DURATION, posted: true, legacy: true };
    }
  }
  if (hadRecords) state.migrationNotice ||= "이전 버전은 여러 세션의 오늘 집중·그릇 합계를 저장하지 않았어요. 확인 가능한 기록만 옮겼으며 이전 원본도 보관했어요.";
  rollDay(state, now);
  if (!validState(state)) throw new Error("이전 기록 변환을 확인할 수 없어요. 원본을 보존했어요.");
  return state;
}
export function running(state) { return !!state.session && state.session.endedAt === null; }
export function startSession(state, goal, keywords, automatic, now, id) {
  if (running(state)) throw new Error("진행 중인 목표를 먼저 종료해주세요.");
  if (state.lastResult?.bowls === null) throw new Error("이전 세션의 완료 기록을 정리하고 있어요. 잠시 후 시작해주세요.");
  if (!validGoal(goal) || !validKeywords(keywords)) throw new Error("목표와 서로 다른 키워드 5개를 확인해주세요.");
  rollDay(state, now);
  state.hidden = true;
  state.session = { id, goal: goal.trim(), keywords: keywords.map(k => k.trim()), automatic, startedAt: now, endedAt: null,
    focusMs: 0, roundMs: 0, distractedMs: 0, panCount: 0, focusAwards: 0, roundLosses: 0, lossSerial: 0,
    pendingLosses: [], mode: "checking", pause: null, warningCount: 0, warningUntil: 0, nextWarningMs: FIVE_MINUTES };
}
export function setMode(state, mode) {
  if (!Object.hasOwn(MODES, mode) || !running(state)) return;
  const s = state.session;
  s.mode = mode;
  if (mode !== "unrelated") s.warningUntil = 0;
  if (mode === "related" || mode === "break") {
    s.roundMs = 0; s.roundLosses = 0; s.warningCount = 0; s.nextWarningMs = FIVE_MINUTES;
  }
}
// Only observed intervals are credited. Tick count and wall-clock-only recovery
// never generate time. A stale/negative/clock-jumped interval credits zero.
export function advance(state, from, to, monotonicElapsed) {
  const wall = to - from;
  if (!running(state) || !nonnegative(wall) || wall > MAX_GAP || !nonnegative(monotonicElapsed) || monotonicElapsed > MAX_GAP || Math.abs(wall - monotonicElapsed) > 1000) {
    if (state.session) state.session.warningUntil = 0;
    return false;
  }
  const s = state.session;
  const ms = monotonicElapsed;
  rollDay(state, to);
  if (s.mode === "related" || s.mode === "unrelated") {
    const field = s.mode === "related" ? "focusMs" : "distractedMs";
    if (dayKey(from) !== dayKey(to) && wall > 0) {
      const end = new Date(to), midnight = new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime();
      const todayMs = ms * Math.max(0, Math.min(wall, to - midnight)) / wall;
      statsFor(state, dayKey(from))[field] += ms - todayMs;
      state.day[field] += todayMs;
    } else state.day[field] += ms;
  }
  if (s.mode === "related") {
    s.focusMs += ms;
    const awards = Math.floor(s.focusMs / FIVE_MINUTES);
    s.panCount += awards - s.focusAwards; s.focusAwards = awards;
  } else if (s.mode === "unrelated") {
    s.roundMs += ms; s.distractedMs += ms;
    const losses = Math.floor(s.roundMs / FIVE_MINUTES);
    for (let i = s.roundLosses; i < losses; i++) {
      if (s.panCount > s.pendingLosses.length) s.pendingLosses.push(`${s.id}:loss:${++s.lossSerial}`);
    }
    s.roundLosses = losses;
    if (s.roundMs >= s.nextWarningMs) {
      s.warningCount++; s.warningUntil = to + 10000;
      s.nextWarningMs += [240000, 180000, 120000, 60000][Math.min(s.warningCount - 1, 3)];
    }
  }
  return true;
}
export function finishLoss(state, id) {
  const s = state.session;
  const finishing = s?.mode === "finishing" && state.lastResult?.sessionId === s.id && state.lastResult.bowls === null;
  if ((!running(state) && !finishing) || !id || s.pendingLosses[0] !== id) return false;
  s.pendingLosses.shift(); s.panCount = Math.max(0, s.panCount - 1); return true;
}
export function requestCompletion(state, now = Date.now()) {
  const s = state.session;
  if (!running(state)) return false;
  s.endedAt = now; s.mode = "finishing"; s.pause = null; s.warningUntil = 0;
  state.lastResult = { sessionId: s.id, goal: s.goal, date: dayKey(now), endedAt: now, focusMs: s.focusMs,
    distractedMs: s.distractedMs, bowls: null, settleUntil: now + s.pendingLosses.length * 750,
    finalizedAt: null, runUntil: null, dropUntil: null, posted: false, legacy: false };
  finalizeCompletion(state, now);
  return true;
}
export function finalizeCompletion(state, now = Date.now()) {
  const r = state.lastResult, s = state.session;
  if (!r || r.posted || !s || r.sessionId !== s.id) return false;
  if (s.pendingLosses.length && now < r.settleUntil) return false;
  // If no presentation surface exists, finish reserved losses after their
  // presentation budget. Active sessions still require animation acknowledgments.
  while (s.pendingLosses.length) finishLoss(state, s.pendingLosses[0]);
  r.bowls = s.panCount; r.finalizedAt = Math.min(now, r.settleUntil);
  r.runUntil = r.finalizedAt + RUN_DURATION; r.dropUntil = r.runUntil + DROP_DURATION;
  r.posted = true; s.mode = "ended";
  rollDay(state, now);
  const stats = statsFor(state, r.date);
  stats.bowls += r.bowls; stats.completedSessions++;
  return true;
}
export function recover(state) {
  if (running(state)) { state.session.mode = state.session.pause || "recovering"; state.session.warningUntil = 0; }
  return state;
}
export function duration(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(seconds / 3600)).padStart(2, "0")}:${String(Math.floor(seconds / 60) % 60).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}
