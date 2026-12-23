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

   Chờ lâu thì lớp phủ nói thêm đã chờ bao nhiêu giây, và khối gọi truyền `cancel` thì chìa nút
   "Hủy chờ" — xem PROGRESS_AFTER_S dưới đây (lý do đo được, không phải trang trí).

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
  /* Câu chờ của BỘ CHUYỂN TÀI LIỆU (/document-converter): máy đang in/xuất File/Tập tin chứ không
     "suy nghĩ để trả lời", nên không dùng đuôi chung của hộp chat. Chữ này nằm đây MỘT lần để trang
     trên máy và trang web tĩnh nói giống hệt nhau (yêu cầu 15-12); luật ghim ở tests/test_ai_wait.py. */
  var CONVERTING = 'Hệ thống đang chuyển đổi. Vui lòng chờ đợi trong giây lát';
  /* Câu nói khi máy trợ giúp không trả lời được. Trước đây mỗi nơi tự viết một câu,
     trong đó common.js và "Trợ giúp" kể tên phần mềm và lệnh chạy máy — luật chung của
     hệ thống là không đưa chi tiết kỹ thuật lên màn hình người dùng (kể cả trang quản trị),
     nên gom về một câu không lộ internals và dùng chung để hai nơi khỏi trôi chữ. */
  var OFFLINE = 'Hệ thống trợ giúp đang tạm nghỉ. Bạn thử lại sau vài phút nhé.';

  /* Chữ chờ đứng im quá lâu thì người dùng không biết mình còn đường thoát. Số đo 13-12
     (#bug_9d6f0acf, "Giáo viên 1 kèm 1"): một lượt hỏi hết 112 s, trong đó 88 s đầu chưa có
     chữ nào — lớp phủ chỉ lặp lại đúng một câu "Vui lòng đợi trong giây lát" nên học sinh
     ngồi đợi vô vọng. Từ ngưỡng dưới đây lớp phủ nói thêm đã chờ bao lâu (khuôn chữ lấy từ
     "Đang chấm bài" ở modules/hoc_toan/static/js/exam.js: một nguồn sự thật cho kiểu tin này).
     Nút "Hủy chờ" thì vẽ NGAY khi khối gọi truyền hàm hủy: bấm nhầm ô gửi cũng phải thoát được
     tức thì, không phải chịu đợi 10 s.
     10 s: ngắn hơn thì đa số lượt còn đang chạy bình thường, thêm chữ là rung màn hình vô ích. */
  var PROGRESS_AFTER_S = 10;
  var ELAPSED_LINE = 'Đã chờ %d giây. Máy có thể mất vài phút — bạn cứ đợi nhé.';

  /* Trang demo công khai (GitHub Pages) chưa chạy được AI. `DEMO_AI_MESSAGE` do
     tools/deploy_github_pages.py châm vào từng trang: có thì lớp phủ nói câu đó và tự
     mở lại trang, không thì mọi thứ y hệt như trong ứng dụng. Đọc trễ vì tệp này được nạp
     TRƯỚC đoạn châm chữ, nếu lấy ngay lúc chạy thì luôn thấy rỗng. */
  function demoMessage() {
    /* Trang đã có cầu nối ứng dụng (static/js/app_bridge.js, đợt 2 ngày 23-12): việc chạy thật trên
       máy qua đường hầm, nên lớp phủ chờ như trong ứng dụng chứ không đọc câu "chưa nối AI". */
    if (global.AppBridge && global.AppBridge.pageBridged && global.AppBridge.pageBridged()) return '';
    return String(global.DEMO_AI_MESSAGE || '').trim();
  }
  var UNLOCK_MS = 1500;   // trang không bị khoá chờ mãi trên bản demo
  var CLEAR_MS = 12000;   // chữ vẫn đọc được, nhưng không dính khắp lượt xem sau

  var overlay = null;
  var textBox = null;
  var shownLabel = '';
  var labelWins = false;
  var forcedLabel = '';
  var elapsedBox = null;
  var cancelBox = null;
  var onCancel = null;
  var startedAt = 0;
  var unlockTimer = null;
  var clearTimer = null;
  var tickTimer = null;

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

  function elapsedLine(sec) {
    return ELAPSED_LINE.replace('%d', String(sec));
  }

  function scheduleTick(delay) {
    if (tickTimer) clearTimeout(tickTimer);
    tickTimer = setTimeout(tick, delay);
  }

  /* Mỗi giây một lần, đúng nhịp mà "Đang chấm bài" đã dùng (exam.js). Tự tắt khi hết lớp phủ,
     và khi một luồng SSE đang đổ chữ tiến trình vào hộp: đã có chữ thật thì số giây vô nghĩa. */
  function tick() {
    tickTimer = null;
    if (!overlay || !elapsedBox) return;
    var sec = Math.round((Date.now() - startedAt) / 1000);
    if (textBox && textBox.textContent !== shownLabel) {
      elapsedBox.textContent = '';
      return;
    }
    if (sec < PROGRESS_AFTER_S) {
      scheduleTick((PROGRESS_AFTER_S - sec) * 1000);
      return;
    }
    elapsedBox.textContent = elapsedLine(sec);
    scheduleTick(1000);
  }

  function startProgress(cancel) {
    onCancel = typeof cancel === 'function' ? cancel : null;
    if (!overlay || !textBox) return;
    if (!startedAt) startedAt = Date.now();
    if (!elapsedBox) {
      elapsedBox = el('div', 'ca-loading-elapsed');
      /* `aria-live="off"`: lớp phủ là một vùng `role="status"`, nên chữ đổi mỗi giây sẽ bị
         trình đọc nhãn lặp lại từng nhịp. Để im: ai cần vẫn đọc được trên màn hình. */
      elapsedBox.setAttribute('aria-live', 'off');
      textBox.parentNode.appendChild(elapsedBox);
    }
    elapsedBox.textContent = '';
    if (onCancel && !cancelBox) {
      cancelBox = el('button', 'ca-loading-cancel', 'Hủy chờ');
      cancelBox.setAttribute('type', 'button');
      /* Trang bị `html.chat-disabled` chặn mọi cú bấm; khối này phải tự xin sống. */
      cancelBox.setAttribute('data-ai-wait-keep', '');
      cancelBox.onclick = function () {
        var run = onCancel;
        hide();
        if (run) run();
      };
      textBox.parentNode.appendChild(cancelBox);
    }
    scheduleTick(PROGRESS_AFTER_S * 1000);
  }

  function stopProgress() {
    if (tickTimer) {
      clearTimeout(tickTimer);
      tickTimer = null;
    }
    startedAt = 0;
    onCancel = null;
    elapsedBox = null;
    cancelBox = null;
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function setText(text) {
    if (!textBox) return;
    /* Bản demo mặc định chỉ có MỘT câu duy nhất (chữ của DEMO_AI_MESSAGE), nên chữ tiến trình của
       từng chatbox không đè lên. `labelWins` là lời xin rõ ràng của chỗ gọi: người viết đã chọn chữ
       thì giữ chữ của họ, kể cả trên trang tĩnh. */
    var value = String(labelWins ? (text || forcedLabel || WAITING)
                                : (demoMessage() || text || WAITING));
    if (textBox.textContent !== value) textBox.textContent = value;
  }

  /* `label` để trống thì dùng câu chờ chuẩn; truyền vào khi muốn lớp phủ nói tiếp
     nội dung AI đã viết được tới đâu (luồng SSE của "Trợ giúp"). `cancel` là hàm hủy của
     khối gọi (chỉ những nơi có lượt dài mới truyền): có thì lớp phủ chìa nút "Hủy chờ".
     `opts.forceLabel` bắt phần: truyền vào khi chỗ gọi có câu chữ RIÊNG của việc đang làm
     (bộ chuyển đổi File/Tập tin) và không muốn cờ demo ghi đè lên câu đó. */
  function show(label, cancel, opts) {
    labelWins = !!(opts && opts.forceLabel) && !!label;
    forcedLabel = labelWins ? String(label) : '';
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
    var text = (labelWins || !demo) ? (label || WAITING) : demo;
    setText(text);
    shownLabel = text;
    if (demo) {
      /* Yêu cầu 15-12: BỎ hẳn hộp "Cho em xin thông tin liên hệ" ở đây. Trước đây mọi lượt gọi
         model trên trang tĩnh đều bị hỏi danh tính TRƯỚC khi khách thấy modal đăng nhập, thành ra
         hai hộp chồng nhau và hộp sai lại xuất hiện trước. Trang nào cần hỏi thì hỏi ở luồng của
         nó (biểu mẫu ghi dữ liệu vẫn hỏi qua ajax.js); lớp phủ chờ chỉ làm đúng việc chờ. */
      clearTimers();
      unlockTimer = setTimeout(function () {
        document.documentElement.classList.remove('chat-disabled');
      }, UNLOCK_MS);
      clearTimer = setTimeout(hide, CLEAR_MS);
    } else {
      /* Bản demo không có lượt gọi nào để hủy, nên cũng không cần đếm giây. */
      startProgress(cancel);
    }
    return overlay;
  }

  function hide() {
    clearTimers();
    stopProgress();
    shownLabel = '';
    labelWins = false;
    forcedLabel = '';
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
    /* Câu chờ của bộ chuyển đổi File/Tập tin: một nguồn cho cả ứng dụng trên máy lẫn trang web
       tĩnh, để hai bên không tự viết hai câu khác nhau. */
    convertingText: function () { return CONVERTING; },
    CONVERTING_TEXT: CONVERTING,
    OFFLINE_TEXT: OFFLINE
  };
})(window);
