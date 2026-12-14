/* identity_gate.js — Hỏi thông tin liên hệ trên BẢN DEMO + ghi dấu máy khách ở mọi trang.

   Hai việc, một tệp, vì cả hai cùng trả lời một câu hỏi "ai đang dùng đây":

   * Dấu vết trình duyệt (canvas + WebGL + font + màn hình + múi giờ + số lõi + RAM) thì
     thu ngay lúc trang hiện, KHÔNG chờ ai bấm gì — thiếu bước này thì admin chỉ thấy một
     lượt xem vô danh. `device_identity.js` tự nó không gọi gì lúc nạp, nên lời gọi nằm ở đây.
   * Hộp thoại xin liên hệ chỉ hiện trên trang demo (`DEMO_TRACKING_URL`): bản cài đặt đã có
     tài khoản riêng nên biết người dùng là ai, hỏi thêm là thừa.

   Vì sao hỏi vào LÚC BẤM chứ không phải lúc mở trang: vừa mở đã bị hỏi thì khách bấm bừa cho
   xong, số liệu thành rác; hỏi đúng lúc họ muốn dùng một chức năng thì câu trả lời mới thật.
   Người chỉ đọc chữ trên trang sẽ không bao giờ bị hỏi.

   Đường đi của dữ liệu: GitHub Pages không có máy chủ để POST, nên hồ sơ quá giang lô hoạt
   động demo — Apps Script ghi vào `demo_<IP>.json` → `services/demo_sync.py` nạp bảng
   `device_identities`. Trang có server thật thì gửi thẳng `/identity/beacon` + `/identity/contact`.
*/
(function (global) {
  'use strict';

  var ANSWER_KEY = 'sm_identity_answered';
  var CLASS = 'sm-idgate';

  var TEXT = {
    title: 'Cho em xin thông tin liên hệ',
    lead: 'Bạn nhập vào để chúng tôi biết bạn mà gởi thông báo cho bạn chính xác hơn, tránh nhầm lẫn với người khác',
    name: 'Họ tên',
    phone: 'Số điện thoại',
    email: 'Email',
    send: 'Gửi',
    skip: 'Bỏ qua',
    need_one: 'Bạn nhập giúp em số điện thoại HOẶC email nhé.'
  };

  /* Chỗ gọi truyền KHOÁ NỘI BỘ (`'ai'`, `'database'`) để đánh dấu vì sao bị hỏi. Khóa ấy tuyệt đối
     không được in ra: khách đọc "Bạn vừa chọn: ai" thì chỉ thấy chữ lạ. Tra ở đây một chỗ duy nhất
     để thêm lối hỏi mới không phải sửa câu chữ ở từng tệp. */
  var REASONS = {
    ai: 'một chức năng cần trí tuệ nhân tạo',
    database: 'một việc đụng tới dữ liệu'
  };

  function demo() {
    return !!global.DEMO_TRACKING_URL;
  }

  function read(key) {
    try {
      return global.localStorage.getItem(key) || '';
    } catch (e) {
      return '';
    }
  }

  function write(key, value) {
    try {
      global.localStorage.setItem(key, value);
    } catch (e) {
      /* Chế độ ẩn danh chặn localStorage: lần sau hỏi lại. Thà hỏi lại còn hơn hỏng trang. */
    }
  }

  /** Máy này đã trả lời (hoặc đã bấm Bỏ qua) chưa — hỏi lần thứ hai là mất khách. */
  function answered() {
    return !!read(ANSWER_KEY);
  }

  function field(name, label, type) {
    var wrap = document.createElement('label');
    wrap.className = CLASS + '-field';
    var text = document.createElement('span');
    text.textContent = label;
    var input = document.createElement('input');
    input.type = type || 'text';
    input.name = name;
    input.setAttribute('autocomplete',
      name === 'phone' ? 'tel' : (name === 'email' ? 'email' : 'name'));
    input.maxLength = name === 'name' ? 120 : (name === 'phone' ? 40 : 254);
    wrap.appendChild(text);
    wrap.appendChild(input);
    return wrap;
  }

  function value(wrap) {
    return String(wrap.querySelector('input').value || '').trim().slice(0, 254);
  }

  /** Một hồ sơ chờ gửi: dấu máy + những gì khách vừa gõ. */
  function envelope(extra) {
    var body = extra || {};
    var fp = global.SM_FP || null;
    body.page = String(global.location.pathname || '').slice(0, 200);
    body.timestamp = new Date().toISOString();
    if (fp) {
      body.fp = fp;
      if (fp.secret) {
        body.device_secret = fp.secret;
      }
    }
    return body;
  }

  function post(url, payload) {
    return global.fetch(url, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload),
      keepalive: true
    }).then(function (resp) {
      return resp && resp.ok ? resp.json() : null;
    }).catch(function () {
      return null;
    });
  }

  /* Trang demo: hồ sơ đi nhờ lô hoạt động (không có server để gọi).
     Trang thật: máy chủ tính dấu từ thành phần, nên phải lấy `fp_hash` nó trả về rồi mới gửi
     liên hệ — tự tính ở trình duyệt là hai hệ thống ra hai dấu khác nhau cho cùng một máy. */
  function report(body) {
    if (demo()) {
      if (global.DemoTracking && global.DemoTracking.event) {
        global.DemoTracking.event('Nhận diện máy khách', {identity: body});
        if (global.DemoTracking.flush) {
          global.DemoTracking.flush();
        }
      }
      return;
    }
    var base = global.IDENTITY_URL || '';
    post(base + '/identity/contact', body).then(function (out) {
      if (out && out.ok) {
        return;
      }
      // Chưa có hồ sơ trên server (trang mở từ trước khi máy chủ kịp ghi dấu): bổ sung một
      // lượt beacon rồi gửi lại, nếu không tên khách gõ vào sẽ biến mất im lặng.
      return post(base + '/identity/beacon', {fp: global.SM_FP || {}, channel: 'exe'}).then(
        function (seen) {
          var hash = seen && seen.fp_hash ? seen.fp_hash : '';
          if (hash) {
            body.fp_hash = hash;
            return post(base + '/identity/contact', body);
          }
          return null;
        });
    });
  }

  function close(box) {
    if (box && box.parentNode) {
      box.parentNode.removeChild(box);
    }
  }

  function build(reason) {
    var stale = document.querySelector('.' + CLASS);
    if (stale) {
      return stale;
    }
    var mask = document.createElement('div');
    mask.className = CLASS;
    mask.setAttribute('role', 'dialog');
    mask.setAttribute('aria-modal', 'true');

    var card = document.createElement('div');
    card.className = CLASS + '-card';
    var title = document.createElement('h3');
    title.className = CLASS + '-title';
    title.textContent = TEXT.title;
    var lead = document.createElement('p');
    lead.className = CLASS + '-lead';
    lead.textContent = TEXT.lead;
    card.appendChild(title);
    card.appendChild(lead);
    if (reason) {
      var why = document.createElement('p');
      why.className = CLASS + '-why';
      why.textContent = 'Bạn vừa chọn: ' + (REASONS[reason] || 'một chức năng trên ứng dụng');
      card.appendChild(why);
    }

    var form = document.createElement('form');
    // Luật 10-12: mọi form nộp bằng POST. Form này submit bằng fetch (preventDefault bên dưới)
    // nhưng khai báo method để không còn lối nào gửi dữ liệu khách lên URL.
    form.method = 'post';
    form.className = CLASS + '-form';
    var nameBox = field('name', TEXT.name);
    var phoneBox = field('phone', TEXT.phone, 'tel');
    var emailBox = field('email', TEXT.email, 'email');
    var note = document.createElement('p');
    note.className = CLASS + '-note';
    note.hidden = true;
    note.textContent = TEXT.need_one;

    var actions = document.createElement('div');
    actions.className = CLASS + '-actions';
    var send = document.createElement('button');
    send.type = 'submit';
    send.className = CLASS + '-send';
    send.textContent = TEXT.send;
    var skip = document.createElement('button');
    skip.type = 'button';
    skip.className = CLASS + '-skip';
    skip.textContent = TEXT.skip;
    actions.appendChild(send);
    actions.appendChild(skip);

    form.appendChild(nameBox);
    form.appendChild(phoneBox);
    form.appendChild(emailBox);
    form.appendChild(note);
    form.appendChild(actions);
    card.appendChild(form);
    mask.appendChild(card);

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var phone = value(phoneBox);
      var email = value(emailBox);
      if (!phone && !email) {
        // Một ô trống thì còn cứu được; để khách gửi form rỗng là có thêm một dòng vô dụng.
        note.hidden = false;
        (phone ? emailBox : phoneBox).querySelector('input').focus();
        return;
      }
      report(envelope({
        name: value(nameBox),
        phone: phone,
        email: email,
        pref: phone && email ? 'kedua' : (phone ? 'sms' : 'email')
      }));
      write(ANSWER_KEY, 'answered');
      close(mask);
    });
    skip.addEventListener('click', function () {
      report(envelope({skipped: true}));
      write(ANSWER_KEY, 'skipped');
      close(mask);
    });
    mask.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        skip.click();
      }
    });
    setTimeout(function () {
      nameBox.querySelector('input').focus();
    }, 30);
    return mask;
  }

  /**
   * Hỏi khách nếu máy này chưa bị hỏi. Việc đang làm LUÔN được chạy tiếp kể cả khi khách từ
   * chối — hộp thoại là lời xin, không phải cổng chặn. Resolve true = vừa hiện hộp thoại.
   */
  function ask(reason) {
    if (!demo() || answered()) {
      return Promise.resolve(false);
    }
    return Promise.resolve(gather()).then(function () {
      document.body.appendChild(build(reason));
      return true;
    }).catch(function () {
      return false;
    });
  }

  /* Thu dấu vết MỘT lần cho cả trang. `beacon()` tự lo phần gửi: trên GitHub Pages không có
     URL nên nó chỉ thu và để lại `window.SM_FP` cho hồ sơ demo đính theo. */
  var gathered = null;

  function gather() {
    if (gathered) {
      return gathered;
    }
    if (!global.SoftMathIdentity || !global.SoftMathIdentity.beacon) {
      gathered = Promise.resolve(null);
      return gathered;
    }
    gathered = Promise.resolve(global.SoftMathIdentity.beacon()).catch(function () {
      return null;
    });
    return gathered;
  }

  function boot() {
    gather();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  global.SoftMathIdentityGate = {
    ask: ask,
    answered: answered,
    demo: demo,
    text: TEXT
  };
})(window);
