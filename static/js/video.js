/* Trang Video AI (#47) kiểu HeyGen: soạn dàn ý sửa được, dựng video, thư viện lưới. */
(function (window) {
  'use strict';
  if (window.__videoWired) return;
  window.__videoWired = true;

  var POLL_MS = 2000, POLL_MAX_MS = 10000;
  var ACTIVE_JOB_KEY = 'soft-math-video-job', busy = false;
  var doc = window.document;
  function catalog() {
    try { return JSON.parse(doc.getElementById('video-catalog').textContent); } catch (e) { return null; }
  }
  var CAT = catalog() || {languages: [], rates: ['+0%'], aspects: [], themes: [],
                                      max_scenes: 8, max_bullets: 3};
  var scenes = [];
  var library = [];
  var chatHistory = [], chatState = {}, selectedImages = [];

  function el(id) { return doc.getElementById(id); }
  /* Trang chia mỗi vùng dữ liệu một tab (templates/video.html): sau khi máy chủ trả về thứ
     người dùng đang chờ thì bật tới vùng đó, còn tiến trình/trạng thái nằm ngoài dải tab.
     Nút tab dùng data-bs-toggle nên Bootstrap bắt delegate trên document — click() là đủ. */
  function showTab(buttonId) {
    var b = el(buttonId);
    if (b && !b.classList.contains('active')) b.click();
  }
  function token() {
    var form = el('video-form');
    if (!form) return '';
    var n = form.querySelector('[name="csrf_token"]');
    return n ? n.value : (form.getAttribute('data-csrf-token') || '');
  }
  function rememberJob(jobId, mode) {
    try {
      window.sessionStorage.setItem(ACTIVE_JOB_KEY, JSON.stringify({id: jobId, mode: mode}));
    } catch (error) {
      setStatus('Không lưu được trạng thái tác vụ trong trình duyệt; đừng tải lại trang lúc này.',
                'warning');
    }
  }
  function forgetJob() {
    try { window.sessionStorage.removeItem(ACTIVE_JOB_KEY); }
    catch (error) { setStatus('Không xóa được trạng thái tác vụ đã lưu.', 'warning'); }
  }
  function restoreJob() {
    try {
      var saved = JSON.parse(window.sessionStorage.getItem(ACTIVE_JOB_KEY) || 'null');
      return saved && saved.id && (saved.mode === 'draft' || saved.mode === 'render')
        ? saved : null;
    } catch (error) {
      setStatus('Không thể khôi phục trạng thái Video AI đã lưu.', 'warning');
      return null;
    }
  }
  /* Bản demo (GitHub Pages) không có máy chủ của hệ thống: dựng dàn ý, tạo video, đọc
     thư viện đều chết. Có cờ DEMO_AI_MESSAGE thì trả ngay câu giải thích — các chỗ gọi
     vốn in `data.message` khi việc không thành nên người xem thấy lý do thật, không phải
     hàng chữ "Không gửi được yêu cầu". Ứng dụng thật không có cờ này nên y hệt như trước. */
  function demoAiText() {
    return window.AIWait ? window.AIWait.demoText() : '';
  }
  function post(url, body) {
    var demoText = demoAiText();
    if (demoText) {
      return Promise.resolve({status: 200,
        data: {ok: false, error: 'demo_static', message: demoText}});
    }
    return window.fetch(url, {
      method: 'POST', credentials: 'same-origin',
      headers: {'Content-Type': 'application/json', 'X-Requested-With': 'fetch',
                'X-CSRF-Token': token()},
      body: JSON.stringify(body || {})
    }).then(function (r) { return r.json().then(function (d) { return {status: r.status, data: d}; }); });
  }
  function get(url) {
    var demoText = demoAiText();
    if (demoText) {
      /* {videos: []} cho thư viện, {job: {status: 'error'}} để vòng theo dõi dừng lại. */
      return Promise.resolve({videos: [], job: {status: 'error', message: demoText}});
    }
    return window.fetch(url, {credentials: 'same-origin', headers: {'X-Requested-With': 'fetch'}})
      .then(function (r) {
        return r.json().then(function (data) {
          if (!r.ok) {
            var error = new Error((data && data.message) || 'Không lấy được trạng thái video.');
            error.status = r.status;
            throw error;
          }
          return data;
        });
      });
  }
  function setStatus(text, kind) {
    var s = el('video-status');
    if (!s) return;
    s.hidden = false;
    s.className = 'mt-3 mb-2 alert alert-' + (kind || 'info');
    s.textContent = text;
  }
  function setProgress(pct) {
    var wrap = el('video-progress-wrap'), bar = el('video-progress');
    var value = Math.max(0, Math.min(100, pct));
    if (wrap) wrap.hidden = false;
    if (bar) {
      bar.style.width = value + '%';
      bar.setAttribute('aria-valuenow', String(value));
    }
  }
  function setBusy(state) {
    busy = state;
    var d = el('video-draft'), b = el('video-submit'), form = el('video-form');
    if (d) d.disabled = state;
    if (b) { b.disabled = state; b.textContent = state ? 'Đang tạo…' : 'Tạo video'; }
    if (form) {
      var fieldset = form.querySelector('fieldset');
      if (fieldset) fieldset.disabled = state || form.getAttribute('data-enabled') === 'false';
    }
    var controls = doc.querySelectorAll(
      '#video-outline input, #video-outline textarea, #video-outline button'
    );
    for (var i = 0; i < controls.length; i++) controls[i].disabled = state;
  }

  /* ---- composer selects ---- */
  function fill(select, items, value) {
    if (!select) return;
    while (select.firstChild) select.removeChild(select.firstChild);
    items.forEach(function (it) {
      var o = doc.createElement('option');
      o.value = it.id !== undefined ? it.id : it.code;
      o.textContent = it.label;
      select.appendChild(o);
    });
    if (value !== undefined) select.value = value;
  }
  function voicesFor(lang) {
    for (var i = 0; i < CAT.languages.length; i++) {
      if (CAT.languages[i].code === lang) return CAT.languages[i].voices || [];
    }
    return (CAT.languages[0] || {}).voices || [];
  }
  function rebuildVoices() {
    var lang = (el('video-language') || {}).value || 'vi';
    fill(el('video-voice'), voicesFor(lang).map(function (v) { return {id: v.id, label: v.label}; }));
  }
  function initComposer() {
    fill(el('video-language'), CAT.languages.map(function (l) { return {id: l.code, label: l.label}; }), 'vi');
    fill(el('video-rate'), CAT.rates.map(function (r) { return {id: r, label: r === '+0%' ? 'Bình thường' : r}; }), '+0%');
    fill(el('video-aspect'), CAT.aspects, '16:9');
    fill(el('video-theme'), CAT.themes, 'navy');
    fill(el('video-length'), CAT.lengths || [{id: 'auto', label: 'Tự động'}], 'auto');
    fill(el('video-visual'), CAT.visuals || [{id: 'slide', label: 'Slide chữ'}], 'slide');
    fill(el('video-music'), CAT.music || [{id: 'none', label: 'Không nhạc'}], 'calm');
    renderMediaNote();
    rebuildVoices();
    var lang = el('video-language');
    if (lang) lang.addEventListener('change', rebuildVoices);
  }
  /* Ảnh/clip AI cần khoá Gemini: chưa có thì nói rõ ngay ở khung cấu hình, và cảnh chọn
     ảnh/clip AI sẽ tự dùng slide khi dựng (máy chủ lùi về, không hỏng video). */
  function renderMediaNote() {
    var n = el('video-media-note'); if (!n) return;
    var m = CAT.media || {};
    if (!m.ready) {
      n.className = 'small mt-2 mb-0 text-warning';
      n.textContent = 'Ảnh AI và Video AI cần khoá Gemini API (tệp gemini_api_key.txt trong thư mục khoá). ' +
        'Chưa có khoá thì các cảnh đó tự dùng slide chữ.';
      return;
    }
    var u = m.usage || {}, l = m.limits || {};
    n.className = 'small mt-2 mb-0 text-muted';
    n.textContent = 'Tháng này đã dùng ' + (u.images || 0) + '/' + (l.images_per_month || 0) + ' ảnh AI và ' +
      (u.clips || 0) + '/' + (l.clips_per_month || 0) + ' clip video AI (tối đa ' + (l.clips_per_video || 0) +
      ' clip mỗi video).';
  }
  function readOptions() {
    return {
      length: (el('video-length') || {}).value || 'auto',
      visual: (el('video-visual') || {}).value || 'slide',
      music: (el('video-music') || {}).value || 'calm',
      transitions: !!(el('video-transitions') || {}).checked,
      language: (el('video-language') || {}).value || 'vi',
      voice: (el('video-voice') || {}).value || '',
      rate: (el('video-rate') || {}).value || '+0%',
      aspect: (el('video-aspect') || {}).value || '16:9',
      theme: (el('video-theme') || {}).value || 'navy',
      captions: !!(el('video-captions') || {}).checked,
      avatar: !!(el('video-avatar') || {}).checked
    };
  }
  function readTopic() {
    return ((el('video-topic') || {}).value || '').trim();
  }

  /* ---- outline editor ---- */
  function renderOutline() {
    var box = el('video-scenes');
    if (!box) return;
    while (box.firstChild) box.removeChild(box.firstChild);
    scenes.forEach(function (sc, i) {
      var card = doc.createElement('div');
      card.className = 'border rounded p-3 mb-2';
      card.setAttribute('data-idx', i);
      var head = doc.createElement('div');
      head.className = 'd-flex justify-content-between align-items-center mb-2';
      var label = doc.createElement('span');
      label.className = 'fw-semibold';
      label.textContent = 'Cảnh ' + (i + 1);
      var tools = doc.createElement('div');
      tools.className = 'btn-group btn-group-sm';
      [['up', '↑'], ['down', '↓'], ['remove', 'Xóa']].forEach(function (t) {
        var b = doc.createElement('button');
        b.type = 'button'; b.className = 'btn btn-outline-secondary video-scene-' + t[0];
        b.textContent = t[1]; b.setAttribute('data-idx', i);
        tools.appendChild(b);
      });
      head.appendChild(label); head.appendChild(tools);
      var title = doc.createElement('input');
      title.type = 'text'; title.className = 'form-control form-control-sm mb-2 video-scene-title';
      title.placeholder = 'Tiêu đề cảnh'; title.maxLength = 120; title.value = sc.title || '';
      title.setAttribute('data-idx', i);
      var narr = doc.createElement('textarea');
      narr.className = 'form-control form-control-sm mb-2 video-scene-narration';
      narr.rows = 3; narr.placeholder = 'Lời đọc thành tiếng'; narr.value = sc.narration || '';
      narr.setAttribute('data-idx', i);
      var bul = doc.createElement('textarea');
      bul.className = 'form-control form-control-sm video-scene-bullets';
      bul.rows = 3; bul.placeholder = 'Mỗi ý một dòng (tối đa ' + CAT.max_bullets + ')';
      bul.value = (sc.bullets || []).join('\n');
      bul.setAttribute('data-idx', i);
      var image = doc.createElement('input');
      image.type = 'hidden'; image.className = 'video-scene-image'; image.value = sc.image_data || '';
      var row = doc.createElement('div'); row.className = 'row g-2 mt-1 align-items-start';
      var c1 = doc.createElement('div'); c1.className = 'col-md-4';
      var vis = doc.createElement('select');
      vis.className = 'form-select form-select-sm video-scene-visual'; vis.setAttribute('data-idx', i);
      vis.setAttribute('aria-label', 'Kiểu hình của cảnh ' + (i + 1));
      (CAT.visuals || []).forEach(function (v) {
        var o = doc.createElement('option'); o.value = v.id; o.textContent = v.label; vis.appendChild(o);
      });
      vis.value = sc.visual || (el('video-visual') || {}).value || 'slide';
      c1.appendChild(vis);
      var gen = doc.createElement('button');
      gen.type = 'button'; gen.className = 'btn btn-outline-primary btn-sm mt-2 video-scene-genimg';
      gen.setAttribute('data-idx', i); gen.textContent = sc.image_data ? 'Sinh lại ảnh AI' : 'Sinh ảnh AI xem trước';
      gen.disabled = !(CAT.media || {}).ready;
      c1.appendChild(gen);
      if (sc.image_data) {
        var pv = doc.createElement('img');
        pv.className = 'img-fluid rounded mt-2 d-block'; pv.style.maxHeight = '120px';
        pv.alt = 'Ảnh của cảnh ' + (i + 1); pv.src = sc.image_data;
        c1.appendChild(pv);
        var drop = doc.createElement('button');
        drop.type = 'button'; drop.className = 'btn btn-link btn-sm p-0 text-danger video-scene-dropimg';
        drop.setAttribute('data-idx', i); drop.textContent = 'Bỏ ảnh';
        c1.appendChild(drop);
      }
      var c2 = doc.createElement('div'); c2.className = 'col-md-8';
      var vp = doc.createElement('textarea');
      vp.className = 'form-control form-control-sm video-scene-prompt'; vp.rows = 3; vp.maxLength = 600;
      vp.placeholder = 'Mô tả hình cho AI (nên viết tiếng Anh): chủ thể, bối cảnh, ánh sáng, góc máy…';
      vp.value = sc.visual_prompt || ''; vp.setAttribute('data-idx', i);
      vp.setAttribute('aria-label', 'Mô tả hình của cảnh ' + (i + 1));
      c2.appendChild(vp);
      row.appendChild(c1); row.appendChild(c2);
      card.appendChild(head); card.appendChild(title); card.appendChild(narr); card.appendChild(bul);
      card.appendChild(row); card.appendChild(image);
      box.appendChild(card);
    });
    var outline = el('video-outline');
    if (outline) outline.hidden = scenes.length === 0;
    var hint = el('video-outline-hint');
    if (hint) hint.hidden = scenes.length > 0;
    var add = el('video-add-scene');
    if (add) add.disabled = scenes.length >= CAT.max_scenes;
  }
  function syncScene(idx) {
    var card = doc.querySelector('#video-scenes .border[data-idx="' + idx + '"]');
    if (!card) return;
    var t = card.querySelector('.video-scene-title');
    var n = card.querySelector('.video-scene-narration');
    var b = card.querySelector('.video-scene-bullets');
    var image = card.querySelector('.video-scene-image');
    var vis = card.querySelector('.video-scene-visual');
    var vp = card.querySelector('.video-scene-prompt');
    scenes[idx] = {
      visual: vis ? vis.value : 'slide',
      visual_prompt: vp ? vp.value : '',
      title: t ? t.value : '',
      narration: n ? n.value : '',
      bullets: b ? b.value.split('\n').map(function (s) { return s.trim(); })
        .filter(function (s) { return s; }).slice(0, CAT.max_bullets) : [],
      image_data: image ? image.value : ''
    };
  }
  function wireOutline() {
    var box = el('video-scenes');
    if (!box) return;
    box.addEventListener('input', function (ev) {
      var t = ev.target;
      var idx = t.getAttribute && t.getAttribute('data-idx');
      if (idx !== null && idx !== undefined &&
          /video-scene-(title|narration|bullets|prompt|visual)/.test(t.className)) syncScene(parseInt(idx, 10));
    });
    box.addEventListener('change', function (ev) {
      var t = ev.target;
      if (t.classList && t.classList.contains('video-scene-visual')) syncScene(parseInt(t.getAttribute('data-idx'), 10));
    });
    box.addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('button') : null;
      if (!b) return;
      var idx = parseInt(b.getAttribute('data-idx'), 10);
      if (b.classList.contains('video-scene-genimg')) { genSceneImage(idx, b); return; }
      if (b.classList.contains('video-scene-dropimg')) { syncScene(idx); scenes[idx].image_data = ''; renderOutline(); return; }
      if (b.classList.contains('video-scene-remove')) scenes.splice(idx, 1);
      else if (b.classList.contains('video-scene-up') && idx > 0) {
        scenes.splice(idx - 1, 0, scenes.splice(idx, 1)[0]);
      } else if (b.classList.contains('video-scene-down') && idx < scenes.length - 1) {
        scenes.splice(idx + 1, 0, scenes.splice(idx, 1)[0]);
      } else return;
      renderOutline();
    });
    var add = el('video-add-scene');
    if (add) add.addEventListener('click', function () {
      if (scenes.length >= CAT.max_scenes) return;
      scenes.push({title: '', narration: '', bullets: [], visual: (el('video-visual') || {}).value || 'slide'});
      renderOutline();
    });
  }

  /* Sinh trước ảnh AI cho một cảnh: người dùng xem, giữ hoặc sinh lại trước khi dựng — đỡ tốn
     lượt hơn dựng cả video rồi mới thấy ảnh không hợp. */
  function genSceneImage(idx, btn) {
    syncScene(idx);
    if (demoAiText()) { setStatus(demoAiText(), 'info'); return; }
    btn.disabled = true; var old = btn.textContent; btn.textContent = 'Đang sinh ảnh…';
    post('/video/scene-image', {scene: scenes[idx], aspect: (el('video-aspect') || {}).value || '16:9'})
      .then(function (r) {
        if (r.data && r.data.ok) {
          scenes[idx].image_data = r.data.image_data;
          if (scenes[idx].visual === 'slide') scenes[idx].visual = 'image';
          if (r.data.media) { CAT.media = r.data.media; renderMediaNote(); }
          renderOutline();
        } else {
          btn.disabled = false; btn.textContent = old;
          setStatus((r.data && r.data.message) || 'Chưa sinh được ảnh.', 'warning');
        }
      }).catch(function () { btn.disabled = false; btn.textContent = old; setStatus('Chưa sinh được ảnh.', 'danger'); });
  }
  function addChat(text, who) {
    var box = el('video-chat-messages'); if (!box) return null;
    var p = doc.createElement('div'); p.className = 'mb-2 ' + (who === 'user' ? 'text-end' : '');
    var span = doc.createElement('span'); span.className = 'd-inline-block rounded px-2 py-1 ' + (who === 'user' ? 'bg-primary text-white' : 'bg-white border');
    span.textContent = text; p.appendChild(span); box.appendChild(p); box.scrollTop = box.scrollHeight;
    return span;
  }
  /* Chữ máy về từng mẩu thì tô lại ĐÚNG bóng nói đang chờ, không thêm bóng mới: mỗi lần vẽ một
     bóng "đang suy nghĩ" rồi bỏ lại là người dùng thấy hai câu chồng nhau trong lịch sử. */
  function fillChat(node, text) {
    if (!node) return;
    node.textContent = String(text || '');
    var box = el('video-chat-messages');
    if (box) box.scrollTop = box.scrollHeight;
  }
  /* Đạo diễn trả về MỘT khối JSON nên giữa dòng phải che ngoặc nhọn, chỉ in phần chữ đọc được
     (`"reply": "…"` — khoá đứng đầu nên nó về sớm nhất). Chưa tới phần đọc được thì trả rỗng để
     bóng nói giữ nguyên câu chờ, đừng in nguyên văn `{"reply":` cho người dùng đoán. */
  function chatStreamText(full) {
    var s = String(full || '').replace(/```(?:json)?/gi, '');
    var m = s.match(/"reply"\s*:\s*"((?:[^"\\]|\\.)*)/);
    if (m) {
      return m[1].replace(/\\n/g, '\n').replace(/\\r/g, '').replace(/\\t/g, ' ')
                 .replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    }
    if (s.indexOf('{') >= 0) return '';
    return s.replace(/^\s+|\s+$/g, '');
  }
  function renderSuggestions(items) {
    var box = el('video-chat-suggestions'); if (!box) return;
    while (box.firstChild) box.removeChild(box.firstChild);
    var head = doc.createElement('option');
    head.value = '';
    head.textContent = (items || []).length ? '— Chọn gợi ý để nói tiếp —' : '— Chưa có gợi ý —';
    box.appendChild(head);
    (items || []).forEach(function (item) {
      var o = doc.createElement('option');
      o.value = String(item); o.textContent = String(item);
      box.appendChild(o);
    });
    box.value = '';
  }
  function applyChatPlan(plan) {
    plan = plan || {}; chatState = plan;
    if (plan.topic && el('video-topic')) el('video-topic').value = plan.topic;
    if (plan.language && el('video-language')) { el('video-language').value = plan.language; rebuildVoices(); }
  }
  function beginDraftFromChat() {
    var topic = readTopic();
    if (!topic) { setStatus('Cần có chủ đề trước khi bắt đầu.', 'warning'); return; }
    scenes = []; renderOutline(); setBusy(true); setProgress(0);
    var opt = readOptions(); post('/video/draft', {topic: topic, language: opt.language, length: opt.length, visual: opt.visual}).then(function (draft) {
      if (draft.data && draft.data.ok) { rememberJob(draft.data.job_id, 'draft'); poll(draft.data.job_id, 0, 'draft'); }
      else { setStatus((draft.data && draft.data.message) || 'Chưa soạn được dàn ý.', 'danger'); setBusy(false); }
    });
  }
  function sendChat(message) {
    message = String(message || (el('video-chat-input') || {}).value || '').trim();
    if (!message || busy) return;
    /* Bản demo: trả lời bằng câu giải thích ngay tại chỗ, không vẽ bóng nói "đang suy
       nghĩ" rồi bỏ treo đó vì chẳng có lượt nào chạy thật. */
    var demoText = demoAiText();
    if (demoText) {
      addChat(message, 'user');
      addChat(demoText, 'assistant');
      var demoInput = el('video-chat-input'); if (demoInput) demoInput.value = '';
      return;
    }
    busy = true;
    var input = el('video-chat-input'); if (input) { input.value = ''; input.disabled = true; }
    addChat(message, 'user');
    var bubble = addChat(window.AIWait.PLACEHOLDER_TEXT, 'assistant');
    var send = el('video-chat-send'); if (send) send.disabled = true;
    window.AIWait.show();          // lớp phủ chờ AI như "Trợ giúp" (static/js/ai_wait.js)
    chatHistory.push({role: 'user', content: message});
    function unlock() {
      busy = false; window.AIWait.hide();
      if (send) send.disabled = false;
      if (input) input.disabled = false;
    }
    /* Chữ hiện dần qua static/js/ai_stream.js thay vì chờ hết hàng chục giây mới in một cục.
       KHÔNG truyền `target`: client in nguyên văn từng mẩu, mà mẩu ở đây là JSON — bóng nói sẽ
       nhấp nháy dấu ngoặc. Trang tự tô chữ đã cắt qua `chatStreamText` ở mỗi nhịp. */
    window.AiStream.run({
      url: '/video/chat',
      /* CSRF BẮT BUỘC: `ai_stream.js` chỉ GỘP header nó tự đặt với header trang truyền, còn
         `_guard()` của route chặn thiếu `X-CSRF-Token` bằng 400 — quên một dòng là mọi câu hỏi
         chết mà bộ đếm thử không thấy (nó tự tay thêm header). */
      headers: {'X-CSRF-Token': token()},
      credentials: 'same-origin',
      body: {message: message, history: chatHistory.slice(-16), state: chatState, stream: 1},
      wait: false,          // lớp phủ AIWait đang do trang này mở, client không đụng tới
      onDelta: function (full) {
        window.AIWait.hide();      // lớp phủ phủ kín trang: còn giữ thì không thấy máy viết
        fillChat(bubble, chatStreamText(full));
      },
      onDone: function (text, meta) {
        unlock();
        var d = meta || {};
        var reply = d.reply || text || 'Mình đã cập nhật kế hoạch.';
        fillChat(bubble, reply);   // chữ máy chuẩn hoá (hoặc câu dự phòng) thay phần thô đang hiện
        chatHistory.push({role: 'assistant', content: reply});
        applyChatPlan(d.plan); renderSuggestions(d.suggestions);
        if (d.ready) { setStatus('Đã nhận xác nhận OK. Đang soạn dàn ý để bạn duyệt…', 'info'); beginDraftFromChat(); }
      },
      onError: function (msg) {
        unlock();
        fillChat(bubble, msg || 'Mất kết nối với trợ lý. Bạn thử lại nhé.');
      }
    });
  }
  function wireChat() {
    var send = el('video-chat-send'), input = el('video-chat-input');
    if (send) send.addEventListener('click', function () { sendChat(); });
    if (input) input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); sendChat(); } });
    /* Gợi ý của trợ lý giờ là ô chọn (select2): đổi lựa chọn = gửi đúng câu gợi ý đó. */
    var suggest = el('video-chat-suggestions');
    if (suggest) suggest.addEventListener('change', function () {
      var text = String(suggest.value || '');
      suggest.value = '';
      if (text) sendChat(text);
    });
    var picker = el('video-image-picker');
    if (picker) picker.addEventListener('change', function () {
      selectedImages = []; var previews = el('video-image-previews'); if (previews) previews.innerHTML = '';
      Array.prototype.slice.call(picker.files || []).slice(0, CAT.max_scenes).forEach(function (file) {
        var reader = new FileReader(); reader.onload = function (ev) {
          selectedImages.push(ev.target.result); var img = doc.createElement('img'); img.src = ev.target.result; img.alt = file.name; img.style.cssText = 'width:72px;height:48px;object-fit:cover;border-radius:4px'; if (previews) previews.appendChild(img);
          scenes.forEach(function (sc, i) { if (!sc.image_data && selectedImages[i]) sc.image_data = selectedImages[i]; }); renderOutline();
        }; reader.readAsDataURL(file);
      });
    });
  }

  /* ---- library grid + player ---- */
  /* Ô chọn video của thư viện: dựng từ đúng danh sách lưới đang hiển thị. Lưới vẫn giữ ảnh
     thu nhỏ, còn ô chọn lo việc "mở nhanh một video" — select2 do feature_select2.js sơn. */
  function renderLibraryPick() {
    var sel = el('video-library-pick');
    if (!sel) return;
    while (sel.firstChild) sel.removeChild(sel.firstChild);
    var head = doc.createElement('option');
    head.value = '';
    head.textContent = library.length ? '— Chọn video để xem —' : '— Chưa có video nào —';
    sel.appendChild(head);
    library.forEach(function (v) {
      var o = doc.createElement('option');
      o.value = v.file;
      o.textContent = (v.topic || v.file) + ' · ' + (v.scenes || 0) + ' cảnh';
      sel.appendChild(o);
    });
    sel.value = '';
  }
  function topicOfFile(file) {
    for (var i = 0; i < library.length; i += 1) {
      if (library[i].file === file) return library[i].topic || 'Video';
    }
    return 'Video';
  }
  function renderList(videos) {
    var box = el('video-list');
    if (!box) return;
    library = videos || [];
    renderLibraryPick();
    while (box.firstChild) box.removeChild(box.firstChild);
    if (!videos || !videos.length) {
      var p = doc.createElement('p');
      p.className = 'text-muted small'; p.id = 'video-empty';
      p.textContent = 'Chưa có video nào. Hãy tạo video đầu tiên.';
      box.appendChild(p); return;
    }
    videos.forEach(function (v) {
      var col = doc.createElement('div');
      col.className = 'col-sm-6 col-md-4'; col.setAttribute('data-file', v.file);
      var card = doc.createElement('div'); card.className = 'card h-100';
      var play = doc.createElement('button');
      play.type = 'button'; play.className = 'btn p-0 border-0 video-play';
      play.setAttribute('data-file', v.file); play.setAttribute('data-topic', v.topic || '');
      play.setAttribute('aria-label', 'Xem video');
      if (v.thumb) {
        var im = doc.createElement('img');
        im.className = 'card-img-top'; im.alt = '';
        im.src = '/video/thumb/' + encodeURIComponent(v.thumb);
        play.appendChild(im);
      } else {
        var ph = doc.createElement('div');
        ph.className = 'card-img-top bg-secondary d-flex align-items-center justify-content-center';
        ph.style.height = '140px'; ph.style.color = '#fff'; ph.style.fontSize = '2rem';
        ph.textContent = '▶';
        play.appendChild(ph);
      }
      var body = doc.createElement('div'); body.className = 'card-body py-2';
      var t = doc.createElement('div'); t.className = 'fw-semibold text-truncate'; t.textContent = v.topic || '';
      var m = doc.createElement('div'); m.className = 'small text-muted';
      m.textContent = (v.scenes || 0) + ' cảnh · ' + Math.round((v.size || 0) / 1024) + ' KB';
      body.appendChild(t); body.appendChild(m);
      var foot = doc.createElement('div'); foot.className = 'card-footer py-2 d-flex gap-2';
      var dl = doc.createElement('a');
      dl.className = 'btn btn-outline-secondary btn-sm'; dl.textContent = 'Tải';
      dl.href = '/video/file/' + encodeURIComponent(v.file); dl.setAttribute('download', '');
      var del = doc.createElement('button');
      del.type = 'button'; del.className = 'btn btn-outline-danger btn-sm video-delete';
      del.textContent = 'Xóa'; del.setAttribute('data-file', v.file);
      foot.appendChild(dl);
      if (v.srt) {
        var sub = doc.createElement('a');
        sub.className = 'btn btn-outline-secondary btn-sm'; sub.textContent = 'Phụ đề';
        sub.href = '/video/subtitle/' + encodeURIComponent(v.srt);
        foot.appendChild(sub);
      }
      foot.appendChild(del);
      card.appendChild(play); card.appendChild(body); card.appendChild(foot);
      col.appendChild(card); box.appendChild(col);
    });
  }
  function openPlayer(file, topic) {
    var ov = el('video-player-overlay'), vid = el('video-player'), ti = el('video-player-title');
    if (!ov || !vid) return;
    if (ti) ti.textContent = topic || 'Video';
    vid.src = '/video/file/' + encodeURIComponent(file);
    ov.style.display = 'flex';
    vid.play().catch(function () {});
  }
  function closePlayer() {
    var ov = el('video-player-overlay'), vid = el('video-player');
    if (vid) { vid.pause(); vid.removeAttribute('src'); vid.load(); }
    if (ov) ov.style.display = 'none';
  }

  /* ---- polling ---- */
  function pollDelay(n) {
    return Math.min(POLL_MS + Math.max(0, n - 5) * 1000, POLL_MAX_MS);
  }
  function poll(jobId, n, mode) {
    get('/video/job/' + encodeURIComponent(jobId)).then(function (d) {
      var j = (d && d.job) || {};
      setProgress(j.progress || 0);
      if (mode === 'draft') {
        if (j.status === 'draft_ready') {
          forgetJob();
          scenes = (j.scenes || []).map(function (s) {
            return {title: s.title || '', narration: s.narration || '', bullets: s.bullets || [],
                    image_data: s.image_data || '', visual: s.visual || '', visual_prompt: s.visual_prompt || ''};
          });
          scenes.forEach(function (scene, index) {
            if (!scene.image_data && selectedImages[index]) scene.image_data = selectedImages[index];
          });
          renderOutline(); setBusy(false); setProgress(100);
          showTab('video-tab-outline');
          setStatus('Dàn ý đã sẵn sàng. Hãy sửa rồi bấm Tạo video.', 'success');
          return;
        }
      } else if (j.status === 'done') {
        forgetJob();
        setStatus('Đã tạo video xong.', 'success'); setProgress(100); setBusy(false);
        get('/video/list').then(function (r) { renderList(r.videos); showTab('video-tab-library'); })
          .catch(function () {
            setStatus('Video đã được tạo nhưng thư viện chưa tải được. Tải lại trang để xem.',
                      'warning');
          });
        return;
      }
      if (j.status === 'error') {
        forgetJob();
        setStatus(j.message || 'Có lỗi xảy ra.', 'danger'); setBusy(false); return;
      }
      setStatus(j.message || 'Đang xử lý…', 'info');
      window.setTimeout(function () { poll(jobId, n + 1, mode); }, pollDelay(n));
    }).catch(function (error) {
      if (error && error.status === 404) {
        forgetJob();
        setStatus('Không tìm thấy trạng thái tác vụ. Hãy tải lại trang và kiểm tra thư viện video.',
                  'danger');
        setBusy(false);
        return;
      }
      setStatus('Mất kết nối khi kiểm tra tiến trình; sẽ tự thử lại.', 'warning');
      window.setTimeout(function () { poll(jobId, n + 1, mode); }, pollDelay(n));
    });
  }

  function wire() {
    initComposer();
    wireChat();
    wireOutline();
    /* Lượt nạp đầu: lưới video do máy chủ vẽ sẵn nên gom data-file/data-topic của chính nó
       để ô chọn "Chọn video để xem" dùng được ngay, không phải xin thêm dữ liệu. */
    var cards = doc.querySelectorAll('#video-list > div[data-file]');
    for (var c = 0; c < cards.length; c += 1) {
      var play = cards[c].querySelector('.video-play');
      library.push({file: cards[c].getAttribute('data-file'),
                    topic: play ? (play.getAttribute('data-topic') || '') : '',
                    scenes: 0});
    }
    renderLibraryPick();
    var pick = el('video-library-pick');
    if (pick) pick.addEventListener('change', function () {
      var file = String(pick.value || '');
      if (!file) return;
      openPlayer(file, topicOfFile(file));
    });
    var draft = el('video-draft');
    if (draft) draft.addEventListener('click', function () {
      if (busy) return;
      var topic = readTopic();
      if (!topic) { setStatus('Hãy nhập chủ đề cho video.', 'warning'); return; }
      scenes = [];
      renderOutline();
      setBusy(true); setStatus('Đang soạn dàn ý…', 'info'); setProgress(0);
      var opt = readOptions();
      post('/video/draft', {topic: topic, language: opt.language, length: opt.length, visual: opt.visual}).then(function (r) {
        if (r.data && r.data.ok && r.data.job_id) {
          rememberJob(r.data.job_id, 'draft');
          poll(r.data.job_id, 0, 'draft');
        }
        else { setStatus((r.data && r.data.message) || 'Chưa soạn được dàn ý.', 'danger'); setBusy(false); }
      }).catch(function () { setStatus('Không gửi được yêu cầu. Thử lại sau.', 'danger'); setBusy(false); });
    });
    var submit = el('video-submit');
    if (submit) submit.addEventListener('click', function () {
      if (busy) return;
      var topic = readTopic();
      if (!topic) { setStatus('Hãy nhập chủ đề cho video.', 'warning'); return; }
      scenes.forEach(function (_, i) { syncScene(i); });
      var usable = scenes.filter(function (s) { return (s.narration || '').trim(); });
      if (!usable.length) { setStatus('Dàn ý chưa có lời đọc cho cảnh nào.', 'warning'); return; }
      setBusy(true); setStatus('Đang gửi yêu cầu tạo video…', 'info'); setProgress(0);
      var body = {topic: topic, scenes: usable};
      var opt = readOptions();
      Object.keys(opt).forEach(function (k) { body[k] = opt[k]; });
      post('/video/create', body).then(function (r) {
        if (r.data && r.data.ok && r.data.job_id) {
          rememberJob(r.data.job_id, 'render');
          poll(r.data.job_id, 0, 'render');
        }
        else { setStatus((r.data && r.data.message) || 'Chưa tạo được video.', 'danger'); setBusy(false); }
      }).catch(function () { setStatus('Không gửi được yêu cầu. Thử lại sau.', 'danger'); setBusy(false); });
    });
    doc.addEventListener('click', function (ev) {
      var del = ev.target.closest ? ev.target.closest('.video-delete') : null;
      if (del) {
        post('/video/delete', {file: del.getAttribute('data-file')})
          .then(function (r) {
            if (r.data && r.data.ok) renderList(r.data.videos);
            else setStatus((r.data && r.data.message) || 'Không xóa được video.', 'danger');
          })
          .catch(function () { setStatus('Không gửi được yêu cầu xóa video.', 'danger'); });
        return;
      }
      var play = ev.target.closest ? ev.target.closest('.video-play') : null;
      if (play) { openPlayer(play.getAttribute('data-file'), play.getAttribute('data-topic')); return; }
      if (ev.target.closest && ev.target.closest('#video-player-close')) { closePlayer(); return; }
      if (ev.target === el('video-player-overlay')) closePlayer();
    });
    var pending = restoreJob();
    if (pending) {
      setBusy(true);
      setStatus('Đang khôi phục tiến trình Video AI…', 'info');
      poll(pending.id, 0, pending.mode);
    }
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', wire);
  else wire();
})(window);
