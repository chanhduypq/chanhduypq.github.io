/* Cầu nối ỨNG DỤNG cho trang GitHub Pages (yêu cầu 23-12, đợt 2).

   Trang tĩnh không có Flask, nên mọi lệnh `fetch('/tao-bai-dang-facebook/generate', …)` của các
   chức năng là 404. Tệp này bọc `window.fetch` CHỈ trên trang tĩnh: lệnh gọi tới một route nằm
   trong danh sách trắng được chuyển sang Worker (`<cầu nối>/api/app/<đường>`), Worker bắt đăng
   nhập rồi đưa qua đường hầm tới ĐÚNG route đó trên máy (services/app_relay.py). Nhờ vậy JS của
   chức năng chạy y đường của localhost — cùng kiểm dữ liệu, cùng lời báo, cùng luồng chữ chạy dần.

   Danh sách trắng ở đây chép `services/app_relay.RULES` (test ghim hai bản bằng nhau); máy vẫn tự
   lọc lại — bản JS chỉ để KHÔNG gửi lệnh gọi chắc chắn bị từ chối.

   Ứng dụng thật không có `window.DEMO_AI_PROXY_URL` nên tệp này không đụng gì. */
(function (global) {
  "use strict";

  var RULES = [
    ["POST", "/document-converter"],
    ["GET", "/document_draft/template/[A-Za-z0-9_\\-]{1,64}"],
    ["POST", "/document_draft/(?:generate|chat|preview|export)"],
    ["POST", "/tao-bai-dang-facebook/generate"],
    ["POST", "/tao-bai-dang-facebook/chat"],
    ["GET", "/tao-bai-dang-facebook/drafts"],
    ["GET", "/tao-bai-dang-facebook/draft/(\\d{1,9})"],
    ["POST", "/tao-bai-dang-facebook/draft/(\\d{1,9})/delete"],
    ["GET", "/bat-dong-san/(?:listings|articles|legal|overview|business/market)"],
    ["POST", "/bat-dong-san/(?:advisor/search|advisor/chat|business/deals|business/calc|" +
             "business/analyze|business/listing-writer)"],
    ["POST", "/livestream/robot/suggest"],
    ["GET", "/exam/\\d{1,9}"],
    ["POST", "/exam/\\d{1,9}/submit"],
    ["GET", "/grading_status/\\d{1,12}"],
    ["GET", "/history/detail/\\d{1,12}"],
    ["GET", "/history"],
    ["GET", "/luyen-cau/\\d{1,12}"],
    ["POST", "/luyen-cau/\\d{1,12}"],
    ["GET", "/today"],
    ["POST", "/today"],
    ["GET", "/today/on"],
    ["POST", "/today/on"],
    ["GET", "/capability"],
    ["GET", "/weekly_report"],
    ["GET", "/luyen-mach"],
    ["POST", "/luyen-mach"],
    ["GET", "/tiep-can-khach-hang/?"],
    ["POST", "/tiep-can-khach-hang/?"],
    ["POST", "/tiep-can-khach-hang/hanh-dong"],
    ["GET", "/tiep-can-khach-hang/soan/\\d{1,9}"],
    ["POST", "/tiep-can-khach-hang/soan/\\d{1,9}/lien-ket"],
    ["POST", "/luat-su/(?:draft|chat)"],
    ["POST", "/me-va-be/ask"],
    ["POST", "/human-assessment"],
    ["GET", "/human-assessment"],
    ["POST", "/human-assessment/(?:questionnaire|plan|chat)"],
    ["GET", "/human-assessment/reports"],
    ["POST", "/human-assessment/reports(?:/delete)?"],
    ["GET", "/tu-lieu-lich-su/(?:meritorious|meritorious/options|traitors|timeline|events|" +
            "figures|stats)"],
    ["GET", "/tu-lieu-lich-su/figure/[A-Za-z0-9_\\-]{1,120}"],
    ["GET", "/tu-lieu-lich-su/material/\\d{1,9}"],
    ["POST", "/tu-lieu-lich-su/person_ai/[A-Za-z0-9_\\-]{1,120}"]
  ];
  var COMPILED = RULES.map(function (r) { return [r[0], new RegExp("^" + r[1] + "$")]; });

  /* Worker chỉ cho các đầu đề này qua preflight CORS; CSRF/`X-Requested-With` là việc của máy
     (app_relay tự cấp CSRF hợp lệ cho route), gửi kèm là trình duyệt chặn ngay ở preflight. */
  var KEEP_HEADERS = ["content-type", "authorization", "accept"];

  var LOGIN_MSG = "Bạn hãy đăng nhập để dùng chức năng này trên trang web.";

  function base() { return String(global.DEMO_AI_PROXY_URL || "").replace(/\/+$/, ""); }
  function staticPage() { return typeof global.DEMO_AI_PROXY_URL === "string"; }

  /** Cầu nối có sẵn trên trang này không (trang tĩnh + đã trỏ Worker). */
  function on() { return staticPage() && Boolean(base()); }

  /* Trang của một chức năng đã nối cầu (lớp phủ chờ AI thôi đọc câu "chưa nối AI"). */
  var BRIDGED_PAGES = /^\/(?:document-converter|document_draft|tao-bai-dang-facebook|bat-dong-san|livestream|luat-su|me-va-be|human-assessment|history|tu-lieu-lich-su|today|capability|weekly_report|exams|tiep-can-khach-hang|exams_lop-\d+|exam_de-\d+)(?:\.html|\/.*)?$/;
  function pageBridged() {
    return on() && Boolean(global.location) && BRIDGED_PAGES.test(String(global.location.pathname || ""));
  }

  function allowed(method, path) {
    var m = String(method || "GET").toUpperCase();
    for (var i = 0; i < COMPILED.length; i++) {
      if (COMPILED[i][0] === m && COMPILED[i][1].test(path)) return true;
    }
    return false;
  }

  function session() {
    var s = global.authStatic && global.authStatic.read ? global.authStatic.read() : null;
    return s && s.token ? s : null;
  }

  /** URL tương đối/cùng nguồn -> đường dẫn (không query) hoặc null khi là nơi khác. */
  function pathOf(url) {
    var raw = typeof url === "string" ? url : (url && url.url) || "";
    var u;
    try { u = new URL(raw, global.location ? global.location.href : "http://x/"); }
    catch (e) { return null; }
    if (global.location && u.origin !== global.location.origin) return null;
    /* Bộ xuất Pages đổi đích biểu mẫu sang tệp tĩnh ("/document-converter" -> ".html"): đường của
       route trên máy là bản không đuôi. */
    return {path: u.pathname.replace(/\.html$/, ""), search: u.search};
  }

  function cleanHeaders(h) {
    var out = {};
    if (!h) return out;
    var add = function (v, k) {
      if (KEEP_HEADERS.indexOf(String(k).toLowerCase()) >= 0) out[k] = v;
    };
    if (typeof h.forEach === "function" && !Array.isArray(h)) h.forEach(add);
    else if (Array.isArray(h)) h.forEach(function (p) { add(p[1], p[0]); });
    else Object.keys(h).forEach(function (k) { add(h[k], k); });
    return out;
  }

  /* Lời "chưa đăng nhập"/"máy đang tắt" của Worker nằm ở `detail`; JS các chức năng đọc `message`
     (đúng khuôn route của máy). Chép sang cho trang in ra chữ thật thay vì "lỗi không rõ". */
  function relabel(res) {
    if (res.status !== 401 && res.status !== 503 && res.status !== 502 && res.status !== 429 &&
        res.status !== 413 && res.status !== 403) return res;
    var ct = res.headers.get("content-type") || "";
    if (ct.indexOf("json") < 0) return res;
    return res.clone().json().then(function (body) {
      if (!body || typeof body !== "object") return res;
      if (!body.message) body.message = body.detail || (res.status === 401 ? LOGIN_MSG : "");
      if (res.status === 401 && global.authModalOpen && !relabel.asked) {
        relabel.asked = true;                        // mỗi trang chỉ mời đăng nhập một lần
        try { global.authModalOpen("/login", "Đăng nhập"); } catch (e) { /* trang không có popup */ }
      }
      return new Response(JSON.stringify(body), {status: res.status, statusText: res.statusText,
        headers: {"Content-Type": "application/json"}});
    }).catch(function () { return res; });
  }

  var nativeFetch = global.fetch ? global.fetch.bind(global) : null;

  function bridgedFetch(input, init) {
    init = init || {};
    var method = String(init.method || (input && input.method) || "GET").toUpperCase();
    var where = pathOf(input);
    if (!on() || !nativeFetch || !where || !allowed(method, where.path)) {
      return nativeFetch(input, init);
    }
    var headers = cleanHeaders(init.headers || (input && input.headers));
    var s = session();
    if (s) headers.Authorization = "Bearer " + s.token;
    var opts = {method: method, headers: headers, credentials: "omit"};
    if (method !== "GET" && init.body !== undefined) opts.body = init.body;
    if (init.signal) opts.signal = init.signal;
    return nativeFetch(base() + "/api/app" + where.path + where.search, opts).then(relabel);
  }

  /* Bọc LUÔN, quyết lúc gọi: bộ triển khai chèn `DEMO_AI_PROXY_URL` ở CUỐI <head>, tức là SAU khi
     tệp này chạy. Trên ứng dụng thật `on()` luôn sai nên mọi lệnh gọi đi thẳng `fetch` gốc. */
  if (nativeFetch) global.fetch = bridgedFetch;

  /* ---------------- Luyện thi trên Pages (đợt 3, 23-12) ----------------
     Trang đề `exam_de-<id>.html` là bản in tĩnh: không có lượt thi thật nên bộ xuất chặn nút nộp.
     Có cầu nối thì mở đề NGAY trên máy (`GET /exam/<id>` — mở lượt thi của tài khoản web, nhận
     đồng hồ và mã lượt thật) rồi thay nội dung trang bằng đúng trang đề đó; nộp bài, trang "Đang
     chấm", kết quả đều thay tại chỗ (ajax.js `AJAX.load`, không đổi địa chỉ — trang tĩnh không có
     đường `/exam/...` để tải lại). */
  function pageBody() { return document.getElementById("page-body"); }

  function swap(url, init) {
    if (!global.AJAX || typeof global.AJAX.load !== "function") return Promise.resolve(null);
    return global.AJAX.load(url, Object.assign({history: "none"}, init || {}));
  }

  function examIdFromPage() {
    var m = /^\/exam_de-(\d+)(?:\.html)?$/.exec(String((global.location || {}).pathname || ""));
    return m ? m[1] : "";
  }

  /* Trang tĩnh có bản sống trên máy: mở lại ĐÚNG trang đó qua cầu nối (dữ liệu của tài khoản). */
  var LIVE_PAGES = {"/history": "/history", "/today": "/today", "/capability": "/capability",
                    "/weekly_report": "/weekly_report",
                    "/tiep-can-khach-hang": "/tiep-can-khach-hang/"};

  function wireExam() {
    if (!on() || !pageBody()) return;
    var id = examIdFromPage();
    if (id) {
      swap("/exam/" + id);
      return;
    }
    var path = String((global.location || {}).pathname || "").replace(/\.html$/, "");
    if (LIVE_PAGES[path]) swap(LIVE_PAGES[path]);
  }

  /* Nộp đề (và mọi form khác tới route trong danh sách trắng): trình duyệt tự POST thì Pages trả
     405. Nghe ở pha NỔI BỌT trên document — sau handler của exam.js (hỏi câu bỏ trống, khoá nút) —
     nên lượt bị huỷ thì thôi, lượt đi tiếp thì gửi qua cầu và thay nội dung tại chỗ. */
  function onSubmit(ev) {
    if (!on() || ev.defaultPrevented) return;
    var form = ev.target;
    if (!form || !form.getAttribute || form.hasAttribute("data-ajax")) return;
    var method = String(form.getAttribute("method") || "GET").toUpperCase();
    var where = pathOf(form.getAttribute("action") || "");
    if (!where || method !== "POST" || !allowed("POST", where.path)) return;
    ev.preventDefault();
    swap(where.path, {method: "POST", body: new global.FormData(form)});
  }

  /* Link trong mảnh vừa tải ("Xem kết quả", "Làm lại đề", "Lịch sử"…) trỏ đường của máy chủ;
     trên Pages bấm là 404 — đi qua cầu và thay tại chỗ nếu đường đó nằm trong danh sách trắng. */
  function onClick(ev) {
    if (!on() || ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey) return;
    var a = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
    if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
    var raw = a.getAttribute("href") || "";
    if (/\.html(?:[?#]|$)/.test(raw)) return;          // trang tĩnh có thật: để trình duyệt mở
    var where = pathOf(raw);
    if (!where || !allowed("GET", where.path) || !pageBody()) return;
    ev.preventDefault();
    swap(where.path + where.search);
  }

  if (global.document && global.document.addEventListener) {
    global.document.addEventListener("submit", onSubmit, false);
    global.document.addEventListener("click", onClick, false);
    if (global.document.readyState === "loading") {
      global.document.addEventListener("DOMContentLoaded", wireExam);
    } else {
      wireExam();
    }
  }

  global.AppBridge = {
    /** Chức năng gọi để biết có nên đi đường của máy (true) hay giữ nhánh "chỉ giao diện". */
    on: on,
    pageBridged: pageBridged,
    allowed: allowed,
    rules: RULES,
    fetch: bridgedFetch
  };
})(window);
