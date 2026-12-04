/* ==========================================================================
   admin_stage.js — ô "Trạng thái trang" đổi màu ngay khi admin chọn mức (#872)

   common.css sơn ô bằng lớp `stage-N`; máy chủ vẽ đúng lớp cho giá trị đang lưu, còn lúc
   admin THỬ một mức khác thì chưa lưu nên lớp cũ vẫn treo. Dải màu phải nhảy theo lựa chọn
   thì ô mới nói được "mức này sẽ ra màu này" trước khi bấm Lưu — cùng lý do select2 phải
   dựng lại khi tab vừa mở.

   Gắn theo sự kiện `change` trên document (delegate) nên ô vẽ thêm bằng AJAX hay bằng script
   đều không cần gắn lại; `ajax:swapped` chỉ để vẽ lại những ô có sẵn sau một lượt nạp fragment.
  ========================================================================== */
(function (global) {
  'use strict';

  var SELECTOR = 'select[name^="up:"]';

  function paint(el) {
    var keep = (el.className || '').split(/\s+/).filter(function (cls) {
      return cls && !/^stage-\d+$/.test(cls);
    });
    keep.push('stage-' + (el.value || '0'));
    el.className = keep.join(' ');
  }

  function refresh(root) {
    var nodes = (root || document).querySelectorAll(SELECTOR);
    Array.prototype.forEach.call(nodes, paint);
  }

  function boot() {
    document.addEventListener('change', function (event) {
      var el = event.target;
      if (el && el.matches && el.matches(SELECTOR)) paint(el);
    });
    document.addEventListener('ajax:swapped', function () { refresh(); });
    refresh();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  global.ADMIN_STAGE = { paint: paint, refresh: refresh };
})(window);
