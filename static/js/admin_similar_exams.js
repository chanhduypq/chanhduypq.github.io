/* Trang "Sinh đề thi tương tự" (admin): chọn đề nguồn, theo dõi lượt sinh,
   duyệt từng câu của đề nháp rồi mới phát hành. */
(function (window) {
  'use strict';
  if (window.__similarExamWired) return;
  window.__similarExamWired = true;

  var POLL_MS = 2000, MAX_POLLS = 600, busy = false;
  var doc = window.document;
  var currentExamId = null;

  var FORMAT_LABELS = {
    trac_nghiem: 'Trắc nghiệm', dung_sai: 'Đúng/Sai', tra_loi_ngan: 'Trả lời ngắn',
    dien_so: 'Điền số', tu_luan: 'Tự luận'
  };

  function token() {
    var form = doc.getElementById('similar-exam-form');
    if (!form) return '';
    var n = form.querySelector('[name="csrf_token"]');
    return n ? n.value : (form.getAttribute('data-csrf-token') || '');
  }
  function post(url, body) {
    return window.fetch(url, {
      method: 'POST', credentials: 'same-origin',
      headers: {'Content-Type': 'application/json', 'X-Requested-With': 'fetch',
                'X-CSRF-Token': token()},
      body: JSON.stringify(body || {})
    }).then(function (r) { return r.json().then(function (d) { return {status: r.status, data: d}; }); });
  }
  function get(url) {
    return window.fetch(url, {credentials: 'same-origin', headers: {'X-Requested-With': 'fetch'}})
      .then(function (r) { return r.json(); });
  }
  function setStatus(text, kind) {
    var s = doc.getElementById('similar-exam-status');
    if (!s) return;
    s.hidden = false;
    s.className = 'mt-3 mb-2 alert alert-' + (kind || 'info');
    s.textContent = text;
  }
  function setProgress(pct) {
    var wrap = doc.getElementById('similar-exam-progress-wrap'),
        bar = doc.getElementById('similar-exam-progress');
    if (wrap) wrap.hidden = false;
    if (bar) bar.style.width = Math.max(0, Math.min(100, pct)) + '%';
  }
  function setBusy(state) {
    busy = state;
    var b = doc.getElementById('similar-exam-submit');
    if (b) { b.disabled = state; b.textContent = state ? 'Đang sinh đề…' : 'Sinh đề tương tự'; }
  }

  function renderReview(review) {
    var box = doc.getElementById('similar-exam-review');
    var title = doc.getElementById('similar-exam-review-title');
    var tbody = doc.querySelector('#similar-exam-table tbody');
    if (!box || !tbody) return;
    currentExamId = review.exam.id;
    box.hidden = false;
    if (title) title.textContent = review.exam.title || 'Đề nháp';
    while (tbody.firstChild) tbody.removeChild(tbody.firstChild);
    (review.items || []).forEach(function (row) {
      var tr = doc.createElement('tr');
      function cell(text) {
        var td = doc.createElement('td');
        td.textContent = text;
        tr.appendChild(td);
        return td;
      }
      cell(row.order + ' (Phần ' + row.part + ')');
      var promptCell = cell((row.prompt || '').replace(/<[^>]+>/g, ' ').slice(0, 160));
      promptCell.className = 'small';
      // Prompt là nội dung câu hỏi toán (chứa $...$, ∠, √) nên render đúng Luật hiển thị
      // toán học như trang làm bài; chỉ áp lên ô prompt, không đụng ô trạng thái/số thứ tự.
      if (window.renderPageMath) window.renderPageMath(promptCell);
      cell(FORMAT_LABELS[row.format] || row.format);
      cell(row.has_solution ? 'Đã có' : 'Chưa có');
      cell(row.has_answer ? 'Đã đối chiếu' : 'Chưa có');
      cell(row.visible ? 'Đã duyệt' : 'Chờ duyệt');
      var td = doc.createElement('td');
      if (!row.visible) {
        var b = doc.createElement('button');
        b.type = 'button';
        b.className = 'btn btn-outline-success btn-sm similar-exam-approve';
        b.textContent = 'Duyệt';
        b.setAttribute('data-question-id', row.question_id);
        td.appendChild(b);
      }
      tr.appendChild(td);
      tbody.appendChild(tr);
    });
    var publishBtn = doc.getElementById('similar-exam-publish');
    if (publishBtn) {
      publishBtn.disabled = !review.all_reviewed || !!review.exam.published;
      publishBtn.textContent = review.exam.published ? 'Đã phát hành' : 'Phát hành';
    }
  }

  function loadDraft(examId) {
    get('/admin_similar_exams/draft/' + encodeURIComponent(examId)).then(function (d) {
      if (d && d.ok && d.review) renderReview(d.review);
      else setStatus((d && d.message) || 'Không mở được đề nháp.', 'danger');
    }).catch(function () { setStatus('Không mở được đề nháp. Thử lại sau.', 'danger'); });
  }

  function poll(jobId, n) {
    if (n > MAX_POLLS) {
      setStatus('Lượt sinh đề lâu hơn dự kiến. Hãy tải lại trang để xem.', 'warning');
      setBusy(false);
      return;
    }
    get('/admin_similar_exams/job/' + encodeURIComponent(jobId)).then(function (d) {
      var j = (d && d.job) || {};
      setProgress(j.progress || 0);
      if (j.status === 'ready') {
        setStatus(j.message || 'Đã sinh đề nháp.', 'success');
        setProgress(100);
        setBusy(false);
        if (j.exam_id) loadDraft(j.exam_id);
        return;
      }
      if (j.status === 'error') {
        setStatus(j.message || 'Có lỗi xảy ra. Vui lòng thử lại sau.', 'danger');
        setBusy(false);
        return;
      }
      setStatus(j.message || 'Đang sinh đề…', 'info');
      window.setTimeout(function () { poll(jobId, n + 1); }, POLL_MS);
    }).catch(function () { window.setTimeout(function () { poll(jobId, n + 1); }, POLL_MS); });
  }

  function wire() {
    var form = doc.getElementById('similar-exam-form');
    if (form) {
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (busy) return;
        var sel = doc.getElementById('similar-exam-source');
        var sourceId = sel ? parseInt(sel.value, 10) : 0;
        if (!sourceId) { setStatus('Hãy chọn đề nguồn.', 'warning'); return; }
        setBusy(true);
        setStatus('Đang gửi yêu cầu sinh đề…', 'info');
        setProgress(0);
        post('/admin_similar_exams/generate',
             {source_exam_id: sourceId, request_key: 'exam-' + sourceId + '-' + Date.now()})
          .then(function (r) {
            if (r.data && r.data.ok && r.data.job) poll(r.data.job.id, 0);
            else {
              setStatus((r.data && r.data.message) || 'Chưa sinh được đề.', 'danger');
              setBusy(false);
            }
          }).catch(function () {
            setStatus('Không gửi được yêu cầu. Thử lại sau.', 'danger');
            setBusy(false);
          });
      });
    }
    doc.addEventListener('click', function (ev) {
      var target = ev.target;
      if (!target || !target.closest) return;
      var open = target.closest('.similar-exam-open');
      if (open) { loadDraft(open.getAttribute('data-exam-id')); return; }
      var approve = target.closest('.similar-exam-approve');
      if (approve) {
        post('/admin_similar_exams/approve',
             {question_id: parseInt(approve.getAttribute('data-question-id'), 10),
              exam_id: currentExamId})
          .then(function (r) {
            if (r.data && r.data.ok && r.data.review) renderReview(r.data.review);
            else setStatus((r.data && r.data.message) || 'Chưa duyệt được câu này.', 'danger');
          });
        return;
      }
      if (target.closest('#similar-exam-approve-all')) {
        if (!currentExamId) return;
        post('/admin_similar_exams/approve', {exam_id: currentExamId, all: true})
          .then(function (r) {
            if (r.data && r.data.ok && r.data.review) {
              renderReview(r.data.review);
              setStatus('Đã duyệt tất cả câu hỏi.', 'success');
            } else {
              setStatus((r.data && r.data.message) || 'Chưa duyệt được đề.', 'danger');
            }
          });
        return;
      }
      if (target.closest('#similar-exam-publish')) {
        if (!currentExamId) return;
        post('/admin_similar_exams/publish', {exam_id: currentExamId})
          .then(function (r) {
            if (r.data && r.data.ok) {
              setStatus('Đã phát hành đề. Học sinh có thể làm đề này ở trang Luyện thi.', 'success');
              loadDraft(currentExamId);
            } else if (r.status === 409) {
              setStatus((r.data && r.data.message) || 'Hãy duyệt tất cả câu hỏi trước khi phát hành.', 'warning');
            } else {
              setStatus((r.data && r.data.message) || 'Chưa phát hành được đề.', 'danger');
            }
          });
      }
    });
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', wire);
  else wire();
})(window);