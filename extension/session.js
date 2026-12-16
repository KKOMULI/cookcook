import { validGoal, validKeywords, validCautionSites, normalizeDomain } from "./shared.js";

export const STORAGE_KEY = "cookcookStateV2";
export const MIGRATION_BACKUP_KEY = "cookcookBeforeV4";
export const RUN_DURATION = 5000;
export const CELEBRATE_DURATION = 1500;
export const FIVE_MINUTES = 300000;
// Exhibition timing; keep the legacy interval for saved records.
export const FOCUS_INTERVAL_MS = 60000;
export const WARNING_INTERVAL_MS = 30000;
export const DISTRACTION_GRACE = 30000;
export const EXHIBITION_IDLE_SECONDS = 300;
export const MAX_GAP = 5000;
export const MODES = {
  checking: "페이지를 조용히 확인하고 있어요", related: "집중 중", unrelated: "딴짓 중",
  unknown: "판단하기 어려운 시간이에요", paused: "잠시 멈췄어요", break: "휴식 중",
  idle: "화면이 잠겨 있어요", away: "Chrome으로 돌아오면 이어갈게요",
  excluded: "이 페이지는 측정에서 제외해요", error: "분석을 기다리는 동안 시간을 멈췄어요",
  recovering: "저장한 할 일을 다시 확인하고 있어요", ended: "이번 할 일을 마쳤어요",
};

const nonnegative = value => Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;
const integer = value => nonnegative(value) && Number.isSafeInteger(value);
const focusInterval = value => value.focusIntervalMs ?? FIVE_MINUTES;

export function validLauncherPosition(position) {
  return position === null || (!!position && typeof position === "object" && !Array.isArray(position)
    && nonnegative(position.x) && nonnegative(position.y));
}

export function setLauncherPosition(state, position) {
  if (!validLauncherPosition(position)) throw new Error("고양이 위치를 저장할 수 없어요.");
  state.setup.launcherPosition = position === null ? null : { x: position.x, y: position.y };
}

