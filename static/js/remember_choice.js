/* Nhớ chọn lựa của người dùng trong các hộp thoại có bộ radio (yêu cầu 12-13, 17-12).

   Hai chỗ cất, một hành vi:
   * KHÁCH (chưa đăng nhập) — chỉ có `localStorage` của máy, như trước 17-12.
   * NGƯỜI ĐÃ ĐĂNG NHẬP — thêm một dòng trong bảng `user_preferences`, nên đổi máy hay xoá
     trình duyệt vẫn không bị hỏi lại. Template in giá trị đó xuống `data-remember-value` và
     đã ẨN sẵn ô "Nhớ" (`{% if dang_nho %} hidden`), nhờ vậy không có khoảnh khắc ô hiện ra rồi
     biến mất trước khi JS chạy; JS chỉ việc tick đúng radio.

   Ba hộp thoại dùng chung một khuôn, khai báo ngay trong HTML chứ không đoán bằng id:
     data-remember-scope="ps-step"        → khoá cất (localStorage + DB)
     data-remember-group="ps-step-action" → tên bộ radio
     phần tử [data-remember-box]          → ô "Nhớ chọn lựa này"
     phần tử [data-remember-row]          → hàng chứa ô Nhớ, JS bật/ẩn theo trạng thái
     data-remember-value="bai_tap"        → chọn lựa máy ĐÃ biết (từ DB)
     data-remember-endpoint="/api/nho-chon" → nơi báo cho server; rỗng = khách
   Muốn thêm hộp thoại khác thì viết ba thuộc tính đầu vào template, tệp này không phải sửa.

   Luật của tệp: KHÔNG dựng DOM từ chuỗi (mọi ô đã có sẵn trong template, JS chỉ bật/tắt
   `checked`/`hidden`), mọi giá trị đọc vào đều phải khớp `[A-Za-z0-9_-]{1,40}` trước khi tick —
   chữ đến từ localStorage có thể do người khác sửa tay trên máy dùng chung — và lượt gửi lên
   server chỉ là THÊM: hỏng thì máy vẫn nhớ, không được làm chết nút người dùng vừa bấm. */
