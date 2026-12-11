/* ==========================================================================
   feature_theme.js — đổi ảnh nền của dải nhận diện theo trang "Chức năng cao cấp"

   Vì sao cần: dải nền nằm NGOÀI #page-body (base.html) để một lượt AJAX đổi trang không
   xoá mất nó — nhưng cũng vì đứng ngoài nên nó không tự đổi theo trang mới. Server đã vẽ
   đúng nền cho lượt tải đầu tiên, JS chỉ vẽ lại sau mỗi lượt AJAX; thiếu JS thì trang vẫn
   đúng lúc mở, chỉ là đổi trang bằng AJAX chưa cập nhật hình nền.

   Một nguồn sự thật, hai bảng đã có sẵn: bảng "khóa menu -> nền trang" mà base.html in vào
   <script id="feature-theme-map"> và bảng "đường dẫn -> khóa menu" của nav_active.js. Dùng
   lại luôn hàm khớp của nó nên dải nền không thể nói khác dấu "đang ở đây" trên menu.
   Trang nào không có trong bảng (Toán học, trang quản trị) thì dải ẩn đi.
  ========================================================================== */
(function (global) {
  'use strict';

  var BAND_ID = 'feature-theme';
  var MAP_ID = 'feature-theme-map';
  var KEYS_ID = 'feature-keys';
  var HEX = /^#[0-9a-fA-F]{6}$/;

  function readMap() {
    var node = document.getElementById(MAP_ID);
    if (!node) return null;
    try {
      var map = JSON.parse(node.textContent);
      return (map && typeof map === 'object') ? map : null;
    } catch (e) {
      return null;                        // bảng hỏng -> ẩn dải, trang vẫn dùng được
    }
  }

  /* Khóa của 13 trang "Chức năng cao cấp" do base.html in ra từ MANIFEST (bar == 'other').
     Thiếu bảng thì coi như không trang nào là trang chức năng -> hue không đổi, an toàn. */
  function readKeys() {
    var node = document.getElementById(KEYS_ID);
    if (!node) return [];
    try {
      var list = JSON.parse(node.textContent);
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  /* Cùng cách cắt dấu "/" thừa với nav_active.js: /quan-ly-tai-chinh/ vẫn là trang tài chính. */
  function pathname() {
    var p = global.location.pathname || '/';
    return p.length > 1 ? p.replace(/\/+$/, '') : p;
  }

  /* Dải ẩn lúc server vẽ (chưa đứng ở trang chức năng nào) thì không có con nào bên trong:
     tạo đúng ba phần tử một lần, sau đó chỉ đổi chữ bằng textContent. */
  function parts(band) {
    var icon = band.querySelector('.ft-icon');
    var name = band.querySelector('.ft-name');
    var note = band.querySelector('.ft-note');
    if (!icon) {
      icon = document.createElement('i');
      icon.className = 'ft-icon';
      icon.setAttribute('aria-hidden', 'true');
      band.appendChild(icon);
    }
    if (!name) {
      name = document.createElement('span');
      name.className = 'ft-name';
      band.appendChild(name);
    }
    if (!note) {
      note = document.createElement('span');
      note.className = 'ft-note';
      band.appendChild(note);
    }
    return { icon: icon, name: name, note: note };
  }

  /* `atPath` chỉ dành cho kiểm tra — browser-check truyền đường dẫn giả để xem thử nền đổi
     đúng chưa mà không cần đổi URL thật; luồng thường để trống. */
  function paint(atPath) {
    var band = document.getElementById(BAND_ID);
    var nav = global.NAV_ACTIVE;
    if (!band || !nav || !nav.keyFor) return;
    var paths = nav.readMap();
    if (!paths) { hide(band); markBody(false); return; }
    var key = nav.keyFor(atPath || pathname(), paths);
    /* Dấu "đang ở trang chức năng" quyết định TRƯỚC khi xét ảnh nền: thiếu file SVG thì dải
       ẩn nhưng hue của tab/nút/ô chọn vẫn phải đúng — bảng khóa lấy từ MANIFEST, không từ nền. */
    markBody(readKeys().indexOf(key) >= 0);
    var map = readMap();
    var theme = map && map[key];
    if (!theme || !theme.url) { hide(band); return; }
    var bits = parts(band);
    bits.icon.className = 'ft-icon' + (theme.icon ? ' ' + theme.icon : '');
    bits.name.textContent = theme.label || '';
    // Màu lấy từ khai báo của module; chỉ nhận đúng định dạng #rrggbb để style không nhận chữ lạ.
    bits.name.style.color = HEX.test(theme.accent || '') ? theme.accent : '';
    bits.note.textContent = theme.note || '';
    band.style.backgroundImage = 'url("' + theme.url + '")';
    band.setAttribute('data-page', key || '');
    if (band.hidden) band.hidden = false;
  }

  function hide(band) {
    if (!band.hidden) band.hidden = true;
    band.style.backgroundImage = '';
  }

  /* Dấu "đang ở trang chức năng" trên #page-body: common.css chỉ tô hue cho nút, nhãn, ô
     chọn select2 và nền của từng tab khi cột nội dung mang lớp `feature-page`, nên lớp này
     phải đổi theo trang. Navbar và dải nền đứng NGOÀI #page-body nên một lượt AJAX đổi trang
     không xoá được chúng — vì thế cũng không có gì khác nhắc cột nội dung đổi hue. */
  function markBody(on) {
    var body = document.getElementById('page-body');
    if (body && body.classList) body.classList.toggle('feature-page', on);
  }

  function start() {
    // Không gắn thẳng paint: đối tượng sự kiện sẽ bị nhận làm `atPath`.
    document.addEventListener('ajax:swapped', function () { paint(); });
    paint();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

  global.FEATURE_THEME = { paint: paint, readMap: readMap };
})(window);
