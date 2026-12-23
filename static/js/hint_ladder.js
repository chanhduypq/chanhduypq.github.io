/* Thang gợi ý (M4): mỗi lần bấm "Xem gợi ý" mở thêm MỘT nấc, theo thứ tự 1 → 4.
 *
 * Chữ gợi ý đã có sẵn trong trang (ẩn bằng thuộc tính hidden) — server đã bỏ mọi nấc lộ đáp số,
 * JS chỉ lo mở dần. Ủy nhiệm sự kiện ở document vì trang được nạp lại qua AJAX; chạy hai lần
 * cũng không gắn hai listener.
 */
(function () {
  'use strict';
  if (window.__kdHintLadder) return;
  window.__kdHintLadder = true;

  document.addEventListener('click', function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-hint-next]') : null;
    if (!btn) return;
    var box = btn.closest('[data-hint-ladder]');
    if (!box) return;
    ev.preventDefault();
    var hidden = box.querySelectorAll('[data-hint][hidden]');
    /* Công thức trong nấc ẩn đã được renderPageMath vẽ cùng cả trang (đi qua cả nút ẩn). */
    if (hidden.length) hidden[0].hidden = false;
    /* Phiên ôn / luyện câu đếm số nấc đã mở để tính điểm ít hơn (ô ẩn `hints_<id>`). */
    var count = box.querySelector('[data-hint-count]');
    if (count) count.value = String(box.querySelectorAll('[data-hint]:not([hidden])').length);
    var left = hidden.length - 1;
    if (left <= 0) {
      btn.remove();
    } else {
      btn.textContent = 'Xem gợi ý tiếp (còn ' + left + ')';
    }
  });
})();
