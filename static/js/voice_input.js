/* Nút micro của ô "Hỏi đáp Toán" (26-12): nói câu hỏi → chữ hiện vào ô gõ nhanh.
 *
 * Hai lối, chọn tự động:
 *  1. Trình duyệt có nhận dạng giọng nói sẵn (Chrome, Edge: SpeechRecognition) → dùng nó, chữ
 *     hiện dần ngay khi đang nói. Chrome gửi tiếng nói lên máy chủ nhận dạng của Google nên cần
 *     Internet; lỗi "network" thì tự chuyển sang lối 2.
 *  2. Không có (Firefox, Safari cũ…) hoặc lối 1 hỏng mạng → ghi âm (MediaRecorder) rồi gửi lên
 *     `PERSONAL_STUDY.listen` để Whisper chạy trên máy đọc ra chữ. Bản Pages không có máy chủ
 *     (`listen` rỗng) thì chỉ còn lối 1.
 * Không lối nào dùng được thì nút micro vẫn ẩn.
 *
 * KHÔNG tự gửi câu hỏi: học sinh đọc lại chữ (máy hay nghe nhầm số, ký hiệu), sửa rồi mới Enter.
 * Chữ được NỐI vào sau phần đã gõ sẵn trong ô và bắn sự kiện `input`, để luật "hai ô là một câu
 * hỏi" của personal_study.js khoá/mở ô soạn thảo như lúc gõ tay.
 */
