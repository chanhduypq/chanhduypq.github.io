/* Trang "Bất động sản" (công khai): nút "Cập nhật" chạy một lượt quét giới hạn
   ở nền rồi báo kết quả; nội dung trang do server dựng từ kho. Mọi chữ động
   ghi bằng textContent, không innerHTML. */
(function (window) {
  'use strict';
  if (window.__realEstateWired) return;
  window.__realEstateWired = true;

  /* common.js nap TRƯỚC mọi script module (base/head.html) và đưa hàm chung `safeHref`;
     nhánh dự phòng chỉ nhận http/https, dùng cho trường hợp tệp cache cũ chưa có hàm. */
  var guardHref = (typeof window !== 'undefined' && window.safeHref) || function (u) {
    return /^https?:\/\//i.test(String(u === null || u === undefined ? '' : u).trim())
      ? String(u).trim() : '';
  };
  var doc = window.document;
  var BASE = '/bat-dong-san';
  var POLL_MS = 4000;
  var MAX_POLLS = 90;   // ~6 phút: lượt quét đầy đủ nghỉ >=1s giữa các nguồn
  var polls = 0;
  var advisorHistory = [];
  var advisorBusy = false;

  /* Bản demo (GitHub Pages) không có máy chủ: mọi route POST đều chết. Gặp cờ
     `DEMO_TRACKING_URL` thì cất điều khiển ghi và nói rõ thay vì để người xem nhận lỗi. */
  function demo() { return !!window.DEMO_TRACKING_URL; }
  /* Cầu nối ứng dụng (static/js/app_bridge.js, 23-12): xếp hạng tin và hỏi Chuyên gia chạy trên máy.
     Bộ lọc tin vẫn lọc tại trang (dữ liệu đã xuất sẵn), còn nút quét nguồn chỉ chạy trong ứng dụng. */
  function bridged() { return (window.AppBridge && window.AppBridge.on()); }

  function token() {
    var n = doc.getElementById('real-estate-csrf');
    if (n && n.value) return n.value;
    var b = doc.getElementById('real-estate-refresh-btn');
    return b ? (b.getAttribute('data-csrf-token') || '') : '';
  }

  function setStatus(text, kind) {
    var s = doc.getElementById('real-estate-status');
    if (!s) return;
    s.hidden = false;
    s.className = 'small alert alert-' + (kind || 'info') + ' py-1 px-2';
    s.textContent = text;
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

  function summarize(runs) {
    var ok = 0, saved = 0, blocked = [];
    (runs || []).forEach(function (r) {
      if (r.status === 'ok' || r.status === 'empty') { ok += 1; saved += r.items_saved || 0; }
      else { blocked.push(r.source_name); }
    });
    var text = 'Cập nhật xong: ' + ok + ' nguồn đọc được, ' + saved + ' tin đã lưu.';
    if (blocked.length) text += ' Không truy cập được: ' + blocked.join(', ') + '.';
    return text;
  }

  function poll() {
    polls += 1;
    get(BASE + '/refresh_status').then(function (d) {
      if (!d.ok) { setStatus(d.message || 'Có lỗi xảy ra. Vui lòng thử lại sau.', 'danger'); return; }
      if (d.running && polls < MAX_POLLS) {
        setStatus('Đang cập nhật dữ liệu từ các nguồn…', 'info');
        window.setTimeout(poll, POLL_MS);
        return;
      }
      setStatus(summarize(d.runs), 'success');
      var btn = doc.getElementById('real-estate-refresh-btn');
      if (btn) btn.disabled = false;
      // Nạp lại trang để thấy dữ liệu mới (trang chỉ đọc kho).
      window.setTimeout(function () { window.location.reload(); }, 2500);
    }).catch(function () {
      setStatus('Có lỗi xảy ra. Vui lòng thử lại sau.', 'danger');
      var btn = doc.getElementById('real-estate-refresh-btn');
      if (btn) btn.disabled = false;
    });
  }

  /* Bản demo (GitHub Pages) không chạy máy chủ: form "Nguồn / Giao dịch / Tỉnh thành" nộp
     bằng POST (luật 10-12) nên bấm lọc ở trang tĩnh chỉ tải lại đúng trang đó, như thể không có
     gì xảy ra. Ba ô vẫn lọc được — ngay trong số dòng máy chủ đã vẽ — nhờ mỗi `<tr>` mang
     data-re-*. Trang thật không có cờ `DEMO_TRACKING_URL` nên bộ lọc đi lên server. */
  function demoFilterValue(id) {
    var node = doc.getElementById(id);
    return node ? String(node.value || '') : '';
  }
  function filterListings() {
    var want = {source: demoFilterValue('re-filter-source'),
                kind: demoFilterValue('re-filter-kind'),
                province: demoFilterValue('re-filter-province')};
    var rows = doc.querySelectorAll('tr[data-re-kind]');
    var shown = 0;
    Array.prototype.forEach.call(rows, function (tr) {
      var hit = (!want.source || tr.getAttribute('data-re-source') === want.source) &&
                (!want.kind || tr.getAttribute('data-re-kind') === want.kind) &&
                (!want.province || tr.getAttribute('data-re-province') === want.province);
      tr.hidden = !hit;
      if (hit) shown += 1;
    });
    var count = doc.getElementById('re-listing-count');
    if (count) {
      count.textContent = 'Hiển thị ' + shown + ' / ' + rows.length +
                          ' tin đang có trên trang.';
    }
    var empty = doc.getElementById('re-listing-empty');
    if (!empty && !shown) {
      empty = doc.createElement('p');
      empty.id = 're-listing-empty';
      empty.className = 'text-muted';
      empty.textContent = 'Không có tin nào trong số đang hiển thị khớp bộ lọc.';
      if (count && count.parentNode) count.parentNode.insertBefore(empty, count);
    }
    if (empty) empty.hidden = shown > 0;
  }
  function wireDemoListingFilter() {
    var sel = doc.getElementById('re-filter-province');
    var form = sel ? sel.form : null;
    if (!form) return;
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      filterListings();
    });
    var note = doc.createElement('p');
    note.className = 'text-muted small mb-2';
    note.textContent = 'Trên trang web này, bộ lọc chỉ tìm trong số tin đang hiển thị; ' +
                       'bản ứng dụng lọc trong toàn bộ kho.';
    if (form.parentNode) form.parentNode.insertBefore(note, form.nextSibling);
  }

  /* Máy chủ tự đánh dấu tab đang mở (`active_tab`) nên sau một lượt lọc người dùng thấy đúng
     danh sách đã lọc thay vì bị trả về tab "Thị trường". Pane đầu giữ nguyên văn bộ lớp
     "tab-pane fade show active" (tests/test_feature_tabs.py dò đúng chuỗi đó trong tệp) và bị
     ẩn bằng thuộc tính `hidden` lúc tab khác mở. Hai thứ đó làm Bootstrap 5.0.2 nhầm: `show()`
     lấy pane `.active` ĐẦU TIÊN trong khung làm pane đang đóng, nên nếu pane "Thị trường" còn
     giữ lớp `active` thì tab vừa lọc không bao giờ gập lại (đo bằng Chromium: sau một lượt lọc,
     bấm sang tab khác thấy HAI vùng cùng hiện). Vì vậy về đúng một pane mở theo nút đang chọn. */
  function targetOfActiveTab() {
    var tabs = doc.getElementById('re-tabs');
    var btn = tabs ? tabs.querySelector('.nav-link.active') : null;
    var target = btn ? (btn.getAttribute('data-bs-target') || '') : '';
    return /^#[A-Za-z0-9_-]+$/.test(target) ? target : '';
  }
  function singleOpenPane() {
    var box = doc.getElementById('re-tabs-content');
    var target = targetOfActiveTab();
    if (!box || !target) return;
    Array.prototype.forEach.call(box.querySelectorAll('.tab-pane'), function (pane) {
      var open = '#' + pane.id === target;
      pane.classList.toggle('active', open);
      pane.classList.toggle('show', open);
      if (open) pane.removeAttribute('hidden');
    });
  }
  /* Bootstrap chỉ đổi LỚP khi bấm tab, không xoá thuộc tính `hidden` mà máy chủ đặt ở trên —
     gỡ để tab "Thị trường" không đóng vĩnh viễn sau lượt lọc đầu tiên. */
  function releaseHiddenPane(ev) {
    var btn = ev && ev.target;
    var target = btn && btn.getAttribute ? (btn.getAttribute('data-bs-target') || '') : '';
    if (!/^#[A-Za-z0-9_-]+$/.test(target)) return;
    var pane = doc.querySelector(target);
    if (pane) pane.removeAttribute('hidden');
  }

  function start() {
    /* Listener gắn trên document nên sống qua mọi lượt nạp mảnh trang: một lượt AJAX khác đưa
       fragment mới vào là `singleOpenPane()` chạy lại trên DOM mới (script module chỉ chạy
       một lần vì cờ `__realEstateWired`). */
    doc.addEventListener('shown.bs.tab', releaseHiddenPane);
    doc.addEventListener('ajax:swapped', singleOpenPane);
    singleOpenPane();
    if (demo()) wireDemoListingFilter();
    var btn = doc.getElementById('real-estate-refresh-btn');
    if (!btn) return;
    btn.addEventListener('click', function () {
      if (demo()) {
        setStatus('Trên trang web này, lượt cập nhật từ các nguồn chỉ chạy trong ứng dụng; ' +
                  'trang này chỉ đọc dữ liệu đã quét sẵn.', 'info');
        return;
      }
      btn.disabled = true;
      polls = 0;
      setStatus('Đang bắt đầu lượt cập nhật…', 'info');
      post(BASE + '/refresh', {cap: 20}).then(function (r) {
        if (r.status === 409) {
          setStatus(r.data.message || 'Đang có một lượt cập nhật chạy.', 'warning');
          window.setTimeout(poll, POLL_MS);
          return;
        }
        if (!r.data.ok) {
          setStatus(r.data.message || 'Có lỗi xảy ra. Vui lòng thử lại sau.', 'danger');
          btn.disabled = false;
          return;
        }
        window.setTimeout(poll, POLL_MS);
      }).catch(function () {
        setStatus('Có lỗi xảy ra. Vui lòng thử lại sau.', 'danger');
        btn.disabled = false;
      });
    });
    var search = doc.getElementById('re-advisor-search');
    if (search) search.addEventListener('click', advisorSearch);
    var send = doc.getElementById('re-advisor-send');
    if (send) send.addEventListener('click', advisorChat);
    var question = doc.getElementById('re-advisor-question');
    if (question) question.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); advisorChat(); }
    });
    var legalType = doc.getElementById('re-legal-type');
    if (legalType) legalType.addEventListener('change', filterLegalDocs);
  }

  function advisorPrefs() {
    return {purpose: (doc.getElementById('re-advisor-purpose') || {}).value || 'buy',
      kind: (doc.getElementById('re-advisor-kind') || {}).value || '',
      budget_max: (doc.getElementById('re-advisor-budget') || {}).value || '',
      min_area: (doc.getElementById('re-advisor-area') || {}).value || '',
      province: (doc.getElementById('re-advisor-province') || {}).value || ''};
  }
  /* Bộ lọc "Loại văn bản" trong mục Pháp lý: ẩn/hiện từng nhóm đã có sẵn trong trang,
     không gọi thêm dữ liệu — tập lựa chọn lấy thẳng từ danh sách nhóm Jinja vẽ. */
  function filterLegalDocs() {
    var sel = doc.getElementById('re-legal-type');
    if (!sel) return;
    var want = String(sel.value || '');
    var shown = 0;
    Array.prototype.forEach.call(doc.querySelectorAll('.re-legal-group'), function (group) {
      var hit = !want || group.getAttribute('data-doc-type') === want;
      group.hidden = !hit;
      if (hit) shown += 1;
    });
    var empty = doc.getElementById('re-legal-empty');
    if (empty) empty.hidden = shown > 0;
  }
  function showAdvisorRows(rows) {
    var box = doc.getElementById('re-advisor-results');
    if (!box) return;
    box.textContent = '';
    if (!(rows || []).length) { box.textContent = 'Chưa có tin phù hợp trong kho.'; return; }
    rows.forEach(function (m) {
      var card = doc.createElement('div'); card.className = 'card mb-2';
      var body = doc.createElement('div'); body.className = 'card-body p-2';
      /* URL nguồn do kho dữ liệu mang về -> qua cổng scheme của common.js. */
      var reUrl = guardHref(m.url);
      var a = doc.createElement('a'); a.href = reUrl || '#'; a.target = '_blank'; a.rel = 'noopener nofollow'; a.textContent = m.title || 'Tin rao';
      if (!reUrl) a.setAttribute('aria-disabled', 'true');
      body.appendChild(a);
      var meta = doc.createElement('div'); meta.className = 'small text-muted';
      meta.textContent = (m.price_text || 'Chưa rõ giá') + ' · ' + (m.area_text || 'Chưa rõ diện tích') + ' · ' + (m.province || 'Chưa rõ vị trí') + ' · Điểm ' + m.advisor_score;
      body.appendChild(meta);
      if ((m.risk_flags || []).length) { var risk = doc.createElement('div'); risk.className = 'small text-warning'; risk.textContent = 'Cần kiểm tra: ' + m.risk_flags.join(', '); body.appendChild(risk); }
      card.appendChild(body); box.appendChild(card);
    });
  }
  function advisorSearch() {
    /* Xếp hạng theo ngân sách cần cả kho; bản demo chỉ có vài chục tin đã vẽ, nên
       nói thẳng thay vì gọi API rồi báo "không tìm được". */
    if (demo() && !bridged()) {
      var box = doc.getElementById('re-advisor-results');
      if (box) box.textContent = 'Trên trang web này, việc xếp hạng theo ngân sách chỉ chạy trong ứng dụng. ' +
                                 'Hãy dùng bộ lọc ở mục Nguồn cung để xem tin đã có.';
      return;
    }
    var btn = doc.getElementById('re-advisor-search'); if (btn) btn.disabled = true;
    /* Lượt tìm + xếp hạng đi qua cả kho nên kéo dài: cùng một kiểu chờ AI như "Trợ giúp"
       (khoá trang + lớp phủ tiến trình, static/js/ai_wait.js) thay vì chỉ tắt nút. Lớp phủ
       gỡ ở CẢ hai đường then + catch nên khoá không bao giờ dính lại. */
    window.AIWait.show('Đang tìm và xếp hạng tin phù hợp với nhu cầu của bạn.');
    post(BASE + '/advisor/search', advisorPrefs()).then(function (r) {
      window.AIWait.hide();
      if (btn) btn.disabled = false;
      if (!r.data || !r.data.ok) { setStatus(r.data.message || 'Không tìm được tin phù hợp.', 'warning'); return; }
      showAdvisorRows(r.data.matches || []);
    }).catch(function () { window.AIWait.hide(); if (btn) btn.disabled = false; setStatus('Không tìm được tin phù hợp.', 'danger'); });
  }
  function appendChat(role, text) {
    var box = doc.getElementById('re-advisor-chat'); if (!box) return null;
    if (box.querySelector('.text-muted')) box.textContent = '';
    var item = doc.createElement('div'); item.className = 'mb-2';
    var label = doc.createElement('strong'); label.className = 'small'; label.textContent = role === 'user' ? 'Bạn' : 'Chuyên gia';
    item.appendChild(label); var p = doc.createElement('div'); p.className = 'border rounded p-2'; p.textContent = text; item.appendChild(p);
    box.appendChild(item); box.scrollTop = box.scrollHeight;
    return p;   // trả chỗ in chữ để lượt stream tô dần vào đúng bong bóng này
  }
  function advisorChat() {
    if (advisorBusy) return;
    var input = doc.getElementById('re-advisor-question');
    var question = input ? String(input.value || '').trim() : '';
    if (question.length < 10) { setStatus('Hãy nhập câu hỏi cụ thể hơn.', 'warning'); return; }
    /* Bản Pages không có Flask và cũng không có kho tin rao để chấm điểm: `/advisor/chat` ở đó
       chỉ trả 404. Nói hết TRƯỚC khi khoá trang — khoá rồi thì không ai mở khoá ra. */
    if (demo() && !bridged()) {
      appendChat('user', question);
      appendChat('assistant', window.AIWait ? window.AIWait.demoText()
        : 'Trang web này chỉ hiển thị giao diện; việc phân tích chạy trong ứng dụng.');
      return;
    }
    advisorBusy = true; appendChat('user', question);
    var bubble = appendChat('assistant', window.AIWait.PLACEHOLDER_TEXT);
    if (input) { input.value = ''; input.disabled = true; }
    var btn = doc.getElementById('re-advisor-send'); if (btn) btn.disabled = true;
    window.AIWait.show();          // lớp phủ chờ AI như "Trợ giúp" (static/js/ai_wait.js)
    function unlock() {
      advisorBusy = false; window.AIWait.hide();
      if (btn) btn.disabled = false;
      if (input) input.disabled = false;
    }
    /* Chữ của Chuyên gia hiện DẦN từng mẩu thay vì chờ hàng chục giây; khung cuối mới là bản
       server giữ lại nên tô lại từ `meta.answer` — dòng chữ chảy có thể bị cắt giữa câu. */
    window.AiStream.run({
      url: BASE + '/advisor/chat',
      /* `headers` là BẮT BUỘC: `ai_stream.js` chỉ GỘP header, còn `_guard()` của route đòi
         `X-CSRF-Token` — thiếu dòng này mọi câu hỏi chết ở 400. */
      headers: {'X-CSRF-Token': token()},
      body: {question: question, history: advisorHistory, preferences: advisorPrefs(), stream: 1},
      target: bubble,
      raw: true,            // tệp này ghi chữ động bằng textContent, không innerHTML
      wait: false,          // lớp phủ AIWait đang do trang này mở, client không đụng tới
      onDelta: function () { window.AIWait.hide(); },
      onDone: function (text, meta) {
        unlock();
        if (!meta || meta.ok === false) {
          var why = (meta && meta.message) || 'Chưa nhận được phân tích.';
          if (bubble) bubble.textContent = why;
          setStatus(why, 'warning');
          return;
        }
        var answer = meta.answer || text || '';
        if (bubble) bubble.textContent = answer;
        showAdvisorRows(meta.matches || []);
        advisorHistory.push({role: 'user', content: question});
        advisorHistory.push({role: 'assistant', content: answer});
        if (advisorHistory.length > 8) advisorHistory = advisorHistory.slice(-8);
      },
      onError: function (msg) {
        unlock();
        if (bubble) bubble.textContent = msg || 'Chưa nhận được phân tích.';
        setStatus(msg || 'Chưa nhận được phân tích.', 'danger');
      }
    });
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start);
  else start();
})(window);
