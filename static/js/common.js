/* ==========================================================================
   common.js — các hàm JS dùng chung cho nhiều trang
   ========================================================================== */

/* -----------------------------------------------------------------------
   HÀNH ĐỘNG CỦA NÚT — thay cho onclick="…" viết trong HTML.
   CSP cấm mọi mã nội tuyến (services/csp.py) nên nút chỉ mang TÊN việc: `data-act="tên"` (bấm),
   `data-act-change="tên"` (đổi lựa chọn), `data-autosubmit` (đổi lựa chọn là nộp form).
   Tên phải được tệp JS của trang đăng ký qua `smActions({tên: hàm})`: HTML bị chèn vào trang không
   gọi được hàm nào khác, kể cả hàm toàn cục.
----------------------------------------------------------------------- */
/* Mẫu có "nhìn lùi" (?<!…): Safari cũ hơn 16.4 không hiểu, mà viết thẳng /…/ thì CẢ TỆP này hỏng cú pháp.
   Dựng lúc chạy: máy không hiểu thì bỏ phần canh dấu gạch chéo, còn kiểu khác thì mẫu ấy đứng yên. */
function LB(src, flags) {
  try { return new RegExp(src, flags); } catch (e) {
    try { return new RegExp(src.split('(?<!\\\\)').join(''), flags); } catch (e2) { return new RegExp('(?!)', flags); }
  }
}
var SM_ACTIONS = Object.create(null);
function smActions(map) {
  Object.keys(map || {}).forEach(function (name) { SM_ACTIONS[name] = map[name]; });
}
window.smActions = smActions;
(function () {
  if (typeof document === 'undefined' || !document.addEventListener) return;
  function wire(type, attr) {
    document.addEventListener(type, function (ev) {
      var el = ev.target && ev.target.closest ? ev.target.closest('[' + attr + ']') : null;
      if (!el || el.disabled) return;
      var fn = SM_ACTIONS[el.getAttribute(attr)];
      if (typeof fn === 'function') fn(el, ev);
    });
  }
  wire('click', 'data-act');
  wire('change', 'data-act-change');
  /* Dùng bàn phím (mũi tên, gõ "Lớp 9") thì mỗi phím là một lần đổi: chờ em dừng tay, bấm Enter hoặc rời ô rồi mới nộp. */
  var typed = 0, waiting = null;
  function sendNow() {
    var el = waiting;
    waiting = null;
    clearTimeout(sendNow.timer);
    if (el && el.isConnected && el.form) el.form.requestSubmit();
  }
  document.addEventListener('keydown', function (ev) {
    if (!ev.target || !ev.target.hasAttribute || !ev.target.hasAttribute('data-autosubmit')) return;
    if (ev.key === 'Enter' && waiting) { ev.preventDefault(); sendNow(); return; }
    typed = Date.now();
    if (waiting) { clearTimeout(sendNow.timer); sendNow.timer = setTimeout(sendNow, 900); }
  }, true);
  document.addEventListener('focusout', function (ev) { if (waiting && ev.target === waiting) sendNow(); });
  document.addEventListener('change', function (ev) {
    var el = ev.target;
    if (!el || !el.hasAttribute) return;
    if (el.hasAttribute('data-autosubmit') && el.form) {
      if (Date.now() - typed > 400) el.form.requestSubmit();
      else { waiting = el; clearTimeout(sendNow.timer); sendNow.timer = setTimeout(sendNow, 900); }
    }
    /* Bản tĩnh: ô chọn lớp mở tệp của lớp đó (tools/export_static_site.py đổi thuộc tính). */
    var page = el.getAttribute('data-goto') || '';
    if (/^\/[\w-]+\{\}\.html$/.test(page) && /^[\w-]+$/.test(el.value || '')) {
      window.location.href = page.replace('{}', el.value);
    }
  });
})();

/* -----------------------------------------------------------------------
   GIẢI MÃ SSE — chiều ngược lại của utils.sse_escape bên Python.
   Server gửi `\\` cho một backslash và `\n` cho một dấu xuống dòng. Hai loại
   phải đọc trong MỘT lượt: chỉ thay `\n` trước đây đã ăn mất hai ký tự đầu
   của `\ne`, nên "$c \ne 0$" thành "$c<LF>e 0$" — regex toán của renderMd
   loại chuỗi có xuống dòng nên KaTeX không render, học sinh thấy nguyên
   "$c e 0$".
----------------------------------------------------------------------- */
function sseUnescape(s) {
  return String(s).replace(/\\\\|\\n/g, function (m) {
    return m === '\\n' ? '\n' : '\\';
  });
}
window.sseUnescape = sseUnescape;

/* -----------------------------------------------------------------------
   Chuẩn hóa góc theo SGK Việt Nam: mũ nằm TRÊN ký tự (\widehat{ABC})
   thay vì dấu ∠ đứng bên trái.
----------------------------------------------------------------------- */
function angleToWidehat(tex) {
  return String(tex)
    .replace(/\\angle\s*([A-Za-zÀ-ỹ][A-Za-z0-9À-ỹ]{0,5})/g, '\\widehat{$1}')
    .replace(/∠\s*([A-Za-zÀ-ỹ][A-Za-z0-9À-ỹ]{0,5})/g, '\\widehat{$1}');
}

/* MŨ GÓC KHÔNG ĐƯỢC CHỤP LÊN DẤU PRIME: "\widehat{ABy'}" -> "\widehat{ABy}'".
   "\widehat" là mũ RỘNG, hai đầu vểnh lên, nên prime cuối tên góc bị đè nằm GÓC
   MŨ chứ không phải trên phải như SGK in (user báo ở đề lớp 7: "∠ABy′ = 140°"
   hiện ra không đọc được tên góc). Đưa prime ra ngoài ngoặc thì KaTeX đặt nó
   trong <msup> bọc lấy <mover> — prime đứng kề chữ cuối, mũ ngắn lại đúng một
   ký tự. Thứ tự chữ hiển thị không đổi, nên "\widehat{x'Oy'}" vẫn là góc x'Oy′:
   prime GIỮA (của chữ x) ở nguyên trong mũ, chỉ prime cuối cùng bị dịch ra.
   Mũ rỗng sau luật ("{\prime}" chỉ có prime) không được phép sinh "\widehat{}"
   — KaTeX báo lỗi với đối tượng rỗng — nên phần thân bắt buộc có một ký tự. */
