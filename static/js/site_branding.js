/* Đầu trang bản TĨNH: đọc cấu hình chữ chạy + dải ảnh từ Google Drive, không cần deploy lại Pages.

Vì sao phải có tệp này: trang GitHub Pages là tệp đông lạnh lúc xuất (`tools/export_static_site.py`).
Admin đổi dòng chữ hay đổi ảnh trên máy mà không xuất lại thì khách vẫn thấy chữ cũ. Drive là nơi
 duy nhất cả hai bên cùng chạm tới mà không cần ai dựng lại trang:

  - máy Flask ghi DB rồi đẩy `branding.json` + ảnh lên Drive (services/site_branding.py,
    services/drive_channel.branding_save);
  - trình duyệt của khách nạp tệp này bằng JSONP qua web app Apps Script — web app không tự đặt
    được header CORS nên `fetch()` thẳng sang Drive là chết; chữ ký `?branding=1&cb=<tên hàm>` khớp
    đúng nhánh doGet trong `packaging/appsscript/Code.gs`;
  - ảnh thì lấy thẳng `https://lh3.googleusercontent.com/d/<id>`: thẻ `<img>` không cần CORS, và mỗi
    tệp ảnh được mở quyền RIÊNG TỆP trên Drive (không mở cả thư mục — thư mục đó chứa `may.json`).

Chỉ chạy khi có `window.DEMO_TRACKING_URL`. Ứng dụng trên máy và bản .exe không có biến đó vì server
đã vẽ sẵn chữ và ảnh từ DB; để JS xen vào là hai nơi cùng sửa một dải.

Ảnh mà Drive chưa có id (admin vừa nạp, lượt đẩy Drive hỏng) thì GIỮ nguyên dải đã đông lạnh chứ
không xoá trắng: thà để khách xem ảnh cũ còn hơn thấy một dải trống.
*/
(function (global) {
  'use strict';

  /* Tên hàm phải khớp DEMO_CALLBACK_RE của Code.gs: /^[A-Za-z0-9_$]{1,40}$/. */
  var CALLBACK = '__siteBrandingCb';
  var QUERY = 'branding=1&cb=' + CALLBACK;
  var PREVIEW = 'https://lh3.googleusercontent.com/d/';
  /* id tệp Drive — cùng khuôn với `_DRIVE_ID_RE` phía Python. Khuôn chặt để một giá trị lạ
     không biến thành đường dẫn tới nơi khác. */
  var ID_RE = /^[A-Za-z0-9_-]{10,80}$/;

  function text(value) {
    return String(value === null || value === undefined ? '' : value).replace(/\s+/g, ' ').trim();
  }

  function topband() {
    return global.document.querySelector('.topband');
  }

  /** Dựng lại dải chữ: bật thì cần đúng hai bản (bản thứ hai `aria-hidden` cho vòng lặp liền mạch). */
  function applyTicker(doc) {
    var band = topband();
    if (!band) return;
    var shell = band.querySelector('.marquee-shell');
    var on = doc.ticker ? doc.ticker.on !== false : true;
    var line = text(doc.ticker && doc.ticker.text);
    if (!on || !line) {
      if (shell) shell.remove();
      return;
    }
    if (!shell) {
      shell = global.document.createElement('div');
      shell.className = 'marquee-shell';
      shell.setAttribute('role', 'note');
      shell.setAttribute('aria-label', 'Lời tri ân');
      var track = global.document.createElement('div');
      track.className = 'marquee-track';
      shell.appendChild(track);
      /* Shell đứng TRƯỚC chuông thông báo — cùng thứ tự như base.html in ra. */
      band.insertBefore(shell, band.firstChild);
    }
    var spans = shell.querySelectorAll('.marquee-text');
    for (var i = 0; i < spans.length; i += 1) {
      spans[i].textContent = line;
    }
    if (!spans.length) {
      /* shell vừa dựng: hai span, span thứ hai ẩn với trình đọc màn hình. */
      for (var k = 0; k < 2; k += 1) {
        var span = global.document.createElement('span');
        span.className = 'marquee-text';
        if (k) span.setAttribute('aria-hidden', 'true');
        span.textContent = line;
        shell.querySelector('.marquee-track').appendChild(span);
      }
    }
  }

  function makeImage(entry) {
    var img = global.document.createElement('img');
    img.src = PREVIEW + encodeURIComponent(entry.id);
    var title = text(entry.title);
    if (title) img.setAttribute('alt', title);
    img.setAttribute('loading', 'lazy');
    return img;
  }

  /** Dải ảnh: thứ tự trong mảng Drive là thứ tự trái→phải; ảnh ẩn bị bỏ qua. */
  function applyImages(doc) {
    var strip = global.document.querySelector('.navbar-decoration');
    if (!strip) return;
    var rows = doc.images;
    if (!rows || !rows.length) return;          // Drive chưa có ảnh nào: giữ dải đã xuất
    var wanted = [];
    for (var i = 0; i < rows.length; i += 1) {
      var row = rows[i] || {};
      if (row.visible === false) continue;
      if (!ID_RE.test(String(row.id || ''))) continue;
      wanted.push(row);
    }
    if (!wanted.length) return;
    while (strip.firstChild) strip.removeChild(strip.firstChild);
    for (var k = 0; k < wanted.length; k += 1) strip.appendChild(makeImage(wanted[k]));
  }

  function apply(doc) {
    if (!doc || doc.ok === false) return;
    applyTicker(doc);
    applyImages(doc);
    /* Dải cao lên/thấp đi nên chiều chừa cho nội dung phải đo lại (common.js đổ --fixed-top). */
    if (typeof global.syncFixedLayout === 'function') global.syncFixedLayout();
  }

  function load() {
    var base = text(global.DEMO_TRACKING_URL).replace(/[?&]+$/, '');
    if (!base) return;
    if (!global.document.querySelector('.site-top-fixed')) return;
    global[CALLBACK] = function (doc) {
      try {
        apply(doc);
      } finally {
        try {
          delete global[CALLBACK];
        } catch (err) {
          global[CALLBACK] = undefined;
        }
      }
    };
    var tag = global.document.createElement('script');
    /* Không escape CALLBACK: nó là hằng số chữ thường/ký tự số của chính tệp này. */
    tag.src = base + (base.indexOf('?') >= 0 ? '&' : '?') + QUERY;
    tag.onerror = function () {
      /* Máy khách không với tới Drive: trang giữ nguyên những gì bản xuất đã in. */
      try {
        delete global[CALLBACK];
      } catch (err) {
        global[CALLBACK] = undefined;
      }
    };
    (global.document.head || global.document.documentElement).appendChild(tag);
  }

  /* base.html nạp tệp này cuối <body> nên tài liệu thường đã xong; nhánh DOMContentLoaded chỉ
     để phòng khi ai dời thẻ script lên <head>. */
  if (global.document.readyState === 'loading') {
    global.document.addEventListener('DOMContentLoaded', load);
  } else {
    load();
  }
})(window);
