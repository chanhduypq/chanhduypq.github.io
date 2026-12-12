/* ==========================================================================
   ai_wait.js — MỘT kiểu chờ AI cho mọi chatbox (bản chuẩn = "Trợ giúp")

   Vì sao có file này: trước đây mỗi chatbox tự báo "đang chờ" một cách — chỗ thì dòng
   chữ nhỏ dưới ô nhập, chỗ thì bóng nói "đang suy nghĩ", chỗ thì im lặng — nên cùng một
   lượt hỏi mà trang này có thanh tiến trình, trang kia chỉ đổi chữ. File này chép đúng
   những gì static/js/chat_assistant.js vẫn làm vào một hàm dùng chung, GIỮ NGUYÊN tên lớp
   CSS và khuôn câu chữ để mọi nơi hiển thị giống hệt nhau — chỗ duy nhất khác là CHỦ THỂ đứng
   đầu câu, xem `waitingText` bên dưới.

   Ba việc AIWait làm lúc chờ AI trả lời:
     1. khoá trang: <html class="chat-disabled"> — không bấm, không bôi đen được nữa;
     2. lớp phủ tiến trình .ca-loading-overlay gồm .ca-loading-progress (thanh chạy
        .ca-loading-fill + chữ .ca-loading-text) neo ngay dưới mép thanh menu;
     3. khi chữ về từng mảnh (SSE), setText() chép mảnh đã về lên chỗ chữ tiến trình.

   CSS nằm ở static/css/common.css (mọi trang đều nạp), KHÔNG nằm trong
   chat_assistant.css nữa: module không bật cờ Trợ giúp vẫn phải có đúng kiểu chờ này.

   Khối nào muốn vẫn bấm được lúc trang đang khoá thì tự đánh dấu `data-ai-wait-keep`
   (đó là cách #ca-root của "Trợ giúp" còn sống, xem common.css).
  ========================================================================== */
