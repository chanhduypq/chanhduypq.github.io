/* demo_tracking.js — Ghi nhận hoạt động trên trang demo GitHub Pages (tĩnh, không backend).

   Chỉ dùng cho bản demo công khai: không đọc nội dung form ngoài dòng Góp ý người xem
   chủ động gửi; không đọc query string, cookie, dữ liệu cá nhân.

   Ba chỗ phải khớp nhau, lệch một chỗ là số liệu im lặng biến mất:
     1. URL Apps Script (`window.DEMO_TRACKING_URL`) nhận POST `action: 'demo-activity'`;
     2. khuôn lô `{ip, province, events: [{page, element, timestamp, content}]}` mà
        `demoActivity()` bên Code.gs nạp vào file `demo_<IP>.json` trên Google Drive;
     3. `services/demo_sync.py` đọc file đó rồi đưa vào bảng `demo_activities`.

   Vì sao trình duyệt phải tự tra IP: Apps Script web app KHÔNG thấy địa chỉ người gọi
   (`getRemoteHost` không khả dụng), nên máy xem demo là nơi duy nhất biết nó ở đâu.
   Tra hỏng thì vẫn ghi được, chỉ mất nhãn IP/tỉnh — trang demo không được chết vì
   một API bên thứ ba chậm. */
