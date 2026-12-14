/* Kích hoạt tài khoản trên BẢN DEMO TĨNH (GitHub Pages) — yêu cầu 14-12.

Trên máy đã cài, `/kich-hoat` là một route Flask: server đổi trạng thái trong bảng `users` rồi tự
đặt cookie cho thiết bị vừa bấm. Trang tĩnh không có server nào chạy hộ, nên chính trình duyệt vừa
bấm link phải làm ba việc: đọc mã khỏi `?kich-hoat=`, báo cho Worker (nơi thật sự giữ tài khoản
trong KV), rồi xoá mã khỏi thanh địa chỉ — để lại mã trên URL là đưa chìa còn hiệu lực cho bất kỳ
ai em gửi đường link đó.

Chỉ chạy khi `window.DEMO_STATIC_AUTH` bật. Ứng dụng trên máy có Flask lo chuyện này rồi; để JS xen
vào là hai nơi cùng mở một cửa.
*/
(function (global) {
  'use strict';

  var CODE_PARAM = 'kich-hoat';
  // Phải trùng khoá mà `auth_modal.js` dùng; test node đối chiếu hai chỗ này.
  var SESSION_KEY = 'softmath.auth';
  var TEXT = {
    busy: 'Đang mở tài khoản của em…',
    verified: 'Tài khoản đã kích hoạt. Trang đang mở đúng chỗ em đang làm…',
    already: 'Tài khoản này đã mở rồi. Trang đang đưa em vào…',
    expired: 'Link kích hoạt này đã hết hạn hoặc đã dùng rồi. Em về trang đăng ký bấm "Gửi lại mã" nhé.',
    bad: 'Không nhận ra link kích hoạt này. Em mở lại đường link trong email giúp anh/chị.',
    offline: 'Không nối được máy chủ. Em thử lại sau ít phút nhé.'
  };

  function bridgeBase() {
    if (!global.DEMO_STATIC_AUTH) return '';
    return String(global.DEMO_AI_PROXY_URL || '').replace(/\/+$/, '');
  }

  function codeFrom(search) {
    var m = new RegExp('[?&]' + CODE_PARAM + '=([^&#]{1,300})').exec(String(search || ''));
    if (!m) return '';
    try {
      return decodeURIComponent(m[1]);
    } catch (e) {
      return m[1];                                   // mã URL-không-hợp-lệ: để Worker trả "link sai"
    }
  }

  /** Đường dẫn hiện tại nhưng đã cắt riêng tham số kích hoạt, giữ nguyên các tham số khác. */
  function searchWithout(search) {
    var kept = [];
    String(search || '').replace(/^\?/, '').split('&').forEach(function (pair) {
      if (!pair) return;
      if (pair.split('=')[0] === CODE_PARAM) return;
      kept.push(pair);
    });
    return kept.length ? '?' + kept.join('&') : '';
  }

  function stripCode() {
    var loc = global.location;
    if (!global.history || !global.history.replaceState) return;
    if (!codeFrom(loc.search)) return;
    try {
      global.history.replaceState(null, '', loc.pathname + searchWithout(loc.search) + (loc.hash || ''));
    } catch (e) { /* trình duyệt chặn replaceState (file://): mã vẫn chỉ dùng một lần ở Worker */ }
  }

  function panel(state, text) {
    var box = global.document.createElement('div');
    box.setAttribute('data-pages-activate', state);
    box.className = 'card card-body mb-3';
    box.style.maxWidth = '460px';
    box.style.margin = '16px auto';
    var title = global.document.createElement('h5');
    title.className = 'mb-2';
    title.textContent = 'Kích hoạt tài khoản';
    var line = global.document.createElement('p');
    line.className = 'mb-0';
    line.setAttribute('data-pages-activate-note', '');
    line.textContent = text;
    box.appendChild(title);
    box.appendChild(line);
    var host = global.document.querySelector('main') || global.document.body;
    if (!host) return box;
    var old = global.document.querySelector('[data-pages-activate]');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    host.insertBefore(box, host.firstChild);
    return box;
  }

  function note(box, state, text) {
    box.setAttribute('data-pages-activate', state);
    var line = box.querySelector('[data-pages-activate-note]');
    if (line) line.textContent = text;
  }

  /**
   * Nạp phiên cho trình duyệt vừa bấm. Ưu tiên hàm ghi của `auth_modal.js` để hai chỗ chỉ có MỘT
   * cách dựng object phiên; thiếu tệp đó (trang chưa tải xong) thì tự ghi bằng cùng một khoá.
   */
  function writeSession(data) {
    var value = {
      token: (data && data.token) || '',
      email: (data && data.user && data.user.email) || (data && data.email) || '',
      name: (data && data.user && data.user.name) || ''
    };
    if (!value.token) return false;
    var api = global.authStatic;
    if (api && api.write) {
      api.write(value);
      return true;
    }
    try {
      if (!global.localStorage) return false;
      global.localStorage.setItem(SESSION_KEY, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;                                  // chế độ ẩn danh: vào được lúc này, mất khi F5
    }
  }

  function run(code) {
    var box = panel('busy', TEXT.busy);
    return global.fetch(bridgeBase() + '/api/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: code })
    }).then(function (res) {
      return res.json().catch(function () { return {}; });
    }).then(function (d) {
      var status = (d && d.status) || 'unknown';
      if (status === 'verified' || status === 'already') {
        writeSession(d);
        note(box, 'done', status === 'already' ? TEXT.already : TEXT.verified);
        global.setTimeout(function () { global.location.reload(); }, 900);
        return d;
      }
      // Ưu tiên chữ của máy chủ: Worker đã một lần chép nguyên văn lời của Flask, còn JS chỉ
      // nói hộ khi máy chủ im lặng (lỗi mạng, bản demo chưa dựng lời).
      if (status === 'expired') note(box, 'expired', (d && d.detail) || TEXT.expired);
      else if (status === 'none') note(box, 'offline', (d && d.detail) || TEXT.offline);
      else note(box, 'bad', (d && d.detail) || TEXT.bad);
      return d;
    }).catch(function () {
      note(box, 'offline', TEXT.offline);
    });
  }

  var started = false;

  function boot() {
    if (started) return;
    if (!global.document) return;
    var code = codeFrom(global.location.search);
    if (!code) return;
    if (!bridgeBase()) return;             // bản cài: Flask đã xử lý, đừng mở cửa hai lần
    started = true;
    stripCode();
    run(code);
  }

  if (global.document && global.document.readyState === 'loading') {
    global.document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  /* Luật bóc ra cho test chạy bằng node: nhận dạng mã, cắt URL, dựng thẻ, nạp phiên — tất cả
     chạy trên DOM giả chứ không cần trình duyệt. */
  global.pagesActivation = {
    codeParam: CODE_PARAM, sessionKey: SESSION_KEY, text: TEXT,
    codeFrom: codeFrom, base: bridgeBase, strip: searchWithout,
    panel: panel, boot: boot, run: run, writeSession: writeSession,
    isStarted: function () { return started; }, reset: function () { started = false; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