(function () {
  "use strict";

  var PREFIX = "sm_choice.v1.";
  var SAFE = /^[A-Za-z0-9_-]{1,40}$/;

  function store() {
    try { return window.localStorage || null; } catch (e) { return null; }   // chế độ ẩn danh
  }

  function clean(value) {
    value = String(value == null ? "" : value);
    return SAFE.test(value) ? value : "";
  }

  function read(scope) {
    var s = store();
    if (!s || !scope) return "";
    var v;
    try { v = s.getItem(PREFIX + scope); } catch (e) { return ""; }
    return clean(v);
  }

  function write(scope, value) {
    var s = store();
    value = clean(value);
    if (!s || !scope || !value) return false;
    try { s.setItem(PREFIX + scope, value); return true; } catch (e) { return false; }
  }

  /** Báo cho mục "Cài đặt" ở góc tài khoản (remember_settings.js) hiện ra hoặc ẩn đi ngay. */
  function tell(scope, value) {
    if (typeof window.CustomEvent !== "function" || !document.dispatchEvent) return;
    document.dispatchEvent(new window.CustomEvent("remember:changed", { detail: { scope: scope, value: value } }));
  }

  function forget(scope) {
    var s = store();
    if (!s || !scope) return;
    try { s.removeItem(PREFIX + scope); } catch (e) { /* hết chỗ cất: coi như không nhớ */ }
  }

  /** Bỏ nhớ một hộp thoại NGAY trên trang: máy này quên, và báo tài khoản quên theo. */
  function drop(root) {
    var p = parts(root);
    if (!p) return;
    forget(p.scope);
    p.box.checked = false;
    root.setAttribute("data-remember-value", "");
    showRow(p, true);
    tell(p.scope, "");
    var url = root.getAttribute("data-remember-forget") || "";
    if (!url || typeof window.fetch !== "function") return;
    window.fetch(url, {
      method: "POST", credentials: "same-origin",
      headers: {"Content-Type": "application/x-www-form-urlencoded", "X-CSRF-Token": csrfToken()},
      body: "scope=" + encodeURIComponent(p.scope) + "&csrf_token=" + encodeURIComponent(csrfToken())
    }).catch(function () { /* mất mạng: máy này đã quên, tài khoản còn nhớ tới lần sau */ });
  }

  /* Trang "Sở thích" xoá trí nhớ trong tài khoản: trình duyệt này cũng phải quên theo, vì nó được hỏi trước. */
  function onForget(ev) {
    var form = ev.target;
    if (form && form.action && /\/so-thich\/doi$/.test(String(form.action).split("?")[0])) {
      write(form.querySelector('[name="scope"]').value, form.querySelector('[name="choice"]').value);
      return;
    }
    if (!form || !form.action || !/\/so-thich\/quen$/.test(String(form.action).split("?")[0])) return;
    var one = form.querySelector('[name="scope"]'), s = store();
    if (one && one.value) { forget(one.value); return; }          // trang Cài đặt
    if (!s) return;
    var keys = [];
    for (var i = 0; i < s.length; i++) if (String(s.key(i)).indexOf(PREFIX) === 0) keys.push(s.key(i));
    keys.forEach(function (k) { try { s.removeItem(k); } catch (e) { /* kệ */ } });
  }

  function roots() {
    return [].slice.call(document.querySelectorAll("[data-remember-scope]"));
  }

  function rootFor(scope) {
    var hit = roots().filter(function (r) {
      return (r.getAttribute("data-remember-scope") || "") === scope;
    })[0];
    return hit || null;
  }

  /** Giá trị ĐƯỢC NHỚ của một hộp thoại: máy này nhớ, hoặc tài khoản đã cất xuống DB. */
  function valueFor(scope) {
    var root = rootFor(scope), p = parts(root);
    return p ? saved(p) : read(scope);
  }

  function parts(root) {
    if (!root || !root.getAttribute) return null;
    var scope = root.getAttribute("data-remember-scope") || "";
    var group = root.getAttribute("data-remember-group") || "";
    var box = root.querySelector("[data-remember-box]");
    if (!scope || !group || !box) return null;
    return {
      scope: scope, group: group, box: box,
      row: root.querySelector("[data-remember-row]"),
      value: clean(root.getAttribute("data-remember-value")),
      endpoint: root.getAttribute("data-remember-endpoint") || ""
    };
  }

  /** Đã đăng nhập thì tài khoản nói trước: đổi ở máy khác rồi mà máy này còn giữ chọn lựa cũ là làm sai ý. */
  function saved(p) {
    return (p.endpoint && p.value) || read(p.scope) || p.value;
  }

  function inputs(p) {
    return [].slice.call(document.querySelectorAll('input[name="' + p.group + '"]'));
  }

  function picked(p) {
    var hit = inputs(p).filter(function (i) { return i.checked; })[0];
    return hit ? String(hit.value) : "";
  }

  function tick(p, value) {
    var found = false;
    inputs(p).forEach(function (i) {
      var hit = i.value === value;
      i.checked = hit;
      found = found || hit;
    });
    return found;
  }

  /** Hàng "Nhớ..." chỉ hiện khi chưa biết chọn lựa — đúng yêu cầu 17-12: bấm một lần là thôi hỏi. */
  function showRow(p, seen) {
    if (p.row) p.row.hidden = !seen;
  }

  /** Gọi lúc trang tải và lúc MỞ hộp thoại: đã nhớ thì tick lại và ẨN ô "Nhớ". */
  function apply(root) {
    var p = parts(root);
    if (!p) return false;
    var value = saved(p);
    if (!value || !tick(p, value)) {
      p.box.checked = false;
      showRow(p, true);
      return false;
    }
    p.box.checked = true;
    showRow(p, false);
    return true;
  }

  function csrfToken() {
    var node = document.querySelector('meta[name="csrf-token"]');
    return node ? (node.getAttribute("content") || "") : "";
  }

  /* Báo server cất chọn lựa. Dùng `window.AJAX` nếu trang đã nạp ajax.js (nó tự đính
     X-CSRF-Token và X-Requested-With); không có thì fetch thô kèm token đọc từ <meta>.
     Trang tĩnh trên Pages không có route này: fetch fail, Promise resolve(false), máy vẫn nhớ. */
  function send(endpoint, scope, value) {
    var payload = {scope: scope, choice: value};
    try {
      if (window.AJAX && typeof window.AJAX.postJSON === "function") {
        return window.AJAX.postJSON(endpoint, payload).then(function (r) {
          return !!(r && r.ok);
        }, function () { return false; });
      }
      if (typeof window.fetch !== "function") return Promise.resolve(false);
      var headers = {"Content-Type": "application/json"};
      var token = csrfToken();
      if (token) headers["X-CSRF-Token"] = token;
      return window.fetch(endpoint, {
        method: "POST", credentials: "same-origin", headers: headers,
        body: JSON.stringify(payload)
      }).then(function (res) { return !!(res && res.ok); }, function () { return false; });
    } catch (e) {
      return Promise.resolve(false);
    }
  }

  /** Gọi lúc người dùng XÁC NHẬN: tick ô "Nhớ" thì cất, bỏ tick thì xoá luôn ký ức cũ. */
  function save(root) {
    var p = parts(root);
    if (!p) return false;
    if (!p.box.checked) {
      forget(p.scope);
      tell(p.scope, "");
      return false;
    }
    var value = picked(p);
    if (!value) return false;
    var ok = write(p.scope, value);
    if (p.endpoint) {
      // Đánh dấu máy chủ đã biết NGAY trong HTML: lần mở sau ô Nhớ vẫn ẩn kể cả khi mất localStorage.
      root.setAttribute("data-remember-value", value);
      send(p.endpoint, p.scope, value);
      ok = true;
    }
    if (ok) tell(p.scope, value);
    return ok;
  }

  function labelOf(scope) {
    var v = valueFor(scope);
    if (!v) return "";
    var hit = document.querySelector('input[name][value="' + v + '"]');
    var wrap = hit && hit.closest ? hit.closest(".form-check") : null;
    var lab = wrap ? wrap.querySelector(".form-check-label") : null;
    return lab ? String(lab.textContent || "").trim() : v;
  }

  /** Áp cho mọi hộp thoại khai báo trên trang — chạy ngay khi nạp để không loé ô "Nhớ". */
  function refreshAll() {
    roots().forEach(function (root) { apply(root); });
  }

  window.RememberChoice = {
    apply: apply,
    save: save,
    get: read,
    set: write,
    forget: forget,
    drop: drop,
    labelOf: labelOf,
    known: valueFor,
    refreshAll: refreshAll,
    KEY_PREFIX: PREFIX
  };

  if (document.addEventListener) {
    document.addEventListener("submit", onForget);
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", refreshAll);
    } else {
      refreshAll();
    }
  } else {
    refreshAll();
  }
})();
