/* Trang "Giáo viên 1 kèm 1" theo khuôn "Gia sư Toán GDPT 2018" (21-12).

   Tệp này lo năm tab mới quanh ô hỏi đáp sẵn có: Bài tập · Vẽ hình · Sơ đồ chủ đề · Kiểm tra
   (kho đề thi) · Tiến độ, cùng thanh Lớp/Bộ sách phía trên. Ô hỏi đáp và tab Lịch sử vẫn do
   personal_study.js lo — tệp này KHÔNG đụng vào luồng gửi câu hỏi, chỉ điền câu nhờ vào ô gõ
   nhanh rồi nộp đúng form `#ps-chat-form`, nên mọi luật cũ (khoá hai ô, chờ trả lời, lưu lịch
   sử, nút Nghe, bước giải, vẽ hình) giữ nguyên.

   Quy ước của cả module: không dựng HTML từ chữ — mọi dữ liệu máy chủ trả về đi qua
   `textContent`. Sự kiện gắn ở `document` (uỷ quyền) nên trang chèn kiểu mảnh (ajax.js) hay
   nạp đầy đủ đều chạy như nhau, và không bao giờ gắn trùng hai lần. */
(function () {
  "use strict";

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
    try { return JSON.parse(window.localStorage.getItem(STORE_KEY) || "{}") || {}; }
    catch (e) { return {}; }
  }

  function writeStore() {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify({ g: grade(), b: book() }));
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
    }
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

  function askTeacher(text) {
    var quick = byId("ps-chat-quick");
    var form = byId("ps-chat-form");
    showTab("ps-tab-chat");
    if (!quick || !form) return false;
    if (quick.disabled) {
      /* Ô gõ nhanh bị khoá khi ô soạn thảo đang có chữ, hoặc Giáo viên đang trả lời câu trước.
         Gửi đè lúc này là xoá mất câu em đang viết dở, nên chỉ báo cho em biết. */
      notice("Ô hỏi đáp đang bận (đang có câu em viết dở hoặc Giáo viên đang trả lời). " +
             "Gửi hoặc xoá câu đó rồi bấm lại nhé.", true);
      return false;
    }
    quick.value = text;
    try { quick.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) { /* trình duyệt cũ */ }
    var main = byId("ps-chat-main");
    if (main && main.hidden) {
      notice("Câu nhờ đã điền sẵn ở ô gõ nhanh. Em chọn cách hỏi, bấm \u201cÁp dụng\u201d rồi nhấn " +
             "Enter để gửi.", false);
      return true;
    }
    notice("", false);
    if (typeof form.requestSubmit === "function") {
      form.requestSubmit();
    } else {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    }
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
    var extra = String((byId("ps-ex-extra") || {}).value || "").trim();
    var text = "Em học " + context() + ". Thầy/cô ra cho em " + count + " bài tập về \u201c" +
      (topic || "ôn tập chung của lớp " + grade()) + "\u201d ở mức " + level.toLowerCase() +
      (desc ? " (" + desc + ")" : "") + ".";
    if (extra) text += " Yêu cầu thêm: " + extra + ".";
    text += " Chỉ ghi đề bài trước, đánh số từng bài; em làm xong sẽ gửi bài làm để thầy/cô chấm.";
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
    if (input) input.value = name || "";
    showTab("ps-tab-practice");
    if (input) input.focus();
  }

  /* ---------- Tải JSON ---------- */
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
    return url + (url.indexOf("?") < 0 ? "?" : "&") + "grade=" + grade();
  }

  /* ---------- Tab Sơ đồ chủ đề ---------- */
  function loadMap(force) {
    var root = bar();
    var tree = byId("ps-map-tree");
    if (!root || !tree) return;
    var g = grade();
    if (!force && cache.map[g]) { drawMap(cache.map[g]); return; }
    clear(tree);
    status("ps-map-status", "Đang tải bài học lớp " + g + "…");
    getJSON(withGrade(root.getAttribute("data-map-url"))).then(function (data) {
      cache.map[g] = data;
      fillLessonList(data.strands);
      if (g === grade()) drawMap(data);
    }).catch(function (err) { status("ps-map-status", failText(err), true); });
  }

  function lessonRow(lesson, studyUrl) {
    var row = el("div", "ps-lesson");
    row.appendChild(el("span", "ps-lesson-name", lesson.name));
    if (lesson.has_questions) row.appendChild(el("span", "ps-badge", "có câu trong kho"));
    var ask = el("button", "btn btn-outline-primary", "Hỏi");
    ask.type = "button";
    ask.title = "Nhờ Giáo viên giải thích bài này";
    ask.addEventListener("click", function () {
      askTeacher("Em học " + context() + ". Thầy/cô giải thích giúp em bài \u201c" + lesson.name +
                 "\u201d: kiến thức chính, công thức cần nhớ, một ví dụ có lời giải từng bước và " +
                 "những lỗi hay mắc.");
    });
    var ex = el("button", "btn btn-outline-secondary", "Ra bài");
    ex.type = "button";
    ex.title = "Nhờ Giáo viên ra bài tập về bài này";
    ex.addEventListener("click", function () { practiceTopic(lesson.name); });
    row.appendChild(ask);
    row.appendChild(ex);
    if (lesson.has_lesson && studyUrl) {
      var read = el("a", "btn btn-outline-success", "Lý thuyết");
      read.href = studyUrl;
      read.title = "Mở trang Học tập để đọc lý thuyết bài này";
      row.appendChild(read);
    }
    return row;
  }

  function drawMap(data) {
    var tree = byId("ps-map-tree");
    if (!tree) return;
    clear(tree);
    var strands = data.strands || [];
    if (!strands.length) {
      status("ps-map-status", "Kho chưa có bài học SGK nào của lớp " + data.grade + ".");
      return;
    }
    var total = 0;
    strands.forEach(function (strand, index) {
      var box = el("details", "ps-strand");
      box.open = index === 0;
      var head = el("summary", null, strand.label + " ");
      head.appendChild(el("span", "ps-strand-count", "(" + strand.lessons.length + " bài)"));
      box.appendChild(head);
      strand.lessons.forEach(function (lesson) { box.appendChild(lessonRow(lesson, data.study_url)); });
      total += strand.lessons.length;
      tree.appendChild(box);
    });
    status("ps-map-status", "Lớp " + data.grade + ": " + total + " bài học SGK, xếp theo các mạch " +
           "kiến thức của Chương trình GDPT 2018. Bấm \u201cHỏi\u201d để nhờ Giáo viên giảng, " +
           "\u201cRa bài\u201d để luyện tập.");
  }

  /* ---------- Tab Kiểm tra: kho đề thi ---------- */
  function loadExams(force) {
    var root = bar();
    var list = byId("ps-exams-list");
    if (!root || !list) return;
    var g = grade();
    if (!force && cache.exams[g]) { drawExams(cache.exams[g]); return; }
    clear(list);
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
      var go = el("a", "btn btn-primary btn-sm", block.cta || "Làm đề");
      go.href = block.url;
      card.appendChild(go);
    }
    return card;
  }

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
    var more = byId("ps-exams-more");
    var all = byId("ps-exams-all");
    if (more && all) {
      more.hidden = !data.exams_url;
      if (data.exams_url) all.href = data.exams_url;
    }
  }

  /* ---------- Tab Tiến độ ---------- */
  function loadProgress(force) {
    var root = bar();
    if (!root || (progressLoaded && !force)) return;
    status("ps-prog-status", "Đang tải…");
    getJSON(root.getAttribute("data-progress-url")).then(function (data) {
      progressLoaded = true;
      drawProgress(data);
    }).catch(function (err) { status("ps-prog-status", failText(err), true); });
  }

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
    var items = data.items || [];
    if (!items.length) {
      status("ps-prog-status", "Em chưa nộp bài nào. Sang tab \u201cKiểm tra\u201d để làm đề đầu tiên.");
      if (sum) sum.hidden = true;
      if (table) table.hidden = true;
    } else {
      status("ps-prog-status", "Các bài em nộp gần đây nhất.");
      if (sum) {
        sum.appendChild(sumBox("bài đã nộp", String(data.count)));
        sum.appendChild(sumBox("bài đã chấm", String(data.graded)));
        sum.appendChild(sumBox("tỉ lệ đúng", data.percent === null || data.percent === undefined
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
          result.textContent = "Đang chấm";
        } else if (item.percent === null || item.percent === undefined) {
          result.textContent = "—";
        } else {
          result.appendChild(el("div", "small", item.score + "/" + item.count + " (" + item.percent + "%)"));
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
          var a = el("a", "btn btn-outline-secondary btn-sm", "Xem");
          a.href = item.url;
          open.appendChild(a);
        }
        tr.appendChild(open);
        body.appendChild(tr);
      });
      if (table) table.hidden = false;
    }
    [["history_url", "Lịch sử làm bài"], ["capability_url", "Năng lực theo bài học"],
     ["weekly_url", "Báo cáo tuần"]].forEach(function (pair) {
      if (!data[pair[0]]) return;
      var a = el("a", "btn btn-outline-primary btn-sm", pair[1]);
      a.href = data[pair[0]];
      links.appendChild(a);
    });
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
    if (target && bar()) loadFor(target.replace("#", ""), false);
  });

  document.addEventListener("change", function (ev) {
    var id = ev.target && ev.target.id;
    if (id !== "ps-hub-grade" && id !== "ps-hub-book") return;
    writeStore();
    if (id === "ps-hub-grade") {
      var data = cache.map[grade()];
      if (data) fillLessonList(data.strands); else fillLessonList([]);
      loadFor(activePane(), false);
    }
  });

  document.addEventListener("submit", function (ev) {
    var form = ev.target;
    if (!form || (form.id !== "ps-ex-form" && form.id !== "ps-draw-form")) return;
    ev.preventDefault();
    if (form.id === "ps-ex-form") {
      askTeacher(exercisePrompt());
      return;
    }
    var area = byId("ps-draw-text");
    var what = String((area && area.value) || "").trim();
    if (!what) { if (area) area.focus(); return; }
    if (askTeacher("Vẽ hình minh họa giúp em (" + context() + "): " + what)) {
      if (area) area.value = "";
    }
  });

  document.addEventListener("click", function (ev) {
    var chip = ev.target && ev.target.closest ? ev.target.closest("[data-draw-sample]") : null;
    if (!chip) return;
    var area = byId("ps-draw-text");
    if (area) { area.value = chip.textContent.trim(); area.focus(); }
  });

  function boot() {
    if (!bar()) return;
    cache = { map: {}, exams: {} };
    progressLoaded = false;
    restoreChoice();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
  document.addEventListener("ajax:swapped", boot);

  /* Lối cho test/công cụ khác: dựng câu nhờ mà không bấm nút. */
  window.PersonalHub = { exercisePrompt: exercisePrompt, context: context, askTeacher: askTeacher };
})();