var HAT_PRIME_RE = /(\\(?:wide)?hat)\{([^{}]+?)((?:['\u2032])+)\}/g;

function primeOutOfHat(tex) {
  return String(tex).replace(HAT_PRIME_RE, '$1{$2}$3');
}

function fixAngleMath(expr) {
  return primeOutOfHat(angleToWidehat(expr)).replace(/(\d)\s*°/g, '$1^{\\circ}');
}

/* "√(25)" / "√25" / "\sqrt(25)" -> "\sqrt{25}" (có vạch căn trên biểu thức) */
var RADICAL_SRC = '(?:√|\\\\sqrt)\\s*(?:\\(\\s*([^()\\n]+?)\\s*\\)|\\{\\s*([^{}\\n]+?)\\s*\\}|(\\d+(?:[.,]\\d+)?|[A-Za-zÀ-ỹ][A-Za-z0-9À-ỹ]{0,4}))';
function fixRadicals(s) {
  return String(s).replace(new RegExp(RADICAL_SRC, 'g'), function(m, a, b, c) {
    return '\\sqrt{' + (a !== undefined ? a : (b !== undefined ? b : c)) + '}';
  });
}
window.angleToWidehat = angleToWidehat;
window.primeOutOfHat = primeOutOfHat;
window.fixAngleMath = fixAngleMath;
window.fixRadicals = fixRadicals;

/* Môi trường nhiều dòng (cases/aligned/matrix): AI thường ngắt hàng bằng `\ `
   (backslash + dấu cách) thay vì `\\`, nên KaTeX dồn cả hệ phương trình thành
   một dòng. Chỉ đổi backslash ĐƠN độc, giữ nguyên `\\` đã đúng. */
function fixEnvRows(s) {
  return String(s).replace(
    /\\begin\{[a-zA-Z*]+\}[\s\S]*?\\end\{[a-zA-Z*]+\}/g,
    function (env) { return env.replace(LB(String.raw`(?<!\\)\\(?= )`, 'g'), '\\\\'); });
}
window.fixEnvRows = fixEnvRows;

/* Cột "đặt tính" kiểu TeX: "{c@{}c}" bỏ hẳn khoảng giữa hai cột (glue "@{}").
   KaTeX 0.16.9 KHÔNG hiểu "@{...}" trong khai báo cột của array/matrix và báo
   "Unknown column alignment: @", throwOnError:false nên kết quả là hộp đỏ in
   NGUYÊN mã LaTeX (lỗi user báo ở bài học lớp 6). KaTeX cũng không có cách
   viết tương đương, nên thay glue bằng cột thường: "{c@{}c}" -> "{cc}". Chỉ
   được xoá phần glue theo sau "@" — cả dạng có ngoặc "{c@{\,}c}" lẫn dạng không
   ngoặc "{c@\quad c}" — vì nó chỉ là khoảng trắng, không đổi số cột hay thứ tự
   cột; "{r}", "{c|c}" giữ nguyên. */
var ARRAY_PREAMBLE_RE =
  /(\\begin\{(?:array|subarray|smallmatrix|matrix|pmatrix|bmatrix|Bmatrix|vmatrix|Vmatrix)\}\s*\{)((?:[^{}]|\{[^{}]*\})*)(\})/g;
/* "@" trong khai báo cột luôn đi cùng một cỡ khoảng: hoặc "{...}", hoặc một
   lệnh ("@\quad", "@\!", "@\,"); ngoài khai báo cột thì "@" chỉ là chữ thường. */
var ARRAY_GLUE_RE = /@(?:\{[^{}]*\}|\\(?:[a-zA-Z]+|[,:;!]))/g;

function fixArrayPreamble(s) {
  return String(s).replace(ARRAY_PREAMBLE_RE, function (m, head, spec, tail) {
    var cleaned = spec.replace(ARRAY_GLUE_RE, '');
    return cleaned ? head + cleaned + tail : m;
  });
}
window.fixArrayPreamble = fixArrayPreamble;

/* -----------------------------------------------------------------------
   Render toán học LaTeX sang KaTeX — trả về HTML đã render
----------------------------------------------------------------------- */
window.renderMath = function(text) {
  if (!window.katex) return text;
  var parts = [];
  // Display math: $$...$$
  text = text.replace(/\$\$([\s\S]+?)\$\$/g, function(m, expr) {
    try {
      var html = katex.renderToString(gapUnitsInMath(fixLimitNotation(fixArrayPreamble(fixEnvRows(fixAngleMath(expr.trim()))))), { displayMode: true, throwOnError: false });
      parts.push(html);
      return '\x00M' + (parts.length - 1) + '\x00';
    } catch(e) { return m; }
  });
  // Inline math: $...$
  text = text.replace(/\$([^\$\n]+?)\$/g, function(m, expr) {
    try {
      var html = katex.renderToString(gapUnitsInMath(fixLimitNotation(fixArrayPreamble(fixEnvRows(fixAngleMath(expr.trim()))))), { displayMode: false, throwOnError: false });
      parts.push(html);
      return '\x00M' + (parts.length - 1) + '\x00';
    } catch(e) { return m; }
  });
  // Khôi phục placeholder
  text = text.replace(/\x00M(\d+)\x00/g, function(m, idx) {
    return parts[parseInt(idx)];
  });
  return text;
};

/* -----------------------------------------------------------------------
   Render markdown đơn giản thành HTML (có hỗ trợ KaTeX)
----------------------------------------------------------------------- */

/* Macro LaTeX -> ký hiệu Unicode (bản JS của _apply_latex_macros trong
   math_symbols.py). KaTeX lấy từ CDN nên khi không tải được, học sinh thấy
   nguyên "\notin"; ký hiệu Unicode thì hiển thị được ở cả hai đường.
   KHÔNG đổi \{ \} \frac (mất backslash là KaTeX hiểu thành nhóm/toán tử khác)
   và \angle (đã có lớp \widehat lo).
   Thứ tự dài -> ngắn để "\in" không ăn bớt phần đầu của "\infty". */
var LATEX_UNICODE = {
  '\\not\\in': '∉', '\\notin': '∉',
  '\\subseteq': '⊆', '\\supseteq': '⊇', '\\subset': '⊂', '\\supset': '⊃',
  '\\geqslant': '≥', '\\leqslant': '≤', '\\geq': '≥', '\\leq': '≤',
  '\\ge': '≥', '\\le': '≤',
  '\\neq': '≠', '\\ne': '≠', '\\equiv': '≡', '\\approx': '≈', '\\in': '∈',
  '\\times': '×', '\\cdot': '×', '\\div': ':',
  '\\cup': '∪', '\\cap': '∩', '\\emptyset': '∅', '\\varnothing': '∅',
  '\\infty': '∞', '\\pm': '±', '\\perp': '⊥', '\\parallel': '//',
  '\\to': '→', '\\triangle': '△'
};
var MATHBB = { 'N': 'ℕ', 'Z': 'ℤ', 'Q': 'ℚ', 'R': 'ℝ' };
var LATEX_MACRO_RE = LB(String.raw`(?<!\\)\\(?:not\\in|notin|subseteq|supseteq|subset|supset|geqslant|leqslant|geq|leq|ge|le|neq|ne|equiv|approx|in|times|cdot|div|cup|cap|emptyset|varnothing|infty|pm|perp|parallel|to|triangle)(?![A-Za-z])`, 'g');

// Lời giải cũ bị parser làm mất "u": \nderset -> \underset.
function fixLimitNotation(expr) {
  return String(expr).replace(LB(String.raw`(?<!\\)\\nderset(?![A-Za-z])`, 'g'), '\\underset');
}
window.fixLimitNotation = fixLimitNotation;

function fixLatexMacros(s) {
  return String(s)
    .replace(/\\mathbb\s*\{\s*([NZQR])\s*\}/g, function (m, g) { return MATHBB[g]; })
    .replace(LATEX_MACRO_RE, function (m) { return LATEX_UNICODE[m]; })
    .replace(/\^\s*\\circ(?![A-Za-z])/g, '°');
}
window.fixLatexMacros = fixLatexMacros;

/* -----------------------------------------------------------------------
   KÝ HIỆU LaTeX Ở CHỮ TRẦN — bản JS của các luật trong math_symbols.py
   (_unwrap_text_units, _space_units_in_math, _plain_math_rules), ba khuyết tật
   user báo:
     * "220 \text{cm}^2" và "10\,cm" nằm NGOÀI cặp $...$: KaTeX chỉ render nội
       dung được $ bọc nên học sinh thấy cả tên lệnh. "\text{...}" chỉ là đoạn
       văn thường trong chế độ toán -> bỏ vỏ ngoặc, lấy chữ bên trong; "\,"
       "\;" "\:" ngoài công thức cũng chỉ là một khoảng trắng.
     * "$22 \text{cm}$" nằm BEN TRONG $...$ thì ngược lại: TeX coi khoảng trắng
       giữa số và \text là ký tự tách từ nên in ra "22cm" dính, trái chuẩn SGK
       ("3 m²", xem spaceNumberUnits bên dưới). Tách bằng "~" — "~" là khoảng
       trắng buộc trong chế độ toán, KaTeX giữ nguyên.
     * "cm^2" trong chữ trần: Flask đổi thành "cm²" (luật _plain_math_rules)
       còn hộp lời giải AI thì không, nên cùng một nội dung hiển thị hai kiểu.
   `(?<!\\)` chặn hai backslash liền nhau: "\\" là lệnh ngắt hàng trong môi
   trường LaTeX; không chặn thì "\ y" bị đổi thành khoảng trắng và lời giải mất
   ngắt hàng.
   ----------------------------------------------------------------------- */
var LATEX_TEXT_UNIT_RE = LB(String.raw`(?<!\\)\\(?:text|textrm|mathrm|mathsf|operatorname)\s*\{([^{}]{1,24})\}`, 'g');
var LATEX_TEX_SPACE_RE = LB(String.raw`(?<!\\)\\([,;: ])`, 'g');
/* $$...$$ (toán hiển thị) phải được che TRƯỚC $...$, cùng thứ tự bản Python
   (_MATH_SPAN trong math_symbols.py). Regex cũ `\$[^$]*\$` cắt hai dấu `$$`
   thành một span rỗng nên nội dung bên trong bị xử như văn thường: đơn vị
   "\text{cm}" bị bóc vỏ (KaTeX in "cm" nghiêng lệch, sai chuẩn SGK) và luật
   khoảng "~" giữa số với đơn vị không chạy. */
var LATEX_MATH_SPAN_RE = /\$\$[\s\S]*?\$\$|\$[^$]*\$/g;
var LATEX_UNIT_PROBE = LB(String.raw`\\(?:text|textrm|mathrm|mathsf|operatorname)\s*\{|(?<!\\)\\([,;: ])|\^\s*\{?-?\d`, '');
var MATH_GLUED_UNIT_RE = LB(String.raw`(\d)\s*(?=(?<!\\)\\(?:text|textrm|mathrm|mathsf|operatorname)\s*\{)`, 'g');
/* Đơn vị viết chữ trần BEN TRONG công thức ("$120m$", "$60cm^2$"): chế độ toán
   của TeX ăn khoảng trắng nên in ra dính — cùng lớp lỗi user báo ("22cm"). Hai
   nhóm như _BARE_UNIT_IN_MATH bên math_symbols.py: nhiều chữ thì đổi thành
   "\text{...}" (không thể là biến), một chữ (m, g, l, t) thì chỉ chen "~" vì
   "2m" còn có thể là biến đại số, để đứng chữ lên là đổi nghĩa. */
var UNIT_MATH_MULTI = 'km|hm|dam|mm|cm|dm|mg|kg|hg|dag|ml|cl|dl|ha';
var UNIT_MATH_SINGLE = 'm|g|l|t';
/* `[ \t]*` (không `\s`, cũng không qua xuống dòng): renderMd cho lượt khoảng
   trắng đơn vị chạy trên TOÀN BỘ chuỗi, trước khi $$...$$ / $...$ bị che, nên
   "$15cm$" đã thành "$15 cm$" lúc gapUnitsInMath được gọi. Chấp khoảng trắng ở
   đây để chuỗi ấy vẫn nhận được "~" — TeX ăn khoảng trắng thường nên "~" vẫn
   cần để chuyển nó thành khoảng buộc. */
var BARE_UNIT_IN_MATH_RE = new RegExp('(\\d)[ \\t]*(' + UNIT_MATH_MULTI + ')(?![A-Za-z0-9])', 'g');
var BARE_SHORT_UNIT_IN_MATH_RE = new RegExp('(\\d)[ \\t]*(' + UNIT_MATH_SINGLE + ')(?![A-Za-z0-9])', 'g');
/* Mũ viết trần và dấu phẩy ngăn hai đầu mút khoảng — bản JS của _plain_math_rules
   trong math_symbols.py. Thiếu luật này thì cùng một chuỗi trong DB, trang do
   Flask in ra hiện "cm²" còn hộp lời giải AI (renderMd) hiện "cm^2". */
var SUPERSCRIPT = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵',
                    '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻', '+': '⁺' };
var BARE_POWER_RE = /\^\s*(?:\{(-?\d{1,3})\}|(-?\d{1,3}))/g;
var MATH_ENDPOINT = '[-+]?\\d+(?:[.,]\\d+)?|[-+]?\\s*∞';
/* Nhóm 1 = dấu ngoặc KÈM CẢ khoảng trắng sau nó, dùng như `_ENDPOINT` bên Python,
   để "( 2 , 3 )" ra "( 2; 3 )" thay vì "(2; 3 )". */
var BARE_INTERVAL_RE = LB('(?<![A-Za-z])([\\(\\[]\\s*)(' + MATH_ENDPOINT + ')\\s*,\\s*('
                                  + MATH_ENDPOINT + ')(\\s*[\\)\\]])', 'g');

/* Che mọi $...$ và $$...$$, cho `fn` chạy trên chữ văn thường rồi trả ven
   công thức về — bản JS của _outside_math trong math_symbols.py. */
function outsideMath(text, fn) {
  var keep = [];
  var masked = String(text == null ? '' : text).replace(LATEX_MATH_SPAN_RE, function (m) {
    keep.push(m);
    return '\x00LTX' + (keep.length - 1) + '\x00';
  });
  return fn(masked).replace(/\x00LTX(\d+)\x00/g, function (m, i) { return keep[parseInt(i)]; });
}

/* Bỏ vỏ LaTeX ở phần văn thường, giữ nguyên mọi $...$ (cùng kiểu che với
   withLinksMasked: luật chạy trên chữ hiển thị, không được đụng công thức). */
function unwrapTextUnits(chunk) {
  return String(chunk).replace(LATEX_TEXT_UNIT_RE, '$1').replace(LATEX_TEX_SPACE_RE, ' ');
}

function unwrapLatexText(s) {
  var text = String(s == null ? '' : s);
  if (text.indexOf('\\') < 0) return text;
  return outsideMath(text, unwrapTextUnits);
}

/* Trong biểu thức đã nằm gọn $...$: tách số khỏi đơn vị bằng "~" — TeX ăn
   khoảng trắng thường nên phải dùng khoảng trắng buộc. Bản JS của
   _space_units_in_math: "\text{...}" đã có thì chen "~", chữ trần thì đổi
   thành "\text{...}" (nhiều ký tự) hoặc chỉ chen "~" (một ký tự). Che
   "\text{...}" trước lúc dò chữ trần để không sinh vỏ lồng "\text{120~\text{m}}"
   mà KaTeX từ chối render. */
var SHORT_UNIT_VALUE_RE = new RegExp('\\d[ \\t]*(?:' + UNIT_MATH_SINGLE + ')(?![A-Za-z0-9])', 'g');
var NAMED_VALUE_RE = new RegExp("^\\s*[A-Zabcdhrsl](?:_\\{?\\w{1,3}\\}?|')?\\s*=\\s*[\\d.,{}~ ]+(?:" + UNIT_MATH_SINGLE + ')(?:\\s*\\^\\s*\\{?[23]\\}?)?\\s*$');

/* "3m" là 3 mét khi công thức chỉ gồm số đo ("3m + 2m", "S = 12m^2"); có biến khác ("(m^3 - 3m)x") thì m, t là
   chữ của bài toán, chen khoảng trắng là đọc thành đơn vị. Bản Python: _short_unit_is_unit. */
function shortUnitIsUnit(expr) {
  var bare = expr.replace(/\x00U\d+\x00|\\(?:text|mathrm)\{[^{}]*\}|\\[A-Za-z]+/g, ' ').replace(SHORT_UNIT_VALUE_RE, '0');
  return !/[A-Za-z]/.test(bare) || NAMED_VALUE_RE.test(expr);
}

function gapUnitsInMath(expr) {
  var s = String(expr == null ? '' : expr).replace(MATH_GLUED_UNIT_RE, '$1~');
  var keep = [];
  s = s.replace(LATEX_TEXT_UNIT_RE, function (m) {
    keep.push(m);
    return '\x00U' + (keep.length - 1) + '\x00';
  });
  s = s.replace(BARE_UNIT_IN_MATH_RE, '$1~\\text{$2}');
  if (s.indexOf('$') >= 0 || shortUnitIsUnit(s)) s = s.replace(BARE_SHORT_UNIT_IN_MATH_RE, '$1~$2');
  return s.replace(/\x00U(\d+)\x00/g, function (m, i) { return keep[parseInt(i)]; });
}

/* Chữ trần ngoài công thức: "x^2" -> "x²", "(2, +∞)" -> "(2; +∞)". */
function plainMathRules(chunk) {
  return String(chunk)
    .replace(BARE_INTERVAL_RE, function (m, open, a, b, close) {
      return open + a + '; ' + b + close;
    })
    .replace(BARE_POWER_RE, function (m, braced, bare) {
      var exp = braced !== undefined ? braced : bare;
      var out = '';
      for (var i = 0; i < exp.length; i++) out += SUPERSCRIPT[exp[i]] || ('^' + exp[i]);
      return out;
    });
}

function plainMathOutsideMath(s) {
  return outsideMath(s, plainMathRules);
}

/* Một lượt cho cả hai luật chữ trần: bóc vỏ "\text{...}" rồi đổi mũ trần thành
   mũ Unicode — đúng thứ tự như _normalize_masked bên Python. */
function fixProseLatex(s) {
  return plainMathOutsideMath(unwrapLatexText(s));
}

/* VỎ LATEX của công thức: `\(...\)` nội tuyến và `\[...\]` hiển thị. Cả hệ thống chỉ nhận
   `$…$`/`$$…$$` (luật dẫn đã ghi trong prompt, `personal_chat.py:599`), nên khi model trả vỏ
   LaTeX thì học sinh thấy nguyên "\(\frac{1}{2}\)" trên trang Hỏi đáp Toán (user báo 12-12).
   Luật chạy NGOẠI các cặp `$…$` đang có — qua `outsideMath`, cùng cách che mà `unwrapLatexText`
   và `plainMathOutsideMath` dùng — nên `\left\(` bên trong một công thức không bị hiểu nhầm
   thành vỏ, và `\[` của khoảng cách cũng an toàn. Nhìn trước chặn backslash để `\\(` không bị
   cắt đôi. Đo 12-12 trên `questions.prompt`, `question_solutions.solution_text`,
   `personal_chat_messages.content`, `exams.title`, `questions.ai_content` (500 dòng/cột,
   `D:/tmp/texdelim_bracket.py` + `D:/tmp/texdelim_all.py`): 0 dòng chứa `\(` và 0 dòng chứa
   `\[` — vỏ LaTeX chỉ tới từ chữ model vừa trả, không có trong kho. */
var TEX_INLINE_DELIM_RE = LB(String.raw`(?<!\\)\\\(|(?<!\\)\\\)`, 'g');
/* `\[` chỉ là vỏ công thức hiển thị khi nó MỞ ĐẦU một dòng (theo đúng quy ước TeX).
   Bắt cả cặp đứng giữa câu thì nhầm với ngoặc khoảng cách: `\[` viết liền trong câu là
   kiểu một số model hay dùng cho tập hợp, đổi thành `$$…$$` là mất nghĩa. Ngược lại,
   đuôi `\\]` KHÔNG đòi khép cuối dòng: model viết `\[a+b\]=c` nguyên trên một dòng là
   thường, để thế thì học sinh vẫn thấy vỏ trần. */
var TEX_DISPLAY_PAIR_RE = /^([ \t]*)\\\[([\s\S]+?)\\\]/gm;

function texDelimRules(chunk) {
  return chunk.replace(TEX_DISPLAY_PAIR_RE, function (m, indent, body) {
    return indent + "$$" + body + "$$";
  }).replace(TEX_INLINE_DELIM_RE, "$");
}

function texDelimsToDollar(s) {
  var t = String(s == null ? "" : s);
  if (t.indexOf("\\") < 0) return t;
  return outsideMath(t, texDelimRules);
}

window.unwrapLatexText = unwrapLatexText;
window.gapUnitsInMath = gapUnitsInMath;
window.outsideMath = outsideMath;
window.plainMathOutsideMath = plainMathOutsideMath;
window.texDelimsToDollar = texDelimsToDollar;
window.fixProseLatex = fixProseLatex;

/* Văn bản thường -> chuỗi an toàn khi gán vào innerHTML.
   "10<x<19" để nguyên thì trình duyệt hiểu là mở thẻ HTML và ăn luôn phần câu
   phía sau; nội dung AI/đề bài vì thế phải escape trước khi ghép thành HTML. */
function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
window.escapeHtml = escapeHtml;

/* -----------------------------------------------------------------------
   safeHref(url) — cổng duy nhất cho mọi href/src lấy từ dữ liệu (server, DB,
   người dùng nhập). Mặc định PHỦ ĐỊNH: một chuỗi chỉ đi qua khi hoặc không có
   scheme (đường dẫn nội bộ "/uploads/x.png", "#bang", "?q=1") hoặc scheme nằm
   trong danh sách cho phép. Vì vậy mọi biến thể của "javascript:" — khoảng trắng
   đầu chuỗi, tab/xuống dòng CHEN giữa chữ ("java\tscript:"), ký tự điều khiển,
   viết hoa, "vbscript:", "data:text/html;base64,…", "file:", scheme lạ — đều bị
   chặn mà không cần liệt kê hết từng cái.
   Trả về '' khi chuỗi không an toàn: chỗ gọi ẩn liên kết/ảnh thay vì mở một URL
   mà trình duyệt sẽ chạy. Trả về chuỗi đã cắt khoảng thừa ở hai đầu khi an toàn.
   common.js nap ở base/head.html TRƯỚC mọi script module nên window.safeHref
   dùng được cho cả trang core lẫn "Chức năng cao cấp".
----------------------------------------------------------------------- */
var SAFE_HREF_SCHEMES = ['http', 'https', 'mailto', 'tel'];

function safeHref(url) {
  var raw = (url === null || url === undefined) ? '' : String(url);
  /* Bỏ MỌI khoảng trắng + ký tự điều khiển (U+0000–U+0020, U+007F–U+009F) rồi mới
     xét scheme: đó đúng là những ký tự trình duyệt bỏ qua khi đọc thuộc tính. */
  var flat = raw.replace(/[\s\x00-\x20\x7f-\x9f]+/g, '').toLowerCase();
  if (!flat) return '';
  /* Gạch chéo ngược đứng trước gạch chéo ngược: "//host" và "\\host" cùng nghĩa. */
  if (flat.slice(0, 2) === '//' || flat.slice(0, 2) === '\\\\') return '';
  var m = /^([a-z0-9+.\-]+):/.exec(flat);
  if (m) return SAFE_HREF_SCHEMES.indexOf(m[1]) >= 0 ? raw.trim() : '';
  if (flat.charAt(0) === ':') return '';        // ":javascript…" — scheme rỗng vẫn hỏng
  return raw.trim();
}
window.safeHref = safeHref;

/* -----------------------------------------------------------------------
   SỐ THEO CHUẨN VIỆT NAM: phần thập phân dùng DẤU PHẨY, hàng nghìn dùng
   DẤU CÁCH ("1 234,5"). Trước đây hàng nghìn viết bằng dấu chấm ("1.000") nên
   luật này luôn ĐỔI dấu chấm thành dấu cách chứ không giữ: chữ trong DB (kho
   crawler + lời giải AI) vẫn đầy "1.000", "2.400.000", chỉ lớp hiển thị chuẩn
   lại thành "1 000", "2 400 000".
   formatViNumbers là bản JS của _apply_decimal_comma trong math_symbols.py — giữ
   đúng ngoại lệ của Python: "0.833" là số thập phân chứ không phải hàng nghìn.
   Khác Python: JS còn gom nhóm hàng nghìn cho chuỗi chữ số dài ("200000" ->
   "200 000") — tầng server chưa làm việc này.
   Gọi ở mọi lối hiển thị: renderMd (lời giải đã lưu + đang stream) và
   renderPageMath (đề bài, đáp án, nội dung bài học SGK do Jinja vẽ, kể cả sau mỗi
   lần đổi trang bằng AJAX).
----------------------------------------------------------------------- */

/* Liên kết, ảnh nhúng và thuộc tính HTML chứa chữ số nhưng không phải một con
   số cần trình bày: "1000" trong "…/index?n=1000" đổi thành "1 000" là hỏng
   liên kết, chuỗi base64 trong "src=data:…" mà chèn dấu cách là vỡ ảnh.
   Che những đoạn đó rồi khôi phục sau khi đổi dấu. */
var VI_KEEP_RE = /(?:https?|ftp|mailto|data):[^\s<>"']+|(?:src|href|action|content|value)\s*=\s*"[^"]*"/gi;

/* Dấu chấm chỉ là dấu thập phân khi đứng giữa hai nhóm chữ số và phần lẻ không
   phải khối ba chữ số: "0.833" thành "0,833" vì phần nguyên bằng 0 thì không thể
   là hàng nghìn. "1.000" và "2.400.000" KHÔNG rơi vào đây — VI_DOT_GROUP_RE bên
   dưới đã đổi dấu chấm của chúng thành dấu cách trước, nên mẫu này chỉ còn gặp
   số thập phân thật ("3.14"). "1.2.3" (phiên bản) vẫn an toàn vì nhìn sau chặn
   dấu chấm kế tiếp và mỗi khối phải đủ ba chữ số. */
var VI_DECIMAL_RE = LB(String.raw`(?<![\d.])\d+\.\d+(?![\d.])`, 'g');

/* Hàng nghìn đang viết bằng dấu chấm theo kiểu cũ ("1.000", "2.400.000"): đổi
   MỖI dấu chấm thành dấu ngăn cách mới. Chặn cùng ký tự với VI_GROUP_RE (số,
   chấm, phẩy, "/", ":", "%", chữ ASCII) để không ăn vào base64 hay mã định
   danh; nhìn sau chặn số và dấu chấm nên "1.0000" và chuỗi ngày không bị cắt.
   Ngoại lệ duy nhất: đúng MỘT dấu chấm và phần trước là "0" ("0.833") — để lại
   cho VI_DECIMAL_RE xử thành số thập phân. */
var VI_DOT_GROUP_RE = LB(String.raw`(?<![\d.,/:%A-Za-z])\d{1,3}(?:\.\d{3})+(?![\d.])`, 'g');

/* Nhóm hàng nghìn: chỉ chuỗi >=4 chữ số đứng một mình.
   Nhìn sau chặn số, dấu chấm/phẩy, "/", ":", "%", "-" và chữ cái ASCII =>
   tránh ngày "30/11/2026", giờ "12:30", khoảng "2024-2025", mã "AB1000CD".
   Nhìn trước chặn "/:-%" (tỉ lệ, khoảng năm) và chữ cái không phải đơn vị đo,
   nên "8000g" sửa được mà "…1000xYz…" (base64/dịnh danh) còn nguyên. */
var VI_GROUP_RE = LB(String.raw`(?<![\d.,/:%\-A-Za-z])(\d{4,})`, 'g');
var VI_BLOCK_AFTER_RE = /^[/:%\-*+]/;
/* SĐT và dãy số gõ rời ("096 196 9489" ở footer): mỗi khối là một phần của dãy,
   chèn dấu chấm vào khối cuối là hỏng số liên hệ. Chỉ tính khoảng trắng nằm ngang
   để "1000\n2000" (hai đáp án liền dòng) vẫn được nhóm. */
var VI_SPACED_DIGIT_BEFORE_RE = /\d[ \t\u00a0]$/;
/* "năm 2026" là năm dương lịch, không phải số lượng: không tách hàng nghìn. */
var VI_YEAR_BEFORE_RE = /năm(?:\s+học)?\s+$/i;
var VI_SPACED_DIGIT_AFTER_RE = /^[ \t\u00a0]\d/;
var VI_WORD_RE = /^[A-Za-zÀ-ỹ]+/;
/* Một bảng đơn vị dùng cho HAI luật: gom hàng nghìn (chữ số sát đơn vị mới được
   nhóm, "ABCD1000EF" thì không) và chèn khoảng trắng số <-> đơn vị (xem
   spaceNumberUnits bên dưới). Thêm chữ nào là thêm cho cả hai luật nên bảng phải
   cân nhắc:
     * có dm/dam/hm và hg/dag/yến vì kho thật ghi dính "5dm", "1000dm²", "0dam"...
       (đo độ dài + đo khối lượng theo SGK);
     * có đồng/đ vì tiền viết sát số: "4000đồng", "5000đ";
     * KHÔNG có x, y, a, b, c, d, i, n, u — đó là biến số/biểu thức đại số
       ("2x" 52 lần, "3x" 40 lần, "4ac"...), chèn space thành "2 x" là đổi đề;
     * KHÔNG có % và ° — SGK viết liền "62,5%", "30°". */
var VI_UNITS = {
  kg: 1, kilogam: 1, hg: 1, dag: 1, gam: 1, g: 1, tấn: 1, tạ: 1, yến: 1,
  km: 1, hm: 1, dam: 1, m: 1, dm: 1, cm: 1, mm: 1, mét: 1,
  lít: 1, lit: 1, l: 1,
  giây: 1, phút: 1, giờ: 1, ngày: 1, tháng: 1, năm: 1, tuần: 1,
  'm²': 1, 'm³': 1, m2: 1, m3: 1, 'km²': 1, km2: 1,
  'đồng': 1, đ: 1,
};

function viGroupDigits(digits, sep) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

/* Che liên kết/ảnh nhúng/thuộc tính HTML, chạy `fn` lên phần còn lại rồi khôi
   phục. Dùng chung cho hai luật (số Việt Nam và khoảng trắng ký hiệu toán học):
   bỏ bước che thì "…/index?n=1000" thành "…/index?n = 1 000" là hỏng liên kết,
   base64 trong "src=data:…" mà chèn dấu là vỡ ảnh. */
function withLinksMasked(s, fn) {
  var keep = [];
  var masked = s.replace(VI_KEEP_RE, function (m) {
    keep.push(m);
    return '\x00VI' + (keep.length - 1) + '\x00';
  });
  return fn(masked).replace(/\x00VI(\d+)\x00/g, function (m, i) { return keep[parseInt(i)]; });
}

/* Luật HÀNG NGHÌN chỉ chạy trên ba trang nội dung số ("Học tập", "Bài tập", "Học tập
   cá nhân"). <body> mang data-vi-thousands="1" do Jinja in ra từ
   math_symbols.thousands_enabled — hai tầng server/trình duyệt dùng chung một điều kiện
   để "1.000" không bị một bên đổi, một bên giữ. Ngoài trình duyệt (unit test chạy common.js
   bằng node, không có DOM) thì giữ nguyên luật cũ. */
function viThousandsAllowed() {
  var body = (typeof document !== "undefined" && document.body) || null;
  if (!body) return true;
  return body.getAttribute("data-vi-thousands") === "1";
}

/* Một lượt đổi dấu trên chuỗi KHÔNG chứa công thức/liên kết (đã che sẵn).
   decSep/thouSep khác nhau giữa văn bản thường và LaTeX: trong công thức phải
   bọc dấu bằng {} — "1,5" trần bị KaTeX coi phẩy là dấu câu nên chèn khoảng
   trắng thành "1, 5"; "1{,}5" mới render ra "1,5". Dấu cách thì TeX ăn mất nên
   hàng nghìn trong công thức dùng "~" (khoảng trắng buộc, bản JS của
   gapUnitsInMath đã dùng ký hiệu này cho số ↔ đơn vị). */
function viNumbersCore(s, decSep, thouSep) {
  var grouped = viThousandsAllowed();
  if (grouped) {
    s = s.replace(VI_DOT_GROUP_RE, function (m) {
      if (/^0\.\d{3}$/.test(m)) return m;
      return m.replace(/\./g, thouSep);
    });
  }
  s = s.replace(VI_DECIMAL_RE, function (m) {
    var parts = m.split('.');
    if (parts[1].length === 3 && parts[0] !== '0') return m;
    return parts[0] + decSep + parts[1];
  });
  if (!grouped) return s;
  return s.replace(VI_GROUP_RE, function (m, digits, offset, str) {
    var rest = str.slice(offset + digits.length);
    if (VI_SPACED_DIGIT_BEFORE_RE.test(str.slice(0, offset))) return m;
    if (VI_SPACED_DIGIT_AFTER_RE.test(rest)) return m;
    if (VI_BLOCK_AFTER_RE.test(rest)) return m;
    var word = rest.match(VI_WORD_RE);
    /* "năm 2026", "World Cup 2026", "2018, 2019, 2020": năm dương lịch. Chỉ tách nghìn khi có đơn vị theo sau ("2 026 m")
       hoặc là số tròn trăm mà trước nó không có chữ "năm" ("2 000"). */
    if (/^(?:19|20)\d\d$/.test(digits) && (VI_YEAR_BEFORE_RE.test(str.slice(0, offset)) || !/00$/.test(digits))) {
      var next = (rest.match(/^\s*([A-Za-zÀ-ỹ]+)/) || ['', ''])[1].toLowerCase();
      if (!Object.prototype.hasOwnProperty.call(VI_UNITS, next)) return m;
    }
    if (word && !Object.prototype.hasOwnProperty.call(VI_UNITS, word[0].toLowerCase())) return m;
    return viGroupDigits(digits, thouSep);
  });
}

/* Hàm hiển thị số theo chuẩn Việt Nam — dùng cho đề bài, đáp án, nội dung bài
   học SGK: phần thập phân dấu phẩy, hàng nghìn dấu cách ("1 234,5"). */
function formatViNumbers(text) {
  var s = String(text == null ? '' : text);
  if (!/\d/.test(s)) return s;
  return withLinksMasked(s, function (m) { return viNumbersCore(m, ',', ' '); });
}

/* Bản dành cho biểu thức LaTeX (trong $...$) trước khi đưa vào KaTeX. */
function formatViNumbersInMath(expr) {
  var s = String(expr == null ? '' : expr);
  if (!/\d/.test(s)) return s;
  /* "1,3" viết sẵn dấu phẩy: KaTeX coi phẩy là dấu ngăn nên hiện "1, 3". Danh sách "1,2,3" và tập hợp {1,2} thì để yên. */
  if (!/\\\{[^}]*\d,\d/.test(s)) {
    s = s.replace(/(^|[^\d,])(\d+),(\d+)(?!\d*,\d)(?!\d)/g, '$1$2{,}$3');
  }
  /* "42 500": TeX ăn mất dấu cách hàng nghìn. */
  s = s.replace(/(^|[^\d.,}])(\d{1,3}(?: \d{3})+)(?![\d ]*\d)/g, function (_m, a, n) { return a + n.replace(/ /g, '~'); });
  return viNumbersCore(s, '{,}', '~');
}

/* -----------------------------------------------------------------------
   KHOẢNG TRẮNG QUANH KÝ HIỆU TOÁN HỌC: khi một con số đứng sát >, <, =, ≤,
   ≥, ≠, ≈, ∈, ∉, ⊂, ⊃, ⇒, ⇔, ×, ÷ thì chèn khoảng trắng vào hai bên:
   "10<x<19" -> "10 < x < 19", "3×4=12" -> "3 × 4 = 12".
   spaceMathOperators chạy TRƯỚC formatViNumbers ở mọi lối hiển thị (đúng thứ
   tự user yêu cầu) và cũng chỉ sửa ở lớp hiển thị — chữ trong DB giữ nguyên.
   Có ý KHÔNG đưa vào bảng:
     ":" — 490 lần gặp trong kho, tất cả là nhãn bước ("Bước 1:"), chèn space
           thành "Bước 1 :" là hỏng;
     "%" — "62,5%" theo SGK viết liền số;
     "/" — phân số "3/8", ngày "30/11/2026", đường dẫn;
     "-" / "+" — số âm "$-1$" (53 lần) và mã điện thoại "+84".
   ----------------------------------------------------------------------- */
var MATH_RUN_RE = /[<>=≤≥≠≈∈∉⊂⊃⇒⇔×÷]+/g;
var MATH_SPACE_PROBE = /[<>=≤≥≠≈∈∉⊂⊃⇒⇔×÷]/;
var MATH_DIGIT_RE = /\d/;

/* Trong "?a=1000" hoặc "&b=2000", dấu "=" phân cách tham số chứ không phải phép
   bằng; chèn khoảng trắng là hỏng chữ hiển thị của liên kết. Nhận ra bằng cách
   tìm "?" / "&" trong cùng chuỗi liền mạch (không khoảng trắng) đứng trước dấu. */
function inQueryContext(str, offset) {
  var k = offset;
  while (k > 0 && !/\s/.test(str.charAt(k - 1))) k--;
  return /[?&]/.test(str.slice(k, offset));
}

/* Đề bài, đáp án, nội dung bài học SGK — văn bản thường, chưa đưa vào KaTeX. */
function spaceMathOperators(text) {
  var s = String(text == null ? '' : text);
  if (!MATH_SPACE_PROBE.test(s)) return s;
  return withLinksMasked(s, function (m) {
    return m.replace(MATH_RUN_RE, function (run, offset, str) {
      var prev = offset > 0 ? str.charAt(offset - 1) : '';
      var next = str.charAt(offset + run.length);
      if (!MATH_DIGIT_RE.test(prev) && !MATH_DIGIT_RE.test(next)) return run;
      if (inQueryContext(str, offset)) return run;
      var left = (prev === '' || /\s/.test(prev)) ? '' : ' ';
      var right = (next === '' || /\s/.test(next)) ? '' : ' ';
      return left + run + right;
    });
  });
}

/* -----------------------------------------------------------------------
   KHOẢNG TRẮNG GIỮA SỐ VÀ ĐƠN VỊ: theo SGK, đơn vị đo viết tách khỏi con số —
   "3m²" hiển thị "3 m²", "1000cm³" -> "1 000 cm³", "4000đồng" -> "4 000 đồng".
   Danh sách đơn vị lấy đúng từ VI_UNITS (bảng đã cân nhắc ở luật số), nên
   "2x", "3y", "4ac" là biểu thức đại số vẫn giữ nguyên, "62,5%" và "30°" vẫn
   viết liền. Luật này chạy TRƯỚC formatViNumbers: "4000đồng" -> "4000 đồng"
   -> "4 000 đồng".
   ----------------------------------------------------------------------- */
/* Dài trước ngắn sau: "dam" phải thử trước "dm"/"m", "đồng" trước "đ",
   "mét" trước "m". Escape ký tự đặc biệt để bảng thêm "/" hay "." an toàn. */
var UNIT_ALT = Object.keys(VI_UNITS)
  .sort(function (a, b) { return b.length - a.length; })
  .map(function (u) { return u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); })
  .join('|');
/* Chữ số phải là số đứng một mình: nhìn sau chặn chữ cái nên "x2m", "AB2cm"
   (định danh/biến) không bị chèn; chữ số kề chữ số thì bỏ qua — máy sẽ khớp ở
   chữ số CUỐI của "1000kg". Nhìn trước chặn chữ cái nên "8gram" nguyên văn.
   "²"/"³" không phải chữ cái nên "3m²" khớp "m" rồi chèn, ra "3 m²". */
var UNIT_SPACE_RE = LB('(?<![A-Za-zÀ-ỹ_])(\\d)(' + UNIT_ALT + ')(?![A-Za-zÀ-ỹ])', 'g');
var UNIT_SPACE_PROBE = new RegExp('\\d(?:' + UNIT_ALT + ')');

function spaceNumberUnits(text) {
  var s = String(text == null ? '' : text);
  if (!UNIT_SPACE_PROBE.test(s)) return s;
  return withLinksMasked(s, function (m) {
    return m.replace(UNIT_SPACE_RE, function (run, digit, unit) {
      return digit + ' ' + unit;
    });
  });
}

/* Hai luật khoảng trắng đi chung một lượt, thứ tự cố định: ký hiệu toán học rồi
   đơn vị. "3×4m²" -> "3 × 4 m²". */
function applySpacingLaws(text) {
  return spaceNumberUnits(spaceMathOperators(text));
}

window.formatViNumbers = formatViNumbers;
window.formatViNumbersInMath = formatViNumbersInMath;
window.spaceMathOperators = spaceMathOperators;
window.spaceNumberUnits = spaceNumberUnits;
window.applySpacingLaws = applySpacingLaws;

function renderMd(text) {
  // Vỏ LaTeX `\(...\)`/`\[...\]` -> `$…$`/`$$…$$` trước tiên, để mọi luật bên dưới
  // (bóc \text, mũ trần, che công thức chưa đóng) thấy đúng một loại vỏ.
  text = texDelimsToDollar(text);
  // Ký hiệu LaTeX (\notin, \mathbb{N}) -> Unicode, xem giải thích ở fixLatexMacros
  text = fixLatexMacros(text);
  // "\text{cm}" ngoài công thức -> chữ trần để học sinh không thấy tên lệnh nữa.
  text = unwrapLatexText(text);
  // Mũ trần và dấu phẩy khoảng ở chữ trần -> "x²", "(2; +∞)". Luật
  // _plain_math_rules bên Python đã chạy cho chữ do Flask in ra; lời giải AI thì
  // trình duyệt tự dựng markdown nên phải chạy lại ở đây.
  text = plainMathOutsideMath(text);
  // Chuẩn hóa số đo góc thiếu ° theo SGK: "∠BAC=60" -> "∠BAC = 60°"
  text = text
    .replace(/(∠\s*[A-Za-zÀ-ỹ][A-Za-z0-9À-ỹ]{0,4})\s*\+\s*(?=∠)/g, '$1 + ')
    .replace(/(∠\s*[A-Za-zÀ-ỹ][A-Za-z0-9À-ỹ]{0,5})\s*=\s*(\d{1,3})(?![0-9°])/g, '$1 = $2°')
    .replace(/([Gg]óc\s*[A-Za-zÀ-ỹ][A-Za-z0-9À-ỹ]{0,5})\s*=\s*(\d{1,3})(?![0-9°])/g, '$1 = $2°')
    .replace(/(\\angle\s*[A-Za-z][A-Za-z0-9]{0,5})\s*=\s*(\d{1,3})(?![0-9°^\\])/g, '$1 = $2^{\\circ}');
  // Khoảng trắng theo SGK: "10<x<19" -> "10 < x < 19", "3m²" -> "3 m²". Chạy
  // trước luật số Việt Nam và trước khi che công thức (TeX bỏ khoảng trắng thừa).
  text = applySpacingLaws(text);
  var mathParts = [];
  // Bảo vệ biểu thức toán chưa đóng (trong lúc streaming)
  var dollarCount = (text.match(/\$/g) || []).length;
  var trailing = '';
  if (dollarCount % 2 !== 0) {
    var lastDollar = text.lastIndexOf('$');
    trailing = text.substring(lastDollar);
    text = text.substring(0, lastDollar);
  }
  // Display math $$...$$
  text = text.replace(/\$\$([\s\S]+?)\$\$/g, function(m, expr) {
    mathParts.push({ expr: expr, display: true });
    return '\x00MATH' + (mathParts.length - 1) + '\x00';
  });
  // Inline math $...$
  text = text.replace(/\$([^\$\n]+?)\$/g, function(m, expr) {
    mathParts.push({ expr: expr, display: false });
    return '\x00MATH' + (mathParts.length - 1) + '\x00';
  });
  // Căn bậc hai đứng trần (chưa có $...$): "√(25)" hoặc "\sqrt{25}" -> KaTeX \sqrt{25}
  text = text.replace(new RegExp(RADICAL_SRC, 'g'), function(m, a, b, c) {
    mathParts.push({ expr: '\\sqrt{' + (a !== undefined ? a : (b !== undefined ? b : c)) + '}', display: false });
    return '\x00MATH' + (mathParts.length - 1) + '\x00';
  });
  // Góc ngoài công thức: "∠ABC" -> KaTeX "\widehat{ABC}" (mũ trên ký tự, chuẩn SGK)
  text = text.replace(/∠\s*([A-Za-zÀ-ỹ][A-Za-z0-9À-ỹ]{0,5})/g, function(m, name) {
    mathParts.push({ expr: '\\widehat{' + name + '}', display: false });
    return '\x00MATH' + (mathParts.length - 1) + '\x00';
  });

  // Số theo chuẩn Việt Nam cho phần văn bản (công thức đã che nên không bị đổi)
  text = formatViNumbers(text);

  // Render markdown
  text = escapeHtml(text)
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    .replace(/^[\-\*] (.+)$/gm, '<li>$1</li>')
    .replace(/(<li>.*<\/li>)/gs, '<ul>$1</ul>')
    .replace(/^\d+\. (.+)$/gm, '<li>$1</li>')
    .replace(/\n{2,}/g, '</p><p>')
    .replace(/\n/g, '<br>');

  // Khôi phục công thức toán
  text = text.replace(/\x00MATH(\d+)\x00/g, function(m, idx) {
    var item = mathParts[parseInt(idx)];
    var expr = formatViNumbersInMath(gapUnitsInMath(fixLimitNotation(fixArrayPreamble(fixEnvRows(fixAngleMath(fixRadicals(item.expr)))))).trim());
    try {
      if (window.katex) {
        return katex.renderToString(expr, { displayMode: item.display, throwOnError: false });
      }
    } catch(e) {}
    /* Không có KaTeX: giữ raw nhưng đổi ngược phép thu `60^{\circ}` -> `60°`,
       bỏ ngoặc bọc dấu "," của số Việt Nam và biến "~" (khoảng trắng buộc)
       thành dấu cách thường — ngoài TeX thì "~" chỉ là ký tự thừa. */
    return escapeHtml(('$' + expr + '$')
      .replace(/(\d)\s*\^\{\\circ\}/g, '$1°')
      .replace(/\{([,.])\}/g, '$1')
      .replace(LB(String.raw`(?<=\d)~(?=[\d\\])`, 'g'), ' '));
  });

  return text + escapeHtml(trailing);
}

/* Đổi số và chèn khoảng trắng quanh ký hiệu toán học trong chữ hiển thị của
   toàn trang. Chỉ ghi lại node khi chuỗi thật sự đổi, nên trang không có gì
   phải sửa thì không DOM thay đổi nào xảy ra. */
/* Probe cho patchTextNodes: có gì để đổi hay không. Ngoài chuỗi chữ số dài và
   số thập phân kiểu "3.14", phải kể cả hàng nghìn viết bằng dấu chấm kiểu cũ
   ("1.000", "2.400.000") — nếu bỏ thì node chứa "2.400.000" bị coi là ổn và vẫn
   hiện dấu chấm. */
var VI_PAGE_PROBE = LB(String.raw`(?<![\d.,/:%\-A-Za-z])\d{4,}|(?<![\d.])\d+\.\d+(?![\d.])|\d{1,3}(?:\.\d{3})+`, '');
/* Lượt quét khoảng trắng cần cả hai dấu hiệu: ký hiệu toán học dính số ("10<x")
   và số dính đơn vị ("3m²", "4000đồng"). Ghép từ .source của hai luật nên bảng
   đơn vị thêm chữ nào cũng tự được lượt quét DOM biết. */
var SPACE_PROBE = new RegExp(MATH_SPACE_PROBE.source + '|' + UNIT_SPACE_PROBE.source);
var VI_SKIP_TAGS = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, OPTION: 1, SELECT: 1,
                    CODE: 1, PRE: 1, INPUT: 1, NOSCRIPT: 1 };

/* Lược đồ chung cho hai lượt quét trang: đi qua text node nên không phá form,
   không đụng thẻ đã render KaTeX và ô soạn thảo CKEditor (sửa text node trong
   CKEditor là lệch dữ liệu của editor). */
function patchTextNodes(root, probe, fn) {
  root = root || document.body;
  if (!root || !root.ownerDocument) return 0;
  var doc = root.ownerDocument;
  var walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: function (node) {
      var t = node.nodeValue || '';
      if (!probe.test(t)) return NodeFilter.FILTER_REJECT;
      var p = node.parentNode;
      if (!p || VI_SKIP_TAGS[p.nodeName]) return NodeFilter.FILTER_REJECT;
      if (p.closest && p.closest('.katex, [contenteditable="true"], .ck-editor__editable')) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  var changed = 0;
  while (walker.nextNode()) {
    var node = walker.currentNode;
    var v = fn(node.nodeValue);
    if (v !== node.nodeValue) { node.nodeValue = v; changed++; }
  }
  return changed;
}

window.renderMathSpacing = function (root) {
  return patchTextNodes(root, SPACE_PROBE, applySpacingLaws);
};

window.renderViNumbers = function (root) {
  return patchTextNodes(root, VI_PAGE_PROBE, formatViNumbers);
};

/* Bỏ vỏ "\text{cm}"/"\," và đổi mũ trần ở chữ trần do server in ra — chạy TRƯỚC
   lượt render KaTeX nên công thức $...$ còn nguyên, chỉ phần chữ thường đổi. */
window.renderLatexUnits = function (root) {
  return patchTextNodes(root, LATEX_UNIT_PROBE, fixProseLatex);
};

/* -----------------------------------------------------------------------
   Quét toàn trang (đề bài, đáp án, nội dung bài học SGK): bỏ vỏ "\text{...}" ở chữ
   trần, render $...$ và ∠ABC bằng KaTeX, sau đó chèn khoảng trắng theo SGK (ký
   hiệu toán học, đơn vị đo) rồi đổi số sang chuẩn Việt Nam ở mọi chữ còn lại
   (thứ tự user chốt).
   Chạy một lần khi tải trang và sau mỗi lần đổi trang bằng AJAX — đi qua
   text node nên không phá form.
----------------------------------------------------------------------- */
window.renderPageMath = function(root) {
  window.renderLatexUnits(root);
  if (window.katex) renderPageKatex(root || document.body);
  window.renderMathSpacing(root);
  window.renderViNumbers(root);
};

function renderPageKatex(root) {
  var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: function(node) {
      var t = node.nodeValue || '';
      if (t.indexOf('∠') < 0 && t.indexOf('$') < 0 && t.indexOf('√') < 0 && t.indexOf('\\sqrt') < 0
          && t.indexOf('\\(') < 0 && t.indexOf('\\[') < 0) return NodeFilter.FILTER_REJECT;
      var p = node.parentNode;
      if (!p) return NodeFilter.FILTER_REJECT;
      var tag = p.nodeName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' ||
          tag === 'OPTION' || tag === 'CODE' || tag === 'PRE') return NodeFilter.FILTER_REJECT;
      if (p.closest && p.closest('.katex')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  var nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  /* `$$…$$` là công thức HIỂN THỊ và thường nằm trọn trên nhiều dòng, nên phải bắt
     TRƯỚC nhánh `$…$`: nhánh một dòng cấm `\n` trong ngoặc, vì vậy khối
     "$$\n\\frac{a + b}{2} ≥ \\sqrt{ab}\n$$" trượt hết — chỉ `\\sqrt{ab}` được RADICAL_SRC
     nhặt, trang in nguyên `\frac` cùng hai dấu `$$` (lỗi user báo ở hộp chat
     "Học tập cá nhân", 07-12). */
  var re = new RegExp('\\$\\$([\\s\\S]+?)\\$\\$|\\$([^$\\n]+?)\\$|' +
                      '∠\\s*([A-Za-zÀ-ỹ][A-Za-z0-9À-ỹ]{0,5})|' + RADICAL_SRC, 'g');
  var inMath = function (s) {
    return formatViNumbersInMath(gapUnitsInMath(fixLimitNotation(fixArrayPreamble(fixEnvRows(fixAngleMath(fixRadicals(s))))))).trim();
  };
  nodes.forEach(function(node) {
    var text = texDelimsToDollar(node.nodeValue);
    var frag = document.createDocumentFragment();
    var last = 0, m;
    re.lastIndex = 0;
    while ((m = re.exec(text))) {
      frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      var expr, display = false;
      if (m[1] !== undefined) { display = true; expr = inMath(m[1]); }
      else if (m[2] !== undefined) expr = inMath(m[2]);
      else if (m[3] !== undefined) expr = '\\widehat{' + m[3] + '}';
      else expr = '\\sqrt{' + (m[4] !== undefined ? m[4] : (m[5] !== undefined ? m[5] : m[6])) + '}';
      var html = null;
      try { html = katex.renderToString(expr, { displayMode: display, throwOnError: false }); } catch (e) {}
      if (html) {
        var tmp = document.createElement('span');
        tmp.innerHTML = html;
        frag.appendChild(tmp);
      } else {
        frag.appendChild(document.createTextNode(m[0]));
      }
      last = m.index + m[0].length;
    }
    if (last === 0) return;
    frag.appendChild(document.createTextNode(text.slice(last)));
    node.parentNode.replaceChild(frag, node);
  });
}
/* 18-12 (yêu cầu "JS xử lý xong TRƯỚC khi trình duyệt hiển thị, không giật màn hình, giật chữ"):
   `templates/base/head.html` gắn lớp `js-boot` lên <html> lúc đầu trang mới được phân tích — tức
   trước cả nét vẽ đầu — và `static/css/common.css` ẩn #page-body khi còn lớp ấy. Hai lượt dưới đây
   chính là thứ đổi chữ sau vẽ (bung lời giải đã lưu + biến `$…$` thành công thức), nên gỡ lớp sau
   khi chúng xong: người dùng chỉ thấy MỘT bản, bản cuối. `visibility` chứ không phải `display` nên
   mọi phép đo cao độ (--fixed-top, ResizeObserver) vẫn chạy đúng lúc chữ đang ẩn. */
function revealPageBody() {
  var e = document.documentElement;
  if (e.classList) e.classList.remove('js-boot');
}
window.revealPageBody = revealPageBody;

function typesetPage() {
  try {
    window.renderStoredSolutions(document.body);
    window.renderPageMath(document.body);
  } finally {
    /* KaTeX thiếu tệp hay chữ độc làm hỏng một công thức cũng KHÔNG được phép giữ cả trang ẩn.
       Có steady.js thì nó gỡ lớp, sau khi phông công thức và dữ liệu đầu trang đã sẵn. */
    if (!window.Steady) revealPageBody();
  }
}
/* Chỉ nghe DOMContentLoaded — common.js nằm trong <head> nên lúc tài liệu còn đang phân tích.
   Đừng gọi tại chỗ: nạp muộn nghĩa là chữ ĐÃ vẽ rồi, ẩn lại rồi hiện còn tệ hơn chỗ giật cũ;
   trường hợp đó đã có lưới an toàn 1,5 s ở head.html lo. */
document.addEventListener('DOMContentLoaded', typesetPage);

/* -----------------------------------------------------------------------
   SSE streaming cho AI explain
----------------------------------------------------------------------- */

/* Nhúng hình vào đầu hộp lời giải AI: ảnh của đề (nạp từ file).
   Meta tới từ sự kiện SSE "event: meta" nên không lẫn vào text giải thích. */
function insertAiFigure(box, meta) {
  if (!meta || meta.branch !== 'hinh_hoc') return;
  var imgs = (meta.image_urls && meta.image_urls.length) ? meta.image_urls
             : (meta.image_url ? [meta.image_url] : []);

  var wrap = document.createElement('div');
  wrap.className = 'q-figure q-figure-solution';

  var title = document.createElement('div');
  title.className = 'q-figure-title';
  title.textContent = 'Hình vẽ của đề bài';
  wrap.appendChild(title);

  if (imgs.length) {
    var strip = document.createElement('div');
    strip.className = 'q-figure-imgs';
    imgs.forEach(function (src) {
      var url = safeHref(src);
      if (!url) return;   /* ảnh không rõ nguồn (scheme lạ) -> bỏ thẻ, đừng vẽ hỏng */
      var im = document.createElement('img');
      im.className = 'q-figure-img';
      im.alt = 'Hình vẽ bài tập';
      im.src = url;
      strip.appendChild(im);
    });
    wrap.appendChild(strip);
  }

  if (!meta.has_figure) {
    var hint = document.createElement('div');
    hint.className = 'q-figure-note';
    hint.textContent = 'Bài hình học không có hình sẵn — hãy tự vẽ hình theo mô tả của đề.';
    wrap.appendChild(hint);
  } else if (meta.figure_note) {
    var note = document.createElement('div');
    note.className = 'q-figure-note';
    note.textContent = meta.figure_note;
    wrap.appendChild(note);
  }
  box.insertBefore(wrap, box.firstChild);
}

/* Chữ đang về: chỉ vá phần mới vào hộp, không dựng lại cả hộp mỗi mảnh (static/js/steady.js). */
function paintLive(box, html) {
  if (!window.Steady || !window.Steady.morph || !box.cloneNode) { box.innerHTML = html; return; }
  var next = box.cloneNode(false);
  next.innerHTML = html;
  window.Steady.morph(box, next);
}
window.paintLive = paintLive;

function startSSE(url, box, btn, doneLabel, doneSuffix, onDone, onMeta) {
  var suffix = (doneSuffix === undefined) ? ' (ẩn/hiện)' : doneSuffix;
  /* Bản demo (GitHub Pages) không có máy chủ của hệ thống: mỗi lượt SSE ở đây đều chờ
     vài chục giây rồi đứt. Gặp cờ DEMO_AI_MESSAGE thì viết thẳng lý do vào hộp, trả nút
     về nhãn cũ và coi như hộp đã tải xong — người xem thấy câu giải thích ngay thay vì
     phải chờ một hàng chữ đỏ. Ứng dụng thật không có cờ này nên mọi thứ y như cũ. */
  var demoText = window.AIWait ? window.AIWait.demoText() : '';
  if (demoText) {
    box.classList.add('visible');
    box.textContent = demoText;
    box.dataset.loaded = '1';
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = doneLabel + suffix;
    }
    if (onDone) onDone(false, '', null);
    return null;
  }
  var es = new EventSource(url);
  var buffer = '';
  var meta = null;
  var note = '';
  /* Chữ về từng mảnh qua SSE nhưng người dùng vẫn phải CHỜ những gì máy viết ra, nên
     lượt chờ này dùng đúng kiểu của "Soạn văn bản": lớp phủ tiến trình window.AIWait
     (static/js/ai_wait.js). Chữ `⏳` trong hộp giữ lại vì nó nói hộp nào đang nạp. */
  if (window.AIWait) window.AIWait.show();
  box.classList.add('visible');
  box.innerHTML = '<span style="color:var(--meta-fg);font-size:.85rem">⏳ Đang phân tích…</span>';

  /* Sự kiện ten "meta" chi goi listener nay, khong bo vao buffer loi giai */
  es.addEventListener('meta', function(e) {
    try { meta = JSON.parse(e.data); } catch (err) { meta = null; }
    /* onMeta: hộp thoại lý thuyết cần biết bài học SGK ngay khi meta đến (trước cả chữ đầu
       tiên) để hiện ảnh đính kèm của bài học SGK đó. */
    if (meta && onMeta) onMeta(meta);
  });
  /* Sự kiện "note": giải thích vì sao không lưu được, không lẫn vào text lời giải */
  es.addEventListener('note', function(e) {
    try { note = (JSON.parse(e.data) || {}).text || ''; } catch (err) { note = ''; }
  });
  /* Sự kiện "login": khách dùng hết lượt AI miễn phí của chức năng này
     (`services/ai_quota.py` → `routes/ai.py`). Phải là sự kiện ĐẶT TÊN: `onmessage` cộng
     mọi `data:` vào hộp lời giải, nên chữ "hết lượt" gửi trần sẽ bị coi là lời giải.
     Không đặt `box.dataset.loaded` — đăng nhập xong bấm lại phải chạy tiếp chứ không mở
     ra một hộp báo lỗi đã đóng. */
  es.addEventListener('login', function(e) {
    var d = {};
    try { d = JSON.parse(e.data) || {}; } catch (err) { d = {}; }
    es.close();
    if (window.AIWait) window.AIWait.hide();
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = doneLabel;
    }
    box.textContent = '';
    var span = document.createElement('span');
    span.style.color = '#9f1239';
    span.textContent = d.message || 'Bạn đã dùng hết lượt miễn phí. Đăng nhập để tiếp tục.';
    box.appendChild(span);
    box.classList.add('visible');
    if (d.redirect && typeof window.authModalOpen === 'function') {
      window.authModalOpen(d.redirect, 'Đăng nhập');
    }
    if (onDone) onDone(false, '', meta);
  });

  es.onmessage = function(e) {
    if (e.data === '[DONE]') {
      es.close();
      if (window.AIWait) window.AIWait.hide();
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = doneLabel + suffix;
      }
      box.dataset.loaded = '1';
      if (note) { box.dataset.note = note; } else { delete box.dataset.note; }
      fillSolutionBox(box, buffer, meta);
      /* onDone nhận thêm bản Markdown thô + meta: bài học cần đúng hai thứ đó để
         mở khung soạn thảo. Các chỗ gọi cũ chỉ dùng tham số đầu nên không ảnh hưởng. */
      if (onDone) onDone(!!buffer.trim(), buffer, meta);
      return;
    }
    if (e.data === '') return;
    buffer += sseUnescape(e.data);
    paintLive(box, '<p>' + renderMd(window.Steady && window.Steady.whole ? window.Steady.whole(buffer) : buffer) + '</p>');
  };

  es.onerror = function() {
    es.close();
    if (window.AIWait) window.AIWait.hide();
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = doneLabel;
    }
    if (!buffer) {
      // Kiểm tra xem có phải đang trên static site không (GitHub Pages)
      var isStaticSite = window.location.hostname.includes('github.io') || 
                         window.location.hostname.includes('githubusercontent.com');
      var errorMsg = isStaticSite 
        ? '❌ Tính năng AI chạy trong ứng dụng cài trên máy tính, trang web này không gọi được máy chủ.'
        : '❌ ' + (window.AIWait ? window.AIWait.OFFLINE_TEXT
                                 : 'Hệ thống trợ giúp đang tạm nghỉ. Bạn thử lại sau vài phút nhé.');
      /* textContent chứ không innerHTML: errorMsg là chuỗi nối, nên nếu một nhánh
         lỗi nào đó mang ký tự HTML thì innerHTML biến nó thành thẻ đang chạy.
         Màu đỏ giữ nguyên bằng style của thẻ span tạo tay. */
      var errSpan = document.createElement('span');
      errSpan.style.color = '#9f1239';
      errSpan.textContent = errorMsg;
      box.textContent = '';
      box.appendChild(errSpan);
      box.dataset.loaded = '1';
    }
    if (onDone) onDone(!!buffer.trim(), buffer, meta);
  };
  return es;
}

