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
  var prompts = null, promptsFailed = false;
  var history = [];

  function clip(text, cap) {
    var t = String(text || "");
    return t.length > cap ? t.slice(0, cap) : t;
  }

  function base() {
    return (window.DEMO_AI_PROXY_URL || "").replace(/\/+$/, "");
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

  function ask(question, onDelta, onDone, onError) {
    if (!base()) { onError("offline"); return; }
    loadPrompts(function (p) {
      if (!p) { onError("no_prompt_file"); return; }
      var capCount = parseInt(p.max_history, 10) || MAX_HISTORY;
      var capChars = parseInt(p.max_history_chars, 10) || MAX_HISTORY_CHARS;
      var capAsk = parseInt(p.max_question, 10) || 600;
      var messages = [{ role: "system", content: p.system_tutor }];
      messages = messages.concat(history.slice(-capCount).map(function (item) {
        return { role: item.role, content: clip(item.content, capChars) };
      }));
      messages.push({ role: "user", content: String(question || "").slice(0, capAsk) });
      var text = "";
      fetch(base() + "/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: messages, stream: true })
      }).then(function (resp) {
        if (!resp.ok) {
          return resp.json().catch(function () { return {}; }).then(function (data) {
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

  window.DemoAI = {
    online: function () { return Boolean(base()); },
    /* Trang web tĩnh chỉ đi được luồng hỏi đáp tự do; các ô cần dữ liệu trong cơ sở dữ liệu
       (gợi ý kí hiệu, sinh đề) vẫn do window.DEMO_AI_MESSAGE chặn, nói thật hơn là trả lời lệch. */
    ask: ask,
    reset: reset
  };
})();
