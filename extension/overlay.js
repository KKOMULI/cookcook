(() => {
  if (globalThis.__cookcookV3) return;
  globalThis.__cookcookV3 = true;
  const visuals = globalThis.cookcookVisuals;
  if (!visuals?.valid()) return;

  let state = null;
  let host = null;
  let root = null;
  let heartbeatTimer = null;
  let transitionTimer = null;
  let warningTimer = null;
  let completionTimer = null;
  let themeObserver = null;
  let themeMedia = null;
  let themeMediaListener = null;
  const artAnimations = new Set();
  let lastHref = location.href;
  let sending = false;
  let screen = "main";
  let wizardStep = "welcome";
  let draftGoal = "";
  let draftKeywords = [];
  let draftSites = [];
  let activeLoss = "";

  const copy = {
    warning: [
      "주방장님이 노시니까 저도 노는 겁니다?",
      "주방장님, 면보다 영상이 더 잘 익고 있는데요?",
      "주방장님, 파스타가 기다리고 있어요!",
      "주방장님, 이제 주방으로 돌아와 주세요!",
    ],
  };
  const duration = ms => {
    const seconds = Math.max(0, Math.floor(ms / 1000));
    return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  };
  const escapeText = value => String(value ?? "");

  function dispose() {
    clearInterval(heartbeatTimer); clearTimeout(transitionTimer); clearTimeout(warningTimer); clearTimeout(completionTimer);
    themeObserver?.disconnect();
    if (themeMedia && themeMediaListener) themeMedia.removeEventListener("change", themeMediaListener);
    for (const stop of artAnimations) stop();
    artAnimations.clear();
    document.removeEventListener("visibilitychange", surfaceChanged);
    try { chrome.runtime.onMessage.removeListener(receiveState); } catch { /* invalidated */ }
    host?.remove(); host = null; root = null; state = null;
  }
  visuals.onInvalidated(dispose);

  async function control(action, data = {}) {
    if (!visuals.valid()) return null;
    const response = await chrome.runtime.sendMessage({ type: "cookcook:control", action, ...data });
    if (!response?.ok) throw new Error(response?.error || "확장 프로그램을 다시 열어주세요.");
    render(response.state);
    return response.state;
  }

  function parsedColor(value) {
    const match = String(value || "").match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)/i);
    if (!match) return null;
    return { red: Number(match[1]), green: Number(match[2]), blue: Number(match[3]), alpha: match[4] === undefined ? 1 : Number(match[4]) };
  }

  function colorLuminance({ red, green, blue, alpha }) {
    const channel = value => {
      const normalized = ((value * alpha) + (255 * (1 - alpha))) / 255;
      return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
    };
    return (0.2126 * channel(red)) + (0.7152 * channel(green)) + (0.0722 * channel(blue));
  }

  function pageTheme() {
    const x = Math.max(0, innerWidth - Math.min(180, innerWidth / 2));
    const y = Math.max(0, innerHeight - Math.min(180, innerHeight / 2));
    const candidates = [...(document.elementsFromPoint?.(x, y) || []), document.body, document.documentElement];
    for (const element of candidates) {
      if (!element || element === host) continue;
      const color = parsedColor(getComputedStyle(element).backgroundColor);
      if (color && color.alpha >= 0.35) return colorLuminance(color) < 0.34 ? "dark" : "light";
    }
    return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  function applyPageTheme() {
    if (host) host.dataset.theme = pageTheme();
  }

  function mount() {
    document.querySelectorAll("[data-cookcook-v3]").forEach(node => node.remove());
    host = document.createElement("div");
    host.setAttribute("data-cookcook-v3", "");
    host.style.cssText = "all:initial!important;position:fixed!important;right:14px!important;bottom:14px!important;width:min(330px,calc(100vw - 28px))!important;z-index:2147483647!important;display:none!important;pointer-events:none!important;";
    root = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = `
      :host{color-scheme:light;--cream:#FAF8F3;--tomato:#DED1BF;--accent-ink:#6F5E4E;--accent-text:#3B352F;--basil:#E8E0D4;--bar-text:#3B352F;--brown:#3B352F;--border:#BDB5A9;--surface-alt:#F0ECE4;--muted-text:#746E66;--inactive:#80776F;--error:#963A30;--shadow:#5D50431F}
      :host([data-theme="dark"]){color-scheme:dark;--cream:#232529;--tomato:#E4E5E7;--accent-ink:#E4E5E7;--accent-text:#202226;--basil:#2B2D31;--bar-text:#F6F7F8;--brown:#F1F2F3;--border:#555960;--surface-alt:#2E3035;--muted-text:#AEB2B8;--inactive:#AEB2B8;--error:#FFB4AB;--shadow:#00000055}
      *{box-sizing:border-box}.shell,.launcher,.warning-layer,.runner,.loss-flight{pointer-events:auto}
      button,input,textarea{font:inherit}button{cursor:pointer}.shell{position:relative;max-height:calc(100dvh - 28px);overflow:auto;color:var(--brown);background:var(--cream);border:3px solid var(--border);clip-path:polygon(8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%,0 8px);box-shadow:7px 7px 0 var(--shadow);font:13px/1.5 system-ui,sans-serif}
      .bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;background:var(--basil);color:var(--bar-text);border-bottom:3px solid var(--border)}.bar-status{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:900}.bar-actions{display:flex;align-items:center;gap:1px}.bar button{display:grid;place-items:center;color:var(--bar-text);background:transparent;border:0;font-size:18px;line-height:1;min-width:28px;min-height:28px;padding:0}.bar button:hover{background:color-mix(in srgb,var(--bar-text) 10%,transparent)}.bar-tool{font-size:17px!important}.bar-divider{width:1px;height:18px;margin:0 5px;background:color-mix(in srgb,var(--bar-text) 28%,transparent)}.bar [hidden]{display:none!important}
      .body{padding:10px 12px 12px}.title{font-size:18px;line-height:1.3;margin:0 0 6px}.copy{margin:4px 0;color:var(--muted-text)}.muted{color:var(--muted-text);font-size:12px}.error{color:var(--error);font-weight:700;white-space:pre-wrap}.primary,.secondary,.danger{width:100%;min-height:36px;margin-top:7px;border:2px solid var(--border);padding:6px 9px;font-weight:800;box-shadow:3px 3px 0 var(--shadow)}.primary,.danger{color:var(--accent-text);background:var(--tomato)}.secondary{color:var(--brown);background:var(--surface-alt)}button:focus-visible,input:focus-visible,textarea:focus-visible{outline:3px solid #2d6e9a;outline-offset:2px}
      textarea,input{width:100%;border:2px solid var(--border);background:var(--surface-alt);color:var(--brown);padding:9px;border-radius:0}.count{text-align:right;margin:3px 0;font-size:11px}.row{display:flex;gap:7px}.row>*{min-width:0}.row button{width:auto;flex:0 0 auto}.sites,.records{display:grid;gap:7px;margin:10px 0}.site,.record{display:flex;align-items:center;gap:6px;border:2px solid var(--border);background:var(--surface-alt);padding:7px}.site button{border:0;background:transparent;color:var(--accent-ink);font-weight:900}.site span{flex:1;overflow-wrap:anywhere}.keyword-note{margin:7px 0 2px;overflow-wrap:anywhere}.record{display:block}.record-head{display:flex;align-items:center;gap:8px}.record-head strong{flex:1;min-width:0;overflow-wrap:anywhere}.record-delete{border:0;background:transparent;color:var(--accent-ink);font-weight:800;padding:2px 4px}.actions{display:grid;grid-template-columns:1fr 1fr;gap:7px}.actions button{margin-top:0}.actions .wide{grid-column:1/-1}
      .pixel-sprite{display:block;background-repeat:no-repeat;background-position:center;background-size:contain;image-rendering:pixelated}.hero{width:116px;height:116px;margin:4px auto}.mini{width:82px;height:82px}.food{width:74px;height:74px}.scene{position:relative;height:122px;margin:0}.scene .cooking-original{position:absolute;z-index:1;width:122px;height:122px;left:50%;bottom:0;transform:translateX(-50%)}.scene-stack{position:absolute;z-index:2;bottom:5px;width:54px;height:112px;pointer-events:none}.scene-stack.right{right:24px}.scene-stack.left{left:24px}.scene-pan{position:absolute;right:0;width:54px;height:42px}
      .timer{text-align:center;font-size:22px;font-weight:900;font-variant-numeric:tabular-nums;color:var(--accent-ink);line-height:1.15}.timer.away{color:var(--inactive)}.goal-text{text-align:center;white-space:pre-wrap;overflow-wrap:anywhere}.pan-total{text-align:center;font-weight:900;color:var(--accent-ink);margin:5px 0}
      .launcher{width:100%;border:3px solid var(--border);background:var(--cream);color:var(--brown);padding:9px 12px;box-shadow:5px 5px 0 var(--shadow);display:flex;justify-content:space-between;align-items:center;font:700 13px/1.3 system-ui,sans-serif}.launcher-time{color:var(--accent-ink);font-variant-numeric:tabular-nums}
      .warning-layer{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(360px,calc(100vw - 30px));background:var(--cream);border:4px solid var(--border);padding:16px;text-align:center;box-shadow:8px 8px 0 var(--shadow)}.warning-layer .hero{margin:-4px auto 2px}.warning-layer strong{display:block;font:900 18px/1.4 system-ui,sans-serif;word-break:keep-all;overflow-wrap:break-word}.warning-layer small{color:var(--inactive)}
      .runner{position:fixed;width:112px;height:112px;left:calc(100vw - 150px);top:calc(100vh - 150px);animation:runPath 5s linear both,bob .28s steps(2,end) infinite}.runner.reduced{animation:none;left:50%;top:50%;transform:translate(-50%,-50%)}
      @keyframes runPath{0%{left:calc(100vw - 150px);top:calc(100vh - 150px)}25%{left:28px;top:55%}50%{left:46%;top:24px}75%{left:calc(100vw - 150px);top:40%}100%{left:calc(100vw - 150px);top:calc(100vh - 150px)}}
      .loss-flight{position:fixed;width:88px;height:88px;background-repeat:no-repeat;background-position:center;background-size:contain;image-rendering:pixelated;animation:noodleMove .8s ease-out forwards;pointer-events:none}.loss-flight.reduced{animation-duration:.01s}@keyframes noodleMove{to{transform:translateX(var(--travel)) translateY(-32px) rotate(25deg)}}
      .celebrate{position:relative;overflow:hidden}.rain-noodle{position:absolute;top:-20px;color:#e0a423;animation:rain 1.2s linear infinite}@keyframes rain{to{transform:translateY(250px) rotate(160deg)}}
      .summary{display:grid;grid-template-columns:1fr auto;gap:4px;margin:6px 0 8px}.summary dd{margin:0;font-weight:800;font-variant-numeric:tabular-nums}.summary dt{color:var(--muted-text)}.screen-reader{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}[hidden]{display:none!important}
      @media(prefers-reduced-motion:reduce){.runner{animation:none}.rain-noodle{display:none}}
    `;
    const launcher = document.createElement("button"); launcher.className = "launcher"; launcher.type = "button"; launcher.hidden = true;
    launcher.innerHTML = '<span>🍝 <span class="launcher-status">요리 준비 중</span></span><span class="launcher-time"></span>';
    const shell = document.createElement("section"); shell.className = "shell"; shell.setAttribute("aria-label", "cookcook"); shell.hidden = true;
    shell.innerHTML = '<header class="bar"><span class="bar-status" role="status" aria-live="polite">요리 준비 중</span><span class="bar-actions"><button type="button" class="bar-tool" data-header-archive data-local="archive" aria-label="오늘의 기록" title="오늘의 기록">◷</button><button type="button" class="bar-tool" data-header-settings data-local="settings" aria-label="설정" title="설정">⚙</button><span class="bar-divider" data-header-divider aria-hidden="true"></span><button type="button" data-action="hide" aria-label="접기" title="작게 접기">−</button><button type="button" data-action="close" aria-label="화면 닫기" title="화면만 닫기·기록은 계속">×</button></span></header><div class="body"></div>';
    const warning = document.createElement("div"); warning.className = "warning-layer"; warning.hidden = true;
    const effects = document.createElement("div"); effects.className = "effects";
    root.append(style, effects, warning, launcher, shell);
    document.documentElement.append(host);
    applyPageTheme();
    themeObserver = new MutationObserver(applyPageTheme);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
    if (document.body) themeObserver.observe(document.body, { attributes: true, attributeFilter: ["class", "style"] });
    themeMedia = matchMedia("(prefers-color-scheme: dark)");
    themeMediaListener = applyPageTheme;
    themeMedia.addEventListener("change", themeMediaListener);
    launcher.addEventListener("click", () => void runAction("show"));
    shell.addEventListener("click", handleClick);
    shell.addEventListener("submit", handleSubmit);
    shell.addEventListener("input", handleInput);
    shell.addEventListener("keydown", protectTextInput);
    shell.addEventListener("keypress", stopTextInputPropagation);
    shell.addEventListener("keyup", stopTextInputPropagation);
    shell.addEventListener("compositionstart", stopTextInputPropagation);
    shell.addEventListener("compositionupdate", stopTextInputPropagation);
    shell.addEventListener("compositionend", finishTextComposition);
  }

  function sprite(kind, index, className) { return visuals.sprite(kind, index, className).node; }
  function animatedCook(className, start = 0, speed = 90) {
    const art = visuals.cookingSprite(start, className);
    let frame = Math.max(0, Number(start) || 0) % visuals.cooking.length;
    const interval = Math.max(100, speed);
    let animationFrame = 0;
    let lastPaint = 0;
    let stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      if (animationFrame) cancelAnimationFrame(animationFrame);
      artAnimations.delete(stop);
    };
    const paint = now => {
      if (stopped || !art.node.isConnected || !visuals.valid()) { stop(); return; }
      if (!lastPaint) lastPaint = now;
      if (visuals.reduced()) lastPaint = now;
      else if (now - lastPaint >= interval) {
        const elapsedFrames = Math.max(1, Math.floor((now - lastPaint) / interval));
        frame = (frame + elapsedFrames) % visuals.cooking.length;
        art.set(frame);
        lastPaint += elapsedFrames * interval;
      }
      animationFrame = requestAnimationFrame(paint);
    };
    artAnimations.add(stop);
    void visuals.cookingReady.then(() => {
      if (stopped || !art.node.isConnected || !visuals.valid()) { stop(); return; }
      animationFrame = requestAnimationFrame(paint);
    });
    return art.node;
  }
  function body() { return root.querySelector(".body"); }
  function setBody(html) { body().innerHTML = html; }
  function setError(message) {
    const node = body()?.querySelector(".error");
    if (node) node.textContent = message || "";
  }
  function headerText() {
    if (state?.storageIssue) return "기록 확인이 필요해요";
    if (state?.wizard) return {
      welcome: "요리 준비 중", help: "사용 방법", goal: "할 일 정하기",
      sites: "주의 사이트 설정",
    }[wizardStep] || "요리 준비 중";
    if (state?.completion) {
      if (screen === "archive") return "오늘의 기록";
      return state.completion.phase === "celebrate" ? "파스타 완성!" : "요리 완료";
    }
    if (screen === "archive") return "오늘의 기록";
    if (screen === "settings") return "설정";
    if (screen === "help") return "사용 방법";
    return state?.session?.modeText || "상태 확인 중";
  }
  function updateStatusLabels() {
    const label = headerText();
    const header = root?.querySelector(".bar-status");
    const launcher = root?.querySelector(".launcher-status");
    if (header) header.textContent = label;
    if (launcher) launcher.textContent = label;
  }
  async function runAction(action, data = {}) {
    try { await control(action, data); }
    catch (error) { setError(error.message); }
  }

  function renderWelcome() {
    setBody('<h1 class="title">주방장님, 어서 오세요!</h1><p class="copy">저는 파스타를 도울 조수예요.<br>오늘의 할 일을 함께 시작할까요?</p><div class="art"></div><p class="error" role="alert"></p><button class="primary" data-local="welcome-next">할 일 적기 →</button>');
    body().querySelector(".art").append(animatedCook("hero"));
  }

  function renderHelp(first = false) {
    setBody(`<h1 class="title">주방장님, 시작 전에 잠깐!</h1><p class="copy">오늘 할 일을 <strong>100자 안에</strong> 적어주세요.</p><p class="copy">주의 사이트는 설정에서 언제든 추가하거나 삭제할 수 있어요. 접속은 가능하지만 딴짓으로 기록돼요.</p><p class="copy">시간은 자동으로 기록되고, 집중 5분마다 파스타 한 팬이 쌓여요.</p><p class="copy">딴짓이 5분 이어질 때마다 한 팬의 면이 화면 밖으로 날아가요!</p><p class="error" role="alert"></p><button class="primary" data-local="${first ? "help-ack" : "back-settings"}">${first ? "알겠어요, 시작할게요" : "돌아가기"}</button>`);
  }

  function renderGoal() {
    const current = body().querySelector('[data-view="goal"]');
    if (current) { updateCount(current.querySelector("textarea")); return; }
    setBody(`<div data-view="goal"><h1 class="title">오늘은 무엇을 할까요?</h1><p class="copy">오늘 할 일을 한 문장으로 적어주세요.</p><form data-form="goal"><textarea id="sf-goal" rows="4" maxlength="100" autocapitalize="off" required></textarea><p class="count">0/100</p><p class="error" role="alert"></p><button class="primary" type="submit">다음 →</button></form></div>`);
    const input = body().querySelector("textarea"); input.value = draftGoal; updateCount(input); input.focus({ preventScroll: true });
  }

  function normalizeSite(raw) {
    try { return new URL(raw.includes("://") ? raw : `https://${raw}`).hostname.toLowerCase().replace(/^www\./, ""); }
    catch { return ""; }
  }

  function renderSites(settings = false) {
    setBody(`<h1 class="title">${settings ? "주방 설정" : "주의할 사이트"}</h1><p class="copy">주방장님이 자주 들르는 곳이 있나요?</p><div class="sites"></div><div class="row"><input id="sf-site" placeholder="youtube.com"><button class="secondary" data-local="add-site">추가</button></div><p class="muted">접속을 막지 않고 딴짓 시간으로 기록해요.</p>${settings ? "" : '<p class="muted keyword-note"></p>'}<p class="error" role="alert"></p>${settings ? '<button class="secondary" data-local="open-help">사용 방법 다시 보기 →</button><button class="primary" data-local="save-settings">저장하기</button><button class="secondary" data-local="back-main">돌아가기</button>' : '<button class="primary" data-local="start"></button>'}`);
    const keywordNote = body().querySelector(".keyword-note");
    if (keywordNote) keywordNote.textContent = `추출한 키워드: ${draftKeywords.join(", ")}`;
    const list = body().querySelector(".sites");
    draftSites.forEach((site, index) => {
      const row = document.createElement("div"); row.className = "site";
      const label = document.createElement("span"); label.textContent = site;
      const edit = document.createElement("button"); edit.type = "button"; edit.dataset.editSite = String(index); edit.textContent = "수정"; edit.setAttribute("aria-label", `${site} 수정`);
      const remove = document.createElement("button"); remove.type = "button"; remove.dataset.removeSite = String(index); remove.textContent = "×"; remove.setAttribute("aria-label", `${site} 삭제`);
      row.append(label, edit, remove); list.append(row);
    });
    const startButton = body().querySelector('[data-local="start"]');
    if (startButton) startButton.textContent = draftSites.length ? "할 일 시작하기 →" : "건너뛰고 시작하기 →";
  }

  function appendScene(container, mode, phase) {
    container.className = `scene ${mode === "unrelated" ? "away" : ""}`;
    let frame = phase === "prep" ? 0 : phase === "stir" ? 20 : 48;
    if (mode === "unrelated") frame = 8;
    else if (mode !== "related") frame = 0;
    if (!container.querySelector(".cooking-original")) container.append(animatedCook("cooking-original", frame));
  }

  function fillStack(container, count, offset) {
    container.replaceChildren();
    container.hidden = count === 0;
    const step = count <= 1 ? 0 : Math.min(12, 70 / (count - 1));
    for (let i = 0; i < count; i++) {
      const plate = sprite("pasta", offset + i, "scene-pan");
      plate.style.bottom = `${i * step}px`;
      plate.style.zIndex = String(i + 1);
      container.append(plate);
    }
  }

  function appendStack(scene, count) {
    const visible = Math.max(0, count);
    if (scene.dataset.bowls === String(visible)) return;
    scene.dataset.bowls = String(visible);
    const rightCount = visible <= 14 ? Math.min(7, visible) : Math.ceil(visible / 2);
    const leftCount = visible - rightCount;
    fillStack(scene.querySelector(".scene-stack.right"), rightCount, 0);
    fillStack(scene.querySelector(".scene-stack.left"), leftCount, rightCount);
  }

  function renderMain() {
    const session = state.session;
    const paused = session.mode === "break" || session.pause === "break";
    const timer = session.mode === "unrelated" ? session.roundMs : session.focusMs;
    if (!body().querySelector('[data-view="running"]')) setBody(`<div data-view="running"><p class="copy goal-text"></p><div class="scene"><div class="scene-stack left" aria-hidden="true"></div><div class="scene-stack right" aria-hidden="true"></div></div><div class="timer"></div><dl class="summary"><dt>집중</dt><dd data-time="focus"></dd><dt>딴짓</dt><dd data-time="distracted"></dd></dl><p class="error" role="alert"></p><div class="actions"><button class="secondary" data-action="break"></button><button class="danger" data-local="finish">완료</button></div></div>`);
    body().querySelector(".goal-text").textContent = session.goal;
    appendScene(body().querySelector(".scene"), session.mode, session.cookingPhase);
    const timerNode = body().querySelector(".timer"); timerNode.textContent = duration(timer); timerNode.classList.toggle("away", session.mode === "unrelated");
    body().querySelector('[data-time="focus"]').textContent = duration(session.focusMs);
    body().querySelector('[data-time="distracted"]').textContent = duration(session.distractedMs);
    const breakButton = body().querySelector('[data-action="break"],[data-action="resume"]');
    breakButton.dataset.action = paused ? "resume" : "break"; breakButton.textContent = paused ? "다시 시작" : "휴식";
    appendStack(body().querySelector(".scene"), session.panCount + (session.pendingLoss ? 1 : 0));
    setError(state.storageIssue || state.notice);
  }

  function renderArchive() {
    const dashboard = state.dashboard;
    setBody(`<h1 class="title">오늘의 주방 기록</h1><dl class="summary"><dt>집중</dt><dd>${duration(dashboard.focusMs)}</dd><dt>딴짓</dt><dd>${duration(dashboard.distractedMs)}</dd><dt>완성</dt><dd>${dashboard.bowls}그릇</dd></dl><div class="records"></div><button class="secondary" data-local="back-main">돌아가기</button>`);
    const list = body().querySelector(".records");
    if (!dashboard.records.length) list.innerHTML = '<p class="muted">완료한 할 일이 아직 없어요.</p>';
    dashboard.records.slice().reverse().forEach(record => {
      const item = document.createElement("div"); item.className = "record";
      const head = document.createElement("div"); head.className = "record-head";
      const title = document.createElement("strong"); title.textContent = record.goal;
      const remove = document.createElement("button"); remove.type = "button"; remove.className = "record-delete";
      remove.dataset.deleteRecord = record.sessionId; remove.textContent = "삭제"; remove.setAttribute("aria-label", `${record.goal} 기록 삭제`);
      head.append(title, remove); item.append(head); list.append(item);
    });
  }

  function renderCompletion() {
    const result = state.completion;
    if (result.phase === "celebrate") {
      if (!body().querySelector(".celebrate")) {
        setBody(`<div class="celebrate"><h1 class="title">파스타가 완성됐어요!</h1><p class="copy">주방장님, ${result.bowls}그릇 만들었어요!</p><div class="finish-art"></div><span class="rain-noodle" style="left:20%">⌇</span><span class="rain-noodle" style="left:65%;animation-delay:.3s">⌇</span></div>`);
        body().querySelector(".finish-art").append(animatedCook("hero", 32));
      }
      return;
    }
    setBody(`<h1 class="title">수고하셨어요, 주방장님!</h1><p class="copy result-goal"></p><div class="plate"></div><p class="pan-total">이번에 만든 스파게티 ${result.bowls}그릇</p><dl class="summary"><dt>집중</dt><dd>${duration(result.focusMs)}</dd><dt>딴짓</dt><dd>${duration(result.distractedMs)}</dd></dl><p class="error" role="alert"></p><button class="secondary" data-local="share">친구에게 공유하기</button><button class="primary" data-action="new-task">새 할 일</button>`);
    body().querySelector(".result-goal").textContent = result.goal;
    body().querySelector(".plate").append(sprite("pasta", Math.max(0, result.bowls - 1), "hero"));
  }

  function renderWarning() {
    const layer = root.querySelector(".warning-layer");
    clearTimeout(warningTimer);
    const session = state?.session;
    const visible = state?.running && session?.mode === "unrelated" && session.warningUntil > Date.now();
    layer.hidden = !visible;
    const cornerCat = body()?.querySelector(".scene .cooking-original");
    if (cornerCat) cornerCat.hidden = visible;
    if (!visible) { layer.replaceChildren(); delete layer.dataset.level; return; }
    const level = Math.max(1, Math.min(4, session.warningLevel));
    if (layer.dataset.level !== String(level)) {
      layer.replaceChildren(animatedCook("hero", level === 1 ? 12 : 28, 110));
      const strong = document.createElement("strong");
      const small = document.createElement("small");
      layer.append(strong, small); layer.dataset.level = String(level);
    }
    layer.querySelector("strong").textContent = copy.warning[level - 1];
    layer.querySelector("small").textContent = `딴짓 ${Math.floor(session.roundMs / 60000)}분째`;
    warningTimer = setTimeout(renderWarning, Math.max(20, session.warningUntil - Date.now()));
  }

  function renderLoss() {
    const loss = state?.session?.pendingLoss;
    if (!loss || loss.id === activeLoss || !state.active) return;
    activeLoss = loss.id;
    const plates = body()?.querySelectorAll(".scene-stack .scene-pan");
    const stack = plates?.[plates.length - 1] || body()?.querySelector(".scene");
    const rect = stack?.getBoundingClientRect() || { right: innerWidth - 80, top: innerHeight - 150 };
    const effect = document.createElement("span"); effect.className = `loss-flight${visuals.reduced() ? " reduced" : ""}`;
    effect.style.backgroundImage = `url("${visuals.pastaFlight}")`;
    effect.style.left = `${Math.min(innerWidth - 130, rect.right - 70)}px`; effect.style.top = `${Math.max(8, rect.top - 20)}px`;
    effect.style.setProperty("--travel", `${Math.max(100, innerWidth - rect.right + 100)}px`);
    root.querySelector(".effects").append(effect);
    const finish = async () => {
      effect.remove();
      try { const response = await chrome.runtime.sendMessage({ type: "cookcook:loss-ended", id: loss.id }); if (response?.ok) render(response.state); }
      catch { activeLoss = ""; }
    };
    effect.addEventListener("animationend", finish, { once: true });
  }

  function renderRunner() {
    const current = root.querySelector(".runner");
    if (state?.completion?.phase !== "run" || !state.active) { current?.remove(); return; }
    if (current) return;
    const runner = animatedCook(`runner${visuals.reduced() ? " reduced" : ""}`, 40, 75);
    root.querySelector(".effects").append(runner);
  }

  function renderWizard() {
    if (!draftSites.length) draftSites = [...state.setup.cautionSites];
    if (wizardStep === "welcome") renderWelcome();
    else if (wizardStep === "help") renderHelp(true);
    else if (wizardStep === "goal") renderGoal();
    else renderSites(false);
  }

  function render(next) {
    if (!visuals.valid()) return;
    state = next;
    if (!host?.isConnected) mount();
    applyPageTheme();
    const visible = !!state && !state.dismissed && state.active && !document.hidden && (state.running || state.completion || state.wizard);
    host.style.setProperty("display", visible ? "block" : "none", "important");
    if (!visible) return;
    const shell = root.querySelector(".shell");
    const launcher = root.querySelector(".launcher");
    const showArchive = state.running || !!state.completion;
    const showSettings = state.running;
    root.querySelector("[data-header-archive]").hidden = !showArchive;
    root.querySelector("[data-header-settings]").hidden = !showSettings;
    root.querySelector("[data-header-divider]").hidden = !(showArchive || showSettings);
    const collapsed = state.hidden && (state.running || !!state.completion || state.wizard);
    launcher.hidden = !collapsed;
    shell.hidden = collapsed || state.completion?.phase === "run";
    if (state.running) launcher.querySelector(".launcher-time").textContent = duration(state.session.mode === "unrelated" ? state.session.roundMs : state.session.focusMs);
    else if (state.completion) launcher.querySelector(".launcher-time").textContent = `${state.completion.bowls}그릇`;
    else launcher.querySelector(".launcher-time").textContent = "설정";
    if (!shell.hidden) {
      if (state.wizard) renderWizard();
      else if (state.completion) {
        if (screen === "archive") renderArchive(); else renderCompletion();
      } else if (screen === "archive") renderArchive();
      else if (screen === "settings") { draftSites = [...state.setup.cautionSites]; renderSites(true); }
      else if (screen === "help") renderHelp(false);
      else renderMain();
    }
    updateStatusLabels();
    renderWarning(); renderRunner(); renderLoss();
    clearTimeout(completionTimer);
    if (state.completion?.nextAt) completionTimer = setTimeout(() => void beat(), Math.max(20, state.completion.nextAt - Date.now()));
  }

  function updateCount(input) {
    const node = body().querySelector(".count"); if (node) node.textContent = `${[...input.value].length}/100`;
  }

  function handleInput(event) {
    if (event.target.id === "sf-goal") { updateCount(event.target); draftGoal = event.target.value; }
  }

  function textField(event) {
    return event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement ? event.target : null;
  }

  function stopTextInputPropagation(event) {
    if (textField(event)) event.stopPropagation();
  }

  function finishTextComposition(event) {
    const field = textField(event);
    if (!field) return;
    event.stopPropagation();
    if (field.id === "sf-goal") {
      draftGoal = field.value;
      updateCount(field);
    }
  }

  function protectTextInput(event) {
    const field = textField(event);
    if (!field) return;
    if (event.isComposing || event.keyCode === 229) { event.stopPropagation(); return; }
    const blockedSpace = (event.key === " " || event.code === "Space") && event.defaultPrevented
      && !field.readOnly && !field.disabled;
    event.stopPropagation();
    if (!blockedSpace) return;
    const start = field.selectionStart ?? field.value.length;
    const end = field.selectionEnd ?? start;
    field.setRangeText(" ", start, end, "end");
    field.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertText", data: " " }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (event.target.dataset.form !== "goal") return;
    draftGoal = body().querySelector("#sf-goal").value.trim();
    if (!draftGoal) { setError("오늘 할 일을 적어주세요."); return; }
    setError("");
    try {
      const next = await control("suggest", { goal: draftGoal });
      draftKeywords = [...new Set((next.payload?.keywords || []).map(word => String(word).trim()).filter(Boolean))].slice(0, 12);
      if (!draftKeywords.length) draftKeywords = [draftGoal];
      wizardStep = "sites"; render(next);
    } catch (error) { setError(error.message); }
  }

  async function handleClick(event) {
    const action = event.target.closest("[data-action]")?.dataset.action;
    if (action) {
      if (action === "end" && !confirm("현재 할 일을 완료할까요? 기록은 즉시 저장됩니다.")) return;
      if (action === "new-task") { screen = "main"; wizardStep = "goal"; draftGoal = ""; draftKeywords = []; }
      await runAction(action); return;
    }
    const deleteRecordId = event.target.closest("[data-delete-record]")?.dataset.deleteRecord;
    if (deleteRecordId) {
      if (confirm("이 기록을 삭제할까요? 오늘의 시간과 그릇 합계에서도 제외됩니다.")) await runAction("delete-record", { sessionId: deleteRecordId });
      return;
    }
    const removeSite = event.target.closest("[data-remove-site]")?.dataset.removeSite;
    if (removeSite !== undefined) { draftSites.splice(Number(removeSite), 1); renderSites(screen === "settings"); return; }
    const editSite = event.target.closest("[data-edit-site]")?.dataset.editSite;
    if (editSite !== undefined) {
      const value = draftSites.splice(Number(editSite), 1)[0] || "";
      renderSites(screen === "settings");
      const input = body().querySelector("#sf-site"); input.value = value; input.focus({ preventScroll: true }); return;
    }
    const local = event.target.closest("[data-local]")?.dataset.local;
    if (!local) return;
    if (local === "welcome-next") { wizardStep = state.setup.firstUseSeen ? "goal" : "help"; render(state); }
    else if (local === "help-ack") { try { await control("ack-first-use"); wizardStep = "goal"; render(state); } catch (error) { setError(error.message); } }
    else if (local === "add-site") {
      const value = normalizeSite(body().querySelector("#sf-site").value.trim());
      if (!value) { setError("youtube.com처럼 사이트 주소를 입력해주세요."); return; }
      if (!draftSites.includes(value)) draftSites.push(value); renderSites(screen === "settings");
    } else if (local === "start") {
      await runAction("start", { goal: draftGoal, keywords: draftKeywords, sites: draftSites });
    } else if (local === "finish") {
      if (confirm("현재 할 일을 완료할까요? 기록은 즉시 저장됩니다.")) await runAction("end");
    } else if (local === "archive") { screen = "archive"; render(state); }
    else if (local === "settings") { screen = "settings"; draftSites = [...state.setup.cautionSites]; render(state); }
    else if (local === "open-help") { screen = "help"; render(state); }
    else if (local === "back-settings") { screen = "settings"; render(state); }
    else if (local === "back-main") { screen = "main"; render(state); }
    else if (local === "save-settings") { try { await control("save-sites", { sites: draftSites }); screen = "main"; render(state); } catch (error) { setError(error.message); } }
    else if (local === "share") {
      const result = state.completion;
      const text = `${result.goal}\n집중 ${duration(result.focusMs)} · 딴짓 ${duration(result.distractedMs)} · 파스타 ${result.bowls}그릇`;
      try { if (navigator.share) await navigator.share({ title: "cookcook", text }); else await navigator.clipboard.writeText(text); setError("공유 내용을 준비했어요."); }
      catch { setError("공유를 취소했어요."); }
    }
  }

  function receiveState(message, sender, sendResponse) {
    if (!visuals.valid() || message.type !== "cookcook:state") return;
    render(message.state); sendResponse({ ok: true });
  }
  chrome.runtime.onMessage.addListener(receiveState);
  function surfaceChanged() { if (visuals.valid()) { render(state); void beat(); } }
  document.addEventListener("visibilitychange", surfaceChanged);
  visuals.onMotionChange(() => render(state));

  async function beat() {
    if (!visuals.valid() || sending || !state || document.hidden) return;
    sending = true;
    const routeChanged = location.href !== lastHref; lastHref = location.href;
    try {
      const response = await chrome.runtime.sendMessage({ type: "cookcook:heartbeat", visible: !document.hidden, routeChanged });
      if (response?.ok) render(response.state);
    } catch { /* extension reloaded */ }
    finally { sending = false; }
  }
  heartbeatTimer = setInterval(() => { if (state?.running || state?.completion) void beat(); }, 1000);
})();
