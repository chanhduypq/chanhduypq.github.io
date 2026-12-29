/* Ghi HÀNH ĐỘNG NGƯỜI DÙNG trên mọi trang — đăng nhập hay chưa (yêu cầu 22-12).

   Một tệp cho ba nơi chạy:
   * Trang web tĩnh (GitHub Pages): gửi thẳng lên hub trên Cloudflare (`window.DEMO_AI_PROXY_URL`).
   * Ứng dụng trên máy admin và bản .exe: gửi về `/hub/api/ua/collect` của chính ứng dụng — máy admin
     ghi thẳng vào PostgreSQL, bản .exe chuyển lên hub (mất mạng thì xếp hàng gửi sau).

   Danh tính thiết bị (`HubDevice`): mã ngẫu nhiên + chìa riêng, sinh một lần, giữ trong localStorage.
   Hub chỉ lưu băm của chìa nên biết mã của máy khác cũng không gửi thay được. Cùng danh tính này
   dùng cho khung chat (hub_chat.js), nên khách chưa đăng nhập vẫn có hộp thư riêng của mình.

   Thu gì: xem trang (cả đổi trang bằng AJAX), bấm nút/liên kết (nhãn hiện trên nút), gửi biểu mẫu
   (tên biểu mẫu, KHÔNG gửi nội dung ô nhập — mật khẩu, số điện thoại không bao giờ rời máy),
   thời gian ở lại trang, lỗi JavaScript. Gửi theo lô mỗi 5 giây và khi rời trang (sendBeacon). */
