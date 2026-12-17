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
      var messages = [{ role: "system", content: system }];
      messages = messages.concat(history.slice(-capCount).map(function (item) {
        return { role: item.role, content: clip(item.content, capChars) };
      }));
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
        var buffer = "";
        function pump() {
          return reader.read().then(function (step) {
            if (step.done) {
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
              if (chunk.done) break;
            }
            return pump();
          });
        }
        return pump();
      }).catch(function () { onError("network"); });
    });
  }

  function reset() { history = []; }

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
        math: new RegExp(raw.math_span)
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
    text.split(/\r?\n/).forEach(function (line) {
      var ln = line.trim();
      if (ln) lines.push(ln);
    });
    var found = [];
    lines.forEach(function (ln) {
      var m = ln.match(L.mark);
      if (!m) return;
      var body = String(m[2] || "").trim();
      if (body.length < L.minChars) return;
      if (isInviteLine(L, ln)) return;
      found.push([titleWord(m[1]), body]);
    });
    // Lối dự phòng: model viết trần không đánh số thì lấy dòng mang bằng chứng Toán (số, dấu so
    // sánh, \frac) — cùng điều kiện với nhánh `if len(found) < MIN_STEPS` bên Python.
    if (found.length < L.minSteps) {
      found = [];
      lines.forEach(function (ln) {
        if (ln.length >= L.minChars && L.evidence.test(ln) && !isInviteLine(L, ln)) {
          found.push(["", ln]);
        }
      });
    }
    found = found.slice(0, L.maxSteps);
    if (found.length < L.minSteps) return [];
    var ly = 0, bai = 0;
    found.forEach(function (item) {
      if (item[0] === L.ly) ly++;
      if (item[0] === L.bai) bai++;
    });
    var kind = ly > bai ? L.ly : L.bai;          // hoà hoặc không có nhãn nào -> "Bước"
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

  window.DemoAI = {
    online: function () { return Boolean(base()); },
    /* Trang web tĩnh chỉ đi được luồng hỏi đáp tự do; các ô cần dữ liệu trong cơ sở dữ liệu
       (gợi ý kí hiệu, sinh đề) vẫn do window.DEMO_AI_MESSAGE chặn, nói thật hơn là trả lời lệch. */
    ask: ask,
    /* Đọc tệp đính kèm qua cầu nối (Worker → máy của hệ thống). Trang tĩnh không có Flask nên đây
       là lối DUY NHẤT đưa được ảnh bài tập vào lời dẫn của model. */
    attach: attach,
    reset: reset,
    splitSteps: splitSteps,
    stepQuestion: stepQuestion
  };
})();
