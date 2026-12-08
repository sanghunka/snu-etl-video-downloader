importScripts('detect.js');

const LCMS_ORIGIN = 'https://lcms.snu.ac.kr/';

// GA4 Measurement Protocol
const GA_MEASUREMENT_ID = 'G-DNQ148RFWG';
const GA_API_SECRET = 'aCSNl30NR12geGtZHWptGg';

function getClientId() {
  return chrome.storage.local.get('clientId').then((data) => {
    if (data.clientId) return data.clientId;
    const id = crypto.randomUUID();
    chrome.storage.local.set({ clientId: id });
    return id;
  });
}

async function trackEvent(name, params = {}) {
  const clientId = await getClientId();
  fetch(
    `https://www.google-analytics.com/mp/collect?measurement_id=${GA_MEASUREMENT_ID}&api_secret=${GA_API_SECRET}`,
    {
      method: 'POST',
      body: JSON.stringify({
        client_id: clientId,
        events: [{ name, params }],
      }),
    },
  ).catch(() => {});
}

const ICON_COLOR = {
  16: 'icons/icon16.png',
  48: 'icons/icon48.png',
  128: 'icons/icon128.png',
};

const ICON_GRAY = {
  16: 'icons/icon16_gray.png',
  48: 'icons/icon48_gray.png',
  128: 'icons/icon128_gray.png',
};

const DNR_RULE_ID = 1;

function sanitizeFilename(name) {
  return name.replace(/[<>:"/\\|?*]/g, '_').trim() || 'video';
}

function encodeRFC5987(str) {
  return encodeURIComponent(str).replace(/['()]/g, (c) => '%' + c.charCodeAt(0).toString(16));
}

function addRefererRule(videoUrl, referer, filename) {
  const encoded = encodeRFC5987(filename);
  return chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [DNR_RULE_ID],
    addRules: [
      {
        id: DNR_RULE_ID,
        priority: 1,
        action: {
          type: 'modifyHeaders',
          requestHeaders: [
            { header: 'Referer', operation: 'set', value: referer },
          ],
          responseHeaders: [
            {
              header: 'Content-Disposition',
              operation: 'set',
              value: "attachment; filename=\"" + filename + "\"; filename*=UTF-8''" + encoded,
            },
          ],
        },
        condition: {
          urlFilter: new URL(videoUrl).hostname,
          resourceTypes: ['main_frame'],
        },
      },
    ],
  });
}

function removeRefererRule() {
  return chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [DNR_RULE_ID],
  });
}

// Native download: add Referer via declarativeNetRequest, open URL in new tab
function nativeDownload(videoUrl, referer, title, trigger) {
  trackEvent('video_download', { trigger: trigger || 'icon' });
  const filename = sanitizeFilename(title || 'video') + '.mp4';
  addRefererRule(videoUrl, referer, filename).then(() => {
    chrome.tabs.create({ url: videoUrl, active: false }, (tab) => {
      // Close the download tab once Chrome processes the Content-Disposition
      const downloadTabId = tab.id;
      function onUpdated(tabId, changeInfo) {
        if (tabId === downloadTabId && changeInfo.status === 'complete') {
          chrome.tabs.onUpdated.removeListener(onUpdated);
          chrome.tabs.remove(downloadTabId);
          removeRefererRule();
        }
      }
      chrome.tabs.onUpdated.addListener(onUpdated);
      // Fallback: clean up after 15 seconds even if onUpdated doesn't fire
      setTimeout(() => {
        chrome.tabs.onUpdated.removeListener(onUpdated);
        chrome.tabs.remove(downloadTabId).catch(() => {});
        removeRefererRule();
      }, 15000);
    });
  });
}

// The background keeps no per-tab state: a service worker is stopped after
// about 30 seconds idle, so the content script is asked at the moment of use.
function validInfo(info) {
  return (
    !!info &&
    EtlDetect.isLectureUrl(info.videoUrl) &&
    info.origin === LCMS_ORIGIN
  );
}

function requestVideoInfo(tabId) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, { type: 'GET_VIDEO_INFO' }, (resp) => {
      if (chrome.runtime.lastError) return resolve(null);
      resolve(validInfo(resp) ? resp : null);
    });
  });
}

function showDetected(tabId) {
  chrome.action.setIcon({ tabId, path: ICON_COLOR });
  chrome.action.setPopup({ tabId, popup: '' });
  chrome.action.setBadgeText({ tabId, text: '' });
}

function showIdle(tabId) {
  chrome.action.setIcon({ tabId, path: ICON_GRAY });
  chrome.action.setPopup({ tabId, popup: 'popup.html' });
}

function showFailed(tabId) {
  showIdle(tabId);
  chrome.action.setBadgeBackgroundColor({ tabId, color: '#d93025' });
  chrome.action.setBadgeText({ tabId, text: '!' });
}

async function downloadFromTab(tabId, trigger, hint) {
  const info = validInfo(hint) ? hint : await requestVideoInfo(tabId);
  if (!info) {
    // Stale colored icon (page changed, video gone): fall back to the popup.
    showIdle(tabId);
    return;
  }
  nativeDownload(info.videoUrl, info.origin, info.title, trigger);
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!sender.tab) return;
  const tabId = sender.tab.id;

  if (msg.type === 'VIDEO_DETECTED') {
    showDetected(tabId);
    trackEvent('video_detected');
  } else if (msg.type === 'DETECT_FAILED') {
    showFailed(tabId);
    const diag = msg.diag || {};
    trackEvent('detect_failed', {
      reason: String(diag.reason || ''),
      player: String(diag.player || ''),
      host: String(diag.host || ''),
      version: chrome.runtime.getManifest().version,
    });
  } else if (msg.type === 'DOWNLOAD_TRIGGER') {
    downloadFromTab(tabId, 'overlay', msg);
  }
});

// Icon click when no popup → immediate download
chrome.action.onClicked.addListener((tab) => {
  downloadFromTab(tab.id, 'icon');
});

// Install / update tracking
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    trackEvent('extension_installed');
  } else if (details.reason === 'update') {
    trackEvent('extension_updated', { version: chrome.runtime.getManifest().version });
  }
});
