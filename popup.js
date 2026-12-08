const waiting = document.getElementById('waiting');
const notFound = document.getElementById('not-found');

const failed = document.getElementById('failed');
const diagBox = document.getElementById('diag');
let diagText = '';

function show(el) {
  for (const section of [waiting, notFound, failed]) {
    section.style.display = section === el ? 'block' : 'none';
  }
}

function ask(tabId, type) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, { type }, (resp) => {
      if (chrome.runtime.lastError) return resolve(null);
      resolve(resp || null);
    });
  });
}

// The tab URL is not readable without the "tabs" permission, so the player
// frame's content script is asked instead.
chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
  const tab = tabs[0];
  if (!tab) return;
  const status = await ask(tab.id, 'GET_STATUS');
  if (status && status.state === 'failed') {
    diagText = JSON.stringify(
      { version: chrome.runtime.getManifest().version, ...status.diag },
      null,
      1,
    );
    diagBox.textContent = diagText;
    show(failed);
    updateFeedbackLink();
    return;
  }
  if (status || (await ask(tab.id, 'PING'))) show(waiting);
});

document.getElementById('copy-diag').addEventListener('click', (e) => {
  navigator.clipboard.writeText(diagText);
  e.target.textContent = '복사됨';
});

const feedbackLink = document.getElementById('feedback');
const version = chrome.runtime.getManifest().version;
const ua = navigator.userAgent;
function updateFeedbackLink() {
  const body = encodeURIComponent(
    '\n\n---\nVersion: ' + version + '\nUA: ' + ua + (diagText ? '\nDiagnostics: ' + diagText : ''),
  );
  feedbackLink.href =
    'mailto:sanghun.kang@outlook.com?subject=SNU eTL Video Downloader Feedback&body=' + body;
}
updateFeedbackLink();

feedbackLink.addEventListener('click', () => {
  navigator.clipboard.writeText('sanghun.kang@outlook.com');
  const copied = document.getElementById('copied');
  copied.style.opacity = '1';
  setTimeout(() => { copied.style.opacity = '0'; }, 1500);
});