/* -----------------------------------------------------------------------
   Một mạch render cho mọi lời giải: khung AI sau khi stream (startSSE) và
   khối "Lời giải" khi nạp trang — để hai nơi hiển thị giống hệt nhau.
----------------------------------------------------------------------- */
/* Modules register synchronous decorators before DOMContentLoaded. Core rendering
   also works with an empty registry, including when administration is disabled. */
var decorateSolutionBox = (function () {
  var decorators = [];
  window.registerSolutionDecorator = function (decorate) {
    if (typeof decorate === 'function' && decorators.indexOf(decorate) < 0) {
      decorators.push(decorate);
    }
  };
  return function (box, meta, text) {
    decorators.forEach(function (decorate) { decorate(box, meta, text); });
  };
})();

function fillSolutionBox(box, text, meta) {
  box.innerHTML = '<p>' + renderMd(text || '') + '</p>';
  insertAiFigure(box, meta);
  showAlgoNote(box, meta);
  decorateSolutionBox(box, meta, text || '');
  insertMethodSwitch(box, meta);
  showBoxNote(box);
}

/* Server đặt meta (đúng dạng sự kiện 'meta' của SSE) vào data-stored-solution. */
window.renderStoredSolutions = function(root) {
  var boxes = (root || document).querySelectorAll('[data-stored-solution]');
  Array.prototype.forEach.call(boxes, function(box) {
    if (box.dataset.loaded) return;
    var meta = null;
    try { meta = JSON.parse(box.getAttribute('data-stored-solution')); } catch (e) {}
    box.classList.add('visible');
    fillSolutionBox(box, (meta && meta.solution && meta.solution.text) || '', meta);
    box.dataset.loaded = '1';
  });
};

