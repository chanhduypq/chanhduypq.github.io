/* ==========================================================================
   steady.js — NỀN CHỐNG GIẬT dùng chung cho mọi trang (31-12)

   Luật: người dùng chỉ thấy BẢN CUỐI. Chữ thô `$…$`, phông tạm, khối chưa có dữ liệu không được hiện ra rồi mới đổi.

     Steady.hold(viec, tran)   trang vừa mở còn chờ một việc (Promise) mới đủ nội dung: giữ khối nội dung ẩn tới khi việc
                               xong, không quá `tran` ms. Gọi lúc trang đã hiện thì vô hại.
     Steady.swap(khoi, thay)   thay nội dung một khối: giữ nguyên chiều cao, chỉ hiện lại khi `thay()` xong và phông,
                               ảnh trong khung nhìn đã sẵn, nên trang không co lại rồi phình ra.
     Steady.settled(khoi, tran) Promise: phông + ảnh trong khung nhìn của `khoi` đã sẵn, hoặc hết `tran` ms.
     Steady.image(anh)         ảnh do JS chèn: chỉ hiện khi đã giải mã xong.
     Steady.morph(cu, moi)     đưa `cu` về đúng nội dung của `moi` mà chỉ đụng chỗ KHÁC nhau: chữ AI hiện dần không vẽ lại cả
                               đoạn mỗi nhịp, công thức và hình đã có thì đứng yên.
     Steady.whole(chu)         chữ đang về dở: bỏ phần công thức, dấu đậm chưa đóng ở cuối, kẻo hiện chữ thô rồi mới thành công thức.
     Steady.follow(khung, ep)  cuộn khung hội thoại theo chữ mới, trừ khi người dùng đang kéo lên đọc lại (`ep` là bắt buộc cuộn).

   Tự chạy cho mọi trang, chức năng không phải gọi gì: đổi tab không tụt trang, ảnh SVG nhúng có cỡ ngay lúc chèn, ảnh tải xong
   không đẩy khung hội thoại khỏi dòng cuối, nút đổi chữ không co lại, bấm link thì có vạch báo đang mở.

   Ảnh trong HTML thì máy chủ khai sẵn cỡ (services/image_size.py), thanh cuộn thì CSS giữ chỗ (common.css).
   Máy tắt JS: không có gì bị ẩn.
   ========================================================================== */
