(function () {
  'use strict';

  function statusText(form, message, bad) {
    var node = form.querySelector('[data-study-editor-status]');
    if (!node) return;
    node.textContent = message || '';
    node.style.color = bad ? '#b91c1c' : '#166534';
  }

  function syncPlan(form) {
    var textarea = form.querySelector('[data-study-plan]');
    if (!textarea || textarea.dataset.planDirty === '1') return;
    var units = Array.prototype.map.call(form.querySelectorAll('[data-study-unit]'), function (card) {
      return {
        name: card.querySelector('[data-unit-field="name"]').value.trim(),
        summary: card.querySelector('[data-unit-field="summary"]').value.trim(),
        topic_ids: []
      };
    });
    form.querySelectorAll('[data-lesson-unit]').forEach(function (select) {
      var index = Number(select.value);
      if (select.value !== '' && units[index]) units[index].topic_ids.push(Number(select.dataset.topicId));
    });
    textarea.value = JSON.stringify({units: units}, null, 2);
  }

  document.querySelectorAll('form[data-study-ajax]').forEach(function (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (form.dataset.studyConfirm && !window.confirm(form.dataset.studyConfirm)) return;
      var submit = event.submitter;
      if (submit && submit.dataset.studySubmit) {
        var action = form.querySelector('[data-study-action]');
        if (action) action.value = submit.dataset.studySubmit;
      }
      syncPlan(form);
      var data = new FormData(form);
      data.set('format', 'json');
      statusText(form, 'Đang lưu…', false);
      form.querySelectorAll('button[type="submit"]').forEach(function (button) { button.disabled = true; });
      fetch(form.getAttribute('action'), {
        method: 'POST',
        body: data,
        headers: {'X-AJAX': '1', 'X-Requested-With': 'XMLHttpRequest'},
        credentials: 'same-origin'
      }).then(function (response) {
        return response.json().catch(function () { return {ok: false, error: 'Máy chủ trả về dữ liệu không hợp lệ.'}; });
      }).then(function (payload) {
        if (!responseOk(payload) || !payload.ok) {
          statusText(form, payload.error || payload.message || 'Không lưu được bản nháp.', true);
          return;
        }
        if (payload.redirect) window.location.assign(payload.redirect);
      }).catch(function () {
        statusText(form, 'Không kết nối được máy chủ. Hãy thử lại.', true);
      }).finally(function () {
        form.querySelectorAll('button[type="submit"]').forEach(function (button) { button.disabled = false; });
      });
    });
  });

  function responseOk(payload) {
    return payload && typeof payload === 'object';
  }

  document.querySelectorAll('[data-study-plan]').forEach(function (textarea) {
    textarea.addEventListener('input', function () { textarea.dataset.planDirty = '1'; });
  });
  document.querySelectorAll('[data-study-editor] [data-unit-field], [data-study-editor] [data-lesson-unit]').forEach(function (field) {
    field.addEventListener('input', function () {
      var textarea = field.closest('[data-study-editor]').querySelector('[data-study-plan]');
      if (textarea) textarea.dataset.planDirty = '0';
    });
    field.addEventListener('change', function () {
      var textarea = field.closest('[data-study-editor]').querySelector('[data-study-plan]');
      if (textarea) textarea.dataset.planDirty = '0';
    });
  });

  var panel = document.querySelector('[data-study-run-id][data-study-status="running"]');
  if (!panel) return;
  var runId = panel.dataset.studyRunId;
  var timer = window.setInterval(function () {
    fetch('/admin_study_units/status/' + encodeURIComponent(runId) + '?format=json', {
      credentials: 'same-origin', headers: {'X-Requested-With': 'XMLHttpRequest'}
    }).then(function (response) { return response.json(); }).then(function (payload) {
      if (!payload.ok || !payload.run) {
        window.clearInterval(timer);
        var note = panel.querySelector('[data-study-poll-status]');
        if (note) note.textContent = 'Không đọc được trạng thái lượt nhóm. Hãy tải lại trang.';
        return;
      }
      if (payload.run.status !== 'running') window.location.reload();
    }).catch(function () {});
  }, 2000);
})();
