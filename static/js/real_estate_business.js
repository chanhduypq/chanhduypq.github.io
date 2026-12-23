/* Tab "Kinh doanh & đầu tư" của trang Bất động sản: bảng giá/m², săn tin dưới giá, tính lợi
   nhuận thương vụ, AI thẩm định và AI viết tin đăng. Mọi chữ động ghi bằng textContent. */
(function (window) {
  'use strict';
  if (window.__realEstateBizWired) return;
  window.__realEstateBizWired = true;

  var doc = window.document;
  var BASE = '/bat-dong-san/business';
  var guardHref = window.safeHref || function (u) {
    return /^https?:\/\//i.test(String(u == null ? '' : u).trim()) ? String(u).trim() : '';
  };
  var busy = false;

  function $(id) { return doc.getElementById(id); }
  // Cầu nối ứng dụng (static/js/app_bridge.js, 23-12): cả năm công cụ chạy trên máy như ứng dụng.
  function demo() { return !!window.DEMO_TRACKING_URL && !(window.AppBridge && window.AppBridge.on()); }
  function token() { var n = $('real-estate-csrf'); return n ? n.value : ''; }

  function vnd(v) {
    if (v === null || v === undefined || v === '' || isNaN(v)) return '—';
    var n = Number(v), a = Math.abs(n);
    if (a >= 1e9) return (n / 1e9).toFixed(2).replace('.', ',') + ' tỷ';
    if (a >= 1e6) return Math.round(n / 1e6).toLocaleString('vi-VN') + ' triệu';
    return Math.round(n).toLocaleString('vi-VN') + ' đ';
  }
  function pct(v) { return (v === null || v === undefined) ? '—' : String(v).replace('.', ',') + '%'; }

  function say(box, text, cls) {
    box.textContent = '';
    var p = doc.createElement('p'); p.className = 'small ' + (cls || 'text-muted'); p.textContent = text;
    box.appendChild(p);
  }

  function req(method, url, body) {
    var opt = {method: method, credentials: 'same-origin',
      headers: {'X-Requested-With': 'fetch', 'X-CSRF-Token': token()}};
    if (body) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    return window.fetch(url, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok || d.ok === false) throw new Error(d.message || 'Có lỗi xảy ra. Vui lòng thử lại sau.');
        return d;
      });
    });
  }

  function table(headers, rows) {
    var t = doc.createElement('table'); t.className = 'table table-sm table-bordered align-middle small';
    var tr = doc.createElement('tr');
    headers.forEach(function (h) { var th = doc.createElement('th'); th.textContent = h; tr.appendChild(th); });
    var thead = doc.createElement('thead'); thead.appendChild(tr); t.appendChild(thead);
    var tb = doc.createElement('tbody');
    rows.forEach(function (cells) {
      var r = doc.createElement('tr');
      cells.forEach(function (c) {
        var td = doc.createElement('td');
        if (c && c.nodeType) td.appendChild(c); else td.textContent = c == null ? '' : String(c);
        r.appendChild(td);
      });
      tb.appendChild(r);
    });
    t.appendChild(tb);
    return t;
  }

  function demoGuard(box) {
    if (!demo()) return false;
    say(box, 'Trang web này chỉ hiển thị giao diện; công cụ chạy trong ứng dụng.', 'text-warning');
    return true;
  }

  /* ---------------------------------------------------------------- 1. bảng giá */
  function loadMarket() {
    var box = $('re-biz-market'); if (!box || demoGuard(box)) return;
    say(box, 'Đang tính…');
    var q = '?kind=' + encodeURIComponent($('re-biz-market-kind').value || 'ban') +
            '&province=' + encodeURIComponent($('re-biz-market-province').value || '');
    req('GET', BASE + '/market' + q).then(function (d) {
      if (!(d.rows || []).length) { say(box, 'Chưa đủ tin có giá và diện tích để lập bảng (cần ≥ 3 tin mỗi nhóm). Bấm "Cập nhật" ở tab Nguồn & cập nhật để quét thêm.'); return; }
      box.textContent = '';
      box.appendChild(table(['Tỉnh/thành', 'Loại', 'Số tin', 'Giá/m² trung vị', 'Khoảng giữa (P25–P75)', 'Giá căn trung vị'],
        d.rows.map(function (r) {
          return [r.province, r.label, r.count, vnd(r.median_m2), vnd(r.p25_m2) + ' – ' + vnd(r.p75_m2), vnd(r.median_price)];
        })));
    }).catch(function (e) { say(box, e.message, 'text-danger'); });
  }

  /* ---------------------------------------------------------------- 2. tin dưới giá */
  function pickDeal(d) {
    $('re-biz-listing-id').value = String(d.id);
    var label = $('re-biz-listing-label');
    label.hidden = false;
    label.textContent = 'Đang thẩm định: ' + d.title + ' — ' + vnd(d.price_vnd) + ', ' + d.area_m2 + ' m², ' + (d.province || '');
    $('re-calc-price').value = Math.round(d.price_vnd || 0) || '';
    $('re-calc-price').scrollIntoView({behavior: 'smooth', block: 'center'});
  }

  function findDeals() {
    var box = $('re-biz-deals'); if (!box || demoGuard(box)) return;
    say(box, 'Đang so giá…');
    req('POST', BASE + '/deals', {
      kind: 'ban', province: $('re-biz-deal-province').value, category: $('re-biz-deal-category').value,
      min_discount: $('re-biz-deal-discount').value || 15, budget_max: $('re-biz-deal-budget').value
    }).then(function (d) {
      if (!(d.deals || []).length) { say(box, 'Không có tin nào rẻ hơn mức đã chọn trong các nhóm đủ tin so sánh.'); return; }
      box.textContent = '';
      box.appendChild(table(['Tin rao', 'Giá', 'm²', 'Giá/m²', 'Trung vị nhóm', 'Rẻ hơn', 'Cảnh báo', ''],
        d.deals.map(function (x) {
          var href = guardHref(x.url);
          var a = doc.createElement('a'); a.textContent = x.title; a.target = '_blank'; a.rel = 'noopener nofollow';
          a.href = href || '#';
          var wrap = doc.createElement('div'); wrap.appendChild(a);
          var meta = doc.createElement('div'); meta.className = 'text-muted';
          meta.textContent = x.category_label + ' · ' + (x.location || x.province || '') + ' · ' + (x.source_name || '');
          wrap.appendChild(meta);
          var btn = doc.createElement('button'); btn.type = 'button'; btn.className = 'btn btn-outline-success btn-sm';
          btn.textContent = 'Thẩm định'; btn.addEventListener('click', function () { pickDeal(x); });
          var warn = doc.createElement('span'); warn.className = 'text-warning'; warn.textContent = (x.flags || []).join('; ');
          return [wrap, vnd(x.price_vnd), x.area_m2, vnd(x.price_m2), vnd(x.median_m2) + ' (' + x.comps + ' tin)',
                  pct(x.discount_pct), warn, btn];
        })));
      var note = doc.createElement('p'); note.className = 'small text-muted'; note.textContent = d.disclaimer || '';
      box.appendChild(note);
    }).catch(function (e) { say(box, e.message, 'text-danger'); });
  }

  /* ---------------------------------------------------------------- 3. tính lợi nhuận */
  function calcInputs() {
    var out = {};
    Array.prototype.forEach.call(doc.querySelectorAll('#re-biz-calc-form [data-calc]'), function (el) {
      if (String(el.value).trim() !== '') out[el.getAttribute('data-calc')] = el.value;
    });
    return out;
  }

  function showCalc(r) {
    var box = $('re-biz-calc-result'); box.textContent = '';
    var good = r.profit >= 0;
    var head = doc.createElement('div'); head.className = 'alert py-2 small alert-' + (good ? 'success' : 'danger');
    head.textContent = 'Lợi nhuận ròng: ' + vnd(r.profit) + ' · ROI ' + pct(r.roi_pct) + ' (' + pct(r.annual_roi_pct) +
      '/năm) · Vốn tự bỏ ra ' + vnd(r.cash_in) + ' · Giá bán hoà vốn ' + vnd(r.breakeven_price);
    box.appendChild(head);
    box.appendChild(table(['Khoản', 'Giá trị'], [
      ['Vốn tự có ban đầu (gồm thuế phí mua, sửa chữa)', vnd(r.equity)],
      ['Khoản vay', vnd(r.loan)],
      ['Góp ngân hàng mỗi tháng', vnd(r.monthly_payment)],
      ['Lãi phải trả trong thời gian giữ', vnd(r.interest_paid)],
      ['Dư nợ phải tất toán khi bán', vnd(r.loan_balance_at_exit)],
      ['Tiền thuê ròng thu được', vnd(r.rent_net)],
      ['Dòng tiền mỗi tháng (thuê ròng − góp)', vnd(r.monthly_cashflow)],
      ['Lợi suất cho thuê ròng/năm', pct(r.net_yield_pct)],
      ['Giá bán (' + r.inputs.exit_basis + ')', vnd(r.inputs.exit_price)],
      ['Thuế + môi giới khi bán', vnd(r.sell_costs)]
    ]));
    var sens = doc.createElement('p'); sens.className = 'small mb-1 fw-semibold'; sens.textContent = 'Nếu giá bán lệch so với dự kiến:';
    box.appendChild(sens);
    box.appendChild(table(['Giá bán', 'Mức giá', 'Lợi nhuận', 'ROI'], r.sensitivity.map(function (s) {
      return [(s.change_pct > 0 ? '+' : '') + s.change_pct + '%', vnd(s.sale_price), vnd(s.profit), pct(s.roi_pct)];
    })));
    (r.warnings || []).forEach(function (w) {
      var p = doc.createElement('p'); p.className = 'small text-danger mb-1'; p.textContent = '⚠ ' + w; box.appendChild(p);
    });
  }

  function runCalc() {
    var box = $('re-biz-calc-result'); if (!box || demoGuard(box)) return;
    req('POST', BASE + '/calc', calcInputs()).then(function (d) { showCalc(d.result); })
      .catch(function (e) { say(box, e.message, 'text-danger'); });
  }

  /* ---------------------------------------------------------------- AI (thẩm định / viết tin) */
  function runAI(url, body, out, btn, onMeta) {
    if (busy) return;
    if (demo()) { out.hidden = false; out.textContent = window.AIWait ? window.AIWait.demoText() : 'Chỉ chạy trong ứng dụng.'; return; }
    busy = true; btn.disabled = true; out.hidden = false;
    out.textContent = window.AIWait ? window.AIWait.PLACEHOLDER_TEXT : 'Đang phân tích…';
    if (window.AIWait) window.AIWait.show();
    function unlock() { busy = false; btn.disabled = false; if (window.AIWait) window.AIWait.hide(); }
    if (!window.AiStream) {
      req('POST', url, body).then(function (d) { unlock(); out.textContent = d.answer + '\n\n— ' + (d.disclaimer || ''); if (onMeta) onMeta(d); })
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
        if (onMeta) onMeta(meta);
      },
      onError: function (msg) { unlock(); out.textContent = msg || 'Chưa nhận được phân tích.'; }
    });
  }

  function analyze() {
    var calc = calcInputs();
    var id = $('re-biz-listing-id').value;
    var note = $('re-biz-note').value;
    if (!id && !calc.price && !String(note).trim()) {
      say($('re-biz-calc-result'), 'Hãy chọn "Thẩm định" một tin rao hoặc nhập giá mua trước.', 'text-warning');
      return;
    }
    runAI(BASE + '/analyze', {listing_id: id, calc: calc, note: note}, $('re-biz-analysis'),
      $('re-biz-analyze-btn'), function (meta) { if (meta.calc) showCalc(meta.calc); });
  }

  function writeListing() {
    var info = {};
    Array.prototype.forEach.call(doc.querySelectorAll('#re-biz-writer-form [data-writer]'), function (el) {
      info[el.getAttribute('data-writer')] = el.value;
    });
    runAI(BASE + '/listing-writer', info, $('re-biz-writer-result'), $('re-biz-writer-btn'));
  }

  function on(id, fn) { var el = $(id); if (el) el.addEventListener('click', fn); }
  function start() {
    if (!$('re-pane-business')) return;
    on('re-biz-market-btn', loadMarket);
    on('re-biz-deal-btn', findDeals);
    on('re-biz-calc-btn', runCalc);
    on('re-biz-analyze-btn', analyze);
    on('re-biz-writer-btn', writeListing);
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})(window);