(function (global) {
  'use strict';

  /* Câu chờ ghép từ CHỦ THỂ: mọi hộp chat dùng chung MỘT đuôi ở dưới, chỉ khác ai đang suy
     nghĩ. Hỏi đáp Toán mang nhân vật "Giáo viên 1 kèm 1" nên phải gọi thầy, không gọi
     "Hệ thống" (yêu cầu 12-12). Khuôn câu nằm lại MỘT chỗ trong tệp này — thêm chủ thể mới là
     thêm một khóa vào SUBJECTS, không file nào được chép tay câu chữ (luật ghim ở
     tests/test_ai_wait.py). */
  var WAITING_TAIL = ' đang suy nghĩ để trả lời bạn. Vui lòng đợi trong giây lát.';
  var SUBJECTS = {he_thong: 'Hệ thống', giao_vien: 'Giáo viên'};

  function waitingText(subject) {
    return (SUBJECTS[subject] || SUBJECTS.he_thong) + WAITING_TAIL;
  }

  function placeholderText(subject) {
    return waitingText(subject) + ' Xin cảm ơn';
  }

  var WAITING = waitingText();
  var PLACEHOLDER = placeholderText();
  /* Câu nói khi máy trợ giúp không trả lời được. Trước đây mỗi nơi tự viết một câu,
     trong đó common.js và "Trợ giúp" kể tên phần mềm và lệnh chạy máy — luật chung của
     hệ thống là không đưa chi tiết kỹ thuật lên màn hình người dùng (kể cả trang quản trị),
     nên gom về một câu không lộ internals và dùng chung để hai nơi khỏi trôi chữ. */
  var OFFLINE = 'Hệ thống trợ giúp đang tạm nghỉ. Bạn thử lại sau vài phút nhé.';

  /* Trang demo công khai (GitHub Pages) chưa chạy được AI. `DEMO_AI_MESSAGE` do
     tools/deploy_github_pages.py châm vào từng trang: có thì lớp phủ nói câu đó và tự
     mở lại trang, không thì mọi thứ y hệt như trong ứng dụng. Đọc trễ vì tệp này được nạp
     TRƯỚC đoạn châm chữ, nếu lấy ngay lúc chạy thì luôn thấy rỗng. */
  function demoMessage() {
    return String(global.DEMO_AI_MESSAGE || '').trim();
  }
  var UNLOCK_MS = 1500;   // trang không bị khoá chờ mãi trên bản demo
  var CLEAR_MS = 12000;   // chữ vẫn đọc được, nhưng không dính khắp lượt xem sau

  var overlay = null;
  var textBox = null;
  var unlockTimer = null;
  var clearTimer = null;

  function clearTimers() {
    if (unlockTimer) {
      clearTimeout(unlockTimer);
      unlockTimer = null;
    }
    if (clearTimer) {
      clearTimeout(clearTimer);
      clearTimer = null;
    }
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function setText(text) {
    if (!textBox) return;
    // Trên bản demo chỉ có một câu duy nhất: chữ tiến trình của từng chatbox không đè lên.
    var value = String(demoMessage() || text || WAITING);
    if (textBox.textContent !== value) textBox.textContent = value;
  }

  /* `label` để trống thì dùng câu chờ chuẩn; truyền vào khi muốn lớp phủ nói tiếp
     nội dung AI đã viết được tới đâu (luồng SSE của "Trợ giúp"). */
  function show(label) {
    if (!overlay) {
      overlay = el('div', 'ca-loading-overlay');
      overlay.setAttribute('role', 'status');
      overlay.setAttribute('aria-live', 'polite');
      var progress = el('div', 'ca-loading-progress');
      progress.appendChild(el('div', 'ca-loading-fill'));
      textBox = el('div', 'ca-loading-text', WAITING);
      progress.appendChild(textBox);
      overlay.appendChild(progress);
      document.body.appendChild(overlay);
    }
    document.documentElement.classList.add('chat-disabled');
    var demo = demoMessage();
    setText(demo || label || WAITING);
    if (demo) {
      /* Mọi chức năng gọi mô hình đều mở lớp phủ chờ ở đây, nên đây là chỗ duy nhất cần hỏi
         danh tính: bản demo không có tài khoản, admin chỉ còn dấu máy khách để phân biệt ai. */
      if (global.SoftMathIdentityGate) { global.SoftMathIdentityGate.ask('ai'); }
      clearTimers();
      unlockTimer = setTimeout(function () {
        document.documentElement.classList.remove('chat-disabled');
      }, UNLOCK_MS);
      clearTimer = setTimeout(hide, CLEAR_MS);
    }
    return overlay;
  }

  function hide() {
    clearTimers();
    document.documentElement.classList.remove('chat-disabled');
    if (!overlay) return;
    if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    overlay = null;
    textBox = null;
  }

  global.AIWait = {
    show: show,
    hide: hide,
    setText: setText,
    visible: function () { return !!overlay; },
    /* Hai mạch AI còn lại (SSE trong common.js, "Trợ giúp" trong chat_assistant.js) hỏi
       chỗ này trước khi gọi máy chủ: bản demo không có máy chủ nên chúng phải nói ngay
       thay vì chờ rồi báo lỗi. `demoText` rỗng = ứng dụng thật, làm như cũ. */
    demoText: demoMessage,
    demoBlocked: function () { return !!demoMessage(); },
    WAITING_TEXT: WAITING,
    PLACEHOLDER_TEXT: PLACEHOLDER,
    /* Hai hàm ghép câu theo chủ thể cho trang cần gọi đúng tên người trả lời (Hỏi đáp Toán:
       'giao_vien'). Truyền khóa lạ thì rơi về 'Hệ thống' — không bao giờ trả chữ rỗng. */
    waitingText: waitingText,
    placeholderText: placeholderText,
    OFFLINE_TEXT: OFFLINE
  };
})(window);
