/* Trang "Tư liệu lịch sử" (công khai): lọc tư liệu thật theo nguồn, chủ đề,
   lớp/năm + phạm vi/cách khớp từ khóa; xem trích đoạn và nguồn gốc.
   Mọi nội dung động (kể cả chữ OCR từ sách) dựng bằng createElement/textContent,
   không innerHTML — chống XSS từ dữ liệu crawl. */
(function (window) {
  'use strict';
  if (window.__historyMaterialsWired) return;
  window.__historyMaterialsWired = true;

  var doc = window.document;
  var BASE = '/tu-lieu-lich-su';
  var PAGE_SIZE = 12;
  var offset = 0;
  var total = 0;
  var busy = false;
  var lastRows = [];

  function get(url) {
    return window.fetch(url, {credentials: 'same-origin',
      headers: {'X-Requested-With': 'fetch'}})
      .then(function (r) { return r.json(); });
  }
  function el(tag, className, text) {
    var n = doc.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }
  function clear(box) {
    while (box && box.firstChild) box.removeChild(box.firstChild);
  }
  function val(id) {
    var n = doc.getElementById(id);
    return n ? String(n.value || '').replace(/^\s+|\s+$/g, '') : '';
  }
  function setStatus(text, kind) {
    var s = doc.getElementById('history-status');
    if (!s) return;
    s.hidden = false;
    s.className = 'mt-3 mb-2 alert alert-' + (kind || 'info');
    s.textContent = text;
  }
  function clearStatus() {
    var s = doc.getElementById('history-status');
    if (s) { s.hidden = true; s.textContent = ''; }
  }
  function fail(data, fallback) {
    setStatus((data && data.message) || fallback ||
              'Có lỗi xảy ra. Vui lòng thử lại sau.', 'danger');
  }
  function imageUrl(name) {
    return BASE + '/image/' + encodeURIComponent(name);
  }

  /* Trang chia thành 9 tab (Chủ đề / Điều kiện tìm / Tư liệu / Nội dung / Nhân vật /
     Người có công / Người bị tư liệu gán chữ phản quốc / Mốc thời gian / Sự kiện).
     Bấm nút tab để chuyển — Bootstrap xử lý aria + lớp active, feature_select2.js nghe
     shown.bs.tab để đo lại ô chọn của tab vừa mở. Bốn tab tra cứu cuối có bộ lọc riêng
     và chỉ tải khi bấm lần đầu (xem wireTabLazy) vì mỗi lượt quét cả kho chữ; tab "Những
     Vị có công" chỉ nạp danh sách cho ô chọn của nó, không tự đổ kết quả. */
  function showTab(id) {
    var btn = doc.getElementById(id);
    if (btn && !btn.classList.contains('active')) btn.click();
  }
  function setHint(visible) {
    var hint = doc.getElementById('history-detail-hint');
    if (hint) hint.hidden = !visible;
  }

  /* ------------------------------------------------------------ bộ lọc */
  function selectedTopics() {
    var out = [];
    var chips = doc.querySelectorAll('.history-topic-chip');
    Array.prototype.forEach.call(chips, function (chip) {
      if (chip.getAttribute('aria-pressed') === 'true') {
        out.push(chip.getAttribute('data-topic'));
      }
    });
    return out;
  }
  function filterQuery() {
    var params = [];
    var topics = selectedTopics();
    if (topics.length) params.push('topics=' + encodeURIComponent(topics.join(',')));
    var mode = doc.getElementById('history-topic-mode');
    if (mode && mode.checked) params.push('mode=and');
    var grade = val('history-grade');
    if (grade) params.push('grade=' + encodeURIComponent(grade));
    var source = val('history-source');
    if (source && source !== 'all') params.push('source=' + encodeURIComponent(source));
    var yearMin = val('history-year-min');
    if (yearMin) params.push('year_min=' + encodeURIComponent(yearMin));
    var year = val('history-year');
    if (year) params.push('year_max=' + encodeURIComponent(year));
    var q = val('history-q');
    if (q) params.push('q=' + encodeURIComponent(q));
    var qScope = val('history-q-scope');
    if (qScope && qScope !== 'all') params.push('q_scope=' + encodeURIComponent(qScope));
    var qMode = val('history-q-mode');
    if (qMode && qMode !== 'phrase') params.push('q_mode=' + encodeURIComponent(qMode));
    var sort = val('history-sort');
    if (sort && sort !== 'newest') params.push('sort=' + encodeURIComponent(sort));
    return params.join('&');
  }

  /* ------------------------------------------------------------ danh sách */
  function topicBadges(keys, labels) {
    var box = el('div', 'd-flex flex-wrap gap-1');
    (keys || []).forEach(function (k) {
      box.appendChild(el('span', 'badge bg-info text-dark',
                         (labels && labels[k]) || k));
    });
    return box;
  }
  function renderCards(rows, labels, append) {
    var box = doc.getElementById('history-materials');
    if (!box) return;
    if (!append) clear(box);
    if (!rows.length && !append) {
      box.appendChild(el('p', 'text-muted',
        'Chưa có tư liệu khớp bộ lọc. Thử đổi nguồn, bỏ bớt điều kiện hoặc mở rộng khoảng năm.'));
      return;
    }
    rows.forEach(function (m) {
      var card = el('div', 'card mb-3');
      var body = el('div', 'card-body');
      var head = el('div', 'd-flex gap-3');
      if (m.images && m.images.length) {
        var thumb = doc.createElement('img');
        thumb.src = imageUrl(m.images[0]);
        thumb.alt = 'Ảnh tư liệu';
        thumb.className = 'rounded border';
        thumb.style.width = '96px';
        thumb.style.height = '128px';
        thumb.style.objectFit = 'cover';
        thumb.loading = 'lazy';
        head.appendChild(thumb);
      }
      var info = el('div', 'flex-grow-1');
      var title = el('h3', 'h6 mb-1', m.title);
      info.appendChild(title);
      var meta = [];
      if (m.source_name) meta.push(m.source_name);
      if (m.edition_year) meta.push('Xuất bản năm ' + m.edition_year);
      if (m.grade) meta.push('Lớp ' + m.grade);
      info.appendChild(el('p', 'text-muted small mb-1', meta.join(' — ')));
      if (m.summary) info.appendChild(el('p', 'small mb-2', m.summary));
      info.appendChild(topicBadges(m.topics, labels));
      head.appendChild(info);
      body.appendChild(head);
      var open = el('button', 'btn btn-sm btn-outline-primary mt-2', 'Xem toàn văn');
      open.type = 'button';
      open.addEventListener('click', function () { openDetail(m.id); });
      body.appendChild(open);
      card.appendChild(body);
      box.appendChild(card);
    });
  }
  function updateCount() {
    var n = doc.getElementById('history-count');
    if (n) n.textContent = total ? (total + ' tư liệu') : '';
    var more = doc.getElementById('history-more-btn');
    if (more) more.hidden = !(lastRows.length < total);
    syncMaterialOptions('');
  }
  /* Ô chọn tư liệu đã tải: danh sách bản ghi từng phải bấm "Xem toàn văn" trên thẻ,
     nay gom thành một combobox đọc từ chính lastRows (không thêm dữ liệu mới). */
  function syncMaterialOptions(activeId) {
    var sel = doc.getElementById('history-material-select');
    if (!sel) return;
    var keep = activeId || sel.value;
    while (sel.firstChild) sel.removeChild(sel.firstChild);
    var head = doc.createElement('option');
    head.value = '';
    head.textContent = lastRows.length
      ? '— Chọn trong ' + lastRows.length + ' tư liệu đã tải —'
      : '— Chưa tải tư liệu nào —';
    sel.appendChild(head);
    lastRows.forEach(function (m) {
      var o = doc.createElement('option');
      o.value = String(m.id);
      o.textContent = m.title || ('Tư liệu ' + m.id);
      sel.appendChild(o);
    });
    sel.value = keep || '';
    var found = false;
    Array.prototype.forEach.call(sel.options, function (o) {
      if (o.value && o.value === (keep || '')) found = true;
    });
    if (!found) sel.value = '';
  }
  function loadMaterials(append) {
    if (busy) return;
    busy = true;
    clearStatus();
    if (!append) { offset = 0; lastRows = []; }
    var url = BASE + '/materials?limit=' + PAGE_SIZE + '&offset=' + offset;
    var fq = filterQuery();
    if (fq) url += '&' + fq;
    get(url).then(function (d) {
      busy = false;
      if (!d || !d.ok) { fail(d, 'Không tải được danh sách tư liệu.'); return; }
      total = d.total || 0;
      var rows = d.materials || [];
      lastRows = lastRows.concat(rows);
      renderCards(rows, d.topics || {}, append);
      offset += rows.length;
      updateCount();
    }).catch(function () {
      busy = false;
      fail(null, 'Không tải được danh sách tư liệu.');
    });
  }

  /* ------------------------------------------------------------ chi tiết */
  function openDetail(id) {
    clearStatus();
    get(BASE + '/material/' + encodeURIComponent(id)).then(function (d) {
      if (!d || !d.ok) { fail(d, 'Không mở được tư liệu.'); return; }
      var m = d.material;
      var box = doc.getElementById('history-detail');
      var title = doc.getElementById('history-detail-title');
      var source = doc.getElementById('history-detail-source');
      var sourceLink = doc.getElementById('history-detail-source-link');
      var topics = doc.getElementById('history-detail-topics');
      var content = doc.getElementById('history-detail-content');
      var images = doc.getElementById('history-detail-images');
      if (!box || !title || !content || !images) return;
      title.textContent = m.title;
      var meta = [];
      if (m.source_name) meta.push(m.source_name);
      if (m.edition_year) meta.push('Xuất bản năm ' + m.edition_year);
      if (m.grade) meta.push('Lớp ' + m.grade);
      source.textContent = meta.join(' — ');
      if (sourceLink) {
        sourceLink.hidden = true;
        sourceLink.removeAttribute('href');
        if (m.source_url) {
          var parsedSource = doc.createElement('a');
          parsedSource.href = m.source_url;
          if (parsedSource.protocol === 'http:' || parsedSource.protocol === 'https:') {
            sourceLink.href = parsedSource.href;
            sourceLink.textContent = 'Mở nguồn gốc';
            sourceLink.hidden = false;
          }
        }
      }
      clear(topics);
      var labels = {};
      var chips = doc.querySelectorAll('.history-topic-chip');
      Array.prototype.forEach.call(chips, function (chip) {
        labels[chip.getAttribute('data-topic')] = chip.textContent;
      });
      topics.appendChild(topicBadges(m.topics, labels));
      content.textContent = m.content || '';
      clear(images);
      if (!m.images || !m.images.length) {
        images.appendChild(el('p', 'text-muted small', 'Tư liệu này chưa có ảnh trang sách.'));
      } else {
        m.images.forEach(function (name, i) {
          var img = doc.createElement('img');
          img.src = imageUrl(name);
          img.alt = 'Trang sách ' + (i + 1);
          img.className = 'img-fluid rounded border';
          img.loading = 'lazy';
          images.appendChild(img);
        });
      }
      box.hidden = false;
      setHint(false);
      syncMaterialOptions(m.id);
      showTab('history-tab-detail');
      box.scrollIntoView({behavior: 'smooth', block: 'start'});
    }).catch(function () { fail(null, 'Không mở được tư liệu.'); });
  }
  function closeDetail() {
    var box = doc.getElementById('history-detail');
    if (box) box.hidden = true;
    setHint(true);
  }

  /* ------------------------------------------------------- nhân vật lịch sử */
  function fillSelect(select, rows, label) {
    /* Giữ lại ô mồi của template ("Không lọc theo nhân vật" / "— Chọn nhân vật —" /
       "— Chọn một vị —"): ô này nhận biết bằng `data-placeholder` chứ không bằng giá
       trị trống, vì ô mồi của tab sự kiện mang giá trị "all" — nếu đo bằng giá trị thì
       ô mồi bị xoá và nhân vật đầu tiên âm thầm thành bộ lọc, tab ra 0 sự kiện. */
    var keep = (select.options.length && select.options[0].hasAttribute('data-placeholder')) ? 1 : 0;
    while (select.options.length > keep) select.remove(select.options.length - 1);
    rows.forEach(function (f) {
      var opt = doc.createElement('option');
      opt.value = f.key;
      opt.textContent = label(f);
      select.appendChild(opt);
    });
  }
  function figureLabel(f) {
    return f.name + ' — ' + f.role + ' (' + f.mentions + ' lượt nhắc)';
  }
  function loadFigures() {
    var select = doc.getElementById('history-figure-select');
    var eventSelect = doc.getElementById('history-event-figure');
    if (!select && !eventSelect) return;
    get(BASE + '/figures').then(function (d) {
      if (!d || !d.ok) {
        setStatus((d && d.message) || 'Không tải được danh sách nhân vật.', 'warning');
        return;
      }
      var rows = d.figures || [];
      if (select) fillSelect(select, rows, figureLabel);
      if (eventSelect) fillSelect(eventSelect, rows, figureLabel);
    }).catch(function () {
      setStatus('Không tải được danh sách nhân vật.', 'warning');
    });
  }
  /* Ô chọn của tab "Những Vị có công với Tổ Quốc": cả danh sách lấy từ toàn bộ kho,
     không phân trang, nên một vị chỉ được chép một lần vẫn tìm ra được. */
  function loadMeritFigures() {
    var select = doc.getElementById('history-merit-figure');
    if (!select) return;
    get(BASE + '/meritorious/options').then(function (d) {
      if (!d || !d.ok) {
        setStatus((d && d.message) || 'Không tải được danh sách Vị có công.', 'warning');
        return;
      }
      fillSelect(select, d.persons || [], function (p) {
        return p.name + ' — ' + p.role + ' (' + p.evidence + ' dẫn chứng)';
      });
    }).catch(function () {
      setStatus('Không tải được danh sách Vị có công.', 'warning');
    });
  }
  function renderFigure(f) {
    var box = doc.getElementById('history-figure-detail');
    var name = doc.getElementById('history-figure-name');
    var note = doc.getElementById('history-figure-note');
    var stats = doc.getElementById('history-figure-stats');
    var materials = doc.getElementById('history-figure-materials');
    if (!box || !name || !note || !stats || !materials) return;
    name.textContent = f.name + (f.role ? ' — ' + f.role : '');
    note.textContent = f.note || '';
    note.hidden = !f.note;
    stats.textContent = 'Được nhắc ' + f.mentions + ' lần trong ' +
                        f.materials_count + ' tư liệu.';
    clear(materials);
    (f.materials || []).forEach(function (m) {
      var card = el('div', 'border rounded p-3');
      var open = el('button', 'btn btn-link p-0 text-start', m.title);
      open.type = 'button';
      open.addEventListener('click', function () { openDetail(m.id); });
      card.appendChild(open);
      (m.snippets || []).forEach(function (text) {
        var quote = el('blockquote', 'blockquote border-start ps-3 mt-2 mb-0 small text-muted', text);
        card.appendChild(quote);
      });
      materials.appendChild(card);
    });
    box.hidden = false;
  }
  function openFigure(key) {
    var box = doc.getElementById('history-figure-detail');
    if (!key) { if (box) box.hidden = true; return; }
    clearStatus();
    get(BASE + '/figure/' + encodeURIComponent(key)).then(function (d) {
      if (!d || !d.ok) { fail(d, 'Không tải được thông tin nhân vật.'); return; }
      renderFigure(d.figure);
    }).catch(function () { fail(null, 'Không tải được thông tin nhân vật.'); });
  }

  /* --------------------------------------- bốn bảng tra cứu theo tab riêng */
  function sourceLabel(kind) {
    return kind === 'dntl' ? 'Đại Nam thực lục' : 'Tài liệu khác';
  }
  function listShell(box, emptyText) {
    clear(box);
    box.appendChild(el('p', 'text-muted', emptyText));
  }
  function materialButton(m) {
    var b = el('button', 'btn btn-link btn-sm p-0 me-3 text-start',
               m.title || ('Tư liệu ' + m.id));
    b.type = 'button';
    b.addEventListener('click', function () { openDetail(m.id); });
    return b;
  }
  function evidenceChips(rows) {
    var box = el('div', 'd-flex flex-wrap gap-1 mb-2');
    (rows || []).forEach(function (g) {
      var chip = el('span', 'badge bg-light text-dark border',
                    g.label + ' — ' + g.n + ' lần');
      chip.title = 'Chữ tài liệu đã dùng: ' + (g.cue || g.label);
      box.appendChild(chip);
    });
    return box;
  }
  function quotesBlock(quotes) {
    var box = el('div', 'd-flex flex-column gap-2');
    (quotes || []).forEach(function (text) {
      box.appendChild(el('blockquote',
        'blockquote border-start ps-3 mb-0 small text-muted', text));
    });
    return box;
  }
  function renderPerson(r) {
    var body = el('div', 'card-body');
    body.appendChild(el('h3', 'h6 mb-1', r.name));
    var meta = [];
    if (r.role) meta.push(r.role);
    meta.push('được nhắc ' + r.mentions + ' lần trong ' + r.materials_count + ' tư liệu');
    if (r.years && r.years.length) meta.push('năm xuất hiện trong đoạn chép: ' + r.years.join(', '));
    body.appendChild(el('p', 'text-muted small mb-2', meta.join(' — ')));
    body.appendChild(evidenceChips(r.evidence));
    body.appendChild(quotesBlock(r.quotes));
    var links = el('div', 'mt-2 d-flex flex-wrap gap-2');
    (r.materials || []).slice(0, 4).forEach(function (m) {
      links.appendChild(materialButton(m));
    });
    body.appendChild(links);
    var card = el('div', 'card mb-3');
    card.appendChild(body);
    return card;
  }
  function renderMark(r) {
    var body = el('div', 'card-body py-2');
    var head = el('div', 'd-flex flex-wrap gap-2 align-items-center');
    head.appendChild(el('strong', '', r.text || ''));
    // Ghi chú "năm NNNN" chỉ thêm khi đoạn chữ gốc không đã nói sẵn (moc theo nam
    // chinh la "năm 1041" -> in them nua thi thanh trung hai lan).
    var yearNote = (r.year && !r.day && !r.month) ? 'năm ' + r.year : '';
    if (yearNote && (r.text || '').toLowerCase() !== yearNote.toLowerCase()) {
      head.appendChild(el('span', 'text-muted small', yearNote));
    }
    head.appendChild(el('span', 'badge bg-light text-dark border', r.precision_label));
    if (r.kind_label) head.appendChild(el('span', 'badge bg-secondary', r.kind_label));
    body.appendChild(head);
    body.appendChild(el('p', 'small text-muted mt-2 mb-1', r.label));
    var links = el('div', 'd-flex flex-wrap gap-2 align-items-center');
    links.appendChild(el('span', 'text-muted small', sourceLabel(r.source_kind) +
                                   (r.grade ? ' — lớp ' + r.grade : '')));
    links.appendChild(materialButton({id: r.mid, title: r.title}));
    body.appendChild(links);
    var card = el('div', 'card mb-2');
    card.appendChild(body);
    return card;
  }
  function renderEvent(r) {
    var body = el('div', 'card-body');
    body.appendChild(el('h3', 'h6 mb-1', r.name));
    var meta = [r.kind_label,
                'chép ' + r.mentions + ' lần trong ' + r.materials_count + ' tư liệu'];
    if (r.years && r.years.length) {
      meta.push('năm chép: ' + r.years.slice(0, 8).join(', ') +
                (r.years.length > 8 ? '…' : ''));
    }
    if (r.places && r.places.length) meta.push('nơi: ' + r.places.join(', '));
    body.appendChild(el('p', 'text-muted small mb-2', meta.join(' — ')));
    body.appendChild(quotesBlock(r.quotes));
    var links = el('div', 'mt-2 d-flex flex-wrap gap-2');
    (r.materials || []).slice(0, 4).forEach(function (m) {
      links.appendChild(materialButton(m));
    });
    body.appendChild(links);
    var card = el('div', 'card mb-3');
    card.appendChild(body);
    return card;
  }

  function makeAnnals(cfg) {
    var state = {offset: 0, total: 0, busy: false, loaded: false};
    function query() {
      var params = [];
      if (cfg.select) {
        var picked = val(cfg.select);
        if (picked) params.push('key=' + encodeURIComponent(picked));
      }
      cfg.fields.forEach(function (f) {
        var v = val(f.id);
        if (v && v !== (f.def || '')) params.push(f.name + '=' + encodeURIComponent(v));
      });
      return params.join('&');
    }
    function emptyBox() { return doc.getElementById(cfg.pre + '-list'); }
    function render(rows, append) {
      var box = emptyBox();
      if (!box) return;
      if (!append) clear(box);
      if (!rows.length && !append) {
        listShell(box, cfg.empty);
        return;
      }
      rows.forEach(function (r) { box.appendChild(cfg.render(r)); });
    }
    function updateCount() {
      var n = doc.getElementById(cfg.pre + '-count');
      if (n) n.textContent = state.total ? (state.total + ' ' + cfg.unit) : '';
      var more = doc.getElementById(cfg.pre + '-more');
      if (more) more.hidden = !(state.offset < state.total);
    }
    function load(append) {
      var box = emptyBox();
      if (!box || state.busy) return;
      if (cfg.select && !val(cfg.select)) {
        /* Chưa chọn ai thì bảng kết quả để trống có chủ ý: tab này chỉ có MỘT ô chọn,
           dumping cả danh sách xuống dưới nó thì ô chọn thành vô nghĩa. */
        clear(box);
        box.appendChild(el('p', 'text-muted', cfg.pick));
        state.total = 0;
        state.offset = 0;
        state.loaded = true;
        updateCount();
        return;
      }
      state.busy = true;
      clearStatus();
      if (!append) { state.offset = 0; }
      var url = BASE + cfg.url + '?limit=' + PAGE_SIZE + '&offset=' + state.offset;
      var qs = query();
      if (qs) url += '&' + qs;
      get(url).then(function (d) {
        state.busy = false;
        if (!d || !d.ok) { fail(d, cfg.fail); return; }
        state.total = d.total || 0;
        var rows = d[cfg.list] || [];
        render(rows, append);
        state.offset += rows.length;
        state.loaded = true;
        updateCount();
      }).catch(function () {
        state.busy = false;
        fail(null, cfg.fail);
      });
    }
    function reset() {
      cfg.fields.forEach(function (f) {
        var n = doc.getElementById(f.id);
        if (n) n.value = f.def || '';
      });
      load(false);
    }
    function wire() {
      var btn = doc.getElementById(cfg.pre + '-btn');
      if (btn) btn.addEventListener('click', function () { load(false); });
      var again = doc.getElementById(cfg.pre + '-reset');
      if (again) again.addEventListener('click', reset);
      var more = doc.getElementById(cfg.pre + '-more');
      if (more) more.addEventListener('click', function () { load(true); });
      var form = doc.getElementById(cfg.pre + '-form');
      if (form) form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        load(false);
      });
      if (cfg.select) {
        var sel = doc.getElementById(cfg.select);
        if (sel) sel.addEventListener('change', function () { load(false); });
      }
    }
    return {load: load, wire: wire, state: state};
  }

  var ANNALS = [
    {tab: 'history-tab-merit', pre: 'history-merit', url: '/meritorious', list: 'persons',
     select: 'history-merit-figure', fields: [], loadOptions: loadMeritFigures,
     unit: 'người', render: renderPerson,
     pick: 'Chọn một vị trong danh sách trên để xem những đoạn chép nói về vị đó.',
     empty: 'Không tìm thấy đoạn chép nào xưng tụng người này trong tư liệu đang có.',
     fail: 'Không tải được thông tin về Vị có công đã chọn.'},
    {tab: 'history-tab-traitor', pre: 'history-traitor', url: '/traitors', list: 'persons',
     unit: 'người', render: renderPerson,
     empty: 'Không có người nào bị tài liệu gán chữ phản quốc trong bộ lọc này. ' +
            'Thử giảm số lần bị chép hoặc đổi nhóm lời lẽ.',
     fail: 'Không tải được danh sách người bị tài liệu gán chữ phản quốc.',
     fields: [{id: 'history-traitor-q', name: 'q'},
              {id: 'history-traitor-cue', name: 'cue', def: 'all'},
              {id: 'history-traitor-min', name: 'min_evidence'},
              {id: 'history-traitor-year-min', name: 'year_min'},
              {id: 'history-traitor-year-max', name: 'year_max'},
              {id: 'history-traitor-source', name: 'source', def: 'all'},
              {id: 'history-traitor-grade', name: 'grade'},
              {id: 'history-traitor-sort', name: 'sort', def: 'score'}]},
    {tab: 'history-tab-timeline', pre: 'history-time', url: '/timeline', list: 'marks',
     unit: 'mốc', render: renderMark,
     empty: 'Chưa có mốc thời gian nào khớp bộ lọc. Khoảng năm chỉ áp dụng cho mốc ghi ' +
            'năm dương lịch; thử bỏ khoảng năm hoặc đổi cách ghi.',
     fail: 'Không tải được các mốc thời gian.',
     fields: [{id: 'history-time-q', name: 'q'},
              {id: 'history-time-kind', name: 'kind', def: 'all'},
              {id: 'history-time-precision', name: 'precision', def: 'all'},
              {id: 'history-time-year-min', name: 'year_min'},
              {id: 'history-time-year-max', name: 'year_max'},
              {id: 'history-time-source', name: 'source', def: 'all'},
              {id: 'history-time-grade', name: 'grade'},
              {id: 'history-time-sort', name: 'sort', def: 'year_asc'}]},
    {tab: 'history-tab-event', pre: 'history-event', url: '/events', list: 'events',
     unit: 'sự kiện', render: renderEvent,
     empty: 'Chưa tìm thấy sự kiện nào khớp bộ lọc. Hãy thử chữ khác, bỏ lọc nơi xảy ra ' +
            'hoặc đổi loại sự kiện.',
     fail: 'Không tải được danh sách sự kiện.',
     fields: [{id: 'history-event-q', name: 'q'},
              {id: 'history-event-kind', name: 'kind', def: 'all'},
              {id: 'history-event-place', name: 'place'},
              {id: 'history-event-figure', name: 'figure', def: 'all'},
              {id: 'history-event-year-min', name: 'year_min'},
              {id: 'history-event-year-max', name: 'year_max'},
              {id: 'history-event-source', name: 'source', def: 'all'},
              {id: 'history-event-grade', name: 'grade'},
              {id: 'history-event-sort', name: 'sort', def: 'mentions'}]}
  ];
  var annals = {};

  /* Bấm nút tab lần đầu mới tải: khỏi quét bốn bảng cùng lúc khi mở trang. Tab chỉ có
     ô chọn thì lần bấm ấy nạp danh sách cho ô, vì quét cả kho để dựng ô chọn cũng đắt
     như quét để dựng danh sách. */
  function wireTabLazy(cfg) {
    var btn = doc.getElementById(cfg.tab);
    if (!btn) return;
    btn.addEventListener('click', function () {
      if (cfg.loadOptions) {
        if (!cfg.optionsLoaded) {
          cfg.optionsLoaded = true;
          cfg.loadOptions();
        }
        if (!annals[cfg.pre].state.loaded) annals[cfg.pre].load(false);
        return;
      }
      if (!annals[cfg.pre].state.loaded) annals[cfg.pre].load(false);
    });
  }

  /* ------------------------------------------------------------ nối dây */
  function wire() {
    var form = doc.getElementById('history-filter-form');
    if (!form) return;
    var chips = doc.querySelectorAll('.history-topic-chip');
    Array.prototype.forEach.call(chips, function (chip) {
      chip.addEventListener('click', function () {
        var on = chip.getAttribute('aria-pressed') === 'true';
        chip.setAttribute('aria-pressed', on ? 'false' : 'true');
        chip.classList.toggle('btn-primary', !on);
        chip.classList.toggle('btn-outline-primary', on);
      });
    });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      closeDetail();
      loadMaterials(false);
      showTab('history-tab-material');
    });
    var reset = doc.getElementById('history-reset-btn');
    if (reset) reset.addEventListener('click', function () {
      Array.prototype.forEach.call(chips, function (chip) {
        chip.setAttribute('aria-pressed', 'false');
        chip.classList.remove('btn-primary');
        chip.classList.add('btn-outline-primary');
      });
      var mode = doc.getElementById('history-topic-mode');
      if (mode) mode.checked = false;
      ['history-grade', 'history-year-min', 'history-year',
        'history-q'].forEach(function (id) {
        var n = doc.getElementById(id);
        if (n) n.value = '';
      });
      var defaults = {'history-source': 'all', 'history-q-scope': 'all',
        'history-q-mode': 'phrase', 'history-sort': 'newest',
        'history-figure-select': '', 'history-material-select': ''};
      Object.keys(defaults).forEach(function (id) {
        var n = doc.getElementById(id);
        if (n) n.value = defaults[id];
      });
      var figureDetail = doc.getElementById('history-figure-detail');
      if (figureDetail) figureDetail.hidden = true;
      closeDetail();
      loadMaterials(false);
      showTab('history-tab-material');
    });
    var more = doc.getElementById('history-more-btn');
    if (more) more.addEventListener('click', function () { loadMaterials(true); });
    var close = doc.getElementById('history-detail-close');
    if (close) close.addEventListener('click', closeDetail);
    var figureSelect = doc.getElementById('history-figure-select');
    if (figureSelect) figureSelect.addEventListener('change', function () {
      openFigure(figureSelect.value);
    });
    var materialSelect = doc.getElementById('history-material-select');
    if (materialSelect) materialSelect.addEventListener('change', function () {
      if (materialSelect.value) openDetail(materialSelect.value);
    });
    ANNALS.forEach(function (cfg) {
      annals[cfg.pre] = makeAnnals(cfg);
      annals[cfg.pre].wire();
      wireTabLazy(cfg);
    });
    loadFigures();
    loadMaterials(false);
  }
  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', wire);
  } else {
    wire();
  }
})(window);