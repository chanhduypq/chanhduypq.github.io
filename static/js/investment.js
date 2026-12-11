/* Trang "Đầu tư tài chính" (công khai): danh mục đa tài sản + vốn gốc / thị giá /
   lãi lỗ + phân bổ theo lớp + cảnh báo quy tắc / lời khuyên AI + bối cảnh kinh tế.
   Mọi nội dung động dựng bằng createElement/textContent, không innerHTML —
   tránh XSS từ dữ liệu người dùng và output AI. */
(function (window) {
  'use strict';
  if (window.__investmentWired) return;
  window.__investmentWired = true;

  /* common.js nap TRƯỚC mọi script module (base/head.html) và đưa hàm chung `safeHref`;
     nhánh dự phòng chỉ nhận http/https, dùng cho trường hợp tệp cache cũ chưa có hàm. */
  var guardHref = (typeof window !== 'undefined' && window.safeHref) || function (u) {
    return /^https?:\/\//i.test(String(u === null || u === undefined ? '' : u).trim())
      ? String(u).trim() : '';
  };
  var doc = window.document;
  var BASE = '/dau-tu-tai-chinh';
  var ASSET_LABELS = {
    stock: 'Cổ phiếu', real_estate: 'Bất động sản', gold: 'Vàng',
    forex: 'Ngoại tệ', crypto: 'Tiền mã hóa', bond: 'Trái phiếu',
    fund: 'Chứng chỉ quỹ', other: 'Khác'
  };
  var LEVEL_CLASS = {
    nghiem_trong: 'alert alert-danger py-1 px-2 mb-1',
    canh_bao: 'alert alert-warning py-1 px-2 mb-1',
    goi_y: 'alert alert-info py-1 px-2 mb-1'
  };
  /* Chữ thay chỗ khi không có lời khuyên AI — MỘT nguồn cho cả lúc vẽ lại lẫn lúc gọi hỏng. */
  var ADVICE_EMPTY = 'Không có lời khuyên AI cho lượt này; phân tích và cảnh báo vẫn dựa trên quy tắc.';
  var currentOwner = '';
  var busy = false;
  /* Chủ danh mục đã thấy trong dữ liệu trả về — dùng đổ ô chọn "Lọc theo chủ danh mục".
     Gom dần qua mỗi lượt tải nên đổi bộ lọc vẫn còn các chủ khác để quay lại. */
  var ownerSeen = Object.create(null);
  var ownerList = [];

  function token() {
    var n = doc.getElementById('investment-csrf');
    if (n && n.value) return n.value;
    var form = doc.getElementById('investment-holding-form');
    return form ? (form.getAttribute('data-csrf-token') || '') : '';
  }
  /* Bản demo (GitHub Pages) không có máy chủ của hệ thống. Lượng dữ liệu ở đây là
     hồ sơ thật của người dùng nên KHÔNG xuất lên mạng: mọi lệnh đọc trả kết quả
     rỗng để giữ nguyên form và các tab, mọi lệnh ghi nói rõ không lưu được. */
  function demo() { return !!window.DEMO_TRACKING_URL; }
  function demoEmpty() {
    return {ok: true, demo_empty: true, holdings: [], summary: null, context: null};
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
    var s = doc.getElementById('investment-status');
    if (!s) return;
    s.hidden = false;
    s.className = 'mt-3 mb-2 alert alert-' + (kind || 'info');
    s.textContent = text;
  }
  function clearStatus() {
    var s = doc.getElementById('investment-status');
    if (s) { s.hidden = true; s.textContent = ''; }
  }
  function fail(r, fallback) {
    setStatus((r && r.data && r.data.message) || fallback ||
              'Có lỗi xảy ra. Vui lòng thử lại sau.', 'danger');
  }
  function clear(box) {
    while (box && box.firstChild) box.removeChild(box.firstChild);
  }
  function el(tag, className, text) {
    var n = doc.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }
  /* Định dạng số kiểu Việt Nam: 1.234.567,89 (tối đa 2 chữ số lẻ). */
  function fmt(n) {
    var v = Number(n);
    if (!isFinite(v)) v = 0;
    try {
      return v.toLocaleString('vi-VN', {maximumFractionDigits: 2});
    } catch (e) {
      return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    }
  }
  function pctStr(p) {
    return (Number(p) || 0).toFixed(2).replace('.', ',') + '%';
  }
  /* Một con số in ra màn hình theo chuẩn Việt Nam: thập phân DẤU PHẨY, hàng nghìn DẤU
     CÁCH ("1 234,5"). Chỉ số lấy trực tuyến (World Bank) về dạng số thô nên in thẳng sẽ là
     "4.57" — lệch luật số của ứng dụng và lệch với đoạn văn biên soạn ngay phía trên
     ("4,57"). Chuỗi đã kèm đơn vị ("+4,57% so cùng kỳ") không phải số thuần nên giữ nguyên.
     Không đi qua `fmt`: bản đó dùng `toLocaleString('vi-VN')` nên phân cách hàng nghìn là
     dấu chấm, trái luật "1 000,5". */
  function viNumber(value) {
    if (value === null || value === undefined || value === '') return '';
    var s = String(value).trim().replace(/\s/g, '').replace(',', '.');
    var n = (typeof value === 'number') ? value : Number(s);
    if (!isFinite(n)) return String(value);
    var parts = String(Math.round(n * 100) / 100).split('.');
    return parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ') +
      (parts.length > 1 ? ',' + parts[1] : '');
  }
  /* Ngày hiển thị dd/mm/yyyy, cùng luật với ô chọn ngày (static/js/date_vn.js);
     giá trị ISO YYYY-MM-DD chỉ nằm trong dữ liệu gửi/nhận. */
  function viDate(iso) {
    var s = String(iso === null || iso === undefined ? '' : iso);
    return (window.DateVI && window.DateVI.isoToView(s)) || s;
  }
  function gainClass(v) {
    v = Number(v) || 0;
    return v > 0 ? 'text-success' : (v < 0 ? 'text-danger' : 'text-muted');
  }
  function val(id) {
    var n = doc.getElementById(id);
    return n ? n.value.replace(/^\s+|\s+$/g, '') : '';
  }
  /* Số người dùng gõ theo quy ước Việt Nam: DẤU PHẨY là phần thập phân ("12,5" = 12.5), dấu
     chấm hoặc dấu cách ngăn mỗi nhóm ba chữ số là phân cách hàng nghìn ("80.000" = 80000,
     "80.000,5" = 80000.5); chấm đứng một mình vẫn là thập phân ("12.5"). Trước đây ba ô số
     của form "Thêm khoản" là `type=number` nên trình duyệt BỎ HẲN dấu phẩy khi gõ — đo trên
     máy thật 08-12: "12,5" thành "125", "80000,5" thành "800005", còn `validity.badInput` vẫn
     `false` nên không có lời báo nào (bug_5e5a4d38). Ô giờ là `type=text` và máy chủ đọc đúng
     cùng luật ở `investment_service._vn_number`. Trả về null khi ô trống, NaN khi không ra số. */
  function parseVN(text) {
    var s = String(text === null || text === undefined ? '' : text)
      .replace(/[\s\u00a0\u202f]/g, '');
    if (!s) return null;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(?:\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(s)) return NaN;
    var v = Number(s);
    return isFinite(v) ? v : NaN;
  }
  function focusField(id) {
    var n = doc.getElementById(id);
    if (n) n.focus();
  }
  /* Một ô số + lời báo tại chỗ: `false` nghĩa là chữ không đọc được (đã hiện chữ và trỏ ô),
     `null` nghĩa là ô trống, còn lại là số thật — không đường nào âm thầm thành 0. */
  function readNumber(id, label, required) {
    var v = parseVN(val(id));
    if (v === null) {
      if (!required) return null;
      setStatus('Hãy nhập ' + label + ', ví dụ 12,5.', 'warning');
      focusField(id);
      return false;
    }
    if (!isFinite(v)) {
      setStatus('Chưa đọc được ' + label + '. Dấu phẩy là phần thập phân, ví dụ 12,5.',
                'warning');
      focusField(id);
      return false;
    }
    return v;
  }
  function checked(id) {
    var n = doc.getElementById(id);
    return !!(n && n.checked);
  }
  function smallButton(label, className, onClick) {
    var b = el('button', className || 'btn btn-outline-danger btn-sm ms-1', label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }
  function ownerQuery() {
    return currentOwner ? '?owner=' + encodeURIComponent(currentOwner) : '';
  }

  /* ---------------------------------------------------------- danh mục */
  function noteOwner(name) {
    var v = String(name === undefined || name === null ? '' : name)
      .replace(/^\s+|\s+$/g, '');
    if (!v || ownerSeen[v]) return;
    ownerSeen[v] = true;
    ownerList.push(v);
  }
  /* Ô chọn lọc theo chủ: dựng lại <option> từ chính danh sách chủ đã có trong dữ liệu,
     giữ nguyên lựa chọn hiện tại. feature_select2.js sơn select2 và dựng lại khi <option>
     thay đổi (MutationObserver), nên ở đây không đụng tới select2. */
  function syncOwnerFilter() {
    var sel = doc.getElementById('investment-owner-filter');
    if (!sel) return;
    var keep = sel.value;
    while (sel.firstChild) sel.removeChild(sel.firstChild);
    var head = el('option', null, '— Tất cả chủ danh mục —');
    head.value = '';
    sel.appendChild(head);
    ownerList.forEach(function (name) {
      var opt = el('option', null, name);
      opt.value = name;
      sel.appendChild(opt);
    });
    sel.value = ownerSeen[keep] ? keep : '';
  }
  function renderHoldings(rows) {
    var box = doc.getElementById('investment-holdings');
    if (!box) return;
    (rows || []).forEach(function (h) { noteOwner(h.owner_name); });
    syncOwnerFilter();
    clear(box);
    if (!rows || !rows.length) {
      box.appendChild(el('p', 'text-muted small', 'Chưa có khoản nắm giữ nào.'));
      return;
    }
    var table = el('table', 'table table-sm table-striped align-middle');
    var thead = el('thead');
    var hr = el('tr');
    ['Tài sản', 'Chủ danh mục', 'SL', 'Giá mua', 'Giá hiện tại',
     'Vốn gốc', 'Thị giá', 'Lãi/lỗ', 'Thao tác'].forEach(function (h) {
      hr.appendChild(el('th', '', h));
    });
    thead.appendChild(hr);
    table.appendChild(thead);
    var tbody = el('tbody');
    rows.forEach(function (h) {
      var tr = el('tr');
      var tdAsset = el('td');
      tdAsset.appendChild(el('div', 'fw-semibold', h.symbol));
      tdAsset.appendChild(el('div', 'small text-muted',
        ASSET_LABELS[h.asset_class] || h.asset_class));
      tr.appendChild(tdAsset);
      tr.appendChild(el('td', 'small', h.owner_name));
      tr.appendChild(el('td', '', fmt(h.quantity)));
      tr.appendChild(el('td', '', fmt(h.buy_price)));
      tr.appendChild(el('td', '', h.marked ? fmt(h.current_price) : '—'));
      tr.appendChild(el('td', '', fmt(h.cost_basis)));
      tr.appendChild(el('td', '', fmt(h.market_value)));
      var tdGain = el('td', gainClass(h.gain_loss));
      tdGain.appendChild(el('div', '', fmt(h.gain_loss)));
      tdGain.appendChild(el('div', 'small', pctStr(h.gain_pct)));
      tr.appendChild(tdGain);
      var tdAct = el('td');
      tdAct.appendChild(smallButton('Đánh dấu giá', 'btn btn-outline-primary btn-sm',
        function () { markPrice(h); }));
      tdAct.appendChild(smallButton('Xóa', 'btn btn-outline-danger btn-sm ms-1',
        function () { removeHolding(h); }));
      tr.appendChild(tdAct);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    box.appendChild(table);
  }
  function markPrice(h) {
    var input = window.prompt('Giá hiện tại mới của ' + h.symbol +
      ' (theo đơn vị ' + (h.currency || 'VND') + '):',
      h.marked ? String(h.current_price) : '');
    if (input === null) return;
    /* Cùng một luật với ô "Thêm khoản" và `_vn_number` của máy chủ: "80.000,5" là tám mươi
       nghìn rưỡi. Số tự điển hình của ô giá toàn có dấu chấm hàng nghìn, nên con đường cũ
       (`Number` sau khi đổi dấu phẩy thành dấu chấm) đọc "80.000" thành 80 rồi gửi lên máy chủ
       — mất sạch ba chữ số mà không có lời báo nào. */
    var v = parseVN(input);
    if (v === null || !isFinite(v)) {
      setStatus('Giá hiện tại không hợp lệ. Dấu phẩy là phần thập phân, ví dụ 90.000,5.',
                'warning');
      return;
    }
    if (v < 0) {
      setStatus('Giá hiện tại không hợp lệ (phải là số ≥ 0).', 'warning');
      return;
    }
    post(BASE + '/holding/' + h.id + '/update', {current_price: v})
      .then(function (r) {
        if (r.data && r.data.ok) { clearStatus(); loadAll(); }
        else fail(r);
      }).catch(function () { fail(null, 'Không cập nhật được giá.'); });
  }
  function removeHolding(h) {
    if (!window.confirm('Xóa khoản ' + h.symbol + ' khỏi danh mục?')) return;
    post(BASE + '/holding/' + h.id + '/delete', {}).then(function (r) {
      if (r.data && r.data.ok) { clearStatus(); loadAll(); }
      else fail(r);
    }).catch(function () { fail(null, 'Không xóa được khoản đầu tư.'); });
  }
  function loadHoldings() {
    return get(BASE + '/holdings' + ownerQuery()).then(function (d) {
      if (d && d.ok) renderHoldings(d.holdings);
      else fail({data: d});
    }).catch(function () { fail(null, 'Không tải được danh mục.'); });
  }

  /* ---------------------------------------------------------- tóm tắt */
  function line(box, text, className) {
    box.appendChild(el('div', className || 'small', text));
  }
  function loadSummary() {
    return get(BASE + '/summary' + ownerQuery()).then(function (d) {
      if (!d || !d.ok) { fail({data: d}); return; }
      var s = d.summary || {};
      var box = doc.getElementById('investment-summary');
      clear(box);
      line(box, 'Tổng vốn gốc: ' + fmt(s.total_cost) + ' ₫ — Thị giá: ' +
        fmt(s.total_market) + ' ₫');
      var gainLine = el('div', 'small ' + gainClass(s.total_gain),
        'Lãi/lỗ: ' + fmt(s.total_gain) + ' ₫ (' + pctStr(s.total_gain_pct) + ')');
      box.appendChild(gainLine);
      var abox = doc.getElementById('investment-allocation');
      clear(abox);
      var classes = s.by_class || [];
      if (!classes.length) {
        abox.appendChild(el('p', 'text-muted small mb-0',
          'Chưa có phân bổ để hiển thị.'));
        return;
      }
      abox.appendChild(el('h3', 'h6', 'Phân bổ theo lớp tài sản (theo thị giá)'));
      var ul = el('ul', 'list-unstyled mb-0');
      classes.forEach(function (c) {
        var li = el('li', 'small py-1');
        li.appendChild(el('span', 'fw-semibold',
          (c.label || ASSET_LABELS[c.asset_class] || c.asset_class) + ': '));
        li.appendChild(el('span', '', fmt(c.market) + ' ₫ — trọng số ' +
          pctStr(c.weight) + ' — '));
        li.appendChild(el('span', gainClass(c.gain),
          'lãi/lỗ ' + fmt(c.gain) + ' ₫ (' + pctStr(c.pct) + ')'));
        ul.appendChild(li);
      });
      abox.appendChild(ul);
    }).catch(function () { fail(null, 'Không tải được tóm tắt danh mục.'); });
  }
  function loadAll() {
    return loadHoldings().then(loadSummary);
  }

  /* ---------------------------------------------------------- phân tích */
  function renderWarnings(list) {
    var ul = doc.getElementById('investment-analysis-warnings');
    if (!ul) return;
    clear(ul);
    if (!list || !list.length) {
      ul.appendChild(el('li', 'small text-muted', 'Không có cảnh báo.'));
      return;
    }
    list.forEach(function (w) {
      ul.appendChild(el('li', LEVEL_CLASS[w.level] || LEVEL_CLASS.goi_y,
        w.message || ''));
    });
  }
  function renderAnalysis(analysis) {
    var wrap = doc.getElementById('investment-analysis');
    if (!wrap || !analysis) return;
    renderWarnings(analysis.warnings);
    var advice = doc.getElementById('investment-analysis-advice');
    if (advice) {
      advice.textContent = analysis.advice || ADVICE_EMPTY;
    }
    if (analysis.economic_context) renderContext(analysis.economic_context);
    wrap.hidden = false;
  }

  /* Một lượt phân tích: lời khuyên AI hiện DẦN từng mẩu (static/js/ai_stream.js) thay vì chờ
     hàng chục giây mới in một lần. Số liệu (cảnh báo, phân bổ, bối cảnh) không phải chữ AI nên vẽ
     lại từ khối `analysis` của khung cuối — màn hình sau cùng luôn là đúng thứ server giữ, kể cả
     khi máy nghỉ (khung cuối khi đó mang phần chữ theo quy tắc). */
  function runAnalyze() {
    var analyzeBtn = doc.getElementById('investment-analyze-btn');
    if (busy) return;
    /* Bản Pages không có Flask và cũng không có dữ liệu danh mục: `/analyze` ở đó chỉ trả 404.
       Phải nói hết TRƯỚC khi khoá trang — khoá rồi thì không ai mở nữa. */
    if (demo()) {
      var note = (window.AIWait && window.AIWait.demoText()) ||
        'Trang web này chỉ hiển thị giao diện; dữ liệu và việc lưu chạy trong ứng dụng.';
      setStatus(note, 'info');
      return;
    }
    busy = true;
    if (analyzeBtn) analyzeBtn.disabled = true;
    clearStatus();
    var advice = doc.getElementById('investment-analysis-advice');
    /* Phải mở khối kết quả TRƯỚC khi in: nó `hidden` cho tới lần vẽ đầu, để vậy thì chữ chảy vào
       một chỗ không ai nhìn thấy và lớp phủ vừa gỡ là màn hình trắng. */
    var wrap = doc.getElementById('investment-analysis');
    if (wrap) wrap.hidden = false;
    /* Chờ AI = đúng lớp phủ tiến trình của "Trợ giúp" (static/js/ai_wait.js); chỗ in chữ lấy câu chờ
       từ `AIWait.PLACEHOLDER_TEXT`, không tự chép câu nào. */
    window.AIWait.show();
    if (advice) advice.textContent = window.AIWait.PLACEHOLDER_TEXT;
    function finish() {
      window.AIWait.hide();
      busy = false;
      if (analyzeBtn) analyzeBtn.disabled = false;
    }
    window.AiStream.run({
      url: BASE + '/analyze',
      /* `headers` là BẮT BUỘC: `ai_stream.js` chỉ GỘP header nó tự đặt với phần module truyền vào,
         còn `_guard()` của route đòi `X-CSRF-Token` — thiếu dòng này mọi lượt chết ở 400. */
      headers: {'X-CSRF-Token': token()},
      body: {
        owner_name: currentOwner || null,
        use_ai: checked('investment-use-ai'),
        live: checked('investment-live'),
        stream: 1
      },
      target: advice,
      raw: true,              // lời khuyên là chữ thường: giữ luật textContent của tệp này
      wait: false,            // lớp phủ AIWait đang do trang này mở, client không đụng tới
      onDelta: function () { window.AIWait.hide(); },
      onDone: function (text, meta) {
        finish();
        var analysis = (meta && meta.analysis) || null;
        if (analysis) { renderAnalysis(analysis); return; }
        if (advice) advice.textContent = text || ADVICE_EMPTY;
      },
      onError: function (msg) {
        finish();
        if (advice) advice.textContent = ADVICE_EMPTY;
        fail(null, msg || 'Không phân tích được. Thử lại sau.');
      }
    });
  }

  /* ---------------------------------------------------------- bối cảnh */
  function renderContext(ctx) {
    var box = doc.getElementById('investment-context');
    var badge = doc.getElementById('investment-context-badge');
    if (!box || !ctx) return;
    clear(box);
    if (badge) {
      badge.textContent = (ctx.live ? 'Trực tiếp + nền ' : 'Nền ') + viDate(ctx.as_of);
      badge.className = 'badge ' + (ctx.live ? 'bg-success' : 'bg-secondary');
    }
    box.appendChild(el('p', 'small', ctx.narrative || ''));
    var ul = el('ul', 'small mb-2');
    var inds = ctx.indicators || {};
    Object.keys(inds).forEach(function (k) {
      var ind = inds[k] || {};
      var extra = ind.year ? ' (năm ' + ind.year + ', ' + (ind.source || '') + ')'
                           : (ind.source ? ' (' + ind.source + ')' : '');
      ul.appendChild(el('li', '', (ind.label || k) + ': ' +
        viNumber(ind.value) + extra));
    });
    box.appendChild(ul);
    var src = el('div', 'small text-muted');
    src.appendChild(el('span', '', 'Nguồn: '));
    (ctx.sources || []).forEach(function (s, i) {
      if (i) src.appendChild(el('span', '', ' · '));
      var a = el('a', '', s.label || s.url || '');
      /* URL nguồn do server trả: qua cổng scheme của common.js, scheme lạ -> '#'. */
      a.href = guardHref(s.url) || '#';
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      src.appendChild(a);
    });
    box.appendChild(src);
    if (ctx.disclaimer) {
      box.appendChild(el('p', 'small text-muted mt-1 mb-0', ctx.disclaimer));
    }
  }
  function loadContext() {
    get(BASE + '/economic_context').then(function (d) {
      if (d && d.ok && d.context) renderContext(d.context);
    }).catch(function () { /* offline: giữ nền tĩnh, không báo lỗi ồn ào */ });
  }

  /* ---------------------------------------------------------- nối sự kiện */
  function wire() {
    var form = doc.getElementById('investment-holding-form');
    if (form) {
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var symbol = val('investment-symbol');
        if (!symbol) { setStatus('Hãy nhập mã/tên tài sản.', 'warning'); return; }
        var qty = readNumber('investment-quantity', 'số lượng', true);
        if (qty === false) return;
        if (!(qty > 0)) { setStatus('Số lượng phải lớn hơn 0.', 'warning'); return; }
        var buy = readNumber('investment-buy-price', 'giá mua (đơn vị)', true);
        if (buy === false) return;
        if (buy < 0) {
          setStatus('Giá mua không hợp lệ (phải là số ≥ 0).', 'warning');
          return;
        }
        var mark = readNumber('investment-current-price', 'giá hiện tại', false);
        if (mark === false) return;
        var klass = doc.getElementById('investment-asset-class');
        post(BASE + '/holding', {
          owner_name: val('investment-owner'),
          asset_class: klass ? klass.value : 'stock',
          symbol: symbol,
          quantity: qty,
          buy_price: buy,
          current_price: mark,
          buy_date: val('investment-buy-date') || null,
          currency: val('investment-currency') || 'VND',
          note: val('investment-note')
        }).then(function (r) {
          if (r.data && r.data.ok && r.data.holding) {
            clearStatus();
            form.reset();
            var cur = doc.getElementById('investment-currency');
            if (cur) cur.value = 'VND';
            loadAll();
          } else fail(r);
        }).catch(function () { fail(null, 'Không thêm được khoản đầu tư.'); });
      });
    }

    function applyOwnerFilter() {
      currentOwner = val('investment-owner-filter');
      clearStatus();
      loadAll();
    }
    var filterBtn = doc.getElementById('investment-filter-btn');
    if (filterBtn) filterBtn.addEventListener('click', applyOwnerFilter);

    /* Ô chọn lọc: đổi là áp bộ lọc ngay, không phải bấm thêm. */
    var ownerFilter = doc.getElementById('investment-owner-filter');
    if (ownerFilter) ownerFilter.addEventListener('change', applyOwnerFilter);

    var analyzeBtn = doc.getElementById('investment-analyze-btn');
    if (analyzeBtn) analyzeBtn.addEventListener('click', runAnalyze);

    if (demo()) {
      setStatus('Trang web này chỉ hiển thị giao diện; dữ liệu và việc lưu chạy trong ứng dụng.', 'info');
    }
    loadAll();
    loadContext();
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', wire);
  else wire();
})(window);