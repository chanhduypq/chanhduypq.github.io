/* ==========================================================================
   upgrade_banner.js — in đúng chữ "giai đoạn của trang" lên băng đầu trang theo trang đang xem
   (#872, đợt mở rộng 2 -> 4 mức)

   Vì sao cần: dải băng nằm NGOÀI #page-body (base.html) để một lượt AJAX đổi trang không
   xoá mất nó — nhưng cũng vì đứng ngoài nên nó không tự đổi theo trang mới. Server đã vẽ
   đúng chữ và đúng màu cho lượt tải đầu tiên, JS chỉ ghi lại sau mỗi lượt AJAX; thiếu JS thì
   trang vẫn đúng lúc mở, chỉ là đổi trang bằng AJAX chưa cập nhật dải.

   Một nguồn sự thật, hai bảng đã có sẵn: danh sách khóa -> {mã, chữ} admin chọn ở trang
   "Giao diện" (server in vào <script id="upgrade-stages">) và bảng "đường dẫn -> khóa menu"
   mà base/menu.html in cho nav_active.js. Dùng lại luôn hàm khớp của nó nên băng thông báo
   không thể nói khác dấu "đang ở đây" trên menu. Bảng chỉ chứa trang CẦN báo, nên tra không
   thấy nghĩa là "Đã phát hành": ẩn dải, không tự bịa chữ nào.
  ========================================================================== */
(function (global) {
  'use strict';

  var BANNER_ID = 'page-upgrade';
  var STAGES_ID = 'upgrade-stages';

  function readStages() {
    var node = document.getElementById(STAGES_ID);
    if (!node) return {};
    try {
      var map = JSON.parse(node.textContent);
      return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
    } catch (e) {
      return {};                 // bảng hỏng -> coi như không trang nào cần báo
    }
  }

  /* Cùng cách cắt dấu "/" thừa với nav_active.js: /history/ vẫn là trang "Lịch sử". */
  function pathname() {
    var p = global.location.pathname || '/';
    return p.length > 1 ? p.replace(/\/+$/, '') : p;
  }

  /* `atPath` chỉ dành cho kiểm tra — browser-check truyền đường dẫn giả để xem thử dải
     bật/tắt đúng chưa mà không cần đổi URL thật; luồng thường để trống. */
  function show(atPath) {
    var banner = document.getElementById(BANNER_ID);
    var nav = global.NAV_ACTIVE;
    if (!banner || !nav || !nav.keyFor) return;
    var map = nav.readMap();
    if (!map) return;
    var entry = readStages()[nav.keyFor(atPath || pathname(), map)];
    var text = (entry && entry.t) || '';
    if (banner.textContent !== text) banner.textContent = text;
    // Lớp stage-N quy định nền và chữ (static/css/common.css): đổi trang là đổi màu theo mức.
    banner.className = 'page-upgrade stage-' + ((entry && entry.s) || 0);
    banner.hidden = !text;
  }

  function start() {
    // Không gắn thẳng show: đối tượng sự kiện sẽ bị nhận làm `atPath`.
    document.addEventListener('ajax:swapped', function () { show(); });
    show();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

  global.UPGRADE_BANNER = { show: show, readStages: readStages };
})(window);
