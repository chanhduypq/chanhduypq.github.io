/* Chat kiểu Facebook Messenger: Góp ý -> hội thoại với quản trị viên, bạn bè nhắn nhau.

   Ba mảnh giao diện, cùng dữ liệu từ hub (`workers/ai-proxy/hub.js`):
   * Nút "Góp ý" NGAY BÊN PHẢI chuông thông báo: mở cửa sổ chat với quản trị viên (lần đầu hỏi tên).
   * Biểu tượng Messenger: CHỈ hiện khi đã có người trả lời mình (admin phản hồi Góp ý, bạn bè nhắn)
     hoặc có lời mời kết bạn; chấm đỏ = số tin chưa đọc. Bấm mở bảng "Đoạn chat | Bạn bè".
   * Cửa sổ chat neo góc dưới phải như Facebook (tối đa 3 cửa sổ), bong bóng xanh của mình bên phải.
   Quản trị viên (trên ứng dụng máy admin) thấy biểu tượng luôn, hộp thư là mọi hội thoại Góp ý;
   trang /admin/tin-nhan dùng cùng tệp này ở chế độ trang đầy đủ (`HubChat.mountPage`).

   Gọi hub: `HUB_CFG.base` (ứng dụng: "/hub" — Flask chuyển tiếp, giữ chìa quản trị phía máy chủ;
   trang tĩnh: địa chỉ Worker). Danh tính thiết bị dùng chung với ua.js (`HubDevice`).
   Không WebSocket: hỏi `/api/msg/poll` 4 giây/lần khi đang mở cửa sổ chat, 20 giây khi đóng, 60 giây
   khi tab bị ẩn — đủ nhanh cho chat, không tốn hạn mức miễn phí của Worker. */
