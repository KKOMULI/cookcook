// Shared scorecard; stored legacy animation timestamps remain readable.
(() => {
  if (globalThis.cookcookCompletion) return;
  const format = ms => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  };
  const css = `
    .cc-completion{color:#392a24;font:19px/1.5 "CookcookSaeum",system-ui,sans-serif;overflow-wrap:anywhere}
    .cc-scene{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:10px;margin:8px 0}
    .cc-pasta{width:72px;height:72px;object-fit:contain;image-rendering:pixelated}
    .cc-bowls{font-size:24px;color:#963e27;font-weight:750;font-variant-numeric:tabular-nums;margin:0}
    .cc-focus,.cc-today{color:#a12e25;font-variant-numeric:tabular-nums;margin:5px 0}
    .cc-focus{font-weight:700}.cc-today{font-size:12px}.cc-status{margin:6px 0}
    .cc-completion [hidden]{display:none!important}
  `;
  function create() {
    const element = document.createElement("div"); element.className = "cc-completion";
    element.innerHTML = '<p class="cc-status" role="status" aria-live="polite"></p><div class="cc-scene"><img class="cc-pasta" alt="파스타"><p class="cc-bowls"></p></div><p class="cc-focus"></p><p class="cc-today"></p>';
    element.querySelector("img").src = globalThis.cookcookVisuals.pastaUrl(0);
    return element;
  }
  function paint(element, result, today = null) {
    const settling = result.bowls === null;
    element.dataset.stage = settling ? "settling" : "result";
    element.querySelector(".cc-status").textContent = settling ? "남은 파스타를 정리하고 있어요" : "완성했어요";
    element.querySelector(".cc-scene").hidden = settling;
    element.querySelector("img").src = globalThis.cookcookVisuals.pastaUrl(Math.max(0, (result.bowls ?? 1) - 1));
    element.querySelector(".cc-bowls").textContent = `× ${result.bowls ?? 0}`;
    element.querySelector(".cc-focus").textContent = `이번 집중 ${format(result.focusMs)}`;
    element.querySelector(".cc-today").hidden = !today;
    if (today) element.querySelector(".cc-today").textContent = `오늘 집중${today.incompleteFocus ? "(일부 기록)" : ""} ${format(today.focusMs)}`;
    return settling ? result.settleUntil : 0;
  }
  globalThis.cookcookCompletion = { css, create, paint };
})();
