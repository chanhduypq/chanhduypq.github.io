/* TỆP SINH TỰ ĐỘNG — đừng sửa tay. Nguồn: services/figure_rules.py + figure_more.py + figure_chart.py + figure_diagram.py.
   Sửa ở Python rồi chạy:  python -m tools.sinh_js_ve_hinh

   Bộ dựng hình TẤT ĐỊNH cho trang GitHub Pages (không có Python): hình học phẳng theo từng bước của đề, đồ thị
   mọi hàm sơ cấp, toạ độ, hình khối và phần ký hiệu của SVG. `window.FigureRules.build(đề)` trả cảnh dựng theo
   luật, `window.FigureMore` là đồ thị + phần vẽ thêm mà static/js/demo_ai.js gọi. */
(function () {
  "use strict";

  /* ---- phần đệm: ngữ nghĩa Python mà bản dịch cần ---- */
  function PyErr(name) { this.name = name; this.message = name; this.stack = new Error(name).stack; }
  PyErr.prototype = Object.create(Error.prototype);
  function PySet(it) { this.m = new Map(); var self = this; if (it) iter(it).forEach(function (v) { self.add(v); }); }
  function key(v) { return typeof v === "object" && v !== null ? "o" + JSON.stringify(v) : typeof v + v; }
  PySet.prototype.add = function (v) { this.m.set(key(v), v); return null; };
  PySet.prototype.has = function (v) { return this.m.has(key(v)); };
  function iter(x) {
    if (Array.isArray(x)) return x;
    if (typeof x === "string") return Array.from(x);
    if (x instanceof PySet) return Array.from(x.m.values());
    if (x instanceof Map) return Array.from(x.keys());
    if (x && typeof x === "object") return Object.keys(x);
    throw new PyErr("TypeError");
  }
  function truthy(x) {
    if (x === null || x === undefined || x === false || x === 0 || x === "") return false;
    if (Array.isArray(x)) return x.length > 0;
    if (x instanceof Map) return x.size > 0;
    if (x instanceof PySet) return x.m.size > 0;
    return Object.getPrototypeOf(x) !== Object.prototype || Object.keys(x).length > 0;
  }
  function and(a, b) { return truthy(a) ? b() : a; }
  function or(a, b) { return truthy(a) ? a : b(); }
  function eq(a, b) {
    if (a === b) return true;
    if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
    if (Array.isArray(a) && Array.isArray(b)) {
      return a.length === b.length && a.every(function (v, i) { return eq(v, b[i]); });
    }
    if (a instanceof PySet && b instanceof PySet) {
      return a.m.size === b.m.size && iter(a).every(function (v) { return b.has(v); });
    }
    return false;
  }
  function cmp(a, b) {
    if (Array.isArray(a) && Array.isArray(b)) {
      for (var i = 0; i < Math.min(a.length, b.length); i++) { var c = cmp(a[i], b[i]); if (c) return c; }
      return a.length - b.length;
    }
    if (a === null || b === null || typeof a !== typeof b) throw new PyErr("TypeError");
    return a < b ? -1 : (a > b ? 1 : 0);
  }
  function has(c, v) {
    if (typeof c === "string") return c.indexOf(v) >= 0;
    if (c instanceof Map || c instanceof PySet) return c.has(v);
    if (Array.isArray(c)) return c.some(function (x) { return eq(x, v); });
    if (c && typeof c === "object") return Object.prototype.hasOwnProperty.call(c, v);
    throw new PyErr("TypeError");
  }
  function at(o, k) {
    if (Array.isArray(o) || typeof o === "string") {
      var i = k < 0 ? o.length + k : k;
      if (i < 0 || i >= o.length || typeof i !== "number") throw new PyErr("IndexError");
      return o[i];
    }
    if (o instanceof Map) { if (!o.has(k)) throw new PyErr("KeyError"); return o.get(k); }
    if (o && typeof o === "object") {
      if (!Object.prototype.hasOwnProperty.call(o, k)) throw new PyErr("KeyError");
      return o[k];
    }
    throw new PyErr("TypeError");
  }
  function put(o, k, v) {
    if (Array.isArray(o)) o[k < 0 ? o.length + k : k] = v;
    else if (o instanceof Map) o.set(k, v);
    else o[k] = v;
  }
  function slice(o, a, b) { return o.slice(a === null ? 0 : a, b === null ? undefined : b); }
  function step(o, a, k) {
    var out = [];
    for (var i = a === null ? (k > 0 ? 0 : o.length - 1) : a; i >= 0 && i < o.length; i += k) out.push(o[i]);
    return typeof o === "string" ? out.join("") : out;
  }
  function add(a, b) {
    if (typeof a === "number" && typeof b === "number") return a + b;
    if (typeof a === "string" && typeof b === "string") return a + b;
    if (Array.isArray(a) && Array.isArray(b)) return a.concat(b);
    throw new PyErr("TypeError");
  }
  function num(a) { if (typeof a !== "number") throw new PyErr("TypeError"); return a; }
  function div(a, b) { if (num(b) === 0) throw new PyErr("ZeroDivisionError"); return num(a) / b; }
  function mul(a, b) { return typeof a === "string" ? a.repeat(b) : num(a) * num(b); }
  function mod(a, b) { return typeof a === "string" ? pct(a, b) : num(a) - b * Math.floor(a / num(b)); }
  function sub(a, b) {
    if (a instanceof PySet) return new PySet(iter(a).filter(function (v) { return !b.has(v); }));
    return num(a) - num(b);
  }
  function fixed2(v) {
    if (Object.is(v, -0)) return "-0.00";
    var a = Math.abs(v), s = a.toFixed(2);
    if (a < 1e12 && a * 8 === Math.floor(a * 8) && a * 4 !== Math.floor(a * 4)) {
      var n = Math.floor(a * 100);                          // hoà đúng nửa: Python làm tròn về số chẵn
      s = ((n % 2 ? n + 1 : n) / 100).toFixed(2);
    }
    if (v < 0) s = "-" + s;
    return s;
  }
  function str(v) { return v === null ? "None" : String(v); }
  function pct(f, args) {
    var list = Array.isArray(args) ? args : [args], i = 0;
    return f.replace(/%(%|s|d|\.2f)/g, function (_m, k) {
      if (k === "%") return "%";
      var v = list[i++];
      return k === "s" ? str(v) : (k === "d" ? String(Math.trunc(v)) : fixed2(v));
    });
  }
  function pyfloat(v) {
    if (typeof v === "number") return v;
    var s = String(v).trim();
    if (!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(s)) throw new PyErr("ValueError");
    return parseFloat(s);
  }
  function range(a, b, c) {
    if (b === undefined) { b = a; a = 0; }
    c = c === undefined ? 1 : c;
    var out = [];
    for (var i = a; c > 0 ? i < b : i > b; i += c) out.push(i);
    return out;
  }
  function pick(list, k, sign, dflt) {
    var l = iter(list);
    if (!l.length) { if (dflt !== undefined) return dflt; throw new PyErr("ValueError"); }
    var best = l[0], bk = k ? k(best) : best;
    for (var i = 1; i < l.length; i++) {
      var v = k ? k(l[i]) : l[i];
      if (cmp(v, bk) * sign > 0) { best = l[i]; bk = v; }
    }
    return best;
  }
  function sorted(it, k) {
    return iter(it).map(function (v) { return [k ? k(v) : v, v]; })
      .sort(function (a, b) { return cmp(a[0], b[0]); }).map(function (p) { return p[1]; });
  }
  var math = {
    pi: Math.PI, e: Math.E, floor: Math.floor, ceil: Math.ceil, sin: Math.sin, cos: Math.cos, tan: Math.tan,
    atan2: Math.atan2, exp: Math.exp, hypot: Math.hypot,
    radians: function (d) { return d * (Math.PI / 180); }, degrees: function (r) { return r * (180 / Math.PI); },
    sqrt: function (v) { if (num(v) < 0) throw new PyErr("ValueError"); return Math.sqrt(v); },
    acos: function (v) { if (num(v) < -1 || v > 1) throw new PyErr("ValueError"); return Math.acos(v); },
    asin: function (v) { if (num(v) < -1 || v > 1) throw new PyErr("ValueError"); return Math.asin(v); },
    log: function (v) { if (num(v) <= 0) throw new PyErr("ValueError"); return Math.log(v); },
    pow: function (a, b) {
      var v = Math.pow(num(a), num(b));
      if (isNaN(v)) throw new PyErr("ValueError");
      return v;
    }
  };
  /* Biểu thức chính quy: `\b` của Python hiểu chữ có dấu, của JS thì không — dựng lại bằng \p{L}. */
  var W = "[\\p{L}\\p{N}_]", CACHE = {};
  function PyRe(src, flags) { this.src = src; this.flags = "u" + (flags || ""); }
  PyRe.prototype.js = function (extra) {
    var k = this.src + "\u0000" + this.flags + extra;
    if (!CACHE[k]) {
      CACHE[k] = new RegExp(this.src.replace(/\\\\|\\b/g, function (m) {
        return m === "\\\\" ? m : "(?:(?<=" + W + ")(?!" + W + ")|(?<!" + W + ")(?=" + W + "))";
      }), this.flags + extra);
    }
    CACHE[k].lastIndex = 0;
    return CACHE[k];
  };
  function PyMatch(m) { this.m = m; }
  PyMatch.prototype.group = function (i) { var v = this.m[i]; return v === undefined ? null : v; };
  PyMatch.prototype.groups = function () { return this.m.slice(1).map(function (v) { return v === undefined ? null : v; }); };
  PyMatch.prototype.start = function () { return this.m.index; };
  PyMatch.prototype.end = function () { return this.m.index + this.m[0].length; };
  PyRe.prototype.search = function (s) { var m = this.js("").exec(s); return m ? new PyMatch(m) : null; };
  PyRe.prototype.match = function (s, pos) {
    var r = this.js("y");
    r.lastIndex = pos || 0;
    var m = r.exec(s);
    return m ? new PyMatch(m) : null;
  };
  PyRe.prototype.finditer = function (s) {
    return Array.from(s.matchAll(this.js("g"))).map(function (m) { return new PyMatch(m); });
  };
  PyRe.prototype.findall = function (s) {
    return Array.from(s.matchAll(this.js("g"))).map(function (m) {
      var g = m.slice(1).map(function (v) { return v === undefined ? "" : v; });
      return g.length ? (g.length === 1 ? g[0] : g) : m[0];
    });
  };
  PyRe.prototype.sub = function (to, s) {
    return s.replace(this.js("g"), function () {
      var a = Array.prototype.slice.call(arguments), n = a.findIndex(function (v) { return typeof v === "number"; });
      if (typeof to === "function") { var m = a.slice(0, n); m.index = a[n]; return to(new PyMatch(m)); }
      return to.replace(/\\(\d)/g, function (_m, d) { return a[+d] === undefined ? "" : a[+d]; });
    });
  };
  function rx(p, flags) { return p instanceof PyRe ? p : new PyRe(p, flags); }
  var re = {
    compile: function (p, f) { return new PyRe(p, f); },
    search: function (p, s, f) { return rx(p, f).search(s); },
    match: function (p, s, f) { return rx(p, f).match(s); },
    findall: function (p, s, f) { return rx(p, f).findall(s); },
    finditer: function (p, s, f) { return rx(p, f).finditer(s); },
    split: function (p, s, f) { return s.split(rx(p, f).js("")).map(function (v) { return v === undefined ? null : v; }); },
    sub: function (p, to, s, f) { return rx(p, f).sub(to, s); }
  };
  var unicodedata = {
    normalize: function (f, s) { return s.normalize(f); },
    category: function (c) { return /^\p{Mn}$/u.test(c) ? "Mn" : "-"; }
  };
  var METHODS = {
    append: function (o, v) { o.push(v); return null; },
    pop: function (o, k, d) {
      if (o instanceof Map) { var v = o.has(k) ? o.get(k) : (d === undefined ? null : d); o.delete(k); return v; }
      if (!o.length) throw new PyErr("IndexError");
      return o.pop();
    },
    remove: function (o, v) { o.splice(METHODS.index(o, v), 1); return null; },
    reverse: function (o) { o.reverse(); return null; },
    index: function (o, v) { for (var i = 0; i < o.length; i++) if (eq(o[i], v)) return i; throw new PyErr("ValueError"); },
    items: function (o) { return o instanceof Map ? Array.from(o.entries()) : Object.keys(o).map(function (k) { return [k, o[k]]; }); },
    values: function (o) { return o instanceof Map ? Array.from(o.values()) : Object.keys(o).map(function (k) { return o[k]; }); },
    get: function (o, k, d) {
      var v = o instanceof Map ? o.get(k) : (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
      return v === undefined ? (d === undefined ? null : d) : v;
    },
    setdefault: function (o, k, d) { if (!o.has(k)) o.set(k, d); return o.get(k); },
    lower: function (o) { return o.toLowerCase(); }, upper: function (o) { return o.toUpperCase(); },
    strip: function (o, c) { if (c === undefined) return o.trim(); while (o.length && c.indexOf(o[0]) >= 0) o = o.slice(1); while (o.length && c.indexOf(o[o.length - 1]) >= 0) o = o.slice(0, -1); return o; }, lstrip: function (o) { return o.trimStart(); },
    count: function (o, v) { return o.filter(function (x) { return eq(x, v); }).length; },
    islower: function (o) { return o === o.toLowerCase() && o !== o.toUpperCase(); },
    find: function (o, v) { return o.indexOf(v); },
    rstrip: function (o, c) { while (o.length && c.indexOf(o[o.length - 1]) >= 0) o = o.slice(0, -1); return o; },
    replace: function (o, a, b) { return o.split(a).join(b); },
    split: function (o, a) { return a === undefined ? o.split(/\s+/).filter(Boolean) : o.split(a); },
    join: function (o, l) { return iter(l).join(o); },
    startswith: function (o, a) { return (Array.isArray(a) ? a : [a]).some(function (p) { return o.indexOf(p) === 0; }); },
    endswith: function (o, a) { return (Array.isArray(a) ? a : [a]).some(function (p) { return o.slice(-p.length) === p; }); },
    isalpha: function (o) { return /^\p{L}+$/u.test(o); }, isdigit: function (o) { return /^\d+$/.test(o); },
    isupper: function (o) { return o === o.toUpperCase() && o !== o.toLowerCase(); }
  };
  function call(o, name) {
    var args = Array.prototype.slice.call(arguments, 2);
    if (o === null || o === undefined) throw new PyErr("AttributeError");
    if (typeof o === "object" && !Array.isArray(o) && !(o instanceof Map) && typeof o[name] === "function") return o[name].apply(o, args);
    if (METHODS[name]) return METHODS[name].apply(null, [o].concat(args));
    throw new PyErr("AttributeError: " + name);
  }
  function isinstance(v, t) {
    return (Array.isArray(t) ? t : [t]).some(function (k) {
      return k === "str" ? typeof v === "string" : (k === "dict" ? (v instanceof Map || (v !== null && typeof v === "object" && !Array.isArray(v))) : Array.isArray(v));
    });
  }
  function comp(it, fn) { var out = []; iter(it).forEach(function (v) { fn(v, out); }); return out; }
  function zip() {
    var ls = Array.prototype.map.call(arguments, iter), n = Math.min.apply(null, ls.map(function (l) { return l.length; }));
    return range(n).map(function (i) { return ls.map(function (l) { return l[i]; }); });
  }
  function plainObject(v) {
    if (v instanceof Map) { var o = {}; v.forEach(function (x, k) { o[k] = plainObject(x); }); return o; }
    return Array.isArray(v) ? v.map(plainObject) : v;
  }
  /** Cảnh (dict Python) -> cảnh của demo_ai.js: `points` là Map, phần còn lại là đối tượng thường. */
  function toScene(d) {
    if (d === null) return null;
    var out = {};
    d.forEach(function (v, k) { out[k] = k === "points" ? v : plainObject(v); });
    return out;
  }
  var R = {}, M = {}, B = {}, C = {}, D = {}, A = {}, S = {}, N = {}, Q = {}, Z = {}, G = {}, H = {}, J = {}, K = {}, V = {}, X = {}, T = {};

  /* ================ services/figure_rules.py ================ */
  (function (exports) {
    let _NUM, _RAY_NAME, _CMP, _SAME, _TRI, _NICE, _CEVIAN, _S, _AT, _EQ, _LAY, _STEPS, _FREE_AT, _CLAIM, _LEN_TEXT, _ANG_TEXT, _SAME_LEN, _QUAD, _ARC_IS, _ARC_TAKE, _IMAGE;
    _NUM = "(\\d+(?:[.,]\\d+)?)";
    function _fold(text) {
      let t;
      t = unicodedata.normalize("NFD", call(str(or(text, () => "")), "lower"));
      t = call("", "join", comp(t, function (ch, out) { if (!(unicodedata.category(ch) !== "Mn")) return; out.push(ch); }));
      return call(t, "replace", "\u0111", "d");
    }
    function _num(s) {
      try {
        return pyfloat(call(str(s), "replace", ",", "."));
      } catch (err) {
        if (!(err instanceof Error)) throw err;
        return null;
      }
      return null;
    }
    function _lengths(text) {
      let out_, pair, value, root, top, low, size;
      out_ = new Map([]);
      for (const it45 of iter(re.findall(add(add("\\b([A-Z]{2})\\s*=\\s*(?:", _NUM), "?\\s*\\.?\\s*(?:(?:\\\\sqrt\\s*|\\u221a\\s*)[{(]?\\s*(\\d+))?(?![\\d.,]*\\d|\\s*[A-Z]{2}\\b(?!\\s*=))|\\\\[dt]?frac\\s*\\{(\\d+)\\}\\s*\\{(\\d+)\\})"), text)).slice()) {
        [pair, value, root, top, low] = iter(it45);
        if (!truthy(or(value, () => or(root, () => top)))) {
          continue;
        }
        size = (truthy(value) ? _num(value) : 1.0);
        if (truthy(root)) {
          size = mul(size, math.sqrt(pyfloat(root)));
        }
        if (truthy(top)) {
          size = (truthy(pyfloat(low)) ? div(pyfloat(top), pyfloat(low)) : 0.0);
        }
        call(out_, "setdefault", pair, size);
        call(out_, "setdefault", step(pair, null, (-1)), size);
      }
      return out_;
    }
    function _angles(text, folded, names = null) {
      let out_, name, value;
      out_ = new Map([]);
      for (const it62 of iter(re.findall(add("(?:goc|\\\\hat\\{?)\\s*([A-Z]{1,3})\\}?\\s*(?:=|bang)\\s*", _NUM), _fold_keep_case(text))).slice()) {
        [name, value] = iter(it62);
        if (truthy(and(names, () => and((iter(name).length === 3), () => iter(comp(name, function (ch, out) { out.push((!has(names, ch))); })).some(truthy))))) {
          continue;
        }
        put(out_, ((iter(name).length === 3) ? at(name, 1) : at(name, 0)), _num(value));
      }
      return out_;
    }
    _RAY_NAME = re.compile("^[A-Z][xyzt]$");
    function _fold_keep_case(text) {
      let t;
      t = call(re.sub("\\\\[()\\[\\]]|\\$", " ", str(or(text, () => ""))), "replace", "\u2260", " khac ");
      t = unicodedata.normalize("NFD", t);
      t = call(call(call("", "join", comp(t, function (ch, out) { if (!(unicodedata.category(ch) !== "Mn")) return; out.push(ch); })), "replace", "\u0111", "d"), "replace", "\u0110", "D");
      return re.sub("[A-Za-z]+", function (m) { return (truthy(or(and((num(iter(call(m, "group", 0)).length) <= num(4)), () => call(call(m, "group", 0), "isupper")), () => call(_RAY_NAME, "match", call(m, "group", 0)))) ? call(m, "group", 0) : call(call(m, "group", 0), "lower")); }, t);
    }
    _CMP = re.compile("(?=\\b([A-Z])([A-Z])\\s*(<|>|(?:nho|ngan|be|lon|dai)\\s+hon)\\s*([A-Z])([A-Z])\\b)");
    function _given(text) {
      let raw, m;
      raw = _script(text);
      m = re.search("\\b(?:chung\\s+minh|cmr|tinh|so\\s+sanh|hoi)\\b", raw);
      return (truthy(m) ? slice(raw, null, call(m, "start")) : raw);
    }
    function _script(text) {
      let raw;
      raw = _fold_keep_case(text);
      raw = re.sub("\\u22a5|\\\\perp\\b", " vuong goc voi ", raw);
      raw = re.sub("\\bthoa(?:\\s+man)?\\b(?=\\s*:?\\s*[A-Z]{2}\\s*=)", "sao cho", raw);
      raw = re.sub("\\u2208|\\\\in\\b", " thuoc ", raw);
      raw = re.sub("\\u2225|//|\\\\parallel\\b", " song song voi ", raw);
      raw = re.sub("\\u2229", " cat ", raw);
      raw = re.sub("\\\\lt\\b|&lt;", "<", raw);
      raw = re.sub("\\\\gt\\b|&gt;", ">", raw);
      return re.sub("\\bvuong\\s+goc\\s+voi\\s+voi\\b", "vuong goc voi", re.sub("\\s+", " ", raw));
    }
    function _compares(text) {
      let out_, a, b, how, c, d, less;
      out_ = [];
      for (const it111 of iter(call(_CMP, "findall", _given(text))).slice()) {
        [a, b, how, c, d] = iter(it111);
        less = or((how === "<"), () => call(how, "startswith", ["nho", "ngan", "be"]));
        call(out_, "append", (truthy(less) ? [add(a, b), add(c, d)] : [add(c, d), add(a, b)]));
      }
      return out_;
    }
    function _holds(compares, size) {
      return iter(comp(compares, function ([x, y], out) { if (!((has(size, x)) && (has(size, y)))) return; out.push((num(at(size, x)) < num(at(size, y)))); })).every(truthy);
    }
    function _foot(p, a, b) {
      let ax, ay, dx, dy, t;
      [ax, ay] = iter(a);
      [dx, dy] = iter([sub(at(b, 0), ax), sub(at(b, 1), ay)]);
      t = div(add(mul(sub(at(p, 0), ax), dx), mul(sub(at(p, 1), ay), dy)), add(mul(dx, dx), mul(dy, dy)));
      return [[add(ax, mul(t, dx)), add(ay, mul(t, dy))], t];
    }
    function _mid(a, b) {
      return [div(add(at(a, 0), at(b, 0)), 2.0), div(add(at(a, 1), at(b, 1)), 2.0)];
    }
    function _dist(a, b) {
      return math.hypot(sub(at(a, 0), at(b, 0)), sub(at(a, 1), at(b, 1)));
    }
    function _intersect(p1, p2, p3, p4) {
      let d, a, b;
      d = sub(mul(sub(at(p1, 0), at(p2, 0)), sub(at(p3, 1), at(p4, 1))), mul(sub(at(p1, 1), at(p2, 1)), sub(at(p3, 0), at(p4, 0))));
      if ((num(Math.abs(num(d))) < num(1e-12))) {
        return null;
      }
      a = sub(mul(at(p1, 0), at(p2, 1)), mul(at(p1, 1), at(p2, 0)));
      b = sub(mul(at(p3, 0), at(p4, 1)), mul(at(p3, 1), at(p4, 0)));
      return [div(sub(mul(a, sub(at(p3, 0), at(p4, 0))), mul(sub(at(p1, 0), at(p2, 0)), b)), d), div(sub(mul(a, sub(at(p3, 1), at(p4, 1))), mul(sub(at(p1, 1), at(p2, 1)), b)), d)];
    }
    _SAME = 1e-06;
    class _Scene {
      constructor() {
        const self = this;
        [self.points, self.segments, self.polygons] = iter([new Map([]), [], []]);
        [self.circles, self.right_angles, self.equal, self.parallel] = iter([[], [], [], []]);
        self.aliases = new Map([]);
        [self.hidden, self.texts, self.angles, self.lengths] = iter([[], [], [], []]);
        [self.curves, self.dcurves, self.dashes, self.dots, self.arrows] = iter([[], [], [], [], []]);
        self.along = [];
        self.given = new Map([]);
        self.legit = false;
        self.ring = null;
        self.half = false;
        self.straight = false;
        self.cut = null;
        self.rays = new Map([]);
              }
      name(n) {
        const self = this;
        return call(self.aliases, "get", n, n);
      }
      has(n) {
        const self = this;
        return ((has(self.points, n)) || (has(self.aliases, n)));
      }
      add(n, xy) {
        const self = this;
        let old, q;
        for (const it177 of iter(call(self.points, "items")).slice()) {
          [old, q] = iter(it177);
          if ((num(math.hypot(sub(at(q, 0), at(xy, 0)), sub(at(q, 1), at(xy, 1)))) <= num(mul(_SAME, pick([1.0, add(Math.abs(num(at(q, 0))), Math.abs(num(at(q, 1))))], null, 1, undefined))))) {
            put(self.aliases, n, old);
            return old;
          }
        }
        put(self.points, n, [pyfloat(at(xy, 0)), pyfloat(at(xy, 1))]);
        return n;
      }
      seg(a, b, dashed = false) {
        const self = this;
        let key_;
        key_ = new PySet([a, b]);
        if (((eq(a, b)) || iter(comp(self.segments, function (s, out) { out.push((eq(new PySet([at(s, 0), at(s, 1)]), key_))); })).some(truthy))) {
          return null;
        }
        call(self.segments, "append", (truthy(dashed) ? [a, b, "d"] : [a, b]));
        return null;
      }
      out() {
        const self = this;
        let scene, key_, pairs;
        function label(n) {
          let same;
          same = comp(self.aliases, function (a, out) { if (!(eq(at(self.aliases, a), n))) return; out.push(a); });
          return call(" \u2261 ", "join", add([n], same));
        }
        scene = new Map([["points", self.points], ["segments", self.segments], ["polygons", self.polygons], ["circles", self.circles], ["right_angles", self.right_angles], ["labels", comp(self.points, function (n, out) { if (!(!has(self.hidden, n))) return; out.push(new Map([["at", n], ["text", label(n)]])); })], ["arcs", []], ["curves", self.curves], ["axes", null], ["parallel", self.parallel], ["equal", self.equal], ["exact", true]]);
        for (const it199 of iter(["hidden", "texts", "angles", "lengths", "dcurves", "dashes", "dots", "arrows"]).slice()) {
          key_ = it199;
          if (truthy(self[key_])) {
            put(scene, key_, self[key_]);
          }
        }
        if (truthy(self.aliases)) {
          put(scene, "aliases", new Map((self.aliases) instanceof Map ? (self.aliases).entries() : (self.aliases)));
          pairs = call(", ", "join", comp(call(self.aliases, "items"), function ([a, b], out) { out.push(mod("%s tr\u00f9ng %s", [a, b])); }));
          if (truthy(self.legit)) {
            return scene;
          }
          put(scene, "note", mod("Theo \u0111\u00fang d\u1eef ki\u1ec7n c\u1ee7a \u0111\u1ec1, \u0111i\u1ec3m %s \u2014 h\u00ecnh v\u1eabn v\u1ebd, nh\u01b0ng em n\u00ean ki\u1ec3m tra l\u1ea1i \u0111\u1ec1 (c\u00f3 th\u1ec3 ch\u00e9p nh\u1ea7m t\u00ean \u0111i\u1ec3m ho\u1eb7c t\u00ean tia).", pairs));
        }
        return scene;
      }
    }
    _TRI = re.compile("tam\\s*giac\\s+(?:(?:deu|vuong\\s*can|vuong|can|nhon|tu)\\s+)?([A-Z])([A-Z])([A-Z])(?![A-Za-z])");
    _NICE = [[6.0, 5.0, 4.5], [6.0, 4.5, 5.0], [5.0, 6.0, 4.5], [5.0, 4.5, 6.0], [4.5, 6.0, 5.0], [4.5, 5.0, 6.0]];
    function _side_map(names, a, b, c) {
      let A_, B_, C_;
      [A_, B_, C_] = iter(names);
      return new Map([[add(B_, C_), a], [add(C_, B_), a], [add(A_, C_), b], [add(C_, A_), b], [add(A_, B_), c], [add(B_, A_), c]]);
    }
    function _nice_sides(names, a, b, c, compares) {
      let first, ra, rb, rc, scale, got;
      first = null;
      for (const it229 of iter(_NICE).slice()) {
        [ra, rb, rc] = iter(it229);
        scale = (truthy(a) ? div(a, ra) : (truthy(b) ? div(b, rb) : (truthy(c) ? div(c, rc) : div(5.0, 6.0))));
        got = [or(a, () => mul(ra, scale)), or(b, () => mul(rb, scale)), or(c, () => mul(rc, scale))];
        first = or(first, () => got);
        if (truthy(and((num(at(got, 0)) < num(add(at(got, 1), at(got, 2)))), () => and((num(at(got, 1)) < num(add(at(got, 0), at(got, 2)))), () => and((num(at(got, 2)) < num(add(at(got, 0), at(got, 1)))), () => _holds(compares, _side_map(names, ...iter(got)))))))) {
          return got;
        }
      }
      return first;
    }
    function _sides_from_angles(names, ang, B_, C_, c, b, a, compares) {
      let bb, cc, angA;
      if (truthy(and(a, () => and(c, () => (has(ang, B_)))))) {
        bb = math.sqrt(sub(add(mul(a, a), mul(c, c)), mul(mul(mul(2, a), c), math.cos(math.radians(at(ang, B_))))));
        return [a, bb, c];
      }
      if (truthy(and(a, () => and(b, () => (has(ang, C_)))))) {
        cc = math.sqrt(sub(add(mul(a, a), mul(b, b)), mul(mul(mul(2, a), b), math.cos(math.radians(at(ang, C_))))));
        return [a, b, cc];
      }
      if (truthy(and(a, () => and((has(ang, B_)), () => (has(ang, C_)))))) {
        angA = math.radians(sub(sub(180, at(ang, B_)), at(ang, C_)));
        if ((num(angA) <= num(0))) {
          return null;
        }
        return [a, div(mul(a, math.sin(math.radians(at(ang, B_)))), math.sin(angA)), div(mul(a, math.sin(math.radians(at(ang, C_)))), math.sin(angA))];
      }
      return _nice_sides(names, a, b, c, compares);
    }
    function _right_triangle_sides(names, ang, B_, C_, c, b, a, compares) {
      let leg, other, got, ra, angB, hyp;
      if (truthy(and(b, () => c))) {
        return [math.hypot(b, c), b, c];
      }
      if (truthy(and(a, () => or(b, () => c)))) {
        leg = or(b, () => c);
        if ((num(a) <= num(leg))) {
          return null;
        }
        other = math.sqrt(sub(mul(a, a), mul(leg, leg)));
        return (truthy(b) ? [a, leg, other] : [a, other, leg]);
      }
      if (truthy(and(or(b, () => c), () => !(((has(ang, B_)) || (has(ang, C_))))))) {
        leg = or(b, () => c);
        other = div(mul(leg, 4), 3.0);
        got = (truthy(b) ? [math.hypot(leg, other), leg, other] : [math.hypot(leg, other), other, leg]);
        if (!truthy(_holds(compares, _side_map(names, ...iter(got))))) {
          other = div(mul(leg, 3), 4.0);
          got = (truthy(b) ? [math.hypot(leg, other), leg, other] : [math.hypot(leg, other), other, leg]);
        }
        return got;
      }
      ra = or(call(ang, "get", B_), () => call(ang, "get", C_));
      if (truthy(and(a, () => ra))) {
        angB = ((has(ang, B_)) ? math.radians(at(ang, B_)) : math.radians(sub(90, at(ang, C_))));
        return [a, mul(a, math.sin(angB)), mul(a, math.cos(angB))];
      }
      if (truthy(ra)) {
        angB = ((has(ang, B_)) ? math.radians(at(ang, B_)) : math.radians(sub(90, at(ang, C_))));
        if (truthy(or(b, () => c))) {
          hyp = (truthy(b) ? div(b, math.sin(angB)) : div(c, math.cos(angB)));
        } else {
          hyp = 5.0;
        }
        return [hyp, mul(hyp, math.sin(angB)), mul(hyp, math.cos(angB))];
      }
      if (!truthy(_holds(compares, _side_map(names, 5.0, 3.0, 4.0)))) {
        return [5.0, 4.0, 3.0];
      }
      return [5.0, 3.0, 4.0];
    }
    function _by_angles(names, a, b, c, ang, compares) {
      let known, nice, side, g, spare, scale, _, i, j, k, q, free;
      known = comp(names, function (n, out) { out.push(call(ang, "get", n)); });
      for (const it291 of iter(_NICE).slice()) {
        nice = it291;
        [side, g] = iter([[a, b, c], comp(known, function (v, out) { out.push((truthy(v) ? math.radians(v) : null)); })]);
        spare = (truthy(at(g, 0)) ? [1, 2, 0] : (truthy(at(g, 1)) ? [0, 2, 1] : [0, 1, 2]));
        scale = ((l) => l.length ? l[0] : div(5.0, 6.0))(comp(iter(side).map((v, i) => [i, v]), function ([i, v], out) { if (!truthy(v)) return; out.push(div(v, at(nice, i))); }));
        for (const it295 of iter(range(8)).slice()) {
          _ = it295;
          for (const it296 of iter(range(3)).slice()) {
            i = it296;
            [j, k] = iter([mod(add(i, 1), 3), mod(add(i, 2), 3)]);
            if (((at(g, i) === null) && (at(g, j) !== null) && (at(g, k) !== null))) {
              put(g, i, sub(sub(math.pi, at(g, j)), at(g, k)));
              if ((num(at(g, i)) <= num(1e-06))) {
                return null;
              }
            }
            if (truthy(and((at(side, i) === null), () => and(at(side, j), () => and(at(side, k), () => (at(g, i) !== null)))))) {
              put(side, i, math.sqrt(sub(add(Math.pow(num(at(side, j)), num(2)), Math.pow(num(at(side, k)), num(2))), mul(mul(mul(2, at(side, j)), at(side, k)), math.cos(at(g, i))))));
            }
            if (truthy(and(at(side, i), () => and(at(side, j), () => and(at(side, k), () => (at(g, i) === null)))))) {
              q = div(sub(add(Math.pow(num(at(side, j)), num(2)), Math.pow(num(at(side, k)), num(2))), Math.pow(num(at(side, i)), num(2))), mul(mul(2, at(side, j)), at(side, k)));
              if ((num(Math.abs(num(q))) >= num(1))) {
                return null;
              }
              put(g, i, math.acos(q));
            }
          }
          for (const it309 of iter(range(3)).slice()) {
            i = it309;
            if ((!truthy(at(side, i)) || (at(g, i) === null))) {
              continue;
            }
            for (const it312 of iter(range(3)).slice()) {
              j = it312;
              if (((!eq(j, i)) && (at(side, j) === null) && (at(g, j) !== null))) {
                put(side, j, div(mul(at(side, i), math.sin(at(g, j))), math.sin(at(g, i))));
              } else {
                if (truthy(and((!eq(j, i)), () => and(at(side, j), () => (at(g, j) === null))))) {
                  q = div(mul(at(side, j), math.sin(at(g, i))), at(side, i));
                  if ((num(q) > num(add(1, 1e-09)))) {
                    return null;
                  }
                  put(g, j, math.asin(pick([1.0, q], null, -1, undefined)));
                }
              }
            }
          }
          if (iter(side).every(truthy)) {
            break;
          }
          free = ((l) => l.length ? l[0] : null)(comp(spare, function (i, out) { if (!(at(side, i) === null)) return; out.push(i); }));
          if ((num(iter(comp(g, function (v, out) { if (!(v !== null)) return; out.push(1); })).reduce((s, v) => s + num(v), 0)) >= num(2))) {
            if (!(iter(side).some(truthy))) {
              put(side, 0, mul(at(nice, 0), scale));
            }
          } else {
            if ((free !== null)) {
              put(side, free, mul(at(nice, free), scale));
            }
          }
        }
        if (truthy(and(iter(side).every(truthy), () => _holds(compares, _side_map(names, ...iter(side)))))) {
          return iter(side).slice();
        }
      }
      return null;
    }
    function _triangle_sides(names, special, kind, L, ang, compares = []) {
      let A_, B_, C_, c, b, a, s, leg, top, half, base, high, p, q;
      [A_, B_, C_] = iter(names);
      function side(p, q) {
        return call(L, "get", add(p, q));
      }
      [c, b, a] = iter([side(A_, B_), side(A_, C_), side(B_, C_)]);
      if ((kind === "deu")) {
        s = or(((l) => l.length ? l[0] : null)(comp([a, b, c], function (v, out) { if (!truthy(v)) return; out.push(v); })), () => or(call(L, "get", "_canh"), () => 4.0));
        return [s, s, s];
      }
      if ((has(["vuong", "vuong_can"], kind))) {
        if ((kind === "vuong_can")) {
          leg = or(c, () => or(b, () => (truthy(a) ? div(a, math.sqrt(2)) : 4.0)));
          return [mul(leg, math.sqrt(2)), leg, leg];
        }
        return _right_triangle_sides(names, ang, B_, C_, c, b, a, compares);
      }
      if ((kind === "can")) {
        leg = or(c, () => b);
        if (truthy(and(leg, () => a))) {
          return ((num(a) < num(mul(2, leg))) ? [a, leg, leg] : null);
        }
        top = or(call(ang, "get", A_), () => (truthy(or(call(ang, "get", B_), () => call(ang, "get", C_))) ? sub(180.0, mul(2, or(call(ang, "get", B_), () => call(ang, "get", C_)))) : null));
        if ((top !== null)) {
          if (!((num(0) < num(top) && num(top) < num(180)))) {
            return null;
          }
          half = math.sin(div(math.radians(top), 2));
          leg = or(leg, () => (truthy(a) ? div(div(a, 2), half) : 4.5));
          return [mul(mul(2, leg), half), leg, leg];
        }
        if (truthy(leg)) {
          return [mul(leg, 1.2), leg, leg];
        }
        if (truthy(a)) {
          return [a, mul(a, 0.85), mul(a, 0.85)];
        }
        return [4.8, 4.0, 4.0];
      }
      if (truthy(and(call(L, "get", "_dien_tich"), () => and(!truthy(ang), () => (iter(comp([a, b, c], function (v, out) { if (!truthy(v)) return; out.push(1); })).reduce((s, v) => s + num(v), 0) === 1))))) {
        base = or(a, () => or(b, () => c));
        high = div(mul(2.0, at(L, "_dien_tich")), base);
        [p, q] = iter([math.hypot(mul(0.42, base), high), math.hypot(mul(0.58, base), high)]);
        return (truthy(a) ? [a, q, p] : (truthy(b) ? [p, b, q] : [q, p, c]));
      }
      if (truthy(and(a, () => and(b, () => c)))) {
        if (((num(add(a, b)) <= num(c)) || (num(add(a, c)) <= num(b)) || (num(add(b, c)) <= num(a)))) {
          return null;
        }
        return [a, b, c];
      }
      if (truthy(and(b, () => and(c, () => (has(ang, A_)))))) {
        return [math.sqrt(sub(add(mul(b, b), mul(c, c)), mul(mul(mul(2, b), c), math.cos(math.radians(at(ang, A_)))))), b, c];
      }
      if (iter(comp(names, function (n, out) { out.push((has(ang, n))); })).some(truthy)) {
        return _by_angles(names, a, b, c, ang, compares);
      }
      return _sides_from_angles(names, ang, B_, C_, c, b, a, compares);
    }
    function _place_triangle(text, folded, letters, kind, names, sides) {
      let a, b, c, s, B_, C_, x, y2, A_;
      if (!truthy(sides)) {
        return null;
      }
      [a, b, c] = iter(sides);
      s = new _Scene();
      [B_, C_] = iter([[0.0, 0.0], [a, 0.0]]);
      x = div(add(sub(mul(c, c), mul(b, b)), mul(a, a)), mul(2, a));
      y2 = sub(mul(c, c), mul(x, x));
      if ((num(y2) <= num(1e-09))) {
        return null;
      }
      A_ = [x, math.sqrt(y2)];
      s.points = new Map([[at(names, 0), A_], [at(names, 1), B_], [at(names, 2), C_]]);
      call(s.polygons, "append", iter(letters).slice());
      if ((has(["vuong", "vuong_can"], kind))) {
        call(s.right_angles, "append", [at(names, 1), at(names, 0), at(names, 2)]);
      }
      if ((has(["can", "vuong_can"], kind))) {
        call(s.equal, "append", [[at(names, 0), at(names, 1)], [at(names, 0), at(names, 2)]]);
      }
      if ((kind === "deu")) {
        call(s.equal, "append", [[at(names, 0), at(names, 1)], [at(names, 0), at(names, 2)], [at(names, 1), at(names, 2)]]);
      }
      _triangle_extras(text, folded, s, letters);
      _constructions(text, s, letters);
      _second_triangle(text, s, letters);
      _measures(text, s);
      return (truthy(_agrees(text, s)) ? call(s, "out") : null);
    }
    function _second_triangle(text, s, tri) {
      let raw, names, m, w, P, k, said, ratio, old, shift, low, n, p, a, v, b, i;
      raw = _script(text);
      names = null;
      for (const it411 of iter(re.finditer("\\b([A-Z]{3})\\b", raw)).slice()) {
        m = it411;
        w = call(m, "group", 1);
        if (((iter(new PySet(w)).length === 3) && !(iter(comp(w, function (x, out) { out.push(call(s, "has", x)); })).some(truthy)))) {
          names = iter(w).slice();
          break;
        }
      }
      if ((!truthy(names) || !truthy(re.search("bang\\s+nhau|dong\\s*dang|tam\\s*giac\\s+[A-Z]{3}\\s+(?:va|bang)\\s+(?:tam\\s*giac\\s+)?[A-Z]{3}", raw)))) {
        return null;
      }
      P = s.points;
      k = (truthy(re.search("dong\\s*dang", raw)) ? 0.62 : 1.0);
      said = ((k !== 1.0) ? re.search(add(add("ti\\s*so\\s*(?:dong\\s*dang\\s*)?(?:la\\s*|bang\\s*)?(?:k\\s*=\\s*)?", _NUM), "(?:\\s*/\\s*(\\d+))?"), raw) : null);
      if (truthy(and(said, () => (num(_num(call(said, "group", 1))) > num(0))))) {
        ratio = div(_num(call(said, "group", 1)), pyfloat(or(call(said, "group", 2), () => 1)));
        k = ((num(call(re.search(call("", "join", tri), raw), "start")) < num(call(re.search(call("", "join", names), raw), "start"))) ? div(1.0, ratio) : ratio);
        k = pick([0.25, pick([3.0, k], null, -1, undefined)], null, 1, undefined);
      }
      old = comp(tri, function (n, out) { out.push(at(P, n)); });
      shift = add(sub(pick(comp(call(P, "values"), function (p, out) { out.push(at(p, 0)); }), null, 1, undefined), mul(k, pick(comp(old, function (p, out) { out.push(at(p, 0)); }), null, -1, undefined))), mul(mul(0.36, pick([1.0, k], null, 1, undefined)), sub(pick(comp(old, function (p, out) { out.push(at(p, 0)); }), null, 1, undefined), pick(comp(old, function (p, out) { out.push(at(p, 0)); }), null, -1, undefined))));
      low = pick(comp(old, function (p, out) { out.push(at(p, 1)); }), null, -1, undefined);
      for (const it428 of iter(zip(names, old)).slice()) {
        [n, p] = iter(it428);
        put(P, n, [add(shift, mul(k, at(p, 0))), add(low, mul(k, sub(at(p, 1), low)))]);
      }
      call(s.polygons, "append", names);
      for (const it431 of iter(iter(s.right_angles).slice()).slice()) {
        [a, v, b] = iter(it431);
        if ((eq(new PySet([a, v, b]), new PySet(tri)))) {
          call(s.right_angles, "append", iter(comp([a, v, b], function (x, out) { out.push(at(names, call(tri, "index", x))); })).slice());
        }
      }
      if (((k === 1.0) && !truthy(s.equal))) {
        for (const it435 of iter(range(3)).slice()) {
          i = it435;
          call(s.equal, "append", [[at(tri, i), at(tri, mod(add(i, 1), 3))], [at(names, i), at(names, mod(add(i, 1), 3))]]);
        }
      }
      return null;
    }
    function _is_even(raw, letters) {
      let other;
      other = re.search("tam\\s*giac\\s+deu\\s+([A-Z]{3})\\b", raw);
      if (truthy(and(other, () => (!eq(new PySet(call(other, "group", 1)), new PySet(letters)))))) {
        return truthy(re.search(add(add("tam\\s*giac\\s+", call("", "join", letters)), "\\s+(?:la\\s+tam\\s*giac\\s+)?deu\\b"), raw));
      }
      return truthy(re.search("\\bdeu\\b", raw));
    }
    function _right_corner(raw, letters, ang) {
      let n, side;
      if (truthy(re.search("vuong\\s*(?:can\\s*)?tai\\s*[A-Z]\\b", raw))) {
        return "";
      }
      for (const it451 of iter(letters).slice()) {
        n = it451;
        if ((call(ang, "get", n) === 90)) {
          return n;
        }
      }
      side = re.search("\\bhuyen\\s+(?:la\\s+)?([A-Z])([A-Z])\\b", raw);
      if (truthy(and(side, () => and((has(letters, call(side, "group", 1))), () => (has(letters, call(side, "group", 2))))))) {
        return ((l) => l.length ? l[0] : "")(comp(letters, function (n, out) { if (!(!has(call(side, "groups"), n))) return; out.push(n); }));
      }
      return "";
    }
    function _triangle(text, folded) {
      let m, letters, L, side_m, area, low, x, y, given, ang, corner, flat, blunt, at_, kind, apex, km, special, word, others, names, sides, order;
      m = call(_TRI, "search", _fold_keep_case(text));
      if (!truthy(m)) {
        return null;
      }
      letters = [call(m, "group", 1), call(m, "group", 2), call(m, "group", 3)];
      if ((num(iter(new PySet(letters)).length) < num(3))) {
        return null;
      }
      L = _lengths(text);
      side_m = re.search(add("canh\\s*(?:bang|=|la)?\\s*", _NUM), _fold_keep_case(text));
      if (truthy(side_m)) {
        put(L, "_canh", _num(call(side_m, "group", 1)));
      }
      area = _amount(_fold_keep_case(text), "dien\\s*tich(?:\\s+tam\\s*giac(?:\\s+[A-Z]{3})?)?");
      if (truthy(area)) {
        put(L, "_dien_tich", area);
      }
      for (const it474 of iter(zip("abc", [at(letters, 1), at(letters, 0), at(letters, 0)], [at(letters, 2), at(letters, 2), at(letters, 1)])).slice()) {
        [low, x, y] = iter(it474);
        given = ((eq(letters, ["A", "B", "C"])) ? re.search(add(add(add(add("(?<![A-Za-z0-9])", low), "\\s*=\\s*"), _NUM), "(?![\\d.,]*\\d|\\s*[a-z(/])"), text) : null);
        if (truthy(and(given, () => (!has(L, add(x, y)))))) {
          const same477 = _num(call(given, "group", 1));
          put(L, add(x, y), same477);
          put(L, add(y, x), same477);
        }
      }
      ang = _angles(text, folded, letters);
      corner = _right_corner(_fold_keep_case(text), letters, ang);
      if (truthy(corner)) {
        call(ang, "pop", corner, null);
        [text, folded] = iter([add(add(text, " , vuong tai "), corner), add(add(folded, " , vuong tai "), call(corner, "lower"))]);
      }
      flat = _fold_keep_case(text);
      blunt = or(re.search("goc\\s+([A-Z])\\s+(?:la\\s+goc\\s+)?tu\\b|\\btu\\s+tai\\s+([A-Z])\\b", flat), () => re.search("tam\\s*giac\\s+(?:[A-Z]{3}\\s+)?tu\\b()()|\\bmot\\s+goc\\s+tu\\b", flat));
      if (truthy(blunt)) {
        at_ = or(call(blunt, "group", 1), () => or(call(blunt, "group", 2), () => at(letters, 0)));
        if (((has(letters, at_)) && (!has(ang, at_)))) {
          put(ang, at_, 115.0);
        }
      }
      [kind, apex] = iter(["", at(letters, 0)]);
      km = re.search("vuong\\s*can\\s*tai\\s*([a-z])\\b", call(_fold_keep_case(text), "lower"));
      special = re.search("(vuong\\s*can|vuong|can)\\s*tai\\s*([A-Za-z])\\b", _fold_keep_case(text));
      if (truthy(and(special, () => (has(letters, call(call(special, "group", 2), "upper")))))) {
        word = re.sub("\\s+", "", call(call(special, "group", 1), "lower"));
        kind = at(new Map([["vuongcan", "vuong_can"], ["vuong", "vuong"], ["can", "can"]]), word);
        apex = call(call(special, "group", 2), "upper");
      } else {
        if (truthy(_is_even(_fold_keep_case(text), letters))) {
          kind = "deu";
        } else {
          if (truthy(km)) {
            kind = "vuong_can";
          }
        }
      }
      others = comp(letters, function (n, out) { if (!(!eq(n, apex))) return; out.push(n); });
      names = add([apex], others);
      sides = _triangle_sides(names, special, kind, L, ang, _compares(text));
      if (truthy(and(!truthy(kind), () => and(!truthy(L), () => and(!truthy(ang), () => re.search("phan\\s*giac\\s+(?:cua\\s+)?(?:goc\\s+)?ngoai", _fold_keep_case(text))))))) {
        order = _compares(text);
        sides = (truthy(_holds(order, _side_map(names, 5.0, 5.6, 2.8))) ? [5.0, 5.6, 2.8] : [5.0, 2.8, 5.6]);
      }
      return _place_triangle(text, folded, letters, kind, names, sides);
    }
    function _add_midpoints_and_lines(s, tri, P, raw, opposite) {
      let n, sd, m, pair, v;
      for (const it512 of iter(re.findall("trung\\s*diem\\s+([A-Z])\\s+(?:cua\\s+)?(?:canh\\s+)?([A-Z]{2})", raw)).slice()) {
        [n, sd] = iter(it512);
        if (((has(P, at(sd, 0))) && (has(P, at(sd, 1))) && (!has(P, n)))) {
          put(P, n, _mid(at(P, at(sd, 0)), at(P, at(sd, 1))));
          call(s.equal, "append", [[at(sd, 0), n], [n, at(sd, 1)]]);
        }
      }
      for (const it517 of iter(call(_CEVIAN, "finditer", raw)).slice()) {
        m = it517;
        if (truthy(and(call(m, "group", 3), () => (!eq(new PySet(call(m, "group", 3)), new PySet(tri)))))) {
          continue;
        }
        for (const it520 of iter(re.findall("[A-Z]{2}", call(m, "group", 2))).slice()) {
          pair = it520;
          [v, n] = iter(pair);
          if (((!has(tri, v)) || (has(tri, n)) || (has(P, n)))) {
            continue;
          }
          _cevian(s, re.sub("\\s+", "", call(m, "group", 1)), v, n, ...iter(opposite(v)));
        }
      }
      return null;
    }
    _CEVIAN = re.compile("(duong\\s*cao|trung\\s*tuyen|phan\\s*giac)\\s+([A-Z]{2}(?:\\s*(?:,|va)\\s*[A-Z]{2})*)\\b(?:\\s+cua\\s+tam\\s*giac\\s+([A-Z]{3})\\b)?");
    function _twin_angles(s, p, v, n, q) {
      let count;
      if ((has([p, v, q], n))) {
        return null;
      }
      count = pick([3, add(1, pick(add([0], comp(s.angles, function (g, out) { out.push(at(g, "n")); })), null, 1, undefined))], null, -1, undefined);
      if (Array.isArray(s.angles)) s.angles.push(...iter([new Map([["at", v], ["from", p], ["to", n], ["n", count], ["text", ""]]), new Map([["at", v], ["from", n], ["to", q], ["n", count], ["text", ""]])]));
      else s.angles = add(s.angles, [new Map([["at", v], ["from", p], ["to", n], ["n", count], ["text", ""]]), new Map([["at", v], ["from", n], ["to", q], ["n", count], ["text", ""]])]);
      return null;
    }
    function _cevian(s, word, v, n, p, q) {
      let P, foot, t, got, dp, dq, k;
      P = s.points;
      if ((word === "duongcao")) {
        [foot, t] = iter(_foot(at(P, v), at(P, p), at(P, q)));
        got = call(s, "add", n, foot);
        if ((eq(got, n))) {
          call(s.right_angles, "append", [v, n, ((num(_dist(foot, at(P, q))) > num(1e-06)) ? q : p)]);
          if (((num(t) < num(0)) || (num(t) > num(1)))) {
            call(s, "seg", ((num(t) < num(0)) ? p : q), n, true);
          }
        }
      } else {
        if ((word === "trungtuyen")) {
          got = call(s, "add", n, _mid(at(P, p), at(P, q)));
          if ((eq(got, n))) {
            call(s.equal, "append", [[p, n], [n, q]]);
          }
        } else {
          [dp, dq] = iter([_dist(at(P, v), at(P, p)), _dist(at(P, v), at(P, q))]);
          k = div(dp, add(dp, dq));
          got = call(s, "add", n, [add(at(at(P, p), 0), mul(k, sub(at(at(P, q), 0), at(at(P, p), 0)))), add(at(at(P, p), 1), mul(k, sub(at(at(P, q), 1), at(at(P, p), 1))))]);
          _twin_angles(s, p, v, got, q);
        }
      }
      call(s, "seg", v, got);
      return null;
    }
    function _add_midpoints(s, tri, P, raw, opposite) {
      let names, sides, ns, ss, n, sd, a, b;
      for (const it564 of iter(re.findall("([A-Z](?:\\s*,\\s*[A-Z])*)\\s+(?:lan\\s*luot\\s+)?la\\s+trung\\s*diem\\s+(?:cua\\s+)?((?:[A-Z]{2})(?:\\s*(?:,|va)\\s*[A-Z]{2})*)", raw)).slice()) {
        [names, sides] = iter(it564);
        ns = re.findall("[A-Z]", names);
        ss = re.findall("[A-Z]{2}", sides);
        ns = slice(ns, (-num(iter(ss).length)), null);
        for (const it569 of iter(zip(ns, ss)).slice()) {
          [n, sd] = iter(it569);
          if (((has(P, at(sd, 0))) && (has(P, at(sd, 1))) && (!has(P, n)))) {
            put(P, n, _mid(at(P, at(sd, 0)), at(P, at(sd, 1))));
            call(s.equal, "append", [[at(sd, 0), n], [n, at(sd, 1)]]);
          }
        }
      }
      _add_midpoints_and_lines(s, tri, P, raw, opposite);
      for (const it575 of iter(re.findall("duong\\s*trung\\s*binh\\s+([A-Z])([A-Z])\\b", raw)).slice()) {
        [a, b] = iter(it575);
        if (((has(P, a)) && (has(P, b)))) {
          call(s, "seg", a, b);
        }
      }
      return null;
    }
    function _triangle_extras(text, folded, s, tri) {
      let P, raw, around, within, named;
      P = s.points;
      raw = _fold_keep_case(text);
      function opposite(v) {
        let o;
        o = comp(tri, function (n, out) { if (!(!eq(n, v))) return; out.push(n); });
        return [at(o, 0), at(o, 1)];
      }
      _add_midpoints(s, tri, P, raw, opposite);
      around = re.search("tam\\s*giac\\s+(?:[a-z]+\\s+)?[A-Z]{3}\\b[^.;]{0,40}?\\bnoi\\s*tiep\\s+(?:trong\\s+)?(?:mot\\s+)?(?:nua\\s+)?(?:duong\\s*tron|\\()", raw);
      within = re.search("tam\\s*giac\\s+(?:[a-z]+\\s+)?[A-Z]{3}\\b[^.;]{0,40}?\\bngoai\\s*tiep\\s+(?:mot\\s+)?(?:duong\\s*tron|\\()", raw);
      named = _circle_name(raw);
      raw = re.sub("\\b[A-Z]{4}\\b[^.;]{0,24}\\bnoi\\s*tiep(?:\\s+(?:trong\\s+)?(?:mot\\s+|duoc\\s+)*duong\\s*tron)?", " ", raw);
      raw = re.sub("\\btu\\s*giac\\s+noi\\s*tiep", " ", raw);
      if (truthy(or(around, () => and(re.search("ngoai\\s*tiep", raw), () => !truthy(within))))) {
        _circumcircle(s, tri, named);
      }
      if (truthy(or(within, () => and(re.search("noi\\s*tiep", raw), () => !truthy(around))))) {
        _incircle(s, tri, named);
      }
      return null;
    }
    function _circle_name(raw) {
      let m;
      m = re.search("\\(\\s*([A-Z])\\s*[;,)]|\\btam\\s+([A-Z])\\b|\\b([A-Z])\\s+la\\s+tam\\b", raw);
      return (truthy(m) ? ((l) => l.length ? l[0] : "")(comp(call(m, "groups"), function (g, out) { if (!truthy(g)) return; out.push(g); })) : "");
    }
    function _center_name(s, tri, named, prefer) {
      return (truthy(and(named, () => and((!has(s.points, named)), () => (!has(tri, named))))) ? named : _free_name(s.points, prefer));
    }
    function _circum(A_, B_, C_) {
      let d, ux, uy;
      d = mul(2, add(add(mul(at(A_, 0), sub(at(B_, 1), at(C_, 1))), mul(at(B_, 0), sub(at(C_, 1), at(A_, 1)))), mul(at(C_, 0), sub(at(A_, 1), at(B_, 1)))));
      if ((num(Math.abs(num(d))) <= num(1e-12))) {
        return null;
      }
      ux = div(add(add(mul(add(Math.pow(num(at(A_, 0)), num(2)), Math.pow(num(at(A_, 1)), num(2))), sub(at(B_, 1), at(C_, 1))), mul(add(Math.pow(num(at(B_, 0)), num(2)), Math.pow(num(at(B_, 1)), num(2))), sub(at(C_, 1), at(A_, 1)))), mul(add(Math.pow(num(at(C_, 0)), num(2)), Math.pow(num(at(C_, 1)), num(2))), sub(at(A_, 1), at(B_, 1)))), d);
      uy = div(add(add(mul(add(Math.pow(num(at(A_, 0)), num(2)), Math.pow(num(at(A_, 1)), num(2))), sub(at(C_, 0), at(B_, 0))), mul(add(Math.pow(num(at(B_, 0)), num(2)), Math.pow(num(at(B_, 1)), num(2))), sub(at(A_, 0), at(C_, 0)))), mul(add(Math.pow(num(at(C_, 0)), num(2)), Math.pow(num(at(C_, 1)), num(2))), sub(at(B_, 0), at(A_, 0)))), d);
      return [ux, uy];
    }
    function _circumcircle(s, tri, named) {
      let A_, B_, C_, c, name;
      [A_, B_, C_] = iter(comp(tri, function (n, out) { out.push(at(s.points, n)); }));
      c = _circum(A_, B_, C_);
      if ((c === null)) {
        return null;
      }
      name = call(s, "add", _center_name(s, tri, named, ["O", "I", "K"]), c);
      call(s.circles, "append", new Map([["center", name], ["r", _dist(c, A_)]]));
      s.ring = [name, _dist(c, A_)];
      return null;
    }
    function _in_center(A_, B_, C_) {
      let a, b, c, per;
      [a, b, c] = iter([_dist(B_, C_), _dist(A_, C_), _dist(A_, B_)]);
      per = add(add(a, b), c);
      return [div(add(add(mul(a, at(A_, 0)), mul(b, at(B_, 0))), mul(c, at(C_, 0))), per), div(add(add(mul(a, at(A_, 1)), mul(b, at(B_, 1))), mul(c, at(C_, 1))), per)];
    }
    function _incircle(s, tri, named) {
      let A_, B_, C_, c, name, r;
      [A_, B_, C_] = iter(comp(tri, function (n, out) { out.push(at(s.points, n)); }));
      c = _in_center(A_, B_, C_);
      name = call(s, "add", _center_name(s, tri, named, ["I", "O", "K"]), c);
      r = _dist(at(_foot(c, B_, C_), 0), c);
      call(s.circles, "append", new Map([["center", name], ["r", r]]));
      s.ring = [name, r];
      return null;
    }
    function _free_name(points, prefer) {
      let n;
      for (const it649 of iter(prefer).slice()) {
        n = it649;
        if ((!has(points, n))) {
          return n;
        }
      }
      return "O1";
    }
    _S = "(?:(?:doan\\s+thang|doan|canh|duong\\s+thang|duong\\s+cao|duong\\s+cheo|tia|day)\\s+)?";
    _AT = "\\s*,?\\s*(?:lan\\s+luot\\s+)?(?:o|tai)\\s+(?:diem\\s+)?([A-Z])\\b";
    _EQ = "([A-Z])([A-Z])\\s*=\\s*(?:(\\d+\\s*/\\s*\\d+|\\d+(?:[.,]\\d+)?)\\s*[.*]?\\s*)?(?:([A-Z])([A-Z])\\b)?";
    _LAY = "\\s*,?\\s*(?:ta\\s+)?(?:lay|ve|chon|dung|co)?\\s*(?:mot\\s+)?(?:diem\\s+)?([A-Z])\\s+";
    _STEPS = iter(comp([["mid", add(add("\\b([A-Z])\\s+la\\s+trung\\s*diem\\s+(?:cua\\s+)?", _S), "([A-Z])([A-Z])\\b")], ["mid", add(add("\\btrung\\s*diem\\s+([A-Z])\\s+(?:cua\\s+)?", _S), "([A-Z])([A-Z])\\b")], ["ext", add(add(add("\\btia\\s+doi\\s+cua\\s+(?:tia\\s+)?([A-Z])([A-Z])", _LAY), "sao\\s+cho\\s+"), _EQ)], ["on", add(add(add(add(add("\\btren\\s+", _S), "([A-Z])([A-Z])"), _LAY), "sao\\s+cho\\s+"), _EQ)], ["on2", add(add(add("\\b([A-Z])\\s+(?:thuoc|nam\\s+tren|tren)\\s+", _S), "([A-Z])([A-Z])\\s+sao\\s+cho\\s+"), _EQ)], ["free", add(add("\\b([A-Z])\\s+(?:bat\\s+k[iy]\\s+)?(?:thuoc|nam\\s+tren|tren|nam\\s+giua)\\s+", _S), "([A-Z])(?:\\s+va\\s+)?([A-Z])\\b")], ["free2", add(add("\\btren\\s+", _S), "([A-Z])([A-Z])\\s*,?\\s*(?:lay|ve|chon|co)\\s+(?:mot\\s+)?(?:diem\\s+)?([A-Z])\\b")], ["perp", add(add("\\b([A-Z])([A-Z])\\s+vuong\\s*goc\\s+(?:voi\\s+)?", _S), "([A-Z])([A-Z])\\b")], ["drop", add(add(add("\\btu\\s+(?:diem\\s+)?([A-Z])\\s+(?:ke|ha|ve)\\s+duong\\s+(?:thang\\s+)?vuong\\s*goc\\s+(?:voi|xuong|den)?\\s*", _S), "([A-Z])([A-Z])"), _AT)], ["line", add(add(add(add(add("\\bqua\\s+(?:diem\\s+)?([A-Z])\\s+(?:ta\\s+)?(?:ke|ve|dung)?\\s*(?:duong\\s+thang\\s+)?(?:[a-z]\\s+)?(?:va\\s+)?(song\\s*song|vuong\\s*goc)\\s+voi\\s+", _S), "([A-Z])([A-Z])\\s*,?\\s*(?:duong\\s+thang\\s+nay\\s+|no\\s+|va\\s+)?cat\\s+"), _S), "([A-Z])([A-Z])"), _AT)], ["par", add(add(add(add("\\b([A-Z])([A-Z])\\s+song\\s*song\\s+(?:voi\\s+)?", _S), "([A-Z])([A-Z])\\s*[(,]?\\s*(?:voi\\s+)?([A-Z])\\s+thuoc\\s+"), _S), "([A-Z])([A-Z])\\b")], ["bis", add(add(add("\\bphan\\s*giac\\s+(?:trong\\s+)?(?:cua\\s+)?goc\\s+([A-Z]{3}|[A-Z])\\s+cat\\s+", _S), "([A-Z])([A-Z])"), _AT)], ["tt", add(add(add(add(add("\\btrung\\s*truc\\s+(?:cua\\s+)?", _S), "([A-Z])([A-Z])\\s+cat\\s+"), _S), "([A-Z])([A-Z])"), _AT)], ["cut", add(add(add("\\b([A-Z])([A-Z])\\s+cat\\s+", _S), "([A-Z])([A-Z])"), _AT)], ["cut", add(add(add("\\b([A-Z])([A-Z])\\s*(?:,|va)\\s*", _S), "([A-Z])([A-Z])\\s+cat\\s+nhau"), _AT)], ["cut2", add(add(add(add("\\b([A-Z])\\s+la\\s+giao\\s*diem\\s+(?:cua\\s+)?(?:hai\\s+)?", _S), "([A-Z])([A-Z])\\s*(?:,|va|voi)\\s*"), _S), "([A-Z])([A-Z])\\b")], ["sym", add(add("\\b([A-Z])\\s+(?:la\\s+)?(?:diem\\s+)?doi\\s*xung\\s+(?:cua\\s+|voi\\s+)?([A-Z])\\s+qua\\s+", _S), "([A-Z])([A-Z])?\\b")], ["ray", add(add("\\b(?:tia|duong\\s+thang)\\s+([A-Z])([xyzt])\\s+(song\\s*song|vuong\\s*goc)\\s+(?:voi\\s+)?", _S), "([A-Z])([A-Z])\\b")], ["onray", add(add(add("\\b(?:tren\\s+)?(?:tia\\s+)?([A-Z])([xyzt])", _LAY), "sao\\s+cho\\s+"), _EQ)], ["cutray", add("\\b([A-Z])([A-Z])\\s+cat\\s+(?:tia\\s+|duong\\s+thang\\s+)?([A-Z])([xyzt])", _AT)], ["raymeet", add("\\b(?:tia\\s+)?([A-Z])([xyzt])\\s*(?:,|va)\\s*(?:tia\\s+)?([A-Z])([xyzt])\\s+cat\\s+nhau", _AT)], ["onangle", add(add(add(add(add("\\btren\\s+", _S), "([A-Z])([A-Z])"), _LAY), "sao\\s+cho\\s+goc\\s+([A-Z]{3})\\s*=\\s*"), _NUM)], ["angleon", add(add(add("\\b(?:lay\\s+)?(?:diem\\s+)?([A-Z])\\s+(?:thuoc|nam\\s+tren|tren)\\s+", _S), "([A-Z])([A-Z])\\s+sao\\s+cho\\s+goc\\s+([A-Z]{3})\\s*=\\s*"), _NUM)], ["center", "\\b([A-Z])\\s+la\\s+(trong\\s*tam|truc\\s*tam|tam\\s+duong\\s+tron\\s+noi\\s*tiep|tam\\s+duong\\s+tron\\s+ngoai\\s*tiep)(?:\\s+(?:cua\\s+)?tam\\s*giac\\s+([A-Z]{3}))?"], ["center2", "\\b(trong\\s*tam|truc\\s*tam)\\s+(?:la\\s+)?([A-Z])\\b(?:\\s+cua\\s+tam\\s*giac\\s+([A-Z]{3}))?"], ["bisout", add(add(add("\\bphan\\s*giac\\s+(?:cua\\s+)?(?:goc\\s+)?ngoai\\s+(?:cua\\s+|tai\\s+)?(?:goc\\s+|dinh\\s+)?([A-Z])\\s+(?:cua\\s+tam\\s*giac\\s+[A-Z]{3}\\s+)?cat\\s+", _S), "([A-Z])([A-Z])"), _AT)], ["excircle", "\\bbang\\s*tiep\\s+(?:trong\\s+)?(?:goc\\s+|dinh\\s+)([A-Z])\\b(?:\\s*(?:,\\s*)?(?:co\\s+)?tam\\s+([A-Z])\\b)?"], ["square", "\\bhinh\\s*vuong\\s+([A-Z]{4})\\b"], ["square", "\\bva\\s+([A-Z]{4})\\b"], ["apex", "\\btam\\s*giac\\s+(deu|vuong\\s*can)\\s+([A-Z]{3})\\b"], ["apex", "\\btam\\s*giac\\s+(deu)\\s+[A-Z]{3}\\s*(?:,|va)\\s*([A-Z]{3})\\b"], ["oncircle", "\\b([A-Z](?:\\s*(?:,|va)\\s*[A-Z])*)\\s+(?:la\\s+)?(?:mot\\s+)?(?:diem\\s+)?(?:bat\\s+k[iy]\\s+)?(?:cung\\s+)?(?:thuoc|nam\\s+tren|tren)\\s+(?:nua\\s+)?(?:duong\\s*tron|cung)\\b"], ["oncircle", "\\btren\\s+(?:nua\\s+)?(?:duong\\s*tron|cung)\\b[^A-Z.;]{0,12}(?:[(]?[A-Z]{1,2}[)]?\\s*)?[^A-Z.;]{0,6}(?:lay|chon|co)\\s+(?:cac\\s+|hai\\s+|ba\\s+|mot\\s+)*(?:diem\\s+)?([A-Z](?:\\s*(?:,|va)\\s*[A-Z])*)\\b"], ["outside", "\\bdiem\\s+([A-Z])\\s+(?:nam\\s+)?(?:o\\s+)?(?:ben\\s+)?ngoai\\s+(?:duong\\s*tron|\\()"], ["secant", "\\bcat\\s*tuyen\\s+([A-Z])([A-Z])([A-Z])\\b"], ["touch", "\\btiep\\s*tuyen\\s+([A-Z])([A-Z])\\b(?!\\s*(?:,|va)\\s*[A-Z][A-Z]\\b)"], ["tangent", "\\btiep\\s*tuyen\\s+(?:cua\\s+(?:nua\\s+)?(?:duong\\s*tron\\s*)?(?:[(][^()]*[)]\\s*)?)?(?:tai|o)\\s+(?:(?:tiep\\s+)?diem\\s+)?([A-Z])\\b"], ["tangentxy", "\\btiep\\s*tuyen\\s+([a-z])([a-z]?)\\s+(?:tai|o)\\s+(?:diem\\s+)?([A-Z])\\b"], ["tancut", add(add(add("\\btiep\\s*tuyen\\s+(?:cua\\s+(?:nua\\s+)?(?:duong\\s*tron\\s*)?(?:[(][^()]*[)]\\s*)?)?(?:tai|o)\\s+([A-Z])\\s+(?:cua\\s+(?:nua\\s+)?(?:duong\\s*tron\\s*)?(?:[(][^()]*[)]\\s*)?)?cat\\s+", _S), "([A-Z])([A-Z])"), _AT)], ["tanmeet", add("\\btiep\\s*tuyen\\s+(?:cua\\s+(?:duong\\s*tron\\s*)?(?:[(][^()]*[)]\\s*)?)?(?:tai|o)\\s+([A-Z])\\s+va\\s+([A-Z])\\s+(?:cua\\s+(?:duong\\s*tron\\s*)?(?:[(][^()]*[)]\\s*)?)?cat\\s+nhau", _AT)], ["tanray", "\\btiep\\s*tuyen\\s+([A-Z])([xyzt])\\b"], ["cev", "\\b(duong\\s*cao|trung\\s*tuyen|phan\\s*giac)\\s+([A-Z])([A-Z])\\s+cua\\s+tam\\s*giac\\s+([A-Z])([A-Z])([A-Z])\\b"]], function ([kind, rx_], out) { out.push([kind, re.compile(rx_)]); })).slice();
    _FREE_AT = 0.62;
    _CLAIM = "\\b(?:chung\\s+minh|cmr|chung\\s+to|suy\\s+ra|so\\s+sanh|tinh)\\b(?:(?!\\b(?:goi|ke|ve|lay|qua|tren|tu|dung|duong\\s+thang|tia)\\b)[^.;])*";
    function _constructions(text, s, tri = null, only = null) {
      let whole_text, raw, base, steps, whole, kind, rx_, m, held, done, _round, moved;
      whole_text = _script(text);
      s.given = _lengths(whole_text);
      s.along = re.findall("\\b([A-Z])([A-Z])\\s*(?://|\\u2225|song\\s*song\\s*(?:voi\\s*)?)\\s*(?:canh\\s*)?([A-Z])([A-Z])\\b", whole_text);
      s.legit = truthy(or(re.search("tam\\s*giac\\s+(?:[A-Z]{3}\\s+)?deu\\b[\\s\\S]*(?:tam\\b|tiep\\b)", whole_text), () => and(re.search("\\bvuong\\b", whole_text), () => (num(iter(re.findall("trung\\s*truc", whole_text)).length) > num(1)))));
      raw = re.sub(_CLAIM, function (m) { return mul(" ", iter(call(m, "group", 0)).length); }, whole_text);
      base = (truthy(tri) ? new PySet(tri) : new PySet(s.points));
      steps = [];
      whole = [];
      for (const it740 of iter(_STEPS).slice()) {
        [kind, rx_] = iter(it740);
        if (truthy(and(only, () => (!has(only, kind))))) {
          continue;
        }
        for (const it743 of iter(call(rx_, "finditer", raw)).slice()) {
          m = it743;
          if (truthy(and((kind === "cut"), () => or(iter(comp(whole, function ([x, y], out) { out.push((num(x) < num(call(m, "start")) && num(call(m, "start")) < num(y))); })).some(truthy), () => re.search("(?:song\\s*song|vuong\\s*goc)\\s+(?:voi\\s+)?(?:canh\\s+|duong\\s+thang\\s+)?$", slice(raw, pick([0, sub(call(m, "start"), 45)], null, 1, undefined), call(m, "start"))))))) {
            continue;
          }
          if ((has(["line", "bis", "tt", "drop", "tancut", "bisout", "square"], kind))) {
            call(whole, "append", [call(m, "start"), call(m, "end")]);
          }
          call(steps, "append", [call(m, "start"), kind, call(m, "groups")]);
        }
      }
      (steps).sort((a, b) => cmp((function (t) { return [at(t, 0), at(t, 1)]; })(a), (function (t) { return [at(t, 0), at(t, 1)]; })(b)));
      held = comp(steps, function ([_p, k, g], out) { if (!(has(["tancut", "tanmeet"], k))) return; out.push(at(g, 0)); });
      steps = comp(steps, function (x, out) { if (!((at(x, 1) !== "tangent") || (!has(held, at(at(x, 2), 0))))) return; out.push(x); });
      done = new PySet();
      for (const it754 of iter(range(12)).slice()) {
        _round = it754;
        moved = or(_run_steps(s, steps, done, tri, false), () => _run_steps(s, steps, done, tri, true));
        if (!truthy(moved)) {
          break;
        }
      }
      _join_named(s, whole_text, base);
      return null;
    }
    function _run_steps(s, steps, done, tri, free) {
      let moved, pos, kind, g;
      moved = false;
      for (const it764 of iter(steps).slice()) {
        [pos, kind, g] = iter(it764);
        if (((has(done, [pos, kind])) || (!eq(call(kind, "startswith", "free"), free)))) {
          continue;
        }
        if (truthy(_construct(s, kind, g, tri))) {
          call(done, "add", [pos, kind]);
          moved = true;
          if (truthy(free)) {
            break;
          }
        }
      }
      return moved;
    }
    function _on_edge(s, a, b) {
      let P, lines, poly, p, q, size, inside, n, foot, t;
      P = s.points;
      lines = comp(s.segments, function (x, out) { out.push([at(x, 0), at(x, 1)]); });
      for (const it779 of iter(s.polygons).slice()) {
        poly = it779;
        if (Array.isArray(lines)) lines.push(...iter(comp(range(iter(poly).length), function (k, out) { out.push([at(poly, k), at(poly, mod(add(k, 1), iter(poly).length))]); })));
        else lines = add(lines, comp(range(iter(poly).length), function (k, out) { out.push([at(poly, k), at(poly, mod(add(k, 1), iter(poly).length))]); }));
      }
      for (const it781 of iter(lines).slice()) {
        [p, q] = iter(it781);
        size = _dist(at(P, p), at(P, q));
        if ((num(size) <= num(1e-12))) {
          continue;
        }
        inside = true;
        for (const it786 of iter([a, b]).slice()) {
          n = it786;
          [foot, t] = iter(_foot(at(P, n), at(P, p), at(P, q)));
          if (((num(_dist(foot, at(P, n))) > num(mul(1e-06, size))) || (num(t) < num((-1e-06))) || (num(t) > num(add(1, 1e-06))))) {
            inside = false;
          }
        }
        if (truthy(inside)) {
          return true;
        }
      }
      return false;
    }
    function _join_named(s, raw, base) {
      let pairs, a, b, c, four, m;
      pairs = comp(re.findall("\\b([A-Z])([A-Z])\\b", raw), function ([a, b], out) { out.push([a, b]); });
      if (Array.isArray(pairs)) pairs.push(...iter(re.findall("\\bnoi\\s+([A-Z])\\s*(?:voi|va)\\s*([A-Z])\\b", raw)));
      else pairs = add(pairs, re.findall("\\bnoi\\s+([A-Z])\\s*(?:voi|va)\\s*([A-Z])\\b", raw));
      for (const it798 of iter(re.findall("\\btam\\s*giac\\s+([A-Z])([A-Z])([A-Z])\\b", raw)).slice()) {
        [a, b, c] = iter(it798);
        if (Array.isArray(pairs)) pairs.push(...iter([[a, b], [b, c], [a, c]]));
        else pairs = add(pairs, [[a, b], [b, c], [a, c]]);
      }
      for (const it800 of iter(re.findall("\\btu\\s*giac\\s+([A-Z]{4})\\b", raw)).slice()) {
        four = it800;
        if ((iter(comp(four, function (k, out) { out.push((!has(base, call(s, "name", k)))); })).some(truthy) && iter(comp(four, function (k, out) { out.push((has(s.points, call(s, "name", k)))); })).every(truthy))) {
          if (Array.isArray(pairs)) pairs.push(...iter(comp(range(4), function (k, out) { out.push([at(four, k), at(four, mod(add(k, 1), 4))]); })));
          else pairs = add(pairs, comp(range(4), function (k, out) { out.push([at(four, k), at(four, mod(add(k, 1), 4))]); }));
        }
      }
      for (const it803 of iter(re.finditer("\\b(?:noi|duong\\s*cheo)\\s+([A-Z]{2}(?:\\s*(?:,|va)\\s*[A-Z]{2})*)\\b", raw)).slice()) {
        m = it803;
        for (const it804 of iter(re.findall("([A-Z])([A-Z])\\b", call(m, "group", 1))).slice()) {
          [a, b] = iter(it804);
          if (((has(s.points, call(s, "name", a))) && (has(s.points, call(s, "name", b))) && (!eq(a, b)) && !truthy(_on_edge(s, call(s, "name", a), call(s, "name", b))))) {
            call(s, "seg", call(s, "name", a), call(s, "name", b));
          }
        }
      }
      for (const it807 of iter(re.findall("\\bgoc\\s+([A-Z])([A-Z])([A-Z])\\b", raw)).slice()) {
        [a, b, c] = iter(it807);
        if (Array.isArray(pairs)) pairs.push(...iter([[a, b], [b, c]]));
        else pairs = add(pairs, [[a, b], [b, c]]);
      }
      for (const it809 of iter(pairs).slice()) {
        [a, b] = iter(it809);
        [a, b] = iter([call(s, "name", a), call(s, "name", b)]);
        if (((eq(a, b)) || (!has(s.points, a)) || (!has(s.points, b)) || ((has(base, a)) && (has(base, b))))) {
          continue;
        }
        if (!truthy(_on_edge(s, a, b))) {
          call(s, "seg", a, b);
        }
      }
      return null;
    }
    function _ratio(raw) {
      let top, bottom;
      if (!truthy(raw)) {
        return null;
      }
      if ((has(raw, "/"))) {
        [top, bottom] = iter(call(raw, "split", "/"));
        return div(pyfloat(top), pyfloat(bottom));
      }
      return _num(raw);
    }
    function _length(s, g) {
      let k, p, q;
      k = _ratio(at(g, 0));
      if (!truthy(at(g, 1))) {
        return k;
      }
      [p, q] = iter([call(s, "name", at(g, 1)), call(s, "name", at(g, 2))]);
      if (((!has(s.points, p)) || (!has(s.points, q)))) {
        return null;
      }
      return mul(((k === null) ? 1.0 : k), _dist(at(s.points, p), at(s.points, q)));
    }
    function _place_from(s, n, x, y, g, away) {
      let P, length, d, k, got, p, q;
      P = s.points;
      [length, d] = iter([_length(s, g), _dist(at(P, x), at(P, y))]);
      if ((!truthy(length) || (num(d) <= num(1e-12)))) {
        return false;
      }
      k = (truthy(away) ? div((-num(length)), d) : div(length, d));
      got = call(s, "add", n, [add(at(at(P, x), 0), mul(k, sub(at(at(P, y), 0), at(at(P, x), 0)))), add(at(at(P, x), 1), mul(k, sub(at(at(P, y), 1), at(at(P, x), 1))))]);
      if (truthy(away)) {
        call(s, "seg", x, got);
      } else {
        _extend(s, x, y, got);
        if (!truthy(_on_edge(s, x, got))) {
          call(s, "seg", x, got);
        }
      }
      if (truthy(and((eq(got, n)), () => and(at(g, 1), () => !truthy(at(g, 0)))))) {
        [p, q] = iter([call(s, "name", at(g, 1)), call(s, "name", at(g, 2))]);
        if ((!eq(new PySet([p, q]), new PySet([x, n])))) {
          call(s.equal, "append", [[p, q], [x, n]]);
        }
      }
      return true;
    }
    function _construct_on(s, kind, g) {
      let n, x, y, P, other, far, k, t;
      if ((kind === "on2")) {
        [n, x, y] = iter([at(g, 0), call(s, "name", at(g, 1)), call(s, "name", at(g, 2))]);
      } else {
        [x, y, n] = iter([call(s, "name", at(g, 0)), call(s, "name", at(g, 1)), at(g, 2)]);
      }
      P = s.points;
      if (truthy(or(call(s, "has", n), () => or((!has(P, x)), () => or((!has(P, y)), () => or((eq(x, y)), () => (!has(slice(g, 3, 5), n)))))))) {
        return false;
      }
      other = call(s, "name", ((eq(at(g, 3), n)) ? at(g, 4) : at(g, 3)));
      if (truthy(and((kind !== "ext"), () => and(at(g, 6), () => and((has(slice(g, 6, 8), n)), () => and((has([x, y], call(s, "name", ((eq(at(g, 6), n)) ? at(g, 7) : at(g, 6))))), () => (has([x, y], other)))))))) {
        [far, k] = iter([call(s, "name", ((eq(at(g, 6), n)) ? at(g, 7) : at(g, 6))), (truthy(at(g, 5)) ? _ratio(at(g, 5)) : 1.0)]);
        if (((eq(far, other)) || !truthy(k))) {
          return false;
        }
        t = div(k, add(1.0, k));
        call(s, "add", n, [add(at(at(P, other), 0), mul(t, sub(at(at(P, far), 0), at(at(P, other), 0)))), add(at(at(P, other), 1), mul(t, sub(at(at(P, far), 1), at(at(P, other), 1))))]);
        if (!truthy(_on_edge(s, x, y))) {
          call(s, "seg", x, y);
        }
        return true;
      }
      if ((kind === "ext")) {
        return and((eq(other, x)), () => _place_from(s, n, x, y, slice(g, 5, 8), true));
      }
      if ((eq(other, y))) {
        [x, y] = iter([y, x]);
      }
      return and((eq(other, x)), () => _place_from(s, n, x, y, slice(g, 5, 8), false));
    }
    function _construct_cut(s, a, b, c, d, n) {
      let P, hit, got, p, q;
      P = s.points;
      if (truthy(or(call(s, "has", n), () => or(iter(comp([a, b, c, d], function (k, out) { out.push((!has(P, k))); })).some(truthy), () => or((eq(a, b)), () => (eq(c, d))))))) {
        return false;
      }
      hit = _intersect(at(P, a), at(P, b), at(P, c), at(P, d));
      if ((hit === null)) {
        return false;
      }
      got = call(s, "add", n, hit);
      for (const it892 of iter([[a, b], [c, d]]).slice()) {
        [p, q] = iter(it892);
        if (!truthy(_on_edge(s, p, q))) {
          call(s, "seg", p, q);
        }
        _extend(s, p, q, got);
      }
      return true;
    }
    function _construct_foot(s, v, n, p, q) {
      let P, foot, _t, got;
      P = s.points;
      if (truthy(or(call(s, "has", n), () => or(iter(comp([v, p, q], function (k, out) { out.push((!has(P, k))); })).some(truthy), () => (eq(p, q)))))) {
        return false;
      }
      [foot, _t] = iter(_foot(at(P, v), at(P, p), at(P, q)));
      got = call(s, "add", n, foot);
      if ((eq(got, v))) {
        return true;
      }
      call(s, "seg", v, got);
      _extend(s, p, q, got);
      if ((eq(got, n))) {
        call(s.right_angles, "append", [v, n, ((num(_dist(foot, at(P, q))) > num(1e-06)) ? q : p)]);
      }
      return true;
    }
    function _construct_through(s, p, vertical, a, b, c, d, n) {
      let P, dx, dy, hit, got;
      P = s.points;
      if (truthy(or(call(s, "has", n), () => or(iter(comp([p, a, b, c, d], function (k, out) { out.push((!has(P, k))); })).some(truthy), () => or((eq(a, b)), () => (eq(c, d))))))) {
        return false;
      }
      [dx, dy] = iter([sub(at(at(P, b), 0), at(at(P, a), 0)), sub(at(at(P, b), 1), at(at(P, a), 1))]);
      if (truthy(vertical)) {
        [dx, dy] = iter([(-num(dy)), dx]);
      }
      hit = _intersect(at(P, p), [add(at(at(P, p), 0), dx), add(at(at(P, p), 1), dy)], at(P, c), at(P, d));
      if ((hit === null)) {
        return false;
      }
      got = call(s, "add", n, hit);
      if ((!eq(got, p))) {
        call(s, "seg", p, got);
      }
      _extend(s, c, d, got);
      if ((eq(got, p))) {
        return true;
      }
      if (!truthy(vertical)) {
        if ((iter(new PySet([a, b, p, got])).length === 4)) {
          call(s.parallel, "append", [[a, b], [p, got]]);
        }
        return true;
      }
      _mark_right(s, p, got, a, b, c, d);
      return true;
    }
    function _mark_right(s, p, got, a, b, c, d) {
      let P, at_, far, foot, _t, end;
      P = s.points;
      for (const it943 of iter([[got, p], [p, got]]).slice()) {
        [at_, far] = iter(it943);
        [foot, _t] = iter(_foot(at(P, at_), at(P, a), at(P, b)));
        if ((num(_dist(foot, at(P, at_))) <= num(mul(1e-06, pick([1.0, _dist(at(P, a), at(P, b))], null, 1, undefined))))) {
          end = ((num(_dist(at(P, a), at(P, at_))) > num(_dist(at(P, b), at(P, at_)))) ? a : b);
          call(s.right_angles, "append", [far, at_, end]);
          return null;
        }
      }
      return null;
    }
    function _construct_bisector(s, g, tri) {
      let P, name, c, d, n, p, v, q, dp, dq, way, hit, got;
      P = s.points;
      [name, c, d, n] = iter([at(g, 0), call(s, "name", at(g, 1)), call(s, "name", at(g, 2)), at(g, 3)]);
      if ((iter(name).length === 3)) {
        [p, v, q] = iter(comp(name, function (x, out) { out.push(call(s, "name", x)); }));
      } else {
        if (truthy(and(tri, () => (has(tri, name))))) {
          v = name;
          [p, q] = iter(comp(tri, function (x, out) { if (!(!eq(x, v))) return; out.push(x); }));
        } else {
          return false;
        }
      }
      if (truthy(or(call(s, "has", n), () => or(iter(comp([p, v, q, c, d], function (k, out) { out.push((!has(P, k))); })).some(truthy), () => or((eq(c, d)), () => (num(iter(new PySet([p, v, q])).length) < num(3))))))) {
        return false;
      }
      [dp, dq] = iter([_dist(at(P, v), at(P, p)), _dist(at(P, v), at(P, q))]);
      way = [add(add(at(at(P, v), 0), div(sub(at(at(P, p), 0), at(at(P, v), 0)), dp)), div(sub(at(at(P, q), 0), at(at(P, v), 0)), dq)), add(add(at(at(P, v), 1), div(sub(at(at(P, p), 1), at(at(P, v), 1)), dp)), div(sub(at(at(P, q), 1), at(at(P, v), 1)), dq))];
      hit = _intersect(at(P, v), way, at(P, c), at(P, d));
      if ((hit === null)) {
        return false;
      }
      got = call(s, "add", n, hit);
      call(s, "seg", v, got);
      _extend(s, c, d, got);
      _twin_angles(s, p, v, got, q);
      return true;
    }
    function _construct_perp_bisector(s, a, b, c, d, n) {
      let P, m, hit, got, end;
      P = s.points;
      if (truthy(or(call(s, "has", n), () => or(iter(comp([a, b, c, d], function (k, out) { out.push((!has(P, k))); })).some(truthy), () => or((eq(a, b)), () => (eq(c, d))))))) {
        return false;
      }
      m = _mid(at(P, a), at(P, b));
      hit = _intersect(m, [sub(at(m, 0), sub(at(at(P, b), 1), at(at(P, a), 1))), add(at(m, 1), sub(at(at(P, b), 0), at(at(P, a), 0)))], at(P, c), at(P, d));
      if ((hit === null)) {
        return false;
      }
      got = call(s, "add", n, hit);
      _extend(s, c, d, got);
      call(s.equal, "append", [[got, a], [got, b]]);
      for (const it987 of iter([a, b]).slice()) {
        end = it987;
        if (!truthy(_on_edge(s, got, end))) {
          call(s, "seg", got, end);
        }
      }
      return true;
    }
    function _construct_mirror(s, n, a, p, q) {
      let P, mid, got;
      P = s.points;
      if (truthy(or(call(s, "has", n), () => or((!has(P, a)), () => or((!has(P, p)), () => and(q, () => ((!has(P, q)) || (eq(p, q))))))))) {
        return false;
      }
      mid = (truthy(q) ? at(_foot(at(P, a), at(P, p), at(P, q)), 0) : at(P, p));
      if ((num(_dist(mid, at(P, a))) <= num(1e-09))) {
        return false;
      }
      got = call(s, "add", n, [sub(mul(2, at(mid, 0)), at(at(P, a), 0)), sub(mul(2, at(mid, 1)), at(at(P, a), 1))]);
      call(s, "seg", a, got);
      if ((!truthy(q) && (eq(got, n)))) {
        call(s.equal, "append", [[a, p], [p, n]]);
      }
      return true;
    }
    function _construct_mid(s, n, a, b) {
      let P, m, known, new_, got;
      P = s.points;
      if ((eq(a, b))) {
        return false;
      }
      if (truthy(call(s, "has", n))) {
        m = call(s, "name", n);
        [known, new_] = iter((((has(P, a)) && !truthy(call(s, "has", b))) ? [a, b] : [b, a]));
        return and((has(P, known)), () => and(!truthy(call(s, "has", new_)), () => and((!eq(known, m)), () => _construct_mirror(s, new_, known, m, null))));
      }
      if (((!has(P, a)) || (!has(P, b)))) {
        return false;
      }
      got = call(s, "add", n, _mid(at(P, a), at(P, b)));
      if (!truthy(_on_edge(s, a, b))) {
        call(s, "seg", a, b);
      }
      if ((eq(got, n))) {
        call(s.equal, "append", [[a, n], [n, b]]);
      }
      return true;
    }
    function _construct_free(s, n, a, b) {
      let P, whole, k, one, two, x, y, u, v, other, hit, size, t;
      P = s.points;
      if (truthy(or(call(s, "has", n), () => or((!has(P, a)), () => or((!has(P, b)), () => (eq(a, b))))))) {
        return false;
      }
      [whole, k] = iter([or(call(s.given, "get", add(a, b)), () => call(s.given, "get", add(b, a))), _FREE_AT]);
      [one, two] = iter([or(call(s.given, "get", add(a, n)), () => call(s.given, "get", add(n, a))), or(call(s.given, "get", add(b, n)), () => call(s.given, "get", add(n, b)))]);
      if (truthy(and(whole, () => and(one, () => (num(one) < num(whole)))))) {
        k = div(one, whole);
      } else {
        if (truthy(and(whole, () => and(two, () => (num(two) < num(whole)))))) {
          k = sub(1, div(two, whole));
        } else {
          if (truthy(and(one, () => two))) {
            k = div(one, add(one, two));
          }
        }
      }
      for (const it1038 of iter(s.along).slice()) {
        [x, y, u, v] = iter(it1038);
        other = ((eq(x, n)) ? y : ((eq(y, n)) ? x : ""));
        if (((has(P, other)) && (has(P, u)) && (has(P, v)))) {
          hit = _intersect(at(P, other), [sub(add(at(at(P, other), 0), at(at(P, v), 0)), at(at(P, u), 0)), sub(add(at(at(P, other), 1), at(at(P, v), 1)), at(at(P, u), 1))], at(P, a), at(P, b));
          size = Math.pow(num(_dist(at(P, a), at(P, b))), num(2));
          t = (truthy(hit) ? div(add(mul(sub(at(hit, 0), at(at(P, a), 0)), sub(at(at(P, b), 0), at(at(P, a), 0))), mul(sub(at(hit, 1), at(at(P, a), 1)), sub(at(at(P, b), 1), at(at(P, a), 1)))), size) : (-1.0));
          if ((num(0.02) < num(t) && num(t) < num(0.98))) {
            k = t;
          }
        }
      }
      call(s, "add", n, [add(at(at(P, a), 0), mul(k, sub(at(at(P, b), 0), at(at(P, a), 0)))), add(at(at(P, a), 1), mul(k, sub(at(at(P, b), 1), at(at(P, a), 1))))]);
      if (!truthy(_on_edge(s, a, b))) {
        call(s, "seg", a, b);
      }
      return true;
    }
    function _ring_point(s, deg) {
      let c, r;
      [c, r] = iter([at(s.points, at(s.ring, 0)), at(s.ring, 1)]);
      return [add(at(c, 0), mul(r, math.cos(math.radians(deg)))), add(at(c, 1), mul(r, math.sin(math.radians(deg))))];
    }
    function _on_ring(s, n) {
      let c, r, p;
      [c, r] = iter([at(s.points, at(s.ring, 0)), at(s.ring, 1)]);
      p = at(s.points, n);
      if ((num(Math.abs(num(sub(_dist(p, c), r)))) > num(mul(1e-06, r)))) {
        return null;
      }
      return math.degrees(math.atan2(sub(at(p, 1), at(c, 1)), sub(at(p, 0), at(c, 0))));
    }
    function _place_on_circle(s, names) {
      let moved, n, used, spots, good;
      if (!truthy(s.ring)) {
        return false;
      }
      moved = false;
      for (const it1071 of iter(re.findall("[A-Z]", re.sub("\\bva\\b", ",", names))).slice()) {
        n = it1071;
        if (truthy(call(s, "has", n))) {
          continue;
        }
        used = comp(comp(s.points, function (k, out) { if (!(!eq(k, at(s.ring, 0)))) return; out.push(_on_ring(s, k)); }), function (t, out) { if (!(t !== null)) return; out.push(t); });
        spots = add([62.0, 118.0, 28.0, 150.0, 90.0, 40.0, 135.0], (truthy(s.half) ? [] : [250.0, 305.0, 212.0, 335.0]));
        function room(t) {
          return pick(add([180.0], comp(used, function (u, out) { out.push(Math.abs(num(sub(mod(add(sub(t, u), 180.0), 360.0), 180.0)))); })), null, -1, undefined);
        }
        good = or(comp(spots, function (t, out) { if (!(num(room(t)) >= num(27.0))) return; out.push(t); }), () => [pick(spots, room, 1, undefined)]);
        call(s, "add", n, _ring_point(s, at(good, 0)));
        moved = true;
      }
      return moved;
    }
    function _tangent_dir(s, n) {
      let c, r;
      if ((!truthy(s.ring) || (!has(s.points, n)) || (_on_ring(s, n) === null))) {
        return null;
      }
      [c, r] = iter([at(s.points, at(s.ring, 0)), at(s.ring, 1)]);
      return [div((-num(sub(at(at(s.points, n), 1), at(c, 1)))), r), div(sub(at(at(s.points, n), 0), at(c, 0)), r)];
    }
    function _helper(s, base, x, y) {
      let k, name;
      k = 1;
      while ((has(s.points, mod("%s%d", [base, k])))) {
        k = add(k, 1);
      }
      name = mod("%s%d", [base, k]);
      put(s.points, name, [pyfloat(x), pyfloat(y)]);
      call(s.hidden, "append", name);
      return name;
    }
    function _radius_mark(s, n, far) {
      if ((has(s.hidden, at(s.ring, 0)))) {
        return null;
      }
      if (!truthy(_on_edge(s, at(s.ring, 0), n))) {
        call(s, "seg", at(s.ring, 0), n);
      }
      call(s.right_angles, "append", [at(s.ring, 0), n, far]);
      return null;
    }
    function _step_tangent(s, kind, g) {
      let P, n, u, r, a, b, way, end, c, d, x, hit, got, m, v, k;
      P = s.points;
      n = call(s, "name", at(g, 0));
      if (truthy(and(s.ring, () => and(!truthy(call(s, "has", at(g, 0))), () => and((has(["tangent", "tanray"], kind)), () => (num(iter(s.points).length) <= num(1))))))) {
        call(s, "add", at(g, 0), _ring_point(s, 0.0));
      }
      if (truthy(and(s.ring, () => and((kind === "tanmeet"), () => and(!truthy(call(s, "has", at(g, 0))), () => !truthy(call(s, "has", at(g, 1)))))))) {
        call(s, "add", at(g, 0), _ring_point(s, 55.0));
        call(s, "add", at(g, 1), _ring_point(s, (-55.0)));
      }
      u = _tangent_dir(s, n);
      if ((u === null)) {
        return false;
      }
      if ((kind === "tangent")) {
        r = at(s.ring, 1);
        a = _helper(s, "t", sub(at(at(P, n), 0), mul(mul(1.15, r), at(u, 0))), sub(at(at(P, n), 1), mul(mul(1.15, r), at(u, 1))));
        b = _helper(s, "t", add(at(at(P, n), 0), mul(mul(1.15, r), at(u, 0))), add(at(at(P, n), 1), mul(mul(1.15, r), at(u, 1))));
        call(s, "seg", a, b);
        _radius_mark(s, n, b);
        return true;
      }
      if ((kind === "tanray")) {
        r = at(s.ring, 1);
        way = (((num(at(u, 1)) > num(0)) || ((num(Math.abs(num(at(u, 1)))) < num(1e-09)) && (num(at(u, 0)) > num(0)))) ? 1.0 : (-1.0));
        end = _helper(s, "t", add(at(at(P, n), 0), mul(mul(mul(1.6, r), way), at(u, 0))), add(at(at(P, n), 1), mul(mul(mul(1.6, r), way), at(u, 1))));
        put(s.rays, add(at(g, 0), at(g, 1)), end);
        call(s, "seg", n, end);
        call(s.texts, "append", new Map([["x", at(at(P, end), 0)], ["y", at(at(P, end), 1)], ["t", at(g, 1)], ["dx", 11.0], ["dy", 2.0]]));
        _radius_mark(s, n, end);
        return true;
      }
      if ((kind === "tancut")) {
        [c, d, x] = iter([call(s, "name", at(g, 1)), call(s, "name", at(g, 2)), at(g, 3)]);
        if (truthy(or(call(s, "has", x), () => or((!has(P, c)), () => or((!has(P, d)), () => (eq(c, d))))))) {
          return false;
        }
        hit = _intersect(at(P, n), [add(at(at(P, n), 0), at(u, 0)), add(at(at(P, n), 1), at(u, 1))], at(P, c), at(P, d));
        if (((hit === null) || (num(_dist(hit, at(P, at(s.ring, 0)))) > num(mul(6, at(s.ring, 1)))))) {
          return false;
        }
        got = call(s, "add", x, hit);
        call(s, "seg", n, got);
        _extend(s, c, d, got);
        _radius_mark(s, n, got);
        return true;
      }
      [m, x] = iter([call(s, "name", at(g, 1)), at(g, 2)]);
      v = _tangent_dir(s, m);
      if (truthy(or((v === null), () => call(s, "has", x)))) {
        return false;
      }
      hit = _intersect(at(P, n), [add(at(at(P, n), 0), at(u, 0)), add(at(at(P, n), 1), at(u, 1))], at(P, m), [add(at(at(P, m), 0), at(v, 0)), add(at(at(P, m), 1), at(v, 1))]);
      if (((hit === null) || (num(_dist(hit, at(P, at(s.ring, 0)))) > num(mul(6, at(s.ring, 1)))))) {
        return false;
      }
      got = call(s, "add", x, hit);
      for (const it1158 of iter([n, m]).slice()) {
        k = it1158;
        call(s, "seg", k, got);
        _radius_mark(s, k, got);
      }
      call(s.equal, "append", [[got, n], [got, m]]);
      return true;
    }
    function _outside_point(s, n) {
      let c, r;
      if (truthy(or(call(s, "has", n), () => !truthy(s.ring)))) {
        return false;
      }
      [c, r] = iter([at(s.points, at(s.ring, 0)), at(s.ring, 1)]);
      call(s, "add", n, [sub(at(c, 0), mul(2.1, r)), at(c, 1)]);
      return true;
    }
    function _step_touch(s, m, n) {
      let P, c, r, d, base, t, side, spot, got;
      P = s.points;
      if (!truthy(s.ring)) {
        return false;
      }
      if (truthy(and(call(s, "has", n), () => !truthy(call(s, "has", m))))) {
        [m, n] = iter([n, m]);
      }
      m = call(s, "name", m);
      if (truthy(or(call(s, "has", n), () => (!has(P, m))))) {
        return false;
      }
      [c, r] = iter([at(P, at(s.ring, 0)), at(s.ring, 1)]);
      d = _dist(at(P, m), c);
      if ((num(d) <= num(mul(r, 1.0001)))) {
        return false;
      }
      [base, t] = iter([math.atan2(sub(at(at(P, m), 1), at(c, 1)), sub(at(at(P, m), 0), at(c, 0))), math.acos(div(r, d))]);
      for (const it1188 of iter([(-1.0), 1.0]).slice()) {
        side = it1188;
        spot = [add(at(c, 0), mul(r, math.cos(add(base, mul(side, t))))), add(at(c, 1), mul(r, math.sin(add(base, mul(side, t)))))];
        if (iter(comp(call(P, "values"), function (q, out) { out.push((num(_dist(spot, q)) > num(1e-06))); })).every(truthy)) {
          got = call(s, "add", n, spot);
          call(s, "seg", m, got);
          _radius_mark(s, got, m);
          return true;
        }
      }
      return false;
    }
    function _step_secant(s, m, a, b) {
      let P, c, r, d, t, u, k, h;
      P = s.points;
      if (truthy(or(!truthy(s.ring), () => or(call(s, "has", a), () => call(s, "has", b))))) {
        return false;
      }
      if (!truthy(call(s, "has", m))) {
        _outside_point(s, m);
      }
      m = call(s, "name", m);
      [c, r] = iter([at(P, at(s.ring, 0)), at(s.ring, 1)]);
      d = _dist(at(P, m), c);
      if ((num(d) <= num(mul(r, 1.0001)))) {
        return false;
      }
      t = sub(math.atan2(sub(at(c, 1), at(at(P, m), 1)), sub(at(c, 0), at(at(P, m), 0))), mul((truthy(s.straight) ? 0.0 : 0.42), math.asin(div(r, d))));
      u = [math.cos(t), math.sin(t)];
      k = add(mul(sub(at(c, 0), at(at(P, m), 0)), at(u, 0)), mul(sub(at(c, 1), at(at(P, m), 1)), at(u, 1)));
      h = math.sqrt(sub(mul(r, r), sub(mul(d, d), mul(k, k))));
      call(s, "add", a, [add(at(at(P, m), 0), mul(sub(k, h), at(u, 0))), add(at(at(P, m), 1), mul(sub(k, h), at(u, 1)))]);
      call(s, "add", b, [add(at(at(P, m), 0), mul(add(k, h), at(u, 0))), add(at(at(P, m), 1), mul(add(k, h), at(u, 1)))]);
      call(s, "seg", m, b);
      return true;
    }
    function _step_ray(s, g) {
      let P, a, p, q, d, u, right, n, cx, cy, end;
      P = s.points;
      [a, p, q] = iter([call(s, "name", at(g, 0)), call(s, "name", at(g, 3)), call(s, "name", at(g, 4))]);
      if (((has(s.rays, add(at(g, 0), at(g, 1)))) || iter(comp([a, p, q], function (k, out) { out.push((!has(P, k))); })).some(truthy) || (eq(p, q)))) {
        return false;
      }
      d = _dist(at(P, p), at(P, q));
      u = [div(sub(at(at(P, q), 0), at(at(P, p), 0)), d), div(sub(at(at(P, q), 1), at(at(P, p), 1)), d)];
      if ((eq(a, q))) {
        u = [(-num(at(u, 0))), (-num(at(u, 1)))];
      }
      right = (re.sub("\\s+", "", at(g, 2)) === "vuonggoc");
      if (truthy(right)) {
        u = [(-num(at(u, 1))), at(u, 0)];
        n = iter(P).length;
        [cx, cy] = iter([div(iter(comp(call(P, "values"), function (k, out) { out.push(at(k, 0)); })).reduce((s, v) => s + num(v), 0), n), div(iter(comp(call(P, "values"), function (k, out) { out.push(at(k, 1)); })).reduce((s, v) => s + num(v), 0), n)]);
        if (((num(add(mul(at(u, 0), sub(cx, at(at(P, a), 0))), mul(at(u, 1), sub(cy, at(at(P, a), 1))))) > num(0)) && (num(_dist(at(_foot(at(P, a), at(P, p), at(P, q)), 0), at(P, a))) < num(1e-09)))) {
          u = [(-num(at(u, 0))), (-num(at(u, 1)))];
        }
      }
      end = _helper(s, "t", add(at(at(P, a), 0), mul(mul(0.8, d), at(u, 0))), add(at(at(P, a), 1), mul(mul(0.8, d), at(u, 1))));
      put(s.rays, add(at(g, 0), at(g, 1)), end);
      call(s, "seg", a, end);
      call(s.texts, "append", new Map([["x", at(at(P, end), 0)], ["y", at(at(P, end), 1)], ["t", at(g, 1)], ["dx", mul(12.0, at(u, 0))], ["dy", sub(5.0, mul(12.0, at(u, 1)))]]));
      if (truthy(right)) {
        _mark_right(s, end, a, p, q, p, q);
      } else {
        if ((iter(new PySet([a, p, q])).length === 3)) {
          call(s.parallel, "append", [[p, q], [a, end]]);
        }
      }
      return true;
    }
    function _step_ray_meet(s, g) {
      let P, ends, roots, at_, got, root, end, letter, old, a, new_, d, t;
      P = s.points;
      ends = [call(s.rays, "get", add(at(g, 0), at(g, 1))), call(s.rays, "get", add(at(g, 2), at(g, 3)))];
      roots = [call(s, "name", at(g, 0)), call(s, "name", at(g, 2))];
      if ((!truthy(at(ends, 0)) || !truthy(at(ends, 1)) || (has(P, at(g, 4))))) {
        return false;
      }
      at_ = _intersect(at(P, at(roots, 0)), at(P, at(ends, 0)), at(P, at(roots, 1)), at(P, at(ends, 1)));
      if (((at_ === null) || (num(pick([Math.abs(num(at(at_, 0))), Math.abs(num(at(at_, 1)))], null, 1, undefined)) > num(40)))) {
        return false;
      }
      got = call(s, "add", at(g, 4), at_);
      for (const it1257 of iter([[at(roots, 0), at(ends, 0), at(g, 1)], [at(roots, 1), at(ends, 1), at(g, 3)]]).slice()) {
        [root, end, letter] = iter(it1257);
        [old, a] = iter([at(P, end), at(P, root)]);
        new_ = [add(at(at_, 0), mul(0.25, sub(at(at_, 0), at(a, 0)))), add(at(at_, 1), mul(0.25, sub(at(at_, 1), at(a, 1))))];
        d = or(_dist(a, new_), () => 1.0);
        put(P, end, new_);
        for (const it1262 of iter(s.texts).slice()) {
          t = it1262;
          if (((eq(at(t, "t"), letter)) && (num(add(Math.abs(num(sub(at(t, "x"), at(old, 0)))), Math.abs(num(sub(at(t, "y"), at(old, 1)))))) < num(1e-09)))) {
            { const tmp1264 = iter([at(new_, 0), at(new_, 1)]);
              put(t, "x", tmp1264[0]);
              put(t, "y", tmp1264[1]);
            }
            { const tmp1265 = iter([div(mul(12.0, sub(at(new_, 0), at(a, 0))), d), sub(5.0, div(mul(12.0, sub(at(new_, 1), at(a, 1))), d))]);
              put(t, "dx", tmp1265[0]);
              put(t, "dy", tmp1265[1]);
            }
          }
        }
      }
      return truthy(got);
    }
    function _step_on_angle(s, g) {
      let P, p, q, n, word, v, arm, far, a1, a2, wide, turn, a, hit;
      P = s.points;
      [p, q, n, word] = iter([call(s, "name", at(g, 0)), call(s, "name", at(g, 1)), at(g, 2), at(g, 3)]);
      v = call(s, "name", at(word, 1));
      arm = call(s, "name", ((eq(at(word, 2), n)) ? at(word, 0) : at(word, 2)));
      if (((has(P, n)) || (!has([at(word, 0), at(word, 2)], n)) || iter(comp([p, q, v, arm], function (k, out) { out.push((!has(P, k))); })).some(truthy) || (has([p, q], v)))) {
        return false;
      }
      far = ((eq(arm, p)) ? q : p);
      if ((!has([p, q], arm))) {
        return false;
      }
      a1 = math.atan2(sub(at(at(P, arm), 1), at(at(P, v), 1)), sub(at(at(P, arm), 0), at(at(P, v), 0)));
      a2 = math.atan2(sub(at(at(P, far), 1), at(at(P, v), 1)), sub(at(at(P, far), 0), at(at(P, v), 0)));
      wide = math.atan2(math.sin(sub(a2, a1)), math.cos(sub(a2, a1)));
      turn = math.radians(_num(at(g, 4)));
      if ((num(turn) >= num(Math.abs(num(wide))))) {
        return false;
      }
      a = add(a1, ((num(wide) > num(0)) ? turn : (-num(turn))));
      hit = _intersect(at(P, v), [add(at(at(P, v), 0), math.cos(a)), add(at(at(P, v), 1), math.sin(a))], at(P, p), at(P, q));
      if (((hit === null) || !truthy(call(s, "add", n, hit)))) {
        return false;
      }
      call(s, "seg", v, n);
      return true;
    }
    function _step_center(s, g, tri) {
      let P, n, word, of, abc, A_, B_, C_, spot, f, g_, got, i, v, p, q, end, there;
      P = s.points;
      [n, word, of] = iter(g);
      abc = or(comp(or(of, () => ""), function (x, out) { out.push(call(s, "name", x)); }), () => iter(or(tri, () => [])).slice());
      if (truthy(or(call(s, "has", n), () => or((iter(new PySet(abc)).length !== 3), () => iter(comp(abc, function (x, out) { out.push((!has(P, x))); })).some(truthy))))) {
        return false;
      }
      word = re.sub("\\s+", "", word);
      if (truthy(call(word, "endswith", "ngoaitiep"))) {
        _circumcircle(s, abc, n);
        return call(s, "has", n);
      }
      if (truthy(call(word, "endswith", "noitiep"))) {
        _incircle(s, abc, n);
        return call(s, "has", n);
      }
      [A_, B_, C_] = iter(comp(abc, function (x, out) { out.push(at(P, x)); }));
      if ((word === "trongtam")) {
        spot = [div(add(add(at(A_, 0), at(B_, 0)), at(C_, 0)), 3.0), div(add(add(at(A_, 1), at(B_, 1)), at(C_, 1)), 3.0)];
      } else {
        [f, g_] = iter([at(_foot(A_, B_, C_), 0), at(_foot(B_, A_, C_), 0)]);
        spot = ((num(_dist(f, A_)) < num(1e-09)) ? at(P, at(abc, 0)) : _intersect(A_, f, B_, g_));
        if ((spot === null)) {
          spot = ((num(Math.abs(num(add(mul(sub(at(A_, 0), at(B_, 0)), sub(at(C_, 0), at(B_, 0))), mul(sub(at(A_, 1), at(B_, 1)), sub(at(C_, 1), at(B_, 1))))))) < num(1e-09)) ? B_ : C_);
        }
      }
      got = call(s, "add", n, spot);
      if ((!eq(got, n))) {
        return true;
      }
      for (const it1318 of iter(iter(abc).map((v, i) => [i, v])).slice()) {
        [i, v] = iter(it1318);
        [p, q] = iter([at(abc, mod(add(i, 1), 3)), at(abc, mod(add(i, 2), 3))]);
        end = ((word === "trongtam") ? _mid(at(P, p), at(P, q)) : at(_foot(at(P, v), at(P, p), at(P, q)), 0));
        there = or(((l) => l.length ? l[0] : null)(comp(P, function (k, out) { if (!(num(_dist(at(P, k), end)) < num(1e-09))) return; out.push(k); })), () => _helper(s, "t", at(end, 0), at(end, 1)));
        if ((eq(there, v))) {
          continue;
        }
        call(s, "seg", v, there);
        if ((word === "trongtam")) {
          if (!(iter(comp(s.equal, function (grp, out) { iter(grp).forEach(function ([x, y]) { out.push((eq(new PySet([x, y]), new PySet([p, there])))); }); })).some(truthy))) {
            call(s.equal, "append", [[p, there], [there, q]]);
          }
        } else {
          if (!(iter(comp(s.right_angles, function ([_a, m, _b], out) { out.push((eq(m, there))); })).some(truthy))) {
            call(s.right_angles, "append", [v, there, ((num(_dist(end, at(P, q))) > num(1e-06)) ? q : p)]);
          }
        }
        if ((word === "tructam")) {
          _extend(s, p, q, there);
          _extend(s, v, there, n);
        }
      }
      return true;
    }
    function _step_bisout(s, g, tri) {
      let P, v, c, d, n, p, q, dp, dq, way, hit, got, near, far, k, x;
      P = s.points;
      [v, c, d, n] = iter([at(g, 0), call(s, "name", at(g, 1)), call(s, "name", at(g, 2)), at(g, 3)]);
      if (truthy(or(!truthy(tri), () => or((!has(tri, v)), () => or(call(s, "has", n), () => or((!has(P, c)), () => or((!has(P, d)), () => (eq(c, d))))))))) {
        return false;
      }
      [p, q] = iter(comp(tri, function (x, out) { if (!(!eq(x, v))) return; out.push(x); }));
      [dp, dq] = iter([_dist(at(P, v), at(P, p)), _dist(at(P, v), at(P, q))]);
      way = [sub(add(at(at(P, v), 0), div(sub(at(at(P, p), 0), at(at(P, v), 0)), dp)), div(sub(at(at(P, q), 0), at(at(P, v), 0)), dq)), sub(add(at(at(P, v), 1), div(sub(at(at(P, p), 1), at(at(P, v), 1)), dp)), div(sub(at(at(P, q), 1), at(at(P, v), 1)), dq))];
      hit = _intersect(at(P, v), way, at(P, c), at(P, d));
      if (((hit === null) || (num(_dist(hit, at(P, v))) > num(mul(12, pick([dp, dq], null, 1, undefined)))))) {
        return false;
      }
      got = call(s, "add", n, hit);
      call(s, "seg", v, got);
      _extend(s, c, d, got);
      [near, far] = iter(((num(_dist(at(P, p), hit)) < num(_dist(at(P, q), hit))) ? [p, q] : [q, p]));
      k = div(mul(0.45, _dist(at(P, v), at(P, far))), _dist(at(P, v), at(P, far)));
      x = _helper(s, "t", sub(at(at(P, v), 0), mul(k, sub(at(at(P, far), 0), at(at(P, v), 0)))), sub(at(at(P, v), 1), mul(k, sub(at(at(P, far), 1), at(at(P, v), 1)))));
      call(s, "seg", v, x, true);
      _twin_angles(s, near, v, got, x);
      return true;
    }
    function _step_excircle(s, g, tri) {
      let P, v, p, q, a, b, c, k, j, name, r, x, t, e;
      P = s.points;
      if (truthy(or(!truthy(tri), () => or((!has(tri, at(g, 0))), () => and(at(g, 1), () => call(s, "has", at(g, 1))))))) {
        return false;
      }
      v = at(g, 0);
      [p, q] = iter(comp(tri, function (x, out) { if (!(!eq(x, v))) return; out.push(x); }));
      [a, b, c] = iter([_dist(at(P, p), at(P, q)), _dist(at(P, v), at(P, q)), _dist(at(P, v), at(P, p))]);
      k = add(add((-num(a)), b), c);
      j = [div(add(add(mul((-num(a)), at(at(P, v), 0)), mul(b, at(at(P, p), 0))), mul(c, at(at(P, q), 0))), k), div(add(add(mul((-num(a)), at(at(P, v), 1)), mul(b, at(at(P, p), 1))), mul(c, at(at(P, q), 1))), k)];
      name = call(s, "add", or(at(g, 1), () => _free_name(P, ["J", "K", "I"])), j);
      r = _dist(at(_foot(j, at(P, p), at(P, q)), 0), j);
      call(s.circles, "append", new Map([["center", name], ["r", r]]));
      s.ring = [name, r];
      for (const it1372 of iter([p, q]).slice()) {
        x = it1372;
        t = at(_foot(j, at(P, v), at(P, x)), 0);
        e = _helper(s, "t", add(at(t, 0), mul(0.25, sub(at(t, 0), at(at(P, v), 0)))), add(at(t, 1), mul(0.25, sub(at(t, 1), at(at(P, v), 1)))));
        call(s, "seg", x, e, true);
      }
      return true;
    }
    function _outward(s, a, b) {
      let P, d, u, seen, side;
      P = s.points;
      d = _dist(at(P, a), at(P, b));
      u = [div((-num(sub(at(at(P, b), 1), at(at(P, a), 1)))), d), div(sub(at(at(P, b), 0), at(at(P, a), 0)), d)];
      seen = comp(P, function (n, out) { if (!((!has(s.hidden, n)) && (!has([a, b], n)))) return; out.push(at(P, n)); });
      if (truthy(s.polygons)) {
        seen = or(comp(at(s.polygons, 0), function (n, out) { if (!(!has([a, b], n))) return; out.push(at(P, n)); }), () => seen);
      }
      side = iter(comp(seen, function (q, out) { out.push(add(mul(at(u, 0), sub(at(q, 0), at(at(P, a), 0))), mul(at(u, 1), sub(at(q, 1), at(at(P, a), 1))))); })).reduce((s, v) => s + num(v), 0);
      return ((num(side) > num(0)) ? [(-num(at(u, 0))), (-num(at(u, 1)))] : u);
    }
    function _step_square(s, word) {
      let P, n, i, a, b, c, d, u, k, x, y;
      P = s.points;
      n = comp(word, function (x, out) { out.push(call(s, "name", x)); });
      if ((num(iter(new PySet(n)).length) < num(4))) {
        return false;
      }
      for (const it1396 of iter(range(4)).slice()) {
        i = it1396;
        [a, b, c, d] = iter(comp(range(4), function (k, out) { out.push(at(n, mod(add(i, k), 4))); }));
        if (((has(P, a)) && (has(P, b)) && !truthy(call(s, "has", c)) && !truthy(call(s, "has", d)))) {
          [u, k] = iter([_outward(s, a, b), _dist(at(P, a), at(P, b))]);
          call(s, "add", c, [add(at(at(P, b), 0), mul(k, at(u, 0))), add(at(at(P, b), 1), mul(k, at(u, 1)))]);
          call(s, "add", d, [add(at(at(P, a), 0), mul(k, at(u, 0))), add(at(at(P, a), 1), mul(k, at(u, 1)))]);
          for (const it1402 of iter([[b, c], [c, d], [d, a]]).slice()) {
            [x, y] = iter(it1402);
            call(s, "seg", x, y);
          }
          if (Array.isArray(s.right_angles)) s.right_angles.push(...iter([[d, a, b], [a, b, c], [b, c, d], [c, d, a]]));
          else s.right_angles = add(s.right_angles, [[d, a, b], [a, b, c], [b, c, d], [c, d, a]]);
          call(s.equal, "append", [[a, b], [b, c], [c, d], [d, a]]);
          return true;
        }
      }
      return false;
    }
    function _step_apex(s, kind, word) {
      let P, n, new_, c, a, b, u, k, h, m;
      P = s.points;
      n = comp(word, function (x, out) { out.push(call(s, "name", x)); });
      new_ = comp(n, function (x, out) { if (!!truthy(call(s, "has", x))) return; out.push(x); });
      if (((num(iter(new PySet(n)).length) < num(3)) || (iter(new_).length !== 1))) {
        return false;
      }
      c = at(new_, 0);
      [a, b] = iter(comp(n, function (x, out) { if (!(!eq(x, c))) return; out.push(x); }));
      [u, k] = iter([_outward(s, a, b), _dist(at(P, a), at(P, b))]);
      h = mul(k, ((kind === "deu") ? div(math.sqrt(3), 2) : 0.5));
      m = _mid(at(P, a), at(P, b));
      call(s, "add", c, [add(at(m, 0), mul(h, at(u, 0))), add(at(m, 1), mul(h, at(u, 1)))]);
      call(s, "seg", a, c);
      call(s, "seg", b, c);
      call(s.equal, "append", ((kind === "deu") ? [[a, b], [b, c], [a, c]] : [[a, c], [b, c]]));
      if ((kind !== "deu")) {
        call(s.right_angles, "append", [a, c, b]);
      }
      return true;
    }
    function _more_steps(s, kind, g, tri) {
      let end, n, o, ends, k, word;
      if ((kind === "ray")) {
        return _step_ray(s, g);
      }
      if ((kind === "onray")) {
        end = call(s.rays, "get", add(at(g, 0), at(g, 1)));
        [n, o] = iter([at(g, 2), call(s, "name", at(g, 0))]);
        if (truthy(or(!truthy(end), () => or(call(s, "has", n), () => (!eq(sorted(slice(g, 3, 5), null), sorted([n, at(g, 0)], null))))))) {
          return false;
        }
        return _place_from(s, n, o, end, slice(g, 5, 8), false);
      }
      if ((kind === "cutray")) {
        end = call(s.rays, "get", add(at(g, 2), at(g, 3)));
        return and(truthy(end), () => _construct_cut(s, call(s, "name", at(g, 0)), call(s, "name", at(g, 1)), call(s, "name", at(g, 2)), end, at(g, 4)));
      }
      if ((kind === "raymeet")) {
        return _step_ray_meet(s, g);
      }
      if ((kind === "onangle")) {
        return _step_on_angle(s, g);
      }
      if ((kind === "angleon")) {
        return _step_on_angle(s, [at(g, 1), at(g, 2), at(g, 0), at(g, 3), at(g, 4)]);
      }
      if ((kind === "center")) {
        return _step_center(s, g, tri);
      }
      if ((kind === "center2")) {
        return _step_center(s, [at(g, 1), at(g, 0), at(g, 2)], tri);
      }
      if ((kind === "bisout")) {
        return _step_bisout(s, g, tri);
      }
      if ((kind === "excircle")) {
        return _step_excircle(s, g, tri);
      }
      if ((kind === "square")) {
        return _step_square(s, at(g, 0));
      }
      if ((kind === "apex")) {
        return _step_apex(s, re.sub("\\s+", "", at(g, 0)), at(g, 1));
      }
      if ((kind === "oncircle")) {
        return _place_on_circle(s, at(g, 0));
      }
      if ((kind === "outside")) {
        return _outside_point(s, at(g, 0));
      }
      if ((kind === "secant")) {
        return _step_secant(s, at(g, 0), at(g, 1), at(g, 2));
      }
      if ((kind === "touch")) {
        return _step_touch(s, at(g, 0), at(g, 1));
      }
      if ((kind === "tangentxy")) {
        if (!truthy(_step_tangent(s, "tangent", [at(g, 2)]))) {
          return false;
        }
        ends = slice(s.hidden, (-2), null);
        for (const it1474 of iter((truthy(at(g, 1)) ? [0, 1] : [1])).slice()) {
          k = it1474;
          word = (truthy(at(g, 1)) ? at(g, k) : at(g, 0));
          call(s.texts, "append", new Map([["x", at(at(s.points, at(ends, k)), 0)], ["y", at(at(s.points, at(ends, k)), 1)], ["t", word], ["dx", ((num(at(at(s.points, at(ends, k)), 0)) < num(sub(at(at(s.points, call(s, "name", at(g, 2))), 0), 1e-06))) ? (-11.0) : 11.0)], ["dy", 4.0]]));
        }
        return true;
      }
      if ((has(["tangent", "tancut", "tanmeet", "tanray"], kind))) {
        return _step_tangent(s, kind, g);
      }
      return null;
    }
    function _construct(s, kind, g, tri = null) {
      let more, v, n, abc;
      more = _more_steps(s, kind, g, tri);
      if ((more !== null)) {
        return more;
      }
      if ((has(["ext", "on", "on2"], kind))) {
        return _construct_on(s, kind, g);
      }
      if ((kind === "bis")) {
        return _construct_bisector(s, g, tri);
      }
      if ((kind === "cev")) {
        [v, n, abc] = iter([at(g, 1), at(g, 2), comp(slice(g, 3, 6), function (x, out) { out.push(call(s, "name", x)); })]);
        if (truthy(or(call(s, "has", n), () => or((!has(abc, v)), () => or(iter(comp(abc, function (x, out) { out.push((!has(s.points, x))); })).some(truthy), () => (num(iter(new PySet(abc)).length) < num(3))))))) {
          return false;
        }
        _cevian(s, re.sub("\\s+", "", at(g, 0)), v, n, ...iter(comp(abc, function (x, out) { if (!(!eq(x, v))) return; out.push(x); })));
        return true;
      }
      if ((kind === "line")) {
        return _construct_through(s, call(s, "name", at(g, 0)), (re.sub("\\s+", "", at(g, 1)) === "vuonggoc"), ...iter(comp(slice(g, 2, 6), function (x, out) { out.push(call(s, "name", x)); })), at(g, 6));
      }
      if ((kind === "par")) {
        return and((eq(at(g, 1), at(g, 4))), () => _construct_through(s, call(s, "name", at(g, 0)), false, call(s, "name", at(g, 2)), call(s, "name", at(g, 3)), call(s, "name", at(g, 5)), call(s, "name", at(g, 6)), at(g, 1)));
      }
      n = comp(g, function (x, out) { out.push((truthy(x) ? call(s, "name", x) : x)); });
      if ((kind === "mid")) {
        return _construct_mid(s, at(g, 0), at(n, 1), at(n, 2));
      }
      if ((kind === "free")) {
        return _construct_free(s, at(g, 0), at(n, 1), at(n, 2));
      }
      if ((kind === "free2")) {
        return _construct_free(s, at(g, 2), at(n, 0), at(n, 1));
      }
      if ((kind === "perp")) {
        if (truthy(and(call(s, "has", at(g, 1)), () => !truthy(call(s, "has", at(g, 0)))))) {
          return _construct_foot(s, at(n, 1), at(g, 0), at(n, 2), at(n, 3));
        }
        return _construct_foot(s, at(n, 0), at(g, 1), at(n, 2), at(n, 3));
      }
      if ((kind === "drop")) {
        return _construct_foot(s, at(n, 0), at(g, 3), at(n, 1), at(n, 2));
      }
      if ((kind === "tt")) {
        return _construct_perp_bisector(s, at(n, 0), at(n, 1), at(n, 2), at(n, 3), at(g, 4));
      }
      if ((kind === "sym")) {
        return _construct_mirror(s, at(g, 0), at(n, 1), at(n, 2), at(n, 3));
      }
      if ((kind === "cut2")) {
        return _construct_cut(s, at(n, 1), at(n, 2), at(n, 3), at(n, 4), at(g, 0));
      }
      return _construct_cut(s, at(n, 0), at(n, 1), at(n, 2), at(n, 3), at(g, 4));
    }
    _LEN_TEXT = re.compile("\\b([A-Z])([A-Z])\\s*=\\s*(\\d+(?:[.,]\\d+)?)\\s*(cm|dm|mm|km|m)?(?![A-Za-z0-9/*])");
    _ANG_TEXT = re.compile("goc\\s+([A-Z]{3}|[A-Z])\\s*(?:=|bang)\\s*(\\d+(?:[.,]\\d+)?)");
    function _measures(text, s) {
      let raw, P, a, b, v, unit, name, p, at_, q, poly, i, u, w, real;
      raw = _given(text);
      P = s.points;
      for (const it1533 of iter(call(_LEN_TEXT, "findall", raw)).slice()) {
        [a, b, v, unit] = iter(it1533);
        [a, b] = iter([call(s, "name", a), call(s, "name", b)]);
        if (((eq(a, b)) || (!has(P, a)) || (!has(P, b)) || !truthy(_on_edge(s, a, b)))) {
          continue;
        }
        if (iter(comp(s.lengths, function (x, out) { out.push((eq(new PySet([a, b]), new PySet([at(x, 0), at(x, 1)])))); })).some(truthy)) {
          continue;
        }
        call(s.lengths, "append", [a, b, add(call(v, "replace", ".", ","), (truthy(unit) ? add(" ", unit) : ""))]);
      }
      for (const it1540 of iter(call(_ANG_TEXT, "findall", raw)).slice()) {
        [name, v] = iter(it1540);
        if ((iter(name).length === 3)) {
          [p, at_, q] = iter(comp(name, function (x, out) { out.push(call(s, "name", x)); }));
        } else {
          at_ = call(s, "name", name);
          poly = ((l) => l.length ? l[0] : null)(comp(s.polygons, function (x, out) { if (!(has(x, at_))) return; out.push(x); }));
          if (!truthy(poly)) {
            continue;
          }
          i = call(poly, "index", at_);
          [p, q] = iter([at(poly, sub(i, 1)), at(poly, mod(add(i, 1), iter(poly).length))]);
        }
        if (((num(iter(new PySet([p, at_, q])).length) < num(3)) || iter(comp([p, at_, q], function (x, out) { out.push((!has(P, x))); })).some(truthy) || (num(Math.abs(num(sub(_num(v), 90)))) < num(1e-09)))) {
          continue;
        }
        [u, w] = iter([_sub2(at(P, p), at(P, at_)), _sub2(at(P, q), at(P, at_))]);
        real = math.degrees(math.acos(pick([(-1.0), pick([1.0, div(add(mul(at(u, 0), at(w, 0)), mul(at(u, 1), at(w, 1))), mul(math.hypot(...iter(u)), math.hypot(...iter(w))))], null, -1, undefined)], null, 1, undefined)));
        if (((num(Math.abs(num(sub(real, _num(v))))) > num(0.6)) || iter(comp(s.angles, function (x, out) { out.push(and((eq(at(x, "at"), at_)), () => at(x, "text"))); })).some(truthy))) {
          continue;
        }
        call(s.angles, "append", new Map([["at", at_], ["from", p], ["to", q], ["n", 1], ["text", add(call(v, "replace", ".", ","), "\u00b0")]]));
      }
      return null;
    }
    function _sub2(a, b) {
      return [sub(at(a, 0), at(b, 0)), sub(at(a, 1), at(b, 1))];
    }
    _SAME_LEN = re.compile("(?=\\b([A-Z])([A-Z])\\s*=\\s*([A-Z])([A-Z])\\b)");
    function _agrees(text, s) {
      let P, a, b, c, d, x, y, low, high;
      P = s.points;
      function size(pair) {
        let a, b;
        [a, b] = iter([call(s, "name", at(pair, 0)), call(s, "name", at(pair, 1))]);
        return (((has(P, a)) && (has(P, b)) && (!eq(a, b))) ? _dist(at(P, a), at(P, b)) : null);
      }
      for (const it1573 of iter(call(_SAME_LEN, "findall", _given(text))).slice()) {
        [a, b, c, d] = iter(it1573);
        [x, y] = iter([size(add(a, b)), size(add(c, d))]);
        if (((x !== null) && (y !== null) && (num(Math.abs(num(sub(x, y)))) > num(mul(1e-06, pick([x, y], null, 1, undefined)))))) {
          return false;
        }
      }
      for (const it1577 of iter(_compares(text)).slice()) {
        [low, high] = iter(it1577);
        [x, y] = iter([size(low), size(high)]);
        if (((x !== null) && (y !== null) && !((num(x) < num(y))))) {
          return false;
        }
      }
      return true;
    }
    function _extend(s, a, b, n) {
      let P, _f, t;
      P = s.points;
      if ((has([a, b], n))) {
        return null;
      }
      [_f, t] = iter(_foot(at(P, n), at(P, a), at(P, b)));
      if ((num(t) < num((-1e-09)))) {
        call(s, "seg", a, n, true);
      } else {
        if ((num(t) > num(add(1, 1e-09)))) {
          call(s, "seg", b, n, true);
        }
      }
      return null;
    }
    _QUAD = re.compile("(hinh\\s*vuong|hinh\\s*chu\\s*nhat|hinh\\s*binh\\s*hanh|hinh\\s*thoi|hinh\\s*thang|tu\\s*giac)(?:\\s+(?:can|vuong))?\\s+([A-Z])([A-Z])([A-Z])([A-Z])(?![A-Za-z])");
    function impossible(prompt) {
      let figure_more, text, back, raw, m, figure_extra, figure_ring, figure_solid, clash, t, n, name, ang, right, even, total, L, a, b, c, v, p, q, hyp, legs;
      figure_more = M;
      [text, back] = iter(_encode(prompt));
      text = _given(text);
      raw = _fold_keep_case(text);
      function real(n) {
        return call("", "join", comp(n, function (ch, out) { out.push(call(back, "get", ch, ch)); }));
      }
      m = re.search("\\b([A-Z]{2})\\s*=\\s*(-\\s*\\d+(?:[.,]\\d+)?|0(?:[.,]0+)?)(?![\\d.,]*[\\da-zA-Z(])", call(raw, "replace", "\u2212", "-"));
      if (truthy(and(m, () => and(re.search("tam\\s*giac|hinh\\s|duong\\s*tron|doan|canh|day\\b", raw), () => !truthy(re.search("vec\\s*to", raw)))))) {
        return add(add("\u0110\u1ed9 d\u00e0i ", real(call(m, "group", 1))), " ph\u1ea3i l\u1edbn h\u01a1n 0.");
      }
      m = re.search("(?:\\bcanh|ban\\s*kinh|duong\\s*kinh|chieu\\s*(?:dai|rong|cao))\\s*(?:day\\s*)?(?:bang|la|=)?\\s*(?:-\\s*\\d|0(?:[.,]0+)?\\s*(?:cm|dm|mm|m)\\b)", call(raw, "replace", "\u2212", "-"));
      if (truthy(m)) {
        return "S\u1ed1 \u0111o \u0111\u1ed9 d\u00e0i trong \u0111\u1ec1 ph\u1ea3i l\u1edbn h\u01a1n 0.";
      }
      figure_extra = X;
      figure_ring = H;
      figure_solid = K;
      clash = or(_clash(text, raw, real), () => or(call(figure_ring, "clash", raw), () => or(call(figure_solid, "clash", raw), () => call(figure_extra, "clash", raw))));
      if (truthy(clash)) {
        return clash;
      }
      t = call(_TRI, "search", raw);
      if (!truthy(t)) {
        return "";
      }
      n = [call(t, "group", 1), call(t, "group", 2), call(t, "group", 3)];
      name = real(call("", "join", n));
      ang = new Map(comp(call(_angles(text, text, n), "items"), function ([k, v], out) { if (!(has(n, k))) return; out.push([k, v]); }));
      right = re.search("vuong\\s*(?:can\\s*)?tai\\s*([A-Z])\\b", raw);
      if (truthy(and(right, () => (has(n, call(right, "group", 1)))))) {
        if ((call(ang, "get", call(right, "group", 1), 90.0) !== 90.0)) {
          return add(add(add(add(add(add("Tam gi\u00e1c ", name), " vu\u00f4ng t\u1ea1i "), real(call(right, "group", 1))), " th\u00ec g\u00f3c "), real(call(right, "group", 1))), " ph\u1ea3i b\u1eb1ng 90\u00b0, \u0111\u1ec1 l\u1ea1i cho s\u1ed1 kh\u00e1c.");
        }
        put(ang, call(right, "group", 1), 90.0);
      }
      even = re.search("tam\\s*giac\\s+deu\\s+([A-Z]{3})\\b|tam\\s*giac\\s+([A-Z]{3})\\s+(?:la\\s+tam\\s*giac\\s+)?deu\\b", raw);
      if (truthy(and(even, () => and((eq(sorted(or(call(even, "group", 1), () => call(even, "group", 2)), null), sorted(n, null))), () => iter(comp(call(ang, "values"), function (v, out) { out.push((num(Math.abs(num(sub(v, 60.0)))) > num(0.01))); })).some(truthy))))) {
        return add(add("Tam gi\u00e1c \u0111\u1ec1u ", name), " th\u00ec ba g\u00f3c \u0111\u1ec1u b\u1eb1ng 60\u00b0, \u0111\u1ec1 l\u1ea1i cho s\u1ed1 kh\u00e1c.");
      }
      total = iter(comp(ang, function (k, out) { out.push(at(ang, k)); })).reduce((s, v) => s + num(v), 0);
      if ((iter(comp(call(ang, "values"), function (v, out) { out.push(((num(v) >= num(180)) || (num(v) <= num(0)))); })).some(truthy) || ((iter(ang).length === 2) && (num(total) >= num(180))) || ((iter(ang).length === 3) && (num(Math.abs(num(sub(total, 180)))) > num(0.51))))) {
        return add(add("T\u1ed5ng ba g\u00f3c c\u1ee7a tam gi\u00e1c ", name), " ph\u1ea3i b\u1eb1ng 180\u00b0, c\u00e1c g\u00f3c trong \u0111\u1ec1 kh\u00f4ng th\u1ecfa.");
      }
      L = _lengths(text);
      [a, b, c] = iter([call(L, "get", add(at(n, 1), at(n, 2))), call(L, "get", add(at(n, 0), at(n, 2))), call(L, "get", add(at(n, 0), at(n, 1)))]);
      if (truthy(and(a, () => and(b, () => and(c, () => ((num(add(a, b)) <= num(c)) || (num(add(a, c)) <= num(b)) || (num(add(b, c)) <= num(a)))))))) {
        return add(add("Kh\u00f4ng c\u00f3 tam gi\u00e1c ", name), " n\u00e0o c\u00f3 ba c\u1ea1nh nh\u01b0 \u0111\u1ec1: t\u1ed5ng hai c\u1ea1nh ph\u1ea3i l\u1edbn h\u01a1n c\u1ea1nh c\u00f2n l\u1ea1i.");
      }
      if (truthy(and(right, () => (has(n, call(right, "group", 1)))))) {
        v = call(right, "group", 1);
        [p, q] = iter(comp(n, function (k, out) { if (!(!eq(k, v))) return; out.push(k); }));
        [hyp, legs] = iter([call(L, "get", add(p, q)), [call(L, "get", add(v, p)), call(L, "get", add(v, q))]]);
        if (truthy(and(hyp, () => and(at(legs, 0), () => and(at(legs, 1), () => (num(Math.abs(num(sub(add(Math.pow(num(at(legs, 0)), num(2)), Math.pow(num(at(legs, 1)), num(2))), mul(hyp, hyp))))) > num(mul(mul(0.02, hyp), hyp)))))))) {
          return add(add(add(add("Tam gi\u00e1c ", name), " vu\u00f4ng t\u1ea1i "), real(v)), " th\u00ec ba c\u1ea1nh ph\u1ea3i th\u1ecfa \u0111\u1ecbnh l\u00ed Pythagore, s\u1ed1 \u0111o trong \u0111\u1ec1 kh\u00f4ng th\u1ecfa.");
        }
        if (truthy(and(hyp, () => iter(comp(legs, function (x, out) { out.push(and(x, () => (num(x) >= num(hyp)))); })).some(truthy)))) {
          return add(add(add(add(add(add("Tam gi\u00e1c ", name), " vu\u00f4ng t\u1ea1i "), real(v)), " th\u00ec c\u1ea1nh huy\u1ec1n "), real(add(p, q))), " ph\u1ea3i d\u00e0i nh\u1ea5t.");
        }
      }
      return "";
    }
    function _clash(text, raw, real) {
      let L, m, p, q, kind, a, b, c, d, ab, bc, cd, da, diag, got, four, n, half, ring, r, far;
      L = _lengths(text);
      function differ(x, y) {
        return and(x, () => and(y, () => (num(Math.abs(num(sub(x, y)))) > num(mul(1e-06, pick([x, y], null, 1, undefined))))));
      }
      m = re.search("tam\\s*giac\\s+(?:can\\s+)?([A-Z]{3})\\s+(?:vuong\\s+)?can\\s*(?:tai|o)\\s*([A-Z])\\b", raw);
      if (truthy(and(m, () => (has(call(m, "group", 1), call(m, "group", 2)))))) {
        [p, q] = iter(slice(comp(call(m, "group", 1), function (k, out) { if (!(!eq(k, call(m, "group", 2)))) return; out.push(k); }), null, 2));
        if (truthy(differ(call(L, "get", add(call(m, "group", 2), p)), call(L, "get", add(call(m, "group", 2), q))))) {
          return add(add(add(add(add(add("Tam gi\u00e1c c\u00e2n t\u1ea1i ", real(call(m, "group", 2))), " th\u00ec "), real(add(call(m, "group", 2), p))), " = "), real(add(call(m, "group", 2), q))), ", \u0111\u1ec1 l\u1ea1i cho hai s\u1ed1 kh\u00e1c nhau.");
        }
      }
      q = call(_QUAD, "search", raw);
      if (truthy(q)) {
        [kind, a, b, c, d] = iter([re.sub("\\s+", "", call(q, "group", 1)), call(q, "group", 2), call(q, "group", 3), call(q, "group", 4), call(q, "group", 5)]);
        [ab, bc, cd, da] = iter([call(L, "get", add(a, b)), call(L, "get", add(b, c)), call(L, "get", add(c, d)), call(L, "get", add(d, a))]);
        if (truthy(and((has(["hinhthoi", "hinhvuong"], kind)), () => or(differ(ab, bc), () => or(differ(bc, cd), () => or(differ(cd, da), () => or(differ(ab, da), () => differ(ab, cd)))))))) {
          return "H\u00ecnh n\u00e0y c\u00f3 b\u1ed1n c\u1ea1nh b\u1eb1ng nhau, \u0111\u1ec1 l\u1ea1i cho c\u00e1c c\u1ea1nh kh\u00e1c nhau.";
        }
        if (truthy(and((has(["hinhbinhhanh", "hinhchunhat"], kind)), () => or(differ(ab, cd), () => differ(bc, da))))) {
          return "Hai c\u1ea1nh \u0111\u1ed1i c\u1ee7a h\u00ecnh n\u00e0y ph\u1ea3i b\u1eb1ng nhau, \u0111\u1ec1 l\u1ea1i cho kh\u00e1c nhau.";
        }
        diag = or(call(L, "get", add(a, c)), () => call(L, "get", add(b, d)));
        if (truthy(and((kind === "hinhchunhat"), () => and(diag, () => iter(comp([ab, bc, cd, da], function (x, out) { out.push(and(x, () => (num(x) >= num(diag)))); })).some(truthy))))) {
          return "\u0110\u01b0\u1eddng ch\u00e9o h\u00ecnh ch\u1eef nh\u1eadt ph\u1ea3i d\u00e0i h\u01a1n c\u1ea1nh, s\u1ed1 \u0111o trong \u0111\u1ec1 kh\u00f4ng th\u1ecfa.";
        }
        got = _angles(text, text);
        four = comp([a, b, c, d], function (k, out) { if (!(has(got, k))) return; out.push(at(got, k)); });
        if (((kind !== "tugiac") && (num(iter(four).length) < num(4)))) {
          four = [];
        }
        if (truthy(or(((iter(four).length === 4) && (num(Math.abs(num(sub(iter(four).reduce((s, v) => s + num(v), 0), 360)))) > num(0.5))), () => and(four, () => (num(iter(four).reduce((s, v) => s + num(v), 0)) >= num(add(360, 0.5))))))) {
          return "T\u1ed5ng b\u1ed1n g\u00f3c c\u1ee7a t\u1ee9 gi\u00e1c ph\u1ea3i b\u1eb1ng 360\u00b0, c\u00e1c g\u00f3c trong \u0111\u1ec1 kh\u00f4ng th\u1ecfa.";
        }
      }
      for (const it1681 of iter(re.findall("\\b([A-Z])\\s+la\\s+trung\\s*diem\\s+(?:cua\\s+)?(?:doan\\s+(?:thang\\s+)?|canh\\s+)?([A-Z])([A-Z])\\b", raw)).slice()) {
        [n, a, b] = iter(it1681);
        half = or(call(L, "get", add(a, n)), () => call(L, "get", add(b, n)));
        if (truthy(and(half, () => and(call(L, "get", add(a, b)), () => differ(mul(2, half), call(L, "get", add(a, b))))))) {
          return add(add(add(add(add(add(add(real(n), " l\u00e0 trung \u0111i\u1ec3m c\u1ee7a "), real(add(a, b))), " th\u00ec "), real(add(a, n))), " ph\u1ea3i b\u1eb1ng n\u1eeda "), real(add(a, b))), ", s\u1ed1 \u0111o trong \u0111\u1ec1 kh\u00f4ng th\u1ecfa.");
        }
      }
      for (const it1685 of iter(re.findall("\\b([A-Z])\\s+(?:nam\\s+)?giua\\s+(?:hai\\s+diem\\s+)?([A-Z])\\s+va\\s+([A-Z])\\b", raw)).slice()) {
        [n, a, b] = iter(it1685);
        if (truthy(and(call(L, "get", add(a, b)), () => (num(pick([or(call(L, "get", add(a, n)), () => 0.0), or(call(L, "get", add(b, n)), () => 0.0)], null, 1, undefined)) >= num(call(L, "get", add(a, b))))))) {
          return add(add(add(add(add(add(add(add(add(real(n), " n\u1eb1m gi\u1eefa "), real(a)), " v\u00e0 "), real(b)), " th\u00ec "), real(add(a, n))), " ph\u1ea3i ng\u1eafn h\u01a1n "), real(add(a, b))), ".");
        }
      }
      ring = re.search(add("duong\\s*tron\\s*(?:\\(\\s*)?(?:tam\\s*)?([A-Z])\\s*(?:;|,)?\\s*(?:ban\\s*kinh|[Rr]\\s*=)?\\s*(?:bang\\s*)?", _NUM), raw);
      if (truthy(ring)) {
        r = _num(call(ring, "group", 2));
        for (const it1691 of iter(re.findall("\\bday\\s*(?:cung\\s*)?([A-Z])([A-Z])\\b", raw)).slice()) {
          [a, b] = iter(it1691);
          if ((num(or(call(L, "get", add(a, b)), () => 0.0)) > num(add(mul(2, r), 1e-09)))) {
            return add(add(add(add("D\u00e2y ", real(add(a, b))), " kh\u00f4ng th\u1ec3 d\u00e0i h\u01a1n \u0111\u01b0\u1eddng k\u00ednh "), _show_num(mul(2, r))), ".");
          }
        }
        far = re.search(add(add(add("([A-Z])\\s+cach\\s+(?:tam\\s+)?", call(ring, "group", 1)), "\\s+(?:mot\\s+)?(?:khoang\\s+)?(?:bang\\s+|la\\s+)?"), _NUM), raw);
        if (truthy(and(far, () => and((num(_num(call(far, "group", 2))) < num(r)), () => re.search("tiep\\s*tuyen", raw))))) {
          return add(add(add(add("\u0110i\u1ec3m ", real(call(far, "group", 1))), " n\u1eb1m trong \u0111\u01b0\u1eddng tr\u00f2n n\u00ean kh\u00f4ng k\u1ebb \u0111\u01b0\u1ee3c ti\u1ebfp tuy\u1ebfn t\u1eeb "), real(call(far, "group", 1))), ".");
        }
      }
      return "";
    }
    function _show_num(v) {
      let figure_more;
      figure_more = M;
      return call(figure_more, "fmt", v);
    }
    function _amount(raw, word) {
      let m;
      m = re.search(add(add(word, "\\s*(?:la|bang|=)?\\s*"), _NUM), raw);
      return (truthy(m) ? _num(call(m, "group", 1)) : null);
    }
    function _two_diagonals(raw) {
      let m;
      m = re.search(add(add(add("duong\\s*cheo\\s*(?:(?:dai|la|bang|lan\\s*luot|co\\s+do\\s+dai|=)\\s*)*", _NUM), "\\s*(?:cm|dm|mm|m)?\\s*(?:va|voi|,|;)\\s*"), _NUM), raw);
      return (truthy(m) ? [_num(call(m, "group", 1)), _num(call(m, "group", 2))] : null);
    }
    function _one_corner(raw) {
      let m;
      m = re.search(add(add("\\bmot\\s+goc\\s+(?:nhon\\s+|tu\\s+)?(?:bang\\s+)?", _NUM), "\\s*(?:\\u00b0|do\\b)"), raw);
      return (truthy(and(m, () => (num(0) < num(_num(call(m, "group", 1))) && num(_num(call(m, "group", 1))) < num(180)))) ? _num(call(m, "group", 1)) : null);
    }
    function _rect_sizes(raw, w, h) {
      let P, S, known, other, more, less, gap, times, double, y, r;
      if (truthy(and(w, () => h))) {
        return [w, h];
      }
      [P, S] = iter([_amount(raw, "chu\\s*vi"), _amount(raw, "dien\\s*tich")]);
      known = or(w, () => h);
      if (truthy(and(known, () => or(P, () => S)))) {
        other = (truthy(P) ? sub(div(P, 2.0), known) : div(S, known));
        if ((num(other) > num(0))) {
          return (truthy(w) ? [known, other] : [other, known]);
        }
      }
      more = re.search(add("dai\\s+hon\\s+(?:chieu\\s+)?rong\\s*(?:la\\s*)?", _NUM), raw);
      less = re.search(add("rong\\s+(?:kem|ngan hon|it hon)\\s+(?:chieu\\s+)?dai\\s*(?:la\\s*)?", _NUM), raw);
      gap = (truthy(or(more, () => less)) ? _num(call(or(more, () => less), "group", 1)) : 0.0);
      times = re.search(add(add("dai\\s+(?:gap|bang)\\s*", _NUM), "\\s*(?:lan)?\\s*(?:chieu\\s+)?rong"), raw);
      double = (truthy(re.search("dai\\s+gap\\s+doi", raw)) ? 2.0 : (truthy(times) ? _num(call(times, "group", 1)) : 0.0));
      if (truthy(and(P, () => and(gap, () => (num(div(P, 2.0)) > num(gap)))))) {
        return [div(add(div(P, 2.0), gap), 2.0), div(sub(div(P, 2.0), gap), 2.0)];
      }
      if (truthy(and(S, () => gap))) {
        y = div(add((-num(gap)), math.sqrt(add(mul(gap, gap), mul(4, S)))), 2.0);
        return [add(y, gap), y];
      }
      if (truthy(double)) {
        y = (truthy(P) ? div(div(P, 2.0), add(double, 1)) : (truthy(S) ? math.sqrt(div(S, double)) : 3.0));
        return [mul(double, y), y];
      }
      if (truthy(and(P, () => and(S, () => (num(div(mul(P, P), 4.0)) >= num(mul(4, S))))))) {
        r = math.sqrt(sub(div(mul(P, P), 4.0), mul(4, S)));
        return [div(add(div(P, 2.0), r), 2.0), div(sub(div(P, 2.0), r), 2.0)];
      }
      return [w, h];
    }
    function _quad(text, folded) {
      let raw, m, kind, n, L, ang, side_m, s, A_, B_, C_, D_, a, pts, w, h, known_size, diag, known, other, b, d1, d2, two, q, cos_t, sin_t, ang_a, low, tall, big, small, wide, slim, both, over, x1, x2, k, y1, y2, hm, square, even, off, top, P, named, o, diag_words, cut, pair, ends;
      raw = _fold_keep_case(text);
      m = call(_QUAD, "search", raw);
      if (!truthy(m)) {
        return null;
      }
      kind = re.sub("\\s+", "", call(m, "group", 1));
      n = comp(range(2, 6), function (i, out) { out.push(call(m, "group", i)); });
      if (truthy(or((num(iter(new PySet(n)).length) < num(4)), () => or((kind === "tugiac"), () => re.search("lang\\s*tru|hinh\\s*chop|khoi\\s*chop", raw))))) {
        return null;
      }
      L = _lengths(text);
      ang = _angles(text, folded);
      function get(...pairs) {
        return ((l) => l.length ? l[0] : null)(comp(pairs, function (p, out) { if (!truthy(call(L, "get", p))) return; out.push(at(L, p)); }));
      }
      side_m = re.search(add("canh\\s*(?:bang|=|la)?\\s*", _NUM), raw);
      s = new _Scene();
      [A_, B_, C_, D_] = iter(n);
      if ((kind === "hinhvuong")) {
        a = or(get(add(A_, B_), add(B_, C_), add(C_, D_), add(D_, A_)), () => (truthy(side_m) ? _num(call(side_m, "group", 1)) : 4.0));
        if (truthy(and(!truthy(side_m), () => _amount(raw, "chu\\s*vi")))) {
          a = div(_amount(raw, "chu\\s*vi"), 4.0);
        }
        pts = [[0, 0], [a, 0], [a, a], [0, a]];
        if (Array.isArray(s.right_angles)) s.right_angles.push(...iter([[D_, A_, B_], [A_, B_, C_], [B_, C_, D_], [C_, D_, A_]]));
        else s.right_angles = add(s.right_angles, [[D_, A_, B_], [A_, B_, C_], [B_, C_, D_], [C_, D_, A_]]);
        call(s.equal, "append", [[A_, B_], [B_, C_], [C_, D_], [D_, A_]]);
      } else {
        if ((kind === "hinhchunhat")) {
          [w, h] = iter(_rect_sizes(raw, get(add(A_, B_), add(C_, D_)), get(add(B_, C_), add(A_, D_))));
          known_size = and(w, () => h);
          w = or(w, () => 6.0);
          h = or(h, () => div(mul(w, 2), 3.0));
          if ((!truthy(_holds(_compares(text), new Map([[add(A_, B_), w], [add(B_, C_), h], [add(A_, D_), h], [add(C_, D_), w]]))) && !truthy(get(add(B_, C_), add(A_, D_))) && !truthy(known_size))) {
            h = div(mul(w, 3), 2.0);
          }
          diag = get(add(A_, C_), add(B_, D_));
          if (truthy(and(diag, () => and(or(get(add(A_, B_), add(C_, D_)), () => get(add(B_, C_), add(A_, D_))), () => !truthy(and(get(add(A_, B_), add(C_, D_)), () => get(add(B_, C_), add(A_, D_)))))))) {
            known = or(get(add(A_, B_), add(C_, D_)), () => get(add(B_, C_), add(A_, D_)));
            if ((num(diag) <= num(known))) {
              return null;
            }
            other = math.sqrt(sub(mul(diag, diag), mul(known, known)));
            [w, h] = iter((truthy(get(add(A_, B_), add(C_, D_))) ? [known, other] : [other, known]));
          }
          pts = [[0, 0], [w, 0], [w, h], [0, h]];
          if (Array.isArray(s.right_angles)) s.right_angles.push(...iter([[D_, A_, B_], [A_, B_, C_], [B_, C_, D_], [C_, D_, A_]]));
          else s.right_angles = add(s.right_angles, [[D_, A_, B_], [A_, B_, C_], [B_, C_, D_], [C_, D_, A_]]);
        } else {
          if ((has(["hinhbinhhanh", "hinhthoi"], kind))) {
            a = or(get(add(A_, B_), add(C_, D_)), () => 6.0);
            b = or(get(add(B_, C_), add(A_, D_)), () => ((kind === "hinhthoi") ? a : div(mul(a, 2), 3.0)));
            if ((kind === "hinhthoi")) {
              b = a;
              [d1, d2] = iter([get(add(A_, C_)), get(add(B_, D_))]);
              two = _two_diagonals(raw);
              if (truthy(and(two, () => and(!truthy(d1), () => !truthy(d2))))) {
                [d1, d2] = iter([pick([at(two, 0), at(two, 1)], null, 1, undefined), pick([at(two, 0), at(two, 1)], null, -1, undefined)]);
              }
              if (truthy(and(!truthy(and(d1, () => d2)), () => and(side_m, () => !truthy(get(add(A_, B_), add(C_, D_))))))) {
                const same1801 = _num(call(side_m, "group", 1));
                a = same1801;
                b = same1801;
              }
              if (truthy(and(d1, () => d2))) {
                const same1803 = math.hypot(div(d1, 2), div(d2, 2));
                a = same1803;
                b = same1803;
                q = add(mul(d1, d1), mul(d2, d2));
                [cos_t, sin_t] = iter([div(sub(mul(d1, d1), mul(d2, d2)), q), div(mul(mul(2, d1), d2), q)]);
              } else {
                ang_a = or(call(ang, "get", A_), () => or(_one_corner(raw), () => 60.0));
                [cos_t, sin_t] = iter([math.cos(math.radians(ang_a)), math.sin(math.radians(ang_a))]);
              }
            } else {
              ang_a = or(call(ang, "get", A_), () => or(_one_corner(raw), () => 60.0));
              [cos_t, sin_t] = iter([math.cos(math.radians(ang_a)), math.sin(math.radians(ang_a))]);
              low = _amount(raw, "(?:canh\\s+)?day");
              if (truthy(and(low, () => !truthy(get(add(A_, B_), add(C_, D_)))))) {
                [a, b] = iter([low, (truthy(get(add(B_, C_), add(A_, D_))) ? b : div(mul(low, 2), 3.0))]);
              }
              tall = _amount(raw, "(?:chieu|duong)\\s*cao");
              tall = or(tall, () => div(or(_amount(raw, "dien\\s*tich"), () => 0.0), a));
              if (truthy(and(tall, () => and(low, () => !truthy(get(add(B_, C_), add(A_, D_))))))) {
                b = div(tall, sin_t);
              }
            }
            pts = [[0, 0], [a, 0], [add(a, mul(b, cos_t)), mul(b, sin_t)], [mul(b, cos_t), mul(b, sin_t)]];
            if ((kind !== "hinhthoi")) {
              if (Array.isArray(s.parallel)) s.parallel.push(...iter([[[A_, B_], [D_, C_]], [[A_, D_], [B_, C_]]]));
              else s.parallel = add(s.parallel, [[[A_, B_], [D_, C_]], [[A_, D_], [B_, C_]]]);
            }
            if ((kind === "hinhthoi")) {
              call(s.equal, "append", [[A_, B_], [B_, C_], [C_, D_], [D_, A_]]);
            }
          } else {
            [big, small] = iter([get(add(A_, B_)), get(add(C_, D_))]);
            [wide, slim] = iter([_amount(raw, "day\\s*lon(?:\\s+[A-Z]{2})?"), _amount(raw, "day\\s*(?:be|nho)(?:\\s+[A-Z]{2})?")]);
            both = re.search(add(add(add("\\b(?:hai\\s+)?(?:canh\\s+)?day\\s*(?:lan\\s*luot\\s+)?(?:la|bang|dai)?\\s*", _NUM), "\\s*(?:cm|dm|mm|m)?\\s*(?:va|,)\\s*"), _NUM), raw);
            if (truthy(and(both, () => and(!truthy(wide), () => !truthy(slim))))) {
              [wide, slim] = iter([pick([_num(call(both, "group", 1)), _num(call(both, "group", 2))], null, 1, undefined), pick([_num(call(both, "group", 1)), _num(call(both, "group", 2))], null, -1, undefined)]);
            }
            over = re.search(add(add(add(add(add(add(add(add(add(add(add(add(add(add(add(add(add(add("day\\s*(?:be|nho)\\s+(?:la\\s+)?(?:", A_), B_), "|"), B_), A_), ")\\b|day\\s*lon\\s+(?:la\\s+)?(?:"), C_), D_), "|"), D_), C_), ")\\b|"), A_), B_), "\\s+la\\s+day\\s*(?:be|nho)|"), C_), D_), "\\s+la\\s+day\\s*lon"), raw);
            if (truthy(and(!truthy(big), () => and(!truthy(small), () => or(wide, () => slim))))) {
              wide = or(wide, () => mul(slim, 2.0));
              slim = or(slim, () => div(wide, 2.0));
              [big, small] = iter((truthy(over) ? [slim, wide] : [wide, slim]));
            } else {
              if (truthy(and(over, () => and(!truthy(big), () => !truthy(small))))) {
                [big, small] = iter([3.0, 6.0]);
              } else {
                if (truthy(and(over, () => !truthy(small)))) {
                  small = mul(2.0, big);
                }
              }
            }
            for (const it1843 of iter(re.findall(_EQ, _given(text))).slice()) {
              [x1, x2, k, y1, y2] = iter(it1843);
              if (truthy(and(k, () => and(y1, () => and((eq(new PySet([x1, x2]), new PySet([C_, D_]))), () => (eq(new PySet([y1, y2]), new PySet([A_, B_])))))))) {
                big = or(big, () => (truthy(small) ? div(small, _ratio(k)) : div(6.0, pick([1.0, _ratio(k)], null, 1, undefined))));
                small = or(small, () => mul(big, _ratio(k)));
              } else {
                if (truthy(and(k, () => and(y1, () => and((eq(new PySet([x1, x2]), new PySet([A_, B_]))), () => (eq(new PySet([y1, y2]), new PySet([C_, D_])))))))) {
                  small = or(small, () => (truthy(big) ? div(big, _ratio(k)) : div(6.0, pick([1.0, _ratio(k)], null, 1, undefined))));
                  big = or(big, () => mul(small, _ratio(k)));
                }
              }
            }
            if ((!truthy(big) && !truthy(small) && iter(comp(_compares(text), function ([low, high], out) { out.push(((eq(new PySet([low, high]), new PySet([add(A_, B_), add(C_, D_)]))) && (eq(low, add(A_, B_))))); })).some(truthy))) {
              [big, small] = iter([3.0, 6.0]);
            }
            big = or(big, () => (truthy(and(small, () => re.search(add(add("day\\s*lon\\s+", C_), D_), raw))) ? div(small, 2.0) : (truthy(small) ? mul(small, 2.0) : 6.0)));
            small = or(small, () => div(big, 2.0));
            h = (truthy(re.search("vuong\\s*tai\\s*[AD]\\b.*\\b[AD]\\b|vuong\\s*tai\\s*A\\s*va\\s*D", raw)) ? get(add(A_, D_), add(B_, C_)) : null);
            hm = re.search(add("(?:duong\\s*cao|chieu\\s*cao|,\\s*cao|\\bco\\s+cao)\\s*(?:bang|=|la)?\\s*", _NUM), raw);
            h = or(h, () => or(get("AH", "DH", "CK", "BK"), () => or((truthy(hm) ? _num(call(hm, "group", 1)) : null), () => or(div(mul(or(_amount(raw, "dien\\s*tich"), () => 0.0), 2.0), add(big, small)), () => div(pick([big, small], null, 1, undefined), 2.0)))));
            square = and(re.search("vuong\\s*tai|thang\\s+vuong\\b", raw), () => !truthy(re.search("khong\\s+(?:phai|la)\\b[^.;]{0,30}vuong", raw)));
            even = and(re.search("\\bcan\\b", raw), () => !truthy(re.search("khong\\s+(?:phai|la)\\b[^.;]{0,30}\\bcan\\b", raw)));
            if (truthy(square)) {
              pts = [[0, 0], [big, 0], [small, h], [0, h]];
              if (Array.isArray(s.right_angles)) s.right_angles.push(...iter([[D_, A_, B_], [C_, D_, A_]]));
              else s.right_angles = add(s.right_angles, [[D_, A_, B_], [C_, D_, A_]]);
            } else {
              if (truthy(even)) {
                off = div(sub(big, small), 2.0);
                pts = [[0, 0], [big, 0], [sub(big, off), h], [off, h]];
                call(s.equal, "append", [[A_, D_], [B_, C_]]);
              } else {
                top = (((num(Math.abs(num(sub(mul(big, 0.5), small)))) > num(1e-09)) || !truthy(re.search("\\bcan\\b", raw))) ? 0.75 : 0.62);
                pts = [[0, 0], [big, 0], [mul(big, top), h], [sub(mul(big, top), small), h]];
              }
            }
            if (truthy(and((num(small) > num(add(big, 1e-09))), () => square))) {
              pts = [[0, h], [big, h], [small, 0], [0, 0]];
            } else {
              if ((num(small) > num(add(big, 1e-09)))) {
                off = (truthy(even) ? div(sub(small, big), 2.0) : mul(0.3, sub(small, big)));
                pts = [[off, h], [add(off, big), h], [small, 0], [0, 0]];
              }
            }
            call(s.parallel, "append", [[A_, B_], [D_, C_]]);
          }
        }
      }
      s.points = new Map((zip(n, comp(pts, function ([x, y], out) { out.push([pyfloat(x), pyfloat(y)]); }))) instanceof Map ? (zip(n, comp(pts, function ([x, y], out) { out.push([pyfloat(x), pyfloat(y)]); }))).entries() : (zip(n, comp(pts, function ([x, y], out) { out.push([pyfloat(x), pyfloat(y)]); }))));
      call(s.polygons, "append", iter(n).slice());
      P = s.points;
      if (truthy(and((kind === "hinhvuong"), () => re.search("(?:hinh|duong)\\s*tron\\s+(?:noi\\s*tiep|tiep\\s*xuc)|noi\\s*tiep\\s+(?:trong\\s+)?hinh\\s*vuong", raw)))) {
        named = re.search("tron\\s*(?:\\(\\s*|tam\\s+)([A-Z])\\b", raw);
        o = (truthy(and(named, () => (!has(P, call(named, "group", 1))))) ? call(named, "group", 1) : _helper(s, "t", div(a, 2.0), div(a, 2.0)));
        put(P, o, [div(a, 2.0), div(a, 2.0)]);
        call(s.circles, "append", new Map([["center", o], ["r", div(a, 2.0)]]));
      }
      diag_words = re.search("duong\\s*cheo", raw);
      if (truthy(diag_words)) {
        for (const it1886 of iter(re.findall("\\b([A-Z])([A-Z])\\b", slice(raw, call(diag_words, "start"), null))).slice()) {
          [a, b] = iter(it1886);
          if ((has([new PySet([A_, C_]), new PySet([B_, D_])], new PySet([a, b])))) {
            call(s, "seg", a, b);
          }
        }
        if (!(iter(comp(s.segments, function (sg, out) { out.push((has([new PySet([A_, C_]), new PySet([B_, D_])], new PySet([at(sg, 0), at(sg, 1)])))); })).some(truthy))) {
          call(s, "seg", A_, C_);
          if (truthy(re.search("hai\\s*duong\\s*cheo|cac\\s*duong\\s*cheo", raw))) {
            call(s, "seg", B_, D_);
          }
        }
      }
      cut = re.search("cat\\s*nhau\\s*tai\\s*([A-Z])\\b", raw);
      if (truthy(and(cut, () => (!has(P, call(cut, "group", 1)))))) {
        o = _intersect(at(P, A_), at(P, C_), at(P, B_), at(P, D_));
        pair = re.search("\\b([A-Z])([A-Z])\\s*(?:,|va)\\s*(?:canh\\s*(?:ben\\s*)?)?([A-Z])([A-Z])[^.;A-Z]{0,24}cat\\s*nhau\\s*tai", raw);
        ends = (truthy(pair) ? [sorted([call(pair, "group", 1), call(pair, "group", 2)], null), sorted([call(pair, "group", 3), call(pair, "group", 4)], null)] : []);
        if (truthy(and(ends, () => (((has(ends, sorted([A_, D_], null))) && (has(ends, sorted([B_, C_], null)))) || ((has(ends, sorted([A_, B_], null))) && (has(ends, sorted([C_, D_], null)))))))) {
          o = null;
          _construct_cut(s, at(at(ends, 0), 0), at(at(ends, 0), 1), at(at(ends, 1), 0), at(at(ends, 1), 1), call(cut, "group", 1));
        }
        if (truthy(o)) {
          put(P, call(cut, "group", 1), o);
          call(s, "seg", A_, C_);
          call(s, "seg", B_, D_);
        }
      }
      _constructions(text, s);
      _measures(text, s);
      return (truthy(_agrees(text, s)) ? call(s, "out") : null);
    }
    _ARC_IS = "\\b([A-Z])\\s+(?:nam\\s+)?(?:thuoc|tren)\\s+cung\\s+(lon|nho)\\s+([A-Z])([A-Z])\\b";
    _ARC_TAKE = "\\btren\\s+cung\\s+(lon|nho)\\s+([A-Z])([A-Z])\\s*,?\\s*(?:lay|chon|co)\\s+(?:mot\\s+)?(?:diem\\s+)?([A-Z])\\b";
    function _on_arcs(s, raw) {
      let jobs, n, size, a, b, ta, tb, gap;
      jobs = add(comp(re.findall(_ARC_IS, raw), function (g, out) { out.push([at(g, 0), at(g, 1), at(g, 2), at(g, 3)]); }), comp(re.findall(_ARC_TAKE, raw), function (g, out) { out.push([at(g, 3), at(g, 0), at(g, 1), at(g, 2)]); }));
      for (const it1919 of iter(jobs).slice()) {
        [n, size, a, b] = iter(it1919);
        if (truthy(or(call(s, "has", n), () => or((!has(s.points, a)), () => (!has(s.points, b)))))) {
          continue;
        }
        [ta, tb] = iter([_on_ring(s, a), _on_ring(s, b)]);
        if (((ta === null) || (tb === null))) {
          continue;
        }
        gap = sub(mod(add(sub(tb, ta), 540.0), 360.0), 180.0);
        call(s, "add", n, _ring_point(s, ((size === "nho") ? add(ta, mul(0.42, gap)) : sub(ta, mul(mul(0.45, sub(360.0, Math.abs(num(gap)))), ((num(gap) >= num(0)) ? 1 : (-1)))))));
      }
      return null;
    }
    function _circle(text, folded) {
      let raw, m, m2, center, r, unit, rt, L, s, P, dk, ends, mid_angle, v, n, t, cross, h_, near, x, y, a, b, ln, h, tt, mname, dist, base, name, radius;
      raw = _fold_keep_case(text);
      m = re.search(add("duong\\s*tron\\s*(?:\\(\\s*)?(?:tam\\s*)?([A-Z])\\s*(?:;|,)?\\s*(?:ban\\s*kinh|R\\s*=|r\\s*=)?\\s*(?:bang\\s*)?", _NUM), raw);
      if (!truthy(m)) {
        m2 = re.search("duong\\s*tron\\s*(?:\\(\\s*)?(?:tam\\s*)?([A-Z])\\b", raw);
        if (!truthy(m2)) {
          return null;
        }
        [center, r] = iter([call(m2, "group", 1), 3.0]);
      } else {
        [center, r] = iter([call(m, "group", 1), _num(call(m, "group", 2))]);
      }
      if ((!truthy(r) || (num(r) <= num(0)))) {
        return null;
      }
      unit = re.search(add(add("(?:ban\\s*kinh|[;,]|[Rr]\\s*=)\\s*(?:bang\\s*)?", _NUM), "\\s*(cm|dm|mm|m)\\b"), raw);
      rt = (truthy(m) ? add(call(call(m, "group", 2), "replace", ".", ","), (truthy(unit) ? add(" ", call(unit, "group", 2)) : "")) : "");
      L = _lengths(text);
      s = new _Scene();
      P = s.points;
      put(P, center, [0.0, 0.0]);
      s.ring = [center, r];
      s.half = truthy(re.search("nua\\s+duong\\s*tron", raw));
      if (truthy(s.half)) {
        call(s.curves, "append", comp(range(61), function (i, out) { out.push([mul(r, math.cos(div(mul(math.pi, i), 60.0))), mul(r, math.sin(div(mul(math.pi, i), 60.0)))]); }));
      } else {
        call(s.circles, "append", new Map([["center", center], ["r", r]]));
      }
      dk = re.search("duong\\s*kinh\\s+([A-Z])([A-Z])\\b", raw);
      if (truthy(dk)) {
        { const tmp1956 = iter([[(-num(r)), 0.0], [r, 0.0]]);
          put(P, call(dk, "group", 1), tmp1956[0]);
          put(P, call(dk, "group", 2), tmp1956[1]);
        }
        call(s, "seg", call(dk, "group", 1), call(dk, "group", 2));
      }
      if (truthy(and(s.half, () => !truthy(dk)))) {
        ends = [_helper(s, "t", (-num(r)), 0.0), _helper(s, "t", r, 0.0)];
        call(s, "seg", at(ends, 0), at(ends, 1));
      }
      mid_angle = re.search(add(add(add(add("goc\\s+(?:o\\s+tam\\s+)?([A-Z])", center), "([A-Z])\\b(?:\\s*(?:=|bang|co so do(?: la| bang)?)\\s*"), _NUM), ")?"), raw);
      if (truthy(and(mid_angle, () => and(!truthy(call(s, "has", call(mid_angle, "group", 1))), () => and(!truthy(call(s, "has", call(mid_angle, "group", 2))), () => (!eq(call(mid_angle, "group", 1), call(mid_angle, "group", 2)))))))) {
        v = (truthy(call(mid_angle, "group", 3)) ? _num(call(mid_angle, "group", 3)) : 80.0);
        if (!((num(0) < num(v) && num(v) <= num(180)))) {
          return null;
        }
        for (const it1966 of iter([[call(mid_angle, "group", 1), add(90, div(v, 2))], [call(mid_angle, "group", 2), sub(90, div(v, 2))]]).slice()) {
          [n, t] = iter(it1966);
          call(s, "add", n, _ring_point(s, t));
          call(s, "seg", center, n);
        }
        if ((v !== 90)) {
          call(s.angles, "append", new Map([["at", center], ["from", call(mid_angle, "group", 1)], ["to", call(mid_angle, "group", 2)], ["n", 1], ["text", (truthy(call(mid_angle, "group", 3)) ? add(call(call(mid_angle, "group", 3), "replace", ".", ","), "\u00b0") : "")]]));
        } else {
          call(s.right_angles, "append", [call(mid_angle, "group", 1), center, call(mid_angle, "group", 2)]);
        }
      }
      cross = re.search("\\bday\\s*(?:cung\\s*)?([A-Z])([A-Z])\\s+vuong\\s*goc\\s+(?:voi\\s+)?(?:duong\\s*kinh\\s+)?([A-Z])([A-Z])\\s*(?:tai\\s+([A-Z])\\b)?", raw);
      if (truthy(and(cross, () => and(dk, () => and((eq(new PySet([call(cross, "group", 3), call(cross, "group", 4)]), new PySet([call(dk, "group", 1), call(dk, "group", 2)]))), () => and((!has(P, call(cross, "group", 1))), () => (!has(P, call(cross, "group", 2))))))))) {
        h_ = or(call(cross, "group", 5), () => "H");
        near = re.search(add(add(add(add("\\b", h_), "\\s+(?:nam\\s+)?(?:giua\\s+|thuoc\\s+(?:doan\\s+)?|tren\\s+(?:doan\\s+)?)(?:hai\\s+diem\\s+)?"), center), "\\s*(?:va\\s+)?([A-Z])\\b"), raw);
        x = mul((truthy(and(near, () => (eq(call(near, "group", 1), call(dk, "group", 2))))) ? 0.45 : (-0.45)), r);
        y = math.sqrt(sub(mul(r, r), mul(x, x)));
        { const tmp1980 = iter([[x, 0.0], [x, y], [x, (-num(y))]]);
          put(P, h_, tmp1980[0]);
          put(P, call(cross, "group", 1), tmp1980[1]);
          put(P, call(cross, "group", 2), tmp1980[2]);
        }
        call(s, "seg", call(cross, "group", 1), call(cross, "group", 2));
        call(s.right_angles, "append", [call(cross, "group", 1), h_, call(dk, "group", 2)]);
      }
      _on_arcs(s, raw);
      for (const it1984 of iter(re.findall("day\\s*(?:cung\\s*)?([A-Z])([A-Z])\\b", raw)).slice()) {
        [a, b] = iter(it1984);
        if (((has(P, a)) || (has(P, b)))) {
          continue;
        }
        ln = or(call(L, "get", add(a, b)), () => mul(r, 1.2));
        if ((num(ln) >= num(mul(2, r)))) {
          return null;
        }
        h = math.sqrt(sub(mul(r, r), Math.pow(num(div(ln, 2)), num(2))));
        { const tmp1991 = iter([[div((-num(ln)), 2), (-num(h))], [div(ln, 2), (-num(h))]]);
          put(P, a, tmp1991[0]);
          put(P, b, tmp1991[1]);
        }
        call(s, "seg", a, b);
        if (truthy(and(re.search(add(add("khoang\\s*cach|\\bOH\\b|ke\\s+", center), "H"), raw), () => (!has(P, "H"))))) {
          put(P, "H", [0.0, (-num(h))]);
          call(s, "seg", center, "H");
          call(s.right_angles, "append", [center, "H", b]);
        }
      }
      tt = re.search("tiep\\s*tuyen\\s+([A-Z])([A-Z])\\s*(?:,|va)\\s*([A-Z])([A-Z])", raw);
      if (truthy(and(tt, () => and((eq(call(tt, "group", 1), call(tt, "group", 3))), () => (!has(P, call(tt, "group", 1))))))) {
        [mname, a, b] = iter([call(tt, "group", 1), call(tt, "group", 2), call(tt, "group", 4)]);
        dist = or(call(L, "get", add(center, mname)), () => or(call(L, "get", add(mname, center)), () => mul(2.0, r)));
        if ((num(dist) <= num(r))) {
          return null;
        }
        put(P, mname, [0.0, (-num(dist))]);
        t = math.acos(div(r, dist));
        base = div((-num(math.pi)), 2);
        put(P, a, [mul(r, math.cos(sub(base, t))), mul(r, math.sin(sub(base, t)))]);
        put(P, b, [mul(r, math.cos(add(base, t))), mul(r, math.sin(add(base, t)))]);
        call(s, "seg", mname, a);
        call(s, "seg", mname, b);
        call(s, "seg", center, a);
        call(s, "seg", center, b);
        if (Array.isArray(s.right_angles)) s.right_angles.push(...iter([[center, a, mname], [center, b, mname]]));
        else s.right_angles = add(s.right_angles, [[center, a, mname], [center, b, mname]]);
      }
      for (const it2013 of iter(re.findall("ban\\s*kinh\\s+([A-Z])([A-Z])\\b", raw)).slice()) {
        [a, b] = iter(it2013);
        if (((eq(a, center)) && (!has(P, b)))) {
          put(P, b, [mul(r, math.cos(math.radians(40))), mul(r, math.sin(math.radians(40)))]);
          call(s, "seg", a, b);
        }
      }
      s.straight = truthy(re.search(add(add("cat\\s*tuyen\\s+[A-Z]{3}\\s+(?:di\\s+)?qua\\s+(?:tam\\b|", center), "\\b)"), raw));
      _constructions(text, s);
      if (((iter(P).length === 1) && !truthy(s.segments))) {
        name = ((!has(P, "A")) ? "A" : "M");
        put(P, name, [r, 0.0]);
        call(s, "seg", center, name);
      }
      if (truthy(and(rt, () => !truthy(s.lengths)))) {
        radius = ((l) => l.length ? l[0] : null)(comp(s.segments, function (x, out) { if (!((has(slice(x, null, 2), center)) && (_on_ring(s, ((eq(at(x, 0), center)) ? at(x, 1) : at(x, 0))) !== null))) return; out.push(x); }));
        if (truthy(radius)) {
          call(s.lengths, "append", [at(radius, 0), at(radius, 1), rt]);
        }
      }
      _measures(text, s);
      return (truthy(_agrees(text, s)) ? call(s, "out") : null);
    }
    function _encode(text) {
      let figure_more, t, marked, names, m, used, spare, back;
      figure_more = M;
      t = re.sub("[\\u2019\\u02b9\\u2032]", "'", call(figure_more, "name_it", call(figure_more, "spell", call(figure_more, "latex", text))));
      t = re.sub("[\\u2080-\\u2089]", function (m) { return str(sub(call(m, "group", 0).charCodeAt(0), 8320)); }, t);
      t = re.sub("([A-Z])\\s*_\\s*\\{?\\s*(\\d)\\s*\\}?", "\\1\\2", t);
      marked = "(?<![a-z])([A-Z])('|[0-9](?![0-9/]|[.,][0-9]))";
      names = [];
      for (const it2041 of iter(re.finditer(marked, t)).slice()) {
        m = it2041;
        if ((!has(names, call(m, "group", 0)))) {
          call(names, "append", call(m, "group", 0));
        }
      }
      if (!truthy(names)) {
        return [t, new Map([])];
      }
      used = new PySet(re.findall("[A-Z]", t));
      spare = comp("ZYXWVUTRQPNMLKJIHGFESDCBAO", function (c, out) { if (!(!has(used, c))) return; out.push(c); });
      if ((num(iter(spare).length) < num(iter(names).length))) {
        return [t, new Map([])];
      }
      back = new Map((zip(names, spare)) instanceof Map ? (zip(names, spare)).entries() : (zip(names, spare)));
      t = re.sub(marked, function (m) { return at(back, call(m, "group", 0)); }, t);
      return [t, new Map(comp(call(back, "items"), function ([k, v], out) { out.push([v, k]); }))];
    }
    function _decode(scene, names) {
      let out_;
      if (!truthy(names)) {
        return scene;
      }
      function fix(v) {
        if (isinstance(v, ["str"])) {
          return call(names, "get", v, v);
        }
        if (isinstance(v, ["dict"])) {
          return new Map(comp(call(v, "items"), function ([k, x], out) { out.push([fix(k), fix(x)]); }));
        }
        if (isinstance(v, ["list", "tuple"])) {
          return comp(v, function (x, out) { out.push(fix(x)); });
        }
        return v;
      }
      out_ = new Map(comp(call(scene, "items"), function ([k, v], out) { if (!(!has(["labels", "note"], k))) return; out.push([k, fix(v)]); }));
      put(out_, "labels", comp(at(scene, "labels"), function (x, out) { out.push(new Map([["at", fix(at(x, "at"))], ["text", call(" \u2261 ", "join", comp(call(at(x, "text"), "split", " \u2261 "), function (k, out) { out.push(call(names, "get", k, k)); }))]])); }));
      if (truthy(call(scene, "get", "note"))) {
        put(out_, "note", re.sub("\\b[A-Z]\\b", function (m) { return call(names, "get", call(m, "group", 0), call(m, "group", 0)); }, at(scene, "note")));
      }
      return out_;
    }
    _IMAGE = "(ph\\u00e9p\\s+t\\u1ecbnh\\s+ti\\u1ebfn\\s+(?:theo\\s+)?(?:vect\\u01a1|v\\u00e9c\\s*t\\u01a1)\\s+([A-Z]'?)([A-Z]'?)|ph\\u00e9p\\s+\\u0111\\u1ed1i\\s+x\\u1ee9ng\\s+(?:qua\\s+)?(?:tr\\u1ee5c|\\u0111\\u01b0\\u1eddng\\s+th\\u1eb3ng)\\s+([A-Z])([A-Z])|ph\\u00e9p\\s+\\u0111\\u1ed1i\\s+x\\u1ee9ng\\s+(?:qua\\s+)?(?:t\\u00e2m|\\u0111i\\u1ec3m)\\s+([A-Z])|ph\\u00e9p\\s+quay\\s+t\\u00e2m\\s+([A-Z])\\s*,?\\s*(?:v\\u00e0\\s+)?g\\u00f3c\\s+(?:quay\\s+)?(-?\\d+)\\s*(?:\\u00b0|\\u0111\\u1ed9))";
    function _transform(prompt) {
      let t, m, base, P, g, names, need, xs, ys, to, n, q, same, edges, poly, i, a, b;
      t = str(or(prompt, () => ""));
      m = re.search(_IMAGE, t);
      if (truthy(or(!truthy(m), () => re.search("v\\u1ecb\\s+t\\u1ef1|d\\u1eddi\\s+h\\u00ecnh", t)))) {
        return null;
      }
      base = build(add(add(re.sub("\\s*(?:qua|b\\u1edfi)?\\s*$", "", slice(t, null, call(m, "start"))), " "), re.sub("^[^.;,]*", "", slice(t, call(m, "end"), null))));
      if (truthy(or(!truthy(base), () => or(at(base, "curves"), () => or(at(base, "circles"), () => call(base, "get", "solid")))))) {
        return null;
      }
      P = at(base, "points");
      g = comp(range(2, 9), function (i, out) { out.push(call(m, "group", i)); });
      names = comp(P, function (n, out) { if (!(!has(call(base, "get", "hidden", []), n))) return; out.push(n); });
      need = comp(slice(g, null, 6), function (n, out) { if (!truthy(n)) return; out.push(n); });
      if ((iter(comp(names, function (n, out) { out.push(call(n, "endswith", "'")); })).some(truthy) || (num(iter(names).length) > num(6)))) {
        return null;
      }
      if (iter(comp(need, function (n, out) { out.push((!has(P, n))); })).some(truthy)) {
        if ((iter(need).length !== 1)) {
          return null;
        }
        [xs, ys] = iter([comp(names, function (n, out) { out.push(at(at(P, n), 0)); }), comp(names, function (n, out) { out.push(at(at(P, n), 1)); })]);
        put(P, at(need, 0), [add(pick(xs, null, 1, undefined), mul(0.35, sub(pick(xs, null, 1, undefined), pick(xs, null, -1, undefined)))), add(pick(ys, null, -1, undefined), mul(0.3, sub(pick(ys, null, 1, undefined), pick(ys, null, -1, undefined))))]);
        call(at(base, "labels"), "append", new Map([["at", at(need, 0)], ["text", at(need, 0)]]));
      }
      function move(q) {
        let a, b, dx, dy, k, o, w, c, s;
        if (truthy(at(g, 0))) {
          [a, b] = iter([at(P, at(g, 0)), at(P, at(g, 1))]);
          return [sub(add(at(q, 0), at(b, 0)), at(a, 0)), sub(add(at(q, 1), at(b, 1)), at(a, 1))];
        }
        if (truthy(at(g, 2))) {
          [a, b] = iter([at(P, at(g, 2)), at(P, at(g, 3))]);
          [dx, dy] = iter([sub(at(b, 0), at(a, 0)), sub(at(b, 1), at(a, 1))]);
          k = div(add(mul(sub(at(q, 0), at(a, 0)), dx), mul(sub(at(q, 1), at(a, 1)), dy)), add(mul(dx, dx), mul(dy, dy)));
          return [sub(mul(2, add(at(a, 0), mul(k, dx))), at(q, 0)), sub(mul(2, add(at(a, 1), mul(k, dy))), at(q, 1))];
        }
        o = at(P, or(at(g, 4), () => at(g, 5)));
        if (truthy(at(g, 4))) {
          return [sub(mul(2, at(o, 0)), at(q, 0)), sub(mul(2, at(o, 1)), at(q, 1))];
        }
        w = math.radians(pyfloat(at(g, 6)));
        [c, s] = iter([math.cos(w), math.sin(w)]);
        return [sub(add(at(o, 0), mul(sub(at(q, 0), at(o, 0)), c)), mul(sub(at(q, 1), at(o, 1)), s)), add(add(at(o, 1), mul(sub(at(q, 0), at(o, 0)), s)), mul(sub(at(q, 1), at(o, 1)), c))];
      }
      to = new Map([]);
      for (const it2120 of iter(names).slice()) {
        n = it2120;
        if (((has(need, n)) && !truthy(at(g, 0)))) {
          put(to, n, n);
          continue;
        }
        q = move(at(P, n));
        same = comp(names, function (k, out) { if (!(num(_dist(at(P, k), q)) < num(mul(1e-06, pick([1.0, add(Math.abs(num(at(q, 0))), Math.abs(num(at(q, 1))))], null, 1, undefined))))) return; out.push(k); });
        if (truthy(same)) {
          put(to, n, at(same, 0));
          put(base, "labels", comp(at(base, "labels"), function (x, out) { out.push(((eq(at(x, "at"), at(same, 0))) ? new Map([["at", at(x, "at")], ["text", add(add(add(at(x, "text"), " \u2261 "), n), "'")]]) : x)); }));
          continue;
        }
        put(to, n, add(n, "'"));
        put(P, add(n, "'"), [pyfloat(at(q, 0)), pyfloat(at(q, 1))]);
        call(at(base, "labels"), "append", new Map([["at", add(n, "'")], ["text", add(n, "'")]]));
      }
      edges = comp(at(base, "segments"), function (s, out) { out.push([at(s, 0), at(s, 1)]); });
      for (const it2134 of iter(at(base, "polygons")).slice()) {
        poly = it2134;
        for (const it2135 of iter(range(iter(poly).length)).slice()) {
          i = it2135;
          call(edges, "append", [at(poly, i), at(poly, mod(add(i, 1), iter(poly).length))]);
        }
      }
      put(base, "segments", iter(at(base, "segments")).slice());
      for (const it2138 of iter(edges).slice()) {
        [a, b] = iter(it2138);
        if (((has(to, a)) && (has(to, b)) && (!eq(new PySet([at(to, a), at(to, b)]), new PySet([a, b]))))) {
          call(at(base, "segments"), "append", [at(to, a), at(to, b), "d"]);
        }
      }
      return base;
    }
    function _unmet(text, scene) {
      let P, raw, flat, n, a, b, q, side, k, c, d, name, value, v, ends, poly, i, p, size, kind, o, mid;
      [P, raw, flat] = iter([at(scene, "points"), _given(text), !truthy(call(scene, "get", "solid"))]);
      function off(a, b, tol) {
        return (num(Math.abs(num(sub(a, b)))) > num(mul(tol, pick([1e-09, Math.abs(num(a)), Math.abs(num(b))], null, 1, undefined))));
      }
      for (const it2150 of iter(re.findall(add(add("\\b([A-Z])\\s+la\\s+trung\\s*diem\\s+(?:cua\\s+)?", _S), "([A-Z])([A-Z])\\b"), raw)).slice()) {
        [n, a, b] = iter(it2150);
        if (((has(P, n)) && (has(P, a)) && (has(P, b)) && (num(_dist(at(P, n), _mid(at(P, a), at(P, b)))) > num(mul(0.001, pick([1e-09, _dist(at(P, a), at(P, b))], null, 1, undefined)))))) {
          return true;
        }
      }
      for (const it2153 of iter((truthy(flat) ? re.findall("\\b([A-Z]{4})\\s+la\\s+hinh\\s+vuong\\b|hinh\\s+vuong\\s+([A-Z]{4})\\b", raw) : [])).slice()) {
        q = it2153;
        q = or(at(q, 0), () => at(q, 1));
        if (iter(comp(q, function (x, out) { out.push((has(P, x))); })).every(truthy)) {
          side = add(comp(range(4), function (i, out) { out.push(_dist(at(P, at(q, i)), at(P, at(q, mod(add(i, 1), 4))))); }), [div(_dist(at(P, at(q, 0)), at(P, at(q, 2))), math.sqrt(2.0))]);
          if ((num(sub(pick(side, null, 1, undefined), pick(side, null, -1, undefined))) > num(mul(0.01, pick(side, null, 1, undefined))))) {
            return true;
          }
        }
      }
      for (const it2159 of iter(re.findall(_EQ, raw)).slice()) {
        [a, b, k, c, d] = iter(it2159);
        if ((!truthy(c) || iter(comp([a, b, c, d], function (x, out) { out.push((!has(P, x))); })).some(truthy) || !truthy(or(flat, () => (iter(new PySet([a, b, c, d])).length === 3))))) {
          continue;
        }
        if ((!truthy(flat) && (num(Math.abs(num(_cross3(P, sorted(new PySet([a, b, c, d]), null))))) > num(1e-06)))) {
          continue;
        }
        if (truthy(off(_dist(at(P, a), at(P, b)), mul((truthy(k) ? _ratio(k) : 1.0), _dist(at(P, c), at(P, d))), 0.002))) {
          return true;
        }
      }
      if (!truthy(flat)) {
        return false;
      }
      for (const it2168 of iter(re.findall(add(add("goc\\s+([A-Z]{3}|[A-Z])\\s*(?:=|bang)\\s*", _NUM), "(?!\\s*(?:lan|goc|[A-Z]))"), _fold_keep_case(raw))).slice()) {
        [name, value] = iter(it2168);
        v = ((iter(name).length === 3) ? at(name, 1) : name);
        ends = ((iter(name).length === 3) ? [at(name, 0), at(name, 2)] : []);
        for (const it2171 of iter(slice(at(scene, "polygons"), null, 1)).slice()) {
          poly = it2171;
          if ((!truthy(ends) && (has(poly, v)))) {
            i = call(iter(poly).slice(), "index", v);
            ends = [at(poly, sub(i, 1)), at(poly, mod(add(i, 1), iter(poly).length))];
          }
        }
        if (((iter(ends).length === 2) && (has(P, v)) && (has(P, at(ends, 0))) && (has(P, at(ends, 1))) && (!has(ends, v)))) {
          [p, q] = iter([_sub2(at(P, at(ends, 0)), at(P, v)), _sub2(at(P, at(ends, 1)), at(P, v))]);
          size = mul(math.hypot(at(p, 0), at(p, 1)), math.hypot(at(q, 0), at(q, 1)));
          if (((num(size) > num(1e-12)) && (num(Math.abs(num(sub(math.degrees(math.acos(pick([(-1.0), pick([1.0, div(add(mul(at(p, 0), at(q, 0)), mul(at(p, 1), at(q, 1))), size)], null, -1, undefined)], null, 1, undefined))), _num(value))))) > num(0.6)))) {
            return true;
          }
        }
      }
      for (const it2180 of iter(re.findall(add(add("\\b([A-Z])([A-Z])\\s+vuong\\s*goc\\s+(?:voi\\s+)?", _S), "([A-Z])([A-Z])\\s*(?:tai|o)\\s+([A-Z])\\b"), raw)).slice()) {
        [a, b, c, d, n] = iter(it2180);
        if ((iter(comp([a, b, c, d, n], function (x, out) { out.push((!has(P, x))); })).some(truthy) || (eq(a, b)) || (eq(c, d)))) {
          continue;
        }
        [p, q] = iter([_sub2(at(P, b), at(P, a)), _sub2(at(P, d), at(P, c))]);
        size = mul(math.hypot(at(p, 0), at(p, 1)), math.hypot(at(q, 0), at(q, 1)));
        if (((num(Math.abs(num(add(mul(at(p, 0), at(q, 0)), mul(at(p, 1), at(q, 1)))))) > num(mul(0.001, size))) || (num(Math.abs(num(_cross3(P, [a, b, n])))) > num(0.001)) || (num(Math.abs(num(_cross3(P, [c, d, n])))) > num(0.001)))) {
          return true;
        }
      }
      for (const it2187 of iter(re.findall(_ARC_IS, raw)).slice()) {
        [n, kind, a, b] = iter(it2187);
        if ((!truthy(at(scene, "circles")) || iter(comp([n, a, b], function (x, out) { out.push((!has(P, x))); })).some(truthy))) {
          continue;
        }
        o = at(P, at(at(at(scene, "circles"), 0), "center"));
        side = sub(mul(sub(at(at(P, b), 0), at(at(P, a), 0)), sub(at(at(P, n), 1), at(at(P, a), 1))), mul(sub(at(at(P, b), 1), at(at(P, a), 1)), sub(at(at(P, n), 0), at(at(P, a), 0))));
        mid = sub(mul(sub(at(at(P, b), 0), at(at(P, a), 0)), sub(at(o, 1), at(at(P, a), 1))), mul(sub(at(at(P, b), 1), at(at(P, a), 1)), sub(at(o, 0), at(at(P, a), 0))));
        if (((num(Math.abs(num(mid))) > num(1e-06)) && (!eq((num(mul(side, mid)) > num(0)), (kind === "lon"))))) {
          return true;
        }
      }
      return false;
    }
    function _cross3(P, names) {
      let a, b, c, size;
      [a, b, c] = iter([at(P, at(names, 0)), at(P, at(names, 1)), at(P, at(names, 2))]);
      size = pick([_dist(a, b), _dist(b, c), _dist(a, c), 1e-09], null, 1, undefined);
      return div(sub(mul(sub(at(b, 0), at(a, 0)), sub(at(c, 1), at(a, 1))), mul(sub(at(b, 1), at(a, 1)), sub(at(c, 0), at(a, 0)))), mul(size, size));
    }
    function build(prompt) {
      let figure_build, figure_extra, figure_ring, got;
      figure_build = B;
      figure_extra = X;
      figure_ring = H;
      got = call(figure_extra, "first", call(figure_build, "plain_of", prompt), prompt);
      if (truthy(and(got, () => !truthy(call(figure_build, "missing", prompt, got))))) {
        return got;
      }
      return or(call(figure_build, "first", prompt), () => call(figure_ring, "after", prompt, call(figure_build, "finish", prompt, _build(call(figure_build, "say_lengths", prompt)))));
    }
    function _build(prompt) {
      let figure_more, text, names, folded, builder, scene;
      figure_more = M;
      if (truthy(call(figure_more, "beyond", prompt))) {
        return _transform(prompt);
      }
      [text, names] = iter(_encode(prompt));
      folded = _fold(text);
      for (const it2221 of iter([function (t, _f) { return call(figure_more, "solid", t); }, function (t, _f) { return call(figure_more, "early", t); }, _triangle, _quad, _circle, function (t, _f) { return call(figure_more, "basic", t); }]).slice()) {
        builder = it2221;
        try {
          scene = builder(text, folded);
        } catch (err) {
          if (!(err instanceof Error)) throw err;
          scene = null;
        }
        if (truthy(and(scene, () => _unmet(text, scene)))) {
          return null;
        }
        if (truthy(and(scene, () => and(!truthy(call(scene, "get", "solid")), () => re.search("o\\s*x\\s*y\\s*z", folded))))) {
          return null;
        }
        if (truthy(scene)) {
          return _decode(scene, names);
        }
      }
      return null;
    }
    exports._NUM = _NUM;
    exports._fold = _fold;
    exports._num = _num;
    exports._lengths = _lengths;
    exports._angles = _angles;
    exports._RAY_NAME = _RAY_NAME;
    exports._fold_keep_case = _fold_keep_case;
    exports._CMP = _CMP;
    exports._given = _given;
    exports._script = _script;
    exports._compares = _compares;
    exports._holds = _holds;
    exports._foot = _foot;
    exports._mid = _mid;
    exports._dist = _dist;
    exports._intersect = _intersect;
    exports._SAME = _SAME;
    exports._Scene = _Scene;
    exports._TRI = _TRI;
    exports._NICE = _NICE;
    exports._side_map = _side_map;
    exports._nice_sides = _nice_sides;
    exports._sides_from_angles = _sides_from_angles;
    exports._right_triangle_sides = _right_triangle_sides;
    exports._by_angles = _by_angles;
    exports._triangle_sides = _triangle_sides;
    exports._place_triangle = _place_triangle;
    exports._second_triangle = _second_triangle;
    exports._is_even = _is_even;
    exports._right_corner = _right_corner;
    exports._triangle = _triangle;
    exports._add_midpoints_and_lines = _add_midpoints_and_lines;
    exports._CEVIAN = _CEVIAN;
    exports._twin_angles = _twin_angles;
    exports._cevian = _cevian;
    exports._add_midpoints = _add_midpoints;
    exports._triangle_extras = _triangle_extras;
    exports._circle_name = _circle_name;
    exports._center_name = _center_name;
    exports._circum = _circum;
    exports._circumcircle = _circumcircle;
    exports._in_center = _in_center;
    exports._incircle = _incircle;
    exports._free_name = _free_name;
    exports._S = _S;
    exports._AT = _AT;
    exports._EQ = _EQ;
    exports._LAY = _LAY;
    exports._STEPS = _STEPS;
    exports._FREE_AT = _FREE_AT;
    exports._CLAIM = _CLAIM;
    exports._constructions = _constructions;
    exports._run_steps = _run_steps;
    exports._on_edge = _on_edge;
    exports._join_named = _join_named;
    exports._ratio = _ratio;
    exports._length = _length;
    exports._place_from = _place_from;
    exports._construct_on = _construct_on;
    exports._construct_cut = _construct_cut;
    exports._construct_foot = _construct_foot;
    exports._construct_through = _construct_through;
    exports._mark_right = _mark_right;
    exports._construct_bisector = _construct_bisector;
    exports._construct_perp_bisector = _construct_perp_bisector;
    exports._construct_mirror = _construct_mirror;
    exports._construct_mid = _construct_mid;
    exports._construct_free = _construct_free;
    exports._ring_point = _ring_point;
    exports._on_ring = _on_ring;
    exports._place_on_circle = _place_on_circle;
    exports._tangent_dir = _tangent_dir;
    exports._helper = _helper;
    exports._radius_mark = _radius_mark;
    exports._step_tangent = _step_tangent;
    exports._outside_point = _outside_point;
    exports._step_touch = _step_touch;
    exports._step_secant = _step_secant;
    exports._step_ray = _step_ray;
    exports._step_ray_meet = _step_ray_meet;
    exports._step_on_angle = _step_on_angle;
    exports._step_center = _step_center;
    exports._step_bisout = _step_bisout;
    exports._step_excircle = _step_excircle;
    exports._outward = _outward;
    exports._step_square = _step_square;
    exports._step_apex = _step_apex;
    exports._more_steps = _more_steps;
    exports._construct = _construct;
    exports._LEN_TEXT = _LEN_TEXT;
    exports._ANG_TEXT = _ANG_TEXT;
    exports._measures = _measures;
    exports._sub2 = _sub2;
    exports._SAME_LEN = _SAME_LEN;
    exports._agrees = _agrees;
    exports._extend = _extend;
    exports._QUAD = _QUAD;
    exports.impossible = impossible;
    exports._clash = _clash;
    exports._show_num = _show_num;
    exports._amount = _amount;
    exports._two_diagonals = _two_diagonals;
    exports._one_corner = _one_corner;
    exports._rect_sizes = _rect_sizes;
    exports._quad = _quad;
    exports._ARC_IS = _ARC_IS;
    exports._ARC_TAKE = _ARC_TAKE;
    exports._on_arcs = _on_arcs;
    exports._circle = _circle;
    exports._encode = _encode;
    exports._decode = _decode;
    exports._IMAGE = _IMAGE;
    exports._transform = _transform;
    exports._unmet = _unmet;
    exports._cross3 = _cross3;
    exports.build = build;
    exports._build = _build;
  })(R);

  /* ================ services/figure_more.py ================ */
  (function (exports) {
    let INK, STROKE, SHADE, _NUM, NOTE_PARAM, _LOW_NAMES, _NO_NAME, _CAPS, _BEYOND, _NAMES, _FUNCS, _TOKEN, _RELS, _POINT_XY, _PLOT, _COND_N, _COND, _SHAPES, _AFFINE;
    INK = "#0b3d91";
    STROKE = "#1a3e8c";
    SHADE = "#cfe0fb";
    _NUM = "\\d+(?:[.,]\\d+)?";
    NOTE_PARAM = "\u0110\u1ec1 c\u00f2n c\u00f4ng th\u1ee9c ch\u1ee9a tham s\u1ed1 (m, a, b, t\u2026) n\u00ean \u0111\u01b0\u1eddng \u0111\u00f3 ch\u01b0a v\u1ebd. Em thay s\u1ed1 c\u1ee5 th\u1ec3 v\u00e0o r\u1ed3i v\u1ebd l\u1ea1i nh\u00e9.";
    function plain(text) {
      let t;
      t = call(str(or(text, () => "")), "replace", "\u2260", " khac ");
      t = re.sub("\\\\[()\\[\\]]|\\$", " ", t);
      t = unicodedata.normalize("NFD", t);
      t = call("", "join", comp(t, function (ch, out) { if (!(unicodedata.category(ch) !== "Mn")) return; out.push(ch); }));
      t = call(call(t, "replace", "\u0111", "d"), "replace", "\u0110", "D");
      t = re.sub("[\\u2019\\u02b9\\u2032]", "'", t);
      t = re.sub("\\b[A-Z][a-z]+\\b", function (m) { return (truthy(re.match("^[A-Z][xyzt]$", call(m, "group", 0))) ? call(m, "group", 0) : call(call(m, "group", 0), "lower")); }, t);
      return re.sub("\\s+", " ", t);
    }
    function latex(text) {
      let t, vec;
      t = unicodedata.normalize("NFC", str(or(text, () => "")));
      t = re.sub("\\\\(?:left|right|[bB]igg?|,|;|!|quad)(?![a-zA-Z])", " ", t);
      t = re.sub("(minh\\s+|t\\u1ecf\\s+)?t\\u1ee9\\s+gi\\u00e1c\\s*\\$?\\s*([A-Z]{4})\\s*\\$?\\s+l\\u00e0\\s+(h\\u00ecnh\\s+(?:vu\\u00f4ng|ch\\u1eef nh\\u1eadt|thoi|b\\u00ecnh h\\u00e0nh|thang(?:\\s+(?:c\\u00e2n|vu\\u00f4ng))?))", function (m) { return (truthy(call(m, "group", 1)) ? call(m, "group", 0) : add(add(call(m, "group", 3), " "), call(m, "group", 2))); }, t);
      t = re.sub("\\s*\\^\\s*(?:\\{\\s*(?:'|\\\\prime)\\s*\\}|'|\\\\prime\\b)", "'", t);
      t = re.sub("\\s*\\^\\s*(?:\\{\\s*\\\\circ\\s*\\}|\\\\circ\\b)", "\u00b0", t);
      t = re.sub("\\\\(?:bot|perp)\\b", " \u22a5 ", t);
      t = re.sub("\\\\(?:Delta|triangle)\\s*(?=[A-Z]{3})", " tam gi\u00e1c ", t);
      t = re.sub("\\\\(?:widehat|hat)\\s*\\{\\s*([A-Z]{1,3})\\s*\\}", " g\u00f3c \\1", t);
      t = re.sub("g\\u00f3c\\s+g\\u00f3c", "g\u00f3c", t);
      vec = "\\\\(?:overrightarrow|vec)\\s*\\{\\s*([A-Z]{2})\\s*\\}";
      t = re.sub(add(add(vec, "\\s*=\\s*(\\d+)\\s*"), vec), "\\3 = 1/\\2 \\1", t);
      return re.sub("\\\\(?:mathrm|text)\\s*\\{([^{}]*)\\}", "\\1", t);
    }
    _LOW_NAMES = "(?:abcd|abde|mnpq|efgh|pqrs|defg|abc|mnp|def|pqr|xyz|ghi|hik|mnq|opq|ijk|abd|acd|bcd)";
    _NO_NAME = [["ch\\u00f3p\\s+t\\u1ee9\\s+gi\\u00e1c(?:\\s+\\u0111\\u1ec1u)?|ch\\u00f3p", " S.ABCD"], ["l\\u0103ng\\s+tr\\u1ee5(?:\\s+\\u0111\\u1ee9ng)?(?:\\s+tam\\s+gi\\u00e1c)?(?:\\s+\\u0111\\u1ec1u)?", " ABC.A'B'C'"], ["h\\u00ecnh\\s+h\\u1ed9p(?:\\s+ch\\u1eef\\s+nh\\u1eadt)?|h\\u00ecnh\\s+l\\u1eadp\\s+ph\\u01b0\\u01a1ng", " ABCD.A'B'C'D'"], ["t\\u1ee9\\s+di\\u1ec7n(?:\\s+\\u0111\\u1ec1u)?", " ABCD"], ["h\\u00ecnh\\s+(?:vu\\u00f4ng|ch\\u1eef\\s+nh\\u1eadt|thoi|b\\u00ecnh\\s+h\\u00e0nh|thang(?:\\s+(?:c\\u00e2n|vu\\u00f4ng))?)", " ABCD"], ["t\\u1ee9\\s+gi\\u00e1c", " ABCD"], ["ng\\u0169\\s+gi\\u00e1c(?:\\s+\\u0111\\u1ec1u)?", " ABCDE"], ["l\\u1ee5c\\s+gi\\u00e1c(?:\\s+\\u0111\\u1ec1u)?", " ABCDEF"], ["tam\\s+gi\\u00e1c\\s+vu\\u00f4ng\\s+c\\u00e2n", "|tam gi\u00e1c ABC vu\u00f4ng c\u00e2n t\u1ea1i A"], ["tam\\s+gi\\u00e1c\\s+vu\\u00f4ng", "|tam gi\u00e1c ABC vu\u00f4ng t\u1ea1i A"], ["tam\\s+gi\\u00e1c\\s+c\\u00e2n", "|tam gi\u00e1c ABC c\u00e2n t\u1ea1i A"], ["tam\\s+gi\\u00e1c\\s+t\\u00f9", "|tam gi\u00e1c ABC c\u00f3 g\u00f3c A t\u00f9"], ["tam\\s+gi\\u00e1c(?:\\s+(?:\\u0111\\u1ec1u|nh\\u1ecdn))?", " ABC"], ["(?:h\\u00ecnh|\\u0111\\u01b0\\u1eddng)\\s+tr\\u00f2n", "|\u0111\u01b0\u1eddng tr\u00f2n t\u00e2m O"]];
    _CAPS = call("cho tam giac can tai vuong duong cao hinh thang binh hanh chu nhat thoi goc trung diem cua tron tam ban kinh ve diem doan canh trong tren noi deu tuyen phan bang co va la voi song tinh chung minh day lon be cheo cat nhau tiep tu den ke lay sao biet luc ngu da", "split", " ");
    function spell(text) {
      let t, flat, rect, a, b, c, long, wide;
      t = unicodedata.normalize("NFC", str(or(text, () => "")));
      if (((eq(call(t, "upper"), t)) && (num(iter(t).length) > num(12)))) {
        function down(m) {
          let w;
          w = call(m, "group", 0);
          return (truthy(or((has(_CAPS, call(call(plain(w), "strip"), "lower"))), () => re.search("[\\u00c0-\\u1ef9]", w))) ? call(w, "lower") : w);
        }
        t = re.sub("[A-Z\\u00c0-\\u1ef9]+", down, t);
      }
      t = re.sub("[\\u2206\\u25b3]\\s*(?=[A-Z]{3})", "tam gi\u00e1c ", t);
      t = re.sub("\\s*\\u22a5\\s*", " vu\u00f4ng g\u00f3c v\u1edbi ", t);
      t = re.sub("(^|[\\s,.;(])tg\\s+(?=[A-Z]{3}(?![A-Za-z]))", "\\1tam gi\u00e1c ", t);
      t = re.sub("(^|[\\s,.;(])(?:vg|vuon|v\\u00f4ng|vu\\u1ed3ng)\\s+(?=t[a\\u1ea1]i\\s)", "\\1vu\u00f4ng ", t);
      t = re.sub("(^|[\\s,.;(])(?:t\\s*/\\s*\\u0111|t\\u0111|tr\\u0111i\\u1ec3m)\\s+(?=(?:c\\u1ee7a\\s+)?[A-Z]{2})", "\\1trung \u0111i\u1ec3m ", t);
      t = re.sub("tr\\u00ean\\s+(?:c\\u1ea1nh\\s+|\\u0111o\\u1ea1n\\s+(?:th\\u1eb3ng\\s+)?)?([A-Z]{2})\\s*,?\\s*(?:l\\u1ea5y|v\\u1ebd|ch\\u1ecdn|c\\u00f3)?\\s*(?:\\u0111i\\u1ec3m\\s+)?([A-Z])\\s+l\\u00e0\\s+trung\\s+\\u0111i\\u1ec3m(?!\\s+(?:c\\u1ee7a\\s+)?[A-Z]{2})", "\\2 l\u00e0 trung \u0111i\u1ec3m c\u1ee7a \\1", t);
      t = re.sub("([A-Z]{2})\\s*=\\s*(\\d+(?:[.,]\\d+)?)\\s*(?:x|\\u00d7|\\*|\\\\times|\\\\cdot|l\\u1ea7n)\\s*(?=[A-Z]{2}(?![A-Za-z]))", "\\1 = \\2", t);
      t = re.sub("([A-Z]{2})\\s+g\\u1ea5p\\s+(\\d+)\\s+l\\u1ea7n\\s+(?=[A-Z]{2}(?![A-Za-z]))", "\\1 = \\2", t);
      t = re.sub("([A-Z]{2})\\s+g\\u1ea5p\\s+\\u0111\\u00f4i\\s+(?=[A-Z]{2}(?![A-Za-z]))", "\\1 = 2", t);
      t = re.sub("([A-Z]{2})\\s+b\\u1eb1ng\\s+(?:m\\u1ed9t\\s+)?n\\u1eeda\\s+(?=[A-Z]{2}(?![A-Za-z]))", "\\1 = 1/2 ", t);
      flat = plain(t);
      rect = re.search("chu\\s*nhat\\s+([A-Z])([A-Z])([A-Z])[A-Z]\\b", flat);
      if (truthy(rect)) {
        [a, b, c] = iter([call(rect, "group", 1), call(rect, "group", 2), call(rect, "group", 3)]);
        [long, wide] = iter([re.search("dai\\s*(?:la|bang|=)?\\s*(\\d+(?:[.,]\\d+)?)(\\s*(?:cm|dm|mm|m)\\b)?", flat), re.search("rong\\s*(?:la|bang|=)?\\s*(\\d+(?:[.,]\\d+)?)(\\s*(?:cm|dm|mm|m)\\b)?", flat)]);
        if (truthy(and(long, () => and(wide, () => !truthy(re.search(add(add(add(add(add(add("\\b(?:", a), b), "|"), b), c), ")\\s*="), flat)))))) {
          if (Array.isArray(t)) t.push(...iter(add(add(add(add(add(add(add(add(add(add(add(", ", a), b), " = "), call(long, "group", 1)), or(call(long, "group", 2), () => "")), ", "), b), c), " = "), call(wide, "group", 1)), or(call(wide, "group", 2), () => ""))));
          else t = add(t, add(add(add(add(add(add(add(add(add(add(add(", ", a), b), " = "), call(long, "group", 1)), or(call(long, "group", 2), () => "")), ", "), b), c), " = "), call(wide, "group", 1)), or(call(wide, "group", 2), () => "")));
        }
      }
      return t;
    }
    function name_it(text) {
      let t, low, name, corner, rx_, m, long, wide;
      t = str(or(text, () => ""));
      if (truthy(re.search("(?<![A-Za-z\\u00c0-\\u1ef9])[A-Z]{2,4}(?![a-z\\u00c0-\\u1ef9])|\\b[A-Z]'|\\b[a-z][A-Z][a-z]\\b|\\([A-Z]\\)|t\\u00e2m\\s+[A-Z]\\b|\\b[A-Z][xyz]\\b", t))) {
        return t;
      }
      low = re.search(add(add("(?:gi\\u00e1c|vu\\u00f4ng|nh\\u1eadt|thoi|h\\u00e0nh|thang|c\\u00e2n|\\u0111\\u1ec1u|giac|vuong|nhat|hanh|can|deu)\\s+(", _LOW_NAMES), ")\\b"), t);
      if (truthy(low)) {
        name = call(low, "group", 1);
        t = re.sub(add(add("(?<![A-Za-z\\u00c0-\\u1ef9])([", name), "]{2,4})(?![A-Za-z\\u00c0-\\u1ef9])"), function (m) { return call(call(m, "group", 1), "upper"); }, t);
        t = re.sub(add(add("((?:cao|tuy\\u1ebfn|gi\\u00e1c)\\s+)([", name), "][a-z])(?![A-Za-z\\u00c0-\\u1ef9])"), function (m) { return add(call(m, "group", 1), call(call(m, "group", 2), "upper")); }, t);
        return re.sub("((?:t\\u1ea1i|tai|g\\u00f3c|goc|\\u0111\\u1ec9nh|\\u0111i\\u1ec3m|tam)\\s+)([a-z])(?![A-Za-z\\u00c0-\\u1ef9)])", function (m) { return add(call(m, "group", 1), call(call(m, "group", 2), "upper")); }, t);
      }
      if ((num(iter(t).length) > num(200))) {
        return t;
      }
      if (truthy(or(re.search("(?:nh\\u1ecdn|t\\u00f9|b\\u1eb9t|vu\\u00f4ng)\\s*(?:,|v\\u00e0)\\s*g\\u00f3c\\s", t, "i"), () => re.search("(?:h\\u00ecnh|gi\\u00e1c)[^,.;]{0,25}\\s(?:v\\u00e0|,)\\s*(?:m\\u1ed9t\\s+|hai\\s+)?(?:h\\u00ecnh|tam gi\\u00e1c|t\\u1ee9 gi\\u00e1c|\\u0111\\u01b0\\u1eddng tr\\u00f2n)\\s", t, "i")))) {
        return t;
      }
      corner = re.search("g\\u00f3c\\s+(?:c\\u00f3\\s+s\\u1ed1\\s+\\u0111o\\s+|b\\u1eb1ng\\s+)?(\\d+(?:[.,]\\d+)?)\\s*(?:\\u00b0|\\u0111\\u1ed9)", t, "i");
      if (truthy(and(corner, () => !truthy(re.search("tam\\s+gi\\u00e1c|h\\u00ecnh|\\u0111\\u01b0\\u1eddng", t, "i"))))) {
        return add(add(add(add(slice(t, null, call(corner, "start")), "g\u00f3c xOy = "), call(corner, "group", 1)), "\u00b0"), slice(t, call(corner, "end"), null));
      }
      corner = re.search("g\\u00f3c\\s+(nh\\u1ecdn|vu\\u00f4ng|t\\u00f9|b\\u1eb9t)\\b", t, "i");
      if (truthy(and(corner, () => !truthy(re.search("tam\\s+gi\\u00e1c|h\\u00ecnh|\\u0111\\u01b0\\u1eddng", t, "i"))))) {
        return add(add(slice(t, null, call(corner, "end")), " xOy"), slice(t, call(corner, "end"), null));
      }
      for (const it129 of iter(_NO_NAME).slice()) {
        [rx_, name] = iter(it129);
        m = re.search(rx_, t, "i");
        if (!truthy(m)) {
          continue;
        }
        if ((slice(name, null, 1) === "|")) {
          t = add(add(slice(t, null, call(m, "start")), slice(name, 1, null)), slice(t, call(m, "end"), null));
        } else {
          t = add(add(slice(t, null, call(m, "end")), name), slice(t, call(m, "end"), null));
        }
        [long, wide] = iter([re.search("d\\u00e0i\\s*(?:l\\u00e0|b\\u1eb1ng|=)?\\s*(\\d+(?:[.,]\\d+)?)(\\s*(?:cm|dm|mm|m)\\b)?", t), re.search("r\\u1ed9ng\\s*(?:l\\u00e0|b\\u1eb1ng|=)?\\s*(\\d+(?:[.,]\\d+)?)(\\s*(?:cm|dm|mm|m)\\b)?", t)]);
        if (truthy(and(long, () => and(wide, () => and((has(call(m, "group", 0), "nh\u1eadt")), () => (!has(call(m, "group", 0), "h\u1ed9p"))))))) {
          if (Array.isArray(t)) t.push(...iter(add(add(add(add(add(", AB = ", call(long, "group", 1)), or(call(long, "group", 2), () => "")), ", BC = "), call(wide, "group", 1)), or(call(wide, "group", 2), () => ""))));
          else t = add(t, add(add(add(add(add(", AB = ", call(long, "group", 1)), or(call(long, "group", 2), () => "")), ", BC = "), call(wide, "group", 1)), or(call(wide, "group", 2), () => "")));
        }
        return t;
      }
      return t;
    }
    _BEYOND = "ph\\u00e9p\\s+(?:t\\u1ecbnh\\s+ti\\u1ebfn|quay|v\\u1ecb\\s+t\\u1ef1|\\u0111\\u1ed1i\\s+x\\u1ee9ng|d\\u1eddi)|t\\u1ecbnh\\s+ti\\u1ebfn|tr\\u1ee5c\\s+\\u0111\\u1ed1i\\s+x\\u1ee9ng|t\\u00e2m\\s+\\u0111\\u1ed1i\\s+x\\u1ee9ng|\\u0111\\u1ed1i\\s+x\\u1ee9ng\\s+(?:tr\\u1ee5c|t\\u00e2m)|thi\\u1ebft\\s+di\\u1ec7n|m\\u1eb7t\\s+c\\u1eaft|khai\\s+tri\\u1ec3n|tr\\u1ea3i\\s+ph\\u1eb3ng|ch\\u00f3p\\s+c\\u1ee5t|s\\u01a1\\s+\\u0111\\u1ed3";
    function beyond(text) {
      return truthy(re.search(_BEYOND, unicodedata.normalize("NFC", str(or(text, () => ""))), "i"));
    }
    function _f(s) {
      return pyfloat(call(str(s), "replace", ",", "."));
    }
    function _snap(v) {
      let r;
      r = div(math.floor(add(mul(v, 1000), 0.5)), 1000.0);
      return ((num(Math.abs(num(sub(r, v)))) < num(2e-05)) ? add(r, 0.0) : div(math.floor(add(mul(v, 1000000.0), 0.5)), 1000000.0));
    }
    function fmt(value) {
      return call(call(mod("%.2f", pyfloat(value)), "rstrip", "0"), "rstrip", ".");
    }
    _NAMES = ["sqrt", "cbrt", "sin", "cos", "tan", "cot", "log", "ln", "lg", "pi", "x", "y", "e"];
    _FUNCS = ["sqrt", "cbrt", "sin", "cos", "tan", "cot", "log", "ln", "lg"];
    _TOKEN = re.compile(add(add("\\d+(?:\\.\\d+)?|", call("|", "join", _NAMES)), "|<=|>=|[-+*/^_()|=<>?]"));
    _RELS = ["=", "<", ">", "<=", ">="];
    function norm_expr(text) {
      let s, _, old, new_;
      s = call(str(or(text, () => "")), "replace", "$", " ");
      s = unicodedata.normalize("NFC", s);
      s = re.sub("(\\d)\\s*\\\\,\\s*(\\d{3})(?!\\d)", "\\1\\2", s);
      s = re.sub("\\\\(?:begin|end)\\s*\\{[a-z]*\\}|\\\\\\\\|&(?!lt;|gt;)", " ; ", s);
      s = re.sub("\\\\[dt]?frac\\s*(\\d)\\s*(\\d)", "((\\1)/(\\2))", s);
      for (const it182 of iter(range(5)).slice()) {
        _ = it182;
        s = re.sub("([_^])\\s*\\{([^{}]*)\\}", "\\1(\\2)", s);
        s = re.sub("(?<![a-z}])\\{([^{}]*)\\}(?!\\s*\\{)", "\\1", s);
        s = re.sub("\\\\[dt]?frac\\s*\\{([^{}]*)\\}\\s*\\{([^{}]*)\\}", "((\\1)/(\\2))", s);
        s = re.sub("\\\\sqrt\\s*\\[\\s*3\\s*\\]\\s*\\{([^{}]*)\\}", "cbrt(\\1)", s);
        s = re.sub("\\\\sqrt\\s*\\{([^{}]*)\\}", "sqrt(\\1)", s);
      }
      s = re.sub("\\\\(?:left|right|[bB]igg?|,|;|!|quad)(?![a-zA-Z])", " ", call(s, "replace", "?", " ; "));
      s = re.sub("\\\\(?:cdot|times)", "*", s);
      s = re.sub("\\\\(?:leq|le)\\b", "<=", s);
      s = re.sub("\\\\(?:geq|ge)\\b", ">=", s);
      s = re.sub("\\\\(?:mathrm|operatorname|text)\\b", "", s);
      s = re.sub("\\\\(sin|cos|tan|cot|log|ln|lg|pi|sqrt)", "\\1", s);
      s = re.sub("c\\u0103n\\s+(?:b\\u1eadc\\s+)?ba(?:\\s+c\\u1ee7a)?\\s*", "cbrt ", s, "i");
      s = re.sub("c\\u0103n(?![a-z\\u00c0-\\u1ef9])(?:\\s+b\\u1eadc\\s+hai)?(?:\\s+c\\u1ee7a)?", "sqrt ", s, "i");
      for (const it196 of iter([["\u2212", "-"], ["\u2013", "-"], ["\u2014", "-"], ["\u00a0", " "], ["\u00b2", "^2"], ["\u00b3", "^3"], ["\u2074", "^4"], ["\u207f", "^n"], ["\u02e3", "^x"], ["\u00b7", "*"], ["\u00d7", "*"], ["\u00f7", "/"], ["\u221a", "sqrt"], ["\u221b", "cbrt"], ["\u03c0", "pi"], ["\u2264", "<="], ["\u2265", ">="], ["&lt;", "<"], ["&gt;", ">"], ["{", "("], ["}", ")"], ["tg ", "tan "]]).slice()) {
        [old, new_] = iter(it196);
        s = call(s, "replace", old, new_);
      }
      s = re.sub("\\(\\s*(?:[A-Z]|d|\\\\Delta)\\s*'?\\s*(?:_\\s*\\(?\\s*\\w+\\s*\\)?)?\\s*\\)", " ; ", s);
      s = re.sub("(?<=\\d)\\s+\\(\\s*[a-zA-Z]{1,3}\\s*\\)(?!\\s*[-+*/^x(\\d])", " ; ", s);
      s = re.sub("(?<![A-Za-z])[A-Za-z]'?\\s*\\(\\s*x\\s*\\)\\s*=(?=\\s*-?[\\d.,]+\\s*(?:$|[^-+*/^x(\\d.,\\s]))", " ; ", s);
      s = re.sub("(?<![A-Za-z])[A-Za-z]\\s*\\(\\s*x\\s*\\)\\s*=", "y =", s);
      return re.sub("(\\d),(\\d)", "\\1.\\2", s);
    }
    function _letter(ch) {
      return and(truthy(ch), () => call(ch, "isalpha"));
    }
    function _is_param(s, start, stop, cur) {
      let word, rest, after, joined;
      word = slice(s, start, stop);
      if (((num(iter(word).length) > num(2)) || !truthy(re.match("^[A-Za-z]+$", word)))) {
        return false;
      }
      rest = call(slice(s, stop, null), "lstrip");
      after = slice(rest, null, 1);
      if (((iter(word).length === 1) && (has("fgh", word)) && (after === "("))) {
        return false;
      }
      if (truthy(and(cur, () => (has(add(_RELS, ["+", "-", "*", "/", "^", "(", "|", "_"]), at(cur, (-1))))))) {
        return true;
      }
      if (((after === ")") && (num(call(cur, "count", "(")) <= num(call(cur, "count", ")"))))) {
        return false;
      }
      if (((iter(word).length === 2) && !truthy(call(word, "islower")))) {
        return false;
      }
      joined = (truthy(cur) && (num(start) > num(0)) && (at(s, sub(start, 1)) !== " "));
      if (truthy(and(after, () => or((has("+-*/^", after)), () => and(cur, () => or(call(after, "isdigit"), () => (after === "("))))))) {
        return true;
      }
      return or(joined, () => ((iter(word).length === 1) && truthy(re.match("^[xy](?![A-Za-z\\u00c0-\\u1ef9])", rest))));
    }
    function runs(text) {
      let s, out_, cur, i, glued, n, m, stop;
      s = norm_expr(text);
      [out_, cur, i, glued] = iter([[], [], 0, false]);
      n = iter(s).length;
      function close() {
        if (truthy(cur)) {
          call(out_, "append", iter(cur).slice());
          cur.length = 0;
        }
        return null;
      }
      while ((num(i) < num(n))) {
        if ((at(s, i) === " ")) {
          i = add(i, 1);
          glued = false;
          continue;
        }
        m = call(_TOKEN, "match", s, i);
        if (truthy(or(!truthy(m), () => and(call(at(s, i), "isalpha"), () => and(!truthy(cur), () => and(i, () => _letter(at(s, sub(i, 1))))))))) {
          if (truthy(and(glued, () => and(cur, () => and((has(_NAMES, at(cur, (-1)))), () => _letter(at(s, i))))))) {
            i = sub(i, iter(call(cur, "pop")).length);
          }
          stop = i;
          while (truthy(and((num(stop) < num(n)), () => _letter(at(s, stop))))) {
            stop = add(stop, 1);
          }
          if (truthy(and((num(stop) > num(i)), () => _is_param(s, i, stop, cur)))) {
            if (Array.isArray(cur)) cur.push(...iter((((sub(stop, i) === 2) && (has(["x", "y"], at(s, sub(stop, 1))))) ? ["?", at(s, sub(stop, 1))] : ["?"])));
            else cur = add(cur, (((sub(stop, i) === 2) && (has(["x", "y"], at(s, sub(stop, 1))))) ? ["?", at(s, sub(stop, 1))] : ["?"]));
            i = stop;
            glued = true;
            continue;
          }
          if (truthy(and((at(s, i) === "\\"), () => and(cur, () => (has(add(_RELS, ["+", "-", "*", "/", "^", "(", "_"]), at(cur, (-1)))))))) {
            call(cur, "append", "?");
          }
          close();
          i = stop;
          if (((num(i) < num(n)) && !truthy(call(_TOKEN, "match", s, i)) && (at(s, i) !== " "))) {
            i = add(i, 1);
          }
          glued = false;
          continue;
        }
        call(cur, "append", call(m, "group", 0));
        glued = true;
        i = call(m, "end");
      }
      close();
      return out_;
    }
    class _Bad extends Error {}
    class _Parser {
      constructor(toks) {
        const self = this;
        [self.t, self.i, self.bars] = iter([toks, 0, 0]);
              }
      peek() {
        const self = this;
        return ((num(self.i) < num(iter(self.t).length)) ? at(self.t, self.i) : "");
      }
      take() {
        const self = this;
        self.i = add(self.i, 1);
        return at(self.t, sub(self.i, 1));
      }
      expr() {
        const self = this;
        let node;
        node = call(self, "term");
        while ((has(["+", "-"], call(self, "peek")))) {
          node = [call(self, "take"), node, call(self, "term")];
        }
        return node;
      }
      starts() {
        const self = this;
        let p;
        p = call(self, "peek");
        return ((has(_NAMES, p)) || (p === "(") || ((p === "|") && !truthy(self.bars)));
      }
      term() {
        const self = this;
        let node;
        node = call(self, "unary");
        while (true) {
          if ((has(["*", "/"], call(self, "peek")))) {
            node = [call(self, "take"), node, call(self, "unary")];
          } else {
            if (truthy(call(self, "starts"))) {
              node = ["*", node, call(self, "power")];
            } else {
              return node;
            }
          }
        }
        return null;
      }
      unary() {
        const self = this;
        if ((call(self, "peek") === "-")) {
          call(self, "take");
          return ["neg", call(self, "unary")];
        }
        if ((call(self, "peek") === "+")) {
          call(self, "take");
          return call(self, "unary");
        }
        return call(self, "power");
      }
      power() {
        const self = this;
        let base;
        base = call(self, "atom");
        if ((call(self, "peek") === "^")) {
          call(self, "take");
          return ["^", base, call(self, "unary")];
        }
        return base;
      }
      argument() {
        const self = this;
        let node;
        if ((call(self, "peek") === "(")) {
          return call(self, "atom");
        }
        node = call(self, "power");
        while ((has(["x", "y", "pi", "e", "("], call(self, "peek")))) {
          node = ["*", node, call(self, "power")];
        }
        return node;
      }
      atom() {
        const self = this;
        let p, keep, node;
        p = call(self, "peek");
        if (!truthy(p)) {
          throw new _Bad();
        }
        if (truthy(call(at(p, 0), "isdigit"))) {
          return ["n", pyfloat(call(self, "take"))];
        }
        if ((has(["x", "y"], p))) {
          return [call(self, "take")];
        }
        if ((p === "pi")) {
          call(self, "take");
          return ["n", math.pi];
        }
        if ((p === "e")) {
          call(self, "take");
          return ["n", math.e];
        }
        if ((p === "(")) {
          call(self, "take");
          [keep, self.bars] = iter([self.bars, 0]);
          node = call(self, "expr");
          self.bars = keep;
          if ((call(self, "peek") !== ")")) {
            throw new _Bad();
          }
          call(self, "take");
          return node;
        }
        if (((p === "|") && !truthy(self.bars))) {
          call(self, "take");
          self.bars = add(self.bars, 1);
          node = call(self, "expr");
          if ((call(self, "peek") !== "|")) {
            throw new _Bad();
          }
          call(self, "take");
          self.bars = sub(self.bars, 1);
          return ["abs", node];
        }
        if ((has(_FUNCS, p))) {
          return call(self, "func");
        }
        throw new _Bad();
        return null;
      }
      func() {
        const self = this;
        let name, base, power, arg, node;
        name = call(self, "take");
        base = null;
        if (((name === "log") && (call(self, "peek") === "_"))) {
          call(self, "take");
          base = call(self, "atom");
        }
        power = null;
        if ((call(self, "peek") === "^")) {
          call(self, "take");
          power = call(self, "atom");
        }
        arg = ((has(["sqrt", "cbrt"], name)) ? call(self, "power") : call(self, "argument"));
        node = [name, arg];
        if ((has(["log", "lg"], name))) {
          node = ["log", arg, or(base, () => ["n", 10.0])];
        }
        return (truthy(power) ? ["^", node, power] : node);
      }
    }
    function parse(toks) {
      let n, p, node;
      for (const it395 of iter(range(iter(toks).length, 0, (-1))).slice()) {
        n = it395;
        p = new _Parser(slice(toks, null, n));
        try {
          node = call(p, "expr");
        } catch (err) {
          if (!(err instanceof Error)) throw err;
          continue;
        }
        if ((eq(p.i, n))) {
          return node;
        }
      }
      return null;
    }
    function value(node, x, y = 0.0) {
      let op, a, b, c;
      op = at(node, 0);
      if ((op === "n")) {
        return at(node, 1);
      }
      if ((op === "x")) {
        return x;
      }
      if ((op === "y")) {
        return y;
      }
      if ((op === "d")) {
        [a, b] = iter([value(at(node, 1), add(x, 1e-05), y), value(at(node, 1), sub(x, 1e-05), y)]);
        return (((a !== null) && (b !== null)) ? _snap(div(sub(a, b), 2e-05)) : null);
      }
      a = value(at(node, 1), x, y);
      if ((a === null)) {
        return null;
      }
      if ((op === "neg")) {
        return (-num(a));
      }
      if ((op === "abs")) {
        return Math.abs(num(a));
      }
      if ((op === "sqrt")) {
        return ((num(a) >= num(0)) ? math.sqrt(a) : null);
      }
      if ((op === "cbrt")) {
        return ((num(a) >= num(0)) ? math.pow(a, div(1, 3.0)) : (-num(math.pow((-num(a)), div(1, 3.0)))));
      }
      if ((op === "sin")) {
        return math.sin(a);
      }
      if ((op === "cos")) {
        return math.cos(a);
      }
      if ((op === "tan")) {
        c = math.cos(a);
        return ((num(Math.abs(num(c))) > num(1e-09)) ? div(math.sin(a), c) : null);
      }
      if ((op === "cot")) {
        c = math.sin(a);
        return ((num(Math.abs(num(c))) > num(1e-09)) ? div(math.cos(a), c) : null);
      }
      if ((op === "ln")) {
        return ((num(a) > num(0)) ? math.log(a) : null);
      }
      b = value(at(node, 2), x, y);
      if ((b === null)) {
        return null;
      }
      if ((op === "log")) {
        return (((num(a) > num(0)) && (num(b) > num(0)) && (num(Math.abs(num(sub(b, 1)))) > num(1e-12))) ? div(math.log(a), math.log(b)) : null);
      }
      if ((op === "+")) {
        return add(a, b);
      }
      if ((op === "-")) {
        return sub(a, b);
      }
      if ((op === "*")) {
        return mul(a, b);
      }
      if ((op === "/")) {
        return ((num(Math.abs(num(b))) > num(1e-09)) ? div(a, b) : null);
      }
      if ((op === "^")) {
        if ((((a === 0) && (num(b) < num(0))) || ((num(a) < num(0)) && (!eq(b, math.floor(b)))) || ((a === 0) && (b === 0)))) {
          return null;
        }
        if ((num(mul(Math.abs(num(b)), Math.abs(num((truthy(a) ? math.log(Math.abs(num(a))) : 0.0))))) > num(600))) {
          return ((num(mul(b, math.log(Math.abs(num(a))))) > num(0)) ? null : 0.0);
        }
        return math.pow(a, b);
      }
      return null;
    }
    function uses(node, names) {
      return ((has(names, at(node, 0))) || iter(comp(slice(node, 1, null), function (k, out) { out.push(and(isinstance(k, ["list"]), () => uses(k, names))); })).some(truthy));
    }
    function _find(node, names, out_) {
      let k;
      if ((has(names, at(node, 0)))) {
        call(out_, "append", node);
      }
      for (const it470 of iter(slice(node, 1, null)).slice()) {
        k = it470;
        if (isinstance(k, ["list"])) {
          _find(k, names, out_);
        }
      }
      return out_;
    }
    function _roots(f, lo, hi, steps = 1200) {
      let out_, step_, prev, before, i, x, cur, a, b, fa, _, m, fm, end, r;
      out_ = [];
      function push(r) {
        r = _snap(r);
        if (iter(comp(out_, function (q, out) { out.push((num(Math.abs(num(sub(r, q)))) > num(0.0001))); })).every(truthy)) {
          call(out_, "append", r);
        }
        return null;
      }
      step_ = div(sub(hi, lo), steps);
      [prev, before] = iter([f(lo), null]);
      for (const it488 of iter(range(1, add(steps, 1))).slice()) {
        i = it488;
        x = add(lo, mul(step_, i));
        cur = f(x);
        if (((prev !== null) && (cur !== null))) {
          if ((num(Math.abs(num(prev))) < num(1e-12))) {
            push(sub(x, step_));
          } else {
            if ((num(mul(prev, cur)) < num(0))) {
              [a, b, fa] = iter([sub(x, step_), x, prev]);
              for (const it496 of iter(range(50)).slice()) {
                _ = it496;
                m = div(add(a, b), 2.0);
                fm = f(m);
                if ((fm === null)) {
                  break;
                }
                if ((num(mul(fa, fm)) <= num(0))) {
                  b = m;
                } else {
                  [a, fa] = iter([m, fm]);
                }
              }
              end = f(div(add(a, b), 2.0));
              if (((end !== null) && (num(Math.abs(num(end))) < num(add(0.001, mul(0.001, pick([Math.abs(num(prev)), Math.abs(num(cur))], null, -1, undefined))))))) {
                push(div(add(a, b), 2.0));
              }
            } else {
              if (((before !== null) && (num(Math.abs(num(prev))) <= num(Math.abs(num(before)))) && (num(Math.abs(num(prev))) <= num(Math.abs(num(cur)))) && (num(Math.abs(num(prev))) < num(0.05)))) {
                r = _peak(function (t) { return ((f(t) === null) ? null : (-num(Math.abs(num(f(t)))))); }, sub(x, mul(2, step_)), x);
                end = f(r);
                if (((end !== null) && (num(Math.abs(num(end))) < num(1e-09)))) {
                  push(r);
                }
              }
            }
          }
        }
        [before, prev] = iter([prev, cur]);
      }
      if (((prev !== null) && (num(Math.abs(num(prev))) < num(1e-12)))) {
        push(hi);
      }
      return sorted(out_, null);
    }
    function _peak(f, lo, hi) {
      let _, a, b, fa, fb;
      for (const it520 of iter(range(80)).slice()) {
        _ = it520;
        [a, b] = iter([add(lo, div(sub(hi, lo), 3.0)), sub(hi, div(sub(hi, lo), 3.0))]);
        [fa, fb] = iter([f(a), f(b)]);
        if (((fa === null) || (fb === null))) {
          break;
        }
        if ((num(fa) < num(fb))) {
          lo = a;
        } else {
          hi = b;
        }
      }
      return div(add(lo, hi), 2.0);
    }
    function _extrema(f, lo, hi, steps = 1200) {
      let out_, step_, ys, i, a, b, c, up, down, x, r, y;
      out_ = [];
      step_ = div(sub(hi, lo), steps);
      ys = comp(range(add(steps, 1)), function (i, out) { out.push(f(add(lo, mul(step_, i)))); });
      for (const it536 of iter(range(1, steps)).slice()) {
        i = it536;
        [a, b, c] = iter([at(ys, sub(i, 1)), at(ys, i), at(ys, add(i, 1))]);
        if (((a === null) || (b === null) || (c === null))) {
          continue;
        }
        up = ((num(sub(b, a)) > num((-1e-11))) && (num(sub(b, c)) > num(1e-09)));
        down = ((num(sub(a, b)) > num((-1e-11))) && (num(sub(c, b)) > num(1e-09)));
        if ((!truthy(or(up, () => down)) || (num(add(Math.abs(num(sub(b, a))), Math.abs(num(sub(b, c))))) > num(5)))) {
          continue;
        }
        x = add(lo, mul(step_, i));
        r = _snap(_peak((truthy(up) ? f : function (t) { return ((f(t) === null) ? null : (-num(f(t)))); }), sub(x, step_), add(x, step_)));
        y = f(r);
        if (((y !== null) && (!truthy(out_) || (num(Math.abs(num(sub(at(at(out_, (-1)), 0), r)))) > num(0.001))))) {
          call(out_, "append", [r, _snap(y)]);
        }
      }
      return out_;
    }
    function _poles(node, lo, hi) {
      let spots, k, out_, p, near, far;
      spots = [];
      for (const it555 of iter(_find(node, ["/"], [])).slice()) {
        k = it555;
        if (Array.isArray(spots)) spots.push(...iter(_roots(((k) => function (x) { return value(at(k, 2), x); })(k), lo, hi)));
        else spots = add(spots, _roots(((k) => function (x) { return value(at(k, 2), x); })(k), lo, hi));
      }
      for (const it557 of iter(_find(node, ["^"], [])).slice()) {
        k = it557;
        if (truthy(and(uses(at(k, 1), ["x"]), () => (at(at(k, 2), 0) === "neg")))) {
          if (Array.isArray(spots)) spots.push(...iter(_roots(((k) => function (x) { return value(at(k, 1), x); })(k), lo, hi)));
          else spots = add(spots, _roots(((k) => function (x) { return value(at(k, 1), x); })(k), lo, hi));
        }
      }
      for (const it560 of iter(_find(node, ["ln", "log"], [])).slice()) {
        k = it560;
        if (Array.isArray(spots)) spots.push(...iter(_roots(((k) => function (x) { return value(at(k, 1), x); })(k), lo, hi)));
        else spots = add(spots, _roots(((k) => function (x) { return value(at(k, 1), x); })(k), lo, hi));
      }
      for (const it562 of iter(_find(node, ["tan"], [])).slice()) {
        k = it562;
        if (Array.isArray(spots)) spots.push(...iter(_roots(((k) => function (x) { return math.cos(or(value(at(k, 1), x), () => 0.0)); })(k), lo, hi)));
        else spots = add(spots, _roots(((k) => function (x) { return math.cos(or(value(at(k, 1), x), () => 0.0)); })(k), lo, hi));
      }
      for (const it564 of iter(_find(node, ["cot"], [])).slice()) {
        k = it564;
        if (Array.isArray(spots)) spots.push(...iter(_roots(((k) => function (x) { return math.sin(or(value(at(k, 1), x), () => 0.0)); })(k), lo, hi)));
        else spots = add(spots, _roots(((k) => function (x) { return math.sin(or(value(at(k, 1), x), () => 0.0)); })(k), lo, hi));
      }
      out_ = [];
      for (const it567 of iter(sorted(spots, null)).slice()) {
        p = it567;
        near = comp([value(node, sub(p, 1e-06)), value(node, add(p, 1e-06))], function (v, out) { if (!(v !== null)) return; out.push(v); });
        far = comp([value(node, sub(p, 0.001)), value(node, add(p, 0.001))], function (v, out) { if (!(v !== null)) return; out.push(v); });
        if (truthy(and(near, () => and((num(pick(comp(near, function (v, out) { out.push(Math.abs(num(v))); }), null, 1, undefined)) > num(add((truthy(far) ? pick(comp(far, function (v, out) { out.push(Math.abs(num(v))); }), null, 1, undefined) : 0), 3))), () => iter(comp(out_, function (q, out) { out.push((num(Math.abs(num(sub(p, q)))) > num(0.0001))); })).every(truthy))))) {
          call(out_, "append", p);
        }
      }
      return out_;
    }
    function _slants(node) {
      let out_, side, x1, x2, y1, y2, m, b, gaps, near, flat, gap;
      out_ = [];
      for (const it579 of iter([1.0, (-1.0)]).slice()) {
        side = it579;
        [x1, x2] = iter([mul(20000.0, side), mul(40000.0, side)]);
        [y1, y2] = iter([value(node, x1), value(node, x2)]);
        if (((y1 === null) || (y2 === null))) {
          continue;
        }
        m = div(sub(y2, y1), sub(x2, x1));
        b = sub(y2, mul(m, x2));
        gaps = comp([60.0, 1000.0, 1370.0, 8111.0], function (t, out) { out.push(((value(node, mul(t, side)) === null) ? null : Math.abs(num(sub(sub(value(node, mul(t, side)), mul(mul(m, t), side)), b))))); });
        near = value(node, mul(20.0, side));
        if (((near !== null) && (num(Math.abs(num(sub(sub(near, mul(mul(m, 20.0), side)), b)))) < num(1e-07)))) {
          continue;
        }
        if ((iter(comp(gaps, function (g, out) { out.push((g === null)); })).some(truthy) || (num(at(gaps, 1)) > num(0.05)) || (num(at(gaps, 2)) > num(0.05)) || (num(at(gaps, 3)) > num(0.01)) || (num(at(gaps, 0)) > num(1.5)))) {
          continue;
        }
        [m, b] = iter([add(div(math.floor(add(mul(m, 10000.0), 0.5)), 10000.0), 0.0), add(div(math.floor(add(mul(b, 1000.0), 0.5)), 1000.0), 0.0)]);
        if (iter(comp(out_, function (q, out) { out.push(((num(Math.abs(num(sub(m, at(q, 0))))) > num(1e-06)) || (num(Math.abs(num(sub(b, at(q, 1))))) > num(1e-06)))); })).every(truthy)) {
          call(out_, "append", [m, b]);
        }
      }
      flat = [];
      for (const it597 of iter(out_).slice()) {
        [m, b] = iter(it597);
        gap = pick(add([0.0], comp([(-3.7), (-1.3), 0.6, 2.9, 5.1], function (t, out) { if (!(value(node, t) !== null)) return; out.push(Math.abs(num(sub(sub(value(node, t), mul(m, t)), b)))); })), null, 1, undefined);
        if ((num(gap) > num(0.001))) {
          call(flat, "append", [m, b]);
        }
      }
      return flat;
    }
    _POINT_XY = re.compile("(?<![A-Za-z])([A-Z])\\s*\\(\\s*([-+]?\\s*\\d+(?:[.,/]\\d+)?)\\s*([;,])\\s*([-+]?\\s*\\d+(?:[.,/]\\d+)?)\\s*\\)");
    _PLOT = re.compile("do thi|ham so|parabol|hypebol|duong thang|duong tron|elip|mien|bat phuong trinh|phuong trinh|[Oo]xy|toa do|gioi han|\\bve\\b", "i");
    function _coord(s) {
      let a, b;
      s = call(s, "replace", " ", "");
      if ((has(s, "/"))) {
        [a, b] = iter(call(s, "split", "/"));
        return div(_f(a), _f(b));
      }
      return _f(s);
    }
    function _points_xy(text) {
      let t, out_, n, a, _sep, b;
      t = call(call(call(latex(text), "replace", "\u2212", "-"), "replace", "\u2013", "-"), "replace", "$", " ");
      out_ = [];
      for (const it623 of iter(call(_POINT_XY, "findall", t)).slice()) {
        [n, a, _sep, b] = iter(it623);
        if ((iter(comp(out_, function (p, out) { out.push((!eq(n, at(p, 0)))); })).every(truthy) && !truthy(or(call(b, "endswith", "/0"), () => call(a, "endswith", "/0"))))) {
          call(out_, "append", [n, _coord(a), _coord(b)]);
        }
      }
      return out_;
    }
    function _moving(toks, name) {
      let node, a, b, c;
      if (((!eq(slice(toks, null, 2), [name, "="])) || (has(slice(toks, 2, null), "x")) || (has(slice(toks, 2, null), "y")) || (has(slice(toks, 2, null), "=")))) {
        return null;
      }
      node = parse(comp(slice(toks, 2, null), function (t, out) { out.push(((t === "?") ? "x" : t)); }));
      if ((node === null)) {
        return null;
      }
      [a, b, c] = iter([value(node, 0.0), value(node, 1.0), value(node, 2.0)]);
      if (((a === null) || (b === null) || (c === null) || (num(Math.abs(num(add(sub(c, mul(2, b)), a)))) > num(1e-09)))) {
        return null;
      }
      return [a, sub(b, a)];
    }
    _COND_N = "-?\\s*\\d+(?:[.,]\\d+)?(?:\\s*/\\s*\\d+)?";
    _COND = add(add(add(add(add(add("(?:", _COND_N), "\\s*(?:<=|<)\\s*x\\s*(?:<=|<)\\s*"), _COND_N), "|x\\s*(?:<=|>=|<|>|=|khac)\\s*"), _COND_N), ")");
    function _cond_num(s) {
      let a, b;
      s = call(re.sub("\\s", "", s), "replace", ",", ".");
      if ((has(s, "/"))) {
        [a, b] = iter(call(s, "split", "/"));
        return (truthy(pyfloat(b)) ? div(pyfloat(a), pyfloat(b)) : 0.0);
      }
      return pyfloat(s);
    }
    function _cond_span(c) {
      let m, v, op;
      m = re.match(add(add(add(add("(", _COND_N), ")\\s*(<=|<)\\s*x\\s*(<=|<)\\s*("), _COND_N), ")"), c);
      if (truthy(m)) {
        return [_cond_num(call(m, "group", 1)), _cond_num(call(m, "group", 4)), (call(m, "group", 2) === "<="), (call(m, "group", 3) === "<="), null];
      }
      m = re.match(add(add("x\\s*(<=|>=|<|>|=|khac)\\s*(", _COND_N), ")"), c);
      [v, op] = iter([_cond_num(call(m, "group", 2)), call(m, "group", 1)]);
      if ((op === "=")) {
        return [v, v, true, true, null];
      }
      if ((op === "khac")) {
        return [(-1000000000.0), 1000000000.0, false, false, v];
      }
      return ((at(op, 0) === ">") ? [v, 1000000000.0, (op === ">="), false, null] : [(-1000000000.0), v, false, (op === "<="), null]);
    }
    function _pieces(text) {
      let t, out_, start, wide, m, chunk, cut, toks, node;
      t = re.sub("\\\\(?:begin|end)\\s*\\{[a-z]+\\*?\\}(?:\\s*\\{[lcr|]*\\})?", " ", call(latex(text), "replace", "\n", " ; "));
      t = re.sub("\\\\\\\\|&", " ; ", t);
      t = call(call(call(call(call(plain(t), "replace", "\u2264", "<="), "replace", "\u2265", ">="), "replace", "\\leq", "<="), "replace", "\\geq", ">="), "replace", "\\le", "<=");
      t = call(call(call(call(call(t, "replace", "\\ge", ">="), "replace", "\\neq", " khac "), "replace", "\\ne", " khac "), "replace", "\u2212", "-"), "replace", "\u2013", "-");
      [out_, start, wide] = iter([[], 0, 0]);
      for (const it675 of iter(re.finditer(add(add("[;,(]?\\s*\\b(?:khi|neu|voi)\\s*(?:moi\\s+)?(", _COND), ")\\s*\\)?"), t)).slice()) {
        m = it675;
        chunk = slice(t, start, call(m, "start"));
        start = call(m, "end");
        cut = comp(re.finditer("(?:\\by|\\b[a-z]\\s*\\(\\s*x\\s*\\))\\s*=", chunk), function (k, out) { out.push(call(k, "end")); });
        if (truthy(cut)) {
          chunk = slice(chunk, at(cut, (-1)), null);
        } else {
          if (!truthy(out_)) {
            continue;
          }
        }
        chunk = re.sub("^(?:[\\s{;,.\\\\]|\\bva\\b)+|[\\s;,]+$", "", chunk);
        if (truthy(or(!truthy(chunk), () => re.search("[<>=;]|[a-z]{5,}", chunk)))) {
          continue;
        }
        toks = comp(runs(add("y = ", chunk)), function (r, out) { if (!(eq(slice(r, null, 2), ["y", "="]))) return; out.push(r); });
        node = (((iter(toks).length === 1) && (!has(at(toks, 0), "?"))) ? parse(slice(at(toks, 0), 2, null)) : null);
        call(out_, "append", [(((node === null) || !truthy(uses(node, ["y"]))) ? node : null), _cond_span(call(m, "group", 1))]);
        if (Array.isArray(wide)) wide.push(...iter(((num(at(at(at(out_, (-1)), 1), 0)) < num(at(at(at(out_, (-1)), 1), 1))) ? 1 : 0)));
        else wide = add(wide, ((num(at(at(at(out_, (-1)), 1), 0)) < num(at(at(at(out_, (-1)), 1), 1))) ? 1 : 0));
      }
      return (truthy(and((num(iter(out_).length) > num(1)), () => wide)) ? out_ : []);
    }
    function _piecewise(parts) {
      let need, hot, trig, f, s, ends, tops, half, limit, scene, dots, rings, lo, hi, poles, v, closed, y;
      if (iter(comp(parts, function (p, out) { out.push((at(p, 0) === null)); })).some(truthy)) {
        return null;
      }
      [need, hot, trig] = iter([[2.4], [], iter(comp(parts, function (p, out) { out.push(uses(at(p, 0), ["sin", "cos", "tan", "cot"])); })).some(truthy)]);
      for (const it698 of iter(parts).slice()) {
        [f, s] = iter(it698);
        const g = ((f, s) => function (x) {
          return ((num(at(s, 0)) <= num(x) && num(x) <= num(at(s, 1))) ? value(f, x) : null);
        })(f, s);
        ends = comp([at(s, 0), at(s, 1), at(s, 4)], function (v, out) { if (!((v !== null) && (num(Math.abs(num(v))) < num(60)))) return; out.push(v); });
        if (Array.isArray(need)) need.push(...iter(comp(ends, function (v, out) { out.push(add(Math.abs(num(v)), 2.0)); })));
        else need = add(need, comp(ends, function (v, out) { out.push(add(Math.abs(num(v)), 2.0)); }));
        tops = comp(slice(_extrema(g, (-10.0), 10.0), null, 4), function (p, out) { out.push(p); });
        if (Array.isArray(need)) need.push(...iter(add(comp(slice(_roots(g, (-10.0), 10.0), null, 4), function (r, out) { out.push(add(Math.abs(num(r)), 1)); }), comp(tops, function (p, out) { out.push(add(Math.abs(num(at(p, 0))), 1)); }))));
        else need = add(need, add(comp(slice(_roots(g, (-10.0), 10.0), null, 4), function (r, out) { out.push(add(Math.abs(num(r)), 1)); }), comp(tops, function (p, out) { out.push(add(Math.abs(num(at(p, 0))), 1)); })));
        if (Array.isArray(need)) need.push(...iter(comp(_poles(f, pick([(-60.0), at(s, 0)], null, 1, undefined), pick([60.0, at(s, 1)], null, -1, undefined)), function (p, out) { out.push(add(Math.abs(num(p)), 2)); })));
        else need = add(need, comp(_poles(f, pick([(-60.0), at(s, 0)], null, 1, undefined), pick([60.0, at(s, 1)], null, -1, undefined)), function (p, out) { out.push(add(Math.abs(num(p)), 2)); }));
        if (Array.isArray(hot)) hot.push(...iter(add(add(comp(ends, function (v, out) { out.push(value(f, v)); }), comp(tops, function (p, out) { out.push(at(p, 1)); })), [((num(at(s, 0)) <= num(0) && num(0) <= num(at(s, 1))) ? value(f, 0.0) : 0.0)])));
        else hot = add(hot, add(add(comp(ends, function (v, out) { out.push(value(f, v)); }), comp(tops, function (p, out) { out.push(at(p, 1)); })), [((num(at(s, 0)) <= num(0) && num(0) <= num(at(s, 1))) ? value(f, 0.0) : 0.0)]));
      }
      half = pick([3.0, mul(pick(need, null, 1, undefined), 1.15), (truthy(trig) ? mul(2, math.pi) : 0.0)], null, 1, undefined);
      limit = pick([half, mul(1.35, pick(add([0.0], comp(hot, function (v, out) { if (!((v !== null) && (num(Math.abs(num(v))) < num(5000)))) return; out.push(Math.abs(num(v))); })), null, 1, undefined))], null, 1, undefined);
      scene = _blank();
      [dots, rings] = iter([[], []]);
      for (const it711 of iter(parts).slice()) {
        [f, s] = iter(it711);
        const g = ((f) => function (x) {
          return value(f, x);
        })(f);
        if ((eq(at(s, 0), at(s, 1)))) {
          if ((g(at(s, 0)) !== null)) {
            call(dots, "append", [at(s, 0), g(at(s, 0))]);
          }
          continue;
        }
        [lo, hi] = iter([pick([(-num(half)), at(s, 0)], null, 1, undefined), pick([half, at(s, 1)], null, -1, undefined)]);
        poles = _poles(f, lo, hi);
        if (Array.isArray(at(scene, "curves"))) at(scene, "curves").push(...iter(_clip_runs(g, lo, hi, limit, poles, 240)));
        else put(scene, "curves", add(at(scene, "curves"), _clip_runs(g, lo, hi, limit, poles, 240)));
        _asymptotes(scene, [poles], [], half, limit);
        for (const it722 of iter([[at(s, 0), at(s, 2)], [at(s, 1), at(s, 3)], [at(s, 4), false]]).slice()) {
          [v, closed] = iter(it722);
          if (((v === null) || (num(Math.abs(num(v))) >= num(half)) || iter(comp(poles, function (p, out) { out.push((num(Math.abs(num(sub(p, v)))) < num(1e-06))); })).some(truthy))) {
            continue;
          }
          y = g(v);
          if ((y === null)) {
            y = ((eq(v, at(s, 0))) ? g(add(v, 1e-07)) : g(sub(v, 1e-07)));
          }
          if (((y !== null) && (num(Math.abs(num(y))) <= num(limit)))) {
            call((truthy(closed) ? dots : rings), "append", [v, _snap(y)]);
          }
        }
      }
      if (!truthy(at(scene, "curves"))) {
        return null;
      }
      put(scene, "dots", dots);
      put(scene, "rings", comp(rings, function (r, out) { if (!iter(comp(dots, function (d, out) { out.push((num(add(Math.abs(num(sub(at(r, 0), at(d, 0)))), Math.abs(num(sub(at(r, 1), at(d, 1)))))) > num(1e-06))); })).every(truthy)) return; out.push(r); }));
      for (const it734 of iter(add(dots, at(scene, "rings"))).slice()) {
        [v, y] = iter(it734);
        _guide(scene, v, y);
      }
      _frame(scene, half, [], false);
      put(at(scene, "axes"), "free", 1);
      if (truthy(trig)) {
        put(at(scene, "axes"), "pi", 1);
      }
      return scene;
    }
    function _relations(text) {
      let funcs, verts, others, skipped, last, toks, along, at_, k, i, start, stop, left, right, rel, b, a, cut, p;
      [funcs, verts, others] = iter([[], [], []]);
      [skipped, last] = iter([0, null]);
      if (truthy(_pieces(text))) {
        return [funcs, verts, others, 1];
      }
      for (const it749 of iter(runs(text)).slice()) {
        toks = it749;
        if ((has(toks, "?"))) {
          along = _moving(toks, "y");
          if (truthy(and(last, () => along))) {
            call(others, "append", ["=", ["-", ["*", ["n", at(last, 1)], ["-", ["y"], ["n", at(along, 0)]]], ["*", ["n", at(along, 1)], ["-", ["x"], ["n", at(last, 0)]]]]]);
            last = null;
            continue;
          }
          last = _moving(toks, "x");
          if ((iter(comp(slice(toks, 1, null), function (t, out) { out.push((has(_RELS, t))); })).some(truthy) && ((has(toks, "y")) || ((last === null) && (has(toks, "x")))))) {
            skipped = add(skipped, 1);
          }
          continue;
        }
        if (truthy(and(last, () => _moving(toks, "y")))) {
          call(others, "append", ["=", ["-", ["y"], ["n", at(_moving(toks, "y"), 0)]]]);
          last = null;
          continue;
        }
        last = _moving(toks, "x");
        if (truthy(last)) {
        }
        at_ = comp(iter(toks).map((v, i) => [i, v]), function ([i, t], out) { if (!(has(_RELS, t))) return; out.push(i); });
        for (const it769 of iter(iter(at_).map((v, i) => [i, v])).slice()) {
          [k, i] = iter(it769);
          start = (truthy(k) ? add(at(at_, sub(k, 1)), 1) : 0);
          stop = ((num(add(k, 1)) < num(iter(at_).length)) ? at(at_, add(k, 1)) : iter(toks).length);
          [left, right, rel] = iter([slice(toks, start, i), slice(toks, add(i, 1), stop), at(toks, i)]);
          if ((!truthy(left) || !truthy(right))) {
            continue;
          }
          b = parse(right);
          a = null;
          for (const it777 of iter(range(iter(left).length)).slice()) {
            cut = it777;
            p = new _Parser(slice(left, cut, null));
            try {
              a = call(p, "expr");
            } catch (err) {
              if (!(err instanceof Error)) throw err;
              a = null;
            }
            if (((a !== null) && (eq(p.i, sub(iter(left).length, cut))))) {
              break;
            }
            a = null;
          }
          if (((a === null) || (b === null))) {
            continue;
          }
          if (((rel === "=") && (eq(a, ["y"])) && !truthy(uses(b, ["y"])))) {
            if (iter(comp(funcs, function (f, out) { out.push((!eq(b, f))); })).every(truthy)) {
              call(funcs, "append", b);
            }
          } else {
            if (((rel === "=") && (eq(a, ["x"])) && !truthy(uses(b, ["x", "y"])))) {
              call(verts, "append", value(b, 0.0));
            } else {
              if (truthy(or(uses(a, ["x", "y"]), () => uses(b, ["x", "y"])))) {
                call(others, "append", [rel, ["-", a, b]]);
              }
            }
          }
        }
      }
      return [funcs, verts, others, skipped];
    }
    function _conic(node) {
      let vals, f0, a, d, c, e, x, y, v;
      function g(x, y) {
        return value(node, x, y);
      }
      vals = [g(0, 0), g(1, 0), g((-1), 0), g(0, 1), g(0, (-1))];
      if (iter(comp(vals, function (v, out) { out.push((v === null)); })).some(truthy)) {
        return null;
      }
      f0 = at(vals, 0);
      [a, d] = iter([sub(div(add(at(vals, 1), at(vals, 2)), 2.0), f0), div(sub(at(vals, 1), at(vals, 2)), 2.0)]);
      [c, e] = iter([sub(div(add(at(vals, 3), at(vals, 4)), 2.0), f0), div(sub(at(vals, 3), at(vals, 4)), 2.0)]);
      for (const it808 of iter([[2.0, 3.0], [(-1.5), 2.5], [3.0, (-1.0)], [0.7, 0.3]]).slice()) {
        [x, y] = iter(it808);
        v = g(x, y);
        if (((v === null) || (num(Math.abs(num(sub(v, add(add(add(add(mul(mul(a, x), x), mul(mul(c, y), y)), mul(d, x)), mul(e, y)), f0))))) > num(1e-06)))) {
          return null;
        }
      }
      return iter(comp([a, c, d, e, f0], function (v, out) { out.push(add(div(math.floor(add(mul(v, 1000000000.0), 0.5)), 1000000000.0), 0.0)); })).slice();
    }
    function _ring(cx, cy, rx_, ry, start = 0.0, sweep = 360.0, steps = 72) {
      let out_, i, t;
      out_ = [];
      for (const it817 of iter(range(add(steps, 1))).slice()) {
        i = it817;
        t = math.radians(add(start, div(mul(sweep, i), steps)));
        call(out_, "append", [add(cx, mul(rx_, math.cos(t))), add(cy, mul(ry, math.sin(t)))]);
      }
      return out_;
    }
    function _conic_curves(con, half) {
      let a, c, d, e, f0, cx, cy, k, p, q, rx_, ry, r1, r2, out_, s, run, i, t, ch, sh, y;
      [a, c, d, e, f0] = iter(con);
      if (truthy(and(a, () => c))) {
        [cx, cy] = iter([add(div((-num(d)), mul(2, a)), 0.0), add(div((-num(e)), mul(2, c)), 0.0)]);
        k = sub(add(mul(mul(a, cx), cx), mul(mul(c, cy), cy)), f0);
        if ((num(Math.abs(num(k))) < num(1e-12))) {
          return null;
        }
        [p, q] = iter([div(k, a), div(k, c)]);
        if (((num(p) > num(0)) && (num(q) > num(0)))) {
          [rx_, ry] = iter([math.sqrt(p), math.sqrt(q)]);
          return [[_ring(cx, cy, rx_, ry)], [cx, cy], pick([rx_, ry], null, 1, undefined)];
        }
        if ((num(mul(p, q)) < num(0))) {
          [r1, r2] = iter([math.sqrt(Math.abs(num(p))), math.sqrt(Math.abs(num(q)))]);
          out_ = [];
          for (const it838 of iter([1, (-1)]).slice()) {
            s = it838;
            run = [];
            for (const it840 of iter(range((-30), 31)).slice()) {
              i = it840;
              t = div(i, 15.0);
              [ch, sh] = iter([div(add(math.exp(t), math.exp((-num(t)))), 2.0), div(sub(math.exp(t), math.exp((-num(t)))), 2.0)]);
              call(run, "append", ((num(p) > num(0)) ? [add(cx, mul(mul(s, r1), ch)), add(cy, mul(r2, sh))] : [add(cx, mul(r1, sh)), add(cy, mul(mul(s, r2), ch))]));
            }
            call(out_, "append", run);
          }
          return [out_, [cx, cy], mul(3, pick([r1, r2], null, 1, undefined))];
        }
        return null;
      }
      if (truthy(and(c, () => and(d, () => !truthy(a))))) {
        run = [];
        for (const it849 of iter(range((-40), 41)).slice()) {
          i = it849;
          y = div(mul(half, i), 40.0);
          call(run, "append", [div((-num(add(add(mul(mul(c, y), y), mul(e, y)), f0))), d), y]);
        }
        run = comp(run, function (p, out) { if (!(num(Math.abs(num(at(p, 0)))) <= num(mul(2, half)))) return; out.push(p); });
        return ((num(iter(run).length) > num(2)) ? [[run], [0.0, 0.0], half] : null);
      }
      return null;
    }
    function _names_after(chunk) {
      let m;
      m = re.match("\\s*(?:diem\\s+)?([A-Z](?:\\s*(?:,|va|;)\\s*[A-Z])*)(?![A-Za-z(])", chunk);
      return (truthy(m) ? re.findall("[A-Z]", re.sub("\\bva\\b", ",", call(m, "group", 1))) : []);
    }
    function _roles(text) {
      let t, out_, m, names, roles, n, r;
      t = plain(text);
      out_ = new Map([["ox", []], ["oy", []], ["dinh", []], ["giao", []]]);
      function put_(role, names) {
        let n;
        for (const it870 of iter(names).slice()) {
          n = it870;
          if (((!has(at(out_, role), n)) && (n !== "O"))) {
            call(at(out_, role), "append", n);
          }
        }
        return null;
      }
      function axis(chunk) {
        let got;
        got = comp(re.finditer("(?:truc\\s+)?(?:Ox|Oy|ox|oy|hoanh|tung)\\b(?!y)", chunk), function (m, out) { out.push([call(m, "start"), (truthy(re.match("(?:truc\\s+)?(?:Ox|ox|hoanh)", call(m, "group", 0))) ? "ox" : "oy")]); });
        return comp(got, function ([_p, r], out) { out.push(r); });
      }
      for (const it878 of iter(re.finditer("([A-Z](?:\\s*(?:,|va)\\s*[A-Z])*)\\s+(?:lan luot\\s+)?la\\s+(?:cac\\s+|hai\\s+|toa do\\s+)*(giao\\s*diem|dinh|diem cuc|cuc tri)((?:(?!\\b[A-Z]\\s+la\\b)[^.;?]){0,90})", t)).slice()) {
        m = it878;
        names = re.findall("[A-Z]", re.sub("\\bva\\b", ",", call(m, "group", 1)));
        if ((call(m, "group", 2) !== "giao diem")) {
          put_("dinh", names);
          continue;
        }
        roles = axis(call(m, "group", 3));
        if (((num(iter(roles).length) >= num(2)) && (num(iter(names).length) >= num(2)))) {
          for (const it886 of iter(zip(names, roles)).slice()) {
            [n, r] = iter(it886);
            put_(r, [n]);
          }
        } else {
          if (truthy(roles)) {
            put_(at(roles, 0), names);
          } else {
            put_("giao", names);
          }
        }
      }
      for (const it892 of iter(re.finditer("\\b(?:cat|giao)\\b([^.;?]{0,60}?)\\b(?:tai|o)\\b(?=([^.;?]{0,40}))", t)).slice()) {
        m = it892;
        [roles, names] = iter([axis(call(m, "group", 1)), _names_after(call(m, "group", 2))]);
        if (truthy(names)) {
          put_((truthy(roles) ? at(roles, 0) : "giao"), names);
        }
      }
      for (const it896 of iter(re.finditer("\\b(?:dinh|cuc dai|cuc tieu)\\b\\s*(?:la\\s+)?", t)).slice()) {
        m = it896;
        put_("dinh", _names_after(slice(t, call(m, "end"), add(call(m, "end"), 24))));
      }
      return out_;
    }
    function _clip_runs(f, lo, hi, limit, poles, steps) {
      let out_, cur, step_, px, py_, i, x, y, jump, p, yy, e, ye, k;
      [out_, cur] = iter([[], []]);
      function close() {
        if ((num(iter(cur).length) >= num(2))) {
          call(out_, "append", iter(cur).slice());
        }
        cur.length = 0;
        return null;
      }
      function edge(x0, x1) {
        let _, m;
        for (const it912 of iter(range(40)).slice()) {
          _ = it912;
          m = div(add(x0, x1), 2.0);
          if ((f(m) === null)) {
            x1 = m;
          } else {
            x0 = m;
          }
        }
        return x0;
      }
      step_ = div(sub(hi, lo), pyfloat(steps));
      [px, py_] = iter([null, null]);
      for (const it921 of iter(range(add(steps, 1))).slice()) {
        i = it921;
        x = ((eq(i, steps)) ? hi : div(math.floor(add(mul(add(lo, mul(step_, i)), 1000000.0), 0.5)), 1000000.0));
        y = f(x);
        jump = ((px !== null) && iter(comp(poles, function (p, out) { out.push((num(px) < num(p) && num(p) < num(x))); })).some(truthy));
        if (truthy(or(jump, () => iter(comp(poles, function (p, out) { out.push((num(Math.abs(num(sub(p, x)))) < num(1e-09))); })).some(truthy)))) {
          if (truthy(and(cur, () => and((num(Math.abs(num(at(at(cur, (-1)), 1)))) < num(limit)), () => (px !== null))))) {
            p = pick(comp(poles, function (q, out) { if (!(num(q) >= num(px))) return; out.push(q); }), null, -1, x);
            yy = f(sub(p, mul(1e-07, pick([1.0, Math.abs(num(p))], null, 1, undefined))));
            if (((yy !== null) && (num(Math.abs(num(yy))) > num(limit)))) {
              call(cur, "append", [sub(p, mul(sub(p, px), 0.02)), ((num(yy) > num(0)) ? limit : (-num(limit)))]);
            }
          }
          close();
          if (truthy(and((y !== null), () => and((num(Math.abs(num(y))) < num(limit)), () => jump)))) {
            p = pick(comp(poles, function (q, out) { if (!(num(q) < num(x))) return; out.push(q); }), null, 1, undefined);
            yy = f(add(p, mul(1e-07, pick([1.0, Math.abs(num(p))], null, 1, undefined))));
            if (((yy !== null) && (num(Math.abs(num(yy))) > num(limit)))) {
              call(cur, "append", [add(p, mul(sub(x, p), 0.02)), ((num(yy) > num(0)) ? limit : (-num(limit)))]);
            }
          }
          if (iter(comp(poles, function (p, out) { out.push((num(Math.abs(num(sub(p, x)))) < num(1e-09))); })).some(truthy)) {
            [px, py_] = iter([x, null]);
            continue;
          }
        } else {
          if (((px !== null) && (y === null) && (py_ !== null) && (num(Math.abs(num(py_))) <= num(limit)))) {
            e = edge(px, x);
            ye = f(e);
            if (((num(sub(e, px)) > num(1e-09)) && (ye !== null))) {
              call(cur, "append", [e, pick([(-num(limit)), pick([limit, ye], null, -1, undefined)], null, 1, undefined)]);
            }
          } else {
            if (((px !== null) && (y !== null) && (py_ === null))) {
              e = edge(x, px);
              ye = f(e);
              if (((num(sub(x, e)) > num(1e-09)) && (ye !== null) && (num(Math.abs(num(y))) <= num(limit)))) {
                call(cur, "append", [e, pick([(-num(limit)), pick([limit, ye], null, -1, undefined)], null, 1, undefined)]);
              }
            }
          }
        }
        if ((y === null)) {
          close();
        } else {
          if ((num(Math.abs(num(y))) > num(limit))) {
            if (truthy(and(cur, () => and((py_ !== null), () => and((num(Math.abs(num(py_))) <= num(limit)), () => !truthy(jump)))))) {
              k = div(sub(((num(y) > num(0)) ? limit : (-num(limit))), py_), sub(y, py_));
              call(cur, "append", [add(px, mul(sub(x, px), k)), ((num(y) > num(0)) ? limit : (-num(limit)))]);
            }
            close();
          } else {
            if ((!truthy(cur) && (px !== null) && (py_ !== null) && (num(Math.abs(num(py_))) > num(limit)) && !truthy(jump))) {
              k = div(sub(((num(py_) > num(0)) ? limit : (-num(limit))), y), sub(py_, y));
              call(cur, "append", [add(x, mul(sub(px, x), k)), ((num(py_) > num(0)) ? limit : (-num(limit)))]);
            }
            call(cur, "append", [x, y]);
          }
        }
        [px, py_] = iter([x, y]);
      }
      close();
      return out_;
    }
    function _half_plane(poly, con) {
      let _a, _c, d, e, f0, out_, i, p, q, u, v, k;
      [_a, _c, d, e, f0] = iter(con);
      out_ = [];
      for (const it971 of iter(range(iter(poly).length)).slice()) {
        i = it971;
        [p, q] = iter([at(poly, i), at(poly, mod(add(i, 1), iter(poly).length))]);
        [u, v] = iter([add(add(mul(d, at(p, 0)), mul(e, at(p, 1))), f0), add(add(mul(d, at(q, 0)), mul(e, at(q, 1))), f0)]);
        if ((num(u) <= num(0))) {
          call(out_, "append", p);
        }
        if ((num(mul(u, v)) < num(0))) {
          k = div(u, sub(u, v));
          call(out_, "append", [add(at(p, 0), mul(k, sub(at(q, 0), at(p, 0)))), add(at(p, 1), mul(k, sub(at(q, 1), at(p, 1))))]);
        }
      }
      return out_;
    }
    function _line_of(con) {
      let _a, _c, d, e, f0;
      [_a, _c, d, e, f0] = iter(con);
      if ((num(Math.abs(num(e))) < num(1e-12))) {
        return [null, add(div((-num(f0)), d), 0.0)];
      }
      return [["+", ["*", ["n", add(div((-num(d)), e), 0.0)], ["x"]], ["n", add(div((-num(f0)), e), 0.0)]], null];
    }
    function _read_graph(text) {
      let low, figure_plot, funcs, verts, others, skipped, plot, points, conics, region, want_region, rel, node, con, f, v, more, rings;
      low = call(plain(text), "lower");
      if (truthy(re.search("o\\s*x\\s*y\\s*z", low))) {
        return [[], [], [], [], [], low, 0];
      }
      figure_plot = G;
      text = call(figure_plot, "prepare", text);
      [funcs, verts, others, skipped] = iter(_relations(text));
      plot = (truthy(call(_PLOT, "search", low)) || (num(iter(low).length) <= num(40)));
      points = _points_xy(text);
      if (!truthy(plot)) {
        [funcs, others, verts] = iter([comp(funcs, function (f, out) { if (!truthy(uses(f, ["x"]))) return; out.push(f); }), [], []]);
      }
      if ((!truthy(plot) && !truthy(funcs))) {
        [points, others, verts] = iter([[], [], []]);
      }
      if (truthy(and(verts, () => !truthy(or(funcs, () => or(others, () => or(points, () => re.search("duong thang\\s*(?:\\(?d\\)?\\s*:?\\s*)?x\\s*=", low)))))))) {
        verts = [];
      }
      [conics, region] = iter([[], []]);
      want_region = truthy(re.search("\\bmien\\b|bat phuong trinh|\\bnghiem\\b", low));
      for (const it1007 of iter(others).slice()) {
        [rel, node] = iter(it1007);
        con = _conic(node);
        if (((con === null) || !truthy(or(at(con, 0), () => or(at(con, 1), () => or(at(con, 2), () => at(con, 3))))))) {
          continue;
        }
        if ((rel === "=")) {
          if (truthy(or(at(con, 0), () => at(con, 1)))) {
            if (truthy(and(at(con, 0), () => and(!truthy(at(con, 1)), () => at(con, 3))))) {
              call(funcs, "append", ["/", ["neg", ["+", ["*", ["n", at(con, 0)], ["^", ["x"], ["n", 2.0]]], ["+", ["*", ["n", at(con, 2)], ["x"]], ["n", at(con, 4)]]]], ["n", at(con, 3)]]);
            } else {
              call(conics, "append", con);
            }
          } else {
            [f, v] = iter(_line_of(con));
            if ((f !== null)) {
              call(funcs, "append", f);
            } else {
              call(verts, "append", v);
            }
          }
        } else {
          if (truthy(and(want_region, () => or(!truthy(or(at(con, 0), () => at(con, 1))), () => or(and(at(con, 3), () => and(at(con, 0), () => !truthy(at(con, 1)))), () => (eq(at(con, 0), at(con, 1)))))))) {
            call(region, "append", [((at(rel, 0) === "<") ? con : iter(comp(con, function (v, out) { out.push(add((-num(v)), 0.0)); })).slice()), (iter(rel).length === 1)]);
          }
        }
      }
      if (truthy(and(plot, () => !truthy(region)))) {
        [more, verts, rings] = iter(call(figure_plot, "extra", text, low, funcs, verts, points));
        [funcs, conics] = iter([add(funcs, more), add(conics, rings)]);
        skipped = (truthy(and(more, () => !truthy(re.search("tiep tuyen", low)))) ? 0 : skipped);
      }
      return [funcs, verts, conics, region, points, low, skipped];
    }
    function _half(funcs, verts, conics, points, region) {
      let top, need, i, f, near, far, h, con, got, _strict, x0, k;
      top = 12.0;
      if (iter(comp(funcs, function (f, out) { out.push(uses(f, ["sin", "cos", "tan", "cot"])); })).some(truthy)) {
        return [mul(2, math.pi), true];
      }
      need = [2.4];
      for (const it1039 of iter(iter(funcs).map((v, i) => [i, v])).slice()) {
        [i, f] = iter(it1039);
        const g = ((f) => function (x) {
          return value(f, x);
        })(f);
        const flat = ((g) => function (x) {
          return iter(comp([g(sub(x, 0.4)), g(x), g(add(x, 0.4))], function (v, out) { out.push((num(Math.abs(num(((v !== null) ? v : 1.0)))) < num(1e-06))); })).every(truthy);
        })(g);
        if (truthy(uses(f, ["x"]))) {
          near = add(comp(slice(comp(_roots(g, (-10.0), 10.0), function (q, out) { if (!!truthy(flat(q))) return; out.push(q); }), null, 6), function (r, out) { out.push(Math.abs(num(r))); }), comp(slice(comp(_extrema(g, (-10.0), 10.0), function (q, out) { if (!!truthy(flat(at(q, 0)))) return; out.push(q); }), null, 6), function (p, out) { out.push(Math.abs(num(at(p, 0)))); }));
          if ((!truthy(near) && !truthy(uses(f, ["/", "ln", "log", "sqrt", "^"])))) {
            near = comp(slice(_roots(g, (-60.0), 60.0), null, 2), function (r, out) { out.push(Math.abs(num(r))); });
          }
          if (Array.isArray(need)) need.push(...iter(comp(near, function (v, out) { out.push(add(v, 1)); })));
          else need = add(need, comp(near, function (v, out) { out.push(add(v, 1)); }));
          if (Array.isArray(need)) need.push(...iter(comp(_holes(f, (-11.0), 11.0), function (p, out) { if (!(num(Math.abs(num(at(p, 1)))) < num(11))) return; out.push(add(pick([Math.abs(num(at(p, 0))), Math.abs(num(at(p, 1)))], null, 1, undefined), 1)); })));
          else need = add(need, comp(_holes(f, (-11.0), 11.0), function (p, out) { if (!(num(Math.abs(num(at(p, 1)))) < num(11))) return; out.push(add(pick([Math.abs(num(at(p, 0))), Math.abs(num(at(p, 1)))], null, 1, undefined), 1)); }));
        }
        far = comp(_poles(f, (-200.0), 200.0), function (p, out) { out.push(mul(Math.abs(num(p)), 1.3)); });
        if (Array.isArray(need)) need.push(...iter(comp(far, function (v, out) { out.push(pick([v, add(div(v, 1.3), 2)], null, 1, undefined)); })));
        else need = add(need, comp(far, function (v, out) { out.push(pick([v, add(div(v, 1.3), 2)], null, 1, undefined)); }));
        top = pick(add(add([top], far), comp(need, function (v, out) { if (!((num(v) < num(61)) && (num(v) > num(11)))) return; out.push(add(v, 1)); })), null, 1, undefined);
        for (const it1055 of iter(slice(funcs, add(i, 1), null)).slice()) {
          h = it1055;
          if (Array.isArray(need)) need.push(...iter(comp(_roots(_minus(f, h), (-10.0), 10.0), function (r, out) { out.push(add(Math.abs(num(r)), 0.8)); })));
          else need = add(need, comp(_roots(_minus(f, h), (-10.0), 10.0), function (r, out) { out.push(add(Math.abs(num(r)), 0.8)); }));
        }
        if (truthy(uses(f, ["ln", "log", "sqrt"]))) {
          call(need, "append", 5.0);
        }
      }
      for (const it1059 of iter(conics).slice()) {
        con = it1059;
        got = _conic_curves(con, 4.0);
        if (truthy(got)) {
          call(need, "append", add(add(pick([Math.abs(num(at(at(got, 1), 0))), Math.abs(num(at(at(got, 1), 1)))], null, 1, undefined), at(got, 2)), 0.8));
        }
      }
      for (const it1063 of iter(region).slice()) {
        [con, _strict] = iter(it1063);
        if (truthy(at(con, 0))) {
          got = (truthy(at(con, 1)) ? _conic_curves(con, 4.0) : null);
          f = (truthy(at(con, 1)) ? null : _parabola(con));
          if (Array.isArray(need)) need.push(...iter((truthy(got) ? [add(add(pick([Math.abs(num(at(at(got, 1), 0))), Math.abs(num(at(at(got, 1), 1)))], null, 1, undefined), at(got, 2)), 1.5)] : [])));
          else need = add(need, (truthy(got) ? [add(add(pick([Math.abs(num(at(at(got, 1), 0))), Math.abs(num(at(at(got, 1), 1)))], null, 1, undefined), at(got, 2)), 1.5)] : []));
          if (truthy(f)) {
            x0 = div((-num(at(con, 2))), mul(2, at(con, 0)));
            if (Array.isArray(need)) need.push(...iter([4.0, add(Math.abs(num(x0)), 2), pick([10.0, add(Math.abs(num(value(f, x0))), 3)], null, -1, undefined)]));
            else need = add(need, [4.0, add(Math.abs(num(x0)), 2), pick([10.0, add(Math.abs(num(value(f, x0))), 3)], null, -1, undefined)]);
            if (Array.isArray(need)) need.push(...iter(comp(_roots(((f) => function (x) { return value(f, x); })(f), (-10.0), 10.0), function (r, out) { out.push(add(Math.abs(num(r)), 1.5)); })));
            else need = add(need, comp(_roots(((f) => function (x) { return value(f, x); })(f), (-10.0), 10.0), function (r, out) { out.push(add(Math.abs(num(r)), 1.5)); }));
          }
          continue;
        }
        for (const it1073 of iter([at(con, 2), at(con, 3)]).slice()) {
          k = it1073;
          if ((num(Math.abs(num(k))) > num(1e-12))) {
            call(need, "append", pick([10.0, add(Math.abs(num(div(at(con, 4), k))), 1.5)], null, -1, undefined));
          }
        }
      }
      if (Array.isArray(need)) need.push(...iter(add(comp(verts, function (v, out) { out.push(add(Math.abs(num(v)), 1)); }), comp(points, function (p, out) { out.push(add(Math.abs(num(at(p, 1))), 0.8)); }))));
      else need = add(need, add(comp(verts, function (v, out) { out.push(add(Math.abs(num(v)), 1)); }), comp(points, function (p, out) { out.push(add(Math.abs(num(at(p, 1))), 0.8)); })));
      return [pick([3.0, pick([top, mul(pick(need, null, 1, undefined), 1.15)], null, -1, undefined)], null, 1, undefined), false];
    }
    function _minus(f, h) {
      function g(x) {
        let a, b;
        [a, b] = iter([value(f, x), value(h, x)]);
        return (((a === null) || (b === null)) ? null : sub(a, b));
      }
      return g;
    }
    function _guide(scene, x, y) {
      if (((num(Math.abs(num(x))) > num(1e-09)) && (num(Math.abs(num(y))) > num(1e-09)))) {
        call(at(scene, "dashes"), "append", [[x, y], [x, 0.0]]);
        call(at(scene, "dashes"), "append", [[x, y], [0.0, y]]);
      }
      return null;
    }
    function _plain_spans(t) {
      let figure_plot;
      figure_plot = G;
      function pi(m) {
        let k, top, low;
        k = call(m, "group", 1);
        top = ((!has(["", "-"], k)) ? pyfloat(call(k, "replace", ",", ".")) : (truthy(k) ? (-1.0) : 1.0));
        low = (truthy(call(m, "group", 2)) ? pyfloat(call(m, "group", 2)) : 1.0);
        return (truthy(low) ? call(figure_plot, "_long", div(mul(top, math.pi), low)) : call(m, "group", 0));
      }
      function degrees(m) {
        return mod("x tu %s den %s", [call(figure_plot, "_long", div(mul(pyfloat(call(m, "group", 1)), math.pi), 180.0)), call(figure_plot, "_long", div(mul(pyfloat(call(m, "group", 2)), math.pi), 180.0))]);
      }
      t = re.sub("\\bx\\s*(?:chay\\s+|di\\s+)?tu\\s+(-?\\d+)\\s*(?:\\u00b0|do)\\s*den\\s+(-?\\d+)\\s*(?:\\u00b0|do)", degrees, t);
      return re.sub("(?<=[\\[(;, ])(-?\\d*(?:[.,]\\d+)?)\\s*(?:\\u03c0|pi)(?:\\s*/\\s*(\\d+))?(?=\\s*[;,\\])])", pi, t);
    }
    function _domain(text) {
      let t, m, got;
      t = _plain_spans(plain(text));
      m = re.search(add(add(add(add("\\bx\\s*(?:chay\\s+|di\\s+)?tu\\s+(", _COND_N), ")\\s+den\\s+("), _COND_N), ")"), t);
      if (truthy(and(m, () => (num(_cond_num(call(m, "group", 1))) < num(_cond_num(call(m, "group", 2))))))) {
        return [_cond_num(call(m, "group", 1)), _cond_num(call(m, "group", 2)), true, true];
      }
      m = re.search("\\bx\\s*(?:\\u2208|\\\\in\\b|thuoc)\\s*(?:nua\\s+)?(?:doan|khoang)?\\s*([\\[(].{2,24}?[\\])])", t);
      m = or(m, () => re.search("(?:(?<![A-Z])(?<![A-Z] )\\(|\\bvoi|\\btren|\\bkhi)\\s*(?:moi\\s+)?(?:nua\\s+)?(?:doan|khoang)?\\s*(\\(?\\[?\\s*(?:-?\\d+(?:[.,]\\d+)?\\s*(?:<=|<|\\u2264|\\\\leq?)\\s*x|x\\s*(?:<=|>=|<|>|\\u2264|\\u2265|\\\\[lg]eq?)|-?\\d+(?:[.,]\\d+)?\\s*;).{0,24})", t));
      if (!truthy(m)) {
        return null;
      }
      got = _intervals(call(m, "group", 1));
      return (((iter(got).length === 1) && (num(at(at(got, 0), 0)) < num(at(at(got, 0), 1)))) ? at(got, 0) : null);
    }
    function _limit_to(scene, f, span) {
      let lo, hi, runs, run, keep, x1, x2, gone, key_, v, closed, y;
      [lo, hi] = iter([at(span, 0), at(span, 1)]);
      runs = [];
      for (const it1128 of iter(at(scene, "curves")).slice()) {
        run = it1128;
        keep = comp(run, function (p, out) { if (!(num(lo) <= num(at(p, 0)) && num(at(p, 0)) <= num(hi))) return; out.push(p); });
        [x1, x2] = iter([at(at(run, 0), 0), at(at(run, (-1)), 0)]);
        if (((num(x1) < num(lo) && num(lo) < num(x2)) && (value(f, lo) !== null))) {
          keep = add([[lo, value(f, lo)]], comp(keep, function (p, out) { if (!(num(at(p, 0)) > num(lo))) return; out.push(p); }));
        }
        if (((num(x1) < num(hi) && num(hi) < num(x2)) && (value(f, hi) !== null))) {
          keep = add(comp(keep, function (p, out) { if (!(num(at(p, 0)) < num(hi))) return; out.push(p); }), [[hi, value(f, hi)]]);
        }
        if ((num(iter(keep).length) > num(1))) {
          call(runs, "append", keep);
        }
      }
      put(scene, "curves", runs);
      gone = comp(at(scene, "points"), function (n, out) { if (!!((num(lo) <= num(at(at(at(scene, "points"), n), 0)) && num(at(at(at(scene, "points"), n), 0)) <= num(hi)))) return; out.push(n); });
      put(scene, "points", new Map(comp(at(scene, "points"), function (n, out) { if (!(!has(gone, n))) return; out.push([n, at(at(scene, "points"), n)]); })));
      put(scene, "labels", comp(at(scene, "labels"), function (x, out) { if (!(!has(gone, at(x, "at")))) return; out.push(x); }));
      for (const it1141 of iter(["dots", "rings", "dashes"]).slice()) {
        key_ = it1141;
        put(scene, key_, comp(at(scene, key_), function (p, out) { if (!(num(lo) <= num(((key_ !== "dashes") ? at(p, 0) : div(add(at(at(p, 0), 0), at(at(p, 1), 0)), 2.0))) && num(((key_ !== "dashes") ? at(p, 0) : div(add(at(at(p, 0), 0), at(at(p, 1), 0)), 2.0))) <= num(hi))) return; out.push(p); }));
      }
      put(scene, "texts", comp(at(scene, "texts"), function (p, out) { if (!(num(lo) <= num(at(p, "x")) && num(at(p, "x")) <= num(hi))) return; out.push(p); }));
      for (const it1144 of iter([[lo, at(span, 2)], [hi, at(span, 3)]]).slice()) {
        [v, closed] = iter(it1144);
        y = ((num(Math.abs(num(v))) < num(100000000.0)) ? value(f, v) : null);
        if (((y === null) || !(iter(comp(runs, function (run, out) { iter([at(run, 0), at(run, (-1))]).forEach(function (q) { out.push((num(Math.abs(num(sub(at(q, 0), v)))) < num(1e-09))); }); })).some(truthy)))) {
          continue;
        }
        call(at(scene, (truthy(closed) ? "dots" : "rings")), "append", [v, y]);
      }
      return null;
    }
    function _blank() {
      return new Map([["points", new Map([])], ["segments", []], ["polygons", []], ["circles", []], ["right_angles", []], ["labels", []], ["arcs", []], ["curves", []], ["axes", null], ["parallel", []], ["equal", []], ["exact", true], ["dashes", []], ["dots", []], ["rings", []], ["fills", []], ["texts", []], ["arrows", []], ["dcurves", []]]);
    }
    function _holes(node, lo, hi) {
      let poles, out_, k, x, a, b;
      [poles, out_] = iter([_poles(node, lo, hi), []]);
      for (const it1160 of iter(_find(node, ["/"], [])).slice()) {
        k = it1160;
        if (!truthy(uses(at(k, 2), ["x"]))) {
          continue;
        }
        for (const it1163 of iter(slice(_roots(((k) => function (x) { return value(at(k, 2), x); })(k), lo, hi), null, 4)).slice()) {
          x = it1163;
          [a, b] = iter([value(node, sub(x, 1e-06)), value(node, add(x, 1e-06))]);
          if (((a !== null) && (b !== null) && (num(Math.abs(num(sub(a, b)))) < num(0.001)) && iter(comp(poles, function (p, out) { out.push((num(Math.abs(num(sub(p, x)))) > num(1e-06))); })).every(truthy))) {
            call(out_, "append", [x, _snap(div(add(a, b), 2.0))]);
          }
        }
      }
      return out_;
    }
    function _in_space(text) {
      let body;
      for (const it1172 of iter(re.findall("[A-Z]\\s*\\(([^()]*)\\)", str(or(text, () => "")))).slice()) {
        body = it1172;
        if ((num(iter(call(body, "split", ((has(body, ";")) ? ";" : ","))).length) > num(2))) {
          return true;
        }
      }
      return false;
    }
    function _tick(span) {
      let raw, step_;
      [raw, step_] = iter([div(Math.abs(num(span)), 12.0), 1.0]);
      while ((num(mul(step_, 5.0)) < num(raw))) {
        step_ = mul(step_, 10.0);
      }
      return ((num(step_) >= num(sub(raw, 1e-12))) ? step_ : ((num(mul(2.0, step_)) >= num(sub(raw, 1e-12))) ? mul(2.0, step_) : mul(5.0, step_)));
    }
    function _room(lo, hi, big) {
      let step_, last;
      step_ = _tick(sub(hi, lo));
      last = mul(math.floor(add(div(hi, step_), 1e-09)), step_);
      if (((num(last) > num(1e-09)) && (num(sub(last, step_)) < num(1e-09)) && (num(sub(hi, last)) < num(mul(0.09, big))))) {
        return add(last, mul(0.1, big));
      }
      return hi;
    }
    function _frame(scene, half, verts, region) {
      let top, low_y, pad, xs, left, right, extra, big, lo, hi;
      top = pick(add(add([1.0], comp(at(scene, "curves"), function (c, out) { iter(c).forEach(function (p) { out.push(at(p, 1)); }); })), comp(call(at(scene, "points"), "values"), function (p, out) { out.push(at(p, 1)); })), null, 1, undefined);
      low_y = pick(add(add([(-1.0)], comp(at(scene, "curves"), function (c, out) { iter(c).forEach(function (p) { out.push(at(p, 1)); }); })), comp(call(at(scene, "points"), "values"), function (p, out) { out.push(at(p, 1)); })), null, -1, undefined);
      if (truthy(region)) {
        [top, low_y] = iter([half, (-num(half))]);
      }
      pad = mul(0.08, sub(top, low_y));
      xs = add(comp(at(scene, "curves"), function (c, out) { iter(c).forEach(function (p) { out.push(at(p, 0)); }); }), comp(call(at(scene, "points"), "values"), function (p, out) { out.push(at(p, 0)); }));
      if (Array.isArray(xs)) xs.push(...iter(add(comp(verts, function (v, out) { out.push(add(v, 0.9)); }), comp(verts, function (v, out) { out.push(sub(v, 0.9)); }))));
      else xs = add(xs, add(comp(verts, function (v, out) { out.push(add(v, 0.9)); }), comp(verts, function (v, out) { out.push(sub(v, 0.9)); })));
      [left, right] = iter((truthy(or(region, () => !truthy(xs))) ? [(-num(half)), half] : [pick(add([(-1.0)], xs), null, -1, undefined), pick(add([1.0], xs), null, 1, undefined)]));
      extra = mul(0.06, sub(right, left));
      if ((num(left) > num(add((-num(half)), 1e-06)))) {
        left = sub(left, extra);
      }
      if ((num(right) < num(sub(half, 1e-06)))) {
        if (Array.isArray(right)) right.push(...iter(mul(1.6, extra)));
        else right = add(right, mul(1.6, extra));
      }
      big = (((num(half) < num(13)) && (num(sub(top, low_y)) < num(26))) ? pick([sub(right, left), add(sub(top, low_y), mul(2, pad))], null, 1, undefined) : 0.0);
      put(scene, "axes", new Map([["xmin", left], ["xmax", _room(left, right, pick([big, sub(right, left)], null, 1, undefined))], ["ymin", sub(low_y, pad)], ["ymax", _room(sub(low_y, pad), add(top, pad), pick([big, sub(top, low_y)], null, 1, undefined))]]));
      put(scene, "dashes", comp(at(scene, "dashes"), function (d, out) { if (!(((num(pick([at(at(d, 0), 0), at(at(d, 1), 0)], null, -1, undefined)) >= num(sub(left, 1e-06))) && (num(pick([at(at(d, 0), 0), at(at(d, 1), 0)], null, 1, undefined)) <= num(add(right, 1e-06)))) || (num(Math.abs(num(sub(at(at(d, 0), 0), at(at(d, 1), 0))))) > num(mul(1.5, half))))) return; out.push(d); }));
      [lo, hi] = iter([sub(low_y, pad), add(top, pad)]);
      put(scene, "dashes", comp(at(scene, "dashes"), function (d, out) { out.push(((num(Math.abs(num(sub(at(at(d, 0), 0), at(at(d, 1), 0))))) < num(1e-09)) ? comp(d, function (p, out) { out.push([at(p, 0), pick([lo, pick([hi, at(p, 1)], null, -1, undefined)], null, 1, undefined)]); }) : d)); }));
      return null;
    }
    function _vecs(text) {
      let t, out_, n, a, _s, b;
      t = call(plain(re.sub("\\\\(?:overrightarrow|vec)\\s*\\{?\\s*([a-z])\\s*\\}?", " vecto \\1 ", latex(text))), "replace", "\u2212", "-");
      out_ = [];
      for (const it1223 of iter(re.findall("vec\\s*to\\s+([a-z])\\s*=?\\s*\\(\\s*([-+]?\\s*\\d+(?:[.,]\\d+)?)\\s*([;,])\\s*([-+]?\\s*\\d+(?:[.,]\\d+)?)\\s*\\)", t)).slice()) {
        [n, a, _s, b] = iter(it1223);
        if (iter(comp(out_, function (v, out) { out.push((!eq(n, at(v, 0)))); })).every(truthy)) {
          call(out_, "append", [n, _coord(a), _coord(b)]);
        }
      }
      return slice(out_, null, 4);
    }
    function graph(text) {
      let figure_plot, told, scene, parts, funcs, verts, conics, region, points, low, skipped, vecs, more, tips, half, trig, shown, span, ends, slants, poles, tops, marks, peak, crossings, i, k, r, y, v, f, y0, hot, p, only, tall, seen, limit, con, got, run, steps, wide, names, lo, hi, key_;
      figure_plot = G;
      told = call(figure_plot, "story", text);
      if (truthy(at(told, 0))) {
        scene = graph(at(told, 0));
        if (truthy(scene)) {
          put(scene, "note", at(told, 1));
        }
        return scene;
      }
      parts = _pieces(text);
      if (truthy(parts)) {
        return _piecewise(parts);
      }
      [funcs, verts, conics, region, points, low, skipped] = iter(_read_graph(text));
      vecs = _vecs(text);
      if (!truthy(or(funcs, () => or(conics, () => or(region, () => or(vecs, () => or((num(iter(points).length) > num(1)), () => and(or(verts, () => points), () => !truthy(skipped))))))))) {
        return null;
      }
      if (truthy(and(points, () => _in_space(text)))) {
        return null;
      }
      more = sub(iter(funcs).length, 8);
      [funcs, conics] = iter([slice(funcs, null, 8), slice(conics, null, 3)]);
      tips = comp(vecs, function (v, out) { out.push(["", at(v, 1), at(v, 2)]); });
      [half, trig] = iter(_half(funcs, verts, conics, add(points, tips), region));
      shown = (truthy(and(funcs, () => !truthy(or(conics, () => region)))) ? _domain(text) : null);
      if (truthy(and(shown, () => and((num(iter(funcs).length) > num(1)), () => !truthy(and(trig, () => re.search("\\btren\\b|\\bvoi\\b|thuoc", low))))))) {
        shown = null;
      }
      span = (((iter(funcs).length === 1) && !truthy(verts)) ? shown : null);
      ends = (truthy(shown) ? comp([at(shown, 0), at(shown, 1)], function (v, out) { if (!(num(Math.abs(num(v))) <= num(26))) return; out.push(v); }) : []);
      half = pick(add([half], comp(ends, function (v, out) { out.push(add(Math.abs(num(v)), 0.8)); })), null, 1, undefined);
      scene = _blank();
      slants = comp(funcs, function (f, out) { out.push(_slants(f)); });
      poles = comp(funcs, function (f, out) { out.push(_poles(f, (-num(half)), half)); });
      tops = comp(funcs, function (f, out) { out.push(_extrema(((f) => function (x) { return value(f, x); })(f), (-num(half)), half)); });
      [marks, peak] = iter([[], 0.0]);
      crossings = [];
      for (const it1263 of iter(range(iter(funcs).length)).slice()) {
        i = it1263;
        for (const it1264 of iter(range(add(i, 1), iter(funcs).length)).slice()) {
          k = it1264;
          for (const it1265 of iter(slice(_roots(_minus(at(funcs, i), at(funcs, k)), (-num(half)), half), null, 6)).slice()) {
            r = it1265;
            y = value(at(funcs, i), r);
            if ((y !== null)) {
              call(crossings, "append", [r, _snap(y)]);
            }
          }
        }
        for (const it1269 of iter(verts).slice()) {
          v = it1269;
          y = value(at(funcs, i), v);
          if (((y !== null) && (num(Math.abs(num(v))) <= num(half)))) {
            call(crossings, "append", [v, _snap(y)]);
          }
        }
      }
      for (const it1273 of iter(iter(funcs).map((v, i) => [i, v])).slice()) {
        [i, f] = iter(it1273);
        y0 = value(f, 0.0);
        hot = add(comp(at(tops, i), function (p, out) { out.push(at(p, 1)); }), ((y0 !== null) ? [y0] : []));
        if (Array.isArray(hot)) hot.push(...iter(comp(at(slants, i), function ([m, b], out) { out.push(add(mul(mul(m, half), 0.6), b)); })));
        else hot = add(hot, comp(at(slants, i), function ([m, b], out) { out.push(add(mul(mul(m, half), 0.6), b)); }));
        if (Array.isArray(hot)) hot.push(...iter(comp(ends, function (v, out) { if (!(value(f, v) !== null)) return; out.push(value(f, v)); })));
        else hot = add(hot, comp(ends, function (v, out) { if (!(value(f, v) !== null)) return; out.push(value(f, v)); }));
        for (const it1278 of iter(at(poles, i)).slice()) {
          p = it1278;
          if (Array.isArray(hot)) hot.push(...iter(comp([value(f, sub(p, 1.0)), value(f, add(p, 1.0))], function (v, out) { if (!((v !== null) && !truthy(trig))) return; out.push(v); })));
          else hot = add(hot, comp([value(f, sub(p, 1.0)), value(f, add(p, 1.0))], function (v, out) { if (!((v !== null) && !truthy(trig))) return; out.push(v); }));
        }
        peak = pick(add([peak], comp(hot, function (v, out) { if (!(num(Math.abs(num(v))) < num(40))) return; out.push(Math.abs(num(v))); })), null, 1, undefined);
      }
      peak = pick(add(add([peak], comp(crossings, function (p, out) { if (!(num(Math.abs(num(at(p, 1)))) < num(40))) return; out.push(Math.abs(num(at(p, 1)))); })), comp(add(points, tips), function (p, out) { out.push(Math.abs(num(at(p, 2)))); })), null, 1, undefined);
      if (((iter(funcs).length === 1) && !truthy(or(verts, () => or(conics, () => or(region, () => or(points, () => trig))))))) {
        only = at(funcs, 0);
        tall = add(comp(add(ends, [0.0]), function (v, out) { if (!(value(only, v) !== null)) return; out.push(Math.abs(num(value(only, v)))); }), comp(at(tops, 0), function (p, out) { out.push(Math.abs(num(at(p, 1)))); }));
        seen = comp(comp(range((-10), 11), function (q, out) { out.push(value(only, div(mul(half, q), 10.0))); }), function (v, out) { if (!(v !== null)) return; out.push(v); });
        if (truthy(and(seen, () => and(tall, () => and((num(pick(tall, null, 1, undefined)) >= num(40)), () => (num(pick(tall, null, 1, undefined)) < num(10000000.0))))))) {
          peak = pick(add([peak], tall), null, 1, undefined);
        }
      }
      limit = (truthy(trig) ? pick([3.0, mul(1.35, peak)], null, 1, undefined) : pick([half, mul(1.35, peak)], null, 1, undefined));
      for (const it1289 of iter(conics).slice()) {
        con = it1289;
        got = _conic_curves(con, half);
        if (!truthy(got)) {
          continue;
        }
        for (const it1293 of iter(at(got, 0)).slice()) {
          run = it1293;
          run = comp(run, function (p, out) { if (!((num(Math.abs(num(at(p, 0)))) <= num(mul(half, 1.6))) && (num(Math.abs(num(at(p, 1)))) <= num(mul(half, 1.6))))) return; out.push(p); });
          if ((num(iter(run).length) > num(2))) {
            call(at(scene, "curves"), "append", run);
          }
        }
        if (truthy(and(at(con, 0), () => at(con, 1)))) {
          call(marks, "append", at(got, 1));
        }
      }
      steps = (truthy(trig) ? 480 : 240);
      for (const it1300 of iter(iter(funcs).map((v, i) => [i, v])).slice()) {
        [i, f] = iter(it1300);
        for (const it1301 of iter(_clip_runs(((f) => function (x) { return value(f, x); })(f), (-num(half)), half, limit, at(poles, i), steps)).slice()) {
          run = it1301;
          call(at(scene, "curves"), "append", run);
        }
        if (Array.isArray(at(scene, "rings"))) at(scene, "rings").push(...iter(comp(_holes(f, (-num(half)), half), function (p, out) { if (!(num(Math.abs(num(at(p, 1)))) <= num(limit))) return; out.push(p); })));
        else put(scene, "rings", add(at(scene, "rings"), comp(_holes(f, (-num(half)), half), function (p, out) { if (!(num(Math.abs(num(at(p, 1)))) <= num(limit))) return; out.push(p); })));
      }
      for (const it1304 of iter(verts).slice()) {
        v = it1304;
        call(at(scene, "curves"), "append", [[v, (-num(limit))], [v, limit]]);
      }
      _asymptotes(scene, poles, slants, half, limit);
      _region(scene, funcs, verts, region, half, limit, low);
      wide = comp(funcs, function (f, out) { out.push(iter(comp(_clip_runs(((f) => function (x) { return value(f, x); })(f), (-num(half)), half, limit, [], 240), function (run, out) { out.push(sub(at(at(run, (-1)), 0), at(at(run, 0), 0))); })).reduce((s, v) => s + num(v), 0)); });
      if (truthy(and(funcs, () => and(!truthy(or(verts, () => or(conics, () => or(region, () => points)))), () => (num(pick(wide, null, 1, undefined)) < num(mul(0.16, half))))))) {
        return null;
      }
      names = _roles(text);
      _mark_points(scene, funcs, half, limit, trig, tops, crossings, names, marks);
      _plot_named(scene, points, text);
      for (const it1315 of iter(iter(vecs).map((v, i) => [i, v])).slice()) {
        [i, v] = iter(it1315);
        put(scene, "hidden", add(["v0"], comp(range(add(i, 1)), function (k, out) { out.push(mod("v%d", add(k, 1))); })));
        { const tmp1317 = iter([[0.0, 0.0], [at(v, 1), at(v, 2)]]);
          put(at(scene, "points"), "v0", tmp1317[0]);
          put(at(scene, "points"), mod("v%d", add(i, 1)), tmp1317[1]);
        }
        call(at(scene, "arrows"), "append", ["v0", mod("v%d", add(i, 1))]);
        call(at(scene, "texts"), "append", new Map([["x", div(at(v, 1), 2.0)], ["y", div(at(v, 2), 2.0)], ["t", at(v, 0)], ["dx", (-9.0)], ["dy", (-7.0)]]));
        _guide(scene, at(v, 1), at(v, 2));
      }
      if (!truthy(or(at(scene, "curves"), () => or(at(scene, "points"), () => at(scene, "fills"))))) {
        return null;
      }
      if (((num(iter(region).length) > num(1)) && iter(comp(region, function ([con, _s], out) { out.push(at(con, 0)); })).some(truthy))) {
        return null;
      }
      if (((iter(funcs).length === 1) && !truthy(trig))) {
        figure_plot = G;
        call(figure_plot, "holes", scene, at(funcs, 0), low);
      }
      if (truthy(span)) {
        _limit_to(scene, at(funcs, 0), span);
        if (!truthy(at(scene, "curves"))) {
          return null;
        }
      } else {
        if (truthy(shown)) {
          [lo, hi] = iter([at(shown, 0), at(shown, 1)]);
          put(scene, "curves", comp(comp(at(scene, "curves"), function (run, out) { out.push(comp(run, function (p, out) { if (!(num(sub(lo, 1e-09)) <= num(at(p, 0)) && num(at(p, 0)) <= num(add(hi, 1e-09)))) return; out.push(p); })); }), function (r, out) { if (!(num(iter(r).length) > num(1))) return; out.push(r); }));
          for (const it1335 of iter(["dots", "rings"]).slice()) {
            key_ = it1335;
            put(scene, key_, comp(at(scene, key_), function (p, out) { if (!(num(lo) <= num(at(p, 0)) && num(at(p, 0)) <= num(hi))) return; out.push(p); }));
          }
          put(scene, "dashes", comp(at(scene, "dashes"), function (p, out) { if (!(((num(lo) <= num(at(at(p, 0), 0)) && num(at(at(p, 0), 0)) <= num(hi)) && (num(lo) <= num(at(at(p, 1), 0)) && num(at(at(p, 1), 0)) <= num(hi))) || ((num(Math.abs(num(at(at(p, 0), 0)))) < num(1e-09)) && (num(lo) <= num(at(at(p, 1), 0)) && num(at(at(p, 1), 0)) <= num(hi))) || ((num(Math.abs(num(at(at(p, 1), 0)))) < num(1e-09)) && (num(lo) <= num(at(at(p, 0), 0)) && num(at(at(p, 0), 0)) <= num(hi))))) return; out.push(p); }));
        }
      }
      _frame(scene, half, verts, region);
      if (truthy(trig)) {
        put(at(scene, "axes"), "pi", 1);
      }
      if (truthy(and(funcs, () => !truthy(or(conics, () => or(points, () => region)))))) {
        put(at(scene, "axes"), "free", 1);
      }
      if (truthy(skipped)) {
        put(scene, "note", NOTE_PARAM);
      }
      if ((num(more) > num(0))) {
        put(scene, "note", mod("H\u00ecnh ch\u1ec9 v\u1ebd 8 \u0111\u1ed3 th\u1ecb \u0111\u1ea7u, c\u00f2n %d \u0111\u1ed3 th\u1ecb ch\u01b0a v\u1ebd. Em t\u00e1ch \u0111\u1ec1 l\u00e0m hai l\u1ea7n nh\u00e9.", more));
      }
      if (truthy(and(region, () => !truthy(at(scene, "fills"))))) {
        put(scene, "note", "H\u1ec7 b\u1ea5t ph\u01b0\u01a1ng tr\u00ecnh n\u00e0y v\u00f4 nghi\u1ec7m: kh\u00f4ng c\u00f3 mi\u1ec1n n\u00e0o th\u1ecfa t\u1ea5t c\u1ea3.");
      }
      put(scene, "labels", comp(at(scene, "points"), function (n, out) { if (!(!has(or(call(scene, "get", "hidden"), () => []), n))) return; out.push(new Map([["at", n], ["text", n]])); }));
      return scene;
    }
    function unreadable(text) {
      let funcs, _v, conics, region, points, _low, skipped, parts, figure_plot;
      [funcs, _v, conics, region, points, _low, skipped] = iter(_read_graph(text));
      parts = _pieces(text);
      if (truthy(parts)) {
        return iter(comp(parts, function (p, out) { out.push((at(p, 0) === null)); })).some(truthy);
      }
      figure_plot = G;
      if (truthy(call(figure_plot, "fault", text))) {
        return true;
      }
      return truthy(and(skipped, () => !truthy(or(funcs, () => or(conics, () => or(region, () => (num(iter(points).length) > num(1))))))));
    }
    function wants(text) {
      let low, funcs, verts, conics, region, points, _low, _skipped;
      low = call(plain(text), "lower");
      if (truthy(re.search("luong\\s*giac|truc\\s*so", low))) {
        return false;
      }
      [funcs, verts, conics, region, points, _low, _skipped] = iter(_read_graph(text));
      return truthy(or(_vecs(text), () => or(_pieces(text), () => or(funcs, () => or(verts, () => or(conics, () => or(region, () => or((num(iter(points).length) > num(1)), () => and(points, () => re.search("oxy|toa do|vec\\s*to|mat phang", low))))))))));
    }
    function _asymptotes(scene, poles, slants, half, limit) {
      let seen, group, p, m, b, a, c, xs, lo, hi;
      seen = [];
      for (const it1377 of iter(poles).slice()) {
        group = it1377;
        for (const it1378 of iter(group).slice()) {
          p = it1378;
          if (((num(Math.abs(num(p))) > num(1e-09)) && iter(comp(seen, function (q, out) { out.push((num(Math.abs(num(sub(p, q)))) > num(1e-06))); })).every(truthy))) {
            call(seen, "append", p);
            call(at(scene, "dashes"), "append", [[p, (-num(limit))], [p, limit]]);
          }
        }
      }
      for (const it1382 of iter(slants).slice()) {
        group = it1382;
        for (const it1383 of iter(group).slice()) {
          [m, b] = iter(it1383);
          if (((num(Math.abs(num(m))) < num(1e-09)) && (num(Math.abs(num(b))) < num(1e-09)))) {
            continue;
          }
          [a, c] = iter([[(-num(half)), add(mul(m, (-num(half))), b)], [half, add(mul(m, half), b)]]);
          if ((num(Math.abs(num(m))) > num(1e-09))) {
            xs = sorted([div(sub((-num(limit)), b), m), div(sub(limit, b), m)], null);
            [lo, hi] = iter([pick([(-num(half)), at(xs, 0)], null, 1, undefined), pick([half, at(xs, 1)], null, -1, undefined)]);
            if ((num(hi) <= num(lo))) {
              continue;
            }
            [a, c] = iter([[lo, add(mul(m, lo), b)], [hi, add(mul(m, hi), b)]]);
          }
          call(at(scene, "dashes"), "append", [a, c]);
        }
      }
      return null;
    }
    function _parabola(con) {
      return ["/", ["neg", ["+", ["*", ["n", at(con, 0)], ["^", ["x"], ["n", 2.0]]], ["+", ["*", ["n", at(con, 2)], ["x"]], ["n", at(con, 4)]]]], ["n", at(con, 3)]];
    }
    function _curved_region(scene, con, strict, half) {
      let box, got, ring, top, f, runs_, run, edge, line, i, x;
      box = [[(-num(half)), (-num(half))], [half, (-num(half))], [half, half], [(-num(half)), half]];
      if (truthy(at(con, 1))) {
        got = _conic_curves(con, half);
        if (!truthy(got)) {
          return null;
        }
        ring = at(at(got, 0), 0);
        call((truthy(strict) ? at(scene, "dcurves") : at(scene, "curves")), "append", ring);
        if ((num(at(con, 0)) > num(0))) {
          call(at(scene, "fills"), "append", ring);
        } else {
          top = comp(ring, function (p, out) { out.push(p); });
          call(top, "reverse");
          call(at(scene, "fills"), "append", add(add(add([[half, at(at(ring, 0), 1)]], [at(box, 2), at(box, 3), at(box, 0), at(box, 1)]), [[half, at(at(ring, 0), 1)]]), top));
        }
        return null;
      }
      f = _parabola(con);
      runs_ = _clip_runs(function (x) { return value(f, x); }, (-num(half)), half, half, [], 240);
      for (const it1420 of iter(runs_).slice()) {
        run = it1420;
        call((truthy(strict) ? at(scene, "dcurves") : at(scene, "curves")), "append", run);
      }
      edge = ((num(at(con, 3)) < num(0)) ? half : (-num(half)));
      line = [];
      for (const it1424 of iter(range(121)).slice()) {
        i = it1424;
        x = add((-num(half)), div(mul(mul(2, half), i), 120.0));
        call(line, "append", [x, pick([(-num(half)), pick([half, value(f, x)], null, -1, undefined)], null, 1, undefined)]);
      }
      call(at(scene, "fills"), "append", add(line, [[half, edge], [(-num(half)), edge]]));
      return null;
    }
    function _region(scene, funcs, verts, region, half, limit, low) {
      let poly, con, strict, line, rim, both, f, h, cuts, ends, near, lo, hi, up, down, i, x, a, b;
      if (iter(comp(region, function ([con, _s], out) { out.push(at(con, 0)); })).some(truthy)) {
        if ((iter(region).length === 1)) {
          _curved_region(scene, at(at(region, 0), 0), at(at(region, 0), 1), half);
        }
        return null;
      }
      if (truthy(region)) {
        poly = [[(-num(half)), (-num(half))], [half, (-num(half))], [half, half], [(-num(half)), half]];
        for (const it1437 of iter(region).slice()) {
          [con, strict] = iter(it1437);
          poly = _half_plane(poly, con);
          line = _half_plane([[(-num(half)), (-num(half))], [half, (-num(half))], [half, half], [(-num(half)), half]], con);
          rim = comp(line, function (p, out) { if (!(num(Math.abs(num(add(add(mul(at(con, 2), at(p, 0)), mul(at(con, 3), at(p, 1))), at(con, 4))))) < num(1e-09))) return; out.push(p); });
          if ((num(iter(rim).length) >= num(2))) {
            call((truthy(strict) ? at(scene, "dashes") : at(scene, "curves")), "append", [at(rim, 0), at(rim, 1)]);
          }
        }
        if ((num(iter(poly).length) >= num(3))) {
          call(at(scene, "fills"), "append", poly);
        }
        return null;
      }
      if (!truthy(re.search("gioi han|dien tich hinh phang|hinh phang|to mau", low))) {
        return null;
      }
      both = iter(funcs).slice();
      if (truthy(and(re.search("truc hoanh|truc ox|\\box\\b|y\\s*=\\s*0", low), () => iter(comp(both, function (f, out) { out.push((!eq(f, ["n", 0.0]))); })).every(truthy)))) {
        call(both, "append", ["n", 0.0]);
      }
      if ((num(iter(both).length) < num(2))) {
        return null;
      }
      [f, h] = iter([at(both, 0), at(both, 1)]);
      cuts = _roots(_minus(f, h), (-num(half)), half);
      ends = sorted(verts, null);
      if (truthy(re.search("truc tung|truc oy", low))) {
        ends = sorted(add(ends, [0.0]), null);
      }
      if ((iter(ends).length === 1)) {
        near = comp(cuts, function (c, out) { if (!(num(Math.abs(num(sub(c, at(ends, 0))))) > num(1e-06))) return; out.push(c); });
        if (truthy(near)) {
          ends = sorted([at(ends, 0), pick(near, function (c) { return Math.abs(num(sub(c, at(ends, 0)))); }, -1, undefined)], null);
        }
      }
      if ((num(iter(ends).length) < num(2))) {
        ends = ((num(iter(cuts).length) >= num(2)) ? [at(cuts, 0), at(cuts, (-1))] : []);
      }
      if ((num(iter(ends).length) < num(2))) {
        return null;
      }
      [lo, hi] = iter([at(ends, 0), at(ends, (-1))]);
      [up, down] = iter([[], []]);
      for (const it1468 of iter(range(81)).slice()) {
        i = it1468;
        x = add(lo, div(mul(sub(hi, lo), i), 80.0));
        [a, b] = iter([value(f, x), value(h, x)]);
        if (((a === null) || (b === null))) {
          return null;
        }
        call(up, "append", [x, pick([(-num(limit)), pick([limit, a], null, -1, undefined)], null, 1, undefined)]);
        call(down, "append", [x, pick([(-num(limit)), pick([limit, b], null, -1, undefined)], null, 1, undefined)]);
      }
      call(down, "reverse");
      call(at(scene, "fills"), "append", add(up, down));
      return null;
    }
    function _mark_points(scene, funcs, half, limit, trig, tops, crossings, names, marks) {
      let spots, i, f, y0, used, role, free, n, p;
      spots = new Map([["ox", []], ["oy", []], ["dinh", []], ["giao", []]]);
      for (const it1481 of iter(iter(funcs).map((v, i) => [i, v])).slice()) {
        [i, f] = iter(it1481);
        if (Array.isArray(at(spots, "ox"))) at(spots, "ox").push(...iter(comp(_roots(((f) => function (x) { return value(f, x); })(f), (-num(half)), half), function (r, out) { out.push([r, 0.0]); })));
        else put(spots, "ox", add(at(spots, "ox"), comp(_roots(((f) => function (x) { return value(f, x); })(f), (-num(half)), half), function (r, out) { out.push([r, 0.0]); })));
        y0 = value(f, 0.0);
        if ((y0 !== null)) {
          call(at(spots, "oy"), "append", [0.0, _snap(y0)]);
        }
        if (Array.isArray(at(spots, "dinh"))) at(spots, "dinh").push(...iter(at(tops, i)));
        else put(spots, "dinh", add(at(spots, "dinh"), at(tops, i)));
      }
      put(spots, "giao", crossings);
      used = [];
      for (const it1489 of iter(["dinh", "giao", "ox", "oy"]).slice()) {
        role = it1489;
        free = comp(at(spots, role), function (p, out) { if (!(!has(used, p))) return; out.push(p); });
        for (const it1491 of iter(zip(at(names, role), free)).slice()) {
          [n, p] = iter(it1491);
          if ((!has(at(scene, "points"), n))) {
            put(at(scene, "points"), n, p);
            call(used, "append", p);
            _guide(scene, at(p, 0), at(p, 1));
          }
        }
      }
      if (!truthy(trig)) {
        for (const it1497 of iter(slice(add(at(spots, "dinh"), at(spots, "giao")), null, 6)).slice()) {
          p = it1497;
          if (((!has(used, p)) && (num(Math.abs(num(at(p, 1)))) <= num(limit)))) {
            call(used, "append", p);
            call(at(scene, "dots"), "append", p);
            _guide(scene, at(p, 0), at(p, 1));
          }
        }
      }
      for (const it1502 of iter(marks).slice()) {
        p = it1502;
        call(at(scene, "dots"), "append", p);
      }
      return null;
    }
    function _plot_named(scene, points, text) {
      let n, x, y, P, t, drawn, vec, a, b, word, i;
      for (const it1507 of iter(points).slice()) {
        [n, x, y] = iter(it1507);
        put(at(scene, "points"), n, [x, y]);
      }
      if (!truthy(points)) {
        return null;
      }
      [P, t] = iter([at(scene, "points"), plain(text)]);
      drawn = [];
      function seg(a, b) {
        if (((has(P, a)) && (has(P, b)) && (!eq(a, b)) && (!has(drawn, new PySet([a, b]))))) {
          call(drawn, "append", new PySet([a, b]));
          call(at(scene, "segments"), "append", [a, b]);
        }
        return null;
      }
      vec = re.findall("vec\\s*to\\s+([A-Z])([A-Z])\\b", t);
      if (truthy(or(vec, () => re.search("vec\\s*to", t)))) {
        for (const it1520 of iter(add(vec, re.findall("\\b([A-Z])([A-Z])\\b", t))).slice()) {
          [a, b] = iter(it1520);
          if (((has(P, a)) && (has(P, b)) && (!eq(a, b)) && (!has(at(scene, "arrows"), [a, b])))) {
            call(at(scene, "arrows"), "append", [a, b]);
            call(drawn, "append", new PySet([a, b]));
          }
        }
      }
      for (const it1524 of iter(re.findall("(?:tam giac|tu giac|hinh [a-z ]{3,12}?)\\s+([A-Z]{3,4})\\b", t)).slice()) {
        word = it1524;
        if ((iter(comp(word, function (c, out) { out.push((has(P, c))); })).every(truthy) && (eq(iter(new PySet(word)).length, iter(word).length)))) {
          call(at(scene, "polygons"), "append", iter(word).slice());
          for (const it1527 of iter(range(iter(word).length)).slice()) {
            i = it1527;
            call(drawn, "append", new PySet([at(word, i), at(word, mod(add(i, 1), iter(word).length))]));
          }
        }
      }
      for (const it1529 of iter(re.findall("\\b([A-Z])([A-Z])\\b", t)).slice()) {
        [a, b] = iter(it1529);
        seg(a, b);
      }
      if (!truthy(drawn)) {
        for (const it1532 of iter(points).slice()) {
          [n, x, y] = iter(it1532);
          _guide(scene, x, y);
        }
      }
      return null;
    }
    function _rules() {
      let figure_rules;
      figure_rules = R;
      return figure_rules;
    }
    function _is_free(s, n) {
      return !truthy(call(s, "has", n));
    }
    function _far(s, name, x, y, text, dx = 0.0, dy = 0.0) {
      put(s.points, name, [x, y]);
      call(s.hidden, "append", name);
      if (truthy(text)) {
        call(s.texts, "append", new Map([["x", x], ["y", y], ["t", text], ["dx", dx], ["dy", dy]]));
      }
      return null;
    }
    function _ray(s, o, name, deg, length, text) {
      let t, p, c, d;
      t = math.radians(deg);
      p = at(s.points, o);
      [c, d] = iter([math.cos(t), math.sin(t)]);
      _far(s, name, add(at(p, 0), mul(length, c)), add(at(p, 1), mul(length, d)), text, mul(12.0, c), sub(5.0, mul(12.0, d)));
      call(s, "seg", o, name);
      return null;
    }
    function _done(s, text, tri = null) {
      let R_;
      R_ = _rules();
      call(R_, "_constructions", text, s, tri);
      call(R_, "_measures", text, s);
      return (truthy(call(R_, "_agrees", text, s)) ? call(s, "out") : null);
    }
    function _ray_points(s, raw, o, rays) {
      let m, key_, k, n, hit, p, q, size, d, g, far, t;
      for (const it1572 of iter(re.finditer(add(add("tia\\s+", o), "([a-z]'?)\\s*,?\\s*(?:lay|co|ve|chon)\\s+(?:cac\\s+|hai\\s+|mot\\s+)*(?:diem\\s+)?([A-Z](?:\\s*(?:,|va)\\s*[A-Z])*)(?![A-Za-z])"), raw)).slice()) {
        m = it1572;
        if ((!has(rays, call(m, "group", 1)))) {
          continue;
        }
        key_ = at(rays, call(m, "group", 1));
        for (const it1577 of iter(iter(re.findall("[A-Z]", re.sub("\\bva\\b", ",", call(m, "group", 2)))).map((v, i) => [i, v])).slice()) {
          [k, n] = iter(it1577);
          if (truthy(call(s, "has", n))) {
            continue;
          }
          hit = re.search(add(add(add(add(add(add(add(add("\\b(?:", o), n), "|"), n), o), ")\\s*=\\s*("), _NUM), ")"), raw);
          [p, q] = iter([at(s.points, o), at(s.points, key_)]);
          size = math.sqrt(add(Math.pow(num(sub(at(q, 0), at(p, 0))), num(2)), Math.pow(num(sub(at(q, 1), at(p, 1))), num(2))));
          d = (truthy(hit) ? _f(call(hit, "group", 1)) : mul(size, add(0.45, mul(0.25, k))));
          if ((num(d) > num(mul(size, 0.92)))) {
            g = div(mul(d, 1.25), size);
            far = [add(at(p, 0), mul(sub(at(q, 0), at(p, 0)), g)), add(at(p, 1), mul(sub(at(q, 1), at(p, 1)), g))];
            for (const it1587 of iter(s.texts).slice()) {
              t = it1587;
              if ((eq([at(t, "x"), at(t, "y")], q))) {
                { const tmp1589 = iter(far);
                  put(t, "x", tmp1589[0]);
                  put(t, "y", tmp1589[1]);
                }
              }
            }
            const same1590 = far;
            put(s.points, key_, same1590);
            q = same1590;
            size = mul(size, g);
          }
          call(s, "add", n, [add(at(p, 0), div(mul(sub(at(q, 0), at(p, 0)), d), size)), add(at(p, 1), div(mul(sub(at(q, 1), at(p, 1)), d), size))]);
        }
      }
      return null;
    }
    function _angle_basic(raw, text) {
      let m, s, kind, u, o, v, hit, size, rays, pg;
      m = re.search("goc\\s+(nhon\\s+|tu\\s+|vuong\\s+|bet\\s+)?([a-z]'?)([A-Z])([a-z]'?)(?![a-z])", raw);
      if (!truthy(m)) {
        return null;
      }
      s = new (_rules()._Scene)();
      [kind, u, o, v] = iter([call(or(call(m, "group", 1), () => ""), "strip"), call(m, "group", 2), call(m, "group", 3), call(m, "group", 4)]);
      if ((eq(u, v))) {
        return null;
      }
      hit = re.search(add(add(add(add(add(u, o), v), "\\s*(?:=|bang|co so do(?: la| bang)?)\\s*("), _NUM), ")"), raw);
      size = (truthy(hit) ? _f(call(hit, "group", 1)) : call(new Map([["tu", 125.0], ["vuong", 90.0], ["bet", 180.0]]), "get", kind, 55.0));
      if (((num(size) <= num(0)) || (num(size) > num(180)))) {
        return null;
      }
      put(s.points, o, [0.0, 0.0]);
      _ray(s, o, "r1", 0.0, 5.0, u);
      _ray(s, o, "r2", size, 5.0, v);
      rays = new Map([[u, "r1"], [v, "r2"]]);
      pg = or(re.search(add(add(add(add(add(add("phan\\s*giac\\s+(?:cua\\s+(?:goc\\s+)?(?:", u), o), v), "\\s+)?(?:la\\s+)?)?(?:la\\s+)?(?:tia\\s+)?"), o), "([a-z]'?)(?![a-z])"), raw), () => re.search(add(o, "([a-z]'?)\\s+la\\s+(?:tia\\s+)?phan\\s*giac"), raw));
      if (truthy(and(pg, () => (!has(rays, call(pg, "group", 1)))))) {
        _ray(s, o, "r3", div(size, 2.0), 5.0, call(pg, "group", 1));
        put(rays, call(pg, "group", 1), "r3");
        if (Array.isArray(s.angles)) s.angles.push(...iter([new Map([["at", o], ["from", "r1"], ["to", "r3"], ["n", 1], ["text", ""]]), new Map([["at", o], ["from", "r3"], ["to", "r2"], ["n", 1], ["text", ""]])]));
        else s.angles = add(s.angles, [new Map([["at", o], ["from", "r1"], ["to", "r3"], ["n", 1], ["text", ""]]), new Map([["at", o], ["from", "r3"], ["to", "r2"], ["n", 1], ["text", ""]])]);
        if (truthy(hit)) {
          const same1620 = add(fmt(div(size, 2.0)), "\u00b0");
          put(at(s.angles, 0), "text", same1620);
          put(at(s.angles, 1), "text", same1620);
        }
      } else {
        if ((size === 90)) {
          call(s.right_angles, "append", ["r1", o, "r2"]);
        } else {
          call(s.angles, "append", new Map([["at", o], ["from", "r1"], ["to", "r2"], ["n", 1], ["text", (truthy(hit) ? add(fmt(size), "\u00b0") : "")]]));
        }
      }
      if (!truthy(_extra_rays(s, raw, o, u, v, size, rays))) {
        return null;
      }
      _ray_points(s, raw, o, rays);
      return _done(s, text);
    }
    function _extra_rays(s, raw, o, u, v, size, rays) {
      let known, waiting, w, _, deg, by, body, k, hit, turn, inner, key_;
      known = new Map([[u, 0.0], [v, size]]);
      waiting = [];
      for (const it1637 of iter(re.findall(add(add("(?:\\b[a-z]'?|\\b)", o), "([a-z]'?)(?![a-zA-Z])"), raw)).slice()) {
        w = it1637;
        if (((!has(rays, w)) && (!has(waiting, w)))) {
          call(waiting, "append", w);
        }
      }
      for (const it1640 of iter(range(3)).slice()) {
        _ = it1640;
        for (const it1641 of iter(iter(waiting).slice()).slice()) {
          w = it1641;
          [deg, by, body] = iter([null, "", ""]);
          for (const it1643 of iter(known).slice()) {
            k = it1643;
            hit = re.search(add(add(add(add(add(add(add(add(add(add("\\b(?:", w), o), k), "|"), k), o), w), ")\\s*(?:=|bang|co so do(?: la| bang)?)\\s*("), _NUM), ")"), raw);
            if (truthy(hit)) {
              turn = _f(call(hit, "group", 1));
              inner = sub(at(known, k), turn);
              deg = (((num(at(known, k)) < num(1e-09)) || (num(inner) < num(0))) ? add(at(known, k), turn) : inner);
              [by, body] = iter([k, add(fmt(turn), "\u00b0")]);
              break;
            }
            if (truthy(and(re.search(add(add(add("\\btia\\s+doi\\s+cua\\s+(?:tia\\s+)?", o), k), "(?![a-z])"), raw), () => re.search(add(add(add(add(add(add(add(o, w), "\\s+la\\s+tia\\s+doi|tia\\s+doi\\s+"), o), w), "\\s+cua|la\\s+tia\\s+"), o), w), raw)))) {
              deg = add(at(known, k), 180.0);
              break;
            }
          }
          if (truthy(and((deg === null), () => re.search(add(add(o, w), "\\s+(?:nam\\s+)?(?:o\\s+)?(?:giua|trong)"), raw)))) {
            deg = mul(0.4, size);
          }
          if ((deg === null)) {
            continue;
          }
          key_ = add("r", str(add(3, iter(known).length)));
          _ray(s, o, key_, deg, 5.0, w);
          { const tmp1661 = iter([deg, key_]);
            put(known, w, tmp1661[0]);
            put(rays, w, tmp1661[1]);
          }
          call(waiting, "remove", w);
          if (truthy(body)) {
            call(s.angles, "append", new Map([["at", o], ["from", at(rays, by)], ["to", key_], ["n", 1], ["text", body], ["r", mul(16, sub(iter(known).length, 2))]]));
          }
        }
      }
      return !truthy(waiting);
    }
    function _fan(s, raw, o) {
      let names, w, mid, lead, line, rays, i;
      names = [];
      for (const it1671 of iter(re.findall(add(add("\\b", o), "([a-z]'?)(?![a-zA-Z])"), raw)).slice()) {
        w = it1671;
        if ((!has(names, w))) {
          call(names, "append", w);
        }
      }
      mid = re.search(add(add(add(add(add(add("tia\\s+", o), "([a-z]'?)\\s+nam\\s+giua\\s+(?:hai\\s+)?(?:tia\\s+)?"), o), "([a-z]'?)\\s*(?:va|,)\\s*(?:tia\\s+)?"), o), "([a-z]'?)"), raw);
      if (truthy(mid)) {
        lead = [call(mid, "group", 2), call(mid, "group", 1), call(mid, "group", 3)];
        names = add(lead, comp(names, function (w, out) { if (!(!has(lead, w))) return; out.push(w); }));
      }
      line = (truthy(re.search("doi\\s+nhau|tia\\s+doi", raw)) && (iter(names).length === 2));
      rays = new Map([]);
      for (const it1680 of iter(iter(slice(names, null, 5)).map((v, i) => [i, v])).slice()) {
        [i, w] = iter(it1680);
        put(rays, w, add("r", str(add(i, 1))));
        _ray(s, o, at(rays, w), (truthy(line) ? mul(180.0, i) : mul(40.0, i)), ((num(iter(names).length) < num(3)) ? 6.0 : 5.0), w);
      }
      return rays;
    }
    function _both_upright(raw, text) {
      let m, s, at_, i, x, n;
      m = re.search("\\b([a-z])\\s*(?:va|,)\\s*([a-z])\\s+(?:cung\\s+)(?:duong\\s+thang\\s+)?vuong\\s*goc\\s+(?:voi\\s+)?(?:duong\\s+thang\\s+)?([a-z])(?![A-Za-z])", raw);
      if ((!truthy(m) || (num(iter(new PySet([call(m, "group", 1), call(m, "group", 2), call(m, "group", 3)])).length) < num(3)))) {
        return null;
      }
      s = new (_rules()._Scene)();
      _far(s, "l1a", 0.0, 0.0, "");
      _far(s, "l1b", 7.0, 0.0, call(m, "group", 3), 10.0, 5.0);
      call(s, "seg", "l1a", "l1b");
      at_ = slice(comp(re.findall("\\b(?:tai|o)\\s+([A-Z])\\s*(?:va|,)\\s*([A-Z])\\b", raw), function (k, out) { out.push(k); }), null, 1);
      for (const it1696 of iter(range(2)).slice()) {
        i = it1696;
        x = add(2.0, mul(3.0, i));
        n = (truthy(at_) ? at(at(at_, 0), i) : mod("l%df", add(i, 2)));
        if (truthy(at_)) {
          call(s, "add", n, [x, 0.0]);
        } else {
          _far(s, n, x, 0.0, "");
        }
        _far(s, mod("l%da", add(i, 2)), x, (-1.6), "");
        _far(s, mod("l%db", add(i, 2)), x, 3.0, call(m, "group", add(i, 1)), 9.0, 2.0);
        call(s, "seg", mod("l%da", add(i, 2)), mod("l%db", add(i, 2)));
        call(s.right_angles, "append", [mod("l%db", add(i, 2)), n, "l1b"]);
      }
      return _done(s, text);
    }
    function _crossing_lines(raw, text) {
      let up, m, s, one, two, at_, e1, e2, c, along, lean, a, b, n1, n2, both, names, n, k, right, hit, deg, t, d, o, first, said, one_, two_, same;
      up = _both_upright(raw, text);
      if (truthy(up)) {
        return up;
      }
      m = re.search("(?:hai|2)\\s+duong\\s+thang\\s+(?:song\\s+song\\s+|vuong\\s+goc\\s+|cat\\s+nhau\\s+)?(?:([A-Z])([A-Z])|([a-z]{1,2}'?))\\s*(?:va|,)\\s*(?:([A-Z])([A-Z])|([a-z]{1,2}'?))(?![A-Za-z])", raw);
      if (!truthy(m)) {
        return null;
      }
      s = new (_rules()._Scene)();
      [one, two] = iter([call(m, "group", 3), call(m, "group", 6)]);
      at_ = re.search("\\b(?:tai|o)\\s+(?:diem\\s+)?([A-Z])\\b", raw);
      function line(k, name, ends, p, q) {
        let two_ends, first, last, up;
        if (truthy(ends)) {
          { const tmp1726 = iter([p, q]);
            put(s.points, at(ends, 0), tmp1726[0]);
            put(s.points, at(ends, 1), tmp1726[1]);
          }
          call(s, "seg", at(ends, 0), at(ends, 1));
          return ends;
        }
        two_ends = re.match("^([a-z])\\1'$", name);
        [first, last] = iter((truthy(two_ends) ? [at(name, 0), slice(name, 1, null)] : ["", name]));
        up = ((num(Math.abs(num(sub(at(q, 1), at(p, 1))))) < num(0.5)) ? 14.0 : 5.0);
        _far(s, mod("l%da", k), at(p, 0), at(p, 1), first, (-10.0), up);
        _far(s, mod("l%db", k), at(q, 0), at(q, 1), last, 10.0, up);
        call(s, "seg", mod("l%da", k), mod("l%db", k));
        return [mod("l%da", k), mod("l%db", k)];
      }
      e1 = (truthy(call(m, "group", 1)) ? [call(m, "group", 1), call(m, "group", 2)] : null);
      e2 = (truthy(call(m, "group", 4)) ? [call(m, "group", 4), call(m, "group", 5)] : null);
      c = re.search("(?:duong\\s+thang|cat\\s*tuyen)\\s+([a-z])\\s+cat\\s+(?:hai duong thang\\s+)?", raw);
      along = truthy(re.search("song\\s*song|//|\\u2225", raw));
      if (truthy(or(along, () => and(c, () => (!has([one, two], call(c, "group", 1))))))) {
        lean = (truthy(along) ? 0.0 : 0.35);
        a = line(1, one, e1, [0.0, add(2.6, lean)], [7.0, sub(2.6, lean)]);
        b = line(2, two, e2, [0.0, (-num(lean))], [7.0, lean]);
        if (truthy(along)) {
          call(s.parallel, "append", [iter(a).slice(), iter(b).slice()]);
        }
        if (truthy(and(c, () => (!has([one, two], call(c, "group", 1)))))) {
          line(3, call(c, "group", 1), null, [2.2, (-1.2)], [4.8, 3.8]);
          n1 = re.search(add(add("cat\\s+(?:duong\\s+thang\\s+)?", call(or(one, () => "?"), "replace", "'", "")), "\\s+(?:tai|o)\\s+([A-Z])\\b"), raw);
          n2 = re.search(add(add("(?:cat|va)\\s+(?:duong\\s+thang\\s+)?", call(or(two, () => "?"), "replace", "'", "")), "\\s+(?:tai|o)\\s+([A-Z])\\b"), raw);
          both = re.search("(?:lan luot\\s+)?(?:tai|o)\\s+(?:hai diem\\s+)?([A-Z])\\s*(?:va|,)\\s*([A-Z])\\b", raw);
          names = [(truthy(n1) ? call(n1, "group", 1) : (truthy(both) ? call(both, "group", 1) : "")), (truthy(n2) ? call(n2, "group", 1) : (truthy(both) ? call(both, "group", 2) : ""))];
          for (const it1753 of iter(zip(names, [a, b])).slice()) {
            [n, k] = iter(it1753);
            if (truthy(and(n, () => !truthy(call(s, "has", n))))) {
              call(s, "add", n, call(_rules(), "_intersect", at(s.points, at(k, 0)), at(s.points, at(k, 1)), [2.2, (-1.2)], [4.8, 3.8]));
            }
          }
        }
        return _done(s, text);
      }
      right = truthy(re.search("vuong\\s*goc|\\u22a5", raw));
      hit = re.search(add(add("(?:goc|=)\\s*(?:bang\\s*)?(", _NUM), ")\\s*(?:\\u00b0|do\\b)"), raw);
      deg = (truthy(right) ? 90.0 : (truthy(hit) ? _f(call(hit, "group", 1)) : 55.0));
      if (((num(deg) <= num(0)) || (num(deg) >= num(180)))) {
        return null;
      }
      t = math.radians(deg);
      [c, d] = iter([mul(3.6, math.cos(t)), mul(3.6, math.sin(t))]);
      a = line(1, one, e1, [(-3.6), 0.0], [3.6, 0.0]);
      b = line(2, two, e2, [(-num(c)), (-num(d))], [c, d]);
      o = (truthy(and(at_, () => !truthy(call(s, "has", call(at_, "group", 1))))) ? call(at_, "group", 1) : "");
      if (truthy(o)) {
        call(s, "add", o, [0.0, 0.0]);
      } else {
        _far(s, "l0", 0.0, 0.0, "");
        o = "l0";
      }
      if (truthy(right)) {
        call(s.right_angles, "append", [at(a, 1), o, at(b, 1)]);
      } else {
        if (truthy(hit)) {
          first = 1;
          said = re.search(add(add("goc\\s+([A-Z])", ((iter(o).length === 1) ? o : "O")), "([A-Z])\\b"), raw);
          if (truthy(and(said, () => and(e1, () => and(e2, () => and((has(add(e1, e2), call(said, "group", 1))), () => (has(add(e1, e2), call(said, "group", 2))))))))) {
            [one_, two_] = iter([call(said, "group", 1), call(said, "group", 2)]);
            if ((!eq((has(e1, one_)), (has(e1, two_))))) {
              first = 0;
              same = [(eq(((has(e1, one_)) ? one_ : two_), at(e1, 0))), (eq(((has(e2, two_)) ? two_ : one_), at(e2, 0)))];
              if ((!eq(at(same, 0), at(same, 1)))) {
                { const tmp1783 = iter([at(s.points, at(e2, 1)), at(s.points, at(e2, 0))]);
                  put(s.points, at(e2, 0), tmp1783[0]);
                  put(s.points, at(e2, 1), tmp1783[1]);
                }
              }
              call(s.angles, "append", new Map([["at", o], ["from", one_], ["to", two_], ["n", 1], ["text", add(fmt(deg), "\u00b0")]]));
            }
          }
          if (truthy(first)) {
            call(s.angles, "append", new Map([["at", o], ["from", at(a, 1)], ["to", at(b, 1)], ["n", 1], ["text", add(fmt(deg), "\u00b0")]]));
          }
        }
      }
      return _done(s, text);
    }
    function _line_basic(raw, text) {
      let s, P, col, names, mid, rest, x, i, n, hit, w, ray, away, o, size, other, v, reach, m, seg, ab, beam, tt, on;
      s = new (_rules()._Scene)();
      P = s.points;
      col = re.search("\\b([A-Z])\\s*,\\s*([A-Z])\\s*(?:,|va)\\s*([A-Z])(?:\\s*(?:,|va)\\s*([A-Z]))?\\s+(?:cung\\s+)?(?:thang\\s*hang|nam\\s+tren\\s+(?:mot|cung mot)\\s+duong\\s+thang)", raw);
      if (truthy(col)) {
        names = comp(call(col, "groups"), function (x, out) { if (!truthy(x)) return; out.push(x); });
        mid = re.search("\\b([A-Z])\\s+nam\\s+giua\\s+(?:hai diem\\s+)?([A-Z])\\s*(?:va|,)\\s*([A-Z])\\b", raw);
        if (truthy(and(mid, () => iter(comp(call(mid, "groups"), function (x, out) { out.push((has(names, x))); })).every(truthy)))) {
          rest = comp(names, function (x, out) { if (!(!has(call(mid, "groups"), x))) return; out.push(x); });
          names = add([call(mid, "group", 2), call(mid, "group", 1), call(mid, "group", 3)], rest);
        }
        x = 0.0;
        for (const it1803 of iter(iter(names).map((v, i) => [i, v])).slice()) {
          [i, n] = iter(it1803);
          if (truthy(i)) {
            hit = re.search(add(add(add(add(add(add(add(add("\\b(?:", at(names, sub(i, 1))), n), "|"), n), at(names, sub(i, 1))), ")\\s*=\\s*("), _NUM), ")"), raw);
            if (Array.isArray(x)) x.push(...iter((truthy(hit) ? _f(call(hit, "group", 1)) : (truthy(mod(i, 2)) ? 2.0 : 3.0))));
            else x = add(x, (truthy(hit) ? _f(call(hit, "group", 1)) : (truthy(mod(i, 2)) ? 2.0 : 3.0)));
          }
          put(P, n, [x, 0.0]);
        }
        w = mul(x, 0.18);
        _far(s, "l1a", (-num(w)), 0.0, "");
        _far(s, "l1b", add(x, w), 0.0, "");
        call(s, "seg", "l1a", "l1b");
        return _done(s, text);
      }
      ray = re.search("\\btia\\s+([A-Z])([a-z])(?![a-z])", raw);
      away = re.search("\\btia\\s+doi\\s+cua\\s+(?:tia\\s+)?([A-Z])([a-z])(?![a-z])\\s*,?\\s*(?:lay|ve|chon|co)?\\s*(?:mot\\s+)?(?:diem\\s+)?([A-Z])\\b", raw);
      if (truthy(and(ray, () => and(away, () => (eq(call(away, "group", 1), call(ray, "group", 1))))))) {
        [o, n] = iter([call(away, "group", 1), call(away, "group", 3)]);
        size = or(call(call(_rules(), "_lengths", raw), "get", add(o, n)), () => 3.0);
        { const tmp1818 = iter([[0.0, 0.0], [(-num(size)), 0.0]]);
          put(P, o, tmp1818[0]);
          put(P, n, tmp1818[1]);
        }
        for (const it1819 of iter(add(re.findall(add(add("\\b([A-Z])\\s+(?:thuoc|tren|nam\\s+tren)\\s+(?:tia\\s+)?", o), "([a-z])\\b"), raw), comp(re.findall(add(add("\\btren\\s+tia\\s+", o), "([a-z])\\s*,?\\s*lay\\s+(?:diem\\s+)?([A-Z])\\b"), raw), function ([b, a], out) { out.push([a, b]); }))).slice()) {
          [other, v] = iter(it1819);
          if (((!has(P, other)) && (eq(v, call(away, "group", 2))))) {
            put(P, other, [or(call(call(_rules(), "_lengths", raw), "get", add(o, other)), () => mul(0.8, size)), 0.0]);
          }
        }
        reach = pick(add([size], comp(call(P, "values"), function (q, out) { out.push(at(q, 0)); })), null, 1, undefined);
        _far(s, "l1a", mul((-num(size)), 1.35), 0.0, "");
        _far(s, "l1b", mul(reach, 1.35), 0.0, call(away, "group", 2), 8.0, 5.0);
        call(s, "seg", "l1a", n);
        call(s, "seg", n, o);
        call(s, "seg", o, "l1b");
        return _done(s, text);
      }
      if (truthy(ray)) {
        put(P, call(ray, "group", 1), [0.0, 0.0]);
        _ray_points(s, raw, call(ray, "group", 1), _fan(s, raw, call(ray, "group", 1)));
        return _done(s, text);
      }
      m = or(re.search("\\bduong\\s+thang\\s+([a-z])\\s+(?:di\\s+)?qua\\s+(?:hai\\s+)?(?:diem\\s+)?([A-Z])\\s*(?:va|,)\\s*([A-Z])\\b", raw), () => or(re.search("\\bduong\\s+thang\\s+()(?:di\\s+)?qua\\s+(?:hai\\s+)?(?:diem\\s+)?([A-Z])\\s*(?:va|,)\\s*([A-Z])\\b", raw), () => re.search("\\bduong\\s+thang\\s+()([A-Z])([A-Z])\\b", raw)));
      seg = re.search("\\bdoan(?:\\s+thang)?\\s+([A-Z])([A-Z])\\b", raw);
      ab = (truthy(m) ? [call(m, "group", 2), call(m, "group", 3)] : (truthy(seg) ? [call(seg, "group", 1), call(seg, "group", 2)] : null));
      beam = (truthy(ab) ? null : re.search("\\btia\\s+([A-Z])([A-Z])\\b", raw));
      if (truthy(beam)) {
        ab = [call(beam, "group", 1), call(beam, "group", 2)];
      }
      if ((!truthy(ab) || (eq(at(ab, 0), at(ab, 1))))) {
        return null;
      }
      size = or(call(call(_rules(), "_lengths", raw), "get", add(at(ab, 0), at(ab, 1))), () => 5.0);
      { const tmp1845 = iter([[0.0, 0.0], [size, 0.0]]);
        put(P, at(ab, 0), tmp1845[0]);
        put(P, at(ab, 1), tmp1845[1]);
      }
      call(s, "seg", at(ab, 0), at(ab, 1));
      if (truthy(or(m, () => beam))) {
        _far(s, "l1b", mul(size, 1.3), 0.0, (truthy(m) ? call(m, "group", 1) : ""), 0.0, (-8.0));
        call(s, "seg", at(ab, 1), "l1b");
        if (truthy(m)) {
          _far(s, "l1a", mul((-num(size)), 0.3), 0.0, "");
          call(s, "seg", "l1a", at(ab, 0));
        }
      }
      tt = re.search("trung\\s*truc(?:\\s+([a-z])(?![a-z]))?(?:\\s+cua)?", raw);
      if (truthy(tt)) {
        mid = or(re.search("trung\\s*diem\\s+([A-Z])\\b|\\b([A-Z])\\s+la\\s+trung\\s*diem", raw), () => re.search(add(add(add("cat\\s+", at(ab, 0)), at(ab, 1)), "\\s+(?:tai|o)\\s+([A-Z])()\\b"), raw));
        n = (truthy(mid) ? or(call(mid, "group", 1), () => call(mid, "group", 2)) : "");
        if (truthy(and(n, () => !truthy(call(s, "has", n))))) {
          call(s, "add", n, [div(size, 2.0), 0.0]);
        } else {
          n = "l0";
          _far(s, n, div(size, 2.0), 0.0, "");
        }
        _far(s, "l2a", div(size, 2.0), mul((-num(size)), 0.45), "");
        _far(s, "l2b", div(size, 2.0), mul(size, 0.45), or(call(tt, "group", 1), () => ""), 10.0, 4.0);
        call(s, "seg", "l2a", "l2b");
        call(s.right_angles, "append", ["l2b", n, at(ab, 1)]);
        call(s.equal, "append", [[at(ab, 0), n], [n, at(ab, 1)]]);
        on = re.search(add(add("\\b([A-Z])\\s+(?:thuoc|nam\\s+tren|tren)\\s+(?:duong\\s+)?(?:trung\\s*truc|", or(call(tt, "group", 1), () => "trung")), "\\b)"), raw);
        if (truthy(and(on, () => !truthy(call(s, "has", call(on, "group", 1)))))) {
          call(s, "add", call(on, "group", 1), [div(size, 2.0), mul(size, 0.32)]);
          call(s, "seg", call(on, "group", 1), at(ab, 0));
          call(s, "seg", call(on, "group", 1), at(ab, 1));
          call(s.equal, "append", [[call(on, "group", 1), at(ab, 0)], [call(on, "group", 1), at(ab, 1)]]);
        }
      }
      return _done(s, text);
    }
    _SHAPES = new Map([["tam", 3], ["tu", 4], ["ngu", 5], ["luc", 6], ["that", 7], ["bat", 8]]);
    function _right_at(raw, name) {
      return truthy(re.search(add(add(add(add(add(add("goc\\s+", name), "\\s+vuong|goc\\s+"), name), "\\s*(?:=|bang)\\s*90(?!\\d)|vuong\\s*tai\\s+(?:[A-Z]\\s*(?:,|va)\\s*)*"), name), "\\b"), raw));
    }
    function _four(raw, names) {
      let R_, got, ang, n, total, free, i, left, a, b, size, D_, c, hit;
      R_ = _rules();
      got = call(R_, "_angles", raw, raw);
      ang = new Map(comp(names, function (n, out) { if (!(has(got, n))) return; out.push([n, at(got, n)]); }));
      for (const it1889 of iter(names).slice()) {
        n = it1889;
        if (truthy(and((!has(ang, n)), () => _right_at(raw, n)))) {
          put(ang, n, 90.0);
        }
      }
      if (!truthy(ang)) {
        return [[0.0, 0.0], [5.2, 0.0], [6.0, 3.4], [1.2, 4.4]];
      }
      [total, free] = iter([iter(comp(ang, function (n, out) { out.push(at(ang, n)); })).reduce((s, v) => s + num(v), 0), comp(names, function (n, out) { if (!(!has(ang, n))) return; out.push(n); })]);
      if (truthy(or((!truthy(free) && (num(Math.abs(num(sub(total, 360)))) > num(0.5))), () => or(and(free, () => (num(total) >= num(360))), () => iter(comp(ang, function (n, out) { out.push((num(at(ang, n)) >= num(180))); })).some(truthy))))) {
        return null;
      }
      for (const it1897 of iter(iter(free).map((v, i) => [i, v])).slice()) {
        [i, n] = iter(it1897);
        put(ang, n, add(div(sub(360, total), iter(free).length), ((num(iter(free).length) < num(2)) ? 0.0 : mul((truthy(mod(i, 2)) ? 7.0 : (-7.0)), ((i === 2) ? 0 : 1)))));
      }
      left = sub(360, iter(comp(names, function (n, out) { out.push(at(ang, n)); })).reduce((s, v) => s + num(v), 0));
      if (truthy(free)) {
        if (Array.isArray(at(ang, at(free, (-1))))) at(ang, at(free, (-1))).push(...iter(left));
        else put(ang, at(free, (-1)), add(at(ang, at(free, (-1))), left));
      }
      [a, b] = iter([math.radians(at(ang, at(names, 0))), math.radians(sub(180.0, at(ang, at(names, 1))))]);
      for (const it1903 of iter([3.8, 3.0, 4.6, 2.2, 5.4]).slice()) {
        size = it1903;
        D_ = [mul(size, math.cos(a)), mul(size, math.sin(a))];
        c = add(add(a, math.pi), math.radians(at(ang, at(names, 3))));
        hit = call(R_, "_intersect", [5.0, 0.0], [add(5.0, math.cos(b)), math.sin(b)], D_, [add(at(D_, 0), math.cos(c)), add(at(D_, 1), math.sin(c))]);
        if (truthy(and(hit, () => and((num(add(mul(sub(at(hit, 0), 5.0), math.cos(b)), mul(at(hit, 1), math.sin(b)))) > num(0.8)), () => (num(add(mul(sub(at(hit, 0), at(D_, 0)), math.cos(c)), mul(sub(at(hit, 1), at(D_, 1)), math.sin(c)))) > num(0.8)))))) {
          return [[0.0, 0.0], [5.0, 0.0], [pyfloat(at(hit, 0)), pyfloat(at(hit, 1))], D_];
        }
      }
      return null;
    }
    function _polygon(raw, text) {
      let m, first, names, s, n, inside, regular, turn, L, r, name, t, o, spots, p, k, main, i, cut, P;
      m = re.search("\\b(tu|ngu|luc|that|bat|da)\\s*giac\\s+(?:(deu|loi)\\s+)?(?:(\\d+)\\s*canh\\s+)?([A-Z]{4,10})(?![A-Za-z])", raw);
      if ((!truthy(m) || (num(iter(new PySet(call(m, "group", 4))).length) < num(iter(call(m, "group", 4)).length)))) {
        return null;
      }
      first = re.search("tam\\s*giac\\s+(?:[a-z]+\\s+)*[A-Z]{3}\\b|hinh\\s+[a-z ]+[A-Z]{4}\\b", raw);
      if (truthy(and(first, () => (num(call(first, "start")) < num(call(m, "start")))))) {
        return null;
      }
      names = iter(call(m, "group", 4)).slice();
      if (((call(m, "group", 1) !== "da") && (!eq(at(_SHAPES, call(m, "group", 1)), iter(names).length)))) {
        return null;
      }
      s = new (_rules()._Scene)();
      n = iter(names).length;
      inside = re.search("noi\\s*tiep", raw);
      regular = truthy(re.search("giac\\s+(?:[A-Z]+\\s+)?deu", raw));
      if (truthy(or(inside, () => regular))) {
        turn = (((n === 4) && !truthy(regular)) ? [205.0, 335.0, 40.0, 115.0] : comp(range(n), function (k, out) { out.push(add(sub(270.0, div(180.0, n)), div(mul(360.0, k), n))); }));
        L = call(call(_rules(), "_lengths", raw), "get", add(at(names, 0), at(names, 1)));
        r = (truthy(and(L, () => regular)) ? div(L, mul(2, math.sin(div(math.pi, n)))) : 3.0);
        for (const it1931 of iter(zip(names, turn)).slice()) {
          [name, t] = iter(it1931);
          put(s.points, name, [mul(r, math.cos(math.radians(t))), mul(r, math.sin(math.radians(t)))]);
        }
        if (truthy(regular)) {
          call(s.equal, "append", comp(range(n), function (k, out) { out.push([at(names, k), at(names, mod(add(k, 1), n))]); }));
        }
        o = re.search("\\(\\s*([A-Z])\\b|\\btam\\s+([A-Z])\\b", raw);
        name = (truthy(o) ? or(call(o, "group", 1), () => call(o, "group", 2)) : "");
        if (truthy(and(or(inside, () => name), () => (!has(names, name))))) {
          if (truthy(name)) {
            put(s.points, name, [0.0, 0.0]);
          } else {
            name = "l0";
            _far(s, name, 0.0, 0.0, "");
          }
          if (truthy(inside)) {
            call(s.circles, "append", new Map([["center", name], ["r", r]]));
            s.ring = [name, r];
          }
        }
      } else {
        if ((n === 4)) {
          spots = _four(raw, names);
          if (!truthy(spots)) {
            return null;
          }
          for (const it1950 of iter(zip(names, spots)).slice()) {
            [name, p] = iter(it1950);
            put(s.points, name, p);
          }
          for (const it1952 of iter(iter(names).map((v, i) => [i, v])).slice()) {
            [k, name] = iter(it1952);
            if (truthy(_right_at(raw, name))) {
              call(s.right_angles, "append", [at(names, sub(k, 1)), name, at(names, mod(add(k, 1), 4))]);
            }
          }
        } else {
          for (const it1956 of iter(iter(names).map((v, i) => [i, v])).slice()) {
            [k, name] = iter(it1956);
            t = math.radians(add(sub(270.0, div(180.0, n)), div(mul(360.0, k), n)));
            put(s.points, name, [mul(3.4, math.cos(t)), mul((truthy(mod(k, 2)) ? 3.0 : 2.6), math.sin(t))]);
          }
        }
      }
      call(s.polygons, "append", names);
      if (truthy(and(re.search("duong\\s*cheo", raw), () => (n === 4)))) {
        call(s, "seg", at(names, 0), at(names, 2));
        call(s, "seg", at(names, 1), at(names, 3));
      }
      if (truthy(and(re.search("duong\\s*cheo", raw), () => (num(n) > num(4))))) {
        main = (truthy(re.search("duong\\s*cheo\\s+(?:chinh|lon|dai\\s+nhat|di\\s+qua\\s+tam|qua\\s+tam)", raw)) && (mod(n, 2) === 0));
        for (const it1965 of iter(range(n)).slice()) {
          i = it1965;
          for (const it1966 of iter(range(add(i, 2), n)).slice()) {
            k = it1966;
            if (((!eq(mod(add(k, 1), n), i)) && (!truthy(main) || (eq(sub(k, i), Math.floor(div(n, 2))))))) {
              call(s, "seg", at(names, i), at(names, k));
            }
          }
        }
      }
      if (truthy(and(re.search("duong\\s*cheo", raw), () => (n === 4)))) {
        cut = re.search("cat\\s+nhau\\s+(?:tai|o)\\s+([A-Z])\\b", raw);
        if (truthy(and(cut, () => !truthy(call(s, "has", call(cut, "group", 1)))))) {
          P = s.points;
          call(s, "add", call(cut, "group", 1), call(_rules(), "_intersect", at(P, at(names, 0)), at(P, at(names, 2)), at(P, at(names, 1)), at(P, at(names, 3))));
        }
      }
      return _done(s, text);
    }
    function _two_circles(raw, text) {
      let got, o, a, q, b, r1, r2, s, d, names, inner, touch, x, h;
      if (!truthy(re.search("(?:hai|2)\\s+duong\\s+tron|duong\\s+tron\\s*\\([^()]*\\)\\s*(?:va|,)\\s*(?:duong\\s+tron\\s*)?\\(", raw))) {
        return null;
      }
      got = re.findall(add(add("\\(\\s*([A-Z])\\s*(?:[;,]\\s*(?:[Rr]'?\\s*=?\\s*)?(", _NUM), ")?[^()]*)?\\)"), raw);
      if (((num(iter(got).length) < num(2)) || (eq(at(at(got, 0), 0), at(at(got, 1), 0))))) {
        return null;
      }
      [[o, a], [q, b]] = iter([at(got, 0), at(got, 1)]);
      [r1, r2] = iter([(truthy(a) ? _f(a) : 3.0), (truthy(b) ? _f(b) : 2.2)]);
      s = new (_rules()._Scene)();
      d = call(call(_rules(), "_lengths", raw), "get", add(o, q));
      names = re.search("\\b(?:tai|o)\\s+(?:hai\\s+diem\\s+)?(?:phan\\s+biet\\s+)?([A-Z])(?:\\s*(?:va|,)\\s*([A-Z]))?\\b", raw);
      inner = re.search("tiep\\s*xuc\\s+trong|dung\\s+nhau", raw);
      touch = re.search("tiep\\s*xuc", raw);
      if (truthy(re.search("dong\\s*tam", raw))) {
        d = 0.0;
      } else {
        if (truthy(touch)) {
          d = (truthy(inner) ? Math.abs(num(sub(r1, r2))) : add(r1, r2));
        } else {
          if (truthy(re.search("cat\\s+nhau", raw))) {
            d = or(d, () => pick([add(Math.abs(num(sub(r1, r2))), mul(0.35, pick([r1, r2], null, -1, undefined))), mul(0.75, add(r1, r2))], null, 1, undefined));
            if (!((num(Math.abs(num(sub(r1, r2)))) < num(d) && num(d) < num(add(r1, r2))))) {
              return null;
            }
          } else {
            d = or(d, () => add(add(r1, r2), 1.2));
          }
        }
      }
      if ((d === 0)) {
        return null;
      }
      { const tmp2002 = iter([[0.0, 0.0], [d, 0.0]]);
        put(s.points, o, tmp2002[0]);
        put(s.points, q, tmp2002[1]);
      }
      if (Array.isArray(s.circles)) s.circles.push(...iter([new Map([["center", o], ["r", r1]]), new Map([["center", q], ["r", r2]])]));
      else s.circles = add(s.circles, [new Map([["center", o], ["r", r1]]), new Map([["center", q], ["r", r2]])]);
      call(s, "seg", o, q);
      if (truthy(and(names, () => touch))) {
        call(s, "add", call(names, "group", 1), [(((num(r1) >= num(r2)) || !truthy(inner)) ? r1 : (-num(r1))), 0.0]);
      } else {
        if (truthy(and(names, () => call(names, "group", 2)))) {
          x = div(sub(add(mul(d, d), mul(r1, r1)), mul(r2, r2)), mul(2, d));
          h = sub(mul(r1, r1), mul(x, x));
          if ((num(h) <= num(0))) {
            return null;
          }
          call(s, "add", call(names, "group", 1), [x, math.sqrt(h)]);
          call(s, "add", call(names, "group", 2), [x, (-num(math.sqrt(h)))]);
          call(s, "seg", call(names, "group", 1), call(names, "group", 2));
        }
      }
      return _done(s, text);
    }
    function _number_line(raw) {
      let ray, figure_sets, t, solved, hops, vals, v, p, mixed, sign, whole, top, low, root, a, till, ends, b, label, s, parts, lo, hi, step_, w, k, crowded, edge, closed, opening, way, tall, q, mid, half, run, lo_, hi_, _c, _d, x1, x2, i, out_, names;
      ray = re.search("\\btia\\s*so\\b", raw);
      if ((!truthy(ray) && !truthy(re.search("truc\\s*so", raw)))) {
        return null;
      }
      figure_sets = Z;
      t = call(call(raw, "replace", "\u2212", "-"), "replace", "\u2013", "-");
      if (truthy(call(figure_sets, "fault", raw))) {
        return null;
      }
      [solved, hops] = iter([call(figure_sets, "solve", raw), call(figure_sets, "jumps", raw)]);
      vals = [];
      if (truthy(hops)) {
        for (const it2029 of iter(add([at(at(hops, 0), 0)], comp(hops, function (h, out) { out.push(at(h, 1)); }))).slice()) {
          v = it2029;
          call(vals, "append", [v, fmt(v)]);
        }
        t = "";
      } else {
        if (truthy(solved)) {
          for (const it2033 of iter(at(solved, "parts")).slice()) {
            p = it2033;
            if (Array.isArray(vals)) vals.push(...iter(comp([at(p, 0), at(p, 1)], function (v, out) { if (!((num(Math.abs(num(v))) < num(100000000.0)) && iter(comp(vals, function (q, out) { out.push((!eq(v, at(q, 0)))); })).every(truthy))) return; out.push([v, call(figure_sets, "label", v)]); })));
            else vals = add(vals, comp([at(p, 0), at(p, 1)], function (v, out) { if (!((num(Math.abs(num(v))) < num(100000000.0)) && iter(comp(vals, function (q, out) { out.push((!eq(v, at(q, 0)))); })).every(truthy))) return; out.push([v, call(figure_sets, "label", v)]); }));
          }
          if (Array.isArray(vals)) vals.push(...iter(comp(add(at(solved, "dots"), at(solved, "marks")), function (v, out) { if (!iter(comp(vals, function (q, out) { out.push((!eq(v, at(q, 0)))); })).every(truthy)) return; out.push([v, call(figure_sets, "label", v)]); })));
          else vals = add(vals, comp(add(at(solved, "dots"), at(solved, "marks")), function (v, out) { if (!iter(comp(vals, function (q, out) { out.push((!eq(v, at(q, 0)))); })).every(truthy)) return; out.push([v, call(figure_sets, "label", v)]); }));
          t = "";
        }
      }
      mixed = "(?<![\\d.,/])(-?)(\\d+)\\s+(\\d+)\\s*/\\s*(\\d+)(?!\\d)";
      for (const it2038 of iter(re.findall(mixed, t)).slice()) {
        [sign, whole, top, low] = iter(it2038);
        if (truthy(pyfloat(low))) {
          v = add(pyfloat(whole), div(pyfloat(top), pyfloat(low)));
          call(vals, "append", [(truthy(sign) ? (-num(v)) : v), mod("%s%s %s/%s", [sign, whole, top, low])]);
        }
      }
      t = re.sub(mixed, " ", t);
      root = "(-?)\\s*(?:\\\\sqrt\\s*\\{?|\\u221a\\s*[({]?|\\bsqrt\\s*\\(?|\\bcan\\s+(?:bac\\s+hai\\s+(?:cua\\s+)?)?)\\s*(\\d+)\\s*[)}]?";
      for (const it2044 of iter(re.findall(root, t)).slice()) {
        [sign, a] = iter(it2044);
        call(vals, "append", [mul((truthy(sign) ? (-1.0) : 1.0), math.sqrt(pyfloat(a))), add(add(sign, "\u221a"), a)]);
      }
      t = re.sub(root, " ", t);
      till = (truthy(ray) ? re.search("\\btu\\s+(\\d+)\\s+den\\s+(\\d+)", t) : null);
      if (truthy(till)) {
        t = call(t, "replace", call(till, "group", 0), " ");
        ends = sorted([_f(call(till, "group", 1)), _f(call(till, "group", 2))], null);
        if (!((num(at(ends, 0)) < num(at(ends, 1))))) {
          return null;
        }
      }
      for (const it2053 of iter(re.findall("(?<![A-Za-z0-9])(-?\\d+(?:[.,]\\d+)?)(?:\\s*/\\s*(\\d+))?(?![A-Za-z0-9])", t)).slice()) {
        [a, b] = iter(it2053);
        v = div(_f(a), (truthy(and(b, () => pyfloat(b))) ? pyfloat(b) : 1.0));
        label = add(call(a, "replace", ".", ","), (truthy(b) ? add("/", b) : ""));
        if (iter(comp(vals, function (q, out) { out.push((!eq(label, at(q, 1)))); })).every(truthy)) {
          call(vals, "append", [v, label]);
        }
      }
      if (truthy(re.search("so\\s+doi\\s+(?:cua|voi)", raw))) {
        if (Array.isArray(vals)) vals.push(...iter(comp(vals, function ([v, label], out) { if (!truthy(and(v, () => iter(comp(vals, function (q, out) { out.push((num(Math.abs(num(add(v, at(q, 0))))) > num(1e-09))); })).every(truthy)))) return; out.push([(-num(v)), ((slice(label, null, 1) === "-") ? slice(label, 1, null) : add("-", label))]); })));
        else vals = add(vals, comp(vals, function ([v, label], out) { if (!truthy(and(v, () => iter(comp(vals, function (q, out) { out.push((num(Math.abs(num(add(v, at(q, 0))))) > num(1e-09))); })).every(truthy)))) return; out.push([(-num(v)), ((slice(label, null, 1) === "-") ? slice(label, 1, null) : add("-", label))]); }));
      }
      if (truthy(and(ray, () => iter(comp(vals, function (v, out) { out.push((num(at(v, 0)) < num(0))); })).some(truthy)))) {
        return null;
      }
      if ((!truthy(or(vals, () => or(ray, () => solved))) || (num(pick(add([0.0], comp(vals, function (v, out) { out.push(Math.abs(num(at(v, 0)))); })), null, 1, undefined)) > num(1000000.0)))) {
        return null;
      }
      s = new (_rules()._Scene)();
      parts = (truthy(hops) ? [] : (truthy(solved) ? at(solved, "parts") : _intervals(raw)));
      [lo, hi] = iter([pick(add([0.0], comp(vals, function (v, out) { out.push(at(v, 0)); })), null, -1, undefined), pick(add([0.0], comp(vals, function (v, out) { out.push(at(v, 0)); })), null, 1, undefined)]);
      if (truthy(ray)) {
        [lo, hi] = iter([0.0, pick([hi, (truthy(till) ? at(ends, 1) : (truthy(vals) ? 0.0 : 10.0))], null, 1, undefined)]);
        if (truthy(till)) {
          lo = (iter(comp(vals, function (v, out) { out.push((num(at(v, 0)) >= num(at(ends, 0)))); })).every(truthy) ? at(ends, 0) : 0.0);
        }
      }
      step_ = 1.0;
      while ((num(div(sub(hi, lo), step_)) > num((truthy(ray) ? 20 : 10)))) {
        step_ = mul(step_, ((has([1.0, 10.0, 100.0, 1000.0, 10000.0, 100000.0], step_)) ? 2.0 : 5.0));
      }
      [a, b] = iter([mul(sub(math.floor(div(lo, step_)), 1), step_), mul(add(math.ceil(div(hi, step_)), 1), step_)]);
      if (truthy(ray)) {
        a = mul(math.floor(div(lo, step_)), step_);
      }
      w = sub(b, a);
      _far(s, "l1a", a, 0.0, "");
      _far(s, "l1b", add(b, mul(0.04, w)), 0.0, "");
      call(s.arrows, "append", ["l1a", "l1b"]);
      k = (truthy(ray) ? a : add(a, step_));
      while ((num(k) < num(sub(b, 1e-09)))) {
        call(s.curves, "append", [[k, mul((-0.012), w)], [k, mul(0.012, w)]]);
        crowded = ((num(div(sub(hi, lo), step_)) > num(14)) && (mod(Math.trunc(pyfloat(math.floor(add(div(sub(k, a), step_), 0.5)))), 2) === 1));
        if ((!truthy(crowded) && iter(comp(vals, function (v, out) { out.push((num(Math.abs(num(sub(k, at(v, 0))))) > num((!truthy(solved) ? 1e-09 : mul(0.045, w))))); })).every(truthy))) {
          call(s.texts, "append", new Map([["x", k], ["y", 0.0], ["t", fmt(k)], ["dx", 0.0], ["dy", 24.0]]));
        }
        if (Array.isArray(k)) k.push(...iter(step_));
        else k = add(k, step_);
      }
      for (const it2088 of iter(vals).slice()) {
        [v, label] = iter(it2088);
        edge = comp(parts, function (p, out) { if (!(has([at(p, 0), at(p, 1)], v))) return; out.push([((eq(at(p, 0), v)) ? at(p, 2) : at(p, 3)), (eq(at(p, 0), v))]); });
        if (truthy(edge)) {
          [closed, opening] = iter(at(edge, 0));
          [way, tall] = iter([(truthy(opening) ? 1.0 : (-1.0)), mul(0.05, w)]);
          if (truthy(closed)) {
            call(s.curves, "append", [[add(v, mul(mul(way, 0.35), tall)), tall], [v, tall], [v, (-num(tall))], [add(v, mul(mul(way, 0.35), tall)), (-num(tall))]]);
          } else {
            call(s.curves, "append", comp(range((-8), 9), function (i, out) { out.push([add(v, mul(mul(mul(way, 0.4), tall), sub(1.0, math.cos(div(mul(math.pi, i), 16.0))))), mul(tall, math.sin(div(mul(math.pi, i), 16.0)))]); }));
          }
          call(s.texts, "append", new Map([["x", v], ["y", 0.0], ["t", label], ["dx", 0.0], ["dy", 30.0]]));
          continue;
        }
        call(s.dots, "append", [v, 0.0]);
        call(s.texts, "append", new Map([["x", v], ["y", 0.0], ["t", label], ["dx", 0.0], ["dy", (truthy(hops) ? 24.0 : (-12.0))]]));
      }
      for (const it2101 of iter(hops).slice()) {
        [p, q] = iter(it2101);
        [mid, half] = iter([div(add(p, q), 2.0), div(sub(q, p), 2.0)]);
        run = comp(range(23), function (i, out) { out.push([sub(mid, mul(half, math.cos(div(mul(math.pi, i), 24.0)))), mul(mul(0.09, w), math.sin(div(mul(math.pi, i), 24.0)))]); });
        call(s.curves, "append", run);
        k = iter(s.hidden).length;
        _far(s, mod("h%da", k), at(at(run, (-1)), 0), at(at(run, (-1)), 1), "");
        _far(s, mod("h%db", k), q, mul(0.012, w), "");
        call(s.arrows, "append", [mod("h%da", k), mod("h%db", k)]);
      }
      for (const it2109 of iter(parts).slice()) {
        [lo_, hi_, _c, _d] = iter(it2109);
        [x1, x2] = iter([pick([lo_, a], null, 1, undefined), pick([hi_, b], null, -1, undefined)]);
        for (const it2111 of iter(range((-3), 4)).slice()) {
          i = it2111;
          call(s.curves, "append", [[x1, mul(mul(0.0025, w), i)], [x2, mul(mul(0.0025, w), i)]]);
        }
      }
      out_ = call(s, "out");
      names = re.findall("\\b[A-Z]\\b", raw);
      if (truthy(names)) {
        put(out_, "aliases", new Map(comp(names, function (n, out) { out.push([n, n]); })));
      }
      if (truthy(and(solved, () => at(solved, "note")))) {
        put(out_, "note", at(solved, "note"));
      }
      return out_;
    }
    function _intervals(raw) {
      let t, n, m, many, a, b, low, top, out_, op, v;
      t = call(call(call(call(call(call(raw, "replace", "\u2264", "<="), "replace", "\u2265", ">="), "replace", "\\leq", "<="), "replace", "\\geq", ">="), "replace", "\\le", "<="), "replace", "\\ge", ">=");
      t = call(call(t, "replace", "\\infty", "\u221e"), "replace", "\u2212", "-");
      n = "(-?\\d+(?:[.,]\\d+)?)";
      m = re.search(add(add(n, "\\s*(<=|<)\\s*x\\s*(<=|<)\\s*"), n), t);
      if (truthy(m)) {
        return [[_f(call(m, "group", 1)), _f(call(m, "group", 4)), (call(m, "group", 2) === "<="), (call(m, "group", 3) === "<=")]];
      }
      many = [];
      for (const it2131 of iter(re.finditer(add(add(add(add("([\\[(])\\s*(?:", n), "|-\\s*\\u221e)\\s*;\\s*(?:"), n), "|\\+?\\s*\\u221e)\\s*([\\])])"), t)).slice()) {
        m = it2131;
        if (truthy(or(call(m, "group", 2), () => call(m, "group", 3)))) {
          call(many, "append", [(truthy(call(m, "group", 2)) ? _f(call(m, "group", 2)) : (-1000000000.0)), (truthy(call(m, "group", 3)) ? _f(call(m, "group", 3)) : 1000000000.0), (call(m, "group", 1) === "["), (call(m, "group", 4) === "]")]);
        }
      }
      if (truthy(and((num(iter(many).length) > num(1)), () => re.search("\\u2229|\\\\cap\\b|\\bgiao\\b", t)))) {
        [a, b] = iter([at(many, 0), at(many, 1)]);
        low = (((num(at(a, 0)) > num(at(b, 0))) || ((eq(at(a, 0), at(b, 0))) && !truthy(at(a, 2)))) ? a : b);
        top = (((num(at(a, 1)) < num(at(b, 1))) || ((eq(at(a, 1), at(b, 1))) && !truthy(at(a, 3)))) ? a : b);
        return [[at(low, 0), at(top, 1), at(low, 2), at(top, 3)]];
      }
      if (((num(iter(many).length) > num(1)) && !truthy(re.search("\\u222a|\\\\cup\\b|\\bhop\\b|\\bhoac\\b|\\bva\\b|,", t)))) {
        many = slice(many, null, 1);
      }
      out_ = [];
      if (truthy(many)) {
        return many;
      }
      for (const it2144 of iter(re.findall(add("x\\s*(<=|>=|<|>)\\s*", n), t)).slice()) {
        [op, v] = iter(it2144);
        call(out_, "append", ((at(op, 0) === ">") ? [_f(v), 1000000000.0, (op === ">="), false] : [(-1000000000.0), _f(v), false, (op === "<=")]));
      }
      return slice(out_, null, 2);
    }
    function _unit_circle(raw) {
      let s, n, x, y, a, b, t, p, q, hit, frac, deg, k, c, d;
      if (!truthy(re.search("duong\\s*tron\\s*luong\\s*giac", raw))) {
        return null;
      }
      s = new (_rules()._Scene)();
      for (const it2153 of iter([["O", 0.0, 0.0], ["A", 1.0, 0.0], ["B", 0.0, 1.0], ["A'", (-1.0), 0.0], ["B'", 0.0, (-1.0)]]).slice()) {
        [n, x, y] = iter(it2153);
        put(s.points, n, [x, y]);
      }
      call(s.circles, "append", new Map([["center", "O"], ["r", 1.0]]));
      for (const it2156 of iter([["l1a", "l1b", "x", [(-1.35), 0.0], [1.4, 0.0]], ["l2a", "l2b", "y", [0.0, (-1.35)], [0.0, 1.4]]]).slice()) {
        [a, b, t, p, q] = iter(it2156);
        _far(s, a, at(p, 0), at(p, 1), "");
        _far(s, b, at(q, 0), at(q, 1), t, ((t === "x") ? 0.0 : 12.0), ((t === "x") ? 16.0 : 4.0));
        call(s.arrows, "append", [a, b]);
      }
      hit = re.search(add(add("(-?", _NUM), ")\\s*(?:\\u00b0|do\\b)"), raw);
      frac = re.search("(-?\\d*)\\s*(?:pi|\\u03c0)\\s*(?:/\\s*(\\d+))?", raw);
      deg = null;
      if (truthy(hit)) {
        deg = _f(call(hit, "group", 1));
      } else {
        if (truthy(frac)) {
          k = call(frac, "group", 1);
          deg = div(mul(180.0, ((!has(["", "-"], k)) ? pyfloat(k) : (truthy(k) ? (-1.0) : 1.0))), pyfloat(or(call(frac, "group", 2), () => 1)));
        }
      }
      if ((deg !== null)) {
        t = math.radians(deg);
        [c, d] = iter([math.cos(t), math.sin(t)]);
        put(s.points, "M", [c, d]);
        call(s, "seg", "O", "M");
        if (((num(Math.abs(num(c))) > num(1e-06)) && (num(Math.abs(num(d))) > num(1e-06)))) {
          if (Array.isArray(s.dashes)) s.dashes.push(...iter([[[c, d], [c, 0.0]], [[c, d], [0.0, d]]]));
          else s.dashes = add(s.dashes, [[[c, d], [c, 0.0]], [[c, d], [0.0, d]]]);
          if ((num(0) < num(deg) && num(deg) < num(180))) {
            call(s.angles, "append", new Map([["at", "O"], ["from", "A"], ["to", "M"], ["n", 1], ["text", (truthy(hit) ? add(fmt(deg), "\u00b0") : "")]]));
          }
        }
      }
      return call(s, "out");
    }
    function _vectors(raw, text) {
      let got, a, b, s, spots, n;
      if (truthy(or(!truthy(re.search("vec\\s*to", raw)), () => re.search("tam\\s*giac\\s+[A-Z]{3}|hinh\\s+[a-z ]*[A-Z]{4}", raw)))) {
        return null;
      }
      got = [];
      for (const it2185 of iter(re.findall("\\b([A-Z])([A-Z])\\b", raw)).slice()) {
        [a, b] = iter(it2185);
        if (((!eq(a, b)) && (!has(got, [a, b])))) {
          call(got, "append", [a, b]);
        }
      }
      if (!truthy(got)) {
        return null;
      }
      s = new (_rules()._Scene)();
      spots = [[0.0, 0.0], [4.6, 0.9], [1.6, 3.4], [6.0, 4.0], [(-1.4), 1.8], [3.0, (-1.8)]];
      for (const it2192 of iter(comp(got, function (pair, out) { iter(pair).forEach(function (x) { out.push(x); }); })).slice()) {
        n = it2192;
        if (!truthy(call(s, "has", n))) {
          if ((num(iter(s.points).length) >= num(iter(spots).length))) {
            return null;
          }
          put(s.points, n, at(spots, iter(s.points).length));
        }
      }
      if (Array.isArray(s.arrows)) s.arrows.push(...iter(got));
      else s.arrows = add(s.arrows, got);
      return call(s, "out");
    }
    function early(text) {
      let raw;
      raw = plain(text);
      return or(_unit_circle(raw), () => or(_two_circles(raw, text), () => _polygon(raw, text)));
    }
    function basic(text) {
      let raw, build, got;
      raw = plain(text);
      for (const it2210 of iter([function () { return _number_line(raw); }, function () { return _angle_basic(raw, text); }, function () { return _crossing_lines(raw, text); }, function () { return _vectors(raw, text); }, function () { return _line_basic(raw, text); }]).slice()) {
        build = it2210;
        got = build();
        if (truthy(got)) {
          return got;
        }
      }
      return null;
    }
    _AFFINE = ["mid", "on", "on2", "ext", "free", "free2", "cut", "cut2"];
    function _solid_done(s, text, faces, edges) {
      let R_, P, figure_solid, before_, fixed, i, seg, need, seen;
      R_ = _rules();
      P = s.points;
      figure_solid = K;
      before_ = iter(s.segments).length;
      call(R_, "_constructions", text, s, null, _AFFINE);
      call(figure_solid, "named_lines", s, plain(text), faces);
      function support(n) {
        let a, b, foot, t;
        if ((iter(comp(faces, function (f, out) { out.push((has(f, n))); })).some(truthy) || (!has(P, n)))) {
          return [n];
        }
        for (const it2237 of iter(edges).slice()) {
          [a, b] = iter(it2237);
          if (((has(P, a)) && (has(P, b)))) {
            [foot, t] = iter(call(R_, "_foot", at(P, n), at(P, a), at(P, b)));
            if (((num(call(R_, "_dist", foot, at(P, n))) < num(1e-06)) && (num(0) <= num(t) && num(t) <= num(1)))) {
              return [a, b];
            }
          }
        }
        return ["?"];
      }
      fixed = [];
      for (const it2244 of iter(iter(s.segments).map((v, i) => [i, v])).slice()) {
        [i, seg] = iter(it2244);
        if ((num(i) < num(before_))) {
          call(fixed, "append", seg);
          continue;
        }
        need = add(support(at(seg, 0)), support(at(seg, 1)));
        seen = iter(comp(faces, function (f, out) { out.push(iter(comp(need, function (k, out) { out.push((has(f, k))); })).every(truthy)); })).some(truthy);
        call(fixed, "append", (truthy(seen) ? [at(seg, 0), at(seg, 1)] : [at(seg, 0), at(seg, 1), "d"]));
      }
      s.segments = fixed;
      call(R_, "_measures", text, s);
      return call(s, "out");
    }
    function _box(raw, text, m) {
      let n, L, cube, side, base, amount, long_, wide, tall, foot, w, dep, h, k, lean, s, rise, flat, i, a, b, d, faces, edges;
      n = iter(call(call(call(m, "group", 0), "replace", ".", ""), "replace", " ", "")).slice();
      if ((num(iter(new PySet(n)).length) < num(8))) {
        return null;
      }
      L = call(_rules(), "_lengths", raw);
      function size(a, b, other) {
        return or(call(L, "get", add(at(n, a), at(n, b))), () => or(call(L, "get", add(at(n, b), at(n, a))), () => other));
      }
      cube = re.search("lap\\s*phuong", raw);
      side = re.search(add(add("canh\\s*(?:bang|=|la)?\\s*(", _NUM), ")"), raw);
      base = (truthy(and(side, () => cube)) ? _f(call(side, "group", 1)) : (truthy(cube) ? 4.0 : 5.0));
      amount = _rules()._amount;
      [long_, wide, tall] = iter([amount(raw, "dai"), amount(raw, "rong"), amount(raw, "cao")]);
      foot = (truthy(cube) ? null : amount(raw, "(?:hinh\\s+vuong\\s+canh|canh\\s+day)"));
      if (truthy(and(foot, () => and(!truthy(long_), () => !truthy(wide))))) {
        const same2271 = foot;
        long_ = same2271;
        wide = same2271;
      }
      if (!truthy(cube)) {
        base = or(long_, () => (truthy(tall) ? mul(tall, 1.2) : base));
      }
      w = (truthy(cube) ? base : size(1, 2, size(3, 0, base)));
      dep = (truthy(cube) ? base : size(0, 1, size(2, 3, or(wide, () => mul(w, 0.7)))));
      h = (truthy(cube) ? base : size(0, 4, size(1, 5, or(tall, () => mul(w, 0.75)))));
      k = mul(0.42, dep);
      lean = (truthy(or(cube, () => re.search("chu\\s*nhat|dung|lang\\s*tru\\s+tu\\s*giac\\s+deu", raw))) ? 0.0 : mul(0.22, h));
      s = new (_rules()._Scene)();
      rise = mul(0.9, k);
      if (truthy(and((lean === 0.0), () => and(re.search(add(add(add(add(add(add("\\b(?:", at(n, 0)), at(n, 6)), "|"), at(n, 6)), at(n, 0)), ")\\b"), raw), () => (num(Math.abs(num(sub(mul(sub(h, rise), k), mul(rise, sub(w, k)))))) < num(mul(mul(0.35, k), pick([0.1, Math.abs(num(sub(w, k)))], null, 1, undefined)))))))) {
        rise = mul(0.45, k);
      }
      flat = [[k, rise], [0.0, 0.0], [w, 0.0], [add(w, k), rise]];
      for (const it2284 of iter(range(4)).slice()) {
        i = it2284;
        put(s.points, at(n, i), [pyfloat(at(at(flat, i), 0)), pyfloat(at(at(flat, i), 1))]);
        put(s.points, at(n, add(i, 4)), [add(at(at(flat, i), 0), lean), add(at(at(flat, i), 1), h)]);
      }
      for (const it2287 of iter([[0, 1, 1], [0, 3, 1], [0, 4, 1], [1, 2, 0], [2, 3, 0], [1, 5, 0], [2, 6, 0], [3, 7, 0], [4, 5, 0], [5, 6, 0], [6, 7, 0], [7, 4, 0]]).slice()) {
        [a, b, d] = iter(it2287);
        call(s, "seg", at(n, a), at(n, b), truthy(d));
      }
      faces = [[at(n, 1), at(n, 2), at(n, 6), at(n, 5)], [at(n, 2), at(n, 3), at(n, 7), at(n, 6)], [at(n, 4), at(n, 5), at(n, 6), at(n, 7)]];
      edges = comp(s.segments, function (x, out) { out.push([at(x, 0), at(x, 1)]); });
      return _solid_done(s, text, faces, edges);
    }
    function _prism(raw, text, m) {
      let n, s, flat, h, lean, figure_solid, low, dx, dy, i, a, b, d, faces;
      n = iter(call(call(call(m, "group", 0), "replace", ".", ""), "replace", " ", "")).slice();
      if ((num(iter(new PySet(n)).length) < num(6))) {
        return null;
      }
      s = new (_rules()._Scene)();
      [flat, h] = iter([[[0.0, 0.0], [1.9, (-1.5)], [5.2, 0.0]], 4.4]);
      lean = (truthy(re.search("\\bxien\\b", raw)) ? 1.1 : 0.0);
      figure_solid = K;
      low = call(figure_solid, "lean", raw, n, flat);
      [dx, dy] = iter((truthy(low) ? [sub(at(at(low, 1), 0), at(at(flat, 0), 0)), sub(at(at(low, 1), 1), at(at(flat, 0), 1))] : [lean, 0.0]));
      for (const it2305 of iter(range(3)).slice()) {
        i = it2305;
        put(s.points, at(n, i), at(flat, i));
        put(s.points, at(n, add(i, 3)), [add(at(at(flat, i), 0), dx), add(add(at(at(flat, i), 1), dy), h)]);
      }
      for (const it2308 of iter([[0, 1, 0], [1, 2, 0], [0, 2, 1], [0, 3, 0], [1, 4, 0], [2, 5, 0], [3, 4, 0], [4, 5, 0], [3, 5, 0]]).slice()) {
        [a, b, d] = iter(it2308);
        call(s, "seg", at(n, a), at(n, b), truthy(d));
      }
      if (truthy(low)) {
        put(s.points, at(low, 0), at(low, 1));
        call(s, "seg", at(n, 3), at(low, 0), true);
        call(s, "seg", at(n, 0), at(low, 0), true);
        call(s.right_angles, "append", [at(n, 3), at(low, 0), at(n, 0)]);
      }
      faces = [[at(n, 0), at(n, 1), at(n, 4), at(n, 3)], [at(n, 1), at(n, 2), at(n, 5), at(n, 4)], [at(n, 3), at(n, 4), at(n, 5)]];
      return _solid_done(s, text, faces, comp(s.segments, function (x, out) { out.push([at(x, 0), at(x, 1)]); }));
    }
    function _pyramid(raw, text, top, base) {
      let s, P, n, flat, ab, cd, long_cd, figure_solid, slab, bent, name, p, up, foot, stand, high, cx, cy, R_, even, o, center, on, at_, back, i, j, near, faces, edges;
      if ((num(iter(new PySet(add([top], base))).length) < num(add(iter(base).length, 1)))) {
        return null;
      }
      s = new (_rules()._Scene)();
      P = s.points;
      n = iter(base).length;
      flat = ((n === 3) ? [[0.0, 0.0], [1.9, (-1.6)], [5.4, 0.0]] : [[1.9, 1.5], [0.0, 0.0], [4.4, 0.0], [6.3, 1.5]]);
      if (truthy(and((n === 4), () => re.search("day\\s+(?:[A-Z]{4}\\s+)?(?:la\\s+)?hinh\\s*thang|hinh\\s*thang", raw)))) {
        flat = [[1.9, 1.5], [0.0, 0.0], [2.9, 0.0], [6.3, 1.5]];
        [ab, cd] = iter([add(at(base, 0), at(base, 1)), add(at(base, 2), at(base, 3))]);
        if (truthy(re.search(add(add(add(add(add(add(add(add(add(add(add(add(add(add(add(ab, "\\s*(?://|song\\s*song\\s+(?:voi\\s+)?)\\s*"), cd), "|"), cd), "\\s*(?://|song\\s*song\\s+(?:voi\\s+)?)\\s*"), ab), "|day\\s*lon\\s+(?:la\\s+)?(?:"), ab), "|"), cd), ")|(?:"), ab), "|"), cd), ")\\s+la\\s+day\\s*(?:lon|nho)"), raw))) {
          long_cd = re.search(add(add(add(add(add(add(add(add(add("day\\s*lon\\s+(?:la\\s+)?", cd), "|"), cd), "\\s+la\\s+day\\s*lon|"), ab), "\\s+la\\s+day\\s*nho|"), cd), "\\s*=\\s*[2-9]\\s*"), ab), raw);
          flat = (truthy(long_cd) ? [[1.9, 1.5], [0.95, 0.75], [4.4, 0.0], [6.3, 1.5]] : [[1.9, 1.5], [0.0, 0.0], [5.35, 0.75], [6.3, 1.5]]);
        }
      }
      figure_solid = K;
      slab = ((n === 4) ? call(figure_solid, "trapezoid", raw, base) : null);
      if (truthy(slab)) {
        flat = at(slab, 0);
        if (Array.isArray(s.right_angles)) s.right_angles.push(...iter(at(slab, 1)));
        else s.right_angles = add(s.right_angles, at(slab, 1));
      }
      bent = (((n === 4) && !truthy(slab)) ? call(figure_solid, "crooked", raw, base) : null);
      flat = or(bent, () => flat);
      for (const it2343 of iter(zip(base, flat)).slice()) {
        [name, p] = iter(it2343);
        put(P, name, p);
      }
      up = re.search(add(add(add(add("\\b(?:", top), "([A-Z])|([A-Z])"), top), ")\\s+(?:vuong\\s*goc|\\u22a5)\\s*(?:voi\\s+)?(?:day|mat\\s*(?:phang\\s*)?(?:day)?\\s*\\(?|mp\\s*\\(?|\\()"), raw);
      foot = "";
      if (truthy(up)) {
        foot = or(call(up, "group", 1), () => call(up, "group", 2));
      }
      stand = (!truthy(foot) ? call(figure_solid, "foot", raw, top, base, P) : null);
      if (truthy(stand)) {
        foot = at(stand, 0);
        put(P, foot, at(stand, 1));
      }
      high = (truthy(foot) ? null : re.search(add(add("(?:duong\\s*cao|chieu\\s*cao)\\s+(?:la\\s+)?", top), "([A-Z])\\b"), raw));
      foot = or(foot, () => (truthy(high) ? call(high, "group", 1) : ""));
      [cx, cy] = iter([div(iter(comp(flat, function (p, out) { out.push(at(p, 0)); })).reduce((s, v) => s + num(v), 0), n), div(iter(comp(flat, function (p, out) { out.push(at(p, 1)); })).reduce((s, v) => s + num(v), 0), n)]);
      R_ = _rules();
      if ((n === 4)) {
        [cx, cy] = iter(call(R_, "_intersect", at(flat, 0), at(flat, 2), at(flat, 1), at(flat, 3)));
      }
      even = re.search("chop\\s+(?:(?:tam|tu)\\s*giac\\s+)?deu\\b|chop\\s+[A-Z]\\.\\s?[A-Z]{3,4}\\s+deu\\b", raw);
      o = re.search(add(add(add(add(add(add("\\btam\\s+([A-Z])\\b|\\b([A-Z])\\s+la\\s+(?:trong\\s*tam|tam|giao\\s*diem\\s+(?:cua\\s+)?(?:hai\\s+duong\\s*cheo|", at(base, 0)), at(base, ((n === 4) ? (-2) : (-1)))), "|"), at(base, (-1))), at(base, 1)), "))"), raw);
      center = (truthy(o) ? or(call(o, "group", 1), () => call(o, "group", 2)) : "");
      if (truthy(and(foot, () => (!has(P, foot))))) {
        on = re.search(add(foot, "\\s+la\\s+trung\\s*diem\\s+(?:cua\\s+)?(?:canh\\s+)?([A-Z])([A-Z])\\b"), raw);
        if (truthy(and(on, () => and((has(P, call(on, "group", 1))), () => (has(P, call(on, "group", 2))))))) {
          put(P, foot, call(R_, "_mid", at(P, call(on, "group", 1)), at(P, call(on, "group", 2))));
        } else {
          put(P, foot, [cx, cy]);
        }
      }
      if (truthy(and(center, () => and((!has(P, center)), () => (!eq(center, top)))))) {
        put(P, center, [cx, cy]);
      }
      if (truthy(and(!truthy(foot), () => even))) {
        foot = or(center, () => ((l) => l.length ? l[0] : (() => { throw new PyErr('StopIteration'); })())(comp(["O", "H", "I"], function (k, out) { if (!((!has(P, k)) && (!eq(k, top)))) return; out.push(k); })));
        put(P, foot, or(call(P, "get", foot), () => [cx, cy]));
      }
      at_ = (truthy(foot) ? at(P, foot) : [sub(cx, 0.3), cy]);
      put(P, top, [at(at_, 0), add(((has(base, foot)) ? pick(comp(flat, function (p, out) { out.push(at(p, 1)); }), null, 1, undefined) : at(at_, 1)), 4.6)]);
      back = ((n === 3) ? [[0, 2]] : (truthy(bent) ? [[0, 3]] : [[0, 1], [0, 3]]));
      for (const it2378 of iter(range(n)).slice()) {
        i = it2378;
        j = mod(add(i, 1), n);
        call(s, "seg", at(base, i), at(base, j), (has(back, [pick([i, j], null, -1, undefined), pick([i, j], null, 1, undefined)])));
      }
      for (const it2381 of iter(range(n)).slice()) {
        i = it2381;
        call(s, "seg", top, at(base, i), ((n === 4) && (i === 0) && !truthy(bent)));
      }
      if (truthy(and(or(even, () => center), () => (n === 4)))) {
        call(s, "seg", at(base, 0), at(base, 2), true);
        call(s, "seg", at(base, 1), at(base, 3), true);
      }
      if (truthy(and(stand, () => (iter(at(stand, 2)).length === 4)))) {
        call(s.right_angles, "append", [at(at(stand, 2), 2), at(at(stand, 2), 1), at(at(stand, 2), 3)]);
      }
      call(figure_solid, "meet", s, raw, top, base);
      if (truthy(and(foot, () => (!has(base, foot))))) {
        call(s, "seg", top, foot, true);
        near = ((n === 4) ? at(base, 1) : at(base, 2));
        call(s.right_angles, "append", [top, foot, near]);
        if (truthy(and((n === 3), () => even))) {
          call(s, "seg", at(base, 0), foot, true);
          call(s, "seg", at(base, 2), foot, true);
        }
      } else {
        if (truthy(foot)) {
          i = call(base, "index", foot);
          if (Array.isArray(s.right_angles)) s.right_angles.push(...iter([[top, foot, at(base, mod(add(i, 1), n))], [top, foot, at(base, sub(i, 1))]]));
          else s.right_angles = add(s.right_angles, [[top, foot, at(base, mod(add(i, 1), n))], [top, foot, at(base, sub(i, 1))]]);
        }
      }
      faces = ((n === 3) ? [[top, at(base, 0), at(base, 1)], [top, at(base, 1), at(base, 2)]] : add([[top, at(base, 1), at(base, 2)], [top, at(base, 2), at(base, 3)]], (truthy(bent) ? [[top, at(base, 0), at(base, 1)]] : [])));
      edges = add(comp(s.segments, function (x, out) { out.push([at(x, 0), at(x, 1)]); }), ((n === 4) ? [[at(base, 0), at(base, 2)], [at(base, 1), at(base, 3)]] : []));
      return _solid_done(s, text, faces, edges);
    }
    function _measure_of(raw, words) {
      let m;
      m = re.search(add(add(add(add("(?:", words), ")\\s*(?:[a-zA-Z]\\s*)?(?:day\\s*)?(?:bang|=|la)?\\s*("), _NUM), ")\\s*(cm|dm|mm|m)?\\b"), raw);
      return (truthy(m) ? [_f(call(m, "group", 1)), (truthy(call(m, "group", 2)) ? add(add(call(m, "group", 1), " "), call(m, "group", 2)) : call(m, "group", 1))] : [null, ""]);
    }
    function _round_solid(raw, text) {
      let kind, s, r, rt, d, _dt, h, ht, much, two, slant, slant_text, small, one, other, unit, ratio, R_, k, o, a, H_, h2, top, name, x, y;
      kind = re.search("(?:hinh|khoi)\\s+(tru|non|cau)\\b|\\b(mat)\\s+cau\\b", raw);
      if (truthy(or(!truthy(kind), () => re.search("lang\\s*tru", raw)))) {
        return null;
      }
      kind = or(call(kind, "group", 1), () => "cau");
      if ((num(iter(new PySet(comp(re.findall("(?:hinh|khoi)\\s+(tru|non|cau)\\b", raw), function (k, out) { out.push(k); }))).length) > num(1))) {
        return null;
      }
      s = new (_rules()._Scene)();
      [r, rt] = iter(_measure_of(raw, "ban kinh(?: duong tron)?"));
      [d, _dt] = iter(_measure_of(raw, "duong kinh"));
      [h, ht] = iter(_measure_of(raw, "chieu cao|duong cao|cao"));
      r = or(r, () => (truthy(d) ? div(d, 2.0) : null));
      much = re.search(add(add("the\\s*tich\\s*(?:la|bang|=)?\\s*(", _NUM), ")\\s*(?:\\u03c0|pi)"), raw);
      if (truthy(and(much, () => and(h, () => and(!truthy(r), () => (kind === "tru")))))) {
        r = math.sqrt(div(_f(call(much, "group", 1)), h));
      }
      two = ((kind === "non") ? re.search(add(add(add(add("(?:hai\\s+ban\\s*kinh|ban\\s*kinh\\s+hai\\s+day|ban\\s*kinh\\s+day)[^\\d.;]{0,30}(", _NUM), ")\\s*(cm|dm|mm|m)?\\s*(?:va|,)\\s*("), _NUM), ")\\s*(cm|dm|mm|m)?"), raw) : null);
      [slant, slant_text] = iter(_measure_of(raw, "duong sinh"));
      small = 0.5;
      if (truthy(two)) {
        [one, other] = iter([_f(call(two, "group", 1)), _f(call(two, "group", 3))]);
        unit = (truthy(or(call(two, "group", 4), () => call(two, "group", 2))) ? add(" ", or(call(two, "group", 4), () => call(two, "group", 2))) : "");
        [r, small] = iter([pick([one, other], null, 1, undefined), div(pick([one, other], null, -1, undefined), pick([one, other], null, 1, undefined))]);
        rt = add(call(fmt(r), "replace", ".", ","), unit);
        if (truthy(and(!truthy(h), () => and(slant, () => (num(slant) > num(mul(r, sub(1, small)))))))) {
          h = math.sqrt(sub(mul(slant, slant), mul(mul(mul(r, r), sub(1, small)), sub(1, small))));
        }
      }
      ratio = (truthy(and(h, () => r)) ? div(h, r) : 1.5);
      ratio = pick([0.6, pick([3.0, ratio], null, -1, undefined)], null, 1, undefined);
      [R_, k] = iter([3.0, 0.28]);
      o = re.search("\\btam\\s+(?:day\\s+)?([A-Z])\\b", raw);
      o = (truthy(o) ? call(o, "group", 1) : "O");
      put(s.points, o, [0.0, 0.0]);
      put(s.points, ((o !== "A") ? "A" : "B"), [R_, 0.0]);
      a = ((o !== "A") ? "A" : "B");
      if ((kind === "cau")) {
        call(s.circles, "append", new Map([["center", o], ["r", R_]]));
        call(s.curves, "append", _ring(0.0, 0.0, R_, mul(R_, k), 180.0, 180.0, 40));
        call(s.dcurves, "append", _ring(0.0, 0.0, R_, mul(R_, k), 0.0, 180.0, 40));
        call(s, "seg", o, a, true);
      } else {
        H_ = mul(R_, ratio);
        call(s.curves, "append", _ring(0.0, 0.0, R_, mul(R_, k), 180.0, 180.0, 40));
        call(s.dcurves, "append", _ring(0.0, 0.0, R_, mul(R_, k), 0.0, 180.0, 40));
        call(s, "seg", o, a, true);
        if (truthy(and((kind === "non"), () => re.search("non\\s+cut", raw)))) {
          [h2, top] = iter([(truthy(two) ? H_ : mul(H_, 0.75)), add(o, "'")]);
          put(s.points, top, [0.0, h2]);
          put(s.points, ((a === "A") ? "B" : "C"), [mul(R_, small), h2]);
          _far(s, "l1a", (-num(R_)), 0.0, "");
          _far(s, "l1b", mul((-num(R_)), small), h2, "");
          call(s.curves, "append", _ring(0.0, h2, mul(R_, small), mul(mul(R_, k), small), 0.0, 360.0, 72));
          call(s, "seg", "l1a", "l1b");
          call(s, "seg", a, ((a === "A") ? "B" : "C"));
          call(s, "seg", top, ((a === "A") ? "B" : "C"));
          if (truthy(two)) {
            call(s.lengths, "append", [top, ((a === "A") ? "B" : "C"), add(call(fmt(mul(r, small)), "replace", ".", ","), unit)]);
            if (truthy(slant_text)) {
              call(s.lengths, "append", [a, ((a === "A") ? "B" : "C"), slant_text]);
            }
          }
        } else {
          if ((kind === "non")) {
            top = re.search("\\bdinh\\s+([A-Z])\\b", raw);
            top = (truthy(and(top, () => (!has(s.points, call(top, "group", 1))))) ? call(top, "group", 1) : "S");
            put(s.points, top, [0.0, H_]);
            _far(s, "l1a", (-num(R_)), 0.0, "");
            call(s, "seg", top, a);
            call(s, "seg", top, "l1a");
          } else {
            top = add(o, "'");
            put(s.points, top, [0.0, H_]);
            for (const it2478 of iter([["l1a", (-num(R_)), 0.0], ["l1b", (-num(R_)), H_], ["l2b", R_, H_]]).slice()) {
              [name, x, y] = iter(it2478);
              _far(s, name, x, y, "");
            }
            call(s.curves, "append", _ring(0.0, H_, R_, mul(R_, k), 0.0, 360.0, 72));
            call(s, "seg", "l1a", "l1b");
            call(s, "seg", a, "l2b");
          }
        }
        call(s, "seg", o, top, true);
        call(s.right_angles, "append", [top, o, a]);
        if (truthy(ht)) {
          call(s.lengths, "append", [o, top, ht]);
        }
      }
      if (truthy(rt)) {
        call(s.lengths, "append", [o, a, rt]);
      }
      return call(s, "out");
    }
    function solid(text) {
      let scene;
      scene = _solid(text);
      if (truthy(scene)) {
        put(scene, "solid", true);
      }
      return scene;
    }
    function _solid(text) {
      let raw, figure_solid, got, m;
      raw = plain(text);
      figure_solid = K;
      got = or(call(figure_solid, "other", raw), () => _round_solid(raw, text));
      if (truthy(got)) {
        return got;
      }
      if (!truthy(re.search("hinh\\s*hop|lap\\s*phuong|lang\\s*tru|hinh\\s*chop|khoi\\s*chop|chop\\s|tu\\s*dien", raw))) {
        return null;
      }
      m = re.search("\\b[A-Z]{4}\\.\\s?[A-Z]{4}\\b", raw);
      if (truthy(m)) {
        return _box(raw, text, m);
      }
      m = re.search("\\b[A-Z]{3}\\.\\s?[A-Z]{3}\\b", raw);
      if (truthy(m)) {
        return _prism(raw, text, m);
      }
      m = re.search("\\b([A-Z])\\.\\s?([A-Z]{3,4})\\b", raw);
      if (truthy(m)) {
        return _pyramid(raw, text, call(m, "group", 1), iter(call(m, "group", 2)).slice());
      }
      m = re.search("tu\\s*dien\\s+(?:deu\\s+)?([A-Z])([A-Z]{3})\\b", raw);
      if (truthy(m)) {
        return _pyramid(raw, text, call(m, "group", 1), iter(call(m, "group", 2)).slice());
      }
      return null;
    }
    function _xy(p) {
      return mod("%s,%s", [fmt(at(p, 0)), fmt(at(p, 1))]);
    }
    function rays_at(scene, to_px, name, ray) {
      let x, y, axes, a, b, p, q;
      [x, y] = iter(at(at(scene, "points"), name));
      axes = call(scene, "get", "axes");
      if (truthy(and(axes, () => (num(Math.abs(num(x))) < num(1e-09))))) {
        ray(to_px(x, add(y, 1.0)));
        ray(to_px(x, sub(y, 1.0)));
      }
      if (truthy(and(axes, () => (num(Math.abs(num(y))) < num(1e-09))))) {
        ray(to_px(add(x, 1.0), y));
        ray(to_px(sub(x, 1.0), y));
      }
      for (const it2539 of iter(or(call(scene, "get", "dashes"), () => [])).slice()) {
        [a, b] = iter(it2539);
        for (const it2540 of iter([[a, b], [b, a]]).slice()) {
          [p, q] = iter(it2540);
          if ((num(add(Math.abs(num(sub(at(p, 0), x))), Math.abs(num(sub(at(p, 1), y))))) < num(1e-09))) {
            ray(to_px(at(q, 0), at(q, 1)));
          }
        }
      }
      return null;
    }
    function before(scene, to_px, parts) {
      let poly;
      for (const it2547 of iter(or(call(scene, "get", "fills"), () => [])).slice()) {
        poly = it2547;
        call(parts, "append", mod("<polygon points=\"%s\" fill=\"%s\" fill-opacity=\"0.75\" stroke=\"none\"/>", [call(" ", "join", comp(poly, function ([x, y], out) { out.push(_xy(to_px(x, y))); })), SHADE]));
      }
      return null;
    }
    function _text(x, y, size, body) {
      return mod("<text x=\"%s\" y=\"%s\" font-family=\"Arial, sans-serif\" font-size=\"%d\" fill=\"%s\" text-anchor=\"middle\">%s</text>", [fmt(x), fmt(y), size, INK, body]);
    }
    function _near_line(a, b, p) {
      let d, t;
      d = or(math.sqrt(add(Math.pow(num(sub(at(b, 0), at(a, 0))), num(2)), Math.pow(num(sub(at(b, 1), at(a, 1))), num(2)))), () => 1.0);
      t = div(add(mul(sub(at(p, 0), at(a, 0)), sub(at(b, 0), at(a, 0))), mul(sub(at(p, 1), at(a, 1)), sub(at(b, 1), at(a, 1)))), mul(d, d));
      return ((num((-0.01)) < num(t) && num(t) < num(1.01)) && (num(div(Math.abs(num(sub(mul(sub(at(p, 0), at(a, 0)), sub(at(b, 1), at(a, 1))), mul(sub(at(p, 1), at(a, 1)), sub(at(b, 0), at(a, 0)))))), d)) < num(0.5)));
    }
    function _angle_mark(pa, pv, pb, count, body, more) {
      let a1, a2, d, out_, wide, r, k, q, s, t, m;
      a1 = math.atan2(sub(at(pa, 1), at(pv, 1)), sub(at(pa, 0), at(pv, 0)));
      a2 = math.atan2(sub(at(pb, 1), at(pv, 1)), sub(at(pb, 0), at(pv, 0)));
      d = sub(a2, a1);
      d = sub(d, mul(mul(2, math.pi), math.floor(div(add(d, math.pi), mul(2, math.pi)))));
      out_ = [];
      wide = (num(Math.abs(num(d))) > num(math.radians(28)));
      r = add((truthy(wide) ? 18.0 : 30.0), more);
      for (const it2573 of iter(range(count)).slice()) {
        k = it2573;
        q = add(r, mul(3.5, k));
        s = [add(at(pv, 0), mul(q, math.cos(a1))), add(at(pv, 1), mul(q, math.sin(a1)))];
        t = [add(at(pv, 0), mul(q, math.cos(add(a1, d)))), add(at(pv, 1), mul(q, math.sin(add(a1, d))))];
        call(out_, "append", mod("<path d=\"M %s A %s %s 0 0 %d %s\" fill=\"none\" stroke=\"%s\" stroke-width=\"1.2\"/>", [_xy(s), fmt(q), fmt(q), ((num(d) >= num(0)) ? 1 : 0), _xy(t), STROKE]));
      }
      if (truthy(body)) {
        [m, q] = iter([add(a1, div(d, 2.0)), add(add(r, mul(3.5, sub(count, 1))), (truthy(wide) ? 16.0 : 20.0))]);
        call(out_, "append", _text(add(at(pv, 0), mul(q, math.cos(m))), add(add(at(pv, 1), mul(q, math.sin(m))), 4), 12, body));
      }
      return call("", "join", out_);
    }
    function _arrow(a, b) {
      let d, u, c;
      d = math.sqrt(add(Math.pow(num(sub(at(b, 0), at(a, 0))), num(2)), Math.pow(num(sub(at(b, 1), at(a, 1))), num(2))));
      if ((num(d) < num(1e-06))) {
        return "";
      }
      u = [div(sub(at(b, 0), at(a, 0)), d), div(sub(at(b, 1), at(a, 1)), d)];
      c = [sub(at(b, 0), mul(at(u, 0), 10)), sub(at(b, 1), mul(at(u, 1), 10))];
      return mod("<line x1=\"%s\" y1=\"%s\" x2=\"%s\" y2=\"%s\" stroke=\"%s\" stroke-width=\"1.8\"/><polygon points=\"%s %s %s\" fill=\"%s\"/>", [fmt(at(a, 0)), fmt(at(a, 1)), fmt(at(b, 0)), fmt(at(b, 1)), STROKE, _xy(b), _xy([sub(at(c, 0), mul(at(u, 1), 4)), add(at(c, 1), mul(at(u, 0), 4))]), _xy([add(at(c, 0), mul(at(u, 1), 4)), sub(at(c, 1), mul(at(u, 0), 4))]), STROKE]);
    }
    function after(scene, to_px, px, parts) {
      let a, b, p, q, run, g, names, cx, cy, body, m, d, n, s, gap, inner, cuts, along, k, w, t, a2, b2, _t2, best, c, tries, sides, way, hits, pick_, wide, x, u, e, free, y;
      for (const it2598 of iter(or(call(scene, "get", "dashes"), () => [])).slice()) {
        [a, b] = iter(it2598);
        [p, q] = iter([to_px(at(a, 0), at(a, 1)), to_px(at(b, 0), at(b, 1))]);
        call(parts, "append", mod("<line x1=\"%s\" y1=\"%s\" x2=\"%s\" y2=\"%s\" stroke=\"%s\" stroke-width=\"1.2\" stroke-dasharray=\"5 4\"/>", [fmt(at(p, 0)), fmt(at(p, 1)), fmt(at(q, 0)), fmt(at(q, 1)), STROKE]));
      }
      for (const it2602 of iter(or(call(scene, "get", "dcurves"), () => [])).slice()) {
        run = it2602;
        call(parts, "append", mod("<polyline points=\"%s\" fill=\"none\" stroke=\"%s\" stroke-width=\"1.5\" stroke-dasharray=\"6 5\"/>", [call(" ", "join", comp(run, function ([x, y], out) { out.push(_xy(to_px(x, y))); })), STROKE]));
      }
      for (const it2605 of iter(or(call(scene, "get", "arrows"), () => [])).slice()) {
        [a, b] = iter(it2605);
        call(parts, "append", _arrow(px(a), px(b)));
      }
      for (const it2607 of iter(or(call(scene, "get", "angles"), () => [])).slice()) {
        g = it2607;
        call(parts, "append", _angle_mark(px(at(g, "from")), px(at(g, "at")), px(at(g, "to")), at(g, "n"), at(g, "text"), call(g, "get", "r", 0)));
      }
      names = iter(at(scene, "points")).slice();
      if (truthy(call(scene, "get", "lengths"))) {
        cx = div(iter(comp(names, function (n, out) { out.push(at(px(n), 0)); })).reduce((s, v) => s + num(v), 0), iter(names).length);
        cy = div(iter(comp(names, function (n, out) { out.push(at(px(n), 1)); })).reduce((s, v) => s + num(v), 0), iter(names).length);
        for (const it2613 of iter(at(scene, "lengths")).slice()) {
          [a, b, body] = iter(it2613);
          [p, q] = iter([px(a), px(b)]);
          m = [div(add(at(p, 0), at(q, 0)), 2.0), div(add(at(p, 1), at(q, 1)), 2.0)];
          d = or(math.sqrt(add(Math.pow(num(sub(at(q, 0), at(p, 0))), num(2)), Math.pow(num(sub(at(q, 1), at(p, 1))), num(2)))), () => 1.0);
          n = [div((-num(sub(at(q, 1), at(p, 1)))), d), div(sub(at(q, 0), at(p, 0)), d)];
          s = ((num(add(mul(at(n, 0), sub(at(m, 0), cx)), mul(at(n, 1), sub(at(m, 1), cy)))) >= num((-1e-09))) ? 1.0 : (-1.0));
          gap = add(11.0, mul(9.0, Math.abs(num(at(n, 0)))));
          if (iter(comp(or(call(scene, "get", "polygons"), () => []), function (poly, out) { out.push(((has(poly, a)) && (has(poly, b)) && (!has([1, sub(iter(poly).length, 1)], mod(sub(call(poly, "index", a), call(poly, "index", b)), iter(poly).length))))); })).some(truthy)) {
            m = [add(at(p, 0), mul(0.27, sub(at(q, 0), at(p, 0)))), add(at(p, 1), mul(0.27, sub(at(q, 1), at(p, 1))))];
          }
          inner = !(iter(comp(or(call(scene, "get", "polygons"), () => []), function (poly, out) { out.push(((has(poly, a)) && (has(poly, b)))); })).some(truthy));
          [cuts, along] = iter([[0.0, 1.0], false]);
          for (const it2625 of iter(names).slice()) {
            k = it2625;
            w = px(k);
            t = div(add(mul(sub(at(w, 0), at(p, 0)), sub(at(q, 0), at(p, 0))), mul(sub(at(w, 1), at(p, 1)), sub(at(q, 1), at(p, 1)))), mul(d, d));
            if (((num(0.02) < num(t) && num(t) < num(0.98)) && (num(Math.abs(num(add(mul(sub(at(w, 0), at(p, 0)), at(n, 0)), mul(sub(at(w, 1), at(p, 1)), at(n, 1)))))) < num(0.5)))) {
              gap = add(gap, 13.0);
              call(cuts, "append", t);
            }
          }
          for (const it2631 of iter(at(scene, "lengths")).slice()) {
            [a2, b2, _t2] = iter(it2631);
            if (((!eq([a2, b2], [a, b])) && iter(comp([a2, b2], function (k, out) { out.push(((num((-0.001)) < num(div(add(mul(sub(at(px(k), 0), at(p, 0)), sub(at(q, 0), at(p, 0))), mul(sub(at(px(k), 1), at(p, 1)), sub(at(q, 1), at(p, 1)))), mul(d, d))) && num(div(add(mul(sub(at(px(k), 0), at(p, 0)), sub(at(q, 0), at(p, 0))), mul(sub(at(px(k), 1), at(p, 1)), sub(at(q, 1), at(p, 1)))), mul(d, d))) < num(1.001)) && (num(Math.abs(num(add(mul(sub(at(px(k), 0), at(p, 0)), at(n, 0)), mul(sub(at(px(k), 1), at(p, 1)), at(n, 1)))))) < num(0.5)))); })).every(truthy) && (num(iter(cuts).length) > num(2)))) {
              along = true;
            }
          }
          if (truthy(and(inner, () => and(!truthy(along), () => and((num(iter(cuts).length) > num(2)), () => and((iter(a).length === 1), () => and((iter(b).length === 1), () => and(call(scene, "get", "polygons"), () => iter(comp(at(scene, "segments"), function (g, out) { out.push(((num(Math.abs(num(sub(mul(sub(at(q, 0), at(p, 0)), sub(at(px(at(g, 1)), 1), at(px(at(g, 0)), 1))), mul(sub(at(q, 1), at(p, 1)), sub(at(px(at(g, 1)), 0), at(px(at(g, 0)), 0))))))) > num(1.0)) && iter(comp(cuts, function (c, out) { out.push(and((num(0.02) < num(c) && num(c) < num(0.98)), () => _near_line(px(at(g, 0)), px(at(g, 1)), [add(at(p, 0), mul(c, sub(at(q, 0), at(p, 0)))), add(at(p, 1), mul(c, sub(at(q, 1), at(p, 1))))]))); })).some(truthy))); })).some(truthy))))))))) {
            cuts = sorted(cuts, function (v) { return v; });
            best = pick(range(1, iter(cuts).length), function (i) { return sub(at(cuts, i), at(cuts, sub(i, 1))); }, 1, undefined);
            c = div(add(at(cuts, best), at(cuts, sub(best, 1))), 2.0);
            body = add(add(add(a, b), " = "), body);
            [gap, tries] = iter([add(11.0, mul(mul(3.3, iter(body).length), Math.abs(num(at(n, 0))))), []]);
            sides = add(comp(at(scene, "segments"), function (g, out) { out.push([px(at(g, 0)), px(at(g, 1))]); }), comp(at(scene, "polygons"), function (g, out) { iter(range(iter(g).length)).forEach(function (i) { out.push([px(at(g, sub(i, 1))), px(at(g, i))]); }); }));
            for (const it2645 of iter([c, add(at(cuts, sub(best, 1)), mul(0.72, sub(at(cuts, best), at(cuts, sub(best, 1))))), add(at(cuts, sub(best, 1)), mul(0.3, sub(at(cuts, best), at(cuts, sub(best, 1)))))]).slice()) {
              c = it2645;
              for (const it2646 of iter([s, (-num(s))]).slice()) {
                way = it2646;
                w = [add(add(at(p, 0), mul(c, sub(at(q, 0), at(p, 0)))), mul(mul(way, at(n, 0)), gap)), add(add(at(p, 1), mul(c, sub(at(q, 1), at(p, 1)))), mul(mul(way, at(n, 1)), gap))];
                hits = iter(comp(sides, function (g, out) { iter(range(41)).forEach(function (j) { if (!((num(Math.abs(num(sub(add(at(at(g, 0), 0), div(mul(sub(at(at(g, 1), 0), at(at(g, 0), 0)), j), 40.0)), at(w, 0))))) < num(mul(3.3, iter(body).length))) && (num(Math.abs(num(sub(add(at(at(g, 0), 1), div(mul(sub(at(at(g, 1), 1), at(at(g, 0), 1)), j), 40.0)), at(w, 1))))) < num(8.0)))) return; out.push(1); }); })).reduce((s, v) => s + num(v), 0);
                call(tries, "append", [hits, c, way]);
              }
            }
            pick_ = pick(tries, function (v) { return at(v, 0); }, -1, undefined);
            [c, s] = iter([at(pick_, 1), at(pick_, 2)]);
            m = [add(at(p, 0), mul(c, sub(at(q, 0), at(p, 0)))), add(at(p, 1), mul(c, sub(at(q, 1), at(p, 1))))];
          }
          wide = mul(3.4, iter(body).length);
          x = add(at(m, 0), mul(mul(s, at(n, 0)), gap));
          if (((num(add(x, wide)) > num(404.0)) || (num(sub(x, wide)) < num((-4.0))))) {
            x = sub(at(m, 0), mul(mul(s, at(n, 0)), add(wide, 6.0)));
          }
          if (truthy(and(along, () => (eq(x, add(at(m, 0), mul(mul(s, at(n, 0)), gap))))))) {
            [u, e] = iter([[div(sub(at(q, 0), at(p, 0)), d), div(sub(at(q, 1), at(p, 1)), d)], [mul(mul(s, at(n, 0)), gap), mul(mul(s, at(n, 1)), gap)]]);
            free = pick([mul(d, 0.4), add(mul(add(wide, 3.0), Math.abs(num(at(u, 0)))), mul(9.0, Math.abs(num(at(u, 1)))))], null, -1, undefined);
            for (const it2661 of iter([[p, 1.0], [q, (-1.0)]]).slice()) {
              [w, k] = iter(it2661);
              call(parts, "append", mod("<line x1=\"%s\" y1=\"%s\" x2=\"%s\" y2=\"%s\" stroke=\"%s\" stroke-width=\"0.9\"/>", [fmt(add(at(w, 0), at(e, 0))), fmt(add(at(w, 1), at(e, 1))), fmt(sub(add(at(m, 0), at(e, 0)), mul(mul(k, free), at(u, 0)))), fmt(sub(add(at(m, 1), at(e, 1)), mul(mul(k, free), at(u, 1)))), STROKE]));
              call(parts, "append", mod("<line x1=\"%s\" y1=\"%s\" x2=\"%s\" y2=\"%s\" stroke=\"%s\" stroke-width=\"0.9\"/>", [fmt(sub(add(at(w, 0), at(e, 0)), mul(4, at(n, 0)))), fmt(sub(add(at(w, 1), at(e, 1)), mul(4, at(n, 1)))), fmt(add(add(at(w, 0), at(e, 0)), mul(4, at(n, 0)))), fmt(add(add(at(w, 1), at(e, 1)), mul(4, at(n, 1)))), STROKE]));
            }
          }
          call(parts, "append", _text(pick([sub(399.5, wide), pick([add(0.5, wide), x], null, 1, undefined)], null, -1, undefined), add(add(at(m, 1), mul(mul(s, at(n, 1)), gap)), 4), 12, body));
        }
      }
      for (const it2667 of iter(or(call(scene, "get", "texts"), () => [])).slice()) {
        t = it2667;
        p = to_px(at(t, "x"), at(t, "y"));
        call(parts, "append", _text(add(at(p, 0), at(t, "dx")), add(at(p, 1), at(t, "dy")), 15, at(t, "t")));
      }
      for (const it2670 of iter(or(call(scene, "get", "rings"), () => [])).slice()) {
        [x, y] = iter(it2670);
        p = to_px(x, y);
        call(parts, "append", mod("<circle cx=\"%s\" cy=\"%s\" r=\"3.4\" fill=\"#ffffff\" stroke=\"%s\" stroke-width=\"1.5\"/>", [fmt(at(p, 0)), fmt(at(p, 1)), STROKE]));
      }
      for (const it2673 of iter(or(call(scene, "get", "dots"), () => [])).slice()) {
        [x, y] = iter(it2673);
        p = to_px(x, y);
        call(parts, "append", mod("<circle cx=\"%s\" cy=\"%s\" r=\"2.6\" fill=\"%s\"/>", [fmt(at(p, 0)), fmt(at(p, 1)), INK]));
      }
      return null;
    }
    function pi_ticks(meta, to_px) {
      let parts, texts, lo, hi, names, k, x, p;
      [parts, texts] = iter([[], []]);
      [lo, hi] = iter([at(meta, "min_x"), add(at(meta, "min_x"), at(meta, "span_x"))]);
      names = new Map([[1, "\u03c0/2"], [2, "\u03c0"], [3, "3\u03c0/2"], [4, "2\u03c0"], [5, "5\u03c0/2"], [6, "3\u03c0"], [7, "7\u03c0/2"], [8, "4\u03c0"]]);
      for (const it2683 of iter([(-8), (-7), (-6), (-5), (-4), (-3), (-2), (-1), 1, 2, 3, 4, 5, 6, 7, 8]).slice()) {
        k = it2683;
        x = div(mul(k, math.pi), 2);
        if (((num(x) < num(add(lo, 0.05))) || (num(x) > num(sub(hi, 0.05))))) {
          continue;
        }
        p = to_px(x, 0.0);
        if ((num(at(p, 0)) > num(sub(at(to_px(hi, 0.0), 0), 24.0)))) {
          continue;
        }
        call(parts, "append", mod("<line x1=\"%s\" y1=\"%s\" x2=\"%s\" y2=\"%s\"/>", [fmt(at(p, 0)), fmt(sub(at(p, 1), 4)), fmt(at(p, 0)), fmt(add(at(p, 1), 4))]));
        call(texts, "append", mod("<text x=\"%s\" y=\"%s\" font-family=\"Arial, sans-serif\" font-size=\"11\" text-anchor=\"middle\" fill=\"%s\">%s</text>", [fmt(at(p, 0)), fmt(add(at(p, 1), 16)), INK, add(((num(k) < num(0)) ? "-" : ""), at(names, Math.abs(num(k))))]));
      }
      return add(add(add(mod("<g stroke=\"%s\" stroke-width=\"1.1\" fill=\"none\">", STROKE), call("", "join", parts)), "</g>"), call("", "join", texts));
    }
    function unit_x(scene, scale, span_x, span_y, inner) {
      if (truthy(and(call(or(call(scene, "get", "axes"), () => new Map([])), "get", "free"), () => (num(span_y) > num(mul(2.0, span_x)))))) {
        return div(mul(0.7, inner), span_x);
      }
      return scale;
    }
    function window(scene, xs, ys) {
      let key_, run, x, y;
      for (const it2705 of iter(["fills", "dcurves", "dashes"]).slice()) {
        key_ = it2705;
        for (const it2706 of iter(or(call(scene, "get", key_), () => [])).slice()) {
          run = it2706;
          for (const it2707 of iter(run).slice()) {
            [x, y] = iter(it2707);
            call(xs, "append", x);
            call(ys, "append", y);
          }
        }
      }
      return null;
    }
    exports.INK = INK;
    exports.STROKE = STROKE;
    exports.SHADE = SHADE;
    exports._NUM = _NUM;
    exports.NOTE_PARAM = NOTE_PARAM;
    exports.plain = plain;
    exports.latex = latex;
    exports._LOW_NAMES = _LOW_NAMES;
    exports._NO_NAME = _NO_NAME;
    exports._CAPS = _CAPS;
    exports.spell = spell;
    exports.name_it = name_it;
    exports._BEYOND = _BEYOND;
    exports.beyond = beyond;
    exports._f = _f;
    exports._snap = _snap;
    exports.fmt = fmt;
    exports._NAMES = _NAMES;
    exports._FUNCS = _FUNCS;
    exports._TOKEN = _TOKEN;
    exports._RELS = _RELS;
    exports.norm_expr = norm_expr;
    exports._letter = _letter;
    exports._is_param = _is_param;
    exports.runs = runs;
    exports._Bad = _Bad;
    exports._Parser = _Parser;
    exports.parse = parse;
    exports.value = value;
    exports.uses = uses;
    exports._find = _find;
    exports._roots = _roots;
    exports._peak = _peak;
    exports._extrema = _extrema;
    exports._poles = _poles;
    exports._slants = _slants;
    exports._POINT_XY = _POINT_XY;
    exports._PLOT = _PLOT;
    exports._coord = _coord;
    exports._points_xy = _points_xy;
    exports._moving = _moving;
    exports._COND_N = _COND_N;
    exports._COND = _COND;
    exports._cond_num = _cond_num;
    exports._cond_span = _cond_span;
    exports._pieces = _pieces;
    exports._piecewise = _piecewise;
    exports._relations = _relations;
    exports._conic = _conic;
    exports._ring = _ring;
    exports._conic_curves = _conic_curves;
    exports._names_after = _names_after;
    exports._roles = _roles;
    exports._clip_runs = _clip_runs;
    exports._half_plane = _half_plane;
    exports._line_of = _line_of;
    exports._read_graph = _read_graph;
    exports._half = _half;
    exports._minus = _minus;
    exports._guide = _guide;
    exports._plain_spans = _plain_spans;
    exports._domain = _domain;
    exports._limit_to = _limit_to;
    exports._blank = _blank;
    exports._holes = _holes;
    exports._in_space = _in_space;
    exports._tick = _tick;
    exports._room = _room;
    exports._frame = _frame;
    exports._vecs = _vecs;
    exports.graph = graph;
    exports.unreadable = unreadable;
    exports.wants = wants;
    exports._asymptotes = _asymptotes;
    exports._parabola = _parabola;
    exports._curved_region = _curved_region;
    exports._region = _region;
    exports._mark_points = _mark_points;
    exports._plot_named = _plot_named;
    exports._rules = _rules;
    exports._is_free = _is_free;
    exports._far = _far;
    exports._ray = _ray;
    exports._done = _done;
    exports._ray_points = _ray_points;
    exports._angle_basic = _angle_basic;
    exports._extra_rays = _extra_rays;
    exports._fan = _fan;
    exports._both_upright = _both_upright;
    exports._crossing_lines = _crossing_lines;
    exports._line_basic = _line_basic;
    exports._SHAPES = _SHAPES;
    exports._right_at = _right_at;
    exports._four = _four;
    exports._polygon = _polygon;
    exports._two_circles = _two_circles;
    exports._number_line = _number_line;
    exports._intervals = _intervals;
    exports._unit_circle = _unit_circle;
    exports._vectors = _vectors;
    exports.early = early;
    exports.basic = basic;
    exports._AFFINE = _AFFINE;
    exports._solid_done = _solid_done;
    exports._box = _box;
    exports._prism = _prism;
    exports._pyramid = _pyramid;
    exports._measure_of = _measure_of;
    exports._round_solid = _round_solid;
    exports.solid = solid;
    exports._solid = _solid;
    exports._xy = _xy;
    exports.rays_at = rays_at;
    exports.before = before;
    exports._text = _text;
    exports._near_line = _near_line;
    exports._angle_mark = _angle_mark;
    exports._arrow = _arrow;
    exports.after = after;
    exports.pi_ticks = pi_ticks;
    exports.unit_x = unit_x;
    exports.window = window;
  })(M);

  /* ================ services/figure_build.py ================ */
  (function (exports) {
    let _PAIRS, _NAMES, _ONE, _NUMB, _NOT_NAME, _COMMON;
    _PAIRS = "([A-Z]{2}(?:\\s*(?:,|va)\\s*[A-Z]{2})+)";
    _NAMES = "([A-Z](?:\\s*(?:,|va)\\s*[A-Z])+)";
    _ONE = "([A-Z][A-Zxyzt](?:\\s*(?:,|va)\\s*(?:cat\\s+)?[A-Z][A-Zxyzt])+)";
    _NUMB = "(\\d+(?:[.,]\\d+)?)";
    _NOT_NAME = "\\b(?:CMR|SGK|SBT|THCS|THPT|VD|GTLN|GTNN|VTCB)\\b|(?<=kinh )R\\b|;\\s*R(?=\\s*\\))";
    _COMMON = ["cho", "tam", "giac", "vuong", "can", "deu", "tai", "duong", "cao", "trung", "tuyen", "diem", "phan", "la", "cua", "goi", "ve", "hinh", "goc", "canh", "va", "ke", "tren", "lay", "qua", "voi", "song", "tron", "tam", "ban", "kinh", "day", "tiep", "noi", "ngoai", "chu", "nhat", "binh", "hanh", "thoi", "thang", "tu", "doan", "tia", "cat", "biet", "co", "sao", "bang", "cung", "nho", "lon", "giao", "hai", "ba", "bon", "mot", "nam", "giua", "do", "dai", "xung", "cheo", "truc", "chop", "hop", "lap", "phuong", "lang", "tru", "non", "cau", "dien", "tich", "tinh", "chung", "minh", "rang", "nhon", "cac", "lan", "luot", "cm", "dm", "mm", "km", "m", "bat", "ki", "ky", "dung", "hang", "thuoc", "nam", "o", "de", "bai"];
    function _mods() {
      let figure_more, figure_rules;
      figure_more = M;
      figure_rules = R;
      return [figure_rules, figure_more];
    }
    function _clear(text) {
      let figure_extra, figure_words;
      figure_extra = X;
      figure_words = N;
      return call(figure_words, "tidy", call(figure_extra, "tidy", text));
    }
    function plain_of(prompt) {
      let _R, M_;
      [_R, M_] = iter(_mods());
      return call(M_, "plain", prompt);
    }
    function _f(text) {
      return pyfloat(call(str(text), "replace", ",", "."));
    }
    function _split(text) {
      return re.findall("[A-Z][A-Zxyzt]?", call(str(or(text, () => "")), "replace", "va", ","));
    }
    function lower_caps(prompt) {
      let R_, _M, text, words;
      [R_, _M] = iter(_mods());
      text = str(or(prompt, () => ""));
      words = re.findall("[A-Za-z\\u00C0-\\u1EFF]+", text);
      if (((num(iter(words).length) < num(4)) || iter(comp(words, function (w, out) { out.push((!eq(w, call(w, "upper")))); })).some(truthy))) {
        return _clear(text);
      }
      if (truthy(and(re.search("do\\s*thi|ham\\s*so", call(R_, "_fold", text)), () => and(re.search("[YX)]\\s*=", text), () => !truthy(re.search("[A-Z]\\s*\\(\\s*-?\\d", text)))))) {
        return _clear(call(text, "lower"));
      }
      return _clear(re.sub("[A-Za-z\\u00C0-\\u1EFF]+", function (m) { return (((num(iter(call(m, "group", 0)).length) > num(4)) || ((has(_COMMON, call(R_, "_fold", call(m, "group", 0)))) && !(((iter(call(m, "group", 0)).length === 1) && (has("MO", call(m, "group", 0))))))) ? call(call(m, "group", 0), "lower") : call(m, "group", 0)); }, text));
    }
    function say_lengths(prompt) {
      prompt = re.sub("\\b([A-Z])\\s+n\\u1eb1m\\s+gi\\u1eefa\\s+(?:hai\\s+\\u0111i\\u1ec3m\\s+)?([A-Z])\\s+v\\u00e0\\s+([A-Z])\\s*(?:,|sao\\s+cho|v\\u00e0)\\s*(?=(?:\\2\\1|\\1\\2|\\3\\1|\\1\\3)\\s*=\\s*\\d)", "\\1 thu\u1ed9c \u0111o\u1ea1n \\2\\3 sao cho ", str(or(prompt, () => "")));
      prompt = re.sub("[Tt]r\\u00ean\\s+(\\u0111o\\u1ea1n\\s+th\\u1eb3ng\\s+)([A-Z]{2})\\s*=\\s*(\\d[\\d.,]*\\s*(?:cm|dm|mm|m)?)\\s*,?\\s*l\\u1ea5y\\s+(?:m\\u1ed9t\\s+)?(?:\\u0111i\\u1ec3m\\s+)?([A-Z])\\s+sao\\s+cho", "\\1\\2 = \\3, \\4 thu\u1ed9c \u0111o\u1ea1n \\2 sao cho", prompt);
      return re.sub("(\\u0111o\\u1ea1n\\s+th\\u1eb3ng\\s+\\$?[A-Z]{2}\\$?)\\s+(?:c\\u00f3\\s+)?(?:\\u0111\\u1ed9\\s+)?d\\u00e0i\\s+(?:l\\u00e0\\s+|b\\u1eb1ng\\s+)?(\\$?\\d)", function (m) { return add(add(call(m, "group", 1), " = "), call(m, "group", 2)); }, prompt);
    }
    function names_in(prompt) {
      let _R, M_, raw, out_, tok, ch;
      [_R, M_] = iter(_mods());
      raw = re.sub(_NOT_NAME, " ", call(M_, "plain", prompt));
      out_ = [];
      for (const it82 of iter(re.findall("(?<![A-Za-z])([A-Z]{1,5})'*(?![a-z])", raw)).slice()) {
        tok = it82;
        for (const it83 of iter(tok).slice()) {
          ch = it83;
          if ((!has(out_, ch))) {
            call(out_, "append", ch);
          }
        }
      }
      return out_;
    }
    function missing(prompt, scene) {
      let have;
      if (!truthy(scene)) {
        return or(names_in(prompt), () => ["?"]);
      }
      have = add(comp(at(scene, "points"), function (n, out) { out.push(slice(n, null, 1)); }), iter(or(call(scene, "get", "aliases"), () => new Map([]))).slice());
      return comp(names_in(prompt), function (n, out) { if (!(!has(have, n))) return; out.push(n); });
    }
    function _each(names, pairs, make) {
      let a, b;
      [a, b] = iter([_split(names), _split(pairs)]);
      if ((!eq(iter(a).length, iter(b).length))) {
        return "";
      }
      return add(call(". ", "join", comp(range(iter(a).length), function (k, out) { out.push(make(at(a, k), at(b, k))); })), ". ");
    }
    function _quad_heights(t, four) {
      function one(m) {
        let out_, pair, base;
        out_ = "";
        for (const it108 of iter(_split(call(m, "group", 1))).slice()) {
          pair = it108;
          base = ((has(slice(four, null, 2), at(pair, 0))) ? add(at(four, 2), at(four, 3)) : add(at(four, 0), at(four, 1)));
          if (Array.isArray(out_)) out_.push(...iter(mod("ke %s vuong goc voi %s tai %s. ", [pair, base, at(pair, 1)])));
          else out_ = add(out_, mod("ke %s vuong goc voi %s tai %s. ", [pair, base, at(pair, 1)]));
        }
        return add((truthy(call(m, "group", 2)) ? mod(". chieu cao %s. ", call(call(m, "group", 2), "strip")) : ". "), out_);
      }
      return re.sub("(?:cac\\s+)?(?:duong|chieu)\\s+cao\\s+([A-Z]{2}(?:\\s*(?:,|va)\\s*[A-Z]{2})*)(?:\\s*=\\s*(\\d+(?:[.,]\\d+)?\\s*(?:cm|dm|mm|m)?))?", one, t);
    }
    function _cut_pairs(t) {
      function one(m) {
        let who;
        who = call(m, "group", 1);
        return or(_each(call(m, "group", 3), call(call(m, "group", 2), "replace", "cat", " "), function (n, p) { return mod("%s cat %s tai %s", [who, p, n]); }), () => call(m, "group", 0));
      }
      t = re.sub(add(add(add("((?:tiep\\s+tuyen\\s+tai\\s+[A-Z]|\\b[A-Z]{2}))\\s+cat\\s+", _ONE), "\\s+(?:theo\\s+thu\\s+tu\\s+|lan\\s+luot\\s+)?(?:tai|o)\\s+"), _NAMES), one, t);
      return re.sub("(\\b[A-Z]{2})\\s+cat\\s+([A-Z]{2})\\s+tai\\s+([A-Z])\\s+va\\s+(?:cat\\s+)?([A-Z]{2})\\s+tai\\s+([A-Z])\\b", function (m) { return mod("%s cat %s tai %s. %s cat %s tai %s", [call(m, "group", 1), call(m, "group", 2), call(m, "group", 3), call(m, "group", 1), call(m, "group", 4), call(m, "group", 5)]); }, t);
    }
    function _circle_lines(t) {
      let m, o;
      m = re.search("\\(\\s*([A-Z])\\s*\\)", t);
      o = (truthy(m) ? call(m, "group", 1) : "");
      if (truthy(and(o, () => and(re.search("tam\\s+giac", t), () => re.search("noi\\s+tiep", t))))) {
        t = re.sub("(?:ke\\s+|ve\\s+)?duong\\s+kinh\\s+([A-Z])([A-Z])\\b", function (k) { return mod("%s doi xung voi %s qua %s. noi %s%s", [call(k, "group", 2), call(k, "group", 1), o, call(k, "group", 1), call(k, "group", 2)]); }, t);
      }
      if (truthy(o)) {
        t = re.sub(add(add(_NAMES, "\\s+(?:lan\\s+luot\\s+)?(?:la\\s+)?(?:cac\\s+)?tiep\\s+diem\\s+(?:cua\\s+[^.,;]*?)?(?:tren|voi|voi\\s+cac\\s+canh)\\s+(?:cac\\s+canh\\s+)?"), _PAIRS), function (k) { return or(_each(call(k, "group", 1), call(k, "group", 2), function (n, p) { return mod("ke %s%s vuong goc voi %s tai %s", [o, n, p, n]); }), () => call(k, "group", 0)); }, t);
      }
      return t;
    }
    function _parallel_cut(t) {
      let m, base, p, q, n, other, k, one, two, size;
      m = re.search("duong\\s+thang\\s+song\\s+song\\s+(?:voi\\s+)?(?:canh\\s+)?([A-Z]{2})\\s+cat\\s+([A-Z])([A-Z])\\s+(?:tai|o)\\s+([A-Z])\\s*(?:va|,)\\s*(?:cat\\s+)?([A-Z]{2})\\s+(?:tai|o)\\s+([A-Z])\\b", t);
      if (!truthy(m)) {
        return t;
      }
      [base, p, q, n, other, k] = iter([call(m, "group", 1), call(m, "group", 2), call(m, "group", 3), call(m, "group", 4), call(m, "group", 5), call(m, "group", 6)]);
      one = re.search(mod("\\b(?:%s%s|%s%s)\\s*=\\s*%s", [p, n, n, p, _NUMB]), t);
      two = re.search(mod("\\b(?:%s%s|%s%s)\\s*=\\s*%s", [q, n, n, q, _NUMB]), t);
      size = (truthy(and(one, () => two)) ? mod("%s%s = %s. ", [p, q, call(call(at(_mods(), 1), "fmt", add(_f(call(one, "group", 1)), _f(call(two, "group", 1)))), "replace", ".", ",")]) : "");
      return add(add(add(slice(t, null, call(m, "start")), size), mod("tren canh %s%s lay diem %s%s. qua %s ke duong thang song song voi %s cat %s tai %s", [p, q, n, (truthy(one) ? mod(" sao cho %s%s = %s", [p, n, call(one, "group", 1)]) : ""), n, base, other, k])), slice(t, call(m, "end"), null));
    }
    function rewrites(prompt) {
      let _R, M_, first, t, before, solid, four, q, mid, side;
      [_R, M_] = iter(_mods());
      first = lower_caps(prompt);
      t = call(M_, "plain", first);
      before = t;
      t = re.sub("\\bhinh\\s+tron\\b", "duong tron", t);
      t = re.sub(add(add(_NAMES, "\\s+(?:lan\\s+luot\\s+|theo\\s+thu\\s+tu\\s+)?(?:la\\s+)(?:cac\\s+)?trung\\s+diem\\s+(?:cua\\s+)?(?:cac\\s+)?(?:canh\\s+|doan\\s+(?:thang\\s+)?)?"), _PAIRS), function (m) { return or(_each(call(m, "group", 1), call(m, "group", 2), function (n, p) { return mod("%s la trung diem cua %s", [n, p]); }), () => call(m, "group", 0)); }, t);
      t = _parallel_cut(t);
      t = re.sub("(trung\\s+truc\\s+(?:cua\\s+)?(?:canh\\s+|doan\\s+)?([A-Z]{2})\\s+cat\\s+[A-Z]{2}\\s+tai\\s+[A-Z])\\s+va\\s+cat\\s+([A-Z]{2})\\s+tai\\s+([A-Z])\\b", function (m) { return ((eq(call(m, "group", 2), call(m, "group", 3))) ? mod("%s. %s la trung diem cua %s", [call(m, "group", 1), call(m, "group", 4), call(m, "group", 2)]) : call(m, "group", 0)); }, t);
      solid = re.search("chop|lang\\s+tru|hinh\\s+hop|tu\\s+dien", t);
      if (!truthy(solid)) {
        t = _thales_circle(t);
      }
      t = _cut_pairs(t);
      four = re.search("(?:hinh\\s+(?:thang|binh\\s+hanh|thoi|chu\\s+nhat|vuong)(?:\\s+can|\\s+vuong)?)\\s+([A-Z])([A-Z])([A-Z])([A-Z])\\b", t);
      if (truthy(and(four, () => !truthy(solid)))) {
        q = [call(four, "group", 1), call(four, "group", 2), call(four, "group", 3), call(four, "group", 4)];
        t = _quad_heights(t, q);
        mid = re.search(add(add("\\b", call("", "join", q)), "\\s*,?\\s*(?:co\\s+)?tam\\s+(?:la\\s+)?([A-Z])\\b|\\btam\\s+doi\\s+xung\\s+(?:la\\s+)?([A-Z])\\b"), t);
        if (truthy(mid)) {
          t = add(t, mod(". %s%s cat %s%s tai %s", [at(q, 0), at(q, 2), at(q, 1), at(q, 3), or(call(mid, "group", 1), () => call(mid, "group", 2))]));
        }
        side = re.search("\\b([A-Z])([A-Z])([A-Z])([A-Z])\\s+la\\s+hinh\\s+vuong", t);
        if (truthy(and(side, () => re.search("chu\\s+nhat", call(four, "group", 0))))) {
          t = _square_inside(t, q, slice(call(side, "group", 0), null, 4));
        }
      }
      if (!truthy(solid)) {
        t = _circle_lines(t);
        t = re.sub("cac\\s+tam\\s+giac\\s+deu\\s+([A-Z]{3})\\s*(?:,|va)\\s*([A-Z]{3})\\b", function (m) { return mod("tam giac deu %s. ve ve phia ngoai tam giac tam giac deu %s", [call(m, "group", 1), call(m, "group", 2)]); }, t);
      }
      return (((!eq(t, before)) || (!eq(first, prompt))) ? t : "");
    }
    function _square_inside(t, q, name) {
      let m, n, size;
      m = re.search(add(add("\\b([A-Z])\\s+(?:thuoc|tren|nam\\s+tren)\\s+(?:canh\\s+)?", at(q, 0)), at(q, 1)), t);
      n = re.search(add(add(add(add(add(add("\\b([A-Z])\\s+(?:thuoc|tren|nam\\s+tren)\\s+(?:canh\\s+)?(?:", at(q, 2)), at(q, 3)), "|"), at(q, 3)), at(q, 2)), ")"), t);
      if ((!truthy(m) || !truthy(n) || (!eq(sorted(name, null), sorted([at(q, 0), at(q, 3), call(m, "group", 1), call(n, "group", 1)], null))))) {
        return t;
      }
      size = (truthy(re.search("\\d", t)) ? "" : mod("%s%s = 8, %s%s = 5. ", [at(q, 0), at(q, 1), at(q, 0), at(q, 3)]));
      return mod("hinh chu nhat %s. %stren canh %s%s lay diem %s sao cho %s%s = %s%s. tren canh %s%s lay diem %s sao cho %s%s = %s%s. noi %s%s", [call("", "join", q), size, at(q, 0), at(q, 1), call(m, "group", 1), at(q, 0), call(m, "group", 1), at(q, 0), at(q, 3), at(q, 3), at(q, 2), call(n, "group", 1), at(q, 3), call(n, "group", 1), at(q, 0), at(q, 3), call(m, "group", 1), call(n, "group", 1)]);
    }
    function _thales_circle(t) {
      let tri, m, b, c, o, out_, side, foot, away;
      tri = re.search("tam\\s+giac\\s+(?:[a-z]+\\s+)*([A-Z]{3})\\b", t);
      m = re.search("duong\\s+tron\\s+(?:tam\\s+([A-Z])\\s*,?\\s*)?duong\\s+kinh\\s+([A-Z])([A-Z])\\s+cat\\s+(?:cac\\s+canh\\s+)?([A-Z]{2})\\s*(?:,|va)\\s*([A-Z]{2})\\s+(?:theo\\s+thu\\s+tu\\s+|lan\\s+luot\\s+)?(?:tai|o)\\s+(?:cac\\s+diem\\s+)?([A-Z])\\s*(?:,|va)\\s*([A-Z])\\b", t);
      if ((!truthy(tri) || !truthy(m) || (!has(call(tri, "group", 1), call(m, "group", 2))) || (!has(call(tri, "group", 1), call(m, "group", 3))))) {
        return t;
      }
      [b, c, o] = iter([call(m, "group", 2), call(m, "group", 3), call(m, "group", 1)]);
      out_ = (truthy(o) ? mod("%s la trung diem cua %s%s. ", [o, b, c]) : "");
      for (const it206 of iter([[call(m, "group", 4), call(m, "group", 6)], [call(m, "group", 5), call(m, "group", 7)]]).slice()) {
        [side, foot] = iter(it206);
        away = ((has(side, b)) ? c : b);
        if (Array.isArray(out_)) out_.push(...iter(mod("ke %s%s vuong goc voi %s tai %s. ", [away, foot, side, foot])));
        else out_ = add(out_, mod("ke %s%s vuong goc voi %s tai %s. ", [away, foot, side, foot]));
      }
      return add(add(slice(t, null, call(m, "start")), out_), slice(t, call(m, "end"), null));
    }
    function _wrap(scene) {
      let R_, _M, s, n;
      [R_, _M] = iter(_mods());
      s = new (R_._Scene)();
      for (const it218 of iter(at(scene, "points")).slice()) {
        n = it218;
        put(s.points, n, at(at(scene, "points"), n));
      }
      s.segments = iter(at(scene, "segments")).slice();
      s.polygons = iter(at(scene, "polygons")).slice();
      s.circles = iter(at(scene, "circles")).slice();
      s.right_angles = iter(at(scene, "right_angles")).slice();
      return s;
    }
    function _unwrap(scene, s) {
      let out_, old;
      out_ = new Map((scene) instanceof Map ? (scene).entries() : (scene));
      old = comp(at(scene, "points"), function (n, out) { out.push(n); });
      { const tmp230 = iter([s.points, s.segments, s.circles, s.right_angles]);
        put(out_, "points", tmp230[0]);
        put(out_, "segments", tmp230[1]);
        put(out_, "circles", tmp230[2]);
        put(out_, "right_angles", tmp230[3]);
      }
      put(out_, "labels", add(iter(at(scene, "labels")).slice(), comp(s.points, function (n, out) { if (!((!has(old, n)) && (!has(s.hidden, n)))) return; out.push(new Map([["at", n], ["text", n]])); })));
      if (truthy(s.hidden)) {
        put(out_, "hidden", add(iter(or(call(scene, "get", "hidden"), () => [])).slice(), s.hidden));
      }
      return out_;
    }
    function _arc_middle(s, a, b, o, major, third) {
      let R_, _M, P, mid, r, dx, dy, size, spot, same;
      [R_, _M] = iter(_mods());
      P = s.points;
      mid = call(R_, "_mid", at(P, a), at(P, b));
      r = call(R_, "_dist", at(P, o), at(P, a));
      [dx, dy] = iter([sub(at(mid, 0), at(at(P, o), 0)), sub(at(mid, 1), at(at(P, o), 1))]);
      size = math.hypot(dx, dy);
      if ((num(size) < num(1e-09))) {
        [dx, dy, size] = iter([(-num(sub(at(at(P, b), 1), at(at(P, a), 1)))), sub(at(at(P, b), 0), at(at(P, a), 0)), call(R_, "_dist", at(P, a), at(P, b))]);
      }
      spot = [add(at(at(P, o), 0), mul(div(dx, size), r)), add(at(at(P, o), 1), mul(div(dy, size), r))];
      if (truthy(third)) {
        same = (num(mul(sub(mul(sub(at(at(P, b), 0), at(at(P, a), 0)), sub(at(spot, 1), at(at(P, a), 1))), mul(sub(at(at(P, b), 1), at(at(P, a), 1)), sub(at(spot, 0), at(at(P, a), 0)))), sub(mul(sub(at(at(P, b), 0), at(at(P, a), 0)), sub(at(at(P, third), 1), at(at(P, a), 1))), mul(sub(at(at(P, b), 1), at(at(P, a), 1)), sub(at(at(P, third), 0), at(at(P, a), 0)))))) > num(0));
        if ((!eq(same, major))) {
          spot = [sub(mul(2, at(at(P, o), 0)), at(spot, 0)), sub(mul(2, at(at(P, o), 1)), at(spot, 1))];
        }
      }
      return spot;
    }
    function _second_hit(P, a, b, o, r) {
      let dx, dy, den, k;
      [dx, dy] = iter([sub(at(at(P, b), 0), at(at(P, a), 0)), sub(at(at(P, b), 1), at(at(P, a), 1))]);
      den = add(mul(dx, dx), mul(dy, dy));
      if (((num(den) < num(1e-12)) || (num(Math.abs(num(sub(math.hypot(sub(at(at(P, a), 0), at(at(P, o), 0)), sub(at(at(P, a), 1), at(at(P, o), 1))), r)))) > num(mul(1e-06, r))))) {
        return null;
      }
      k = div(mul((-2), add(mul(dx, sub(at(at(P, a), 0), at(at(P, o), 0))), mul(dy, sub(at(at(P, a), 1), at(at(P, o), 1))))), den);
      return ((num(Math.abs(num(k))) > num(1e-09)) ? [add(at(at(P, a), 0), mul(k, dx)), add(at(at(P, a), 1), mul(k, dy))] : null);
    }
    function _ring_steps(s, t, tri) {
      let R_, _M, P, moved, m, third, a, b, o, n, c, spot;
      [R_, _M] = iter(_mods());
      P = s.points;
      moved = false;
      m = re.search("\\b([A-Z])\\s+(?:la\\s+)?(?:diem\\s+)?chinh\\s+giua\\s+(?:cua\\s+)?cung\\s+(nho\\s+|lon\\s+)?([A-Z])([A-Z])\\b", t);
      if (truthy(and(m, () => and((!has(P, call(m, "group", 1))), () => and((has(P, call(m, "group", 3))), () => and((has(P, call(m, "group", 4))), () => s.circles)))))) {
        third = comp(tri, function (n, out) { if (!(!has([call(m, "group", 3), call(m, "group", 4)], n))) return; out.push(n); });
        put(s.points, call(m, "group", 1), _arc_middle(s, call(m, "group", 3), call(m, "group", 4), at(at(s.circles, 0), "center"), (call(or(call(m, "group", 2), () => ""), "strip") === "lon"), (truthy(third) ? at(third, 0) : "")));
        moved = true;
      }
      for (const it275 of iter(re.findall("\\b([A-Z])([A-Z])\\s+cat\\s+(?:duong\\s+tron\\s*)?\\(\\s*([A-Z])\\s*(?:;[^()]*)?\\)\\s+(?:tai\\s+)(?:diem\\s+(?:thu\\s+hai\\s+)?(?:la\\s+)?)?([A-Z])\\b", t)).slice()) {
        [a, b, o, n] = iter(it275);
        for (const it276 of iter(s.circles).slice()) {
          c = it276;
          if (((eq(at(c, "center"), o)) && (!has(P, n)) && (has(P, a)) && (has(P, b)))) {
            spot = _second_hit(P, a, b, o, at(c, "r"));
            if (truthy(spot)) {
              put(s.points, n, spot);
              call(s, "seg", a, n);
              moved = true;
            }
          }
        }
      }
      return moved;
    }
    function _cut_steps(s, t) {
      let R_, _M, P, moved, a, b, c, d, n, spot, p, q;
      [R_, _M] = iter(_mods());
      P = s.points;
      moved = false;
      for (const it290 of iter(re.findall("\\b([A-Z])([A-Z])\\s+cat\\s+([A-Z])([A-Z])\\s+(?:tai|o)\\s+([A-Z])\\b", t)).slice()) {
        [a, b, c, d, n] = iter(it290);
        if (((has(P, n)) || iter(comp([a, b, c, d], function (x, out) { out.push((!has(P, x))); })).some(truthy))) {
          continue;
        }
        spot = call(R_, "_intersect", at(P, a), at(P, b), at(P, c), at(P, d));
        if ((spot === null)) {
          continue;
        }
        put(s.points, n, [at(spot, 0), at(spot, 1)]);
        for (const it297 of iter([[a, b], [c, d]]).slice()) {
          [p, q] = iter(it297);
          if (!truthy(call(R_, "_on_edge", s, p, q))) {
            call(s, "seg", p, q);
          }
        }
        moved = true;
      }
      return moved;
    }
    function _two_on_side(s, t) {
      let m, a, b, n, k, x, y;
      m = re.search("tren\\s+(?:canh\\s+|doan\\s+(?:thang\\s+)?)?([A-Z])([A-Z])\\s*,?\\s*lay\\s+hai\\s+diem\\s+([A-Z])\\s*(?:,|va)\\s*([A-Z])\\b", t);
      if ((!truthy(m) || (!has(s.points, call(m, "group", 1))) || (!has(s.points, call(m, "group", 2))) || (has(s.points, call(m, "group", 3))) || (has(s.points, call(m, "group", 4))))) {
        return null;
      }
      [a, b] = iter([at(s.points, call(m, "group", 1)), at(s.points, call(m, "group", 2))]);
      for (const it309 of iter([[call(m, "group", 3), 0.36], [call(m, "group", 4), 0.68]]).slice()) {
        [n, k] = iter(it309);
        put(s.points, n, [add(at(a, 0), mul(k, sub(at(b, 0), at(a, 0)))), add(at(a, 1), mul(k, sub(at(b, 1), at(a, 1))))]);
      }
      for (const it311 of iter(re.findall("\\b([A-Z])([A-Z])\\b", slice(t, call(m, "end"), null))).slice()) {
        [x, y] = iter(it311);
        if (((has(s.points, x)) && (has(s.points, y)) && ((has([call(m, "group", 3), call(m, "group", 4)], x)) || (has([call(m, "group", 3), call(m, "group", 4)], y))))) {
          call(s, "seg", x, y);
        }
      }
      return null;
    }
    function _diameters(s, t) {
      let m, a, n, ring, o;
      m = re.search("duong\\s+kinh\\s+([A-Z])([A-Z])\\s*(?:,|va)\\s*\\1([A-Z])\\b", t);
      if ((!truthy(m) || (iter(s.circles).length !== 2) || (!has(s.points, call(m, "group", 1))))) {
        return null;
      }
      a = at(s.points, call(m, "group", 1));
      for (const it322 of iter([[call(m, "group", 2), at(s.circles, 0)], [call(m, "group", 3), at(s.circles, 1)]]).slice()) {
        [n, ring] = iter(it322);
        o = at(s.points, at(ring, "center"));
        if ((!has(s.points, n))) {
          put(s.points, n, [sub(mul(2, at(o, 0)), at(a, 0)), sub(mul(2, at(o, 1)), at(a, 1))]);
          call(s, "seg", call(m, "group", 1), n);
        }
      }
      return null;
    }
    function _on_tangent(s, t) {
      let m, a, n, o, hit, r, size, ux, uy;
      m = re.search("tren\\s+tiep\\s+tuyen\\s+(?:tai\\s+|qua\\s+)?([A-Z])[^.;]*?lay\\s+(?:mot\\s+)?(?:diem\\s+)?([A-Z])\\b", t);
      if ((!truthy(m) || (!has(s.points, call(m, "group", 1))) || (has(s.points, call(m, "group", 2))) || !truthy(s.circles))) {
        return null;
      }
      [a, n, o] = iter([call(m, "group", 1), call(m, "group", 2), at(at(s.circles, 0), "center")]);
      hit = re.search(add(add(add(add(add(add(add("\\b(?:", a), n), "|"), n), a), ")\\s*=\\s*"), _NUMB), t);
      r = at(at(s.circles, 0), "r");
      size = (truthy(hit) ? _f(call(hit, "group", 1)) : mul(1.3, r));
      [ux, uy] = iter([div(sub(at(at(s.points, a), 0), at(at(s.points, o), 0)), r), div(sub(at(at(s.points, a), 1), at(at(s.points, o), 1)), r)]);
      put(s.points, n, [add(at(at(s.points, a), 0), mul(uy, size)), sub(at(at(s.points, a), 1), mul(ux, size))]);
      if ((((num(at(at(s.points, n), 1)) < num(sub(at(at(s.points, a), 1), 1e-09))) && (num(Math.abs(num(ux))) > num(0.5))) || (num(at(at(s.points, n), 0)) < num(sub(at(at(s.points, a), 0), 1e-09))))) {
        put(s.points, n, [sub(at(at(s.points, a), 0), mul(uy, size)), add(at(at(s.points, a), 1), mul(ux, size))]);
      }
      call(s, "seg", a, n);
      call(s, "seg", o, n);
      call(s.right_angles, "append", [o, a, n]);
      return null;
    }
    function _tangent_rays(s, t) {
      let R_, _M, P, m, o, n, a, c, p, q, spot;
      [R_, _M] = iter(_mods());
      P = s.points;
      m = re.search("\\btam\\s+([A-Z])\\b|\\(\\s*([A-Z])\\s*[;)]", t);
      o = (truthy(m) ? or(call(m, "group", 1), () => call(m, "group", 2)) : "");
      if (((!has(P, o)) || !truthy(re.search("tiep\\s+tuyen\\s+[A-Z][xyzt]\\b", t)))) {
        return null;
      }
      for (const it354 of iter(re.findall("tiep\\s+tuyen\\s+tai\\s+([A-Z])\\s+cat\\s+(?:tia\\s+)?([A-Z])[xyzt]\\s+tai\\s+([A-Z])\\b", t)).slice()) {
        [n, a, c] = iter(it354);
        if (((!has(P, n)) || (!has(P, a)) || (has(P, c)))) {
          continue;
        }
        [p, q] = iter([at(P, n), at(P, a)]);
        spot = call(R_, "_intersect", p, [sub(at(p, 0), sub(at(p, 1), at(at(P, o), 1))), add(at(p, 1), sub(at(p, 0), at(at(P, o), 0)))], q, [sub(at(q, 0), sub(at(q, 1), at(at(P, o), 1))), add(at(q, 1), sub(at(q, 0), at(at(P, o), 0)))]);
        if ((spot !== null)) {
          put(P, c, [at(spot, 0), at(spot, 1)]);
          call(s, "seg", c, n);
          call(s, "seg", a, c);
        }
      }
      return null;
    }
    function _solid_foot(s, t) {
      let m, p, q;
      m = re.search("\\b([A-Z])([A-Z])\\s+vuong\\s+goc\\s+(?:voi\\s+)?([A-Z])([A-Z])\\s+tai\\s+\\2\\b", t);
      if ((!truthy(m) || (has(s.points, call(m, "group", 2))) || iter(comp([call(m, "group", 1), call(m, "group", 3), call(m, "group", 4)], function (x, out) { out.push((!has(s.points, x))); })).some(truthy))) {
        return null;
      }
      if (!truthy(re.search(add(add(add("\\b", call(m, "group", 3)), call(m, "group", 1)), "\\s+vuong\\s+goc"), t))) {
        return null;
      }
      [p, q] = iter([at(s.points, call(m, "group", 3)), at(s.points, call(m, "group", 4))]);
      put(s.points, call(m, "group", 2), [add(at(p, 0), mul(0.45, sub(at(q, 0), at(p, 0)))), add(at(p, 1), mul(0.45, sub(at(q, 1), at(p, 1))))]);
      call(s, "seg", call(m, "group", 1), call(m, "group", 2));
      return null;
    }
    function extend(scene, text) {
      let _R, M_, t, s, m, tri, ring, c, e, _round, one, two;
      [_R, M_] = iter(_mods());
      t = call(M_, "plain", text);
      s = _wrap(scene);
      m = re.search("tam\\s+giac\\s+(?:[a-z]+\\s+)*([A-Z])([A-Z])([A-Z])\\b", t);
      tri = (truthy(m) ? [call(m, "group", 1), call(m, "group", 2), call(m, "group", 3)] : []);
      if (truthy(call(scene, "get", "solid"))) {
        _solid_foot(s, t);
      } else {
        ring = re.search("(?<!nua )duong\\s+tron\\s+(?:tam\\s+([A-Z])\\s*,?\\s*)?duong\\s+kinh\\s+([A-Z])([A-Z])\\b", t);
        if (truthy(and(ring, () => and(!truthy(s.circles), () => and(call(ring, "group", 1), () => and((has(s.points, call(ring, "group", 1))), () => (has(s.points, call(ring, "group", 2))))))))) {
          [c, e] = iter([at(s.points, call(ring, "group", 1)), at(s.points, call(ring, "group", 2))]);
          call(s.circles, "append", new Map([["center", call(ring, "group", 1)], ["r", math.hypot(sub(at(c, 0), at(e, 0)), sub(at(c, 1), at(e, 1)))]]));
        }
        _two_on_side(s, t);
        _diameters(s, t);
        _on_tangent(s, t);
        _tangent_rays(s, t);
        for (const it394 of iter(range(4)).slice()) {
          _round = it394;
          one = _ring_steps(s, t, tri);
          two = _cut_steps(s, t);
          if ((!truthy(one) && !truthy(two))) {
            break;
          }
        }
      }
      return _unwrap(scene, s);
    }
    function _new() {
      let R_, _M;
      [R_, _M] = iter(_mods());
      return new (R_._Scene)();
    }
    function _open(s, n, x, y) {
      put(s.points, n, [x, y]);
      call(s.hidden, "append", n);
      return n;
    }
    function _polyline(raw, text) {
      let R_, M_, m, names, size, s, x, y, turn, k, d;
      [R_, M_] = iter(_mods());
      m = re.search("duong\\s+gap\\s+khuc\\s+([A-Z]{3,6})\\b", raw);
      if (!truthy(m)) {
        return null;
      }
      [names, size, s] = iter([iter(call(m, "group", 1)).slice(), call(R_, "_lengths", raw), _new()]);
      [x, y, turn] = iter([0.0, 0.0, [38.0, (-32.0), 46.0, (-28.0), 40.0]]);
      put(s.points, at(names, 0), [x, y]);
      for (const it424 of iter(range(1, iter(names).length)).slice()) {
        k = it424;
        d = or(call(size, "get", add(at(names, sub(k, 1)), at(names, k))), () => 3.0);
        [x, y] = iter([add(x, mul(d, math.cos(math.radians(at(turn, sub(k, 1)))))), add(y, mul(d, math.sin(math.radians(at(turn, sub(k, 1))))))]);
        put(s.points, at(names, k), [x, y]);
        call(s, "seg", at(names, sub(k, 1)), at(names, k));
      }
      return call(M_, "_done", s, text);
    }
    function _in_line(raw, text) {
      let _R, M_, m, names, mid, order, s, n, x;
      [_R, M_] = iter(_mods());
      m = re.search("\\b(?:ba|3)\\s+diem\\s+(?:thang\\s+hang\\s+)?([A-Z])\\s*,\\s*([A-Z])\\s*(?:,|va)\\s*([A-Z])\\b", raw);
      if (truthy(or(!truthy(m), () => or(!truthy(re.search("thang\\s+hang", raw)), () => re.search("khong\\s+thang\\s+hang", raw))))) {
        return null;
      }
      names = [call(m, "group", 1), call(m, "group", 2), call(m, "group", 3)];
      mid = re.search("\\b([A-Z])\\s+nam\\s+giua\\s+(?:hai\\s+diem\\s+)?([A-Z])\\s*(?:,|va)\\s*([A-Z])\\b", raw);
      order = (truthy(mid) ? [call(mid, "group", 2), call(mid, "group", 1), call(mid, "group", 3)] : names);
      if ((!eq(sorted(order, null), sorted(names, null)))) {
        return null;
      }
      s = _new();
      for (const it443 of iter(zip(order, [0.0, 2.6, 6.0])).slice()) {
        [n, x] = iter(it443);
        put(s.points, n, [x, 0.0]);
      }
      _open(s, "h1", (-1.0), 0.0);
      _open(s, "h2", 7.0, 0.0);
      call(s, "seg", "h1", "h2");
      return call(s, "out");
    }
    function _named_angle(raw, text) {
      let _R, M_, m, s, o, size, ends, n, deg, spot;
      [_R, M_] = iter(_mods());
      m = re.search("goc\\s+(nhon|tu|vuong|bet)\\s+dinh\\s+([A-Z])\\s*,?\\s*(?:co\\s+)?(?:hai\\s+|cac\\s+)?canh\\s+(?:la\\s+)?\\2([A-Zxyzt])\\s*(?:,|va)\\s*\\2([A-Zxyzt])\\b", raw);
      if (!truthy(m)) {
        return null;
      }
      [s, o, size] = iter([_new(), call(m, "group", 2), at(new Map([["nhon", 50.0], ["tu", 125.0], ["vuong", 90.0], ["bet", 180.0]]), call(m, "group", 1))]);
      put(s.points, o, [0.0, 0.0]);
      ends = [];
      for (const it460 of iter([[call(m, "group", 3), 0.0], [call(m, "group", 4), size]]).slice()) {
        [n, deg] = iter(it460);
        spot = [mul(4.0, math.cos(math.radians(deg))), mul(4.0, math.sin(math.radians(deg)))];
        if ((eq(n, call(n, "lower")))) {
          call(M_, "_ray", s, o, add("r", n), deg, 4.0, n);
          call(ends, "append", add("r", n));
        } else {
          put(s.points, n, spot);
          call(s, "seg", o, n);
          call(ends, "append", n);
        }
      }
      if ((size === 90.0)) {
        call(s.right_angles, "append", [at(ends, 0), o, at(ends, 1)]);
      } else {
        call(s.angles, "append", new Map([["at", o], ["from", at(ends, 0)], ["to", at(ends, 1)], ["n", 1], ["text", ""]]));
      }
      return call(s, "out");
    }
    function _angle_row(raw, text) {
      let kinds, k, s, x, i, size, left, o, a, b;
      kinds = [];
      for (const it479 of iter(re.findall("goc\\s+(nhon|tu|vuong|bet)\\b", raw)).slice()) {
        k = it479;
        if ((!has(kinds, k))) {
          call(kinds, "append", k);
        }
      }
      if (truthy(or((num(iter(kinds).length) < num(2)), () => or(re.search("\\b[A-Z]", raw), () => !truthy(re.search("^\\W*(?:em\\s+|hay\\s+)*ve\\b", raw)))))) {
        return null;
      }
      s = _new();
      x = 0.0;
      for (const it486 of iter(iter(kinds).map((v, i) => [i, v])).slice()) {
        [i, k] = iter(it486);
        size = at(new Map([["nhon", 50.0], ["tu", 125.0], ["vuong", 90.0], ["bet", 180.0]]), k);
        left = ((num(size) > num(90)) ? 2.6 : 0.2);
        if (Array.isArray(x)) x.push(...iter(left));
        else x = add(x, left);
        [o, a, b] = iter([mod("o%d", i), mod("a%d", i), mod("b%d", i)]);
        _open(s, o, x, 0.0);
        _open(s, a, add(x, 2.6), 0.0);
        _open(s, b, add(x, mul(2.6, math.cos(math.radians(size)))), mul(2.6, math.sin(math.radians(size))));
        call(s, "seg", o, a);
        call(s, "seg", o, b);
        if ((size === 90.0)) {
          call(s.right_angles, "append", [a, o, b]);
        } else {
          call(s.angles, "append", new Map([["at", o], ["from", a], ["to", b], ["n", 1], ["text", ""]]));
        }
        call(s.texts, "append", new Map([["x", x], ["y", 0.0], ["t", at(new Map([["nhon", "g\u00f3c nh\u1ecdn"], ["tu", "g\u00f3c t\u00f9"], ["vuong", "g\u00f3c vu\u00f4ng"], ["bet", "g\u00f3c b\u1eb9t"]]), k)], ["dx", 14.0], ["dy", 26.0]]));
        x = add(x, 3.8);
      }
      return call(s, "out");
    }
    function _shape_row(raw, text) {
      let kinds, s, x, shapes, i, k, c, names, j, px, py_;
      if (truthy(or(re.search("\\b[A-Z]\\b|\\d", raw), () => !truthy(re.search("\\bve\\b", raw))))) {
        return null;
      }
      kinds = comp(re.findall("hinh\\s+(tam\\s+giac|tron|vuong|chu\\s+nhat)\\b", raw), function (k, out) { out.push(call(k, "strip")); });
      if (((num(iter(kinds).length) < num(2)) || (num(iter(kinds).length) > num(4)))) {
        return null;
      }
      s = _new();
      x = 0.0;
      shapes = new Map([["tam giac", [[0.0, 0.0], [3.4, 0.0], [1.4, 2.8]]], ["vuong", [[0.0, 0.0], [2.8, 0.0], [2.8, 2.8], [0.0, 2.8]]], ["chu nhat", [[0.0, 0.0], [4.0, 0.0], [4.0, 2.4], [0.0, 2.4]]]]);
      for (const it516 of iter(iter(kinds).map((v, i) => [i, v])).slice()) {
        [i, k] = iter(it516);
        k = re.sub("\\s+", " ", k);
        if ((k === "tron")) {
          c = _open(s, mod("c%d", i), add(x, 1.5), 1.5);
          call(s.circles, "append", new Map([["center", c], ["r", 1.5]]));
          x = add(x, 4.0);
          continue;
        }
        names = [];
        for (const it524 of iter(iter(at(shapes, k)).map((v, i) => [i, v])).slice()) {
          [j, [px, py_]] = iter(it524);
          call(names, "append", _open(s, mod("p%d%d", [i, j]), add(x, px), py_));
        }
        call(s.polygons, "append", names);
        if (Array.isArray(x)) x.push(...iter(add(pick(comp(at(shapes, k), function (p, out) { out.push(at(p, 0)); }), null, 1, undefined), 1.0)));
        else x = add(x, add(pick(comp(at(shapes, k), function (p, out) { out.push(at(p, 0)); }), null, 1, undefined), 1.0));
      }
      return call(s, "out");
    }
    function _in_out_circle(raw, text) {
      let inside, outside, edge, s, m, o, spots, group, where, n, p;
      if (truthy(or(!truthy(re.search("(?:hinh|duong)\\s+tron", raw)), () => re.search("tam\\s+giac|tiep\\s+tuyen", raw)))) {
        return null;
      }
      inside = re.findall("\\b([A-Z])\\s+(?:nam\\s+)?(?:o\\s+)?(?:ben\\s+)?trong\\b", raw);
      outside = re.findall("\\b([A-Z])\\s+(?:nam\\s+)?(?:o\\s+)?(?:ben\\s+)?ngoai\\b", raw);
      edge = re.findall("\\b([A-Z])\\s+(?:nam\\s+)?(?:o\\s+)?(?:tren|thuoc)\\s+(?:hinh|duong)\\s+tron\\b", raw);
      if ((!truthy(inside) || !truthy(outside))) {
        return null;
      }
      s = _new();
      m = re.search("\\btam\\s+([A-Z])\\b|\\(\\s*([A-Z])\\s*[;)]", raw);
      o = (truthy(m) ? or(call(m, "group", 1), () => call(m, "group", 2)) : _open(s, "c0", 0.0, 0.0));
      put(s.points, o, [0.0, 0.0]);
      call(s.circles, "append", new Map([["center", o], ["r", 3.0]]));
      spots = [[[(-0.9), 0.8], [1.1, (-1.0)], [0.9, 1.4]], [[4.3, 1.0], [4.0, (-1.7)], [(-4.2), 1.2]], [[0.0, 3.0], [(-3.0), 0.0], [0.0, (-3.0)]]];
      for (const it545 of iter(zip([inside, outside, edge], spots)).slice()) {
        [group, where] = iter(it545);
        for (const it546 of iter(zip(group, where)).slice()) {
          [n, p] = iter(it546);
          if ((!has(s.points, n))) {
            put(s.points, n, p);
          }
        }
      }
      return call(s, "out");
    }
    function _line_through(raw, text) {
      let m, n, s, p, a, b, c, d;
      m = re.search("diem\\s+([A-Z])\\s+(?:nam\\s+)?(?:o\\s+)?(?:ben\\s+)?ngoai", raw);
      n = re.search("duong\\s+thang\\s+([A-Z])([A-Z])\\s+(?:di\\s+qua\\s+(?:diem\\s+)?[A-Z]\\s+va\\s+)?(vuong\\s+goc|song\\s+song)\\s+(?:voi\\s+)?(?:duong\\s+thang\\s+)?([A-Z])([A-Z])\\b", raw);
      if ((!truthy(m) || !truthy(n) || !truthy(re.search(add(add("qua\\s+(?:diem\\s+)?", call(m, "group", 1)), "\\b"), raw)))) {
        return null;
      }
      [s, p] = iter([_new(), call(m, "group", 1)]);
      [a, b, c, d] = iter([call(n, "group", 4), call(n, "group", 5), call(n, "group", 1), call(n, "group", 2)]);
      { const tmp560 = iter([[0.0, 0.0], [6.0, 0.0], [3.4, 2.4]]);
        put(s.points, a, tmp560[0]);
        put(s.points, b, tmp560[1]);
        put(s.points, p, tmp560[2]);
      }
      _open(s, "h1", (-1.0), 0.0);
      _open(s, "h2", 7.0, 0.0);
      call(s, "seg", "h1", "h2");
      if ((slice(call(n, "group", 3), null, 1) === "v")) {
        { const tmp565 = iter([[3.4, 4.0], [3.4, (-1.6)]]);
          put(s.points, c, tmp565[0]);
          put(s.points, d, tmp565[1]);
        }
        _open(s, "h0", 3.4, 0.0);
        call(s.right_angles, "append", [p, "h0", b]);
      } else {
        { const tmp569 = iter([[0.4, 2.4], [6.4, 2.4]]);
          put(s.points, c, tmp569[0]);
          put(s.points, d, tmp569[1]);
        }
        call(s.parallel, "append", [[a, b], [c, d]]);
      }
      call(s, "seg", c, d);
      return call(s, "out");
    }
    function _opposite_rays(raw, text) {
      let _R, M_, m, s, o, used, n, v;
      [_R, M_] = iter(_mods());
      m = re.search("hai\\s+tia\\s+doi\\s+nhau\\s+([A-Z])([a-z])\\s*(?:,|va)\\s*\\1([a-z])\\b", raw);
      if (!truthy(m)) {
        return null;
      }
      [s, o] = iter([_new(), call(m, "group", 1)]);
      put(s.points, o, [0.0, 0.0]);
      call(M_, "_ray", s, o, "r1", 180.0, 4.6, call(m, "group", 2));
      call(M_, "_ray", s, o, "r2", 0.0, 4.6, call(m, "group", 3));
      used = new Map([[call(m, "group", 2), 0], [call(m, "group", 3), 0]]);
      for (const it585 of iter(re.findall(add(add("\\b([A-Z])\\s+(?:thuoc|tren|nam\\s+tren)\\s+(?:tia\\s+)?", o), "([a-z])\\b"), raw)).slice()) {
        [n, v] = iter(it585);
        if (((has(used, v)) && (!has(s.points, n)))) {
          put(used, v, add(at(used, v), 1));
          put(s.points, n, [mul(((eq(v, call(m, "group", 2))) ? (-1.0) : 1.0), add(0.8, mul(1.5, at(used, v)))), 0.0]);
        }
      }
      return call(s, "out");
    }
    function _pair_angles(raw, text) {
      let _R, M_, m, o, one, two, both, z, u, w, hit, turn, size, s;
      [_R, M_] = iter(_mods());
      m = re.search("goc\\s+ke\\s+bu\\s+([a-z])([A-Z])([a-z])\\s*(?:,|va)\\s*([a-z])\\2([a-z])\\b", raw);
      if (!truthy(m)) {
        return null;
      }
      o = call(m, "group", 2);
      [one, two] = iter([[call(m, "group", 1), call(m, "group", 3)], [call(m, "group", 4), call(m, "group", 5)]]);
      both = comp(one, function (v, out) { if (!(has(two, v))) return; out.push(v); });
      if ((iter(both).length !== 1)) {
        return null;
      }
      z = at(both, 0);
      u = at(comp(one, function (v, out) { if (!(!eq(v, z))) return; out.push(v); }), 0);
      w = at(comp(two, function (v, out) { if (!(!eq(v, z))) return; out.push(v); }), 0);
      hit = re.search(add(add(add(add(add(add(add(add(add("(?:", u), o), z), "|"), z), o), u), ")\\s*(?:=|bang)\\s*"), _NUMB), raw);
      turn = re.search(add(add(add(add(add(add(add(add(add("(?:", w), o), z), "|"), z), o), w), ")\\s*(?:=|bang)\\s*"), _NUMB), raw);
      size = (truthy(hit) ? _f(call(hit, "group", 1)) : (truthy(turn) ? sub(180.0, _f(call(turn, "group", 1))) : 65.0));
      if (((num(size) <= num(0)) || (num(size) >= num(180)))) {
        return null;
      }
      s = _new();
      put(s.points, o, [0.0, 0.0]);
      call(M_, "_ray", s, o, "r1", 0.0, 5.0, u);
      call(M_, "_ray", s, o, "r2", 180.0, 5.0, w);
      call(M_, "_ray", s, o, "r3", size, 5.0, z);
      call(s.angles, "append", new Map([["at", o], ["from", "r1"], ["to", "r3"], ["n", 1], ["text", (truthy(or(hit, () => turn)) ? add(call(M_, "fmt", size), "\u00b0") : "")]]));
      call(s.angles, "append", new Map([["at", o], ["from", "r3"], ["to", "r2"], ["n", 2], ["text", ""]]));
      return call(s, "out");
    }
    function _symmetry(raw, text) {
      let m, R_, _M, scene, s, q, lines, i, a, b, dx, dy, size;
      m = re.search("hinh\\s+(chu\\s+nhat|vuong|thoi)\\s+([A-Z])([A-Z])([A-Z])([A-Z])\\b", raw);
      if ((!truthy(m) || !truthy(re.search("truc\\s+doi\\s+xung", raw)))) {
        return null;
      }
      [R_, _M] = iter(_mods());
      scene = call(R_, "_build", re.sub("\\s*va\\s+cac\\s+truc.*$", "", re.sub("[.,;].*$", "", raw)));
      if (!truthy(scene)) {
        return null;
      }
      s = _wrap(scene);
      q = comp([2, 3, 4, 5], function (k, out) { out.push(at(s.points, call(m, "group", k))); });
      lines = [];
      if ((slice(call(m, "group", 1), null, 2) !== "th")) {
        if (Array.isArray(lines)) lines.push(...iter([[call(R_, "_mid", at(q, 0), at(q, 1)), call(R_, "_mid", at(q, 2), at(q, 3))], [call(R_, "_mid", at(q, 1), at(q, 2)), call(R_, "_mid", at(q, 3), at(q, 0))]]));
        else lines = add(lines, [[call(R_, "_mid", at(q, 0), at(q, 1)), call(R_, "_mid", at(q, 2), at(q, 3))], [call(R_, "_mid", at(q, 1), at(q, 2)), call(R_, "_mid", at(q, 3), at(q, 0))]]);
      }
      if ((slice(call(m, "group", 1), null, 2) !== "ch")) {
        if (Array.isArray(lines)) lines.push(...iter([[at(q, 0), at(q, 2)], [at(q, 1), at(q, 3)]]));
        else lines = add(lines, [[at(q, 0), at(q, 2)], [at(q, 1), at(q, 3)]]);
      }
      for (const it637 of iter(iter(lines).map((v, i) => [i, v])).slice()) {
        [i, [a, b]] = iter(it637);
        [dx, dy] = iter([mul(0.14, sub(at(b, 0), at(a, 0))), mul(0.14, sub(at(b, 1), at(a, 1)))]);
        if ((num(add(Math.abs(num(dx)), Math.abs(num(dy)))) < num(0.6))) {
          size = math.hypot(dx, dy);
          [dx, dy] = iter([mul(div(dx, size), 0.6), mul(div(dy, size), 0.6)]);
        }
        _open(s, mod("d%d", i), sub(at(a, 0), dx), sub(at(a, 1), dy));
        _open(s, mod("e%d", i), add(at(b, 0), dx), add(at(b, 1), dy));
        call(s.segments, "append", [mod("d%d", i), mod("e%d", i), "d"]);
      }
      return _unwrap(scene, s);
    }
    function _all_pairs(raw, text) {
      let m, s, names, n, p, i, j;
      m = re.search("\\b(?:bon|4)\\s+diem\\s+(?:phan\\s+biet\\s+)?([A-Z])\\s*,\\s*([A-Z])\\s*,\\s*([A-Z])\\s*(?:,|va)\\s*([A-Z])\\b", raw);
      if ((!truthy(m) || !truthy(re.search("khong\\s+co\\s+ba\\s+diem\\s+nao\\s+(?:cung\\s+)?thang\\s+hang", raw)))) {
        return null;
      }
      s = _new();
      names = [call(m, "group", 1), call(m, "group", 2), call(m, "group", 3), call(m, "group", 4)];
      for (const it654 of iter(zip(names, [[0.0, 0.0], [5.6, 0.4], [4.6, 3.8], [0.9, 3.0]])).slice()) {
        [n, p] = iter(it654);
        put(s.points, n, p);
      }
      for (const it656 of iter(range(4)).slice()) {
        i = it656;
        for (const it657 of iter(range(add(i, 1), 4)).slice()) {
          j = it657;
          call(s, "seg", at(names, i), at(names, j));
        }
      }
      return call(s, "out");
    }
    function _ladder(raw, text) {
      let long_, foot, c, a, b, unit, s;
      if (truthy(or(!truthy(re.search("\\bthang\\b", raw)), () => or(!truthy(re.search("\\btuong\\b", raw)), () => re.search("\\b[A-Z]\\b", raw))))) {
        return null;
      }
      long_ = re.search(add(add("dai\\s+", _NUMB), "\\s*(m|dm|cm)?"), raw);
      foot = re.search(add("chan\\s+thang\\s+(?:[a-z ]*?)cach\\s+(?:chan\\s+)?tuong\\s+", _NUMB), raw);
      if ((!truthy(long_) || !truthy(foot) || (num(_f(call(foot, "group", 1))) >= num(_f(call(long_, "group", 1)))))) {
        return null;
      }
      [c, a] = iter([_f(call(long_, "group", 1)), _f(call(foot, "group", 1))]);
      [b, unit] = iter([math.sqrt(sub(mul(c, c), mul(a, a))), add(" ", or(call(long_, "group", 2), () => "m"))]);
      s = _new();
      _open(s, "g", 0.0, 0.0);
      _open(s, "f", (-num(a)), 0.0);
      _open(s, "t", 0.0, b);
      _open(s, "g1", sub((-num(a)), mul(0.25, c)), 0.0);
      _open(s, "w1", 0.0, add(b, mul(0.2, c)));
      call(s, "seg", "g1", "g");
      call(s, "seg", "g", "w1");
      call(s, "seg", "f", "t");
      call(s.right_angles, "append", ["f", "g", "t"]);
      if (Array.isArray(s.lengths)) s.lengths.push(...iter([["f", "t", add(call(long_, "group", 1), unit)], ["f", "g", add(call(foot, "group", 1), unit)]]));
      else s.lengths = add(s.lengths, [["f", "t", add(call(long_, "group", 1), unit)], ["f", "g", add(call(foot, "group", 1), unit)]]);
      if (Array.isArray(s.texts)) s.texts.push(...iter([new Map([["x", 0.0], ["y", add(b, mul(0.2, c))], ["t", "t\u01b0\u1eddng"], ["dx", 24.0], ["dy", 4.0]])]));
      else s.texts = add(s.texts, [new Map([["x", 0.0], ["y", add(b, mul(0.2, c))], ["t", "t\u01b0\u1eddng"], ["dx", 24.0], ["dy", 4.0]])]);
      return call(s, "out");
    }
    function _tri_height(raw, text) {
      let _R, M_, m, h, base, w, s, a, wide;
      [_R, M_] = iter(_mods());
      m = re.search("tam\\s+giac\\s+([A-Z])([A-Z])([A-Z])\\b", raw);
      if (!truthy(m)) {
        return null;
      }
      h = re.search(add("(?:chieu|duong)\\s+cao\\s+([A-Z])([A-Z])\\s*=\\s*", _NUMB), raw);
      if ((!truthy(h) || (!has([call(m, "group", 1), call(m, "group", 2), call(m, "group", 3)], call(h, "group", 1))))) {
        return null;
      }
      base = comp([call(m, "group", 1), call(m, "group", 2), call(m, "group", 3)], function (n, out) { if (!(!eq(n, call(h, "group", 1)))) return; out.push(n); });
      w = re.search(add(add(add(add(add(add(add("\\b(?:", at(base, 0)), at(base, 1)), "|"), at(base, 1)), at(base, 0)), ")\\s*=\\s*"), _NUMB), raw);
      if ((!truthy(w) || (iter(re.findall("\\b[A-Z]{2}\\s*=", raw)).length !== 2))) {
        return null;
      }
      [s, a, wide] = iter([_new(), call(h, "group", 1), _f(call(w, "group", 1))]);
      { const tmp701 = iter([[mul(0.38, wide), _f(call(h, "group", 3))], [0.0, 0.0], [wide, 0.0]]);
        put(s.points, a, tmp701[0]);
        put(s.points, at(base, 0), tmp701[1]);
        put(s.points, at(base, 1), tmp701[2]);
      }
      put(s.points, call(h, "group", 2), [mul(0.38, wide), 0.0]);
      call(s.polygons, "append", [a, at(base, 0), at(base, 1)]);
      call(s, "seg", a, call(h, "group", 2));
      call(s.right_angles, "append", [a, call(h, "group", 2), at(base, 1)]);
      return call(M_, "_done", s, text);
    }
    function _two_sides_height(raw, text, abc) {
      let R_, M_, L, hit, a, h, b, c, x, y, z, s, left, right;
      [R_, M_] = iter(_mods());
      L = call(R_, "_lengths", call(R_, "_script", text));
      hit = re.search("\\b([A-Z])([A-Z])\\s+vuong\\s*goc\\s+(?:voi\\s+)?([A-Z])([A-Z])\\b|(?:duong|chieu)\\s*cao\\s+([A-Z])([A-Z])\\b", call(R_, "_script", text));
      if (!truthy(hit)) {
        return null;
      }
      [a, h] = iter([or(call(hit, "group", 1), () => call(hit, "group", 5)), or(call(hit, "group", 2), () => call(hit, "group", 6))]);
      if (((!has(abc, a)) || (has(abc, h)))) {
        return null;
      }
      [b, c] = iter(comp(abc, function (n, out) { if (!(!eq(n, a))) return; out.push(n); }));
      [x, y, z] = iter([call(L, "get", add(a, b)), call(L, "get", add(a, c)), call(L, "get", add(a, h))]);
      if (truthy(or(!truthy(x), () => or(!truthy(y), () => or(!truthy(z), () => or(call(L, "get", add(b, c)), () => or((num(z) >= num(x)), () => or((num(z) >= num(y)), () => re.search("\\btu\\b|vuong\\s*tai|\\bcan\\b", raw))))))))) {
        return null;
      }
      [s, left, right] = iter([_new(), math.sqrt(sub(mul(x, x), mul(z, z))), math.sqrt(sub(mul(y, y), mul(z, z)))]);
      { const tmp724 = iter([[left, z], [0.0, 0.0], [add(left, right), 0.0], [left, 0.0]]);
        put(s.points, a, tmp724[0]);
        put(s.points, b, tmp724[1]);
        put(s.points, c, tmp724[2]);
        put(s.points, h, tmp724[3]);
      }
      call(s.polygons, "append", [a, b, c]);
      call(s, "seg", a, h);
      call(s.right_angles, "append", [a, h, c]);
      return call(M_, "_done", s, text);
    }
    function _base_words(raw, abc) {
      let one, two, s, w, h, foot;
      if (truthy(re.search("\\b[A-Z]{2}\\s*=|vuong|\\bcan\\b|\\bdeu\\b", raw))) {
        return null;
      }
      one = re.search(add(add("\\bday\\s*(?:la|bang|dai|=)?\\s*", _NUMB), "\\s*(cm|dm|mm|m)?(?![a-z])"), raw);
      two = re.search(add(add("\\bcao\\s*(?:la|bang|=)?\\s*", _NUMB), "\\s*(cm|dm|mm|m)?(?![a-z])"), raw);
      if ((!truthy(one) || !truthy(two))) {
        return null;
      }
      [s, w, h] = iter([_new(), _f(call(one, "group", 1)), _f(call(two, "group", 1))]);
      { const tmp740 = iter([[mul(0.38, w), h], [0.0, 0.0], [w, 0.0]]);
        put(s.points, at(abc, 0), tmp740[0]);
        put(s.points, at(abc, 1), tmp740[1]);
        put(s.points, at(abc, 2), tmp740[2]);
      }
      foot = _open(s, "ch", mul(0.38, w), 0.0);
      call(s.polygons, "append", [at(abc, 0), at(abc, 1), at(abc, 2)]);
      call(s, "seg", at(abc, 0), foot, true);
      call(s.right_angles, "append", [at(abc, 0), foot, at(abc, 2)]);
      if (Array.isArray(s.lengths)) s.lengths.push(...iter([[at(abc, 1), at(abc, 2), call(add(add(call(one, "group", 1), " "), or(call(one, "group", 2), () => "")), "strip")], [at(abc, 0), foot, call(add(add(call(two, "group", 1), " "), or(call(two, "group", 2), () => "")), "strip")]]));
      else s.lengths = add(s.lengths, [[at(abc, 1), at(abc, 2), call(add(add(call(one, "group", 1), " "), or(call(one, "group", 2), () => "")), "strip")], [at(abc, 0), foot, call(add(add(call(two, "group", 1), " "), or(call(two, "group", 2), () => "")), "strip")]]);
      return call(s, "out");
    }
    function _slant_height(raw, text) {
      let m, h, a, b, c, d, w, s, wide, tall, lean;
      m = re.search("hinh\\s+binh\\s+hanh\\s+([A-Z])([A-Z])([A-Z])([A-Z])\\b", raw);
      h = re.search(add(add("(?:chieu|duong)\\s+cao\\s+([A-Z])([A-Z])\\s*=\\s*", _NUMB), "\\s*(cm|dm|mm|m)?"), raw);
      if ((!truthy(m) || !truthy(h) || (!eq(call(h, "group", 1), call(m, "group", 1))))) {
        return null;
      }
      [a, b, c, d] = iter([call(m, "group", 1), call(m, "group", 2), call(m, "group", 3), call(m, "group", 4)]);
      w = re.search(add(add(add(add(add(add(add(add(add(add(add(add(add(add("\\b(?:", a), b), "|"), b), a), "|"), c), d), "|"), d), c), ")\\s*=\\s*"), _NUMB), "\\s*(cm|dm|mm|m)?"), raw);
      if ((!truthy(w) || (iter(re.findall("\\b[A-Z]{2}\\s*=", raw)).length !== 2))) {
        return null;
      }
      [s, wide, tall] = iter([_new(), _f(call(w, "group", 1)), _f(call(h, "group", 3))]);
      lean = mul(0.35, wide);
      { const tmp761 = iter([[0.0, 0.0], [wide, 0.0], [sub(wide, lean), tall], [(-num(lean)), tall]]);
        put(s.points, a, tmp761[0]);
        put(s.points, b, tmp761[1]);
        put(s.points, c, tmp761[2]);
        put(s.points, d, tmp761[3]);
      }
      put(s.points, call(h, "group", 2), [0.0, tall]);
      call(s.polygons, "append", [a, b, c, d]);
      if (Array.isArray(s.parallel)) s.parallel.push(...iter([[[a, b], [d, c]], [[a, d], [b, c]]]));
      else s.parallel = add(s.parallel, [[[a, b], [d, c]], [[a, d], [b, c]]]);
      call(s, "seg", a, call(h, "group", 2));
      call(s.right_angles, "append", [a, call(h, "group", 2), c]);
      if (Array.isArray(s.lengths)) s.lengths.push(...iter([[d, c, add(add(call(w, "group", 1), " "), or(call(w, "group", 2), () => ""))], [a, call(h, "group", 2), add(add(call(h, "group", 3), " "), or(call(h, "group", 4), () => ""))]]));
      else s.lengths = add(s.lengths, [[d, c, add(add(call(w, "group", 1), " "), or(call(w, "group", 2), () => ""))], [a, call(h, "group", 2), add(add(call(h, "group", 3), " "), or(call(h, "group", 4), () => ""))]]);
      return call(s, "out");
    }
    function _pole(raw, text) {
      let m, foot, top, s, tall, wide, unit;
      m = re.search(add(add(add("\\bcot\\s+(?:den|co|dien)\\s+([A-Z])([A-Z])\\s+cao\\s+", _NUMB), "\\s*(m|cm|dm)?\\s+co\\s+bong\\s+([A-Z])([A-Z])\\s+(?:[a-z ]*?)dai\\s+"), _NUMB), raw);
      if ((!truthy(m) || (!has([call(m, "group", 1), call(m, "group", 2)], call(m, "group", 5))))) {
        return null;
      }
      [foot, top] = iter([call(m, "group", 5), ((eq(call(m, "group", 5), call(m, "group", 1))) ? call(m, "group", 2) : call(m, "group", 1))]);
      [s, tall, wide, unit] = iter([_new(), _f(call(m, "group", 3)), _f(call(m, "group", 7)), add(" ", or(call(m, "group", 4), () => "m"))]);
      { const tmp778 = iter([[0.0, 0.0], [0.0, tall], [wide, 0.0]]);
        put(s.points, foot, tmp778[0]);
        put(s.points, top, tmp778[1]);
        put(s.points, call(m, "group", 6), tmp778[2]);
      }
      _open(s, "g1", mul((-0.3), wide), 0.0);
      _open(s, "g2", mul(1.3, wide), 0.0);
      call(s, "seg", "g1", "g2");
      call(s, "seg", foot, top);
      call(s.segments, "append", [top, call(m, "group", 6), "d"]);
      call(s.right_angles, "append", [top, foot, call(m, "group", 6)]);
      if (Array.isArray(s.lengths)) s.lengths.push(...iter([[foot, top, add(call(m, "group", 3), unit)], [foot, call(m, "group", 6), add(call(m, "group", 7), unit)]]));
      else s.lengths = add(s.lengths, [[foot, top, add(call(m, "group", 3), unit)], [foot, call(m, "group", 6), add(call(m, "group", 7), unit)]]);
      return call(s, "out");
    }
    function _cone_in_cylinder(raw, text) {
      let R_, _M, size, scene, s;
      if ((!truthy(re.search("hinh\\s+tru", raw)) || !truthy(re.search("hinh\\s+non", raw)) || !truthy(re.search("dinh\\s+(?:cua\\s+hinh\\s+non\\s+)?(?:la\\s+)?tam\\s+(?:cua\\s+)?day", raw)))) {
        return null;
      }
      [R_, _M] = iter(_mods());
      size = re.sub("hinh\\s+non[^.;]*", " ", raw);
      scene = call(R_, "_build", (truthy(re.search("\\d", size)) ? size : "ve hinh tru"));
      if ((!truthy(scene) || (!has(at(scene, "points"), "O'")) || (!has(at(scene, "points"), "l1a")))) {
        return null;
      }
      s = _wrap(scene);
      if (Array.isArray(s.segments)) s.segments.push(...iter([["O'", "l1a"], ["O'", "A"]]));
      else s.segments = add(s.segments, [["O'", "l1a"], ["O'", "A"]]);
      return _unwrap(scene, s);
    }
    function _ball_around(raw, text) {
      let R_, _M, m, scene, s, spots, x, y, r, top, low, k, a, out_;
      if ((!truthy(re.search("mat\\s+cau\\s+ngoai\\s+tiep", raw)) || !truthy(re.search("lap\\s+phuong|hop\\s+chu\\s+nhat", raw)))) {
        return null;
      }
      [R_, _M] = iter(_mods());
      m = re.search("([A-Z]{4})\\.\\s?([A-Z]'?[A-Z]'?[A-Z]'?[A-Z]'?)", raw);
      if (!truthy(m)) {
        return null;
      }
      scene = call(R_, "_build", (truthy(re.search("lap\\s+phuong", raw)) ? mod("ve hinh lap phuong %s.%s", [call(m, "group", 1), call(m, "group", 2)]) : mod("ve hinh hop chu nhat %s.%s", [call(m, "group", 1), call(m, "group", 2)])));
      if ((!truthy(scene) || (iter(at(scene, "points")).length !== 8))) {
        return null;
      }
      s = _wrap(scene);
      spots = comp(s.points, function (n, out) { out.push(at(s.points, n)); });
      [x, y] = iter([div(iter(comp(spots, function (p, out) { out.push(at(p, 0)); })).reduce((s, v) => s + num(v), 0), 8.0), div(iter(comp(spots, function (p, out) { out.push(at(p, 1)); })).reduce((s, v) => s + num(v), 0), 8.0)]);
      r = pick(comp(spots, function (p, out) { out.push(math.hypot(sub(at(p, 0), x), sub(at(p, 1), y))); }), null, 1, undefined);
      put(s.points, "O", [x, y]);
      call(s.circles, "append", new Map([["center", "O"], ["r", r]]));
      [top, low] = iter([[], []]);
      for (const it822 of iter(range(25)).slice()) {
        k = it822;
        a = div(mul(math.pi, k), 24.0);
        call(top, "append", [add(x, mul(r, math.cos(a))), add(y, mul(mul(0.28, r), math.sin(a)))]);
        call(low, "append", [sub(x, mul(r, math.cos(a))), sub(y, mul(mul(0.28, r), math.sin(a)))]);
      }
      out_ = _unwrap(scene, s);
      { const tmp827 = iter([[low], [top]]);
        put(out_, "curves", tmp827[0]);
        put(out_, "dcurves", tmp827[1]);
      }
      return out_;
    }
    function _homothety(raw, text) {
      let m, h, k, s, o, tri, c, new_, n, p, far;
      m = re.search("tam\\s+giac\\s+([A-Z])([A-Z])([A-Z])\\b", raw);
      h = re.search("vi\\s+tu\\s+tam\\s+([A-Z])\\s*,?\\s*(?:va\\s+)?ti\\s+so\\s+(?:k\\s*=\\s*)?(-?\\d+(?:[.,]\\d+)?)(?:\\s*/\\s*(\\d+))?", raw);
      if ((!truthy(m) || !truthy(h))) {
        return null;
      }
      k = div(_f(call(h, "group", 2)), (truthy(call(h, "group", 3)) ? _f(call(h, "group", 3)) : 1.0));
      if (((k === 0) || (num(Math.abs(num(k))) > num(6)))) {
        return null;
      }
      [s, o, tri] = iter([_new(), call(h, "group", 1), [call(m, "group", 1), call(m, "group", 2), call(m, "group", 3)]]);
      if ((has(tri, o))) {
        { const tmp841 = iter([[0.0, 0.0], [3.0, 0.3], [1.2, 2.4]]);
          put(s.points, at(tri, 0), tmp841[0]);
          put(s.points, at(tri, 1), tmp841[1]);
          put(s.points, at(tri, 2), tmp841[2]);
        }
        c = at(s.points, o);
      } else {
        put(s.points, o, [0.0, 0.0]);
        { const tmp845 = iter([[2.0, 2.2], [1.6, 0.3], [3.6, 0.8]]);
          put(s.points, at(tri, 0), tmp845[0]);
          put(s.points, at(tri, 1), tmp845[1]);
          put(s.points, at(tri, 2), tmp845[2]);
        }
        c = [0.0, 0.0];
      }
      new_ = [];
      for (const it848 of iter(tri).slice()) {
        n = it848;
        p = at(s.points, n);
        if ((eq(n, o))) {
          call(new_, "append", n);
          continue;
        }
        put(s.points, add(n, "'"), [add(at(c, 0), mul(k, sub(at(p, 0), at(c, 0)))), add(at(c, 1), mul(k, sub(at(p, 1), at(c, 1))))]);
        call(new_, "append", add(n, "'"));
        far = (((num(Math.abs(num(k))) > num(1)) || (num(k) < num(0))) ? add(n, "'") : n);
        call(s.segments, "append", [o, far, "d"]);
        if ((num(k) < num(0))) {
          call(s.segments, "append", [o, n, "d"]);
        }
      }
      if (Array.isArray(s.polygons)) s.polygons.push(...iter([tri, new_]));
      else s.polygons = add(s.polygons, [tri, new_]);
      return call(s, "out");
    }
    function _moved_circle(raw, text) {
      let m, v, s, o, r, a, b, dx, dy;
      m = re.search(add("\\(\\s*([A-Z])\\s*;\\s*", _NUMB), raw);
      v = re.search("tinh\\s+tien\\s+(?:theo\\s+)?(?:vec\\s*to\\s+)?([A-Z])([A-Z])\\b", raw);
      if ((!truthy(m) || !truthy(v) || !truthy(re.search("anh\\s+cua\\s+duong\\s+tron", raw)))) {
        return null;
      }
      [s, o, r] = iter([_new(), call(m, "group", 1), _f(call(m, "group", 2))]);
      [a, b] = iter([call(v, "group", 1), call(v, "group", 2)]);
      [dx, dy] = iter([mul(1.7, r), mul(0.7, r)]);
      { const tmp872 = iter([[0.0, 0.0], [dx, dy]]);
        put(s.points, o, tmp872[0]);
        put(s.points, add(o, "'"), tmp872[1]);
      }
      { const tmp873 = iter([[mul(0.2, r), mul(1.7, r)], [add(mul(0.2, r), dx), add(mul(1.7, r), dy)]]);
        put(s.points, a, tmp873[0]);
        put(s.points, b, tmp873[1]);
      }
      if (Array.isArray(s.circles)) s.circles.push(...iter([new Map([["center", o], ["r", r]]), new Map([["center", add(o, "'")], ["r", r]])]));
      else s.circles = add(s.circles, [new Map([["center", o], ["r", r]]), new Map([["center", add(o, "'")], ["r", r]])]);
      if (Array.isArray(s.arrows)) s.arrows.push(...iter([[a, b], [o, add(o, "'")]]));
      else s.arrows = add(s.arrows, [[a, b], [o, add(o, "'")]]);
      return call(s, "out");
    }
    function _space(raw, text) {
      let _R, M_, got, s, top, key_, spot, word, i, n, x, y, z, chain, foot, px, py_, p, q, m, out_;
      if (truthy(or(!truthy(re.search("o\\s*xyz", call(raw, "lower"))), () => re.search("mat\\s+(?:phang|cau)\\s*\\(|phuong\\s+trinh|vec\\s*to|duong\\s+thang|aligned|hinh\\s+chieu", raw)))) {
        return null;
      }
      [_R, M_] = iter(_mods());
      got = re.findall("\\b([A-NP-Z])\\s*(?:=\\s*)?\\(\\s*(-?\\d+(?:[.,]\\d+)?)\\s*[;,]\\s*(-?\\d+(?:[.,]\\d+)?)\\s*[;,]\\s*(-?\\d+(?:[.,]\\d+)?)\\s*\\)", raw);
      if ((!truthy(got) || (num(iter(got).length) > num(5)))) {
        return null;
      }
      s = _new();
      function flat(x, y, z) {
        return [sub(y, mul(0.5, x)), sub(z, mul(0.45, x))];
      }
      top = comp([1, 2, 3], function (k, out) { out.push(add(pick(add([1.0], comp(got, function (g, out) { out.push(Math.abs(num(_f(at(g, k))))); })), null, 1, undefined), 1.0)); });
      put(s.points, "O", [0.0, 0.0]);
      for (const it893 of iter([["ax", flat(at(top, 0), 0.0, 0.0), "x"], ["ay", flat(0.0, at(top, 1), 0.0), "y"], ["az", flat(0.0, 0.0, at(top, 2)), "z"]]).slice()) {
        [key_, spot, word] = iter(it893);
        _open(s, key_, at(spot, 0), at(spot, 1));
        call(s.arrows, "append", ["O", key_]);
        call(s.texts, "append", new Map([["x", at(spot, 0)], ["y", at(spot, 1)], ["t", word], ["dx", 10.0], ["dy", 4.0]]));
      }
      for (const it897 of iter(iter(got).map((v, i) => [i, v])).slice()) {
        [i, [n, x, y, z]] = iter(it897);
        [x, y, z] = iter([_f(x), _f(y), _f(z)]);
        if ((has(s.points, n))) {
          return null;
        }
        put(s.points, n, flat(x, y, z));
        call(s.texts, "append", new Map([["x", at(at(s.points, n), 0)], ["y", at(at(s.points, n), 1)], ["t", call(mod("(%s; %s; %s)", [call(M_, "fmt", x), call(M_, "fmt", y), call(M_, "fmt", z)]), "replace", ".", ",")], ["dx", 34.0], ["dy", (-10.0)]]));
        if (((x === 0) && (y === 0))) {
          continue;
        }
        chain = (((z === 0) || (x === 0) || (y === 0)) ? [["O", "O"]] : []);
        foot = _open(s, mod("f%d", i), at(flat(x, y, 0.0), 0), at(flat(x, y, 0.0), 1));
        px = _open(s, mod("u%d", i), at(flat(x, 0.0, 0.0), 0), at(flat(x, 0.0, 0.0), 1));
        py_ = _open(s, mod("v%d", i), at(flat(0.0, y, 0.0), 0), at(flat(0.0, y, 0.0), 1));
        if (Array.isArray(chain)) chain.push(...iter([[px, foot], [py_, foot], [foot, n]]));
        else chain = add(chain, [[px, foot], [py_, foot], [foot, n]]);
        for (const it910 of iter(chain).slice()) {
          [p, q] = iter(it910);
          if (((!eq(p, q)) && (num(math.hypot(sub(at(at(s.points, p), 0), at(at(s.points, q), 0)), sub(at(at(s.points, p), 1), at(at(s.points, q), 1)))) > num(1e-09)))) {
            call(s.segments, "append", [p, q, "d"]);
          }
        }
      }
      m = re.search("tam\\s+giac\\s+([A-Z])([A-Z])([A-Z])\\b", raw);
      if (truthy(and(m, () => iter(comp([1, 2, 3], function (k, out) { out.push((has(s.points, call(m, "group", k)))); })).every(truthy)))) {
        call(s.polygons, "append", [call(m, "group", 1), call(m, "group", 2), call(m, "group", 3)]);
      }
      out_ = call(s, "out");
      put(out_, "solid", true);
      return out_;
    }
    function fresh(prompt) {
      let _R, M_, raw, make, got;
      [_R, M_] = iter(_mods());
      raw = call(M_, "plain", lower_caps(prompt));
      for (const it924 of iter([_space, _polyline, _in_line, _named_angle, _pair_angles, _opposite_rays, _angle_row, _symmetry, _all_pairs, _line_through, _in_out_circle, _ladder, _pole, _tri_height, _slant_height, _cone_in_cylinder, _ball_around, _homothety, _moved_circle, _shape_row]).slice()) {
        make = it924;
        try {
          got = make(raw, prompt);
        } catch (err) {
          if (!(err instanceof Error)) throw err;
          got = null;
        }
        if (truthy(and(got, () => !truthy(missing(prompt, got))))) {
          return got;
        }
      }
      return null;
    }
    function first(prompt) {
      let _R, M_, raw, figure_group, figure_ring, group, ring, tri, abc, jobs, make, got;
      [_R, M_] = iter(_mods());
      raw = call(M_, "plain", prompt);
      figure_group = V;
      figure_ring = H;
      group = call(figure_group, "first", raw, prompt);
      if (truthy(and(group, () => !truthy(missing(prompt, group))))) {
        return group;
      }
      ring = (truthy(re.search("tron\\b", raw)) ? call(figure_ring, "first", raw, prompt) : null);
      if (truthy(and(ring, () => !truthy(missing(prompt, ring))))) {
        return ring;
      }
      tri = re.search("tam\\s+giac\\s+(?:[a-z]+\\s+)*([A-Z]{3})\\b", raw);
      abc = (truthy(and(tri, () => (iter(new PySet(call(tri, "group", 1))).length === 3))) ? call(tri, "group", 1) : (truthy(and(re.search("tam\\s+giac", raw), () => !truthy(re.search("\\b[A-Z]{2,}\\b", raw)))) ? "ABC" : ""));
      jobs = (truthy(abc) ? [function () { return _two_sides_height(raw, prompt, abc); }, function () { return _base_words(raw, abc); }] : []);
      for (const it949 of iter(jobs).slice()) {
        make = it949;
        try {
          got = make();
        } catch (err) {
          if (!(err instanceof Error)) throw err;
          got = null;
        }
        if (truthy(and(got, () => !truthy(missing(prompt, got))))) {
          return got;
        }
      }
      return null;
    }
    function _polish(prompt, scene) {
      let _R, M_, raw, s, ring, c, e, four, k, out_, said;
      [_R, M_] = iter(_mods());
      raw = call(M_, "plain", lower_caps(prompt));
      s = _wrap(scene);
      ring = re.search("(?<!nua )duong\\s+tron\\s+(?:tam\\s+([A-Z])\\s*,?\\s*)?duong\\s+kinh\\s+([A-Z])([A-Z])\\b", raw);
      if (truthy(and(ring, () => and(!truthy(s.circles), () => and(!truthy(call(scene, "get", "solid")), () => and(call(ring, "group", 1), () => and((has(s.points, call(ring, "group", 1))), () => (has(s.points, call(ring, "group", 2)))))))))) {
        [c, e] = iter([at(s.points, call(ring, "group", 1)), at(s.points, call(ring, "group", 2))]);
        call(s.circles, "append", new Map([["center", call(ring, "group", 1)], ["r", math.hypot(sub(at(c, 0), at(e, 0)), sub(at(c, 1), at(e, 1)))]]));
      }
      for (const it968 of iter(re.findall("\\b([A-Z]{4})\\s+la\\s+hinh\\b", raw)).slice()) {
        four = it968;
        if ((iter(comp(four, function (n, out) { out.push((has(s.points, n))); })).every(truthy) && !(iter(comp(s.polygons, function (p, out) { out.push((eq(sorted(p, null), sorted(four, null)))); })).some(truthy)))) {
          for (const it970 of iter(range(4)).slice()) {
            k = it970;
            if (!truthy(call(_R, "_on_edge", s, at(four, k), at(four, mod(add(k, 1), 4))))) {
              call(s, "seg", at(four, k), at(four, mod(add(k, 1), 4)));
            }
          }
        }
      }
      out_ = _unwrap(scene, s);
      if (truthy(call(out_, "get", "lengths"))) {
        said = re.findall("\\d+(?:[.,]\\d+)?", raw);
        put(out_, "lengths", comp(at(out_, "lengths"), function (x, out) { if (!(has(said, re.sub("[^\\d.,].*$", "", at(x, 2))))) return; out.push(x); }));
      }
      return out_;
    }
    function _with_diagonals(scene, q) {
      let out_, have;
      out_ = new Map((scene) instanceof Map ? (scene).entries() : (scene));
      have = comp(at(scene, "segments"), function (x, out) { out.push(sorted([at(x, 0), at(x, 1)], null)); });
      put(out_, "segments", add(iter(at(scene, "segments")).slice(), comp([0, 1], function (k, out) { if (!(!has(have, sorted([at(q, k), at(q, add(k, 2))], null)))) return; out.push([at(q, k), at(q, add(k, 2))]); })));
      return out_;
    }
    function _base_and_height(scene, raw, size) {
      let R_, _M, q, P, ab, cd, big, small, want, lon, be, both, x, y, unit, tall, foot, t;
      [R_, _M] = iter(_mods());
      [q, P] = iter([at(at(scene, "polygons"), 0), at(scene, "points")]);
      [ab, cd] = iter([call(R_, "_dist", at(P, at(q, 0)), at(P, at(q, 1))), call(R_, "_dist", at(P, at(q, 2)), at(P, at(q, 3)))]);
      [big, small] = iter(((num(ab) >= num(cd)) ? [[at(q, 0), at(q, 1)], [at(q, 3), at(q, 2)]] : [[at(q, 3), at(q, 2)], [at(q, 0), at(q, 1)]]));
      want = [];
      if (truthy(re.search("hinh\\s+thang", raw))) {
        [lon, be] = iter([size("day\\s+lon"), size("day\\s+be|day\\s+nho")]);
        both = re.search(add(add(add(add("\\bday\\s*(?:lan\\s*luot\\s+)?(?:la|bang|dai)?\\s*", _NUMB), "\\s*(cm|dm|mm|m)?\\s*(?:va|,)\\s*"), _NUMB), "\\s*(cm|dm|mm|m)?(?![a-z])"), raw);
        if (truthy(and(both, () => and(!truthy(lon), () => !truthy(be))))) {
          [x, y] = iter([call(both, "group", 1), call(both, "group", 3)]);
          unit = or(call(both, "group", 4), () => or(call(both, "group", 2), () => ""));
          [lon, be] = iter([call(add(add(((num(_f(x)) >= num(_f(y))) ? x : y), " "), unit), "strip"), call(add(add(((num(_f(x)) >= num(_f(y))) ? y : x), " "), unit), "strip")]);
        }
        if (Array.isArray(want)) want.push(...iter([_edge(scene, at(big, 0), at(big, 1), lon), _edge(scene, at(small, 0), at(small, 1), be)]));
        else want = add(want, [_edge(scene, at(big, 0), at(big, 1), lon), _edge(scene, at(small, 0), at(small, 1), be)]);
      } else {
        call(want, "append", _edge(scene, at(q, 0), at(q, 1), size("canh\\s+day|day")));
      }
      tall = size("chieu\\s+cao|duong\\s+cao|cao");
      if (truthy(and(tall, () => and((!has(P, "ch")), () => !truthy(re.search("\\b(?:duong|chieu)\\s*cao\\s+[A-Z]{2}\\b", raw)))))) {
        [foot, t] = iter(call(R_, "_foot", at(P, at(small, 0)), at(P, at(big, 0)), at(P, at(big, 1))));
        if ((num(call(R_, "_dist", foot, at(P, at(big, 0)))) < num(1e-06))) {
          call(want, "append", _edge(scene, at(small, 0), at(big, 0), tall));
        } else {
          if ((num(0) < num(t) && num(t) < num(1))) {
            scene = new Map((scene) instanceof Map ? (scene).entries() : (scene));
            P = new Map(comp(P, function (n, out) { out.push([n, at(P, n)]); }));
            put(P, "ch", foot);
            { const tmp1013 = iter([P, add(iter(or(call(scene, "get", "hidden"), () => [])).slice(), ["ch"])]);
              put(scene, "points", tmp1013[0]);
              put(scene, "hidden", tmp1013[1]);
            }
            put(scene, "segments", add(iter(at(scene, "segments")).slice(), [[at(small, 0), "ch", "d"]]));
            put(scene, "right_angles", add(iter(at(scene, "right_angles")).slice(), [[at(small, 0), "ch", at(big, 1)]]));
            call(want, "append", _edge(scene, at(small, 0), "ch", tall));
          }
        }
      }
      return [scene, want];
    }
    function _edge(scene, a, b, text) {
      return (((has(at(scene, "points"), a)) && (has(at(scene, "points"), b))) ? new Map([["a", a], ["b", b], ["t", text]]) : null);
    }
    function _sizes(prompt, scene) {
      let R_, M_, raw, P, had, want, a, b, v, unit, flat, floor, m, base, side, q, flat_first, long_, short, both, one, two, first, some, more, w, out_;
      [R_, M_] = iter(_mods());
      if (truthy(or(!truthy(scene), () => call(scene, "get", "axes")))) {
        return scene;
      }
      raw = call(M_, "plain", lower_caps(prompt));
      [P, had] = iter([at(scene, "points"), iter(or(call(scene, "get", "lengths"), () => [])).slice()]);
      want = [];
      function size(words) {
        let m;
        m = re.search(add(add(add(add("(?<!hon )(?<!hon chieu )(?<!kem )(?<!kem chieu )\\b(?:", words), ")\\s*(?:la|bang|=|dai)?\\s*"), _NUMB), "\\s*(cm|dm|mm|m)?(?![a-z])"), raw);
        return (truthy(m) ? call(add(add(call(m, "group", 1), " "), or(call(m, "group", 2), () => "")), "strip") : "");
      }
      for (const it1036 of iter(re.findall(add(add("\\bdoan\\s+thang\\s+([A-Z])([A-Z])\\s+(?:co\\s+do\\s+)?dai\\s+(?:la\\s+|bang\\s+)?", _NUMB), "\\s*(cm|dm|mm|m)?(?![a-z])"), raw)).slice()) {
        [a, b, v, unit] = iter(it1036);
        call(want, "append", _edge(scene, a, b, call(add(add(v, " "), unit), "strip")));
      }
      if (truthy(re.search("hinh\\s+non\\s+cut", raw))) {
        if (Array.isArray(want)) want.push(...iter([_edge(scene, "O", "A", size("day\\s+lon")), _edge(scene, "O'", "B", size("day\\s+nho|day\\s+be"))]));
        else want = add(want, [_edge(scene, "O", "A", size("day\\s+lon")), _edge(scene, "O'", "B", size("day\\s+nho|day\\s+be"))]);
      } else {
        if (truthy(re.search("hinh\\s+non", raw))) {
          call(want, "append", _edge(scene, "S", "A", size("duong\\s+sinh")));
        } else {
          if (truthy(and(re.search("hinh\\s+hop\\s+chu\\s+nhat|lap\\s+phuong", raw), () => (iter(P).length === 8)))) {
            flat = comp(P, function (n, out) { if (!(!has(n, "'"))) return; out.push(n); });
            if (truthy(and((iter(flat).length === 4), () => re.search("lap\\s+phuong", raw)))) {
              call(want, "append", _edge(scene, at(flat, 1), at(flat, 2), size("canh")));
            } else {
              if ((iter(flat).length === 4)) {
                call(want, "append", _edge(scene, at(flat, 2), add(at(flat, 2), "'"), size("chieu\\s+cao|cao")));
                floor = size("hinh\\s+vuong\\s+canh|canh\\s+day");
                call(want, "append", _edge(scene, at(flat, 1), at(flat, 2), or(size("chieu\\s+dai|dai"), () => floor)));
                call(want, "append", _edge(scene, at(flat, 2), at(flat, 3), or(size("chieu\\s+rong|rong"), () => floor)));
              }
            }
          } else {
            if (truthy(and(re.search("chop\\s+(?:tu\\s+giac|tam\\s+giac)\\s+deu", raw), () => call(scene, "get", "solid")))) {
              m = re.search("\\b([A-Z])\\.\\s?([A-Z]{3,4})\\b", raw);
              if (truthy(m)) {
                base = call(m, "group", 2);
                call(want, "append", _edge(scene, at(base, 1), at(base, 2), size("canh\\s+day")));
                call(want, "append", _edge(scene, call(m, "group", 1), at(base, 2), size("canh\\s+ben")));
                side = size("trung\\s+doan");
                if (truthy(and(side, () => and(iter(comp(slice(base, 1, 3), function (n, out) { out.push((has(P, n))); })).every(truthy), () => and((has(P, call(m, "group", 1))), () => (!has(P, "td"))))))) {
                  scene = new Map((scene) instanceof Map ? (scene).entries() : (scene));
                  P = new Map(comp(P, function (n, out) { out.push([n, at(P, n)]); }));
                  put(P, "td", call(R_, "_mid", at(P, at(base, 1)), at(P, at(base, 2))));
                  { const tmp1062 = iter([P, add(iter(or(call(scene, "get", "hidden"), () => [])).slice(), ["td"])]);
                    put(scene, "points", tmp1062[0]);
                    put(scene, "hidden", tmp1062[1]);
                  }
                  put(scene, "segments", add(iter(at(scene, "segments")).slice(), [[call(m, "group", 1), "td"]]));
                  call(want, "append", _edge(scene, call(m, "group", 1), "td", side));
                }
              }
            } else {
              if (truthy(and(re.search("hinh\\s+chu\\s+nhat", raw), () => and((iter(at(scene, "polygons")).length === 1), () => and((iter(at(at(scene, "polygons"), 0)).length === 4), () => !truthy(had)))))) {
                q = at(at(scene, "polygons"), 0);
                flat_first = (num(call(R_, "_dist", at(P, at(q, 0)), at(P, at(q, 1)))) >= num(call(R_, "_dist", at(P, at(q, 1)), at(P, at(q, 2)))));
                [long_, short] = iter([size("chieu\\s+dai|dai"), size("chieu\\s+rong|rong")]);
                if (truthy(and(short, () => and(!truthy(long_), () => re.search("dien\\s*tich|chu\\s*vi", raw))))) {
                  flat_first = true;
                }
                if ((!truthy(re.search("hinh\\s+vuong", raw)) || (num(Math.abs(num(sub(call(R_, "_dist", at(P, at(q, 0)), at(P, at(q, 1))), call(R_, "_dist", at(P, at(q, 1)), at(P, at(q, 2))))))) > num(1e-06)))) {
                  if (Array.isArray(want)) want.push(...iter([_edge(scene, at(q, 0), at(q, 1), (truthy(flat_first) ? long_ : short)), _edge(scene, at(q, 1), at(q, 2), (truthy(flat_first) ? short : long_))]));
                  else want = add(want, [_edge(scene, at(q, 0), at(q, 1), (truthy(flat_first) ? long_ : short)), _edge(scene, at(q, 1), at(q, 2), (truthy(flat_first) ? short : long_))]);
                }
              } else {
                if (truthy(and(re.search("hinh\\s+(?:vuong|thoi)\\b|tam\\s+giac\\s+deu", raw), () => and((iter(at(scene, "polygons")).length === 1), () => !truthy(call(scene, "get", "solid")))))) {
                  q = at(at(scene, "polygons"), 0);
                  call(want, "append", _edge(scene, at(q, 0), at(q, 1), size("canh")));
                  both = re.search(add(add(add(add("duong\\s*cheo\\s*(?:(?:dai|la|bang|lan\\s*luot|=)\\s*)*", _NUMB), "\\s*(cm|dm|mm|m)?\\s*(?:va|voi|,|;)\\s*"), _NUMB), "\\s*(cm|dm|mm|m)?(?![a-z])"), raw);
                  if (truthy(and(both, () => and((iter(q).length === 4), () => (!has(P, "td")))))) {
                    [one, two] = iter([call(add(add(call(both, "group", 1), " "), or(call(both, "group", 2), () => or(call(both, "group", 4), () => ""))), "strip"), call(add(add(call(both, "group", 3), " "), or(call(both, "group", 4), () => "")), "strip")]);
                    first = (num(_f(call(both, "group", 1))) >= num(_f(call(both, "group", 3))));
                    scene = _with_diagonals(scene, q);
                    if (Array.isArray(want)) want.push(...iter([_edge(scene, at(q, 0), at(q, 2), (truthy(first) ? one : two)), _edge(scene, at(q, 1), at(q, 3), (truthy(first) ? two : one))]));
                    else want = add(want, [_edge(scene, at(q, 0), at(q, 2), (truthy(first) ? one : two)), _edge(scene, at(q, 1), at(q, 3), (truthy(first) ? two : one))]);
                  }
                } else {
                  if (truthy(and(re.search("hinh\\s+(?:thang|binh\\s+hanh)\\b", raw), () => and((iter(at(scene, "polygons")).length === 1), () => and((iter(at(at(scene, "polygons"), 0)).length === 4), () => !truthy(call(scene, "get", "solid"))))))) {
                    [scene, some] = iter(_base_and_height(scene, raw, size));
                    P = at(scene, "points");
                    if (Array.isArray(want)) want.push(...iter(some));
                    else want = add(want, some);
                  }
                }
              }
            }
          }
        }
      }
      more = [];
      for (const it1087 of iter(want).slice()) {
        w = it1087;
        if (truthy(and(w, () => and(at(w, "t"), () => and(!(iter(comp(had, function (x, out) { out.push((eq(sorted([at(x, 0), at(x, 1)], null), sorted([at(w, "a"), at(w, "b")], null)))); })).some(truthy)), () => (num(iter(comp(had, function (x, out) { if (!(eq(at(call(at(x, 2), "split", " "), 0), at(call(at(w, "t"), "split", " "), 0)))) return; out.push(x); })).length) < num(iter(re.findall(add(add("(?<![\\d.,])", call(at(call(at(w, "t"), "split", " "), 0), "replace", ".", "[.]")), "(?![\\d.,]*\\d)"), raw)).length))))))) {
          call(more, "append", [at(w, "a"), at(w, "b"), at(w, "t")]);
        }
      }
      if (!truthy(more)) {
        return scene;
      }
      out_ = new Map((scene) instanceof Map ? (scene).entries() : (scene));
      put(out_, "lengths", add(had, more));
      return out_;
    }
    function finish(prompt, scene) {
      return _sizes(prompt, _finish(prompt, scene));
    }
    function _finish(prompt, scene) {
      let R_, _M, got, text, other, tries, base, words, more;
      [R_, _M] = iter(_mods());
      if (truthy(and(scene, () => !truthy(missing(prompt, scene))))) {
        return scene;
      }
      got = fresh(prompt);
      if (truthy(got)) {
        return got;
      }
      text = lower_caps(prompt);
      other = rewrites(prompt);
      tries = add([[scene, text]], (truthy(other) ? [[call(R_, "_build", other), other]] : []));
      for (const it1113 of iter(tries).slice()) {
        [base, words] = iter(it1113);
        if (!truthy(base)) {
          continue;
        }
        if (!truthy(missing(text, base))) {
          return _polish(prompt, base);
        }
        try {
          more = extend(base, words);
        } catch (err) {
          if (!(err instanceof Error)) throw err;
          continue;
        }
        if (!truthy(missing(text, more))) {
          return _polish(prompt, more);
        }
      }
      return scene;
    }
    exports._PAIRS = _PAIRS;
    exports._NAMES = _NAMES;
    exports._ONE = _ONE;
    exports._NUMB = _NUMB;
    exports._NOT_NAME = _NOT_NAME;
    exports._COMMON = _COMMON;
    exports._mods = _mods;
    exports._clear = _clear;
    exports.plain_of = plain_of;
    exports._f = _f;
    exports._split = _split;
    exports.lower_caps = lower_caps;
    exports.say_lengths = say_lengths;
    exports.names_in = names_in;
    exports.missing = missing;
    exports._each = _each;
    exports._quad_heights = _quad_heights;
    exports._cut_pairs = _cut_pairs;
    exports._circle_lines = _circle_lines;
    exports._parallel_cut = _parallel_cut;
    exports.rewrites = rewrites;
    exports._square_inside = _square_inside;
    exports._thales_circle = _thales_circle;
    exports._wrap = _wrap;
    exports._unwrap = _unwrap;
    exports._arc_middle = _arc_middle;
    exports._second_hit = _second_hit;
    exports._ring_steps = _ring_steps;
    exports._cut_steps = _cut_steps;
    exports._two_on_side = _two_on_side;
    exports._diameters = _diameters;
    exports._on_tangent = _on_tangent;
    exports._tangent_rays = _tangent_rays;
    exports._solid_foot = _solid_foot;
    exports.extend = extend;
    exports._new = _new;
    exports._open = _open;
    exports._polyline = _polyline;
    exports._in_line = _in_line;
    exports._named_angle = _named_angle;
    exports._angle_row = _angle_row;
    exports._shape_row = _shape_row;
    exports._in_out_circle = _in_out_circle;
    exports._line_through = _line_through;
    exports._opposite_rays = _opposite_rays;
    exports._pair_angles = _pair_angles;
    exports._symmetry = _symmetry;
    exports._all_pairs = _all_pairs;
    exports._ladder = _ladder;
    exports._tri_height = _tri_height;
    exports._two_sides_height = _two_sides_height;
    exports._base_words = _base_words;
    exports._slant_height = _slant_height;
    exports._pole = _pole;
    exports._cone_in_cylinder = _cone_in_cylinder;
    exports._ball_around = _ball_around;
    exports._homothety = _homothety;
    exports._moved_circle = _moved_circle;
    exports._space = _space;
    exports.fresh = fresh;
    exports.first = first;
    exports._polish = _polish;
    exports._with_diagonals = _with_diagonals;
    exports._base_and_height = _base_and_height;
    exports._edge = _edge;
    exports._sizes = _sizes;
    exports.finish = finish;
    exports._finish = _finish;
  })(B);

  /* ================ services/figure_words.py ================ */
  (function (exports) {
    let _L, _N, _END, _U, _SIZE, _WORDS, _ANY, _SKIP, _PART, _G, _DEG;
    _L = "A-Za-z\\u00c0-\\u1ef9";
    _N = "\\d+(?:[.,]\\d+)?";
    _END = add(add("(?![", _L), "0-9\\u00b2\\u00b3^/])");
    _U = add("(km|cm|dm|mm|m)", _END);
    _SIZE = new Map([["km", 1000000.0], ["m", 1000.0], ["dm", 100.0], ["cm", 10.0], ["mm", 1.0]]);
    _WORDS = new Map([["m\u1ed9t", 1], ["m\u1ed1t", 1], ["hai", 2], ["ba", 3], ["b\u1ed1n", 4], ["t\u01b0", 4], ["n\u0103m", 5], ["l\u0103m", 5], ["s\u00e1u", 6], ["b\u1ea3y", 7], ["b\u1ea9y", 7], ["t\u00e1m", 8], ["ch\u00edn", 9], ["mot", 1], ["bon", 4], ["nam", 5], ["lam", 5], ["sau", 6], ["bay", 7], ["tam", 8], ["chin", 9]]);
    _ANY = "(?:m\u1ed9t|m\u1ed1t|hai|ba|b\u1ed1n|t\u01b0|n\u0103m|l\u0103m|s\u00e1u|b\u1ea3y|b\u1ea9y|t\u00e1m|ch\u00edn|m\u01b0\u1eddi|m\u01b0\u01a1i|tr\u0103m|linh|l\u1ebb|mot|bon|nam|lam|sau|bay|tam|chin|muoi|tram)";
    _SKIP = "bi\u1ec3u\\s*\u0111\u1ed3|bieu\\s*do|s\u01a1\\s*\u0111\u1ed3|so\\s*do\\s|\u0111\u1ed3ng\\s*h\u1ed3|dong\\s*ho|\u0111\u1ed3\\s*th\u1ecb|do\\s*thi|h\u00e0m\\s*s\u1ed1|ham\\s*so|b\u1ea3ng|bang\\s+(?:bien|xet)|tr\u1ee5c\\s*s\u1ed1|truc\\s*so|tia\\s*s\u1ed1|tia\\s*so|\\by\\s*=|Oxy|v\u1eadn\\s*t\u1ed1c|km/h";
    function _f(s) {
      return pyfloat(call(str(s), "replace", ",", "."));
    }
    function _show(v) {
      return call(call(call(mod("%.2f", pyfloat(v)), "rstrip", "0"), "rstrip", "."), "replace", ".", ",");
    }
    function _count(words) {
      let total, last, w;
      [total, last] = iter([0, null]);
      for (const it42 of iter(call(call(words, "lower"), "split")).slice()) {
        w = it42;
        if ((has(["tr\u0103m", "tram"], w))) {
          [total, last] = iter([mul(add(total, ((last === null) ? 1 : last)), 100), null]);
        } else {
          if ((has(["m\u01b0\u1eddi", "muoi", "m\u01b0\u01a1i"], w))) {
            [total, last] = iter([add(total, mul(((last === null) ? 1 : last), 10)), null]);
          } else {
            if ((has(["linh", "l\u1ebb"], w))) {
              last = null;
            } else {
              if ((has(_WORDS, w))) {
                if ((last !== null)) {
                  return null;
                }
                last = at(_WORDS, w);
              } else {
                return null;
              }
            }
          }
        }
      }
      return add(total, or(last, () => 0));
    }
    function _spelled(t) {
      t = re.sub(add("(?:x\u0103ng|xang|xen)\\s*-?\\s*ti\\s*-?\\s*m[\u00e9e\u00ea]t(?!\\s+(?:vu\u00f4ng|kh\u1ed1i|vuong|khoi))", _END), "cm", t, "i");
      t = re.sub(add("(?:\u0111\u1ec1|\u0111\u00ea|de)\\s*-?\\s*xi\\s*-?\\s*m[\u00e9e\u00ea]t(?!\\s+(?:vu\u00f4ng|kh\u1ed1i|vuong|khoi))", _END), "dm", t, "i");
      t = re.sub(add("mi\\s*-?\\s*li\\s*-?\\s*m[\u00e9e\u00ea]t(?!\\s+(?:vu\u00f4ng|kh\u1ed1i|vuong|khoi))", _END), "mm", t, "i");
      t = re.sub(add(add(add("(\\d|", _ANY), ")\\s+m[\u00e9e]t(?!\\s+(?:vu\u00f4ng|kh\u1ed1i|vuong|khoi))"), _END), "\\1 m", t, "i");
      function number(m) {
        let v;
        v = _count(call(m, "group", 1));
        return (((v === null) || (v === 0)) ? call(m, "group", 0) : add(add(str(v), " "), call(m, "group", 2)));
      }
      return re.sub(add(add(add(add(add(add(add(add("(?<![", _L), "])("), _ANY), "(?:\\s+"), _ANY), ")*)\\s+((?:km|cm|dm|mm|m|\u0111\u1ed9|do)"), _END), ")"), number, t, "i");
    }
    function _joined(t) {
      function one(m) {
        let a, b;
        [a, b] = iter([at(_SIZE, call(m, "group", 2)), at(_SIZE, call(m, "group", 4))]);
        if ((num(a) <= num(b))) {
          return call(m, "group", 0);
        }
        return add(add(_show(add(div(mul(_f(call(m, "group", 1)), a), b), _f(call(m, "group", 3)))), " "), call(m, "group", 4));
      }
      t = re.sub(add("(?<![\\d.,])(\\d+)\\s*(km|m|dm|cm)\\s*(\\d+)\\s*(m|dm|cm|mm)", _END), one, t);
      return re.sub(add(add("(?<![\\d.,])(\\d+)m(\\d{1,2})(?![\\d.,/])(?!\\s*(?:km|cm|dm|mm|m)(?![", _L), "]))"), "\\1,\\2 m", t);
    }
    function _fractions(t) {
      function mixed(m) {
        return (!truthy(pyfloat(call(m, "group", 3))) ? call(m, "group", 0) : add(add(_show(add(pyfloat(call(m, "group", 1)), div(pyfloat(call(m, "group", 2)), pyfloat(call(m, "group", 3))))), " "), call(m, "group", 4)));
      }
      function plain(m) {
        return (!truthy(pyfloat(call(m, "group", 2))) ? call(m, "group", 0) : add(add(_show(div(pyfloat(call(m, "group", 1)), pyfloat(call(m, "group", 2)))), " "), call(m, "group", 3)));
      }
      t = re.sub(add("(?<![\\d.,/])(\\d+)\\s+(\\d+)\\s*/\\s*(\\d+)\\s*", _U), mixed, t);
      return re.sub(add("(?<![\\d.,/])(\\d+)\\s*/\\s*(\\d+)\\s*", _U), plain, t);
    }
    function _one_unit(t) {
      let got, kinds, low;
      got = comp(re.finditer(add(add(add("(?<![\\d.,/])(", _N), ")\\s*"), _U), t), function (m, out) { out.push(call(m, "group", 2)); });
      kinds = comp(_SIZE, function (u, out) { if (!(has(got, u))) return; out.push(u); });
      if (truthy(or((num(iter(kinds).length) < num(2)), () => re.search("t\u1ec9\\s*l\u1ec7|t\u1ef7\\s*l\u1ec7|b\u1ea3n\\s*\u0111\u1ed3|vi\u00ean\\s*g\u1ea1ch|l\u00e1t\\s*(?:g\u1ea1ch|n\u1ec1n)|vien\\s*gach", t)))) {
        return t;
      }
      low = at(kinds, (-1));
      if ((num(div(at(_SIZE, at(kinds, 0)), at(_SIZE, low))) > num(1000.0))) {
        return t;
      }
      return re.sub(add(add(add("(?<![\\d.,/])(", _N), ")\\s*"), _U), function (m) { return add(add(_show(div(mul(_f(call(m, "group", 1)), at(_SIZE, call(m, "group", 2))), at(_SIZE, low))), " "), low); }, t);
    }
    _PART = [["lon", "\u0111\u00e1y\\s+l\u1edbn|day\\s+lon"], ["be", "\u0111\u00e1y\\s+(?:b\u00e9|nh\u1ecf)|day\\s+(?:be|nho)"], ["dai", "chi\u1ec1u\\s+d\u00e0i|chieu\\s+dai"], ["rong", "chi\u1ec1u\\s+r\u1ed9ng|chieu\\s+rong"], ["cao", "chi\u1ec1u\\s+cao|\u0111\u01b0\u1eddng\\s+cao|chieu\\s+cao|duong\\s+cao"], ["day", "(?:\u0111\u1ed9\\s+d\u00e0i\\s+|do\\s+dai\\s+)?(?:c\u1ea1nh\\s+|canh\\s+)?(?:\u0111\u00e1y|day)(?!\\s+(?:l\u1edbn|b\u00e9|nh\u1ecf|lon|be|nho))"]];
    function _part_value(t, rx_) {
      let m;
      m = re.search(add(add(add(add(add(add("(?:", rx_), ")\\s*(?:c\u1ee7a\\s+[^,.;\\d]{0,20})?(?:l\u00e0|b\u1eb1ng|d\u00e0i|=|la|bang|dai)?\\s*("), _N), ")(?!\\s*/|\\s*(?:l\u1ea7n|lan)\\b)\\s*(km|cm|dm|mm|m)?(?!["), _L), "\\d])"), t, "i");
      return (truthy(m) ? [_f(call(m, "group", 1)), or(call(m, "group", 2), () => "")] : null);
    }
    function _relations(t) {
      let name, rx_, other, ry, m, k, rest, mine, his, gap;
      for (const it114 of iter(_PART).slice()) {
        [name, rx_] = iter(it114);
        for (const it115 of iter(_PART).slice()) {
          [other, ry] = iter(it115);
          if ((eq(name, other))) {
            continue;
          }
          m = re.search(add(add(add(add(add(add("(", rx_), ")\\s*(?:b\u1eb1ng|bang|=|l\u00e0)?\\s*(?:(\\d+)\\s*/\\s*(\\d+)|(m\u1ed9t\\s+n\u1eeda|n\u1eeda|mot\\s+nua|nua)|g\u1ea5p\\s+(\u0111\u00f4i|r\u01b0\u1ee1i)|g\u1ea5p\\s+("), _N), ")\\s*(?:l\u1ea7n)?)\\s*(?:c\u1ee7a\\s+)?(?:"), ry), ")"), t, "i");
          k = null;
          if (truthy(and(m, () => call(m, "group", 2)))) {
            k = (truthy(pyfloat(call(m, "group", 3))) ? div(pyfloat(call(m, "group", 2)), pyfloat(call(m, "group", 3))) : null);
          } else {
            if (truthy(and(m, () => call(m, "group", 4)))) {
              k = 0.5;
            } else {
              if (truthy(and(m, () => call(m, "group", 5)))) {
                k = ((call(call(m, "group", 5), "lower") === "\u0111\u00f4i") ? 2.0 : 1.5);
              } else {
                if (truthy(m)) {
                  k = _f(call(m, "group", 6));
                }
              }
            }
          }
          if (truthy(and(m, () => k))) {
            rest = add(add(slice(t, null, call(m, "start")), " ; "), slice(t, call(m, "end"), null));
            [mine, his] = iter([_part_value(rest, rx_), _part_value(rest, ry)]);
            if (truthy(his)) {
              t = add(add(add(add(add(add(slice(t, null, call(m, "start")), call(m, "group", 1)), " "), _show(mul(k, at(his, 0)))), " "), at(his, 1)), slice(t, call(m, "end"), null));
            } else {
              if (truthy(mine)) {
                return add(add(add(add(add(add(t, ", "), _said(other)), " "), _show(div(at(mine, 0), k))), " "), at(mine, 1));
              }
            }
            continue;
          }
          m = re.search(add(add(add(add(add(add(add(add("(", rx_), ")\\s*(?:(?:d\u00e0i|l\u1edbn|dai|lon)?\\s*(h\u01a1n|hon)|(k\u00e9m|ng\u1eafn\\s+h\u01a1n|\u00edt\\s+h\u01a1n|b\u00e9\\s+h\u01a1n|nh\u1ecf\\s+h\u01a1n|kem|ngan\\s+hon))\\s*(?:"), ry), ")\\s*(?:l\u00e0|b\u1eb1ng)?\\s*("), _N), ")\\s*(km|cm|dm|mm|m)?(?!["), _L), "\\d])"), t, "i");
          if (truthy(m)) {
            gap = mul(_f(call(m, "group", 4)), (truthy(call(m, "group", 2)) ? 1.0 : (-1.0)));
            rest = add(add(slice(t, null, call(m, "start")), " ; "), slice(t, call(m, "end"), null));
            his = _part_value(rest, ry);
            mine = _part_value(rest, rx_);
            if (truthy(and(his, () => (num(add(at(his, 0), gap)) > num(0))))) {
              t = add(add(add(add(add(add(slice(t, null, call(m, "start")), call(m, "group", 1)), " "), _show(add(at(his, 0), gap))), " "), at(his, 1)), slice(t, call(m, "end"), null));
            } else {
              if (truthy(and(mine, () => (num(sub(at(mine, 0), gap)) > num(0))))) {
                return add(add(add(add(add(add(slice(t, null, call(m, "start")), _said(other)), " "), _show(sub(at(mine, 0), gap))), " "), at(mine, 1)), slice(t, call(m, "end"), null));
              }
            }
          }
        }
      }
      return t;
    }
    function _said(name) {
      return at(new Map([["lon", "\u0111\u00e1y l\u1edbn"], ["be", "\u0111\u00e1y b\u00e9"], ["dai", "chi\u1ec1u d\u00e0i"], ["rong", "chi\u1ec1u r\u1ed9ng"], ["cao", "chi\u1ec1u cao"], ["day", "c\u1ea1nh \u0111\u00e1y"]]), name);
    }
    _G = "(?:[Gg]\u00f3c|[Gg]oc)\\s+";
    _DEG = add(add("\\s*(?:\u00b0|\u0111\u1ed9|do", _END), "|\\^\\s*\\{?\\s*\\\\circ\\s*\\}?|\\u00ba)");
    function _angles(t) {
      let m, names, parts, whole;
      t = re.sub(add(add("(?<![", _L), "0-9)}\\]])\\^\\s*([A-Z]{1,3})(?![A-Za-z])"), "g\u00f3c \\1", t);
      t = re.sub("[\\u2220\\u2221]\\s*([A-Z]{1,3}|[a-z][A-Z][a-z])(?![A-Za-z])", "g\u00f3c \\1", t);
      t = re.sub("g\u00f3c\\s+g\u00f3c", "g\u00f3c", t);
      t = re.sub(add(add(add(add(add(add(_G, "([A-Z]{1,3})\\s*=\\s*(?:"), _G), ")?([A-Z]{1,3})\\s*=\\s*("), _N), ")"), _DEG), function (m) { return mod("g\u00f3c %s = %s\u00b0, g\u00f3c %s = %s\u00b0", [call(m, "group", 1), call(m, "group", 3), call(m, "group", 2), call(m, "group", 3)]); }, t);
      m = re.search(add(add("(?:s\u1ed1\\s+\u0111o\\s+)?(?:c\u00e1c\\s+|ba\\s+|b\u1ed1n\\s+)*", _G), "((?:(?:g\u00f3c\\s+)?[A-Z]\\s*(?:,|;|:|v\u00e0)\\s*(?:g\u00f3c\\s+)?){1,3}(?:g\u00f3c\\s+)?[A-Z])\\s*(?:l\u1ea7n\\s+l\u01b0\u1ee3t\\s+)?(?:t\u1ec9\\s*l\u1ec7|t\u1ef7\\s*l\u1ec7|ti\\s*le)?\\s*(?:thu\u1eadn\\s+)?(?:v\u1edbi|=)\\s*(?:c\u00e1c\\s+s\u1ed1\\s+)?((?:\\d+\\s*(?:,|;|:|v\u00e0)\\s*){2,3}\\d+)"), t);
      if (truthy(m)) {
        [names, parts] = iter([re.findall("[A-Z]", call(m, "group", 1)), comp(re.findall("\\d+", call(m, "group", 2)), function (x, out) { out.push(pyfloat(x)); })]);
        if (((eq(iter(names).length, iter(parts).length)) && (has([3, 4], iter(names).length)) && (num(iter(parts).reduce((s, v) => s + num(v), 0)) > num(0)))) {
          whole = ((iter(names).length === 3) ? 180.0 : 360.0);
          t = add(add(slice(t, null, call(m, "start")), call(", ", "join", comp(range(iter(names).length), function (i, out) { out.push(mod("g\u00f3c %s = %s\u00b0", [at(names, i), _show(div(mul(whole, at(parts, i)), iter(parts).reduce((s, v) => s + num(v), 0)))])); }))), slice(t, call(m, "end"), null));
        }
      }
      return _angle_gap(t);
    }
    function _angle_gap(t) {
      let name, more, many, m, a, b, total, tri, third, know, square, gap, x, y, k;
      name = "([A-Z]{1}|[a-z][A-Z][a-z])";
      more = re.search(add(add(add(add(add(add(add(add(_G, name), "\\s*(?:(?:l\u1edbn\\s+)?(h\u01a1n)|(k\u00e9m|nh\u1ecf\\s+h\u01a1n|b\u00e9\\s+h\u01a1n))\\s*"), _G), name), "\\s*(?:l\u00e0\\s+)?("), _N), ")"), _DEG), t);
      many = re.search(add(add(add(add(add(add(_G, name), "\\s*(?:=|b\u1eb1ng|g\u1ea5p)\\s*(?:(\u0111\u00f4i)|("), _N), ")\\s*(?:l\u1ea7n|\\.|\\*)?|(\\d+)\\s*/\\s*(\\d+))\\s*(?:l\u1ea7n\\s+)?"), _G), name), t);
      m = or(more, () => many);
      if (!truthy(m)) {
        return t;
      }
      [a, b] = iter([call(m, "group", 1), (truthy(more) ? call(m, "group", 4) : call(m, "group", 6))]);
      total = (truthy(and((iter(a).length === 3), () => re.search("k\u1ec1\\s+b\u00f9|ke\\s+bu", t))) ? 180.0 : null);
      tri = re.search("[Tt]am\\s+gi[\u00e1a]c\\s+(?:[^\\sA-Z]+\\s+)*([A-Z]{3})", t);
      if (truthy(and((iter(a).length === 1), () => and(tri, () => and((has(call(tri, "group", 1), a)), () => and((has(call(tri, "group", 1), b)), () => (!eq(a, b)))))))) {
        third = at(comp(call(tri, "group", 1), function (c, out) { if (!(!has([a, b], c))) return; out.push(c); }), 0);
        know = re.search(add(add(add(add(_G, third), "\\s*(?:=|b\u1eb1ng)\\s*("), _N), ")"), t);
        square = re.search(add(add("vu\u00f4ng\\s+(?:c\u00e2n\\s+)?t\u1ea1i\\s+", third), "(?![A-Za-z])"), t);
        total = (truthy(know) ? sub(180.0, _f(call(know, "group", 1))) : (truthy(square) ? 90.0 : null));
      }
      if (((total === null) || (num(total) <= num(0)))) {
        return t;
      }
      if (truthy(more)) {
        gap = mul(_f(call(m, "group", 5)), (truthy(call(m, "group", 2)) ? 1.0 : (-1.0)));
        [x, y] = iter([div(add(total, gap), 2.0), div(sub(total, gap), 2.0)]);
      } else {
        k = (truthy(call(m, "group", 2)) ? 2.0 : (truthy(call(m, "group", 3)) ? _f(call(m, "group", 3)) : (truthy(pyfloat(call(m, "group", 5))) ? div(pyfloat(call(m, "group", 4)), pyfloat(call(m, "group", 5))) : 0.0)));
        if ((num(k) <= num(0))) {
          return t;
        }
        [x, y] = iter([div(mul(total, k), add(k, 1.0)), div(total, add(k, 1.0))]);
      }
      if (((num(x) <= num(0)) || (num(y) <= num(0)))) {
        return t;
      }
      if ((iter(a).length === 3)) {
        return add(add(slice(t, null, call(m, "start")), mod("g\u00f3c %s = %s\u00b0", [a, _show(x)])), slice(t, call(m, "end"), null));
      }
      return add(add(slice(t, null, call(m, "start")), mod("g\u00f3c %s = %s\u00b0, g\u00f3c %s = %s\u00b0", [a, _show(x), b, _show(y)])), slice(t, call(m, "end"), null));
    }
    function tidy(prompt) {
      let t;
      t = str(or(prompt, () => ""));
      if (truthy(re.search(_SKIP, t, "i"))) {
        return t;
      }
      t = _one_unit(_fractions(_joined(_spelled(t))));
      t = re.sub("(?<![A-Za-z])([A-Z]{2})\\s+(?:b\u1eb1ng|d\u00e0i|bang|dai)\\s+(?=\\d)(?!\\d+\\s*(?:/|l\u1ea7n|lan))", "\\1 = ", t);
      return _angles(_relations(t));
    }
    exports._L = _L;
    exports._N = _N;
    exports._END = _END;
    exports._U = _U;
    exports._SIZE = _SIZE;
    exports._WORDS = _WORDS;
    exports._ANY = _ANY;
    exports._SKIP = _SKIP;
    exports._f = _f;
    exports._show = _show;
    exports._count = _count;
    exports._spelled = _spelled;
    exports._joined = _joined;
    exports._fractions = _fractions;
    exports._one_unit = _one_unit;
    exports._PART = _PART;
    exports._part_value = _part_value;
    exports._relations = _relations;
    exports._said = _said;
    exports._G = _G;
    exports._DEG = _DEG;
    exports._angles = _angles;
    exports._angle_gap = _angle_gap;
    exports.tidy = tidy;
  })(N);

  /* ================ services/figure_parts.py ================ */
  (function (exports) {
    let INK, FILL, PALE, _N, _NOT, _PAINT;
    INK = "#1a3e8c";
    FILL = "#8ab8f5";
    PALE = "#ffffff";
    _N = "\\d+(?:[.,]\\d+)?";
    _NOT = "bi\u1ec3u\\s*\u0111\u1ed3|s\u01a1\\s*\u0111\u1ed3|tr\u1ee5c\\s*s\u1ed1|tia\\s*s\u1ed1|h\u00e0m\\s*s\u1ed1|\u0111\u1ed3\\s*th\u1ecb|x\u00e1c\\s*su\u1ea5t|trung\\s*\u0111i\u1ec3m|sao\\s*cho|gi\u1edbi\\s*h\u1ea1n|mi\u1ec1n|ch\u00f3p|l\u0103ng\\s*tr\u1ee5|n\u1ed9i\\s*ti\u1ebfp|ngo\u1ea1i\\s*ti\u1ebfp|\u0111\u01b0\u1eddng\\s*cao|ti\u1ebfp\\s*tuy\u1ebfn|\u0111o\u1ea1n\\s*th\u1eb3ng|ph\u00e2n\\s*gi\u00e1c|\u0111\u1ed1i\\s*x\u1ee9ng";
    _PAINT = "t\u00f4|to\\s+mau|t\u00f4\\s*\u0111\u1eadm|g\u1ea1ch\\s*ch\u00e9o|bi\u1ec3u\\s*di\u1ec5n\\s+(?:c\u00e1c\\s+|hai\\s+)?ph\u00e2n\\s*s\u1ed1|ph\u00e2n\\s*s\u1ed1";
    function _mods() {
      let figure_diagram;
      figure_diagram = D;
      return figure_diagram;
    }
    function _shape(t) {
      if (truthy(re.search("(?:h\u00ecnh|\u0111\u01b0\u1eddng)\\s*tr\u00f2n|b\u00e1nh|pizza", t))) {
        return "tron";
      }
      if (truthy(re.search("tam\\s*gi\u00e1c", t))) {
        return "tam";
      }
      if (truthy(re.search("h\u00ecnh\\s*vu\u00f4ng", t))) {
        return "vuong";
      }
      return "nhat";
    }
    function _gcd(a, b) {
      while (truthy(b)) {
        [a, b] = iter([b, mod(a, b)]);
      }
      return a;
    }
    function _fractions(t) {
      let out_, m, a, k, low;
      out_ = comp(re.findall("(?<![\\d.,/])(\\d{1,3})\\s*/\\s*(\\d{1,3})(?![\\d/])", t), function ([a, b], out) { out.push([Math.trunc(pyfloat(a)), Math.trunc(pyfloat(b))]); });
      if (truthy(out_)) {
        return out_;
      }
      m = re.search("(?<![\\d.,])(\\d{1,3})\\s*%", t);
      if (truthy(m)) {
        a = Math.trunc(pyfloat(call(m, "group", 1)));
        k = (truthy(a) ? _gcd(a, 100) : 100);
        return [[Math.trunc(pyfloat(Math.floor(div(a, k)))), Math.trunc(pyfloat(Math.floor(div(100, k))))]];
      }
      m = re.search("t\u00f4(?:\\s+m\u00e0u|\\s+\u0111\u1eadm)?\\s+(\\d)[.,](\\d{1,2})(?!\\d)", t);
      if (truthy(m)) {
        low = ((iter(call(m, "group", 2)).length === 1) ? 10 : 100);
        a = add(mul(Math.trunc(pyfloat(call(m, "group", 1))), low), Math.trunc(pyfloat(call(m, "group", 2))));
        k = _gcd(a, low);
        return [[Math.trunc(pyfloat(Math.floor(div(a, k)))), Math.trunc(pyfloat(Math.floor(div(low, k))))]];
      }
      if (truthy(re.search("t\u00f4(?:\\s+m\u00e0u|\\s+\u0111\u1eadm)?\\s+(?:m\u1ed9t\\s+)?n\u1eeda\\s", t))) {
        return [[1, 2]];
      }
      return [];
    }
    function _grid(t) {
      let m, rows, cols, side, label, paint, k, frac;
      m = re.search("(\\d{1,2})\\s*h\u00e0ng\\s*,?\\s*(?:v\u00e0\\s+)?m\u1ed7i\\s+h\u00e0ng\\s+(?:c\u00f3\\s+)?(\\d{1,2})\\s*(?:\u00f4|h\u00ecnh\\s*vu\u00f4ng)", t);
      if (truthy(m)) {
        [rows, cols] = iter([Math.trunc(pyfloat(call(m, "group", 1))), Math.trunc(pyfloat(call(m, "group", 2)))]);
      } else {
        m = re.search("(?:\u00f4\\s*vu\u00f4ng|\u00f4\\s*li|l\u01b0\u1edbi)[^.;\\d]{0,20}(\\d{1,2})\\s*(?:x|\u00d7|\\*)\\s*(\\d{1,2})(?!\\d)", t);
        if (truthy(m)) {
          [rows, cols] = iter([pick([Math.trunc(pyfloat(call(m, "group", 1))), Math.trunc(pyfloat(call(m, "group", 2)))], null, -1, undefined), pick([Math.trunc(pyfloat(call(m, "group", 1))), Math.trunc(pyfloat(call(m, "group", 2)))], null, 1, undefined)]);
        } else {
          m = re.search("d\u00e0i\\s+(\\d{1,2})\\s*\u00f4\\b[^.;\\d]{0,20}r\u1ed9ng\\s+(\\d{1,2})\\s*\u00f4\\b", t);
          if (truthy(m)) {
            [rows, cols] = iter([Math.trunc(pyfloat(call(m, "group", 2))), Math.trunc(pyfloat(call(m, "group", 1)))]);
          }
        }
      }
      side = re.search(add(add("(?:h\u00ecnh\\s*)?vu\u00f4ng\\s+(?:nh\u1ecf\\s+)?(?:c\u00f3\\s+)?c\u1ea1nh\\s*(?:l\u00e0\\s+|b\u1eb1ng\\s+)?(", _N), "\\s*(?:cm|dm|mm|m))(?![a-z\\d])"), t);
      label = (truthy(side) ? call(side, "group", 1) : "");
      if (!truthy(m)) {
        m = re.search("ch[i\u1eef]\\w*\\s*nh\u1eadt[^.;]{0,20}chia\\s+(?:\\S+\\s+){0,2}?(?:th\u00e0nh|l\u00e0m|ra)\\s+(\\d{1,2})\\s+h\u00ecnh\\s*vu\u00f4ng|gh\u00e9p\\s+(\\d{1,2})\\s+h\u00ecnh\\s*vu\u00f4ng[^.;]{0,40}?th\u00e0nh\\s+(?:m\u1ed9t\\s+)?(?:h\u00ecnh\\s+)?ch\u1eef\\s*nh\u1eadt", t);
        if (!truthy(m)) {
          return null;
        }
        [rows, cols] = iter([1, Math.trunc(pyfloat(or(call(m, "group", 1), () => call(m, "group", 2))))]);
      }
      paint = re.search("t\u00f4(?:\\s+m\u00e0u|\\s+\u0111\u1eadm)?\\s+(\\d{1,3})\\s+(?:\u00f4|h\u00ecnh\\s*vu\u00f4ng)", t);
      k = (truthy(paint) ? Math.trunc(pyfloat(call(paint, "group", 1))) : 0);
      if (truthy(and(!truthy(k), () => re.search("t\u00f4", t)))) {
        frac = _fractions(t);
        if (truthy(and((iter(frac).length === 1), () => and(at(at(frac, 0), 1), () => (mod(mul(mul(rows, cols), at(at(frac, 0), 0)), at(at(frac, 0), 1)) === 0))))) {
          k = Math.trunc(pyfloat(Math.floor(div(mul(mul(rows, cols), at(at(frac, 0), 0)), at(at(frac, 0), 1)))));
        }
      }
      return [rows, cols, k, label];
    }
    function _blocks(t) {
      let side, label, m, k;
      if ((!truthy(re.search("(?:x\u1ebfp|gh\u00e9p)", t)) || !truthy(re.search("l\u1eadp\\s*ph\u01b0\u01a1ng", t)))) {
        return null;
      }
      side = re.search(add(add("l\u1eadp\\s*ph\u01b0\u01a1ng\\s+(?:nh\u1ecf\\s+)?(?:c\u00f3\\s+)?c\u1ea1nh\\s*(?:l\u00e0\\s+|b\u1eb1ng\\s+)?(", _N), "\\s*(?:cm|dm|mm|m))(?![a-z\\d])"), t);
      label = (truthy(side) ? call(side, "group", 1) : "");
      m = re.search("d\u00e0i\\s+(\\d)\\b[^.;\\d]{0,24}r\u1ed9ng\\s+(\\d)\\b[^.;\\d]{0,24}cao\\s+(\\d)\\b", t);
      if (truthy(and(m, () => !truthy(re.search("d\u00e0i\\s+\\d+\\s*(?:cm|dm|mm|m)\\b", t))))) {
        return [Math.trunc(pyfloat(call(m, "group", 1))), Math.trunc(pyfloat(call(m, "group", 2))), Math.trunc(pyfloat(call(m, "group", 3))), label];
      }
      m = re.search("(\\d{1,3})\\s+(?:h\u00ecnh|kh\u1ed1i)\\s*(?:h\u00ecnh\\s*)?l\u1eadp\\s*ph\u01b0\u01a1ng[^.;]{0,40}?th\u00e0nh\\s+(?:m\u1ed9t\\s+)?(?:h\u00ecnh|kh\u1ed1i)\\s*(?:h\u00ecnh\\s*)?l\u1eadp\\s*ph\u01b0\u01a1ng", t);
      for (const it106 of iter([2, 3, 4, 5]).slice()) {
        k = it106;
        if (truthy(and(m, () => (eq(Math.trunc(pyfloat(call(m, "group", 1))), mul(mul(k, k), k)))))) {
          return [k, k, k, label];
        }
      }
      return null;
    }
    function _shares(t) {
      let m, n, took;
      m = re.search("chia\\s+(?:\\S+\\s+){0,5}?(?:th\u00e0nh\\s+|l\u00e0m\\s+|ra\\s+)?(\\d{1,2})\\s+ph\u1ea7n", t);
      if (!truthy(m)) {
        return null;
      }
      n = Math.trunc(pyfloat(call(m, "group", 1)));
      took = re.search("(?:t\u00f4|l\u1ea5y|\u0103n|c\u1eaft|t\u1eb7ng|cho)[^.;\\d]{0,24}?(\\d{1,2})\\s+ph\u1ea7n", slice(t, call(m, "end"), null));
      return [n, (truthy(took) ? Math.trunc(pyfloat(call(took, "group", 1))) : 0)];
    }
    function read(text) {
      let t, got, split, ask, seen, frac, n, k, a, b;
      t = call(re.sub("\\s+", " ", str(or(text, () => ""))), "lower");
      if (truthy(or(re.search(_NOT, t), () => (num(iter(t).length) > num(260))))) {
        return null;
      }
      got = _blocks(t);
      if (truthy(got)) {
        return add(["blocks"], got);
      }
      got = _grid(t);
      if (truthy(got)) {
        return add(["grid"], got);
      }
      split = _shares(t);
      ask = re.search(add(add("(?<![a-z\u00e0-\u1ef9])(?:", _PAINT), ")"), t);
      seen = re.search("h\u00ecnh\\s*(?:tr\u00f2n|vu\u00f4ng|ch\u1eef\\s*nh\u1eadt|tam\\s*gi\u00e1c)|b\u00e1nh|b\u0103ng\\s*gi\u1ea5y|bi\u1ec3u\\s*di\u1ec5n\\s+(?:c\u00e1c\\s+|hai\\s+)?ph\u00e2n\\s*s\u1ed1|pizza", t);
      if ((!truthy(seen) || !truthy(or(split, () => ask)))) {
        return null;
      }
      frac = (truthy(ask) ? _fractions(t) : []);
      if (truthy(split)) {
        [n, k] = iter([at(split, 0), at(split, 1)]);
        if ((num(n) < num(1))) {
          return null;
        }
        if (truthy(and(frac, () => and(at(at(frac, 0), 1), () => !truthy(k))))) {
          [a, b] = iter([at(at(frac, 0), 0), at(at(frac, 0), 1)]);
          if (truthy(mod(mul(n, a), b))) {
            n = mul(n, b);
          }
          k = Math.trunc(pyfloat(Math.floor(div(mul(n, a), b))));
        }
        return ["shares", _shape(t), [[k, n]]];
      }
      return (truthy(frac) ? ["shares", _shape(t), frac] : null);
    }
    function wants(text) {
      return (read(text) !== null);
    }
    function refuse(text) {
      let got;
      got = read(text);
      if (truthy(and(got, () => and((at(got, 0) === "shares"), () => iter(comp(at(got, 2), function (f, out) { out.push((at(f, 1) === 0)); })).some(truthy))))) {
        return "M\u1eabu s\u1ed1 c\u1ee7a ph\u00e2n s\u1ed1 ph\u1ea3i kh\u00e1c 0. Em xem l\u1ea1i \u0111\u1ec1 r\u1ed3i v\u1ebd l\u1ea1i nh\u00e9.";
      }
      return "H\u00ecnh n\u00e0y chia qu\u00e1 nhi\u1ec1u ph\u1ea7n n\u00ean ch\u01b0a v\u1ebd \u0111\u01b0\u1ee3c. Em th\u1eed s\u1ed1 nh\u1ecf h\u01a1n nh\u00e9.";
    }
    function build(text) {
      let got;
      got = read(text);
      if (!truthy(got)) {
        return null;
      }
      if ((at(got, 0) === "blocks")) {
        return _draw_blocks(at(got, 1), at(got, 2), at(got, 3), at(got, 4));
      }
      if ((at(got, 0) === "grid")) {
        return _draw_grid(at(got, 1), at(got, 2), at(got, 3), at(got, 4));
      }
      return _draw_shares(at(got, 1), at(got, 2));
    }
    function _poly(points, fill) {
      return ["poly", comp(points, function (p, out) { out.push([pyfloat(at(p, 0)), pyfloat(at(p, 1))]); }), fill, INK];
    }
    function _draw_grid(rows, cols, k, label) {
      let D_, size, items, i, r, c, x, y;
      if ((!((num(1) <= num(rows) && num(rows) <= num(20))) || !((num(1) <= num(cols) && num(cols) <= num(30))) || (num(k) > num(mul(rows, cols))))) {
        return null;
      }
      D_ = _mods();
      size = pick([16.0, pick([70.0, div(420.0, pick([cols, rows], null, 1, undefined))], null, -1, undefined)], null, 1, undefined);
      items = [];
      for (const it184 of iter(range(mul(rows, cols))).slice()) {
        i = it184;
        [r, c] = iter([Math.trunc(pyfloat(Math.floor(div(i, cols)))), mod(i, cols)]);
        [x, y] = iter([add(20.0, mul(c, size)), add(20.0, mul(r, size))]);
        call(items, "append", _poly([[x, y], [add(x, size), y], [add(x, size), add(y, size)], [x, add(y, size)]], ((num(i) < num(k)) ? FILL : PALE)));
      }
      if (truthy(label)) {
        call(items, "append", call(D_, "_text", add(20.0, div(size, 2.0)), add(add(20.0, mul(rows, size)), 20), 15, label));
      }
      return call(D_, "_scene", add(40.0, mul(cols, size)), add(add(40.0, mul(rows, size)), (truthy(label) ? 12 : 0)), items);
    }
    function _cells(kind, n) {
      let out_, i, run, steps, j, a, rows, r, cols, c, x1, x2, y1, y2;
      out_ = [];
      if ((kind === "tron")) {
        for (const it197 of iter(range(n)).slice()) {
          i = it197;
          run = ((num(n) > num(1)) ? [[0.5, 0.5]] : []);
          steps = pick([2, Math.trunc(pyfloat(math.ceil(div(120.0, n))))], null, 1, undefined);
          for (const it200 of iter(range(add(steps, 1))).slice()) {
            j = it200;
            a = div(mul(mul(2.0, math.pi), add(i, div(pyfloat(j), steps))), n);
            call(run, "append", [add(0.5, mul(0.5, math.sin(a))), sub(0.5, mul(0.5, math.cos(a)))]);
          }
          call(out_, "append", run);
        }
        return out_;
      }
      if ((kind === "tam")) {
        for (const it206 of iter(range(n)).slice()) {
          i = it206;
          call(out_, "append", [[0.5, 0.0], [div(pyfloat(i), n), 1.0], [div(pyfloat(add(i, 1)), n), 1.0]]);
        }
        return out_;
      }
      rows = 1;
      for (const it210 of iter(range(2, n)).slice()) {
        r = it210;
        if (((num(mul(r, r)) <= num(n)) && (mod(n, r) === 0) && ((num(n) > num(6)) || (kind === "vuong")))) {
          rows = r;
        }
      }
      cols = Math.trunc(pyfloat(Math.floor(div(n, rows))));
      for (const it214 of iter(range(n)).slice()) {
        i = it214;
        [r, c] = iter([Math.trunc(pyfloat(Math.floor(div(i, cols)))), mod(i, cols)]);
        [x1, x2, y1, y2] = iter([div(pyfloat(c), cols), div(pyfloat(add(c, 1)), cols), div(pyfloat(r), rows), div(pyfloat(add(r, 1)), rows)]);
        call(out_, "append", [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]);
      }
      return out_;
    }
    function _draw_shares(kind, fracs) {
      let D_, jobs, a, b, whole, w, h, items, x, start, i, job, k, cell;
      D_ = _mods();
      jobs = [];
      for (const it224 of iter(slice(fracs, null, 4)).slice()) {
        [a, b] = iter(it224);
        if ((!((num(1) <= num(b) && num(b) <= num(100))) || (num(a) > num(mul(4, b))))) {
          return null;
        }
        whole = pick([1, Math.trunc(pyfloat(math.ceil(div(pyfloat(a), b))))], null, 1, undefined);
        if (Array.isArray(jobs)) jobs.push(...iter(comp(range(whole), function (i, out) { out.push([pick([b, pick([0, sub(a, mul(b, i))], null, 1, undefined)], null, -1, undefined), b, ((eq(i, sub(whole, 1))) ? a : (-1))]); })));
        else jobs = add(jobs, comp(range(whole), function (i, out) { out.push([pick([b, pick([0, sub(a, mul(b, i))], null, 1, undefined)], null, -1, undefined), b, ((eq(i, sub(whole, 1))) ? a : (-1))]); }));
      }
      if ((!truthy(jobs) || (num(iter(jobs).length) > num(6)))) {
        return null;
      }
      w = ((kind !== "nhat") ? 190.0 : 260.0);
      if ((num(iter(jobs).length) > num(2))) {
        w = mul(w, 0.7);
      }
      h = ((has(["tron", "vuong"], kind)) ? w : ((kind === "tam") ? mul(w, 0.85) : mul(w, 0.6)));
      [items, x] = iter([[], 20.0]);
      start = x;
      for (const it237 of iter(iter(jobs).map((v, i) => [i, v])).slice()) {
        [i, job] = iter(it237);
        for (const it238 of iter(iter(_cells(kind, at(job, 1))).map((v, i) => [i, v])).slice()) {
          [k, cell] = iter(it238);
          call(items, "append", _poly(comp(cell, function (p, out) { out.push([add(x, mul(at(p, 0), w)), add(20.0, mul(at(p, 1), h))]); }), ((num(k) < num(at(job, 0))) ? FILL : PALE)));
        }
        if ((num(at(job, 2)) > num(0))) {
          call(items, "append", call(D_, "_text", div(add(add(start, x), w), 2.0), add(add(20.0, h), 26), 18, mod("%d/%d", [at(job, 2), at(job, 1)])));
        }
        if (Array.isArray(x)) x.push(...iter(add(w, ((num(at(job, 2)) >= num(0)) ? 28.0 : 14.0))));
        else x = add(x, add(w, ((num(at(job, 2)) >= num(0)) ? 28.0 : 14.0)));
        if ((num(at(job, 2)) >= num(0))) {
          start = x;
        }
      }
      return call(D_, "_scene", add(sub(x, 28.0), 20.0), add(add(20.0, h), (iter(comp(jobs, function (j, out) { out.push((num(at(j, 2)) > num(0))); })).some(truthy) ? 40 : 20)), items);
    }
    function _draw_blocks(a, b, c, label) {
      let D_, u, v, x0, y0, items, i, k, x, y, j;
      if (((num(pick([a, b, c], null, -1, undefined)) < num(1)) || (num(pick([a, b, c], null, 1, undefined)) > num(9)))) {
        return null;
      }
      D_ = _mods();
      u = pick([60.0, div(300.0, pick([add(a, mul(0.5, b)), add(c, mul(0.5, b))], null, 1, undefined))], null, -1, undefined);
      v = mul(0.45, u);
      [x0, y0] = iter([20.0, add(add(20.0, mul(b, v)), mul(c, u))]);
      items = [];
      for (const it257 of iter(range(a)).slice()) {
        i = it257;
        for (const it258 of iter(range(c)).slice()) {
          k = it258;
          [x, y] = iter([add(x0, mul(i, u)), sub(y0, mul(k, u))]);
          call(items, "append", _poly([[x, y], [add(x, u), y], [add(x, u), sub(y, u)], [x, sub(y, u)]], "#dbe9fd"));
        }
      }
      for (const it261 of iter(range(a)).slice()) {
        i = it261;
        for (const it262 of iter(range(b)).slice()) {
          j = it262;
          [x, y] = iter([add(add(x0, mul(i, u)), mul(j, v)), sub(sub(y0, mul(c, u)), mul(j, v))]);
          call(items, "append", _poly([[x, y], [add(x, u), y], [add(add(x, u), v), sub(y, v)], [add(x, v), sub(y, v)]], PALE));
        }
      }
      for (const it265 of iter(range(b)).slice()) {
        j = it265;
        for (const it266 of iter(range(c)).slice()) {
          k = it266;
          [x, y] = iter([add(add(x0, mul(a, u)), mul(j, v)), sub(sub(y0, mul(k, u)), mul(j, v))]);
          call(items, "append", _poly([[x, y], [add(x, v), sub(y, v)], [add(x, v), sub(sub(y, v), u)], [x, sub(y, u)]], "#b9d3f8"));
        }
      }
      if (truthy(label)) {
        call(items, "append", call(D_, "_text", add(x0, div(u, 2.0)), add(y0, 20), 15, label));
      }
      return call(D_, "_scene", add(add(40.0, mul(a, u)), mul(b, v)), add(y0, 30.0), items);
    }
    exports.INK = INK;
    exports.FILL = FILL;
    exports.PALE = PALE;
    exports._N = _N;
    exports._NOT = _NOT;
    exports._PAINT = _PAINT;
    exports._mods = _mods;
    exports._shape = _shape;
    exports._gcd = _gcd;
    exports._fractions = _fractions;
    exports._grid = _grid;
    exports._blocks = _blocks;
    exports._shares = _shares;
    exports.read = read;
    exports.wants = wants;
    exports.refuse = refuse;
    exports.build = build;
    exports._poly = _poly;
    exports._draw_grid = _draw_grid;
    exports._cells = _cells;
    exports._draw_shares = _draw_shares;
    exports._draw_blocks = _draw_blocks;
  })(Q);

  /* ================ services/figure_sets.py ================ */
  (function (exports) {
    let FAR, _NUMB, _RELS, EMPTY, WHOLE;
    FAR = 1000000000.0;
    _NUMB = "-?\\d+(?:[.,]\\d+)?(?:\\s*/\\s*\\d+)?";
    _RELS = ["=", "<", ">", "<=", ">="];
    EMPTY = "T\u1eadp nghi\u1ec7m (t\u1eadp h\u1ee3p) n\u00e0y r\u1ed7ng: kh\u00f4ng c\u00f3 s\u1ed1 n\u00e0o tr\u00ean tr\u1ee5c s\u1ed1 th\u1ecfa m\u00e3n.";
    WHOLE = "M\u1ecdi s\u1ed1 th\u1ef1c \u0111\u1ec1u th\u1ecfa m\u00e3n: c\u1ea3 tr\u1ee5c s\u1ed1 \u0111\u01b0\u1ee3c t\u00f4 \u0111\u1eadm.";
    function _more() {
      let figure_more;
      figure_more = M;
      return figure_more;
    }
    function _val(s) {
      let a, b;
      s = call(re.sub("\\s", "", s), "replace", ",", ".");
      if ((has(s, "/"))) {
        [a, b] = iter(call(s, "split", "/"));
        return (truthy(pyfloat(b)) ? div(pyfloat(a), pyfloat(b)) : 0.0);
      }
      return pyfloat(s);
    }
    function _spans(test, marks) {
      let cells, i, lo, hi, mid, out_, c;
      marks = sorted(marks, null);
      cells = [];
      if (!truthy(marks)) {
        return (truthy(test(0.0)) ? [[(-num(FAR)), FAR, false, false]] : []);
      }
      for (const it42 of iter(range(add(iter(marks).length, 1))).slice()) {
        i = it42;
        lo = (truthy(i) ? at(marks, sub(i, 1)) : (-num(FAR)));
        hi = ((num(i) < num(iter(marks).length)) ? at(marks, i) : FAR);
        mid = (truthy(and(i, () => (num(i) < num(iter(marks).length)))) ? div(add(lo, hi), 2.0) : (!truthy(i) ? sub(hi, 1.0) : add(lo, 1.0)));
        if (truthy(test(mid))) {
          call(cells, "append", [lo, hi, false, false]);
        }
        if (truthy(and((num(i) < num(iter(marks).length)), () => test(at(marks, i))))) {
          call(cells, "append", [at(marks, i), at(marks, i), true, true]);
        }
      }
      out_ = [];
      for (const it51 of iter(cells).slice()) {
        c = it51;
        if (truthy(and(out_, () => and((eq(at(at(out_, (-1)), 1), at(c, 0))), () => or(at(at(out_, (-1)), 3), () => at(c, 2)))))) {
          { const tmp53 = iter([at(c, 1), at(c, 3)]);
            put(at(out_, (-1)), 1, tmp53[0]);
            put(at(out_, (-1)), 3, tmp53[1]);
          }
        } else {
          call(out_, "append", iter(c).slice());
        }
      }
      return comp(out_, function (c, out) { out.push([at(c, 0), at(c, 1), at(c, 2), at(c, 3)]); });
    }
    function _holds(rel, v) {
      if ((v === null)) {
        return false;
      }
      if ((rel === "=")) {
        return (num(Math.abs(num(v))) < num(1e-05));
      }
      if ((rel === "<")) {
        return (num(v) < num((-1e-05)));
      }
      if ((rel === ">")) {
        return (num(v) > num(1e-05));
      }
      return ((rel === "<=") ? (num(v) < num(1e-05)) : (num(v) > num((-1e-05))));
    }
    function _relations(raw) {
      let M_, out_, toks, at_, k, i, left, right, a, b;
      M_ = _more();
      out_ = [];
      for (const it75 of iter(call(M_, "runs", raw)).slice()) {
        toks = it75;
        at_ = comp(iter(toks).map((v, i) => [i, v]), function ([i, t], out) { if (!(has(_RELS, t))) return; out.push(i); });
        if ((!truthy(at_) || (!has(toks, "x")) || (has(toks, "y")) || (has(toks, "?")))) {
          continue;
        }
        for (const it79 of iter(iter(at_).map((v, i) => [i, v])).slice()) {
          [k, i] = iter(it79);
          left = slice(toks, (truthy(k) ? add(at(at_, sub(k, 1)), 1) : 0), i);
          right = slice(toks, add(i, 1), ((num(add(k, 1)) < num(iter(at_).length)) ? at(at_, add(k, 1)) : iter(toks).length));
          [a, b] = iter([_whole(left, (k === 0)), _whole(right, false)]);
          if (((a === null) || (b === null))) {
            return [];
          }
          call(out_, "append", [["-", a, b], at(toks, i)]);
        }
      }
      return out_;
    }
    function _whole(toks, tail) {
      let M_, cut, p, node;
      M_ = _more();
      for (const it92 of iter(range((truthy(tail) ? iter(toks).length : 1))).slice()) {
        cut = it92;
        p = new (M_._Parser)(slice(toks, cut, null));
        try {
          node = call(p, "expr");
        } catch (err) {
          if (!(err instanceof Error)) throw err;
          node = null;
        }
        if (((node !== null) && (eq(p.i, sub(iter(toks).length, cut))))) {
          return node;
        }
      }
      return null;
    }
    function _marks(node) {
      let M_, spots, lo, hi, steps, nodes, one, r, near;
      M_ = _more();
      spots = [];
      for (const it107 of iter([[(-60.0), 60.0, 4800], [(-1000.0), 1000.0, 2000]]).slice()) {
        [lo, hi, steps] = iter(it107);
        nodes = add(add([node], comp(call(M_, "_find", node, ["/"], []), function (k, out) { out.push(at(k, 2)); })), comp(call(M_, "_find", node, ["sqrt", "ln", "log"], []), function (k, out) { out.push(at(k, 1)); }));
        for (const it109 of iter(nodes).slice()) {
          one = it109;
          for (const it110 of iter(call(M_, "_roots", ((one) => function (x) { return call(M_, "value", one, x); })(one), lo, hi, steps)).slice()) {
            r = it110;
            near = div(pyfloat(math.floor(add(mul(r, 720720.0), 0.5))), 720720.0);
            r = (((num(Math.abs(num(sub(near, r)))) < num(1e-06)) && (num(Math.abs(num(or(call(M_, "value", one, near), () => 0.0)))) < num(1e-07))) ? near : r);
            if (iter(comp(spots, function (q, out) { out.push((num(Math.abs(num(sub(r, q)))) > num(0.0001))); })).every(truthy)) {
              call(spots, "append", r);
            }
          }
        }
      }
      return spots;
    }
    function _by_relations(raw) {
      let M_, rels, plain_one, chain, either, spots, node, _rel, r;
      M_ = _more();
      rels = _relations(raw);
      if (!truthy(rels)) {
        return null;
      }
      plain_one = ((iter(rels).length === 1) && (eq(at(at(at(rels, 0), 0), 1), ["x"])) && (has(["n", "neg"], at(at(at(at(rels, 0), 0), 2), 0))));
      chain = ((iter(rels).length === 2) && (eq(at(at(at(rels, 0), 0), 2), ["x"])) && (eq(at(at(at(rels, 1), 0), 1), ["x"])));
      if (truthy(or(and(plain_one, () => (at(at(rels, 0), 1) !== "=")), () => and(chain, () => !truthy(re.search("\\bso\\s+(?:tu\\s+nhien|nguyen)", raw)))))) {
        return null;
      }
      either = (truthy(re.search("\\bhoac\\b", raw)) && (num(iter(rels).length) > num(1)));
      spots = [];
      for (const it129 of iter(rels).slice()) {
        [node, _rel] = iter(it129);
        for (const it130 of iter(_marks(node)).slice()) {
          r = it130;
          if (iter(comp(spots, function (q, out) { out.push((num(Math.abs(num(sub(r, q)))) > num(0.0001))); })).every(truthy)) {
            call(spots, "append", r);
          }
        }
      }
      function test(x) {
        let got;
        got = comp(rels, function ([node, rel], out) { out.push(_holds(rel, call(M_, "value", node, x))); });
        return (truthy(either) ? iter(got).some(truthy) : iter(got).every(truthy));
      }
      return _spans(test, spots);
    }
    function _inside(part, x) {
      return and(or((num(at(part, 0)) < num(x)), () => and(at(part, 2), () => (eq(x, at(part, 0))))), () => or((num(x) < num(at(part, 1))), () => and(at(part, 3), () => (eq(x, at(part, 1))))));
    }
    function _operation(raw) {
      let t, got, m, marks, p, v, minus, a, b, first;
      t = call(call(call(raw, "replace", "\\infty", "\u221e"), "replace", "\u2212", "-"), "replace", "\u2013", "-");
      got = [];
      for (const it148 of iter(re.finditer(add(add(add(add("([\\[(])\\s*(?:(", _NUMB), ")|-\\s*\\u221e)\\s*;\\s*(?:("), _NUMB), ")|\\+?\\s*\\u221e)\\s*([\\])])"), t)).slice()) {
        m = it148;
        call(got, "append", [(truthy(call(m, "group", 2)) ? _val(call(m, "group", 2)) : (-num(FAR))), (truthy(call(m, "group", 3)) ? _val(call(m, "group", 3)) : FAR), (call(m, "group", 1) === "["), (call(m, "group", 4) === "]")]);
      }
      if (iter(comp(got, function (p, out) { out.push((num(at(p, 0)) > num(at(p, 1)))); })).some(truthy)) {
        return null;
      }
      marks = [];
      for (const it153 of iter(got).slice()) {
        p = it153;
        for (const it154 of iter([at(p, 0), at(p, 1)]).slice()) {
          v = it154;
          if (((num(Math.abs(num(v))) < num(FAR)) && (!has(marks, v)))) {
            call(marks, "append", v);
          }
        }
      }
      if (truthy(and(got, () => re.search("phan\\s+bu|\\bC_?\\s*R\\b|\\bR\\s*\\\\\\s*[\\[(A-Z]", t)))) {
        return [_spans(function (x) { return !(iter(comp(got, function (p, out) { out.push(_inside(p, x)); })).some(truthy)); }, marks), marks];
      }
      if ((num(iter(got).length) < num(2))) {
        return null;
      }
      if (truthy(re.search("\\u2229|\\\\cap\\b|\\bgiao\\b", t))) {
        return [_spans(function (x) { return iter(comp(got, function (p, out) { out.push(_inside(p, x)); })).every(truthy); }, marks), marks];
      }
      if (truthy(re.search("\\u222a|\\\\cup\\b|\\bhop\\s+(?:cua|hai)\\b|\\bA\\s+hop\\s+B\\b", t))) {
        return [_spans(function (x) { return iter(comp(got, function (p, out) { out.push(_inside(p, x)); })).some(truthy); }, marks), marks];
      }
      minus = re.search("\\b([A-Z])\\s*(?:\\\\setminus|\\\\)\\s*([A-Z])\\b|\\bhieu\\b", t);
      if (truthy(or(minus, () => re.search("[\\])]\\s*\\\\\\s*[\\[(]", t)))) {
        [a, b] = iter([at(got, 0), at(got, 1)]);
        if (truthy(and(minus, () => call(minus, "group", 1)))) {
          first = re.search("\\b([A-Z])\\s*=\\s*[\\[(]", t);
          if (truthy(and(first, () => (eq(call(first, "group", 1), call(minus, "group", 2)))))) {
            [a, b] = iter([b, a]);
          }
        }
        return [_spans(function (x) { return and(_inside(a, x), () => !truthy(_inside(b, x))); }, marks), marks];
      }
      return null;
    }
    function _whole_numbers(raw, parts) {
      let m, natural, kind, out_, p, lo, hi, k;
      m = re.search("\\bso\\s+(tu\\s+nhien|nguyen)(\\s+am|\\s+duong)?\\b|\\bx\\s*(?:\\u2208|thuoc|\\\\in)\\s*([NZ])\\b", raw);
      if ((!truthy(m) || !truthy(parts))) {
        return null;
      }
      natural = ((call(m, "group", 3) === "N") || (truthy(call(m, "group", 1)) && (slice(call(m, "group", 1), null, 2) === "tu")));
      kind = call(or(call(m, "group", 2), () => ""), "strip");
      out_ = [];
      for (const it184 of iter(parts).slice()) {
        p = it184;
        lo = pick([at(p, 0), (truthy(natural) ? 0.0 : (-num(FAR))), ((kind === "duong") ? 1.0 : (-num(FAR)))], null, 1, undefined);
        hi = pick([at(p, 1), ((kind === "am") ? (-1.0) : FAR)], null, -1, undefined);
        if ((num(lo) <= num((-num(FAR))))) {
          lo = sub(hi, 8);
        }
        if ((num(hi) >= num(FAR))) {
          hi = add(lo, 8);
        }
        k = math.ceil(lo);
        while (((num(k) <= num(hi)) && (num(iter(out_).length) < num(40)))) {
          if (truthy(and(_inside(p, pyfloat(k)), () => (!has(out_, pyfloat(k)))))) {
            call(out_, "append", pyfloat(k));
          }
          k = add(k, 1);
        }
      }
      return sorted(out_, null);
    }
    function label(v) {
      let M_, q, square;
      M_ = _more();
      if ((num(Math.abs(num(sub(mul(v, 10), math.floor(add(mul(v, 10), 0.5)))))) < num(1e-06))) {
        return call(call(M_, "fmt", v), "replace", ".", ",");
      }
      for (const it204 of iter(range(2, 13)).slice()) {
        q = it204;
        if ((num(Math.abs(num(sub(mul(v, q), math.floor(add(mul(v, q), 0.5)))))) < num(1e-06))) {
          return mod("%d/%d", [math.floor(add(mul(v, q), 0.5)), q]);
        }
      }
      square = mul(v, v);
      if (((num(Math.abs(num(sub(square, math.floor(add(square, 0.5)))))) < num(0.0001)) && (num(square) < num(1000)))) {
        return add(((num(v) < num(0)) ? "-" : ""), mod("\u221a%d", math.floor(add(square, 0.5))));
      }
      return call(call(M_, "fmt", v), "replace", ".", ",");
    }
    function solve(raw) {
      let M_, marks, done, parts, simple, dots, lone, note;
      M_ = _more();
      marks = [];
      done = _operation(raw);
      if (truthy(done)) {
        [parts, marks] = iter(done);
      } else {
        parts = _by_relations(raw);
        if ((parts === null)) {
          simple = call(M_, "_intervals", raw);
          dots = _whole_numbers(raw, simple);
          if (!truthy(dots)) {
            return null;
          }
          return new Map([["parts", []], ["dots", dots], ["marks", []], ["note", ""]]);
        }
      }
      dots = _whole_numbers(raw, parts);
      if ((dots !== null)) {
        return new Map([["parts", []], ["dots", dots], ["marks", []], ["note", (truthy(dots) ? "" : EMPTY)]]);
      }
      lone = comp(parts, function (p, out) { if (!(eq(at(p, 0), at(p, 1)))) return; out.push(at(p, 0)); });
      parts = comp(parts, function (p, out) { if (!(!eq(at(p, 0), at(p, 1)))) return; out.push(p); });
      note = (truthy(or(parts, () => lone)) ? "" : EMPTY);
      if (truthy(and(parts, () => and((num(at(at(parts, 0), 0)) <= num((-num(FAR)))), () => (num(at(at(parts, 0), 1)) >= num(FAR)))))) {
        note = WHOLE;
      }
      return new Map([["parts", parts], ["dots", lone], ["marks", (!truthy(parts) ? marks : [])], ["note", note]]);
    }
    function fault(raw) {
      let m;
      m = re.search(add(add(add(add("[\\[(]\\s*(", _NUMB), ")\\s*;\\s*("), _NUMB), ")\\s*[\\])]"), call(raw, "replace", "\u2212", "-"));
      if (truthy(and(m, () => and(re.search("truc\\s*so", raw), () => (num(_val(call(m, "group", 1))) > num(_val(call(m, "group", 2)))))))) {
        return mod("Kho\u1ea3ng, \u0111o\u1ea1n ph\u1ea3i vi\u1ebft s\u1ed1 nh\u1ecf tr\u01b0\u1edbc, s\u1ed1 l\u1edbn sau. Em xem l\u1ea1i %s.", call(m, "group", 0));
      }
      return "";
    }
    function jumps(raw) {
      let m, a, n, d, b;
      if (!truthy(re.search("tia\\s*so|truc\\s*so", raw))) {
        return [];
      }
      m = re.search("\\btu\\s+(?:so\\s+)?(\\d+)[^.;\\d]{0,20}nhay\\s+(?:lui\\s+)?(\\d+)\\s+(?:buoc|lan)[^.;\\d]{0,20}(?:moi\\s+(?:buoc|lan)\\s+)(?:nhay\\s+)?(\\d+)", raw);
      if (truthy(m)) {
        [a, n, d] = iter([pyfloat(call(m, "group", 1)), Math.trunc(pyfloat(call(m, "group", 2))), mul(pyfloat(call(m, "group", 3)), (truthy(re.search("nhay\\s+lui|\\blui\\b", raw)) ? (-1.0) : 1.0))]);
        return ((num(0) < num(n) && num(n) <= num(12)) ? comp(range(n), function (i, out) { out.push([add(a, mul(d, i)), add(a, mul(d, add(i, 1)))]); }) : []);
      }
      m = re.search("phep\\s+(?:tinh|cong|tru)\\s*:?\\s*(\\d+)\\s*([-+\\u2212\\u2013])\\s*(\\d+)", raw);
      if (truthy(m)) {
        [a, b] = iter([pyfloat(call(m, "group", 1)), pyfloat(call(m, "group", 3))]);
        return [[a, ((call(m, "group", 2) === "+") ? add(a, b) : sub(a, b))]];
      }
      return [];
    }
    exports.FAR = FAR;
    exports._NUMB = _NUMB;
    exports._RELS = _RELS;
    exports.EMPTY = EMPTY;
    exports.WHOLE = WHOLE;
    exports._more = _more;
    exports._val = _val;
    exports._spans = _spans;
    exports._holds = _holds;
    exports._relations = _relations;
    exports._whole = _whole;
    exports._marks = _marks;
    exports._by_relations = _by_relations;
    exports._inside = _inside;
    exports._operation = _operation;
    exports._whole_numbers = _whole_numbers;
    exports.label = label;
    exports.solve = solve;
    exports.fault = fault;
    exports.jumps = jumps;
  })(Z);

  /* ================ services/figure_plot.py ================ */
  (function (exports) {
    let _N, _PARAM, _SUBS, _WORDS;
    _N = "-?\\d+(?:[.,]\\d+)?(?:\\s*/\\s*\\d+)?";
    function _more() {
      let figure_more;
      figure_more = M;
      return figure_more;
    }
    function _val(s) {
      let a, b;
      s = call(call(re.sub("\\s", "", s), "replace", ",", "."), "replace", "\u2212", "-");
      if ((has(s, "/"))) {
        [a, b] = iter(call(s, "split", "/"));
        return (truthy(pyfloat(b)) ? div(pyfloat(a), pyfloat(b)) : 0.0);
      }
      return pyfloat(s);
    }
    function _num(v) {
      if ((num(Math.abs(num(sub(v, math.floor(add(v, 0.5)))))) < num(1e-09))) {
        return mod("(%d)", math.floor(add(v, 0.5)));
      }
      return mod("(%s)", _long(v));
    }
    function _long(v) {
      let sign, a, whole, rest, digits;
      [sign, a] = iter([((num(v) < num(0)) ? "-" : ""), Math.abs(num(v))]);
      whole = math.floor(a);
      rest = math.floor(add(mul(sub(a, whole), 1000000), 0.5));
      if ((num(rest) >= num(1000000))) {
        [whole, rest] = iter([add(whole, 1), 0]);
      }
      digits = mod("%d", rest);
      return add(add(add(add(sign, mod("%d", whole)), "."), mul("0", sub(6, iter(digits).length))), digits);
    }
    function _swap(text, letter, v) {
      let near;
      near = add(add("(?:(?<=[-+*/^(=\\d])|(?<=[-+*/^(=\\d] ))", letter), "(?=\\s*(?:[-+*/^)x(,.;]|$|\\s))");
      return re.sub(near, _num(v), text);
    }
    _PARAM = add(add("(?:v\u1edbi|khi|bi\u1ebft|cho|voi|biet|h\u1ec7\\s*s\u1ed1(?:\\s*t\u1ec9\\s*l\u1ec7)?(?:\\s+l\u00e0)?)\\s+([a-wA-W])\\s*=\\s*(", _N), ")(?![\\d.,]*[a-zA-Z(])");
    function _param(text) {
      let m, out_;
      m = re.search(_PARAM, text);
      if ((!truthy(m) || !truthy(re.search(add("(?:\\by|[fgh]\\s*'?\\s*\\(\\s*x\\s*\\))\\s*=[^.;\\n]*", call(m, "group", 1)), text)))) {
        return text;
      }
      out_ = _swap(add(add(slice(text, null, call(m, "start")), " "), slice(text, call(m, "end"), null)), call(m, "group", 1), _val(call(m, "group", 2)));
      return out_;
    }
    function _through(text) {
      let M_, m, letters, ch, at_, x0, y0, got, v, toks, node;
      M_ = _more();
      m = re.search("\\by\\s*=\\s*([^.;:\\n]*?)(?=\\s*(?:\u0111i\\s+)?qua\\s|\\s+(?:bi\u1ebft|sao)\\s|[.;:\\n]|$)", text);
      if ((!truthy(m) || !truthy(re.search("qua\\s+(?:\u0111i\u1ec3m\\s+)?[A-Z]?\\s*\\(", text)))) {
        return text;
      }
      letters = [];
      for (const it73 of iter(re.findall("(?<![A-Za-z\\u00c0-\\u1ef9])([a-w])(?=x|[^A-Za-z\\u00c0-\\u1ef9]|$)", call(m, "group", 1))).slice()) {
        ch = it73;
        if (((!has(letters, ch)) && (ch !== "e"))) {
          call(letters, "append", ch);
        }
      }
      at_ = re.search(add(add(add(add("qua\\s+(?:\u0111i\u1ec3m\\s+)?[A-Z]?\\s*\\(\\s*(", _N), ")\\s*[;,]\\s*("), _N), ")\\s*\\)"), text);
      if (((iter(letters).length !== 1) || !truthy(at_))) {
        return text;
      }
      [x0, y0, got] = iter([_val(call(at_, "group", 1)), _val(call(at_, "group", 2)), []]);
      for (const it80 of iter([0.0, 1.0, 2.0]).slice()) {
        v = it80;
        toks = call(M_, "runs", _swap(add("y = ", call(m, "group", 1)), at(letters, 0), v));
        node = (truthy(and(toks, () => and((eq(slice(at(toks, 0), null, 2), ["y", "="])), () => (!has(at(toks, 0), "?"))))) ? call(M_, "parse", slice(at(toks, 0), 2, null)) : null);
        call(got, "append", (truthy(node) ? call(M_, "value", node, x0) : null));
      }
      if ((iter(comp(got, function (v, out) { out.push((v === null)); })).some(truthy) || (num(Math.abs(num(add(sub(at(got, 2), mul(2, at(got, 1))), at(got, 0))))) > num(1e-09)) || (num(Math.abs(num(sub(at(got, 1), at(got, 0))))) < num(1e-09)))) {
        return text;
      }
      return add(add(slice(text, null, call(m, "start")), _swap(call(m, "group", 0), at(letters, 0), div(sub(y0, at(got, 0)), sub(at(got, 1), at(got, 0))))), slice(text, call(m, "end"), null));
    }
    function _close(s, i) {
      let depth, k;
      depth = 0;
      for (const it92 of iter(range(i, iter(s).length)).slice()) {
        k = it92;
        if ((at(s, k) === "(")) {
          depth = add(depth, 1);
        } else {
          if ((at(s, k) === ")")) {
            depth = sub(depth, 1);
            if ((depth === 0)) {
              return k;
            }
          }
        }
      }
      return (-1);
    }
    function _composed(text) {
      let known, m, asks, out_, a, _round, end, inner, body, lead;
      known = new Map([]);
      for (const it105 of iter(re.finditer("(?<![A-Za-z'])([fgh])\\s*\\(\\s*x\\s*\\)\\s*=\\s*([^,;\\n]*?)(?=\\s*(?:[,;\\n]|\\.(?:\\s|$)|v\u00e0\\s|$))", text)).slice()) {
        m = it105;
        if (((!has(known, call(m, "group", 1))) && (has(call(m, "group", 2), "x")) && !truthy(re.search("[fgh]\\s*\\(|[\\u00c0-\\u1ef9]|=", call(m, "group", 2))))) {
          put(known, call(m, "group", 1), call(call(m, "group", 2), "strip"));
        }
      }
      if (!truthy(known)) {
        return text;
      }
      asks = re.findall("y\\s*=\\s*([^,;\\n]*?[fgh]\\s*\\([^,;\\n]*?)(?=\\s*(?:[,;\\n]|\\.(?:\\s|$)|v\u00e0\\s|tr\u00ean\\s|c\u00f9ng\\s|$))", text);
      asks = comp(asks, function (a, out) { if (!iter(comp(known, function (k, out) { out.push(re.search(add(add("(?<![A-Za-z])", k), "\\s*\\("), a)); })).some(truthy)) return; out.push(a); });
      if ((!truthy(asks) || iter(comp(asks, function (a, out) { out.push(re.match("^[fgh]\\s*\\(\\s*x\\s*\\)$", call(a, "strip"))); })).every(truthy))) {
        return text;
      }
      out_ = [];
      for (const it115 of iter(asks).slice()) {
        a = it115;
        for (const it116 of iter(range(4)).slice()) {
          _round = it116;
          m = re.search("(?<![A-Za-z])([fgh])\\s*\\(", a);
          if ((!truthy(m) || (!has(known, call(m, "group", 1))))) {
            break;
          }
          end = _close(a, sub(call(m, "end"), 1));
          if ((num(end) < num(0))) {
            return text;
          }
          inner = slice(a, call(m, "end"), end);
          body = re.sub("(?<![A-Za-z])x(?![A-Za-z])|(?<=\\d)x", ((inner) => function (k) { return add(add("(", inner), ")"); })(inner), at(known, call(m, "group", 1)));
          a = add(add(add(add(slice(a, null, call(m, "start")), "("), body), ")"), slice(a, add(end, 1), null));
        }
        call(out_, "append", add("y = ", a));
      }
      lead = call(" ", "join", comp(slice(re.findall("\u0111\u1ed3\\s*th\u1ecb|b\u1ea3ng\\s*bi\u1ebfn\\s*thi\u00ean|di\u1ec7n\\s*t\u00edch|gi\u1edbi\\s*h\u1ea1n", text), null, 2), function (w, out) { out.push(w); }));
      return add(add(or(lead, () => "\u0111\u1ed3 th\u1ecb"), " "), call(" ; ", "join", out_));
    }
    _SUBS = "\u2080\u2081\u2082\u2083\u2084\u2085\u2086\u2087\u2088\u2089";
    _WORDS = new Map([["m\u1ed9t", "1"], ["hai", "2"], ["ba", "3"], ["b\u1ed1n", "4"], ["n\u0103m", "5"], ["s\u00e1u", "6"], ["b\u1ea3y", "7"], ["t\u00e1m", "8"], ["ch\u00edn", "9"], ["m\u01b0\u1eddi", "10"], ["x", "x"], ["c\u1ed9ng", "+"], ["tr\u1eeb", "-"], ["nh\u00e2n", "*"], ["chia", "/"], ["ph\u1ea7n", "/"], ["\u00e2m", "-"], ["m\u0169", "^"], ["b\u00ecnh", "^2"], ["l\u1eadp", "^3"]]);
    function _spoken(t) {
      let m, out_, seen, words, i, w, said;
      m = re.search("\\by\\s+b\u1eb1ng\\s+((?:[a-z\u00e0-\u1ef9]+|\\d+(?:,\\d+)?)(?:\\s+(?:[a-z\u00e0-\u1ef9]+|\\d+(?:,\\d+)?))*)", t);
      if (!truthy(m)) {
        return t;
      }
      [out_, seen] = iter([[], 0]);
      words = call(call(m, "group", 1), "split");
      for (const it145 of iter(iter(words).map((v, i) => [i, v])).slice()) {
        [i, w] = iter(it145);
        if (truthy(and((has(["ph\u01b0\u01a1ng", "l\u1ea7n"], w)), () => out_))) {
          continue;
        }
        if (((!has(_WORDS, w)) && !truthy(re.match("\\d", w)))) {
          break;
        }
        call(out_, "append", ((has(_WORDS, w)) ? at(_WORDS, w) : w));
        seen = add(i, 1);
      }
      said = call("", "join", out_);
      if (truthy(or((!has(said, "x")), () => re.search("[-+*/^]$", said)))) {
        return t;
      }
      return add(add(add(add(add(slice(t, null, call(m, "start")), "y = "), said), " "), call(" ", "join", slice(words, seen, null))), slice(t, call(m, "end"), null));
    }
    function _from_tops(t) {
      let n, a, b, p, u, q, v, k;
      n = add(add(add(add("\\s*(?:l\u00e0\\s*|t\u1ea1i\\s*|\u0111i\u1ec3m\\s*)*[A-Z]?\\s*\\(\\s*(", _N), ")\\s*[;,]\\s*("), _N), ")\\s*\\)");
      [a, b] = iter([re.search(add("c\u1ef1c\\s*\u0111\u1ea1i", n), t), re.search(add("c\u1ef1c\\s*ti\u1ec3u", n), t)]);
      if (truthy(or(!truthy(a), () => or(!truthy(b), () => or(!truthy(re.search("b\u1eadc\\s*(?:ba|3)\\b", t)), () => re.search("\\by\\s*=[^.;\\n]*x\\s*\\^", t)))))) {
        return t;
      }
      [p, u, q, v] = iter([_val(call(a, "group", 1)), _val(call(a, "group", 2)), _val(call(b, "group", 1)), _val(call(b, "group", 2))]);
      if (((num(Math.abs(num(sub(p, q)))) < num(1e-09)) || (num(u) <= num(v)))) {
        return t;
      }
      function g(x) {
        return add(sub(div(mul(mul(x, x), x), 3.0), div(mul(mul(add(p, q), x), x), 2.0)), mul(mul(p, q), x));
      }
      k = div(sub(u, v), sub(g(p), g(q)));
      return mod("V\u1ebd \u0111\u1ed3 th\u1ecb y = %s*x^3 + %s*x^2 + %s*x + %s", [_num(div(k, 3.0)), _num(div(mul((-num(k)), add(p, q)), 2.0)), _num(mul(mul(k, p), q)), _num(sub(u, mul(k, g(p))))]);
    }
    function story(text) {
      let t, money, first, then, a, b, d, run, v, far, h, w, half, high;
      t = str(or(text, () => ""));
      if (truthy(re.search("\\b[yst]\\s*=\\s*[^,;\\n]*[xt]\\b", t))) {
        return ["", ""];
      }
      money = "(\\d[\\d .]*\\d|\\d+)\\s*(ngh\u00ecn\\s+)?(?:\u0111\u1ed3ng|\u0111\\b|VND|VN\u0110)";
      first = re.search(add("(?:(\\d+)\\s*)?km\\s+\u0111\u1ea7u(?:\\s+ti\u00ean)?\\s*(?:l\u00e0\\s+|gi\u00e1\\s+|c\u00f3\\s+gi\u00e1\\s+|:\\s*)*", money), t, "i");
      if (truthy(and(first, () => re.search("\u0111\u1ed3\\s*th\u1ecb", t, "i")))) {
        then = re.search(add("(?:t\u1eeb\\s+km\\s+th\u1ee9|m\u1ed7i\\s+km\\s+(?:ti\u1ebfp|sau|c\u00f2n)|(?:c\u00e1c|nh\u1eefng)\\s+km\\s+(?:ti\u1ebfp|sau|c\u00f2n)|sau\\s+\u0111\u00f3|ti\u1ebfp\\s+theo)[^.;]*?", money), slice(t, call(first, "end"), null), "i");
        if (truthy(then)) {
          function cost(m, i) {
            let v;
            v = pyfloat(re.sub("[ .]", "", call(m, "group", i)));
            return (truthy(call(m, "group", add(i, 1))) ? v : div(v, 1000.0));
          }
          [a, b, d] = iter([cost(first, 2), cost(then, 1), pyfloat(or(call(first, "group", 1), () => 1))]);
          return [mod("V\u1ebd \u0111\u1ed3 th\u1ecb y = %s khi 0 < x <= %s v\u00e0 y = %sx + %s khi %s < x <= %s", [_long(a), _long(d), _long(b), _num(sub(a, mul(b, d))), _long(d), _long(add(d, 4))]), mod("Tr\u1ee5c ngang x l\u00e0 qu\u00e3ng \u0111\u01b0\u1eddng (km), tr\u1ee5c \u0111\u1ee9ng y l\u00e0 s\u1ed1 ti\u1ec1n (ngh\u00ecn \u0111\u1ed3ng). Sau %d km \u0111\u1ea7u: y = %sx %s %s.", [d, _brief(b), ((num(sub(a, mul(b, d))) < num(0)) ? "-" : "+"), _brief(Math.abs(num(sub(a, mul(b, d)))))])];
        }
      }
      run = re.search("(?:v\u1eadn\\s*t\u1ed1c|t\u1ed1c\\s*\u0111\u1ed9)\\s*(?:l\u00e0\\s*|b\u1eb1ng\\s*|kh\u00f4ng\\s+\u0111\u1ed5i\\s*|\u0111\u1ec1u\\s*|trung\\s+b\u00ecnh\\s*)*(\\d+(?:[.,]\\d+)?)\\s*(km\\s*/\\s*(?:h|gi\u1edd)|m\\s*/\\s*(?:s|gi\u00e2y|ph\u00fat))", t, "i");
      if (truthy(and(run, () => and(re.search("\u0111\u1ed3\\s*th\u1ecb", t, "i"), () => and(re.search("qu\u00e3ng\\s*\u0111\u01b0\u1eddng", t, "i"), () => and(re.search("th\u1eddi\\s*gian", t, "i"), () => and((iter(re.findall("\\d+(?:[.,]\\d+)?\\s*(?:km|m)\\s*/", t)).length === 1), () => !truthy(re.search("ngh\u1ec9|quay|ng\u01b0\u1ee3c|c\u00e1ch|\u0111u\u1ed5i|g\u1eb7p|r\u1ed3i", t, "i"))))))))) {
        [v, far] = iter([_val(call(run, "group", 1)), call(call(call(run, "group", 2), "lower"), "startswith", "km")]);
        return [mod("V\u1ebd \u0111\u1ed3 th\u1ecb y = %sx tr\u00ean \u0111o\u1ea1n [0; 5]", _long(v)), mod("Tr\u1ee5c ngang l\u00e0 th\u1eddi gian t (%s), tr\u1ee5c \u0111\u1ee9ng l\u00e0 qu\u00e3ng \u0111\u01b0\u1eddng s (%s): s = %st v\u1edbi t \u2265 0.", [(truthy(far) ? "gi\u1edd" : ((has(call(call(run, "group", 2), "lower"), "ph\u00fat")) ? "ph\u00fat" : "gi\u00e2y")), (truthy(far) ? "km" : "m"), _brief(v)])];
      }
      if (truthy(and(re.search("parabol", t, "i"), () => re.search("c\u1ed5ng|v\u00f2m|c\u1ea7u|h\u1ea7m", t, "i")))) {
        h = re.search("\\bcao\\s*(?:l\u00e0\\s*|b\u1eb1ng\\s*)?(\\d+(?:[.,]\\d+)?)\\s*m\\b", t, "i");
        w = re.search("\\b(?:r\u1ed9ng|c\u00e1ch\\s+nhau|kho\u1ea3ng\\s+c\u00e1ch\\s+(?:gi\u1eefa\\s+)?hai\\s+ch\u00e2n\\s*(?:c\u1ed5ng\\s*)?(?:l\u00e0|b\u1eb1ng)?)\\s*(?:l\u00e0\\s*|b\u1eb1ng\\s*)?(\\d+(?:[.,]\\d+)?)\\s*m\\b", t, "i");
        if (truthy(and(h, () => and(w, () => (num(_val(call(w, "group", 1))) > num(0)))))) {
          [half, high] = iter([div(_val(call(w, "group", 1)), 2.0), _val(call(h, "group", 1))]);
          return [mod("V\u1ebd \u0111\u1ed3 th\u1ecb y = %s*x^2 + %s tr\u00ean \u0111o\u1ea1n [%s; %s]", [_num(div((-num(high)), mul(half, half))), _num(high), _long((-num(half))), _long(half)]), mod("G\u1ed1c O \u0111\u1eb7t \u1edf gi\u1eefa hai ch\u00e2n c\u1ed5ng, \u0111\u01a1n v\u1ecb tr\u00ean hai tr\u1ee5c l\u00e0 m\u00e9t: y = -%sx\u00b2 + %s.", [_brief(div(high, mul(half, half))), _brief(high)])];
        }
      }
      return ["", ""];
    }
    function _brief(v) {
      return call(call(_more(), "fmt", div(math.floor(add(mul(v, 1000), 0.5)), 1000.0)), "replace", ".", ",");
    }
    function prepare(text) {
      let t, m;
      t = _from_tops(_spoken(str(or(text, () => ""))));
      t = re.sub(add(add("log([", _SUBS), "]+)"), function (m) { return add(add("log_", call("", "join", comp(call(m, "group", 1), function (c, out) { out.push(str(call(_SUBS, "index", c))); }))), " "); }, t);
      t = re.sub("gi\u00e1\\s*tr\u1ecb\\s*tuy\u1ec7t\\s*\u0111\u1ed1i\\s*(?:c\u1ee7a\\s*)?(\\([^()]*\\)|x)", "|\\1|", t);
      m = re.search(add(add("(?:\\by\\s+(?:l\u00e0\\s+\u0111\u1ea1i\\s+l\u01b0\u1ee3ng\\s+)?)?t\u1ec9\\s*l\u1ec7\\s*(thu\u1eadn|ngh\u1ecbch)\\s*v\u1edbi\\s*x\\s*(?:theo|v\u1edbi|v\u00e0\\s*c\u00f3)\\s*h\u1ec7\\s*s\u1ed1(?:\\s*t\u1ec9\\s*l\u1ec7)?\\s*(?:l\u00e0\\s*|b\u1eb1ng\\s*)?(?:[a-z]\\s*=\\s*)?(", _N), ")"), t);
      if (truthy(and(m, () => !truthy(re.search("\\by\\s*=", t))))) {
        t = add(add(add(add(slice(t, null, call(m, "start")), "y = "), _num(_val(call(m, "group", 2)))), ((call(m, "group", 1) === "thu\u1eadn") ? "*x" : "/x")), slice(t, call(m, "end"), null));
      }
      m = re.search("ph\u01b0\u01a1ng\\s*tr\u00ecnh\\s*:?\\s*([^=.;\\u00c0-\\u1ef9]*x[^=.;\\u00c0-\\u1ef9]*)=([^=.;\\u00c0-\\u1ef9]*?)\\s*(?:b\u1eb1ng|theo|d\u1ef1a)[^.;]*(?:\u0111\u1ed3\\s*th\u1ecb|h\u00ecnh\\s*h\u1ecdc)", t);
      if (truthy(and(m, () => (!has(add(call(m, "group", 1), call(m, "group", 2)), "y"))))) {
        t = add(add(add("\u0111\u1ed3 th\u1ecb y = ", call(call(m, "group", 1), "strip")), " ; y = "), call(call(m, "group", 2), "strip"));
      }
      t = re.sub("\\)\\s*:\\s*\\((?=[^()]*x)", ")/(", t);
      t = re.sub("(?<=[x\\d)])\\.(?=(?:e\\s*\\^|e\\^|sin|cos|tan|ln|log|x\\b|\\())", "*", t);
      if (!truthy(re.search("(?:\\by|[fghy]\\s*'?\\s*\\(\\s*x\\s*\\))\\s*=", t))) {
        return t;
      }
      if (truthy(re.search("\u0111\u1ea1o\\s*h\u00e0m|f\\s*'\\s*\\(", t))) {
        t = re.sub("(?<![A-Za-z])f\\s*'\\s*\\(\\s*x\\s*\\)\\s*=(?=[^.;]*x)", "y =", t);
      }
      return _composed(_through(_param(t)));
    }
    function _line(m, b) {
      return ["+", ["*", ["n", pyfloat(m)], ["x"]], ["n", pyfloat(b)]];
    }
    function _slope(f, x) {
      let M_, a, b;
      M_ = _more();
      [a, b] = iter([call(M_, "value", f, add(x, 1e-05)), call(M_, "value", f, sub(x, 1e-05))]);
      return (((a !== null) && (b !== null)) ? call(M_, "_snap", div(sub(a, b), 2e-05)) : null);
    }
    function _tangent_at(f, x) {
      let M_, y, k;
      M_ = _more();
      [y, k] = iter([call(M_, "value", f, x), _slope(f, x)]);
      if (((y === null) || (k === null) || (num(Math.abs(num(k))) > num(10000.0)))) {
        return null;
      }
      return _line(k, sub(y, mul(k, x)));
    }
    function _straight(f) {
      let M_, v;
      M_ = _more();
      v = comp([0.0, 1.0, 2.0, (-3.0)], function (x, out) { out.push(call(M_, "value", f, x)); });
      if ((iter(comp(v, function (q, out) { out.push((q === null)); })).some(truthy) || (num(Math.abs(num(add(sub(at(v, 2), mul(2, at(v, 1))), at(v, 0))))) > num(1e-09)) || (num(Math.abs(num(add(sub(at(v, 3), at(v, 0)), mul(3, sub(at(v, 1), at(v, 0))))))) > num(1e-09)))) {
        return null;
      }
      return [sub(at(v, 1), at(v, 0)), at(v, 0)];
    }
    function _tangents(low, funcs, points) {
      let M_, curves, lines, f, xs, slopes, drop, tail, n, m, y0, k, out_, x, line;
      M_ = _more();
      curves = comp(funcs, function (f, out) { if (!truthy(and(call(M_, "uses", f, ["x"]), () => (_straight(f) === null)))) return; out.push(f); });
      lines = comp(funcs, function (f, out) { if (!truthy(and(call(M_, "uses", f, ["x"]), () => (_straight(f) !== null)))) return; out.push(f); });
      if ((!truthy(curves) || !truthy(re.search("tiep\\s*tuyen", low)))) {
        return [[], []];
      }
      [f, xs, slopes, drop] = iter([at(curves, 0), [], [], []]);
      tail = slice(low, call(re.search("tiep\\s*tuyen", low), "start"), null);
      n = "(-?\\s*\\d+(?:[.,]\\d+)?(?:\\s*/\\s*\\d+)?)";
      for (const it268 of iter(re.finditer(add("(?:hoanh\\s*do\\s*(?:x\\s*_?\\s*0?\\s*)?(?:bang|la|=)?|\\b(?:tai|diem)\\s+(?:diem\\s+)?(?:co\\s+)?x\\s*_?\\s*0?\\s*=)\\s*", n), tail)).slice()) {
        m = it268;
        call(xs, "append", _val(call(m, "group", 1)));
        call(drop, "append", at(xs, (-1)));
      }
      m = re.search(add("tung\\s*do\\s*(?:y\\s*_?\\s*0?\\s*)?(?:bang|la|=)?\\s*", n), tail);
      if (truthy(m)) {
        y0 = _val(call(m, "group", 1));
        if (Array.isArray(xs)) xs.push(...iter(slice(call(M_, "_roots", function (x) { return ((call(M_, "value", f, x) === null) ? null : sub(call(M_, "value", f, x), y0)); }, (-20.0), 20.0), null, 3)));
        else xs = add(xs, slice(call(M_, "_roots", function (x) { return ((call(M_, "value", f, x) === null) ? null : sub(call(M_, "value", f, x), y0)); }, (-20.0), 20.0), null, 3));
      }
      m = re.search(add(add(add(add("\\btai\\s+(?:diem\\s+)?(?:[a-z]\\s*)?\\(\\s*", n), "\\s*[;,]\\s*"), n), "\\s*\\)"), tail);
      if (truthy(m)) {
        call(xs, "append", _val(call(m, "group", 1)));
      }
      m = re.search("\\btai\\s+(?:cac\\s+)?(?:diem\\s+)?([a-z])(?![a-z])", tail);
      if (truthy(and(m, () => !truthy(xs)))) {
        if (Array.isArray(xs)) xs.push(...iter(comp(points, function (p, out) { if (!((eq(call(at(p, 0), "lower"), call(m, "group", 1))) && (call(M_, "value", f, at(p, 1)) !== null) && (num(Math.abs(num(sub(call(M_, "value", f, at(p, 1)), at(p, 2))))) < num(1e-06)))) return; out.push(at(p, 1)); })));
        else xs = add(xs, comp(points, function (p, out) { if (!((eq(call(at(p, 0), "lower"), call(m, "group", 1))) && (call(M_, "value", f, at(p, 1)) !== null) && (num(Math.abs(num(sub(call(M_, "value", f, at(p, 1)), at(p, 2))))) < num(1e-06)))) return; out.push(at(p, 1)); }));
      }
      if (truthy(re.search("giao\\s*diem[^.;]{0,40}(?:truc\\s*tung|\\boy\\b)", tail))) {
        call(xs, "append", 0.0);
      }
      if (truthy(re.search("giao\\s*diem[^.;]{0,40}(?:truc\\s*hoanh|\\box\\b)", tail))) {
        if (Array.isArray(xs)) xs.push(...iter(slice(call(M_, "_roots", function (x) { return call(M_, "value", f, x); }, (-20.0), 20.0), null, 4)));
        else xs = add(xs, slice(call(M_, "_roots", function (x) { return call(M_, "value", f, x); }, (-20.0), 20.0), null, 4));
      }
      m = re.search(add("he\\s*so\\s*goc\\s*(?:k\\s*)?(?:bang|la|=)?\\s*", n), tail);
      if (truthy(m)) {
        call(slopes, "append", _val(call(m, "group", 1)));
      }
      if (truthy(and(re.search("song\\s*song", tail), () => lines))) {
        call(slopes, "append", at(_straight(at(lines, 0)), 0));
      }
      if (truthy(and(re.search("vuong\\s*goc", tail), () => and(lines, () => at(_straight(at(lines, 0)), 0))))) {
        call(slopes, "append", div((-1.0), at(_straight(at(lines, 0)), 0)));
      }
      for (const it292 of iter(slopes).slice()) {
        k = it292;
        if (Array.isArray(xs)) xs.push(...iter(comp(slice(call(M_, "_roots", ((k) => function (x) { return (((call(M_, "value", f, add(x, 1e-05)) === null) || (call(M_, "value", f, sub(x, 1e-05)) === null)) ? null : sub(div(sub(call(M_, "value", f, add(x, 1e-05)), call(M_, "value", f, sub(x, 1e-05))), 2e-05), k)); })(k), (-20.0), 20.0), null, 3), function (x, out) { out.push(x); })));
        else xs = add(xs, comp(slice(call(M_, "_roots", ((k) => function (x) { return (((call(M_, "value", f, add(x, 1e-05)) === null) || (call(M_, "value", f, sub(x, 1e-05)) === null)) ? null : sub(div(sub(call(M_, "value", f, add(x, 1e-05)), call(M_, "value", f, sub(x, 1e-05))), 2e-05), k)); })(k), (-20.0), 20.0), null, 3), function (x, out) { out.push(x); }));
      }
      out_ = [];
      for (const it296 of iter(xs).slice()) {
        x = it296;
        line = _tangent_at(f, x);
        if (((line !== null) && iter(comp(add(out_, funcs), function (g, out) { out.push((!eq(line, g))); })).every(truthy))) {
          call(out_, "append", line);
        }
      }
      return [slice(out_, null, 4), drop];
    }
    function _from_points(low, funcs, points) {
      let M_, at_, out_, verts, m, a, b, k, p, up, lines, n, vec, slope, u, v, top, rest, h, x1, y1, x2, y2, x3, y3, d, c;
      M_ = _more();
      at_ = new Map(comp(points, function (p, out) { out.push([call(at(p, 0), "lower"), [at(p, 1), at(p, 2)]]); }));
      [out_, verts] = iter([[], []]);
      m = or(re.search("(?:duong\\s*thang|\\bd\\b)[^.;]{0,24}\\bqua\\s+(?:hai\\s+)?(?:diem\\s+)?([a-z])\\s*\\([^()]*\\)\\s*(?:va|,)\\s*(?:diem\\s+)?([a-z])\\s*\\(", low), () => re.search("duong\\s*thang\\s+([a-z])([a-z])(?![a-z])", low));
      if (truthy(and(m, () => and((has(at_, call(m, "group", 1))), () => and((has(at_, call(m, "group", 2))), () => (!eq(at(at_, call(m, "group", 1)), at(at_, call(m, "group", 2))))))))) {
        [a, b] = iter([at(at_, call(m, "group", 1)), at(at_, call(m, "group", 2))]);
        if ((num(Math.abs(num(sub(at(a, 0), at(b, 0))))) < num(1e-12))) {
          call(verts, "append", at(a, 0));
        } else {
          k = div(sub(at(b, 1), at(a, 1)), sub(at(b, 0), at(a, 0)));
          call(out_, "append", _line(k, sub(at(a, 1), mul(k, at(a, 0)))));
        }
        return [out_, verts];
      }
      m = re.search("duong\\s*thang[^.;]{0,90}?\\bqua\\s+(?:diem\\s+)?([a-z])\\s*\\(", low);
      if (truthy(and(m, () => and((has(at_, call(m, "group", 1))), () => (!has(low, "tiep tuyen")))))) {
        [p, k, up] = iter([at(at_, call(m, "group", 1)), null, false]);
        lines = comp(funcs, function (f, out) { if (!truthy(and(call(M_, "uses", f, ["x"]), () => (_straight(f) !== null)))) return; out.push(f); });
        n = "(-?\\s*\\d+(?:[.,]\\d+)?(?:\\s*/\\s*\\d+)?)";
        vec = re.search(add(add(add(add("(phap\\s*tuyen|chi\\s*phuong)[^()]{0,24}\\(\\s*", n), "\\s*[;,]\\s*"), n), "\\s*\\)"), low);
        slope = re.search(add("he\\s*so\\s*goc\\s*(?:k\\s*)?(?:bang|la|=)?\\s*", n), low);
        if (truthy(vec)) {
          [u, v] = iter([_val(call(vec, "group", 2)), _val(call(vec, "group", 3))]);
          if ((slice(call(vec, "group", 1), null, 1) === "p")) {
            [u, v] = iter([(-num(v)), u]);
          }
          [k, up] = iter([(truthy(u) ? div(v, u) : null), !truthy(u)]);
        } else {
          if (truthy(slope)) {
            k = _val(call(slope, "group", 1));
          } else {
            if (truthy(and(lines, () => re.search("song\\s*song|//", low)))) {
              k = at(_straight(at(lines, 0)), 0);
            } else {
              if (truthy(and(lines, () => re.search("vuong\\s*goc", low)))) {
                up = !truthy(at(_straight(at(lines, 0)), 0));
                k = (truthy(up) ? null : div((-1.0), at(_straight(at(lines, 0)), 0)));
              }
            }
          }
        }
        if (truthy(up)) {
          call(verts, "append", at(p, 0));
        } else {
          if ((k !== null)) {
            call(out_, "append", _line(k, sub(at(p, 1), mul(k, at(p, 0)))));
          }
        }
        return [out_, verts];
      }
      if (truthy(and(re.search("parabol|bac\\s*hai|\\(p\\)", low), () => !(iter(comp(funcs, function (f, out) { out.push(call(M_, "uses", f, ["x"])); })).some(truthy))))) {
        top = re.search("dinh\\s+(?:la\\s+)?([a-z])\\s*\\(", low);
        rest = comp(points, function (q, out) { if (!(!truthy(top) || (!eq(call(at(q, 0), "lower"), call(top, "group", 1))))) return; out.push(q); });
        if (truthy(and(top, () => and((has(at_, call(top, "group", 1))), () => and(rest, () => (num(Math.abs(num(sub(at(at(rest, 0), 1), at(at(at_, call(top, "group", 1)), 0))))) > num(1e-09))))))) {
          [h, v] = iter(at(at_, call(top, "group", 1)));
          a = div(sub(at(at(rest, 0), 2), v), mul(sub(at(at(rest, 0), 1), h), sub(at(at(rest, 0), 1), h)));
          return [[_square(a, mul(mul((-2), a), h), add(mul(mul(a, h), h), v))], []];
        }
        if (truthy(and((iter(points).length === 3), () => re.search("\\bqua\\b", low)))) {
          [[x1, y1], [x2, y2], [x3, y3]] = iter(comp(points, function (p, out) { out.push([at(p, 1), at(p, 2)]); }));
          d = mul(mul(sub(x1, x2), sub(x1, x3)), sub(x2, x3));
          if ((num(Math.abs(num(d))) > num(1e-09))) {
            a = div(add(add(mul(x3, sub(y2, y1)), mul(x2, sub(y1, y3))), mul(x1, sub(y3, y2))), d);
            b = div(add(add(mul(mul(x3, x3), sub(y1, y2)), mul(mul(x2, x2), sub(y3, y1))), mul(mul(x1, x1), sub(y2, y3))), d);
            c = div(add(add(mul(mul(mul(x2, x3), sub(x2, x3)), y1), mul(mul(mul(x3, x1), sub(x3, x1)), y2)), mul(mul(mul(x1, x2), sub(x1, x2)), y3)), d);
            return [[_square(a, b, c)], []];
          }
        }
      }
      return [out_, verts];
    }
    function _square(a, b, c) {
      let s;
      s = _more()._snap;
      return ["+", ["+", ["*", ["n", s(a)], ["^", ["x"], ["n", 2.0]]], ["*", ["n", s(b)], ["x"]]], ["n", s(c)]];
    }
    function _circles(low, points) {
      let at_, m, c, r, a, b, size, by, q;
      if ((!truthy(re.search("duong\\s*tron", low)) || !truthy(points))) {
        return [];
      }
      at_ = new Map(comp(points, function (p, out) { out.push([call(at(p, 0), "lower"), [at(p, 1), at(p, 2)]]); }));
      m = re.search("duong\\s*kinh\\s+([a-z])([a-z])(?![a-z])", low);
      [c, r] = iter([null, null]);
      if (truthy(and(m, () => and((has(at_, call(m, "group", 1))), () => (has(at_, call(m, "group", 2))))))) {
        [a, b] = iter([at(at_, call(m, "group", 1)), at(at_, call(m, "group", 2))]);
        [c, r] = iter([[div(add(at(a, 0), at(b, 0)), 2.0), div(add(at(a, 1), at(b, 1)), 2.0)], div(math.hypot(sub(at(a, 0), at(b, 0)), sub(at(a, 1), at(b, 1))), 2.0)]);
      } else {
        m = re.search("\\btam\\s+(?:la\\s+)?([a-z])\\s*\\(", low);
        if (truthy(and(m, () => (has(at_, call(m, "group", 1)))))) {
          c = at(at_, call(m, "group", 1));
          size = re.search("(?:ban\\s*kinh|\\br)\\s*(?:r\\s*)?(?:bang|la|=)?\\s*(\\d+(?:[.,]\\d+)?)", slice(low, call(m, "start"), null));
          by = re.search("\\bqua\\s+(?:diem\\s+)?([a-z])\\s*\\(", slice(low, call(m, "start"), null));
          if (truthy(size)) {
            r = _val(call(size, "group", 1));
          } else {
            if (truthy(and(by, () => (has(at_, call(by, "group", 1)))))) {
              q = at(at_, call(by, "group", 1));
              r = math.hypot(sub(at(q, 0), at(c, 0)), sub(at(q, 1), at(c, 1)));
            }
          }
        }
      }
      if (((c === null) || !truthy(r))) {
        return [];
      }
      return [[1.0, 1.0, mul((-2), at(c, 0)), mul((-2), at(c, 1)), sub(add(mul(at(c, 0), at(c, 0)), mul(at(c, 1), at(c, 1))), mul(r, r))]];
    }
    function _put(node, x) {
      if ((at(node, 0) === "x")) {
        return x;
      }
      return add([at(node, 0)], comp(slice(node, 1, null), function (k, out) { out.push((isinstance(k, ["list"]) ? _put(k, x) : k)); }));
    }
    function holes(scene, f, low) {
      let M_, k, x, a, b, y, m;
      M_ = _more();
      for (const it401 of iter(call(M_, "_find", f, ["/"], [])).slice()) {
        k = it401;
        for (const it402 of iter(call(M_, "_roots", ((k) => function (x) { return call(M_, "value", at(k, 2), x); })(k), (-12.0), 12.0)).slice()) {
          x = it402;
          [a, b] = iter([call(M_, "value", f, sub(x, 1e-05)), call(M_, "value", f, add(x, 1e-05))]);
          if (((call(M_, "value", f, x) !== null) || (a === null) || (b === null) || (num(Math.abs(num(sub(a, b)))) > num(0.001)))) {
            continue;
          }
          y = call(M_, "_snap", div(add(a, b), 2.0));
          m = re.search(add(add("[fy]\\s*\\(\\s*", call(str(call(M_, "fmt", x)), "replace", "-", "-\\s*")), "\\s*\\)\\s*=\\s*(-?\\d+(?:[.,]\\d+)?)"), low);
          if (truthy(and(m, () => (num(Math.abs(num(sub(_val(call(m, "group", 1)), y)))) > num(1e-06))))) {
            call(at(scene, "dots"), "append", [x, _val(call(m, "group", 1))]);
          }
        }
      }
      return null;
    }
    function _image(low, funcs) {
      let fs, f, back, m;
      fs = comp(funcs, function (f, out) { if (!truthy(call(_more(), "uses", f, ["x"]))) return; out.push(f); });
      if (((iter(fs).length !== 1) || !truthy(re.search("\\banh\\b", low)))) {
        return [];
      }
      [f, back] = iter([at(fs, 0), ["neg", ["x"]]]);
      if (truthy(re.search("doi\\s*xung\\s*(?:qua\\s*)?(?:truc\\s*)?(?:ox\\b|hoanh)", low))) {
        return [["neg", f]];
      }
      if (truthy(re.search("doi\\s*xung\\s*(?:qua\\s*)?(?:truc\\s*)?(?:oy\\b|tung)", low))) {
        return [_put(f, back)];
      }
      if (truthy(re.search("doi\\s*xung\\s*(?:qua\\s*)?(?:tam|goc)\\s*(?:toa\\s*do\\s*)?o?\\b", low))) {
        return [["neg", _put(f, back)]];
      }
      m = re.search("tinh\\s*tien[^()]{0,40}\\(\\s*(-?\\d+(?:[.,]\\d+)?)\\s*[;,]\\s*(-?\\d+(?:[.,]\\d+)?)\\s*\\)", low);
      if (truthy(m)) {
        return [["+", _put(f, ["-", ["x"], ["n", _val(call(m, "group", 1))]]), ["n", _val(call(m, "group", 2))]]];
      }
      return [];
    }
    function extra(text, low, funcs, verts, points) {
      let image, lines, drop, kept, more;
      image = _image(low, funcs);
      if (truthy(image)) {
        return [image, verts, []];
      }
      [lines, drop] = iter(_tangents(low, funcs, points));
      kept = comp(verts, function (v, out) { if (!!(iter(comp(drop, function (d, out) { out.push((num(Math.abs(num(sub(v, d)))) < num(1e-09))); })).some(truthy))) return; out.push(v); });
      if (!truthy(lines)) {
        [lines, more] = iter(_from_points(low, funcs, points));
        kept = add(kept, comp(more, function (v, out) { if (!(!has(kept, v))) return; out.push(v); }));
      }
      if (truthy(and(re.search("dao\\s*ham", low), () => and(re.search("\\bve\\b|do\\s*thi", low), () => and((iter(funcs).length === 1), () => and(re.search("f\\s*'\\s*\\(\\s*x\\s*\\)|y\\s*'", low), () => re.search("\\bva\\b", low))))))) {
        lines = add(lines, [["d", at(funcs, 0)]]);
      }
      return [lines, kept, _circles(low, points)];
    }
    function _bad_function(text, low) {
      let M_, m, parts, i, k, f, a, g, b, lo, hi, left, right, q, x, u, v, funcs, _v, _o, skipped;
      if (!truthy(re.search("\\by\\s*=|\\)\\s*=|=\\s*[({]", low))) {
        return "";
      }
      M_ = _more();
      m = re.search("log\\s*_\\s*[({]?\\s*(-\\s*\\d+(?:[.,]\\d+)?|0|1)(?![\\d.,/])", prepare(text));
      if (truthy(m)) {
        return add(add("C\u01a1 s\u1ed1 c\u1ee7a l\u00f4garit ph\u1ea3i l\u00e0 s\u1ed1 d\u01b0\u01a1ng kh\u00e1c 1, \u0111\u1ec1 l\u1ea1i ghi c\u01a1 s\u1ed1 ", re.sub("\\s", "", call(m, "group", 1))), ".");
      }
      m = re.search("=\\s*\\(\\s*(-\\s*\\d+(?:[.,/]\\d+)?)\\s*\\)\\s*\\^\\s*[({]?\\s*-?\\s*x", call(low, "replace", "\u2212", "-"));
      if (truthy(m)) {
        return add(add("H\u00e0m s\u1ed1 m\u0169 ph\u1ea3i c\u00f3 c\u01a1 s\u1ed1 d\u01b0\u01a1ng kh\u00e1c 1, \u0111\u1ec1 l\u1ea1i ghi c\u01a1 s\u1ed1 ", re.sub("\\s", "", call(m, "group", 1))), ".");
      }
      parts = comp(call(M_, "_pieces", text), function (p, out) { if (!(at(p, 0) !== null)) return; out.push(p); });
      for (const it458 of iter(range(iter(parts).length)).slice()) {
        i = it458;
        for (const it459 of iter(range(add(i, 1), iter(parts).length)).slice()) {
          k = it459;
          [f, a, g, b] = iter([at(at(parts, i), 0), at(at(parts, i), 1), at(at(parts, k), 0), at(at(parts, k), 1)]);
          [lo, hi] = iter([pick([at(a, 0), at(b, 0)], null, 1, undefined), pick([at(a, 1), at(b, 1)], null, -1, undefined)]);
          if ((num(sub(hi, lo)) <= num(1e-09))) {
            continue;
          }
          [left, right] = iter([pick([lo, sub(pick([hi, 0.0], null, -1, undefined), 50.0)], null, 1, undefined), pick([hi, add(pick([lo, 0.0], null, 1, undefined), 50.0)], null, -1, undefined)]);
          for (const it465 of iter([0.27, 0.5, 0.81]).slice()) {
            q = it465;
            x = add(left, mul(q, sub(right, left)));
            [u, v] = iter([call(M_, "value", f, x), call(M_, "value", g, x)]);
            if (((at(a, 4) === null) && (at(b, 4) === null) && (u !== null) && (v !== null) && (num(Math.abs(num(sub(u, v)))) > num(1e-06)))) {
              return add(add("Hai c\u00f4ng th\u1ee9c c\u00f9ng \u00e1p d\u1ee5ng cho m\u1ed9t kho\u1ea3ng c\u1ee7a x", (((num(lo) > num((-1000000.0))) && (num(hi) < num(1000000.0))) ? mod(" (%s < x < %s)", [_brief(lo), _brief(hi)]) : "")), " m\u00e0 cho hai gi\u00e1 tr\u1ecb kh\u00e1c nhau n\u00ean \u0111\u00e2y kh\u00f4ng ph\u1ea3i l\u00e0 h\u00e0m s\u1ed1. Em xem l\u1ea1i \u0111i\u1ec1u ki\u1ec7n c\u1ee7a t\u1eebng c\u00f4ng th\u1ee9c.");
            }
          }
        }
      }
      if (truthy(and(!truthy(parts), () => re.search("do\\s*thi|ham\\s*so", low)))) {
        [funcs, _v, _o, skipped] = iter(call(M_, "_relations", prepare(text)));
        if (truthy(and((iter(funcs).length === 1), () => and(!truthy(skipped), () => and(call(M_, "uses", at(funcs, 0), ["x"]), () => and(call(M_, "uses", at(funcs, 0), ["sqrt", "ln", "log"]), () => iter(comp(range((-800), 801), function (q, out) { out.push((call(M_, "value", at(funcs, 0), div(q, 8.0)) === null)); })).every(truthy))))))) {
          return "Kh\u00f4ng c\u00f3 gi\u00e1 tr\u1ecb n\u00e0o c\u1ee7a x l\u00e0m h\u00e0m s\u1ed1 n\u00e0y x\u00e1c \u0111\u1ecbnh (t\u1eadp x\u00e1c \u0111\u1ecbnh r\u1ed7ng) n\u00ean kh\u00f4ng c\u00f3 \u0111\u1ed3 th\u1ecb. Em xem l\u1ea1i c\u00f4ng th\u1ee9c.";
        }
      }
      return "";
    }
    function fault(text) {
      let M_, low, wrong, _f, _v, others, _s, rel, node, con, a, b;
      M_ = _more();
      low = call(call(M_, "plain", text), "lower");
      wrong = _bad_function(text, low);
      if (truthy(wrong)) {
        return wrong;
      }
      if (!truthy(re.search("duong\\s*tron|\\(c\\)", low))) {
        return "";
      }
      [_f, _v, others, _s] = iter(call(M_, "_relations", prepare(text)));
      for (const it489 of iter(others).slice()) {
        [rel, node] = iter(it489);
        con = ((rel === "=") ? call(M_, "_conic", node) : null);
        if (truthy(and(con, () => and(at(con, 0), () => (num(Math.abs(num(sub(at(con, 0), at(con, 1))))) < num(1e-09)))))) {
          [a, b] = iter([div(div(at(con, 2), at(con, 0)), 2.0), div(div(at(con, 3), at(con, 0)), 2.0)]);
          if ((num(sub(add(mul(a, a), mul(b, b)), div(at(con, 4), at(con, 0)))) <= num(1e-09))) {
            return mod("Ph\u01b0\u01a1ng tr\u00ecnh n\u00e0y kh\u00f4ng ph\u1ea3i ph\u01b0\u01a1ng tr\u00ecnh \u0111\u01b0\u1eddng tr\u00f2n: t\u00ednh ra R\u00b2 = %s, m\u00e0 R\u00b2 ph\u1ea3i l\u1edbn h\u01a1n 0.", call(call(M_, "fmt", sub(add(mul(a, a), mul(b, b)), div(at(con, 4), at(con, 0)))), "replace", ".", ","));
          }
        }
      }
      return "";
    }
    exports._N = _N;
    exports._more = _more;
    exports._val = _val;
    exports._num = _num;
    exports._long = _long;
    exports._swap = _swap;
    exports._PARAM = _PARAM;
    exports._param = _param;
    exports._through = _through;
    exports._close = _close;
    exports._composed = _composed;
    exports._SUBS = _SUBS;
    exports._WORDS = _WORDS;
    exports._spoken = _spoken;
    exports._from_tops = _from_tops;
    exports.story = story;
    exports._brief = _brief;
    exports.prepare = prepare;
    exports._line = _line;
    exports._slope = _slope;
    exports._tangent_at = _tangent_at;
    exports._straight = _straight;
    exports._tangents = _tangents;
    exports._from_points = _from_points;
    exports._square = _square;
    exports._circles = _circles;
    exports._put = _put;
    exports.holes = holes;
    exports._image = _image;
    exports.extra = extra;
    exports._bad_function = _bad_function;
    exports.fault = fault;
  })(G);

  /* ================ services/figure_ring.py ================ */
  (function (exports) {
    let _N, _CUT;
    _N = "(\\d+(?:[.,]\\d+)?)\\s*(cm|dm|mm|m)?(?![a-z\\d])";
    function _mods() {
      let figure_rules, figure_more;
      figure_rules = R;
      figure_more = M;
      return [figure_rules, figure_more];
    }
    function _f(s) {
      return pyfloat(call(s, "replace", ",", "."));
    }
    function _say(v, unit) {
      return add(call(v, "replace", ".", ","), (truthy(unit) ? add(" ", unit) : ""));
    }
    function _center(raw) {
      let m;
      m = re.search("duong\\s+tron\\s*(?:tam\\s+([A-Z])\\b|\\(\\s*([A-Z])\\s*[);,])", raw);
      return (truthy(m) ? or(call(m, "group", 1), () => call(m, "group", 2)) : "O");
    }
    function _at(r, deg) {
      return [mul(r, math.cos(math.radians(deg))), mul(r, math.sin(math.radians(deg)))];
    }
    function _chord_middle(raw, _prompt) {
      let m, d, R_, _M, s, o, r, h, w, c, k, n, x, y;
      m = re.search("\\bday\\s+(?:cung\\s+)?([A-Z])([A-Z])\\b", raw);
      d = re.search("duong\\s+kinh\\s+([A-Z])([A-Z])\\s+(?:di\\s+)?qua\\s+(?:trung\\s+diem\\s+)?(?:diem\\s+)?([A-Z])\\b", raw);
      if ((!truthy(m) || !truthy(d) || !truthy(re.search(add(add(add(add(add(add(add(add("\\b", call(d, "group", 3)), "\\s+la\\s+trung\\s+diem\\s+(?:cua\\s+)?(?:day\\s+)?(?:"), call(m, "group", 1)), call(m, "group", 2)), "|"), call(m, "group", 2)), call(m, "group", 1)), ")"), raw)))) {
        return null;
      }
      [R_, _M] = iter(_mods());
      [s, o, r, h] = iter([new (R_._Scene)(), _center(raw), 3.0, 1.4]);
      w = math.sqrt(sub(mul(r, r), mul(h, h)));
      put(s.points, o, [0.0, 0.0]);
      call(s.circles, "append", new Map([["center", o], ["r", r]]));
      [c, k] = iter([0.96, 0.28]);
      for (const it52 of iter([[call(m, "group", 1), (-num(w)), (-num(h))], [call(m, "group", 2), w, (-num(h))], [call(d, "group", 1), 0.0, r], [call(d, "group", 2), 0.0, (-num(r))], [call(d, "group", 3), 0.0, (-num(h))]]).slice()) {
        [n, x, y] = iter(it52);
        put(s.points, n, [add(mul(c, x), mul(k, y)), sub(mul(c, y), mul(k, x))]);
      }
      call(s, "seg", call(m, "group", 1), call(m, "group", 2));
      call(s, "seg", call(d, "group", 1), call(d, "group", 2));
      call(s.right_angles, "append", [o, call(d, "group", 3), call(m, "group", 2)]);
      call(s.equal, "append", [[call(m, "group", 1), call(d, "group", 3)], [call(d, "group", 3), call(m, "group", 2)]]);
      return call(s, "out");
    }
    function _line_apart(raw, _prompt) {
      let m, c, R_, _M, s, o, r, h, foot, wide, a, b, x, got;
      m = re.search(add("duong\\s+thang\\s+([a-z])\\s+cach\\s+(?:tam\\s+)?(?:[A-Z]\\s+)?(?:mot\\s+khoang\\s+)?(?:la\\s+|bang\\s+)?", _N), raw);
      c = re.search(add("duong\\s+tron\\s*(?:tam\\s+|\\(\\s*)([A-Z])\\s*[;,]?\\s*(?:ban\\s+kinh\\s*)?(?:R\\s*=|bang)?\\s*", _N), raw);
      if ((!truthy(m) || !truthy(c))) {
        return null;
      }
      [R_, _M] = iter(_mods());
      [s, o, r, h] = iter([new (R_._Scene)(), call(c, "group", 1), _f(call(c, "group", 2)), _f(call(m, "group", 2))]);
      if (((num(r) <= num(0)) || (num(h) > num(mul(4, r))))) {
        return null;
      }
      foot = ((o !== "H") ? "H" : "K");
      put(s.points, o, [0.0, 0.0]);
      call(s.circles, "append", new Map([["center", o], ["r", r]]));
      wide = mul(1.5, r);
      [a, b] = iter([call(R_, "_helper", s, "t", (-num(wide)), (-num(h))), call(R_, "_helper", s, "t", wide, (-num(h)))]);
      call(s, "seg", a, b);
      call(s.texts, "append", new Map([["x", wide], ["y", (-num(h))], ["t", call(m, "group", 1)], ["dx", 10.0], ["dy", (-4.0)]]));
      if ((num(h) > num(0))) {
        put(s.points, foot, [0.0, (-num(h))]);
        call(s, "seg", o, foot);
        call(s.right_angles, "append", [o, foot, b]);
        call(s.lengths, "append", [o, foot, _say(call(m, "group", 2), call(m, "group", 3))]);
      }
      if ((num(h) < num(r))) {
        x = math.sqrt(sub(mul(r, r), mul(h, h)));
        got = slice(comp("ABCDEMN", function (n, out) { if (!(!has(s.points, n))) return; out.push(n); }), null, 2);
        { const tmp86 = iter([[(-num(x)), (-num(h))], [x, (-num(h))]]);
          put(s.points, at(got, 0), tmp86[0]);
          put(s.points, at(got, 1), tmp86[1]);
        }
        call(s, "seg", o, at(got, 1));
        call(s.lengths, "append", [o, at(got, 1), _say(call(c, "group", 2), call(c, "group", 3))]);
      } else {
        got = ((!has(s.points, "A")) ? "A" : "B");
        put(s.points, got, _at(r, 35.0));
        call(s, "seg", o, got);
        call(s.lengths, "append", [o, got, _say(call(c, "group", 2), call(c, "group", 3))]);
      }
      return call(s, "out");
    }
    function _twin(raw, prompt) {
      let m, R_, M_, s, size, d, a, b, at_;
      m = re.search("\\(\\s*([A-Z])\\s*[;,]\\s*([A-Z]{2})\\s*\\)\\s*(?:va|,)\\s*(?:duong\\s+tron\\s*)?\\(\\s*([A-Z])\\s*[;,]\\s*([A-Z]{2})\\s*\\)", raw);
      if ((!truthy(m) || (eq(call(m, "group", 1), call(m, "group", 3))) || (!eq(sorted(call(m, "group", 2), null), sorted(add(call(m, "group", 1), call(m, "group", 3)), null))) || (!eq(sorted(call(m, "group", 4), null), sorted(call(m, "group", 2), null))))) {
        return null;
      }
      if (truthy(re.search("tam\\s+giac|tu\\s+giac|hinh\\s+(?:vuong|chu|thoi|thang|binh)", raw))) {
        return null;
      }
      [R_, M_] = iter(_mods());
      [s, size] = iter([new (R_._Scene)(), re.search(add(add(add(add(add("\\b(?:", call(m, "group", 2)), "|"), call(m, "group", 4)), ")\\s*=\\s*"), _N), raw)]);
      d = (truthy(size) ? _f(call(size, "group", 1)) : 3.0);
      [a, b] = iter([call(m, "group", 1), call(m, "group", 3)]);
      { const tmp108 = iter([[0.0, 0.0], [d, 0.0]]);
        put(s.points, a, tmp108[0]);
        put(s.points, b, tmp108[1]);
      }
      if (Array.isArray(s.circles)) s.circles.push(...iter([new Map([["center", a], ["r", d]]), new Map([["center", b], ["r", d]])]));
      else s.circles = add(s.circles, [new Map([["center", a], ["r", d]]), new Map([["center", b], ["r", d]])]);
      call(s, "seg", a, b);
      at_ = re.search("\\b(?:tai|o)\\s+(?:hai\\s+diem\\s+)?(?:phan\\s+biet\\s+)?([A-Z])\\s*(?:va|,)\\s*([A-Z])\\b", raw);
      if (truthy(at_)) {
        { const tmp113 = iter([[div(d, 2.0), div(mul(d, math.sqrt(3.0)), 2.0)], [div(d, 2.0), div(mul((-num(d)), math.sqrt(3.0)), 2.0)]]);
          put(s.points, call(at_, "group", 1), tmp113[0]);
          put(s.points, call(at_, "group", 2), tmp113[1]);
        }
      }
      return call(M_, "_done", s, prompt);
    }
    function _with_tangent(raw, _prompt) {
      let R_, _M, s;
      if (truthy(or(re.search("\\b[A-Z]{1,3}\\b", re.sub("\\(\\s*O\\s*\\)|\\btam\\s+O\\b", " ", raw)), () => re.search("tam\\s+giac|hai\\s+duong|\\d", raw)))) {
        return null;
      }
      if (!truthy(re.search("^\\s*(?:em\\s+)?(?:hay\\s+)?(?:ve\\s+|cho\\s+)?(?:mot\\s+)?(?:duong\\s+tron|hinh\\s+tron)\\b[^.;]{0,30}\\btiep\\s+tuyen\\b[^.;]{0,30}$", call(call(raw, "strip", " ."), "lower")))) {
        return null;
      }
      [R_, _M] = iter(_mods());
      s = new (R_._Scene)();
      { const tmp125 = iter([[0.0, 0.0], [3.0, 0.0]]);
        put(s.points, "O", tmp125[0]);
        put(s.points, "A", tmp125[1]);
      }
      s.ring = ["O", 3.0];
      call(s.circles, "append", new Map([["center", "O"], ["r", 3.0]]));
      return (truthy(call(R_, "_step_tangent", s, "tangent", ["A"])) ? call(s, "out") : null);
    }
    function _arc_names(raw, ring, s) {
      let a, b, spot, both, p, q, near, far, other, m, o, x, n;
      [a, b] = iter(ring);
      spot = new Map([[a, 180.0], [b, 0.0]]);
      both = re.search("\\b([A-Z])\\s*(?:,|va)\\s*([A-Z])\\s+(?:nam\\s+)?(?:tren|thuoc)\\s+(?:cung\\s+mot\\s+)?nua\\s+duong\\s+tron", raw);
      if (truthy(both)) {
        [p, q] = iter([call(both, "group", 1), call(both, "group", 2)]);
        near = re.search(add(add(add(add(add(add(add(add("\\b", p), "\\s+thuoc\\s+cung\\s+(?:nho\\s+)?(?:"), a), q), "|"), q), a), ")\\b"), raw);
        far = re.search(add(add(add(add(add(add(add(add("\\b", q), "\\s+thuoc\\s+cung\\s+(?:nho\\s+)?(?:"), b), p), "|"), p), b), ")\\b"), raw);
        other = re.search(add(add(add(add(add(add(add(add("\\b", q), "\\s+thuoc\\s+cung\\s+(?:nho\\s+)?(?:"), a), p), "|"), p), a), ")\\b"), raw);
        { const tmp141 = iter((truthy(or(near, () => or(far, () => !truthy(other)))) ? [118.0, 48.0] : [48.0, 118.0]));
          put(spot, p, tmp141[0]);
          put(spot, q, tmp141[1]);
        }
      }
      m = re.search("\\b([A-Z])\\s+(?:bat\\s+ky\\s+)?(?:nam\\s+)?(?:tren|thuoc)\\s+(?:doan\\s+(?:thang\\s+)?|ban\\s+kinh\\s+)?([A-Z])([A-Z])\\b[\\s\\S]{0,60}?\\bqua\\s+([A-Z])\\s+(?:ke\\s+|ve\\s+)?(?:duong\\s+thang\\s+)?vuong\\s+goc\\s+(?:voi\\s+)?([A-Z]{2})\\s+(?:va\\s+)?cat\\s+(?:nua\\s+)?duong\\s+tron\\s*(?:\\([^()]*\\)\\s*)?(?:tai|o)\\s+([A-Z])\\b", raw);
      o = _center(raw);
      if (truthy(and(m, () => and((eq(call(m, "group", 4), call(m, "group", 1))), () => and((eq(sorted(call(m, "group", 5), null), sorted(add(a, b), null))), () => (has([sorted(add(a, o), null), sorted(add(b, o), null)], sorted(add(call(m, "group", 2), call(m, "group", 3)), null)))))))) {
        x = ((has(add(call(m, "group", 2), call(m, "group", 3)), a)) ? (-0.45) : 0.45);
        put(s.points, call(m, "group", 1), [mul(3.0, x), 0.0]);
        put(spot, call(m, "group", 6), math.degrees(math.acos(x)));
        s.cut = [call(m, "group", 1), call(m, "group", 6), b];
      }
      for (const it150 of iter(re.findall("\\b([A-Z])\\s+(?:la\\s+)?(?:mot\\s+)?(?:diem\\s+)?(?:bat\\s+ky\\s+)?(?:nam\\s+)?(?:tren|thuoc)\\s+cung\\s+(?:nho\\s+)?([A-Z])([A-Z])\\b", raw)).slice()) {
        [n, p, q] = iter(it150);
        if (((!has(spot, n)) && (has(spot, p)) && (has(spot, q)))) {
          put(spot, n, mul(0.5, add(at(spot, p), at(spot, q))));
        }
      }
      return spot;
    }
    function _half_ring(raw, prompt) {
      let d, R_, M_, s, a, b, o, spot, n, p, q, u, v;
      d = re.search("duong\\s+tron\\b[^.;]{0,24}?duong\\s+kinh\\s+([A-Z])([A-Z])\\b", raw);
      if (truthy(or(!truthy(d), () => or(!truthy(re.search("\\bcung\\s+(?:nho\\s+)?[A-Z]{2}\\b", raw)), () => re.search("tiep\\s+tuyen|tam\\s+giac\\s+[A-Z]{3}\\s+(?:deu|can|vuong)|chinh\\s+giua", raw))))) {
        return null;
      }
      [R_, M_] = iter(_mods());
      [s, a, b, o] = iter([new (R_._Scene)(), call(d, "group", 1), call(d, "group", 2), _center(raw)]);
      s.half = truthy(re.search("nua\\s+duong\\s+tron", raw));
      s.cut = null;
      spot = _arc_names(raw, [a, b], s);
      if (((num(iter(spot).length) < num(4)) || (has(spot, o)))) {
        return null;
      }
      put(s.points, o, [0.0, 0.0]);
      if (truthy(s.half)) {
        call(s.curves, "append", comp(range(61), function (i, out) { out.push(_at(3.0, mul(3.0, i))); }));
      } else {
        call(s.circles, "append", new Map([["center", o], ["r", 3.0]]));
      }
      for (const it173 of iter(spot).slice()) {
        n = it173;
        put(s.points, n, _at(3.0, at(spot, n)));
      }
      s.ring = [o, 3.0];
      call(s, "seg", a, b);
      if (truthy(s.cut)) {
        call(s, "seg", at(s.cut, 0), at(s.cut, 1));
        call(s.right_angles, "append", [at(s.cut, 1), at(s.cut, 0), at(s.cut, 2)]);
      }
      for (const it180 of iter(re.findall("\\b([A-Z])([A-Z])\\s+cat\\s+([A-Z])([A-Z])\\s+(?:tai|o)\\s+([A-Z])\\b", raw)).slice()) {
        [p, q, u, v, n] = iter(it180);
        if (!truthy(call(s, "has", n))) {
          call(R_, "_construct_cut", s, p, q, u, v, n);
        }
      }
      call(R_, "_join_named", s, re.sub("chung\\s+minh[\\s\\S]*$", " ", raw), [a, b, o]);
      for (const it184 of iter(re.findall(add(add(add("\\b([A-Z])([A-Z])\\s+vuong\\s+goc\\s+(?:voi\\s+)?", a), b), "\\b"), raw)).slice()) {
        [p, q] = iter(it184);
        if (((has(s.points, p)) && (has(s.points, q)) && (!has(spot, p)) && (!has(spot, q)))) {
          call(s, "seg", p, q, true);
        }
      }
      return ((iter(s.aliases).length === 0) ? call(s, "out") : null);
    }
    _CUT = "duong\\s+tron\\s+(?:tam\\s+([A-Z])\\s*,?\\s*)?duong\\s+kinh\\s+([A-Z])([A-Z])\\s+cat\\s+(?:cac\\s+canh\\s+|canh\\s+)?([A-Z]{2})\\s+(?:lan\\s+luot\\s+)?(?:tai|o)\\s+([A-Z])\\b(?:\\s*(?:,|va)\\s*(?:cat\\s+)?(?:canh\\s+)?([A-Z]{2})\\s+(?:tai|o)\\s+([A-Z])\\b)?";
    function _diameter_cuts(raw, prompt) {
      let figure_build, R_, _M, found, text, rings, feet, m, p, q, out_, side, foot, on_p, on_q, far, scene, s;
      figure_build = B;
      [R_, _M] = iter(_mods());
      if (!truthy(re.search("tam\\s+giac", raw))) {
        return null;
      }
      found = iter(re.finditer(_CUT, raw)).slice();
      if (!truthy(found)) {
        return null;
      }
      [text, rings, feet] = iter([raw, [], []]);
      for (const it204 of iter(found).slice()) {
        m = it204;
        [p, q, out_] = iter([call(m, "group", 2), call(m, "group", 3), ""]);
        call(rings, "append", [p, q]);
        for (const it207 of iter([[call(m, "group", 4), call(m, "group", 5)], [call(m, "group", 6), call(m, "group", 7)]]).slice()) {
          [side, foot] = iter(it207);
          if (!truthy(side)) {
            continue;
          }
          [on_p, on_q] = iter([_lies(raw, p, side), _lies(raw, q, side)]);
          if ((eq(on_p, on_q))) {
            return null;
          }
          far = (truthy(on_p) ? q : p);
          call(feet, "append", foot);
          if (Array.isArray(out_)) out_.push(...iter(mod("ke %s%s vuong goc voi %s tai %s. ", [far, foot, side, foot])));
          else out_ = add(out_, mod("ke %s%s vuong goc voi %s tai %s. ", [far, foot, side, foot]));
        }
        text = call(text, "replace", call(m, "group", 0), out_);
      }
      text = re.sub("\\b(?:ve|va)\\s+(?=ke\\s)", "", re.sub("chung\\s+minh[\\s\\S]*$", "", text));
      scene = call(R_, "_build", text);
      if ((!truthy(scene) || iter(comp(feet, function (n, out) { out.push((has(or(call(scene, "get", "aliases"), () => new Map([])), n))); })).some(truthy) || iter(comp(feet, function (n, out) { out.push((!has(at(scene, "points"), n))); })).some(truthy))) {
        return null;
      }
      s = call(figure_build, "_wrap", scene);
      for (const it222 of iter(rings).slice()) {
        [p, q] = iter(it222);
        if (((!has(s.points, p)) || (!has(s.points, q)))) {
          return null;
        }
        _ring_on(s, p, q, "");
      }
      call(R_, "_join_named", s, re.sub(R_._CLAIM, " ", raw), iter(at(scene, "points")).slice());
      return call(figure_build, "_unwrap", scene, s);
    }
    function _lies(raw, n, side) {
      if ((has(side, n))) {
        return true;
      }
      return truthy(re.search(add(add(add(add(add(add(add(add(add(add(add(add(add(add("\\b", n), "\\s+(?:bat\\s+ky\\s+)?(?:nam\\s+)?(?:thuoc|tren)\\s+(?:canh\\s+|doan\\s+)?(?:"), side), "|"), at(side, 1)), at(side, 0)), ")\\b|\\btren\\s+(?:canh\\s+|doan\\s+)?(?:"), side), "|"), at(side, 1)), at(side, 0)), ")\\s+lay\\s+(?:mot\\s+)?(?:diem\\s+)?"), n), "\\b"), raw));
    }
    function _ring_on(s, p, q, name) {
      let R_, _M, mid, c, r;
      [R_, _M] = iter(_mods());
      mid = call(R_, "_mid", at(s.points, p), at(s.points, q));
      c = ((l) => l.length ? l[0] : null)(comp(s.points, function (n, out) { if (!(num(call(R_, "_dist", at(s.points, n), mid)) < num(1e-06))) return; out.push(n); }));
      if ((c === null)) {
        if (truthy(name)) {
          put(s.points, name, mid);
          c = name;
        } else {
          c = call(R_, "_helper", s, "c", at(mid, 0), at(mid, 1));
        }
      }
      r = call(R_, "_dist", mid, at(s.points, p));
      if (!(iter(comp(s.circles, function (k, out) { out.push(((eq(at(k, "center"), c)) && (num(Math.abs(num(sub(at(k, "r"), r)))) < num(1e-06)))); })).some(truthy))) {
        call(s.circles, "append", new Map([["center", c], ["r", r]]));
      }
      return null;
    }
    function first(raw, prompt) {
      let make, got;
      for (const it254 of iter([_chord_middle, _line_apart, _twin, _with_tangent, _half_ring, _diameter_cuts]).slice()) {
        make = it254;
        try {
          got = make(raw, prompt);
        } catch (err) {
          if (!(err instanceof Error)) throw err;
          got = null;
        }
        if (truthy(got)) {
          return got;
        }
      }
      return null;
    }
    function after(prompt, scene) {
      let figure_build, R_, M_, raw, s, before, c, p, q, given, m, four;
      figure_build = B;
      [R_, M_] = iter(_mods());
      if (truthy(or(!truthy(scene), () => or(call(scene, "get", "chart"), () => or(call(scene, "get", "axes"), () => or(call(scene, "get", "solid"), () => call(scene, "get", "curves"))))))) {
        return scene;
      }
      raw = call(M_, "plain", call(figure_build, "lower_caps", prompt));
      if (!truthy(re.search("tron\\b|noi\\s+tiep", raw))) {
        return scene;
      }
      s = call(figure_build, "_wrap", scene);
      before = iter(s.circles).length;
      for (const it275 of iter(re.findall("tron\\s*(?:tam\\s+|\\(\\s*)([A-Z])\\s*[;,]?\\s*(?:ban\\s+kinh\\s+)?([A-Z])([A-Z])\\b", raw)).slice()) {
        [c, p, q] = iter(it275);
        if (((has(add(p, q), c)) && (has(s.points, p)) && (has(s.points, q)) && !(iter(comp(s.circles, function (k, out) { out.push((eq(at(k, "center"), c))); })).some(truthy)))) {
          call(s.circles, "append", new Map([["center", c], ["r", call(R_, "_dist", at(s.points, p), at(s.points, q))]]));
        }
      }
      if (!truthy(s.circles)) {
        _through_corners(s, scene, raw);
      }
      given = re.sub(R_._CLAIM, " ", raw);
      if ((!truthy(s.circles) && (iter(s.polygons).length === 1) && (iter(at(s.polygons, 0)).length === 3))) {
        for (const it282 of iter(re.finditer("(?<!nua )duong\\s+tron\\s+duong\\s+kinh\\s+([A-Z])([A-Z])\\b", given)).slice()) {
          m = it282;
          if (((has(s.points, call(m, "group", 1))) && (has(s.points, call(m, "group", 2))))) {
            _ring_on(s, call(m, "group", 1), call(m, "group", 2), "");
          }
        }
      }
      four = re.search("\\b([A-Z]{4})\\s+(?:la\\s+tu\\s+giac\\s+)?noi\\s+tiep", raw);
      if (truthy(and(!truthy(s.circles), () => and(four, () => re.search("tam\\s+(?:cua\\s+)?duong\\s+tron|ve\\s+duong\\s+tron", raw))))) {
        _around(s, call(four, "group", 1), M_);
      }
      return ((num(iter(s.circles).length) > num(before)) ? call(figure_build, "_unwrap", scene, s) : scene);
    }
    function _around(s, names, _M) {
      let R_, _More, c, r, have;
      [R_, _More] = iter(_mods());
      if (iter(comp(names, function (n, out) { out.push((!has(s.points, n))); })).some(truthy)) {
        return null;
      }
      c = call(R_, "_circum", at(s.points, at(names, 0)), at(s.points, at(names, 1)), at(s.points, at(names, 2)));
      if ((c === null)) {
        return null;
      }
      r = call(R_, "_dist", c, at(s.points, at(names, 0)));
      if (iter(comp(names, function (n, out) { out.push((num(Math.abs(num(sub(call(R_, "_dist", c, at(s.points, n)), r)))) > num(mul(0.001, r)))); })).some(truthy)) {
        return null;
      }
      have = ((l) => l.length ? l[0] : null)(comp(s.points, function (n, out) { if (!(num(call(R_, "_dist", at(s.points, n), c)) < num(mul(1e-06, pick([1.0, r], null, 1, undefined))))) return; out.push(n); }));
      if ((have === null)) {
        have = or(((l) => l.length ? l[0] : null)(comp(["O", "I", "K"], function (n, out) { if (!(!has(s.points, n))) return; out.push(n); })), () => call(R_, "_helper", s, "c", at(c, 0), at(c, 1)));
        put(s.points, have, c);
      }
      call(s.circles, "append", new Map([["center", have], ["r", r]]));
      return null;
    }
    function _through_corners(s, scene, raw) {
      let q;
      if (((iter(at(scene, "polygons")).length !== 1) || (iter(at(at(scene, "polygons"), 0)).length !== 4) || !truthy(re.search("hinh\\s+(?:vuong|chu\\s+nhat|thang\\s+can)", raw)))) {
        return null;
      }
      q = at(at(scene, "polygons"), 0);
      if (truthy(re.search("hinh\\s+(?:vuong|chu\\s+nhat|thang\\s+can)\\b[^.;]{0,40}\\bnoi\\s+tiep\\s+(?:trong\\s+)?(?:mot\\s+)?(?:duong|hinh)\\s+tron|tron\\s+(?:di\\s+)?qua\\s+(?:ca\\s+)?(?:4|bon)\\s+dinh|tron\\s+ngoai\\s+tiep", raw))) {
        _around(s, call("", "join", q), null);
      }
      return null;
    }
    function clash(raw) {
      let _R, M_, c, m, r, k, a, b, least;
      [_R, M_] = iter(_mods());
      c = re.search(add("duong\\s+tron\\s*(?:tam\\s+|\\(\\s*)([A-Z])\\s*[;,]?\\s*(?:ban\\s+kinh\\s*)?(?:R\\s*=|bang)?\\s*", _N), raw);
      m = re.search(add("\\bday\\s+(?:cung\\s+)?([A-Z]{2})\\s+cach\\s+(?:tam\\s+)?(?:[A-Z]\\s+)?(?:mot\\s+khoang\\s+)?(?:la\\s+|bang\\s+)?", _N), raw);
      if (truthy(and(c, () => and(m, () => and((num(_f(call(m, "group", 2))) >= num(_f(call(c, "group", 2)))), () => (eq(call(c, "group", 3), call(m, "group", 3)))))))) {
        return mod("Kho\u1ea3ng c\u00e1ch t\u1eeb t\u00e2m \u0111\u1ebfn d\u00e2y %s ph\u1ea3i nh\u1ecf h\u01a1n b\u00e1n k\u00ednh %s.", [call(m, "group", 1), _say(call(c, "group", 2), call(c, "group", 3))]);
      }
      if (truthy(and(re.search("hinh\\s+non\\b", raw), () => !truthy(re.search("non\\s+cut", raw))))) {
        r = re.search(add("ban\\s+kinh\\s+(?:day\\s+)?(?:r\\s*=\\s*|la\\s+|bang\\s+|=\\s*)?", _N), raw);
        k = re.search(add("duong\\s+sinh\\s+(?:l\\s*=\\s*|la\\s+|bang\\s+|dai\\s+|=\\s*)?", _N), raw);
        if (truthy(and(r, () => and(k, () => and((num(_f(call(k, "group", 1))) <= num(_f(call(r, "group", 1)))), () => (eq(call(r, "group", 2), call(k, "group", 2)))))))) {
          return "\u0110\u01b0\u1eddng sinh c\u1ee7a h\u00ecnh n\u00f3n ph\u1ea3i d\u00e0i h\u01a1n b\u00e1n k\u00ednh \u0111\u00e1y, s\u1ed1 \u0111o trong \u0111\u1ec1 kh\u00f4ng th\u1ecfa.";
        }
      }
      m = re.search("chop\\s+(tam|tu)\\s+giac\\s+deu", raw);
      a = re.search(add("canh\\s+day\\s+(?:la\\s+|bang\\s+|dai\\s+|=\\s*)?", _N), raw);
      b = re.search(add("canh\\s+ben\\s+(?:la\\s+|bang\\s+|dai\\s+|=\\s*)?", _N), raw);
      if (truthy(and(m, () => and(a, () => and(b, () => (eq(call(a, "group", 2), call(b, "group", 2)))))))) {
        least = div(_f(call(a, "group", 1)), ((call(m, "group", 1) === "tam") ? math.sqrt(3.0) : math.sqrt(2.0)));
        if ((num(_f(call(b, "group", 1))) <= num(least))) {
          return mod("Kh\u00f4ng c\u00f3 h\u00ecnh ch\u00f3p \u0111\u1ec1u nh\u01b0 v\u1eady: c\u1ea1nh \u0111\u00e1y %s th\u00ec c\u1ea1nh b\u00ean ph\u1ea3i d\u00e0i h\u01a1n %s.", [_say(call(a, "group", 1), call(a, "group", 2)), _say(call(M_, "fmt", div(math.floor(add(mul(least, 100), 0.5)), 100.0)), call(a, "group", 2))]);
        }
      }
      return "";
    }
    exports._N = _N;
    exports._mods = _mods;
    exports._f = _f;
    exports._say = _say;
    exports._center = _center;
    exports._at = _at;
    exports._chord_middle = _chord_middle;
    exports._line_apart = _line_apart;
    exports._twin = _twin;
    exports._with_tangent = _with_tangent;
    exports._arc_names = _arc_names;
    exports._half_ring = _half_ring;
    exports._CUT = _CUT;
    exports._diameter_cuts = _diameter_cuts;
    exports._lies = _lies;
    exports._ring_on = _ring_on;
    exports.first = first;
    exports.after = after;
    exports._around = _around;
    exports._through_corners = _through_corners;
    exports.clash = clash;
  })(H);

  /* ================ services/figure_data.py ================ */
  (function (exports) {
    let _V, _NOUN, _HOW, _COLOR;
    _V = "-?\\d+(?:[.,]\\d+)?";
    _NOUN = "(?:con|b\u1ea1n|h\u1ecdc\\s+sinh|em|ng\u01b0\u1eddi|c\u00e2y|qu\u1ea3|quy\u1ec3n|chi\u1ebfc|c\u00e1i|xe|hs)";
    _HOW = new Map([["m\u1ed9t", 1], ["hai", 2], ["ba", 3], ["b\u1ed1n", 4]]);
    function _f(s) {
      return pyfloat(call(str(s), "replace", ",", "."));
    }
    function _say(v) {
      let figure_chart;
      figure_chart = C;
      return call(call(figure_chart, "_fmt", v), "replace", ".", ",");
    }
    function _count(word) {
      let w;
      w = call(word, "lower");
      return ((has(_HOW, w)) ? at(_HOW, w) : Math.trunc(pyfloat(w)));
    }
    function two(text) {
      let m;
      m = re.search("bi\u1ec3u\\s*\u0111\u1ed3\\s+(?:h\u00ecnh\\s+)?(c\u1ed9t|qu\u1ea1t|\u0111o\u1ea1n\\s*th\u1eb3ng|tranh)(?:\\s+tr\u00f2n)?\\s+v\u00e0\\s+(?:v\u1ebd\\s+)?(?:bi\u1ec3u\\s*\u0111\u1ed3\\s+)?(?:h\u00ecnh\\s+)?(c\u1ed9t|qu\u1ea1t(?:\\s+tr\u00f2n)?|\u0111o\u1ea1n\\s*th\u1eb3ng|tranh)(?!\\s*k\u00e9p)", text, "i");
      return (truthy(and(m, () => (!eq(slice(call(call(m, "group", 1), "lower"), null, 3), slice(call(call(m, "group", 2), "lower"), null, 3))))) ? call(call(m, "group", 2), "lower") : "");
    }
    function only_second(text) {
      return re.sub("bi\u1ec3u\\s*\u0111\u1ed3\\s+(?:h\u00ecnh\\s+)?(?:c\u1ed9t|qu\u1ea1t|\u0111o\u1ea1n\\s*th\u1eb3ng|tranh)(?:\\s+tr\u00f2n)?\\s+v\u00e0\\s+(?:v\u1ebd\\s+)?(?:bi\u1ec3u\\s*\u0111\u1ed3\\s+)?(?=(?:h\u00ecnh\\s+)?(?:c\u1ed9t|qu\u1ea1t|\u0111o\u1ea1n\\s*th\u1eb3ng|tranh))", "bi\u1ec3u \u0111\u1ed3 ", str(or(text, () => "")), "i");
    }
    function _fractions(t) {
      let got;
      got = re.findall("(?<![\\d/.,])(\\d+)\\s*/\\s*(\\d+)(?![\\d/])", t);
      if (((num(iter(got).length) < num(1)) || iter(comp(got, function ([a, b], out) { out.push(((num(pyfloat(b)) <= num(0)) || (num(pyfloat(a)) >= num(pyfloat(b))))); })).some(truthy) || (has(t, "%")) || (num(iter(comp(got, function ([a, b], out) { out.push(div(pyfloat(a), pyfloat(b))); })).reduce((s, v) => s + num(v), 0)) > num(1.001)))) {
        return t;
      }
      if (truthy(re.search("[^\\d/.,]\\s\\d+(?!\\s*/|[\\d.,]*\\s*/)(?=\\s*(?:[,;.]|$))", t))) {
        return t;
      }
      return re.sub("(?<![\\d/.,])(\\d+)\\s*/\\s*(\\d+)(?![\\d/])", function (m) { return add(_say(div(mul(100.0, pyfloat(call(m, "group", 1))), pyfloat(call(m, "group", 2)))), "%"); }, t);
    }
    function _number_first(t) {
      let rx_;
      rx_ = add(add("(^|[,;:.\\n]|\\sv\u00e0|trong\\s+\u0111\u00f3|g\u1ed3m|\\sc\u00f3)(\\s*)(\\d+)\\s+(", _NOUN), ")\\s+([^\\d,;:.\\n]{2,40}?)(?=\\s*(?:[,;.\\n]|$|\\sv\u00e0\\s))");
      if (((num(iter(re.findall(rx_, t, "i")).length) < num(2)) || (num(iter(re.findall(add(add("[^\\d\\s,;:.(]\\s*:\\s*", _V), "\\s*(?:%|[^\\d\\s])"), t)).length) > num(1)))) {
        return t;
      }
      return re.sub(rx_, function (m) { return add(add(add(add(add(add(call(m, "group", 1), " "), call(call(m, "group", 5), "strip")), ": "), call(m, "group", 3)), " "), call(m, "group", 4)); }, t, "i");
    }
    function _compare(t) {
      let segs, known, s, p, i, m, k, ref, base, v, name, unit, part;
      segs = comp(re.split("([;,\\n](?!\\d)|\\.(?=\\s|$))", t), function (s, out) { out.push(s); });
      known = [];
      for (const it67 of iter(comp(range(0, iter(segs).length, 2), function (i, out) { out.push(at(segs, i)); })).slice()) {
        s = it67;
        p = re.match(add(add("^(.*?)\\s*(?:quy\u00ean\\s+g\u00f3p|tr\u1ed3ng|b\u00e1n)?\\s*(?:\u0111\u01b0\u1ee3c|l\u00e0|c\u00f3|:|=|\\s)*\\s*(?<![\\d.,/])(", _V), ")(?!\\s*/)\\s*[^\\d]*$"), s, "i");
        if (truthy(and(p, () => and(call(call(p, "group", 1), "strip"), () => !truthy(re.search("\\d\\s*/\\s*\\d|\\s(?:h\u01a1n|k\u00e9m|g\u1ea5p)\\s", s)))))) {
          call(known, "append", [call(call(call(p, "group", 1), "strip"), "lower"), _f(call(p, "group", 2))]);
        }
      }
      for (const it71 of iter(range(0, iter(segs).length, 2)).slice()) {
        i = it71;
        s = at(segs, i);
        m = re.match(add(add("^(.*?)\\s+(\u00edt\\s+h\u01a1n|k\u00e9m|nhi\u1ec1u\\s+h\u01a1n|cao\\s+h\u01a1n|th\u1ea5p\\s+h\u01a1n|h\u01a1n)\\s+(.+?)\\s+(", _V), ")\\s*([^\\d]*)$"), s, "i");
        k = re.match("^(.*?)\\s+(?:b\u1eb1ng\\s+|c\u00f3\\s+|\u0111\u01b0\u1ee3c\\s+)?(g\u1ea5p\\s+\u0111\u00f4i|g\u1ea5p\\s+(\\d+)\\s+l\u1ea7n|(?:m\u1ed9t\\s+)?n\u1eeda|\\d+\\s*/\\s*\\d+)\\s+(?:s\u1ed1\\s+\\S+\\s+)?(?:c\u1ee7a\\s+)?(.+?)\\s*$", s, "i");
        ref = call(call((truthy(m) ? call(m, "group", 3) : (truthy(k) ? call(k, "group", 4) : "")), "strip"), "lower");
        base = ((l) => l.length ? l[0] : null)(comp(known, function ([n, v], out) { if (!truthy(and(ref, () => (eq(slice(n, (-num(iter(ref).length)), null), ref))))) return; out.push(v); }));
        if ((base === null)) {
          continue;
        }
        if (truthy(m)) {
          v = (truthy(re.search("\u00edt|k\u00e9m|th\u1ea5p", call(m, "group", 2), "i")) ? sub(base, _f(call(m, "group", 4))) : add(base, _f(call(m, "group", 4))));
          [name, unit] = iter([call(m, "group", 1), add(" ", call(call(m, "group", 5), "strip"))]);
        } else {
          part = re.match("(\\d+)\\s*/\\s*(\\d+)", call(k, "group", 2));
          if (truthy(and(part, () => (pyfloat(call(part, "group", 2)) === 0)))) {
            return t;
          }
          v = mul(base, (truthy(part) ? div(pyfloat(call(part, "group", 1)), pyfloat(call(part, "group", 2))) : (truthy(re.search("\u0111\u00f4i", call(k, "group", 2), "i")) ? 2.0 : (truthy(call(k, "group", 3)) ? pyfloat(call(k, "group", 3)) : 0.5))));
          [name, unit] = iter([call(k, "group", 1), ""]);
        }
        name = call(re.sub("^\\s*(?:v\u00e0\\s+)?(?:s\u1ed1\\s+\\S+\\s+)?c\u1ee7a\\s+", "", name, "i"), "strip");
        if (truthy(and((i === 0), () => and((!has(name, ":")), () => re.search("bi\u1ec3u\\s*\u0111\u1ed3", name, "i"))))) {
          return t;
        }
        if (((num(v) < num(0)) || !truthy(name))) {
          return t;
        }
        put(segs, i, add(add(add(add(" ", name), ": "), _say(v)), unit));
        call(known, "append", [call(name, "lower"), v]);
      }
      if (truthy(re.search("[,;]\\s*(?:v\u00e0\\s+)?c\u1ee7a\\s", t))) {
        put(segs, 0, re.sub("\\s+c\u1ee7a\\s+(?=[^\\d]{1,20}\\s\\d[\\d.,]*\\s*\\S*$)", ": ", at(segs, 0)));
      }
      return call("", "join", segs);
    }
    function _rest(t) {
      let m, head, left, unit, whole, tail;
      m = re.search("[,;.]?\\s*(?:v\u00e0\\s+)?(?:s\u1ed1\\s+)?c\u00f2n\\s+l\u1ea1i\\s*(?:l\u00e0|:)?\\s+([^,.;\\d]{1,40}?)(?=\\s*(?:[,.;]|$))", t, "i");
      if (!truthy(m)) {
        return t;
      }
      head = slice(t, null, call(m, "start"));
      if ((has(head, "%"))) {
        left = sub(100.0, iter(comp(re.findall(add(add("(", _V), ")\\s*%"), head), function (x, out) { out.push(_f(x)); })).reduce((s, v) => s + num(v), 0));
        unit = "%";
      } else {
        whole = re.search("(?:c\u1ea3\\s+l\u1edbp|t\u1ed5ng(?:\\s+s\u1ed1|\\s+c\u1ed9ng)?|t\u1ea5t\\s+c\u1ea3|l\u1edbp|c\u00f3)\\s[^\\d,;.:]{0,20}(\\d+)\\s*([^\\d,;.:]{0,20}?)\\s*[,:]?\\s*(?=trong\\s+\u0111\u00f3|g\u1ed3m|:)(?:trong\\s+\u0111\u00f3|g\u1ed3m)?", head, "i");
        if (!truthy(whole)) {
          return t;
        }
        tail = slice(head, call(whole, "end"), null);
        left = sub(_f(call(whole, "group", 1)), iter(comp(re.findall(add(add("(?<![\\d.,])(", _V), ")"), tail), function (x, out) { out.push(_f(x)); })).reduce((s, v) => s + num(v), 0));
        [head, unit] = iter([add(add(slice(head, null, call(whole, "start")), ": "), re.sub("^\\s*[:,]\\s*", "", tail)), add(" ", call(whole, "group", 2))]);
        head = re.sub(":\\s*:", ":", head);
      }
      if ((num(left) <= num(0))) {
        return t;
      }
      return add(add(add(add(add(add(head, ", "), call(call(m, "group", 1), "strip")), ": "), _say(left)), unit), slice(t, call(m, "end"), null));
    }
    function _two_lists(t) {
      let m, names, nums;
      m = re.search(add(add(add(add("(?:^|[.;\\n])\\s*([^.;:,\\n]{2,30}):\\s*([^.;:\\n\\d]+?)\\s*[.;\\n]\\s*([^.;:,\\n]{2,30}):\\s*(", _V), "(?:\\s*,\\s+"), _V), ")+)\\s*(?=[.;\\n]|$)"), t);
      if (!truthy(m)) {
        return t;
      }
      names = comp(re.split(",|\\sv\u00e0\\s", call(m, "group", 2)), function (x, out) { if (!truthy(call(x, "strip"))) return; out.push(call(x, "strip")); });
      nums = comp(re.split(",\\s+", call(m, "group", 4)), function (x, out) { out.push(call(x, "strip")); });
      if (((num(iter(names).length) < num(2)) || (!eq(iter(names).length, iter(nums).length)))) {
        return t;
      }
      return add(add(add(add(add(add(add(add(add(add(slice(t, null, call(m, "start")), ". "), slice(t, call(m, "end"), null)), "\n"), call(m, "group", 1)), " | "), call(" | ", "join", names)), "\n"), call(m, "group", 3)), " | "), call(" | ", "join", nums));
    }
    function _tally(t) {
      let m, nums, kinds, n;
      m = re.search("((?:\\d+(?:\\s*[,;]\\s*|\\s+)){7,}\\d+)", t);
      if (truthy(or(!truthy(m), () => or(!truthy(re.search("t\u1ea7n\\s*s\u1ed1", t, "i")), () => re.search("[|\\[]", t))))) {
        return t;
      }
      nums = comp(re.findall("\\d+", call(m, "group", 1)), function (x, out) { out.push(Math.trunc(pyfloat(x))); });
      kinds = [];
      for (const it141 of iter(sorted(nums, function (v) { return v; })).slice()) {
        n = it141;
        if ((!has(kinds, n))) {
          call(kinds, "append", n);
        }
      }
      if ((num(iter(kinds).length) > num(14))) {
        return t;
      }
      return add(add(add(add(re.sub("\\s*:?\\s*$", "", re.sub("\\bc\u1ee7a\\s+\\d+\\s+\\S+", "", slice(t, null, call(m, "start")))), "\nGi\u00e1 tr\u1ecb | "), call(" | ", "join", comp(kinds, function (k, out) { out.push(str(k)); }))), "\nT\u1ea7n s\u1ed1 | "), call(" | ", "join", comp(kinds, function (k, out) { out.push(str(iter(comp(nums, function (n, out) { if (!(eq(n, k))) return; out.push(n); })).length)); })));
    }
    function prepare(t) {
      if (truthy(two(t))) {
        t = re.sub("(bi\u1ec3u\\s*\u0111\u1ed3\\s+(?:h\u00ecnh\\s+)?(?:c\u1ed9t|qu\u1ea1t|\u0111o\u1ea1n\\s*th\u1eb3ng|tranh)(?:\\s+tr\u00f2n)?)\\s+v\u00e0\\s+(?:v\u1ebd\\s+)?(?:bi\u1ec3u\\s*\u0111\u1ed3\\s+)?(?:h\u00ecnh\\s+)?(?:c\u1ed9t|qu\u1ea1t|\u0111o\u1ea1n\\s*th\u1eb3ng|tranh)(?:\\s+tr\u00f2n)?", "\\1", t, "i");
      }
      if (truthy(re.search("gh\u00e9p\\s*nh\u00f3m", t, "i"))) {
        t = re.sub("(?<![\\d.,])(\\d+(?:,\\d+)?)\\s*-\\s*(\\d+(?:,\\d+)?)(?=\\s*:)", "\ue001\\1\ue002\\2\ue003", t);
      }
      if ((has(t, "|"))) {
        return t;
      }
      if (truthy(re.search("qu\u1ea1t|bi\u1ec3u\\s*\u0111\u1ed3\\s+(?:h\u00ecnh\\s+)?tr\u00f2n", t, "i"))) {
        t = _fractions(t);
      }
      return _tally(_two_lists(_rest(_compare(_number_first(t)))));
    }
    function wants_spread(text) {
      let t;
      t = call(str(or(text, () => "")), "lower");
      if (truthy(re.search("bi\u1ec3u\\s*\u0111\u1ed3\\s*(?:h\u00ecnh\\s*)?h\u1ed9p", t))) {
        return "box";
      }
      return (truthy(re.search("th\u00e2n\\s*(?:v\u00e0\\s*)?l\u00e1", t)) ? "stem" : "");
    }
    function _runs(t) {
      let out_, m, name;
      out_ = [];
      for (const it174 of iter(re.finditer(add(add(add(add("(?<![\\d.,])(", _V), "(?:\\s*[,;]\\s+"), _V), "(?![\\d]*\\s*:)){4,})"), t)).slice()) {
        m = it174;
        name = re.search("([^:;.,\\n]{1,24}):\\s*$", slice(t, null, call(m, "start")));
        call(out_, "append", [(truthy(name) ? call(call(name, "group", 1), "strip") : ""), comp(re.split("\\s*[,;]\\s+", call(m, "group", 1)), function (x, out) { out.push(_f(x)); })]);
      }
      return out_;
    }
    function _middle(xs) {
      let n;
      n = iter(xs).length;
      return (truthy(mod(n, 2)) ? at(xs, Math.floor(div(n, 2))) : div(add(at(xs, sub(Math.floor(div(n, 2)), 1)), at(xs, Math.floor(div(n, 2)))), 2.0));
    }
    function quartiles(values) {
      let xs, half;
      xs = sorted(values, function (v) { return v; });
      half = Math.floor(div(iter(xs).length, 2));
      return [at(xs, 0), _middle(slice(xs, null, half)), _middle(xs), _middle(slice(xs, sub(iter(xs).length, half), null)), at(xs, (-1))];
    }
    function spread(text) {
      let figure_chart, figure_diagram, t, runs, five, low, high, step_, lo, hi, left, k, items, bottom, i, q, y, v, last, j, x, low_;
      figure_chart = C;
      figure_diagram = D;
      t = call(figure_chart, "_clean", text);
      runs = _runs(t);
      if ((!truthy(runs) || (num(iter(runs).length) > num(4)))) {
        return null;
      }
      if ((wants_spread(text) === "stem")) {
        return ((iter(runs).length === 1) ? _stem(at(at(runs, 0), 1)) : null);
      }
      five = comp(runs, function (r, out) { out.push(quartiles(at(r, 1))); });
      [low, high] = iter([pick(comp(five, function (q, out) { out.push(at(q, 0)); }), null, -1, undefined), pick(comp(five, function (q, out) { out.push(at(q, 4)); }), null, 1, undefined)]);
      if ((num(high) <= num(low))) {
        return null;
      }
      step_ = call(figure_chart, "_step", div(sub(high, low), 8.0), iter(comp(five, function (q, out) { iter([at(q, 0), at(q, 4)]).forEach(function (v) { out.push((eq(v, math.floor(v)))); }); })).every(truthy));
      [lo, hi] = iter([mul(math.floor(add(div(low, step_), 1e-09)), step_), mul(math.ceil(sub(div(high, step_), 1e-09)), step_)]);
      left = add(30.0, ((num(iter(runs).length) > num(1)) ? mul(7.5, pick(comp(runs, function (r, out) { out.push(iter(at(r, 0)).length); }), null, 1, undefined)) : 0.0));
      k = div(sub(470.0, left), sub(hi, lo));
      function at_(v) {
        return add(left, mul(sub(v, lo), k));
      }
      [items, bottom] = iter([[], add(30.0, mul(80.0, iter(runs).length))]);
      for (const it212 of iter(iter(five).map((v, i) => [i, v])).slice()) {
        [i, q] = iter(it212);
        y = add(48.0, mul(80.0, i));
        if (truthy(and(at(at(runs, i), 0), () => (num(iter(runs).length) > num(1))))) {
          call(items, "append", call(figure_diagram, "_text", 8, add(y, 5), 14, at(at(runs, i), 0), "start"));
        }
        if (Array.isArray(items)) items.push(...iter([call(figure_diagram, "_line", at_(at(q, 0)), y, at_(at(q, 1)), y, figure_diagram.INK, 1.6, false), call(figure_diagram, "_line", at_(at(q, 3)), y, at_(at(q, 4)), y, figure_diagram.INK, 1.6, false), ["poly", [[at_(at(q, 1)), sub(y, 18)], [at_(at(q, 3)), sub(y, 18)], [at_(at(q, 3)), add(y, 18)], [at_(at(q, 1)), add(y, 18)]], "#cfe0fb", figure_diagram.INK], call(figure_diagram, "_line", at_(at(q, 2)), sub(y, 18), at_(at(q, 2)), add(y, 18), figure_diagram.BLUE, 2.6, false)]));
        else items = add(items, [call(figure_diagram, "_line", at_(at(q, 0)), y, at_(at(q, 1)), y, figure_diagram.INK, 1.6, false), call(figure_diagram, "_line", at_(at(q, 3)), y, at_(at(q, 4)), y, figure_diagram.INK, 1.6, false), ["poly", [[at_(at(q, 1)), sub(y, 18)], [at_(at(q, 3)), sub(y, 18)], [at_(at(q, 3)), add(y, 18)], [at_(at(q, 1)), add(y, 18)]], "#cfe0fb", figure_diagram.INK], call(figure_diagram, "_line", at_(at(q, 2)), sub(y, 18), at_(at(q, 2)), add(y, 18), figure_diagram.BLUE, 2.6, false)]);
        for (const it219 of iter([at(q, 0), at(q, 4)]).slice()) {
          v = it219;
          call(items, "append", call(figure_diagram, "_line", at_(v), sub(y, 9), at_(v), add(y, 9), figure_diagram.INK, 1.6, false));
        }
        last = (-99.0);
        for (const it222 of iter(range(5)).slice()) {
          j = it222;
          if ((has(slice(q, null, j), at(q, j)))) {
            continue;
          }
          x = at_(at(q, j));
          low_ = (num(sub(x, last)) < num(24.0));
          call(items, "append", call(figure_diagram, "_text", x, (truthy(low_) ? add(y, 34) : sub(y, 24)), 12, _say(at(q, j))));
          last = (truthy(low_) ? (-99.0) : x);
        }
      }
      call(items, "append", call(figure_diagram, "_line", sub(left, 8), bottom, 482, bottom, figure_diagram.INK, 1.4, false));
      for (const it230 of iter(range(add(Math.trunc(pyfloat(math.floor(add(div(sub(hi, lo), step_), 0.5)))), 1))).slice()) {
        j = it230;
        call(items, "append", call(figure_diagram, "_line", at_(add(lo, mul(step_, j))), sub(bottom, 4), at_(add(lo, mul(step_, j))), add(bottom, 4), figure_diagram.INK, 1.2, false));
        call(items, "append", call(figure_diagram, "_text", at_(add(lo, mul(step_, j))), add(bottom, 19), 12, _say(add(lo, mul(step_, j)))));
      }
      return call(figure_diagram, "_scene", 500.0, add(bottom, 30.0), items);
    }
    function _stem(values) {
      let figure_diagram, xs, first, last, items, y, stem;
      figure_diagram = D;
      if (iter(comp(values, function (v, out) { out.push(((!eq(v, math.floor(v))) || (num(v) < num(0)))); })).some(truthy)) {
        return null;
      }
      xs = comp(sorted(values, function (v) { return v; }), function (v, out) { out.push(Math.trunc(pyfloat(v))); });
      [first, last] = iter([Math.floor(div(at(xs, 0), 10)), Math.floor(div(at(xs, (-1)), 10))]);
      if ((num(sub(last, first)) > num(14))) {
        return null;
      }
      items = [call(figure_diagram, "_text", 60, 26, 14, "Th\u00e2n"), call(figure_diagram, "_text", 110, 26, 14, "L\u00e1", "start"), call(figure_diagram, "_line", 20, 36, 380, 36, figure_diagram.INK, 1.4, false)];
      y = 58.0;
      for (const it246 of iter(range(first, add(last, 1))).slice()) {
        stem = it246;
        call(items, "append", call(figure_diagram, "_text", 60, y, 16, str(stem)));
        call(items, "append", call(figure_diagram, "_text", 110, y, 16, call("  ", "join", comp(xs, function (x, out) { if (!(eq(Math.floor(div(x, 10)), stem))) return; out.push(str(mod(x, 10))); })), "start"));
        y = add(y, 24);
      }
      call(items, "append", call(figure_diagram, "_line", 88, 12, 88, sub(y, 14), figure_diagram.INK, 1.4, false));
      call(items, "append", call(figure_diagram, "_text", 20, add(y, 8), 12, mod("%d | %d ngh\u0129a l\u00e0 %d", [Math.floor(div(at(xs, 0), 10)), mod(at(xs, 0), 10), at(xs, 0)]), "start", figure_diagram.SOFT));
      return call(figure_diagram, "_scene", 400.0, add(y, 20), items);
    }
    _COLOR = "(\u0111\u1ecf|xanh|v\u00e0ng|tr\u1eafng|\u0111en|t\u00edm|h\u1ed3ng|cam|n\u00e2u)";
    function _over(a, b) {
      return mod("%d/%d", [a, b]);
    }
    function _bag(t) {
      let got, m, turns, back, paths, _i, more, path, left, whole, j;
      got = re.findall(add("(\\d+)\\s+(?:vi\u00ean\\s+|qu\u1ea3\\s+)?(?:bi\\s+|b\u00f3ng\\s+|c\u1ea7u\\s+|th\u1ebb\\s+|m\u00e0u\\s+)*", _COLOR), t, "i");
      m = re.search("(?:l\u1ea5y|r\u00fat|b\u1ed1c|ch\u1ecdn)[^.;\\d]{0,40}?(\\d|hai|ba)\\s+(?:vi\u00ean|bi|qu\u1ea3|l\u1ea7n|l\u01b0\u1ee3t|th\u1ebb|b\u00f3ng)", t, "i");
      if (((num(iter(got).length) < num(2)) || (num(iter(got).length) > num(4)) || !truthy(m) || !truthy(re.search("l\u1ea7n\\s+l\u01b0\u1ee3t|\\bl\u1ea7n\\b|ho\u00e0n\\s+l\u1ea1i|tr\u1ea3\\s+l\u1ea1i", t, "i")))) {
        return null;
      }
      [turns, back] = iter([_count(call(m, "group", 1)), !truthy(re.search("kh\u00f4ng\\s+(?:ho\u00e0n|tr\u1ea3|b\u1ecf)", t, "i"))]);
      if (((num(turns) < num(1)) || (num(turns) > num(3)))) {
        return null;
      }
      paths = [[[], comp(got, function ([c, _n], out) { out.push(Math.trunc(pyfloat(c))); })]];
      for (const it274 of iter(range(turns)).slice()) {
        _i = it274;
        more = [];
        for (const it276 of iter(paths).slice()) {
          [path, left] = iter(it276);
          whole = iter(left).reduce((s, v) => s + num(v), 0);
          for (const it278 of iter(range(iter(got).length)).slice()) {
            j = it278;
            if ((num(at(left, j)) > num(0))) {
              call(more, "append", [add(path, [add(add(call(at(at(got, j), 1), "lower"), " "), _over(at(left, j), whole))]), (truthy(back) ? left : comp(range(iter(left).length), function (x, out) { out.push(sub(at(left, x), ((eq(x, j)) ? 1 : 0))); }))]);
            }
          }
        }
        paths = more;
      }
      if ((num(iter(paths).length) > num(27))) {
        return null;
      }
      return (iter(comp(paths, function (p, out) { out.push((eq(iter(at(p, 0)).length, turns))); })).every(truthy) ? comp(paths, function (p, out) { out.push(at(p, 0)); }) : null);
    }
    function _shots(t) {
      let m, n, pair, turns, v, level, out_, _i;
      m = re.search("x\u00e1c\\s*su\u1ea5t[^\\d]{0,60}?(0[.,]\\d+)", t, "i");
      n = re.search("(\\d|hai|ba|b\u1ed1n)\\s+(?:ph\u00e1t|l\u1ea7n|vi\u00ean|c\u00fa|l\u01b0\u1ee3t|qu\u1ea3|tr\u1eadn|v\u00e1n)", t, "i");
      if (truthy(or(!truthy(m), () => or(!truthy(n), () => re.search("P\\s*\\(", t))))) {
        return null;
      }
      pair = ((l) => l.length ? l[0] : null)(comp([["tr\u00fang", "tr\u01b0\u1ee3t"], ["th\u1eafng", "thua"], ["\u0111\u1ed7", "tr\u01b0\u1ee3t"], ["n\u1ea3y m\u1ea7m", "kh\u00f4ng n\u1ea3y m\u1ea7m"]], function (p, out) { if (!truthy(re.search(at(p, 0), t, "i"))) return; out.push(p); }));
      [turns, v] = iter([_count(call(n, "group", 1)), _f(call(m, "group", 1))]);
      if ((!truthy(pair) || (num(turns) < num(1)) || (num(turns) > num(4)))) {
        return null;
      }
      [level, out_] = iter([[add(add(at(pair, 0), " "), _say(v)), add(add(at(pair, 1), " "), _say(sub(1.0, v)))], [[]]]);
      for (const it297 of iter(range(turns)).slice()) {
        _i = it297;
        out_ = comp(out_, function (p, out) { iter(level).forEach(function (x) { out.push(add(p, [x])); }); });
      }
      return out_;
    }
    function _until(t) {
      let m, n, top, stop, go;
      m = re.search("\u0111\u1ed3ng\\s*xu.*?(?:\u0111\u1ebfn\\s+khi|t\u1edbi\\s+khi|cho\\s+\u0111\u1ebfn)[^.;]*?(ng\u1eeda|s\u1ea5p)", t, "i");
      if (!truthy(m)) {
        return null;
      }
      n = re.search("t\u1ed1i\\s+\u0111a\\s+(\\d|hai|ba|b\u1ed1n)|kh\u00f4ng\\s+qu\u00e1\\s+(\\d|hai|ba|b\u1ed1n)", t, "i");
      top = (truthy(n) ? _count(or(call(n, "group", 1), () => call(n, "group", 2))) : 3);
      if (((num(top) < num(1)) || (num(top) > num(5)))) {
        return null;
      }
      [stop, go] = iter(((call(call(m, "group", 1), "lower") === "ng\u1eeda") ? ["N", "S"] : ["S", "N"]));
      return add(comp(range(top), function (i, out) { out.push(add(comp(range(i), function (_k, out) { out.push(go); }), [stop])); }), [comp(range(top), function (_k, out) { out.push(go); })]);
    }
    function _orders(t) {
      let m, names, out_, _i;
      m = re.search("x\u1ebfp[^.;:]*?((?:[A-Z\u0110][a-z\u00e0-\u1ef9]*)(?:\\s*(?:,|v\u00e0)\\s*(?:[A-Z\u0110][a-z\u00e0-\u1ef9]*)){1,3})(?=\\s+(?:th\u00e0nh|v\u00e0o|\u0111\u1ee9ng|ng\u1ed3i|theo)|\\s*[.;]|\\s*$)", t);
      if (!truthy(m)) {
        return null;
      }
      names = comp(re.split(",|\\sv\u00e0\\s", call(m, "group", 1)), function (x, out) { if (!truthy(call(x, "strip"))) return; out.push(call(x, "strip")); });
      out_ = [[]];
      for (const it320 of iter(range(iter(names).length)).slice()) {
        _i = it320;
        out_ = comp(out_, function (p, out) { iter(names).forEach(function (x) { if (!(!has(p, x))) return; out.push(add(p, [x])); }); });
      }
      return out_;
    }
    function _given(t) {
      let s, a, b, c, x, y, z;
      s = call(call(call(call(call(call(re.sub("\\s+", "", t), "replace", "kh\u00f4ngA", "~A"), "replace", "\u00acA", "~A"), "replace", "A\u0305", "~A"), "replace", "\\overline{A}", "~A"), "replace", "\\bar{A}", "~A"), "replace", "A'", "~A");
      [a, b, c] = iter([re.search("P\\(A\\)=(0[.,]\\d+)", s), re.search("P\\(B[|/]A\\)=(0[.,]\\d+)", s), re.search("P\\(B[|/]~A\\)=(0[.,]\\d+)", s)]);
      if ((!truthy(a) || !truthy(b) || !truthy(c))) {
        return null;
      }
      [x, y, z] = iter([_f(call(a, "group", 1)), _f(call(b, "group", 1)), _f(call(c, "group", 1))]);
      return [[add("A ", _say(x)), add("B ", _say(y))], [add("A ", _say(x)), add("kh\u00f4ng B ", _say(sub(1, y)))], [add("kh\u00f4ng A ", _say(sub(1, x))), add("B ", _say(z))], [add("kh\u00f4ng A ", _say(sub(1, x))), add("kh\u00f4ng B ", _say(sub(1, z)))]];
    }
    function _games(t) {
      let m, level, out_, _i;
      m = re.search("(\\d|hai|ba)\\s+(?:tr\u1eadn|v\u00e1n|l\u1ea7n|v\u00f2ng|l\u01b0\u1ee3t)[^.;]*?(?:c\u00f3\\s+th\u1ec3|k\u1ebft\\s+qu\u1ea3\\s+l\u00e0)\\s+(?:l\u00e0\\s+)?([^.;\\d:]+)", t, "i");
      if (!truthy(m)) {
        return null;
      }
      level = comp(re.split(",|\\sho\u1eb7c\\s|\\sv\u00e0\\s", call(m, "group", 2)), function (x, out) { if (!truthy(call(x, "strip"))) return; out.push(call(x, "strip")); });
      if (((num(iter(level).length) < num(2)) || (num(iter(level).length) > num(4)) || iter(comp(level, function (x, out) { out.push((num(iter(x).length) > num(16))); })).some(truthy))) {
        return null;
      }
      out_ = [[]];
      for (const it343 of iter(range(_count(call(m, "group", 1)))).slice()) {
        _i = it343;
        out_ = comp(out_, function (p, out) { iter(level).forEach(function (x) { out.push(add(p, [x])); }); });
      }
      return out_;
    }
    function paths(t) {
      let make, got;
      for (const it349 of iter([_given, _until, _bag, _shots, _orders, _games]).slice()) {
        make = it349;
        got = make(t);
        if (truthy(got)) {
          return got;
        }
      }
      return null;
    }
    exports._V = _V;
    exports._NOUN = _NOUN;
    exports._HOW = _HOW;
    exports._f = _f;
    exports._say = _say;
    exports._count = _count;
    exports.two = two;
    exports.only_second = only_second;
    exports._fractions = _fractions;
    exports._number_first = _number_first;
    exports._compare = _compare;
    exports._rest = _rest;
    exports._two_lists = _two_lists;
    exports._tally = _tally;
    exports.prepare = prepare;
    exports.wants_spread = wants_spread;
    exports._runs = _runs;
    exports._middle = _middle;
    exports.quartiles = quartiles;
    exports.spread = spread;
    exports._stem = _stem;
    exports._COLOR = _COLOR;
    exports._over = _over;
    exports._bag = _bag;
    exports._shots = _shots;
    exports._until = _until;
    exports._orders = _orders;
    exports._given = _given;
    exports._games = _games;
    exports.paths = paths;
  })(J);

  /* ================ services/figure_solid.py ================ */
  (function (exports) {
    let _N;
    _N = "(\\d+(?:[.,]\\d+)?)\\s*(cm|dm|mm|m)?(?![a-z\\d])";
    function _mods() {
      let figure_rules, figure_more;
      figure_rules = R;
      figure_more = M;
      return [figure_rules, figure_more];
    }
    function _f(s) {
      return pyfloat(call(s, "replace", ",", "."));
    }
    function _said(raw, words) {
      let m;
      m = re.search(add(add(add("\\b(?:", words), ")\\s*(?:la|bang|=|dai)?\\s*"), _N), raw);
      return (truthy(m) ? [_f(call(m, "group", 1)), call(add(add(call(call(m, "group", 1), "replace", ".", ","), " "), or(call(m, "group", 2), () => "")), "strip")] : [0.0, ""]);
    }
    function _free(P, names) {
      return ((l) => l.length ? l[0] : "")(comp(names, function (n, out) { if (!(!has(P, n))) return; out.push(n); }));
    }
    function foot(raw, top, base, P) {
      let R_, _M, face, both, same, one, a, b, mid, said, name, equal, right, o;
      [R_, _M] = iter(_mods());
      face = add(add("\\(?\\s*", top), "([A-Z])([A-Z])\\s*\\)?");
      both = re.search(add(add(add(face, "\\s*(?:va|,)\\s*(?:mat\\s*(?:phang|ben)\\s*)?"), face), "\\s+(?:cung\\s+|deu\\s+)?vuong\\s*goc\\s+(?:voi\\s+)?(?:mat\\s*(?:phang\\s*)?)?(?:day|\\()"), raw);
      if (truthy(both)) {
        same = comp([call(both, "group", 1), call(both, "group", 2)], function (x, out) { if (!(has([call(both, "group", 3), call(both, "group", 4)], x))) return; out.push(x); });
        return (((iter(same).length === 1) && (has(P, at(same, 0)))) ? [at(same, 0), at(P, at(same, 0)), []] : null);
      }
      one = re.search(add(add(add(face, "\\s+(?:la\\s+)?(?:tam\\s*giac\\s+)?(deu|(?:vuong\\s*)?can)?[^.;]{0,40}?(?:va\\s+)?(?:nam\\s+trong\\s+mat\\s*phang\\s+)?vuong\\s*goc\\s+(?:voi\\s+)?(?:mat\\s*(?:phang\\s*)?)?(?:day|\\(\\s*"), slice(call("", "join", base), null, 3)), ")"), raw);
      if (truthy(and(one, () => and(call(one, "group", 3), () => and((has(P, call(one, "group", 1))), () => and((has(P, call(one, "group", 2))), () => (!eq(call(one, "group", 1), call(one, "group", 2))))))))) {
        [a, b] = iter([call(one, "group", 1), call(one, "group", 2)]);
        mid = call(R_, "_mid", at(P, a), at(P, b));
        said = re.search(add(add(add(add(add(add("\\b([A-Z])\\s+la\\s+trung\\s*diem\\s+(?:cua\\s+)?(?:canh\\s+)?(?:", a), b), "|"), b), a), ")\\b"), raw);
        name = (truthy(and(said, () => (!has(P, call(said, "group", 1))))) ? call(said, "group", 1) : _free(P, ["H", "I", "K", "M"]));
        return (truthy(name) ? [name, mid, [name]] : null);
      }
      equal = or(re.search(add(add("\\b", call("\\s*=\\s*", "join", comp(base, function (x, out) { out.push(add(top, x)); }))), "\\b"), raw), () => re.search(add(add("canh\\s+ben\\s+bang\\s+nhau|cach\\s+deu\\s+(?:cac\\s+dinh|", call("\\s*,\\s*", "join", base)), ")"), raw));
      if (truthy(and((iter(base).length === 3), () => equal))) {
        right = re.search("vuong\\s*(?:can\\s*)?tai\\s+([A-Z])\\b", raw);
        name = _free(P, ["H", "O", "I"]);
        if (truthy(and(right, () => (has(base, call(right, "group", 1)))))) {
          [a, b] = iter(comp(base, function (x, out) { if (!(!eq(x, call(right, "group", 1)))) return; out.push(x); }));
          return [name, call(R_, "_mid", at(P, a), at(P, b)), [name, call(right, "group", 1), a, b]];
        }
        if (truthy(re.search("deu\\b", raw))) {
          return [name, [div(iter(comp(base, function (x, out) { out.push(at(at(P, x), 0)); })).reduce((s, v) => s + num(v), 0), 3.0), div(iter(comp(base, function (x, out) { out.push(at(at(P, x), 1)); })).reduce((s, v) => s + num(v), 0), 3.0)], [name]];
        }
      }
      if (truthy(and((iter(base).length === 4), () => or(equal, () => re.search(add(add(add(add(add(add(add(add(add(add(top, at(base, 0)), "\\s*=\\s*"), top), at(base, 2)), "\\b.*"), top), at(base, 1)), "\\s*=\\s*"), top), at(base, 3)), raw))))) {
        o = re.search("\\btam\\s+(?:la\\s+)?([A-Z])\\b|\\b([A-Z])\\s+la\\s+(?:tam|giao\\s*diem)", raw);
        name = (truthy(o) ? or(call(o, "group", 1), () => call(o, "group", 2)) : "");
        name = (truthy(and(name, () => and((!eq(name, top)), () => (!has(base, name))))) ? name : _free(P, ["O", "H", "I"]));
        return [name, call(R_, "_intersect", at(P, at(base, 0)), at(P, at(base, 2)), at(P, at(base, 1)), at(P, at(base, 3))), [name]];
      }
      return null;
    }
    function _coef(raw, a, b) {
      let m;
      m = re.search(add(add(add(add(add(add("\\b(?:", a), b), "|"), b), a), ")\\s*=\\s*(?:[A-Z]{2}\\s*=\\s*)*(\\d+(?:[.,]\\d+)?)?\\s*(a\\b|cm|dm|mm|m\\b|(?=[\\s,.;]|$))"), raw);
      return (truthy(m) ? (truthy(call(m, "group", 1)) ? _f(call(m, "group", 1)) : ((call(m, "group", 2) === "a") ? 1.0 : 0.0)) : 0.0);
    }
    function trapezoid(raw, base) {
      let a, b, c, d, m, ad, bc, ratio, wide;
      [a, b, c, d] = iter(base);
      m = re.search("vuong\\s*tai\\s+([A-Z])\\s*(?:va|,)\\s*([A-Z])\\b", raw);
      if ((!truthy(m) || (!eq(sorted([call(m, "group", 1), call(m, "group", 2)], null), sorted([a, b], null))))) {
        return null;
      }
      [ad, bc] = iter([_coef(raw, a, d), _coef(raw, b, c)]);
      ratio = (truthy(and(ad, () => bc)) ? div(bc, ad) : 0.5);
      if (!((num(0.2) <= num(ratio) && num(ratio) <= num(3.0)))) {
        return null;
      }
      wide = div(4.4, pick([1.0, ratio], null, 1, undefined));
      return [[[1.9, 1.5], [0.0, 0.0], [mul(wide, ratio), 0.0], [add(1.9, wide), 1.5]], [[d, a, b], [a, b, c]]];
    }
    function crooked(raw, base) {
      if (truthy(or(re.search("khong\\s+(?:song\\s*song|phai\\s+(?:la\\s+)?hinh)", raw), () => re.search("tu\\s*giac\\s+loi|day\\s+(?:[A-Z]{4}\\s+)?la\\s+(?:mot\\s+)?tu\\s*giac\\b", raw)))) {
        return [[0.2, 1.6], [1.6, 0.0], [3.4, (-0.2)], [5.4, 2.2]];
      }
      return null;
    }
    function meet(s, raw, top, base) {
      let R_, _M, P, m, a, b, c, d, u, v, k, p, q, hit, diagonal, name, x, y, near;
      [R_, _M] = iter(_mods());
      P = s.points;
      m = re.search(add(add(add(add("giao\\s*tuyen[^.;]*?\\(\\s*", top), "([A-Z])([A-Z])\\s*\\)\\s*(?:va|voi|,)\\s*(?:mat\\s*phang\\s*)?\\(\\s*"), top), "([A-Z])([A-Z])\\s*\\)"), raw);
      if ((!truthy(m) || (iter(base).length !== 4))) {
        return null;
      }
      [a, b, c, d] = iter([call(m, "group", 1), call(m, "group", 2), call(m, "group", 3), call(m, "group", 4)]);
      if ((iter(comp([a, b, c, d], function (x, out) { out.push((!has(base, x))); })).some(truthy) || (num(iter(new PySet([a, b, c, d])).length) < num(4)))) {
        return null;
      }
      [u, v] = iter([call(R_, "_sub2", at(P, b), at(P, a)), call(R_, "_sub2", at(P, d), at(P, c))]);
      if ((num(Math.abs(num(sub(mul(at(u, 0), at(v, 1)), mul(at(u, 1), at(v, 0)))))) < num(mul(mul(0.05, math.hypot(at(u, 0), at(u, 1))), math.hypot(at(v, 0), at(v, 1)))))) {
        k = div(1.7, math.hypot(at(u, 0), at(u, 1)));
        p = call(R_, "_helper", s, "t", sub(at(at(P, top), 0), mul(k, at(u, 0))), sub(at(at(P, top), 1), mul(k, at(u, 1))));
        q = call(R_, "_helper", s, "t", add(at(at(P, top), 0), mul(k, at(u, 0))), add(at(at(P, top), 1), mul(k, at(u, 1))));
        call(s, "seg", p, q);
        call(s.texts, "append", new Map([["x", at(at(P, q), 0)], ["y", at(at(P, q), 1)], ["t", "d"], ["dx", 10.0], ["dy", 0.0]]));
        call(s.parallel, "append", [[a, b], [c, d]]);
        return null;
      }
      hit = call(R_, "_intersect", at(P, a), at(P, b), at(P, c), at(P, d));
      if (((hit === null) || (num(pick([Math.abs(num(at(hit, 0))), Math.abs(num(at(hit, 1)))], null, 1, undefined)) > num(16)))) {
        return null;
      }
      diagonal = (Math.abs(num(sub(call(base, "index", a), call(base, "index", b)))) === 2);
      if (iter(comp(P, function (n, out) { out.push((num(call(R_, "_dist", hit, at(P, n))) < num(1e-06))); })).some(truthy)) {
        name = ((l) => l.length ? l[0] : (() => { throw new PyErr('StopIteration'); })())(comp(P, function (n, out) { if (!(num(call(R_, "_dist", hit, at(P, n))) < num(1e-06))) return; out.push(n); }));
      } else {
        name = _free(P, (truthy(diagonal) ? ["O", "I", "E"] : ["E", "I", "K"]));
        if (!truthy(name)) {
          return null;
        }
        put(P, name, hit);
      }
      if (truthy(diagonal)) {
        call(s, "seg", a, b, true);
        call(s, "seg", c, d, true);
        call(s, "seg", top, name, true);
        return null;
      }
      for (const it131 of iter([[a, b], [c, d]]).slice()) {
        [x, y] = iter(it131);
        near = ((num(call(R_, "_dist", at(P, x), hit)) < num(call(R_, "_dist", at(P, y), hit))) ? x : y);
        call(s, "seg", near, name);
      }
      call(s, "seg", top, name);
      return null;
    }
    function lean(raw, n, flat) {
      let top, a, b, c, P, R_, _M, center, m, said, name;
      [top, [a, b, c]] = iter([at(n, 3), [at(n, 0), at(n, 1), at(n, 2)]]);
      P = new Map([[a, at(flat, 0)], [b, at(flat, 1)], [c, at(flat, 2)]]);
      [R_, _M] = iter(_mods());
      center = [div(iter(comp(flat, function (p, out) { out.push(at(p, 0)); })).reduce((s, v) => s + num(v), 0), 3.0), div(iter(comp(flat, function (p, out) { out.push(at(p, 1)); })).reduce((s, v) => s + num(v), 0), 3.0)];
      if (truthy(re.search(add(add(top, "\\s+cach\\s+deu\\s+(?:(?:ba|cac)\\s+(?:diem|dinh)\\s+)?"), a), raw))) {
        return [((!has(n, "G")) ? "G" : "H"), center];
      }
      if (!truthy(re.search(add(add(add(add("hinh\\s*chieu\\b[^.;]*\\b", top), "\\b|\\b"), top), "([A-Z])\\s*(?:vuong\\s*goc|\\u22a5)\\s*(?:voi\\s+)?(?:mat\\s*phang\\s*)?(?:day|\\()"), raw))) {
        return null;
      }
      m = re.search("trung\\s*diem\\s+([A-Z])?\\s*(?:cua\\s+)?(?:canh\\s+)?([A-Z])([A-Z])\\b", raw);
      if (truthy(and(m, () => and((has(P, call(m, "group", 2))), () => (has(P, call(m, "group", 3))))))) {
        said = re.search("\\b([A-Z])\\s+la\\s+trung\\s*diem", raw);
        name = or(call(m, "group", 1), () => or((truthy(said) ? call(said, "group", 1) : ""), () => "H"));
        return [((!has(n, name)) ? name : "H"), call(R_, "_mid", at(P, call(m, "group", 2)), at(P, call(m, "group", 3)))];
      }
      m = re.search("trong\\s*tam\\s+([A-Z])?\\b|\\b([A-Z])\\s+la\\s+trong\\s*tam", raw);
      if (truthy(m)) {
        name = or(call(m, "group", 1), () => or(call(m, "group", 2), () => "G"));
        return [((!has(n, name)) ? name : "G"), center];
      }
      return null;
    }
    function named_lines(s, raw, groups) {
      let R_, _M, P, m, names, k, a, b, q, hit;
      [R_, _M] = iter(_mods());
      P = s.points;
      function join(a, b) {
        if (((has(P, a)) && (has(P, b)) && (!eq(a, b)) && !truthy(call(R_, "_on_edge", s, a, b)))) {
          call(s, "seg", a, b);
        }
        return null;
      }
      for (const it167 of iter(re.finditer("(?:mat\\s*cheo|mat\\s*phang|mp)\\s*\\(?\\s*([A-Z]{3,4})\\b", raw)).slice()) {
        m = it167;
        names = call(m, "group", 1);
        if ((iter(comp(names, function (x, out) { out.push((!has(P, x))); })).some(truthy) || iter(comp(groups, function (g, out) { out.push(iter(comp(names, function (x, out) { out.push((has(g, x))); })).every(truthy)); })).some(truthy))) {
          continue;
        }
        for (const it171 of iter(range(iter(names).length)).slice()) {
          k = it171;
          join(at(names, k), at(names, mod(add(k, 1), iter(names).length)));
        }
      }
      for (const it173 of iter(re.finditer("(?:duong\\s*cheo|khoang\\s*cach\\s+giua|goc\\s+giua|cheo\\s+nhau)([^.;]{0,60})", raw)).slice()) {
        m = it173;
        for (const it174 of iter(re.findall("(?<![A-Z(])([A-Z])([A-Z])(?![A-Z])", call(m, "group", 1))).slice()) {
          [a, b] = iter(it174);
          join(a, b);
        }
      }
      m = re.search("\\b([A-Zo])\\s+la\\s+tam\\s+(?:cua\\s+)?(?:mat|day|hinh\\s+(?:vuong|chu\\s+nhat|binh\\s+hanh))\\s+(?:day\\s+)?([A-Za-z])([A-Za-z])([A-Za-z])([A-Za-z])\\b", raw);
      q = (truthy(m) ? comp([2, 3, 4, 5], function (k, out) { out.push(call(call(m, "group", k), "upper")); }) : []);
      if (truthy(and(m, () => and((!has(P, call(call(m, "group", 1), "upper"))), () => iter(comp(q, function (x, out) { out.push((has(P, x))); })).every(truthy))))) {
        hit = call(R_, "_intersect", at(P, at(q, 0)), at(P, at(q, 2)), at(P, at(q, 1)), at(P, at(q, 3)));
        if (truthy(hit)) {
          put(P, call(call(m, "group", 1), "upper"), hit);
          call(s, "seg", at(q, 0), at(q, 2));
          call(s, "seg", at(q, 1), at(q, 3));
        }
      }
      return null;
    }
    function clash(raw) {
      let R_, _M, m, n, L, long_;
      [R_, _M] = iter(_mods());
      m = re.search("(?:hop\\s*chu\\s*nhat|lap\\s*phuong)\\s+([A-Z]{4})\\.\\s?([A-Z]{4})\\b", raw);
      if (!truthy(m)) {
        return "";
      }
      [n, L] = iter([add(call(m, "group", 1), call(m, "group", 2)), call(R_, "_lengths", raw)]);
      function size(i, j) {
        return or(call(L, "get", add(at(n, i), at(n, j))), () => or(call(L, "get", add(at(n, j), at(n, i))), () => 0.0));
      }
      long_ = pick([size(0, 6), size(2, 4), size(1, 7), size(3, 5)], null, 1, undefined);
      if (truthy(and(long_, () => iter(comp([[0, 1], [1, 2], [2, 3], [0, 3], [0, 4], [1, 5], [2, 6], [3, 7]], function ([i, j], out) { out.push((num(size(i, j)) >= num(long_))); })).some(truthy)))) {
        return "\u0110\u01b0\u1eddng ch\u00e9o c\u1ee7a h\u00ecnh h\u1ed9p ch\u1eef nh\u1eadt ph\u1ea3i d\u00e0i h\u01a1n m\u1ecdi c\u1ea1nh, s\u1ed1 \u0111o trong \u0111\u1ec1 kh\u00f4ng th\u1ecfa.";
      }
      return "";
    }
    function _oval(cx, cy, rx_, ry, start, sweep) {
      return comp(range(49), function (i, out) { out.push([add(cx, mul(rx_, math.cos(math.radians(add(start, div(mul(sweep, i), 48.0)))))), add(cy, mul(ry, math.sin(math.radians(add(start, div(mul(sweep, i), 48.0))))))]); });
    }
    function _lying_tube(raw) {
      let R_, _M, r, rt, d, dt, long_, lt, size, s, h, k, ends;
      if (truthy(or(!truthy(re.search("\\btru\\b", raw)), () => or(re.search("lang\\s*tru", raw), () => !truthy(re.search("nam\\s+ngang|dat\\s+ngang", raw)))))) {
        return null;
      }
      [R_, _M] = iter(_mods());
      [r, rt] = iter(_said(raw, "ban\\s*kinh(?:\\s*day)?"));
      [d, dt] = iter(_said(raw, "duong\\s*kinh(?:\\s*day)?"));
      [long_, lt] = iter(_said(raw, "chieu\\s*(?:dai|cao)|dai"));
      r = or(r, () => div(d, 2.0));
      size = (truthy(and(r, () => long_)) ? pick([3.0, pick([9.0, div(mul(2.2, long_), r)], null, -1, undefined)], null, 1, undefined) : 6.4);
      [s, h, k] = iter([new (R_._Scene)(), 2.2, 0.62]);
      { const tmp219 = iter([[0.0, 0.0], [size, 0.0]]);
        put(s.points, "O", tmp219[0]);
        put(s.points, "O'", tmp219[1]);
      }
      if (Array.isArray(s.curves)) s.curves.push(...iter([_oval(0.0, 0.0, k, h, 0.0, 360.0), _oval(size, 0.0, k, h, (-90.0), 180.0)]));
      else s.curves = add(s.curves, [_oval(0.0, 0.0, k, h, 0.0, 360.0), _oval(size, 0.0, k, h, (-90.0), 180.0)]);
      call(s.dcurves, "append", _oval(size, 0.0, k, h, 90.0, 180.0));
      ends = comp([[0.0, h], [size, h], [0.0, (-num(h))], [size, (-num(h))]], function ([x, y], out) { out.push(call(R_, "_helper", s, "t", x, y)); });
      call(s, "seg", at(ends, 0), at(ends, 1));
      call(s, "seg", at(ends, 2), at(ends, 3));
      call(s, "seg", "O", "O'", true);
      if (truthy(lt)) {
        call(s.lengths, "append", [at(ends, 2), at(ends, 3), lt]);
      }
      if (truthy(and(dt, () => !truthy(rt)))) {
        call(s, "seg", at(ends, 0), at(ends, 2), true);
        call(s.texts, "append", new Map([["x", 0.0], ["y", mul(h, 0.45)], ["t", dt], ["dx", 24.0], ["dy", 5.0]]));
      } else {
        if (truthy(rt)) {
          call(s, "seg", "O", at(ends, 0), true);
          call(s.lengths, "append", ["O", at(ends, 0), rt]);
        }
      }
      return call(s, "out");
    }
    function _tent(raw) {
      let R_, _M, w, wt, h, ht, long_, lt, s, base, tall, deep, v, pts, n, a, b, dashed, low, t;
      if ((!truthy(re.search("\\bleu\\b|mai\\s+nha|lang\\s*tru\\b[^.;]{0,40}nam\\s+ngang", raw)) || !truthy(re.search("tam\\s*giac", raw)))) {
        return null;
      }
      [R_, _M] = iter(_mods());
      [w, wt] = iter(_said(raw, "canh\\s*day|day\\s+rong|chieu\\s*rong|rong"));
      [h, ht] = iter(_said(raw, "chieu\\s*cao|cao"));
      [long_, lt] = iter(_said(raw, "(?:leu\\s+|chieu\\s*)?dai"));
      [s, base] = iter([new (R_._Scene)(), 3.4]);
      tall = (truthy(and(w, () => h)) ? pick([1.6, pick([4.5, div(mul(base, h), w)], null, -1, undefined)], null, 1, undefined) : 2.6);
      deep = (truthy(and(w, () => long_)) ? pick([2.6, pick([7.0, mul(div(mul(base, long_), w), 0.75)], null, -1, undefined)], null, 1, undefined) : 4.6);
      v = [mul(deep, 0.93), mul(deep, 0.36)];
      pts = new Map([["A", [0.0, 0.0]], ["B", [base, 0.0]], ["C", [div(base, 2.0), tall]]]);
      for (const it250 of iter(["A", "B", "C"]).slice()) {
        n = it250;
        put(s.points, n, at(pts, n));
      }
      for (const it252 of iter(["A", "B", "C"]).slice()) {
        n = it252;
        put(s.points, add(n, "'"), [add(at(at(pts, n), 0), at(v, 0)), add(at(at(pts, n), 1), at(v, 1))]);
      }
      for (const it254 of iter([["A", "B", false], ["B", "C", false], ["A", "C", false], ["B", "B'", false], ["C", "C'", false], ["B'", "C'", false], ["A", "A'", true], ["A'", "B'", true], ["A'", "C'", true]]).slice()) {
        [a, b, dashed] = iter(it254);
        call(s, "seg", a, b, dashed);
      }
      low = call(R_, "_helper", s, "t", div(base, 2.0), 0.0);
      call(s, "seg", "C", low, true);
      call(s.right_angles, "append", ["C", low, "B"]);
      for (const it260 of iter([["A", "B", wt], ["C", low, ht], ["B", "B'", lt]]).slice()) {
        [a, b, t] = iter(it260);
        if (truthy(t)) {
          call(s.lengths, "append", [a, b, t]);
        }
      }
      return call(s, "out");
    }
    function _bowl(raw) {
      let R_, _M, r, rt, d, dt, down, s;
      if (truthy(re.search("hinh\\s+(?:non|tru|chop|hop)|khoi\\s+(?:non|tru)", raw))) {
        return null;
      }
      if (!truthy(re.search("nua\\s+(?:hinh|khoi|mat|qua)?\\s*cau|ban\\s+cau", raw))) {
        return null;
      }
      [R_, _M] = iter(_mods());
      [r, rt] = iter(_said(raw, "ban\\s*kinh(?:\\s*day)?"));
      [d, dt] = iter(_said(raw, "duong\\s*kinh(?:\\s*day)?"));
      down = truthy(re.search("\\bbat\\b|\\bto\\b|\\bchen\\b|\\bchau\\b|\\bnoi\\b|dung\\s+nuoc", raw));
      s = new (R_._Scene)();
      { const tmp277 = iter([[0.0, 0.0], [3.0, 0.0]]);
        put(s.points, "O", tmp277[0]);
        put(s.points, "A", tmp277[1]);
      }
      call(s.curves, "append", _oval(0.0, 0.0, 3.0, 3.0, (truthy(down) ? 180.0 : 0.0), 180.0));
      if (truthy(down)) {
        call(s.curves, "append", _oval(0.0, 0.0, 3.0, 0.8, 0.0, 360.0));
      } else {
        call(s.curves, "append", _oval(0.0, 0.0, 3.0, 0.8, 180.0, 180.0));
        call(s.dcurves, "append", _oval(0.0, 0.0, 3.0, 0.8, 0.0, 180.0));
      }
      if (truthy(rt)) {
        call(s, "seg", "O", "A", true);
        call(s.lengths, "append", ["O", "A", rt]);
      } else {
        if (truthy(dt)) {
          put(s.points, "B", [(-3.0), 0.0]);
          call(s, "seg", "B", "A", true);
          call(s.lengths, "append", ["B", "A", dt]);
        } else {
          call(s, "seg", "O", "A", true);
        }
      }
      return call(s, "out");
    }
    function _spun(raw) {
      let m, R_, _M, L, p, q, s, box, tri, n, i, j, near_p, near_q, axis, r, h, low, high, right, top, side, left;
      m = re.search("\\bquay\\b[^.;]*?\\bquanh\\s+(?:canh\\s+|truc\\s+|duong\\s+thang\\s+(?:chua\\s+canh\\s+)?)?([A-Z])([A-Z])\\b", raw);
      if (!truthy(m)) {
        return null;
      }
      [R_, _M] = iter(_mods());
      [L, [p, q]] = iter([call(R_, "_lengths", raw), [call(m, "group", 1), call(m, "group", 2)]]);
      function size(a, b) {
        return or(call(L, "get", add(a, b)), () => or(call(L, "get", add(b, a)), () => 0.0));
      }
      s = new (R_._Scene)();
      box = re.search("chu\\s*nhat\\s+([A-Z])([A-Z])([A-Z])([A-Z])\\b|hinh\\s*vuong\\s+([A-Z])([A-Z])([A-Z])([A-Z])\\b", raw);
      tri = re.search("tam\\s*giac\\s+(?:vuong\\s+)?([A-Z])([A-Z])([A-Z])\\b", raw);
      if (truthy(box)) {
        n = comp([1, 2, 3, 4], function (k, out) { out.push(or(call(box, "group", k), () => call(box, "group", add(k, 4)))); });
        if (((!has(n, p)) || (!has(n, q)) || (!has([1, 3], Math.abs(num(sub(call(n, "index", p), call(n, "index", q)))))))) {
          return null;
        }
        [i, j] = iter([call(n, "index", p), call(n, "index", q)]);
        [near_p, near_q] = iter([((!eq(mod(add(i, 1), 4), j)) ? at(n, mod(add(i, 1), 4)) : at(n, sub(i, 1))), ((!eq(mod(add(j, 1), 4), i)) ? at(n, mod(add(j, 1), 4)) : at(n, sub(j, 1)))]);
        [axis, r] = iter([or(size(p, q), () => size(near_p, near_q)), or(size(p, near_p), () => size(q, near_q))]);
        h = (truthy(and(axis, () => r)) ? mul(3.0, pick([0.6, pick([3.0, div(axis, r)], null, -1, undefined)], null, 1, undefined)) : 4.2);
        { const tmp317 = iter([[0.0, 0.0], [3.0, 0.0], [0.0, h], [3.0, h]]);
          put(s.points, q, tmp317[0]);
          put(s.points, near_q, tmp317[1]);
          put(s.points, p, tmp317[2]);
          put(s.points, near_p, tmp317[3]);
        }
        if (Array.isArray(s.curves)) s.curves.push(...iter([_oval(0.0, 0.0, 3.0, 0.84, 180.0, 180.0), _oval(0.0, h, 3.0, 0.84, 0.0, 360.0)]));
        else s.curves = add(s.curves, [_oval(0.0, 0.0, 3.0, 0.84, 180.0, 180.0), _oval(0.0, h, 3.0, 0.84, 0.0, 360.0)]);
        [low, high] = iter([call(R_, "_helper", s, "t", (-3.0), 0.0), call(R_, "_helper", s, "t", (-3.0), h)]);
        call(s, "seg", low, high);
        call(s, "seg", near_p, near_q);
        call(s, "seg", p, near_p, true);
        call(s, "seg", q, near_q, true);
      } else {
        if (truthy(tri)) {
          right = re.search("vuong\\s*(?:can\\s*)?tai\\s+([A-Z])\\b", raw);
          n = [call(tri, "group", 1), call(tri, "group", 2), call(tri, "group", 3)];
          if ((!truthy(right) || (!has([p, q], call(right, "group", 1))) || (!has(n, p)) || (!has(n, q)))) {
            return null;
          }
          [low, top] = iter([call(right, "group", 1), ((eq(call(right, "group", 1), p)) ? q : p)]);
          side = ((l) => l.length ? l[0] : (() => { throw new PyErr('StopIteration'); })())(comp(n, function (x, out) { if (!(!has([p, q], x))) return; out.push(x); }));
          [axis, r] = iter([size(low, top), size(low, side)]);
          h = (truthy(and(axis, () => r)) ? mul(3.0, pick([0.6, pick([3.0, div(axis, r)], null, -1, undefined)], null, 1, undefined)) : 4.2);
          { const tmp333 = iter([[0.0, 0.0], [3.0, 0.0], [0.0, h]]);
            put(s.points, low, tmp333[0]);
            put(s.points, side, tmp333[1]);
            put(s.points, top, tmp333[2]);
          }
          call(s.curves, "append", _oval(0.0, 0.0, 3.0, 0.84, 180.0, 180.0));
          left = call(R_, "_helper", s, "t", (-3.0), 0.0);
          call(s, "seg", top, left);
          call(s, "seg", top, side);
          call(s, "seg", low, side, true);
          call(s.right_angles, "append", [top, low, side]);
        } else {
          return null;
        }
      }
      call(s.dcurves, "append", _oval(0.0, 0.0, 3.0, 0.84, 0.0, 180.0));
      call(s, "seg", p, q, true);
      call(R_, "_measures", raw, s);
      return call(s, "out");
    }
    function other(raw) {
      let make, got;
      for (const it349 of iter([_spun, _lying_tube, _tent, _bowl]).slice()) {
        make = it349;
        got = make(raw);
        if (truthy(got)) {
          return got;
        }
      }
      return null;
    }
    exports._N = _N;
    exports._mods = _mods;
    exports._f = _f;
    exports._said = _said;
    exports._free = _free;
    exports.foot = foot;
    exports._coef = _coef;
    exports.trapezoid = trapezoid;
    exports.crooked = crooked;
    exports.meet = meet;
    exports.lean = lean;
    exports.named_lines = named_lines;
    exports.clash = clash;
    exports._oval = _oval;
    exports._lying_tube = _lying_tube;
    exports._tent = _tent;
    exports._bowl = _bowl;
    exports._spun = _spun;
    exports.other = other;
  })(K);

  /* ================ services/figure_group.py ================ */
  (function (exports) {
    let _COUNT, _KINDS;
    _COUNT = new Map([["mot", 1], ["hai", 2], ["ba", 3], ["bon", 4], ["nam", 5], ["sau", 6]]);
    _KINDS = new Map([["tam giac deu", [[0.0, 0.0], [3.0, 0.0], [1.5, 2.598]]], ["tam giac vuong", [[0.0, 0.0], [3.0, 0.0], [0.0, 2.4]]], ["tam giac", [[0.0, 0.0], [3.2, 0.0], [1.3, 2.6]]], ["vuong", [[0.0, 0.0], [2.6, 0.0], [2.6, 2.6], [0.0, 2.6]]], ["chu nhat", [[0.0, 0.0], [3.4, 0.0], [3.4, 2.1], [0.0, 2.1]]], ["thoi", [[1.3, 0.0], [2.6, 1.4], [1.3, 2.8], [0.0, 1.4]]], ["binh hanh", [[0.0, 0.0], [2.8, 0.0], [3.6, 2.1], [0.8, 2.1]]], ["thang", [[0.0, 0.0], [3.6, 0.0], [2.7, 2.1], [0.8, 2.1]]]]);
    function _rules() {
      let figure_rules;
      figure_rules = R;
      return figure_rules;
    }
    function _poly(s, pts, x = 0.0, y = 0.0) {
      let names;
      names = comp(pts, function (p, out) { out.push(call(_rules(), "_helper", s, "p", add(x, at(p, 0)), add(y, at(p, 1)))); });
      call(s.polygons, "append", names);
      return names;
    }
    function _ring(s, x, y, r) {
      call(s.circles, "append", new Map([["center", call(_rules(), "_helper", s, "c", x, y)], ["r", r]]));
      return null;
    }
    function _many(raw) {
      let rx_, got, left, s, y, n, kind, i;
      if (truthy(re.search("\\b[A-Z]\\b|\\b[A-Z]{2,}\\b|cat\\s+nhau|tiep\\s*xuc|dong\\s*tam|chong|long\\s+nhau|ben\\s+trong|noi\\s*tiep|ngoai\\s*tiep|xep|ghep|chia|chung\\b|bang\\s+nhau|canh|dai|rong|ban\\s*kinh|tinh|\\?", raw))) {
        return null;
      }
      rx_ = "\\b(\\d+|mot|hai|ba|bon|nam|sau)\\s+(?:cai\\s+|chiec\\s+)?(?:hinh\\s+|duong\\s+(?=tron)|(?=tam\\s+giac))(tam\\s+giac\\s+deu|tam\\s+giac\\s+vuong|tam\\s+giac|tron|vuong|chu\\s+nhat|thoi|binh\\s+hanh|thang)\\b";
      got = comp(re.findall(rx_, raw), function ([n, k], out) { out.push([(truthy(re.match("\\d", n)) ? Math.trunc(pyfloat(n)) : at(_COUNT, n)), re.sub("\\s+", " ", k)]); });
      left = re.sub(rx_, " ", raw);
      if (truthy(or(!truthy(got), () => or(re.search("\\d", left), () => or((num(iter(comp(got, function ([n, _k], out) { out.push(n); })).reduce((s, v) => s + num(v), 0)) < num(2)), () => or((num(iter(comp(got, function ([n, _k], out) { out.push(n); })).reduce((s, v) => s + num(v), 0)) > num(20)), () => iter(comp(got, function ([n, _k], out) { out.push(((num(n) < num(1)) || (num(n) > num(8)))); })).some(truthy))))))) {
        return null;
      }
      if (truthy(or((num(iter(new PySet(comp(got, function ([_n, k], out) { out.push(k); }))).length) < num(iter(got).length)), () => re.search("duong\\s+thang|doan\\s+thang|\\bgoc\\b|\\btia\\b|\\bdiem\\b", raw)))) {
        return null;
      }
      s = new (_rules()._Scene)();
      y = 0.0;
      for (const it46 of iter(got).slice()) {
        [n, kind] = iter(it46);
        for (const it47 of iter(range(n)).slice()) {
          i = it47;
          if ((kind === "tron")) {
            _ring(s, add(mul(4.0, i), 1.3), add(y, 1.3), 1.3);
          } else {
            _poly(s, at(_KINDS, kind), mul(4.0, i), y);
          }
        }
        y = sub(y, 3.7);
      }
      return call(s, "out");
    }
    function _two_rings(raw) {
      let m, how, s, r, d;
      m = re.search("\\b(?:2|hai)\\s+(?:hinh|duong)\\s+tron\\b([^.;]*)", raw);
      if (truthy(or(!truthy(m), () => or(re.search("\\b[A-Z]\\b|\\b[A-Z]{2,}\\b|\\d", call(raw, "replace", "2 ", " ")), () => re.search("tam\\s*giac|vuong|tiep\\s*tuyen|dien\\s*tich|chu\\s*vi", raw))))) {
        return null;
      }
      how = call(m, "group", 1);
      s = new (_rules()._Scene)();
      if (truthy(re.search("dong\\s*tam", how))) {
        _ring(s, 0.0, 0.0, 3.0);
        call(s.circles, "append", new Map([["center", at(at(s.circles, 0), "center")], ["r", 1.7]]));
        return call(s, "out");
      }
      if (truthy(and(re.search("cat\\s+nhau|giao\\s+nhau", how), () => !truthy(re.search("khong", how))))) {
        [r, d] = iter([2.2, 3.4]);
      } else {
        if (truthy(re.search("tiep\\s*xuc\\s+trong|dung\\s*nhau", how))) {
          [r, d] = iter([1.5, 1.5]);
        } else {
          if (truthy(re.search("tiep\\s*xuc", how))) {
            [r, d] = iter([2.1, 5.1]);
          } else {
            if (truthy(re.search("khong\\s+(?:cat|giao)|ngoai\\s+nhau|roi\\s+nhau|tach", how))) {
              [r, d] = iter([2.1, 6.2]);
            } else {
              return null;
            }
          }
        }
      }
      if (truthy(and(re.search("bang\\s+nhau", how), () => (num(r) > num(2.0))))) {
        [d, r] = iter([((d === 5.1) ? 6.0 : d), 3.0]);
      }
      _ring(s, 0.0, 0.0, 3.0);
      _ring(s, d, 0.0, r);
      return call(s, "out");
    }
    function _sized(raw) {
      let n, rx_, got, s, R_, x, units, gap, m, w, h, q, c, e;
      if (truthy(re.search("\\b[A-Z]\\b|\\b[A-Z]{2,}\\b|\\?|dien\\s*tich|chu\\s*vi|tinh|trong|noi\\s*tiep|ngoai\\s*tiep|ghep|chia|cat|xep|goc|hop|khoi|day\\b|cao\\b|giua|quanh|con\\s+lai", raw))) {
        return null;
      }
      n = "(\\d+(?:[.,]\\d+)?)\\s*(cm|dm|mm|m)?";
      rx_ = add(add(add(add(add(add(add(add(add("hinh\\s+chu\\s+nhat\\s+(?:co\\s+)?(?:chieu\\s+)?dai\\s+(?:la\\s+)?", n), "\\s*(?:,|va)?\\s*(?:chieu\\s+)?rong\\s+(?:la\\s+)?"), n), "|hinh\\s+(vuong)\\s+(?:co\\s+)?canh\\s+(?:la\\s+)?"), n), "|(?:hinh|duong)\\s+(tron)\\s+(?:co\\s+)?ban\\s*kinh\\s+(?:la\\s+)?"), n), "|tam\\s*giac\\s+(deu)\\s+(?:co\\s+)?canh\\s+(?:la\\s+)?"), n);
      got = iter(re.finditer(rx_, raw)).slice();
      if (truthy(or((num(iter(got).length) < num(2)), () => or((num(iter(got).length) > num(4)), () => re.search("\\d|hinh|tam\\s*giac", re.sub(rx_, " ", raw)))))) {
        return null;
      }
      [s, R_, x] = iter([new (_rules()._Scene)(), _rules(), 0.0]);
      units = comp(got, function (m, out) { iter([call(m, "group", 2), call(m, "group", 4), call(m, "group", 7), call(m, "group", 10), call(m, "group", 13)]).forEach(function (u) { if (!truthy(u)) return; out.push(u); }); });
      if ((num(iter(new PySet(units)).length) > num(1))) {
        return null;
      }
      function f(t) {
        return pyfloat(call(t, "replace", ",", "."));
      }
      function say(t, u) {
        return call(add(add(call(t, "replace", ".", ","), " "), or(u, () => "")), "strip");
      }
      gap = mul(0.35, pick(comp(got, function (m, out) { iter([call(m, "group", 1), call(m, "group", 6), call(m, "group", 9), call(m, "group", 12)]).forEach(function (v) { if (!truthy(v)) return; out.push(f(v)); }); }), null, 1, undefined));
      for (const it104 of iter(got).slice()) {
        m = it104;
        if (truthy(call(m, "group", 1))) {
          [w, h] = iter([f(call(m, "group", 1)), f(call(m, "group", 3))]);
          q = _poly(s, [[0.0, 0.0], [w, 0.0], [w, h], [0.0, h]], x);
          if (Array.isArray(s.lengths)) s.lengths.push(...iter([[at(q, 0), at(q, 1), say(call(m, "group", 1), call(m, "group", 2))], [at(q, 1), at(q, 2), say(call(m, "group", 3), call(m, "group", 4))]]));
          else s.lengths = add(s.lengths, [[at(q, 0), at(q, 1), say(call(m, "group", 1), call(m, "group", 2))], [at(q, 1), at(q, 2), say(call(m, "group", 3), call(m, "group", 4))]]);
        } else {
          if (truthy(call(m, "group", 5))) {
            w = f(call(m, "group", 6));
            q = _poly(s, [[0.0, 0.0], [w, 0.0], [w, w], [0.0, w]], x);
            call(s.lengths, "append", [at(q, 0), at(q, 1), say(call(m, "group", 6), call(m, "group", 7))]);
          } else {
            if (truthy(call(m, "group", 8))) {
              w = mul(2, f(call(m, "group", 9)));
              _ring(s, add(x, div(w, 2.0)), div(w, 2.0), div(w, 2.0));
              [c, e] = iter([at(at(s.circles, (-1)), "center"), call(R_, "_helper", s, "e", add(x, w), div(w, 2.0))]);
              call(s, "seg", c, e);
              call(s.lengths, "append", [c, e, say(call(m, "group", 9), call(m, "group", 10))]);
            } else {
              w = f(call(m, "group", 12));
              q = _poly(s, [[0.0, 0.0], [w, 0.0], [div(w, 2.0), div(mul(w, math.sqrt(3.0)), 2.0)]], x);
              call(s.lengths, "append", [at(q, 0), at(q, 1), say(call(m, "group", 12), call(m, "group", 13))]);
            }
          }
        }
        if (Array.isArray(x)) x.push(...iter(add(w, gap)));
        else x = add(x, add(w, gap));
      }
      return call(s, "out");
    }
    function _house(raw) {
      let s, square, h, w;
      if ((!truthy(re.search("ngoi\\s+nha|can\\s+nha|cai\\s+nha", raw)) || !truthy(re.search("tam\\s*giac", raw)) || !truthy(re.search("vuong|chu\\s+nhat", raw)))) {
        return null;
      }
      [s, square] = iter([new (_rules()._Scene)(), truthy(re.search("hinh\\s+vuong", raw))]);
      h = (truthy(square) ? 4.0 : 3.0);
      w = (truthy(square) ? 4.0 : 5.0);
      _poly(s, [[0.0, 0.0], [w, 0.0], [w, h], [0.0, h]]);
      _poly(s, [[(-0.5), h], [add(w, 0.5), h], [div(w, 2.0), add(h, 2.4)]]);
      return call(s, "out");
    }
    function _four_small(raw) {
      let m, k, s, side, h, spots, row, i;
      m = re.search("tam\\s*giac\\s+deu\\b[^.;]*?(?:ghep|gom|tao|chia|xep)[^.;\\d]*(\\d|bon|chin)\\s+(?:hinh\\s+)?tam\\s*giac\\s+deu", raw);
      if (truthy(or(!truthy(m), () => re.search("\\b[A-Z]{3}\\b", raw)))) {
        return null;
      }
      k = call(new Map([["4", 2], ["bon", 2], ["9", 3], ["chin", 3]]), "get", call(m, "group", 1), 0);
      if (!truthy(k)) {
        return null;
      }
      [s, side, h] = iter([new (_rules()._Scene)(), 6.0, div(mul(6.0, math.sqrt(3.0)), 2.0)]);
      spots = new Map([]);
      for (const it148 of iter(range(add(k, 1))).slice()) {
        row = it148;
        for (const it149 of iter(range(sub(add(k, 1), row))).slice()) {
          i = it149;
          put(spots, mod("%d%d", [row, i]), call(_rules(), "_helper", s, "p", div(mul(side, add(i, div(row, 2.0))), k), div(mul(h, row), k)));
        }
      }
      for (const it151 of iter(range(k)).slice()) {
        row = it151;
        for (const it152 of iter(range(sub(k, row))).slice()) {
          i = it152;
          call(s.polygons, "append", [at(spots, mod("%d%d", [row, i])), at(spots, mod("%d%d", [row, add(i, 1)])), at(spots, mod("%d%d", [add(row, 1), i]))]);
          if ((num(add(i, 1)) < num(sub(k, row)))) {
            call(s.polygons, "append", [at(spots, mod("%d%d", [row, add(i, 1)])), at(spots, mod("%d%d", [add(row, 1), add(i, 1)])), at(spots, mod("%d%d", [add(row, 1), i]))]);
          }
        }
      }
      return call(s, "out");
    }
    function _pythagoras(raw) {
      let m, at_, names, corner, p, q, s, b, c, pts, x, y, t;
      if ((!truthy(re.search("(?:ba|3)\\s+(?:cai\\s+)?hinh\\s+vuong", raw)) || !truthy(re.search("tam\\s*giac\\s+(?:[A-Z]{3}\\s+)?vuong|pytha|pitago|py-ta-go|pi-ta-go", raw)))) {
        return null;
      }
      m = re.search("tam\\s*giac\\s+(?:vuong\\s+)?([A-Z])([A-Z])([A-Z])\\b", raw);
      at_ = re.search("vuong\\s+tai\\s+([A-Z])\\b", raw);
      names = (truthy(m) ? [call(m, "group", 1), call(m, "group", 2), call(m, "group", 3)] : ["A", "B", "C"]);
      corner = (truthy(and(at_, () => (has(names, call(at_, "group", 1))))) ? call(at_, "group", 1) : at(names, 0));
      [p, q] = iter(comp(names, function (n, out) { if (!(!eq(n, corner))) return; out.push(n); }));
      s = new (_rules()._Scene)();
      [b, c] = iter([4.0, 3.0]);
      { const tmp169 = iter([[0.0, 0.0], [0.0, c], [b, 0.0]]);
        put(s.points, corner, tmp169[0]);
        put(s.points, p, tmp169[1]);
        put(s.points, q, tmp169[2]);
      }
      call(s.polygons, "append", [corner, q, p]);
      call(s.right_angles, "append", [p, corner, q]);
      for (const it172 of iter([[[0.0, 0.0], [0.0, (-num(b))], [b, (-num(b))], [b, 0.0]], [[0.0, 0.0], [(-num(c)), 0.0], [(-num(c)), c], [0.0, c]], [[b, 0.0], [add(b, c), b], [c, add(b, c)], [0.0, c]]]).slice()) {
        pts = it172;
        _poly(s, pts);
      }
      for (const it174 of iter([[div(b, 2.0), div((-num(b)), 2.0), "b\u00b2"], [div((-num(c)), 2.0), div(c, 2.0), "c\u00b2"], [div(add(b, c), 2.0), div(add(b, c), 2.0), "a\u00b2"]]).slice()) {
        [x, y, t] = iter(it174);
        call(s.texts, "append", new Map([["x", x], ["y", y], ["t", t], ["dx", 0.0], ["dy", 5.0]]));
      }
      return call(s, "out");
    }
    function three_lines(raw, prompt) {
      let figure_build, m, t, n, feet, word, base, scene, P, hit, name, s;
      figure_build = B;
      m = re.search("\\b(?:ba|3|cac)\\s+duong\\s+(cao|trung\\s*tuyen|phan\\s*giac|trung\\s*truc)\\b(?!\\s*[A-Z]{2}\\b)", raw);
      t = re.search("tam\\s*giac\\s+(?:(?:nhon|deu|can|tu)\\s+)?([A-Z])([A-Z])([A-Z])\\b", raw);
      if (truthy(or(!truthy(m), () => or(!truthy(t), () => or(re.search("\\b[A-Z]{2}\\b|noi\\s*tiep|ngoai\\s*tiep|duong\\s*tron|vuong", re.sub("=\\s*\\S+|\\b[A-Z]{2}\\s*=", " ", raw)), () => and(re.search("trung", call(m, "group", 1)), () => re.search("truc", call(m, "group", 1)))))))) {
        return null;
      }
      n = [call(t, "group", 1), call(t, "group", 2), call(t, "group", 3)];
      feet = slice(comp("DEFMNPKLQ", function (x, out) { if (!(!truthy(re.search(add(add("\\b", x), "\\b"), raw)) && (!has(n, x)))) return; out.push(x); }), null, 3);
      word = at(new Map([["cao", "duong cao"], ["trung tuyen", "trung tuyen"], ["phan giac", "phan giac"]]), re.sub("\\s+", " ", call(m, "group", 1)));
      base = add(add(slice(raw, null, call(m, "start")), " "), slice(raw, call(m, "end"), null));
      base = add(add(re.sub("\\b(?:ve|ke)\\s+(?=\\s|[.,;])", " ", base), ". "), call(". ", "join", comp(range(3), function (k, out) { out.push(mod("%s %s%s cua tam giac %s", [word, at(n, k), at(feet, k), call("", "join", n)])); })));
      scene = call(_rules(), "_build", base);
      if ((!truthy(scene) || iter(comp(feet, function (x, out) { out.push((!has(at(scene, "points"), x))); })).some(truthy))) {
        return null;
      }
      P = at(scene, "points");
      hit = call(_rules(), "_intersect", at(P, at(n, 0)), at(P, at(feet, 0)), at(P, at(n, 1)), at(P, at(feet, 1)));
      name = ((l) => l.length ? l[0] : "")(comp(at(new Map([["duong cao", "HOI"], ["trung tuyen", "GOI"], ["phan giac", "IOK"]]), word), function (x, out) { if (!(!has(P, x))) return; out.push(x); }));
      if (truthy(and(hit, () => and(name, () => iter(comp(P, function (x, out) { out.push((num(call(_rules(), "_dist", hit, at(P, x))) > num(1e-06))); })).every(truthy))))) {
        s = call(figure_build, "_wrap", scene);
        put(s.points, name, hit);
        return call(figure_build, "_unwrap", scene, s);
      }
      return scene;
    }
    function first(raw, prompt) {
      let make, got;
      for (const it205 of iter([_pythagoras, _house, _four_small, _two_rings, _sized, _many, function (r) { return three_lines(r, prompt); }]).slice()) {
        make = it205;
        try {
          got = make(raw);
        } catch (err) {
          if (!(err instanceof Error)) throw err;
          got = null;
        }
        if (truthy(got)) {
          return got;
        }
      }
      return null;
    }
    exports._COUNT = _COUNT;
    exports._KINDS = _KINDS;
    exports._rules = _rules;
    exports._poly = _poly;
    exports._ring = _ring;
    exports._many = _many;
    exports._two_rings = _two_rings;
    exports._sized = _sized;
    exports._house = _house;
    exports._four_small = _four_small;
    exports._pythagoras = _pythagoras;
    exports.three_lines = three_lines;
    exports.first = first;
  })(V);

  /* ================ services/figure_extra.py ================ */
  (function (exports) {
    let _N;
    _N = "(\\d+(?:[.,]\\d+)?)";
    function _rules() {
      let figure_rules;
      figure_rules = R;
      return figure_rules;
    }
    function _f(s) {
      return pyfloat(call(s, "replace", ",", "."));
    }
    function tidy(text) {
      return re.sub("\\s*(?:,|;|\\bv\u00e0\\b|\\bnh\u01b0ng\\b)?\\s*(?:em\\s+)?(?:\u0111\u1eebng|kh\u00f4ng\\s+c\u1ea7n|kh\u00f4ng\\s+ph\u1ea3i|kh\u00f4ng)\\s+(?:v\u1ebd|k\u1ebb)(?:\\s+th\u00eam)?\\s+[^.;,\\n]+", "", text, "i");
    }
    function lost(text) {
      let figure_more, raw;
      figure_more = M;
      raw = call(call(figure_more, "plain", text), "strip");
      if (!truthy(re.search("^(?:em\\s+)?(?:hay\\s+)?(?:cho\\s+(?:em\\s+)?(?:hoi|biet)\\s*,?\\s*)?(?:trong\\s+)?(?:hinh|hinh\\s+ve)\\s+(?:nay|ben|tren|duoi|sau|do|ve\\s+(?:ben|tren|duoi|sau))\\b[^.]*\\b(?:bao\\s+nhieu|may)\\b", raw, "i"))) {
        return "";
      }
      if (truthy(re.search("\\b[A-Z]{2,}\\b|\\d", raw))) {
        return "";
      }
      return "\u0110\u1ec1 h\u1ecfi v\u1ec1 m\u1ed9t h\u00ecnh c\u00f3 s\u1eb5n nh\u01b0ng ch\u01b0a c\u00f3 h\u00ecnh \u0111\u00f3. Em m\u00f4 t\u1ea3 h\u00ecnh b\u1eb1ng ch\u1eef (c\u00f3 nh\u1eefng \u0111i\u1ec3m, \u0111o\u1ea1n th\u1eb3ng n\u00e0o) \u0111\u1ec3 v\u1ebd l\u1ea1i nh\u00e9.";
    }
    function clash(raw) {
      let m, v, k, what, c, L, a, far;
      m = re.search(add(add("\\bgoc\\s+(nhon|tu|vuong|bet)\\s+(?:[a-zA-Z]{1,4}\\s+)?(?:co\\s+)?(?:so\\s*do\\s+)?(?:la\\s+|bang\\s+|=\\s*)?", _N), "\\s*(?:\\u00b0|do\\b)"), raw);
      if (truthy(m)) {
        [v, k] = iter([_f(call(m, "group", 2)), call(m, "group", 1)]);
        if ((((k === "nhon") && (num(v) >= num(90))) || ((k === "tu") && ((num(v) <= num(90)) || (num(v) >= num(180)))) || ((k === "vuong") && (v !== 90)) || ((k === "bet") && (v !== 180)))) {
          what = at(new Map([["nhon", "G\u00f3c nh\u1ecdn ph\u1ea3i nh\u1ecf h\u01a1n 90\u00b0"], ["tu", "G\u00f3c t\u00f9 ph\u1ea3i l\u1edbn h\u01a1n 90\u00b0 v\u00e0 nh\u1ecf h\u01a1n 180\u00b0"], ["vuong", "G\u00f3c vu\u00f4ng ph\u1ea3i b\u1eb1ng 90\u00b0"], ["bet", "G\u00f3c b\u1eb9t ph\u1ea3i b\u1eb1ng 180\u00b0"]]), k);
          return add(add(add(what, ", \u0111\u1ec1 l\u1ea1i ghi "), call(call(m, "group", 2), "replace", ".", ",")), "\u00b0.");
        }
      }
      c = re.search(add("duong\\s*tron\\s*(?:tam\\s+|\\(\\s*)([A-Z])\\s*[;,]?\\s*(?:ban\\s*kinh\\s*)?(?:R\\s*=|bang)?\\s*", _N), raw);
      if (truthy(c)) {
        L = call(_rules(), "_lengths", raw);
        for (const it55 of iter(re.findall("\\b([A-Z])\\s+(?:nam\\s+)?(?:thuoc|tren)\\s+duong\\s*tron", raw)).slice()) {
          a = it55;
          far = or(call(L, "get", add(call(c, "group", 1), a)), () => call(L, "get", add(a, call(c, "group", 1))));
          if (truthy(and(far, () => (num(Math.abs(num(sub(far, _f(call(c, "group", 2)))))) > num(1e-06))))) {
            return add(add(add(add(add(add(add("\u0110i\u1ec3m ", a), " thu\u1ed9c \u0111\u01b0\u1eddng tr\u00f2n th\u00ec "), call(c, "group", 1)), a), " ph\u1ea3i b\u1eb1ng b\u00e1n k\u00ednh "), call(call(c, "group", 2), "replace", ".", ",")), ", \u0111\u1ec1 l\u1ea1i cho s\u1ed1 kh\u00e1c.");
          }
        }
      }
      return "";
    }
    function _base(raw) {
      let m, n;
      m = re.search("tam\\s*giac\\s+(?:(?:vuong|can|deu|nhon|tu)\\s+)*([A-Z])([A-Z])([A-Z])\\b", raw);
      if (!truthy(m)) {
        return [null, []];
      }
      n = [call(m, "group", 1), call(m, "group", 2), call(m, "group", 3)];
      return [m, n];
    }
    function _two_bisectors(raw, _prompt) {
      let m, n, one, each, sides, R_, head, scene, figure_build, s, P, o, size, names, k, a, b, mid, foot, u, goal, line, hit, near, t, lo, hi, p, q, out_;
      [m, n] = iter(_base(raw));
      if (!truthy(m)) {
        return null;
      }
      one = re.search("trung\\s*truc\\s+(?:cua\\s+)?(?:(?:cac|hai)\\s+)?(?:canh\\s+|doan\\s+)?([A-Z]{2})\\s*(?:va|,)\\s*(?:cua\\s+)?(?:canh\\s+)?([A-Z]{2})\\s+cat\\s+nhau\\s+(?:tai|o)\\s+([A-Z])\\b", raw);
      each = re.findall("trung\\s*truc\\s+(?:cua\\s+)?(?:canh\\s+)?([A-Z]{2})\\s+cat\\s+(?:canh\\s+|duong\\s+thang\\s+)?([A-Z]{2})\\s+(?:tai|o)\\s+([A-Z])\\b", raw);
      sides = (truthy(one) ? [call(one, "group", 1), call(one, "group", 2)] : comp(each, function (e, out) { out.push(at(e, 0)); }));
      if (((iter(sides).length !== 2) || iter(comp(sides, function (w, out) { iter(w).forEach(function (x) { out.push((!has(n, x))); }); })).some(truthy))) {
        return null;
      }
      R_ = _rules();
      head = slice(raw, null, call(re.search("(?:,|\\.|;|\\bva\\b|\\bco\\b)?\\s*(?:(?:hai|cac|ve|ke)\\s+)*(?:duong\\s+)?trung\\s*truc", raw), "start"));
      scene = call(R_, "_build", head);
      if ((!truthy(scene) || iter(comp(n, function (x, out) { out.push((!has(at(scene, "points"), x))); })).some(truthy) || (iter(at(scene, "points")).length !== 3))) {
        return null;
      }
      figure_build = B;
      s = call(figure_build, "_wrap", scene);
      P = s.points;
      o = call(R_, "_circum", at(P, at(n, 0)), at(P, at(n, 1)), at(P, at(n, 2)));
      if ((o === null)) {
        return null;
      }
      size = pick(comp(n, function (a, out) { iter(n).forEach(function (b) { out.push(call(R_, "_dist", at(P, a), at(P, b))); }); }), null, 1, undefined);
      if (truthy(one)) {
        put(P, call(one, "group", 3), o);
      }
      names = new Map([]);
      for (const it96 of iter(range(iter(sides).length)).slice()) {
        k = it96;
        [a, b] = iter([at(at(sides, k), 0), at(at(sides, k), 1)]);
        mid = call(R_, "_mid", at(P, a), at(P, b));
        foot = call(R_, "_helper", s, "m", at(mid, 0), at(mid, 1));
        u = [div((-num(sub(at(at(P, b), 1), at(at(P, a), 1)))), call(R_, "_dist", at(P, a), at(P, b))), div(sub(at(at(P, b), 0), at(at(P, a), 0)), call(R_, "_dist", at(P, a), at(P, b)))];
        goal = o;
        if (truthy(each)) {
          line = at(at(each, k), 1);
          hit = call(R_, "_intersect", mid, [add(at(mid, 0), at(u, 0)), add(at(mid, 1), at(u, 1))], at(P, at(line, 0)), at(P, at(line, 1)));
          if (((hit === null) || (!has(P, at(line, 0))) || (!has(P, at(line, 1))))) {
            return null;
          }
          goal = hit;
          near = ((l) => l.length ? l[0] : "")(comp(P, function (x, out) { if (!((!has(s.hidden, x)) && (num(call(R_, "_dist", at(P, x), hit)) < num(mul(1e-06, size))))) return; out.push(x); }));
          if (truthy(near)) {
            put(names, at(at(each, k), 2), near);
          } else {
            put(P, at(at(each, k), 2), hit);
          }
        }
        t = add(mul(sub(at(goal, 0), at(mid, 0)), at(u, 0)), mul(sub(at(goal, 1), at(mid, 1)), at(u, 1)));
        [lo, hi] = iter([sub(pick([0.0, t], null, -1, undefined), mul(0.16, size)), add(pick([0.0, t], null, 1, undefined), mul(0.16, size))]);
        p = call(R_, "_helper", s, "t", add(at(mid, 0), mul(lo, at(u, 0))), add(at(mid, 1), mul(lo, at(u, 1))));
        q = call(R_, "_helper", s, "t", add(at(mid, 0), mul(hi, at(u, 0))), add(at(mid, 1), mul(hi, at(u, 1))));
        call(s, "seg", p, q);
        call(s.right_angles, "append", [((num(hi) > num(mul(0.2, size))) ? q : p), foot, b]);
        call(s.equal, "append", [[a, foot], [foot, b]]);
      }
      out_ = call(figure_build, "_unwrap", scene, s);
      { const tmp121 = iter([s.equal, s.hidden]);
        put(out_, "equal", tmp121[0]);
        put(out_, "hidden", tmp121[1]);
      }
      if (truthy(names)) {
        put(out_, "aliases", names);
        put(out_, "note", add(add("Theo s\u1ed1 li\u1ec7u c\u1ee7a \u0111\u1ec1, ", call(" v\u00e0 ", "join", comp(names, function (k, out) { out.push(add(add(k, " tr\u00f9ng v\u1edbi "), at(names, k))); }))), " (c\u00f9ng l\u00e0 m\u1ed9t \u0111i\u1ec3m)."));
      }
      return out_;
    }
    function _shadow(raw, _prompt) {
      let deg, a, unit, shade, ladder, tall, R_, s, base, high, m, pair;
      if (truthy(re.search("\\b[A-Z]{2,}\\b", raw))) {
        return null;
      }
      deg = re.search(add(add("goc\\s*(?:nghieng\\s+|xap\\s+xi\\s+|khoang\\s+)?(?:bang\\s+|la\\s+)?", _N), "\\s*(?:\\u00b0|do\\b)"), raw);
      if ((!truthy(deg) || !((num(5.0) <= num(_f(call(deg, "group", 1))) && num(_f(call(deg, "group", 1))) <= num(85.0))))) {
        return null;
      }
      a = math.radians(_f(call(deg, "group", 1)));
      unit = "\\s*(cm|dm|mm|m)\\b";
      shade = re.search(add(add("\\bbong\\b[^.;\\d]{0,60}?(?:dai\\s+|la\\s+|bang\\s+)?", _N), unit), raw);
      ladder = (truthy(re.search("dua\\s+(?:vao\\s+)?tuong", raw)) ? re.search(add(add("\\bthang\\b[^.;\\d]{0,40}?(?:dai\\s+|la\\s+)?", _N), unit), raw) : null);
      tall = re.search(add(add("(?:cay|cot(?:\\s+\\S+)?|thap|toa\\s+nha|ngon\\s+hai\\s+dang)\\s+(?:cao)\\s+", _N), unit), raw);
      if ((!truthy(re.search("tia\\s+nang|anh\\s+nang|mat\\s+troi|mat\\s+dat", raw)) || !truthy(or(shade, () => or(ladder, () => tall))))) {
        return null;
      }
      R_ = _rules();
      s = new (R_._Scene)();
      base = mul(4.0, math.cos(a));
      high = mul(base, math.tan(a));
      { const tmp146 = iter([[0.0, high], [0.0, 0.0], [base, 0.0]]);
        put(s.points, "A", tmp146[0]);
        put(s.points, "B", tmp146[1]);
        put(s.points, "C", tmp146[2]);
      }
      call(s, "seg", "A", "B");
      call(s, "seg", "B", "C");
      call(s, "seg", "A", "C", !truthy(ladder));
      call(s.right_angles, "append", ["A", "B", "C"]);
      call(s.angles, "append", new Map([["at", "C"], ["from", "A"], ["to", "B"], ["n", 1], ["text", add(call(call(deg, "group", 1), "replace", ".", ","), "\u00b0")]]));
      for (const it152 of iter([[shade, ["B", "C"]], [ladder, ["A", "C"]], [tall, ["A", "B"]]]).slice()) {
        [m, pair] = iter(it152);
        if (truthy(m)) {
          call(s.lengths, "append", [at(pair, 0), at(pair, 1), add(add(call(call(m, "group", 1), "replace", ".", ","), " "), call(m, "group", 2))]);
        }
      }
      return call(s, "out");
    }
    function _inner_even(raw, _prompt) {
      let m, sq, found, R_, s, name, p, f, t, new_, old, a, b, mid, h, d, side;
      m = re.search("hinh\\s*vuong\\s+([A-Z])([A-Z])([A-Z])([A-Z])\\b", raw);
      if (!truthy(m)) {
        return null;
      }
      sq = [call(m, "group", 1), call(m, "group", 2), call(m, "group", 3), call(m, "group", 4)];
      found = iter(re.finditer("tam\\s*giac\\s+deu\\s+([A-Z])([A-Z])([A-Z])\\b([^.;]{0,40})", raw)).slice();
      if ((!truthy(found) || !(iter(comp(found, function (f, out) { out.push(re.search("\\b(?:ben|phia|nam)?\\s*(?:ben\\s+)?trong\\b", call(f, "group", 4))); })).every(truthy)))) {
        return null;
      }
      if ((num(iter(re.sub("[^A-Z]", "", re.sub("\\b[A-Z]{3,4}\\b", "", raw))).length) > num(0))) {
        return null;
      }
      R_ = _rules();
      s = new (R_._Scene)();
      for (const it171 of iter(zip(sq, [[0.0, 0.0], [4.0, 0.0], [4.0, 4.0], [0.0, 4.0]])).slice()) {
        [name, p] = iter(it171);
        put(s.points, name, p);
      }
      call(s.polygons, "append", sq);
      for (const it174 of iter(found).slice()) {
        f = it174;
        t = [call(f, "group", 1), call(f, "group", 2), call(f, "group", 3)];
        new_ = comp(t, function (x, out) { if (!(!has(sq, x))) return; out.push(x); });
        old = comp(t, function (x, out) { if (!(has(sq, x))) return; out.push(x); });
        if (((iter(new_).length !== 1) || (iter(old).length !== 2) || (Math.abs(num(sub(call(sq, "index", at(old, 0)), call(sq, "index", at(old, 1))))) === 2))) {
          return null;
        }
        [a, b] = iter([at(s.points, at(old, 0)), at(s.points, at(old, 1))]);
        [mid, h] = iter([call(R_, "_mid", a, b), mul(2.0, math.sqrt(3.0))]);
        d = math.hypot(sub(2.0, at(mid, 0)), sub(2.0, at(mid, 1)));
        put(s.points, at(new_, 0), [add(at(mid, 0), div(mul(h, sub(2.0, at(mid, 0))), d)), add(at(mid, 1), div(mul(h, sub(2.0, at(mid, 1))), d))]);
        call(s, "seg", at(old, 0), at(new_, 0));
        call(s, "seg", at(old, 1), at(new_, 0));
        call(s.equal, "append", [[at(old, 0), at(old, 1)], [at(old, 0), at(new_, 0)], [at(old, 1), at(new_, 0)]]);
      }
      side = re.search(add(add("canh\\s*(?:la|bang|=)?\\s*", _N), "\\s*(cm|dm|mm|m)?"), raw);
      if (truthy(side)) {
        call(s.lengths, "append", [at(sq, 0), at(sq, 1), call(add(add(call(call(side, "group", 1), "replace", ".", ","), " "), or(call(side, "group", 2), () => "")), "strip")]);
      }
      return call(s, "out");
    }
    function _parallel_through(raw, _prompt) {
      let _m, n, rx_, m, R_, scene, P, figure_build, s, g, b, c, to, d, e, out_;
      [_m, n] = iter(_base(raw));
      rx_ = "(?:,|\\.|;|\\bva\\b)?\\s*(?:qua|tu)\\s+([A-Z])\\s+(?:ta\\s+)?(?:ke|ve|dung)?\\s*(?:mot\\s+)?(?:duong\\s+thang\\s+)?(?:[a-z]\\s+)?song\\s*song\\s+(?:voi\\s+)?(?:canh\\s+)?([A-Z])([A-Z])\\s*,?\\s*(?:va\\s+)?cat\\s+(?:cac\\s+canh\\s+|canh\\s+)?([A-Z])([A-Z])\\s*(?:,|va)\\s*(?:canh\\s+)?([A-Z])([A-Z])\\s+(?:lan\\s*luot\\s+)?(?:tai|o)\\s+([A-Z])\\s*(?:,|va)\\s*([A-Z])\\b";
      m = re.search(rx_, raw);
      if ((!truthy(n) || !truthy(m) || (has(n, call(m, "group", 1))))) {
        return null;
      }
      R_ = _rules();
      scene = call(R_, "_build", slice(raw, null, call(m, "start")));
      P = (truthy(scene) ? at(scene, "points") : new Map([]));
      if ((iter(comp(range(1, 8), function (k, out) { out.push((!has(P, call(m, "group", k)))); })).some(truthy) || (has(P, call(m, "group", 8))) || (has(P, call(m, "group", 9))))) {
        return null;
      }
      figure_build = B;
      s = call(figure_build, "_wrap", scene);
      P = s.points;
      [g, b, c] = iter([at(P, call(m, "group", 1)), at(P, call(m, "group", 2)), at(P, call(m, "group", 3))]);
      to = [sub(add(at(g, 0), at(c, 0)), at(b, 0)), sub(add(at(g, 1), at(c, 1)), at(b, 1))];
      d = call(R_, "_intersect", g, to, at(P, call(m, "group", 4)), at(P, call(m, "group", 5)));
      e = call(R_, "_intersect", g, to, at(P, call(m, "group", 6)), at(P, call(m, "group", 7)));
      if (((d === null) || (e === null))) {
        return null;
      }
      { const tmp215 = iter([d, e]);
        put(P, call(m, "group", 8), tmp215[0]);
        put(P, call(m, "group", 9), tmp215[1]);
      }
      call(s, "seg", call(m, "group", 8), call(m, "group", 9));
      out_ = call(figure_build, "_unwrap", scene, s);
      put(out_, "parallel", add(iter(at(scene, "parallel")).slice(), [[[call(m, "group", 8), call(m, "group", 9)], [call(m, "group", 2), call(m, "group", 3)]]]));
      return out_;
    }
    function _angle_at(R_, p, v, q) {
      let a;
      a = sub(math.atan2(sub(at(p, 1), at(v, 1)), sub(at(p, 0), at(v, 0))), math.atan2(sub(at(q, 1), at(v, 1)), sub(at(q, 0), at(v, 0))));
      a = Math.abs(num(sub(a, mul(mul(2, math.pi), math.floor(div(add(a, math.pi), mul(2, math.pi)))))));
      return a;
    }
    function _same_angle(raw, _prompt) {
      let _m, n, m, a, b, d, one, two, rest, R_, head, scene, figure_build, s, P, goal, lo, hi, _i, mid, x, y, out_;
      [_m, n] = iter(_base(raw));
      m = re.search("(?:,|\\.|;)?\\s*(?:tren\\s+(?:canh\\s+)?([A-Z])([A-Z])\\s+lay\\s+(?:mot\\s+)?(?:diem\\s+)?([A-Z])|(?:lay\\s+)?(?:diem\\s+)?([A-Z])\\s+(?:thuoc|tren)\\s+(?:canh\\s+)?([A-Z])([A-Z]))\\s+sao\\s+cho\\s+(?:goc\\s+|\\u2220\\s*)([A-Z]{3})\\s*(?:=|bang)\\s*(?:goc\\s+|\\u2220\\s*)([A-Z]{3}|[A-Z])\\b", raw);
      if ((!truthy(n) || !truthy(m))) {
        return null;
      }
      [a, b, d] = iter([or(call(m, "group", 1), () => call(m, "group", 5)), or(call(m, "group", 2), () => call(m, "group", 6)), or(call(m, "group", 3), () => call(m, "group", 4))]);
      [one, two] = iter([call(m, "group", 7), call(m, "group", 8)]);
      if ((iter(two).length === 1)) {
        if ((!has(n, two))) {
          return null;
        }
        rest = comp(n, function (x, out) { if (!(!eq(x, two))) return; out.push(x); });
        two = add(add(at(rest, 0), two), at(rest, 1));
      }
      if (((!has(n, a)) || (!has(n, b)) || (has(n, d)) || (!has(one, d)) || (has(two, d)) || iter(comp(add(one, two), function (x, out) { out.push(((!has(n, x)) && (!eq(x, d)))); })).some(truthy))) {
        return null;
      }
      R_ = _rules();
      head = slice(raw, null, call(m, "start"));
      scene = call(R_, "_build", head);
      if ((!truthy(scene) || iter(comp(n, function (x, out) { out.push((!has(at(scene, "points"), x))); })).some(truthy))) {
        return null;
      }
      figure_build = B;
      s = call(figure_build, "_wrap", scene);
      P = s.points;
      goal = _angle_at(R_, at(P, at(two, 0)), at(P, at(two, 1)), at(P, at(two, 2)));
      function off(t) {
        put(P, d, [add(at(at(P, a), 0), mul(t, sub(at(at(P, b), 0), at(at(P, a), 0)))), add(at(at(P, a), 1), mul(t, sub(at(at(P, b), 1), at(at(P, a), 1))))]);
        return sub(_angle_at(R_, at(P, at(one, 0)), at(P, at(one, 1)), at(P, at(one, 2))), goal);
      }
      [lo, hi] = iter([1e-06, sub(1, 1e-06)]);
      if ((num(mul(off(lo), off(hi))) > num(0))) {
        return null;
      }
      for (const it259 of iter(range(60)).slice()) {
        _i = it259;
        mid = div(add(lo, hi), 2.0);
        if ((num(mul(off(lo), off(mid))) <= num(0))) {
          hi = mid;
        } else {
          lo = mid;
        }
      }
      off(div(add(lo, hi), 2.0));
      for (const it266 of iter([[at(one, 0), at(one, 1)], [at(one, 1), at(one, 2)]]).slice()) {
        [x, y] = iter(it266);
        if (((has([x, y], d)) && !truthy(call(R_, "_on_edge", s, x, y)))) {
          call(s, "seg", x, y);
        }
      }
      out_ = call(figure_build, "_unwrap", scene, s);
      put(out_, "angles", add(iter(or(call(scene, "get", "angles"), () => [])).slice(), comp([one, two], function (w, out) { out.push(new Map([["at", at(w, 1)], ["from", at(w, 0)], ["to", at(w, 2)], ["n", 1], ["text", ""]])); })));
      return out_;
    }
    function first(raw, prompt) {
      let make, got;
      for (const it275 of iter([_two_bisectors, _shadow, _inner_even, _parallel_through, _same_angle]).slice()) {
        make = it275;
        try {
          got = make(raw, prompt);
        } catch (err) {
          if (!(err instanceof Error)) throw err;
          got = null;
        }
        if (truthy(got)) {
          return got;
        }
      }
      return null;
    }
    exports._N = _N;
    exports._rules = _rules;
    exports._f = _f;
    exports.tidy = tidy;
    exports.lost = lost;
    exports.clash = clash;
    exports._base = _base;
    exports._two_bisectors = _two_bisectors;
    exports._shadow = _shadow;
    exports._inner_even = _inner_even;
    exports._parallel_through = _parallel_through;
    exports._angle_at = _angle_at;
    exports._same_angle = _same_angle;
    exports.first = first;
  })(X);

  /* ================ services/figure_chart.py ================ */
  (function (exports) {
    let INK, SOFT, GRID, COLORS, _VAL, _LEFT, _MID, _RIGHT;
    INK = "#1f2a44";
    SOFT = "#5b6780";
    GRID = "#dfe4ee";
    COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
    _VAL = "-?\\d+(?:[.,]\\d+)?";
    _LEFT = "\ue001";
    _MID = "\ue002";
    _RIGHT = "\ue003";
    function spell(text) {
      let t, a, b;
      t = str(or(text, () => ""));
      if (truthy(or(re.search("[\u00c0-\u01b0\u1ea0-\u1ef9]", t), () => !truthy(re.search("bieu\\s+do", t, "i"))))) {
        return t;
      }
      for (const it36 of iter([["cot", "c\u1ed9t"], ["quat", "qu\u1ea1t"], ["tron", "tr\u00f2n"], ["doan\\s+thang", "\u0111o\u1ea1n th\u1eb3ng"], ["duong", "\u0111\u01b0\u1eddng"], ["tranh", "tranh"]]).slice()) {
        [a, b] = iter(it36);
        t = re.sub(add(add("bieu\\s+do\\s+(?:hinh\\s+)?", a), "\\b"), add("bi\u1ec3u \u0111\u1ed3 ", b), t, "i");
      }
      return re.sub("bieu\\s+do", "bi\u1ec3u \u0111\u1ed3", t, "i");
    }
    function repeated(text) {
      let t, got, names, i, n;
      t = _clean(spell(text));
      if ((!truthy(re.search("bi\u1ec3u\\s*\u0111\u1ed3", t, "i")) || (has(t, "|")))) {
        return "";
      }
      got = comp(comp(_cut(t, "[;,\\n](?!\\d)"), function (s, out) { out.push(_pair(s)); }), function (p, out) { if (!truthy(p)) return; out.push(p); });
      names = comp(got, function (p, out) { out.push(at(p, 0)); });
      if ((num(iter(got).length) > num(1))) {
        put(names, 0, at(_tail(at(names, 0), iter(_words(at(names, 1))).length), 1));
      }
      for (const it50 of iter(iter(names).map((v, i) => [i, v])).slice()) {
        [i, n] = iter(it50);
        if ((has(comp(slice(names, null, i), function (q, out) { out.push(call(q, "lower")); }), call(n, "lower")))) {
          return add(add(add(add(add(add("T\u00ean \u201c", n), "\u201d ghi hai l\u1ea7n trong \u0111\u1ec1. Em \u0111\u1eb7t hai t\u00ean kh\u00e1c nhau (v\u00ed d\u1ee5 "), n), " 1, "), n), " 2) r\u1ed3i v\u1ebd l\u1ea1i nh\u00e9.");
        }
      }
      return "";
    }
    function _clean(text) {
      let figure_more, t;
      figure_more = M;
      t = re.sub("(\\d)\\s*\\\\,\\s*(\\d{3})(?!\\d)", "\\1\\2", str(or(text, () => "")));
      t = call(call(call(call(call(figure_more, "latex", t), "replace", "$", " "), "replace", "\\%", "%"), "replace", "\u2212", "-"), "replace", "\u2013", "-");
      t = re.sub("(\\d)\\{,\\}(\\d)", "\\1,\\2", t);
      t = re.sub(add(add(add(add("(?:\\bt\u1eeb\\s+)?(", _VAL), ")\\s*\u0111\u1ebfn\\s+d\u01b0\u1edbi\\s+("), _VAL), ")"), add(add(add(add(_LEFT, "\\1"), _MID), "\\2"), _RIGHT), t, "i");
      t = re.sub(add(add(add(add("\\[\\s*(", _VAL), ")\\s*[;,-]\\s*("), _VAL), ")\\s*[)\\]]"), add(add(add(add(_LEFT, "\\1"), _MID), "\\2"), _RIGHT), t);
      t = re.sub("(?<![\\d.,])(\\d{1,3})\\.(\\d{3})\\.(\\d{3})(?![\\d])", "\\1\\2\\3", t);
      t = re.sub("(?<![\\d.,])(\\d{1,3})\\.(\\d{3})(?![\\d.,]\\d|\\d)", "\\1\\2", t);
      return re.sub("[ \\t\\r\\u00a0]+", " ", t);
    }
    function _number(s) {
      return pyfloat(call(s, "replace", ",", "."));
    }
    function _cut(text, rx_) {
      return comp(call(re.sub(rx_, "\n", text), "split", "\n"), function (x, out) { if (!truthy(call(x, "strip"))) return; out.push(call(x, "strip")); });
    }
    function _words(s) {
      return re.findall("\\S+", s);
    }
    function _tidy(name) {
      let t, whole;
      t = re.sub("^(?:\\s*(?:v\u00e0|g\u1ed3m|c\u00f3|l\u00e0|v\u1edbi|trong \u0111\u00f3|[-:=|,.])(?=\\s|$)\\s*)+", "", call(name, "strip"), "i");
      whole = call(t, "strip");
      t = re.sub("(?:\\s*(?:\\s(?:l\u00e0|c\u00f3|\u0111\u01b0\u1ee3c|\u0111\u1ea1t|b\u00e1n \u0111\u01b0\u1ee3c|chi\u1ebfm|b\u1eb1ng|th\u00edch|v\u1edbi|tr\u1ed3ng|quy\u00ean g\u00f3p|mua|n\u1ed9p)|[-:=|,]))+$", "", t, "i");
      if (truthy(and(re.search("(?:^|[\\s:])(?:r\u1ea5t|kh\u00f4ng|\u00edt|ch\u01b0a|h\u01a1i|c\u1ef1c k\u00ec|c\u1ef1c k\u1ef3)$", call(t, "strip"), "i"), () => re.search("th\u00edch$", whole, "i")))) {
        return whole;
      }
      return call(t, "strip");
    }
    function _pair(seg) {
      let m, name, unit, v, glued;
      m = re.match(add(add("^(.*\\S)\\s*(?<![\\d.,])(", _VAL), ")\\s*(%|[^\\d%:|]*)$"), seg);
      if (!truthy(m)) {
        return null;
      }
      [name, unit] = iter([_tidy(call(m, "group", 1)), call(call(m, "group", 3), "strip", " .()")]);
      if ((!truthy(name) || (num(iter(_words(unit)).length) > num(5)))) {
        return null;
      }
      v = _number(call(m, "group", 2));
      glued = ((num(v) > num(0)) && truthy(and(re.search("[\\s:]-$", slice(call(m, "group", 1), null, null)), () => (slice(slice(seg, iter(call(m, "group", 1)).length, null), null, 1) !== " "))));
      return [name, (truthy(glued) ? (-num(v)) : v), unit];
    }
    function _tail(name, size) {
      let k, w;
      if ((has(name, ":"))) {
        k = at(comp(iter(name).map((v, i) => [i, v]), function ([i, ch], out) { if (!(ch === ":")) return; out.push(i); }), (-1));
        return [slice(name, null, k), _tidy(slice(name, add(k, 1), null))];
      }
      w = _words(name);
      if ((!truthy(re.search("bi\u1ec3u\\s*\u0111\u1ed3", name, "i")) && (num(iter(w).length) <= num(add(size, 1))))) {
        return ["", name];
      }
      return [call(" ", "join", slice(w, null, sub(iter(w).length, size))), call(" ", "join", slice(w, sub(iter(w).length, size), null))];
    }
    function _pairs(segs) {
      let got, lead, unit, seg, p, first, name, units, rows;
      [got, lead, unit] = iter([[], "", ""]);
      for (const it117 of iter(segs).slice()) {
        seg = it117;
        p = _pair(seg);
        if (truthy(p)) {
          call(got, "append", p);
        } else {
          if (!truthy(got)) {
            lead = add(add(lead, " "), seg);
          }
        }
      }
      if ((num(iter(got).length) < num(2))) {
        return null;
      }
      if (iter(comp(got, function (p, out) { out.push((num(at(p, 1)) < num(0))); })).every(truthy)) {
        got = comp(got, function (p, out) { out.push([at(p, 0), (-num(at(p, 1))), at(p, 2)]); });
      }
      [first, name] = iter(_tail(at(at(got, 0), 0), iter(_words(at(at(got, 1), 0))).length));
      units = comp(got, function (p, out) { if (!truthy(at(p, 2))) return; out.push(at(p, 2)); });
      if (truthy(units)) {
        unit = at(units, 0);
      }
      rows = add([[name, at(at(got, 0), 1)]], comp(slice(got, 1, null), function (p, out) { out.push([at(p, 0), at(p, 1)]); }));
      if ((iter(comp(rows, function ([n, _v], out) { out.push((!truthy(n) || (num(iter(n).length) > num(64)))); })).some(truthy) || (num(iter(new PySet(comp(rows, function ([n, _v], out) { out.push(call(n, "lower")); }))).length) < num(iter(rows).length)))) {
        return null;
      }
      return [call(add(add(lead, " "), first), "strip"), rows, unit];
    }
    function _grid(cats, series, lead, unit) {
      let turned;
      if ((num(iter(series).length) > num(iter(cats).length))) {
        turned = comp(range(iter(cats).length), function (k, out) { out.push([at(cats, k), comp(series, function (row, out) { out.push(at(at(row, 1), k)); })]); });
        [cats, series] = iter([comp(series, function (row, out) { out.push(at(row, 0)); }), turned]);
      }
      return new Map([["cats", cats], ["series", series], ["lead", lead], ["unit", unit]]);
    }
    function _is_value(cell) {
      return truthy(re.match(add(add("^", _VAL), "\\s*(?:%|[^\\d|]{0,14})$"), cell));
    }
    function _table(text) {
      let rows, lead, line, width, k, body, head, values, series, unit, cats, out_;
      [rows, lead] = iter([[], ""]);
      for (const it151 of iter(_cut(text, "[;\\n]|\\.(?=\\s|$)")).slice()) {
        line = it151;
        if ((has(line, "|"))) {
          call(rows, "append", comp(call(line, "split", "|"), function (c, out) { out.push(call(c, "strip")); }));
        } else {
          if (!truthy(rows)) {
            lead = add(add(lead, " "), line);
          }
        }
      }
      rows = comp(rows, function (r, out) { out.push((((!truthy(at(r, 0)) || !truthy(at(r, (-1)))) && (num(iter(r).length) > num(2))) ? comp(r, function (c, out) { if (!truthy(c)) return; out.push(c); }) : r)); });
      if ((num(iter(rows).length) < num(2))) {
        return null;
      }
      width = iter(at(rows, 1)).length;
      if ((has(at(at(rows, 0), 0), ":"))) {
        k = at(comp(iter(at(at(rows, 0), 0)).map((v, i) => [i, v]), function ([i, ch], out) { if (!(ch === ":")) return; out.push(i); }), (-1));
        { const tmp162 = iter([add(add(lead, " "), slice(at(at(rows, 0), 0), null, k)), call(slice(at(at(rows, 0), 0), add(k, 1), null), "strip")]);
          lead = tmp162[0];
          put(at(rows, 0), 0, tmp162[1]);
        }
      }
      if (((num(width) < num(2)) || iter(comp(rows, function (r, out) { out.push((!eq(iter(r).length, width))); })).some(truthy))) {
        return null;
      }
      if ((width === 2)) {
        body = (truthy(and(_is_value(at(at(rows, 0), 1)), () => and(_is_value(at(at(rows, 1), 1)), () => !truthy(re.search("\\d", at(at(rows, 1), 0)))))) ? rows : slice(rows, 1, null));
        if (truthy(and(_is_value(at(at(rows, 0), 1)), () => and((num(iter(rows).length) > num(2)), () => !truthy(re.search("[a-z\u00e0-\u1ef9]{2}", at(at(rows, 0), 1), "i")))))) {
          body = rows;
        }
        if (((num(iter(body).length) < num(2)) || iter(comp(body, function (r, out) { out.push(!truthy(_is_value(at(r, 1)))); })).some(truthy))) {
          return null;
        }
        head = ((eq(iter(body).length, iter(rows).length)) ? "" : at(at(rows, 0), 1));
        values = comp(body, function (r, out) { out.push(_number(call(re.search(_VAL, at(r, 1)), "group", 0))); });
        return new Map([["cats", comp(body, function (r, out) { out.push(at(r, 0)); })], ["series", [[head, values]]], ["lead", lead], ["unit", (iter(comp(body, function (r, out) { out.push((has(at(r, 1), "%"))); })).every(truthy) ? "%" : head)]]);
      }
      if (iter(comp(slice(rows, 1, null), function (r, out) { iter(slice(r, 1, null)).forEach(function (c) { out.push(!truthy(_is_value(c))); }); })).some(truthy)) {
        return null;
      }
      series = comp(slice(rows, 1, null), function (r, out) { out.push([at(r, 0), comp(slice(r, 1, null), function (c, out) { out.push(_number(call(re.search(_VAL, c), "group", 0))); })]); });
      unit = (iter(comp(slice(rows, 1, null), function (r, out) { iter(slice(r, 1, null)).forEach(function (c) { out.push((has(c, "%"))); }); })).every(truthy) ? "%" : "");
      cats = slice(at(rows, 0), 1, null);
      if ((iter(comp(cats, function (c, out) { out.push(_is_value(c)); })).every(truthy) && (num(iter(new PySet(cats)).length) < num(iter(cats).length)))) {
        series = add([[at(at(rows, 0), 0), comp(cats, function (c, out) { out.push(_number(call(re.search(_VAL, c), "group", 0))); })]], series);
        cats = comp(range(iter(cats).length), function (k, out) { out.push(str(add(k, 1))); });
      }
      out_ = _grid(cats, series, lead, unit);
      if (((iter(at(out_, "series")).length === 1) && !truthy(unit))) {
        put(out_, "unit", at(at(at(out_, "series"), 0), 0));
      }
      return out_;
    }
    function _lost_cells(text) {
      let lines, many, i, got, size, rows, line, m, parts, head, marked, groups, w, cats, lead, out_;
      lines = _cut(text, "[;\\n]|\\.(?=\\s|$)");
      many = add(add(add(add("^(\\D*[^\\d\\s:])\\s*:?\\s+((?:", _VAL), "\\s+)+"), _VAL), ")$");
      for (const it193 of iter(range(sub(iter(lines).length, 1))).slice()) {
        i = it193;
        got = re.match(many, at(lines, add(i, 1)));
        if (truthy(or(!truthy(got), () => or((has(at(lines, i), ",")), () => and(re.search("bi\u1ec3u\\s*\u0111\u1ed3", at(lines, i), "i"), () => (!has(at(lines, i), ":"))))))) {
          continue;
        }
        size = iter(_words(call(got, "group", 2))).length;
        rows = [];
        for (const it199 of iter(slice(lines, add(i, 1), null)).slice()) {
          line = it199;
          m = re.match(many, line);
          if ((!truthy(m) || (!eq(iter(_words(call(m, "group", 2))).length, size)))) {
            break;
          }
          call(rows, "append", [_tidy(call(m, "group", 1)), comp(_words(call(m, "group", 2)), function (v, out) { out.push(_number(v)); })]);
        }
        if ((!eq(add(add(i, 1), iter(rows).length), iter(lines).length))) {
          return null;
        }
        parts = call(at(lines, i), "split", ":");
        head = _words(at(parts, sub(iter(parts).length, 1)));
        marked = comp(head, function (w, out) { if (!truthy(re.search("\\d", w))) return; out.push(w); });
        groups = [];
        for (const it210 of iter(head).slice()) {
          w = it210;
          if (truthy(and(groups, () => ((eq(w, call(w, "lower"))) || (at(groups, sub(iter(groups).length, 1)) === "Ti\u1ebfng"))))) {
            put(groups, sub(iter(groups).length, 1), add(add(at(groups, sub(iter(groups).length, 1)), " "), w));
          } else {
            call(groups, "append", w);
          }
        }
        if (((eq(iter(marked).length, size)) && (num(iter(head).length) > num(size)) && (eq(slice(head, sub(iter(head).length, size), null), marked)))) {
          cats = marked;
        } else {
          if ((eq(iter(groups).length, add(size, 1)))) {
            cats = slice(groups, 1, null);
          } else {
            if ((eq(iter(head).length, add(size, 1)))) {
              cats = slice(head, 1, null);
            } else {
              return null;
            }
          }
        }
        if ((num(iter(new PySet(comp(cats, function (c, out) { out.push(call(c, "lower")); }))).length) < num(iter(cats).length))) {
          return null;
        }
        lead = call(" ", "join", add(slice(lines, null, i), slice(parts, null, sub(iter(parts).length, 1))));
        out_ = _grid(cats, rows, lead, "");
        if ((iter(at(out_, "series")).length === 1)) {
          put(out_, "unit", at(at(at(out_, "series"), 0), 0));
        }
        return out_;
      }
      return null;
    }
    function _in_turn(text) {
      let m, unit, values, chunk, rx_, part, v, names, n, lead, last, first;
      m = re.search("^(.*?)\\s(?:l\u1ea7n\\s*l\u01b0\u1ee3t|t\u01b0\u01a1ng\\s*\u1ee9ng)\\s*((?:l\u00e0|c\u00f3|b\u1eb1ng|\u0111\u1ea1t|\u0111\u01b0\u1ee3c|b\u00e1n \u0111\u01b0\u1ee3c|:)?\\s*:?)\\s*(-?\\d.*)$", call(text, "replace", "\n", " "), "i");
      if (!truthy(m)) {
        return null;
      }
      [unit, values] = iter(["", []]);
      chunk = at(_cut(call(m, "group", 3), "\\.(?=\\s|$)"), 0);
      for (const it241 of iter([",(?!\\d)|;|\\sv\u00e0\\s", "[,;]|\\sv\u00e0\\s"]).slice()) {
        rx_ = it241;
        [values, unit] = iter([[], ""]);
        for (const it243 of iter(_cut(chunk, rx_)).slice()) {
          part = it243;
          v = re.match(add(add("^(", _VAL), ")\\s*(%|[^\\d]*)$"), part);
          if (!truthy(v)) {
            break;
          }
          call(values, "append", _number(call(v, "group", 1)));
          unit = or(call(call(v, "group", 2), "strip", " .)"), () => unit);
          if ((num(iter(_words(unit)).length) > num(5))) {
            unit = "";
          }
        }
        names = _cut(call(m, "group", 1), "[,;]|\\sv\u00e0\\s");
        if (((num(iter(values).length) >= num(2)) && (num(iter(names).length) >= num(iter(values).length)))) {
          break;
        }
      }
      n = iter(values).length;
      if (((num(n) < num(2)) || (num(iter(names).length) < num(n)))) {
        return null;
      }
      lead = call(" ", "join", slice(names, null, sub(iter(names).length, n)));
      names = slice(names, sub(iter(names).length, n), null);
      last = re.sub("\\s(?:c\u00f3|b\u00e1n|\u0111\u1ea1t|\u0111\u01b0\u1ee3c|tr\u1ed3ng|thu|l\u00e0|v\u1edbi|s\u1ed1|c\u1ee7a)(?:\\s.*)?$", "", at(names, (-1)));
      if ((num(n) > num(2))) {
        last = call(" ", "join", slice(_words(last), null, pick([1, iter(_words(at(names, 1))).length], null, 1, undefined)));
      }
      put(names, (-1), last);
      { const tmp263 = iter(_tail(at(names, 0), iter(_words(at(names, 1))).length));
        first = tmp263[0];
        put(names, 0, tmp263[1]);
      }
      if (iter(comp(names, function (x, out) { out.push((!truthy(x) || (num(iter(x).length) > num(40)))); })).some(truthy)) {
        return null;
      }
      return new Map([["cats", names], ["series", [["", values]]], ["lead", call(add(add(lead, " "), first), "strip")], ["unit", unit]]);
    }
    function _nested(text) {
      let groups, lead, unit, outer, hit, k, ch, rows, keys, low, first, head, names, series, i, g, turned;
      [groups, lead, unit] = iter([[], "", ""]);
      for (const it272 of iter(_cut(text, ";|\\n|\\.(?=\\s|$)")).slice()) {
        outer = it272;
        hit = null;
        for (const it274 of iter(iter(outer).map((v, i) => [i, v])).slice()) {
          [k, ch] = iter(it274);
          if ((ch !== ":")) {
            continue;
          }
          rows = comp(_cut(slice(outer, add(k, 1), null), ",(?!\\d)|\\sv\u00e0\\s"), function (x, out) { out.push(_pair(x)); });
          if (((num(iter(rows).length) >= num(2)) && iter(comp(rows, function (r, out) { out.push(and(r, () => (!has(at(r, 0), ":")))); })).every(truthy))) {
            hit = [slice(outer, null, k), rows];
            break;
          }
        }
        if (truthy(hit)) {
          call(groups, "append", hit);
        } else {
          if (!truthy(groups)) {
            lead = add(add(lead, " "), outer);
          }
        }
      }
      if ((num(iter(groups).length) < num(2))) {
        return null;
      }
      keys = comp(at(at(groups, 0), 1), function (r, out) { out.push(at(r, 0)); });
      low = comp(keys, function (k, out) { out.push(call(k, "lower")); });
      [first, head] = iter(_tail(at(at(groups, 0), 0), iter(_words(at(at(groups, 1), 0))).length));
      names = add([head], comp(slice(groups, 1, null), function (g, out) { out.push(_tidy(at(g, 0))); }));
      series = [];
      for (const it292 of iter(iter(groups).map((v, i) => [i, v])).slice()) {
        [i, g] = iter(it292);
        if (((!eq(comp(at(g, 1), function (r, out) { out.push(call(at(r, 0), "lower")); }), low)) || !truthy(at(names, i)))) {
          return null;
        }
        unit = or(unit, () => ((l) => l.length ? l[0] : "")(comp(at(g, 1), function (r, out) { if (!truthy(at(r, 2))) return; out.push(at(r, 2)); })));
        call(series, "append", [at(names, i), comp(at(g, 1), function (r, out) { out.push(at(r, 1)); })]);
      }
      if ((eq(iter(series).length, iter(keys).length))) {
        turned = comp(range(iter(keys).length), function (k, out) { out.push([at(keys, k), comp(series, function (row, out) { out.push(at(at(row, 1), k)); })]); });
        return new Map([["cats", names], ["series", turned], ["lead", add(add(lead, " "), first)], ["unit", unit]]);
      }
      return _grid(keys, series, add(add(lead, " "), first), unit);
    }
    function _flat(text) {
      let got, lead, rows, unit;
      got = _pairs(_cut(text, ";|\\n|,(?!\\d)|\\.(?=\\s|$)|\\sv\u00e0\\s"));
      if (!truthy(got)) {
        return null;
      }
      [lead, rows, unit] = iter(got);
      return new Map([["cats", comp(rows, function (r, out) { out.push(at(r, 0)); })], ["series", [["", comp(rows, function (r, out) { out.push(at(r, 1)); })]]], ["lead", lead], ["unit", unit]]);
    }
    function _title(lead) {
      let t;
      t = call(re.sub("\\s+", " ", re.sub("\\([^()]*\\)", " ", lead)), "strip");
      t = re.sub("^.*?bi\u1ec3u\\s*\u0111\u1ed3\\s*", "", t, "i");
      t = re.sub("^(?:(?:t\u1ef1 lu\u1eadn|c\u00e2u \\d+|\\d+\u0111)[\\s:.]*)+", "", t, "i");
      t = re.sub("[\\s,]*(?:ta c\u00f3|ta \u0111\u01b0\u1ee3c|thu \u0111\u01b0\u1ee3c|(?:v\u00e0 )?k\u1ebft qu\u1ea3|\u0111\u01b0\u1ee3c (?:cho|ghi|th\u1ed1ng k\u00ea|b\u1ea3ng)).*$", "", t, "i");
      t = re.sub("^(?:(?:h\u00ecnh|d\u1ea1ng|c\u1ed9t|k\u00e9p|\u0111\u01a1n|ngang|n\u1eb1m ngang|qu\u1ea1t|tr\u00f2n|\u0111o\u1ea1n|th\u1eb3ng|tranh|t\u1ea7n s\u1ed1|t\u01b0\u01a1ng \u0111\u1ed1i|gh\u00e9p nh\u00f3m|histogram|bi\u1ec3u di\u1ec5n|th\u1ec3 hi\u1ec7n|cho bi\u1ebft|minh ho\u1ea1|minh h\u1ecda|bi\u1ebft|\u0111\u01b0\u1eddng(?= bi\u1ec3u di\u1ec5n)|v\u1ec1|c\u1ee7a|sau|g\u1ed3m|s\u1ed1 li\u1ec7u|b\u1ea3ng|d\u1eef li\u1ec7u|v\u1edbi|cho)(?=\\s|$|[:,.])[\\s:,.]*)+", "", t, "i");
      t = re.sub("[\\s:,.]*(?:nh\u01b0 sau|sau \u0111\u00e2y|d\u01b0\u1edbi \u0111\u00e2y|g\u1ed3m|c\u00e1c l\u1edbp|trong \u0111\u00f3|l\u00e0|c\u1ee7a|c\u00f3)?[\\s:,.]*$", "", t, "i");
      t = re.sub("(?:\\s+(?:nh\u01b0 sau|sau \u0111\u00e2y|d\u01b0\u1edbi \u0111\u00e2y|c\u00e1c l\u1edbp|c\u1ee7a|l\u00e0|c\u00f3|g\u1ed3m))+$", "", t, "i");
      if (truthy(or((num(iter(t).length) < num(4)), () => or((num(iter(t).length) > num(90)), () => re.search("\\d+\\s*[,;]|\\|", t))))) {
        return "";
      }
      return add(call(at(t, 0), "upper"), slice(t, 1, null));
    }
    function _group(name) {
      let m;
      m = re.match(add(add(add(add(add(add(add(add(add(add("^", _LEFT), "("), _VAL), ")"), _MID), "("), _VAL), ")"), _RIGHT), "$"), call(name, "replace", " ", ""));
      return (truthy(m) ? [_number(call(m, "group", 1)), _number(call(m, "group", 2))] : null);
    }
    function _show(name) {
      return call(call(call(name, "replace", _LEFT, "["), "replace", _MID, "; "), "replace", _RIGHT, ")");
    }
    function _form(text, data) {
      let low, spots, rx_, form, m, v;
      low = re.sub("\\s+", " ", call(text, "lower"));
      spots = [];
      for (const it338 of iter([["qu\u1ea1t|bi\u1ec3u \u0111\u1ed3 (?:h\u00ecnh )?tr\u00f2n", "pie"], ["\u0111o\u1ea1n th\u1eb3ng|g\u1ea5p kh\u00fac|bi\u1ec3u \u0111\u1ed3 \u0111\u01b0\u1eddng", "line"], ["bi\u1ec3u \u0111\u1ed3 (?:h\u00ecnh )?c\u1ed9t|\\sc\u1ed9t|histogram", "bar"], ["bi\u1ec3u \u0111\u1ed3 tranh", "icon"]]).slice()) {
        [rx_, form] = iter(it338);
        m = re.search(rx_, low);
        if (truthy(m)) {
          call(spots, "append", [call(m, "start"), form]);
        }
      }
      if (truthy(spots)) {
        return at(pick(spots, null, -1, undefined), 1);
      }
      v = at(at(at(data, "series"), 0), 1);
      return (((iter(at(data, "series")).length === 1) && (at(data, "unit") === "%") && (num(Math.abs(num(sub(iter(v).reduce((s, v) => s + num(v), 0), 100)))) < num(0.6)) && (num(iter(v).length) <= num(8))) ? "pie" : "bar");
    }
    function build(text) {
      let figure_data, t, each, data, cats, series, form, values, unit, said, chart, spans, scene, other, twin;
      text = spell(text);
      if (!truthy(re.search("bi\u1ec3u\\s*\u0111\u1ed3", str(or(text, () => "")), "i"))) {
        return null;
      }
      figure_data = J;
      t = call(figure_data, "prepare", _clean(text));
      each = re.search(add(add("\\(?\\s*m\u1ed7i\\s[^,.;()|\\d]{0,40}(", _VAL), ")\\s*([^,.;:()|\\d]{0,24})\\)?"), t, "i");
      if (truthy(and(each, () => re.search("bi\u1ec3u\\s*\u0111\u1ed3\\s*tranh", t, "i")))) {
        t = call(t, "replace", call(each, "group", 0), " ");
      } else {
        each = null;
      }
      if (truthy(re.search("\\d\\s*/\\s*\\d+\\s+(?:c\u1ee7a|s\u1ed1)\\b", t))) {
        return null;
      }
      data = ((has(t, "|")) ? _table(t) : or(_lost_cells(t), () => or(_in_turn(t), () => or(_nested(t), () => _flat(t)))));
      if (!truthy(data)) {
        return null;
      }
      [cats, series] = iter([at(data, "cats"), at(data, "series")]);
      form = _form(t, data);
      values = comp(series, function ([_n, vs], out) { iter(vs).forEach(function (v) { out.push(v); }); });
      if (((num(iter(cats).length) < num(2)) || (num(iter(cats).length) > num(16)) || (num(iter(series).length) > num(4)) || (num(pick(comp(values, function (v, out) { out.push(Math.abs(num(v))); }), null, 1, undefined)) > num(1000000000000.0)))) {
        return null;
      }
      if (((has(["pie", "icon"], form)) && ((num(iter(series).length) > num(1)) || (num(pick(values, null, -1, undefined)) < num(0)) || (num(iter(values).reduce((s, v) => s + num(v), 0)) <= num(0)) || (num(iter(cats).length) > num(8))))) {
        return null;
      }
      unit = _show(at(data, "unit"));
      if (!truthy(unit)) {
        said = re.search("\\(\\s*([^()\\d:;|]{1,24}?)\\s*\\)", at(data, "lead"));
        unit = (truthy(and(said, () => (has(["bar", "line"], form)))) ? call(said, "group", 1) : "");
      }
      if (truthy(and((form === "bar"), () => and((iter(series).length === 1), () => and(re.search("c\u1ed9t\\s+(?:n\u1eb1m\\s+)?ngang", t, "i"), () => (num(pick(values, null, -1, undefined)) >= num(0))))))) {
        form = "rows";
      }
      chart = new Map([["form", form], ["title", _show(_title(at(data, "lead")))], ["unit", ((num(iter(unit).length) <= num(40)) ? unit : "")], ["cats", comp(cats, function (c, out) { out.push(_show(c)); })], ["names", comp(series, function (s, out) { out.push(_show(at(s, 0))); })], ["rows", comp(series, function (s, out) { out.push(iter(at(s, 1)).slice()); })], ["edges", []], ["each", 0]]);
      spans = comp(cats, function (c, out) { out.push(_group(c)); });
      if (((has(["bar", "line"], form)) && iter(spans).every(truthy) && (iter(series).length === 1) && iter(comp(range(sub(iter(spans).length, 1)), function (i, out) { out.push((num(Math.abs(num(sub(at(at(spans, i), 1), at(at(spans, add(i, 1)), 0))))) < num(1e-09))); })).every(truthy) && iter(comp(spans, function (s, out) { out.push((num(at(s, 1)) > num(at(s, 0)))); })).every(truthy))) {
        put(chart, "edges", add(comp(spans, function (s, out) { out.push(at(s, 0)); }), [at(at(spans, (-1)), 1)]));
      }
      scene = new Map([["points", new Map([])], ["segments", []], ["polygons", []], ["circles", []], ["right_angles", []], ["labels", []], ["arcs", []], ["curves", []], ["axes", null], ["parallel", []], ["equal", []], ["exact", true], ["solid", true], ["chart", chart]]);
      if ((form === "icon")) {
        put(chart, "each", (truthy(each) ? _number(call(each, "group", 1)) : _step(div(pick(values, null, 1, undefined), 8.0), iter(comp(values, function (v, out) { out.push((eq(v, math.floor(v)))); })).every(truthy))));
        if (((num(at(chart, "each")) <= num(0)) || (num(div(pick(values, null, 1, undefined), at(chart, "each"))) > num(14)))) {
          return null;
        }
        put(chart, "unit", or(at(chart, "unit"), () => (truthy(each) ? call(call(each, "group", 2), "strip") : "")));
        put(chart, "star", truthy(re.search("ng\u00f4i\\s*sao|b\u00f4ng\\s*sao|\\bsao\\b", _clean(text), "i")));
      }
      if (((form === "pie") && (unit === "%") && (num(Math.abs(num(sub(iter(values).reduce((s, v) => s + num(v), 0), 100)))) > num(0.6)))) {
        put(scene, "note", add(add("C\u00e1c ph\u1ea7n tr\u0103m trong \u0111\u1ec1 c\u1ed9ng l\u1ea1i \u0111\u01b0\u1ee3c ", _vn(iter(values).reduce((s, v) => s + num(v), 0))), "%, kh\u00f4ng ph\u1ea3i 100%. H\u00ecnh v\u1eabn v\u1ebd, nh\u01b0ng em ki\u1ec3m tra l\u1ea1i s\u1ed1 li\u1ec7u nh\u00e9."));
      }
      other = call(figure_data, "two", _clean(text));
      twin = (truthy(other) ? build(call(figure_data, "only_second", text)) : null);
      if (truthy(twin)) {
        put(chart, "second", at(twin, "chart"));
      } else {
        if (truthy(other)) {
          put(scene, "note", add(add(add(add("M\u1ed7i l\u1ea7n v\u1ebd \u0111\u01b0\u1ee3c m\u1ed9t bi\u1ec3u \u0111\u1ed3. Mu\u1ed1n c\u00f3 th\u00eam bi\u1ec3u \u0111\u1ed3 ", other), ", em g\u1eedi l\u1ea1i \u0111\u1ec1 v\u00e0 ch\u1ec9 ghi bi\u1ec3u \u0111\u1ed3 "), other), "."));
        }
      }
      return scene;
    }
    function _fmt(v) {
      return call(call(mod("%.2f", pyfloat(v)), "rstrip", "0"), "rstrip", ".");
    }
    function _vn(v) {
      let s, whole, sign, digits, out_;
      s = call(_fmt(v), "replace", ".", ",");
      whole = at(call(s, "split", ","), 0);
      if ((num(iter(call(whole, "replace", "-", "")).length) < num(5))) {
        return s;
      }
      [sign, digits] = iter(((at(whole, 0) === "-") ? ["-", slice(whole, 1, null)] : ["", whole]));
      out_ = "";
      while ((num(iter(digits).length) > num(3))) {
        out_ = add(add(" ", slice(digits, sub(iter(digits).length, 3), null)), out_);
        digits = slice(digits, null, sub(iter(digits).length, 3));
      }
      return add(add(add(sign, digits), out_), slice(s, iter(whole).length, null));
    }
    function _esc(s) {
      return call(call(call(call(call(s, "replace", "&", "&amp;"), "replace", "<", "&lt;"), "replace", ">", "&gt;"), "replace", "\"", "&quot;"), "replace", "'", "&#x27;");
    }
    function _t(x, y, size, body, anchor = "middle", color = INK, more = "") {
      return mod("<text x=\"%s\" y=\"%s\" font-family=\"Arial, sans-serif\" font-size=\"%d\" fill=\"%s\" text-anchor=\"%s\"%s>%s</text>", [_fmt(x), _fmt(y), size, color, anchor, more, _esc(body)]);
    }
    function _line(x1, y1, x2, y2, color, width) {
      return mod("<line x1=\"%s\" y1=\"%s\" x2=\"%s\" y2=\"%s\" stroke=\"%s\" stroke-width=\"%s\"/>", [_fmt(x1), _fmt(y1), _fmt(x2), _fmt(y2), color, _fmt(width)]);
    }
    function _box(x, y, w, h, color) {
      return mod("<rect x=\"%s\" y=\"%s\" width=\"%s\" height=\"%s\" fill=\"%s\"/>", [_fmt(x), _fmt(y), _fmt(w), _fmt(h), color]);
    }
    function _wrap(text, width) {
      let out_, cur, w;
      [out_, cur] = iter([[], ""]);
      for (const it445 of iter(_words(text)).slice()) {
        w = it445;
        if (truthy(and(cur, () => (num(add(add(iter(cur).length, 1), iter(w).length)) > num(width))))) {
          call(out_, "append", cur);
          cur = w;
        } else {
          cur = (truthy(cur) ? add(add(cur, " "), w) : w);
        }
      }
      return (truthy(cur) ? add(out_, [cur]) : out_);
    }
    function _short(s, n) {
      return ((num(iter(s).length) <= num(n)) ? s : add(call(slice(s, null, sub(n, 1)), "rstrip", " "), "\u2026"));
    }
    function _step(raw, whole) {
      let k, step_;
      if ((num(raw) <= num(0))) {
        return 1.0;
      }
      k = math.pow(10.0, math.floor(add(div(math.log(raw), math.log(10.0)), 1e-09)));
      step_ = ((l) => l.length ? l[0] : mul(10.0, k))(comp([1.0, 2.0, 5.0, 10.0], function (m, out) { if (!(num(mul(m, k)) >= num(mul(raw, sub(1, 1e-09))))) return; out.push(mul(m, k)); }));
      return (truthy(whole) ? pick([1.0, step_], null, 1, undefined) : step_);
    }
    function _head(chart, parts) {
      let y, row, x, i, name, body, size;
      y = 8.0;
      for (const it469 of iter(slice(_wrap(at(chart, "title"), 48), null, 2)).slice()) {
        row = it469;
        y = add(y, 17.0);
        call(parts, "append", _t(200, y, 14, row, "middle", INK, " font-weight=\"bold\""));
      }
      if (((num(iter(at(chart, "names")).length) > num(1)) && (has(["bar", "line"], at(chart, "form"))))) {
        [x, y] = iter([24.0, add(y, 20.0)]);
        for (const it474 of iter(iter(at(chart, "names")).map((v, i) => [i, v])).slice()) {
          [i, name] = iter(it474);
          body = _short(name, 26);
          size = add(add(22.0, mul(6.4, iter(body).length)), 12.0);
          if (((num(add(x, size)) > num(392)) && (num(x) > num(24)))) {
            [x, y] = iter([24.0, add(y, 17.0)]);
          }
          call(parts, "append", _box(x, sub(y, 9), 11, 11, at(COLORS, i)));
          call(parts, "append", _t(add(x, 16), add(y, 1), 12, body, "start"));
          if (Array.isArray(x)) x.push(...iter(size));
          else x = add(x, size);
        }
      }
      return y;
    }
    function _scale(values, top, bottom) {
      let whole, high, low, step_, hi, lo, k, ticks;
      whole = iter(comp(values, function (v, out) { out.push((eq(v, math.floor(v)))); })).every(truthy);
      [high, low] = iter([pick(add([0.0], values), null, 1, undefined), pick(add([0.0], values), null, -1, undefined)]);
      if ((eq(high, low))) {
        high = 1.0;
      }
      step_ = _step(div(sub(high, low), 6.0), whole);
      [hi, lo] = iter([mul(math.ceil(sub(div(high, step_), 1e-09)), step_), mul(math.floor(add(div(low, step_), 1e-09)), step_)]);
      k = div(sub(bottom, top), sub(hi, lo));
      ticks = comp(range(add(Math.trunc(pyfloat(math.floor(add(div(sub(hi, lo), step_), 0.5)))), 1)), function (i, out) { out.push(add(lo, mul(step_, i))); });
      return [ticks, function (v) { return sub(bottom, mul(sub(v, lo), k)); }];
    }
    function _axis_labels(chart, centers, slot, y, parts) {
      let size, rows, x, c, r, i, line;
      size = pick([4, Math.trunc(pyfloat(div(slot, 5.9)))], null, 1, undefined);
      rows = comp(at(chart, "cats"), function (c, out) { out.push(_wrap(c, size)); });
      if ((iter(comp(rows, function (r, out) { iter(r).forEach(function (w) { out.push((num(iter(w).length) > num(size))); }); })).some(truthy) || (num(pick(comp(rows, function (r, out) { out.push(iter(r).length); }), null, 1, undefined)) > num(3)))) {
        for (const it502 of iter(zip(centers, at(chart, "cats"))).slice()) {
          [x, c] = iter(it502);
          call(parts, "append", _t(add(x, 4), add(y, 13), 11, _short(c, 15), "end", INK, mod(" transform=\"rotate(-38 %s %s)\"", [_fmt(add(x, 4)), _fmt(add(y, 13))])));
        }
        return null;
      }
      for (const it505 of iter(zip(centers, rows)).slice()) {
        [x, r] = iter(it505);
        for (const it506 of iter(iter(r).map((v, i) => [i, v])).slice()) {
          [i, line] = iter(it506);
          call(parts, "append", _t(x, add(add(y, 16), mul(13, i)), 11, line));
        }
      }
      return null;
    }
    function _plot(chart, parts) {
      let values, top, n, probe, _y, left, right, edges, slot, size, rows, tilted, bottom, ticks, at_, t, zero, count, shown, room, span, xs, centers, wide, s, row, i, v, a, b, spots, p, under, x, e;
      values = comp(at(chart, "rows"), function (row, out) { iter(row).forEach(function (v) { out.push(v); }); });
      top = add(_head(chart, parts), (truthy(at(chart, "unit")) ? 34.0 : 24.0));
      n = iter(at(chart, "cats")).length;
      [probe, _y] = iter(_scale(values, 0.0, 1.0));
      left = add(14.0, mul(6.4, pick(comp(probe, function (t, out) { out.push(iter(_vn(t)).length); }), null, 1, undefined)));
      [right, edges] = iter([388.0, at(chart, "edges")]);
      slot = div(sub(sub(right, left), 6.0), n);
      size = pick([4, Math.trunc(pyfloat(div(slot, 5.9)))], null, 1, undefined);
      rows = comp(at(chart, "cats"), function (c, out) { out.push(_wrap(c, size)); });
      tilted = (!truthy(edges) && (iter(comp(rows, function (r, out) { iter(r).forEach(function (w) { out.push((num(iter(w).length) > num(size))); }); })).some(truthy) || (num(pick(comp(rows, function (r, out) { out.push(iter(r).length); }), null, 1, undefined)) > num(3))));
      bottom = sub(400.0, (truthy(tilted) ? 76.0 : (truthy(edges) ? 28.0 : add(16.0, mul(13.0, pick(comp(rows, function (r, out) { out.push(iter(r).length); }), null, 1, undefined))))));
      [ticks, at_] = iter(_scale(values, top, bottom));
      if (truthy(at(chart, "unit"))) {
        call(parts, "append", _t(6, sub(top, 18), 11, ((has(at(chart, "unit"), "(")) ? _short(at(chart, "unit"), 38) : add(add("(", _short(at(chart, "unit"), 38)), ")")), "start", SOFT));
      }
      for (const it525 of iter(ticks).slice()) {
        t = it525;
        call(parts, "append", _line(left, at_(t), right, at_(t), GRID, 1.0));
        call(parts, "append", _t(sub(left, 6), add(at_(t), 4), 11, _vn(t), "end", SOFT));
      }
      zero = at_(0.0);
      count = iter(at(chart, "rows")).length;
      shown = ((num(mul(n, count)) <= num(24)) && ((at(chart, "form") === "bar") || (num(count) <= num(2))));
      room = ((at(chart, "form") === "bar") ? div(slot, count) : slot);
      size = ((l) => l.length ? l[0] : 0)(comp([11, 10, 9], function (k, out) { if (!(num(mul(mul(0.56, k), pick(comp(values, function (v, out) { out.push(iter(_vn(v)).length); }), null, 1, undefined))) <= num(room))) return; out.push(k); }));
      shown = and(shown, () => (num(size) > num(0)));
      if (truthy(edges)) {
        span = div(sub(sub(right, left), 24.0), sub(at(edges, (-1)), at(edges, 0)));
        xs = comp(edges, function (e, out) { out.push(add(add(left, 12.0), mul(sub(e, at(edges, 0)), span))); });
        centers = comp(range(n), function (i, out) { out.push(div(add(at(xs, i), at(xs, add(i, 1))), 2.0)); });
      } else {
        xs = [];
        centers = comp(range(n), function (i, out) { out.push(add(add(left, 6.0), mul(slot, add(i, 0.5)))); });
      }
      if ((at(chart, "form") === "bar")) {
        wide = pick([46.0, div(mul(slot, 0.7), count)], null, -1, undefined);
        for (const it543 of iter(iter(at(chart, "rows")).map((v, i) => [i, v])).slice()) {
          [s, row] = iter(it543);
          for (const it544 of iter(iter(row).map((v, i) => [i, v])).slice()) {
            [i, v] = iter(it544);
            [a, b] = iter((truthy(edges) ? [at(xs, i), at(xs, add(i, 1))] : [add(at(centers, i), mul(sub(s, div(count, 2.0)), wide)), add(at(centers, i), mul(sub(add(s, 1), div(count, 2.0)), wide))]));
            call(parts, "append", _box(add(a, 1), pick([at_(v), zero], null, -1, undefined), sub(sub(b, a), 2), Math.abs(num(sub(at_(v), zero))), at(COLORS, s)));
            if (truthy(shown)) {
              call(parts, "append", _t(div(add(a, b), 2.0), ((num(v) >= num(0)) ? sub(at_(v), 5) : add(at_(v), 13)), size, _vn(v)));
            }
          }
        }
      } else {
        for (const it550 of iter(iter(at(chart, "rows")).map((v, i) => [i, v])).slice()) {
          [s, row] = iter(it550);
          spots = comp(iter(row).map((v, i) => [i, v]), function ([i, v], out) { out.push([at(centers, i), at_(v)]); });
          call(parts, "append", mod("<polyline points=\"%s\" fill=\"none\" stroke=\"%s\" stroke-width=\"2\"/>", [call(" ", "join", comp(spots, function (p, out) { out.push(mod("%s,%s", [_fmt(at(p, 0)), _fmt(at(p, 1))])); })), at(COLORS, s)]));
          for (const it554 of iter(iter(spots).map((v, i) => [i, v])).slice()) {
            [i, p] = iter(it554);
            call(parts, "append", mod("<circle cx=\"%s\" cy=\"%s\" r=\"4\" fill=\"%s\" stroke=\"#ffffff\" stroke-width=\"1.5\"/>", [_fmt(at(p, 0)), _fmt(at(p, 1)), at(COLORS, s)]));
            if (truthy(shown)) {
              under = ((count === 2) ? (num(at(row, i)) < num(at(at(at(chart, "rows"), sub(1, s)), i))) : ((num(0) < num(i) && num(i) < num(sub(n, 1))) && (num(at(row, sub(i, 1))) > num(at(row, i))) && (num(at(row, add(i, 1))) > num(at(row, i)))));
              call(parts, "append", _t(at(p, 0), (truthy(and(under, () => (num(add(at(p, 1), 20)) < num(bottom)))) ? add(at(p, 1), 17) : sub(at(p, 1), 9)), size, _vn(at(row, i))));
            }
          }
        }
      }
      call(parts, "append", _line(left, sub(top, 8), left, bottom, INK, 1.2));
      call(parts, "append", _line(left, zero, right, zero, INK, 1.2));
      if (truthy(edges)) {
        for (const it564 of iter(zip(xs, edges)).slice()) {
          [x, e] = iter(it564);
          call(parts, "append", _line(x, zero, x, add(zero, 4), INK, 1.2));
          call(parts, "append", _t(x, add(bottom, 17), 11, _vn(e)));
        }
      } else {
        _axis_labels(chart, centers, slot, bottom, parts);
      }
      return null;
    }
    function _sector(cx, cy, r, a, b, color) {
      if ((num(sub(b, a)) > num(sub(mul(2, math.pi), 1e-06)))) {
        return mod("<circle cx=\"%s\" cy=\"%s\" r=\"%s\" fill=\"%s\"/>", [_fmt(cx), _fmt(cy), _fmt(r), color]);
      }
      return mod("<path d=\"M %s %s L %s %s A %s %s 0 %d 1 %s %s Z\" fill=\"%s\" stroke=\"#ffffff\" stroke-width=\"2\"/>", [_fmt(cx), _fmt(cy), _fmt(add(cx, mul(r, math.cos(a)))), _fmt(add(cy, mul(r, math.sin(a)))), _fmt(r), _fmt(r), ((num(sub(b, a)) > num(math.pi)) ? 1 : 0), _fmt(add(cx, mul(r, math.cos(b)))), _fmt(add(cy, mul(r, math.sin(b)))), color]);
    }
    function _pie(chart, parts) {
      let top, row, percent, total, long, lines, foot, r, cx, cy, a, before, i, v, b, body, m, inside, k, c, x, y;
      top = add(_head(chart, parts), 8.0);
      row = at(at(chart, "rows"), 0);
      percent = (at(chart, "unit") === "%");
      total = (truthy(and(percent, () => (num(iter(row).reduce((s, v) => s + num(v), 0)) < num(100.6)))) ? pick([100.0, iter(row).reduce((s, v) => s + num(v), 0)], null, 1, undefined) : iter(row).reduce((s, v) => s + num(v), 0));
      long = (num(pick(comp(at(chart, "cats"), function (c, out) { out.push(iter(c).length); }), null, 1, undefined)) > num(14));
      lines = (truthy(long) ? iter(row).length : Math.floor(div(add(iter(row).length, 1), 2)));
      foot = sub(sub(400.0, 8.0), mul(18.0, lines));
      r = pick([128.0, sub(div(sub(foot, top), 2.0), 18.0)], null, -1, undefined);
      [cx, cy] = iter([200.0, div(add(top, foot), 2.0)]);
      a = div((-num(math.pi)), 2);
      before = (-9.0);
      for (const it591 of iter(iter(row).map((v, i) => [i, v])).slice()) {
        [i, v] = iter(it591);
        b = add(a, div(mul(mul(2, math.pi), v), total));
        if ((num(v) > num(0))) {
          call(parts, "append", _sector(cx, cy, r, a, b, at(COLORS, i)));
          body = add((truthy(percent) ? _vn(v) : _vn(div(math.floor(add(div(mul(1000.0, v), total), 0.5)), 10.0))), "%");
          m = div(add(a, b), 2.0);
          inside = (num(div(v, total)) >= num(0.07));
          k = (truthy(inside) ? mul(r, 0.66) : ((num(sub(m, before)) > num(0.2)) ? add(r, 15.0) : add(r, 32.0)));
          before = ((!truthy(inside) && (num(k) < num(add(r, 20.0)))) ? m : (-9.0));
          call(parts, "append", _t(add(cx, mul(k, math.cos(m))), add(add(cy, mul(k, math.sin(m))), 4), 12, body, "middle", (truthy(inside) ? ((i === 3) ? "#0b0b0b" : "#ffffff") : INK), (truthy(inside) ? " font-weight=\"bold\"" : "")));
        }
        a = b;
      }
      for (const it603 of iter(iter(at(chart, "cats")).map((v, i) => [i, v])).slice()) {
        [i, c] = iter(it603);
        x = (truthy(long) ? 60.0 : ((mod(i, 2) === 0) ? 40.0 : 220.0));
        y = add(add(foot, 16.0), mul(18.0, (truthy(long) ? i : Math.floor(div(i, 2)))));
        call(parts, "append", _box(x, sub(y, 10), 11, 11, at(COLORS, i)));
        call(parts, "append", _t(add(x, 17), y, 12, add(_short(c, (truthy(long) ? 38 : 14)), (truthy(percent) ? "" : add(": ", _vn(at(row, i))))), "start"));
      }
      return null;
    }
    function _lying(chart, parts) {
      let top, row, n, ticks, _at, left, bottom, k, t, slot, wide, i, v, y;
      top = add(_head(chart, parts), (truthy(at(chart, "unit")) ? 34.0 : 20.0));
      [row, n] = iter([at(at(chart, "rows"), 0), iter(at(chart, "cats")).length]);
      [ticks, _at] = iter(_scale(row, 0.0, 1.0));
      left = pick([140.0, add(22.0, mul(6.4, pick(comp(at(chart, "cats"), function (c, out) { out.push(iter(_short(c, 18)).length); }), null, 1, undefined)))], null, -1, undefined);
      [bottom, k] = iter([372.0, div(sub(364.0, left), at(ticks, (-1)))]);
      if (truthy(at(chart, "unit"))) {
        call(parts, "append", _t(6, sub(top, 14), 11, ((has(at(chart, "unit"), "(")) ? _short(at(chart, "unit"), 38) : add(add("(", _short(at(chart, "unit"), 38)), ")")), "start", SOFT));
      }
      for (const it619 of iter(ticks).slice()) {
        t = it619;
        call(parts, "append", _line(add(left, mul(t, k)), top, add(left, mul(t, k)), bottom, GRID, 1.0));
        call(parts, "append", _t(add(left, mul(t, k)), add(bottom, 16), 11, _vn(t), "middle", SOFT));
      }
      slot = div(sub(bottom, top), n);
      wide = pick([40.0, mul(slot, 0.66)], null, -1, undefined);
      for (const it624 of iter(iter(row).map((v, i) => [i, v])).slice()) {
        [i, v] = iter(it624);
        y = add(top, mul(slot, add(i, 0.5)));
        call(parts, "append", _box(left, sub(y, div(wide, 2.0)), mul(v, k), wide, at(COLORS, 0)));
        call(parts, "append", _t(add(add(left, mul(v, k)), 5), add(y, 4), 11, _vn(v), "start"));
        call(parts, "append", _t(sub(left, 6), add(y, 4), 11, _short(at(at(chart, "cats"), i), 18), "end"));
      }
      call(parts, "append", _line(left, sub(top, 6), left, bottom, INK, 1.2));
      call(parts, "append", _line(left, bottom, 388, bottom, INK, 1.2));
      return null;
    }
    function _star(x, y, r, part) {
      let pts, wide, cut, out_, i, p, q, k;
      pts = comp(range(10), function (k, out) { out.push([add(x, mul(((mod(k, 2) === 0) ? r : mul(0.42, r)), math.sin(div(mul(math.pi, k), 5.0)))), sub(y, mul(((mod(k, 2) === 0) ? r : mul(0.42, r)), math.cos(div(mul(math.pi, k), 5.0))))]); });
      if ((num(part) < num(1))) {
        wide = mul(r, math.sin(div(mul(2, math.pi), 5.0)));
        cut = add(sub(x, wide), mul(mul(2, wide), part));
        out_ = [];
        for (const it640 of iter(range(10)).slice()) {
          i = it640;
          [p, q] = iter([at(pts, i), at(pts, mod(add(i, 1), 10))]);
          if ((num(at(p, 0)) <= num(cut))) {
            call(out_, "append", p);
          }
          if ((num(mul(sub(at(p, 0), cut), sub(at(q, 0), cut))) < num(0))) {
            k = div(sub(cut, at(p, 0)), sub(at(q, 0), at(p, 0)));
            call(out_, "append", [cut, add(at(p, 1), mul(k, sub(at(q, 1), at(p, 1))))]);
          }
        }
        pts = out_;
      }
      return mod("<polygon points=\"%s\" fill=\"#f5a623\"/>", call(" ", "join", comp(pts, function (p, out) { out.push(mod("%.2f,%.2f", [at(p, 0), at(p, 1)])); })));
    }
    function _icons(chart, parts) {
      let star, top, row, each, n, step_, left, most, gap, r, i, v, y, full, k, at_, rest;
      star = truthy(call(chart, "get", "star"));
      top = add(_head(chart, parts), 14.0);
      [row, each] = iter([at(at(chart, "rows"), 0), at(chart, "each")]);
      n = iter(row).length;
      step_ = pick([40.0, div(sub(362.0, top), n)], null, -1, undefined);
      left = pick([150.0, add(24.0, mul(6.6, pick(comp(at(chart, "cats"), function (c, out) { out.push(iter(_short(c, 18)).length); }), null, 1, undefined)))], null, -1, undefined);
      most = math.ceil(sub(div(pick(row, null, 1, undefined), each), 1e-09));
      gap = pick([26.0, div(sub(sub(388.0, left), 10.0), most)], null, -1, undefined);
      r = mul(pick([gap, step_], null, -1, undefined), 0.4);
      for (const it661 of iter(iter(row).map((v, i) => [i, v])).slice()) {
        [i, v] = iter(it661);
        y = add(top, mul(step_, add(i, 0.5)));
        call(parts, "append", _line(12, add(top, mul(step_, i)), 388, add(top, mul(step_, i)), GRID, 1.0));
        call(parts, "append", _t(16, add(y, 4), 12, _short(at(at(chart, "cats"), i), 18), "start"));
        full = Math.trunc(pyfloat(math.floor(add(div(v, each), 1e-09))));
        for (const it666 of iter(range(full)).slice()) {
          k = it666;
          at_ = add(add(left, 10), mul(gap, add(k, 0.5)));
          call(parts, "append", (truthy(star) ? _star(at_, y, mul(r, 1.2), 1.0) : _sector(at_, y, r, 0.0, mul(2, math.pi), at(COLORS, 0))));
        }
        rest = sub(div(v, each), full);
        if ((num(rest) > num(1e-06))) {
          at_ = add(add(left, 10), mul(gap, add(full, 0.5)));
          call(parts, "append", (truthy(star) ? _star(at_, y, mul(r, 1.2), rest) : _sector(at_, y, r, div(math.pi, 2), add(div(math.pi, 2), mul(mul(2, math.pi), rest)), at(COLORS, 0))));
        }
      }
      call(parts, "append", _line(12, add(top, mul(step_, n)), 388, add(top, mul(step_, n)), GRID, 1.0));
      call(parts, "append", _line(left, top, left, add(top, mul(step_, n)), GRID, 1.0));
      y = add(add(top, mul(step_, n)), 20.0);
      call(parts, "append", (truthy(star) ? _star(24.0, sub(y, 4), mul(r, 1.2), 1.0) : _sector(24, sub(y, 4), r, 0.0, mul(2, math.pi), at(COLORS, 0))));
      call(parts, "append", _t(add(add(24, r), 6), y, 12, add(add("= ", _vn(each)), (truthy(at(chart, "unit")) ? add(" ", at(chart, "unit")) : "")), "start"));
      return null;
    }
    function svg(chart) {
      let figure_diagram, second, high, parts;
      if ((at(chart, "form") === "table")) {
        return _table_svg(chart);
      }
      if ((at(chart, "form") === "tables")) {
        return _tables_svg(chart);
      }
      if ((at(chart, "form") === "signs")) {
        return _signs_svg(chart);
      }
      if ((at(chart, "form") === "diagram")) {
        figure_diagram = D;
        return call(figure_diagram, "svg", chart);
      }
      second = call(chart, "get", "second");
      high = (truthy(second) ? 800 : 400);
      parts = [mod("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 400 %d\" width=\"400\" height=\"%d\" role=\"img\">", [high, high]), mod("<rect width=\"400\" height=\"%d\" fill=\"#ffffff\"/>", high)];
      _body(chart, parts);
      if (truthy(second)) {
        call(parts, "append", "<g transform=\"translate(0,400)\">");
        _body(second, parts);
        call(parts, "append", "</g>");
      }
      return add(call("", "join", parts), "</svg>");
    }
    function _body(chart, parts) {
      if ((at(chart, "form") === "pie")) {
        _pie(chart, parts);
      } else {
        if ((at(chart, "form") === "icon")) {
          _icons(chart, parts);
        } else {
          if ((at(chart, "form") === "rows")) {
            _lying(chart, parts);
          } else {
            _plot(chart, parts);
          }
        }
      }
      return null;
    }
    function wants_table(text) {
      let t;
      t = call(str(or(text, () => "")), "lower");
      if (!truthy(re.search("[\u00e0-\u01b0\u1ea0-\u1ef9]", t))) {
        t = re.sub("bang\\s+bien\\s+thien", "b\u1ea3ng bi\u1ebfn thi\u00ean", re.sub("bang\\s+xet\\s+dau", "b\u1ea3ng x\u00e9t d\u1ea5u", re.sub("do\\s+thi", "\u0111\u1ed3 th\u1ecb", re.sub("\\bve\\b", "v\u1ebd", t))));
      }
      if (truthy(and(wants_signs(t), () => and(re.search("[\\dx)]\\s*[-+*/^\u00b2\u00b3(]|\\d\\s*x", t), () => !truthy(re.search("ph\u01b0\u01a1ng\\s*tr\u00ecnh|v\u1ebd|\u0111\u1ed3\\s*th\u1ecb", t)))))) {
        return true;
      }
      return (truthy(re.search("b\u1ea3ng\\s+(?:bi\u1ebfn\\s*thi\u00ean|x\u00e9t\\s*d\u1ea5u)|\\bbbt\\b", t)) && !truthy(re.search("v\u1ebd[^.;]{0,30}\u0111\u1ed3\\s*th\u1ecb|\u0111\u1ed3\\s*th\u1ecb[^.;]{0,20}v\u00e0\\s+b\u1ea3ng", t)));
    }
    function wants_signs(text) {
      let t;
      t = call(str(or(text, () => "")), "lower");
      if (truthy(re.search("f\\s*'\\s*\\(\\s*x\\s*\\)\\s*=[^.;]*x[\\s\\S]*x[\u00e9e]t\\s*d[\u1ea5a]u\\s*(?:c\u1ee7a\\s*|cua\\s*)?(?:f\\s*'|\u0111\u1ea1o\\s*h\u00e0m|dao\\s*ham)|x[\u00e9e]t\\s*d[\u1ea5a]u\\s*(?:c\u1ee7a\\s*|cua\\s*)?f\\s*'\\s*\\(\\s*x\\s*\\)\\s*=[^.;]*x", t))) {
        return true;
      }
      return (truthy(re.search("x[\u00e9e]t\\s*d[\u1ea5a]u", t)) && !truthy(re.search("bi[\u1ebfe]n\\s*thi[\u00eae]n|\u0111\u1ea1o\\s*h\u00e0m|dao\\s*ham|y\\s*'|f\\s*'", t)));
    }
    function _say(node, inside = false) {
      let k, a, b, out_;
      k = at(node, 0);
      if ((k === "n")) {
        return ((num(Math.abs(num(sub(mul(at(node, 1), 1000), math.floor(add(mul(at(node, 1), 1000), 0.5)))))) < num(1e-09)) ? call(_fmt(at(node, 1)), "replace", ".", ",") : "");
      }
      if ((k === "x")) {
        return "x";
      }
      if ((k === "neg")) {
        a = _say(at(node, 1), true);
        return (truthy(a) ? add("-", a) : "");
      }
      if (((k === "^") && (at(at(node, 2), 0) === "n") && (has([2.0, 3.0, 4.0, 5.0], at(at(node, 2), 1))))) {
        a = _say(at(node, 1), true);
        a = (((has(["n", "x"], at(at(node, 1), 0))) || !truthy(a) || (slice(a, null, 1) === "(")) ? a : add(add("(", a), ")"));
        return (truthy(a) ? add(a, at("\u2070\u00b9\u00b2\u00b3\u2074\u2075", Math.trunc(pyfloat(at(at(node, 2), 1))))) : "");
      }
      if ((!has(["+", "-", "*", "/"], k))) {
        return "";
      }
      [a, b] = iter([_say(at(node, 1), (has(["*", "/"], k))), _say(at(node, 2), (k !== "+"))]);
      if ((!truthy(a) || !truthy(b))) {
        return "";
      }
      if ((k === "*")) {
        return ((((at(at(node, 1), 0) === "n") || ((at(at(node, 1), 0) === "neg") && (at(at(at(node, 1), 1), 0) === "n"))) && (at(at(node, 2), 0) !== "n")) ? add(a, b) : add(add(a, "\u00b7"), b));
      }
      if ((k === "/")) {
        return add(add(a, "/"), b);
      }
      out_ = add(add(add(add(a, " "), k), " "), b);
      return (truthy(inside) ? add(add("(", out_), ")") : out_);
    }
    function _factors(node, sign, out_) {
      let figure_more, v;
      figure_more = M;
      if ((at(node, 0) === "neg")) {
        return _factors(at(node, 1), (-num(sign)), out_);
      }
      if ((has(["*", "/"], at(node, 0)))) {
        sign = _factors(at(node, 1), sign, out_);
        return _factors(at(node, 2), sign, out_);
      }
      if (!truthy(call(figure_more, "uses", node, ["x"]))) {
        v = call(figure_more, "value", node, 0.0);
        return (((v !== null) && (num(v) < num(0))) ? (-num(sign)) : sign);
      }
      if (iter(comp(out_, function (f, out) { out.push((!eq(node, f))); })).every(truthy)) {
        call(out_, "append", node);
      }
      return sign;
    }
    function signs(text) {
      let figure_more, prime, name, ask, funcs, _v, _c, _r, _p, _low, skipped, t, f, parts, stops, p, r, mids, rows, last, marks, s, v, got, label, chart;
      figure_more = M;
      prime = re.search("f\\s*'\\s*\\(\\s*x\\s*\\)\\s*=", str(or(text, () => "")));
      name = re.search("\\b([fghPQAB])\\s*\\(\\s*x\\s*\\)\\s*=", str(or(text, () => "")));
      ask = re.search("b[\u1ea5a]t\\s*ph[\u01b0\u01a1u]+ng\\s*tr[\u00eci]nh\\s*:?\\s*([^=<>\\u2264\\u2265]+?)\\s*(?:<=|>=|<|>|\\u2264|\\u2265)\\s*0", str(or(text, () => "")), "i");
      if (truthy(ask)) {
        text = add("B\u1ea3ng x\u00e9t d\u1ea5u f(x) = ", call(ask, "group", 1));
      }
      [funcs, _v, _c, _r, _p, _low, skipped] = iter(call(figure_more, "_read_graph", text));
      if (!truthy(funcs)) {
        t = call(call(figure_more, "latex", text), "replace", "$", " ");
        t = re.sub("^[\\s\\S]*?x[\u00e9e]t\\s*d[\u1ea5a]u", " ", t, "i");
        t = re.sub("^[^:]*:|\\b[A-Za-z]\\s*(?:\\(\\s*x\\s*\\))?\\s*=", " ", t);
        t = re.sub("^(?:\\s*(?:c\u1ee7a|cua|cho|bi\u1ec3u th\u1ee9c|bieu thuc|tam th\u1ee9c|tam thuc|nh\u1ecb th\u1ee9c|nhi thuc|\u0111a th\u1ee9c|da thuc|h\u00e0m s\u1ed1|ham so|b\u1eadc hai|b\u1eadc nh\u1ea5t|sau))+", " ", t, "i");
        [funcs, _v, _c, _r, _p, _low, skipped] = iter(call(figure_more, "_read_graph", add("y = ", call(t, "strip", " .:;"))));
      }
      if (truthy(or((iter(funcs).length !== 1), () => or(skipped, () => !truthy(call(figure_more, "uses", at(funcs, 0), ["x"])))))) {
        return null;
      }
      [f, parts] = iter([at(funcs, 0), []]);
      if (truthy(call(figure_more, "uses", f, ["sin", "cos", "tan", "cot", "ln", "log", "sqrt", "cbrt", "abs"]))) {
        return null;
      }
      _factors(f, 1, parts);
      stops = [];
      for (const it798 of iter(parts).slice()) {
        p = it798;
        for (const it799 of iter(call(figure_more, "_roots", ((p) => function (x) { return call(figure_more, "value", p, x); })(p), (-60.0), 60.0, 4000)).slice()) {
          r = it799;
          if (iter(comp(stops, function (s, out) { out.push((num(Math.abs(num(sub(r, s)))) > num(0.0001))); })).every(truthy)) {
            call(stops, "append", r);
          }
        }
      }
      stops = sorted(stops, null);
      if (((num(iter(stops).length) > num(6)) || (num(iter(parts).length) > num(5)))) {
        return null;
      }
      mids = (truthy(stops) ? add(add([sub(at(stops, 0), 1.0)], comp(range(sub(iter(stops).length, 1)), function (i, out) { out.push(div(add(at(stops, i), at(stops, add(i, 1))), 2.0)); })), [add(at(stops, (-1)), 1.0)]) : [0.0]);
      rows = [];
      for (const it807 of iter(add(((num(iter(parts).length) > num(1)) ? parts : []), [f])).slice()) {
        p = it807;
        last = ((eq(iter(rows).length, iter(parts).length)) || (iter(parts).length === 1));
        marks = [];
        for (const it810 of iter(stops).slice()) {
          s = it810;
          v = call(figure_more, "value", p, s);
          call(marks, "append", (((v === null) || (num(Math.abs(num(v))) > num(10000000.0))) ? "pole" : ((num(Math.abs(num(v))) < num(1e-06)) ? "0" : "")));
        }
        got = comp(mids, function (m, out) { out.push(call(figure_more, "value", p, m)); });
        if (iter(comp(got, function (v, out) { out.push(((v === null) || (v === 0))); })).some(truthy)) {
          return null;
        }
        label = (truthy(last) ? (truthy(prime) ? "f'(x)" : (truthy(name) ? add(call(name, "group", 1), "(x)") : "f(x)")) : _say(p));
        call(rows, "append", new Map([["name", or(label, () => "?")], ["signs", comp(got, function (v, out) { out.push(((num(v) > num(0)) ? 1 : (-1))); })], ["marks", marks]]));
      }
      if (iter(comp(rows, function (r, out) { out.push((at(r, "name") === "?")); })).some(truthy)) {
        rows = slice(rows, (-1), null);
      }
      chart = new Map([["form", "signs"], ["title", ""], ["unit", ""], ["cats", []], ["names", []], ["rows", []], ["edges", []], ["each", 0], ["stops", comp(stops, function (s, out) { out.push(_nice(s)); })], ["lines", rows]]);
      return new Map([["points", new Map([])], ["segments", []], ["polygons", []], ["circles", []], ["right_angles", []], ["labels", []], ["arcs", []], ["curves", []], ["axes", null], ["parallel", []], ["equal", []], ["exact", true], ["solid", true], ["chart", chart]]);
    }
    function _signs_svg(chart) {
      let stops, lines, n, x0, gap, w, h, out_, i, x, a, b, step_, s, k, r, y, m;
      [stops, lines] = iter([at(chart, "stops"), at(chart, "lines")]);
      n = add(iter(stops).length, 1);
      x0 = add(24.0, pick([46.0, mul(8.0, pick(comp(lines, function (r, out) { out.push(iter(at(r, "name")).length); }), null, 1, undefined))], null, 1, undefined));
      gap = pick([70.0, pick([110.0, div(440.0, n)], null, -1, undefined)], null, 1, undefined);
      [w, h] = iter([add(add(x0, mul(gap, n)), 48.0), add(16.0, mul(34.0, add(iter(lines).length, 1)))]);
      out_ = [mod("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 %s %s\" width=\"%s\" height=\"%s\" role=\"img\">", [_fmt(w), _fmt(h), _fmt(w), _fmt(h)]), mod("<rect width=\"%s\" height=\"%s\" fill=\"#ffffff\"/>", [_fmt(w), _fmt(h)])];
      for (const it834 of iter(range(add(iter(lines).length, 2))).slice()) {
        i = it834;
        call(out_, "append", _line(8, add(8, mul(34.0, i)), sub(w, 8), add(8, mul(34.0, i)), INK, 1.2));
      }
      for (const it836 of iter([8.0, x0, sub(w, 8.0)]).slice()) {
        x = it836;
        call(out_, "append", _line(x, 8, x, sub(h, 8), INK, 1.2));
      }
      [a, b] = iter([add(x0, 20.0), sub(w, 28.0)]);
      step_ = div(sub(b, a), n);
      call(out_, "append", _t(div(add(8, x0), 2.0), 30, 15, "x"));
      call(out_, "append", _t(a, 30, 14, "-\u221e"));
      call(out_, "append", _t(b, 30, 14, "+\u221e"));
      for (const it843 of iter(iter(stops).map((v, i) => [i, v])).slice()) {
        [i, s] = iter(it843);
        call(out_, "append", _t(add(a, mul(step_, add(i, 1))), 30, 14, s));
      }
      for (const it845 of iter(iter(lines).map((v, i) => [i, v])).slice()) {
        [k, r] = iter(it845);
        y = add(8, mul(34.0, add(k, 1)));
        call(out_, "append", _t(div(add(8, x0), 2.0), add(y, 22), 14, at(r, "name")));
        for (const it848 of iter(iter(at(r, "signs")).map((v, i) => [i, v])).slice()) {
          [i, s] = iter(it848);
          call(out_, "append", _t(add(a, mul(step_, add(i, 0.5))), add(y, 22), 16, ((num(s) > num(0)) ? "+" : "\u2212")));
        }
        for (const it850 of iter(iter(at(r, "marks")).map((v, i) => [i, v])).slice()) {
          [i, m] = iter(it850);
          x = add(a, mul(step_, add(i, 1)));
          if ((m === "0")) {
            call(out_, "append", _t(x, add(y, 22), 14, "0"));
          } else {
            if ((m === "pole")) {
              call(out_, "append", _line(sub(x, 2), y, sub(x, 2), add(y, 34), INK, 1.2));
              call(out_, "append", _line(add(x, 2), y, add(x, 2), add(y, 34), INK, 1.2));
            } else {
              call(out_, "append", _line(x, y, x, add(y, 34), GRID, 1.2));
            }
          }
        }
      }
      return add(call("", "join", out_), "</svg>");
    }
    function _nice(v) {
      let sign, a, root, w, q, p, top, k, power;
      if ((num(Math.abs(num(v))) < num(1e-07))) {
        return "0";
      }
      [sign, a] = iter([((num(v) < num(0)) ? "-" : ""), Math.abs(num(v))]);
      for (const it867 of iter([1, 2, 3, 5, 6, 7, 10, 11, 13, 14, 15]).slice()) {
        root = it867;
        w = div(a, math.sqrt(root));
        for (const it869 of iter(range(1, ((root === 1) ? 28 : 10))).slice()) {
          q = it869;
          p = math.floor(add(mul(w, q), 0.5));
          if (((num(p) > num(0)) && (num(Math.abs(num(sub(mul(w, q), p)))) < num(mul(2e-05, q))))) {
            top = ((root === 1) ? str(Math.trunc(pyfloat(p))) : add(add(((p === 1) ? "" : str(Math.trunc(pyfloat(p)))), "\u221a"), str(root)));
            return add(add(sign, top), ((num(q) > num(1)) ? add("/", str(q)) : ""));
          }
        }
      }
      for (const it874 of iter([1, 2, 3, (-1), (-2), (-3)]).slice()) {
        k = it874;
        w = div(a, math.exp(k));
        p = math.floor(add(w, 0.5));
        if (((num(0) < num(p) && num(p) < num(13)) && (num(Math.abs(num(sub(w, p)))) < num(2e-05)))) {
          [top, power] = iter([str(Math.trunc(pyfloat(p))), add("e", ((Math.abs(num(k)) === 1) ? "" : ((Math.abs(num(k)) === 2) ? "\u00b2" : "\u00b3")))]);
          return add(sign, ((num(k) > num(0)) ? add(((num(p) > num(1)) ? top : ""), power) : add(add(top, "/"), power)));
        }
      }
      return add("\u2248 ", call(mod("%.2f", v), "replace", ".", ","));
    }
    function _root_table(f) {
      let figure_more, spans, start, before, i, x, ok, cols, signs, k, lo, hi, a, b, inner, ends, turns, first, last, r;
      figure_more = M;
      function d(x) {
        let a, b;
        [a, b] = iter([call(figure_more, "value", f, add(x, 1e-05)), call(figure_more, "value", f, sub(x, 1e-05))]);
        return (((a === null) || (b === null)) ? null : div(sub(a, b), 2e-05));
      }
      function edge(good, bad) {
        let _, m;
        for (const it892 of iter(range(60)).slice()) {
          _ = it892;
          m = div(add(good, bad), 2.0);
          if ((call(figure_more, "value", f, m) === null)) {
            bad = m;
          } else {
            good = m;
          }
        }
        return call(figure_more, "_snap", div(math.floor(add(mul(good, 1000000.0), 0.5)), 1000000.0));
      }
      [spans, start, before] = iter([[], null, null]);
      for (const it900 of iter(range(1601)).slice()) {
        i = it900;
        x = add(add((-40.0), mul(i, 0.05)), ((mod(i, 20) === 0) ? 0.0 : 1e-09));
        ok = (call(figure_more, "value", f, x) !== null);
        if (truthy(and(ok, () => (start === null)))) {
          start = ((i === 0) ? (-1000000000.0) : edge(x, before));
        }
        if ((!truthy(ok) && (start !== null))) {
          call(spans, "append", [start, edge(before, x)]);
          start = null;
        }
        before = x;
      }
      if ((start !== null)) {
        call(spans, "append", [start, 1000000000.0]);
      }
      if ((!truthy(spans) || (num(iter(spans).length) > num(2)) || iter(comp(spans, function ([a, b], out) { out.push((num(sub(b, a)) < num(0.2))); })).some(truthy))) {
        return null;
      }
      function close(x, side) {
        let y, z;
        y = call(figure_more, "value", f, x);
        if ((y === null)) {
          [y, z] = iter([call(figure_more, "value", f, add(x, mul(side, 1e-07))), call(figure_more, "value", f, add(x, mul(side, 1e-12)))]);
          if (((y === null) || (num(Math.abs(num(y))) > num(100.0)) || ((z !== null) && (num(Math.abs(num(sub(z, y)))) > num(1.0))))) {
            return ((y === null) ? null : ((num(y) > num(0)) ? "+\u221e" : "-\u221e"));
          }
        }
        return _nice(call(figure_more, "_snap", y));
      }
      function far(side) {
        let a, b;
        [a, b] = iter([call(figure_more, "value", f, mul(side, 1000.0)), call(figure_more, "value", f, mul(side, 10000000.0))]);
        if (((a === null) || (b === null))) {
          return null;
        }
        if (((num(Math.abs(num(sub(b, a)))) > num(1.0)) && (num(Math.abs(num(b))) > num(Math.abs(num(a)))) && (num(Math.abs(num(sub(or(call(figure_more, "value", f, mul(side, 100000000000000.0)), () => 0.0), b)))) > num(1.0)))) {
          return ((num(b) > num(0)) ? "+\u221e" : "-\u221e");
        }
        if (((num(Math.abs(num(b))) > num(100.0)) && (num(Math.abs(num(b))) > num(mul(2, Math.abs(num(a))))))) {
          return ((num(b) > num(0)) ? "+\u221e" : "-\u221e");
        }
        return _nice(div(math.floor(add(mul(b, 1000.0), 0.5)), 1000.0));
      }
      [cols, signs] = iter([[], []]);
      for (const it932 of iter(range(iter(spans).length)).slice()) {
        k = it932;
        [lo, hi] = iter(at(spans, k));
        [a, b] = iter([pick([lo, (-40.0)], null, 1, undefined), pick([hi, 40.0], null, -1, undefined)]);
        inner = comp(comp(call(figure_more, "_roots", d, add(a, 0.001), sub(b, 0.001), 3000), function (r, out) { out.push(call(figure_more, "_snap", r)); }), function (r, out) { if (!(num(add(a, 0.002)) < num(r) && num(r) < num(sub(b, 0.002)))) return; out.push(r); });
        if ((num(iter(inner).length) > num(3))) {
          return null;
        }
        ends = add(add([a], inner), [b]);
        turns = comp(range(sub(iter(ends).length, 1)), function (i, out) { out.push(d(div(add(at(ends, i), at(ends, add(i, 1))), 2.0))); });
        if (iter(comp(turns, function (t, out) { out.push(((t === null) || (num(Math.abs(num(t))) < num(1e-09)))); })).some(truthy)) {
          return null;
        }
        first = ((num(lo) < num((-100000000.0))) ? far((-1.0)) : close(lo, 1.0));
        last = ((num(hi) > num(100000000.0)) ? far(1.0) : close(hi, (-1.0)));
        if (((first === null) || (last === null))) {
          return null;
        }
        if (truthy(k)) {
          call(signs, "append", 0);
        }
        call(cols, "append", new Map([["x", ((num(lo) > num((-100000000.0))) ? _nice(lo) : "-\u221e")], ["kind", (truthy(k) ? "edge" : "end")], ["left", ""], ["right", first]]));
        for (const it949 of iter(inner).slice()) {
          r = it949;
          call(cols, "append", new Map([["x", _nice(r)], ["kind", "zero"], ["left", _nice(call(figure_more, "_snap", call(figure_more, "value", f, r)))], ["right", ""]]));
        }
        call(cols, "append", new Map([["x", ((num(hi) < num(100000000.0)) ? _nice(hi) : "+\u221e")], ["kind", ((num(add(k, 1)) < num(iter(spans).length)) ? "edge" : "end")], ["left", last], ["right", ""]]));
        if (Array.isArray(signs)) signs.push(...iter(comp(turns, function (t, out) { out.push(((num(t) > num(0)) ? 1 : (-1))); })));
        else signs = add(signs, comp(turns, function (t, out) { out.push(((num(t) > num(0)) ? 1 : (-1))); }));
      }
      return [cols, signs];
    }
    function _table_scene(cols, signs) {
      let chart;
      chart = new Map([["form", "table"], ["title", ""], ["unit", ""], ["cats", []], ["names", []], ["rows", []], ["edges", []], ["each", 0], ["cols", cols], ["signs", signs], ["name", "y"], ["prime", "y'"]]);
      return new Map([["points", new Map([])], ["segments", []], ["polygons", []], ["circles", []], ["right_angles", []], ["labels", []], ["arcs", []], ["curves", []], ["axes", null], ["parallel", []], ["equal", []], ["exact", true], ["solid", true], ["chart", chart]]);
    }
    function _pi_nice(v) {
      let k, n, top, low, q;
      k = mul(div(v, math.pi), 12.0);
      n = math.floor(add(k, 0.5));
      if (((num(Math.abs(num(sub(k, n)))) > num(0.0001)) || (n === 0))) {
        return _nice(v);
      }
      [top, low] = iter([Math.abs(num(n)), 12]);
      for (const it969 of iter([2, 2, 3]).slice()) {
        q = it969;
        if (((mod(top, q) === 0) && (mod(low, q) === 0))) {
          [top, low] = iter([Math.floor(div(top, q)), Math.floor(div(low, q))]);
        }
      }
      return add(add(add(((num(n) < num(0)) ? "-" : ""), ((top === 1) ? "" : str(Math.trunc(pyfloat(top))))), "\u03c0"), ((low === 1) ? "" : add("/", str(Math.trunc(pyfloat(low))))));
    }
    function table(text) {
      let figure_more, scene, chart, raw, f, v, bends, said;
      figure_more = M;
      scene = _table_of(text);
      if ((scene === null)) {
        return null;
      }
      [chart, raw] = iter([at(scene, "chart"), str(or(text, () => ""))]);
      if (truthy(re.search("f\\s*\\(\\s*x\\s*\\)", raw))) {
        { const tmp983 = iter(["f(x)", "f'(x)"]);
          put(chart, "name", tmp983[0]);
          put(chart, "prime", tmp983[1]);
        }
      }
      f = at(at(call(figure_more, "_read_graph", text), 0), 0);
      v = comp(range(5), function (k, out) { out.push(call(figure_more, "value", f, pyfloat(k))); });
      if (((iter(at(chart, "cols")).length !== 3) || (at(at(at(chart, "cols"), 1), "kind") !== "zero") || iter(comp(v, function (k, out) { out.push((k === null)); })).some(truthy))) {
        return scene;
      }
      bends = comp(range(3), function (k, out) { out.push(add(sub(at(v, add(k, 2)), mul(2, at(v, add(k, 1)))), at(v, k))); });
      if (((num(Math.abs(num(at(bends, 0)))) < num(1e-09)) || (num(Math.abs(num(sub(at(bends, 1), at(bends, 0))))) > num(1e-07)) || (num(Math.abs(num(sub(at(bends, 2), at(bends, 0))))) > num(1e-07)))) {
        return scene;
      }
      if (!truthy(re.search("\u0111\u1ea1o\\s*h\u00e0m|dao\\s*ham|[yf]\\s*'|kh\u1ea3o\\s*s\u00e1t|khao\\s*sat|l\u1edbp\\s*1[12]|lop\\s*1[12]", raw, "i"))) {
        said = _say(f);
        put(chart, "prime", "");
        put(chart, "name", (truthy(and(said, () => and((num(iter(said).length) <= num(18)), () => (at(chart, "name") === "y")))) ? add("y = ", said) : at(chart, "name")));
      }
      return scene;
    }
    function _table_of(text) {
      let figure_more, funcs, verts, conics, _region, _points, _low, skipped, f, wave, rooted, span, lo_x, hi_x, show, poles, stops, k, r, a, b, v, ends, signs, i, lo, hi, first, last, cols, x, kind, y;
      figure_more = M;
      [funcs, verts, conics, _region, _points, _low, skipped] = iter(call(figure_more, "_read_graph", text));
      if (truthy(or((iter(funcs).length !== 1), () => or(conics, () => skipped)))) {
        return null;
      }
      if (truthy(re.search("f\\s*'\\s*\\(\\s*x\\s*\\)\\s*=[^.;]*x", str(or(text, () => ""))))) {
        return null;
      }
      f = at(funcs, 0);
      wave = call(figure_more, "uses", f, ["sin", "cos", "tan", "cot"]);
      if (truthy(or(call(figure_more, "uses", f, ["cbrt"]), () => and(wave, () => !truthy(call(figure_more, "_domain", text)))))) {
        return null;
      }
      if (truthy(call(figure_more, "uses", f, ["sqrt", "ln", "log"]))) {
        rooted = (truthy(call(figure_more, "_domain", text)) ? null : _root_table(f));
        return (truthy(rooted) ? _table_scene(at(rooted, 0), at(rooted, 1)) : null);
      }
      span = call(figure_more, "_domain", text);
      [lo_x, hi_x] = iter((truthy(span) ? [at(span, 0), at(span, 1)] : [(-1000000000.0), 1000000000.0]));
      if (truthy(and(span, () => (((num(lo_x) > num((-100000000.0))) && (num(Math.abs(num(lo_x))) > num(40))) || ((num(hi_x) < num(100000000.0)) && (num(Math.abs(num(hi_x))) > num(40))))))) {
        return null;
      }
      function d(x) {
        let a, b;
        [a, b] = iter([call(figure_more, "value", f, add(x, 0.0001)), call(figure_more, "value", f, sub(x, 0.0001))]);
        return (((a === null) || (b === null)) ? null : div(sub(a, b), 0.0002));
      }
      show = (truthy(wave) ? _pi_nice : _nice);
      poles = call(figure_more, "_poles", f, (-40.0), 40.0);
      stops = comp(poles, function (p, out) { out.push([p, "pole"]); });
      for (const it1024 of iter(call(figure_more, "_find", f, ["abs"], [])).slice()) {
        k = it1024;
        for (const it1025 of iter(call(figure_more, "_roots", ((k) => function (x) { return call(figure_more, "value", at(k, 1), x); })(k), (-40.0), 40.0, 4000)).slice()) {
          r = it1025;
          [a, b] = iter([d(sub(r, 0.001)), d(add(r, 0.001))]);
          if (((a !== null) && (b !== null) && (num(Math.abs(num(sub(a, b)))) > num(0.01)) && iter(comp(stops, function (s, out) { out.push((num(Math.abs(num(sub(r, at(s, 0))))) > num(0.01))); })).every(truthy))) {
            call(stops, "append", [call(figure_more, "_snap", r), "corner"]);
          }
        }
      }
      for (const it1029 of iter(call(figure_more, "_roots", d, (-40.0), 40.0, 4000)).slice()) {
        r = it1029;
        if ((iter(comp(stops, function (p, out) { if (!(at(p, 1) !== "zero")) return; out.push((num(Math.abs(num(sub(r, at(p, 0))))) > num(0.01))); })).every(truthy) && (num(pick([Math.abs(num(or(d(sub(r, 0.5)), () => 0.0))), Math.abs(num(or(d(add(r, 0.5)), () => 0.0)))], null, 1, undefined)) > num(1e-07)))) {
          call(stops, "append", [call(figure_more, "_snap", r), "zero"]);
        }
      }
      for (const it1032 of iter(call(figure_more, "_extrema", d, (-40.0), 40.0, 4000)).slice()) {
        [r, v] = iter(it1032);
        if (((num(Math.abs(num(v))) < num(1e-05)) && (num(pick([Math.abs(num(or(d(sub(r, 0.5)), () => 0.0))), Math.abs(num(or(d(add(r, 0.5)), () => 0.0)))], null, 1, undefined)) > num(1e-07)) && iter(comp(stops, function (s, out) { out.push((num(Math.abs(num(sub(r, at(s, 0))))) > num(0.01))); })).every(truthy))) {
          call(stops, "append", [call(figure_more, "_snap", div(math.floor(add(mul(r, 10000.0), 0.5)), 10000.0)), "zero"]);
        }
      }
      stops = comp(stops, function (s, out) { if (!(num(add(lo_x, 1e-06)) < num(at(s, 0)) && num(at(s, 0)) < num(sub(hi_x, 1e-06)))) return; out.push(s); });
      (stops).sort((a, b) => cmp((function (s) { return at(s, 0); })(a), (function (s) { return at(s, 0); })(b)));
      if ((num(iter(stops).length) > num(5))) {
        return null;
      }
      ends = add(add([((num(lo_x) > num((-100000000.0))) ? lo_x : (-100000.0))], comp(stops, function (s, out) { out.push(at(s, 0)); })), [((num(hi_x) < num(100000000.0)) ? hi_x : 100000.0)]);
      signs = [];
      for (const it1041 of iter(range(sub(iter(ends).length, 1))).slice()) {
        i = it1041;
        [lo, hi] = iter([pick([at(ends, i), ((eq(at(ends, i), (-100000.0))) ? sub(at(ends, add(i, 1)), 4) : at(ends, i))], null, 1, undefined), pick([at(ends, add(i, 1)), ((at(ends, add(i, 1)) === 100000.0) ? add(at(ends, i), 4) : at(ends, add(i, 1)))], null, -1, undefined)]);
        if (((eq(at(ends, i), (-100000.0))) && (at(ends, add(i, 1)) === 100000.0))) {
          [lo, hi] = iter([(-1.0), 2.0]);
        }
        v = d(div(add(lo, hi), 2.0));
        if ((v === null)) {
          return null;
        }
        call(signs, "append", ((num(v) > num(1e-07)) ? 1 : ((num(v) < num((-1e-07))) ? (-1) : 0)));
      }
      if ((has(signs, 0))) {
        return null;
      }
      function limit(side) {
        let edge, y, a, b;
        edge = ((num(side) < num(0)) ? lo_x : hi_x);
        if ((num(Math.abs(num(edge))) < num(100000000.0))) {
          y = call(figure_more, "value", f, edge);
          if (((y !== null) && (num(Math.abs(num(y))) < num(10000000.0)) && iter(comp(poles, function (p, out) { out.push((num(Math.abs(num(sub(edge, p)))) > num(1e-06))); })).every(truthy))) {
            return _nice(call(figure_more, "_snap", y));
          }
          y = call(figure_more, "value", f, sub(edge, mul(side, 1e-06)));
          return ((y === null) ? null : ((num(y) > num(0)) ? "+\u221e" : "-\u221e"));
        }
        [a, b] = iter([call(figure_more, "value", f, mul(side, 10000.0)), call(figure_more, "value", f, mul(side, 1000000.0))]);
        if (((a === null) || (b === null))) {
          [a, b] = iter([call(figure_more, "value", f, mul(side, 100.0)), call(figure_more, "value", f, mul(side, 200.0))]);
        }
        if (((a === null) || (b === null))) {
          return null;
        }
        if (((num(Math.abs(num(b))) > num(1000.0)) && (num(Math.abs(num(b))) > num(mul(2, Math.abs(num(a))))))) {
          return ((num(b) > num(0)) ? "+\u221e" : "-\u221e");
        }
        return _nice(div(math.floor(add(mul(b, 10000.0), 0.5)), 10000.0));
      }
      [first, last] = iter([limit((-1.0)), limit(1.0)]);
      if (((first === null) || (last === null))) {
        return null;
      }
      cols = [new Map([["x", ((num(lo_x) > num((-100000000.0))) ? show(lo_x) : "-\u221e")], ["kind", "end"], ["left", ""], ["right", first]])];
      for (const it1072 of iter(stops).slice()) {
        [x, kind] = iter(it1072);
        if ((kind === "pole")) {
          [a, b] = iter([call(figure_more, "value", f, sub(x, 1e-05)), call(figure_more, "value", f, add(x, 1e-05))]);
          if (((a === null) || (b === null))) {
            return null;
          }
          call(cols, "append", new Map([["x", show(x)], ["kind", "pole"], ["left", ((num(a) > num(0)) ? "+\u221e" : "-\u221e")], ["right", ((num(b) > num(0)) ? "+\u221e" : "-\u221e")]]));
        } else {
          y = call(figure_more, "value", f, x);
          call(cols, "append", new Map([["x", show(x)], ["kind", kind], ["left", _nice(call(figure_more, "_snap", y))], ["right", ""]]));
        }
      }
      call(cols, "append", new Map([["x", ((num(hi_x) < num(100000000.0)) ? show(hi_x) : "+\u221e")], ["kind", "end"], ["left", last], ["right", ""]]));
      return _table_scene(cols, signs);
    }
    function _split(t) {
      let m;
      m = re.match("^(-?)([^/()\\s]+)/([^/()\\s]+)$", t);
      return (truthy(m) ? [call(m, "group", 1), call(m, "group", 2), call(m, "group", 3)] : []);
    }
    function _long(t) {
      let p;
      p = _split(t);
      return (truthy(p) ? add(iter(at(p, 0)).length, pick([iter(at(p, 1)).length, iter(at(p, 2)).length], null, 1, undefined)) : iter(t).length);
    }
    function _cell(x, y, size, t, anchor = "middle") {
      let p, half, lead, mid, out_;
      p = _split(t);
      if (!truthy(p)) {
        return _t(x, y, size, t, anchor);
      }
      half = add(mul(4.0, pick([iter(at(p, 1)).length, iter(at(p, 2)).length], null, 1, undefined)), 2.0);
      lead = (truthy(at(p, 0)) ? 8.0 : 0.0);
      mid = ((anchor === "middle") ? add(x, div(lead, 2.0)) : ((anchor === "end") ? sub(x, half) : add(add(x, lead), half)));
      out_ = add(add(_t(mid, sub(y, 8.0), size, at(p, 1)), _line(sub(mid, half), sub(y, 4.5), add(mid, half), sub(y, 4.5), INK, 1.1)), _t(mid, add(y, 8.5), size, at(p, 2)));
      return add(out_, (truthy(at(p, 0)) ? _t(sub(sub(mid, half), 5.0), y, size, "\u2212") : ""));
    }
    function _table_box(chart) {
      let cols, prime, name, gap, x0, one, tall, ys;
      [cols, prime, name] = iter([at(chart, "cols"), call(chart, "get", "prime", "y'"), call(chart, "get", "name", "y")]);
      gap = pick([76.0, pick([130.0, div(420.0, sub(iter(cols).length, 1))], null, -1, undefined)], null, 1, undefined);
      x0 = add(8.0, pick([38.0, add(mul(7.4, pick([iter(name).length, iter(prime).length], null, 1, undefined)), 16.0)], null, 1, undefined));
      one = (iter(comp(cols, function (c, out) { out.push(_split(at(c, "x"))); })).some(truthy) ? 46.0 : 34.0);
      tall = (iter(comp(cols, function (c, out) { out.push(or(_split(at(c, "left")), () => _split(at(c, "right")))); })).some(truthy) ? 136.0 : 116.0);
      ys = [8.0, add(8.0, one), add(add(8.0, one), (truthy(prime) ? 34.0 : 0.0))];
      call(ys, "append", add(at(ys, 2), tall));
      return [add(add(x0, mul(gap, sub(iter(cols).length, 1))), 72.0), add(at(ys, 3), 8.0), x0, gap, ys];
    }
    function _tables_svg(chart) {
      let boxes, w, h, out_, left, i;
      boxes = comp(at(chart, "tables"), function (c, out) { out.push(_table_box(c)); });
      [w, h] = iter([sub(iter(comp(boxes, function (b, out) { out.push(add(at(b, 0), 14.0)); })).reduce((s, v) => s + num(v), 0), 14.0), add(pick(comp(boxes, function (b, out) { out.push(at(b, 1)); }), null, 1, undefined), 24.0)]);
      out_ = [mod("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 %s %s\" width=\"%s\" height=\"%s\" role=\"img\">", [_fmt(w), _fmt(h), _fmt(w), _fmt(h)]), mod("<rect width=\"%s\" height=\"%s\" fill=\"#ffffff\"/>", [_fmt(w), _fmt(h)])];
      left = 0.0;
      for (const it1128 of iter(range(iter(boxes).length)).slice()) {
        i = it1128;
        call(out_, "append", _t(add(left, div(at(at(boxes, i), 0), 2.0)), 18, 15, at(at(at(chart, "tables"), i), "title")));
        call(out_, "append", add(add(mod("<g transform=\"translate(%s 24)\">", _fmt(left)), _table_body(at(at(chart, "tables"), i))), "</g>"));
        if (Array.isArray(left)) left.push(...iter(add(at(at(boxes, i), 0), 14.0)));
        else left = add(left, add(at(at(boxes, i), 0), 14.0));
      }
      return add(call("", "join", out_), "</svg>");
    }
    function _table_svg(chart) {
      let box, w, h, top, out_;
      box = _table_box(chart);
      [w, h] = iter([at(box, 0), at(box, 1)]);
      top = (truthy(call(chart, "get", "title")) ? 20.0 : 0.0);
      out_ = [mod("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 %s %s\" width=\"%s\" height=\"%s\" role=\"img\">", [_fmt(w), _fmt(add(h, top)), _fmt(w), _fmt(add(h, top))]), mod("<rect width=\"%s\" height=\"%s\" fill=\"#ffffff\"/>", [_fmt(w), _fmt(add(h, top))])];
      if (truthy(top)) {
        call(out_, "append", _t(div(w, 2.0), 18, 15, at(chart, "title")));
        call(out_, "append", add(add("<g transform=\"translate(0 20)\">", _table_body(chart)), "</g>"));
      } else {
        call(out_, "append", _table_body(chart));
      }
      return add(call("", "join", out_), "</svg>");
    }
    function _table_body(chart) {
      let cols, signs, prime, name, w, _h, x0, gap, ys, out_, i, x, yx, yd, at_, frac, high, low, flat_y, c, flat, s, one, two, a, b, p, q, size, u;
      [cols, signs] = iter([at(chart, "cols"), at(chart, "signs")]);
      [prime, name] = iter([call(chart, "get", "prime", "y'"), call(chart, "get", "name", "y")]);
      [w, _h, x0, gap, ys] = iter(_table_box(chart));
      out_ = [];
      for (const it1154 of iter(range(4)).slice()) {
        i = it1154;
        if (truthy(or((i !== 2), () => prime))) {
          call(out_, "append", _line(8, at(ys, i), sub(w, 8), at(ys, i), INK, 1.2));
        }
      }
      for (const it1157 of iter([8.0, x0, sub(w, 8.0)]).slice()) {
        x = it1157;
        call(out_, "append", _line(x, at(ys, 0), x, at(ys, 3), INK, 1.2));
      }
      [yx, yd] = iter([add(div(add(at(ys, 0), at(ys, 1)), 2.0), 5.0), add(div(add(at(ys, 1), at(ys, 2)), 2.0), 5.0)]);
      call(out_, "append", _t(div(add(8.0, x0), 2.0), yx, 15, "x"));
      if (truthy(prime)) {
        call(out_, "append", _t(div(add(8.0, x0), 2.0), yd, 15, prime));
      }
      call(out_, "append", _t(div(add(8.0, x0), 2.0), add(div(add(at(ys, 2), at(ys, 3)), 2.0), 5.0), 15, name));
      at_ = comp(range(iter(cols).length), function (i, out) { out.push(add(add(x0, 28.0), mul(gap, i))); });
      frac = ((num(sub(at(ys, 3), at(ys, 2))) > num(120.0)) ? 8.0 : 0.0);
      [high, low] = iter([add(add(at(ys, 2), 20.0), frac), sub(sub(at(ys, 3), 10.0), frac)]);
      flat_y = add(div(add(high, low), 2.0), 4.0);
      function reach(t) {
        return (truthy(_split(t)) ? 9.0 : 0.0);
      }
      for (const it1171 of iter(iter(cols).map((v, i) => [i, v])).slice()) {
        [i, c] = iter(it1171);
        x = at(at_, i);
        call(out_, "append", _cell(x, yx, 14, at(c, "x")));
        if ((has(["zero", "corner"], at(c, "kind")))) {
          if (truthy(prime)) {
            call(out_, "append", _t(x, yd, 14, ((at(c, "kind") === "zero") ? "0" : "||")));
          }
          flat = (eq(at(signs, sub(i, 1)), at(signs, i)));
          call(out_, "append", _cell(x, (truthy(flat) ? flat_y : ((num(at(signs, sub(i, 1))) > num(0)) ? high : low)), 14, at(c, "left")));
        } else {
          if ((at(c, "kind") === "pole")) {
            call(out_, "append", _line(sub(x, 2), at(ys, 1), sub(x, 2), at(ys, 3), INK, 1.2));
            call(out_, "append", _line(add(x, 2), at(ys, 1), add(x, 2), at(ys, 3), INK, 1.2));
            call(out_, "append", _cell(sub(x, 7), ((num(at(signs, sub(i, 1))) > num(0)) ? high : low), 14, at(c, "left"), "end"));
            call(out_, "append", _cell(add(x, 7), ((num(at(signs, i)) > num(0)) ? low : high), 14, at(c, "right"), "start"));
          } else {
            if (((i === 0) || ((at(c, "kind") === "edge") && (at(signs, sub(i, 1)) === 0)))) {
              call(out_, "append", _cell(x, ((num(at(signs, i)) > num(0)) ? low : high), 14, at(c, "right")));
            } else {
              call(out_, "append", _cell(x, ((num(at(signs, sub(i, 1))) > num(0)) ? high : low), 14, at(c, "left")));
            }
          }
        }
      }
      for (const it1188 of iter(iter(signs).map((v, i) => [i, v])).slice()) {
        [i, s] = iter(it1188);
        if ((s === 0)) {
          call(out_, "append", mod("<rect x=\"%s\" y=\"%s\" width=\"%s\" height=\"%s\" fill=\"#cbd5e1\"/>", [_fmt(add(at(at_, i), 16.0)), _fmt(add(at(ys, 1), 0.6)), _fmt(sub(sub(at(at_, add(i, 1)), at(at_, i)), 32.0)), _fmt(sub(sub(at(ys, 3), at(ys, 1)), 1.2))]));
          continue;
        }
        if (truthy(prime)) {
          call(out_, "append", _t(div(add(at(at_, i), at(at_, add(i, 1))), 2.0), yd, 15, ((num(s) > num(0)) ? "+" : "\u2212")));
        }
        [one, two] = iter([or(at(at(cols, i), "right"), () => at(at(cols, i), "left")), at(at(cols, add(i, 1)), "left")]);
        a = add(at(at_, i), ((at(at(cols, i), "kind") === "pole") ? 34.0 : add(6.0, mul(3.6, _long(one)))));
        b = sub(at(at_, add(i, 1)), ((at(at(cols, add(i, 1)), "kind") === "pole") ? 34.0 : add(6.0, mul(3.6, _long(two)))));
        p = [a, ((num(s) > num(0)) ? sub(sub(low, 12.0), reach(one)) : add(add(high, 6.0), reach(one)))];
        q = [b, ((num(s) > num(0)) ? add(add(high, 4.0), reach(two)) : sub(sub(low, 14.0), reach(two)))];
        if (((has(["zero", "corner"], at(at(cols, i), "kind"))) && (eq(at(signs, sub(i, 1)), s)))) {
          p = [a, ((num(s) > num(0)) ? sub(flat_y, 9.0) : add(flat_y, 1.0))];
        }
        if (((has(["zero", "corner"], at(at(cols, add(i, 1)), "kind"))) && (eq(at(signs, add(i, 1)), s)))) {
          q = [b, ((num(s) > num(0)) ? add(flat_y, 1.0) : sub(flat_y, 9.0))];
        }
        size = math.sqrt(add(Math.pow(num(sub(at(q, 0), at(p, 0))), num(2)), Math.pow(num(sub(at(q, 1), at(p, 1))), num(2))));
        u = [div(sub(at(q, 0), at(p, 0)), size), div(sub(at(q, 1), at(p, 1)), size)];
        call(out_, "append", _line(at(p, 0), at(p, 1), at(q, 0), at(q, 1), INK, 1.3));
        call(out_, "append", mod("<polygon points=\"%s,%s %s,%s %s,%s\" fill=\"%s\"/>", [_fmt(at(q, 0)), _fmt(at(q, 1)), _fmt(sub(sub(at(q, 0), mul(9, at(u, 0))), mul(3.5, at(u, 1)))), _fmt(add(sub(at(q, 1), mul(9, at(u, 1))), mul(3.5, at(u, 0)))), _fmt(add(sub(at(q, 0), mul(9, at(u, 0))), mul(3.5, at(u, 1)))), _fmt(sub(sub(at(q, 1), mul(9, at(u, 1))), mul(3.5, at(u, 0)))), INK]));
      }
      return call("", "join", out_);
    }
    exports.INK = INK;
    exports.SOFT = SOFT;
    exports.GRID = GRID;
    exports.COLORS = COLORS;
    exports._VAL = _VAL;
    exports._LEFT = _LEFT;
    exports._MID = _MID;
    exports._RIGHT = _RIGHT;
    exports.spell = spell;
    exports.repeated = repeated;
    exports._clean = _clean;
    exports._number = _number;
    exports._cut = _cut;
    exports._words = _words;
    exports._tidy = _tidy;
    exports._pair = _pair;
    exports._tail = _tail;
    exports._pairs = _pairs;
    exports._grid = _grid;
    exports._is_value = _is_value;
    exports._table = _table;
    exports._lost_cells = _lost_cells;
    exports._in_turn = _in_turn;
    exports._nested = _nested;
    exports._flat = _flat;
    exports._title = _title;
    exports._group = _group;
    exports._show = _show;
    exports._form = _form;
    exports.build = build;
    exports._fmt = _fmt;
    exports._vn = _vn;
    exports._esc = _esc;
    exports._t = _t;
    exports._line = _line;
    exports._box = _box;
    exports._wrap = _wrap;
    exports._short = _short;
    exports._step = _step;
    exports._head = _head;
    exports._scale = _scale;
    exports._axis_labels = _axis_labels;
    exports._plot = _plot;
    exports._sector = _sector;
    exports._pie = _pie;
    exports._lying = _lying;
    exports._star = _star;
    exports._icons = _icons;
    exports.svg = svg;
    exports._body = _body;
    exports.wants_table = wants_table;
    exports.wants_signs = wants_signs;
    exports._say = _say;
    exports._factors = _factors;
    exports.signs = signs;
    exports._signs_svg = _signs_svg;
    exports._nice = _nice;
    exports._root_table = _root_table;
    exports._table_scene = _table_scene;
    exports._pi_nice = _pi_nice;
    exports.table = table;
    exports._table_of = _table_of;
    exports._split = _split;
    exports._long = _long;
    exports._cell = _cell;
    exports._table_box = _table_box;
    exports._tables_svg = _tables_svg;
    exports._table_svg = _table_svg;
    exports._table_body = _table_body;
  })(C);

  /* ================ services/figure_bbt.py ================ */
  (function (exports) {
    let UP, DOWN, BAR, _ROW_X, _ROW_D, _ROW_Y, _GENERAL, _SPAN;
    UP = "+\u221e";
    DOWN = "-\u221e";
    BAR = "||";
    function _clean(row) {
      let t;
      t = call(call(call(str(or(row, () => "")), "replace", "\u2212", "-"), "replace", "\u2013", "-"), "replace", "$", " ");
      t = re.sub("\\\\(?:left|right|displaystyle|hline|nearrow|searrow|rightarrow|to|quad|,|;)(?![a-zA-Z])|[\\u2191\\u2193\\u2196-\\u2199\\u2192]", " ", t);
      t = re.sub("\\\\[dt]?frac\\s*\\{\\s*(-?)\\s*([^{}]+?)\\s*\\}\\s*\\{\\s*([^{}]+?)\\s*\\}", "\\1\\2/\\3", t);
      t = re.sub("\\\\sqrt\\s*\\{\\s*([^{}]+?)\\s*\\}|sqrt\\s*\\(\\s*([^()]+?)\\s*\\)", function (m) { return add("\u221a", or(call(m, "group", 1), () => call(m, "group", 2))); }, t);
      t = re.sub("\\\\infty(?![a-zA-Z])|\\b(?:oo|inf|infty)\\b|v\\u00f4 c\\u1ef1c", "\u221e", t);
      t = re.sub("\\\\(?:parallel|Vert|\\|)", " || ", t);
      t = re.sub("-\\s*-", "", t);
      t = re.sub("([-+])\\s+\\u221e", "\\1\u221e", t);
      return t;
    }
    function cells(row) {
      let t, out_, w;
      t = re.sub("\\|\\s?\\|", " \u2016 ", _clean(row));
      t = re.sub("[|&;{}\\[\\]]|\\\\\\\\|,(?=\\s)", " ", t);
      out_ = [];
      for (const it36 of iter(call(t, "split")).slice()) {
        w = it36;
        w = (truthy(re.match("^\\([^()]*\\)$", w)) ? call(w, "strip", "()") : w);
        if ((w === "\u2016")) {
          call(out_, "append", BAR);
        } else {
          if ((w === "\u221e")) {
            call(out_, "append", UP);
          } else {
            if ((!has(["-", "+", ":", "."], w))) {
              call(out_, "append", re.sub("^\\+(?=\\d)", "", w));
            }
          }
        }
      }
      return out_;
    }
    function marks(row) {
      let got, signs, mids, i, g;
      got = re.findall("\\|\\s?\\||\\u2016|[-+0]", re.sub("(?<!\\|)\\|(?!\\s?\\|)|&", " ", _clean(row)));
      [signs, mids] = iter([[], []]);
      for (const it51 of iter(range(iter(got).length)).slice()) {
        i = it51;
        g = at(got, i);
        if ((mod(i, 2) === 0)) {
          if ((!has(["+", "-"], g))) {
            return null;
          }
          call(signs, "append", ((g === "+") ? 1 : (-1)));
        } else {
          if ((has(["+", "-"], g))) {
            return null;
          }
          call(mids, "append", ((g === "0") ? "0" : BAR));
        }
      }
      return (truthy(and(signs, () => (eq(iter(signs).length, add(iter(mids).length, 1))))) ? [signs, mids] : null);
    }
    function worth(token) {
      let t, m, v;
      t = call(call(call(str(or(token, () => "")), "replace", " ", ""), "replace", "\u2248", ""), "replace", ",", ".");
      if ((eq(t, UP))) {
        return 1e+18;
      }
      if ((eq(t, DOWN))) {
        return (-1e+18);
      }
      m = re.match("^(-?)(\\d+(?:\\.\\d+)?)?(?:\\u221a(\\d+))?(?:/(\\d+))?$", t);
      if ((!truthy(m) || !truthy(or(call(m, "group", 2), () => call(m, "group", 3))))) {
        return null;
      }
      v = mul((truthy(call(m, "group", 2)) ? pyfloat(call(m, "group", 2)) : 1.0), (truthy(call(m, "group", 3)) ? Math.pow(num(pyfloat(call(m, "group", 3))), num(0.5)) : 1.0));
      if (truthy(and(call(m, "group", 4), () => (pyfloat(call(m, "group", 4)) === 0)))) {
        return null;
      }
      v = div(v, (truthy(call(m, "group", 4)) ? pyfloat(call(m, "group", 4)) : 1.0));
      return (truthy(call(m, "group", 1)) ? (-num(v)) : v);
    }
    function scene_of(xs, dau, ys, name = "", prime = "") {
      let figure_chart, n, at_, i, vals, bars, got, nums, signs, mids, poles, split, cols, k, v, f, a, b, scene;
      figure_chart = C;
      n = iter(xs).length;
      if (((num(n) < num(2)) || (num(n) > num(9)) || (has(xs, BAR)))) {
        return [null, ""];
      }
      at_ = comp(xs, function (x, out) { out.push(worth(x)); });
      for (const it88 of iter(range(sub(n, 1))).slice()) {
        i = it88;
        if (((at(at_, i) !== null) && (at(at_, add(i, 1)) !== null) && (num(at(at_, i)) >= num(at(at_, add(i, 1)))))) {
          return [null, add(add(add(add("H\u00e0ng x c\u1ee7a b\u1ea3ng ph\u1ea3i t\u0103ng d\u1ea7n t\u1eeb tr\u00e1i sang ph\u1ea3i, m\u00e0 ", at(xs, i)), " l\u1ea1i \u0111\u1ee9ng tr\u01b0\u1edbc "), at(xs, add(i, 1))), ".")];
        }
      }
      vals = comp(ys, function (y, out) { if (!(!eq(y, BAR))) return; out.push(y); });
      bars = sub(iter(ys).length, iter(vals).length);
      got = (truthy(dau) ? marks(dau) : null);
      if (truthy(and(dau, () => (got === null)))) {
        return [null, ""];
      }
      if ((got === null)) {
        nums = comp(vals, function (v, out) { out.push(worth(v)); });
        if (truthy(or(bars, () => or((!eq(iter(vals).length, n)), () => iter(comp(nums, function (v, out) { out.push((v === null)); })).some(truthy))))) {
          return [null, ""];
        }
        signs = comp(range(sub(n, 1)), function (i, out) { out.push(((num(at(nums, add(i, 1))) > num(at(nums, i))) ? 1 : (-1))); });
        mids = mul(["0"], sub(n, 2));
        if (iter(comp(range(sub(n, 1)), function (i, out) { out.push((eq(at(nums, add(i, 1)), at(nums, i)))); })).some(truthy)) {
          return [null, ""];
        }
      } else {
        [signs, mids] = iter([at(got, 0), at(got, 1)]);
      }
      if ((!eq(iter(signs).length, sub(n, 1)))) {
        return [null, add(add(add(add("S\u1ed1 \u00f4 kh\u00f4ng kh\u1edbp: h\u00e0ng x c\u00f3 ", str(n)), " m\u1ed1c th\u00ec h\u00e0ng d\u1ea5u ph\u1ea3i c\u00f3 "), str(sub(n, 1))), " kho\u1ea3ng.")];
      }
      poles = iter(comp(mids, function (m, out) { if (!(eq(m, BAR))) return; out.push(m); })).length;
      if (truthy(and((eq(iter(vals).length, add(n, poles))), () => poles))) {
        split = true;
      } else {
        if (((eq(iter(vals).length, n)) && !truthy(bars))) {
          split = false;
        } else {
          return [null, add(add("S\u1ed1 \u00f4 kh\u00f4ng kh\u1edbp: h\u00e0ng gi\u00e1 tr\u1ecb ph\u1ea3i c\u00f3 ", str(add(n, (truthy(bars) ? poles : 0)))), " \u00f4.")];
        }
      }
      [cols, k] = iter([[], 0]);
      for (const it116 of iter(range(n)).slice()) {
        i = it116;
        v = ((has(["?", "...", "\u2026", "_"], at(vals, k))) ? "" : at(vals, k));
        k = add(k, 1);
        if ((i === 0)) {
          call(cols, "append", new Map([["x", at(xs, i)], ["kind", "end"], ["left", ""], ["right", v]]));
        } else {
          if ((eq(i, sub(n, 1)))) {
            call(cols, "append", new Map([["x", at(xs, i)], ["kind", "end"], ["left", v], ["right", ""]]));
          } else {
            if (truthy(and((eq(at(mids, sub(i, 1)), BAR)), () => split))) {
              call(cols, "append", new Map([["x", at(xs, i)], ["kind", "pole"], ["left", v], ["right", at(vals, k)]]));
              k = add(k, 1);
            } else {
              call(cols, "append", new Map([["x", at(xs, i)], ["kind", ((at(mids, sub(i, 1)) === "0") ? "zero" : "corner")], ["left", v], ["right", ""]]));
            }
          }
        }
      }
      f = or(name, () => "y");
      for (const it129 of iter(range(sub(n, 1))).slice()) {
        i = it129;
        a = worth(((has(["end", "pole"], at(at(cols, i), "kind"))) ? at(at(cols, i), "right") : at(at(cols, i), "left")));
        b = worth(at(at(cols, add(i, 1)), "left"));
        if (((a !== null) && (b !== null) && (num(mul(sub(b, a), at(signs, i))) <= num(0)))) {
          return [null, add(add(add(add(add(add(add(add(add(add(add(add(add("B\u1ea3ng t\u1ef1 m\u00e2u thu\u1eabn: tr\u00ean kho\u1ea3ng (", at(xs, i)), "; "), at(xs, add(i, 1))), ") \u0111\u1ea1o h\u00e0m mang d\u1ea5u "), ((num(at(signs, i)) > num(0)) ? "+" : "\u2212")), " n\u00ean "), f), ((num(at(signs, i)) > num(0)) ? " ph\u1ea3i t\u0103ng" : " ph\u1ea3i gi\u1ea3m")), ", nh\u01b0ng gi\u00e1 tr\u1ecb l\u1ea1i \u0111i t\u1eeb "), ((has(["end", "pole"], at(at(cols, i), "kind"))) ? at(at(cols, i), "right") : at(at(cols, i), "left"))), " \u0111\u1ebfn "), at(at(cols, add(i, 1)), "left")), ". Em xem l\u1ea1i c\u00e1c s\u1ed1 trong b\u1ea3ng nh\u00e9.")];
        }
      }
      scene = call(figure_chart, "_table_scene", cols, signs);
      put(at(scene, "chart"), "name", f);
      put(at(scene, "chart"), "prime", or(prime, () => ((f === "f(x)") ? "f'(x)" : ((iter(f).length === 1) ? add(f, "'") : "y'"))));
      return [scene, ""];
    }
    function block(data) {
      let dau, y, scene;
      if ((data === null)) {
        return null;
      }
      dau = str(or(call(data, "get", "dau"), () => or(call(data, "get", "y'"), () => or(call(data, "get", "f'(x)"), () => ""))));
      y = str(or(call(data, "get", "y"), () => or(call(data, "get", "f(x)"), () => "")));
      scene = at(scene_of(cells(str(or(call(data, "get", "x"), () => ""))), dau, cells(y), str(or(call(data, "get", "ten"), () => (truthy(call(data, "get", "f(x)")) ? "f(x)" : "")))), 0);
      if (((scene !== null) && (str(or(call(data, "get", "dao_ham"), () => "")) === "khong"))) {
        put(at(scene, "chart"), "prime", "");
      }
      return scene;
    }
    _ROW_X = re.compile("(?:^|\\n|\\.|;)[ \\t]*[|&]?[ \\t]*(?:h\\u00e0ng\\s+)?\\$?x\\$?[ \\t]*[:|&][ \\t]*([^\\n]*\\u221e[^\\n]*|[^\\n]*\\\\infty[^\\n]*)", "i");
    _ROW_D = re.compile("(?:^|\\n)[ \\t]*[|&]?[ \\t]*(?:h\\u00e0ng\\s+)?\\$?(?:([yf])\\s*(?:'|\\^\\{?\\\\prime\\}?)\\s*(?:\\(\\s*x\\s*\\))?|d\\u1ea5u(?:\\s+(?:c\\u1ee7a\\s+)?\\u0111\\u1ea1o h\\u00e0m)?)\\$?[ \\t]*[:|&][ \\t]*([^\\n]*)", "i");
    _ROW_Y = re.compile("(?:^|\\n)[ \\t]*[|&]?[ \\t]*(?:h\\u00e0ng\\s+)?\\$?([yf])\\s*(\\(\\s*x\\s*\\))?\\$?[ \\t]*[:|&][ \\t]*([^\\n]*)", "i");
    function _lines(text) {
      let t;
      t = call(call(call(call(call(re.sub("\\\\(?:begin|end)\\s*\\{[a-z*]+\\}(?:\\s*\\{[^{}]*\\})?", "\n", str(or(text, () => ""))), "replace", "\\hline", " "), "replace", "\\\\", "\n"), "replace", "\u2019", "'"), "replace", "\u2032", "'"), "replace", "\u2212", "-");
      t = re.sub("\\\\infty(?![a-zA-Z])|\\b(?:oo|inf|infty)\\b", "\u221e", t);
      return re.sub("[;,.\\s]\\s*(?=(?:x|[yf]\\s*'?\\s*(?:\\(\\s*x\\s*\\))?)\\s*:\\s*[-+\\d])", "\n", t);
    }
    function rows_in(text) {
      let t, x, d, y;
      t = _lines(text);
      [x, d, y] = iter([call(_ROW_X, "search", t), call(_ROW_D, "search", t), call(_ROW_Y, "search", t)]);
      if ((!truthy(x) || !truthy(y))) {
        return [null, ""];
      }
      return scene_of(cells(call(x, "group", 1)), (truthy(d) ? call(d, "group", 2) : ""), cells(call(y, "group", 3)), ((call(call(y, "group", 1), "lower") === "f") ? "f(x)" : "y"));
    }
    _GENERAL = re.compile("(?:y|f\\s*\\(\\s*x\\s*\\))\\s*=\\s*a\\s*\\.?\\s*x\\s*(?:\\^\\s*\\{?2\\}?|\\u00b2)\\s*\\+\\s*b\\s*\\.?\\s*x\\s*\\+\\s*c|h\\u00e0m\\s+s\\u1ed1\\s+b\\u1eadc\\s+(?:hai|2)(?![^.;\\n]*[xX]\\s*(?:\\^|\\u00b2))|parabol\\s+t\\u1ed5ng\\s+qu\\u00e1t", "i");
    function general(text) {
      let t, figure_chart, sides, tables, s, far, one, both;
      t = str(or(text, () => ""));
      if (!truthy(call(_GENERAL, "search", t))) {
        return null;
      }
      figure_chart = C;
      sides = [];
      if (truthy(or(re.search("a\\s*>\\s*0|a\\s+d\\u01b0\\u01a1ng", t), () => !truthy(re.search("a\\s*<\\s*0|a\\s+\\u00e2m", t))))) {
        call(sides, "append", 1);
      }
      if (truthy(or(re.search("a\\s*<\\s*0|a\\s+\\u00e2m", t), () => !truthy(re.search("a\\s*>\\s*0|a\\s+d\\u01b0\\u01a1ng", t))))) {
        call(sides, "append", (-1));
      }
      tables = [];
      for (const it192 of iter(sides).slice()) {
        s = it192;
        far = ((num(s) > num(0)) ? UP : DOWN);
        one = call(figure_chart, "_table_scene", [new Map([["x", DOWN], ["kind", "end"], ["left", ""], ["right", far]]), new Map([["x", "-b/2a"], ["kind", "zero"], ["left", "-\u0394/4a"], ["right", ""]]), new Map([["x", UP], ["kind", "end"], ["left", far], ["right", ""]])], [(-num(s)), s]);
        { const tmp196 = iter(["y", ""]);
          put(at(one, "chart"), "name", tmp196[0]);
          put(at(one, "chart"), "prime", tmp196[1]);
        }
        put(at(one, "chart"), "title", ((num(s) > num(0)) ? "a > 0" : "a < 0"));
        call(tables, "append", one);
      }
      if ((iter(tables).length === 1)) {
        return at(tables, 0);
      }
      both = call(figure_chart, "_table_scene", [], []);
      put(at(both, "chart"), "form", "tables");
      put(at(both, "chart"), "tables", comp(tables, function (o, out) { out.push(at(o, "chart")); }));
      return both;
    }
    _SPAN = "\\(\\s*([^;()]{1,12}?)\\s*;\\s*([^;()]{1,12}?)\\s*\\)";
    function _spans(text, word) {
      let out_, m, p, a, b;
      out_ = [];
      for (const it215 of iter(re.finditer(add(add(add(word, "\\s*(?:tr\\u00ean\\s*)?(?:(?:m\\u1ed7i|c\\u00e1c|hai)\\s*)?(?:kho\\u1ea3ng\\s*)?((?:"), _SPAN), "\\s*(?:,|v\\u00e0|;)?\\s*(?:kho\\u1ea3ng\\s*)?)+)"), text, "i")).slice()) {
        m = it215;
        for (const it216 of iter(re.finditer(_SPAN, call(m, "group", 1))).slice()) {
          p = it216;
          [a, b] = iter([cells(call(p, "group", 1)), cells(call(p, "group", 2))]);
          if (((iter(a).length !== 1) || (iter(b).length !== 1))) {
            return null;
          }
          call(out_, "append", [at(a, 0), at(b, 0)]);
        }
      }
      return out_;
    }
    function _lit(x) {
      return call(call(x, "replace", "+", "\\+"), "replace", ".", "\\.");
    }
    function _given(text, x, top) {
      let at_, num_, m, word;
      at_ = _lit(x);
      num_ = "(-?\\s*(?:\\d+(?:[.,]\\d+)?(?:/\\d+)?|\\u221a\\d+))";
      m = re.search(add(add(add(add("[fy]\\s*\\(\\s*", at_), "\\s*\\)\\s*=\\s*"), num_), "(?![\\d/])"), text);
      word = (truthy(top) ? "\u0111\u1ea1i" : "ti\u1ec3u");
      m = or(m, () => re.search(add(add(add(add(add(add("c\\u1ef1c\\s*", word), "[^.;,\\n]{0,20}?(?:b\\u1eb1ng|l\\u00e0|y\\s*=)\\s*"), num_), "\\s*(?:t\\u1ea1i|khi)\\s*x\\s*=\\s*"), at_), "(?![\\d/.,]\\d)"), text, "i"));
      m = or(m, () => re.search(add(add(add(add(add("c\\u1ef1c\\s*", word), "\\s*t\\u1ea1i\\s*x\\s*=\\s*"), at_), "\\s*[,;]?\\s*(?:v\\u00e0\\s*)?(?:y|gi\\u00e1 tr\\u1ecb)[^.;\\n\\d-]{0,30}"), num_), text, "i"));
      return (truthy(m) ? call(call(m, "group", 1), "replace", " ", "") : "");
    }
    function told(text) {
      let t, up, down, parts, p, i, xs, dau, low, ys, side, m, v;
      t = re.sub("\\b(?:oo|inf)\\b|\\\\infty|v\\u00f4 c\\u1ef1c", "\u221e", call(call(str(or(text, () => "")), "replace", "\u2212", "-"), "replace", "$", ""));
      [up, down] = iter([_spans(t, "\\u0111\\u1ed3ng\\s*bi\\u1ebfn"), _spans(t, "ngh\\u1ecbch\\s*bi\\u1ebfn")]);
      if (((up === null) || (down === null) || (!truthy(up) && !truthy(down)))) {
        return [null, ""];
      }
      parts = [];
      for (const it247 of iter(up).slice()) {
        p = it247;
        call(parts, "append", [worth(at(p, 0)), worth(at(p, 1)), 1, at(p, 0), at(p, 1)]);
      }
      for (const it249 of iter(down).slice()) {
        p = it249;
        call(parts, "append", [worth(at(p, 0)), worth(at(p, 1)), (-1), at(p, 0), at(p, 1)]);
      }
      if (iter(comp(parts, function (p, out) { out.push(((at(p, 0) === null) || (at(p, 1) === null))); })).some(truthy)) {
        return [null, ""];
      }
      parts = sorted(parts, function (p) { return at(p, 0); });
      for (const it254 of iter(range(sub(iter(parts).length, 1))).slice()) {
        i = it254;
        if ((num(Math.abs(num(sub(at(at(parts, i), 1), at(at(parts, add(i, 1)), 0))))) > num(1e-09))) {
          return [null, add(add(add(add("C\u00e1c kho\u1ea3ng \u0111\u1ed3ng bi\u1ebfn, ngh\u1ecbch bi\u1ebfn ph\u1ea3i n\u1ed1i li\u1ec1n nhau. Em ki\u1ec3m tra l\u1ea1i ch\u1ed7 t\u1eeb ", at(at(parts, i), 4)), " \u0111\u1ebfn "), at(at(parts, add(i, 1)), 3)), ".")];
        }
      }
      xs = add(comp(parts, function (p, out) { out.push(at(p, 3)); }), [at(at(parts, (-1)), 4)]);
      dau = call(" 0 ", "join", comp(parts, function (p, out) { out.push(((num(at(p, 2)) > num(0)) ? "+" : "-")); }));
      low = re.search("(?:\\u0111\\u1ed3 th\\u1ecb|h\\u00e0m s\\u1ed1|f)[^.;]{0,30}", t);
      ys = [];
      for (const it261 of iter(range(iter(xs).length)).slice()) {
        i = it261;
        if ((has([0, sub(iter(xs).length, 1)], i))) {
          side = _lit(at(xs, i));
          m = re.search(add(add(add(add("(?:lim[^=]{0,30}?", side), "[^=]{0,20}=|x\\s*(?:\\u2192|->|ti\\u1ebfn t\\u1edbi)\\s*"), side), "\\s*th\\u00ec\\s*(?:y|f\\s*\\(\\s*x\\s*\\))\\s*(?:\\u2192|->|=|ti\\u1ebfn t\\u1edbi))\\s*([-+]?\\s*(?:\\u221e|\\d+(?:[.,]\\d+)?))"), t);
          v = (truthy(m) ? cells(call(m, "group", 1)) : []);
          call(ys, "append", ((iter(v).length === 1) ? at(v, 0) : or(_given(t, at(xs, i), false), () => "?")));
        } else {
          call(ys, "append", or(_given(t, at(xs, i), (num(at(at(parts, sub(i, 1)), 2)) > num(0))), () => add(add("f(", at(xs, i)), ")")));
        }
      }
      return scene_of(xs, dau, ys, (truthy(or((low === null), () => re.search("f\\s*\\(", t))) ? "f(x)" : "y"));
    }
    function from_prime(text) {
      let figure_chart, m, got, chart, line, dau, s, name, ys;
      figure_chart = C;
      m = re.search("([fy])\\s*'\\s*(?:\\(\\s*x\\s*\\)\\s*)?=\\s*([^,;\\n]*?x[^,;\\n]*?)(?=[,;\\n]|\\.\\s|\\.$|\\s+(?:v\\u1edbi|h\\u00e3y|l\\u1eadp|v\\u1ebd|khi|tr\\u00ean)|$)", call(call(str(or(text, () => "")), "replace", "$", ""), "replace", "\u2212", "-"));
      if (!truthy(m)) {
        return null;
      }
      got = call(figure_chart, "signs", add("B\u1ea3ng x\u00e9t d\u1ea5u f'(x) = ", call(m, "group", 2)));
      if ((got === null)) {
        return null;
      }
      chart = at(got, "chart");
      line = at(at(chart, "lines"), sub(iter(at(chart, "lines")).length, 1));
      if ((iter(comp(at(line, "marks"), function (k, out) { out.push((k !== "0")); })).some(truthy) || !truthy(at(chart, "stops")))) {
        return null;
      }
      dau = ((num(at(at(line, "signs"), 0)) > num(0)) ? "+" : "-");
      for (const it286 of iter(slice(at(line, "signs"), 1, null)).slice()) {
        s = it286;
        if (Array.isArray(dau)) dau.push(...iter(add(" 0 ", ((num(s) > num(0)) ? "+" : "-"))));
        else dau = add(dau, add(" 0 ", ((num(s) > num(0)) ? "+" : "-")));
      }
      name = ((call(m, "group", 1) === "f") ? "f(x)" : "y");
      ys = add(add(["?"], comp(at(chart, "stops"), function (s, out) { out.push(add(((name === "f(x)") ? "f(" : "y("), _given_or(text, s))); })), ["?"]);
      ys = comp(ys, function (v, out) { out.push(_plain_value(v)); });
      return at(scene_of(add(add([DOWN], at(chart, "stops")), [UP]), dau, ys, name), 0);
    }
    function _given_or(text, x) {
      let v;
      v = _given(call(call(str(or(text, () => "")), "replace", "\u2212", "-"), "replace", "$", ""), x, true);
      return (truthy(v) ? add("=", v) : add(x, ")"));
    }
    function _plain_value(v) {
      return ((has(v, "=")) ? at(call(v, "split", "="), 1) : v);
    }
    function build(text) {
      let scene;
      scene = at(rows_in(text), 0);
      if ((scene === null)) {
        scene = general(text);
      }
      if ((scene === null)) {
        scene = at(told(text), 0);
      }
      if ((scene === null)) {
        scene = from_prime(text);
      }
      return scene;
    }
    function fault(text) {
      return or(at(rows_in(text), 1), () => at(told(text), 1));
    }
    function words_only(text) {
      let t;
      t = str(or(text, () => ""));
      return (!truthy(fault(t)) && (num(iter(re.findall("\\d", t)).length) >= num(2)) && !truthy(re.search("(?:y|f\\s*\\(\\s*x\\s*\\))\\s*=\\s*[^=\\n]*x", t)));
    }
    function rows_of(chart) {
      let cols, signs, dau, ys, i, c, v;
      [cols, signs] = iter([at(chart, "cols"), at(chart, "signs")]);
      [dau, ys] = iter(["", []]);
      for (const it330 of iter(range(iter(cols).length)).slice()) {
        i = it330;
        c = at(cols, i);
        if ((num(0) < num(i) && num(i) < num(sub(iter(cols).length, 1)))) {
          if (Array.isArray(dau)) dau.push(...iter(((at(c, "kind") === "zero") ? " 0 " : " || ")));
          else dau = add(dau, ((at(c, "kind") === "zero") ? " 0 " : " || "));
        }
        if ((num(i) < num(iter(signs).length))) {
          if (Array.isArray(dau)) dau.push(...iter(((num(at(signs, i)) > num(0)) ? "+" : "-")));
          else dau = add(dau, ((num(at(signs, i)) > num(0)) ? "+" : "-"));
        }
        if ((at(c, "kind") === "pole")) {
          if (Array.isArray(ys)) ys.push(...iter([at(c, "left"), BAR, at(c, "right")]));
          else ys = add(ys, [at(c, "left"), BAR, at(c, "right")]);
        } else {
          v = call(((i === 0) ? at(c, "right") : at(c, "left")), "replace", "\u2248 ", "\u2248");
          call(ys, "append", or(v, () => "?"));
        }
      }
      return [call(" ", "join", comp(cols, function (c, out) { out.push(call(at(c, "x"), "replace", "\u2248 ", "\u2248")); })), dau, call(" ", "join", ys)];
    }
    exports.UP = UP;
    exports.DOWN = DOWN;
    exports.BAR = BAR;
    exports._clean = _clean;
    exports.cells = cells;
    exports.marks = marks;
    exports.worth = worth;
    exports.scene_of = scene_of;
    exports.block = block;
    exports._ROW_X = _ROW_X;
    exports._ROW_D = _ROW_D;
    exports._ROW_Y = _ROW_Y;
    exports._lines = _lines;
    exports.rows_in = rows_in;
    exports._GENERAL = _GENERAL;
    exports.general = general;
    exports._SPAN = _SPAN;
    exports._spans = _spans;
    exports._lit = _lit;
    exports._given = _given;
    exports.told = told;
    exports.from_prime = from_prime;
    exports._given_or = _given_or;
    exports._plain_value = _plain_value;
    exports.build = build;
    exports.fault = fault;
    exports.words_only = words_only;
    exports.rows_of = rows_of;
  })(T);

  /* ================ services/figure_diagram.py ================ */
  (function (exports) {
    let INK, SOFT, BLUE, ORANGE, _N, _W, _COUNT, _SPELL;
    INK = "#1f2a44";
    SOFT = "#5b6780";
    BLUE = "#257de0";
    ORANGE = "#f47230";
    _N = "\\d+(?:[.,]\\d+)?";
    _W = "[^\\d,.;:()?!]";
    _COUNT = new Map([["\u0111\u00f4i", 2], ["hai", 2], ["ba", 3], ["b\u1ed1n", 4], ["n\u0103m", 5], ["s\u00e1u", 6]]);
    _SPELL = [["so do doan thang", "s\u01a1 \u0111\u1ed3 \u0111o\u1ea1n th\u1eb3ng"], ["so do ven", "s\u01a1 \u0111\u1ed3 ven"], ["bieu do ven", "bi\u1ec3u \u0111\u1ed3 ven"], ["so do cay", "s\u01a1 \u0111\u1ed3 c\u00e2y"], ["dong ho", "\u0111\u1ed3ng h\u1ed3"], ["dong xu", "\u0111\u1ed3ng xu"], ["xuc xac", "x\u00fac x\u1eafc"], ["so lon", "s\u1ed1 l\u1edbn"], ["so be", "s\u1ed1 b\u00e9"], ["nhieu hon", "nhi\u1ec1u h\u01a1n"], ["it hon", "\u00edt h\u01a1n"], ["lon hon", "l\u1edbn h\u01a1n"], ["be hon", "b\u00e9 h\u01a1n"], ["hon", "h\u01a1n"], ["gap", "g\u1ea5p"], ["lan", "l\u1ea7n"], ["tong", "t\u1ed5ng"], ["hieu", "hi\u1ec7u"], ["la", "l\u00e0"], ["bang", "b\u1eb1ng"], ["gio", "gi\u1edd"], ["kem", "k\u00e9m"], ["ruoi", "r\u01b0\u1ee1i"], ["phan tich", "ph\u00e2n t\u00edch"], ["ra thua so nguyen to", "ra th\u1eeba s\u1ed1 nguy\u00ean t\u1ed1"], ["tap hop", "t\u1eadp h\u1ee3p"], ["va", "v\u00e0"]];
    function spell(text) {
      let t, a, b;
      t = str(or(text, () => ""));
      if (truthy(or(re.search("[\u00c0-\u01b0\u1ea0-\u1ef9]", t), () => !truthy(re.search("so\\s+do|bieu\\s+do|dong\\s+ho", t, "i"))))) {
        return text;
      }
      for (const it32 of iter(_SPELL).slice()) {
        [a, b] = iter(it32);
        t = re.sub(add(add("\\b", call(a, "replace", " ", "\\s+")), "\\b"), b, t, ((has(a, " ")) ? re.I : 0));
      }
      return t;
    }
    function kind(text) {
      let figure_chart, figure_data, figure_parts, t;
      figure_chart = C;
      figure_data = J;
      figure_parts = Q;
      text = spell(text);
      t = call(str(or(text, () => "")), "lower");
      if (truthy(call(figure_data, "wants_spread", text))) {
        return "spread";
      }
      if (truthy(call(figure_chart, "wants_table", text))) {
        return "table";
      }
      if (truthy(re.search("s\u01a1\\s*\u0111\u1ed3\\s*(?:\u0111o\u1ea1n\\s*th\u1eb3ng|t\u1ed5ng|hi\u1ec7u|t\u1ec9\\s*s\u1ed1|t\u1ef7\\s*s\u1ed1)", t))) {
        return "bars";
      }
      if (truthy(re.search("(?:s\u01a1|bi\u1ec3u)\\s*\u0111\u1ed3\\s*ven", t))) {
        return "venn";
      }
      if (truthy(re.search("s\u01a1\\s*\u0111\u1ed3\\s*(?:h\u00ecnh\\s*)?c\u00e2y", t))) {
        return "tree";
      }
      if (truthy(and(re.search("(?:\u0111\u1ed3ng\\s*h\u1ed3|m\u1eb7t\\s*s\u1ed1)", t), () => _time(t)))) {
        return "clock";
      }
      return (truthy(call(figure_parts, "wants", text)) ? "parts" : "");
    }
    function build(text) {
      let figure_chart, figure_data, figure_parts, k, figure_bbt, made;
      figure_chart = C;
      figure_data = J;
      figure_parts = Q;
      [k, text] = iter([kind(text), spell(text)]);
      if ((k === "spread")) {
        return call(figure_data, "spread", text);
      }
      if ((k === "parts")) {
        return call(figure_parts, "build", text);
      }
      if ((k === "table")) {
        if (truthy(call(figure_chart, "wants_signs", text))) {
          return call(figure_chart, "signs", text);
        }
        figure_bbt = T;
        made = call(figure_bbt, "build", text);
        return ((made !== null) ? made : (truthy(call(figure_bbt, "fault", text)) ? null : call(figure_chart, "table", text)));
      }
      if ((k === "bars")) {
        return _bars(text);
      }
      if ((k === "venn")) {
        return _venn(text);
      }
      if ((k === "tree")) {
        return _tree(text);
      }
      if ((k === "clock")) {
        return _clock(text);
      }
      return null;
    }
    function refuse(text) {
      let figure_rules, figure_chart, figure_words, figure_parts, figure_sets, figure_more, figure_plot, k, figure_bbt, wrong, prime, figure_extra;
      figure_rules = R;
      figure_chart = C;
      figure_words = N;
      figure_parts = Q;
      figure_sets = Z;
      figure_more = M;
      figure_plot = G;
      k = kind(text);
      if ((k === "parts")) {
        return call(figure_parts, "refuse", text);
      }
      text = call(figure_words, "tidy", text);
      if (truthy(and((k === "table"), () => call(figure_chart, "wants_signs", text)))) {
        return "Ch\u01b0a l\u1eadp \u0111\u01b0\u1ee3c b\u1ea3ng x\u00e9t d\u1ea5u cho bi\u1ec3u th\u1ee9c n\u00e0y. Em ghi m\u1ed9t bi\u1ec3u th\u1ee9c c\u00f3 s\u1ed1 c\u1ee5 th\u1ec3, v\u00ed d\u1ee5: B\u1ea3ng x\u00e9t d\u1ea5u f(x) = x^2 - 5x + 6; B\u1ea3ng x\u00e9t d\u1ea5u (x - 1)(x + 2)/(x - 3).";
      }
      if ((k === "table")) {
        figure_bbt = T;
        wrong = call(figure_bbt, "fault", text);
        if (truthy(wrong)) {
          return wrong;
        }
        return "Ch\u01b0a l\u1eadp \u0111\u01b0\u1ee3c b\u1ea3ng bi\u1ebfn thi\u00ean cho h\u00e0m s\u1ed1 n\u00e0y. Em ghi m\u1ed9t h\u00e0m s\u1ed1 c\u00f3 s\u1ed1 c\u1ee5 th\u1ec3, \u0111a th\u1ee9c ho\u1eb7c ph\u00e2n th\u1ee9c, v\u00ed d\u1ee5: B\u1ea3ng bi\u1ebfn thi\u00ean y = x^3 - 3x + 1; ho\u1eb7c ghi ba h\u00e0ng: x: -\u221e -1 0 1 +\u221e; f'(x): - 0 + 0 - 0 +; f(x): +\u221e 2 3 2 +\u221e.";
      }
      if ((k === "bars")) {
        return "Em ghi r\u00f5 s\u1ed1 li\u1ec7u cho s\u01a1 \u0111\u1ed3 \u0111o\u1ea1n th\u1eb3ng, v\u00ed d\u1ee5: S\u01a1 \u0111\u1ed3 \u0111o\u1ea1n th\u1eb3ng: s\u1ed1 l\u1edbn g\u1ea5p 3 l\u1ea7n s\u1ed1 b\u00e9, t\u1ed5ng l\u00e0 48.";
      }
      if ((k === "venn")) {
        return "Ch\u01b0a \u0111\u1ecdc \u0111\u01b0\u1ee3c s\u1ed1 li\u1ec7u, ho\u1eb7c s\u1ed1 li\u1ec7u m\u00e2u thu\u1eabn. Em ghi v\u00ed d\u1ee5: S\u01a1 \u0111\u1ed3 Ven l\u1edbp 40 b\u1ea1n: 25 b\u1ea1n th\u00edch To\u00e1n, 20 b\u1ea1n th\u00edch V\u0103n, 10 b\u1ea1n th\u00edch c\u1ea3 hai; ho\u1eb7c A = {1; 2; 3}, B = {2; 3; 4}.";
      }
      if ((k === "spread")) {
        return "Ch\u01b0a \u0111\u1ecdc \u0111\u01b0\u1ee3c d\u00e3y s\u1ed1 li\u1ec7u. Em ghi t\u1eeb 5 s\u1ed1 tr\u1edf l\u00ean, c\u00e1ch nhau b\u1eb1ng d\u1ea5u ph\u1ea9y v\u00e0 kho\u1ea3ng tr\u1eafng, v\u00ed d\u1ee5: Bi\u1ec3u \u0111\u1ed3 h\u1ed9p: 3, 5, 7, 8, 9, 11; Bi\u1ec3u \u0111\u1ed3 th\u00e2n l\u00e1: 12, 15, 21, 24, 30.";
      }
      prime = ((k === "tree") ? re.search("(?:ph\u00e2n\\s*t\u00edch|s\u1ed1)\\s+(?:s\u1ed1\\s+)?(\\d{1,5})\\b.*(?:th\u1eeba\\s*s\u1ed1|nguy\u00ean\\s*t\u1ed1)", str(or(text, () => "")), "i") : null);
      if (truthy(and(prime, () => and((num(Math.trunc(pyfloat(call(prime, "group", 1)))) > num(1)), () => iter(comp(range(2, add(Math.trunc(pyfloat(math.sqrt(pyfloat(call(prime, "group", 1))))), 1)), function (p, out) { out.push(mod(Math.trunc(pyfloat(call(prime, "group", 1))), p)); })).every(truthy))))) {
        return add(call(prime, "group", 1), " l\u00e0 s\u1ed1 nguy\u00ean t\u1ed1 n\u00ean kh\u00f4ng ph\u00e2n t\u00edch th\u00eam \u0111\u01b0\u1ee3c, kh\u00f4ng c\u00f3 s\u01a1 \u0111\u1ed3 c\u00e2y.");
      }
      if ((k === "tree")) {
        return "Em ghi r\u00f5 cho s\u01a1 \u0111\u1ed3 c\u00e2y, v\u00ed d\u1ee5: S\u01a1 \u0111\u1ed3 c\u00e2y gieo \u0111\u1ed3ng xu 3 l\u1ea7n; S\u01a1 \u0111\u1ed3 c\u00e2y ch\u1ecdn 3 \u00e1o v\u00e0 2 qu\u1ea7n; S\u01a1 \u0111\u1ed3 c\u00e2y ph\u00e2n t\u00edch 60 ra th\u1eeba s\u1ed1 nguy\u00ean t\u1ed1.";
      }
      if ((num(iter(re.findall("(?:^|[.;\\n]\\s*|\\s)B\\u00e0i\\s*\\d+\\s*[:.)]", str(or(text, () => "")))).length) > num(1))) {
        return "\u0110\u1ec1 c\u00f3 nhi\u1ec1u b\u00e0i. Em g\u1eedi t\u1eebng b\u00e0i m\u1ed9t, m\u1ed7i b\u00e0i m\u1ed9t h\u00ecnh.";
      }
      figure_extra = X;
      return or(call(figure_extra, "lost", text), () => or(call(figure_chart, "repeated", text), () => or(call(figure_sets, "fault", call(figure_more, "plain", text)), () => or(call(figure_plot, "fault", text), () => call(figure_rules, "impossible", text)))));
    }
    function _scene(w, h, items) {
      return new Map([["points", new Map([])], ["segments", []], ["polygons", []], ["circles", []], ["right_angles", []], ["labels", []], ["arcs", []], ["curves", []], ["axes", null], ["parallel", []], ["equal", []], ["exact", true], ["solid", true], ["chart", new Map([["form", "diagram"], ["w", w], ["h", h], ["items", items]])]]);
    }
    function _line(x1, y1, x2, y2, color, width, dash) {
      return ["line", pyfloat(x1), pyfloat(y1), pyfloat(x2), pyfloat(y2), color, pyfloat(width), dash];
    }
    function _text(x, y, size, t, anchor = "middle", color = "#1f2a44") {
      return ["text", pyfloat(x), pyfloat(y), pyfloat(size), t, anchor, color];
    }
    function svg(chart) {
      let figure_chart, fmt, esc, w, h, out_, it;
      figure_chart = C;
      [fmt, esc] = iter([figure_chart._fmt, figure_chart._esc]);
      [w, h] = iter([fmt(at(chart, "w")), fmt(at(chart, "h"))]);
      out_ = [mod("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 %s %s\" width=\"%s\" height=\"%s\" role=\"img\">", [w, h, w, h]), mod("<rect width=\"%s\" height=\"%s\" fill=\"#ffffff\"/>", [w, h])];
      for (const it135 of iter(at(chart, "items")).slice()) {
        it = it135;
        if ((at(it, 0) === "line")) {
          call(out_, "append", mod("<line x1=\"%s\" y1=\"%s\" x2=\"%s\" y2=\"%s\" stroke=\"%s\" stroke-width=\"%s\" stroke-linecap=\"round\"%s/>", [fmt(at(it, 1)), fmt(at(it, 2)), fmt(at(it, 3)), fmt(at(it, 4)), at(it, 5), fmt(at(it, 6)), (truthy(at(it, 7)) ? " stroke-dasharray=\"5 4\"" : "")]));
        } else {
          if ((at(it, 0) === "text")) {
            call(out_, "append", mod("<text x=\"%s\" y=\"%s\" font-size=\"%s\" text-anchor=\"%s\" fill=\"%s\" font-family=\"Arial, sans-serif\">%s</text>", [fmt(at(it, 1)), fmt(at(it, 2)), fmt(at(it, 3)), at(it, 5), at(it, 6), esc(at(it, 4))]));
          } else {
            if ((at(it, 0) === "poly")) {
              call(out_, "append", mod("<polygon points=\"%s\" fill=\"%s\" stroke=\"%s\" stroke-width=\"1.6\" stroke-linejoin=\"round\"/>", [call(" ", "join", comp(at(it, 1), function (p, out) { out.push(mod("%s,%s", [fmt(at(p, 0)), fmt(at(p, 1))])); })), at(it, 2), at(it, 3)]));
            } else {
              call(out_, "append", mod("<circle cx=\"%s\" cy=\"%s\" r=\"%s\" fill=\"%s\" fill-opacity=\"%s\" stroke=\"%s\" stroke-width=\"2\"/>", [fmt(at(it, 1)), fmt(at(it, 2)), fmt(at(it, 3)), at(it, 4), fmt(at(it, 5)), at(it, 6)]));
            }
          }
        }
      }
      return add(call("", "join", out_), "</svg>");
    }
    function _num(s) {
      return pyfloat(call(s, "replace", ",", "."));
    }
    function _show(v) {
      let figure_chart;
      figure_chart = C;
      return call(call(figure_chart, "_fmt", v), "replace", ".", ",");
    }
    function _who(s, default_) {
      let t, words;
      t = re.sub("^.*(?:bi\u1ebft r\u1eb1ng|bi\u1ebft|r\u1eb1ng|c\u1ee7a|th\u00ec|v\u00e0|s\u01a1 \u0111\u1ed3 \u0111o\u1ea1n th\u1eb3ng)\\s+", "", call(str(or(s, () => "")), "strip"), "i");
      t = call(re.sub("^(?:c\u00f3|l\u00e0|b\u1eb1ng)\\s+|\\s+(?:c\u00f3|l\u00e0|nhi\u1ec1u|s\u1ed1)$", "", call(t, "strip"), "i"), "strip");
      words = re.findall("\\S+", t);
      if ((!truthy(words) || (num(iter(words).length) > num(4)))) {
        return default_;
      }
      return add(call(slice(t, null, 1), "upper"), slice(t, 1, null));
    }
    function _bars(text) {
      let figure_chart, before, t, total, diff, big, small, a, b, gap, times, part, ratio, less, more, word, items, direct, low, is_big, k, width, u, lo, hi, x;
      figure_chart = C;
      before = re.sub("\\s*(?:em\\s+)?(?:h\u00e3y\\s+)?(?:v\u1ebd\\s+)?(?:t\u00f3m\\s+t\u1eaft\\s+b\u1eb1ng\\s+)?s\u01a1\\s*\u0111\u1ed3[\\s\\S]*$", "", call(figure_chart, "_clean", text), "i");
      t = re.sub("^.*?s\u01a1\\s*\u0111\u1ed3\\s*(?:\u0111o\u1ea1n\\s*th\u1eb3ng)?\\s*(?:cho\\s+b\u00e0i\\s+to\u00e1n|b\u00e0i\\s+to\u00e1n|bi\u1ec3u\\s+di\u1ec5n)?\\s*[:,]?\\s*", "", call(figure_chart, "_clean", text), "i");
      if (truthy(and(!truthy(re.search("\\d", t)), () => re.search("\\d", before)))) {
        t = before;
      }
      t = re.sub("(s\u1ed1\\s+l\u1edbn)\\s+h\u01a1n\\s+(s\u1ed1\\s+b\u00e9)", "\\1 nhi\u1ec1u h\u01a1n \\2", t, "i");
      t = re.sub("(s\u1ed1\\s+b\u00e9)\\s+h\u01a1n\\s+(s\u1ed1\\s+l\u1edbn)", "\\1 \u00edt h\u01a1n \\2", t, "i");
      t = re.sub("b\u1eb1ng\\s+(?:m\u1ed9t\\s+|1\\s+)?n\u1eeda\\b", "b\u1eb1ng 1/2", t, "i");
      t = re.sub("\\bm\u1ed9t\\s+ph\u1ea7n\\s+(hai|ba|t\u01b0|b\u1ed1n|n\u0103m|s\u00e1u)\\b", function (m) { return add("1/", at(new Map([["hai", "2"], ["ba", "3"], ["t\u01b0", "4"], ["b\u1ed1n", "4"], ["n\u0103m", "5"], ["s\u00e1u", "6"]]), call(call(m, "group", 1), "lower"))); }, t, "i");
      total = re.search(add(add(add("(?:t\u1ed5ng|c\u1ea3 hai|t\u1ea5t c\u1ea3|n\u1eeda chu vi|hai\\s+\\S+\\s+c\u00f3)", "[^\\d.;?]{0,45}?("), _N), ")(?!\\s*[/:]\\s*\\d)"), t, "i");
      diff = re.search(add(add("hi\u1ec7u[^\\d.;?]{0,45}?(", _N), ")(?!\\s*[/:]\\s*\\d)"), t, "i");
      [big, small, a, b, gap] = iter(["S\u1ed1 l\u1edbn", "S\u1ed1 b\u00e9", 0.0, 0.0, 0.0]);
      times = re.search(add(add(add(add("(", _W), "{1,40}?)\\s+(?:g\u1ea5p|b\u1eb1ng)\\s+(\\d+|\u0111\u00f4i|hai|ba|b\u1ed1n|n\u0103m|s\u00e1u)\\s*(?:l\u1ea7n\\s+)?(?!/)("), _W), "{2,40})"), t, "i");
      part = re.search(add(add(add(add("(", _W), "{1,40}?)\\s+b\u1eb1ng\\s+(\\d+)\\s*/\\s*(\\d+)\\s+("), _W), "{2,40})"), t, "i");
      ratio = re.search("t[\u1ec9\u1ef7]\\s*s\u1ed1[^\\d]{0,60}(\\d+)\\s*[/:]\\s*(\\d+)", t, "i");
      less = re.search(add(add(add(add(add(add("(", _W), "{1,40}?)\\s+(?:c\u00f3\\s+|\u0111\u01b0\u1ee3c\\s+|l\u00e0\\s+)?(?:\u00edt\\s+h\u01a1n|b\u00e9\\s+h\u01a1n|nh\u1ecf\\s+h\u01a1n|ng\u1eafn\\s+h\u01a1n|nh\u1eb9\\s+h\u01a1n|th\u1ea5p\\s+h\u01a1n|k\u00e9m)\\s+("), _W), "{2,30}?)\\s+(?:l\u00e0\\s+)?("), _N), ")"), t, "i");
      more = (truthy(less) ? null : re.search(add(add(add(add(add(add("(", _W), "{1,40}?)\\s+(?:nhi\u1ec1u\\s+h\u01a1n|l\u1edbn\\s+h\u01a1n|d\u00e0i\\s+h\u01a1n|n\u1eb7ng\\s+h\u01a1n|cao\\s+h\u01a1n|h\u01a1n)\\s+("), _W), "{2,30}?)\\s+(?:l\u00e0\\s+)?("), _N), ")"), t, "i"));
      if (truthy(part)) {
        [a, b] = iter([pyfloat(call(part, "group", 2)), pyfloat(call(part, "group", 3))]);
        [big, small] = iter([_who(call(part, "group", 1), "S\u1ed1 th\u1ee9 nh\u1ea5t"), _who(call(part, "group", 4), "S\u1ed1 th\u1ee9 hai")]);
      } else {
        if (truthy(ratio)) {
          [a, b] = iter([pyfloat(call(ratio, "group", 1)), pyfloat(call(ratio, "group", 2))]);
          [big, small] = iter(((num(a) < num(b)) ? ["S\u1ed1 b\u00e9", "S\u1ed1 l\u1edbn"] : ["S\u1ed1 l\u1edbn", "S\u1ed1 b\u00e9"]));
        } else {
          if (truthy(and(times, () => re.search("g\u1ea5p|l\u1ea7n", call(times, "group", 0), "i")))) {
            word = call(call(times, "group", 2), "lower");
            [a, b] = iter([((has(_COUNT, word)) ? pyfloat(at(_COUNT, word)) : pyfloat(word)), 1.0]);
            [big, small] = iter([_who(call(times, "group", 1), big), _who(call(times, "group", 3), small)]);
          }
        }
      }
      if (truthy(and(a, () => and(b, () => ((num(a) > num(20)) || (num(b) > num(20)) || (!eq(a, math.floor(a)))))))) {
        return null;
      }
      if (truthy(more)) {
        gap = _num(call(more, "group", 3));
        if (!truthy(a)) {
          [big, small] = iter([_who(call(more, "group", 1), big), _who(call(more, "group", 2), small)]);
        }
      } else {
        if (truthy(less)) {
          gap = _num(call(less, "group", 3));
          if (!truthy(a)) {
            [big, small] = iter([_who(call(less, "group", 2), big), _who(call(less, "group", 1), small)]);
          }
        } else {
          if (truthy(diff)) {
            gap = _num(call(diff, "group", 1));
          }
        }
      }
      items = [];
      if (!truthy(a)) {
        direct = re.findall(add(add(add(add("(", _W), "{2,30}?)\\s+(?:c\u00f3\\s+|l\u00e0\\s+|\u0111\u01b0\u1ee3c\\s+|:\\s*)("), _N), ")"), t);
        direct = or(comp(direct, function (d, out) { if (!(has([big, small], _who(at(d, 0), "")))) return; out.push(d); }), () => direct);
        if (truthy(and(gap, () => and(direct, () => !truthy(total))))) {
          low = _num(at(at(direct, 0), 1));
          is_big = (eq(_who(at(at(direct, 0), 0), ""), big));
          [a, b] = iter((truthy(is_big) ? [low, sub(low, gap)] : [add(low, gap), low]));
        } else {
          if (truthy(and(gap, () => total))) {
            [a, b] = iter([div(add(_num(call(total, "group", 1)), gap), 2.0), div(sub(_num(call(total, "group", 1)), gap), 2.0)]);
          } else {
            if (truthy(gap)) {
              [a, b] = iter([mul(gap, 2.5), mul(gap, 1.5)]);
            } else {
              return null;
            }
          }
        }
        if ((num(b) <= num(0))) {
          return null;
        }
        k = div(300.0, a);
        items = add(_bar(20.0, big, mul(a, k), 1), _bar(80.0, small, mul(b, k), 1));
        if (Array.isArray(items)) items.push(...iter([_line(add(130, mul(b, k)), 88, add(130, mul(b, k)), 34, SOFT, 1.2, true), _text(add(130, mul(div(add(a, b), 2.0), k)), 58, 15, _show(gap))]));
        else items = add(items, [_line(add(130, mul(b, k)), 88, add(130, mul(b, k)), 34, SOFT, 1.2, true), _text(add(130, mul(div(add(a, b), 2.0), k)), 58, 15, _show(gap))]);
        if (Array.isArray(items)) items.push(...iter(_dim(add(130, mul(b, k)), add(130, mul(a, k)), 42.0)));
        else items = add(items, _dim(add(130, mul(b, k)), add(130, mul(a, k)), 42.0));
        if (truthy(and(direct, () => !truthy(total)))) {
          call(items, "append", _text(add(130, div(mul(((eq(_who(at(at(direct, 0), 0), ""), big)) ? a : b), k), 2.0)), ((eq(_who(at(at(direct, 0), 0), ""), big)) ? 16 : 76), 15, _show(_num(at(at(direct, 0), 1)))));
        }
        width = add(130, mul(a, k));
      } else {
        u = div(300.0, pick([a, b], null, 1, undefined));
        items = add(_bar(20.0, big, mul(a, u), Math.trunc(pyfloat(a))), _bar(80.0, small, mul(b, u), Math.trunc(pyfloat(b))));
        width = 430.0;
        if (truthy(and(gap, () => (!eq(a, b))))) {
          [lo, hi] = iter([mul(pick([a, b], null, -1, undefined), u), mul(pick([a, b], null, 1, undefined), u)]);
          if (Array.isArray(items)) items.push(...iter(_dim(add(130, lo), add(130, hi), 42.0)));
          else items = add(items, _dim(add(130, lo), add(130, hi), 42.0));
          call(items, "append", _text(add(130, div(add(lo, hi), 2.0)), 58, 15, _show(gap)));
        }
      }
      if (truthy(total)) {
        x = add(width, 14);
        if (Array.isArray(items)) items.push(...iter([_line(x, 24, add(x, 8), 24, INK, 1.4, false), _line(add(x, 8), 24, add(x, 8), 88, INK, 1.4, false), _line(x, 88, add(x, 8), 88, INK, 1.4, false), _text(add(x, 16), 61, 15, _show(_num(call(total, "group", 1))), "start")]));
        else items = add(items, [_line(x, 24, add(x, 8), 24, INK, 1.4, false), _line(add(x, 8), 24, add(x, 8), 88, INK, 1.4, false), _line(x, 88, add(x, 8), 88, INK, 1.4, false), _text(add(x, 16), 61, 15, _show(_num(call(total, "group", 1))), "start")]);
      }
      return _scene(500.0, 112.0, items);
    }
    function _bar(y, name, size, parts) {
      let out_, i, x;
      out_ = [_text(120, add(y, 9), 14, name, "end"), _line(130, add(y, 4), add(130, size), add(y, 4), BLUE, 3, false)];
      for (const it252 of iter(range(add(parts, 1))).slice()) {
        i = it252;
        x = add(130, div(mul(size, i), parts));
        call(out_, "append", _line(x, sub(y, 3), x, add(y, 11), INK, 1.6, false));
      }
      return out_;
    }
    function _dim(x1, x2, y) {
      return [_line(x1, y, x2, y, SOFT, 1.2, false), _line(x1, sub(y, 4), x1, add(y, 4), SOFT, 1.2, false), _line(x2, sub(y, 4), x2, add(y, 4), SOFT, 1.2, false)];
    }
    function _venn(text) {
      let figure_chart, t, names, items, i, r, y, sets, got, left, right, both, k, same, likes, na, nb, none, whole, al, bl, n, rest, note;
      figure_chart = C;
      t = call(call(call(figure_chart, "_clean", text), "replace", "\\{", "{"), "replace", "\\}", "}");
      t = re.sub("[A-Z]\\s*[\\u2229\\u222a\\\\]\\s*[A-Z]\\s*=\\s*\\{[^{}]*\\}", " ", t);
      if (truthy(re.search("\\bN\\s*[,;\\u2282]\\s*Z\\s*[,;\\u2282]\\s*Q(?:\\s*(?:[,;\\u2282]|v\u00e0)\\s*R)?\\b", t))) {
        [names, items] = iter([add(["N", "Z", "Q"], (truthy(re.search("\\bR\\b", t)) ? ["R"] : [])), []]);
        for (const it270 of iter(range(iter(names).length)).slice()) {
          i = it270;
          r = add(40.0, mul(34.0, sub(sub(iter(names).length, 1), i)));
          y = add(160.0, mul(34.0, i));
          if (Array.isArray(items)) items.push(...iter([["circle", 200.0, y, r, ((mod(i, 2) === 0) ? BLUE : ORANGE), 0.12, ((mod(i, 2) === 0) ? BLUE : ORANGE)], _text(200, add(sub(y, r), 21), 15, at(names, sub(sub(iter(names).length, 1), i)))]));
          else items = add(items, [["circle", 200.0, y, r, ((mod(i, 2) === 0) ? BLUE : ORANGE), 0.12, ((mod(i, 2) === 0) ? BLUE : ORANGE)], _text(200, add(sub(y, r), 21), 15, at(names, sub(sub(iter(names).length, 1), i)))]);
        }
        return _scene(400.0, 320.0, items);
      }
      sets = re.findall("([A-Z])\\s*=\\s*\\{([^{}]+)\\}", t);
      if (((iter(sets).length === 3) && !truthy(re.search("\\.\\.\\.|\u2026|\\|", add(add(at(at(sets, 0), 1), at(at(sets, 1), 1)), at(at(sets, 2), 1)))))) {
        return _three_rings(sets);
      }
      if (((iter(sets).length === 2) && !truthy(re.search("\\.\\.\\.|\u2026|\\|", add(at(at(sets, 0), 1), at(at(sets, 1), 1)))))) {
        got = comp(sets, function (s, out) { out.push(comp(call(call(at(s, 1), "replace", ",", ";"), "split", ";"), function (x, out) { if (!truthy(call(x, "strip"))) return; out.push(call(x, "strip")); })); });
        [left, right] = iter([comp(at(got, 0), function (x, out) { if (!(!has(at(got, 1), x))) return; out.push(x); }), comp(at(got, 1), function (x, out) { if (!(!has(at(got, 0), x))) return; out.push(x); })]);
        both = comp(at(got, 0), function (x, out) { if (!(has(at(got, 1), x))) return; out.push(x); });
        if ((num(pick([iter(left).length, iter(right).length, iter(both).length], null, 1, undefined)) > num(10))) {
          return null;
        }
        if (truthy(and(both, () => !truthy(and(left, () => right))))) {
          k = (truthy(left) ? 0 : 1);
          same = (!truthy(left) && !truthy(right));
          return _nested_rings(add(at(at(sets, k), 0), (truthy(same) ? add(" = ", at(at(sets, sub(1, k)), 0)) : "")), (truthy(same) ? "" : at(at(sets, sub(1, k)), 0)), _stack(or(left, () => right)), _stack(both));
        }
        if (!truthy(both)) {
          return _scene(440.0, 240.0, add(add([["circle", 115.0, 130.0, 88.0, BLUE, 0.16, BLUE], ["circle", 325.0, 130.0, 88.0, ORANGE, 0.16, ORANGE], _text(115, 28, 15, at(at(sets, 0), 0)), _text(325, 28, 15, at(at(sets, 1), 0))], _rows_at(115.0, 130.0, _stack(left))), _rows_at(325.0, 130.0, _stack(right))));
        }
        return _two_rings(at(at(sets, 0), 0), at(at(sets, 1), 0), _stack(left), _stack(both), _stack(right), "");
      }
      likes = re.findall(add(add(add(add("(", _N), ")\\s+(?:h\u1ecdc sinh|b\u1ea1n|em|ng\u01b0\u1eddi|hs)?\\s*(?:th\u00edch|gi\u1ecfi|bi\u1ebft|ch\u01a1i|h\u1ecdc(?!\\s+sinh)|tham gia|\u0111\u0103ng k\u00ed|\u0111\u1ea1t)\\s+(?:ch\u01a1i\\s+|m\u00f4n\\s+|h\u1ecdc\\s+|gi\u1ecfi\\s+|ti\u1ebfng\\s+)*((?!c\u1ea3)"), _W), "{2,25})"), t, "i");
      if ((iter(likes).length !== 2)) {
        return null;
      }
      [na, nb] = iter([_num(at(at(likes, 0), 0)), _num(at(at(likes, 1), 0))]);
      both = re.search(add(add("(", _N), ")\\s+[^\\d,.;]{0,30}?c\u1ea3\\s+(?:hai|2)"), t, "i");
      none = re.search(add(add("(", _N), ")\\s+[^\\d,.;]{0,30}?kh\u00f4ng\\s+[^\\d,.;]{0,25}?(?:n\u00e0o|c\u1ea3)"), t, "i");
      whole = re.search(add(add("(?:l\u1edbp|t\u1ed5ng|c\u00f3|nh\u00f3m)[^\\d.;]{0,20}(", _N), ")\\s+(?:h\u1ecdc sinh|b\u1ea1n|em|ng\u01b0\u1eddi|hs)(?!\\s+(?:th\u00edch|gi\u1ecfi|bi\u1ebft|ch\u01a1i|h\u1ecdc\\s|tham|\u0111\u0103ng|\u0111\u1ea1t|kh\u00f4ng))"), t, "i");
      [al, bl] = iter(comp(likes, function (x, out) { out.push(_who(re.sub("\\s+(?:v\u00e0|c\u00f3|trong).*$", "", at(x, 1)), "")); }));
      n = (truthy(whole) ? _num(call(whole, "group", 1)) : 0.0);
      k = (truthy(both) ? _num(call(both, "group", 1)) : (truthy(and(n, () => none)) ? sub(add(add(na, nb), _num(call(none, "group", 1))), n) : (-1.0)));
      if (truthy(or(and(both, () => or((num(k) > num(na)), () => or((num(k) > num(nb)), () => and(n, () => (num(sub(add(na, nb), k)) > num(n)))))), () => and(!truthy(both), () => and(n, () => and(none, () => (num(k) < num(0)))))))) {
        return null;
      }
      if ((num(k) < num(0))) {
        return _two_rings(mod("%s: %s", [al, _show(na)]), mod("%s: %s", [bl, _show(nb)]), ["?"], ["?"], ["?"], (truthy(n) ? add("T\u1ea5t c\u1ea3: ", _show(n)) : ""));
      }
      rest = (truthy(none) ? _num(call(none, "group", 1)) : (truthy(n) ? add(sub(sub(n, na), nb), k) : (-1.0)));
      note = ((num(rest) >= num(0)) ? add("Kh\u00f4ng thu\u1ed9c hai nh\u00f3m: ", _show(rest)) : "");
      return _two_rings(mod("%s: %s", [al, _show(na)]), mod("%s: %s", [bl, _show(nb)]), [_show(sub(na, k))], [_show(k)], [_show(sub(nb, k))], note);
    }
    function _stack(xs) {
      return comp(range(0, iter(xs).length, 3), function (i, out) { out.push(call("; ", "join", slice(xs, i, add(i, 3)))); });
    }
    function _rows_at(x, y, rows) {
      return comp(range(iter(rows).length), function (i, out) { out.push(_text(x, add(add(y, 5), mul(20, sub(i, div(sub(iter(rows).length, 1), 2.0)))), 16, at(rows, i))); });
    }
    function _nested_rings(outer, inner, out_, both) {
      let items;
      items = [["circle", 220.0, 145.0, 118.0, BLUE, 0.16, BLUE], _text(118, 40, 15, outer)];
      if (!truthy(inner)) {
        return _scene(440.0, 280.0, add(items, _rows_at(220.0, 145.0, both)));
      }
      if (Array.isArray(items)) items.push(...iter([["circle", 265.0, 155.0, 62.0, ORANGE, 0.16, ORANGE], _text(265, 88, 15, inner)]));
      else items = add(items, [["circle", 265.0, 155.0, 62.0, ORANGE, 0.16, ORANGE], _text(265, 88, 15, inner)]);
      return _scene(440.0, 280.0, add(add(items, _rows_at(152.0, 150.0, out_)), _rows_at(265.0, 155.0, both)));
    }
    function _three_rings(sets) {
      let got, spots, parts, seen, g, x, key_, items, k, w;
      got = comp(sets, function (s, out) { out.push(comp(call(call(at(s, 1), "replace", ",", ";"), "split", ";"), function (x, out) { if (!truthy(call(x, "strip"))) return; out.push(call(x, "strip")); })); });
      spots = new Map([["100", [118.0, 118.0]], ["010", [322.0, 118.0]], ["001", [220.0, 292.0]], ["110", [220.0, 98.0]], ["101", [150.0, 205.0]], ["011", [290.0, 205.0]], ["111", [220.0, 165.0]]]);
      [parts, seen] = iter([new Map([]), []]);
      for (const it333 of iter(got).slice()) {
        g = it333;
        for (const it334 of iter(g).slice()) {
          x = it334;
          if ((has(seen, x))) {
            continue;
          }
          call(seen, "append", x);
          key_ = call("", "join", comp(got, function (q, out) { out.push(((has(q, x)) ? "1" : "0")); }));
          put(parts, key_, add(call(parts, "get", key_, []), [x]));
        }
      }
      if (iter(comp(parts, function (k, out) { out.push((num(iter(at(parts, k)).length) > num(6))); })).some(truthy)) {
        return null;
      }
      items = [["circle", 165.0, 130.0, 100.0, BLUE, 0.16, BLUE], ["circle", 275.0, 130.0, 100.0, ORANGE, 0.16, ORANGE], ["circle", 220.0, 225.0, 100.0, "#1b9e77", 0.16, "#1b9e77"], _text(80, 40, 15, at(at(sets, 0), 0)), _text(360, 40, 15, at(at(sets, 1), 0)), _text(335, 305, 15, at(at(sets, 2), 0))];
      for (const it345 of iter(["100", "010", "001", "110", "101", "011", "111"]).slice()) {
        k = it345;
        if ((has(parts, k))) {
          w = ((has(["110", "101", "011", "111"], k)) ? 2 : 3);
          if (Array.isArray(items)) items.push(...iter(_rows_at(at(at(spots, k), 0), at(at(spots, k), 1), comp(range(0, iter(at(parts, k)).length, w), function (i, out) { out.push(call("; ", "join", slice(at(parts, k), i, add(i, w)))); }))));
          else items = add(items, _rows_at(at(at(spots, k), 0), at(at(spots, k), 1), comp(range(0, iter(at(parts, k)).length, w), function (i, out) { out.push(call("; ", "join", slice(at(parts, k), i, add(i, w)))); })));
        }
      }
      return _scene(440.0, 335.0, items);
    }
    function _two_rings(la, lb, left, both, right, note) {
      let items, x, rows, i;
      items = [["circle", 165.0, 140.0, 95.0, BLUE, 0.16, BLUE], ["circle", 275.0, 140.0, 95.0, ORANGE, 0.16, ORANGE], _text(130, 30, 15, la), _text(310, 30, 15, lb)];
      for (const it355 of iter([[120.0, left], [220.0, both], [320.0, right]]).slice()) {
        [x, rows] = iter(it355);
        for (const it356 of iter(range(iter(rows).length)).slice()) {
          i = it356;
          call(items, "append", _text(x, add(145, mul(20, sub(i, div(sub(iter(rows).length, 1), 2.0)))), 16, at(rows, i)));
        }
      }
      if (truthy(note)) {
        call(items, "append", _text(220, 260, 14, note));
      }
      return _scene(440.0, (truthy(note) ? 270.0 : 246.0), items);
    }
    function _tree(text) {
      let figure_chart, figure_data, t, said, m, digits, levels, dice, near, n, word, k, face, c, noun, name, leaves, lv, paths;
      figure_chart = C;
      figure_data = J;
      t = call(figure_chart, "_clean", text);
      said = call(figure_data, "paths", t);
      if (truthy(said)) {
        return _draw_paths(said);
      }
      m = re.search("(?:ph\u00e2n t\u00edch|s\u1ed1)\\s+(?:s\u1ed1\\s+)?(\\d{1,5})\\b.*(?:th\u1eeba s\u1ed1|nguy\u00ean t\u1ed1)", t, "i");
      if (truthy(m)) {
        return _factor_tree(Math.trunc(pyfloat(call(m, "group", 1))));
      }
      digits = _digit_paths(t);
      if ((digits !== null)) {
        return (truthy(digits) ? _draw_paths(digits) : null);
      }
      [levels, dice] = iter([[], re.search("x[\u00fau]c\\s*x[\u1eaf\u0103]c|s\u00fac\\s*s\u1eafc", t, "i")]);
      if (truthy(or(dice, () => re.search("\u0111\u1ed3ng xu", t, "i")))) {
        for (const it379 of iter(re.finditer("\u0111\u1ed3ng xu|x[\u00fau]c\\s*x[\u1eaf\u0103]c|s\u00fac\\s*s\u1eafc", t, "i")).slice()) {
          m = it379;
          near = slice(t, pick([0, sub(call(m, "start"), 28)], null, 1, undefined), add(call(m, "end"), 28));
          n = re.search("(\\d|hai|ba|b\u1ed1n)\\s+(?:l\u1ea7n|\u0111\u1ed3ng|con)", (truthy(dice) ? near : t), "i");
          word = (truthy(n) ? call(call(n, "group", 1), "lower") : "1");
          k = ((has(_COUNT, word)) ? at(_COUNT, word) : Math.trunc(pyfloat(word)));
          if (!((num(1) <= num(k) && num(k) <= num(4)))) {
            return null;
          }
          face = ((call(call(m, "group", 0), "lower") === "\u0111\u1ed3ng xu") ? ["S", "N"] : ["1", "2", "3", "4", "5", "6"]);
          if (iter(comp(levels, function (lv, out) { out.push((eq(lv, face))); })).some(truthy)) {
            continue;
          }
          if (Array.isArray(levels)) levels.push(...iter(comp(range(k), function (_i, out) { out.push(face); })));
          else levels = add(levels, comp(range(k), function (_i, out) { out.push(face); }));
        }
      } else {
        for (const it391 of iter(re.findall(add(add("(\\d+)\\s+(?:c\u00e1i\\s+|chi\u1ebfc\\s+|lo\u1ea1i\\s+|m\u00f3n\\s+|con\\s+\u0111\u01b0\u1eddng\\s+)?(", _W), "{2,18}?)(?=\\s+(?:v\u00e0|kh\u00e1c|\u0111\u1ec3|v\u1edbi|t\u1eeb)\\b|[,.;:?!]|$)"), t)).slice()) {
          [c, noun] = iter(it391);
          name = call(noun, "strip");
          call(levels, "append", comp(range(Math.trunc(pyfloat(c))), function (i, out) { out.push(mod("%s %d", [name, add(i, 1)])); }));
        }
      }
      leaves = 1;
      for (const it395 of iter(levels).slice()) {
        lv = it395;
        leaves = mul(leaves, iter(lv).length);
      }
      if ((!truthy(levels) || (num(leaves) < num(2)) || (num(leaves) > num((truthy(dice) ? 36 : 24))) || (num(pick(comp(levels, function (lv, out) { out.push(iter(lv).length); }), null, -1, undefined)) < num(1)) || (num(iter(levels).length) > num(4)))) {
        return null;
      }
      paths = [[]];
      for (const it400 of iter(levels).slice()) {
        lv = it400;
        paths = comp(paths, function (p, out) { iter(lv).forEach(function (name) { out.push(add(p, [name])); }); });
      }
      return _draw_paths(paths);
    }
    function _draw_paths(paths) {
      let leaves, deep, long, step_, high, items, spots, d, i, key_, j, parent, x, y;
      [leaves, deep] = iter([iter(paths).length, pick(comp(paths, function (p, out) { out.push(iter(p).length); }), null, 1, undefined)]);
      long = pick(comp(paths, function (p, out) { iter(p).forEach(function (x) { out.push(iter(x).length); }); }), null, 1, undefined);
      [step_, high] = iter([pick([div(420.0, deep), add(56.0, mul(7.4, long))], null, 1, undefined), pick([26.0, pick([40.0, div(200.0, leaves)], null, -1, undefined)], null, 1, undefined)]);
      [items, spots] = iter([[], new Map([["", [20.0, add(div(mul(high, leaves), 2.0), 10)]]])]);
      for (const it411 of iter(range(deep)).slice()) {
        d = it411;
        i = 0;
        while ((num(i) < num(leaves))) {
          if ((num(iter(at(paths, i)).length) <= num(d))) {
            i = add(i, 1);
            continue;
          }
          [key_, j] = iter([call("|", "join", slice(at(paths, i), null, add(d, 1))), i]);
          while (((num(j) < num(leaves)) && (eq(call("|", "join", slice(at(paths, j), null, add(d, 1))), key_)))) {
            j = add(j, 1);
          }
          parent = at(spots, call("|", "join", slice(at(paths, i), null, d)));
          [x, y] = iter([add(20.0, mul(step_, add(d, 1))), add(10, div(mul(high, add(i, j)), 2.0))]);
          call(items, "append", _line(at(parent, 0), at(parent, 1), sub(x, 36), y, SOFT, 1.3, false));
          call(items, "append", _text(sub(x, 32), add(y, 5), 14, at(at(paths, i), d), "start"));
          put(spots, key_, [(((num(d) < num(sub(deep, 1))) && (num(iter(at(at(paths, i), d)).length) < num(8))) ? add(x, 28) : add(sub(x, 26), mul(7.4, iter(at(at(paths, i), d)).length))), y]);
          i = j;
        }
      }
      return _scene(add(add(20.0, mul(step_, deep)), pick([60.0, sub(mul(7.4, long), 20.0)], null, 1, undefined)), add(mul(high, leaves), 20), items);
    }
    function _digit_paths(t) {
      let m, tail, word, k, digits, x, apart, paths, d;
      m = re.search("s\u1ed1[^.;:]{0,25}?\\s(\\d|hai|ba|b\u1ed1n)\\s+ch\u1eef\\s+s\u1ed1", t, "i");
      if (!truthy(m)) {
        return null;
      }
      tail = or(re.search("(?:t\u1eeb|b\u1eb1ng|v\u1edbi|d\u00f9ng)\\s+(?:\\S+\\s+){0,4}?(?:ch\u1eef\\s+)?s\u1ed1\\s*:?\\s*((?:\\d\\s*(?:[,;]|v\u00e0)?\\s*){2,10})", slice(t, call(m, "end"), null), "i"), () => re.search("(?:t\u1eeb|v\u1edbi|cho|d\u00f9ng)\\s+(?:\\S+\\s+){0,4}?s\u1ed1\\s*:?\\s*((?:\\d\\s*(?:[,;]|v\u00e0)?\\s*){2,10})", slice(t, null, call(m, "start")), "i"));
      if (!truthy(tail)) {
        return [];
      }
      word = call(call(m, "group", 1), "lower");
      [k, digits] = iter([((has(_COUNT, word)) ? at(_COUNT, word) : Math.trunc(pyfloat(word))), []]);
      for (const it440 of iter(re.findall("\\d", call(tail, "group", 1))).slice()) {
        x = it440;
        if ((!has(digits, x))) {
          call(digits, "append", x);
        }
      }
      [apart, paths] = iter([truthy(re.search("kh\u00e1c\\s+nhau", t, "i")), [[]]]);
      for (const it444 of iter(range(k)).slice()) {
        d = it444;
        paths = comp(paths, function (p, out) { iter(digits).forEach(function (x) { if (!(!(((d === 0) && (x === "0"))) && !truthy(and(apart, () => (has(p, x)))))) return; out.push(add(p, [x])); }); });
        if ((num(iter(paths).length) > num(36))) {
          return [];
        }
      }
      return (((num(iter(paths).length) > num(1)) && (num(k) > num(0))) ? paths : []);
    }
    function _factor_tree(n) {
      let items, x, y, p, m, size;
      if ((num(n) < num(4))) {
        return null;
      }
      [items, x, y, p] = iter([[], 200.0, 24.0, 2]);
      call(items, "append", _text(x, y, 17, str(n)));
      [m, size] = iter([n, 0]);
      while ((num(m) > num(1))) {
        while (truthy(mod(m, p))) {
          p = add(p, 1);
        }
        if (((eq(p, m)) || (num(size) > num(14)))) {
          break;
        }
        m = Math.trunc(pyfloat(Math.floor(div(m, p))));
        if (Array.isArray(items)) items.push(...iter([_line(sub(x, 6), add(y, 6), sub(x, 34), add(y, 32), SOFT, 1.3, false), _line(add(x, 6), add(y, 6), add(x, 34), add(y, 32), SOFT, 1.3, false), _text(sub(x, 40), add(y, 48), 17, str(p), "middle", BLUE), _text(add(x, 40), add(y, 48), 17, str(m), "middle", INK)]));
        else items = add(items, [_line(sub(x, 6), add(y, 6), sub(x, 34), add(y, 32), SOFT, 1.3, false), _line(add(x, 6), add(y, 6), add(x, 34), add(y, 32), SOFT, 1.3, false), _text(sub(x, 40), add(y, 48), 17, str(p), "middle", BLUE), _text(add(x, 40), add(y, 48), 17, str(m), "middle", INK)]);
        [x, y, size] = iter([add(x, 40), add(y, 48), add(size, 1)]);
      }
      if ((size === 0)) {
        return null;
      }
      return _scene(pick([400.0, add(x, 60)], null, 1, undefined), add(y, 20), items);
    }
    function _time(low) {
      let m, mins, a, b, v;
      m = re.search("(\\d{1,2})\\s*(?:gi\u1edd|h|:)\\s*(?:(k\u00e9m)\\s*)?(\\d\\s*/\\s*\\d|m\u1ed9t ph\u1ea7n t\u01b0|\\d{1,2}|r\u01b0\u1ee1i)?", low);
      if ((!truthy(m) || (num(Math.trunc(pyfloat(call(m, "group", 1)))) > num(24)))) {
        return null;
      }
      mins = call(m, "group", 3);
      if (truthy(and(mins, () => (has(mins, "/"))))) {
        [a, b] = iter([pyfloat(at(call(mins, "split", "/"), 0)), pyfloat(at(call(mins, "split", "/"), 1))]);
        v = (truthy(and(b, () => (num(a) < num(b)))) ? Math.trunc(pyfloat(math.floor(add(div(mul(60.0, a), b), 0.5)))) : 60);
      } else {
        v = (!truthy(mins) ? 0 : ((mins === "r\u01b0\u1ee1i") ? 30 : ((mins === "m\u1ed9t ph\u1ea7n t\u01b0") ? 15 : Math.trunc(pyfloat(mins)))));
      }
      if ((num(v) > num(59))) {
        return null;
      }
      return [Math.trunc(pyfloat(call(m, "group", 1))), (truthy(call(m, "group", 2)) ? (-num(v)) : v)];
    }
    function _clock(text) {
      let figure_chart, got, total, c, r, items, i, a, k, h, m;
      figure_chart = C;
      got = _time(call(call(figure_chart, "_clean", text), "lower"));
      if (!truthy(got)) {
        return null;
      }
      total = mod(add(mul(at(got, 0), 60), at(got, 1)), 720);
      [c, r] = iter([130.0, 110.0]);
      items = [["circle", c, c, r, "#ffffff", 1.0, INK]];
      for (const it496 of iter(range(60)).slice()) {
        i = it496;
        a = math.radians(mul(6.0, i));
        k = ((mod(i, 5) === 0) ? 12.0 : 6.0);
        call(items, "append", _line(add(c, mul(sub(r, k), math.sin(a))), sub(c, mul(sub(r, k), math.cos(a))), add(c, mul(sub(r, 1), math.sin(a))), sub(c, mul(sub(r, 1), math.cos(a))), INK, ((mod(i, 5) === 0) ? 2 : 1), false));
      }
      for (const it500 of iter(range(1, 13)).slice()) {
        i = it500;
        a = math.radians(mul(30.0, i));
        call(items, "append", _text(add(c, mul(86, math.sin(a))), add(sub(c, mul(86, math.cos(a))), 6), 17, str(i)));
      }
      [h, m] = iter([math.radians(div(total, 2.0)), math.radians(mul(6.0, mod(total, 60)))]);
      call(items, "append", _line(c, c, add(c, mul(50, math.sin(h))), sub(c, mul(50, math.cos(h))), INK, 5, false));
      call(items, "append", _line(c, c, add(c, mul(72, math.sin(m))), sub(c, mul(72, math.cos(m))), BLUE, 3, false));
      call(items, "append", ["circle", c, c, 4.0, INK, 1.0, INK]);
      return _scene(260.0, 260.0, items);
    }
    exports.INK = INK;
    exports.SOFT = SOFT;
    exports.BLUE = BLUE;
    exports.ORANGE = ORANGE;
    exports._N = _N;
    exports._W = _W;
    exports._COUNT = _COUNT;
    exports._SPELL = _SPELL;
    exports.spell = spell;
    exports.kind = kind;
    exports.build = build;
    exports.refuse = refuse;
    exports._scene = _scene;
    exports._line = _line;
    exports._text = _text;
    exports.svg = svg;
    exports._num = _num;
    exports._show = _show;
    exports._who = _who;
    exports._bars = _bars;
    exports._bar = _bar;
    exports._dim = _dim;
    exports._venn = _venn;
    exports._stack = _stack;
    exports._rows_at = _rows_at;
    exports._nested_rings = _nested_rings;
    exports._three_rings = _three_rings;
    exports._two_rings = _two_rings;
    exports._tree = _tree;
    exports._draw_paths = _draw_paths;
    exports._digit_paths = _digit_paths;
    exports._factor_tree = _factor_tree;
    exports._time = _time;
    exports._clock = _clock;
  })(D);

  /* ================ services/answer_check.py ================ */
  (function (exports) {
    let PREFIX, _CHAIN, _MAX_NOTES, _QUOTES_MISTAKE, _N;
    PREFIX = "M\u00e1y t\u00ednh ki\u1ec3m l\u1ea1i:";
    _CHAIN = re.compile("[\\d\\s.,+\\-*/^()=]*=[\\d\\s.,+\\-*/^()=]*");
    _MAX_NOTES = 3;
    function _flat(text) {
      let t, _, a, b;
      text = re.sub("([^\\s\\d]|\\d(?=:\\s)):(?=\\s)", "\\1;", str(or(text, () => "")));
      t = call(call(call(re.sub("^\\s*[-\\u2022]\\s+(?=\\d)", "", call(str(or(text, () => "")), "replace", "$", " ")), "replace", "\\,", " "), "replace", "~", " "), "replace", "\u00a0", " ");
      t = re.sub("^\\s*(?:[-\\u2022]\\s+)?\\**\\s*(?:(?:C\\u00e2u|B\\u00e0i|B\\u01b0\\u1edbc|\\u00dd)\\s*\\d+\\s*[:.)]|\\d{1,2}\\s*[.)](?=\\s)|[a-h]\\))", " ", t);
      t = re.sub("\\\\(?:left|right|displaystyle)(?![a-zA-Z])", " ", t);
      t = re.sub("\\\\(?:text|mathrm)\\s*\\{([^{}]*)\\}", " \\1 ", t);
      t = re.sub("\\d\\s*\\\\[dt]?frac", " ? \\\\frac", t);
      for (const it27 of iter(range(4)).slice()) {
        _ = it27;
        t = re.sub("\\\\[dt]?frac\\s*\\{([^{}]*)\\}\\s*\\{([^{}]*)\\}", "((\\1)/(\\2))", t);
        t = re.sub("\\^\\s*\\{([^{}]*)\\}", "^(\\1)", t);
      }
      t = call(call(call(t, "replace", "\\times", "*"), "replace", "\\cdot", "*"), "replace", "\\div", "/");
      for (const it31 of iter([["\u00d7", "*"], ["\u00b7", "*"], ["\u22c5", "*"], ["\u00f7", "/"], [":", "/"], ["\u2212", "-"], ["\u2013", "-"], ["\u00b2", "^2"], ["\u00b3", "^3"]]).slice()) {
        [a, b] = iter(it31);
        t = call(t, "replace", a, b);
      }
      t = re.sub("\\\\[a-zA-Z]+|[{}\\\\]", " ? ", t);
      for (const it35 of iter(range(3)).slice()) {
        _ = it35;
        t = re.sub("(\\d) (\\d{3})(?!\\d)", "\\1\\2", t);
      }
      return t;
    }
    function _value(side) {
      let figure_more, toks, p, node, v;
      figure_more = M;
      toks = re.findall("\\d+(?:\\.\\d+)?|[-+*/^()]", side);
      if ((!truthy(toks) || (!eq(call("", "join", toks), re.sub("\\s+", "", side))))) {
        return null;
      }
      p = new (figure_more._Parser)(toks);
      try {
        node = call(p, "expr");
      } catch (err) {
        if (!(err instanceof Error)) throw err;
        return null;
      }
      if ((!eq(p.i, iter(toks).length))) {
        return null;
      }
      v = call(figure_more, "value", node, 0.0);
      return (((v !== null) && (num(Math.abs(num(v))) < num(1000000000000.0))) ? v : null);
    }
    function _readings(side) {
      let s, out_;
      s = ((!has(side, ".")) ? re.sub("(\\d),(\\d)", "\\1.\\2", side) : side);
      if (((has(s, ",")) && (has(side, ".")))) {
        s = re.sub("\\.(?=\\d{3}(?!\\d))", "", side);
        return [_value(re.sub("(\\d),(\\d)", "\\1.\\2", s))];
      }
      out_ = [_value(s)];
      if ((has(side, "."))) {
        call(out_, "append", _value(re.sub("\\.(?=\\d{3}(?!\\d))", "", side)));
        call(out_, "append", _value(call(side, "replace", ".", "*")));
      }
      return out_;
    }
    function _rounding(a, b) {
      let plain;
      if ((has(add(a, b), "/"))) {
        return pick([_slack(a), _slack(b)], null, 1, undefined);
      }
      plain = comp([a, b], function (s, out) { if (!truthy(re.match("^\\s*-?\\d+[.,]\\d{2,}\\s*$", s))) return; out.push(s); });
      return pick(add(comp(plain, function (s, out) { out.push(_slack(s)); }), [0.0]), null, 1, undefined);
    }
    function _slack(side) {
      let tail;
      tail = re.findall("\\d[.,](\\d+)", side);
      return (truthy(tail) ? mul(0.5001, math.pow(10.0, (-num(pick(comp(tail, function (x, out) { out.push(iter(x).length); }), null, 1, undefined))))) : 0.0);
    }
    function _same(a, b) {
      let left, right, slack, x, y;
      [left, right] = iter([_readings(a), _readings(b)]);
      if ((iter(comp(slice(left, null, 1), function (v, out) { out.push((v === null)); })).some(truthy) || iter(comp(slice(right, null, 1), function (v, out) { out.push((v === null)); })).some(truthy))) {
        return null;
      }
      slack = _rounding(a, b);
      for (const it90 of iter(left).slice()) {
        x = it90;
        for (const it91 of iter(right).slice()) {
          y = it91;
          if (((x !== null) && (y !== null) && (num(Math.abs(num(sub(x, y)))) <= num(add(slack, mul(1e-09, pick([1.0, Math.abs(num(x)), Math.abs(num(y))], null, 1, undefined))))))) {
            return true;
          }
        }
      }
      return false;
    }
    function _pretty(side) {
      let s;
      s = call(re.sub("\\s+", " ", call(call(side, "replace", "*", " \u00d7 "), "replace", "/", " : ")), "strip");
      s = re.sub("\\((\\d+(?:,\\d+)?)\\)", "\\1", s);
      return re.sub("\\((\\d+) : (\\d+)\\)", "\\1/\\2", s);
    }
    function _number(v) {
      return call(_short(v), "replace", ".", ",");
    }
    function _short(v) {
      let r, whole, part, tail;
      r = math.floor(add(mul(Math.abs(num(v)), 10000), 0.5));
      [whole, part] = iter([math.floor(div(r, 10000)), sub(r, mul(math.floor(div(r, 10000)), 10000))]);
      tail = str(Math.trunc(pyfloat(part)));
      while ((num(iter(tail).length) < num(4))) {
        tail = add("0", tail);
      }
      tail = re.sub("0+$", "", tail);
      return add(add((((num(v) < num(0)) && (num(r) > num(0))) ? "-" : ""), str(Math.trunc(pyfloat(whole)))), (truthy(tail) ? add(".", tail) : ""));
    }
    function arithmetic(answer) {
      let out_, line, t, m, before, after, sides, unit, glued, a, b, one, two, text;
      out_ = add(_spoken(answer), _special(answer));
      for (const it120 of iter(call(str(or(answer, () => "")), "split", "\n")).slice()) {
        line = it120;
        if (truthy(re.search(_QUOTES_MISTAKE, line, "i"))) {
          continue;
        }
        t = _flat(line);
        for (const it124 of iter(call(_CHAIN, "finditer", t)).slice()) {
          m = it124;
          [before, after] = iter([call(slice(t, null, call(m, "start")), "rstrip", " "), slice(t, call(m, "end"), null)]);
          sides = comp(call(call(m, "group", 0), "split", "="), function (s, out) { out.push(call(s, "strip", " .,")); });
          unit = re.search("\\s\\(\\s*$", at(sides, (-1)));
          if (truthy(unit)) {
            put(sides, (-1), slice(at(sides, (-1)), null, call(unit, "start")));
          }
          if (truthy(and(before, () => and(re.search("(?:^|[^A-Za-z\\u00c0-\\u1ef9])[A-Za-z]$|['\\])]$", before), () => (slice(at(sides, 0), null, 1) === "("))))) {
            put(sides, 0, "");
          }
          if (truthy(and(before, () => (at(before, (-1)) === "?")))) {
            put(sides, 0, "");
          }
          if (truthy(or(re.search("\\bgi\\u1edd\\b", line), () => re.match("^\\s*\\(?\\s*(?:d\\u01b0|du |mod)", after, "i")))) {
            continue;
          }
          if (truthy(and(before, () => re.match("^[+*/^)\\-]", at(sides, 0))))) {
            put(sides, 0, "");
          }
          if (truthy(and(before, () => and((slice(t, call(m, "start"), add(call(m, "start"), 1)) !== " "), () => re.search("[^\\s(;,.]$", before))))) {
            put(sides, 0, "");
          }
          if (truthy(and(after, () => re.search("[-+*/^(]$", at(sides, (-1)))))) {
            put(sides, (-1), "");
          }
          glued = and(re.match("^(?:mm|cm|dm|km|kg|ml|ha|m)(?:\\^?[23]|\\u00b2|\\u00b3)?(?![A-Za-z\\u00c0-\\u1ef9\\d])", after), () => or(((slice(after, null, 2) !== "m ") && (slice(after, null, 1) !== "m")), () => or((slice(after, null, 2) === "mm"), () => or((slice(after, null, 2) === "ml"), () => re.search("m\\u00e9t|d\\u00e0i|r\\u1ed9ng|chu vi|di\\u1ec7n t\\u00edch|c\\u1ea1nh|qu\\u00e3ng", str(answer), "i")))));
          if (truthy(glued)) {
            put(sides, (-1), at(sides, (-1)));
          } else {
            if (truthy(and(after, () => and(!truthy(unit), () => and(re.match("^[A-Za-z?\\u221a\\u03c0%\\u00b0]", after), () => !truthy(re.search("\\s$", call(m, "group", 0)))))))) {
              put(sides, (-1), "");
            }
          }
          if (truthy(and(!truthy(glued), () => re.match("^\\s*(?:[xyzab?\\u221a\\u03c0%]|\\u00b0)(?![a-z\\u00c0-\\u1ef9])", after)))) {
            put(sides, (-1), "");
          }
          for (const it151 of iter(zip(sides, slice(sides, 1, null))).slice()) {
            [a, b] = iter(it151);
            if ((!truthy(a) || !truthy(b) || !truthy(or(re.search("\\d\\s*[-+*/^(]|\\)", a), () => re.search("\\d\\s*[-+*/^(]|\\)", b))))) {
              continue;
            }
            if ((_same(a, b) !== false)) {
              continue;
            }
            [one, two] = iter([_pretty(a), _pretty(b)]);
            if (truthy(and(re.match("^-?[\\d.,]+$", two), () => !truthy(re.match("^-?\\d+/\\d+$", one))))) {
              text = add(add(add(add(one, " = "), _number(at(_readings(a), 0))), ", kh\u00f4ng ph\u1ea3i "), two);
            } else {
              if (truthy(and(re.match("^-?[\\d.,]+$", one), () => !truthy(re.match("^-?\\d+/\\d+$", two))))) {
                text = add(add(add(add(two, " = "), _number(at(_readings(b), 0))), ", kh\u00f4ng ph\u1ea3i "), one);
              } else {
                text = add(add(one, " kh\u00f4ng b\u1eb1ng "), two);
              }
            }
            if ((!has(out_, text))) {
              call(out_, "append", text);
            }
          }
        }
      }
      return slice(out_, null, _MAX_NOTES);
    }
    _QUOTES_MISTAKE = "\\bsai\\b|nh\\u1ea7m|kh\\u00f4ng \\u0111\\u00fang|ch\\u01b0a \\u0111\\u00fang|\\u2717|\\u274c|\\u2260|\\b(?:em|con|b\\u1ea1n)\\s+(?:t\\u00ednh|l\\u00e0m|vi\\u1ebft|ghi|ra)\\b";
    _N = "\\d+(?:[.,]\\d+)?";
    function _plain(s) {
      return pyfloat(call(s, "replace", ",", "."));
    }
    function _alone(rx_, t) {
      let out_, m, before;
      out_ = [];
      for (const it182 of iter(re.finditer(rx_, t)).slice()) {
        m = it182;
        before = call(slice(t, null, call(m, "start")), "rstrip", " ");
        if ((!truthy(before) || !truthy(re.search("[\\d.,)\\]+*/^\\u00d7:\\u2212\\u221a}-]$", before)))) {
          call(out_, "append", call(m, "groups"));
        }
      }
      return out_;
    }
    function _special(answer) {
      let out_, line, t, stop, a, b, v, c, k;
      out_ = [];
      for (const it192 of iter(call(str(or(answer, () => "")), "split", "\n")).slice()) {
        line = it192;
        if (truthy(re.search(_QUOTES_MISTAKE, line, "i"))) {
          continue;
        }
        t = call(call(call(call(call(line, "replace", "$", " "), "replace", "\\times", "\u00d7"), "replace", "\\cdot", "\u00d7"), "replace", "\\%", "%"), "replace", "\\,", " ");
        stop = "(?!\\s*[-+*/^\\u00d7:\\u221a!%=<>]|[\\d.,]*\\d|\\s*\\\\|\\s*[a-z](?![a-z]))";
        for (const it197 of iter(_alone(add(add(add(add(add("(?:\\u221a\\s*|\\\\sqrt\\s*)[({]?\\s*(", _N), ")\\s*[)}]?\\s*=\\s*(-?"), _N), ")"), stop), t)).slice()) {
          [a, b] = iter(it197);
          v = math.sqrt(_plain(a));
          if ((num(Math.abs(num(sub(v, _plain(b))))) > num(add(_slack(b), 1e-09)))) {
            call(out_, "append", add(add(add(add(add("\u221a", a), " = "), _number(v)), ", kh\u00f4ng ph\u1ea3i "), b));
          }
        }
        for (const it201 of iter(_alone(add(add(add(add(add(add(add("(", _N), ")\\s*%\\s*(?:\\u00d7|\\*|c\\u1ee7a)\\s*("), _N), ")\\s*(?:=|l\\u00e0|b\\u1eb1ng)\\s*("), _N), ")"), stop), t)).slice()) {
          [a, c, b] = iter(it201);
          v = div(mul(_plain(a), _plain(c)), 100.0);
          if (((num(Math.abs(num(sub(v, _plain(b))))) > num(add(_slack(b), 1e-09))) && (!has(add(add(a, b), c), ".")))) {
            call(out_, "append", add(add(add(add(add(add(a, "% \u00d7 "), c), " = "), _number(v)), ", kh\u00f4ng ph\u1ea3i "), b));
          }
        }
        for (const it205 of iter(_alone(add("(\\d{1,2})!\\s*=\\s*(\\d+)", stop), t)).slice()) {
          [a, b] = iter(it205);
          v = 1.0;
          for (const it207 of iter(range(2, add(Math.trunc(pyfloat(a)), 1))).slice()) {
            k = it207;
            v = mul(v, k);
          }
          if (((num(v) < num(1000000000.0)) && (!eq(v, pyfloat(b))))) {
            call(out_, "append", add(add(add(add(a, "! = "), _number(v)), ", kh\u00f4ng ph\u1ea3i "), b));
          }
        }
      }
      return out_;
    }
    function _spoken(answer) {
      let lines, i, ask, say, a, b;
      lines = comp(call(str(or(answer, () => "")), "split", "\n"), function (x, out) { if (!truthy(call(x, "strip"))) return; out.push(call(x, "strip")); });
      for (const it217 of iter(range(sub(iter(lines).length, 1))).slice()) {
        i = it217;
        ask = re.search("ph\\u00e9p\\s+(?:t\\u00ednh|c\\u1ed9ng|tr\\u1eeb|nh\\u00e2n|chia)\\s*:?\\s*(.+?)[.:]?$", at(lines, i), "i");
        say = re.match("^k\\u1ebft qu\\u1ea3(?:\\s+(?:c\\u1ee7a\\s+)?ph\\u00e9p\\s+\\S+)?\\s+(?:l\\u00e0|b\\u1eb1ng)\\s+(.+?)\\.?$", at(lines, add(i, 1)), "i");
        if ((!truthy(ask) || !truthy(say) || (has(call(ask, "group", 1), "=")))) {
          continue;
        }
        [a, b] = iter([call(_flat(call(ask, "group", 1)), "strip", " "), call(_flat(call(say, "group", 1)), "strip", " ")]);
        if (truthy(and(re.match("^[\\d\\s.,+\\-*/^()]+$", a), () => and(re.search("\\d\\s*[-+*/]\\s*\\d", a), () => and(re.match("^-?[\\d., ]*\\d$", b), () => (_same(a, b) === false)))))) {
          return [add(add(add(add(_pretty(a), " = "), _number(at(_readings(a), 0))), ", kh\u00f4ng ph\u1ea3i "), b)];
        }
      }
      return [];
    }
    function _roots_said(answer) {
      let figure_more, said, body, cells, lines, line, t, vals, toks, at_, i, stop, node, v, sure;
      figure_more = M;
      said = comp(call(str(or(answer, () => "")), "split", "\n"), function (x, out) { if (!truthy(re.search("\\bS\\s*=\\s*\\\\?\\{", x))) return; out.push(x); });
      if (truthy(said)) {
        body = re.search("\\bS\\s*=\\s*\\\\?\\{([^{}]*)\\}", call(at(said, (-1)), "replace", "\\}", "}"));
        cells = (truthy(body) ? comp(call(call(body, "group", 1), "split", ";"), function (c, out) { out.push(call(c, "strip")); }) : []);
        if (truthy(and(cells, () => iter(comp(cells, function (c, out) { out.push(re.match("^-?\\d+(?:,\\d+)?$", c)); })).every(truthy)))) {
          return [comp(cells, function (c, out) { out.push(_plain(c)); }), _slack(at(cells, 0)), true];
        }
      }
      lines = comp(call(str(or(answer, () => "")), "split", "\n"), function (x, out) { if (!truthy(re.search("x[^a-z]{0,8}=", x))) return; out.push(x); });
      for (const it238 of iter(iter(slice(lines, pick([0, sub(iter(lines).length, 3)], null, 1, undefined), null)).slice().reverse()).slice()) {
        line = it238;
        t = re.sub("x\\s*_\\s*\\{?\\s*\\d\\s*\\}?|x[\\u2081\\u2082\\u2083]", "x", line);
        vals = [];
        for (const it241 of iter(call(figure_more, "runs", t)).slice()) {
          toks = it241;
          at_ = comp(iter(toks).map((v, i) => [i, v]), function ([i, k], out) { if (!(k === "=")) return; out.push(i); });
          for (const it243 of iter(at_).slice()) {
            i = it243;
            if (((at(toks, pick([0, sub(i, 1)], null, 1, undefined)) !== "x") || ((num(i) > num(1)) && (!has(["="], at(toks, sub(i, 2))))))) {
              continue;
            }
            stop = ((l) => l.length ? l[0] : iter(toks).length)(comp(at_, function (k, out) { if (!(num(k) > num(i))) return; out.push(k); }));
            node = call(figure_more, "parse", slice(toks, add(i, 1), stop));
            if (((node !== null) && !truthy(call(figure_more, "uses", node, ["x", "y"])))) {
              v = call(figure_more, "value", node, 0.0);
              if ((v !== null)) {
                call(vals, "append", v);
              }
            }
          }
        }
        if (truthy(vals)) {
          sure = and(re.search("v\\u1eady|\\u0111\\u00e1p s\\u1ed1|nghi\\u1ec7m", line, "i"), () => !truthy(re.search("lo\\u1ea1i|kh\\u00f4ng", line, "i")));
          return [vals, _slack(line), truthy(sure)];
        }
      }
      return [[], 0.0, false];
    }
    function equation(question, answer) {
      let figure_more, q, found, toks, at_, left, right, values, slack, sure, bad, good, v, a, b, ends, move;
      figure_more = M;
      q = re.sub("([\\dx)])(?:\\s+[:\\u00f7]\\s*|[:\\u00f7])(?=[\\dx(])", "\\1 / ", str(or(question, () => "")));
      if (truthy(or(!truthy(re.search("gi\\u1ea3i|\\bgiai\\b|t(?:\\u00ec|i)m\\s+\\$?\\s*x|nghi(?:\\u1ec7|e)m|ph(?:\\u01b0\\u01a1|uo)ng tr(?:\\u00ec|i)nh", q, "i")), () => re.search("h(?:\\u1ec7|e) (?:ph(?:\\u01b0\\u01a1|uo)ng|pt)|b(?:\\u1ea5|a)t (?:ph(?:\\u01b0\\u01a1|uo)ng|pt)|tham s|h(?:\\u00e0|a)m s", q, "i")))) {
        return [];
      }
      found = [];
      for (const it266 of iter(call(figure_more, "runs", q)).slice()) {
        toks = it266;
        at_ = comp(iter(toks).map((v, i) => [i, v]), function ([i, k], out) { if (!(has(["=", "<", ">", "<=", ">="], k))) return; out.push(i); });
        if ((!truthy(at_) || (!has(toks, "x")))) {
          continue;
        }
        if (((num(iter(at_).length) > num(1)) || (at(toks, at(at_, 0)) !== "=") || (has(toks, "?")) || (has(toks, "y")))) {
          return [];
        }
        call(found, "append", [call(figure_more, "parse", slice(toks, null, at(at_, 0))), call(figure_more, "parse", slice(toks, add(at(at_, 0), 1), null))]);
      }
      if (((iter(found).length !== 1) || (at(at(found, 0), 0) === null) || (at(at(found, 0), 1) === null) || (eq(at(at(found, 0), 0), ["x"])))) {
        return [];
      }
      [left, right] = iter(at(found, 0));
      [values, slack, sure] = iter(_roots_said(answer));
      if (!truthy(values)) {
        return [];
      }
      [bad, good] = iter([[], 0]);
      for (const it280 of iter(values).slice()) {
        v = it280;
        [a, b] = iter([call(figure_more, "value", left, v), call(figure_more, "value", right, v)]);
        if (((a === null) || (b === null))) {
          call(bad, "append", v);
          continue;
        }
        ends = add(comp([(-num(slack)), slack], function (d, out) { out.push(call(figure_more, "value", left, add(v, d))); }), comp([(-num(slack)), slack], function (d, out) { out.push(call(figure_more, "value", right, add(v, d))); }));
        move = iter(comp(iter(ends).map((v, i) => [i, v]), function ([i, e], out) { if (!(e !== null)) return; out.push(Math.abs(num(sub(e, ((num(i) < num(2)) ? a : b))))); })).reduce((s, v) => s + num(v), 0);
        if ((num(Math.abs(num(sub(a, b)))) <= num(add(mul(2, move), mul(1e-06, pick([1.0, Math.abs(num(a)), Math.abs(num(b))], null, 1, undefined)))))) {
          good = add(good, 1);
          continue;
        }
        call(bad, "append", v);
      }
      if (truthy(or(!truthy(bad), () => and(good, () => !truthy(sure))))) {
        return [];
      }
      return [add(add("thay x = ", _number(at(bad, 0))), " v\u00e0o ph\u01b0\u01a1ng tr\u00ecnh c\u1ee7a \u0111\u1ec1 th\u00ec hai v\u1ebf kh\u00f4ng b\u1eb1ng nhau")];
    }
    function check(question, answer) {
      return add(equation(question, answer), arithmetic(answer));
    }
    function note(question, answer) {
      let found;
      found = check(question, answer);
      if (!truthy(found)) {
        return "";
      }
      return add(add(add(PREFIX, " "), call("; ", "join", found)), ". L\u1eddi gi\u1ea3i tr\u00ean c\u00f3 ch\u1ed7 ch\u01b0a \u0111\u00fang, em xem l\u1ea1i ho\u1eb7c nh\u1edd gi\u1ea3i l\u1ea1i nh\u00e9.");
    }
    exports.PREFIX = PREFIX;
    exports._CHAIN = _CHAIN;
    exports._MAX_NOTES = _MAX_NOTES;
    exports._flat = _flat;
    exports._value = _value;
    exports._readings = _readings;
    exports._rounding = _rounding;
    exports._slack = _slack;
    exports._same = _same;
    exports._pretty = _pretty;
    exports._number = _number;
    exports._short = _short;
    exports.arithmetic = arithmetic;
    exports._QUOTES_MISTAKE = _QUOTES_MISTAKE;
    exports._N = _N;
    exports._plain = _plain;
    exports._alone = _alone;
    exports._special = _special;
    exports._spoken = _spoken;
    exports._roots_said = _roots_said;
    exports.equation = equation;
    exports.check = check;
    exports.note = note;
  })(A);

  /* ================ services/speech_math.py ================ */
  (function (exports) {
    let _WORDS, _TAG, _MATH;
    _WORDS = new Map([["sin", " sin "], ["cos", " c\u00f4 sin "], ["tan", " tang "], ["cot", " c\u00f4 tang "], ["ln", " l\u00f4garit t\u1ef1 nhi\u00ean c\u1ee7a "], ["lg", " l\u00f4garit th\u1eadp ph\u00e2n c\u1ee7a "], ["log", " l\u00f4garit c\u1ee7a "], ["triangle", " tam gi\u00e1c "], ["backsim", " \u0111\u1ed3ng d\u1ea1ng v\u1edbi "], ["parallel", " song song v\u1edbi "], ["perp", " vu\u00f4ng g\u00f3c v\u1edbi "], ["times", " nh\u00e2n "], ["cdot", " nh\u00e2n "], ["div", " chia "], ["pm", " c\u1ed9ng tr\u1eeb "], ["mp", " tr\u1eeb c\u1ed9ng "], ["le", " b\u00e9 h\u01a1n ho\u1eb7c b\u1eb1ng "], ["leq", " b\u00e9 h\u01a1n ho\u1eb7c b\u1eb1ng "], ["leqslant", " b\u00e9 h\u01a1n ho\u1eb7c b\u1eb1ng "], ["ge", " l\u1edbn h\u01a1n ho\u1eb7c b\u1eb1ng "], ["geq", " l\u1edbn h\u01a1n ho\u1eb7c b\u1eb1ng "], ["geqslant", " l\u1edbn h\u01a1n ho\u1eb7c b\u1eb1ng "], ["lt", " b\u00e9 h\u01a1n "], ["gt", " l\u1edbn h\u01a1n "], ["ne", " kh\u00e1c "], ["neq", " kh\u00e1c "], ["approx", " x\u1ea5p x\u1ec9 "], ["infty", " v\u00f4 c\u1ef1c "], ["in", " thu\u1ed9c "], ["notin", " kh\u00f4ng thu\u1ed9c "], ["Rightarrow", " suy ra "], ["Longrightarrow", " suy ra "], ["implies", " suy ra "], ["Leftrightarrow", " t\u01b0\u01a1ng \u0111\u01b0\u01a1ng v\u1edbi "], ["iff", " t\u01b0\u01a1ng \u0111\u01b0\u01a1ng v\u1edbi "], ["to", " ti\u1ebfn t\u1edbi "], ["rightarrow", " ti\u1ebfn t\u1edbi "], ["forall", " v\u1edbi m\u1ecdi "], ["exists", " t\u1ed3n t\u1ea1i "], ["cup", " h\u1ee3p "], ["cap", " giao "], ["subset", " l\u00e0 t\u1eadp con c\u1ee7a "], ["emptyset", " t\u1eadp r\u1ed7ng "], ["varnothing", " t\u1eadp r\u1ed7ng "], ["vdots", " chia h\u1ebft cho "], ["mid", " l\u00e0 \u01b0\u1edbc c\u1ee7a "], ["pi", " pi "], ["alpha", " an pha "], ["beta", " b\u00ea ta "], ["gamma", " gam ma "], ["varphi", " phi "], ["phi", " phi "], ["Delta", " \u0111en ta "], ["circ", " \u0111\u1ed9 "], ["angle", " g\u00f3c "], ["ldots", " v\u00e2n v\u00e2n "], ["dots", " v\u00e2n v\u00e2n "], ["cdots", " v\u00e2n v\u00e2n "], ["quad", " "], ["qquad", " "], ["left", ""], ["right", ""], ["big", ""], ["Big", ""], ["bigg", ""], ["displaystyle", ""], ["limits", ""], ["colon", ":"]]);
    _TAG = re.compile("</?(?:b|i|u|p|a|br|hr|div|span|sub|sup|strong|em|img|table|tbody|thead|tr|td|th|ul|ol|li|h[1-6]|code|pre|small|font|svg|details|summary)\\b[^<>]*>", "i");
    _MATH = re.compile("\\$\\$[^$]+\\$\\$|\\$[^$\\n]+\\$|\\\\\\([^$\\n]{1,400}?\\\\\\)|\\\\\\[[\\s\\S]{1,900}?\\\\\\]");
    function _group(s, i) {
      let deep, j, m;
      while (((num(i) < num(iter(s).length)) && (at(s, i) === " "))) {
        i = add(i, 1);
      }
      if ((num(i) >= num(iter(s).length))) {
        return ["", i];
      }
      if ((at(s, i) === "{")) {
        [deep, j] = iter([0, i]);
        while ((num(j) < num(iter(s).length))) {
          if (((at(s, j) === "{") && (slice(s, sub(j, 1), j) !== "\\"))) {
            deep = add(deep, 1);
          } else {
            if (((at(s, j) === "}") && (slice(s, sub(j, 1), j) !== "\\"))) {
              deep = sub(deep, 1);
              if ((deep === 0)) {
                return [slice(s, add(i, 1), j), add(j, 1)];
              }
            }
          }
          j = add(j, 1);
        }
        return [slice(s, add(i, 1), null), iter(s).length];
      }
      if ((at(s, i) === "\\")) {
        m = re.match("\\\\[a-zA-Z]+", slice(s, i, null));
        if (truthy(m)) {
          return [call(m, "group", 0), add(i, iter(call(m, "group", 0)).length)];
        }
      }
      return [at(s, i), add(i, 1)];
    }
    function _limits(s, i) {
      let low, high, _k, j;
      [low, high] = iter(["", ""]);
      for (const it55 of iter(range(2)).slice()) {
        _k = it55;
        j = i;
        while (((num(j) < num(iter(s).length)) && (at(s, j) === " "))) {
          j = add(j, 1);
        }
        if (((num(j) < num(iter(s).length)) && (at(s, j) === "_") && !truthy(low))) {
          [low, i] = iter(_group(s, add(j, 1)));
        } else {
          if (((num(j) < num(iter(s).length)) && (at(s, j) === "^") && !truthy(high))) {
            [high, i] = iter(_group(s, add(j, 1)));
          } else {
            break;
          }
        }
      }
      return [low, high, i];
    }
    function _long(raw) {
      let t;
      t = call(raw, "strip");
      return (truthy(re.search("[-+=\\u2212\\u00b1]|\\\\pm|\\\\[dt]?frac", slice(t, 1, null))) || ((has(["-", "\u2212"], slice(t, null, 1))) && (num(iter(t).length) > num(4))));
    }
    function _rows(body) {
      let out_, r;
      out_ = [];
      for (const it77 of iter(call(re.sub("\\\\\\\\(?:\\s*\\[[^\\]]*\\])?", "\n", body), "split", "\n")).slice()) {
        r = it77;
        r = call(call(r, "replace", "&", " "), "strip");
        if (truthy(r)) {
          call(out_, "append", _say(r));
        }
      }
      return out_;
    }
    function _say(s) {
      let out_, i, ch, body, j, m, name, a, b, n, k, low, _high, high, kind, stop, rows, many;
      [out_, i] = iter(["", 0]);
      while ((num(i) < num(iter(s).length))) {
        ch = at(s, i);
        if (((ch === "^") && (num(add(i, 1)) < num(iter(s).length)))) {
          [body, j] = iter(_group(s, add(i, 1)));
          if (truthy(re.match("^\\s*(?:\\d+|\\\\circ|')\\s*$", body))) {
            if (Array.isArray(out_)) out_.push(...iter(((has(body, "circ")) ? " \u0111\u1ed9 " : ((has(body, "'")) ? "'" : add("^", call(body, "strip"))))));
            else out_ = add(out_, ((has(body, "circ")) ? " \u0111\u1ed9 " : ((has(body, "'")) ? "'" : add("^", call(body, "strip")))));
          } else {
            if (Array.isArray(out_)) out_.push(...iter(add(add(" m\u0169 ", _say(body)), " ")));
            else out_ = add(out_, add(add(" m\u0169 ", _say(body)), " "));
          }
          i = j;
          continue;
        }
        if ((ch !== "\\")) {
          if (Array.isArray(out_)) out_.push(...iter(ch));
          else out_ = add(out_, ch);
          i = add(i, 1);
          continue;
        }
        m = re.match("\\\\([a-zA-Z]+)\\*?", slice(s, i, null));
        if (!truthy(m)) {
          if ((slice(s, add(i, 1), add(i, 2)) === "%")) {
            out_ = add(out_, "%");
          } else {
            if ((slice(s, add(i, 1), add(i, 2)) === "\\")) {
              out_ = add(out_, "; ");
            } else {
              if ((!has(["{", "}", "(", ")", "[", "]"], slice(s, add(i, 1), add(i, 2))))) {
                out_ = add(out_, " ");
              }
            }
          }
          i = add(i, 2);
          continue;
        }
        [name, i] = iter([call(m, "group", 1), add(i, iter(call(m, "group", 0)).length)]);
        if ((has(["frac", "dfrac", "tfrac", "cfrac"], name))) {
          [a, i] = iter(_group(s, i));
          [b, i] = iter(_group(s, i));
          if (truthy(re.search("\\d\\s*$", out_))) {
            if (Array.isArray(out_)) out_.push(...iter((truthy(and(re.match("^\\s*\\d+\\s*$", a), () => re.match("^\\s*\\d+\\s*$", b))) ? " v\u00e0 " : " nh\u00e2n ")));
            else out_ = add(out_, (truthy(and(re.match("^\\s*\\d+\\s*$", a), () => re.match("^\\s*\\d+\\s*$", b))) ? " v\u00e0 " : " nh\u00e2n "));
          }
          if (truthy(or(_long(a), () => _long(b)))) {
            if (Array.isArray(out_)) out_.push(...iter(add(add(add(add(" ph\u00e2n s\u1ed1 c\u00f3 t\u1eed l\u00e0 ", call(_say(a), "strip")), ", m\u1eabu l\u00e0 "), call(_say(b), "strip")), ", ")));
            else out_ = add(out_, add(add(add(add(" ph\u00e2n s\u1ed1 c\u00f3 t\u1eed l\u00e0 ", call(_say(a), "strip")), ", m\u1eabu l\u00e0 "), call(_say(b), "strip")), ", "));
          } else {
            if (Array.isArray(out_)) out_.push(...iter(add(add(add(add(" ", call(_say(a), "strip")), " ph\u1ea7n "), call(_say(b), "strip")), " ")));
            else out_ = add(out_, add(add(add(add(" ", call(_say(a), "strip")), " ph\u1ea7n "), call(_say(b), "strip")), " "));
          }
        } else {
          if ((name === "sqrt")) {
            j = i;
            while (((num(j) < num(iter(s).length)) && (at(s, j) === " "))) {
              j = add(j, 1);
            }
            n = "";
            if (((num(j) < num(iter(s).length)) && (at(s, j) === "[") && (has(slice(s, j, null), "]")))) {
              k = call(s, "index", "]", j);
              [n, i] = iter([slice(s, add(j, 1), k), add(k, 1)]);
            }
            [a, i] = iter(_group(s, i));
            if (Array.isArray(out_)) out_.push(...iter(add(add(add(add(" c\u0103n ", (truthy(n) ? add(add("b\u1eadc ", call(n, "strip")), " ") : "")), "c\u1ee7a "), call(_say(a), "strip")), " ")));
            else out_ = add(out_, add(add(add(add(" c\u0103n ", (truthy(n) ? add(add("b\u1eadc ", call(n, "strip")), " ") : "")), "c\u1ee7a "), call(_say(a), "strip")), " "));
            if (truthy(and(_long(a), () => and((num(i) < num(iter(s).length)), () => re.match("\\s*[-+*=]", slice(s, i, null)))))) {
              out_ = add(out_, ", ");
            }
          } else {
            if ((has(["vec", "overrightarrow"], name))) {
              [a, i] = iter(_group(s, i));
              if (Array.isArray(out_)) out_.push(...iter(add(add(" v\u00e9c t\u01a1 ", call(call(_say(a), "strip"), "replace", "0", "kh\u00f4ng")), " ")));
              else out_ = add(out_, add(add(" v\u00e9c t\u01a1 ", call(call(_say(a), "strip"), "replace", "0", "kh\u00f4ng")), " "));
            } else {
              if ((has(["widehat", "hat"], name))) {
                [a, i] = iter(_group(s, i));
                if (Array.isArray(out_)) out_.push(...iter(add(add((truthy(re.search("g\u00f3c\\s*$", out_, "i")) ? " " : " g\u00f3c "), call(_say(a), "strip")), " ")));
                else out_ = add(out_, add(add((truthy(re.search("g\u00f3c\\s*$", out_, "i")) ? " " : " g\u00f3c "), call(_say(a), "strip")), " "));
              } else {
                if ((has(["text", "mathrm", "mathbf", "mathit", "operatorname", "textbf", "overline", "bar", "underline", "boxed", "mathbb", "mathcal"], name))) {
                  [a, i] = iter(_group(s, i));
                  if (Array.isArray(out_)) out_.push(...iter(((has(["text", "textbf", "boxed"], name)) ? add(add(" ", call(_say(a), "strip")), " ") : call(_say(a), "strip"))));
                  else out_ = add(out_, ((has(["text", "textbf", "boxed"], name)) ? add(add(" ", call(_say(a), "strip")), " ") : call(_say(a), "strip")));
                } else {
                  if ((name === "lim")) {
                    [low, _high, i] = iter(_limits(s, i));
                    if (Array.isArray(out_)) out_.push(...iter(add(add(" gi\u1edbi h\u1ea1n ", (truthy(low) ? add(add("khi ", call(_say(low), "strip")), " ") : "")), "c\u1ee7a ")));
                    else out_ = add(out_, add(add(" gi\u1edbi h\u1ea1n ", (truthy(low) ? add(add("khi ", call(_say(low), "strip")), " ") : "")), "c\u1ee7a "));
                  } else {
                    if ((has(["int", "iint", "oint"], name))) {
                      [low, high, i] = iter(_limits(s, i));
                      if (Array.isArray(out_)) out_.push(...iter((truthy(or(low, () => high)) ? add(add(add(add(" t\u00edch ph\u00e2n t\u1eeb ", call(_say(low), "strip")), " \u0111\u1ebfn "), call(_say(high), "strip")), " c\u1ee7a ") : " nguy\u00ean h\u00e0m c\u1ee7a ")));
                      else out_ = add(out_, (truthy(or(low, () => high)) ? add(add(add(add(" t\u00edch ph\u00e2n t\u1eeb ", call(_say(low), "strip")), " \u0111\u1ebfn "), call(_say(high), "strip")), " c\u1ee7a ") : " nguy\u00ean h\u00e0m c\u1ee7a "));
                    } else {
                      if ((has(["sum", "prod"], name))) {
                        [low, high, i] = iter(_limits(s, i));
                        if (Array.isArray(out_)) out_.push(...iter(add(add(add(((name === "sum") ? " t\u1ed5ng " : " t\u00edch "), (truthy(low) ? add(add("t\u1eeb ", call(re.sub("\\s*=\\s*", " b\u1eb1ng ", _say(low)), "strip")), " ") : "")), (truthy(high) ? add(add("\u0111\u1ebfn ", call(_say(high), "strip")), " ") : "")), "c\u1ee7a ")));
                        else out_ = add(out_, add(add(add(((name === "sum") ? " t\u1ed5ng " : " t\u00edch "), (truthy(low) ? add(add("t\u1eeb ", call(re.sub("\\s*=\\s*", " b\u1eb1ng ", _say(low)), "strip")), " ") : "")), (truthy(high) ? add(add("\u0111\u1ebfn ", call(_say(high), "strip")), " ") : "")), "c\u1ee7a "));
                      } else {
                        if ((name === "log")) {
                          [low, _high, i] = iter(_limits(s, i));
                          if (Array.isArray(out_)) out_.push(...iter(add(add(" l\u00f4garit ", (truthy(low) ? add(add("c\u01a1 s\u1ed1 ", call(_say(low), "strip")), " ") : "")), "c\u1ee7a ")));
                          else out_ = add(out_, add(add(" l\u00f4garit ", (truthy(low) ? add(add("c\u01a1 s\u1ed1 ", call(_say(low), "strip")), " ") : "")), "c\u1ee7a "));
                        } else {
                          if ((name === "begin")) {
                            [kind, i] = iter(_group(s, i));
                            stop = call(s, "find", add(add("\\end{", kind), "}"), i);
                            body = ((num(stop) >= num(0)) ? slice(s, i, stop) : slice(s, i, null));
                            i = ((num(stop) >= num(0)) ? add(add(stop, iter(kind).length), 6) : iter(s).length);
                            if ((has(["array", "tabular"], call(kind, "replace", "*", "")))) {
                              body = re.sub("^\\s*\\{[^{}]*\\}", "", body);
                            }
                            rows = _rows(body);
                            many = ((kind === "cases") && (num(iter(rows).length) > num(1)) && !truthy(re.search("khi|n\u1ebfu", call(" ", "join", rows))));
                            if (Array.isArray(out_)) out_.push(...iter(add(add((truthy(many) ? " h\u1ec7 g\u1ed3m: " : " "), call("; ", "join", rows)), ". ")));
                            else out_ = add(out_, add(add((truthy(many) ? " h\u1ec7 g\u1ed3m: " : " "), call("; ", "join", rows)), ". "));
                          } else {
                            if ((name === "sim")) {
                              if (Array.isArray(out_)) out_.push(...iter((((has(s, "triangle")) || (has(s, "\u25b3"))) ? " \u0111\u1ed3ng d\u1ea1ng v\u1edbi " : "\\sim ")));
                              else out_ = add(out_, (((has(s, "triangle")) || (has(s, "\u25b3"))) ? " \u0111\u1ed3ng d\u1ea1ng v\u1edbi " : "\\sim "));
                            } else {
                              if ((has(_WORDS, name))) {
                                if (Array.isArray(out_)) out_.push(...iter(at(_WORDS, name)));
                                else out_ = add(out_, at(_WORDS, name));
                              } else {
                                if (Array.isArray(out_)) out_.push(...iter(add("\\", name)));
                                else out_ = add(out_, add("\\", name));
                              }
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
      return out_;
    }
    function _in_math(m) {
      let t, a, b;
      t = call(m, "group", 0);
      for (const it175 of iter([["<=", " \\le "], [">=", " \\ge "], ["<", " b\u00e9 h\u01a1n "], [">", " l\u1edbn h\u01a1n "]]).slice()) {
        [a, b] = iter(it175);
        t = call(t, "replace", a, b);
      }
      t = re.sub("\\\\(?:left|right|[bB]igg?[lr]?)\\s*\\|", "|", re.sub("\\\\(?:lvert|rvert|vert)\\b", "|", t));
      t = re.sub("\\|([^|$]{1,60})\\|", " gi\u00e1 tr\u1ecb tuy\u1ec7t \u0111\u1ed1i c\u1ee7a \\1, ", t);
      t = call(_say(re.sub(",\\s*(?=[,.$;])", " ", t)), "replace", "\u2212", "-");
      t = re.sub("(^|[$(=;:\\[]|(?:^|\\s)(?:l\u00e0|t\u1eeb|\u0111\u1ebfn|t\u1edbi|b\u1eb1ng|c\u1ee7a|h\u01a1n|c\u1ed9ng|nh\u00e2n|chia|tr\u1eeb|v\u00e0|ph\u1ea7n|m\u0169)(?=\\s))\\s*-\\s*(?=[\\w(])", "\\1 \u00e2m ", t);
      t = re.sub("\\s*,?\\s*=\\s*", " b\u1eb1ng ", t);
      t = re.sub("(?<=[\\w)'])\\s*,?\\s*\\+\\s*(?=[\\w(])", " c\u1ed9ng ", t);
      return re.sub("(?<=[\\w)'])\\s*,?\\s*-\\s*(?=[\\w(])", " tr\u1eeb ", t);
    }
    function prepare(text) {
      let s;
      s = re.sub("\\n?[ \\t]*\\|(?:\\s*:?-{2,}:?\\s*\\|)+", " ", str(or(text, () => "")));
      s = call(_MATH, "sub", _in_math, s);
      s = call(_TAG, "sub", " ", s);
      s = re.sub("(\\d)\\{,\\}(\\d)", "\\1,\\2", s);
      s = re.sub("(?<![\\d.,])([1-9]\\d{0,2}(?:\\.\\d{3})+)(?![\\d]|[.,]\\d)", function (m) { return call(call(m, "group", 1), "replace", ".", ""); }, s);
      s = re.sub("(?<=[\\w)])\\s*(<=|>=|<|>)\\s*(?=[-\\w(\\u2212])", function (m) { return at(new Map([["<=", " b\u00e9 h\u01a1n ho\u1eb7c b\u1eb1ng "], [">=", " l\u1edbn h\u01a1n ho\u1eb7c b\u1eb1ng "], ["<", " b\u00e9 h\u01a1n "], [">", " l\u1edbn h\u01a1n "]]), call(m, "group", 1)); }, s);
      s = ((!has(s, "://")) ? re.sub("(?<=[A-Za-z)])\\s*//\\s*(?=[A-Za-z(])", " song song v\u1edbi ", s) : s);
      s = call(call(re.sub("[\u2206\u25b3]\\s*(?=[A-Z]{3})", " tam gi\u00e1c ", s), "replace", "\u223d", " \u0111\u1ed3ng d\u1ea1ng v\u1edbi "), "replace", "\u20d7", "");
      s = re.sub("(^|\\n)([^|\\n]*)\\|([^|\\n]{1,40})\\|(?=[^|\\n]*(?:\\n|$))", "\\1\\2 gi\u00e1 tr\u1ecb tuy\u1ec7t \u0111\u1ed1i c\u1ee7a \\3, ", s);
      s = _say(s);
      return re.sub("[ \\t]{2,}", " ", re.sub("[$]", "", s));
    }
    function spoken(text) {
      let s, a, b;
      s = prepare(text);
      s = re.sub("```[\\s\\S]*?```|!\\[[^\\]]*\\]\\([^)]*\\)|https?://\\S+", " ", s);
      s = re.sub("\\^\\s*(\\d+)", " m\u0169 \\1 ", s);
      s = re.sub("_\\s*\\{?([A-Za-z0-9]+)\\}?", " \\1 ", s);
      for (const it208 of iter([["\u00d7", " nh\u00e2n "], ["\u00b7", " nh\u00e2n "], ["\u00f7", " chia "], ["\u2212", " tr\u1eeb "], ["\u2264", " b\u00e9 h\u01a1n ho\u1eb7c b\u1eb1ng "], ["\u2265", " l\u1edbn h\u01a1n ho\u1eb7c b\u1eb1ng "], ["\u2260", " kh\u00e1c "], ["\u2248", " x\u1ea5p x\u1ec9 "], ["\u22a5", " vu\u00f4ng g\u00f3c v\u1edbi "], ["\u00b2", " m\u0169 hai "], ["\u00b3", " m\u0169 ba "], ["\u221a", " c\u0103n c\u1ee7a "], ["\u00b0", " \u0111\u1ed9 "], ["\u21d2", " suy ra "], ["\u03c0", " pi "], ["%", " ph\u1ea7n tr\u0103m "]]).slice()) {
        [a, b] = iter(it208);
        s = call(s, "replace", a, b);
      }
      s = re.sub("(?<=[\\w)])\\s+:\\s+(?=[\\w(])", " chia ", s);
      s = re.sub("(?<=[\\w)])\\s*\\+\\s*(?=[\\w(])", " c\u1ed9ng ", s);
      s = re.sub("(?<=[\\w)])\\s*=\\s*(?=[-\\w(])", " b\u1eb1ng ", s);
      s = re.sub("(?<=[\\dx)])\\s*-\\s*(?=[\\dx(])", " tr\u1eeb ", s);
      s = re.sub("\\\\[a-zA-Z]+|[{}$`*_~>|\\\\#]", " ", s);
      s = re.sub("\\s*\\n\\s*", ". ", s);
      s = re.sub("\\s+([,.;:!?])", "\\1", re.sub("\\s+", " ", s));
      return call(re.sub("[,;:.]*([.])\\s*(?=[.])", "\\1", s), "strip");
    }
    exports._WORDS = _WORDS;
    exports._TAG = _TAG;
    exports._MATH = _MATH;
    exports._group = _group;
    exports._limits = _limits;
    exports._long = _long;
    exports._rows = _rows;
    exports._say = _say;
    exports._in_math = _in_math;
    exports.prepare = prepare;
    exports.spoken = spoken;
  })(S);

  window.FigureRules = {
    lowerCaps: function (text) { return B.lower_caps(String(text === null || text === undefined ? "" : text)); },
    build: function (text) { return toScene(R.build(String(text === null || text === undefined ? "" : text))); },
    internals: {fold: R._fold, foldKeepCase: R._fold_keep_case}
  };
  window.AnswerCheck = {
    note: function (question, answer) {
      try { return A.note(String(question || ""), String(answer || "")); } catch (e) { return ""; }
    }
  };
  window.SpeechMath = {
    spoken: function (text) { try { return S.spoken(String(text || "")); } catch (e) { return String(text || ""); } }
  };
  window.FigureChart = {
    build: function (text) { return toScene(C.build(String(text === null || text === undefined ? "" : text))); },
    svg: C.svg
  };
  window.FigureDiagram = {
    kind: function (text) { try { return D.kind(String(text || "")); } catch (e) { return ""; } },
    build: function (text) { return toScene(D.build(String(text || ""))); },
    refuse: function (text) { try { return D.refuse(String(text || "")); } catch (e) { return ""; } }
  };
  window.FigureTable = {
    wants: function (text) { try { return Boolean(C.wants_table(String(text || ""))); } catch (e) { return false; } },
    block: function (data) { try { return toScene(T.block(data)); } catch (e) { return null; } },
    rowsIn: function (text) { try { return toScene(T.rows_in(String(text || ""))[0]); } catch (e) { return null; } },
    askAi: function (text) { try { return Boolean(C.wants_table(String(text || "")) && !C.wants_signs(String(text || "")) && T.words_only(String(text || ""))); } catch (e) { return false; } }
  };
  window.FigureMore = {
    graph: function (text) { return toScene(M.graph(String(text === null || text === undefined ? "" : text))); },
    wants: function (text) { return M.wants(String(text === null || text === undefined ? "" : text)); },
    unreadable: function (text) { return M.unreadable(String(text === null || text === undefined ? "" : text)); },
    unitX: M.unit_x, raysAt: M.rays_at, window: M.window, before: M.before, after: M.after, piTicks: M.pi_ticks
  };
})();
