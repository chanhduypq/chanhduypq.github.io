/* Trang "Định hướng nghề nghiệp và mưu sinh". Chữ từ máy chủ và người dùng luôn vẽ bằng textContent.
   Kết quả của thuật toán hiện ngay; phần lời của AI hỏi lại sau và chỉ gắn thêm vào. */
(function (window) {
  'use strict';

  var doc = window.document;
  var BASE = '/dinh-huong-nghe-nghiep';
  var POLL_MS = 2500;
  var MAX_POLLS = 240;
  var view = null;
  var busy = false;
  var waiting = '';

  function byId(id) { return doc.getElementById(id); }

  if (!byId('cn-root')) return;

  function el(tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }

  function safeLink(url, text) {
    var href = window.safeHref ? window.safeHref(url) : (/^https?:\/\//i.test(url) ? url : '');
    if (!href) return el('span', '', text);
    var a = el('a', '', text);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  }

  function money(value) { return String(value).replace('.', ',') + ' triệu'; }

  function status(text) {
    var node = byId('cn-status');
    node.hidden = !text;
    node.textContent = text || '';
    if (text) node.scrollIntoView({block: 'center'});
  }

  function show(tab) {
    var button = byId(tab);
    if (button && window.bootstrap && window.bootstrap.Tab) window.bootstrap.Tab.getOrCreateInstance(button).show();
  }

  function call(path, body) {
    var init = {headers: {'Accept': 'application/json', 'X-Requested-With': 'fetch'}};
    if (body !== undefined) {
      init.method = 'POST';
      init.headers['Content-Type'] = 'application/json';
      init.headers['X-CSRF-Token'] = byId('cn-root').getAttribute('data-csrf-token');
      init.body = JSON.stringify(body);
    }
    return window.fetch(BASE + path, init).then(function (res) {
      return res.json().catch(function () {
        throw new Error('Không kết nối được máy chủ. Bạn thử lại sau ít phút.');
      });
    }).then(function (data) {
      if (!data.ok && !data.status) throw new Error(data.message || 'Chưa làm được. Bạn thử lại nhé.');
      return data;
    });
  }

  /* ---------------------------------------------------------------- hồ sơ */

  function field(label, input) {
    var box = el('label', 'form-label', label);
    box.appendChild(input);
    return box;
  }

  function addJob(job) {
    job = job || {};
    var row = el('div', 'cn-job');
    var name = el('input', 'form-control'), income = el('input', 'form-control'), years = el('input', 'form-control');
    name.type = 'text'; name.maxLength = 120; name.placeholder = 'Ví dụ: công nhân may'; name.value = job.name || '';
    income.type = years.type = 'number'; income.min = years.min = '0'; income.step = years.step = '0.5';
    income.value = job.income || ''; years.value = job.years || '';
    name.dataset.part = 'name'; income.dataset.part = 'income'; years.dataset.part = 'years';
    var now = el('input'); now.type = 'checkbox'; now.dataset.part = 'current'; now.checked = !!job.current;
    var nowBox = el('label', 'form-label text-nowrap'); nowBox.appendChild(now);
    nowBox.appendChild(doc.createTextNode(' Đang làm'));
    var drop = el('button', 'btn btn-outline-secondary btn-sm', 'Bỏ');
    drop.type = 'button';
    drop.addEventListener('click', function () { row.remove(); });
    [field('Nghề', name), field('Triệu/tháng', income), field('Số năm', years), nowBox, drop]
      .forEach(function (n) { row.appendChild(n); });
    byId('cn-jobs').appendChild(row);
  }

  function readForm() {
    var jobs = [];
    byId('cn-jobs').querySelectorAll('.cn-job').forEach(function (row) {
      var get = function (part) { return row.querySelector('[data-part="' + part + '"]'); };
      if (get('name').value.trim()) {
        jobs.push({name: get('name').value.trim(), income: get('income').value, years: get('years').value,
                   current: get('current').checked});
      }
    });
    var education = byId('cn-form').querySelector('input[name="education"]:checked');
    return {age: byId('cn-age').value, target: byId('cn-target').value, residence: byId('cn-residence').value,
            hometown: byId('cn-hometown').value, successes: byId('cn-successes').value,
            failures: byId('cn-failures').value, education: education ? education.value : '', jobs: jobs};
  }

  function fillForm(profile) {
    ['age', 'target', 'residence', 'hometown', 'successes', 'failures'].forEach(function (key) {
      byId('cn-' + key).value = profile[key] || '';
    });
    var radio = byId('cn-form').querySelector('input[name="education"][value="' + Number(profile.education) + '"]');
    if (radio) radio.checked = true;
    clear(byId('cn-jobs'));
    (profile.jobs || []).forEach(addJob);
    if (!(profile.jobs || []).length) addJob();
  }

  /* ---------------------------------------------------------------- trò chuyện */

  function drawChat() {
    if (!byId('cn-log')) return;
    var log = byId('cn-log'), quick = byId('cn-quick');
    byId('cn-chat').hidden = !view;
    byId('cn-chat-empty').hidden = !!view;
    clear(log);
    clear(quick);
    if (!view) return;
    view.messages.forEach(function (m) {
      var bubble = el('div', 'cn-msg' + (m.role === 'user' ? ' cn-msg-user' : '') + (m.care ? ' cn-msg-care' : ''), m.text);
      if (m.ai) bubble.appendChild(el('div', 'cn-ai', m.ai));
      log.appendChild(bubble);
    });
    if (waiting) log.appendChild(el('p', 'small text-muted', waiting));
    var last = view.messages[view.messages.length - 1] || {};
    ((last.question || {}).options || []).forEach(function (option) {
      var button = el('button', 'cn-quick-btn', option.label);
      button.type = 'button';
      button.addEventListener('click', function () { send(option.label); });
      quick.appendChild(button);
    });
    log.scrollTop = log.scrollHeight;
  }

  function accept(data, done) {
    view = data.session;
    waiting = data.job_id ? (view.report ? 'AI đang viết thêm lời giải thích. Bạn cứ xem kết quả trước.'
                                         : 'AI đang viết thêm vài lời. Bạn cứ trả lời tiếp, không cần chờ.') : '';
    drawChat();
    drawResult();
    if (data.job_id) poll(data.job_id, view.id, 0);
    if (done) done();
  }

  function poll(jobId, sessionId, count) {
    if (count > MAX_POLLS) { waiting = ''; drawChat(); return; }
    window.setTimeout(function () {
      call('?job_id=' + encodeURIComponent(jobId)).then(function (job) {
        if (!view || view.id !== sessionId) return;
        if (job.status === 'running') { poll(jobId, sessionId, count + 1); return; }
        waiting = job.status === 'failed' ? (job.message || '') : '';
        return call('/sessions/' + sessionId).then(function (data) {
          if (!view || view.id !== sessionId) return;
          view = data.session;
          drawChat();
          drawResult();
        });
      }).catch(function () { waiting = ''; drawChat(); });
    }, POLL_MS);
  }

  function submit(path, body, done) {
    if (busy) return;
    busy = true;
    status('');
    if (window.AIWait) window.AIWait.show();
    byId('cn-submit').disabled = true;
    call(path, body).then(function (data) {
      if (window.AIWait) window.AIWait.hide();
      accept(data, done);
    }).catch(function (err) {
      if (window.AIWait) window.AIWait.hide();
      drawChat();
      status(err.message);
    })
      .finally(function () { busy = false; byId('cn-submit').disabled = false; });
  }

  function send(text) {
    text = String(text || '').trim();
    if (!text || !view || busy) return;
    var log = byId('cn-log');
    clear(byId('cn-quick'));
    log.appendChild(el('div', 'cn-msg cn-msg-user', text));
    log.appendChild(el('div', 'cn-msg', window.AIWait ? window.AIWait.PLACEHOLDER_TEXT : '…'));
    log.scrollTop = log.scrollHeight;
    var hadReport = JSON.stringify(view.report || null);
    submit('/chat', {id: view.id, text: text}, function () {
      byId('cn-input').value = '';
      if (view.report && JSON.stringify(view.report) !== hadReport) show('cn-tab-result');
    });
  }

  /* ---------------------------------------------------------------- kết quả */

  function range(card, target) {
    var top = Math.max(card.high, target || 0, 1) * 1.05;
    var pct = function (v) { return Math.min(100, v / top * 100) + '%'; };
    var bar = el('div', 'cn-range');
    var fill = el('span', 'cn-range-fill');
    fill.style.left = pct(card.start);
    fill.style.width = Math.max(1, (card.high - card.start) / top * 100) + '%';
    var mid = el('span', 'cn-range-mid');
    mid.style.left = pct(card.mid);
    bar.appendChild(fill);
    bar.appendChild(mid);
    if (target) {
      var goal = el('span', 'cn-range-target');
      goal.style.left = pct(target);
      bar.appendChild(goal);
    }
    var box = el('div');
    box.appendChild(bar);
    box.appendChild(el('div', 'small text-muted', 'Mới vào khoảng ' + money(card.start) + ', vững nghề khoảng ' +
      money(card.mid) + ', làm giỏi tới ' + money(card.high) + ' mỗi tháng' +
      (target ? '. Vạch cam là mức bạn mong: ' + money(target) : '')));
    return box;
  }

  function career(card, target, best) {
    var box = el('article', 'cn-card' + (best ? ' cn-best' : ''));
    box.appendChild(el('h4', 'h6 mb-1', card.name));
    box.appendChild(el('div', 'small text-muted', card.kind + ' · hợp ' + card.score + '/100 · vốn từ ' +
      (card.capital ? money(card.capital) : 'gần như không') + ' · học ' +
      (card.months ? 'chừng ' + card.months + ' tháng' : 'ngay khi làm') + ' · AI tác động ' + card.ai + '%'));
    box.appendChild(range(card, target));
    if (card.reasons.length) box.appendChild(el('p', 'mb-1', card.reasons.join('. ') + '.'));
    var step = el('p', 'mb-1');
    step.appendChild(el('strong', '', 'Bước đầu: '));
    step.appendChild(doc.createTextNode(card.first_step));
    box.appendChild(step);
    if (card.risk) {
      var risk = el('p', 'mb-0');
      risk.appendChild(el('strong', '', 'Coi chừng: '));
      risk.appendChild(doc.createTextNode(card.risk));
      box.appendChild(risk);
    }
    return box;
  }

  function list(items) {
    var ul = el('ul');
    items.forEach(function (t) { ul.appendChild(typeof t === 'string' ? el('li', '', t) : t); });
    return ul;
  }

  function drawResult() {
    var host = byId('cn-result');
    if (!host) return;
    var r = view && view.report;
    host.hidden = !r;
    byId('cn-result-empty').hidden = !!r;
    clear(host);
    if (!r) return;
    var target = view.profile.target;
    host.appendChild(el('h3', 'h5', 'Hướng nên thử trước: ' + r.best.name));
    host.appendChild(el('p', '', r.check));
    if (r.strengths.length) host.appendChild(el('p', '', 'Vốn sẵn có của bạn: ' + r.strengths.join('; ') + '.'));
    if (r.letter) {
      host.appendChild(el('h3', 'h6', 'Lời nhắn cho bạn (AI viết từ kết quả bên dưới)'));
      host.appendChild(el('div', 'cn-letter mb-3', r.letter));
    }
    r.buckets.forEach(function (b) {
      host.appendChild(el('h3', 'h5 mt-3 mb-0', b.title));
      host.appendChild(el('p', 'small text-muted', b.items.length ? b.note : 'Chưa có nghề nào đủ hợp ở chặng này.'));
      b.items.forEach(function (c) { host.appendChild(career(c, target, c.id === r.best.id)); });
    });
    host.appendChild(el('h3', 'h5 mt-3', 'Lộ trình'));
    r.plan.forEach(function (p) {
      host.appendChild(el('h4', 'h6', p.title));
      host.appendChild(list(p.steps));
    });
    host.appendChild(el('h3', 'h5 mt-3', 'Rút từ lần vấp trước'));
    host.appendChild(list(r.guards));
    if ((r.facts || []).length) {
      host.appendChild(el('h3', 'h5 mt-3', 'Bối cảnh kinh tế, việc làm'));
      host.appendChild(list(r.facts.map(function (f) {
        var li = el('li', '', f.label + ': ' + f.value + ' ' + f.unit + ' (' + f.period + '). Nguồn: ');
        li.appendChild(safeLink(f.url, f.source));
        return li;
      })));
    }
    if ((r.news || []).length) {
      host.appendChild(el('h3', 'h5 mt-3', 'Tin gần đây có liên quan'));
      host.appendChild(list(r.news.map(function (n) {
        var li = el('li');
        li.appendChild(safeLink(n.url, n.title));
        li.appendChild(doc.createTextNode(' (' + n.source + ')'));
        return li;
      })));
    }
    host.appendChild(el('p', 'small text-muted mt-3', 'Điểm hợp và mức thu nhập là ước tính của ứng dụng. Điểm tác động ' +
      'của AI lấy từ nghiên cứu của ILO năm 2025 (Working Paper 140).'));
  }

  /* ---------------------------------------------------------------- lần trước */

  function drawHistory() {
    var host = byId('cn-history');
    if (!host) return;
    call('/sessions').then(function (data) {
      clear(host);
      byId('cn-history-empty').hidden = data.items.length > 0;
      data.items.forEach(function (item) {
        var row = el('div', 'cn-card d-flex flex-wrap gap-2 align-items-center');
        row.appendChild(el('div', 'flex-grow-1', item.when + ' · ' + item.jobs + (item.best ? ' → ' + item.best : '')));
        var open = el('button', 'btn btn-outline-primary btn-sm', 'Mở lại');
        open.type = 'button';
        open.addEventListener('click', function () {
          call('/sessions/' + item.id).then(function (got) {
            fillForm(got.session.profile);
            accept(got);
            show(got.session.report ? 'cn-tab-result' : 'cn-tab-chat');
          }).catch(function (err) { status(err.message); });
        });
        var drop = el('button', 'btn btn-outline-danger btn-sm', 'Xóa');
        drop.type = 'button';
        drop.addEventListener('click', function () {
          if (!window.confirm('Xóa hẳn lần trò chuyện này?')) return;
          call('/sessions/' + item.id + '/delete', {}).then(function () {
            if (view && view.id === item.id) { view = null; waiting = ''; drawChat(); drawResult(); }
            drawHistory();
          }).catch(function (err) { status(err.message); });
        });
        row.appendChild(open);
        row.appendChild(drop);
        host.appendChild(row);
      });
    }).catch(function () { /* chưa đăng nhập hoặc máy chủ tắt: để trống */ });
  }

  /* ---------------------------------------------------------------- nối nút */

  if (byId('cn-form')) {
    addJob();
    byId('cn-add-job').addEventListener('click', function () { addJob(); });
    byId('cn-form').addEventListener('submit', function (event) {
      event.preventDefault();
      submit('/start', readForm(), function () { show('cn-tab-chat'); });
    });
  }
  if (byId('cn-chat-form')) {
    byId('cn-chat-form').addEventListener('submit', function (event) {
      event.preventDefault();
      send(byId('cn-input').value);
    });
    byId('cn-ok').addEventListener('click', function () { send('OK'); });
  }
  if (byId('cn-tab-history')) byId('cn-tab-history').addEventListener('shown.bs.tab', drawHistory);
})(window);
