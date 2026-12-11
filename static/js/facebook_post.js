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
  function demo() { return !!window.DEMO_TRACKING_URL; }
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
    box.appendChild(el('div', null, text));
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
    if (!log) return;
    var placeholder = log.querySelector('p.text-muted');
    if (placeholder) log.removeChild(placeholder);
    log.appendChild(bubble(role, text));
    log.scrollTop = log.scrollHeight;
  }
  function chatStatus(text) {
    var s = byId('facebook-post-chat-status');
    if (s) s.textContent = text || '';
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
    appendBubble('assistant', window.AIWait.PLACEHOLDER_TEXT);
    if (input) { input.value = ''; input.disabled = true; }
    /* Trước đây chỉ có dòng chữ nhỏ dưới ô nhập báo "đang suy nghĩ"; nay dùng đúng
       lớp phủ tiến trình của "Trợ giúp" (static/js/ai_wait.js). */
    window.AIWait.show();
    post(BASE + '/chat', {draft_id: currentDraft.id, message: message})
      .then(function (r) {
        chatting = false;
        window.AIWait.hide();
        if (btn) { btn.disabled = false; btn.textContent = 'Gửi'; }
        if (input) input.disabled = false;
        if (r.data && r.data.ok) {
          appendBubble('assistant', r.data.reply || '');
          chatStatus(r.data.updated ? 'Đã cập nhật bài đăng theo lượt trao đổi này.'
                                    : 'Trợ lý vừa trả lời; bài đăng giữ nguyên.');
          if (r.data.draft) renderDraft(r.data.draft);
          clearStatus();
          loadDrafts();
        } else {
          chatStatus((r.data && r.data.message) || 'Chưa trả lời được lượt này. Thử lại sau.');
        }
      })
      .catch(function () {
        chatting = false;
        window.AIWait.hide();
        if (btn) { btn.disabled = false; btn.textContent = 'Gửi'; }
        if (input) input.disabled = false;
        chatStatus('Không gửi được câu hỏi. Kiểm tra kết nối rồi thử lại.');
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
        if (busy) return;
        var topic = val('facebook-post-topic');
        if (!topic) { setStatus('Hãy nhập chủ đề bài đăng.', 'warning'); return; }
        busy = true;
        var btn = byId('facebook-post-generate');
        if (btn) { btn.disabled = true; btn.textContent = 'Đang tạo…'; }
        setStatus('Đang soạn bài đăng…', 'info');
        post(BASE + '/generate', {
          topic: topic,
          desire: val('facebook-post-desire'),
          tone: toneSelect ? toneSelect.value : 'than_thien',
          audience: val('facebook-post-audience')
        }).then(function (r) {
          busy = false;
          if (btn) { btn.disabled = false; btn.textContent = 'Tạo bài đăng'; }
          if (r.data && r.data.ok && r.data.draft) {
            clearStatus();
            renderDraft(r.data.draft);
            chatStatus('');
            loadDrafts();
            showTab('facebook-post-tab-post');
          } else fail(r, 'Chưa tạo được bài đăng. Thử lại sau.');
        }).catch(function () {
          busy = false;
          if (btn) { btn.disabled = false; btn.textContent = 'Tạo bài đăng'; }
          fail(null, 'Chưa tạo được bài đăng. Kiểm tra kết nối rồi thử lại.');
        });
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
