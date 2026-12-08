// Lecture-video detection shared by content.js, background.js and the tests.
// Detection goes by what a <video> is playing, never by player class names,
// so a player markup change cannot silently break it.
(function (root) {
  const LECTURE_HOST_SUFFIX = 'edge.naverncp.com';
  // The opening clip (preloader.mp4) is about one second long.
  const MIN_LECTURE_SECONDS = 60;
  // A long video that has played this far without being recognised is a failure.
  const FAIL_AFTER_SECONDS = 5;
  const MAX_DIAG_VIDEOS = 5;

  function parseUrl(url) {
    try {
      return new URL(url);
    } catch (e) {
      return null;
    }
  }

  function isLectureUrl(url) {
    const u = parseUrl(url);
    return (
      !!u &&
      u.protocol === 'https:' &&
      (u.hostname === LECTURE_HOST_SUFFIX || u.hostname.endsWith('.' + LECTURE_HOST_SUFFIX))
    );
  }

  function getVideoSrc(video) {
    if (!video) return '';
    if (video.currentSrc) return video.currentSrc;
    if (video.src) return video.src;
    const source = video.querySelector('source[src]');
    return source ? source.src || source.getAttribute('src') || '' : '';
  }

  function findLectureVideo(doc) {
    for (const video of doc.querySelectorAll('video')) {
      const url = getVideoSrc(video);
      if (isLectureUrl(url)) return { video, url };
    }
    return null;
  }

  // A video that looks like a lecture (long, already playing) but whose source
  // is not a recognised lecture URL. Null while only the intro has played.
  function findSuspectVideo(doc) {
    for (const video of doc.querySelectorAll('video')) {
      const url = getVideoSrc(video);
      if (!url || isLectureUrl(url)) continue;
      const duration = video.duration;
      if (typeof duration !== 'number' || Number.isNaN(duration)) continue;
      if (duration < MIN_LECTURE_SECONDS) continue;
      if (!(video.currentTime >= FAIL_AFTER_SECONDS)) continue;
      return video;
    }
    return null;
  }

  function playerVersion(doc) {
    const el = doc.querySelector('[class*="vjs-v"]');
    if (el) {
      const m = String(el.className).match(/\bvjs-v\d+\b/);
      if (m) return m[0];
    }
    if (doc.querySelector('video.vc-vplay-video1')) return 'legacy';
    return 'unknown';
  }

  function failureReason(video) {
    const u = parseUrl(getVideoSrc(video));
    if (!u) return 'unparsable_src';
    if (u.protocol === 'blob:') return 'blob_src';
    return 'unknown_host';
  }

  // Holds no lecture title, no full URL and no path: only what is needed to
  // tell which part of the player changed.
  function buildDiagnostics(doc, suspect) {
    const videos = [];
    for (const video of doc.querySelectorAll('video')) {
      if (videos.length >= MAX_DIAG_VIDEOS) break;
      const u = parseUrl(getVideoSrc(video));
      const ext = u && u.protocol !== 'blob:' ? (u.pathname.match(/\.[a-z0-9]{1,5}$/i) || [''])[0] : '';
      videos.push({
        scheme: u ? u.protocol : '',
        host: u && u.protocol !== 'blob:' ? u.hostname : '',
        ext,
        classes: String(video.className || ''),
        parent: video.parentElement ? String(video.parentElement.className || '') : '',
        duration: Number.isFinite(video.duration) ? Math.round(video.duration) : null,
      });
    }
    const suspectUrl = parseUrl(getVideoSrc(suspect));
    return {
      reason: failureReason(suspect),
      player: playerVersion(doc),
      host: suspectUrl && suspectUrl.protocol !== 'blob:' ? suspectUrl.hostname : '',
      videoCount: doc.querySelectorAll('video').length,
      videos,
    };
  }

  const api = {
    LECTURE_HOST_SUFFIX,
    MIN_LECTURE_SECONDS,
    FAIL_AFTER_SECONDS,
    isLectureUrl,
    getVideoSrc,
    findLectureVideo,
    findSuspectVideo,
    playerVersion,
    buildDiagnostics,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EtlDetect = api;
})(typeof self !== 'undefined' ? self : globalThis);
