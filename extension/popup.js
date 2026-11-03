const API_BASE = "http://127.0.0.1:8000";
const goalInput = document.querySelector("#goal");
const keywordsInput = document.querySelector("#keywords");
const statusNode = document.querySelector("#status");
const suggestButton = document.querySelector("#suggest");
const analyzeButton = document.querySelector("#analyze");

function setBusy(busy) {
  suggestButton.disabled = busy;
  analyzeButton.disabled = busy;
}

async function postJson(path, body) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`API 오류 (${response.status})`);
  return response.json();
}

suggestButton.addEventListener("click", async () => {
  const goal = goalInput.value.trim();
  if (goal.length < 3) {
    statusNode.textContent = "목표를 3자 이상 입력해주세요.";
    return;
  }
  setBusy(true);
  statusNode.textContent = "키워드를 정리하고 있어요…";
  try {
    const result = await postJson("/v1/goals/keywords", { goal });
    keywordsInput.value = result.keywords.join(", ");
    statusNode.textContent = "제안된 키워드를 확인하고 수정한 뒤 페이지를 분석하세요.";
  } catch (error) {
    statusNode.textContent = `${error.message}. 백엔드 서버가 실행 중인지 확인해주세요.`;
  } finally {
    setBusy(false);
  }
});

analyzeButton.addEventListener("click", async () => {
  const goal = goalInput.value.trim();
  const confirmedKeywords = keywordsInput.value.split(",").map((word) => word.trim()).filter(Boolean);
  if (goal.length < 3 || confirmedKeywords.length === 0) {
    statusNode.textContent = "목표를 입력하고 키워드를 확인해주세요.";
    return;
  }
  setBusy(true);
  statusNode.textContent = "현재 탭의 제목, 헤딩, 주요 텍스트를 분석하고 있어요…";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url?.startsWith("http")) {
      throw new Error("현재 페이지에서는 분석을 실행할 수 없습니다.");
    }
    const [{ result: page }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const main = document.querySelector("main, article, [role='main']") || document.body;
        const headings = [...document.querySelectorAll("h1, h2, h3")]
          .map((node) => node.innerText.trim())
          .filter(Boolean)
          .slice(0, 20);
        return {
          url: `${location.origin}${location.pathname}`,
          title: document.title,
          headings,
          main_text: (main?.innerText || "").slice(0, 5000),
        };
      },
    });
    const result = await postJson("/v1/classifications", { goal, confirmed_keywords: confirmedKeywords, page });
    const labels = { related: "목표와 관련 있어 보여요", unrelated: "목표와 관련이 낮아 보여요", uncertain: "아직 판단하기 어려워요" };
    statusNode.textContent = `${labels[result.label]} (${Math.round(result.confidence * 100)}%)\n${result.reason}`;
  } catch (error) {
    statusNode.textContent = `${error.message}. 백엔드 서버와 현재 페이지 접근 권한을 확인해주세요.`;
  } finally {
    setBusy(false);
  }
});
