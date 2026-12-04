/* Client-only desktop activity: không đọc nội dung bài, form, query string hay URL media. */
(function () {
  'use strict';

  var meta = document.querySelector('meta[name="activity-config"]');
  if (!meta) return;
  var config;
  try {
    config = JSON.parse(meta.getAttribute('content'));
  } catch (_) {
    return;
  }
  if (!config || typeof config.endpoint !== 'string' ||
      config.endpoint !== '/desktop/activity/events' ||
      typeof config.csrf !== 'string' || !config.csrf) return;

  var endpoint = config.endpoint;
  var csrf = config.csrf;
  var idleMs = Math.max(5000, Math.min(3600000, Number(config.idleMs) || 60000));
  var flushMs = Math.max(1000, Math.min(60000, Number(config.flushMs) || 5000));
  var maxQueue = Math.max(20, Math.min(500, Number(config.maxQueue) || 200));
  var queue = [];
  var sending = false;
  var failures = 0;
  var retryDelay = 1000;
  var flushTimer = null;
  var scheduledDelay = 0;
  var idleTimer = null;
  var idle = false;
  var lastActivity = Date.now();
  var lastActivitySignal = 0;
  var lastVisible = null;
  var lastFocus = null;
  var dropped = 0;
  var sentTimes = [];

  function randomId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    var bytes = new Uint8Array(16);
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      window.crypto.getRandomValues(bytes);
    } else {
      for (var i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    }
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    var hex = [];
    for (var j = 0; j < bytes.length; j += 1) hex.push(('0' + bytes[j].toString(16)).slice(-2));
    return hex.slice(0, 4).join('-') + '-' + hex.slice(4, 6).join('-') + '-' +
      hex.slice(6, 8).join('-') + '-' + hex.slice(8, 10).join('-') + hex.slice(10, 16).join('-');
  }

  function safePage() {
    var path = typeof config.page === 'string' ? config.page : '/';
    if (path.charAt(0) !== '/' || path.length > 255 || /[?%\\]/.test(path)) return '/';
    return path;
  }

  function allowRate() {
    var now = Date.now();
    sentTimes = sentTimes.filter(function (stamp) { return now - stamp < 10000; });
    if (sentTimes.length >= 40) return false;
    sentTimes.push(now);
    return true;
  }

  function emit(type, category, extra, force) {
    if (!force && !allowRate()) {
      dropped += 1;
      return;
    }
    var metadata = { page: safePage(), source: 'desktop_dom' };
    if (dropped) {
      metadata.dropped = dropped;
      dropped = 0;
    }
    if (extra && typeof extra === 'object') {
      Object.keys(extra).forEach(function (key) {
        if (key === 'visible' || key === 'focused' || key === 'idle_ms' ||
            key === 'idle_threshold_ms' || key === 'media' || key === 'state') {
          metadata[key] = extra[key];
        }
      });
    }
    queue.push({
      id: randomId(),
      occurred_at: new Date().toISOString(),
      monotonic_ms: Math.round(window.performance && performance.now ? performance.now() : 0),
      event_type: type,
      category: category,
      metadata: metadata
    });
    while (queue.length > maxQueue) {
      queue.shift();
      dropped += 1;
    }
    schedule(250);
  }

  function removeEvents(events) {
    var ids = {};
    events.forEach(function (event) { ids[event.id] = true; });
    queue = queue.filter(function (event) { return !ids[event.id]; });
  }

  function schedule(delay) {
    delay = Math.max(0, Number(delay) || 0);
    if (flushTimer !== null) {
      if (delay <= scheduledDelay) return;
      window.clearTimeout(flushTimer);
      flushTimer = null;
    }
    scheduledDelay = delay;
    flushTimer = window.setTimeout(function () {
      flushTimer = null;
      scheduledDelay = 0;
      flush();
    }, delay);
  }

  function payloadFor(events) {
    return JSON.stringify({ csrf: csrf, events: events });
  }

  function beacon(events) {
    if (!events.length || !navigator.sendBeacon) return false;
    try {
      var blob = new Blob([payloadFor(events)], { type: 'application/json' });
      var accepted = navigator.sendBeacon(endpoint, blob);
      if (accepted) removeEvents(events);
      return accepted;
    } catch (_) {
      return false;
    }
  }

  function resetBackoff() {
    failures = 0;
    retryDelay = 1000;
    if (flushTimer !== null && scheduledDelay > retryDelay) {
      window.clearTimeout(flushTimer);
      flushTimer = null;
      scheduledDelay = 0;
    }
  }

  function failed() {
    failures = Math.min(8, failures + 1);
    retryDelay = Math.min(30000, 1000 * Math.pow(2, failures - 1));
    schedule(retryDelay);
  }

  function flush() {
    if (sending || !queue.length) return;
    if (navigator.onLine === false) {
      // Timer retry đã biểu thị một lần thử sẽ diễn ra; interval định kỳ không được
      // tăng bộ đếm/thay lịch nếu không thì nó phá chuỗi exponential backoff.
      if (flushTimer === null) failed();
      return;
    }
    var events = queue.slice(0, 20);
    sending = true;
    var body = payloadFor(events);
    if (window.fetch) {
      window.fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        keepalive: true,
        headers: { 'Content-Type': 'application/json', 'X-Activity-Token': csrf },
        body: body
      }).then(function (response) {
        if (response.ok) {
          removeEvents(events);
          resetBackoff();
        } else {
          failed();
        }
      }).catch(function () {
        // Giữ nguyên queue để retry/backoff; không xóa event chỉ vì beacon được accept.
        failed();
      }).then(function () {
        sending = false;
        if (queue.length) schedule(failures ? retryDelay : flushMs);
      });
    } else {
      beacon(events);
      sending = false;
      if (queue.length) schedule(flushMs);
    }
  }

  function armIdle() {
    if (idleTimer !== null) window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(function () {
      idleTimer = null;
      if (idle) return;
      idle = true;
      emit('idle', 'focus', { idle_threshold_ms: idleMs });
    }, idleMs);
  }

  function activity() {
    var now = Date.now();
    if (now - lastActivitySignal < 1000) return;
    lastActivitySignal = now;
    var idleDuration = Math.max(0, now - lastActivity);
    lastActivity = now;
    if (idle) {
      idle = false;
      emit('resume', 'focus', { idle_ms: Math.min(86400000, idleDuration) });
    }
    armIdle();
  }

  function checkSleep() {
    var elapsed = Math.max(0, Date.now() - lastActivity);
    if (elapsed < idleMs) {
      armIdle();
      return;
    }
    if (!idle) {
      idle = true;
      emit('idle', 'focus', { idle_threshold_ms: idleMs });
    }
    idle = false;
    lastActivity = Date.now();
    emit('resume', 'focus', { idle_ms: Math.min(86400000, elapsed) });
    armIdle();
  }

  function visibility() {
    var visible = !document.hidden;
    if (visible !== lastVisible) {
      lastVisible = visible;
      emit('visibility', 'focus', { visible: visible });
    }
    if (visible) checkSleep();
  }

  function focus() {
    var focused = document.hasFocus();
    if (focused !== lastFocus) {
      lastFocus = focused;
      emit(focused ? 'focus' : 'blur', 'focus', { focused: focused });
    }
    if (focused) {
      activity();
      flush();
    }
  }

  function media(event) {
    var target = event.target;
    if (!target || (target.tagName !== 'AUDIO' && target.tagName !== 'VIDEO')) return;
    emit('audio', 'media', {
      media: target.tagName === 'AUDIO' ? 'audio' : 'video',
      state: event.type === 'play' ? 'playing' : (event.type === 'pause' ? 'paused' : event.type)
    });
  }

  function lesson(event) {
    var target = event.target;
    if (!target || target.id !== 'modal-lesson') return;
    emit('lesson', 'lesson', { state: event.type === 'show' ? 'opened' : 'closed' });
  }

  function pageShow() {
    emit('page_show', 'navigation', { visible: !document.hidden });
    visibility();
    focus();
    armIdle();
    schedule(flushMs);
  }

  document.addEventListener('visibilitychange', visibility);
  document.addEventListener('focusin', focus);
  document.addEventListener('focusout', focus);
  document.addEventListener('pointermove', activity, { passive: true });
  document.addEventListener('pointerdown', activity, { passive: true });
  document.addEventListener('keydown', activity, { passive: true });
  document.addEventListener('wheel', activity, { passive: true });
  document.addEventListener('touchstart', activity, { passive: true });
  document.addEventListener('play', media, true);
  document.addEventListener('pause', media, true);
  document.addEventListener('ended', media, true);
  document.addEventListener('show.bs.modal', lesson, true);
  document.addEventListener('hidden.bs.modal', lesson, true);
  window.addEventListener('pageshow', function (event) {
    if (event.persisted) pageShow();
  });
  window.addEventListener('focus', focus);
  window.addEventListener('blur', focus);
  window.addEventListener('online', function () {
    resetBackoff();
    emit('client_resume', 'client', {});
    flush();
  });
  window.addEventListener('pagehide', function () {
    emit('page_hide', 'navigation', { visible: false }, true);
    var chunks = 0;
    while (queue.length && chunks < 5) {
      if (!beacon(queue.slice(0, 20))) break;
      chunks += 1;
    }
  });
  window.setInterval(flush, flushMs);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', pageShow);
  } else {
    pageShow();
  }
})();