(function () {
  'use strict';

  var ENDPOINT = window.DEMO_TRACKING_URL;
  if (!ENDPOINT) return;               // Không cấu hình → không làm gì, trang vẫn bình thường.

  var BATCH_MAX = 10;                  // khớp DEMO_MAX_BATCH bên Code.gs
  var FLUSH_MS = 5000;
  var RETRY_KEY = 'demo_tracking_retry_queue';
  var WHO_KEY = 'demo_tracking_who';
  /* Trang demo không có server nhận form: chặn lượt gửi để người xem không rơi vào trang lỗi.
     Đặt `window.DEMO_FEEDBACK = false` thì form vẫn gửi thật như trong app. */
  var INTERCEPT_FORMS = window.DEMO_FEEDBACK !== false;
  // Lời cảm ơn chung cho mọi khối Góp ý trên bản demo — cũng là chữ feedback.js dùng.
  var DEMO_THANKS = window.DEMO_THANKS_TEXT = 'Em đã nhận được Góp ý của Quý vị. Em xin cảm ơn!';
  // Ứng viên tra IP + tỉnh: thử lần lượt, cái nào trả sớm thì dùng.
  var WHO_APIS = [
    {url: 'https://ipapi.co/json/', ip: 'ip', province: 'region'},
    {url: 'https://get.geojs.io/v1/ip/geo.json', ip: 'ip', province: 'region'}
  ];

  var queue = [];
  var flushTimer = null;
  var who = {ip: '', province: ''};

  // --- Lấy lại kết quả tra IP của phiên trước (khỏi gọi API hai lần trong một lượt xem) ---
  function loadWho() {
    try {
      var raw = sessionStorage.getItem(WHO_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        who.ip = String(parsed.ip || '').slice(0, 45);
        who.province = String(parsed.province || '').slice(0, 100);
      }
    } catch (_) {
      // sessionStorage bị chặn: coi như chưa tra được.
    }
  }

  function saveWho() {
    try {
      sessionStorage.setItem(WHO_KEY, JSON.stringify(who));
    } catch (_) {
      // Không để việc ghi cache làm hỏng lượt gửi.
    }
  }

  /* IP + tỉnh của CHÍNH máy đang xem, tra qua HTTPS (GitHub Pages là https nên API HTTP
     bị trình duyệt chặn). Mọi lỗi đều để trống: server ghi ip = "unknown". */
  function resolveWho(next) {
    if (who.ip) {
      next();
      return;
    }
    var index = 0;

    function attempt() {
      if (index >= WHO_APIS.length) {
        next();
        return;
      }
      var api = WHO_APIS[index++];
      var done = false;
      var timer = setTimeout(function () {
        if (!done) {
          done = true;
          attempt();
        }
      }, 4000);

      function settle(data) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (data && data[api.ip]) {
          who.ip = String(data[api.ip]).slice(0, 45);
          who.province = String(data[api.province] || '').trim().slice(0, 100);
          saveWho();
          next();
          return;
        }
        // Ứng viên hỏng (bị chặn, quá tải 429) không được kết thúc lượt tra: còn cái kia.
        attempt();
      }

      try {
        fetch(api.url, {method: 'GET', cache: 'no-store'})
          .then(function (resp) { return resp.ok ? resp.json() : null; })
          .then(settle)
          .catch(function () { settle(null); });
      } catch (_) {
        settle(null);
      }
    }

    attempt();
  }

  // --- Hàng đợi còn nợ của phiên trước -----------------------------------------
  function loadRetryQueue() {
    try {
      var raw = localStorage.getItem(RETRY_KEY);
      var parsed = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveRetryQueue(events) {
    try {
      if (events.length === 0) {
        localStorage.removeItem(RETRY_KEY);
      } else {
        localStorage.setItem(RETRY_KEY, JSON.stringify(events));
      }
    } catch (_) {
      // localStorage đầy hoặc bị chặn → chấp nhận mất dữ liệu, trang vẫn chạy.
    }
  }

  var pending = loadRetryQueue();
  if (pending.length) {
    queue = pending.concat(queue);
    saveRetryQueue([]);
  }

  // --- Tạo event ---------------------------------------------------------------
  /* Nhãn của nút/chức năng vừa chọn: lấy chữ hiển thị trước để bảng thống kê đọc được
     như người ("Luyện thi", "Gửi Góp ý"), chỉ khi không có chữ mới dùng thuộc tính. */
  /* Một chữ có dấu = MỘT ký tự. Vietkey/Unikey trên Windows gõ ra ký tự tổ hợp sẵn (`ệ`),
     còn bàn phím điện thoại gửi chữ thường + dấu thanh tách rời (`e` + U+0302 + U+0323). Hai
     dạng trông như nhau trên màn hình nhưng `length` khác nhau, nên cắt theo `length` từng lìa
     dấu khỏi chữ — ô Góp ý trần 2000 ký tự mà người dùng iPhone gõ tới limit là nhận chữ rách.
     Chuẩn NFC rồi mới cắt; sau NFC mỗi chữ Việt là một mã nên `Array.from` đếm đúng.
     Trang demo không có máy chủ Flask để sửa hộ, nên luật phải nằm ở đây. */
  function nfc(text) {
    var value = String(text == null ? '' : text);
    try {
      return value.normalize ? value.normalize('NFC') : value;
    } catch (_) {
      return value;
    }
  }

  function clip(text, limit) {
    var value = nfc(text);
    var chars = Array.from ? Array.from(value) : value.split('');
    return chars.length > limit ? chars.slice(0, limit).join('') : value;
  }

  function elementLabel(node) {
    if (!node || !node.tagName) return 'không rõ';
    var text = (node.textContent || '').replace(/\s+/g, ' ').trim();
    var label = text || node.getAttribute('aria-label') || node.getAttribute('title')
        || node.value || node.id || node.tagName.toLowerCase();
    label = nfc(label).replace(/\s+/g, ' ').trim();
    return label.length > 60 ? clip(label, 60) + '…' : (label || 'không rõ');
  }

  function makeEvent(element, extra) {
    var evt = {
      page: window.location.pathname,
      element: element,
      timestamp: new Date().toISOString()
    };
    if (extra) {
      for (var key in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, key)) {
          evt[key] = extra[key];
        }
      }
    }
    return evt;
  }

  // --- Gửi một lô -------------------------------------------------------------
  function endpoint() {
    var sep = ENDPOINT.indexOf('?') >= 0 ? '&' : '?';
    return ENDPOINT + sep + 'ip=' + encodeURIComponent(who.ip || 'unknown') +
      '&province=' + encodeURIComponent(who.province || '');
  }

  function envelope(events) {
    // `action` bắt buộc: doPost() bên Apps Script rẽ nhánh theo đúng trường này.
    return JSON.stringify({
      action: 'demo-activity',
      ip: who.ip || 'unknown',
      province: who.province || '',
      events: events
    });
  }

  function sendBatch(events) {
    var payload = envelope(events);
    var target = endpoint();
    /* sendBeacon chỉ an toàn CORS với "simple request": blob application/json bị chặn
       bằng preflight mà Apps Script không trả lời, nên dùng text/plain (server tự parse). */
    if (typeof navigator.sendBeacon === 'function') {
      try {
        if (navigator.sendBeacon(target, new Blob([payload], {type: 'text/plain;charset=UTF-8'}))) {
          return true;
        }
      } catch (_) {
        // Rơi vào fetch bên dưới.
      }
    }
    try {
      fetch(target, {
        method: 'POST',
        headers: {'Content-Type': 'text/plain;charset=UTF-8'},
        body: payload,
        keepalive: true,
        mode: 'no-cors'
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  // --- Đẩy event + lên lịch gửi ------------------------------------------------
  function enqueue(event) {
    queue.push(event);
    if (queue.length >= BATCH_MAX) {
      flush();
    } else if (!flushTimer) {
      flushTimer = setTimeout(flush, FLUSH_MS);
    }
  }

  function flush() {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (!queue.length) return;

    function send() {
      var batch = queue.splice(0, BATCH_MAX);
      // Hai lượt flush chồng nhau (bấm nút + rời trang cùng lúc) thì lượt sau=rỗng:
      // đừng gửi một file `demo_<IP>.json` chỉ có mỗi địa chỉ.
      if (!batch.length) {
        if (queue.length) flushTimer = setTimeout(flush, FLUSH_MS);
        return;
      }
      if (!sendBatch(batch)) {
        // Gửi thất bại: trả lại hàng đợi, dọn bớt nếu quá dài để không phình localStorage.
        queue = batch.concat(queue).slice(-BATCH_MAX * 20);
        if (queue.length > BATCH_MAX) saveRetryQueue(queue);
      }
      if (queue.length) flushTimer = setTimeout(flush, FLUSH_MS);
    }

    // Lô đầu tiên phải chờ tra xong IP, nếu không server chỉ thấy "unknown".
    resolveWho(send);
  }

  // --- Trang được mở -----------------------------------------------------------
  resolveWho(function () {
    enqueue(makeEvent('Mở trang'));
  });

  // --- Click vào link/nút ------------------------------------------------------
  document.addEventListener('click', function (e) {
    var target = e.target;
    if (!target || !target.closest) return;
    var el = target.closest('a, button, [role="button"], input[type="submit"], input[type="button"]');
    if (!el) return;
    enqueue(makeEvent(elementLabel(el)));
  }, true);

  // --- Form Góp ý --------------------------------------------------------------
  /* Ô Góp ý ở chân trang do static/js/feedback.js dựng SAU khi tệp này nạp, nên phải nghe ở
     cấp tài liệu — và phải nghe ở pha CHẶN: handler của chính trang chạy ở pha ĐÍCH rồi xóa
     `input.value` ngay khi in lời cảm ơn (feedback.js), nên mạch pha NỔI chỉ đọc được một ô
     trống. Nội dung Góp ý mất mà không ai báo. Mạch này vì vậy CHỈ ĐỌC, không ghi gì lên ô. */
  var FEEDBACK_BOX = '#fb-input';

  document.addEventListener('submit', function (event) {
    var form = event.target;
    if (!form || !form.querySelector) return;
    var box = form.querySelector(FEEDBACK_BOX);
    if (!box) return;
    var content = nfc(box.value || '').trim();
    if (!content) return;
    if (content.length > 2000) content = clip(content, 2000) + '...';
    enqueue(makeEvent('Góp ý', {content: content}));
    flush();
  }, true);

  // --- Form chức năng ----------------------------------------------------------
  /* Chặn lượt gửi thật (GitHub Pages không có máy chủ nhận) nhưng nghe ở pha NỔI và bỏ qua
     form đã có mạch riêng — `defaultPrevented` là dấu hiệu trang đó tự xử lý. Pha chặn ở đây
     từng gom MỌI textarea thành Góp ý rồi xoá chữ người xem vừa gõ, khiến câu hỏi biến mất
     trước khi trang kịp đọc (khung chat "Mẹ và bé", Soạn văn bản…), và nội dung đó bị gửi lên
     Drive ngoài phạm vi đã hứa ("không đọc nội dung form ngoài dòng Góp ý"). */
  document.addEventListener('submit', function (event) {
    var form = event.target;
    if (!form || !form.querySelector) return;
    if (form.querySelector(FEEDBACK_BOX)) return;  // feedback.js tự hiển thị lời cảm ơn
    if (!INTERCEPT_FORMS || event.defaultPrevented) return;
    var field = form.querySelector('textarea');
    if (!field || !form.querySelector('button[type="submit"], input[type="submit"]')) return;
    event.preventDefault();
    var note = form.querySelector('.demo-feedback-done');
    if (!note) {
      note = document.createElement('p');
      note.className = 'demo-feedback-done small text-muted mt-2 mb-0';
      note.textContent = DEMO_THANKS;
      form.appendChild(note);
    }
    field.value = '';
  }, false);

  // --- Gửi nốt khi rời trang ---------------------------------------------------
  window.addEventListener('beforeunload', flush);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) flush();
  });

  /* Đầu mối cho các tệp demo khác ghi một sự kiện CÓ MANG DỮ LIỆU RIÊNG. Hộp thoại nhận diện
     máy khách (static/js/identity_gate.js) cần chở theo `identity`, thứ mà một cú click thông
     thường không có. Chỉ trỏ vào hai hàm sẵn có — không dựng hàng đợi thứ hai, vì hai hàng đợi
     là hai lần gửi trùng cho cùng một lượt xem. */
  window.DemoTracking = {
    event: function (element, extra) {
      enqueue(makeEvent(element, extra));
    },
    flush: flush
  };
})();
