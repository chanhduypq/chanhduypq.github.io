/* Trang "Quản lý tài chính" (công khai): hồ sơ hộ gia đình + thu chi 4 nhóm +
   kế hoạch khuyến nghị / cảnh báo quy tắc / lời khuyên AI + bối cảnh kinh tế.
   Mọi nội dung động dựng bằng createElement/textContent, không innerHTML —
   tránh XSS từ dữ liệu người dùng và output AI. */
(function (window) {
  'use strict';
  if (window.__financeWired) return;
  window.__financeWired = true;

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
  var busy = false;
  var chatBusy = false;
  var chatHistory = [];

  function token() {
    var n = doc.getElementById('finance-csrf');
    if (n && n.value) return n.value;
    var form = doc.getElementById('finance-profile-form');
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
    var s = doc.getElementById('finance-status');
    if (!s) return;
    s.hidden = false;
    s.className = 'mt-3 mb-2 alert alert-' + (kind || 'info');
    s.textContent = text;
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
  function val(id) {
    var n = doc.getElementById(id);
    return n ? n.value.replace(/^\s+|\s+$/g, '') : '';
  }
  function checked(id) {
    var n = doc.getElementById(id);
    return !!(n && n.checked);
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
  function sendChat(message) {
    var input = doc.getElementById('finance-chat-input');
    message = String(message || (input ? input.value : '')).replace(/^\s+|\s+$/g, '');
    if (!message || busy || chatBusy) return;
    chatBusy = true;
    if (input) { input.value = ''; input.disabled = true; }
    addChatMessage(message, 'user');
    addChatMessage(window.AIWait.PLACEHOLDER_TEXT, 'assistant');
    var send = doc.getElementById('finance-chat-send');
    if (send) send.disabled = true;
    /* Chờ AI = lớp phủ tiến trình như "Trợ giúp" (static/js/ai_wait.js), không còn
       dòng chữ nhỏ dưới ô nhập thế này nữa. */
    window.AIWait.show();
    chatHistory.push({role: 'user', content: message});
    post(BASE + '/chat', {profile_id: currentId || '', message: message,
      history: chatHistory.slice(-12)}).then(function (r) {
      chatBusy = false;
      window.AIWait.hide();
      if (send) send.disabled = false;
      if (input) input.disabled = false;
      if (r.data && r.data.ok) {
        addChatMessage(r.data.reply || 'Mình chưa có phản hồi.', 'assistant');
        chatHistory.push({role: 'assistant', content: r.data.reply || ''});
        renderChatSuggestions(currentId ? [
          'Tóm tắt tình hình tài chính của tôi',
          'Lập kế hoạch quỹ dự phòng',
          'Tôi nên ưu tiên trả khoản nợ nào?'] : []);
      } else fail(r);
    }).catch(function () {
      chatBusy = false;
      window.AIWait.hide();
      if (send) send.disabled = false;
      if (input) input.disabled = false;
      addChatMessage('Không kết nối được trợ lý. Bạn thử lại sau.', 'assistant');
    });
  }

  /* ---------------------------------------------------------- hồ sơ */
  function renderProfiles(rows) {
    var sel = doc.getElementById('finance-profile-select');
    var box = doc.getElementById('finance-profiles');
    if (!sel || !box) return;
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
            if (currentId === p.id) currentId = null;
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
  function selectProfile(id) {
    currentId = id ? Number(id) : null;
    var sel = doc.getElementById('finance-profile-select');
    if (sel) sel.value = currentId ? String(currentId) : '';
    if (!currentId) return;
    get(BASE + '/profile/' + currentId).then(function (d) {
      if (d && d.ok && d.profile) {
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
      badge.textContent = ctx.live ? 'Live + nền ' + (ctx.as_of || '')
                                   : 'Nền ' + (ctx.as_of || '');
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
        (ind.value === undefined ? '' : ind.value) + extra));
    });
    box.appendChild(ul);
    var src = el('div', 'small text-muted');
    src.appendChild(el('span', '', 'Nguồn: '));
    (ctx.sources || []).forEach(function (s, i) {
      if (i) src.appendChild(el('span', '', ' · '));
      var a = el('a', '', s.label || s.url || '');
      a.href = s.url || '#';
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
    var chatSend = doc.getElementById('finance-chat-send');
    var chatInput = doc.getElementById('finance-chat-input');
    if (chatSend) chatSend.addEventListener('click', function () { sendChat(); });
    if (chatInput) chatInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); sendChat(); }
    });
    var form = doc.getElementById('finance-profile-form');
    if (form) {
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var name = val('finance-name');
        if (!name) { setStatus('Hãy nhập tên hồ sơ.', 'warning'); return; }
        post(BASE + '/profile', {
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
          } else fail(r);
        }).catch(function () { fail(null, 'Không lưu được hồ sơ.'); });
      });
    }
    var sel = doc.getElementById('finance-profile-select');
    if (sel) sel.addEventListener('change', function () { selectProfile(sel.value); });

    var incBtn = doc.getElementById('finance-income-add');
    if (incBtn) incBtn.addEventListener('click', function () {
      if (!currentId) { setStatus('Hãy chọn hoặc tạo hồ sơ trước.', 'warning'); return; }
      post(BASE + '/profile/' + currentId + '/income', {
        source: val('finance-income-source'),
        amount: Number(val('finance-income-amount')) || 0
      }).then(function (r) {
        if (r.data && r.data.ok) { clearStatus(); selectProfile(currentId); }
        else fail(r);
      }).catch(function () { fail(null, 'Không thêm được nguồn thu.'); });
    });
    var expBtn = doc.getElementById('finance-expense-add');
    if (expBtn) expBtn.addEventListener('click', function () {
      if (!currentId) { setStatus('Hãy chọn hoặc tạo hồ sơ trước.', 'warning'); return; }
      var bucket = doc.getElementById('finance-expense-bucket');
      post(BASE + '/profile/' + currentId + '/expense', {
        category: val('finance-expense-category'),
        bucket: bucket ? bucket.value : '',
        amount: Number(val('finance-expense-amount')) || 0
      }).then(function (r) {
        if (r.data && r.data.ok) { clearStatus(); selectProfile(currentId); }
        else fail(r);
      }).catch(function () { fail(null, 'Không thêm được khoản chi.'); });
    });

    var analyzeBtn = doc.getElementById('finance-analyze-btn');
    if (analyzeBtn) analyzeBtn.addEventListener('click', function () {
      if (busy) return;
      if (!currentId) { setStatus('Hãy chọn hoặc tạo hồ sơ trước.', 'warning'); return; }
      busy = true;
      analyzeBtn.disabled = true;
      analyzeBtn.textContent = 'Đang phân tích…';
      setStatus('Đang tính kế hoạch và hỏi trợ lý AI…', 'info');
      post(BASE + '/profile/' + currentId + '/analyze', {
        use_ai: checked('finance-use-ai'),
        live: checked('finance-live')
      }).then(function (r) {
        busy = false;
        analyzeBtn.disabled = false;
        analyzeBtn.textContent = 'Phân tích & lời khuyên';
        if (r.data && r.data.ok && r.data.plan) {
          clearStatus();
          renderPlan(r.data.plan);
        } else fail(r);
      }).catch(function () {
        busy = false;
        analyzeBtn.disabled = false;
        analyzeBtn.textContent = 'Phân tích & lời khuyên';
        fail(null, 'Không phân tích được. Thử lại sau.');
      });
    });

    loadProfiles();
    loadContext();
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', wire);
  else wire();
})(window);
