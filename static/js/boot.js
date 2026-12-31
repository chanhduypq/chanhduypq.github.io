/* Chạy TRƯỚC nét vẽ đầu tiên (nạp đồng bộ ở đầu <head>): xem ghi chú trong templates/base/head.html. */
(function (d) {
  var e = d.documentElement;
  if (!e.classList) return;
  e.classList.add('js-boot');
  /* Trang web đã đăng nhập: góc phải in sẵn hai nút "Đăng nhập", chờ auth_modal.js thay bằng ảnh đại diện rồi mới hiện. */
  try { if (window.localStorage.getItem('softmath.auth')) e.classList.add('acct-wait'); } catch (err) { /* bị chặn */ }
  /* Người gỡ lớp là static/js/steady.js, khi trang đã đủ chữ, công thức và phông. Hẹn giờ này chỉ cứu trang có
     tệp hỏng: đếm từ lúc trang đọc xong, vì mạng chậm mà gỡ sớm là khách thấy chữ thô `$…$` rồi mới thấy công thức. */
  function rescue() { setTimeout(function () { e.classList.remove('js-boot'); e.classList.remove('acct-wait'); }, 6500); }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', rescue); else rescue();
  setTimeout(function () { e.classList.remove('js-boot'); e.classList.remove('acct-wait'); }, 20000);
})(document);
