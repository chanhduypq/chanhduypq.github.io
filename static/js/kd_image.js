/* Hình trong đề thi: chạm để xem to, tệp hỏng thì nói rõ thay vì để biểu tượng ảnh vỡ. */
(function () {
  'use strict';
  if (window.__kdImage) return;
  window.__kdImage = true;

  function broken(img) {
    var note = document.createElement('span');
    note.className = 'kd-img-missing';
    note.textContent = document.getElementById('exam-form')
      ? '[Hình không tải được. Máy sẽ tự tải lại khi có mạng; vẫn không thấy thì em làm câu khác trước.]' : '[Hình không tải được.]';
    note.__img = img;
    if (img.parentNode) img.parentNode.replaceChild(note, img);
  }

  /* Có mạng lại thì hình tự hiện, không bắt em tải lại trang giữa giờ thi. */
  function again() {
    [].forEach.call(document.querySelectorAll('.kd-img-missing'), function (note) {
      var img = note.__img;
      if (!img) return;
      var fresh = new Image();
      fresh.onload = function () { if (note.parentNode) { img.src = fresh.src; note.parentNode.replaceChild(img, note); } };
      fresh.src = img.getAttribute('src').split('?')[0] + '?thu=' + Date.now();
    });
  }
  window.addEventListener('online', again);
  window.setInterval(function () { if (navigator.onLine !== false && document.querySelector('.kd-img-missing')) again(); }, 30000);

  /* Phòng thi: tải sẵn hình của các câu sau, mạng chập chờn giữa giờ thì hình đã nằm trong máy. */
  function preload() {
    if (!document.getElementById('exam-form')) return;
    [].forEach.call(document.querySelectorAll('#exam-form img.kd-img[loading=lazy]'), function (img) { img.loading = 'eager'; });
  }
  preload();
  document.addEventListener('ajax:swapped', preload);

  /* Sự kiện error của ảnh không nổi bọt nên bắt ở pha đi xuống. */
  document.addEventListener('error', function (ev) {
    var img = ev.target;
    if (img && img.tagName === 'IMG' && img.classList.contains('kd-img')) broken(img);
  }, true);
  [].forEach.call(document.querySelectorAll('img.kd-img'), function (img) {
    if (img.complete && !img.naturalWidth && img.getAttribute('loading') !== 'lazy') broken(img);
  });



  function close() {
    var old = document.getElementById('kd-zoom');
    if (old) old.remove();
  }

  document.addEventListener('click', function (ev) {
    var img = ev.target;
    if (img && img.closest && img.closest('#kd-zoom')) { close(); return; }
    if (!img || img.tagName !== 'IMG' || !img.classList.contains('kd-img') || img.closest('label')) return;
    close();
    var box = document.createElement('div');
    box.id = 'kd-zoom';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Hình phóng to, chạm để đóng');
    box.style.cssText = 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.8);display:flex;overflow:auto;padding:12px;cursor:zoom-out';
    var big = document.createElement('img');
    big.src = img.src;
    big.alt = img.alt;
    big.style.cssText = 'margin:auto;background:#fff;padding:8px;width:min(100%,' + Math.max(600, (img.naturalWidth || 300) * 2) + 'px);height:auto';
    box.appendChild(big);
    document.body.appendChild(box);
  });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') close(); });
})();

/* Nút "In kết quả". */
if (window.smActions) window.smActions({
  inTrang: function () { window.print(); }
});
