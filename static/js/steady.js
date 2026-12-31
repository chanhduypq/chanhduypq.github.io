/* ==========================================================================
   steady.js — NỀN CHỐNG GIẬT dùng chung cho mọi trang (31-12)

   Luật: người dùng chỉ thấy BẢN CUỐI. Chữ thô `$…$`, phông tạm, khối chưa có dữ liệu không được hiện ra rồi mới đổi.

     Steady.hold(viec, tran)   trang vừa mở còn chờ một việc (Promise) mới đủ nội dung: giữ khối nội dung ẩn tới khi việc
                               xong, không quá `tran` ms. Gọi lúc trang đã hiện thì vô hại.
     Steady.swap(khoi, thay)   thay nội dung một khối: giữ nguyên chiều cao, chỉ hiện lại khi `thay()` xong và phông,
                               ảnh trong khung nhìn đã sẵn, nên trang không co lại rồi phình ra.
     Steady.settled(khoi, tran) Promise: phông + ảnh trong khung nhìn của `khoi` đã sẵn, hoặc hết `tran` ms.
     Steady.image(anh)         ảnh do JS chèn: chỉ hiện khi đã giải mã xong.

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

  global.Steady = { hold: hold, swap: swap, settled: settled, image: image, shown: function () { return shown; } };
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", start);
  else start();
})(window);
