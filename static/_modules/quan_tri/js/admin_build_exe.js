(function () {
  var form = document.getElementById('build-exe-form');
  if (!form || form.dataset.buildReady === '1') return;
  form.dataset.buildReady = '1';

  var choose = document.getElementById('build-choose-folder');
  var output = document.getElementById('build-output');
  var browseMessage = document.getElementById('build-browse-message');
  var autostart = form.dataset.autostart === '1';
  if (choose && output) {
    function chooseFolder() {
      if (choose.disabled) return;
      var buildAfterChoose = autostart;
      autostart = false;
      choose.disabled = true;
      browseMessage.textContent = 'Đang mở hộp thoại trên máy chủ...';
      var body = new FormData();
      body.append('csrf_token', form.dataset.csrf);
      body.append('action', 'choose-directory');
      body.append('format', 'json');
      fetch(form.dataset.chooseUrl, {
        method: 'POST', body: body, headers: {'X-CSRF-Token': form.dataset.csrf}
      }).then(function (response) {
        return response.json().catch(function () {
          throw new Error('Máy chủ không trả về được đường dẫn.');
        });
      }).then(function (data) {
        if (!data.ok) throw new Error(data.message || 'Chưa chọn được thư mục.');
        if (data.path) {
          output.value = data.path;
          browseMessage.textContent = buildAfterChoose
            ? 'Đã chọn thư mục. Đang bắt đầu build...' : 'Đã chọn thư mục.';
          if (buildAfterChoose) form.requestSubmit();
        } else {
          browseMessage.textContent = 'Đã hủy chọn thư mục.';
        }
      }).catch(function (error) {
        browseMessage.textContent = error.message;
      }).finally(function () {
        choose.disabled = false;
      });
    }
    choose.addEventListener('click', chooseFolder);
    if (autostart) chooseFolder();
  }

  var submit = document.getElementById('build-submit');
  if (submit) {
    form.addEventListener('submit', function () {
      submit.disabled = true;
      submit.textContent = 'Đang bắt đầu build...';
    });
  }

  var message = document.getElementById('build-job-message');
  if (!message) return;
  var statusUrl = message.dataset.statusUrl;
  var download = document.getElementById('build-download');
  var log = document.getElementById('build-log');
  var timer = null;

  function stop() {
    if (timer) window.clearInterval(timer);
    timer = null;
  }

  function render(job) {
    if (!job) return;
    message.dataset.status = job.status;
    message.textContent = job.message || '';
    message.className = 'alert ' + (job.status === 'done' ? 'alert-success'
      : job.status === 'error' ? 'alert-danger' : 'alert-info');
    if (log) log.textContent = job.log || '';
    if (download && job.status === 'done') download.classList.remove('d-none');
    if (job.status === 'done' || job.status === 'error') stop();
  }

  function poll() {
    fetch(statusUrl + '?format=json', {headers: {'Accept': 'application/json'}})
      .then(function (response) {
        return response.json().catch(function () { throw new Error('Không đọc được trạng thái build.'); });
      }).then(function (data) {
        if (!data.ok) throw new Error(data.message || 'Không đọc được trạng thái build.');
        render(data.job);
      }).catch(function (error) {
        stop();
        message.className = 'alert alert-danger';
        message.textContent = error.message;
      });
  }

  if (message.dataset.status === 'queued' || message.dataset.status === 'running') {
    poll();
    timer = window.setInterval(poll, 1500);
  }
})();
