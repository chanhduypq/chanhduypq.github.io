/* Chữ của model hiện dần như ChatGPT — một client dùng chung cho mọi chức năng.
   ==========================================================================
   Vì sao có tệp này: mỗi module tự fetch rồi `innerHTML = trả_lời` một lần, nên người dùng ngồi
   nhìn nút quay 20–60 giây thay vì thấy máy viết từng chữ. Gom về một chỗ để luật hiển thị
   (nhịp vẽ, markdown giữa dòng, huỷ khi mảnh trang bị thay) chỉ viết một lần, hỏng thì sửa một chỗ.

   Hai đường truyền, một khuôn gọi:
     - Ứng dụng trên máy: POST JSON tới route Flask, server trả SSE khung JSON
       (`services/ai_stream.py`): `{"delta":...}` rồi `{"done":true,...}`.
     - Bản Pages (trang tĩnh, không có Flask): POST `{messages, stream:true}` tới cầu nối
       `workers/ai-proxy/worker.js`, cầu nối trả NDJSON của Ollama (`{"message":{"content":...}}`).
       Chỉ luồng nào đưa trước `messages` mới đi được đường này; luồng nào cần dữ liệu trong
       database thì bản Pages vẫn do `AIWait.demoText()` chặn.

   Sao không dùng `EventSource` (như `startSSE` trong common.js)? Vì EventSource chỉ gọi được GET
   và không tự đặt `Content-Type: application/json`, còn các cổng này là POST; fetch +
   ReadableStream đọc được cả SSE lẫn NDJSON nên một hàm chạy cho hai đường. */
