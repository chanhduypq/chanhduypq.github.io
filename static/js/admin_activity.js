/* ==========================================================================
   admin_activity.js — modal hoạt động, đồng bộ Drive và gán học sinh.

   Fragment HTML do server render và autoescape. JS chỉ parse/import node hoặc ghi
   textContent; tuyệt đối không chèn HTML thô từ dữ liệu máy khách trả về.
   ========================================================================== */
(function (global) {
  'use strict';

  var markers = Object.create(null);
  var syncMessages = Object.create(null);
  var currentModalUrl = '';
  var wired = false;

  function node(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function fragmentFromHtml(html) {
    var parsed = new global.DOMParser().parseFromString(String(html || ''), 'text/html');
    var fragment = document.createDocumentFragment();
    Array.prototype.forEach.call(parsed.body.childNodes, function (child) {
      fragment.appendChild(document.importNode(child, true));
    });
    return fragment;
  }

  function replaceFragment(host, html) {
    host.replaceChildren(fragmentFromHtml(html));
  }

  function modalError(host, message) {
    var wrap = node('div', 'modal-header');
    wrap.appendChild(node('h5', 'modal-title', 'Hoạt động người dùng'));
    var close = node('button', 'btn-close');
    close.type = 'button';
    close.setAttribute('data-bs-dismiss', 'modal');
    close.setAttribute('aria-label', 'Đóng');
    wrap.appendChild(close);
    var body = node('div', 'modal-body');
    body.appendChild(node('div', 'alert alert-danger mb-0', message));
    var footer = node('div', 'modal-footer');
    var done = node('button', 'btn btn-secondary btn-sm', 'Đóng');
    done.type = 'button';
    done.setAttribute('data-bs-dismiss', 'modal');
    footer.appendChild(done);
    host.replaceChildren(wrap, body, footer);
  }

  function loading(host) {
    var body = node('div', 'modal-body text-center py-4', 'Đang tải hoạt động…');
    host.replaceChildren(body);
  }

  function responseMessage(res) {
    return res.json().then(function (data) {
      return (data && (data.message || data.error)) || ('Server trả lỗi HTTP ' + res.status);
    }).catch(function () {
      return 'Server trả lỗi HTTP ' + res.status;
    });
  }

  function loadModal(url, body) {
    var host = document.getElementById('activity-modal-content');
    if (!host) return Promise.resolve(false);
    currentModalUrl = url;
    loading(host);
    var init = { credentials: 'same-origin', headers: { 'X-AJAX': '1' } };
    if (body) {
      init.method = 'POST';
      init.body = body;
    }
    return global.fetch(url, init).then(function (res) {
      if (!res.ok) return responseMessage(res).then(function (message) {
        modalError(host, message);
        return false;
      });
      var type = (res.headers.get('content-type') || '').toLowerCase();
      if (type.indexOf('application/json') >= 0) return responseMessage(res).then(function (message) {
        modalError(host, message);
        return false;
      });
      return res.text().then(function (html) {
        replaceFragment(host, html);
        return true;
      });
    }).catch(function () {
      modalError(host, 'Không kết nối được máy chủ. Thử lại sau.');
      return false;
    });
  }

  function openModal(link) {
    if (!global.bootstrap || !global.bootstrap.Modal) {
      global.location.href = link.href;
      return;
    }
    var modal = global.bootstrap.Modal.getOrCreateInstance(document.getElementById('activity-modal'));
    modal.show();
    loadModal(link.href);
  }

  function formPayload(form, submitter) {
    var data = new global.FormData(form);
    if (submitter && submitter.name) data.append(submitter.name, submitter.value);
    return data;
  }

  function refreshTable() {
    var current = document.getElementById('activity-table');
    if (!current || !global.fetch) return Promise.resolve(false);
    return global.fetch(global.location.href, {
      credentials: 'same-origin', headers: { 'X-AJAX': '1' }
    }).then(function (res) {
      if (!res.ok) return false;
      return res.json();
    }).then(function (data) {
      if (!data || !data.html) return false;
      var parsed = new global.DOMParser().parseFromString(String(data.html), 'text/html');
      var replacement = parsed.querySelector('#activity-table');
      if (!replacement) return false;
      var imported = document.importNode(replacement, true);
      Array.prototype.forEach.call(imported.querySelectorAll('form[data-activity-sync]'), function (form) {
        var serial = form.elements.serial.value;
        if (markers[serial]) form.elements.marker.value = markers[serial];
        if (syncMessages[serial]) {
          var status = form.querySelector('[data-activity-sync-status]');
          if (status) status.textContent = syncMessages[serial];
        }
      });
      current.replaceWith(imported);
      return true;
    }).catch(function () {
      return false;
    });
  }

  function syncForm(form) {
    var button = form.querySelector('button[type="submit"]');
    var status = form.querySelector('[data-activity-sync-status]');
    var serial = form.elements.serial.value;
    if (button) button.disabled = true;
    if (status) status.textContent = 'Đang lấy từ Drive…';
    return global.fetch(form.getAttribute('action'), {
      method: 'POST', credentials: 'same-origin', body: formPayload(form, button),
      headers: { 'X-AJAX': '1', 'X-CSRF-Token': form.elements.csrf_token.value }
    }).then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok || !data.ok) throw new Error(data.message || data.error || 'Không đồng bộ được.');
        if (data.next) markers[serial] = data.next;
        else delete markers[serial];
        var message = data.message || ('Đã nhập ' + (data.imported || 0) + ' batch.');
        if (data.errors && data.errors.length) {
          message += ' Có ' + data.errors.length + ' file lỗi: ' +
            (data.errors[0].message || data.errors[0].code);
        }
        // Dữ liệu đã nằm trong DB nên lượt sync vẫn "ok"; nếu không in lý do dọn tệp thì
        // admin chỉ thấy một con số và không biết phải deploy Apps Script.
        if (data.delete_errors && data.delete_errors.length) {
          message += ' ' + (data.delete_errors[0].message || 'Chưa dọn được File/Tập tin trên Drive.');
        }
        syncMessages[serial] = message;
        if (status) status.textContent = message;
        return refreshTable();
      });
    }).catch(function (err) {
      if (status) status.textContent = err.message || 'Không đồng bộ được.';
    }).then(function () {
      if (button) button.disabled = false;
    });
  }

  function assignForm(form, submitter) {
    var status = document.querySelector('#activity-modal [data-activity-status]');
    var button = submitter || form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    if (status) status.textContent = 'Đang lưu…';
    return global.fetch(form.getAttribute('action'), {
      method: 'POST', credentials: 'same-origin', body: formPayload(form, submitter),
      headers: { 'X-AJAX': '1', 'X-CSRF-Token': form.elements.csrf_token.value }
    }).then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok || !data.ok) throw new Error(data.message || data.error || 'Không lưu được.');
        if (status) status.textContent = data.detached ? 'Đã tách học sinh.' : 'Đã lưu gán học sinh.';
        return global.Promise.all([loadModal(currentModalUrl), refreshTable()]);
      });
    }).catch(function (err) {
      if (status) status.textContent = err.message || 'Không lưu được.';
    }).then(function () {
      if (button) button.disabled = false;
    });
  }

  function onClick(event) {
    var target = event.target;
    if (!target || !target.closest) return;
    var link = target.closest('[data-activity-serial]');
    if (link && !event.defaultPrevented) {
      event.preventDefault();
      openModal(link);
      return;
    }
    var pager = target.closest('[data-activity-page]');
    if (pager && !event.defaultPrevented) {
      event.preventDefault();
      loadModal(pager.href);
    }
  }

  function onSubmit(event) {
    var form = event.target;
    if (!form || !form.matches) return;
    if (form.matches('[data-activity-filter]')) {
      event.preventDefault();
      /* Luật 10-12: bộ lọc đi trong body của một lượt POST, không còn nộp bằng GET. Mã CSRF
         ở lại body — nó không bao giờ được xuất hiện trên địa chỉ. Tham số lọc vẫn được chép
         lên URL (chứ không chỉ dựa vào body) vì `currentModalUrl` và nút Quay lui cần đúng
         địa chỉ đã vẽ hộp modal. */
      var fd = new global.FormData(form);
      var params = new global.URLSearchParams(fd);
      params.delete('csrf_token');
      loadModal(form.action + (params.toString() ? '?' + params.toString() : ''), fd);
      return;
    }
    if (form.matches('[data-activity-sync]') && global.fetch) {
      event.preventDefault();
      syncForm(form);
      return;
    }
    if (form.matches('[data-activity-assign]') && global.fetch) {
      event.preventDefault();
      assignForm(form, event.submitter);
    }
  }

  function wire() {
    if (wired) return;
    wired = true;
    document.addEventListener('click', onClick);
    document.addEventListener('submit', onSubmit);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})(window);
