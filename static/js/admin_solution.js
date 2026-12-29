/* Nút "Giải thích lời giải lại" ở trang quản lý câu hỏi: mỗi lần bấm là AI tìm một
   cách giải khác với lời giải đang lưu trong question_solutions và ghi đè kết quả,
   nên không dùng cơ chế ẩn/hiện — luôn chạy lại stream. */
function aiRegenerate(btn, qid) {
  var box = document.getElementById('ai-' + qid);
  if (!box || btn.disabled) return;
  var label = '🔁 Giải thích lời giải lại';
  btn.disabled = true;
  btn.innerHTML = '⏳ Đang tìm cách giải khác…';
  delete box.dataset.loaded;
  box.innerHTML = '';
  startSSE('/ai/regenerate_stream?question_id=' + qid, box, btn, label, '');
}

/* -----------------------------------------------------------------------
   Sửa lời giải + lưu thuật toán bài học SGK (chỉ khi có quyền quản trị)
----------------------------------------------------------------------- */
var URL_SOLUTION_SAVE = '/ai/solution_save';
var URL_SOLUTION_PRIMARY = '/ai/solution_primary';
var URL_SOLUTION_METHOD_DELETE = '/ai/solution_method_delete';
var URL_TOPIC_ALGORITHMS = '/ai/topic_algorithms';
var URL_TOPIC_ALGORITHM_DELETE = '/ai/topic_algorithm_delete';
var URL_TOPIC_ALGORITHM_DIGEST = '/ai/topic_algorithm_digest';

var __seModal = null;
var __seEditor = null;
var __seCtx = null;         // {qid, meta, html}

function qidFromBox(box) {
  var m = /^ai-(\d+)$/.exec(box.id || '');
  return m ? parseInt(m[1], 10) : 0;
}

function insertSolutionEditButton(box, meta, streamedText) {
  if (!document.getElementById('modal-solution-edit')) return;   /* máy chủ chỉ in hộp sửa cho quản trị */
  /* Nút sửa lời giải chỉ có ở trang /admin_questions; mọi trang khác (kết quả làm bài,
     lịch sử, chi tiết bài nộp) không có phần tử đánh dấu nên không hiện nút. */
  if (!box.closest('[data-solution-edit-host]')) return;
  if (meta && meta.no_edit) return;   /* cách phụ: sửa là ghi đè lời giải chính */
  var qid = (meta && meta.question_id) || qidFromBox(box);
  if (!qid) return;
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn btn-outline-primary btn-sm mt-2';
  btn.textContent = '✏️ Sửa & lưu thuật toán';
  btn.addEventListener('click', function () { openSolutionEditor(qid, meta, streamedText); });
  box.appendChild(document.createElement('div'));
  box.appendChild(btn);
}

/* Loi giai luu dang HTML (do nguoi soa) thi giu nguyen; con lai chuyen text -> doan HTML */
function solutionToEditorHtml(meta, streamedText) {
  var sol = (meta && meta.solution) || {};
  if (sol.format === 'html' && sol.text) return sol.text;
  var src = (streamedText || sol.text || '').trim();
  if (!src) return '';
  return '<p>' + escHtml(src)
    .replace(/\n\n+/g, '</p><p>')
    .replace(/\n/g, '<br>') + '</p>';
}

function seEditorValue() {
  if (__seEditor) return __seEditor.getData();
  return (__seCtx && __seCtx.html) || '';
}

function seSetStatus(msg) {
  var el = document.getElementById('se-status');
  if (el) el.innerHTML = msg;   /* người gọi đã escHtml mọi chữ động */
}

