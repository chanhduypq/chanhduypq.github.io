/* Ô học sinh viết bài: lắp CKEditor vào từng câu của đề.

   Một lượt làm bài "Cả hai" có cả câu khoanh lẫn câu trình bày, nên bộ soạn thảo gắn
   theo TỪNG câu (textarea.essay-box), không theo cả đề. ajax.js tạo lại <script> có src
   mỗi lần chèn mảnh nội dung, tức là đoạn này chạy nhiều lần trên cùng một trang: state
   phải nằm trên window và trên chính textarea, nếu không editor bị gắn hai lần.

   Trường `short_<qid>` của phòng thi (câu trả lời ngắn) đi chung lối này: kết quả của nó
   thường là biểu thức có phân số/căn, nên ô nhập cũng cần bộ soạn thảo và bảng ký hiệu.
   Vì thế bộ luật ở đây khớp cả hai tên field, còn danh bạ editor vẫn tra theo qid — hai
   kiểu câu không bao giờ trùng qid trong cùng một đề.

   CKEditor giữ chính textarea đó làm field của form, nhưng bundle chỉ ghi HTML trở lại
   value lúc destroy() và lúc form.submit() (nó wrap native submit), nên code muốn
   đọc/ghi bài làm từ ngoài — chữ mờ gợi ý khi gõ, đồng hồ phòng thi — phải đi qua
   editor. Hai hàm
   window.essayText / window.essayWrite lo phần đó; khi chưa có editor chúng chỉ chạm
   textarea. Không tải được CKEditor (file thiếu) thì textarea thường vẫn dùng được:
   học sinh gõ nguyên văn, server tự phân biệt text với HTML. */
