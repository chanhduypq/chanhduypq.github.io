/* ChatHelp — máy trả lời "Trợ giúp" chạy TRONG TRÌNH DUYỆT, chỉ dành cho bản demo tĩnh.
 *
 * `services/help_service.py` trả lời bằng SỐ THUẦN: xếp hạng mục sổ tay bằng BM25 trên
 * title+keywords+body, cộng điểm khớp nguyên cụm từ khóa, chọn DÒNG trong mục theo cùng bộ
 * điểm, rồi nối hiện trạng thật của máy (bảng trang, bảng cờ). Không có mô hình ngôn ngữ nào
 * ở giữa, nên một bản sao JS tái hiện đúng từng ký tự câu trả lời — với điều kiện có đủ số
 * liệu. `tools/export_static_site.py:chat_corpus_payload` chụp toàn bộ phần thuộc về máy chủ
 * (mục sổ tay đã lọc theo mô-đun, bảng trang, bảng cờ, bảng đường dẫn, chữ băng giai đoạn,
 * câu hỏi mẫu) xuống `/static/data/chat_corpus.json` tại lúc xuất; tệp này chỉ tồn tại trên
 * bản demo, ứng dụng thật không đọc nó.
 *
 * Vì sao phải là BẢN SAU chứ không phải "trả lời gần đúng": người xem demo bấm Trợ giúp để
 * biết phần mềm làm được gì. Một bên trả lời theo sổ tay, một bên trả lời bằng câu "chưa phát
 * hành" thì demo không chứng minh được điều gì. Test so khớp: tests/test_demo_chat_parity.py
 * chạy cùng truy vấn qua Python và Node, đòi hai bên giống hệt nhau.
 *
 * Ba chỗ dễ lệch giữa Python và JS đã được xử lý thẳng ở đây:
 *   - `len()`/cắt chuỗi của Python tính theo KÝ TỰ, JS tính theo ô UTF-16 → sổ tay có emoji
 *     (💡, 📖) nên mọi chỗ cắt dài đều đi qua `cpLen`/`cpSlice`.
 *   - `splitlines()`/`split()` của Python coi cả \x1c..\x1f, \x85 là khoảng trắng.
 *   - `str.strip(" ,-.")` và `rstrip(" .;,—-")` không có bản JS tương đương.
 */
