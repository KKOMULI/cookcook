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
  const artTimers = new Set();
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
    for (const timer of artTimers) clearInterval(timer);
    artTimers.clear();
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

  function mount() {
    document.querySelectorAll("[data-cookcook-v3]").forEach(node => node.remove());
    host = document.createElement("div");
    host.setAttribute("data-cookcook-v3", "");
    host.style.cssText = "all:initial!important;position:fixed!important;right:14px!important;bottom:14px!important;width:min(330px,calc(100vw - 28px))!important;z-index:2147483647!important;display:none!important;pointer-events:none!important;";
    root = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = `
      :host{color-scheme:light;--cream:#FFF8E3;--tomato:#C94C2C;--basil:#47784C;--brown:#382D27;--inactive:#8C8980}
      *{box-sizing:border-box}.shell,.launcher,.warning-layer,.runner,.loss-flight{pointer-events:auto}
      button,input,textarea{font:inherit}button{cursor:pointer}.shell{position:relative;max-height:calc(100dvh - 28px);overflow:auto;color:var(--brown);background:var(--cream);border:3px solid var(--brown);clip-path:polygon(8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%,0 8px);box-shadow:7px 7px 0 #382d2740;font:13px/1.5 system-ui,sans-serif}
      .bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;background:var(--basil);color:#fff;border-bottom:3px solid var(--brown)}.bar-status{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:900}.bar button{color:#fff;background:transparent;border:0;font-size:18px;min-width:30px}
      .body{padding:10px 12px 12px}.title{font-size:18px;line-height:1.3;margin:0 0 6px}.copy{margin:4px 0;color:#5d4a40}.muted{color:#756d66;font-size:12px}.error{color:#9f2d1e;font-weight:700;white-space:pre-wrap}.primary,.secondary,.danger{width:100%;min-height:36px;margin-top:7px;border:2px solid var(--brown);padding:6px 9px;font-weight:800;box-shadow:3px 3px 0 #382d2733}.primary{color:#fff;background:var(--tomato)}.secondary{color:var(--brown);background:#fffdf5}.danger{color:#fff;background:var(--brown)}button:focus-visible,input:focus-visible,textarea:focus-visible{outline:3px solid #2d6e9a;outline-offset:2px}
      textarea,input{width:100%;border:2px solid var(--brown);background:#fffdf5;color:var(--brown);padding:9px;border-radius:0}.count{text-align:right;margin:3px 0;font-size:11px}.row{display:flex;gap:7px}.row>*{min-width:0}.row button{width:auto;flex:0 0 auto}.chips,.sites,.records{display:grid;gap:7px;margin:10px 0}.chip,.site,.record{display:flex;align-items:center;gap:6px;border:2px solid var(--brown);background:#fffdf5;padding:7px}.chip input{border:0;padding:3px;background:transparent}.chip button,.site button{border:0;background:transparent;color:var(--tomato);font-weight:900}.site span{flex:1;overflow-wrap:anywhere}.record{display:block}.record strong{display:block}.record-meta{font-size:11px;color:#68564c}.actions{display:grid;grid-template-columns:1fr 1fr;gap:7px}.actions button{margin-top:0}.actions .wide{grid-column:1/-1}
      .pixel-sprite{display:block;background-repeat:no-repeat;background-position:center;background-size:contain;image-rendering:pixelated}.hero{width:116px;height:116px;margin:4px auto}.mini{width:82px;height:82px}.food{width:74px;height:74px}.scene{position:relative;height:122px;margin:0}.scene .cooking-original{position:absolute;width:122px;height:122px;left:50%;bottom:0;transform:translateX(-50%)}
      .timer{text-align:center;font-size:22px;font-weight:900;font-variant-numeric:tabular-nums;color:var(--tomato);line-height:1.15}.timer.away{color:var(--inactive)}.goal-text{text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.stack{display:flex;justify-content:center;align-items:flex-end;margin:2px 0}.pan{width:54px;height:42px;margin-left:-33px}.pan:first-child{margin-left:0}.pan-total{text-align:center;font-weight:900;color:var(--tomato);margin:5px 0}
      .launcher{width:100%;border:3px solid var(--brown);background:var(--cream);color:var(--brown);padding:9px 12px;box-shadow:5px 5px 0 #382d2733;display:flex;justify-content:space-between;align-items:center;font:700 13px/1.3 system-ui,sans-serif}.launcher-time{color:var(--tomato);font-variant-numeric:tabular-nums}
      .warning-layer{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(360px,calc(100vw - 30px));background:var(--cream);border:4px solid var(--brown);padding:16px;text-align:center;box-shadow:8px 8px 0 #382d2740}.warning-layer .hero{margin:-4px auto 2px}.warning-layer strong{display:block;font:900 18px/1.4 system-ui,sans-serif}.warning-layer small{color:var(--inactive)}
      .runner{position:fixed;width:112px;height:112px;left:calc(100vw - 150px);top:calc(100vh - 150px);animation:runPath 5s linear both,bob .28s steps(2,end) infinite}.runner.reduced{animation:none;left:50%;top:50%;transform:translate(-50%,-50%)}
      @keyframes runPath{0%{left:calc(100vw - 150px);top:calc(100vh - 150px)}25%{left:28px;top:55%}50%{left:46%;top:24px}75%{left:calc(100vw - 150px);top:40%}100%{left:calc(100vw - 150px);top:calc(100vh - 150px)}}
      .loss-flight{position:fixed;width:88px;height:88px;background-repeat:no-repeat;background-position:center;background-size:contain;image-rendering:pixelated;animation:noodleMove .8s ease-out forwards;pointer-events:none}.loss-flight.reduced{animation-duration:.01s}@keyframes noodleMove{to{transform:translateX(var(--travel)) translateY(-32px) rotate(25deg)}}
      .celebrate{position:relative;overflow:hidden}.rain-noodle{position:absolute;top:-20px;color:#e0a423;animation:rain 1.2s linear infinite}@keyframes rain{to{transform:translateY(250px) rotate(160deg)}}
      .summary{display:grid;grid-template-columns:1fr auto;gap:4px;margin:6px 0 8px}.summary dd{margin:0;font-weight:800;font-variant-numeric:tabular-nums}.summary dt{color:#68564c}.screen-reader{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}[hidden]{display:none!important}
      @media(prefers-reduced-motion:reduce){.runner{animation:none}.rain-noodle{display:none}}
    `;
    const launcher = document.createElement("button"); launcher.className = "launcher"; launcher.type = "button"; launcher.hidden = true;
    launcher.innerHTML = '<span>🍝 <span class="launcher-status">요리 준비 중</span></span><span class="launcher-time"></span>';
    const shell = document.createElement("section"); shell.className = "shell"; shell.setAttribute("aria-label", "cookcook"); shell.hidden = true;
    shell.innerHTML = '<header class="bar"><span class="bar-status" role="status" aria-live="polite">요리 준비 중</span><button type="button" data-action="hide" aria-label="접기">−</button></header><div class="body"></div>';
    const warning = document.createElement("div"); warning.className = "warning-layer"; warning.hidden = true;
    const effects = document.createElement("div"); effects.className = "effects";
    root.append(style, effects, warning, launcher, shell);
    document.documentElement.append(host);
    launcher.addEventListener("click", () => void runAction("show"));
    shell.addEventListener("click", handleClick);
    shell.addEventListener("submit", handleSubmit);
    shell.addEventListener("input", handleInput);
  }

  function sprite(kind, index, className) { return visuals.sprite(kind, index, className).node; }
  function animatedCook(className, start = 0, speed = 90) {
    const art = visuals.sprite("cook", start, className);
    let frame = Math.max(0, Number(start) || 0) % visuals.cooking.length;
    const timer = setInterval(() => {
      if (!art.node.isConnected || !visuals.valid()) {
        clearInterval(timer); artTimers.delete(timer); return;
      }
      if (visuals.reduced()) return;
      frame = (frame + 1) % visuals.cooking.length;
      art.set(frame);
    }, Math.max(100, speed));
    artTimers.add(timer);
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
      keywords: "관련 주제 확인", sites: "주의 사이트 설정",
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
    setBody(`<h1 class="title">오늘은 무엇을 할까요?</h1><p class="copy">오늘 할 일을 한 문장으로 적어주세요.</p><form data-form="goal"><textarea id="sf-goal" rows="4" maxlength="200" required></textarea><p class="count">0/100</p><p class="error" role="alert"></p><button class="primary" type="submit">관련 주제 보기 →</button></form>`);
    const input = body().querySelector("textarea"); input.value = draftGoal; updateCount(input); input.focus({ preventScroll: true });
  }

  function renderKeywords() {
    setBody('<h1 class="title">이 주제로 준비할게요</h1><p class="copy">수정은 선택이에요. 그대로 시작해도 돼요.</p><div class="chips"></div><div class="row"><input id="sf-keyword" placeholder="관련 주제 추가"><button class="secondary" data-local="add-keyword">추가</button></div><p class="error" role="alert"></p><button class="primary" data-local="keywords-next">다음 →</button><button class="secondary" data-local="goal-back">뒤로</button>');
    const chips = body().querySelector(".chips");
    draftKeywords.forEach((word, index) => {
      const row = document.createElement("label"); row.className = "chip";
      const input = document.createElement("input"); input.value = word; input.dataset.keyword = String(index); input.maxLength = 80;
      const remove = document.createElement("button"); remove.type = "button"; remove.dataset.removeKeyword = String(index); remove.textContent = "×"; remove.setAttribute("aria-label", `${word} 삭제`);
      row.append(input, remove); chips.append(row);
    });
  }

  function normalizeSite(raw) {
    try { return new URL(raw.includes("://") ? raw : `https://${raw}`).hostname.toLowerCase().replace(/^www\./, ""); }
    catch { return ""; }
  }

  function renderSites(settings = false) {
    setBody(`<h1 class="title">${settings ? "주방 설정" : "주의할 사이트"}</h1><p class="copy">주방장님이 자주 들르는 곳이 있나요?</p><div class="sites"></div><div class="row"><input id="sf-site" placeholder="youtube.com"><button class="secondary" data-local="add-site">추가</button></div><p class="muted">접속을 막지 않고 딴짓 시간으로 기록해요.</p><p class="error" role="alert"></p>${settings ? '<button class="secondary" data-local="open-help">사용 방법 다시 보기 →</button><button class="primary" data-local="save-settings">저장하기</button><button class="secondary" data-local="back-main">돌아가기</button>' : '<button class="primary" data-local="start">할 일 시작하기 →</button><button class="secondary" data-local="start">건너뛰기</button>'}`);
    const list = body().querySelector(".sites");
    draftSites.forEach((site, index) => {
      const row = document.createElement("div"); row.className = "site";
      const label = document.createElement("span"); label.textContent = site;
      const edit = document.createElement("button"); edit.type = "button"; edit.dataset.editSite = String(index); edit.textContent = "수정"; edit.setAttribute("aria-label", `${site} 수정`);
      const remove = document.createElement("button"); remove.type = "button"; remove.dataset.removeSite = String(index); remove.textContent = "×"; remove.setAttribute("aria-label", `${site} 삭제`);
      row.append(label, edit, remove); list.append(row);
    });
  }

  function appendScene(container, mode, phase) {
    container.className = `scene ${mode === "unrelated" ? "away" : ""}`;
    let frame = phase === "prep" ? 0 : phase === "stir" ? 20 : 48;
    if (mode === "unrelated") frame = 8;
    else if (mode !== "related") frame = 0;
    if (!container.querySelector(".cooking-original")) container.append(animatedCook("cooking-original", frame));
  }

  function appendStack(container, count) {
    container.replaceChildren();
    const visible = Math.min(3, Math.max(0, count));
    container.hidden = visible === 0;
    for (let i = 0; i < visible; i++) container.append(sprite("pasta", count - visible + i, "pan"));
  }

  function renderMain() {
    const session = state.session;
    const paused = session.mode === "break" || session.pause === "break";
    const timer = session.mode === "unrelated" ? session.roundMs : session.focusMs;
    if (!body().querySelector('[data-view="running"]')) setBody(`<div data-view="running"><p class="copy goal-text"></p><div class="scene"></div><div class="timer"></div><div class="stack" aria-hidden="true"></div><p class="pan-total"></p><dl class="summary"><dt>집중</dt><dd data-time="focus"></dd><dt>딴짓</dt><dd data-time="distracted"></dd></dl><p class="error" role="alert"></p><div class="actions"><button class="secondary wide" data-action="break"></button><button class="danger wide" data-local="finish">할 일을 모두 완료했어요!</button><button class="secondary" data-local="archive">오늘의 기록</button><button class="secondary" data-local="settings">설정</button></div></div>`);
    body().querySelector(".goal-text").textContent = session.goal;
    appendScene(body().querySelector(".scene"), session.mode, session.cookingPhase);
    const timerNode = body().querySelector(".timer"); timerNode.textContent = duration(timer); timerNode.classList.toggle("away", session.mode === "unrelated");
    body().querySelector('[data-time="focus"]').textContent = duration(session.focusMs);
    body().querySelector('[data-time="distracted"]').textContent = duration(session.distractedMs);
    const breakButton = body().querySelector('[data-action="break"],[data-action="resume"]');
    breakButton.dataset.action = paused ? "resume" : "break"; breakButton.textContent = paused ? "다시 시작" : "휴식하기";
    appendStack(body().querySelector(".stack"), session.panCount + (session.pendingLoss ? 1 : 0));
    body().querySelector(".pan-total").textContent = `만든 스파게티 ${session.panCount}그릇`;
    setError(state.storageIssue || state.notice);
  }

  function renderArchive() {
    const dashboard = state.dashboard;
    setBody(`<h1 class="title">오늘의 주방 기록</h1><dl class="summary"><dt>집중</dt><dd>${duration(dashboard.focusMs)}</dd><dt>딴짓</dt><dd>${duration(dashboard.distractedMs)}</dd><dt>완성</dt><dd>${dashboard.bowls}그릇</dd></dl><div class="records"></div><button class="secondary" data-local="back-main">돌아가기</button>`);
    const list = body().querySelector(".records");
    if (!dashboard.records.length) list.innerHTML = '<p class="muted">완료한 할 일이 아직 없어요.</p>';
    dashboard.records.slice().reverse().forEach(record => {
      const item = document.createElement("div"); item.className = "record";
      const title = document.createElement("strong"); title.textContent = record.goal;
      const meta = document.createElement("span"); meta.className = "record-meta"; meta.textContent = `${duration(record.focusMs)} 집중 · ${duration(record.distractedMs)} 딴짓 · ${record.bowls}그릇`;
      item.append(title, meta); list.append(item);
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
    setBody(`<h1 class="title">수고하셨어요, 주방장님!</h1><p class="copy result-goal"></p><div class="plate"></div><p class="pan-total">이번에 만든 스파게티 ${result.bowls}그릇</p><dl class="summary"><dt>집중</dt><dd>${duration(result.focusMs)}</dd><dt>딴짓</dt><dd>${duration(result.distractedMs)}</dd></dl><p class="error" role="alert"></p><button class="secondary" data-local="share">친구에게 공유하기</button><button class="secondary" data-local="archive">오늘의 기록</button><button class="primary" data-action="new-task">새 할 일</button>`);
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
    const stack = body()?.querySelector(".stack");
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
    else if (wizardStep === "keywords") renderKeywords();
    else renderSites(false);
  }

  function render(next) {
    if (!visuals.valid()) return;
    state = next;
    if (!host?.isConnected) mount();
    const visible = !!state && state.active && !document.hidden && (state.running || state.completion || state.wizard);
    host.style.setProperty("display", visible ? "block" : "none", "important");
    if (!visible) return;
    const shell = root.querySelector(".shell");
    const launcher = root.querySelector(".launcher");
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
    if ([...input.value].length > 100) input.value = [...input.value].slice(0, 100).join("");
    const node = body().querySelector(".count"); if (node) node.textContent = `${[...input.value].length}/100`;
  }

  function handleInput(event) {
    if (event.target.id === "sf-goal") { updateCount(event.target); draftGoal = event.target.value; }
    if (event.target.dataset.keyword !== undefined) draftKeywords[Number(event.target.dataset.keyword)] = event.target.value;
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
      wizardStep = "keywords"; render(next);
    } catch (error) { setError(error.message); }
  }

  async function handleClick(event) {
    const action = event.target.closest("[data-action]")?.dataset.action;
    if (action) {
      if (action === "end" && !confirm("현재 할 일을 완료할까요? 기록은 즉시 저장됩니다.")) return;
      if (action === "new-task") { screen = "main"; wizardStep = "goal"; draftGoal = ""; draftKeywords = []; }
      await runAction(action); return;
    }
    const removeKeyword = event.target.closest("[data-remove-keyword]")?.dataset.removeKeyword;
    if (removeKeyword !== undefined) { draftKeywords.splice(Number(removeKeyword), 1); renderKeywords(); return; }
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
    else if (local === "goal-back") { wizardStep = "goal"; render(state); }
    else if (local === "add-keyword") {
      const input = body().querySelector("#sf-keyword"); const value = input.value.trim();
      if (value && draftKeywords.length < 12 && !draftKeywords.some(word => word.toLowerCase() === value.toLowerCase())) draftKeywords.push(value);
      renderKeywords();
    } else if (local === "keywords-next") {
      draftKeywords = [...new Set(draftKeywords.map(word => word.trim()).filter(Boolean))];
      if (!draftKeywords.length) { setError("관련 주제를 하나 이상 남겨주세요."); return; }
      wizardStep = "sites"; render(state);
    } else if (local === "add-site") {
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