(function () {
  "use strict";
  if (window.__psVoiceWired) return;
  window.__psVoiceWired = true;

  var MAX_RECORD_MS = 60000;

  function byId(id) { return document.getElementById(id); }

  /* Đường dẫn + nhãn do personal_study.html in ở khối dữ liệu #ps-config; đọc lại mỗi lượt vì AJAX thay trang. */
  function pageConfig() {
    var node = document.getElementById("ps-config");
    if (!node) return window.PERSONAL_STUDY || {};
    try { return JSON.parse(node.textContent); } catch (e) { return {}; }
  }

  /* Trang web vừa nối được máy chủ: có đường nhận dạng giọng nói rồi thì bày nút micro. */
  document.addEventListener("ps-live", function () {
    var btn = byId("ps-chat-mic");
    if (btn && btn.hidden) init();
  });

  function init() {
    var input = byId("ps-chat-quick");
    var btn = byId("ps-chat-mic");
    var status = byId("ps-mic-status");
    if (!input || !btn) return;
    var cfg = pageConfig();
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    var canRecord = !!(cfg.listen && navigator.mediaDevices &&
                       navigator.mediaDevices.getUserMedia && window.MediaRecorder);
    if (!SR && !canRecord) return;
    var mode = SR ? "browser" : "server";
    var busy = false;
    var stopNow = null;

    btn.hidden = false;
    var box = input.closest ? input.closest(".ps-box") : null;
    if (box) box.classList.add("ps-has-mic");

    function say(text, isError) {
      if (!status) return;
      status.hidden = !text;
      status.textContent = text || "";
      status.className = "small " + (isError ? "text-danger" : "text-muted");
    }
    function setState(state) {
      btn.classList.toggle("ps-listening", state === "listening");
      btn.classList.toggle("ps-working", state === "working");
      btn.setAttribute("aria-pressed", state === "listening" ? "true" : "false");
      btn.disabled = state === "working";
      btn.title = state === "listening" ? "Đang nghe — bấm để dừng" :
        "Nói câu hỏi (bấm lần nữa để dừng)";
    }
    function baseText() {
      var v = String(input.value || "");
      return v && !/\s$/.test(v) ? v + " " : v;
    }
    function put(base, text) {
      input.value = (base + text).replace(/\s+/g, " ").replace(/^\s+/, "");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    function csrf() {
      var n = document.querySelector('#ps-chat-form input[name="csrf_token"]');
      return n ? n.value : "";
    }
    function finish(msg, isError) {
      busy = false;
      stopNow = null;
      setState("idle");
      say(msg, isError);
      if (!isError) {
        try { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
        catch (e) { /* ô bị khoá */ }
      }
    }

    /* ---------- lối 1: nhận dạng của trình duyệt ---------- */
    function startBrowser() {
      var rec = new SR();
      var base = baseText();
      var heard = "";
      var failed = false;
      rec.lang = "vi-VN";
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      rec.onresult = function (ev) {
        var finalText = "";
        var interim = "";
        for (var i = 0; i < ev.results.length; i += 1) {
          var t = ev.results[i][0].transcript;
          if (ev.results[i].isFinal) finalText += t; else interim += t;
        }
        heard = (finalText + interim).trim();
        put(base, heard);
      };
      rec.onerror = function (ev) {
        failed = true;
        var code = ev && ev.error;
        if (code === "network" && canRecord) {
          mode = "server";
          finish("Nhận dạng của trình duyệt cần Internet. Đã chuyển sang nhận dạng trên máy — " +
                 "bấm micro để nói lại.", true);
        } else if (code === "not-allowed" || code === "service-not-allowed") {
          finish("Trình duyệt chưa cho dùng micro. Bấm biểu tượng ổ khoá cạnh địa chỉ trang " +
                 "để cho phép, rồi thử lại.", true);
        } else if (code === "no-speech") {
          finish("Không nghe thấy tiếng nói. Hãy nói to và gần micro hơn.", true);
        } else if (code === "audio-capture") {
          finish("Không tìm thấy micro trên máy.", true);
        } else if (code !== "aborted") {
          finish("Không nhận dạng được giọng nói (" + code + ").", true);
        }
      };
      rec.onend = function () {
        if (failed) return;
        finish(heard ? "Đã ghi lời bạn nói vào ô. Kiểm tra lại số và ký hiệu rồi nhấn Enter."
                     : "Không nghe rõ lời nào. Bấm micro để thử lại.", !heard);
      };
      stopNow = function () { try { rec.stop(); } catch (e) { /* đã dừng */ } };
      try {
        rec.start();
      } catch (e) {
        finish("Không bật được micro.", true);
        return;
      }
      setState("listening");
      say("Đang nghe… nói câu hỏi của bạn, ngừng nói là tự dừng.");
    }

    /* ---------- lối 2: ghi âm, Whisper trên máy ---------- */
    function startServer() {
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        var chunks = [];
        var type = "";
        ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm", "audio/mp4"]
          .some(function (t) {
            if (window.MediaRecorder.isTypeSupported && window.MediaRecorder.isTypeSupported(t)) {
              type = t;
              return true;
            }
            return false;
          });
        var recorder = type ? new window.MediaRecorder(stream, { mimeType: type })
                            : new window.MediaRecorder(stream);
        var timer = null;
        recorder.ondataavailable = function (ev) { if (ev.data && ev.data.size) chunks.push(ev.data); };
        recorder.onstop = function () {
          window.clearTimeout(timer);
          stream.getTracks().forEach(function (t) { t.stop(); });
          var blob = new Blob(chunks, { type: recorder.mimeType || type || "audio/webm" });
          if (!blob.size) { finish("Không ghi được âm thanh nào.", true); return; }
          setState("working");
          say("Đang nhận dạng giọng nói trên máy…");
          var form = new FormData();
          var ext = /ogg/.test(blob.type) ? "ogg" : (/mp4/.test(blob.type) ? "m4a" : "webm");
          form.append("audio", blob, "cau-hoi." + ext);
          form.append("csrf_token", csrf());
          var base = baseText();
          window.fetch(cfg.listen, {
            method: "POST", body: form, credentials: "same-origin",
            headers: { "X-CSRF-Token": csrf(), "X-Requested-With": "fetch" }
          }).then(function (r) { return r.json(); }).then(function (d) {
            if (d && d.ok && d.text) {
              put(base, d.text);
              finish("Đã ghi lời bạn nói vào ô. Kiểm tra lại số và ký hiệu rồi nhấn Enter.");
            } else {
              finish((d && d.message) || "Không nhận dạng được giọng nói.", true);
            }
          }).catch(function () { finish("Mất kết nối khi gửi đoạn ghi âm.", true); });
        };
        stopNow = function () { if (recorder.state !== "inactive") recorder.stop(); };
        recorder.start();
        timer = window.setTimeout(stopNow, MAX_RECORD_MS);
        setState("listening");
        say("Đang ghi âm… nói xong thì bấm micro lần nữa (tối đa 1 phút).");
      }).catch(function () {
        finish("Trình duyệt chưa cho dùng micro. Bấm biểu tượng ổ khoá cạnh địa chỉ trang để " +
               "cho phép, rồi thử lại.", true);
      });
    }

    btn.addEventListener("click", function () {
      if (busy) {
        if (stopNow) stopNow();
        return;
      }
      if (input.disabled) {
        say("Ô gõ nhanh đang khoá (ô soạn thảo bên dưới đang có chữ, hoặc đang chờ câu trả " +
            "lời). Xoá ô soạn thảo hoặc chờ xong rồi nói.", true);
        return;
      }
      busy = true;
      if (mode === "browser") startBrowser(); else startServer();
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
