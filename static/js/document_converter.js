(function () {
  "use strict";

  var form = document.getElementById("document-converter-form");
  if (!form || form.getAttribute("data-converter-bound") === "1") return;
  form.setAttribute("data-converter-bound", "1");

  function byId(name) { return document.getElementById("document-converter-" + name); }

  /* Ô "Chiều chuyển đổi" (select2 do feature_select2.js sơn): bật/tắt hướng dẫn tương ứng. Máy chủ tự
     nhận diện định dạng theo nội dung File/Tập tin nên ô không có name. */
  var direction = byId("direction");
  var hintWord = document.getElementById("converter-hint-word-pdf");
  var hintPdf = document.getElementById("converter-hint-pdf-word");
  function showDirectionHint() {
    var value = direction ? direction.value : "";
    if (hintWord) hintWord.hidden = value !== "word_pdf";
    if (hintPdf) hintPdf.hidden = value !== "pdf_word";
  }
  if (direction) {
    direction.addEventListener("change", showDirectionHint);
    showDirectionHint();
  }

  if (!window.fetch || !window.FormData || !window.URL || !window.Promise ||
      typeof window.URL.createObjectURL !== "function") return;

  var fileInput = byId("file");
  var submit = byId("submit");
  var status = byId("status");
  var passBox = byId("password-box");
  var pass = byId("password");
  var passShow = byId("password-show");
  var csrfInput = form.querySelector('input[name="csrf_token"]');
  var MAX_BYTES = Number(form.getAttribute("data-max-bytes")) || 12582912;
  var MAX_MB = form.getAttribute("data-max-mb") || "12";

  var run = null;            // lượt đang chạy: {cancelled, job, abort}
  var doneFile = null;       // tệp vừa chuyển xong
  var lastUrl = "";          // địa chỉ kết quả còn giữ cho nút "Tải lại"
  var pageTitle = "";

  /* ------------------------------------------------------------------ khung kết quả */
  function showStatus(message, kind, extra) {
    if (!status) return;
    status.hidden = false;
    status.className = "alert mt-3 mb-0 alert-" + kind;
    status.textContent = message;
    (extra || []).forEach(function (node) { status.appendChild(node); });
    try { status.focus({preventScroll: true}); } catch (error) { status.focus(); }
    if (status.scrollIntoView) status.scrollIntoView({block: "nearest"});
  }

  /* Vừa đăng nhập ngay trên trang: lời nhắc đăng nhập/tải lại trang không còn đúng, tệp và chiều chuyển vẫn nguyên. */
  document.addEventListener("auth:signed-in", function () {
    if (status && !status.hidden && !run) showStatus("Bạn đã đăng nhập. Hãy bấm Chuyển đổi và tải về lần nữa.", "success");
  });

  function clearStatus() {
    if (status) { status.hidden = true; status.textContent = ""; }
    if (lastUrl) { window.URL.revokeObjectURL(lastUrl); lastUrl = ""; }
  }

  function button(label, action) {
    var node = document.createElement("button");
    node.type = "button";
    node.className = "btn btn-sm btn-dark";
    node.textContent = label;
    node.addEventListener("click", action);
    return node;
  }

  function clearPassword() {
    if (pass) { pass.value = ""; pass.type = "password"; }
    if (passShow) { passShow.textContent = "Hiện"; passShow.setAttribute("aria-pressed", "false"); }
  }

  function hidePassword() {
    clearPassword();
    if (passBox) passBox.hidden = true;
  }

  if (passShow && pass) {
    passShow.addEventListener("click", function () {
      var open = pass.type === "password";
      pass.type = open ? "text" : "password";
      passShow.textContent = open ? "Ẩn" : "Hiện";
      passShow.setAttribute("aria-pressed", open ? "true" : "false");
      pass.focus();
    });
  }

  /* ------------------------------------------------------------------ chọn tệp */
  function currentFile() {
    return fileInput && fileInput.files && fileInput.files[0] || null;
  }

  function refreshLabel() {
    if (fileInput && typeof window.filePickLabel === "function") window.filePickLabel(fileInput);
  }

  function dropFile() {
    if (fileInput) fileInput.value = "";
    refreshLabel();
    hidePassword();
  }

  var KINDS = {pdf: "pdf", jpg: "anh", jpeg: "anh", png: "anh", docx: "word", docm: "word", dotx: "word"};
  var SAVE_AS = " Hãy mở tệp bằng Word (hoặc LibreOffice), chọn Lưu thành (Save As), kiểu “Word Document (.docx)”, " +
    "rồi chọn lại tệp mới.";
  var REFUSED = {
    doc: "Đây là tài liệu Word đời cũ (.doc)." + SAVE_AS,
    rtf: "Trang chưa đọc được tệp .rtf." + SAVE_AS,
    odt: "Trang chưa đọc được tệp .odt." + SAVE_AS,
    xls: "Đây là bảng tính Excel. Trang chỉ chuyển PDF và Word; bạn in bảng tính ra PDF từ Excel nhé.",
    xlsx: "Đây là bảng tính Excel. Trang chỉ chuyển PDF và Word; bạn in bảng tính ra PDF từ Excel nhé.",
    ppt: "Đây là bài trình chiếu PowerPoint. Trang chỉ chuyển PDF và Word.",
    pptx: "Đây là bài trình chiếu PowerPoint. Trang chỉ chuyển PDF và Word.",
    heic: "Ảnh .heic của iPhone chưa đọc được. Hãy gửi ảnh dạng JPG hoặc PNG.",
    zip: "Đây là tệp nén. Hãy giải nén rồi chọn từng tệp PDF hoặc Word bên trong."
  };

  function fileExtension(name) {
    var match = /\.([^.\s]{1,5})$/.exec(name || "");
    return match ? match[1].toLowerCase() : "";
  }

  /* Tệp mất đuôi (tải từ Zalo) hoặc đuôi lạ: xem vài byte đầu để biết là gì. */
  function sniff(file) {
    return new Promise(function (resolve) {
      var reader = new window.FileReader();
      reader.onerror = function () { resolve(""); };
      reader.onload = function () {
        var head = String(reader.result || "");
        if (head.indexOf("%PDF-") >= 0) resolve("pdf");
        else if (head.slice(0, 2) === "PK") resolve("word");
        else if (head.slice(0, 3) === "\u00ff\u00d8\u00ff" || head.slice(1, 4) === "PNG") resolve("anh");
        else resolve("");
      };
      reader.readAsBinaryString(file.slice(0, 1024));
    });
  }

  function wanted(kind) { return kind === "word" ? "word_pdf" : "pdf_word"; }

  function setDirection(value) {
    if (!direction || direction.value === value) return;
    direction.value = value;
    direction.setAttribute("data-auto", "1");
    direction.dispatchEvent(new window.Event("change", {bubbles: true}));
    direction.removeAttribute("data-auto");
    if (window.jQuery && window.jQuery(direction).data && window.jQuery(direction).data("select2")) {
      window.jQuery(direction).trigger("change.select2");
    }
  }

  function closeModal(modalEl) {
    modalEl.classList.remove("show");
    modalEl.style.display = "none";
    modalEl.setAttribute("aria-hidden", "true");
    var shade = document.querySelector(".modal-backdrop");
    if (shade) shade.remove();
  }

  function showMismatchModal(message, value) {
    var modalEl = byId("file-mismatch");
    var messageEl = byId("file-mismatch-message");
    var swap = byId("file-mismatch-swap");
    if (messageEl) messageEl.textContent = message;
    if (swap) {
      swap.onclick = function () { setDirection(value); };
    }
    if (!modalEl) { window.alert(message); return; }
    if (!modalEl.getAttribute("data-focus-bound")) {
      modalEl.setAttribute("data-focus-bound", "1");
      modalEl.addEventListener("hidden.bs.modal", function () { if (fileInput) fileInput.focus(); });
    }
    if (window.bootstrap && window.bootstrap.Modal) {
      window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
      return;
    }
    modalEl.classList.add("show");
    modalEl.style.display = "block";
    modalEl.removeAttribute("aria-hidden");
    var shade = document.createElement("div");
    shade.className = "modal-backdrop fade show";
    document.body.appendChild(shade);
    Array.prototype.forEach.call(modalEl.querySelectorAll('[data-bs-dismiss="modal"]'), function (node) {
      node.onclick = function () {
        if (node === swap) setDirection(value);
        closeModal(modalEl);
        if (fileInput) fileInput.focus();
      };
    });
  }

  /* Tệp và chiều có khớp không. Lệch thì GIỮ tệp, hỏi có đổi chiều giúp không. */
  function matches(kind) {
    if (!direction || !kind) return true;
    if (!direction.value) { setDirection(wanted(kind)); return true; }
    if (direction.value === wanted(kind)) return true;
    showMismatchModal("Tệp bạn chọn là " + (kind === "word" ? "Word" : kind === "pdf" ? "PDF" : "ảnh") +
      ", còn chiều đang chọn là " + (direction.value === "word_pdf" ? "Word sang PDF" : "PDF sang Word") +
      ". Bạn muốn đổi chiều không?", wanted(kind));
    return false;
  }

  function sizeText(bytes) {
    return (bytes / 1048576).toFixed(1).replace(".", ",") + " MB";
  }

  function checkFile() {
    var file = currentFile();
    if (!file) return Promise.resolve(true);
    if (file.size > MAX_BYTES) {
      showStatus("Tệp nặng " + sizeText(file.size) + ", trang chỉ nhận tối đa " + MAX_MB + " MB. Hãy tách tệp " +
        "thành vài phần hoặc giảm dung lượng ảnh rồi chọn lại.", "warning");
      dropFile();
      return Promise.resolve(false);
    }
    var ext = fileExtension(file.name);
    if (REFUSED[ext]) {
      showStatus(REFUSED[ext], "warning");
      dropFile();
      return Promise.resolve(false);
    }
    if (KINDS[ext]) return Promise.resolve(matches(KINDS[ext]));
    return sniff(file).then(function (kind) {
      if (kind) return matches(kind);
      showStatus("Trang chỉ nhận PDF, Word (.docx) và ảnh JPG, PNG. Tệp này không phải loại nào trong số đó.",
        "warning");
      dropFile();
      return false;
    });
  }

  function newFile() {
    clearStatus();
    hidePassword();
    doneFile = null;
    checkFile();
  }

  if (fileInput) {
    /* Có JavaScript thì tự nói bằng khung kết quả, không dùng bong bóng "Please select a file". */
    form.setAttribute("novalidate", "");
    fileInput.addEventListener("change", newFile);
  }
  if (direction) {
    direction.addEventListener("change", function () {
      if (direction.getAttribute("data-auto") === "1") return;
      if (doneFile && doneFile === currentFile()) {      // tệp đã chuyển xong: chờ chọn tệp mới
        clearStatus();
        dropFile();
        return;
      }
      hidePassword();
      checkFile();
    });
  }

  /* Kéo thả và dán tệp. */
  function takeFiles(list) {
    if (run || !fileInput || !list || !list.length) return;
    try {
      var box = new window.DataTransfer();
      box.items.add(list[0]);
      fileInput.files = box.files;
    } catch (error) { return; }
    refreshLabel();
    newFile();
    if (list.length > 1) {
      showStatus("Mỗi lượt chuyển một tệp. Trang đã lấy tệp đầu tiên: " + list[0].name + ".", "info");
    }
  }
  var drop = byId("drop");
  var zone = form.closest ? form.closest("section") || form : form;
  function hasFiles(event) {
    var types = event.dataTransfer && event.dataTransfer.types;
    return !!types && Array.prototype.indexOf.call(types, "Files") >= 0;
  }
  ["dragenter", "dragover"].forEach(function (name) {
    zone.addEventListener(name, function (event) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (drop) drop.classList.add("is-over");
    });
  });
  zone.addEventListener("dragleave", function (event) {
    if (drop && !zone.contains(event.relatedTarget)) drop.classList.remove("is-over");
  });
  zone.addEventListener("drop", function (event) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    if (drop) drop.classList.remove("is-over");
    takeFiles(event.dataTransfer.files);
  });
  function onPaste(event) {
    if (!document.body.contains(form)) { document.removeEventListener("paste", onPaste); return; }
    var files = event.clipboardData && event.clipboardData.files;
    if (files && files.length) { event.preventDefault(); takeFiles(files); }
  }
  document.addEventListener("paste", onPaste);

  /* Quay lại trang bằng nút Back: trình duyệt giữ tệp nhưng dựng lại chữ trên trang. */
  function restored() { refreshLabel(); showDirectionHint(); }
  window.addEventListener("pageshow", function () { window.setTimeout(restored, 0); });
  window.setTimeout(restored, 0);

  /* ------------------------------------------------------------------ tải kết quả */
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
    var plain = /filename\s*=\s*(?:"([^"]+)"|([^;\s]+))/i.exec(disposition || "");
    if (encoded) {
      try { value = decodeURIComponent(encoded[1]); } catch (error) { value = ""; }
    } else if (plain) {
      value = plain[1] || plain[2];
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

  function saveAs(url, filename) {
    var link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  function insideApp() {
    return /FBAN|FBAV|FB_IAB|Instagram|Zalo|Line\//i.test(window.navigator.userAgent || "");
  }

  function finish(response, file, info) {
    var type = (response.headers.get("Content-Type") || "").toLowerCase();
    var pdf = type.indexOf("application/pdf") !== -1;
    if (!response.ok || (!pdf && type.indexOf("wordprocessingml") === -1)) return refuse(response);
    return response.blob().then(function (blob) {
      var filename = info && info.filename ||
        safeDownloadName(response.headers.get("Content-Disposition"), file.name, pdf);
      if (lastUrl) window.URL.revokeObjectURL(lastUrl);
      var url = lastUrl = window.URL.createObjectURL(blob);
      saveAs(url, filename);
      clearPassword();
      doneFile = file;
      var extra = [];
      var notes = (info && info.notices || []).slice();
      if (direction && direction.value && direction.value !== (pdf ? "word_pdf" : "pdf_word")) {
        notes.unshift("Bên trong tệp này là " + (pdf ? "Word" : "PDF") + " dù tên ghi khác, nên kết quả là " +
          (pdf ? "PDF" : "Word") + ".");
      }
      if (insideApp()) {
        notes.push("Nếu không thấy tệp, hãy mở trang này bằng Chrome hoặc Safari rồi chuyển lại: trình duyệt " +
          "trong Zalo, Facebook thường chặn tải tệp.");
      }
      if (notes.length) {
        var list = document.createElement("ul");
        notes.forEach(function (text) {
          var row = document.createElement("li");
          row.textContent = text;
          list.appendChild(row);
        });
        extra.push(list);
      }
      extra.push(document.createElement("br"));
      extra.push(button("Tải lại kết quả", function () { saveAs(url, filename); }));
      showStatus("Đã tạo " + filename + ". Tệp nằm trong thư mục Tải xuống (Downloads) của máy.", "success", extra);
      if (document.hidden) {
        pageTitle = pageTitle || document.title;
        document.title = "✓ Đã chuyển xong – " + pageTitle;
      }
    });
  }

  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && pageTitle) { document.title = pageTitle; pageTitle = ""; }
  });

  /* ------------------------------------------------------------------ lỗi nói bằng tiếng Việt */
  function Problem(message, code) {
    this.message = message;
    this.code = code || "";
  }

  function onWeb() {
    return !!(window.AppBridge && window.AppBridge.on && window.AppBridge.on());
  }

  var NO_NET = "Không kết nối được tới máy chuyển tài liệu. Hãy kiểm tra mạng rồi bấm chuyển đổi lại.";

  function refuse(response) {
    var type = (response.headers.get("Content-Type") || "").toLowerCase();
    var read = type.indexOf("json") !== -1 ? response.json().catch(function () { return null; })
                                           : Promise.resolve(null);
    return read.then(function (payload) {
      var code = payload && payload.error || "";
      var message = payload && payload.message || "";
      if (response.status === 401 || code === "login_required" || /\/login/.test(response.url || "")) {
        throw new Problem("Bạn hãy đăng nhập để chuyển đổi tài liệu.", "login_required");
      }
      if (response.status === 413) {
        throw new Problem(code === "file_too_large" && message ? message :
          "Tệp nặng quá, trang chỉ nhận tối đa " + MAX_MB + " MB.", code);
      }
      if (response.status === 429) {
        throw new Problem("Bạn chuyển nhanh quá. Chờ khoảng một phút rồi bấm lại nhé.", code);
      }
      if (response.status === 524 || response.status === 504 && !code) {
        throw new Problem("Tệp này mất nhiều thời gian nên kết nối bị ngắt giữa chừng. Hãy tách tệp thành vài " +
          "phần rồi chuyển từng phần.", code);
      }
      if (onWeb() && [502, 503, 530].indexOf(response.status) >= 0 && code !== "busy") {
        throw new Problem("Máy chuyển tài liệu của hệ thống đang tắt hoặc mất kết nối. Bạn thử lại sau nhé.", code);
      }
      throw new Problem(message || "Không chuyển được tài liệu này. Hãy thử lại; nếu vẫn lỗi, mở tệp bằng phần " +
        "mềm gốc và lưu lại rồi chọn tệp mới.", code);
    });
  }

  function showProblem(problem) {
    var code = problem && problem.code;
    var extra = [];
    if (code === "encrypted_pdf" || code === "wrong_password") {
      /* PDF khoá mật khẩu: hiện ô mật khẩu, lần bấm sau gửi kèm. */
      if (passBox) passBox.hidden = false;
      if (pass && code === "wrong_password") pass.select();
    }
    if (code === "csrf_invalid") {
      extra = [document.createElement("br"), button("Tải lại trang", function () { window.location.reload(); })];
    }
    if (code === "login_required") {
      extra = [document.createElement("br"), button("Đăng nhập", function () {
        if (window.authModalOpen) window.authModalOpen("/login", "Đăng nhập");
        else window.location.href = "/login";
      })];
    }
    showStatus(problem instanceof Problem ? problem.message : NO_NET, "danger", extra);
    if ((code === "encrypted_pdf" || code === "wrong_password") && pass) pass.focus();
  }

  /* ------------------------------------------------------------------ một lượt chuyển */
  function waiting(text) {
    if (window.AIWait) window.AIWait.setText(text);
  }

  function pause(ms) {
    return new Promise(function (resolve) { window.setTimeout(resolve, ms); });
  }

  function jobUrl(turn, tail) {
    return form.action.replace(/\.html$/, "") + "/job/" + encodeURIComponent(turn.job) + (tail || "");
  }

  function ask(turn, url) {
    return window.fetch(url, {credentials: "same-origin", signal: turn.signal});
  }

  function progressText(state, seconds) {
    var spent = " (đã " + seconds + " giây)";
    if (state.state === "waiting") {
      return "Đang chờ tới lượt" + (state.ahead ? ", còn " + state.ahead + " lượt trước bạn" : "") + spent;
    }
    var step = state.step || "Hệ thống đang chuyển đổi";
    if (state.total > 1) step += " " + state.at + "/" + state.total;
    return step + "…" + spent;
  }

  /* Hỏi tiến độ mỗi vài giây tới khi xong. Rớt mạng thoáng qua thì hỏi tiếp, không bỏ lượt. */
  function follow(turn, file) {
    var began = Date.now(), lostSince = 0;
    function step() {
      if (turn.cancelled) return Promise.resolve();
      var spent = Math.round((Date.now() - began) / 1000);
      return ask(turn, jobUrl(turn)).then(function (response) {
        if ([502, 503, 504, 524, 530, 429].indexOf(response.status) >= 0) throw new TypeError("tam mat");
        if (!response.ok || /\/login(?:[?#]|$)/.test(response.url || "")) return refuse(response);
        return response.json().then(function (state) {
          lostSince = 0;
          if (state.state === "done") {
            waiting("Đang tải tệp về máy…");
            return ask(turn, jobUrl(turn, "/file")).then(function (got) { return finish(got, file, state); });
          }
          waiting(progressText(state, spent));
          return pause(spent < 8 ? 700 : 2500).then(step);
        });
      }).catch(function (error) {
        if (error instanceof Problem || turn.cancelled) throw error;
        lostSince = lostSince || Date.now();
        if (Date.now() - lostSince > 60000) throw error;
        waiting("Mạng chập chờn, đang nối lại…");
        return pause(3000).then(step);
      });
    }
    return step();
  }

  /* Tệp vừa sửa hoặc đã rút USB: trình duyệt không đọc được nữa và chỉ báo như mất mạng. */
  function stillThere(file) {
    return new Promise(function (resolve) {
      var reader = new window.FileReader();
      reader.onload = function () { resolve(true); };
      reader.onerror = function () { resolve(false); };
      reader.readAsArrayBuffer(file.slice(0, 64));
    });
  }

  function stopRun(turn) {
    if (!turn || turn.cancelled) return;
    turn.cancelled = true;
    if (turn.job) {
      window.fetch(jobUrl(turn, "/huy"), {credentials: "same-origin", keepalive: true}).catch(function () {});
    }
    if (turn.abort) turn.abort();
  }

  function lockKeys(event) {
    if (!run) return;
    var cancel = document.querySelector(".ca-loading-cancel");
    if (event.key === "Escape") { if (cancel) cancel.click(); return; }
    if (cancel && cancel.contains(event.target)) {
      if (event.key === "Tab") event.preventDefault();
      return;
    }
    if (event.key === "Tab" || event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (cancel) cancel.focus();
    }
  }

  function askLeave(event) {
    if (!run) return;
    event.preventDefault();
    event.returnValue = "";
  }

  function begin(turn) {
    run = turn;
    if (submit) submit.disabled = true;
    form.setAttribute("aria-busy", "true");
    document.addEventListener("keydown", lockKeys, true);
    window.addEventListener("beforeunload", askLeave);
  }

  function end() {
    run = null;
    document.removeEventListener("keydown", lockKeys, true);
    window.removeEventListener("beforeunload", askLeave);
    /* Đường ra duy nhất của mọi lượt (xong, lỗi, huỷ): gỡ lớp phủ để trang không bao giờ bị khoá treo. */
    if (window.AIWait) window.AIWait.hide();
    if (submit) submit.disabled = false;
    form.removeAttribute("aria-busy");
  }

  function send(turn, file) {
    var headers = {};
    if (csrfInput && csrfInput.value) headers["X-CSRF-Token"] = csrfInput.value;
    var body = new window.FormData(form);
    body.append("nen", "1");                       // chạy nền: nhận mã lượt rồi hỏi tiến độ
    waiting("Đang gửi tệp" + (file.size > 1048576 ? " " + sizeText(file.size) : "") + "…");
    return window.fetch(form.action, {
      method: "POST", body: body, credentials: "same-origin", headers: headers, signal: turn.signal
    }).then(function (response) {
      var type = (response.headers.get("Content-Type") || "").toLowerCase();
      if (response.status === 202 && type.indexOf("json") !== -1) {
        return response.json().then(function (payload) {
          turn.job = payload.job;
          if (turn.cancelled) { turn.cancelled = false; stopRun(turn); return undefined; }
          return follow(turn, file);
        });
      }
      return finish(response, file, null);
    });
  }

  function convert(file) {
    /* `forceLabel` giữ câu "đang chuyển đổi" thay để cờ DEMO_AI_MESSAGE của trang tĩnh không ghi đè.
       KHÔNG gửi File/Tập tin đi trên trang tĩnh chưa có cầu nối: Pages sẽ trả 405, còn tài liệu của khách
       thì bị đẩy sang nơi lưu trữ trang web chỉ để bị từ chối. */
    var turn = {cancelled: false, job: "", abort: null, signal: undefined};
    if (window.AbortController) {
      var stop = new window.AbortController();
      turn.signal = stop.signal;
      turn.abort = function () { stop.abort(); };
    }
    var demoText = window.AIWait ? window.AIWait.demoText() : "";
    if (window.AIWait) {
      window.AIWait.show(window.AIWait.convertingText ? window.AIWait.convertingText() : "",
                         function () { stopRun(turn); }, {forceLabel: true});
    }
    if (demoText) {
      showStatus(demoText, "info");
      return;
    }
    clearStatus();
    begin(turn);
    stillThere(file).then(function (ok) {
      if (ok) return send(turn, file);
      dropFile();
      throw new Problem("Không đọc được tệp nữa: tệp vừa được sửa, đổi chỗ hoặc USB đã rút ra. Hãy chọn lại tệp.");
    }).catch(function (error) {
      if (!turn.cancelled) return error;
      return undefined;
    }).then(function (error) {
      end();
      if (turn.cancelled) showStatus("Đã huỷ lượt chuyển.", "info");
      else if (error) showProblem(error);
    });
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    if (run) return;
    var file = currentFile();
    if (!file) {
      showStatus("Hãy chọn một tệp PDF, Word hoặc ảnh trước khi chuyển đổi.", "warning");
      return;
    }
    if (onWeb() && window.AppBridge.session && !window.AppBridge.session()) {
      showProblem(new Problem("Bạn hãy đăng nhập để chuyển đổi tài liệu.", "login_required"));
      if (window.authModalOpen) window.authModalOpen("/login", "Đăng nhập");
      return;
    }
    checkFile().then(function (ok) { if (ok) convert(file); });
  });
}());
