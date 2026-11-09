(() => {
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
  const main = document.querySelector("main,article,[role='main']") || document.body;
  return {
    main_text: main ? safeText(main, 5000) : "",
  };
})();
