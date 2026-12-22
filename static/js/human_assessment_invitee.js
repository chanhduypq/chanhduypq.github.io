/* Trang người được mời tự đánh giá. Mọi chữ vẽ bằng textContent. */
(function (window) {
  'use strict';

  var doc = window.document;
  var POLL_MS = 2500;
  var MAX_POLLS = 200;

  function byId(id) { return doc.getElementById(id); }

  function el(tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  var root = byId('hai-root');
  if (!root || root.getAttribute('data-wired')) return;
  root.setAttribute('data-wired', '1');
  var token = root.getAttribute('data-token') || '';
  if (!/^[0-9a-f]{32}$/.test(token)) return;
  var base = '/human-assessment/moi/' + token;

  function csrf() { return root.getAttribute('data-csrf-token') || ''; }

  function message(text, kind) {
    var msg = byId('hai-msg');
    if (!msg) return;
    msg.hidden = !text;
    msg.className = 'small mt-3 mb-0' + (text ? ' alert alert-' + (kind || 'info') + ' py-1 px-2' : '');
    msg.textContent = text || '';
  }

  function request(url, method, body) {
    var options = {method: method, credentials: 'same-origin',
                   headers: {'X-Requested-With': 'fetch', 'X-CSRF-Token': csrf()}};
    if (body !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    return window.fetch(url, options).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        return {status: response.status, data: data || {}};
      });
    });
  }

  function bar(score) {
    var outer = el('div', 'ha-bar');
    var inner = el('span');
    inner.style.width = Math.max(0, Math.min(100, Number(score) || 0)) + '%';
    outer.appendChild(inner);
    return outer;
  }

  function renderResult(invite) {
    var host = byId('hai-result');
    if (!host) return;
    while (host.firstChild) host.removeChild(host.firstChild);
    var q = invite.questionnaire;
    if (q && Array.isArray(q.aspects)) {
      host.appendChild(el('p', 'fw-semibold mb-1', 'Điểm chung: ' + q.overall + '/100'));
      q.aspects.forEach(function (row) {
        var line = el('div', 'small mb-2');
        line.appendChild(el('div', '', row.label + ': ' + row.score + '/100 · ' + row.level));
        line.appendChild(bar(row.score));
        host.appendChild(line);
      });
    }
    var a = invite.analysis;
    if (a && typeof a.summary === 'string') {
      host.appendChild(el('h3', 'h6 mt-3', 'Nhận xét từ bài viết của bạn'));
      host.appendChild(el('p', 'ha-content', a.summary));
      (a.strengths || []).forEach(function (row) {
        host.appendChild(el('div', 'small', 'Điểm mạnh: ' + row.title + ' — ' + row.detail));
      });
      (a.improvements || []).forEach(function (row) {
        host.appendChild(el('div', 'small', 'Nên cải thiện: ' + row.title + ' — ' + row.detail +
          (row.tip ? ' (Gợi ý: ' + row.tip + ')' : '')));
      });
    } else if (invite.analysis_pending) {
      host.appendChild(el('p', 'small text-muted', 'AI đang đọc bài viết của bạn, kết quả sẽ hiện tại đây…'));
    }
  }

  function show(status) {
    var form = byId('hai-form');
    var done = byId('hai-done');
    var gone = byId('hai-withdrawn');
    if (form) form.hidden = status !== 'pending';
    if (done) done.hidden = status !== 'done';
    if (gone) gone.hidden = status !== 'withdrawn';
  }

  function refresh(polls) {
    request(base + '/ket-qua', 'GET').then(function (res) {
      if (!res.data.ok || !res.data.invite) return;
      var invite = res.data.invite;
      show(invite.status);
      if (invite.status === 'done') renderResult(invite);
      if (invite.status === 'done' && invite.analysis_pending && (polls || 0) < MAX_POLLS) {
        window.setTimeout(function () { refresh((polls || 0) + 1); }, POLL_MS);
      }
    }).catch(function () { /* hiển thị lần sau */ });
  }

  doc.addEventListener('submit', function (event) {
    var form = event.target;
    if (!form || form.id !== 'hai-form') return;
    event.preventDefault();
    var answers = {};
    var missing = 0;
    Array.prototype.forEach.call(form.querySelectorAll('.hai-question'), function (node) {
      var qid = node.getAttribute('data-qid');
      var picked = node.querySelector('input[type="radio"]:checked');
      if (picked) answers[qid] = parseInt(picked.value, 10); else missing += 1;
    });
    if (missing) { message('Bạn còn ' + missing + ' câu chưa chọn mức.', 'warning'); return; }
    var consent = byId('hai-consent');
    if (!consent || !consent.checked) {
      message('Hãy đánh dấu ô đồng ý trước khi gửi.', 'warning');
      return;
    }
    var text = byId('hai-text');
    var submit = byId('hai-submit');
    if (submit) submit.disabled = true;
    message('Đang gửi…', 'info');
    request(base, 'POST', {answers: answers, consent: true,
                           text: text ? String(text.value || '') : ''}).then(function (res) {
      if (submit) submit.disabled = false;
      if (!res.data.ok) { message(res.data.message || 'Chưa gửi được.', 'danger'); return; }
      message(res.data.message || 'Đã gửi.', 'success');
      refresh(0);
    }).catch(function () {
      if (submit) submit.disabled = false;
      message('Không nối được tới máy chủ. Kiểm tra lại rồi thử lại.', 'danger');
    });
  });

  doc.addEventListener('click', function (event) {
    if (!event.target || event.target.id !== 'hai-withdraw') return;
    event.preventDefault();
    if (window.confirm && !window.confirm('Rút lại và xóa kết quả của bạn?')) return;
    request(base + '/rut-lai', 'POST', {}).then(function (res) {
      if (res.data.ok) { show('withdrawn'); message(res.data.message, 'info'); }
      else message(res.data.message || 'Chưa rút lại được.', 'danger');
    }).catch(function () { message('Không nối được tới máy chủ.', 'danger'); });
  });

  if (root.getAttribute('data-status') === 'done') refresh(0);
})(window);
