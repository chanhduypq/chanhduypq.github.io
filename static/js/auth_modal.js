/* ==========================================================================
   auth_modal.js — popup modal Bootstrap 5 cho đăng nhập và đăng ký

   Hai biểu mẫu không còn là hai trang riêng nữa: bấm "Đăng nhập"/"Đăng ký" trên menu
   thì mở một modal `#auth-modal`, nội dung tải từ `/login?modal=1` hoặc
   `/register?modal=1` — cùng một mảnh template với trang đầy đủ, chỉ bỏ tiêu đề và
   lời giới thiệu đầu trang. URL vẫn đi được thẳng (người dán link, trình duyệt tắt JS)
   vì route không mất trang của nó.

   Năm việc file này làm:
     1. chặn click vào `a[data-auth-modal]` và mở modal thay vì tải nguyên trang;
     2. chặn click vào `a[data-auth-gate]` — nút "Làm đề" của khách (#873) — hỏi server một
        lượt để đích vào đề nằm lại trong session, rồi mở popup Đăng nhập tại chỗ;
     3. kiểm tra biểu mẫu bằng code (không dựa thuộc tính HTML) rồi gửi form trong modal
        bằng AJAX — server trả lại đúng mảnh có lỗi (chưa đăng nhập được) hoặc
        `{signed_in, redirect}` (đã vào);
     4. khi vào được phiên thì nạp lại trang thật ở đích server chỉ ra (thường là chính đề
        em vừa chọn, xem `routes/auth.py`), vì navbar và các menu "Lịch sử/Năng lực" nằm
        NGOÀI vùng nội dung nên đổi mảnh không đủ;
     5. lượt GỬI form bật đúng lớp loading mà mọi trang trong ứng dụng dùng (`ajax.js`), vì từ
        #875 đăng ký còn hỏi cả danh sách tài khoản trên Google Drive — không có thanh tiến
        trình thì học sinh tưởng bấm chưa ăn và bấm lại.

   Vì sao dùng pha bắt (capture): chặn click trước khi trình duyệt kịp tải nguyên trang thì
   popup mở tại chỗ. Link không cần `data-ajax` — mặc định của ứng dụng là hành vi gốc của
   trình duyệt, nên nếu file này chưa nạp (JS hỏng, cache cũ) click vẫn mở được trang
   đăng nhập thay vì chết đứng.
  ========================================================================== */
