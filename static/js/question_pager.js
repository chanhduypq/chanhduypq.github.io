/* Trang làm bài tập và phòng thi: hiển thị TỪNG CÂU MỘT, kèm nút "Câu trước"/"Câu sau".

   Vì sao giấu câu bằng CSS chứ không chia lại đề thành nhiều trang: một lượt làm bài là
   MỘT form — `/submit` đọc `qids` rồi từng field `q_`/`tf_`/`num_`/`blank_`/`essay_` của
   MỌI câu, `/exam/<id>/submit` cũng vậy (`exam_service.submit_attempt`). Nếu mỗi câu một
   trang thì phải đổi cả hai luồng nộp bài và mất luôn luật "còn N câu chưa làm". Ở đây
   mọi câu vẫn nằm trong DOM, pager chỉ đổi câu nào nhìn thấy, nên không gửi thiếu answer.

   Link trỏ tới từng câu giữ nguyên cách cũ: palette của phòng thi là
   `a.exam-dot[href="#q-..."]`, JS chỉ chặn nó ở PHA BẮT (capture) để chuyển câu thay vì
   cuộn — `exam.js` nghe ở pha nổi nên không chạy hai lần. Trang luyện tập chưa có lối nhảy
   nào, nên pager tự dựng hàng số trong thanh của nó; thiếu link vẫn làm bài được bằng hai
   nút trước/sau.

   ajax.js chèn lại <script> có src mỗi lần thay mảnh nội dung, nên đoạn này chạy nhiều lần
   trên cùng một trang: listener đặt ở `document` và chỉ bind MỘT lần (state trên `window`),
   còn vị trí câu hiện tại đặt ngay trên thanh pager — mảnh mới có thanh mới, tự về câu đầu. */
