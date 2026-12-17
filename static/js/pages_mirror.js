/* pages_mirror.js — GƯƠNG NỘI DUNG của trang demo GitHub Pages về máy (kênh `demo-mirror`, 17-12).

   `demo_tracking.js` chỉ ghi được NHÃN: mỗi máy đúng một file `demo_<IP>.json` mà bên Apps Script
   cắt ở 2000 ký tự, nên một lời giải AI dài vài nghìn chữ và ảnh chụp bài tập không đi qua đó được.
   Tệp này dựng kênh thứ hai — mỗi LÔ một file `mirror/<batch_id>.json`, chữ không cắt ở 2000, tệp
   nhị phân đi nguyên khối theo mẩu base64 — để `services/pages_mirror.py` nạp vào
   `demo_mirror_items` / `demo_mirror_parts` / `demo_mirror_files` / `demo_accounts`.

   Bốn chỗ phải khớp nhau, lệch một chỗ là dữ liệu im lặng biến mất:
     1. khuôn lô mà `demoMirror()` trong `packaging/appsscript/Code.gs` nhận (xem `envelope()`);
     2. các trần `DEMO_MIRROR_*` bên Code.gs — chép thành hằng số ở đây vì trình duyệt không đọc
        được Python;
     3. `services/pages_mirror.py`: `TEXT_CAP`, `_UUID_RE`, `_SAFE_ATTACH` và luật ráp mẩu;
     4. `tests/test_pages_mirror_client.py` — nạp tệp này vào Node với trình duyệt giả, soi đúng lô
        nó sinh ra rồi đưa các mẩu base64 sang Python ráp lại.

   MỘT batch_id cho MỘT lô, sống suốt đời lô đó: vì `mode: 'no-cors'` không cho đọc đáp án, trình
   duyệt chỉ biết "chắc chắn chưa đi" chứ không biết "đã đi mà hỏng". Gửi lại đúng `batch_id` thì
   `demoMirror` trả `duplicate:true` và `(batch_id, item_index)` bên Python là khóa UNIQUE — thử lại
   không bao giờ sinh dòng thứ hai. Đổi batch_id thì mỗi lần mất mạng là một bản sao nội dung.

   Mật khẩu KHÔNG bao giờ qua tay tệp này: biểu mẫu tài khoản chỉ gửi email + trạng thái, và mọi khóa
   chạm tên mật mã bị `blocked()` loại trước khi lên mạng (`pages_mirror._redact` còn chặn lần nữa).

   Chỉ chạy khi có `window.DEMO_TRACKING_URL`, tức là chỉ trên bản Pages. Ứng dụng thật có database
   ngay tại chỗ nên không cần gương — và không được phép bắn dữ liệu người dùng ra ngoài. */