/* -----------------------------------------------------------------------
   Nhiều cách giải của cùng một câu hỏi (solution_methods).
   Meta gửi xuống đã chứa hết các cách nên đổi cách chỉ là đổi trong DOM —
   không gọi server, học sinh không bị trừ thêm lượt xem lời giải.
----------------------------------------------------------------------- */
function solutionMethods(meta) {
  return (meta && meta.solution && meta.solution.methods) || [];
}

/* Meta của một cách giải: giữ hình + nhánh của đề, thay phần lời giải bằng cách đó. */
function methodMeta(meta, m) {
  var copy = {}, sol = {}, k;
  for (k in meta) copy[k] = meta[k];
  for (k in (meta.solution || {})) sol[k] = meta.solution[k];
  sol.text = m.text || '';
  sol.branch = m.branch || '';
  sol.has_figure = m.has_figure || 0;
  sol.figure_note = m.figure_note || '';
  sol.source = m.source || 'ai';
  sol.format = m.format || 'text';
  copy.solution = sol;
  copy.method_no = m.method_no;
  /* Cách phụ không phải lời giải chính: sửa nó sẽ ghi đè lời giải chính nên không nút sửa */
  copy.no_edit = !m.is_primary;
  return copy;
}

function currentMethodIndex(meta) {
  var list = solutionMethods(meta);
  var want = meta && meta.method_no;
  for (var i = 0; i < list.length; i++) {
    if (want ? list[i].method_no === want : list[i].is_primary) return i;
  }
  return 0;
}

