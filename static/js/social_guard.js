/* Chặn mở Facebook / TikTok từ trong ứng dụng (bản cài đặt .exe).
   Danh sách miền do services/social_lock.py đưa vào <script type="application/json"
   id="social-block-hosts"> trong base.html, tức là quyết định của người lớn trên máy này.

   Ba cửa ra của một trang ngoài: liên kết (click), window.open() của script, và biểu mẫu gửi
   thẳng ra ngoài. Bắt cả ba ở GIAI ĐOẠN THU (capture) ngay trên document nên nội dung tải bằng
   AJAX sau này được che luôn, không cần khởi động lại.

   Vì sao không phải tường lửa: nếu trẻ tự mở trình duyệt riêng thì ứng dụng không dính gì tới
   cửa sổ đó. Muốn chặn hẳn trên máy thì phải cấu hình hệ thống, nằm ngoài phạm vi tệp này. */
(function () {
  'use strict';

  var node = document.getElementById('social-block-hosts');
  var hosts = [];
  try {
    hosts = JSON.parse(node && node.textContent ? node.textContent : '[]');
  } catch (err) {
    hosts = [];
  }
  if (!Array.isArray(hosts) || !hosts.length) return;

  var MESSAGE = 'Trang này đã được tắt trên máy tính này.';

  function say() {
    if (typeof window.showNotice === 'function') window.showNotice(MESSAGE);
    else if (typeof window.alert === 'function') window.alert(MESSAGE);
  }

  function hostBlocked(hostname) {
    var name = String(hostname || '').toLowerCase();
    if (!name) return false;
    for (var i = 0; i < hosts.length; i++) {
      var host = String(hosts[i] || '').toLowerCase();
      if (!host) continue;
      if (name === host || name.slice(-host.length - 1) === '.' + host) return true;
    }
    return false;
  }

  function blocked(raw) {
    var value = String(raw || '').trim();
    if (!value || value.charAt(0) === '#') return false;
    var url;
    try {
      url = new URL(value, window.location.href);
    } catch (err) {
      return false;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    return hostBlocked(url.hostname);
  }

  document.addEventListener('click', function (event) {
    if (event.defaultPrevented) return;
    var link = event.target && event.target.closest ? event.target.closest('a[href]') : null;
    if (!link || !blocked(link.getAttribute('href'))) return;
    event.preventDefault();
    event.stopPropagation();
    say();
  }, true);

  document.addEventListener('submit', function (event) {
    if (event.defaultPrevented) return;
    var action = event.target && event.target.getAttribute ? event.target.getAttribute('action') : '';
    if (!blocked(action)) return;
    event.preventDefault();
    event.stopPropagation();
    say();
  }, true);

  var nativeOpen = window.open;
  if (typeof nativeOpen === 'function') {
    window.open = function (url) {
      if (blocked(url)) {
        say();
        return null;
      }
      return nativeOpen.apply(window, arguments);
    };
  }
})();