(function (global) {
  "use strict";

  var doc = global.document;
  var cfg = function () { return global.HUB_CFG || {}; };
  /* Tìm tên không phân biệt dấu và kiểu gõ (static/js/vn_text.js). */
  function foldText(text) {
    return global.vnText ? global.vnText.fold(text) : String(text || "").toLowerCase();
  }
  var state = { me: "", signedIn: false, lastAt: 0, unread: 0, replied: 0, friendReq: 0,
    inbox: [], windows: [], panelOpen: false, tab: "chats", name: "", timer: null, page: null,
    friends: [] };
  var MAX_WINDOWS = global.innerWidth < 900 ? 1 : 3;

  function base() {
    var c = cfg();
    return String(c.base || global.DEMO_AI_PROXY_URL || "/hub").replace(/\/+$/, "");
  }

  function headers() {
    var h = { "Content-Type": "application/json" };
    if (global.HubDevice) Object.assign(h, global.HubDevice.headers());
    var csrf = doc.querySelector('meta[name="csrf-token"]');
    if (csrf) h["X-CSRF-Token"] = csrf.getAttribute("content");
    return h;
  }

  function api(method, path, body) {
    var opts = { method: method, headers: headers(), credentials: "same-origin" };
    if (body) {
      body.channel = cfg().channel || 1;
      opts.body = JSON.stringify(body);
    }
    return global.fetch(base() + path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        d = d || {};
        d.http = r.status;
        return d;
      });
    }).catch(function () { return { ok: false, error: "mang", http: 0 }; });
  }

  function el(tag, cls, text) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  function initials(name) {
    var parts = String(name || "?").trim().split(/\s+/);
    var s = parts.length > 1 ? parts[parts.length - 1][0] : parts[0][0];
    return (s || "?").toUpperCase();
  }

  function hue(text) {
    var h = 0, s = String(text || "");
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
    return h;
  }

  function avatar(name, who) {
    var a = el("span", "hc-avatar", initials(name));
    a.style.background = who === "admin" ? "#0084ff" : "hsl(" + hue(who || name) + ",55%,52%)";
    a.setAttribute("aria-hidden", "true");
    return a;
  }

  function ago(ms) {
    if (!ms) return "";
    var d = (Date.now() - ms) / 1000;
    if (d < 60) return "vừa xong";
    if (d < 3600) return Math.floor(d / 60) + " phút";
    if (d < 86400) return Math.floor(d / 3600) + " giờ";
    var t = new Date(ms);
    return t.getDate() + "/" + (t.getMonth() + 1);
  }

  function clock(ms) {
    var t = new Date(ms);
    return ("0" + t.getHours()).slice(-2) + ":" + ("0" + t.getMinutes()).slice(-2) + " " +
      t.getDate() + "/" + (t.getMonth() + 1);
  }

  /* Chữ tin nhắn: giữ xuống dòng, biến địa chỉ web thành liên kết — KHÔNG bao giờ innerHTML. */
  function renderText(node, text) {
    var parts = String(text || "").split(/(https?:\/\/[^\s<]+)/g);
    parts.forEach(function (p) {
      if (/^https?:\/\//.test(p)) {
        var a = el("a", "", p);
        a.href = p; a.target = "_blank"; a.rel = "noopener noreferrer";
        node.appendChild(a);
      } else if (p) {
        node.appendChild(doc.createTextNode(p));
      }
    });
  }

  // ------------------------------------------------------------------ nút trên dải đầu trang

  function mountButtons() {
    if (doc.getElementById("hub-chat-shell")) return;
    var bell = doc.getElementById("notif-shell");
    var host = bell ? bell.parentNode : doc.querySelector(".topband");
    if (!host) return;
    var after = bell ? bell.nextSibling : null;

    if (!cfg().admin) {
      var held = doc.getElementById("hub-feedback-btn");      // base.html đã in sẵn: chỉ nối việc bấm
      var fb = held || el("button", "corner-icon hc-feedback-btn");
      fb.type = "button";
      fb.id = "hub-feedback-btn";
      fb.title = "Góp ý";
      fb.setAttribute("aria-label", "Góp ý");
      // Bong bóng tin nhắn ĐẶC nét kiểu Facebook (luật 28-12): thay chiếc bóng đèn vẽ mảnh,
      // ba chấm khoét bằng fill-rule="evenodd" nên vẫn theo `currentColor` của ô.
      fb.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M6.6 3h10.8A4.6 4.6 0 0 1 22 7.6v6.8A4.6 4.6 0 0 1 17.4 19H11l-4.6 3.2c-.7.5-1.6 0-1.6-.9V19A4.6 4.6 0 0 1 2 14.4V7.6A4.6 4.6 0 0 1 6.6 3Zm1 7.1a1.35 1.35 0 1 0 0 2.7 1.35 1.35 0 0 0 0-2.7Zm4.4 0a1.35 1.35 0 1 0 0 2.7 1.35 1.35 0 0 0 0-2.7Zm4.4 0a1.35 1.35 0 1 0 0 2.7 1.35 1.35 0 0 0 0-2.7Z"/></svg><span class="hc-btn-text">Góp ý</span>';
      fb.addEventListener("click", function () { openSupport(); });
      if (!held) host.insertBefore(fb, after);
      after = fb.nextSibling;
    }

    var shell = el("div", "hc-shell");
    shell.id = "hub-chat-shell";
    var btn = el("button", "corner-icon hc-chat-btn");
    btn.type = "button";
    btn.id = "hub-chat-btn";
    btn.title = "Tin nhắn";
    btn.setAttribute("aria-label", "Tin nhắn");
    btn.setAttribute("aria-haspopup", "true");
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M12 2C6.4 2 2 6.1 2 11.3c0 2.9 1.4 5.5 3.7 7.2V22l3.4-1.9c.9.3 1.9.4 2.9.4 5.6 0 10-4.1 10-9.3S17.6 2 12 2zm1 12.5-2.6-2.7-5 2.7 5.5-5.8 2.6 2.7 4.9-2.7-5.4 5.8z"/></svg>';
    var badge = el("span", "hc-badge");
    badge.id = "hub-chat-badge";
    badge.hidden = true;
    btn.appendChild(badge);
    btn.addEventListener("click", function (e) { e.stopPropagation(); togglePanel(); });
    shell.appendChild(btn);
    shell.appendChild(buildPanel());
    // Ẩn cho tới khi có người trả lời mình (yêu cầu: "khi admin phản hồi thì bắt đầu xuất hiện").
    shell.hidden = !cfg().admin;
    host.insertBefore(shell, after);

    var docks = el("div", "hc-docks");
    docks.id = "hub-chat-docks";
    doc.body.appendChild(docks);
    doc.addEventListener("click", function (e) {
      if (!state.panelOpen) return;
      var p = doc.getElementById("hub-chat-panel");
      if (p && !p.contains(e.target) && e.target !== btn) togglePanel(false);
    });
  }

  function buildPanel() {
    var panel = el("div", "hc-panel");
    panel.id = "hub-chat-panel";
    panel.hidden = true;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Tin nhắn");
    var head = el("div", "hc-panel-head");
    head.appendChild(el("span", "hc-panel-title", "Đoạn chat"));
    if (cfg().admin) {
      var full = el("a", "hc-panel-link", "Mở trang tin nhắn");
      full.href = "/admin/tin-nhan";
      head.appendChild(full);
    }
    panel.appendChild(head);
    var tabs = el("div", "hc-tabs");
    [["chats", "Đoạn chat"], ["friends", "Bạn bè"]].forEach(function (t) {
      if (t[0] === "friends" && cfg().admin) return;
      var b = el("button", "hc-tab", t[1]);
      b.type = "button";
      b.setAttribute("data-tab", t[0]);
      b.addEventListener("click", function (e) { e.stopPropagation(); state.tab = t[0]; renderPanel(); });
      tabs.appendChild(b);
    });
    panel.appendChild(tabs);
    var body = el("div", "hc-panel-body");
    body.id = "hub-chat-panel-body";
    panel.appendChild(body);
    return panel;
  }

  function togglePanel(force) {
    var p = doc.getElementById("hub-chat-panel");
    if (!p) return;
    state.panelOpen = force === undefined ? p.hidden : force;
    p.hidden = !state.panelOpen;
    var b = doc.getElementById("hub-chat-btn");
    if (b) b.setAttribute("aria-expanded", state.panelOpen ? "true" : "false");
    if (state.panelOpen) { loadInbox().then(renderPanel); if (state.tab === "friends") loadFriends(); }
    schedule();
  }

  function renderPanel() {
    var body = doc.getElementById("hub-chat-panel-body");
    if (!body) return;
    doc.querySelectorAll(".hc-tab").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-tab") === state.tab);
      if (b.getAttribute("data-tab") === "friends") {
        b.textContent = "Bạn bè" + (state.friendReq ? " (" + state.friendReq + ")" : "");
      }
    });
    body.textContent = "";
    if (state.tab === "friends") { renderFriends(body); return; }
    if (!state.inbox.length) {
      body.appendChild(el("p", "hc-empty", cfg().admin ? "Chưa có góp ý nào." : "Chưa có đoạn chat nào."));
      return;
    }
    state.inbox.forEach(function (c) { body.appendChild(convRow(c, function () { openConv(c); togglePanel(false); })); });
  }

  function convRow(c, onClick) {
    var row = el("button", "hc-row" + (c.unread ? " unread" : ""));
    row.type = "button";
    row.appendChild(avatar(c.name, c.with));
    var mid = el("span", "hc-row-mid");
    mid.appendChild(el("span", "hc-row-name", c.name));
    var last = el("span", "hc-row-last", (c.last_mine ? "Bạn: " : "") + (c.last_text || ""));
    mid.appendChild(last);
    row.appendChild(mid);
    var right = el("span", "hc-row-right");
    right.appendChild(el("span", "hc-row-time", ago(c.last_at)));
    if (c.unread) right.appendChild(el("span", "hc-dot", String(c.unread)));
    row.appendChild(right);
    row.addEventListener("click", function (e) { e.stopPropagation(); onClick(); });
    return row;
  }

  // ------------------------------------------------------------------ bạn bè

  function loadFriends() {
    if (!state.signedIn || cfg().admin) return Promise.resolve();
    return api("GET", "/api/friends").then(function (d) {
      if (d.ok) state.friends = d.items || [];
      if (state.tab === "friends") renderPanel();
    });
  }

  function renderFriends(body) {
    if (!state.signedIn) {
      var known = doc.querySelector(".acct-shell");
      var p = el("p", "hc-empty", known ? "Chưa nối được máy chủ tin nhắn nên chưa xem được bạn bè. Hãy thử lại sau ít phút."
        : "Đăng nhập tài khoản để kết bạn và nhắn tin với bạn bè.");
      body.appendChild(p);
      var a = known ? null : doc.querySelector("[data-auth-modal]");
      if (a) {
        var b = el("button", "btn btn-primary btn-sm", "Đăng nhập");
        b.type = "button";
        b.addEventListener("click", function (e) { e.stopPropagation(); a.click(); });
        body.appendChild(b);
      }
      return;
    }
    var form = el("form", "hc-search");
    var inp = el("input", "form-control form-control-sm");
    inp.type = "email"; inp.placeholder = "Email của bạn bè"; inp.required = true;
    inp.setAttribute("aria-label", "Email của bạn bè");
    var go = el("button", "btn btn-primary btn-sm", "Tìm");
    go.type = "submit";
    form.appendChild(inp); form.appendChild(go);
    var res = el("div", "hc-search-result");
    form.addEventListener("submit", function (e) {
      e.preventDefault(); e.stopPropagation();
      res.textContent = "Đang tìm...";
      api("GET", "/api/friends/search?email=" + encodeURIComponent(inp.value.trim())).then(function (d) {
        res.textContent = "";
        if (!d.ok) { res.textContent = d.detail || "Không tìm được."; return; }
        if (!d.found) { res.textContent = "Chưa có tài khoản nào dùng email này."; return; }
        res.appendChild(friendRow({ who: d.who, name: d.name, status: d.status, incoming: d.incoming }));
      });
    });
    form.addEventListener("click", function (e) { e.stopPropagation(); });
    body.appendChild(form);
    body.appendChild(res);
    var incoming = state.friends.filter(function (f) { return f.incoming; });
    var friends = state.friends.filter(function (f) { return f.status === "accepted"; });
    var sent = state.friends.filter(function (f) { return f.status === "pending" && !f.incoming; });
    if (incoming.length) {
      body.appendChild(el("div", "hc-section", "Lời mời kết bạn"));
      incoming.forEach(function (f) { body.appendChild(friendRow(f)); });
    }
    body.appendChild(el("div", "hc-section", "Bạn bè (" + friends.length + ")"));
    if (!friends.length) body.appendChild(el("p", "hc-empty", "Tìm bạn bằng email để kết bạn."));
    friends.forEach(function (f) { body.appendChild(friendRow(f)); });
    if (sent.length) {
      body.appendChild(el("div", "hc-section", "Đã gửi lời mời"));
      sent.forEach(function (f) { body.appendChild(friendRow(f)); });
    }
  }

  function friendRow(f) {
    var row = el("div", "hc-row hc-friend");
    row.appendChild(avatar(f.name, f.who));
    var mid = el("span", "hc-row-mid");
    mid.appendChild(el("span", "hc-row-name", f.name));
    mid.appendChild(el("span", "hc-row-last", f.who.slice(2)));
    row.appendChild(mid);
    var act = el("span", "hc-row-right");
    function btn(text, cls, fn) {
      var b = el("button", "btn btn-sm " + cls, text);
      b.type = "button";
      b.addEventListener("click", function (e) { e.stopPropagation(); fn(); });
      act.appendChild(b);
    }
    var refresh = function () { loadFriends(); poll(); };
    if (f.status === "accepted") {
      btn("Nhắn tin", "btn-primary", function () { openDirect(f); togglePanel(false); });
    } else if (f.status === "pending" && f.incoming) {
      btn("Chấp nhận", "btn-primary", function () { api("POST", "/api/friends/accept", { who: f.who }).then(refresh); });
      btn("Xoá", "btn-light", function () { api("POST", "/api/friends/remove", { who: f.who }).then(refresh); });
    } else if (f.status === "pending") {
      btn("Huỷ lời mời", "btn-light", function () { api("POST", "/api/friends/remove", { who: f.who }).then(refresh); });
    } else if (f.status !== "blocked") {
      btn("Kết bạn", "btn-primary", function () { api("POST", "/api/friends/request", { who: f.who }).then(refresh); });
    }
    row.appendChild(act);
    return row;
  }

  // ------------------------------------------------------------------ cửa sổ chat

  function findWindow(key) {
    for (var i = 0; i < state.windows.length; i++) if (state.windows[i].key === key) return state.windows[i];
    return null;
  }

  function openSupport() {
    var c = null;
    state.inbox.forEach(function (x) { if (x.kind === "support") c = c || x; });
    if (c) openConv(c);
    else openWindow({ key: "new:admin", conv: 0, to: "admin", name: "Quản trị viên", with: "admin", kind: "support" });
  }

  function openDirect(f) {
    var c = null;
    state.inbox.forEach(function (x) { if (x.kind === "direct" && x.with === f.who) c = x; });
    if (c) openConv(c);
    else openWindow({ key: "new:" + f.who, conv: 0, to: f.who, name: f.name, with: f.who, kind: "direct" });
  }

  function openConv(c) {
    openWindow({ key: "c:" + c.id, conv: c.id, name: c.name, with: c.with, kind: c.kind });
  }

  function openWindow(w) {
    var docks = doc.getElementById("hub-chat-docks");
    if (!docks) return;
    var have = findWindow(w.key);
    if (have) { have.root.classList.remove("min"); have.input.focus(); return; }
    while (state.windows.length >= MAX_WINDOWS) closeWindow(state.windows[0]);
    w.lastId = 0;
    w.root = el("section", "hc-win");
    w.root.setAttribute("aria-label", "Chat với " + w.name);
    var head = el("header", "hc-win-head");
    head.appendChild(avatar(w.name, w.with));
    var title = el("span", "hc-win-title", w.name);
    head.appendChild(title);
    var min = el("button", "hc-win-btn", "–");
    min.type = "button"; min.title = "Thu nhỏ"; min.setAttribute("aria-label", "Thu nhỏ");
    min.addEventListener("click", function () { w.root.classList.toggle("min"); });
    var close = el("button", "hc-win-btn", "×");
    close.type = "button"; close.title = "Đóng"; close.setAttribute("aria-label", "Đóng");
    close.addEventListener("click", function () { closeWindow(w); });
    head.appendChild(min); head.appendChild(close);
    head.addEventListener("click", function (e) { if (e.target === head || e.target === title) w.root.classList.toggle("min"); });
    w.root.appendChild(head);
    w.list = el("div", "hc-msgs");
    w.root.appendChild(w.list);
    if (!w.conv && w.kind === "support") {
      var intro = el("div", "hc-intro");
      intro.appendChild(el("strong", "", "Gửi góp ý cho quản trị viên"));
      intro.appendChild(el("span", "", "Bạn cứ viết thoải mái — câu hỏi, lỗi gặp phải hay ý tưởng. Quản trị viên trả lời ngay trong khung chat này."));
      w.list.appendChild(intro);
      if (!state.signedIn && !state.name) {
        w.nameInput = el("input", "form-control form-control-sm hc-name");
        w.nameInput.placeholder = "Tên của bạn (không bắt buộc)";
        w.nameInput.setAttribute("aria-label", "Tên của bạn");
        w.root.appendChild(w.nameInput);
      }
    }
    var form = el("form", "hc-compose");
    w.input = el("textarea", "hc-input");
    w.input.rows = 1;
    w.input.placeholder = "Aa";
    w.input.setAttribute("aria-label", "Nhập tin nhắn");
    var send = el("button", "hc-send");
    send.type = "submit"; send.title = "Gửi"; send.setAttribute("aria-label", "Gửi");
    send.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M2.5 21 23 12 2.5 3 2.5 10l14.5 2-14.5 2z"/></svg>';
    form.appendChild(w.input); form.appendChild(send);
    w.input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : submit(); }
    });
    w.input.addEventListener("input", function () {
      w.input.style.height = "auto";
      w.input.style.height = Math.min(110, w.input.scrollHeight) + "px";
    });
    function submit() {
      var text = w.input.value.trim();
      if (!text) return;
      w.input.value = ""; w.input.style.height = "auto";
      var body = { body: text };
      if (w.conv) body.conv = w.conv; else body.to = w.to;
      if (w.nameInput && w.nameInput.value.trim()) { body.name = w.nameInput.value.trim(); state.name = body.name; }
      var pending = bubble({ id: 0, sender: state.me, body: text, created_at: Date.now() }, w, true);
      api("POST", "/api/msg/send", body).then(function (d) {
        if (!d.ok) {
          pending.classList.add("failed");
          pending.title = d.detail || "Chưa gửi được — bấm để thử lại.";
          pending.addEventListener("click", function () { pending.remove(); w.input.value = text; });
          return;
        }
        pending.remove();
        if (!w.conv) {
          w.conv = d.conv; w.key = "c:" + d.conv;
          if (w.nameInput) { w.nameInput.remove(); w.nameInput = null; }
          var intro = w.list.querySelector(".hc-intro"); if (intro) intro.remove();
        }
        loadMessages(w);
        loadInbox();
        if (global.UA) global.UA.track("chat_send", { target: w.kind });
      });
    }
    form.addEventListener("submit", function (e) { e.preventDefault(); submit(); });
    w.root.appendChild(form);
    docks.appendChild(w.root);
    state.windows.push(w);
    if (w.conv) loadMessages(w);
    w.input.focus();
    schedule();
  }

  function closeWindow(w) {
    if (w.root && w.root.parentNode) w.root.parentNode.removeChild(w.root);
    state.windows = state.windows.filter(function (x) { return x !== w; });
    schedule();
  }

  function bubble(m, w, pending) {
    var mine = m.sender === state.me;
    var row = el("div", "hc-msg " + (mine ? "mine" : "theirs") + (pending ? " pending" : ""));
    var b = el("div", "hc-bubble");
    renderText(b, m.body);
    b.title = clock(m.created_at);
    row.appendChild(b);
    w.list.appendChild(row);
    w.list.scrollTop = w.list.scrollHeight;
    return row;
  }

  function loadMessages(w) {
    if (!w.conv) return Promise.resolve();
    var activeConv = w.conv;
    var q = "/api/msg/messages?conv=" + w.conv + (w.lastId ? "&after=" + w.lastId : "");
    return api("GET", q).then(function (d) {
      if (!d.ok || w.conv !== activeConv || (w.isStale && w.isStale())) return;
      if (d.me) state.me = d.me;
      var items = d.items || [];
      var prevDay = w.lastDay || "";
      items.forEach(function (m) {
        if (m.id <= w.lastId) return;
        var day = new Date(m.created_at).toDateString();
        if (day !== prevDay) {
          w.list.appendChild(el("div", "hc-day", new Date(m.created_at).toLocaleDateString("vi-VN")));
          prevDay = day;
        }
        bubble(m, w);
        w.lastId = m.id;
      });
      w.lastDay = prevDay;
      if (items.length) api("POST", "/api/msg/read", { conv: w.conv, upto: w.lastId }).then(function () { poll(); });
    });
  }

  // ------------------------------------------------------------------ dữ liệu + nhịp hỏi

  function loadInbox() {
    return api("GET", "/api/msg/inbox").then(function (d) {
      if (!d.ok) return;
      state.me = d.me || state.me;
      state.inbox = d.items || [];
      if (state.panelOpen) renderPanel();
      if (state.page) renderPageList();
    });
  }

  function setBadge() {
    var b = doc.getElementById("hub-chat-badge");
    if (!b) return;
    var n = state.unread + (cfg().admin ? 0 : state.friendReq);
    b.hidden = !n;
    b.textContent = n > 9 ? "9+" : String(n);
    var shell = doc.getElementById("hub-chat-shell");
    if (shell && !cfg().admin) shell.hidden = !(state.replied || state.friendReq || state.unread || findAny());
  }

  function findAny() {
    for (var i = 0; i < state.inbox.length; i++) if (state.inbox[i].kind === "direct") return true;
    return false;
  }

  function poll() {
    return api("GET", "/api/msg/poll").then(function (d) {
      state.offline = Boolean(d && d.offline);
      if (!d.ok) return;
      var changed = d.last_at !== state.lastAt || d.unread !== state.unread;
      state.me = d.me || state.me;
      state.signedIn = Boolean(d.signed_in) || Boolean(cfg().admin);
      state.lastAt = d.last_at; state.unread = d.unread;
      state.replied = d.replied || 0; state.friendReq = d.friend_requests || 0;
      if (d.name) state.name = d.name;
      setBadge();
      if (changed) {
        loadInbox();
        state.windows.forEach(function (w) { loadMessages(w); });
        if (state.page && state.page.conv) loadPageMessages();
      }
    });
  }

  function schedule() {
    if (state.timer) global.clearTimeout(state.timer);
    // Hub đang tắt/chưa triển khai: hỏi lại thưa (5 phút) thay vì 20 giây một lần.
    var ms = state.offline ? 300000 : doc.visibilityState === "hidden" ? 60000
      : (state.windows.length || state.panelOpen || state.page) ? 4000 : 20000;
    state.timer = global.setTimeout(function () { poll().then(schedule, schedule); }, ms);
  }

  // ------------------------------------------------------------------ trang đầy đủ cho admin

  function mountPage(root) {
    state.page = { root: root, conv: 0, lastId: 0, filter: "" };
    root.textContent = "";
    root.classList.add("hc-page");
    var left = el("aside", "hc-page-left");
    var search = el("input", "form-control form-control-sm");
    search.placeholder = "Tìm theo tên"; search.setAttribute("aria-label", "Tìm hội thoại");
    search.addEventListener("input", function () { state.page.filter = search.value.trim().toLowerCase(); renderPageList(); });
    left.appendChild(search);
    state.page.list = el("div", "hc-page-list");
    left.appendChild(state.page.list);
    var right = el("section", "hc-page-right");
    state.page.head = el("header", "hc-page-head", "Chọn một hội thoại");
    state.page.msgs = el("div", "hc-msgs hc-page-msgs");
    var form = el("form", "hc-compose");
    state.page.input = el("textarea", "hc-input");
    state.page.input.placeholder = "Nhập câu trả lời...";
    state.page.input.setAttribute("aria-label", "Nhập câu trả lời");
    var send = el("button", "hc-send", "Gửi");
    send.type = "submit";
    form.appendChild(state.page.input); form.appendChild(send);
    state.page.input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); pageSend(); }
    });
    form.addEventListener("submit", function (e) { e.preventDefault(); pageSend(); });
    right.appendChild(state.page.head); right.appendChild(state.page.msgs); right.appendChild(form);
    root.appendChild(left); root.appendChild(right);
    var want = Number(root.getAttribute("data-conv") || 0);
    var to = root.getAttribute("data-to") || "";
    loadInbox().then(function () {
      if (want) state.inbox.forEach(function (c) { if (c.id === want) selectPageConv(c); });
      else if (to) {
        var found = null;
        state.inbox.forEach(function (c) { if (c.with === to) found = c; });
        if (found) selectPageConv(found);
        else { state.page.to = to; state.page.head.textContent = "Tin nhắn mới tới " + (root.getAttribute("data-to-name") || to); }
      }
    });
    schedule();
  }

  function renderPageList() {
    var p = state.page;
    if (!p) return;
    p.list.textContent = "";
    var items = state.inbox.filter(function (c) { return !p.filter || foldText(c.name).indexOf(foldText(p.filter)) >= 0; });
    if (!items.length) p.list.appendChild(el("p", "hc-empty", "Chưa có hội thoại."));
    items.forEach(function (c) {
      var r = convRow(c, function () { selectPageConv(c); });
      if (c.id === p.conv) r.classList.add("active");
      p.list.appendChild(r);
    });
  }

  function selectPageConv(c) {
    var p = state.page;
    p.conv = c.id; p.lastId = 0; p.to = ""; p.lastDay = "";
    p.head.textContent = "";
    p.head.appendChild(avatar(c.name, c.with));
    p.head.appendChild(el("span", "hc-win-title", c.name));
    p.head.appendChild(el("span", "hc-page-who", c.with.indexOf("v:") === 0 ? "Khách chưa đăng nhập" : c.with.slice(2)));
    p.msgs.textContent = "";
    renderPageList();
    loadPageMessages();
    p.input.focus();
  }

  function loadPageMessages() {
    var p = state.page;
    if (!p || !p.conv) return;
    var activeConv = p.conv;
    var w = {
      list: p.msgs, lastId: p.lastId, lastDay: p.lastDay, conv: activeConv,
      isStale: function () { return state.page !== p || p.conv !== activeConv; }
    };
    loadMessages(w).then(function () {
      if (state.page !== p || p.conv !== activeConv) return;
      p.lastId = w.lastId;
      p.lastDay = w.lastDay;
    });
  }

  function pageSend() {
    var p = state.page, text = p.input.value.trim();
    if (!text || (!p.conv && !p.to)) return;
    p.input.value = "";
    var body = { body: text };
    if (p.conv) body.conv = p.conv; else body.to = p.to;
    api("POST", "/api/msg/send", body).then(function (d) {
      if (!d.ok) { p.input.value = text; global.alert(d.detail || "Chưa gửi được."); return; }
      if (!p.conv) { p.conv = d.conv; p.to = ""; }
      loadPageMessages();
      loadInbox();
    });
  }

  function start() {
    if (global.__hubChatStarted) return;
    global.__hubChatStarted = true;
    mountButtons();
    poll().then(function () { if (state.replied || state.unread || cfg().admin) loadInbox(); });
    schedule();
    doc.addEventListener("visibilitychange", function () { if (doc.visibilityState === "visible") poll(); schedule(); });
    var page = doc.getElementById("hub-chat-page");
    if (page) mountPage(page);
    // Ứng dụng đổi trang bằng AJAX: trang /admin/tin-nhan có thể tới SAU lần khởi động.
    doc.addEventListener("ajax:swapped", function () {
      var p = doc.getElementById("hub-chat-page");
      if (p && (!state.page || state.page.root !== p)) mountPage(p);
      if (!p) state.page = null;
    }, true);
  }

  global.HubChat = { start: start, mountPage: mountPage, openSupport: openSupport, poll: poll, _state: state };
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", start);
  else start();
})(window);