function showMethod(box, meta, index) {
  var m = solutionMethods(meta)[index];
  if (!m) return;
  box.classList.add('visible');
  fillSolutionBox(box, m.text || '', methodMeta(meta, m));
}

function insertMethodSwitch(box, meta) {
  var list = solutionMethods(meta);
  if (list.length < 2) return;
  var i = currentMethodIndex(meta);
  var bar = document.createElement('div');
  bar.className = 'method-switch mt-2';

  var label = document.createElement('span');
  label.className = 'method-label';
  label.style.cssText = 'font-size:.78rem;color:var(--meta-fg);margin-right:8px';
  label.textContent = 'Cách ' + (i + 1) + '/' + list.length;
  bar.appendChild(label);

  var next = document.createElement('button');
  next.type = 'button';
  next.className = 'btn btn-outline-secondary btn-sm me-2';
  next.textContent = '🔁 Xem cách giải khác';
  next.addEventListener('click', function () { showMethod(box, meta, (i + 1) % list.length); });
  bar.appendChild(next);

  /* Chọn lời giải chính là thao tác quản lý — làm ở trang "Quản lý câu hỏi",
     không đặt ở đây để học sinh làm bài không thấy nút ghi đè lời giải. */
  box.appendChild(bar);
}

/* Dòng chú thích SSE trả về khi không lưu được cách giải. */
function showBoxNote(box) {
  var text = box.dataset && box.dataset.note;
  if (!text) return;
  var div = document.createElement('div');
  div.className = 'sse-note';
  div.style.cssText = 'font-size:.78rem;color:#92400e;margin-top:6px';
  div.textContent = '⚠️ ' + text;
  box.appendChild(div);
}