function openSolutionEditor(qid, meta, streamedText) {
  var modalEl = document.getElementById('modal-solution-edit');
  if (!modalEl || !window.bootstrap || !bootstrap.Modal) return;
  __seCtx = { qid: qid, meta: meta || {}, html: solutionToEditorHtml(meta, streamedText) };
  if (!__seModal) __seModal = new bootstrap.Modal(modalEl);
  seSetStatus('');
  loadSeTopics();
  __seModal.show();
  ensureCKEditor().then(function () {
    if (__seEditor) { __seEditor.setData(__seCtx.html); return null; }
    return window.ClassicEditor.create(document.getElementById('se-editor-src'),
      { licenseKey: 'GPL', language: { ui: 'vi', content: 'vi' } })
      .then(function (editor) { __seEditor = editor; editor.setData(__seCtx.html); });
  }).catch(function (err) {
    if (window.console) console.warn('CKEditor khong san sang:', err);
    seSetStatus('⚠️ Trình soạn thảo không tải được — lưu nguyên văn lời giải đang hiển thị.');
  });
}

function loadSeTopics() {
  if (!__seCtx) return;
  fetch(URL_TOPIC_ALGORITHMS + '?question_id=' + __seCtx.qid, { credentials: 'same-origin' })
    .then(function (r) { return r.json(); })
    .then(function (d) { renderSeTopics(d && d.ok ? (d.topics || []) : []); })
    .catch(function () { renderSeTopics([]); });
}

function renderSeTopics(topics) {
  var sel = document.getElementById('se-topic');
  var exist = document.getElementById('se-existing');
  var dig = document.getElementById('se-digest');
  if (sel) {
    sel.innerHTML = '';
    topics.forEach(function (t) {
      var o = document.createElement('option');
      o.value = t.topic_id;
      o.textContent = t.topic_name + ' (' + (t.algorithm_count || 0) + ' thuật toán)';
      sel.appendChild(o);
    });
    sel.onchange = function () { renderSeTopicsBody(topics); };
  }
  renderSeTopicsBody(topics);
}

function renderSeTopicsBody(topics) {
  var sel = document.getElementById('se-topic');
  var tid = sel ? parseInt(sel.value || '0', 10) : 0;
  var cur = null;
  (topics || []).forEach(function (t) { if (String(t.topic_id) === String(tid)) cur = t; });
  var exist = document.getElementById('se-existing');
  var dig = document.getElementById('se-digest');
  if (exist) {
    if (!cur || !(cur.algorithms || []).length) {
      exist.innerHTML = '<em>Bài học SGK này chưa có thuật toán nào.</em>';
    } else {
      exist.innerHTML = '<strong>Thuật toán của bài học SGK</strong>' + cur.algorithms.map(function (a) {
        return '<div class="border-top pt-1 mt-1">' + escHtml(a.title)
          + ' <span class="text-muted small">#' + escHtml(String(a.id)) + '</span>'
          + ' <a href="#" class="se-alg-del small ms-2" data-id="' + escHtml(String(a.id)) + '">xóa</a>'
          + '<div class="text-muted" style="font-size:.75rem">'
          + escHtml((a.steps_text || '').slice(0, 200)) + '</div></div>';
      }).join('');
      Array.prototype.forEach.call(exist.querySelectorAll('.se-alg-del'), function (link) {
        link.addEventListener('click', function (e) {
          e.preventDefault();
          deleteSeAlgorithm(parseInt(link.getAttribute('data-id'), 10));
        });
      });
    }
  }
  if (dig) {
    if (!cur) {
      dig.innerHTML = '';
    } else if (cur.digest_ready) {
      dig.innerHTML = '<strong>Quy trình chuẩn của bài học SGK</strong><div class="text-muted" style="font-size:.78rem">'
        + escHtml(cur.digest) + '</div>';
    } else {
      dig.innerHTML = '<em>Chưa có quy trình chuẩn (cần từ 2 thuật toán). Bấm "Gom thành quy trình chuẩn" '
        + 'khi bài học SGK đã đủ.</em>';
    }
  }
}

function deleteSeAlgorithm(id) {
  if (!id) return;
  postSeJson(URL_TOPIC_ALGORITHM_DELETE, { id: id }).then(function (d) {
    if (d && d.ok) loadSeTopics();
    else seSetStatus('❌ ' + escHtml((d && d.error) || 'Không xóa được'));
  });
}

