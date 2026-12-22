/* Tab "Mời người khác" của trang Đánh giá con người: tạo link mời, xem trạng thái và kết quả
   người được mời đã ĐỒNG Ý gửi. Mọi chữ vẽ bằng textContent. */
(function (window) {
  'use strict';

  if (window.__haInvitesWired) return;
  window.__haInvitesWired = true;

  var doc = window.document;

  function byId(id) { return doc.getElementById(id); }

  function el(tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function csrf() {
    var root = byId('ha-root');
    return root ? root.getAttribute('data-csrf-token') || '' : '';
  }

  function demoText() {
    return window.AIWait && window.AIWait.demoText ? window.AIWait.demoText() : '';
  }

  function request(url, method, body) {
    if (demoText()) {
      return Promise.resolve({status: 200, data: {ok: false, message: demoText()}});
    }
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

  function message(text, kind) {
    var msg = byId('ha-invite-msg');
    if (!msg) return;
    msg.hidden = !text;
    msg.className = 'small mt-2 mb-2' + (text ? ' alert alert-' + (kind || 'info') + ' py-1 px-2' : '');
    msg.textContent = text || '';
  }

  function formatDate(seconds) {
    if (typeof seconds !== 'number') return '';
    try { return new Date(seconds * 1000).toLocaleString('vi-VN'); } catch (err) { return ''; }
  }

  function bar(score) {
    var outer = el('div', 'ha-bar');
    var inner = el('span');
    inner.style.width = Math.max(0, Math.min(100, Number(score) || 0)) + '%';
    outer.appendChild(inner);
    return outer;
  }

  function renderResult(host, invite) {
    var q = invite.questionnaire;
    if (q && Array.isArray(q.aspects)) {
      host.appendChild(el('div', 'small fw-semibold mt-2', 'Bảng tự trả lời — điểm chung ' + q.overall + '/100'));
      q.aspects.forEach(function (row) {
        var line = el('div', 'small mt-1');
        line.appendChild(el('div', '', row.label + ': ' + row.score + '/100 · ' + row.level));
        line.appendChild(bar(row.score));
        host.appendChild(line);
      });
    }
    var a = invite.analysis;
    if (a && typeof a.summary === 'string') {
      host.appendChild(el('div', 'small fw-semibold mt-3', 'Nhận xét từ bài viết họ tự gửi'));
      host.appendChild(el('p', 'small ha-content mb-1', a.summary));
      (a.strengths || []).forEach(function (row) {
        host.appendChild(el('div', 'small', 'Điểm mạnh: ' + row.title + ' — ' + row.detail));
      });
      (a.improvements || []).forEach(function (row) {
        host.appendChild(el('div', 'small', 'Nên cải thiện: ' + row.title + ' — ' + row.detail +
          (row.tip ? ' (Gợi ý: ' + row.tip + ')' : '')));
      });
    } else if (invite.analysis_pending) {
      host.appendChild(el('p', 'small text-muted mt-2 mb-0', 'AI đang đọc bài viết họ gửi…'));
    }
  }

  function copy(text, button) {
    function done(ok) {
      var old = button.textContent;
      button.textContent = ok ? 'Đã chép' : 'Không chép được — hãy chép tay';
      window.setTimeout(function () { button.textContent = old; }, 2000);
    }
    if (window.navigator && window.navigator.clipboard && window.navigator.clipboard.writeText) {
      window.navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
    } else {
      done(false);
    }
  }

  function render(invites) {
    var host = byId('ha-invite-list');
    var empty = byId('ha-invite-empty');
    if (!host) return;
    while (host.firstChild) host.removeChild(host.firstChild);
    invites = Array.isArray(invites) ? invites : [];
    if (empty) empty.hidden = invites.length > 0;
    invites.forEach(function (invite) {
      var card = el('div', 'border rounded p-2 mb-2');
      var head = el('div', 'd-flex flex-wrap align-items-center gap-2');
      head.appendChild(el('span', 'fw-semibold', invite.name));
      var kind = invite.status === 'done' ? 'success' : (invite.status === 'withdrawn' ? 'secondary' : 'warning');
      head.appendChild(el('span', 'badge bg-' + kind, invite.status_label || invite.status));
      head.appendChild(el('span', 'small text-muted', 'Tạo lúc ' + formatDate(invite.created)));
      card.appendChild(head);
      if (invite.note) card.appendChild(el('div', 'small text-muted', 'Lời nhắn: ' + invite.note));
      if (invite.status !== 'withdrawn' && typeof invite.link === 'string' && /^https?:\/\//.test(invite.link)) {
        var linkRow = el('div', 'input-group input-group-sm mt-2');
        var input = el('input', 'form-control');
        input.type = 'text';
        input.readOnly = true;
        input.value = invite.link;
        input.setAttribute('aria-label', 'Link mời ' + invite.name);
        var btn = el('button', 'btn btn-outline-primary', 'Chép link');
        btn.type = 'button';
        btn.addEventListener('click', function () { copy(invite.link, btn); });
        linkRow.appendChild(input);
        linkRow.appendChild(btn);
        card.appendChild(linkRow);
      }
      if (invite.status === 'done') renderResult(card, invite);
      var del = el('button', 'btn btn-link btn-sm text-danger px-0 mt-1', 'Xóa lời mời');
      del.type = 'button';
      del.addEventListener('click', function () {
        if (window.confirm && !window.confirm('Xóa lời mời của ' + invite.name + '? Kết quả (nếu có) cũng bị xóa.')) return;
        request('/human-assessment/invites/delete', 'POST', {token: invite.token}).then(function (res) {
          if (res.data.ok) { render(res.data.invites); message('Đã xóa lời mời.', 'info'); }
          else message(res.data.message || 'Chưa xóa được.', 'danger');
        }).catch(function () { message('Không nối được tới máy chủ.', 'danger'); });
      });
      card.appendChild(del);
      host.appendChild(card);
    });
  }

  function load() {
    if (!byId('ha-invite-list') || demoText()) return;
    request('/human-assessment/invites', 'GET').then(function (res) {
      if (res.data.ok) render(res.data.invites);
    }).catch(function () { /* tab vẫn dùng được */ });
  }

  doc.addEventListener('submit', function (event) {
    var form = event.target;
    if (!form || form.id !== 'ha-invite-form') return;
    event.preventDefault();
    var name = byId('ha-invite-name');
    var note = byId('ha-invite-note');
    var value = name ? String(name.value || '').trim() : '';
    if (!value) { message('Hãy nhập tên người bạn muốn mời.', 'warning'); return; }
    request('/human-assessment/invites', 'POST',
            {name: value, note: note ? String(note.value || '') : ''}).then(function (res) {
      if (res.data.ok) {
        if (name) name.value = '';
        if (note) note.value = '';
        message(res.data.message || 'Đã tạo link mời.', 'success');
        load();
      } else {
        message(res.data.message || 'Chưa tạo được link mời.', 'danger');
      }
    }).catch(function () { message('Không nối được tới máy chủ.', 'danger'); });
  });

  /* Mở tab thì làm mới danh sách để thấy ngay ai vừa trả lời. */
  doc.addEventListener('click', function (event) {
    if (event.target && event.target.id === 'ha-tab-invite') load();
  });

  load();
})(window);