/* Tên gọi cũ, dùng chung đúng một mạch escape với escapeHtml ở trên — chỉ khác là
   chịu được giá trị rỗng/None (nhiều nơi gọi escHtml(x) với x có thể undefined). */
function escHtml(s) { return escapeHtml(s == null ? '' : s); }
window.escHtml = escHtml;

/* Toast dùng chung: hiện một dòng thông báo trong thẻ `#toast` của trang rồi tự ẩn.
   `holdMs` bỏ trống -> 2500ms; `holdMs = 0` -> giữ tới khi có thông báo khác thay thế
   (dùng cho việc chờ lâu). Gọi lại thì huỷ hẹn giờ cũ để thông
   báo mới không bị ẩn sớm. Trước đây mỗi trang admin tự định nghĩa một bản (showToast,
   upToast) — giờ chỉ còn hàm này. */
function showToast(msg, holdMs) {
  var t = document.getElementById('toast');
  if (!t) return;
  if (window.__toastTimer) { clearTimeout(window.__toastTimer); window.__toastTimer = null; }
  t.textContent = msg;
  t.style.display = 'block';
  var ms = (holdMs == null ? 2500 : holdMs);
  if (ms > 0) {
    window.__toastTimer = setTimeout(function () {
      t.style.display = 'none';
      window.__toastTimer = null;
    }, ms);
  }
}
window.showToast = showToast;

