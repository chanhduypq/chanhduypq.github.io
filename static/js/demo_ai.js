/* Hỏi đáp Toán trên trang web tĩnh (GitHub Pages).
   Trang tĩnh không có máy chủ Flask, nên cuộc trò chuyện đi thẳng tới cầu nối AI
   (`workers/ai-proxy/worker.js`) bằng window.DEMO_AI_PROXY_URL. Cầu nối giữ mật khẩu phía máy
   chủ, vì vậy tệp này KHÔNG chứa khoá nào — xoá window.DEMO_AI_PROXY_URL là mọi lối về nguồn cũ.

   Khuôn lời gọi trùng `services/ai_service.py:105` (`_chat_payload`): Ollama trả NDJSON, mỗi dòng
   một mẩu `{"message":{"content":...},"done":bool}` — không phải SSE, nên dùng fetch + ReadableStream
   chứ không dùng EventSource (EventSource chỉ gọi được GET và không tự tách mẩu NDJSON). */
(function () {
  "use strict";

  var PROMPT_FILE = "/ai-prompts.json";
  // Hai trần dưới đây chỉ là chữ số giữ chỗ: khi `/ai-prompts.json` về thì lấy số CỦA MÁY CHỦ,
  // để trang web cắt lịch sử đúng như ứng dụng cắt thay vì hai bên mỗi nơi một kiểu.
  var MAX_HISTORY = 6, MAX_HISTORY_CHARS = 400;
  // Trần độ dài khối chữ đọc từ tệp. `chat_attach.MAX_CHARS` = 5200 KÈM phần lời dẫn và tên tệp mà
  // `block()` dán đầu khối, nên chèn trần ở đây để không cắt mất dòng chốt "=== HẾT NỘI DUNG FILE ==="
  // giữa chừng.
  var MAX_ATTACH_BLOCK = 6000;
  var prompts = null, promptsFailed = false;
  var history = [];

  function clip(text, cap) {
    var t = String(text || "");
    return t.length > cap ? t.slice(0, cap) : t;
  }

  function base() {
    return (window.DEMO_AI_PROXY_URL || "").replace(/\/+$/, "");
  }

  /* Token của tài khoản demo nằm trong `localStorage` (xem static/js/auth_modal.js: `authStatic`),
     còn Worker từ chối `/api/chat` khi không có phiên — điều luật 14-12 bản trang tĩnh. Đọc lúc
     GỬI chứ không đọc lúc nạp tệp: thứ tự hai script không ai bảo đảm. */
  function authHeader() {
    var session = window.authStatic && window.authStatic.read ? window.authStatic.read() : null;
    return session && session.token ? { Authorization: "Bearer " + session.token } : null;
  }

  /* Gương lượt hỏi-đáp về máy qua kênh `mirror/<batch_id>.json` (`static/js/pages_mirror.js`).
     Bắt buộc phải có riêng kênh này: `demo_tracking.js` bị Apps Script cắt ở 2000 ký tự nên lời giải
     dài mấy nghìn chữ về tới máy cụt đầu. Đọc TRỄ như `authHeader()` — snippet deploy chèn tệp gương
     SAU tệp này, nên lúc nạp chưa chắc đã có `window.PagesMirror`. */
  function mirror() {
    return window.PagesMirror && window.PagesMirror.turn ? window.PagesMirror : null;
  }

  /** Không gương nổi thì thôi: mất một dòng số liệu không được làm hỏng lượt hỏi của học sinh. */
  function mirrorTurn(question, answer, data) {
    var m = mirror();
    if (!m) return;
    try {
      m.turn(m.feature() || "toan", question, answer, data);
    } catch (err) { /* im lặng có chủ đích */ }
  }

  function mirrorFile(blob, info) {
    var m = mirror();
    if (!m || !m.file) return;
    try {
      var done = m.file(m.feature() || "toan", blob, info || {});
      if (done && typeof done.catch === "function") done.catch(function () {});
    } catch (err) { /* như trên */ }
  }

  /* Hết phiên (hoặc chưa đăng nhập): mở popup đăng nhập ngay tại trang đang đứng rồi trả lời
     bằng chữ của server. Thiếu bước này thì học sinh chỉ thấy một ô chữ lạ mà không có lối tới
     form đăng ký, tức là cổng chặn đúng nhưng UX sai. */
  function needLogin(data, onError) {
    if (!data || data.error !== "login_required" || !data.redirect) return false;
    if (window.authModalOpen) window.authModalOpen(data.redirect, "Đăng nhập");
    onError(data.error, data.detail || "Bạn hãy đăng nhập để tiếp tục hỏi đáp.");
    return true;
  }

  /* System prompt lấy từ tệp do bộ xuất trang viết ra (`tools/export_static_site.py`), tức ĐÚNG chữ
     mà `modules/hoc_tap_ca_nhan/services/personal_chat.py` đang dùng. Viết lại lời dẫn trong JS thì
     hai bản lệch nhau từng ngày, và luật ký hiệu sách giáo khoa mất hiệu lực trên trang web. */
  function loadPrompts(done) {
    if (prompts) return done(prompts);
    if (promptsFailed) return done(null);
    fetch(PROMPT_FILE).then(function (resp) {
      return resp.ok ? resp.json() : null;
    }).then(function (data) {
      if (data && data.system_tutor) { prompts = data; done(prompts); }
      else { promptsFailed = true; done(null); }
    }).catch(function () { promptsFailed = true; done(null); });
  }

  /* Đính kèm File/Tập tin trên trang tĩnh: Pages không có Flask nên không có `/dinh-kem`. Lời gọi
     này đưa tệp sang Worker (`/api/attach`), Worker đẩy tiếp về máy của hệ thống — nơi `Tesseract`
     và bộ đọc docx/PDF thật sự tồn tại. Trả về `block` là khối ngữ cảnh do `chat_attach.block()` dựng
     trên máy, ĐÚNG chữ mà ứng dụng dùng, nên trang web không tự dịch và cũng không tự bày luật. */
  function attach(file, hint, onDone, onError) {
    /* Gương TỆP trước khi gọi cầu nối: ảnh bài tập là số liệu đáng giữ kể cả khi Worker nghẽn, và
       `pages_mirror.file()` tự cắt base64 thành mẩu nên không lo trần 2000 ký tự của kênh cũ. */
    mirrorFile(file, {hint: hint ? String(hint).slice(0, 600) : ""});
    if (!base()) { onError("offline"); return; }
    var form = new FormData();
    form.append("file", file, (file && file.name) || "Tệp");
    if (hint) form.append("text", String(hint).slice(0, 600));
    fetch(base() + "/api/attach", {
      method: "POST",
      headers: authHeader() || {},
      body: form
    }).then(function (resp) {
      return resp.json().catch(function () { return {}; }).then(function (data) {
        data = data || {};
        data.http = resp.status;
        if (!resp.ok && needLogin(data, onError)) return null;
        onDone(data);
        return null;
      });
    }).catch(function () { onError("network"); });
  }

  function ask(question, onDelta, onDone, onError, attachBlock, intent) {
    /* MỘT điểm gương cho mọi ca thất bại: `onError` được gọi ở năm nhánh khác nhau trong hàm này,
       bọc ở đây chắc hơn là lặp năm lời gọi — và câu hỏi của khách vẫn về tới máy dù không có lời. */
    var baoLoi = onError;
    onError = function (code, detail) {
      mirrorTurn(question, "", {
        err: String(code || ""),
        intent: intent || "",
        detail: detail ? String(detail).slice(0, 300) : ""
      });
      if (baoLoi) baoLoi(code, detail);
    };
    if (!base()) { onError("offline"); return; }
    loadPrompts(function (p) {
      if (!p) { onError("no_prompt_file"); return; }
      var capCount = parseInt(p.max_history, 10) || MAX_HISTORY;
      var capChars = parseInt(p.max_history_chars, 10) || MAX_HISTORY_CHARS;
      var capAsk = parseInt(p.max_question, 10) || 600;
      /* Lượt hỏi TIẾP MỘT bước dùng lời dẫn riêng của máy (`system_for`): giảng kỹ hơn hay ra bài
         tập là hai việc khác nhau, gộp chung một lời dẫn thì model lẫn (đòi bài tập lại được giảng). */
      var system = (p.system_step && intent && p.system_step[intent]) || p.system_tutor;
      var gradeBox = document.getElementById ? document.getElementById("ps-hub-grade") : null;
      if (p.grade_note && gradeBox && gradeBox.value) system += String(p.grade_note).replace("{n}", gradeBox.value);
      if (String(question || "").length > capAsk) {
        onError("too_long", String(p.too_long || "Câu hỏi dài quá.").replace("{n}", String(question).length));
        return;
      }
      var messages = [{ role: "system", content: system }];
      /* Lời mới nhất được giữ dài nhất (`_conversation` của máy): bộ bài vừa ra phải còn nguyên khi chấm. */
      var caps = p.history_caps || [], left = parseInt(p.history_budget, 10) || 0;
      messages = messages.concat(history.slice(-capCount).reverse().map(function (item, k) {
        var cap = caps.length ? Math.max(capChars, Math.min(caps[Math.min(k, caps.length - 1)], left)) : capChars;
        var said = clip(item.content, cap);
        left -= said.length;
        return { role: item.role, content: said };
      }).reverse());
      /* Khối chữ đọc từ tệp đứng RIÊNG MỘT LƯỢT, ngay trước câu hỏi — cùng chỗ với bản máy
         (`personal_chat.ask_prepare` đặt `chat_attach.block()` TRƯỚC câu hỏi). Không dán vào câu hỏi
         vì `capAsk` cắt đuôi đúng phần học sinh vừa gõ, còn phần của tệp thì đi trọn. */
      if (attachBlock) {
        messages.push({ role: "system", content: String(attachBlock).slice(0, MAX_ATTACH_BLOCK) });
      }
      messages.push({ role: "user", content: String(question || "").slice(0, capAsk) });
      var text = "";
      fetch(base() + "/api/chat", {
        method: "POST",
        headers: Object.assign({ "Content-Type": "application/json" }, authHeader() || {}),
        body: JSON.stringify({ messages: messages, stream: true })
      }).then(function (resp) {
        if (!resp.ok) {
          return resp.json().catch(function () { return {}; }).then(function (data) {
            if (needLogin(data, onError)) return null;
            onError(data.error || "http_" + resp.status, data.detail);
            return null;
          });
        }
        var reader = resp.body.getReader();
        var decoder = new TextDecoder("utf-8");
        var buffer = "", ended = false;
        function pump() {
          return reader.read().then(function (step) {
            if (step.done) {
              /* Luồng đóng mà chưa có dòng "done": lời đứt giữa chừng, phải nói ra. */
              if (text && !ended && p.cut_note && text.indexOf(p.cut_note) < 0) { text += "\n\n" + p.cut_note; onDelta(text, ""); }
              history.push({ role: "user", content: question }, { role: "assistant", content: text });
              /* Nguyên văn cả hai phía, không cắt: trần 20000 ký tự bên gương rộng hơn bất kỳ lời
                 giải nào của model, nên lượt về sau đọc lại vẫn đúng những gì khách đã thấy. */
              mirrorTurn(question, text, {intent: intent || "", attach: attachBlock ? 1 : 0});
              onDone(text);
              return;
            }
            buffer += decoder.decode(step.value, { stream: true });
            var at;
            while ((at = buffer.indexOf("\n")) >= 0) {
              var line = buffer.slice(0, at).trim();
              buffer = buffer.slice(at + 1);
              if (!line) continue;
              var chunk;
              try { chunk = JSON.parse(line); } catch (err) { continue; }
              var piece = (chunk.message || {}).content || "";
              if (piece) { text += piece; onDelta(text, piece); }
              if (chunk.done_reason === "length" && p.cut_note) { text += "\n\n" + p.cut_note; onDelta(text, ""); }
              if (chunk.done) { ended = !chunk.error; break; }
            }
            return pump();
          });
        }
        return pump();
      }).catch(function () { onError("network"); });
    });
  }

  function reset() { history = []; }

  /** Mở lại cuộc đã cất trên trình duyệt: nạp vài lời cuối để câu "giải thích lại bước 2" còn mạch. */
  function restore(rows) {
    history = (rows || []).filter(function (m) { return m && m.content; }).slice(-6).map(function (m) {
      return { role: m.role === "user" ? "user" : "assistant", content: String(m.content) };
    });
  }

  /* ===== LUẬT TÁCH BƯỚC cho trang tĩnh =====
     Máy cắt lời giải thành từng bước trong `personal_chat.split_steps` để route /hoi trả `steps`,
     còn `personal_study.js` dựng link "Bước 1 · …". Trang tĩnh không có Python nên phải cắt ở đây
     — nhưng cắt THEO LUẬT CỦA MÁY: bốn con số trần, hai nhãn "Bước"/"Ý" và cả bốn regex đều lấy từ
     `ai-prompts.json` (`tools/export_static_site.py:export_ai_prompts` chép nguyên hằng số), nên
     sửa luật trong Python là trang web đổi theo, không có bản thứ hai để quên sửa. Tests so kết quả
     hai bên trên cùng mẫu thật. */
  var lawCache = null;

  function law() {
    if (lawCache) return lawCache;
    var raw = prompts && prompts.step_law;
    if (!raw || !raw.mark) return null;
    try {
      lawCache = {
        minSteps: parseInt(raw.min_steps, 10) || 2,
        maxSteps: parseInt(raw.max_steps, 10) || 12,
        minChars: parseInt(raw.min_step_chars, 10) || 12,
        maxChars: parseInt(raw.max_step_chars, 10) || 400,
        labelChars: parseInt(raw.label_chars, 10) || 46,
        bai: String(raw.prefix_bai || "Bước"),
        ly: String(raw.prefix_ly || "Ý"),
        mark: new RegExp(raw.mark, "i"),        // Python dùng re.IGNORECASE cho hai mẫu này
        evidence: new RegExp(raw.evidence),
        invite: new RegExp(raw.invite, "i"),
        math: new RegExp(raw.math_span),
        skip: (raw.skip || []).filter(Boolean)
      };
    } catch (err) {
      lawCache = null;                          // luật đọc hỏng -> trang vẫn chạy, chỉ mất link
    }
    return lawCache;
  }

  /* Python dùng `str.title()` cho nhãn model tự viết ("bước" -> "Bước"). Nhóm bắt được luôn là MỘT
     chữ nên bậc đầu + hạ các chữ sau cho cùng kết quả, khỏi đem luật title() của Python sang JS. */
  function titleWord(value) {
    var t = String(value || "").trim();
    return t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : "";
  }

  function clipTail(text, limit) {
    var t = String(text || "").trim();
    return t.length > limit ? t.slice(0, limit).replace(/\s+$/, "") + "…" : t;
  }

  /* Dòng chỉ MỜI hỏi tiếp ("Em có thể hỏi thêm về …") không phải một bước, kể cả khi model che mất
     neo đầu dòng bằng nhãn "Bước 2." — cùng cách thử với `_la_dong_moi`: bóc dấu mục rồi mới so. */
  function isInviteLine(L, line) {
    var ln = String(line || "").trim();
    var m = ln.match(L.mark);
    var body = (m && m[2] ? m[2] : ln).trim();
    return L.invite.test(body);
  }

  /* Một công thức `$...$` là MỘT token: nhãn bước cắt theo ranh giới token để không chẻ đôi công
     thức (KaTeX hết render, học sinh thấy hộp đỏ — lỗi ký hiệu user báo 08-12). */
  function mathTokens(L, flat) {
    var out = [], pos = 0, hit;
    var scan = new RegExp(L.math.source, "g");
    function words(chunk) {
      var parts = String(chunk || "").split(" ");
      for (var i = 0; i < parts.length; i++) {
        if (parts[i]) out.push(parts[i]);
      }
    }
    while ((hit = scan.exec(flat))) {
      words(flat.slice(pos, hit.index));
      out.push(hit[0]);
      pos = hit.index + hit[0].length;
    }
    words(flat.slice(pos));
    return out;
  }

  function stepLabel(L, body) {
    var flat = String(body || "").replace(/\s+/g, " ").trim();
    if (flat.length <= L.labelChars) return flat;
    var toks = mathTokens(L, flat), out = [], used = 0;
    for (var i = 0; i < toks.length; i++) {
      if (out.length && used + toks[i].length + 1 > L.labelChars) break;
      used += toks[i].length + (out.length ? 1 : 0);
      out.push(toks[i]);
    }
    var label = out.join(" ");
    return label.length < flat.length ? label + "…" : label;
  }

  /** Lời model -> [{n, text, label, prefix}]; lời một dòng hoặc toàn chữ mời thì []. */
  function splitSteps(answer) {
    var L = law();
    var text = String(answer || "").trim();
    if (!L || !text) return [];
    var lines = [];
    /* Như `_marked_steps`: công thức $$…$$ nhiều dòng là một dòng; bảng, mảnh LaTeX, dòng máy tự báo không phải bước. */
    text = text.replace(/\$\$[\s\S]+?\$\$/g, function (m) { return m.replace(/\s*\n\s*/g, " "); });
    text.split(/\r?\n/).forEach(function (line) {
      var ln = line.trim();
      if (!ln || /^(?:\||\\(?:begin|end)\b)/.test(ln)) return;
      if (L.skip.some(function (head) { return ln.indexOf(head) === 0; })) return;
      /* `_join_display`: dòng dẫn "Chuyển vế:" đi liền công thức $$…$$ sau nó thành một bước. */
      if (lines.length && ln.indexOf("$$") === 0 && /:$/.test(lines[lines.length - 1])) lines[lines.length - 1] += " " + ln;
      else lines.push(ln);
    });
    if (lines.filter(function (ln) { return /^\**(?:Bài|Câu)\s*(?:số\s*)?\d+\s*[.:)]/.test(ln); }).length >= 2) return [];
    var found = [];
    lines.forEach(function (ln) {
      var m = ln.match(L.mark);
      if (!m) return;
      var body = String(m[2] || "").trim();
      if (body.length < L.minChars) return;
      if (isInviteLine(L, ln)) return;
      found.push([titleWord(m[1]), body, L.evidence.test(body)]);
    });
    // Tầng 2 (khuôn CHUẨN từ 19-12): model không viết nhãn nữa nên MỖI DÒNG dài đủ là một mục.
    // Bỏ qua dòng dẫn trơ kiểu "Ta làm như sau:" — mở đầu cho phần dưới chứ không phải một ý.
    if (found.length < L.minSteps) {
      found = [];
      lines.forEach(function (ln) {
        var shortMath = ln.indexOf("$$") === 0 && /[=<>≈≤≥]/.test(ln);      // `_short_display`
        if ((ln.length < L.minChars && !shortMath) || isInviteLine(L, ln)) return;
        var hasMath = L.evidence.test(ln);
        if (!hasMath && /:\s*$/.test(ln)) return;
        found.push(["", ln, hasMath]);
      });
    }
    found = found.slice(0, L.maxSteps);
    if (found.length < L.minSteps) return [];
    var ly = 0, bai = 0, math = 0;
    found.forEach(function (item) {
      if (item[0] === L.ly) ly++;
      if (item[0] === L.bai) bai++;
      if (item[2]) math++;
    });
    // Không nhãn nào: lời đầy số và dấu so sánh là BÀI GIẢI, lời chỉ có chữ là LÝ THUYẾT.
    var kind = (ly || bai) ? (ly > bai ? L.ly : L.bai)
                           : (math * 2 >= found.length ? L.bai : L.ly);
    var steps = [];
    found.forEach(function (item, i) {
      steps.push({ n: i + 1, text: clipTail(item[1], L.maxChars), label: stepLabel(L, item[1]),
                   prefix: item[0] || kind });
    });
    return steps;
  }

  /** Bấm link bước -> câu hỏi tiếng Việt hiện trong lịch sử, theo đúng khuôn `step_question`. */
  function stepQuestion(intent, stepText) {
    var L = law();
    var body = clipTail(stepText, L ? L.maxChars : 400);
    var tpl = prompts && prompts.step_ask && prompts.step_ask[intent];
    if (tpl && body) return tpl.replace("{b}", body);
    return body || "";
  }

  /* ===== BỘ DỰNG HÌNH SVG cho trang tĩnh (port của `services/figure_gen.py`) =====
     Máy dựng SVG bằng Python rồi đưa `data:image/svg+xml;base64` cho `<img>`; Pages không có Flask
     nên phải dựng lại đúng bộ đó ở đây. Không chép tay số đo: khung vẽ, màu, bốn ngưỡng và mọi mẫu
     regex đọc từ `ai-prompts.json` (`figure_law` do `figure_gen.figure_law_payload()` viết ra), sửa
     luật trong Python là trang web đổi theo — cùng khuôn với `step_law` ở trên.
     `tests/test_figure_parity.py` chạy cả hai bản trên CÙNG một cảnh và so chuỗi SVG từng byte:
     học sinh hỏi một bài trên máy và trên Pages phải thấy MỘT hình, lệch một chữ số là hai bản
     thật sự khác nhau dù không ai báo. */
  var FIG_FALLBACK = {
    canvas: 400, pad: 34, stroke: "#1a3e8c", fill_poly: "#e8f0fe", ink: "#0b3d91",
    right_tol: 0.02, parallel_tol: 0.02, equal_tol: 0.05, length_tol: 0.08, ratio_tol: 0.15,
    sag_tol: 0.08, named_pair: "(?<![A-Z])([A-Z][0-9]?)([A-Z][0-9]?)(?![A-Z])",
    need_axes: "do_thi", need_dashed: "khoi",
    unsupported: [["bieu do", "bieu_do"], ["do thi", "do_thi"], ["ham so", "do_thi"],
                  ["parabol", "do_thi"], ["hinh chop", "khoi"], ["tu dien", "khoi"],
                  ["hinh lang tru", "khoi"], ["khoi tru", "khoi"], ["khoi cau", "khoi"],
                  ["hinh lap phuong", "khoi"], ["lang kinh", "khoi"]],
    dash_words: ["d", "dis", "dashed", "khu", "netkhu", "hidden", "tokhu"],
    fence_closed: "[ \\t]*```[ \\t]*(?:hinh|hình|scene|json)?[ \\t]*\\r?\\n([\\s\\S]*?)\\r?\\n?[ \\t]*```[ \\t]*",
    fence_open: "[ \\t]*```[ \\t]*(?:hinh|hình|scene|json)?[ \\t]*\\r?\\n([\\s\\S]*)$",
    length_pair: "\\b([A-Z]{2})\\s*=\\s*(\\d+(?:[.,]\\d+)?)(?![\\d.,]*\\d|\\s*(?:\\\\sqrt|√|/))\\s*(?:cm|dm|mm)?",
    live_svg: "<\\s*(?:script|foreignobject|use|animate|set|handler|iframe|embed|object)\\b" +
              "|on[a-z]+\\s*=|<!ENTITY|xlink:href"
  };

  function fig(key) {
    var raw = prompts && prompts.figure_law;
    if (raw && raw[key] !== undefined && raw[key] !== null) return raw[key];
    return FIG_FALLBACK[key];
  }

  var figReCache = {};
  function figRe(key, flags) {
    var ck = key + "|" + (flags || "");
    if (Object.prototype.hasOwnProperty.call(figReCache, ck)) return figReCache[ck];
    var src = fig(key), built = null;
    try { built = src ? new RegExp(String(src), flags || "") : null; } catch (e) { built = null; }
    figReCache[ck] = built;
    return built;
  }

  /* Python xét "có/không" theo truthiness: rỗng, 0, '' và `{}` đều là sai. JS thì `{}` luôn đúng,
     mà cảnh lại dùng `axes: {}` để nói "model xin trục nhưng không cho khoảng" — phải có hàm này
     thì hai bản mới xử lý cùng một cảnh như nhau. */
  function truthy(v) {
    if (v === null || v === undefined || v === false) return false;
    if (typeof v === "number") return v !== 0 && !isNaN(v);
    if (typeof v === "string") return v.length > 0;
    if (Array.isArray(v)) return v.length > 0;
    if (v instanceof Map) return v.size > 0;
    if (typeof v === "object") return Object.keys(v).length > 0;
    return true;
  }

  function pmod(a, b) { return a - b * Math.floor(a / b); }          // `%` của Python, không phải của JS
  function toList(v) { return Array.isArray(v) ? v : []; }
  function isObj(v) { return Boolean(v) && typeof v === "object" && !Array.isArray(v); }
  function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

  /* Bản gấp dấu của `figure_gen._fold`: NFD + bỏ mọi dấu thanh/dấu mũ, rồi thay `đ` bằng `d`
     (chữ đ không có dạng tách NFD). Luật nhận xin vẽ và luật kiểu hình đều so trên bản này. */
  var MN_RE = null, MN_FAIL = false;
  function fold(text) {
    var s = String(text == null ? "" : text).toLowerCase();
    try { s = s.normalize("NFD"); } catch (e) { /* máy cổ: bỏ qua bước tách dấu */ }
    if (!MN_RE && !MN_FAIL) {
      try { MN_RE = new RegExp("\\p{Mn}", "gu"); } catch (e) { MN_FAIL = true; }
    }
    s = MN_RE ? s.replace(MN_RE, "") : s.replace(/[\u0300-\u036f]/g, "");
    return s.replace(/đ/g, "d");
  }

  function isDash(word) {
    var w = fold(word).replace(/[^a-z0-9]/g, "");
    return toList(fig("dash_words")).indexOf(w) >= 0;
  }

  /* `_num` của máy: số thật thì giữ nguyên (kể cả NaN), chữ thì parse, bool/null/khối là hỏng. */
  function num(v) {
    if (typeof v === "boolean") return null;
    if (typeof v === "number") return v;
    if (typeof v !== "string") return null;
    var s = v.trim().replace(/,/g, ".");
    if (!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(s)) return null;
    var n = parseFloat(s);
    return isNaN(n) ? null : n;
  }

  function vsub(a, b) { return [a[0] - b[0], a[1] - b[1]]; }
  function vdot(u, v) { return u[0] * v[0] + u[1] * v[1]; }
  function vcross(u, v) { return u[0] * v[1] - u[1] * v[0]; }
  function vlen(u) { return Math.hypot(u[0], u[1]); }
  function vunit(u) { var n = vlen(u); return n <= 1e-9 ? null : [u[0] / n, u[1] / n]; }
  function tol(key) { return Number(fig(key)); }

  /* Điểm lạ tên (model khai `right_angles` bằng số hoặc thừa dấu cách) phải NỔ như KeyError của
     Python, nếu không hai bản vẽ hai hình khác nhau trên cùng một cảnh hỏng. */
  function ptOf(points, name) {
    var p = points.get(name);
    if (!p) throw new Error("diem khong ton tai: " + String(name));
    return p;
  }

  function cosAt(points, a, vertex, c) {
    var u = vunit(vsub(ptOf(points, a), ptOf(points, vertex)));
    var v = vunit(vsub(ptOf(points, c), ptOf(points, vertex)));
    return (u === null || v === null) ? null : vdot(u, v);
  }

  function isPerp(points, triple) {
    var cos = cosAt(points, triple[0], triple[1], triple[2]);
    return cos !== null && Math.abs(cos) <= tol("right_tol");
  }

  function pairSeq(seq, points) {
    var out = [];
    toList(seq).forEach(function (item) {
      if (!Array.isArray(item)) return;
      var names = [];
      item.forEach(function (n) {
        var s = String(n == null ? "" : n).trim();
        if (points.has(s)) names.push(s);
      });
      if (names.length < 2) return;
      var extra = item.length > 2 ? String(item[2]).trim().toLowerCase() : "";
      // Chuỗi >= 3 ten la duong gay model viet tat ("A","C","E" = AC roi CE): no thanh tung doan.
      for (var i = 0; i + 1 < names.length; i++) {
        out.push(extra ? [names[i], names[i + 1], extra] : [names[i], names[i + 1]]);
      }
    });
    return out;
  }

  function markGroups(seq, points) {
    var out = [];
    toList(seq).forEach(function (grp) {
      if (!Array.isArray(grp)) return;
      var pairs = pairSeq(grp, points).map(function (pr) { return [pr[0], pr[1]]; });
      if (pairs.length >= 2) out.push(pairs);
    });
    return out;
  }

  /** Chuỗi/đối tượng -> cảnh đã làm sạch; null khi hỏng hoặc không còn gì để vẽ. */
  function parseScene(raw) {
    var text = String(raw == null ? "" : raw);
    var m = text.match(/\{[\s\S]*\}/);
    if (!m) return null;
    var data;
    try { data = JSON.parse(m[0]); } catch (e) { return null; }
    if (!isObj(data)) return null;

    if (isObj(data.bbt) && window.FigureTable) {            // bảng biến thiên: `figure_bbt.block`
      var rows = {};
      Object.keys(data.bbt).forEach(function (k) { rows[k] = Array.isArray(data.bbt[k]) ? data.bbt[k].join(" ") : data.bbt[k]; });
      return window.FigureTable.block(rows);
    }
    var points = new Map();
    toList(data.points).forEach(function (p) {
      if (!isObj(p)) return;
      var name = String(p.name || "").trim().slice(0, 12);
      var x = num(p.x), y = num(p.y);
      if (name && x !== null && y !== null) points.set(name, [x, y]);
    });
    /* Đồ thị hàm số thường không có điểm nào tên: đường cong và khung trục đủ cho học sinh đọc,
       nên điều kiện "phải có điểm" chỉ đặt ra khi cảnh cũng chẳng có gì khác để vẽ. */
    if (!points.size && !toList(data.curves).length && !truthy(data.axes)) return null;

    function names(seq) {
      var out = [];
      toList(seq).forEach(function (n) {
        var s = String(n == null ? "" : n).trim();
        if (points.has(s)) out.push(s);
      });
      return out;
    }

    var segments = pairSeq(data.segments, points);
    var polygons = [];
    toList(data.polygons).forEach(function (poly) {
      if (!Array.isArray(poly)) return;
      var ns = names(poly);
      if (ns.length >= 3) polygons.push(ns);
    });
    var circles = [];
    toList(data.circles).forEach(function (c) {
      if (!isObj(c)) return;
      var center = String(c.center || "").trim();
      var r = num(c.r);
      if (center && points.has(center) && r !== null && r > 0) circles.push({center: center, r: r});
    });
    var rightAngles = [];
    toList(data.right_angles).forEach(function (tr) {
      if (!Array.isArray(tr)) return;
      // Giữ tên điểm ĐÃ cắt khoảng trắng và CÓ THẬT trong `points` (như `_names` bên máy), không giữ
      // giá trị thô: model viết tên bằng số hay thừa dấu cách thì hai bản vẫn vẽ một hình.
      if (names(tr).length === 3) rightAngles.push(names(tr));
    });
    var labels = [];
    toList(data.labels).forEach(function (lb) {
      if (!isObj(lb)) return;
      var at = String(lb.at || "").trim();
      if (at && points.has(at)) {
        labels.push({at: at, text: String(lb.text || lb.at).trim().slice(0, 24)});
      }
    });
    if (!labels.length) {
      points.forEach(function (_p, name) { labels.push({at: name, text: name}); });
    }
    var arcs = [];
    toList(data.arcs).forEach(function (a) {
      if (!isObj(a)) return;
      var f = String(a.from || "").trim(), t = String(a.to || "").trim();
      var c = String(a.center || "").trim();
      if (points.has(f) && points.has(t) && points.has(c) && f !== t) {
        var rf = dist(points.get(f), points.get(c));
        var rt = dist(points.get(t), points.get(c));
        if (rf > 1e-9 && Math.abs(rf - rt) / Math.max(rf, rt) <= tol("equal_tol")) {
          arcs.push({from: f, to: t, center: c});
        }
      }
    });
    var curves = [];
    toList(data.curves).forEach(function (cv) {
      var pts = [], flat = false;
      toList(cv).forEach(function (xy) {
        if (Array.isArray(xy) && xy.length >= 2) {
          var x = num(xy[0]), y = num(xy[1]);
          if (x !== null && y !== null) pts.push([x, y]);
        } else if (num(xy) !== null) {
          flat = true;
        }
      });
      if (flat) {
        var nums = [];
        toList(cv).forEach(function (v) { if (num(v) !== null) nums.push(num(v)); });
        pts = [];
        for (var i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
      }
      if (pts.length >= 2) curves.push(pts);
    });
    var axes = null;
    if (isObj(data.axes)) {
      var win = {xmin: num(data.axes.xmin), xmax: num(data.axes.xmax),
                 ymin: num(data.axes.ymin), ymax: num(data.axes.ymax)};
      if (win.xmin !== null && win.xmax !== null && win.ymin !== null && win.ymax !== null &&
          win.xmax > win.xmin && win.ymax > win.ymin) axes = win;
      else axes = {};
    }
    var parallel = markGroups(data.parallel, points);
    var equal = markGroups(data.equal, points);
    if (!(segments.length || polygons.length || circles.length || curves.length)) return null;
    return {points: points, segments: segments, polygons: polygons, circles: circles,
            right_angles: rightAngles, labels: labels, arcs: arcs, curves: curves, axes: axes,
            parallel: parallel, equal: equal};
  }

  /** Đề bài thuộc kiểu hình không dựng được: '' | 'do_thi' | 'khoi' | 'bieu_do'. */
  function figureKind(prompt) {
    var folded = fold(prompt);
    var pairs = toList(fig("unsupported"));
    for (var i = 0; i < pairs.length; i++) {
      if (folded.indexOf(String(pairs[i][0])) >= 0) return String(pairs[i][1]);
    }
    return "";
  }

  function declaredLengths(prompt) {
    var out = {};
    var re = figRe("length_pair", "gi");
    if (!re) return out;
    var text = String(prompt == null ? "" : prompt), hit;
    while ((hit = re.exec(text)) !== null) {
      if (hit.index === re.lastIndex) re.lastIndex += 1;
      var value = num(hit[2]);
      if (value && value > 0) {
        var key = String(hit[1]).toUpperCase();
        if (!Object.prototype.hasOwnProperty.call(out, key)) out[key] = value;
      }
    }
    return out;
  }

  /** [số cặp đo được, sai số tương đối lớn nhất so với tỷ lệ chung tốt nhất]. */
  function lengthMismatch(scene, prompt) {
    var declared = declaredLengths(prompt), points = scene.points, pairs = [];
    Object.keys(declared).forEach(function (name) {
      var a = name.charAt(0), b = name.charAt(1);
      if (points.has(a) && points.has(b)) {
        var got = dist(points.get(a), points.get(b));
        if (got > 1e-9) pairs.push([name, declared[name], got]);
      }
    });
    if (pairs.length < 2) return [pairs.length, 0.0];
    var scales = pairs.map(function (p) { return p[2] / p[1]; }).sort(function (x, y) { return x - y; });
    var best = scales[Math.floor(scales.length / 2)], worst = 0.0;
    pairs.forEach(function (p) {
      var gap = Math.abs(p[2] / p[1] / best - 1.0);
      if (gap > worst) worst = gap;
    });
    return [pairs.length, worst];
  }

  /** Nắn tọa độ cho khớp chính những quan hệ model đã khai; trả số cạnh đã sửa. */
  function repairScene(scene, plan) {
    var points = scene.points, T = tol("equal_tol");
    var fixed = bisectMarks(points, plan, scene.equal);
    toList(scene.right_angles).forEach(function (triple) {
      var a = triple[0], vertex = triple[1], c = triple[2];
      if (isPerp(points, triple)) return;
      var edge = vunit(vsub(ptOf(points, a), ptOf(points, vertex)));
      var toC = vsub(ptOf(points, c), ptOf(points, vertex));
      if (edge === null || vlen(toC) <= 1e-9) return;
      var side = vcross(edge, toC) >= 0 ? 1.0 : -1.0;
      var n = vlen(toC), pv = ptOf(points, vertex);
      var perp = [-edge[1] * side, edge[0] * side];
      points.set(c, [pv[0] + perp[0] * n, pv[1] + perp[1] * n]);
      fixed += 1;
    });
    toList(scene.parallel).forEach(function (group) {
      var base = group[0];
      var lead = vunit(vsub(ptOf(points, base[1]), ptOf(points, base[0])));
      if (lead === null) return;
      group.slice(1).forEach(function (pair) {
        var u = ptOf(points, pair[0]), v = ptOf(points, pair[1]);
        var keep = vlen(vsub(v, u));
        if (keep <= 1e-9) return;
        var mid = [(u[0] + v[0]) / 2.0, (u[1] + v[1]) / 2.0];
        points.set(pair[0], [mid[0] - lead[0] * keep / 2.0, mid[1] - lead[1] * keep / 2.0]);
        points.set(pair[1], [mid[0] + lead[0] * keep / 2.0, mid[1] + lead[1] * keep / 2.0]);
        fixed += 1;
      });
    });
    toList(scene.equal).forEach(function (group) {
      var lens = [];
      group.forEach(function (pair) {
        var n = vlen(vsub(ptOf(points, pair[1]), ptOf(points, pair[0])));
        if (n > 1e-9) lens.push([n, pair]);
      });
      if (lens.length < 2) return;
      var target = 0;
      lens.forEach(function (it) { if (it[0] > target) target = it[0]; });
      lens.forEach(function (it) {
        var n = it[0], pair = it[1];
        if (Math.abs(n - target) / target <= T) return;
        var u = ptOf(points, pair[0]), v = ptOf(points, pair[1]);
        var dirn = vunit(vsub(v, u));
        if (dirn === null) return;
        var mid = [(u[0] + v[0]) / 2.0, (u[1] + v[1]) / 2.0];
        points.set(pair[0], [mid[0] - dirn[0] * target / 2.0, mid[1] - dirn[1] * target / 2.0]);
        points.set(pair[1], [mid[0] + dirn[0] * target / 2.0, mid[1] + dirn[1] * target / 2.0]);
        fixed += 1;
      });
    });
    return fixed;
  }

  /** Cảnh + đề -> [cảnh đã nắn, lý do từ chối hoặc '']; không sửa cảnh gốc. */
  function validateScene(scene, prompt) {
    if (!scene) return [null, "khong_co_canh"];
    if (scene.chart) return [scene, ""];   // biểu đồ dựng từ số liệu: không có điểm, cạnh để nắn
    var rep = cloneScene(scene);
    /* Cùng điều kiện với parseScene: cảnh đồ thị chỉ có đường cong và trục vẫn hợp lệ. */
    if (!rep.points.size && !((toList(rep.curves).length || toList(rep.fills).length) && truthy(rep.axes))) {
      return [null, "khong_co_diem"];
    }
    var kind = figureKind(prompt);
    if (kind === "bieu_do") return [null, "khong_ve_duoc_bieu_do"];
    if (kind === fig("need_axes") && rep.axes === null) return [null, "do_thi_can_truc_toa_do"];
    var hasDash = toList(rep.segments).some(function (s) { return s.length > 2; });
    if (kind === fig("need_dashed") && !hasDash) return [null, "khoi_3d_can_net_khu"];
    if (rep.exact) {                   // cảnh do luật dựng: phép nắn chỉ làm lệch, chỉ kiểm tỷ lệ số đo
      if (!rep.solid && !truthy(rep.axes)) {
        var em = lengthMismatch(rep, prompt);
        if (em[0] >= 2 && em[1] > tol("ratio_tol")) return [null, "ty_le_do_dai_sai"];
      }
      return [rep, ""];
    }
    // Ý đồ điểm phụ thuộc chỉ đọc được từ toạ độ GỐC, nên lập bảng trước khi nắn.
    var plan = derivedPlan(rep);
    repairScene(rep, plan);
    relocateDerived(rep, plan);
    completeNamedPairs(rep, prompt);
    var PT = tol("parallel_tol"), ET = tol("equal_tol");
    rep.right_angles = toList(rep.right_angles).filter(function (t) {
      return isPerp(rep.points, t);
    });
    rep.parallel = toList(rep.parallel).filter(function (group) {
      var lead = vunit(vsub(ptOf(rep.points, group[0][1]), ptOf(rep.points, group[0][0])));
      if (lead === null) return false;
      return group.slice(1).every(function (pair) {
        var v = vunit(vsub(ptOf(rep.points, pair[1]), ptOf(rep.points, pair[0])));
        return v !== null && Math.abs(vcross(lead, v)) <= PT;
      });
    });
    rep.equal = toList(rep.equal).filter(function (group) {
      var lens = [];
      group.forEach(function (pair) {
        var n = vlen(vsub(ptOf(rep.points, pair[1]), ptOf(rep.points, pair[0])));
        if (n > 1e-9) lens.push(n);
      });
      if (lens.length < 2) return false;
      var big = 0;
      lens.forEach(function (n) { if (n > big) big = n; });
      return lens.every(function (n) { return Math.abs(n - big) / big <= ET; });
    });
    var mm = lengthMismatch(rep, prompt);
    if (mm[0] >= 2 && mm[1] > tol("ratio_tol")) return [null, "ty_le_do_dai_sai"];
    if (!(toList(rep.segments).length || toList(rep.polygons).length ||
          toList(rep.circles).length || toList(rep.curves).length)) {
      return [null, "khong_con_gi_de_ve"];
    }
    return [rep, ""];
  }

  function cloneScene(sc) {
    var points = new Map();
    sc.points.forEach(function (p, k) { points.set(k, [p[0], p[1]]); });
    function cp(v) { return v === null || v === undefined ? null : JSON.parse(JSON.stringify(v)); }
    var out = {};
    Object.keys(sc).forEach(function (k) { out[k] = cp(k === "points" ? null : sc[k]); });
    out.points = points;
    return out;
  }

  /* `("%.2f" % v).rstrip("0").rstrip(".")` của Python. Không dùng `toFixed(2)`: JS làm tròn
     .5 lên, Python làm tròn số chẵn — 34.125 ra "34.12" bên máy nhưng "34.13" bên trang. */
  function fmt(v) {
    var n = Number(v);
    if (isNaN(n)) return "nan";
    if (n === Infinity) return "inf";
    if (n === -Infinity) return "-inf";
    var neg = n < 0 || Object.is(n, -0);
    var a = Math.abs(n), s = a.toFixed(2);                     // làm tròn theo giá trị thập phân ĐÚNG của số
    if (a < 1e12 && a * 8 === Math.floor(a * 8) && a * 4 !== Math.floor(a * 4)) {
      var fl = Math.floor(a * 100);                            // hoà đúng nửa (x.125, x.375…): về số chẵn, như C
      s = ((fl % 2 === 0 ? fl : fl + 1) / 100).toFixed(2);
    }
    var text = (neg ? "-" : "") + s;
    return text.replace(/0+$/, "").replace(/\.$/, "");
  }

  function fmtPair(p) { return fmt(p[0]) + "," + fmt(p[1]); }

  /** Khung bao của cảnh: có trục thì lấy CỬA SỔ TRỤC, không phải khung bao các điểm. */
  function windowOf(scene) {
    var xs = [], ys = [];
    scene.points.forEach(function (p) { xs.push(p[0]); ys.push(p[1]); });
    toList(scene.circles).forEach(function (c) {
      var p = ptOf(scene.points, c.center);
      xs.push(p[0] - c.r, p[0] + c.r);
      ys.push(p[1] - c.r, p[1] + c.r);
    });
    toList(scene.curves).forEach(function (cv) {
      cv.forEach(function (xy) { xs.push(xy[0], xy[0]); ys.push(xy[1], xy[1]); });
    });
    if (window.FigureMore) window.FigureMore.window(scene, xs, ys);
    var axes = scene.axes;
    if (truthy(axes)) {
      xs = [axes.xmin, axes.xmax, 0.0];
      ys = [axes.ymin, axes.ymax, 0.0];
      return [Math.min.apply(null, xs), Math.min.apply(null, ys),
              (axes.xmax - axes.xmin) || 1.0, (axes.ymax - axes.ymin) || 1.0];
    }
    return [Math.min.apply(null, xs), Math.min.apply(null, ys),
            (Math.max.apply(null, xs) - Math.min.apply(null, xs)) || 1.0,
            (Math.max.apply(null, ys) - Math.min.apply(null, ys)) || 1.0];
  }

  function makeMapper(scene) {
    var CANVAS = Number(fig("canvas")), PADN = Number(fig("pad"));
    var w = windowOf(scene), minX = w[0], minY = w[1], spanX = w[2], spanY = w[3];
    var inner = CANVAS - 2 * PADN;
    var scale = Math.min(inner / spanX, inner / spanY);
    var side = window.FigureMore ? window.FigureMore.unitX(scene, scale, spanX, spanY, inner) : scale;
    var offX = (CANVAS - spanX * side) / 2.0, offY = (CANVAS - spanY * scale) / 2.0;
    function toPx(x, y) { return [offX + (x - minX) * side, CANVAS - offY - (y - minY) * scale]; }
    return {toPx: toPx, meta: {scale: scale, min_x: minX, min_y: minY, span_x: spanX, span_y: spanY,
                               origin: toPx(0.0, 0.0), axes: truthy(scene.axes),
                               pi: Boolean(scene.axes && scene.axes.pi)}};
  }

  /* `html.escape(s, quote=True)`: thứ tự thay thế phải giữ nguyên, không con dấu nào được escape hai lần. */
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
  }

  function axesSvg(meta, toPx) {
    var STROKE = String(fig("stroke")), INK = String(fig("ink"));
    var p1 = toPx(meta.min_x, 0.0), p2 = toPx(meta.min_x + meta.span_x, 0.0);
    var p3 = toPx(0.0, meta.min_y), p4 = toPx(0.0, meta.min_y + meta.span_y);
    var x0 = p1[0], y0 = p1[1], x1 = p2[0], y1 = p2[1];
    var vx0 = p3[0], vy0 = p3[1], vx1 = p4[0], vy1 = p4[1];
    var ox = meta.origin[0], oy = meta.origin[1];
    return ['<g stroke="' + STROKE + '" stroke-width="1.2" fill="' + STROKE + '">',
            '<line x1="' + fmt(x0) + '" y1="' + fmt(y0) + '" x2="' + fmt(x1) + '" y2="' + fmt(y1) + '"/>',
            '<line x1="' + fmt(vx0) + '" y1="' + fmt(vy0) + '" x2="' + fmt(vx1) + '" y2="' + fmt(vy1) + '"/>',
            '<polygon points="' + fmtPair([x1, y1]) + " " + fmtPair([x1 - 9, y1 - 4]) + " " +
              fmtPair([x1 - 9, y1 + 4]) + '"/>',
            '<polygon points="' + fmtPair([vx1, vy1]) + " " + fmtPair([vx1 - 4, vy1 + 9]) + " " +
              fmtPair([vx1 + 4, vy1 + 9]) + '"/>',
            '</g>',
            '<text x="' + fmt(x1 - 14) + '" y="' + fmt(y1 + 16) +
              '" font-family="Arial, sans-serif" font-size="14" fill="' + INK + '">x</text>',
            '<text x="' + fmt(vx1 + 8) + '" y="' + fmt(vy1 + 12) +
              '" font-family="Arial, sans-serif" font-size="14" fill="' + INK + '">y</text>',
            '<text x="' + fmt(ox - 14) + '" y="' + fmt(oy + 15) +
              '" font-family="Arial, sans-serif" font-size="14" fill="' + INK + '">O</text>',
            meta.pi ? window.FigureMore.piTicks(meta, toPx) : ticksSvg(meta, toPx, true), ticksSvg(meta, toPx, false)
            ].join("");
  }

  function arcSvg(arc, pxOf) {
    var STROKE = String(fig("stroke"));
    var c = pxOf(arc.center), f = pxOf(arc.from), t = pxOf(arc.to);
    var r = Math.hypot(f[0] - c[0], f[1] - c[1]);
    if (r <= 1e-6) return "";
    var a1 = Math.atan2(f[1] - c[1], f[0] - c[0]);
    var a2 = Math.atan2(t[1] - c[1], t[0] - c[0]);
    var delta = pmod(a2 - a1 + Math.PI, 2 * Math.PI) - Math.PI;
    return '<path d="M ' + fmtPair(f) + ' A ' + fmt(r) + ' ' + fmt(r) + ' 0 0 ' +
           (delta >= 0 ? "1" : "0") + ' ' + fmtPair(t) + '" fill="none" stroke="' + STROKE +
           '" stroke-width="1.6"/>';
  }

  function rightAngleSvg(pb, pv, pc) {
    var STROKE = String(fig("stroke"));
    var ub = vunit(vsub(pb, pv)), uc = vunit(vsub(pc, pv));
    if (ub === null || uc === null) return "";
    var s = 9.0;
    var q1 = [pv[0] + ub[0] * s, pv[1] + ub[1] * s];
    var q2 = [q1[0] + uc[0] * s, q1[1] + uc[1] * s];
    var q3 = [pv[0] + uc[0] * s, pv[1] + uc[1] * s];
    return '<polyline points="' + [q1, q2, q3].map(fmtPair).join(" ") +
           '" fill="none" stroke="' + STROKE + '" stroke-width="1.2"/>';
  }

  /** Dấu trên cạnh: `tick` = gạch ngang (bằng nhau), `chevron` = mũi tên (song song). */
  function markSvg(p, q, kind, count) {
    var STROKE = String(fig("stroke"));
    var u = vunit(vsub(q, p));
    if (u === null) return [];
    var mid = [(p[0] + q[0]) / 2.0, (p[1] + q[1]) / 2.0];
    var perp = [-u[1], u[0]];
    var out = [], spread = 3.4, shown = Math.max(1, Math.min(3, count));
    for (var i = 0; i < shown; i++) {
      var shift = (i - (Math.min(3, count) - 1) / 2.0) * spread;
      var c = [mid[0] + u[0] * shift, mid[1] + u[1] * shift];
      if (kind === "tick") {
        var a = [c[0] - perp[0] * 5.0, c[1] - perp[1] * 5.0];
        var b = [c[0] + perp[0] * 5.0, c[1] + perp[1] * 5.0];
        out.push('<line x1="' + fmt(a[0]) + '" y1="' + fmt(a[1]) + '" x2="' + fmt(b[0]) +
                 '" y2="' + fmt(b[1]) + '" stroke="' + STROKE + '" stroke-width="1.4"/>');
      } else {
        var back = [c[0] - u[0] * 5.0, c[1] - u[1] * 5.0];
        var left = [back[0] + perp[0] * 4.0, back[1] + perp[1] * 4.0];
        var right = [back[0] - perp[0] * 4.0, back[1] - perp[1] * 4.0];
        out.push('<polyline points="' + fmtPair(left) + " " + fmtPair(c) + " " + fmtPair(right) +
                 '" fill="none" stroke="' + STROKE + '" stroke-width="1.4"/>');
      }
    }
    return out;
  }

  /** Cảnh đã qua cổng -> chuỗi SVG tất định, từng byte một như bản Python. */
  /* Đặt nhãn điểm tránh mọi nét đi ra từ điểm — cùng thuật toán `label_spot` bên Python (23-12). */
  function angleGap(a, b) { return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))); }

  function labelSpot(scene, pxOf, scale, name, toPx) {
    var p = pxOf(name), rays = [], i, k;
    function ray(q) {
      var dx = q[0] - p[0], dy = q[1] - p[1];
      if (dx * dx + dy * dy > 1e-6) rays.push(Math.atan2(dy, dx));
    }
    var edges = toList(scene.segments).map(function (sg) { return [sg[0], sg[1]]; });
    toList(scene.polygons).forEach(function (poly) {
      for (i = 0; i < poly.length; i++) edges.push([poly[i], poly[(i + 1) % poly.length]]);
    });
    edges.forEach(function (e) {
      var a = e[0], b = e[1];
      if (name === a) { ray(pxOf(b)); return; }
      if (name === b) { ray(pxOf(a)); return; }
      var pa = pxOf(a), pb = pxOf(b), dx = pb[0] - pa[0], dy = pb[1] - pa[1];
      var ln2 = dx * dx + dy * dy;
      if (ln2 > 1e-9) {
        var t = ((p[0] - pa[0]) * dx + (p[1] - pa[1]) * dy) / ln2;
        var cx = pa[0] + t * dx, cy = pa[1] + t * dy;
        if (t > 0.0 && t < 1.0 && Math.pow(cx - p[0], 2) + Math.pow(cy - p[1], 2) < 0.25) {
          ray(pa);
          ray(pb);
        }
      }
    });
    toList(scene.circles).forEach(function (c) {
      if (name === c.center) return;
      var o = pxOf(c.center), r = c.r * scale;
      var d = Math.hypot(p[0] - o[0], p[1] - o[1]);
      if (Math.abs(d - r) < 0.5 && d > 1e-9) {
        var tx = -(p[1] - o[1]) / d, ty = (p[0] - o[0]) / d;
        ray([p[0] + tx, p[1] + ty]);
        ray([p[0] - tx, p[1] - ty]);
        ray(o);
      }
    });
    if (toPx && window.FigureMore) window.FigureMore.raysAt(scene, toPx, name, ray);
    var gap = 13.0;
    toList(scene.right_angles).forEach(function (tr) {
      if (tr[1] !== name) return;
      var ub = vunit(vsub(pxOf(tr[0]), p)), uc = vunit(vsub(pxOf(tr[2]), p));
      if (ub && uc) ray([p[0] + ub[0] + uc[0], p[1] + ub[1] + uc[1]]);
      gap = 19.0;
    });
    var sx = 0, sy = 0, n = 0;
    scene.points.forEach(function (_v, key) { var q = pxOf(key); sx += q[0]; sy += q[1]; n += 1; });
    var away = [p[0] - sx / n, p[1] - sy / n];
    if (away[0] * away[0] + away[1] * away[1] < 1e-6) away = [0.0, -1.0];
    var best = 0.0, bestClear = -1, bestOut = -Infinity;
    for (k = 0; k < 16; k++) {
      var ang = 2.0 * Math.PI * k / 16;
      var clear = Math.PI;
      rays.forEach(function (r) { clear = Math.min(clear, angleGap(ang, r)); });
      clear = Math.round(clear * 1e6) / 1e6;
      var out = Math.cos(ang) * away[0] + Math.sin(ang) * away[1];
      if (clear > bestClear || (clear === bestClear && out > bestOut)) {
        best = ang; bestClear = clear; bestOut = out;
      }
    }
    return [p[0] + gap * Math.cos(best), p[1] + gap * Math.sin(best)];
  }

  function renderScene(scene) {
    if (scene.chart) return window.FigureChart.svg(scene.chart);
    var CANVAS = Number(fig("canvas"));
    var STROKE = String(fig("stroke")), FILLP = String(fig("fill_poly")), INK = String(fig("ink"));
    var map = makeMapper(scene), toPx = map.toPx, meta = map.meta, points = scene.points;
    function pxOf(name) { return toPx.apply(null, ptOf(points, name)); }
    function ptAttr(name) { return fmtPair(pxOf(name)); }
    var parts = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + CANVAS + ' ' + CANVAS +
                 '" width="' + CANVAS + '" height="' + CANVAS + '" role="img">',
                 '<rect width="' + CANVAS + '" height="' + CANVAS + '" fill="#ffffff"/>'];
    var More = window.FigureMore, hidden = toList(scene.hidden);
    if (More) More.before(scene, toPx, parts);
    if (meta.axes) parts.push(axesSvg(meta, toPx));
    toList(scene.polygons).forEach(function (poly) {
      parts.push('<polygon points="' + poly.map(ptAttr).join(" ") + '" fill="' + FILLP +
                 '" stroke="' + STROKE + '" stroke-width="1.6"/>');
    });
    toList(scene.circles).forEach(function (c) {
      var q = pxOf(c.center);
      parts.push('<circle cx="' + fmt(q[0]) + '" cy="' + fmt(q[1]) + '" r="' +
                 fmt(c.r * meta.scale) + '" fill="none" stroke="' + STROKE + '" stroke-width="1.6"/>');
    });
    toList(scene.curves).forEach(function (cv) {
      var pts = cv.map(function (xy) { return fmtPair(toPx(xy[0], xy[1])); }).join(" ");
      parts.push('<polyline points="' + pts + '" fill="none" stroke="' + STROKE +
                 '" stroke-width="1.8"/>');
    });
    toList(scene.segments).forEach(function (seg) {
      var dashed = seg.length > 2 && isDash(seg[2]);
      var a = pxOf(seg[0]), b = pxOf(seg[1]);
      parts.push('<line x1="' + fmt(a[0]) + '" y1="' + fmt(a[1]) + '" x2="' + fmt(b[0]) +
                 '" y2="' + fmt(b[1]) + '" stroke="' + STROKE + '" stroke-width="1.6"' +
                 (dashed ? ' stroke-dasharray="6 5"' : "") + '/>');
    });
    toList(scene.arcs).forEach(function (arc) { parts.push(arcSvg(arc, pxOf)); });
    toList(scene.right_angles).forEach(function (tr) {
      var sq = rightAngleSvg(pxOf(tr[0]), pxOf(tr[1]), pxOf(tr[2]));
      if (sq) parts.push(sq);
    });
    /* Cùng nhóm = cùng số nét (ký hiệu SGK), nhóm sau thêm một nét — như `render_scene`. */
    toList(scene.parallel).forEach(function (group, g) {
      group.forEach(function (pair) {
        markSvg(pxOf(pair[0]), pxOf(pair[1]), "chevron", g + 1).forEach(function (s) { parts.push(s); });
      });
    });
    toList(scene.equal).forEach(function (group, g) {
      group.forEach(function (pair) {
        markSvg(pxOf(pair[0]), pxOf(pair[1]), "tick", g + 1).forEach(function (s) { parts.push(s); });
      });
    });
    if (More) More.after(scene, toPx, pxOf, parts);
    points.forEach(function (_p, name) {
      if (hidden.indexOf(name) >= 0) return;
      var q = pxOf(name);
      parts.push('<circle cx="' + fmt(q[0]) + '" cy="' + fmt(q[1]) + '" r="2.6" fill="' + INK + '"/>');
    });
    toList(scene.labels).forEach(function (lb) {
      var q = labelSpot(scene, pxOf, meta.scale, lb.at, toPx);
      parts.push('<text x="' + fmt(q[0]) + '" y="' + fmt(q[1] + 5.0) +
                 '" font-family="Arial, sans-serif" font-size="15" fill="' + INK +
                 '" text-anchor="middle">' + esc(lb.text) + '</text>');
    });
    parts.push("</svg>");
    return parts.join("");
  }

  /* Cắt khối ```hinh``` khỏi chữ hiển thị + lấy cảnh, đúng `figure_gen.scene_from_answer`:
     khối không có chữ `points` thì để nguyên (đó là chữ model viết, không phải chỉ dẫn vẽ hình),
     chắn MỞ không đóng cũng bị cắt vì model hay hết cửa sổ sinh chữ giữa chứng JSON. */
  function sceneFromAnswer(text) {
    var body = String(text == null ? "" : text);
    var blocks = [];
    var closed = figRe("fence_closed", "gi");
    var clean = closed ? body.replace(closed, function (whole, inner) {
      if (String(inner).indexOf("points") < 0) return whole;
      blocks.push(inner);
      return "";
    }) : body;
    var openRe = figRe("fence_open", "i");
    if (openRe) {
      var om = clean.match(openRe);
      if (om && om.index !== undefined && String(om[1]).indexOf("points") >= 0) {
        blocks.push(om[1]);
        clean = clean.slice(0, om.index);
      }
    }
    var scene = null;
    for (var i = 0; i < blocks.length; i++) {
      scene = parseScene(blocks[i]);
      if (scene !== null) break;
    }
    return {clean: clean.trim(), scene: scene};
  }

  function b64utf8(text) {
    var bytes = new TextEncoder().encode(text), bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  /** Chuỗi SVG -> `data:image/svg+xml;base64,...`; rỗng khi chuỗi rỗng hoặc có thành phần sống. */
  function dataUri(svg) {
    var text = String(svg == null ? "" : svg);
    if (!text.trim()) return "";
    var live = figRe("live_svg", "i");
    if (live && live.test(text)) return "";
    return "data:image/svg+xml;base64," + b64utf8(text);
  }

  /** Một câu trả lời của gia sư -> {clean, src}: src '' khi cảnh bị cổng từ chối. */
  function figureFromAnswer(text, prompt, want) {
    var got;
    try { got = sceneFromMessage(text, prompt || "", Boolean(want)); }
    catch (e) { return {clean: sceneFromAnswer(text).clean, src: ""}; }
    if (got.scene === null) return {clean: got.clean, src: ""};
    try {
      return {clean: got.clean, src: dataUri(renderScene(got.scene))};
    } catch (e) {
      return {clean: got.clean, src: ""};
    }
  }

  /* ===== Đồ thị hàm số tất định + điểm phụ thuộc =====
     Bản gấp của `services/figure_fn.py` và các helper điểm của `services/figure_gen.py`. Trang tĩnh
     không gọi được Flask nên MỌI chữ số phải tính ra y như máy: `tests/test_figure_parity.py` chạy
     cả hai bản trên cùng một đề và so chuỗi SVG từng ký tự. Mẫu regex, bảng đổi ký tự, số điểm lấy
     mẫu đều đọc từ `figure_law.fn` (nguồn duy nhất là Python); chỉ `fnNorm`, `fnValue` và phép kiểm
     "y =" là chép tay vì Python giấu những mẫu đó trong hàm. */
  var FN_FALLBACK = {
    "samples": 97,
    "quant": 1000000.0,
    "clip": 3.0,
    "min_half": 3.0,
    "max_half": 10.0,
    "tick_max": 12,
    "head_re": "(?:^|[\\s(\\[\\-,;:!/])(y|f\\(x\\))\\s*=",
    "stop_re": "[\\n;]|\\.\\s|\\s(?=[a-z\\u00c0-\\u1ef9])",
    "forms": [
      [
        "poly",
        "^([+-]?)((?:\\d+(?:\\.\\d+)?|\\d+/\\d+))?\\*?x(?:(\\^)(\\d+))?(?:/((?:\\d+(?:\\.\\d+)?|\\d+/\\d+)))?$"
      ],
      [
        "inv",
        "^([+-]?)((?:\\d+(?:\\.\\d+)?|\\d+/\\d+))?\\*?/x$"
      ],
      [
        "abs",
        "^([+-]?)((?:\\d+(?:\\.\\d+)?|\\d+/\\d+))?\\*?\\|([^|]+)\\|$"
      ],
      [
        "const",
        "^([+-]?)((?:\\d+(?:\\.\\d+)?|\\d+/\\d+))$"
      ]
    ],
    "rat_re": "^(\\([^()]*\\)|\\[[^\\[\\]]*\\]|[+-]?(?:(?:\\d+(?:\\.\\d+)?|\\d+/\\d+))?x?(?:[+-](?:\\d+(?:\\.\\d+)?|\\d+/\\d+))?)/(\\([^()]*\\)|\\[[^\\[\\]]*\\]|[+-]?(?:(?:\\d+(?:\\.\\d+)?|\\d+/\\d+))?x(?:[+-](?:\\d+(?:\\.\\d+)?|\\d+/\\d+))?)$",
    "max_len": 40,
    "swap": [
      [
        "\u2212",
        "-"
      ],
      [
        "\u2013",
        "-"
      ],
      [
        "\u2014",
        "-"
      ],
      [
        "\u00a0",
        ""
      ],
      [
        "\u00b2",
        "^2"
      ],
      [
        "\u00b3",
        "^3"
      ],
      [
        "\u00b7",
        "*"
      ],
      [
        "\u00d7",
        "*"
      ],
      [
        "\u00f7",
        "/"
      ],
      [
        "\uff08",
        "("
      ],
      [
        "\uff09",
        ")"
      ]
    ],
    "follow_re": "^[^A-Z.?!]{0,20}([A-Z])(?:[^A-Z.?!]{0,6}(?:va|&|,|;)[^A-Z.?!]{0,6}([A-Z]))?(?:[^A-Z.?!]{0,6}(?:va|&|,|;)[^A-Z.?!]{0,6}([A-Z]))?",
    "fold_strip": "[\\u0300-\\u036f]",
    "fold_map": [
      [
        "\u0110",
        "d"
      ],
      [
        "\u0111",
        "d"
      ]
    ],
    "roles": [
      [
        "ox",
        "(?:giao|cat)[^a-z.?!]{0,24}(?:ox|truc hoanh)"
      ],
      [
        "oy",
        "(?:giao|cat)[^a-z.?!]{0,24}(?:oy|truc tung)"
      ],
      [
        "dinh",
        "dinh"
      ]
    ]
  };

  var fnReCache = {};

  function fnLaw(key) {
    var raw = prompts && prompts.figure_law && prompts.figure_law.fn;
    if (raw && raw[key] !== undefined && raw[key] !== null) return raw[key];
    return FN_FALLBACK[key];
  }

  function fnRe(key, flags) {
    var ck = "fn:" + key + "|" + (flags || "");
    if (Object.prototype.hasOwnProperty.call(fnReCache, ck)) return fnReCache[ck];
    var src = fnLaw(key), built = null;
    try { built = src ? new RegExp(String(src), flags || "") : null; } catch (e) { built = null; }
    fnReCache[ck] = built;
    return built;
  }

  /* `_norm`: LaTeX/Unicode/phẩy thập phân -> chuỗi gọn để tách số hạng. */
  function fnNorm(expr) {
    var s = String(expr == null ? "" : expr);
    s = s.replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "($1)/($2)");
    s = s.replace(/\\(?:left|right|,|;)/g, "");
    s = s.replace(/\\(?:cdot|times|div)/g, function (hit) { return hit === "\\div" ? "/" : "*"; });
    s = s.replace(/\\[a-zA-Z]+/g, "");
    var swap = toList(fnLaw("swap"));
    for (var i = 0; i < swap.length; i++) s = s.split(String(swap[i][0])).join(String(swap[i][1]));
    s = s.split("{").join("(").split("}").join(")").split("$").join("")
         .split("`").join("").split(" ").join("");
    s = s.replace(/(\d),(\d)/g, "$1.$2");
    s = s.replace(/\*+/g, "*");
    return s.toLowerCase();
  }

  /* `_fold` của figure_fn: bỏ dấu thanh nhưng GIỮ chữ hoa, vì đề gọi tên điểm bằng A, B, C. */
  function fnFold(text) {
    var s = String(text == null ? "" : text);
    try { s = s.normalize("NFD"); } catch (e) { /* máy cổ: không tách được dấu thì bỏ bước này */ }
    var src = fnLaw("fold_strip"), re = null;
    if (src) { try { re = new RegExp(String(src), "g"); } catch (e) { re = null; } }
    if (re) s = s.replace(re, "");
    var map = toList(fnLaw("fold_map"));
    for (var i = 0; i < map.length; i++) s = s.split(String(map[i][0])).join(String(map[i][1]));
    return s;
  }

  function fnUnparen(text) {
    var out = String(text == null ? "" : text).trim();
    while (out.length > 2 && out.charAt(0) === "(" && out.charAt(out.length - 1) === ")") {
      var depth = 0, keep = false;
      for (var i = 0; i < out.length; i++) {
        var ch = out.charAt(i);
        if (ch === "(") depth += 1;
        else if (ch === ")") {
          depth -= 1;
          if (depth === 0 && i !== out.length - 1) { keep = true; break; }
        }
      }
      if (keep) return out;
      out = out.slice(1, -1).trim();
    }
    return out;
  }

  /* `float()` của Python khắt khe hơn `parseFloat`: "1.2.3" phải trả None chứ không ra 1.2. */
  var NUMSTRICT = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;
  function fnValue(text, def) {
    var raw = String(text == null ? "" : text).trim();
    if (!raw) return def;
    var sign = raw.charAt(0) === "-" ? -1.0 : 1.0;
    var body = raw.replace(/^[+-]+/, "");
    var at = body.indexOf("/");
    if (at >= 0) {
      var top = body.slice(0, at), bottom = body.slice(at + 1);
      if (!NUMSTRICT.test(top) || !NUMSTRICT.test(bottom)) return null;
      var den = parseFloat(bottom);
      if (den === 0) return null;
      return sign * (parseFloat(top) / den);
    }
    if (!NUMSTRICT.test(body)) return null;
    return sign * parseFloat(body);
  }

  /* Tách số hạng theo +/- ở CẤP NGOÀI CÙNG: ngoặc và |…| che chở cho dấu bên trong. */
  function fnSplitTerms(rhs) {
    var text = String(rhs == null ? "" : rhs), out = [], buf = "", depth = 0, bars = 0;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i), prev = i ? text.charAt(i - 1) : "";
      if (ch === "(" || ch === "[") depth += 1;
      else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
      else if (ch === "|") bars = 1 - bars;
      if (depth === 0 && bars === 0 && (ch === "+" || ch === "-") && i &&
          prev !== "^" && prev !== "e" && prev !== "E") {
        if (buf) out.push(buf);
        buf = ch;
        continue;
      }
      buf += ch;
    }
    if (buf) out.push(buf);
    return out.filter(function (t) { return Boolean(t); });
  }

  /* Một số hạng -> [a2, a1, a0, k, av, vh, a3, a4]; null khi dạng ngoài ngôn ngữ hỗ trợ.
     Hai ô cuối (bậc 3, bậc 4) thêm 23-12 cùng lúc với `services/figure_fn.py`. */
  function fnPolyTerm(term) {
    var forms = toList(fnLaw("forms"));
    for (var i = 0; i < forms.length; i++) {
      var name = String(forms[i][0]), re = null;
      try { re = new RegExp(String(forms[i][1])); } catch (e) { continue; }
      var m = term.match(re);
      if (!m) continue;
      var numv = fnValue(m[2], name === "const" ? 0.0 : 1.0);
      if (numv === null) return null;
      var head = (m[1] === "-" ? -1.0 : 1.0) * numv;
      if (name === "const") return [0.0, 0.0, head, 0.0, 0.0, 0.0, 0.0, 0.0];
      if (name === "inv") return [0.0, 0.0, 0.0, head, 0.0, 0.0, 0.0, 0.0];
      if (name === "abs") {
        var inner = m[3];
        if (String(inner == null ? "" : inner).indexOf("x") < 0) {
          var c = fnValue(inner, 0.0);
          return c === null ? null : [0.0, 0.0, head * Math.abs(c), 0.0, 0.0, 0.0, 0.0, 0.0];
        }
        var got = fnPoly(inner);
        if (got === null || got[0] || got[3] || got[4] || got[6] || got[7]) return null;   // |x²|, |1/x|
        var b1 = got[1], b0 = got[2];
        if (Math.abs(b1) <= 1e-12) return [0.0, 0.0, head * Math.abs(b0), 0.0, 0.0, 0.0, 0.0, 0.0];
        return [0.0, 0.0, 0.0, 0.0, head * Math.abs(b1), -b0 / b1, 0.0, 0.0];
      }
      if (m[3]) {
        var power = fnValue(m[4]);
        if (power === 2.0) return [head, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0];
        if (power === 3.0) return [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, head, 0.0];
        if (power === 4.0) return [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, head];
        if (power === 1.0) return [0.0, head, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0];
        return null;                                     // bậc 5 trở lên: luật này dựng không nổi
      }
      if (m[5]) {
        var den = fnValue(m[5]);
        if (den === null || Math.abs(den) <= 1e-12) return null;
        return [0.0, head / den, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0];
      }
      return [0.0, head, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0];
    }
    return null;
  }

  /* Hai nhánh chữ V có đỉnh khác nhau cộng lại thì KHÔNG diễn được bằng bộ hệ số này -> từ chối. */
  function fnPoly(rhs) {
    var total = [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0], terms = fnSplitTerms(rhs);
    for (var i = 0; i < terms.length; i++) {
      var got = fnPolyTerm(terms[i]);
      if (got === null) return null;
      if (got[4] && total[4] && Math.abs(got[5] - total[5]) > 1e-9) return null;
      if (got[4]) total[5] = got[5];
      for (var j = 0; j < 5; j++) total[j] += got[j];
      total[6] += got[6];
      total[7] += got[7];
    }
    return total;
  }

  /** Một công thức -> {a2,a1,a0,k,av,vh,kind} hoặc {num,den,…}; null khi đọc không ra. */
  function fnParse(expr) {
    var rhs = fnNorm(expr).replace(/^=+/, "");
    if (!rhs || rhs.length > Number(fnLaw("max_len")) || rhs.indexOf("=") >= 0) return null;
    if (/(?:sqrt|sin|cos|log|tan|pi|\^\()/.test(rhs)) return null;
    var rat = fnRe("rat_re", ""), hit = rat ? rhs.match(rat) : null;
    if (hit && String(hit[2]).indexOf("x") >= 0) {
      var tu = fnPoly(fnUnparen(hit[1])), mau = fnPoly(fnUnparen(hit[2]));
      if (tu === null || mau === null || tu[0] || tu[3] || tu[4] ||
          mau[0] || mau[3] || mau[4] || tu[6] || tu[7] || mau[6] || mau[7]) return null;
      if (Math.abs(mau[1]) <= 1e-12) return null;
      return {num: [tu[1], tu[2]], den: [mau[1], mau[2]], a2: 0.0, a1: 0.0, a0: 0.0,
              k: 0.0, av: 0.0, vh: 0.0, kind: "nhat_bien"};
    }
    var poly = fnPoly(rhs);
    if (poly === null) return null;
    var a2 = poly[0], a1 = poly[1], k = poly[3], av = poly[4], a3 = poly[6], a4 = poly[7];
    if ((a3 || a4) && (k || av)) return null;            // x³ + 1/x, x⁴ + |x|: ngoài ngôn ngữ
    var kind = a4 ? "bac_bon" : (a3 ? "bac_ba" : (a2 ? "bac_hai" : (k ? "nghich_bien" :
               (av ? "gia_tri_tuyet_doi" : (a1 ? "bac_nhat" : "hang_so")))));
    var out = {a2: a2, a1: a1, a0: poly[2], k: k, av: av,
               vh: av ? fnQuant(poly[5]) : 0.0, kind: kind};
    if (a3) out.a3 = a3;
    if (a4) out.a4 = a4;
    return out;
  }

  /* Thứ tự phép tính PHẢI chép nguyên như Python: đổi chỗ là lệch chữ số cuối của mantissa. */
  function fnEval(coef, x) {
    var value;
    if (coef.num) {
      var d = coef.den[0] * x + coef.den[1];
      if (Math.abs(d) <= 1e-9) return null;
      value = (coef.num[0] * x + coef.num[1]) / d;
    } else {
      value = coef.a2 * x * x + coef.a1 * x + coef.a0;
      if ("a3" in coef || "a4" in coef) {
        value += (coef.a4 || 0.0) * x * x * x * x + (coef.a3 || 0.0) * x * x * x;
      }
      if (Math.abs(coef.k) > 1e-12) {
        if (Math.abs(x) <= 1e-9) return null;
        value += coef.k / x;
      }
      if (Math.abs(coef.av) > 1e-12) value += coef.av * Math.abs(x - coef.vh);
    }
    return isFinite(value) ? value : null;
  }

  function fnQuant(v) {
    var q = Number(fnLaw("quant"));
    return Math.floor(Number(v) * q + 0.5) / q;
  }

  function fnNumAsc(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }
  function fnKeptX(v) { return isFinite(v) && Math.abs(v) <= 1e6; }

  function fnPole(coef) {
    if (coef.num) {
      var b1 = coef.den[0], b0 = coef.den[1];
      return Math.abs(b1) > 1e-12 ? -b0 / b1 : null;
    }
    return Math.abs(coef.k) > 1e-12 ? 0.0 : null;
  }

  /* `round(x, n)` của Python: làm tròn một lần theo decimal, ties -> số chẵn. */
  function roundTo(v, nd) {
    var n = Number(v);
    if (!isFinite(n)) return n;
    var s = Math.pow(10, nd), scaled = Math.abs(n) * s, floor = Math.floor(scaled), r;
    if (scaled - floor === 0.5) r = (floor % 2 === 0) ? floor : floor + 1;
    else r = Math.round(scaled);
    return (n < 0 ? -r : r) / s;
  }

  function fnQuad(a, b, c) {
    var delta = b * b - 4.0 * a * c;
    if (delta < -1e-12) return [];
    if (Math.abs(delta) <= 1e-12) return [fnQuant(-b / (2.0 * a))];
    var root = Math.sqrt(delta);
    return [fnQuant((-b - root) / (2.0 * a)), fnQuant((-b + root) / (2.0 * a))].sort(fnNumAsc);
  }

  /* Nghiệm của `a1*x + a0 + av|x - vh|`: hai tia, mỗi tia một phương trình bậc nhất. */
  function fnAbsRoots(a1, a0, av, vh) {
    var out = [], rows = [[a1 + av, a0 - av * vh, false], [a1 - av, a0 + av * vh, true]];
    for (var i = 0; i < rows.length; i++) {
      var slope = rows[i][0], konst = rows[i][1], left = rows[i][2];
      if (Math.abs(slope) <= 1e-12) continue;
      var x = -konst / slope;
      if (left ? (x < vh) : (x >= vh)) out.push(fnQuant(x));
    }
    return out.sort(fnNumAsc);
  }

  /* Quét đổi dấu rồi chia đôi 40 vòng — tất định, không dùng hàm transcendental. */
  function fnScanRoots(coef) {
    var steps = 4000, half = Number(fnLaw("max_half"));
    var step = (2.0 * half) / steps, out = [], prev = fnEval(coef, -half);
    for (var i = 1; i <= steps; i++) {
      var x = fnQuant(-half + step * i), cur = fnEval(coef, x);
      if (cur === null || prev === null) { prev = cur; continue; }
      if (prev === 0.0 || prev * cur < 0.0) {
        var lo = x - step, hi = x, flo = prev;
        for (var j = 0; j < 40; j++) {
          var mid = (lo + hi) / 2.0, fm = fnEval(coef, mid);
          if (fm === null) break;
          if (flo === 0.0 || flo * fm <= 0.0) hi = mid;
          else { lo = mid; flo = fm; }
        }
        var guess = fnQuant((lo + hi) / 2.0);
        if (!out.length || Math.abs(out[out.length - 1] - guess) > 1e-6) out.push(guess);
      }
      prev = cur;
    }
    return out;
  }

  function fnRoots(coef) {
    if (coef.num) {
      var r1 = coef.num[0], r0 = coef.num[1];
      return Math.abs(r1) > 1e-12 ? [fnQuant(-r0 / r1)] : [];
    }
    var a2 = coef.a2, a1 = coef.a1, a0 = coef.a0;
    if (fnHigh(coef)) return fnScanRoots(coef);
    if (Math.abs(a2) > 1e-12) return Math.abs(coef.av) > 1e-12 ? fnScanRoots(coef) : fnQuad(a2, a1, a0);
    if (Math.abs(coef.av) > 1e-12 && Math.abs(coef.k) <= 1e-12) {
      return fnAbsRoots(a1, a0, coef.av, coef.vh);
    }
    if (Math.abs(a1) > 1e-12 && Math.abs(coef.k) <= 1e-12) return [fnQuant(-a0 / a1)];
    if (Math.abs(coef.k) > 1e-12 || Math.abs(coef.av) > 1e-12) return fnScanRoots(coef);
    return [];
  }

  function fnHigh(coef) { return !coef.num && ("a3" in coef || "a4" in coef); }

  /* Cực trị của đa thức bậc 3/4 = nghiệm đạo hàm (cùng thuật toán `critical_points` bên Python). */
  function fnCritical(coef) {
    if (!fnHigh(coef)) return [];
    var deriv = {a2: 3.0 * (coef.a3 || 0.0), a1: 2.0 * coef.a2, a0: coef.a1, k: 0.0, av: 0.0, vh: 0.0};
    if (coef.a4) deriv.a3 = 4.0 * coef.a4;
    return fnScanRoots(deriv);
  }

  function fnVertex(coef) {
    if (coef.num || fnHigh(coef)) return null;
    if (Math.abs(coef.av) > 1e-12) {
      if (Math.abs(coef.a2) > 1e-12 || Math.abs(coef.k) > 1e-12) return null;
      var xv = coef.vh, yv = fnEval(coef, xv);
      return yv === null ? null : [xv, fnQuant(yv)];
    }
    if (Math.abs(coef.a2) <= 1e-12) return null;
    var x = fnQuant(-coef.a1 / (2.0 * coef.a2)), y = fnEval(coef, x);
    return y === null ? null : [x, fnQuant(y)];
  }

  function fnInteresting(coef) {
    var xs = [0.0];
    if (coef.num) {
      var a1 = coef.num[0], a0 = coef.num[1];
      if (Math.abs(a1) > 1e-12) xs.push(-a0 / a1);
      var p = fnPole(coef);
      if (p !== null) xs = xs.concat([p, p - 1.0, p + 1.0]);
      return xs.filter(fnKeptX);
    }
    var rs = fnRoots(coef);
    for (var i = 0; i < rs.length; i++) xs.push(rs[i]);
    var cs = fnCritical(coef);
    for (var c = 0; c < cs.length; c++) xs = xs.concat([cs[c], cs[c] - 1.0, cs[c] + 1.0]);
    var top = fnVertex(coef);
    if (top) xs = xs.concat([top[0], top[0] - 1.0, top[0] + 1.0]);
    return xs.filter(fnKeptX);
  }

  function fnHalfWidth(coefs) {
    var MIN = Number(fnLaw("min_half")), MAX = Number(fnLaw("max_half"));
    var need = [MIN];
    for (var i = 0; i < coefs.length; i++) {
      var xs = fnInteresting(coefs[i]);
      for (var j = 0; j < xs.length; j++) {
        var y = fnEval(coefs[i], xs[j]);
        if (y === null || Math.abs(y) > 1e6) continue;
        need.push(Math.abs(xs[j]) + 1.0);
      }
    }
    var big = need[0];
    for (var k = 1; k < need.length; k++) if (need[k] > big) big = need[k];
    return Math.max(MIN, Math.min(MAX, big * 1.25));
  }

  /* Trần |y| — bậc 3/4 ôm sát cực trị (`y_limit` bên Python). */
  function fnYLimit(coef, half) {
    var limit = Number(fnLaw("clip")) * half;
    if (!fnHigh(coef)) return limit;
    var peak = 0.0, xs = fnInteresting(coef);
    for (var i = 0; i < xs.length; i++) {
      var y = fnEval(coef, xs[i]);
      if (y !== null && Math.abs(xs[i]) <= half) peak = Math.max(peak, Math.abs(y));
    }
    return Math.min(limit, Math.max(Number(fnLaw("min_half")), 1.6 * peak));
  }

  function fnSample(coef, half) {
    var steps = Number(fnLaw("samples"));
    if (!(half > 0)) return [];
    var step = (2.0 * half) / (steps - 1);
    var limit = fnYLimit(coef, half), curves = [], run = [];
    for (var i = 0; i < steps; i++) {
      var x = (i === steps - 1) ? half : fnQuant(-half + step * i);
      var y = fnEval(coef, x);
      if (y === null || Math.abs(y) > limit) {
        if (run.length >= 2) curves.push(run);
        run = [];
        continue;
      }
      run.push([x, fnQuant(y)]);
    }
    if (run.length >= 2) curves.push(run);
    return curves;
  }

  function fnRoleRe(slot) {
    var roles = toList(fnLaw("roles"));
    for (var i = 0; i < roles.length; i++) {
      if (String(roles[i][0]) !== String(slot)) continue;
      try { return new RegExp(String(roles[i][1]), "g"); } catch (e) { return null; }
    }
    return null;
  }

  /** Tên điểm đề đã gọi cho giao trục/đỉnh -> [{"name","x","y"}]; không tự bịa chữ. */
  function fnNamedPoints(text, coefs, half) {
    var folded = fnFold(text), low = folded.toLowerCase();
    var roles = toList(fnLaw("roles")), follow = fnRe("follow_re", ""), slots = {};
    for (var r = 0; r < roles.length; r++) {
      var slot = String(roles[r][0]), pat = fnRoleRe(slot);
      if (!pat || !follow) continue;
      var m;
      while ((m = pat.exec(low)) !== null) {
        if (m.index === pat.lastIndex) pat.lastIndex += 1;
        var hit = folded.slice(m.index + m[0].length, m.index + m[0].length + 36).match(follow);
        if (!hit) continue;
        var list = slots[slot] || (slots[slot] = []);
        for (var g = 1; g < hit.length && g <= 3; g++) {
          var nm = hit[g];
          if (nm && list.indexOf(nm) < 0) list.push(nm);
        }
      }
    }
    var out = [], used = {};
    for (var c = 0; c < coefs.length; c++) {
      var coef = coefs[c], rs = fnRoots(coef).slice().sort(fnNumAsc);
      var pts = {ox: [], oy: [], dinh: []};
      for (var i = 0; i < rs.length; i++) {
        if (Math.abs(rs[i]) <= half) pts.ox.push([fnQuant(rs[i]), 0.0]);
      }
      var y0 = fnEval(coef, 0.0);
      if (y0 !== null) pts.oy.push([0.0, fnQuant(y0)]);
      var top = fnVertex(coef);
      if (top) pts.dinh.push(top);
      for (var s = 0; s < roles.length; s++) {
        var slot2 = String(roles[s][0]), list2 = pts[slot2] || [];
        for (var q = 0; q < list2.length; q++) {
          var x = list2[q][0], y = list2[q][1], key = x + "\u0001" + y;
          if (used[key]) continue;
          var want = slots[slot2] || [], rest = [];
          for (var w = 0; w < want.length; w++) {
            var taken = false;
            for (var o = 0; o < out.length; o++) if (out[o].name === want[w]) taken = true;
            if (!taken) rest.push(want[w]);
          }
          if (!rest.length) continue;
          used[key] = true;
          out.push({name: rest[0], x: x, y: y});
        }
      }
    }
    return out;
  }

  /** Mọi công thức "y = …" trong đoạn chữ -> list hệ số theo thứ tự xuất hiện. */
  function fnExpressions(text) {
    var out = [], body = String(text == null ? "" : text);
    var head = fnRe("head_re", "gi"), stop = fnRe("stop_re", "i");
    if (!head) return out;
    var m;
    head.lastIndex = 0;
    while ((m = head.exec(body)) !== null) {
      if (m.index === head.lastIndex) head.lastIndex += 1;
      var tail = body.slice(m.index + m[0].length, m.index + m[0].length + 60).trim();
      var cut = stop ? tail.match(stop) : null;
      var chunk = (cut ? tail.slice(0, cut.index) : tail).replace(/[. ]+$/, "");
      chunk = chunk.split(/,(?!\d)/)[0].trim();
      var coef = fnParse(chunk);
      if (coef !== null) out.push(coef);
    }
    return out;
  }

  function hasGraph(text) { return fnExpressions(text).length > 0; }

  function fnBuildScene(text) {
    var coefs = fnExpressions(text);
    if (!coefs.length) return null;
    var half = fnHalfWidth(coefs), curves = [], ys = [];
    for (var i = 0; i < coefs.length; i++) {
      var runs = fnSample(coefs[i], half);
      for (var j = 0; j < runs.length; j++) {
        curves.push(runs[j]);
        for (var k = 0; k < runs[j].length; k++) ys.push(runs[j][k][1]);
      }
    }
    if (!curves.length) return null;
    ys.push(0.0);
    var ymin = ys[0], ymax = ys[0];
    for (var y = 1; y < ys.length; y++) {
      if (ys[y] < ymin) ymin = ys[y];
      if (ys[y] > ymax) ymax = ys[y];
    }
    var height = Math.max(1.0, ymax - ymin);
    return {points: fnNamedPoints(text, coefs, half), curves: curves,
            axes: {xmin: fnQuant(-half), xmax: fnQuant(half),
                   ymin: fnQuant(ymin - 0.10 * height), ymax: fnQuant(ymax + 0.16 * height)}};
  }

  /** Cảnh đồ thị tất định từ công thức trong đề; null khi đọc không ra. */
  function graphScene(text) {
    var built = null;
    if (window.FigureMore) {
      try { return window.FigureMore.graph(text); } catch (e) { built = null; }
    }
    try { built = fnBuildScene(text); } catch (e) { return null; }
    if (!built) return null;
    try { return parseScene(JSON.stringify(built)); } catch (e) { return null; }
  }

  function fnTickStep(span) {
    var raw = Math.abs(Number(span)) / Number(fnLaw("tick_max")), step = 1.0;
    while (step * 5.0 < raw) step *= 10.0;
    var mults = [1.0, 2.0, 5.0];
    for (var i = 0; i < mults.length; i++) if (step * mults[i] >= raw - 1e-12) return step * mults[i];
    return step * 10.0;
  }

  /* ===== Điểm phụ thuộc: giao điểm và trung điểm ===== */

  function lineHit(p1, p2, p3, p4) {
    var d1 = vsub(p2, p1), d2 = vsub(p4, p3), den = vcross(d1, d2);
    if (Math.abs(den) <= 1e-9) return null;
    var t = vcross(vsub(p3, p1), d2) / den;
    return [p1[0] + d1[0] * t, p1[1] + d1[1] * t];
  }

  function project(p, a, b) {
    var ab = vsub(b, a), den = vdot(ab, ab);
    if (den <= 1e-12) return a;
    var t = vdot(vsub(p, a), ab) / den;
    return [a[0] + ab[0] * t, a[1] + ab[1] * t];
  }

  function hasPair(group, x, y) {
    for (var i = 0; i < group.length; i++) {
      var p = group[i];
      if (p.length < 2) continue;
      if ((p[0] === x && p[1] === y) || (p[0] === y && p[1] === x)) return true;
    }
    return false;
  }

  /* Ý đồ đọc từ TỌA ĐỘ GỐC: thẳng hàng ở bản gốc là chữ ký của đường chéo thật, không cần parse
     tiếng Việt — vì vậy Pages cũng suy ra được đúng như máy. */
  function derivedPlan(scene) {
    var points = scene.points, back = new Map();
    toList(scene.segments).forEach(function (seg) {
      if (seg.length < 2) return;
      if (!back.has(seg[0])) back.set(seg[0], new Set());
      if (!back.has(seg[1])) back.set(seg[1], new Set());
      back.get(seg[0]).add(seg[1]);
      back.get(seg[1]).add(seg[0]);
    });
    var sag = tol("sag_tol"), out = new Map();
    back.forEach(function (neighbours, mid) {
      if (!points.has(mid) || neighbours.size < 2) return;
      var names = Array.from(neighbours).sort(), lines = [];
      for (var i = 0; i < names.length; i++) {
        for (var j = 0; j < names.length; j++) {
          var a = names[i], b = names[j];
          if (a >= b || a === mid || b === mid) continue;
          var u = points.get(a), v = points.get(b), p = points.get(mid);
          if (!u || !v || vlen(vsub(v, u)) <= 1e-9) continue;
          if (vlen(vsub(project(p, u, v), p)) <= sag * vlen(vsub(v, u))) lines.push([a, b]);
        }
      }
      if (lines.length) out.set(mid, lines);
    });
    return out;
  }

  /* Hai đường chéo cắt nhau -> đặt lại tại giao điểm; chỉ một đường -> chiếu xuống đường đó. */
  function relocateDerived(scene, plan) {
    var points = scene.points, moved = 0;
    if (!plan) return 0;
    plan.forEach(function (lines, mid) {
      if (!points.has(mid)) return;
      var kept = [];
      for (var i = 0; i < lines.length; i++) {
        var a = lines[i][0], b = lines[i][1];
        if (!points.has(a) || !points.has(b) || a === mid || b === mid) continue;
        var u = points.get(a), v = points.get(b);
        if (vlen(vsub(v, u)) <= 1e-9) continue;
        kept.push([u, v]);
      }
      var spot = null;
      if (kept.length >= 2) spot = lineHit(kept[0][0], kept[0][1], kept[1][0], kept[1][1]);
      else if (kept.length === 1) spot = project(points.get(mid), kept[0][0], kept[0][1]);
      else return;
      if (spot === null) return;
      var at = points.get(mid);
      if (Math.max(Math.abs(spot[0] - at[0]), Math.abs(spot[1] - at[1])) <= 1e-12) return;
      points.set(mid, spot);
      moved += 1;
    });
    return moved;
  }

  /* Hai nửa đường chéo bằng nhau quanh E => E là trung điểm thật: suy D đối xứng qua E. */
  function bisectMarks(points, plan, groups) {
    var moved = 0;
    if (!plan) return 0;
    plan.forEach(function (lines, mid) {
      if (!points.has(mid) || lines.length < 2) return;
      var a = lines[0][0], c = lines[0][1], b = lines[1][0], d = lines[1][1];
      if (!points.has(a) || !points.has(b) || !points.has(c) || !points.has(d)) return;
      var first = false, second = false;
      toList(groups).forEach(function (g) {
        if (hasPair(g, a, mid) && hasPair(g, mid, c)) first = true;
        if (hasPair(g, b, mid) && hasPair(g, mid, d)) second = true;
      });
      if (!(first && second)) return;
      var pa = points.get(a), pc = points.get(c), pb = points.get(b);
      var half = [(pa[0] + pc[0]) / 2.0, (pa[1] + pc[1]) / 2.0];
      points.set(d, [2.0 * half[0] - pb[0], 2.0 * half[1] - pb[1]]);
      points.set(mid, half);
      moved += 2;
    });
    return moved;
  }

  function fnReNamedPair() {
    if (Object.prototype.hasOwnProperty.call(fnReCache, "named_pair")) return fnReCache.named_pair;
    var src = fig("named_pair"), built = null;
    try { built = src ? new RegExp(String(src), "g") : null; } catch (e) { built = null; }
    fnReCache.named_pair = built;
    return built;
  }

  /* Tên đoạn thẳng đề NÊU RÕ mà hai đầu đã có trong cảnh: "AC", "BD", "A1B1". */
  function namedPairs(prompt, points) {
    var re = fnReNamedPair();
    if (!re) return [];
    var letter = {};
    points.forEach(function (_p, name) { if (/^[A-Z][0-9]?$/.test(name)) letter[name] = name; });
    var out = [], text = String(prompt == null ? "" : prompt), m;
    re.lastIndex = 0;
    while ((m = re.exec(text)) !== null) {
      if (m.index === re.lastIndex) re.lastIndex += 1;
      var na = letter[m[1]], nb = letter[m[2]];
      if (!na || !nb || na === nb) continue;
      var dup = false;
      for (var i = 0; i < out.length; i++) {
        if ((out[i][0] === na && out[i][1] === nb) || (out[i][0] === nb && out[i][1] === na)) {
          dup = true;
          break;
        }
      }
      if (!dup) out.push([na, nb]);
    }
    return out;
  }

  /* Chỉ vẽ khi hai đầu ĐÃ có toạ độ; đã thông qua điểm trung gian thẳng hàng thì coi như đủ nét. */
  function completeNamedPairs(scene, prompt) {
    var points = scene.points, added = [];
    if (!scene.segments) scene.segments = [];
    var segs = scene.segments, sag = tol("sag_tol");
    namedPairs(prompt, points).forEach(function (pr) {
      var a = pr[0], b = pr[1];
      var lo = a < b ? a : b, hi = a < b ? b : a;
      var direct = segs.some(function (s) {
        if (s.length < 2) return false;
        var x = s[0] < s[1] ? s[0] : s[1], y = s[0] < s[1] ? s[1] : s[0];
        return x === lo && y === hi;
      });
      if (direct) return;
      var hops = {};
      segs.forEach(function (s) {
        if (s.length < 2) return;
        if (s[1] === a) hops[s[0]] = true;
        if (s[0] === a) hops[s[1]] = true;
      });
      var joined = false, pa = points.get(a), pb = points.get(b);
      Object.keys(hops).some(function (x) {
        if (x === b || !points.has(x)) return false;
        var reach = {};
        segs.forEach(function (s) {
          if (s.length < 2) return;
          if (s[0] === x) reach[s[1]] = true;
          if (s[1] === x) reach[s[0]] = true;
        });
        if (!reach[b]) return false;
        if (vlen(vsub(project(points.get(x), pa, pb), points.get(x))) > sag * vlen(vsub(pb, pa))) {
          return false;
        }
        joined = true;
        return true;
      });
      if (joined) return;
      segs.push([a, b]);
      added.push([a, b]);
    });
    return added;
  }

  /* Vạch chia + chữ số trên một trục; trục nằm ngoài khung thì không vẽ gì. */
  function ticksSvg(meta, toPx, horizontal) {
    var span = horizontal ? meta.span_x : meta.span_y;
    var base = horizontal ? meta.min_x : meta.min_y;
    var low = base, high = base + span;
    var ox = meta.origin[0], oy = meta.origin[1];
    if (low > 0.0 || high < 0.0) return "";
    var step = fnTickStep(span);
    var STROKE = String(fig("stroke")), INK = String(fig("ink"));
    var parts = ['<g stroke="' + STROKE + '" stroke-width="1.1" fill="none">'];
    var texts = [];
    var start = Math.ceil(low / step - 1e-9) * step, k = 0;
    while (start + k * step <= high + 1e-9) {
      var value = roundTo(start + k * step, 6);
      k += 1;
      if (Math.abs(value) <= 1e-9) continue;
      if (horizontal) {
        var px = toPx(value, 0.0);
        parts.push('<line x1="' + fmt(px[0]) + '" y1="' + fmt(px[1] - 4) + '" x2="' +
                   fmt(px[0]) + '" y2="' + fmt(px[1] + 4) + '"/>');
        if (px[0] > toPx(high, 0.0)[0] - 20.0) { if (k > 400) break; continue; }   // sát mũi tên: đè chữ "x"
        texts.push('<text x="' + fmt(px[0]) + '" y="' + fmt(oy + 16) +
                   '" font-family="Arial, sans-serif" font-size="11" text-anchor="middle" fill="' +
                   INK + '">' + fmt(value) + '</text>');
      } else {
        var py = toPx(0.0, value);
        parts.push('<line x1="' + fmt(py[0] - 4) + '" y1="' + fmt(py[1]) + '" x2="' +
                   fmt(py[0] + 4) + '" y2="' + fmt(py[1]) + '"/>');
        if (py[1] < toPx(0.0, high)[1] + 16.0) { if (k > 400) break; continue; }   // sát mũi tên: đè chữ "y"
        texts.push('<text x="' + fmt(ox - 7) + '" y="' + fmt(py[1] + 4) +
                   '" font-family="Arial, sans-serif" font-size="11" text-anchor="end" fill="' +
                   INK + '">' + fmt(value) + '</text>');
      }
      if (k > 400) break;
    }
    parts.push("</g>");
    return parts.join("") + texts.join("");
  }

  /* ===== Bộ dựng của tab "Vẽ hình" (yêu cầu 23-12) =====
     Bản JS của `figure_gen.sanitize_scene`, `_named_points`, `fixed_scene`, `draw`. Luật dựng hình
     quen nằm ở thư viện riêng `static/js/figure_rules.js` (`window.FigureRules`, `window.FigureMore`,
     sinh từ `services/figure_rules.py` + `services/figure_more.py`). Phần cần AI thì gọi về MÁY qua cầu nối (`/api/draw` → đường hầm →
     `figure_gen.draw` của Python), nên hình lạ trên Pages cũng do đúng bộ AI của máy dựng. */
  var DRAW_FALLBACK = {
    trong: "Em ghi đề hình cần vẽ trước nhé.",
    bieu_do: "Chưa đọc được số liệu của biểu đồ. Em ghi tên kèm số, ví dụ: Biểu đồ cột: Toán 12, Văn 8, Anh 10; Biểu đồ quạt tròn: Giỏi 20%, Khá 45%, Trung bình 35% (cột, cột kép, đoạn thẳng, quạt tròn, tranh đều vẽ được).",
    do_thi_khong_doc_duoc: "Chưa đọc được công thức hàm số. Em ghi công thức có số cụ thể (không còn tham số m, a, b), ví dụ y = 2x − 1, y = (2x + 1)/(x − 1), y = sin x (nhiều hàm cách nhau dấu chấm phẩy).",
    ai_tat: "Giáo viên AI chưa sẵn sàng để dựng hình (máy chủ AI đang tắt hoặc bận). Em thử lại sau ít phút nhé.",
    canh_hong: "Giáo viên chưa dựng được hình đúng đề bài này. Em ghi rõ hơn: tên các điểm, độ dài, góc vuông, song song… rồi bấm vẽ lại nhé."
  };

  function drawMessage(reason) {
    var msgs = fig("draw_messages") || {};
    return String(msgs[reason] || DRAW_FALLBACK[reason] || msgs.canh_hong || DRAW_FALLBACK.canh_hong);
  }

  /** Gỡ khai báo tự mâu thuẫn của model — `figure_gen.sanitize_scene`. */
  function sanitizeScene(scene, prompt) {
    if (!scene) return scene;
    var fixed = {};
    Object.keys(scene).forEach(function (k) { fixed[k] = scene[k]; });
    function shares(group) {
      for (var i = 0; i < group.length; i++) {
        for (var j = i + 1; j < group.length; j++) {
          var a = [group[i][0], group[i][1]], b = [group[j][0], group[j][1]];
          if (a.some(function (n) { return b.indexOf(n) >= 0; })) return true;
        }
      }
      return false;
    }
    fixed.parallel = toList(scene.parallel).filter(function (g) { return !shares(g); });
    fixed.equal = toList(scene.equal).filter(function (g) {
      var keys = [];
      g.forEach(function (p) {
        var k = [p[0], p[1]].sort().join("\u0000");
        if (p[0] === p[1]) k = p[0];
        if (keys.indexOf(k) < 0) keys.push(k);
      });
      return keys.length === g.length;
    });
    fixed.right_angles = toList(scene.right_angles).filter(function (t) {
      return t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2];
    });
    var low = String(prompt == null ? "" : prompt).toLowerCase();
    if (scene.axes !== null && scene.axes !== undefined && !truthy(scene.curves) &&
        figureKind(prompt) !== fig("need_axes") &&
        !/tr\u1ee5c|to\u1ea1 \u0111\u1ed9|t\u1ecda \u0111\u1ed9|oxy/.test(low)) {
      fixed.axes = null;
    }
    return fixed;
  }

  var POINT_TOKEN = "(?<![A-Za-z\\u00C0-\\u1EFF])([A-Z]{1,5})(?:'+)?(?![a-z\\u00C0-\\u1EFF])";

  /** Chữ cái tên điểm nhắc trong đề — `figure_gen._named_points`. */
  function namedPoints(text) {
    var clean = String(text == null ? "" : text).replace(/\\[()\[\]]|\$/g, " ")
      .replace(/(k\u00ednh )R\b/g, "$1 ")
      .replace(/\bS\s*_?\s*[{(]?\s*(?=[A-Z]{3,4}\b)|;\s*R(?=\s*\))|\b(?:CMR|SGK|SBT|THCS|THPT|VD|GTLN|GTNN|VTCB)\b/g, " ");
    var re = new RegExp(String(fig("point_token") || POINT_TOKEN), "g"), m, out = {};
    while ((m = re.exec(clean)) !== null) {
      m[1].split("").forEach(function (ch) { out[ch] = 1; });
    }
    return Object.keys(out);
  }

  function moreWants(text) {
    try { return Boolean(window.FigureMore && window.FigureMore.wants(text)); } catch (e) { return false; }
  }

  /** Đề -> cảnh TẤT ĐỊNH đã qua cổng, hoặc null — `figure_gen.fixed_scene`. */
  function fixedScene(prompt) {
    var text = String(prompt == null ? "" : prompt).trim();
    if (text && window.FigureRules && window.FigureRules.lowerCaps) text = window.FigureRules.lowerCaps(text);
    if (!text) return null;
    var kind = figureKind(text);
    var D = window.FigureDiagram, special = D ? D.kind(text) : "";
    if (special) { try { return D.build(text); } catch (e) { return null; } }
    if (D && kind !== "bieu_do" && D.refuse(text)) return null;    // số liệu tự mâu thuẫn: báo, không vẽ
    if (kind === "bieu_do") {
      try { return window.FigureChart ? window.FigureChart.build(text) : null; } catch (e) { return null; }
    }
    if (kind === fig("need_axes") || hasGraph(text) || moreWants(text)) {
      var g = graphScene(text);
      if (g !== null) {
        var okg = validateScene(g, kind === fig("need_axes") ? text : "");
        if (okg[0] !== null) return okg[0];
      }
      if (kind === fig("need_axes")) return null;
    }
    if (window.FigureMore && window.FigureMore.unreadable(text)) return null;
    if (!window.FigureRules || typeof window.FigureRules.build !== "function") return null;
    var ruled = null;
    try { ruled = window.FigureRules.build(text); } catch (e) { return null; }
    if (ruled === null) return null;
    var built = ruled.points, al = ruled.aliases || {};
    var firsts = {};                       // tên "A'", "B1" tính theo chữ cái, như bản Python
    built.forEach(function (_p, n) { firsts[n.charAt(0)] = 1; });
    if (namedPoints(text).some(function (n) { return !has(firsts, n) && !has(al, n); })) return null;
    var ok = validateScene(ruled, text)[0];
    if (ok !== null && ruled.note) ok.note = ruled.note;   // "E trùng B": vẽ, kèm lời nhắc
    return ok;
  }

  /** Lệnh dựng hình dạng GeoGebra — `figure_gen._commands`. */
  function commands(scene) {
    var out = [], hidden = toList(scene.hidden);
    function seen(n) { return hidden.indexOf(n) < 0; }
    scene.points.forEach(function (p, name) { if (seen(name)) out.push(name + " = (" + fmt(p[0]) + ", " + fmt(p[1]) + ")"); });
    toList(scene.segments).forEach(function (sg) { if (seen(sg[0]) && seen(sg[1])) out.push("Segment(" + sg[0] + ", " + sg[1] + ")"); });
    toList(scene.circles).forEach(function (c) { out.push("Circle(" + c.center + ", " + fmt(c.r) + ")"); });
    toList(scene.polygons).forEach(function (poly) { out.push("Polygon(" + poly.join(", ") + ")"); });
    return out;
  }

  function drawOk(scene, source) {
    var out = {ok: true, figure: dataUri(renderScene(scene)), source: source,
               commands: scene.points && scene.points.size ? commands(scene) : []};
    if (scene.note) out.note = scene.note;
    return out;
  }
  function has(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }
  function drawFail(reason, detail) {
    var out = {ok: false, reason: reason, message: drawMessage(reason)};
    if (detail) out.detail = detail;
    return out;
  }

  /**
   * Tab "Vẽ hình" trên Pages — `figure_gen.draw`: đề rỗng/biểu đồ báo ngay; đồ thị từ công thức và
   * hình quen dựng NGAY trong trình duyệt; còn lại gửi về máy (`/api/draw`) để Python + AI của máy
   * dựng. `done(result)` nhận đúng khuôn kết quả của route `/hoc-tap-ca-nhan/ve-hinh`.
   */
  function draw(prompt, grade, done) {
    var text = String(prompt == null ? "" : prompt).trim();
    if (!text) { done(drawFail("trong")); return; }
    /* figure_rules.js nạp không chặn trang: em bấm vẽ trước khi nó tới thì đợi, đừng rơi sang bộ AI. */
    if (!window.FigureRules && /^(loading|interactive)$/.test(document.readyState || "")) {
      window.addEventListener("load", function () { draw(prompt, grade, done); }, { once: true });
      return;
    }
    var kind = figureKind(text);
    var fixed = null;
    try { fixed = fixedScene(text); } catch (e) { fixed = null; }
    var refuse = fixed === null && window.FigureDiagram ? window.FigureDiagram.refuse(text) : "";
    if (refuse && !(base() && window.FigureTable && window.FigureTable.askAi(text))) { done({ok: false, reason: "de_chua_ro", message: refuse}); return; }
    if (kind === "bieu_do" && fixed === null) { done(drawFail("bieu_do")); return; }
    if (fixed !== null) {
      try { done(drawOk(fixed, fixed.chart ? "so_lieu" : truthy(fixed.curves) ? "cong_thuc" : "quy_tac")); return; }
      catch (e) { /* dựng SVG hỏng: rơi xuống như máy */ }
    }
    if (kind === fig("need_axes")) { done(drawFail("do_thi_khong_doc_duoc")); return; }
    if (!base()) { done(drawFail("ai_tat")); return; }
    fetch(base() + "/api/draw", {
      method: "POST",
      headers: Object.assign({"Content-Type": "application/json"}, authHeader()),
      body: JSON.stringify({text: text, grade: grade || null})
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        return {status: res.status, body: body || {}};
      });
    }).then(function (r) {
      var body = r.body;
      if (body && typeof body.ok === "boolean" && (body.figure || body.reason)) { done(body); return; }
      /* Lời của cầu nối (chưa đăng nhập, máy đang tắt, hỏi nhanh quá): giữ chữ của Worker. */
      var out = drawFail(r.status === 503 ? "ai_tat" : "canh_hong");
      if (body && body.detail) out.message = String(body.detail);
      if (body && body.error === "login_required") out.reason = "login_required";
      done(out);
    }).catch(function () { done(drawFail("ai_tat")); });
  }

  var EXAMPLE = /^[^\wÀ-ỹ\n]*Ví dụ[^:\n]{0,40}:[^\wÀ-ỹ\n]*\n?[^\wÀ-ỹ\n]*(\S[^\n]*(?:\n+[ \t]*(?:Gọi|Kẻ|Vẽ|Biết|Cho)[ \t][^\n]*){0,3})/m;

  /** Đề của "Ví dụ: Cho tam giác ABC…" trong lời giảng — bản JS của `figure_gen.example_given`. */
  function exampleGiven(text, scene, prompt) {
    if (scene === null || namedPoints(prompt).length) return "";
    var found = String(text == null ? "" : text).match(EXAMPLE);
    var given = found ? found[1].replace(/[$*]/g, "").trim() : "";
    return namedPoints(given).filter(function (n) { return scene.points && scene.points.has(n); }).length >= 3 ? given : "";
  }

  /** Câu trả lời -> (chữ hiển thị, cảnh ĐÃ QUA CỔNG); đúng thứ tự `figure_gen.scene_from_message`. */
  function sceneFromMessage(text, prompt, want) {
    var got = sceneFromAnswer(text);
    prompt = exampleGiven(got.clean, got.scene, prompt) || prompt;
    var kind = figureKind(prompt);
    if (got.scene !== null || want || kind === fig("need_axes") || window.FigureTable && window.FigureTable.wants(prompt)) {
      var fixed = fixedScene(prompt);
      if (fixed !== null && (fixed.chart || !(got.scene && got.scene.chart))) return {clean: got.clean, scene: fixed};
    }
    if (got.scene !== null && got.scene.chart) return {clean: got.clean, scene: got.scene};
    if (got.scene === null && window.FigureTable && window.FigureTable.wants(prompt)) {
      var typed = window.FigureTable.rowsIn(got.clean);       // AI quên khối mà kẻ bảng bằng chữ
      if (typed !== null) return {clean: got.clean, scene: typed};
    }
    if (kind === fig("need_axes")) {
      var block = graphScene(text);
      if (block !== null) {
        var okg = validateScene(block, prompt);
        if (okg[0] !== null) return {clean: got.clean, scene: okg[0]};
      }
    }
    if (got.scene === null) return {clean: got.clean, scene: null};
    var ok = validateScene(sanitizeScene(got.scene, prompt), prompt);
    return {clean: got.clean, scene: ok[0]};
  }


  /* Khoá lời dẫn cho lượt xin vẽ: lấy từ `draw_law.action` (nguyên văn
     `personal_chat.ACTION_DRAW`) nên JS không chép tay chữ "ve_hinh". */
  function drawAction() {
    var raw = prompts && prompts.draw_law;
    return String((raw && raw.action) || ("ve_hinh"));
  }

  var drawReCache = {};
  function drawRe(key) {
    var raw = prompts && prompts.draw_law, src = raw && raw[key];
    if (!src) return null;
    if (Object.prototype.hasOwnProperty.call(drawReCache, key)) return drawReCache[key];
    var built = null;
    try { built = new RegExp(String(src)); } catch (e) { built = null; }   // máy cổ không có lookbehind
    drawReCache[key] = built;
    return built;
  }

  /** Lượt hỏi có phải xin VẼ HÌNH không — cùng hai mẫu regex với `personal_chat.wants_figure`. */
  function wantsFigure(text) {
    var folded = fold(text), raw = prompts && prompts.draw_law;
    if (raw && raw.yes) {
      var given = String(text == null ? "" : text).normalize("NFC"), rule;
      try {
        rule = drawReCache.dau || (drawReCache.dau = {
          yes: new RegExp(raw.yes, "iu"), no: new RegExp(raw.no, "iu"), fold: new RegExp(raw.fold),
          work: (raw.new_work || []).map(function (src) { return new RegExp(src); })
        });
      } catch (e) { rule = null; }
      if (rule) {
        if (rule.no.test(given) || rule.work.some(function (re) { return re.test(folded); })) return false;
        if (rule.yes.test(given)) return true;
        if (/[\u00e0-\u00f6\u00f8-\u01b0\u1ea0-\u1ef9]/i.test(given)) return false;
        var plain = drawRe("ask");
        return Boolean((plain && plain.test(folded)) || rule.fold.test(folded));
      }
    }
    var ask = drawRe("ask"), noun = drawRe("noun");
    return Boolean((ask && ask.test(folded)) || (noun && noun.test(folded)));
  }

  window.DemoAI = {
    online: function () { return Boolean(base()); },
    /* Trang web tĩnh chỉ đi được luồng hỏi đáp tự do; các ô cần dữ liệu trong cơ sở dữ liệu
       (gợi ý kí hiệu, sinh đề) vẫn do window.DEMO_AI_MESSAGE chặn, nói thật hơn là trả lời lệch. */
    ask: ask,
    /* Đọc tệp đính kèm qua cầu nối (Worker → máy của hệ thống). Trang tĩnh không có Flask nên đây
       là lối DUY NHẤT đưa được ảnh bài tập vào lời dẫn của model. */
    attach: attach,
    reset: reset,
    restore: restore,
    splitSteps: splitSteps,
    stepQuestion: stepQuestion,
    /* MỘT lượt trả về của gia sư -> (chữ hiển thị, ảnh SVG dựng tại trình bày). Trang tĩnh
       không có Flask nên không nhận được `figure` từ server: phải tự đọc khối ```hinh``` và
       tự dựng, nếu không học sinh thấy JSON thay vì hình. */
    figureFromAnswer: figureFromAnswer,
    /* Tab "Vẽ hình" trên Pages: cùng thứ tự và cùng kết quả với route `/ve-hinh` của máy. */
    draw: draw,
    /* Nhận lời xin vẽ theo đúng hai mẫu regex của `personal_chat.wants_figure` (đọc từ
       `draw_law`), để lượt đó dùng lời dẫn `system_step[ve_hinh]` như bản máy. */
    wantsFigure: wantsFigure,
    drawAction: drawAction,
    /* `loadPrompts` đóng kín trong tệp này; ai cần luật vẽ trước khi hỏi thì chờ qua đây. */
    prompts: function (done) { loadPrompts(done); },
    /* Chỉ cho tests/test_figure_parity.py so từng byte với bản Python. */
    figureInternals: {fold: fold, parseScene: parseScene, validateScene: validateScene,
                      renderScene: renderScene, figureKind: figureKind,
                      repairScene: repairScene, dataUri: dataUri,
                      sceneFromAnswer: sceneFromAnswer,
                      sceneFromMessage: sceneFromMessage, graphScene: graphScene,
                      hasGraph: hasGraph, derivedPlan: derivedPlan,
                      namedPairs: namedPairs, completeNamedPairs: completeNamedPairs,
                      fnParse: fnParse, fnExpressions: fnExpressions,
                      sanitizeScene: sanitizeScene, namedPoints: namedPoints,
                      fixedScene: fixedScene, commands: commands, drawOk: drawOk}
  };
})();
