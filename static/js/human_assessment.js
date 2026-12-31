/* Trang "Đánh giá con người". Mọi chữ từ máy chủ/người dùng được vẽ bằng textContent. */
(function (window) {
  'use strict';

  if (window.__humanAssessmentWired) return;
  window.__humanAssessmentWired = true;

  var doc = window.document;
  /* common.js nạp TRƯỚC mọi script module và đưa hàm chung `safeHref`; nhánh dự phòng chỉ
     nhận http/https, dùng khi tệp cache cũ chưa có hàm. */
  var guardHref = (typeof window !== 'undefined' && window.safeHref) || function (u) {
    return /^https?:\/\//i.test(String(u === null || u === undefined ? '' : u).trim())
      ? String(u).trim() : '';
  };
  var MAX_URL_LENGTH = 2048;
  var MAX_POLLS = 300;
  var POLL_MS = 2000;
  var MAX_CHAT_TURNS = 8;
  var WEEKDAYS = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'];
  var busy = false;
  var lastAction = null;
  var state = {answers: null, quiz: null, analysis: null, plan: null, chat: []};
  // Nút "Phân tích" của nguồn "Kênh của tôi" chỉ mở khi nền tảng đã có khóa và đã xác nhận.
  var refreshGate = function () {};

  function el(tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function clear(node) {
    while (node && node.firstChild) node.removeChild(node.firstChild);
  }

  function byId(id) { return doc.getElementById(id); }

  function root() { return byId('ha-root'); }

  /* Cầu nối ứng dụng (static/js/app_bridge.js, 23-12): trang Pages chạy route THẬT trên máy —
     phân tích AI, Robot huấn luyện, lưu báo cáo của chính tài khoản web. */
  function bridged() { return !!(window.AppBridge && window.AppBridge.on()); }

  function isDemo() {
    var host = root();
    if (bridged()) return false;
    if (host && host.getAttribute && host.getAttribute('data-demo') === '1') return true;
    return !!(window.AIWait && window.AIWait.demoText && window.AIWait.demoText());
  }

  function csrf() {
    var host = root();
    var token = host && host.getAttribute ? host.getAttribute('data-csrf-token') : '';
    if (token) return token;
    var form = byId('ha-form');
    var node = form && form.querySelector ? form.querySelector('[name="csrf_token"]') : null;
    return node ? node.value : (form && form.getAttribute ? form.getAttribute('data-csrf-token') : '');
  }

  function radioValue(form, name) {
    if (!form || !form.querySelector) return '';
    var node = form.querySelector('select[name="' + name + '"]') ||
      form.querySelector('input[name="' + name + '"]:checked');
    return node ? String(node.value || '') : '';
  }

  function platformField(form) {
    if (!form || !form.querySelector) return null;
    return form.querySelector('select[name="platform"]') ||
      form.querySelector('input[name="platform"]:checked');
  }

  function currentSource(form) {
    return radioValue(form, 'source') || 'text';
  }

  /* Khuôn địa chỉ từng nền tảng — máy chủ cũng chỉ nhận đúng khuôn này (parse_account_url). */
  var URL_HINT = {
    facebook: 'https://www.facebook.com/ten-trang-cua-ban',
    youtube: 'https://www.youtube.com/@ten-kenh-cua-ban',
    tiktok: 'https://www.tiktok.com/@ten-tai-khoan-cua-ban'
  };

  function applyPlatformHint(selected) {
    var input = byId('ha-account-url');
    if (!selected || !input) return;
    var hint = URL_HINT[selected.value];
    if (hint) input.placeholder = hint;
    input.value = '';
  }

  function showTab(id) {
    var button = byId(id);
    if (!button || !window.bootstrap || !window.bootstrap.Tab) return;
    try { new window.bootstrap.Tab(button).show(); } catch (err) { /* tab chưa sẵn sàng */ }
  }

  function setStatus(text, kind, retry) {
    var status = byId('ha-status');
    var button = byId('ha-retry');
    if (!status) return;
    status.hidden = false;
    status.className = 'mt-3 mb-2 alert alert-' + (kind || 'info');
    status.textContent = text;
    if (button) button.hidden = !retry;
  }

  function clearStatus() {
    var status = byId('ha-status');
    if (status) { status.hidden = true; status.textContent = ''; }
    var button = byId('ha-retry');
    if (button) button.hidden = true;
  }

  function showProgress(progress) {
    if (!progress || typeof progress.percent !== 'number') return;
    var percent = Math.max(0, Math.min(100, Math.round(progress.percent)));
    var bar = byId('ha-progress-bar');
    var label = byId('ha-progress-label');
    var line = (progress.message || 'Đang xử lý…') + ' ' + percent + '%';
    if (bar) {
      bar.style.width = percent + '%';
      bar.setAttribute('aria-valuenow', String(percent));
    }
    if (label) label.textContent = line;
    /* Phần trăm đi qua ĐÚNG lớp phủ chờ AI dùng chung (static/js/ai_wait.js). */
    if (window.AIWait) window.AIWait.setText(line);
  }

  function syncHint(resultId, hintId) {
    var results = byId(resultId);
    var hint = byId(hintId);
    if (hint) hint.hidden = !!(results && !results.hidden);
  }

  function setBusy(flag) {
    busy = flag;
    ['ha-submit', 'ha-plan-btn', 'ha-save-btn', 'ha-chat-send'].forEach(function (id) {
      var button = byId(id);
      if (button) button.disabled = flag;
    });
    if (!flag) refreshGate();
  }

  function finishWait() {
    if (window.AIWait) window.AIWait.hide();
    setBusy(false);
  }

  function showError(message) {
    /* Mọi lối ra lỗi gỡ lớp phủ chờ AI để trang không bao giờ còn khoá. */
    finishWait();
    setStatus(message || 'Chưa hoàn tất. Bạn có thể thử lại.', 'danger', !!lastAction);
  }

  function requestJson(url, options) {
    /* Bản xem thử trên web không có máy chủ: có cờ DEMO thì trả ngay câu giải thích (mọi chỗ
       gọi đều in `data.message` khi việc không thành) thay vì gửi yêu cầu rồi báo lỗi mạng. */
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

  function postJson(url, body) {
    return requestJson(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {'Content-Type': 'application/json', 'X-Requested-With': 'fetch',
                'X-CSRF-Token': csrf() || ''},
      body: JSON.stringify(body)
    });
  }

  /* Liên kết nguồn chỉ có ở nguồn "Kênh của tôi": đúng khuôn bài đăng của nền tảng. */
  function safeEvidenceUrl(value) {
    if (typeof value !== 'string' || !value || value.length > MAX_URL_LENGTH) return null;
    var url;
    try { url = new URL(value); } catch (err) { return null; }
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return null;
    if (url.hostname === 'www.facebook.com') {
      if (/^\/[A-Za-z0-9][A-Za-z0-9._-]{0,79}\/(posts|videos|reel)\/[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(url.pathname) && !url.search) return value;
      if (/^\/reel\/[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(url.pathname) && !url.search) return value;
      if (url.pathname === '/watch' && /^\?v=[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(url.search)) return value;
      return null;
    }
    if (url.hostname === 'www.youtube.com') {
      if (/^\/(live|shorts)\/[A-Za-z0-9_-]{11}$/.test(url.pathname) && !url.search) return value;
      if (url.pathname === '/watch' && /^\?v=[A-Za-z0-9_-]{11}$/.test(url.search)) return value;
      return null;
    }
    if (url.hostname === 'www.tiktok.com' && !url.search &&
        /^\/@[A-Za-z0-9_][A-Za-z0-9_.]{0,23}\/video\/[0-9]{1,30}$/.test(url.pathname)) return value;
    return null;
  }

  function isPlainText(value) {
    return typeof value === 'string' && value.trim().length > 0 &&
      !/<\s*\/?\s*[A-Za-z!][^>]*>|(?:javascript|vbscript|data)\s*:/i.test(value);
  }

  /* ----------------------------------------------------------- bảng tự trả lời */

  function quizAspects() {
    var host = byId('ha-quiz-aspects');
    var out = [];
    if (!host || !host.querySelectorAll) return out;
    Array.prototype.forEach.call(host.querySelectorAll('[data-aspect-key]'), function (node) {
      out.push({key: node.getAttribute('data-aspect-key'),
                label: node.getAttribute('data-aspect-label')});
    });
    return out;
  }

  function quizQuestions() {
    var form = byId('ha-quiz-form');
    if (!form || !form.querySelectorAll) return [];
    return Array.prototype.map.call(form.querySelectorAll('.ha-question'), function (node) {
      return {id: node.getAttribute('data-qid'), aspect: node.getAttribute('data-aspect'),
              reverse: node.getAttribute('data-reverse') === '1'};
    });
  }

  function collectAnswers() {
    var form = byId('ha-quiz-form');
    var answers = {};
    quizQuestions().forEach(function (q) {
      var value = parseInt(radioValue(form, q.id), 10);
      if (value >= 1 && value <= 5) answers[q.id] = value;
    });
    return answers;
  }

  function levelOf(score) {
    if (score >= 70) return 'Điểm mạnh';
    if (score >= 45) return 'Đang phát triển';
    return 'Nên ưu tiên rèn luyện';
  }

  /* Cùng công thức với self_assessment.score_questionnaire: câu đảo chiều tính 6 - x, điểm
     khía cạnh = (trung bình - 1) / 4 × 100. Dùng ở bản xem thử trên web (không có máy chủ). */
  function scoreLocal(answers, questions, aspects) {
    var sums = {};
    aspects.forEach(function (a) { sums[a.key] = []; });
    var missing = 0;
    questions.forEach(function (q) {
      var value = answers[q.id];
      if (!(value >= 1 && value <= 5)) { missing += 1; return; }
      if (sums[q.aspect]) sums[q.aspect].push(q.reverse ? 6 - value : value);
    });
    if (missing) return {error: 'Bạn còn ' + missing + ' câu chưa chọn mức. Hãy trả lời đủ ' + questions.length + ' câu.'};
    var rows = aspects.map(function (a) {
      var list = sums[a.key];
      var mean = list.reduce(function (s, v) { return s + v; }, 0) / list.length;
      var score = Math.round((mean - 1) / 4 * 100);
      return {key: a.key, label: a.label, score: score, level: levelOf(score)};
    });
    var ordered = rows.slice().sort(function (x, y) {
      return x.score - y.score || (x.key < y.key ? -1 : 1);
    });
    var overall = Math.round(rows.reduce(function (s, r) { return s + r.score; }, 0) / rows.length);
    return {version: 1, aspects: rows, overall: overall,
            strongest: ordered[ordered.length - 1].key,
            focus: [ordered[0].key, ordered[1] ? ordered[1].key : ordered[0].key]};
  }

  function quizMessage(text, kind) {
    var msg = byId('ha-quiz-msg');
    if (!msg) return;
    msg.hidden = !text;
    msg.className = 'small mt-2 mb-0' + (text ? ' alert alert-' + (kind || 'info') + ' py-1 px-2' : '');
    msg.textContent = text || '';
  }

  function scoreBar(score) {
    var bar = el('div', 'ha-bar');
    var fill = el('span');
    fill.style.width = Math.max(0, Math.min(100, score)) + '%';
    bar.appendChild(fill);
    return bar;
  }

  function labelFor(key) {
    var found = quizAspects().filter(function (a) { return a.key === key; })[0];
    return found ? found.label : key;
  }

  function renderQuiz(result) {
    var host = byId('ha-quiz-result');
    if (!host || !result || !Array.isArray(result.aspects)) return;
    clear(host);
    host.hidden = false;
    syncHint('ha-quiz-result', 'ha-quiz-empty');
    host.appendChild(el('p', 'mb-2', 'Điểm chung: ' + result.overall + '/100'));
    result.aspects.forEach(function (row) {
      var block = el('div', 'mb-2');
      block.appendChild(el('div', 'small fw-semibold', row.label + ': ' + row.score + '/100 · ' + row.level));
      block.appendChild(scoreBar(row.score));
      host.appendChild(block);
    });
    host.appendChild(el('p', 'small mt-2 mb-0',
      'Nên ưu tiên rèn luyện: ' + (result.focus || []).map(labelFor).join(', ') +
      '. Thế mạnh hiện tại: ' + labelFor(result.strongest) + '.'));
    host.appendChild(el('p', 'small text-muted mb-0',
      'Điểm phản ánh cảm nhận của bạn lúc này, không phải thước đo cố định — làm lại sau vài tuần để thấy thay đổi.'));
  }

  /* Bấm "Xem kết quả" mà còn câu chưa chọn mức thì bôi viền đỏ NGAY tại câu đó rồi cuộn tới
     câu đầu tiên thiếu (yêu cầu 28-12): một dòng chữ mô tả không chỉ ra được câu nào, và
     người dùng phải tự dò từng câu trong hai chục câu. */
  function markMissingQuestions(answers) {
    var form = byId('ha-quiz-form');
    if (!form || !form.querySelectorAll) return 0;
    var first = null;
    var count = 0;
    Array.prototype.forEach.call(form.querySelectorAll('.ha-question'), function (node) {
      var ok = answers[node.getAttribute('data-qid')] >= 1;
      if (node.classList) node.classList.toggle('ha-missing', !ok);
      node.setAttribute('aria-invalid', ok ? 'false' : 'true');
      if (!ok) {
        count += 1;
        if (!first) first = node;
      }
    });
    if (first && first.scrollIntoView) first.scrollIntoView({block: 'center', behavior: 'smooth'});
    return count;
  }

  function clearMissingQuestions() {
    var form = byId('ha-quiz-form');
    if (!form || !form.querySelectorAll) return;
    Array.prototype.forEach.call(form.querySelectorAll('.ha-question'), function (node) {
      if (node.classList) node.classList.remove('ha-missing');
      node.removeAttribute('aria-invalid');
    });
  }

  function submitQuiz() {
    var answers = collectAnswers();
    var questions = quizQuestions();
    var local = scoreLocal(answers, questions, quizAspects());
    if (local.error) { markMissingQuestions(answers); quizMessage(local.error, 'warning'); return; }
    clearMissingQuestions();
    function accept(result) {
      state.answers = answers;
      state.quiz = result;
      renderQuiz(result);
      showCoach();
      quizMessage('Đã chấm xong. Xem kết quả ở tab “Kết quả và Robot”.', 'success');
      showTab('ha-tab-results');
    }
    if (isDemo()) { accept(local); return; }
    postJson('/human-assessment/questionnaire', {answers: answers}).then(function (response) {
      var data = response.data || {};
      if (response.status === 200 && data.ok && data.questionnaire) accept(data.questionnaire);
      else quizMessage(data.message || 'Chưa chấm được. Bạn có thể thử lại.', 'danger');
    }).catch(function () {
      quizMessage('Không nối được tới máy chủ. Kiểm tra lại rồi thử lại.', 'danger');
    });
  }

  /* ----------------------------------------------------------- phân tích bài viết */

  function validateResult(data) {
    if (!data || data.ok !== true || !data.result) return null;
    var result = data.result;
    if ((result.scope !== 'own_content' && result.scope !== 'public_content') ||
        !Array.isArray(result.evidence) ||
        !result.evidence.length || result.evidence.length > 100 || !result.analysis ||
        !isPlainText(result.analysis.summary) || !isPlainText(result.analysis.limitations) ||
        !result.stats) return null;
    var byIdMap = Object.create(null);
    result.evidence.forEach(function (item) {
      if (!item || typeof item.id !== 'string' || !/^m\d{1,4}$/.test(item.id) ||
          byIdMap[item.id] || typeof item.text !== 'string') throw new Error('invalid evidence');
      byIdMap[item.id] = item;
    });
    function checkIds(ids) {
      if (!Array.isArray(ids) || !ids.length) throw new Error('missing citation');
      ids.forEach(function (id) { if (!byIdMap[id]) throw new Error('unknown citation'); });
    }
    var a = result.analysis;
    if (a.communication_style) {
      if (!isPlainText(a.communication_style.text)) throw new Error('invalid style');
      checkIds(a.communication_style.evidence_ids);
    }
    ['strengths', 'improvements', 'interests'].forEach(function (name) {
      if (!Array.isArray(a[name])) throw new Error('invalid list');
      a[name].forEach(function (row) {
        if (!row || !(isPlainText(row.title) || isPlainText(row.topic)) || !isPlainText(row.detail)) {
          throw new Error('invalid row');
        }
        checkIds(row.evidence_ids);
      });
    });
    result.byId = byIdMap;
    return result;
  }

  function formatDate(value) {
    if (!value) return '';
    var date = new Date(value);
    if (isNaN(date.getTime())) return String(value);
    return date.toLocaleString('vi-VN');
  }

  function citations(result, ids) {
    var box = el('div', 'mt-1');
    (ids || []).forEach(function (id) {
      var source = result.byId[id];
      if (!source) return;
      var snippet = source.text.length > 220 ? source.text.slice(0, 220) + '…' : source.text;
      box.appendChild(el('blockquote', 'ha-citation ha-content small mb-1', '“' + snippet + '”'));
      var meta = 'Mục ' + id + (source.time ? ' · ' + formatDate(source.time) : '');
      box.appendChild(el('p', 'ha-evidence-meta small mb-1', meta));
      var href = safeEvidenceUrl(source.url) ? guardHref(source.url) : '';
      if (href) {
        var link = el('a', 'small', 'Xem bài trên kênh của bạn');
        link.href = href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        box.appendChild(link);
      }
    });
    return box;
  }

  function section(host, title, rows, result, render) {
    if (!rows || !rows.length) return;
    host.appendChild(el('h3', 'h6 mt-3', title));
    rows.forEach(function (row) {
      var block = el('article', 'ha-observation mt-2');
      render(block, row);
      block.appendChild(citations(result, row.evidence_ids));
      host.appendChild(block);
    });
  }

  function statsLine(stats) {
    var bits = ['Số mục: ' + stats.count];
    if (stats.avg_chars) bits.push('dài trung bình ' + stats.avg_chars + ' ký tự (' + stats.avg_words + ' từ)');
    if (stats.per_week) bits.push('khoảng ' + stats.per_week + ' mục/tuần');
    if (typeof stats.top_hour === 'number') bits.push('hay viết lúc ' + (stats.top_hour < 10 ? '0' : '') + stats.top_hour + ':00');
    if (typeof stats.top_weekday === 'number') bits.push('nhiều nhất vào ' + WEEKDAYS[stats.top_weekday]);
    if (stats.first && stats.last) bits.push('từ ' + stats.first + ' đến ' + stats.last);
    return bits.join(' · ');
  }

  function renderAnalysis(data) {
    var result = validateResult(data);
    if (!result) throw new Error('invalid result');
    var host = byId('ha-results');
    if (!host) return result;
    clear(host);
    host.hidden = false;
    syncHint('ha-results', 'ha-results-empty');
    var a = result.analysis;
    host.appendChild(el('p', 'text-muted small',
      'Đã đọc ' + result.item_count + ' mục, AI nhận xét trên ' + result.analyzed_count + ' mục tiêu biểu.'));
    host.appendChild(el('p', 'small mb-2', 'Thói quen: ' + statsLine(result.stats)));
    host.appendChild(el('h3', 'h6 mt-2', 'Tóm tắt'));
    host.appendChild(el('p', 'ha-content', a.summary));
    if (a.communication_style) {
      host.appendChild(el('h3', 'h6 mt-3', 'Phong cách giao tiếp'));
      var style = el('article', 'ha-observation');
      style.appendChild(el('p', 'ha-content mb-1', a.communication_style.text));
      style.appendChild(citations(result, a.communication_style.evidence_ids));
      host.appendChild(style);
    }
    section(host, 'Điểm mạnh', a.strengths, result, function (block, row) {
      block.appendChild(el('p', 'fw-semibold mb-1', row.title));
      block.appendChild(el('p', 'ha-content mb-1', row.detail));
    });
    section(host, 'Điều nên cải thiện', a.improvements, result, function (block, row) {
      block.appendChild(el('p', 'fw-semibold mb-1', row.title));
      block.appendChild(el('p', 'ha-content mb-1', row.detail));
      if (row.tip) block.appendChild(el('p', 'small mb-1', 'Gợi ý: ' + row.tip));
    });
    var title = byId('ha-results-title');
    if (title) title.textContent = result.scope === 'public_content'
      ? 'Phân tích trang/kênh công khai' : 'Phân tích bài viết';
    section(host, result.scope === 'public_content' ? 'Chủ đề chính' : 'Chủ đề bạn quan tâm',
            a.interests, result, function (block, row) {
      block.appendChild(el('p', 'fw-semibold mb-1', row.topic));
      block.appendChild(el('p', 'ha-content mb-1', row.detail));
    });
    var details = el('details', 'mt-3');
    details.appendChild(el('summary', 'fw-semibold', 'Giới hạn của nhận xét'));
    details.appendChild(el('p', 'ha-content mt-2 small', a.limitations));
    host.appendChild(details);
    if (a.removed) {
      host.appendChild(el('p', 'small text-muted mt-2 mb-0',
        'Đã bỏ ' + a.removed + ' nhận xét không có dẫn chứng hợp lệ hoặc chạm tới chủ đề riêng tư.'));
    }
    return result;
  }

  function pollJob(jobId, attempts, onDone) {
    if (attempts >= MAX_POLLS) {
      showError('Việc xử lý kéo dài quá lâu. Bạn hãy thử lại.');
      return;
    }
    requestJson('/human-assessment?job_id=' + encodeURIComponent(jobId), {
      method: 'GET',
      credentials: 'same-origin',
      headers: {'X-Requested-With': 'fetch'}
    }).then(function (response) {
      var data = response.data || {};
      if (response.status === 202 && (data.status === 'queued' || data.status === 'running')) {
        showProgress(data.progress);
        window.setTimeout(function () { pollJob(jobId, attempts + 1, onDone); }, POLL_MS);
        return;
      }
      if (response.status === 200 && data.status === 'completed') {
        showProgress(data.progress);
        onDone(data);
        return;
      }
      showError(data.message || 'Không lấy được kết quả. Bạn có thể thử lại.');
      if (data.error === 'login_required' && window.authModalOpen) window.authModalOpen('/login', 'Đăng nhập');
    }).catch(function () {
      showError('Không nối được tới máy chủ. Kiểm tra lại rồi thử lại.');
    });
  }

  function startJob(request, onDone) {
    setBusy(true);
    clearStatus();
    if (window.AIWait && !window.AIWait.demoBlocked()) window.AIWait.show();
    request.then(function (response) {
      var data = response.data || {};
      if (response.status === 202 && data.job_id) {
        pollJob(data.job_id, 0, onDone);
        return;
      }
      if (response.status === 200 && data.ok && data.result) {
        onDone(data);
        return;
      }
      showError(data.message || 'Chưa thực hiện được. Bạn có thể thử lại sau ít phút.');
    }).catch(function () {
      showError('Không nối được tới máy chủ. Kiểm tra lại rồi thử lại.');
    });
  }

  function onAnalysisDone(data) {
    try {
      var result = renderAnalysis(data);
      state.analysis = {analysis: result.analysis, stats: result.stats, scope: result.scope};
      var planBtn = byId('ha-plan-btn');
      if (planBtn) planBtn.hidden = result.scope === 'public_content';
      finishWait();
      showCoach();
      showTab('ha-tab-results');
      setStatus('Đã phân tích xong. Hãy đọc cùng phần dẫn chứng và giới hạn.', 'success', false);
    } catch (err) {
      var host = byId('ha-results');
      if (host) { clear(host); host.hidden = true; syncHint('ha-results', 'ha-results-empty'); }
      showError('Kết quả không hợp lệ nên hệ thống không hiển thị. Bạn có thể thử lại.');
    }
  }

  function run(form) {
    if (!form || busy) return;
    var source = currentSource(form);
    var request;
    if (source === 'text') {
      var box = byId('ha-text');
      var text = box ? String(box.value || '') : '';
      if (!text.trim()) { setStatus('Hãy dán bài viết hoặc bình luận của bạn.', 'warning', false); return; }
      request = function () { return postJson('/human-assessment', {source: 'text', text: text}); };
    } else if (source === 'file') {
      var input = byId('ha-file');
      var file = input && input.files && input.files[0];
      if (!file) { setStatus('Hãy chọn tệp dữ liệu của bạn.', 'warning', false); return; }
      var limit = parseInt((root() && root().getAttribute('data-max-upload-mb')) || '20', 10);
      if (file.size > limit * 1024 * 1024) {
        setStatus('Tệp quá lớn; tối đa ' + limit + ' MB.', 'warning', false);
        return;
      }
      request = function () {
        var body = new window.FormData();
        body.append('source', 'file');
        body.append('csrf_token', csrf() || '');
        body.append('file', file, file.name);
        return requestJson('/human-assessment', {
          method: 'POST', credentials: 'same-origin',
          headers: {'X-Requested-With': 'fetch', 'X-CSRF-Token': csrf() || ''},
          body: body
        });
      };
    } else {
      var selected = platformField(form);
      var urlBox = byId('ha-account-url');
      var url = urlBox ? String(urlBox.value || '').trim() : '';
      var isPublic = source === 'public';
      var confirm = byId(isPublic ? 'ha-public-confirm' : 'ha-own-confirm');
      if (!confirm || !confirm.checked) {
        setStatus(isPublic
          ? 'Hãy đánh dấu ô xác nhận đây là trang/kênh công khai của tổ chức hoặc người của công chúng.'
          : 'Hãy đánh dấu ô “Tôi xác nhận đây là tài khoản/kênh của chính tôi”.', 'warning', false);
        return;
      }
      if (!selected || !url) { setStatus('Hãy chọn nền tảng và nhập địa chỉ trang/kênh.', 'warning', false); return; }
      if (url.length > MAX_URL_LENGTH) { setStatus('Địa chỉ quá dài; tối đa 2048 ký tự.', 'warning', false); return; }
      request = function () {
        var body = {source: isPublic ? 'public' : 'channel', platform: selected.value, url: url};
        if (isPublic) body.public_confirmed = true; else body.own_confirmed = true;
        return postJson('/human-assessment', body);
      };
    }
    lastAction = function () { startJob(request(), onAnalysisDone); };
    lastAction();
  }

  /* ----------------------------------------------------------- Robot huấn luyện */

  function currentReport() {
    return {answers: state.answers,
            analysis: state.analysis ? state.analysis.analysis : null,
            stats: state.analysis ? state.analysis.stats : null};
  }

  function showCoach() {
    var coach = byId('ha-coach');
    if (coach) coach.hidden = !(state.quiz || state.analysis);
  }

  function coachMessage(text, kind) {
    var msg = byId('ha-coach-msg');
    if (!msg) return;
    msg.hidden = !text;
    msg.className = 'small mb-2' + (text ? ' alert alert-' + (kind || 'info') + ' py-1 px-2' : '');
    msg.textContent = text || '';
  }

  function renderPlan(plan) {
    var host = byId('ha-plan');
    if (!host || !plan || !Array.isArray(plan.weeks)) throw new Error('invalid plan');
    clear(host);
    host.hidden = false;
    host.appendChild(el('h3', 'h6', plan.title || 'Kế hoạch 30 ngày'));
    plan.weeks.forEach(function (week) {
      var block = el('section', 'ha-observation mt-2');
      block.appendChild(el('p', 'fw-semibold mb-1', 'Tuần ' + week.week + ': ' + week.goal));
      if (week.focus) block.appendChild(el('p', 'small text-muted mb-1', 'Tập trung: ' + week.focus));
      var list = el('ul', 'small mb-1');
      (week.days || []).forEach(function (day) {
        list.appendChild(el('li', '', 'Ngày ' + day.day + ': ' + day.task));
      });
      block.appendChild(list);
      host.appendChild(block);
    });
    if (plan.note) host.appendChild(el('p', 'small mt-2 mb-0', plan.note));
  }

  function makePlan() {
    if (busy) return;
    if (!(state.quiz || state.analysis)) { coachMessage('Hãy có kết quả trước khi lập kế hoạch.', 'warning'); return; }
    coachMessage('', '');
    lastAction = function () {
      startJob(postJson('/human-assessment/plan', {report: currentReport()}), function (data) {
        try {
          renderPlan(data.result && data.result.plan);
          state.plan = data.result.plan;
          finishWait();
          setStatus('Robot đã lập xong kế hoạch 30 ngày.', 'success', false);
        } catch (err) {
          showError('Kế hoạch không hợp lệ nên hệ thống không hiển thị. Bạn có thể thử lại.');
        }
      });
    };
    lastAction();
  }

  function appendChat(role, text) {
    var log = byId('ha-chat-log');
    if (!log) return null;
    var line = el('div', 'ha-chat-msg ' + (role === 'user' ? 'ha-chat-user' : 'ha-chat-bot'));
    line.appendChild(el('div', 'small fw-semibold', role === 'user' ? 'Bạn' : 'Robot'));
    var body = el('div', 'ha-content', text);
    line.appendChild(body);
    log.appendChild(line);
    if (typeof log.scrollHeight === 'number') log.scrollTop = log.scrollHeight;
    return {line: line, body: body};
  }

  function sendChat() {
    if (busy) return;
    var input = byId('ha-chat-input');
    var message = input ? String(input.value || '').trim() : '';
    if (!message) return;
    if (!(state.quiz || state.analysis)) { coachMessage('Hãy có kết quả trước khi hỏi Robot.', 'warning'); return; }
    var demoText = window.AIWait ? window.AIWait.demoText() : '';
    if (demoText) { coachMessage(demoText, 'info'); return; }
    appendChat('user', message);
    if (input) input.value = '';
    var history = state.chat.slice(-MAX_CHAT_TURNS);
    setBusy(true);
    if (window.AIWait) window.AIWait.show();
    /* Bóng nói chờ lấy chữ từ AIWait.PLACEHOLDER_TEXT (khuôn chung của mọi chatbox). */
    var pending = appendChat('assistant', window.AIWait ? window.AIWait.PLACEHOLDER_TEXT : '…');
    function dropPending() {
      var log = byId('ha-chat-log');
      if (pending && log) log.removeChild(pending.line);
    }
    postJson('/human-assessment/chat', {report: currentReport(), history: history, message: message})
      .then(function (response) {
        var data = response.data || {};
        if (window.AIWait) window.AIWait.hide();
        setBusy(false);
        if (response.status === 200 && data.ok && typeof data.reply === 'string') {
          if (pending) pending.body.textContent = data.reply;
          state.chat.push({role: 'user', content: message});
          state.chat.push({role: 'assistant', content: data.reply});
          state.chat = state.chat.slice(-MAX_CHAT_TURNS);
          return;
        }
        dropPending();
        coachMessage(data.message || 'Robot chưa trả lời được. Bạn có thể thử lại.', 'danger');
      }).catch(function () {
        if (window.AIWait) window.AIWait.hide();
        setBusy(false);
        dropPending();
        coachMessage('Không nối được tới máy chủ. Kiểm tra lại rồi thử lại.', 'danger');
      });
  }

  /* ----------------------------------------------------------- lưu báo cáo + tiến bộ */

  function deltaText(value) {
    if (typeof value !== 'number') return '';
    if (value > 0) return ' (+' + value + ')';
    if (value < 0) return ' (' + value + ')';
    return ' (=)';
  }

  function renderHistory(data) {
    var host = byId('ha-history');
    var empty = byId('ha-history-empty');
    var clearAll = byId('ha-history-clear');
    if (!host) return;
    clear(host);
    var reports = (data && Array.isArray(data.reports)) ? data.reports : [];
    var progress = (data && Array.isArray(data.progress)) ? data.progress : [];
    if (empty) empty.hidden = reports.length > 0;
    if (clearAll) clearAll.hidden = reports.length === 0;
    if (progress.length) {
      host.appendChild(el('h3', 'h6', 'Điểm bảng tự trả lời theo thời gian'));
      var aspects = quizAspects();
      progress.forEach(function (row) {
        var block = el('div', 'ha-observation mt-2');
        block.appendChild(el('p', 'small fw-semibold mb-1',
          formatDate(row.created) + ' · điểm chung ' + row.overall + '/100'));
        aspects.forEach(function (a) {
          var score = row.scores ? row.scores[a.key] : null;
          if (typeof score !== 'number') return;
          block.appendChild(el('div', 'small', a.label + ': ' + score + deltaText(row.delta ? row.delta[a.key] : null)));
          block.appendChild(scoreBar(score));
        });
        host.appendChild(block);
      });
    }
    if (reports.length) {
      host.appendChild(el('h3', 'h6 mt-3', 'Báo cáo đã lưu'));
      reports.forEach(function (report) {
        var row = el('div', 'd-flex gap-2 align-items-start border-bottom py-2');
        var text = el('div', 'flex-grow-1 small');
        text.appendChild(el('div', 'fw-semibold', formatDate(report.created)));
        if (report.questionnaire) text.appendChild(el('div', '', 'Bảng tự trả lời: ' + report.questionnaire.overall + '/100'));
        if (report.summary) text.appendChild(el('div', 'ha-content text-muted', report.summary));
        row.appendChild(text);
        var remove = el('button', 'btn btn-outline-danger btn-sm ha-history-delete', 'Xóa');
        remove.type = 'button';
        remove.setAttribute('data-report-id', report.id);
        row.appendChild(remove);
        host.appendChild(row);
      });
    }
  }

  function loadHistory() {
    if (isDemo() || !byId('ha-history')) return;
    requestJson('/human-assessment/reports', {
      method: 'GET', credentials: 'same-origin', headers: {'X-Requested-With': 'fetch'}
    }).then(function (response) {
      if (response.status === 200 && response.data && response.data.ok) renderHistory(response.data);
    }).catch(function () { /* trang vẫn dùng được khi chưa đọc được lịch sử */ });
  }

  function saveReport() {
    if (busy) return;
    if (!(state.quiz || state.analysis)) { coachMessage('Chưa có kết quả để lưu.', 'warning'); return; }
    postJson('/human-assessment/reports', {report: currentReport()}).then(function (response) {
      var data = response.data || {};
      if (response.status === 200 && data.ok) {
        renderHistory(data);
        coachMessage(data.message || 'Đã lưu báo cáo.', 'success');
        return;
      }
      coachMessage(data.message || 'Chưa lưu được báo cáo.', 'danger');
    }).catch(function () {
      coachMessage('Không nối được tới máy chủ. Kiểm tra lại rồi thử lại.', 'danger');
    });
  }

  function deleteReports(body) {
    postJson('/human-assessment/reports/delete', body).then(function (response) {
      var data = response.data || {};
      if (response.status === 200 && data.ok) renderHistory(data);
      setStatus(data.message || 'Chưa xóa được báo cáo.', response.status === 200 && data.ok ? 'info' : 'danger', false);
    }).catch(function () {
      setStatus('Không nối được tới máy chủ. Kiểm tra lại rồi thử lại.', 'danger', false);
    });
  }

  /* ----------------------------------------------------------- nối dây */

  function syncSourcePanels(form) {
    var source = currentSource(form);
    if (!form || !form.querySelectorAll) return;
    Array.prototype.forEach.call(form.querySelectorAll('.ha-source-panel'), function (panel) {
      panel.hidden = (' ' + (panel.getAttribute('data-source') || '') + ' ').indexOf(' ' + source + ' ') < 0;
    });
    var isPublic = source === 'public';
    var own = byId('ha-own-confirm-row');
    var pub = byId('ha-public-confirm-row');
    if (own) own.hidden = isPublic;
    if (pub) pub.hidden = !isPublic;
    var label = byId('ha-url-label');
    if (label) label.textContent = isPublic ? 'Địa chỉ trang/kênh công khai' : 'Địa chỉ trang/kênh của bạn';
    var help = byId('ha-url-help');
    if (help) {
      if (!help.getAttribute('data-own')) help.setAttribute('data-own', help.textContent);
      help.textContent = isPublic
        ? 'Dán địa chỉ trang Facebook của tổ chức, kênh YouTube dạng /channel hoặc /@tên, hoặc tài khoản TikTok dạng /@tên của người của công chúng. Không nhập mật khẩu.'
        : help.getAttribute('data-own');
    }
    var input = byId('ha-account-url');
    if (input) input.placeholder = isPublic ? 'https://www.youtube.com/@ten-kenh-cong-khai'
      : (URL_HINT[(platformField(form) || {}).value] || input.placeholder);
  }

  doc.addEventListener('submit', function (event) {
    var form = event.target;
    if (!form) return;
    if (form.id === 'ha-form') { event.preventDefault(); run(form); }
    else if (form.id === 'ha-quiz-form') { event.preventDefault(); submitQuiz(); }
    else if (form.id === 'ha-chat-form') { event.preventDefault(); sendChat(); }
  });

  /* Chọn xong một câu là dấu đỏ của câu đó phải biến mất ngay, không chờ bấm lại nút. */
  doc.addEventListener('change', function (event) {
    var input = event.target;
    if (!input || !input.closest) return;
    var box = input.closest('.ha-question');
    if (!box || !box.classList) return;
    box.classList.remove('ha-missing');
    box.setAttribute('aria-invalid', 'false');
  });

  doc.addEventListener('click', function (event) {
    var target = event.target;
    if (!target) return;
    if (target.id === 'ha-retry') {
      event.preventDefault();
      if (lastAction && !busy) lastAction();
      return;
    }
    if (target.id === 'ha-plan-btn') { event.preventDefault(); makePlan(); return; }
    if (target.id === 'ha-save-btn') { event.preventDefault(); saveReport(); return; }
    if (target.id === 'ha-history-clear') {
      event.preventDefault();
      if (!window.confirm || window.confirm('Xóa tất cả báo cáo đã lưu? Không khôi phục được.')) {
        deleteReports({all: true});
      }
      return;
    }
    if (target.classList && target.classList.contains('ha-history-delete')) {
      event.preventDefault();
      deleteReports({id: target.getAttribute('data-report-id')});
    }
  });

  /* --- Mục "Kết nối nền tảng": máy báo đang thiếu gì, mở đúng trang của nền tảng,
         người dùng dán khóa; giá trị khóa không bao giờ hiện lại trên màn hình. --- */
  function setupHost() { return byId('ha-setup'); }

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
    var submit = byId('ha-submit');
    var form = byId('ha-form');
    if (!submit || !form) return;
    var help = byId('ha-submit-help');
    var src = currentSource(form);
    if (src !== 'channel' && src !== 'public') {
      if (!busy) submit.disabled = false;
      if (help) help.hidden = true;
      return;
    }
    var selected = platformField(form);
    var row = setupRow(selected ? selected.value : '');
    var ready = !!(row && row.getAttribute('data-ready') === '1');
    var confirm = byId(src === 'public' ? 'ha-public-confirm' : 'ha-own-confirm');
    var confirmed = !!(confirm && confirm.checked);
    if (!busy) submit.disabled = !(ready && confirmed);
    if (help) {
      help.hidden = ready && confirmed;
      if (!ready) {
        help.textContent = 'Kết nối ' + (row ? row.getAttribute('data-label') : 'nền tảng này') +
          ' chưa có khóa. Hãy bấm “Cài đặt” của nền tảng đó ở tab “Kết nối nền tảng”.';
      } else if (!confirmed) {
        help.textContent = src === 'public'
          ? 'Hãy đánh dấu ô xác nhận đây là trang/kênh công khai của tổ chức hoặc người của công chúng.'
          : 'Hãy đánh dấu ô xác nhận đây là tài khoản/kênh của chính bạn.';
      }
    }
  };

  doc.addEventListener('click', function (event) {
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

  doc.addEventListener('change', function (event) {
    var target = event.target;
    if (!target) return;
    if (target.name === 'platform') {
      applyPlatformHint(target);
      refreshGate();
    } else if (target.name === 'source') {
      syncSourcePanels(byId('ha-form'));
      refreshGate();
    } else if (target.id === 'ha-own-confirm' || target.id === 'ha-public-confirm') {
      refreshGate();
    }
  });

  syncSourcePanels(byId('ha-form'));
  refreshGate();
  if (bridged()) {
    // Lời "bản xem thử, chỉ có trong ứng dụng" không còn đúng khi trang chạy route thật qua cầu nối.
    var demoNote = byId('ha-demo-note');
    if (demoNote) demoNote.hidden = true;
  }
  loadHistory();

  /* Cho bộ thử nghiệm: chấm bảng hỏi phía trình duyệt cùng công thức với máy chủ. */
  window.HumanAssessment = {scoreLocal: scoreLocal};
})(window);
