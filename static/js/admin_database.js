/* admin_database.js — phần tăng tiện ích của trang "Cơ sở dữ liệu".
 *
 * Nguyên tắc: trang dùng được KHÔNG cần JS. Mọi link lưới/phân trang/tab đều là <a href> thật, biểu
 * mẫu có action thật, ô chữ dài bung bằng <details>. File này chỉ làm ba việc nhanh hơn:
 *   1. bấm vào một hàng là mở biểu mẫu sửa hàng đó (đường dẫn đã có sẵn trong data-db-href);
 *   2. ô "Tìm bảng" lọc cột trái tại chỗ;
 *   3. hai biểu mẫu ghi (sửa dòng, chạy SQL) nộp qua AJAX để khỏi tải lại cả trang.
 *
 * Vì sao KHÔNG có phần tử nào dán `data-ajax`: luật #857 (khóa bằng `test_ajax`) dành AJAX cho đúng
 * năm biểu mẫu lọc cùng trang của học sinh, mọi thứ khác tải lại trang. Thêm vào đó
 * `ajax.js:submitForm` chép mọi trường không-bí mật lên chuỗi truy vấn (luật 10-12) — với ô `sql`
 * hay cột mô tả dài, việc đó tạo ra một URL dài nhiều nghìn ký tự. Ở đây bộ lọc đã nằm trên URL do
 * server dựng (bối cảnh `page_url`), nên chỉ cần POST thẳng, không mirror.
 *
 * Gán sự kiện theo kiểu UỶ QUYỀN trên document và chỉ gán MỘT lần: mảnh nội dung được nạp lại liên tục
 * qua #page-body, gán thẳng vào phần tử thì sau lượt nạp thứ hai là mất handler. */
(function (global) {
  'use strict';

  var bound = false;

  function ajax() { return global.AJAX; }

  function ready(fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn);
    } else {
      fn();
    }
  }

  /* ---------------- 1. Bấm cả hàng để sửa ---------------- */
  function rowHref(target) {
    if (!target.closest) return '';
    if (target.closest('a, button, input, select, textarea, summary, label, details')) return '';
    var row = target.closest('tr.db-row');
    if (!row) return '';
    return row.getAttribute('data-db-href') || '';
  }

  /* ---------------- 2. Lọc cột trái ---------------- */
  function filterTree(input) {
    var needle = String(input.value || '').trim().toLowerCase();
    var groups = document.querySelectorAll('[data-db-tree-group]');
    Array.prototype.forEach.call(groups, function (group) {
      var shown = 0;
      var items = group.querySelectorAll('[data-db-tree-item]');
      Array.prototype.forEach.call(items, function (li) {
        var name = (li.textContent || '').toLowerCase();
        var hit = !needle || name.indexOf(needle) >= 0;
        li.hidden = !hit;
        if (hit) shown += 1;
      });
      var head = group.querySelector('summary');
      if (head) head.hidden = (needle && shown === 0);
      if (needle && shown > 0) group.open = true;
    });
  }

  /* ---------------- 3. Định dạng lại ô JSON ---------------- */
  function prettyJson(button) {
    var field = document.getElementById('dbf-' + (button.getAttribute('data-db-json') || ''));
    if (!field || !String(field.value || '').trim()) return;
    var out;
    try {
      out = JSON.stringify(JSON.parse(field.value), null, 2);
    } catch (err) {
      out = '';
    }
    if (out) field.value = out;
    else if (ajax()) ajax().message('Chữ trong ô này không phải JSON hợp lệ.');
  }

  /* ---------------- 4. Ô "để trống (NULL)" tắt ô nhập tương ứng ---------------- */
  function syncNull(checkbox) {
    var sel = checkbox.getAttribute('data-db-null-toggle');
    if (!sel) return;
    var field = document.querySelector(sel);
    if (!field) return;
    field.disabled = !!checkbox.checked;
    field.classList.toggle('bg-light', !!checkbox.checked);
  }

  /* ---------------- 5. Nộp biểu mẫu ghi qua AJAX ---------------- */
  function submit(form, button) {
    var A = ajax();
    var url = form.getAttribute('action') || global.location.href;
    if (form.dataset.dbBusy === '1') {
      return;                                   /* đã đang gửi: đừng gửi lần hai */
    }
    form.dataset.dbBusy = '1';
    if (button) button.disabled = true;
    var settle = function () {
      form.dataset.dbBusy = '';
      if (button) button.disabled = false;
      if (A.unlock) A.unlock(form);
    };
    A.load(url, { method: 'POST', body: new global.FormData(form), history: 'none' })
      .then(settle, settle);
  }

  function onSubmit(ev) {
    var form = ev.target && ev.target.closest ? ev.target.closest('form') : null;
    if (!form) return;
    if (!form.hasAttribute('data-db-row-form') && !form.hasAttribute('data-db-sql-form')) return;
    if (ev.defaultPrevented) return;
    var A = ajax();
    if (!A || typeof A.load !== 'function') return;   /* không có ajax.js -> trả lại cho trình
                                                          duyệt nộp thường, biểu mẫu vẫn chạy */
    ev.preventDefault();
    submit(form, ev.submitter || null);
  }

  function onClick(ev) {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey ||
        ev.altKey) return;
    var json = ev.target && ev.target.closest ? ev.target.closest('[data-db-json]') : null;
    if (json) { ev.preventDefault(); prettyJson(json); return; }
    if (ev.target && ev.target.closest && ev.target.closest('.disabled')) {
      ev.preventDefault();          /* nút phân trang đang bất dụng: bấm không đi đâu cả */
      return;
    }
    var href = rowHref(ev.target);
    if (!href) return;
    var A = ajax();
    if (A && typeof A.navigate === 'function') {
      ev.preventDefault();
      A.navigate(href, { history: 'push' });
      return;
    }
    global.location.href = href;                /* không có AJAX -> theo đường dẫn thật */
  }

  function onInput(ev) {
    var t = ev.target;
    if (t && t.id === 'db-tree-filter') { filterTree(t); return; }
    if (t && t.hasAttribute && t.hasAttribute('data-db-null-toggle')) { syncNull(t); }
  }

  ready(function () {
    if (bound) return;
    bound = true;
    document.addEventListener('click', onClick);
    document.addEventListener('submit', onSubmit);
    document.addEventListener('input', onInput);
    /* Trang nạp lại mảnh qua AJAX: ô tìm bảng và trạng thái NULL phải đúng sau mỗi lần thay. */
    document.addEventListener('ajax:swapped', function () {
      Array.prototype.forEach.call(document.querySelectorAll('[data-db-null-toggle]'), syncNull);
      var box = document.getElementById('db-tree-filter');
      if (box && box.value) filterTree(box);
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-db-null-toggle]'), syncNull);
  });
})(window);
