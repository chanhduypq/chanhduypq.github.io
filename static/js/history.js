/* Trang "Tư liệu lịch sử" (công khai): Tab "Chủ đề" có một ô xổ select2, chọn xong là
   danh sách tư liệu nạp bên dưới và nút "Xem chi tiết" mở popup toàn văn. Tab "Nhân vật"
   tra `/figures` + `/figure/<key>` (ai được sách nhắc bao nhiêu lần, ở tư liệu nào). Bốn tab
   còn lại nối bốn bảng tra cứu cùng kho: /meritorious (+ /meritorious/options cho ô chọn),
   /traitors, /timeline, /events — mỗi tab có ô lọc, dòng đếm kết quả, danh sách thẻ kèm
   đoạn chép nguyên văn, "Xem thêm" cộng dồn và nút "Bỏ lọc"; tab "Sự kiện" còn lọc được theo
   nhân vật nhờ đúng tham số `figure` của máy chủ. Tab chỉ tải khi người đọc bấm sang lần đầu,
   vì mỗi bảng đều quét cả kho.
   Mọi nội dung động (kể cả chữ OCR từ sách) dựng bằng createElement/textContent,
   không innerHTML — chống XSS từ dữ liệu crawl. */
(function (window) {
  'use strict';
  if (window.__historyMaterialsWired) return;
  window.__historyMaterialsWired = true;

  var doc = window.document;
  var BASE = '/tu-lieu-lich-su';
  var PAGE_SIZE = 12;

  function fetchJson(url) {
    return window.fetch(url, {credentials: 'same-origin',
      headers: {'X-Requested-With': 'fetch'}})
      .then(function (r) { return r.json(); });
  }

  /* Bản demo tĩnh (GitHub Pages) không chạy Flask nên `/materials` trả 404 và danh sách
     báo "Không tải được danh sách tư liệu.". Tool xuất trang đặt cạnh trang này hai loại
     tệp — `materials.json` (chỉ mục cả kho, đã sắp theo đúng thứ tự máy chủ trả về) và
     `material/<id>.json` (toàn văn một tư liệu) — rồi bật `window.DEMO_STATIC_DATA`.
     Lọc theo chủ đề và phân trang vì thế chạy trong trình duyệt; kết quả vẫn là chữ của
     kho thật. Ở hệ thống có máy chủ cờ không tồn tại, `get()` gọi API y như cũ. */
  var staticIndex = null;

  function pathOf(url) {
    var i = url.indexOf('?');
    return i < 0 ? url : url.slice(0, i);
  }
  function queryOf(url) {
    var i = url.indexOf('?');
    return i < 0 ? '' : url.slice(i + 1);
  }
  function loadStaticIndex() {
    if (staticIndex) return Promise.resolve(staticIndex);
    return fetchJson(BASE + '/materials.json').then(function (d) {
      staticIndex = d || {};
      return staticIndex;
    });
  }
  function staticPayload(url) {
    var path = pathOf(url);
    if (path === BASE + '/materials') {
      var params = new window.URLSearchParams(queryOf(url));
      var key = params.get('topics') || '';
      var limit = parseInt(params.get('limit'), 10) || 0;
      var offset = parseInt(params.get('offset'), 10) || 0;
      return loadStaticIndex().then(function (idx) {
        var rows = (idx.materials || []).filter(function (m) {
          return !key || (m.topics || []).indexOf(key) >= 0;
        });
        return {ok: true, topics: idx.topics || {}, total: rows.length,
                materials: limit > 0 ? rows.slice(offset, offset + limit)
                                     : rows.slice(offset)};
      });
    }
    var prefix = BASE + '/material/';
    if (path.indexOf(prefix) === 0) {
      return fetchJson(prefix + encodeURIComponent(path.slice(prefix.length)) + '.json');
    }
    return null;
  }

  function get(url) {
    if (window.DEMO_STATIC_DATA) {
      var local = staticPayload(url);
      if (local) return local;
    }
    return fetchJson(url);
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

  /* ------------------------------------------------------------ bộ lọc */
  /* Chủ đề giờ nằm HẾT trong một ô xổ select2 (Tab "Chủ đề"), nên bộ lọc lấy đúng giá trị
     đang chọn thay vì gom nút bật/tắt như bản cũ. */
  var topicLabels = {};

  function rememberTopicLabels(labels) {
    Object.keys(labels || {}).forEach(function (k) { topicLabels[k] = labels[k]; });
  }
  /* Nhãn chủ đề đọc từ chính `data-label` của ô xổ: popup mở ngay khi vừa nạp trang
     (chưa kịp gọi /materials) vẫn phải hiện nhãn tiếng Việt chứ không hiện khóa. */
  function indexTopicLabels() {
    var sel = doc.getElementById('history-topic-select');
    if (!sel) return;
    Array.prototype.forEach.call(sel.options, function (o) {
      if (o.value && o.getAttribute('data-label')) topicLabels[o.value] = o.getAttribute('data-label');
    });
  }
  /* ------------------------------------------------------------ danh sách */
  function topicBadges(keys, labels) {
    var box = el('div', 'd-flex flex-wrap gap-1');
    (keys || []).forEach(function (k) {
      box.appendChild(el('span', 'badge bg-info text-dark',
                         (labels && labels[k]) || topicLabels[k] || k));
    });
    return box;
  }
  /* ------------------------------------------- Tab "Chủ đề": danh sách + popup */
  /* Chọn chủ đề trong ô xổ là danh sách nạp NGAY (đúng yêu cầu, không có nút "Tìm").
     Cùng endpoint /materials với tab "Tư liệu" nên chữ chủ đề, ảnh, nguồn hiển thị giống
     nhau; popup `#history-modal` mở từ nút "Xem chi tiết" — luồng y như trang "Mẹ và bé". */
  var topicOffset = 0;
  var topicTotal = 0;
  var topicBusy = false;

  function topicReport(text) {
    var n = doc.getElementById('history-topic-result');
    if (n) n.textContent = text || '';
  }
  function topicNames(keys) {
    return (keys || []).map(function (k) { return topicLabels[k] || k; }).join(' · ');
  }
  function renderTopicCards(rows, append) {
    var box = doc.getElementById('history-topic-materials');
    if (!box) return;
    if (!append) clear(box);
    if (!rows.length && !append) {
      box.appendChild(el('p', 'text-muted',
        'Chủ đề này chưa có tư liệu nào trong kho. Thử chủ đề khác hoặc bỏ bớt điều kiện tìm.'));
      return;
    }
    rows.forEach(function (m) {
      var name = m.title || ('Tư liệu ' + m.id);
      var card = el('div', 'card mb-2');
      var body = el('div', 'card-body py-2');
      var head = el('div', 'd-flex justify-content-between align-items-start gap-2');
      head.appendChild(el('h3', 'h6 mb-1 flex-grow-1 history-topic-card-title', name));
      var open = el('button', 'btn btn-sm btn-outline-primary history-topic-detail', 'Xem chi tiết');
      open.type = 'button';
      open.setAttribute('aria-label', 'Xem chi tiết: ' + name);
      open.addEventListener('click', function () { openMaterialModal(m.id); });
      head.appendChild(open);
      body.appendChild(head);
      var meta = [];
      if (m.source_name) meta.push(m.source_name);
      if (m.edition_year) meta.push('Xuất bản năm ' + m.edition_year);
      if (m.grade) meta.push('Lớp ' + m.grade);
      if (m.topics && m.topics.length) meta.push(topicNames(m.topics));
      body.appendChild(el('small', 'd-block text-muted', meta.join(' · ')));
      if (m.summary) {
        body.appendChild(el('p', 'small mb-0 mt-1',
                             m.summary.length > 220 ? m.summary.slice(0, 220) + '…' : m.summary));
      }
      card.appendChild(body);
      box.appendChild(card);
    });
    var more = doc.getElementById('history-topic-more');
    if (more) more.hidden = !(topicOffset < topicTotal);
  }
  function clearTopicPane() {
    var box = doc.getElementById('history-topic-materials');
    if (box) clear(box);
    var more = doc.getElementById('history-topic-more');
    if (more) { more.hidden = true; }
    topicOffset = 0;
    topicTotal = 0;
    topicReport('');
  }
  function loadTopicMaterials(append) {
    var sel = doc.getElementById('history-topic-select');
    var key = sel ? String(sel.value || '') : '';
    if (!key) { clearTopicPane(); return; }
    if (topicBusy) return;
    topicBusy = true;
    clearStatus();
    /* Chờ tìm tư liệu dùng ĐÚNG kiểu chờ AI của "Trợ giúp": khoá trang + lớp phủ tiến
       trình (static/js/ai_wait.js). Dòng "Đang tìm…" từng nằm trong ô báo cáo nhường chỗ
       cho lớp phủ; ô ấy vẫn tải số kết quả và lời báo lỗi như cũ. Bản demo đọc tệp JSON
       cạnh trang nên cũng có một lượt chờ thật — vẫn dùng chung một kiểu. */
    window.AIWait.show('Đang tìm tư liệu cho chủ đề "' + (topicLabels[key] || key) + '".');
    if (!append) {
      topicOffset = 0;
      topicReport('');
    }
    var url = BASE + '/materials?topics=' + encodeURIComponent(key) +
              '&limit=' + PAGE_SIZE + '&offset=' + (append ? topicOffset : 0);
    get(url).then(function (d) {
      topicBusy = false;
      window.AIWait.hide();
      if (!d || !d.ok) {
        topicReport('');
        fail(d, 'Không tải được danh sách tư liệu.');
        return;
      }
      rememberTopicLabels(d.topics);
      var rows = d.materials || [];
      topicTotal = d.total || 0;
      topicOffset = (append ? topicOffset : 0) + rows.length;
      renderTopicCards(rows, append);
      var label = topicLabels[key] || key;
      topicReport(topicTotal
        ? 'Có ' + topicTotal + ' tư liệu thuộc chủ đề "' + label + '", đang hiện ' +
          topicOffset + ' tư liệu.'
        : 'Chủ đề "' + label + '" chưa có tư liệu nào trong kho.');
    }).catch(function () {
      topicBusy = false;
      window.AIWait.hide();
      topicReport('');
      fail(null, 'Không tải được danh sách tư liệu.');
    });
  }
  /* Popup toàn văn một tư liệu. Chữ của sách đưa vào `textContent` với `pre-wrap` nên
     xuống dòng vẫn giữ nguyên mà không cần nối HTML. */
  function openMaterialModal(id) {
    var modal = doc.getElementById('history-modal');
    var title = doc.getElementById('history-modal-title');
    var meta = doc.getElementById('history-modal-meta');
    var linkWrap = doc.getElementById('history-modal-link-wrap');
    var link = doc.getElementById('history-modal-link');
    var badgeBox = doc.getElementById('history-modal-topics');
    var body = doc.getElementById('history-modal-body');
    var images = doc.getElementById('history-modal-images');
    if (!modal || !title || !body) return;
    /* Mở toàn văn cũng chờ, nên dùng đúng lớp phủ của "Trợ giúp" (static/js/ai_wait.js)
       thay vì ghi chữ "Đang mở…" vào tiêu đề popup — popup lúc ấy chưa mở, không ai thấy. */
    window.AIWait.show('Đang mở toàn văn tư liệu.');
    if (meta) meta.textContent = '';
    if (linkWrap) { linkWrap.hidden = true; }
    if (link) { link.removeAttribute('href'); }
    if (badgeBox) clear(badgeBox);
    clear(body);
    if (images) clear(images);
    get(BASE + '/material/' + encodeURIComponent(id)).then(function (d) {
      window.AIWait.hide();
      if (!d || !d.ok || !d.material) { fail(d, 'Không mở được tư liệu.'); return; }
      var m = d.material;
      title.textContent = m.title || ('Tư liệu ' + m.id);
      var bits = [];
      if (m.source_name) bits.push('Nguồn: ' + m.source_name);
      if (m.edition_year) bits.push('Xuất bản năm ' + m.edition_year);
      if (m.grade) bits.push('Lớp ' + m.grade);
      if (meta) meta.textContent = bits.join(' · ');
      if (linkWrap && link && m.source_url) {
        var probe = doc.createElement('a');
        probe.href = m.source_url;
        if (probe.protocol === 'http:' || probe.protocol === 'https:') {
          link.href = probe.href;
          link.textContent = 'Mở nguồn gốc';
          linkWrap.hidden = false;
        }
      }
      if (badgeBox) badgeBox.appendChild(topicBadges(m.topics, null));
      body.style.whiteSpace = 'pre-wrap';
      body.textContent = m.content || '';
      if (images) {
        clear(images);
        if (!m.images || !m.images.length) {
          images.appendChild(el('p', 'text-muted small mb-0',
                                 'Tư liệu này chưa có ảnh trang sách.'));
        } else if (window.DEMO_STATIC_DATA && !window.DEMO_STATIC_IMAGES) {
          /* Bản demo tĩnh chưa kèm ảnh trang sách (118 MB): vẽ ảnh sẽ thành hàng loạt
             khung vỡ, nên báo rõ một dòng thay thế. */
          images.appendChild(el('p', 'text-muted small mb-0',
                                 'Trang web này chưa kèm ảnh trang sách, chỉ có toàn văn chữ.'));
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
      }
      if (window.bootstrap && window.bootstrap.Modal) {
        window.bootstrap.Modal.getOrCreateInstance(modal).show();
      } else {
        modal.classList.add('show');
        modal.style.display = 'block';
        doc.body.classList.add('modal-open');
      }
    }).catch(function () { window.AIWait.hide(); fail(null, 'Không mở được tư liệu.'); });
  }

  /* -------------------------------------- bốn bảng tra cứu (tab 2 → tab 5) */
  /* Một khung duy nhất cho bốn tab: đọc ô lọc -> gọi bảng tra cứu -> vẽ thẻ -> đếm dòng ->
     "Xem thêm" cộng dồn. Chỉ `render` là khác nhau giữa bốn tab, nên chữ của sách đi qua
     textContent y như nhau ở cả bốn nơi.

     Chờ máy chủ dùng đúng kiểu khoá trang của "Trợ giúp" (static/js/ai_wait.js) như tab
     "Chủ đề": `show` TRƯỚC khi gọi, `hide` ở MỌI đường thoát — thành công, máy chủ báo lỗi,
     rớt mạng, và bản demo tĩnh (không có máy chủ để gọi). Thiếu một đường `hide` là trang
     bị khoá vĩnh viễn tới hết lượt xem. */
  var ANAL_PAGE = 24;   // mặc định của bảng tra cứu; trần mỗi lượt là 200

  /* Bản demo tĩnh chỉ kèm tệp cho tab "Chủ đề" (`materials.json`, `material/<id>.json`).
     Bốn bảng tra cứu phải quét cả kho nên không có tệp tương ứng: gọi máy chủ thì người mở
     chỉ nhận một lỗi im lặng, vì vậy chặn ngay từ đầu và nói rõ bằng tiếng Việt. */
  /* Có cầu nối ứng dụng (trang Pages đã trỏ Worker, static/js/app_bridge.js) thì bốn bảng tra cứu,
     hồ sơ nhân vật và nhận định AI gọi ĐÚNG route trên máy qua đường hầm — y như localhost. Chỉ khi
     không có cầu nối mới chặn và nói rõ bằng tiếng Việt. */
  function bridged() { return !!(window.AppBridge && window.AppBridge.on && window.AppBridge.on()); }
  function demoStatic() { return !!window.DEMO_STATIC_DATA && !bridged(); }

  function val(id) {
    var n = doc.getElementById(id);
    return n ? String(n.value || '').trim() : '';
  }
  function sourceLabel(kind) {
    return kind === 'dntl' ? 'Đại Nam thực lục' : 'Tài liệu khác';
  }
  /* Tên bài trong thẻ dẫn thẳng tới popup toàn văn sẵn có — cùng một cửa sổ cho cả năm tab,
     không dựng cửa thứ hai. */
  function materialButton(m) {
    var name = m.title || ('Tư liệu ' + m.id);
    var b = el('button', 'btn btn-link btn-sm p-0 text-start', name);
    b.type = 'button';
    b.setAttribute('aria-label', 'Mở toàn văn: ' + name);
    b.addEventListener('click', function () { openMaterialModal(m.id); });
    return b;
  }
  function materialLinks(rows, cap) {
    var links = el('div', 'mt-2 d-flex flex-wrap gap-2 align-items-center');
    links.appendChild(el('span', 'text-muted small', 'Bài có đoạn chép:'));
    (rows || []).slice(0, cap || 4).forEach(function (m) {
      links.appendChild(materialButton(m));
    });
    return links;
  }
  /* Vì sao người này đứng trong tab: NHÓM chữ tài liệu đã dùng + MỘT đoạn nguyên văn cho mỗi
     nhóm. Tab "Những người Phản Quốc" bắt buộc phải nói được điều này — cách gọi là của người
     viết sử thời ấy, phần mềm chỉ chép lại. */
  function evidenceBlocks(rows) {
    var box = el('div', 'd-flex flex-column gap-1 mt-1');
    (rows || []).forEach(function (g) {
      var line = el('div', 'd-flex flex-wrap gap-2 align-items-center');
      line.appendChild(el('span', 'badge bg-light text-dark border',
                           g.label + ' — ' + g.n + ' lần'));
      if (g.cue) {
        line.appendChild(el('span', 'text-muted small', 'chữ sách dùng: “' + g.cue + '”'));
      }
      box.appendChild(line);
      var quote = (g.quotes || [])[0];
      if (quote) {
        box.appendChild(el('blockquote',
          'blockquote border-start ps-3 mb-0 small text-muted', quote));
      }
    });
    return box;
  }
  function quotesBlock(quotes, cap) {
    var box = el('div', 'd-flex flex-column gap-2 mt-1');
    (quotes || []).slice(0, cap || 2).forEach(function (text) {
      box.appendChild(el('blockquote',
        'blockquote border-start ps-3 mb-0 small text-muted', text));
    });
    return box;
  }
  function cardOf(body, extraClass) {
    var card = el('div', 'card ' + (extraClass || 'mb-3'));
    card.appendChild(body);
    return card;
  }
  /* ------------------------------------------------------------ nhận định AI */
  /* Hai tab người có công / phản quốc: bộ dò chữ chỉ tìm ứng viên, còn AI đọc chính các đoạn
     trích của kho rồi kết luận + giải thích có dẫn [n]. Thẻ nào chưa có nhận định thì xếp
     hàng gọi `/person_ai/<key>` LẦN LƯỢT (máy chạy model trên CPU, gọi song song chỉ làm
     mọi thẻ cùng chậm). Mỗi lượt tìm mới tăng `aiGen` để bỏ hàng đợi của lượt cũ. */
  var AI_STYLE = {co_cong: 'bg-success', phan_quoc: 'bg-danger',
                  tranh_luan: 'bg-warning text-dark', khong_ro: 'bg-secondary'};
  var SIDE_NAME = {merit: 'Những Vị có công với Tổ Quốc', traitor: 'Những người Phản Quốc'};
  var aiQueue = [];
  var aiBusy = false;
  var aiGen = 0;

  function csrfToken() {
    var n = doc.getElementById('history-csrf');
    return n ? n.value : '';
  }
  function postJson(url, body) {
    return window.fetch(url, {method: 'POST', credentials: 'same-origin',
      headers: {'X-Requested-With': 'fetch', 'Content-Type': 'application/json',
                'Accept': 'application/json', 'X-CSRF-Token': csrfToken()},
      body: JSON.stringify(body || {})})
      .then(function (r) { return r.json(); });
  }
  /* Lời giải thích: "[2]" thành nút nhỏ cuộn tới đúng trích dẫn bên dưới. */
  function explanationNode(text, cites, uid) {
    var p = el('p', 'small mb-2');
    var have = {};
    (cites || []).forEach(function (c) { have[c.n] = true; });
    String(text || '').split(/(\[\d{1,2}\])/).forEach(function (part) {
      var m = /^\[(\d{1,2})\]$/.exec(part);
      if (m && have[m[1]]) {
        var a = el('a', 'history-ai-ref', '[' + m[1] + ']');
        a.href = '#' + uid + '-c' + m[1];
        a.addEventListener('click', function (ev) {
          ev.preventDefault();
          var target = doc.getElementById(uid + '-c' + m[1]);
          if (target) {
            target.scrollIntoView({block: 'nearest', behavior: 'smooth'});
            target.classList.add('bg-warning-subtle');
            window.setTimeout(function () { target.classList.remove('bg-warning-subtle'); }, 1600);
          }
        });
        p.appendChild(a);
      } else if (part) {
        p.appendChild(doc.createTextNode(part));
      }
    });
    return p;
  }
  function renderAI(box, ai, side) {
    clear(box);
    box.className = 'history-ai border rounded p-2 mb-2 bg-light';
    var uid = box.getAttribute('data-uid');
    var head = el('div', 'd-flex flex-wrap gap-2 align-items-center mb-1');
    head.appendChild(el('span', 'fw-semibold small', 'AI nhận định:'));
    head.appendChild(el('span', 'badge ' + (AI_STYLE[ai.verdict] || 'bg-secondary'),
                        ai.label || ai.verdict));
    if (typeof ai.confidence === 'number') {
      head.appendChild(el('span', 'text-muted small',
                          'độ tin cậy ' + Math.round(ai.confidence * 100) + '%'));
    }
    box.appendChild(head);
    if (ai.identity) box.appendChild(el('p', 'small text-muted mb-1', ai.identity));
    if (ai.summary) box.appendChild(el('p', 'small fw-semibold mb-1', ai.summary));
    if (ai.explanation) box.appendChild(explanationNode(ai.explanation, ai.citations, uid));
    var cites = ai.citations || [];
    if (cites.length) {
      box.appendChild(el('div', 'small fw-semibold mb-1', 'Dẫn tư liệu:'));
      var list = el('ol', 'list-unstyled small mb-1 d-flex flex-column gap-1');
      cites.forEach(function (c) {
        var li = el('li', 'border-start ps-2');
        li.id = uid + '-c' + c.n;
        var top = el('div', 'd-flex flex-wrap gap-1 align-items-center');
        top.appendChild(el('span', 'fw-semibold', '[' + c.n + ']'));
        if (c.material_id) {
          top.appendChild(materialButton({id: c.material_id, title: c.title}));
        } else if (c.title) {
          top.appendChild(el('span', '', c.title));
        }
        li.appendChild(top);
        li.appendChild(el('div', 'text-muted fst-italic', '“' + c.quote + '”'));
        list.appendChild(li);
      });
      box.appendChild(list);
    }
    if (side && ai.fits === false) {
      var card = box.closest('.card');
      if (card) card.classList.add('opacity-75');
      box.appendChild(el('div', 'alert alert-warning small py-1 px-2 mb-1',
        'AI kết luận người này không thuộc nhóm "' + SIDE_NAME[side] + '": tư liệu chỉ có ' +
        'chữ trùng đứng gần tên. Lần tìm sau người này sẽ không hiện trong tab này nữa.'));
    }
    box.appendChild(el('div', 'text-muted', '')).appendChild(el('small', '',
      'Nhận định do AI tổng hợp từ đoạn trích trên và hiểu biết sử học chung; hãy mở tư ' +
      'liệu gốc để đối chiếu.'));
  }
  function aiPending(box, text, kind) {
    clear(box);
    box.className = 'history-ai border rounded p-2 mb-2 small ' +
      (kind === 'error' ? 'border-danger-subtle text-danger' : 'text-muted');
    if (kind !== 'error') {
      var spin = el('span', 'spinner-border spinner-border-sm me-2');
      spin.setAttribute('role', 'status');
      box.appendChild(spin);
    }
    box.appendChild(doc.createTextNode(text));
  }
  function aiRetry(box, job, message) {
    aiPending(box, message + ' ', 'error');
    var b = el('button', 'btn btn-link btn-sm p-0 align-baseline', 'Phân tích lại');
    b.type = 'button';
    b.addEventListener('click', function () {
      job.gen = aiGen;
      aiPending(box, 'Đang chờ AI phân tích…');
      aiQueue.push(job);
      aiPump();
    });
    box.appendChild(b);
  }
  function aiPump() {
    if (aiBusy) return;
    var job = aiQueue.shift();
    while (job && (job.gen !== aiGen || !doc.body.contains(job.box))) job = aiQueue.shift();
    if (!job) return;
    aiBusy = true;
    aiPending(job.box, 'AI đang đọc tư liệu và phân tích…');
    postJson(BASE + '/person_ai/' + encodeURIComponent(job.key) + '?side=' + job.side, {})
      .then(function (d) {
        aiBusy = false;
        if (d && d.ok && d.ai) renderAI(job.box, d.ai, job.side);
        else aiRetry(job.box, job, (d && d.message) || 'AI chưa phân tích được.');
        aiPump();
      }).catch(function () {
        aiBusy = false;
        aiRetry(job.box, job, 'Mất kết nối khi gọi AI.');
        aiPump();
      });
  }
  var aiSeq = 0;
  function aiBox(r, side) {
    var box = el('div', 'history-ai');
    aiSeq += 1;
    box.setAttribute('data-uid', 'hai' + aiSeq);
    if (r.ai) {
      renderAI(box, r.ai, side);
    } else {
      aiPending(box, 'Đang chờ AI phân tích…');
      aiQueue.push({key: r.key, side: side, box: box, gen: aiGen});
      window.setTimeout(aiPump, 0);
    }
    return box;
  }
  function personRenderer(side) {
    return function (r) { return renderPerson(r, side); };
  }

  function renderPerson(r, side) {
    var body = el('div', 'card-body');
    body.appendChild(el('h3', 'h6 mb-1', r.name));
    var meta = [];
    if (r.role) meta.push(r.role);
    meta.push('được nhắc ' + r.mentions + ' lần trong ' + r.materials_count + ' tư liệu');
    if (r.years && r.years.length) {
      meta.push('năm xuất hiện bên cạnh tên: ' + r.years.slice(0, 10).join(', ') +
                (r.years.length > 10 ? '…' : ''));
    }
    body.appendChild(el('p', 'text-muted small mb-2', meta.join(' — ')));
    if (side) body.appendChild(aiBox(r, side));
    if (side && (r.evidence || []).length) {
      body.appendChild(el('div', 'small text-muted mt-1', 'Chữ tư liệu dùng quanh tên (bộ dò chữ):'));
    }
    body.appendChild(evidenceBlocks(r.evidence));
    var silent = !(r.evidence || []).some(function (g) { return (g.quotes || []).length; });
    if (silent && (r.quotes || []).length) body.appendChild(quotesBlock(r.quotes, 2));
    if ((r.materials || []).length) body.appendChild(materialLinks(r.materials, 4));
    return cardOf(body);
  }
  function renderMark(r) {
    var body = el('div', 'card-body py-2');
    var head = el('div', 'd-flex flex-wrap gap-2 align-items-center');
    /* Chữ sách ghi đúng nguyên trạng ("7-2-1931", "năm Đinh Mùi", "Gia Long năm thứ 6") nên
       nó đứng đầu dòng; nhãn can chi/niên hiệu chỉ nói cách ghi của sách. */
    head.appendChild(el('strong', '', r.text || r.label));
    head.appendChild(el('span', 'badge bg-light text-dark border', r.precision_label));
    if (r.kind_label) head.appendChild(el('span', 'badge bg-secondary', r.kind_label));
    body.appendChild(head);
    body.appendChild(el('p', 'small text-muted mt-2 mb-1', r.label));
    body.appendChild(el('p', 'text-muted small mb-0', sourceLabel(r.source_kind) +
                                   (r.grade ? ' — lớp ' + r.grade : '') +
                                   (r.year ? ' — năm ' + r.year : '')));
    body.appendChild(materialLinks([{id: r.mid, title: r.title}], 1));
    return cardOf(body, 'mb-2');
  }
  function renderEvent(r) {
    var body = el('div', 'card-body');
    body.appendChild(el('h3', 'h6 mb-1', r.name));
    var meta = [r.kind_label,
                'sách chép ' + r.mentions + ' lần trong ' + r.materials_count + ' tư liệu'];
    if (r.year_first && r.year_last) {
      meta.push(r.year_first === r.year_last ? 'năm ' + r.year_first
                                             : 'khoảng ' + r.year_first + '–' + r.year_last);
    }
    if (r.places && r.places.length) meta.push('nơi: ' + r.places.join(', '));
    body.appendChild(el('p', 'text-muted small mb-2', meta.join(' — ')));
    if (r.quotes && r.quotes.length) body.appendChild(quotesBlock(r.quotes, 3));
    if ((r.materials || []).length) body.appendChild(materialLinks(r.materials, 4));
    return cardOf(body);
  }
  /* Đổ thêm `<option>` vào ô xổ đã có sẵn mục "tất cả" — chỉ làm MỘT lần cho mỗi ô, vì
     "Xem thêm" gọi lại cùng bảng nhiều lượt mà ô lọc thì không đổi danh mục. */
  function fillSelect(selectId, rows, label) {
    var sel = doc.getElementById(selectId);
    if (!sel || sel.getAttribute('data-filled') === '1') return;
    (rows || []).forEach(function (row) {
      var opt = doc.createElement('option');
      opt.value = row.key;
      opt.textContent = label(row);
      sel.appendChild(opt);
    });
    sel.setAttribute('data-filled', '1');
  }
  /* Ô chọn của tab "Những Vị có công" nạp từ `/meritorious/options`: danh sách ấy quét cả
     dẫn chứng một lần nên vị bị trần 2 dẫn chứng của danh sách tự động loại ra vẫn tìm được. */
  var meritOptionsBusy = false;
  var meritOptionsDone = false;
  /* Trả về promise để tab "có công" NẠP TUẦN TỰ: hai lượt chờ chồng nhau thì lượt ngắn hơn
     mở khoá lúc lượt dài vẫn còn chạy — người đọc bị khoá lại/open lại hai lần trong một
     cú bấm. `null` = chẳng có gì để chờ (đã nạp xong, hoặc bản demo). */
  function loadMeritOptions() {
    var sel = doc.getElementById('history-merit-figure');
    if (!sel || meritOptionsDone || meritOptionsBusy) return null;
    if (demoStatic()) {
      meritOptionsDone = true;
      setStatus('Trang web này chưa kèm danh sách Vị có công; toàn văn và ảnh tư liệu vẫn xem ' +
                'được bình thường.', 'warning');
      return null;
    }
    meritOptionsBusy = true;
    window.AIWait.show('Đang nạp danh sách Vị có công với Tổ Quốc.');
    return get(BASE + '/meritorious/options').then(function (d) {
      meritOptionsBusy = false;
      window.AIWait.hide();
      if (!d || !d.ok) {
        setStatus((d && d.message) || 'Không tải được danh sách Vị có công.', 'warning');
        return;
      }
      meritOptionsDone = true;
      fillSelect('history-merit-figure', d.persons, function (p) {
        return p.name + ' — ' + p.role + ' (' + p.evidence + ' dẫn chứng)';
      });
    }).catch(function () {
      meritOptionsBusy = false;
      window.AIWait.hide();
      setStatus('Không tải được danh sách Vị có công.', 'warning');
    });
  }
  /* Tab "Nhân vật" và ô "Nhân vật liên quan" của tab "Sự kiện" dùng chung một danh sách nạp
     từ `/figures`; `search_events` nhận đúng tham số `figure` nên ô ấy lọc thật. Bản demo tĩnh
     không có endpoint này thì nói rõ, đừng để người xem chờ một thứ không tồn tại. */
  var figuresBusy = false;
  var figuresDone = false;
  /* Hồ sơ một nhân vật có thể kèm hàng trăm tư liệu (Minh Mệnh: 325 bài, 830 đoạn chép,
     279 KB chữ). Đổ hết vào một vùng thì trang nặng mà không ai đọc nổi, nên hiển thị
     40 bài đầu rồi nói rõ còn bao nhiêu — số liệu đầy đủ vẫn nằm ở dòng thống kê trên. */
  var figureMaterialCap = 40;

  function figureLabel(f) {
    return f.name + ' — ' + f.role + ' (' + f.mentions + ' lượt nhắc)';
  }
  function loadFigures() {
    var sel = doc.getElementById('history-figure-select');
    var eventSel = doc.getElementById('history-event-figure');
    if (!sel && !eventSel) return null;
    if (figuresDone || figuresBusy) return null;
    if (demoStatic()) {
      figuresDone = true;
      setStatus('Trang web này chưa kèm danh sách nhân vật. Toàn văn và ảnh từng tư liệu vẫn xem ' +
                'được ở tab "Chủ đề".', 'warning');
      return null;
    }
    figuresBusy = true;
    window.AIWait.show('Đang nạp danh sách nhân vật lịch sử.');
    return get(BASE + '/figures').then(function (d) {
      figuresBusy = false;
      window.AIWait.hide();
      if (!d || !d.ok) {
        setStatus((d && d.message) || 'Không tải được danh sách nhân vật.', 'warning');
        return;
      }
      figuresDone = true;
      if (sel) fillSelect('history-figure-select', d.figures, figureLabel);
      if (eventSel) fillSelect('history-event-figure', d.figures, figureLabel);
    }).catch(function () {
      figuresBusy = false;
      window.AIWait.hide();
      setStatus('Không tải được danh sách nhân vật.', 'warning');
    });
  }

  /* Hồ sơ một nhân vật: tên, lời nhận định trung lập, số lượt sách nhắc, rồi từng tư liệu kèm
     nguyên văn đoạn chép có tên — bấm "Mở toàn văn" là đọc cả bài chứa đoạn ấy. Chữ từ tài
     liệu chỉ đi qua textContent, không nối chuỗi HTML. */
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
    var rows = f.materials || [];
    rows.slice(0, figureMaterialCap).forEach(function (m) {
      var body = el('div', 'card-body py-2');
      body.appendChild(el('h4', 'h6 mb-1', m.title));
      (m.snippets || []).forEach(function (text) {
        body.appendChild(el('blockquote',
                            'blockquote border-start ps-3 mt-2 mb-0 small text-muted', text));
      });
      var open = el('button', 'btn btn-link p-0 text-start', 'Mở toàn văn tư liệu');
      open.type = 'button';
      open.addEventListener('click', function () { openMaterialModal(m.id); });
      body.appendChild(open);
      materials.appendChild(cardOf(body, 'mb-2'));
    });
    if (rows.length > figureMaterialCap) {
      materials.appendChild(el('p', 'small text-muted mb-0',
        'Còn ' + (rows.length - figureMaterialCap) + ' tư liệu khác cũng nhắc tên nhân vật này.'
        + ' Muốn đọc cả bài, hãy tra theo chủ đề ở tab "Chủ đề".'));
    }
    box.hidden = false;
  }
  function openFigure(key) {
    var box = doc.getElementById('history-figure-detail');
    if (!key) { if (box) box.hidden = true; return; }
    if (demoStatic()) {
      setStatus('Trang web này chưa kèm hồ sơ từng nhân vật.', 'warning');
      return;
    }
    clearStatus();
    window.AIWait.show('Đang tra hồ sơ nhân vật trong tư liệu.');
    return get(BASE + '/figure/' + encodeURIComponent(key)).then(function (d) {
      window.AIWait.hide();
      if (!d || !d.ok) { fail(d, 'Không tải được thông tin nhân vật.'); return; }
      renderFigure(d.figure);
    }).catch(function () {
      window.AIWait.hide();
      fail(null, 'Không tải được thông tin nhân vật.');
    });
  }

  function annalsQuery(cfg) {
    var params = [];
    var picked = cfg.select ? val(cfg.select) : '';
    if (picked) params.push('key=' + encodeURIComponent(picked));
    (cfg.fields || []).forEach(function (f) {
      var v = val(f.id);
      if (v && v !== (f.def || '')) params.push(f.name + '=' + encodeURIComponent(v));
    });
    return params.join('&');
  }
  function makeAnnals(cfg) {
    var state = {offset: 0, total: 0, busy: false, loaded: false};
    function box() { return doc.getElementById(cfg.pre + '-list'); }
    function draw(rows, append) {
      var host = box();
      if (!host) return;
      if (!append) clear(host);
      if (!rows.length && !append) {
        host.appendChild(el('p', 'text-muted', cfg.empty));
        return;
      }
      rows.forEach(function (r) { host.appendChild(cfg.render(r)); });
    }
    function updateCount() {
      var n = doc.getElementById(cfg.pre + '-count');
      if (n) {
        n.textContent = state.total
          ? 'Có ' + state.total + ' ' + cfg.unit + ', đang hiện ' + state.offset + '.'
          : 'Không có ' + cfg.unit + ' nào khớp điều kiện tìm.';
      }
      var more = doc.getElementById(cfg.pre + '-more');
      if (more) more.hidden = !(state.offset < state.total);
    }
    function sayEmpty(text) {
      var host = box();
      if (host) { clear(host); host.appendChild(el('p', 'text-muted', text)); }
      var n = doc.getElementById(cfg.pre + '-count');
      if (n) n.textContent = '';
      var more = doc.getElementById(cfg.pre + '-more');
      if (more) more.hidden = true;
    }
    function load(append) {
      var host = box();
      if (!host || state.busy) return;
      if (demoStatic()) {
        state.loaded = true;
        sayEmpty(cfg.demo);
        return;
      }
      state.busy = true;
      clearStatus();
      if (!append) state.offset = 0;
      if (!append && cfg.side) { aiGen += 1; aiQueue = []; }
      window.AIWait.show(append ? cfg.waitMore : cfg.wait);
      var url = BASE + cfg.url + '?limit=' + ANAL_PAGE + '&offset=' + state.offset;
      var qs = annalsQuery(cfg);
      if (qs) url += '&' + qs;
      get(url).then(function (d) {
        state.busy = false;
        window.AIWait.hide();
        if (!d || !d.ok) {
          if (!append) { state.total = 0; state.offset = 0; draw([], false); }
          updateCount();
          fail(d, cfg.fail);
          return;
        }
        if (cfg.groupsSelect) {
          fillSelect(cfg.groupsSelect, d.groups, function (g) { return g.label; });
        }
        var rows = d[cfg.list] || [];
        state.total = d.total || 0;
        draw(rows, append);
        state.offset += rows.length;
        state.loaded = true;
        updateCount();
        if (cfg.side && d.ai_excluded) {
          var n = doc.getElementById(cfg.pre + '-count');
          if (n) {
            n.textContent += ' AI đã loại ' + d.ai_excluded + ' người tư liệu có chữ trùng ' +
              'nhưng không thuộc nhóm này.';
          }
        }
      }).catch(function () {
        state.busy = false;
        window.AIWait.hide();
        if (!append) { state.total = 0; state.offset = 0; draw([], false); }
        updateCount();
        fail(null, cfg.fail);
      });
    }
    function reset() {
      (cfg.fields || []).forEach(function (f) {
        var n = doc.getElementById(f.id);
        if (n) n.value = f.def || '';
      });
      if (cfg.select) {
        var sel = doc.getElementById(cfg.select);
        if (sel) sel.value = '';
      }
      load(false);
    }
    function wire() {
      var btn = doc.getElementById(cfg.pre + '-btn');
      if (btn) btn.addEventListener('click', function () { load(false); });
      var again = doc.getElementById(cfg.pre + '-reset');
      if (again) again.addEventListener('click', reset);
      var more = doc.getElementById(cfg.pre + '-more');
      if (more) more.addEventListener('click', function () { load(true); });
      if (cfg.select) {
        var sel = doc.getElementById(cfg.select);
        if (sel) sel.addEventListener('change', function () { load(false); });
      }
      /* Ô nhập nằm trong form chung của trang: không chặn Enter thì trình duyệt gửi form đi
         nơi khác và người dùng mất cả danh sách đang xem. */
      (cfg.fields || []).forEach(function (f) {
        var n = doc.getElementById(f.id);
        if (!n || n.tagName !== 'INPUT') return;
        n.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter') { ev.preventDefault(); load(false); }
        });
      });
    }
    return {load: load, wire: wire, state: state, reset: reset};
  }

  var ANNALS = [
    {tab: 'history-tab-merit', pre: 'history-merit', url: '/meritorious', list: 'persons',
     select: 'history-merit-figure', groupsSelect: 'history-merit-cue',
     loadOptions: loadMeritOptions, side: 'merit',
     unit: 'người', render: personRenderer('merit'),
     wait: 'Đang tra cứu những Vị có công với Tổ Quốc.',
     waitMore: 'Đang nạp thêm những Vị có công với Tổ Quốc.',
     empty: 'Không tìm thấy ai được tài liệu xưng tụng trong bộ lọc này. Thử giảm số lần ' +
            'được chép, bỏ nhóm lời lẽ hoặc đổi khoảng năm.',
     demo: 'Trang web này chưa kèm bảng tra cứu người có công. Toàn văn và ảnh từng tư liệu vẫn ' +
           'xem được ở tab "Chủ đề".',
     fail: 'Không tải được danh sách những Vị có công.',
     fields: [{id: 'history-merit-cue', name: 'cue', def: 'all'},
              {id: 'history-merit-min', name: 'min_evidence'},
              {id: 'history-merit-year-min', name: 'year_min'},
              {id: 'history-merit-year-max', name: 'year_max'},
              {id: 'history-merit-source', name: 'source', def: 'all'},
              {id: 'history-merit-grade', name: 'grade'},
              {id: 'history-merit-sort', name: 'sort', def: 'score'}]},
    {tab: 'history-tab-traitor', pre: 'history-traitor', url: '/traitors', list: 'persons',
     side: 'traitor', unit: 'người', render: personRenderer('traitor'),
     wait: 'Đang tra cứu chữ mà tài liệu đã dùng.',
     waitMore: 'Đang nạp thêm kết quả.',
     empty: 'Không có người nào bị tài liệu gán chữ ấy trong bộ lọc này. Thử giảm số lần bị ' +
            'chép, đổi nhóm lời lẽ hoặc bỏ khoảng năm.',
     demo: 'Trang web này chưa kèm bảng tra cứu này. Toàn văn và ảnh từng tư liệu vẫn xem được ở ' +
           'tab "Chủ đề".',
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
     wait: 'Đang tra cứu các mốc thời gian trong tài liệu.',
     waitMore: 'Đang nạp thêm mốc thời gian.',
     empty: 'Chưa có mốc nào khớp bộ lọc. Khoảng năm chỉ áp dụng cho mốc ghi năm dương lịch ' +
            '— thử bỏ khoảng năm hoặc đổi cách ghi thời gian.',
     demo: 'Trang web này chưa kèm bảng mốc thời gian. Toàn văn và ảnh từng tư liệu vẫn xem được ' +
           'ở tab "Chủ đề".',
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
     unit: 'sự kiện', render: renderEvent, loadOptions: loadFigures,
     wait: 'Đang tra cứu các sự kiện trong tài liệu.',
     waitMore: 'Đang nạp thêm sự kiện.',
     empty: 'Chưa tìm thấy sự kiện nào khớp bộ lọc. Hãy thử chữ khác, bỏ ô "Nơi xảy ra" ' +
            '(nhiều sự kiện không được sách ghi nơi chốn) hoặc đổi loại sự kiện.',
     demo: 'Trang web này chưa kèm bảng sự kiện. Toàn văn và ảnh từng tư liệu vẫn xem được ở ' +
           'tab "Chủ đề".',
     fail: 'Không tải được danh sách sự kiện.',
     fields: [{id: 'history-event-q', name: 'q'},
              {id: 'history-event-kind', name: 'kind', def: 'all'},
              {id: 'history-event-figure', name: 'figure'},
              {id: 'history-event-place', name: 'place'},
              {id: 'history-event-year-min', name: 'year_min'},
              {id: 'history-event-year-max', name: 'year_max'},
              {id: 'history-event-source', name: 'source', def: 'all'},
              {id: 'history-event-grade', name: 'grade'},
              {id: 'history-event-sort', name: 'sort', def: 'mentions'}]}
  ];
  var annals = {};

  /* Bấm nút tab lần đầu mới tải: khỏi quét bốn bảng cùng lúc khi mở trang, vì mỗi bảng đều
     đọc cả kho. Tab có ô chọn thì lần bấm ấy nạp danh sách cho ô TRƯỚC, rồi mới tra — hai
     lượt chờ xếp hàng nên lớp phủ khoá trang đúng một lần cho mỗi lượt. */
  function wireTabLazy(cfg) {
    var btn = doc.getElementById(cfg.tab);
    if (!btn) return;
    btn.addEventListener('click', function () {
      function go() {
        if (!annals[cfg.pre].state.loaded) annals[cfg.pre].load(false);
      }
      if (!cfg.loadOptions) { go(); return; }
      if (cfg.pending) return;
      var job = cfg.loadOptions();
      if (!job || !job.then) { go(); return; }
      cfg.pending = true;
      job.then(function () { cfg.pending = false; go(); },
               function () { cfg.pending = false; go(); });
    });
  }

  /* ------------------------------------------------------------ nối dây */
  function wire() {
    /* Chọn chủ đề = nạp ngay danh sách của chủ đề đó bên dưới ô xổ. Bốn tab kia nối dây
       riêng: thiếu ô của tab nào thì chỉ tab đó im lặng, không được kéo cả trang xuống
       theo (`return` sớm từng khiến bốn tab mất hết nút bấm). */
    var topicSelect = doc.getElementById('history-topic-select');
    if (topicSelect) {
      indexTopicLabels();
      topicSelect.addEventListener('change', function () {
        loadTopicMaterials(false);
      });
      var topicMore = doc.getElementById('history-topic-more');
      if (topicMore) topicMore.addEventListener('click', function () {
        loadTopicMaterials(true);
      });
    }
    ANNALS.forEach(function (cfg) {
      annals[cfg.pre] = makeAnnals(cfg);
      annals[cfg.pre].wire();
      wireTabLazy(cfg);
    });
    /* Tab "Nhân vật" không phải một bảng tra phân trang nên không đi qua `makeAnnals`: lần
       bấm đầu nạp danh sách (quét cả kho, đừng làm sẵn khi mở trang), chọn tên thì tra hồ sơ. */
    var figureTab = doc.getElementById('history-tab-figure');
    if (figureTab) {
      figureTab.addEventListener('click', function () { loadFigures(); });
    }
    var figureSelect = doc.getElementById('history-figure-select');
    if (figureSelect) {
      figureSelect.addEventListener('change', function () {
        openFigure(figureSelect.value);
      });
    }
  }
  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', wire);
  } else {
    wire();
  }
})(window);
