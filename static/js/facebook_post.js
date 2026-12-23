/* Trang "Tạo bài đăng Facebook" (công khai): soạn bài bằng AI cục bộ từ chủ đề +
   mong muốn + giọng văn, khung hỏi–đáp nhiều lượt để tinh chỉnh bài, danh sách nháp
   gần đây. Người dùng SAO CHÉP nội dung rồi TỰ đăng qua kênh Facebook chính thức —
   không có nút đăng tự động, không gửi gì ra ngoài.
   Mọi nội dung động (kể cả chữ AI trả về) dựng bằng createElement/textContent,
   tuyệt đối không innerHTML — tránh XSS. */
(function (window) {
  'use strict';
  if (window.__facebookPostWired) return;
  window.__facebookPostWired = true;

  var doc = window.document;
  var BASE = '/tao-bai-dang-facebook';
  var TONE_LABELS = {};
  var currentDraft = null;
  var busy = false;
  var chatting = false;

  /* ------------------------------------------------------------ tiện ích */
  function el(tag, className, text) {
    var n = doc.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }
  function clear(box) {
    while (box && box.firstChild) box.removeChild(box.firstChild);
    return box;
  }
  function byId(id) { return doc.getElementById(id); }
  function val(id) {
    var n = byId(id);
    return n ? String(n.value || '').replace(/^\s+|\s+$/g, '') : '';
  }
  function token() {
    var n = byId('facebook-post-csrf');
    if (n && n.value) return n.value;
    var form = byId('facebook-post-form');
    return form ? (form.getAttribute('data-csrf-token') || '') : '';
  }
  /* Bản demo (GitHub Pages) không có máy chủ: bài đăng nháp là dữ liệu riêng của
     người dùng nên không xuất lên mạng. Lệnh đọc trả danh sách rỗng để giữ nguyên
     form và các tab, lệnh ghi nói rõ không lưu được. */
  /* Có cầu nối ứng dụng (static/js/app_bridge.js, 23-12) thì Pages chạy ĐÚNG route của máy — tạo,
     lưu, mở, xoá nháp như ứng dụng (mỗi tài khoản web chỉ thấy nháp của mình). */
  function demo() { return !!window.DEMO_TRACKING_URL && !(window.AppBridge && window.AppBridge.on()); }
  function demoEmpty() {
    return {ok: true, demo_empty: true, drafts: [], draft: null};
  }
  function demoRefused() {
    return {status: 200, data: {ok: false, error: 'demo_static',
      message: 'Trang web này chỉ hiển thị giao diện; việc lưu dữ liệu chạy trong ứng dụng.'}};
  }
  function get(url) {
    if (demo()) return Promise.resolve(demoEmpty());
    return window.fetch(url, {credentials: 'same-origin',
      headers: {'X-Requested-With': 'fetch'}})
      .then(function (r) { return r.json(); });
  }
  function post(url, body) {
    if (demo()) return Promise.resolve(demoRefused());
    return window.fetch(url, {
      method: 'POST', credentials: 'same-origin',
      headers: {'Content-Type': 'application/json', 'X-Requested-With': 'fetch',
                'X-CSRF-Token': token()},
      body: JSON.stringify(body || {})
    }).then(function (r) {
      return r.json().then(function (d) { return {status: r.status, data: d}; });
    });
  }
  function setStatus(text, kind) {
    var s = byId('facebook-post-status');
    if (!s) return;
    s.hidden = false;
    s.className = 'mt-3 mb-2 alert alert-' + (kind || 'info');
    s.textContent = text;
  }
  function clearStatus() {
    var s = byId('facebook-post-status');
    if (s) { s.hidden = true; s.textContent = ''; }
  }
  function fail(r, fallback) {
    setStatus((r && r.data && r.data.message) || fallback ||
              'Có lỗi xảy ra. Vui lòng thử lại sau.', 'danger');
  }
  function copyText(text) {
    if (window.navigator.clipboard && window.navigator.clipboard.writeText) {
      return window.navigator.clipboard.writeText(text);
    }
    var ta = doc.createElement('textarea');
    ta.value = text;
    doc.body.appendChild(ta);
    ta.select();
    try { doc.execCommand('copy'); } catch (e) { /* trình duyệt cũ */ }
    doc.body.removeChild(ta);
    return window.Promise.resolve();
  }
  function toneLabel(key) { return TONE_LABELS[key] || key || ''; }
  /* Chuyển sang một tab của trang (nút tab nằm trong dải #facebook-post-tabs). Bootstrap nạp
     dạng toàn cục; thiếu thì chỉ nội dung đổi, tab giữ nguyên — không vỡ trang. */
  function showTab(buttonId) {
    var button = byId(buttonId);
    if (!button || !window.bootstrap || !window.bootstrap.Tab) return;
    try { new window.bootstrap.Tab(button).show(); } catch (e) { /* chưa có tab */ }
  }
  /* Hai dòng "chưa có gì" trong tab Bài đăng / tab Trao đổi: ẩn khi khối tương ứng hiện. */
  function markEmpty(cardVisible, chatVisible) {
    var cardEmpty = byId('facebook-post-card-empty');
    if (cardEmpty) cardEmpty.hidden = !!cardVisible;
    var chatEmpty = byId('facebook-post-chat-empty');
    if (chatEmpty) chatEmpty.hidden = !!chatVisible;
  }
  function postText(draft) {
    var body = String((draft && draft.content) || '');
    var tags = String((draft && draft.hashtags) || '');
    return tags ? (body + '\n\n' + tags) : body;
  }

  /* ------------------------------------------------------------ bài đăng */
  function renderDraft(draft) {
    currentDraft = draft || null;
    var card = byId('facebook-post-card');
    var chat = byId('facebook-post-chat');
    if (!draft) {
      if (card) card.hidden = true;
      if (chat) chat.hidden = true;
      markEmpty(false, false);
      return;
    }
    var meta = byId('facebook-post-meta');
    if (meta) {
      meta.textContent = 'Chủ đề: ' + (draft.topic || '') +
        ' · Giọng văn: ' + toneLabel(draft.tone) +
        (draft.audience ? ' · Đối tượng: ' + draft.audience : '');
    }
    var content = byId('facebook-post-content');
    if (content) content.textContent = draft.content || '';
    var tags = byId('facebook-post-hashtags');
    if (tags) tags.textContent = draft.hashtags || '';
    var copyStatus = byId('facebook-post-copy-status');
    if (copyStatus) copyStatus.textContent = 'Dán vào Facebook rồi tự đăng.';
    if (card) card.hidden = false;
    renderHistory(draft.chat_history || []);
    if (chat) chat.hidden = false;
    markEmpty(card && !card.hidden, chat && !chat.hidden);
  }

  /* ------------------------------------------------------- khung hỏi–đáp */
  function bubble(role, text) {
    var mine = role === 'user';
    var row = el('div', 'd-flex mb-2 ' + (mine ? 'justify-content-end' : 'justify-content-start'));
    var box = el('div', 'border rounded p-2 small ' + (mine ? 'bg-light' : 'bg-white'));
    box.style.maxWidth = '85%';
    box.style.whiteSpace = 'pre-wrap';
    box.appendChild(el('div', 'fw-bold mb-1 ' + (mine ? 'text-primary' : 'text-success'),
      mine ? 'Bạn' : 'Trợ lý'));
    box.appendChild(el('div', 'facebook-post-bubble-text', text));
    row.appendChild(box);
    return row;
  }
  function renderHistory(history) {
    var log = clear(byId('facebook-post-chat-log'));
    if (!log) return;
    var rows = history || [];
    if (!rows.length) {
      log.appendChild(el('p', 'text-muted small mb-0',
        'Chưa có lượt trao đổi nào. Hãy hỏi hoặc nêu yêu cầu chỉnh bài.'));
      return;
    }
    rows.forEach(function (h) {
      log.appendChild(bubble(h && h.role === 'user' ? 'user' : 'assistant',
                             (h && h.text) || ''));
    });
    log.scrollTop = log.scrollHeight;
  }
  function appendBubble(role, text) {
    var log = byId('facebook-post-chat-log');
    if (!log) return null;
    var placeholder = log.querySelector('p.text-muted');
    if (placeholder) log.removeChild(placeholder);
    var row = bubble(role, text);
    log.appendChild(row);
    log.scrollTop = log.scrollHeight;
    return row.querySelector('.facebook-post-bubble-text');
  }
  function scrollChat() {
    var log = byId('facebook-post-chat-log');
    if (log) log.scrollTop = log.scrollHeight;
  }
  /* Dòng marker "BÀI ĐĂNG MỚI:" chỉ bóc được trên TOÀN VĂN (xem `_parse_chat_reply`), nên giữa
     dòng ta vẽ chữ thô và ẩn riêng nhãn marker; khung cuối thay lại bản đã bóc marker + hashtag. */
  function chatPlain(text) {
    return String(text || '')
      .replace(/^\s*(?:bài\s+đăng\s+mới|bai\s+dang\s+moi)\s*:\s*/i, '');
  }
  function chatStatus(text) {
    var s = byId('facebook-post-chat-status');
    if (s) s.textContent = text || '';
  }
  /* ----------------------------------------- bản Pages: soạn chữ, KHÔNG lưu */
  /* `/generate` và `/chat` của máy chủ VỪA hỏi AI VỪA ghi hàng nháp vào database — thứ mà bản
     web demo không có. Vì vậy lời dẫn được dựng lại ĐÚNG nguyên chữ mà `facebook_post_service`
     dùng (`_brief_block`, `_history_block`, khối ngữ cảnh của `chat_request`) để AI trả về y như
     trên máy, chỉ bỏ bước ghi. Thêm một dòng hướng dẫn bên Python mà quên bên này thì hai lối nói
     khác nhau, nên tests/test_facebook_pages_parity.py khoá các nhãn này lại. */
  var PAGES_CONTEXT = 12;      // cùng trần `MAX_CONTEXT_MESSAGES` bên Python
  var PAGES_REVISED_MIN = 80;  // cùng ngưỡng `MIN_REVISED_LEN`: bài đủ dài + có hashtag mới là bài sửa

  function briefBlock(d) {
    var lines = ['Chủ đề: ' + (d.topic || ''),
                 'Mong muốn của người đăng: ' + (d.desire || '(chưa nêu rõ)'),
                 'Giọng văn: ' + toneLabel(d.tone)];
    if (d.audience) lines.push('Đối tượng đọc: ' + d.audience);
    return lines.join('\n');
  }
  function historyBlock(history) {
    var out = [];
    ((history || []).slice(-PAGES_CONTEXT)).forEach(function (h) {
      out.push(((h && h.role === 'user') ? 'Người dùng: ' : 'Trợ lý: ')
               + String((h && h.text) || ''));
    });
    return out.join('\n');
  }
  function generateRequest(fields) {
    return briefBlock(fields) + '\nHãy viết bài đăng Facebook theo đúng các thông tin trên.';
  }
  function chatRequest(message) {
    var d = currentDraft || {};
    return briefBlock(d) +
      '\nBài đăng hiện tại:\n' + (d.content || '') +
      '\nHashtag hiện tại: ' + (d.hashtags || '(chưa có)') +
      '\nCác lượt trao đổi trước:\n' + (historyBlock(d.chat_history) || '(chưa có)') +
      '\nNgười dùng vừa nói: ' + message +
      '\nHãy trả lời lượt này theo đúng quy tắc.';
  }
  /* Bản JS của `_split_content` + `_parse_chat_reply`: bỏ khối ``` và dòng "Nhắc:", gom hashtag,
     cắt các dòng hashtag cuối bài, bóc marker "BÀI ĐĂNG MỚI:". Python dùng `\w` nên tự nhận chữ có
     dấu, còn `\w` của JS chỉ ASCII — vì vậy các kí tự ấy viết bằng `\p{L}\p{N}_`; thiếu `u` thì
     hashtag tiếng Việt (`#Ươm`) bị coi là chữ thường và lẫn vào nội dung bài. */
  var FENCE_RE = /^\s*```[a-zA-Z]*\s*$/;
  var REMINDER_RE = /^(nhắc|nhac|lưu ý|luu y)\s*:/i;
  var REMINDER_HINT_RE = /đăng|dang|sao chép|sao chep|kênh chính thức|kenh chinh thuc/i;
  var HASHTAG_LINE_RE = /^(?:hashtags?\s*:\s*)?(?:#[\p{L}\p{N}_]+[\s,;]*)+$/iu;
  var HASHTAG_RE = /#[\p{L}\p{N}_]+/gu;
  var REVISED_RE = /^[ \t]*(?:bài\s+đăng\s+mới|bai\s+dang\s+moi)[ \t]*:[ \t]*/iu;
  var PAGES_MAX_HASHTAGS = 8;   // cùng trần `MAX_HASHTAGS`

  function trim(s) { return String(s == null ? '' : s).replace(/^\s+|\s+$/g, ''); }
  function splitLines(text) { return String(text || '').split(/\r\n|\r|[\n\v\f\u2028\u2029]/); }
  function stripFences(text) {
    return splitLines(text).filter(function (ln) { return !FENCE_RE.test(ln); }).join('\n').trim();
  }
  /* Hashtag quét trên CẢ bài chứ riêng không phải dòng cuối — y như `_hashtags`: giữ thứ tự gặp,
     bỏ trùng (không phân biệt hoa thường), tối đa 8 cái. */
  function hashtagsOf(text) {
    var seen = {}, out = [], m;
    HASHTAG_RE.lastIndex = 0;
    while ((m = HASHTAG_RE.exec(text)) !== null) {
      var key = m[0].toLowerCase();
      if (seen[key]) continue;
      seen[key] = true;
      out.push(m[0]);
      if (out.length >= PAGES_MAX_HASHTAGS) break;
    }
    return out.join(' ');
  }
  function splitPost(text) {
    var body = splitLines(stripFences(text)).filter(function (ln) {
      return !(REMINDER_RE.test(trim(ln)) && REMINDER_HINT_RE.test(ln));
    }).join('\n').trim();
    var tags = hashtagsOf(body);
    var kept = splitLines(body);
    while (kept.length && (!trim(kept[kept.length - 1])
                           || HASHTAG_LINE_RE.test(trim(kept[kept.length - 1])))) kept.pop();
    var content = kept.join('\n').trim();
    /* Model chỉ trả mỗi hashtag thì giữ nguyên cả đoạn: mất chữ còn tệ hơn để dòng tag trong bài. */
    return {content: content || body, hashtags: tags};
  }
  /* Bản JS của `_parse_chat_reply`: marker "BÀI ĐĂNG MỚI:" có thể nằm ở dòng giữa bài chứ không chỉ
     đầu lời nói, nên duyệt từng dòng như Python. Không có marker thì chỉ nhận là BÀI SỬA khi bài đủ
     dài và có hashtag — câu góp ý ngắn không được đè lên bài đang có. */
  function parsePagesReply(raw) {
    var text = stripFences(raw);
    var lines = splitLines(text), i, m;
    for (i = 0; i < lines.length; i++) {
      m = lines[i].match(REVISED_RE);
      if (!m) continue;
      var rest = trim(lines[i].slice(m[0].length));
      var block = (rest ? [rest] : []).concat(lines.slice(i + 1)).join('\n');
      var parts = splitPost(block);
      var said = lines.slice(0, i).concat(rest ? [rest] : [], lines.slice(i + 1)).join('\n').trim();
      return {reply: said, content: parts.content || null, hashtags: parts.hashtags || null};
    }
    var whole = splitPost(text);
    if (whole.hashtags && whole.content.length >= PAGES_REVISED_MIN) {
      return {reply: text, content: whole.content, hashtags: whole.hashtags};
    }
    return {reply: text, content: null, hashtags: null};
  }
  /* Bài của bản Pages chỉ sống trong biến: `id: 0` nói rõ không có hàng nháp nào ngoài máy chủ. */
  function pagesDraft(fields, raw) {
    var parts = splitPost(raw);
    return {id: 0, topic: fields.topic, desire: fields.desire, tone: fields.tone,
            audience: fields.audience, content: parts.content, hashtags: parts.hashtags,
            chat_history: []};
  }
  function applyPagesReply(message, raw) {
    var d = currentDraft || {};
    var parsed = parsePagesReply(raw);
    var history = (d.chat_history || []).concat(
      [{role: 'user', text: message}, {role: 'assistant', text: parsed.reply}]);
    if (!parsed.content) {
      d.chat_history = history;
      renderHistory(history);
      return {updated: false, reply: parsed.reply};
    }
    renderDraft({id: d.id, topic: d.topic, desire: d.desire, tone: d.tone,
                 audience: d.audience, content: parsed.content, hashtags: parsed.hashtags,
                 chat_history: history});
    return {updated: true, reply: parsed.reply};
  }

  function sendChat() {
    if (chatting) return;
    if (!currentDraft) { setStatus('Hãy tạo bài đăng trước khi trao đổi.', 'warning'); return; }
    var message = val('facebook-post-chat-input');
    if (!message) { chatStatus('Hãy nhập câu hỏi hoặc yêu cầu chỉnh sửa.'); return; }
    chatting = true;
    var btn = byId('facebook-post-chat-send');
    if (btn) { btn.disabled = true; btn.textContent = 'Đang trả lời…'; }
    var input = byId('facebook-post-chat-input');
    appendBubble('user', message);
    var target = appendBubble('assistant', window.AIWait.PLACEHOLDER_TEXT);
    if (input) { input.value = ''; input.disabled = true; }
    /* Trước đây chỉ có dòng chữ nhỏ dưới ô nhập báo "đang suy nghĩ"; nay dùng đúng
       lớp phủ tiến trình của "Trợ giúp" (static/js/ai_wait.js). */
    window.AIWait.show();
    var body = {draft_id: currentDraft.id, message: message, stream: 1};
    var messages = null;
    var pages = false;

    function finish() {
      chatting = false;
      window.AIWait.hide();
      if (btn) { btn.disabled = false; btn.textContent = 'Gửi'; }
      if (input) input.disabled = false;
    }
    function paint(text) {
      if (target) target.textContent = text;
      scrollChat();
    }
    function refuse(text) {
      finish();
      paint(text);
      chatStatus(text);
    }
    function run() {
      /* Một MẠCH duy nhất cho hai đường: có `messages` thì client tự đi cầu nối Pages,
         không có thì POST SSE tới Flask (`services/ai_stream.py`). */
      window.AiStream.run({
        url: BASE + '/chat',
        /* `headers` BẮT BUỘC: `ai_stream.js` chỉ GỘP header nó đặt với header ở đây, còn route
           chặn `X-CSRF-Token` — thiếu thì mọi câu hỏi chết ở 400 mà test JS không thấy. */
        headers: {'X-CSRF-Token': token()},
        body: body,
        messages: messages,
        target: target,
        raw: true,          // trang này cấm innerHTML với chữ AI: vẽ textContent, không renderMd
        wait: false,        // lớp phủ AIWait đang do bóng nói này mở, client không đụng tới
        onDelta: function (full) {
          window.AIWait.hide();   // lớp phủ phủ kín trang: không gỡ thì chẳng thấy chữ đang viết
          paint(chatPlain(full));
        },
        onDone: function (text, meta) {
          finish();
          var data = meta || {};
          if (pages) {
            /* Cầu nối chỉ trả một khung `done` rỗng (không có `ok`/`draft` như route) nên bài sửa
               phải bóc và vẽ lại tại chỗ; lịch sử cũng giữ trong bộ nhớ vì không có hàng nháp. */
            var local = applyPagesReply(message, text);
            paint(local.reply);
            chatStatus(local.updated ? 'Đã cập nhật bài đăng theo lượt trao đổi này.'
                                     : 'Trợ lý vừa trả lời; bài đăng giữ nguyên.');
            clearStatus();
            return;
          }
          if (data.ok === false) {
            /* Bài đăng và lịch sử giữ nguyên như lối cũ: chỉ in chữ lỗi, không đụng `renderDraft`. */
            var why = data.message || 'Chưa trả lời được lượt này. Thử lại sau.';
            paint(why);
            chatStatus(why);
            return;
          }
          paint(data.reply || '');          // bản đã bóc marker/hashtag, đúng thứ nằm trong lịch sử
          chatStatus(data.updated ? 'Đã cập nhật bài đăng theo lượt trao đổi này.'
                                  : 'Trợ lý vừa trả lời; bài đăng giữ nguyên.');
          if (data.draft) renderDraft(data.draft);
          clearStatus();
          loadDrafts();
        },
        onError: function (msg) {
          var why = msg || 'Không gửi được câu hỏi. Kiểm tra kết nối rồi thử lại.';
          refuse(why);
        }
      });
    }

    /* Bản Pages không có Flask: `/chat` không tồn tại nên phải đi cầu nối AI thật, lời dẫn
     `facebook_chat` lấy từ ai-prompts.json. Không có cầu nối hay thiếu lời dẫn thì nói hết bằng
     chữ của AIWait — chặn ở ĐÂY, trước lời gọi, đừng để người dùng nhận "Máy trả lời lỗi (404)". */
    if (demo()) {
      if (!window.AiStream || !window.AiStream.bridgeReady()) {
        refuse(window.AIWait.demoText());
        return;
      }
      window.AiStream.systemPrompt('facebook_chat', function (sys) {
        if (!sys) {
          refuse(window.AIWait.demoText());
          return;
        }
        pages = true;
        messages = [{role: 'system', content: sys},
                    {role: 'user', content: chatRequest(message)}];
        run();
      });
      return;
    }
    run();
  }

  /* --------------------------------------------------------- soạn bài đăng */
  /* Nút "Tạo bài đăng": chữ của model hiện dần vào ô nội dung thay vì chờ hết hàng chục giây.
     Việc lưu nháp chạy ở khung cuối (`on_done`) — trang không được giữ một bản nháp còn dở. */
  function generateDraft() {
    if (busy) return;
    var toneSelect = byId('facebook-post-tone');
    var topic = val('facebook-post-topic');
    if (!topic) { setStatus('Hãy nhập chủ đề bài đăng.', 'warning'); return; }
    /* Bản Pages không có Flask và `/generate` còn phải TẠO một hàng nháp trong database nên route
       không dùng được. Đổi sang CẦU NỐI AI thật: chữ vẫn chảy dần vào ô nội dung y như trên máy,
     chỉ bỏ việc lưu. Không có cầu nối hay thiếu lời dẫn thì mới quay về chữ demo. */
    if (demo()) {
      if (!window.AiStream || !window.AiStream.bridgeReady()) {
        fail(demoRefused(), 'Chưa tạo được bài đăng. Thử lại sau.');
        return;
      }
      busy = true;
      window.AiStream.systemPrompt('facebook_generate', function (sys) {
        if (!sys) {
          fail(demoRefused(), 'Chưa tạo được bài đăng. Thử lại sau.');
          return;
        }
        var btn = byId('facebook-post-generate');
        if (btn) { btn.disabled = true; btn.textContent = 'Đang tạo…'; }
        setStatus('Đang soạn bài đăng…', 'info');
        var target = byId('facebook-post-content');
        var meta = byId('facebook-post-meta');
        if (target) target.textContent = '';
        if (meta) meta.textContent = 'Đang soạn bài đăng…';
        var card = byId('facebook-post-card');
        if (card) card.hidden = false;
        markEmpty(true, false);
        var fields = {topic: topic, desire: val('facebook-post-desire'),
                      tone: toneSelect ? toneSelect.value : 'than_thien',
                      audience: val('facebook-post-audience')};
        function unlock() {
          busy = false;
          if (btn) { btn.disabled = false; btn.textContent = 'Tạo bài đăng'; }
        }
        window.AiStream.run({
          messages: [{role: 'system', content: sys},
                     {role: 'user', content: generateRequest(fields)}],
          target: target,
          raw: true,          // trang cấm innerHTML với chữ AI: vẽ textContent
          wait: false,        // trang này dùng chữ trạng thái riêng, không mở lớp phủ AIWait
          onDelta: function (full) { if (target) target.textContent = full; },
          onDone: function (text) {
            unlock();
            renderDraft(pagesDraft(fields, text || (target ? target.textContent : '')));
            clearStatus();
            showTab('facebook-post-tab-post');
          },
          onError: function (msg) {
            unlock();
            renderDraft(null);
            setStatus(msg || 'Chưa tạo được bài đăng. Kiểm tra kết nối rồi thử lại.', 'danger');
          }
        });
      });
      return;
    }
    busy = true;
    var btn = byId('facebook-post-generate');
    if (btn) { btn.disabled = true; btn.textContent = 'Đang tạo…'; }
    setStatus('Đang soạn bài đăng…', 'info');
    var previous = currentDraft;
    var target = byId('facebook-post-content');
    var card = byId('facebook-post-card');
    var meta = byId('facebook-post-meta');
    if (target) target.textContent = '';
    if (meta) meta.textContent = 'Đang soạn bài đăng…';
    if (card) card.hidden = false;
    markEmpty(true, false);

    function unlock() {
      busy = false;
      if (btn) { btn.disabled = false; btn.textContent = 'Tạo bài đăng'; }
    }
    window.AiStream.run({
      url: BASE + '/generate',
      /* CSRF: `ai_stream.js` chỉ GỘP header, còn route chặn thiếu token bằng 400 chữ Việt. */
      headers: {'X-CSRF-Token': token()},
      body: {
        topic: topic,
        desire: val('facebook-post-desire'),
        tone: toneSelect ? toneSelect.value : 'than_thien',
        audience: val('facebook-post-audience'),
        stream: 1
      },
      target: target,
      raw: true,          // trang cấm innerHTML với chữ AI: vẽ textContent
      wait: false,        // trang này dùng chữ trạng thái riêng, không mở lớp phủ AIWait
      onDelta: function (full) {
        window.AIWait.hide();
        if (target) target.textContent = full;
      },
      onDone: function (text, result) {
        unlock();
        var data = result || {};
        if (data.ok && data.draft) {
          clearStatus();
          renderDraft(data.draft);   // vẽ lại đúng bản đã bóc dòng "Nhắc:" + gom hashtag
          chatStatus('');
          loadDrafts();
          showTab('facebook-post-tab-post');
          return;
        }
        renderDraft(previous);       // thất bại: giữ nguyên bài đang xem như lối JSON cũ
        fail({data: data}, 'Chưa tạo được bài đăng. Thử lại sau.');
      },
      onError: function (msg) {
        unlock();
        renderDraft(previous);
        setStatus(msg || 'Chưa tạo được bài đăng. Kiểm tra kết nối rồi thử lại.', 'danger');
      }
    });
  }

  /* --------------------------------------------------------- nháp gần đây */
  function draftRow(d) {
    var li = el('li', 'border rounded p-2 mb-2 d-flex flex-wrap align-items-center gap-2');
    li.appendChild(el('strong', 'small', d.topic || '(không có chủ đề)'));
    li.appendChild(el('span', 'text-muted small', toneLabel(d.tone)));
    var open = el('button', 'btn btn-outline-primary btn-sm', 'Mở');
    open.type = 'button';
    open.addEventListener('click', function () { openDraft(d.id); });
    var del = el('button', 'btn btn-outline-danger btn-sm', 'Xóa');
    del.type = 'button';
    del.addEventListener('click', function () { removeDraft(d.id); });
    li.appendChild(open);
    li.appendChild(del);
    return li;
  }
  /* Ô chọn "Chọn bài để mở lại": danh sách nháp ngắn nên để một ô chọn (select2) thay vì
     bắt người dùng dò trong bảng. Bảng bên dưới vẫn giữ vì mỗi dòng có nút Xóa riêng. */
  function renderDraftPick(rows) {
    var pick = byId('facebook-post-draft-pick');
    if (!pick) return;
    var keep = String(pick.value || '');
    clear(pick);
    var none = el('option', '', '— Chưa chọn bài nào —');
    none.value = '';
    pick.appendChild(none);
    (rows || []).forEach(function (d) {
      var opt = el('option', '', (d.topic || '(không có chủ đề)') + ' · ' + toneLabel(d.tone));
      opt.value = String(d.id);
      pick.appendChild(opt);
    });
    var still = false;
    Array.prototype.forEach.call(pick.options, function (o) {
      if (o.value && o.value === keep) still = true;
    });
    pick.value = still ? keep : '';
  }
  function renderDrafts(rows) {
    var box = clear(byId('facebook-post-drafts'));
    renderDraftPick(rows);
    if (!box) return;
    if (!rows || !rows.length) {
      box.appendChild(el('p', 'text-muted small mb-0', 'Chưa có bài đăng nháp nào.'));
      return;
    }
    var ul = el('ul', 'list-unstyled mb-0');
    rows.forEach(function (d) { ul.appendChild(draftRow(d)); });
    box.appendChild(ul);
  }
  function loadDrafts() {
    return get(BASE + '/drafts?limit=20').then(function (d) {
      if (d && d.ok) renderDrafts(d.drafts);
    }).catch(function () { /* giữ danh sách đang có, không báo lỗi ồn ào */ });
  }
  function openDraft(id) {
    get(BASE + '/draft/' + id).then(function (d) {
      if (d && d.ok && d.draft) {
        clearStatus();
        renderDraft(d.draft);
        showTab('facebook-post-tab-post');
      }
      else fail({data: d}, 'Không mở được bài đăng nháp.');
    }).catch(function () { fail(null, 'Không mở được bài đăng nháp.'); });
  }
  function removeDraft(id) {
    post(BASE + '/draft/' + id + '/delete', {}).then(function (r) {
      if (r.data && r.data.ok) {
        if (currentDraft && currentDraft.id === id) renderDraft(null);
        clearStatus();
        loadDrafts();
      } else fail(r, 'Không xóa được bài đăng nháp.');
    }).catch(function () { fail(null, 'Không xóa được bài đăng nháp.'); });
  }

  /* ------------------------------------------------------------ nối sự kiện */
  function wire() {
    var toneSelect = byId('facebook-post-tone');
    if (toneSelect) {
      Array.prototype.forEach.call(toneSelect.options, function (opt) {
        TONE_LABELS[opt.value] = opt.textContent;
      });
    }

    var form = byId('facebook-post-form');
    if (form) {
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        generateDraft();
      });
    }

    var copyBtn = byId('facebook-post-copy');
    if (copyBtn) copyBtn.addEventListener('click', function () {
      if (!currentDraft) return;
      copyText(postText(currentDraft)).then(function () {
        var s = byId('facebook-post-copy-status');
        if (s) s.textContent = 'Đã sao chép. Dán vào Facebook rồi tự đăng.';
      }).catch(function () {
        var s = byId('facebook-post-copy-status');
        if (s) s.textContent = 'Không sao chép được: hãy bôi đen nội dung rồi tự sao chép.';
      });
    });

    var sendBtn = byId('facebook-post-chat-send');
    if (sendBtn) sendBtn.addEventListener('click', sendChat);
    var chatInput = byId('facebook-post-chat-input');
    if (chatInput) chatInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); sendChat(); }
    });

    /* Danh sách nháp vẽ sẵn từ máy chủ: gắn nút bằng ủy quyền sự kiện. */
    var draftsBox = byId('facebook-post-drafts');
    if (draftsBox) draftsBox.addEventListener('click', function (ev) {
      var target = ev.target;
      if (!target || !target.getAttribute) return;
      var id = target.getAttribute('data-id');
      if (!id) return;
      if (target.classList.contains('facebook-post-open')) openDraft(id);
      else if (target.classList.contains('facebook-post-delete')) removeDraft(id);
    });

    /* Ô chọn bài đã lưu (select2): chọn là mở ngay, không phải dò bảng. Các lựa chọn đầu
       tiên do máy chủ vẽ sẵn trong HTML, loadDrafts() bên dưới dựng lại khi có dữ liệu mới. */
    var draftPick = byId('facebook-post-draft-pick');
    if (draftPick) draftPick.addEventListener('change', function () {
      var id = String(draftPick.value || '');
      if (id) openDraft(id);
    });

    if (demo()) {
      setStatus('Trang web này chỉ hiển thị giao diện; dữ liệu và việc lưu chạy trong ứng dụng.', 'info');
    }
    loadDrafts();
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', wire);
  else wire();
})(window);
