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
    if (!link || !usable()) return;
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
    if (!q(MODAL) || !form.closest(MODAL)) return;
    if (!usable()) return;
    ev.preventDefault();
    ev.stopPropagation();
    submit(form);
  }

  function autowire() {
    if (typeof global.fetch !== 'function') return;
    document.addEventListener('click', onClick, true);
    document.addEventListener('submit', onSubmit, true);
  }

  global.authModalOpen = function (url, title) {
    return show(url, title);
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
