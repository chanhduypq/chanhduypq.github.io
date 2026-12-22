/* Trang Luật Sư — dải "Kho hiện có…" và (quản trị viên) nút Cập nhật kho / Dừng.
   Mọi chữ vẽ bằng textContent. Bản trang tĩnh (Pages) đếm từ luat-su/documents.json. */
(function (window) {
  'use strict';

  var doc = window.document;
  var POLL_MS = 5000;
  var timer = null;

  function byId(id) { return doc.getElementById(id); }

  var box = byId('legal-store');
  if (!box || box.getAttribute('data-wired')) return;
  box.setAttribute('data-wired', '1');

  function fmt(n) {
    return Number(n || 0).toLocaleString('vi-VN');
  }

  function json(url, options) {
    return window.fetch(url, options).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        return {status: r.status, data: d || {}};
      });
    });
  }

  function summary(stats) {
    var host = byId('legal-store-summary');
    if (!host) return;
    while (host.firstChild) host.removeChild(host.firstChild);
    var head = doc.createElement('strong');
    head.textContent = 'Kho hiện có ' + fmt(stats.total) + ' văn bản';
    host.appendChild(head);
    if (stats.year_min && stats.year_max) {
      host.appendChild(doc.createTextNode(' (ban hành ' + stats.year_min + '–' + stats.year_max + ')'));
    }
    var parts = (stats.by_loai || []).filter(function (row) { return row.count > 0; })
      .map(function (row) { return row.label + ' ' + fmt(row.count); });
    if (parts.length) host.appendChild(doc.createTextNode(': ' + parts.join(' · ') + '.'));
    box.hidden = false;
  }

  function harvestView(h) {
    var admin = byId('legal-store-admin');
    if (!admin || !h) return;
    admin.hidden = false;
    var update = byId('legal-store-update');
    var stop = byId('legal-store-stop');
    var bar = byId('legal-store-progress');
    var fill = byId('legal-store-bar');
    var msg = byId('legal-store-msg');
    if (!h.available) {
      if (update) update.disabled = true;
      if (msg) msg.textContent = 'Bản cài này không kèm công cụ nạp kho; hãy cập nhật kho trên máy chủ.';
      return;
    }
    if (update) update.disabled = !!h.running;
    if (stop) stop.hidden = !h.running;
    var p = h.progress || {};
    var total = Number(p.total || 0);
    var done = Number(p.done || 0);
    if (bar && fill) {
      bar.hidden = !(h.running && total > 0);
      var pct = total ? Math.round(done * 100 / total) : 0;
      fill.style.width = pct + '%';
      bar.setAttribute('aria-valuenow', String(pct));
    }
    if (msg) {
      var line = p.message || '';
      if (h.running && total) {
        line = 'Đang cập nhật: ' + fmt(done) + '/' + fmt(total) + ' văn bản · mới ' + fmt(p.created) +
          ' · không đọc được ' + fmt(p.failed) + '.';
      }
      msg.textContent = line;
    }
    if (timer) { window.clearTimeout(timer); timer = null; }
    if (h.running) timer = window.setTimeout(load, POLL_MS);
  }

  function staticStats() {
    return window.fetch('/luat-su/documents.json').then(function (r) { return r.json(); })
      .then(function (d) {
        var rows = (d && d.documents) || [];
        var labels = (d && d.loai_labels) || {};
        var counts = {};
        var lo = null;
        var hi = null;
        rows.forEach(function (row) {
          counts[row.loai] = (counts[row.loai] || 0) + 1;
          var y = parseInt(row.nam_ban_hanh, 10);
          if (!isNaN(y)) { lo = lo === null ? y : Math.min(lo, y); hi = hi === null ? y : Math.max(hi, y); }
        });
        summary({total: rows.length, year_min: lo, year_max: hi,
                 by_loai: Object.keys(labels).map(function (k) {
                   return {key: k, label: labels[k], count: counts[k] || 0};
                 })});
      }).catch(function () { /* không có chỉ mục: bỏ dải thống kê */ });
  }

  function load() {
    if (window.DEMO_STATIC_DATA) { staticStats(); return; }
    json('/luat-su/kho', {credentials: 'same-origin'}).then(function (res) {
      if (!res.data.ok) return;
      summary(res.data.stats || {});
      if (res.data.admin) {
        harvestView((res.data.stats || {}).harvest);
        /* Chỉ quản trị viên: model nào đang trả lời Trợ lý AI (API Claude hay Ollama trên máy). */
        var ai = byId('legal-store-ai'), active = (res.data.stats || {}).ai_active;
        if (ai && active) {
          ai.hidden = false;
          ai.textContent = 'AI đang trả lời Trợ lý: ' + active + ' (đổi ở Cài đặt → mục "AI" → "Chạy model AI bằng").';
        }
      }
    }).catch(function () { /* trang vẫn dùng được */ });
  }

  function post(url) {
    var msg = byId('legal-store-msg');
    json(url, {method: 'POST', credentials: 'same-origin',
               headers: {'Content-Type': 'application/json', 'X-Requested-With': 'fetch',
                         'X-CSRF-Token': box.getAttribute('data-csrf-token') || ''},
               body: '{}'}).then(function (res) {
      if (msg) msg.textContent = res.data.message || (res.data.ok ? '' : 'Chưa thực hiện được.');
      if (res.data.harvest) harvestView(res.data.harvest);
      window.setTimeout(load, 1500);
    }).catch(function () {
      if (msg) msg.textContent = 'Không nối được tới máy chủ.';
    });
  }

  doc.addEventListener('click', function (event) {
    var t = event.target;
    if (!t) return;
    if (t.id === 'legal-store-update') {
      event.preventDefault();
      if (!window.confirm || window.confirm('Cập nhật kho văn bản? Việc tải toàn bộ có thể mất nhiều giờ và vài GB dung lượng.')) {
        post('/luat-su/kho/cap-nhat');
      }
    } else if (t.id === 'legal-store-stop') {
      event.preventDefault();
      post('/luat-su/kho/dung');
    }
  });

  load();
})(window);
