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
  document.addEventListener('ajax:swapped', restore);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', restore); else restore();
  window.addEventListener('pageshow', function (ev) { if (ev.persisted) restore(); });
})();
