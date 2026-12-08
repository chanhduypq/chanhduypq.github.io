/* Common-page assessment UI. All response text is rendered with textContent. */
(function (window) {
  'use strict';

  if (window.__humanAssessmentWired) return;
  window.__humanAssessmentWired = true;

  /* common.js nap TRƯỚC mọi script module (base/head.html) và đưa hàm chung `safeHref`;
     nhánh dự phòng chỉ nhận http/https, dùng cho trường hợp tệp cache cũ chưa có hàm. */
  var guardHref = (typeof window !== 'undefined' && window.safeHref) || function (u) {
    return /^https?:\/\//i.test(String(u === null || u === undefined ? '' : u).trim())
      ? String(u).trim() : '';
  };
  var MAX_URL_LENGTH = 2048;
  var MAX_POLLS = 300;
  var POLL_MS = 2000;
  var busy = false;
  // Nút "Đánh giá" chỉ mở khi nền tảng đang chọn đã có khóa (bố trí như trang Livestream).
  var refreshGate = function () {};

  var TRAITS = {
    calm: 'Điềm tĩnh',
    hot_tempered: 'Dễ nóng giận',
    kind: 'Tử tế',
    patriotic: 'Yêu nước',
    loyal: 'Trung thành',
    deceitful: 'Có dấu hiệu lừa dối',
    respectful: 'Tôn trọng người khác',
    aggressive: 'Có lời lẽ gây hại',
    optimistic: 'Lạc quan',
    responsible: 'Có trách nhiệm'
  };

  function el(tag, className, text) {
    var node = window.document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function clear(node) {
    while (node && node.firstChild) node.removeChild(node.firstChild);
  }

  /* Nền tảng đang chọn: nhóm nút radio là kiểu hiện tại, ô chọn cũ vẫn đọc được để mảnh
     HTML nào còn dùng select thì không hỏng. */
  function platformField(form) {
    if (!form) return null;
    return form.querySelector('select[name="platform"]') ||
      form.querySelector('input[name="platform"]:checked');
  }

  /* Khuôn URL từng nền tảng — máy chủ cũng chỉ nhận đúng khuôn này (parse_account_url).
     Chữ mờ phải đổi theo nền tảng vì dán URL Facebook vào lúc đang chọn YouTube thì chỉ
     tổ bị từ chối ở bước kiểm tra. */
  var URL_HINT = {
    facebook: 'https://www.facebook.com/ten-trang-cong-khai',
    youtube: 'https://www.youtube.com/@ten-kenh',
    tiktok: 'https://www.tiktok.com/@ten-tai-khoan'
  };

  function applyPlatformHint(selected) {
    var input = window.document.getElementById('ha-account-url');
    if (!selected || !input) return;
    var hint = URL_HINT[selected.value];
    if (hint) input.placeholder = hint;
    input.value = '';
  }

  /* Khi có kết quả thì đưa người dùng sang tab "Kết quả"; trang dựng bằng Bootstrap,
     còn môi trường không có Bootstrap (đơn thử nghiệm JS) thì bỏ qua, chữ vẫn hiển thị. */
  function revealResultsTab() {
    var button = window.document.getElementById('ha-tab-results');
    if (!button || !window.bootstrap || !window.bootstrap.Tab) return;
    try { new window.bootstrap.Tab(button).show(); } catch (err) { /* tab chưa sẵn sàng */ }
  }

  function setStatus(text, kind, retry) {
    var status = window.document.getElementById('ha-status');
    var button = window.document.getElementById('ha-retry');
    if (!status || !button) return;
    status.hidden = false;
    status.className = 'mt-3 mb-2 alert alert-' + (kind || 'info');
    status.textContent = text;
    button.hidden = !retry;
  }

  function showProgress(progress) {
    if (!progress || typeof progress.percent !== 'number') return;
    var percent = Math.max(0, Math.min(100, Math.round(progress.percent)));
    var bar = window.document.getElementById('ha-progress-bar');
    var label = window.document.getElementById('ha-progress-label');
    var line = (progress.message || 'Đang xử lý…') + ' ' + percent + '%';
    if (bar) {
      bar.style.width = percent + '%';
      bar.setAttribute('aria-valuenow', String(percent));
    }
    if (label) label.textContent = line;
    /* Phần trăm vẫn đọc được nhưng bằng ĐÚNG lớp phủ chờ AI của "Trợ giúp"
       (static/js/ai_wait.js) — trang không tự vẽ kiểu chờ riêng nữa. */
    if (window.AIWait) window.AIWait.setText(line);
  }

  /* Lúc đợi thì lớp phủ lo phần chữ, nên khỏi để lại câu "đang…" chết trong ô trạng thái
     (ô này chỉ dành cho thông báo thành công/thất bại). */
  function clearStatus() {
    var status = window.document.getElementById('ha-status');
    if (status) { status.hidden = true; status.textContent = ''; }
    var button = window.document.getElementById('ha-retry');
    if (button) button.hidden = true;
  }

  /* Dòng "chưa có kết quả" chỉ hiện khi khung kết quả đang trống. */
  function syncResultsHint() {
    var results = window.document.getElementById('ha-results');
    var hint = window.document.getElementById('ha-results-empty');
    if (!hint) return;
    hint.hidden = !!(results && !results.hidden);
  }

  function setBusy(state) {
    busy = state;
    var form = window.document.getElementById('ha-form');
    var button = window.document.getElementById('ha-submit');
    var input = window.document.getElementById('ha-account-url');
    /* Nút chỉ bị khoá, không đổi chữ: câu "đang đánh giá" đã có lớp phủ chờ AI dùng chung
       lo — hai kiểu chờ trên cùng một màn hình là thứ người dùng thấy ngay. */
    if (button) button.disabled = state;
    if (input) input.disabled = state;
    if (form) {
      Array.prototype.forEach.call(
        form.querySelectorAll('select[name="platform"], input[name="platform"]'),
        function (field) {
          field.disabled = state;
        });
    }
    if (!state && input) input.focus();
    if (!state) refreshGate();
  }

  function showError(message) {
    /* Lối thoát lỗi (máy chủ từ chối, hết lượt hỏi, mất kết nối, kết quả hỏng) — gỡ lớp phủ
       chờ AI để trang không bao giờ còn khoá. */
    if (window.AIWait) window.AIWait.hide();
    setBusy(false);
    var results = window.document.getElementById('ha-results');
    if (results) {
      clear(results);
      results.hidden = true;
      syncResultsHint();
    }
    setStatus(message || 'Chưa hoàn tất đánh giá. Bạn có thể thử lại.', 'danger', true);
  }

  function requestJson(url, options) {
    /* Bản demo (GitHub Pages) không có máy chủ của hệ thống nên việc đánh giá không chạy
       được. Có cờ DEMO_AI_MESSAGE thì trả về ngay câu giải thích — mọi chỗ gọi bên dưới
       vốn in `data.message` khi việc không thành — thay vì gửi yêu cầu rồi báo lỗi mạng.
       Ứng dụng thật không có cờ này nên mọi thứ y hệt như trước. */
    var demoText = window.AIWait ? window.AIWait.demoText() : '';
    if (demoText) {
      return Promise.resolve({status: 200,
        data: {ok: false, error: 'demo_static', message: demoText}});
    }
    return window.fetch(url, options).then(function (response) {
      return response.json().catch(function () { return null; }).then(function (data) {
        return {status: response.status, data: data};
      });
    });
  }

  function safeEvidenceUrl(platform, value) {
    if (typeof value !== 'string' || !value || value.length > MAX_URL_LENGTH) return null;
    var url;
    try {
      url = new URL(value);
    } catch (err) {
      return null;
    }
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return null;

    if (platform === 'facebook') {
      if (url.hostname !== 'www.facebook.com') return null;
      var match = url.pathname.match(/^\/([A-Za-z0-9][A-Za-z0-9._-]{0,79})\/(posts|videos|reel)\/([A-Za-z0-9][A-Za-z0-9_-]{0,99})$/);
      if (match) {
        return 'https://www.facebook.com/' + match[1].toLowerCase() + '/' + match[2] + '/' + match[3];
      }
      match = url.pathname.match(/^\/reel\/([A-Za-z0-9][A-Za-z0-9_-]{0,99})$/);
      if (match && !url.search) return 'https://www.facebook.com/reel/' + match[1];
      match = url.search.match(/^\?v=([A-Za-z0-9][A-Za-z0-9_-]{0,99})$/);
      if (url.pathname === '/watch' && match) {
        return 'https://www.facebook.com/watch?v=' + match[1];
      }
      return null;
    }

    if (platform === 'youtube') {
      if (url.hostname !== 'www.youtube.com') return null;
      match = url.pathname.match(/^\/(live|shorts)\/([A-Za-z0-9_-]{11})$/);
      if (match && !url.search) return 'https://www.youtube.com/' + match[1] + '/' + match[2];
      match = url.search.match(/^\?v=([A-Za-z0-9_-]{11})$/);
      if (url.pathname === '/watch' && match) {
        return 'https://www.youtube.com/watch?v=' + match[1];
      }
      return null;
    }

    if (platform === 'tiktok') {
      if (url.hostname !== 'www.tiktok.com' || url.search) return null;
      match = url.pathname.match(/^\/@([A-Za-z0-9_][A-Za-z0-9_.]{0,23})\/video\/([0-9]{1,30})$/);
      if (match && match[1].slice(-1) !== '.') {
        return 'https://www.tiktok.com/@' + match[1] + '/video/' + match[2];
      }
    }
    return null;
  }

  function isPlainText(value) {
    return typeof value === 'string' && value.trim().length > 0 &&
      !/<\s*\/?\s*[A-Za-z!][^>]*>|(?:javascript|vbscript|data)\s*:/i.test(value);
  }

  function validateResult(data) {
    if (!data || data.ok !== true || !data.result ||
        !Array.isArray(data.result.evidence) || !data.result.evidence.length ||
        data.result.evidence.length > 100) return null;
    var result = data.result;
    if (result.scope !== 'published_content' || result.evidence_count !== result.evidence.length ||
        !result.assessment || !isPlainText(result.assessment.summary) || !isPlainText(result.assessment.limitations) ||
        (result.assessment.overall_confidence !== 'low' &&
         result.assessment.overall_confidence !== 'medium') ||
        !Array.isArray(result.assessment.observations) || !result.assessment.observations.length ||
        result.assessment.observations.length > 12) return null;

    var byId = Object.create(null);
    result.evidence.forEach(function (item) {
      if (!item || item.platform !== result.platform ||
          (item.kind !== 'post' && item.kind !== 'livestream') ||
          typeof item.content_id !== 'string' || !item.content_id ||
          Object.prototype.hasOwnProperty.call(byId, item.content_id) ||
          typeof item.author !== 'string' || !item.author ||
          typeof item.published_at !== 'string' ||
          typeof item.text !== 'string' || typeof item.transcript !== 'string' ||
          (!item.text.trim() && !item.transcript.trim()) ||
          safeEvidenceUrl(item.platform, item.canonical_url) !== item.canonical_url) {
        throw new Error('invalid evidence');
      }
      byId[item.content_id] = item;
    });

    var seen = {};
    result.assessment.observations.forEach(function (observation) {
      if (!observation || !Object.prototype.hasOwnProperty.call(TRAITS, observation.trait) ||
          seen[observation.trait] || !isPlainText(observation.assessment) ||
          (observation.confidence !== 'low' && observation.confidence !== 'medium') ||
          !Array.isArray(observation.citations) || !observation.citations.length ||
          observation.citations.length > 10) throw new Error('invalid observation');
      seen[observation.trait] = true;
      observation.citations.forEach(function (citation) {
        var source = citation && byId[citation.evidence_id];
        if (!source || typeof citation.quote !== 'string' || !citation.quote ||
            !(source.text.indexOf(citation.quote) >= 0 ||
              source.transcript.indexOf(citation.quote) >= 0)) {
          throw new Error('invalid citation');
        }
      });
    });
    return result;
  }

  function formatDate(value) {
    var date = new Date(value);
    if (isNaN(date.getTime())) return value;
    return date.toLocaleString('vi-VN');
  }

  function renderResult(data) {
    var result = validateResult(data);
    if (!result) throw new Error('invalid result');
    var host = window.document.getElementById('ha-results');
    if (!host) return;
    clear(host);
    host.hidden = false;
    syncResultsHint();
    revealResultsTab();

    host.appendChild(el('p', 'text-muted small',
      'Đã phân tích ' + result.evidence_count + ' bài viết/livestream công khai.'));
    host.appendChild(el('h2', 'h5 mt-3', 'Nhận xét tổng quan'));
    host.appendChild(el('p', 'ha-content', result.assessment.summary));

    var list = el('div');
    result.assessment.observations.forEach(function (observation) {
      var block = el('article', 'ha-observation mt-3');
      block.appendChild(el('h3', 'h6 mb-1', TRAITS[observation.trait]));
      block.appendChild(el('p', 'small text-muted mb-2',
        'Mức tin cậy: ' + (observation.confidence === 'low' ? 'thấp' : 'trung bình')));
      block.appendChild(el('p', 'ha-content', observation.assessment));

      var citations = el('div', 'mt-2');
      observation.citations.forEach(function (citation) {
        var source = result.evidence.filter(function (item) {
          return item.content_id === citation.evidence_id;
        })[0];
        if (!source) return;
        var quote = el('blockquote', 'ha-citation ha-content mb-2');
        quote.textContent = '“' + citation.quote + '”';
        citations.appendChild(quote);
        citations.appendChild(el('p', 'ha-evidence-meta small mb-1',
          source.author + ' · ' + formatDate(source.published_at) + ' · ' +
          (source.kind === 'livestream' ? 'Livestream' : 'Bài viết')));
        /* URL nguồn tới từ dữ liệu đã nạp: chỉ mở thẻ <a> khi scheme đi qua cổng
           của common.js (http/https/nội bộ), scheme lạ thì bỏ hẳn liên kết. */
        var sourceUrl = guardHref(source.canonical_url);
        if (!sourceUrl) return;
        var link = el('a', 'small', 'Xem nguồn công khai');
        link.href = sourceUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        citations.appendChild(link);
      });
      block.appendChild(citations);
      list.appendChild(block);
    });
    host.appendChild(list);

    var details = el('details', 'mt-3');
    details.appendChild(el('summary', 'fw-semibold', 'Giới hạn và điểm không chắc chắn'));
    details.appendChild(el('p', 'ha-content mt-2 small', result.assessment.limitations));
    host.appendChild(details);
    host.appendChild(el('p', 'text-muted small mt-3 mb-0',
      'Kết quả chỉ phản ánh nội dung đã đăng trong phạm vi bằng chứng; không phải chẩn đoán hay kết luận về toàn bộ con người.'));
  }

  function poll(form, jobId, attempts) {
    if (attempts >= MAX_POLLS) {
      showError('Quá trình đánh giá kéo dài quá lâu. Bạn hãy thử lại.');
      return;
    }
    requestJson('/human-assessment?job_id=' + encodeURIComponent(jobId), {
      method: 'GET',
      credentials: 'same-origin',
      headers: {'X-Requested-With': 'fetch'}
    }).then(function (response) {
      var data = response.data || {};
      if (response.status === 202 && (data.status === 'queued' || data.status === 'running')) {
        /* Chữ chờ và phần trăm nằm trên lớp phủ AIWait (showProgress lo hết) — ô trạng thái
           để trống cho tới khi có kết quả hay lỗi. */
        showProgress(data.progress);
        window.setTimeout(function () { poll(form, jobId, attempts + 1); }, POLL_MS);
        return;
      }
      if (response.status === 200 && data.status === 'completed') {
        showProgress(data.progress);
        try {
          renderResult(data);
          if (window.AIWait) window.AIWait.hide();
          setBusy(false);
          setStatus('Đã hoàn tất đánh giá. Hãy đọc cùng phần giới hạn và trích dẫn.', 'success', false);
        } catch (err) {
          showError('Kết quả không hợp lệ nên hệ thống không hiển thị. Bạn có thể thử lại.');
        }
        return;
      }
      showError(data.message || 'Không lấy được kết quả đánh giá. Bạn có thể thử lại.');
    }).catch(function () {
      showError('Không nối được tới máy chủ. Kiểm tra lại rồi thử lại.');
    });
  }

  function run(form) {
    if (!form || busy) return;
    if (form.reportValidity && !form.reportValidity()) return;
    var selected = platformField(form);
    var input = window.document.getElementById('ha-account-url');
    var url = input ? String(input.value || '').trim() : '';
    if (!selected || !url) {
      showError('Hãy chọn nền tảng và nhập URL tài khoản công khai.');
      return;
    }
    if (url.length > MAX_URL_LENGTH) {
      showError('URL quá dài; tối đa 2048 ký tự.');
      return;
    }
    var tokenNode = form.querySelector('[name="csrf_token"]');
    var token = tokenNode ? tokenNode.value : form.getAttribute('data-csrf-token');
    var results = window.document.getElementById('ha-results');
    if (results) {
      clear(results);
      results.hidden = true;
      syncResultsHint();
    }
    setBusy(true);
    clearStatus();

    /* Kiểu chờ của mọi nơi có AI: lớp phủ + khoá trang do static/js/ai_wait.js dựng.
       Bản demo (GitHub Pages) không có máy chủ — `requestJson` trả lời tại chỗ nên đừng
       khoá trang chờ một thứ sẽ không tới. */
    if (window.AIWait && !window.AIWait.demoBlocked()) window.AIWait.show();
    requestJson('/human-assessment', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'fetch',
        'X-CSRF-Token': token || ''
      },
      body: JSON.stringify({platform: selected.value, url: url})
    }).then(function (response) {
      var data = response.data || {};
      if (response.status === 202 && data.job_id) {
        poll(form, data.job_id, 0);
        return;
      }
      if (response.status === 200 && data.ok && data.result) {
        try {
          renderResult(data);
          if (window.AIWait) window.AIWait.hide();
          setBusy(false);
          setStatus('Đã hoàn tất đánh giá. Hãy đọc cùng phần giới hạn và trích dẫn.', 'success', false);
        } catch (err) {
          showError('Kết quả không hợp lệ nên hệ thống không hiển thị. Bạn có thể thử lại.');
        }
        return;
      }
      showError(data.message || 'Chưa thể đánh giá. Bạn có thể thử lại sau ít phút.');
    }).catch(function () {
      showError('Không nối được tới máy chủ. Kiểm tra lại rồi thử lại.');
    });
  }

  window.document.addEventListener('submit', function (event) {
    var form = event.target;
    if (!form || form.id !== 'ha-form') return;
    event.preventDefault();
    run(form);
  });

  window.document.addEventListener('click', function (event) {
    if (!event.target || event.target.id !== 'ha-retry') return;
    event.preventDefault();
    run(window.document.getElementById('ha-form'));
  });

  /* --- Mục "Kết nối nền tảng": máy báo đang thiếu gì, mở đúng trang của nền tảng,
         người dùng dán khóa; giá trị khóa không bao giờ hiện lại trên màn hình. --- */
  function setupHost() { return window.document.getElementById('ha-setup'); }

  function setupRow(platform) {
    var host = setupHost();
    if (!host || !platform) return null;
    var rows = host.querySelectorAll('.ha-setup-row');
    for (var i = 0; i < rows.length; i += 1) {
      if (rows[i].getAttribute('data-platform') === platform) return rows[i];
    }
    return null;
  }

  function rowMessage(row, text, kind) {
    var msg = row.querySelector('.ha-setup-msg');
    if (!msg) return;
    msg.hidden = false;
    msg.className = 'ha-setup-msg small mt-2 mb-0 alert alert-' + (kind || 'info') + ' py-1 px-2';
    msg.textContent = text;
  }

  function applySetup(status) {
    if (!status || !status.platforms) return;
    status.platforms.forEach(function (platform) {
      var row = setupRow(platform.platform);
      if (!row) return;
      var fields = platform.fields || [];
      var stored = fields.filter(function (field) { return field.present; });
      var badge = row.querySelector('.ha-setup-badge');
      if (badge) {
        badge.className = 'badge ha-setup-badge bg-' + (platform.ready ? 'success' : 'secondary');
        badge.textContent = platform.ready ? 'Đã sẵn sàng' : 'Thiếu khóa';
      }
      if (platform.ready) row.setAttribute('data-ready', '1');
      else row.removeAttribute('data-ready');
      var detail = row.querySelector('.ha-setup-detail');
      if (detail) {
        detail.textContent = stored.length
          ? 'Đã lưu: ' + stored.map(function (field) {
              return field.label + ' (' + field.masked + ')';
            }).join(' · ')
          : 'Cần: ' + fields.map(function (field) { return field.label; }).join(' · ');
      }
      Array.prototype.forEach.call(row.querySelectorAll('.ha-setup-key'), function (input) {
        var name = input.getAttribute('data-name');
        var field = fields.filter(function (item) { return item.name === name; })[0];
        if (!field) return;
        input.value = '';
        input.placeholder = field.present ? 'Dán giá trị mới để thay' : 'Dán khóa do nền tảng cấp';
      });
      var remove = row.querySelector('.ha-setup-remove');
      if (remove) remove.hidden = !(platform.ready || stored.length);
    });
  }

  function setupPost(path, body, row, done) {
    var buttons = row.querySelectorAll('button');
    Array.prototype.forEach.call(buttons, function (button) { button.disabled = true; });
    rowMessage(row, 'Đang xử lý…', 'info');

    function release() {
      Array.prototype.forEach.call(buttons, function (button) { button.disabled = false; });
    }

    requestJson(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'fetch',
        'X-CSRF-Token': setupHost().getAttribute('data-csrf-token') || ''
      },
      body: JSON.stringify(body)
    }).then(function (response) {
      release();
      done(response.status, response.data || {});
    }).catch(function () {
      release();
      rowMessage(row, 'Không nối được tới máy chủ. Kiểm tra lại rồi thử lại.', 'danger');
    });
  }

  function saveKeys(row, platform) {
    var values = {};
    Array.prototype.forEach.call(row.querySelectorAll('.ha-setup-key'), function (input) {
      var value = String(input.value || '').trim();
      if (value) values[input.getAttribute('data-name')] = value;
    });
    if (!Object.keys(values).length) {
      rowMessage(row, 'Hãy dán khóa vào ô rồi bấm Lưu.', 'warning');
      return;
    }
    setupPost('/human-assessment/setup', {platform: platform, values: values}, row,
      function (status, data) {
        if (status !== 200 || !data.ok) {
          rowMessage(row, data.message || 'Chưa lưu được khóa. Bạn có thể thử lại.', 'danger');
          return;
        }
        applySetup(data.setup);
        refreshGate();
        var ready = setupRow(platform).getAttribute('data-ready') === '1';
        rowMessage(row, ready
          ? 'Đã lưu khóa trên máy — nền tảng này đã sẵn sàng.'
          : 'Đã lưu, nhưng nền tảng này vẫn thiếu khóa.', ready ? 'success' : 'warning');
      });
  }

  function clearKeys(row, platform) {
    var names = [];
    Array.prototype.forEach.call(row.querySelectorAll('.ha-setup-key'), function (input) {
      names.push(input.getAttribute('data-name'));
    });
    setupPost('/human-assessment/setup', {platform: platform, remove: names}, row,
      function (status, data) {
        if (status !== 200 || !data.ok) {
          rowMessage(row, data.message || 'Chưa xóa được khóa.', 'danger');
          return;
        }
        applySetup(data.setup);
        refreshGate();
        rowMessage(row, 'Đã xóa khóa của nền tảng này khỏi máy.', 'info');
      });
  }

  function checkKeys(row, platform) {
    setupPost('/human-assessment/setup/check', {platform: platform}, row,
      function (status, data) {
        if (status !== 200 || !data.ok) {
          rowMessage(row, data.message || 'Chưa kiểm tra được kết nối.', 'danger');
          return;
        }
        applySetup(data.setup);
        refreshGate();
        var check = data.check || {};
        rowMessage(row, check.detail || 'Chưa kiểm tra được kết nối.',
          check.ok ? 'success' : 'warning');
      });
  }

  refreshGate = function () {
    var host = setupHost();
    var submit = window.document.getElementById('ha-submit');
    if (!host || !submit) return;
    var form = window.document.getElementById('ha-form');
    var selected = platformField(form);
    var row = setupRow(selected ? selected.value : '');
    var ready = !!(row && row.getAttribute('data-ready') === '1');
    if (!busy) submit.disabled = !ready;
    var help = window.document.getElementById('ha-submit-help');
    if (help) {
      help.hidden = ready;
      if (!ready && row) {
        help.textContent = 'Kết nối ' + row.getAttribute('data-label') +
          ' chưa có khóa. Hãy bấm “Cài đặt” của nền tảng đó ở tab “Kết nối nền tảng”.';
      }
    }
  };

  window.document.addEventListener('click', function (event) {
    var target = event.target && event.target.closest ? event.target : null;
    if (!target) return;
    var button = target.closest('.ha-setup-row button');
    if (!button) return;
    var row = button.closest('.ha-setup-row');
    var panel = row.querySelector('.ha-setup-panel');
    var platform = row.getAttribute('data-platform');
    if (button.classList.contains('ha-setup-toggle')) {
      panel.hidden = !panel.hidden;
      button.setAttribute('aria-expanded', panel.hidden ? 'false' : 'true');
      return;
    }
    event.preventDefault();
    if (button.classList.contains('ha-setup-save')) saveKeys(row, platform);
    else if (button.classList.contains('ha-setup-remove')) clearKeys(row, platform);
    else if (button.classList.contains('ha-setup-check')) checkKeys(row, platform);
  });

  /* Đổi nền tảng = đổi khuôn URL, nên nội dung đang gõ bị xóa luôn (giữ lại chỉ chuốc lỗi
     "URL không thuộc nền tảng đã chọn") rồi mở khóa nút "Đánh giá" theo nền tảng mới. */
  window.document.addEventListener('change', function (event) {
    if (!event.target || event.target.name !== 'platform') return;
    applyPlatformHint(event.target);
    refreshGate();
  });

  refreshGate();
})(window);
