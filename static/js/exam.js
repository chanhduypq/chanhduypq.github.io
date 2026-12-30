/* Đồng hồ phòng thi + palette + tự nộp khi hết giờ.

   Ba việc chỉ có thể làm ở trình duyệt, nhưng KHÔNG một việc nào trong đó được quyết
   định kết quả: thời gian thật nằm ở `exam_attempts.deadline_at` (server tính), còn đây
   chỉ là cách hiển thị nó. Vì thế tải lại trang giữa giờ không xin được thêm giờ.

   Phòng thi tải lại trang thật (#857) nên đoạn này chạy đúng một lần cho mỗi lượt tải;
   state vẫn treo trên window cho gọn. Đồng hồ luôn khởi động theo `data-remaining` của
   trang vừa tải — để hai đồng hồ cùng chạy là hai lần nộp bài. */
(function () {
  var WARN_S = 300;                 // 5 phút cuối: đổi màu để em biết mà chốt bài

  var state = window.__examState = window.__examState || {timer: null, confirmed: false};

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function clockText(sec) {
    return Math.floor(sec / 3600) + ':' + pad(Math.floor(sec % 3600 / 60)) + ':' + pad(sec % 60);
  }

  function form() { return document.getElementById('exam-form'); }

  /* ---------------- Đã làm hay chưa ---------------- */

  /* Một câu tính là "đã làm" khi có ÍT NHẤT một phương án được khoanh / một ô có chữ.
     Bài tự luận đọc qua window.essayText (static/js/essay_editor.js): CKEditor không ghi
     HTML trở lại textarea cho tới lúc form submit, nên đọc value thô thì câu đã viết vẫn
     bị đếm là bỏ trống. */
  function blockAnswered(block) {
    /* Câu có nhiều ý Đúng/Sai hay nhiều ô: phải làm HẾT các ý mới tính là xong. */
    var i, groups = {}, list = block.querySelectorAll('input[type=radio]'), any = list.length > 0;
    for (i = 0; i < list.length; i++) {
      groups[list[i].name] = groups[list[i].name] || list[i].checked;
    }
    for (var name in groups) if (!groups[name]) return false;
    list = block.querySelectorAll('input[type=text], textarea, select');
    for (i = 0; i < list.length; i++) {
      var text = window.essayText ? window.essayText(list[i]) : list[i].value;
      if (!String(text || '').trim()) return false;
      any = true;
    }
    return any;
  }

  function blocks() {
    return [].slice.call(document.querySelectorAll('#exam-form .exam-q'));
  }

  function missing() {
    return blocks().filter(function (b) { return !blockAnswered(b); });
  }

  function refreshPalette() {
    blocks().forEach(function (b) {
      var dot = document.querySelector('[data-dot="' + b.dataset.qid + '"]');
      if (!dot) return;
      var ok = blockAnswered(b);
      dot.classList.toggle('done', ok);
      dot.setAttribute('aria-label', 'Câu ' + dot.textContent.trim() + (ok ? ', đã làm' : ', chưa làm'));
    });
  }

  /* ---------------- Bản nháp trên máy ----------------

     Tải lại trang, lỡ bấm "Rời phòng thi", mất mạng lúc nộp: đáp án vẫn còn. Khoá theo LƯỢT THI nên
     lượt mới luôn trắng. Trình duyệt chặn bộ nhớ thì bỏ qua, làm bài như cũ. */
  var DRAFT = 'softmath-exam-';

  /* Khoá theo LƯỢT THI. Trang đề in sẵn trên web (máy chủ đang tắt) không có mã lượt: khoá theo mã đề, và lượt thật
     mở sau đó nhận lại đúng các đáp án ấy. */
  function draftKey(offline) {
    var f = form(), a = f && f.querySelector('input[name=attempt]');
    if (!a) return '';
    var paper = /\/exam\/(\d+)\//.exec(f.getAttribute('action') || '') || [0, ''];
    return DRAFT + (offline || !Number(a.value) ? 'de-' + paper[1] : a.value);
  }

  function paperId() {
    return (/\/exam\/(\d+)\//.exec((form() && form().getAttribute('action')) || '') || [0, ''])[1];
  }

  /* Chữ của phương án đã chọn: lượt khác xáo thứ tự khác, lấy lại bài phải tìm theo chữ, không theo A B C D. */
  function optionText(el) {
    var row = el.closest('.opt'), label = row && row.querySelector('strong');
    return row ? row.textContent.replace(label ? label.textContent : '', '').replace(/\s+/g, ' ').trim()
      + [].map.call(row.querySelectorAll('img'), function (i) { return i.getAttribute('src'); }).join('|') : '';
  }

  function words(out) {
    var got = {};
    fields().forEach(function (el) { if (el.type === 'radio' && /^q_/.test(el.name) && out[el.name] === el.value) got[el.name] = optionText(el); });
    return got;
  }

  /* Mất cookie giữa giờ (xoá dữ liệu trang, hết phiên): máy chủ coi là người khác nên mở lượt trắng. Bài cũ vẫn
     nằm trong máy này dưới số lượt cũ: hỏi em có muốn lấy lại không, không tự điền. */
  function offerOld() {
    var best = null, id = paperId();
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || k.indexOf(DRAFT) !== 0 || k === draftKey()) continue;
        var d = JSON.parse(localStorage.getItem(k)) || {};
        if (d.p === id && id && Date.now() - d.t < 4 * 36e5 && (!best || d.t > best.d.t)) best = {k: k, d: d};
      }
    } catch (e) { return; }
    if (!best) return;
    var n = Object.keys(best.d.a || {}).length, note = document.getElementById('exam-unanswered');
    if (!n || !note) return;
    say('Máy này còn giữ bài em đang làm dở của đề này ở một lượt trước (' + n + ' chỗ đã điền). ');
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-sm btn-outline-primary';
    button.textContent = 'Lấy lại bài đó';
    button.addEventListener('click', function () {
      var a = {}, w = best.d.w || {};
      Object.keys(best.d.a).forEach(function (name) { if (!(name in w)) a[name] = best.d.a[name]; });
      fields().forEach(function (el) { if (el.name in w && optionText(el) === w[el.name]) a[el.name] = el.value; });
      try {
        localStorage.setItem(draftKey(), JSON.stringify({t: Date.now(), a: a, p: id}));
        localStorage.removeItem(best.k);
      } catch (e) { return; }
      var filled = restoreDraft();
      refreshPalette();
      say('Đã lấy lại ' + filled + ' chỗ em làm ở lượt trước.', 8);
    });
    note.appendChild(button);
  }

  function fields() {
    return [].slice.call(form().querySelectorAll('.exam-q input, .exam-q textarea, .exam-q select'));
  }

  /* {tên ô: đáp án}. Ô tự luận giữ nguyên HTML của bộ soạn thảo (xuống dòng, bảng, công thức, ảnh đều còn). */
  function answers() {
    var out = {}, n = 0;
    fields().forEach(function (el) {
      if (!el.name) return;
      if (el.type === 'radio') { if (el.checked) { out[el.name] = el.value; n++; } return; }
      var essay = el.tagName === 'TEXTAREA';
      var text = essay && window.essayData ? window.essayData(el) : el.value;
      if (String(essay && window.essayText ? window.essayText(el) : text || '').trim() || /<img/i.test(text || '')) { out[el.name] = text; n++; }
    });
    return n ? out : null;
  }

  function stored(key) {
    try { return (JSON.parse(localStorage.getItem(key) || 'null') || {}).a || null; } catch (e) { return null; }
  }

  /* Hai cửa sổ cùng một đề ghi chung một ngăn: ô nào cửa sổ này KHÔNG đụng tới thì giữ bản của cửa sổ kia. */
  function saveDraft() {
    var key = form() && draftKey();
    if (!key) return false;
    var mine = answers() || {}, held = stored(key) || {}, base = state.base || {}, out = {};
    fields().forEach(function (el) {
      var k = el.name;
      if (!k || k in out) return;
      var v = mine[k] === base[k] && k in held ? held[k] : mine[k];
      if (v !== undefined) out[k] = v;
    });
    state.base = mine;
    try {
      if (Object.keys(out).length) localStorage.setItem(key, JSON.stringify({t: Date.now(), a: out, p: paperId(), w: words(out)}));
      else localStorage.removeItem(key);
      return true;
    } catch (e) { return false; }                    /* bộ nhớ đầy hoặc bị chặn */
  }

  function dropOldDrafts() {
    try {
      for (var i = localStorage.length - 1; i >= 0; i--) {
        var k = localStorage.key(i);
        if (k && k.indexOf(DRAFT) === 0 && Date.now() - (JSON.parse(localStorage.getItem(k)).t || 0) > 3 * 864e5) {
          localStorage.removeItem(k);
        }
      }
    } catch (e) { /* như trên */ }
  }

  /* `onlyEmpty`: chỉ điền vào ô còn trống (lúc hết giờ, gộp phần em làm ở cửa sổ khác trước khi nộp). */
  function restoreDraft(onlyEmpty) {
    var key = draftKey(), got = stored(key), spare = draftKey(true);
    if (!got && spare !== key) {
      got = stored(spare);
      try { if (got) localStorage.removeItem(spare); } catch (e) { /* như trên */ }
    }
    if (!got) return 0;
    var mine = (onlyEmpty && answers()) || {}, filled = 0;
    fields().forEach(function (el) {
      if (!(el.name in got) || el.name in mine) return;
      if (el.type === 'radio') {
        el.checked = el.value === got[el.name];
        if (el.checked) filled++;
        var box = el.closest && el.closest('.tf-box');
        if (box) box.classList.toggle('picked', el.checked);
        return;
      }
      filled++;
      if (el.tagName === 'TEXTAREA' && window.essayLoad) window.essayLoad(el, got[el.name]);
      else el.value = got[el.name];
    });
    if (!onlyEmpty) state.base = got;
    return filled;
  }

  function say(text, seconds) {
    var note = document.getElementById('exam-unanswered');
    if (!note) return;
    note.textContent = text;
    note.style.display = 'block';
    clearTimeout(state.sayTimer);
    if (seconds) state.sayTimer = setTimeout(hush, seconds * 1000);
  }

  function hush() {
    var note = document.getElementById('exam-unanswered');
    if (note) note.style.display = 'none';
  }

  /* Nộp hỏng: gỡ bảng "đang chấm", mở lại nút, giữ bài; có mạng lại thì tự gửi nếu đã hết giờ. */
  function onFailed(ev) {
    var f = form();
    if (!f || ev.target !== f) return;
    hideGrading();
    var kept = saveDraft(), why = (ev.detail || {});
    delete f.dataset.examSubmitting;
    var btn = document.getElementById('exam-submit');
    if (btn) { btn.disabled = false; btn.textContent = 'Nộp bài'; }
    var over = window.__examRemaining && window.__examRemaining() <= 0;
    state.confirmed = false;
    say('Chưa gửi được bài. ' + (kept ? 'Đáp án của em vẫn còn trên máy này. ' : 'Em ĐỪNG tải lại hay đóng trang này: máy không cất được đáp án. ') +
        (why.message ? why.message + ' ' : '') +
        (over ? 'Máy sẽ tự gửi lại, hoặc em bấm "Nộp bài".'
              : why.status ? 'Em chờ một lát rồi bấm "Nộp bài" lần nữa.' : 'Em kiểm tra mạng rồi bấm "Nộp bài" lần nữa.'));
    if (over) {
      clearTimeout(state.retry);
      state.retry = setTimeout(function () { if (form() === f) submitNow(true); }, why.status === 429 ? 60000 : 20000);
    }
  }

  /* ---------------- Đồng hồ ---------------- */

  function stop() {
    if (state.timer) { clearInterval(state.timer); state.timer = null; }
  }

  /* ---------------- Bảng "đang chấm" ---------------- */

  /* Một lượt nộp có thể chạy hàng phút: bài và điểm máy chấm được lưu trước, rồi model mới
     giải câu điền số và gợi ý tự luận (services/exam_service.submit_attempt). Không nói ra
     thì em ngồi nhìn màn hình đứng yên và bấm F5 vì tưởng hệ thống treo.

     Lượt nộp là một lượt tải trang thật (#857): trình duyệt giữ nguyên màn hình này cho tới
     khi kết quả về, nên bảng "đang chấm" đứng đó đúng lúc cần và biến mất cùng trang khi
     kết quả tới. Không còn vòng canh `ajax-busy` như hồi nộp bằng AJAX — lúc đó phải giấu
     bảng đi khi lượt AJAX chết giữa đường, còn bây giờ không có lượt AJAX nào để chết:
     hỏng thì trình duyệt tự báo lỗi. */
  function hideGrading() {
    if (state.grading) { clearInterval(state.grading.timer); state.grading = null; }
    var box = document.getElementById('exam-grading');
    if (box && box.parentNode) box.parentNode.removeChild(box);
  }

  function showGrading() {
    hideGrading();
    var host = document.getElementById('page-body') || document.body;
    if (!host) return;
    var box = document.createElement('div');
    box.className = 'exam-grading';
    box.id = 'exam-grading';
    box.innerHTML = '<div class="exam-grading-card">' +
      '<div class="exam-grading-title">Đang nộp và chấm bài</div>' +
      '<div class="exam-grading-note">Em đợi một chút. Mạng chậm hay bị ngắt thì đáp án vẫn còn trên máy này.</div>' +
      '<div class="exam-grading-wait" id="exam-grading-wait">0 giây</div></div>';
    host.appendChild(box);
    var t0 = Date.now();
    state.grading = {timer: setInterval(function () {
      if (!document.getElementById('exam-grading')) { hideGrading(); return; }
      var wait = document.getElementById('exam-grading-wait');
      if (wait) wait.textContent = Math.round((Date.now() - t0) / 1000) + ' giây';
    }, 1000)};
  }

  /* Nộp lúc hết giờ: bỏ qua hẳn bước xác nhận "còn câu chưa làm" — hết giờ thì không còn
     quyền chọn, và để form tự submit bằng requestSubmit (POST thường, trình duyệt chờ
     trang kết quả). */
  function submitNow(auto) {
    var f = form();
    if (!f || f.dataset.examSubmitting) return;
    if (auto) restoreDraft(true);                   // phần em làm ở cửa sổ khác của cùng đề cũng được nộp
    f.dataset.examSubmitting = '1';
    state.confirmed = true;
    // Nút đổi nhãn + tắt: lượt chấm tự luận có thể chạy hàng chục giây, và bấm thêm lần
    // nữa trong lúc đó chỉ tạo ra một lần nộp thứ hai (server sẽ từ chối).
    var btn = document.getElementById('exam-submit');
    if (btn) { btn.disabled = true; btn.textContent = auto ? 'Hết giờ — đang nộp…' : 'Đang nộp…'; }
    if (auto) {
      var note = document.getElementById('exam-unanswered');
      if (note) { note.textContent = 'Hết giờ — bài tự nộp.'; note.style.display = 'block'; }
    }
    if (typeof f.requestSubmit === 'function') f.requestSubmit();
    else f.dispatchEvent(new Event('submit', {cancelable: true, bubbles: true}));
  }

  /* Đếm bằng đồng hồ chạy đều của trình duyệt chứ không bằng giờ của máy: máy cũ hết pin nhớ hay điện thoại tự chỉnh
     giờ thì giờ máy nhảy vài tiếng, bài đang làm bị nộp ngay hoặc hiện thừa cả giờ. */
  function mono() {
    return window.performance && performance.now ? performance.now() : Date.now();
  }

  function left(clock) {
    return Math.max(0, parseInt(clock.dataset.remaining, 10) - Math.round((mono() - state.t0) / 1000));
  }

  /* Hỏi lại máy chủ còn bao nhiêu giây. Không hỏi được (mất mạng) thì dùng số đang đếm. */
  function resync(then) {
    var f = form(), clock = document.getElementById('exam-clock'), a = f && f.querySelector('input[name=attempt]');
    var paper = f && /^(.*\/exam\/\d+)\/submit/.exec(f.getAttribute('action') || '');
    var done = function () { if (then && form() === f) then(); };
    if (!paper || !Number(a.value) || !window.fetch) { done(); return; }
    window.fetch(paper[1] + '/con-lai?attempt=' + a.value, {credentials: 'same-origin'}).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (d && d.ok && typeof d.left === 'number' && form() === f) {
          clock.dataset.remaining = d.left;
          state.t0 = mono();
        }
        done();
      }, done);
  }

  function tick(clock, value) {
    var rest = left(clock), say2 = document.getElementById('exam-time-say');
    value.textContent = clockText(rest);
    clock.classList.toggle('warn', rest <= WARN_S);
    if (say2 && (rest === WARN_S || rest === 60)) say2.textContent = 'Còn ' + rest / 60 + ' phút.';
    if (rest > 0 || state.asking) return;
    state.asking = true;
    resync(function () {                            // hỏi lại máy chủ trước khi tự nộp
      state.asking = false;
      if (left(clock) > 0) return;
      stop();
      if (!answers() && !restoreDraft(true)) {      // chưa làm câu nào: không nộp phiếu trắng thay em
        say('Đã hết giờ và em chưa làm câu nào, nên máy không nộp phiếu trắng. Em có thể rời phòng thi rồi mở lại đề để làm lượt mới.');
        return;
      }
      submitNow(true);
    });
  }

  function initClock() {
    var clock = document.getElementById('exam-clock');
    var value = document.getElementById('exam-clock-value');
    if (!clock || !value) return;
    stop();
    state.t0 = mono();
    clock.dataset.remaining = parseInt(clock.dataset.remaining, 10) || 0;
    window.__examRemaining = function () {
      return parseInt(clock.dataset.remaining, 10) - Math.round((mono() - state.t0) / 1000);
    };
    /* Mở lại trang khi đã hết giờ: KHÔNG tự nộp thay em (bài trắng thành 0 điểm), để em bấm. */
    if (window.__examRemaining() <= 0) { value.textContent = clockText(0); clock.classList.add('warn'); }
    else tick(clock, value);
    if (window.__examRemaining() > 0) {
      state.timer = setInterval(function () { tick(clock, value); }, 1000);
    }
  }

  /* ---------------- Nối vào trang ---------------- */

  /* Bấm "Nộp bài" là bật bảng "đang chấm" — nhưng chỉ khi lượt nộp THẬT SỰ gửi đi, tức là
     không còn câu bỏ trống hoặc em đã bấm xác nhận lần hai (lần đầu thì handler bên dưới
     chặn submit lại). Gắn vào FORM chứ không gắn vào document: form nhận sự kiện submit
     trước mọi handler ở document, nên không phụ thuộc thứ đoạn script nào nạp trước. */
  function wireGrading() {
    var f = form();
    if (!f) return;
    f.addEventListener('submit', function (ev) {
      if (ev.defaultPrevented) return;
      if (missing().length && !state.confirmed) return;
      showGrading();
    });
  }

  function init() {
    if (!form()) return;
    state.confirmed = false;                        // trang web làm liền đề thứ hai: lời nhắc của đề trước không còn giá trị
    state.asking = false;
    state.base = null;
    state.draft = draftKey();
    dropOldDrafts();
    if (restoreDraft()) say('Đã khôi phục các đáp án em làm trước khi rời trang.', 8);
    else offerOld();
    clearInterval(state.saver);
    state.saver = setInterval(function () { if (form()) saveDraft(); else clearInterval(state.saver); }, 5000);
    initClock();
    refreshPalette();
    wireGrading();
    try {                                           // tải lại trang giữa đề 50 câu: về đúng câu đang làm
      var at = sessionStorage.getItem(draftKey() + ':cau'), dot = at && document.querySelector('[data-dot="' + (Number(at) || 0) + '"]');
      if (dot) setTimeout(function () { if (document.contains(dot)) dot.click(); }, 0);
    } catch (e) { /* trình duyệt chặn bộ nhớ */ }
  }

  function keepPlace() {
    var here = form() && document.querySelector('.exam-dot.current');
    try { if (here) sessionStorage.setItem(draftKey() + ':cau', here.dataset.dot); } catch (e) { /* như trên */ }
  }

  /* Trên trang web tệp này chạy lại mỗi lần đổi đề: các bộ nghe chung chỉ gắn một lần. */
  if (window.__examWired) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', window.__examInit);
    else window.__examInit();
    return;
  }
  window.__examWired = true;
  window.__examInit = init;

  /* Em sửa bài sau lời nhắc "còn câu trống" thì lần bấm Nộp sau phải được nhắc lại. */
  function edited(ev) {
    var f = form();
    if (!f || !ev.target.closest || ev.target.closest('#exam-form') !== f || f.dataset.examSubmitting) return;
    state.confirmed = false;
    clearTimeout(state.typing);                     // ô đang gõ dở cũng được cất ngay, không chờ rời khỏi ô
    state.typing = setTimeout(function () { if (form() === f) saveDraft(); }, 400);
    if (!missing().length) hush();
  }
  document.addEventListener('change', edited);
  document.addEventListener('input', edited);
  document.addEventListener('ajax:swapped', function () {      // đã có kết quả: máy dùng chung không giữ bài của em nữa
    if (form() || !state.draft || !document.querySelector('.kd-v')) return;
    try { localStorage.removeItem(state.draft); } catch (e) { /* như trên */ }
    state.draft = '';
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && form()) resync(); });
  document.addEventListener('change', refreshPalette);
  document.addEventListener('change', function (ev) { if (ev.target.closest && ev.target.closest('#exam-form')) saveDraft(); });
  document.addEventListener('ajax:failed', onFailed);
  window.addEventListener('pagehide', function () { if (form()) { saveDraft(); keepPlace(); } });
  window.addEventListener('online', function () {
    if (form() && window.__examRemaining && window.__examRemaining() <= 0 && state.retry) submitNow(true);
  });
  /* Bấm lại phương án đang chọn là bỏ chọn. */
  document.addEventListener('mousedown', function (ev) {
    if (ev.detail > 1) return;                      // nhấp đúp: chỉ là chọn, không phải bỏ chọn
    var lab = ev.target.closest && ev.target.closest('#exam-form .opt label');
    var r = lab && lab.querySelector('input[type=radio]');
    if (r) r.dataset.was = r.checked ? '1' : '';
  });
  document.addEventListener('click', function (ev) {
    var r = ev.target;
    if (!r.matches || !r.matches('#exam-form .opt input[type=radio]') || r.dataset.was !== '1') return;
    r.dataset.was = '';
    if (ev.detail > 1) return;
    r.checked = false;
    r.dispatchEvent(new Event('change', {bubbles: true}));
  });
  document.addEventListener('input', refreshPalette);

  /* "Rời phòng thi": hỏi lại một câu; đáp án đã cất trên máy, đồng hồ vẫn chạy. */
  document.addEventListener('click', function (ev) {
    var out = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
    if (!out || !form() || out.classList.contains('exam-dot') || out.target === '_blank' || ev.ctrlKey || ev.metaKey || !answers()) return;
    if (/^(?:#|javascript:|tel:|mailto:)/.test(out.getAttribute('href') || '#') || out.hasAttribute('data-auth-modal') || out.closest('.ck')) return;
    saveDraft();
    if (!window.confirm('Em chưa nộp bài. Rời phòng thi thì đồng hồ vẫn chạy, đáp án được giữ trên máy này để em quay lại làm tiếp. Em có muốn rời không?')) {
      ev.preventDefault();
      ev.stopPropagation();
    }
  }, true);

  /* Palette: nhảy tới câu. Dùng scrollIntoView thay vì để neo #q-... mặc định vì menu trên
     cùng fixed — nhảy kiểu cũ dựng đầu câu ngay dưới menu, không thấy gì. */
  document.addEventListener('click', function (ev) {
    var dot = ev.target && ev.target.closest ? ev.target.closest('.exam-dot') : null;
    if (!dot) return;
    ev.preventDefault();
    var block = document.getElementById('q-' + dot.dataset.dot);
    if (!block) return;
    block.scrollIntoView({behavior: 'smooth', block: 'start'});
    var field = block.querySelector('input, textarea');
    if (field && field.type !== 'radio') field.focus();
  });

  /* Xác nhận khi còn câu bỏ trống: chặn submit ngay tại handler này trước khi trình duyệt
     kịp gửi POST, hiện dòng chữ trong form rồi mới cho đi ở lần bấm sau. */
  document.addEventListener('submit', function (ev) {
    var f = ev.target;
    if (!f || f.id !== 'exam-form' || state.confirmed) return;
    var left = missing().length;
    if (!left) return;
    ev.preventDefault();
    ev.stopPropagation();
    var note = document.getElementById('exam-unanswered');
    if (note) {
      note.textContent = 'Em còn ' + left + ' câu chưa làm hoặc làm chưa hết các ý. Bấm "Nộp bài" lần nữa để nộp.';
      note.style.display = 'block';
    }
    state.confirmed = true;
    var first = document.querySelector('[data-dot="' + missing()[0].dataset.qid + '"]');
    if (first) first.click();                       // đưa em tới câu trống đầu tiên
  }, false);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
