/* Trang "Học tập cá nhân": hỏi đáp Toán, xem/xóa bộ câu hỏi, theo dõi lượt nạp tệp.
   Không dựng HTML từ chữ người dùng gõ — mọi dòng chữ đi qua textContent. */
(function () {
  "use strict";

  /* Tệp nạp trong <head> (MANIFEST "head"), còn khung chat và `window.PERSONAL_STUDY`
     nằm tận trong <body>. Lấy phần tử ngay lúc chạy thì mọi biến đều rỗng, nên boot()
     dưới đây chờ DOM — cùng khuôn với admin_solution.js. */
  var box = null;
  var log = null;
  var urls = {};

  function byId(name) { return document.getElementById(name); }
  function csrf() {
    var input = document.querySelector('#ps-chat-form input[name="csrf_token"]');
    return input && input.value ? input.value : "";
  }

  function bubble(role, text, refused, branch) {
    var wrap = document.createElement("div");
    wrap.className = "ps-msg ps-msg-" + (role === "user" ? "user" : "bot") +
                     (refused ? " ps-msg-refused" : "");
    var span = document.createElement("span");
    span.className = "ps-bubble";
    span.textContent = text;
    mathIn(span);
    wrap.appendChild(span);
    var time = document.createElement("span");
    time.className = "ps-time";
    var label = role === "user" ? "" : (urls.branches || {})[branch || ""] || "";
    time.textContent = nowText() + (label ? " · " + label : "");
    wrap.appendChild(time);
    return wrap;
  }

  function pad(n) { return (n < 10 ? "0" : "") + n; }

  /* Bóng nói và danh sách câu hỏi dựng chữ bằng `textContent`, nên `$...$` chưa ai render:
     KaTeX chỉ quét một lần lúc tải trang (`renderPageMath(document.body)` ở common.js), còn
     nút JS vừa gắn vào thì xuất hiện SAU lượt quét đó. Gọi lại theo từng nút —
     `renderPageMath` thay text node bằng span KaTeX chứ không nạp HTML người dùng gõ, nên quy
     tắc "không dựng HTML từ chữ người dùng" ở đầu tệp vẫn nguyên. */
  function mathIn(node) {
    if (node && window.renderPageMath) window.renderPageMath(node);
    return node;
  }

  /* Cùng khuôn `utils.TIME_FMT` ("%H:%M:%S %d/%m/%Y"): trang in lịch sử bằng Python còn bóng
     nói vừa gửi bằng JS — hai định dạng giờ trên cùng một màn hình là lỗi người dùng thấy ngay.
     Lấy giờ Việt Nam trực tiếp (dồn +7 rồi đọc ô UTC) chứ không dùng múi máy: mốc DB đã kẹp
     +07:00 ở tầng nối, mà `getHours()` theo múi máy khách thì máy đặt UTC in mốc sớm 7 giờ. */
  function nowText() {
    var d = new Date(Date.now() + 7 * 3600 * 1000);
    return pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()) + ":" + pad(d.getUTCSeconds()) +
           " " + pad(d.getUTCDate()) + "/" + pad(d.getUTCMonth() + 1) + "/" + d.getUTCFullYear();
  }

  function clearEmpty() {
    var p = log && log.querySelector(".ps-empty");
    if (p) p.remove();
  }

  function scrollDown() { if (log) log.scrollTop = log.scrollHeight; }

  function send(event) {
    if (event) event.preventDefault();
    var area = byId("ps-chat-text");
    var btnSend = byId("ps-chat-send");
    var text = area ? area.value.trim() : "";
    if (!text || !box || !log) return;
    var demoText = demoNote();
    if (demoText) {
      /* Bản demo: trả lời ngay tại khung thay vì gửi rồi để bóng nói "Đang suy nghĩ…" mãi. */
      clearEmpty();
      log.appendChild(bubble("user", text, false));
      log.appendChild(bubble("bot", demoText, false));
      scrollDown();
      if (area) area.value = "";
      return;
    }

    clearEmpty();
    log.appendChild(bubble("user", text, false));
    scrollDown();
    if (area) area.value = "";
    if (btnSend) btnSend.disabled = true;

    var pending = bubble("bot", "Đang suy nghĩ…", false);
    pending.querySelector(".ps-bubble").classList.add("text-muted");
    log.appendChild(pending);
    scrollDown();

    fetch(box.getAttribute("data-url"), {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf() },
      credentials: "same-origin",
      body: JSON.stringify({
        text: text,
        chat_id: parseInt(box.getAttribute("data-chat") || "0", 10) || 0
      })
    }).then(function (resp) {
      return resp.json().catch(function () { return { ok: false }; });
    }).then(function (data) {
      // `answer` là chữ của thầy; `message` là chữ hệ thống nói vì sao chưa trả lời được
      // (bị chặn lạc đề, hỏi nhanh quá) — cả hai đều là tiếng Việt in ra bóng nói.
      var answer = data && (data.answer || data.message)
        ? (data.answer || data.message)
        : "Máy chưa trả lời được. Bạn thử lại sau nhé.";
      var target = pending.querySelector(".ps-bubble");
      target.classList.remove("text-muted");
      target.textContent = answer;
      mathIn(target);
      if (data && data.refused) pending.classList.add("ps-msg-refused");
      var stamp = pending.querySelector(".ps-time");
      if (stamp) stamp.textContent = nowText() +
        " · " + ((urls.branches || {})[(data && data.branch) || ""] || "Toán");
      if (data && data.chat_id) box.setAttribute("data-chat", String(data.chat_id));
      scrollDown();
    }).catch(function () {
      pending.querySelector(".ps-bubble").textContent =
        "Không gửi được câu hỏi. Kiểm tra kết nối rồi thử lại.";
    }).then(function () {
      if (btnSend) btnSend.disabled = false;
      if (area) area.focus();
    });
  }

  /* Gắn listeners trong boot() — xem cuối tệp. */

  function detailRow(item) {
    var block = document.createElement("div");
    block.className = "mb-3";
    var prompt = document.createElement("p");
    prompt.className = "mb-1";
    prompt.textContent = (item.position ? item.position + ". " : "") + (item.prompt || "(không có chữ)");
    block.appendChild(prompt);
    var LETTERS = "ABCD";
    (item.options || []).forEach(function (opt, i) {
      var line = document.createElement("div");
      line.className = "small ms-3";
      line.textContent = (LETTERS.charAt(i) || (i + 1)) + ". " + opt;
      block.appendChild(line);
    });
    if (item.answer) {
      var ans = document.createElement("div");
      ans.className = "small text-success ms-3";
      ans.textContent = "Đáp án: " + item.answer;
      block.appendChild(ans);
    }
    if (item.has_solution) {
      var note = document.createElement("div");
      note.className = "small text-muted ms-3";
      note.textContent = "Có lời giải";
      block.appendChild(note);
    }
    return mathIn(block);
  }

  function viewSet(id) {
    var holder = byId("ps-detail");
    if (!holder || !urls.setDetail) return;
    holder.hidden = false;
    holder.textContent = "Đang mở bộ câu hỏi…";
    fetch(urls.setDetail.replace(/\/0$/, "/" + id), { credentials: "same-origin" })
      .then(function (resp) { return resp.json().catch(function () { return { ok: false }; }); })
      .then(function (data) {
        holder.textContent = "";
        if (!data || !data.ok) {
          holder.textContent = (data && data.message) || "Không mở được bộ này.";
          return;
        }
        var title = document.createElement("h3");
        title.className = "h6";
        title.textContent = (data.set && data.set.title) || "Bộ câu hỏi";
        holder.appendChild(title);
        if (!(data.items || []).length) {
          var empty = document.createElement("p");
          empty.className = "ps-empty mb-0";
          empty.textContent = "Bộ này chưa có câu hỏi nào.";
          holder.appendChild(empty);
        }
        (data.items || []).forEach(function (item) { holder.appendChild(detailRow(item)); });
      })
      .catch(function () { holder.textContent = "Không mở được bộ câu hỏi."; });
  }

  function deleteSet(id, button) {
    if (!urls.setDelete || !window.confirm("Xóa bộ câu hỏi này khỏi máy bạn?")) return;
    if (button) button.disabled = true;
    var body = new FormData();
    body.append("csrf_token", csrf());
    fetch(urls.setDelete.replace(/\/0\/xoa$/, "/" + id + "/xoa"), {
      method: "POST", body: body, credentials: "same-origin"
    }).then(function () { window.location.reload(); });
  }

  document.addEventListener("click", function (event) {
    var t = event.target;
    if (t.classList && t.classList.contains("ps-view")) viewSet(t.getAttribute("data-id"));
    if (t.classList && t.classList.contains("ps-del")) deleteSet(t.getAttribute("data-id"), t);
  });

  /* Lượt nạp chạy ở nền: hỏi tiến độ bằng chính token đã in ra trang, xong thì tải lại
     để bảng "Bộ của tôi" hiện số câu thật và khối thông báo in được câu nào bị bỏ. */
  function runningJobs() {
    return Array.prototype.filter.call(
      document.querySelectorAll("[data-job]"),
      function (row) { return row.getAttribute("data-running") === "1"; });
  }

  /* `timer` khởi động trong boot(): lúc này các hàng [data-job] mới tồn tại. */
  var timer = null;
  function pollJobs() {
    var rows = runningJobs();
    if (!rows.length) {
      if (timer) { window.clearInterval(timer); timer = null; }
      return;
    }
    if (!urls.status) return;
    rows.forEach(function (row) {
      var token = row.getAttribute("data-job");
      fetch(urls.status.replace("TOKEN", token), { credentials: "same-origin" })
        .then(function (resp) { return resp.json().catch(function () { return {}; }); })
        .then(function (data) {
          if (data.state === "xong" || data.state === "loi") {
            window.location.reload();
          } else {
            var label = row.querySelector(".ps-job-state");
            if (label) label.textContent = "(" + (data.message || "đang chờ") + ")";
          }
        });
    });
  }

  /* Bản demo GitHub Pages không chạy máy chủ: gửi seri hay nạp tệp sẽ đưa người xem tới
     trang lỗi của GitHub, còn hỏi đáp thì bóng nói treo mãi. Có chữ demo (do
     tools/deploy_github_pages.py châm vào trang) thì chặn tại chỗ và nói rõ bằng đúng
     câu chữ ai_wait.js dùng ở các chức năng khác. Ứng dụng thật không có cờ này. */
  function demoNote() {
    return window.AIWait && window.AIWait.demoText
      ? String(window.AIWait.demoText()).trim() : "";
  }

  function showDemoNote(text) {
    var title = document.getElementById("personal-study-title");
    var host = document.querySelector("section[aria-labelledby='personal-study-title']");
    if (!title || !host) return;
    var old = document.getElementById("personal-study-note");
    if (old) old.remove();
    var note = document.createElement("div");
    note.id = "personal-study-note";
    note.className = "alert alert-info py-2 small";
    note.setAttribute("role", "status");
    note.textContent = text;
    title.parentNode.insertBefore(note, title.nextSibling);
  }

  /* Form nhập seri và form nạp tệp nộp thẳng tới máy chủ: bản demo không có máy chủ nên
     chặn tại chỗ. Nghe ở `document` vì sự kiện submit nổi lên tận đây — không phụ thuộc
     form đã có trong DOM lúc tệp chạy hay chưa. Chữ demo phải đọc TRỄ: `DEMO_AI_MESSAGE`
     được châm vào cuối <head>, sau khi tệp này bắt đầu chạy (xưa đã dính ở ai_wait.js). */
  document.addEventListener("submit", function (ev) {
    var f = ev.target;
    if (!f || !f.closest || !f.closest("section[aria-labelledby='personal-study-title']")) return;
    if (f.id === "ps-chat-form") return;   // form hỏi đáp đã có send() lo
    var text = demoNote();
    if (!text) return;                     // ứng dụng thật: để form nộp bình thường
    ev.preventDefault();
    showDemoNote(text);
  });

  function boot() {
    urls = window.PERSONAL_STUDY || {};
    box = byId("personal-study-chat");
    log = byId("personal-study-log");
    var chatForm = byId("ps-chat-form");
    if (chatForm) chatForm.addEventListener("submit", send);
    var area = byId("ps-chat-text");
    if (area) {
      area.addEventListener("keydown", function (event) {
        if (event.key === "Enter" && !event.shiftKey) send(event);
      });
    }
    if (runningJobs().length) timer = window.setInterval(pollJobs, 5000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
