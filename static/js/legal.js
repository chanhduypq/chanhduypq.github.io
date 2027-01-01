/* Trang "Luật Sư" (công khai): lọc kho văn bản pháp luật theo loại/năm/lĩnh vực
   + tìm chữ; xem toàn văn; soạn thảo văn bản kiện tụng/bào chữa bằng AI cục bộ
   với căn cứ thật từ kho. Mọi nội dung động (kể cả chữ tải từ nguồn ngoài và
   bản soạn AI) dựng bằng createElement/textContent, không innerHTML — chống XSS. */
(function (window) {
  'use strict';
  if (window.__legalWired) return;
  window.__legalWired = true;

  /* common.js nap TRƯỚC mọi script module (base/head.html) và đưa hàm chung `safeHref`;
     nhánh dự phòng chỉ nhận http/https, dùng cho trường hợp tệp cache cũ chưa có hàm. */
  var guardHref = (typeof window !== 'undefined' && window.safeHref) || function (u) {
    return /^https?:\/\//i.test(String(u === null || u === undefined ? '' : u).trim())
      ? String(u).trim() : '';
  };
  var doc = window.document;
  var BASE = '/luat-su';
  var PAGE_SIZE = 12;
  var offset = 0;
  var total = 0;
  var busy = false;
  var drafting = false;
  var chatting = false;
  var chatHistory = [];
  var lastRows = [];

  function fetchJson(url) {
    return window.fetch(url, {credentials: 'same-origin',
      headers: {'X-Requested-With': 'fetch'}})
      .then(function (r) { return r.json(); });
  }

  /* Bản demo (GitHub Pages) không có máy chủ của hệ thống: việc đọc đã chạy bằng tệp JSON
     xuất sẵn (DEMO_STATIC_DATA), riêng hai việc AI — soạn văn bản và tư vấn — thì không.
     Có cờ DEMO_AI_MESSAGE (do tools/deploy_github_pages.py châm vào) thì nói ngay lý do,
     đừng gọi `/luat-su/draft` hay `/luat-su/chat` rồi bắt người xem chờ một hàng chữ đỏ.
     Ứng dụng thật không có cờ này nên mọi thứ y hệt như trước. */
  function demoAiText() {
    return window.AIWait ? window.AIWait.demoText() : '';
  }

  /* ---------------- bản demo tĩnh (GitHub Pages) ----------------
     Trang này không có bảng chữ nào do máy chủ vẽ — danh sách văn bản hiện lên từ
     `/luat-su/documents`, toàn văn từ `/luat-su/document/<id>`. Pages không chạy Flask nên
     cả hai trả 404, và người xem thấy một trang trống. Tool xuất trang
     (`tools/export_static_site.py`) đặt cạnh trang hai loại tệp — `luat-su/documents.json`
     (chỉ mục cả kho, đã sắp đúng thứ tự máy chủ, đã bỏ toàn văn) và
     `luat-su/document/<id>.json` (toàn văn một văn bản) — rồi bật `window.DEMO_STATIC_DATA`.
     Có cờ thì lọc/nâng trang chạy trong trình duyệt trên dữ liệu thật; không có cờ (ứng dụng
     có máy chủ) thì mọi thứ y hệt như trước.
     Khác biệt duy nhất: tìm chữ chỉ quét tên/số hiệu/trích yếu vì toàn văn nằm ở tệp riêng. */
  var staticIndex = null;

  function pathOf(url) {
    var i = url.indexOf('?');
    return i < 0 ? url : url.slice(0, i);
  }
  /* Bỏ dấu + chữ hoa: đúng cách máy chủ so chuỗi (bảng khai báo utf8mb4_general_ci nên
     "bo luat" vẫn tìm thấy "Bộ luật"), nên người gõ không dấu vẫn ra kết quả như trong app.
     NFD tách dấu khỏi chữ cái rồi lược bỏ; riêng "đ" không tách được nên thay tay. */
  function fold(text) {
    return String(text || '').toLowerCase().normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd');
  }
  function matches(row, params) {
    var loai = params.get('loai') || '';
    if (loai && row.loai !== loai) return false;
    var yf = parseInt(params.get('year_from'), 10);
    var yt = parseInt(params.get('year_to'), 10);
    var nam = parseInt(row.nam_ban_hanh, 10);
    if (!isNaN(yf) && (isNaN(nam) || nam < yf)) return false;
    if (!isNaN(yt) && (isNaN(nam) || nam > yt)) return false;
    var keys = (params.get('linh_vuc') || '').split(',').filter(function (k) { return k; });
    if (keys.length) {
      var have = row.linh_vuc || [];
      var test = params.get('mode') === 'and' ? 'every' : 'some';
      if (!keys[test](function (k) { return have.indexOf(k) >= 0; })) return false;
    }
    var needle = fold(params.get('q'));
    if (needle) {
      var hay = [row.ten, row.so_hieu, row.trich_yeu].map(fold).join(' ');
      if (hay.indexOf(needle) < 0) return false;
    }
    return true;
  }
  function loadStaticIndex() {
    if (staticIndex) return Promise.resolve(staticIndex);
    return fetchJson('/luat-su/documents.json').then(function (d) {
      staticIndex = d || {};
      return staticIndex;
    });
  }
  function staticPayload(url) {
    var path = pathOf(url);
    if (path === '/luat-su/documents') {
      var params = new window.URLSearchParams(url.slice(path.length + 1));
      var limit = parseInt(params.get('limit'), 10) || 0;
      var offset = parseInt(params.get('offset'), 10) || 0;
      return loadStaticIndex().then(function (idx) {
        var rows = (idx.documents || []).filter(function (row) {
          return matches(row, params);
        });
        return {ok: true, total: rows.length, documents: rows.slice(offset, limit > 0
                ? offset + limit : rows.length),
                loai_labels: idx.loai_labels || {}, linh_vuc: idx.linh_vuc || {}};
      });
    }
    if (path.indexOf('/luat-su/document/') === 0) {
      return fetchJson('/luat-su/document/' +
                 encodeURIComponent(path.slice('/luat-su/document/'.length)) + '.json');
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
  function val(id) {
    var n = doc.getElementById(id);
    return n ? String(n.value || '').replace(/^\s+|\s+$/g, '') : '';
  }
  function setStatus(text, kind) {
    var s = doc.getElementById('legal-status');
    if (!s) return;
    s.hidden = false;
    s.className = 'mt-3 mb-2 alert alert-' + (kind || 'info');
    s.textContent = text;
  }
  function clearStatus() {
    var s = doc.getElementById('legal-status');
    if (s) { s.hidden = true; s.textContent = ''; }
  }
  function fail(data, fallback) {
    setStatus((data && data.message) || fallback ||
              'Có lỗi xảy ra. Vui lòng thử lại sau.', 'danger');
  }
  /* Chuyển sang tab của trang: nội dung từng vùng nằm trong một tab riêng nên sau khi có kết
     quả phải mở đúng tab cho người dùng thấy. Bootstrap thiếu thì chỉ nội dung đổi, tab giữ
     nguyên — trang vẫn dùng được. */
  function showTab(buttonId) {
    var button = doc.getElementById(buttonId);
    if (!button || !window.bootstrap || !window.bootstrap.Tab) return;
    try { new window.bootstrap.Tab(button).show(); } catch (e) { /* chưa có tab */ }
  }

  /* ------------------------------------------------------------ bộ lọc */
  function selectedLinhVuc() {
    var out = [];
    var chips = doc.querySelectorAll('.legal-linh-vuc-chip');
    Array.prototype.forEach.call(chips, function (chip) {
      if (chip.getAttribute('aria-pressed') === 'true') {
        out.push(chip.getAttribute('data-linh-vuc'));
      }
    });
    return out;
  }
  function filterQuery() {
    var params = [];
    var keys = selectedLinhVuc();
    if (keys.length) params.push('linh_vuc=' + encodeURIComponent(keys.join(',')));
    var mode = doc.getElementById('legal-linh-vuc-mode');
    if (mode && mode.checked) params.push('mode=and');
    var loai = val('legal-loai');
    if (loai) params.push('loai=' + encodeURIComponent(loai));
    var yf = val('legal-year-from');
    if (yf) params.push('year_from=' + encodeURIComponent(yf));
    var yt = val('legal-year-to');
    if (yt) params.push('year_to=' + encodeURIComponent(yt));
    var q = val('legal-q');
    if (q) params.push('q=' + encodeURIComponent(q));
    return params.join('&');
  }

  /* ------------------------------------------------------------ danh sách */
  function linhVucBadges(keys, labels) {
    var box = el('div', 'd-flex flex-wrap gap-1');
    (keys || []).forEach(function (k) {
      box.appendChild(el('span', 'badge bg-info text-dark',
                         (labels && labels[k]) || k));
    });
    return box;
  }
  function docMeta(m, loaiLabels) {
    var meta = [];
    if (m.so_hieu) meta.push('Số hiệu: ' + m.so_hieu);
    if (m.loai && loaiLabels && loaiLabels[m.loai]) meta.push(loaiLabels[m.loai]);
    if (m.ngay_ban_hanh) meta.push('Ban hành ngày ' + m.ngay_ban_hanh);
    else if (m.nam_ban_hanh) meta.push('Ban hành năm ' + m.nam_ban_hanh);
    if (m.co_quan_ban_hanh) meta.push(m.co_quan_ban_hanh);
    return meta.join(' — ');
  }
  function renderCards(rows, labels, append) {
    var box = doc.getElementById('legal-documents');
    if (!box) return;
    if (!append) clear(box);
    if (!rows.length && !append) {
      var msg = 'Chưa có văn bản khớp bộ lọc. Kho đang được bổ sung dần — thử bỏ bớt ' +
                'lĩnh vực hoặc mở rộng dải năm.';
      if (window.DEMO_STATIC_DATA && val('legal-q')) {
        /* Nói rõ phạm vi tìm của bản demo: toàn văn nằm ở tệp riêng nên không quét được,
           người xem đừng kết luận kho thiếu văn bản chỉ vì demo không tìm thấy. */
        msg = 'Chưa có văn bản khớp bộ lọc. Trên trang web này, ô tìm kiếm chỉ đọc tên, số hiệu và ' +
              'trích yếu; bản ứng dụng tìm trong cả toàn văn.';
      }
      box.appendChild(el('p', 'text-muted', msg));
      return;
    }
    rows.forEach(function (m) {
      var card = el('div', 'card mb-3');
      var body = el('div', 'card-body');
      body.appendChild(el('h3', 'h6 mb-1', m.ten));
      body.appendChild(el('p', 'text-muted small mb-1',
                          docMeta(m, labels.loai_labels)));
      if (m.trich_yeu) body.appendChild(el('p', 'small mb-2', m.trich_yeu));
      body.appendChild(linhVucBadges(m.linh_vuc, labels.linh_vuc));
      var open = el('button', 'btn btn-sm btn-outline-primary mt-2', 'Xem toàn văn');
      open.type = 'button';
      open.addEventListener('click', function () { openDetail(m.id); });
      body.appendChild(open);
      card.appendChild(body);
      box.appendChild(card);
    });
  }
  function updateCount() {
    var n = doc.getElementById('legal-count');
    if (n) n.textContent = total ? (total + ' văn bản') : '';
    var more = doc.getElementById('legal-more-btn');
    if (more) more.hidden = !(lastRows.length < total);
  }
  /* Ô chọn "văn bản đang có trong danh sách": đọc một bản giữa hàng chục thẻ kết quả thì
     chọn từ ô nhanh hơn dò — danh sách thẻ vẫn giữ vì nó là nội dung tìm được. */
  function renderDocPick() {
    var pick = doc.getElementById('legal-doc-pick');
    if (!pick) return;
    var keep = String(pick.value || '');
    clear(pick);
    var none = el('option', '', lastRows.length ? '— Chọn văn bản —'
                                                : '— Chưa mở văn bản nào —');
    none.value = '';
    pick.appendChild(none);
    lastRows.forEach(function (m) {
      var opt = el('option', '',
                   (m.so_hieu ? m.so_hieu + ' — ' : '') + (m.ten || ''));
      opt.value = String(m.id);
      pick.appendChild(opt);
    });
    var still = false;
    Array.prototype.forEach.call(pick.options, function (o) {
      if (o.value && o.value === keep) still = true;
    });
    pick.value = still ? keep : '';
  }
  function openPickedDoc(pickId) {
    var pick = doc.getElementById(pickId);
    var id = pick ? String(pick.value || '') : '';
    if (!id) {
      setStatus('Hãy chọn một văn bản trước khi xem toàn văn.', 'warning');
      return;
    }
    openDetail(id);
  }
  /* `reveal`: khi người dùng vừa bấm Lọc/Bỏ lọc, đưa họ sang tab Danh sách —
     thẻ kết quả nằm trong tab đó, ở lại tab Bộ lọc thì trông như không có gì xảy ra.
     Lần tải đầu vẫn ở tab Bộ lọc để họ thấy ngay các ô lọc. */
  function loadDocuments(append, reveal) {
    if (busy) return;
    busy = true;
    clearStatus();
    if (!append) { offset = 0; lastRows = []; }
    var url = BASE + '/documents?limit=' + PAGE_SIZE + '&offset=' + offset;
    var fq = filterQuery();
    if (fq) url += '&' + fq;
    get(url).then(function (d) {
      busy = false;
      if (!d || !d.ok) { fail(d, 'Không tải được danh sách văn bản.'); return; }
      total = d.total || 0;
      var rows = d.documents || [];
      lastRows = lastRows.concat(rows);
      renderDocPick();
      renderCards(rows, {loai_labels: d.loai_labels || {},
                         linh_vuc: d.linh_vuc || {}}, append);
      offset += rows.length;
      updateCount();
      if (reveal) { showTab('legal-tab-list'); }
    }).catch(function () {
      busy = false;
      fail(null, 'Không tải được danh sách văn bản.');
    });
  }

  /* ------------------------------------------------------------ chi tiết */
  function chipLabels() {
    var labels = {};
    var chips = doc.querySelectorAll('.legal-linh-vuc-chip');
    Array.prototype.forEach.call(chips, function (chip) {
      labels[chip.getAttribute('data-linh-vuc')] = chip.textContent;
    });
    return labels;
  }
  function openDetail(id) {
    clearStatus();
    get(BASE + '/document/' + encodeURIComponent(id)).then(function (d) {
      if (!d || !d.ok) { fail(d, 'Không mở được văn bản.'); return; }
      var m = d.document;
      var box = doc.getElementById('legal-detail');
      var title = doc.getElementById('legal-detail-title');
      var meta = doc.getElementById('legal-detail-meta');
      var trich = doc.getElementById('legal-detail-trich-yeu');
      var keys = doc.getElementById('legal-detail-linh-vuc');
      var source = doc.getElementById('legal-detail-source');
      var content = doc.getElementById('legal-detail-content');
      if (!box || !title || !content) return;
      title.textContent = m.ten;
      if (meta) meta.textContent = docMeta(m, null);
      if (trich) { trich.textContent = m.trich_yeu || ''; trich.hidden = !m.trich_yeu; }
      if (keys) { clear(keys); keys.appendChild(linhVucBadges(m.linh_vuc, chipLabels())); }
      if (source) {
        /* "Nguồn" tới từ dữ liệu đã tải: chỉ hiện khi URL qua được cổng scheme của
           common.js; scheme lạ thì ẩn hẳn nút, để trống href sẽ thành link về trang này. */
        var nguonUrl = guardHref(m.nguon_url);
        source.hidden = !nguonUrl;
        if (nguonUrl) source.href = nguonUrl;
      }
      content.textContent = m.noi_dung || '';
      box.hidden = false;
      /* Toàn văn nằm ở tab riêng nên mở văn bản là sang tab đó; ô chọn văn bản đánh dấu
         đúng bản đang đọc nếu bản này nằm trong danh sách đã tải. */
      showTab('legal-tab-detail');
      var pick = doc.getElementById('legal-doc-pick');
      if (pick) {
        var wanted = String(m.id);
        Array.prototype.forEach.call(pick.options, function (o) {
          if (o.value === wanted) pick.value = wanted;
        });
      }
      box.scrollIntoView({behavior: 'smooth', block: 'start'});
    }).catch(function () { fail(null, 'Không mở được văn bản.'); });
  }
  function closeDetail() {
    var box = doc.getElementById('legal-detail');
    if (box) box.hidden = true;
  }

  /* ------------------------------------------------------------ soạn thảo */
  /* Chữ model đang chảy phải là chữ đọc được: lời dẫn bắt model không trả về khối mã, nhưng model
     vẫn thỉnh thoảng bọc bản soạn bằng ```. Khối CHƯA đóng thì giấu phần sau dấu mở (đang viết dở
     mà để nguyên thì người xem thấy ba dấu gạch ngang giữa câu), khối đã đóng thì giữ nội dung,
     bỏ ký hiệu. Khung cuối vẫn vẽ lại bằng chữ server đã nối căn cứ. */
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

  /* Căn cứ đã dùng: trước đây là một danh sách nút, mỗi nút mở một văn bản — cùng một việc
     "chọn một trong danh sách" nên đổi thành ô chọn + nút Xem toàn văn. */
  function renderBases(bases) {
    var pick = doc.getElementById('legal-draft-base');
    if (!pick) return;
    clear(pick);
    var none = el('option', '', (bases && bases.length) ? '— Chọn căn cứ —'
                                                        : '— Chưa tìm thấy căn cứ nào —');
    none.value = '';
    pick.appendChild(none);
    (bases || []).forEach(function (b) {
      var opt = el('option', '', b.ten + (b.so_hieu ? ' số ' + b.so_hieu : '') +
                                 ' (' + b.nam_ban_hanh + ')');
      opt.value = String(b.id);
      pick.appendChild(opt);
    });
    pick.value = '';
  }
  function renderDraft(d) {
    var box = doc.getElementById('legal-draft-result');
    var text = doc.getElementById('legal-draft-text');
    var bases = doc.getElementById('legal-draft-bases');
    var disclaimer = doc.getElementById('legal-draft-disclaimer');
    if (!box || !text || !bases) return;
    text.textContent = d.draft || '';
    if (disclaimer) disclaimer.textContent = d.disclaimer || '';
    renderBases(d.bases);
    box.hidden = false;
    box.scrollIntoView({behavior: 'smooth', block: 'start'});
  }
  function submitDraft() {
    if (drafting) return;
    var caseText = val('legal-case');
    if (caseText.length < 30) {
      setStatus('Hãy mô tả vụ việc tối thiểu 30 ký tự (các bên, tình tiết, yêu cầu).',
                'warning');
      return;
    }
    var form = doc.getElementById('legal-filter-form');
    var token = form ? form.getAttribute('data-csrf-token') : '';
    var demoText = demoAiText();
    if (demoText) { setStatus(demoText, 'info'); return; }
    var box = doc.getElementById('legal-draft-result');
    var out = doc.getElementById('legal-draft-text');
    if (!box || !out) return;
    drafting = true;
    clearStatus();
    setStatus('Đang tìm căn cứ trong kho và soạn thảo… Có thể mất vài phút.', 'info');
    var btn = doc.getElementById('legal-draft-btn');
    if (btn) btn.disabled = true;
    out.textContent = '';
    /* Mở hộp kết quả NGAY: bản soạn dài vài trăm chữ mà chờ hết mới hiện thì người soạn không phân
       biệt được máy đang viết với đã đứng — đúng cái lỗi mà luồng SSE này sinh ra để sửa. */
    box.hidden = false;
    function done() {
      drafting = false;
      if (btn) btn.disabled = false;
    }
    window.AiStream.run({
      url: BASE + '/draft',
      /* CSRF bắt buộc: `ai_stream.js` chỉ GỘP header nó tự đặt với header ở đây, còn `_guard()` của
         route đòi `X-CSRF-Token` — thiếu một dòng là mọi lượt soạn chết ở 400. */
      headers: {'X-CSRF-Token': token},
      body: {case: caseText,
             draft_type: val('legal-draft-type') || 'don_khoi_kien',
             stream: 1},
      target: out,
      raw: true,            // trang này nói không với innerHTML: bản soạn AI chỉ là văn bản thô
      paint: function (box, text) { box.textContent = plainAnswer(text); },
      wait: false,          // lời chờ đang do dòng trạng thái của trang lo, client không đụng tới
      onDone: function (text, meta) {
        done();
        meta = meta || {};
        if (meta.ok === false) {
          // Kho trống / máy nghỉ: quay về đúng khối lỗi lối một khối từng trả, in nơi trạng thái.
          box.hidden = !String(out.textContent || '').trim();
          fail(meta, 'Chưa soạn được văn bản. Vui lòng thử lại sau.');
          return;
        }
        clearStatus();
        // Vẽ lại bằng ĐÚNG những trường lối cũ dùng: `draft` đã nối "Căn cứ pháp lý đã dùng" +
        // khuyến cáo, tức là thứ server coi là bản soạn hoàn chỉnh (stream mới chỉ có chữ model).
        renderDraft({draft: meta.draft || plainAnswer(text),
                     bases: meta.bases, disclaimer: meta.disclaimer});
      },
      onError: function (msg) {
        done();
        box.hidden = !String(out.textContent || '').trim();
        fail(null, msg || 'Chưa soạn được văn bản. Vui lòng thử lại sau.');
      }
    });
  }

  function renderChatMessage(role, text) {
    var box = doc.getElementById('legal-chat-messages');
    if (!box) return null;
    if (box.querySelector('.text-muted')) clear(box);
    var wrap = el('div', 'mb-3');
    wrap.appendChild(el('div', 'small fw-bold text-' + (role === 'user' ? 'primary' : 'success'), role === 'user' ? 'Bạn' : 'AI Luật Sư'));
    var bubble = el('div', 'border rounded p-2', text);
    wrap.appendChild(bubble);
    box.appendChild(wrap);
    box.scrollTop = box.scrollHeight;
    return bubble;
  }
  function renderChatBases(bases, missing) {
    var box = doc.getElementById('legal-chat-bases');
    if (!box) return;
    clear(box);
    if ((missing || []).length) {
      /* Kho chưa có văn bản cốt lõi của chủ đề: nói thẳng để người dùng biết vì sao câu trả lời
         còn thiếu căn cứ, và để quản trị viên bấm "Cập nhật kho". */
      box.appendChild(el('div', 'small text-warning', 'Kho chưa có văn bản cốt lõi cho câu hỏi này: ' +
        missing.map(function (m) { return m.ten; }).join('; ') + '.'));
    }
    if (!(bases || []).length) return;
    box.appendChild(el('div', 'text-muted small', 'Căn cứ tham khảo đã tìm thấy:'));
    (bases || []).forEach(function (b) {
      box.appendChild(el('div', 'small', (b.ten || '') + (b.so_hieu ? ' — ' + b.so_hieu : '') + ' (' + b.nam_ban_hanh + ')'));
    });
  }
  /* MỘT lượt tư vấn, DUY NHẤT một lời gọi mạng cho cả hai đường:
     - Ứng dụng trên máy: POST `/luat-su/chat` kèm `stream: 1` -> SSE khung JSON
       (`services/ai_stream.py`), chữ hiện dần như ChatGPT thay vì chờ hết hàng chục giây.
     - Bản Pages (không chạy Flask): `/chat` chỉ tồn tại khi có máy chủ, gọi thẳng thì người xem nhận
       "Máy trả lời lỗi (404)". Đây là hộp hỏi–đáp tự do nên bản Pages đi qua cầu nối Worker THẬT:
       lời dẫn hệ thống lấy từ `/ai-prompts.json` (bộ xuất trang chép nguyên chữ đang chạy trong
       Python ra), `messages` làm `ai_stream.js` tự chọn cầu nối. Thiếu tệp lời dẫn thì rơi về chữ
       demo, đừng tự viết lại lời dẫn bằng JS — hai bản sẽ lệch nhau ngay lần sửa luật trình bày đầu.
     Cổng demo nằm TRƯỚC lời gọi và trước cả bóng nói chờ, trong cùng hàm gọi `AiStream.run`. */
  function sendChat() {
    if (chatting) return;
    var input = doc.getElementById('legal-chat-question');
    var question = input ? String(input.value || '').trim() : '';
    if (question.length < 5) { setStatus('Hãy nhập câu hỏi pháp lý cụ thể hơn.', 'warning'); return; }
    var form = doc.getElementById('legal-filter-form');
    var token = form ? form.getAttribute('data-csrf-token') : '';
    var body = {question: question, history: chatHistory, stream: 1};
    var messages = null;
    renderChatMessage('user', question);
    var demoText = demoAiText();
    if (demoText) {
      if (!window.AiStream || !window.AiStream.bridgeReady()) {
        renderChatMessage('assistant', demoText);
        return;
      }
      window.AiStream.systemPrompt('legal_chat', function (sys) {
        if (!sys) {
          renderChatMessage('assistant', demoText);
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
      chatting = true;
      if (input) { input.value = ''; input.disabled = true; }
      var bubble = renderChatMessage('assistant', window.AIWait.PLACEHOLDER_TEXT);
      var btn = doc.getElementById('legal-chat-send');
      if (btn) btn.disabled = true;
      /* Trước đây hai dòng setStatus cùng báo một câu chờ; nay lớp phủ tiến trình của
         window.AIWait (static/js/ai_wait.js) là chỗ duy nhất nói "đang chờ AI". */
      window.AIWait.show();
      function unlock() {
        chatting = false;
        window.AIWait.hide();
        if (btn) btn.disabled = false;
        if (input) input.disabled = false;
      }
      window.AiStream.run({
        url: BASE + '/chat',
        /* CSRF bắt buộc: `ai_stream.js` chỉ GỘP header mặc định của nó với header truyền ở đây, còn
           `_guard()` của route chặn bằng `X-CSRF-Token`. Quên một dòng là mọi câu hỏi chết ở 400 mà
           không test nào thấy (bộ đếm thử tự tay thêm header). */
        headers: {'X-CSRF-Token': token},
        body: body,
        messages: messages,
        target: bubble,
        raw: true,            // trang này nói không với innerHTML: chữ AI chỉ là văn bản thô
        paint: function (box, text) { box.textContent = plainAnswer(text); },
        wait: false,          // lớp phủ AIWait đang do bóng nói này mở, client không đụng tới
        onDelta: function (full) {
          /* Lớp phủ PHẢI gỡ ngay mẩu đầu: nó phủ kín trang thì người dùng chỉ thấy màn chờ, không
             thấy máy viết từng chữ bên dưới. */
          window.AIWait.hide();
        },
        onDone: function (text, meta) {
          unlock();
          meta = meta || {};
          if (meta.ok === false) {
            /* Máy nghỉ: đúng khối lỗi lối JSON từng trả, in ra bóng nói thay vì để câu chờ treo. */
            if (bubble) bubble.textContent = meta.message || 'Chưa nhận được tư vấn.';
            fail(meta, 'Chưa nhận được tư vấn.');
            return;
          }
          clearStatus();
          // Vẽ lại bằng `answer` của máy chủ — chữ ĐÃ được coi là lời tư vấn (và là chữ duy nhất
          // bản Pages có), không phải dòng thô vừa chảy trên màn hình.
          var answer = meta.answer || plainAnswer(text) || '';
          if (bubble) bubble.textContent = answer;
          renderChatBases(meta.bases || [], meta.missing_core || []);
          chatHistory.push({role: 'user', content: question});
          chatHistory.push({role: 'assistant', content: answer});
          if (chatHistory.length > 8) chatHistory = chatHistory.slice(-8);
        },
        onError: function (msg) {
          unlock();
          var loi = msg || 'Chưa nhận được tư vấn. Vui lòng thử lại sau.';
          if (bubble) bubble.textContent = loi;
          fail(null, loi);
        }
      });
    }
  }

  /* ------------------------------------------------------------ nối dây */
  function wire() {
    var form = doc.getElementById('legal-filter-form');
    if (!form) return;
    var chips = doc.querySelectorAll('.legal-linh-vuc-chip');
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
      loadDocuments(false, true);
    });
    var reset = doc.getElementById('legal-reset-btn');
    if (reset) reset.addEventListener('click', function () {
      Array.prototype.forEach.call(chips, function (chip) {
        chip.setAttribute('aria-pressed', 'false');
        chip.classList.remove('btn-primary');
        chip.classList.add('btn-outline-primary');
      });
      var mode = doc.getElementById('legal-linh-vuc-mode');
      if (mode) mode.checked = false;
      ['legal-loai', 'legal-year-from', 'legal-year-to', 'legal-q'].forEach(function (id) {
        var n = doc.getElementById(id);
        if (!n) return;
        n.value = '';
        /* select2 vẽ lại chữ trong ô khi nhận `change`. Chỉ gán `.value` thì dữ kiện đã trống
           mà ô vẫn hiển thị "Nghị định", người dùng tưởng bộ lọc còn tác dụng (bug_008). */
        n.dispatchEvent(new Event('change', { bubbles: true }));
      });
      closeDetail();
      loadDocuments(false, true);
    });
    var more = doc.getElementById('legal-more-btn');
    if (more) more.addEventListener('click', function () { loadDocuments(true); });
    /* Ô chọn văn bản + nút Xem toàn văn (tab Toàn văn). */
    var docPick = doc.getElementById('legal-doc-pick');
    if (docPick) docPick.addEventListener('change', function () {
      if (docPick.value) openPickedDoc('legal-doc-pick');
    });
    var docOpen = doc.getElementById('legal-doc-open');
    if (docOpen) docOpen.addEventListener('click', function () {
      openPickedDoc('legal-doc-pick');
    });
    /* Ô chọn căn cứ + nút Xem toàn văn (tab Soạn thảo). */
    var basePick = doc.getElementById('legal-draft-base');
    if (basePick) basePick.addEventListener('change', function () {
      if (basePick.value) openPickedDoc('legal-draft-base');
    });
    var baseOpen = doc.getElementById('legal-base-open');
    if (baseOpen) baseOpen.addEventListener('click', function () {
      openPickedDoc('legal-draft-base');
    });
    var close = doc.getElementById('legal-detail-close');
    if (close) close.addEventListener('click', closeDetail);
    var draftBtn = doc.getElementById('legal-draft-btn');
    if (draftBtn) draftBtn.addEventListener('click', submitDraft);
    var chatBtn = doc.getElementById('legal-chat-send');
    if (chatBtn) chatBtn.addEventListener('click', sendChat);
    var chatInput = doc.getElementById('legal-chat-question');
    if (chatInput) chatInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); sendChat(); }
    });
    loadDocuments(false);
  }
  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', wire);
  } else {
    wire();
  }
})(window);
