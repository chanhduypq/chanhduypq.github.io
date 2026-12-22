/* "Đầu tư tài chính" — các tab Thị trường / Phân tích mã / Kế hoạch / Nguồn dữ liệu.
   Dữ liệu từ /dau-tu-tai-chinh/market*, /plan/*. Mọi chữ động ghi bằng textContent. */
(function (window) {
  'use strict';
  if (window.__investmentMarketWired) return;
  window.__investmentMarketWired = true;

  var doc = window.document;
  var BASE = '/dau-tu-tai-chinh';
  var CLASS_LABEL = {gold: 'Vàng', forex: 'Tỷ giá ngoại tệ (Vietcombank)', crypto: 'Tiền mã hóa',
    fund: 'Chứng chỉ quỹ mở', stock: 'Cổ phiếu', index: 'Chỉ số'};
  var STATUS = {ok: ['bg-success', 'Thành công'], empty: ['bg-secondary', 'Không có dữ liệu mới'],
    unavailable: ['bg-warning text-dark', 'Không truy cập được'], error: ['bg-danger', 'Lỗi']};
  var guardHref = window.safeHref || function (u) {
    return /^https?:\/\//i.test(String(u == null ? '' : u).trim()) ? String(u).trim() : '';
  };
  var busy = false, polls = 0;

  function $(id) { return doc.getElementById(id); }
  function demo() { return !!window.DEMO_TRACKING_URL; }
  function token() {
    var n = $('investment-csrf'); if (n && n.value) return n.value;
    var f = $('investment-holding-form'); return f ? (f.getAttribute('data-csrf-token') || '') : '';
  }
  function el(tag, cls, text) {
    var n = doc.createElement(tag); if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }
  function money(v) {
    if (v === null || v === undefined || v === '' || isNaN(v)) return '—';
    var n = Number(v), a = Math.abs(n);
    if (a >= 1e9) return (n / 1e9).toFixed(2).replace('.', ',') + ' tỷ';
    if (a >= 1e6) return (n / 1e6).toFixed(2).replace('.', ',') + ' tr';
    return n.toLocaleString('vi-VN', {maximumFractionDigits: a < 10 ? 4 : 2});
  }
  function pct(v) {
    if (v === null || v === undefined || isNaN(v)) return '—';
    return (v > 0 ? '+' : '') + Number(v).toFixed(1).replace('.', ',') + '%';
  }
  function pctCell(v) {
    var s = el('span', v > 0 ? 'text-success' : (v < 0 ? 'text-danger' : ''), pct(v));
    return s;
  }
  function say(box, text, cls) { box.textContent = ''; box.appendChild(el('p', 'small ' + (cls || 'text-muted'), text)); }
  function status(text, kind) {
    var s = $('investment-status'); if (!s) return;
    s.hidden = false; s.className = 'mt-3 mb-2 alert alert-' + (kind || 'info'); s.textContent = text;
  }

  function req(method, url, body) {
    if (demo()) return Promise.reject(new Error('Trang web này chỉ hiển thị giao diện; dữ liệu thị trường chạy trong ứng dụng.'));
    var opt = {method: method, credentials: 'same-origin',
      headers: {'X-Requested-With': 'fetch', 'X-CSRF-Token': token()}};
    if (body) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    return window.fetch(url, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok || d.ok === false) {
          var e = new Error(d.message || 'Có lỗi xảy ra. Vui lòng thử lại sau.'); e.status = r.status; throw e;
        }
        return d;
      });
    });
  }

  function table(headers, rows) {
    var t = el('table', 'table table-sm table-bordered align-middle small mb-2');
    var tr = el('tr');
    headers.forEach(function (h) { tr.appendChild(el('th', '', h)); });
    var th = el('thead'); th.appendChild(tr); t.appendChild(th);
    var tb = el('tbody');
    rows.forEach(function (cells) {
      var r = el('tr');
      cells.forEach(function (c) {
        var td = el('td');
        if (c && c.nodeType) td.appendChild(c); else td.textContent = (c === null || c === undefined) ? '' : String(c);
        r.appendChild(td);
      });
      tb.appendChild(r);
    });
    t.appendChild(tb);
    return t;
  }

  function spark(values) {
    var NS = 'http://www.w3.org/2000/svg';
    var svg = doc.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 300 60'); svg.setAttribute('width', '300'); svg.setAttribute('height', '60');
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Biểu đồ giá đóng cửa');
    if (!values || values.length < 2) return svg;
    var lo = Math.min.apply(null, values), hi = Math.max.apply(null, values), span = (hi - lo) || 1;
    var pts = values.map(function (v, i) {
      return (i * 300 / (values.length - 1)).toFixed(1) + ',' + (56 - (v - lo) / span * 52).toFixed(1);
    }).join(' ');
    var line = doc.createElementNS(NS, 'polyline');
    line.setAttribute('points', pts); line.setAttribute('fill', 'none');
    line.setAttribute('stroke', values[values.length - 1] >= values[0] ? '#198754' : '#dc3545');
    line.setAttribute('stroke-width', '1.6');
    svg.appendChild(line);
    return svg;
  }

  /* ------------------------------------------------------------------ Thị trường */
  function renderMarket(d) {
    var up = $('investment-market-updated');
    if (up) up.textContent = d.last_updated ? 'Cập nhật lần cuối: ' + d.last_updated.replace('T', ' ') + ' (UTC)' : 'Chưa cập nhật lần nào.';
    var gold = $('investment-market-gold');
    if (gold) {
      gold.textContent = '';
      var g = d.gold_premium;
      if (g) gold.appendChild(el('div', 'alert alert-info small py-2',
        'Vàng SJC bán ' + money(g.sjc_sell) + '/lượng; vàng thế giới quy đổi ' + money(g.world_per_luong) +
        '/lượng → SJC cao hơn ' + money(g.premium) + ' (' + pct(g.premium_pct) + '). Chênh lệch càng lớn, rủi ro khi giá trong nước hội tụ về giá thế giới càng cao.'));
    }
    var watch = $('investment-market-watch');
    if (watch) {
      watch.textContent = '';
      var wm = d.watch_metrics || [];
      if (!wm.length) say(watch, 'Theo dõi: ' + (d.watchlist || []).join(', ') + '. Chưa có dữ liệu giá — bấm "Cập nhật dữ liệu".');
      else watch.appendChild(table(['Mã', 'Giá', '1 tuần', '1 tháng', '1 năm', 'RSI14', 'Biến động/năm', 'Xu hướng', ''],
        wm.map(function (m) {
          var open = el('button', 'btn btn-link btn-sm p-0', 'Phân tích');
          open.type = 'button'; open.addEventListener('click', function () { openAsset(m.symbol); });
          var rm = el('button', 'btn btn-link btn-sm p-0 text-danger ms-2', 'Bỏ');
          rm.type = 'button'; rm.addEventListener('click', function () { watchSet(m.symbol, false); });
          var cell = el('span'); cell.appendChild(open); cell.appendChild(rm);
          return [m.symbol, money(m.last), pctCell(m.r1w), pctCell(m.r1m), pctCell(m.r1y),
                  m.rsi14 === null ? '—' : String(m.rsi14).replace('.', ','), m.volatility === null ? '—' : String(m.volatility).replace('.', ',') + '%', m.trend, cell];
        })));
    }
    var box = $('investment-market-quotes');
    if (box) {
      box.textContent = '';
      var groups = {};
      (d.quotes || []).forEach(function (q) {
        if (q.asset_class === 'stock' || q.asset_class === 'index') return;
        (groups[q.asset_class] = groups[q.asset_class] || []).push(q);
      });
      ['gold', 'forex', 'fund', 'crypto'].forEach(function (k) {
        var rows = groups[k]; if (!rows) return;
        box.appendChild(el('h3', 'h6 mt-3', CLASS_LABEL[k]));
        if (k === 'fund') {
          rows.sort(function (a, b) { return ((b.extra || {}).r12m || -999) - ((a.extra || {}).r12m || -999); });
          box.appendChild(table(['Quỹ', 'Loại', 'NAV', '1 tháng', '6 tháng', '12 tháng'], rows.map(function (q) {
            var x = q.extra || {};
            return [q.symbol + ' — ' + q.name, x.type || '', money(q.price), pctCell(x.r1m), pctCell(x.r6m), pctCell(x.r12m)];
          })));
        } else {
          box.appendChild(table(['Tên', 'Mua vào', 'Bán ra / giá', 'Thay đổi', 'Đơn vị', 'Nguồn'], rows.map(function (q) {
            return [q.name || q.symbol, q.buy != null && q.sell != null ? money(q.buy) : '—',
                    money(q.sell != null ? q.sell : q.price), pctCell(q.change_pct), q.unit, q.source_name];
          })));
        }
      });
      if (!box.childNodes.length) say(box, 'Chưa có dữ liệu — bấm "Cập nhật dữ liệu".');
    }
    renderNews(d.news || []);
    renderRuns(d.runs || []);
    var dl = $('investment-asset-list');
    if (dl) {
      dl.textContent = '';
      var seen = {};
      (d.symbols || []).concat((d.quotes || []).map(function (q) { return q.symbol; })).forEach(function (s) {
        if (seen[s]) return; seen[s] = 1; var o = el('option'); o.value = s; dl.appendChild(o);
      });
    }
  }

  function renderNews(items) {
    var box = $('investment-market-news'); if (!box) return;
    box.textContent = '';
    if (!items.length) { say(box, 'Chưa có tin.'); return; }
    items.slice(0, 30).forEach(function (n) {
      var item = el('div', 'list-group-item small');
      var href = guardHref(n.url);
      var a = el('a', '', n.title); a.href = href || '#'; a.target = '_blank'; a.rel = 'noopener nofollow';
      item.appendChild(a);
      item.appendChild(el('div', 'text-muted', (n.source_name || '') + ' · ' + String(n.published_at || '').slice(0, 16).replace('T', ' ')));
      box.appendChild(item);
    });
  }

  function renderRuns(runs) {
    var box = $('investment-market-runs'); if (!box) return;
    box.textContent = '';
    if (!runs.length) { say(box, 'Chưa có lượt cập nhật nào.'); return; }
    box.appendChild(table(['Nguồn', 'Kết quả', 'Số dòng', 'Ghi chú', 'Thời điểm'], runs.map(function (r) {
      var st = STATUS[r.status] || STATUS.error;
      return [r.source_name, el('span', 'badge ' + st[0], st[1]), r.items_saved, r.message,
              String(r.finished_at || r.started_at || '').slice(0, 16).replace('T', ' ')];
    })));
  }

  function loadMarket() {
    if (demo()) { say($('investment-market-quotes'), 'Trang web này chỉ hiển thị giao diện; dữ liệu thị trường chạy trong ứng dụng.', 'text-warning'); return; }
    req('GET', BASE + '/market').then(renderMarket).catch(function (e) { say($('investment-market-quotes'), e.message, 'text-danger'); });
  }

  function poll() {
    polls += 1;
    req('GET', BASE + '/market/refresh_status').then(function (d) {
      if (d.running && polls < 120) { window.setTimeout(poll, 4000); return; }
      var btn = $('investment-market-refresh'); if (btn) btn.disabled = false;
      var ok = (d.runs || []).filter(function (r) { return r.status === 'ok'; }).length;
      status('Đã cập nhật: ' + ok + '/' + (d.runs || []).length + ' nguồn lấy được dữ liệu.', ok ? 'success' : 'warning');
      loadMarket();
    }).catch(function () { window.setTimeout(poll, 6000); });
  }

  function refresh() {
    var btn = $('investment-market-refresh');
    req('POST', BASE + '/market/refresh', {}).then(function () {
      if (btn) btn.disabled = true; polls = 0;
      status('Đang lấy dữ liệu từ các nguồn (nghỉ giữa các lượt để lịch sự với máy chủ nguồn, có thể mất vài phút)…', 'info');
      window.setTimeout(poll, 3000);
    }).catch(function (e) { status(e.message, 'warning'); });
  }

  function watchSet(symbol, add) {
    req('POST', BASE + '/market/watch', {symbol: symbol, add: add}).then(function () {
      status(add ? 'Đã thêm ' + symbol + ' vào danh sách theo dõi. Bấm "Cập nhật dữ liệu" để lấy giá.' : 'Đã bỏ ' + symbol + '.', 'success');
      loadMarket();
    }).catch(function (e) { status(e.message, 'warning'); });
  }

  /* ------------------------------------------------------------------ AI (bản tin / phân tích mã) */
  function runAI(url, body, out, btn) {
    if (busy) return;
    if (demo()) { out.hidden = false; out.textContent = window.AIWait ? window.AIWait.demoText() : 'Chỉ chạy trong ứng dụng.'; return; }
    busy = true; btn.disabled = true; out.hidden = false;
    out.textContent = window.AIWait ? window.AIWait.PLACEHOLDER_TEXT : 'Đang phân tích…';
    if (window.AIWait) window.AIWait.show();
    function unlock() { busy = false; btn.disabled = false; if (window.AIWait) window.AIWait.hide(); }
    if (!window.AiStream) {
      req('POST', url, body).then(function (d) { unlock(); out.textContent = d.answer + '\n\n— ' + (d.disclaimer || ''); })
        .catch(function (e) { unlock(); out.textContent = e.message; });
      return;
    }
    body.stream = 1;
    window.AiStream.run({
      url: url, headers: {'X-CSRF-Token': token()}, body: body, target: out, raw: true, wait: false,
      onDelta: function () { if (window.AIWait) window.AIWait.hide(); },
      onDone: function (text, meta) {
        unlock();
        if (!meta || meta.ok === false) { out.textContent = (meta && meta.message) || 'Chưa nhận được phân tích.'; return; }
        out.textContent = (meta.answer || text || '') + '\n\n— ' + (meta.disclaimer || '');
      },
      onError: function (msg) { unlock(); out.textContent = msg || 'Chưa nhận được phân tích.'; }
    });
  }

  function openAsset(symbol) {
    var input = $('investment-asset-symbol'); if (input) input.value = symbol;
    var tab = $('investment-tab-asset');
    if (tab && window.bootstrap && window.bootstrap.Tab) window.bootstrap.Tab.getOrCreateInstance(tab).show();
    else if (tab) tab.click();
    loadAsset();
  }

  function loadAsset() {
    var sym = String(($('investment-asset-symbol') || {}).value || '').trim().toUpperCase();
    var out = $('investment-asset-out'); if (!out) return;
    if (!sym) { say(out, 'Nhập mã trước.', 'text-warning'); return; }
    say(out, 'Đang tải…');
    req('GET', BASE + '/market/asset/' + encodeURIComponent(sym)).then(function (d) {
      out.textContent = '';
      var m = d.metrics, q = d.quote;
      if (!m && !q) { say(out, 'Chưa có dữ liệu của ' + sym + '. Thêm mã ở tab Thị trường rồi bấm Cập nhật.', 'text-warning'); return; }
      if (d.spark && d.spark.length > 1) out.appendChild(spark(d.spark));
      if (q) out.appendChild(el('p', 'small mb-1', (q.name || q.symbol) + ': ' + money(q.sell != null ? q.sell : q.price) + ' ' + (q.unit || '') + ' · ' + q.source_name));
      if (m) {
        out.appendChild(table(['Chỉ báo', 'Giá trị'], [
          ['Giá gần nhất (' + m.day + ')', money(m.last)],
          ['Lợi suất 1 tuần / 1 tháng / 3 tháng', pct(m.r1w) + ' / ' + pct(m.r1m) + ' / ' + pct(m.r3m)],
          ['Lợi suất 6 tháng / 1 năm', pct(m.r6m) + ' / ' + pct(m.r1y)],
          ['Biến động năm hóa', m.volatility === null ? '—' : m.volatility + '%'],
          ['Sụt giảm tối đa trong 1 năm', m.max_drawdown + '%'],
          ['Đỉnh / đáy 52 tuần', money(m.high_52w) + ' / ' + money(m.low_52w) + ' (cách đỉnh ' + pct(m.from_high_pct) + ')'],
          ['MA20 / MA50 / MA200', money(m.ma20) + ' / ' + money(m.ma50) + ' / ' + money(m.ma200)],
          ['RSI14', m.rsi14 === null ? '—' : m.rsi14],
          ['Xu hướng', m.trend],
          ['Tín hiệu', (m.signals || []).join('; ') || 'Không có tín hiệu đặc biệt']
        ]));
      }
      if ((d.news || []).length) {
        out.appendChild(el('p', 'small fw-semibold mb-1', 'Tin liên quan:'));
        var ul = el('ul', 'small');
        d.news.forEach(function (n) {
          var li = el('li'); var a = el('a', '', n.title); a.href = guardHref(n.url) || '#'; a.target = '_blank'; a.rel = 'noopener nofollow';
          li.appendChild(a); ul.appendChild(li);
        });
        out.appendChild(ul);
      }
    }).catch(function (e) { say(out, e.message, 'text-danger'); });
  }

  /* ------------------------------------------------------------------ Kế hoạch */
  function goal() {
    var body = {};
    Array.prototype.forEach.call(doc.querySelectorAll('#investment-goal-form [data-goal]'), function (n) {
      if (String(n.value).trim() !== '') body[n.getAttribute('data-goal')] = n.value;
    });
    var out = $('investment-goal-out');
    if (demo()) { say(out, 'Chỉ chạy trong ứng dụng.', 'text-warning'); return; }
    req('POST', BASE + '/plan/goal', body).then(function (d) {
      var r = d.result; out.textContent = '';
      var msg = 'Sau ' + r.years + ' năm: ' + money(r.future_value) + ' (đã góp ' + money(r.contributed) + ', lãi ' + money(r.gain) +
        '). Sức mua tương đương hôm nay: ' + money(r.real_value) + '.';
      if (r.monthly_needed !== null && r.goal) msg += ' Để đạt ' + money(r.goal) + ' cần góp khoảng ' + money(r.monthly_needed) + '/tháng.';
      if (r.rule_of_72) msg += ' Với ' + r.rate_pct + '%/năm, tiền tăng gấp đôi sau khoảng ' + r.rule_of_72 + ' năm.';
      out.appendChild(el('div', 'alert alert-success small py-2', msg));
      out.appendChild(table(['Kịch bản', 'Lợi suất/năm', 'Giá trị cuối kỳ', 'Sau lạm phát'], r.scenarios.map(function (s) {
        return [s.label, s.rate_pct + '%', money(s.value), money(s.real_value)];
      })));
    }).catch(function (e) { say(out, e.message, 'text-danger'); });
  }

  function rebalance() {
    var out = $('investment-rebalance-out');
    if (demo()) { say(out, 'Chỉ chạy trong ứng dụng.', 'text-warning'); return; }
    var owner = $('investment-owner-filter');
    req('POST', BASE + '/plan/rebalance', {profile: $('investment-profile').value,
      extra_cash: $('investment-extra-cash').value || 0, owner_name: owner ? owner.value : ''}).then(function (d) {
      var r = d.result; out.textContent = '';
      if (!r.total) { say(out, 'Danh mục chưa có giá trị — thêm khoản nắm giữ hoặc nhập tiền mới muốn đầu tư.', 'text-warning'); return; }
      out.appendChild(el('p', 'small mb-1', 'Mẫu "' + r.label + '": ' + r.note + ' Tổng tính toán: ' + money(r.total) + '.'));
      out.appendChild(table(['Lớp tài sản', 'Hiện có', 'Tỷ trọng hiện tại', 'Mục tiêu', 'Cần mua thêm (+) / giảm bớt (−)'], r.rows.map(function (x) {
        return [x.label, money(x.current_value), String(x.current_pct).replace('.', ',') + '%', x.target_pct + '%',
                el('span', x.delta > 0 ? 'text-success' : (x.delta < 0 ? 'text-danger' : ''), (x.delta > 0 ? '+' : '') + money(x.delta))];
      })));
    }).catch(function (e) { say(out, e.message, 'text-danger'); });
  }

  /* ------------------------------------------------------------------ nối sự kiện */
  function on(id, fn) { var n = $(id); if (n) n.addEventListener('click', fn); }
  function start() {
    if (!$('investment-pane-market')) return;
    on('investment-market-refresh', refresh);
    on('investment-market-brief', function () { runAI(BASE + '/market/brief', {}, $('investment-market-brief-out'), $('investment-market-brief')); });
    on('investment-watch-add', function () {
      var v = String(($('investment-watch-symbol') || {}).value || '').trim().toUpperCase();
      if (v) watchSet(v, true);
    });
    on('investment-asset-load', loadAsset);
    on('investment-asset-ask', function () {
      var sym = String(($('investment-asset-symbol') || {}).value || '').trim().toUpperCase();
      if (!sym) { say($('investment-asset-out'), 'Nhập mã trước.', 'text-warning'); return; }
      runAI(BASE + '/market/ask', {symbol: sym, question: ($('investment-asset-question') || {}).value || ''},
            $('investment-asset-ai'), $('investment-asset-ask'));
    });
    on('investment-goal-btn', goal);
    on('investment-rebalance-btn', rebalance);
    on('investment-apply-prices', function () {
      req('POST', BASE + '/market/apply', {}).then(function (d) {
        status('Đã áp giá thị trường cho ' + d.updated + ' khoản. Tải lại danh mục để xem lãi/lỗ mới.', 'success');
        var f = $('investment-filter-btn'); if (f) f.click();
      }).catch(function (e) { status(e.message, 'warning'); });
    });
    /* Các ô mới nằm TRONG form "Thêm khoản": Enter ở đây không được nộp form thêm khoản. */
    ['investment-pane-market', 'investment-pane-asset', 'investment-pane-plan'].forEach(function (id) {
      var pane = $(id); if (!pane) return;
      pane.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Enter' || ev.target.tagName === 'TEXTAREA') return;
        ev.preventDefault();
        if (ev.target.id === 'investment-watch-symbol') $('investment-watch-add').click();
        else if (ev.target.id === 'investment-asset-symbol') loadAsset();
        else if (ev.target.closest && ev.target.closest('#investment-goal-form')) goal();
      });
    });
    loadMarket();
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})(window);