(function () {
  var EDITORS = window.__essayEditors = window.__essayEditors || {};   // qid -> editor

  // Tên field mà JS thật đặt cho hai loại ô: essay_<qid> (tự luận), short_<qid> (ngắn).
  var FIELD = /^(?:essay|short)_(\d+)$/;

  /* Ngoài phòng thi không có tên field `essay_<qid>`: ô "Hỏi đáp" của trang Học tập cá nhân
     tự khai khoá bằng `data-editor-key`. Nhờ vậy cùng một bộ luật soạn thảo, không phải nhân
     bản tệp; bảng "Gợi ý ∑" cũng nhận đúng host này vì nó tra theo khoá (S.hosts). */
  function qidOf(ta) {
    if (ta && ta.dataset && ta.dataset.editorKey) return ta.dataset.editorKey;
    var m = FIELD.exec((ta && ta.name) || '');
    return m ? m[1] : '';
  }

  // CKEditor 5 đã bỏ Editor.get() nên chính danh bạ theo qid là chỗ tra editor của một ô.
  function editorFor(ta) { return EDITORS[qidOf(ta)] || null; }

  /* Nội dung học sinh đã viết, bỏ markup: đủ để biết "đã làm câu này chưa". */
  /* `rows`: giữ ranh giới dòng ("\n") và ô bảng (" | ") — tab Vẽ hình đọc số liệu biểu đồ cần chúng. */
  function toText(html, rows) {
    var source = String(html || '');
    if (rows) {
      /* Gõ "1) …" thì trình soạn tự đổi thành danh sách đánh số: trả lại đúng con số em đã gõ. */
      source = source.replace(/<ol\b([^>]*)>([\s\S]*?)<\/ol>/gi, function (_m, attr, inner) {
        var first = /start="(\d+)"/.exec(attr), n = first ? parseInt(first[1], 10) - 1 : 0;
        return inner.replace(/<li\b[^>]*>/gi, function () { n += 1; return '<li>' + n + ') '; });
      });
      source = source.replace(/\s+/g, ' ')
        .replace(/<(t[dh])\b[^>]*>(.*?)<\/\1>\s*/g, function (_m, _t, cell) { return cell.replace(/<[^>]*>/g, ' ') + '\u0001'; })
        .replace(/\u0001(?=\s*<\/tr>)/g, '').replace(/\u0001/g, ' | ')
        .replace(/<br\s*\/?>|<\/(?:p|tr|li|h\d)>/gi, '\n');
      return source.split('\n').map(function (line) { return toText(line); })
        .filter(function (line) { return line; }).join('\n');
    }
    return source
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'").replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim();
  }

  window.essayText = function (ta, rows) {
    var ed = editorFor(ta);
    if (!ed) { return String((ta && ta.value) || ''); }
    try {
      return toText(ed.getData(), rows);
    } catch (e) {
      return String(ta.value || '');
    }
  };

  /* Bản đầy đủ của bài làm để cất nháp: HTML của bộ soạn thảo, hoặc chữ thô khi ô còn là textarea thường. */
  window.essayData = function (ta) {
    var ed = editorFor(ta);
    try { return ed ? ed.getData() : String((ta && ta.value) || ''); } catch (e) { return String((ta && ta.value) || ''); }
  };

  /* Trả nháp vào ô. Bộ soạn thảo dựng muộn hơn nên giữ bản nháp lại, dựng xong mới đổ vào: đổ thẳng vào textarea
     thì "a<b" bị đọc thành thẻ và mất cả đoạn. */
  function asHtml(text) {
    var t = String(text == null ? '' : text);
    if (/<(?:p|ul|ol|figure|table|h\d|blockquote|div|img)\b/i.test(t)) return t;
    return t.split(/\r?\n/).map(function (line) {
      return '<p>' + line.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</p>';
    }).join('');
  }
  window.essayLoad = function (ta, text) {
    var ed = editorFor(ta);
    if (ed) { ed.setData(asHtml(text)); drawMath(ed); return; }
    ta.__draft = String(text == null ? '' : text);
    ta.value = toText(asHtml(text), true);
  };

  /* Chữ $...$ trong bài vừa khôi phục thành lại công thức đã vẽ. */
  function drawMath(editor) {
    if (!editor || !editor.__mathTexReady) return;
    var hits = [];
    var items = editor.model.createRangeIn(editor.model.document.getRoot()).getItems();
    for (var step = items.next(); !step.done; step = items.next()) {
      var item = step.value;
      if (!item.is || !item.is('$textProxy')) continue;
      var m, re = /\$([^$\n]+?)\$/g;
      while ((m = re.exec(item.data))) hits.push({parent: item.parent, at: item.startOffset + m.index, len: m[0].length, tex: m[1]});
    }
    if (!hits.length) return;
    editor.model.change(function (w) {
      hits.reverse().forEach(function (h) {
        w.remove(w.createRange(w.createPositionAt(h.parent, h.at), w.createPositionAt(h.parent, h.at + h.len)));
        w.insert(w.createElement('mathTex', {tex: h.tex}), w.createPositionAt(h.parent, h.at));
      });
    });
  }

  /* Ảnh dán hay tải lên nằm ngay trong bài làm (đã thu nhỏ), không cần nơi chứa ảnh riêng. */
  var MAX_SIDE = 1400;
  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = reject;
      reader.onload = function () {
        var img = new Image();
        img.onerror = reject;
        img.onload = function () {
          var k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight, 1));
          if (k === 1 && file.size < 300000) { resolve({default: reader.result}); return; }
          var c = document.createElement('canvas');
          c.width = Math.round(img.naturalWidth * k);
          c.height = Math.round(img.naturalHeight * k);
          var g = c.getContext('2d');
          g.fillStyle = '#fff';
          g.fillRect(0, 0, c.width, c.height);
          g.drawImage(img, 0, 0, c.width, c.height);
          resolve({default: c.toDataURL('image/jpeg', 0.8)});
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }
  function takeImages(editor) {
    var repo = editor.plugins.has('FileRepository') && editor.plugins.get('FileRepository');
    if (!repo) return;
    repo.createUploadAdapter = function (loader) {
      return {upload: function () { return loader.file.then(shrink); }, abort: function () {}};
    };
  }

  /* Dán từ Word: bộ soạn thảo này không có số mũ nên "x²" rơi thành "x2" — đổi sang ký tự mũ, chỉ số thật. Ký hiệu
     của phông Symbol (⇒ thành chữ "Þ") cũng được trả lại. */
  var UP = {'0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻', '−': '⁻', 'n': 'ⁿ'};
  var DOWN = {'0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉'};
  function fromWord(html) {
    function lift(map, mark) {
      return function (_m, inner) {
        var t = inner.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, '').trim();
        if (!t) return '';
        return t.split('').every(function (c) { return map[c]; }) ? t.split('').map(function (c) { return map[c]; }).join('') : mark + (t.length > 1 ? '(' + t + ')' : t);
      };
    }
    return html.replace(/<sup\b[^>]*>([\s\S]*?)<\/sup>/gi, lift(UP, '^')).replace(/<sub\b[^>]*>([\s\S]*?)<\/sub>/gi, lift(DOWN, '_'))
      .replace(/<span[^>]*font-family:\s*["']?Symbol[^>]*>([\s\S]*?)<\/span>/gi, function (_m, t) {
        return t.replace(/Þ/g, '⇒').replace(/Û/g, '⇔').replace(/£/g, '≤').replace(/³/g, '≥').replace(/¹/g, '≠').replace(/Î/g, '∈').replace(/´/g, '×').replace(/®/g, '→').replace(/Ð/g, '∠');
      });
  }
  function cleanPaste(editor) {
    if (!editor.plugins.has('ClipboardPipeline')) return;
    editor.plugins.get('ClipboardPipeline').on('inputTransformation', function (_ev, data) {
      var html = data.dataTransfer && data.dataTransfer.getData('text/html');
      if (!html || !/<su[pb]\b|Symbol/i.test(html)) return;
      var body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html);
      data.content = editor.data.processor.toView(fromWord(body ? body[1] : html));
    }, {priority: 'highest'});
  }

  window.essayWrite = function (ta, text) {
    var plain = String(text == null ? '' : text);
    var ed = editorFor(ta);
    if (!ed) { ta.value = plain; return; }
    // escape để dấu "<" học sinh đọc miệng không bị hiểu nhầm là tag
    ed.setData(plain.split(/\r?\n/).map(function (line) {
      return '<p>' + line.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</p>';
    }).join(''));
    ta.value = plain;   // kiểm tra "chưa làm" thấy ngay, trước lúc editor ghi lại HTML
  };

  /* ---- Công thức $...$ hiện đã render ngay trong ô soạn thảo ----

     Bảng "Gợi ý ∑" chèn công thức dưới dạng chữ LaTeX trong cặp $...$ (các khuôn hai
     tầng: tích phân, tổng xích ma, căn lồng, hệ phương trình...). CKEditor chỉ thấy đó
     là ký tự nên ô soạn thảo hiện nguyên mã nguồn — user báo "sau khi nhấn nút chèn,
     logic hiển thị vẫn giữ như trước". Hàm này dạy editor một kiểu phần tử model mới —
     mathTex — giữ mã LaTeX trong thuộc tính, rồi:
       • khi ghi dữ liệu (getData / nộp bài) trả lại ĐÚNG chuỗi $...$ như trước, để trang
         kết quả vẫn render bằng KaTeX (common.js renderPageKatex) như mọi công thức khác;
       • khi vẽ trong ô soạn thảo thì để KaTeX dựng công thức thành một <span> (raw
         element, học sinh không sửa được bằng bàn phím mà xoá cả cụm như một vật thể).

     KHÔNG nhét qua config.plugins lúc create(): bản bundle dựng sẵn coi `plugins` trong
     config là THAY cả danh sách plugin gốc (builtinPlugins), gắn vào đó là mất sạch thanh
     công cụ. Vì thế đây là bước tuỳ chọn chạy sau create(): lỗi ở đây chỉ làm mất phần
     render, ô soạn thảo vẫn nguyên vẹn như trước. */
  /* Thẻ tạm chỉ sống bên trong pipeline dữ liệu của CKEditor: `getData()` đổi nó thành $...$
     trước khi ai kịp nhìn, nên server và trang kết quả không bao giờ thấy thẻ này. */
  var MATH_TAG = 'math-tex-src';
  var MATH_TAG_RE = new RegExp('<' + MATH_TAG + ' data-tex="([^"]*)">(?:&nbsp;|\\s*)?</' + MATH_TAG + '>', 'g');
  function unescapeTex(s) {
    return String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  }
  function dollarize(html) {
    return String(html == null ? '' : html).replace(MATH_TAG_RE, function (m, tex) {
      /* Vẫn là HTML nên dấu `<` của công thức phải ở dạng `&lt;`: in thô thì "AB < AC" bị mọi bộ đọc
         tưởng là thẻ, mất cả phần chữ đứng sau (đề vẽ hình thiếu điểm, bài làm cụt). */
      return '$' + unescapeTex(tex).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '$';
    });
  }

  /* Chặn ngay cửa đọc dữ liệu: CKEditor 43 bắn sự kiện `data.get` nhưng KHÔNG dùng lại chuỗi đã
     sửa ở payload (đo trực tiếp: `data.data` trong listener là undefined), nên thẻ tạm phải được
     đổi ngay lúc người khác lấy bài ra. Ghi đè chính hàm đó cho từng editor, giữ bản gốc để gọi. */
  function dollarizeAtTheDoor(editor) {
    var data = editor.data;
    if (data && typeof data.get === 'function' && !data.__mathDollarized) {
      var rawGet = data.get;
      data.get = function () { return dollarize(rawGet.apply(data, arguments)); };
      data.__mathDollarized = 1;
    }
    if (typeof editor.getData === 'function' && !editor.__mathDollarized) {
      var rawGetData = editor.getData;
      editor.getData = function () { return dollarize(rawGetData.apply(editor, arguments)); };
      editor.__mathDollarized = 1;
    }
  }

  function installMathRender(editor) {
    var model = editor.model, conv = editor.conversion;
    if (!model || !conv) return false;

    // Một công thức là một VẬT THỂ inline: chứa mã LaTeX trong thuộc tính, không chứa chữ.
    model.schema.register('mathTex', {
      isObject: true, isInline: true, isLimit: true,
      allowWhere: '$text', allowAttributes: ['tex']
    });

    /* Dữ liệu ghi ra (getData -> textarea -> server): vẫn là $...$ để trang kết quả render.
       `elementToElement` chứ KHÔNG phải tự bắt `insert:mathTex` rồi `mapper.toViewPosition`:
       cách tự viết đặt vật thể vào vị trí mapper chưa kịp ánh xạ, nên công thức đứng cạnh chữ
       bị đứt đôi — "A $x^2$ cuối" cho ra "A $ cuốix^2$". Đo trên trình duyệt thật 10-12:
       8/8 trường hợp trộn sai, chỉ công thức đứng một mình là còn đúng. */
    conv.for('dataDowncast').elementToElement({
      model: 'mathTex',
      view: function (item, api) {
        return api.writer.createEmptyElement(MATH_TAG, { 'data-tex': item.getAttribute('tex') || '' });
      }
    });
    dollarizeAtTheDoor(editor);

    // Trong ô soạn thảo: KaTeX vẽ công thức thành một raw element — CKEditor tự đặt đúng chỗ,
    // học sinh không sửa được ruột mà xoá cả cụm như một vật thể.
    conv.for('editingDowncast').elementToElement({
      model: 'mathTex',
      view: function (item, api) {
        var tex = item.getAttribute('tex') || '';
        return api.writer.createRawElement('span', { class: 'math-tex', 'data-tex': tex },
          function (dom) {
            try {
              if (window.katex) {
                window.katex.render(tex, dom, { throwOnError: false, displayMode: false });
              } else {
                dom.textContent = '$' + tex + '$';
              }
            } catch (e) { dom.textContent = '$' + tex + '$'; }   // KaTeX hỏng: hiện mã thô
            return dom;
          });
      }
    });

    editor.__mathTexReady = true;
    return true;
  }

  /* Cắt chuỗi thành các mảnh chữ thường và các mảnh công thức $...$ (một dòng, khác rỗng). */
  var MATH_RE = /\$([^$\n]+?)\$/g;
  function splitMath(text) {
    var parts = [], last = 0, m;
    MATH_RE.lastIndex = 0;
    while ((m = MATH_RE.exec(text))) {
      if (m.index > last) parts.push({ text: text.slice(last, m.index) });
      parts.push({ tex: m[1] });
      last = m.index + m[0].length;
    }
    if (last < text.length) parts.push({ text: text.slice(last) });
    return parts;
  }

  /* Cửa để bảng "Gợi ý ∑" (math_suggest.js) chèn biểu thức vào bài: đoạn $...$ thành vật
     thể đã render, chữ còn lại vẫn là chữ. Trả về false khi ô soạn thảo chưa sẵn sàng
     hoặc chuỗi không có công thức nào, để đường chèn chữ thường làm tiếp. */
  window.essayInsertMath = function (editor, text) {
    if (!editor || !editor.model || !editor.__mathTexReady) return false;
    var parts = splitMath(String(text == null ? '' : text));
    var hasMath = false;
    for (var i = 0; i < parts.length; i++) if (parts[i].tex !== undefined) hasMath = true;
    if (!hasMath) return false;
    try {
      editor.model.change(function (w) {
        var pos = editor.model.document.selection.getFirstPosition();
        parts.forEach(function (p) {
          if (p.tex !== undefined) {
            w.insert(w.createElement('mathTex', { tex: p.tex }), pos);
            pos = pos.getShiftedBy(1);
          } else {
            w.insertText(p.text, pos);
            pos = pos.getShiftedBy(p.text.length);
          }
        });
        try { w.setSelection(editor.model.createPositionAt(pos.parent, pos.offset)); }
        catch (e) { /* bản CKEditor cũ không có setSelection: chữ đã chèn là đủ */ }
      });
      return true;
    } catch (e) {
      if (window.console) console.warn('Chèn công thức vào CKEditor thất bại:', e);
      return false;
    }   // schema chưa nhận: để đường chèn chữ thường lo
  };

  function mount(ta, qid) {
    ta.dataset.essayEditor = '1';   // đánh dấu đồng bộ để lượt chạy sau không gọi create lại
    var old = EDITORS[qid];
    if (old) {
      delete EDITORS[qid];
      try { old.destroy(); } catch (e) { /* textarea cũ đã bị mảnh AJAX gỡ khỏi trang */ }
    }
    /* Ô nào tự khai `data-ck-toolbar="none"` thì CKEditor KHÔNG dựng một nút vốn có nào.
       Đo 17-12 trên chính bundle này (`toolbar: []`): `.ck-toolbar` vẫn được tạo, vẫn
       `display: flex` cao 38 px và có `.ck-toolbar__items`, nên nút "Gợi ý"/"Gửi"/"Đính kèm"
       gắn thêm còn chỗ đứng; ô để trống thuộc tính này nguyên như cũ. */
    var cfg = { licenseKey: 'GPL', language: { ui: 'vi', content: 'vi' } };
    if (ta.dataset.ckToolbar === 'none') cfg.toolbar = [];
    if (FIELD.test(ta.name || '')) {
      /* Bài toán không được tự sửa chữ: "f(c)" thành "f©", "2 * 3 * 4" mất dấu nhân, "- 3" thành chấm đầu dòng. */
      cfg.removePlugins = ['Autoformat', 'TextTransformation'];
      var name = ta.getAttribute && ta.getAttribute('aria-label');
      if (name) cfg.label = name;
    }
    var typing = document.activeElement === ta;
    return window.ensureCKEditor().then(function () {
      if (ta.__draft !== undefined) ta.value = asHtml(ta.__draft);
      else if (ta.value) ta.value = asHtml(ta.value);         // chữ gõ trong lúc chờ: không để "<" bị đọc thành thẻ
      typing = typing && document.activeElement === ta;
      return window.ClassicEditor.create(ta, cfg);
    }).then(function (editor) {
      EDITORS[qid] = editor;
      // Công thức $...$ từ bảng "Gợi ý" phải hiện đã render ngay trong ô (xem đầu file).
      try { installMathRender(editor); }
      catch (e) { if (window.console) console.warn('Cong thuc trong o soan thao khong bat duoc:', e); }
      try { takeImages(editor); cleanPaste(editor); drawMath(editor); }
      catch (e) { if (window.console) console.warn('Dan anh trong o soan thao khong bat duoc:', e); }
      if (typing) {                                          // em đang gõ dở thì con trỏ ở lại cuối bài
        editor.editing.view.focus();
        editor.model.change(function (w) { w.setSelection(editor.model.document.getRoot(), 'end'); });
      }
      /* CKEditor chỉ ghi HTML trở lại textarea lúc destroy() và lúc form submit, nên
         `value` vẫn rỗng suốt lúc học sinh gõ. Trang thi đọc `value` để tô "đã làm" và đếm
         câu còn trống, nên mỗi lần editor đổi nội dung phải cập nhật textarea rồi báo sự
         kiện. Dùng 'change' chứ không 'input': typing_suggest.js nghe 'input' để hiện chữ
         mờ, mà ô này đã có editor riêng nên ghost text không còn chỗ đặt. */
      var syncTimer = 0;
      editor.model.document.on('change:data', function () {
        window.clearTimeout(syncTimer);
        // getData() trong chính model.change() làm CKEditor dừng rendering và hỏng lần chèn.
        syncTimer = window.setTimeout(function () {
          if (EDITORS[qid] !== editor) return;
          ta.value = window.essayText(ta);
          ta.dispatchEvent(new Event('change', { bubbles: true }));
        }, 0);
      });
      // Nút "Gợi ý" chỉ gắn được SAU khi editor đã dựng xong thanh công cụ của nó.
      if (window.mathSuggestMount) window.mathSuggestMount(editor, qid);
      /* Trang chủ của ô cần biết editor đã dựng xong: hộp "Hỏi đáp" gắn phím Enter và
         chế độ khoá lúc chờ câu trả lời vào chính view của editor. */
      ta.dispatchEvent(new CustomEvent('essay-editor', {
        bubbles: true, detail: { key: qid, editor: editor }
      }));
      /* Ô tự luận dựng MUỘN hơn lượt vẽ đầu nên câu cao lên sau khi pager đã đo: báo một
         lần `resize` để question_pager.js đo lại và co câu cho vừa vùng đọc. */
      window.dispatchEvent(new Event('resize'));
    }).catch(function (err) {
      if (window.console) console.warn('CKEditor tu luan khong san sang:', err);
      if (ta.__draft !== undefined || /^<p>/.test(ta.value)) ta.value = toText(asHtml(ta.__draft !== undefined ? ta.__draft : ta.value), true);
      // Bài vẫn làm được bằng textarea thường, nên ô chèn ký hiệu cũng phải có.
      if (window.mathSuggestMount) window.mathSuggestMount(ta, qid);
      ta.dispatchEvent(new CustomEvent('essay-editor', {
        bubbles: true, detail: { key: qid, editor: null }
      }));
    });
  }

  /* CKEditor tự đặt `left` cho bảng "Xem thêm" theo mép PHẢI của nút, không theo mép màn hình:
     trên điện thoại 390px bảng hơn 200px rộng bị đẩy tới left ≈ -186px, ô chọn kiểu đoạn văn và
     mấy nút đầu biến mất khỏi màn (bug_010). Style nội tuyến thì CSS không thắng nổi, nên đo lại
     và kẹp vào trong vùng nhìn thấy ngay sau lượt bấm.
     Hai khuôn selector là có chủ ý: đo trên /exam/8798 (màn 474px, 2026-12-10) thì toolbar mang
     lớp `ck-toolbar_grouping` nhưng KHÔNG có `.ck-toolbar__grouped-dropdown` — bảng nằm thẳng
     dưới `.ck-dropdown`, nên chỉ bắt khuôn grouped thì mã chạy mà không chạm trang thật. */
  var clampBound = false;

  function clampOverflowPanels(win) {
    var width = (win && win.innerWidth) || 0;
    var panels = document.querySelectorAll(
      '.ck-toolbar__grouped-dropdown .ck-dropdown__panel,'
      + ' .ck-toolbar__grouped-dropdown .ck-panel,'
      + ' .ck-toolbar .ck-dropdown__panel, .ck-toolbar .ck-panel');
    var moved = 0;
    for (var i = 0; i < panels.length; i += 1) {
      var p = panels[i];
      if (!p.getBoundingClientRect) continue;
      var r = p.getBoundingClientRect();
      if (!r.width) continue;                       // bảng đang ẩn: chưa có gì để đo
      var shift = 0;
      if (r.left < 4) shift = 4 - r.left;
      else if (width && r.right > width - 4) shift = (width - 4) - r.right;
      if (!shift) continue;
      var cur = parseFloat(p.style.left);
      p.style.left = ((isNaN(cur) ? r.left : cur) + shift) + 'px';
      moved += 1;
    }
    return moved;
  }

  /* Điểm nối cho test và cho trang đo lại khi cỡ màn đổi: trả số bảng đã phải dịch. */
  window.essayClampOverflow = clampOverflowPanels;

  function bindOverflowClamp() {
    if (clampBound) return;      // script có thể chạy lại sau mỗi mảnh AJAX: một listener là đủ
    clampBound = true;
    document.addEventListener('click', function (ev) {
      var t = ev.target;
      var btn = t && t.closest
        ? t.closest('.ck-toolbar__grouped-dropdown > .ck-dropdown__button,'
                    + ' .ck-toolbar .ck-dropdown__button') : null;
      if (!btn) return;
      // Bảng dựng SAU lượt bấm, nên đo ở lượt vẽ kế tiếp chứ không đo ngay tại đây.
      window.setTimeout(clampOverflowPanels, 0);
    });
  }

  function init() {
    bindOverflowClamp();
    [].slice.call(document.querySelectorAll('textarea.essay-box, textarea[data-editor-key]'))
      .forEach(function (ta) {
        var key = qidOf(ta);
        if (!key || ta.dataset.essayEditor) {
          return;
        }
        var made = mount(ta, key), box = ta.getBoundingClientRect ? ta.getBoundingClientRect() : { width: 0 };
        /* Ô nằm ngay màn hình đầu: chờ dựng xong bộ soạn thảo rồi trang mới hiện, khỏi thấy ô trơn biến thành ô có thanh nút. */
        if (window.Steady && box.width && box.top < window.innerHeight) window.Steady.hold(made);
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
