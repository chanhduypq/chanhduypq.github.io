/* Ô chọn NGÀY theo kiểu Việt (dd/mm/yyyy).
 *
 * Vì sao tệp này tồn tại: `input[type=date]` của Chromium trình bày theo NGÔN NGỮ TRÌNH
 * DUYỆT chứ không theo trang. Đo trực tiếp trên trình duyệt thật (08-12): máy ra
 * Month/Day/Year, và cả `lang="vi"` lẫn `locale="vi"` đều KHÔNG đổi thứ tự ô nhập. Người Việt
 * nhìn "08/12/2026" hiểu là 8/12 — đọc sai ngay trên đề bài, nên không thể dựa thuộc tính HTML.
 *
 * Khuôn bắt buộc (xem `investment.html` và `admin_activity.html`):
 *   <span class="input-group position-relative" data-date-vi>
 *     <input data-date-view type="text" placeholder="dd/mm/yyyy">   <- người dùng nhìn và gõ
 *     <button data-date-open>                                       <- mở lịch của trình duyệt
 *     <input data-date-iso type="date" name="...">                  <- giá trị ISO cho máy chủ
 *   </span>
 * Ô ISO vẫn nằm TRONG FORM nên `/admin_activity` và `investment_service._buy_date` giữ nguyên
 * kiểu parse: chữ gửi đi luôn là YYYY-MM-DD.
 */
(function (global) {
  'use strict';

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function isoToView(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
  }

  /* Chấp nhận 8/12/2026, 08-12-26, 8.12.2026 và cả YYYY-MM-DD để dán vào vẫn chạy.
     Năm hai số thành 20xx; ngày không có thật (31/02) bị từ chối chứ không đoán. */
  function viewToIso(text) {
    var raw = String(text || '').trim();
    if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(raw)) {
      var p = raw.split(/[-/]/);
      return fix(p[0], p[1], p[2]);
    }
    var m = /^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2}|\d{4})$/.exec(raw);
    if (!m) return null;
    return fix(m[3], m[2], m[1]);
  }

  function fix(y, mo, d) {
    var yy = parseInt(y, 10), mm = parseInt(mo, 10), dd = parseInt(d, 10);
    if (yy < 100) yy += 2000;
    if (!(mm >= 1 && mm <= 12) || !(dd >= 1 && dd <= 31)) return null;
    var days = [31, (yy % 4 === 0 && yy % 100 !== 0) || yy % 400 === 0 ? 29 : 28,
                31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (dd > days[mm - 1]) return null;
    return yy + '-' + pad(mm) + '-' + pad(dd);
  }

  function pair(root) {
    var iso = root.querySelector('[data-date-iso]');
    var view = root.querySelector('[data-date-view]');
    return iso && view ? { iso: iso, view: view, open: root.querySelector('[data-date-open]') } : null;
  }

  function paint(p) {
    var next = isoToView(p.iso.value || '');
    if (p.view.value !== next) p.view.value = next;
    p.view.classList.remove('is-invalid');
  }

  function wire(root) {
    var p = pair(root);
    if (!p || p.view.dataset.dateWired === '1') return;
    p.view.dataset.dateWired = '1';
    paint(p);
    p.view.addEventListener('input', function () {
      if (p.view.value.trim() === '') {
        p.iso.value = '';
        p.view.classList.remove('is-invalid');
        return;
      }
      var iso = viewToIso(p.view.value);
      if (iso) {
        p.iso.value = iso;
        p.view.classList.remove('is-invalid');
      } else {
        // Để trống ô ISO: máy chủ nhận "chưa chọn ngày" thay vì một ngày suy đoán sai.
        p.iso.value = '';
        p.view.classList.add('is-invalid');
      }
    });
    p.iso.addEventListener('change', function () { paint(p); });
    if (p.open) {
      p.open.addEventListener('click', function () {
        /* showPicker() cần đúng một cú bấm của người dùng; trình duyệt không hỗ trợ thì
           tập trung vào ô nhập để vẫn gõ được. */
        try { p.iso.showPicker(); } catch (err) { p.iso.focus(); }
      });
    }
    var form = p.view.closest ? p.view.closest('form') : null;
    if (form) {
      // Reset trả ô ISO về giá trị HTML của nó, nên phải vẽ lại từ ô ISO chứ không xóa trắng.
      form.addEventListener('reset', function () { global.setTimeout(function () { paint(p); }, 0); });
    }
  }

  function scan(doc) {
    if (!doc || !doc.querySelectorAll) return 0;
    var n = 0;
    doc.querySelectorAll('[data-date-vi]').forEach(function (root) { wire(root); n++; });
    return n;
  }

  function boot() { scan(global.document); }

  if (global.document) {
    if (global.document.readyState === 'loading') {
      global.document.addEventListener('DOMContentLoaded', boot);
    } else { boot(); }
    /* Mảnh AJAX do static/js/ajax.js thay vào SAU khi trang nạp xong (sự kiện `ajax:swapped`,
       ajax.js:335) — cùng bài học với KaTeX: vùng DOM dựng muộn phải tự quét lấy nó. */
    global.document.addEventListener('ajax:swapped', boot);
    /* NHƯNG không phải mảnh nào cũng đi qua ajax.js. Đo thật 08-12: ô ngày trong popup
       `admin_activity` do static/js/admin_activity.js tự fetch rồi tự thay nội dung, KHÔNG phát
       sự kiện nào cả -> ô nhìn rỗng trong khi ô ISO vẫn có giá trị. MutationObserver bắt MỌI
       vùng DOM mới cấy, nên không module nào phải nhớ gọi hộ. */
    if (global.MutationObserver && global.document.body) {
      var scheduled = false;
      var flush = function () {
        scheduled = false;
        scan(global.document);
      };
      new global.MutationObserver(function () {
        if (scheduled) return;
        scheduled = true;
        if (global.requestAnimationFrame) { global.requestAnimationFrame(flush); }
        else { global.setTimeout(flush, 0); }
      }).observe(global.document.body, { childList: true, subtree: true });
    }
  }

  global.DateVI = { isoToView: isoToView, viewToIso: viewToIso, scan: scan };
})(typeof window !== 'undefined' ? window : this);
