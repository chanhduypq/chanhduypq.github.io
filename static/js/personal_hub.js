/* Trang "Giáo viên 1 kèm 1" theo khuôn "Gia sư Toán GDPT 2018" (21-12).

   Tệp này lo năm tab mới quanh ô hỏi đáp sẵn có: Bài tập · Vẽ hình · Sơ đồ chủ đề · Kiểm tra
   (kho đề thi) · Tiến độ, cùng thanh Lớp/Bộ sách phía trên. Ô hỏi đáp và tab Lịch sử vẫn do
   personal_study.js lo — tệp này KHÔNG đụng vào luồng gửi câu hỏi, chỉ điền câu nhờ vào ô gõ
   nhanh rồi nộp đúng form `#ps-chat-form`, nên mọi luật cũ (khoá hai ô, chờ trả lời, lưu lịch
   sử, nút Nghe, bước giải, vẽ hình) giữ nguyên.

   23-12: (1) gọi Giáo viên từ tab nào thì GIỮ NGUYÊN tab đó — lời trả lời hiện ngay trong tab
   (khối `[data-inline-answer]`, chép trực tiếp bóng nói đang chạy chữ ở khung hỏi đáp), không nhảy
   sang "Hỏi đáp Toán"; (2) tab Vẽ hình vẽ tại chỗ qua `/ve-hinh`; (3) Sơ đồ chủ đề ba tầng
   mạch -> chủ đề lớn -> bài.

   Quy ước của cả module: không dựng HTML từ chữ — mọi dữ liệu máy chủ trả về đi qua
   `textContent`. Sự kiện gắn ở `document` (uỷ quyền) nên trang chèn kiểu mảnh (ajax.js) hay
   nạp đầy đủ đều chạy như nhau, và không bao giờ gắn trùng hai lần. */