(function (global) {
  'use strict';

  /* Nhịp vẽ chữ. Model trả mẩu nhỏ liên tục (vài chục gi/giây), mà mỗi lần vẽ lại chạy renderMd +
     KaTeX trên cả đoạn chữ, nên vẽ hết mẩu là nghẹt thread chính — máy yếu chữ nhảy từng giây.
     60ms = mắt thấy liền mạch, mỗi giây chỉ ~16 lần render. */
  var TICK_MS = 60;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function paint(target, text, raw, done) {
    if (!target) return;
    /* `raw` là hàm (`opts.paint`): nhịp vẽ vẫn ở đây, để không có hai bên cùng ghi một ô chữ rồi đè nhau. */
    if (typeof raw === 'function') { raw(target, text, !!done); return; }
    if (raw || typeof global.renderMd !== 'function') {
      if (target.textContent !== text) target.textContent = text;
      return;
    }
    /* renderMd tự escape chữ. Đang viết dở thì bỏ công thức chưa đóng ở cuối, và chỉ vẽ phần mới: xem static/js/steady.js. */
    var S = global.Steady, html = global.renderMd(S && S.whole && !done ? S.whole(text) : text);
    if (!S || !S.morph || !target.cloneNode) { target.innerHTML = html; return; }
    var next = target.cloneNode(false);
    next.innerHTML = html;
    S.morph(target, next);
  }

  /* Bộ đệm chữ + lịch vẽ. `finish()` bắt buộc chạy lúc hết để phần chữ dồn trong TICK cuối
     không mất — thiếu nó câu trả lời cụt đúng đoạn cuối. */
  function makeTyper(target, raw) {
    var buf = '', dirty = false, timer = null;
    function flush(done) {
      timer = null;
      if (!dirty && !(done === true && buf)) return;
      dirty = false;
      paint(target, buf, raw, done === true);
    }
    return {
      push: function (piece) {
        buf += piece;
        dirty = true;
        if (!timer) timer = global.setTimeout(function () { flush(); }, TICK_MS);
      },
      finish: function () {
        if (timer) { global.clearTimeout(timer); timer = null; }
        flush(true);
      },
      text: function () { return buf; }
    };
  }

  /* Tách stream thành từng mẩu JSON. SSE là "data: {...}" cách nhau bởi dòng trống; NDJSON của
     Ollama là một JSON mỗi dòng. Cùng một máy tách: đọc tới "\n", dòng nào bỏ được thì bỏ. */
  function splitLines(buffer, onLine) {
    var at;
    while ((at = buffer.indexOf('\n')) >= 0) {
      var line = buffer.slice(0, at).replace(/\r$/, '');
      buffer = buffer.slice(at + 1);
      if (line.trim()) onLine(line);
    }
    return buffer;
  }

  function pieceOf(payload, sse) {
    if (!payload) return '';
    if (sse) return typeof payload.delta === 'string' ? payload.delta : '';
    return ((payload.message || {}).content) || '';
  }

  function run(opts) {
    opts = opts || {};
    var target = opts.target || null;
    /* `paint(target, text, done)`: chức năng tự dựng chữ theo kiểu của mình, vẫn theo nhịp vẽ của tệp này. */
    var typer = makeTyper(target, typeof opts.paint === 'function' ? opts.paint : opts.raw);
    var controller = (typeof global.AbortController === 'function') ? new global.AbortController() : null;
    var settled = false;
    var meta = null;
    var errored = null;

    if (opts.wait !== false && global.AIWait && !target) global.AIWait.show();

    function call(name, a, b) {
      if (typeof opts[name] === 'function') opts[name](a, b);
    }

    function stopWait() {
      /* Lớp phủ chỉ dùng khi chưa có chỗ để in chữ; có `target` thì người dùng đã thấy máy viết. */
      if (opts.wait !== false && global.AIWait && !target) global.AIWait.hide();
    }

    function settle() {
      if (settled) return;
      settled = true;
      typer.finish();
      stopWait();
      if (errored) { call('onError', errored, typer.text()); return; }
      var full = (meta && (meta.text || meta.reply)) || typer.text();
      /* `failed` là chữ server nói model đứt giữa câu. Còn chữ (hoặc phần dự phòng module đặt vào
         `reply`) thì coi như trả lời xong; hết hẳn mới là lỗi — đừng báo lỗi một nửa câu đọc được.
         Báo lỗi bằng `call('onError')` TRỰC TIẾP: `fail()` mà gọi lại đây thì đụng `settled` đã bật,
         settle quay về ngay và người dùng chẳng bao giờ thấy lời lỗi. */
      if (meta && meta.failed && !String(full || '').trim()) {
        /* Hết lượt dùng thử thì KHÔNG chỉ báo lỗi: mở luôn hộp đăng nhập mà
           `templates/base/auth_modal.html` đã dựng, để học sinh đăng ký xong dùng tiếp tại chỗ. */
        if (meta.error === 'login_required' && meta.redirect && typeof global.authModalOpen === 'function') {
          global.authModalOpen(meta.redirect, 'Đăng nhập');
        }
        call('onError', errorText(meta.message), full);
        return;
      }
      call('onDone', full, meta || {});
    }

    function errorText(message) {
      return message || (global.AIWait ? global.AIWait.OFFLINE_TEXT : 'Máy trả lời đang nghỉ.');
    }

    function fail(message) {
      errored = errorText(message);
      settle();
    }

    function handleLine(line, sse) {
      var payload;
      try {
        payload = JSON.parse(sse ? line.slice(5).trim() : line);
      } catch (err) {
        /* Không phải khung JSON (chữ trần của khuôn SSE cũ, "[DONE]", dòng trắng): bỏ qua chứ không
           phá chữ đang hiện — khung của tệp này luôn là JSON nên một dòng hỏng không có nghĩa là
           lượt gọi hỏng. */
        return;
      }
      var piece = pieceOf(payload, sse);
      if (piece) {
        typer.push(piece);
        call('onDelta', typer.text(), piece);
      }
      if (sse && payload.done) { meta = payload; settle(); return; }
      if (!sse && payload.done) meta = {};
    }

    function consume(reader, sse) {
      var decoder = new global.TextDecoder('utf-8');
      var buffer = '';
      function pump() {
        return reader.read().then(function (step) {
          if (step.done) { settle(); return; }
          buffer += decoder.decode(step.value, { stream: true });
          buffer = splitLines(buffer, function (line) { handleLine(line, sse); });
          return pump();
        });
      }
      return pump();
    }

    var demo = String(global.DEMO_AI_PROXY_URL || '').replace(/\/+$/, '');
    var useBridge = Boolean(demo && opts.messages && opts.messages.length);
    var init;
    /* `global.fetch` chứ không gọi trần: trong trình duyệt thì hai cái là một, còn tests
       (tests/test_ai_stream.py) chạy tệp này trong node với DOM giả thì fetch giả phải cắm được
       vào — gọi trần là node lấy fetch THẬT của mình, mọi ca đều sai mà không ai biết. */
    if (useBridge) {
      /* Điều luật 14-12 bản trang tĩnh: Worker chặn `/api/chat` khi không có phiên demo, nên phải
         gửi kèm token mà `static/js/auth_modal.js` giữ trong `localStorage`. Đọc lúc gửi chứ không
         đọc lúc nạp: thứ tự hai tệp script không ai bảo đảm. */
      var demoHeaders = { 'Content-Type': 'application/json' };
      var session = global.authStatic && global.authStatic.read ? global.authStatic.read() : null;
      if (session && session.token) demoHeaders.Authorization = 'Bearer ' + session.token;
      init = global.fetch(demo + '/api/chat', {
        method: 'POST',
        headers: demoHeaders,
        body: JSON.stringify({ messages: opts.messages, stream: true }),
        signal: controller ? controller.signal : undefined
      });
    } else {
      init = global.fetch(opts.url, {
        method: opts.method || 'POST',
        /* `credentials` để nguyên khi module không nói gì (mặc định trình duyệt là same-origin, đủ
           cho cookie phiên), nhưng trang nào quen gửi tường minh thì khỏi phải tự viết fetch. */
        credentials: opts.credentials,
        /* `Content-Type` + `X-Requested-With` cố định (server phân biệt gọi thật với dán URL),
           còn token CSRF thì mỗi trang một kiểu ô ẩn nên để module truyền vào — thiếu thì route
           `_guard()` trả "Mã xác nhận form không hợp lệ" và người dùng chẳng hiểu sao. */
        headers: Object.assign(
          { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          opts.headers || {}),
        body: JSON.stringify(opts.body || {}),
        signal: controller ? controller.signal : undefined
      });
    }

    init.then(function (resp) {
      if (!resp.ok) {
        return resp.json().catch(function () { return {}; }).then(function (data) {
          /* 401 của cả hai nửa cổng: HTTP (cầu nối Pages chặn khách chưa đăng nhập) lẫn mẩu tin
             cuối luồng (`settle` xử ở trên). Không mở popup ở đây thì học sinh chỉ thấy chữ lỗi. */
          if (data && data.error === 'login_required' && data.redirect &&
              typeof global.authModalOpen === 'function') {
            global.authModalOpen(data.redirect, 'Đăng nhập');
          }
          fail(data.message || data.detail || data.error || (resp.status >= 500
            ? 'Máy chủ của hệ thống đang khởi động lại hoặc mất kết nối. Bạn chờ khoảng một phút rồi gửi lại nhé.'
            : 'Máy trả lời lỗi (' + resp.status + ').'));
          return null;
        });
      }
      if (!resp.body) {
        /* Trình duyệt cũ không có ReadableStream: đọc một khối rồi in một lần — mất hiệu ứng
           nhưng còn trả lời, hơn là báo lỗi cho người dùng không có lỗi gì. */
        return resp.text().then(function (body) {
          var sse = body.indexOf('data:') === 0;
          splitLines(body + '\n', function (line) { handleLine(line, sse); });
          settle();
        });
      }
      return consume(resp.body.getReader(), !useBridge);
    }).catch(function (err) {
      if (err && err.name === 'AbortError') { settled = true; stopWait(); detach(); return; }
      fail();
    });

    /* Mảnh AJAX thay nội dung trang (static/js/ajax.js phát `ajax:swapped`, nổi lên document):
       node đích có thể vừa bị xoá. Huỷ lượt gọi để model ngừng đốt GPU cho một câu không ai xem,
       và để chữ không tự hiện lại trên trang mới. */
    function onSwap(ev) {
      if (target && ev && ev.target && ev.target.contains && ev.target.contains(target)) abort();
    }
    function detach() {
      global.document.removeEventListener('ajax:swapped', onSwap);
    }
    function abort() {
      settled = true;
      if (controller) { try { controller.abort(); } catch (err) {} }
      stopWait();
      /* Huỷ thì `settle()` không chạy nữa (stream bị cắt ngay trước khi kịp hết), nên listener phải
         bị gỡ ở ĐÂY — nếu không mỗi lần đổi trang rò một listener treo trên document. */
      detach();
    }
    global.document.addEventListener('ajax:swapped', onSwap);
    var once = settle;
    settle = function () {
      detach();
      once();
    };

    return { abort: abort };
  }

  /* Lời dẫn hệ thống cho BẢN PAGES: bộ xuất trang chép nguyên chữ đang chạy trong Python ra
     `/ai-prompts.json` (xem `tools/export_static_site.py:export_ai_prompts`). Trang tĩnh không có
     máy chủ để dựng lời dẫn, mà viết lại lời dẫn bằng JS thì hai bản lệch nhau ngay lần sửa luật
     trình bày sách giáo khoa đầu tiên — học sinh trên web nhận câu trả lời sai khuôn không trang nào
     báo. Đọc một lần, nhớ cả tệp, lỗi thì trả null để module tự rơi về chữ demo. */
  var PROMPT_FILE = '/ai-prompts.json';
  var promptCache = null, promptFailed = false;

  function loadPrompts(done) {
    if (promptCache) return done(promptCache);
    if (promptFailed) return done(null);
    var finish = function (data) {
      if (data && typeof data === 'object') { promptCache = data; done(data); }
      else { promptFailed = true; done(null); }
    };
    try {
      global.fetch(PROMPT_FILE).then(function (resp) {
        return resp && resp.ok ? resp.json() : null;
      }).then(finish).catch(function () { finish(null); });
    } catch (err) {
      finish(null);
    }
  }

  global.AiStream = {
    run: run,
    /* Trang Pages có cầu nối thật thì các luồng đưa `messages` chạy được; hỏi trước để module tự
       chọn in chữ hay để AIWait nói câu "chưa nối được máy chủ". */
    bridgeReady: function () { return Boolean(global.DEMO_AI_PROXY_URL); },
    /* systemPrompt('legal_chat', function (chu) {...}) — chữ dẫn của MỘT chức năng, hoặc null khi
       trang chưa có tệp lời dẫn (bản xuất thiếu). `key` khớp khoá trong `export_ai_prompts`. */
    systemPrompt: function (key, done) {
      loadPrompts(function (data) {
        var chats = (data && data.chats) || {};
        done(chats[key] || null);
      });
    }
  };
})(window);
