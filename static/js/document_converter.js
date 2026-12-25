(function () {
  "use strict";

  var form = document.getElementById("document-converter-form");
  if (!form || form.getAttribute("data-converter-bound") === "1") return;
  form.setAttribute("data-converter-bound", "1");

  /* Ô "Chiều chuyển đổi" (select2 do feature_select2.js sơn): chỉ bật/tắt hướng dẫn tương
     ứng. Máy chủ tự nhận diện định dạng theo nội dung File/Tập tin nên ô không có name — biểu mẫu
     gửi đúng những trường như trước. */
  var direction = document.getElementById("document-converter-direction");
  var hintWord = document.getElementById("converter-hint-word-pdf");
  function showDirectionHint() {
    var toWord = !direction || direction.value !== "word_pdf";
    if (hintWord) hintWord.hidden = toWord;
  }
  if (direction) {
    direction.addEventListener("change", showDirectionHint);
    showDirectionHint();
  }

  if (!window.fetch || !window.FormData || !window.URL ||
      typeof window.URL.createObjectURL !== "function") return;

  var fileInput = document.getElementById("document-converter-file");
  var submit = document.getElementById("document-converter-submit");
  var status = document.getElementById("document-converter-status");
  var csrfInput = form.querySelector('input[name="csrf_token"]');

  function showStatus(message, kind) {
    if (!status) return;
    status.hidden = false;
    status.className = "alert mt-3 mb-0 alert-" + kind;
    status.textContent = message;
  }

  function fileExtension(name) {
    var match = /\.([^.]+)$/.exec(name || "");
    return match ? match[1].toLowerCase() : "";
  }

  function directionLabel(value) {
    return value === "word_pdf" ? "Word sang PDF" : "PDF sang Word";
  }

  function expectedExtension(directionValue) {
    return directionValue === "word_pdf" ? "docx" : "pdf";
  }

  function showMismatchModal(message) {
    var modalEl = document.getElementById("document-converter-file-mismatch");
    var messageEl = document.getElementById("document-converter-file-mismatch-message");
    if (messageEl) messageEl.textContent = message;
    if (modalEl && window.bootstrap && window.bootstrap.Modal) {
      var instance = window.bootstrap.Modal.getOrCreateInstance(modalEl);
      instance.show();
    } else if (modalEl) {
      modalEl.classList.add("show");
      modalEl.style.display = "block";
      modalEl.removeAttribute("aria-hidden");
      var backdrop = document.createElement("div");
      backdrop.className = "modal-backdrop fade show";
      document.body.appendChild(backdrop);
      var closeButtons = modalEl.querySelectorAll("[data-bs-dismiss=\"modal\"]");
      for (var i = 0; i < closeButtons.length; i++) {
        closeButtons[i].addEventListener("click", function handler() {
          modalEl.classList.remove("show");
          modalEl.style.display = "none";
          modalEl.setAttribute("aria-hidden", "true");
          var bd = document.querySelector(".modal-backdrop");
          if (bd) bd.remove();
          closeButtons[i].removeEventListener("click", handler);
        });
      }
    } else {
      window.alert(message);
    }
  }

  function validateFileAgainstDirection() {
    if (!fileInput || !fileInput.files || !fileInput.files[0]) return true;
    if (!direction) return true;
    /* Chưa chọn chiều thì chưa có gì để đối chiếu — bảo "đang là PDF sang Word" là nói dối. */
    if (!direction.value) return true;
    var file = fileInput.files[0];
    var ext = fileExtension(file.name);
    var expected = expectedExtension(direction.value);
    if (ext === expected) return true;
    var message = "File/Tập tin bạn chọn là File/Tập tin " + (ext === "docx" ? "Word" : ext === "pdf" ? "PDF" : "." + ext)
      + " (." + ext + "). Chiều chuyển đổi đang là " + directionLabel(direction.value)
      + ", hãy chọn File/Tập tin " + (expected === "pdf" ? "PDF" : "Word .docx")
      + " hoặc đổi chiều chuyển đổi.";
    fileInput.value = "";
    showMismatchModal(message);
    return false;
  }

  if (fileInput) {
    fileInput.addEventListener("change", validateFileAgainstDirection);
    fileInput.addEventListener("change", function () {
      /* Tệp mới: bỏ mật khẩu của tệp trước, ẩn ô cho tới khi máy chủ báo tệp bị khoá. */
      var box = document.getElementById("document-converter-password-box");
      var pass = document.getElementById("document-converter-password");
      if (pass) pass.value = "";
      if (box) box.hidden = true;
    });
  }
  if (direction) {
    direction.addEventListener("change", validateFileAgainstDirection);
  }

  function fallbackName(original, pdf) {
    var base = String(original || "tai-lieu").split(/[\\/]/).pop() || "tai-lieu";
    base = base.replace(/\.[^.]+$/, "") || "tai-lieu";
    base = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "-");
    base = base.replace(/^\.+|\.+$/g, "").slice(0, 140) || "tai-lieu";
    return base + (pdf ? ".pdf" : ".docx");
  }

  function safeDownloadName(disposition, original, pdf) {
    var value = "";
    var encoded = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(disposition || "");
    var plain = /filename\s*=\s*"([^"]+)"/i.exec(disposition || "");
    if (encoded) {
      try {
        value = decodeURIComponent(encoded[1]);
      } catch (error) {
        value = "";
      }
    } else if (plain) {
      value = plain[1];
    }
    if (!value) return fallbackName(original, pdf);

    value = String(value)
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .split(/[\\/]/).pop()
      .replace(/[<>:"|?*]/g, "-")
      .replace(/^\.+|\.+$/g, "")
      .slice(0, 160);
    return value || fallbackName(original, pdf);
  }

  function downloadBlob(blob, filename) {
    var url = window.URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () {
      window.URL.revokeObjectURL(url);
    }, 1500);
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();

    var file = fileInput && fileInput.files && fileInput.files[0];
    if (!file) {
      showStatus("Hãy chọn một File/Tập tin PDF hoặc Word trước khi chuyển đổi.", "warning");
      return;
    }
    if (direction && !direction.value) {
      showStatus("Bạn hãy chọn chiều chuyển đổi: PDF sang Word hoặc Word sang PDF.", "warning");
      direction.focus();
      return;
    }

    /* Một lượt chuyển đổi là một lượt chờ máy AI trên máy: luồng PDF sang Word đọc từng
       trang quét, luồng Word sang PDF in bằng trình duyệt của máy chủ. Máy chủ tự nhận
       diện định dạng theo nội dung File/Tập tin nên client không biết trước đường nào —
       vì thế mọi lượt đều dùng đúng kiểu chờ của "Trợ giúp" (static/js/ai_wait.js) thay
       vì đổi chữ trên nút như trước. */
    /* Bản demo (GitHub Pages) không có máy chủ của hệ thống nên chẳng có gì chuyển đổi được,
       nhưng từ yêu cầu 15-12 trang tĩnh vẫn phải LOADING y hệt trong máy: cùng một lớp phủ tiến
       trình (static/js/ai_wait.js) và cùng đúng câu chữ, không phải một dòng thông báo vàng rồi thôi.
       `forceLabel` giữ câu "đang chuyển đổi" thay để cờ DEMO_AI_MESSAGE không ghi đè lên.
       Lớp phủ mở lại quyền bấm sau UNLOCK_MS và tự gỡ sau CLEAR_MS — không đặt hẹn giờ riêng ở đây.
       KHÔNG gửi File/Tập tin đi trên trang tĩnh: Pages sẽ trả 405, còn tài liệu của khách thì bị
       đẩy sang nơi lưu trữ trang web chỉ để bị từ chối. */
    var demoText = window.AIWait ? window.AIWait.demoText() : "";
    if (window.AIWait) {
      window.AIWait.show(window.AIWait.convertingText ? window.AIWait.convertingText() : "",
                         null, {forceLabel: true});
    }
    if (demoText) {
      showStatus(demoText, "info");
      return;
    }

    var headers = {};
    if (csrfInput && csrfInput.value) headers["X-CSRF-Token"] = csrfInput.value;
    if (submit) submit.disabled = true;
    form.setAttribute("aria-busy", "true");
    if (status) status.hidden = true;

    fetch(form.action, {
      method: "POST",
      body: new window.FormData(form),
      credentials: "same-origin",
      headers: headers
    }).then(function (response) {
      var contentType = response.headers.get("Content-Type") || "";
      if (contentType.toLowerCase().indexOf("application/json") !== -1) {
        return response.json().catch(function () {
          return null;
        }).then(function (payload) {
          var message = payload && payload.message;
          var code = payload && payload.error;
          if (code === "encrypted_pdf" || code === "wrong_password") {
            /* PDF khoá mật khẩu: hiện ô mật khẩu, lần bấm sau gửi kèm (FormData lấy cả ô này). */
            var box = document.getElementById("document-converter-password-box");
            var pass = document.getElementById("document-converter-password");
            if (box) box.hidden = false;
            if (pass) {
              if (code === "wrong_password") pass.value = "";
              window.setTimeout(function () { pass.focus(); }, 0);
            }
          }
          if (!message) {
            message = response.status === 413
              ? "File/Tập tin vượt quá giới hạn 12 MiB."
              : "Không thể chuyển đổi tài liệu. Vui lòng kiểm tra File/Tập tin và thử lại.";
          }
          throw new Error(message);
        });
      }
      if (!response.ok) {
        throw new Error("Máy chủ không thể tạo File/Tập tin kết quả. Vui lòng thử lại sau.");
      }
      var validPdf = contentType.toLowerCase().indexOf("application/pdf") !== -1;
      var validDocx = contentType.toLowerCase().indexOf("wordprocessingml") !== -1;
      if (!validPdf && !validDocx) {
        throw new Error("Máy chủ trả về định dạng kết quả không được hỗ trợ.");
      }
      return response.blob().then(function (blob) {
        var originalName = file.name;
        var pdf = validPdf;
        var filename = safeDownloadName(
          response.headers.get("Content-Disposition"), originalName, pdf
        );
        downloadBlob(blob, filename);
        showStatus("Đã tạo File/Tập tin " + filename + ".", "success");
      });
    }).catch(function (error) {
      if (window.AIWait) window.AIWait.hide();
      showStatus(
        error && error.message
          ? error.message
          : "Không thể kết nối máy chủ để chuyển đổi tài liệu.",
        "danger"
      );
    }).then(function () {
      /* Đường ra duy nhất của mọi lượt (thành công lẫn lỗi): gỡ lớp phủ để trang không
         bao giờ bị khoá treo. */
      if (window.AIWait) window.AIWait.hide();
      if (submit) {
        submit.disabled = false;
      }
      form.removeAttribute("aria-busy");
    });
  });
}());
