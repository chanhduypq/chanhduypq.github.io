/* "Tiếp cận khách hàng" bản 2 — phần JS rất mỏng: mọi thao tác ghi là form POST thường.
   1) Mở đúng tab theo ?tab= (server quay về tab vừa thao tác).
   2) Nút "Chép link".
   3) Trang soạn tin: chép tin vào bộ nhớ tạm rồi mở ứng dụng (Zalo/Messenger không nhận chữ soạn
      sẵn qua link), dựng lại link WhatsApp/Email/SMS khi sửa chữ, ghi kênh đã dùng vào form "Đã gửi".
   Link mở kênh do server dựng nhưng vẫn qua cổng scheme `guardHref` (http/https/mailto/sms). */
(function () {
  'use strict';
  var ALLOWED = ['http', 'https', 'mailto', 'sms'];
  function guardHref(u) {
    var raw = (u === null || u === undefined) ? '' : String(u);
    var flat = raw.replace(/[\s\x00-\x20\x7f-\x9f]+/g, '').toLowerCase();
    var m = /^([a-z0-9+.\-]+):/.exec(flat);
    return (m && ALLOWED.indexOf(m[1]) >= 0) ? raw.trim() : '';
  }

  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () { return fallback(text); });
    }
    return Promise.resolve(fallback(text));
  }
  function fallback(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* trình duyệt chặn: người dùng tự chép */ }
    document.body.removeChild(ta);
  }

  function boot(root) {
    root = root || document;
    var page = root.querySelector('#outreach-root');
    if (page && page.getAttribute('data-tab') && window.bootstrap && bootstrap.Tab) {
      var btn = page.querySelector('#kh-tab-' + page.getAttribute('data-tab'));
      if (btn && !btn.classList.contains('active')) { new bootstrap.Tab(btn).show(); }
    }
    root.querySelectorAll('[data-copy]').forEach(function (b) {
      if (b.__khBound) return;
      b.__khBound = true;
      b.addEventListener('click', function () {
        copy(b.getAttribute('data-copy')).then(function () { b.textContent = 'Đã chép'; });
      });
    });
    var form = root.querySelector('#kh-compose');
    if (!form || form.__khBound) return;
    form.__khBound = true;
    var text = form.querySelector('#kh-text');
    var body = document.getElementById('kh-sent-body');
    var chan = document.getElementById('kh-sent-channel');
    var timer = null;
    text.addEventListener('input', function () {
      if (body) body.value = text.value;
      clearTimeout(timer);
      timer = setTimeout(refresh, 400);
    });
    function refresh() {
      var fd = new FormData();
      fd.append('csrf_token', form.getAttribute('data-csrf'));
      fd.append('text', text.value);
      fetch(form.getAttribute('data-links'), { method: 'POST', body: fd, credentials: 'same-origin' })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (!d || !d.ok) return;
          form.querySelectorAll('[data-channel]').forEach(function (a) {
            var url = d.links[a.getAttribute('data-channel')];
            if (url) a.setAttribute('data-url', url);
          });
        }).catch(function () { /* giữ link cũ */ });
    }
    form.querySelectorAll('[data-channel]').forEach(function (a) {
      a.addEventListener('click', function (ev) {
        ev.preventDefault();
        var url = guardHref(a.getAttribute('data-url'));
        if (chan) chan.value = a.getAttribute('data-channel');
        if (body) body.value = text.value;
        copy(text.value).then(function () {
          var note = document.getElementById('kh-copied');
          if (note) note.hidden = false;
          if (url) window.open(url, '_blank', 'noopener');
        });
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { boot(document); });
  } else { boot(document); }
  document.addEventListener('ajax:swapped', function () { boot(document); });
})();
