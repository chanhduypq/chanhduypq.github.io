/* Nhận diện máy khách: mã bí mật của máy + dấu vết trình duyệt, gửi lên một lần rồi thôi.
 *
 * Vì sao phải giữ CẢ HAI thứ:
 *   - `device_secret` (UUID tự sinh) sống trong localStorage VÀ IndexedDB. IndexedDB là chỗ duy
 *     nhất còn lại sau khi khách xoá cookie/localStorage — thiếu nó thì mỗi lần khách dọn dữ liệu
 *     trang là admin thấy một người lạ hoàn toàn mới.
 *   - Dấu vết (canvas + WebGL + font + màn hình + múi giờ + số lõi + RAM) là cách nhận ra máy khi
 *     khách vào bằng trình duyệt khác, hoặc khi cả hai kho lưu trữ đều bị xoá.
 * Hai thứ bổ khuyết cho nhau, không thừa cái nào.
 *
 * Vì sao trang KHÔNG đọc cookie: cookie bị Safari chặn mặt định (ITP) và không sống qua chế độ ẩn
 * danh; localStorage + IndexedDB thì có, và cả hai đều nằm trong cùng tên miền của trang.
 *
 * Không có gì ở đây được phép chặn trang: mọi lỗi đều nuốt im lặng và trả dấu rỗng, vì chức năng
 * học tập quan trọng hơn việc admin biết khách là ai.
 */
