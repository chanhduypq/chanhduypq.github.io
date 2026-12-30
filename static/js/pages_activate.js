/* Kích hoạt tài khoản trên BẢN DEMO TĨNH (GitHub Pages) — yêu cầu 14-12.

Trên máy đã cài, `/kich-hoat` là một route Flask: server đổi trạng thái trong bảng `users` rồi tự
đặt cookie cho thiết bị vừa bấm. Trang tĩnh không có server nào chạy hộ, nên chính trình duyệt vừa
bấm link phải làm ba việc: đọc mã khỏi `?kich-hoat=`, hỏi Worker (nơi thật sự giữ tài khoản
trong KV) đây là tài khoản nào rồi để chủ hộp thư xác nhận, và xoá mã khỏi thanh địa chỉ khi xong.

Chỉ chạy khi `window.DEMO_STATIC_AUTH` bật. Ứng dụng trên máy có Flask lo chuyện này rồi; để JS xen
vào là hai nơi cùng mở một cửa.
*/
(function (global) {
  'use strict';

  var CODE_PARAM = 'kich-hoat';
  // Phải trùng khoá mà `auth_modal.js` dùng; test node đối chiếu hai chỗ này.
  var SESSION_KEY = 'softmath.auth';
  var TEXT = {
    busy: 'Đang kiểm tra link kích hoạt…',
    verified: 'Tài khoản đã kích hoạt. Trang đang mở lại…',
    other: 'Tài khoản đã kích hoạt. Máy này vẫn đang dùng tài khoản khác; muốn đổi thì đăng xuất rồi đăng nhập.',
    app: 'Tài khoản đã kích hoạt. Hãy quay lại máy vừa đăng ký, ứng dụng sẽ tự vào.',
    already: 'Tài khoản này đã kích hoạt rồi. Anh/chị đăng nhập bình thường được.',
    dropped: 'Đã huỷ lượt đăng ký đó. Không ai dùng được email của anh/chị để vào hệ thống.',
    expired: 'Link kích hoạt này đã hết hạn. Hãy gửi lại link mới ở dưới.',
    bad: 'Link kích hoạt này không dùng được (sai, hoặc bị cắt mất một đoạn). Vừa nhận thư thì chờ một phút rồi thử lại.',
    offline: 'Không nối được máy chủ. Hãy thử lại sau ít phút.'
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
    line.setAttribute('role', 'status');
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
    if (api && api.write) return api.write(value) !== false;
    try {
      if (!global.localStorage) return false;
      global.localStorage.setItem(SESSION_KEY, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;                                  // chế độ ẩn danh: vào được lúc này, mất khi F5
    }
  }

  function ask(code, action) {
    var body = { token: code };
    if (action) body.viec = action;
    return global.fetch(bridgeBase() + '/api/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return {}; });
    });
  }

  function clearActions(box) {
    var old = box.querySelector('[data-pages-activate-actions]');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var row = global.document.createElement('div');
    row.className = 'mt-2';
    row.setAttribute('data-pages-activate-actions', '1');
    box.appendChild(row);
    return row;
  }

  function action(row, label, kind, fn) {
    var button = global.document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-sm me-2 mb-2 ' + kind;
    button.textContent = label;
    button.addEventListener('click', fn);
    row.appendChild(button);
    return button;
  }

  function signedInHere() {
    var held = global.authStatic && global.authStatic.read ? global.authStatic.read() : null;
    return Boolean(held && held.token);
  }

  /** Link hỏng hay hết hạn: có ngay chỗ thử lại và chỗ xin link mới. */
  function offerResend(box, code) {
    var row = clearActions(box);
    action(row, 'Thử lại', 'btn-outline-primary', function () { run(code); });
    var email = global.document.createElement('input');
    email.type = 'text';
    email.className = 'form-control mb-2';
    email.setAttribute('placeholder', 'Email đã đăng ký');
    email.setAttribute('aria-label', 'Email đã đăng ký');
    row.appendChild(email);
    action(row, 'Gửi lại mã', 'btn-primary', function () {
      if (!String(email.value || '').trim()) { email.focus(); return; }
      global.fetch(bridgeBase() + '/api/activate-resend', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.value })
      }).then(function (res) { return res.json(); }).then(function (d) {
        note(box, 'resent', (d && d.detail) || TEXT.offline);
      }).catch(function () { note(box, 'offline', TEXT.offline); });
    });
  }

  /** Mở link chưa phải là kích hoạt: người lạ có thể đã đăng ký bằng email này rồi chờ người ta bấm hộ. */
  function offerChoice(box, code, d) {
    var user = d.user || {};
    note(box, 'ready', 'Có người vừa đăng ký tài khoản bằng email ' + (user.email || 'này') +
      (user.name ? ', với họ tên ' + user.name : '') + '. Chỉ bấm "Đúng là tôi" khi chính anh/chị (hoặc con) vừa đăng ký.');
    var row = clearActions(box);
    var yes = action(row, 'Đúng là tôi, kích hoạt', 'btn-primary', function () { finish(box, code, 'dong_y'); });
    action(row, 'Không phải tôi', 'btn-outline-danger', function () { finish(box, code, 'khong'); });
    if (yes.focus) yes.focus();
  }

  function finish(box, code, answer) {
    clearActions(box);
    note(box, 'busy', TEXT.busy);
    return ask(code, answer).then(function (d) { show(box, code, d); return d; })
      .catch(function () { note(box, 'offline', TEXT.offline); offerResend(box, code); });
  }

  function show(box, code, d) {
    var status = (d && d.status) || 'unknown';
    if (status === 'ready') return offerChoice(box, code, d);
    if (status === 'verified') {
      stripCode();
      if (d.app) return note(box, 'done', TEXT.app);
      if (signedInHere()) return note(box, 'done', TEXT.other);
      if (!writeSession(d)) return note(box, 'done', TEXT.already);
      note(box, 'done', TEXT.verified);
      global.setTimeout(function () { global.location.reload(); }, 900);
      return;
    }
    if (status === 'already' || status === 'dropped') { stripCode(); return note(box, 'done', (d && d.detail) || TEXT[status]); }
    // Ưu tiên chữ của máy chủ; JS chỉ nói hộ khi máy chủ im lặng.
    if (status === 'offline' || status === 'none') note(box, 'offline', (d && d.detail) || TEXT.offline);
    else note(box, status === 'expired' ? 'expired' : 'bad', (d && d.detail) || TEXT[status === 'expired' ? 'expired' : 'bad']);
    offerResend(box, code);
  }

  function run(code) {
    var box = panel('busy', TEXT.busy);
    return ask(code, 'xem').then(function (d) { show(box, code, d); return d; }).catch(function () {
      note(box, 'offline', TEXT.offline);
      offerResend(box, code);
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
    run(code);                             // mã ở lại trên địa chỉ tới khi xong: rớt mạng thì tải lại là thử tiếp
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
