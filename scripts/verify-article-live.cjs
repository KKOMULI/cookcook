const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('../.test-deps/node_modules/playwright-core');

(async () => {
  const source = fs.readFileSync(path.join(__dirname, '../extension/snapshot.js'), 'utf8');
  const browser = await chromium.launch({
    executablePath: process.env.COOKCOOK_BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true,
  });
  const results = [];
  try {
    for (const [url, selector, needle] of [
      ['https://www.psychiatricnews.net/news/articleView.html?idxno=30353', '#article-view-content-div', '러시아는 발레의 나라다'],
      ['https://www.yna.co.kr/view/AKR20231124139000005', '.story-news', '겨울을 대표하는 발레'],
      ['https://nwww.newsis.com/view/NISX20261203_0003894417', '.article-cont', '경기 광주시문화재단이'],
    ]) {
      const page = await browser.newPage();
      try {
        await page.route('**/*', route => ['image', 'media', 'font'].includes(route.request().resourceType()) ? route.abort() : route.continue());
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
        await page.locator(selector).first().waitFor({ state: 'visible', timeout: 10000 });
        const result = await page.evaluate(source);
        assert.ok(result.main_text.startsWith('제목: '));
        assert.ok(result.main_text.includes('\n본문: '));
        assert.ok(result.main_text.includes(needle));
        assert.ok(result.main_text.length <= 5000);
        const summary = { url: page.url(), title: result.main_text.split('\n')[0], length: result.main_text.length, matchedBody: true };
        results.push(summary);
        console.log('PASS live browser article:', JSON.stringify(summary));
      } catch (error) {
        results.push({ url, error: error.message });
        console.log('FAIL live browser article:', url, error.message);
      } finally { await page.close(); }
    }
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(__dirname, '../tmp/article-live-results.json'), JSON.stringify(results, null, 2));
  }
  if (results.some(result => result.error)) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
