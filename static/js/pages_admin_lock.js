/* pages_admin_lock.js — `/ad-tcd` trên bản tĩnh Pages, nói chuyện với Worker (18-12).

   Trang `ad-tcd.html` do `tools/export_static_site.py` DỰNG CHỨ KHÔNG RENDER: bản Flask của nó có
   Flask session + tệp `instance/admin_lock.json` + SMTP, ba thứ Pages không có, nên mọi trạng thái
   phải xin qua `/api/ad-tcd/*` trong `workers/ai-proxy/worker.js`.

   Ba chỗ phải khớp nhau, lệch một chỗ là luồng chết im lặng:
     1. tên đường dẫn + khuôn đáp án của Worker (`handleAdminLock`);
     2. chữ hiển thị — lấy từ `detail` trong đáp án, Worker chép nguyên văn `NOTICES` ở
        `routes/admin_lock.py`, tệp này KHÔNG tự viết câu nào khác;
     3. `tests/test_pages_admin_lock.py` — nạp tệp này vào Node với DOM giả, soi đúng chuỗi lời gọi.

   Luật giữ từ bản máy: MỞ TRANG là mail tự đi (không có bước "xin mã"); một thiết bị một lúc, máy
   sau đá máy trước; mã 6 số chỉ gõ vào ô, KHÔNG bao giờ in ra trang; ấn "Đóng bảng" thì lần tải
   trang kế tiếp không được tự gởi nữa.

   Vì sao cất token vào localStorage chứ không cookie: Worker là origin khác (`*.workers.dev`) nên
   cookie do nó đặt sẽ bị chặn mất theo luật same-site, còn `Authorization: Bearer` thì chạy suốt và
   khớp đúng cách `static/js/auth_modal.js` đang dùng cho tài khoản demo.

   Chống "giật chữ" (yêu cầu 3, 18-12): khung trang — tiêu đề, đoạn dẫn, bảng trạng thái, ô nhập —
   nằm sẵn trong HTML với chỗ trống đã định chiều. Tệp này chỉ ĐỔ CHỮ vào chỗ trống và BẬT/TẮT khối
   đã có, không dựng thêm thẻ nào, nên không có chuyện nội dung nhảy vị trí sau khi JS chạy xong. */
