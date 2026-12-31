/* ==========================================================================
   ajax.js — các hàm dùng cho THAO TÁC TRONG CÙNG MỘT TRANG

   Luật 23-12: MỌI lượt nộp biểu mẫu (POST) trong trang đi bằng AJAX — nội dung mới thay vào
   `#page-body`, không tải lại cả trang (`wireAuto`). Bấm LINK vẫn là hành vi gốc của trình
   duyệt trừ link khai báo `data-ajax`. Form vẫn nộp kiểu cũ khi: khai `data-ajax="off"`, có
   `target` riêng, `data-ajax-download`, đi tới trang đăng nhập/tài khoản/cài đặt (đổi cả khung
   trang), hoặc chức năng tự lo lượt nộp của nó (handler gọi `preventDefault` — `wireAuto`
   nghe ở `window` nên chạy SAU mọi handler của trang). Phản hồi là tệp tải về thì lưu tệp.

   Cách dùng (khai báo ở template, không sửa JS từng trang):
     <form method="post" action="/history" data-ajax>Nộp bộ lọc giữ nguyên trang</form>
     <form method="post" action="/exams" data-ajax>Chọn lớp: nộp bằng POST, ?grade= vẫn lên URL</form>
     <a href="/capability" data-ajax data-ajax-target="#box">
     <div data-ajax-get="/topics_by_grade?grade=6" data-ajax-target="#box">

   Phía server: request đi qua file này mang header `X-AJAX: 1`, nên route
   trả `{"ok": true, "html": ...}` (chỉ có manh nội dung, xem utils.page_or_json)
   thay vì trọn trang HTML.

   Fallback — ưu tiên "trang vẫn chạy khi JS hỏng":
     * trình duyệt không có fetch/Promise -> không gắn gì cả, form và link hoạt
       động theo kiểu cũ (reload trang);
     * server trả HTML (route chưa chuyển AJAX, trang lỗi)
       -> chuyển hướng thật `location.assign()` tới đúng URL đó;
     * JSON báo lỗi kèm `redirect` -> cũng chuyển hướng thật tới trang đích
       mà server chỉ ra trong phản hồi;
     * rớt mạng / timeout -> hiện thông báo và bấm "Thử lại" để nạp lại trang.
  ========================================================================== */
