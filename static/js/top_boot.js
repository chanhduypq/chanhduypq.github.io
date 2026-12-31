/* Đo dải đính đỉnh NGAY khi nó vừa đọc xong, trước khi menu và nội dung kịp vẽ: chỗ chừa đầu trang đúng từ nét đầu,
   khỏi vẽ theo số dự phòng rồi nhảy lên. Gọi lại đúng hàm của common.js nên chỉ có một luật đo. */
if (window.syncFixedLayout) window.syncFixedLayout();