(function (global) {
  'use strict';

  var MODAL = '#auth-modal';
  var BODY = '#auth-modal-body';
  var TITLE = '#auth-modal-title';
  /* Server dựa cờ này để render mảnh gọn: trong modal thì tiêu đề và lời giới thiệu
     của trang là thừa, còn form gửi từ modal phải giữ được dạng gọn. */
  var HINT = 'Đăng nhập hoặc đăng ký ngay tại đây, không cần rời trang đang xem.';

  function q(sel, root) { return (root || document).querySelector(sel); }

  function body() { return q(BODY); }

  function modalInstance() {
    var node = q(MODAL);
    if (!node || !global.bootstrap || !global.bootstrap.Modal) return null;
    return global.bootstrap.Modal.getOrCreateInstance(node);
  }

  function usable() {
    return typeof global.fetch === 'function' &&
      typeof global.FormData === 'function' && !!modalInstance();
  }

  function say(text, cls) {
    var host = body();
    if (!host) return;
    host.innerHTML = '<div class="alert py-2 ' + (cls || 'alert-warning') + '">' +
      text.replace(/[<>&]/g, function (c) {
        return { '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c];
      }) + '</div><div class="small text-muted">' + HINT + '</div>';
  }

  /* Đích của form khi modal đã mở: giữ nguyên `?modal=1` cho tới lần gửi kế tiếp. */
  function markFragment(host) {
    Array.prototype.forEach.call(host.querySelectorAll('form'), function (form) {
      if (form.querySelector('input[name="modal"]')) return;
      var hidden = document.createElement('input');
      hidden.type = 'hidden';
      hidden.name = 'modal';
      hidden.value = '1';
      form.appendChild(hidden);
    });
    var first = host.querySelector('input:not([type=hidden]), select, textarea');
    if (first && typeof first.focus === 'function') first.focus();
    /* Mảnh AJAX vừa tải có thể CHÍNH là thẻ chờ (đăng ký trong popup, server trả mảnh pending
       thay vì đổi navbar) — nối vòng hỏi vào đúng chỗ mảnh được gắn vào DOM. */
    startActivationWait();
  }

  /* ---- Chế độ trang tĩnh (GitHub Pages) ----
     Pages chỉ phục vụ tệp: `/login` và `/register` của Flask không tồn tại ở đó, còn nơi nhận biểu
     mẫu thì bắt buộc phải là một máy chủ luôn trực — chính là cầu nối AI (`DEMO_AI_PROXY_URL`,
     `workers/ai-proxy/worker.js`) mà trang demo đã dùng cho chuyện trò và giọng đọc. Bước xuất Pages
     gán `window.DEMO_STATIC_AUTH = true` kèm địa chỉ cầu nối; thiếu một trong hai thì tệp này chạy
     y hệt bản cũ, tức ứng dụng trên máy không hề biết gì về nhánh tĩnh.

     Khác biệt phải nói thẳng: phiên ở đây nằm trong `localStorage` của trình duyệt chứ KHÔNG phải
     cookie Flask, tài khoản nằm trong KV của Worker chứ không phải bảng `users` của em. Nên đăng ký
     trên trang demo chưa cho vào kho dữ liệu thật của máy. */
  var SESSION_KEY = 'softmath.auth';
  // Chìa `/api/activation` của bản demo: lưu theo TAB (sessionStorage) vì thẻ chờ chỉ có
  // nghĩa trên chính trình duyệt vừa đăng ký, không phải bí mật cần giữ lâu.
  var WAIT_KEY = 'softmath.wait';
  var WAIT_MAIL_KEY = 'softmath.wait.mail';

  function apiBase() {
    return String(global.DEMO_AI_PROXY_URL || '').replace(/\/+$/, '');
  }

  function bridgeReady() {
    return Boolean(global.DEMO_STATIC_AUTH && apiBase());
  }

  /* `/login?modal=1` -> `/auth/login.html`: tệp mảnh do bước xuất Pages dựng, cùng biểu mẫu nhưng
     đã bỏ tiêu đề vì popup có tiêu đề riêng. HREF trên trang đã được bước xuất đổi thành
     `login.html` nên đuôi `.html` phải cắt ở đây — không cắt thì ra `/auth/login.html.html`, tức là
     popup lại báo "Không mở được biểu mẫu" đúng như lúc thiếu tệp. */
  function fragmentPath(url) {
    var clean = String(url || '').split('?')[0].split('#')[0].replace(/\.html$/i, '')
      .replace(/^\/+|\/+$/g, '');
    return clean ? '/auth/' + clean + '.html' : '';
  }

  function readSession() {
    try {
      var raw = global.localStorage ? global.localStorage.getItem(SESSION_KEY) : '';
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  /* Kênh gương Pages (`static/js/pages_mirror.js`): tài khoản demo và lần đăng nhập/đăng xuất về
     máy để liệt kê được khách là ai. Trên ứng dụng thật không có `PagesMirror` (nó chỉ tồn tại khi
     có `DEMO_TRACKING_URL`) nên toàn bộ khối này im lặng — máy không tự bắn dữ liệu của mình đi. */
  function mirror() {
    return global.PagesMirror && global.PagesMirror.auth ? global.PagesMirror : null;
  }

  function mirrorAuth(session) {
    var m = mirror();
    if (!m) return;
    try {
      var cu = readSession() || {};
      m.auth(session
        ? {email: session.email || cu.email || '', name: session.name || cu.name || '',
           event: 'login', status: 'active'}
        : {email: cu.email || '', event: 'logout'});
    } catch (e) { /* mất một dòng gương còn hơn làm hỏng luồng đăng nhập */ }
  }

  /** Đăng ký xong, đang chờ bấm link: gương TÀI KHOẢN ở trạng thái chờ, không có phiên. */
  function mirrorRegister(email, name) {
    var m = mirror();
    if (!m || !email) return;
    try {
      m.account({email: String(email), name: String(name || ''), status: 'pending',
                 event: 'register'});
    } catch (e) { /* như trên */ }
  }

  function writeSession(value) {
    /* Gương SỰ KIỆN PHIÊN trước khi ghi: đây là ĐIỂM DUY NHẤT mọi luồng đăng nhập/đăng xuất đi qua
       (popup, trang đầy đủ, kích hoạt qua link, và cả nhánh 401), nên không luồng nào quên được.
       Chỉ email + tên — mật khẩu nằm ở chỗ gọi chứ không bao giờ vào đây, và `pages_mirror.js` còn
       chặn lại lần nữa theo tên khóa. */
    mirrorAuth(value);
    try {
      if (!global.localStorage) return;
      if (value) global.localStorage.setItem(SESSION_KEY, JSON.stringify(value));
      else global.localStorage.removeItem(SESSION_KEY);
    } catch (e) { /* chế độ ẩn danh: mất phiên chứ không mất trang */ }
  }

  function authFetch(path, init) {
    init = init || {};
    init.headers = Object.assign({ 'Content-Type': 'application/json' }, init.headers || {});
    var session = readSession();
    if (session && session.token) init.headers.Authorization = 'Bearer ' + session.token;
    return global.fetch(apiBase() + path, init);
  }

  function postAuth(kind, values) {
    return authFetch('/api/' + kind, { method: 'POST', body: JSON.stringify(values) })
      .then(function (res) { return res.json(); });
  }

  /* Góc menu cho người ĐÃ vào, dựng ĐÚNG khối mà ứng dụng trên máy render bằng
     `templates/base/account_menu.html`: vòng chữ cái + họ tên + mũi tên mở một thẻ chứa thông tin
     tài khoản và nút "Đăng xuất".

     Bản cũ chỉ đổi chữ "Đăng nhập" thành tên rồi gắn hành động đăng xuất lên chính link ấy, nên
     trên Pages góc phải là một dòng chữ trần, và một cú click ở chỗ vừa nãy còn là nút đăng nhập
     đã xoá phiên không hề hỏi lại. Trang tĩnh không có server để render lại navbar, vì vậy khối
     này phải dựng bằng JS — nhưng từng lớp, từng thuộc tính đều lấy theo bản mẫu để `common.css`
     đối xử y hệt.

     Khác biệt duy nhất có chủ ý: thiếu hàng "Tài khoản của bạn", vì bản Pages không xuất trang
     `/tai-khoan` (ảnh đại diện cần Flask + kho tệp của máy). */
  var paintedLinks = [];
  var paintedShell = null;

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function accountMenuMarkup(user) {
    var ten = (user && user.name) || (user && user.email) || 'Tài khoản của bạn';
    var mail = (user && user.email) || '';
    var dau = esc(ten.slice(0, 1).toUpperCase());
    return '<div class="acct-shell dropdown">' +
      '<button type="button" class="acct-toggle" title="' + esc(ten) + '"' +
              ' aria-label="Tài khoản của bạn" data-bs-toggle="dropdown" aria-expanded="false"' +
              ' aria-controls="acct-menu">' +
        '<span class="acct-avatar"><span class="acct-initial">' + dau + '</span></span>' +
        '<span class="acct-name">' + esc(ten) + '</span>' +
        '<svg class="acct-caret" viewBox="0 0 24 24" width="12" height="12" fill="none"' +
             ' stroke="currentColor" stroke-width="2.5" stroke-linecap="round"' +
             ' stroke-linejoin="round" aria-hidden="true">' +
          '<polyline points="6 9 12 15 18 9"/></svg>' +
      '</button>' +
      '<div class="dropdown-menu dropdown-menu-end acct-menu" id="acct-menu">' +
        '<div class="acct-head">' +
          '<span class="acct-avatar acct-avatar-lg"><span class="acct-initial">' +
            dau + '</span></span>' +
          '<div class="acct-id">' +
            '<div class="acct-fullname">' + esc(ten) + '</div>' +
            (mail ? '<div class="acct-email">' + esc(mail) + '</div>' : '') +
          '</div>' +
        '</div>' +
        '<hr class="dropdown-divider">' +
        '<form method="post" class="acct-logout" data-auth-signout="Đăng xuất">' +
          '<button type="submit" class="dropdown-item acct-item acct-signout"' +
                  ' title="Đăng xuất" aria-label="Đăng xuất">Đăng xuất</button>' +
        '</form>' +
      '</div>' +
    '</div>';
  }

  /* Cất bản gốc của hai link rồi ẩn chúng. Không được cứng chữ khôi phục: xem `paintSignedOut`. */
  function hideCornerLinks() {
    Array.prototype.forEach.call(document.querySelectorAll('a[data-auth-modal]'), function (link) {
      var href = link.getAttribute('href') || '';
      if (href.indexOf('/login') < 0 && href.indexOf('/register') < 0
          && !/^(login|register)(\.html|[/?#]|$)/.test(href)) return;
      if (link.getAttribute('data-auth-painted')) return;   // vẽ lần hai là cất trùng bản gốc
      link.setAttribute('data-auth-painted', '1');
      paintedLinks.push({
        node: link, modal: link.getAttribute('data-auth-modal'), href: href,
        title: link.getAttribute('title'), aria: link.getAttribute('aria-label'),
        text: link.textContent, hidden: link.hidden
      });
      link.hidden = true;
    });
    return paintedLinks.length > 0;
  }

  function dropShell() {
    if (paintedShell && paintedShell.parentNode) paintedShell.parentNode.removeChild(paintedShell);
    paintedShell = null;
  }

  function paintSignedIn(user) {
    if (!hideCornerLinks()) return;
    dropShell();                       // `/api/me` về muộn hơn bản đệm: vẽ lại chứ không vẽ thêm
    var host = document.createElement('div');
    host.innerHTML = accountMenuMarkup(user);
    paintedShell = host.firstElementChild;
    paintedShell.setAttribute('data-auth-static-menu', '1');
    var goc = paintedLinks[0].node;
    goc.parentNode.insertBefore(paintedShell, goc);
  }

  /* Trả lại ĐÚNG nhãn và ĐÚNG lối của từng link theo bản đã cất. Không được cứng chữ "Đăng nhập":
     hai link vốn khác nhau (một vào /login, một vào /register), khôi phục cùng một chữ thì góc menu
     thành hai nút "Đăng nhập" cạnh nhau. */
  function paintSignedOut() {
    dropShell();
    paintedLinks.forEach(function (goc) {
      var link = goc.node;
      link.removeAttribute('data-auth-painted');
      link.removeAttribute('data-auth-signout');
      if (goc.modal) link.setAttribute('data-auth-modal', goc.modal);
      if (goc.href) link.setAttribute('href', goc.href);
      if (goc.title) link.setAttribute('title', goc.title);
      else link.removeAttribute('title');
      if (goc.aria) link.setAttribute('aria-label', goc.aria);
      else link.removeAttribute('aria-label');
      if (goc.text !== null && goc.text !== undefined) link.textContent = goc.text;
      link.hidden = !!goc.hidden;
    });
    paintedLinks = [];
  }

  function signOut() {
    return authFetch('/api/logout', { method: 'POST' })
      .catch(function () { return null; })
      .then(function () { writeSession(null); global.location.assign('/'); });
  }

  /* Ảnh đại diện cần Flask + kho tệp của máy để đọc; biểu mẫu trên trang tĩnh gửi sang Worker nên
     ô file chỉ tổ hứa một việc không làm. Gỡ hẳn ô đó khỏi mảnh, kèm một dòng nói lý do. */
  function dropAvatarField(host) {
    var input = host.querySelector('#register-avatar');
    if (!input) return;
    var row = input.closest('.mb-2, .mb-3, .form-group') || input.parentNode;
    if (row && row.parentNode) row.parentNode.removeChild(row);
    var form = host.querySelector('form');
    if (form) {
      var note = document.createElement('p');
      note.className = 'small text-muted';
      note.textContent = 'Bản web demo chưa nhận ảnh đại diện; ảnh chỉ nạp được khi chạy ứng dụng trên máy.';
      form.appendChild(note);
    }
  }

  function loadFragment(host, url) {
    host.innerHTML = '<div class="text-muted">' + HINT + '</div>';
    return global.fetch(fragmentPath(url), { method: 'GET' }).then(function (res) {
      if (!res.ok) throw new Error('static_' + res.status);
      return res.text();
    }).then(function (html) {
      host.innerHTML = html;
      dropAvatarField(host);
      Array.prototype.forEach.call(host.querySelectorAll('form'), function (form) {
        var kind = form.getAttribute('data-auth-validate');
        if (kind) form.setAttribute('data-auth-static', kind);
      });
      var first = host.querySelector('input:not([type=hidden]), select, textarea');
      if (first && typeof first.focus === 'function') first.focus();
    }).catch(function () {
      say('Không mở được biểu mẫu trên bản web demo. Hãy thử lại.', 'alert-danger');
    });
  }

  /* Trang đầy đủ `/login/`, `/register/` trên Pages: GitHub Pages chặn POST vào tệp tĩnh, nên
     luồng gửi phải rẽ sang cầu nối ngay tại chỗ, y như trong popup. */
  function submitStatic(form) {
    var kind = form.getAttribute('data-auth-static') || form.getAttribute('data-auth-validate');
    var values = {};
    Array.prototype.forEach.call(
      ['name', 'email', 'password', 'password2'],
      function (key) {
        var el = inputOf(form, key);
        if (el) values[key] = el.value;
      });
    var button = form.querySelector('button[type=submit]');
    if (button) button.disabled = true;
    return postAuth(kind, values).then(function (d) {
      if (button) button.disabled = false;
      if (d && d.signed_in) {
        writeSession({ token: d.token, email: (d.user || {}).email, name: (d.user || {}).name });
        paintSignedIn(d.user);
        return finish(d.redirect || '/');
      }
      if (d && d.pending) {
        // Chưa có phiên là ĐÚNG, không phải lỗi: biểu mẫu đổi thành thẻ chờ và vòng hỏi bắt đầu.
        waitToken = String(d.wait || '');
        writeWait(waitToken);
        writeWaitMail(((d.user || {}).email) || values.email || '');
        mirrorRegister(((d.user || {}).email) || values.email || '', values.name);
        var host = form.parentNode;
        if (!host) return;
        host.replaceChild(staticWaitCard({
          detail: d.detail, mail_preview: d.mail_preview,
          email: ((d.user || {}).email) || values.email
        }), form);
        startActivationWait();
        return;
      }
      var errors = (d && d.errors) || {};
      if (Object.keys(errors).length) return showErrors(form, errors);
      say((d && d.detail) || 'Gửi biểu mẫu không thành. Hãy thử lại.', 'alert-danger');
    }).catch(function () {
      if (button) button.disabled = false;
      say('Không kết nối được máy chủ tài khoản. Hãy thử lại.', 'alert-danger');
    });
  }

  function bootStaticSession() {
    if (!bridgeReady()) return;
    var session = readSession();
    if (session && session.token) paintSignedIn(session);
    if (!session || !session.token) return;
    authFetch('/api/me', { method: 'GET' }).then(function (res) {
      if (res.status === 401) { writeSession(null); paintSignedOut(); return null; }
      return res.json();
    }).then(function (d) {
      if (d && d.signed_in) {
        writeSession({ token: session.token, email: d.user.email, name: d.user.name });
        paintSignedIn(d.user);
      }
    }).catch(function () { /* cầu nối đang nghẽn: giữ nguyên những gì đang hiển thị */ });
  }

  /* ---- Luật kiểm tra biểu mẫu phía trình duyệt ----
     Biểu mẫu KHÔNG còn dựa vào thuộc tính HTML (`required`, `type="email"`, `maxlength`)
     nữa: bong bóng lỗi của trình duyệt hiện bằng ngôn ngữ cài đặt của trình duyệt, không
     sửa được câu chữ và không_style được. Toàn bộ luật nằm ở đây, chạy cho CẢ popup lẫn
     trang đầy đủ `/login`, `/register`.

     đây là bản sao của `services/auth_service.py` (ngưỡng + chính quy email + nguyên văn
     thông báo). Server vẫn kiểm lại y hệt và là cổng quyết định — JS chỉ chặn sớm một
     lượt gọi. Sửa một bên thì phải sửa bên kia; test guard so câu chữ hai bên. */
  var EMAIL_MAX = 191;
  var NAME_MAX = 128;
  var PASSWORD_MIN = 6;
  var PASSWORD_MAX = 72;
  var EMAIL_RE = /^(?!.*\.\.)[A-Za-z0-9](?:[A-Za-z0-9._%+-]*[A-Za-z0-9])?@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/;
  /* Ảnh đại diện: CHỈ cỡ file được chặn ở đây. Chữ ký nhị phân và việc giải mã thì trình
     duyệt không làm nổi, còn `services/avatar_service.py` vẫn kiểm lại toàn bộ. Hai con số
     phải khớp `avatar_service.MAX_INPUT_BYTES`/`MSG_TOO_LARGE` — test chạy node so từng giá
     trị. Không đưa vào `checkValues` vì hàm đó là bảng đối chiếu với `auth_service`, mà bên
     Python không có file nào mà đọc. */
  var AVATAR_MAX = 5 * 1024 * 1024;
  var MSG_AVATAR_TOO_LARGE = 'Ảnh đại diện quá lớn, hãy chọn ảnh nhỏ hơn ' +
    (AVATAR_MAX / (1024 * 1024)) + ' MB.';
  var MSG = {
    emailEmpty: 'Vui lòng nhập email.',
    emailLong: 'Email tối đa ' + EMAIL_MAX + ' ký tự.',
    emailFormat: 'Email chưa đúng định dạng (ví dụ: banho@example.com).',
    passwordEmpty: 'Vui lòng nhập mật khẩu.',
    passwordShort: 'Mật khẩu cần ít nhất ' + PASSWORD_MIN + ' ký tự.',
    passwordLong: 'Mật khẩu tối đa ' + PASSWORD_MAX + ' ký tự.',
    password2Empty: 'Vui lòng nhập lại mật khẩu.',
    password2Match: 'Mật khẩu nhập lại chưa khớp.',
    nameLong: 'Họ và tên tối đa ' + NAME_MAX + ' ký tự.'
  };

  function inputOf(form, name) {
    return form.querySelector('[name="' + name + '"]');
  }

  /* Hai cách đọc ô, đúng như server: email/tên thì cắt khoảng trắng hai đầu
     (`normalize_email`/`clean_name`), mật khẩu thì giữ nguyên từng ký tự
     (`str(form.get("password"))`) — cắt mật khẩu là đổi luôn số ký tự nó đếm. */
  function valueOf(form, name, raw) {
    var el = inputOf(form, name);
    var value = el ? String(el.value || '') : '';
    return raw ? value : value.trim();
  }

  function checkEmail(value, errors) {
    if (!value) return errors.email = MSG.emailEmpty;
    if (value.length > EMAIL_MAX) return errors.email = MSG.emailLong;
    if (!EMAIL_RE.test(value)) errors.email = MSG.emailFormat;
  }

  /* `minLen` = 0 với đăng nhập: tài khoản tạo từ trước có thể có mật khẩu ngắn hơn
     PASSWORD_MIN, chặn ở đây là tự khoá người thật (giống `_check_password` phía server). */
  function checkPassword(value, errors, minLen) {
    if (!value) return errors.password = MSG.passwordEmpty;
    if (minLen && value.length < minLen) return errors.password = MSG.passwordShort;
    if (value.length > PASSWORD_MAX) errors.password = MSG.passwordLong;
  }

  /* Luật thuần: vào {email, password, password2, name}, ra {tên trường: thông báo}.
     Tách khỏi DOM để test chạy đúng hàm này bằng node và đối chiếu từng ca với
     `auth_service.validate_login`/`validate_register` của Python. */
  function checkValues(kind, values) {
    var errors = {};
    var email = String(values.email || '').trim().toLowerCase();
    var password = String(values.password || '');
    checkEmail(email, errors);
    checkPassword(password, errors, kind === 'register' ? PASSWORD_MIN : 0);
    if (kind !== 'register') return errors;
    var again = String(values.password2 || '');
    if (!again) errors.password2 = MSG.password2Empty;
    else if (password && again !== password) errors.password2 = MSG.password2Match;
    var name = String(values.name || '').replace(/\s+/g, ' ').trim();
    if (name.length > NAME_MAX) errors.name = MSG.nameLong;
    return errors;
  }

  /* Chuỗi rỗng khi không chọn ảnh (ảnh tuỳ chọn) hoặc ảnh vừa cỡ. */
  function avatarError(form) {
    var el = inputOf(form, 'avatar');
    var file = el && el.files && el.files.length ? el.files[0] : null;
    return file && file.size > AVATAR_MAX ? MSG_AVATAR_TOO_LARGE : '';
  }

  function validate(form, kind) {
    var errors = checkValues(kind, {
      email: valueOf(form, 'email'),
      password: valueOf(form, 'password', true),
      password2: valueOf(form, 'password2', true),
      name: valueOf(form, 'name')
    });
    var tooBig = avatarError(form);
    if (tooBig) errors.avatar = tooBig;
    return errors;
  }

  /* Vẽ lỗi đúng chỗ lỗi của server: một dòng đỏ dưới input, thêm viền đỏ Bootstrap.
     Duyệt theo thứ tự input trong biểu mẫu để con trỏ về ô sai đầu tiên từ trên xuống. */
  function showErrors(form, errors) {
    Array.prototype.forEach.call(form.querySelectorAll('.auth-error'), function (node) {
      if (node.parentNode) node.parentNode.removeChild(node);
    });
    var first = null;
    Array.prototype.forEach.call(form.querySelectorAll('input[name]'), function (input) {
      var key = input.getAttribute('name');
      var message = Object.prototype.hasOwnProperty.call(errors, key) ? errors[key] : '';
      if (input.classList) {
        if (message) input.classList.add('is-invalid');
        else input.classList.remove('is-invalid');
      }
      if (!message || !input.parentNode) return;
      var note = document.createElement('div');
      note.className = 'text-danger small mt-1 auth-error';
      note.textContent = message;
      input.parentNode.appendChild(note);
      if (!first) first = input;
    });
    if (first && typeof first.focus === 'function') first.focus();
  }

  /* `busy` = bật đúng bộ loading mà mọi trang trong ứng dụng dùng (`ajax.js`: lớp phủ
     `html.ajax-busy` + `div.ajax-overlay`, đếm chung `pending` nên nhiều lượt song song chỉ mở
     dung ở lượt cuối). Lượt ĐĂNG KÝ giờ có thể chờ Google Drive vài giây, nên học sinh phải thấy
     đang chạy thay vì tưởng bấm chưa ăn. `AJAX` vắng mặt (file chưa nạp) thì cứ fetch thường —
     mất lớp phủ còn hơn mất biểu mẫu. */
  function request(url, init, busy) {
    init = init || {};
    init.headers = Object.assign({ 'X-AJAX': '1' }, init.headers || {});
    init.credentials = 'same-origin';
    var api = global.AJAX;
    var go = busy && api && api.busyFetch ? api.busyFetch : global.fetch;
    return go(url, init).then(function (res) {
      var ctype = (res.headers && res.headers.get('content-type')) || '';
      if (ctype.indexOf('application/json') < 0) {
        return { html: null, native: res.url || url };
      }
      return res.json().then(function (d) { return d || {}; });
    });
  }

  function loadInto(url) {
    var host = body();
    if (!host) return;
    if (bridgeReady()) return loadFragment(host, url);
    host.innerHTML = '<div class="text-muted">' + HINT + '</div>';
    return request(url, { method: 'GET' }).then(function (d) {
      if (d && d.ok && d.html) {
        host.innerHTML = d.html;
        markFragment(host);
        return;
      }
      if (d && d.signed_in) return finish(d.redirect || '/');
      say('Không mở được biểu mẫu. Hãy thử lại.', 'alert-danger');
    }).catch(function () {
      say('Không kết nối được server. Hãy thử lại.', 'alert-danger');
    });
  }

  /* ---- Nút "Làm đề" của khách (#873) ----
     `data-auth-gate` đánh dấu một link DẪN TỚI trang bị cổng "#812 bắt buộc đăng nhập" chặn,
     chứ không dẫn tới biểu mẫu: href vẫn là `/exam/ngau-nhien?...`. Luật là "hỏi trước rồi
     mới mở popup" — gửi đúng một GET mang `X-AJAX` tới chính href đó. `gate_requires_login`
     thấy khách thì ghi đích vào session và trả `{error:"login_required", redirect:"/login?
     required=1"}`; popup mở ra tại trang đang xem, và vì đích nằm TRONG phiến phiên chứ
     không nằm trong URL, đăng nhập hay đăng ký xong server tự trả về đúng đề đã chọn.

     Không phải trang nào cũng cần một chuyến đi: `data-auth-gate` chỉ được vẽ khi khách đứng
     ở trang thật sự bị chặn, nên học sinh đã đăng nhập bấm nút là đi thẳng, không hỏi gì cả.
     Trang nào cờ "bắt buộc đăng nhập" tắt thì lượt hỏi này trả về nội dung khác (không phải
     `login_required`) và JS để nguyên hành vi cũ: tải trang. */
  function needsLogin(d) {
    return !!(d && d.error === 'login_required' && d.redirect);
  }

  function gate(link) {
    var href = link.getAttribute('href');
    if (!href) return;
    var title = link.getAttribute('data-auth-gate') || 'Đăng nhập';
    request(href, { method: 'GET' }).then(function (d) {
      if (needsLogin(d)) return show(d.redirect, title);
      global.location.assign(href);
    }).catch(function () {
      /* Không hỏi được server thì để trình duyệt đi tiếp — mất popup còn hơn mất trang. */
      global.location.assign(href);
    });
  }

  function finish(url) {
    var m = modalInstance();
    if (m) m.hide();
    global.location.assign(url);
  }

  function submit(form) {
    if (bridgeReady()) return submitStatic(form);
    var host = body();
    var data = new global.FormData(form);
    data.set('modal', '1');
    var button = form.querySelector('button[type=submit]');
    if (button) button.disabled = true;
    return request(form.getAttribute('action') || global.location.href,
                   { method: 'POST', body: data }, true).then(function (d) {
      if (button) button.disabled = false;
      if (d && d.signed_in) return finish(d.redirect || '/');
      if (d && d.ok && d.html) {
        host.innerHTML = d.html;
        markFragment(host);
        return;
      }
      if (d && d.native) return finish(d.native);
      say('Gửi biểu mẫu không thành. Hãy thử lại.', 'alert-danger');
    }).catch(function () {
      if (button) button.disabled = false;
      say('Không kết nối được server. Hãy thử lại.', 'alert-danger');
    });
  }

  /* Mở popup rồi tải mảnh biểu mẫu vào. Tách khỏi `link` vì hai lối vào khác nhau đưa tới
     đây: link mang `data-auth-modal` (chính href là biểu mẫu) và lượt hỏi của nút "Làm đề"
     (href do server trả trong `redirect`). */
  function show(url, title) {
    var node = q(TITLE);
    var m = modalInstance();
    if (!url || !m) return false;
    if (node) node.textContent = title || 'Tài khoản';
    m.show();
    loadInto(url + (url.indexOf('?') >= 0 ? '&' : '?') + 'modal=1');
    return true;
  }

  function open(link) {
    return show(link.getAttribute('href'), link.getAttribute('data-auth-modal'));
  }

  /* Một handler duy nhất cho cả menu lẫn link "Chưa có tài khoản? Đăng ký" bên trong
     modal: chặn trước ajax.js (pha nổi trên document) rồi tự mở biểu mẫu kia. */
  function onClick(ev) {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey ||
        ev.shiftKey || ev.altKey) return;
    var link = ev.target && ev.target.closest
      ? ev.target.closest('a[data-auth-modal], a[data-auth-gate]') : null;
    if (!link) {
      var out = ev.target && ev.target.closest ? ev.target.closest('a[data-auth-signout]') : null;
      if (out && bridgeReady()) {
        ev.preventDefault();
        ev.stopPropagation();
        signOut();
      }
      return;
    }
    if (!usable()) return;
    ev.preventDefault();
    ev.stopPropagation();
    /* `preventDefault` chạy TRƯỚC khi biết kết quả lượt hỏi: `gate()` tự lo phần điều hướng
       còn lại (`location.assign`) nên không có trường hợp click bị nuốt mà trang không đi. */
    if (link.hasAttribute('data-auth-gate')) return gate(link);
    return open(link);
  }

  function onSubmit(ev) {
    var form = ev.target && ev.target.closest ? ev.target.closest('form') : null;
    if (!form) return;
    /* Thẻ tài khoản kiểu Facebook nộp đăng xuất bằng `form.acct-logout`. Trên máy thì Flask có
       route `/logout`; ở Pages không có server nên phiếu ấy phải rẽ sang cầu nối — nếu không thì
       trình duyệt POST vào một tệp `.html` và GitHub Pages trả 405 ngay trên mắt người dùng. */
    if (form.hasAttribute('data-auth-signout') && bridgeReady()) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      signOut();
      return;
    }
    /* Kiểm tra TRƯỚC khi quyết định gửi kiểu gì, nên trang đầy đủ `/login`,
       `/register` cũng có cùng bộ luật như popup. `stopImmediatePropagation` vì chính
       listener này nối tiếp sang phần gửi AJAX — lỗi thì phải dừng hẳn. */
    var kind = form.getAttribute('data-auth-validate');
    if (kind) {
      var errors = validate(form, kind);
      showErrors(form, errors);
      if (Object.keys(errors).length) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        return;
      }
    }
    if (!q(MODAL) || !form.closest(MODAL)) {
      // Trang tĩnh: form ở ngay trên trang chứ không trong popup, mà POST vào tệp .html thì
      // GitHub Pages trả 405 — nên luật gửi phải áp dụng cho cả trang đầy đủ `/login/`.
      if (bridgeReady() && kind) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        submitStatic(form);
      }
      return;
    }
    if (!usable()) return;
    ev.preventDefault();
    ev.stopPropagation();
    submit(form);
  }

  /* ---- Vòng chờ kích hoạt bằng email (yêu cầu 14-12) -----------------------
     Trang chờ (`#register-pending`, `#login-waiting`) mang `data-auth-wait`. Em bấm link trên
     điện thoại thì CHÍNH máy này phải biết để vào luôn — không có vòng này thì em phải quay lại
     gõ lại mật khẩu — đúng cái phiền mà yêu cầu hôm nay gọi tên.

     Ba điều nên rõ:
      * Không có thẻ chờ nào trên trang là không có một request nào: trang bình thường không tốn
        lượt hỏi nào, kể cả khi file JS này nạp ở mọi trang.
      * Máy chủ mới là cửa. JS chỉ hỏi rồi tải lại trang; `auth_service.sign_in`/`activated_at`
        (và `ACCOUNTS[email].activated` trên Pages) quyết định được vào hay không. Xoá JS, bấm F5
        vẫn vào đúng.
      * Lỗi kênh thì IM LẶNG và thử lại, không đổi chữ trên trang: "chưa biết" khác "chưa bấm".
     -------------------------------------------------------------------------- */
  var WAIT_STEP_MS = 6000;      // nhịp hỏi khi mọi thứ trơn
  var WAIT_MAX_MS = 30000;      // lùi tối đa khi Drive/kênh đang chậm
  var WAIT_LIFE_MS = 20 * 60000; // chờ 20 phút rồi dừng: link còn hạn dài hơn nhiều, F5 luôn mở lại được
  var waitTimer = null;
  var waitUntil = 0;
  var waitDelay = WAIT_STEP_MS;
  var waitToken = '';          // chìa /api/activation của chính tab này (bản demo)

  function waitCard() {
    var card = q('[data-auth-wait]');
    if (card) return card;
    var host = body();
    return host && host.querySelector ? host.querySelector('[data-auth-wait]') : null;
  }

  function stopActivationWait() {
    if (waitTimer) {
      clearTimeout(waitTimer);
      waitTimer = null;
    }
    waitDelay = WAIT_STEP_MS;
  }

  function waitNote(card, text) {
    var line = card.querySelector('[data-auth-wait-note]');
    if (line && text) line.textContent = text;
  }

  function waitUrl() {
    // Trang tĩnh nói với Worker, ứng dụng trên máy nói với Flask — cùng một câu hỏi, hai cửa.
    return bridgeReady() ? '/api/activation' : '/kich-hoat/kiem-tra';
  }

  function readWait() {
    try {
      return (global.sessionStorage && global.sessionStorage.getItem(WAIT_KEY)) || '';
    } catch (e) {
      return '';                                   // chế độ riêng tư: vòng hỏi vẫn chạy bằng biến nhớ
    }
  }

  function writeWait(value) {
    try {
      if (!global.sessionStorage) return;
      if (value) global.sessionStorage.setItem(WAIT_KEY, value);
      else { global.sessionStorage.removeItem(WAIT_KEY); writeWaitMail(''); }
    } catch (e) { /* bỏ qua: chìa mất thì F5 mất thẻ chờ, không mất tài khoản */ }
  }

  // Lượt hỏi của bản demo phải trình chìa `wait`; bản cài thì chìa nằm trong cookie Flask nên để trống.
  function waitBody() {
    return JSON.stringify({ wait: waitToken || readWait() });
  }

  // Email để nút "Gửi lại mã" trên thẻ dựng lại sau F5 vẫn gửi đúng chỗ.
  function readWaitMail() {
    try {
      return (global.sessionStorage && global.sessionStorage.getItem(WAIT_MAIL_KEY)) || '';
    } catch (e) {
      return '';
    }
  }

  function writeWaitMail(value) {
    try {
      if (!global.sessionStorage) return;
      if (value) global.sessionStorage.setItem(WAIT_MAIL_KEY, value);
      else global.sessionStorage.removeItem(WAIT_MAIL_KEY);
    } catch (e) { /* như `writeWait`: mất thì chỉ mất chữ gợi ý */ }
  }

  /**
   * Thẻ chờ cho trang tĩnh: Pages không có Flask nên không mảnh HTML nào để chèn, JS phải dựng.
   * Cùng bộ thuộc tính `data-auth-wait` / `data-auth-wait-note` mà `templates/auth/register.html`
   * dùng, để một vòng hỏi duy nhất phục vụ cả hai world.
   */
  function staticWaitCard(data) {
    var box = document.createElement('div');
    box.className = 'card card-body mb-3';
    box.style.maxWidth = '460px';
    box.style.margin = '16px auto';
    box.setAttribute('data-auth-wait', '1');
    var title = document.createElement('h3');
    title.className = 'h6 mb-2';
    title.textContent = (data && data.heading) || 'Đang chờ Anh/Chị bấm link kích hoạt';
    box.setAttribute('data-auth-wait-title', title.textContent);
    var line = document.createElement('p');
    line.className = 'mb-2';
    line.setAttribute('data-auth-wait-note', '');
    line.textContent = (data && data.detail) || 'Đang chờ Anh/Chị bấm link kích hoạt…';
    box.appendChild(title);
    box.appendChild(line);
    if (data && data.mail_preview) {
      var open = document.createElement('a');
      open.className = 'btn btn-primary btn-sm mb-2';
      open.setAttribute('href', data.mail_preview);
      open.textContent = 'Bấm vào link kích hoạt';
      box.appendChild(open);
    }
    var again = document.createElement('button');
    again.type = 'button';
    again.className = 'btn btn-outline-primary btn-sm';
    again.textContent = 'Gửi lại mã kích hoạt';
    again.addEventListener('click', function () {
      resendActivation(box, (data && data.email) || '');
    });
    box.appendChild(again);
    return box;
  }

  function resendActivation(card, email) {
    if (!email) {
      waitNote(card, 'Em điền lại email vào ô đăng ký rồi bấm Gửi lại mã nhé.');
      return;
    }
    authFetch('/api/activate-resend', { method: 'POST', body: JSON.stringify({ email: email, wait: waitToken || readWait() }) })
      .then(function (res) { return res.json(); })
      .then(function (d) {
        if (d && d.wait) {
          waitToken = String(d.wait);
          writeWait(waitToken);
          var host = card.parentNode;
          if (!host) return;
          host.replaceChild(staticWaitCard({
            email: ((d.user || {}).email) || email, detail: d.detail, mail_preview: d.mail_preview,
            heading: card.getAttribute('data-auth-wait-title')
          }), card);
          startActivationWait();
          return;
        }
        waitNote(card, (d && d.detail) || 'Chưa gửi lại được. Em thử lại sau nhé.');
      })
      .catch(function () {
        waitNote(card, 'Không nối được máy chủ tài khoản. Em thử lại sau nhé.');
      });
  }

  /** F5 giữa lúc chờ: dựng lại thẻ từ chìa đã lưu, khỏi bắt em gõ lại mật khẩu. */
  function resumeStaticWait() {
    if (!bridgeReady() || waitTimer || !document.body) return;
    if (waitCard()) return;                        // thẻ sẵn trên trang thì `startActivationWait` lo
    var stored = readWait();
    if (!stored) return;
    var session = readSession();
    if (session && session.token) return;          // đã vào rồi thì chẳng còn gì để chờ
    waitToken = stored;
    document.body.insertBefore(
      staticWaitCard({
        detail: 'Máy này vẫn đang chờ Anh/Chị bấm link kích hoạt…', email: readWaitMail(),
        heading: 'Đang chờ Anh/Chị bấm link kích hoạt'
      }),
      document.body.firstChild);
    startActivationWait();
  }

  function waitOnce() {
    var card = waitCard();
    if (!card) return stopActivationWait();
    if (Date.now() > waitUntil) return stopActivationWait();
    var init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' };
    var run = bridgeReady() ? authFetch(waitUrl(), { method: 'POST', body: waitBody() })
                            : global.fetch(waitUrl(), Object.assign({ credentials: 'same-origin' }, init));
    run.then(function (res) { return res.ok ? res.json() : { status: 'offline' }; })
      .then(function (d) {
        var status = (d && d.status) || 'offline';
        if (status === 'verified' || status === 'already') {
          // Không tự vẽ "đã đăng nhập": để server render lại nguyên trang (navbar, menu) rồi
          // đưa vào đúng trang em đang định làm — cùng một cách `finish` vẫn dùng.
          waitNote(card, 'Đã kích hoạt xong, máy này đang mở trang của anh/chị…');
          stopActivationWait();
          if (d.token) {
            // Bản demo: phiên nằm trong localStorage, server không tự đặt cookie được.
            writeSession({ token: d.token, email: (d.user || {}).email, name: (d.user || {}).name });
          }
          writeWait('');
          global.location.reload();
          return;
        }
        if (status === 'none') {                               // phiên này không còn chờ nữa
          writeWait('');
          return stopActivationWait();
        }
        if (status === 'expired') {
          writeWait('');
          // Mã đã hết hạn thì hỏi thêm chỉ tổ chờ oan: dừng vòng, hàng chữ đổi sang đường
          // kế tiếp là nút "Gửi lại mã" ngay dưới thẻ.
          waitNote(card, 'Link kích hoạt này đã hết hạn. Em bấm "Gửi lại mã" để lấy link mới nhé.');
          return stopActivationWait();
        }
        if (status === 'offline') {
          waitDelay = Math.min(WAIT_MAX_MS, waitDelay * 2);   // kênh chậm: lùi ra, giữ nguyên chữ
        } else {
          waitDelay = WAIT_STEP_MS;
        }
        waitTimer = setTimeout(waitOnce, waitDelay);
      })
      .catch(function () {
        waitDelay = Math.min(WAIT_MAX_MS, waitDelay * 2);
        waitTimer = setTimeout(waitOnce, waitDelay);
      });
  }

  function startActivationWait() {
    var card = waitCard();
    if (!card) return;
    if (!bridgeReady() && typeof global.fetch !== 'function') return;
    if (waitTimer) return;                 // một vòng duy nhất, dù trang hiện hai thẻ chờ
    waitUntil = Date.now() + WAIT_LIFE_MS;
    waitDelay = WAIT_STEP_MS;
    waitTimer = setTimeout(waitOnce, WAIT_STEP_MS);
  }


  function autowire() {
    if (typeof global.fetch !== 'function') return;
    document.addEventListener('click', onClick, true);
    document.addEventListener('submit', onSubmit, true);
    bootStaticSession();
    // Trang chờ hiện ra từ chính lượt tải trang (đăng ký xong server render mảnh pending), nên
    // vòng hỏi khởi động ngay ở đây chứ không chờ một cú click nào.
    waitToken = readWait();
    startActivationWait();
    // Trang tĩnh còn thêm lối F5: thẻ chờ do JS dựng nên phải dựng lại từ chìa đã lưu.
    resumeStaticWait();
  }

  global.authModalOpen = function (url, title) {
    return show(url, title);
  };

  /* Luật thuần của nhánh tĩnh, bóc ra cho test chạy bằng node trên giá trị thật (đối chiếu với
     bước xuất Pages và wrangler.toml), không phải đọc chuỗi trong file. */
  global.authStatic = {
    ready: bridgeReady,
    fragmentPath: fragmentPath,
    apiBase: apiBase,
    sessionKey: SESSION_KEY,
    read: readSession,
    write: writeSession,
    menu: accountMenuMarkup,                      // thẻ tài khoản — test đối chiếu với template
    submit: submitStatic                        // luồng "đăng ký xong → thẻ chờ" cho test node
  };

  /* Luật thuần của vòng chờ kích hoạt, bóc ra cho test chạy bằng node (xem
     tests/test_activation_poll_js.py): nhịp hỏi, trần lùi, hạn dừng và hai cửa khác nhau. */
  global.authActivation = {
    stepMs: WAIT_STEP_MS, maxMs: WAIT_MAX_MS, lifeMs: WAIT_LIFE_MS,
    url: waitUrl, bridge: bridgeReady, card: waitCard, stop: stopActivationWait,
    waitKey: WAIT_KEY, mailKey: WAIT_MAIL_KEY, readWait: readWait, writeWait: writeWait,
    readWaitMail: readWaitMail, writeWaitMail: writeWaitMail, waitBody: waitBody,
    buildCard: staticWaitCard, resume: resumeStaticWait, resend: resendActivation
  };

  /* Luật thuần của #873: câu trả lời nào của cổng đăng nhập nghĩa là "phải mở popup", câu
     nào nghĩa là "cứ đi tiếp". Bóc ra để test chạy bằng node trên đúng hàm này. */
  global.authGateNeedsLogin = needsLogin;

  /* Luật thuần, bóc ra khỏi DOM để test chạy đúng nó bằng node (xem
     tests/test_auth_validate_js.py) thay vì kiểm tra mỗi câu chữ trong file. */
  global.authCheck = checkValues;
  /* Trần cỡ ảnh + nguyên văn câu báo quá cỡ, để test đối chiếu với
     `avatar_service.MAX_INPUT_BYTES`/`MSG_TOO_LARGE` bằng giá trị thật của hàm. */
  global.authAvatarRule = { maxBytes: AVATAR_MAX, tooLarge: MSG_AVATAR_TOO_LARGE };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autowire);
  } else {
    autowire();
  }
})(window);
