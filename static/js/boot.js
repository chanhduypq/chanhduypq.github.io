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
})(document);
