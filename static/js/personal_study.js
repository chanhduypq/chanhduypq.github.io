/* Trang "Giáo viên 1 kèm 1": hỏi đáp Toán + lịch sử trò chuyện. Hai tab "Nạp File/Tập tin" và
   "Bộ của tôi" đã ẩn từ 11-12 nên các hàm xem/xoá bộ và hỏi tiến độ nạp chỉ còn việc khi markup
   cũ được dựng lại; chúng đều thử phần tử trước khi đụng, thiếu thì im lặng.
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
    // "Bước" (bài giải) hay "Ý" (lý thuyết) do server quyết theo LUẬT NHÃN MỤC, JS chỉ in lại;
    // thiếu `prefix` (lời cũ đã cất trong DB) thì về "Bước" đúng như trang Jinja làm.
    var label = (step.prefix || "Bước") + " " + step.n;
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

  /* Khối ```hinh``` model viết cuối lời giải: ỨNG DỤNG thì Python dựng thành ảnh SVG
     (`personal_chat.history` gửi kèm `figure`), còn trang tĩnh không có Python nên ít nhất phải cắt
     bỏ — để hở lại là học sinh đọc cả chục dòng `{"points":[{"name":"A"...` trong bóng nói.
     Chặn không đóng cũng bị cắt vì model hay hết cửa sổ sinh chữ giữa chứng JSON. */
  var FIGURE_FENCE_RE = /[ \t]*```[ \t]*(?:hinh|hình|scene|json)?[ \t]*\r?\n[\s\S]*?(?:```[ \t]*|$)/gi;
  var FIGURE_SRC_PREFIX = "data:image/svg+xml;base64,";

  function stripFigureFence(text) {
    return String(text == null ? "" : text).replace(FIGURE_FENCE_RE, "").replace(/\s+$/, "");
  }

  /* Ảnh hình vẽ gắn vào bóng nói bằng DOM, không bằng HTML: `figure` đến từ server nên vẫn kiểm
     lại đúng khuôn `data:image/svg+xml;base64,` — ảnh SVG chỉ vô hại khi nằm trong `src`
     (trình duyệt chạy ở chế độ ảnh), còn một chuỗi lạ nhét vào đây thì phải bị từ chối. */
  function mountFigure(node, figure) {
    var src = String(figure || "");
    if (!node || src.indexOf(FIGURE_SRC_PREFIX) !== 0) return node;
    var im = document.createElement("img");
    im.className = "ps-figure";
    im.alt = "Hình vẽ minh họa lời giải";
    im.src = src;
    node.appendChild(im);
    return node;
  }

  /* Danh sách bài để nghe giảng (services/lesson_guide.py): mỗi dòng "3) Bài 12. …" thành một nút, khỏi phải gõ. */
  var MENU_MARK = "Con chọn một bài để thầy giảng";

  function mountMenu(wrap, text) {
    var said = String(text || ""), found = [];
    if (!wrap || said.indexOf(MENU_MARK) < 0 || wrap.querySelector(".ps-menu")) return;
    var head = said.replace(/^(\d{1,2}\)) (.+)$\n?/gm, function (_line, no, name) { found.push([no + " " + name.trim(), name.trim()]); return ""; });
    if (!found.length) return;
    wrap.querySelector(".ps-bubble").textContent = head.trim();        /* tên bài đã nằm trên nút, khỏi liệt kê hai lần */
    if (said.indexOf('gõ "bài khác"') >= 0) found.push(["Bài khác…", "bài khác"]);
    var row = document.createElement("span");
    row.className = "ps-menu";
    found.forEach(function (one) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "btn btn-outline-light btn-sm";
      button.textContent = one[0];
      button.addEventListener("click", function () {
        var form = byId("ps-chat-form");
        if (!form || turnBusy) return;
        form._ask = { text: one[1] };
        send(null);
      });
      row.appendChild(button);
    });
    wrap.insertBefore(row, wrap.querySelector(".ps-time"));
  }

  /* "Có phải bạn muốn hỏi: “…” không?" (`qa_memory.guess_text`): hai nút trả lời, khỏi gõ. */
  function mountGuess(wrap, text) {
    var hit = /^\s*Có phải bạn muốn hỏi: “([\s\S]+?)” không\?/.exec(String(text || ""));
    if (!wrap || !hit || wrap.querySelector(".ps-guess")) return;
    var row = document.createElement("span");
    row.className = "ps-menu ps-guess";
    [["Đúng, xem lời giải", "btn-success"], ["Không phải", "btn-outline-light"]].forEach(function (one) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "btn btn-sm " + one[1];
      button.textContent = one[0];
      button.addEventListener("click", function () {
        var form = byId("ps-chat-form");
        if (!form || turnBusy) return;
        row.querySelectorAll("button").forEach(function (b) { b.disabled = true; });
        form._ask = { text: one[0] };
        send(null);
      });
      row.appendChild(button);
    });
    wrap.insertBefore(row, wrap.querySelector(".ps-time"));
  }

  /* Lời giảng theo bài ("“Bài 11. …” (Toán lớp 8). Thầy giảng…", `lesson_guide.heading`): nút mở đúng trang sách của
     bài để em đối chiếu. Có ngay từ dòng đầu, xem sách trong lúc chờ thầy giảng cũng được. */
  function mountPages(wrap, text) {
    var hit = /^\s*“(.+?)” \(Toán lớp (\d{1,2})\)\./.exec(String(text || ""));
    if (!wrap || !hit || wrap.querySelector(".ps-pages")) return;
    var label = "📖 Xem trang sách", button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn-outline-light btn-sm ps-pages";
    button.textContent = label;
    button.setAttribute("data-label", label);
    button.setAttribute("data-topic-name", hit[1]);
    button.addEventListener("click", function () { openPages(button, hit[1], hit[2]); });
    wrap.insertBefore(button, wrap.querySelector(".ps-bubble").nextSibling);
  }

  function openPages(button, name, grade) {
    var root = document.querySelector("[data-map-url]"), url = root ? root.getAttribute("data-map-url") : "";
    function sorry() { button.disabled = false; chatNotice("Chưa mở được trang sách của bài này. Em thử lại sau nhé.", true); }
    if (button.getAttribute("data-topic-id")) { if (!window.openLessonTopic || !window.openLessonTopic(button)) sorry(); return; }
    if (!url) { sorry(); return; }
    button.disabled = true;
    window.fetch(url + (url.indexOf("?") < 0 ? "?" : "&") + "grade=" + grade, { credentials: "same-origin", headers: { "Accept": "application/json" } })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        (data.strands || []).forEach(function (strand) {
          strand.lessons.forEach(function (one) {
            if (one.has_lesson && one.name.replace(/\s+/g, " ").trim() === name) button.setAttribute("data-topic-id", String(one.id));
          });
        });
        button.disabled = false;
        if (!button.getAttribute("data-topic-id") || !window.openLessonTopic || !window.openLessonTopic(button)) sorry();
      }).catch(sorry);
  }

  function bubble(role, text, refused, branch, steps, figure) {
    var wrap = document.createElement("div");
    wrap.className = "ps-msg ps-msg-" + (role === "user" ? "user" : "bot") +
                     (refused ? " ps-msg-refused" : "");
    var span = document.createElement("span");
    span.className = "ps-bubble";
    /* Chữ người dùng gõ thì giữ nguyên văn (khối ``` của họ là nội dung, không phải chỉ dẫn vẽ
       hình); chỉ lời của máy mới qua `stripFigureFence`. */
    span.textContent = role === "user" ? text : stripFigureFence(text);
    if (role !== "user") { mountFigure(span, figure); richIn(span); }
    mathIn(span);
    wrap.appendChild(span);
    /* Giữ lại CHỮ NGUYÊN của lời máy trên khối bóng nói: KaTeX thay text node bằng span công thức nên
       `textContent` của bóng nói lúc đọc lại gấp ba chữ thật (defect đo 11-12) — bản demo cần đúng
       đoạn chữ này để nói, còn bản ứng dụng lấy theo id từ máy chủ. */
    if (role !== "user") wrap._psText = stripFigureFence(text);
    if (role !== "user") { appendSteps(wrap, steps); mountMenu(wrap, text); mountGuess(wrap, text); mountPages(wrap, text); }
    var time = document.createElement("span");
    time.className = "ps-time";
    var label = role === "user" ? "" : (urls.branches || {})[branch || ""] || "";
    time.textContent = nowText() + (label ? " · " + label : "");
    wrap.appendChild(time);
    if (role !== "user" && steps) mountCopy(wrap);          // bóng đang chờ thì chưa có gì để chép
    return wrap;
  }

  /* Lời AI viết kiểu Markdown: bảng "| x | y |" dựng thành bảng thật, "### Tiêu đề" và "**đậm**" bỏ ký hiệu.
     Mọi chữ vẫn đi qua `textContent`. */
  var TABLE_LINE_RE = /^\s*\|.*\|\s*$/;

  function tableOf(lines) {
    var table = document.createElement("table");
    table.className = "ps-table";
    lines.forEach(function (line, i) {
      if (/^\s*\|[\s:|-]+\|\s*$/.test(line)) return;             // dòng kẻ |---|---|
      var tr = document.createElement("tr");
      line.trim().replace(/^\||\|$/g, "").split("|").forEach(function (cell) {
        var td = document.createElement(i === 0 ? "th" : "td");
        td.textContent = cell.trim();
        tr.appendChild(td);
      });
      table.appendChild(tr);
    });
    return table;
  }

  function richIn(node) {
    if (!node || !node.ownerDocument || !node.appendChild) return node;
    var text = String(node.textContent || "");
    if (!/^\s*\|.*\|\s*$/m.test(text) && !/^#{1,6}\s/m.test(text) && text.indexOf("**") < 0) return node;
    var keep = [].slice.call(node.querySelectorAll ? node.querySelectorAll("img") : []);
    if (node.children && node.children.length > keep.length) return node;     // đã dựng công thức rồi
    var lines = text.replace(/\*\*([^*\n]+)\*\*/g, "$1").split("\n"), part = [], i = 0;
    while (node.firstChild) node.removeChild(node.firstChild);
    function flush() {
      if (part.length) node.appendChild(document.createTextNode(part.join("\n") + (i < lines.length ? "\n" : "")));
      part = [];
    }
    while (i < lines.length) {
      if (TABLE_LINE_RE.test(lines[i]) && i + 1 < lines.length && TABLE_LINE_RE.test(lines[i + 1])) {
        flush();
        var rows = [];
        while (i < lines.length && TABLE_LINE_RE.test(lines[i])) { rows.push(lines[i]); i += 1; }
        node.appendChild(tableOf(rows));
        continue;
      }
      part.push(lines[i].replace(/^#{1,6}\s+/, ""));
      i += 1;
    }
    flush();
    keep.forEach(function (im) { node.appendChild(im); });
    return node;
  }

  /* Nút "Chép": chữ nguyên của lời giải (công thức ở dạng gõ được), không phải chữ vỡ của KaTeX. */
  function mountCopy(wrap) {
    if (!wrap || !wrap._psText || wrap.querySelector(".ps-copy")) return wrap;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ps-copy";
    btn.title = "Chép lời này";
    btn.setAttribute("aria-label", "Chép lời này");
    btn.textContent = "Chép";
    wrap.appendChild(btn);
    return wrap;
  }

  function copyText(text, btn) {
    function done(ok) {
      btn.textContent = ok ? "Đã chép" : "Chưa chép được";
      window.setTimeout(function () { btn.textContent = "Chép"; }, 1500);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
      return;
    }
    var area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    area.remove();
    done(ok);
  }

  /* Bôi đen rồi Ctrl+C: đổi khối KaTeX về "$…$", nếu không chữ dán ra vỡ từng ký tự và lặp đôi. */
  function copyClean(event) {
    var sel = window.getSelection ? window.getSelection() : null;
    if (!sel || !sel.rangeCount || !event.clipboardData || !log || !log.contains(sel.anchorNode)) return;
    var part = sel.getRangeAt(0).cloneContents();
    var maths = part.querySelectorAll(".katex");
    if (!maths.length) return;
    [].forEach.call(maths, function (node) {
      var tex = node.querySelector('annotation[encoding="application/x-tex"]');
      if (tex) node.textContent = "$" + tex.textContent.trim() + "$";
    });
    [].forEach.call(part.querySelectorAll("button"), function (b) { b.remove(); });
    [].forEach.call(part.querySelectorAll(".ps-msg, .ps-bubble, tr"), function (b) { b.appendChild(document.createTextNode("\n")); });
    event.clipboardData.setData("text/plain", part.textContent.replace(/\n{3,}/g, "\n\n").trim());
    event.preventDefault();
  }

  function pad(n) { return (n < 10 ? "0" : "") + n; }

  /* Bóng nói và danh sách câu hỏi dựng chữ bằng `textContent`, nên `$...$` chưa ai render:
     KaTeX chỉ quét một lần lúc tải trang (`renderPageMath(document.body)` ở common.js), còn
     nút JS vừa gắn vào thì xuất hiện SAU lượt quét đó. Gọi lại theo từng nút —
     `renderPageMath` thay text node bằng span KaTeX chứ không nạp HTML người dùng gõ, nên quy
     tắc "không dựng HTML từ chữ người dùng" ở đầu tệp vẫn nguyên. */
  function mathIn(node) {
    if (node && window.renderPageMath) window.renderPageMath(node);
    linkIn(node);
    return node;
  }

  /* Địa chỉ đề thi có lời giải (tra_san._papers) thành chữ bấm được. Chỉ nhận đúng trang đề ngoài đã khai trong kho, chữ
     khác có "http" vẫn là chữ thường. */
  var PAPER_RE = /https:\/\/loigiaihay\.com\/[\w%.-]+\.html/;

  function linkIn(node) {
    if (!node || !node.textContent || !PAPER_RE.test(node.textContent) || !document.createTreeWalker) return;
    var walk = document.createTreeWalker(node, 4), texts = [];
    while (walk.nextNode()) if (PAPER_RE.test(walk.currentNode.nodeValue) && !walk.currentNode.parentNode.closest("a")) texts.push(walk.currentNode);
    texts.forEach(function (t) {
      var hit;
      while ((hit = PAPER_RE.exec(t.nodeValue))) {
        var rest = t.splitText(hit.index), a = document.createElement("a");
        t = rest.splitText(hit[0].length);
        a.href = hit[0];
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.className = "ps-paper";
        a.textContent = "Mở đề";
        rest.parentNode.replaceChild(a, rest);
      }
    });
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
    return String(window.essayText ? window.essayText(area, true) : (area.value || ""));
  }

  function chatClear(area) {
    editorClear(area);
    var q = quickBox();
    if (q) q.value = "";     // hai ô là MỘT câu hỏi: gửi xong thì xoá cả hai
    syncBoxLock();
  }

  /* Chỉ dọn ô soạn thảo — ✕ đỏ của từng ô phải xoá ĐÚNG ô của nó, không được nhân tiện xoá luôn
     ô kia như lượt gửi xong vẫn làm. */
  function editorClear(area) {
    area = area || byId("ps-chat-text");
    if (!area) return;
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
  /* Chữ đang về: chỉ cuộn theo khi em đang ở cuối khung, em kéo lên đọc lại thì để yên. */
  function scrollWith() { if (window.Steady && window.Steady.follow) window.Steady.follow(log); else scrollDown(); }

  /* Một nhịp chữ của thầy: dựng bản mới ở ngoài (bỏ khối hình và công thức còn dở) rồi chỉ vá chỗ khác vào bóng nói. Chữ thô
     `$…$` không bao giờ lên màn hình, công thức đã hiện thì đứng yên. */
  function speak(target, full, done) {
    var S = window.Steady, text = stripFigureFence(full);
    if (!S || !S.morph || !target.cloneNode) { target.textContent = text; richIn(target); mathIn(target); return; }
    var next = target.cloneNode(false);
    next.textContent = done ? text : S.whole(text);
    richIn(next);
    mathIn(next);
    S.morph(target, next);
  }

  /* Bộ soạn thảo của ô hỏi đáp, do essay_editor.js báo lên qua sự kiện `essay-editor`. */
  var chatEditor = null;

  /* Không có phím nào gửi câu hỏi (luật người dùng 09-12): Enter xuống dòng đúng như câu tự
     luận trong đề thi, chỉ nút "Gửi" mới nộp. Ở ô trần cũng vậy — `<textarea>` không nộp form
     bằng Enter, và ô này không có `name` nên không có đường nào khác. */

  /* ---- Hai ô là MỘT câu hỏi: ô nào có chữ thì ô kia nghỉ (yêu cầu 10-12) ----

     Khoá theo NỘI DUNG chứ không theo con trỏ: bấm vào ô rồi chưa gõ gì thì ô kia vẫn gõ được,
     còn khi đã có chữ thì học sinh không thể vô tình soạn dở hai câu cùng lúc. CKEditor thì khoá
     bằng cặp `enableReadOnlyMode`/`disableReadOnlyMode` (`disabled` không chạm tới ô đã nâng cấp
     — xem `setEditorReadOnly`), textarea trần và <input> thì bằng `disabled`.

     `waitLock` ghi lại lượt khoá lúc chờ câu trả lời: nếu không, một lần sync sau đó sẽ mở lại
     cái ô mà máy chủ đang giữ. */
  var waitLock = false;

  function boxHasText(area) {
    if (!area) return false;
    if (chatEditor) return String(chatText(area) || "").trim().length > 0;
    return String(area.value || "").trim().length > 0;
  }

  function markBox(inputId, hasText, off) {
    var el = byId(inputId);
    var wrap = el && el.closest ? el.closest(".ps-box") : null;
    if (!wrap) return;
    wrap.classList.toggle("ps-has-text", !!hasText);
    wrap.classList.toggle("ps-box-off", !!off);
  }

  /* CKEditor 5 bản này CẤM gán thẳng: `editor.isReadOnly = false` bắn CKEditorError
     "editor-isreadonly-has-no-setter" (đo trên máy thật 10-12), nên khoá/mở phải đi qua cặp
     API `enableReadOnlyMode`/`disableReadOnlyMode`. Mỗi luật giữ MỘT khoá riêng: CKEditor chỉ
     mở truly khi không còn khoá nào, nên hết chờ câu trả lời không mở nhầm ô mà học sinh
     đang gõ dở ở ô kia. */
  var LOCK_QUICK = "ps-khoa-o-tren";        // ô trên có chữ -> khoá ô soạn thảo (yêu cầu 10-12)
  var LOCK_WAIT = "ps-khoa-cho-tra-loi";    // đang chờ máy trả lời -> khoá cả hai ô

  function setEditorReadOnly(ed, flag, id) {
    if (!ed) return;
    try {
      if (typeof ed.enableReadOnlyMode === "function" && typeof ed.disableReadOnlyMode === "function") {
        if (flag) { ed.enableReadOnlyMode(id); } else { ed.disableReadOnlyMode(id); }
        return;
      }
      ed.isReadOnly = !!flag;                       // bản CKEditor không có API khoá: gán thẳng
    } catch (e) { /* editor đã bị gỡ khỏi trang */ }
  }

  function syncBoxLock() {
    if (waitLock) return;
    var q = quickBox();
    var area = byId("ps-chat-text");
    var quickHas = !!(q && String(q.value || "").trim());
    var editHas = boxHasText(area);
    if (q) q.disabled = editHas;
    if (area) area.disabled = quickHas;
    setEditorReadOnly(chatEditor, quickHas, LOCK_QUICK);
    markBox("ps-chat-quick", quickHas, editHas);
    markBox("ps-chat-text", editHas, quickHas);
  }

  /* Nút ✕ đặt NGOÀI ô nhập (con của `.ps-box`, không phải của <input>) nên ô bị khoá vẫn xoá
     được — đó chính là lối duy nhất để mở khoá lại ô kia. */
  function bindBoxRules() {
    var q = quickBox();
    var area = byId("ps-chat-text");
    if (q) q.addEventListener("input", syncBoxLock);
    if (area) {
      area.addEventListener("change", syncBoxLock);   // essay_editor báo mỗi lần editor đổi chữ
      area.addEventListener("input", syncBoxLock);
    }
    var qc = byId("ps-quick-clear");
    if (qc) qc.addEventListener("click", function () {
      if (q) q.value = "";
      syncBoxLock();
      if (q && !q.disabled) q.focus();
    });
    var ec = byId("ps-editor-clear");
    if (ec) ec.addEventListener("click", function () {
      editorClear(area);
      syncBoxLock();
      focusChat();
    });
    syncBoxLock();
  }

  /* Lúc chờ câu trả lời thì khoá cả ô: `disabled` chỉ chặn được textarea, editor phải chặn bằng
     khoá riêng (`LOCK_WAIT`) — nếu không học sinh gõ tiếp vào chỗ tưởng đã khoá. */
  function setChatLocked(locked) {
    waitLock = !!locked;
    var area = byId("ps-chat-text");
    if (area) area.disabled = locked;
    var q = quickBox();
    if (q) q.disabled = locked;   // ô nhanh cũng là ô gõ: khoá một chỗ thì phải khoá cả hai
    setEditorReadOnly(chatEditor, locked, LOCK_WAIT);
    if (!locked) syncBoxLock();
  }

  function focusChat() {
    if (chatEditor) {
      try { chatEditor.editing.view.focus(); return; } catch (e) { /* view chưa kịp dựng */ }
    }
    var area = byId("ps-chat-text");
    if (area && !area.disabled) area.focus();
  }

  /* ---- Dán công thức: ký hiệu toán trong clipboard hiện thành công thức, không thành chữ ----

     Học sinh copy biểu thức từ SGK, từ trang web hay từ bóng nói rồi dán vào ô này. Mặc định
     CKEditor coi đó là ký tự thường nên ô hiện nguyên "∫₀¹ (x² + 1) dx" hay "\frac{a+b}{2}".
     Bảng "Gợi ý ∑" không bị vậy vì chữ nó chèn đã nằm trong cặp $...$ và đi qua
     window.essayInsertMath (essay_editor.js dựng phần tử model `mathTex`, KaTeX vẽ tại chỗ, lúc
     ghi dữ liệu vẫn trả về đúng chuỗi $...$ nên bóng nói và máy chủ không đổi luật). Việc ở đây
     chỉ là nhận diện ký hiệu mà clipboard mang tới rồi bọc lại — gắn RIÊNG ô hỏi đáp, câu tự luận
     trong đề thi giữ nguyên lối dán cũ. */

  var SUPER = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6",
                "⁷": "7", "⁸": "8", "⁹": "9", "ⁿ": "n" };
  var SUB = { "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4", "₅": "5", "₆": "6",
              "₇": "7", "₈": "8", "₉": "9" };
  var FRAC = { "½": "\\frac{1}{2}", "⅓": "\\frac{1}{3}", "⅔": "\\frac{2}{3}", "¼": "\\frac{1}{4}",
               "¾": "\\frac{3}{4}", "⅕": "\\frac{1}{5}", "⅙": "\\frac{1}{6}", "⅛": "\\frac{1}{8}" };
  var SYM = {
    "∫": "\\int", "∬": "\\iint", "∭": "\\iiint", "∑": "\\sum", "∏": "\\prod", "∞": "\\infty",
    "√": "\\sqrt", "∛": "\\sqrt[3]", "≤": "\\le", "≥": "\\ge", "≠": "\\ne", "±": "\\pm",
    "∓": "\\mp", "×": "\\times", "÷": "\\div", "≈": "\\approx", "≡": "\\equiv", "∝": "\\propto",
    "⇒": "\\Rightarrow", "⇔": "\\Leftrightarrow", "→": "\\to", "←": "\\leftarrow",
    "↔": "\\leftrightarrow", "∈": "\\in", "∉": "\\notin", "⊂": "\\subset", "⊆": "\\subseteq",
    "⊃": "\\supset", "⊇": "\\supseteq", "∪": "\\cup", "∩": "\\cap", "∅": "\\varnothing",
    "∠": "\\angle", "⊥": "\\perp", "∥": "\\parallel", "△": "\\triangle", "∴": "\\therefore",
    "∵": "\\because", "⋅": "\\cdot", "π": "\\pi", "θ": "\\theta", "φ": "\\phi", "ϕ": "\\varphi",
    "λ": "\\lambda", "μ": "\\mu", "σ": "\\sigma", "ω": "\\omega", "Ω": "\\Omega", "α": "\\alpha",
    "β": "\\beta", "γ": "\\gamma", "δ": "\\delta", "Δ": "\\Delta", "Σ": "\\Sigma", "Π": "\\Pi",
    "Γ": "\\Gamma", "°": "^{\\circ}", "′": "'", "″": "''", "−": "-", "…": "\\ldots"
  };
  /* Ký hiệu mở đầu một cụm toán: chỉ cần clipboard có một ký tự này là đáng bọc công thức.
     Lấy thẳng phím của các bảng trên — tự viết dải trong regexp là sót, vì ¹²³ nằm ở Latin-1
     (U+00B9/B2/B3) chứ không cùng dải U+2070 với ⁰⁴-⁹ (lỗi người dùng thấy ngay: "x²" để nguyên). */
  function markClass(table) {
    return Object.keys(table).join("").replace(/[\\\]^-]/g, "\\$&");
  }
  var MATH_MARK = new RegExp("[" + markClass(SUPER) + markClass(SUB) + markClass(FRAC) + markClass(SYM) + "]");
  var LATEX_CMD = /\\[A-Za-z]+|[{}]/;
  var EXPR = /^[0-9A-Za-z_{}\[\]()^*\/.,;:=<>|+\- ]+$/;
  var SHORT = /^[A-Za-z]{1,3}$|^[+\-*\/=<>(),.\[\]^_|;:]+$|^-?[0-9]+([.,][0-9]+)?%?$|^-?[0-9]+[a-zA-Z]{1,2}$/;
  /* Mảnh mang HÌNH THỨC biểu thức (chữ ASCII kèm ngoặc/mũ/phân số): "sin(x)/x", "f'(x)" —
     không có ký hiệu toán nào nên không tự mở cụm, nhưng đứng cạnh cụm thì phải theo. */
  var SHAPE = /^[A-Za-z][A-Za-z0-9_()^*\/.'\-]{0,9}$/;

  /* Tên hàm viết chữ thường trong clipboard ("log2 8", "sin(x)") phải thành hàm LaTeX nghiêng
     đứng, nếu không KaTeX tô nghiêng từng chữ cái như biến số. */
  var TEX_FN = /(^|[^A-Za-z\\])(arcsin|arccos|arctan|log|ln|sin|cos|tan|cot|deg|max|min|lim|exp|det)(?![A-Za-z])/g;

  /* `{}` sau `^ _ } ]` hay sau chữ cái là NHÓM của lệnh LaTeX (phải giữ); `{}` đứng một mình
     giữa câu ("A = {1; 2; 3}", "hệ { x + y = 5 }") là dấu tập hợp — KaTeX ăn mất nếu không thoát. */
  function braceGroups(s) {
    return s.replace(/\{([^{}]*)\}/g, function (m, inner, off) {
      var before = off > 0 ? s.charAt(off - 1) : "";
      return before === "" || /[\s=;,(\[]/.test(before) ? "\\{" + inner + "\\}" : m;
    });
  }

  function texify(raw) {
    var s = braceGroups(raw)
      .replace(/√\s*\(([^()]*)\)/g, "\\sqrt{$1}")            // căn QUANH NGOẶC phải gói trước khi √ thành chữ
      .replace(/√\s*([A-Za-z0-9]+)/g, "\\sqrt{$1}")          // √x, √12
      .replace(/([A-Za-z0-9])\^(?!\{)([-+]?[A-Za-z0-9])(?![A-Za-z0-9])/g, "$1^{$2}")
      .replace(/([A-Za-z0-9])_(?!\{)([-+]?[A-Za-z0-9])(?![A-Za-z0-9])/g, "$1_{$2}");
    var out = "", i = 0, ch, table;
    while (i < s.length) {
      ch = s.charAt(i);
      table = SUPER[ch] ? SUPER : (SUB[ch] ? SUB : null);
      if (table) {
        var run = "";
        while (i < s.length && table[s.charAt(i)]) { run += table[s.charAt(i)]; i++; }
        out += (table === SUPER ? "^" : "_") + "{" + run + "}";
        continue;
      }
      if (FRAC[ch]) { out += FRAC[ch]; i++; continue; }
      if (SYM[ch]) { out += SYM[ch] + " "; i++; continue; }   // space: "\int" không nuốt ký tự sau
      out += ch;
      i++;
    }
    s = out.replace(/\s+/g, " ").replace(TEX_FN, "$1\\$2");
    return s.trim();
  }

  function isAnchor(w) {
    return MATH_MARK.test(w) || LATEX_CMD.test(w) || (/\^|_/.test(w) && EXPR.test(w));
  }
  function isExt(w) {
    // "Cho", "Nha" là TIẾNG (viết hoa đầu + chữ thường), không phải tên biến — để nó vào công
    // thức thì KaTeX in nghiêng cả từ, học sinh thấy chữ lạ trong ô.
    if (/^[A-Z][a-z]{1,2}$/.test(w)) return false;
    return SHORT.test(w) || (SHAPE.test(w) && /[()^*\/_']/.test(w));
  }

  /* Bọc các cụm toán trong một dòng dán thành $...$, chữ thường giữ nguyên. Trả về "" khi
     không có gì là toán (mặc định dán tiếp) hoặc khi nhiều dòng — dán nhiều dòng mà gộp về một
     đoạn thì mất ngắt đoạn, thà để CKEditor xử lý như trước. */
  /* Mảnh dán từ trang dùng MathJax/Word/ChatGPT viết công thức bằng `\(...\)` hay `\[...\]`
     (đo 23-12: đề hình chữ nhật dán vào ô Vẽ hình còn nguyên "\(ABCD\)"). Quy hết về `$...$` —
     khuôn duy nhất mà ô soạn thảo, bóng nói và máy chủ cùng hiểu. */
  function texDelims(text) {
    return String(text == null ? "" : text)
      .replace(/\\\(([\s\S]*?)\\\)/g, function (m, x) { return "$" + x.replace(/\s+/g, " ").trim() + "$"; })
      .replace(/\\\[([\s\S]*?)\\\]/g, function (m, x) { return "$" + x.replace(/\s+/g, " ").trim() + "$"; })
      .replace(/\$\$([^$]+)\$\$/g, function (m, x) { return "$" + x.replace(/\s+/g, " ").trim() + "$"; });
  }

  function mathify(text) {
    var src = texDelims(text).replace(/\r/g, "").trim();
    if (!src || /\n/.test(src)) return "";
    if (/\$[^$\n]+\$/.test(src)) return src;                  // clipboard đã mang $...$ sẵn
    var words = src.split(/\s+/), kind = [], i, j, w;
    for (i = 0; i < words.length; i++) {
      w = words[i];
      // Dấu câu dính mép ("3,14)" hay "(a)") không được ngăn mảnh đó nối theo cụm toán.
      var core = w.replace(/^[\(\[\{"'`]+/, "").replace(/[\).,;:!?\]"'`]+$/, "");
      kind.push(isAnchor(w) ? 2 : (isExt(w) || isExt(core) ? 1 : 0));
    }
    var moved = true;                                         // mảnh ngắn chỉ THEO cụm, không tự mở cụm
    while (moved) {
      moved = false;
      for (i = 0; i < kind.length; i++) {
        if (kind[i] === 1 && (kind[i - 1] === 2 || kind[i + 1] === 2)) { kind[i] = 2; moved = true; }
      }
    }
    /* Ngoặc mở trong cụm toán phải ôm trọn tới ngoặc đóng, không "{1; 2; 3}" bị dấu ";" chặt
       thành ba mảnh. Không đóng được trong dòng thì bỏ — đừng nuốt cả câu chữ thường. */
    for (i = 0; i < kind.length; i++) {
      if (kind[i] !== 2) continue;
      var depth = countBrackets(words[i]);
      if (depth <= 0) continue;
      var closed = -1;
      for (j = i + 1; j < kind.length && j - i <= 40; j++) {
        depth += countBrackets(words[j]);
        if (depth <= 0) { closed = j; break; }
      }
      if (closed < 0) continue;                               // không đóng ngoặc trong 40 mảnh tới
      for (j = i + 1; j <= closed; j++) kind[j] = 2;
      i = closed;
    }
    var parts = [], run = [];
    function flush() {
      if (!run.length) return;
      var chunk = run.join(" ");
      var lead = chunk.match(/^[-+*=,;<>\s]+/);
      if (lead) { parts.push(lead[0].trim()); chunk = chunk.slice(lead[0].length); }
      var tail = chunk.match(/[-+*=<>.,;:\s]+$/);
      var tailText = tail ? tail[0].trim() : "";
      if (tail) chunk = chunk.slice(0, chunk.length - tail[0].length);
      // Dấu chấm câu cuối dính thẳng vào sau "$"; dấu phép toán thì vẫn là chữ tách rời.
      var glue = tailText && /^[.,;:]$/.test(tailText) ? tailText : (tailText ? " " + tailText : "");
      var tex = texify(chunk);
      // Cụm hở đầu ("^{\circ}" đơn độc) làm KaTeX báo lỗi đỏ; cụm rỗng sau khi gọt thì để chữ.
      parts.push(tex && !/^[\^_|]/.test(tex) ? "$" + tex + "$" + glue : run.join(" "));
      run = [];
    }
    for (i = 0; i < kind.length; i++) {
      if (kind[i] === 2) run.push(words[i]);
      else { flush(); parts.push(words[i]); }
    }
    flush();
    var out = parts.join(" ");
    return out.indexOf("$") < 0 ? "" : out;
  }

  function countBrackets(w) {
    return (w.match(/[\({\[]/g) || []).length - (w.match(/[\)}\]]/g) || []).length;
  }

  function flatHtml(html) {
    if (!html) return "";
    return String(html).replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ")
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&")
      .replace(/&#(\d+);/g, function (m, d) { return String.fromCharCode(+d); });
  }

  /* MathML → LaTeX. Đo trên trình duyệt thật 10-12: Chrome **bỏ** `<annotation encoding=
     "application/x-tex">` khi copy, nên mã LaTeX gốc không nằm trong clipboard nữa — chỉ còn cây
     MathML (`<msubsup>`, `<mfrac>`, `<msqrt>`...). Đọc cây đó, đủ kết cấu SGK thường dùng. Phần tử
     lạ thì lấy chữ bên trong: thà thiếu một lệnh còn hơn mất cả công thức. */
  function mathmlTex(n) {
    var tag = String(n.tagName || "").toLowerCase();
    var ch = [].slice.call(n.childNodes);
    if (!tag) { return String(n.nodeValue == null ? "" : n.nodeValue); }
    function arg(i) { return ch[i] ? mathmlTex(ch[i]) : ""; }
    function inner() { return ch.map(mathmlTex).join(""); }
    if (tag === "msup") { return arg(0) + "^{" + arg(1) + "}"; }
    if (tag === "msub") { return arg(0) + "_{" + arg(1) + "}"; }
    if (tag === "msubsup" || tag === "munderover") { return arg(0) + "_{" + arg(1) + "}^{" + arg(2) + "}"; }
    if (tag === "munder") { return arg(0) + "_{" + arg(1) + "}"; }
    if (tag === "mfrac") { return "\\frac{" + arg(0) + "}{" + arg(1) + "}"; }
    if (tag === "msqrt") { return "\\sqrt{" + inner() + "}"; }
    if (tag === "mroot") { return "\\sqrt[" + arg(1) + "]{" + arg(0) + "}"; }
    if (tag === "mtext") { return "\\text{" + inner().trim() + "}"; }
    if (tag === "mtr") { return ch.map(mathmlTex).join(" & "); }
    if (tag === "mtable") { return ch.map(mathmlTex).join(" \\\\ "); }
    if (tag === "mover") {
      /* Mũi tên trên đầu đoạn thẳng (vectơ) và các dấu áo mũ: KaTeX không tự nhận ký tự. */
      var acc = { "→": "\\overrightarrow", "⇀": "\\overrightarrow", "\u02C6": "\\hat",
                  "\u00AF": "\\bar", "\u2219": "\\dot" }[arg(1).trim()];
      return acc ? acc + "{" + arg(0) + "}" : arg(0);
    }
    if (tag === "annotation" || tag === "annotation-xml") { return ""; }
    if (tag === "mpadded" || tag === "mphantom" || tag === "mspace") { return ""; }
    if (tag === "mrow" || tag === "math" || tag === "semantics" || tag === "mtd" || tag === "mstyle") {
      return inner();
    }
    return String(n.textContent || "");            // mo/mn/mi và mọi thứ lạ: lấy chữ
  }

  /* Phần tử chỉ để VẼ công thức thành glyph (không chứa mã nào khác): bỏ sạch khi đã có LaTeX. */
  var VISUAL_LAYER = ".katex-html, .MathJax_Preview, mjx-html, mjx-chtml, mjx-svg, mjx-assistive-mml, .mq-math-mode";

  /* Copy công thức từ trang web (SGK online, blog toán): thứ học sinh NHÌN thấy thì trình duyệt
     dán ra từng ký tự MỘT DÒNG — "∫\r\n0\r\n1\r\n(" — và lặp lại vì KaTeX giữ cả bản MathML lẫn
     bản vẽ. `mathify` cố tình bỏ qua đoạn nhiều dòng (giữ ngắt đoạn), nên CKEditor dán nguyên
     đống chữ vụn: đúng cái người dùng báo "paste vẫn chưa hoạt động" hôm 10-12.
     Đường đọc, ưu tiên từ chính xác nhất tới suy lại: (1) mã LaTeX gốc trong
     `<annotation encoding="application/x-tex">` — trang nào giữ được thì dùng ngay;
     (2) `<math alttext>`; (3) cây MathML qua `mathmlTex`. Trả "" khi mảnh dán không có công thức
     nào, để đường chữ thường lo tiếp. */
  function texFromHtml(html) {
    if (!html || !/<math|annotation|alttext/i.test(String(html))) return "";
    var doc;
    try { doc = new DOMParser().parseFromString(String(html), "text/html"); } catch (e) { return ""; }
    var host = doc && doc.body;
    if (!host || !host.querySelectorAll) return "";
    var found = 0;

    function replaceWhole(node, tex) {
      var clean = String(tex || "").replace(/\s+/g, " ").replace(/\$/g, "").trim();
      if (!node || !node.parentNode || !clean) return;
      node.parentNode.replaceChild(doc.createTextNode("\u0001" + clean + "\u0001"), node);
      found += 1;
    }
    /* Thay cả cụm `.katex`/`mjx-container`, KHÔNG phải mỗi `<math>`: để lại cụm vẽ thì chữ vẫn
       bị nhân đôi ngay sau công thức. `closest` lấy tổ tiên GẦN NHẤT nên phải thử lớp ngoài
       trước, `<math>` chỉ là phương án cuối cho trang dán thẳng MathML không có wrapper. */
    [].slice.call(host.querySelectorAll('annotation[encoding="application/x-tex"]')).forEach(function (an) {
      if (!an.isConnected) return;                       // cụm cha đã bị thay ở vòng trước
      replaceWhole(an.closest(".katex, mjx-container") || an.closest("math") || an.parentNode,
                   an.textContent);
    });
    [].slice.call(host.querySelectorAll("math[alttext]")).forEach(function (m) {
      if (!m.isConnected) return;
      replaceWhole(m.closest(".katex, mjx-container") || m, m.getAttribute("alttext"));
    });
    /* Vòng cuối chạy khi hai vòng trên trắng tay (Chrome cắt mất annotation): dựng LaTeX từ cây
       MathML rồi bỏ `texify` dịch nốt ký tự thường (∫, ≤, ²) — cùng bộ luật chữ mà ô gõ nhanh
       đang dùng, nên một biểu thức chỉ có MỘT cách dịch trên trang. */
    [].slice.call(host.querySelectorAll("math")).forEach(function (m) {
      if (!m.isConnected) return;                       // cụm cha đã bị thay ở vòng trước
      var tex = "";
      try { tex = texify(mathmlTex(m)); } catch (e) { return; }
      if (!tex) return;
      replaceWhole(m.closest(".katex, mjx-container") || m, tex);
    });
    if (!found) return "";
    /* Dọn lớp vẽ trên TOÀN mảnh dán: Chrome cắt mất span `.katex` cha khi copy nên glyph nằm ở
       một nhánh anh-em, không nằm trong `<math>` vừa thay — bỏ bước này thì công thức bị lặp lại
       thành chữ vụn ngay sau "$...$" (đo trên máy thật 10-12). */
    [].slice.call(host.querySelectorAll(VISUAL_LAYER)).forEach(function (v) {
      if (v.parentNode) v.parentNode.removeChild(v);
    });
    var out = "";
    String(host.textContent || "").split("\u0001").forEach(function (chunk, i) {
      out += i % 2 ? " $" + chunk.trim() + "$ " : chunk.replace(/\u00a0/g, " ");
    });
    return out.replace(/\s+/g, " ").trim();
  }

  function attachMathPaste(editor, opts) {
    opts = opts || {};
    var root = null;
    try { root = editor.editing.view.getDomRoot(); } catch (e) { return; }
    if (!root || root.__mathPasteBound) return;
    root.__mathPasteBound = 1;
    /* Capture trên ô soạn thảo: listener này chạy TRƯỚC pipeline dán của CKEditor (đăng ở pha
       nổi bọt), nên stopImmediatePropagation chặn được nó chèn chữ thô. Không chặn
       clipboardInput — plugin đó còn lo ảnh kéo-thả mà trang này không đụng tới. */
    root.addEventListener("paste", function (event) {
      if (editor.isReadOnly || !event.clipboardData) return;
      if ((opts.image || takePastedImage)(event)) return;   // ảnh dán vào = một lượt đính kèm
      var html = event.clipboardData.getData("text/html");
      var plainRaw = event.clipboardData.getData("text/plain") || "";
      /* `\(...\)` nhiều dòng (đề chép từ trang MathJax): `mathify` bỏ qua chuỗi nhiều dòng nên
         CKEditor sẽ dán nguyên ký hiệu — đi đường từng dòng như ô Vẽ hình. */
      if (opts.lines || (/\\[(\[]/.test(plainRaw) && /\n/.test(plainRaw.trim()))) {
        /* Ô "Vẽ hình": chép NHIỀU dòng (lời giải copy từ bóng nói) vẫn phải ra công thức từng
           dòng — `mathify` một mình bỏ qua chuỗi nhiều dòng. */
        var whole = texFromHtml(html) || event.clipboardData.getData("text/plain") || flatHtml(html);
        if (!String(whole || "").trim()) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        insertMathLines(editor, whole);
        return;
      }
      /* Mã LaTeX gốc (nếu mảnh dán đến từ trang web có KaTeX/MathJax) thắng mọi đường khác; không
         có thì mới tới chữ thường: plain text, hoặc HTML làm phẳng — Word dán công thức thường
         trống plain nên phải đọc html. */
      var wrapped = texFromHtml(html) || mathify(event.clipboardData.getData("text/plain") || flatHtml(html));
      if (!wrapped) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (window.essayInsertMath && window.essayInsertMath(editor, wrapped)) return;
      // Schema `mathTex` chưa kịp cài (essay_editor.js lỗi bước render): dán chữ, đừng mất nội dung.
      editor.model.change(function (w) {
        var pos = editor.model.document.selection.getFirstPosition();
        w.insertText(wrapped, pos);
      });
    }, true);
  }

  /* Cùng bộ luật đọc mã LaTeX, nhưng cho ô CHỮ thường: `<input>` gõ nhanh ở trên và textarea
     dự phòng khi CKEditor không tải được. Hai ô này không có chỗ vẽ công thức nên chỉ ghi
     nguyên văn `$...$` — bóng nói và server vẫn hiểu đúng khuôn đó. Chỉ can thiệp khi mảnh dán
     THẬT sự mang công thức, còn lại mặc định trình duyệt dán chữ. */
  function attachPlainPaste(el) {
    if (!el || el.__plainPasteBound) return;
    el.__plainPasteBound = 1;
    el.addEventListener("paste", function (event) {
      if (!event.clipboardData) return;
      if (takePastedImage(event)) return;      // dán ảnh chụp bài tập = gửi lên /dinh-kem
      var clean = texFromHtml(event.clipboardData.getData("text/html"));
      var plain = clean || event.clipboardData.getData("text/plain") || "";
      var big = el === quickBox() ? byId("ps-chat-text") : null;
      if (big && window.essayWrite && /\n\s*\S/.test(plain.trim())) {
        /* Đề nhiều dòng: ô một dòng sẽ dồn a) b) c) thành một mạch, nên chuyển sang ô soạn thảo. */
        event.preventDefault();
        var before = String(el.value || "").trim();
        el.value = "";
        window.essayWrite(big, (before ? before + "\n" : "") + plain.trim());
        syncBoxLock();
        chatNotice("Đề có nhiều dòng nên máy đã chuyển xuống ô soạn thảo bên dưới. Em xem lại rồi bấm Gửi.", false);
        return;
      }
      if (!clean) return;
      event.preventDefault();
      var val = String(el.value || "");
      var from = el.selectionStart == null ? val.length : el.selectionStart;
      var to = el.selectionEnd == null ? val.length : el.selectionEnd;
      el.value = val.slice(0, from) + clean + val.slice(to);
      try { el.setSelectionRange(from + clean.length, from + clean.length); } catch (e) { /* input number */ }
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  /* ===== Ctrl+V ở ô "Vẽ hình" (yêu cầu 23-12): cùng logic với ô "Hỏi đáp toán" =====
     Ba thứ học sinh hay dán, đi đúng ba đường của ô hỏi đáp:
     (1) ẢNH chụp đề (Zalo, Print Screen) → cùng lối đọc tệp `/dinh-kem` (hoặc cầu nối Pages
         `DemoAI.attach`) mà nút "Đính kèm tập tin" dùng; chữ đọc được chép thẳng vào ô;
     (2) công thức copy từ trang web (KaTeX/MathJax/MathML) → `texFromHtml`, không ra chữ vụn;
     (3) chữ thường mang ký hiệu (x², √, ⁴) → giữ, chỉ quy về cách viết bộ vẽ đọc được.
     Khác ô hỏi đáp ở đúng một chỗ: ô này là textarea THƯỜNG và đề đi vào bộ dựng hình
     (`figure_rules`/`figure_fn`) chứ không lên màn hình KaTeX, nên `$...$` được đổi về chữ toán
     viết tay ("y = x^2 - 4x + 3", "(2x+1)/(x-3)") thay vì để nguyên mã LaTeX. */
  var DRAW_IMG_READING = "Đang đọc chữ trong ảnh vừa dán...";
  var DRAW_IMG_DONE = "Đã chép đề từ ảnh vào ô. Em xem lại rồi bấm \"Vẽ hình\" nhé.";
  var DRAW_IMG_BAD = "Không đọc được chữ trong ảnh này. Em gõ đề vào ô nhé.";
  var DRAW_IMG_OFF = "Trang này chưa đọc được ảnh dán vào. Em gõ đề vào ô nhé.";
  var DRAW_IMG_WAIT = "Ảnh trước còn đang đọc, em chờ giây lát nhé.";

  /* Lệnh LaTeX → ký tự: lật ngược bảng SYM (một nguồn luật cho cả hai chiều) rồi thêm các
     tên dài hay gặp. Lệnh không có trong bảng thì bỏ tên lệnh, giữ phần chữ. */
  var TEX_CHAR = (function () {
    var map = { leq: "≤", geq: "≥", neq: "≠", cdot: "·", circ: "°", degree: "°", ne: "≠",
                le: "≤", ge: "≥", lt: "<", gt: ">", quad: " ", qquad: " ", varnothing: "∅",
                emptyset: "∅", hat: "", bar: "", vec: "" };
    Object.keys(SYM).forEach(function (ch) {
      var m = /^\\([A-Za-z]+)$/.exec(SYM[ch]);
      if (m && m[1] !== "sqrt" && !map.hasOwnProperty(m[1])) map[m[1]] = ch;
    });
    return map;
  })();

  function texGroup(x) {
    var t = String(x || "").trim();
    return /^[A-Za-z0-9.,]+$/.test(t) || t.length <= 1 ? t : "(" + t + ")";
  }

  /** Một cụm LaTeX → chữ toán viết tay. Đi từ cặp ngoặc TRONG CÙNG ra ngoài cho tới khi đứng. */
  function texPlain(tex) {
    var s = String(tex || "").replace(/\\\{/g, "\u0002").replace(/\\\}/g, "\u0003");
    s = s.replace(/\\(?:left|right|displaystyle|limits)\b/g, "").replace(/\\[,;:!]/g, " ")
      .replace(/\\\\/g, "; ").replace(/&/g, " ").replace(/\^\s*\{\s*\\circ\s*\}/g, "°")
      .replace(/\^\s*\\circ\b/g, "°");
    for (var k = 0, prev = ""; k < 12 && prev !== s; k++) {
      prev = s;
      s = s.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, function (m, a, b) {
          return texGroup(a) + "/" + texGroup(b);
        })
        .replace(/\\sqrt\s*\[([^\]]*)\]\s*\{([^{}]*)\}/g, function (m, n, x) {
          return (String(n).trim() === "3" ? "∛" : "√[" + String(n).trim() + "]") + texGroup(x);
        })
        .replace(/\\sqrt\s*\{([^{}]*)\}/g, function (m, x) { return "√" + texGroup(x); })
        .replace(/\\(?:overrightarrow|vec)\s*\{([^{}]*)\}/g, "vectơ $1")
        .replace(/\\(?:widehat|angle)\s*\{([^{}]*)\}/g, "góc $1")
        .replace(/\\(?:text|mathrm|mathbf|mathit|operatorname|overline|bar|hat|textbf)\s*\{([^{}]*)\}/g, "$1")
        .replace(/\^\s*\{([^{}]*)\}/g, function (m, x) { return "^" + texGroup(x); })
        .replace(/_\s*\{([^{}]*)\}/g, function (m, x) { return "_" + texGroup(x); });
    }
    s = s.replace(/\\([A-Za-z]+)\s?/g, function (m, cmd) {
      return TEX_CHAR.hasOwnProperty(cmd) ? TEX_CHAR[cmd] + (/^[a-z]/.test(TEX_CHAR[cmd]) ? " " : "") : "";
    });
    s = s.replace(/[{}]/g, "").replace(/\u0002/g, "{").replace(/\u0003/g, "}");
    /* `texify` đệm một khoảng sau mỗi ký hiệu nó dịch ("x− 3" → "x- 3"): dấu đứng sát chữ bên
       trái thì cũng phải sát chữ bên phải, còn "x^2 - 4x" có khoảng hai bên thì giữ nguyên. */
    return s.replace(/\s+([\^_])/g, "$1").replace(/(\S)([-+=])\s+/g, "$1$2")
      .replace(/\s+/g, " ").trim();
  }

  /** Chữ dán cho ô "Vẽ hình": `$...$` → chữ toán, chỉ số trên/dưới Unicode → ^n/_n. */
  function drawPlain(text) {
    var s = texDelims(text).replace(/\r/g, "");
    s = s.replace(/\$\$([^$]+)\$\$|\$([^$\n]+)\$/g, function (m, a, b) { return texPlain(a || b); });
    var out = "", i = 0, ch;
    while (i < s.length) {
      ch = s.charAt(i);
      var table = SUPER[ch] ? SUPER : (SUB[ch] ? SUB : null);
      /* ² và ³ để nguyên: `figure_fn` đọc thẳng được, và học sinh đọc lại ô cũng dễ hơn. */
      if (table && ch !== "²" && ch !== "³") {
        var run = "";
        while (i < s.length && table[s.charAt(i)]) { run += table[s.charAt(i)]; i++; }
        out += (table === SUPER ? "^" : "_") + (run.length > 1 ? "(" + run + ")" : run);
        continue;
      }
      out += ch;
      i++;
    }
    return out.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim();
  }

  function drawPasteStatus(text, isError) {
    var node = byId("ps-draw-status");
    if (!node) return;
    node.textContent = text || "";
    if (node.classList) node.classList.toggle("is-error", !!isError);
    node.hidden = !text;
  }

  function drawInsert(el, text, from, to) {
    var val = String(el.value || "");
    if (from == null) from = val.length;
    if (to == null) to = from;
    var add = String(text || "");
    el.value = val.slice(0, from) + add + val.slice(to);
    try { el.setSelectionRange(from + add.length, from + add.length); } catch (e) { /* ô ẩn */ }
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  var drawReading = false;
  var drawEditor = null;      // CKEditor của ô "Vẽ hình" (khi essay_editor.js dựng được)

  /** Chữ đọc từ tệp → một đề liền mạch (vẫn là chữ thô, chưa đổi ký hiệu). */
  function fileLines(raw) {
    var s = String(raw || "").replace(/\r/g, "");
    if (s.indexOf("=== ") === 0) {
      var body = s.indexOf("\n\n");
      s = body >= 0 ? s.slice(body + 2) : "";
    }
    s = s.replace(/\n?=== HẾT NỘI DUNG FILE ===\s*$/, "").replace(/^Trang \d+$/gm, "");
    return s.split(/\n+/).map(function (l) { return l.trim(); }).filter(Boolean).join(" ");
  }

  /**
   * Chèn chữ (có thể nhiều dòng) vào CKEditor, mỗi dòng đi qua `mathify` như ô Hỏi đáp: cụm toán
   * thành công thức đã vẽ, chữ thường giữ nguyên; giữa hai dòng là ngắt dòng mềm.
   */
  function insertMathLines(editor, text) {
    var lines = texDelims(text).replace(/\r/g, "").split("\n")
      .map(function (l) { return l.trim(); }).filter(Boolean);
    if (!lines.length) return;
    editor.model.change(function (w) {
      lines.forEach(function (line, i) {
        if (i) {
          if (editor.commands && editor.commands.get && editor.commands.get("shiftEnter")) {
            editor.execute("shiftEnter");
          } else {
            editor.model.insertContent(w.createText(" "));
          }
        }
        var wrapped = /\$[^$]+\$/.test(line) ? line : (mathify(line) || line);
        if (!(window.essayInsertMath && window.essayInsertMath(editor, wrapped))) {
          editor.model.insertContent(w.createText(wrapped));
        }
      });
    });
  }

  /** Ảnh dán vào ô "Vẽ hình": đọc chữ qua đúng lối đính kèm của ô hỏi đáp rồi đưa cho `sink`
      (`lock(on)`, `insert(text)`, `hint()`) — một mạch cho cả CKEditor lẫn textarea dự phòng. */
  function drawReadImage(file, sink) {
    if (drawReading) { drawPasteStatus(DRAW_IMG_WAIT, false); return; }
    if (!attachReady()) { drawPasteStatus(DRAW_IMG_OFF, true); return; }
    drawReading = true;
    sink.lock(true);
    drawPasteStatus(DRAW_IMG_READING, false);
    function done(text, message) {
      drawReading = false;
      sink.lock(false);
      var clean = fileLines(text);
      if (!clean) { drawPasteStatus(message || DRAW_IMG_BAD, true); return; }
      sink.insert(clean);
      drawPasteStatus(DRAW_IMG_DONE, false);
    }
    var hint = "Vẽ hình. " + sink.hint();
    if (attachViaBridge()) {
      window.DemoAI.attach(file, hint, function (data) {
        data = data || {};
        done(data.ok ? (data.block || data.text) : "", data.detail || data.message || data.error);
      }, function () { done("", DRAW_IMG_BAD); });
      return;
    }
    var form = new FormData();
    form.append("csrf_token", csrf());
    form.append("file", file);
    form.append("text", hint);
    fetch(urls.attach, {
      method: "POST", body: form, credentials: "same-origin",
      headers: { "X-CSRF-Token": csrf() }
    }).then(function (resp) {
      return resp.json().catch(function () { return {}; });
    }).then(function (data) {
      data = data || {};
      done(data.ok ? data.text : "", data.message || data.error);
    }).catch(function () { done("", DRAW_IMG_BAD); });
  }

  /** Sink cho CKEditor ô "Vẽ hình": khoá bằng chế độ chỉ đọc có khoá riêng (không gỡ khoá của
      người khác), chèn qua `insertMathLines` nên chữ từ ảnh cũng hiện công thức. */
  function editorSink(editor) {
    return {
      lock: function (on) {
        try {
          if (on) editor.enableReadOnlyMode("ps-draw-ocr");
          else editor.disableReadOnlyMode("ps-draw-ocr");
        } catch (e) { /* bản CKEditor cũ */ }
      },
      insert: function (text) {
        insertMathLines(editor, text);
        try { editor.editing.view.focus(); } catch (e) { /* view chưa dựng */ }
      },
      hint: function () { return window.essayText ? window.essayText(byId("ps-draw-text")) : ""; }
    };
  }

  function drawEditorImage(editor) {
    return function (event) {
      var file = pasteImage(event);
      if (!file) return false;
      event.preventDefault();
      if (event.stopImmediatePropagation) event.stopImmediatePropagation();
      drawReadImage(file, editorSink(editor));
      return true;
    };
  }

  /* personal_hub.js (nút Vẽ hình, chip mẫu, thư viện hình) đọc/ghi ô qua đây: có CKEditor thì
     đề nằm trong editor dưới dạng `$...$`, còn bộ vẽ cần chữ toán viết tay. */
  window.PSDraw = {
    text: function () {
      var area = byId("ps-draw-text");
      if (!area) return "";
      var raw = drawEditor && window.essayText ? window.essayText(area) : String(area.value || "");
      if (drawEditor && window.essayText && /biểu\s*đồ/i.test(raw)) raw = window.essayText(area, true);
      var plain = drawPlain(raw);
      /* Biểu đồ: mỗi dòng (mỗi hàng của bảng) là một số liệu, gộp dòng thì các hàng dính vào nhau. */
      if (/biểu\s*đồ/i.test(plain)) plain = plain.replace(/\s*\n\s*/g, "; ");
      return plain.replace(/\s+/g, " ").trim();
    },
    write: function (text) {
      var area = byId("ps-draw-text");
      if (!area) return;
      if (!drawEditor) { area.value = String(text || ""); area.focus(); return; }
      try {
        drawEditor.setData("");
        insertMathLines(drawEditor, text);
        drawEditor.editing.view.focus();
      } catch (e) { if (window.essayWrite) window.essayWrite(area, text); }
    }
  };

  function attachDrawPaste(el) {
    if (!el || el.__drawPasteBound) return;
    el.__drawPasteBound = 1;
    el.addEventListener("paste", function (event) {
      if (!event.clipboardData || el.disabled) return;
      var from = el.selectionStart == null ? String(el.value || "").length : el.selectionStart;
      var to = el.selectionEnd == null ? from : el.selectionEnd;
      var file = pasteImage(event);
      if (file) {
        event.preventDefault();
        drawReadImage(file, {
          lock: function (on) { el.readOnly = on; },
          hint: function () { return String(el.value || ""); },
          insert: function (text) {
            var val = String(el.value || "");
            /* Đề chép vào không dính liền vào chữ đang gõ. */
            var lead = from > 0 && !/\s$/.test(val.slice(0, from)) ? " " : "";
            drawInsert(el, lead + drawPlain(text), from, to);
            try { el.focus(); } catch (e) { /* trình duyệt cũ */ }
          }
        });
        return;
      }
      if (el.readOnly) return;
      var html = event.clipboardData.getData("text/html");
      var plain = event.clipboardData.getData("text/plain") || "";
      var tex = texFromHtml(html);
      var raw = tex || plain || flatHtml(html);
      var clean = drawPlain(raw);
      /* Chữ thường không đổi gì thì để trình duyệt dán: giữ nguyên Ctrl+Z của textarea. */
      if (!clean || (!tex && clean === plain.replace(/\r/g, "").trim() && plain)) return;
      event.preventDefault();
      drawInsert(el, clean, from, to);
    });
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
      var clean = stripFigureFence(answer);
      target.classList.remove("text-muted");
      target.textContent = clean;
      target.parentNode.classList.remove("ps-msg-refused");
      mathIn(target);
      recordTurn("bot", clean);
      var stamp = pending.querySelector(".ps-time");
      if (stamp) stamp.textContent = nowText();
      scrollDown();
      return true;
    });
    if (!sent) {
      pending.querySelector(".ps-bubble").textContent =
        "Không gửi được câu hỏi. Bạn thử lại sau nhé.";
    } else {
      recordTurn("user", text);   // câu chưa rời trang thì chưa có gì để cất vào lịch sử
    }
    var area = byId("ps-chat-text");
    if (area) chatClear(area);
    return true;
  }

  /* ===== Đính kèm File/Tập tin cho MỘT lượt hỏi (yêu cầu 13-12) =====
     Server đã đủ hai đầu từ lâu: `/dinh-kem` đọc tệp thành phiếu (ảnh → Tesseract, .docx/PDF
     giữ công thức), `/hoi` nhận phiếu qua field `attach` rồi đặt khối chữ của tệp TRƯỚC câu hỏi
     (`chat_attach`, `personal_chat.ask_prepare`). Thứ thiếu là đúng đoạn này: `input file` không
     có listener nào, nên học sinh bấm "Đính kèm tập tin", chọn xong ảnh rồi... không thấy gì,
     câu hỏi vẫn chỉ mang chữ — model đành trả lời "Do ảnh chưa được gửi" (defect 14-12). */
  var ATTACH_READING = "Đang đọc File/Tập tin...";   // cùng chữ với chat_attach.READING
  var ATTACH_BAD = "Không đọc được File/Tập tin này.";  // cùng chữ với ATTACH_BAD của route
  var ATTACH_WAIT = "Máy đang đọc File/Tập tin, em gửi câu hỏi sau giây lát nhé.";
  var ATTACH_DROP = "Thả File/Tập tin vào đây để đính kèm.";
  var attachId = "";
  /* Bản Pages không có Flask nên không có PHIẾU: thứ nhận được từ cầu nối là KHỐI CHỮ đã đọc
     (`chat_attach.block()` dựng trên máy), đưa thẳng vào lượt hỏi. Máy thật thì để trống. */
  var attachBlock = "";
  var attachBusy = false;

  /* Cầu nối Pages (`static/js/demo_ai.js`) có đọc tệp được không — kiểm từng nấc vì trang tĩnh chưa
     trỏ `window.DEMO_AI_PROXY_URL`, hoặc Worker bản cũ chưa có `/api/attach`, thì phải rơi về lối
     cũ thay vì bấm nút rồi im lặng. */
  function attachViaBridge() {
    return demoOnline() && !!window.DemoAI.attach;
  }

  /* Trang này có lối đọc tệp thật không. Trang tĩnh mà thiếu cầu nối (hoặc cầu nối bản cũ chưa có
     `/api/attach`) thì TUYỆT ĐỐI đừng rơi về `urls.attach`: `/hoc-tap-ca-nhan/dinh-kem` trên Pages
     chỉ là một liên kết 404, bấm vào mất tệp mà không có lời nào. */
  function attachReady() {
    if (attachViaBridge()) return true;
    return !!urls.attach && !(box && box.getAttribute("data-demo-user") === "1");
  }

  /* Hàng "Đính kèm" vẽ khi trang có lối đọc tệp thật: máy thật (route `/dinh-kem`) hoặc Pages đã
     nối cầu nối có `/api/attach`. Mọi hàm ở dưới phải sống được khi trang thiếu cả năm phần tử. */
  function attachParts() {
    var input = byId("ps-attach-file");
    if (!input) return null;
    return {
      input: input,
      label: byId("ps-attach-label"),
      chip: byId("ps-attach-chip"),
      clear: byId("ps-attach-clear"),
      note: byId("ps-attach-note")
    };
  }

  /** Vẽ lại chip + note. `state`: "busy" (đang đọc) | "ok" | "err" | "idle" (chưa chọn gì). */
  function attachPaint(p, state, chipText, noteText) {
    if (!p) return;
    if (p.chip) {
      p.chip.textContent = chipText || "";
      p.chip.hidden = !chipText;
      p.chip.classList.toggle("is-busy", state === "busy");
      p.chip.classList.toggle("is-err", state === "err");
    }
    if (p.clear) p.clear.hidden = !chipText || state === "busy";
    if (p.note) {
      p.note.textContent = noteText || "";
      p.note.hidden = !noteText;
    }
    /* Đang đọc thì khoá nhãn lại: OCR vài trang mất hàng chục giây, chọn file đè giữa lúc đó là
       hai lượt đọc tranh nhau một chip. */
    if (p.label) p.label.classList.toggle("is-off", state === "busy");
  }

  /* Tải lại trang giữa chừng: phiếu tệp còn hạn 30 phút trên máy chủ, giữ lại để hỏi tiếp "câu 2 thì sao". */
  var ATTACH_KEY = "ps-tep", attachExtra = "";

  function attachKeep(name, note) {
    try {
      if (!name) { window.sessionStorage.removeItem(ATTACH_KEY); return; }
      window.sessionStorage.setItem(ATTACH_KEY, JSON.stringify({
        id: attachId, name: name, note: note || "", who: box ? box.getAttribute("data-who") || "" : "", until: Date.now() + 28 * 60000
      }));
    } catch (e) { /* trình duyệt chặn bộ nhớ */ }
  }

  function attachRestore() {
    var kept = null;
    try { kept = JSON.parse(window.sessionStorage.getItem(ATTACH_KEY) || "null"); } catch (e) { kept = null; }
    if (!kept || !kept.id || !attachParts() || kept.until < Date.now() || kept.who !== (box ? box.getAttribute("data-who") || "" : "")) return;
    attachId = kept.id;
    attachPaint(attachParts(), "ok", kept.name, kept.note);
  }

  function attachReset() {
    attachKeep("");
    attachId = "";
    attachBlock = "";
    attachBusy = false;
    var p = attachParts();
    if (p && p.input) p.input.value = "";
    attachPaint(p, "idle", "", "");
  }

  /** Vẽ kết quả đọc tệp lên hàng đính kèm — dùng chung cho cả phiếu máy lẫn khối chữ Pages. */
  function attachDone(p, name, ok, note, tip, message) {
    attachBusy = false;
    if (!ok) {
      attachPaint(p, "err", name + " · không đọc được", message || ATTACH_BAD);
      return;
    }
    /* `note` (đọc được mấy trang, có soi hình không) và `tip` (ảnh chụp có thể sót phân số
       chồng) là chữ server viết — JS chỉ nối, không tự dịch. */
    attachPaint(p, "ok", name, [attachExtra, note, tip].filter(Boolean).join(" "));
    if (attachId) attachKeep(name, note);
    attachExtra = "";
  }

  /**
   * Gửi tệp lên `/dinh-kem`, giữ lại `attach_id` cho lượt hỏi. `hint` = chính chữ học sinh đang
   * gõ: mọi bộ đọc hình vẽ tự mở theo từ khoá, mà ảnh chụp biểu đồ thì trong ảnh không có chữ
   * "biểu đồ" nào — thiếu hint là bộ đọc cột nằm im (đo 13-12).
   */
  function attachUpload(p, file) {
    if (!file) return;
    var bridge = attachViaBridge();
    if (!attachReady()) return;
    attachBusy = true;
    attachId = "";
    attachBlock = "";
    var name = file.name || "Tập tin";
    attachPaint(p, "busy", name + " · đang đọc", ATTACH_READING);
    var hint = questionText(byId("ps-chat-text")) || "";

    if (bridge) {
      /* Trang tĩnh: cầu nối chịu luôn chuyện đăng nhập và cỡ tệp, nên JS chỉ việc vẽ kết quả.
         Không gửi `csrf_token` ở đây — Pages không có Flask để mà kiểm, và Worker không có route
         `/dinh-kem`. */
      window.DemoAI.attach(file, hint, function (data) {
        data = data || {};
        if (!data.ok || !data.block) {
          attachDone(p, name, false, "", "", data.detail || data.message || data.error);
          return;
        }
        attachBlock = data.block;
        attachDone(p, name, true, data.note, data.tip);
      }, function (code) {
        attachDone(p, name, false, "", "", code === "offline" || code === "network"
                   ? ATTACH_BAD : (code || ATTACH_BAD));
      });
      return;
    }

    var form = new FormData();
    form.append("csrf_token", csrf());
    form.append("file", file);
    form.append("text", hint);
    fetch(urls.attach, {
      method: "POST", body: form, credentials: "same-origin",
      headers: { "X-CSRF-Token": csrf() }
    }).then(function (resp) {
      if (resp.status === 413) return { message: "Tệp này lớn quá mức máy nhận được. Em chụp lại nhỏ hơn hoặc cắt bớt trang rồi gửi nhé." };
      return resp.json().catch(function () { return {}; });
    }).then(function (data) {
      if (!data || !data.ok || !data.attach_id) {
        attachDone(p, name, false, "", "", (data && (data.message || data.error)));
        return;
      }
      attachId = data.attach_id;
      attachDone(p, name, true, data.note, data.tip);
    }).catch(function () {
      attachBusy = false;
      attachPaint(p, "err", name + " · không gửi được", ATTACH_BAD);
    });
  }

  /**
   * Đang đọc tệp mà gửi câu hỏi thì PHIẾU CHƯA TỒN TẠI: lượt hỏi không mang phiếu, model lại trả
   * "Do ảnh chưa được gửi" — đúng kịch bản học sinh chọn ảnh xong gõ câu hỏi nhanh hơn OCR kịp
   * đọc (defect 14-12). Giữ lượt hỏi lại, nói ngay trên hàng đính kèm, chữ vẫn nằm nguyên trong ô.
   */
  function attachHold() {
    if (!attachBusy) return false;
    var p = attachParts();
    if (p && p.note) { p.note.textContent = ATTACH_WAIT; p.note.hidden = false; }
    return true;
  }

  /**
   * Ảnh nằm trong mảnh dán (Ctrl+V sau khi chụp bằng Zot/Print Screen, hoặc kéo file ảnh vào ô):
   * clipboard chỉ cho ra MỘT `File`, mà `/dinh-kem` nhận đúng loại đó — nên ảnh dán đi cùng một
   * đường với nút "Đính kèm tập tin". `getAsFile()` là lối duy nhất lấy được tệp của mục dán.
   */
  function pasteImage(event) {
    var cd = event && event.clipboardData;
    if (!cd) return null;
    var file = (cd.files && cd.files.length) ? cd.files[0] : null;
    if (!file && cd.items) {
      for (var i = 0; i < cd.items.length; i++) {
        var it = cd.items[i];
        if (it && it.kind === "file" && /^image\//i.test(it.type || "")) {
          file = it.getAsFile ? it.getAsFile() : null;
          if (file) break;
        }
      }
    }
    return file && /^image\//i.test(file.type || "") ? file : null;
  }

  /**
   * Dán ảnh THÌ KHÔNG cho trình soạn thảo nhúng ảnh: CKEditor có thể cắm nguyên chuỗi
   * `data:image/png;base64,` dài hàng trăm kB vào câu hỏi — câu hỏi thành rác mà máy vẫn không đọc
   * ra ảnh. Trả `true` khi mảnh dán là ảnh (đã chặn), kể cả khi trang không có chỗ chứa.
   */
  function takePastedImage(event) {
    var file = pasteImage(event);
    if (!file) return false;
    var p = attachParts();
    /* Trang không có lối đọc tệp thì trả `false` để mẩu dán đi tiếp đường cũ: nuốt ảnh xuống mà
       không gửi đi đâu cả là cách im lặng nhất để làm học sinh mất bài. */
    if (!p || !attachReady()) return false;
    if (event.preventDefault) event.preventDefault();
    attachUpload(p, file);
    return true;
  }

  /** Mảnh kéo có phải TỆP không (`types` là danh sách đọc được, `files` thì không). Kéo chữ chọn
      vụng cũng nổ dragover, nên phải dò cờ "Files" rồi mới can thiệp. */
  function dropFiles(event) {
    var dt = event && event.dataTransfer;
    if (!dt || !dt.types) return null;
    for (var i = 0; i < dt.types.length; i++) {
      if (dt.types[i] === "Files") return dt;
    }
    return null;
  }

  function bindAttach() {
    var p = attachParts();
    if (!p) return false;
    p.input.addEventListener("change", function () {
      if (attachBusy) return;
      var file = p.input.files && p.input.files[0];
      if (!file) { attachReset(); return; }
      attachUpload(p, file);
    });
    if (p.clear) p.clear.addEventListener("click", attachReset);
    /* Câu mang từ bài thi có hình: lấy đúng tệp hình của đề, khỏi bắt em chụp lại. */
    var carry = byId("ps-asked-attach");
    if (carry) carry.addEventListener("click", function () {
      var src = carry.getAttribute("data-src") || "";
      if (attachBusy || !attachReady() || src.indexOf("/uploads/") !== 0) return;
      window.fetch(src, { credentials: "same-origin" }).then(function (r) {
        if (!r.ok) throw new Error("hinh");
        return r.blob();
      }).then(function (blob) {
        attachUpload(p, new File([blob], src.split("/").pop() || "hinh.png", { type: blob.type || "image/png" }));
      }).catch(function () { attachPaint(p, "err", "Hình của đề", ATTACH_BAD); });
    });
    /* Kéo-thả tệp vào khung gõ = đúng đường nút "Đính kèm tập tin". Thiếu lối này thì học sinh thả
       ảnh xuống, trình duyệt chỉ mở ảnh đó ra xem, còn hệ thống không hề biết (defect 14-12). */
    var zone = byId("ps-chat-form") || byId("ps-chat-main");
    if (zone) {
      zone.addEventListener("dragover", function (event) {
        if (!dropFiles(event) || attachBusy || !attachReady()) return;
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
        if (p.note) { p.note.textContent = ATTACH_DROP; p.note.hidden = false; }
      });
      zone.addEventListener("dragleave", function (event) {
        if (!dropFiles(event) || attachBusy) return;
        event.preventDefault();
        if (p.note) { p.note.textContent = ""; p.note.hidden = true; }
      });
      zone.addEventListener("drop", function (event) {
        var dt = dropFiles(event);
        if (!dt || !attachReady()) return;
        event.preventDefault();
        var file = dt.files && dt.files[0];
        if (!file) return;
        if (attachBusy) return;
        attachExtra = dt.files.length > 1 ? "Mỗi lượt máy đọc một tệp nên chỉ lấy \u201c" + file.name + "\u201d; em gửi các tệp còn lại ở lượt sau." : "";
        attachUpload(p, file);
      });
    }
    return true;
  }

  function send(event) {
    if (event && event.preventDefault) event.preventDefault();
    if (livePending) { livePending.then(function () { send(null); }); return; }     // đang nối máy chủ: chờ một nhịp rồi gửi
    var area = byId("ps-chat-text");
    var btnSend = byId("ps-chat-send");
    /* Câu nhờ từ tab khác (personal_hub.js) đi thẳng qua `form._ask`: giữ nguyên dòng, đúng lớp của đề,
       và không đụng vào chữ em đang gõ dở ở hai ô. */
    var form = byId("ps-chat-form");
    var given = form && form._ask ? form._ask : null;
    if (form) form._ask = null;
    var text = given ? given.text : questionText(area);
    if (!text && attachId) text = "Giúp em làm bài trong tệp này.";
    if (!text || !box || !log) return;
    if (turnBusy) { chatNotice("Giáo viên đang trả lời câu trước, em chờ một chút rồi gửi nhé.", true); return; }
    revealChatMain();
    /* Ba mach, thu tu la co y: cau noi AI that -> ho so Góp y gui sang admin -> chu bao "chua
       noi duoc". `demoAsk` O DAY la mach Góp y (nhan MỘT tham số, tra true khi đã vẽ bóng nói);
       cầu nối dùng hàm KHÁC tên `bridgeAsk` — hai hàm trùng tên trong cùng một phạm vi thì hàm
       khai báo SAU ăn hàm khai báo TRƯỚC, nên bản 11-12 gọi `demoAsk(text)` chỉ trả `undefined`:
       mất cả hai đường, bóng nói in thẳng chữ DEMO_AI_MESSAGE mà không một request nào rời trang
       (đo trên Pages thật, /health đang 200). */
    var bridge = demoOnline();
    if (!bridge && demoAsk(text)) return;
    var demoText = bridge ? "" : demoNote();
    if (demoText) {
      /* Bản demo: trả lời ngay tại khung, đừng vẽ bóng nói chờ rồi khoá trang đợi mãi. */
      clearEmpty();
      log.appendChild(bubble("user", text, false));
      log.appendChild(bubble("bot", demoText, false));
      scrollDown();
      if (area) chatClear(area);
      return;
    }

    if (attachHold()) return;      // ảnh chưa đọc xong thì đừng gửi một lượt thiếu phiếu
    clearEmpty();
    var mine = bubble("user", text, false);
    log.appendChild(mine);
    scrollDown();
    noteBoxes(text, area, given);
    if (area && !given) chatClear(area);
    setChatLocked(true);
    if (btnSend) btnSend.disabled = true;

    /* Kiểu chờ của MỌI chatbox (static/js/ai_wait.js) — bóng nói lấy câu chờ từ ai_wait.js
       thay vì chép tay, chỉ đổi CHỦ THỂ sang "Giáo viên" vì trang này là "Giáo viên 1 kèm 1"
       (yêu cầu 12-12), cộng lớp phủ tiến trình khoá trang đúng như "Trợ giúp" và "Soạn văn bản". */
    var pending = bubble("bot", window.AIWait.placeholderText("giao_vien"), false);
    pending.querySelector(".ps-bubble").classList.add("text-muted");
    log.appendChild(pending);
    scrollDown();

    var asking = { text: text };
    /* Phiếu còn đó sau lượt gửi: học sinh hỏi tiếp "câu 3 thì sao" vẫn dùng lại tệp đã đọc
       (server giữ phiếu 30 phút), không phải chờ OCR lần nữa. */
    if (attachId && !given) asking.attach = attachId;
    /* Bản Pages: khối chữ đọc được đi theo lượt này (cầu nối không có kho phiếu). */
    if (attachBlock && !given) asking.attach_block = attachBlock;
    if (given && given.grade) asking.grade = given.grade;
    postAsk(asking, pending, mine, function () {
      if (btnSend) btnSend.disabled = false;
      setChatLocked(false);
      chatGrow(area);
      focusChat();
    });
  }

  /* "Giáo viên hỏi trước": máy mở lời. Chữ câu hỏi do server sinh và ĐÃ được cất vào lịch sử ngay lúc đó,
     nên JS không tự soạn câu nào — tải lại trang vẫn thấy đúng câu máy đã hỏi, và hỏi tiếp thì
     server biết đang ở bậc nào. `open: 1` là tín hiệu duy nhất phân lượt này với một câu hỏi thường. */
  function askOpening() {
    if (!box || !log) return;
    var btnSend = byId("ps-chat-send");
    clearEmpty();
    var pending = bubble("bot", window.AIWait.placeholderText("giao_vien"), false);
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

  /* Trang web tĩnh hỏi thẳng cầu nối AI (`static/js/demo_ai.js`) thay vì POST `/hoi`: Pages không
     có máy chủ Flask, còn cầu nối thì chỉ nói chuyện tự do — KHÔNG cất lịch sử vào DB, nên hai thứ
     máy làm giúp thì trang tự làm: link từng bước dựng bằng `DemoAI.splitSteps` (luật cắt chép từ
     `personal_chat.split_steps`, đưa sang trang qua `ai-prompts.json`) và mỗi lượt hỏi-đáp ghi vào
     kênh Drive (`DemoUser.sync`) để DB của máy có đoạn chuyện trò đó.
     Lời dẫn lấy từ `ai-prompts.json` (bộ xuất trang chép nguyên chữ của
     `personal_chat.SYSTEM_TUTOR`), chữ dẫn trên trang web và trong ứng dụng là MỘT bản.
     `restore` bắt buộc gọi ở MỌI nhánh thoát: nó là chỗ mở khoá ô gõ.
     TÊN hàm là `bridgeAsk` chứ không phải `demoAsk`: `demoAsk(text)` ở trên là kênh Góp ý của bản
     Pages, và trong JS hàm khai báo SAU cùng tên sẽ ăn hàm khai báo TRƯỚC — đặt trùng thì kênh
     Góp ý biến mất mà không trang nào báo. */
  function bridgeAsk(question, pending, restore, fileBlock, intent) {
    var target = pending && pending.querySelector(".ps-bubble");
    if (!target) {
      if (restore) restore();
      return;
    }
    target.classList.remove("text-muted");
    recordTurn("user", question);
    window.DemoAI.ask(question, function (full) {
      /* Cắt khối ```hinh``` NGAY TỪNG NHỊP: trang tĩnh không có Python dựng SVG, nếu để đi thì
         học sinh thấy JSON chảy dần trên màn hình rồi biến mất — xấu hơn là không thấy gì. */
      speak(target, full);
      scrollWith();
    }, function (full) {
      /* Dựng SVG NGAY TRONG trình duyệt: máy làm việc đó bằng Python ở
         `figure_from_answer`; trang tĩnh không có Flask nên phải có bản JS
         (`DemoAI.figureFromAnswer`, cùng số đo đọc từ `figure_law`). Chỉ cắt khối
         `hinh` rồi bỏ thì học sinh trên Pages không bao giờ thấy hình vẽ. Ảnh gắn SAU
         khi chữ đã chốt nên không đụng lượt quét KaTeX, bóng nói không giật thêm nhịp. */
      /* Cùng thuật toán với tab "Vẽ hình" (yêu cầu 23-12): học sinh xin vẽ thì đề đi qua bộ dựng
         tất định trước (`want`), y như `figure_from_answer(..., want=wants_figure(question))`. */
      var want = Boolean(window.DemoAI.wantsFigure && window.DemoAI.wantsFigure(question)) ||
        intent === (window.DemoAI.drawAction ? window.DemoAI.drawAction() : "ve_hinh");
      var drawn = window.DemoAI.figureFromAnswer
        ? window.DemoAI.figureFromAnswer(full, question, want)
        : {clean: stripFigureFence(full), src: ""};
      var clean = drawn.clean;
      speak(target, clean, true);
      mountFigure(target, drawn.src);
      /* `personal_chat.ensure_figure`: xin vẽ mà lời đáp chưa ra hình -> nhờ bộ AI của tab Vẽ hình
         trên máy (qua cầu nối). Ảnh gắn khi về tới, chữ đã chốt không đổi. */
      if (want && !drawn.src && window.DemoAI.draw && clean !== "") {
        window.DemoAI.draw(question, null, function (res) {
          if (res && res.ok && res.figure) mountFigure(target, res.figure);
        });
      }
      var solved = clean;
      if (window.AnswerCheck && clean) {
        /* Máy tính kiểm lại phép tính như bản máy (`answer_check.note`). */
        var wrong = window.AnswerCheck.note(question, clean);
        if (wrong) {
          clean += "\n\n" + wrong;
          target.appendChild(document.createTextNode("\n\n" + wrong));
        }
      }
      recordTurn("bot", clean);
      /* Chữ thật vừa dứt điểm: bóng nói chờ trở thành nội dung nghe được, nên phải cập nhật cả bản
         chữ (`_psText`) lẫn nút 🔊 — KaTeX đã thay text node nên đọc từ màn hình không còn đúng. */
      pending._psText = clean;
      mountGuess(pending, clean);
      richIn(target);
      mountCopy(pending);
      mountListen(pending, 0);
      /* Link bước nối vào CUỐI, sau lượt KaTeX của bóng nói: `appendSteps` tự typeset nhãn của nó
         và im lặng khi lời chỉ có một dòng (đúng luật `MIN_STEPS` của máy). */
      appendSteps(pending, window.DemoAI.splitSteps ? window.DemoAI.splitSteps(solved) : []);
      syncBridgeTurn(question, clean);
      var stamp = pending.querySelector(".ps-time");
      if (stamp && !full) stamp.textContent = nowText();
      if (restore) restore();
    }, function (code, detail) {
      target.textContent = navigator.onLine === false ? "Máy em đang mất mạng nên chưa gửi được. Có mạng lại thì em bấm Gửi nhé."
        : detail || "Máy chưa trả lời được. Bạn thử lại sau nhé.";
      mathIn(target);
      if (restore) restore();
      giveBack(question);
    }, fileBlock || "", intent || "");
  }

  /* Mỗi lượt hỏi-đáp trên Pages phải về được tới DB của máy: khách không có Flask để ghi, nên
     lượt này đi theo kênh Góp ý (Apps Script → tệp `demo_<IP>.json` trên Drive →
     `services/demo_sync.py` → bảng `demo_activities`). Nhãn riêng ("Chat AI …") để dòng ĐÃ CÓ LỜI
     không rơi vào hàng đợi tự trả lời của `demo_sync` — máy đã trả lời rồi, gửi lại là hai lời. */
  function syncBridgeTurn(question, answer) {
    if (!window.DemoUser || typeof window.DemoUser.sync !== "function") return;
    try {
      window.DemoUser.sync(question, answer);
    } catch (e) {
      /* Mất một dòng thống kê không được làm hỏng cuộc trò chuyện đang hiển thị. */
    }
  }

  /* MỘT lượt tới /hoi rồi điền bóng nói chờ. Ô gõ và hộp thoại bước giải đi chung lối này:
     server trả `question` (câu hỏi thật sự đã cất, do hệ thống soạn khi người dùng chỉ bấm link)
     nên JS không chép lại bất kỳ nhãn nào — hai bản cùng một chữ thế nào cũng lệch. */
  window.PSChatBusy = function () { return turnBusy; };
  var turnBusy = false;              // đang chờ một lời: chặn lượt gửi chồng (bấm link bước, bấm đúp)
  var WAIT_KEY = "ps-cau-dang-cho";  // câu đã gửi mà chưa có lời: tải lại trang vẫn lấy lại được

  function keepQuestion(text) {
    try {
      if (text) window.sessionStorage.setItem(WAIT_KEY, text); else window.sessionStorage.removeItem(WAIT_KEY);
    } catch (e) { /* trình duyệt chặn bộ nhớ */ }
  }

  /* Chưa có lời giải (huỷ chờ, mất mạng, hết phiên): trả câu hỏi về ô gõ để em khỏi gõ lại. */
  /* Hai ô lúc bấm gửi: lượt gửi bị chặn (chưa đăng nhập, mất mạng) thì chữ về ĐÚNG ô của nó, còn cả công thức. */
  var sentBoxes = null;

  function noteBoxes(text, area, given) {
    sentBoxes = { text: text, given: !!given, quick: given ? "" : quickText(),
                  long: !given && area && boxHasText(area) ? (window.essayData ? window.essayData(area) : area.value) : "" };
  }

  function giveBack(text) {
    var q = quickBox(), area = byId("ps-chat-text"), was = sentBoxes;
    if (was && was.text === text) {
      if (was.given) return;                          // câu nhờ từ tab khác: không phải chữ em gõ ở đây
      if (was.long && area && !boxHasText(area) && window.essayLoad) {
        window.essayLoad(area, was.long);
        if (q && was.quick && !q.value.trim()) q.value = was.quick;
        syncBoxLock();
        return;
      }
    }
    if (!text || (area && boxHasText(area)) || !q || q.value.trim()) return;
    if (text.indexOf("\n") >= 0 && area && window.essayWrite) window.essayWrite(area, text);
    else q.value = text;
    syncBoxLock();
  }

  function giveBackLost() {
    var text = "";
    try { text = window.sessionStorage.getItem(WAIT_KEY) || ""; } catch (e) { return; }
    if (!text) return;
    keepQuestion("");
    var asked = log ? log.querySelectorAll(".ps-msg-user .ps-bubble") : [];
    if (asked.length && asked[asked.length - 1].textContent.trim() === text.trim()) return;
    giveBack(text);
    chatNotice("Câu em gửi trước khi tải lại trang chưa có lời giải. Máy đã để lại trong ô gõ, em bấm Gửi để hỏi lại.", true);
  }

  function postAsk(payload, pending, mine, restoreBox) {
    turnBusy = true;
    revealChatMain();
    keepQuestion(payload.text || "");
    var restore = function () { turnBusy = false; keepQuestion(""); if (restoreBox) restoreBox(); };
    payload.chat_id = parseInt(box.getAttribute("data-chat") || "0", 10) || 0;
    if (box.getAttribute("data-who")) payload.who = box.getAttribute("data-who");
    if (pending) pending._psChat = payload.chat_id;
    var gradeBox = byId("ps-hub-grade");           // lớp đang chọn trên thanh: câu tự gõ cũng phải đi kèm
    /* Lớp 6 chỉ là giá trị mặc định của ô chọn: em chưa chọn lớp thì đừng bảo AI rằng em học lớp 6. */
    if (!payload.grade && gradeBox && gradeBox.value && gradeBox.getAttribute("data-chosen") === "1") payload.grade = parseInt(gradeBox.value, 10) || 0;
    /* Có cầu nối AI thì đi cầu nối; trang tĩnh chưa nối (thiếu window.DEMO_AI_PROXY_URL) thì rơi
       xuống lối cũ để `AIWait` còn nói đúng sự thật. */
    if (demoOnline()) {
      /* Trang tĩnh không có server soạn câu hỏi: khuôn chữ lấy từ `step_ask` trong
         `ai-prompts.json`, tức nguyên văn `personal_chat.step_question()` — cùng chữ với lịch sử
         trên máy, không phải bản chép tay lần thứ hai. */
      var intent = payload.step ? payload.step.action : "";
      var asked = payload.text || "";
      if (!asked && payload.step) {
        asked = window.DemoAI.stepQuestion
          ? window.DemoAI.stepQuestion(intent, payload.step.text) : (payload.step.text || "");
      }
      /* Luật nhận xin vẽ của máy (`personal_chat.ask_prepare` đặt `intent_used` =
         ACTION_DRAW khi học sinh xin vẽ): cầu nối không trả ý định nên trang tự nhận
         bằng đúng hai mẫu regex trong `draw_law`, rồi chọn lời dẫn `ve_hinh`. Thiếu
         bước này thì trên Pages, câu "vẽ cho em tam giác ABC" vẫn chỉ được giảng bằng chữ. */
      if (asked && !intent && window.DemoAI.wantsFigure) {
        intent = window.DemoAI.wantsFigure(asked) ? window.DemoAI.drawAction() : intent;
      }
      if (asked) {
        /* Bản máy thì server trả lại `question` để thay dấu "…" (khung của `askAboutStep`); cầu nối
           không có bước đó, nên trang tự điền câu hỏi system vừa soạn — thiếu thì học sinh thấy một
           bóng nói của CHÍNH mình chỉ chứa ba dấu chấm. */
        if (mine && mine.querySelector) {
          var who = mine.querySelector(".ps-bubble");
          if (who) { who.textContent = asked; mathIn(who); }
        }
        bridgeAsk(asked, pending, restore, payload.attach_block || "", intent);
      } else {
        var only = pending && pending.querySelector(".ps-bubble");
        if (only) {
          only.classList.remove("text-muted");
          only.textContent = "Bạn gõ câu hỏi vào ô bên dưới rồi gửi, em trả lời ngay.";
        }
        if (restore) restore();
      }
      return;
    }
    /* Trang tĩnh chưa nối cầu (thiếu window.DEMO_AI_PROXY_URL) thì nói hết: `/hoi` chỉ tồn tại khi có
       Flask, gọi thẳng thì người dùng nhận "Máy trả lời lỗi (404)" thay vì câu tiếng Việt của hệ
       thống. Rơi xuống dưới khi ứng dụng thật chạy trên máy. */
    var quiet = pending && pending.querySelector(".ps-bubble");
    var demoText = demoNote();
    if (demoText) {
      if (quiet) quiet.textContent = demoText;
      if (restore) restore();
      return;
    }
    if (!quiet) {
      if (restore) restore();
      return;
    }
    var stream = null, readSoFar = "";
    var halt = document.createElement("button");       // lời dài đang chạy chữ mà em đã hiểu: cho dừng
    halt.type = "button";
    halt.className = "btn btn-outline-light btn-sm ps-halt";
    halt.textContent = "■ Dừng trả lời";
    halt.addEventListener("click", function () {
      if (stream && typeof stream.abort === "function") stream.abort();
      halt.remove();
      stopped(quiet, readSoFar, "(Em đã bấm dừng. Lời này chưa trọn nên không được lưu vào lịch sử.)");
      if (restore) restore();
      giveBack(payload.text);
    });
    window.AIWait.show(window.AIWait.waitingText("giao_vien"), function () {
      /* Nút "Hủy chờ" của lớp phủ (static/js/ai_wait.js) bấm vào là tới đây. Số đo 13-12 cho
         #bug_9d6f0acf: một lượt của thầy hết 73-112 s trên máy chưa có card đồ họa, mà lớp phủ
         chỉ lặp lại một câu "Vui lòng đợi trong giây lát" — học sinh không biết mình còn đường
         thoát. Hủy thì cắt luôn lượt gọi (chứ không chỉ ẩn chữ) để model ngừng soạn cho một câu
         không ai xem, và bóng nói phải nói thật là chưa có lời. */
      if (stream && typeof stream.abort === "function") stream.abort();
      quiet.classList.remove("text-muted");
      quiet.textContent = "Bạn đã bấm Hủy chờ. Thầy chưa kịp trả lời xong câu này.";
      mathIn(quiet);
      if (restore) restore();
      giveBack(payload.text);
    });
    payload.stream = 1;
    /* `stream: 1` nói route phát SSE (`services/ai_stream.py`): chữ lời giải hiện dần từng mẩu như
       ChatGPT thay vì in một lần sau hàng chục giây chờ. Lớp phủ PHẢI gỡ ngay mẩu đầu — nó phủ kín
       trang thì người dùng chỉ thấy màn chờ, không thấy máy viết bên dưới. */
    stream = window.AiStream.run({
      url: box.getAttribute("data-url"),
      /* CSRF bắt buộc: `ai_stream.js` chỉ GỘP header mặc định của nó với header truyền ở đây, còn
         `/hoi` chặn bằng `X-CSRF-Token`. Quên một dòng là mọi câu hỏi chết ở 400 mà test không thấy
         (bộ đếm thử tự tay thêm header — defect đo 11-12). */
      headers: { "X-CSRF-Token": csrf() },
      credentials: "same-origin",
      body: payload,
      target: quiet,
      paint: speak,         // một nơi vẽ duy nhất: trước đây cả ai_stream.js lẫn onDelta cùng ghi, chữ thô và chữ đẹp thay nhau nhấp nháy
      wait: false,          // lớp phủ AIWait đang do bóng nói này mở, client không đụng tới
      onDelta: function (full) {
        window.AIWait.hide();
        /* Cắt khối ```hinh``` NGAY TỪNG NHỊP (như `bridgeAsk`): để JSON vẽ hình chảy dần trên màn
           hình rồi biến mất còn hại hơn không vẽ. Khung cuối thay bằng chữ chuẩn hóa của server. */
        quiet.classList.remove("text-muted");
        mountPages(pending, full);
        readSoFar = full;
        if (!halt.parentNode && pending.appendChild) pending.appendChild(halt);
        scrollWith();
      },
      onDone: function (part, meta) {
        window.AIWait.hide();
        halt.remove();
        if (!meta || !(meta.answer || meta.message)) {     // luồng đóng sớm, thiếu khung kết thúc
          stopped(quiet, part, "Đường truyền bị ngắt giữa chừng. Em gửi lại câu này nhé.");
          if (restore) restore();
          giveBack(payload.text);
          return;
        }
        fillAnswer(pending, mine, meta || {});
        if (restore) restore();
        if (!meta.answer) giveBack(payload.text);          // hỏi nhanh quá, đề dài quá…: trả câu về ô gõ
      },
      onError: function (msg, part) {
        window.AIWait.hide();
        halt.remove();
        if (navigator.onLine === false) msg = "Máy em đang mất mạng nên chưa gửi được. Có mạng lại thì em bấm Gửi nhé.";
        stopped(quiet, part, msg || "Không gửi được câu hỏi. Kiểm tra kết nối rồi thử lại.");
        if (/đính kèm/i.test(msg || "")) attachReset();     // phiếu tệp hết hạn: gỡ đi, kẻo câu nào cũng lỗi
        if (restore) restore();
        giveBack(payload.text);
      }
    });
  }

  /* Đứt giữa chừng: giữ phần em đang đọc, thêm một dòng nói rõ là chưa xong. */
  function stopped(node, part, msg) {
    node.classList.remove("text-muted");
    var had = stripFigureFence(part || "").trim();
    node.textContent = (had ? had + "\n\n" : "") + msg;
    richIn(node);
    mathIn(node);
  }

  /* Khung `done` của luồng SSE mang đúng những gì lối JSON một khối từng trả (`answer`/`message`/
     `refused`/`branch`/`steps`/`figure`/`chat_id`), nên phần điền bóng nói là MỘT hàm dùng chung cho
     cả hai đường — hai bản sao cùng một việc thế nào cũng lệch chữ. `answer` là chữ của thầy;
     `message` là chữ hệ thống nói vì sao chưa trả lời được (bị chặn lạc đề, hỏi nhanh quá). */
  function fillAnswer(pending, mine, data) {
    var target = pending && pending.querySelector(".ps-bubble");
    if (!target) return;
    if (mine && data && data.question) {
      var asked = mine.querySelector(".ps-bubble");
      if (asked) { asked.textContent = data.question; mathIn(asked); }
    }
    var answer = data && (data.answer || data.message)
      ? (data.answer || data.message)
      : "Máy chưa trả lời được. Bạn thử lại sau nhé.";
    target.classList.remove("text-muted");
    speak(target, answer, true);
    pending._psText = stripFigureFence(answer);
    mountFigure(target, data && data.figure);
    mountMenu(pending, pending._psText);
    mountGuess(pending, pending._psText);
    mountPages(pending, pending._psText);
    if (data && data.refused) pending.classList.add("ps-msg-refused");
    var stamp = pending.querySelector(".ps-time");
    if (stamp) stamp.textContent = nowText() +
      " · " + ((urls.branches || {})[(data && data.branch) || ""] || "Toán");
    /* Trong lúc chờ em đã mở cuộc khác thì đừng kéo khung về cuộc cũ: câu kế sẽ rơi nhầm chỗ. */
    var nowChat = parseInt(box.getAttribute("data-chat") || "0", 10) || 0;
    if (data && data.chat_id && (pending._psChat === undefined || pending._psChat === nowChat)) {
      box.setAttribute("data-chat", String(data.chat_id));
    }
    if (data && data.chat_id && pending._psChat > 0 && pending._psChat === nowChat && Number(data.chat_id) !== nowChat) {
      chatNotice("Cuộc đang mở đã bị xoá ở máy hoặc cửa sổ khác. Câu này được lưu vào một cuộc mới.", true);
    }
    if (data && data.answer && !data.refused) mountCopy(pending);
    // Lời vừa dứt điểm mới có id trong DB → lúc này nút "Nghe" mới có gì để đọc.
    if (data && data.reply_message_id) mountListen(pending, data.reply_message_id);
    // Một lượt hỏi = cuộc mới xuất hiện HOẶC số tin của cuộc cũ tăng: bảng lịch sử đã lỗi thời.
    hsDirty = true;
    tellTabs(data && data.chat_id);
    // Luật người dùng 08-12: mỗi bước của bài giải phải có link hỏi tiếp.
    appendSteps(pending, data && data.steps);
    if (data && data.reused && data.question) mountAgain(pending, data.question);
    else if (data && data.question && /^(giai|kho|so_tay|chep)$/.test(data.san || "")) mountAgain(pending, data.question, "Chưa đúng ý em? ", "Nhờ AI trả lời lại");
    scrollDown();
  }

  /* Lời chép từ lịch sử (câu này em đã hỏi): nói rõ và cho nút xin AI giải lại từ đầu. */
  function mountAgain(pending, question, note, label) {
    var row = document.createElement("div");
    row.className = "small text-muted mt-1";
    row.appendChild(document.createTextNode(note || "Câu này em đã hỏi, đây là lời giải lần trước. "));
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-link btn-sm p-0 align-baseline";
    btn.textContent = label || "Giải lại từ đầu";
    btn.addEventListener("click", function () {
      if (turnBusy) return;
      btn.disabled = true;
      var mine = bubble("user", question, false);
      log.appendChild(mine);
      var wait = bubble("bot", window.AIWait.placeholderText("giao_vien"), false);
      wait.querySelector(".ps-bubble").classList.add("text-muted");
      log.appendChild(wait);
      scrollDown();
      postAsk({ text: question, again: 1 }, wait, mine, null);
    });
    row.appendChild(btn);
    pending.appendChild(row);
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
    var el = document.getElementById("ps-step-modal");
    /* Lần không phải lần đầu (máy đã nhớ chọn lựa): chạy thẳng điều đã chọn, hộp thoại
       hiện ra rồi đóng ngay chỉ tổ giật màn hình (yêu cầu 17-12). */
    if (el && window.RememberChoice && window.RememberChoice.apply(el)) {
      askAboutStep(chosenStepAction(), stepCurrent);
      stepRemembered(el);
      return;
    }
    var modal = stepModal();
    if (modal) modal.show();
  }

  /* Đã tích "Nhớ chọn lựa này" thì mọi lần sau chạy thẳng: phải có chỗ đổi ý ngay tại đây. */
  function stepRemembered(el) {
    var old = byId("ps-step-remembered");
    if (old) old.remove();
    if (!log || !log.parentNode) return;
    var row = document.createElement("div");
    row.id = "ps-step-remembered";
    row.className = "small text-muted";
    row.appendChild(document.createTextNode("Máy đang tự chọn \u201c" + (chosenStepAction() === "bai_tap" ? "Cho một bài tập" : "Giải thích kỹ hơn") + "\u201d khi em bấm vào một bước. "));
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-link btn-sm p-0 align-baseline";
    btn.textContent = "Hỏi lại mỗi lần";
    btn.addEventListener("click", function () {
      window.RememberChoice.drop(el);
      row.remove();
      chatNotice("Từ giờ bấm vào một bước, máy sẽ hỏi em muốn giải thích hay làm bài tập.", false);
    });
    row.appendChild(btn);
    log.parentNode.insertBefore(row, log.nextSibling);
  }

  function chosenStepAction() {
    var hit = document.querySelector('input[name="ps-step-action"]:checked');
    return hit ? hit.value : "giai_thich";
  }

  function askAboutStep(action, text) {
    if (!box || !log || !text) return;
    if (turnBusy) { chatNotice("Giáo viên đang trả lời câu trước, em chờ một chút nhé.", true); return; }
    if (attachHold()) return;                   // chưa đọc xong tệp thì chưa có phiếu để hỏi về bước
    /* Cầu nối sống thì KHÔNG còn là bản "chưa phát hành": `DEMO_AI_MESSAGE` vẫn được châm vào mọi
       trang xuất nên `demoNote()` luôn có chữ. `send()` đã trừ trường hợp này từ 12-12, còn
       `askAboutStep()` thì chưa — vì vậy bấm link bước trên Pages chỉ nhận lời báo chưa nối, tức
       là_link có hiện ra mà bấm cũng vô nghĩa (defect 15-12). */
    var bridge = demoOnline();
    var demoText = bridge ? "" : demoNote();
    clearEmpty();
    if (demoText) {
      log.appendChild(bubble("bot", demoText, false));
      scrollDown();
      return;
    }
    var mine = bubble("user", "…", false);       // server sẽ thay bằng câu hỏi thật
    log.appendChild(mine);
    var pending = bubble("bot", window.AIWait.placeholderText("giao_vien"), false);
    pending.querySelector(".ps-bubble").classList.add("text-muted");
    log.appendChild(pending);
    scrollDown();
    var asking = { step: { action: action, text: text } };
    if (attachId) asking.attach = attachId;      // "giải thích kỹ hơn bước 2" về đúng tệp vừa đưa
    if (attachBlock) asking.attach_block = attachBlock;
    postAsk(asking, pending, mine, null);
  }

  document.addEventListener("click", function (event) {
    var link = event.target && event.target.closest
      ? event.target.closest(".ps-step-link") : null;
    if (!link) return;
    event.preventDefault();
    openStepModal(link.getAttribute("data-step-text") || "");
  });

  /* ===== Nút "Nghe" cho nội dung của máy (luật người dùng 12-12) =====
     Bấm biểu tượng ở GÓC PHẢI PHÍA TRÊN một lời của máy → hộp thoại chọn "Giọng nữ"/"Giọng nam" →
     bấm "Bắt đầu nghe" thì hộp thoại TỰ ĐÓNG và tiếng cất lên ngay, không thêm bước nào nữa.
     Máy chủ phát MP3 dần từng mảnh (`/hoc-tap-ca-nhan/an`) nên học sinh nghe thấy tiếng trước khi cả
     bài xong. Chữ vẫn chỉ đi qua `textContent`/`setAttribute`; thứ duy nhất nối vào `src` là MỘT SỐ
     nguyên (id dòng trong DB) nên không có đường nào nhét HTML hay chuỗi lạ vào bóng nói. */
  var player = null;
  var listenMsg = 0;        // id lời của máy đang chờ nghe (0 = bản Pages không có DB)
  var listenText = "";      // chữ dự phòng cho bản Pages
  var listenBtn = null;     // nút vừa bấm, để bật/tắt dấu đang chờ

  /* Biểu tượng 🔊 gắn vào BÓNG NÓI ĐÃ CÓ NỘI DUNG, không gắn vào bóng chờ: lúc máy còn đang soạn thì
     chưa có gì để nghe, mà id lời cũng chưa tồn tại trong DB. `mid` là id dòng (số nguyên) — bản
     Pages không có DB nên chỉ cần `mountListen(node, 0)` để nút hiện ra và đọc chữ tại chỗ. */
  function listenButton() {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ps-listen";
    btn.setAttribute("aria-label", "Nghe nội dung này");
    btn.title = "Nghe";
    btn.textContent = "🔊";
    return btn;
  }

  /* Khóa "Đọc thành chữ câu trả lời AI" (trang Cài đặt → `utils.tts_enabled`), Jinja ghi vào
     `data-tts` của khung chat. Trang không có thuộc tính này = khóa tắt (Jinja cũng không vẽ
     hộp thoại), nên JS không được tự tay gắn nút lại. */
  function ttsOn() {
    return !!box && box.getAttribute("data-tts") === "1";
  }

  function mountListen(wrap, mid) {
    if (!ttsOn() || !wrap || wrap.querySelector(".ps-listen")) return wrap;
    if (mid) wrap.setAttribute("data-mid", String(parseInt(mid, 10) || 0));
    wrap.insertBefore(listenButton(), wrap.firstChild);
    return wrap;
  }

  function listenModal() {
    var el = document.getElementById("ps-listen-modal");
    if (!el) return null;
    if (window.bootstrap && window.bootstrap.Modal) {
      return window.bootstrap.Modal.getOrCreateInstance(el);
    }
    return {   // Bootstrap chưa kịp tải: vẫn mở/đóng được, chỉ mất hiệu ứng nền mờ.
      show: function () { el.style.display = "block"; el.classList.add("show"); },
      hide: function () { el.style.display = "none"; el.classList.remove("show"); }
    };
  }

  function listenNote(text) {
    var p = document.getElementById("ps-listen-note");
    if (!p) return;
    p.textContent = text || "";
    p.hidden = !text;
  }

  function chosenVoice() {
    var hit = document.querySelector('input[name="ps-voice"]:checked');
    return hit && hit.value === "nam" ? "nam" : "nu";
  }

  /* Nút "Dừng đọc" nổi ở góc màn hình, chỉ có mặt khi đang đọc hoặc đang chờ tiếng. */
  function listenBar(on) {
    var bar = byId("ps-listen-stop");
    if (!on) { if (bar) bar.remove(); return; }
    if (bar || !document.body) return;
    bar = document.createElement("button");
    bar.type = "button";
    bar.id = "ps-listen-stop";
    bar.className = "btn btn-danger btn-sm ps-listen-stop";
    bar.textContent = "■ Dừng đọc";
    bar.addEventListener("click", stopListen);
    document.body.appendChild(bar);
  }

  function setBusy(on) {
    if (on) listenBar(true);
    if (!listenBtn) return;
    if (on) listenBtn.setAttribute("data-busy", "1");
    else listenBtn.removeAttribute("data-busy");
  }

  function stopListen() {
    if (player) {
      player.pause();
      player.removeAttribute("src");
      player.load();
    }
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    listenBar(false);
    setBusy(false);
  }

  /* MP3 câm 52 byte: bằng chứng để MỞ KHOÁ phần tử phát ngay trong cú bấm. Trình duyệt chỉ cho
     phát tiếng trong vài giây sau một thao tác của người dùng, mà máy đọc thì trả lời sau 7-11 s
     (đo 12-12: edge-tts hết chừng đó cho một đoạn ngắn) — cú bấm hết hạn trước khi tiếng về nên
     `play()` bị từ chối. Phát tệp câm thì luôn được phép và phần tử giữ quyền phát tới sau. */
  var SILENT_WAV = "data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQgAAAAAAAAAAAAAAA==";

  function unlockAudio() {
    try {
      player = player || new Audio();
      player.src = SILENT_WAV;
      player.muted = true;
      var run = player.play();
      if (run && run.catch) run.catch(function () { });
    } catch (e) { /* Không mở khoá được thì các bước dưới vẫn còn hai lần thử nữa. */ }
  }

  /* Phát mà KHÔNG hỏi lại người dùng. Ba tầng, tự thử hết rồi im lặng:
     (1) `play()` thường; (2) tắt tiếng rồi bật tiếng lại sau 150 ms — một phần tử đã bắt đầu phát
     thì không còn bị chặn; (3) chờ thao tác kế tiếp của khách trên trang rồi phát (khách sẽ bấm
     gì đó ngay sau đó, không cần biết rằng hệ thống đang chờ).
     Cả ba tầng đều không hiện chữ nào: báo "hãy bấm lại một lần nữa" là đổ việc cho khách trong
     khi hệ thống tự làm được. */
  function playUnblocked(el) {
    function mutedReplay() {
      el.muted = true;
      var retry = el.play();
      if (retry && retry.catch) retry.catch(function () { waitForGesture(el); });
      window.setTimeout(function () { el.muted = false; }, 150);
    }
    var run = el.play();
    if (run && run.catch) run.catch(mutedReplay);
  }

  function waitForGesture(el) {
    var fire = function () {
      document.removeEventListener("pointerdown", fire);
      document.removeEventListener("keydown", fire);
      var run = el.play();
      if (run && run.catch) run.catch(function () { });
    };
    document.addEventListener("pointerdown", fire);
    document.addEventListener("keydown", fire);
  }

  /* Phần tử phát DÙNG CHUNG cho cả ba lối. `unlockAudio` để lại chế độ TẮT TIẾNG (đó là cách nó mở
     khoá quyền phát mà không kêu roạc), nên mọi lối phát tiếng thật phải bật lại âm lượng ở đây —
     quên một chỗ là học sinh nghe chữ chạy mà không có tiếng. `onended` cũng xoá sạch: lần nghe
     trước có thể đã gắn sẵn handler dọn tệp. */
  function audioElement() {
    player = player || new Audio();
    player.muted = false;
    player.onended = function () { listenBar(false); };
    return player;
  }

  /* ===== Tệp MP3 của MỘT cuộc trò chuyện (yêu cầu người dùng 12-14) =====
     Tiếng được cất vào bộ nhớ trình duyệt bằng `createObjectURL` để nghe lại không sinh MP3 mới,
     và DỌN SẠCH khi sang cuộc khác hay rời trang (`clearAudioCache`). Ba nấc cho máy Flask:

     (1) chưa nghe lần nào → giữ lối cũ `player.src = /an?...`: MP3 chảy từng mảnh nên tiếng kêu sau
         ~7 s, trong khi đợi tải xong cả tệp thì lời giải dài là hàng chục giây im lặng;
     (2) nghe lại lần thứ hai → tải cả tệp một lần (máy đã giữ MP3 trong bộ nhớ, `tts_service.peek`,
         nên không tổng hợp lại) rồi cất;
     (3) từ lần thứ ba → phát thẳng tệp đã cất, không request nào.

     Không tải ngầm ngay sau lần nghe đầu: mỗi lượt gọi `/an` đều ăn bộ đếm theo phút
     (`help_service.allow("ps-tts:...")`), tự ý gọi thêm là đốt hạn mức của học sinh. Trang tĩnh thì
     blob về từ cầu nối nên cất NGAY từ lần đầu. */
  var AUDIO_CACHE_MAX = 20;
  var audioCache = [];                 // [{key, url}] — `url` rỗng = mới nghe một lần, chưa có tệp

  function audioKey(mid, text, voice) {
    return (mid ? "m" + mid : String(text || "")) + "|" + (voice || "nu");
  }

  function audioFind(key) {
    for (var i = 0; i < audioCache.length; i++) {
      if (audioCache[i].key === key) return audioCache[i];
    }
    return null;
  }

  function audioPut(key, url) {
    var hit = audioFind(key);
    if (hit) {
      if (hit.url && hit.url !== url) URL.revokeObjectURL(hit.url);
      hit.url = url;
      return hit;
    }
    while (audioCache.length >= AUDIO_CACHE_MAX) {
      var old = audioCache.shift();
      if (old.url) URL.revokeObjectURL(old.url);
    }
    audioCache.push({ key: key, url: url });
    return audioCache[audioCache.length - 1];
  }

  /** Trả true khi tệp của đoạn này đang nằm trong bộ nhớ: phát lại, không gọi máy đọc. */
  function audioReplay(entry) {
    if (!entry || !entry.url) return false;
    stopListen();
    var el = audioElement();
    el.onerror = null;
    el.src = entry.url;
    el.onplaying = function () { setBusy(false); };
    setBusy(true);
    var run = el.play();
    if (run && run.catch) run.catch(function () { playUnblocked(el); });
    return true;
  }

  /* Lần ĐẦU trên máy Flask: để thẻ <audio> tự lấy MP3 chảy từng mảnh — học sinh nghe thấy tiếng sau
     ~7 s thay vì chờ tải xong cả tệp (lời giải 1.500 chữ tổng hợp ~90-130 s). Ghi lại là đoạn này đã
     được nghe để lần sau tải tệp về cất. */
  function streamSpeak(src) {
    var el = audioElement();
    el.src = src;
    setBusy(true);
    /* MP3 về từng mảnh nên `playing` nổ ra sớm hơn nhiều so với `canplaythrough`; bám theo nó để bỏ
       dấu chờ đúng lúc tiếng bắt đầu kêu. `error` = máy chủ từ chối (hết mạng, hỏi nhanh quá). */
    el.onplaying = function () { setBusy(false); };
    el.onerror = function () {
      setBusy(false);
      chatNotice("Máy chưa tạo được tiếng đọc cho nội dung này. Hãy bấm nghe lại.", true);
    };
    var run = el.play();
    if (run && run.catch) run.catch(function () { playUnblocked(el); });
  }

  /** Tải cả tệp về cất rồi phát từ tệp. `onmiss` chạy khi máy không trả tiếng (hết hạn mức, tiếng
      hỏng giữa đường) — khi đó quay về lối chảy từng mảnh chứ không để khách chết im. */
  function audioFetch(key, src, onmiss) {
    setBusy(true);
    fetch(src, { credentials: "same-origin" }).then(function (resp) {
      if (!resp.ok || String(resp.headers.get("Content-Type") || "").indexOf("audio") < 0) return null;
      return resp.blob();
    }).then(function (blob) {
      if (!blob) { onmiss(); return; }
      audioReplay(audioPut(key, URL.createObjectURL(blob)));
    }).catch(onmiss);
  }

  function clearAudioCache() {
    audioCache.forEach(function (item) {
      if (item.url) URL.revokeObjectURL(item.url);
    });
    audioCache = [];
  }

  /* Rời trang là hết phiên theo đúng nghĩa: bộ nhớ của trang bị vứt, nhưng vẫn gọi dọn tường minh
     để không có tiếng nào của cuộc vừa qua sống sót trong chu kỳ sống của thẻ. `typeof` vì hai bộ
     thử JS (`test_personal_study_actions_js`, `test_personal_study_paste_js`) dựng `window` giả
     không có `addEventListener` — thiếu guard là cả hai chết ngay lúc nạp tệp. */
  if (typeof window.addEventListener === "function") {
    window.addEventListener("pagehide", clearAudioCache);
  }

  /* Trang tĩnh trên Pages không có Flask để sinh MP3. Có cầu nối (`window.DEMO_AI_PROXY_URL`,
     cũng chính lối mà demo_ai.js dùng cho hỏi đáp) thì nhờ cầu nối đọc: nó trả đúng giọng
     Hoài My/Nam Minh như ứng dụng trên máy bạn. Không có cầu nối thì mới mượn giọng của trình
     duyệt — và hộp thoại phải nói thật rằng đó KHÔNG phải giọng của hệ thống. */
  function bridgeBase() {
    return String(window.DEMO_AI_PROXY_URL || "").replace(/\/+$/, "");
  }

  /** Trả true khi đã nhận lời phát qua cầu nối; false thì người gọi rơi về `speakBrowser`. */
  function speakViaBridge(text, voice, next) {
    var base = bridgeBase();
    if (!base || !text) return false;
    if (text.length > 1900 && !next) {               // cầu nối đọc tối đa 2000 ký tự một lượt: chia theo câu, đọc nối nhau
      var parts = [""];
      text.split(/([.;:!?]\s+)/).forEach(function (piece) {
        if ((parts[parts.length - 1] + piece).length > 1800) parts.push("");
        parts[parts.length - 1] += piece.slice(0, 1800);
      });
      var at = 0, go = function () {
        at += 1;
        if (at < parts.length) speakViaBridge(parts[at], voice, go); else listenBar(false);
      };
      return speakViaBridge(parts[0], voice, go);
    }
    var key = audioKey(0, text, voice);
    if (audioReplay(audioFind(key))) return true;   // tệp của cuộc này đang nằm sẵn trong trình duyệt
    setBusy(true);
    fetch(base + "/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: text, voice: voice }),
    }).then(function (resp) {
      var type = String(resp.headers.get("Content-Type") || "");
      if (!resp.ok || type.indexOf("audio") < 0) return resp.json().catch(function () { return {}; });
      return resp.blob().then(function (blob) {
        return { blob: blob, source: String(resp.headers.get("X-Voice-Source") || "") };
      });
    }).then(function (got) {
      if (!got || !got.blob) {
        setBusy(false);
        chatNotice("Máy đọc chưa trả được tiếng Việt. Đã chuyển sang giọng của trình duyệt.", true);
        speakBrowser(text, voice);
        return;
      }
      /* Tệp vừa tải về là CỦA CUỘC này: cất lại thay vì vứt ngay khi nghe xong, để lần bấm sau
         kêu tức thì. Dọn một lượt trong `clearAudioCache` khi sang cuộc khác hoặc rời trang. */
      var el = audioElement();
      el.src = audioPut(key, URL.createObjectURL(got.blob)).url;
      if (next) el.onended = next;
      setBusy(false);
      /* Cầu nối có hai nguồn, và chúng KHÔNG giống nhau: giọng Google chỉ có MỘT tiếng Việt nên ô
         "Giọng đọc" mất tác dụng mà không báo. Im lặng phát thì khách tưởng hệ thống đổi giọng; nói
         rõ ra mới đúng cái khách đang nghe. */
      if (got.source && got.source !== "may") {
        chatNotice("Máy đọc của hệ thống đang bận: lượt này là giọng Google, không phân biệt nam/nữ.",
                   true);
      }
      var run = el.play();
      if (run && run.catch) {
        run.catch(function () { playUnblocked(el); });
      }
    }).catch(function () {
      setBusy(false);
      chatNotice("Không nối được máy đọc. Đã chuyển sang giọng của trình duyệt.", true);
      speakBrowser(text, voice);
    });
    return true;
  }

  function speakBrowser(text, voice) {
    if (!("speechSynthesis" in window) || !text) {
      chatNotice("Trình duyệt này không có giọng đọc. Hãy mở ứng dụng trên máy bạn.", true);
      return;
    }
    var utter = new SpeechSynthesisUtterance(text);
    utter.lang = "vi-VN";
    var voices = window.speechSynthesis.getVoices() || [];
    var vi = voices.filter(function (v) { return /^vi/i.test(String(v.lang || "")); });
    var want = voice === "nam" ? /namminh|nam|male/i : /hoaimy|female|nữ|nu\b/i;
    var pick = vi.filter(function (v) { return want.test(String(v.name || "")); })[0] || vi[0] ||
               voices.filter(function (v) { return /^vi/i.test(String(v.lang || "")); })[0];
    if (pick) utter.voice = pick;
    utter.onend = function () { listenBar(false); };
    listenBar(true);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
  }

  /* Phần PHÁT tiếng tách riêng khỏi `startListen`: hộp thoại mà máy ĐÃ nhớ chọn lựa thì bỏ
     qua luôn bước hỏi, tiếng lên ngay theo đúng giọng đã cất (yêu cầu 17-12). */
  function playVoice(voice) {
    var mid = listenMsg;
    var text = listenText;
    stopListen();
    /* Mở khoá NGAY TẠI ĐÂY, lúc cú bấm còn hiệu lực: hai luồng dưới đều phát tiếng sau khi chờ
       máy đọc (7-11 s), nên nếu để dành tới lúc MP3 về thì quyền phát đã hết hạn. */
    unlockAudio();
    if (staticSite()) {
      /* Cầu nối và trình duyệt đọc nguyên chữ được gửi: đổi công thức LaTeX thành lời trước. */
      if (window.SpeechMath) text = window.SpeechMath.spoken(text);
      if (speakViaBridge(text, voice)) return;
      speakBrowser(text, voice);
      return;
    }
    if (!mid || !urls.speak) {
      chatNotice("Không nghe được nội dung này.", true);
      return;
    }
    var src = urls.speak + "?m=" + encodeURIComponent(mid) + "&g=" + encodeURIComponent(voice);
    var key = audioKey(mid, text, voice);
    if (live) {        // trang web: thẻ <audio> không mang được phiên đăng nhập, phải tải tệp qua cầu nối rồi phát
      if (audioReplay(audioFind(key))) return;
      audioFetch(key, src, function () {
        setBusy(false);
        chatNotice("Máy chưa tạo được tiếng đọc cho nội dung này. Hãy bấm nghe lại.", true);
      });
      return;
    }
    if (audioFind(key)) {
      /* Lần nghe LẠI: một request tải cả tệp về rồi phát từ bộ nhớ — máy đã giữ MP3 này trong RAM
         (`tts_service.peek`) nên không tổng hợp lại, và những lần sau nữa thì không gọi máy nữa. */
      audioFetch(key, src, function () { streamSpeak(src); });
      return;
    }
    audioPut(key, null);              // đã nghe một lần: lần sau còn biết đường mà tải tệp về cất
    streamSpeak(src);
  }

  /* Nút "Bắt đầu nghe" trong hộp thoại: cất chọn lựa rồi phát. */
  function startListen() {
    var modal = listenModal();
    if (window.RememberChoice) {
      window.RememberChoice.save(document.getElementById("ps-listen-modal"));
    }
    var voice = chosenVoice();
    if (modal) modal.hide();          // YÊU CẦU: chọn xong là hộp thoại đóng, tiếng lên luôn
    playVoice(voice);
  }

  document.addEventListener("click", function (event) {
    var btn = event.target && event.target.closest
      ? event.target.closest(".ps-listen") : null;
    if (!btn) return;
    event.preventDefault();
    var wrap = btn.closest(".ps-msg");
    listenMsg = parseInt((wrap && wrap.getAttribute("data-mid")) || "0", 10) || 0;
    listenText = (wrap && wrap._psText) || "";
    listenBtn = btn;
    listenNote(staticSite()
      ? (bridgeBase() ? "" : "Trang web dùng giọng nói của trình duyệt, không phải giọng của hệ thống.")
      : "");
    /* Máy đã nhớ giọng đọc thì KHÔNG mở hộp thoại nữa (yêu cầu 17-12): `apply` tick sẵn ô
       radio và trả `true`, nên phát luôn bằng đúng giọng đó, khỏi một lần bấm thừa. */
    if (window.RememberChoice &&
        window.RememberChoice.apply(document.getElementById("ps-listen-modal"))) {
      playVoice(chosenVoice());
      return;
    }
    var modal = listenModal();
    if (modal) modal.show();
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

  /* Bản demo GitHub Pages không chạy máy chủ: nạp tệp sẽ đưa người xem tới
     trang lỗi của GitHub, còn hỏi đáp thì bóng nói treo mãi. Có chữ demo (do
     tools/deploy_github_pages.py châm vào trang) thì chặn tại chỗ và nói rõ bằng đúng
     câu chữ ai_wait.js dùng ở các chức năng khác. Ứng dụng thật không có cờ này. */
  function demoNote() {
    if (live) return "";                   // trang web đã nối thẳng máy chủ: không còn là bản xem thử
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

  /* Form nạp tệp nộp thẳng tới máy chủ: bản demo không có máy chủ nên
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
      if (window.DemoAI && window.DemoAI.reset) window.DemoAI.reset();     // bài của cuộc cũ không đi theo cuộc mới
      demoFresh = true;
      stopListen();
      attachReset();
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
    /* Hai form của tab "Bài tập"/"Vẽ hình" (21-12) không nộp gì lên máy chủ: personal_hub.js chặn
       rồi chuyển câu nhờ sang ô hỏi đáp, nơi send() đã tự lo cả bản demo. */
    if (f.id === "ps-ex-form" || f.id === "ps-draw-form") return;
    /* "Nhớ chọn lựa này" (12-13) phải kịp cất TRƯỚC khi nhánh demo chặn nộp form: bỏ qua đây thì
       bản Pages tick ô nhớ mà chẳng lưu gì. */
    if (f.id === "ps-reset-form" && window.RememberChoice) {
      window.RememberChoice.save(document.getElementById("ps-reset-modal"));
    }
    var text = demoNote();
    if (!text) return;                     // ứng dụng thật: để form nộp bình thường
    if (f.id === "ps-mode-form" || f.id === "ps-reset-form") applyModeDemo(f);
    /* Bản demo cũng phải ĐÓNG hộp thoại khi bấm "Áp dụng" (yêu cầu 12-12): máy chủ tĩnh không có
       gì để chờ, mà hộp mở nguyên thì che mất chữ vừa in ra ở đầu trang. */
    if (f.id === "ps-reset-form") closeResetModal();
    ev.preventDefault();
    if (demoOnline() && (f.id === "ps-reset-form" || f.id === "ps-mode-form")) {
      chatNotice("Đã bắt đầu một cuộc trò chuyện mới.", false);
      return;                              // cầu nối AI đang chạy: đừng báo "chưa nối được máy chủ"
    }
    showDemoNote(text);
  });

  /* ---- Đổi cách hỏi / làm lại cuộc chuyện trò: làm tại chỗ, không tải lại trang ----

     Trước đây "Áp dụng", "Cuộc trò chuyện mới" và "Khởi động lại" là form POST nên trình duyệt
     nạp lại CẢ trang: đang đứng ở tab "Hỏi đáp Toán" thì nhảy về tab "Nạp File/Tập tin", mất chỗ
     đang cuộn, loá màn hình giữa câu chuyện (yêu cầu người dùng 10-12). Form POST vẫn nằm nguyên
     trong HTML cho máy tắt JS; ở đây chỉ chặn lúc nộp rồi gọi đường JSON của module (`/che-do`,
     `/khoi-dong-lai` — cùng một hàm dịch vụ với nhánh POST trong routes, nên không hai lối nói khác
     nhau), rồi sửa đúng vài chỗ trên màn hình.

     Từ 10-12 hai lối "Cuộc trò chuyện mới" + "Khởi động lại" GỘP thành MỘT nút: nút đó chỉ mở hộp
     thoại chọn cách hỏi, việc tạo cuộc do /khoi-dong-lai lo — vì tạo cuộc trước khi chọn thì Lịch sử
     sẽ nhận thêm một cuộc rỗng.

     KHÔNG dùng `AIWait`: những việc này chỉ ghi DB, không có lượt model nào nên không có gì để chờ. */
  function chatNotice(text, isError) {
    var slot = byId("ps-chat-notice");
    if (!slot) return;
    slot.textContent = text || "";
    slot.className = "alert py-2 small " + (isError ? "alert-danger" : "alert-success");
    slot.hidden = !text;
  }

  function revealChatMain() {
    var main = byId("ps-chat-main");
    if (main) main.hidden = false;
  }

  /* Khung chuyện trò về MỘT cuộc trắng: xoá bóng nói bằng `remove()` chứ không gán chuỗi HTML —
     cả tệp giữ quy tắc không dựng HTML từ chữ. Lời gợi ý do máy chủ gửi về (`empty`), JS không
     tự dịch lại, nếu không hai màn hình sẽ nói hai câu khác nhau cho cùng một chế độ. */
  function resetLog(hint) {
    /* Cuộc mới = phiên mới: mọi MP3 đã sinh trong cuộc vừa rồi bị rút khỏi bộ nhớ trình duyệt,
       đúng yêu cầu 12-14 ("sau phiên làm việc thì xoá âm thầm"). Tệp đính kèm cũng thuộc cuộc vừa
       rồi — để lại thì câu hỏi đầu của cuộc mới mang theo bài của cuộc cũ. */
    stopListen();
    clearAudioCache();
    attachReset();
    if (!log) return;
    [].slice.call(log.querySelectorAll(".ps-msg")).forEach(function (node) { node.remove(); });
    var p = log.querySelector(".ps-empty");
    if (!p) {
      p = document.createElement("p");
      p.className = "ps-empty mb-0";
      log.appendChild(p);
    }
    p.textContent = hint || "";
  }

  function pickedMode(form) {
    var hit = form && form.querySelector('input[name="mode"]:checked');
    return hit ? hit.value : "";
  }

  /* Hai nơi chọn cách hỏi (bộ radio trên đầu và bộ trong hộp thoại "Khởi động lại") phải tick
     cùng một giá trị sau khi máy chủ đã chốt — máy chủ trả `mode` thật sự nó lưu. */
  function syncMode(mode) {
    if (!mode) return;
    ['#ps-mode-form input[name="mode"]', '#ps-reset-form input[name="mode"]']
      .forEach(function (sel) {
        [].slice.call(document.querySelectorAll(sel)).forEach(function (input) {
          input.checked = input.value === mode;
        });
      });
  }

  var actionBusy = false;            // bấm đúp "Áp dụng" không được tạo hai cuộc

  function chatAction(url, body, done) {
    if (!url || !box) return false;                 // thiếu đường nối: để form POST gốc lo
    if (actionBusy) return true;
    actionBusy = true;
    window.setTimeout(function () { actionBusy = false; }, 1500);
    if (body && !body.chat_id) body.chat_id = parseInt(box.getAttribute("data-chat") || "0", 10) || 0;
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf() },
      credentials: "same-origin",
      body: JSON.stringify(body || {})
    }).then(function (resp) { return resp.json().catch(function () { return { ok: false }; }); })
      .then(function (data) {
        if (!data || !data.ok) {
          chatNotice((data && data.message) || "Hệ thống chưa lưu được lựa chọn.", true);
          return;
        }
        box.setAttribute("data-chat", String(data.chat_id || 0));
        // "Cuộc trò chuyện mới"/"Chơi lại" tạo cuộc ngay lúc bấm — tab Lịch sử phải thấy nó.
        hsDirty = true;
        revealChatMain();
        chatNotice(data.notice || "", false);
        if (done) done(data);
      })
      .catch(function () {
        chatNotice("Không lưu được lựa chọn. Kiểm tra kết nối rồi thử lại.", true);
      });
    return true;
  }

  /* Máy có phải mở lời không thì máy chủ quyết (`ask_opening`): nó biết cuộc còn trắng hay đã
     có lời, JS chỉ nhìn cờ mà gọi lại `askOpening()` — đừng đoán bằng chuỗi "ai_hoi". */
  function afterChatAction(data, whiteLog) {
    syncMode(data.mode);
    if (whiteLog || !log || !log.querySelector(".ps-msg")) resetLog(data.empty);
    if (data.ask_opening) { askOpening(); return; }
    focusChat();
  }

  /* Ba nhánh dự phòng của `bindChatActions` (đổi cách hỏi / mở cuộc / làm lại cuộc) từng gọi thẳng
     `form.submit()`, mà lối đó BỎ QUA sự kiện submit nên mọi listener chặn phía trên đều vô hiệu: trên
     bản Pages nó đưa trình duyệt thẳng tới trang "405 Not Allowed" của GitHub (đo thật 16-12 — gỡ
     `#ps-reset-modal` rồi bấm "Cuộc trò chuyện mới" là rơi đúng vào đó). Bản tĩnh không có máy chủ để
     POST, nên in chữ demo ngay trong trang, cùng khuôn với `applyModeDemo`; ứng dụng trên máy — không
     bao giờ được châm `DEMO_STATIC_AUTH` — vẫn nộp form như cũ. Chữ đọc trễ: `DEMO_AI_MESSAGE` nằm ở
     cuối <head>, sau khi tệp này bắt đầu chạy. */
  function submitOrNote(form) {
    if (!window.DEMO_STATIC_AUTH) { form.submit(); return; }
    var text = demoNote() || String(window.DEMO_AI_MESSAGE || "").trim();
    if (text) showDemoNote(text);
  }

  function bindChatActions() {
    /* Bản demo Pages không có máy chủ: ba đường JSON ở đây chỉ tổ báo lỗi mạng, mà chữ demo lại
       được châm vào CUỐI <head> nên phải đọc lúc BẤM chứ không đọc lúc gắn listener (ngay đầu tệp
       đã cảnh báo chỗ này). Mạch xử lý riêng của bản demo (`applyModeDemo` ở listener cấp
       document) vẫn còn nguyên: thả cho sự kiện nổi lên đó. */
    bindModeForm();
    bindNewChat();
  }

  function bindModeForm() {
    var modeForm = byId("ps-mode-form");
    if (modeForm) modeForm.addEventListener("submit", function (ev) {
      if (demoNote()) return;
      ev.preventDefault();
      if (chatAction(urls.setMode, { mode: pickedMode(modeForm) }, function (data) {
        afterChatAction(data, false);
      })) return;
      submitOrNote(modeForm);     // JS không nối được đường JSON: bản tĩnh in chữ, máy thật nộp form
    });
  }

  function bindNewChat() {

    /* Nút "Cuộc trò chuyện mới" (yêu cầu người dùng 10-12): hai lối cũ gộp thành MỘT nút, nên bấm
       nút này là MỞ hộp thoại chọn cách hỏi — đúng hộp thoại mà "Khởi động lại" từng mở. Việc tạo
       cuộc thật nằm ở form `#ps-reset-form` bên dưới: "Áp dụng" gọi /khoi-dong-lai, vừa mở cuộc mới
       vừa ghi chế độ đã chọn. Không gọi /cuoc-moi ở đây nữa: tạo cuộc trước rồi mới chọn cách hỏi sẽ
       để lại một cuộc rỗng trong Lịch sử. Máy tắt JavaScript thì form vẫn nộp `action=cuoc_moi` như
       trước, nên người dùng không mất lối dùng được. */
    var newForm = byId("ps-new-form");
    if (newForm) newForm.addEventListener("submit", function (ev) {
      ev.preventDefault();
      /* Yêu cầu 17-12: đã bấm "Nhớ chọn lựa này" một lần thì lần sau KHÔNG hỏi lại. Bấm nút
         này là mở cuộc mới thẳng theo chế độ đã cất — `apply` tick sẵn radio nên `pickedMode`
         đọc đúng giá trị nhớ, còn `#ps-reset-apply` (.click) đưa lượt nộp đi qua ĐÚNG mạch xử lý
         sẵn có (JSON `/khoi-dong-lai`, bản tĩnh thì `applyModeDemo`), không tự chế request mới. */
      var reset = byId("ps-reset-modal");
      var applyBtn = byId("ps-reset-apply");
      if (reset && applyBtn && window.RememberChoice && window.RememberChoice.apply(reset)) {
        applyBtn.click();
        return;
      }
      var modal = modalOf("ps-reset-modal");
      if (modal && modal.show) { modal.show(); return; }
      submitOrNote(newForm);     // không mở được hộp thoại: bản tĩnh in chữ demo, đừng POST vào tệp
    });

    var resetForm = byId("ps-reset-form");
    if (resetForm) resetForm.addEventListener("submit", function (ev) {
      if (demoNote()) return;
      ev.preventDefault();
      /* Yêu cầu 12-12: bấm "Áp dụng" là hộp thoại đóng NGAY, trước cả khi biết lượt
         /khoi-dong-lai thành hay hỏng. Chữ xác nhận lẫn chữ báo lỗi đều in ở `#ps-chat-notice`
         NGOÀI hộp thoại, nên giữ hộp mở là che mất chính cái tin nhắn vừa gửi cho người dùng. */
      closeResetModal();
      if (!chatAction(urls.restart, { mode: pickedMode(resetForm) }, function (data) {
        afterChatAction(data, true);
      })) submitOrNote(resetForm);
    });
  }

  /* Hộp thoại Bootstrap theo cùng khuôn `stepModal()`: có Bootstrap thì dùng hiệu ứng, không có
     vẫn mở/đóng được bằng style. */
  function modalOf(id) {
    var el = document.getElementById(id);
    if (!el) return null;
    if (window.bootstrap && window.bootstrap.Modal) {
      return window.bootstrap.Modal.getOrCreateInstance(el);
    }
    return {
      show: function () { el.style.display = "block"; el.classList.add("show"); },
      hide: function () { el.style.display = "none"; el.classList.remove("show"); }
    };
  }

  /* Đóng hộp thoại "Cuộc trò chuyện mới" theo cả hai bản: có Bootstrap thì Bootstrap gỡ luôn
     lớp phủ `.modal-backdrop`, không có thì về kiểu ẩn bằng style của `modalOf`. */
  function closeResetModal() {
    var modal = modalOf("ps-reset-modal");
    if (modal && modal.hide) modal.hide();
  }

  /* ---- Ô gõ nhanh: Enter là nộp, khỏi đụng vào ô công thức ----

     Yêu cầu người dùng 10-12: thêm MỘT textbox phía trên vùng CKEditor, gõ xong Enter là gửi.
     Enter trong CKEditor VẪN xuống dòng như lúc viết bài tự luận trong đề thi (luật 09-12 còn
     hiệu lực) — cái thay đổi là ô mới này có phím Enter riêng, nên phải gắn tay chứ không trông
     vào "nộp form ẩn" của trình duyệt: khi nút "Gửi" đã sang thanh công cụ thì trong form không
     còn nút nộp nào nhìn thấy được. */
  function quickBox() { return byId("ps-chat-quick"); }

  function quickText() {
    var q = quickBox();
    return q ? String(q.value || "").trim() : "";
  }

  /* Ưu tiên ô nhanh: nó là thứ học sinh vừa gõ và vừa nhấn Enter. Hai ô cùng có chữ mà gửi cả
     hai thì câu hỏi thành một đoạn lộn xộn, còn bỏ ô nhanh thì đúng ý "gõ tắt" hơn. */
  function questionText(area) {
    var fast = quickText();
    if (fast) return fast;
    return area ? chatText(area).trim() : "";
  }

  function bindQuickBox() {
    var q = quickBox();
    if (!q) return;
    attachPlainPaste(q);
    q.addEventListener("keydown", function (ev) {
      if (ev.key !== "Enter" || ev.shiftKey) return;
      ev.preventDefault();
      send(ev);
    });
  }

  /* Nút "Gửi" vào THANH CÔNG CỤ của CKEditor, bên phải nút "Gợi ý ∑" (yêu cầu 10-12). essay_editor.js
     gắn nút "Gợi ý" TRƯỚC khi báo sự kiện `essay-editor`, nên append ở đây tự động rơi về phía
     phải; `margin: 0 6px` trong CSS giữ khoảng hai bên. Khi CKEditor không tải được thì nút "Gửi"
     trần trong form vẫn còn đó (CSS ẩn nó đi đúng lúc có editor). */
  function toolbarOf(editor) {
    try {
      var tv = editor.ui && editor.ui.view && editor.ui.view.toolbar;
      if (tv && tv.element) return tv.element;
    } catch (e) { /* editor chưa render xong */ }
    var root = null;
    try { root = editor.editing.view.getDomRoot(); } catch (e2) { return null; }
    var host = root && root.closest ? root.closest(".ck-editor") : null;
    return host ? host.querySelector(".ck-toolbar") : null;
  }

  function mountSendButton(editor) {
    var bar = toolbarOf(editor);
    if (!bar || bar.querySelector(".ps-ck-send")) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ck ck-button ck-button_with-text ps-ck-send";
    btn.setAttribute("title", "Gửi câu hỏi này (Ctrl+Enter)");
    var label = document.createElement("span");
    label.className = "ck-button__label";
    label.textContent = "Gửi";
    btn.appendChild(label);
    // Giữ con trỏ ở nguyên ô soạn thảo khi bấm bằng chuột (cùng lý do với nút "Gợi ý ∑").
    btn.addEventListener("mousedown", function (ev) { ev.preventDefault(); });
    btn.addEventListener("click", function (ev) { ev.preventDefault(); send(ev); });
    bar.appendChild(btn);
    try { editor.keystrokes.set("Ctrl+Enter", function (_ev, stop) { stop(); send(null); }); } catch (e) { /* bản editor cũ */ }
    var form = byId("ps-chat-form");
    if (form) form.classList.add("ps-has-editor");
  }

  /* Nhãn "Đính kèm tập tin" lên CÙNG thanh công cụ, mép trái ngoài cùng (yêu cầu 17-12). Dời CHÍNH
     CÁI nhãn của hàng đính kèm chứ không tạo nút mới: `for="ps-attach-file"` vẫn mở hộp chọn file kể
     cả khi tắt JS, `attachParts()` tra theo id nên không có hai ô trùng id, và `attachPaint()` vẫn
     khoá/nhả `.is-off` đúng nhãn đó lúc đang đọc tệp. `insertBefore(..., firstChild)` chứ không
     append: essay_editor.js đã gắn "Gợi ý ∑" TRƯỚC khi báo sự kiện `essay-editor` còn mountSendButton
     vừa nối "Gửi" vào cuối, nên nối tiếp sẽ rơi về phía phải. CKEditor không tải được thì hàm này
     không chạy — nhãn ở lại hàng cũ ngay dưới ô gõ. */
  function mountAttachButton(editor) {
    var p = attachParts();
    if (!p || !p.label) return;            // trang không có lối đọc tệp thật: hàng đính kèm không vẽ
    var bar = toolbarOf(editor);
    if (!bar || bar === p.label.parentNode) return;
    bar.insertBefore(p.label, bar.firstChild);
  }

  /* ---- Tab "Lịch sử trò chuyện" (yêu cầu người dùng 10-12) ----

     Máy chủ in ra MỌI cuộc của máy này; bộ lọc THEO NGÀY / THEO TUẦN / THEO THÁNG chạy bằng JS
     trên đúng danh sách đó, nên bản Pages không có máy chủ vẫn lọc được y như trong ứng dụng.
     Tuần tính từ THỨ HAI (lịch Việt Nam), tháng in "Tháng MM/YYYY". Hàng thiếu `data-nc` (DB không
     có mốc) thành nhóm "Chưa rõ ngày" ở cuối danh sách — thà nhóm riêng còn hơn biến mất. */

  /* Bảng lịch sử chỉ được in MỘT lần lúc tải trang, còn cuộc hỏi thì sinh ra ngay sau đó.
     Cờ này nói "có gì thay đổi, lần tới mở tab là phải xin lại bảng" — xin lúc mở tab chứ không
     xin sau mỗi lượt trả lời để người hỏi không phải chờ thêm một vòng mạng giữa câu. */
  var hsDirty = false;

  function hsRows() {
    return [].slice.call(document.querySelectorAll("#ps-hs-body tr[data-chat]"));
  }

  function hsDate(iso) {
    var d = new Date(String(iso || "") + "T00:00:00");
    return isNaN(d.getTime()) ? null : d;
  }

  function hsDmy(d) {
    return pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + "/" + d.getFullYear();
  }

  function hsKey(mode, iso) {
    if (mode === "all") return "all";
    if (mode === "month") return String(iso || "").slice(0, 7);
    if (mode !== "week") return String(iso || "");
    var d = hsDate(iso);
    if (!d) return "";
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));      // lùi về thứ Hai
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function hsLabel(mode, key) {
    if (mode === "all") return "Tất cả";
    if (!key) return "Chưa rõ ngày";
    if (mode === "month") return "Tháng " + key.slice(5, 7) + "/" + key.slice(0, 4);
    var d = hsDate(key);
    if (!d) return key;
    if (mode === "day") return "Ngày " + hsDmy(d);
    var end = new Date(d.getTime());
    end.setDate(end.getDate() + 6);
    return "Tuần " + hsDmy(d) + " – " + hsDmy(end);
  }

  /* Tìm không dấu: "dao ham" ra "Đạo hàm". */
  function hsFold(text) {
    var t = String(text || "").toLowerCase();
    try { t = t.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) { /* trình duyệt cũ */ }
    return t.replace(/\u0111/g, "d").replace(/\s+/g, " ").trim();
  }

  function hsApply() {
    var modeSel = byId("ps-hs-mode"), valSel = byId("ps-hs-value");
    if (!modeSel) return;
    var mode = modeSel.value;
    var want = valSel ? valSel.value : "";
    var find = hsFold((byId("ps-hs-find") || {}).value || "");
    var shown = 0;
    hsRows().forEach(function (tr) {
      var hit = mode === "all" || hsKey(mode, tr.getAttribute("data-nc") || "") === want;
      if (hit && find) hit = hsFold(tr.cells[0] ? tr.cells[0].textContent : "").indexOf(find) >= 0;
      tr.hidden = !hit;
      if (hit) shown += 1;
    });
    var count = byId("ps-hs-count");
    var total = hsRows().length;
    if (count) count.textContent = shown + " cuộc" + (total > shown ? " (tất cả có " + total + ", chọn \u201cTất cả\u201d để xem hết)" : "");
    var none = byId("ps-hs-none");
    if (none) {
      none.hidden = shown > 0;
      none.textContent = !total ? "Chưa có cuộc trò chuyện nào. Sang tab \u201cHỏi đáp Toán\u201d để hỏi câu đầu tiên."
        : find ? "Không có cuộc nào khớp chữ em tìm trong kỳ đang chọn." : "Không có cuộc trò chuyện nào trong kỳ đã chọn.";
    }
    var wipe = byId("ps-hs-wipe");
    if (wipe) wipe.hidden = !total;
    var tbl = byId("ps-hs-body");
    if (tbl && tbl.closest) tbl.closest("table").hidden = shown === 0;
  }

  function hsFill() {
    var keep = arguments[0];           // `true`: giữ kỳ đang xem (sau khi xoá một dòng)
    var modeSel = byId("ps-hs-mode"), valSel = byId("ps-hs-value");
    if (!modeSel || !valSel) return;
    var mode = modeSel.value, was = valSel.value;
    var counts = {}, order = [];
    hsRows().forEach(function (tr) {
      var k = hsKey(mode, tr.getAttribute("data-nc") || "");
      if (!counts.hasOwnProperty(k)) { counts[k] = 0; order.push(k); }
      counts[k] += 1;
    });
    // Mốc "YYYY..." xếp chữ số đúng thứ tự thời gian; hàng thiếu mốc để xuống cuối chứ không mất.
    var list = order.filter(Boolean).sort().reverse();
    if (order.indexOf("") >= 0) list.push("");
    while (valSel.firstChild) valSel.removeChild(valSel.firstChild);
    list.forEach(function (k) {
      var opt = document.createElement("option");
      opt.value = k;
      opt.textContent = hsLabel(mode, k) + " (" + counts[k] + ")";
      valSel.appendChild(opt);
    });
    valSel.disabled = list.length < 2;
    if (list.length) valSel.value = keep === true && was && list.indexOf(was) >= 0 ? was : list[0];
    hsApply();
  }

  /* Nhãn tab do Jinja in ra một lần lúc tải trang, nên xoá cuộc ngay trên trang thì con số ấy lệch
     khỏi danh sách. Viết lại đúng bằng số hàng còn lại trong bảng — đếm hàng chứ không trừ một, vì
     hàng có thể đã bị gỡ bằng tay ở lượt trước. */
  function hsTabCount() {
    var tab = byId("ps-tab-history");
    if (!tab) return;
    var label = tab.textContent.replace(/\s*\([^)]*\)\s*$/, "").trim();
    tab.textContent = label + " (" + hsRows().length + ")";
  }

  /* ===== Lịch sử của TRANG WEB TĨNH: cất theo dấu vân tay của trình duyệt =====
     Bản Pages không có máy chủ Flask nên `personal_chat` không cất được lời nào: tải lại trang là
     khung chuyện trò sạch trắng. Yêu cầu 11-12: người ghé web được gán một "user" theo đúng dấu
     máy, và lần sau trở lại với cùng dấu đó thì phải thấy lại lời mình đã hỏi.

     Chìa khóa là `SoftMathIdentity.userId()` (static/js/device_identity.js): mã 64 bit dẫn từ các
     DẤU RẺ của trình duyệt (UA, màn hình + độ sâu màu, múi giờ, ngôn ngữ, nền tảng, số nhân, bộ
     nhớ, điểm chạm), tự lưu vào localStorage nên ổn định qua nhiều lần ghé mà không cần cookie,
     tài khoản hay mã máy.

     Ứng dụng thật KHÔNG đi qua khối này — `staticSite()` chặn ngay cửa: DB mới là nguồn lịch sử,
     còn bộ nhớ trình duyệt thì khách xoá sạch lúc nào không ai biết. */
  var SETS_PREFIX = "sm_personal_chat.v1.";
  var SETS_MAX = 20;        // 20 cuộc gần nhất: đủ đọc, không phình localStorage
  var MSGS_MAX = 80;        // cuộc dài quá thì lời cũ nhất rơi trước

  function staticSite() {
    return !live && !!box && box.getAttribute("data-demo-user") === "1";
  }

  function setsKey() {
    var id = "";
    if (window.SoftMathIdentity && typeof window.SoftMathIdentity.userId === "function") {
      try { id = String(window.SoftMathIdentity.userId() || ""); } catch (e) { id = ""; }
    }
    if (/^u-[0-9a-z]{16}$/.test(id)) return SETS_PREFIX + id;
    /* Không có mã máy thì theo tài khoản đang đăng nhập trên trang web, còn lại một ngăn chung của trình duyệt. */
    var who = null;
    try { who = window.authStatic && window.authStatic.read ? window.authStatic.read() : null; } catch (e2) { who = null; }
    var name = String((who && (who.email || (who.user && who.user.email) || who.id)) || "khach");
    return SETS_PREFIX + "w-" + name.toLowerCase().replace(/[^0-9a-z]+/g, "-").slice(0, 60);
  }

  function setsLoad() {
    var key = setsKey();
    if (!key) return [];
    var list;
    try { list = JSON.parse(window.localStorage.getItem(key) || "[]"); } catch (e) { return []; }
    if (!Array.isArray(list)) return [];
    return list.filter(function (s) { return s && s.day && Array.isArray(s.msgs) && s.msgs.length; });
  }

  function setsSave(list) {
    var key = setsKey();
    if (!key) return;
    try { window.localStorage.setItem(key, JSON.stringify(list.slice(0, SETS_MAX))); } catch (e) { /* chế độ ẩn danh: không cất được, trang vẫn dùng được */ }
  }

  function isoDay(d) {
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  /* Một "cuộc" của trang tĩnh = MỘT NGÀY nói chuyện. Trang tĩnh không có lối tạo cuộc thật
     (nút "Cuộc trò chuyện mới" POST về Flask nên chỉ mở hộp thoại chết), vì vậy tách theo ngày
     là ranh giới duy nhất vừa có nghĩa vừa không cần máy chủ. */
  var demoFresh = true;          // mới vào trang, hoặc vừa bấm "Cuộc trò chuyện mới": câu kế mở cuộc mới
  var demoAt = 0;                // cuộc đang mở là hàng thứ mấy trong danh sách

  function openSet(list) {
    var today = isoDay(new Date());
    if (!demoFresh && list[demoAt]) {               // nói tiếp cuộc đang mở: đưa nó lên đầu danh sách
      var held = list.splice(demoAt, 1)[0];
      held.day = today;
      list.unshift(held);
      demoAt = 0;
      return held;
    }
    demoFresh = false;
    demoAt = 0;
    var set = { day: today, title: "", msgs: [] };
    list.unshift(set);
    while (list.length > SETS_MAX) list.pop();
    return set;
  }

  function recordTurn(role, text) {
    if (!staticSite() || !text) return;
    var list = setsLoad();
    var set = openSet(list);
    set.msgs.push({ role: role, text: String(text).slice(0, 4000), time: nowText() });
    while (set.msgs.length > MSGS_MAX) set.msgs.shift();
    if (!set.title && role === "user") set.title = String(text).slice(0, 60);
    setsSave(list);
    drawDemoSets();       // hỏi xong là tab Lịch sử phải thấy ngay, khỏi chờ tải lại (bug_012)
  }

  function demoCell(text, cls) {
    var td = document.createElement("td");
    if (cls) td.className = cls;
    td.textContent = text;              // chữ thuần: luật của tệp này cấm dựng DOM từ chuỗi HTML
    return td;
  }

  function demoButton(cls, label, id) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.textContent = label;
    b.setAttribute("data-id", String(id));
    return b;
  }

  function demoRow(set, index) {
    var tr = document.createElement("tr");
    var id = String(index + 1);
    tr.setAttribute("data-chat", id);
    tr.setAttribute("data-nc", set.day);
    tr.appendChild(demoCell(set.title || "Cuộc trò chuyện"));
    tr.appendChild(demoCell("—"));      // trang tĩnh không chọn "cách hỏi": mọi lời đều là em hỏi
    tr.appendChild(demoCell(String(set.msgs.length), "text-end"));
    tr.appendChild(demoCell((set.msgs[set.msgs.length - 1] || {}).time || "", "small text-nowrap"));
    var last = demoCell("", "text-nowrap");
    last.appendChild(demoButton("btn btn-outline-secondary btn-sm ps-hs-open", "Mở", id));
    last.appendChild(demoButton("btn btn-outline-danger btn-sm ps-hs-del", "Xóa", id));
    tr.appendChild(last);
    return tr;
  }

  /* Dựng lại bảng "Lịch sử trò chuyện" từ bộ nhớ máy: hàng in ra ĐÚNG khuôn hàng của máy chủ
     (năm cột, `data-nc` cho bộ lọc ngày/tuần/tháng, hai nút Mở/Xóa) nên `hsFill`/`hsApply`/
     `hsTabCount` chạy y nguyên, không phải nhân bản luật lọc sang một nhánh riêng. */
  function drawDemoSets() {
    var body = byId("ps-hs-body");
    if (!body || !staticSite()) return;
    var list = setsLoad();
    while (body.firstChild) body.removeChild(body.firstChild);
    list.forEach(function (set, index) { body.appendChild(demoRow(set, index)); });
    hsFill();
    hsTabCount();
  }

  function setMessages(list, index) {
    var set = list[index];
    if (!set) return [];
    return set.msgs.map(function (m) {
      return { role: m.role, content: m.text, time: m.time };
    });
  }

  /* Mở lại một cuộc đã cất trên chính máy này: không có đường `/cuoc/<id>/mo` nào để gọi, nên
     con số trong danh sách CHÍNH LÀ chỉ mục của hàng. */
  function demoOpen(index) {
    var set = setsLoad()[index];
    if (!set) { chatNotice("Không tìm thấy cuộc đã lưu trên máy này.", true); return; }
    demoFresh = false;
    demoAt = index;
    renderHistory(setMessages([set], 0));
    if (window.DemoAI && window.DemoAI.restore) window.DemoAI.restore(setMessages([set], 0));
    showChatTab();
  }

  function demoDelete(index) {
    var list = setsLoad();
    if (!list[index]) return;
    list.splice(index, 1);
    setsSave(list);
    drawDemoSets();
    if (!demoFresh && index === demoAt) {
      demoFresh = true;
      if (window.DemoAI && window.DemoAI.reset) window.DemoAI.reset();
      resetLog("Cuộc vừa xoá đang mở; hỏi tiếp sẽ thành cuộc mới.");
    } else if (index < demoAt) demoAt -= 1;
    chatNotice("Đã xoá cuộc trò chuyện.", false);
  }

  /* Đầu lượt ghé (30-12): khung hỏi đáp TRẮNG, cuộc trước nằm ở tab Lịch sử; kèm một nút nói tiếp cuộc gần nhất. */
  function restoreDemoChat() {
    if (!staticSite()) return;
    drawDemoSets();
    var list = setsLoad(), hint = log && log.querySelector(".ps-empty");
    if (!list.length || !hint || log.querySelector(".ps-msg")) return;
    hint.textContent = "Em hỏi câu mới ở đây. Những cuộc trước nằm trong tab \u201cLịch sử trò chuyện\u201d. ";
    hint.appendChild(demoButton("btn btn-sm ps-resume ps-hs-open", "Nói tiếp cuộc gần nhất: " + (list[0].title || "Cuộc trò chuyện"), 1));
  }

  /* Mở lại một cuộc cũ: khung chuyện trò vẽ lại từ lịch sử máy chủ gửi về, đúng khuôn bóng nói của
     lượt vừa gửi — không hai cách trình bày cho cùng một lời. Mốc thời gian do Python `fmt_time`
     định dạng sẵn trong `/cuoc/<id>/mo`, JS không tự đoán format ngày giờ của máy chủ. */
  function renderHistory(list, keepFile) {
    if (!log) return;
    /* Mở một cuộc khác cũng là hết phiên của cuộc đang nghe (yêu cầu 12-14): tiếng của cuộc cũ
       không được nằm lại trong bộ nhớ trình duyệt. */
    clearAudioCache();
    if (!keepFile) attachReset();          // phiếu đính kèm của cuộc cũ không đi theo cuộc mới
    [].slice.call(log.querySelectorAll(".ps-msg")).forEach(function (node) { node.remove(); });
    clearEmpty();
    var rows = list || [];
    rows.forEach(function (m) {
      var steps = m.steps;
      if (!steps && staticSite() && m.role !== "user" && !m.refused && window.DemoAI && window.DemoAI.splitSteps) {
        steps = window.DemoAI.splitSteps(m.content || "");      // bộ nhớ máy chỉ cất chữ: tính lại các bước để vẫn bấm hỏi tiếp được
      }
      var node = bubble(m.role, m.content || "", m.refused, m.branch, steps, m.figure, m.id);
      var stamp = node.querySelector(".ps-time");
      var label = (urls.branches || {})[m.branch || ""] || "";
      if (stamp && m.time) stamp.textContent = m.time + (label ? " · " + label : "");
      // Cùng luật với trang Jinja: chỉ lời của máy, không lời bị chặn lạc đề.
      if (m.role !== "user" && !m.refused) mountListen(node, m.id);
      if (m.reused && m.question) mountAgain(node, m.question);
      log.appendChild(node);
    });
    if (!rows.length) resetLog("");
    if (rows.some(function (m) { return m.role === "user" && /\(Kèm tệp: /.test(m.content || ""); })) {
      window.setTimeout(function () {
        chatNotice("Cuộc này có câu gửi kèm tệp. Muốn hỏi tiếp về tệp đó, em đính kèm lại nhé (máy không giữ tệp cũ).", false);
      }, 0);
    }
    revealChatMain();
    scrollDown();
  }

  function showChatTab() {
    var tab = byId("ps-tab-chat");
    if (!tab) return;
    if (window.bootstrap && window.bootstrap.Tab) window.bootstrap.Tab.getOrCreateInstance(tab).show();
    else tab.click();
  }

  function hsPost(url, button, done, body) {
    var demo = demoNote();
    if (demo) { showDemoNote(demo); return; }      // bản Pages không có máy chủ để mở/xoá cuộc
    if (!url || !box) return;
    button.disabled = true;
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf() },
      credentials: "same-origin", body: JSON.stringify(body || {})
    }).then(function (resp) { return resp.json().catch(function () { return { ok: false }; }); })
      .then(function (data) {
        button.disabled = false;
        if (!data || !data.ok) {
          chatNotice((data && data.message) || "Hệ thống chưa làm được việc này, em thử lại nhé.", true);
          return;
        }
        done(data);
      })
      .catch(function () {
        button.disabled = false;
        chatNotice("Không kết nối được máy chủ nên chưa có gì thay đổi. Kiểm tra mạng rồi thử lại.", true);
      });
  }

  /* Hai ô lọc gắn listener theo PHẦN TỬ nên mỗi lần thay bảng phải gắn lại. Listener cấp
     `document` ở cuối thì KHÔNG cần gắn lại: nó delegate nên sống qua lượt tráo nội dung. */
  function bindHsControls() {
    var modeSel = byId("ps-hs-mode"), valSel = byId("ps-hs-value");
    if (!modeSel) return false;
    modeSel.addEventListener("change", hsFill);
    if (valSel) valSel.addEventListener("change", hsApply);
    var find = byId("ps-hs-find");
    if (find) find.addEventListener("input", hsApply);
    return true;
  }

  /* bug_012: hỏi xong là cuộc mới nằm trong DB rồi, nhưng bảng lịch sử vẫn là bản in lúc tải
     trang — phải F5 mới thấy. Xin lại đúng khối `#ps-history` của cùng trang này rồi dán vào,
     giữ nguyên bộ lọc đang chọn. Chỉ làm lúc tab VỪA mở và thật sự có thay đổi (`hsDirty`), để
     người hỏi không phải chờ thêm một vòng mạng giữa câu. */
  function hsRefresh() {
    if (!hsDirty || demoNote()) return;      // bản Pages không có máy chủ để hỏi lại
    hsDirty = false;
    var host = document.getElementById("ps-history");
    if (!host) return;
    var modeSel = byId("ps-hs-mode"), valSel = byId("ps-hs-value");
    var keepMode = modeSel ? modeSel.value : "";
    var keepVal = valSel ? valSel.value : "";
    fetch(urls.page || window.location.pathname, { credentials: "same-origin" })
      .then(function (resp) { return resp.ok ? resp.text() : ""; })
      .then(function (html) {
        if (!html) return;
        var fresh = new DOMParser().parseFromString(html, "text/html")
          .getElementById("ps-history");
        if (!fresh) return;
        adoptHistory(host, fresh, keepMode, keepVal);
      })
      .catch(function () { /* bảng giữ bản cũ: người dùng tải trang vẫn thấy đủ cuộc */ });
  }

  /** Dán bảng lịch sử mới của máy chủ vào tab, giữ bộ lọc đang chọn. */
  function adoptHistory(host, fresh, keepMode, keepVal) {
        /* Dán bằng CÂY NÚT chứ không chép chuỗi danh sách: luật của tệp này (test
           `test_bo_loc_cua_tab_khong_dung_html_tu_chu_may_khac`) cấm chữ thô vào DOM bằng chuỗi. */
        while (host.firstChild) host.removeChild(host.firstChild);
        while (fresh.firstChild) host.appendChild(fresh.firstChild);
        if (!bindHsControls()) return;
        var ms = byId("ps-hs-mode");
        if (ms && keepMode) ms.value = keepMode;
        hsFill();                            // dựng lại nhóm theo mốc mới
        var vs = byId("ps-hs-value");
        if (vs && keepVal) {
          for (var i = 0; i < vs.options.length; i += 1) {
            if (vs.options[i].value === keepVal) { vs.value = keepVal; break; }
          }
        }
        hsApply();
        hsTabCount();
  }

  function bindHistory() {
    if (!bindHsControls()) return;
    hsFill();
    document.addEventListener("shown.bs.tab", function (ev) {
      var btn = ev.target;
      if (btn && btn.id === "ps-tab-history") hsRefresh();
    });
    document.addEventListener("click", function (ev) {
      var t = ev.target;
      if (!t || !t.classList) return;
      if (t.id === "ps-hs-wipe") {
        if (!window.confirm("Xoá TẤT CẢ " + hsRows().length + " cuộc trò chuyện? Không lấy lại được.")) return;
        if (staticSite()) { setsSave([]); drawDemoSets(); resetLog("Em hỏi câu mới để mở một cuộc mới."); return; }
        hsPost(urls.wipeChats || "", t, function (data) {
          hsRows().forEach(function (tr) { tr.remove(); });
          box.setAttribute("data-chat", "-1");
          resetLog("Em hỏi câu mới để mở một cuộc mới.");
          hsFill();
          hsTabCount();
          chatNotice(data.message || "Đã xoá.", false);
        });
        return;
      }
      if (t.classList.contains("ps-copy")) {
        var owner = t.closest(".ps-msg");
        /* Dán vào Zalo, Word: bỏ dấu "###" và hàng gạch của bảng, giữ chữ và công thức. */
        copyText(String((owner && owner._psText) || "").replace(/^\s*#{1,6}\s+/gm, "").replace(/^\s*\|?[\s:|-]*-{3,}[\s:|-]*$\n?/gm, ""), t);
        return;
      }
      if (t.id === "ps-print-chat" && log && window.PSPrint) { window.PSPrint("Hỏi đáp Toán", log); return; }
      var id = t.getAttribute("data-id");
      if (!id) return;
      if (t.classList.contains("ps-hs-open")) {
        // Trang tĩnh: cuộc cất trong bộ nhớ máy này, không có `/cuoc/<id>/mo` nào để gọi.
        if (staticSite()) { demoOpen(parseInt(t.getAttribute("data-id"), 10) - 1); return; }
        hsPost((urls.openChat || "").replace(/\/0\/mo$/, "/" + id + "/mo"), t, function (data) {
          box.setAttribute("data-chat", String(data.chat_id || id));
          renderHistory(data.messages);
          syncMode(data.mode);
          showChatTab();
          chatNotice(data.notice || "", false);
        });
      } else if (t.classList.contains("ps-hs-name")) {
        var line = t.closest("tr"), cell = line && line.cells[0];
        var name = window.prompt("Tên mới của cuộc trò chuyện:", cell ? cell.textContent.trim() : "");
        if (!name || !name.trim()) return;
        hsPost((urls.renameChat || "").replace(/\/0\/ten$/, "/" + id + "/ten"), t, function (data) {
          if (cell) cell.textContent = data.title || name.trim();
        }, { title: name.trim() });
      } else if (t.classList.contains("ps-hs-del")) {
        var what = t.closest("tr") && t.closest("tr").cells[0] ? t.closest("tr").cells[0].textContent.trim() : "cuộc này";
        if (!window.confirm("Xóa hẳn \"" + what + "\"? Mọi lời trong cuộc sẽ mất, không lấy lại được.")) return;
        if (staticSite()) { demoDelete(parseInt(t.getAttribute("data-id"), 10) - 1); return; }
        hsPost((urls.deleteChat || "").replace(/\/0\/xoa$/, "/" + id + "/xoa"), t, function () {
          var row = document.querySelector('#ps-hs-body tr[data-chat="' + id + '"]');
          if (row) row.remove();
          if (box && String(box.getAttribute("data-chat") || "") === String(id)) {
            box.setAttribute("data-chat", "-1");       // -1: câu kế mở cuộc MỚI, không nối vào cuộc cũ khác
            resetLog("Cuộc vừa xoá đang mở. Em hỏi câu mới thì máy mở một cuộc mới.");
          }
          hsFill(true);
          hsTabCount();
          chatNotice("Đã xoá cuộc trò chuyện.", false);
        });
      }
    });
  }

  /* Đường dẫn + nhãn do personal_study.html in ở khối dữ liệu #ps-config; đọc lại mỗi lượt vì AJAX thay trang. */
  function pageConfig() {
    var node = document.getElementById("ps-config");
    if (!node) return window.PERSONAL_STUDY || {};
    try { return JSON.parse(node.textContent); } catch (e) { return {}; }
  }

  /* ===== Trang web (GitHub Pages) nối thẳng máy chủ =====
     Khách đã đăng nhập và máy đang bật: lấy đúng trang của ứng dụng qua cầu nối (static/js/app_bridge.js),
     chép phần khác nhau (cách hỏi, lịch sử, đường dẫn) vào trang tĩnh. Từ đó mọi nút đi ĐÚNG đường của bản
     cài trên máy: lịch sử, đổi tên, giải lại, tiến độ, đề thi. Không nối được thì giữ nguyên lối cũ. */
  var live = false;
  var livePending = null;

  function demoOnline() {
    return !live && !!(window.DemoAI && window.DemoAI.online && window.DemoAI.online());
  }

  function liveNote(state) {
    var bar = byId("ps-hub-bar");
    if (!bar) return;
    var note = byId("ps-live-note");
    if (!note) {
      note = document.createElement("p");
      note.id = "ps-live-note";
      note.className = "ps-hub-note";
      bar.appendChild(note);
    }
    while (note.firstChild) note.removeChild(note.firstChild);
    note.hidden = !state;
    if (!state) return;
    note.textContent = state === "login"
      ? "Em đăng nhập để hỏi Giáo viên, làm đề, lưu lịch sử và tiến độ như trong ứng dụng. "
      : "Máy chủ đang tắt nên lịch sử và tiến độ tạm thời chưa mở được. Vẽ hình, sơ đồ và lý thuyết vẫn dùng được. ";
    if (state === "login" && typeof window.authModalOpen === "function") {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-primary btn-sm";
      btn.textContent = "Đăng nhập";
      btn.addEventListener("click", function () { window.authModalOpen("/login", "Đăng nhập"); });
      note.appendChild(btn);
    }
  }

  function goLive() {
    var bridge = window.AppBridge;
    if (!staticSite() || !bridge || !bridge.on || !bridge.on() || !window.fetch) return;
    var who = window.authStatic && window.authStatic.read ? window.authStatic.read() : null;
    if (!who || !who.token) { liveNote("login"); return; }
    var stop = typeof window.AbortController === "function" ? new window.AbortController() : null;
    var timeout = window.setTimeout(function () { if (stop) stop.abort(); }, 9000);
    livePending = window.fetch((urls.page || "/hoc-tap-ca-nhan/") + (window.location.search || ""),
                               stop ? { signal: stop.signal } : {}).then(function (resp) {
      return resp.ok ? resp.text() : "";
    }).then(function (html) {
      var doc = html ? new DOMParser().parseFromString(html, "text/html") : null;
      var real = doc && doc.getElementById("personal-study-chat");
      return real && real.getAttribute("data-demo-user") !== "1" ? adoptLive(doc, real) : false;
    }).catch(function () { return false; }).then(function (ok) {
      window.clearTimeout(timeout);
      livePending = null;
      window.PSLivePending = null;
      liveNote(ok ? "" : "off");
      return ok;
    });
    window.PSLivePending = livePending;
    if (window.Steady) window.Steady.hold(livePending, 4000);      // nối được máy chủ rồi hãy hiện: cách hỏi, lịch sử, nút đều đổi
  }

  function adoptLive(doc, real) {
    var conf = doc.getElementById("ps-config");
    try { urls = JSON.parse(conf.textContent); } catch (e) { return false; }
    live = true;
    window.PSLive = true;
    if (window.AppBridge.setLive) window.AppBridge.setLive();
    ["data-demo-user", "data-chat", "data-who", "data-tts", "data-url"].forEach(function (key) {
      box.setAttribute(key, real.getAttribute(key) || "");
    });
    var own = byId("ps-config");
    if (own) own.textContent = conf.textContent;
    var main = byId("ps-chat-main"), form = doc.getElementById("ps-mode-form");
    if (main && form && !byId("ps-mode-form")) { main.parentNode.insertBefore(form, main); bindModeForm(); }
    var asked = doc.getElementById("ps-asked");
    if (asked && !byId("ps-asked")) box.parentNode.insertBefore(asked, box);
    var hint = log && log.querySelector(".ps-empty"), fresh = doc.querySelector("#personal-study-log .ps-empty");
    if (hint && fresh) hint.parentNode.replaceChild(fresh, hint);
    var host = byId("ps-history"), rows = doc.getElementById("ps-history");
    if (host && rows) adoptHistory(host, rows, "", "");
    if (typeof window.CustomEvent === "function") document.dispatchEvent(new window.CustomEvent("ps-live", { detail: { doc: doc } }));
    return true;
  }

  /* Đăng nhập ngay trên trang (cửa sổ nổi, không tải lại): chủ dữ liệu vừa đổi nên lấy lại dấu chủ, cuộc đang mở và
     danh sách Lịch sử của tài khoản. Câu đang gõ, tệp đính kèm, đề vừa ra vẫn nguyên trên màn hình. */
  function adoptAccount() {
    if (staticSite()) { goLive(); return; }
    if (!box || !window.DOMParser) return;
    window.fetch(urls.page || window.location.pathname, { credentials: "same-origin" }).then(function (resp) {
      return resp.ok ? resp.text() : "";
    }).then(function (html) {
      var doc = html ? new DOMParser().parseFromString(html, "text/html") : null;
      var real = doc && doc.getElementById("personal-study-chat");
      if (!real) return;
      box.setAttribute("data-who", real.getAttribute("data-who") || "");
      box.setAttribute("data-chat", real.getAttribute("data-chat") || "0");
      hsDirty = true;
    }).catch(function () { /* mất mạng: lượt gửi sau sẽ báo */ });
  }
  document.addEventListener("auth:signed-in", adoptAccount);

  /* ===== Hai cửa sổ cùng mở một cuộc =====
     Bên này hỏi xong thì báo; bên kia (cùng cuộc, không đang chờ) lấy lại lời mới. Quay lại cửa sổ sau khi
     học ở máy khác cũng kiểm một lần. */
  var bus = null;
  var pulledAt = 0;
  try { bus = typeof window.BroadcastChannel === "function" ? new window.BroadcastChannel("ps-chat") : null; } catch (e) { bus = null; }

  function openedChat() { return box ? parseInt(box.getAttribute("data-chat") || "0", 10) || 0 : 0; }

  function tellTabs(chatId) {
    if (bus && chatId) { try { bus.postMessage({ chat: Number(chatId) }); } catch (e) { /* cửa sổ đang đóng */ } }
  }

  function pullChat() {
    var id = openedChat();
    if (id <= 0 || staticSite() || turnBusy || !log || !urls.openChat) return;
    pulledAt = Date.now();
    window.fetch(urls.openChat.replace(/\/0\/mo$/, "/" + id + "/mo"), {
      method: "POST", credentials: "same-origin", body: "{}",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf() }
    }).then(function (resp) { return resp.json(); }).then(function (data) {
      if (!data || !data.ok || turnBusy || openedChat() !== id) return;
      if ((data.messages || []).length > log.querySelectorAll(".ps-msg").length) {
        renderHistory(data.messages, true);
        chatNotice("Cuộc này vừa có lời mới từ cửa sổ khác.", false);
      }
    }).catch(function () { /* mất mạng: giữ nguyên màn hình */ });
  }

  if (bus) bus.onmessage = function (ev) {
    hsDirty = true;
    if (ev && ev.data && ev.data.chat === openedChat()) pullChat();
  };
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && Date.now() - pulledAt > 20000) pullChat();
  });

  /* Chữ gõ dở: tải lại trang hay lỡ đóng tab thì vẫn còn. Cất lúc rời trang, trả lại lúc mở. */
  var DRAFT_KEY = "ps-nhap";

  function draftKeep() {
    if (!box) return;
    var area = byId("ps-chat-text"), text = quickText() || (area ? chatText(area).trim() : "");
    try {
      if (text) window.sessionStorage.setItem(DRAFT_KEY, text); else window.sessionStorage.removeItem(DRAFT_KEY);
    } catch (e) { /* bị chặn */ }
  }

  function draftBack() {
    var text = "";
    try { text = window.sessionStorage.getItem(DRAFT_KEY) || ""; } catch (e) { return; }
    if (!text) return;
    if (text.indexOf("\n") < 0) { giveBack(text); return; }
    var tries = 0, wait = window.setInterval(function () {        // đề nhiều dòng: chờ ô soạn thảo dựng xong
      tries += 1;
      if (chatEditor || tries > 20) { window.clearInterval(wait); giveBack(text); }
    }, 300);
  }

  if (typeof window.addEventListener === "function") window.addEventListener("pagehide", draftKeep);

  function boot() {
    urls = pageConfig();
    box = byId("personal-study-chat");
    log = byId("personal-study-log");
    var chatForm = byId("ps-chat-form");
    if (chatForm) chatForm.addEventListener("submit", send);
    bindQuickBox();
    bindBoxRules();
    bindAttach();
    bindChatActions();
    bindHistory();
    restoreDemoChat();      // bản Pages chưa nối máy chủ: danh sách cuộc đã nói trên trình duyệt này
    goLive();
    /* Cờ `data-ask` do máy chủ đặt ra: chế độ "Giáo viên hỏi trước" ĐÃ áp dụng và cuộc còn trắng.
       Bản demo không có máy chủ nên không xin câu hỏi mở đầu (chặn luôn ở `demoNote`). */
    if (box && box.getAttribute("data-ask") === "1" && !demoNote()) askOpening();
    document.addEventListener("copy", copyClean);
    if (log) [].slice.call(log.querySelectorAll(".ps-msg-bot")).forEach(function (node) {
      /* Lời do máy chủ in sẵn: giữ chữ nguyên và dựng bảng TRƯỚC khi KaTeX quét trang. */
      var said = node.querySelector(".ps-bubble");
      if (!said || node._psText || said.querySelector(".katex")) return;
      node._psText = said.textContent.trim();
      mountMenu(node, node._psText);
      mountGuess(node, node._psText);
      mountPages(node, node._psText);
      richIn(said);
      if (!node.classList.contains("ps-msg-refused")) mountCopy(node);
    });
    if (box) { attachRestore(); giveBackLost(); draftBack(); }
    scrollDown();
    var okBtn = byId("ps-step-ok");
    if (okBtn) okBtn.addEventListener("click", function () {
      if (window.RememberChoice) {
        window.RememberChoice.save(document.getElementById("ps-step-modal"));
      }
      var modal = stepModal();
      if (modal) modal.hide();
      askAboutStep(chosenStepAction(), stepCurrent);
    });
    /* Hộp thoại mở bằng `data-bs-toggle` (không đi qua hàm nào của tệp này) thì nhớ áp dụng
       chọn lựa đã cất lúc nó hiện ra — "Cuộc trò chuyện mới" thuộc loại đó (12-13). */
    document.addEventListener("shown.bs.modal", function (ev) {
      if (ev.target && window.RememberChoice) window.RememberChoice.apply(ev.target);
    });
    /* "Bắt đầu nghe" tự đóng hộp thoại rồi phát luôn (`startListen` làm cả hai, không đợi sự kiện
       `hidden.bs.modal` — bản chưa tải Bootstrap thì sự kiện đó không bao giờ nổ). */
    var listenBtn = byId("ps-listen-start");
    if (listenBtn) listenBtn.addEventListener("click", startListen);
    attachDrawPaste(byId("ps-draw-text"));
    var area = byId("ps-chat-text");
    if (area) {
      attachPlainPaste(area);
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
      if (d && d.key === "ps-draw") {
        drawEditor = d.editor || null;
        if (drawEditor) attachMathPaste(drawEditor, { lines: true, image: drawEditorImage(drawEditor) });
        return;
      }
      if (!d || d.key !== "ps-chat") return;
      chatEditor = d.editor || null;
      if (chatEditor) attachMathPaste(chatEditor);
      if (chatEditor) mountSendButton(chatEditor);
      if (chatEditor) mountAttachButton(chatEditor);
      syncBoxLock();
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
