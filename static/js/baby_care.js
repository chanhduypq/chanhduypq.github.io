/* Trang "Mẹ và bé" (công khai): cẩm nang tĩnh theo nhóm tuổi + hỏi đáp AI.
   Mọi nội dung động (cẩm nang, câu trả lời AI) dựng bằng createElement/textContent,
   không innerHTML — tránh XSS từ dữ liệu JSON/AI. */
(function (window) {
  'use strict';
  if (window.__babyCareWired) return;
  window.__babyCareWired = true;

  /* common.js nap TRƯỚC mọi script module (base/head.html) và đưa hàm chung `safeHref`;
     nhánh dự phòng chỉ nhận http/https, dùng cho trường hợp tệp cache cũ chưa có hàm. */
  var guardHref = (typeof window !== 'undefined' && window.safeHref) || function (u) {
    return /^https?:\/\//i.test(String(u === null || u === undefined ? '' : u).trim())
      ? String(u).trim() : '';
  };
  var doc = window.document;
  var busy = false;
  var chatHistory = [];
  var TOPIC_ORDER = ['an_uong', 'ngu_nghi', 'van_dong', 've_sinh', 'suc_khoe',
                     'dau_hieu_di_kham'];
  var TOPIC_LABELS = {
    an_uong: 'Ăn uống', ngu_nghi: 'Ngủ nghỉ', van_dong: 'Vận động',
    ve_sinh: 'Vệ sinh', suc_khoe: 'Sức khỏe / Tiêm chủng',
    dau_hieu_di_kham: 'Dấu hiệu cần đi khám'
  };

  function token() {
    var n = doc.getElementById('baby-care-csrf');
    if (n && n.value) return n.value;
    var form = doc.getElementById('baby-care-form');
    return form ? (form.getAttribute('data-csrf-token') || '') : '';
  }
  function fetchJson(url) {
    return window.fetch(url, {credentials: 'same-origin',
      headers: {'X-Requested-With': 'fetch'}})
      .then(function (r) { return r.json(); });
  }

  function get(url) {
    if (window.DEMO_STATIC_DATA) {
      var local = staticPayload(url);
      if (local) return local;
    }
    return fetchJson(url);
  }

  /* Bản demo tĩnh (GitHub Pages) không chạy Flask nên `/articles` trả 404 và thư viện báo
     "Không tải được thư viện bài viết.". Tool xuất trang đặt cạnh trang này ba loại tệp —
     `articles.json` (chỉ mục cả kho, đã sắp theo đúng thứ tự máy chủ), `article/<id>.json`
     (toàn văn một bài) và `band/<key>.json` (cẩm nang) — rồi bật `window.DEMO_STATIC_DATA`.
     Lọc nhóm tuổi / chủ đề và phân trang vì thế chạy trong trình duyệt, kết quả vẫn là bài
     thật của kho. Tìm chữ tự do quét tiêu đề + tóm tắt (thân bài nằm ở tệp riêng).
     Ở hệ thống có máy chủ cờ không tồn tại, `get()` gọi API y như cũ. */
  var staticIndex = null;

  function pathOf(url) {
    var i = url.indexOf('?');
    return i < 0 ? url : url.slice(0, i);
  }
  function loadStaticIndex() {
    if (staticIndex) return Promise.resolve(staticIndex);
    return fetchJson('/me-va-be/articles.json').then(function (d) {
      staticIndex = d || {};
      return staticIndex;
    });
  }
  function staticPayload(url) {
    var path = pathOf(url);
    if (path === '/me-va-be/articles') {
      var params = new window.URLSearchParams(url.slice(path.length + 1));
      var band = params.get('band') || '';
      var topic = params.get('topic') || '';
      var needle = (params.get('q') || '').replace(/^\s+|\s+$/g, '').toLowerCase();
      var limit = parseInt(params.get('limit'), 10) || 0;
      var offset = parseInt(params.get('offset'), 10) || 0;
      return loadStaticIndex().then(function (idx) {
        var rows = (idx.articles || []).filter(function (a) {
          if (band && a.age_band !== band) return false;
          if (topic && a.chu_de !== topic) return false;
          if (needle && String(a.tieu_de || '').toLowerCase().indexOf(needle) < 0 &&
              String(a.tom_tat || '').toLowerCase().indexOf(needle) < 0) return false;
          return true;
        });
        return {ok: true, total: rows.length, bands: idx.bands || [],
                topic_labels: idx.topic_labels || {}, disclaimer: idx.disclaimer,
                articles: limit > 0 ? rows.slice(offset, offset + limit)
                                    : rows.slice(offset)};
      });
    }
    if (path.indexOf('/me-va-be/article/') === 0) {
      return fetchJson('/me-va-be/article/' +
                 encodeURIComponent(path.slice('/me-va-be/article/'.length)) + '.json');
    }
    if (path.indexOf('/me-va-be/band/') === 0) {
      return fetchJson('/me-va-be/band/' +
                 encodeURIComponent(path.slice('/me-va-be/band/'.length)) + '.json');
    }
    return null;
  }
  /* Bản demo (GitHub Pages) không có máy chủ của hệ thống: việc đọc bài đã chạy bằng tệp
     JSON xuất sẵn, riêng câu hỏi cho trợ lý thì không. Có cờ DEMO_AI_MESSAGE thì trả lời
     ngay tại khung chat bằng câu giải thích, đừng gọi `/me-va-be/ask` rồi bắt người xem
     chờ một bóng nói "đang suy nghĩ" treo lại. Ứng dụng thật không có cờ này nên y hệt. */
  function demoAiText() {
    return window.AIWait ? window.AIWait.demoText() : '';
  }
  /* Lời POST một khối đã nhường chỗ cho `window.AiStream.run` (xem `askAssistant`): cùng một ô ẩn
     `#baby-care-csrf` nay là chỗ duy nhất trang lấy mã chống giả mạo, khỏi hai nơi tự thêm header. */
  function setStatus(text, kind) {
    var s = doc.getElementById('baby-care-status');
    if (!s) return;
    s.hidden = false;
    s.className = 'mt-3 mb-2 alert alert-' + (kind || 'info');
    s.textContent = text;
  }
  function clearStatus() {
    var s = doc.getElementById('baby-care-status');
    if (s) { s.hidden = true; s.textContent = ''; }
  }
  function setBusy(state) {
    busy = state;
    var b = doc.getElementById('baby-care-ask-btn');
    if (b) { b.disabled = state; b.textContent = state ? 'Đang trả lời…' : 'Hỏi'; }
  }
  /* Trang chia mỗi vùng dữ liệu một tab (templates/baby_care.html): mở bài viết thì đưa
     người dùng sang vùng "Bài viết chi tiết". Nút tab dùng data-bs-toggle nên Bootstrap bắt
     delegate trên document — click() là đủ, không cần nạp thêm thư viện. */
  function showTab(buttonId) {
    var b = doc.getElementById(buttonId);
    if (b && !b.classList.contains('active')) b.click();
  }

  function renderHandbook(band, labels) {
    var box = doc.getElementById('baby-care-handbook');
    if (!box || !band) return;
    while (box.firstChild) box.removeChild(box.firstChild);
    var title = doc.createElement('h2');
    title.className = 'h5';
    title.textContent = 'Cẩm nang: ' + (band.label || '');
    box.appendChild(title);
    var topics = band.topics || {};
    TOPIC_ORDER.forEach(function (key) {
      var bullets = topics[key];
      if (!bullets || !bullets.length) return;
      var h = doc.createElement('h3');
      h.className = 'h6 mt-3';
      h.textContent = (labels && labels[key]) || TOPIC_LABELS[key] || key;
      box.appendChild(h);
      var ul = doc.createElement('ul');
      ul.className = 'mb-2';
      bullets.forEach(function (text) {
        var li = doc.createElement('li');
        li.textContent = String(text);
        ul.appendChild(li);
      });
      box.appendChild(ul);
    });
  }

  function loadBand(key) {
    if (!key) return;
    get('/me-va-be/band/' + encodeURIComponent(key)).then(function (d) {
      if (d && d.ok && d.band) renderHandbook(d.band, d.topic_labels);
      else setStatus((d && d.message) || 'Không tải được cẩm nang.', 'danger');
    }).catch(function () {
      setStatus('Không tải được cẩm nang. Thử lại sau.', 'danger');
    });
  }

  function appendChat(role, text, disclaimer) {
    var box = doc.getElementById('baby-care-answer');
    if (!box) return null;
    if (box.querySelector('.text-muted')) box.textContent = '';
    var item = doc.createElement('div');
    item.className = 'mb-2 ' + (role === 'user' ? 'text-end' : '');
    var label = doc.createElement('strong');
    label.className = 'small';
    label.textContent = role === 'user' ? 'Bạn' : 'Trợ lý Mẹ và bé';
    var message = doc.createElement('div');
    message.className = 'border rounded p-2';
    message.style.whiteSpace = 'pre-wrap';
    message.textContent = text || '';
    item.appendChild(label); item.appendChild(message);
    if (role !== 'user') attachDisclaimer(item, disclaimer);
    box.appendChild(item);
    box.scrollTop = box.scrollHeight;
    return {item: item, text: message};
  }

  /* Khuyến cáo y khoa dính vào chính bóng nói của trợ lý (một nguồn chữ, một chỗ gắn). Bản stream
     gọi nó ở khung cuối vì lúc bắt đầu chưa biết máy có trả lời được không. */
  function attachDisclaimer(item, text) {
    if (!item || !text || item.querySelector('[role="note"]')) return;
    var note = doc.createElement('p');
    note.className = 'alert alert-warning small mt-2 mb-0';
    note.setAttribute('role', 'note');
    note.textContent = text;
    item.appendChild(note);
  }

  /* Chữ đang chảy phải là chữ người đọc dùng được: model thỉnh thoảng bọc lời khuyên bằng khối
     ```markdown```, để nguyên thì cha mẹ đang lo lắng thấy ba dấu gạch ngang giữa câu. Khối chưa
     đóng thì GIẤU cả phần sau dấu mở (đang viết dở), khối đã đóng thì giữ nội dung, bỏ ký hiệu. */
  function plainAnswer(text) {
    var s = String(text || '');
    var open = s.indexOf('```');
    if (open < 0) return s;
    var close = s.indexOf('```', open + 3);
    if (close < 0) return s.slice(0, open);
    return s.slice(0, open) +
           s.slice(open + 3, close).replace(/^[A-Za-z]+\n/, '') +
           s.slice(close + 3);
  }

  function scrollChat() {
    var box = doc.getElementById('baby-care-answer');
    if (box) box.scrollTop = box.scrollHeight;
  }

  /* MỘT lượt hỏi trợ lý, DUY NHẤT một lời gọi mạng, dùng chung cho hai đường:
     - Ứng dụng trên máy: POST `/me-va-be/ask` với `stream: 1` -> SSE khung JSON
       (`services/ai_stream.py`), chữ hiện dần như ChatGPT thay vì in một lần sau 20–60 giây.
     - Bản Pages (GitHub Pages không chạy Flask): `/ask` không tồn tại, nên đưa `messages` để
       `ai_stream.js` tự hỏi cầu nối Worker; lời dẫn hệ thống lấy từ `/ai-prompts.json` — tệp do bộ
       xuất trang chép nguyên chữ đang chạy trong Python ra, viết lại lời dẫn bằng JS thì hai bản
       lệch nhau ngay lần sửa luật trình bày đầu tiên.
     Cổng demo đặt TRƯỚC cả bóng nói chờ: vẽ bong bóng "đang suy nghĩ" rồi mới biết là trang tĩnh
     thì người xem có một khối treo giữa trang không ai gỡ. */
  function askAssistant(question, ageBand) {
    var body = {question: question, age_band: ageBand || '',
                history: chatHistory.slice(-8), stream: 1};
    var messages = null;
    var demoText = demoAiText();

    if (demoText) {
      if (!window.AiStream || !window.AiStream.bridgeReady()) {
        appendChat('assistant', demoText);
        return;
      }
      window.AiStream.systemPrompt('baby_care_ask', function (sys) {
        if (!sys) {          // bản xuất thiếu tệp lời dẫn -> nói đúng sự thật, đừng đoán càn
          appendChat('assistant', demoText);
          return;
        }
        messages = [{role: 'system', content: sys}]
          .concat(chatHistory.slice(-8))
          .concat([{role: 'user', content: question}]);
        run();
      });
      return;
    }
    run();

    function run() {
      var row = appendChat('assistant', window.AIWait.PLACEHOLDER_TEXT);
      if (!row) return;
      setBusy(true);
      window.AIWait.show();       // lớp phủ chờ AI như "Trợ giúp" (static/js/ai_wait.js)
      window.AiStream.run({
        url: '/me-va-be/ask',
        /* `headers` là BẮT BUỘC: `ai_stream.js` chỉ GỘP header của nó với header module truyền, còn
           route chặn bằng `X-CSRF-Token`. Quên một dòng là mọi câu hỏi chết ở 400 mà test không thấy. */
        headers: {'X-CSRF-Token': token()},
        body: body,
        messages: messages,
        target: row.text,
        raw: true,            // trang này nói không với innerHTML: chữ AI chỉ là văn bản thô
        wait: false,          // lớp phủ AIWait đang do trang này mở, client không đụng tới
        /* Lớp phủ PHẢI gỡ ngay mẩu đầu: nó phủ kín trang thì người dùng chỉ thấy màn chờ, không
           thấy máy viết từng chữ bên dưới. */
        onDelta: function (full) {
          window.AIWait.hide();
          row.text.textContent = plainAnswer(full);
          scrollChat();
        },
        onDone: function (text, meta) {
          setBusy(false);
          window.AIWait.hide();
          meta = meta || {};
          if (meta.ok === false) {
            /* Máy không trả lời được: khung cuối mang đúng khối lỗi route JSON từng trả, nên vẽ lại
               chữ ấy thay vì để bóng nói treo nguyên câu chờ. */
            var quiet = meta.message || 'Có lỗi xảy ra. Vui lòng thử lại sau.';
            row.text.textContent = quiet;
            setStatus(quiet, 'danger');
            return;
          }
          clearStatus();
          // Vẽ lại bằng ĐÚNG trường lối cũ dùng (`answer`) — chữ này là chữ server đã cắt và lưu.
          var answer = meta.answer || plainAnswer(text) || '';
          row.text.textContent = answer;
          attachDisclaimer(row.item, meta.disclaimer);
          chatHistory.push({role: 'user', content: question});
          chatHistory.push({role: 'assistant', content: answer});
          scrollChat();
        },
        onError: function (msg) {
          setBusy(false);
          window.AIWait.hide();
          row.text.textContent = msg || 'Không gửi được câu hỏi. Thử lại sau.';
          setStatus(msg || 'Không gửi được câu hỏi. Thử lại sau.', 'danger');
          scrollChat();
        }
      });
    }
  }

  /* ---------------- Thư viện bài viết thật (đọc DB qua JSON) ---------------- */
  var LIB_PAGE = 12;
  var libBusy = false;   // một lượt tìm đang chạy: chặn bấm dup và giữ lớp phủ chờ
  var libOffset = 0;
  var libTotal = 0;
  var libLabels = {bands: {}, topics: {}};

  function libParams() {
    var band = doc.getElementById('baby-care-lib-band');
    var topic = doc.getElementById('baby-care-lib-topic');
    var q = doc.getElementById('baby-care-lib-q');
    var p = [];
    if (band && band.value) p.push('band=' + encodeURIComponent(band.value));
    if (topic && topic.value) p.push('topic=' + encodeURIComponent(topic.value));
    if (q && q.value.replace(/^\s+|\s+$/g, '')) {
      p.push('q=' + encodeURIComponent(q.value.replace(/^\s+|\s+$/g, '')));
    }
    return p;
  }

  function bandLabel(key) {
    return (key && libLabels.bands[key]) || '';
  }
  function topicLabel(key) {
    return (key && libLabels.topics[key]) || TOPIC_LABELS[key] || '';
  }

  /* Mỗi bài tự mang nút "Xem chi tiết" ở góc phải phía trên, nên không còn ô chọn
     "Chọn bài viết để đọc" nữa: danh sách dưới đây CHÍNH là lối vào duy nhất. */
  function renderArticles(items, append) {
    var box = doc.getElementById('baby-care-articles');
    if (!box) return;
    if (!append) {
      while (box.firstChild) box.removeChild(box.firstChild);
    }
    (items || []).forEach(function (a) {
      var bits = [];
      if (a.nguon) bits.push(a.nguon);
      if (a.ngay_dang) bits.push(a.ngay_dang);
      if (bandLabel(a.age_band)) bits.push(bandLabel(a.age_band));
      if (topicLabel(a.chu_de)) bits.push(topicLabel(a.chu_de));
      var card = doc.createElement('div');
      card.className = 'border rounded p-2 bg-white baby-care-article';
      var head = doc.createElement('div');
      head.className = 'd-flex justify-content-between align-items-start gap-2';
      var b = doc.createElement('b');
      b.className = 'baby-care-article-title flex-grow-1';
      b.textContent = a.tieu_de || '';
      var detail = doc.createElement('button');
      detail.type = 'button';
      detail.className = 'btn btn-outline-primary btn-sm baby-care-article-detail';
      detail.textContent = 'Xem chi tiết';
      detail.setAttribute('aria-label', 'Xem chi tiết: ' + (a.tieu_de || ''));
      detail.addEventListener('click', function () { loadArticle(a.id); });
      head.appendChild(b);
      head.appendChild(detail);
      card.appendChild(head);
      var meta = doc.createElement('small');
      meta.className = 'd-block text-muted';
      meta.textContent = bits.join(' · ');
      card.appendChild(meta);
      if (a.tom_tat) {
        var s = doc.createElement('small');
        s.className = 'd-block mt-1';
        s.textContent = a.tom_tat.length > 220 ? a.tom_tat.slice(0, 220) + '…' : a.tom_tat;
        card.appendChild(s);
      }
      box.appendChild(card);
    });
    var empty = doc.getElementById('baby-care-articles-empty');
    if (empty) empty.hidden = libTotal > 0;
    var more = doc.getElementById('baby-care-articles-more');
    if (more) more.hidden = !(libOffset + (items || []).length < libTotal);
  }

  /* Báo cáo ngay bên phải nút "Bỏ lọc" (khối #baby-care-lib-result trong template).
     Đếm theo KHỐI ĐANG hiển thị chứ không phải theo `libTotal` của cả kho: chữ hứa "nằm ở
     phía dưới" nên phải khớp thứ người dùng thấy; trang còn "Xem thêm" cho phần chưa nạp.
     Màu đỏ đặt ở CSS của chính khối đó, JS không đổi lớp — lời báo phải đỏ ở MỌI lượt
     tìm, kể cả lượt có kết quả (sửa 05-12). */
  function reportLibraryResult() {
    var out = doc.getElementById('baby-care-lib-result');
    if (!out) return;
    var box = doc.getElementById('baby-care-articles');
    var shown = box ? box.children.length : 0;
    out.hidden = false;
    out.textContent = shown ? 'Đã tìm kiếm xong, ' + shown + ' kết quả nằm ở phía dưới.'
                            : 'Đã tìm kiếm xong, không có kết quả nào.';
  }

  /* Khóa trang + dải tiến trình bằng đúng bộ máy chờ AI (static/js/ai_wait.js), chỉ đổi
     chữ thành "Đang tìm kiếm." — cùng một kiểu chờ trên toàn ứng dụng. */
  function setLibBusy(state) {
    libBusy = state;
    if (state) {
      if (window.AIWait) window.AIWait.show('Đang tìm kiếm.');
    } else if (window.AIWait) {
      window.AIWait.hide();
    }
    ['baby-care-lib-search', 'baby-care-lib-reset', 'baby-care-lib-all',
     'baby-care-articles-more'].forEach(function (id) {
      var n = doc.getElementById(id);
      if (n) n.disabled = state;
    });
    var pane = doc.getElementById('baby-care-pane-library');
    if (pane) pane.setAttribute('aria-busy', state ? 'true' : 'false');
  }

  function loadArticles(append) {
    if (libBusy) return;
    /* MỌI lượt nạp đều do người dùng bấm (nút "Lọc", "Xem tất cả bài viết…", Enter ở ô tìm,
       "Xem thêm") nên luôn khoá trang bằng lớp phủ chờ "Đang tìm kiếm." rồi báo số kết quả.
       Trang mở ra KHÔNG tự nạp: danh sách chỉ hiện khi người dùng yêu cầu (sửa 05-12). */
    var out = doc.getElementById('baby-care-lib-result');
    if (out) out.hidden = true;
    setLibBusy(true);
    var p = libParams();
    p.push('limit=' + LIB_PAGE);
    p.push('offset=' + (append ? libOffset : 0));
    get('/me-va-be/articles?' + p.join('&')).then(function (d) {
      setLibBusy(false);
      if (!d || !d.ok) {
        setStatus((d && d.message) || 'Không tải được thư viện bài viết.', 'danger');
        return;
      }
      (d.bands || []).forEach(function (b) { libLabels.bands[b.key] = b.label; });
      libLabels.topics = d.topic_labels || libLabels.topics;
      libTotal = d.total || 0;
      libOffset = (append ? libOffset : 0) + (d.articles || []).length;
      renderArticles(d.articles, append);
      reportLibraryResult();
    }).catch(function () {
      setLibBusy(false);
      setStatus('Không tải được thư viện bài viết. Thử lại sau.', 'danger');
    });
  }

  function loadArticle(id) {
    get('/me-va-be/article/' + encodeURIComponent(id)).then(function (d) {
      if (!d || !d.ok || !d.article) {
        setStatus((d && d.message) || 'Không tải được bài viết.', 'danger');
        return;
      }
      var a = d.article;
      var modal = doc.getElementById('baby-care-article-modal');
      var title = doc.getElementById('baby-care-article-modal-title');
      var meta = doc.getElementById('baby-care-article-meta');
      var linkWrap = doc.getElementById('baby-care-article-link-wrap');
      var link = doc.getElementById('baby-care-article-link');
      var body = doc.getElementById('baby-care-article-body');
      if (!modal || !title || !body) return;
      title.textContent = a.tieu_de || '';
      var bits = [];
      if (a.nguon) bits.push('Nguồn: ' + a.nguon);
      if (a.ngay_dang) bits.push('Ngày đăng: ' + a.ngay_dang);
      if (bandLabel(a.age_band)) bits.push('Nhóm tuổi: ' + bandLabel(a.age_band));
      if (topicLabel(a.chu_de)) bits.push('Chủ đề: ' + topicLabel(a.chu_de));
      if (meta) meta.textContent = bits.join(' · ');
      if (linkWrap && link) {
        /* Link nguồn do dữ liệu mang tới -> chỉ mở khi scheme hợp lệ (common.js). */
        var nguonUrl = guardHref(a.nguon_url);
        if (nguonUrl) { link.href = nguonUrl; linkWrap.hidden = false; }
        else { linkWrap.hidden = true; }
      }
      while (body.firstChild) body.removeChild(body.firstChild);
      String(a.noi_dung || '').split(/\n{2,}/).forEach(function (para) {
        var t = para.replace(/^\s+|\s+$/g, '');
        if (!t) return;
        var p = doc.createElement('p');
        p.textContent = t;
        body.appendChild(p);
      });
      /* Mở modal Bootstrap thay vì chuyển tab. */
      if (window.bootstrap && window.bootstrap.Modal) {
        var instance = window.bootstrap.Modal.getOrCreateInstance(modal);
        instance.show();
      } else {
        modal.classList.add('show');
        modal.style.display = 'block';
        doc.body.classList.add('modal-open');
      }
    }).catch(function () {
      setStatus('Không tải được bài viết. Thử lại sau.', 'danger');
    });
  }

  function clearLibFields() {
    ['baby-care-lib-band', 'baby-care-lib-topic', 'baby-care-lib-q'].forEach(function (id) {
      var n = doc.getElementById(id);
      if (n) n.value = '';
    });
  }

  function wireLibrary() {
    /* Đổi giá trị hai ô chọn NHẤN KHÔNG nạp danh sách (sửa 05-12): người dùng chọn xong
       phải bấm "Lọc" hoặc "Xem tất cả bài viết mà không cần tìm kiếm" mới có yêu cầu đi.
       Vì vậy không còn listener `change` nào trên select, và trang mở ra cũng không tự nạp. */
    var search = doc.getElementById('baby-care-lib-search');
    if (search) search.addEventListener('click', function () { loadArticles(false); });
    var reset = doc.getElementById('baby-care-lib-reset');
    if (reset) reset.addEventListener('click', function () {
      clearLibFields();
      var out = doc.getElementById('baby-care-lib-result');
      if (out) { out.hidden = true; out.textContent = ''; }
      setStatus('Đã xóa nội dung lọc.', 'info');
    });
    var all = doc.getElementById('baby-care-lib-all');
    if (all) all.addEventListener('click', function () {
      clearLibFields();
      loadArticles(false);
    });
    var q = doc.getElementById('baby-care-lib-q');
    if (q) q.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); loadArticles(false); }
    });
    /* Enter trong ô chọn cũng PHẢI không được submit: hai ô này nằm trong cùng
       `#baby-care-form` với nút "Hỏi" (`type="submit"`), nên mặc định trình duyệt sẽ gửi
       form hỏi AI khi người dùng Enter lúc đang chọn nhóm tuổi/chủ đề. */
    ['baby-care-lib-band', 'baby-care-lib-topic'].forEach(function (id) {
      var n = doc.getElementById(id);
      if (n) n.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') ev.preventDefault();
      });
    });
    var more = doc.getElementById('baby-care-articles-more');
    if (more) more.addEventListener('click', function () { loadArticles(true); });
    /* Nút "Xem chi tiết" trên từng bài (do renderArticles gắn) là cách duy nhất mở bài:
       ô chọn "Chọn bài viết để đọc" đã bỏ hẳn theo yêu cầu 05-12. */
  }

  /* Bootstrap 5.0.2 gỡ lớp nhầm ô khi hai lượt đổi tab xen vào lúc hiệu ứng mở đang chạy:
     `_activate` chụp pane đang mở ngay lúc XẾP HÀNG callback, còn callback lại chạy ~150ms
     sau, nên lượt bấm thứ hai gỡ `active` khỏi chính nó thay vì khỏi vùng cũ. Đo 13-12 trên
     :5093 — bấm "Cẩm nang" rồi "Hỏi đáp AI" cách nhau 10ms: sau 1 giây nút sáng là
     "Hỏi đáp AI" nhưng vùng hiện vẫn là cẩm nang (pane hỏi đáp thiếu `active`); cách nhau
     60ms thì HAI vùng cùng hiện, và trạng thái đó tự giữ chứ không tự về đúng.
     Cùng thuốc trang Bất động sản (`singleOpenPane`): sau mỗi lượt đổi tab chỉ để MỘT pane
     mang `active`/`show` theo nút đang sáng. Listener gắn trên `shown.bs.tab` vì sự kiện đó
     phát SAU mọi callback còn chờ — sửa sớm hơn thì bị lượt dở dang ghi đè lên. */
  function singleOpenPane() {
    var tabs = doc.getElementById('baby-care-tabs');
    var box = doc.getElementById('baby-care-tabs-content');
    var btn = tabs ? tabs.querySelector('.nav-link.active') : null;
    var target = btn ? (btn.getAttribute('data-bs-target') || '') : '';
    if (!box || !/^#[A-Za-z0-9_-]+$/.test(target)) return;
    Array.prototype.forEach.call(box.querySelectorAll('.tab-pane'), function (pane) {
      var open = '#' + pane.id === target;
      pane.classList.toggle('active', open);
      pane.classList.toggle('show', open);
    });
  }

  function wire() {
    var bandSel = doc.getElementById('baby-care-band');
    if (bandSel) {
      bandSel.addEventListener('change', function () { loadBand(bandSel.value); });
      loadBand(bandSel.value);
    }
    doc.addEventListener('shown.bs.tab', singleOpenPane);
    wireLibrary();
    var form = doc.getElementById('baby-care-form');
    if (form) {
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (busy) return;
        var q = doc.getElementById('baby-care-question');
        var age = doc.getElementById('baby-care-age');
        var question = q ? q.value.replace(/^\s+|\s+$/g, '') : '';
        if (!question) { setStatus('Hãy nhập câu hỏi về chăm sóc trẻ.', 'warning'); return; }
        appendChat('user', question);
        if (q) q.value = '';   // câu đã vào bóng nói thì khỏi ngồi lại trong ô gõ
        askAssistant(question, age ? age.value : '');
      });
    }
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', wire);
  else wire();
})(window);