/* Hộp thông báo dùng chung thay cho alert() của trình duyệt: alert chặn hết script đang
   chạy và mỗi trình duyệt vẽ một kiểu, còn modal này dùng đúng Bootstrap 5 đã nạp ở
   head.html. `#modal-notice` nằm trong base.html nên tồn tại ở mọi trang. Nội dung ghi
   bằng textContent — không đường nào biến thông báo thành HTML chạy trên máy người xem
   (nhiều thông báo nối thẳng chuỗi lỗi từ server vào). Xuống dòng giữ được nhờ
   white-space:pre-line. Thiếu modal (trang cũ còn sót) thì rơi về toast. */
function showNotice(message, title) {
  var el = document.getElementById('modal-notice');
  var body = document.getElementById('notice-body');
  if (!el || !body || !window.bootstrap || !bootstrap.Modal) {
    showToast(String(message == null ? '' : message));
    return;
  }
  body.textContent = message == null ? '' : String(message);
  var head = document.getElementById('notice-title');
  head.textContent = title || 'Thông báo';
  bootstrap.Modal.getOrCreateInstance(el).show();
}
window.showNotice = showNotice;

/* Hộp hỏi Có/Không dùng chung thay cho confirm() của trình duyệt. Khác biệt lớn nhất so
   với alert: confirm trả lời ngay tại chỗ còn modal thì không — trình duyệt đã đóng cửa
   sổ script từ lâu trước khi người dùng bấm "Có". Vì vậy hành động phải đi vào `onYes`
   và chỉ chạy khi người dùng đồng ý; đóng bằng ESC hay nền mờ coi như trả lời Không nên
   không có đường nào chạy nhầm. callback gắn vào nút "Có" mỗi lần gọi (gán trực tiếp,
   không addEventListener) nên lời hỏi mới luôn thay lời hỏi cũ. Thiếu modal (trang không
   nối base.html) thì rơi về confirm cũ để hành động không chết. */
function askConfirm(message, onYes, title) {
  var el = document.getElementById('modal-confirm');
  var body = document.getElementById('confirm-body');
  var yes = document.getElementById('confirm-yes');
  var text = message == null ? '' : String(message);
  if (!el || !body || !yes || !window.bootstrap || !window.bootstrap.Modal) {
    if (window.confirm(text)) { onYes(); }
    return;
  }
  body.textContent = text;
  var head = document.getElementById('confirm-title');
  head.textContent = title || 'Xác nhận';
  var modal = bootstrap.Modal.getOrCreateInstance(el);
  /* Nút "Có" vẫn còn bấm được trong lúc modal đang mờ dần, nên một cú nhấp đúp gọi
     onYes hai lần — với hành động hàng loạt (xóa câu, sinh đáp án) là chạy hai lượt.
     Mỗi lần hỏi chỉ được trả lời một lần: cửa chốt đặt ở đây, theo từng lời gọi. */
  var answered = false;
  yes.onclick = function () {
    if (answered) return;
    answered = true;
    modal.hide();
    onYes();
  };
  modal.show();
}
window.askConfirm = askConfirm;


/* Nút bấm mang `data-confirm="..."`: hỏi xác nhận TRƯỚC rồi mới cho hành động xảy ra.
   Dùng cho các form gửi thẳng trong template (onclick="return confirm(...)") — ở đó không
   có callback nào để bọc, nên cách duy nhất là chặn cú bấm đầu rồi mô phỏng lại cú bấm
   khi người dùng trả lời "Có". Cú bấm mô phỏng đi qua chính bộ nghe này, do đó phải gác
   bằng cờ `__askSkip` trong lúc nó chạy; cờ đặt/xá đồng bộ quanh `click()` nên không bao
   giờ kẹt lại nếu người dùng bấm "Không". */
document.addEventListener('click', function (ev) {
  var el = ev.target && ev.target.closest ? ev.target.closest('[data-confirm]') : null;
  if (!el || el.__askSkip || el.disabled) return;
  ev.preventDefault();
  ev.stopPropagation();
  askConfirm(el.getAttribute('data-confirm'), function () {
    el.__askSkip = true;
    try { el.click(); } finally { el.__askSkip = false; }
  });
}, true);

/* -----------------------------------------------------------------------
   Đo chiều cao lớp đỉnh. Chỉ banner chữ tri ân + hai ảnh trang trí (`.site-top-fixed`)
   còn là position:fixed; ba thanh menu (.site-top phần còn lại) và footer đã về dòng
   thường nên chúng cuộn theo tài liệu chứ không che ai.
   - --fixed-top: chỗ body phải chừa ra để khối đỉnh dính màn không đè lên nội dung.
     Bắt buộc đo bằng JS vì dải chữ tự xuống dòng theo bề ngang màn hình.
   - --site-top-h: phần đỉnh VẪN còn nằm trong dòng chảy — từ luật 09-12 là chiều cao ba thanh
     menu (0 nếu trang nào đó ghim cả khối trở lại). Phải trừ nó ở #page-body, thiếu nó thì
     trang ngắn cao hơn màn hình đúng bằng chừng đó px và tự sinh một thanh cuộn thua.
   - --fixed-bottom: không còn để trừ vào khung cố định nữa, mà là SÀN chiều cao
     của #page-body (trang ngắn vẫn đẩy footer xuống sát đáy trình duyệt).
     Footer cao lên chậm hơn lượt vẽ (chữ tải xong, ảnh vào chỗ) nên
     vẫn phải đo thật, không để hardcoded 60px.
----------------------------------------------------------------------- */
function syncFixedLayout() {
  var root = document.documentElement;
  function heightOf(sel) {
    var el = document.querySelector(sel);
    return el ? Math.round(el.getBoundingClientRect().height) : 0;
  }
  /* Đọc computed style chứ không tự lặp lại điều kiện của CSS: thêm một chỗ đoán luật là thêm
     chỗ quên cập nhật khi AJAX đổi trang. `stuck` = cả khối đỉnh (banner + ba thanh menu) đang
     dính màn — không trang nào ở luật 09-12 nữa, nhưng JS vẫn tra chứ không giả định: trang thi
     từng sống bằng đúng nhánh này. Mặc định: chỉ dải chữ dính, menu nằm trong dòng chảy và
     chiều cao của nó (kể cả hàng nút Menu trên mobile) dồn sang --site-top-h. */
  var siteTop = document.querySelector('.site-top');
  var stuck = !!siteTop && getComputedStyle(siteTop).position === 'fixed';
  root.style.setProperty('--fixed-top', heightOf(stuck ? '.site-top' : '.site-top-fixed') + 'px');
  root.style.setProperty('--site-top-h', (stuck ? 0 : heightOf('.site-top')) + 'px');
  root.style.setProperty('--fixed-bottom', heightOf('.footer-shell') + 'px');
}
window.syncFixedLayout = syncFixedLayout;

/* Hai trang làm bài cuộn trong #page-body; mọi trang khác cuộn ở tài liệu. Nút nằm
   ngoài cả hai nên chỉ theo dõi sự kiện, còn chiều cao/content của nó không tạo thanh
   cuộn ma. Đổi trang AJAX có thể đổi vùng cuộn mà không tải lại base.html. */
function backToTopState() {
  var button = document.getElementById('back-to-top');
  if (!button) return {button: button, region: null, visible: false};
  var page = document.getElementById('page-body');
  var region = page && page.clientHeight > 0 && page.scrollHeight > page.clientHeight + 1
    ? page : document.scrollingElement;
  var top = region ? region.scrollTop : 0;
  var visible = !!(region && region.scrollHeight > region.clientHeight + 1 && top > 1);
  button.hidden = !visible;
  return {button: button, region: region, visible: visible};
}
window.backToTopState = backToTopState;

