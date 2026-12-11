/* Trang Livestream (#48): quản lý đích RTMP, bắt đầu/dừng phát, theo dõi trạng thái. */
(function (window) {
  'use strict';
  if (window.__liveWired) return;
  window.__liveWired = true;
  /* common.js nap TRƯỚC mọi script module (base/head.html) và đưa hàm chung `safeHref`;
     nhánh dự phòng chỉ nhận http/https, dùng cho trường hợp tệp cache cũ chưa có hàm. */
  var guardHref = (typeof window !== 'undefined' && window.safeHref) || function (u) {
    return /^https?:\/\//i.test(String(u === null || u === undefined ? '' : u).trim())
      ? String(u).trim() : '';
  };
  var doc = window.document, POLL_MS = 2500, polling = null, sessionActive = false;
  var platformLabels = {youtube: 'YouTube', facebook: 'Facebook', tiktok: 'TikTok', custom: 'Khác'};

  function token() {
    var f = doc.getElementById('live-add-form');
    if (!f) return '';
    var n = f.querySelector('[name="csrf_token"]');
    return n ? n.value : (f.getAttribute('data-csrf-token') || '');
  }
  /* Bản demo (GitHub Pages) không có máy chủ để phát: gọi thật chỉ tổ báo lỗi. Giữ
     nguyên giao diện, lệnh đọc trả phiên trống, lệnh ghi nói rõ không chạy được. */
  function demo() { return !!window.DEMO_TRACKING_URL; }
  function demoEmpty() { return {ok: true, demo_empty: true, session: null}; }
  function demoRefused() {
    return {status: 200, data: {ok: false, error: 'demo_static',
      message: 'Trang web này chỉ hiển thị giao diện; việc phát trực tiếp chạy trong ứng dụng.'}};
  }
  function post(url, body) {
    if (demo()) return Promise.resolve(demoRefused());
    var multipart = body instanceof window.FormData;
    var headers = {'X-Requested-With': 'fetch', 'X-CSRF-Token': token()};
    if (!multipart) headers['Content-Type'] = 'application/json';
    return window.fetch(url, {
      method: 'POST', credentials: 'same-origin',
      headers: headers,
      body: multipart ? body : JSON.stringify(body || {})
    }).then(function (r) { return r.json().then(function (d) { return {status: r.status, data: d}; }); });
  }
  function get(url) {
    if (demo()) return Promise.resolve(demoEmpty());
    return window.fetch(url, {credentials: 'same-origin', headers: {'X-Requested-With': 'fetch'}})
      .then(function (r) { return r.json(); });
  }
  function setStatus(text, kind) {
    var s = doc.getElementById('live-status');
    if (!s) return;
    s.hidden = false; s.className = 'mt-3 mb-0 alert alert-' + (kind || 'info'); s.textContent = text;
  }

  function renderTargets(targets) {
    var box = doc.getElementById('live-targets');
    if (!box) return;
    while (box.firstChild) box.removeChild(box.firstChild);
    if (!targets || !targets.length) {
      var p = doc.createElement('p'); p.className = 'text-muted small'; p.id = 'live-no-target';
      p.textContent = 'Chưa có đích phát nào. Hãy sang mục Thêm đích phát.'; box.appendChild(p); return;
    }
    targets.forEach(function (t) {
      var row = doc.createElement('div');
      row.className = 'd-flex align-items-center gap-2 border-top py-2'; row.setAttribute('data-id', t.id);
      var sw = doc.createElement('div'); sw.className = 'form-check form-switch mb-0';
      var cb = doc.createElement('input'); cb.type = 'checkbox'; cb.className = 'form-check-input live-toggle';
      cb.checked = !!t.enabled; cb.setAttribute('data-id', t.id); sw.appendChild(cb);
      var info = doc.createElement('div'); info.className = 'flex-grow-1';
      var name = doc.createElement('div'); name.className = 'fw-semibold'; name.textContent = t.name;
      var badge = doc.createElement('span'); badge.className = 'badge bg-secondary ms-1';
      badge.textContent = platformLabels[t.platform] || t.platform || 'Khác';
      name.appendChild(badge);
      var meta = doc.createElement('div'); meta.className = 'small text-muted';
      meta.textContent = t.rtmp_url + ' · khóa ' + (t.key_masked || 'đã lưu');
      info.appendChild(name); info.appendChild(meta);
      var st = doc.createElement('span'); st.className = 'small live-target-status'; st.setAttribute('data-id', t.id);
      var del = doc.createElement('button'); del.type = 'button';
      del.className = 'btn btn-outline-danger btn-sm live-remove'; del.textContent = 'Xóa'; del.setAttribute('data-id', t.id);
      row.appendChild(sw); row.appendChild(info); row.appendChild(st); row.appendChild(del);
      box.appendChild(row);
    });
  }

  function configuredSet(targets) {
    var set = {};
    (targets || []).forEach(function (t) { if (t.platform) set[t.platform] = true; });
    return set;
  }
  function syncModeBlock(configured) {
    var block = doc.getElementById('live-mode-block');
    var sel = doc.getElementById('live-platform');
    if (!block || !sel) return;
    block.hidden = !!configured[sel.value];
    if (block.hidden) setMode('manual');
  }
  function setMode(mode) {
    var manual = doc.getElementById('live-mode-manual');
    var scan = doc.getElementById('live-mode-scan');
    var panel = doc.getElementById('live-scan-panel');
    var urlCol = doc.getElementById('live-url-col');
    var keyCol = doc.getElementById('live-key-col');
    if (manual) manual.checked = mode !== 'scan';
    if (scan) scan.checked = mode === 'scan';
    if (panel) panel.hidden = mode !== 'scan';
    if (urlCol) urlCol.hidden = mode === 'scan';
    if (keyCol) keyCol.hidden = mode === 'scan';
  }
  /* Vùng dữ liệu nằm trong tab: chuyển tab bằng cách bấm nút (Bootstrap lo phần còn lại,
     feature_select2.js nghe shown.bs.tab để đo lại ô chọn của tab vừa mở). */
  function showTab(id) {
    var btn = doc.getElementById(id);
    if (btn && !btn.classList.contains('active')) btn.click();
  }
  function renderScan(scan, configured) {
    var box = doc.getElementById('live-scan-result');
    if (!box) return;
    while (box.firstChild) box.removeChild(box.firstChild);
    var sel = doc.getElementById('live-platform');
    var want = sel ? sel.value : '';
    var hit = (scan.suggestions || []).filter(function (s) { return s.platform === want; })[0];
    var rows = (scan.browsers || []).filter(function (b) { return b.platforms.indexOf(want) >= 0; });
    if (!hit || !rows.length) {
      var p = doc.createElement('p'); p.className = 'mb-0 text-muted';
      p.textContent = 'Chưa thấy kênh của nền tảng đang chọn đã đăng nhập trong các trình duyệt trên máy.';
      box.appendChild(p); return;
    }
    /* Nhiều hồ sơ cùng chứa kênh đã đăng nhập -> MỘT ô chọn thay cho danh sách nút,
       người dùng chọn hồ sơ rồi bấm "Tự động đưa vào". */
    var label = doc.createElement('label');
    label.className = 'form-label small d-block mt-1'; label.setAttribute('for', 'live-scan-browser');
    label.textContent = 'Trình duyệt chứa kênh đã đăng nhập';
    var pick = doc.createElement('select');
    pick.className = 'form-select form-select-sm'; pick.id = 'live-scan-browser';
    rows.forEach(function (b, i) {
      var o = doc.createElement('option');
      o.value = String(i);
      o.textContent = b.browser + ' · hồ sơ ' + b.profile + ' · đã đăng nhập';
      o.setAttribute('data-platform', want);
      o.setAttribute('data-url', hit.rtmp_url);
      o.setAttribute('data-key-page', hit.key_page);
      pick.appendChild(o);
    });
    var btn = doc.createElement('button'); btn.type = 'button';
    btn.className = 'btn btn-outline-primary btn-sm live-scan-pick';
    btn.textContent = 'Tự động đưa vào';
    var line = doc.createElement('div'); line.className = 'd-flex align-items-end gap-2';
    line.appendChild(pick); line.appendChild(btn);
    box.appendChild(label); box.appendChild(line);
  }
  function pickScan(btn) {
    var sel = doc.getElementById('live-platform');
    var name = doc.getElementById('live-name');
    var url = doc.getElementById('live-url');
    var key = doc.getElementById('live-key');
    var browser = doc.getElementById('live-scan-browser');
    var opt = browser && browser.options ? browser.options[browser.selectedIndex] : null;
    var platform = opt ? opt.getAttribute('data-platform') : '';
    if (sel && platform) sel.value = platform;
    if (url) url.value = opt ? (opt.getAttribute('data-url') || '') : '';
    if (name && !name.value) name.value = 'Kênh ' + (sel ? sel.options[sel.selectedIndex].text : '');
    var urlCol = doc.getElementById('live-url-col'), keyCol = doc.getElementById('live-key-col');
    if (urlCol) urlCol.hidden = false;
    if (keyCol) keyCol.hidden = false;
    var keyPage = opt ? opt.getAttribute('data-key-page') : '';
    /* Địa chỉ trang lấy khóa do dữ liệu kênh mang tới: chỉ mở khi scheme hợp lệ. */
    if (keyPage) keyPage = guardHref(keyPage);
    if (keyPage) window.open(keyPage, '_blank', 'noopener');
    if (key) key.focus();
    setStatus('Đã tự điền máy chủ nhận video và mở trang lấy khóa phát. Dán khóa vào ô khóa rồi bấm Thêm đích.', 'info');
  }

  function applySession(session) {
    var targets = (session && session.targets) || {};
    var targetStates = Object.keys(targets).map(function (id) { return targets[id]; });
    var errorCount = targetStates.filter(function (state) { return state.status === 'error'; }).length;
    Object.keys(targets).forEach(function (id) {
      var node = doc.querySelector('.live-target-status[data-id="' + id + '"]');
      if (node) {
        node.textContent = targets[id].message || '';
        node.className = 'small live-target-status' +
          (targets[id].status === 'error' ? ' text-danger' : ' text-muted');
      }
    });
    var status = session && session.status;
    var running = status === 'running' || status === 'stopping';
    sessionActive = running;
    var stop = doc.getElementById('live-stop-btn');
    syncStartButton(running);
    if (stop) stop.disabled = !running;
    var add = doc.getElementById('live-add-form');
    if (add) {
      Array.prototype.forEach.call(add.querySelectorAll('input, select, button'), function (el) {
        el.disabled = running;
      });
    }
    Array.prototype.forEach.call(doc.querySelectorAll('.live-toggle, .live-remove'), function (el) {
      el.disabled = running;
    });
    if (running) {
      var message = 'Đã bật phiên phát. Chưa có nội dung để phát.';
      var kind = 'info';
      if (status === 'stopping') {
        message = 'Đang dừng phiên phát...'; kind = 'warning';
      } else if (errorCount > 0) {
        message = 'Có đích phát cần kiểm tra.'; kind = 'warning';
      }
      setStatus(message, kind);
      if (!polling) polling = window.setInterval(pollStatus, POLL_MS);
    } else {
      if (polling) { window.clearInterval(polling); polling = null; }
      if (status === 'error') setStatus('Phiên phát đã kết thúc do lỗi. Hãy kiểm tra trạng thái từng đích và thử lại.', 'danger');
    }
  }
  function pollStatus() {
    get('/livestream/status').then(function (d) {
      if (d && d.ok) applySession(d.session);
      else setStatus('Không lấy được trạng thái phiên phát.', 'warning');
    }).catch(function () { setStatus('Mất kết nối khi cập nhật trạng thái Livestream.', 'warning'); });
  }
  function syncStartButton(active) {
    var start = doc.getElementById('live-start-btn');
    if (start) {
      start.disabled = sessionActive || !!active || !doc.querySelector('.live-toggle:checked');
    }
  }

  function wire() {
    var add = doc.getElementById('live-add-form');
    var configured = {}, lastScan = null;
    if (add) (add.getAttribute('data-configured') || '').split(',').forEach(function (p) {
      if (p) configured[p] = true;
    });
    syncModeBlock(configured);
    if (add) add.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var body = {
        name: (doc.getElementById('live-name') || {}).value || '',
        platform: (doc.getElementById('live-platform') || {}).value || 'custom',
        rtmp_url: (doc.getElementById('live-url') || {}).value || '',
        stream_key: (doc.getElementById('live-key') || {}).value || ''
      };
      post('/livestream/target/add', body).then(function (r) {
        if (r.data && r.data.ok) {
          renderTargets(r.data.targets); configured = configuredSet(r.data.targets);
          syncModeBlock(configured); setMode('manual'); add.reset(); syncStartButton(false);
          showTab('live-tab-targets');
          setStatus('Đã thêm đích phát.', 'success');
        }
        else setStatus((r.data && r.data.message) || 'Chưa thêm được đích.', 'danger');
      }).catch(function () { setStatus('Không kết nối được máy chủ để thêm đích.', 'danger'); });
    });
    var sel = doc.getElementById('live-platform');
    if (sel) sel.addEventListener('change', function () {
      syncModeBlock(configured);
      var scanRadio = doc.getElementById('live-mode-scan');
      if (scanRadio && scanRadio.checked && lastScan) renderScan(lastScan, configured);
    });
    doc.addEventListener('change', function (ev) {
      if (ev.target && ev.target.name === 'live-mode') setMode(ev.target.value);
    });
    var scanBtn = doc.getElementById('live-scan-btn');
    if (scanBtn) scanBtn.addEventListener('click', function () {
      scanBtn.disabled = true;
      /* Quét mất hàng chục giây mà trước đây trang chỉ đổi mỗi trạng thái nút — người dùng
         thấy như không có gì xảy ra. Nay dùng đúng kiểu chờ AI của "Trợ giúp": khoá trang +
         lớp phủ tiến trình (static/js/ai_wait.js); nút vẫn disabled như cũ, lớp phủ gỡ ở cả
         hai đường then + catch. Bản demo không có máy chủ nên khỏi vẽ lớp phủ. */
      if (!demo()) window.AIWait.show('Đang quét trong các trình duyệt trên máy.');
      post('/livestream/scan-browsers', {}).then(function (r) {
        window.AIWait.hide();
        scanBtn.disabled = false;
        if (r.data && r.data.ok) { lastScan = r.data.scan; renderScan(lastScan, configured); }
        else setStatus((r.data && r.data.message) || 'Chưa quét được trình duyệt.', 'danger');
      }).catch(function () {
        window.AIWait.hide();
        scanBtn.disabled = false;
        setStatus('Không kết nối được máy chủ để quét trình duyệt.', 'danger');
      });
    });
    var startForm = doc.getElementById('live-start-form');
    if (startForm) startForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      post('/livestream/start', {}).then(function (r) {
        if (r.data && r.data.ok) applySession(r.data.session);
        else setStatus((r.data && r.data.message) || 'Chưa bắt đầu phát được.', 'danger');
      }).catch(function () { setStatus('Không kết nối được máy chủ để bắt đầu Livestream.', 'danger'); });
    });
    var stop = doc.getElementById('live-stop-btn');
    if (stop) stop.addEventListener('click', function () {
      post('/livestream/stop', {}).then(function (r) {
        if (r.data && r.data.ok) {
          applySession(r.data.session);
          if (r.data.session.status === 'idle') setStatus('Đã dừng phát.', 'info');
        } else setStatus((r.data && r.data.message) || 'Chưa dừng được phiên phát.', 'danger');
      }).catch(function () { setStatus('Không kết nối được máy chủ để dừng phiên phát.', 'danger'); });
    });
    doc.addEventListener('click', function (ev) {
      var pick = ev.target.closest ? ev.target.closest('.live-scan-pick') : null;
      if (pick) { pickScan(pick); return; }
      var rm = ev.target.closest ? ev.target.closest('.live-remove') : null;
      if (rm) {
        post('/livestream/target/remove', {id: rm.getAttribute('data-id')}).then(function (r) {
          if (r.data && r.data.ok) {
            renderTargets(r.data.targets); configured = configuredSet(r.data.targets);
            syncModeBlock(configured); syncStartButton(false);
          } else setStatus((r.data && r.data.message) || 'Chưa xóa được đích phát.', 'danger');
        }).catch(function () { setStatus('Không kết nối được máy chủ để xóa đích.', 'danger'); });
        return;
      }
    });
    doc.addEventListener('change', function (ev) {
      var tg = ev.target.closest ? ev.target.closest('.live-toggle') : null;
      if (tg) {
        var previous = !tg.checked;
        post('/livestream/target/toggle', {id: tg.getAttribute('data-id'), enabled: tg.checked})
          .then(function (r) {
            if (!r.data || !r.data.ok) {
              tg.checked = previous;
              setStatus((r.data && r.data.message) || 'Chưa cập nhật được đích phát.', 'danger');
            }
            syncStartButton(false);
          }).catch(function () {
            tg.checked = previous;
            syncStartButton(false);
            setStatus('Không kết nối được máy chủ để cập nhật đích.', 'danger');
          });
      }
    });
    if (demo()) {
      setStatus('Trang web này chỉ hiển thị giao diện; việc phát trực tiếp chạy trong ứng dụng.', 'info');
    }
    pollStatus();
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', wire);
  else wire();
})(window);