/* Trang "Mẹ và bé" (công khai): cẩm nang tĩnh theo nhóm tuổi + hỏi đáp AI.
   Mọi nội dung động (cẩm nang, câu trả lời AI) dựng bằng createElement/textContent,
   không innerHTML — tránh XSS từ dữ liệu JSON/AI. */
(function (window) {
  'use strict';
  if (window.__babyCareWired) return;
  window.__babyCareWired = true;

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
  function get(url) {
    return window.fetch(url, {credentials: 'same-origin',
      headers: {'X-Requested-With': 'fetch'}})
      .then(function (r) { return r.json(); });
  }
  function post(url, body) {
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
    if (!box) return;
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
    if (role !== 'user') {
      var note = doc.createElement('p');
      note.className = 'alert alert-warning small mt-2 mb-0';
      note.setAttribute('role', 'note');
      note.textContent = disclaimer || '';
      item.appendChild(note);
    }
    box.appendChild(item);
    box.scrollTop = box.scrollHeight;
  }

  /* ---------------- Thư viện bài viết thật (đọc DB qua JSON) ---------------- */
  var LIB_PAGE = 12;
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

  /* Ô chọn bài viết: dựng <option> từ đúng các bài đã nạp, không xin thêm dữ liệu.
     Bấm "Xem thêm" thì nối tiếp lựa chọn và giữ bài đang chọn. feature_select2.js sơn
     select2 và tự dựng lại khi <option> thay đổi (MutationObserver) nên ở đây không
     đụng tới select2. */
  var pickItems = [];
  function syncPick() {
    var sel = doc.getElementById('baby-care-lib-pick');
    if (!sel) return;
    var keep = sel.value;
    while (sel.firstChild) sel.removeChild(sel.firstChild);
    var head = doc.createElement('option');
    head.value = '';
    head.textContent = pickItems.length ? '— Chọn bài viết để đọc —' : '— Chưa có bài viết nào —';
    sel.appendChild(head);
    pickItems.forEach(function (it) {
      var o = doc.createElement('option');
      o.value = String(it.id);
      o.textContent = it.title + (it.meta ? ' · ' + it.meta : '');
      sel.appendChild(o);
    });
    var still = false;
    for (var i = 0; i < pickItems.length; i += 1) {
      if (String(pickItems[i].id) === keep) still = true;
    }
    sel.value = still ? keep : '';
  }

  function renderArticles(items, append) {
    var box = doc.getElementById('baby-care-articles');
    if (!box) return;
    if (!append) {
      while (box.firstChild) box.removeChild(box.firstChild);
      pickItems = [];
    }
    (items || []).forEach(function (a) {
      var bits = [];
      if (a.nguon) bits.push(a.nguon);
      if (a.ngay_dang) bits.push(a.ngay_dang);
      if (bandLabel(a.age_band)) bits.push(bandLabel(a.age_band));
      if (topicLabel(a.chu_de)) bits.push(topicLabel(a.chu_de));
      pickItems.push({id: a.id, title: a.tieu_de || ('Bài ' + a.id), meta: bits.join(' · ')});
      var card = doc.createElement('div');
      card.className = 'border rounded p-2 bg-white';
      var b = doc.createElement('b');
      b.className = 'd-block';
      b.textContent = a.tieu_de || '';
      card.appendChild(b);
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
    syncPick();
    var empty = doc.getElementById('baby-care-articles-empty');
    if (empty) empty.hidden = libTotal > 0;
    var more = doc.getElementById('baby-care-articles-more');
    if (more) more.hidden = !(libOffset + (items || []).length < libTotal);
  }

  function loadArticles(append) {
    var p = libParams();
    p.push('limit=' + LIB_PAGE);
    p.push('offset=' + (append ? libOffset : 0));
    get('/me-va-be/articles?' + p.join('&')).then(function (d) {
      if (!d || !d.ok) {
        setStatus((d && d.message) || 'Không tải được thư viện bài viết.', 'danger');
        return;
      }
      (d.bands || []).forEach(function (b) { libLabels.bands[b.key] = b.label; });
      libLabels.topics = d.topic_labels || libLabels.topics;
      libTotal = d.total || 0;
      libOffset = (append ? libOffset : 0) + (d.articles || []).length;
      renderArticles(d.articles, append);
    }).catch(function () {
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
      var wrap = doc.getElementById('baby-care-article-detail');
      var title = doc.getElementById('baby-care-article-title');
      var meta = doc.getElementById('baby-care-article-meta');
      var link = doc.getElementById('baby-care-article-link');
      var body = doc.getElementById('baby-care-article-body');
      if (!wrap || !title || !body) return;
      title.textContent = a.tieu_de || '';
      var bits = [];
      if (a.nguon) bits.push('Nguồn: ' + a.nguon);
      if (a.ngay_dang) bits.push('Ngày đăng: ' + a.ngay_dang);
      if (bandLabel(a.age_band)) bits.push('Nhóm tuổi: ' + bandLabel(a.age_band));
      if (topicLabel(a.chu_de)) bits.push('Chủ đề: ' + topicLabel(a.chu_de));
      if (meta) meta.textContent = bits.join(' · ');
      if (link) {
        if (a.nguon_url) { link.href = a.nguon_url; link.hidden = false; }
        else { link.hidden = true; }
      }
      while (body.firstChild) body.removeChild(body.firstChild);
      String(a.noi_dung || '').split(/\n{2,}/).forEach(function (para) {
        var t = para.replace(/^\s+|\s+$/g, '');
        if (!t) return;
        var p = doc.createElement('p');
        p.textContent = t;
        body.appendChild(p);
      });
      wrap.hidden = false;
      var hint = doc.getElementById('baby-care-article-hint');
      if (hint) hint.hidden = true;
      var sel = doc.getElementById('baby-care-lib-pick');
      if (sel) sel.value = String(id);
      showTab('baby-care-tab-article');
      window.setTimeout(function () {
        wrap.scrollIntoView({behavior: 'smooth', block: 'start'});
      }, 60);
    }).catch(function () {
      setStatus('Không tải được bài viết. Thử lại sau.', 'danger');
    });
  }

  function wireLibrary() {
    var search = doc.getElementById('baby-care-lib-search');
    if (search) search.addEventListener('click', function () { loadArticles(false); });
    var reset = doc.getElementById('baby-care-lib-reset');
    if (reset) reset.addEventListener('click', function () {
      ['baby-care-lib-band', 'baby-care-lib-topic', 'baby-care-lib-q'].forEach(function (id) {
        var n = doc.getElementById(id);
        if (n) n.value = '';
      });
      loadArticles(false);
    });
    var q = doc.getElementById('baby-care-lib-q');
    if (q) q.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); loadArticles(false); }
    });
    ['baby-care-lib-band', 'baby-care-lib-topic'].forEach(function (id) {
      var n = doc.getElementById(id);
      if (n) n.addEventListener('change', function () { loadArticles(false); });
    });
    var more = doc.getElementById('baby-care-articles-more');
    if (more) more.addEventListener('click', function () { loadArticles(true); });
    /* Ô chọn bài viết là cách mở bài (thay cho danh sách nút trước đây). */
    var pick = doc.getElementById('baby-care-lib-pick');
    if (pick) pick.addEventListener('change', function () {
      var value = String(pick.value || '');
      if (value) loadArticle(value);
    });
    var close = doc.getElementById('baby-care-article-close');
    if (close) close.addEventListener('click', function () {
      var wrap = doc.getElementById('baby-care-article-detail');
      if (wrap) wrap.hidden = true;
      var hint = doc.getElementById('baby-care-article-hint');
      if (hint) hint.hidden = false;
      showTab('baby-care-tab-library');
    });
    loadArticles(false);
  }

  function wire() {
    var bandSel = doc.getElementById('baby-care-band');
    if (bandSel) {
      bandSel.addEventListener('change', function () { loadBand(bandSel.value); });
      loadBand(bandSel.value);
    }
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
        appendChat('assistant', window.AIWait.PLACEHOLDER_TEXT);
        setBusy(true);
        window.AIWait.show();       // lớp phủ chờ AI như "Trợ giúp" (static/js/ai_wait.js)
        post('/me-va-be/ask', {question: question,
                               age_band: age ? age.value : '',
                               history: chatHistory.slice(-8)}).then(function (r) {
          setBusy(false);
          window.AIWait.hide();
          if (r.data && r.data.ok) {
            clearStatus();
            appendChat('assistant', r.data.answer, r.data.disclaimer);
            chatHistory.push({role: 'user', content: question});
            chatHistory.push({role: 'assistant', content: r.data.answer || ''});
          } else {
            setStatus((r.data && r.data.message) || 'Có lỗi xảy ra. Vui lòng thử lại sau.',
                      'danger');
          }
        }).catch(function () {
          setBusy(false);
          window.AIWait.hide();
          setStatus('Không gửi được câu hỏi. Thử lại sau.', 'danger');
        });
      });
    }
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', wire);
  else wire();
})(window);
