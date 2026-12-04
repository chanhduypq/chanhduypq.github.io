/* Trang "Soạn văn bản hành chính" (công khai): chọn mẫu -> dựng form trường,
   xem trước trong iframe cách ly, tải Word/PDF bằng fetch blob. Không innerHTML
   với chữ người dùng; HTML xem trước chỉ nhận từ máy chủ và nằm trong iframe sandbox. */
(function (window) {
  'use strict';
  if (window.__documentDraftWired) return;
  window.__documentDraftWired = true;

  var doc = window.document;
  var busy = false;
  var currentFields = [];
  var chatBusy = false;
  var chatHistory = [];

  function token() {
    var form = doc.getElementById('document-draft-form');
    if (!form) return '';
    var n = form.querySelector('[name="csrf_token"]');
    return n ? n.value : (form.getAttribute('data-csrf-token') || '');
  }
  function post(url, body) {
    return window.fetch(url, {
      method: 'POST', credentials: 'same-origin',
      headers: {'Content-Type': 'application/json', 'X-Requested-With': 'fetch',
                'X-AJAX': '1', 'X-CSRF-Token': token()},
      body: JSON.stringify(body || {})
    });
  }
  function setStatus(text, kind) {
    var s = doc.getElementById('document-draft-status');
    if (!s) return;
    s.hidden = false;
    s.className = 'mt-3 mb-2 alert alert-' + (kind || 'info');
    s.textContent = text;
  }
  function clearStatus() {
    var s = doc.getElementById('document-draft-status');
    if (s) { s.hidden = true; s.textContent = ''; }
  }
  function setBusy(state) {
    busy = state;
    ['document-draft-generate', 'document-draft-preview',
      'document-draft-docx', 'document-draft-pdf'].forEach(function (id) {
      var b = doc.getElementById(id);
      if (b) b.disabled = state;
    });
  }
  function selectedKey() {
    var sel = doc.getElementById('document-draft-template');
    return sel ? sel.value : '';
  }
  /* Trang chia mỗi vùng dữ liệu một tab (xem templates/document_draft.html). Sau khi máy
     chủ trả nội dung thì đưa người dùng tới đúng vùng, không bắt tự đi tìm. Nút tab dùng
     data-bs-toggle nên Bootstrap bắt được delegate trên document — click() là đủ. */
  function showTab(buttonId) {
    var b = doc.getElementById(buttonId);
    if (b && !b.classList.contains('active')) b.click();
  }

  function appendChat(role, text) {
    var box = doc.getElementById('document-draft-chat-messages');
    if (!box) return;
    if (box.querySelector('.text-muted')) box.textContent = '';
    var item = doc.createElement('div');
    item.className = 'mb-2 ' + (role === 'user' ? 'text-end' : '');
    var label = doc.createElement('strong');
    label.className = 'small';
    label.textContent = role === 'user' ? 'Bạn' : 'Trợ lý Soạn văn bản';
    var message = doc.createElement('div');
    message.className = 'border rounded p-2';
    message.textContent = text;
    item.appendChild(label); item.appendChild(message); box.appendChild(item);
    box.scrollTop = box.scrollHeight;
    return item;
  }

  function chat() {
    if (chatBusy) return;
    var input = doc.getElementById('document-draft-chat-question');
    var question = input ? String(input.value || '').trim() : '';
    if (!question) return;
    chatBusy = true;
    appendChat('user', question);
    /* Bóng nói chờ AI từng bị vẽ HAI lần (hai dòng appendChat giống nhau); nay một bóng
       nói + lớp phủ tiến trình window.AIWait như "Trợ giúp" (static/js/ai_wait.js). */
    appendChat('assistant', window.AIWait.PLACEHOLDER_TEXT);
    if (input) { input.value = ''; input.disabled = true; }
    var send = doc.getElementById('document-draft-chat-send');
    if (send) send.disabled = true;
    window.AIWait.show();
    post('/document_draft/chat', {key: selectedKey(), values: collectValues(),
      history: chatHistory.slice(-8), question: question})
      .then(function (r) { return r.json().then(function (d) { return {status: r.status, data: d}; }); })
      .then(function (r) {
        chatBusy = false; window.AIWait.hide(); if (send) send.disabled = false;
        if (input) input.disabled = false;
        if (r.data && r.data.ok) {
          appendChat('assistant', r.data.answer || 'Chưa có câu trả lời.');
          chatHistory.push({role: 'user', content: question});
          chatHistory.push({role: 'assistant', content: r.data.answer || ''});
        } else setStatus((r.data && r.data.message) || 'Chưa nhận được trả lời. Thử lại sau.', 'danger');
      })
      .catch(function () {
        chatBusy = false; window.AIWait.hide(); if (send) send.disabled = false;
        if (input) input.disabled = false;
        setStatus('Không gửi được câu hỏi. Thử lại sau.', 'danger');
      });
  }

  function buildFields(fields) {
    var box = doc.getElementById('document-draft-fields');
    if (!box) return;
    currentFields = fields || [];
    while (box.firstChild) box.removeChild(box.firstChild);
    var lastGroup = null;
    currentFields.forEach(function (field) {
      if (field.group && field.group !== lastGroup) {
        lastGroup = field.group;
        var h = doc.createElement('h2');
        h.className = 'h6 mt-3 mb-2';
        h.textContent = field.group;
        box.appendChild(h);
      }
      var wrap = doc.createElement('div');
      wrap.className = 'mb-2';
      var label = doc.createElement('label');
      label.className = 'form-label';
      label.setAttribute('for', 'document-draft-field-' + field.key);
      label.textContent = field.label + (field.required ? ' *' : '');
      wrap.appendChild(label);
      var input;
      if (field.type === 'select') {
        input = doc.createElement('select');
        input.className = 'form-select';
        (field.options || []).forEach(function (option) {
          var item = doc.createElement('option');
          item.value = option.value;
          item.textContent = option.label;
          input.appendChild(item);
        });
      } else if (field.type === 'textarea') {
        input = doc.createElement('textarea');
        input.className = 'form-control';
        input.rows = 4;
      } else {
        input = doc.createElement('input');
        input.className = 'form-control';
        input.type = field.type === 'date' ? 'date' : 'text';
      }
      input.id = 'document-draft-field-' + field.key;
      input.name = field.key;
      if (field.placeholder) input.placeholder = field.placeholder;
      if (field.required) input.required = true;
      wrap.appendChild(input);
      box.appendChild(wrap);
    });
  }

  function loadTemplate(key, reveal) {
    var frameWrap = doc.getElementById('document-draft-preview-wrap');
    var generateBtn = doc.getElementById('document-draft-generate');
    var references = doc.getElementById('document-draft-references');
    if (frameWrap) frameWrap.hidden = true;
    if (generateBtn) generateBtn.hidden = key !== 'van_ban_theo_yeu_cau';
    if (references) references.hidden = true;
    clearStatus();
    if (!key) { buildFields([]); return; }
    window.fetch('/document_draft/template/' + encodeURIComponent(key), {
      credentials: 'same-origin', headers: {'X-Requested-With': 'fetch', 'X-AJAX': '1'}
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (d && d.ok && d.template) {
        buildFields(d.template.fields);
        if (reveal) showTab('document-draft-tab-fields');
      } else setStatus((d && d.message) || 'Không mở được mẫu văn bản.', 'danger');
    }).catch(function () {
      setStatus('Không mở được mẫu văn bản. Thử lại sau.', 'danger');
    });
  }

  function collectValues() {
    var values = {};
    currentFields.forEach(function (field) {
      var input = doc.getElementById('document-draft-field-' + field.key);
      values[field.key] = input ? input.value : '';
    });
    return values;
  }
  function missingRequired() {
    var values = collectValues();
    for (var i = 0; i < currentFields.length; i++) {
      var field = currentFields[i];
      if (field.required && !String(values[field.key] || '').trim()) return field.label;
    }
    return null;
  }
  function guard() {
    if (busy) return false;
    if (!selectedKey()) { setStatus('Hãy chọn một mẫu văn bản.', 'warning'); return false; }
    var missing = missingRequired();
    if (missing) { setStatus('Thiếu trường bắt buộc: "' + missing + '".', 'warning'); return false; }
    return true;
  }

  function showReferences(items, warning) {
    var wrap = doc.getElementById('document-draft-references');
    var list = doc.getElementById('document-draft-reference-list');
    var note = doc.getElementById('document-draft-warning');
    if (!wrap || !list || !note) return;
    while (list.firstChild) list.removeChild(list.firstChild);
    (items || []).forEach(function (item) {
      var li = doc.createElement('li');
      var title = (item.ten || 'Văn bản chính thức') +
        (item.so_hieu ? ' — ' + item.so_hieu : '') +
        (item.nam_ban_hanh ? ' (' + item.nam_ban_hanh + ')' : '');
      if (/^https:\/\//i.test(item.nguon_url || '')) {
        var link = doc.createElement('a');
        link.href = item.nguon_url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = title;
        li.appendChild(link);
      } else {
        li.textContent = title;
      }
      list.appendChild(li);
    });
    if (!items || !items.length) {
      var empty = doc.createElement('li');
      empty.textContent = 'Chưa có nguồn phù hợp trong kho dữ liệu.';
      list.appendChild(empty);
    }
    note.textContent = warning || '';
    wrap.hidden = false;
  }

  function generateDraft() {
    if (!guard()) return;
    setBusy(true);
    setStatus('Đang tạo bản nháp bằng AI cục bộ…', 'info');
    post('/document_draft/generate', {
      key: selectedKey(), values: collectValues()
    }).then(function (r) {
      return r.json().then(function (d) { return {status: r.status, data: d}; });
    }).then(function (r) {
      setBusy(false);
      if (r.data && r.data.ok && r.data.draft) {
        var content = doc.getElementById('document-draft-field-noi_dung_ban_nhap');
        if (content) content.value = r.data.draft;
        showReferences(r.data.references, r.data.references_notice);
        var frameWrap = doc.getElementById('document-draft-preview-wrap');
        if (frameWrap) frameWrap.hidden = true;
        setStatus(r.data.warning || 'Đã tạo bản nháp. Hãy kiểm tra rồi xem trước hoặc tải tệp.',
          'success');
      } else {
        setStatus((r.data && r.data.message) || 'Chưa tạo được bản nháp. Thử lại sau.',
          r.status === 409 ? 'warning' : 'danger');
      }
    }).catch(function () {
      setBusy(false);
      setStatus('Không gửi được yêu cầu. Thử lại sau.', 'danger');
    });
  }

  function preview() {
    if (!guard()) return;
    setBusy(true);
    setStatus('Đang dựng bản xem trước…', 'info');
    post('/document_draft/preview', {key: selectedKey(), values: collectValues()})
      .then(function (r) { return r.json().then(function (d) { return {status: r.status, data: d}; }); })
      .then(function (r) {
        setBusy(false);
        if (r.data && r.data.ok && r.data.html) {
          var wrap = doc.getElementById('document-draft-preview-wrap');
          var frame = doc.getElementById('document-draft-preview-frame');
          if (frame) frame.srcdoc = r.data.html;
          if (wrap) wrap.hidden = false;
          setStatus('Đã dựng bản xem trước. Kiểm tra rồi tải Word hoặc PDF.', 'success');
        } else {
          setStatus((r.data && r.data.message) || 'Chưa dựng được bản xem trước.', 'danger');
        }
      }).catch(function () {
        setBusy(false);
        setStatus('Không gửi được yêu cầu. Thử lại sau.', 'danger');
      });
  }

  function downloadName(response, fallback) {
    var disposition = response.headers.get('Content-Disposition') || '';
    var matched = /filename\*?=(?:UTF-8''|")?([^";]+)"?/i.exec(disposition);
    if (matched && matched[1]) {
      try { return decodeURIComponent(matched[1]); } catch (e) { return matched[1]; }
    }
    return fallback;
  }

  function exportFile(format) {
    if (!guard()) return;
    setBusy(true);
    setStatus(format === 'pdf' ? 'Đang tạo tệp PDF…' : 'Đang tạo tệp Word…', 'info');
    post('/document_draft/export', {key: selectedKey(), values: collectValues(), format: format})
      .then(function (r) {
        if (!r.ok) {
          return r.json().then(function (d) {
            setBusy(false);
            setStatus((d && d.message) || 'Chưa tạo được tệp. Thử lại sau.', 'danger');
          }, function () {
            setBusy(false);
            setStatus('Chưa tạo được tệp. Thử lại sau.', 'danger');
          });
        }
        return r.blob().then(function (blob) {
          var url = window.URL.createObjectURL(blob);
          var a = doc.createElement('a');
          a.href = url;
          a.download = downloadName(r, format === 'pdf' ? 'van-ban.pdf' : 'van-ban.docx');
          doc.body.appendChild(a);
          a.click();
          doc.body.removeChild(a);
          window.setTimeout(function () { window.URL.revokeObjectURL(url); }, 1000);
          setBusy(false);
          setStatus('Đã tạo tệp. Kiểm tra thư mục tải về của trình duyệt.', 'success');
        });
      }).catch(function () {
        setBusy(false);
        setStatus('Không gửi được yêu cầu. Thử lại sau.', 'danger');
      });
  }

  function wire() {
    var sel = doc.getElementById('document-draft-template');
    if (sel) {
      sel.addEventListener('change', function () { loadTemplate(sel.value, true); });
      if (sel.value) loadTemplate(sel.value);
    }
    var previewBtn = doc.getElementById('document-draft-preview');
    if (previewBtn) previewBtn.addEventListener('click', preview);
    var generateBtn = doc.getElementById('document-draft-generate');
    if (generateBtn) generateBtn.addEventListener('click', generateDraft);
    var docxBtn = doc.getElementById('document-draft-docx');
    if (docxBtn) docxBtn.addEventListener('click', function () { exportFile('docx'); });
    var pdfBtn = doc.getElementById('document-draft-pdf');
    if (pdfBtn) pdfBtn.addEventListener('click', function () { exportFile('pdf'); });
    var form = doc.getElementById('document-draft-form');
    if (form) form.addEventListener('submit', function (ev) { ev.preventDefault(); preview(); });
    var chatSend = doc.getElementById('document-draft-chat-send');
    if (chatSend) chatSend.addEventListener('click', chat);
    var chatInput = doc.getElementById('document-draft-chat-question');
    if (chatInput) chatInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); chat(); }
    });
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', wire);
  else wire();
})(window);