function initBackToTop() {
  var button = document.getElementById('back-to-top');
  if (!button) return;
  var frame = 0;
  function refresh() {
    frame = 0;
    backToTopState();
  }
  function schedule() {
    if (frame) return;
    if (window.requestAnimationFrame) frame = window.requestAnimationFrame(refresh);
    else frame = window.setTimeout(refresh, 0);
  }
  button.addEventListener('click', function () {
    var current = backToTopState();
    if (!current.visible || !current.region) return;
    current.region.scrollTo({top: 0, behavior: window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    backToTopState();
  });
  window.addEventListener('scroll', schedule, true);
  window.addEventListener('resize', schedule);
  window.addEventListener('load', schedule);
  var page = document.getElementById('page-body');
  if (page && window.ResizeObserver) {
    var sizes = new ResizeObserver(schedule);
    sizes.observe(document.documentElement);
    sizes.observe(page);
  } else if (window.ResizeObserver) {
    new ResizeObserver(schedule).observe(document.documentElement);
  }
  if (page && window.MutationObserver) {
    new MutationObserver(schedule).observe(page, {childList: true, subtree: true});
  }
  refresh();
}
window.initBackToTop = initBackToTop;

document.addEventListener('DOMContentLoaded', function () {
  syncFixedLayout();
  initBackToTop();
  window.addEventListener('resize', syncFixedLayout);
  if (!window.ResizeObserver) return;
  var ro = new ResizeObserver(syncFixedLayout);
  ['.site-top', '.site-top-fixed', '.footer-shell'].forEach(function (sel) {
    var el = document.querySelector(sel);
    if (el) ro.observe(el);
  });
});

var __seCKPromise = null;

/* Ô nạp File/Tập tin. Chrome/Edge tự vẽ nút "Chọn tệp"/"Choose File" trong shadow DOM và KHÔNG
   cho CSS đổi chữ đó — đo Chromium thật 07-12: `content` đặt trên `::file-selector-button` có
   vào computed style nhưng ảnh chụp nút vẫn nguyên chữ của trình duyệt. Nên các trang dùng lớp
   `.file-pick` (static/css/common.css) tự làm nút bằng `<label class="btn">`, còn
   `input[type=file]` thì ẩn kiểu vẫn-focus-được để bàn phím và trình đọc màn hình không mất nó;
   `input.files` mà JS của từng trang đọc vì thế không đổi. Việc còn lại — in tên File/Tập tin vừa
   chọn — do hàm này lo, dùng chung cho mọi module thay vì viết lại ba lần. */
function filePickLabel(input) {
  var lane = input.parentNode;
  var out = lane && lane.querySelector ? lane.querySelector('.file-name') : null;
  if (!out) return;
  var files = input.files || [];
  if (!files.length) {
    out.textContent = out.getAttribute('data-empty') || 'Chưa chọn File/Tập tin';
    return;
  }
  var names = [];
  for (var i = 0; i < files.length; i++) names.push(files[i].name);
  out.textContent = names.length > 1 ? names.length + ' File/Tập tin: ' + names.join(', ')
                                     : names[0];
}

document.addEventListener('change', function (e) {
  var t = e.target;
  if (t && t.type === 'file' && t.closest && t.closest('.file-pick')) filePickLabel(t);
});


function algoNoteHtml(meta) {
  var parts = [];
  var used = (meta && meta.algorithms) || [];
  if (used.length) parts.push('📐 Bám thuật toán: ' + escHtml(used.join(' · ')));
  if (meta && meta.locked) parts.push('🔒 Lời giải đã được duyệt — AI không ghi đè');
  return parts.join('<br>');
}

function showAlgoNote(box, meta) {
  var note = algoNoteHtml(meta);
  if (!note) return;
  var div = document.createElement('div');
  div.className = 'algo-note';
  div.style.cssText = 'font-size:.76rem;color:var(--meta-fg);margin-top:6px';
  div.innerHTML = note;
  box.appendChild(div);
}


function loadScriptOnce(src) {
  return new Promise(function (resolve, reject) {
    var s = document.createElement('script');
    s.src = src;
    s.onload = function () { resolve(); };
    s.onerror = function () { reject(new Error('Khong tai duoc ' + src)); };
    document.head.appendChild(s);
  });
}

/* CKEditor 5 nang ~1.4MB -> chi tai khi giao vien thuc su mo form soa */
function ensureCKEditor() {
  if (window.ClassicEditor) return Promise.resolve();
  if (!__seCKPromise) {
    __seCKPromise = loadScriptOnce('/static/ckeditor/ckeditor.js')
      .then(function () { return loadScriptOnce('/static/ckeditor/translations/vi.js'); });
  }
  return __seCKPromise;
}

/* ==========================================================================
   Bóng đỏ của trình duyệt phải nói TIẾNG VIỆT (Mo 13-12: #bug_5bf20f3c,
   #bug_1f5437df, #bug_41a120ff).

   `required` là lớp của trình duyệt: khi nút nộp bị bấm, trình duyệt tự chặn và in chữ
   theo NGÔN NGỮ TRÌNH DUYỆT — máy tiếng Anh hiện "Please fill out this field." giữa một
   biểu mẫu hoàn toàn tiếng Việt. Chrome không đổi chữ đó bằng thuộc tính `lang`; lối duy
   nhất là `setCustomValidity`, nên phải ghi chữ Việt TRƯỚC khi trình duyệt kịp in bóng.
   Muộn một nhịp là bóng đã in chữ Anh — vì vậy ghi dấu lúc `pointerdown` (capture) trên
   nút nộp và lúc bấm Enter.

   Chỉ đổi CHỮ, không đổi LUẬT: ô sai vẫn bị chặn nộp như cũ, không thêm nút, không bỏ
   một kiểm tra nào của từng trang.
   ========================================================================== */
var VN_VALIDATION_TEXT = {
  missing: 'Bạn chưa nhập thông tin bắt buộc này.',
  missing_file: 'Bạn chưa chọn tập tin.',
  missing_select: 'Bạn chưa chọn một mục trong danh sách.',
  missing_check: 'Bạn cần đánh dấu ô này để tiếp tục.',
  type_email: 'Địa chỉ email chưa đúng (thiếu dấu @).',
  type_url: 'Địa chỉ web chưa đúng (cần bắt đầu bằng http:// hoặc https://).',
  pattern: 'Cách viết chưa khớp khuôn mà ô này yêu cầu.',
  too_long: 'Nội dung dài quá mức cho phép của ô này.',
  too_short: 'Nội dung ngắn quá mức tối thiểu của ô này.',
  under: 'Giá trị nhỏ hơn mức cho phép.',
  over: 'Giá trị lớn hơn mức cho phép.',
  step: 'Giá trị không hợp lệ theo bước nhảy của ô này.',
  number: 'Chưa đọc được con số ở ô này.'
};

/* Gọi tên ô trong chữ báo: "Ô \"Câu hỏi của bạn\"." cụ thể hơn một câu chung chung. */
function vnFieldLabel(el) {
  var lb = el.labels && el.labels.length ? el.labels[0].textContent : '';
  var name = String(lb || el.getAttribute('placeholder') || el.getAttribute('aria-label')
    || el.name || '').replace(/\s+/g, ' ').trim();
  return name ? ' Ô "' + name.slice(0, 40) + '".' : '';
}

function vnValidityText(el) {
  var v = el.validity;
  if (!v) return '';
  if (v.valueMissing) {
    if (el.type === 'file') return VN_VALIDATION_TEXT.missing_file;
    if (el.tagName === 'SELECT') return VN_VALIDATION_TEXT.missing_select;
    if (el.type === 'checkbox') return VN_VALIDATION_TEXT.missing_check;
    return VN_VALIDATION_TEXT.missing + vnFieldLabel(el);
  }
  if (v.typeMismatch) {
    return el.type === 'email' ? VN_VALIDATION_TEXT.type_email
                               : VN_VALIDATION_TEXT.type_url;
  }
  if (v.patternMismatch) return VN_VALIDATION_TEXT.pattern + vnFieldLabel(el);
  if (v.tooLong) return VN_VALIDATION_TEXT.too_long;
  if (v.tooShort) return VN_VALIDATION_TEXT.too_short;
  if (v.rangeUnderflow) return VN_VALIDATION_TEXT.under;
  if (v.rangeOverflow) return VN_VALIDATION_TEXT.over;
  if (v.stepMismatch) return VN_VALIDATION_TEXT.step;
  if (v.badInput) return VN_VALIDATION_TEXT.number;
  return '';
}

function vnLocalizeField(el) {
  if (!el || !el.setCustomValidity || !el.validity) return;
  el.setCustomValidity('');               // bỏ chữ cũ để đọc lại kiểm tra thật của trình duyệt
  if (el.validity.valid) return;
  el.setCustomValidity(vnValidityText(el));
}

function vnLocalizeForm(form) {
  if (!form || !form.elements) return;
  Array.prototype.forEach.call(form.elements, vnLocalizeField);
}

(function wireVietnameseValidation() {
  if (typeof document === 'undefined' || !document.addEventListener) return;
  function nearestForm(node) {
    if (!node) return null;
    if (node.tagName === 'FORM') return node;
    return node.form || (node.closest ? node.closest('form') : null);
  }
  document.addEventListener('pointerdown', function (ev) {
    var btn = ev.target && ev.target.closest
      ? ev.target.closest('button[type=submit], input[type=submit]') : null;
    if (btn) vnLocalizeForm(btn.form || nearestForm(btn));
  }, true);
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter') return;
    vnLocalizeForm(nearestForm(ev.target));
  }, true);
  /* Nộp bằng fetch (nút không phải type=submit) thì sự kiện `submit` là cơ hội cuối còn kịp. */
  document.addEventListener('submit', function (ev) {
    vnLocalizeForm(ev.target);
  }, true);
})();

/* ---- Phím Escape đóng hộp thoại đang mở ----
   Bootstrap chỉ nghe phím ở CHÍNH hộp thoại, mà tiêu điểm chỉ vào hộp sau khi nó trượt xong: bấm Escape sớm (lỡ tay mở nhầm) thì
   không có gì xảy ra. Nghe ở cả trang, hộp đang trượt vào thì chờ nó xong rồi đóng. */
document.addEventListener('keydown', function (ev) {
  if (ev.key !== 'Escape' || ev.defaultPrevented || !window.bootstrap || !window.bootstrap.Modal) return;
  var open = document.querySelectorAll('.modal.show'), box = open[open.length - 1];
  if (!box || box.contains(ev.target) || box.getAttribute('data-bs-keyboard') === 'false' || box.getAttribute('data-bs-backdrop') === 'static') return;
  var modal = window.bootstrap.Modal.getInstance(box);
  if (!modal) return;
  if (modal._isTransitioning) box.addEventListener('shown.bs.modal', function () { modal.hide(); }, { once: true });
  else modal.hide();
});

/* ---- Phím mũi tên đổi tab ----
   Đứng ở một tab: trái/phải (lên/xuống) sang tab kề, Home/End tới tab đầu/cuối, tab ẩn thì bỏ qua. */
document.addEventListener('keydown', function (ev) {
  var tab = ev.target && ev.target.closest ? ev.target.closest('[role="tab"][data-bs-toggle]') : null;
  var step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: 0, End: 0 }[ev.key];
  if (!tab || step === undefined || ev.defaultPrevented || ev.altKey || ev.ctrlKey || ev.metaKey) return;
  var list = tab.closest('[role="tablist"]');
  if (!list) return;
  var all = Array.prototype.filter.call(list.querySelectorAll('[role="tab"][data-bs-toggle]'), function (t) { return t.offsetParent && !t.disabled; });
  var to = ev.key === 'Home' ? all[0] : ev.key === 'End' ? all[all.length - 1] : all[(all.indexOf(tab) + step + all.length) % all.length];
  if (!to || to === tab) return;
  ev.preventDefault();
  to.focus();
  to.click();
});
