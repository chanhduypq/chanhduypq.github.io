/* Trang "Tư liệu lịch sử" (công khai): Tab "Chủ đề" có một ô xổ select2, chọn
   xong là danh sách tư liệu nạp bên dưới và nút "Xem chi tiết" mở popup toàn văn.
   Bốn tab tra cứu (có công / phản quốc / mốc thời gian / sự kiện) đang trống nên
   không còn mã tải dữ liệu — route vẫn còn, dựng lại UI thì viết phần nối dây sau.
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
    if (!append) {
      topicOffset = 0;
      topicReport('Đang tìm tư liệu cho chủ đề "' + (topicLabels[key] || key) + '"…');
    }
    var url = BASE + '/materials?topics=' + encodeURIComponent(key) +
              '&limit=' + PAGE_SIZE + '&offset=' + (append ? topicOffset : 0);
    get(url).then(function (d) {
      topicBusy = false;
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
    title.textContent = 'Đang mở tư liệu…';
    if (meta) meta.textContent = '';
    if (linkWrap) { linkWrap.hidden = true; }
    if (link) { link.removeAttribute('href'); }
    if (badgeBox) clear(badgeBox);
    clear(body);
    if (images) clear(images);
    get(BASE + '/material/' + encodeURIComponent(id)).then(function (d) {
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
                                 'Bản demo chưa kèm ảnh trang sách, chỉ có toàn văn chữ.'));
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
    }).catch(function () { fail(null, 'Không mở được tư liệu.'); });
  }

  /* ------------------------------------------------------------ nối dây */
  function wire() {
    /* Chọn chủ đề = nạp ngay danh sách của chủ đề đó bên dưới ô xổ. */
    var topicSelect = doc.getElementById('history-topic-select');
    if (!topicSelect) return;
    indexTopicLabels();
    topicSelect.addEventListener('change', function () {
      loadTopicMaterials(false);
    });
    var topicMore = doc.getElementById('history-topic-more');
    if (topicMore) topicMore.addEventListener('click', function () {
      loadTopicMaterials(true);
    });
  }
  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', wire);
  } else {
    wire();
  }
})(window);