(function (root) {
  'use strict';

  if (root.ChatHelp) return;

  // --- hằng số, chép đúng giá trị trong services/help_service.py --------------
  var CORPUS_URL = '/static/data/chat_corpus.json';
  var MAX_QUESTION = 600;
  var MAX_PAGE = 200;
  var MAX_HISTORY_MESSAGES = 6;
  var MAX_HISTORY_CHARS = 400;
  var TOP_K = 4;
  var MAX_BULLETS = 4;
  var MIN_UNIT_CHARS = 14;
  var UNIT_MAX_CHARS = 260;
  var STEP_WEIGHT = 3;
  var PHRASE_WEIGHT_UNIT = 4;
  var TITLE_WEIGHT = 1.6;
  var KEYWORD_WEIGHT = 1.6;
  var BODY_WEIGHT = 1.8;
  var PHRASE_WEIGHT = 2.0;
  var BM25_K1 = 1.4;
  var BM25_B = 0.5;
  var MIN_TERM_CHARS = 2;
  var FIELDS = [['title', TITLE_WEIGHT], ['keywords', KEYWORD_WEIGHT], ['body', BODY_WEIGHT]];
  var CARRY_MAX_QUERY_CHARS = 60;
  var CARRY_MAX_ENTRIES = 2;
  var ANSWER_MAX_CHARS = 900;
  var PRACTICE_KEYS = ['exams'];

  var WS_RUN = /[\s\u001C-\u001F\u0085]+/g;      // khuôn Python coi là khoảng trắng
  var WS_ONE = /[\s\u001C-\u001F\u0085]/;
  var STEP_NUMBER = /^\s*(\d+)[.)]\s+/;
  var MD_BULLET = /^\s*[-*]\s+(.*)$/;
  var MD_LINK = /\[([^\]]{1,80})\]\((\/[^)\s]{0,200})\)/g;

  var INTENT_WHERE = /\b(o dau|nam dau|dau roi|tim dau|vao dau|cho nao|menu nao|trang nao|mo trang|duong dan|bam (?:dau|vao|nut)|di toi|link nao)\b/;
  var INTENT_HERE = /\b(trang nay|o day|trang toi|dang mo|man hinh|nut nay)\b/;
  var INTENT_STATE = /\b(bat chua|da bat|chua bat|co bat|bat hay tat|duoc bat|dang bat|tat chua|dang tat|vi sao khong thay|khong hien|bi an|an mat)\b/;
  var INTENT_SOLVE = /\b(giai (?:cho|giup|ho|dum)|lam giup|dap an la|tinh giup|tinh cho|tim x|nghiem cua|rut gon|tich phan|dao ham|dien tich|chu vi)\b/;
  var MATH_SYMBOLS = /[*/^=≈≤≥√∑∫°]|\d\s*[+\-]\s*\d|\d\s*[x×:]\s*\d/;
  var MIN_MATH_DIGITS = 2;

  // --- chữ và ký tự ----------------------------------------------------------
  function cps(text) { return Array.from(String(text == null ? '' : text)); }
  function cpLen(text) { return cps(text).length; }
  function cpSlice(text, from, to) { return cps(text).slice(from, to).join(''); }

  /* Ba quy tắc kế tiếp nhau y hệt `normalize()`: NFD rồi bỏ dấu thanh (mọi ký tự nhóm Mn),
     đ → d, cuối cùng chỉ giữ chữ/số và ép khoảng trắng về một ô. */
  function normalize(text) {
    var s = String(text == null ? '' : text).toLowerCase().normalize('NFD');
    s = s.replace(/\p{Mn}/gu, '').replace(/đ/g, 'd');
    s = s.replace(/[^a-z0-9\s]/g, ' ').replace(WS_RUN, ' ');
    return trimSpace(s);
  }

  function trimSpace(text) {
    var s = String(text == null ? '' : text);
    var start = 0, end = s.length;
    while (start < end && WS_ONE.test(s.charAt(start))) start++;
    while (end > start && WS_ONE.test(s.charAt(end - 1))) end--;
    return s.slice(start, end);
  }

  function rstripChars(text, set) {
    var s = String(text == null ? '' : text);
    var end = s.length;
    while (end > 0 && set.indexOf(s.charAt(end - 1)) >= 0) end--;
    return s.slice(0, end);
  }

  /* `" ".join(raw.strip().split())` của Python: mọi khoảng trắng thành một ô. */
  function squeeze(text) { return cps(trimSpace(text)).join('').replace(WS_RUN, ' '); }

  function words(text) { return normalize(text).split(' ').filter(function (w) { return w; }); }

  function tokenSet(text) {
    var out = new Set();
    words(text).forEach(function (w) { if (w.length >= 3) out.add(w); });
    return out;
  }

  function termList(text) {
    return words(text).filter(function (w) { return w.length >= MIN_TERM_CHARS; });
  }

  function termSet(text) { return new Set(termList(text)); }

  function intersectSize(a, b) {
    var n = 0;
    a.forEach(function (item) { if (b.has(item)) n++; });
    return n;
  }

  function counts(list) {
    var map = new Map();
    list.forEach(function (item) { map.set(item, (map.get(item) || 0) + 1); });
    return map;
  }

  // --- ngữ liệu --------------------------------------------------------------
  var corpus = null;
  var index = null;
  var loading = null;

  function useCorpus(data) {
    corpus = data || null;
    index = corpus ? buildIndex(corpus.entries || []) : null;
    return !!corpus;
  }

  function load() {
    if (corpus) return Promise.resolve(true);
    if (loading) return loading;
    loading = fetch(CORPUS_URL, { cache: 'force-cache' })
      .then(function (resp) {
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        return resp.json();
      })
      .then(useCorpus)
      .catch(function () { corpus = null; index = null; return false; });
    return loading;
  }

  function ready() { return !!index; }

  function buildIndex(entries) {
    var docs = entries.map(docOf);
    return { entries: entries, docs: docs, stats: statsOf(docs) };
  }

  function docOf(entry) {
    var tf = {}, length = {}, seen = new Set();
    FIELDS.forEach(function (field) {
      var name = field[0];
      var text = name === 'keywords'
        ? (entry.keywords || []).join(' ')
        : (entry[name] || '');
      var map = counts(termList(text));
      var total = 0;
      map.forEach(function (value) { total += value; });
      tf[name] = map;
      length[name] = total;
      map.forEach(function (_value, key) { seen.add(key); });
    });
    return { entry: entry, tf: tf, length: length, terms: seen };
  }

  function statsOf(docs) {
    var total = docs.length || 1;
    var df = new Map();
    docs.forEach(function (doc) {
      doc.terms.forEach(function (term) { df.set(term, (df.get(term) || 0) + 1); });
    });
    var idf = new Map();
    df.forEach(function (count, term) {
      idf.set(term, Math.log(1 + (total - count + 0.5) / (count + 0.5)));
    });
    var avg = {};
    FIELDS.forEach(function (field) {
      var name = field[0], sum = 0;
      docs.forEach(function (doc) { sum += doc.length[name]; });
      avg[name] = Math.max(1.0, sum / total);
    });
    return { size: total, idf: idf, avg: avg };
  }

  function bm25(doc, queryTerms, stats) {
    var score = 0.0;
    FIELDS.forEach(function (field) {
      var name = field[0], weight = field[1];
      var map = doc.tf[name];
      if (!map || !map.size) return;
      var norm = BM25_K1 * (1 - BM25_B + BM25_B * doc.length[name] / stats.avg[name]);
      queryTerms.forEach(function (term) {
        var tf = map.get(term);
        if (!tf) return;
        var value = stats.idf.get(term);
        if (!value) return;
        score += weight * value * tf * (BM25_K1 + 1) / (tf + norm);
      });
    });
    return score;
  }

  function phraseBonus(entry, qNorm, qTokens) {
    var score = 0;
    (entry.keywords || []).forEach(function (kw) {
      var kNorm = normalize(kw);
      if (!kNorm) return;
      if (kNorm.indexOf(' ') >= 0) {
        if (qNorm.indexOf(kNorm) >= 0) score += 5;
      } else if (qTokens.has(kNorm)) {
        score += 3;
      }
    });
    if (qTokens.size) score += 2 * intersectSize(qTokens, tokenSet(entry.title || ''));
    if (qNorm && score) {
      var head = normalize(entry.title || '').split(':')[0].replace(/^\s+|\s+$/g, '');
      if (head.length >= 4 && (qNorm === head || qNorm.indexOf(head + ' ') === 0
                               || head.indexOf(qNorm + ' ') === 0)) score += 4;
    }
    return score;
  }

  function rank(query) {
    var qNorm = normalize(query);
    var qTokens = tokenSet(query);
    var queryTerms = termSet(qNorm);
    var scored = [];
    index.docs.forEach(function (doc) {
      var score = PHRASE_WEIGHT * phraseBonus(doc.entry, qNorm, qTokens);
      if (queryTerms.size) score += bm25(doc, queryTerms, index.stats);
      if (score > 0) scored.push([score, doc.entry]);
    });
    scored.sort(function (a, b) {
      if (a[0] !== b[0]) return b[0] - a[0];
      return a[1].id < b[1].id ? -1 : (a[1].id > b[1].id ? 1 : 0);
    });
    return scored;
  }

  function fallbackEntries() {
    var wanted = { 'tong-quan': true, 'loi-thuong-gap': true };
    return (index ? index.entries : []).filter(function (e) { return wanted[e.id]; });
  }

  function retrieve(query, topK) {
    var scored = rank(query);
    if (!scored.length) return fallbackEntries();
    var limit = topK == null ? TOP_K : topK;
    return scored.slice(0, limit).map(function (item) { return item[1]; });
  }

  // --- bảng tra của bản demo -------------------------------------------------
  function navKeyFor(path) {
    var raw = String(path == null ? '' : path);
    var alias = (corpus && corpus.nav_keys) ? corpus.nav_keys[raw] : '';
    if (alias) return alias;
    var bestKey = '', bestLen = 0;
    var table = (corpus && corpus.nav_paths) || {};
    Object.keys(table).forEach(function (key) {
      (table[key] || []).forEach(function (prefix) {
        if ((raw === prefix || raw.indexOf(prefix + '/') === 0) && prefix.length > bestLen) {
          bestKey = key;
          bestLen = prefix.length;
        }
      });
    });
    return bestKey;
  }

  function bannerText(stage) {
    var map = (corpus && corpus.banners) || {};
    return map[String(stage)] || '';
  }

  /* `/duong-dan` của sổ tay -> tên tệp thật trên Pages; đường dẫn lạ giữ nguyên. */
  function href(path) {
    var map = (corpus && corpus.hrefs) || {};
    return map[String(path == null ? '' : path)] || String(path == null ? '' : path);
  }

  function localize(text) {
    return String(text == null ? '' : text).replace(MD_LINK, function (match, label, path) {
      return '[' + label + '](' + href(path) + ')';
    });
  }

  // --- hội thoại -------------------------------------------------------------
  function cleanHistory(history) {
    var out = [];
    (history || []).forEach(function (item) {
      if (!item || typeof item !== 'object') return;
      var role = item.role;
      if (role !== 'user' && role !== 'assistant') return;
      var content = cpSlice(trimSpace(item.content == null ? '' : String(item.content)), 0, MAX_HISTORY_CHARS);
      if (content) out.push({ role: role, content: content });
    });
    return out.slice(-MAX_HISTORY_MESSAGES);
  }

  function lastUserText(history) {
    for (var i = (history || []).length - 1; i >= 0; i--) {
      if (history[i] && history[i].role === 'user') return String(history[i].content || '');
    }
    return '';
  }

  /* Khớp NGUYÊN TỪ, không phải chuỗi con — cùng lý do với bản Python: "nó nằm ở đâu" dính
     "nam" trong "năm" và mất luôn ngữ cảnh nếu chỉ tìm substring. */
  function mentionsFeature(qNorm) {
    var text = String(qNorm || '');
    var entries = (index && index.entries) || [];
    for (var i = 0; i < entries.length; i++) {
      var keywords = entries[i].keywords || [];
      for (var j = 0; j < keywords.length; j++) {
        var phrase = trimSpace(normalize(keywords[j]));
        if (phrase.length < 3) continue;
        var from = 0, at;
        while ((at = text.indexOf(phrase, from)) >= 0) {
          var before = at > 0 ? text.charAt(at - 1) : '';
          var after = at + phrase.length < text.length ? text.charAt(at + phrase.length) : '';
          if (!/\w/.test(before) && !/\w/.test(after)) return true;
          from = at + 1;
        }
      }
    }
    return false;
  }

  function carryEntries(question, history) {
    var q = trimSpace(question == null ? '' : String(question));
    var last = lastUserText(cleanHistory(history));
    if (!last || cpLen(q) > CARRY_MAX_QUERY_CHARS) return [];
    if (mentionsFeature(normalize(q))) return [];
    return retrieve(last).slice(0, CARRY_MAX_ENTRIES);
  }

  function shortTitle(title) {
    var text = String(title == null ? '' : title).split(/[:|(]/)[0];
    text = rstripChars(trimSpace(text), ' ,-.');
    return rstripChars(cpSlice(text, 0, 70), '!?.');
  }

  function followUps(entries, limit) {
    var max = limit == null ? 3 : limit;
    var picked = [];
    var used = new Set();
    (entries || []).forEach(function (e) { used.add(e.id); });
    if (entries && entries.length) {
      var seed = entries[0];
      var probe = [seed.title || '', (seed.keywords || []).join(' ')].join(' ');
      var ranked = rank(probe);
      for (var i = 0; i < ranked.length; i++) {
        var entry = ranked[i][1];
        if (used.has(entry.id)) continue;
        var title = shortTitle(entry.title);
        if (title) picked.push('Hướng dẫn ' + title + '?');
        if (picked.length >= max) return picked;
      }
    }
    var starters = (corpus && corpus.starters) || [];
    for (var k = 0; k < starters.length; k++) {
      if (picked.indexOf(starters[k]) < 0) picked.push(starters[k]);
      if (picked.length >= max) break;
    }
    return picked;
  }

  // --- chọn dòng trả lời -----------------------------------------------------
  function unitTerms(line) { return termSet(line); }

  /* Cắt ở NGÕ CÂU gần trần. Python trả chỉ số theo ký tự nên mọi phép ở đây chạy trên MẢNG
     code point, nếu không thì một emoji đứng trước sẽ làm lệch chỗ cắt. */
  function clip(line) {
    var arr = cps(line);
    if (arr.length <= UNIT_MAX_CHARS) return line;
    var head = arr.slice(0, UNIT_MAX_CHARS);
    function rfindPair(a, b) {
      for (var i = head.length - 1; i >= 0; i--) {
        if (head[i] === a && head[i + 1] === b) return i;
      }
      return -1;
    }
    var cut = Math.max(rfindPair('.', ' '), rfindPair(';', ' '), rfindPair('—', ' '));
    var lastSpace = head.lastIndexOf(' ');
    if (cut < Math.floor(UNIT_MAX_CHARS * 0.5)) cut = lastSpace;
    if (cut > 0) return rstripChars(head.slice(0, cut).join(''), ' .;,\u2014-') + '…';
    return trimSpace(head.join('')) + '…';
  }

  function unitsOf(entry) {
    var units = [];
    String((entry && entry.body) || '').split(/\r\n|\r|\n|\u000B|\f|\u0085|\u2028|\u2029/)
      .forEach(function (raw) {
        var line = squeeze(raw);
        if (cpLen(line) < MIN_UNIT_CHARS || line.charAt(0) === '#') return;
        var numbered = STEP_NUMBER.exec(line);
        units.push({
          text: cpSlice(line, 0, UNIT_MAX_CHARS),
          step: !!(MD_BULLET.exec(line) || numbered),
          order: numbered ? parseInt(numbered[1], 10) : 0,
          terms: unitTerms(line)
        });
      });
    return units;
  }

  function unitScore(unit, qTerms, qNorm) {
    if (!qTerms.size) return unit.step ? STEP_WEIGHT : 1;
    var hits = intersectSize(qTerms, unit.terms);
    var whole = qNorm.length >= 6 && !!qNorm && normalize(unit.text).indexOf(qNorm) >= 0;
    if (!hits && !whole) return 0.0;
    var score = 2.0 * hits + (unit.step ? STEP_WEIGHT : 0) + (whole ? PHRASE_WEIGHT_UNIT : 0);
    return score - Math.max(0, (cpLen(unit.text) - 140) / 140.0);
  }

  function pickUnits(entries, qNorm, qTerms, limit) {
    var max = limit == null ? MAX_BULLETS : limit;
    var best = [];
    for (var position = 0; position < Math.min(2, (entries || []).length); position++) {
      var weight = position === 0 ? 1.0 : 0.6;
      var units = unitsOf(entries[position]);
      for (var index2 = 0; index2 < units.length; index2++) {
        var score = unitScore(units[index2], qTerms, qNorm) * weight;
        if (score > 0) best.push([score, position, index2, units[index2]]);
      }
    }
    if (!best.length) {
      return entries && entries.length ? unitsOf(entries[0]).slice(0, max) : [];
    }
    best.sort(function (a, b) {
      if (a[0] !== b[0]) return b[0] - a[0];
      if (a[1] !== b[1]) return a[1] - b[1];
      return a[2] - b[2];
    });
    var chosen = [];
    var steps = new Map();
    best.forEach(function (item) {
      var unit = item[3];
      if (unit.order) {
        if (!steps.has(item[1])) steps.set(item[1], []);
        steps.get(item[1]).push(unit.order);
      }
      chosen.push(item);
    });
    steps.forEach(function (orders, position) {
      var min = Math.min.apply(null, orders);
      if (min <= 1) return;
      var wanted = min - 1;
      var units = unitsOf(entries[position]);
      for (var i = 0; i < units.length; i++) {
        if (units[i].order === wanted) chosen.push([0, position, i, units[i]]);
      }
    });
    chosen.sort(function (a, b) { return a[1] - b[1] || a[2] - b[2]; });
    var seen = new Set(), out = [];
    chosen.forEach(function (item) {
      var key = cpSlice(normalize(item[3].text), 0, 80);
      if (seen.has(key)) return;
      seen.add(key);
      out.push(item[3]);
    });
    return out.slice(0, max);
  }

  // --- hiện trạng của bản demo ----------------------------------------------
  function rowStateLine(row, label) {
    var bits = [];
    if (row.visible === false) {
      bits.push('menu này **đang bị ẩn** trên máy này — bật lại ở trang "Cài đặt" → tab '
                + '"Giao diện" rồi nhìn lại thanh menu');
    }
    var path = row.path || '';
    if (path) bits.unshift('đường dẫn `' + path + '`');
    var stage = parseInt(row.stage || 0, 10) || 0;
    if (stage) bits.push('trang đang gắn băng ' + (bannerText(stage) || ('mức ' + stage)));
    if (!bits.length) return '';
    return '- ' + label + ': ' + bits.join('; ') + '.';
  }

  function pathLines(entry, pages) {
    var lines = [], seen = new Set();
    var body = String((entry && entry.body) || ''), match;
    MD_LINK.lastIndex = 0;
    while ((match = MD_LINK.exec(body)) !== null) {
      var label = match[1], path = match[2];
      if (seen.has(path)) continue;
      seen.add(path);
      var key = navKeyFor(path);
      var row = pages[key || ''];
      if (row) {
        var line = rowStateLine(row, row.label || label);
        lines.push(line || '- Mở tại [' + label + '](' + path + ').');
      } else {
        lines.push('- Trang [' + label + '](' + path + ') **không có trong bản đang chạy** — '
                   + 'xem danh sách trang ở [Hướng dẫn sử dụng](/help).');
      }
      if (lines.length >= 2) break;
    }
    return lines;
  }

  function stateLines(qNorm, qTerms, pages, flags) {
    var lines = [];
    var flagKeys = Object.keys(flags || {});
    for (var i = 0; i < flagKeys.length; i++) {
      var item = flags[flagKeys[i]] || {};
      var labelWords = unitTerms(item.label || '');
      if (!labelWords.size || !intersectSize(labelWords, qTerms)) continue;
      if (item.on === null || item.on === undefined) {
        lines.push('- ' + item.label + ': chưa đọc được trạng thái trên máy này.');
      } else if (item.on) {
        lines.push('- ' + item.label + ': **đang bật**.');
      } else {
        lines.push('- ' + item.label + ': **đang TẮT** — bật lại ở trang "Cài đặt" → tab "Hệ thống".');
      }
      if (lines.length >= 2) return lines;
    }
    var pageKeys = Object.keys(pages || {});
    for (var j = 0; j < pageKeys.length; j++) {
      var row = pages[pageKeys[j]] || {};
      var label = row.label || '';
      var words = unitTerms(label);
      if (!words.size || !intersectSize(words, qTerms)) continue;
      var line2 = rowStateLine(row, 'Trang ' + label);
      lines.push(line2 || '- Trang ' + label + ': đang hiện, đường dẫn `' + (row.path || '') + '`.');
      if (lines.length >= 3) break;
    }
    return lines;
  }

  function practicePath(pages) {
    for (var i = 0; i < PRACTICE_KEYS.length; i++) {
      var row = pages[PRACTICE_KEYS[i]] || {};
      if (row.path) return String(row.path);
    }
    return '';
  }

  function mathLines(pages) {
    var keys = (corpus && corpus.module_keys) || [];
    var lead = keys.indexOf('hoc_toan') >= 0
      ? '- Trợ giúp này chỉ hướng dẫn **cách dùng ứng dụng**, không giải bài tập.'
      : '- Trợ giúp này chỉ hướng dẫn **cách dùng ứng dụng**.'
    var out = [lead];
    var practice = practicePath(pages);
    if (practice) {
      var row = {};
      for (var i = 0; i < PRACTICE_KEYS.length; i++) {
        if (pages[PRACTICE_KEYS[i]]) { row = pages[PRACTICE_KEYS[i]] || {}; break; }
      }
      var label = String(row.label || 'Luyện thi');
      var line = '- Muốn làm bài rồi xem lời giải: vào [' + label + '](' + practice + '), chọn '
                 + 'lớp rồi chọn loại đề (giữa học kì, cuối học kì, cuối năm, tự luyện), làm '
                 + 'xong bấm **Nộp bài**, ở trang kết quả có **Xem lời giải** cho từng câu.';
      if (row && Object.keys(row).length && row.visible === false) {
        line += ' Menu "' + label + '" đang bị ẩn trên thanh menu — bật lại ở "Cài đặt" → tab '
                + '"Giao diện", còn đường dẫn thì vào được bình thường.';
      }
      out.push(line);
    } else {
      out.push('- Bản này không nạp trang làm bài nên trợ giúp không chỉ được đường dẫn.');
    }
    return out;
  }

  function currentPageLine(page, pages) {
    var raw = trimSpace(page == null ? '' : String(page));
    if (raw.charAt(0) !== '/' || raw.indexOf('//') === 0) return '';
    var path = cpSlice(trimSpace(raw.split('?')[0].split('#')[0]) || '/', 0, MAX_PAGE);
    path = path.replace(/\.html$/, '') || '/';   // cùng luật với `_current_page_line`: .html là tên tệp demo
    var key = navKeyFor(path);
    var row = pages[key || ''];
    if (!row) return '- Trang bạn đang mở (' + path + ') không thuộc menu nào của hệ thống.';
    var bits = ['là **' + (row.label != null ? row.label : key) + '**'];
    if (row.path && row.path !== path) bits.push('đường dẫn gốc `' + row.path + '`');
    if (row.visible === false) {
      bits.push('menu này **đang bị ẩn** (bật lại ở "Cài đặt" → tab "Giao diện")');
    }
    var stage = parseInt(row.stage || 0, 10) || 0;
    if (stage) bits.push('đang gắn băng ' + (bannerText(stage) || ('mức ' + stage)));
    return '- Trang bạn đang mở ' + bits.join('; ') + '.';
  }

  function looksLikeMath(text) {
    var raw = String(text == null ? '' : text);
    if (INTENT_SOLVE.test(normalize(raw))) return true;
    return (raw.match(/\d/g) || []).length >= MIN_MATH_DIGITS && MATH_SYMBOLS.test(raw);
  }

  function composeAnswer(entries, question, page) {
    var qNorm = normalize(question);
    var qTerms = termSet(qNorm);
    var pages = (corpus && corpus.pages) || {};
    var blocks = [];
    if (looksLikeMath(question)) {
      blocks = mathLines(pages);
    } else {
      if (!entries || !entries.length) {
        blocks.push('- Sổ tay chưa có hướng dẫn cho việc này.');
      } else {
        var top = entries[0];
        blocks.push('**' + trimSpace(top.title || '') + '**');
        if (INTENT_HERE.test(qNorm)) {
          var here = currentPageLine(page, pages);
          if (here) blocks.push(here);
        }
        if (INTENT_WHERE.test(qNorm)) blocks = blocks.concat(pathLines(top, pages));
        if (INTENT_STATE.test(qNorm)) {
          blocks = blocks.concat(stateLines(qNorm, qTerms, pages, (corpus && corpus.flags) || {}));
        }
        pickUnits(entries, qNorm, qTerms).forEach(function (unit) {
          var first = unit.text.charAt(0);
          blocks.push(first === '-' || first === '*' ? unit.text : '- ' + unit.text);
        });
      }
    }
    var text = blocks.filter(function (item) { return item; }).join('\n');
    if (cpLen(text) > ANSWER_MAX_CHARS) {
      var cut = cpSlice(text, 0, ANSWER_MAX_CHARS);
      var tail = cpSlice(cut, Math.max(0, cpLen(cut) - 120));
      text = tail.indexOf('\n') >= 0 ? cut.slice(0, cut.lastIndexOf('\n')) : cut;
    }
    return text;
  }

  function entriesFor(question, history) {
    var q = cpSlice(trimSpace(question == null ? '' : String(question)), 0, MAX_QUESTION);
    var out = [], seen = new Set();
    carryEntries(q, history).concat(retrieve(q)).forEach(function (entry) {
      if (seen.has(entry.id)) return;
      seen.add(entry.id);
      out.push(entry);
    });
    return out.slice(0, TOP_K);
  }

  function ask(question, history, page) {
    if (!ready()) throw new Error('ChatHelp: chưa nạp ngữ liệu');
    var q = cpSlice(trimSpace(question == null ? '' : String(question)), 0, MAX_QUESTION);
    var entries = entriesFor(q, history);
    return {
      question: q,
      entries: entries.map(function (e) { return e.id; }),
      answer: composeAnswer(entries, q, page),
      sources: entries.map(function (e) { return { id: e.id, title: e.title }; }),
      suggestions: followUps(entries)
    };
  }

  /* Cùng khuôn với `stream_answer`: từng dòng một, kết thúc bằng [DONE] do client tự thêm. */
  function streamLines(answer) {
    return String(answer == null ? '' : answer).split('\n').map(function (line) { return line + '\n'; });
  }

  root.ChatHelp = {
    CORPUS_URL: CORPUS_URL,
    MAX_QUESTION: MAX_QUESTION,
    load: load,
    ready: ready,
    setCorpus: useCorpus,
    ask: ask,
    answer: function (question, history, page) { return ask(question, history, page).answer; },
    streamLines: streamLines,
    localize: localize,
    href: href,
    normalize: normalize,
    rank: function (query) { return rank(query).map(function (i) { return [i[1].id, i[0]]; }); }
  };

  if (typeof module === 'object' && module.exports) module.exports = root.ChatHelp;
})(typeof window !== 'undefined' ? window : globalThis);