export function dayKey(now) {
  const date = new Date(now);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function emptyDay(date) {
  return { date, focusMs: 0, distractedMs: 0, breakMs: 0, unknownMs: 0, bowls: 0, completedSessions: 0, records: [], incompleteFocus: false, incompleteBowls: false };
}

export function freshState(now = Date.now()) {
  return {
    version: 4,
    wizardOpen: false,
    setup: { firstUseSeen: false, cautionSites: [], warningBannerEnabled: true, launcherPosition: null },
    session: null,
    day: emptyDay(dayKey(now)),
    archive: {},
    lastResult: null,
    migrationNotice: "",
    hidden: false,
    dismissed: false,
  };
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = new Date(`${value}T12:00:00`).getTime();
  return Number.isFinite(time) && dayKey(time) === value;
}

function validDailyTimes(times) {
  return !!times && typeof times === "object" && !Array.isArray(times)
    && Object.entries(times).every(([date, values]) => validDate(date) && !!values
      && ["focusMs", "distractedMs", "breakMs", "unknownMs"].every(key => nonnegative(values[key])));
}

// Only subtract time when every recorded interval can be assigned to a date.
// Legacy records have totals but no trustworthy daily breakdown.
export function hasCompleteDailyTimes(record) {
  if (!record || !validDailyTimes(record.dailyTimes)) return false;
  return ["focusMs", "distractedMs", "breakMs", "unknownMs"].every(field => {
    const total = Object.values(record.dailyTimes).reduce((sum, values) => sum + values[field], 0);
    return nonnegative(record[field]) && Math.abs(total - record[field]) <= 0.001;
  });
}

function validRecord(record) {
  return !!record && typeof record.sessionId === "string" && validGoal(record.goal)
    && ["completedAt", "focusMs", "distractedMs", "breakMs", "unknownMs"].every(key => nonnegative(record[key]))
    && integer(record.bowls) && integer(focusInterval(record)) && focusInterval(record) > 0
    && (record.dailyTimes === undefined || validDailyTimes(record.dailyTimes));
}

function validStats(stats) {
  return !!stats && validDate(stats.date)
    && ["focusMs", "distractedMs", "breakMs", "unknownMs"].every(key => nonnegative(stats[key]))
    && integer(stats.bowls) && integer(stats.completedSessions)
    && Array.isArray(stats.records) && stats.records.every(validRecord)
    && typeof stats.incompleteFocus === "boolean" && typeof stats.incompleteBowls === "boolean";
}

function validLoss(loss) {
  return !!loss && typeof loss.id === "string" && integer(loss.fromCount) && integer(loss.toCount)
    && loss.fromCount === loss.toCount + 1 && nonnegative(loss.createdAt);
}

function validSession(session) {
  if (!session) return true;
  return typeof session.id === "string" && validGoal(session.goal) && validKeywords(session.keywords)
    && Array.isArray(session.cautionSites) && validCautionSites(session.cautionSites)
    && nonnegative(session.startedAt) && (session.endedAt === null || nonnegative(session.endedAt))
    && Object.hasOwn(MODES, session.mode) && [null, "paused", "break"].includes(session.pause)
    && ["focusMs", "roundMs", "distractedMs", "breakMs", "unknownMs"].every(key => nonnegative(session[key]))
    && ["panCount", "focusAwards", "roundLosses", "lossSerial", "warningCount"].every(key => integer(session[key]))
    && integer(focusInterval(session)) && focusInterval(session) > 0
    && session.focusAwards === Math.floor(session.focusMs / focusInterval(session))
    && session.panCount <= session.focusAwards && session.distractedMs >= session.roundMs
    && Array.isArray(session.pendingLosses) && session.pendingLosses.every(validLoss)
    && new Set(session.pendingLosses.map(loss => loss.id)).size === session.pendingLosses.length
    && (session.distractionPolicy === undefined || (session.distractionPolicy === 2 && ["home", "runaway", "caught"].includes(session.catState)))
    && (session.dailyTimes === undefined || validDailyTimes(session.dailyTimes))
    && nonnegative(session.warningUntil) && nonnegative(session.nextWarningMs);
}

function validResult(result) {
  if (result === null) return true;
  return validRecord(result) && validDate(result.date) && nonnegative(result.endedAt)
    && nonnegative(result.runUntil) && nonnegative(result.dropUntil)
    && result.runUntil === result.endedAt + RUN_DURATION
    && result.dropUntil === result.runUntil + CELEBRATE_DURATION;
}

function normalizeMadeBowls(state) {
  const normalizeStats = stats => {
    if (!stats || !Array.isArray(stats.records)) return;
    let correction = 0;
    for (const record of stats.records) {
      const bowls = Math.floor(record.focusMs / focusInterval(record));
      correction += bowls - record.bowls;
      record.bowls = bowls;
    }
    stats.bowls = Math.max(0, stats.bowls + correction);
  };
  normalizeStats(state.day);
  Object.values(state.archive || {}).forEach(normalizeStats);
  if (state.lastResult) state.lastResult.bowls = Math.floor(state.lastResult.focusMs / focusInterval(state.lastResult));
}

export function validState(state) {
  return !!state && state.version === 4
    && !!state.setup && typeof state.setup.firstUseSeen === "boolean" && typeof state.setup.warningBannerEnabled === "boolean" && validLauncherPosition(state.setup.launcherPosition) && validCautionSites(state.setup.cautionSites)
    && validSession(state.session) && validStats(state.day) && validResult(state.lastResult)
    && !!state.archive && !Array.isArray(state.archive) && typeof state.archive === "object"
    && Object.entries(state.archive).every(([date, stats]) => date !== state.day.date && validDate(date) && validStats(stats) && stats.date === date)
    && typeof state.wizardOpen === "boolean"
    && typeof state.migrationNotice === "string" && typeof state.hidden === "boolean" && typeof state.dismissed === "boolean";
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

function warningCountAt(ms) {
  return ms < DISTRACTION_GRACE ? 0 : 1 + Math.floor((ms - DISTRACTION_GRACE) / WARNING_INTERVAL_MS);
}

function nextWarningForCount(count) {
  return DISTRACTION_GRACE + count * WARNING_INTERVAL_MS;
}

function applyTestTiming(session) {
  if (!session || session.endedAt !== null || session.timingProfile === 'quick-test-v1') return;
  const awards = Math.floor(session.focusMs / FOCUS_INTERVAL_MS);
  session.panCount = Math.max(0, session.panCount + awards - session.focusAwards);
  session.focusAwards = awards;
  session.focusIntervalMs = FOCUS_INTERVAL_MS;
  session.timingProfile = 'quick-test-v1';
  session.warningCount = warningCountAt(session.roundMs);
  session.nextWarningMs = nextWarningForCount(session.warningCount);
  session.catState = session.roundMs >= DISTRACTION_GRACE ? 'runaway' : 'home';
}

function upgradeDistraction(session) {
  if (!session || session.distractionPolicy === 2) return;
  session.distractionPolicy = 2;
  session.catState = session.roundMs >= DISTRACTION_GRACE ? "runaway" : "home";
  session.warningCount = warningCountAt(session.roundMs);
  session.nextWarningMs = nextWarningForCount(session.warningCount);
  session.warningUntil = 0;
  session.pendingLosses = [];
  session.panCount = session.focusAwards;
}

export function interactWithCat(state, action, sessionId, warningCount) {
  const session = state.session;
  if (!running(state) || session.id !== sessionId || session.mode !== "unrelated"
    || session.warningCount !== warningCount) return false;
  if (action === "catch-cat" && session.catState === "runaway") session.catState = "caught";
  else if (action === "return-cat" && session.catState === "caught") session.catState = "home";
  else return false;
  return true;
}

function upgradeSession(source, now) {
  if (!source) return null;
  const session = structuredClone(source);
  session.keywords = Array.isArray(session.keywords) && session.keywords.length ? session.keywords.slice(0, 12) : [session.goal];
  session.cautionSites = [];
  session.breakMs = nonnegative(session.breakMs) ? session.breakMs : 0;
  session.unknownMs = nonnegative(session.unknownMs) ? session.unknownMs : 0;
  const oldPending = Array.isArray(session.pendingLosses) ? session.pendingLosses.length : 0;
  session.panCount = Math.max(0, Number(session.panCount) - oldPending);
  session.pendingLosses = [];
  session.focusAwards = Math.floor(session.focusMs / FIVE_MINUTES);
  session.roundLosses = Math.floor(session.roundMs / FIVE_MINUTES);
  session.warningCount = warningCountAt(session.roundMs);
  session.nextWarningMs = nextWarningForCount(session.warningCount);
  session.warningUntil = 0;
  session.lossSerial = integer(session.lossSerial) ? session.lossSerial : 0;
  if (session.endedAt !== null) session.mode = "ended";
  if (!Object.hasOwn(MODES, session.mode)) session.mode = session.endedAt === null ? "recovering" : "ended";
  session.pause = [null, "paused", "break"].includes(session.pause) ? session.pause : null;
  session.startedAt = nonnegative(session.startedAt) ? session.startedAt : now;
  return session;
}

export function migrateState(saved, now = Date.now()) {
  if (saved === undefined) return freshState(now);
  if (saved?.version === 4) {
    const current = structuredClone(saved);
    if (typeof current.wizardOpen !== "boolean") current.wizardOpen = false;
    if (typeof current.dismissed !== "boolean") current.dismissed = false;
    if (typeof current.setup?.warningBannerEnabled !== "boolean") current.setup.warningBannerEnabled = true;
    if (current.setup && typeof current.setup === "object" && !validLauncherPosition(current.setup.launcherPosition)) current.setup.launcherPosition = null;
    normalizeMadeBowls(current);
    if (!validState(current)) throw new Error("저장한 기록의 일부가 없거나 손상되어 읽을 수 없어요. 기존 데이터는 보존했어요.");
    upgradeDistraction(current.session);
    applyTestTiming(current.session);
    return current;
  }
  if (!saved || ![2, 3].includes(saved.version)) throw new Error("이전 기록을 읽을 수 없어요. 기존 데이터는 보존했어요.");
  const state = freshState(now);
  state.setup.firstUseSeen = false;
  state.hidden = !!saved.hidden;
  state.dismissed = false;
  state.session = upgradeSession(saved.session, now);
  const sourceDay = saved.day || {};
  const sourceDate = validDate(sourceDay.date) ? sourceDay.date : dayKey(now);
  state.day = emptyDay(sourceDate);
  for (const key of ["focusMs", "distractedMs", "bowls", "completedSessions"]) if (nonnegative(sourceDay[key])) state.day[key] = sourceDay[key];
  state.day.incompleteFocus = !!sourceDay.incompleteFocus;
  state.day.incompleteBowls = !!sourceDay.incompleteBowls;
  for (const [date, stats] of Object.entries(saved.archive || {})) {
    if (!validDate(date)) continue;
    const upgraded = emptyDay(date);
    for (const key of ["focusMs", "distractedMs", "bowls", "completedSessions"]) if (nonnegative(stats[key])) upgraded[key] = stats[key];
    upgraded.incompleteFocus = !!stats.incompleteFocus;
    upgraded.incompleteBowls = !!stats.incompleteBowls;
    state.archive[date] = upgraded;
  }
  if (saved.lastResult?.goal && validGoal(saved.lastResult.goal)) {
    const endedAt = nonnegative(saved.lastResult.endedAt) ? saved.lastResult.endedAt : now;
    state.lastResult = {
      sessionId: String(saved.lastResult.sessionId || crypto.randomUUID()), goal: saved.lastResult.goal,
      date: validDate(saved.lastResult.date) ? saved.lastResult.date : dayKey(endedAt), endedAt, completedAt: endedAt,
      focusMs: Math.max(0, saved.lastResult.focusMs || 0), distractedMs: Math.max(0, saved.lastResult.distractedMs || 0),
      breakMs: 0, unknownMs: 0, bowls: Math.max(0, Number(saved.lastResult.bowls) || 0),
      runUntil: endedAt + RUN_DURATION, dropUntil: endedAt + RUN_DURATION + CELEBRATE_DURATION,
    };
  }
  upgradeDistraction(state.session);
  applyTestTiming(state.session);
  state.migrationNotice = "이전 버전의 확인 가능한 시간과 그릇 수를 보존했어요. 새 사용 안내와 주의 사이트 설정을 한 번 확인해주세요.";
  rollDay(state, now);
  if (!validState(state)) throw new Error("이전 기록 변환을 확인할 수 없어요. 원본을 보존했어요.");
  return state;
}

export function running(state) { return !!state.session && state.session.endedAt === null; }
export function setFirstUseSeen(state) { state.setup.firstUseSeen = true; }

// Return the next visitor to onboarding without deleting completed records.
export function resetExhibition(state) {
  state.session = null;
  state.lastResult = null;
  state.setup.firstUseSeen = false;
  state.setup.launcherPosition = null;
  state.wizardOpen = true;
  state.hidden = false;
  state.dismissed = false;
  state.migrationNotice = "";
}

export function setCautionSites(state, values) {
  const normalized = [...new Set(values.map(normalizeDomain).filter(Boolean))];
  if (!validCautionSites(normalized)) throw new Error("사이트 주소를 확인해주세요.");
  state.setup.cautionSites = normalized;
}

export function startSession(state, goal, keywords, automaticOrNow, nowOrId, idMaybe) {
  const legacySignature = typeof automaticOrNow === "boolean";
  const now = legacySignature ? nowOrId : automaticOrNow;
  const id = legacySignature ? idMaybe : nowOrId;
  if (running(state)) throw new Error("진행 중인 할 일을 먼저 완료해주세요.");
  if (!validGoal(goal) || !validKeywords(keywords)) throw new Error("할 일과 관련 주제를 확인해주세요.");
  rollDay(state, now);
  state.hidden = false;
  state.session = {
    id, goal: goal.trim(), keywords: keywords.map(word => word.trim()), cautionSites: [...state.setup.cautionSites],
    dailyTimes: {}, startedAt: now, endedAt: null, focusMs: 0, roundMs: 0, distractedMs: 0, breakMs: 0, unknownMs: 0,
    panCount: 0, focusAwards: 0, focusIntervalMs: FOCUS_INTERVAL_MS, timingProfile: 'quick-test-v1', roundLosses: 0, lossSerial: 0, pendingLosses: [],
    mode: "checking", pause: null, warningCount: 0, warningUntil: 0, nextWarningMs: DISTRACTION_GRACE, distractionPolicy: 2, catState: "home",
  };
}

export function setMode(state, mode) {
  if (!Object.hasOwn(MODES, mode) || !running(state)) return;
  const session = state.session;
  session.mode = mode;
  if (mode !== "unrelated") session.warningUntil = 0;
  if (["related"].includes(mode)) {
    session.roundMs = 0; session.roundLosses = 0; session.warningCount = 0; session.nextWarningMs = DISTRACTION_GRACE; session.catState = "home";
  }
}

function addDailyInterval(state, field, from, to, elapsed) {
  const add = (date, ms) => {
    statsFor(state, date)[field] += ms;
    const ledger = state.session?.dailyTimes;
    if (ledger) {
      ledger[date] ||= {focusMs: 0, distractedMs: 0, breakMs: 0, unknownMs: 0};
      ledger[date][field] += ms;
    }
  };
  if (dayKey(from) === dayKey(to) || to === from) { add(dayKey(to), elapsed); return; }
  const end = new Date(to);
  const midnight = new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime();
  const todayMs = elapsed * Math.max(0, Math.min(to - from, to - midnight)) / (to - from);
  add(dayKey(from), elapsed - todayMs);
  add(dayKey(to), todayMs);
}

export function advance(state, from, to, monotonicElapsed) {
  const wall = to - from;
  if (!running(state) || !nonnegative(wall) || wall > MAX_GAP || !nonnegative(monotonicElapsed)
    || monotonicElapsed > MAX_GAP || Math.abs(wall - monotonicElapsed) > 1000) {
    if (state.session) state.session.warningUntil = 0;
    return false;
  }
  const session = state.session;
  const elapsed = monotonicElapsed;
  rollDay(state, to);
  const modeFields = { related: ["focusMs", "focusMs"], unrelated: ["distractedMs", "distractedMs"], break: ["breakMs", "breakMs"], unknown: ["unknownMs", "unknownMs"] };
  const fields = modeFields[session.mode];
  if (fields) { session[fields[0]] += elapsed; addDailyInterval(state, fields[1], from, to, elapsed); }
  if (session.mode === "related") {
    const awards = Math.floor(session.focusMs / focusInterval(session));
    session.panCount += awards - session.focusAwards;
    session.focusAwards = awards;
  } else if (session.mode === "unrelated") {
    session.roundMs += elapsed;
    while (session.roundMs >= session.nextWarningMs) {
      session.warningCount++;
      if (session.warningCount === 1) session.catState = "runaway";
      else if (state.setup.warningBannerEnabled) session.catState = "caught";
      session.warningUntil = 0;
      session.nextWarningMs = nextWarningForCount(session.warningCount);
    }
  }
  return true;
}

export function finishLoss(state, id) {
  const session = state.session;
  if (!session || !id || session.pendingLosses[0]?.id !== id) return false;
  session.pendingLosses.shift();
  return true;
}

export function requestCompletion(state, now = Date.now()) {
  if (!running(state)) return false;
  const session = state.session;
  session.endedAt = now; session.mode = "ended"; session.pause = null; session.warningUntil = 0; session.pendingLosses = [];
  const result = {
    sessionId: session.id, goal: session.goal, date: dayKey(now), endedAt: now, completedAt: now,
    focusMs: session.focusMs, distractedMs: session.distractedMs, breakMs: session.breakMs, unknownMs: session.unknownMs,
    focusIntervalMs: focusInterval(session),
    bowls: Math.floor(session.focusMs / focusInterval(session)), runUntil: now + RUN_DURATION, dropUntil: now + RUN_DURATION + CELEBRATE_DURATION,
  };
  if (session.dailyTimes) result.dailyTimes = structuredClone(session.dailyTimes);
  state.lastResult = result;
  rollDay(state, now);
  const stats = statsFor(state, result.date);
  stats.bowls += result.bowls; stats.completedSessions++; stats.records.push({ ...result });
  return true;
}

export function completionView(state, now = Date.now()) {
  const result = state.lastResult;
  if (!result) return null;
  if (now < result.runUntil) return { ...result, phase: "run", nextAt: result.runUntil };
  if (now < result.dropUntil) return { ...result, phase: "celebrate", nextAt: result.dropUntil };
  return { ...result, phase: "result", nextAt: 0 };
}

export function todaySummary(state, now = Date.now()) {
  const date = dayKey(now);
  const stats = state.day.date === date ? state.day : state.archive[date] || emptyDay(date);
  return { ...stats, hasRecords: stats.focusMs > 0 || stats.distractedMs > 0 || stats.completedSessions > 0 };
}

export function deleteTodayRecord(state, sessionId, now = Date.now()) {
  if (typeof sessionId !== "string" || !sessionId) return false;
  rollDay(state, now);
  const stats = state.day;
  const index = stats.records.findIndex(record => record.sessionId === sessionId);
  if (index < 0) return false;
  const [record] = stats.records.splice(index, 1);
  if (hasCompleteDailyTimes(record)) {
    for (const [date, values] of Object.entries(record.dailyTimes)) {
      const daily = statsFor(state, date);
      for (const field of ["focusMs", "distractedMs", "breakMs", "unknownMs"]) daily[field] = Math.max(0, daily[field] - values[field]);
    }
  }
  // Without a complete ledger, preserve all daily time totals rather than guess.
  stats.bowls = Math.max(0, stats.bowls - record.bowls);
  stats.completedSessions = Math.max(0, stats.completedSessions - 1);
  return true;
}

export function recover(state) {
  if (running(state)) { state.session.mode = state.session.pause || "recovering"; state.session.warningUntil = 0; }
  return state;
}

export function duration(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}
