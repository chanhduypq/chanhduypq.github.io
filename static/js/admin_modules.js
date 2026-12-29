/* Trang Quản lý module: hộp "Gửi thông báo cập nhật" và hộp "Đóng gói". Đường nộp nằm ở `data-url` của hộp. */
(function() {
  var modal = document.getElementById('module-update-modal');
  if (!modal) return;
  var keyInput = document.getElementById('module-update-key');
  var nameInput = document.getElementById('module-update-name');
  var serialInput = document.getElementById('module-update-serial');
  var versionInput = document.getElementById('module-update-version');
  var changelogInput = document.getElementById('module-update-changelog');
  var sendBtn = document.getElementById('module-update-send');
  var errorBox = document.getElementById('module-update-error');
  var successBox = document.getElementById('module-update-success');

  // Khi modal mở, điền thông tin module từ nút đã click.
  modal.addEventListener('show.bs.modal', function(event) {
    var btn = event.relatedTarget;
    if (!btn) return;
    keyInput.value = btn.getAttribute('data-module-key') || '';
    nameInput.value = btn.getAttribute('data-module-label') || keyInput.value;
    serialInput.value = '';
    // Bản vừa đóng gói là thứ khách sẽ nhận, nên đề nghị đúng số đó thay vì để admin gõ lại.
    versionInput.value = btn.getAttribute('data-latest-package') || '';
    changelogInput.value = '';
    errorBox.hidden = true;
    successBox.hidden = true;
    sendBtn.disabled = false;
    sendBtn.textContent = 'Gửi thông báo';
  });

  sendBtn.addEventListener('click', function() {
    var serial = serialInput.value.trim();
    var version = versionInput.value.trim();
    if (!serial || !version) {
      errorBox.textContent = 'Vui lòng nhập số seri và phiên bản mới.';
      errorBox.hidden = false;
      return;
    }
    sendBtn.disabled = true;
    sendBtn.textContent = 'Đang gửi...';
    errorBox.hidden = true;
    successBox.hidden = true;

    var formData = new FormData();
    formData.append('module_key', keyInput.value);
    formData.append('serial', serial);
    formData.append('version', version);
    formData.append('changelog', changelogInput.value.trim());
    // CSRF token từ meta tag hoặc form ẩn trên trang.
    var csrf = document.querySelector('meta[name="csrf-token"]');
    if (csrf) formData.append('csrf_token', csrf.getAttribute('content'));

    fetch(modal.getAttribute('data-url'), {
      method: 'POST',
      body: formData,
      headers: {'Accept': 'application/json'}
    }).then(function(resp) { return resp.json(); }).then(function(data) {
      if (data.ok) {
        successBox.textContent = data.message || 'Đã gửi thông báo cập nhật.';
        successBox.hidden = false;
        sendBtn.textContent = 'Đã gửi';
      } else {
        errorBox.textContent = data.message || 'Không gửi được thông báo.';
        errorBox.hidden = false;
        sendBtn.disabled = false;
        sendBtn.textContent = 'Gửi thông báo';
      }
    }).catch(function() {
      errorBox.textContent = 'Lỗi kết nối, vui lòng thử lại.';
      errorBox.hidden = false;
      sendBtn.disabled = false;
      sendBtn.textContent = 'Gửi thông báo';
    });
  });
})();

(function() {
  var modal = document.getElementById('module-pack-modal');
  if (!modal) return;
  var keyInput = document.getElementById('module-pack-key');
  var nameInput = document.getElementById('module-pack-name');
  var versionInput = document.getElementById('module-pack-version');
  var modelsSelect = document.getElementById('module-pack-models');
  var seedCheck = document.getElementById('module-pack-seed');
  var runBtn = document.getElementById('module-pack-run');
  var errorBox = document.getElementById('module-pack-error');
  var successBox = document.getElementById('module-pack-success');

  modal.addEventListener('show.bs.modal', function(event) {
    var btn = event.relatedTarget;
    if (!btn) return;
    keyInput.value = btn.getAttribute('data-module-key') || '';
    nameInput.value = btn.getAttribute('data-module-label') || keyInput.value;
    versionInput.value = btn.getAttribute('data-module-version') || '';
    errorBox.hidden = true;
    successBox.hidden = true;
    runBtn.disabled = false;
    runBtn.textContent = 'Đóng gói';
  });

  function describeModels(models) {
    if (!models || !models.length) return 'Module không cần model AI.';
    return models.map(function(item) {
      if (item.bundled) return item.name + ': kèm trong gói (' + item.mb + ' MB)';
      return item.name + ': ' + item.reason;
    }).join(' · ');
  }

  function describeSeed(tables) {
    var keys = Object.keys(tables || {});
    if (!keys.length) return '';
    return ' · Dữ liệu kèm theo: ' + keys.map(function(name) {
      return name + ' (' + tables[name] + ' dòng)';
    }).join(', ');
  }

  runBtn.addEventListener('click', function() {
    var version = versionInput.value.trim();
    if (!/^\d+(\.\d+)*([-.+][\w.]+)?$/.test(version)) {
      errorBox.textContent = 'Phiên bản phải dạng số, ví dụ 1.2.0.';
      errorBox.hidden = false;
      return;
    }
    runBtn.disabled = true;
    runBtn.textContent = 'Đang đóng gói...';
    errorBox.hidden = true;
    successBox.hidden = true;

    var formData = new FormData();
    formData.append('module_key', keyInput.value);
    formData.append('version', version);
    formData.append('models', modelsSelect.value);
    formData.append('include_seed', seedCheck.checked ? '1' : '');
    var csrf = document.querySelector('meta[name="csrf-token"]');
    if (csrf) formData.append('csrf_token', csrf.getAttribute('content'));

    fetch(modal.getAttribute('data-url'), {
      method: 'POST',
      body: formData,
      headers: {'Accept': 'application/json'}
    }).then(function(resp) { return resp.json(); }).then(function(data) {
      if (data.ok) {
        successBox.textContent = (data.message || 'Đã đóng gói.')
          + ' · ' + describeModels(data.models) + describeSeed(data.seed_tables);
        successBox.hidden = false;
        runBtn.textContent = 'Đã đóng gói';
      } else {
        errorBox.textContent = data.message || 'Không đóng gói được.';
        errorBox.hidden = false;
        runBtn.disabled = false;
        runBtn.textContent = 'Đóng gói';
      }
    }).catch(function() {
      errorBox.textContent = 'Lỗi kết nối, vui lòng thử lại.';
      errorBox.hidden = false;
      runBtn.disabled = false;
      runBtn.textContent = 'Đóng gói';
    });
  });
})();
