const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const D = require('../detect.js');

const ROOT = path.join(__dirname, '..');
const FIXTURES = path.join(ROOT, 'fixtures');
const LECTURE = /^https:\/\/snu-cms-object\.edge\.naverncp\.com\/.+\/screen\.mp4$/;

function findFile(dir, name) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const hit = findFile(full, name);
      if (hit) return hit;
    } else if (entry.name === name) return full;
  }
  return null;
}

function domFromFile(file) {
  return new JSDOM(fs.readFileSync(file, 'utf8'), { url: 'https://lcms.snu.ac.kr/em/x' });
}

function domWithVideo(attrs, state) {
  const dom = new JSDOM('<body><div class="vjs-v9"><video></video></div></body>', {
    url: 'https://lcms.snu.ac.kr/em/x',
  });
  const video = dom.window.document.querySelector('video');
  for (const [k, v] of Object.entries(attrs)) video.setAttribute(k, v);
  for (const [k, v] of Object.entries(state)) {
    Object.defineProperty(video, k, { value: v, configurable: true });
  }
  return dom;
}

// Runs content.js inside a jsdom page with a stubbed chrome API.
function runContentScript(dom) {
  const sent = [];
  const listeners = [];
  const w = dom.window;
  w.chrome = {
    runtime: {
      sendMessage: (m) => sent.push(m),
      onMessage: { addListener: (fn) => listeners.push(fn) },
    },
  };
  w.requestAnimationFrame = () => 0;
  w.eval(fs.readFileSync(path.join(ROOT, 'detect.js'), 'utf8'));
  w.eval(fs.readFileSync(path.join(ROOT, 'content.js'), 'utf8'));
  const ask = (type) => {
    let answer;
    for (const fn of listeners) fn({ type }, {}, (r) => { answer = r; });
    // Answers are objects of the jsdom realm; copy them into this one.
    return answer === undefined ? undefined : JSON.parse(JSON.stringify(answer));
  };
  return { sent, ask };
}

test('legacy player (class on <video>) is detected', () => {
  const file = findFile(path.join(FIXTURES, 'example1_강의출결페이지'), '67eaaa964f5e6.html');
  assert.ok(file, 'legacy fixture present');
  const found = D.findLectureVideo(domFromFile(file).window.document);
  assert.ok(found);
  assert.match(found.url, LECTURE);
});

test('legacy player saved during the intro: no lecture and no failure', () => {
  const file = findFile(path.join(FIXTURES, 'example2_모듈페이지'), '67eaaa964f5e6.html');
  assert.ok(file, 'intro fixture present');
  const doc = domFromFile(file).window.document;
  assert.match(D.getVideoSrc(doc.querySelector('video')), /preloader\.mp4$/);
  assert.equal(D.findLectureVideo(doc), null);
  assert.equal(D.findSuspectVideo(doc), null);
});

test('video.js v8 player (class on wrapper div) is detected', () => {
  const doc = domFromFile(path.join(FIXTURES, 'player_v8', 'player.html')).window.document;
  assert.equal(doc.querySelector('video.vc-vplay-video1'), null, 'old selector misses it');
  const found = D.findLectureVideo(doc);
  assert.ok(found);
  assert.match(found.url, LECTURE);
  assert.equal(D.playerVersion(doc), 'vjs-v8');
});

test('lecture URL check goes by hostname, not substring', () => {
  assert.equal(D.isLectureUrl('https://snu-cms-object.edge.naverncp.com/a/screen.mp4'), true);
  assert.equal(D.isLectureUrl('https://example.com/?x=edge.naverncp.com'), false);
  assert.equal(D.isLectureUrl('https://edge.naverncp.com.example.com/a.mp4'), false);
  assert.equal(D.isLectureUrl('http://snu-cms-object.edge.naverncp.com/a.mp4'), false);
  assert.equal(D.isLectureUrl(''), false);
});

test('the one-second intro clip is neither a lecture nor a failure', () => {
  const dom = domWithVideo(
    { src: 'https://lcms.snu.ac.kr/viewer/uniplayer/preloader.mp4' },
    { duration: 1.07, currentTime: 1.07 },
  );
  const doc = dom.window.document;
  assert.equal(D.findLectureVideo(doc), null);
  assert.equal(D.findSuspectVideo(doc), null);
});

