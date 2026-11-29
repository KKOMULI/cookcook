// Presentation helpers only. Session time always comes from the background state machine.
(() => {
  if (globalThis.cookcookVisuals) return;
  let disposed = false;
  const cleanups = new Set();
  function valid() {
    try { if (!disposed && chrome.runtime.id) return true; } catch { /* Extension reloaded. */ }
    if (!disposed) {
      disposed = true;
      for (const cleanup of cleanups) cleanup();
      cleanups.clear();
    }
    return false;
  }
  if (!valid()) return;
  const urls = new Map();
  const url = path => {
    if (!valid()) return "";
    if (!urls.has(path)) urls.set(path, chrome.runtime.getURL(`assets/${path}`));
    return urls.get(path);
  };
  const cooking = Array.from({ length: 64 }, (_, index) => url(`cooking/cook${index + 1}.png`));
  const cookingStrip = url("cooking/cook-strip.png");
  const pasta = Array.from({ length: 12 }, (_, index) => url(`pasta/파스타파스타${index + 1}.png`));
  const pastaFlight = url("pasta/파스타 승천.png");
  const preloadSources = globalThis.cookcookDesignAssets ? Object.values(globalThis.cookcookDesignAssets) : [cookingStrip, ...pasta, pastaFlight];
  const preloaded = preloadSources.map(source => {
    const image = new Image();
    image.src = source;
    return image;
  });
  const cookingReady = typeof preloaded[0].decode === "function" ? preloaded[0].decode().catch(() => undefined) : Promise.resolve();
  const motion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  function sprite(kind, index, className = "") {
    const node = document.createElement("span");
    node.className = `pixel-sprite ${kind}-sprite ${className}`.trim();
    node.setAttribute("aria-hidden", "true");
    const frame = Math.max(0, Number(index) || 0) % cooking.length;
    node.dataset.frame = String(frame);
    const source = kind === "pasta" ? pasta[frame % pasta.length]
      : kind === "noodle" ? pastaFlight
      : cooking[frame];
    node.style.backgroundImage = `url("${source}")`;
    node.style.backgroundRepeat = "no-repeat";
    node.style.backgroundPosition = "center";
    node.style.backgroundSize = "contain";
    return { node, set(next) {
      const frame = Math.max(0, Number(next) || 0) % cooking.length;
      node.dataset.frame = String(frame);
      node.style.backgroundImage = `url("${cooking[frame]}")`;
    } };
  }
  function cookingSprite(index, className = "") {
    const node = document.createElement("span");
    node.className = `pixel-sprite cook-strip-sprite ${className}`.trim();
    node.setAttribute("aria-hidden", "true");
    node.style.backgroundImage = `url("${cookingStrip}")`;
    node.style.backgroundRepeat = "no-repeat";
    node.style.backgroundSize = `${cooking.length * 100}% 100%`;
    const set = next => {
      const frame = Math.max(0, Number(next) || 0) % cooking.length;
      node.dataset.frame = String(frame);
      node.style.backgroundPosition = `${frame / (cooking.length - 1) * 100}% 0`;
    };
    set(index);
    return { node, set };
  }
  globalThis.cookcookVisuals = {
    url, sprite, cookingSprite, cooking, cookingStrip, cookingReady, pasta, pastaFlight, preloaded, valid,
    pastaUrl: index => pasta[Math.max(0, Number(index) || 0) % pasta.length],
    reduced: () => !!motion?.matches,
    onInvalidated: cleanup => cleanups.add(cleanup),
    onMotionChange: callback => {
      motion?.addEventListener("change", callback);
      cleanups.add(() => motion?.removeEventListener?.("change", callback));
    },
  };
})();
