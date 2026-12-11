/* Trang "Tiếp cận khách hàng" (công khai): CRM tiếp cận DỰA TRÊN ĐỒNG THUẬN.
   Chỉ soạn nháp + mở kênh chính thức để người dùng TỰ gửi từng người; người đã
   từ chối (opt_out) không bao giờ được soạn tin. Mọi nội dung động dựng bằng
   createElement/textContent, không innerHTML — tránh XSS từ dữ liệu JSON/AI. */
(function (window) {
  'use strict';
  if (window.__outreachWired) return;
  window.__outreachWired = true;

  /* common.js nap TRƯỚC mọi script module (base/head.html) và đưa hàm chung `safeHref`;
     nhánh dự phòng chỉ nhận http/https, dùng cho trường hợp tệp cache cũ chưa có hàm. */
  var guardHref = (typeof window !== 'undefined' && window.safeHref) || function (u) {
    return /^https?:\/\//i.test(String(u === null || u === undefined ? '' : u).trim())
      ? String(u).trim() : '';
  };
  var doc = window.document;
  var BASE = '/tiep-can-khach-hang';
  var CHANNEL_LABELS = {facebook: 'Facebook', zalo: 'Zalo', email: 'Email',
                        telegram: 'Telegram', whatsapp: 'WhatsApp'};
  var CONSENT_LABELS = {opt_in: 'Đã đồng ý', opt_out: 'Đã từ chối',
                        unknown: 'Chưa rõ'};
  var CONSENT_BADGE = {opt_in: 'bg-success', opt_out: 'bg-danger',
                       unknown: 'bg-secondary'};
  var lastMessagesUrl = BASE + '/messages';

  function token() {
    var n = doc.getElementById('outreach-csrf');
    if (n && n.value) return n.value;
    var form = doc.getElementById('outreach-form');
    return form ? (form.getAttribute('data-csrf-token') || '') : '';
  }
  function val(id) {
    var n = doc.getElementById(id);
    return n ? String(n.value || '').replace(/^\s+|\s+$/g, '') : '';
  }
  /* Bản demo (GitHub Pages) không có máy chủ, và danh bạ khách hàng là dữ liệu riêng
     tư của người dùng thứ ba nên tuyệt đối không xuất lên mạng: lệnh đọc trả danh sách
     rỗng để giữ form và các tab, lệnh ghi nói rõ không lưu được. */
  function demo() { return !!window.DEMO_TRACKING_URL; }
  function demoEmpty() {
    return {ok: true, demo_empty: true, contacts: [], segments: [],
            campaigns: [], messages: []};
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
    var s = doc.getElementById('outreach-status');
    if (!s) return;
    s.hidden = false;
    s.className = 'mt-3 mb-2 alert alert-' + (kind || 'info');
    s.textContent = text;
  }
  function clearStatus() {
    var s = doc.getElementById('outreach-status');
    if (s) { s.hidden = true; s.textContent = ''; }
  }
  function fail(r) {
    setStatus((r && r.data && r.data.message) || 'Có lỗi xảy ra. Vui lòng thử lại sau.',
              'danger');
  }
  function el(tag, className, text) {
    var n = doc.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }
  function btn(label, className, onClick) {
    var b = el('button', 'btn btn-sm ' + className, label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }
  function clearBox(id) {
    var box = doc.getElementById(id);
    if (box) while (box.firstChild) box.removeChild(box.firstChild);
    return box;
  }
  function emptyNote(box, text) {
    if (box) box.appendChild(el('p', 'text-muted small', text));
  }
  /* Chuyển sang đúng tab có dữ liệu mới, chỉ khi người dùng vừa bấm — không tự nhảy tab
     lúc tải trang. Môi trường không có Bootstrap thì bỏ qua, chữ vẫn hiển thị trong tab. */
  function revealTab(buttonId) {
    var button = doc.getElementById(buttonId);
    if (!button || !window.bootstrap || !window.bootstrap.Tab) return;
    try { new window.bootstrap.Tab(button).show(); } catch (e) { /* chưa có tab */ }
  }
  function copyText(text) {
    if (window.navigator.clipboard && window.navigator.clipboard.writeText) {
      return window.navigator.clipboard.writeText(text);
    }
    var ta = doc.createElement('textarea');
    ta.value = text;
    doc.body.appendChild(ta);
    ta.select();
    try { doc.execCommand('copy'); } catch (e) { /* trình duyệt cũ */ }
    doc.body.removeChild(ta);
    return window.Promise.resolve();
  }

  /* ------------------------------------------------------------ đồng thuận */
  /* Hai nút "Từ chối nhận tin" / "Cho phép nhận tin lại" cùng chọn một giá trị trong
     tập hữu hạn đã có sẵn (CONSENT_LABELS) → gom thành một ô chọn. Vẫn dùng đúng
     endpoint /contact/<id>/consent, không thêm dữ liệu hay đường dẫn mới. */
  function consentSelect(c) {
    var sel = el('select', 'form-select form-select-sm');
    sel.style.maxWidth = '260px';
    sel.setAttribute('aria-label', 'Trạng thái đồng ý nhận tin của ' + (c.name || 'liên hệ'));
    Object.keys(CONSENT_LABELS).forEach(function (key) {
      var opt = el('option', null, CONSENT_LABELS[key]);
      opt.value = key;
      if (key === (c.consent || 'unknown')) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.addEventListener('change', function () {
      var next = sel.value;
      post(BASE + '/contact/' + c.id + '/consent', {consent: next}).then(function (r) {
        if (r.data && r.data.ok) {
          setStatus(next === 'opt_out'
            ? 'Đã ghi nhận từ chối — sẽ không soạn tin cho người này.'
            : 'Đã cập nhật đồng thuận.', 'success');
          loadContacts();
        } else { sel.value = c.consent || 'unknown'; fail(r); }
      }).catch(function () { sel.value = c.consent || 'unknown'; fail(null); });
    });
    return sel;
  }

  /* ------------------------------------------------------------ danh bạ */
  function renderContacts(rows) {
    var box = clearBox('outreach-contacts');
    if (!box) return;
    if (!rows || !rows.length) { emptyNote(box, 'Chưa có liên hệ nào.'); return; }
    rows.forEach(function (c) {
      var card = el('div', 'border rounded p-2 mb-2');
      var head = el('div', 'd-flex flex-wrap align-items-center gap-2');
      head.appendChild(el('strong', null, c.name));
      head.appendChild(el('span', 'text-muted small',
        (CHANNEL_LABELS[c.channel] || c.channel) + ' · ' + c.handle));
      head.appendChild(el('span', 'badge ' + (CONSENT_BADGE[c.consent] || 'bg-secondary'),
        CONSENT_LABELS[c.consent] || c.consent));
      card.appendChild(head);
      if (c.product_interest) {
        card.appendChild(el('div', 'small text-muted', 'Nhu cầu: ' + c.product_interest));
      }
      var actions = el('div', 'mt-2 d-flex flex-wrap align-items-center gap-2');
      actions.appendChild(el('span', 'small text-muted', 'Đồng thuận nhận tin'));
      actions.appendChild(consentSelect(c));
      if (c.consent !== 'opt_out') {
        actions.appendChild(btn('Soạn tin', 'btn-outline-primary', function () {
          var product = val('outreach-campaign-product') || c.product_interest;
          if (!product) { setStatus('Hãy nhập sản phẩm/dịch vụ (ô ở mục Chiến dịch) trước khi soạn tin.', 'warning'); return; }
          /* Chờ AI soạn nháp dùng ĐÚNG kiểu chờ của "Trợ giúp": khoá trang + lớp phủ tiến
             trình (static/js/ai_wait.js). Dòng chữ "Đang soạn…" dưới nút nhường cho lớp phủ;
             #outreach-status vẫn dành cho lời báo thành công/thất bại. Bản demo không gọi
             được máy chủ nên khỏi vẽ lớp phủ, tránh khoá rồi mở trong một nhịp. */
          if (!demo()) window.AIWait.show('Đang soạn nháp cho một người.');
          post(BASE + '/draft', {contact_id: c.id, product: product})
            .then(function (r) {
              window.AIWait.hide();
              if (r.data && r.data.ok) {
                clearStatus();
                renderMessages([r.data.message]);
                revealTab('outreach-tab-messages');
              }
              else fail(r);
            }).catch(function () { window.AIWait.hide(); fail(null); });
        }));
      }
      actions.appendChild(btn('Xóa', 'btn-outline-secondary', function () {
        post(BASE + '/contact/' + c.id + '/delete', {})
          .then(function (r) {
            if (r.data && r.data.ok) loadContacts(); else fail(r);
          }).catch(function () { fail(null); });
      }));
      card.appendChild(actions);
      box.appendChild(card);
    });
  }
  function loadContacts() {
    get(BASE + '/contacts').then(function (d) {
      if (d && d.ok) renderContacts(d.contacts);
      else emptyNote(clearBox('outreach-contacts'), 'Không tải được danh bạ.');
    }).catch(function () {
      emptyNote(clearBox('outreach-contacts'), 'Không tải được danh bạ. Thử lại sau.');
    });
  }

  /* ------------------------------------------------------------ nhóm */
  function fillSegmentSelect(segments) {
    var sel = doc.getElementById('outreach-campaign-segment');
    if (!sel) return;
    while (sel.firstChild) sel.removeChild(sel.firstChild);
    var opt = el('option', null, '— Chưa chọn nhóm —');
    opt.value = '';
    sel.appendChild(opt);
    (segments || []).forEach(function (s) {
      var o = el('option', null, s.name);
      o.value = String(s.id);
      sel.appendChild(o);
    });
  }
  function renderSegments(rows) {
    var box = clearBox('outreach-segments');
    if (!box) return;
    fillSegmentSelect(rows);
    if (!rows || !rows.length) { emptyNote(box, 'Chưa có nhóm nào.'); return; }
    rows.forEach(function (s) {
      var card = el('div', 'border rounded p-2 mb-2 d-flex flex-wrap align-items-center gap-2');
      card.appendChild(el('strong', null, s.name));
      if (s.description) card.appendChild(el('span', 'text-muted small', s.description));
      card.appendChild(btn('Xem liên hệ', 'btn-outline-primary', function () {
        get(BASE + '/segment/' + s.id + '/contacts').then(function (d) {
          if (d && d.ok) { renderContacts(d.contacts); revealTab('outreach-tab-contacts'); }
          else fail({data: d});
        }).catch(function () { fail(null); });
      }));
      card.appendChild(btn('Xóa nhóm', 'btn-outline-secondary', function () {
        post(BASE + '/segment/' + s.id + '/delete', {})
          .then(function (r) {
            if (r.data && r.data.ok) loadSegments(); else fail(r);
          }).catch(function () { fail(null); });
      }));
      box.appendChild(card);
    });
  }
  function loadSegments() {
    get(BASE + '/segments').then(function (d) {
      if (d && d.ok) renderSegments(d.segments);
    }).catch(function () { /* giữ giao diện trống */ });
  }

  /* ------------------------------------------------------------ chiến dịch */
  function renderCampaigns(rows) {
    var box = clearBox('outreach-campaigns');
    if (!box) return;
    if (!rows || !rows.length) { emptyNote(box, 'Chưa có chiến dịch nào.'); return; }
    rows.forEach(function (c) {
      var card = el('div', 'border rounded p-2 mb-2');
      var head = el('div', 'd-flex flex-wrap align-items-center gap-2');
      head.appendChild(el('strong', null, c.name));
      head.appendChild(el('span', 'text-muted small', c.product));
      card.appendChild(head);
      var actions = el('div', 'mt-2 d-flex flex-wrap gap-2');
      actions.appendChild(btn('Soạn tin cho nhóm', 'btn-primary', function () {
        /* Cả nhóm chờ AI lâu hơn một người: vẫn đúng lớp phủ của "Trợ giúp", chữ trên lớp
           phủ nói tiếp việc đang chạy và nhắc hệ thống không tự gửi gì. */
        if (!demo()) window.AIWait.show('Đang soạn nháp cho từng người đã đồng ý. Không gửi tin nào.');
        post(BASE + '/campaign/' + c.id + '/prepare', {use_ai: true})
          .then(function (r) {
            window.AIWait.hide();
            if (r.data && r.data.ok) {
              clearStatus();
              lastMessagesUrl = BASE + '/campaign/' + c.id + '/messages';
              renderMessages(r.data.messages);
              revealTab('outreach-tab-messages');
            } else fail(r);
          }).catch(function () { window.AIWait.hide(); fail(null); });
      }));
      actions.appendChild(btn('Xem tin', 'btn-outline-primary', function () {
        lastMessagesUrl = BASE + '/campaign/' + c.id + '/messages';
        loadMessages();
        revealTab('outreach-tab-messages');
      }));
      actions.appendChild(btn('Xóa chiến dịch', 'btn-outline-secondary', function () {
        post(BASE + '/campaign/' + c.id + '/delete', {})
          .then(function (r) {
            if (r.data && r.data.ok) loadCampaigns(); else fail(r);
          }).catch(function () { fail(null); });
      }));
      card.appendChild(actions);
      box.appendChild(card);
    });
  }
  function loadCampaigns() {
    get(BASE + '/campaigns').then(function (d) {
      if (d && d.ok) renderCampaigns(d.campaigns);
    }).catch(function () { /* giữ giao diện trống */ });
  }

  /* ------------------------------------------------------------ tin nhắn */
  /* "Đã gửi" và "Bỏ qua" là hai cách chọn một trạng thái trong tập hữu hạn đã có
     (đúng hai endpoint /message/<id>/sent và /message/<id>/skipped) → một ô chọn. */
  function statusSelect(m) {
    var states = [{key: 'sent', label: 'Đã gửi'}, {key: 'skipped', label: 'Bỏ qua'}];
    var sel = el('select', 'form-select form-select-sm');
    sel.style.maxWidth = '220px';
    sel.setAttribute('aria-label', 'Đánh dấu trạng thái cho tin #' + m.id);
    var head = el('option', null, '— Đổi trạng thái —');
    head.value = '';
    sel.appendChild(head);
    states.forEach(function (s) {
      var opt = el('option', null, s.label);
      opt.value = s.key;
      sel.appendChild(opt);
    });
    sel.addEventListener('change', function () {
      var next = sel.value;
      if (!next) return;
      post(BASE + '/message/' + m.id + '/' + next, {}).then(function (r) {
        if (r.data && r.data.ok) { sel.value = ''; loadMessages(); } else { sel.value = ''; fail(r); }
      }).catch(function () { sel.value = ''; fail(null); });
    });
    return sel;
  }
  function renderMessages(rows) {
    var box = clearBox('outreach-messages');
    if (!box) return;
    if (!rows || !rows.length) { emptyNote(box, 'Chưa có tin soạn nào.'); return; }
    rows.forEach(function (m) {
      var card = el('div', 'border rounded p-2 mb-2');
      var head = el('div', 'd-flex flex-wrap align-items-center gap-2');
      head.appendChild(el('strong', null, 'Tin #' + m.id));
      head.appendChild(el('span', 'text-muted small',
        (CHANNEL_LABELS[m.channel] || m.channel) + ' · liên hệ #' + m.contact_id));
      head.appendChild(el('span', 'badge ' +
        (m.status === 'sent' ? 'bg-success' :
         m.status === 'skipped' ? 'bg-secondary' : 'bg-info'),
        m.status === 'sent' ? 'Đã gửi' : m.status === 'skipped' ? 'Bỏ qua' : 'Nháp'));
      card.appendChild(head);
      var body = el('div', 'border rounded p-2 mt-2');
      body.style.whiteSpace = 'pre-wrap';
      body.textContent = m.body || '';
      card.appendChild(body);
      var actions = el('div', 'mt-2 d-flex flex-wrap gap-2');
      actions.appendChild(btn('Mở kênh', 'btn-primary', function () {
        /* deep_link tới từ dữ liệu tin: scheme lạ (javascript:, data:) phải bị chặn
           trước khi window.open kịp chạy nó. */
        var channelUrl = guardHref(m.deep_link);
        if (channelUrl) window.open(channelUrl, '_blank', 'noopener');
      }));
      actions.appendChild(btn('Sao chép tin', 'btn-outline-primary', function () {
        copyText(m.body || '').then(function () {
          setStatus('Đã sao chép tin. Dán vào kênh chính thức rồi tự bấm gửi cho một người.', 'success');
        }).catch(function () {
          setStatus('Không sao chép được — hãy bôi đen và sao chép thủ công.', 'warning');
        });
      }));
      actions.appendChild(statusSelect(m));
      card.appendChild(actions);
      box.appendChild(card);
    });
  }
  function loadMessages() {
    get(lastMessagesUrl).then(function (d) {
      if (d && d.ok) renderMessages(d.messages);
    }).catch(function () { /* giữ giao diện trống */ });
  }

  /* ------------------------------------------------------------ nối nút */
  function on(id, handler) {
    var n = doc.getElementById(id);
    if (n) n.addEventListener('click', handler);
  }
  function wire() {
    var form = doc.getElementById('outreach-form');
    if (form) form.addEventListener('submit', function (ev) { ev.preventDefault(); });

    on('outreach-add-contact', function () {
      post(BASE + '/contact', {
        name: val('outreach-name'), channel: val('outreach-channel'),
        handle: val('outreach-handle'), product_interest: val('outreach-interest'),
        tags: val('outreach-tags'), consent: val('outreach-consent')
      }).then(function (r) {
        if (r.data && r.data.ok) { setStatus('Đã thêm liên hệ.', 'success'); loadContacts(); }
        else fail(r);
      }).catch(function () { fail(null); });
    });
    on('outreach-import-csv', function () {
      post(BASE + '/import_csv', {text: val('outreach-csv')})
        .then(function (r) {
          if (r.data && r.data.ok) {
            setStatus('Đã nhập ' + r.data.imported + ' liên hệ; bỏ qua ' +
                      r.data.skipped + ' dòng.', 'success');
            loadContacts();
          } else fail(r);
        }).catch(function () { fail(null); });
    });
    on('outreach-add-segment', function () {
      post(BASE + '/segment', {
        name: val('outreach-segment-name'), description: val('outreach-segment-desc'),
        criteria: {channel: val('outreach-seg-channel'),
                   product_interest: val('outreach-seg-interest')}
      }).then(function (r) {
        if (r.data && r.data.ok) { setStatus('Đã tạo nhóm.', 'success'); loadSegments(); }
        else fail(r);
      }).catch(function () { fail(null); });
    });
    on('outreach-add-campaign', function () {
      post(BASE + '/campaign', {
        name: val('outreach-campaign-name'), product: val('outreach-campaign-product'),
        segment_id: val('outreach-campaign-segment'),
        base_message: val('outreach-campaign-base')
      }).then(function (r) {
        if (r.data && r.data.ok) { setStatus('Đã tạo chiến dịch.', 'success'); loadCampaigns(); }
        else fail(r);
      }).catch(function () { fail(null); });
    });
    on('outreach-fb-import', function () {
      post(BASE + '/import/facebook_page', {
        page_id: val('outreach-fb-page'), page_access_token: val('outreach-fb-token')
      }).then(function (r) {
        if (r.data && r.data.ok) {
          setStatus('Đã nhập ' + r.data.imported + ' người đã nhắn tin cho Trang của bạn.', 'success');
          var t = doc.getElementById('outreach-fb-token');
          if (t) t.value = '';
          loadContacts();
        } else fail(r);
      }).catch(function () { fail(null); });
    });
    on('outreach-zalo-import', function () {
      post(BASE + '/import/zalo_oa', {oa_access_token: val('outreach-zalo-token')})
        .then(function (r) {
          if (r.data && r.data.ok) {
            setStatus('Đã nhập ' + r.data.imported + ' người theo dõi OA của bạn.', 'success');
            var t = doc.getElementById('outreach-zalo-token');
            if (t) t.value = '';
            loadContacts();
          } else fail(r);
        }).catch(function () { fail(null); });
    });

    if (demo()) {
      setStatus('Trang web này chỉ hiển thị giao diện; dữ liệu và việc lưu chạy trong ứng dụng.', 'info');
    }
    loadContacts();
    loadSegments();
    loadCampaigns();
    loadMessages();
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', wire);
  else wire();
})(window);