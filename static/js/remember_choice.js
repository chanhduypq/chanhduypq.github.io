/* Nhớ chọn lựa của người dùng trong các hộp thoại có bộ radio (yêu cầu 12-13).

   Vì sao lưu ở BỘ NHỚ TRÌNH DUYỆT chứ không xuống DB: hệ thống không có bảng sở thích nào cả
   (kiểm kê 12-13: chỉ `personal_chats.mode` ghi được chế độ hỏi cho MỘT cuộc, không phải cho
   MỘT người), mà "giọng đọc" hay "Giải thích kỹ hơn/Cho bài tập" là thói quen của máy đang dùng.
   Cùng kiểu cất với lịch sử chuyện trò của bản tĩnh (`sm_personal_chat.v1.`) nên ứng dụng trên
   máy và trang Pages chạy y hệt nhau — không có đường nào mà Pages nhớ còn localhost quên.

   Ba hộp thoại dùng chung một khuôn, khai báo ngay trong HTML chứ không đoán bằng id:
     data-remember-scope="ps-step"  → khoá cất
     data-remember-group="ps-step-action" → tên bộ radio
     phần tử [data-remember-box]    → ô "Nhớ chọn lựa này"
   Muốn thêm hộp thoại khác thì chỉ cần viết ba thứ đó vào template, tệp này không phải sửa.

   Luật của tệp: KHÔNG dựng DOM từ chuỗi (mọi ô đã có sẵn trong template, JS chỉ bật/tắt
   `checked`), và mọi giá trị đọc vào đều phải khớp `[A-Za-z0-9_-]{1,40}` trước khi tick — chữ
   đến từ localStorage có thể do người khác sửa tay trên máy dùng chung. */
(function () {
  "use strict";

  var PREFIX = "sm_choice.v1.";
  var SAFE = /^[A-Za-z0-9_-]{1,40}$/;

  function store() {
    try { return window.localStorage || null; } catch (e) { return null; }   // chế độ ẩn danh
  }

  function read(scope) {
    var s = store();
    if (!s || !scope) return "";
    var v;
    try { v = s.getItem(PREFIX + scope); } catch (e) { return ""; }
    v = String(v == null ? "" : v);
    return SAFE.test(v) ? v : "";
  }

  function write(scope, value) {
    var s = store();
    if (!s || !scope || !SAFE.test(String(value || ""))) return false;
    try { s.setItem(PREFIX + scope, String(value)); return true; } catch (e) { return false; }
  }

  function forget(scope) {
    var s = store();
    if (!s || !scope) return;
    try { s.removeItem(PREFIX + scope); } catch (e) { /* hết chỗ cất: coi như không nhớ */ }
  }

  function parts(root) {
    if (!root || !root.getAttribute) return null;
    var scope = root.getAttribute("data-remember-scope") || "";
    var group = root.getAttribute("data-remember-group") || "";
    var box = root.querySelector("[data-remember-box]");
    if (!scope || !group || !box) return null;
    return { scope: scope, group: group, box: box };
  }

  function inputs(p) {
    return [].slice.call(document.querySelectorAll(
      'input[name="' + p.group + '"]'));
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

  /** Gọi lúc MỞ hộp thoại: đã nhớ thì tick lại và để nguyên ô "Nhớ" được chọn. */
  function apply(root) {
    var p = parts(root);
    if (!p) return false;
    var saved = read(p.scope);
    if (!saved || !tick(p, saved)) {
      p.box.checked = false;
      return false;
    }
    p.box.checked = true;
    return true;
  }

  /** Gọi lúc người dùng XÁC NHẬN: tick ô "Nhớ" thì cất, bỏ tick thì xoá luôn ký ức cũ. */
  function save(root) {
    var p = parts(root);
    if (!p) return false;
    if (!p.box.checked) {
      forget(p.scope);
      return false;
    }
    var value = picked(p);
    return value ? write(p.scope, value) : false;
  }

  function labelOf(scope) {
    var v = read(scope);
    if (!v) return "";
    var hit = document.querySelector('input[name][value="' + v + '"]');
    var wrap = hit && hit.closest ? hit.closest(".form-check") : null;
    var lab = wrap ? wrap.querySelector(".form-check-label") : null;
    return lab ? String(lab.textContent || "").trim() : v;
  }

  window.RememberChoice = {
    apply: apply,
    save: save,
    get: read,
    set: write,
    forget: forget,
    labelOf: labelOf,
    KEY_PREFIX: PREFIX
  };
})();
