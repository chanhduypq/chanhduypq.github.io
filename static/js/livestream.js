/* Trang Livestream (#48): đích phát, phòng phát trên trình duyệt, phát thật qua máy chủ,
   Robot trợ lý (kiểm tra trước khi phát, gợi ý nội dung, nhật ký).

   Phòng phát dựng hình trên <canvas> 1280x720 (30 khung/giây) từ camera + màn hình + dải chữ,
   trộn tiếng micro + tiếng màn hình bằng WebAudio, rồi MediaRecorder cắt thành mẩu webm
   ~500 ms. Từng mẩu được gửi TUẦN TỰ (một hàng đợi, mẩu sau chờ mẩu trước) tới
   /livestream/ingest kèm mã phiên + số thứ tự; máy chủ mã hóa một lần rồi đẩy tới mọi nơi nhận.
   Mọi chữ lấy từ dữ liệu (tên đích, gợi ý AI, nhật ký) đều gán bằng textContent. */
(function (window) {
  'use strict';
  /* Trang nạp lại bằng AJAX chạy lại tệp này: dùng tiếp bản đang chạy (giữ phiên đang phát). */
  if (window.__liveApp) { window.__liveApp.init(); return; }
  var doc = window.document;
  /* common.js nap TRƯỚC mọi script module (base/head.html) và đưa hàm chung `safeHref`;
     nhánh dự phòng chỉ nhận http/https, dùng cho trường hợp tệp cache cũ chưa có hàm. */
  var guardHref = (typeof window !== 'undefined' && window.safeHref) || function (u) {
    return /^https?:\/\//i.test(String(u === null || u === undefined ? '' : u).trim())
      ? String(u).trim() : '';
  };
  var POLL_MS = 2000, polling = null, sessionActive = false;
  var MAX_CHUNK = 4 * 1024 * 1024, MAX_RETRY = 3, BACKLOG_WARN = 20;
  var platformLabels = {youtube: 'YouTube', facebook: 'Facebook', tiktok: 'TikTok', custom: 'Khác'};
  var STATUS_LABELS = {
    waiting: 'Đang chờ hình', connecting: 'Đang nối', live: 'Đang phát',
    reconnecting: 'Đang nối lại', error: 'Lỗi', stopping: 'Đang dừng', stopped: 'Đã dừng'
  };
  var DEMO_MESSAGE = 'Trang web này chỉ hiển thị giao diện; việc phát trực tiếp chạy trong ứng dụng.';

  /* Trạng thái phòng phát (một trang, một người phát). */
  var st = {
    cam: null, mic: null, screen: null, layout: 'camera', bannerOn: false, bannerText: '',
    muted: false, audio: null, mixDest: null, micGain: null, micNode: null, screenNode: null,
    ticker: null, worker: null, recorder: null, live: false, sessionId: '', seq: 0,
    queue: [], sending: false, sentBytes: 0, startedAt: 0, clock: null, encoder: null,
    stage: null, camEl: null, screenEl: null,
    stopping: false, failed: false, localLog: [], serverLog: [], backlogWarned: false
  };

  function token() {
    var f = doc.getElementById('live-add-form') || doc.getElementById('live-start-form');
    if (!f) return '';
    var n = f.querySelector ? f.querySelector('[name="csrf_token"]') : null;
    return n ? n.value : (f.getAttribute ? (f.getAttribute('data-csrf-token') || '') : '');
  }
  /* Bản demo (GitHub Pages) không có máy chủ để phát: gọi thật chỉ tổ báo lỗi. Giữ
     nguyên giao diện, lệnh đọc trả phiên trống, lệnh ghi nói rõ không chạy được. */
  function demo() {
    if (window.DEMO_TRACKING_URL) return true;
    var studio = doc.getElementById('live-studio');
    return !!(studio && studio.getAttribute && studio.getAttribute('data-demo') === '1');
  }
  function demoEmpty() { return {ok: true, demo_empty: true, session: null}; }
  function demoRefused() {
    return {status: 200, data: {ok: false, error: 'demo_static', message: DEMO_MESSAGE}};
  }
  function readJson(r) {
    return r.json().then(function (d) { return {status: r.status, data: d}; },
      function () { return {status: r.status, data: {ok: false, message: 'Máy chủ trả lời không đọc được (mã ' + r.status + ').'}}; });
  }
  /* Robot gợi ý nội dung là phần DUY NHẤT của Livestream chạy được từ trang web (cầu nối ứng dụng,
     static/js/app_bridge.js, 23-12): việc phát dùng máy, bộ mã hoá và kênh phát của chủ máy. */
  function bridged(url) {
    return !!(window.AppBridge && window.AppBridge.on() && window.AppBridge.allowed('POST', url));
  }
  function post(url, body) {
    if (demo() && !bridged(url)) return Promise.resolve(demoRefused());
    var multipart = window.FormData && body instanceof window.FormData;
    var headers = {'X-Requested-With': 'fetch', 'X-CSRF-Token': token()};
    if (!multipart) headers['Content-Type'] = 'application/json';
    return window.fetch(url, {
      method: 'POST', credentials: 'same-origin',
      headers: headers,
      body: multipart ? body : JSON.stringify(body || {})
    }).then(readJson);
  }
  function postChunk(item) {
    return window.fetch('/livestream/ingest', {
      method: 'POST', credentials: 'same-origin',
      headers: {'X-Requested-With': 'fetch', 'X-CSRF-Token': token(),
                'Content-Type': 'application/octet-stream',
                'X-Live-Session': st.sessionId, 'X-Live-Seq': String(item.seq)},
      body: item.blob
    }).then(readJson);
  }
  function get(url) {
    if (demo()) return Promise.resolve(demoEmpty());
    return window.fetch(url, {credentials: 'same-origin', headers: {'X-Requested-With': 'fetch'}})
      .then(function (r) { return r.json(); });
  }
  function setStatus(text, kind) {
    var s = doc.getElementById('live-status');
    if (!s) return;
    s.hidden = false; s.className = 'mt-3 mb-0 alert alert-' + (kind || 'info'); s.textContent = text;
  }
  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }
  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtClock(sec) {
    sec = Math.max(0, Math.floor(sec));
    return pad(Math.floor(sec / 3600)) + ':' + pad(Math.floor(sec / 60) % 60) + ':' + pad(sec % 60);
  }
  function fmtMb(bytes) { return (bytes / 1048576).toFixed(1).replace('.', ',') + ' MB'; }
  function fmtTime(t) {
    var d = new Date(t * 1000);
    return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }

  /* ---------------- Nhật ký Robot ---------------- */
  function robotNote(message, level) {
    st.localLog.push({t: Date.now() / 1000, level: level || 'info', message: message});
    if (st.localLog.length > 50) st.localLog.shift();
    renderRobotLog();
  }
  function renderRobotLog() {
    var box = doc.getElementById('live-robot-log');
    if (!box) return;
    var rows = st.serverLog.concat(st.localLog).sort(function (a, b) { return b.t - a.t; }).slice(0, 60);
    clear(box);
    if (!rows.length) {
      box.appendChild(el('li', 'text-muted', 'Robot chưa làm việc gì trong phiên này.'));
      return;
    }
    rows.forEach(function (r) {
      var cls = r.level === 'error' ? 'text-danger' : (r.level === 'warn' ? 'live-check-warn' : '');
      box.appendChild(el('li', cls, fmtTime(r.t) + ' — ' + r.message));
    });
  }

  function renderTargets(targets) {
    var box = doc.getElementById('live-targets');
    if (!box) return;
    while (box.firstChild) box.removeChild(box.firstChild);
    if (!targets || !targets.length) {
      var p = doc.createElement('p'); p.className = 'text-muted small'; p.id = 'live-no-target';
      p.textContent = 'Chưa có đích phát nào. Hãy sang mục Thêm đích phát.'; box.appendChild(p); return;
    }
    targets.forEach(function (t) {
      var row = doc.createElement('div');
      row.className = 'd-flex align-items-center gap-2 border-top py-2'; row.setAttribute('data-id', t.id);
      var sw = doc.createElement('div'); sw.className = 'form-check form-switch mb-0';
      var cb = doc.createElement('input'); cb.type = 'checkbox'; cb.className = 'form-check-input live-toggle';
      cb.checked = !!t.enabled; cb.setAttribute('data-id', t.id); sw.appendChild(cb);
      var info = doc.createElement('div'); info.className = 'flex-grow-1';
      var name = doc.createElement('div'); name.className = 'fw-semibold'; name.textContent = t.name;
      var badge = doc.createElement('span'); badge.className = 'badge bg-secondary ms-1';
      badge.textContent = platformLabels[t.platform] || t.platform || 'Khác';
      name.appendChild(badge);
      var meta = doc.createElement('div'); meta.className = 'small text-muted';
      meta.textContent = t.rtmp_url + ' · khóa ' + (t.key_masked || 'đã lưu');
      info.appendChild(name); info.appendChild(meta);
      var st = doc.createElement('span'); st.className = 'small live-target-status'; st.setAttribute('data-id', t.id);
      var del = doc.createElement('button'); del.type = 'button';
      del.className = 'btn btn-outline-danger btn-sm live-remove'; del.textContent = 'Xóa'; del.setAttribute('data-id', t.id);
      row.appendChild(sw); row.appendChild(info); row.appendChild(st); row.appendChild(del);
      box.appendChild(row);
    });
  }

  function configuredSet(targets) {
    var set = {};
    (targets || []).forEach(function (t) { if (t.platform) set[t.platform] = true; });
    return set;
  }
  function syncModeBlock(configured) {
    var block = doc.getElementById('live-mode-block');
    var sel = doc.getElementById('live-platform');
    if (!block || !sel) return;
    block.hidden = !!configured[sel.value];
    if (block.hidden) setMode('manual');
  }
  function setMode(mode) {
    var manual = doc.getElementById('live-mode-manual');
    var scan = doc.getElementById('live-mode-scan');
    var panel = doc.getElementById('live-scan-panel');
    var urlCol = doc.getElementById('live-url-col');
    var keyCol = doc.getElementById('live-key-col');
    if (manual) manual.checked = mode !== 'scan';
    if (scan) scan.checked = mode === 'scan';
    if (panel) panel.hidden = mode !== 'scan';
    if (urlCol) urlCol.hidden = mode === 'scan';
    if (keyCol) keyCol.hidden = mode === 'scan';
  }
  /* Vùng dữ liệu nằm trong tab: chuyển tab bằng cách bấm nút (Bootstrap lo phần còn lại,
     feature_select2.js nghe shown.bs.tab để đo lại ô chọn của tab vừa mở). */
  function showTab(id) {
    var btn = doc.getElementById(id);
    if (btn && !btn.classList.contains('active')) btn.click();
  }
  function renderScan(scan, configured) {
    var box = doc.getElementById('live-scan-result');
    if (!box) return;
    while (box.firstChild) box.removeChild(box.firstChild);
    var sel = doc.getElementById('live-platform');
    var want = sel ? sel.value : '';
    var hit = (scan.suggestions || []).filter(function (s) { return s.platform === want; })[0];
    var rows = (scan.browsers || []).filter(function (b) { return b.platforms.indexOf(want) >= 0; });
    if (!hit || !rows.length) {
      var p = doc.createElement('p'); p.className = 'mb-0 text-muted';
      p.textContent = 'Chưa thấy kênh của nền tảng đang chọn đã đăng nhập trong các trình duyệt trên máy.';
      box.appendChild(p); return;
    }
    /* Nhiều hồ sơ cùng chứa kênh đã đăng nhập -> MỘT ô chọn thay cho danh sách nút,
       người dùng chọn hồ sơ rồi bấm "Tự động đưa vào". */
    var label = doc.createElement('label');
    label.className = 'form-label small d-block mt-1'; label.setAttribute('for', 'live-scan-browser');
    label.textContent = 'Trình duyệt chứa kênh đã đăng nhập';
    var pick = doc.createElement('select');
    pick.className = 'form-select form-select-sm'; pick.id = 'live-scan-browser';
    rows.forEach(function (b, i) {
      var o = doc.createElement('option');
      o.value = String(i);
      o.textContent = b.browser + ' · hồ sơ ' + b.profile + ' · đã đăng nhập';
      o.setAttribute('data-platform', want);
      o.setAttribute('data-url', hit.rtmp_url);
      o.setAttribute('data-key-page', hit.key_page);
      pick.appendChild(o);
    });
    var btn = doc.createElement('button'); btn.type = 'button';
    btn.className = 'btn btn-outline-primary btn-sm live-scan-pick';
    btn.textContent = 'Tự động đưa vào';
    var line = doc.createElement('div'); line.className = 'd-flex align-items-end gap-2';
    line.appendChild(pick); line.appendChild(btn);
    box.appendChild(label); box.appendChild(line);
  }
  function pickScan(btn) {
    var sel = doc.getElementById('live-platform');
    var name = doc.getElementById('live-name');
    var url = doc.getElementById('live-url');
    var key = doc.getElementById('live-key');
    var browser = doc.getElementById('live-scan-browser');
    var opt = browser && browser.options ? browser.options[browser.selectedIndex] : null;
    var platform = opt ? opt.getAttribute('data-platform') : '';
    if (sel && platform) sel.value = platform;
    if (url) url.value = opt ? (opt.getAttribute('data-url') || '') : '';
    if (name && !name.value) name.value = 'Kênh ' + (sel ? sel.options[sel.selectedIndex].text : '');
    var urlCol = doc.getElementById('live-url-col'), keyCol = doc.getElementById('live-key-col');
    if (urlCol) urlCol.hidden = false;
    if (keyCol) keyCol.hidden = false;
    var keyPage = opt ? opt.getAttribute('data-key-page') : '';
    /* Địa chỉ trang lấy khóa do dữ liệu kênh mang tới: chỉ mở khi scheme hợp lệ. */
    if (keyPage) keyPage = guardHref(keyPage);
    if (keyPage) window.open(keyPage, '_blank', 'noopener');
    if (key) key.focus();
    setStatus('Đã tự điền máy chủ nhận video và mở trang lấy khóa phát. Dán khóa vào ô khóa rồi bấm Thêm đích.', 'info');
  }

  /* ---------------- Phòng phát: dựng hình ---------------- */
  /* Khung lên sóng (`st.stage`) và hai thẻ video nguồn KHÔNG nằm trong phần trang mà
     ajax.js thay khi chuyển trang: người phát mở trang khác trong ứng dụng thì hình vẫn đi
     tiếp. Khung #live-canvas trên trang chỉ là bản xem trước chép từ khung lên sóng. */
  function studioSize() {
    var studio = doc.getElementById('live-studio');
    var w = studio && studio.getAttribute ? parseInt(studio.getAttribute('data-width'), 10) : 0;
    var h = studio && studio.getAttribute ? parseInt(studio.getAttribute('data-height'), 10) : 0;
    return {w: w > 0 ? w : 1280, h: h > 0 ? h : 720};
  }
  function ensureStage() {
    if (!st.stage) {
      var size = studioSize();
      st.stage = doc.createElement('canvas');
      st.stage.width = size.w;
      st.stage.height = size.h;
    }
    return st.stage;
  }
  function sourceVideo(kind) {
    var key = kind === 'screen' ? 'screenEl' : 'camEl';
    if (!st[key]) {
      var v = doc.createElement('video');
      v.muted = true; v.autoplay = true; v.playsInline = true;
      v.className = 'live-hidden-video';
      /* Kiểu viết thẳng vào thẻ: tệp CSS của trang đi mất khi chuyển trang, thẻ thì ở lại. */
      if (v.style) {
        v.style.position = 'fixed'; v.style.left = '0'; v.style.top = '0';
        v.style.width = '1px'; v.style.height = '1px'; v.style.opacity = '0';
        v.style.pointerEvents = 'none';
      }
      if (v.setAttribute) { v.setAttribute('aria-hidden', 'true'); v.setAttribute('playsinline', ''); }
      if (doc.body && doc.body.appendChild) doc.body.appendChild(v);
      st[key] = v;
    }
    return st[key];
  }
  function attachVideo(kind, stream) {
    var v = sourceVideo(kind);
    v.srcObject = stream;
    var p = v.play && v.play();
    if (p && p.catch) p.catch(function () {});
  }
  function videoReady(v) { return v && v.videoWidth > 0 && v.videoHeight > 0; }
  function drawFit(ctx, video, x, y, w, h, cover) {
    if (!videoReady(video)) return false;
    var vw = video.videoWidth, vh = video.videoHeight;
    var scale = cover ? Math.max(w / vw, h / vh) : Math.min(w / vw, h / vh);
    var dw = vw * scale, dh = vh * scale;
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.drawImage(video, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    ctx.restore();
    return true;
  }
  function fitText(ctx, text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    var cut = text;
    while (cut.length > 1 && ctx.measureText(cut + '…').width > maxWidth) cut = cut.slice(0, -1);
    return cut + '…';
  }
  function draw() {
    var preview = doc.getElementById('live-canvas');
    if (!preview && !st.live) return;           // đã rời trang và không phát: khỏi vẽ
    var canvas = ensureStage();
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var W = canvas.width, H = canvas.height;
    var cam = st.cam ? st.camEl : null;
    var scr = st.screen ? st.screenEl : null;
    var banner = st.bannerOn && st.bannerText ? 72 : 0;
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, W, H);
    var drawn = false, layout = st.layout;
    if (layout === 'screen' || (layout === 'camera' && !videoReady(cam))) {
      drawn = drawFit(ctx, scr, 0, 0, W, H, false) || drawFit(ctx, cam, 0, 0, W, H, true);
    } else if (layout === 'pip') {
      drawn = drawFit(ctx, scr, 0, 0, W, H, false);
      if (drawn && videoReady(cam)) {
        var pw = Math.round(W * 0.26), ph = Math.round(pw * 9 / 16), m = 24;
        var px = W - pw - m, py = H - ph - m - banner;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(px - 3, py - 3, pw + 6, ph + 6);
        drawFit(ctx, cam, px, py, pw, ph, true);
      } else if (!drawn) {
        drawn = drawFit(ctx, cam, 0, 0, W, H, true);
      }
    } else if (layout === 'split') {
      var half = Math.floor(W / 2);
      var a = drawFit(ctx, cam, 0, 0, half, H, true);
      var b = drawFit(ctx, scr, half, 0, W - half, H, false);
      drawn = a || b;
      if (a && b) { ctx.fillStyle = '#ffffff'; ctx.fillRect(half - 2, 0, 4, H); }
    } else {
      drawn = drawFit(ctx, cam, 0, 0, W, H, true);
    }
    if (!drawn) {
      ctx.fillStyle = '#e5e7eb';
      ctx.font = '32px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Chưa có hình — hãy bật camera hoặc chia sẻ màn hình', W / 2, H / 2);
    }
    if (banner) {
      ctx.fillStyle = 'rgba(11, 61, 145, 0.88)';
      ctx.fillRect(0, H - banner, W, banner);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(fitText(ctx, st.bannerText, W - 64), 32, H - banner / 2);
    }
    if (preview && preview.getContext) {
      var pctx = preview.getContext('2d');
      if (pctx) pctx.drawImage(canvas, 0, 0, preview.width, preview.height);
    }
  }
  /* Đồng hồ vẽ: Worker không bị trình duyệt hãm nhịp khi người phát chuyển sang thẻ khác
     (setInterval ở thẻ ẩn chỉ còn 1 lần/giây — hình lên sóng sẽ giật). CSP chặn Worker thì
     lùi về setInterval. */
  function startTicker() {
    if (st.ticker || st.worker) return;
    try {
      if (window.Worker && window.Blob && window.URL && window.URL.createObjectURL) {
        var src = 'setInterval(function () { postMessage(0); }, 33);';
        var url = window.URL.createObjectURL(new window.Blob([src], {type: 'text/javascript'}));
        st.worker = new window.Worker(url);
        st.worker.onmessage = draw;
        st.worker.onerror = function () {
          try { st.worker.terminate(); } catch (e) { /* đã chết */ }
          st.worker = null;
          if (!st.ticker) st.ticker = window.setInterval(draw, 33);
        };
        return;
      }
    } catch (e) { st.worker = null; }
    st.ticker = window.setInterval(draw, 33);
  }

  /* ---------------- Phòng phát: thiết bị ---------------- */
  function media() { return window.navigator && window.navigator.mediaDevices; }
  function stopStream(stream) {
    if (!stream) return;
    stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { /* bỏ qua */ } });
  }
  function fillSelect(id, devices, kind, fallback) {
    var sel = doc.getElementById(id);
    if (!sel) return;
    var keep = sel.value;
    clear(sel);
    var first = el('option', '', fallback); first.value = ''; sel.appendChild(first);
    var n = 0;
    devices.forEach(function (d) {
      if (d.kind !== kind || !d.deviceId || d.deviceId === 'default') return;
      n += 1;
      var o = el('option', '', d.label || ((kind === 'videoinput' ? 'Camera ' : 'Micro ') + n));
      o.value = d.deviceId;
      sel.appendChild(o);
    });
    sel.value = keep;
    if (sel.value !== keep) sel.value = '';
  }
  function listDevices() {
    var md = media();
    if (!md || !md.enumerateDevices) return Promise.resolve([]);
    return md.enumerateDevices().then(function (list) {
      fillSelect('live-cam-select', list, 'videoinput', 'Camera mặc định');
      fillSelect('live-mic-select', list, 'audioinput', 'Micro mặc định');
      return list;
    }, function () { return []; });
  }
  function ensureAudio() {
    if (st.audio) return st.audio;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    st.audio = new AC();
    st.mixDest = st.audio.createMediaStreamDestination();
    st.micGain = st.audio.createGain();
    st.micGain.gain.value = st.muted ? 0 : 1;
    st.micGain.connect(st.mixDest);
    return st.audio;
  }
  function deviceError(err, what) {
    var name = err && err.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      return 'Trình duyệt chưa cho phép dùng ' + what + '. Bấm biểu tượng ổ khóa cạnh thanh địa chỉ để cho phép rồi thử lại.';
    }
    if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Không tìm thấy ' + what + ' trên máy.';
    if (name === 'NotReadableError') return what.charAt(0).toUpperCase() + what.slice(1) + ' đang bị chương trình khác dùng. Hãy tắt chương trình đó rồi thử lại.';
    return 'Không bật được ' + what + '.';
  }
  function setPressed(id, on, onText, offText) {
    var b = doc.getElementById(id);
    if (!b) return;
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.textContent = on ? onText : offText;
    if (b.classList) b.classList.toggle('active', !!on);
  }
  function syncDeviceButtons() {
    setPressed('live-cam-btn', !!st.cam, 'Tắt camera', 'Bật camera');
    setPressed('live-mic-btn', !!st.mic, 'Tắt micro', 'Bật micro');
    setPressed('live-screen-btn', !!st.screen, 'Dừng chia sẻ màn hình', 'Chia sẻ màn hình');
    setPressed('live-mute-btn', st.muted, 'Bật tiếng micro', 'Tắt tiếng micro');
    var mute = doc.getElementById('live-mute-btn');
    if (mute) mute.disabled = !st.mic;
  }
  function cameraBlockedByPage() {
    var fp = doc.permissionsPolicy || doc.featurePolicy;
    try { return !!(fp && fp.allowsFeature && !fp.allowsFeature('camera')); } catch (e) { return false; }
  }
  function startCamera() {
    var md = media();
    if (!md || !md.getUserMedia) { setStatus('Trình duyệt này không dùng được camera. Hãy dùng Chrome hoặc Edge bản mới.', 'danger'); return Promise.resolve(); }
    if (cameraBlockedByPage()) {
      /* Trang mở bằng chuyển trang nhanh mang quyền của trang trước (không có camera):
         tải lại hẳn trang Livestream để nhận quyền dùng camera của chính trang này. */
      if (st.live) { setStatus('Hãy dừng phát rồi tải lại trang (phím F5) để bật camera.', 'warning'); return Promise.resolve(); }
      setStatus('Đang tải lại trang để trình duyệt cho phép bật camera...', 'info');
      window.location.assign('/livestream/');
      return Promise.resolve();
    }
    var sel = doc.getElementById('live-cam-select');
    var size = studioSize();
    var video = {width: {ideal: size.w}, height: {ideal: size.h}, frameRate: {ideal: 30}};
    if (sel && sel.value) video.deviceId = {exact: sel.value};
    return md.getUserMedia({video: video, audio: false}).then(function (stream) {
      stopStream(st.cam);
      st.cam = stream;
      attachVideo('cam', stream);
      stream.getVideoTracks().forEach(function (t) {
        t.addEventListener('ended', function () { if (st.cam === stream) { st.cam = null; syncDeviceButtons(); robotNote('Camera đã ngắt.', 'warn'); } });
      });
      syncDeviceButtons();
      listDevices();
    }, function (err) { setStatus(deviceError(err, 'camera'), 'danger'); });
  }
  function stopCamera() { stopStream(st.cam); st.cam = null; syncDeviceButtons(); }
  function startMic() {
    var md = media();
    if (!md || !md.getUserMedia) { setStatus('Trình duyệt này không dùng được micro.', 'danger'); return Promise.resolve(); }
    var sel = doc.getElementById('live-mic-select');
    var audio = {echoCancellation: true, noiseSuppression: true, autoGainControl: true};
    if (sel && sel.value) audio.deviceId = {exact: sel.value};
    return md.getUserMedia({audio: audio, video: false}).then(function (stream) {
      stopMic();
      var ctx = ensureAudio();
      if (!ctx) { stopStream(stream); setStatus('Trình duyệt này không trộn được âm thanh.', 'danger'); return; }
      if (ctx.resume) ctx.resume();
      st.mic = stream;
      st.micNode = ctx.createMediaStreamSource(stream);
      st.micNode.connect(st.micGain);
      syncDeviceButtons();
      listDevices();
    }, function (err) { setStatus(deviceError(err, 'micro'), 'danger'); });
  }
  function stopMic() {
    if (st.micNode) { try { st.micNode.disconnect(); } catch (e) { /* bỏ qua */ } st.micNode = null; }
    stopStream(st.mic); st.mic = null; syncDeviceButtons();
  }
  function setLayout(layout) {
    st.layout = layout;
    Array.prototype.forEach.call(doc.querySelectorAll('.live-layout'), function (b) {
      var on = b.getAttribute('data-layout') === layout;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (b.classList) b.classList.toggle('active', on);
    });
  }
  function startScreen() {
    var md = media();
    if (!md || !md.getDisplayMedia) { setStatus('Trình duyệt này không chia sẻ được màn hình.', 'danger'); return Promise.resolve(); }
    return md.getDisplayMedia({video: {frameRate: {ideal: 30}}, audio: true}).then(function (stream) {
      stopScreen(true);
      st.screen = stream;
      attachVideo('screen', stream);
      if (stream.getAudioTracks().length) {
        var ctx = ensureAudio();
        if (ctx) {
          if (ctx.resume) ctx.resume();
          st.screenNode = ctx.createMediaStreamSource(new window.MediaStream(stream.getAudioTracks()));
          st.screenNode.connect(st.mixDest);
        }
      }
      stream.getVideoTracks().forEach(function (t) {
        t.addEventListener('ended', function () {
          if (st.screen === stream) { stopScreen(); robotNote('Đã dừng chia sẻ màn hình.'); }
        });
      });
      if (st.layout === 'camera') setLayout(st.cam ? 'pip' : 'screen');
      syncDeviceButtons();
    }, function (err) {
      if (err && err.name === 'NotAllowedError') return;   // người dùng bấm Hủy
      setStatus(deviceError(err, 'chia sẻ màn hình'), 'danger');
    });
  }
  function stopScreen(silent) {
    if (st.screenNode) { try { st.screenNode.disconnect(); } catch (e) { /* bỏ qua */ } st.screenNode = null; }
    stopStream(st.screen); st.screen = null;
    if (!silent && st.layout !== 'camera') setLayout('camera');
    syncDeviceButtons();
  }

  /* ---------------- Phát: ghi mẩu + gửi tuần tự ---------------- */
  function pickMime(list) {
    var MR = window.MediaRecorder;
    if (!MR) return null;
    var wanted = (list && list.length) ? list : ['video/webm;codecs=vp8,opus', 'video/webm'];
    for (var i = 0; i < wanted.length; i++) {
      if (!MR.isTypeSupported || MR.isTypeSupported(wanted[i])) return wanted[i];
    }
    return '';
  }
  function updateMeter() {
    var m = doc.getElementById('live-upload-meter');
    if (m) m.textContent = 'Đã gửi lên máy chủ: ' + fmtMb(st.sentBytes) +
      (st.queue.length > 2 ? ' · đang chờ gửi ' + st.queue.length + ' mẩu' : '');
  }
  function tickClock() {
    var c = doc.getElementById('live-clock');
    if (c) c.textContent = fmtClock(st.live ? (Date.now() - st.startedAt) / 1000 : 0);
  }
  function setOnAir(on) {
    var b = doc.getElementById('live-onair');
    if (b) b.hidden = !on;
    if (on && !st.clock) st.clock = window.setInterval(tickClock, 500);
    if (!on && st.clock) { window.clearInterval(st.clock); st.clock = null; }
    tickClock();
  }
  function enqueue(blob) {
    if (st.failed) return;
    if (blob.size > MAX_CHUNK) {
      failLive('Mẩu hình vượt 4 MB nên máy chủ không nhận. Hãy giảm chất lượng hoặc tắt bớt nguồn hình.');
      return;
    }
    st.queue.push({seq: st.seq, blob: blob, tries: 0});
    st.seq += 1;
    if (st.queue.length > BACKLOG_WARN && !st.backlogWarned) {
      st.backlogWarned = true;
      robotNote('Hình gửi lên máy chủ đang bị dồn (' + st.queue.length + ' mẩu chờ). Máy có thể đang quá tải.', 'warn');
    }
    updateMeter();
    pump();
  }
  function pump() {
    if (st.sending || !st.queue.length || st.failed || !st.sessionId) return;
    st.sending = true;
    var item = st.queue[0];
    postChunk(item).then(function (r) {
      st.sending = false;
      if (r.data && r.data.ok) {
        st.queue.shift();
        if (!r.data.duplicate) st.sentBytes += item.blob.size;
        if (st.queue.length <= 2) st.backlogWarned = false;
        updateMeter();
        pump();
        return;
      }
      if (r.status === 503 && item.tries < MAX_RETRY) {
        item.tries += 1;
        window.setTimeout(pump, 1000 * item.tries);
        return;
      }
      failLive((r.data && r.data.message) || ('Máy chủ từ chối mẩu hình (mã ' + r.status + ').'));
    }, function () {
      st.sending = false;
      item.tries += 1;
      if (item.tries > MAX_RETRY) {
        failLive('Mất kết nối tới máy chủ của ứng dụng khi gửi hình. Phiên phát đã dừng.');
        return;
      }
      window.setTimeout(pump, 1000 * item.tries);
    });
  }
  function stopRecorder() {
    var rec = st.recorder;
    st.recorder = null;
    if (rec && rec.state && rec.state !== 'inactive') {
      try { rec.stop(); } catch (e) { /* đã dừng */ }
    }
  }
  function resetLocal() {
    st.live = false; st.stopping = false; st.sessionId = ''; st.queue = []; st.sending = false;
    setOnAir(false);
  }
  function failLive(message) {
    if (st.failed) return;
    st.failed = true;
    stopRecorder();
    robotNote(message, 'error');
    var sid = st.sessionId;
    resetLocal();
    setStatus(message, 'danger');
    if (sid) {
      post('/livestream/stop', {}).then(function (r) {
        if (r.data && r.data.session) applySession(r.data.session);
      }).catch(function () { /* máy chủ cũng sẽ tự dừng sau 15 giây */ });
    }
    syncStartButton(false);
  }
  function beginRecording(data) {
    var canvas = ensureStage();
    st.encoder = data.encoder || {};
    st.sessionId = data.session_id || '';
    st.seq = 0; st.queue = []; st.sentBytes = 0; st.failed = false; st.stopping = false;
    st.backlogWarned = false;
    var mime = pickMime(st.encoder.mime_types);
    if (!mime) {
      failLive('Trình duyệt này chưa ghi được hình dạng WebM để phát. Hãy dùng Chrome hoặc Edge bản mới.');
      return;
    }
    ensureAudio();
    if (st.audio && st.audio.resume) st.audio.resume();
    var fps = st.encoder.fps || 30;
    var tracks = canvas.captureStream(fps).getVideoTracks();
    if (st.mixDest) tracks = tracks.concat(st.mixDest.stream.getAudioTracks());
    var mixed = new window.MediaStream(tracks);
    var kbps = st.encoder.video_kbps || 2500;
    var rec;
    try {
      rec = new window.MediaRecorder(mixed, {mimeType: mime,
        videoBitsPerSecond: Math.max(3000, Math.round(kbps * 1.6)) * 1000, audioBitsPerSecond: 128000});
    } catch (e) {
      try { rec = new window.MediaRecorder(mixed); } catch (e2) { rec = null; }
    }
    if (!rec) { failLive('Trình duyệt không khởi động được bộ ghi hình để phát.'); return; }
    rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) enqueue(ev.data); };
    rec.onerror = function () { failLive('Trình duyệt dừng ghi hình bất ngờ. Phiên phát đã dừng.'); };
    st.recorder = rec;
    rec.start(st.encoder.chunk_ms || 500);
    st.live = true;
    st.startedAt = Date.now();
    setOnAir(true);
    updateMeter();
    robotNote('Phòng phát bắt đầu gửi hình tới máy chủ.');
    setStatus('Đang phát trực tiếp.', 'success');
  }
  function startLive() {
    if (demo()) { setStatus(DEMO_MESSAGE, 'info'); return; }
    if (st.live || st.stopping) return;
    var canvas = ensureStage();
    if (!canvas || !canvas.captureStream || !window.MediaRecorder) {
      setStatus('Trình duyệt này chưa phát được từ trang web. Hãy dùng Chrome hoặc Edge bản mới.', 'danger');
      return;
    }
    if (!st.cam && !st.screen) {
      setStatus('Hãy bật camera hoặc chia sẻ màn hình trước khi phát.', 'warning');
      return;
    }
    var recBox = doc.getElementById('live-record');
    var start = doc.getElementById('live-start-btn');
    if (start) start.disabled = true;
    post('/livestream/start', {record: !!(recBox && recBox.checked)}).then(function (r) {
      if (r.data && r.data.ok) {
        st.failed = false;
        beginRecording(r.data);
        applySession(r.data.session);
      } else {
        setStatus((r.data && r.data.message) || 'Chưa bắt đầu phát được.', 'danger');
        syncStartButton(false);
      }
    }).catch(function () {
      setStatus('Không kết nối được máy chủ để bắt đầu Livestream.', 'danger');
      syncStartButton(false);
    });
  }
  function sendStop() {
    return post('/livestream/stop', {}).then(function (r) {
      resetLocal();
      if (r.data && r.data.ok) {
        applySession(r.data.session);
        if (r.data.session && r.data.session.status !== 'running') setStatus('Đã dừng phát.', 'info');
      } else setStatus((r.data && r.data.message) || 'Chưa dừng được phiên phát.', 'danger');
    }).catch(function () {
      resetLocal();
      setStatus('Không kết nối được máy chủ để dừng phiên phát.', 'danger');
    });
  }
  function stopLive() {
    var stop = doc.getElementById('live-stop-btn');
    if (stop) stop.disabled = true;
    if (!st.live) return sendStop();
    st.stopping = true;
    setStatus('Đang gửi nốt hình rồi dừng phát...', 'warning');
    var rec = st.recorder;
    var waited = 0;
    function drain() {
      if ((!st.queue.length && !st.sending) || waited > 8000 || st.failed) { sendStop(); return; }
      waited += 200;
      window.setTimeout(drain, 200);
    }
    if (rec && rec.state !== 'inactive') {
      rec.onstop = function () { window.setTimeout(drain, 50); };
      stopRecorder();
    } else drain();
    return Promise.resolve();
  }

  /* ---------------- Trạng thái phiên ---------------- */
  function renderSessionTable(session) {
    var body = doc.getElementById('live-session-targets');
    if (!body) return;
    clear(body);
    var targets = (session && session.targets) || {};
    var ids = Object.keys(targets);
    var rows = ids.map(function (id) { return targets[id]; });
    if (session && session.recording) rows.push({
      name: 'Bản ghi trên máy (' + (session.recording.file || 'MP4') + ')',
      status: session.recording.status, message: session.recording.message,
      kbps: 0, mb_sent: session.recording.mb_sent, record: true});
    if (!rows.length) {
      var tr0 = el('tr'); var td0 = el('td', 'text-muted small', 'Chưa có phiên phát.');
      td0.setAttribute('colspan', '4'); tr0.appendChild(td0); body.appendChild(tr0);
      return;
    }
    rows.forEach(function (t) {
      var tr = el('tr');
      tr.appendChild(el('td', '', t.name || ''));
      var label = STATUS_LABELS[t.status] || t.status || '';
      if (t.status === 'reconnecting' && t.attempt) label = 'Đang nối lại (lần ' + t.attempt + ')';
      var tdStatus = el('td', t.status === 'error' ? 'text-danger' : (t.status === 'live' ? 'live-check-ok' : ''), label);
      if (t.message && t.message !== label) {
        tdStatus.appendChild(el('div', 'small text-muted', t.message));
      }
      tr.appendChild(tdStatus);
      tr.appendChild(el('td', 'small', t.record ? '—' : ((t.kbps || 0) + ' kbit/giây')));
      tr.appendChild(el('td', 'small', String(t.mb_sent || 0).replace('.', ',') + ' MB'));
      body.appendChild(tr);
    });
  }
  function applySession(session) {
    var targets = (session && session.targets) || {};
    var targetStates = Object.keys(targets).map(function (id) { return targets[id]; });
    var errorCount = targetStates.filter(function (state) { return state.status === 'error'; }).length;
    Object.keys(targets).forEach(function (id) {
      var node = doc.querySelector('.live-target-status[data-id="' + id + '"]');
      if (node) {
        node.textContent = targets[id].message || '';
        node.className = 'small live-target-status' +
          (targets[id].status === 'error' ? ' text-danger' : ' text-muted');
      }
    });
    renderSessionTable(session);
    if (session && session.robot_log) { st.serverLog = session.robot_log; renderRobotLog(); }
    var status = session && session.status;
    var running = status === 'running' || status === 'stopping';
    sessionActive = running;
    if (!running && st.live && !st.stopping) {
      /* Máy chủ đã kết thúc phiên (Robot tự dừng, lỗi mã hóa): dừng ghi ở trình duyệt. */
      st.failed = true;
      stopRecorder();
      resetLocal();
    }
    var stop = doc.getElementById('live-stop-btn');
    syncStartButton(running);
    if (stop) stop.disabled = !(running || st.live) || st.stopping;
    var add = doc.getElementById('live-add-form');
    if (add) {
      Array.prototype.forEach.call(add.querySelectorAll('input, select, button'), function (el2) {
        el2.disabled = running;
      });
    }
    Array.prototype.forEach.call(doc.querySelectorAll('.live-toggle, .live-remove'), function (el2) {
      el2.disabled = running;
    });
    if (running) {
      var message = st.live ? 'Đang phát trực tiếp.' :
        'Đang có một phiên phát mở từ trước nhưng phòng phát này chưa gửi hình. Hãy bấm Dừng rồi phát lại.';
      var kind = st.live ? 'success' : 'info';
      if (status === 'stopping') {
        message = 'Đang dừng phiên phát...'; kind = 'warning';
      } else if (errorCount > 0) {
        message = 'Có nơi nhận đang lỗi — xem bảng tình trạng bên dưới.'; kind = 'warning';
      }
      if (!st.stopping) setStatus(message, kind);
      if (!polling) polling = window.setInterval(pollStatus, POLL_MS);
    } else {
      if (polling) { window.clearInterval(polling); polling = null; }
      if (status === 'error') {
        setStatus(session.message || 'Phiên phát đã kết thúc do lỗi. Hãy kiểm tra trạng thái từng đích và thử lại.', 'danger');
      } else if (session && session.message && session.finished_at && st.failed) {
        setStatus(session.message, 'warning');
      }
    }
  }
  function pollStatus() {
    get('/livestream/status').then(function (d) {
      if (d && d.demo_empty) return;
      if (d && d.ok) applySession(d.session);
      else setStatus('Không lấy được trạng thái phiên phát.', 'warning');
    }).catch(function () { setStatus('Mất kết nối khi cập nhật trạng thái Livestream.', 'warning'); });
  }
  function syncStartButton(active) {
    var start = doc.getElementById('live-start-btn');
    if (start) {
      start.disabled = sessionActive || !!active || st.live || st.stopping ||
        !doc.querySelector('.live-toggle:checked');
    }
  }

  /* ---------------- Robot trợ lý ---------------- */
  function renderChecks(items) {
    var box = doc.getElementById('live-robot-check-list');
    if (!box) return;
    clear(box);
    items.forEach(function (it) {
      var li = el('li', 'mb-1');
      var level = it.ok ? 'ok' : (it.level === 'warn' ? 'warn' : 'fail');
      li.appendChild(el('span', 'live-check-' + level, level === 'ok' ? 'Đạt' : (level === 'warn' ? 'Lưu ý' : 'Chưa đạt')));
      li.appendChild(doc.createTextNode(' · ' + it.label));
      if (!it.ok && it.fix) li.appendChild(el('div', 'text-muted', 'Cách sửa: ' + it.fix));
      box.appendChild(li);
    });
  }
  function browserChecks() {
    var items = [];
    function add(label, ok, fix, level) { items.push({label: label, ok: !!ok, fix: fix, level: ok ? 'ok' : (level || 'fail')}); }
    var md = media();
    add('Trang mở ở chế độ cho phép dùng camera và micro', window.isSecureContext !== false,
      'Mở ứng dụng bằng địa chỉ http://127.0.0.1 hoặc http://localhost trên chính máy này.');
    add('Trình duyệt hỗ trợ camera và micro', !!(md && md.getUserMedia), 'Hãy dùng Chrome hoặc Edge bản mới.');
    if (cameraBlockedByPage()) add('Trang được phép bật camera', false, 'Tải lại trang Livestream (phím F5).', 'warn');
    var mime = pickMime(['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm']);
    var canvas = ensureStage();
    add('Trình duyệt ghi được hình để phát', !!mime && !!(canvas && canvas.captureStream),
      'Hãy dùng Chrome hoặc Edge bản mới (Safari chưa hỗ trợ cách phát này).');
    add('Camera đang bật', !!st.cam, 'Sang mục "Phát trực tiếp", bấm "Bật camera".', st.screen ? 'warn' : 'fail');
    add('Micro đang bật', !!st.mic, 'Bấm "Bật micro" ở mục "Phát trực tiếp" (không bật thì buổi phát không có tiếng nói).', 'warn');
    if (st.mic) add('Micro không bị tắt tiếng', !st.muted, 'Bấm "Bật tiếng micro".', 'warn');
    add('Trình duyệt chia sẻ được màn hình', !!(md && md.getDisplayMedia), 'Không bắt buộc: vẫn phát được bằng camera.', 'warn');
    add('Có hình để phát (camera hoặc màn hình)', !!(st.cam || st.screen), 'Bật camera hoặc chia sẻ màn hình.');
    return items;
  }
  function runRobotCheck() {
    var btn = doc.getElementById('live-robot-check-btn');
    var items = browserChecks();
    robotNote('Robot trợ lý đã kiểm tra trình duyệt: ' + items.filter(function (i) { return !i.ok; }).length + ' mục cần xem.');
    if (demo()) {
      items.push({label: 'Máy chủ phát của ứng dụng', ok: false, level: 'fail', fix: DEMO_MESSAGE});
      renderChecks(items);
      return Promise.resolve();
    }
    if (btn) btn.disabled = true;
    renderChecks(items);
    return post('/livestream/robot/check', {}).then(function (r) {
      if (btn) btn.disabled = false;
      if (r.data && r.data.ok) {
        renderChecks(items.concat(r.data.items || []));
        var bad = items.concat(r.data.items || []).filter(function (i) { return !i.ok && i.level !== 'warn'; });
        setStatus(bad.length ? 'Robot trợ lý thấy còn ' + bad.length + ' mục chưa đạt — xem cách sửa ở mục Robot trợ lý.'
          : 'Robot trợ lý: mọi thứ đã sẵn sàng để phát.', bad.length ? 'warning' : 'success');
        pollStatus();
      } else setStatus((r.data && r.data.message) || 'Robot trợ lý chưa kiểm tra được máy chủ.', 'danger');
    }).catch(function () {
      if (btn) btn.disabled = false;
      setStatus('Không kết nối được máy chủ để kiểm tra.', 'danger');
    });
  }
  function copyText(text) {
    var clip = window.navigator && window.navigator.clipboard;
    if (!clip || !clip.writeText) { setStatus('Không chép tự động được — hãy bôi đen chữ rồi chép tay.', 'warning'); return; }
    clip.writeText(text).then(function () { setStatus('Đã chép vào bộ nhớ tạm.', 'success'); },
      function () { setStatus('Không chép tự động được — hãy bôi đen chữ rồi chép tay.', 'warning'); });
  }
  function applyOutline(outline) {
    var notes = doc.getElementById('live-notes');
    if (!notes) return;
    var text = outline.map(function (line, i) { return (i + 1) + '. ' + line; }).join('\n');
    notes.value = notes.value ? (notes.value.replace(/\s+$/, '') + '\n\n' + text) : text;
    robotNote('Robot trợ lý đã đưa dàn bài ' + outline.length + ' ý vào ô nhắc bài.');
    setStatus('Đã đưa dàn bài vào ô nhắc bài ở mục Phát trực tiếp.', 'success');
  }
  function useBanner(title) {
    var input = doc.getElementById('live-banner-text');
    var on = doc.getElementById('live-banner-on');
    st.bannerText = title.slice(0, 120);
    st.bannerOn = true;
    if (input) input.value = st.bannerText;
    if (on) on.checked = true;
    setStatus('Đã dùng tiêu đề làm dải chữ phía dưới khung hình.', 'success');
  }
  function renderSuggest(data) {
    var box = doc.getElementById('live-robot-suggest-result');
    if (!box) return;
    clear(box);
    var pf = data.platforms || {};
    Object.keys(pf).forEach(function (key) {
      var item = pf[key];
      var card = el('div', 'border rounded p-2 mb-2 live-suggest-card');
      card.appendChild(el('div', 'fw-semibold', item.label || platformLabels[key] || key));
      card.appendChild(el('div', '', 'Tiêu đề: ' + item.title));
      if (item.description) card.appendChild(el('div', 'small mt-1', item.description));
      var tags = (item.hashtags || []).join(' ');
      if (tags) card.appendChild(el('div', 'small text-muted mt-1', tags));
      var bar = el('div', 'd-flex flex-wrap gap-2 mt-2');
      var b1 = el('button', 'btn btn-outline-secondary btn-sm', 'Chép tiêu đề'); b1.type = 'button';
      b1.addEventListener('click', function () { copyText(item.title); });
      var b2 = el('button', 'btn btn-outline-secondary btn-sm', 'Chép mô tả và hashtag'); b2.type = 'button';
      b2.addEventListener('click', function () { copyText((item.description || '') + (tags ? '\n\n' + tags : '')); });
      var b3 = el('button', 'btn btn-outline-secondary btn-sm', 'Dùng làm dải chữ'); b3.type = 'button';
      b3.addEventListener('click', function () { useBanner(item.title); });
      bar.appendChild(b1); bar.appendChild(b2); bar.appendChild(b3);
      card.appendChild(bar);
      box.appendChild(card);
    });
    var outline = data.outline || [];
    if (outline.length) {
      var wrap = el('div', 'border rounded p-2');
      wrap.appendChild(el('div', 'fw-semibold', 'Dàn bài gợi ý'));
      var ol = el('ol', 'small mb-2');
      outline.forEach(function (line) { ol.appendChild(el('li', '', line)); });
      wrap.appendChild(ol);
      var apply = el('button', 'btn btn-outline-primary btn-sm', 'Đưa dàn bài vào ô nhắc bài');
      apply.type = 'button'; apply.id = 'live-robot-outline-apply';
      apply.addEventListener('click', function () { applyOutline(outline); });
      wrap.appendChild(apply);
      box.appendChild(wrap);
    }
  }
  function runSuggest() {
    if (demo() && !bridged('/livestream/robot/suggest')) { setStatus(DEMO_MESSAGE, 'info'); return Promise.resolve(); }
    var topic = ((doc.getElementById('live-robot-topic') || {}).value || '').trim();
    if (topic.length < 3) { setStatus('Hãy nhập chủ đề buổi phát để Robot gợi ý.', 'warning'); return Promise.resolve(); }
    var platforms = Array.prototype.map.call(doc.querySelectorAll('.live-robot-platform:checked'),
      function (b) { return b.value; });
    var btn = doc.getElementById('live-robot-suggest-btn');
    if (btn) btn.disabled = true;
    if (window.AIWait) window.AIWait.show('Robot trợ lý đang soạn gợi ý nội dung.');
    return post('/livestream/robot/suggest', {topic: topic, platforms: platforms}).then(function (r) {
      if (window.AIWait) window.AIWait.hide();
      if (btn) btn.disabled = false;
      if (r.data && r.data.ok) {
        renderSuggest(r.data);
        robotNote('Robot trợ lý đã soạn gợi ý cho ' + Object.keys(r.data.platforms || {}).length + ' nền tảng.');
      } else setStatus((r.data && r.data.message) || 'Robot trợ lý chưa soạn được gợi ý.', 'danger');
    }).catch(function () {
      if (window.AIWait) window.AIWait.hide();
      if (btn) btn.disabled = false;
      setStatus('Không kết nối được máy chủ để nhờ Robot gợi ý.', 'danger');
    });
  }

  /* ---------------- Gắn sự kiện ---------------- */
  var configured = {}, lastScan = null;

  function bind(node, event, fn) {
    if (!node || !node.addEventListener) return;
    node.__liveBound = node.__liveBound || {};
    if (node.__liveBound[event]) return;      // trang được nạp lại bằng AJAX: không gắn hai lần
    node.__liveBound[event] = true;
    node.addEventListener(event, fn);
  }

  function wireDocumentOnce() {
    if (window.__liveDocWired) return;
    window.__liveDocWired = true;
    doc.addEventListener('change', function (ev) {
      var t = ev.target;
      if (!t) return;
      if (t.name === 'live-mode') { setMode(t.value); return; }
      var tg = t.closest ? t.closest('.live-toggle') : null;
      if (tg) {
        var previous = !tg.checked;
        post('/livestream/target/toggle', {id: tg.getAttribute('data-id'), enabled: tg.checked})
          .then(function (r) {
            if (!r.data || !r.data.ok) {
              tg.checked = previous;
              setStatus((r.data && r.data.message) || 'Chưa cập nhật được đích phát.', 'danger');
            }
            syncStartButton(false);
          }).catch(function () {
            tg.checked = previous;
            syncStartButton(false);
            setStatus('Không kết nối được máy chủ để cập nhật đích.', 'danger');
          });
      }
    });
    doc.addEventListener('click', function (ev) {
      var target = ev.target;
      if (!target || !target.closest) return;
      var pick = target.closest('.live-scan-pick');
      if (pick) { pickScan(pick); return; }
      var layout = target.closest('.live-layout');
      if (layout) { setLayout(layout.getAttribute('data-layout') || 'camera'); return; }
      var rm = target.closest('.live-remove');
      if (rm) {
        post('/livestream/target/remove', {id: rm.getAttribute('data-id')}).then(function (r) {
          if (r.data && r.data.ok) {
            renderTargets(r.data.targets); configured = configuredSet(r.data.targets);
            syncModeBlock(configured); syncStartButton(false);
          } else setStatus((r.data && r.data.message) || 'Chưa xóa được đích phát.', 'danger');
        }).catch(function () { setStatus('Không kết nối được máy chủ để xóa đích.', 'danger'); });
      }
    });
    window.addEventListener && window.addEventListener('beforeunload', function (ev) {
      if (!st.live) return;
      ev.preventDefault();
      ev.returnValue = '';
    });
  }

  function init() {
    var add = doc.getElementById('live-add-form');
    configured = {};
    if (add && add.getAttribute) (add.getAttribute('data-configured') || '').split(',').forEach(function (p) {
      if (p) configured[p] = true;
    });
    syncModeBlock(configured);
    bind(add, 'submit', function (ev) {
      ev.preventDefault();
      var body = {
        name: (doc.getElementById('live-name') || {}).value || '',
        platform: (doc.getElementById('live-platform') || {}).value || 'custom',
        rtmp_url: (doc.getElementById('live-url') || {}).value || '',
        stream_key: (doc.getElementById('live-key') || {}).value || ''
      };
      post('/livestream/target/add', body).then(function (r) {
        if (r.data && r.data.ok) {
          renderTargets(r.data.targets); configured = configuredSet(r.data.targets);
          syncModeBlock(configured); setMode('manual'); add.reset(); syncStartButton(false);
          showTab('live-tab-targets');
          setStatus('Đã thêm đích phát.', 'success');
        }
        else setStatus((r.data && r.data.message) || 'Chưa thêm được đích.', 'danger');
      }).catch(function () { setStatus('Không kết nối được máy chủ để thêm đích.', 'danger'); });
    });
    bind(doc.getElementById('live-platform'), 'change', function () {
      syncModeBlock(configured);
      var scanRadio = doc.getElementById('live-mode-scan');
      if (scanRadio && scanRadio.checked && lastScan) renderScan(lastScan, configured);
    });
    var scanBtn = doc.getElementById('live-scan-btn');
    bind(scanBtn, 'click', function () {
      scanBtn.disabled = true;
      /* Quét mất hàng chục giây: khoá trang + lớp phủ tiến trình (static/js/ai_wait.js);
         lớp phủ gỡ ở cả hai đường then + catch. Bản demo không có máy chủ nên khỏi vẽ. */
      if (!demo() && window.AIWait) window.AIWait.show('Đang quét trong các trình duyệt trên máy.');
      post('/livestream/scan-browsers', {}).then(function (r) {
        if (window.AIWait) window.AIWait.hide();
        scanBtn.disabled = false;
        if (r.data && r.data.ok) { lastScan = r.data.scan; renderScan(lastScan, configured); }
        else setStatus((r.data && r.data.message) || 'Chưa quét được trình duyệt.', 'danger');
      }).catch(function () {
        if (window.AIWait) window.AIWait.hide();
        scanBtn.disabled = false;
        setStatus('Không kết nối được máy chủ để quét trình duyệt.', 'danger');
      });
    });
    bind(doc.getElementById('live-start-form'), 'submit', function (ev) {
      ev.preventDefault();
      startLive();
    });
    bind(doc.getElementById('live-stop-btn'), 'click', function () { stopLive(); });
    bind(doc.getElementById('live-cam-btn'), 'click', function () { if (st.cam) stopCamera(); else startCamera(); });
    bind(doc.getElementById('live-mic-btn'), 'click', function () { if (st.mic) stopMic(); else startMic(); });
    bind(doc.getElementById('live-screen-btn'), 'click', function () { if (st.screen) stopScreen(); else startScreen(); });
    bind(doc.getElementById('live-mute-btn'), 'click', function () {
      st.muted = !st.muted;
      if (st.micGain) st.micGain.gain.value = st.muted ? 0 : 1;
      syncDeviceButtons();
      robotNote(st.muted ? 'Đã tắt tiếng micro.' : 'Đã bật lại tiếng micro.');
    });
    bind(doc.getElementById('live-cam-select'), 'change', function () { if (st.cam) startCamera(); });
    bind(doc.getElementById('live-mic-select'), 'change', function () { if (st.mic) startMic(); });
    var bannerText = doc.getElementById('live-banner-text');
    var bannerOn = doc.getElementById('live-banner-on');
    if (bannerText) st.bannerText = bannerText.value || st.bannerText;
    if (bannerOn) st.bannerOn = !!bannerOn.checked || st.bannerOn;
    bind(bannerText, 'input', function () { st.bannerText = bannerText.value.slice(0, 120); });
    bind(bannerOn, 'change', function () { st.bannerOn = !!bannerOn.checked; });
    var notes = doc.getElementById('live-notes');
    function notesSize(step) {
      if (!notes) return;
      var now = parseFloat(notes.style.fontSize) || 1.1;
      notes.style.fontSize = Math.max(0.8, Math.min(2.4, now + step)).toFixed(1) + 'rem';
    }
    bind(doc.getElementById('live-notes-smaller'), 'click', function () { notesSize(-0.2); });
    bind(doc.getElementById('live-notes-bigger'), 'click', function () { notesSize(0.2); });
    bind(doc.getElementById('live-robot-check-btn'), 'click', function () { runRobotCheck(); });
    bind(doc.getElementById('live-robot-suggest-btn'), 'click', function () { runSuggest(); });
    if (doc.getElementById('live-canvas')) { ensureStage(); startTicker(); listDevices(); }
    setLayout(st.layout);
    syncDeviceButtons();
    renderRobotLog();
    if (demo()) setStatus(DEMO_MESSAGE, 'info');
    pollStatus();
  }

  window.__liveApp = {init: init};
  wireDocumentOnce();
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
