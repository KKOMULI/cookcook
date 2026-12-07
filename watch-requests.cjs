const http = require('node:http');
const { randomBytes } = require('node:crypto');
function formatEvent(event) {
  const id = event.requestId;
  const time = new Date(event.time).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false });
  if (event.event === 'request') {
    return `\n[요청 ${id}] ${time}\n페이지: ${event.pageUrl || '(목표 키워드 요청)'}\nAPI: ${event.endpoint}\n키워드: ${JSON.stringify(event.body.confirmed_keywords || [])}\n전송 문자열:\n${event.body.main_text ?? event.body.goal ?? ''}\n`;
  }
  if (event.event === 'response') {
    const label = { related: '관련 있음', unrelated: '관련 없음' }[event.body?.label];
    return `[응답 ${id}] ${time} · ${event.elapsedMs}ms · ${label || (event.body?.keywords ? '키워드 추출 완료' : '판정값 확인 필요')}\n실제 응답: ${JSON.stringify(event.body)}\n`;
  }
  return `[${event.event === 'cancelled' ? '취소' : '오류'} ${id}] ${time} · ${event.elapsedMs}ms · ${event.message}\n`;
}

async function launchMonitor({ port = 18765, write = text => process.stdout.write(text) } = {}) {
  const token = randomBytes(32).toString('hex');
  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const origin = req.headers.origin || '';
    // Host-permitted extension requests can omit Origin; Chromium marks them
    // Sec-Fetch-Site:none. Ordinary website origins are always rejected.
    const extensionOrigin = /^chrome-extension:\/\/[a-p]{32}$/.test(origin);
    const extensionRequest = !origin && req.headers['sec-fetch-site'] === 'none'
      && /^[a-p]{32}$/.test(req.headers['x-cookcook-extension'] || '');
    if (!extensionOrigin && !extensionRequest) { res.writeHead(403); return res.end(); }
    if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Cookcook-Extension');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    if (req.method === 'GET' && req.url === '/session') {
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ app: 'cookcook-request-monitor', token }));
    }
    if (req.method !== 'POST' || req.url !== '/events') { res.writeHead(404); return res.end(); }
    if (req.headers.authorization !== `Bearer ${token}`) { res.writeHead(401); return res.end(); }
    try {
      const chunks = []; let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 65536) { res.writeHead(413); return res.end(); }
        chunks.push(chunk);
      }
      const event = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (!['request', 'response', 'cancelled', 'error'].includes(event.event)
        || typeof event.requestId !== 'string' || event.requestId.length > 100
        || !Number.isFinite(Date.parse(event.time))
        || (event.event === 'request' && (!event.body || typeof event.body !== 'object'))) {
        res.writeHead(400); return res.end();
      }
      // Show control characters literally so webpage text cannot issue terminal escapes.
      write(formatEvent(event).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g,
        char => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`));
      res.writeHead(204); res.end();
    } catch { res.writeHead(400); res.end(); }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  write(`cookcook 요청 모니터 대기 중 · http://127.0.0.1:${server.address().port}\n기존 Chrome에서 확장 프로그램을 새로고침한 뒤 cookcook을 시작하세요.\n요청 문자열과 실제 판정 응답을 이 터미널에 표시합니다. 종료: Ctrl+C\n`);
  return { server };
}

if (require.main === module) {
  launchMonitor().then(async ({ server }) => {
    const stop = () => { server.closeAllConnections(); server.close(); };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    await new Promise(resolve => server.once('close', resolve));
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
  }).catch(error => {
    console.error(error.code === 'EADDRINUSE' ? '18765 포트가 사용 중입니다. 이미 실행한 요청 모니터를 종료한 뒤 다시 실행하세요.' : error.message);
    process.exitCode = 1;
  });
}
module.exports = { launchMonitor, formatEvent };
