/* Trang "Soạn văn bản hành chính" (công khai): chọn mẫu -> dựng form trường,
   xem trước trong iframe cách ly, tải Word/PDF bằng fetch blob. Không innerHTML
   với chữ người dùng; HTML xem trước chỉ nhận từ máy chủ và nằm trong iframe sandbox. */
(function (window) {
  'use strict';

  var doc = window.document;
  var busy = false;
  var currentFields = [];
  var chatBusy = false;
  var chatHistory = [];
  var reloaded = {};   // đã thử tải lại mẫu lần nào chưa (chống vòng lặp tải lại)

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
  /* Bản demo (GitHub Pages) không có máy chủ của hệ thống: tải mẫu, soạn nháp, xem
     trước, xuất tệp và trao đổi đều chết giữa chừng rồi báo "Không gửi được yêu cầu".
     Có cờ DEMO_AI_MESSAGE (tools/deploy_github_pages.py châm vào từng trang) thì nói
     ngay lý do. Ứng dụng thật không có cờ này nên mọi thứ y hệt như trước. */
  function demoAiText() {
    // Có cầu nối ứng dụng (static/js/app_bridge.js, 23-12): soạn, xem trước, xuất tệp chạy trên máy.
    if ((window.AppBridge && window.AppBridge.on())) return '';
    return window.AIWait ? window.AIWait.demoText() : '';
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

  function appendChat(role, text) {
    var box = doc.getElementById('document-draft-chat-messages');
    if (!box) return null;
    if (box.querySelector('.text-muted')) box.textContent = '';
    var item = doc.createElement('div');
    item.className = 'mb-2 ' + (role === 'user' ? 'text-end' : '');
    var label = doc.createElement('strong');
    label.className = 'small';
    label.textContent = role === 'user' ? 'Bạn' : 'Trợ lý Soạn văn bản';
    var message = doc.createElement('div');
    message.className = 'border rounded p-2 document-draft-chat-text';
    message.textContent = text;
    item.appendChild(label); item.appendChild(message); box.appendChild(item);
    box.scrollTop = box.scrollHeight;
    // Trả đúng ô chữ (không phải khối ngoài) để luồng AI vẽ dần vào bóng nói đang chờ.
    return message;
  }

  function chat() {
    if (chatBusy) return;
    var input = doc.getElementById('document-draft-chat-question');
    var question = input ? String(input.value || '').trim() : '';
    if (!question) return;
    var demoText = demoAiText();
    chatBusy = true;
    appendChat('user', question);
    /* Bóng nói chờ AI từng bị vẽ HAI lần (hai dòng appendChat giống nhau); nay một bóng
       nói + lớp phủ tiến trình window.AIWait như "Trợ giúp" (static/js/ai_wait.js). */
    var target = appendChat('assistant', window.AIWait.PLACEHOLDER_TEXT);
    if (input) { input.value = ''; input.disabled = true; }
    var send = doc.getElementById('document-draft-chat-send');
    if (send) send.disabled = true;
    window.AIWait.show();
    var body = {key: selectedKey(), values: collectValues(),
      history: chatHistory.slice(-8), question: question, stream: 1};
    var messages = null;

    function finish() {
      chatBusy = false;
      window.AIWait.hide();
      if (send) send.disabled = false;
      if (input) input.disabled = false;
    }
    function paint(text) {
      if (target) target.textContent = text;
      var box = doc.getElementById('document-draft-chat-messages');
      if (box) box.scrollTop = box.scrollHeight;
    }
    function refuse(text) {
      finish();
      paint(text);
    }
    function run() {
      /* MỘT mạch cho hai đường: có `messages` thì client tự đi cầu nối Pages, không có thì
         POST SSE tới Flask (`services/ai_stream.py`) — chữ hiện dần thay vì chờ hết. */
      window.AiStream.run({
        url: '/document_draft/chat',
        /* CSRF: `ai_stream.js` chỉ GỘP header nó đặt với header ở đây, còn route chặn thiếu
           token bằng 400 — quên một dòng là mọi câu hỏi chết mà test JS không thấy. */
        headers: {'X-CSRF-Token': token()},
        body: body,
        messages: messages,
        target: target,
        raw: true,          // trang cấm innerHTML với chữ động: vẽ textContent
        wait: false,        // lớp phủ AIWait đang do bóng nói này mở, client không đụng tới
        onDelta: function (full) {
          window.AIWait.hide();   // lớp phủ khoá trang: không gỡ thì chẳng thấy máy đang viết
          paint(full);
        },
        onDone: function (text, meta) {
          finish();
          var data = meta || {};
          if (data.ok === false) {
            /* Trả lời hỏng thì đừng để bóng nói treo câu "đang suy nghĩ": in thẳng lời báo lỗi. */
            paint(data.message || 'Chưa nhận được trả lời. Thử lại sau.');
            setStatus(data.message || 'Chưa nhận được trả lời. Thử lại sau.', 'danger');
            return;
          }
          /* Cầu nối Pages kết thúc bằng khung `done` RỖNG (`ai_stream.js` đặt `meta = {}`), không có
             `ok`/`answer` như route Flask — lấy `text` của luồng, nếu không thì câu trả lời vừa hiện
             từng chữ bị đè mất. Route thật vẫn ưu tiên `answer` vì chữ ấy máy chủ đã chuẩn hoá. */
          var answer = data.answer || text || 'Chưa có câu trả lời.';
          paint(answer);
          chatHistory.push({role: 'user', content: question});
          chatHistory.push({role: 'assistant', content: answer});
        },
        onError: function (msg) {
          var why = msg || 'Không gửi được câu hỏi. Thử lại sau.';
          refuse(why);
          setStatus(why, 'danger');
        }
      });
    }

    /* Trang Pages không có Flask: `/chat` không tồn tại, còn cầu nối AI thì nói chuyện tự do
       được — lời dẫn `document_draft_chat` lấy từ ai-prompts.json để web và ứng dụng chung khuôn.
     Không cầu nối / thiếu lời dẫn thì nói hết bằng chữ demo, CHẶN TRƯỚC lời gọi. */
    if (demoText) {
      if (!window.AiStream || !window.AiStream.bridgeReady()) {
        refuse(demoText);
        return;
      }
      window.AiStream.systemPrompt('document_draft_chat', function (sys) {
        if (!sys) {
          refuse(demoText);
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
  }

  function buildFields(fields) {
    var box = doc.getElementById('document-draft-fields');
    // Không có ô dựng thì coi như chưa có trường nào: `guard()` chặn lại thay vì để POST
    // rỗng đi tới máy chủ (máy chủ báo "Thiếu trường bắt buộc" trên màn hình không có ô nào).
    currentFields = box ? (fields || []) : [];
    if (!box) return;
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
      var input;      // thẻ mang `id` + `name` — thứ `collectValues()` và máy chủ đọc
      var control;    // thẻ gắn vào khối trường (trùng `input`, trừ khuôn ngày)
      if (field.type === 'select') {
        input = doc.createElement('select');
        input.className = 'form-select';
        (field.options || []).forEach(function (option) {
          var item = doc.createElement('option');
          item.value = option.value;
          item.textContent = option.label;
          input.appendChild(item);
        });
        control = input;
      } else if (field.type === 'textarea') {
        input = doc.createElement('textarea');
        input.className = 'form-control';
        input.rows = 4;
        control = input;
      } else if (field.type === 'date') {
        /* KHÔNG để trình duyệt tự vẽ ô ngày: Chromium xếp thứ tự nhập theo NGÔN NGỮ TRÌNH
           DUYỆT chứ không theo trang (đo thật 08-12, `static/js/date_vn.js`), nên người Việt
           thấy "08/12/2026" đọc là 8/12 — sai ngay trên văn bản hành chính. Đây là đúng khuôn
           dd/mm/yyyy mà `investment.html` và `admin_activity.html` dùng: ô nhìn là văn bản,
           nút 📅 mở lịch native của ô ISO. Ô ISO giữ `id` + `name` nên chữ gửi lên máy chủ
           vẫn là YYYY-MM-DD (`_format_ngay` không đổi), còn `date_vn.js` tự quét lấy khuôn
           nhờ MutationObserver — trang dựng form bằng JS không phải gọi hộ.
           `required` KHÔNG đặt lên ô ISO: trình duyệt sẽ chặn nộp trên một ô đang ẩn
           (`opacity-0`), người dùng không thấy lời báo ở đâu; `missingRequired()` đã chặn
           bằng chữ Việt và `fieldsReady()` vẫn tìm ô theo đúng `id` này. */
        control = doc.createElement('span');
        control.className = 'input-group position-relative';
        control.setAttribute('data-date-vi', '');
        var view = doc.createElement('input');
        view.type = 'text';
        view.className = 'form-control';
        view.placeholder = 'dd/mm/yyyy';
        view.autocomplete = 'off';
        view.setAttribute('data-date-view', '');
        var opener = doc.createElement('button');
        opener.type = 'button';
        opener.className = 'btn btn-outline-secondary';
        opener.textContent = '📅';
        opener.title = 'Chọn ngày';
        opener.setAttribute('aria-label', 'Chọn ngày');
        opener.setAttribute('data-date-open', '');
        input = doc.createElement('input');
        input.type = 'date';
        input.className = 'form-control position-absolute opacity-0 border-0';
        input.tabIndex = -1;
        input.setAttribute('data-date-iso', '');
        control.appendChild(view);
        control.appendChild(opener);
        control.appendChild(input);
      } else {
        input = doc.createElement('input');
        input.className = 'form-control';
        input.type = 'text';
        control = input;
      }
      input.id = 'document-draft-field-' + field.key;
      input.name = field.key;
      if (field.placeholder && field.type !== 'date') input.placeholder = field.placeholder;
      if (field.required && field.type !== 'date') input.required = true;
      wrap.appendChild(control);
      box.appendChild(wrap);
    });
  }

  /* Danh sách trường của mỗi mẫu là CHỮ TĨNH trong `document_draft_service`, không phụ thuộc
     AI, nên bản xuất demo nhúng thẳng vào trang (`DEMO_DRAFT_TEMPLATES`, do
     tools/export_static_site.py châm vào). Chọn mẫu vì thế vẫn hiện đủ ô nhập như ứng dụng
     thật; ứng dụng thật không có biến này nên luôn rơi về lời gọi `/document_draft/template/`. */
  function demoFields(key) {
    var map = window.DEMO_DRAFT_TEMPLATES;
    var item = map ? map[key] : null;
    return item && item.fields ? item.fields : null;
  }

  function loadTemplate(key) {
    var frameWrap = doc.getElementById('document-draft-preview-wrap');
    var generateBtn = doc.getElementById('document-draft-generate');
    var references = doc.getElementById('document-draft-references');
    if (frameWrap) frameWrap.hidden = true;
    if (generateBtn) generateBtn.hidden = key !== 'van_ban_theo_yeu_cau';
    if (references) references.hidden = true;
    clearStatus();
    if (!key) { buildFields([]); return; }
    var staticFields = demoFields(key);
    if (staticFields) { buildFields(staticFields); return; }
    var demoText = demoAiText();
    if (demoText) {
      buildFields([]);
      setStatus(demoText, 'info');
      return;
    }
    window.fetch('/document_draft/template/' + encodeURIComponent(key), {
      credentials: 'same-origin', headers: {'X-Requested-With': 'fetch', 'X-AJAX': '1'}
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (d && d.ok && d.template) {
        buildFields(d.template.fields);
        delete reloaded[key];   // tải được rồi: cho phép thử lại một lần nếu DOM mất ô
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
  /* Ô không còn trong DOM = mảnh HTML khác vừa xoá vùng trường: lúc đó mọi giá trị đều rỗng
     và máy chủ sẽ báo "thiếu trường bắt buộc" dù người dùng chẳng thấy ô nào. */
  function fieldsReady() {
    return currentFields.length > 0 && currentFields.every(function (field) {
      return !!doc.getElementById('document-draft-field-' + field.key);
    });
  }

  /* Chặn ngay trên máy người dùng, trước khi gửi: form trường chưa dựng (lượt tải mẫu lỗi,
     hoặc DOM vừa bị mảnh HTML khác thay) thì POST rỗng vẫn bị máy chủ từ chối bằng chữ
     "Thiếu trường bắt buộc" — khó hiểu vì trên màn hình chẳng có ô nào. Lần đầu thì thử tải
     lại mẫu, lần sau thì bảo người dùng chọn lại. */
  function guard() {
    if (busy) return false;
    var key = selectedKey();
    if (!key) { setStatus('Hãy chọn một mẫu văn bản.', 'warning'); return false; }
    if (!fieldsReady()) {
      if (reloaded[key]) {
        setStatus('Chưa tải được các trường của mẫu. Hãy chọn lại mẫu văn bản rồi thử lại.',
          'danger');
      } else {
        reloaded[key] = 1;
        loadTemplate(key);
        setStatus('Đang tải các trường của mẫu, vui lòng bấm lại sau giây lát…', 'info');
      }
      return false;
    }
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

  /* Chỉ việc chờ máy AI trả lời mới dùng lớp phủ chung: /document_draft/generate gọi
     `generate_ai_draft` → máy AI cục bộ, còn /preview và /export chỉ dựng HTML/in tệp
     bằng trình duyệt trên máy chủ nên giữ nguyên chữ trạng thái riêng của chúng. */
  function generateDraft() {
    var demoText = demoAiText();
    /* Trang Pages không có Flask mà `/generate` cần ô trường đã dựng + nguồn pháp luật trong kho,
       nên cầu nối AI không làm thay được: chặn TRƯỚC khi gọi, đừng để bóng chờ treo giữa trang. */
    if (demoText) { setStatus(demoText, 'info'); return; }
    if (!guard()) return;
    setBusy(true);
    window.AIWait.show();
    var content = doc.getElementById('document-draft-field-noi_dung_ban_nhap');
    if (content) content.value = '';
    window.AiStream.run({
      url: '/document_draft/generate',
      /* CSRF: `ai_stream.js` chỉ GỘP header nó đặt với header module truyền vào. */
      headers: {'X-CSRF-Token': token()},
      body: {key: selectedKey(), values: collectValues(), stream: 1},
      /* `target` để trống CÓ Ý: ô nhận chữ là <textarea>, mà client chỉ viết được textContent —
         chữ giữa dòng vẽ qua `onDelta` bằng `.value` để người dùng sửa được ngay khi máy đang viết. */
      target: null,
      raw: true,
      wait: false,        // lớp phủ AIWait đang do trang này mở
      onDelta: function (full) {
        window.AIWait.hide();   // lớp phủ khoá trang: không gỡ thì chỉ thấy màn chờ, không thấy chữ
        if (content) content.value = full;
      },
      onDone: function (text, result) {
        setBusy(false); window.AIWait.hide();
        var data = result || {};
        if (data.ok && data.draft) {
          if (content) content.value = data.draft;   // bản cuối đã vào trần độ dài của server
          showReferences(data.references, data.references_notice);
          var frameWrap = doc.getElementById('document-draft-preview-wrap');
          if (frameWrap) frameWrap.hidden = true;
          setStatus(data.warning || 'Đã tạo bản nháp. Hãy kiểm tra rồi xem trước hoặc tải File/Tập tin.',
            'success');
        } else {
          setStatus(data.message || 'Chưa tạo được bản nháp. Thử lại sau.',
            data.error === 'references_not_found' ? 'warning' : 'danger');
        }
      },
      onError: function (msg) {
        setBusy(false); window.AIWait.hide();
        setStatus(msg || 'Không gửi được yêu cầu. Thử lại sau.', 'danger');
      }
    });
  }

  function preview() {
    var demoText = demoAiText();
    if (demoText) { setStatus(demoText, 'info'); return; }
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
    var demoText = demoAiText();
    if (demoText) { setStatus(demoText, 'info'); return; }
    if (!guard()) return;
    setBusy(true);
    setStatus(format === 'pdf' ? 'Đang tạo File/Tập tin PDF…' : 'Đang tạo File/Tập tin Word…', 'info');
    post('/document_draft/export', {key: selectedKey(), values: collectValues(), format: format})
      .then(function (r) {
        if (!r.ok) {
          return r.json().then(function (d) {
            setBusy(false);
            setStatus((d && d.message) || 'Chưa tạo được File/Tập tin. Thử lại sau.', 'danger');
          }, function () {
            setBusy(false);
            setStatus('Chưa tạo được File/Tập tin. Thử lại sau.', 'danger');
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
          setStatus('Đã tạo File/Tập tin. Kiểm tra thư mục tải về của trình duyệt.', 'success');
        });
      }).catch(function () {
        setBusy(false);
        setStatus('Không gửi được yêu cầu. Thử lại sau.', 'danger');
      });
  }

  /* Mỗi phần tử chỉ gắn một lần (`data-draft-bound`): mảnh HTML nạp lại thì ô mới chưa có dấu
     nên được gắn tiếp, còn thẻ script chạy lại trên DOM cũ không tạo bộ xử lý thứ hai. */
  function bind(el, type, handler) {
    if (!el) return;
    var mark = 'data-draft-bound-' + type;
    if (el.getAttribute(mark)) return;
    el.setAttribute(mark, '1');
    el.addEventListener(type, handler);
  }

  function wire() {
    var sel = doc.getElementById('document-draft-template');
    if (sel && !sel.getAttribute('data-draft-bound-change')) {
      sel.setAttribute('data-draft-bound-change', '1');
      sel.addEventListener('change', function () { loadTemplate(sel.value); });
      var box = doc.getElementById('document-draft-fields');
      if (sel.value && !(box && box.firstChild)) loadTemplate(sel.value);
    }
    bind(doc.getElementById('document-draft-preview'), 'click', preview);
    bind(doc.getElementById('document-draft-generate'), 'click', generateDraft);
    bind(doc.getElementById('document-draft-docx'), 'click', function () { exportFile('docx'); });
    bind(doc.getElementById('document-draft-pdf'), 'click', function () { exportFile('pdf'); });
    var form = doc.getElementById('document-draft-form');
    bind(form, 'submit', function (ev) { ev.preventDefault(); preview(); });
    var chatSend = doc.getElementById('document-draft-chat-send');
    bind(chatSend, 'click', chat);
    var chatInput = doc.getElementById('document-draft-chat-question');
    bind(chatInput, 'keydown', function (ev) {
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); chat(); }
    });
  }
  /* Trang chạy trong ứng dụng một mảnh: thẻ script có thể được thực thi lại sau mỗi lần nạp.
     Dùng lại chính bộ nối của lượt đầu để state (danh sách trường, lịch sử chat) không bị
     tách đôi — hai closure cùng gắn xử lý thì một cú bấm gửi đi hai yêu cầu. */
  if (window.__documentDraftWire) window.__documentDraftWire();
  else {
    window.__documentDraftWire = wire;
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', wire);
    else wire();
  }
})(window);
