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
  var HINT = 'Đang mở biểu mẫu…';
  var MSG_NET = 'Không kết nối được máy chủ. Chữ bạn đã gõ vẫn còn, hãy kiểm tra mạng rồi bấm lại.';
  var MSG_SLOW = 'Máy chủ chưa trả lời. Hãy bấm lại sau ít phút.';
  var MSG_STORE = 'Trình duyệt đang chặn lưu dữ liệu nên không giữ được phiên đăng nhập. Hãy cho phép cookie và dữ liệu trang web, hoặc mở bằng trình duyệt khác.';
  var REQUEST_MS = 45000;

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

  /** Câu báo đặt NGAY TRÊN biểu mẫu, không xoá chữ đã gõ. */
  function tell(form, text, cls) {
    if (!form || !form.parentNode) return say(text, cls);
    var old = form.parentNode.querySelector('[data-auth-notice]');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    if (!text) return;
    var box = document.createElement('div');
    box.className = 'alert py-2 ' + (cls || 'alert-danger');
    box.setAttribute('role', 'alert');
    box.setAttribute('data-auth-notice', '1');
    box.textContent = text;
    form.parentNode.insertBefore(box, form);
  }

  /** Không còn biểu mẫu nào trên trang (chưa tải được): báo trong cửa sổ, kèm nút thử lại. */
  function say(text, cls, retry) {
    var host = body();
    if (!host) return;
    host.innerHTML = '<div class="alert py-2 ' + (cls || 'alert-warning') + '" role="alert">' + esc(text) + '</div>';
    if (!retry) return;
    var again = document.createElement('button');
    again.type = 'button';
    again.className = 'btn btn-outline-primary';
    again.textContent = 'Thử lại';
    again.addEventListener('click', retry);
    host.appendChild(again);
    again.focus();
  }

  /** Con trỏ về ô đang sai, không thì ô trống đầu tiên, không thì thẻ chờ (cho máy đọc màn hình đọc lên). */
  function focusIn(host) {
    if (!host || !host.querySelector) return;
    assist(host);
    var wrong = host.querySelector('input[aria-invalid]');
    var first = wrong;
    if (!first) {
      var inputs = host.querySelectorAll('input:not([type=hidden]):not([type=file]), select, textarea');
      for (var i = 0; i < inputs.length && !first; i += 1) if (!inputs[i].value) first = inputs[i];
      first = first || inputs[0];
    }
    if (!first) {
      first = host.querySelector('[data-auth-wait]') || host;
      if (first.setAttribute && !first.getAttribute('tabindex')) first.setAttribute('tabindex', '-1');
    }
    if (first && typeof first.focus === 'function') first.focus();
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
    /* Đổi qua lại giữa hai biểu mẫu trong cùng cửa sổ: máy chủ phải giữ đích đã nhớ. */
    Array.prototype.forEach.call(host.querySelectorAll('a[data-auth-modal]'), function (link) {
      var href = link.getAttribute('href') || '';
      if (href.charAt(0) === '/' && href.indexOf('tiep=1') < 0) {
        link.setAttribute('href', href + (href.indexOf('?') >= 0 ? '&' : '?') + 'tiep=1');
      }
    });
    focusIn(host);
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
    var kept = false;
    try {
      if (!global.localStorage) return false;
      if (value) global.localStorage.setItem(SESSION_KEY, JSON.stringify(value));
      else global.localStorage.removeItem(SESSION_KEY);
      kept = !value || global.localStorage.getItem(SESSION_KEY) !== null;
    } catch (e) { kept = false; }
    if (global.accountGuard) global.accountGuard.follow();
    return kept;                       // false: trình duyệt chặn lưu hoặc hết chỗ, nơi gọi phải nói ra
  }

  function authFetch(path, init) {
    init = init || {};
    init.headers = Object.assign({ 'Content-Type': 'application/json' }, init.headers || {});
    var session = readSession();
    if (session && session.token) init.headers.Authorization = 'Bearer ' + session.token;
    return global.fetch(apiBase() + path, init);
  }

  /** Quá `REQUEST_MS` mà chưa có câu trả lời thì coi như hỏng: không để trang treo mãi. */
  function timed(run) {
    return new Promise(function (ok, bad) {
      var clock = setTimeout(function () { bad(new Error('cham')); }, REQUEST_MS);
      run.then(function (v) { clearTimeout(clock); ok(v); }, function (e) { clearTimeout(clock); bad(e); });
    });
  }

  function why(error) {
    return error && error.message === 'cham' ? MSG_SLOW : MSG_NET;
  }

  function postAuth(kind, values) {
    return timed(authFetch('/api/' + kind, { method: 'POST', body: JSON.stringify(values) }))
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
        '<a href="#" class="dropdown-item acct-item" data-auth-password="1">Đổi mật khẩu</a>' +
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
      if (link.closest && link.closest('.fill, ' + MODAL)) return;      // link trong thân biểu mẫu thì để nguyên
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
    if (document.documentElement.classList) document.documentElement.classList.remove('signed-in-hint');
    var goc = paintedLinks[0].node;
    goc.parentNode.insertBefore(paintedShell, goc);
    if (typeof global.CustomEvent === 'function' && document.dispatchEvent) document.dispatchEvent(new global.CustomEvent('account:menu'));
  }

  /* Trả lại ĐÚNG nhãn và ĐÚNG lối của từng link theo bản đã cất. Không được cứng chữ "Đăng nhập":
     hai link vốn khác nhau (một vào /login, một vào /register), khôi phục cùng một chữ thì góc menu
     thành hai nút "Đăng nhập" cạnh nhau. */
  function paintSignedOut() {
    if (document.documentElement.classList) document.documentElement.classList.remove('signed-in-hint');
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
      .then(function () { writeWait(''); writeSession(null); global.location.assign('/'); });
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
      note.textContent = 'Trang web chưa nhận ảnh đại diện.';
      form.appendChild(note);
    }
  }

  /* Quên mật khẩu và Đổi mật khẩu của bản web: dựng tại chỗ vì hai trang ấy của ứng dụng cần Flask. */
  var PASSWORD_FORMS = {
    forgot: {
      title: 'Quên mật khẩu', button: 'Gửi mật khẩu mới',
      lead: 'Nhập email đã đăng ký. Mật khẩu mới được gửi tới email đó và dùng được trong một ngày; mật khẩu cũ vẫn dùng bình thường cho tới khi bạn vào bằng mật khẩu mới.',
      fields: [['email', 'Email', 'text', 'username']]
    },
    'change-password': {
      title: 'Đổi mật khẩu', button: 'Đổi mật khẩu',
      lead: 'Mật khẩu mới cần ít nhất 6 ký tự. Đổi xong, các máy khác phải đăng nhập lại.',
      fields: [['current', 'Mật khẩu hiện tại', 'password', 'current-password'],
        ['password', 'Mật khẩu mới', 'password', 'new-password'],
        ['password2', 'Nhập lại mật khẩu mới', 'password', 'new-password']]
    }
  };

  function passwordForm(kind) {
    var spec = PASSWORD_FORMS[kind];
    return '<p class="text-muted">' + esc(spec.lead) + '</p><form class="card card-body mb-3" method="post" data-auth-static="' +
      kind + '" novalidate>' + spec.fields.map(function (f) {
        return '<div class="mb-2"><input class="form-control" id="pages-' + f[0] + '" name="' + f[0] + '" type="' + f[2] +
          '" placeholder="' + esc(f[1]) + '" aria-label="' + esc(f[1]) + '" autocomplete="' + f[3] + '"' +
          (f[0] === 'email' ? ' inputmode="email"' : '') + '></div>';
      }).join('') + '<button type="submit" class="btn btn-primary">' + esc(spec.button) + '</button></form>';
  }

  function openPassword(kind) {
    var m = modalInstance(), host = body(), node = q(TITLE);
    if (!m || !host) return false;
    loadTurn += 1;
    if (node) node.textContent = PASSWORD_FORMS[kind].title;
    host.innerHTML = passwordForm(kind);
    showModal(m, host);
    return true;
  }

  var loadTurn = 0;                    // câu trả lời của lượt mở trước về muộn thì bỏ

  /* Biểu mẫu nằm sẵn trên trang tĩnh /login, /register: gắn cùng luật như trong cửa sổ nổi. */
  function dressStatic(host) {
    dropAvatarField(host);
    Array.prototype.forEach.call(host.querySelectorAll('form'), function (form) {
      var kind = form.getAttribute('data-auth-validate');
      if (kind) form.setAttribute('data-auth-static', kind);
    });
  }

  function loadFragment(host, url) {
    var turn = loadTurn += 1;
    if (/quen-mat-khau/.test(url)) { host.innerHTML = passwordForm('forgot'); focusIn(host); return Promise.resolve(); }
    host.innerHTML = '<div class="text-muted auth-wait' + (/register/.test(url) ? ' auth-wait-long' : '') + '">' + HINT + '</div>';
    return timed(global.fetch(fragmentPath(url), { method: 'GET' })).then(function (res) {
      if (!res.ok) throw new Error('static_' + res.status);
      return res.text();
    }).then(function (html) {
      if (turn !== loadTurn) return;
      host.innerHTML = html;
      dressStatic(host);
      var waiting = readWait();
      if (waiting && !waitCard()) {
        // Đang chờ bấm link mà mở lại cửa sổ: thẻ chờ phải còn đó, máy vẫn tự vào được.
        waitToken = waiting;
        host.insertBefore(staticWaitCard({ email: readWaitMail(), detail: waitDetail(readWaitMail()) }), host.firstChild);
        startActivationWait();
      }
      focusIn(host);
    }).catch(function () {
      if (turn === loadTurn) say('Không mở được biểu mẫu. Hãy kiểm tra mạng rồi thử lại.', 'alert-danger', function () { loadFragment(host, url); });
    });
  }

  /* Trang đầy đủ `/login/`, `/register/` trên Pages: GitHub Pages chặn POST vào tệp tĩnh, nên
     luồng gửi phải rẽ sang cầu nối ngay tại chỗ, y như trong popup. */
  function submitStatic(form) {
    var kind = form.getAttribute('data-auth-static') || form.getAttribute('data-auth-validate');
    var values = {};
    Array.prototype.forEach.call(
      ['name', 'email', 'current', 'password', 'password2'],
      function (key) {
        var el = inputOf(form, key);
        if (el) values[key] = el.value;
      });
    if (values.email) values.email = tidyEmail(values.email);
    tell(form, '');
    var free = busy(form);
    return postAuth(kind, values).then(function (d) {
      free();
      if (kind === 'change-password' && d && d.ok) {
        writeSession({ token: d.token, email: (d.user || {}).email, name: (d.user || {}).name });
        tell(form, d.detail, 'alert-success');
        form.reset();
        return;
      }
      if (kind === 'forgot' && d && !d.errors) return tell(form, d.detail, d.ok ? 'alert-success' : 'alert-warning');
      if (d && d.signed_in) {
        if (!writeSession({ token: d.token, email: (d.user || {}).email, name: (d.user || {}).name })) {
          return tell(form, MSG_STORE);
        }
        writeWait('');
        paintSignedIn(d.user);
        if (d.temp_password) remind(true);
        return finish('/', true);
      }
      if (d && d.pending) {
        // Chưa có phiên là ĐÚNG, không phải lỗi: biểu mẫu đổi thành thẻ chờ và vòng hỏi bắt đầu.
        waitToken = String(d.wait || '');
        writeWait(waitToken);
        writeWaitMail(((d.user || {}).email) || d.email || values.email || '');
        if (kind === 'register') mirrorRegister(((d.user || {}).email) || values.email || '', values.name);
        var host = form.parentNode;
        if (!host) return;
        var card = staticWaitCard({
          detail: d.detail, mail_preview: d.mail_preview,
          email: ((d.user || {}).email) || d.email || values.email
        });
        host.replaceChild(card, form);
        focusIn(card);
        startActivationWait();
        return;
      }
      var errors = (d && d.errors) || {};
      if (Object.keys(errors).length) return showErrors(form, errors);
      tell(form, (d && d.detail) || 'Gửi biểu mẫu không thành. Hãy thử lại.');
    }).catch(function (e) {
      free();
      tell(form, why(e));
    });
  }

  /** Ô "Hiện mật khẩu", nhắc Caps Lock, xoá câu lỗi khi đã sửa, và email mang theo giữa hai biểu mẫu. */
  var typedEmail = '';
  function assist(host) {
    if (!host || !host.querySelectorAll) return;
    Array.prototype.forEach.call(host.querySelectorAll('form'), function (form) {
      if (form.getAttribute('data-auth-assist') || !form.querySelectorAll) return;
      var secrets = form.querySelectorAll('input[type="password"]');
      var email = form.querySelector('input[name="email"]:not([type="hidden"])');
      form.setAttribute('data-auth-assist', '1');
      if (email && !email.value && typedEmail) email.value = typedEmail;
      form.addEventListener('input', function (ev) {
        var field = ev.target;
        if (field === email) typedEmail = field.value;
        var note = field.id && document.getElementById(field.id + '-error');
        if (note && note.parentNode) note.parentNode.removeChild(note);
        if (field.classList) field.classList.remove('is-invalid');
        field.removeAttribute('aria-invalid');
        field.removeAttribute('aria-describedby');
      });
      if (!secrets.length) return;
      var row = document.createElement('div');
      row.className = 'form-check mb-2';
      row.innerHTML = '<input class="form-check-input" type="checkbox"><label class="form-check-label small">Hiện mật khẩu</label>' +
        '<span class="small text-danger ms-2" role="status" data-caps hidden>Đang bật Caps Lock</span>';
      var box = row.firstChild, caps = row.lastChild;
      box.id = (secrets[0].id || 'auth') + '-show';
      box.nextSibling.setAttribute('for', box.id);
      box.addEventListener('change', function () {
        Array.prototype.forEach.call(secrets, function (f) { f.type = box.checked ? 'text' : 'password'; });
      });
      form.addEventListener('keyup', function (ev) {
        if (ev.getModifierState && ev.target.name && /password|current/.test(ev.target.name)) caps.hidden = !ev.getModifierState('CapsLock');
      });
      /* Gửi đi thì trả ô về dạng che, để trình duyệt vẫn mời lưu mật khẩu. */
      form.addEventListener('submit', function () { box.checked = false; Array.prototype.forEach.call(secrets, function (f) { f.type = 'password'; }); });
      var button = form.querySelector('button[type="submit"]');
      if (button) button.parentNode.insertBefore(row, button);
    });
  }

  /** Khoá nút và nói đang làm gì, trả về hàm mở lại. */
  function busy(form) {
    var button = form.querySelector('button[type=submit]');
    if (!button) return function () {};
    var label = button.textContent, held = document.activeElement;      // khoá nút là mất tiêu điểm, phím Esc hết tác dụng
    button.disabled = true;
    button.textContent = 'Đang gửi…';
    return function () {
      button.disabled = false;
      button.textContent = label;
      if (held && held.focus && document.body && document.body.contains && document.body.contains(held)) held.focus();
    };
  }

  /** Vừa vào bằng mật khẩu gửi qua thư: trang mở lại thì mời đặt mật khẩu riêng. */
  function remind(set) {
    try {
      if (set) return global.sessionStorage.setItem('softmath.mk-tam', '1');
      if (!global.sessionStorage.getItem('softmath.mk-tam')) return;
      global.sessionStorage.removeItem('softmath.mk-tam');
    } catch (e) { return; }
    openPassword('change-password');
    tell(body().querySelector('form'), 'Bạn vừa vào bằng mật khẩu gửi qua thư. Hãy đặt mật khẩu riêng của bạn.', 'alert-warning');
  }

  function bootStaticSession() {
    if (!bridgeReady()) return;
    var session = readSession();
    if (session && session.token) {
      paintSignedIn(session);
      Array.prototype.forEach.call(document.querySelectorAll('.fill form[data-auth-validate]'), function (form) {
        tell(form, 'Máy này đang dùng tài khoản ' + (session.email || '') + '. Muốn đổi thì đăng xuất ở góc phải trước.', 'alert-warning');
      });
      remind(false);
    }
    if (!session || !session.token) return;
    checkSession(session, false);
  }

  /* Một lần máy chủ nói "chưa thấy phiên" chưa đủ để xoá: kho của nó đọc trễ tới một phút giữa các vùng mạng,
     xoá ngay là vừa đăng nhập xong đã bị đăng xuất. Hỏi lại lần nữa rồi mới tin. */
  function checkSession(session, second) {
    authFetch('/api/me', { method: 'GET' }).then(function (res) {
      if (res.status === 401) {
        if (!second) { setTimeout(function () { checkSession(session, true); }, 8000); return null; }
        var now = readSession();
        if (now && now.token === session.token) { writeSession(null); paintSignedOut(); }
        return null;
      }
      return res.json();
    }).then(function (d) {
      if (d && d.signed_in) {
        writeSession({ token: session.token, email: d.user.email, name: d.user.name });
        paintSignedIn(d.user);
        if (d.prefs && typeof global.CustomEvent === 'function') {      // chọn lựa "Nhớ" của tài khoản: remember_settings.js
          document.dispatchEvent(new global.CustomEvent('account:prefs', { detail: d.prefs }));
        }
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
    nameLong: 'Họ và tên tối đa ' + NAME_MAX + ' ký tự.',
    emailAccent: 'Email không có dấu tiếng Việt. Hãy tắt bộ gõ tiếng Việt rồi gõ lại.',
    emailPhone: 'Ô này cần địa chỉ email, không dùng được số điện thoại.',
    passwordSimple: 'Mật khẩu này quá dễ đoán. Hãy chọn mật khẩu khác.',
    nameLink: 'Họ và tên không được chứa địa chỉ trang web.',
    nameReserved: 'Tên này dành cho quản trị viên. Hãy dùng tên của bạn.'
  };
  var INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\u00ad]/g;
  var CONTROL = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;
  var LINK_IN_NAME = /https?:|www\.|:\/\/|[\w-]+\.(?:com|net|org|vn|info|xyz|top|shop|site|online|club|link|io|me|co|app|page|dev|ru|cn)\b/i;
  var RESERVED_NAME = /^(?:quản trị viên|quan tri vien|admin|administrator)$/i;

  function tidyEmail(value) {
    var text = String(value || '').replace(INVISIBLE, '').trim().toLowerCase();
    var held = /<\s*([^<>\s]+@[^<>\s]+)\s*>/.exec(text);          // "Nguyễn An <an@example.com>" chép từ ứng dụng thư
    text = held ? held[1] : text.replace(/^mailto:/, '');
    return text.replace(/\s+/g, '').replace(/^[.,;:()<>"']+|[.,;:()<>"']+$/g, '');
  }

  var COMMON_PASSWORD = /^(?:123456|1234567|12345678|123456789|1234567890|654321|123123|abc123|123abc|password|qwerty|matkhau)$/;
  function tooSimple(password, email) {
    var text = String(password || '').trim().toLowerCase();
    return !text || /^(.)\1*$/.test(text) || COMMON_PASSWORD.test(text) || (Boolean(email) && text === email);
  }

  /* Đuôi thư hay gõ nhầm: hỏi lại một lần trước khi đăng ký, vì thư kích hoạt sẽ không bao giờ tới. */
  var TYPO = {
    'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.vn': 'gmail.com', 'gmail.com.vn': 'gmail.com',
    'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gamil.com': 'gmail.com',
    'gnail.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gmail.co': 'gmail.com', 'yahoo.con': 'yahoo.com',
    'yaho.com': 'yahoo.com', 'hotmail.con': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'outlook.con': 'outlook.com'
  };
  function betterEmail(email) {
    var parts = String(email || '').split('@');
    return parts.length === 2 && TYPO[parts[1]] ? parts[0] + '@' + TYPO[parts[1]] : '';
  }

  function nfc(value) {
    value = String(value || '');
    return value.normalize ? value.normalize('NFC') : value;
  }

  /** Đếm theo chữ như máy chủ: một biểu tượng cảm xúc là một. */
  function lengthOf(value) {
    return Array.from ? Array.from(value).length : value.length;
  }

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
    if (value.indexOf('@') > 64) return errors.email = MSG.emailFormat;
    if (!EMAIL_RE.test(value)) {
      errors.email = /^\+?[\d.-]{8,15}$/.test(value) ? MSG.emailPhone
        : (/[à-ỹđ]/.test(value) ? MSG.emailAccent : MSG.emailFormat);
    }
  }

  /* `minLen` = 0 với đăng nhập: tài khoản tạo từ trước có thể có mật khẩu ngắn hơn
     PASSWORD_MIN, chặn ở đây là tự khoá người thật (giống `_check_password` phía server). */
  function checkPassword(value, errors, minLen, email) {
    if (!value) return errors.password = MSG.passwordEmpty;
    if (minLen && lengthOf(value) < minLen) return errors.password = MSG.passwordShort;
    if (lengthOf(value) > PASSWORD_MAX) errors.password = MSG.passwordLong;
    else if (minLen && tooSimple(value, email)) errors.password = MSG.passwordSimple;
  }

  /* Luật thuần: vào {email, password, password2, name}, ra {tên trường: thông báo}.
     Tách khỏi DOM để test chạy đúng hàm này bằng node và đối chiếu từng ca với
     `auth_service.validate_login`/`validate_register` của Python. */
  function checkValues(kind, values) {
    var errors = {};
    var email = tidyEmail(values.email);
    var password = nfc(values.password);
    checkEmail(email, errors);
    checkPassword(password, errors, kind === 'register' ? PASSWORD_MIN : 0, email);
    if (kind !== 'register') return errors;
    var again = nfc(values.password2);
    if (!again) errors.password2 = MSG.password2Empty;
    else if (password && again !== password) errors.password2 = MSG.password2Match;
    var name = nfc(values.name).replace(INVISIBLE, '').replace(CONTROL, '').replace(/\s+/g, ' ').trim();
    if (lengthOf(name) > NAME_MAX) errors.name = MSG.nameLong;
    else if (LINK_IN_NAME.test(name)) errors.name = MSG.nameLink;
    else if (RESERVED_NAME.test(name)) errors.name = MSG.nameReserved;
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
    var better = kind === 'register' && !errors.email ? betterEmail(tidyEmail(valueOf(form, 'email'))) : '';
    if (better && form.getAttribute('data-email-checked') !== better) {
      form.setAttribute('data-email-checked', better);
      errors.email = 'Có phải ý bạn là ' + better + '? Hãy sửa lại; nếu địa chỉ đã đúng thì bấm Đăng ký lần nữa.';
    }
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
      if (input.removeAttribute) { input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); }
      if (!message || !input.parentNode) return;
      var note = document.createElement('div');
      note.className = 'text-danger small mt-1 auth-error';
      note.id = (input.id || 'auth-' + key) + '-error';
      note.setAttribute('role', 'alert');
      note.textContent = message;
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', note.id);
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
    var stop = global.AbortController ? new global.AbortController() : null;
    if (stop) init.signal = stop.signal;
    return timed(go(url, init)).then(function (res) {
      var ctype = (res.headers && res.headers.get('content-type')) || '';
      if (ctype.indexOf('application/json') < 0) {
        if (res.status >= 400) return { html: null, broken: true, message: 'Máy chủ đang gặp sự cố. Hãy thử lại sau ít phút.' };
        return { html: null, native: res.url || url };
      }
      return res.json().then(function (d) { return d || {}; });
    }).catch(function (e) {
      if (stop) stop.abort();              // gỡ luôn lớp phủ "đang tải" đang chờ lượt này
      throw e;
    });
  }

  function loadInto(url) {
    var host = body();
    if (!host) return;
    if (bridgeReady()) return loadFragment(host, url);
    var turn = loadTurn += 1;
    var again = function () { loadInto(url); };
    host.innerHTML = '<div class="text-muted auth-wait' + (/register/.test(url) ? ' auth-wait-long' : '') + '">' + HINT + '</div>';
    return request(url, { method: 'GET' }).then(function (d) {
      if (turn !== loadTurn) return;
      if (d && d.ok && d.html) {
        host.innerHTML = d.html;
        markFragment(host);
        return;
      }
      if (d && d.signed_in) return finish(d.redirect || '/', d.stay, d.page);
      say((d && (d.message || d.detail)) || 'Không mở được biểu mẫu.', 'alert-danger', again);
    }).catch(function (e) {
      if (turn === loadTurn) say(e && e.message === 'cham' ? MSG_SLOW : 'Không kết nối được máy chủ.', 'alert-danger', again);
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

  var gated = false;                   // cửa sổ mở từ nút dẫn tới trang khác: vào xong thì đi tiếp tới đó

  function gate(link) {
    var href = link.getAttribute('href');
    if (!href) return;
    var title = link.getAttribute('data-auth-gate') || 'Đăng nhập';
    request(href, { method: 'GET' }).then(function (d) {
      if (needsLogin(d)) { gated = true; return show(d.redirect, title); }
      global.location.assign(href);
    }).catch(function () {
      /* Không hỏi được server thì để trình duyệt đi tiếp — mất popup còn hơn mất trang. */
      global.location.assign(href);
    });
  }

  /* ---- Đăng nhập giữa chừng một biểu mẫu (31-12) ----
     Bấm gửi mới biết phải đăng nhập thì vào xong phải đứng NGUYÊN ở biểu mẫu ấy với mọi thứ đã nhập: chữ, ô chọn,
     tệp đính kèm, bản xem trước, tab đang mở. Tải lại trang không giữ nổi tệp và các phần do JS dựng, nên không
     tải lại: chỉ thay góc tài khoản, mã chống giả mạo và dấu chủ ngay trên trang đang mở. */
  var blocked = false;                 // cửa sổ này mở ra vì một lượt gửi bị chặn
  var touched = false;                 // người dùng đã nhập gì đó trên trang
  var lastAct = null;                  // ô cuối cùng được dùng trước khi cửa sổ mở
  var wiped = [];                      // ô bị JS của trang xoá trắng ngay lúc bấm gửi

  function pageField(node) {
    return !!(node && node.closest && /^(?:INPUT|TEXTAREA|SELECT)$/.test(node.tagName || '') && node.type !== 'hidden' &&
      !node.closest(MODAL + ', [data-auth-validate], [data-auth-wait]'));
  }

  function watchForms() {
    var note = function (ev) {
      if (ev.isTrusted === false || !pageField(ev.target)) return;
      touched = true;
      lastAct = ev.target;
    };
    document.addEventListener('input', note, true);
    document.addEventListener('change', note, true);
    /* Khung chat thường xoá ô nhập ngay khi gửi, trước lúc máy chủ trả lời "phải đăng nhập": nhớ lại chữ vừa bị xoá. */
    var act = function (ev) {
      if (ev.type === 'keydown' && ev.key !== 'Enter') return;
      var at = ev.target;
      if (!at || !at.closest || at.closest(MODAL)) return;
      if (ev.type === 'click' && !at.closest('button, input[type=submit], input[type=button], [role=button]')) return;
      var before = [].filter.call(document.querySelectorAll('textarea, input'), function (f) {
        return pageField(f) && f.value && ['checkbox', 'radio', 'file', 'button', 'submit', 'password'].indexOf(f.type) < 0;
      }).map(function (f) { return { f: f, v: f.value }; });
      var gone = function () { return before.filter(function (x) { return !x.f.value; }); };
      wiped = [];
      setTimeout(function () { wiped = gone(); }, 60);
      setTimeout(function () { if (!wiped.length) wiped = gone(); }, 600);
    };
    ['click', 'submit', 'keydown'].forEach(function (kind) { document.addEventListener(kind, act, true); });
  }

  function giveBack() {
    wiped.forEach(function (x) {
      if (x.f.value || !document.contains(x.f)) return;
      x.f.value = x.v;
      x.f.dispatchEvent(new global.Event('input', { bubbles: true }));
      lastAct = x.f;
    });
    wiped = [];
  }

  /** Thay mã chống giả mạo cũ ở mọi chỗ trang đang giữ: thẻ meta, ô ẩn, thuộc tính data-. */
  function renewCsrf(fresh) {
    var meta = document.querySelector('meta[name="csrf-token"]');
    var old = meta && meta.getAttribute('content');
    if (!fresh || !old || old === fresh) return;
    Array.prototype.forEach.call(document.querySelectorAll('input[type=hidden]'), function (f) {
      if (f.value === old) f.value = fresh;
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-csrf-token], [data-csrf]'), function (n) {
      ['data-csrf-token', 'data-csrf'].forEach(function (name) {
        if (n.getAttribute(name) === old) n.setAttribute(name, fresh);
      });
    });
    meta.setAttribute('content', fresh);
  }

  function settleHere(page) {
    page = page || {};
    var was = global.accountGuard ? global.accountGuard.owner() : '';
    if (was && page.mark && was !== page.mark) {          // người khác vào: trang đang mở là của người trước
      global.location.reload();
      return;
    }
    if (page.menu) {
      hideCornerLinks();
      dropShell();
      var host = document.createElement('div');
      host.innerHTML = page.menu;
      paintedShell = host.querySelector('.acct-shell');
      if (paintedShell && paintedLinks.length) paintedLinks[0].node.parentNode.insertBefore(paintedShell, paintedLinks[0].node);
    }
    renewCsrf(page.csrf);
    var mark = document.querySelector('meta[name="account-mark"]');
    if (mark && page.mark) mark.setAttribute('content', page.mark);
    if (global.accountGuard) global.accountGuard.follow(true);
    if (blocked) { giveBack(); calmRefusal(); }
    if (typeof global.CustomEvent === 'function') document.dispatchEvent(new global.CustomEvent('auth:signed-in', { detail: page }));
    var m = modalInstance(), box = body();
    if (page.ask && box) {
      var node = q(TITLE);
      if (node) node.textContent = 'Bài làm trước đó';
      box.innerHTML = page.ask;                  // hỏi ngay trong cửa sổ, biểu mẫu bên dưới còn nguyên
      wireGuestAsk(box);
      focusIn(box);
      return;
    }
    backToForm(m);
  }

  /* Lời báo lỗi của lượt bị chặn ("hãy đăng nhập", "tải lại trang") đã hết đúng: thay ngay tại chỗ nó đang hiện. */
  var refusal = '';

  function calmRefusal() {
    var said = refusal, root = document.querySelector('#page-body') || document.body;
    refusal = '';
    if (!said || said.length < 8 || !root || !document.createTreeWalker) return;
    var walk = document.createTreeWalker(root, 4), node, found = [];
    while ((node = walk.nextNode())) if (node.data.indexOf(said) >= 0) found.push(node);
    found.forEach(function (at) {
      at.data = at.data.replace(said, 'Bạn đã đăng nhập, hãy bấm gửi lại.');
      var bar = at.parentNode && at.parentNode.closest ? at.parentNode.closest('.alert-danger, .alert-warning') : null;
      if (bar) { bar.classList.remove('alert-danger', 'alert-warning'); bar.classList.add('alert-success'); }
    });
  }

  function backToForm(m, text) {
    blocked = false;
    opener = lastAct && document.contains(lastAct) ? lastAct : opener;
    allowClose = true;
    if (m) m.hide();
    toast((text || 'Đã đăng nhập.') + (touched ? ' Những gì bạn đã nhập vẫn còn, hãy bấm gửi lại.' : ''));
  }

  function toast(text) {
    if (!document.body) return;
    var old = document.querySelector('[data-auth-toast]');
    if (old) old.parentNode.removeChild(old);
    var box = document.createElement('div');
    box.className = 'alert alert-success py-2 auth-toast';
    box.setAttribute('role', 'status');
    box.setAttribute('data-auth-toast', '1');
    box.textContent = text;
    document.body.appendChild(box);
    setTimeout(function () { if (box.parentNode) box.parentNode.removeChild(box); }, 7000);
  }

  function wireGuestAsk(host) {
    var form = host.querySelector('form');
    if (!form) return;
    form.setAttribute('data-guest-ask', '1');
    var choice = 'sau';
    form.addEventListener('click', function (ev) {
      var button = ev.target && ev.target.closest ? ev.target.closest('button[name=chon]') : null;
      if (button) choice = button.value;
    });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      var data = new global.FormData(form);
      data.set('chon', choice);
      request(form.getAttribute('action'), { method: 'POST', body: data }, true).then(function (d) {
        /* Đề mở lúc còn là khách mà không nhận về tài khoản: mở lượt mới, đáp án có bản nháp điền lại. */
        if (choice !== 'co' && document.querySelector('form[data-answer-form], #exam-form')) {
          if (global.accountGuard) global.accountGuard.keepTyped();
          allowClose = true;
          global.location.reload();
          return;
        }
        backToForm(modalInstance(), (d && d.message) || '');
      }).catch(function (e) { tell(form, why(e)); });
    });
  }

  /** `stay`: ở lại đúng trang đang xem. `page`: phần góc trang của phiên mới (`routes/auth.py:_page_bits`). */
  function finish(url, stay, page) {
    var here = String(global.location.pathname || '');
    var formPage = !/^\/(?:login|register|quen-mat-khau|kich-hoat|bai-truoc)/.test(here);
    /* Trang chỉ mới có lời mời đăng nhập, chưa có biểu mẫu nào: phải tải lại mới hiện ra phần của tài khoản. */
    var empty = document.querySelector('[data-login-first]');
    if (formPage && !empty && (blocked || touched) && !gated && (page || bridgeReady())) return settleHere(page);
    var m = modalInstance();
    allowClose = true;
    if (m) m.hide();
    if (stay && formPage) {
      if (global.accountGuard) global.accountGuard.keepTyped();
      return global.location.reload();
    }
    global.location.assign(url);
  }

  function submit(form) {
    if (bridgeReady()) return submitStatic(form);
    var host = body();
    var data = new global.FormData(form);
    data.set('modal', '1');
    tell(form, '');
    var free = busy(form);
    return request(form.getAttribute('action') || global.location.href,
                   { method: 'POST', body: data }, true).then(function (d) {
      free();
      if (d && d.signed_in) return finish(d.redirect || '/', d.stay, d.page);
      if (d && d.ok && d.html) {
        host.innerHTML = d.html;
        markFragment(host);
        return;
      }
      if (d && d.native) return finish(d.native);
      if (d && d.ok && d.redirect) return finish(d.redirect);
      tell(form, (d && (d.message || d.detail)) || 'Gửi biểu mẫu không thành. Hãy thử lại.');
    }).catch(function (e) {
      free();
      tell(form, why(e));
    });
  }

  /* Bấm lỡ ra ngoài cửa sổ khi đã gõ dở thì giữ lại; nút ✕ và phím Esc vẫn đóng như thường. */
  var allowClose = false, opener = null, pressedOutside = false;
  function dirty() {
    var host = body(), inputs = host && host.querySelectorAll ? host.querySelectorAll('input:not([type=hidden])') : [];
    return [].some.call(inputs, function (f) { return f.value && f.value !== f.defaultValue; });
  }

  function wireModal(node) {
    if (node.getAttribute('data-auth-wired')) return;
    node.setAttribute('data-auth-wired', '1');
    node.addEventListener('mousedown', function (ev) { pressedOutside = ev.target === node; });
    node.addEventListener('keydown', function () { pressedOutside = false; });
    node.addEventListener('hide.bs.modal', function (ev) {
      if (pressedOutside && !allowClose && dirty()) ev.preventDefault();
      pressedOutside = false;
    });
    node.addEventListener('shown.bs.modal', function () { focusIn(body()); });
    node.addEventListener('hidden.bs.modal', function () {
      loadTurn += 1;
      if (opener && opener.focus && document.contains(opener)) opener.focus();
      opener = null;
    });
  }

  function showModal(m, host) {
    var node = q(MODAL);
    allowClose = false;
    if (node) wireModal(node);
    m.show();
    if (node && node.classList && node.classList.contains('show')) focusIn(host);
  }

  /* Mở popup rồi tải mảnh biểu mẫu vào. Tách khỏi `link` vì hai lối vào khác nhau đưa tới
     đây: link mang `data-auth-modal` (chính href là biểu mẫu) và lượt hỏi của nút "Làm đề"
     (href do server trả trong `redirect`). */
  function show(url, title) {
    var node = q(TITLE);
    var m = modalInstance();
    if (!url || !m) return false;
    if (node) node.textContent = title || 'Tài khoản';
    showModal(m, body());
    loadInto(url + (url.indexOf('?') >= 0 ? '&' : '?') + 'modal=1');
    return true;
  }

  /** Đang đứng ở đúng trang có biểu mẫu ấy: đưa con trỏ vào đó thay vì mở bản thứ hai chồng lên. */
  function formHere(href) {
    var kind = /register/.test(href) ? 'register' : (/login/.test(href) ? 'login' : '');
    var form = kind && document.querySelector('form[data-auth-validate="' + kind + '"]');
    return form && !(form.closest && form.closest(MODAL)) ? form : null;
  }

  function open(link) {
    var inside = link.closest && link.closest(MODAL);
    var held = inside ? null : formHere(link.getAttribute('href') || '');
    if (held) { focusIn(held); return true; }
    if (!inside) { opener = link; gated = false; }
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
      var change = ev.target && ev.target.closest ? ev.target.closest('a[data-auth-password]') : null;
      if (change && bridgeReady()) {
        ev.preventDefault();
        ev.stopPropagation();
        openPassword('change-password');
        return;
      }
      var out = ev.target && ev.target.closest ? ev.target.closest('a[data-auth-signout]') : null;
      if (out && bridgeReady()) {
        ev.preventDefault();
        ev.stopPropagation();
        signOut();
      }
      return;
    }
    if (!usable()) return;
    if (bridgeReady() && /quen-mat-khau/.test(link.getAttribute('href') || '')) {
      ev.preventDefault();
      ev.stopPropagation();
      return openPassword('forgot');
    }
    ev.preventDefault();
    ev.stopPropagation();
    /* `preventDefault` chạy TRƯỚC khi biết kết quả lượt hỏi: `gate()` tự lo phần điều hướng
       còn lại (`location.assign`) nên không có trường hợp click bị nuốt mà trang không đi. */
    if (link.hasAttribute('data-auth-gate')) return gate(link);
    return open(link);
  }

  function onSubmit(ev) {
    var form = ev.target && ev.target.closest ? ev.target.closest('form') : null;
    if (!form || form.hasAttribute('data-guest-ask')) return;      // câu hỏi "bài trước": wireGuestAsk lo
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
      if (bridgeReady() && (kind || form.getAttribute('data-auth-static'))) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        submitStatic(form);
      } else if (kind) {
        form.setAttribute('aria-busy', 'true');         // trang đầy đủ: nút khoá tới khi trang mới hiện
        setTimeout(function () { busy(form); }, 0);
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
  var WAIT_LIFE_MS = 60 * 60000; // chờ một giờ (thư chậm hay ở Thư rác), sau đó dừng và nói ra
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
    if (data && data.email) {
      var who = document.createElement('div');
      who.className = 'small text-muted';
      who.textContent = 'Tài khoản: ' + data.email;
      box.appendChild(who);
    }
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
    var quit = document.createElement('button');
    quit.type = 'button';
    quit.className = 'btn btn-link btn-sm';
    quit.textContent = 'Không phải tôi, thôi chờ';
    quit.addEventListener('click', function () {
      stopActivationWait();
      writeWait('');
      waitToken = '';
      if (box.parentNode) box.parentNode.removeChild(box);
    });
    box.appendChild(quit);
    return box;
  }

  function waitDetail(mail) {
    return 'Máy này vẫn đang chờ Anh/Chị bấm link kích hoạt' + (mail ? ' trong thư gửi tới ' + mail : '') + '…';
  }

  function resendActivation(card, email) {
    if (!email) {
      waitNote(card, 'Hãy điền lại email vào ô đăng ký rồi bấm Gửi lại mã.');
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
        detail: waitDetail(readWaitMail()), email: readWaitMail(),
        heading: 'Đang chờ Anh/Chị bấm link kích hoạt'
      }),
      document.body.firstChild);
    startActivationWait();
  }

  function waitOnce() {
    var card = waitCard();
    if (!card) return stopActivationWait();
    if (Date.now() > waitUntil) {
      waitNote(card, 'Máy này đã ngừng chờ. Bấm link trong thư xong thì tải lại trang này, hoặc đăng nhập bằng mật khẩu.');
      return stopActivationWait();
    }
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
            var held = readSession();
            if (held && held.token) {              // thẻ khác đã có người dùng: không giật phiên của họ
              waitNote(card, 'Tài khoản đã kích hoạt. Máy này đang dùng tài khoản ' + (held.email || 'khác') + '; muốn đổi thì đăng xuất trước.');
              writeWait('');
              return;
            }
            if (!writeSession({ token: d.token, email: (d.user || {}).email, name: (d.user || {}).name })) {
              waitNote(card, 'Tài khoản đã kích hoạt. ' + MSG_STORE);
              return;
            }
          }
          writeWait('');
          if ((d.page || bridgeReady()) && (blocked || touched) && !gated && !document.querySelector('[data-login-first]')) {
            if (d.token) paintSignedIn(d.user || {});
            return finish(d.redirect || '/', true, d.page);
          }
          if (card.closest && card.closest(MODAL) && !(q(MODAL).classList || { contains: function () { return true; } }).contains('show')) {
            // Người ta đã đóng cửa sổ và đang làm việc khác: đừng tải lại trang dưới tay họ.
            paintSignedIn(d.user || {});
            return;
          }
          if (d.stay !== undefined) return finish(d.redirect || '/', d.stay);
          if (/^\/(?:login|register)/.test(String(global.location.pathname || ''))) return global.location.assign(d.redirect || '/');
          if (global.accountGuard) global.accountGuard.keepTyped();
          global.location.reload();
          return;
        }
        if (status === 'none' || status === 'gone') {          // phiên này không còn chờ nữa
          writeWait('');
          waitNote(card, status === 'gone' ? 'Lượt đăng ký này đã bị huỷ hoặc xoá. Hãy đăng ký lại nếu cần.'
            : 'Máy này không còn chờ nữa. Hãy đăng nhập bằng email và mật khẩu.');
          return stopActivationWait();
        }
        if (status === 'expired') {
          writeWait('');
          // Mã đã hết hạn thì hỏi thêm chỉ tổ chờ oan: dừng vòng, hàng chữ đổi sang đường
          // kế tiếp là nút "Gửi lại mã" ngay dưới thẻ.
          waitNote(card, 'Link kích hoạt này đã hết hạn. Hãy bấm "Gửi lại mã" để lấy link mới.');
          return stopActivationWait();
        }
        if (status === 'offline') {
          waitDelay = Math.min(WAIT_MAX_MS, waitDelay * 2);   // kênh chậm: lùi ra, giữ nguyên chữ
        } else {
          // Hai phút đầu hỏi dày, sau đó thưa dần: thư tới chậm thì cũng chẳng cần biết ngay từng giây.
          waitDelay = WAIT_LIFE_MS - (waitUntil - Date.now()) > 120000 ? Math.min(WAIT_MAX_MS, waitDelay + 2000) : WAIT_STEP_MS;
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
    if (bridgeReady() && document.querySelectorAll) {
      Array.prototype.forEach.call(document.querySelectorAll('.fill'), function (host) {
        if (host.querySelector('form[data-auth-validate]')) dressStatic(host);
      });
    }
    var page = document.querySelector ? document.querySelector('.fill form[data-auth-validate]') : null;
    if (page) {
      if (global.navigator && global.navigator.cookieEnabled === false) tell(page, MSG_STORE, 'alert-warning');
      focusIn(page.closest('.fill'));
    }
    Array.prototype.forEach.call(document.querySelectorAll ? document.querySelectorAll('form[action$="mat-khau"]') : [], function (form) { assist(form.parentNode); });
    /* Ảnh đại diện hỏng hay đã mất: hiện chữ cái đầu của tên. */
    document.addEventListener('error', function (ev) {
      var img = ev.target;
      if (!img || img.tagName !== 'IMG' || !img.closest || !img.closest('.acct-avatar')) return;
      var letter = document.createElement('span');
      letter.className = 'acct-initial';
      letter.textContent = img.getAttribute('alt') || '?';
      img.parentNode.replaceChild(letter, img);
    }, true);
    watchForms();
    startActivationWait();
    if (bridgeReady() && global.location.hash === '#quen-mat-khau') openPassword('forgot');
    // Trang tĩnh còn thêm lối F5: thẻ chờ do JS dựng nên phải dựng lại từ chìa đã lưu.
    resumeStaticWait();
  }

  /** Một lượt gửi vừa bị chặn vì chưa đăng nhập: mở cửa sổ ngay trên biểu mẫu, trả lại chữ trang đã xoá. */
  global.authModalOpen = function (url, title, quiet) {
    /* `quiet`: trang tự hỏi dữ liệu lúc mở chứ người dùng chưa gửi gì, vào xong cứ tải lại cho đủ phần của họ. */
    blocked = !quiet;
    gated = false;
    if (blocked) {
      giveBack();
      setTimeout(function () { if (blocked) giveBack(); }, 700);      // đóng cửa sổ không đăng nhập thì chữ cũng còn
    }
    var node = q(MODAL);
    if (node && node.classList && node.classList.contains('show')) return true;       // đang mở rồi
    return usable() ? show(url, title) : false;
  };

  /* Mọi lượt gọi máy chủ của mọi chức năng đi qua `fetch`: gặp câu trả lời "phải đăng nhập" thì mở cửa sổ tại đây,
     khỏi trông vào từng chức năng nhớ tự mở. Câu trả lời vẫn về nguyên vẹn cho nơi gọi. */
  function watchFetch() {
    if (typeof global.fetch !== 'function' || global.fetch.authWatched || !global.document) return;
    var plain = global.fetch;
    var watched = function (input, init) {
      var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      var going = plain.apply(global, arguments);
      if (method === 'GET' || !going || !going.then) return going;            // hỏi thăm ngầm thì không mở cửa sổ
      return going.then(function (res) {
        var type = (res && [400, 401, 403].indexOf(res.status) >= 0 && res.headers && res.headers.get &&
                    res.headers.get('content-type')) || '';
        if (type.indexOf('json') < 0 || typeof res.clone !== 'function') return res;
        return res.clone().json().then(function (d) {
          /* Trang mở lúc còn đăng nhập mà phiên đã hết: máy chủ chê mã cũ. Vào lại tại chỗ là có mã mới. */
          var expired = d && d.error === 'csrf_invalid' && global.accountGuard && global.accountGuard.owner();
          if (needsLogin(d) || expired) refusal = String(d.message || d.detail || '');
          if (needsLogin(d) || expired) global.authModalOpen((d && d.redirect) || '/login?lai=1', 'Đăng nhập');
          return res;
        }).catch(function () { return res; });
      });
    };
    watched.authWatched = true;
    global.fetch = watched;
  }

  watchFetch();

  /* Luật thuần của nhánh tĩnh, bóc ra cho test chạy bằng node trên giá trị thật (đối chiếu với
     bước xuất Pages và wrangler.toml), không phải đọc chuỗi trong file. */
  global.authStatic = {
    ready: bridgeReady,
    fragmentPath: fragmentPath,
    apiBase: apiBase,
    sessionKey: SESSION_KEY,
    recheck: function () { var s = readSession(); if (s && s.token) checkSession(s, false); },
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
