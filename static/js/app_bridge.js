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
    ["GET", "/document-converter/job/[A-Za-z0-9_\\-]{20,64}(?:/(?:file|huy))?"],
    ["GET", "/document_draft/template/[A-Za-z0-9_\\-]{1,64}"],
    ["POST", "/document_draft/(?:generate|chat|preview|export)"],
    ["POST", "/tao-bai-dang-facebook/generate"],
    ["POST", "/tao-bai-dang-facebook/chat"],
    ["GET", "/tao-bai-dang-facebook/drafts"],
    ["GET", "/tao-bai-dang-facebook/draft/(\\d{1,9})"],
    ["POST", "/tao-bai-dang-facebook/draft/(\\d{1,9})/delete"],
    ["POST", "/livestream/robot/suggest"],
    ["GET", "/exam/\\d{1,9}"],
    ["POST", "/exam/\\d{1,9}/submit"],
    ["GET", "/exam/\\d{1,9}/con-lai"],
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
    ["POST", "/luat-su/(?:draft|chat)"],
    ["POST", "/human-assessment"],
    ["GET", "/human-assessment"],
    ["POST", "/human-assessment/(?:questionnaire|plan|chat)"],
    ["GET", "/human-assessment/reports"],
    ["POST", "/human-assessment/reports(?:/delete)?"],
    ["GET", "/dinh-huong-nghe-nghiep"],
    ["POST", "/dinh-huong-nghe-nghiep/(?:start|chat)"],
    ["GET", "/dinh-huong-nghe-nghiep/sessions(?:/\\d{1,12})?"],
    ["POST", "/dinh-huong-nghe-nghiep/sessions/\\d{1,12}/delete"],
    ["GET", "/hoc-tap-ca-nhan/"],
    ["GET", "/hoc-tap-ca-nhan/(?:so-do-chu-de|kho-de|tien-do|danh-dau|an)"],
    ["GET", "/hoc-tap-ca-nhan/cuoc/\\d{1,12}/lich-su"],
    ["GET", "/hoc-tap-ca-nhan/trac-nghiem/\\d{1,12}"],
    ["POST", "/hoc-tap-ca-nhan/(?:hoi|dinh-kem|nghe|ve-hinh|che-do|khoi-dong-lai|danh-dau|ho-so|trac-nghiem)"],
    ["POST", "/hoc-tap-ca-nhan/cuoc/(?:xoa-tat-ca|\\d{1,12}/(?:mo|xoa|ten))"],
    ["POST", "/hoc-tap-ca-nhan/ho-so/\\d{1,12}/(?:chon|ten)"],
    ["POST", "/hoc-tap-ca-nhan/trac-nghiem/\\d{1,12}/nop"],
    ["GET", "/exam/ngau-nhien"],
    ["GET", "/exams"],
    ["POST", "/exams"],
    ["POST", "/history"],
    ["POST", "/capability"],
    ["POST", "/weekly_report"]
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
  var BRIDGED_PAGES = /^\/(?:document-converter|document_draft|tao-bai-dang-facebook|livestream|luat-su|human-assessment|dinh-huong-nghe-nghiep|history|today|capability|weekly_report|exams|exams_lop-\d+|exam_de-\d+)(?:\.html|\/.*)?$/;
  var live = false;                                  // trang đã tự nối thẳng máy chủ ("Giáo viên 1 kèm 1")
  function pageBridged() {
    if (live && on()) return true;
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

  /* Hồ sơ con đang chọn (theo tài khoản): mỗi lượt gọi là một phiên mới trên máy nên phải nói lại. */
  function profileKey() {
    var s = session();
    return "sm_ho_so:" + String((s && s.email) || "");
  }
  function profile(id) {
    try {
      if (id === undefined) return parseInt(global.localStorage.getItem(profileKey()) || "0", 10) || 0;
      if (id) global.localStorage.setItem(profileKey(), String(id)); else global.localStorage.removeItem(profileKey());
    } catch (e) { /* trình duyệt chặn bộ nhớ */ }
    return id || 0;
  }
  /* Đề đang mở thuộc hồ sơ lúc VÀO đề: đổi hồ sơ con ở tab khác giữa giờ thì bài vẫn nộp đúng chủ. */
  var examProfile = null;
  function withProfile(search, path) {
    var id = profile();
    if (/^\/exam\/\d+$/.test(path || "")) examProfile = id;
    else if (examProfile !== null && /^\/exam\/\d+\/(?:submit|con-lai)$/.test(path || "")) id = examProfile;
    return id ? (search ? search + "&" : "?") + "hs=" + id : search;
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
  function relabel(res, sending) {
    if (res.status !== 401 && res.status !== 503 && res.status !== 502 && res.status !== 429 &&
        res.status !== 413 && res.status !== 403) return res;
    var ct = res.headers.get("content-type") || "";
    if (ct.indexOf("json") < 0) return res;
    return res.clone().json().then(function (body) {
      if (!body || typeof body !== "object") return res;
      if (!body.message) body.message = body.detail || (res.status === 401 ? LOGIN_MSG : "");
      if (res.status === 401 && global.authModalOpen && (sending || !relabel.asked)) {
        if (session() && global.authStatic.recheck) global.authStatic.recheck();     // phiên chết: góc phải đổi theo
        relabel.asked = true;                        // hỏi thăm ngầm thì mời một lần, bấm gửi thì lần nào cũng mời
        try { global.authModalOpen("/login", "Đăng nhập", !sending); } catch (e) { /* trang không có popup */ }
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
    if (method !== "GET" && global.accountGuard && global.accountGuard.changed()) {
      /* Trang đang hiện dữ liệu của tài khoản cũ: gửi đi là bài của em này vào sổ của em kia. */
      return Promise.resolve(new Response(JSON.stringify({ok: false, error: "tai_khoan_da_doi",
        message: "Tài khoản trên máy này vừa đổi ở thẻ khác nên chưa gửi. Hãy tải lại trang rồi làm lại."}),
        {status: 409, headers: {"Content-Type": "application/json"}}));
    }
    var headers = cleanHeaders(init.headers || (input && input.headers));
    /* Worker chỉ cho vài đầu đề đi qua, nên dấu "lượt gọi của ajax.js" đi nhờ trong Accept (services/app_relay.py đọc). */
    if (init.headers && (init.headers["X-AJAX"] || init.headers["x-ajax"])) headers.Accept = "application/json;sm=ajax";
    var s = session();
    if (s) headers.Authorization = "Bearer " + s.token;
    var opts = {method: method, headers: headers, credentials: "omit"};
    if (method !== "GET" && init.body !== undefined) opts.body = init.body;
    if (init.signal) opts.signal = init.signal;
    return nativeFetch(base() + "/api/app" + where.path + withProfile(where.search, where.path), opts)
      .then(function (res) { return relabel(res, method !== "GET"); });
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
    var opts = Object.assign({history: "none", stay: true, onUrl: function (real) { init = null; remember(real, "replace"); }}, init || {});
    if (opts.step) remember(url, "push");
    return global.AJAX.load(url, opts);
  }

  /** Trang tĩnh vừa mở mà có bản sống của tài khoản: chờ bản sống rồi mới hiện, đừng hiện bản in sẵn rồi thay cả trang. */
  function first(url, init) {
    var work = swap(url, init);
    return global.Steady ? global.Steady.hold(work, session() ? 5000 : 1500) : work;
  }

  /* Trang tĩnh không có đường /history/detail/12 để tải lại, nên nhớ trang sống đang xem ngay trên địa chỉ tĩnh:
     "exam_de-5.html?xem=/history/detail/12". F5, Quay lại và gửi đường dẫn đều về đúng chỗ. */
  function remember(url, how) {
    var where = pathOf(url), h = global.history;
    if (!where || !allowed("GET", where.path) || !h || !h.pushState) return;
    var q = "?xem=" + encodeURIComponent(where.path + where.search);
    if (String(global.location.search || "") === q) return;
    try { h[how === "push" ? "pushState" : "replaceState"]({bridge: 1}, "", global.location.pathname + q); } catch (e) { /* bị chặn */ }
  }
  function remembered() {
    var m = /[?&]xem=([^&]+)/.exec(String((global.location || {}).search || ""));
    var where = null;
    try { where = m && pathOf(decodeURIComponent(m[1])); } catch (e) { where = null; }
    return where && /^\//.test(where.path) && allowed("GET", where.path) ? where.path + where.search : "";
  }

  function examIdFromPage() {
    var m = /^\/exam_de-(\d+)(?:\.html)?$/.exec(String((global.location || {}).pathname || ""));
    return m ? m[1] : "";
  }

  /* Trang tĩnh có bản sống trên máy: mở lại ĐÚNG trang đó qua cầu nối (dữ liệu của tài khoản). */
  var LIVE_PAGES = {"/history": "/history", "/today": "/today", "/capability": "/capability",
                    "/weekly_report": "/weekly_report"};

  function wireExam() {
    if (!on() || !pageBody()) return;
    var id = examIdFromPage(), held = remembered();
    if (held) { first(held); return; }
    if (id) {
      if (session()) first("/exam/" + id, {silent: true});      // khách chưa đăng nhập: để nguyên đề in sẵn cho xem
      else if (global.authModalOpen) guestNote();
      return;
    }
    var path = String((global.location || {}).pathname || "").replace(/\.html$/, "");
    var grade = /^\/exams(?:_lop-(\d{1,2}))?$/.exec(path);      // danh sách đề: số "đã làm", bốc đề, lọc mạch đều của tài khoản
    if (grade && session()) { first("/exams" + (grade[1] ? "?grade=" + grade[1] : ""), {silent: true}); return; }
    if (LIVE_PAGES[path]) first(LIVE_PAGES[path] + String((global.location || {}).search || ""));
  }

  /* Khách xem đề in sẵn: nói rõ muốn nộp bài thì đăng nhập, không tự đẩy khách sang trang khác. */
  function guestNote() {
    var note = global.document.getElementById("exam-unanswered");
    if (!note) return;
    note.textContent = "Bạn đang xem đề. Muốn nộp bài và được chấm điểm thì đăng nhập; các đáp án đã làm trên máy này vẫn được giữ.";
    note.style.display = "block";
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
    var fail = function (extra) {
      if (!global.document.body || !global.document.body.contains(form) || typeof global.CustomEvent !== "function") return;
      form.dispatchEvent(new global.CustomEvent("ajax:failed", {bubbles: true, detail: extra || (global.AJAX.load || {}).last || {}}));
    };
    /* Đề in sẵn (mã lượt 0) nộp khi máy đã bật lại: mở lượt thật trước, đáp án nằm trong nháp và tự trở lại. */
    var turn = form.id === "exam-form" && form.querySelector("input[name=attempt]");
    if (turn && !Number(turn.value)) {
      if (!session()) {
        if (global.authModalOpen) global.authModalOpen("/login", "Đăng nhập");
        fail({status: 401, message: LOGIN_MSG});
        return;
      }
      fail({status: 503, message: "Đang mở lượt thi trên máy chủ."});
      swap("/exam/" + examIdFromPage());
      return;
    }
    swap(where.path, {method: "POST", body: new global.FormData(form), timeout: 120000}).then(function (v) { if (!v) fail(); }, function () { fail(); });
  }

  /** Biểu mẫu `data-ajax` (bộ lọc Lịch sử, Ôn hôm nay…) có đi được qua cầu không. */
  function takes(form) {
    var where = pathOf(form.getAttribute("action") || "");
    return Boolean(on() && where && allowed("POST", where.path));
  }

  /* Link trong mảnh vừa tải ("Xem kết quả", "Làm lại đề", "Lịch sử"…) trỏ đường của máy chủ;
     trên Pages bấm là 404 — đi qua cầu và thay tại chỗ nếu đường đó nằm trong danh sách trắng. */
  /* Link kiểu máy chủ tới một trang có bản tĩnh: "/study?grade=6#bai-3" -> "/study.html?grade=6#bai-3",
     "/exams?grade=6" -> "/exams_lop-6.html". */
  var TWINS = /^\/(?:study|exams|today|history|capability|weekly_report|hoc-tap-ca-nhan|dinh-huong-nghe-nghiep|human-assessment)$/;
  function staticTwin(raw, where) {
    var path = where.path.replace(/(.)\/$/, "$1");
    if (!TWINS.test(path)) return "";
    if (!live && !/^\/(?:study|exams|hoc-tap-ca-nhan)$/.test(path)) return "";     // trang đề: thay tại chỗ như trước
    var hash = raw.indexOf("#") >= 0 ? raw.slice(raw.indexOf("#")) : "";
    var grade = /[?&]grade=(\d{1,2})(?:&|$)/.exec(where.search);
    if (path === "/exams" && session()) return "";                                  // đã đăng nhập: danh sách sống
    if (path === "/exams") return "/exams" + (grade ? "_lop-" + grade[1] : "") + ".html";
    return path + ".html" + where.search + hash;
  }

  function onClick(ev) {
    if (!on() || ev.defaultPrevented || ev.button > 1) return;
    var aside = ev.button === 1 || ev.metaKey || ev.ctrlKey || ev.shiftKey;      // mở tab mới: đường của máy chủ không có trên trang tĩnh
    var a = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
    if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
    var raw = a.getAttribute("href") || "";
    if (/\.html(?:[?#]|$)/.test(raw)) return;          // trang tĩnh có thật: để trình duyệt mở
    var where = pathOf(raw);
    if (!where || !pageBody()) return;
    var twin = staticTwin(raw, where);
    if (aside) {
      var tab = twin || (allowed("GET", where.path) ? global.location.pathname + "?xem=" + encodeURIComponent(where.path + where.search) : "");
      if (tab) { ev.preventDefault(); global.open(tab, "_blank", "noopener"); }
      return;
    }
    if (twin) { ev.preventDefault(); global.location.assign(twin); return; }
    if (!allowed("GET", where.path)) return;
    ev.preventDefault();
    swap(where.path + where.search, {step: true});
  }

  if (global.document && global.document.addEventListener) {
    /* Nghe ở window: chạy SAU mọi handler gắn trên document, nên exam.js kịp hỏi "còn câu trống" trước khi gửi. */
    (global.addEventListener ? global : global.document).addEventListener("submit", onSubmit, false);
    global.document.addEventListener("click", onClick, false);
    global.document.addEventListener("auxclick", onClick, false);
    /* Đăng nhập tại chỗ, trang không tải lại: đề in sẵn đổi sang lượt thi thật (đáp án có bản nháp điền lại),
       trang Lịch sử, Ôn hôm nay… lấy phần của tài khoản. Trang chức năng thì để nguyên biểu mẫu. */
    global.document.addEventListener("auth:signed-in", wireExam);
    if (global.addEventListener) global.addEventListener("popstate", function (ev) {
      if (!on()) return;
      var back = remembered();
      if (back) swap(back); else if (ev.state === null || ev.state.bridge) global.location.reload();
    });
    if (global.document.readyState === "loading") {
      global.document.addEventListener("DOMContentLoaded", wireExam);
    } else {
      wireExam();
    }
  }

  global.AppBridge = {
    /** Chức năng gọi để biết có nên đi đường của máy (true) hay giữ nhánh "chỉ giao diện". */
    on: on,
    takes: takes,
    pageBridged: pageBridged,
    /** "Giáo viên 1 kèm 1" báo đã nối được máy chủ: từ đây lớp chờ AI và mọi nút chạy như trong ứng dụng. */
    setLive: function () { live = true; },
    profile: profile,
    allowed: allowed,
    rules: RULES,
    session: session,
    fetch: bridgedFetch
  };
})(window);
