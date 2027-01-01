/* ChatAssistant — chatbox huong dan su dung ung dung (mien phi, can dang nhap).
   Goi /chat/answer_stream (SSE) va /chat/suggest; khong dung thu vien nao.
   Noi dung model tra ra duoc escape truoc khi render, chi mo link noi bo "/...".
   Hội thoại được giữ trong localStorage nên F5 không xoá mất ngữ cảnh (xem o
   "luu hoi thoai" ben duoi). */
(function () {
  'use strict';

  if (window.ChatAssistant) return;

  var MAX_QUESTION = 600;   // khop MAX_QUESTION_CHARS cua services/help_service.py
  var MAX_TURNS = 6;        // khop MAX_HISTORY_MESSAGES
  var MAX_TURN_CHARS = 400; // khop MAX_HISTORY_CHARS — cat troc de kho chua du lon
  var STORE_KEY = 'chatAssistant.turns.v1';
  var STORE_TURNS = 12;     // luu nhieu hon so luot model nho de con xem lai
  var STORE_AGE_MS = 7 * 24 * 60 * 60 * 1000;   // 1 tuần: đủ lâu, không đeo đẳng mãi

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* Markdown toi gian cho cau tra loi: link noi bo, **dam**, `code`, danh dau dong. */
  function rich(text) {
    var html = esc(text);
    html = html.replace(/\[([^\]]{1,60})\]\((\/[^)\s]{1,140})\)/g, function (m, label, path) {
      if (path.indexOf('//') === 0) return m;           // protocol-relative -> bo
      return '<a href="' + path + '">' + label + '</a>';
    });
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

    var out = '';
    var inList = false;
    html.split('\n').forEach(function (line) {
      if (/^\s*[-*]\s+/.test(line)) {
        if (!inList) { out += '<ul>'; inList = true; }
        out += '<li>' + line.replace(/^\s*[-*]\s+/, '') + '</li>';
        return;
      }
      if (inList) { out += '</ul>'; inList = false; }
      if (line.trim()) out += '<div>' + line + '</div>';
    });
    if (inList) out += '</ul>';
    return out;
  }

  var turns = [];           // lich su day cho model (luon ducat theo MAX_TURNS khi gui)
  var busy = false;
  var source = null;
  var suggestionsLoaded = false;
  var demoTimer = null;     // hẹn giờ vẽ từng dòng khi máy cục bộ trả lời
  var helpPromise = null;   // ngữ liệu chỉ fetch một lần cho cả phiên

  /* --- luu hoi thoai -----------------------------------------------------------------
     Server khong luu lich su: moi luc mo panel la `turns = []`, nen tam tai trang (F5,
     mobile Chrome giết tab, bấm link roi quay lại) la mat het ngữ cảnh — câu "nó nằm ở
     đâu?" sau đó trở thành câu hỏi đầu tiên. Khoá riêng trong localStorage, chỉ chứa text
     người dùng đã gõ/trả lời, không có dữ liệu máy. Đọc/ghi đều bọc try: chế độ ẩn danh
     hoặc hết chỗ thì coi như không có bộ nhớ, chat vẫn chạy trong bộ nhớ phiên. */
  function clampTurn(item) {
    if (!item || (item.role !== 'user' && item.role !== 'assistant')) return null;
    var text = String(item.content || '').trim().slice(0, MAX_TURN_CHARS);
    return text ? { role: item.role, content: text } : null;
  }

  function storeLoad() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      if (!raw) return [];
      var data = JSON.parse(raw);
      if (!data || !Array.isArray(data.turns)) return [];
      if (data.at && (Date.now() - Number(data.at) || 0) > STORE_AGE_MS) return [];
      return data.turns.map(clampTurn).filter(Boolean).slice(-STORE_TURNS);
    } catch (e) {
      return [];
    }
  }

  function storeSave() {
    try {
      if (!turns.length) { window.localStorage.removeItem(STORE_KEY); return; }
      window.localStorage.setItem(STORE_KEY, JSON.stringify({
        at: Date.now(),
        turns: turns.map(clampTurn).filter(Boolean).slice(-STORE_TURNS)
      }));
    } catch (e) { /* không có localStorage: bỏ qua, hội thoại vẫn dùng được */ }
  }

  function pushTurn(role, text) {
    var item = clampTurn({ role: role, content: text });
    if (!item) return;
    turns.push(item);
    turns = turns.slice(-STORE_TURNS);
    storeSave();
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // --- khung UI -------------------------------------------------------------
  var root = el('div');
  root.id = 'ca-root';
  /* Lúc chờ AI, trang bị khoá (html.chat-disabled) — dấu này là cách chatbox vẫn bấm
     được nút "Đóng"/"Xoá" của nó, xem luật trong static/css/common.css. */
  root.setAttribute('data-ai-wait-keep', '');

  var panel = el('div');
  panel.id = 'ca-panel';

  var head = el('div');
  head.id = 'ca-head';
  var headTitle = el('span', 'ca-title', 'Trợ giúp sử dụng ứng dụng');
  var clearBtn = el('button', 'ca-clear', 'Xoá');
  var closeBtn = el('button', 'ca-close btn-x', 'Đóng');
  clearBtn.type = 'button';
  closeBtn.type = 'button';
  head.appendChild(headTitle);
  head.appendChild(clearBtn);
  head.appendChild(closeBtn);

  var log = el('div');
  log.id = 'ca-log';

  var chips = el('div');
  chips.id = 'ca-chips';

  var form = el('form');
  form.id = 'ca-form';
  var input = el('input');
  input.id = 'ca-input';
  input.type = 'text';
  input.maxLength = MAX_QUESTION;
  input.placeholder = 'Bạn muốn làm gì trong ứng dụng?';
  input.autocomplete = 'off';
  var sendBtn = el('button', 'ca-send', 'Gửi');
  sendBtn.type = 'submit';
  form.appendChild(input);
  form.appendChild(sendBtn);

  panel.appendChild(head);
  panel.appendChild(log);
  panel.appendChild(chips);
  panel.appendChild(form);

  var toggle = el('button', 'ca-toggle', '💬 Trợ giúp');
  toggle.type = 'button';

  root.appendChild(panel);
  root.appendChild(toggle);
  /* Nút "💬 Trợ giúp" là một phần của dải chân trang (chỗ trống bên phải,
     #ca-slot trong base.html), không nổi tự do trên nền trang nữa. Panel mở
     ngay phía trên nút nên vẫn phải nằm trong cùng khối. */
  (document.getElementById('ca-slot') || document.body).appendChild(root);

  // --- hanh vi --------------------------------------------------------------
  function setOpen(open) {
    root.classList.toggle('open', open);
    if (open) {
      loadSuggestions();
      prefetchHelp();
      input.focus();
    } else {
      if (source) { source.close(); source = null; }
      stopDemo();                      // đang vẽ từng dòng mà đóng panel thì dừng hẳn
    }
  }

  function scrollDown() {
    log.scrollTop = log.scrollHeight;
  }

  function say(box, text) {
    if (window.paintLive) window.paintLive(box, rich(text)); else box.innerHTML = rich(text);
  }

  function bubble(role, text, kind) {
    var wrap = el('div', 'ca-msg ' + (role === 'user' ? 'me' : 'bot') + (kind ? ' ' + kind : ''));
    var box = el('div', 'ca-bubble');
    box.innerHTML = rich(text);
    wrap.appendChild(box);
    log.appendChild(wrap);
    scrollDown();
    return box;
  }

  function note(text) {
    var node = el('div', 'ca-note', text);
    log.appendChild(node);
    scrollDown();
    return node;
  }

  /* Lớp phủ chờ AI không còn là chuyện riêng của "Trợ giúp": window.AIWait
     (static/js/ai_wait.js) vẽ đúng khối này ở MỌI chatbox, nên file chỉ việc gọi. */
  /* `overlay=false` cho máy cục bộ: câu trả lời đã có ngay trong trình duyệt, vẽ lớp phủ
     "hệ thống đang suy nghĩ" cho một việc không chờ ai cả là nói dối người xem. Ô nhập vẫn
     khoá để hai lượt không vẽ chồng lên nhau. */
  function setBusy(state, overlay) {
    busy = state;
    sendBtn.disabled = state;
    input.disabled = state;
    if (state) {
      if (overlay !== false) window.AIWait.show();
    } else {
      window.AIWait.hide();
    }
    if (!state) input.focus();
  }

  function stopDemo() {
    if (demoTimer) { window.clearTimeout(demoTimer); demoTimer = null; }
  }

  function clearChips() {
    while (chips.firstChild) chips.removeChild(chips.firstChild);
  }

  function chip(text, isSuggestion) {
    var button = el('button', 'ca-chip' + (isSuggestion ? ' ca-chip-next' : ''), text);
    button.type = 'button';
    button.addEventListener('click', function () { ask(text); });
    chips.appendChild(button);
    return button;
  }

  function loadSuggestions() {
    if (suggestionsLoaded) return;
    suggestionsLoaded = true;
    if (!turns.length) {
      note('Trợ lý chỉ trả lời câu hỏi về cách dùng ứng dụng, không giải bài tập.');
    }
  }

  /* Nguồn thật sự đã dùng cho câu trả lời -> khối "Đọc thêm" bấm được. Chỉ link nội bộ
     và chỉ id hợp lệ của sổ tay ([a-z0-9-]) để không ai chèn được href lạ; sổ tay mở
     bằng /help#<id>, trang /help tự bật đúng mục (xem openHelpTarget). */
  function helpBase() {
    /* Trên Pages mỗi trang là MỘT TỆP: "/help" sẽ rơi vào 404. `ChatHelp.href` trả nguyên
       đường dẫn khi chạy trong ứng dụng (ngữ liệu chưa nạp, không có bảng đổi tên). */
    return (window.ChatHelp && window.ChatHelp.ready()) ? window.ChatHelp.href('/help') : '/help';
  }

  function readMore(wrap, sources) {
    var list = (sources || []).filter(function (s) {
      return s && s.id && s.title && /^[a-z0-9][a-z0-9-]{0,60}$/.test(s.id);
    }).slice(0, 4);
    if (!list.length) return;
    var block = el('div', 'ca-sources');
    block.appendChild(el('span', 'ca-sources-label', 'Đọc thêm:'));
    list.forEach(function (s) {
      var link = el('a', 'ca-src', s.title);
      link.href = helpBase() + '#' + s.id;
      block.appendChild(link);
    });
    wrap.appendChild(block);
    scrollDown();
  }

  /* --- máy trả lời cục bộ của bản demo -------------------------------------------------
     Pages không có máy chủ, nên `/chat/answer_stream` không tồn tại ở đó. Nhưng trợ lý
     "Trợ giúp" KHÔNG gọi mô hình ngôn ngữ: nó là thuật toán tất định
     (`services/help_service.py` — BM25 trên sổ tay, chọn nguyên văn từng dòng, nối bảng trang).
     Vì vậy `static/js/chat_help.js` chép lại đúng thuật toán đó và
     `tools/export_static_site.py` đóng băng ngữ liệu vào `static/data/chat_corpus.json` lúc xuất;
     `tests/test_demo_chat_parity.py` buộc hai bên khớp từng ký tự trên 422 lượt hỏi.
     Chữ "chưa phát hành" chỉ còn là lối thoát khi tệp ngữ liệu tải không được (mạng chặn). */
  function helpAsk(text, history) {
    var engine = window.ChatHelp;
    if (!engine) return Promise.resolve(null);
    if (!helpPromise) helpPromise = engine.load();
    return helpPromise.then(function (ok) {
      if (!ok) return null;
      var r = engine.ask(text, history, window.location.pathname);
      var body = engine.localize(r.answer);        // "/capability" -> "/capability.html"
      return { answer: body, sources: r.sources, suggestions: r.suggestions,
               lines: engine.streamLines(body) };  // cùng khuôn cắt dòng với SSE của máy chủ
    }).catch(function () { return null; });
  }

  function prefetchHelp() {
    if (window.ChatHelp && window.AIWait.demoBlocked() && !helpPromise) helpPromise = window.ChatHelp.load();
  }

  function askLocal(text, history, fallback) {
    setBusy(true, false);
    var box = bubble('bot', '');
    helpAsk(text, history).then(function (r) {
      if (!r || !Array.isArray(r.lines) || !r.lines.length) {
        setBusy(false);
        box.innerHTML = rich(fallback);
        pushTurn('assistant', fallback);
        scrollDown();
        return;
      }
      var buffer = '';
      var i = 0;
      stopDemo();
      (function step() {
        buffer += r.lines[i];
        i += 1;
        say(box, buffer);             // link nội bộ đã đổi tên tệp, vẫn escape như máy chủ
        scrollDown();
        if (i < r.lines.length) { demoTimer = window.setTimeout(step, 90); return; }
        demoTimer = null;
        setBusy(false);
        if (buffer.trim()) pushTurn('assistant', buffer.trim());
        readMore(box.parentNode, r.sources);
        r.suggestions.slice(0, 3).forEach(function (q) { chip(q, true); });
      })();
    });
  }

  function ask(question) {
    var text = String(question || '').trim();
    if (!text || busy) return false;
    if (text.length > MAX_QUESTION) text = text.slice(0, MAX_QUESTION);

    clearChips();
    bubble('user', text);
    var history = turns.slice(-MAX_TURNS);
    pushTurn('user', text);

    /* Bản demo (GitHub Pages) không có máy chủ của hệ thống nên /chat/answer_stream không
       tồn tại ở đó — nhưng máy trả lời tất định chạy ngay trong trình duyệt, nên người xem
       hỏi được thật. Chỉ khi tệp ngữ liệu tải không nổi mới quay về chữ "chưa phát hành". */
    var demoText = window.AIWait.demoText();
    if (demoText) {
      askLocal(text, history, demoText);
      return true;
    }

    setBusy(true);
    var box = bubble('bot', window.AIWait.PLACEHOLDER_TEXT);
    var buffer = '';
    var pending = { sources: [], suggestions: [] };
    var params = new URLSearchParams({ q: text, page: window.location.pathname });
    if (history.length) params.set('h', JSON.stringify(history));

    if (source) source.close();
    source = new EventSource('/chat/answer_stream?' + params.toString());

    source.onmessage = function (event) {
      if (event.data === '[DONE]') {
        source.close();
        source = null;
        setBusy(false);
        if (buffer.trim()) pushTurn('assistant', buffer.trim());
        readMore(box.parentNode, pending.sources);
        pending.suggestions.slice(0, 3).forEach(function (q) { chip(q, true); });
        return;
      }
      buffer += sseUnescape(event.data);
      say(box, buffer);
      window.AIWait.setText(buffer.trim() || 'Hệ thống đang soạn câu trả lời…');
      scrollDown();
    };

    source.addEventListener('meta', function (event) {
      var meta;
      try { meta = JSON.parse(event.data); } catch (e) { return; }
      pending.sources = Array.isArray(meta.sources) ? meta.sources : [];
      pending.suggestions = Array.isArray(meta.suggestions) ? meta.suggestions : [];
    });

    source.onerror = function () {
      if (source) source.close();
      source = null;
      setBusy(false);
      box.className = 'ca-bubble';
      box.innerHTML = rich(window.AIWait.OFFLINE_TEXT);
      var wrap = box.parentNode;
      wrap.classList.add('ca-error');
    };
    return true;
  }

  /* Khôi phục hội thoại trước lúc F5: vẽ lại bong bóng để người dùng thấy mình đang nói
     tới đâu, và giữ `turns` để model vẫn hiểu các đại từ "nó", "cái đó". */
  function restore() {
    var saved = storeLoad();
    if (!saved.length) return;
    turns = saved;
    note('Cuộc trò chuyện trước được giữ lại trên máy này. Bấm "Xoá" để bắt đầu lại.');
    saved.forEach(function (item) { bubble(item.role, item.content, 'ca-restored'); });
  }

  /* /help ve may muc cua no: moi muc la mot modal Bootstrap (id="help-<id>") nen bam
     mui lieu `#<id>` tu "Đọc thêm" phai mo dum modal — trang /help khong can sua.
     Trên demo trang này là `/help.html` (mỗi trang một tệp) nên so sánh sau khi bỏ đuôi. */
  function openHelpTarget() {
    if (String(window.location.pathname || '').replace(/\.html$/, '') !== '/help') return;
    var id = String(window.location.hash || '').replace('#', '');
    if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(id)) return;
    var trigger = document.querySelector('.help-item[data-bs-target="#' + id + '"]');
    if (!trigger) return;
    try { trigger.click(); } catch (e) { /* Bootstrap chưa nạp: để nguyên trang /help */ }
  }

  restore();
  if (window.addEventListener) window.addEventListener('load', openHelpTarget);

  toggle.addEventListener('click', function () { setOpen(!root.classList.contains('open')); });
  closeBtn.addEventListener('click', function () { setOpen(false); });
  clearBtn.addEventListener('click', function () {
    if (source) { source.close(); source = null; }
    stopDemo();
    turns = [];
    try { window.localStorage.removeItem(STORE_KEY); } catch (e) { /* bỏ, không có kho */ }
    suggestionsLoaded = false;
    setBusy(false);
    while (log.firstChild) log.removeChild(log.firstChild);
    clearChips();
    loadSuggestions();
  });

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (ask(input.value)) input.value = '';
  });

  document.addEventListener('keydown', function (event) {
    if (event.ctrlKey && event.altKey && (event.key === 'h' || event.key === 'H')) {
      event.preventDefault();
      setOpen(!root.classList.contains('open'));
    }
  });

  window.ChatAssistant = { open: function () { setOpen(true); }, close: function () { setOpen(false); } };
})();
