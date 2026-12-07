const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('../.test-deps/node_modules/jsdom');
const source = fs.readFileSync(path.join(__dirname, '../extension/snapshot.js'), 'utf8');

async function capture(html, tick) {
  const dom = new JSDOM(html, { url: 'https://news.example/article/1', runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  window.Element.prototype.getClientRects = function () {
    for (let node = this; node; node = node.parentElement) {
      if (node.hidden || window.getComputedStyle(node).display === 'none') return [];
    }
    return [{}];
  };
  window.setTimeout = callback => { tick?.(window); queueMicrotask(callback); };
  try { return (await window.eval(source)).main_text; }
  finally { window.close(); }
}

(async () => {
  const paragraph = '실제 기사 본문에서는 호두까기 인형과 차이코프스키의 발레 공연에 관한 내용을 자세하게 소개합니다. ';
  const noise = '<nav>상단 메뉴 비밀</nav><aside>추천 기사 비밀</aside><div class="related">관련 기사 비밀</div><div class="comments">댓글 비밀</div><input value="입력 비밀"><div hidden>숨김 비밀</div>';
  for (const [name, html] of [
    ['CMS reporter-first article', `<article class="item">기자명 기자 입력 날짜 댓글 0</article><h3 itemprop="headline">기사 제목</h3><article id="article-view-content-div">${paragraph}${noise}</article>`],
    ['schema articleBody', `<h1>기사 제목</h1><div itemprop="articleBody"><p>${paragraph}</p>${noise}</div>`],
    ['Naver body id', `<h2 id="title_area">기사 제목</h2><div id="dic_area">${paragraph}${noise}</div>`],
    ['Daum body id', `<h3 class="tit_view">기사 제목</h3><section id="harmonyContainer">${paragraph}${noise}</section>`],
    ['semantic main/article', `<nav>메뉴</nav><article>기자 정보만</article><main><article><h1>기사 제목</h1><p>${paragraph}</p><p>${paragraph}</p>${noise}</article></main>`],
    ['unknown div paragraph layout', `<title>기사 제목</title><header>사이트 헤더</header><div><section><div><p>${paragraph}</p><p>${paragraph}</p>${noise}</div></section></div><footer>사이트 꼬리말</footer>`],
  ]) {
    const result = await capture(html);
    assert.ok(result.startsWith('제목: 기사 제목\n본문:'), name);
    assert.ok(result.includes(paragraph.trim()), name);
    assert.doesNotMatch(result, /추천 기사 비밀|상단 메뉴 비밀|관련 기사 비밀|댓글 비밀|입력 비밀|숨김 비밀/, name);
    console.log('PASS title and real body:', name);
  }
  assert.equal(await capture('<title>브라우저 제목</title><main>일반 본문</main>'), '제목: 브라우저 제목\n본문: 일반 본문');
  assert.equal(await capture('<meta property="og:title" content="공유 제목"><title>사이트 이름</title><main>본문</main>'), '제목: 공유 제목\n본문: 본문');
  assert.equal(await capture('<meta name="twitter:title" content="트위터 제목"><main>본문</main>'), '제목: 트위터 제목\n본문: 본문');
  const long = await capture('<title>중요한 제목</title><main>' + paragraph.repeat(200) + '</main>');
  assert.equal(long.length, 5000);
  assert.ok(long.startsWith('제목: 중요한 제목\n본문:'));
  const dynamic = await capture('<title>로딩 중</title><main></main>', window => {
    window.document.title = '불러온 기사 제목';
    window.document.querySelector('main').innerHTML = `<article itemprop="articleBody">${paragraph.repeat(3)}</article>`;
  });
  assert.ok(dynamic.startsWith('제목: 불러온 기사 제목\n본문:'));
  assert.ok(dynamic.includes(paragraph.trim()));
  const stale = await capture('<title>이전 페이지</title><main></main>', window => window.history.replaceState({}, '', '/next'));
  assert.equal(stale, '');
  console.log('PASS general-page titles, metadata fallbacks, 5000-character limit, delayed article content and navigation guard');

  if (process.argv.includes('--downloaded')) {
    for (const [file, needle] of [
      ['article-30353.html', '러시아는 발레의 나라다'],
      ['article-yna.html', '겨울을 대표하는 발레'],
      ['article-newsis.html', '경기 광주시문화재단이'],
    ]) {
      const result = await capture(fs.readFileSync(path.join(__dirname, '../tmp', file), 'utf8'));
      assert.ok(result.startsWith('제목: '), file);
      assert.ok(result.includes('호두까기'), file);
      assert.ok(result.includes(needle), `${file}: expected article paragraph in extracted body`);
      assert.ok(result.length <= 5000);
      console.log(`PASS downloaded publisher HTML: ${file}, ${result.length} characters including title and body`);
    }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