(function () {
  var CLASS = 'question-block';
  var BLOCK = '.' + CLASS;

  var state = window.__pagerState = window.__pagerState || {bound: false};

  function bars() {
    return [].slice.call(document.querySelectorAll('[data-pager]'));
  }

  function host(bar) {
    /* Khối câu nằm cùng <form> với thanh pager, nhưng thanh pager thì KHÔNG nhất thiết là
       con trực tiếp của form: ở phòng thi nó nằm trong .exam-bar gộp chung với tên đề, đồng
       hồ và nút nộp. Tìm theo form, thiếu form thì mới lùi về cha. */
    return (bar.closest && bar.closest('form')) || bar.parentElement || document;
  }

  function blocks(bar) {
    return [].slice.call(host(bar).querySelectorAll(BLOCK));
  }

  function index(bar, n) {
    var list = blocks(bar);
    if (!list.length) return 0;
    var v = parseInt(bar.getAttribute('data-pager-index'), 10);
    if (isNaN(v)) v = 0;
    if (typeof n !== 'number') return Math.max(0, Math.min(list.length - 1, v));
    bar.setAttribute('data-pager-index', String(Math.max(0, Math.min(list.length - 1, n))));
    return index(bar);
  }

  function piece(bar, sel) {
    return bar.querySelector('[data-pager-' + sel + ']');
  }

  function areaOf(bar) {
    return host(bar).querySelector('.scroll-area');
  }

  /* ---- Câu hiện tại phải thấy HẾT, không phải kéo lên kéo xuống ----
     Vùng đọc cao đúng bằng chỗ trống còn lại của màn hình, còn câu hỏi dài ngắn tuỳ
     nguồn: đo 40 câu trắc nghiệm thật ở bề ngang 1028px thì một câu cao 284–542px
     (trung vị 308px), trong khi cửa sổ 1366x768 chỉ chừa khoảng 350px. Nên câu đang
     hiện được CO LẠI bằng `zoom` cho vừa khít vùng đọc.

     `zoom` chứ không `transform: scale`: scale chỉ vẽ lại, khung layout vẫn cao bằng
     cỡ gốc nên vùng cuộn còn nguyên khoảng trống ảo và thanh cuộn hiện ra như chưa sửa
     gì. `zoom` co cả khung nên số đo thật thay đổi theo.

     Tìm tỉ lệ bằng nhị phân 6 bước vì quan hệ không tuyến tính: chữ nhỏ lại thì hàng
     dài trải ra ÍT dòng hơn, câu co nhanh hơn đúng tỉ lệ. Trần 1 — không bao giờ phóng
     to quá cỡ gốc. Sàn MIN_ZOOM: dưới mức đó chữ không còn đọc được, câu nào vẫn dài
     thì vùng đọc tự cuộn, thà cuộn một vùng nhỏ còn hơn mất chữ.

     Hai con số đi CÙNG mức sàn 120px của `#exam-form > .scroll-area` (exam.css): ngưỡng bỏ
     cuộc cũ 200px cao hơn chính mức sàn đó, nên mọi cửa sổ thấp (vùng đọc 120–199px) không
     bao giờ được co và người làm bài phải kéo lên kéo xuống. Ngưỡng nay là MIN_AREA = 110px
     (dưới mức sàn — tức chỉ bỏ khi bố cục chưa xong), sàn 0,7 giữ chữ 16px còn hơn 11px
     (sàn 0,55 cũ ra chữ 9px, trẻ lớp 1 không đọc nổi). Tìm 6 bước nhị phân để độ phân giải vẫn ~0,01. */
  var MIN_ZOOM = 0.7;
  var MIN_AREA = 110;

  function zoomable() {
    return !!(window.CSS && CSS.supports && CSS.supports('zoom', '0.5'));
  }

  function shown(block) {
    return block.getBoundingClientRect().height;
  }

  function fitOne(block, area) {
    if (!block || !area) return;
    block.style.zoom = '';                       // tỉ lệ cũ của câu này không còn đúng
    var have = area.clientHeight;
    if (!zoomable() || !have || have < MIN_AREA) return;   // chưa bố cục xong: để nguyên
    if (shown(block) <= have) return;            // đã khít rồi
    block.style.zoom = String(MIN_ZOOM);
    if (shown(block) > have) { block.style.zoom = ''; return; }   // co hết mức vẫn phải cuộn thì để chữ cỡ gốc cho dễ đọc
    var lo = MIN_ZOOM, hi = 1;
    for (var k = 0; k < 6; k++) {                // `lo` luôn vừa, `hi` luôn chưa vừa
      var mid = (lo + hi) / 2;
      block.style.zoom = String(mid);
      if (shown(block) <= have) lo = mid; else hi = mid;
    }
    block.style.zoom = String(Math.floor(lo * 100) / 100);   // làm tròn xuống: vẫn vừa
    area.scrollTop = 0;
  }

  /* Hai nút Trước/Sau LUÔN `position:fixed` ở CHÍNH GIỮA chiều đứng, hình học thuần CSS trong
     modules/hoc_toan/static/practice.css — không cần JS đo nữa. Cái JS vẫn phải đo là chỗ đứng
     cho nút "Lên đầu trang" (`--pager-top`): nó cũng ghim MÉP PHẢI nên ngồi cùng làn với mũi
     tên "Sau", và phải tránh cả hai thứ đang che làn đó — dòng "Câu N" của câu đang làm (kẻo
     mất chữ) lẫn mũi tên (kẻo đè lên nút). Câu nào chưa có dòng `.q-number` thì lấy tâm vùng đọc.
     Toạ độ ghi theo TÀI LIỆU (trừ lại phần cửa sổ đang cuộn): `fixed` đứng yên khi cuộn, lấy
     nguyên `rect.top` thì chỉ cần cuộn xuống footer là số đã lệch khỏi giữa.
     Có KHUNG CHẶN: dưới là khối đỉnh — thiếu thì nút chui mất dưới menu; 40px trên là trần để
     câu dài tới mức phải cuộn (`fitOne` chạm sàn zoom) vẫn còn đường đổi câu. */

  /* Chiều cao thật của khối đỉnh trên trang làm bài: `.site-top-fixed` (dính màn) cộng ba
     thanh menu (cuộn theo tài liệu — trang thi `overflow:hidden` nên chúng luôn hiện).
     Lấy đúng số common.js vừa đo, không phỏng đoán bằng hằng số: 90px cũ chỉ đủ khi cả
     chrome cao 74px, còn thanh menu tự xuống dòng theo bề ngang cửa sổ. */
  function topChromeHeight(de) {
    if (!window.getComputedStyle) return 0;
    var cs = window.getComputedStyle(de);
    function px(name) {
      var v = parseFloat(cs.getPropertyValue(name));
      return v > 0 ? v : 0;
    }
    return px('--fixed-top') + px('--site-top-h');
  }

  /* Nửa chiều cao thật của ba thứ đang tranh nhau LÀN MÉP PHẢI (đo Chromium thật trên đề
     8840, xem ui_tests/test_pager_geometry.py): nút "Lên đầu trang" 52px, mũi tên Trước/Sau
     44px, dải "Câu N" 30px. KHE 8px để hai nút kề nhau vẫn đọc ra hai cái riêng. */
  var TOP_BTN_HALF = 26, ARROW_HALF = 22, BAND_HALF = 15, LANE_GAP = 8;

  /* Tâm mũi tên "Sau" = ĐÚNG công thức `clamp` của practice.css, không đọc `getBoundingClientRect`
     của nút (lúc `anchor()` chạy thì bố cục của lượt mới có thể chưa xong). Hai bên buộc khớp:
     ui_tests/test_pager_geometry.py đo tâm nút THẬT rồi so với chính công thức này. */
  function arrowCenter(tall, keep) {
    return Math.max(keep + 30,
                    Math.min(Math.max(0.5 * tall + keep / 2, 0.5 * tall + 60), tall - 30));
  }

  function laneHit(y, boxes) {
    for (var i = 0; i < boxes.length; i++) {
      if (y + TOP_BTN_HALF + LANE_GAP > boxes[i].top &&
          y - TOP_BTN_HALF - LANE_GAP < boxes[i].bottom) return i;
    }
    return -1;
  }

  /* Đích là 90% chiều cao cửa sổ — luật "cách trên 90%, cách dưới 10%" mà mọi trang đang theo
     (static/css/common.css). Trúng hộp nào thì nhích LÊN khỏi hộp đó, lặp theo số hộp; dải câu
     với mũi tên chồng nhau nên vòng sau có thể lại trúng hộp kia. Hết chỗ phía trên thì thử khe
     DƯỚI hộp cuối; cũng không vừa thì trả -1 (CSS giữ 90%).
     Mọi ứng viên đều là SỐ NGUYÊN được THỬ lại bằng `laneHit` trước khi nhận, không tin phép làm
     tròn: đo mock cửa sổ 301px cho thấy `Math.round(154.5)` = 155 đảy tâm vượt mép hộp 0,5px,
     hở mũi tên "Sau" còn 55.5px thay vì 56px. */
  function laneTop(tall, keep, boxes) {
    var floor = keep + TOP_BTN_HALF, ceil = tall - TOP_BTN_HALF;
    var y = Math.round(Math.min(tall * 0.9, ceil));
    for (var i = 0; i <= boxes.length && y >= floor; i++) {
      var hit = laneHit(y, boxes);
      if (hit < 0) return y;
      y = Math.floor(boxes[hit].top - LANE_GAP - TOP_BTN_HALF);
    }
    var low = 0;
    for (var j = 0; j < boxes.length; j++) {
      low = Math.max(low, boxes[j].bottom + LANE_GAP + TOP_BTN_HALF);
    }
    low = Math.ceil(low);
    if (low >= floor && low <= ceil && laneHit(low, boxes) < 0) return low;
    return -1;
  }

  function anchor(block, area) {
    var de = document.documentElement;
    if (!de || !de.style || !de.style.setProperty) return;
    var src = (block && block.querySelector && block.querySelector('.q-number')) || area;
    if (!src || !src.getBoundingClientRect) return;
    var r = src.getBoundingClientRect();
    if (!r.height) return;   // chua bo cuc thi con so do khong phai chieu cao that
    var tall = de.clientHeight || window.innerHeight || 0;
    if (!tall) return;       // chua do duoc cua so thi khong co nen de tinh
    var keep = topChromeHeight(de) || 90;
    /* Toan bo toa do o day la he CUA SO (khong cong `pageYOffset` nhu ban cu): `--pager-top`
       neo mot phan tu `fixed`, dung he tai lieu thi cuon trang la nut troi theo, con hai hop
       can tranh (mui ten + dai cau) cua `fixed` thi dung yen. Trang thi `overflow:hidden` nen
       hai he giong nhau; trang khac van dung luat 90% cua common.css.
       Khung chan: `keep` duoi (day nut xuong duoi khoi dinh), `tall - 40` tren (cau dai phai
       cuon van con duong doi cau). */
    var mid = Math.max(keep, Math.min(tall - 40, r.top + r.height / 2));
    var c = arrowCenter(tall, keep);
    var top = laneTop(tall, keep, [
      {top: mid - BAND_HALF, bottom: mid + BAND_HALF},
      {top: c - ARROW_HALF, bottom: c + ARROW_HALF}
    ]);
    de.style.setProperty('--pager-top', (top < 0 ? Math.round(tall * 0.9) : top) + 'px');
  }

  function fitCurrent(bar) {
    var list = blocks(bar), area = areaOf(bar);
    var current = list.length ? list[index(bar)] : null;
    fitOne(current, area);
    /* Đo SAU khi co câu: `zoom` thay doi chieu cao cua chinh dong "Câu N" nên do som thi
       hai nut lech mot nữa chieu cao dong ay. */
    anchor(current, area);
  }

  /* Ảnh, KaTeX và CKEditor dựng xong MUỘN hơn lượt vẽ đầu (chiều cao câu đổi sau đó),
     nên mỗi lần đổi câu phải đo lại vài lần nữa. hẹn giờ chung một chỗ để năm sự kiện
     cùng lúc chỉ gây một lần bố cục lại. */
  var timer = null;
  function refitSoon() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () {
      timer = null;
      bars().forEach(fitCurrent);
    }, 60);
  }

  /* Phần của đề thi (`Phần 1 — …`, `Phần 2 — …`): đầu đề một phần mà bên dưới không còn
     câu nào hiện thì phải ẩn cả khối, nếu không học sinh thấy ba cái đầu đề đứng kế nhau. */
  function hideEmptyParts(bar, current) {
    [].slice.call(host(bar).querySelectorAll('.exam-part')).forEach(function (part) {
      part.classList.toggle('q-hidden', !part.contains(current));
    });
  }

  /* Palette của phòng thi là `a.exam-dot` đứng NGOÀI <form> và do template dựng, không phải
     con của thanh pager — nên không nằm trong hàng `.q-pager-dot` ở trên. Học sinh nhìn dãy
     số phải biết mình đang ở câu nào, vì câu chỉ hiện một lúc một câu. Nối ô số với câu bằng
     `href="#q-<id>"` khớp `id` của khối: dùng href chứ không `data-qid` vì khối câu nào cũng
     có id (kể cả trang chưa đặt data-qid), và exam.js vẫn dùng `data-dot` cho màu "đã làm". */
  function markPalette(list, current) {
    var dots = [].slice.call(document.querySelectorAll('.exam-dot'));
    if (!dots.length) return;
    var href = current && current.getAttribute('id') ? '#' + current.getAttribute('id') : '';
    dots.forEach(function (dot) {
      var here = !!href && dot.getAttribute('href') === href;
      dot.classList.toggle('current', here);
      if (dot.setAttribute) dot.setAttribute('aria-current', here ? 'true' : 'false');
      var row = here && dot.closest && dot.closest('.exam-palette');       // bảng số chạy theo câu đang làm
      if (!row) return;
      var r = row.getBoundingClientRect(), d = dot.getBoundingClientRect();
      if (d.left < r.left + 52 || d.right > r.right - 52) row.scrollLeft += d.left - r.left - r.width / 2;
      if (d.top < r.top || d.bottom > r.bottom) row.scrollTop += d.top - r.top - r.height / 2;
    });
  }

  function render(bar) {
    var list = blocks(bar);
    bar.hidden = list.length < 2;
    if (!list.length) return;
    var i = index(bar);
    list.forEach(function (b, n) { b.classList.toggle('q-hidden', n !== i); });
    hideEmptyParts(bar, list[i]);
    var prev = piece(bar, 'prev'), next = piece(bar, 'next'), count = piece(bar, 'count');
    if (prev) prev.disabled = i === 0;
    if (next) next.disabled = i === list.length - 1;
    if (count) count.textContent = 'Câu ' + (i + 1) + ' / ' + list.length;
    [].slice.call(bar.querySelectorAll('.q-pager-dot')).forEach(function (dot, n) {
      dot.classList.toggle('current', n === i);
    });
    markPalette(list, list[i]);
    /* CKEditor dựng thanh công cụ theo bề rộng của ô lúc nó được tạo, mà ô đang ẩn thì bề
       rộng bằng 0 — báo trình duyệt đo lại ngay sau khi câu hiện ra. */
    window.dispatchEvent(new Event('resize'));
    /* Cuộn vùng đọc về đầu khi đổi câu. Tìm theo form chứ không theo "em kế tiếp": phòng thi
       nhét thanh pager vào .exam-bar nên em kế tiếp của nó là đồng hồ, không phải vùng cuộn. */
    var region = host(bar).querySelector('.scroll-area');
    if (region) region.scrollTop = 0;
    /* Mức sàn của vùng câu hỏi lớn hơn chỗ trống thật trên cửa sổ thấp thì .scroll-area
       không tự cuộn nữa mà #page-body mới cuộn (hai trang làm bài giữ cột cao đúng một
       màn hình — xem rule `:has()` trong common.css). Đưa cột về đầu để câu mới hiện ra
       nguyên vẹn, không rơi đúng chỗ em đang đọc dở. */
    var page = document.getElementById('page-body');
    if (page && page.scrollTop) page.scrollTop = 0;
    /* Màn thấp (điện thoại xoay ngang) thì cả tài liệu cuộn: đầu câu mới phải nằm trong tầm nhìn. */
    var box = state.moved && list[i].getBoundingClientRect ? list[i].getBoundingClientRect() : null;
    if (box && window.scrollBy && document.documentElement.scrollHeight > window.innerHeight + 4) {
      var chrome = document.querySelector('.exam-chrome'), top = chrome ? chrome.getBoundingClientRect().height : 0;
      if (box.top < top || box.top > window.innerHeight - 80) window.scrollBy(0, box.top - top - 8);
    }
    /* Đo lại sau cùng: câu vừa hiện ra phải co cho vừa khít vùng đọc. */
    fitCurrent(bar);
  }

  function go(bar, n) {
    var held = document.activeElement;
    index(bar, n);
    state.moved = true;
    render(bar);
    state.moved = false;
    /* Nút vừa bấm bị tắt ở câu đầu/cuối thì con trỏ bàn phím không được rơi về đầu trang. */
    if (held && held.disabled && held.closest && held.closest('[data-pager]') === bar) {
      var other = piece(bar, held.hasAttribute('data-pager-next') ? 'prev' : 'next');
      if (other && !other.disabled) other.focus();
    }
    focusFirstBlank(bar);
  }

  function focusFirstBlank(bar) {
    var list = blocks(bar);
    var current = list.length ? list[index(bar)] : null;
    /* Màn cảm ứng: đặt con trỏ vào ô là bàn phím ảo bật lên che nửa đề. */
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return;
    var field = current && current.querySelector('.blank-box, .number-box');
    if (field && !field.disabled && field.focus) field.focus();
  }

  function chooseRadio(bar, radio, direction) {
    var list = blocks(bar), current = list.length ? list[index(bar)] : null;
    if (!current || !current.contains(radio)) return;
    var name = radio.getAttribute('name');
    var group = [].slice.call(current.querySelectorAll('input[type="radio"]')).filter(function (item) {
      return name && item.getAttribute('name') === name && !item.disabled;
    });
    var at = group.indexOf(radio);
    if (at < 0) return;
    var next = group[(at + direction + group.length) % group.length];
    group.forEach(function (item) { item.checked = item === next; });
    if (next.focus) next.focus();
    next.dispatchEvent(new Event('input', {bubbles: true}));
    next.dispatchEvent(new Event('change', {bubbles: true}));
  }

  function arrowKeys(ev) {
    if (ev.defaultPrevented || ev.isComposing || ev.keyCode === 229) return;
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight' &&
        ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') return;
    if (ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
    if (document.getElementById && document.getElementById('kd-zoom')) return;      // đang phóng to hình
    var target = ev.target;
    /* Ô trống chưa gõ gì (máy tự đặt con trỏ vào) không giữ chân phím trái/phải. */
    if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && target && target.classList && target.value === '' &&
        target.classList.contains('blank-box')) target = null;
    var isRadio = target && target.tagName === 'INPUT' &&
      String(target.getAttribute('type') || '').toLowerCase() === 'radio';
    if (!isRadio && target && target.closest &&
        target.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]')) {
      return;
    }
    var bar = bars().filter(function (item) {
      return !item.hidden && item.hasAttribute('data-pager-arrow-keys') && blocks(item).length > 1;
    })[0];
    if (!bar) return;
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      if (!isRadio) return;
      ev.preventDefault();
      chooseRadio(bar, target, ev.key === 'ArrowUp' ? -1 : 1);
      return;
    }
    var nav = piece(bar, ev.key === 'ArrowLeft' ? 'prev' : 'next');
    if (!nav) return;
    ev.preventDefault();
    if (!nav.disabled) nav.click();
  }

  function barOfBlock(block) {
    var found = null;
    bars().forEach(function (bar) {
      if (!found && blocks(bar).indexOf(block) >= 0) found = bar;
    });
    return found;
  }

  function advanceBlank(ev) {
    if (ev.key !== 'Enter' || ev.isComposing || ev.keyCode === 229 ||
        ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
    var target = ev.target;
    if (!target || target.tagName !== 'INPUT' ||
        String(target.type || '').toLowerCase() !== 'text' ||
        !target.classList ||
        (!target.classList.contains('blank-box') && !target.classList.contains('number-box'))) {
      return;
    }
    var block = target.closest && target.closest(BLOCK);
    var bar = block && barOfBlock(block);
    if (!bar || blocks(bar)[index(bar)] !== block) return;
    var fields = [].slice.call(block.querySelectorAll(
      '.blank-box, .number-box')).filter(function (field) {
      return field.tagName === 'INPUT' &&
        String(field.type || '').toLowerCase() === 'text' && !field.disabled;
    });
    var at = fields.indexOf(target);
    if (at < 0) return;
    ev.preventDefault();
    if (at + 1 < fields.length) fields[at + 1].focus();
  }

  /* Tab ở ô cuối của câu đang hiện: các câu sau đang ẩn nên trình duyệt nhảy thẳng ra chân trang. Đưa sang nút
     "Sau"; Shift+Tab ở nút ấy thì về lại đúng ô vừa rời. */
  function tabToNext(ev) {
    if (ev.key !== 'Tab' || ev.defaultPrevented || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    var from = ev.target;
    if (!from || !from.closest) return;
    var bar = ev.shiftKey ? from.closest('[data-pager]') : null;
    if (bar) {
      if (state.left && document.body.contains(state.left) && state.left.offsetParent) { ev.preventDefault(); state.left.focus(); }
      state.left = null;
      return;
    }
    var block = ev.shiftKey ? null : from.closest(BLOCK);
    bar = block && barOfBlock(block);
    if (!bar || bar.hidden || blocks(bar)[index(bar)] !== block) return;
    var stops = [].slice.call(block.querySelectorAll('a[href], button, input, select, textarea, [contenteditable="true"], [tabindex]'))
      .filter(function (el) { return !el.disabled && el.tabIndex >= 0 && el.offsetParent && el.type !== 'hidden'; });
    var last = stops[stops.length - 1];
    /* Nhóm nút chọn là MỘT điểm dừng của phím Tab: đứng ở phương án nào của nhóm cuối cũng là đứng ở cuối. */
    var end = last === from || last && last.type === 'radio' && from.type === 'radio' && last.name === from.name;
    if (!end) return;
    var next = piece(bar, 'next');
    if (!next || next.disabled) next = document.getElementById('exam-submit');
    if (!next) return;
    ev.preventDefault();
    state.left = from;
    next.focus();
  }

  /* Palette của phòng thi đứng NGOÀI <form> nên phải tìm link trên cả trang, không tìm
     trong form — nếu không trang thi bị dựng thêm một hàng số trùng với palette. */
  function jumpLinksExist(bar) {
    var list = blocks(bar);
    return [].slice.call(document.querySelectorAll('a[href^="#q-"]')).some(function (a) {
      return list.indexOf(document.getElementById(a.getAttribute('href').slice(1))) >= 0;
    });
  }

  /* Hàng số 1..N chỉ dựng khi trang chưa có link nào trỏ tới một câu (trang luyện tập). */
  function jumpRow(bar, list) {
    if (bar.querySelector('[data-pager-jump]') || list.length < 2 || jumpLinksExist(bar)) {
      return;
    }
    var row = document.createElement('div');
    row.className = 'q-pager-jump';
    row.setAttribute('data-pager-jump', '1');
    list.forEach(function (_b, n) {
      var a = document.createElement('a');
      a.href = '#';
      a.className = 'q-pager-dot';
      a.textContent = String(n + 1);
      a.setAttribute('aria-label', 'Tới câu ' + (n + 1));
      row.appendChild(a);
    });
    bar.appendChild(row);
  }

  function bind() {
    if (state.bound) return;
    state.bound = true;

    document.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;

      var nav = t.closest('[data-pager-prev], [data-pager-next]');
      if (nav) {
        // <button> nằm TRONG form: phải chặn mặc định, không thì bấm "Câu sau" nộp luôn bài.
        ev.preventDefault();
        var bar = nav.closest('[data-pager]');
        go(bar, index(bar) + (nav.hasAttribute('data-pager-next') ? 1 : -1));
        return;
      }

      var dot = t.closest('.q-pager-dot');
      if (dot) {
        ev.preventDefault();
        go(dot.closest('[data-pager]'), parseInt(dot.textContent, 10) - 1);
        return;
      }

      var link = t.closest('a[href^="#q-"]');
      if (!link) return;
      var block = document.getElementById(link.getAttribute('href').slice(1));
      if (!block || !block.classList.contains(CLASS)) return;
      var owner = barOfBlock(block);
      if (!owner) return;                 // trang không dùng pager: nhảy bằng cách cũ
      ev.preventDefault();
      ev.stopImmediatePropagation();       // exam.js nghe pha nổi, đừng cuộn thêm lần nữa
      go(owner, blocks(owner).indexOf(block));
    }, true);

    document.addEventListener('keydown', arrowKeys, true);
    document.addEventListener('keydown', advanceBlank);
    document.addEventListener('keydown', tabToNext);

    /* Phải đo lại tỉ lệ khi mọi thứ dựng XONG, mà dựng thì muộn hơn lượt vẽ đầu: ảnh tải
       xong (`load` nổi lên document ở pha bắt), CKEditor tạo xong (essay_editor.js báo
       bằng sự kiện resize), và cửa sổ đổi bề ngang/chiều cao. Ba lần trễ thêm vì KaTeX và
       bảng biến thiên cao hơn sau khi chữ kịp ngắt dòng — một phép đo sớm để lại câu dài
       hơn vùng đọc. */
    window.addEventListener('resize', refitSoon);
    window.addEventListener('load', refitSoon);
    document.addEventListener('steady:ready', function () { bars().forEach(fitCurrent); });   // trước khi trang hiện, không đợi hẹn giờ
    document.addEventListener('load', refitSoon, true);
    setTimeout(refitSoon, 300);
    setTimeout(refitSoon, 1200);
  }

  function init() {
    bind();
    bars().forEach(function (bar) {
      jumpRow(bar, blocks(bar));
      render(bar);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
