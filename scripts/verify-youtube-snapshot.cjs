const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('../.test-deps/node_modules/jsdom');
const source = fs.readFileSync(require('node:path').join(__dirname, '../extension/snapshot.js'), 'utf8');

const fixture = (id = 'current', description = '영상 설명') => `
  <ytd-watch-flexy video-id="${id}">
    <div id="primary"><ytd-watch-metadata>
      <h1><yt-formatted-string>현재 영상 제목</yt-formatted-string></h1>
      <div id="owner"><div id="channel-name">현재 채널</div></div>
      <div id="description"><div id="description-inline-expander">${description}<button>더보기</button></div></div>
      <div id="actions">좋아요 공유 광고</div>
    </ytd-watch-metadata><div id="comments">댓글 비밀 문자열</div></div>
    <div id="secondary">추천 영상 비밀 문자열</div>
    <div id="movie_player">플레이어 추천 비밀 문자열</div>
  </ytd-watch-flexy>`;

async function capture(html, { url = 'https://www.youtube.com/watch?v=current', tick } = {}) {
  const dom = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  // jsdom has no layout; provide boxes for rendered elements only.
  window.Element.prototype.getClientRects = function () {
    for (let element = this; element; element = element.parentElement) {
      if (element.hidden || window.getComputedStyle(element).display === 'none') return [];
    }
    return [{}];
  };
  let waits = 0;
  window.setTimeout = callback => {
    tick?.(window, ++waits);
    queueMicrotask(callback);
  };
  try { return await window.eval(source); }
  finally { window.close(); }
}

(async () => {
  const expected = '제목: 현재 영상 제목\n채널: 현재 채널\n설명: 영상 설명';
  assert.equal((await capture(fixture())).main_text, expected);
  assert.equal((await capture(fixture() + '<aside>아래로 이동한 추천 영상</aside>')).main_text, expected);
  assert.equal((await capture(fixture('previous'))).main_text, '', 'stale video DOM must not be sent');
  assert.equal((await capture('<main>추천만 로딩됨</main>')).main_text, '', 'missing metadata must not fall back to body');
  assert.equal((await capture(fixture('previous'), { tick(window, count) {
    if (count === 2) window.document.body.innerHTML = fixture();
  } })).main_text, expected, 'wait for the current video');
  assert.equal((await capture(fixture(), { tick(window) {
    window.history.replaceState({}, '', '/watch?v=next');
  } })).main_text, '', 'discard capture after navigation');
  assert.equal((await capture(fixture('current', '가'.repeat(6000)))).main_text.length, 5000);
  assert.equal((await capture(fixture('current', '설명<span hidden>숨김 정보</span><input value="입력 내용">'))).main_text,
    '제목: 현재 영상 제목\n채널: 현재 채널\n설명: 설명');
  assert.equal((await capture('<main>일반 본문<input value="비밀"></main><aside>사이드바</aside>', {
    url: 'https://example.com/article',
  })).main_text, '본문: 일반 본문');
  console.log('PASS YouTube field isolation, layout independence, loading, stale video, navigation, size limit, hidden/input exclusion and ordinary pages');
})().catch(error => { console.error(error); process.exitCode = 1; });
