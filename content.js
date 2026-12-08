(function () {
  const D = self.EtlDetect;
  let lastUrl = null;
  let failureDiag = null;
  let failureReported = false;

  function getTitle() {
    const meta = document.querySelector('meta[name="title"]');
    if (meta && meta.content) return meta.content;
    return document.title || 'video';
  }

  function dismissOverlay(el) {
    if (!el || !el.parentNode) return;
    el.style.right = '-300px';
    el.style.opacity = '0';
    el.addEventListener('transitionend', () => el.remove(), { once: true });
  }

  function showNotifyOverlay() {
    if (document.getElementById('etl-dl-notify')) return;

    const overlay = document.createElement('div');
    overlay.id = 'etl-dl-notify';
    overlay.style.cssText =
      'position:fixed;top:12px;right:-300px;z-index:999999;' +
      'background:#003876;color:#fff;padding:12px 40px 12px 16px;border-radius:8px;' +
      'font:14px -apple-system,BlinkMacSystemFont,sans-serif;' +
      'box-shadow:0 4px 12px rgba(0,0,0,.25);cursor:pointer;' +
      'opacity:0;transition:right .4s cubic-bezier(.4,0,.2,1), opacity .3s ease, background .2s ease;' +
      'max-width:300px;';

    const text = document.createElement('span');
    text.textContent = '\u2B07 다운로드';
    overlay.appendChild(text);

    const close = document.createElement('span');
    close.textContent = '\u00d7';
    close.style.cssText =
      'position:absolute;top:8px;right:12px;font-size:20px;' +
      'cursor:pointer;opacity:.7;line-height:1;';
    close.addEventListener('mouseenter', () => { close.style.opacity = '1'; });
    close.addEventListener('mouseleave', () => { close.style.opacity = '.7'; });
    close.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissOverlay(overlay);
    });
    overlay.appendChild(close);

    // Hover effect
    overlay.addEventListener('mouseenter', () => { overlay.style.background = '#004a9e'; });
    overlay.addEventListener('mouseleave', () => { overlay.style.background = '#003876'; });

    // Click overlay → trigger download
    overlay.addEventListener('click', () => {
      send({ type: 'DOWNLOAD_TRIGGER', ...currentInfo() });
      dismissOverlay(overlay);
    });

    document.body.appendChild(overlay);

    // Slide in from right + fade in
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        overlay.style.right = '12px';
        overlay.style.opacity = '1';
      });
    });

    // Auto dismiss after 5s
    setTimeout(() => dismissOverlay(overlay), 5000);
  }

  // The extension context is gone after an extension reload or update; a stale
  // content script must not throw from inside page event handlers.
  function send(msg) {
    try {
      chrome.runtime.sendMessage(msg);
    } catch (e) {
      /* context invalidated */
    }
  }

  function currentInfo() {
    const found = D.findLectureVideo(document);
    return {
      videoUrl: found ? found.url : null,
      title: getTitle(),
      origin: location.origin + '/',
    };
  }

  function notifyBackground(videoUrl) {
    failureDiag = null;
    if (videoUrl === lastUrl) return;
    lastUrl = videoUrl;
    send({
      type: 'VIDEO_DETECTED',
      videoUrl,
      title: getTitle(),
      origin: location.origin + '/',
    });
    showNotifyOverlay();
  }

  function reportFailure(suspect) {
    failureDiag = D.buildDiagnostics(document, suspect);
    if (failureReported) return;
    failureReported = true;
    send({ type: 'DETECT_FAILED', diag: failureDiag });
  }

  function checkVideo() {
    const found = D.findLectureVideo(document);
    if (found) {
      notifyBackground(found.url);
      return;
    }
    const suspect = D.findSuspectVideo(document);
    if (suspect) reportFailure(suspect);
  }

  checkVideo();

  const observer = new MutationObserver(() => checkVideo());
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['src'],
  });

  // Media events do not bubble, so listen in the capture phase. They fire
  // however the player sets its source, including ways that leave the DOM
  // untouched.
  let lastTick = 0;
  function onMediaEvent(e) {
    if (!e.target || e.target.tagName !== 'VIDEO') return;
    if (e.type === 'timeupdate') {
      const now = Date.now();
      if (now - lastTick < 1000) return;
      lastTick = now;
    }
    checkVideo();
  }
  for (const type of ['loadedmetadata', 'durationchange', 'playing', 'timeupdate']) {
    document.addEventListener(type, onMediaEvent, true);
  }

  // Every frame of the tab receives these and only the first answer is
  // delivered, so a frame with nothing to report stays silent (except PING).
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === 'GET_VIDEO_INFO') {
      const info = currentInfo();
      if (info.videoUrl) sendResponse(info);
    } else if (msg.type === 'GET_STATUS') {
      if (D.findLectureVideo(document)) sendResponse({ state: 'detected' });
      else if (failureDiag) sendResponse({ state: 'failed', diag: failureDiag });
    } else if (msg.type === 'PING') {
      sendResponse({ ok: true });
    }
  });
})();
