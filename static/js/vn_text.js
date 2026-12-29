/* Chữ Việt gõ bằng bộ gõ nào, dán từ phông nào cũng thành Unicode dựng sẵn (NFC).

   Bản JS của services/vn_charset.py + services/vi_syllable.py (tests/test_vn_charset.py so hai bản trên cùng bộ
   mẫu): TCVN3/ABC (.VnTime), VNI-Windows (VNI-Times), Unicode tổ hợp, UTF-8 bị đọc nhầm. Chỉ đổi khi chữ gốc
   không đọc được thành âm tiết tiếng Việt còn chữ sau khi đổi thì đọc được.

   Ba việc tệp này tự làm trên mọi trang:
     1. dán chữ phông cổ vào ô nhập hay khung soạn thảo -> chèn bản đã đổi;
     2. rời ô nhập, bấm Enter hoặc nộp form -> đưa chữ trong ô về NFC (trừ mật khẩu và ô có `data-raw`);
     3. bộ gõ đang ghép chữ thì Enter/Tab/Esc là phím CỦA BỘ GÕ: không cho trang hiểu thành "gửi". */
(function (global) {
  'use strict';

  var TCVN_SRC = '¡¢§£¤¥¦¨©ª«¬\u00ad®¸µ¶·¹¾»¼½ÆÊÇÈÉËÐÌÎÏÑÕÒÓÔÖÝ×ØÜÞãßáâäèåæçéíêëìîóïñòôøõö÷ùýúûüþ', TCVN_DST = 'ĂÂĐÊÔƠƯăâêôơưđáàảãạắằẳẵặấầẩẫậéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ';
  var TCVN = {}, i;
  for (i = 0; i < TCVN_SRC.length; i++) TCVN[TCVN_SRC.charAt(i)] = TCVN_DST.charAt(i);
  var VNI_ONE = {"Ô": "Ơ", "ô": "ơ", "Ö": "Ư", "ö": "ư", "Ñ": "Đ", "ñ": "đ", "Í": "Í", "í": "í", "Ì": "Ì", "ì": "ì", "Æ": "Ỉ", "æ": "ỉ", "Ó": "Ĩ", "ó": "ĩ", "Ò": "Ị", "ò": "ị", "Î": "Ỵ", "î": "ỵ"};
  var TONE = {'ù': '\u0301', 'ø': '\u0300', 'û': '\u0309', 'õ': '\u0303', 'ï': '\u0323'};
  var HAT = {'â': '\u0302', 'á': '\u0302\u0301', 'à': '\u0302\u0300', 'å': '\u0302\u0309',
             'ã': '\u0302\u0303', 'ä': '\u0302\u0323'};
  var BREVE = {'ê': '\u0306', 'é': '\u0306\u0301', 'è': '\u0306\u0300', 'ú': '\u0306\u0309',
               'ü': '\u0306\u0303', 'ë': '\u0306\u0323'};
  var MARKS = {a: [TONE, HAT, BREVE], e: [TONE, HAT], o: [TONE, HAT], u: [TONE], y: [TONE],
               'ô': [TONE], 'ö': [TONE]};
  var VNI_PAIR = /([AaEeOoUuYyÔôÖö])([ÙØÛÕÏÂÁÀÅÃÄÊÉÈÚÜËùøûõïâáàåãäêéèúüë])/g;
  var WORD = new RegExp('[A-Za-zÀ-ÖØ-öø-ÿ' + TCVN_SRC + '\\u0100-\\u024f\\u1ea0-\\u1ef9]+', 'g');
  var LETTER = /[A-Za-zÀ-ÖØ-öø-ÿ]/;
  var SIGNS_ONLY = /^[A-Za-z×÷·±µ°¹²³»«§®©¬½¼¾\u00ad]+$/;
  var ALIEN = /[ßäåöüëïñçîûæøÿþ]/i;
  var STRONG = /[a-z][¸¶¨]|[a-z]µ[a-z]/i;
  var MOJI_RUN = /[\u0080-\u00ff\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u0192\u02c6\u02dc\u2013-\u2026\u2030\u2039\u203a\u20ac\u2122]{2,}/g;
  var MOJI_HINT = /[ÃÄÅÆ][\u0080-\u00bf\u0152-\u0192\u2013-\u2122]|á[º»]|â€/;
  var MOJI_OK = /^[\u00a0«»°²³½×÷ÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚÝàáâãèéêìíòóôõùúýĂăĐđĨĩŨũƠơƯư\u1ea0-\u1ef9–—‘’“”•…₫]+$/;
  var VIET_ONLY = /[ĂăĐđĨĩŨũƠơƯư\u1ea0-\u1ef9]/;
  var CP1252 = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
  var ASCII = /^[\u0000-\u007f]*$/;
  var MAX_SCAN = 200000;

  /* ---- âm tiết (services/vi_syllable.py) ---- */
  var ONSETS = ["ngh", "ng", "nh", "ch", "gh", "gi", "kh", "ph", "th", "tr", "qu", "b", "c", "d", "đ", "g", "h", "k", "l", "m", "n", "p", "r", "s", "t", "v", "x", ""];
  var RHYMES = {};
  'a ac ach ai am an ang anh ao ap at au ay e ec em en eng eo ep et i ia ich im in inh ip it iu iêc iêm iên iêng iêp iêt iêu o oa oac oach oai oam oan oang oanh oao oap oat oay oc oe oen oeo oet oi om on ong ooc oong op ot oăc oăm oăn oăng oăt u ua uc ue ui um un ung up ut uy uya uych uyn uynh uyp uyt uyu uyên uyêt uâ uân uâng uât uây uê uêch uênh uêt uôc uôi uôm uôn uông uôt uơ y yêm yên yêng yêt yêu âc âm ân âng âp ât âu ây ê êch êm ên ênh êp êt êu ô ôc ôi ôm ôn ông ôp ôt ăc ăm ăn ăng ăp ăt ơ ơi ơm ơn ơp ơt ư ưa ưc ưi ưm ưn ưng ưp ưt ưu ươc ươi ươm ươn ương ươp ươt ươu'.split(' ').forEach(function (r) { RHYMES[r] = 1; });
  var TONE_OF = {'\u0300': 2, '\u0301': 1, '\u0309': 3, '\u0303': 4, '\u0323': 5};
  var MOD = {'a\u0302': 'â', 'a\u0306': 'ă', 'e\u0302': 'ê', 'o\u0302': 'ô', 'o\u031b': 'ơ', 'u\u031b': 'ư'};

  function has(map, key) { return Object.prototype.hasOwnProperty.call(map, key); }

  function rhymeOk(onset, rhyme, tone) {
    var ok;
    if (onset === 'qu') {
      ok = rhyme === 'i' || (has(RHYMES, rhyme) && rhyme.charAt(0) !== 'u') ||
           (rhyme.charAt(0) === 'y' && has(RHYMES, 'u' + rhyme));
    } else if (onset === 'gi') {
      ok = has(RHYMES, rhyme) || rhyme === '' || has(RHYMES, 'i' + rhyme);
    } else {
      ok = has(RHYMES, rhyme);
    }
    return ok && !(tone >= 2 && tone <= 4 && /(?:c|ch|p|t)$/.test(rhyme));
  }

  function isValid(word) {
    var w = String(word || '').normalize('NFC').toLowerCase();
    if (!w || !/^\p{L}+$/u.test(w)) return false;
    var letters = [], tones = 0, tone = 0, nfd = w.normalize('NFD');
    for (var k = 0; k < nfd.length; k++) {
      var ch = nfd.charAt(k);
      if (has(TONE_OF, ch)) { tones += 1; tone = TONE_OF[ch]; continue; }
      if (/[\u0302\u0306\u031b]/.test(ch)) {
        var key = (letters[letters.length - 1] || '') + ch;
        if (!has(MOD, key)) return false;
        letters[letters.length - 1] = MOD[key];
        continue;
      }
      if (/\p{M}/u.test(ch)) return false;
      letters.push(ch);
    }
    var base = letters.join('');
    if (tones > 1 || !/[aăâeêioôơuưy]/.test(base)) return false;
    return ONSETS.some(function (o) { return base.indexOf(o) === 0 && rhymeOk(o, base.slice(o.length), tone); });
  }

  /* ---- đổi mã ---- */
  function each(text, map) {
    return text.replace(/[\u0080-\uffff]/g, function (c) { return has(map, c) ? map[c] : c; });
  }
  function fromTcvn3(text) { return each(text, TCVN); }
  function fromVni(text) {
    var out = '', last = 0, m;
    VNI_PAIR.lastIndex = 0;
    while ((m = VNI_PAIR.exec(text))) {
      var found = '';
      MARKS[m[1].toLowerCase()].forEach(function (set) { found = found || set[m[2].toLowerCase()] || ''; });
      out += each(text.slice(last, m.index), VNI_ONE);
      out += found ? each(m[1], VNI_ONE) + found : m[0];
      last = m.index + m[0].length;
    }
    return (out + each(text.slice(last), VNI_ONE)).normalize('NFC');
  }
  function fromMojibake(text) {
    if (!MOJI_HINT.test(text) || VIET_ONLY.test(text) || typeof TextDecoder !== 'function') return text;
    return text.replace(MOJI_RUN, function (run, at0) {
      var bytes = [];
      for (var k = 0; k < run.length; k++) {
        var at = CP1252.indexOf(run.charAt(k)), code = run.charCodeAt(k);
        if (at >= 0) bytes.push(0x80 + at);
        else if (code <= 0xff) bytes.push(code);
        else return run;
      }
      var done, before = text.charAt(at0 - 1);
      try { done = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(new Uint8Array(bytes)); }
      catch (e) { return run; }
      return MOJI_OK.test(done) && !(/\p{Lu}/u.test(before) && /^\p{Ll}/u.test(done)) ? done : run;
    });
  }

  function markedWords(text) {
    return (text.match(WORD) || []).filter(function (w) { return !ASCII.test(w) && LETTER.test(w); });
  }
  function valid(words) { return words.filter(isValid).length; }

  function legacyKind(text) {
    var words = markedWords(text.slice(0, MAX_SCAN));
    if (!words.length) return '';
    var before = valid(words);
    if (before * 2 > words.length) return '';
    var seen = words.filter(function (w, k) { return words.indexOf(w) === k; });
    if (seen.length < 2 && !STRONG.test(seen[0])) return '';
    if (!seen.some(function (w) { return /[À-ÖØ-öø-ÿ]/.test(w) || STRONG.test(w); })) return '';
    var best = 0, kind = '';
    [['tcvn3', fromTcvn3], ['vni', fromVni]].forEach(function (pair) {
      var after = valid(words.map(pair[1]));
      if (after > best) { best = after; kind = pair[0]; }
    });
    if (!kind || best * 10 < words.length * 8) return '';
    var conv = kind === 'tcvn3' ? fromTcvn3 : fromVni, gain = best - before;
    var alien = seen.some(function (w) { return (ALIEN.test(w) || STRONG.test(w)) && isValid(conv(w)); });
    return gain >= 2 || (gain === 1 && alien) ? kind : '';
  }

  function convertLines(text, conv) {
    return text.split('\n').map(function (line) {
      var words = markedWords(line);
      if (!words.length || valid(words.map(conv)) <= valid(words)) return line;
      return line.replace(WORD, function (word) {
        if (ASCII.test(word) || !LETTER.test(word)) return word;
        var done = conv(word);
        return SIGNS_ONLY.test(word) && !isValid(done) ? word : done;
      });
    }).join('\n');
  }

  function fix(value) {
    if (typeof value !== 'string' || ASCII.test(value)) return value;
    var out = fromMojibake(value.normalize('NFC'));
    var kind = legacyKind(out);
    if (kind) out = convertLines(out, kind === 'tcvn3' ? fromTcvn3 : fromVni);
    return out.replace(/Ð|Ɖ/g, 'Đ').replace(/ð/g, 'đ').normalize('NFC');
  }

  /* Bỏ dấu + chữ thường để tìm: "nguyen" ra "Nguyễn", gõ có dấu kiểu nào cũng khớp. */
  function fold(value) {
    return fix(String(value === null || value === undefined ? '' : value)).replace(/[đĐ]/g, 'd')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  global.vnText = {fix: fix, fold: fold, isValid: isValid, legacyKind: legacyKind};

  /* ---- gắn vào trang ---- */
  var doc = global.document;
  if (!doc || !global.addEventListener) return;

  function typable(el) {
    if (!el || !el.tagName || el.readOnly || el.disabled || el.hasAttribute('data-raw')) return false;
    if (el.tagName === 'TEXTAREA') return true;
    return el.tagName === 'INPUT' && /^(?:text|search|)$/.test(el.getAttribute('type') || '');
  }
  function editable(el) { return !!(el && el.closest && el.closest('[contenteditable="true"]')); }

  global.addEventListener('paste', function (ev) {
    var data = ev.clipboardData;
    var rich = editable(ev.target);
    if (ev.defaultPrevented || !data || (!rich && !typable(ev.target))) return;
    var raw = data.getData('text/plain') || '';
    if (ASCII.test(raw)) return;
    /* Chỉ chen vào khi chữ dán là mã CỔ; chữ Unicode thường để trang tự xử như cũ. */
    var done = fix(raw);
    if (done === raw.normalize('NFC')) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    if (rich && typeof DataTransfer === 'function') {
      /* CKEditor chỉ nhận chữ qua sự kiện dán của chính nó: phát lại lượt dán với chữ đã đổi. */
      var carry = new DataTransfer();
      carry.setData('text/plain', done);
      ev.target.dispatchEvent(new ClipboardEvent('paste', {clipboardData: carry, bubbles: true, cancelable: true}));
      return;
    }
    doc.execCommand('insertText', false, done);
  }, true);

  function tidy(el) {
    if (!typable(el) || /pass|token|secret|key/i.test(el.name || '')) return;
    var done = fix(el.value);
    if (done !== el.value) el.value = done;
  }

  global.addEventListener('change', function (ev) { tidy(ev.target); }, true);
  global.addEventListener('submit', function (ev) {
    if (ev.target && ev.target.elements) Array.prototype.forEach.call(ev.target.elements, tidy);
  }, true);

  global.addEventListener('keydown', function (ev) {
    if (!(ev.isComposing || ev.keyCode === 229)) {
      if (ev.key === 'Enter') tidy(ev.target);       // Enter gửi ngay, chưa kịp có sự kiện change
      return;
    }
    if (!/^(?:Enter|Tab|Escape|ArrowUp|ArrowDown|Process)$/.test(ev.key || '')) return;
    if (editable(ev.target)) return;         // khung soạn thảo tự lo phần ghép chữ của nó
    ev.stopImmediatePropagation();
  }, true);
})(window);
