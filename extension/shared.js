export const API_BASE = "http://127.0.0.1:8000";
export const labels = { related: "목표와 관련 있어 보여요", unrelated: "목표와 관련이 낮아 보여요" };
export function validGoal(value) {
  return typeof value === "string" && [...value.trim()].length >= 1 && [...value.trim()].length <= 100;
}
export function validKeywords(words) {
  return Array.isArray(words) && words.length >= 1 && words.length <= 12
    && words.every(word => typeof word === "string" && word.trim().length > 0 && [...word.trim()].length <= 40)
    && new Set(words.map(word => word.trim().toLocaleLowerCase())).size === words.length;
}
export function normalizeDomain(value) {
  if (typeof value !== "string") return "";
  const raw = value.trim().toLocaleLowerCase();
  if (!raw) return "";
  try {
    const parsed = new URL(raw.includes("://") ? raw : `https://${raw}`);
    if (!["http:", "https:"].includes(parsed.protocol)) return "";
    return parsed.hostname.replace(/^www\./, "").replace(/\.$/, "");
  } catch { return ""; }
}
export function validCautionSites(values) {
  if (!Array.isArray(values) || values.length > 50) return false;
  const normalized = values.map(normalizeDomain);
  return normalized.every(Boolean) && new Set(normalized).size === normalized.length;
}
export function matchesDomain(url, domains) {
  try {
    const host = new URL(url).hostname.toLocaleLowerCase().replace(/^www\./, "");
    return domains.some(domain => host === domain || host.endsWith(`.${domain}`));
  } catch { return false; }
}
export function supportedUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && url.hostname !== "chromewebstore.google.com" && !(url.hostname === "chrome.google.com" && url.pathname.startsWith("/webstore"));
  } catch { return false; }
}
export async function postJson(path, body, { signal } = {}) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener("abort", cancel, { once: true });
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${API_BASE}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: controller.signal });
    if (!response.ok) throw new Error(`분석 API 오류 (${response.status})`);
    return await response.json();
  } catch (error) {
    if (error.name === "AbortError") throw new Error("서버 응답이 늦어지고 있어요. 잠시 후 다시 시도해주세요.");
    if (error instanceof TypeError) throw new Error("이 기기의 분석 서버에 연결할 수 없어요. 서버 실행 후 다시 시도해주세요.");
    if (error instanceof SyntaxError) throw new Error("서버 응답을 읽을 수 없어요. 다시 시도해주세요.");
    throw error;
  } finally { clearTimeout(timeout); signal?.removeEventListener("abort", cancel); }
}
