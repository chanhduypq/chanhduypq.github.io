/* ==========================================================================
   feature_select2.js — mọi ô chọn trên trang "Chức năng cao cấp" phải là select2

   Vì sao cần file này: select2 tự host (`static/select2/`) nhưng trước đây chỉ được nạp
   ở hai mảnh riêng (trang làm bài và Quản lý câu hỏi). Trang chức năng không nạp nên
   `$.fn.select2` không tồn tại, và ô chọn thường của trình duyệt mỗi hệ điều hành vẽ một
   kiểu — danh sách dài (loại văn bản, tỉnh, tháng, hồ sơ...) rất khó chọn.

   Vì sao chỉ đụng trang chức năng: lớp `feature-page` trên #page-body do base.html vẽ sẵn
   cho lượt đầu và feature_theme.js cập nhật sau mỗi lượt AJAX. Các trang khác giữ nguyên
   như cũ, kể cả ô chọn bài học SGK của static/js/topic_select.js (ô đó có bảng tick riêng,
   mount lại ở đây là mất). Tài nguyên chỉ tải khi đang thật sự đứng ở trang chức năng.

   Ba thời điểm phải làm việc:
   * lượt nạp đầu tiên — ô chọn đã có trong HTML;
   * sau `ajax:swapped` — nội dung tải bằng AJAX là mảnh HTML mới, DOM cũ bị xoá;
   * sau `shown.bs.tab` — ô chọn nằm trong tab ẩn có bề ngang đo được bằng 0, select2 giữ
     kích thước ấy cho tới khi dựng lại, nên tab vừa mở phải mount lại các ô của nó.
   Script của module còn dựng ô chọn bằng JS sau khi xin dữ liệu, nên có MutationObserver
   nhìn cả cột nội dung; observer cũng dựng lại ô đã mount mà danh sách lựa chọn bị thay.
  ========================================================================== */
