/* Trang "Quản lý tài chính" (công khai): hồ sơ hộ gia đình + thu chi 4 nhóm +
   kế hoạch khuyến nghị / cảnh báo quy tắc / lời khuyên AI + bối cảnh kinh tế.
   Mọi nội dung động dựng bằng createElement/textContent, không innerHTML —
   tránh XSS từ dữ liệu người dùng và output AI. */
(function (window) {
  'use strict';
  if (window.__financeWired) return;
  window.__financeWired = true;

  /* common.js nap TRƯỚC mọi script module (base/head.html) và đưa hàm chung `safeHref`;
     nhánh dự phòng chỉ nhận http/https, dùng cho trường hợp tệp cache cũ chưa có hàm. */
  var guardHref = (typeof window !== 'undefined' && window.safeHref) || function (u) {
    return /^https?:\/\//i.test(String(u === null || u === undefined ? '' : u).trim())
      ? String(u).trim() : '';
  };
  var doc = window.document;
  var BASE = '/quan-ly-tai-chinh';
  var BUCKET_LABELS = {
    thiet_yeu: 'Thiết yếu', mong_muon: 'Mong muốn',
    tiet_kiem: 'Tiết kiệm/đầu tư', tra_no: 'Trả nợ'
  };
  var BUCKET_ORDER = ['thiet_yeu', 'mong_muon', 'tiet_kiem', 'tra_no'];
  var LEVEL_CLASS = {
    nghiem_trong: 'alert alert-danger py-1 px-2 mb-1',
    canh_bao: 'alert alert-warning py-1 px-2 mb-1',
    goi_y: 'alert alert-info py-1 px-2 mb-1'
  };
  var currentId = null;
  var currentName = '';   // tên thật của hồ sơ đang gắn, để phát hiện ô tên bị sửa
  var profileRows = [];   // danh sách hồ sơ đã nạp, dùng đối chiếu tên
  var busy = false;
  var chatBusy = false;
  var chatHistory = [];

  function token() {
    var n = doc.getElementById('finance-csrf');
    if (n && n.value) return n.value;
    var form = doc.getElementById('finance-profile-form');
    return form ? (form.getAttribute('data-csrf-token') || '') : '';
  }
  /* Bản demo (GitHub Pages) không có máy chủ, và hồ sơ thu chi là dữ liệu riêng tư
     nên không xuất lên mạng: lệnh đọc trả kết quả rỗng để giữ form và các tab,
     lệnh ghi nói rõ không lưu được. */
  function demo() { return !!window.DEMO_TRACKING_URL; }
  function demoEmpty() {
    return {ok: true, demo_empty: true, profiles: [], profile: null,
            summary: null, recommendation: null, context: null};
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
  function post(url, body, opts) {
    if (demo()) return Promise.resolve(demoRefused());
    opts = opts || {};
    var init = Object.assign({method: 'POST', credentials: 'same-origin',
                              body: JSON.stringify(body || {})}, opts);
    /* Header được GHÉP chứ không thay cả khối: `opts` có thể xin thêm một header (lượt SSE cần
       `Accept: text/event-stream`) mà vẫn phải giữ nguyên token CSRF — mất nó là server chặn
       "Mã xác nhận form không hợp lệ". */
    init.headers = Object.assign({
      'Content-Type': 'application/json', 'X-Requested-With': 'fetch',
      'X-CSRF-Token': token()
    }, opts.headers || {});
    return window.fetch(url, init).then(function (r) {
      return r.json().then(function (d) { return {status: r.status, data: d}; });
    });
  }
  function setStatus(text, kind) {
    var s = doc.getElementById('finance-status');
    if (!s) return;
    s.hidden = false;
    s.className = 'mt-3 mb-2 alert alert-' + (kind || 'info');
    s.textContent = text;
    /* Lời báo nằm CUỐI trang, ngoài khối tab (xem templates/finance.html). Người dùng đang
       ở tab "Nguồn thu" thì nó ở tuốt dưới màn hình: app có nói gì cũng trông như im lặng rồi
       mất dữ liệu. Cuộn tới để lời báo luôn hiện ra. */
    if (s.scrollIntoView) s.scrollIntoView({block: 'nearest'});
  }
  function clearStatus() {
    var s = doc.getElementById('finance-status');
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
  function fmt(n) {
    var v = Math.round(Number(n) || 0);
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }
  function pct(r) {
    return ((Number(r) || 0) * 100).toFixed(1).replace('.', ',') + '%';
  }
  /* Một số theo chuẩn Việt Nam: thập phân dấu phẩy, hàng nghìn dấu cách ("1 234,5").
     Chỉ số lấy trực tuyến về dạng số thô, in thẳng ra sẽ là "4.57" — vừa lệch luật số
     của ứng dụng vừa khác với đoạn văn ngay phía trên ("4,57"). Chuỗi đã biên soạn
     sẵn ("+4,57% so cùng kỳ") không phải số thuần nên giữ nguyên văn. */
  function viNumber(value) {
    if (value === null || value === undefined || value === '') return '';
    var n = (typeof value === 'number') ? value
          : Number(String(value).trim().replace(/\s/g, '').replace(',', '.'));
    if (!isFinite(n)) return String(value);
    var parts = String(Math.round(n * 100) / 100).split('.');
    return parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ') +
      (parts.length > 1 ? ',' + parts[1] : '');
  }
  /* Ngày hiển thị dd/mm/yyyy, cùng luật với ô chọn ngày (static/js/date_vn.js);
     giá trị gửi/nhận vẫn là ISO YYYY-MM-DD. */
  function viDate(iso) {
    var s = String(iso === null || iso === undefined ? '' : iso);
    return (window.DateVI && window.DateVI.isoToView(s)) || s;
  }
  function val(id) {
    var n = doc.getElementById(id);
    return n ? n.value.replace(/^\s+|\s+$/g, '') : '';
  }
  function setVal(id, value) {
    var n = doc.getElementById(id);
    if (n) n.value = value;
  }
  function checked(id) {
    var n = doc.getElementById(id);
    return !!(n && n.checked);
  }
  /* Số tiền VND người dùng gõ, chấp nhận cả dấu phân cách kiểu Việt Nam: "12.000.000",
     "12,000,000", "12 000 000" hay "12000000". Trước đây ô nhập là type=number nên trình
     duyệt biến "12,000,000" thành chuỗi rỗng và `Number('') || 0` lưu 0 ₫ không báo gì —
     khoản thu coi như không có. Trả về null khi không hợp lệ (đã tự báo lỗi trên màn hình). */
  function readAmount(id) {
    var raw = val(id).replace(/\s+/g, '').replace(/[.,]/g, '');
    if (!raw) {
      setStatus('Hãy nhập số tiền (VND), ví dụ 12.000.000.', 'warning');
      return null;
    }
    if (!/^\d+$/.test(raw)) {
      setStatus('Số tiền phải là số nguyên VND, ví dụ 12.000.000.', 'warning');
      return null;
    }
    var n = Number(raw);
    if (!isFinite(n) || n <= 0) {
      setStatus('Số tiền phải lớn hơn 0.', 'warning');
      return null;
    }
    return n;
  }
  function readLabel(id, message) {
    var v = val(id);
    if (!v) setStatus(message, 'warning');
    return v;
  }
  function smallButton(label, onClick) {
    var b = el('button', 'btn btn-outline-danger btn-sm ms-2', label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  function addChatMessage(text, who) {
    var box = doc.getElementById('finance-chat-messages');
    if (!box) return;
    var row = el('div', 'mb-2 ' + (who === 'user' ? 'text-end' : ''));
    var bubble = el('span', 'd-inline-block rounded px-2 py-1 ' +
      (who === 'user' ? 'bg-success text-white' : 'bg-white border'), text);
    row.appendChild(bubble); box.appendChild(row); box.scrollTop = box.scrollHeight;
    return row;
  }
  function renderChatSuggestions(items) {
    var box = doc.getElementById('finance-chat-suggestions');
    if (!box) return;
    clear(box);
    (items || []).forEach(function (text) {
      var b = el('button', 'btn btn-outline-success btn-sm', text); b.type = 'button';
      b.addEventListener('click', function () { sendChat(text); }); box.appendChild(b);
    });
  }
  /* Một lời trả lời vào bong bóng. Chữ AI có dấu gạch đầu dòng và công thức nên đi qua `renderMd`
     (đã escape trước khi nối thẻ); thiếu KaTeX thì bong bóng vẫn là chữ thường, không vỡ. */
  function fillChat(row, reply) {
    var bubble = row && row.firstChild;
    if (!bubble) return;
    if (typeof window.renderMd === 'function') bubble.innerHTML = window.renderMd(reply || '');
    else bubble.textContent = reply || '';
    var box = doc.getElementById('finance-chat-messages');
    if (box) box.scrollTop = box.scrollHeight;
  }
  function sendChat(message) {
    var input = doc.getElementById('finance-chat-input');
    message = String(message || (input ? input.value : '')).replace(/^\s+|\s+$/g, '');
    if (!message || busy || chatBusy) return;
    chatBusy = true;
    if (input) { input.value = ''; input.disabled = true; }
    addChatMessage(message, 'user');
    var row = addChatMessage('', 'assistant');
    var send = doc.getElementById('finance-chat-send');
    if (send) send.disabled = true;
    /* Chờ AI = lớp phủ tiến trình như "Trợ giúp" (static/js/ai_wait.js); chữ của trợ lý hiện dần
       từng mẩu qua static/js/ai_stream.js thay vì chờ hết hàng chục giây mới in một lần. */
    window.AIWait.show();
    /* Bóng nói trợ lý lấy chữ chờ từ `AIWait.PLACEHOLDER_TEXT` (khuôn chung của mọi chatbox) rồi
       được thay bằng từng mẩu chữ. Lớp phủ PHẢI gỡ ngay khi mẩu đầu tới: nó phủ kín trang thì
       người dùng chỉ thấy màn chờ, không thấy chữ đang hiện dần bên dưới. */
    if (row && row.firstChild) row.firstChild.textContent = window.AIWait.PLACEHOLDER_TEXT;
    chatHistory.push({role: 'user', content: message});
    /* Bản Pages không có Flask: `/chat` chỉ tồn tại trên ứng dụng, gọi thẳng là người dùng nhận
       "lỗi (404)" thay vì câu chữ Việt nói đúng sự thật (đo 11-12: bộ đếm thử luôn gửi kèm header
       CSRF nên sót này lọt qua `test_finance.py`, chỉ trình duyệt thật mới thấy). */
    if (demo()) {
      fillChat(row, window.AIWait.demoText());
      unlock();
      return;
    }
    function unlock() {
      chatBusy = false;
      window.AIWait.hide();
      if (send) send.disabled = false;
      if (input) input.disabled = false;
    }
    window.AiStream.run({
      url: BASE + '/chat',
      /* `headers` là BẮT BUỘC: `ai_stream.js` chỉ GỘP header nó tự đặt với phần module truyền vào,
         còn `_guard()` của route đòi `X-CSRF-Token`. Thiếu một dòng này thì mọi câu hỏi chết ở
         400 "Mã xác nhận form không hợp lệ" mà không test nào thấy (bộ đếm thử tự thêm header). */
      headers: {'X-CSRF-Token': token()},
      /* `stream: 1` là chữ route dùng để chọn SSE thay vì một khối JSON (`finance.py` `/analyze`
         có nhánh `if not payload.get("stream")`; `/chat` hiện luôn phát stream nên chỉ cần cho
         ĐÚNG KHUÔN — thiếu nó thì ngày nào route thêm nhánh JSON, bóng nói treo nguyên câu chờ. */
      body: {profile_id: currentId || '', message: message, history: chatHistory.slice(-12), stream: 1},
      target: row ? row.firstChild : null,
      wait: false,          // lớp phủ AIWait đang do trang này mở, client không đụng tới
      onDelta: function () { window.AIWait.hide(); },
      onDone: function (text, meta) {
        unlock();
        var reply = (meta && meta.reply) || text || '';
        fillChat(row, reply);   // chữ dự phòng (máy nghỉ) không có trong stream nên vẽ lại ở đây
        if (!(meta && meta.ai_used === false)) {
          chatHistory.push({role: 'assistant', content: reply});
        }
        renderChatSuggestions(currentId ? [
          'Tóm tắt tình hình tài chính của tôi',
          'Lập kế hoạch quỹ dự phòng',
          'Tôi nên ưu tiên trả khoản nợ nào?'] : []);
      },
      onError: function (msg) {
        unlock();
        fillChat(row, msg || 'Không kết nối được trợ lý. Bạn thử lại sau.');
      }
    });
  }

  /* ---------------------------------------------------------- hồ sơ */
  function renderProfiles(rows) {
    var sel = doc.getElementById('finance-profile-select');
    var box = doc.getElementById('finance-profiles');
    if (!sel || !box) return;
    profileRows = rows || [];
    clear(sel); clear(box);
    var ph = el('option', '', '— Chọn hồ sơ —');
    ph.value = '';
    sel.appendChild(ph);
    (rows || []).forEach(function (p) {
      var opt = el('option', '', p.name + ' (' + p.members + ' người)');
      opt.value = String(p.id);
      sel.appendChild(opt);
      var row = el('div', 'small text-muted');
      row.appendChild(el('span', '', p.name + ' — ' + p.members + ' người, ' +
        p.dependents + ' phụ thuộc' + (p.location ? ', ' + p.location : '')));
      row.appendChild(smallButton('Xóa', function () {
        post(BASE + '/profile/' + p.id + '/delete', {}).then(function (r) {
          if (r.data && r.data.ok) {
            if (currentId === p.id) deselectProfile();
            loadProfiles();
          } else fail(r);
        }).catch(function () { fail(null); });
      }));
      box.appendChild(row);
    });
    if (currentId) sel.value = String(currentId);
  }
  function loadProfiles() {
    return get(BASE + '/profiles').then(function (d) {
      if (d && d.ok) renderProfiles(d.profiles);
      else fail({data: d});
    }).catch(function () { fail(null, 'Không tải được danh sách hồ sơ.'); });
  }
  function renderEntries(boxId, items, kind) {
    var box = doc.getElementById(boxId);
    if (!box) return;
    clear(box);
    if (!items || !items.length) {
      box.appendChild(el('p', 'text-muted small mb-1', 'Chưa có mục nào.'));
      return;
    }
    var ul = el('ul', 'list-unstyled mb-0');
    items.forEach(function (it) {
      var li = el('li', 'small py-1');
      var label = kind === 'income' ? it.source
        : it.category + ' [' + (BUCKET_LABELS[it.bucket] || it.bucket) + ']';
      li.appendChild(el('span', '', label + ': ' + fmt(it.amount) + ' ₫'));
      li.appendChild(smallButton('Xóa', function () {
        var url = kind === 'income' ? BASE + '/income/' + it.id + '/delete'
                                    : BASE + '/expense/' + it.id + '/delete';
        post(url, {}).then(function (r) {
          if (r.data && r.data.ok) selectProfile(currentId);
          else fail(r);
        }).catch(function () { fail(null); });
      }));
      ul.appendChild(li);
    });
    box.appendChild(ul);
  }
  /* Chọn hồ sơ thì biểu mẫu PHẢI hiện đúng hồ sơ đó. Trước đây các ô giữ nguyên chữ người
     dùng gõ, nên "nhập liệu Lưu Thị Luân từ hồ sơ Trần Công Tuệ" khiến khoản thu chi âm thầm
     gắn vào Trần Công Tuệ (mọi khoản gắn theo `currentId`, không theo ô tên) mà không có cách
     nào sửa lại hồ sơ đang gắn. */
  function fillProfileForm(p) {
    currentName = p.name || '';
    setVal('finance-name', currentName);
    setVal('finance-members', p.members === undefined ? 1 : p.members);
    setVal('finance-dependents', p.dependents === undefined ? 0 : p.dependents);
    setVal('finance-location', p.location || '');
    setVal('finance-note', p.note || '');
    renderSaveMode();
    renderEntryTarget();
  }
  /* Cùng một nút đổi chữ theo chế độ: đang xem hồ sơ thì SỬA hồ sơ đó, chưa chọn thì TẠO mới. */
  function renderSaveMode() {
    var b = doc.getElementById('finance-profile-save');
    if (b) b.textContent = currentId ? 'Cập nhật hồ sơ đang xem' : 'Lưu hồ sơ';
  }
  function deselectProfile() {
    currentId = null;
    currentName = '';
    var sel = doc.getElementById('finance-profile-select');
    if (sel) sel.value = '';
    renderSaveMode();
    renderEntryTarget();
  }
  function profileByName(name) {
    for (var i = 0; i < profileRows.length; i++) {
      if (profileRows[i].name === name) return profileRows[i];
    }
    return null;
  }
  /* Ô "Tên hồ sơ" khác tên hồ sơ đang gắn => người dùng đang sửa dở hoặc nhầm hồ sơ. */
  function nameMismatch() {
    if (!currentId) return '';
    var typed = val('finance-name');
    return (typed && typed !== currentName) ? typed : '';
  }
  function renderEntryTarget() {
    var typed = val('finance-name');
    var other = typed ? profileByName(typed) : null;
    var message, red;
    if (!currentId) {
      message = typed
        ? 'Chưa chọn hồ sơ nào. Bấm "Lưu hồ sơ" để tạo hồ sơ "' + typed +
          '", hoặc chọn hồ sơ ở tab "Hồ sơ".'
        : 'Chưa chọn hồ sơ nào — khoản thu/chi chỉ lưu được vào một hồ sơ.';
      red = false;
    } else if (nameMismatch()) {
      message = 'Ô "Tên hồ sơ" đang ghi "' + typed + '" nhưng khoản này sẽ vào hồ sơ "' +
        currentName + '". ' + (other
          ? 'Hồ sơ "' + typed + '" đã có — hãy chọn nó ở ô "Hồ sơ đang xem".'
          : 'Bấm "Cập nhật hồ sơ đang xem" để đổi tên "' + currentName + '" thành "' +
            typed + '", hoặc bấm "Tạo hồ sơ mới".');
      red = true;
    } else {
      message = 'Đang nhập liệu cho hồ sơ "' + currentName + '".';
      red = false;
    }
    ['finance-income-target', 'finance-expense-target'].forEach(function (id) {
      var n = doc.getElementById(id);
      if (!n) return;
      n.className = 'small mb-2 ' + (red ? 'text-danger fw-semibold' : 'text-muted');
      n.textContent = message;
    });
  }
  /* Đưa người dùng về tab "Hồ sơ" khi phát hiện lệch. Nút tab mang data-bs-toggle nên
     Bootstrap bắt sự kiện delegate trên document — click() là đủ, không cần nạp thêm thư viện. */
  function showTab(buttonId) {
    var b = doc.getElementById(buttonId);
    if (b && !b.classList.contains('active')) b.click();
  }
  /* Trước khi thêm khoản: chốt lại việc chọn hồ sơ. Nếu người dùng chỉ gõ nhầm tên thì
     chặn lại kèm đường xử lý, không âm thầm gắn khoản vào hồ sơ khác tên. */
  function ensureProfileSelection() {
    var typed = val('finance-name');
    if (currentId && !nameMismatch()) return true;
    if (!currentId && typed) {
      var hit = profileByName(typed);
      if (hit) {
        selectProfile(hit.id);
        setStatus('Đã gắn khoản vào hồ sơ "' + hit.name +
                  '" có tên trùng trong danh sách.', 'info');
        return true;
      }
    }
    setStatus(currentId
      ? 'Ô "Tên hồ sơ" ghi "' + typed + '" nhưng hồ sơ đang xem là "' + currentName +
        '". Hãy bấm "Cập nhật hồ sơ đang xem" để đổi tên, hoặc chọn hồ sơ khác.'
      : 'Hãy chọn hồ sơ ở tab "Hồ sơ", hoặc bấm "Lưu hồ sơ" để tạo hồ sơ mới.', 'warning');
    showTab('finance-tab-profile');
    return false;
  }
  function selectProfile(id) {
    currentId = id ? Number(id) : null;
    var sel = doc.getElementById('finance-profile-select');
    if (sel) sel.value = currentId ? String(currentId) : '';
    if (!currentId) {
      currentName = '';
      renderSaveMode();
      renderEntryTarget();
      return;
    }
    renderEntryTarget();
    get(BASE + '/profile/' + currentId).then(function (d) {
      if (d && d.ok && d.profile) {
        fillProfileForm(d.profile);
        renderEntries('finance-incomes', d.profile.incomes, 'income');
        renderEntries('finance-expenses', d.profile.expenses, 'expense');
        loadSummary();
      } else fail({data: d});
    }).catch(function () { fail(null, 'Không tải được hồ sơ.'); });
  }

  /* ---------------------------------------------------------- tóm tắt */
  function line(box, text, className) {
    box.appendChild(el('div', className || 'small', text));
  }
  function loadSummary() {
    if (!currentId) return;
    get(BASE + '/profile/' + currentId + '/summary').then(function (d) {
      if (!d || !d.ok) { fail({data: d}); return; }
      var s = d.summary || {};
      var rec = d.recommendation || {};
      var box = doc.getElementById('finance-summary');
      clear(box);
      line(box, 'Tổng thu: ' + fmt(s.total_income) + ' ₫ — Tổng chi: ' +
        fmt(s.total_expense) + ' ₫ — Dư: ' + fmt(s.balance) + ' ₫');
      BUCKET_ORDER.forEach(function (b) {
        line(box, (BUCKET_LABELS[b] || b) + ': ' + fmt((s.by_bucket || {})[b]) +
          ' ₫ (' + pct((s.ratios || {})[b]) + ' thu nhập)');
      });
      line(box, 'Tỷ lệ dư/tiết kiệm: ' + pct(s.savings_rate) +
        ' — Trả nợ: ' + pct(s.debt_ratio) + ' thu nhập');
      line(box, 'Quỹ dự phòng mục tiêu: ' + s.emergency_months + ' tháng chi thiết yếu (~' +
        fmt(s.emergency_fund_target) + ' ₫); hiện bù được ' +
        String(s.months_covered).replace('.', ',') + ' tháng.');
      var rbox = doc.getElementById('finance-recommend');
      clear(rbox);
      rbox.appendChild(el('h3', 'h6', 'Kế hoạch khuyến nghị (theo thu nhập)'));
      BUCKET_ORDER.forEach(function (b) {
        var alloc = (rec.allocation || {})[b];
        var gap = (rec.gaps || {})[b];
        line(rbox, (BUCKET_LABELS[b] || b) + ': nên ' + fmt(alloc) + ' ₫ (' +
          pct((rec.target_ratios || {})[b]) + '); hiện lệch ' + fmt(gap) + ' ₫');
      });
      (rec.notes || []).forEach(function (n) {
        line(rbox, '• ' + n, 'small text-muted');
      });
    }).catch(function () { fail(null, 'Không tải được tóm tắt.'); });
  }

  /* ---------------------------------------------------------- kế hoạch */
  function renderWarnings(list) {
    var ul = doc.getElementById('finance-plan-warnings');
    if (!ul) return;
    clear(ul);
    if (!list || !list.length) {
      ul.appendChild(el('li', 'small text-muted', 'Không có cảnh báo.'));
      return;
    }
    list.forEach(function (w) {
      var li = el('li', LEVEL_CLASS[w.level] || LEVEL_CLASS.goi_y, w.message || '');
      ul.appendChild(li);
    });
  }
  function renderPlan(plan) {
    var wrap = doc.getElementById('finance-plan');
    if (!wrap || !plan) return;
    var alloc = plan.allocation || {};
    var rec = alloc.recommended || {};
    var box = doc.getElementById('finance-plan-allocation');
    clear(box);
    BUCKET_ORDER.forEach(function (b) {
      line(box, (BUCKET_LABELS[b] || b) + ': ' + fmt((rec.allocation || {})[b]) +
        ' ₫ (' + pct((rec.target_ratios || {})[b]) + ')');
    });
    renderWarnings(plan.warnings);
    var advice = doc.getElementById('finance-plan-advice');
    if (advice) {
      advice.textContent = plan.advice ||
        'Không có lời khuyên AI cho lượt này; kế hoạch và cảnh báo vẫn dựa trên quy tắc.';
    }
    if (plan.economic_context) renderContext(plan.economic_context);
    wrap.hidden = false;
  }

  /* ---------------------------------------------------------- bối cảnh */
  function renderContext(ctx) {
    var box = doc.getElementById('finance-context');
    var badge = doc.getElementById('finance-context-badge');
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

  /* ---------------------------------------------------------- các hành động */
  /* MỌI tab đều nằm trong cùng <form id="finance-profile-form">, mà submit của form này là
     "tạo hồ sơ mới". Người dùng gõ nguồn thu rồi bấm Enter (thói quen tự nhiên) vì thế vừa
     MẤT khoản thu vừa âm thầm sinh thêm một hồ sơ TRỐNG — phân tích hồ sơ trống ấy chính là
     câu "Chưa ghi nhận thu nhập nào trong tháng". Submit bây giờ được phân loại theo ô đang
     nhận chữ: Enter ở tab nào làm đúng việc của tab đó, và không còn đường nào tạo hồ sơ
     ngoài ý (kể cả ô tìm kiếm của select2 trong tab Hồ sơ). */
  var PROFILE_FIELDS = ['finance-name', 'finance-members', 'finance-dependents',
                        'finance-location', 'finance-note'];
  var PANE_LABELS = {
    'finance-pane-profile': 'Hồ sơ', 'finance-pane-income': 'Nguồn thu',
    'finance-pane-expense': 'Khoản chi', 'finance-pane-plan': 'Kế hoạch',
    'finance-pane-context': 'Bối cảnh kinh tế', 'finance-pane-chat': 'Hỏi chuyên gia'
  };
  function paneLabel(pane) {
    return PANE_LABELS[pane] || 'Hồ sơ';
  }

  function activePaneId() {
    var n = doc.activeElement;
    while (n && n !== doc.body) {
      if (n.classList && n.classList.contains('tab-pane')) return n.id;
      n = n.parentNode;
    }
    return '';
  }

  function saveProfile() {
    var name = readLabel('finance-name', 'Hãy nhập tên hồ sơ.');
    if (!name) return;
    var editing = !!currentId;
    var url = editing ? BASE + '/profile/' + currentId + '/update' : BASE + '/profile';
    post(url, {
      name: name,
      members: Number(val('finance-members')) || 1,
      dependents: Number(val('finance-dependents')) || 0,
      location: val('finance-location'),
      note: val('finance-note')
    }).then(function (r) {
      if (r.data && r.data.ok && r.data.profile) {
        clearStatus();
        currentId = r.data.profile.id;
        loadProfiles().then(function () { selectProfile(currentId); });
        setStatus((editing ? 'Đã cập nhật hồ sơ "' : 'Đã tạo hồ sơ "') + name + '".', 'success');
      } else fail(r);
    }).catch(function () { fail(null, 'Không lưu được hồ sơ.'); });
  }

  /* Nút "Tạo hồ sơ mới" là lối duy nhất còn lại để thêm hồ sơ khi ĐANG XEM một hồ sơ:
     ở chế độ sửa, gõ tên mới rồi bấm "Cập nhật" sẽ đổi tên luôn hồ sơ đang xem. */
  function newProfile() {
    deselectProfile();
    setVal('finance-name', '');
    setVal('finance-members', 1);
    setVal('finance-dependents', 0);
    setVal('finance-location', '');
    setVal('finance-note', '');
    renderEntryTarget();
    var n = doc.getElementById('finance-name');
    if (n) n.focus();
    setStatus('Đang soạn hồ sơ mới. Điền tên rồi bấm "Lưu hồ sơ".', 'info');
  }

  function addIncome() {
    if (!ensureProfileSelection()) return;
    var source = readLabel('finance-income-source', 'Hãy nhập tên nguồn thu.');
    if (!source) return;
    var amount = readAmount('finance-income-amount');
    if (amount === null) return;
    post(BASE + '/profile/' + currentId + '/income', {source: source, amount: amount})
      .then(function (r) {
        if (r.data && r.data.ok) {
          clearStatus();
          setVal('finance-income-source', '');
          setVal('finance-income-amount', '');
          setStatus('Đã thêm nguồn thu "' + source + '" (' + fmt(amount) + ' ₫).', 'success');
          selectProfile(currentId);
        } else fail(r);
      }).catch(function () { fail(null, 'Không thêm được nguồn thu.'); });
  }

  function addExpense() {
    if (!ensureProfileSelection()) return;
    var category = readLabel('finance-expense-category', 'Hãy nhập tên khoản chi.');
    if (!category) return;
    var bucket = doc.getElementById('finance-expense-bucket');
    var amount = readAmount('finance-expense-amount');
    if (amount === null) return;
    post(BASE + '/profile/' + currentId + '/expense', {
      category: category, bucket: bucket ? bucket.value : '', amount: amount
    }).then(function (r) {
      if (r.data && r.data.ok) {
        clearStatus();
        setVal('finance-expense-category', '');
        setVal('finance-expense-amount', '');
        setStatus('Đã thêm khoản chi "' + category + '" (' + fmt(amount) + ' ₫).', 'success');
        selectProfile(currentId);
      } else fail(r);
    }).catch(function () { fail(null, 'Không thêm được khoản chi.'); });
  }

  /* Một lượt phân tích: lời khuyên AI hiện DẦN từng mẩu qua static/js/ai_stream.js thay vì chờ
     hàng chục giây mới in một lần. Số liệu (phân bổ, cảnh báo, bối cảnh) không phải chữ AI nên vẽ
     lại từ khối `plan` của khung cuối — thứ người dùng thấy sau cùng luôn là kế hoạch đã lưu. */
  function runAnalyze() {
    var analyzeBtn = doc.getElementById('finance-analyze-btn');
    if (busy) return;
    if (!currentId) { setStatus('Hãy chọn hoặc tạo hồ sơ trước.', 'warning'); return; }
    /* Trang Pages không có Flask và không có hồ sơ thu chi (dữ liệu riêng tư, không xuất): gọi
       `/analyze` chỉ nhận 404. Phải chặn TRƯỚC khi mở lớp phủ — khoá trang rồi thì không lối ra. */
    if (demo()) {
      setStatus(window.AIWait.demoText(), 'info');
      return;
    }
    busy = true;
    if (analyzeBtn) {
      analyzeBtn.disabled = true;
      analyzeBtn.textContent = 'Đang phân tích…';
    }
    setStatus('Đang tính kế hoạch và hỏi trợ lý AI…', 'info');
    var advice = doc.getElementById('finance-plan-advice');
    /* Mở khối kế hoạch TRƯỚC khi in: nó `hidden` cho tới lần vẽ đầu, để vậy thì chữ chảy vào chỗ
       không ai nhìn thấy và lớp phủ vừa gỡ là màn hình trắng. */
    var wrap = doc.getElementById('finance-plan');
    if (wrap) wrap.hidden = false;
    window.AIWait.show();
    if (advice) advice.textContent = window.AIWait.PLACEHOLDER_TEXT;
    function unlock() {
      busy = false;
      window.AIWait.hide();
      if (analyzeBtn) {
        analyzeBtn.disabled = false;
        analyzeBtn.textContent = 'Phân tích & lời khuyên';
      }
    }
    window.AiStream.run({
      url: BASE + '/profile/' + currentId + '/analyze',
      /* `headers` là BẮT BUỘC: `ai_stream.js` chỉ GỘP header nó tự đặt với phần module truyền vào,
         còn `_guard()` của route đòi `X-CSRF-Token`. */
      headers: {'X-CSRF-Token': token()},
      body: {use_ai: checked('finance-use-ai'), live: checked('finance-live'), stream: 1},
      target: advice,
      raw: true,             // giữ luật chữ động của tệp này: textContent, không innerHTML
      wait: false,           // lớp phủ AIWait đang do trang này mở, client không đụng tới
      onDelta: function () { window.AIWait.hide(); clearStatus(); },
      onDone: function (text, meta) {
        unlock();
        var plan = (meta && meta.plan) || null;
        if (plan) { clearStatus(); renderPlan(plan); return; }
        if (advice) advice.textContent = text ||
          'Không có lời khuyên AI cho lượt này; kế hoạch và cảnh báo vẫn dựa trên quy tắc.';
      },
      onError: function (msg) {
        unlock();
        if (advice) advice.textContent = '';
        fail(null, msg || 'Không phân tích được. Thử lại sau.');
      }
    });
  }

  /* ---------------------------------------------------------- nối sự kiện */
  function wire() {
    var chatSend = doc.getElementById('finance-chat-send');
    var chatInput = doc.getElementById('finance-chat-input');
    if (chatSend) chatSend.addEventListener('click', function () { sendChat(); });
    if (chatInput) chatInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); sendChat(); }
    });
    var form = doc.getElementById('finance-profile-form');
    if (form) {
      /* Enter ở ô nhập nào thì chạy đúng việc của tab đó. Phải bắt ở keydown chứ không trông
         vào submit: form này không còn nút `type="submit"` nên trình duyệt chẳng phát sự kiện
         submit nào — trước đây nó phát submit của "Lưu hồ sơ" và tạo thêm một hồ sơ TRỐNG mỗi
         lần người dùng bấm Enter khi đang gõ nguồn thu. */
      form.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Enter') return;
        for (var m = ev.target; m && m !== form; m = m.parentNode) {
          /* select2 tự xử lý Enter (chọn phương án trong danh sách) — không cướp phím này. */
          if (m.classList && m.classList.contains('select2-container')) return;
        }
        var pane = activePaneId();
        var id = ev.target && ev.target.id ? ev.target.id : '';
        if (pane === 'finance-pane-income') { ev.preventDefault(); addIncome(); }
        else if (pane === 'finance-pane-expense') { ev.preventDefault(); addExpense(); }
        else if (pane === 'finance-pane-chat') { return; }  // ô hỏi tự lo (xem sendChat)
        else if (PROFILE_FIELDS.indexOf(id) >= 0) { ev.preventDefault(); saveProfile(); }
        else {
          ev.preventDefault();
          setStatus('Đang ở tab "' + paneLabel(pane) +
                    '": hãy bấm nút của tab đó để lưu, hoặc sang tab Hồ sơ rồi Enter để lưu hồ sơ.',
                    'warning');
        }
      });
      form.addEventListener('submit', function (ev) {
        /* preventDefault VÔ ĐIỀU KIỆN: form này không bao giờ được nộp theo kiểu gửi-trang. */
        ev.preventDefault();
        var pane = activePaneId();
        if (pane === 'finance-pane-income') addIncome();
        else if (pane === 'finance-pane-expense') addExpense();
        else if (PROFILE_FIELDS.indexOf(
              doc.activeElement && doc.activeElement.id ? doc.activeElement.id : '') >= 0) {
          saveProfile();
        }
      });
    }
    var saveBtn = doc.getElementById('finance-profile-save');
    if (saveBtn) saveBtn.addEventListener('click', saveProfile);
    var newBtn = doc.getElementById('finance-profile-new');
    if (newBtn) newBtn.addEventListener('click', newProfile);
    var sel = doc.getElementById('finance-profile-select');
    if (sel) sel.addEventListener('change', function () { selectProfile(sel.value); });
    /* Gõ tên thì dòng chữ "đang nhập liệu cho hồ sơ nào" phải đổi theo ngay, nếu không nó
       chỉ đúng tại lúc chọn hồ sơ còn chỗ lệch thì người dùng thấy sau khi lưu xong. */
    var nameInput = doc.getElementById('finance-name');
    if (nameInput) nameInput.addEventListener('input', renderEntryTarget);

    var incBtn = doc.getElementById('finance-income-add');
    if (incBtn) incBtn.addEventListener('click', addIncome);
    var expBtn = doc.getElementById('finance-expense-add');
    if (expBtn) expBtn.addEventListener('click', addExpense);
    var analyzeBtn = doc.getElementById('finance-analyze-btn');
    if (analyzeBtn) analyzeBtn.addEventListener('click', runAnalyze);

    /* Vẽ chữ ngay lúc mở trang: khi chưa chọn hồ sơ thì nút là "Lưu hồ sơ" và dòng nhắc
       phải nói rõ chưa gắn vào đâu — để trống thì người dùng không biết dòng đó có ý gì. */
    renderSaveMode();
    renderEntryTarget();

    if (demo()) {
      setStatus('Trang web này chỉ hiển thị giao diện; dữ liệu và việc lưu chạy trong ứng dụng.', 'info');
    }
    loadProfiles();
    loadContext();
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', wire);
  else wire();
})(window);
