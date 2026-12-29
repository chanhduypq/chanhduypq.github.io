/* Chạy TRƯỚC nét vẽ đầu tiên (nạp đồng bộ ở đầu <head>): xem ghi chú trong templates/base/head.html. */
(function (d) {
  var e = d.documentElement;
  if (!e.classList) return;
  e.classList.add('js-boot');
  setTimeout(function () { e.classList.remove('js-boot'); }, 1500);
})(document);