(function (global) {
  'use strict';

  var HEADER = 'X-AJAX';
  var DEFAULT_TARGET = '#page-body';
  /* Nhom truong khong bao gio duoc phep xuat hien tren chuoi truy van: ma form, token,
     so seri, mat khau. Chung van di trong body nhu binh thuong. */
  var SECRET_FIELD_RE = /(csrf|token|secret|password|ticket)/i;
  /* Token chống CSRF đọc từ <meta name="csrf-token"> mà base/head.html in ra, rồi đính vào
     mọi lượt không-GET đi qua `request`. Một route ghi mới vì thế chỉ cần `csrf_valid()` ở
     server — không phải sửa JS từng nơi như các module cũ. */
  var CSRF_HEADER = 'X-CSRF-Token';
  var TIMEOUT_MS = 20000;   // mặc định; data-ajax-timeout ghi đè cho từng form/link
  /* Form tự chuyển AJAX (không khai `data-ajax`) có thể là lượt nặng: chấm bài, gọi AI, chuyển
     tệp. Chờ lâu hơn mặc định thay vì báo "hết giờ" khi máy chủ vẫn đang làm. */
  var AUTO_TIMEOUT_MS = 300000;
  /* Đích làm đổi cả khung trang (góc đăng nhập, menu theo quyền, cài đặt): nộp kiểu cũ. */
  var NATIVE_PATH_RE = /^\/(?:login|register|logout|kich-hoat|doi-mat-khau|quen-mat-khau|tai-khoan|so-thich|admin_settings|admin_ui|cai-dat|admin_modules)(?:[\/?#]|$)/;

  function supported() {
    return typeof global.fetch === 'function' &&
      typeof global.Promise === 'function' &&
      typeof global.FormData === 'function' &&
      typeof global.URL === 'function' &&
      typeof document.createElement !== 'undefined';
  }

  function body(sel) {
    return document.querySelector(sel || DEFAULT_TARGET);
  }

  /* Hai kẻ cuộn tùy trang: phần lớn trang cuộn theo tài liệu (window), riêng trang thi
     và trang luyện tập giữ cột nội dung cao một màn hình nên chính #page-body cuộn.
     Sau khi thay mảnh nội dung mới phải đưa cả hai về đầu, nếu không em đứng ở giữa
     trang cũ sẽ bị rơi lơ lửng khi câu chữ mới ngắn hơn. */
  function scrollTop(host) {
    global.scrollTo(0, 0);
    if (host && typeof host.scrollTop === 'number') host.scrollTop = 0;
  }

  /* ---------------- HTTP cơ bản ---------------- */

  function toQuery(params) {
    var out = [];
    Object.keys(params || {}).forEach(function (k) {
      var v = params[k];
      if (v === null || typeof v === 'undefined' || v === '') return;
      if (Object.prototype.toString.call(v) === '[object Array]') {
        v.forEach(function (item) {
          out.push(encodeURIComponent(k) + '=' + encodeURIComponent(item));
        });
      } else {
        out.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
      }
    });
    return out.join('&');
  }

  function withParams(url, params) {
    var q = toQuery(params);
    if (!q) return url;
    return url + (url.indexOf('?') >= 0 ? '&' : '?') + q;
  }

  /* Trang tĩnh xuất ra Pages không có server: thiếu thẻ meta thì trả chuỗi rỗng, bỏ qua. */
  function csrfToken() {
    var node = global.document && global.document.querySelector('meta[name="csrf-token"]');
    return node ? (node.getAttribute('content') || '') : '';
  }

  /* Goi server, tra ve ket qua da chuan hoa:
     {ok:true, html, url, status} | {ok:false, native, status} | {ok:false, error} */
  function request(url, init, timeoutMs) {
    init = init || {};
    init.headers = init.headers || {};
    init.headers[HEADER] = '1';
    init.credentials = 'same-origin';
    var verb = String(init.method || 'GET').toUpperCase();
    if (verb !== 'GET' && verb !== 'HEAD' && !init.headers[CSRF_HEADER]) {
      var token = csrfToken();
      if (token) init.headers[CSRF_HEADER] = token;
    }
    var ctrl = typeof global.AbortController === 'function' ? new global.AbortController() : null;
    var timer = null;
    if (ctrl) {
      init.signal = ctrl.signal;
      timer = setTimeout(function () { ctrl.abort(); }, timeoutMs || TIMEOUT_MS);
    }
    return global.fetch(url, init).then(function (res) {
      if (timer) clearTimeout(timer);
      var ctype = (res.headers && res.headers.get('content-type')) || '';
      var disp = (res.headers && res.headers.get('content-disposition')) || '';
      /* Lượt nộp trả về TỆP (xuất Word/PDF, tải bản sao lưu…): lưu tệp, giữ nguyên trang. */
      if (res.ok && typeof res.blob === 'function' && (/attachment/i.test(disp) ||
          (verb !== 'GET' && ctype && ctype.indexOf('text/html') < 0 &&
           ctype.indexOf('application/json') < 0))) {
        return res.blob().then(function (blob) {
          saveBlob(blob, fileNameOf(disp));
          return { ok: false, downloaded: true, status: res.status };
        });
      }
      if (ctype.indexOf('application/json') < 0) {
        /* Route chua chuyen sang page_or_json: tra ca trang HTML. Doc luon phan
           than de lay manh `#page-body` (xem extractPageBody) thay vi bat nguoi
           dung tai lai ca trang. Kieu khac (tai file, anh...) thi de trinh duyet
           xu ly nhu cu qua `native`. */
        var info = { ok: false, native: res.url || url, status: res.status, htmlOnly: true,
                     redirected: !!res.redirected };
        if (ctype.indexOf('text/html') >= 0 && typeof res.text === 'function') {
          return res.text().then(function (text) {
            info.htmlText = text;
            return info;
          });
        }
        return info;
      }
      return res.json().then(function (d) {
        d = d || {};
        d.status = res.status;
        d.url = d.url || res.url || url;
        d.redirected = !!res.redirected;
        if (!d.ok && d.redirect) d.native = d.redirect;
        return d;
      });
    }).catch(function (err) {
      if (timer) clearTimeout(timer);
      return { ok: false, error: (err && err.name === 'AbortError')
        ? 'Hết thời gian chờ. Kiểm tra kết nối rồi thử lại.'
        : 'Không kết nối được server. Hãy thử lại.' };
    });
  }

  function fileNameOf(disp) {
    var m = /filename\*=UTF-8''([^;]+)/i.exec(disp || '') || /filename="?([^";]+)"?/i.exec(disp || '');
    if (!m) return 'tai-ve';
    try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
  }

  function saveBlob(blob, name) {
    var href = global.URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = href;
    a.download = name || 'tai-ve';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    global.setTimeout(function () { global.URL.revokeObjectURL(href); }, 30000);
  }

  function getJSON(url, params) {
    return request(withParams(url, params), { method: 'GET' });
  }

  function postJSON(url, data) {
    return request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data || {})
    });
  }

  function postForm(url, form, params) {
    var fd = new global.FormData(form);
    toQuery(params).split('&').forEach(function (pair) {
      if (!pair) return;
      var i = pair.indexOf('=');
      fd.append(decodeURIComponent(pair.slice(0, i)), decodeURIComponent(pair.slice(i + 1)));
    });
    return request(url, { method: 'POST', body: fd });
  }

  /* ---------------- Nạp manh nội dung vào trang ---------------- */

  function hoistStyles(container) {
    var links = Array.prototype.slice.call(container.querySelectorAll('link[rel~="stylesheet"]'));
    var headLinks = Array.prototype.slice.call(document.head.querySelectorAll('link[rel~="stylesheet"]'));
    links.forEach(function (link) {
      var href = link.getAttribute('href');
      var exists = href && headLinks.some(function (el) { return el.getAttribute('href') === href; });
      if (exists || !link.parentNode) return;
      document.head.appendChild(link);
      headLinks.push(link);
    });
  }

  /* CHỈ chạy script nằm ở tệp của CHÍNH trang này. Trang của app không còn script nội tuyến
     (services/csp.py), nên một <script> trần hay một `src` trỏ đi nơi khác trong mảnh vừa tải chắc
     chắn là chữ lạ lọt vào HTML: bỏ qua, không dựng lại. Khối dữ liệu type="application/json" để nguyên. */
  function runnable(script) {
    var src = script.getAttribute('src');
    if (!src) return false;
    try {
      return new URL(src, global.location.href).origin === global.location.origin;
    } catch (e) { return false; }
  }

  /* <script> chen qua innerHTML khong chay — tai tao chu de chay chung theo thu tu, de ham
     toan cuc da san sang. */
  function runScripts(container) {
    var scripts = Array.prototype.filter.call(container.querySelectorAll('script'), runnable);
    var chain = Promise.resolve();
    scripts.forEach(function (old) {
      var fresh = document.createElement('script');
      Array.prototype.forEach.call(old.attributes, function (attr) {
        fresh.setAttribute(attr.name, attr.value);
      });
      chain = chain.then(function () {
        return new Promise(function (resolve) {
          fresh.onload = fresh.onerror = resolve;
          old.parentNode.replaceChild(fresh, old);
        });
      });
    });
    return chain;
  }

  function decorate(container) {
    hoistStyles(container);
    if (global.renderStoredSolutions) global.renderStoredSolutions(container);      /* trước khi chờ tệp nào: chữ thô không kịp hiện */
    if (global.renderPageMath) global.renderPageMath(container);
    return runScripts(container).then(function () {
      if (global.renderStoredSolutions) global.renderStoredSolutions(container);
      if (global.renderPageMath) global.renderPageMath(container);
      return container;
    });
  }

  /* Lay manh noi dung `#page-body` tu mot trang HTML day du (`page.html` + base.html).
     Route nao chua chuyen sang page_or_json thi van tra tron trang; lay dung cot noi
     dung de thay vao `#page-body` hien tai, tranh tai lai ca trang. */
  function parsePage(html) {
    if (typeof global.DOMParser !== 'function') return null;
    try {
      var doc = new global.DOMParser().parseFromString(html, 'text/html');
      var box = doc && doc.getElementById(DEFAULT_TARGET.slice(1));
      if (!box) return null;
      return { doc: doc, html: box.innerHTML };
    } catch (e) {
      return null;
    }
  }

  /* Trang day du con mang theo <script> o cuoi <body> (block extra_scripts cua
     base.html) nam NGOAI #page-body nen khi chi thay cot noi dung thi chung bi bo
     quen. Chay lai nhung script chua co tren trang hien tai de cac trang nhu
     "Nap bai tap", "AI" van hoat dong sau luot thay manh.
     Khoa theo `src` — nho vay script cua base.html (da chay luc tai trang) khong bi chay
     lai moi luot doi trang. */
  function runPageScripts(doc) {
    if (!doc || !doc.body) return;
    var live = Array.prototype.slice.call(document.scripts);
    var scripts = Array.prototype.filter.call(doc.body.querySelectorAll('script'), runnable);
    scripts.forEach(function (s) {
      if (s.closest && s.closest(DEFAULT_TARGET)) return;   /* trong manh -> decorate lo */
      var src = s.getAttribute('src');
      var loaded = live.some(function (x) { return x.getAttribute('src') === src; });
      if (loaded) return;                      /* da co tren trang -> khong chay lai */
      var fresh = document.createElement('script');
      Array.prototype.forEach.call(s.attributes, function (a) {
        fresh.setAttribute(a.name, a.value);
      });
      document.body.appendChild(fresh);
    });
  }

  function message(text, target, cls) {
    var host = target || body();
    if (!host) return;
    Array.prototype.forEach.call(host.querySelectorAll('.ajax-msg'), function (old) { if (old.parentNode === host) host.removeChild(old); });
    var div = document.createElement('div');
    div.setAttribute('role', 'alert');
    div.className = 'ajax-msg ' + (cls || 'ajax-msg-error');
    div.textContent = text;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-outline-secondary btn-sm ms-2';
    btn.textContent = 'Thử lại';
    btn.addEventListener('click', function () { global.location.reload(); });
    div.appendChild(btn);
    host.insertBefore(div, host.firstChild);
  }

  /* ---------------- Trang thai dang tai (tien trinh + khoa tuong tac) ----------------

     Moi luot tai/nop deu khoa toan trang cho den khi xong: lop phu `#ajax-overlay`
     chan moi cu bam, thanh tien trinh o dinh trang bao hieu dang chay, va
     `wireClicks`/`wireSubmit` bo qua khi con luot chua xong. Nhieu luot chay song
     song (VD mot luot nop bai kem vai khoi tu nap) thi chi mo khoa khi luot cuoi
     ket thuc — dem `pending`. Luot "quiet" (tu nap khoi phu) chi lam mo dung vung
     cua no, khong bat lop phu toan trang. */

  var pending = 0;
  var loaderBuilt = false;

  function isBusy() {
    return pending > 0;
  }

  function ensureLoader() {
    if (loaderBuilt || !document.body) return;
    loaderBuilt = true;
    var overlay = document.createElement('div');
    overlay.className = 'ajax-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    var spinner = document.createElement('div');
    spinner.className = 'ajax-spinner';
    overlay.appendChild(spinner);
    document.body.appendChild(overlay);
    var bar = document.createElement('div');
    bar.className = 'ajax-progress';
    bar.setAttribute('aria-hidden', 'true');
    var fill = document.createElement('div');
    fill.className = 'ajax-progress-fill';
    bar.appendChild(fill);
    document.body.appendChild(bar);
  }

  function setBusy(on, target, quiet) {
    var host = target || body();
    if (host) host.classList.toggle('ajax-loading', !!on);
    /* Phòng thi đang được thay bằng đề thật: khoá cả bàn phím, kẻo em chọn đáp án trên tờ đề sắp biến mất. */
    var sheet = host && host.querySelector && host.querySelector('#exam-form');
    if (sheet) sheet.inert = !!on;
    if (quiet) return;
    pending += on ? 1 : -1;
    if (pending < 0) pending = 0;
    var busy = pending > 0;
    if (busy) ensureLoader();
    document.documentElement.classList.toggle('ajax-busy', busy);
  }

  /* Chỗ cần loading mà không đi qua `load`/`request` (nơi gọi `fetch` trực tiếp như
     /admin_questions) tự bật/tắt bằng hàm này: cùng bộ đếm `pending`, cùng lớp phủ và
     thanh tiến trình như mọi trang khác, nên mấy lượt chạy song song chỉ tắt khi lượt
     cuối xong. `on` thiếu thì hiểu là bật. */
  function setPageBusy(on) {
    setBusy(on === undefined ? true : !!on, body(), false);
  }

  /* Cho chỗ cần loading mà JS gọi `fetch` trực tiếp (hành động hàng loạt ở
     /admin_questions, popup sửa câu hỏi): cùng chiều loading như `load` nhưng không đổi
     nội dung trang. Tắt khi lượt mạng xong ở CẢ NHÁNH lỗi — lỗi mạng mà quên tắt thì
     trang bị khóa đến khi tải lại. Trả về đúng promise của `fetch` nên chuỗi `.then`
     của nơi gọi giữ nguyên từng chữ. */
  function busyFetch(url, init) {
    setPageBusy(true);
    var p = global.fetch(url, init);
    var off = function (v) { setPageBusy(false); return v; };
    p.then(off, off);
    return p;
  }

  function goto(url) {
    global.location.assign(url);
  }

  /* Cả khối bị thay thì con trỏ bàn phím rơi về đầu trang và máy đọc màn hình im lặng: trả nó về đúng ô vừa dùng, không
     còn ô ấy thì về tiêu đề của nội dung mới. */
  function keepFocus(target, id) {
    var now = document.activeElement;
    if (now && now !== document.body && document.body.contains(now)) return;
    var el = (id && document.getElementById(id)) || (target.querySelector && target.querySelector('h1, h2'));
    if (!el || !el.focus) return;
    if (/^H[12]$/.test(el.tagName)) { el.setAttribute('tabindex', '-1'); el.style.outline = 'none'; }
    try { el.focus({ preventScroll: true }); } catch (e) { /* trình duyệt cũ */ }
  }

  /* Sau khi da thay noi dung vao `target`: dong bo URL neu can, keo len dau trang,
     roi chay script/KaTeX trong manh moi va bao su kien `ajax:swapped`. */
  function afterSwap(target, opts, method, url) {
    if (opts.history === 'replace' && url) global.history.replaceState({ ajax: true }, '', url);
    if (opts.history === 'push' && url) global.history.pushState({ ajax: true }, '', url);
    if (opts.scroll !== false) scrollTop(target);
    keepFocus(target, opts.focusId);
    return decorate(target).then(function () {
      if (typeof global.CustomEvent === 'function') {
        // detail.method: cho nav_activity.js biết đây là một lượt ghi (POST)
        target.dispatchEvent(new global.CustomEvent('ajax:swapped', {
          bubbles: true, detail: { method: method, url: url }
        }));
      }
      return target;
    });
  }

  /* Thay nội dung mà không giật: xem static/js/steady.js. */
  function steady(target, change) {
    return global.Steady ? global.Steady.swap(target, change) : change();
  }

  /* Tai manh noi dung tu `url` va thay vao `opts.target`.
     opts: {method, body, params, target, history('replace'|'push'|'none'), button, quiet} */
  function load(url, opts) {
    opts = opts || {};
    var target = body(opts.target);
    var method = (opts.method || 'GET').toUpperCase();
    if (!target) {                       /* khong cho noi dung -> ve che do cu */
      if (method === 'GET') goto(url);
      return Promise.resolve(null);
    }
    var init = { method: method };
    if (opts.body) init.body = opts.body;
    if (opts.button) opts.button.disabled = true;
    load.last = null;
    opts.focusId = opts.focusId || (document.activeElement && target.contains(document.activeElement) ? document.activeElement.id : '');
    setBusy(true, target, opts.quiet);
    return request(opts.params ? withParams(url, opts.params) : url, init, opts.timeout).then(function (d) {
      setBusy(false, target, opts.quiet);
      if (opts.button) opts.button.disabled = false;
      load.last = { status: d.status || 0, message: d.message || '' };
      if (d.downloaded) return null;           /* đã lưu tệp — trang giữ nguyên */
      if (method !== 'GET' && d.error === 'login_required' && global.authModalOpen && global.authModalOpen(d.redirect || '/login', 'Đăng nhập')) {
        return null;                            /* cửa sổ đăng nhập mở ngay trên biểu mẫu, không bỏ trang mà đi */
      }
      if (d.error === 'login_required' && global.accountGuard) global.accountGuard.keepTyped();   /* đành rời trang: về lại thì điền lại */
      if (opts.stay && d.status === 401) {     /* trang web chưa đăng nhập: ở lại đây, đừng bỏ bài đang làm mà nhảy đi */
        if (!opts.silent) message(d.message || 'Bạn cần đăng nhập để dùng phần này.', target);
        return null;
      }
      /* Lượt nộp bị máy chủ chuyển sang trang khác (nộp bài -> trang kết quả): địa chỉ theo trang
         mới để F5/chia sẻ link đúng chỗ đang xem. */
      if (opts.follow && d.redirected && d.url) opts = Object.assign({}, opts, { history: 'replace' });
      if (d.ok && d.html) {
        if (d.page_url && opts.onUrl) opts.onUrl(d.page_url);
        else if (d.page_url) { opts = Object.assign({}, opts, { history: 'replace' }); d.url = d.page_url; }
        return steady(target, function () {
          target.innerHTML = d.html;
          return afterSwap(target, opts, method, d.url);
        });
      }
      if (d.htmlOnly && d.htmlText) {          /* route tra tron trang -> lay #page-body */
        var page = parsePage(d.htmlText);
        if (page) {
          return steady(target, function () {
            target.innerHTML = page.html;
            runPageScripts(page.doc);
            return afterSwap(target, opts, method, d.url);
          });
        }
        if (method !== 'GET') {                /* trang lạ không có khung #page-body */
          if (d.redirected && d.url) goto(d.url);
          else message('Máy chủ trả về một trang không hiển thị được ở đây.', target);
          return null;
        }
      }
      if (d.native) goto(d.native);            /* tai file / HTML khong co khung #page-body */
      else if (d.message || d.error) message(d.message || d.error, target);
      return null;
    });
  }

  function navigate(url, opts) {
    return load(url, Object.assign({ history: 'replace' }, opts || {}));
  }

  function submitForm(form, opts) {
    opts = opts || {};
    var url = opts.url || form.getAttribute('action') || global.location.href;
    var method = (opts.method || form.getAttribute('method') || 'GET').toUpperCase();
    var button = opts.button || form.querySelector('button[type=submit]');
    /* Form GET thi URL tu do da du dung tham so -> the gioi thuc van chay */
    if (method === 'GET') {
      return load(withParams(url, formToParams(form)), Object.assign({ history: 'replace' }, opts));
    }
    /* LUAT 10-12: MỌI form của app nộp bằng POST. But the real world still needs the filter
       visible in the address bar (paste a link, Quay lui, Trang lai must not lose the choice),
       so the non-secret fields are mirrored onto the query string and the body carries them
       again. A token never belongs in a URL, so `SECRET_FIELD_RE` keeps it in the body only. */
    var done = load(withParams(url, urlParams(form)), Object.assign(
      { method: 'POST', body: new global.FormData(form), button: button }, opts));
    /* Khoá của `guardSubmit` chỉ nên sống tới lúc lượt mạng xong: mạng lỗi mà khoá mãi thì người
       dùng phải tải lại trang mới nộp được. Đây là chỗ mở khoá duy nhất cho ngả AJAX. */
    var settle = function (v) {
      unlockForm(form);
      /* Lượt gửi hỏng (mất mạng, bị chặn nhịp): trang làm bài cần biết để mở lại nút và giữ bài. */
      if (!v && document.body.contains(form) && typeof global.CustomEvent === 'function') {
        form.dispatchEvent(new global.CustomEvent('ajax:failed', { bubbles: true, detail: load.last || {} }));
        if (form.querySelector('[data-autosubmit]')) form.reset();      // ô chọn trở về đúng lớp đang hiện bên dưới
      }
      return v;
    };
    if (done && done.then) done.then(settle, settle);
    return done;
  }

  function urlParams(form) {
    if (form.hasAttribute('data-answer-form')) return {};   // bài làm của học sinh chỉ đi trong thân yêu cầu
    var all = formToParams(form), keep = {};
    Object.keys(all).forEach(function (key) {
      if (SECRET_FIELD_RE.test(key)) return;
      var val = all[key];
      if (Array.isArray(val)) {
        var shortArr = val.filter(function (v) { return typeof v === 'string' && v.length <= 200; });
        if (shortArr.length) keep[key] = shortArr;
      } else if (typeof val === 'string' && val.length <= 200) {
        keep[key] = val;
      }
    });
    return keep;
  }

  function formToParams(form) {
    var out = {};
    new global.FormData(form).forEach(function (value, key) {
      if (out[key] === undefined) out[key] = value;
      else if (Object.prototype.toString.call(out[key]) === '[object Array]') out[key].push(value);
      else out[key] = [out[key], value];
    });
    return out;
  }

  /* ---------------- Gán sự kiện: CHỈ phần tử khai báo `data-ajax` mới đi qua AJAX -----

     Mặc định: mọi `<a>` và mọi `<form>` giữ hành vi gốc của trình duyệt (tải lại trang).
     `data-ajax` bật AJAX cho đúng một link/form, dành cho thao tác có kết quả nằm trong
     trang đang đứng. Ngoài ra còn phải:
       * `data-ajax-download` hoặc `download` — để trình duyệt tải file;
       * `target` khác `_self` — mở tab/cửa sổ riêng;
       * link ngoài, link neo `#...`, `tel:`/`mailto:`...                            */

  function closestData(el, attr) {
    var node = el.closest ? el.closest('[' + attr + ']') : null;
    return node && node.getAttribute(attr);
  }

  /* data-ajax-timeout="180000": cho gọi AI lâu hơn mặc định 20 s (VD: liệt kê bài
     học SGK). Server vẫn chạy tới đích nếu client bỏ sớm, nên giá trị này chỉ quyết
     người dùng thấy gì — thấy danh sách mới hay thấy nút "Thử lại". */
  function timeoutOf(el) {
    var ms = parseInt(closestData(el, 'data-ajax-timeout') || '', 10);
    return ms > 0 ? ms : null;
  }

  function sameOrigin(href) {
    try {
      var u = new global.URL(href, global.location.href);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
      return u.origin === global.location.origin;
    } catch (e) {
      return false;
    }
  }

  function ajaxLink(a) {
    if (!a || !a.hasAttribute('data-ajax')) return false;
    if (a.hasAttribute('data-ajax-download') || a.hasAttribute('download')) return false;
    if (a.hasAttribute('target') && a.getAttribute('target') !== '_self') return false;
    var href = a.getAttribute('href');
    if (!href || href.charAt(0) === '#') return false;
    return sameOrigin(href);
  }

  function ajaxForm(form) {
    if (!form || !form.hasAttribute('data-ajax')) return false;
    if (form.hasAttribute('target') && form.getAttribute('target') !== '_self') return false;
    return true;
  }

  function wireClicks(ev) {
    var link = ev.target && ev.target.closest ? ev.target.closest('a') : null;
    if (!link || !ajaxLink(link)) return;
    if (demoPage() && global.AppBridge && global.AppBridge.on && global.AppBridge.on()) return;   // trang web: cầu nối lo
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey ||
        ev.shiftKey || ev.altKey) return;
    if (isBusy()) { ev.preventDefault(); return; }   /* dang chay: chan moi cu bam */
    var href = link.getAttribute('href');
    ev.preventDefault();
    navigate(href, {
      target: closestData(link, 'data-ajax-target') || null,
      timeout: timeoutOf(link),
      /* `data-ajax="push"` giữ mục lịch sử để nút Quay lại còn dùng được;
         `data-ajax` trần (giá trị "true") thì thay URL tại chỗ. */
      history: link.getAttribute('data-ajax') === 'push' ? 'push' : 'replace'
    });
  }

  /* Trang demo GitHub Pages không chạy máy chủ: một form `data-ajax` ở đó chỉ tạo ra lỗi mạng
     ("Không tải được nội dung") thay vì kết quả. Dấu hiệu nhận bản demo là
     `DEMO_TRACKING_URL` — đoạn chữ mà `tools/deploy_github_pages.py` châm vào mọi trang xuất,
     cũng là dấu chuông thông báo dùng để im lặng (static/js/notifications.js). Ở ứng dụng thật
     cờ này không tồn tại nên mọi thứ y hệt như trước. */
  function demoPage() {
    return !!global.DEMO_TRACKING_URL;
  }

  function demoNote(form) {
    var note = form.querySelector('.demo-form-note');
    if (!note) {
      note = document.createElement('p');
      note.className = 'demo-form-note small text-muted mt-2 mb-0';
      note.textContent = 'Bộ lọc này chưa chạy trên trang web này.';
      form.appendChild(note);
    }
    note.hidden = false;
  }

  /* ---------------- Chống nộp biểu mẫu hai lần (MỌI form, không chỉ `data-ajax`) ----------------

     `wireSubmit` chỉ bắt 5 form `data-ajax`; ~38 form còn lại do trình duyệt tự nộp, nên nhấp
     đúp nút "Gửi" là hai lượt ghi thật. Listener CAPTURE trên `document` chạy trước mọi handler
     của trang, chặn ở đây thì 15 module không phải sửa gì. F5 thì JS không thấy được (trình
     duyệt phát lại request chứ không firing submit event) — cổng máy chủ
     `services/submit_guard.py` lo phần đó; lớp này lo cái người dùng nhìn thấy ngay: nút mờ đi,
     chữ báo xuất hiện, nên không ai tưởng hệ thống chưa nhận mà bấm thêm.

     Mở khoá: (a) người dùng sửa nội dung form — một ý định mới thì được nộp lại; (b) trang hiện
     ra từ bộ đệm khi bấm Quay lui; (c) lượt đi qua `submitForm` xong việc; (d) hộ mệnh
     `LOCK_WATCHDOG_MS` cho form chỉ có select/ẩn mà mạng chết giữa chừng. Thiếu (d) thì biểu mẫu
     khoá đến khi tải lại trang. */
  var LOCK_ATTR = 'data-submit-locked';
  var LOCK_WATCHDOG_MS = 45000;

  function submitButtons(form) {
    return Array.prototype.slice.call(
      form.querySelectorAll('button[type=submit], input[type=submit]'));
  }

  function lockNote(form) {
    var note = form.querySelector('.submit-lock-note');
    if (!note) {
      note = document.createElement('p');
      note.className = 'submit-lock-note small text-muted mt-2 mb-0';
      note.textContent = 'Đang gửi biểu mẫu này, vui lòng không gửi lại.';
      form.appendChild(note);
    }
    note.hidden = false;
    return note;
  }

  function unlockForm(form) {
    if (!form || !form.hasAttribute || !form.hasAttribute(LOCK_ATTR)) return;
    form.removeAttribute(LOCK_ATTR);
    if (form._smEdit) {
      form.removeEventListener('input', form._smEdit);
      form.removeEventListener('change', form._smEdit);
      form._smEdit = null;
    }
    var note = form.querySelector('.submit-lock-note');
    if (note && note.parentNode) note.parentNode.removeChild(note);
    submitButtons(form).forEach(function (btn) { btn.disabled = false; });
  }

  function lockForm(form) {
    form.setAttribute(LOCK_ATTR, String(Date.now()));
    submitButtons(form).forEach(function (btn) { btn.disabled = true; });
    lockNote(form);
    form._smEdit = function () { unlockForm(form); };
    form.addEventListener('input', form._smEdit);
    form.addEventListener('change', form._smEdit);
    global.setTimeout(function () { unlockForm(form); }, LOCK_WATCHDOG_MS);
  }

  function unlockAll() {
    Array.prototype.forEach.call(document.querySelectorAll('form[' + LOCK_ATTR + ']'),
                                 unlockForm);
  }

  function guardSubmit(ev) {
    var form = ev.target && ev.target.closest ? ev.target.closest('form') : null;
    if (!form) return;
    if ((form.getAttribute('method') || 'GET').toUpperCase() !== 'POST') {
      unlockForm(form);              // form GET nộp lại bao nhiêu lần cũng không ghi gì
      return;
    }
    if (form.hasAttribute(LOCK_ATTR)) {
      ev.preventDefault();
      ev.stopPropagation();         // handler riêng của module không chạy lần thứ hai
      lockNote(form);
      return;
    }
    if (ev.defaultPrevented) return;
    /* Trang có thể CHẶN lượt nộp ngay trong handler của nó: đề thi hỏi lại "bấm lần nữa để nộp"
       khi còn câu trống (`modules/hoc_toan/static/js/exam.js`). Listener này đang chạy ở CAPTURE
       nên tại đây chưa thấy quyết định ấy — hoãn một nhịp: mọi handler của trang đã chạy xong
       trước `setTimeout`, lúc đó `defaultPrevented` mới phản ánh đúng việc trang có cho nộp không.
       Khoá ngay như trước thì nút "Nộp bài" mờ đi từ lần bấm đầu và học sinh kẹt trên trang thi. */
    global.setTimeout(function () {
      if (!ev.defaultPrevented) lockForm(form);
    }, 0);
  }

  function wireSubmit(ev) {
    var form = ev.target && ev.target.matches ? ev.target.closest('form') : null;
    if (!form || !ajaxForm(form) || ev.defaultPrevented) return;
    if (isBusy()) { ev.preventDefault(); return; }
    var bridge = global.AppBridge;
    if (demoPage() && !(bridge && bridge.takes && bridge.takes(form))) {
      ev.preventDefault();
      /* Gửi biểu mẫu trên bản demo là một việc đụng tới dữ liệu, nên hỏi danh tính khách
         TRƯỚC khi nói "chưa chạy trên demo". `ask` luôn trả về ngay khi khách bấm Bỏ qua và
         không giữ biểu mẫu lại — trang demo vốn đã chặn việc này rồi. */
      if (global.SoftMathIdentityGate) { global.SoftMathIdentityGate.ask('database'); }
      demoNote(form);
      return;
    }
    var isGet = (form.getAttribute('method') || 'GET').toUpperCase() === 'GET';
    ev.preventDefault();
    submitForm(form, {
      target: closestData(form, 'data-ajax-target') || null,
      url: closestData(form, 'data-ajax-url') || null,
      timeout: timeoutOf(form),
      button: ev.submitter || null,
      /* POST: giu nguyen URL hien tai de F5 khong gui lai bai lam (tru luot dung) */
      history: isGet || (form.getAttribute('data-ajax') === 'url' && !demoPage()) ? 'replace' : 'none'
    });
  }

  /* Luật 23-12: MỌI form POST còn lại cũng đi AJAX. Nghe ở `window` (pha nổi bọt cuối cùng) nên
     handler của từng chức năng — kể cả handler gắn trên `document` — đã chạy xong: chức năng nào
     tự lo lượt nộp (`preventDefault`) thì ở đây bỏ qua. */
  function autoForm(form, submitter) {
    if (!form || form.hasAttribute('data-ajax')) return false;     /* `wireSubmit` lo */
    if ((form.getAttribute('method') || 'GET').toUpperCase() !== 'POST') return false;
    if (form.hasAttribute('data-ajax-download')) return false;
    if (form.hasAttribute('target') && form.getAttribute('target') !== '_self') return false;
    if (submitter && submitter.hasAttribute && submitter.hasAttribute('formtarget')) return false;
    var action = (submitter && submitter.getAttribute && submitter.getAttribute('formaction')) ||
      form.getAttribute('action') || global.location.href;
    if (!sameOrigin(action)) return false;
    var path = new global.URL(action, global.location.href).pathname;
    if (NATIVE_PATH_RE.test(path)) return false;
    return body() !== null;
  }

  function wireAuto(ev) {
    var form = ev.target && ev.target.closest ? ev.target.closest('form') : null;
    if (ev.defaultPrevented || !autoForm(form, ev.submitter)) return;
    if (form.getAttribute('data-ajax') === 'off') return;
    if (demoPage() && !(global.AppBridge && global.AppBridge.on && global.AppBridge.on())) return;
    ev.preventDefault();
    var action = (ev.submitter && ev.submitter.getAttribute('formaction')) || null;
    if (ev.submitter && ev.submitter.name) {
      /* Nút có `name`/`value` (VD: action=xoa) — FormData(form) không tự kèm nút đã bấm. */
      var hidden = document.createElement('input');
      hidden.type = 'hidden';
      hidden.name = ev.submitter.name;
      hidden.value = ev.submitter.value || '';
      form.appendChild(hidden);
      global.setTimeout(function () { if (hidden.parentNode) hidden.parentNode.removeChild(hidden); }, 0);
    }
    submitForm(form, {
      url: action,
      timeout: timeoutOf(form) || AUTO_TIMEOUT_MS,
      button: ev.submitter || null,
      history: 'none',
      follow: true
    });
  }

  /* Khối [data-ajax-get] tự nạp nội dung khi trang hiện ra (VD: hộp lời giải).
     Nạp ngầm (quiet) nên không bật lớp phủ khoá trang. */
  function fillSlots(root) {
    var host = root || document;
    var slots = Array.prototype.slice.call(host.querySelectorAll('[data-ajax-get]'));
    if (host.querySelectorAll && host.hasAttribute && host.hasAttribute('data-ajax-get')) {
      slots.push(host);
    }
    slots.forEach(function (el) {
      if (el.dataset.ajaxFilled) return;
      el.dataset.ajaxFilled = '1';
      load(el.getAttribute('data-ajax-get'), {
        target: el.id ? '#' + el.id : closestData(el, 'data-ajax-target'),
        history: 'none',
        scroll: false,
        quiet: true
      });
    });
  }

  function autowire() {
    if (!supported()) return false;          /* không có fetch -> mặc hành vi cũ */
    document.addEventListener('click', wireClicks);
    document.addEventListener('submit', wireSubmit);
    global.addEventListener('submit', wireAuto);
    /* CAPTURE: chạy trước handler của từng module nên một chỗ này phủ 65 form, không file nào
       trong modules/ phải thêm dòng chống bấm đúp. */
    document.addEventListener('submit', guardSubmit, true);
    /* Bấm Quay lui về trang vừa nộp: trình duyệt dựng lại tài liệu từ bộ đệm, các form vẫn mang
       khoá của lượt trước. Trang hiện ra lại thì mở khoá hết — người dùng muốn nộp tiếp. */
    global.addEventListener('pageshow', function (ev) {
      if (ev && ev.persisted) unlockAll();
    });
    fillSlots(document);
    document.addEventListener('ajax:swapped', function (ev) { fillSlots(ev.target); });
    return true;
  }

  var AJAX = {
    supported: supported,
    request: request,
    getJSON: getJSON,
    postJSON: postJSON,
    postForm: postForm,
    load: load,
    navigate: navigate,
    busy: setPageBusy,
    busyFetch: busyFetch,
    submitForm: submitForm,
    /* Cho chỗ nộp bằng fetch riêng (không đi qua `submitForm`) mở khoá biểu mẫu khi xong việc:
       `AJAX.unlock(form)` — thiếu lối này thì form chỉ có select/ẩn bị khoá đến hết hộ mệnh. */
    unlock: unlockForm,
    message: message,
    decorate: decorate,
    demoNote: demoNote,
    fillSlots: fillSlots,
    autowire: autowire,
    toQuery: toQuery,
    withParams: withParams
  };

  global.AJAX = AJAX;
  global.ajaxGet = getJSON;
  global.ajaxPost = postJSON;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autowire);
  } else {
    autowire();
  }
})(window);