(function (global) {
  'use strict';

  var SELF = 'js/feature_select2.js';
  var ASSET = { css: 'select2/select2.min.css', js: 'select2/select2.full.min.js', i18n: 'select2/i18n/vi.min.js' };
  var DONE = 'data-fs2';
  var promise = null;                     // lời hứa nạp asset, dựng một lần dùng lại mãi
  var localeOk = false;                   // bảng dịch tiếng Việt đã đăng ký vào select2 chưa

  /* Đường dẫn static lấy từ chính thẻ script này: ứng dụng chạy ở gốc, trong .exe và có thể
     dưới tiền tố nào đó, nên nối cứng "/static/" là hỏng lúc đóng gói. */
  function staticRoot() {
    var el = document.querySelector('script[src*="' + SELF + '"]');
    if (!el || !el.src) return null;
    var at = el.src.indexOf(SELF);
    return at < 0 ? null : el.src.slice(0, at);
  }

  function loadScript(base, rel) {
    return new Promise(function (resolve, reject) {
      var old = document.querySelector('script[data-asset="' + rel + '"]');
      if (old && old.getAttribute('data-loaded') === '1') { resolve(); return; }
      var s = document.createElement('script');
      s.src = base + rel;
      s.setAttribute('data-asset', rel);
      s.onload = function () { s.setAttribute('data-loaded', '1'); resolve(); };
      s.onerror = function () { reject(new Error('khong nap duoc ' + rel)); };
      document.head.appendChild(s);
    });
  }

  function loadCss(base, rel) {
    if (document.querySelector('link[data-asset="' + rel + '"]')) return;
    var l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = base + rel;
    l.setAttribute('data-asset', rel);
    document.head.appendChild(l);
  }

  /* Chỉ nạp và chỉ mount khi đang đứng ở trang chức năng: vào trang Toán học mà tải thêm
     ~90 KB script rồi không dùng là phí băng thông của máy người dùng. */
  function onFeaturePage() {
    var body = document.getElementById('page-body');
    return !!(body && body.classList && body.classList.contains('feature-page'));
  }

  /* `ready` nghĩa là "mount được bằng tiếng Việt", không phải "có $.fn.select2".
     Register `select2/i18n/vi` chạy SAU mảnh script chính, nên chỉ cần `$.fn.select2` là đủ để
     ô chọn dựng ra chữ Anh "No results found" và giữ nguyên như vậy mãi (bug_004): select2 lấy
     bảng dịch một lần lúc khởi tạo, không đổi lại sau. */
  function ready() {
    var $ = global.jQuery;
    if (!($ && $.fn)) return Promise.resolve(false);
    if ($.fn.select2 && localeOk) return Promise.resolve(true);
    if (promise) return promise;
    var base = staticRoot();
    if (!base) return Promise.resolve(false);
    loadCss(base, ASSET.css);
    promise = ($.fn.select2 ? Promise.resolve() : loadScript(base, ASSET.js))
      .then(function () { return loadScript(base, ASSET.i18n); })
      .then(function () { localeOk = true; return true; })
      .catch(function () { promise = null; return false; });  // lỗi mạng: thử lại lượt sau
    return promise;
  }

  /* Ô nào được để ngoài: `data-select2="plain"` (module tự vẽ ô), ô chỉ có một lựa chọn
     (không có gì để mở) và ô đang do static/js/topic_select.js quản. */
  function eligible(el) {
    var $ = global.jQuery;
    if (!el || el.tagName !== 'SELECT' || !$) return false;
    if (el.hasAttribute(DONE)) return false;
    if (el.getAttribute('data-select2') === 'plain') return false;
    if (el.options && el.options.length < 2) return false;
    return !$(el).data('select2');
  }

  /* Vì sao phải cầu nối: select2 báo thay đổi bằng jQuery (`$element.trigger("change")`), mà
     jQuery 3 tự dựng sự kiện trong hệ thống của nó — handler gắn bằng
     `addEventListener('change')` KHÔNG nhận được. Mọi script module của trang chức năng đều
     nghe `change` theo kiểu addEventListener, nên người dùng chọn bằng chuột thật thì trang
     đứng im (ô vẫn đổi giá trị, nhưng form trường / cẩm nang bên dưới không dựng). Test tự
     động dùng `select_option` (sự kiện native) nên vẫn xanh — phải bấm bằng chuột thật mới thấy.
     Sự kiện native khi tới tay handler jQuery luôn kèm `originalEvent`, nên chỉ phát lại khi
     đây là sự kiện jQuery tự tạo; khoá `__fs2Bridging` chắn vòng lặp. */
  function bridgeNativeChange(el) {
    var $el = global.jQuery(el);
    $el.off('change.fs2bridge').on('change.fs2bridge', function (event) {
      if (event && event.originalEvent) return;
      if (el.__fs2Bridging) return;
      el.__fs2Bridging = true;
      try { el.dispatchEvent(new Event('change', {bubbles: true})); }
      finally { el.__fs2Bridging = false; }
    });
  }

  /* Ô tìm kiếm trong danh sách xổ ra MẶC ĐỊNH KHÔNG CÓ CHỮ GỢI Ý. Vì sao: bản select2 tự host ở
     đây là 4.0.13 — `grep inputPlaceholder static/select2/select2.full.min.js` trả 0 kết quả, key
     đó chỉ có từ 4.1.0, nên bổ sung vào bảng dịch `i18n/vi` cũng chẳng ai đọc. Ô tìm của 4.0.13
     lại chỉ mượn `placeholder` của biểu mẫu khi CHƯA chọn giá trị nào (select "Giọng điệu" đã có
     "Trang trọng" nên ô trống trơn) — người dùng không biết mình gõ để lọc được.
     Đường an toàn: ghi thẳng thuộc tính `placeholder` lên ô tìm đúng lúc bảng mở.
     `setTimeout(0)` vì select2 dựng nội dung dropdown RỒI mới phát `select2:open`. */
  var SEARCH_HINT = 'Tìm trong danh sách…';

  function bindSearchHint(el) {
    var $ = global.jQuery;
    $(el).off('select2:open.fs2hint').on('select2:open.fs2hint', function () {
      global.setTimeout(function () {
        var field = document.querySelector('.select2-container--open .select2-search__field');
        if (!field) return;
        if (!field.placeholder) field.placeholder = SEARCH_HINT;
        if (!field.getAttribute('aria-label')) field.setAttribute('aria-label', SEARCH_HINT);
      }, 0);
    });
  }

  function mountOne(el) {
    var $ = global.jQuery;
    if (!eligible(el)) return;
    el.setAttribute(DONE, '1');
    $(el).select2({
      language: 'vi',
      width: 'resolve',
      // Danh sách dài (tỉnh, tháng, loại văn bản, hồ sơ) phải tìm được bằng cách gõ.
      minimumResultsForSearch: 0
    });
    bindSearchHint(el);
    bridgeNativeChange(el);
  }

  /* Mount lại từ đầu: chọn đúng giá trị hiện có (select2 đọc <option selected> trong DOM)
     nhưng đo lại bề ngang — đó là lý do tab vừa mở cần việc này. */
  function refitOne(el) {
    var $ = global.jQuery;
    if (!el.hasAttribute(DONE)) { mountOne(el); return; }
    if ($(el).data('select2')) { $(el).select2('destroy'); }
    el.removeAttribute(DONE);
    mountOne(el);
  }

  function scan(root) {
    var scope = root && root.querySelectorAll ? root : document.getElementById('page-body');
    if (!onFeaturePage() || !scope) return 0;
    var list = scope.querySelectorAll('select');
    for (var i = 0; i < list.length; i += 1) { mountOne(list[i]); }
    return list.length;
  }

  function refitPane(paneEl) {
    if (!onFeaturePage() || !paneEl || !paneEl.querySelectorAll) return;
    var list = paneEl.querySelectorAll('select');
    for (var i = 0; i < list.length; i += 1) { refitOne(list[i]); }
  }

  var timer = null;
  function later(fn) {
    if (timer) clearTimeout(timer);
    /* Đã có select2 thì dựng ngay trong nhịp này, trước khi trình duyệt vẽ: để trễ là thấy ô thô rồi mới thấy ô đẹp. */
    if (localeOk) { timer = null; fn(); return; }
    timer = setTimeout(function () { timer = null; fn(); }, 180);
  }

  /* Module dựng nội dung bằng createElement sau khi xin dữ liệu (bảng hồ sơ, danh sách đề),
     nên không cách nào biết trước ô chọn sẽ xuất hiện lúc nào. */
  function observe() {
    var body = document.getElementById('page-body');
    if (!body || !global.MutationObserver) return;
    new MutationObserver(function (records) {
      var changed = [];
      var added = false;
      for (var i = 0; i < records.length; i += 1) {
        var t = records[i].target;
        if (t && t.nodeName === 'SELECT' && t.hasAttribute(DONE)) { changed.push(t); }
        for (var k = 0; k < records[i].addedNodes.length && !added; k += 1) {
          var n = records[i].addedNodes[k];
          added = n.nodeType === 1 && (n.nodeName === 'SELECT' || n.nodeName === 'OPTION' || !!n.querySelector && !!n.querySelector('select'));
        }
        if (t && t.nodeName === 'SELECT') added = true;
      }
      if (!added) return;
      later(function () {
        if (!onFeaturePage()) return;
        /* Ô do script module dựng thường xuất hiện TRƯỚC cả bảng dịch (dữ liệu về sớm hơn
           script), nên đường này cũng phải chờ `ready()` như ba đường kia — chờ xong mới
           refit/scan, nếu không ô đó mang chữ Anh vĩnh viễn (bug_004). */
        ready().then(function (ok) {
          if (!ok || !onFeaturePage()) return;
          for (var j = 0; j < changed.length; j += 1) { refitOne(changed[j]); }
          scan(body);
        });
      });
    }).observe(body, { childList: true, subtree: true });
  }

  function boot() {
    document.addEventListener('ajax:swapped', function () {
      if (onFeaturePage()) { ready().then(function (ok) { if (ok) scan(null); }); }
    });
    /* Bootstrap 5 bắt tab bằng delegate trên document nên sự kiện nỗi lên tới đây, kể cả
       khi nút tab vừa được chèn vào bởi một lượt AJAX. */
    document.addEventListener('shown.bs.tab', function (ev) {
      var btn = ev.target;
      var hash = btn && (btn.getAttribute('data-bs-target') || btn.getAttribute('href'));
      if (!hash || String(hash).charAt(0) !== '#' || !onFeaturePage()) return;
      ready().then(function (ok) {
        if (!ok) return;
        refitPane(document.getElementById(hash.slice(1)));
        scan(null);
      });
    });
    observe();
    if (onFeaturePage()) {
      var first = ready().then(function (ok) { if (ok) scan(null); });
      if (global.Steady) global.Steady.hold(first);          // dựng xong ô chọn rồi trang mới hiện
    }
  }

  global.FEATURE_SELECT2 = { scan: scan, refitPane: refitPane, refitOne: refitOne,
                             eligible: eligible, onFeaturePage: onFeaturePage };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
