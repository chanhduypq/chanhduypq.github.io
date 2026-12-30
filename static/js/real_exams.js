/* Danh sách "Đề thi thật các tỉnh thành" ở trang Luyện thi: lọc theo tỉnh, năm, kỳ thi ngay trên trang.
 * Ủy nhiệm sự kiện ở document vì trang được nạp lại qua AJAX. */
(function () {
  'use strict';
  if (window.__realExams) return;
  window.__realExams = true;

  function apply(box) {
    var want = {}, shown = 0;
    box.querySelectorAll('[data-real-filter]').forEach(function (f) {
      want[f.getAttribute('data-real-filter')] = f.type === 'checkbox' ? (f.checked ? f.value : '') : f.value;
    });
    box.querySelectorAll('.real-exam-row').forEach(function (row) {
      var ok = Object.keys(want).every(function (k) {
        return !want[k] || row.getAttribute('data-' + k) === want[k];
      });
      row.hidden = !ok;
      if (ok) shown += 1;
    });
    box.querySelector('[data-real-count]').textContent = String(shown);
    box.querySelector('[data-real-empty]').hidden = shown > 0;
  }

  /* Nhớ bộ lọc và thẻ loại đề trong phiên này: vào một đề rồi quay lại, đổi mạch, tải lại đều còn nguyên. */
  function keep(name, value) {
    try {
      if (value === undefined) return JSON.parse(sessionStorage.getItem(name) || 'null');
      sessionStorage.setItem(name, JSON.stringify(value));
    } catch (e) { /* trình duyệt chặn bộ nhớ */ }
    return null;
  }
  function restore() {
    document.querySelectorAll('[data-real-exams]').forEach(function (box) {
      var held = keep('sm-loc-de') || {};
      box.querySelectorAll('[data-real-filter]').forEach(function (f) {
        var v = held[f.getAttribute('data-real-filter')] || '';
        if (f.type === 'checkbox') f.checked = !!v;
        else f.value = [].some.call(f.options, function (o) { return o.value === v; }) ? v : '';
      });
      apply(box);
    });
    var tab = document.getElementById(keep('sm-the-de') || '');
    if (tab && !tab.classList.contains('active') && window.bootstrap && window.bootstrap.Tab) new window.bootstrap.Tab(tab).show();
  }

  document.addEventListener('change', function (ev) {
    var f = ev.target && ev.target.closest ? ev.target.closest('[data-real-filter]') : null;
    if (!f) return;
    var box = f.closest('[data-real-exams]'), held = {};
    apply(box);
    box.querySelectorAll('[data-real-filter]').forEach(function (x) {
      held[x.getAttribute('data-real-filter')] = x.type === 'checkbox' ? (x.checked ? '1' : '') : x.value;
    });
    keep('sm-loc-de', held);
  });
  document.addEventListener('shown.bs.tab', function (ev) {
    if (ev.target && /^exam-tab-/.test(ev.target.id || '')) keep('sm-the-de', ev.target.id);
  });
  /* Trang in sẵn trên web, không có máy chủ: lọc mạch và bốc đề ngẫu nhiên ngay trong trình duyệt. */
  function filterCards() {
    var cards = document.querySelectorAll('[data-mach-card]');
    if (!cards.length || !/\.html$/.test(location.pathname)) return;
    var want = (/[#&]mach=(\w+)/.exec(location.hash) || [0, ''])[1];
    if (want === 'tat_ca') want = '';
    if (want && ![].some.call(cards, function (c) { return c.getAttribute('data-mach-card') === want; })) return;
    cards.forEach(function (c) { c.hidden = !!want && c.getAttribute('data-mach-card') !== want; });
    document.querySelectorAll('.mach-pill').forEach(function (a) {
      var on = a.classList.contains('m-' + (want || 'tat_ca'));
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    });
  }
  document.addEventListener('click', function (ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('a[data-de]') : null;
    if (!a || !/exam_de-\d+\.html/.test(a.getAttribute('href') || '')) return;
    var ids = a.getAttribute('data-de').split(' '), last = keep('sm-de-vua-boc');
    var fresh = ids.filter(function (i) { return i !== last; });
    var id = (fresh.length ? fresh : ids)[Math.floor(Math.random() * (fresh.length || ids.length))];
    keep('sm-de-vua-boc', id);
    a.setAttribute('href', a.getAttribute('href').replace(/exam_de-\d+/, 'exam_de-' + id));
  }, true);
  window.addEventListener('hashchange', filterCards);
  document.addEventListener('ajax:swapped', filterCards);
  document.addEventListener('ajax:swapped', restore);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { restore(); filterCards(); }); else { restore(); filterCards(); }
  window.addEventListener('pageshow', function (ev) { if (ev.persisted) restore(); });
})();