/* Lưu lời giải của câu hỏi, đặt lời giải chính, xóa cách giải là hành động trên câu hỏi
   ở trang "Quản lý câu hỏi" nên phải có loading như mọi trang khác. Bộ bọc sống ở
   ajax.js (AJAX.busyFetch); thiếu nó (trang mở một mình) thì rơi về fetch cũ. */
/* Token cho cổng CSRF của các route ghi /ai/solution_* và /ai/topic_algorithm_*: ô ẩn
   #se-csrf nằm cạnh modal sửa lời giải (chrome_quan_tri.html). Đọc chậm lúc gửi chứ không
   bắt lúc nạp script — trang được AJAX thay nội dung thì ô ẩn đã đổi giá trị. */
function seCsrf() {
  var el = document.getElementById('se-csrf');
  return el && el.value ? el.value : '';
}

function postSeJson(url, payload) {
  var send = (window.AJAX && window.AJAX.busyFetch) || fetch;
  return send(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': seCsrf() },
    credentials: 'same-origin',
    body: JSON.stringify(payload)
  }).then(function (r) { return r.json(); }).catch(function (e) { return { ok: false, error: String(e) }; });
}

function saveSolutionEdit() {
  if (!__seCtx) return;
  var btn = document.getElementById('se-save');
  if (btn) btn.disabled = true;
  seSetStatus('⏳ Đang lưu…');
  var sel = document.getElementById('se-topic');
  var titleEl = document.getElementById('se-title');
  var chk = document.getElementById('se-save-alg');
  postSeJson(URL_SOLUTION_SAVE, {
    question_id: __seCtx.qid,
    solution: seEditorValue(),
    save_algorithm: chk ? chk.checked : false,
    topic_id: sel ? parseInt(sel.value || '0', 10) : 0,
    title: titleEl ? String(titleEl.value || '').trim() : ''
  }).then(function (d) {
    if (btn) btn.disabled = false;
    if (!d || !d.ok) { seSetStatus('❌ ' + escHtml((d && d.error) || 'Lỗi khi lưu')); return; }
    seSetStatus('✅ Đã lưu lời giải.' + (d.algorithm ? ' Thuật toán: <strong>'
      + escHtml(d.algorithm.title) + '</strong>' : ''));
    applySavedSolution(d);
    loadSeTopics();
  });
}

function applySavedSolution(d) {
  var box = document.getElementById('ai-' + d.question_id);
  if (!box || !d.solution_html) return;
  var meta = { question_id: d.question_id, locked: true, algorithms: [],
               solution: { format: 'html', text: d.solution_html } };
  box.innerHTML = '<p>' + d.solution_html + '</p>';
  showAlgoNote(box, meta);
  insertSolutionEditButton(box, meta, '');
  if (window.renderPageMath) window.renderPageMath(box);
}

function rebuildSeDigest() {
  var sel = document.getElementById('se-topic');
  var tid = sel ? parseInt(sel.value || '0', 10) : 0;
  if (!tid) { seSetStatus('❌ Chưa chọn bài học SGK'); return; }
  var btn = document.getElementById('se-digest-btn');
  if (btn) btn.disabled = true;
  seSetStatus('⏳ AI đang gom các thuật toán thành một quy trình (vài chục giây)…');
  postSeJson(URL_TOPIC_ALGORITHM_DIGEST, { topic_id: tid }).then(function (d) {
    if (btn) btn.disabled = false;
    if (!d || !d.ok) {
      seSetStatus('❌ ' + escHtml((d && d.error) || 'Không gom được — cần từ 2 thuật toán và Ollama đang chạy.'));
      return;
    }
    seSetStatus('✅ Đã tạo quy trình chuẩn.');
    loadSeTopics();
  });
}

// Register while parsing the head, before core scans stored solutions.
window.registerSolutionDecorator(insertSolutionEditButton);

document.addEventListener('DOMContentLoaded', function () {
  var saveBtn = document.getElementById('se-save');
  if (saveBtn) saveBtn.addEventListener('click', saveSolutionEdit);
  var digBtn = document.getElementById('se-digest-btn');
  if (digBtn) digBtn.addEventListener('click', rebuildSeDigest);
});
