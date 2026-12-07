(async () => {
  const excluded = "input,textarea,select,button,option,script,style,noscript,iframe,[contenteditable]:not([contenteditable='false']),[role='textbox'],[role='searchbox'],[role='combobox'],[role='document'],.monaco-editor,.CodeMirror,.cm-editor,.ace_editor,[data-cookcook-overlay],[hidden],[aria-hidden='true']";
  function safeText(root, limit) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent || parent.closest(excluded)) return NodeFilter.FILTER_REJECT;
        const style = getComputedStyle(parent);
        if (style.visibility === "hidden" || style.display === "none" || !parent.getClientRects().length) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let text = ""; let node; let visited = 0;
    while (text.length < limit && visited++ < 10000 && (node = walker.nextNode())) {
      const part = node.textContent.replace(/\s+/g, " ").trim();
      if (part) text += `${text ? " " : ""}${part}`.slice(0, limit - text.length);
    }
    return text.trim();
  }
  const pageUrl = location.href;
  const page = new URL(pageUrl);
  if ((page.hostname === "youtube.com" || page.hostname.endsWith(".youtube.com")) && page.pathname === "/watch") {
    const videoId = page.searchParams.get("v");
    let previous = "";
    // YouTube updates its URL before replacing the previous video's DOM.
    // Wait for matching video metadata and stable, explicitly selected fields.
    for (let attempt = 0; attempt < 21; attempt++) {
      if (location.href !== pageUrl) return { url: pageUrl, main_text: "" };
      const watch = document.querySelector("ytd-watch-flexy:not([hidden])");
      let text = "";
      if (videoId && watch?.getAttribute("video-id") === videoId) {
        const metadata = watch.querySelector("ytd-watch-metadata");
        const read = (selector, limit) => {
          const element = metadata?.querySelector(selector);
          return element ? safeText(element, limit) : "";
        };
        const title = read("h1 yt-formatted-string, h1", 1000);
        const channel = read("#owner #channel-name, ytd-video-owner-renderer #channel-name", 500);
        const description = read("#description-inline-expander, #description yt-attributed-string, #description yt-formatted-string", 5000);
        if (title && channel) {
          text = [`제목: ${title}`, `채널: ${channel}`, description ? `설명: ${description}` : ""].filter(Boolean).join("\n").slice(0, 5000);
        }
      }
      if (text && text === previous) return { url: pageUrl, main_text: text };
      previous = text;
      if (attempt < 20) await new Promise(resolve => setTimeout(resolve, 250));
    }
    // Never fall back to body text: recommendations and comments live there.
    return { url: pageUrl, main_text: "" };
  }
  const main = document.querySelector("main,article,[role='main']") || document.body;
  return {
    url: location.href,
    main_text: main ? safeText(main, 5000) : "",
  };
})();