(function () {
  'use strict';

  var PROXY = String(window.DEMO_AI_PROXY_URL || '').replace(/\/+$/, '');
  var root = document.getElementById('al-root');
  if (!root || !PROXY) return;              // Không phải trang khoá, hoặc chưa nối cầu nối.

  var TOKEN_KEY = 'admin_lock_token';       // ~ cookie SESSION_KEY của bản máy
  var PANEL_KEY = 'admin_lock_panel';       // ~ cookie PANEL_COOKIE_KEY
  var SKIP_KEY = 'admin_lock_skip';         // ~ cookie SKIP_COOKIE_KEY
  var OTP_RE = /^[0-9]{6}$/;

  function read(key) {
    try {
      return String(localStorage.getItem(key) || '');
    } catch (_) {
      return '';
    }
  }

  function save(key, value) {
    try {
      if (value) localStorage.setItem(key, String(value));
      else localStorage.removeItem(key);
    } catch (_) {
      // Trình duyệt chặn bộ nhớ (chế độ ẩn danh): trang vẫn chạy, chỉ mất phiên lúc tải lại.
    }
  }

  function el(id) {
    return document.getElementById(id);
  }

  function text(id, value) {
    var node = el(id);
    if (node) node.textContent = String(value == null ? '' : value);
  }

  function show(id, on) {
    var node = el(id);
    if (node) node.hidden = !on;
  }

  /** Giờ theo múi máy khách, cùng khuôn `dd/mm/YYYY HH:MM:SS` mà `utils.fmt_time` in ra. */
  function hhmmss(epochSeconds) {
    var n = Number(epochSeconds || 0);
    if (!n) return '';
    var d = new Date(n * 1000);
    function p(x) { return (x < 10 ? '0' : '') + x; }
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' '
      + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }

  function deviceLabel() {
    return String(navigator.userAgent || '').slice(0, 120);
  }

  function api(path, body, token) {
    var headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    return fetch(PROXY + path, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(body || {}),
    }).then(function (res) {
      return res.json().catch(function () { return {}; });
    }, function () {
      return { ok: false, code: 'mailfail', detail: '' };
    });
  }

  function notice(detail, kind) {
    var box = el('al-notice');
    if (!box) return;
    box.className = 'alert py-2 small al-slot ' + (kind === 'ok' ? 'alert-success' : 'alert-info');
    box.textContent = String(detail || '');
    box.setAttribute('role', 'status');
    show('al-notice', !!detail);
  }

  /** Vỏ trang quản trị do bộ xuất trang tĩnh in sẵn trong HTML; rỗng là bản xuất chưa dựng vỏ nào. */
  function hasShellLinks() {
    var ul = el('al-adminlist');
    return !!(ul && ul.children && ul.children.length);
  }

  /** Vẽ lại toàn trang từ ĐÚNG những ô có sẵn trong HTML — không chèn thẻ mới. */
  function paint(st) {
    var state = st || {};
    text('al-armed', (state.lockOn === undefined ? last.lockOn : state.lockOn)
      ? 'Đang bật' : 'Chưa bật');
    text('al-mail', state.masked_mail || '—');
    text('al-smtp', state.mail_ready ? 'sẵn sàng' : 'chưa cấu hình SMTP');
    if (state.session_live) {
      text('al-session-label', state.this_device ? 'Thiết bị này' : 'Thiết bị đang giữ quyền');
      text('al-session', 'hoạt động cuối ' + (hhmmss(state.session_since) || 'chưa rõ')
        + ' · hết hạn ' + (hhmmss(state.session_expires) || '—'));
      text('al-device', state.session_device || '');
    }
    show('al-row-session', !!state.session_live);
    show('al-row-device', !!(state.session_live && state.session_device));
    show('al-row-nosession', !state.session_live);
    show('al-logout', !!state.this_device);
    show('al-adminlinks', !!state.session_live && hasShellLinks());
    // Khong co phien thi PHAI con loi xin ma: `armed` cua Worker chi "co ma dang cho" (het 5 phut
     // hoặc sau khi Dong bang thi no = 0), nen neu lay no lam dieu kien an nut thi khach dung trang
     // trang khong lam duoc gi nua. Modal van chi mo khi that su co ma cho.
    show('al-getcode', !state.session_live && (!!state.waiting || !state.armed));
    show('al-modal', !!state.modal);
    if (state.modal_note) text('al-modal-note', state.modal_note);
  }

  var last = {};

  function draw(code, detail) {
    last = Object.assign({}, last, { code: code || '', detail: detail || '' });
    var ok = code === 'otp' || code === 'taken' || code === 'out';
    if (detail) {
      notice(detail, ok ? 'ok' : 'info');
    } else {
      show('al-notice', false);
    }
  }

  /**
   * Một lượt đọc trạng thái: `signed_in` từ Worker quyết định máy này đang giữ quyền hay không.
   * `autoMail` bật đúng một lần lúc mở trang, và TẮT khi khách đã bấm Đóng bảng — thiếu điều kiện
   * thứ hai thì mỗi lần F5 lại một bức thư, là điều bản máy chặn bằng `SKIP_COOKIE_KEY`.
   */
  function refresh(autoMail) {
    var token = read(TOKEN_KEY);
    return api('/api/ad-tcd/me', {}, token).then(function (res) {
      var st = res.state || {};
      var signed = !!res.signed_in;
      // Worker trả `signed_in:false` khi token hết hạn 12 giờ: cất token hỏng lại thì mỗi lần mở
      // trang lại một lượt gọi vô ích, nên xoá ngay để lượt sau đi đường xin mã mới.
      if (read(TOKEN_KEY) && !signed) save(TOKEN_KEY, '');
      var panel = st.panel || read(PANEL_KEY);
      if (panel) save(PANEL_KEY, panel);
      last.signed = signed;
      var waiting = !!read(SKIP_KEY) && !signed;
      last.lockOn = !!st.configured;
      paint({
        armed: st.armed, lockOn: !!st.configured,
        masked_mail: st.masked_mail, mail_ready: st.mail_ready,
        session_live: signed, this_device: signed,
        session_since: st.session_since, session_expires: st.session_expires,
        session_device: st.session_device,
        waiting: waiting,
        modal: !signed && !!st.armed && !waiting,
        modal_note: st.panel_open
          ? 'Mã 6 chữ số đã gởi tới ' + (st.masked_mail || 'hộp thư quản trị')
            + ' ngay khi bạn mở trang này.'
          : 'Chưa có mã nào đang chờ — bấm Gởi lại mã để nhận email.'
      });
      if (signed) show('al-modal', false);
      return { signed: signed, st: st, waiting: waiting };
    });
  }

  function guiOtp() {
    show('al-sending', true);
    return api('/api/ad-tcd/gui-otp', { device: deviceLabel() }, read(TOKEN_KEY)).then(function (res) {
      show('al-sending', false);
      save(PANEL_KEY, res.panel || '');
      save(SKIP_KEY, '');
      draw(res.code, res.detail);
      if (res.ok && res.panel) {
        paint({ armed: 1, lockOn: true, modal: true,
                masked_mail: res.masked_mail || last.masked_mail,
                modal_note: 'Mã 6 chữ số đã gởi tới ' + (res.masked_mail || 'hộp thư quản trị')
                  + ' ngay khi bạn mở trang này.' });
        focusOtp();
      }
      return res;
    });
  }

  function focusOtp() {
    var box = el('al-code');
    if (box) {
      try { box.focus(); } catch (_) { /* tab không có tiêu điểm thì bỏ, chữ đã hiện */ }
    }
  }

  function submitOtp(ev) {
    if (ev) ev.preventDefault();
    var box = el('al-code');
    var digits = String((box && box.value) || '').trim();
    if (!OTP_RE.test(digits)) {
      draw('format', 'Mã gồm đúng 6 chữ số.');
      focusOtp();
      return;
    }
    api('/api/ad-tcd/ma-otp', { otp: digits, panel: read(PANEL_KEY), device: deviceLabel() },
        read(TOKEN_KEY)).then(function (res) {
      if (res.ok && res.token) save(TOKEN_KEY, res.token);
      if (res.ok) save(PANEL_KEY, '');
      draw(res.code, res.detail);
      if (res.ok) {
        if (box) box.value = '';
        refresh(false);
      } else if (res.code === 'expired' || res.code === 'tries') {
        save(PANEL_KEY, '');
        refresh(false);
      } else {
        focusOtp();
      }
    });
  }

  function cancelPanel() {
    api('/api/ad-tcd/huy', { panel: read(PANEL_KEY) }, read(TOKEN_KEY)).then(function (res) {
      save(PANEL_KEY, '');
      save(SKIP_KEY, '1');
      draw(res.code, res.detail);
      show('al-modal', false);
      show('al-getcode', true);
    });
  }

  function logout() {
    api('/api/ad-tcd/dang-xuat', {}, read(TOKEN_KEY)).then(function (res) {
      save(TOKEN_KEY, '');
      save(PANEL_KEY, '');
      draw(res.code, res.detail);
      refresh(false);
    });
  }

  // --- Nối vào các khối đã dựng sẵn trong HTML -------------------------------------
  var box = el('al-code');
  if (box) box.addEventListener('keydown', function (ev) {
    // Luật bản máy: "gõ 6 số rồi Enter". Trang không có <form> nên Enter không tự nộp: listener này
    // và nút "Xác nhận" là hai lối duy nhất, cùng gọi submitOtp.
    if (ev.key === 'Enter') submitOtp(ev);
  });
  on('al-btn-verify', submitOtp);
  on('al-btn-resend', guiOtp);
  on('al-btn-getcode', guiOtp);
  on('al-btn-cancel', cancelPanel);
  on('al-btn-logout', logout);

  function on(id, fn) {
    var node = el(id);
    if (node) node.addEventListener('click', function (ev) { ev.preventDefault(); fn(); });
  }

  refresh(true).then(function (r) {
    if (r && !r.signed && !r.waiting && r.st && r.st.configured && !r.st.armed) guiOtp();
    if (r && r.st) last.masked_mail = r.st.masked_mail;
  }, function () {
    show('al-offline', true);
  });
})();
