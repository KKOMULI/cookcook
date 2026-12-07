const { chromium } = require('../.test-deps/node_modules/playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const http = require('node:http');

(async () => {
  const server = http.createServer((req, res) => res.end('<!doctype html><body>Keyword layout check</body>'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let context;
  try {
    const extension = path.resolve('extension');
    context = await chromium.launchPersistentContext(fs.mkdtempSync(path.resolve('.test-deps/keyword-layout-')), {
      executablePath: process.env.COOKCOOK_BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      headless: true, ignoreDefaultArgs: ['--disable-extensions'],
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const id = new URL(worker.url()).host;
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.evaluate(id => {
      let listener;
      const attach = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function (options) { return attach.call(this, { ...options, mode: 'open' }); };
      window.chrome = { runtime: { id, getURL: p => `chrome-extension://${id}/${p}`,
        onMessage: { addListener: f => { listener = f; }, removeListener() {} },
        sendMessage: async message => ({ ok: true, state: message.action === 'suggest'
          ? { ...testState, payload: { keywords: window.shortKeywords ? ['짧은', '키워드'] : Array.from({ length: 12 }, (_, i) => (`키워드${i} ` + '아주긴문자열'.repeat(10)).slice(0, 40)) } }
          : testState }),
      } };
      window.testState = { running: false, hidden: false, dismissed: false, active: true, wizard: true,
        setup: { firstUseSeen: true, cautionSites: [] }, dashboard: { records: [], focusMs: 0, distractedMs: 0, bowls: 0 },
        session: null, completion: null };
      window.publishTest = () => listener({ type: 'cookcook:state', state: testState }, {}, () => {});
    }, id);
    for (const file of ['typography.js', 'design-assets.js', 'visuals.js', 'overlay.js']) {
      await page.addScriptTag({ content: fs.readFileSync(path.join(extension, file), 'utf8') });
    }
    await page.evaluate(() => { publishTest(); return cookcookFontReady; });
    const root = page.locator('[data-cookcook-v3]');
    await root.locator('[data-local="welcome-next"]').click();
    await root.locator('#sf-goal').fill('아주긴목표문장'.repeat(15).slice(0, 100));
    await root.locator('[data-form="goal"] [type="submit"]').click();
    await root.locator('[data-view="keywords"]').waitFor();
    async function fits() {
      const metrics = await root.locator('.shell').evaluate(shell => {
        const view = shell.querySelector('[data-view="keywords"]');
        const list = view.querySelector('.keywords');
        const next = view.querySelector('[data-local="confirm-keywords"]').getBoundingClientRect();
        return { shell: [shell.scrollHeight, shell.clientHeight], view: [view.scrollHeight, view.clientHeight],
          list: [list.scrollHeight, list.clientHeight], next: { top: next.top, bottom: next.bottom }, viewport: innerHeight };
      });
      for (const key of ['shell', 'view', 'list']) assert.ok(metrics[key][0] <= metrics[key][1] + 1, `${key} must not scroll: ${JSON.stringify(metrics)}`);
      assert.ok(metrics.next.top >= 0 && metrics.next.bottom <= metrics.viewport, JSON.stringify(metrics));
    }
    for (const viewport of [{ width: 1100, height: 800 }, { width: 1100, height: 600 }, { width: 375, height: 667 }, { width: 320, height: 420 }, { width: 320, height: 380 }]) {
      await page.setViewportSize(viewport); await page.waitForTimeout(80);
      await fits();
      const seen = new Set();
      // Traverse every page in both directions; long keywords remain fully visible.
      let guard = 0;
      while (await root.locator('[data-keyword-page="-1"]').isEnabled()) {
        assert.ok(guard++ < 12, 'previous navigation must terminate');
        await root.locator('[data-keyword-page="-1"]').evaluate(button => button.click());
      }
      assert.equal(await root.locator('[data-keyword-page="-1"]').isVisible(), false, 'first page hides previous arrow');
      const nextArrow = root.locator('[data-keyword-page="1"]');
      assert.equal(await nextArrow.isVisible(), true, 'next arrow is visible when more keywords exist');
      assert.ok(await nextArrow.evaluate(button => {
        const arrow = getComputedStyle(button, '::before');
        return arrow.content !== 'none' && parseFloat(arrow.width) >= 8 && parseFloat(arrow.borderTopWidth) >= 2;
      }), 'arrow is drawn independently of the font');
      guard = 0;
      do {
        assert.ok(guard++ < 13, 'next navigation must terminate');
        await fits();
        for (const text of await root.locator('.keywords .site:visible span').allTextContents()) seen.add(text);
        if (!(await root.locator('[data-keyword-page="1"]').isEnabled())) break;
        await root.locator('[data-keyword-page="1"]').evaluate(button => button.click());
      } while (true);
      assert.equal(await nextArrow.isVisible(), false, 'last page hides next arrow');
      assert.equal(await root.locator('[data-keyword-page="-1"]').isVisible(), true);
      if (viewport.width === 375) await page.screenshot({ path: '.test-deps/keyword-arrows.png' });
      assert.equal(seen.size, 12, 'all keywords must be accessible without scrolling');
      await root.locator('#sf-keyword').fill('추가 테스트');
      await root.locator('[data-form="keyword"] [type="submit"]').click();
      await fits();
      console.log('PASS 12 long keywords and long goal: no shell/list scroll, all pages accessible, next always visible, including error:', viewport);
    }
    await root.locator('.keywords .site:visible [data-remove-keyword]').first().click();
    await root.locator('#sf-keyword').fill('새 키워드');
    await root.locator('[data-form="keyword"] [type="submit"]').click();
    await fits();
    assert.ok((await root.locator('.keywords .site:visible').allTextContents()).some(text => text.includes('새 키워드')));
    await root.locator('[data-local="confirm-keywords"]').click();
    await root.locator('[data-view="sites"]').waitFor();
    console.log('PASS add/delete across pages and next advances without scroll');
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.evaluate(() => { window.shortKeywords = true; });
    await root.locator('[data-logo-home]').click();
    await root.locator('[data-local="welcome-next"]').click();
    await root.locator('#sf-goal').fill('짧은 목표');
    await root.locator('[data-form="goal"] [type="submit"]').click();
    await root.locator('[data-view="keywords"]').waitFor();
    await fits();
    assert.equal(await root.locator('.keyword-pages').isVisible(), false, 'single-page list hides entire pager');
    assert.equal(await root.locator('.keyword-pages button:visible').count(), 0);
    await page.screenshot({ path: '.test-deps/keyword-no-arrows.png' });
    console.log('PASS font-independent arrows, first/last direction visibility, and single-page pager completely hidden');
    const shortHeight = (await root.locator('.shell').boundingBox()).height;
    assert.ok(shortHeight < 450, `few keywords should produce a short receipt: ${shortHeight}`);
    await root.locator('[data-local="edit-goal"]').click();
    assert.equal(await root.locator('#sf-goal').inputValue(), '짧은 목표');
    await root.locator('[data-form="goal"] [type="submit"]').click();
    await root.locator('[data-view="keywords"]').waitFor();
    assert.equal(await root.locator('[data-remove-keyword]').count(), 2);
    await fits();
    await root.locator('[data-remove-keyword]').first().click();
    await fits();
    const oneHeight = (await root.locator('.shell').boundingBox()).height;
    assert.ok(oneHeight < shortHeight - 20, 'deleting a keyword shrinks the receipt');
    await root.locator('#sf-keyword').fill('추가한 키워드');
    await root.locator('[data-form="keyword"] [type="submit"]').click();
    await fits();
    assert.ok((await root.locator('.shell').boundingBox()).height > oneHeight + 20, 'adding a keyword grows the receipt');
    for (const height of [380, 600, 800]) {
      await page.setViewportSize({ width: 375, height }); await page.waitForTimeout(80); await fits();
    }
    await page.screenshot({ path: '.test-deps/keyword-compact-edit.png' });
    console.log('PASS direct goal editing preserves keywords; few keywords shrink receipt; add/delete and resize adjust height without scroll');
  } finally {
    if (context) await context.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