(function () {
  "use strict";

  /* Nhiều người dùng chung một trình duyệt: lớp đang chọn và hình đã vẽ cất riêng theo tài khoản. */
  function mine(key) {
    var chat = document.getElementById("personal-study-chat");
    var who = chat ? chat.getAttribute("data-who") || "" : "";
    return who ? key + ":" + who : key;
  }
  var STORE_KEY = "ps-hub";
  var cache = { map: {}, exams: {} };
  var progressLoaded = false;

  function byId(id) { return document.getElementById(id); }
  function bar() { return byId("ps-hub-bar"); }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }

  /* ---------- Lớp / Bộ sách: nhớ trên trình duyệt ---------- */
  function readStore() {
    try { return JSON.parse(window.localStorage.getItem(mine(STORE_KEY)) || "{}") || {}; }
    catch (e) { return {}; }
  }

  function writeStore() {
    try {
      window.localStorage.setItem(mine(STORE_KEY), JSON.stringify({ g: grade(), b: book() }));
    } catch (e) { /* trình duyệt chặn bộ nhớ: vẫn dùng được, chỉ không nhớ */ }
  }

  function grade() {
    var sel = byId("ps-hub-grade");
    var value = sel ? parseInt(sel.value, 10) : 0;
    return value >= 1 && value <= 12 ? value : 6;
  }

  function book() {
    var sel = byId("ps-hub-book");
    return sel ? String(sel.value || "") : "";
  }

  function restoreChoice() {
    var saved = readStore();
    var g = byId("ps-hub-grade");
    var b = byId("ps-hub-book");
    if (g && saved.g && g.querySelector('option[value="' + parseInt(saved.g, 10) + '"]')) {
      g.value = String(parseInt(saved.g, 10));
      g.setAttribute("data-chosen", "1");
    }
    var who = byId("ps-profile"), mineGrade = who && who.options[who.selectedIndex] ? who.options[who.selectedIndex].getAttribute("data-grade") : "";
    if (who) who.setAttribute("data-now", who.value);
    if (g && !saved.g && mineGrade) { g.value = mineGrade; g.setAttribute("data-chosen", "1"); }     // lớp ghi trong hồ sơ của em
    if (b && saved.b) {
      for (var i = 0; i < b.options.length; i++) {
        if (b.options[i].value === saved.b) { b.value = saved.b; break; }
      }
    }
  }

  function context() {
    var text = "Toán lớp " + grade();
    return book() ? text + ", bộ sách \u201c" + book() + "\u201d" : text;
  }

  /* ---------- Gửi một câu nhờ sang ô hỏi đáp ---------- */
  function showTab(id) {
    var btn = byId(id);
    if (!btn) return;
    try {
      if (window.bootstrap && window.bootstrap.Tab) {
        window.bootstrap.Tab.getOrCreateInstance(btn).show();
        return;
      }
    } catch (e) { /* rơi xuống bấm tay */ }
    btn.click();
  }

  function notice(text, isError) {
    var slot = byId("ps-chat-notice");
    if (!slot) return;
    slot.textContent = text || "";
    slot.className = "alert py-2 small " + (isError ? "alert-danger" : "alert-info");
    slot.hidden = !text;
  }

  /* ---------- Lời Giáo viên hiện ngay trong tab đang mở ---------- */
  var mirror = { observer: null, box: null, from: null };

  function activePaneNode() {
    return document.querySelector("#ps-hub-bar ~ .tab-content > .tab-pane.active");
  }

  function inlineBox(pane, anchor) {
    var box = pane ? pane.querySelector("[data-inline-answer]") : null;
    if (!box && pane) {
      box = el("div", "ps-inline");
      box.setAttribute("data-inline-answer", "");
      pane.appendChild(box);
    }
    /* Bấm "Hỏi" ở một bài trong sơ đồ: lời hiện NGAY DƯỚI bài đó, khỏi cuộn tìm. */
    if (box && anchor && anchor.parentNode) anchor.parentNode.insertBefore(box, anchor.nextSibling);
    return box;
  }

  function inlineHead(box, busy) {
    clear(box);
    var head = el("div", "ps-inline-head");
    if (busy) head.appendChild(el("span", "ps-inline-spin"));
    head.appendChild(el("span", null, busy ? "Giáo viên đang trả lời…" : "Giáo viên trả lời"));
    var open = el("button", "btn pb-open", "Mở trong Hỏi đáp");
    open.type = "button";
    open.title = "Sang tab Hỏi đáp Toán để hỏi tiếp, gửi bài làm hoặc nghe đọc";
    open.addEventListener("click", function () { showTab("ps-tab-chat"); });
    head.appendChild(open);
    box.appendChild(head);
    var body = el("div", "ps-inline-body");
    box.appendChild(body);
    box.hidden = false;
    return body;
  }

  function lastBot(log) {
    var all = log ? log.querySelectorAll(".ps-msg-bot") : [];
    return all.length ? all[all.length - 1] : null;
  }

  /* Chép bóng nói mới nhất của khung hỏi đáp sang khối trong tab, mỗi lần nó đổi (chữ chạy dần,
     công thức KaTeX, hình vẽ). Chép bằng `cloneNode` — cây nút đã dựng, không chữ thô nào vào DOM. */
  function paintMirror() {
    var log = byId("personal-study-log");
    var box = mirror.box;
    if (!log || !box) return;
    var bot = mirror.bot || lastBot(log);
    if (!bot || bot === mirror.from) return;   // chưa có bóng nói mới của lượt này
    mirror.bot = bot;                          // bám đúng lời của lượt này, câu hỏi sau không ghi đè lên
    var bubbleNode = bot.querySelector(".ps-bubble");
    var waiting = bubbleNode && bubbleNode.classList.contains("text-muted");
    var busy = waiting || (window.AIWait && window.AIWait.visible && window.AIWait.visible());
    var body = inlineHead(box, busy);
    if (bubbleNode) body.appendChild(bubbleNode.cloneNode(true));
    var steps = bot.querySelector(".ps-step-links");
    if (steps) body.appendChild(steps.cloneNode(true));
    /* Không tự ngắt khi hết "đang chờ": bản stream bỏ màu chờ ngay ở mẩu chữ đầu, chữ còn chạy
       tiếp. Quan sát chỉ dừng khi em nhờ lượt mới hoặc trang được tráo. */
  }

  function stopMirror(hide) {
    if (mirror.observer) mirror.observer.disconnect();
    mirror.observer = null;
    if (hide && mirror.box) mirror.box.hidden = true;
  }

  function startMirror(box) {
    stopMirror(false);
    var log = byId("personal-study-log");
    mirror.box = box;
    mirror.bot = null;
    mirror.from = lastBot(log);                 // bóng nói CŨ: bỏ qua, chờ bóng của lượt này
    inlineHead(box, true);
    if (!log || !window.MutationObserver) return;
    var queued = false;
    mirror.observer = new MutationObserver(function () {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(function () { queued = false; paintMirror(); });
    });
    mirror.observer.observe(log, { childList: true, subtree: true, characterData: true,
                                   attributes: true, attributeFilter: ["class", "src"] });
  }

  /* Báo bận ngay tại chỗ bấm, không dời khối đang hiện lời của câu trước. */
  function busyNote(anchor, pane) {
    var note = el("div", "ps-inline small", "Giáo viên đang trả lời câu trước. Em chờ xong rồi bấm lại nhé.");
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(note, anchor.nextSibling);
    else if (pane) pane.appendChild(note);
    window.setTimeout(function () { note.remove(); }, 6000);
  }

  function askTeacher(text, anchor, gradeOf, slot) {
    if (window.PSLivePending) {                    // trang web đang nối máy chủ: chờ xong rồi mới gửi
      window.PSLivePending.then(function () { askTeacher(text, anchor, gradeOf, slot); });
      return true;
    }
    var quick = byId("ps-chat-quick");
    var form = byId("ps-chat-form");
    var pane = activePaneNode();
    var stay = pane && pane.id !== "ps-chat";
    if (!quick || !form) { showTab("ps-tab-chat"); return false; }
    if (window.PSChatBusy && window.PSChatBusy()) {
      if (stay) busyNote(anchor, pane);
      else notice("Giáo viên đang trả lời câu trước. Em chờ xong rồi bấm lại nhé.", true);
      return false;
    }
    var box = stay ? slot || inlineBox(pane, anchor) : null;
    /* Chưa chọn cách hỏi ("bạn hỏi trước" / "hệ thống hỏi trước") thì khung hỏi đáp còn ẩn. Nhờ
       từ tab khác nghĩa là EM hỏi, nên vẫn gửi luôn (cuộc mặc định của máy chủ), không bắt em sang
       tab Hỏi đáp chọn trước — đúng yêu cầu 23-12 "giữ tab đang chọn". */
    /* Đi qua `form._ask` chứ không ghi vào ô gõ: chữ em viết dở còn nguyên, đề nhiều dòng không bị dồn. */
    form._ask = { text: text, grade: gradeOf || 0 };
    notice("", false);
    if (box) startMirror(box);
    if (typeof form.requestSubmit === "function") {
      form.requestSubmit();
    } else {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    }
    if (box) paintMirror();
    return true;
  }

  /* ---------- Tab Bài tập ---------- */
  function exercisePrompt() {
    var topic = String((byId("ps-ex-topic") || {}).value || "").trim();
    var levelSel = byId("ps-ex-level");
    var level = levelSel ? levelSel.value : "Trung bình";
    var opt = levelSel && levelSel.options[levelSel.selectedIndex];
    var desc = opt ? String(opt.getAttribute("data-desc") || "") : "";
    var count = String((byId("ps-ex-count") || {}).value || "5");
    var extra = String((byId("ps-ex-extra") || {}).value || "").trim().replace(/[\s.]+$/, "");
    var text = "Em học " + context() + ". Thầy/cô ra cho em " + count + " bài tập về \u201c" +
      (topic || "ôn tập chung của lớp " + grade()) + "\u201d ở mức " + level.toLowerCase() +
      (desc ? " (" + desc + ")" : "") + ".";
    if (extra) text += " Yêu cầu thêm: " + extra + ".";
    /* Phụ huynh xin kèm đáp án thì đừng ra lệnh "chỉ ghi đề bài": hai yêu cầu chỏi nhau. */
    text += /đáp án|đáp số|lời giải|dap an|dap so|loi giai/i.test(extra)
      ? " Ghi đủ đề bài trước, đánh số từng bài; cuối cùng mới tới phần \u201cĐÁP ÁN\u201d riêng, mỗi bài một dòng."
      : " Chỉ ghi đề bài trước, đánh số từng bài; em làm xong sẽ gửi bài làm để thầy/cô chấm.";
    return text;
  }

  function fillLessonList(strands) {
    var list = byId("ps-ex-lessons");
    if (!list) return;
    clear(list);
    (strands || []).forEach(function (strand) {
      (strand.lessons || []).forEach(function (lesson) {
        var opt = document.createElement("option");
        opt.value = lesson.name || "";
        list.appendChild(opt);
      });
    });
  }

  function practiceTopic(name) {
    var input = byId("ps-ex-topic");
    if (input) { input.value = name || ""; input.setAttribute("data-from-grade", String(grade())); }
    showTab("ps-tab-practice");
    if (input) window.setTimeout(function () { input.focus(); }, 220);    // tab còn đang hiện dần thì ô chưa nhận con trỏ
  }

  /* ---------- In ra giấy ----------
     Chép khối cần in ra cuối trang, ẩn mọi thứ khác lúc in; in xong thì gỡ. Không mở cửa sổ mới nên không bị chặn. */
  function printNode(title, node) {
    if (!node) return;
    var old = byId("ps-print");
    if (old) old.remove();
    var page = el("div");
    page.id = "ps-print";
    page.appendChild(el("h2", null, title));
    var copy = node.cloneNode(true);
    copy.removeAttribute("id");
    [].forEach.call(copy.querySelectorAll("button, select, input, textarea, .ps-step-links, .ps-inline-head, a.btn"), function (n) { n.remove(); });
    page.appendChild(copy);
    document.body.appendChild(page);
    document.documentElement.classList.add("ps-printing");
    function clean() {
      document.documentElement.classList.remove("ps-printing");
      page.remove();
      window.removeEventListener("afterprint", clean);
    }
    window.addEventListener("afterprint", clean);
    window.print();
  }
  window.PSPrint = printNode;

  /* ---------- Tải JSON ---------- */
  function postJSON(url, body) {
    var input = document.querySelector('#ps-chat-form input[name="csrf_token"]');
    return window.fetch(url, {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json", "Accept": "application/json", "X-CSRF-Token": input ? input.value : "" },
      body: JSON.stringify(body || {})
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok || !data || data.ok === false) {
          var err = new Error((data && data.message) || "");
          err.friendly = data && data.message;
          throw err;
        }
        return data;
      });
    });
  }

  function getJSON(url) {
    return window.fetch(url, { credentials: "same-origin", headers: { "Accept": "application/json" } })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (body) {
          if (!res.ok || !body || body.ok === false) {
            var err = new Error((body && body.message) || "");
            err.friendly = body && body.message;
            throw err;
          }
          return body;
        });
      });
  }

  function status(id, text, isError) {
    var node = byId(id);
    if (!node) return;
    node.textContent = text || "";
    node.classList.toggle("is-error", !!isError);
    node.hidden = !text;
  }

  function failText(err) {
    return (err && err.friendly) ||
      "Chưa tải được dữ liệu (bản xem thử không có máy chủ, hoặc mạng đang gián đoạn). Em thử lại sau nhé.";
  }

  function withGrade(url) {
    /* Trang web tĩnh: sơ đồ chủ đề từng lớp đã được xuất sẵn thành tệp. */
    if (typeof window.DEMO_AI_PROXY_URL === "string" && /so-do-chu-de/.test(url)) return "/static/data/so-do-chu-de-" + grade() + ".json";
    return url + (url.indexOf("?") < 0 ? "?" : "&") + "grade=" + grade();
  }

  /* ---------- Tab Sơ đồ chủ đề ---------- */
  function loadMap(force) {
    var root = bar();
    var tree = byId("ps-map-tree");
    if (!root || !tree) return;
    var g = grade();
    /* Sang tab khác rồi quay lại: giữ nguyên cây đang mở và lời giảng dưới bài. */
    if (!force && tree.firstChild && tree.getAttribute("data-grade") === String(g)) return;
    if (!force && cache.map[g]) { drawMap(cache.map[g]); return; }
    clear(tree);
    status("ps-map-status", "Đang tải bài học lớp " + g + "…");
    getJSON(withGrade(root.getAttribute("data-map-url"))).then(function (data) {
      cache.map[g] = data;
      if (g === grade()) { fillLessonList(data.strands); drawMap(data); }
    }).catch(function (err) { status("ps-map-status", failText(err), true); });
  }

  function lessonRow(lesson, studyUrl) {
    var row = el("div", "ps-lesson");
    row.setAttribute("data-fold", fold(lesson.name));
    row.appendChild(el("span", "ps-lesson-name", lesson.name));
    if (lesson.practice) row.appendChild(el("span", "ps-badge-practice", "Luyện tập"));
    if (lesson.has_questions) {
      var stock = el("button", "ps-badge ps-badge-link", "có câu trong kho");
      stock.type = "button";
      stock.title = "Mở tab Kiểm tra để làm bài có sẵn của lớp này";
      stock.setAttribute("aria-label", "Có câu luyện trong kho, mở tab Kiểm tra");
      stock.addEventListener("click", function () { showTab("ps-tab-exams"); });
      row.appendChild(stock);
    }
    var ask = el("button", "btn pb-ask pb-soft", "Hỏi");
    ask.type = "button";
    ask.title = "Nhờ Giáo viên giải thích bài này";
    ask.setAttribute("aria-label", "Hỏi Giáo viên về bài " + lesson.name);
    ask.addEventListener("click", function () {
      askTeacher("Em học " + context() + ". Thầy/cô giải thích giúp em bài \u201c" + lesson.name +
                 "\u201d: kiến thức chính, công thức cần nhớ, một ví dụ có lời giải từng bước và " +
                 "những lỗi hay mắc.", row);
    });
    var ex = el("button", "btn pb-make pb-soft", "Ra bài");
    ex.type = "button";
    ex.title = "Nhờ Giáo viên ra bài tập về bài này";
    ex.setAttribute("aria-label", "Ra bài tập về bài " + lesson.name);
    ex.addEventListener("click", function () { practiceTopic(lesson.name); });
    row.appendChild(ask);
    row.appendChild(ex);
    if (lesson.has_lesson && studyUrl) {
      /* 30-12: mở popup lý thuyết ngay tại chỗ, không rời sơ đồ. */
      var read = el("button", "btn pb-theory pb-soft", "Lý thuyết");
      read.type = "button";
      read.title = "Đọc lý thuyết bài này";
      read.setAttribute("aria-label", "Đọc lý thuyết bài " + lesson.name);
      read.setAttribute("data-topic-id", String(lesson.id));
      read.setAttribute("data-topic-name", lesson.name);
      read.setAttribute("data-label", "Lý thuyết");
      read.addEventListener("click", function () {
        if (window.openLessonTopic && window.openLessonTopic(read)) return;
        window.location.href = studyUrl + "#bai-" + lesson.id;      // thiếu khung popup: vẫn tới được đúng bài
      });
      row.appendChild(read);
    }
    row.setAttribute("data-lesson", String(lesson.id));
    [["xong", "Đã học"], ["yeu", "Còn yếu"]].forEach(function (pair) {
      var mark = el("button", "ps-mark", pair[1]);
      mark.type = "button";
      mark.setAttribute("data-mark", pair[0]);
      mark.setAttribute("aria-pressed", "false");
      mark.setAttribute("aria-label", pair[1] + ": " + lesson.name);
      row.appendChild(mark);
    });
    return row;
  }

  function fold(text) {
    var t = String(text || "").toLowerCase();
    try { t = t.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) { /* cũ */ }
    return t.replace(/\u0111/g, "d").replace(/[\s\u00a0]+/g, " ").trim();
  }

  function topicBox(topic, data, open) {
    var box = el("details", "ps-topic");
    box.open = !!open;
    box.setAttribute("data-fold", fold(topic.label));
    var head = el("summary");
    head.appendChild(el("span", "ps-topic-name", topic.label));
    head.appendChild(el("span", "ps-strand-count", "(" + topic.lessons.length + " bài)"));
    if (topic.key !== "khac") {
      var ask = el("button", "btn pb-ask pb-soft", "Tổng quan");
      ask.type = "button";
      ask.title = "Nhờ Giáo viên tóm tắt cả chủ đề";
      ask.addEventListener("click", function (ev) {
        ev.preventDefault();
        var names = topic.lessons.filter(function (l) { return !l.practice; })
          .map(function (l) { return l.name.replace(/^B\u00e0i\s*\d+\s*[.:]\s*/i, ""); });
        askTeacher("Em học " + context() + ". Thầy/cô tóm tắt giúp em chủ đề \u201c" + topic.label +
                   "\u201d: các chủ đề con (" + names.slice(0, 40).join("; ") + "), kiến thức trọng tâm " +
                   "và công thức của từng phần, mối liên hệ giữa các phần, rồi cho một ví dụ tổng hợp " +
                   "có lời giải từng bước.", box);
      });
      var ex = el("button", "btn pb-make pb-soft", "Ra bài");
      ex.type = "button";
      ex.title = "Nhờ Giáo viên ra bài tập tổng hợp cả chủ đề";
      ex.addEventListener("click", function (ev) { ev.preventDefault(); practiceTopic(topic.label); });
      head.appendChild(ask);
      head.appendChild(ex);
    }
    box.appendChild(head);
    topic.lessons.forEach(function (lesson) { box.appendChild(lessonRow(lesson, data.study_url)); });
    return box;
  }

  function drawMap(data) {
    var tree = byId("ps-map-tree");
    if (!tree) return;
    clear(tree);
    tree.setAttribute("data-grade", String(data.grade));
    var strands = data.strands || [];
    if (!strands.length) {
      status("ps-map-status", "Kho chưa có bài học SGK nào của lớp " + data.grade + ".");
      return;
    }
    var total = 0, topicsCount = 0;
    strands.forEach(function (strand, index) {
      var box = el("details", "ps-strand");
      box.setAttribute("data-fold", fold(strand.label));
      box.open = index === 0;
      var topics = strand.topics || [{ key: "khac", label: "Các bài", lessons: strand.lessons || [] }];
      var head = el("summary", null, strand.label + " ");
      head.appendChild(el("span", "ps-strand-count", "(" + topics.length + " chủ đề, " +
                          strand.lessons.length + " bài)"));
      box.appendChild(head);
      topics.forEach(function (topic, i) {
        box.appendChild(topicBox(topic, data, index === 0 && i === 0));
        topicsCount += topic.key === "khac" ? 0 : 1;
      });
      total += strand.lessons.length;
      tree.appendChild(box);
    });
    status("ps-map-status", "Lớp " + data.grade + ": " + topicsCount + " chủ đề lớn, " + total +
           " bài học SGK, xếp theo các mạch kiến thức của Chương trình GDPT 2018. Mở một chủ đề để " +
           "xem các chủ đề con; \u201cTổng quan\u201d/\u201cHỏi\u201d để nhờ Giáo viên giảng, " +
           "\u201cRa bài\u201d để luyện tập.");
    paintMarks();
    loadMarks();
    filterMap();
  }

  /* ---------- Dấu "đã học" / "còn yếu" ----------
     Đăng nhập thì cất trên máy chủ (theo hồ sơ con); trang web chưa nối máy chủ thì cất trên trình duyệt. */
  var MARK_KEY = "ps-marks";
  var marks = {};

  function localMarks() {
    try { return JSON.parse(window.localStorage.getItem(mine(MARK_KEY)) || "{}") || {}; } catch (e) { return {}; }
  }

  function loadMarks() {
    var url = bar() && bar().getAttribute("data-marks-url");
    if (staticPage() || !url) { marks = localMarks(); paintMarks(); return; }
    getJSON(url).then(function (data) { marks = data.marks || {}; paintMarks(); filterMap(); })
      .catch(function () { /* chưa tải được dấu: sơ đồ vẫn dùng được */ });
  }

  function paintMarks() {
    var tree = byId("ps-map-tree"), done = 0, weak = 0;
    if (!tree) return;
    [].forEach.call(tree.querySelectorAll(".ps-lesson"), function (row) {
      var state = marks[row.getAttribute("data-lesson")] || "";
      if (state === "xong") done += 1;
      if (state === "yeu") weak += 1;
      row.classList.toggle("is-xong", state === "xong");
      row.classList.toggle("is-yeu", state === "yeu");
      [].forEach.call(row.querySelectorAll(".ps-mark"), function (btn) {
        btn.setAttribute("aria-pressed", btn.getAttribute("data-mark") === state ? "true" : "false");
      });
    });
    var sum = byId("ps-map-marks"), all = tree.querySelectorAll(".ps-lesson").length;
    if (sum) sum.textContent = done || weak ? "Đã học " + done + "/" + all + " bài, còn yếu " + weak + " bài." : "";
  }

  function pressMark(btn) {
    var row = btn.closest(".ps-lesson"), id = row && row.getAttribute("data-lesson");
    if (!id) return;
    var before = marks[id] || "", state = before === btn.getAttribute("data-mark") ? "" : btn.getAttribute("data-mark");
    function put(value) { if (value) marks[id] = value; else delete marks[id]; paintMarks(); }
    put(state);
    if (staticPage()) {
      try { window.localStorage.setItem(mine(MARK_KEY), JSON.stringify(marks)); } catch (e) { /* bị chặn */ }
      return;
    }
    postJSON(bar().getAttribute("data-marks-url"), { topic: parseInt(id, 10), state: state }).catch(function (err) {
      put(before);
      status("ps-map-status", (err && err.friendly) || "Chưa lưu được dấu này, em thử lại nhé.", true);
    });
  }

  /* Cách viết tắt học sinh hay gõ. */
  var SHORT = { "ucln": "uoc chung lon nhat", "bcnn": "boi chung nho nhat", "uc": "uoc chung", "bc": "boi chung", "pt": "phuong trinh",
                "bpt": "bat phuong trinh", "hpt": "he phuong trinh", "ptb2": "phuong trinh bac hai", "hdt": "hang dang thuc",
                "gtln": "gia tri lon nhat", "gtnn": "gia tri nho nhat", "tstp": "so thap phan", "stp": "so thap phan", "ps": "phan so",
                "hcn": "hinh chu nhat", "hbh": "hinh binh hanh", "dt": "dien tich", "cv": "chu vi", "xs": "xac suat", "tk": "thong ke" };

  /* Ô tìm: giữ chủ đề/bài khớp chữ gõ (không dấu), tự mở nhánh chứa chỗ khớp. */
  function filterMap() {
    var input = byId("ps-map-filter");
    var tree = byId("ps-map-tree");
    if (!input || !tree) return;
    var typed = fold(input.value.replace(/[.,;:!?]+\s*$/, ""));
    var q = SHORT[typed] || typed, found = 0;
    var weakOnly = !!(byId("ps-map-weak") && byId("ps-map-weak").checked);
    [].forEach.call(tree.querySelectorAll(".ps-strand"), function (strand) {
      var strandHit = false, whole = q && (strand.getAttribute("data-fold") || "").indexOf(q) >= 0;
      [].forEach.call(strand.querySelectorAll(".ps-topic"), function (topic) {
        var topicHit = !q || whole || topic.getAttribute("data-fold").indexOf(q) >= 0;
        var any = false;
        [].forEach.call(topic.querySelectorAll(".ps-lesson"), function (row) {
          var hit = (!weakOnly || marks[row.getAttribute("data-lesson")] === "yeu") && (!q || topicHit || row.getAttribute("data-fold").indexOf(q) >= 0);
          row.hidden = !hit;
          any = any || hit;
        });
        topic.hidden = !any;
        if ((q || weakOnly) && any) topic.open = true;
        strandHit = strandHit || any;
      });
      strand.hidden = !strandHit;
      if (strandHit) found++;
      if ((q || weakOnly) && strandHit) strand.open = true;
    });
    var none = byId("ps-map-none");
    if (!none) {
      none = el("p", "ps-hub-status");
      none.id = "ps-map-none";
      tree.parentNode.insertBefore(none, tree);
    }
    none.hidden = !(q || weakOnly) || found > 0;
    none.textContent = weakOnly && !q ? "Chưa có bài nào được đánh dấu \u201cCòn yếu\u201d ở lớp " + grade() + "." : "Không tìm thấy bài nào khớp \u201c" + input.value.trim() + "\u201d ở lớp " + grade() + ". Em thử gõ ngắn hơn hoặc đổi lớp.";
  }

  function toggleMap(open) {
    var tree = byId("ps-map-tree");
    if (!tree) return;
    [].forEach.call(tree.querySelectorAll("details"), function (d) { d.open = open; });
  }

  /* ---------- Tab Kiểm tra: kho đề thi ---------- */
  function loadExams(force) {
    var root = bar();
    var list = byId("ps-exams-list");
    if (!root || !list) return;
    var g = grade();
    if (!force && cache.exams[g]) { drawExams(cache.exams[g]); return; }
    clear(list);
    if (staticPage()) {                          // web tĩnh: đề của từng lớp là trang có sẵn, không có máy chủ bốc đề riêng
      status("ps-exams-status", "Em mở trang Luyện thi để làm đề lớp " + g + ". Đăng nhập thì tab này bày cả kho đề, đề các tỉnh và luyện tập theo mạch.", false);
      var door = el("a", "btn btn-primary btn-sm", "Mở đề thi lớp " + g);
      door.href = "/exams_lop-" + g + ".html";
      list.appendChild(door);
      return;
    }
    status("ps-exams-status", "Đang tải kho đề lớp " + g + "…");
    getJSON(withGrade(root.getAttribute("data-exams-url"))).then(function (data) {
      cache.exams[g] = data;
      if (g === grade()) drawExams(data);
    }).catch(function (err) { status("ps-exams-status", failText(err), true); });
  }

  function examCard(block) {
    var card = el("div", "ps-exam-card");
    card.appendChild(el("h3", null, block.label));
    var meta = [];
    if (block.minutes) meta.push(block.minutes + " phút");
    if (block.points) meta.push("thang " + block.points + " điểm");
    if (meta.length) card.appendChild(el("div", "ps-exam-meta", meta.join(" · ")));
    if (block.parts && block.parts.length) {
      var ul = el("ul");
      block.parts.forEach(function (line) { ul.appendChild(el("li", null, line)); });
      card.appendChild(ul);
    }
    if (block.total) {
      card.appendChild(el("div", "ps-exam-meta", "Kho có " + block.total + " đề · em đã làm " +
                          block.done + " · còn " + block.left + " đề chưa làm"));
    } else {
      card.appendChild(el("div", "ps-exam-meta", "Kho chưa có đề loại này."));
    }
    if (block.url) {
      var go = el("a", "btn btn-sm pb-send", block.cta || "Làm đề");
      go.href = block.url;
      card.appendChild(go);
    }
    return card;
  }

  /* Đề thi thật các tỉnh: chọn tỉnh rồi làm; máy chủ đã xếp đề chưa làm và đề chính thức lên trước. */
  function drawRealExams(list, data) {
    var rows = data.real || [];
    if (!rows.length) return;
    var box = el("div", "border rounded p-2");
    box.id = "ps-real-exams";
    box.style.gridColumn = "1 / -1";
    var head = el("div", "d-flex flex-wrap align-items-center gap-2 mb-1");
    head.appendChild(el("h3", "h6 mb-0 me-auto", "Đề thi các tỉnh thành (" + rows.length + " đề)"));
    var pick = el("select", "form-select form-select-sm");
    pick.style.width = "auto";
    pick.setAttribute("aria-label", "Chọn tỉnh");
    var first = el("option", null, "Mọi tỉnh");
    first.value = "";
    pick.appendChild(first);
    rows.map(function (r) { return r.province; }).filter(function (p, i, all) { return all.indexOf(p) === i; })
      .sort(function (a, b) { return a.localeCompare(b, "vi"); })
      .forEach(function (p) { var o = el("option", null, p); o.value = p; pick.appendChild(o); });
    head.appendChild(pick);
    var years = el("select", "form-select form-select-sm");
    years.style.width = "auto";
    years.setAttribute("aria-label", "Chọn năm học");
    var anyYear = el("option", null, "Mọi năm");
    anyYear.value = "";
    years.appendChild(anyYear);
    rows.map(function (r) { return r.year_label; }).filter(function (y, i, all) { return y && all.indexOf(y) === i; }).sort().reverse()
      .forEach(function (y) { var o = el("option", null, y); o.value = y; years.appendChild(o); });
    head.appendChild(years);
    var label = el("label", "small mb-0"), real = document.createElement("input");
    real.type = "checkbox";
    real.className = "form-check-input me-1";
    label.appendChild(real);
    label.appendChild(document.createTextNode("Chỉ đề chính thức"));
    head.appendChild(label);
    box.appendChild(head);
    var body = el("div");
    body.style.maxHeight = "300px";
    body.style.overflowY = "auto";
    box.appendChild(body);
    function paint() {
      clear(body);
      var hits = rows.filter(function (r) {
        return (!pick.value || r.province === pick.value) && (!years.value || r.year_label === years.value) && (!real.checked || r.official);
      });
      if (!hits.length) body.appendChild(el("p", "small text-muted mb-0 py-1", "Không có đề nào khớp ba ô lọc trên."));
      hits.forEach(function (r) {
        var row = el("div", "d-flex align-items-center gap-2 border-top py-1");
        var name = el("div", "flex-grow-1");
        name.style.minWidth = "0";
        name.appendChild(el("div", null, r.title));
        name.appendChild(el("div", "ps-exam-meta", r.province + " · " + r.year_label + " · " + r.questions +
          " câu" + (r.official ? " · đề chính thức" : "") + (r.done ? " · em đã làm" : "")));
        row.appendChild(name);
        if (r.url) {
          var go = el("a", "btn btn-sm flex-shrink-0 " + (r.done ? "pb-send pb-soft" : "pb-send"),
                      r.done ? "Làm lại" : "Làm đề");
          go.href = r.url;
          row.appendChild(go);
        }
        body.appendChild(row);
      });
    }
    pick.addEventListener("change", paint);
    years.addEventListener("change", paint);
    real.addEventListener("change", paint);
    paint();
    list.appendChild(box);
  }

  /* Câu mang từ trang kết quả bài thi: ba cách nhờ, gửi qua đúng ô hỏi đáp. */
  function askedPrompt(how, box) {
    var head = "Em học lớp " + box.getAttribute("data-grade") + ". ";
    var mine = box.getAttribute("data-answer") || "";
    var want = {
      giang: "Thầy/cô giảng giúp em câu này, giải từng bước và nêu kiến thức cần nhớ:",
      goi_y: "Thầy/cô chỉ gợi ý bước đầu tiên để em tự làm, chưa cho đáp án:",
      cham: "Thầy/cô nhận xét bài làm của em ở câu này, chỉ ra chỗ sai rồi chữa lại:"
    }[how];
    return head + want + "\n" + box.getAttribute("data-question") +
      (how === "cham" ? "\nBài làm của em: " + mine : "");
  }

  document.addEventListener("click", function (event) {
    var btn = event.target && event.target.closest ? event.target.closest("[data-asked]") : null;
    var box = btn && btn.closest("#ps-asked");
    if (box && askTeacher(askedPrompt(btn.getAttribute("data-asked"), box), null, parseInt(box.getAttribute("data-grade"), 10) || 0)) box.remove();
  });

  function drawExams(data) {
    var list = byId("ps-exams-list");
    if (!list) return;
    clear(list);
    var blocks = data.blocks || [];
    var stocked = blocks.filter(function (b) { return b.total > 0; }).length;
    blocks.forEach(function (block) { list.appendChild(examCard(block)); });
    status("ps-exams-status", stocked
      ? "Kho đề Toán lớp " + data.grade + ". Bấm nút trên mỗi loại đề: hệ thống bốc một đề em chưa làm " +
        "và mở phòng thi có tính giờ; nộp bài xong có điểm và lời giải."
      : "Kho chưa có đề nào cho lớp " + data.grade + ".");
    drawRealExams(list, data);
    var focus = data.focus || [];
    if (focus.length) {
      // Luyện tập trung: câu trong kho ĐÃ CÓ đáp án kiểm chứng, chấm ngay, có gợi ý từng nấc.
      var box = el("div", "border rounded p-2 mt-2 ps-focus-box");
      box.appendChild(el("div", "small fw-semibold mb-1", "Luyện tập trung theo mạch (câu đã có đáp án kiểm chứng, chấm ngay, có gợi ý):"));
      var row = el("div", "d-flex flex-wrap gap-2");
      focus.forEach(function (f) {
        var a = el("a", "btn btn-sm pb-make pb-soft", f.label);
        a.href = f.url;
        row.appendChild(a);
      });
      box.appendChild(row);
      list.appendChild(box);
    }
    var more = byId("ps-exams-more");
    var all = byId("ps-exams-all");
    if (more && all) {
      more.hidden = !data.exams_url;
      if (data.exams_url) all.href = data.exams_url;
    }
  }

  /* ---------- Tab Tiến độ ---------- */
  var progressAll = false;          // false: chỉ lớp đang chọn trên thanh

  function loadProgress(force) {
    var root = bar();
    if (root && staticPage()) {
      status("ps-prog-status", "Em đăng nhập (và máy chủ đang bật) thì bảng tiến độ hiện ở đây. Phần hỏi đáp của em vẫn xem lại được ở tab Lịch sử.", false);
      return;
    }
    if (!root) return;                          // mở tab là tải lại: em có thể vừa nộp bài ở trang khác
    if (!progressLoaded) status("ps-prog-status", "Đang tải…");
    var link = root.getAttribute("data-progress-url");
    getJSON(progressAll ? link : withGrade(link)).then(function (data) {
      progressLoaded = true;
      drawProgress(data);
    }).catch(function (err) {
      /* Đã đăng xuất ở tab khác: bảng điểm của người trước không được nằm lại trên màn hình. */
      clear(byId("ps-prog-sum")); clear(byId("ps-prog-body")); clear(byId("ps-prog-more"));
      if (byId("ps-prog-table")) byId("ps-prog-table").hidden = true;
      status("ps-prog-status", failText(err), true);
    });
  }

  /* Đề làm dở, số câu đã luyện, và bài ở lớp khác. */
  function drawMore(data) {
    var more = byId("ps-prog-more");
    clear(more);
    if (!more) return;
    (data.doing || []).forEach(function (d) {
      var row = el("div", "alert alert-warning py-2 small mb-2 d-flex flex-wrap gap-2 align-items-center");
      row.appendChild(el("span", "flex-grow-1", "Em đang làm dở: " + d.title + (d.grade ? " (lớp " + d.grade + ")" : "") + ", mở lúc " + d.when + "."));
      var go = el("a", "btn btn-sm pb-send", "Làm tiếp");
      go.href = d.url;
      row.appendChild(go);
      more.appendChild(row);
    });
    if (data.practised) {
      more.appendChild(el("p", "small mb-2", "Ngoài đề thi, em đã luyện " + data.practised + " câu (Ôn hôm nay, Luyện tập trung, câu tương tự), đúng " +
        data.practised_right + " câu."));
    }
    if (progressAll || data.elsewhere) {
      var line = el("p", "small mb-2", progressAll ? "Đang hiện bài của mọi lớp. " : "Còn " + data.elsewhere + " bài ở lớp khác. ");
      var btn = el("button", "btn btn-link btn-sm p-0 align-baseline", progressAll ? "Chỉ xem lớp " + grade() : "Xem mọi lớp");
      btn.type = "button";
      btn.id = "ps-prog-all";
      line.appendChild(btn);
      more.appendChild(line);
    }
  }

  /* ---------- Biểu đồ tiến bộ theo tuần / tháng ---------- */
  var chartKind = "week";
  var chartData = null;

  function drawChart(chart) {
    var box = byId("ps-prog-chart");
    if (!box) return;
    chartData = chart || null;
    clear(box);
    var bars = (chart && chart[chartKind]) || [];
    var any = ["week", "month"].some(function (k) { return chart && (chart[k] || []).some(function (b) { return b.count; }); });
    box.hidden = !any;
    if (!any) return;
    var head = el("div", "ps-chart-head");
    head.appendChild(el("b", "me-auto", "Tỉ lệ điểm đạt theo " + (chartKind === "week" ? "tuần (8 tuần gần nhất)" : "tháng (6 tháng gần nhất)")));
    var seg = el("div", "ps-seg");
    [["week", "Tuần"], ["month", "Tháng"]].forEach(function (pair) {
      var btn = el("button", null, pair[1]);
      btn.type = "button";
      btn.setAttribute("data-chart", pair[0]);
      btn.setAttribute("aria-pressed", chartKind === pair[0] ? "true" : "false");
      seg.appendChild(btn);
    });
    head.appendChild(seg);
    box.appendChild(head);
    var plot = el("div", "ps-chart-bars"), names = el("div", "ps-chart-names");
    plot.setAttribute("role", "img");
    plot.setAttribute("aria-label", bars.map(function (b) {
      return b.title + ": " + (b.percent === null ? "chưa có bài" : b.percent + "%, " + b.count + " bài");
    }).join("; "));
    bars.forEach(function (b) {
      var col = el("div", "ps-chart-col");
      col.title = b.title + ": " + (b.percent === null ? "chưa có bài đã chấm" : b.percent + "% điểm, " + b.count + " bài");
      if (b.percent !== null) {
        col.appendChild(el("b", null, b.percent + "%"));
        var fill = el("i");
        fill.style.height = Math.max(1, b.percent * 0.86) + "%";
        col.appendChild(fill);
      }
      plot.appendChild(col);
      names.appendChild(el("span", null, b.label + (b.count ? " · " + b.count + " bài" : "")));
    });
    box.appendChild(plot);
    box.appendChild(names);
  }

  /* ---------- Trắc nghiệm Giáo viên soạn, chấm ngay ---------- */
  var quizTimer = null;
  var QUIZ_LETTERS = "ABCD";

  function mathText(tag, cls, text) {
    var node = el(tag, cls, text);
    if (window.renderPageMath && /[$\\]/.test(text || "")) window.renderPageMath(node);
    return node;
  }

  function quizSay(text, isError) {
    var box = byId("ps-quiz");
    if (!box) return;
    clear(box);
    box.hidden = false;
    box.appendChild(el("p", "ps-hub-status mb-0" + (isError ? " is-error" : ""), text));
  }

  function quizStart() {
    var url = bar() && bar().getAttribute("data-quiz-url");
    if (window.PSLivePending) { window.PSLivePending.then(quizStart); return; }
    if (staticPage() || !url) {
      quizSay("Em đăng nhập (và máy chủ đang bật) để Giáo viên soạn trắc nghiệm nhé.", true);
      return;
    }
    var go = byId("ps-quiz-go");
    var body = { grade: grade(), topic: String((byId("ps-ex-topic") || {}).value || "").trim(), level: (byId("ps-ex-level") || {}).value || "",
                 count: parseInt((byId("ps-ex-count") || {}).value || "5", 10), extra: String((byId("ps-ex-extra") || {}).value || "").trim() };
    if (go) go.disabled = true;
    quizSay("Giáo viên đang soạn trắc nghiệm…");
    postJSON(url, body).then(function (data) {
      quizWait(data.id, Date.now());
    }).catch(function (err) {
      if (go) go.disabled = false;
      quizSay((err && err.friendly) || "Chưa gửi được yêu cầu. Kiểm tra mạng rồi thử lại nhé.", true);
    });
  }

  function quizWait(id, since) {
    window.clearTimeout(quizTimer);
    quizFetch(id).then(function (quiz) {
      if (quiz.status === "dang_soan") {
        quizSay("Giáo viên đang soạn và giải lại từng câu để kiểm đáp án… " + Math.round((Date.now() - since) / 1000) +
                " giây. Em có thể sang tab khác rồi quay lại.");
        quizTimer = window.setTimeout(function () { quizWait(id, since); }, 3000);
        return;
      }
      if (byId("ps-quiz-go")) byId("ps-quiz-go").disabled = false;
      quizDraw(quiz);
    }).catch(function (err) {
      /* Mạng chập chờn: thử lại, đừng bỏ bộ đang soạn. */
      if (Date.now() - since < 1200000 && !(err && err.friendly)) { quizTimer = window.setTimeout(function () { quizWait(id, since); }, 6000); return; }
      if (byId("ps-quiz-go")) byId("ps-quiz-go").disabled = false;
      quizSay((err && err.friendly) || "Không tải được bộ trắc nghiệm.", true);
    });
  }

  function quizFetch(id) { return getJSON(bar().getAttribute("data-quiz-url") + "/" + id); }

  function quizLoad(id) {
    quizFetch(id).then(quizDraw).catch(function (err) { quizSay((err && err.friendly) || "Không tải được bộ trắc nghiệm.", true); });
  }

  function quizDraw(quiz) {
    var box = byId("ps-quiz");
    if (!box) return;
    if (quiz.status !== "san_sang") { quizSay(quiz.note || "Chưa soạn được bộ này.", true); return; }
    clear(box);
    box.hidden = false;
    box.setAttribute("data-quiz", String(quiz.id));
    box.appendChild(el("h3", "h6", "Trắc nghiệm lớp " + quiz.grade + ": " + quiz.topic + (quiz.level ? " · mức " + quiz.level.toLowerCase() : "")));
    if (quiz.note) box.appendChild(el("p", "small mb-2", quiz.note));
    if (quiz.done) box.appendChild(el("p", "ps-quiz-score", "Em đúng " + quiz.score + "/" + quiz.total + " câu. Kết quả đã lưu ở tab Tiến độ."));
    var form = el("form");
    form.id = "ps-quiz-form";
    quiz.items.forEach(function (it, i) {
      var q = el("fieldset", "ps-quiz-q");
      q.appendChild(mathText("legend", "h6 mb-1", "Câu " + (i + 1) + ". " + it.q));
      it.o.forEach(function (text, j) {
        var line = el("label", "ps-quiz-opt"), input = document.createElement("input");
        input.type = "radio";
        input.name = "c" + i;
        input.value = String(j);
        input.className = "form-check-input flex-shrink-0";
        if (quiz.done) {
          input.disabled = true;
          input.checked = it.p === j;
          if (it.k === j) line.classList.add("is-right"); else if (it.p === j) line.classList.add("is-wrong");
        }
        line.appendChild(input);
        line.appendChild(mathText("span", null, QUIZ_LETTERS.charAt(j) + ". " + text));
        q.appendChild(line);
      });
      if (quiz.done) {
        q.appendChild(mathText("div", "ps-quiz-sol", (it.p === it.k ? "Đúng rồi. " : it.p < 0 ? "Em chưa chọn. Đáp án " + QUIZ_LETTERS.charAt(it.k) + ". "
          : "Chưa đúng. Đáp án " + QUIZ_LETTERS.charAt(it.k) + ". ") + (it.s || "")));
      }
      form.appendChild(q);
    });
    if (!quiz.done) {
      var send = el("button", "btn btn-sm pb-send", "Nộp bài, chấm ngay");
      send.type = "submit";
      form.appendChild(send);
    }
    box.appendChild(form);
  }

  function quizSubmit(form) {
    var box = byId("ps-quiz"), id = box && box.getAttribute("data-quiz"), picks = {};
    var rows = form.querySelectorAll(".ps-quiz-q"), left = 0;
    [].forEach.call(rows, function (row, i) {
      var hit = row.querySelector("input:checked");
      if (hit) picks[i] = parseInt(hit.value, 10); else left += 1;
    });
    if (left && !window.confirm("Em còn " + left + " câu chưa chọn. Vẫn nộp bài?")) return;
    var btn = form.querySelector("button[type=submit]");
    if (btn) btn.disabled = true;
    postJSON(bar().getAttribute("data-quiz-url") + "/" + id + "/nop", { picks: picks }).then(function (quiz) {
      quizDraw(quiz);
      box.scrollIntoView({ block: "start" });
    }).catch(function (err) {
      if (btn) btn.disabled = false;
      form.appendChild(el("p", "ps-hub-status is-error", (err && err.friendly) || "Chưa nộp được, bài vẫn còn trên màn hình. Em bấm nộp lại nhé."));
    });
  }

  /* ---------- Hồ sơ con ---------- */
  function profilePick(id) {
    var url = bar().getAttribute("data-profile-url");
    return postJSON(url + "/" + id + "/chon", {}).then(function (data) { profileGo(data.profile); });
  }

  function profileGo(profile) {
    if (window.PSLive && window.AppBridge && window.AppBridge.profile) window.AppBridge.profile(profile.id);
    window.location.reload();
  }

  function profileFail(err) { window.alert((err && err.friendly) || "Chưa làm được, bạn kiểm tra mạng rồi thử lại nhé."); }

  function sumBox(label, value) {
    var box = el("div");
    box.appendChild(el("b", null, value));
    box.appendChild(el("span", "small text-muted", label));
    return box;
  }

  function drawProgress(data) {
    var sum = byId("ps-prog-sum");
    var table = byId("ps-prog-table");
    var body = byId("ps-prog-body");
    var links = byId("ps-prog-links");
    clear(sum); clear(body); clear(links);
    drawMore(data);
    drawChart(data.chart);
    var items = data.items || [];
    if (!items.length) {
      status("ps-prog-status", (progressAll ? "Em chưa nộp bài nào." : "Em chưa nộp bài nào của lớp " + grade() + ".") + " Sang tab \u201cKiểm tra\u201d để làm đề đầu tiên.");
      if (sum) sum.hidden = true;
      if (table) table.hidden = true;
    } else {
      status("ps-prog-status", (data.count > items.length ? items.length + " bài nộp gần đây nhất trong " + data.count + " bài. " : "") +
             "Điểm là phần máy chấm được; câu tự luận chưa tính vào. " + (progressAll ? "Tỉ lệ điểm gộp mọi lớp em đã làm." : "Tỉ lệ điểm tính riêng lớp " + grade() + "."));
      if (sum) {
        sum.appendChild(sumBox("bài đã nộp", String(data.count)));
        sum.appendChild(sumBox("bài đã chấm", String(data.graded)));
        sum.appendChild(sumBox("tỉ lệ điểm", data.percent === null || data.percent === undefined
          ? "—" : data.percent + "%"));
        sum.hidden = false;
      }
      items.forEach(function (item) {
        var tr = document.createElement("tr");
        tr.appendChild(el("td", "small text-nowrap", item.when));
        tr.appendChild(el("td", null, item.title));
        tr.appendChild(el("td", null, item.grade ? "Lớp " + item.grade : "—"));
        var result = el("td");
        if (!item.done) {
          result.textContent = item.state ? item.state.charAt(0).toUpperCase() + item.state.slice(1) : "Chờ chấm";
        } else if (item.percent === null || item.percent === undefined) {
          result.textContent = "—";
        } else {
          result.appendChild(el("div", "small", item.score + "/" + item.count + " điểm (" + String(item.percent).replace(".", ",") + "%)"));
          var barBox = el("div", "ps-prog-bar");
          var fill = el("i");
          fill.style.width = Math.max(0, Math.min(100, item.percent)) + "%";
          fill.style.background = item.percent < 50 ? "#dc2626" : (item.percent < 80 ? "#d97706" : "#16a34a");
          barBox.appendChild(fill);
          result.appendChild(barBox);
        }
        tr.appendChild(result);
        var open = el("td", "text-nowrap");
        if (item.url) {
          var a = el("a", "btn btn-sm pb-open pb-soft", "Xem");
          a.href = item.url;
          open.appendChild(a);
        } else if (item.quiz) {
          var again = el("button", "btn btn-sm pb-open pb-soft", "Xem");
          again.type = "button";
          again.addEventListener("click", function () { showTab("ps-tab-practice"); quizLoad(item.quiz); });
          open.appendChild(again);
        }
        tr.appendChild(open);
        body.appendChild(tr);
      });
      if (table) table.hidden = false;
    }
    [["today_url", "Ôn hôm nay"], ["history_url", "Lịch sử làm bài"], ["capability_url", "Năng lực theo bài học"],
     ["weekly_url", "Báo cáo tuần"]].forEach(function (pair) {
      if (!data[pair[0]]) return;
      var a = el("a", "btn btn-sm pb-open", pair[1]);
      a.href = data[pair[0]];
      links.appendChild(a);
    });
    if (items.length && links) {
      var printer = el("button", "btn btn-outline-secondary btn-sm", "In bảng này");
      printer.type = "button";
      printer.id = "ps-prog-print";
      links.appendChild(printer);
    }
  }

  /* ---------- Điều phối ---------- */
  function activePane() {
    var pane = document.querySelector("#ps-hub-bar ~ .tab-content > .tab-pane.active");
    return pane ? pane.id : "";
  }

  function loadFor(paneId, force) {
    if (paneId === "ps-map") loadMap(force);
    else if (paneId === "ps-exams") loadExams(force);
    else if (paneId === "ps-progress") loadProgress(force);
    else if (paneId === "ps-practice" && !cache.map[grade()]) {
      /* Gợi ý tên bài cho ô chủ đề: tải lặng lẽ, lỗi thì ô vẫn gõ tay được. */
      var root = bar();
      var g = grade();
      if (root) getJSON(withGrade(root.getAttribute("data-map-url"))).then(function (data) {
        cache.map[g] = data;
        if (g === grade()) fillLessonList(data.strands);
      }).catch(function () { /* không có gợi ý cũng không sao */ });
    }
  }

  document.addEventListener("shown.bs.tab", function (ev) {
    var target = ev.target && ev.target.getAttribute("data-bs-target");
    if (target && bar()) {
      try { window.sessionStorage.setItem("ps-tab", ev.target.id || ""); } catch (e) { /* bị chặn */ }
      loadFor(target.replace("#", ""), false);
    }
  });

  document.addEventListener("change", function (ev) {
    var id = ev.target && ev.target.id;
    if (id === "ps-map-weak") { filterMap(); return; }
    if (id === "ps-profile") {
      profilePick(parseInt(ev.target.value, 10) || 0).catch(function (err) {
        profileFail(err);
        ev.target.value = String(ev.target.getAttribute("data-now") || "0");
      });
      return;
    }
    if (id !== "ps-hub-grade" && id !== "ps-hub-book") return;
    writeStore();
    if (id === "ps-hub-grade") {
      ev.target.setAttribute("data-chosen", "1");      // em tự chọn: từ giờ câu hỏi mang theo lớp này
      /* Chủ đề điền sẵn từ bài của lớp khác thì bỏ: "Toán lớp 2 ... Tập hợp" là đề vô lý. */
      var topic = byId("ps-ex-topic"), from = topic && topic.getAttribute("data-from-grade");
      if (from && from !== String(grade())) { topic.value = ""; topic.removeAttribute("data-from-grade"); }
      var data = cache.map[grade()];
      if (data) fillLessonList(data.strands); else fillLessonList([]);
      loadFor(activePane(), false);
    }
  });

  document.addEventListener("submit", function (ev) {
    var form = ev.target;
    if (form && form.id === "ps-quiz-form") { ev.preventDefault(); quizSubmit(form); return; }
    if (!form || (form.id !== "ps-ex-form" && form.id !== "ps-draw-form")) return;
    ev.preventDefault();
    if (form.id === "ps-ex-form") {
      if (askTeacher(exercisePrompt())) {
        var work = byId("ps-work"), old = byId("ps-work-answer");
        if (work) work.hidden = false;
        if (old) old.hidden = true;
        if (byId("ps-work-text")) byId("ps-work-text").value = "";
      }
      return;
    }
    drawNow();
  });

  document.addEventListener("click", function (ev) {
    var t = ev.target;
    var chip = t && t.closest ? t.closest("[data-draw-sample]") : null;
    if (chip) {
      drawWrite(chip.textContent.trim());
      return;
    }
    var id = t && t.id;
    if (t && t.classList && t.classList.contains("ps-mark")) { pressMark(t); return; }
    if (t && t.getAttribute && t.getAttribute("data-chart")) { chartKind = t.getAttribute("data-chart"); drawChart(chartData); return; }
    if (id === "ps-quiz-go") { quizStart(); return; }
    if (id === "ps-profile-add") {
      var name = window.prompt("Tên của em (mỗi em có lịch sử, bài làm và tiến độ riêng):", "");
      if (name && name.trim()) postJSON(bar().getAttribute("data-profile-url"), { name: name.trim(), grade: grade() })
        .then(function (data) { profileGo(data.profile); }).catch(profileFail);
      return;
    }
    if (id === "ps-profile-name") {
      var pick = byId("ps-profile"), now = pick ? pick.options[pick.selectedIndex] : null;
      var next = now && pick.value !== "0" ? window.prompt("Tên mới:", now.textContent) : "";
      if (next && next.trim()) postJSON(bar().getAttribute("data-profile-url") + "/" + pick.value + "/ten", { name: next.trim() })
        .then(function (data) { now.textContent = data.profile.name; }).catch(profileFail);
      return;
    }
    if (id === "ps-work-send") {
      var area = byId("ps-work-text"), did = String((area && area.value) || "").trim();
      if (!did) { if (area) area.focus(); return; }
      askTeacher("Bài làm của em cho bộ bài tập vừa rồi:\n" + did + "\nThầy/cô chấm từng bài: ghi rõ đúng hay sai, chỗ sai thì chữa lại từng bước.",
                 null, 0, byId("ps-work-answer"));
      return;
    }
    if (id === "ps-work-key") {
      askTeacher("Thầy/cô cho em đáp số của từng bài trong bộ bài tập vừa rồi, mỗi bài một dòng, chưa cần lời giải.", null, 0, byId("ps-work-answer"));
      return;
    }
    if (id === "ps-work-print") {
      var sheet = document.querySelector("#ps-practice > [data-inline-answer]:not(#ps-work-answer) .ps-inline-body");
      if (sheet) printNode("Bài tập Toán lớp " + grade() + " — " + (String((byId("ps-ex-topic") || {}).value || "").trim() || "ôn tập"), sheet);
      return;
    }
    if (id === "ps-prog-print") { printNode("Tiến độ học Toán", byId("ps-progress")); return; }
    if (id === "ps-prog-all") { progressAll = !progressAll; loadProgress(true); return; }
    if (id === "ps-draw-png") savePng();
    else if (id === "ps-draw-again") drawNow();
    else if (id === "ps-draw-ask" && drawState.text) {
      askTeacher("Em vừa vẽ hình (" + context() + "): " + drawState.text + ". Thầy/cô giải thích " +
                 "giúp em hình này: các yếu tố chính, tính chất cần nhớ, và gợi ý cách dùng hình để " +
                 "giải bài.");
    } else if (id === "ps-map-expand") toggleMap(true);
    else if (id === "ps-map-collapse") toggleMap(false);
  });

  document.addEventListener("input", function (ev) {
    if (ev.target && ev.target.id === "ps-map-filter") filterMap();
  });

  /* ---------- Tab Vẽ hình: vẽ ngay trong tab ---------- */
  var DRAW_KEY = "ps-draw-gallery";
  var DRAW_KEEP = 8;
  var drawState = { busy: false, text: "", figure: "", timer: null };

  function drawStatus(text, isError) { status("ps-draw-status", text, isError); }

  function drawCsrf() {
    var input = document.querySelector('#ps-draw-form input[name="csrf_token"]');
    return input ? input.value : "";
  }

  function showFigure(text, figure, commands) {
    var box = byId("ps-draw-result"), img = byId("ps-draw-img"), svg = byId("ps-draw-svg");
    if (!box || !img || !/^data:image\/svg\+xml;base64,/.test(figure || "")) return;
    drawState.text = text;
    drawState.figure = figure;
    img.src = figure;
    img.alt = "Hình vẽ của đề: " + text.replace(/\s+/g, " ").slice(0, 300);
    if (svg) svg.href = figure;
    var cmds = byId("ps-draw-cmds"), cmdText = byId("ps-draw-cmds-text");
    if (cmds && cmdText) {
      cmdText.textContent = (commands || []).join("\n");
      cmds.hidden = !(commands && commands.length);
    }
    box.hidden = false;
  }

  function galleryLoad() {
    try { return JSON.parse(window.localStorage.getItem(mine(DRAW_KEY)) || "[]") || []; }
    catch (e) { return []; }
  }

  function galleryAdd(text, figure, commands) {
    var list = galleryLoad().filter(function (it) { return it && it.t !== text; });
    list.unshift({ t: text, f: figure, c: commands || [] });
    list = list.slice(0, DRAW_KEEP);
    try { window.localStorage.setItem(mine(DRAW_KEY), JSON.stringify(list)); } catch (e) { list.pop(); }
    drawGallery();
  }

  function drawGallery() {
    var wrap = byId("ps-draw-history"), grid = byId("ps-draw-gallery");
    if (!wrap || !grid) return;
    clear(grid);
    var list = galleryLoad();
    list.forEach(function (it) {
      if (!it || !/^data:image\/svg\+xml;base64,/.test(it.f || "")) return;
      var btn = el("button");
      btn.type = "button";
      btn.title = it.t;
      var img = el("img");
      img.alt = "";
      img.src = it.f;
      btn.appendChild(img);
      btn.appendChild(el("span", null, it.t));
      btn.addEventListener("click", function () {
        drawWrite(it.t);
        showFigure(it.t, it.f, it.c);
        drawStatus("", false);
      });
      grid.appendChild(btn);
    });
    wrap.hidden = !grid.firstChild;
  }

  /* Ô đề là CKEditor (giống ô Hỏi đáp) khi personal_study.js có mặt: đọc/ghi qua `PSDraw` để
     công thức `$...$` trong ô thành chữ toán bộ vẽ hiểu; thiếu nó thì là textarea thường. */
  function drawRead() {
    if (window.PSDraw) return window.PSDraw.text();
    var area = byId("ps-draw-text");
    return String((area && area.value) || "").trim();
  }
  function drawWrite(text) {
    if (window.PSDraw) { window.PSDraw.write(text); return; }
    var area = byId("ps-draw-text");
    if (area) { area.value = text; area.focus(); }
  }

  function drawBusy(on) {
    drawState.busy = on;
    var go = byId("ps-draw-go");
    if (go) { go.disabled = on; go.textContent = on ? "Đang vẽ…" : "Vẽ hình"; }
    if (drawState.timer) { window.clearInterval(drawState.timer); drawState.timer = null; }
    if (on) {
      var started = Date.now();
      drawStatus("Đang vẽ hình…", false);
      drawState.timer = window.setInterval(function () {
        var sec = Math.round((Date.now() - started) / 1000);
        drawStatus("Giáo viên đang dựng hình… " + sec + " giây (em vẫn ở tab này, có thể xem tab khác " +
                   "rồi quay lại).", false);
      }, 1000);
    }
  }

  /* Trang tĩnh GitHub Pages: bộ xuất chèn `window.DEMO_AI_PROXY_URL` (có thể rỗng) vào mọi trang. */
  function staticPage() { return typeof window.DEMO_AI_PROXY_URL === "string" && !window.PSLive; }

  /* Lời gõ vội -> đề đủ tên điểm mà bộ dựng hình theo quy tắc đọc được, khỏi phải nhờ AI. */
  function fuller(text) {
    return text
      .replace(/(đồng hồ[^\d]*)(\d{1,2}) ?rưỡi/i, "$1$2 giờ 30 phút")
      .replace(/tam giác((?: (?:vuông cân|cân|vuông|đều))?) tại ([ABC])(?![A-Za-z])/i, "tam giác ABC$1 tại $2")
      .replace(/nửa đường tròn đường kính/i, "nửa đường tròn tâm O đường kính")
      .replace(/([,;] ?)(?:điểm )?([A-Z]) (?:nằm )?(?:trên|ở trên) (nửa )?đường tròn/, "$1điểm $2 thuộc $3đường tròn");
  }

  /** Kết quả vẽ (route máy hoặc `DemoAI.draw`) -> hình + lời báo, một chỗ cho cả hai đường. */
  function drawShow(what, body) {
    if (!body.ok || !body.figure) {
      /* Lần này không vẽ được: cất hình của đề trước, để nguyên thì học sinh tưởng đó là hình của đề vừa ghi. */
      var old = byId("ps-draw-result");
      if (old) old.hidden = true;
      drawState.text = "";
      drawState.figure = "";
      drawStatus(body.message || "Chưa vẽ được hình này. Em thử ghi rõ hơn rồi bấm vẽ lại nhé.", true);
      return;
    }
    showFigure(what, body.figure, body.commands);
    galleryAdd(what, body.figure, body.commands);
    /* Bộ dựng thấy hai điểm trùng nhau theo đúng dữ kiện (đề chép nhầm?): hình vẫn hiện, lời nhắc
       đứng ở chỗ lời báo, tô màu cảnh báo để học sinh để ý. */
    if (body.note) { drawStatus(String(body.note), true); return; }
    drawStatus(body.source === "cong_thuc"
      ? "Đồ thị tính từ công thức (chính xác từng điểm)."
      : body.source === "so_lieu" ? "Biểu đồ dựng từ số liệu trong đề." : (body.source === "quy_tac"
        ? "Hình dựng theo quy tắc hình học (đúng số đo trong đề)."
        : "Hình do Giáo viên AI dựng, đã nắn đúng quan hệ vuông góc/song song/độ dài trong đề."), false);
  }

  function drawNow() {
    var form = byId("ps-draw-form"), area = byId("ps-draw-text");
    var what = drawRead();
    if (!what) { if (area) area.focus(); return; }
    if (drawState.busy) return;
    /* Bản Pages: không có Flask nên `/ve-hinh` là 404. `DemoAI.draw` (static/js/demo_ai.js +
       figure_rules.js) chạy ĐÚNG thứ tự của `figure_gen.draw`: đồ thị và hình quen dựng ngay
       trong trình duyệt, hình cần AI thì gửi về máy qua cầu nối — kết quả cùng khuôn với route. */
    if (staticPage() && window.DemoAI && typeof window.DemoAI.draw === "function") {
      drawBusy(true);
      window.DemoAI.draw(fuller(what), grade(), function (body) {
        drawBusy(false);
        drawShow(what, body || {});
      });
      return;
    }
    var url = form ? form.getAttribute("data-draw-url") : "";
    if (!url || !window.fetch) {
      /* Bản Pages (không có máy chủ vẽ): nhờ Giáo viên vẽ qua hỏi đáp, lời hiện ngay trong tab. */
      askTeacher("Vẽ hình minh họa giúp em (" + context() + "): " + what);
      return;
    }
    drawBusy(true);
    window.fetch(url, {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json", "Accept": "application/json",
                 "X-CSRF-Token": drawCsrf() },
      body: JSON.stringify({ text: fuller(what), grade: grade() })
    }).then(function (res) {
      return res.json().catch(function () { return { ok: false }; }).then(function (body) {
        return { status: res.status, body: body || {} };
      });
    }).then(function (r) {
      drawBusy(false);
      if (r.status === 404 || r.status === 405) {
        askTeacher("Vẽ hình minh họa giúp em (" + context() + "): " + what);
        drawStatus("", false);
        return;
      }
      drawShow(what, r.body);
    }).catch(function () {
      drawBusy(false);
      drawStatus("Không kết nối được máy chủ để vẽ. Kiểm tra mạng rồi bấm vẽ lại nhé.", true);
    });
  }

  /* PNG: vẽ ảnh SVG lên canvas gấp đôi kích thước để in rõ. */
  function savePng() {
    if (!drawState.figure) return;
    var img = new Image();
    img.onload = function () {
      var scale = 2, canvas = document.createElement("canvas");
      canvas.width = (img.naturalWidth || 400) * scale;
      canvas.height = (img.naturalHeight || 400) * scale;
      var ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      var a = document.createElement("a");
      a.href = canvas.toDataURL("image/png");
      a.download = "hinh-ve.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
    };
    img.src = drawState.figure;
  }

  function boot() {
    if (!bar()) return;
    cache = { map: {}, exams: {} };
    progressLoaded = false;
    stopMirror(false);
    restoreChoice();
    drawGallery();
    var pane = activePane();
    /* Tải lại trang thì về đúng tab đang xem (trừ khi đến từ trang kết quả bài thi). */
    var last = "";
    try { last = window.sessionStorage.getItem("ps-tab") || ""; } catch (e) { last = ""; }
    if (last && !byId("ps-asked") && byId(last) && last !== "ps-tab-chat") showTab(last);
    else if (pane && pane !== "ps-chat") loadFor(pane, false);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
  document.addEventListener("ajax:swapped", boot);
  /* Trang web vừa nối được máy chủ: mang ô "Ai đang học" sang, tải lại tab đang mở bằng dữ liệu thật. */
  document.addEventListener("ps-live", function (ev) {
    var doc = ev.detail && ev.detail.doc, box = doc && doc.getElementById("ps-profile-box"), root = bar();
    if (box && root && !byId("ps-profile-box")) root.insertBefore(box, root.querySelector(".ps-hub-note"));
    boot();
  });

  /* Lối cho test/công cụ khác: dựng câu nhờ mà không bấm nút. */
  window.PersonalHub = { exercisePrompt: exercisePrompt, context: context, askTeacher: askTeacher,
                         fold: fold };
})();
