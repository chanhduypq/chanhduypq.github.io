(function () {
  "use strict";

  var message = document.getElementById("tree-message");
  var status = document.getElementById("tree-run-status");

  function show(text, kind) {
    if (!message) return;
    message.hidden = false;
    message.className = "alert small alert-" + kind;
    message.textContent = text;
  }

  function post(form) {
    var button = form.querySelector("button[type=submit]");
    var label = button ? button.textContent : "";
    if (button) {
      button.disabled = true;
      button.textContent = "Đang xử lý…";
    }
    var action = form.getAttribute("data-tree-action");
    show(action === "review"
      ? "Reviewer đang đọc từng nhánh và sửa nhánh lỗi — có thể mất vài phút…"
      : "Đang gửi yêu cầu…", "info");
    // input name="action" che mất thuộc tính form.action của DOM — phải đọc attribute.
    return window.fetch(form.getAttribute("action"), {
      method: "POST",
      body: new window.FormData(form),
      credentials: "same-origin",
      headers: {
        "X-AJAX": "1",
        "X-CSRF-Token": (form.querySelector('input[name="csrf_token"]') || {}).value || ""
      }
    }).then(function (response) {
      return response.json().catch(function () { return null; }).then(function (payload) {
        if (!response.ok || !payload || payload.ok === false) {
          throw new Error((payload && payload.message) || "Máy chủ từ chối yêu cầu (HTTP " + response.status + ").");
        }
        return payload;
      });
    }).then(function (payload) {
      if (action === "validate") {
        var errors = payload.errors || [];
        show(errors.length
          ? "Còn " + errors.length + " lỗi cấu trúc: " + errors.map(function (e) { return e.code; }).join(", ")
          : "Cấu trúc cây hợp lệ: không còn lỗi.", errors.length ? "warning" : "success");
        return null;
      }
      if (action === "review") {
        show("Reviewer xong: " + (payload.reviewed || 0) + " nhánh đọc, " +
             (payload.repairs || 0) + " lượt sửa, còn " +
             ((payload.errors || []).length) + " lỗi.", "success");
        return null;
      }
      // reload giữ nguyên run_id cũ trên URL (lượt đã xóa) — đi tới URL chuẩn của lượt mới.
      var grade = (form.querySelector('input[name="grade"]') || {}).value || "";
      var target = form.getAttribute("action") + "?grade=" + grade;
      if (payload && payload.run_id) target += "&run_id=" + payload.run_id;
      window.location.href = target;
      return null;
    }).catch(function (error) {
      show(error && error.message ? error.message : "Không kết nối được máy chủ.", "danger");
      return null;
    }).then(function () {
      if (button) {
        button.disabled = false;
        button.textContent = label;
      }
    });
  }

  Array.prototype.forEach.call(document.querySelectorAll("form[data-tree-action]"), function (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      post(form);
    });
  });

  if (status && status.getAttribute("data-status") === "running") {
    var runId = (document.querySelector('form[data-tree-action="validate"] input[name="run_id"]') || {}).value;
    if (runId) {
      window.setTimeout(function poll() {
        window.fetch("/admin_study_tree/run/" + runId, { credentials: "same-origin" })
          .then(function (response) { return response.json(); })
          .then(function (payload) {
            if (payload && payload.run) {
              var shown = document.querySelectorAll(".tree-name").length;
              // node commit dần trong lúc chạy — đếm lệch thì tải lại để thấy nhánh mới.
              if (payload.run.status !== "running"
                  || (payload.nodes || []).length !== shown) {
                window.location.reload();
                return;
              }
            }
            window.setTimeout(poll, 4000);
          })
          .catch(function () { window.setTimeout(poll, 8000); });
      }, 4000);
    }
  }
}());