/* Modal thông tin khách hàng: dữ liệu máy do server autoescape, JS chỉ parse/import
   node hoặc ghi textContent/value. Listener uỷ quyền nên tải lại fragment không
   nhân đôi sự kiện. */
(function (global) {
  'use strict';

  // ajax.js chạy lại script trong fragment; chỉ một bộ listener được phép sống
  // trên document trong suốt phiên, kể cả khi quay lại trang nhiều lần.
  if (document.documentElement.dataset.activationCustomerWired === '1') return;
  document.documentElement.dataset.activationCustomerWired = '1';

  var currentTrigger = null;
  var loadSequence = 0;

  function text(node, value) {
    if (node) node.textContent = value === null || value === undefined ? '' : String(value);
  }

  function fragmentFromHtml(html) {
    var parsed = new global.DOMParser().parseFromString(String(html || ''), 'text/html');
    var fragment = document.createDocumentFragment();
    Array.prototype.forEach.call(parsed.body.childNodes, function (child) {
      fragment.appendChild(document.importNode(child, true));
    });
    return fragment;
  }

  function message(modal, value, kind) {
    var host = modal.querySelector('[data-activation-customer-message]');
    if (!host) return;
    text(host, value);
    host.hidden = !value;
    host.className = 'alert mb-3 alert-' + (kind || 'danger');
  }

  function clearMachine(modal) {
    var badge = modal.querySelector('[data-activation-customer-evidence]');
    var info = modal.querySelector('[data-activation-customer-machine-info]');
    if (badge) {
      badge.hidden = true;
      badge.textContent = '';
      badge.className = 'badge bg-secondary';
    }
    text(modal.querySelector('[data-activation-customer-machine-note]'), '');
    text(modal.querySelector('[data-activation-customer-feedback-time]'), '');
    if (info) info.replaceChildren();
  }

  function renderMachine(modal, machine) {
    var badge = modal.querySelector('[data-activation-customer-evidence]');
    var info = modal.querySelector('[data-activation-customer-machine-info]');
    if (!machine || typeof machine !== 'object') machine = {};
    if (badge) {
      badge.hidden = false;
      badge.textContent = machine.label || 'Bằng chứng máy';
      badge.className = machine.kind === 'current' ? 'badge bg-success' :
        (machine.kind === 'historical' ? 'badge bg-warning text-dark' : 'badge bg-secondary');
    }
    text(modal.querySelector('[data-activation-customer-machine-note]'), machine.note);
    text(modal.querySelector('[data-activation-customer-feedback-time]'),
      machine.feedback_at ? 'Góp ý được ghi lúc: ' + machine.feedback_at : '');
    if (info) info.replaceChildren(fragmentFromHtml(machine.html));
  }

  function render(modal, data) {
    var form = modal.querySelector('[data-activation-customer-form]');
    var customer = data.customer || {};
    var activation = data.activation || {};
    if (!form || !data.serial) throw new Error('Phản hồi thông tin khách hàng không đúng khuôn.');
    form.elements.serial.value = data.serial;
    form.elements.licensee.value = customer.licensee || '';
    form.elements.phone.value = customer.phone || '';
    form.elements.email.value = customer.email || '';
    form.elements.address.value = customer.address || '';
    text(modal.querySelector('[data-activation-customer-serial]'), data.serial);
    // `state` là định danh trong DB (bound/free/revoked/locked): chỉ hiển thị nhãn Việt
    // từ `state_label`, in non định danh ra là để lộ tiếng Anh giữa câu tiếng Việt.
    text(modal.querySelector('[data-activation-customer-state]'),
      activation.state_label || '—');
    text(modal.querySelector('[data-activation-customer-activated]'),
      activation.activated_at || '—');
    text(modal.querySelector('[data-activation-customer-seen]'),
      activation.last_seen_at || '—');
    renderMachine(modal, data.machine || {});
    var save = modal.querySelector('[data-activation-customer-save]');
    if (save) save.disabled = false;
  }

  function responseError(res) {
    return res.json().then(function (data) {
      return (data && (data.message || data.error)) || ('Server trả lỗi HTTP ' + res.status);
    }).catch(function () {
      return 'Server trả lỗi HTTP ' + res.status;
    });
  }

  function readJson(res) {
    return res.json().catch(function () {
      throw new Error('Server trả lỗi HTTP ' + res.status);
    }).then(function (data) {
      if (!res.ok || !data || data.ok !== true) {
        throw new Error((data && (data.message || data.error)) ||
          ('Server trả lỗi HTTP ' + res.status));
      }
      return data;
    });
  }

  function bindModal(modal) {
    if (modal.dataset.customerBound === '1') return;
    modal.dataset.customerBound = '1';
    modal.addEventListener('shown.bs.modal', function () {
      var target = modal.querySelector('[data-activation-customer-save]');
      if (target && target.disabled) {
        target = modal.querySelector('[data-activation-customer-close]');
      }
      if (target) target.focus();
    });
    modal.addEventListener('hidden.bs.modal', function () {
      if (currentTrigger && currentTrigger.isConnected) currentTrigger.focus();
      currentTrigger = null;
    });
  }

  function closeModal(modal) {
    if (!modal || !global.bootstrap || !global.bootstrap.Modal) return;
    var instance = global.bootstrap.Modal.getInstance(modal);
    if (instance) instance.hide();
  }

  function openModal(link) {
    var modal = document.getElementById('activation-customer-modal');
    if (!modal || !global.fetch || !global.bootstrap || !global.bootstrap.Modal) return false;
    currentTrigger = link;
    bindModal(modal);
    var form = modal.querySelector('[data-activation-customer-form]');
    if (form) {
      form.reset();
      form.elements.serial.value = link.getAttribute('data-activation-customer') || '';
    }
    var save = modal.querySelector('[data-activation-customer-save]');
    if (save) save.disabled = true;
    clearMachine(modal);
    text(modal.querySelector('[data-activation-customer-serial]'), '');
    text(modal.querySelector('[data-activation-customer-state]'), '');
    text(modal.querySelector('[data-activation-customer-activated]'), '');
    text(modal.querySelector('[data-activation-customer-seen]'), '');
    message(modal, 'Đang tải thông tin khách hàng…', 'info');
    global.bootstrap.Modal.getOrCreateInstance(modal).show();

    var sequence = ++loadSequence;
    global.fetch(link.href, {
      credentials: 'same-origin',
      headers: { 'X-AJAX': '1', 'Accept': 'application/json' }
    }).then(readJson).then(function (data) {
      if (sequence !== loadSequence) return;
      render(modal, data);
      message(modal, '', 'info');
    }).catch(function (err) {
      if (sequence !== loadSequence) return;
      message(modal, err.message || 'Không tải được thông tin khách hàng.', 'danger');
    });
    return true;
  }

  function updateLedgerName(customer) {
    if (!currentTrigger || !currentTrigger.isConnected) return;
    var row = currentTrigger.closest('tr');
    if (row && row.cells.length > 1) text(row.cells[1], customer.licensee || '—');
  }

  function saveCustomer(form) {
    var modal = document.getElementById('activation-customer-modal');
    var button = modal && modal.querySelector('[data-activation-customer-save]');
    if (!modal || !button || button.disabled) return;
    button.disabled = true;
    message(modal, 'Đang lưu…', 'info');
    var body = new global.FormData(form);
    var sequence = loadSequence;
    global.fetch(form.getAttribute('action'), {
      method: 'POST',
      credentials: 'same-origin',
      body: body,
      headers: {
        'X-AJAX': '1',
        'Accept': 'application/json',
        'X-CSRF-Token': form.elements.csrf_token.value
      }
    }).then(readJson).then(function (data) {
      if (sequence !== loadSequence) return;
      render(modal, data);
      updateLedgerName(data.customer || {});
      var pending = data.sync && data.sync.attempted && !data.sync.ok;
      message(modal, data.message || 'Đã lưu thông tin khách hàng.',
        pending ? 'warning' : 'success');
    }).catch(function (err) {
      if (sequence !== loadSequence) return;
      message(modal, err.message || 'Không lưu được thông tin khách hàng.', 'danger');
    }).then(function () {
      if (sequence === loadSequence) button.disabled = false;
    });
  }

  function focusable(modal) {
    return Array.prototype.filter.call(modal.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), ' +
      'select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
    ), function (el) {
      return el.offsetParent !== null;
    });
  }

  function onKeyDown(event) {
    var modal = document.getElementById('activation-customer-modal');
    if (!modal || !modal.classList.contains('show')) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal(modal);
      return;
    }
    if (event.key !== 'Tab') return;
    var items = focusable(modal);
    if (!items.length) return;
    var first = items[0];
    var last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function onClick(event) {
    var target = event.target;
    if (!target || !target.closest) return;
    var close = target.closest('[data-activation-customer-close]');
    if (close) {
      event.preventDefault();
      closeModal(document.getElementById('activation-customer-modal'));
      return;
    }
    var link = target.closest('[data-activation-customer]');
    if (link && !event.defaultPrevented && openModal(link)) event.preventDefault();
  }

  function onSubmit(event) {
    var form = event.target;
    if (form && form.matches && form.matches('[data-activation-customer-form]') && global.fetch) {
      event.preventDefault();
      saveCustomer(form);
    }
  }

  function wire() {
    document.addEventListener('click', onClick);
    document.addEventListener('submit', onSubmit);
    document.addEventListener('keydown', onKeyDown);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})(window);