(function () {
  'use strict';

  var SECRET_KEY = 'sm_device_secret';
  var FP_KEY = 'sm_fp_cache';
  var DB_NAME = 'softmath';
  var DB_STORE = 'identity';
  var SHAPE_VERSION = 'browser/v1';

  /* SHA-256 -> hex. crypto.subtle chỉ chạy trong ngữ cảnh an toàn (https hoặc 127.0.0.1);
   * trang demo trên GitHub Pages là https nên đủ, còn máy khách http LAN thì mất dấu canvas —
   * đúng lúc đó vẫn còn device_secret nên hồ sơ không biến mất hẳn. */
  function sha256(text) {
    if (!(window.crypto && window.crypto.subtle && window.TextEncoder)) {
      return Promise.resolve('');
    }
    return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function (buf) {
      var view = new Uint8Array(buf), out = '', i;
      for (i = 0; i < view.length; i++) { out += (view[i] + 0x100).toString(16).slice(1); }
      return out;
    }).catch(function () { return ''; });
  }

  function uuid() {
    if (window.crypto && window.crypto.randomUUID) { return window.crypto.randomUUID(); }
    var bytes = new Uint8Array(16), i;
    if (window.crypto && window.crypto.getRandomValues) { window.crypto.getRandomValues(bytes); }
    else { for (i = 0; i < 16; i++) { bytes[i] = Math.floor(Math.random() * 256); } }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    var hex = '';
    for (i = 0; i < 16; i++) { hex += (bytes[i] + 0x100).toString(16).slice(1); }
    return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' +
      hex.slice(16, 20) + '-' + hex.slice(20);
  }

  /* IndexedDB bằng tay, không thư viện: trình duyệt riêng tư có thể từ chối mở, phải sống sót. */
  function idb(mode, write) {
    return new Promise(function (resolve) {
      var req;
      try { req = indexedDB.open(DB_NAME, 1); } catch (e) { return resolve(null); }
      req.onupgradeneeded = function () {
        try { if (!req.result.objectStoreNames.contains(DB_STORE)) { req.result.createObjectStore(DB_STORE); } }
        catch (e) { /* bản Safari cũ từ chối tạo store */ }
      };
      req.onsuccess = function () {
        var db = req.result, store, get;
        try {
          store = db.transaction(DB_STORE, mode).objectStore(DB_STORE);
          get = write ? store.put(write, SECRET_KEY) : store.get(SECRET_KEY);
        } catch (e) { return resolve(null); }
        get.onsuccess = function () { resolve(get.result || null); };
        get.onerror = function () { resolve(null); };
      };
      req.onerror = function () { resolve(null); };
      req.onblocked = function () { resolve(null); };
    });
  }

  function secret() {
    var stored = '';
    try { stored = window.localStorage.getItem(SECRET_KEY) || ''; } catch (e) { stored = ''; }
    if (stored && !/^[0-9a-f-]{36}$/.test(stored)) { stored = ''; }
    return idb('readwrite', stored ? null : (stored = uuid())).then(function (kept) {
      if (kept && /^[0-9a-f-]{36}$/.test(kept)) { stored = kept; }
      try { if (window.localStorage.getItem(SECRET_KEY) !== stored) { window.localStorage.setItem(SECRET_KEY, stored); } }
      catch (e) { /* chế độ ẩn danh: vẫn còn bản IndexedDB */ }
      return stored;
    });
  }

  function canvasDigest() {
    try {
      var c = document.createElement('canvas');
      c.width = 240; c.height = 60;
      var g = c.getContext('2d');
      if (!g) { return ''; }
      g.textBaseline = 'alphabetic';
      g.fillStyle = '#f60'; g.fillRect(125, 1, 62, 20);
      g.fillStyle = '#069'; g.font = '11pt no-such-font-àéîọư';
      g.fillText('Cwm fjordbank glyphs vext quiz 🔤 ∑ π', 2, 15);
      g.fillStyle = 'rgba(102, 204, 0, 0.7)'; g.font = '18pt Arial';
      g.fillText('∑ π ậ ư ọ', 4, 45);
      return c.toDataURL();
    } catch (e) { return ''; }
  }

  function webglInfo() {
    try {
      var c = document.createElement('canvas');
      var gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (!gl) { return ''; }
      var ext = gl.getExtension('WEBGL_debug_renderer_info');
      var renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
      var vendor = ext ? String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)) : '';
      return (vendor + '|' + renderer + '|' + gl.getParameter(gl.MAX_TEXTURE_SIZE)).slice(0, 120);
    } catch (e) { return ''; }
  }

  /* Đếm font bằng cách so bề rộng chữ: font có thật sẽ vẽ rộng khác bộ font mặc định. Chỉ lấy
   * danh sách TÊN có khác biệt, không đo tới hàng trăm font — trang phải xong trong vài chục ms. */
  function fontList() {
    try {
      var g = document.createElement('canvas').getContext('2d');
      if (!g) { return ''; }
      var probe = 'mmmmmmmmmmlli', size = '72px', bases = ['monospace', 'serif', 'sans-serif'], out = [];
      ['Arial', 'Arial Black', 'Arial Narrow', 'Calibri', 'Cambria', 'Candara', 'Consolas',
       'Constantia', 'Corbel', 'Courier New', 'Georgia', 'Impact', 'Lucida Console',
       'Microsoft Sans Serif', 'MS Serif', 'Palatino Linotype', 'Segoe UI', 'Tahoma',
       'Times', 'Times New Roman', 'Trebuchet MS', 'Verdana',
       'Béfora', 'Sabon Next LT'].forEach(function (name) {
        var widths = bases.map(function (base) {
          g.font = size + ' "' + name + '",' + base;
          return Math.round(g.measureText(probe).width * 100);
        });
        // font giả sẽ rơi về base nên ba số gần nhau; font thật khác hẳn ít nhất một base
        if (new Set(widths).size > 1) { out.push(name); }
      });
      return out.join(',').slice(0, 4000);
    } catch (e) { return ''; }
  }

  function shape() {
    var tz = '';
    try { tz = (Intl.DateTimeFormat().resolvedOptions().timeZone || '').slice(0, 64); } catch (e) {}
    var depth = '';
    try { depth = String(screen.colorDepth || ''); } catch (e) {}
    return {
      ua: String(navigator.userAgent || '').slice(0, 200),
      screen: screen.width + 'x' + screen.height + 'x' + depth,
      viewport: window.innerWidth + 'x' + window.innerHeight,
      timezone: tz,
      language: String(navigator.language || '').slice(0, 20),
      platform: String(navigator.platform || '').slice(0, 40),
      cores: navigator.hardwareConcurrency || null,
      memory_gb: navigator.deviceMemory ? Math.round(Number(navigator.deviceMemory)) : null,
      touch_points: navigator.maxTouchPoints || 0,
      webgl: webglInfo(),
      fonts: fontList()
    };
  }

  function collect() {
    var base = shape();
    return sha256(canvasDigest()).then(function (digest) {
      base.canvas = digest || '';
      try { window.sessionStorage.setItem(FP_KEY, JSON.stringify({ c: base.canvas })); } catch (e) {}
      return base;
    });
  }

  function send(url, body) {
    try {
      if (navigator.sendBeacon) {
        var blob = new Blob([JSON.stringify(body)], { type: 'application/json' });
        if (navigator.sendBeacon(url, blob)) { return; }
      }
    } catch (e) { /* sendBeacon từ chối Blob lớn -> rơi xuống fetch */ }
    try {
      fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
                   body: JSON.stringify(body), keepalive: true, mode: 'no-cors' });
    } catch (e) { /* không có mạng: bỏ, lượt sau gửi lại */ }
  }

  var inflight = null;

  /* --- Mã người dùng cho bản demo (không cần hộp thoại, không cần máy chủ) ---------
   * Trang tĩnh GitHub Pages không có máy chủ để tra tài khoản, nên người hỏi đáp được nhận diện
   * bằng đúng DẤU TRÌNH DUYỆT của mình. Vì sao phải TẤT ĐỊNH và vì sao tự cất vào
   * localStorage:
   *   - tất định → cùng một máy, mở lại bao nhiêu lần vẫn ra một mã, admin biết hai lượt
   *     hỏi là một người (mã ngẫu nhiên mỗi lần tải trang thì vô nghĩa);
   *   - cất xuống đĩa → máy đổi giờ hệ thống hay cài thêm font không kéo theo người mới.
   * Chỉ dùng phần DẤU rẻ (không vẽ canvas, không đo font): mã này không cần chính xác như
   * dấu máy thật, nó chỉ cần ĐỦ KHÁC giữa hai trình duyệt và chạy xong trong một vòng lặp. */
  var USER_KEY = 'sm_demo_user';
  var USER_RE = /^u-[0-9a-z]{16}$/;
  var USER_ALPHABET = '0123456789abcdefghjkmnprstuvwxyz';   // base32 bỏ i/l/o/q cho dễ đọc lại

  function fnv1a(text, seed) {
    var hash = seed >>> 0;
    for (var i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
  }

  /* Hai vòng FNV với hai hạt giống rồi xen lẫn: 64 bit đủ để hai máy khác cấu hình thật
   * hiếm khi đụng nhau, mà không phải chờ SHA-256 (crypto.subtle chỉ có trên https). */
  function userDigest(text) {
    var a = fnv1a(text, 0x811c9dc5);
    var b = fnv1a(text + '|sm', 0x9e3779b9);
    var out = '';
    for (var i = 0; i < 16; i++) {
      var word = (i % 2) ? b : a;
      out += USER_ALPHABET.charAt(word % 32);
      word = Math.imul(word, 0x01000193) >>> 0;
      if (i % 2) { b = word; } else { a = word; }
    }
    return out;
  }

  function userSeed() {
    var tz = '';
    try { tz = (Intl.DateTimeFormat().resolvedOptions().timeZone || '').slice(0, 64); } catch (e) {}
    var depth = '';
    try { depth = String(screen.colorDepth || ''); } catch (e) {}
    return [
      String(navigator.userAgent || '').slice(0, 200),
      screen.width + 'x' + screen.height + 'x' + depth,
      tz,
      String(navigator.language || '').slice(0, 20),
      String(navigator.platform || '').slice(0, 40),
      String(navigator.hardwareConcurrency || ''),
      String(navigator.deviceMemory || ''),
      String(navigator.maxTouchPoints || '')
    ].join('|');
  }

  function userId() {
    var stored = '';
    try { stored = String(window.localStorage.getItem(USER_KEY) || ''); } catch (e) { stored = ''; }
    if (USER_RE.test(stored)) { return stored; }
    var made = 'u-' + userDigest(userSeed());
    try { window.localStorage.setItem(USER_KEY, made); } catch (e) { /* chế độ ẩn danh: dùng tạm */ }
    return made;
  }

  function beacon(extra) {
    if (inflight) { return inflight; }
    inflight = secret().then(function (id) {
      return collect().then(function (fp) {
        fp.secret = id;
        var url = (window.IDENTITY_URL || (window.location.hostname === '127.0.0.1' ||
          window.location.hostname === 'localhost' ? '/identity/beacon' : ''));
        var payload = { fp: fp, channel: window.IDENTITY_CHANNEL || 'demo' };
        if (extra) { Object.keys(extra).forEach(function (k) { payload[k] = extra[k]; }); }
        if (url) { send(url, payload); }
        window.SM_FP = JSON.parse(JSON.stringify(fp));
        return payload;
      });
    }).catch(function () { return null; });
    return inflight;
  }

  window.SoftMathIdentity = {
    beacon: beacon,
    secret: function () { return secret(); },
    fingerprint: function () { return collect(); },
    /* Trang demo gọi cái này trước việc cần tới mô hình AI hay ghi dữ liệu: trả về Promiseresolved
     * với {name, phone, email, skipped} — phần hộp thoại do `identity_gate.js` vẽ. */
    sha256: sha256,
    uuid: uuid,
    userId: userId,
    version: SHAPE_VERSION
  };
})();
