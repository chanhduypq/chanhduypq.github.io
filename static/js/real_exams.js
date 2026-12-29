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

  document.addEventListener('change', function (ev) {
    var f = ev.target && ev.target.closest ? ev.target.closest('[data-real-filter]') : null;
    if (f) apply(f.closest('[data-real-exams]'));
  });
})();
