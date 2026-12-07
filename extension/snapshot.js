(async () => {
  const excluded = "input,textarea,select,button,option,script,style,noscript,iframe,[contenteditable]:not([contenteditable='false']),[role='textbox'],[role='searchbox'],[role='combobox'],[role='document'],.monaco-editor,.CodeMirror,.cm-editor,.ace_editor,[data-cookcook-overlay],[hidden],[aria-hidden='true']";
  function safeText(root, limit, ignore = excluded) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent || parent.closest(ignore)) return NodeFilter.FILTER_REJECT;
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
  const contentExcluded = `${excluded},nav,aside,footer,header,[role='navigation'],[role='banner'],[role='contentinfo'],[role='complementary'],.info-group,.byline,.article-info,.article-tools,.share,.social-share,.related,.related-articles,.related-zone,.writer-zone01,.recommend,.recommendations,.comments,#comments,[id^='ad-'],[class~='advertisement']`;
  function pageTitle() {
    // Publisher metadata also covers titles outside the article body container.
    for (const selector of ['meta[property="og:title"]', 'meta[name="twitter:title"]', 'meta[name="title"]']) {
      const title = document.querySelector(selector)?.content?.replace(/\s+/g, " ").trim();
      if (title) return title.slice(0, 1000);
    }
    for (const selector of ['[itemprop~="headline"]', '#title_area', '#article-view .heading', '.tit_view', 'article h1', 'main h1', 'h1']) {
      for (const node of document.querySelectorAll(selector)) {
        const title = safeText(node, 1000);
        if (title) return title;
      }
    }
    return (document.title || "").replace(/\s+/g, " ").trim().slice(0, 1000);
  }
  function pageBody() {
    const texts = new Map();
    const read = node => {
      if (!texts.has(node)) texts.set(node, safeText(node, 5000, contentExcluded));
      return texts.get(node);
    };
    function best(nodes) {
      let result = ""; let highest = -Infinity;
      for (const node of nodes) {
        if (node.closest(contentExcluded)) continue;
        const text = read(node);
        if (!text) continue;
        const linkLength = [...node.querySelectorAll('a')].slice(0, 80)
          .filter(link => !link.closest(contentExcluded))
          .reduce((sum, link) => sum + link.textContent.trim().length, 0);
        const paragraphs = Math.min(20, [...node.querySelectorAll('p')]
          .filter(p => !p.closest(contentExcluded) && p.textContent.trim().length > 40).length);
        const score = text.length + paragraphs * 80 - Math.min(text.length, linkLength) * 1.5
          + (node.tagName === 'ARTICLE' ? 200 : 0);
        if (score > highest) { highest = score; result = text; }
      }
      return result;
    }
    // Prefer explicit body markers over generic <article>: some publishers use
    // the first <article> only for the reporter/date toolbar.
    const marked = document.querySelectorAll('[itemprop~="articleBody"],#article-view-content-div,#dic_area,#articleBodyContents,#articeBody,#articleBody,#article-body,#newsEndContents,#newsContent,#harmonyContainer,.article-body,.article_body,.article-content,.article_content,.news-body,.news_body,.article_txt,.article-cont,.story-news,[data-testid="article-body"]');
    const explicit = best([...marked].slice(0, 32));
    if (explicit) return explicit;
    const candidates = new Set([...document.querySelectorAll('main,article,[role="main"]')].slice(0, 32));
    // Unknown layouts often wrap their paragraphs in ordinary divs. Compare
    // those containers by text/paragraph content and discount link-heavy lists.
    for (const paragraph of [...document.querySelectorAll('p')].slice(0, 200)) {
      if (paragraph.closest(contentExcluded) || paragraph.textContent.trim().length < 40) continue;
      let node = paragraph.parentElement;
      for (let depth = 0; node && node !== document.body && depth < 3 && candidates.size < 64; depth++, node = node.parentElement) {
        candidates.add(node);
      }
    }
    return best(candidates) || (document.body ? read(document.body) : "");
  }
  const title = pageTitle();
  let text = pageBody();
  // A short loading placeholder is not a complete article. Give dynamic pages
  // a bounded opportunity to populate, while retaining the navigation guard.
  for (let attempt = 0; text.length < 80 && attempt < 6; attempt++) {
    if (document.readyState === "complete" && text) break;
    await new Promise(resolve => setTimeout(resolve, 250));
    if (location.href !== pageUrl) return { url: pageUrl, main_text: "" };
    text = pageBody();
  }
  const currentTitle = pageTitle() || title;
  return {
    url: pageUrl,
    main_text: [currentTitle ? `제목: ${currentTitle}` : "", text ? `본문: ${text}` : ""].filter(Boolean).join("\n").slice(0, 5000),
  };
})();
