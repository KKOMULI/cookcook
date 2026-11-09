(() => {
  if (globalThis.__cookcookOverlayV2) return;
  globalThis.__cookcookOverlayV2 = true;
  let state = null, host = null, root = null, sending = false, lastHref = location.href;
  let stackSignature = "", activeLoss = null;
  let warningTimer = null, warningDeadline = 0;
  let completionElement = null, completionTimer = null, completionDeadline = 0;
  let wasShown = false;
  let cook = null, rain = null, rainKey = "";
  const visuals = globalThis.cookcookVisuals;
  const duration = ms => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  };
  function text(selector, value) {
    const node = root.querySelector(selector);
    if (node.textContent !== value) node.textContent = value;
  }
  function showError(message) {
    if (!root) return;
    text(".notice", message); root.querySelector(".notice").hidden = !message;
  }
  async function control(action) {
    if (action === "end" && !confirm("현재 목표의 집중을 완료할까요? 오늘 기록은 유지됩니다.")) return;
    try {
      const response = await chrome.runtime.sendMessage({ type: "cookcook:control", action });
      if (!response?.ok) throw new Error(response?.error || "팝업에서 다시 시도해주세요.");
      render(response.state);
      if (canShow() && ["show", "hide"].includes(action)) root.querySelector(action === "show" ? "[data-action='hide']" : ".launcher").focus({ preventScroll: true });
    } catch (error) { showError(error.message); }
  }
  function mount() {
    wasShown = false;
    document.querySelectorAll("[data-cookcook-overlay]").forEach(node => node.remove());
    host = document.createElement("div"); host.setAttribute("data-cookcook-overlay", "");
    host.style.cssText = "all:initial!important;position:fixed!important;right:12px!important;bottom:12px!important;width:min(276px,calc(100vw - 24px))!important;z-index:2147483647!important;display:block!important;";
    root = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = `
      :host{color-scheme:light}*{box-sizing:border-box}
      section{padding:14px;border:1px solid #cbb6a2;border-radius:16px;background:#fffaf3;color:#392a24;box-shadow:0 4px 20px #0002;font:13px/1.5 system-ui,sans-serif;max-height:calc(100dvh - 24px);overflow:auto}
      header{display:flex;align-items:center;justify-content:space-between}strong{color:#963e27}
      button{border:1px solid #b9a597;border-radius:6px;background:#fffaf3;color:#392a24;cursor:pointer;font:inherit;padding:5px;min-width:30px;min-height:30px}
      button:focus-visible{outline:3px solid #246b9c;outline-offset:2px}
      .launcher{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:4px 6px;width:100%;min-width:0;min-height:44px;padding:9px 12px;border-radius:24px;box-shadow:0 4px 16px #0002;font:13px/1.4 system-ui,sans-serif;font-variant-numeric:tabular-nums}
      .launcher strong,.launcher .compact-time{min-width:0;max-width:100%;overflow-wrap:anywhere}
      .launcher .compact-time{color:#a12e25;font-weight:700}.compact-icon,.alert-icon{width:24px;height:24px;object-fit:contain;image-rendering:pixelated;flex-shrink:0}
      .goal{font-weight:700;overflow-wrap:anywhere;margin:8px 0}.status{margin:8px 0;overflow-wrap:anywhere}
      .scene{display:flex;justify-content:center;height:150px;overflow:hidden}.cooking-art{width:150px;height:150px;max-width:100%;object-fit:contain;image-rendering:pixelated}
      .score{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px}.stack{position:relative;width:40px;height:40px;flex-shrink:0}
      .pan{position:absolute;left:0;width:40px;height:40px;object-fit:contain;image-rendering:pixelated}
      .depart{animation:fan-exit .5s ease-in forwards}
      .pan-count{font-size:20px;font-weight:700;margin:0;color:#963e27;font-variant-numeric:tabular-nums;min-width:0;max-width:100%;overflow-wrap:anywhere}
      .times{font-variant-numeric:tabular-nums;margin:8px 0;overflow-wrap:anywhere}.focus{color:#a12e25;font-weight:700;font-size:18px}.other{color:#626262;font-size:12px}
      .notice{font-size:12px;color:#68564c;overflow-wrap:anywhere;margin:6px 0}
      .controls{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:9px}
      .controls button{min-width:0;max-width:100%;min-height:36px;padding:8px 6px;font:12px/1.4 system-ui,sans-serif;white-space:normal;overflow-wrap:anywhere}
      .controls button[data-action='end'],.controls .retry,.controls[data-paused='true'] .toggle{grid-column:1 / -1}
      .sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}
      [hidden]{display:none!important}@keyframes fan-exit{to{transform:translateX(100vw)}}
      .tomato-rain{position:fixed;inset:0;overflow:hidden;pointer-events:none;user-select:none;z-index:2147483647}
      .tomato{position:absolute;top:-50px;animation:tomato-fall var(--fall) linear infinite;animation-delay:var(--delay);object-fit:contain;image-rendering:pixelated}
      @keyframes tomato-fall{to{transform:translateY(calc(100dvh + 100px)) rotate(var(--spin))}}
      @media(prefers-reduced-motion:reduce){.depart{animation-duration:.01s}.tomato-rain{display:none}}
    `;
    style.textContent += globalThis.cookcookCompletion?.css || "";
    // Only extension-owned static markup is parsed. User/API strings use textContent.
    const section = document.createElement("section"); section.setAttribute("aria-label", "cookcook 요리 상태");
    section.id = "cookcook-panel";
    section.innerHTML = `<header><strong>cookcook</strong><img class="alert-icon" alt="" aria-hidden="true" hidden><button type="button" data-action="hide" aria-label="오버레이 접기">−</button></header>
      <p class="goal"></p><p class="status" role="status" aria-live="polite" hidden></p>
      <div class="scene" aria-hidden="true"></div>
      <div class="score"><div class="stack" aria-hidden="true"></div><p class="pan-count" aria-label="남은 파스타"></p></div><div class="times"><div class="focus"></div><div class="other"></div></div>
      <p class="notice" role="alert" hidden></p><p class="warning sr-only" role="alert" hidden></p>
      <div class="controls"><button type="button" class="toggle" data-action="pause">일시정지</button><button type="button" class="rest" data-action="break">휴식</button><button type="button" class="retry" data-action="refresh" hidden>재시도</button><button type="button" data-action="end">완료</button></div>`;
    section.querySelector(".alert-icon").src = visuals.url("tomato.png");
    section.addEventListener("click", event => { const action = event.target.closest("[data-action]")?.dataset.action; if (action) void control(action); });
    if (globalThis.cookcookCompletion) {
      completionElement = globalThis.cookcookCompletion.create(); completionElement.hidden = true; section.append(completionElement);
    }
    const launcher = document.createElement("button"); launcher.type = "button"; launcher.className = "launcher";
    launcher.setAttribute("aria-label", "cookcook 오버레이 펼치기"); launcher.setAttribute("aria-controls", section.id); launcher.setAttribute("aria-expanded", "false");
    launcher.innerHTML = '<img class="compact-icon" alt="" aria-hidden="true"><strong>cookcook</strong><span class="compact-time"></span>';
    launcher.addEventListener("click", () => { void control("show"); });
    cook?.play(false); cook = visuals.createCook(); section.querySelector(".scene").append(cook.image);
    rain = document.createElement("div"); rain.className = "tomato-rain"; rain.setAttribute("aria-hidden", "true"); rain.hidden = true;
    root.append(style, rain, launcher, section); document.documentElement.append(host);
    stackSignature = "";
  }
  function drawStack() {
    const s = state.session;
    const shown = canShow() && !state.hidden;
    const signature = `${s.id}:${s.panCount}:${s.pendingLoss || ""}:${shown}`;
    if (signature === stackSignature) return;
    stackSignature = signature; activeLoss = null;
    root.querySelectorAll(".flight").forEach(node => node.remove());
    const stack = root.querySelector(".stack"); stack.replaceChildren();
    const visible = 1;
    for (let i = 0; i < visible; i++) {
      const pan = document.createElement("img"); pan.className = "pan"; pan.src = visuals.url("pasta.png"); pan.alt = ""; pan.style.bottom = "0px";
      stack.append(pan);
      if (i === visible - 1 && s.pendingLoss && shown) {
        const rect = pan.getBoundingClientRect();
        if (rect.bottom <= 0 || rect.top >= innerHeight) { stackSignature = ""; continue; }
        // A sibling of the scrollable card escapes its clipping boundaries.
        // Preserve the top pan's viewport position before starting the flight.
        pan.style.position = "fixed"; pan.style.left = `${rect.left}px`;
        pan.style.top = `${rect.top}px`; pan.style.bottom = "auto";
        pan.style.pointerEvents = "none"; pan.setAttribute("aria-hidden", "true");
        root.append(pan);
        const id = s.pendingLoss; activeLoss = id; pan.classList.add("depart", "flight");
        pan.addEventListener("animationend", async () => {
          if (activeLoss !== id) return;
          activeLoss = null;
          try {
            const response = await chrome.runtime.sendMessage({ type: "cookcook:fan-ended", id });
            if (response?.ok) render(response.state);
          } catch { stackSignature = ""; }
        }, { once: true });
      }
    }
  }
  function canShow() {
    return !!state && (state.running || !!state.completion) && state.active && !document.hidden && !document.fullscreenElement;
  }
  function visibility() {
    if (!host || !state) return;
    const shown = canShow();
    const expanded = shown && !state.hidden;
    cook?.play(expanded && state.running && state.session.mode === "related" && !visuals.reduced());
    host.style.setProperty("display", shown ? "block" : "none", "important");
    host.style.setProperty("width", state.hidden ? "min(190px,calc(100vw - 24px))" : "min(276px,calc(100vw - 24px))", "important");
    root.querySelector("section").hidden = state.hidden;
    root.querySelector(".launcher").hidden = !state.hidden;
    root.querySelector(".launcher").setAttribute("aria-expanded", String(!state.hidden));
    if (expanded && !wasShown && completionElement && !completionElement.hidden && state.completion) {
      globalThis.cookcookCompletion.paint(completionElement, state.completion, null, Date.now(), true);
    }
    wasShown = expanded;
    warning();
    const departing = root.querySelector(".depart");
    if (departing) departing.style.animationPlayState = expanded ? "running" : "paused";
  }
  function warning() {
    if (!root || !state?.session) return;
    if (warningDeadline !== state.session.warningUntil) {
      clearTimeout(warningTimer);
      warningDeadline = state.session.warningUntil;
      if (warningDeadline > Date.now()) warningTimer = setTimeout(warning, warningDeadline - Date.now());
    }
    const visible = state.running && canShow() && state.session.mode === "unrelated" && state.session.warningUntil > Date.now();
    const node = root.querySelector(".warning"); node.hidden = !visible;
    root.querySelector(".compact-icon").src = visuals.url(visible ? "tomato.png" : "cooking/cook1.png");
    root.querySelector(".alert-icon").hidden = !visible || !visuals.reduced();
    root.querySelector(".launcher").setAttribute("aria-label", `cookcook 오버레이 펼치기 · ${state.session.modeText}`);
    if (visible) text(".warning", "목표를 확인해주세요.");
    const raining = visible && !visuals.reduced();
    rain.hidden = !raining;
    if (!raining) { rain.replaceChildren(); rainKey = ""; return; }
    const key = `${state.session.id}:${state.session.warningUntil}`;
    if (rainKey === key) return;
    rainKey = key; rain.replaceChildren();
    for (let i = 0; i < 16; i++) {
      const tomato = document.createElement("img"); tomato.className = "tomato"; tomato.src = visuals.url("tomato.png"); tomato.alt = ""; tomato.draggable = false;
      const size = `${18 + Math.random() * 14}px`;
      tomato.style.left = `${Math.random() * 96}%`; tomato.style.width = size; tomato.style.height = size;
      tomato.style.setProperty("--fall", `${2.5 + Math.random() * 2}s`);
      tomato.style.setProperty("--delay", `${Math.random() * 2}s`);
      tomato.style.setProperty("--spin", `${Math.random() * 360 - 180}deg`); rain.append(tomato);
    }
  }
  function render(next) {
    state = next;
    if (!state?.running && !state?.completion) {
      clearTimeout(warningTimer); clearTimeout(completionTimer); warningDeadline = 0; completionDeadline = 0;
      cook?.play(false); cook = null; rain = null; rainKey = "";
      host?.remove(); host = null; root = null; completionElement = null; return;
    }
    if (!host?.isConnected) mount();
    const s = state.session;
    text(".goal", s.goal);
    const labels = { checking: "확인 중", uncertain: "판단 보류", paused: "일시정지", break: "휴식", idle: "대기", away: "대기", excluded: "측정 제외", error: "연결 오류", recovering: "확인 중", finishing: "정산 중" };
    text(".status", labels[s.pause || s.mode] || "");
    text(".focus", `집중 ${duration(s.focusMs)}`);
    text(".compact-time", state.completion?.bowls != null ? `${state.completion.bowls}그릇` : duration(s.focusMs));
    text(".other", `딴짓 ${duration(s.roundMs)}`);
    root.querySelector(".other").hidden = s.roundMs === 0 && s.mode !== "unrelated";
    text(".pan-count", `× ${s.panCount}`);
    showError(state.storageIssue ? "저장 오류. 확장을 새로고침해주세요." : s.mode === "error" ? "서버 연결을 확인해주세요." : "");
    const completed = !!state.completion && state.completion.phase !== "settling";
    for (const selector of [".scene", ".score", ".times"]) root.querySelector(selector).hidden = completed;
    root.querySelector(".status").hidden = completed || !labels[s.pause || s.mode];
    root.querySelector(".controls").hidden = !state.running;
    const paused = !!s.pause || ["paused", "break"].includes(s.mode), failed = s.mode === "error" && !paused;
    const toggle = root.querySelector(".toggle"); toggle.dataset.action = paused ? "resume" : "pause"; toggle.textContent = paused ? "계속하기" : "일시정지"; toggle.hidden = failed;
    root.querySelector(".rest").hidden = paused || failed;
    root.querySelector(".retry").hidden = !failed || !!state.storageIssue;
    root.querySelector(".controls").dataset.paused = String(paused);
    if (completionElement) {
      completionElement.hidden = !completed;
      if (completed) globalThis.cookcookCompletion.paint(completionElement, state.completion, null);
    }
    const nextAt = state.completion?.nextAt || 0;
    if (completionDeadline !== nextAt) {
      clearTimeout(completionTimer); completionDeadline = nextAt;
      if (nextAt) completionTimer = setTimeout(() => { completionDeadline = 0; void beat(); }, Math.max(20, nextAt - Date.now()));
    }
    if (completed) {
      root.querySelectorAll(".flight").forEach(node => node.remove()); activeLoss = null; stackSignature = "";
      root.querySelector(".warning").hidden = true; visibility(); return;
    }
    // The warning changes card height; settle its layout before capturing the
    // top pan's viewport position for the independent flight layer.
    visibility(); warning(); drawStack();
  }
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type !== "cookcook:state") return;
    render(message.state); sendResponse({ ok: true });
  });
  document.addEventListener("fullscreenchange", () => { visibility(); void beat(); });
  document.addEventListener("visibilitychange", () => { visibility(); void beat(); });
  visuals.onMotionChange(() => { visibility(); });
  async function beat() {
    if (sending || (!state?.running && !state?.completion) || document.hidden) return;
    sending = true;
    const routeChanged = location.href !== lastHref; lastHref = location.href;
    try {
      const response = await chrome.runtime.sendMessage({ type: "cookcook:heartbeat", visible: !document.hidden, routeChanged });
      if (response?.ok) render(response.state);
      else showError("연결 오류. 다시 시도해주세요.");
    } catch { showError("연결이 끊겼어요. 페이지를 새로고침해주세요."); }
    finally { sending = false; }
  }
  setInterval(() => { warning(); if (state?.running || (state?.completion && state.completion.phase !== "result")) void beat(); }, 1000);
})();
