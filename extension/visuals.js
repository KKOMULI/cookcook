// Presentation only: frame timers never accrue session time.
(() => {
  if (globalThis.cookcookVisuals) return;
  const url = path => chrome.runtime.getURL(`assets/${path}`);
  const cooking = Array.from({ length: 64 }, (_, i) => url(`cooking/cook${i + 1}.png`));
  const motion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  function createCook() {
    const image = document.createElement("img"); image.className = "cooking-art";
    image.alt = ""; image.width = 150; image.height = 150; image.src = cooking[0];
    let timer = null, start = 0;
    return { image, play(enabled) {
      if (!enabled) { clearInterval(timer); timer = null; image.src = cooking[0]; return; }
      if (timer !== null) return;
      start = Date.now();
      timer = setInterval(() => { image.src = cooking[Math.floor(Math.max(0, Date.now() - start) / 100) % 64]; }, 100);
    } };
  }
  globalThis.cookcookVisuals = { url, cooking, createCook, reduced: () => !!motion?.matches,
    onMotionChange: fn => motion?.addEventListener("change", fn) };
})();
