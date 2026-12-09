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

  /* Một bước giải = một NÚT (không phải <a href="#"> để không nhảy cuối trang). Chữ bước đi qua
     textContent/setAttribute nên quy tắc "không dựng HTML từ chữ người dùng" ở đầu tệp vẫn nguyên;
     `data-step-text` giữ ruột đầy đủ cho hộp thoại vì nhãn trên bóng nói đã bị cắt ngắn.
     Nhãn lấy từ server (`step_label`): cắt theo ranh giới công thức nên `$...$` không bao giờ bị
     chẻ đôi — cắt cùn 46 ký tự ở đây chính là lỗi ký hiệu toán học user báo ngày 08-12. */
  function stepLink(step) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ps-step-link";
    btn.setAttribute("data-step-text", step.text || "");
    var label = "Bước " + step.n;
    var preview = String(step.label || step.text || "").replace(/\s+/g, " ").trim();
    btn.textContent = preview ? label + " · " + preview : label;
    return btn;
  }

  function appendSteps(wrap, steps) {
    if (!wrap || !steps || !steps.length) return wrap;
    var row = document.createElement("span");
    row.className = "ps-step-links";
    steps.forEach(function (st) { row.appendChild(stepLink(st)); });
    wrap.appendChild(row);
    // Link dựng SAU lượt quét KaTeX lúc tải trang, nên tự typeset lấy nhãn của mình.
    return mathIn(row);
  }

  function bubble(role, text, refused, branch, steps) {
    var wrap = document.createElement("div");
    wrap.className = "ps-msg ps-msg-" + (role === "user" ? "user" : "bot") +
                     (refused ? " ps-msg-refused" : "");
    var span = document.createElement("span");
    span.className = "ps-bubble";
    span.textContent = text;
    mathIn(span);
    wrap.appendChild(span);
    if (role !== "user") appendSteps(wrap, steps);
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

  /* Chữ của ô hỏi đáp lấy bằng ĐÚNG hàm phòng thi dùng. essay_editor.js đã nâng textarea lên
     CKEditor, mà CKEditor chỉ ghi nội dung trở lại `value` lúc destroy() và lúc form nộp, nên
     đọc `value` suông thì mãi thấy rỗng. essayText/essayWrite đi qua editor khi có, về lại
     `value` khi không có (CKEditor không tải được) — một lối dùng chung cho cả hai cảnh. */
  function chatText(area) {
    return String(window.essayText ? window.essayText(area) : (area.value || ""));
  }

  function chatClear(area) {
    if (window.essayWrite) window.essayWrite(area, "");
    else area.value = "";
    chatGrow(area);
  }

  /* Editor tự lớn theo bài gõ nên không còn gì để đo; đường này chỉ còn việc khi script editor
     không tải được và ô vẫn là <textarea> trần. Trần khớp `max-height` trong CSS. */
  var CHAT_MAX_H = 224;

  function chatGrow(area) {
    if (!area || chatEditor) return;
    area.style.height = "auto";
    area.style.height = Math.min(area.scrollHeight || 0, CHAT_MAX_H) + "px";
  }

  function scrollDown() { if (log) log.scrollTop = log.scrollHeight; }

  /* Bộ soạn thảo của ô hỏi đáp, do essay_editor.js báo lên qua sự kiện `essay-editor`. */
  var chatEditor = null;

  /* Không có phím nào gửi câu hỏi (luật người dùng 09-12): Enter xuống dòng đúng như câu tự
     luận trong đề thi, chỉ nút "Gửi" mới nộp. Ở ô trần cũng vậy — `<textarea>` không nộp form
     bằng Enter, và ô này không có `name` nên không có đường nào khác. */

  /* Lúc chờ câu trả lời thì khoá cả ô: `disabled` chỉ chặn được textarea, editor phải chặn
     bằng isReadOnly — nếu không học sinh gõ tiếp vào chỗ tưởng đã khoá. */
  function setChatLocked(locked) {
    var area = byId("ps-chat-text");
    if (area) area.disabled = locked;
    if (chatEditor) {
      try { chatEditor.isReadOnly = locked; } catch (e) { /* editor đã bị gỡ khỏi trang */ }
    }
  }

  function focusChat() {
    if (chatEditor) {
      try { chatEditor.editing.view.focus(); return; } catch (e) { /* view chưa kịp dựng */ }
    }
    var area = byId("ps-chat-text");
    if (area && !area.disabled) area.focus();
  }

  /* Bản demo vẫn phải HỌC được: khách gõ câu hỏi → câu hỏi đi theo ngả Góp ý (Apps Script ghi
     vào kho của admin), bóng nói in lời xác nhận tại chỗ, và khi admin trả lời thì lời đó quay về
     đúng bóng nói này qua hộp thư của máy (demo_tracking.js gọi nhánh nghe). Không dùng `AIWait`:
     không có máy chủ thì lớp phủ chờ chỉ giam trang.
     Trả `false` khi trang không phải bản demo có cờ nhận diện (`data-demo-user`) — khi đó mạch cũ
     in lời "chưa phát hành" như mọi chức năng khác. */
  var DEMO_WAIT = "Em đã nhận được câu hỏi. Em sẽ giải và trả lời trong ít phút — câu khó cần thời gian suy nghĩ kỹ hơn.";

  function demoAsk(text) {
    if (!box || box.getAttribute("data-demo-user") !== "1") return false;
    if (!window.DemoUser || typeof window.DemoUser.ask !== "function") return false;
    clearEmpty();
    var mine = bubble("user", text, false);
    log.appendChild(mine);
    var pending = bubble("bot", DEMO_WAIT, false);
    pending.querySelector(".ps-bubble").classList.add("text-muted");
    log.appendChild(pending);
    scrollDown();
    var sent = window.DemoUser.ask(text, function (answer) {
      var target = pending.querySelector(".ps-bubble");
      target.classList.remove("text-muted");
      target.textContent = answer;
      target.parentNode.classList.remove("ps-msg-refused");
      mathIn(target);
      var stamp = pending.querySelector(".ps-time");
      if (stamp) stamp.textContent = nowText();
      scrollDown();
      return true;
    });
    if (!sent) {
      pending.querySelector(".ps-bubble").textContent =
        "Không gửi được câu hỏi. Bạn thử lại sau nhé.";
    }
    var area = byId("ps-chat-text");
    if (area) chatClear(area);
    return true;
  }

  function send(event) {
    if (event && event.preventDefault) event.preventDefault();
    var area = byId("ps-chat-text");
    var btnSend = byId("ps-chat-send");
    var text = area ? chatText(area).trim() : "";
    if (!text || !box || !log) return;
    if (demoAsk(text)) return;
    var demoText = demoNote();
    if (demoText) {
      /* Bản demo: trả lời ngay tại khung, đừng vẽ bóng nói chờ rồi khoá trang đợi mãi. */
      clearEmpty();
      log.appendChild(bubble("user", text, false));
      log.appendChild(bubble("bot", demoText, false));
      scrollDown();
      if (area) chatClear(area);
      return;
    }

    clearEmpty();
    var mine = bubble("user", text, false);
    log.appendChild(mine);
    scrollDown();
    if (area) chatClear(area);
    setChatLocked(true);
    if (btnSend) btnSend.disabled = true;

    /* Kiểu chờ của MỌI chatbox (static/js/ai_wait.js) — bóng nói lấy câu chờ từ
       AIWait.PLACEHOLDER_TEXT thay vì chép tay "Đang suy nghĩ…", cộng lớp phủ tiến trình
       khoá trang đúng như "Trợ giúp" và "Soạn văn bản". */
    var pending = bubble("bot", window.AIWait.PLACEHOLDER_TEXT, false);
    pending.querySelector(".ps-bubble").classList.add("text-muted");
    log.appendChild(pending);
    scrollDown();

    postAsk({ text: text }, pending, mine, function () {
      if (btnSend) btnSend.disabled = false;
      setChatLocked(false);
      chatGrow(area);
      focusChat();
    });
  }

  /* "AI hỏi trước": máy mở lời. Chữ câu hỏi do server sinh và ĐÃ được cất vào lịch sử ngay lúc đó,
     nên JS không tự soạn câu nào — tải lại trang vẫn thấy đúng câu máy đã hỏi, và hỏi tiếp thì
     server biết đang ở bậc nào. `open: 1` là tín hiệu duy nhất phân lượt này với một câu hỏi thường. */
  function askOpening() {
    if (!box || !log) return;
    var btnSend = byId("ps-chat-send");
    clearEmpty();
    var pending = bubble("bot", window.AIWait.PLACEHOLDER_TEXT, false);
    pending.querySelector(".ps-bubble").classList.add("text-muted");
    log.appendChild(pending);
    scrollDown();
    setChatLocked(true);
    if (btnSend) btnSend.disabled = true;
    postAsk({ open: 1 }, pending, null, function () {
      if (btnSend) btnSend.disabled = false;
      setChatLocked(false);
      chatGrow(byId("ps-chat-text"));
      focusChat();
    });
  }

  /* MỘT lượt tới /hoi rồi điền bóng nói chờ. Ô gõ và hộp thoại bước giải đi chung lối này:
     server trả `question` (câu hỏi thật sự đã cất, do hệ thống soạn khi người dùng chỉ bấm link)
     nên JS không chép lại bất kỳ nhãn nào — hai bản cùng một chữ thế nào cũng lệch. */
  function postAsk(payload, pending, mine, restore) {
    payload.chat_id = parseInt(box.getAttribute("data-chat") || "0", 10) || 0;
    window.AIWait.show();
    fetch(box.getAttribute("data-url"), {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf() },
      credentials: "same-origin",
      body: JSON.stringify(payload)
    }).then(function (resp) {
      return resp.json().catch(function () { return { ok: false }; });
    }).then(function (data) {
      window.AIWait.hide();
      if (mine && data && data.question) {
        var asked = mine.querySelector(".ps-bubble");
        if (asked) { asked.textContent = data.question; mathIn(asked); }
      }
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
      // Luật người dùng 08-12: mỗi bước của bài giải phải có link hỏi tiếp.
      appendSteps(pending, data && data.steps);
      scrollDown();
    }).catch(function () {
      window.AIWait.hide();
      pending.querySelector(".ps-bubble").textContent =
        "Không gửi được câu hỏi. Kiểm tra kết nối rồi thử lại.";
    }).then(function () {
      if (restore) restore();
    });
  }

  /* ---- Hộp thoại "Hỏi thêm về bước này" ----
     Người dùng bấm link ở một bước → chọn "Giải thích kỹ hơn" hay "Cho một bài tập về bước
     này…" → OK. Không có request riêng: thao tác được dịch thành MỘT lượt /hoi, nên lịch sử,
     cổng lạc đề và khóa soạn thảo cư xử y như lúc học sinh tự gõ. */
  function stepModal() {
    var el = document.getElementById("ps-step-modal");
    if (!el) return null;
    if (window.bootstrap && window.bootstrap.Modal) {
      return window.bootstrap.Modal.getOrCreateInstance(el);
    }
    return {   // Bootstrap chưa kịp tải: vẫn mở/đóng được, chỉ mất hiệu ứng nền mờ.
      show: function () { el.style.display = "block"; el.classList.add("show"); },
      hide: function () { el.style.display = "none"; el.classList.remove("show"); }
    };
  }

  var stepCurrent = "";

  /* Hộp thoại mở RA SAU lượt quét KaTeX của trang, và mỗi lần mở lại đổi chữ — nên phải tự
     typeset lấy ô trích dẫn bước, nếu không học sinh thấy nguyên `$S = \frac{1}{2} × ...$`. */
  function openStepModal(text) {
    stepCurrent = text;
    var holder = document.getElementById("ps-step-text");
    if (holder) { holder.textContent = text; mathIn(holder); }
    var modal = stepModal();
    if (modal) modal.show();
  }

  function chosenStepAction() {
    var hit = document.querySelector('input[name="ps-step-action"]:checked');
    return hit ? hit.value : "giai_thich";
  }

  function askAboutStep(action, text) {
    if (!box || !log || !text) return;
    var demoText = demoNote();
    clearEmpty();
    if (demoText) {
      log.appendChild(bubble("bot", demoText, false));
      scrollDown();
      return;
    }
    var mine = bubble("user", "…", false);       // server sẽ thay bằng câu hỏi thật
    log.appendChild(mine);
    var pending = bubble("bot", window.AIWait.PLACEHOLDER_TEXT, false);
    pending.querySelector(".ps-bubble").classList.add("text-muted");
    log.appendChild(pending);
    scrollDown();
    postAsk({ step: { action: action, text: text } }, pending, mine, null);
  }

  document.addEventListener("click", function (event) {
    var link = event.target && event.target.closest
      ? event.target.closest(".ps-step-link") : null;
    if (!link) return;
    event.preventDefault();
    openStepModal(link.getAttribute("data-step-text") || "");
  });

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
  /* Bản demo không có máy chủ nên form chọn cách hỏi không nộp đi đâu được, mà ẩn mãi vùng hỏi đáp
     thì khách xem demo không thấy gì để mà thử. Áp dụng tại chỗ: hiện khối, tick đúng nút khách vừa
     chọn, xoá cờ "máy hỏi trước" (không có AI để hỏi) và với "Khởi động lại" thì gỡ bóng nói cũ.
     Gỡ lời bằng `removeChild` chứ không gán chuỗi HTML: cả tệp giữ lời không dựng HTML từ chữ. */
  function applyModeDemo(form) {
    var hit = form.querySelector('input[name="mode"]:checked');
    var main = byId("ps-chat-main");
    if (form.id === "ps-reset-form" && log) {
      while (log.firstChild) log.removeChild(log.firstChild);
    }
    if (main) main.hidden = false;
    if (box) box.setAttribute("data-ask", "");
    if (!hit) return;
    var mirror = document.querySelector('#ps-mode-form input[value="' + hit.value + '"]');
    if (mirror) mirror.checked = true;
  }

  document.addEventListener("submit", function (ev) {
    var f = ev.target;
    if (!f || !f.closest || !f.closest("section[aria-labelledby='personal-study-title']")) return;
    if (f.id === "ps-chat-form") return;   // form hỏi đáp đã có send() lo
    var text = demoNote();
    if (!text) return;                     // ứng dụng thật: để form nộp bình thường
    if (f.id === "ps-mode-form" || f.id === "ps-reset-form") applyModeDemo(f);
    ev.preventDefault();
    showDemoNote(text);
  });

  function boot() {
    urls = window.PERSONAL_STUDY || {};
    box = byId("personal-study-chat");
    log = byId("personal-study-log");
    var chatForm = byId("ps-chat-form");
    if (chatForm) chatForm.addEventListener("submit", send);
    /* Cờ `data-ask` do máy chủ đặt ra: chế độ "AI hỏi trước" ĐÃ áp dụng và cuộc còn trắng.
       Bản demo không có máy chủ nên không xin câu hỏi mở đầu (chặn luôn ở `demoNote`). */
    if (box && box.getAttribute("data-ask") === "1" && !demoNote()) askOpening();
    var okBtn = byId("ps-step-ok");
    if (okBtn) okBtn.addEventListener("click", function () {
      var modal = stepModal();
      if (modal) modal.hide();
      askAboutStep(chosenStepAction(), stepCurrent);
    });
    var area = byId("ps-chat-text");
    if (area) {
      area.addEventListener("input", function () { chatGrow(area); });
      chatGrow(area);
      /* essay_editor.js tự gắn nút "Gợi ý ∑": lên thanh CKEditor khi editor dựng xong, lên
         thẳng textarea khi CKEditor không tải được. Chỉ khi script đó vắng mặt (thiếu file)
         trang này mới phải nối bảng gợi ý lấy. */
      if (!window.essayText && window.mathSuggestMount) window.mathSuggestMount(area, "ps-chat");
    }
    /* Editor dựng MUỘN hơn lượt boot (CKEditor nạp bất đồng bộ), mà khoá ô và chiều cao đều
       phụ thuộc editor — nên chờ sự kiện này chứ không đoán. */
    document.addEventListener("essay-editor", function (event) {
      var d = event && event.detail;
      if (!d || d.key !== "ps-chat") return;
      chatEditor = d.editor || null;
      chatGrow(byId("ps-chat-text"));
    });
    if (runningJobs().length) timer = window.setInterval(pollJobs, 5000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
