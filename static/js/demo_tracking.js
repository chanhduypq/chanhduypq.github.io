/* demo_tracking.js — Ghi nhận hoạt động trên trang demo GitHub Pages (tĩnh, không backend).

   Chỉ dùng cho bản demo công khai: không đọc nội dung form ngoài dòng Góp ý người xem
   chủ động gửi; không đọc query string, cookie, dữ liệu cá nhân.

   Ba chỗ phải khớp nhau, lệch một chỗ là số liệu im lặng biến mất:
     1. URL Apps Script (`window.DEMO_TRACKING_URL`) nhận POST `action: 'demo-activity'`;
     2. khuôn lô `{ip, province, inbox, events: [{page, element, timestamp, content}]}` mà
        `demoActivity()` bên Code.gs nạp vào file `demo_<IP>.json` trên Google Drive;
     3. `services/demo_sync.py` đọc file đó rồi đưa vào bảng `demo_activities`.

   Chiều NGƯỢC (admin trả lời Góp ý) cũng đi qua đúng hai chỗ: `inbox` — một uuid trình duyệt
   tự sinh, giữ ở localStorage — được ghi vào file demo, trang /admin_feedback tra ra nó qua
   `services/demo_reply_store.py`, còn lời trả lời thì đọc lại bằng JSONP ở cuối tệp này.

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
  /* Hộp thư trả lời của CHÍNH máy đang xem. Người demo không có cd key, mà dấu máy (fp_hash)
     thì chỉ có khi khách chịu qua hộp thoại nhận diện — phần lớn thì không. Nên trình duyệt tự
     phát cho mình một mã gồm 36 ký tự, giữ kín trong localStorage, gửi kèm mọi lượt ghi: đó là
     chỗ duy nhất admin có thể bỏ lời trả lời vào mà chỉ máy này đọc được. */
  var INBOX_KEY = 'demo_tracking_inbox';
  var INBOX_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  /* Nhãn dòng chở một lượt hỏi-đáp ĐÃ CÓ LỜI của cầu nối AI. Phải khớp từng chữ với
     `demo_sync.AI_CHAT_ELEMENT` (bên Python) — lệch là dòng thành "Góp ý" vô nghĩa. */
  var AI_CHAT_ELEMENT = 'Chat AI Học tập cá nhân';
  /* Người dùng của bản demo: sinh từ DẤU TRÌNH DUYỆT chứ không từ mã máy. Khách mở link nào
     cũng có mã này ngay, nên trang "Học tập cá nhân" hỏi đáp được mà không phải đăng nhập.
     `static/js/device_identity.js` là nơi tính mã (một chỗ duy nhất), tệp này chỉ đọc lại;
     khuôn `u-` + 16 ký tự base32 trùng với `USER_RE` bên kia. Trình duyệt thiếu tệp đó thì tạm
     dùng mã ngẫu nhiên để khách vẫn hỏi được. */
  var USER_KEY = 'demo_tracking_user';
  var USER_RE = /^u-[0-9a-z]{16}$/;
  var SEEN_KEY = 'demo_tracking_reply_seen';   // + ':' + hộp thư
  var MARKER_KEY = 'demo_tracking_reply_after'; // + ':' + hộp thư
  // Lịch hỏi lời trả lời: hỏi sớm một lần lúc mở trang, sau đó mỗi 45 giây; lỗi thì lùi dần.
  var REPLY_FIRST_MS = 8000;
  var REPLY_STEP_MS = 45000;
  var REPLY_MAX_MS = 900000;           // 15 phút — trần lùi khi mạng liên tục hỏng
  var REPLY_TIMEOUT_MS = 12000;        // một lượt hỏi treo quá 12 giây coi như hỏng
  var SEEN_MAX = 40;                   // không giữ lịch sử đã đọc vô hạn
  var REPLY_TITLE = 'Có lời trả lời cho Góp ý của Quý vị';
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

  // --- Hộp thư trả lời của máy này ------------------------------------------------
  /* `crypto.randomUUID()` có mặt ở mọi trình duyệt hiện đại chạy trên https (trang demo là
     GitHub Pages nên luôn https). Bản thiếu thì tự quay theo RFC 4122 — mã này không cần bí
     mật mật mã, nó chỉ là địa chỉ hộp thư của một lượt xem, và mã tự sinh vẫn đúng khuôn 36 ký
     tự mà Apps Script kiểm tra. */
  function newInboxId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      try {
        return String(window.crypto.randomUUID()).toLowerCase();
      } catch (_) {
        // Rơi xuống bản tự quay.
      }
    }
    var hex = '0123456789abcdef';
    var out = '';
    for (var i = 0; i < 36; i++) {
      if (i === 8 || i === 13 || i === 18 || i === 23) {
        out += '-';
      } else if (i === 14) {
        out += '4';
      } else if (i === 19) {
        out += hex.charAt(8 + Math.floor(Math.random() * 4));
      } else {
        out += hex.charAt(Math.floor(Math.random() * 16));
      }
    }
    return out;
  }

  var inbox = '';

  function inboxId() {
    if (inbox) return inbox;
    var stored = '';
    try {
      stored = String(localStorage.getItem(INBOX_KEY) || '').toLowerCase();
    } catch (_) {
      stored = '';
    }
    if (!INBOX_RE.test(stored)) {
      stored = newInboxId();
      try {
        localStorage.setItem(INBOX_KEY, stored);
      } catch (_) {
        // localStorage bị chặn: vẫn dùng mã này cho lượt xem hiện tại, chỉ mất nó khi tải lại.
      }
    }
    inbox = stored;
    return inbox;
  }

  // --- Người dùng của máy này ---------------------------------------------------
  /* Dấu trình duyệt do `device_identity.js` thu; ở đây chỉ lấy MÃ NGƯỜI DÙNG ổn định: cùng máy
     thì cùng mã, xóa localStorage vẫn ra mã cũ nên admin biết hai lượt hỏi là một người. */
  var user = '';

  function userId() {
    if (user) return user;
    var stored = '';
    try {
      stored = String(localStorage.getItem(USER_KEY) || '');
    } catch (_) {
      stored = '';
    }
    if (USER_RE.test(stored)) {
      user = stored;
      return user;
    }
    var made = '';
    if (window.SoftMathIdentity && typeof window.SoftMathIdentity.userId === 'function') {
      try {
        made = String(window.SoftMathIdentity.userId() || '');
      } catch (_) {
        made = '';
      }
    }
    if (!USER_RE.test(made)) {
      // Thiếu `device_identity.js` (trang cũ còn cache, tệp chưa kịp tải): vẫn có mã, chỉ mất
      // tính tất định — đủ để khách hỏi, và mã này được giữ lại nên cả lượt xem dùng một mã.
      made = 'u-' + newInboxId().replace(/-/g, '').slice(0, 16);
      try {
        localStorage.setItem(USER_KEY, made);
      } catch (_) {
        // Không giữ được thì dùng cho lượt xem hiện tại.
      }
    }
    user = made;
    return user;
  }

  /* Trang "Học tập cá nhân" muốn hỏi tại chỗ: đăng ký một nhánh nghe lời trả lời rồi đẩy câu
     hỏi đi theo đúng ngả Góp ý. */
  var answerHooks = [];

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
      '&province=' + encodeURIComponent(who.province || '') +
      // Hỏi trên URL LẪN trong khuôn gửi: `demoIp_`/`demoInbox_` bên Apps Script đọc cả hai,
      // nên một client cũ chỉ gửi query vẫn ghi được hộp thư.
      '&inbox=' + encodeURIComponent(inboxId()) +
      '&user=' + encodeURIComponent(userId());
  }

  function envelope(events) {
    // `action` bắt buộc: doPost() bên Apps Script rẽ nhánh theo đúng trường này.
    return JSON.stringify({
      action: 'demo-activity',
      ip: who.ip || 'unknown',
      province: who.province || '',
      inbox: inboxId(),
      user: userId(),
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

  // --- Lời trả lời của người phát hành ------------------------------------------
  /* Vì sao phải là JSONP mà không phải fetch: web app Apps Script KHÔNG tự đặt được header CORS
     (mọi lượt Góp ý ở trên vì vậy gửi `no-cors` và không đọc phản hồi), nên thân đáp của một lời
     fetch bị trình duyệt chặn. Một thẻ `<script>` thì khác: script cổ điển không cần CORS, và
     `doGet` bên Apps Script trả đúng một lời gọi hàm. Đây là lối duy nhất để máy xem demo ĐỌC
     được thứ gì đó từ kho.
     Trang demo cũng không có chuông thông báo (`notifications.js` tắt khi có DEMO_TRACKING_URL)
     nên lời trả lời phải tự hiện ra: một bong bóng trong panel Góp ý + một dải tin nổi. */
  function storeGet(key) {
    try {
      return String(localStorage.getItem(key) || '');
    } catch (_) {
      return '';
    }
  }

  function storeSet(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (_) {
      // Không để việc ghi cache làm mất lượt đọc lời trả lời.
    }
  }

  /* Danh sách lời đã báo, giữ theo đúng khuôn tên tệp (`id` từ Apps Script): dấu phẩy không
     xuất hiện trong tên tệp nên một chuỗi nối là đủ, không cần JSON cho vài chục mẩu ngắn. */
  function seenIds() {
    var map = {};
    var parts = storeGet(SEEN_KEY + ':' + inboxId()).split(',');
    for (var i = 0; i < parts.length; i++) {
      if (parts[i]) map[parts[i]] = 1;
    }
    return map;
  }

  function markSeen(ids) {
    if (!ids.length) return;
    var known = Object.keys(seenIds()).concat(ids);
    storeSet(SEEN_KEY + ':' + inboxId(), known.slice(-SEEN_MAX).join(','));
  }

  /** Bong bóng trong panel Góp ý — đúng khuôn mà static/js/feedback.js vẽ (`fb-team`). */
  function drawBubble(text) {
    var log = document.getElementById('fb-log');
    if (!log) return;
    var wrap = document.createElement('div');
    wrap.className = 'fb-msg bot fb-team';
    var box = document.createElement('div');
    box.className = 'fb-bubble';
    box.textContent = text;          // textContent: chữ admin gõ không thành HTML trên máy khách
    wrap.appendChild(box);
    log.appendChild(wrap);
    log.scrollTop = log.scrollHeight;
  }

  /** Dải tin nổi: panel Góp ý đang đóng thì người xem vẫn phải thấy có chữ mới. */
  function drawToast(text) {
    var toast = document.createElement('div');
    toast.setAttribute('role', 'status');
    toast.style.cssText = 'position:fixed;left:16px;bottom:70px;z-index:9999;max-width:340px;'
        + 'background:#fffbe6;border:1px solid #e6c84a;border-radius:10px;padding:10px 12px;'
        + 'box-shadow:0 6px 18px rgba(0,0,0,.18);font-size:14px;line-height:1.45;'
        + 'white-space:pre-wrap;overflow-wrap:anywhere';
    var head = document.createElement('strong');
    head.textContent = REPLY_TITLE;
    var body = document.createElement('div');
    body.textContent = text;
    var actions = document.createElement('div');
    actions.style.cssText = 'margin-top:8px;display:flex;gap:8px';
    var open = document.createElement('button');
    open.type = 'button';
    open.textContent = 'Đọc';
    open.style.cssText = 'font-size:13px;padding:2px 10px;cursor:pointer';
    open.addEventListener('click', function () {
      if (window.Feedback && typeof window.Feedback.open === 'function') {
        window.Feedback.open();
      }
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    });
    var close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Đóng';
    close.style.cssText = 'font-size:13px;padding:2px 10px;cursor:pointer';
    close.addEventListener('click', function () {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    });
    actions.appendChild(open);
    actions.appendChild(close);
    toast.appendChild(head);
    toast.appendChild(body);
    toast.appendChild(actions);
    document.body.appendChild(toast);
    setTimeout(function () {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 90000);   // dải tin tự biến mất sau 1,5 phút; bong bóng trong panel thì còn nguyên
  }

  function handleReplies(data) {
    var items = (data && data.items) || [];
    var known = seenIds();
    var fresh = [];
    for (var i = 0; i < items.length; i++) {
      var item = items[i] || {};
      var id = String(item.id || '');
      var text = clip(item.text, 2000);
      if (!id || !text || known[id]) continue;
      known[id] = 1;
      fresh.push(id);
      /* Có trang đang chờ lời cho câu hỏi của nó (trang "Học tập cá nhân") thì đưa lời vào đó
         TRƯỚC; trang đó nhận rồi thì khỏi dựng bảng Góp ý — khách xem một cuộc chuyện trò,
         không phải hai chỗ cùng nói một chữ. Mỗi lời nhập vào ĐÚNG MỘT bóng đang chờ: lấy theo
         thứ tự đăng ký (câu hỏi cũ trước — máy trả lời cũng cữ cũ nhất trước) rồi gỡ nhánh đó
         khỏi hàng chờ; không gỡ thì lời kế tiếp tràn vào cả những bóng đã có lời. */
      var taken = false;
      for (var h = 0; h < answerHooks.length && !taken; h++) {
        try {
          taken = answerHooks[h](text, item) === true;
        } catch (_) {
          // Một nhánh nghe hỏng không được làm mất lời của các nhánh khác.
        }
        if (taken) answerHooks.splice(h, 1);
      }
      if (!taken) {
        drawBubble(REPLY_TITLE + '\n\n' + text);
        drawToast(text);
      }
    }
    markSeen(fresh);
    var next = String((data && data.next) || '');
    if (next) storeSet(MARKER_KEY + ':' + inboxId(), next.slice(0, 120));
  }

  var replyTimer = null;
  var replyDelay = REPLY_STEP_MS;
  var replySeq = 0;

  function planReplies(delay) {
    if (replyTimer) clearTimeout(replyTimer);
    replyTimer = setTimeout(function () {
      replyTimer = null;
      askReplies();
    }, delay);
  }

  function askReplies() {
    if (document.hidden || !document.body || typeof document.createElement !== 'function') {
      // Tab ẩn thì đừng gọi kho: người xem chưa thấy gì, để dành lượt cho lúc họ quay lại.
      planReplies(replyDelay);
      return;
    }
    var token = inboxId();
    var name = '__softMathReply' + (++replySeq);
    var script = document.createElement('script');
    var settled = false;
    var timer = null;

    function finish(ok) {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      try {
        delete window[name];
      } catch (_) {
        window[name] = undefined;
      }
      if (script.parentNode) script.parentNode.removeChild(script);
      if (ok) {
        replyDelay = REPLY_STEP_MS;
      } else {
        // Lỗi thì lùi dần: mạng chập chờn không được biến 45 giây thành một cuộc gọi dồn dập.
        replyDelay = Math.min(Math.max(replyDelay, REPLY_STEP_MS) * 2, REPLY_MAX_MS);
      }
      planReplies(replyDelay);
    }

    window[name] = function (data) {
      try {
        handleReplies(data);
      } catch (_) {
        // Chữ lạ từ kho không được làm hỏng cả trang người xem.
      }
      finish(true);
    };
    script.onerror = function () {
      finish(false);
    };
    timer = setTimeout(function () {
      finish(false);
    }, REPLY_TIMEOUT_MS);
    var sep = ENDPOINT.indexOf('?') >= 0 ? '&' : '?';
    var after = storeGet(MARKER_KEY + ':' + token);
    script.src = ENDPOINT + sep + 'cb=' + name + '&inbox=' + encodeURIComponent(token) +
        (after ? '&after=' + encodeURIComponent(after) : '');
    (document.head || document.documentElement).appendChild(script);
  }

  // Lời đầu tiên có thể đến trước khi người xem mở panel: hỏi sớm, rồi hỏi đều.
  planReplies(REPLY_FIRST_MS);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) askReplies();
  });

  /* Đầu mối cho các tệp demo khác ghi một sự kiện CÓ MANG DỮ LIỆU RIÊNG. Hộp thoại nhận diện
     máy khách (static/js/identity_gate.js) cần chở theo `identity`, thứ mà một cú click thông
     thường không có. Chỉ trỏ vào hai hàm sẵn có — không dựng hàng đợi thứ hai, vì hai hàng đợi
     là hai lần gửi trùng cho cùng một lượt xem. `check` cho phép trang khác hỏi ngay. */
  window.DemoTracking = {
    event: function (element, extra) {
      enqueue(makeEvent(element, extra));
    },
    flush: flush,
    inbox: inboxId,
    user: userId,
    check: askReplies
  };

  /* Đầu mối cho trang "Học tập cá nhân" bản demo: khách hỏi tại chỗ, không có máy chủ Flask thì
     câu hỏi đi theo đúng ngả Góp ý (Apps Script → Drive → bảng thống kê), còn lời trả lời thì
     quay về qua hộp thư của máy này. `ask` trả `true` khi câu hỏi đã được ghi vào hàng đợi. */
  window.DemoUser = {
    id: userId,
    stamp: function () {
      // Chữ mô tả máy cho admin: chỉ là bản tóm tắt dấu vết, trang không in ra cho khách.
      if (window.SoftMathIdentity && typeof window.SoftMathIdentity.fingerprint === 'function') {
        try {
          var fp = window.SoftMathIdentity.fingerprint();
          return fp && fp.ua ? String(fp.ua).slice(0, 120) : '';
        } catch (_) {
          return '';
        }
      }
      return '';
    },
    /* Lượt hỏi-đáp mà cầu nối AI ĐÃ trả lời xong trên trang (khung "Học tập cá nhân" bản Pages):
       ghi cùng kênh Drive nhưng NHÃN RIÊNG, vì hai lý do — `services/demo_sync.py` chỉ xếp dòng
       mang nhãn `CHAT_ELEMENT` vào hàng đợi tự trả lời, nên chữ đã có lời không được gọi model lần
       nữa; và admin phân biệt được khách đang hỏi người với khách đã được máy trả lời.
       Chữ gói trong MỘT dòng `content` vì Apps Script chỉ giữ đúng bốn khoá của một sự kiện. */
    sync: function (question, answer) {
      var q = nfc(question || '').trim();
      var a = nfc(answer || '').trim();
      if (!q || !a) return false;
      // Trần 2000 ký tự bên Apps Script (`demoEventList_`) cắt im lặng, nên tự chừa chỗ cho dấu tách.
      var body = clip(q, 500) + '\n---\n' + clip(a, 1400);
      enqueue(makeEvent(AI_CHAT_ELEMENT, {content: body, user: userId()}));
      resolveWho(flush);
      return true;
    },
    ask: function (text, onAnswer) {
      var question = nfc(text || '').trim();
      if (!question) return false;
      if (typeof onAnswer === 'function') answerHooks.push(onAnswer);
      if (question.length > 2000) question = clip(question, 2000) + '...';
      enqueue(makeEvent('Câu hỏi Học tập cá nhân', {content: question, user: userId()}));
      resolveWho(flush);
      return true;
    }
  };
})();
