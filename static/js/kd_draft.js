/* Phiên ôn, luyện tập trung: giữ phần đang làm và số nấc gợi ý đã mở khi tải lại trang. Khoá theo đúng bộ câu của phiên,
 * nằm trong sessionStorage nên đóng tab là hết; nộp xong thì xoá. */
(function () {
  'use strict';
  function form() { return document.querySelector('form[data-answer-form]:not(#exam-form)'); }
  function key(f) {
    return 'sm-on-' + [].map.call(f.querySelectorAll('input[name=item]'), function (i) { return i.value; }).join('.');
  }
  function fields(f) { return f.querySelectorAll('.question-block input[name], .question-block select[name]'); }

  function save() {
    var f = form(), out = {};
    if (!f || f.dataset.sent) return;
    fields(f).forEach(function (el) {
      if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; } else if (el.value && el.value !== '0') out[el.name] = el.value;
    });
    try { sessionStorage.setItem(key(f), JSON.stringify(out)); } catch (e) { /* trình duyệt chặn bộ nhớ */ }
  }

  function restore() {
    var f = form(), got = null;
    if (!f) return;
    try { got = JSON.parse(sessionStorage.getItem(key(f)) || 'null'); } catch (e) { got = null; }
    if (!got) return;
    fields(f).forEach(function (el) {
      if (!(el.name in got)) return;
      if (el.type === 'radio') el.checked = el.value === got[el.name]; else el.value = got[el.name];
      if (el.hasAttribute('data-hint-count')) {
        var box = el.closest('[data-hint-ladder]'), n = Number(el.value) || 0;
        box.querySelectorAll('[data-hint]').forEach(function (h, i) { if (i < n) h.hidden = false; });
      }
    });
    if (window.tfPickInit) window.tfPickInit(f);
  }

  if (!window.__kdDraft) {
    window.__kdDraft = true;
    ['change', 'input', 'click'].forEach(function (type) { document.addEventListener(type, function () { setTimeout(save, 0); }); });
    document.addEventListener('ajax:failed', function (ev) { if (ev.target && ev.target.dataset) { delete ev.target.dataset.sent; save(); } });
    document.addEventListener('submit', function (ev) {
      var f = form();
      if (!f || ev.target !== f || ev.defaultPrevented) return;
      f.dataset.sent = '1';
      try { sessionStorage.removeItem(key(f)); } catch (e) { /* như trên */ }
    });
  }
  restore();
})();