(function () {
  'use strict';

  var ENDPOINT = window.DEMO_TRACKING_URL;
  if (!ENDPOINT) return;               // Không cấu hình → không làm gì, trang vẫn bình thường.

  // --- Khớp từng chữ với Code.gs --------------------------------------------------
  var MAX_ITEMS = 40;                  // DEMO_MIRROR_MAX_ITEMS
  var TEXT_MAX = 20000;                // DEMO_MIRROR_TEXT_MAX = TEXT_CAP bên Python
  var B64_MAX = 480 * 1024;            // DEMO_MIRROR_B64_MAX — trần cho MỖI mẩu, không phải cả tệp
  var BATCH_BYTES = 440 * 1024;        // < DEMO_MIRROR_MAX_BYTES (512 KiB), trừ phần vỏ JSON
  var PART_CHARS = 96 * 1024;          // ≤ B64_MAX và chia hết cho 4 — xem `file()`
  var FILE_BYTES_MAX = 4 * 1024 * 1024;
  var KEEP_BYTES = 512 * 1024;         // trần hàng đợi chờ ở localStorage
  var FLUSH_MS = 4000;
  var RETRY_MS = 20000;                // lô hỏng thử lại sau 20 giây, không bắn liên tục

  /* `batch_id` phải đúng khuôn `DEMO_INBOX_RE` bên Apps Script; lệch là bị chặn ngay ở cửa, trang
     báo "đã gửi" trong khi Drive không có file nào. */
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  var USER_RE = /^u-[0-9a-z]{16}$/;
  var ATTACH_ID_RE = /^[0-9A-Za-z._-]{1,64}$/;   // `_SAFE_ATTACH` bên pages_mirror.py
  var B64_RE = /^[0-9A-Za-z+/]+={0,2}$/;
  /* Khóa bị loại trước khi lên mạng, so theo GỐC không dấu không gạch ('mat_khau' → 'matkhau').
     Cẩn thận quá mức có chủ đích: thà mất một trường phụ còn hơn lọt một mật khẩu. */
  var DENY = normalize(['password', 'passwd', 'matkhau', 'plain', 'plaintext', 'secret',
                        'admin_token', 'token', 'code', 'otp', 'pin', 'session', 'cookie',
                        'authorization', 'apikey']);

  var QUEUE_KEY = 'pages_mirror_retry';
  var INBOX_KEY = 'demo_tracking_inbox';         // dùng chung hộp thư với demo_tracking.js
  var USER_KEY = 'demo_tracking_user';           // dùng chung mã người với demo_tracking.js
  var WHO_KEY = 'demo_tracking_who';             // {ip, province} do demo_tracking.js tra về

  var outbox = [];        // các lô ĐÃ đóng, chờ gửi — thứ tự cũ trước mới sau
  var draft = null;       // lô đang soạn {id, items, bytes}
  var timer = null;
  var sending = false;

  function normalize(keys) {
    var out = [];
    for (var i = 0; i < keys.length; i++) out.push(String(keys[i]).toLowerCase().replace(/[^a-z0-9]/g, ''));
    return out;
  }

  function read(key) {
    try {
      return String(localStorage.getItem(key) || '');
    } catch (_) {
      return '';
    }
  }

  // --- Danh tính của máy -----------------------------------------------------------
  /* demo_tracking.js đã tra IP + tỉnh và cất vào sessionStorage lúc mở trang. Ở đây KHÔNG tra lại:
     cả ba API bên thứ ba đều giới hạn lượt gọi theo máy, còn `demoIp_`/`demoProvince_` bên Apps
     Script đọc được cả hai ngả. Chưa tra kịp thì vẫn gương được nội dung, chỉ thiếu nhãn tỉnh. */
  function who() {
    var out = {ip: 'unknown', province: ''};
    try {
      var parsed = JSON.parse(read(WHO_KEY) || '{}') || {};
      if (parsed.ip) out.ip = String(parsed.ip).slice(0, 45);
      if (parsed.province) out.province = String(parsed.province).slice(0, 100);
    } catch (_) {
      // sessionStorage trống hoặc hỏng — dùng mặc định ở trên.
    }
    return out;
  }

  function uuid() {
    var made = '';
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      try {
        made = String(window.crypto.randomUUID()).toLowerCase();
      } catch (_) {
        made = '';
      }
    }
    if (UUID_RE.test(made)) return made;
    var hex = '0123456789abcdef';
    var out = '';
    for (var i = 0; i < 36; i++) {
      if (i === 8 || i === 13 || i === 18 || i === 23) out += '-';
      else if (i === 14) out += '4';
      else if (i === 19) out += hex.charAt(8 + Math.floor(Math.random() * 4));
      else out += hex.charAt(Math.floor(Math.random() * 16));
    }
    return out;
  }

  function inboxId() {
    var stored = read(INBOX_KEY).toLowerCase();
    return UUID_RE.test(stored) ? stored : '';
  }

  function userId() {
    var stored = read(USER_KEY);
    if (USER_RE.test(stored)) return stored;
    /* Tệp này có thể chạy TRƯỚC demo_tracking.js (thứ tự script trong base.html): lấy tạm mã từ
       `device_identity.js` để dòng gương vẫn gắn đúng máy thay vì bỏ trống. */
    if (window.SoftMathIdentity && typeof window.SoftMathIdentity.userId === 'function') {
      try {
        var made = String(window.SoftMathIdentity.userId() || '');
        if (USER_RE.test(made)) return made;
      } catch (_) {
        // Bỏ qua: `user` chỉ là nhãn phụ, `inbox` mới là chỗ admin tra lời.
      }
    }
    return '';
  }

  // --- Chữ có dấu -------------------------------------------------------------------
  /* Một chữ Việt = MỘT ký tự sau NFC. Bàn phím điện thoại gửi chữ thường + dấu thanh tách rời, cắt
     theo `length` khi chưa NFC là lìa dấu khỏi chữ — cùng lý do với `clip()` trong
     demo_tracking.js, và cùng trần với `DEMO_MIRROR_TEXT_MAX` nên bản gương không mất chữ. */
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

  function blocked(key) {
    var name = String(key || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!name) return true;
    for (var i = 0; i < DENY.length; i++) {
      if (name === DENY[i] || name.indexOf(DENY[i]) >= 0) return true;
    }
    return false;
  }

  /** Chỉ giữ chuỗi ngắn / số / boolean / null; khóa nhạy cảm bỏ hẳn, không thay bằng dấu. */
  function safeData(data) {
    var out = {};
    if (!data || typeof data !== 'object') return out;
    for (var key in data) {
      if (!Object.prototype.hasOwnProperty.call(data, key)) continue;
      if (blocked(key)) continue;
      var value = data[key];
      var type = typeof value;
      if (value === null || type === 'number' || type === 'boolean') {
        out[key] = value;
      } else if (type === 'string') {
        /* `b64` là khối nhị phân chứ không phải chữ để cắt: cắt theo TEXT_MAX là xén byte giữa
           chừng. Đo 17-12 — tệp 300000 byte chỉ về tới 65088 vì mỗi mẩu bị rút còn 20000 ký tự.
           `demoMirrorItem_` bên Apps Script cũng giữ nguyên `b64` và chỉ chặn ở B64_MAX, nên luật
           ở đây là GIỮ NGUYÊN nội dung, để `file()` lo chuyện mẩu không vượt trần. */
        out[key] = key === 'b64' ? value.replace(/\s+/g, '') : clip(value, TEXT_MAX);
      }
    }
    return out;
  }

  function pagePath() {
    return clip(location.pathname || '', 200);
  }

  /* Cột `feature` là khoá để admin lọc theo chức năng nên phải lấy từ ĐƯỜNG DẪN, không lấy từ nhãn
     hiển thị (nhãn đổi mỗi lần sửa chữ trên giao diện). Bảng dưới chép từ `url_prefix` của từng
     blueprint. Trang chưa có trong bảng thì dùng đoạn đầu tiên của đường dẫn — thà nhãn thô còn hơn
     để trống, vì mục không feature thì không thống kê được theo chức năng. */
  var FEATURES = [
    ['hoc-tap-ca-nhan', 'toan'],
    ['luat-su', 'legal'],
    ['me-va-be', 'baby_care'],
    ['document_draft', 'document_draft'],
    ['tao-bai-dang-facebook', 'facebook_post'],
    ['bat-dong-san', 'real_estate'],
    ['dau-tu-tai-chinh', 'investment'],
    ['quan-ly-tai-chinh', 'finance'],
    ['tiep-can-khach-hang', 'outreach'],
    ['tu-lieu-lich-su', 'history_docs'],
    ['livestream', 'livestream'],
    ['video', 'video_ai']
  ];

  function featureKey() {
    var parts = String(location.pathname || '').split('/');
    var slug = '';
    for (var i = 0; i < parts.length && !slug; i++) slug = String(parts[i] || '').toLowerCase();
    for (var j = 0; j < FEATURES.length; j++) {
      if (FEATURES[j][0] === slug) return FEATURES[j][1];
    }
    return (slug.replace(/[^a-z0-9]/g, '') || 'khac').slice(0, 32);
  }

  /** Mục gương đúng khuôn `demoMirrorItem_` đọc: kind/feature/page/at/user + q/a/data. */
  function makeItem(kind, feature, body) {
    var extra = body || {};
    var item = {
      kind: kind,
      feature: clip(feature || '', 32),
      page: pagePath(),
      at: new Date().toISOString(),
      user: userId()
    };
    if (extra.q) item.q = clip(extra.q, TEXT_MAX);
    if (extra.a) item.a = clip(extra.a, TEXT_MAX);
    if (extra.data && typeof extra.data === 'object') {
      var safe = safeData(extra.data);
      if (Object.keys(safe).length) item.data = safe;
    }
    return item;
  }

  function sizeOf(item) {
    try {
      return JSON.stringify(item).length + 2;
    } catch (_) {
      return BATCH_BYTES + 1;          // không đếm được thì coi như quá trần, đừng gửi
    }
  }

  function draftOf() {
    if (!draft) draft = {id: uuid(), items: [], bytes: 0};
    return draft;
  }

  /** Thêm một mục vào lô đang soạn; lô đầy thì đóng lại và đẩy đi, giữ nguyên thứ tự. */
  function push(item) {
    /* `demoMirrorItem_` bỏ mục rỗng (không q, không a, không data); giữ lại chỉ chiếm chỗ của mục
       thật trong trần 40 mục một lô. */
    if (!item.q && !item.a && !(item.data && Object.keys(item.data).length)) return false;
    var size = sizeOf(item);
    if (size > BATCH_BYTES) return false;
    var lot = draftOf();
    if (lot.items.length && (lot.items.length >= MAX_ITEMS || lot.bytes + size > BATCH_BYTES)) {
      seal();
      lot = draftOf();
    }
    lot.items.push(item);
    lot.bytes += size;
    if (lot.items.length >= MAX_ITEMS) seal();
    else schedule(FLUSH_MS);
    return true;
  }

  function schedule(delay) {
    if (timer) return;
    timer = setTimeout(pump, delay);
  }

  /** Đóng lô đang soạn: từ lúc này nó không nhận thêm mục nào nữa, để `item_index` ổn định. */
  function seal() {
    if (!draft || !draft.items.length) {
      draft = null;
      return;
    }
    outbox.push(draft);
    draft = null;
    pump();
  }

  function endpoint() {
    var info = who();
    var sep = ENDPOINT.indexOf('?') >= 0 ? '&' : '?';
    return ENDPOINT + sep + 'ip=' + encodeURIComponent(info.ip) +
      '&province=' + encodeURIComponent(info.province) +
      '&inbox=' + encodeURIComponent(inboxId()) +
      '&user=' + encodeURIComponent(userId());
  }

  function envelope(lot) {
    var info = who();
    return JSON.stringify({
      action: 'demo-mirror',
      batch_id: lot.id,
      ip: info.ip,
      province: info.province,
      inbox: inboxId(),
      user: userId(),
      items: lot.items
    });
  }

  function send(lot, done) {
    var payload;
    try {
      payload = envelope(lot);
    } catch (_) {
      done(false);
      return;
    }
    if (payload.length > BATCH_BYTES + 16384) {   // lô tự đóng vẫn phình quá trần: bỏ, đừng treo
      done(false);
      return;
    }
    /* `mode: 'no-cors'` là bắt buộc: Apps Script không trả header CORS cho lời gọi phải preflight,
       nên blob JSON bị trình duyệt chặn TRƯỚC khi tới nơi (đã đo 15-12 với kênh Góp ý). Đổi lại thì
       không đọc được đáp án — chỉ phân biệt "promise bị từ chối" = chắc chắn chưa đi. */
    var settled = false;
    function finish(ok) {
      if (settled) return;
      settled = true;
      done(ok);
    }
    try {
      fetch(endpoint(), {
        method: 'POST',
        headers: {'Content-Type': 'text/plain;charset=UTF-8'},
        body: payload,
        keepalive: true,
        mode: 'no-cors'
      }).then(function () {
        finish(true);
      }, function () {
        finish(false);
      });
    } catch (_) {
      finish(false);
    }
  }

  function pump() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (sending) return;
    if (!outbox.length) {
      if (draft && draft.items.length) seal();
      return;
    }
    var lot = outbox[0];
    sending = true;
    send(lot, function (ok) {
      sending = false;
      if (ok) outbox.shift();
      save();
      /* Lô kế tiếp đi NGAY khi lô này xong; chỉ lô THẤT BẠI mới chờ RETRY_MS để không bắn liên
         tục vào một Apps Script đang nghẽn. */
      if (outbox.length) schedule(ok ? 50 : RETRY_MS);
      else if (draft && draft.items.length) schedule(FLUSH_MS);
    });
  }

  function load() {
    var parsed;
    try {
      parsed = JSON.parse(read(QUEUE_KEY) || '[]');
    } catch (_) {
      return [];
    }
    if (!Array.isArray(parsed)) return [];
    var out = [];
    for (var i = 0; i < parsed.length; i++) {
      var lot = parsed[i];
      if (!lot || !UUID_RE.test(String(lot.id || '')) || !Array.isArray(lot.items)) continue;
      if (!lot.items.length) continue;
      out.push({id: String(lot.id), items: lot.items, bytes: 0});
    }
    return trimToFit(out);
  }

  function save() {
    try {
      if (!outbox.length) localStorage.removeItem(QUEUE_KEY);
      else localStorage.setItem(QUEUE_KEY, JSON.stringify(trimToFit(outbox)));
    } catch (_) {
      // localStorage đầy hoặc bị chặn: chấp nhận mất phần chờ, trang vẫn phải chạy.
    }
  }

  /** Giữ các lô MỚI nhất tới khi vừa trần byte, trả lại theo thứ tự thời gian cũ → mới. */
  function trimToFit(lots) {
    var keep = [];
    var used = 0;
    for (var i = lots.length - 1; i >= 0; i--) {
      var size = 0;
      for (var j = 0; j < lots[i].items.length; j++) size += sizeOf(lots[i].items[j]);
      if (size > BATCH_BYTES) continue;              // lô hỏng/không đếm được: bỏ
      if (used + size > KEEP_BYTES) break;
      used += size;
      keep.unshift(lots[i]);
    }
    return keep;
  }

  // --- Tệp đính kèm ------------------------------------------------------------------
  /** Base64 của một ArrayBuffer, mã hóa từng lát 16 KiB để không nổ stack với tệp lớn. */
  function toBase64(buffer) {
    var view = new Uint8Array(buffer);
    var slice = 0x4000;
    var out = '';
    try {
      for (var i = 0; i < view.length; i += slice) {
        out += String.fromCharCode.apply(null, view.subarray(i, i + slice));
      }
      return btoa(out);
    } catch (_) {
      return '';
    }
  }

  /** SHA-256 của tệp gốc để `pages_mirror.py` đối chiếu sau khi ráp; trình duyệt cũ thì bỏ trống. */
  function sha256(buffer) {
    if (!window.crypto || !window.crypto.subtle || !window.crypto.subtle.digest) {
      return Promise.resolve('');
    }
    return window.crypto.subtle.digest('SHA-256', buffer).then(function (digest) {
      var view = new Uint8Array(digest);
      var out = '';
      for (var i = 0; i < view.length; i++) {
        out += (view[i] < 16 ? '0' : '') + view[i].toString(16);
      }
      return out;
    }, function () {
      return '';
    });
  }

  /* Luật cắt mẩu: 4 ký tự base64 = đúng 3 byte nguyên tố, nên nhát cắt PHẢI rơi vào bội số của 4.
     `pages_mirror.assemble_parts()` nối các mẩu rồi mới giải mã MỘT LẦN, nên bản ráp vẫn lành; nhưng
     mẩu lẻ khiến `b64.substr()` của lô sau lệch cả tệp và test ráp hai lô sẽ đỏ — giữ luật ở đây để
     hai bên không cần đoán nhau. Trần `B64_MAX` bên Apps Script tính cho MỖI mẩu. */
  function file(feature, blob, meta) {
    if (!blob || typeof blob.size !== 'number') return Promise.resolve(false);
    var info = meta || {};
    var name = String(blob.name || info.name || 'tep.bin').slice(0, 200);
    var mime = String(blob.type || info.mime || '').slice(0, 64);
    if (blob.size > FILE_BYTES_MAX) {
      /* `demoMirrorItem_` bỏ hẳn mục attach không có `b64`, nên tệp quá trần được gương bằng mục
         `form`: admin thấy khách định gửi gì, còn khối nhị phân thì ở lại máy khách. */
      return Promise.resolve(push(makeItem('form', feature, {
        q: 'Tệp đính kèm vượt trần ' + FILE_BYTES_MAX + ' byte: ' + name,
        data: {oversize: 1, name: name, mime: mime, size: blob.size}
      })));
    }
    if (!blob.arrayBuffer) return Promise.resolve(false);
    return blob.arrayBuffer().then(function (buffer) {
      var b64 = toBase64(buffer);
      if (!b64 || !B64_RE.test(b64)) return false;
      return sha256(buffer).then(function (sha) {
        var parts = Math.max(1, Math.ceil(b64.length / PART_CHARS));
        var id = (function () {
          var made = uuid().replace(/-/g, '');
          var guess = ('a' + made).slice(0, 64);
          return ATTACH_ID_RE.test(guess) ? guess : uuid();
        })();
        var okAll = true;
        for (var i = 0; i < parts; i++) {
          var piece = b64.substr(i * PART_CHARS, PART_CHARS);   // PART_CHARS chia hết cho 4
          if (piece.length > B64_MAX) return false;
          okAll = push(makeItem('attach', feature, {
            q: name,
            data: {attach_id: id, name: name, mime: mime, size: blob.size, sha: sha,
                   idx: i, parts: parts, b64: piece}
          })) && okAll;
        }
        seal();
        return okAll;
      });
    }, function () {
      return false;
    });
  }

  // --- Chữ khách gõ vào biểu mẫu ---------------------------------------------------------
  /* Trang module chặn AI trên Pages (luật sư, mẹ&bé, soạn văn, facebook…) vẫn nhận chữ khách gõ rồi
     mới báo "chưa nối được máy chủ", nên chữ đó phải được gương NGAY LÚC ĐÓ chứ không chờ có lời.
     Bắt ở `document`, thể capture: listener riêng của từng module nằm dưới, kể cả listener gọi
     `preventDefault` — submit vẫn nổi lên tới đây, nên biểu mẫu thật thì không tệp module nào phải sửa
     để được gương. Ô nhập theo `id` + nút `type=button` thì module tự gọi `PagesMirror.say()`. */
  var SKIP_TYPES = {password: 1, hidden: 1, submit: 1, button: 1, reset: 1, image: 1, file: 1};
  /* Hộp đã có mục `turn` (câu hỏi + lời nguyên văn) thì KHÔNG ghi thêm mục `form`: hai dòng cho MỘT
     lượt hỏi làm admin đếm gấp đôi số câu. `#ps-chat-form` là ô hỏi đáp Toán của `personal_study.js`. */
  var TURN_FORMS = {'ps-chat-form': 1};
  /* Biểu mẫu TÀI KHOẢN đã có mục `account`/`auth` riêng (đúng email, đúng trạng thái, do
     `auth_modal.js` ghi). Thêm mục `form` chỉ nhân đôi và đem email sang chỗ chẳng ai cần. */
  var AUTH_ATTRS = ['data-auth-validate', 'data-auth-static'];
  var FIELD_MAX = 1200;

  function fieldValue(el) {
    if (el.disabled || String(el.tagName || '').toUpperCase() === 'FIELDSET') return '';
    var type = String(el.type || (el.tagName === 'SELECT' ? 'select' : 'text')).toLowerCase();
    if (SKIP_TYPES[type]) return '';
    if (type === 'checkbox' || type === 'radio') return el.checked ? String(el.value || 'có') : '';
    return String(el.value || '');
  }

  /** Chữ đang gõ trong một phạm vi -> "tên: giá trị" từng dòng. `name` TRƯỚC, `id` SAU: trang module
      (luật sư, đầu tư, bất động sản…) đánh dấu ô bằng `id` và bấm nút `type=button` chứ không nộp
      form, nên nếu chỉ nhìn `name` thì gương trả về trang trống. */
  function collectText(root) {
    var host = root || document;
    if (!host.querySelectorAll) return '';
    var nodes = host.querySelectorAll('input,textarea,select');
    var lines = [], used = 0;
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i], name = String(el.name || el.id || '');
      if (!name || blocked(name)) continue;               // csrf_token, mat_khau, chìa kích hoạt…
      var value = nfc(fieldValue(el)).trim();
      if (!value) continue;
      var line = name + ': ' + clip(value, FIELD_MAX);
      if (lines.indexOf(line) >= 0) continue;             // nhóm radio/checkbox trùng giá trị
      lines.push(line);
      used += line.length;
      if (used > TEXT_MAX) break;
    }
    return lines.join('\n');
  }

  document.addEventListener('submit', function (ev) {
    var form = (ev && ev.target) || {};
    if (String(form.tagName || '').toUpperCase() !== 'FORM') return;
    if (form.id && TURN_FORMS[form.id]) return;
    for (var k = 0; k < AUTH_ATTRS.length; k++) {
      if (form.getAttribute && form.getAttribute(AUTH_ATTRS[k])) return;
    }
    var text = collectText(form);
    if (!text) return;
    push(makeItem('form', featureKey(), {
      q: text,
      data: {action: clip(String(form.getAttribute && form.getAttribute('action') || ''), 200)}
    }));
    /* Đóng lô tại chỗ, không chờ hết hẹn `FLUSH_MS`: khách nộp form xong có thể tắt tab ngay, và
       trang tĩnh không còn cơ hội nào khác để đưa số liệu đi. */
    seal();
  }, true);

  /* ---- Chốt chung cho MỌI trang module ----
     Mọi chức năng chặn AI trên Pages đều hỏi `window.AIWait.demoText()` trước (luật sư, mẹ&bé, soạn
     văn, facebook, bất động sản, đầu tư, đánh giá nhân sự, và cả hỏi đáp Toán lúc cầu nối chết).
     Khoá đúng lúc đó là lúc chữ khách vừa gõ CÒN NGUYÊN trong ô — trang sắp nói "chưa nối được máy
     chủ" rồi bỏ phí phần nhập. Bọc hàm lại thì không tệp module nào phải sửa, và chức năng mới thêm
     sau này được gương luôn. `demoText()` rỗng = ứng dụng thật, không gương gì cả. */
  var gateAt = 0;

  function mirrorGate() {
    var now = Date.now();
    /* Một luồng có thể hỏi hai lần (chặn rồi in lại cùng chữ): cách nhau dưới 1,5 s coi là MỘT hành
       động, đừng biến một câu hỏi thành hai dòng. */
    if (now - gateAt < 1500) return false;
    gateAt = now;
    return push(makeItem('form', featureKey(), {q: collectText(document),
                                                data: {gate: 'demo_blocked'}}));
  }

  var wrapped = false;

  function wrapGate() {
    if (wrapped) return;
    var wait = window.AIWait;
    if (!wait || typeof wait.demoText !== 'function') return;
    var goc = wait.demoText;
    wait.demoText = function () {
      var text = goc.apply(wait, arguments);
      if (text) mirrorGate();
      return text;
    };
    wrapped = true;
  }

  wrapGate();
  /* `pages_mirror.js` nạp sau `ai_wait.js` trên mọi trang xuất (snippet chèn sát </head>), nhưng cứ
     thử lại khi DOM xong để không im lặng mất gương nếu thứ tự đổi. */
  document.addEventListener('DOMContentLoaded', wrapGate);

  // --- Cửa ngõ ------------------------------------------------------------------------
  outbox = load();
  if (outbox.length) schedule(1000);

  window.PagesMirror = {
    online: function () { return Boolean(ENDPOINT); },
    /** Nhãn chức năng suy từ đường dẫn — để chỗ gọi không tự bịa một bảng nhãn thứ hai. */
    feature: featureKey,
    /** Một lượt hỏi-đáp với AI: câu hỏi nguyên văn + lời trả lời nguyên văn. */
    turn: function (feature, question, answer, data) {
      return push(makeItem('turn', feature, {q: question, a: answer, data: data}));
    },
    /** Chữ khách gõ vào một biểu mẫu (kể cả khi trang chưa trả lời được). */
    form: function (feature, text, data) {
      return push(makeItem('form', feature, {q: text, data: data}));
    },
    /** Cho module gọi ở NHÁNH CHẶN AI: học sinh đã gõ xong mà chẳng request nào rời trang, nên nếu
        không gương thì phần chữ đó biến mất theo tab. Bỏ trống `text` = gương cả trang. */
    say: function (text, data) {
      return push(makeItem('form', featureKey(), {q: text || collectText(document), data: data}));
    },
    /** Toàn bộ chữ đang gõ trong một phạm vi (mặc định cả trang), đã ẩn ô mật khẩu và khóa cấm. */
    collect: function (root) { return collectText(root || document); },
    file: file,
    /** Tài khoản demo và lần đăng nhập/đăng xuất — chỉ email + trạng thái, không mật khẩu. */
    account: function (data) { return push(makeItem('account', 'account', {data: data})); },
    auth: function (data) { return push(makeItem('auth', 'account', {data: data})); },
    /** Đóng lô ngay (nút "Gửi", trước khi rời trang) — không chờ hết hẹn giờ. */
    flush: function () {
      seal();
      pump();
    },
    pending: function () { return outbox.length + (draft ? draft.items.length : 0); }
  };

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      seal();
      pump();
    }
  });
  window.addEventListener('pagehide', function () {
    seal();
    pump();
  });
})();
