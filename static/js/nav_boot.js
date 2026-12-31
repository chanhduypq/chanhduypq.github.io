/* Đánh dấu nút menu đang đứng ngay khi khối menu vừa phân tích xong — xem templates/base/menu.html. */
if (window.NAV_ACTIVE && window.NAV_ACTIVE.mark) window.NAV_ACTIVE.mark();
/* Đầu trang đủ hình rồi thì cho hiện: xem `.top-ready` trong common.css. */
if (window.syncFixedLayout) window.syncFixedLayout();
if (document.documentElement.classList) document.documentElement.classList.add("top-ready");
