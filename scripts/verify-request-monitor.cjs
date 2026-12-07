const { launchMonitor } = require('../watch-requests.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('../.test-deps/node_modules/playwright-core');

(async () => {
  const logs = [];
  const transport = [];
  const received = [];
  const server = http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.end();
    if (req.method === 'GET') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(`<main>실제 탭 본문 ${req.url}</main>`);
    }
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    received.push(body);
    if (body.main_text === 'cancel' || body.main_text === 'timeout') return;
    if (body.main_text === 'http-error') { res.writeHead(503); return res.end(); }
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ label: body.main_text === '무관한 본문' ? 'unrelated' : 'related' }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  fs.mkdirSync(path.resolve('.test-deps'), { recursive: true });
  let context;
  let receiver;
  try {
    ({ server: receiver } = await launchMonitor({ write: text => logs.push(text) }));
    receiver.on('request', req => transport.push({ url: req.url, origin: req.headers.origin, site: req.headers['sec-fetch-site'] }));
    assert.equal((await fetch('http://127.0.0.1:18765/session', { headers: { Origin: 'https://example.com' } })).status, 403);
    assert.equal((await fetch('http://127.0.0.1:18765/events', { method: 'POST', headers: { Origin: 'chrome-extension://' + 'a'.repeat(32) } })).status, 401);
    const extension = fs.mkdtempSync(path.resolve('.test-deps/monitor-extension-test-'));
    fs.cpSync(path.resolve('extension'), extension, { recursive: true });
    fs.appendFileSync(path.join(extension, 'background.js'), `
        globalThis.monitorTestPostJson = postJson;
        globalThis.monitorTestStart = () => serial(async () => {
          state = freshState(); startSession(state, '탭 이동 확인', ['검증'], Date.now(), crypto.randomUUID());
          await refresh(true);
        });
      `);
    context = await chromium.launchPersistentContext(fs.mkdtempSync(path.resolve('.test-deps/monitor-test-')), {
      executablePath: process.env.COOKCOOK_BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      headless: true, ignoreDefaultArgs: ['--disable-extensions'],
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    await worker.evaluate(base => {
      const original = globalThis.fetch;
      globalThis.fetch = (url, options) => original(String(url).replace('http://127.0.0.1:8000', base), options);
    }, `http://127.0.0.1:${server.address().port}`);
    async function request(text, cancel = false) {
      await worker.evaluate(async ({ text, cancel }) => {
        const controller = new AbortController();
        if (cancel) setTimeout(() => controller.abort(), 100);
        try {
          await monitorTestPostJson('/v1/classifications', { confirmed_keywords: ['검증'], main_text: text }, {
            signal: controller.signal, pageUrl: 'https://example.test/current',
          });
        } catch { /* failure is asserted in terminal logs below */ }
      }, { text, cancel });
    }
    const fullText = '현재 영상 제목\n채널명\n설명 ' + '긴 본문 '.repeat(700);
    await request(fullText);
    await request('무관한 본문');
    await request('cancel', true);
    await request('http-error');
    await request('timeout');
    // Allow the final service-worker console event to reach the host.
    for (let i = 0; i < 30 && !logs.join('').includes('서버 응답 제한 시간 초과'); i++) await new Promise(resolve => setTimeout(resolve, 100));
    const output = logs.join('');
    assert.ok(output.includes(fullText), 'full text must reach terminal without truncation: ' + JSON.stringify(transport) + output);
    assert.ok(output.includes('관련 있음'));
    assert.ok(output.includes('관련 없음'));
    assert.match(output, /\[취소 [^\]]+\]/);
    assert.ok(output.includes('503'));
    assert.ok(output.includes('서버 응답 제한 시간 초과'));
    assert.ok(output.includes('"label":"unrelated"'));
    assert.ok(output.includes('https://example.test/current'));
    assert.equal(received.length, 5);
    assert.deepEqual(received[0], { confirmed_keywords: ['검증'], main_text: fullText });
    const ids = [...output.matchAll(/\[요청 ([^\]]+)\]/g)].map(match => match[1]);
    assert.equal(new Set(ids).size, 5);
    for (const id of ids) assert.ok(new RegExp(`\\[(응답|취소|오류) ${id}\\]`).test(output));
    console.log('PASS extension → localhost receiver → terminal: full text, HTTP body, both labels, raw response, matching IDs, cancellation, HTTP error, timeout, origin and token checks');
    const base = `http://127.0.0.1:${server.address().port}`;
    const first = await context.newPage();
    await first.goto(`${base}/first`);
    await first.bringToFront();
    await worker.evaluate(() => monitorTestStart());
    async function waitForText(text, since) {
      for (let i = 0; i < 60; i++) {
        if (received.slice(since).some(body => body.main_text === text)) return;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      throw new Error(`No tab classification: ${text}\n${logs.join('')}`);
    }
    await waitForText('실제 탭 본문 /first', 5);
    const second = await context.newPage();
    await second.goto(`${base}/second`);
    await second.bringToFront();
    await waitForText('실제 탭 본문 /second', 5);
    const since = received.length;
    await first.bringToFront();
    await waitForText('실제 탭 본문 /first', since);
    await new Promise(resolve => setTimeout(resolve, 150));
    assert.ok(logs.join('').includes(`페이지: ${base}/first`));
    assert.ok(logs.join('').includes(`페이지: ${base}/second`));
    console.log('PASS real browser tab switching → DOM snapshot → classification POST → terminal page URL and text');
    receiver.closeAllConnections();
    await new Promise(resolve => receiver.close(resolve));
    receiver = null;
    const beforeOffline = received.length;
    await request('모니터 종료 후에도 정상 분류');
    assert.equal(received.length, beforeOffline + 1);
    console.log('PASS API continues normally when terminal monitor is stopped');
  } finally {
    if (context) await context.close();
    if (receiver) { receiver.closeAllConnections(); await new Promise(resolve => receiver.close(resolve)); }
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
