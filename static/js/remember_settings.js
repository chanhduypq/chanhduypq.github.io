/* Mục "Cài đặt" trong bảng xổ xuống của tài khoản (yêu cầu 31-12): đã bấm "Nhớ" ở hộp thoại nào thì đổi lại
   được ngay tại đây.

   Chỉ hiện khi có chọn lựa đang được nhớ, và hiện NGAY lúc vừa bấm "Nhớ", không đợi tải lại trang. Chạy cả
   trong ứng dụng (`/api/nho-chon`) lẫn trên trang web tĩnh (Worker `/api/prefs`); cả hai đều đi theo tài khoản.
   Danh sách hộp thoại và nhãn do máy chủ in ra (`#remember-dialogs`, từ services/user_pref.py). */
(function (global) {
  'use strict';
  var doc = global.document;
  var PREFIX = 'sm_choice.v1.', SAFE = /^[A-Za-z0-9_-]{1,40}$/, ASK = '';
  var SAVE_URL = '/api/nho-chon', FORGET_URL = '/so-thich/quen';
  if (!doc || !doc.addEventListener) return;

  function json(id) {
    var node = doc.getElementById(id);
    try { return JSON.parse((node && node.textContent) || 'null'); } catch (e) { return null; }
  }

  var dialogs = [], held = {};

  function onServer() {
    var mark = doc.querySelector('meta[name="account-mark"]');
    return !!(mark && mark.getAttribute('content'));
  }

  function local(scope, value) {
    try {
      var s = global.localStorage;
      if (value === undefined) return s.getItem(PREFIX + scope) || '';
      if (value) s.setItem(PREFIX + scope, value); else s.removeItem(PREFIX + scope);
    } catch (e) { /* trình duyệt chặn bộ nhớ */ }
    return '';
  }

  function hasChoice(dialog, value) {
    return SAFE.test(value) && dialog.choices.some(function (c) { return c[0] === value; });
  }

  /* ---------------- trang web tĩnh: chọn lựa đi theo tài khoản ----------------
     Trình duyệt giữ một bản để dùng ngay; `~` ghi lần đồng bộ cuối {t: giờ của Worker, d: còn nợ một lượt gửi}.
     Kho của Worker đọc trễ tới một phút, nên bản đọc về cũ hơn `t` thì bỏ qua, đừng đè chọn lựa vừa đổi. */
  function webSession() {
    var auth = global.authStatic, s = auth && auth.ready && auth.ready() ? auth.read() : null;
    return !onServer() && s && s.token ? s : null;
  }

  function mark(next) {
    if (next) { local('~', JSON.stringify(next)); return next; }
    try { return JSON.parse(local('~') || 'null') || { t: 0 }; } catch (e) { return { t: 0 }; }
  }

  function localMap() {
    var map = {};
    dialogs.forEach(function (d) { var v = local(d.scope); if (hasChoice(d, v)) map[d.scope] = v; });
    return map;
  }

  /** Đưa cả bản đang nhớ lên tài khoản. Hỏng thì ghi nợ, lần mở trang sau gửi lại. */
  function push() {
    var s = webSession();
    if (!s) return Promise.resolve(true);
    var was = mark({ t: mark().t, d: 1 });
    return global.fetch(global.authStatic.apiBase() + '/api/prefs', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.token },
      body: JSON.stringify({ m: localMap() })
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (!d || !d.ok) return false;
      mark({ t: Math.max(Number(d.t) || 0, was.t) });
      return true;
    }).catch(function () { return false; });
  }

  function pull(prefs) {
    if (!webSession() || !prefs || !prefs.m) return;
    var mine = mark(), mineMap = localMap(), theirs = Number(prefs.t) || 0;
    if (mine.d) { push(); return; }
    if (theirs > mine.t) {
      var extra = false;
      dialogs.forEach(function (d) {
        var v = String(prefs.m[d.scope] || '');
        if (hasChoice(d, v)) mirror(d.scope, v);
        else if (mineMap[d.scope] && mine.t) mirror(d.scope, '');        // đã bỏ nhớ ở máy khác
        else if (mineMap[d.scope]) extra = true;                         // nhớ lúc chưa đăng nhập: góp vào tài khoản
      });
      mark({ t: theirs });
      if (extra) push();
      if (global.RememberChoice) global.RememberChoice.refreshAll();
      paint();
    } else if (!mine.t && Object.keys(mineMap).length) push();
  }

  /** Giá trị đang nhớ: tài khoản trước, trình duyệt sau (chọn lúc chưa đăng nhập). */
  function current(dialog) {
    var value = (onServer() && held[dialog.scope]) || local(dialog.scope);
    return hasChoice(dialog, value) ? value : '';
  }

  function remembered() { return dialogs.filter(current); }

  /* ---------------- mục trong bảng xổ xuống ---------------- */
  function paint() {
    var menu = doc.getElementById('acct-menu');
    if (!menu) return;
    var item = menu.querySelector('[data-prefs-open]'), any = remembered().length > 0;
    if (item) { item.hidden = !any; return; }
    var logout = menu.querySelector('.acct-logout');
    if (!any || !logout) return;
    /* Trang tĩnh không có trang /so-thich: dùng nút, vì link "#" bị app_bridge.js hiểu là mở lại trang này. */
    item = doc.createElement(onServer() ? 'a' : 'button');
    if (onServer()) item.href = '/so-thich'; else item.type = 'button';
    item.className = 'dropdown-item acct-item';
    item.setAttribute('data-prefs-open', '1');
    item.title = 'Đổi những chọn lựa đã nhớ';
    item.textContent = 'Cài đặt';
    var before = logout.previousElementSibling && logout.previousElementSibling.tagName === 'HR'
      ? logout.previousElementSibling : logout;
    menu.insertBefore(item, before);
  }

  /* ---------------- cửa sổ đổi chọn lựa ---------------- */
  function el(tag, cls, text) {
    var node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }

  function option(dialog, value, label, now) {
    var row = el('div', 'form-check'), id = 'nho-' + dialog.scope + '-' + (value || 'hoi');
    var input = el('input', 'form-check-input');
    input.type = 'radio'; input.name = 'nho-' + dialog.scope; input.value = value; input.id = id;
    input.checked = value === now; input.defaultChecked = value === now;
    var text = el('label', 'form-check-label', label);
    text.htmlFor = id;
    row.appendChild(input); row.appendChild(text);
    return row;
  }

  function build() {
    var old = doc.getElementById('prefs-modal');
    if (old) return old;
    var modal = el('div', 'modal fade');
    modal.id = 'prefs-modal'; modal.tabIndex = -1;
    modal.setAttribute('aria-labelledby', 'prefs-title');
    modal.setAttribute('aria-hidden', 'true');
    var box = el('div', 'modal-dialog modal-dialog-centered modal-dialog-scrollable'), form = el('form', 'modal-content');
    form.id = 'prefs-form';
    var head = el('div', 'modal-header'), title = el('h5', 'modal-title', 'Cài đặt'), x = el('button', 'btn-close');
    title.id = 'prefs-title'; x.type = 'button';
    x.setAttribute('data-bs-dismiss', 'modal'); x.setAttribute('aria-label', 'Đóng');
    head.appendChild(title); head.appendChild(x);
    var foot = el('div', 'modal-footer'), no = el('button', 'btn btn-secondary btn-sm', 'Đóng'), yes = el('button', 'btn btn-primary btn-sm', 'Lưu');
    no.type = 'button'; no.setAttribute('data-bs-dismiss', 'modal'); yes.type = 'submit';
    foot.appendChild(no); foot.appendChild(yes);
    var body = el('div', 'modal-body'); body.id = 'prefs-body';
    form.appendChild(head); form.appendChild(body); form.appendChild(foot);
    box.appendChild(form); modal.appendChild(box); doc.body.appendChild(modal);
    form.addEventListener('submit', function (ev) { ev.preventDefault(); ev.stopPropagation(); submit(form, yes); });
    return modal;
  }

  function fill(body) {
    while (body.firstChild) body.removeChild(body.firstChild);
    var list = remembered();
    body.appendChild(el('p', 'text-muted small', list.length
      ? 'Những chọn lựa bạn đã bấm "Nhớ". Đổi lại ở đây rồi bấm Lưu.' : 'Hiện chưa có chọn lựa nào được nhớ.'));
    list.forEach(function (dialog) {
      var now = current(dialog), set = el('fieldset', 'prefs-group');
      set.setAttribute('data-scope', dialog.scope);
      set.appendChild(el('legend', '', dialog.label));
      if (dialog.feature) set.appendChild(el('p', 'text-muted small mb-1', dialog.feature));
      dialog.choices.forEach(function (c) { set.appendChild(option(dialog, c[0], c[1], now)); });
      set.appendChild(option(dialog, ASK, 'Không nhớ nữa, lần sau hỏi lại tôi', now));
      body.appendChild(set);
    });
  }

  function say(body, text, bad) {
    var note = body.querySelector('[data-prefs-note]');
    if (!note) {
      note = el('div'); note.setAttribute('data-prefs-note', '1'); note.setAttribute('role', 'status');
      body.insertBefore(note, body.firstChild);
    }
    note.className = 'alert py-2 ' + (bad ? 'alert-danger' : 'alert-success');
    note.textContent = text;
  }

  function open() {
    var modal = build();
    fill(doc.getElementById('prefs-body'));
    if (!global.bootstrap || !global.bootstrap.Modal) return false;
    global.bootstrap.Modal.getOrCreateInstance(modal).show();
    return true;
  }

  function token() {
    var meta = doc.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute('content') || '' : '';
  }

  function send(scope, value) {
    if (!onServer()) return Promise.resolve(true);
    var init = value
      ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scope: scope, choice: value }) }
      : { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'scope=' + encodeURIComponent(scope) };
    init.method = 'POST'; init.credentials = 'same-origin';
    init.headers['X-CSRF-Token'] = token();
    return global.fetch(value ? SAVE_URL : FORGET_URL, init).then(function (r) { return r.ok; });
  }

  /** Hộp thoại của chính trang này (nếu có) đổi theo ngay. */
  function mirror(scope, value) {
    local(scope, value);
    if (value) held[scope] = value; else delete held[scope];
    [].forEach.call(doc.querySelectorAll('[data-remember-scope="' + scope + '"]'), function (root) {
      root.setAttribute('data-remember-value', value);
    });
  }

  function submit(form, button) {
    var body = doc.getElementById('prefs-body'), jobs = [];
    [].forEach.call(form.querySelectorAll('[data-scope]'), function (set) {
      var scope = set.getAttribute('data-scope'), hit = set.querySelector('input:checked');
      if (!hit || hit.defaultChecked) return;
      jobs.push(send(scope, hit.value).then(function (ok) {
        if (!ok) throw new Error('luu');
        mirror(scope, hit.value);
      }));
    });
    var shared = true;
    if (!jobs.length) { say(body, 'Bạn chưa đổi chọn lựa nào.', true); return Promise.resolve(); }
    button.disabled = true;
    return Promise.all(jobs).then(push).then(function (ok) { shared = ok; }).then(function () {
      fill(body);
      say(body, shared ? 'Đã lưu. Lần sau hệ thống làm theo chọn lựa mới.'
        : 'Đã lưu trên máy này. Chưa đưa lên tài khoản được, lần mở trang sau hệ thống tự gửi lại.');
    }, function () {
      say(body, 'Chưa lưu được. Kiểm tra kết nối rồi bấm Lưu lại.', true);
    }).then(function () {
      button.disabled = false;
      if (global.RememberChoice) global.RememberChoice.refreshAll();
      paint();
    });
  }

  /* ---------------- nối dây ---------------- */
  doc.addEventListener('click', function (ev) {
    var link = ev.target && ev.target.closest ? ev.target.closest('[data-prefs-open]') : null;
    if (!link || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button) return;
    if (open()) ev.preventDefault();
  });
  doc.addEventListener('remember:changed', function (ev) {
    var d = (ev && ev.detail) || {};
    if (d.scope) { if (d.value) held[d.scope] = d.value; else delete held[d.scope]; }
    paint();
    push();
  });
  doc.addEventListener('account:menu', paint);
  doc.addEventListener('account:prefs', function (ev) { pull(ev && ev.detail); });
  /* Đăng nhập tại chỗ: trang in cho khách nên các hộp thoại chưa biết nơi cất của tài khoản. */
  doc.addEventListener('auth:signed-in', function (ev) {
    var page = ev && ev.detail;
    if (page && page.prefs) {
      held = page.prefs;
      [].forEach.call(doc.querySelectorAll('[data-remember-scope]'), function (root) {
        root.setAttribute('data-remember-endpoint', SAVE_URL);
        if (root.hasAttribute('data-remember-forget')) root.setAttribute('data-remember-forget', FORGET_URL);
        root.setAttribute('data-remember-value', held[root.getAttribute('data-remember-scope')] || '');
      });
      if (global.RememberChoice) global.RememberChoice.refreshAll();
    }
    if (webSession()) global.authStatic.recheck();
    paint();
  });

  function start() {
    dialogs = json('remember-dialogs') || [];
    held = json('remember-saved') || {};
    paint();
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
  global.RememberSettings = { open: open, paint: paint, list: remembered };
})(typeof window !== 'undefined' ? window : globalThis);