test('a long video only counts as a failure once it has played a while', () => {
  const src = 'https://cdn.example.net/contents/abc/secret-title.mp4';
  const early = domWithVideo({ src }, { duration: 4800, currentTime: 1 }).window.document;
  assert.equal(D.findSuspectVideo(early), null);
  const later = domWithVideo({ src }, { duration: 4800, currentTime: 12 }).window.document;
  assert.ok(D.findSuspectVideo(later));
});

test('diagnostics name the host and player but no path or title', () => {
  const doc = domWithVideo(
    { src: 'https://cdn.example.net/contents/abc/secret-title.mp4' },
    { duration: 4800, currentTime: 12 },
  ).window.document;
  const diag = D.buildDiagnostics(doc, D.findSuspectVideo(doc));
  assert.equal(diag.reason, 'unknown_host');
  assert.equal(diag.host, 'cdn.example.net');
  assert.equal(diag.player, 'vjs-v9');
  assert.equal(diag.videoCount, 1);
  assert.equal(diag.videos[0].ext, '.mp4');
  assert.ok(!JSON.stringify(diag).includes('secret-title'));
  assert.ok(!JSON.stringify(diag).includes('contents/abc'));
});

test('a blob: source (stream player) is reported as blob_src', () => {
  const doc = domWithVideo(
    { src: 'blob:https://lcms.snu.ac.kr/0b7c-uuid' },
    { duration: 4800, currentTime: 12 },
  ).window.document;
  const diag = D.buildDiagnostics(doc, D.findSuspectVideo(doc));
  assert.equal(diag.reason, 'blob_src');
  assert.equal(diag.host, '');
});

test('content script: detects on a media event alone and answers the icon click', () => {
  const dom = new JSDOM('<body><div class="vjs-v8"><video class="vjs-tech"></video></div></body>', {
    url: 'https://lcms.snu.ac.kr/em/x',
    runScripts: 'outside-only',
  });
  const { sent, ask } = runContentScript(dom);
  const video = dom.window.document.querySelector('video');
  assert.equal(sent.length, 0);
  assert.equal(ask('GET_VIDEO_INFO'), undefined, 'silent while there is no lecture video');
  assert.deepEqual(ask('PING'), { ok: true });

  // Source set without any DOM mutation, as a <source> swap or MSE would do.
  const url = 'https://snu-cms-object.edge.naverncp.com/contents/x/screen.mp4';
  Object.defineProperty(video, 'currentSrc', { value: url, configurable: true });
  video.dispatchEvent(new dom.window.Event('playing'));

  assert.equal(sent.length, 1);
  assert.equal(sent[0].type, 'VIDEO_DETECTED');
  assert.equal(sent[0].videoUrl, url);
  assert.equal(sent[0].origin, 'https://lcms.snu.ac.kr/');
  assert.equal(ask('GET_VIDEO_INFO').videoUrl, url);
  assert.deepEqual(ask('GET_STATUS'), { state: 'detected' });
});

test('content script: reports an unrecognised playing video once, then recovers', () => {
  const dom = new JSDOM('<body><div class="vjs-v9"><video></video></div></body>', {
    url: 'https://lcms.snu.ac.kr/em/x',
    runScripts: 'outside-only',
  });
  const { sent, ask } = runContentScript(dom);
  const video = dom.window.document.querySelector('video');
  const set = (k, v) => Object.defineProperty(video, k, { value: v, configurable: true });
  set('currentSrc', 'https://cdn.example.net/a/lecture.mp4');
  set('duration', 4800);
  set('currentTime', 12);
  video.dispatchEvent(new dom.window.Event('playing'));
  video.dispatchEvent(new dom.window.Event('durationchange'));

  const failures = sent.filter((m) => m.type === 'DETECT_FAILED');
  assert.equal(failures.length, 1);
  assert.equal(failures[0].diag.reason, 'unknown_host');
  assert.equal(ask('GET_STATUS').state, 'failed');

  set('currentSrc', 'https://snu-cms-object.edge.naverncp.com/contents/x/screen.mp4');
  video.dispatchEvent(new dom.window.Event('playing'));
  assert.equal(sent.at(-1).type, 'VIDEO_DETECTED');
  assert.deepEqual(ask('GET_STATUS'), { state: 'detected' });
});