(function (global) {
  "use strict";

  var STORE = "sm_hub_device";
  var QUEUE_MAX = 200, FLUSH_MS = 5000, BATCH = 50;
  var queue = [], timer = null, pageStart = Date.now(), lastPath = "";

  function hex(n) {
    var a = new Uint8Array(n), out = "";
    (global.crypto || global.msCrypto).getRandomValues(a);
    for (var i = 0; i < a.length; i++) out += ("0" + a[i].toString(16)).slice(-2);
    return out;
  }

  function uuid4() {
    var h = hex(16);
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-4" + h.slice(13, 16) + "-" +
      ((parseInt(h[16], 16) & 3) | 8).toString(16) + h.slice(17, 20) + "-" + h.slice(20, 32);
  }

  var HubDevice = {
    get: function () {
      var d = null;
      try { d = JSON.parse(global.localStorage.getItem(STORE) || "null"); } catch (e) { d = null; }
      if (!d || !d.vid || !d.key) {
        d = { vid: uuid4(), key: hex(24) };
        try { global.localStorage.setItem(STORE, JSON.stringify(d)); } catch (e) { /* chế độ ẩn danh */ }
      }
      return d;
    },
    headers: function () {
      var d = HubDevice.get(), h = { "X-Visitor": d.vid, "X-Visitor-Key": d.key };
      var ses = global.authStatic && global.authStatic.read ? global.authStatic.read() : null;
      if (ses && ses.token) h.Authorization = "Bearer " + ses.token;
      return h;
    }
  };

  /* Ứng dụng in `HUB_CFG` ở khối dữ liệu #hub-cfg (CSP cấm script nội tuyến); trang tĩnh đặt sẵn biến. */
  if (!global.HUB_CFG) {
    try {
      global.HUB_CFG = JSON.parse(global.document.getElementById("hub-cfg").textContent);
    } catch (e) { global.HUB_CFG = {}; }
  }

  /* Nơi gửi: trang tĩnh có địa chỉ hub thì gửi thẳng, còn lại đi qua ứng dụng. */
  /* `HUB_CFG` do base.html (ứng dụng: base "/hub") hoặc bộ xuất trang tĩnh (base = địa chỉ Worker)
     đặt — bản tĩnh đặt TRƯỚC nên base.html chỉ điền khi chưa có. */
  function base() {
    var cfg = global.HUB_CFG || {};
    return String(cfg.base || global.DEMO_AI_PROXY_URL || "/hub").replace(/\/+$/, "");
  }

  function channel() {
    var cfg = global.HUB_CFG || {};
    return cfg.channel || (global.DEMO_AI_PROXY_URL ? 1 : 2);
  }

  function path() {
    return (global.location.pathname || "/") + (global.location.search || "");
  }

  function label(el) {
    var t = el.getAttribute("aria-label") || el.getAttribute("title") || el.innerText || el.value || "";
    t = String(t).replace(/\s+/g, " ").trim();
    return t.slice(0, 80);
  }

  function track(type, extra) {
    if (queue.length >= QUEUE_MAX) queue.shift();
    var e = { type: type, t: Date.now(), path: path().slice(0, 300) };
    if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) e[k] = extra[k];
    queue.push(e);
    if (!timer) timer = global.setTimeout(flush, FLUSH_MS);
  }

  function flush(useBeacon) {
    timer = null;
    if (!queue.length) return;
    var batch = queue.splice(0, BATCH), d = HubDevice.get();
    var body = JSON.stringify({ vid: d.vid, key: d.key, channel: channel(), events: batch });
    var url = base() + "/api/ua/collect";
    if (useBeacon && global.navigator.sendBeacon) {
      try {
        if (global.navigator.sendBeacon(url, new Blob([body], { type: "text/plain" }))) {
          return;
        }
      } catch (e) { /* rơi xuống fetch */ }
    }
    try {
      global.fetch(url, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, HubDevice.headers()),
        body: body, keepalive: true, credentials: "same-origin" }).catch(function () {
        queue = batch.concat(queue).slice(-QUEUE_MAX);
      });
    } catch (e) { /* trình duyệt quá cũ: bỏ lô */ }
    if (queue.length && !timer) timer = global.setTimeout(flush, FLUSH_MS);
  }

  function pageView() {
    var p = path();
    if (p === lastPath) return;
    if (lastPath) track("page_leave", { ms: Date.now() - pageStart, target: lastPath.slice(0, 300) });
    lastPath = p;
    pageStart = Date.now();
    track("page_view", { target: (global.document.title || "").slice(0, 120),
      value: (global.document.referrer || "").slice(0, 300) || undefined });
  }

  function onClick(ev) {
    var el = ev.target && ev.target.closest ? ev.target.closest("a,button,[role=button],input[type=submit],input[type=button],summary,label") : null;
    if (!el) return;
    var kind = el.tagName === "A" ? "link_click" : "click";
    var extra = { target: label(el) || el.id || el.tagName.toLowerCase() };
    if (kind === "link_click" && el.getAttribute("href")) extra.value = String(el.getAttribute("href")).slice(0, 300);
    track(kind, extra);
  }

  function onSubmit(ev) {
    var f = ev.target;
    if (!f || f.tagName !== "FORM") return;
    track("form_submit", { target: (f.getAttribute("aria-label") || f.id || f.getAttribute("action") || "form").slice(0, 120) });
  }

  function onChange(ev) {
    var el = ev.target;
    if (!el || el.tagName !== "SELECT") return;
    var opt = el.options && el.options[el.selectedIndex];
    track("select", { target: (el.getAttribute("aria-label") || el.name || el.id || "select").slice(0, 80),
      value: opt ? String(opt.text).slice(0, 120) : "" });
  }

  function init() {
    if (global.__uaStarted) return;
    global.__uaStarted = true;
    pageView();
    global.document.addEventListener("click", onClick, true);
    global.document.addEventListener("submit", onSubmit, true);
    global.document.addEventListener("change", onChange, true);
    global.addEventListener("error", function (e) {
      track("js_error", { target: String(e.message || "").slice(0, 200),
        value: String((e.filename || "") + ":" + (e.lineno || "")).slice(0, 300) });
    });
    // Ứng dụng đổi trang bằng AJAX (history.pushState) — mỗi lần đổi là một lượt xem trang.
    ["pushState", "replaceState"].forEach(function (name) {
      var orig = global.history[name];
      if (!orig) return;
      global.history[name] = function () {
        var r = orig.apply(this, arguments);
        global.setTimeout(pageView, 0);
        return r;
      };
    });
    global.addEventListener("popstate", function () { global.setTimeout(pageView, 0); });
    global.document.addEventListener("visibilitychange", function () {
      if (global.document.visibilityState === "hidden") {
        track("page_leave", { ms: Date.now() - pageStart, target: lastPath.slice(0, 300) });
        pageStart = Date.now();
        flush(true);
      }
    });
  }

  global.HubDevice = HubDevice;
  global.UA = { track: track, flush: flush, base: base, channel: channel };
  if (global.document.readyState === "loading") global.document.addEventListener("DOMContentLoaded", init);
  else init();
})(window);