(function (global) {
  "use strict";
  var doc = global.document;
  var root = doc && doc.documentElement;
  if (!root) return;

  var FONT_CAP = 1200;      // phông tới chậm hơn thế thì hiện chữ luôn, không bắt khách chờ
  var HOLD_CAP = 1500;
  var LAST_CAP = 6000;
  var holds = [];
  var shown = false;

  function wait(ms) { return new Promise(function (ok) { global.setTimeout(ok, ms); }); }
  function calm(p) { return Promise.resolve(p).then(function () {}, function () {}); }

  function fonts() {
    var set = doc.fonts;
    if (!set || !set.ready) return Promise.resolve();
    if (root.offsetHeight < 0) return null;            // ép dàn trang để trình duyệt biết cần tải phông nào
    return calm(set.ready);
  }

  function near(img) {
    if (!img.getBoundingClientRect) return false;
    var box = img.getBoundingClientRect();
    return box.top < (global.innerHeight || 0) && box.bottom >= 0;
  }

  function pictures(host) {
    var list = host && host.querySelectorAll ? [].slice.call(host.querySelectorAll("img")) : [];
    return Promise.all(list.filter(function (img) { return !img.complete && near(img); }).map(function (img) {
      return new Promise(function (ok) {
        img.addEventListener("load", ok);
        img.addEventListener("error", ok);
      });
    }));
  }

  function settled(host, cap) {
    return Promise.race([Promise.all([fonts(), pictures(host)]), wait(cap || FONT_CAP)]).then(function () {});
  }

  function hold(work, cap) {
    if (!shown) holds.push(Promise.race([calm(work), wait(Math.min(cap || HOLD_CAP, LAST_CAP))]));
    return work;
  }

  function reveal() {
    shown = true;
    /* Chữ, phông, ô soạn thảo đã xong mà trang còn ẩn: lúc đo và co giãn lần cuối (phòng thi co câu cho vừa màn hình). */
    if (typeof global.CustomEvent === "function") doc.dispatchEvent(new global.CustomEvent("steady:ready"));
    if (root.classList) root.classList.remove("js-boot");
    if (typeof global.CustomEvent === "function") doc.dispatchEvent(new global.CustomEvent("steady:shown"));
  }

  /* Chờ hết các việc đã khai, kể cả việc khai thêm trong lúc chờ (nội dung vừa tải lại khai việc của nó). */
  function drain(seen) {
    return Promise.all(holds).then(function () { return holds.length > seen ? drain(holds.length) : null; });
  }

  function start() {
    global.setTimeout(function () {
      if (root.classList) root.classList.remove("acct-wait");
    }, 0);
    global.setTimeout(function () {                    // sau MỌI trình nghe DOMContentLoaded của các chức năng
      drain(holds.length).then(function () { return settled(doc.getElementById("page-body"), FONT_CAP); }).then(reveal, reveal);
    }, 0);
  }

  function swap(host, change, cap) {
    if (!host || !host.style) return Promise.resolve(change());
    var had = host.style.minHeight, tall = host.offsetHeight || 0;
    if (tall) host.style.minHeight = tall + "px";
    var done = change(), over = false;
    /* Việc chạy xong ngay trong nhịp này thì trình duyệt chưa kịp vẽ, khỏi phải ẩn. Còn lâu hơn thì ẩn phần mới. */
    host.classList.add("steady-hold");
    function free() {
      if (over) return;
      over = true;
      host.classList.remove("steady-hold");
      host.style.minHeight = had;
    }
    Promise.race([calm(done).then(function () { return settled(host, 400); }), wait(cap || HOLD_CAP)]).then(free, free);
    return Promise.resolve(done);
  }

  function image(img) {
    if (!img || !img.classList || img.complete && img.naturalWidth) return img;
    img.classList.add("steady-img");
    function show() { img.classList.remove("steady-img"); }
    img.addEventListener("load", show);
    img.addEventListener("error", show);
    return img;
  }

  /* ---- Chữ hiện dần ---- */
  function morph(now, next) {
    var a = now.firstChild, b = next.firstChild, an, bn;
    while (b) {
      bn = b.nextSibling;
      if (!a) { now.appendChild(b); b = bn; continue; }
      an = a.nextSibling;
      if (!a.isEqualNode(b)) {
        if (a.nodeType === 3 && b.nodeType === 3) a.nodeValue = b.nodeValue;
        else if (a.nodeType === 1 && b.nodeType === 1 && a.tagName === b.tagName && a.cloneNode(false).isEqualNode(b.cloneNode(false)) &&
                 !/(^|\s)katex/.test(a.className || "")) morph(a, b);
        else now.replaceChild(b, a);
      }
      a = an;
      b = bn;
    }
    while (a) { an = a.nextSibling; now.removeChild(a); a = an; }
    return now;
  }

  function whole(text) {
    var s = String(text == null ? "" : text), cut = s.length, at;
    function odd(mark) {                               // số lần `mark` xuất hiện là lẻ: lần cuối chưa có cặp
      var n = 0, last = -1, i = -1;
      while ((i = s.indexOf(mark, i + 1)) >= 0) { n += 1; last = i; i += mark.length - 1; }
      return n % 2 ? last : -1;
    }
    [["\\(", "\\)"], ["\\[", "\\]"]].forEach(function (pair) {
      at = s.lastIndexOf(pair[0]);
      if (at >= 0 && s.indexOf(pair[1], at) < 0) cut = Math.min(cut, at);
    });
    at = odd("$$");
    if (at < 0) at = s.replace(/\$\$/g, "  ").split("$").length % 2 ? -1 : s.lastIndexOf("$");
    if (at >= 0) cut = Math.min(cut, at);
    at = odd("**");
    if (at >= 0) cut = Math.min(cut, at);
    return s.slice(0, cut).replace(/(^|[^*])[*\\]$/, "$1");
  }

  /* ---- Khung hội thoại ---- */
  var NEAR = 120;
  function atEnd(box, slack) { return box.scrollHeight - box.scrollTop - box.clientHeight <= (slack || NEAR); }
  function follow(box, force) {
    if (box && (force || atEnd(box))) box.scrollTop = box.scrollHeight;
  }

  function scroller(node) {
    for (var box = node.parentElement; box && box !== doc.body; box = box.parentElement) {
      if (box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(global.getComputedStyle(box).overflowY)) return box;
    }
    return null;
  }

  /* Ảnh trong hội thoại tải xong thì cao thêm: ai đang ở dòng cuối vẫn ở dòng cuối. */
  function keepEnd(ev) {
    var img = ev.target;
    if (!img || img.tagName !== "IMG" || !img.closest || !img.closest('[role=log], [id$="-log"], .hc-list')) return;
    var box = scroller(img);
    if (box && atEnd(box, NEAR + img.offsetHeight)) box.scrollTop = box.scrollHeight;
  }

  /* ---- Ảnh SVG nhúng (hình vẽ của máy): đọc cỡ ngay trong chuỗi, khai trước khi trình duyệt kịp vẽ ---- */
  function sizeSvg(img) {
    var src = img.getAttribute("src") || "", m;
    if (src.indexOf("data:image/svg+xml;base64,") !== 0 || img.hasAttribute("width") || img.style.aspectRatio) return;
    try {
      var head = global.atob(src.slice(26, 26 + 800));
      m = /viewBox=["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(head);
    } catch (e) { return; }
    if (m && +m[1] && +m[2]) img.style.aspectRatio = m[1] + " / " + m[2];
  }

  function sizeIn(node) {
    if (node.nodeType !== 1) return;
    if (node.tagName === "IMG") sizeSvg(node);
    else if (node.querySelector && node.querySelector("img")) [].forEach.call(node.querySelectorAll('img[src^="data:image/svg"]'), sizeSvg);
  }

  /* ---- Đổi tab ---- Khung mới ngắn hơn khung cũ thì trang co lại và thanh tab bị kéo tuột xuống dưới tay người bấm:
     chừa thêm đúng phần thiếu để thanh tab đứng yên. */
  function paneBox(tab) {
    var sel = tab && (tab.getAttribute("data-bs-target") || tab.getAttribute("href"));
    var pane = null;
    try { pane = sel && sel.charAt(0) === "#" && sel.length > 1 ? doc.querySelector(sel) : null; } catch (e) { return null; }
    return pane && pane.parentElement && pane.parentElement.classList.contains("tab-content") ? pane.parentElement : null;
  }

  function wireTabs() {
    var was = null;
    doc.addEventListener("show.bs.tab", function (ev) {
      var box = paneBox(ev.target);
      if (!box) return;
      /* Còn lớp `fade` thì Bootstrap đổi nút trước, khung sau một nhịp. Gỡ đi là nút và khung đổi cùng một lúc. */
      [].forEach.call(box.children, function (pane) { pane.classList.remove("fade"); });
      was = { tab: ev.target, top: ev.target.getBoundingClientRect().top };
      box.style.minHeight = box.offsetHeight + "px";
    });
    doc.addEventListener("shown.bs.tab", function (ev) {
      var box = paneBox(ev.target);
      if (!box) return;
      /* Khung mới còn đang nạp dữ liệu, dựng ô soạn thảo: giữ chân trang ở dưới mép màn hình để nó khỏi nhảy lên rồi bị đẩy xuống. */
      var fill = Math.round(global.innerHeight - box.getBoundingClientRect().top - (global.scrollY || 0));
      box.style.minHeight = fill > 0 ? fill + "px" : "";
      if (!was || was.tab !== ev.target) return;
      var slip = ev.target.getBoundingClientRect().top - was.top;
      if (slip > 1 && global.scrollY >= 0) {
        box.style.minHeight = Math.ceil(box.offsetHeight + slip) + "px";
        global.scrollBy(0, slip);
      }
    });
  }

  /* ---- Nút đổi chữ ("Gửi" -> "Đang gửi…" -> "Gửi"): không co hẹp hơn lúc bấm, nút bên cạnh khỏi chạy qua chạy lại ---- */
  function keepWidth(ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest("button.btn, input.btn") : null;
    if (!btn || btn.style.minWidth || btn.getAttribute("data-bs-toggle")) return;
    var wide = btn.getBoundingClientRect().width;
    if (wide) btn.style.minWidth = Math.ceil(wide) + "px";
  }

  /* ---- Bấm link: trang cũ đứng yên tới khi trang mới đủ, nên phải có dấu hiệu là máy đã nhận ---- */
  function wireLinks() {
    doc.addEventListener("click", function (ev) {
      var a = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
      if (!a || ev.defaultPrevented || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      if (a.target && a.target !== "_self" || a.hasAttribute("download") || a.hasAttribute("data-ajax-download")) return;
      if (a.origin !== global.location.origin || a.href.split("#")[0] === global.location.href.split("#")[0]) return;
      root.classList.add("steady-go");
      global.setTimeout(function () { root.classList.remove("steady-go"); }, 8000);       // link hoá ra là tệp tải về
    });
    global.addEventListener("pageshow", function () { root.classList.remove("steady-go"); });
  }

  function wire() {
    wireTabs();
    wireLinks();
    doc.addEventListener("click", keepWidth, true);
    doc.addEventListener("load", keepEnd, true);
    global.addEventListener("resize", function () {
      [].forEach.call(doc.querySelectorAll("button.btn, input.btn"), function (b) { if (b.style.minWidth) b.style.minWidth = ""; });
    });
    if (!global.MutationObserver) return;
    new global.MutationObserver(function (list) {       // chạy trước nét vẽ kế tiếp
      list.forEach(function (rec) {
        if (rec.type === "attributes") { rec.target.style.aspectRatio = ""; sizeSvg(rec.target); return; }
        [].forEach.call(rec.addedNodes, sizeIn);
      });
    }).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"] });
  }
  if (global.addEventListener && doc.querySelectorAll) wire();

  global.Steady = { morph: morph, whole: whole, follow: follow, hold: hold, swap: swap, settled: settled, image: image, shown: function () { return shown; } };
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", start);
  else start();
})(window);
