(() => {
  if (globalThis.__cookcookV3) return;
  globalThis.__cookcookV3 = true;
  const visuals = globalThis.cookcookVisuals;
  const designFiles = {"Title Design.png":"logo.png", "cat main.png":"cat.png", "angryCat_ver2.png":"cat-angry.png", "spagetti.png":"pasta.png"};
  const designUrl = name => globalThis.cookcookDesignAssets?.[designFiles[name]] || chrome.runtime.getURL(`assets/design/${designFiles[name]}`);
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
  let lastWelcomeEntryId = null;
  let draftGoal = "";
  let draftKeywords = [];
  let keywordPage = 0;
  let suggestedGoal = "";
  let suggesting = false;
  let draftSites = [];
  let draftSitesInitialized = false;
  let draftWarningBannerEnabled = true;
  let dismissedWarningUntil = 0;
  let activeLoss = "";
  let launcherPosition = null;
  let launcherOffset = { x: 0, y: 0 };
  let launcherDrag = null;
  let suppressLauncherClick = false;
  let pendingLauncherSaves = 0;
  let detailAnchor = null;
  let detailOffset = { x: 0, y: 0 };
  let detailPosition = null;
  let detailDrag = null;
  let suppressDetailClick = false;
  let detailResizeObserver = null;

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
  const petDuration = ms => {
    const seconds = Math.max(0, Math.floor(ms / 1000));
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(value => String(value).padStart(2, "0")).join(":");
  };
  const escapeText = value => String(value ?? "");

  function dispose() {
    clearInterval(heartbeatTimer); clearTimeout(transitionTimer); clearTimeout(warningTimer); clearTimeout(completionTimer);
    themeObserver?.disconnect();
    if (themeMedia && themeMediaListener) themeMedia.removeEventListener("change", themeMediaListener);
    for (const stop of artAnimations) stop();
    artAnimations.clear();
    document.removeEventListener("visibilitychange", surfaceChanged);
    window.removeEventListener("resize", positionSurfaces);
    detailResizeObserver?.disconnect();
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
    if (host) host.dataset.theme = "light";
  }

  function mount() {
    launcherOffset = { x: 0, y: 0 }; launcherDrag = null;
    detailOffset = { x: 0, y: 0 }; detailDrag = null;
    detailResizeObserver?.disconnect();
    document.querySelectorAll("[data-cookcook-v3]").forEach(node => node.remove());
    host = document.createElement("div");
    host.setAttribute("data-cookcook-v3", "");
    host.style.cssText = "all:initial!important;position:fixed!important;right:14px!important;bottom:14px!important;width:min(350px,calc(100vw - 28px))!important;z-index:2147483647!important;display:none!important;pointer-events:none!important;";
    root = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = `
      :host{color-scheme:light;--cream:#FAF8F3;--tomato:#DED1BF;--accent-ink:#6F5E4E;--accent-text:#3B352F;--basil:#E8E0D4;--bar-text:#3B352F;--brown:#3B352F;--border:#BDB5A9;--surface-alt:#F0ECE4;--muted-text:#746E66;--inactive:#80776F;--error:#963A30;--shadow:#5D50431F}
      :host([data-theme="dark"]){color-scheme:dark;--cream:#232529;--tomato:#E4E5E7;--accent-ink:#E4E5E7;--accent-text:#202226;--basil:#2B2D31;--bar-text:#F6F7F8;--brown:#F1F2F3;--border:#555960;--surface-alt:#2E3035;--muted-text:#AEB2B8;--inactive:#AEB2B8;--error:#FFB4AB;--shadow:#00000055}
      *{box-sizing:border-box}.shell,.launcher,.warning-layer,.runner,.loss-flight{pointer-events:auto}
      button,input,textarea{font:inherit}button{cursor:pointer}.shell{position:relative;max-height:calc(100dvh - 28px);overflow:auto;color:var(--brown);background:var(--cream);border:3px solid var(--border);clip-path:polygon(8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%,0 8px);box-shadow:7px 7px 0 var(--shadow);font:13px/1.5 "CookcookSaeum",system-ui,sans-serif}
      .bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;background:var(--basil);color:var(--bar-text);border-bottom:3px solid var(--border)}.bar-status{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:900}.bar-actions{display:flex;align-items:center;gap:1px}.bar button{display:grid;place-items:center;color:var(--bar-text);background:transparent;border:0;font-size:18px;line-height:1;min-width:28px;min-height:28px;padding:0}.bar button:hover{background:color-mix(in srgb,var(--bar-text) 10%,transparent)}.bar-tool{font-size:17px!important}.bar-divider{width:1px;height:18px;margin:0 5px;background:color-mix(in srgb,var(--bar-text) 28%,transparent)}.bar [hidden]{display:none!important}
      .body{padding:10px 12px 12px}.title{font-size:18px;line-height:1.3;margin:0 0 6px}.copy{margin:4px 0;color:var(--muted-text)}.muted{color:var(--muted-text);font-size:12px}.error{color:var(--error);font-weight:700;white-space:pre-wrap}.primary,.secondary,.danger{width:100%;min-height:36px;margin-top:7px;border:2px solid var(--border);padding:6px 9px;font-weight:800;box-shadow:3px 3px 0 var(--shadow)}.primary,.danger{color:var(--accent-text);background:var(--tomato)}.secondary{color:var(--brown);background:var(--surface-alt)}button:focus-visible,input:focus-visible,textarea:focus-visible{outline:3px solid #2d6e9a;outline-offset:2px}
      textarea,input{width:100%;border:2px solid var(--border);background:var(--surface-alt);color:var(--brown);padding:9px;border-radius:0}.count{text-align:right;margin:3px 0;font-size:11px}.row{display:flex;gap:7px}.row>*{min-width:0}.row button{width:auto;flex:0 0 auto}.sites,.records{display:grid;gap:7px;margin:10px 0}.site,.record{display:flex;align-items:center;gap:6px;border:2px solid var(--border);background:var(--surface-alt);padding:7px}.site button{border:0;background:transparent;color:var(--accent-ink);font-weight:900}.site span{flex:1;overflow-wrap:anywhere}.keyword-note{margin:7px 0 2px;overflow-wrap:anywhere}.record{display:block}.record-head{display:flex;align-items:center;gap:8px}.record-head strong{flex:1;min-width:0;overflow-wrap:anywhere}.record-delete{border:0;background:transparent;color:var(--accent-ink);font-weight:800;padding:2px 4px}.actions{display:grid;grid-template-columns:1fr 1fr;gap:7px}.actions button{margin-top:0}.actions .wide{grid-column:1/-1}
      .pixel-sprite{display:block;background-repeat:no-repeat;background-position:center;background-size:contain;image-rendering:pixelated}.hero{width:116px;height:116px;margin:4px auto}.mini{width:82px;height:82px}.food{width:74px;height:74px}.scene{position:relative;height:122px;margin:0}.scene .cooking-original{position:absolute;z-index:1;width:122px;height:122px;left:50%;bottom:0;transform:translateX(-50%)}.scene-stack{position:absolute;z-index:2;bottom:5px;width:54px;height:112px;pointer-events:none}.scene-stack.right{right:24px}.scene-stack.left{left:24px}.scene-pan{position:absolute;right:0;width:54px;height:42px}
      .timer{text-align:center;font-size:22px;font-weight:900;font-variant-numeric:tabular-nums;color:var(--accent-ink);line-height:1.15}.timer.away{color:var(--inactive)}.goal-text{text-align:center;white-space:pre-wrap;overflow-wrap:anywhere}.pan-total{text-align:center;font-weight:900;color:var(--accent-ink);margin:5px 0}
      .launcher{width:100%;border:3px solid var(--border);background:var(--cream);color:var(--brown);padding:9px 12px;box-shadow:5px 5px 0 var(--shadow);display:flex;justify-content:space-between;align-items:center;font:700 13px/1.3 "CookcookSaeum",system-ui,sans-serif}.launcher-time{color:var(--accent-ink);font-variant-numeric:tabular-nums}
      .warning-layer{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(360px,calc(100vw - 30px));background:var(--cream);border:4px solid var(--border);padding:16px;text-align:center;box-shadow:8px 8px 0 var(--shadow)}.warning-layer .hero{margin:-4px auto 2px}.warning-layer strong{display:block;font:900 18px/1.4 "CookcookSaeum",system-ui,sans-serif;word-break:keep-all;overflow-wrap:break-word}.warning-layer small{color:var(--inactive)}.warning-close{position:absolute;right:5px;top:5px;border:0;background:transparent;color:var(--brown);font-size:20px;line-height:1;padding:4px 7px}
      .runaway-cat{position:fixed;left:max(0px,calc(100vw - 140px));top:max(0px,calc(100vh - 140px));width:100px;height:100px;border:0;padding:0;background:transparent;pointer-events:auto;cursor:pointer;animation:catRoam 14s linear infinite;z-index:3}.runaway-cat .pixel-sprite{width:100%;height:100%}.runaway-cat:focus-visible,.runaway-cat:hover{animation-play-state:paused}.runaway-cat.reduced{animation:none}@keyframes catRoam{0%,100%{left:max(0px,calc(100vw - 110px));top:max(0px,calc(100vh - 110px))}25%{left:0;top:45vh}50%{left:40vw;top:0}75%{left:max(0px,calc(100vw - 110px));top:35vh}}
      .runner{position:fixed;width:112px;height:112px;left:calc(100vw - 150px);top:calc(100vh - 150px);animation:runPath 5s linear both,bob .28s steps(2,end) infinite}.runner.reduced{animation:none;left:50%;top:50%;transform:translate(-50%,-50%)}
      @keyframes runPath{0%{left:calc(100vw - 150px);top:calc(100vh - 150px)}25%{left:28px;top:55%}50%{left:46%;top:24px}75%{left:calc(100vw - 150px);top:40%}100%{left:calc(100vw - 150px);top:calc(100vh - 150px)}}
      .loss-flight{position:fixed;width:88px;height:88px;background-repeat:no-repeat;background-position:center;background-size:contain;image-rendering:pixelated;animation:noodleMove .8s ease-out forwards;pointer-events:none}.loss-flight.reduced{animation-duration:.01s}@keyframes noodleMove{to{transform:translateX(var(--travel)) translateY(-32px) rotate(25deg)}}
      .celebrate{position:relative;overflow:hidden}.rain-noodle{position:absolute;top:-20px;color:#e0a423;animation:rain 1.2s linear infinite}@keyframes rain{to{transform:translateY(250px) rotate(160deg)}}
      .summary{display:grid;grid-template-columns:1fr auto;gap:4px;margin:6px 0 8px}.summary dd{margin:0;font-weight:800;font-variant-numeric:tabular-nums}.summary dt{color:var(--muted-text)}.screen-reader{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}[hidden]{display:none!important}
      :host,:host([data-theme="dark"]){color-scheme:light;--cream:#fff8e3;--tomato:#b32017;--accent-ink:#ad261c;--accent-text:#fffaf1;--basil:#fff8e3;--bar-text:#ad261c;--brown:#4b2b22;--border:#dec9ac;--surface-alt:#fffdf6;--muted-text:#785848;--inactive:#756c65;--error:#a42118;--shadow:#5d32251f}
      .shell{padding:25px 0 13px;border:2px solid #4b2b22;border-radius:9px;clip-path:none;background:var(--cream);box-shadow:0 6px 22px #38231d30;font:14px/1.5 "CookcookSaeum",system-ui,sans-serif;isolation:isolate}
      .shell::before,.shell::after{content:"";display:block;height:8px;background:radial-gradient(circle at 50% 0,#4b2b22 0 4px,transparent 5px) 0 0/32px 8px repeat-x;pointer-events:none}
      .shell::before{position:absolute;left:13px;right:13px;top:0}
      .shell{scrollbar-width:thin;scrollbar-color:#cfbaa0 transparent;padding-bottom:0}.shell::after{margin:12px 13px 0;transform:scaleY(-1)}
      .bar{padding:4px 14px 8px;border:0;gap:6px;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center}.bar-status{font-size:11px;grid-column:1/-1;grid-row:2;white-space:normal}.bar-actions{margin-left:auto;grid-column:2;grid-row:1}.brand-label{display:block;width:158px;max-width:100%;height:44px;object-fit:contain;object-position:left center;grid-column:1;grid-row:1}.brand-label span{color:#6e842e}.bar button{min-width:28px;min-height:30px}.bar .bar-tool{font-size:16px!important}
      .body{padding:9px 24px 12px}.title{color:var(--accent-ink);font-size:18px;word-break:keep-all;overflow-wrap:anywhere}.primary,.secondary,.danger{border:1px solid var(--border);border-radius:11px;min-height:40px;box-shadow:0 2px 3px #51332620}.primary,.danger{border-color:#a92419}.secondary{color:var(--accent-ink);background:#fff}textarea,input{border-radius:8px}.site,.record{border-width:1px;border-radius:8px}
      .shell[data-detail="true"] .bar-status{display:none!important}
      .detail-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 14px}.detail-heading h1{font-size:20px;color:var(--accent-ink);margin:0;letter-spacing:-1px}.detail-status{font-size:17px;font-weight:900;text-align:right;overflow-wrap:anywhere}
      .goal-text{word-break:keep-all;padding:13px 11px;margin:0 0 20px;background:#f2b808;color:#fff;font-size:17px;font-weight:800;box-shadow:2px 3px 0 #deac2433;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.6;text-align:center}
      .detail-summary{border-top:2px solid #e4c6ac;padding:12px 4px 0;margin:0 0 14px;gap:9px;align-items:center}.detail-summary dt{color:var(--accent-ink);font-size:13px;font-weight:800}.detail-summary dd{font-size:22px;line-height:1.25;color:var(--accent-ink);font-weight:500;overflow-wrap:anywhere}.detail-summary dd[data-time="distracted"]{color:var(--inactive)}
      .detail-actions{display:grid;grid-template-columns:1fr;gap:9px}.detail-actions button{margin:0;font-size:13px;font-weight:500}
      .launcher{width:132px;max-width:100%;margin-left:auto;padding:0 4px 4px;border:0;background:transparent;box-shadow:none;display:flex;flex-direction:column;gap:0;color:var(--accent-ink);border-radius:16px;position:relative}.launcher-cat{display:block;width:120px;height:120px;max-width:100%}.launcher-time{font:800 20px/1.25 "CookcookSaeum",system-ui,sans-serif;padding:2px 9px;border-radius:12px;background:#ccebb6;box-shadow:0 1px 4px #38231d20;color:#292a23;text-shadow:none}.launcher[data-mode="unrelated"] .launcher-time{color:#392a25;background:#efc5ba}.launcher:not([data-mode="related"]):not([data-mode="unrelated"]) .launcher-time{background:#e9e3d8;color:#746b60}.launcher[data-cat-tone="sad"] .launcher-cat,.warning-layer[data-cat-tone="sad"] .warning-cat{filter:grayscale(1)}.warning-cat{width:140px;height:150px;margin:8px auto 12px}.launcher:focus-visible{outline:3px solid #ad261c;outline-offset:3px}
      .bar-status{position:absolute;width:1px;height:1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
      .result-art{display:block;width:120px;height:76px;margin:6px auto}.plate .design-cat{height:90px}[data-view="result"] .title{margin-bottom:4px}[data-view="result"] .result-goal{line-height:1.35;margin:4px 0;overflow-wrap:anywhere}[data-view="result"] .pan-total{margin:4px 0 10px}[data-view="result"] .result-feedback{margin:4px 0;font-size:16px}[data-view="result"] .error:empty{display:none}.result-actions{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:10px}.result-actions button{margin:0}.result-actions .primary{grid-column:1/-1}[data-view="welcome"] .hero{height:110px;width:110px;margin:16px auto}[data-view="welcome"] .title{text-align:center;margin-bottom:6px}.result-feedback{color:#526a29;font-size:12px;overflow-wrap:anywhere}.result-feedback:empty{display:none}.archive-pasta{display:flex;align-items:center;gap:8px;margin:12px 0;color:var(--accent-ink)}.archive-pasta strong{font-size:16px}.archive-pasta .food{width:60px;height:42px}.record-stats{font-size:14px;color:var(--accent-ink);margin:7px 0;overflow-wrap:anywhere}.record-head strong{font-size:14px;font-weight:700}.record-delete{min-width:28px;min-height:28px;font-size:18px}.help-rules{padding-left:19px;margin:18px 0 24px;display:grid;gap:14px;color:var(--muted-text);word-break:keep-all;overflow-wrap:anywhere}.current-record{border-left:3px solid #e8b432;padding-left:9px;margin:12px 0}.current-record:empty{display:none}
      @media(max-width:360px){.body{padding:9px 15px 12px}.detail-heading h1{font-size:18px}.detail-status{font-size:14px}.brand-label{width:145px}}
      .bowl-value{display:flex;align-items:center;justify-content:flex-end;gap:6px}.bowl-art{display:inline-block;width:35px;height:28px;background-position:center;background-repeat:no-repeat;background-size:contain}.design-cat{image-rendering:auto}.launcher-cat{height:126px;width:120px;background-size:contain;background-position:center bottom;transform-origin:center bottom}:host([data-mode="related"]) .launcher-cat{animation:chefWork 1.2s ease-in-out infinite}@keyframes chefWork{0%,100%{transform:rotate(-2deg) translateY(0)}50%{transform:rotate(2deg) translateY(-3px)}}
      .shell{font-size:19px;font-synthesis:none}.title{font-size:25px}.detail-heading h1{font-size:26px;letter-spacing:0}.detail-status{font-size:22px}.goal-text{font-size:24px;line-height:1.35}.detail-summary dt{font-size:18px}.detail-summary dd{font-size:29px}.detail-actions button{font-size:19px}.muted{font-size:16px}.count{font-size:15px}.record-head strong{font-size:20px}.record-stats{font-size:18px}.archive-pasta strong{font-size:22px}.pan-total{font-size:23px}.launcher-time{font-size:26px;font-synthesis:none}.warning-layer{font-family:"CookcookSaeum",system-ui,sans-serif;font-size:19px}.warning-layer strong{font-size:25px}.warning-layer small{font-size:17px}.bar button{font-family:system-ui,sans-serif}.result-feedback{font-size:17px}
      .launcher{touch-action:none;user-select:none;-webkit-user-select:none;cursor:grab}.launcher[data-dragging="true"]{cursor:grabbing}.launcher[data-dragging="true"] .launcher-cat{animation-play-state:paused}
      .bar{touch-action:none;user-select:none;-webkit-user-select:none;cursor:grab}.bar img{-webkit-user-drag:none}.shell[data-dragging="true"] .bar{cursor:grabbing}
      .bar .brand-home{grid-column:1;grid-row:1;min-width:0;justify-self:start;border-radius:5px}.bar .brand-home:active{cursor:grabbing}.brand-home .brand-label{pointer-events:none}
      .shell[data-keywords="true"]{height:min(650px,calc(100dvh - 28px));display:flex;flex-direction:column;overflow:hidden}
      .shell[data-keywords="true"] .bar,.shell[data-keywords="true"]::after{flex-shrink:0}.shell[data-keywords="true"] .bar-status{display:none}
      .shell[data-keywords="true"] .body{flex:1;min-height:0;display:flex;padding:8px 20px}.shell[data-keywords="true"]::after{margin-top:4px}
      [data-view="keywords"]{display:flex;flex-direction:column;gap:6px;width:100%;min-height:0}
      [data-view="keywords"]>*{flex-shrink:0;margin:0}[data-view="keywords"] .title{font-size:23px;line-height:1.15}
      .keyword-heading{display:flex;align-items:center;justify-content:space-between;gap:8px}.keyword-heading .title{margin:0}.keyword-edit{border:0;background:transparent;color:var(--accent-ink);text-decoration:underline;text-underline-offset:3px;font-size:16px;min-height:28px;padding:2px 0;white-space:nowrap}
      [data-view="keywords"] .confirmed-goal{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere;line-height:1.2;font-size:17px}
      [data-view="keywords"] .keyword-copy{font-size:16px;line-height:1.2}[data-view="keywords"] .muted{font-size:14px;line-height:1.2}
      [data-view="keywords"] .keywords{flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column;gap:5px}
      .keywords .site{flex-shrink:0;margin:0;padding:5px 7px;font-size:17px;line-height:1.2}.keywords .site[hidden]{display:none!important}.keywords .site button{flex-shrink:0;min-width:28px;min-height:28px}
      .keyword-pages{display:grid;grid-template-columns:32px 1fr 32px;align-items:center;gap:5px;font-size:15px;line-height:1.2;min-height:28px}.keyword-pages[hidden],.keyword-pages button[hidden]{display:none!important}.keyword-pages span{text-align:center;grid-column:2;grid-row:1}.keyword-pages button{display:grid;place-items:center;border:1px solid var(--border);border-radius:6px;background:var(--surface-alt);color:var(--brown);padding:3px;min-height:28px;grid-row:1}.keyword-pages button::before{content:"";display:block;width:8px;height:8px;border-top:2px solid currentColor;border-right:2px solid currentColor}.keyword-pages [data-keyword-page="-1"]{grid-column:1}.keyword-pages [data-keyword-page="-1"]::before{transform:translateX(2px) rotate(-135deg)}.keyword-pages [data-keyword-page="1"]{grid-column:3}.keyword-pages [data-keyword-page="1"]::before{transform:translateX(-2px) rotate(45deg)}
      [data-view="keywords"] .row{align-items:stretch}[data-view="keywords"] .row input{min-height:36px;padding:5px 8px;font-size:17px}[data-view="keywords"] .row button{min-height:36px;margin:0;padding:4px 9px}
      [data-view="keywords"] .error{font-size:15px;line-height:1.2}[data-view="keywords"] [data-local="confirm-keywords"]{margin:0;min-height:38px;padding:5px}
      @media(max-height:520px){.shell[data-keywords="true"]{padding-top:12px}.shell[data-keywords="true"] .bar{padding-bottom:4px}.shell[data-keywords="true"] .brand-label{height:32px}[data-view="keywords"]{gap:4px}[data-view="keywords"] .keyword-copy{display:none}[data-view="keywords"] .confirmed-goal{-webkit-line-clamp:1}.keywords .site{font-size:15px;padding:3px 6px}}
      @media(prefers-reduced-motion:reduce){.launcher-cat{animation:none!important}}
      @media(prefers-reduced-motion:reduce){.runner{animation:none}.rain-noodle{display:none}}
    `;
    const launcher = document.createElement("button"); launcher.className = "launcher"; launcher.type = "button"; launcher.hidden = true;
    launcher.innerHTML = '<span class="launcher-status screen-reader">요리 준비 중</span><span class="launcher-time" role="timer"></span>';
    launcher.prepend(animatedCook("launcher-cat"));
    launcher.setAttribute("aria-label", "고양이를 눌러 상세 화면 열기");
    launcher.title = "클릭해서 열기 · 드래그해서 이동";
    const shell = document.createElement("section"); shell.className = "shell"; shell.setAttribute("aria-label", "cookcook"); shell.hidden = true;
    shell.innerHTML = '<header class="bar"><button type="button" class="brand-home" data-logo-home data-local="home" aria-label="메인 화면으로 돌아가기" title="클릭해서 메인 화면으로 · 드래그해서 이동"><img class="brand-label" alt="Cook Cook"></button><span class="bar-status" role="status" aria-live="polite">요리 준비 중</span><span class="bar-actions"><button type="button" class="bar-tool" data-header-archive data-local="archive" aria-label="오늘의 주방기록" title="오늘의 주방기록">◷</button><button type="button" class="bar-tool" data-header-settings data-local="settings" aria-label="설정" title="설정">⚙</button><span class="bar-divider" data-header-divider aria-hidden="true"></span><button type="button" data-action="hide" aria-label="접기" title="작게 접기">−</button><button type="button" data-action="close" aria-label="화면 닫기" title="화면만 닫기·기록은 계속">×</button></span></header><div class="body"></div>';
    shell.querySelector(".brand-label").src = designUrl("Title Design.png");
    const handle = shell.querySelector(".bar");
    handle.title = "드래그해서 영수증 이동";
    handle.addEventListener("pointerdown", startDetailDrag);
    handle.addEventListener("pointermove", moveDetailDrag);
    handle.addEventListener("pointerup", finishDetailDrag);
    handle.addEventListener("pointercancel", finishDetailDrag);
    handle.addEventListener("lostpointercapture", finishDetailDrag);
    handle.addEventListener("dragstart", event => event.preventDefault());
    shell.addEventListener("pointerdown", () => { suppressDetailClick = false; }, true);
    shell.addEventListener("click", event => {
      if (suppressDetailClick && event.detail !== 0) {
        suppressDetailClick = false; event.preventDefault(); event.stopImmediatePropagation();
      }
    }, true);
    const warning = document.createElement("div"); warning.className = "warning-layer"; warning.hidden = true;
    warning.addEventListener("click", event => {
      if (event.target.closest("[data-disable-warning]")) void runAction("disable-warning-banner");
      if (event.target.closest("[data-dismiss-warning]")) void catAction("return-cat");
    });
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
    launcher.addEventListener("pointerdown", startLauncherDrag);
    launcher.addEventListener("pointermove", moveLauncherDrag);
    launcher.addEventListener("pointerup", finishLauncherDrag);
    launcher.addEventListener("pointercancel", cancelLauncherDrag);
    launcher.addEventListener("lostpointercapture", cancelLauncherDrag);
    launcher.addEventListener("dragstart", event => event.preventDefault());
    launcher.addEventListener("click", event => {
      if (suppressLauncherClick && event.detail !== 0) {
        suppressLauncherClick = false; event.preventDefault(); event.stopPropagation(); return;
      }
      suppressLauncherClick = false;
      const rect = launcher.getBoundingClientRect();
      detailAnchor = { x: rect.left + rect.width / 2, y: rect.bottom };
      screen = "main"; void runAction("show");
    });
    window.addEventListener("resize", positionSurfaces);
    if (typeof ResizeObserver !== "undefined") {
      detailResizeObserver = new ResizeObserver(positionSurfaces);
      detailResizeObserver.observe(shell);
    }
    globalThis.cookcookFontReady?.then(positionSurfaces);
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

  function positionLauncher() {
    const launcher = root?.querySelector(".launcher");
    if (!launcher || launcher.hidden || !launcherPosition || host?.style.display === "none") return;
    const rect = launcher.getBoundingClientRect();
    // Apply the saved folded position, including receipt drag updates.
    const origin = { x: rect.left - launcherOffset.x, y: rect.top - launcherOffset.y };
    const clamp = (value, size, viewport) => Math.max(0, Math.min(value, Math.max(0, viewport - size)));
    launcherPosition = {
      x: clamp(launcherPosition.x, rect.width, innerWidth),
      y: clamp(launcherPosition.y, rect.height, innerHeight),
    };
    launcherOffset = { x: launcherPosition.x - origin.x, y: launcherPosition.y - origin.y };
    launcher.style.transform = `translate(${launcherOffset.x}px, ${launcherOffset.y}px)`;
  }

  function positionDetail() {
    const shell = root?.querySelector(".shell");
    if (!shell || shell.hidden || (!detailAnchor && !detailPosition) || host?.style.display === "none") return;
    const rect = shell.getBoundingClientRect();
    const origin = { x: rect.left - detailOffset.x, y: rect.top - detailOffset.y };
    const clamp = (value, size, viewport) => {
      const margin = Math.min(8, Math.max(0, (viewport - size) / 2));
      return Math.max(margin, Math.min(value, viewport - size - margin));
    };
    const left = clamp(detailPosition ? detailPosition.x : detailAnchor.x - rect.width / 2, rect.width, innerWidth);
    const top = clamp(detailPosition ? detailPosition.y : detailAnchor.y - rect.height, rect.height, innerHeight);
    detailOffset = { x: left - origin.x, y: top - origin.y };
    shell.style.transform = `translate(${detailOffset.x}px, ${detailOffset.y}px)`;
  }

  function positionSurfaces() { layoutKeywordPage(); positionLauncher(); positionDetail(); }

  function startDetailDrag(event) {
    if (event.button !== 0 || event.isPrimary === false || detailDrag) return;
    suppressDetailClick = false;
    if (event.target.closest("button,a,input,textarea,select,[contenteditable]") && !event.target.closest("[data-logo-home]")) return;
    const rect = root.querySelector(".shell").getBoundingClientRect();
    const launcher = root.querySelector(".launcher");
    const wasHidden = launcher.hidden;
    const originalStyle = launcher.style.cssText;
    // Measure the folded cat without affecting receipt layout or painting it.
    launcher.style.position = "fixed"; launcher.style.visibility = "hidden"; launcher.hidden = false;
    const launcherSize = launcher.getBoundingClientRect();
    launcher.hidden = wasHidden; launcher.style.cssText = originalStyle;
    const captureTarget = event.target.closest("[data-logo-home]") || event.currentTarget;
    detailDrag = { id: event.pointerId, captureTarget, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top,
      launcherWidth: launcherSize.width, launcherHeight: launcherSize.height, moved: false };
    captureTarget.setPointerCapture(event.pointerId);
    event.preventDefault(); event.stopPropagation();
  }

  function moveDetailDrag(event) {
    if (!detailDrag || event.pointerId !== detailDrag.id) return;
    const dx = event.clientX - detailDrag.x;
    const dy = event.clientY - detailDrag.y;
    if (!detailDrag.moved && Math.hypot(dx, dy) < 5) return;
    detailDrag.moved = true;
    root.querySelector(".shell").dataset.dragging = "true";
    detailPosition = { x: detailDrag.left + dx, y: detailDrag.top + dy };
    positionDetail();
    // Use the visible position on subsequent layout changes and reopening.
    const rect = root.querySelector(".shell").getBoundingClientRect();
    detailPosition = { x: rect.left, y: rect.top };
    // Fold back to the bottom center of the receipt's new location.
    const clamp = (value, size, viewport) => Math.max(0, Math.min(value, Math.max(0, viewport - size)));
    launcherPosition = {
      x: clamp(rect.left + (rect.width - detailDrag.launcherWidth) / 2, detailDrag.launcherWidth, innerWidth),
      y: clamp(rect.bottom - detailDrag.launcherHeight, detailDrag.launcherHeight, innerHeight),
    };
    event.preventDefault(); event.stopPropagation();
  }

  function finishDetailDrag(event) {
    if (!detailDrag || (event && event.pointerId !== detailDrag.id)) return;
    const { id, moved, captureTarget } = detailDrag;
    detailDrag = null;
    suppressDetailClick = moved;
    const shell = root.querySelector(".shell");
    delete shell.dataset.dragging;
    if (captureTarget.hasPointerCapture(id)) captureTarget.releasePointerCapture(id);
    if (moved && launcherPosition) void saveLauncherPosition({ ...launcherPosition });
    event?.stopPropagation();
  }

  function startLauncherDrag(event) {
    if (event.button !== 0 || event.isPrimary === false || launcherDrag) return;
    const launcher = event.currentTarget;
    const rect = launcher.getBoundingClientRect();
    launcherDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, moved: false };
    suppressLauncherClick = false;
    launcher.setPointerCapture(event.pointerId);
    event.stopPropagation();
  }

  function moveLauncherDrag(event) {
    if (!launcherDrag || event.pointerId !== launcherDrag.id) return;
    const dx = event.clientX - launcherDrag.x;
    const dy = event.clientY - launcherDrag.y;
    if (!launcherDrag.moved && Math.hypot(dx, dy) < 5) return;
    launcherDrag.moved = true;
    // A later cat drag should make the receipt reopen near that new location.
    detailPosition = null;
    event.currentTarget.dataset.dragging = "true";
    launcherPosition = { x: launcherDrag.left + dx, y: launcherDrag.top + dy };
    positionLauncher();
    event.preventDefault(); event.stopPropagation();
  }

  function finishLauncherDrag(event) {
    if (!launcherDrag || event.pointerId !== launcherDrag.id) return;
    const launcher = event.currentTarget;
    const moved = launcherDrag.moved;
    suppressLauncherClick = moved || event.type !== "pointerup";
    launcherDrag = null;
    delete launcher.dataset.dragging;
    if (launcher.hasPointerCapture(event.pointerId)) launcher.releasePointerCapture(event.pointerId);
    if (moved && launcherPosition) void saveLauncherPosition({ ...launcherPosition });
    event.stopPropagation();
  }

  async function saveLauncherPosition(position) {
    pendingLauncherSaves++;
    try { await control("save-launcher-position", { position }); }
    catch (error) { setError(error.message); }
    finally {
      pendingLauncherSaves--;
      if (!pendingLauncherSaves && visuals.valid() && state) render(state);
    }
  }

  function cancelLauncherDrag(event) { finishLauncherDrag(event); }

  function sprite(kind, index, className) {
    if (kind !== "pasta") return visuals.sprite(kind, index, className).node;
    const node = document.createElement("span");
    node.className = `pixel-sprite ${className}`;
    node.setAttribute("aria-hidden", "true");
    node.style.backgroundImage = `url("${designUrl("spagetti.png")}")`;
    return node;
  }
  function animatedCook(className) {
    const node = document.createElement("span");
    node.className = `pixel-sprite design-cat ${className}`;
    node.setAttribute("aria-hidden", "true");
    node.style.backgroundImage = `url("${designUrl("cat main.png")}")`;
    return node;
  }
  function body() { return root.querySelector(".body"); }
  function setBody(html) {
    body().innerHTML = html;
    root.querySelector(".shell").style.height = "";
    root.querySelector(".shell").dataset.keywords = String(!!body().querySelector('[data-view="keywords"]'));
  }
  function setError(message) {
    const node = body()?.querySelector(".error");
    if (node) node.textContent = message || "";
    layoutKeywordPage();
  }
  function headerText() {
    if (state?.storageIssue) return "기록 확인이 필요해요";
    if (screen === "archive") return "오늘의 주방기록";
    if (screen === "settings") return "설정";
    if (screen === "help") return "사용 방법";
    if (state?.wizard) return {
      welcome: "요리 준비 중", help: "사용 방법", goal: "할 일 정하기",
      keywords: "문장과 키워드 확인", sites: "주의 사이트 설정",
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
    if (body().querySelector('[data-view="welcome"]')) return;
    setBody('<section data-view="welcome"><h1 class="title"></h1><div class="art"></div><p class="error" role="alert"></p><button class="primary" data-local="welcome-next">새 할 일 시작하기</button></section>');
    body().querySelector('.title').textContent = state.setup.firstUseSeen ? '다시 왔냥, 주방장!' : '어서 오라냥, 주방장!';
    body().querySelector('.art').append(animatedCook('hero'));
  }

  function renderHelp(first = false) {
    setBody(`<h1 class="title">함께 요리하자냥!</h1><ul class="help-rules"><li>집중 1분마다 파스타 1그릇이다냥.</li><li>딴짓 30초면 도망간다냥. 날 잡아달라냥!</li><li>휴식 중엔 시간도 멈춘다냥.</li></ul><p class="error" role="alert"></p>${first ? '<button class="primary" data-local="help-ack">시작하자냥</button>' : ''}`);
  }

  function renderGoal() {
    const current = body().querySelector('[data-view="goal"]');
    if (current) { updateCount(current.querySelector("textarea")); return; }
    setBody(`<div data-view="goal"><h1 class="title">오늘은 무엇을 할까요?</h1><p class="copy">오늘 할 일을 한 문장으로 적어주세요.</p><form data-form="goal"><textarea id="sf-goal" placeholder="예) 성격 심리학에 대한 논문 찾아보기" rows="4" maxlength="100" autocapitalize="off" required></textarea><p class="count">0/100</p><p class="error" role="alert"></p><button class="primary" type="submit">다음 →</button></form></div>`);
    const input = body().querySelector("textarea"); input.value = draftGoal; updateCount(input); input.focus({ preventScroll: true });
  }

  function renderKeywords() {
    if (!body().querySelector('[data-view="keywords"]')) {
      setBody('<div data-view="keywords"><div class="keyword-heading"><h1 class="title">키워드 확인</h1><button type="button" class="keyword-edit" data-local="edit-goal">할 일 수정</button></div><p class="copy confirmed-goal"></p><p class="copy keyword-copy">목표에 맞는 키워드를 확인해주세요.</p><div class="keywords"></div><nav class="keyword-pages" aria-label="키워드 목록 페이지"><button type="button" data-keyword-page="-1" aria-label="이전 키워드 목록" title="이전 키워드 목록"></button><span role="status" aria-live="polite"></span><button type="button" data-keyword-page="1" aria-label="다음 키워드 목록" title="다음 키워드 목록"></button></nav><form data-form="keyword"><div class="row"><input id="sf-keyword" aria-label="키워드 추가" placeholder="키워드 추가" maxlength="80" autocomplete="off"><button class="secondary" type="submit">추가</button></div></form><p class="muted">1~12개 · 각 40자까지</p><p class="error" role="alert"></p><button class="primary" data-local="confirm-keywords">다음 →</button></div>');
    }
    body().querySelector('.confirmed-goal').textContent = draftGoal;
    body().querySelector('.confirmed-goal').title = draftGoal;
    const list = body().querySelector('.keywords');
    list.replaceChildren();
    draftKeywords.forEach((word, index) => {
      const row = document.createElement('div'); row.className = 'site';
      const label = document.createElement('span'); label.textContent = word;
      const remove = document.createElement('button'); remove.type = 'button';
      remove.dataset.removeKeyword = String(index); remove.textContent = '×';
      remove.setAttribute('aria-label', `${word} 키워드 삭제`);
      row.append(label, remove); list.append(row);
    });
    layoutKeywordPage();
  }

  function layoutKeywordPage() {
    const view = body()?.querySelector('[data-view="keywords"]');
    if (!view) return;
    const list = view.querySelector('.keywords');
    const rows = [...list.children];
    const pager = view.querySelector('.keyword-pages');
    const shell = root.querySelector('.shell');
    shell.style.height = "";
    if (!list.clientHeight) return;
    rows.forEach(row => { row.hidden = false; });
    // Decide whether pagination is needed using the space without a pager.
    // This prevents it appearing/disappearing repeatedly at the fit boundary.
    pager.hidden = true;
    const gap = parseFloat(getComputedStyle(list).gap) || 0;
    const sizes = rows.map(row => row.getBoundingClientRect().height);
    const total = sizes.reduce((sum, size) => sum + size, 0) + Math.max(0, rows.length - 1) * gap;
    pager.hidden = total <= list.clientHeight;
    if (pager.hidden) {
      // Remove unused list space when everything fits on one page.
      shell.style.height = `${Math.ceil(shell.getBoundingClientRect().height - list.clientHeight + total)}px`;
    }
    const available = list.clientHeight;
    const pages = [[]]; let height = 0;
    for (const [index, row] of rows.entries()) {
      const size = sizes[index];
      let page = pages[pages.length - 1];
      if (page.length && height + gap + size > available) { pages.push([]); page = pages[pages.length - 1]; height = 0; }
      height += (page.length ? gap : 0) + size;
      page.push(row);
    }
    keywordPage = Math.max(0, Math.min(keywordPage, pages.length - 1));
    const visible = new Set(pages[keywordPage]);
    rows.forEach(row => { row.hidden = !visible.has(row); });
    pager.querySelector('span').textContent = `${keywordPage + 1} / ${pages.length} 페이지 · ${rows.length}개`;
    for (const [direction, unavailable] of [["-1", keywordPage === 0], ["1", keywordPage === pages.length - 1]]) {
      const button = pager.querySelector(`[data-keyword-page="${direction}"]`);
      button.hidden = unavailable;
      button.disabled = unavailable;
    }
  }

  function normalizeSite(raw) {
    try { return new URL(raw.includes("://") ? raw : `https://${raw}`).hostname.toLowerCase().replace(/^www\./, ""); }
    catch { return ""; }
  }

  function renderSites(settings = false) {
    if (body().querySelector('[data-view="sites"]')?.dataset.context !== (settings ? "settings" : "wizard")) {
      setBody(`<div data-view="sites" data-context="${settings ? "settings" : "wizard"}"><h1 class="title">${settings ? "주방 설정" : "주의할 사이트"}</h1><p class="copy">주방장님이 자주 들르는 곳이 있나요?</p><div class="sites"></div><div class="row"><input id="sf-site" placeholder="youtube.com"><button class="secondary" data-local="add-site">추가</button></div><p class="muted">접속을 막지 않고 딴짓 시간으로 기록해요.</p>${settings ? "" : '<p class="muted keyword-note"></p>'}<p class="error" role="alert"></p>${settings ? '<button class="secondary" data-local="open-help">사용 방법 다시 보기 →</button><button class="primary" data-local="save-settings">저장하기</button>' : '<button class="primary" data-local="start"></button>'}</div>`);
      if (settings) {
        const toggle = document.createElement("label");
        toggle.innerHTML = '<input id="sf-warning-banner" type="checkbox" style="width:auto;margin-right:6px;padding:0"> 딴짓 중 30초 간격 반복 알림 표시';
        toggle.querySelector("input").checked = draftWarningBannerEnabled;
        body().querySelector('[data-view="sites"]').insertBefore(toggle, body().querySelector(".error"));
      }
    }
    const keywordNote = body().querySelector(".keyword-note");
    if (keywordNote) keywordNote.textContent = `추출한 키워드: ${draftKeywords.join(", ")}`;
    const list = body().querySelector(".sites");
    list.replaceChildren();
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
    if (!body().querySelector('[data-view="running"]')) setBody('<div data-view="running"><div class="detail-heading"><h1>주방장님의 할 일</h1><span class="detail-status" role="status"></span></div><p class="goal-text"></p><dl class="summary detail-summary"><dt>집중 시간</dt><dd data-time="focus"></dd><dt>딴짓 시간</dt><dd data-time="distracted"></dd><dt>완성된 스파게티</dt><dd class="bowl-value"><span class="bowl-art" aria-hidden="true"></span><span data-bowls></span></dd></dl><p class="error" role="alert"></p><div class="detail-actions"><button class="secondary" data-action="break"></button><button class="danger" data-local="finish">할 일 다 했어!</button></div></div>');
    body().querySelector('.goal-text').textContent = `“${session.goal}”`;
    body().querySelector('.detail-status').textContent = paused ? "휴식 중…" : session.mode === "related" ? "집중 중…" : session.mode === "unrelated" ? "딴짓 중…" : session.modeText;
    body().querySelector('[data-time="focus"]').textContent = duration(session.focusMs);
    body().querySelector('[data-time="distracted"]').textContent = duration(session.distractedMs);
    body().querySelector('[data-bowls]').textContent = `${session.panCount}그릇`;
    body().querySelector(".bowl-art").style.backgroundImage = `url("${designUrl("spagetti.png")}")`;
    const breakButton = body().querySelector('[data-action="break"],[data-action="resume"]');
    breakButton.dataset.action = paused ? "resume" : "break";
    breakButton.textContent = paused ? "다시 시작하기" : "휴식하기";
    setError(state.storageIssue || state.notice);
  }

  function renderArchive() {
    const dashboard = state.dashboard;
    if (!body().querySelector('[data-view="archive"]')) setBody('<section data-view="archive"><h1 class="title">오늘의 주방기록</h1><p class="muted archive-date"></p><div class="archive-pasta"><span class="archive-pasta-art"></span><strong></strong></div><dl class="summary"><dt>오늘 집중 시간</dt><dd data-total="focus"></dd><dt>오늘 딴짓 시간</dt><dd data-total="distracted"></dd><dt>완료한 할 일</dt><dd data-total="tasks"></dd></dl><div class="current-record"></div><div class="records"></div><p class="error" role="alert"></p></section>');
    body().querySelector('.archive-date').textContent = dashboard.date || new Date().toLocaleDateString('ko-KR');
    if (!body().querySelector('.archive-pasta-art').firstChild) body().querySelector('.archive-pasta-art').append(sprite('pasta', 0, 'food'));
    body().querySelector('.archive-pasta strong').textContent = `파스타 ${dashboard.bowls}그릇`;
    body().querySelector('[data-total="focus"]').textContent = duration(dashboard.focusMs);
    body().querySelector('[data-total="distracted"]').textContent = duration(dashboard.distractedMs);
    body().querySelector('[data-total="tasks"]').textContent = `${dashboard.completedSessions ?? dashboard.records.length}개`;
    if (state.running) {
      const current = body().querySelector('.current-record'); current.replaceChildren();
      const title = document.createElement('p'); title.className = 'copy'; title.textContent = `진행 중 · ${state.session.goal}`;
      const count = document.createElement('p'); count.className = 'muted'; count.textContent = `파스타 ${state.session.panCount}그릇`;
      current.append(title, count);
    }
    const list = body().querySelector('.records');
    const recordSignature = JSON.stringify(dashboard.records);
    if (list.dataset.records === recordSignature) { setError(state.storageIssue || state.notice); return; }
    list.dataset.records = recordSignature; list.replaceChildren();
    if (!dashboard.records.length) list.innerHTML = '<p class="muted">첫 요리를 기다린다냥.</p>';
    dashboard.records.slice().reverse().forEach(record => {
      const item = document.createElement('article'); item.className = 'record';
      const head = document.createElement('div'); head.className = 'record-head';
      const title = document.createElement('strong'); title.textContent = record.goal;
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'record-delete';
      remove.dataset.deleteRecord = record.sessionId; remove.textContent = '×'; remove.setAttribute('aria-label', `${record.goal} 기록 삭제`);
      head.append(title, remove);
      const stats = document.createElement('p'); stats.className = 'record-stats';
      stats.textContent = `파스타 ${record.bowls}그릇`;
      item.append(head, stats); list.append(item);
    });
    setError(state.storageIssue || state.notice);
  }

  function renderCompletion() {
    const result = state.completion;
    if (result.phase === 'celebrate') {
      if (!body().querySelector('.celebrate')) {
        setBody('<div class="celebrate"><h1 class="title">수고했다냥!</h1><div class="finish-art"></div></div>');
        body().querySelector('.finish-art').append(animatedCook('hero'));
      }
      return;
    }
    if (body().querySelector('[data-view="result"]')?.dataset.session !== result.sessionId) {
      setBody('<section data-view="result"><h1 class="title">수고했다냥, 주방장!</h1><p class="copy result-goal"></p><div class="plate"></div><p class="pan-total"></p><dl class="summary"><dt>집중 시간</dt><dd data-result="focus"></dd><dt>딴짓 시간</dt><dd data-result="distracted"></dd></dl><p class="result-feedback" role="status" aria-live="polite"></p><p class="error" role="alert"></p><div class="result-actions"><button class="secondary" data-local="share">자랑하기</button><button class="secondary" data-local="archive">기록 보기</button><button class="primary" data-action="new-task">다시 시작하기</button></div></section>');
      body().querySelector('[data-view="result"]').dataset.session = result.sessionId;
      body().querySelector('.plate').append(result.bowls ? sprite('pasta', 0, 'result-art') : animatedCook('result-art'));
    }
    body().querySelector('.result-goal').textContent = result.goal;
    body().querySelector('.pan-total').textContent = `파스타 ${result.bowls}그릇`;
    body().querySelector('[data-result="focus"]').textContent = duration(result.focusMs);
    body().querySelector('[data-result="distracted"]').textContent = duration(result.distractedMs);
    setError(state.storageIssue || state.notice);
  }

  async function catAction(action) {
    const session = state?.session;
    if (!session) return;
    await runAction(action, { sessionId: session.id, warningCount: session.warningCount });
  }

  function renderWarning() {
    const layer = root.querySelector(".warning-layer");
    clearTimeout(warningTimer);
    const session = state?.session;
    const distracted = state?.running && session?.mode === "unrelated";
    const visible = distracted && session.catState === "caught";
    layer.hidden = !visible;
    const cornerCat = body()?.querySelector(".scene .cooking-original");
    if (cornerCat) cornerCat.hidden = distracted && session.catState !== "home";
    if (!visible) { layer.replaceChildren(); return; }
    if (!layer.querySelector("[data-dismiss-warning]")) {
      layer.setAttribute("role", "dialog"); layer.setAttribute("aria-label", "고양이를 잡았어요");
      const strong = document.createElement("strong");
      strong.textContent = "주방장님, 다시 집중해보자냥!";
      const small = document.createElement("small");
      const close = document.createElement("button"); close.type = "button";
      close.className = "warning-close"; close.dataset.dismissWarning = "";
      close.setAttribute("aria-label", "고양이를 제자리로 보내기"); close.textContent = "×";
      layer.append(close, animatedCook("warning-cat"), strong, small);
    }
    const repeated = session.warningCount > 1;
    layer.dataset.catTone = repeated ? "sad" : "angry";
    layer.querySelector('.warning-cat').style.backgroundImage = `url("${designUrl("angryCat_ver2.png")}")`;
    layer.querySelector('strong').textContent = repeated ? "이제는 일 하셔야 해요..." : "이제 다시 할 일 하실거죠?";
    layer.querySelector("small").textContent = `연속 딴짓 ${duration(session.roundMs)} · X를 누르면 제자리로 돌아간다냥. 집중하면 요리를 다시 시작한다냥!`;
  }

  function renderRunaway() {
    const current = root.querySelector(".runaway-cat");
    const show = state?.running && state.active && state.session?.mode === "unrelated" && state.session.catState === "runaway";
    if (!show) { current?.remove(); return; }
    if (current) return;
    const cat = document.createElement("button"); cat.type = "button";
    cat.className = `runaway-cat${visuals.reduced() ? " reduced" : ""}`;
    cat.setAttribute("aria-label", "도망가는 고양이 잡기"); cat.title = "날 잡아보라냥!";
    const runawayArt = animatedCook("runaway-art");
    runawayArt.style.backgroundImage = `url("${designUrl("angryCat_ver2.png")}")`;
    cat.append(runawayArt);
    cat.addEventListener("click", () => void catAction("catch-cat"));
    root.querySelector(".effects").append(cat);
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
    if (!draftSitesInitialized) { draftSites = [...state.setup.cautionSites]; draftSitesInitialized = true; }
    if (wizardStep === "welcome") renderWelcome();
    else if (wizardStep === "help") renderHelp(true);
    else if (wizardStep === "goal") renderGoal();
    else if (wizardStep === "keywords") renderKeywords();
    else renderSites(false);
  }

  function render(next) {
    if (!visuals.valid()) return;
    if (next?.wizard && next.welcomeEntryId && next.welcomeEntryId !== lastWelcomeEntryId) {
      lastWelcomeEntryId = next.welcomeEntryId;
      screen = "main"; wizardStep = "welcome"; draftGoal = ""; draftKeywords = []; keywordPage = 0; suggestedGoal = ""; suggesting = false; draftSites = []; draftSitesInitialized = false;
    }
    state = next;
    if (!host?.isConnected) mount();
    applyPageTheme();
    if (!launcherDrag && !detailDrag && !pendingLauncherSaves && state?.setup && Object.hasOwn(state.setup, "launcherPosition")) {
      launcherPosition = state.setup.launcherPosition ? { ...state.setup.launcherPosition } : null;
      if (!launcherPosition) {
        launcherOffset = { x: 0, y: 0 };
        root.querySelector(".launcher").style.transform = "";
      }
    }
    host.dataset.mode = state?.session?.mode || "";
    const visible = !!state && !state.dismissed && state.active && !document.hidden && (state.running || state.completion || state.wizard);
    host.style.setProperty("display", visible ? "block" : "none", "important");
    if (!visible) { finishDetailDrag(); return; }
    const shell = root.querySelector(".shell");
    const launcher = root.querySelector(".launcher");
    shell.dataset.detail = String(state.running && screen === "main");
    const showArchive = true;
    const showSettings = true;
    root.querySelector("[data-header-archive]").hidden = !showArchive;
    root.querySelector("[data-header-settings]").hidden = !showSettings;
    root.querySelector("[data-header-divider]").hidden = !(showArchive || showSettings);
    const collapsed = state.hidden && (state.running || !!state.completion || state.wizard);
    if (!collapsed && launcherDrag) {
      const pointerId = launcherDrag.id; launcherDrag = null; suppressLauncherClick = true;
      delete launcher.dataset.dragging;
      if (launcher.hasPointerCapture(pointerId)) launcher.releasePointerCapture(pointerId);
    }
    launcher.hidden = !collapsed;
    launcher.dataset.mode = state.session?.mode || "";
    launcher.dataset.catTone = state.session?.mode === "unrelated" && state.session.catState === "home" && state.session.roundMs >= 30000 ? "sad" : "normal";
    const miniCat = launcher.querySelector('.launcher-cat');
    miniCat.style.backgroundImage = `url("${designUrl(state.session?.mode === "unrelated" ? "angryCat_ver2.png" : "cat main.png")}")`;
    miniCat.style.visibility = state.running && state.session.mode === "unrelated" && state.session.catState !== "home" ? "hidden" : "visible";
    launcher.setAttribute('aria-label', `${state.session?.modeText || 'cookcook'} · 상세 화면 열기`);
    shell.hidden = collapsed || state.completion?.phase === "run";
    if (shell.hidden) finishDetailDrag();
    if (state.running) launcher.querySelector(".launcher-time").textContent = petDuration(state.session.mode === "unrelated" ? state.session.distractedMs : state.session.focusMs);
    else if (state.completion) launcher.querySelector(".launcher-time").textContent = `${state.completion.bowls}그릇`;
    else launcher.querySelector(".launcher-time").textContent = "설정";
    if (!shell.hidden) {
      if (screen === "archive") renderArchive();
      else if (screen === "settings") renderSites(true);
      else if (screen === "help") renderHelp(false);
      else if (state.wizard) renderWizard();
      else if (state.completion) renderCompletion();
      else renderMain();
    }
    positionSurfaces();
    updateStatusLabels();
    renderWarning(); renderRunaway(); renderRunner(); renderLoss();
    clearTimeout(completionTimer);
    if (state.completion?.nextAt) completionTimer = setTimeout(() => void beat(), Math.max(20, state.completion.nextAt - Date.now()));
  }

  function updateCount(input) {
    const node = body().querySelector(".count"); if (node) node.textContent = `${[...input.value].length}/100`;
  }

  function handleInput(event) {
    if (event.target.id === "sf-goal") { updateCount(event.target); draftGoal = event.target.value; }
    if (event.target.id === "sf-warning-banner") draftWarningBannerEnabled = event.target.checked;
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
    const blockedDefault = event.defaultPrevented && !field.readOnly && !field.disabled;
    event.stopPropagation();
    const start = field.selectionStart ?? field.value.length;
    const end = field.selectionEnd ?? start;
    if (!blockedDefault) return;
    if (event.key === "Backspace") {
      if (start === end && start > 0) field.setRangeText("", start - 1, end, "end");
      else if (start !== end) field.setRangeText("", start, end, "end");
      else return;
    } else if (event.key === "Delete") {
      if (start === end && end < field.value.length) field.setRangeText("", start, end + 1, "end");
      else if (start !== end) field.setRangeText("", start, end, "end");
      else return;
    } else if ([" ", "Spacebar"].includes(event.key) || event.code === "Space") {
      field.setRangeText(" ", start, end, "end");
    } else if (event.key?.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      field.setRangeText(event.key, start, end, "end");
    } else return;
    field.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: event.key === "Backspace" || event.key === "Delete" ? "deleteContentBackward" : "insertText", data: event.key?.length === 1 ? event.key : null }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (event.target.dataset.form === "keyword") {
      const input = body().querySelector('#sf-keyword');
      const word = input.value.trim();
      if (!word || [...word].length > 40) { setError("키워드를 1~40자로 입력해주세요."); return; }
      if (draftKeywords.some(value => value.toLocaleLowerCase() === word.toLocaleLowerCase())) { setError("이미 추가한 키워드예요."); return; }
      if (draftKeywords.length >= 12) { setError("키워드는 최대 12개까지 추가할 수 있어요."); return; }
      draftKeywords.push(word); keywordPage = Infinity; input.value = ""; renderKeywords(); setError(""); input.focus({ preventScroll: true }); return;
    }
    if (event.target.dataset.form !== "goal" || suggesting) return;
    draftGoal = body().querySelector("#sf-goal").value.trim();
    if (!draftGoal || [...draftGoal].length > 100) { setError("오늘 할 일을 1~100자로 적어주세요."); return; }
    if (suggestedGoal === draftGoal) { wizardStep = "keywords"; render(state); return; }
    setError("");
    suggesting = true;
    const submit = event.target.querySelector('[type="submit"]');
    submit.disabled = true; submit.textContent = "키워드 정리 중…";
    try {
      const requestedGoal = draftGoal;
      const next = await control("suggest", { goal: requestedGoal });
      if (draftGoal !== requestedGoal || wizardStep !== "goal") return;
      const seen = new Set();
      draftKeywords = (next.payload?.keywords || []).filter(word => {
        if (typeof word !== "string" || !word.trim() || [...word.trim()].length > 40) return false;
        const key = word.trim().toLocaleLowerCase();
        if (seen.has(key)) return false;
        seen.add(key); return true;
      }).map(word => word.trim()).slice(0, 12);
      keywordPage = 0; suggestedGoal = requestedGoal;
      wizardStep = "keywords"; render(next);
    } catch (error) { setError(error.message); }
    finally { suggesting = false; submit.disabled = false; submit.textContent = "다음 →"; }
  }

  async function handleClick(event) {
    const keywordDirection = event.target.closest('[data-keyword-page]')?.dataset.keywordPage;
    if (keywordDirection) { keywordPage += Number(keywordDirection); layoutKeywordPage(); return; }
    const action = event.target.closest("[data-action]")?.dataset.action;
    if (action) {
      if (action === "end" && !confirm("현재 할 일을 완료할까요? 기록은 즉시 저장됩니다.")) return;
      if (action === "new-task") { screen = "main"; wizardStep = "welcome"; draftGoal = ""; draftKeywords = []; suggestedGoal = ""; draftSitesInitialized = false; }
      await runAction(action); return;
    }
    const deleteRecordId = event.target.closest("[data-delete-record]")?.dataset.deleteRecord;
    if (deleteRecordId) {
      const record = state.dashboard?.records.find(item => item.sessionId === deleteRecordId);
      const preserveTimes = record?.preserveTimesOnDelete ?? !record?.dailyTimes;
      const message = preserveTimes
        ? "이전 기록이라 시간 합계는 남겨둔다냥. 할 일과 파스타 기록만 지울까냥?"
        : "이 기록과 파스타, 집중·딴짓 시간을 지울까냥?";
      if (confirm(message)) await runAction("delete-record", { sessionId: deleteRecordId });
      return;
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
    if (local === "home") {
      const goalInput = body().querySelector("#sf-goal");
      if (goalInput) draftGoal = goalInput.value;
      screen = "main";
      if (state.wizard) wizardStep = "welcome";
      render(state);
    }
    else if (local === "welcome-next") { wizardStep = state.setup.firstUseSeen ? "goal" : "help"; render(state); }
    else if (local === "help-ack") { try { await control("ack-first-use"); wizardStep = "goal"; render(state); } catch (error) { setError(error.message); } }
    else if (local === "edit-goal") { screen = "main"; wizardStep = "goal"; render(state); }
    else if (local === "confirm-keywords") {
      if (!draftKeywords.length) { setError("키워드를 한 개 이상 추가해주세요."); return; }
      wizardStep = "sites"; render(state);
    }
    else if (local === "add-site") {
      const value = normalizeSite(body().querySelector("#sf-site").value.trim());
      if (!value) { setError("youtube.com처럼 사이트 주소를 입력해주세요."); return; }
      if (!draftSites.includes(value)) draftSites.push(value); renderSites(screen === "settings");
    } else if (local === "start") {
      await runAction("start", { goal: draftGoal, keywords: draftKeywords, sites: draftSites });
    } else if (local === "finish") {
      if (confirm("현재 할 일을 완료할까요? 기록은 즉시 저장됩니다.")) await runAction("end");
    } else if (local === "archive") { screen = "archive"; render(state); }
    else if (local === "settings") { screen = "settings"; draftSites = [...state.setup.cautionSites]; draftSitesInitialized = true; draftWarningBannerEnabled = state.setup.warningBannerEnabled !== false; render(state); }
    else if (local === "open-help") { screen = "help"; render(state); }
    else if (local === "save-settings") { try { await control("save-sites", { sites: draftSites, warningBannerEnabled: draftWarningBannerEnabled }); screen = "main"; render(state); } catch (error) { setError(error.message); } }
    else if (local === "share") {
      const result = state.completion;
      const text = `${result.goal}\n집중 ${duration(result.focusMs)} · 딴짓 ${duration(result.distractedMs)} · 파스타 ${result.bowls}그릇`;
      const feedback = body().querySelector('.result-feedback');
      try {
        if (navigator.share) { await navigator.share({ title: "cookcook", text }); if (feedback?.isConnected) feedback.textContent = "자랑했다냥!"; }
        else { await navigator.clipboard.writeText(text); if (feedback?.isConnected) feedback.textContent = "복사했다냥! 붙여넣어 자랑해달라냥."; }
      } catch (error) {
        if (error.name === "AbortError") { if (feedback?.isConnected) feedback.textContent = "취소했다냥."; }
        else setError("공유할 수 없어요. 브라우저의 클립보드·공유 권한을 확인해주세요.");
      }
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
  heartbeatTimer = setInterval(() => { if (state?.running || state?.completion || state?.wizard) void beat(); }, 1000);
})();
