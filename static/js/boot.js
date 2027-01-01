/* Chạy TRƯỚC nét vẽ đầu tiên (nạp đồng bộ ở đầu <head>): xem ghi chú trong templates/base/head.html. */
(function (d) {
  var e = d.documentElement;
  if (!e.classList) return;
  e.classList.add('js-boot');
  /* Chữ chạy và hai tên menu là hiệu ứng lặp vô hạn: cho chúng chạy theo ĐỒNG HỒ chứ không theo lúc mở trang, nên sang
     trang khác thì chạy tiếp đúng chỗ đang dở, không trượt vào lại từ đầu. 120 giây chia hết cho cả hai chu kỳ 24 và 30 giây. */
  e.style.setProperty('--nhip', -(Date.now() % 120000) + 'ms');
  /* Bấm sang trang khác: trình duyệt giữ nguyên hình trang cũ (`@view-transition` trong common.css) cho tới khi trang mới đủ
     nội dung rồi mới đổi một lần. Trình duyệt chưa có tính năng này thì sự kiện không bao giờ tới, trang hiện theo lối cũ. */
  window.addEventListener('pagereveal', function (ev) {
    var turn = ev.viewTransition;
    if (!turn) return;
    if (turn.ready && turn.ready.catch) turn.ready.catch(function () {});
    if (turn.finished && turn.finished.catch) turn.finished.catch(function () {});
    function cut() { try { turn.skipTransition(); } catch (err) { /* đã xong */ } }
    if (!e.classList.contains('js-boot')) { cut(); return; }
    new MutationObserver(function (list, self) {
      if (e.classList.contains('js-boot')) return;
      self.disconnect();
      cut();
    }).observe(e, { attributes: true, attributeFilter: ['class'] });
  });
  /* Trang web đã đăng nhập: góc phải in sẵn hai nút "Đăng nhập", chờ auth_modal.js thay bằng ảnh đại diện rồi mới hiện. */
  try { if (window.localStorage.getItem('softmath.auth')) e.classList.add('acct-wait'); } catch (err) { /* bị chặn */ }
  /* Người gỡ lớp là static/js/steady.js, khi trang đã đủ chữ, công thức và phông. Hẹn giờ này chỉ cứu trang có
     tệp hỏng: đếm từ lúc trang đọc xong, vì mạng chậm mà gỡ sớm là khách thấy chữ thô `$…$` rồi mới thấy công thức. */
  function rescue() { setTimeout(function () { e.classList.remove('js-boot'); e.classList.remove('acct-wait'); }, 6500); }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', rescue); else rescue();
  setTimeout(function () { e.classList.remove('js-boot'); e.classList.remove('acct-wait'); }, 20000);

  /* ---- Thanh phần trăm khi mở màn hình mới ----
     Thanh gắn thẳng vào <html> nên có mặt trước cả khi thân trang tới, và đứng trên hình trang cũ lúc chuyển trang.
     Nó chỉ đọc các lớp đã có trên <html>: `steady-go` (vừa bấm link), `js-boot` (trang mới chưa đủ), `ajax-busy` (đang tải tại chỗ).
     Số phần trăm: 0-30 chờ máy chủ trả trang, 30-60 đọc trang, 60-95 tệp kèm theo (kiểu chữ, mã, ảnh), 100 là đã hiện đủ. */
  var KEY = 'softmath.open', bar, fill, text, timer = 0, now = 0, from = 0, mode = '', born = 0, closing = 0;
  function build() {
    if (bar) return;
    bar = d.createElement('div');
    bar.id = 'page-progress';
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-label', 'Đang mở trang');
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    fill = d.createElement('i');
    text = d.createElement('b');
    bar.appendChild(fill);
    bar.appendChild(text);
  }
  function show(value) {
    now = Math.max(now, Math.min(100, value));
    var n = Math.round(now);
    fill.style.transform = 'scaleX(' + now / 100 + ')';
    text.textContent = (mode === 'ajax' ? 'Đang tải ' : 'Đang mở trang ') + n + '%';
    bar.setAttribute('aria-valuenow', String(n));
  }
  /* Phần tệp kèm theo đã về: đếm thẻ trong trang và sổ tải của trình duyệt. */
  function files() {
    var all = d.querySelectorAll('link[rel="stylesheet"], script[src], img[src]:not([loading="lazy"])').length, got = 0;
    try {
      got = window.performance.getEntriesByType('resource').filter(function (r) {
        return r.responseEnd > 0 && /^(?:link|script|img|css)$/.test(r.initiatorType);
      }).length;
    } catch (err) { /* trình duyệt cũ */ }
    return all ? Math.min(1, got / all) : 1;
  }
  function tick() {
    var t = Date.now() - born;
    if (mode === 'leave') show(from + (30 - from) * (1 - Math.exp(-t / 1500)));
    else if (mode === 'ajax') show(92 * (1 - Math.exp(-t / 1200)));
    else {
      var goal = d.readyState === 'loading' ? 30 + 30 * files() : 60 + 35 * files();
      show(now + Math.max(0, goal - now) * .45 + Math.max(0, 96 - now) * .012);      // mạng chậm: số vẫn nhích đều, không đứng im
    }
  }
  function open(kind) {
    build();
    if (closing) { clearTimeout(closing); closing = 0; now = 0; }
    if (mode === kind) return;
    if (!mode) { now = 0; from = 0; }
    mode = kind;
    born = Date.now();
    bar.classList.remove('is-done');
    if (bar.parentNode !== e) e.appendChild(bar);
    tick();
    if (!timer) timer = setInterval(tick, 80);
  }
  function close() {
    if (!mode) return;
    clearInterval(timer);
    timer = 0;
    show(100);
    mode = '';
    bar.classList.add('is-done');
    closing = setTimeout(function () {
      closing = 0;
      now = 0;
      if (bar.parentNode) bar.parentNode.removeChild(bar);
    }, 450);
  }
  function read() {
    var c = e.classList;
    if (c.contains('js-boot')) open('boot');
    else if (c.contains('steady-go') || leaving) open('leave');
    else if (c.contains('ajax-busy')) open('ajax');
    else close();
  }
  var leaving = 0;
  /* Mã trong trang tự chuyển đi (nộp biểu mẫu, location.href): không qua cú bấm link nên bắt ở đây. */
  window.addEventListener('beforeunload', function () {
    clearTimeout(leaving);
    leaving = setTimeout(function () { leaving = 0; read(); }, 15000);      // hoá ra là tệp tải về, trang vẫn ở lại
    read();
  });
  window.addEventListener('pagehide', function () {
    try { window.sessionStorage.setItem(KEY, Math.round(now) + ' ' + Date.now()); } catch (err) { /* bị chặn */ }
  });
  window.addEventListener('pageshow', function (ev) {
    if (!ev.persisted) return;
    clearTimeout(leaving);
    leaving = 0;
    e.classList.remove('steady-go');
    read();
  });
  build();
  try {
    var old = (window.sessionStorage.getItem(KEY) || '').split(' ');
    window.sessionStorage.removeItem(KEY);
    if (old.length === 2 && Date.now() - old[1] < 60000) now = Math.min(30, +old[0] || 0);      // nối tiếp con số đang chạy ở trang cũ
  } catch (err) { /* bị chặn */ }
  var start = now;
  open('boot');
  show(Math.max(start, 12));
  if (window.MutationObserver) new MutationObserver(read).observe(e, { attributes: true, attributeFilter: ['class'] });
})(document);
