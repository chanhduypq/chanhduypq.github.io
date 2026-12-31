/* Dữ liệu trình duyệt cất cho TỪNG tài khoản (30-12).

   Khung Trợ giúp, bài thi làm dở, câu đang gõ… nằm trong bộ nhớ của trình duyệt và trước đây không ghi tên
   chủ: máy dùng chung thì em ngồi sau đọc được câu hỏi của em ngồi trước, còn được mời "lấy lại bài đang làm".
   Tệp này nạp ĐẦU TIÊN: thấy chủ đã đổi thì cất riêng phần của người trước và trả lại phần của người đang vào.

   Chủ lấy từ <meta name="account-mark"> (ứng dụng) hoặc phiên trong localStorage (trang web tĩnh). */
(function (global) {
  'use strict';
  var OWNER = 'softmath.chu', STASH = 'softmath.cat:', SESSION = 'softmath.auth', TYPED = 'softmath.dang-go';
  var LOCAL = ['chatAssistant.turns.v1', 'softmath-exam-', 'sm_choice.v1.'];
  var TAB = ['ps-tep', 'ps-cau-dang-cho', 'ps-nhap', 'soft-math-video-job', 'sm-on-', 'softmath-exam-'];
  var doc = global.document;

  function store(kind) {
    try { return global[kind] || null; } catch (e) { return null; }
  }

  function sessionOwner(raw) {
    try { return String((JSON.parse(raw || 'null') || {}).email || '').toLowerCase(); } catch (e) { return ''; }
  }

  function owner() {
    var meta = doc && doc.querySelector ? doc.querySelector('meta[name="account-mark"]') : null;
    var mark = meta && meta.getAttribute ? meta.getAttribute('content') : '';
    if (mark) return mark;
    var s = store('localStorage');
    try { return s ? sessionOwner(s.getItem(SESSION)) : ''; } catch (e) { return ''; }
  }

  function take(s, prefixes) {
    var out = {}, names = [], i;
    for (i = 0; i < s.length; i += 1) names.push(s.key(i));
    names.forEach(function (name) {
      if (!name || !prefixes.some(function (p) { return name.indexOf(p) === 0; })) return;
      out[name] = s.getItem(name);
      s.removeItem(name);
    });
    return out;
  }

  function put(s, held) {
    Object.keys(held || {}).forEach(function (name) {
      if (s.getItem(name) === null) s.setItem(name, held[name]);
    });
  }

  /** Đổi chủ: khách vừa đăng nhập thì giữ bài đang làm (vẫn là người ấy), còn lại thì đổi ngăn. */
  function settle(same) {
    var s = store('localStorage'), t = store('sessionStorage');
    if (!s) return false;
    try {
      var now = owner(), before = s.getItem(OWNER) || '';
      if (now === before) return false;
      if (before) {
        var held = {l: take(s, LOCAL), t: t ? take(t, TAB) : {}};
        s.setItem(STASH + before, JSON.stringify(held));
      } else if (!same) {
        s.removeItem(LOCAL[0]);             // trò chuyện của khách: có thể là bạn khác vừa ngồi máy này
      }
      if (now) {
        var back = JSON.parse(s.getItem(STASH + now) || 'null');
        if (back) { put(s, back.l); if (t) put(t, back.t); s.removeItem(STASH + now); }
        s.setItem(OWNER, now);
      } else {
        s.removeItem(OWNER);
      }
      return true;
    } catch (e) {
      try { take(s, LOCAL); if (t) take(t, TAB); } catch (e2) { /* bộ nhớ bị chặn: không có gì để lộ */ }
      return true;
    }
  }

  /* ---- Biểu mẫu đang điền dở khi phải RỜI trang để đăng nhập: về lại trang thì điền lại. ----
     Đăng nhập bằng cửa sổ nổi thì trang không tải lại (static/js/auth_modal.js), nên phần này chỉ dành cho
     lượt gửi bị máy chủ chuyển thẳng sang /login và cho trang đăng ký chờ kích hoạt. */
  var LIFE_MS = 30 * 60000;

  function fields() {
    return [].filter.call(doc.querySelectorAll('textarea, select, input'), function (f) {
      return (f.id || f.name) && !f.readOnly &&
        ['hidden', 'password', 'file', 'submit', 'button', 'reset', 'image'].indexOf(f.type) < 0 &&
        !(f.closest && f.closest('#auth-modal, [data-auth-validate], [data-auth-wait]'));
    });
  }

  function isBox(f) { return f.type === 'checkbox' || f.type === 'radio'; }

  function nameOf(f) {
    return (f.id ? '#' + f.id : 'n:' + f.name) + (isBox(f) ? '=' + f.value : '');
  }

  function defaultOf(f) {
    if (f.tagName !== 'SELECT') return f.defaultValue;
    for (var i = 0; i < f.options.length; i += 1) if (f.options[i].defaultSelected) return f.options[i].value;
    return f.options.length ? f.options[0].value : '';
  }

  function edited(f) {
    return isBox(f) ? f.checked !== f.defaultChecked : String(f.value) !== String(defaultOf(f));
  }

  function keepTyped() {
    var t = store('sessionStorage'), out = {};
    fields().forEach(function (f) { if (edited(f)) out[nameOf(f)] = isBox(f) ? f.checked : f.value; });
    if (!t || !Object.keys(out).length) return;
    try {
      t.setItem(TYPED, JSON.stringify({p: global.location.pathname, t: Date.now(), g: !owner(), v: out}));
    } catch (e) { /* hết chỗ */ }
  }

  function restoreTyped() {
    var t = store('sessionStorage'), held = null, here = global.location.pathname;
    if (!t || /^\/(?:login|register|quen-mat-khau|kich-hoat|bai-truoc)/.test(here)) return;      // đang trên đường đăng nhập
    try { held = JSON.parse(t.getItem(TYPED) || 'null'); if (held) t.removeItem(TYPED); } catch (e) { return; }
    if (!held || held.p !== here || Date.now() - Number(held.t || 0) > LIFE_MS || (held.g && !owner())) return;
    /* Chọn lớp có thể dựng lại danh sách bài: điền ô chọn trước, rồi các ô còn lại, rồi rà lại một lượt. */
    var fill = function () {
      fields().forEach(function (f) {
        var value = held.v[nameOf(f)];
        if (value === undefined || edited(f)) return;
        if (isBox(f)) { if (f.checked === value) return; f.checked = value; }
        else { if (f.value === value) return; f.value = value; if (f.value !== value) { f.value = defaultOf(f); return; } }
        ['input', 'change'].forEach(function (kind) { f.dispatchEvent(new global.Event(kind, {bubbles: true})); });
      });
    };
    fill();
    setTimeout(fill, 700);
  }

  /* ---- Thẻ khác vừa đổi tài khoản: trang này đang hiện dữ liệu của người cũ. ---- */
  function warn() {
    if (!doc.body || doc.querySelector('[data-account-changed]')) return;
    var bar = doc.createElement('div');
    bar.className = 'alert alert-warning py-2 mb-0 text-center account-changed';
    bar.setAttribute('role', 'alert');
    bar.setAttribute('data-account-changed', '1');
    var text = doc.createElement('span');
    text.textContent = 'Tài khoản trên máy này vừa đổi ở thẻ khác. Tải lại trang rồi hãy làm tiếp. ';
    var button = doc.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-warning btn-sm';
    button.textContent = 'Tải lại trang';
    button.addEventListener('click', function () { global.location.reload(); });
    bar.appendChild(text);
    bar.appendChild(button);
    doc.body.insertBefore(bar, doc.body.firstChild);
  }

  var mine = owner(), changed = false;
  /* Trang tĩnh của người đã đăng nhập: giấu hai nút Đăng nhập/Đăng ký ngay từ nét vẽ đầu, tránh nháy rồi đổi. */
  if (mine.indexOf('@') > 0 && doc.documentElement.classList) doc.documentElement.classList.add('signed-in-hint');
  settle();
  if (global.addEventListener) {
    global.addEventListener('storage', function (ev) {
      if (ev.key !== OWNER && ev.key !== SESSION) return;
      var next = ev.key === SESSION ? sessionOwner(ev.newValue) : String(ev.newValue || '');
      if (next === mine) return;
      changed = true;
      warn();
    });
  }
  if (doc && doc.addEventListener) {
    doc.addEventListener('DOMContentLoaded', function () { setTimeout(restoreTyped, 300); });
    /* Khách gửi biểu mẫu theo lối thường của trình duyệt: máy chủ có thể trả về trang đăng nhập. */
    doc.addEventListener('submit', function (ev) {
      var form = ev.target;
      if (ev.defaultPrevented || owner() || !form || String(form.method).toLowerCase() !== 'post') return;
      if (form.closest && form.closest('#auth-modal, .fill form[data-auth-validate], .acct-logout')) return;
      keepTyped();
    });
  }

  global.accountGuard = {
    settle: settle, owner: owner, keepTyped: keepTyped,
    /* Phiên đổi ngay tại trang này (đăng nhập, đăng xuất): đừng tự cảnh báo chính mình. */
    /* `same`: vẫn người đang ngồi máy vừa đăng nhập tại chỗ, đừng dọn cuộc trò chuyện họ đang viết. */
    follow: function (same) { mine = owner(); changed = false; settle(same); },
    changed: function () { return changed; }
  };
})(window);
