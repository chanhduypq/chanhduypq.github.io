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
    strip: function (o) { return o.trim(); }, lstrip: function (o) { return o.trimStart(); },
    count: function (o, v) { return o.filter(function (x) { return eq(x, v); }).length; },
    islower: function (o) { return o === o.toLowerCase() && o !== o.toUpperCase(); },
    find: function (o, v) { return o.indexOf(v); },
    rstrip: function (o, c) { while (o.length && c.indexOf(o[o.length - 1]) >= 0) o = o.slice(0, -1); return o; },
    replace: function (o, a, b) { return o.split(a).join(b); },
    split: function (o, a) { return o.split(a); },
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
  var R = {}, M = {}, C = {}, D = {}, A = {};

  /* ================ services/figure_rules.py ================ */
  (function (exports) {
    let _NUM, _RAY_NAME, _CMP, _SAME, _TRI, _NICE, _CEVIAN, _S, _AT, _EQ, _LAY, _STEPS, _FREE_AT, _CLAIM, _LEN_TEXT, _ANG_TEXT, _SAME_LEN, _QUAD, _IMAGE;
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
      for (const it45 of iter(re.findall(add(add("\\b([A-Z]{2})\\s*=\\s*(?:", _NUM), "?\\s*\\.?\\s*(?:(?:\\\\sqrt\\s*|\\u221a\\s*)[{(]?\\s*(\\d+))?|\\\\[dt]?frac\\s*\\{(\\d+)\\}\\s*\\{(\\d+)\\})"), text)).slice()) {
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
        self.ring = null;
        self.half = false;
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
        for (const it172 of iter(call(self.points, "items")).slice()) {
          [old, q] = iter(it172);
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
        for (const it194 of iter(["hidden", "texts", "angles", "lengths", "dcurves", "dashes", "dots", "arrows"]).slice()) {
          key_ = it194;
          if (truthy(self[key_])) {
            put(scene, key_, self[key_]);
          }
        }
        if (truthy(self.aliases)) {
          put(scene, "aliases", new Map((self.aliases) instanceof Map ? (self.aliases).entries() : (self.aliases)));
          pairs = call(", ", "join", comp(call(self.aliases, "items"), function ([a, b], out) { out.push(mod("%s tr\u00f9ng %s", [a, b])); }));
          put(scene, "note", mod("Theo \u0111\u00fang d\u1eef ki\u1ec7n c\u1ee7a \u0111\u1ec1, \u0111i\u1ec3m %s \u2014 h\u00ecnh v\u1eabn v\u1ebd, nh\u01b0ng em n\u00ean ki\u1ec3m tra l\u1ea1i \u0111\u1ec1 (c\u00f3 th\u1ec3 ch\u00e9p nh\u1ea7m t\u00ean \u0111i\u1ec3m ho\u1eb7c t\u00ean tia).", pairs));
        }
        return scene;
      }
    }
    _TRI = re.compile("tam\\s*giac\\s+(?:(?:deu|vuong\\s*can|vuong|can|nhon|tu)\\s+)?([A-Z])([A-Z])([A-Z])(?![A-Za-z])");
    _NICE = [[6.0, 5.0, 4.5], [6.0, 4.5, 5.0], [5.0, 6.0, 4.5], [5.0, 4.5, 6.0], [4.5, 6.0, 5.0], [4.5, 5.0, 6.0]];
    function _side_map(names, a, b, c) {
      let A_, B, C_;
      [A_, B, C_] = iter(names);
      return new Map([[add(B, C_), a], [add(C_, B), a], [add(A_, C_), b], [add(C_, A_), b], [add(A_, B), c], [add(B, A_), c]]);
    }
    function _nice_sides(names, a, b, c, compares) {
      let first, ra, rb, rc, scale, got;
      first = null;
      for (const it222 of iter(_NICE).slice()) {
        [ra, rb, rc] = iter(it222);
        scale = (truthy(a) ? div(a, ra) : (truthy(b) ? div(b, rb) : (truthy(c) ? div(c, rc) : div(5.0, 6.0))));
        got = [or(a, () => mul(ra, scale)), or(b, () => mul(rb, scale)), or(c, () => mul(rc, scale))];
        first = or(first, () => got);
        if (truthy(and((num(at(got, 0)) < num(add(at(got, 1), at(got, 2)))), () => and((num(at(got, 1)) < num(add(at(got, 0), at(got, 2)))), () => and((num(at(got, 2)) < num(add(at(got, 0), at(got, 1)))), () => _holds(compares, _side_map(names, ...iter(got)))))))) {
          return got;
        }
      }
      return first;
    }
    function _sides_from_angles(names, ang, B, C_, c, b, a, compares) {
      let bb, cc, angA;
      if (truthy(and(a, () => and(c, () => (has(ang, B)))))) {
        bb = math.sqrt(sub(add(mul(a, a), mul(c, c)), mul(mul(mul(2, a), c), math.cos(math.radians(at(ang, B))))));
        return [a, bb, c];
      }
      if (truthy(and(a, () => and(b, () => (has(ang, C_)))))) {
        cc = math.sqrt(sub(add(mul(a, a), mul(b, b)), mul(mul(mul(2, a), b), math.cos(math.radians(at(ang, C_))))));
        return [a, b, cc];
      }
      if (truthy(and(a, () => and((has(ang, B)), () => (has(ang, C_)))))) {
        angA = math.radians(sub(sub(180, at(ang, B)), at(ang, C_)));
        if ((num(angA) <= num(0))) {
          return null;
        }
        return [a, div(mul(a, math.sin(math.radians(at(ang, B)))), math.sin(angA)), div(mul(a, math.sin(math.radians(at(ang, C_)))), math.sin(angA))];
      }
      return _nice_sides(names, a, b, c, compares);
    }
    function _right_triangle_sides(names, ang, B, C_, c, b, a, compares) {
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
      if (truthy(and(or(b, () => c), () => !(((has(ang, B)) || (has(ang, C_))))))) {
        leg = or(b, () => c);
        other = div(mul(leg, 4), 3.0);
        got = (truthy(b) ? [math.hypot(leg, other), leg, other] : [math.hypot(leg, other), other, leg]);
        if (!truthy(_holds(compares, _side_map(names, ...iter(got))))) {
          other = div(mul(leg, 3), 4.0);
          got = (truthy(b) ? [math.hypot(leg, other), leg, other] : [math.hypot(leg, other), other, leg]);
        }
        return got;
      }
      ra = or(call(ang, "get", B), () => call(ang, "get", C_));
      if (truthy(and(a, () => ra))) {
        angB = ((has(ang, B)) ? math.radians(at(ang, B)) : math.radians(sub(90, at(ang, C_))));
        return [a, mul(a, math.sin(angB)), mul(a, math.cos(angB))];
      }
      if (truthy(ra)) {
        angB = ((has(ang, B)) ? math.radians(at(ang, B)) : math.radians(sub(90, at(ang, C_))));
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
      for (const it284 of iter(_NICE).slice()) {
        nice = it284;
        [side, g] = iter([[a, b, c], comp(known, function (v, out) { out.push((truthy(v) ? math.radians(v) : null)); })]);
        spare = (truthy(at(g, 0)) ? [1, 2, 0] : (truthy(at(g, 1)) ? [0, 2, 1] : [0, 1, 2]));
        scale = ((l) => l.length ? l[0] : div(5.0, 6.0))(comp(iter(side).map((v, i) => [i, v]), function ([i, v], out) { if (!truthy(v)) return; out.push(div(v, at(nice, i))); }));
        for (const it288 of iter(range(8)).slice()) {
          _ = it288;
          for (const it289 of iter(range(3)).slice()) {
            i = it289;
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
          for (const it302 of iter(range(3)).slice()) {
            i = it302;
            if ((!truthy(at(side, i)) || (at(g, i) === null))) {
              continue;
            }
            for (const it305 of iter(range(3)).slice()) {
              j = it305;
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
      let A_, B, C_, c, b, a, s, leg, top, half, base, high, p, q;
      [A_, B, C_] = iter(names);
      function side(p, q) {
        return call(L, "get", add(p, q));
      }
      [c, b, a] = iter([side(A_, B), side(A_, C_), side(B, C_)]);
      if ((kind === "deu")) {
        s = or(((l) => l.length ? l[0] : null)(comp([a, b, c], function (v, out) { if (!truthy(v)) return; out.push(v); })), () => or(call(L, "get", "_canh"), () => 4.0));
        return [s, s, s];
      }
      if ((has(["vuong", "vuong_can"], kind))) {
        if ((kind === "vuong_can")) {
          leg = or(c, () => or(b, () => (truthy(a) ? div(a, math.sqrt(2)) : 4.0)));
          return [mul(leg, math.sqrt(2)), leg, leg];
        }
        return _right_triangle_sides(names, ang, B, C_, c, b, a, compares);
      }
      if ((kind === "can")) {
        leg = or(c, () => b);
        if (truthy(and(leg, () => a))) {
          return ((num(a) < num(mul(2, leg))) ? [a, leg, leg] : null);
        }
        top = or(call(ang, "get", A_), () => (truthy(or(call(ang, "get", B), () => call(ang, "get", C_))) ? sub(180.0, mul(2, or(call(ang, "get", B), () => call(ang, "get", C_)))) : null));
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
      return _sides_from_angles(names, ang, B, C_, c, b, a, compares);
    }
    function _place_triangle(text, folded, letters, kind, names, sides) {
      let a, b, c, s, B, C_, x, y2, A_;
      if (!truthy(sides)) {
        return null;
      }
      [a, b, c] = iter(sides);
      s = new _Scene();
      [B, C_] = iter([[0.0, 0.0], [a, 0.0]]);
      x = div(add(sub(mul(c, c), mul(b, b)), mul(a, a)), mul(2, a));
      y2 = sub(mul(c, c), mul(x, x));
      if ((num(y2) <= num(1e-09))) {
        return null;
      }
      A_ = [x, math.sqrt(y2)];
      s.points = new Map([[at(names, 0), A_], [at(names, 1), B], [at(names, 2), C_]]);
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
      let raw, names, m, w, P, k, old, shift, low, n, p, a, v, b, i;
      raw = _script(text);
      names = null;
      for (const it404 of iter(re.finditer("\\b([A-Z]{3})\\b", raw)).slice()) {
        m = it404;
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
      old = comp(tri, function (n, out) { out.push(at(P, n)); });
      shift = add(sub(pick(comp(call(P, "values"), function (p, out) { out.push(at(p, 0)); }), null, 1, undefined), mul(k, pick(comp(old, function (p, out) { out.push(at(p, 0)); }), null, -1, undefined))), mul(0.36, sub(pick(comp(old, function (p, out) { out.push(at(p, 0)); }), null, 1, undefined), pick(comp(old, function (p, out) { out.push(at(p, 0)); }), null, -1, undefined))));
      low = pick(comp(old, function (p, out) { out.push(at(p, 1)); }), null, -1, undefined);
      for (const it416 of iter(zip(names, old)).slice()) {
        [n, p] = iter(it416);
        put(P, n, [add(shift, mul(k, at(p, 0))), add(low, mul(k, sub(at(p, 1), low)))]);
      }
      call(s.polygons, "append", names);
      for (const it419 of iter(iter(s.right_angles).slice()).slice()) {
        [a, v, b] = iter(it419);
        if ((eq(new PySet([a, v, b]), new PySet(tri)))) {
          call(s.right_angles, "append", iter(comp([a, v, b], function (x, out) { out.push(at(names, call(tri, "index", x))); })).slice());
        }
      }
      if (((k === 1.0) && !truthy(s.equal))) {
        for (const it423 of iter(range(3)).slice()) {
          i = it423;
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
      for (const it439 of iter(letters).slice()) {
        n = it439;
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
      let m, letters, L, side_m, area, ang, corner, blunt, at_, kind, apex, km, special, word, others, names, sides, order;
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
      ang = _angles(text, folded, letters);
      corner = _right_corner(_fold_keep_case(text), letters, ang);
      if (truthy(corner)) {
        call(ang, "pop", corner, null);
        [text, folded] = iter([add(add(text, " , vuong tai "), corner), add(add(folded, " , vuong tai "), call(corner, "lower"))]);
      }
      blunt = re.search("goc\\s+([A-Z])\\s+(?:la\\s+goc\\s+)?tu\\b|\\btu\\s+tai\\s+([A-Z])\\b|tam\\s*giac\\s+(?:[A-Z]{3}\\s+)?tu\\b()", _fold_keep_case(text));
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
      for (const it495 of iter(re.findall("trung\\s*diem\\s+([A-Z])\\s+(?:cua\\s+)?(?:canh\\s+)?([A-Z]{2})", raw)).slice()) {
        [n, sd] = iter(it495);
        if (((has(P, at(sd, 0))) && (has(P, at(sd, 1))) && (!has(P, n)))) {
          put(P, n, _mid(at(P, at(sd, 0)), at(P, at(sd, 1))));
          call(s.equal, "append", [[at(sd, 0), n], [n, at(sd, 1)]]);
        }
      }
      for (const it500 of iter(call(_CEVIAN, "finditer", raw)).slice()) {
        m = it500;
        if (truthy(and(call(m, "group", 3), () => (!eq(new PySet(call(m, "group", 3)), new PySet(tri)))))) {
          continue;
        }
        for (const it503 of iter(re.findall("[A-Z]{2}", call(m, "group", 2))).slice()) {
          pair = it503;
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
      for (const it547 of iter(re.findall("([A-Z](?:\\s*,\\s*[A-Z])*)\\s+(?:lan\\s*luot\\s+)?la\\s+trung\\s*diem\\s+(?:cua\\s+)?((?:[A-Z]{2})(?:\\s*(?:,|va)\\s*[A-Z]{2})*)", raw)).slice()) {
        [names, sides] = iter(it547);
        ns = re.findall("[A-Z]", names);
        ss = re.findall("[A-Z]{2}", sides);
        ns = slice(ns, (-num(iter(ss).length)), null);
        for (const it552 of iter(zip(ns, ss)).slice()) {
          [n, sd] = iter(it552);
          if (((has(P, at(sd, 0))) && (has(P, at(sd, 1))) && (!has(P, n)))) {
            put(P, n, _mid(at(P, at(sd, 0)), at(P, at(sd, 1))));
            call(s.equal, "append", [[at(sd, 0), n], [n, at(sd, 1)]]);
          }
        }
      }
      _add_midpoints_and_lines(s, tri, P, raw, opposite);
      for (const it558 of iter(re.findall("duong\\s*trung\\s*binh\\s+([A-Z])([A-Z])\\b", raw)).slice()) {
        [a, b] = iter(it558);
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
      for (const it630 of iter(prefer).slice()) {
        n = it630;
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
    _STEPS = iter(comp([["mid", add(add("\\b([A-Z])\\s+la\\s+trung\\s*diem\\s+(?:cua\\s+)?", _S), "([A-Z])([A-Z])\\b")], ["mid", add(add("\\btrung\\s*diem\\s+([A-Z])\\s+(?:cua\\s+)?", _S), "([A-Z])([A-Z])\\b")], ["ext", add(add(add("\\btia\\s+doi\\s+cua\\s+(?:tia\\s+)?([A-Z])([A-Z])", _LAY), "sao\\s+cho\\s+"), _EQ)], ["on", add(add(add(add(add("\\btren\\s+", _S), "([A-Z])([A-Z])"), _LAY), "sao\\s+cho\\s+"), _EQ)], ["on2", add(add(add("\\b([A-Z])\\s+(?:thuoc|nam\\s+tren|tren)\\s+", _S), "([A-Z])([A-Z])\\s+sao\\s+cho\\s+"), _EQ)], ["free", add(add("\\b([A-Z])\\s+(?:bat\\s+k[iy]\\s+)?(?:thuoc|nam\\s+tren|tren|nam\\s+giua)\\s+", _S), "([A-Z])(?:\\s+va\\s+)?([A-Z])\\b")], ["free2", add(add("\\btren\\s+", _S), "([A-Z])([A-Z])\\s*,?\\s*(?:lay|ve|chon|co)\\s+(?:mot\\s+)?(?:diem\\s+)?([A-Z])\\b")], ["perp", add(add("\\b([A-Z])([A-Z])\\s+vuong\\s*goc\\s+(?:voi\\s+)?", _S), "([A-Z])([A-Z])\\b")], ["drop", add(add(add("\\btu\\s+(?:diem\\s+)?([A-Z])\\s+(?:ke|ha|ve)\\s+duong\\s+(?:thang\\s+)?vuong\\s*goc\\s+(?:voi|xuong|den)?\\s*", _S), "([A-Z])([A-Z])"), _AT)], ["line", add(add(add(add(add("\\bqua\\s+(?:diem\\s+)?([A-Z])\\s+(?:ta\\s+)?(?:ke|ve|dung)?\\s*(?:duong\\s+thang\\s+)?(?:[a-z]\\s+)?(?:va\\s+)?(song\\s*song|vuong\\s*goc)\\s+voi\\s+", _S), "([A-Z])([A-Z])\\s*,?\\s*(?:duong\\s+thang\\s+nay\\s+|no\\s+|va\\s+)?cat\\s+"), _S), "([A-Z])([A-Z])"), _AT)], ["par", add(add(add(add("\\b([A-Z])([A-Z])\\s+song\\s*song\\s+(?:voi\\s+)?", _S), "([A-Z])([A-Z])\\s*[(,]?\\s*(?:voi\\s+)?([A-Z])\\s+thuoc\\s+"), _S), "([A-Z])([A-Z])\\b")], ["bis", add(add(add("\\bphan\\s*giac\\s+(?:trong\\s+)?(?:cua\\s+)?goc\\s+([A-Z]{3}|[A-Z])\\s+cat\\s+", _S), "([A-Z])([A-Z])"), _AT)], ["tt", add(add(add(add(add("\\btrung\\s*truc\\s+(?:cua\\s+)?", _S), "([A-Z])([A-Z])\\s+cat\\s+"), _S), "([A-Z])([A-Z])"), _AT)], ["cut", add(add(add("\\b([A-Z])([A-Z])\\s+cat\\s+", _S), "([A-Z])([A-Z])"), _AT)], ["cut", add(add(add("\\b([A-Z])([A-Z])\\s*(?:,|va)\\s*", _S), "([A-Z])([A-Z])\\s+cat\\s+nhau"), _AT)], ["cut2", add(add(add(add("\\b([A-Z])\\s+la\\s+giao\\s*diem\\s+(?:cua\\s+)?(?:hai\\s+)?", _S), "([A-Z])([A-Z])\\s*(?:,|va|voi)\\s*"), _S), "([A-Z])([A-Z])\\b")], ["sym", add(add("\\b([A-Z])\\s+(?:la\\s+)?(?:diem\\s+)?doi\\s*xung\\s+(?:cua\\s+|voi\\s+)?([A-Z])\\s+qua\\s+", _S), "([A-Z])([A-Z])?\\b")], ["ray", add(add("\\b(?:tia|duong\\s+thang)\\s+([A-Z])([xyzt])\\s+(song\\s*song|vuong\\s*goc)\\s+(?:voi\\s+)?", _S), "([A-Z])([A-Z])\\b")], ["onray", add(add(add("\\b(?:tren\\s+)?(?:tia\\s+)?([A-Z])([xyzt])", _LAY), "sao\\s+cho\\s+"), _EQ)], ["cutray", add("\\b([A-Z])([A-Z])\\s+cat\\s+(?:tia\\s+|duong\\s+thang\\s+)?([A-Z])([xyzt])", _AT)], ["raymeet", add("\\b(?:tia\\s+)?([A-Z])([xyzt])\\s*(?:,|va)\\s*(?:tia\\s+)?([A-Z])([xyzt])\\s+cat\\s+nhau", _AT)], ["onangle", add(add(add(add(add("\\btren\\s+", _S), "([A-Z])([A-Z])"), _LAY), "sao\\s+cho\\s+goc\\s+([A-Z]{3})\\s*=\\s*"), _NUM)], ["angleon", add(add(add("\\b(?:lay\\s+)?(?:diem\\s+)?([A-Z])\\s+(?:thuoc|nam\\s+tren|tren)\\s+", _S), "([A-Z])([A-Z])\\s+sao\\s+cho\\s+goc\\s+([A-Z]{3})\\s*=\\s*"), _NUM)], ["center", "\\b([A-Z])\\s+la\\s+(trong\\s*tam|truc\\s*tam|tam\\s+duong\\s+tron\\s+noi\\s*tiep|tam\\s+duong\\s+tron\\s+ngoai\\s*tiep)(?:\\s+(?:cua\\s+)?tam\\s*giac\\s+([A-Z]{3}))?"], ["center2", "\\b(trong\\s*tam|truc\\s*tam)\\s+(?:la\\s+)?([A-Z])\\b(?:\\s+cua\\s+tam\\s*giac\\s+([A-Z]{3}))?"], ["bisout", add(add(add("\\bphan\\s*giac\\s+(?:cua\\s+)?(?:goc\\s+)?ngoai\\s+(?:cua\\s+|tai\\s+)?(?:goc\\s+|dinh\\s+)?([A-Z])\\s+(?:cua\\s+tam\\s*giac\\s+[A-Z]{3}\\s+)?cat\\s+", _S), "([A-Z])([A-Z])"), _AT)], ["excircle", "\\bbang\\s*tiep\\s+(?:trong\\s+)?(?:goc\\s+|dinh\\s+)([A-Z])\\b(?:\\s*(?:,\\s*)?(?:co\\s+)?tam\\s+([A-Z])\\b)?"], ["square", "\\bhinh\\s*vuong\\s+([A-Z]{4})\\b"], ["square", "\\bva\\s+([A-Z]{4})\\b"], ["apex", "\\btam\\s*giac\\s+(deu|vuong\\s*can)\\s+([A-Z]{3})\\b"], ["apex", "\\btam\\s*giac\\s+(deu)\\s+[A-Z]{3}\\s*(?:,|va)\\s*([A-Z]{3})\\b"], ["oncircle", "\\b([A-Z](?:\\s*(?:,|va)\\s*[A-Z])*)\\s+(?:la\\s+)?(?:mot\\s+)?(?:diem\\s+)?(?:bat\\s+k[iy]\\s+)?(?:cung\\s+)?(?:thuoc|nam\\s+tren|tren)\\s+(?:nua\\s+)?(?:duong\\s*tron|cung)\\b"], ["oncircle", "\\btren\\s+(?:nua\\s+)?(?:duong\\s*tron|cung)\\b[^A-Z.;]{0,12}(?:[(]?[A-Z]{1,2}[)]?\\s*)?[^A-Z.;]{0,6}(?:lay|chon|co)\\s+(?:cac\\s+|hai\\s+|ba\\s+|mot\\s+)*(?:diem\\s+)?([A-Z](?:\\s*(?:,|va)\\s*[A-Z])*)\\b"], ["outside", "\\bdiem\\s+([A-Z])\\s+(?:nam\\s+)?(?:o\\s+)?(?:ben\\s+)?ngoai\\s+(?:duong\\s*tron|\\()"], ["secant", "\\bcat\\s*tuyen\\s+([A-Z])([A-Z])([A-Z])\\b"], ["touch", "\\btiep\\s*tuyen\\s+([A-Z])([A-Z])\\b(?!\\s*(?:,|va)\\s*[A-Z][A-Z]\\b)"], ["tangent", "\\btiep\\s*tuyen\\s+(?:cua\\s+(?:nua\\s+)?(?:duong\\s*tron\\s*)?(?:[(][^()]*[)]\\s*)?)?(?:tai|o)\\s+([A-Z])\\b"], ["tancut", add(add(add("\\btiep\\s*tuyen\\s+(?:cua\\s+(?:nua\\s+)?(?:duong\\s*tron\\s*)?(?:[(][^()]*[)]\\s*)?)?(?:tai|o)\\s+([A-Z])\\s+(?:cua\\s+(?:nua\\s+)?(?:duong\\s*tron\\s*)?(?:[(][^()]*[)]\\s*)?)?cat\\s+", _S), "([A-Z])([A-Z])"), _AT)], ["tanmeet", add("\\btiep\\s*tuyen\\s+(?:cua\\s+(?:duong\\s*tron\\s*)?(?:[(][^()]*[)]\\s*)?)?(?:tai|o)\\s+([A-Z])\\s+va\\s+([A-Z])\\s+(?:cua\\s+(?:duong\\s*tron\\s*)?(?:[(][^()]*[)]\\s*)?)?cat\\s+nhau", _AT)], ["tanray", "\\btiep\\s*tuyen\\s+([A-Z])([xyzt])\\b"], ["cev", "\\b(duong\\s*cao|trung\\s*tuyen|phan\\s*giac)\\s+([A-Z])([A-Z])\\s+cua\\s+tam\\s*giac\\s+([A-Z])([A-Z])([A-Z])\\b"]], function ([kind, rx_], out) { out.push([kind, re.compile(rx_)]); })).slice();
    _FREE_AT = 0.62;
    _CLAIM = "\\b(?:chung\\s+minh|cmr|chung\\s+to|suy\\s+ra|so\\s+sanh|tinh)\\b(?:(?!\\b(?:goi|ke|ve|lay|qua|tren|tu|dung|duong\\s+thang|tia)\\b)[^.;])*";
    function _constructions(text, s, tri = null, only = null) {
      let whole_text, raw, base, steps, whole, kind, rx_, m, held, done, _round, moved;
      whole_text = _script(text);
      raw = re.sub(_CLAIM, function (m) { return mul(" ", iter(call(m, "group", 0)).length); }, whole_text);
      base = new PySet(s.points);
      steps = [];
      whole = [];
      for (const it716 of iter(_STEPS).slice()) {
        [kind, rx_] = iter(it716);
        if (truthy(and(only, () => (!has(only, kind))))) {
          continue;
        }
        for (const it719 of iter(call(rx_, "finditer", raw)).slice()) {
          m = it719;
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
      for (const it730 of iter(range(12)).slice()) {
        _round = it730;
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
      for (const it740 of iter(steps).slice()) {
        [pos, kind, g] = iter(it740);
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
      for (const it755 of iter(s.polygons).slice()) {
        poly = it755;
        if (Array.isArray(lines)) lines.push(...iter(comp(range(iter(poly).length), function (k, out) { out.push([at(poly, k), at(poly, mod(add(k, 1), iter(poly).length))]); })));
        else lines = add(lines, comp(range(iter(poly).length), function (k, out) { out.push([at(poly, k), at(poly, mod(add(k, 1), iter(poly).length))]); }));
      }
      for (const it757 of iter(lines).slice()) {
        [p, q] = iter(it757);
        size = _dist(at(P, p), at(P, q));
        if ((num(size) <= num(1e-12))) {
          continue;
        }
        inside = true;
        for (const it762 of iter([a, b]).slice()) {
          n = it762;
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
      let pairs, a, b, c;
      pairs = comp(re.findall("\\b([A-Z])([A-Z])\\b", raw), function ([a, b], out) { out.push([a, b]); });
      if (Array.isArray(pairs)) pairs.push(...iter(re.findall("\\bnoi\\s+([A-Z])\\s*(?:voi|va)\\s*([A-Z])\\b", raw)));
      else pairs = add(pairs, re.findall("\\bnoi\\s+([A-Z])\\s*(?:voi|va)\\s*([A-Z])\\b", raw));
      for (const it774 of iter(re.findall("\\btam\\s*giac\\s+([A-Z])([A-Z])([A-Z])\\b", raw)).slice()) {
        [a, b, c] = iter(it774);
        if (Array.isArray(pairs)) pairs.push(...iter([[a, b], [b, c], [a, c]]));
        else pairs = add(pairs, [[a, b], [b, c], [a, c]]);
      }
      for (const it776 of iter(re.findall("\\bgoc\\s+([A-Z])([A-Z])([A-Z])\\b", raw)).slice()) {
        [a, b, c] = iter(it776);
        if (Array.isArray(pairs)) pairs.push(...iter([[a, b], [b, c]]));
        else pairs = add(pairs, [[a, b], [b, c]]);
      }
      for (const it778 of iter(pairs).slice()) {
        [a, b] = iter(it778);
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
      let n, x, y, P, other;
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
      for (const it851 of iter([[a, b], [c, d]]).slice()) {
        [p, q] = iter(it851);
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
      for (const it902 of iter([[got, p], [p, got]]).slice()) {
        [at_, far] = iter(it902);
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
      for (const it946 of iter([a, b]).slice()) {
        end = it946;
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
      let P;
      P = s.points;
      if (truthy(or(call(s, "has", n), () => or((!has(P, a)), () => or((!has(P, b)), () => (eq(a, b))))))) {
        return false;
      }
      call(s, "add", n, [add(at(at(P, a), 0), mul(_FREE_AT, sub(at(at(P, b), 0), at(at(P, a), 0)))), add(at(at(P, a), 1), mul(_FREE_AT, sub(at(at(P, b), 1), at(at(P, a), 1))))]);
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
      for (const it1014 of iter(re.findall("[A-Z]", re.sub("\\bva\\b", ",", names))).slice()) {
        n = it1014;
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
      for (const it1101 of iter([n, m]).slice()) {
        k = it1101;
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
      for (const it1131 of iter([(-1.0), 1.0]).slice()) {
        side = it1131;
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
      t = sub(math.atan2(sub(at(c, 1), at(at(P, m), 1)), sub(at(c, 0), at(at(P, m), 0))), mul(0.42, math.asin(div(r, d))));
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
      for (const it1200 of iter([[at(roots, 0), at(ends, 0), at(g, 1)], [at(roots, 1), at(ends, 1), at(g, 3)]]).slice()) {
        [root, end, letter] = iter(it1200);
        [old, a] = iter([at(P, end), at(P, root)]);
        new_ = [add(at(at_, 0), mul(0.25, sub(at(at_, 0), at(a, 0)))), add(at(at_, 1), mul(0.25, sub(at(at_, 1), at(a, 1))))];
        d = or(_dist(a, new_), () => 1.0);
        put(P, end, new_);
        for (const it1205 of iter(s.texts).slice()) {
          t = it1205;
          if (((eq(at(t, "t"), letter)) && (num(add(Math.abs(num(sub(at(t, "x"), at(old, 0)))), Math.abs(num(sub(at(t, "y"), at(old, 1)))))) < num(1e-09)))) {
            { const tmp1207 = iter([at(new_, 0), at(new_, 1)]);
              put(t, "x", tmp1207[0]);
              put(t, "y", tmp1207[1]);
            }
            { const tmp1208 = iter([div(mul(12.0, sub(at(new_, 0), at(a, 0))), d), sub(5.0, div(mul(12.0, sub(at(new_, 1), at(a, 1))), d))]);
              put(t, "dx", tmp1208[0]);
              put(t, "dy", tmp1208[1]);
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
      for (const it1261 of iter(iter(abc).map((v, i) => [i, v])).slice()) {
        [i, v] = iter(it1261);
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
      for (const it1315 of iter([p, q]).slice()) {
        x = it1315;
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
      for (const it1339 of iter(range(4)).slice()) {
        i = it1339;
        [a, b, c, d] = iter(comp(range(4), function (k, out) { out.push(at(n, mod(add(i, k), 4))); }));
        if (((has(P, a)) && (has(P, b)) && !truthy(call(s, "has", c)) && !truthy(call(s, "has", d)))) {
          [u, k] = iter([_outward(s, a, b), _dist(at(P, a), at(P, b))]);
          call(s, "add", c, [add(at(at(P, b), 0), mul(k, at(u, 0))), add(at(at(P, b), 1), mul(k, at(u, 1)))]);
          call(s, "add", d, [add(at(at(P, a), 0), mul(k, at(u, 0))), add(at(at(P, a), 1), mul(k, at(u, 1)))]);
          for (const it1345 of iter([[b, c], [c, d], [d, a]]).slice()) {
            [x, y] = iter(it1345);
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
      let end, n, o;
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
      for (const it1468 of iter(call(_LEN_TEXT, "findall", raw)).slice()) {
        [a, b, v, unit] = iter(it1468);
        [a, b] = iter([call(s, "name", a), call(s, "name", b)]);
        if (((eq(a, b)) || (!has(P, a)) || (!has(P, b)) || !truthy(_on_edge(s, a, b)))) {
          continue;
        }
        if (iter(comp(s.lengths, function (x, out) { out.push((eq(new PySet([a, b]), new PySet([at(x, 0), at(x, 1)])))); })).some(truthy)) {
          continue;
        }
        call(s.lengths, "append", [a, b, add(call(v, "replace", ".", ","), (truthy(unit) ? add(" ", unit) : ""))]);
      }
      for (const it1475 of iter(call(_ANG_TEXT, "findall", raw)).slice()) {
        [name, v] = iter(it1475);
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
      for (const it1508 of iter(call(_SAME_LEN, "findall", _given(text))).slice()) {
        [a, b, c, d] = iter(it1508);
        [x, y] = iter([size(add(a, b)), size(add(c, d))]);
        if (((x !== null) && (y !== null) && (num(Math.abs(num(sub(x, y)))) > num(mul(1e-06, pick([x, y], null, 1, undefined)))))) {
          return false;
        }
      }
      for (const it1512 of iter(_compares(text)).slice()) {
        [low, high] = iter(it1512);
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
      let figure_more, text, back, raw, m, t, n, name, ang, right, total, L, a, b, c, v, p, q, hyp, legs;
      figure_more = M;
      [text, back] = iter(_encode(prompt));
      raw = _fold_keep_case(text);
      function real(n) {
        return call("", "join", comp(n, function (ch, out) { out.push(call(back, "get", ch, ch)); }));
      }
      m = re.search("\\b([A-Z]{2})\\s*=\\s*(-\\s*\\d+(?:[.,]\\d+)?|0(?:[.,]0+)?)(?![\\d.,]*[\\da-zA-Z(])", call(raw, "replace", "\u2212", "-"));
      if (truthy(and(m, () => and(re.search("tam\\s*giac|hinh\\s|duong\\s*tron|doan|canh|day\\b", raw), () => !truthy(re.search("vec\\s*to", raw)))))) {
        return add(add("\u0110\u1ed9 d\u00e0i ", real(call(m, "group", 1))), " ph\u1ea3i l\u1edbn h\u01a1n 0.");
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
        put(ang, call(right, "group", 1), 90.0);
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
        if (truthy(and(hyp, () => iter(comp(legs, function (x, out) { out.push(and(x, () => (num(x) >= num(hyp)))); })).some(truthy)))) {
          return add(add(add(add(add(add("Tam gi\u00e1c ", name), " vu\u00f4ng t\u1ea1i "), real(v)), " th\u00ec c\u1ea1nh huy\u1ec1n "), real(add(p, q))), " ph\u1ea3i d\u00e0i nh\u1ea5t.");
        }
      }
      return "";
    }
    function _amount(raw, word) {
      let m;
      m = re.search(add(add(word, "\\s*(?:la|bang|=)?\\s*"), _NUM), raw);
      return (truthy(m) ? _num(call(m, "group", 1)) : null);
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
      let raw, m, kind, n, L, ang, side_m, s, A_, B, C_, D_, a, pts, w, h, known_size, diag, known, other, b, d1, d2, q, cos_t, sin_t, ang_a, big, small, hm, off, P, diag_words, cut, o;
      raw = _fold_keep_case(text);
      m = call(_QUAD, "search", raw);
      if (!truthy(m)) {
        return null;
      }
      kind = re.sub("\\s+", "", call(m, "group", 1));
      n = comp(range(2, 6), function (i, out) { out.push(call(m, "group", i)); });
      if (((num(iter(new PySet(n)).length) < num(4)) || (kind === "tugiac"))) {
        return null;
      }
      L = _lengths(text);
      ang = _angles(text, folded);
      function get(...pairs) {
        return ((l) => l.length ? l[0] : null)(comp(pairs, function (p, out) { if (!truthy(call(L, "get", p))) return; out.push(at(L, p)); }));
      }
      side_m = re.search(add("canh\\s*(?:bang|=|la)?\\s*", _NUM), raw);
      s = new _Scene();
      [A_, B, C_, D_] = iter(n);
      if ((kind === "hinhvuong")) {
        a = or(get(add(A_, B), add(B, C_), add(C_, D_), add(D_, A_)), () => (truthy(side_m) ? _num(call(side_m, "group", 1)) : 4.0));
        if (truthy(and(!truthy(side_m), () => _amount(raw, "chu\\s*vi")))) {
          a = div(_amount(raw, "chu\\s*vi"), 4.0);
        }
        pts = [[0, 0], [a, 0], [a, a], [0, a]];
        if (Array.isArray(s.right_angles)) s.right_angles.push(...iter([[D_, A_, B], [A_, B, C_], [B, C_, D_], [C_, D_, A_]]));
        else s.right_angles = add(s.right_angles, [[D_, A_, B], [A_, B, C_], [B, C_, D_], [C_, D_, A_]]);
        call(s.equal, "append", [[A_, B], [B, C_], [C_, D_], [D_, A_]]);
      } else {
        if ((kind === "hinhchunhat")) {
          [w, h] = iter(_rect_sizes(raw, get(add(A_, B), add(C_, D_)), get(add(B, C_), add(A_, D_))));
          known_size = and(w, () => h);
          w = or(w, () => 6.0);
          h = or(h, () => div(mul(w, 2), 3.0));
          if ((!truthy(_holds(_compares(text), new Map([[add(A_, B), w], [add(B, C_), h], [add(A_, D_), h], [add(C_, D_), w]]))) && !truthy(get(add(B, C_), add(A_, D_))) && !truthy(known_size))) {
            h = div(mul(w, 3), 2.0);
          }
          diag = get(add(A_, C_), add(B, D_));
          if (truthy(and(diag, () => and(or(get(add(A_, B), add(C_, D_)), () => get(add(B, C_), add(A_, D_))), () => !truthy(and(get(add(A_, B), add(C_, D_)), () => get(add(B, C_), add(A_, D_)))))))) {
            known = or(get(add(A_, B), add(C_, D_)), () => get(add(B, C_), add(A_, D_)));
            if ((num(diag) <= num(known))) {
              return null;
            }
            other = math.sqrt(sub(mul(diag, diag), mul(known, known)));
            [w, h] = iter((truthy(get(add(A_, B), add(C_, D_))) ? [known, other] : [other, known]));
          }
          pts = [[0, 0], [w, 0], [w, h], [0, h]];
          if (Array.isArray(s.right_angles)) s.right_angles.push(...iter([[D_, A_, B], [A_, B, C_], [B, C_, D_], [C_, D_, A_]]));
          else s.right_angles = add(s.right_angles, [[D_, A_, B], [A_, B, C_], [B, C_, D_], [C_, D_, A_]]);
        } else {
          if ((has(["hinhbinhhanh", "hinhthoi"], kind))) {
            a = or(get(add(A_, B), add(C_, D_)), () => 6.0);
            b = or(get(add(B, C_), add(A_, D_)), () => ((kind === "hinhthoi") ? a : div(mul(a, 2), 3.0)));
            if ((kind === "hinhthoi")) {
              b = a;
              [d1, d2] = iter([get(add(A_, C_)), get(add(B, D_))]);
              if (truthy(and(d1, () => d2))) {
                const same1654 = math.hypot(div(d1, 2), div(d2, 2));
                a = same1654;
                b = same1654;
                q = add(mul(d1, d1), mul(d2, d2));
                [cos_t, sin_t] = iter([div(sub(mul(d1, d1), mul(d2, d2)), q), div(mul(mul(2, d1), d2), q)]);
              } else {
                ang_a = or(call(ang, "get", A_), () => 60.0);
                [cos_t, sin_t] = iter([math.cos(math.radians(ang_a)), math.sin(math.radians(ang_a))]);
              }
            } else {
              ang_a = or(call(ang, "get", A_), () => 60.0);
              [cos_t, sin_t] = iter([math.cos(math.radians(ang_a)), math.sin(math.radians(ang_a))]);
            }
            pts = [[0, 0], [a, 0], [add(a, mul(b, cos_t)), mul(b, sin_t)], [mul(b, cos_t), mul(b, sin_t)]];
            if ((kind !== "hinhthoi")) {
              if (Array.isArray(s.parallel)) s.parallel.push(...iter([[[A_, B], [D_, C_]], [[A_, D_], [B, C_]]]));
              else s.parallel = add(s.parallel, [[[A_, B], [D_, C_]], [[A_, D_], [B, C_]]]);
            }
            if ((kind === "hinhthoi")) {
              call(s.equal, "append", [[A_, B], [B, C_], [C_, D_], [D_, A_]]);
            }
          } else {
            big = or(get(add(A_, B)), () => 6.0);
            small = or(get(add(C_, D_)), () => div(big, 2.0));
            h = (truthy(re.search("vuong\\s*tai\\s*[AD]\\b.*\\b[AD]\\b|vuong\\s*tai\\s*A\\s*va\\s*D", raw)) ? get(add(A_, D_), add(B, C_)) : null);
            hm = re.search(add("(?:duong\\s*cao|chieu\\s*cao)\\s*(?:bang|=|la)?\\s*", _NUM), raw);
            h = or(h, () => or(get("AH", "DH", "CK", "BK"), () => or((truthy(hm) ? _num(call(hm, "group", 1)) : null), () => div(big, 2.0))));
            if (truthy(re.search("vuong\\s*tai", raw))) {
              pts = [[0, 0], [big, 0], [small, h], [0, h]];
              if (Array.isArray(s.right_angles)) s.right_angles.push(...iter([[D_, A_, B], [C_, D_, A_]]));
              else s.right_angles = add(s.right_angles, [[D_, A_, B], [C_, D_, A_]]);
            } else {
              if (truthy(re.search("\\bcan\\b", raw))) {
                off = div(sub(big, small), 2.0);
                pts = [[0, 0], [big, 0], [sub(big, off), h], [off, h]];
                call(s.equal, "append", [[A_, D_], [B, C_]]);
              } else {
                pts = [[0, 0], [big, 0], [mul(big, 0.75), h], [sub(mul(big, 0.75), small), h]];
              }
            }
            call(s.parallel, "append", [[A_, B], [D_, C_]]);
          }
        }
      }
      s.points = new Map((zip(n, comp(pts, function ([x, y], out) { out.push([pyfloat(x), pyfloat(y)]); }))) instanceof Map ? (zip(n, comp(pts, function ([x, y], out) { out.push([pyfloat(x), pyfloat(y)]); }))).entries() : (zip(n, comp(pts, function ([x, y], out) { out.push([pyfloat(x), pyfloat(y)]); }))));
      call(s.polygons, "append", iter(n).slice());
      P = s.points;
      diag_words = re.search("duong\\s*cheo", raw);
      if (truthy(diag_words)) {
        for (const it1692 of iter(re.findall("\\b([A-Z])([A-Z])\\b", slice(raw, call(diag_words, "start"), null))).slice()) {
          [a, b] = iter(it1692);
          if ((has([new PySet([A_, C_]), new PySet([B, D_])], new PySet([a, b])))) {
            call(s, "seg", a, b);
          }
        }
        if (!(iter(comp(s.segments, function (sg, out) { out.push((has([new PySet([A_, C_]), new PySet([B, D_])], new PySet([at(sg, 0), at(sg, 1)])))); })).some(truthy))) {
          call(s, "seg", A_, C_);
          if (truthy(re.search("hai\\s*duong\\s*cheo|cac\\s*duong\\s*cheo", raw))) {
            call(s, "seg", B, D_);
          }
        }
      }
      cut = re.search("cat\\s*nhau\\s*tai\\s*([A-Z])\\b", raw);
      if (truthy(and(cut, () => (!has(P, call(cut, "group", 1)))))) {
        o = _intersect(at(P, A_), at(P, C_), at(P, B), at(P, D_));
        if (truthy(o)) {
          put(P, call(cut, "group", 1), o);
          call(s, "seg", A_, C_);
          call(s, "seg", B, D_);
        }
      }
      _constructions(text, s);
      _measures(text, s);
      return (truthy(_agrees(text, s)) ? call(s, "out") : null);
    }
    function _circle(text, folded) {
      let raw, m, m2, center, r, unit, rt, L, s, P, dk, ends, mid_angle, v, n, t, a, b, ln, h, tt, mname, dist, base, name, radius;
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
        { const tmp1740 = iter([[(-num(r)), 0.0], [r, 0.0]]);
          put(P, call(dk, "group", 1), tmp1740[0]);
          put(P, call(dk, "group", 2), tmp1740[1]);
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
        for (const it1750 of iter([[call(mid_angle, "group", 1), add(90, div(v, 2))], [call(mid_angle, "group", 2), sub(90, div(v, 2))]]).slice()) {
          [n, t] = iter(it1750);
          call(s, "add", n, _ring_point(s, t));
          call(s, "seg", center, n);
        }
        if ((v !== 90)) {
          call(s.angles, "append", new Map([["at", center], ["from", call(mid_angle, "group", 1)], ["to", call(mid_angle, "group", 2)], ["n", 1], ["text", (truthy(call(mid_angle, "group", 3)) ? add(call(call(mid_angle, "group", 3), "replace", ".", ","), "\u00b0") : "")]]));
        } else {
          call(s.right_angles, "append", [call(mid_angle, "group", 1), center, call(mid_angle, "group", 2)]);
        }
      }
      for (const it1758 of iter(re.findall("day\\s*(?:cung\\s*)?([A-Z])([A-Z])\\b", raw)).slice()) {
        [a, b] = iter(it1758);
        if (((has(P, a)) || (has(P, b)))) {
          continue;
        }
        ln = or(call(L, "get", add(a, b)), () => mul(r, 1.2));
        if ((num(ln) >= num(mul(2, r)))) {
          return null;
        }
        h = math.sqrt(sub(mul(r, r), Math.pow(num(div(ln, 2)), num(2))));
        { const tmp1765 = iter([[div((-num(ln)), 2), (-num(h))], [div(ln, 2), (-num(h))]]);
          put(P, a, tmp1765[0]);
          put(P, b, tmp1765[1]);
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
      for (const it1787 of iter(re.findall("ban\\s*kinh\\s+([A-Z])([A-Z])\\b", raw)).slice()) {
        [a, b] = iter(it1787);
        if (((eq(a, center)) && (!has(P, b)))) {
          put(P, b, [mul(r, math.cos(math.radians(40))), mul(r, math.sin(math.radians(40)))]);
          call(s, "seg", a, b);
        }
      }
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
      t = re.sub("[\\u2019\\u02b9\\u2032]", "'", call(figure_more, "name_it", call(figure_more, "latex", text)));
      t = re.sub("[\\u2080-\\u2089]", function (m) { return str(sub(call(m, "group", 0).charCodeAt(0), 8320)); }, t);
      t = re.sub("([A-Z])\\s*_\\s*\\{?\\s*(\\d)\\s*\\}?", "\\1\\2", t);
      marked = "(?<![a-z])([A-Z])('|[0-9](?![0-9/]|[.,][0-9]))";
      names = [];
      for (const it1814 of iter(re.finditer(marked, t)).slice()) {
        m = it1814;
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
      for (const it1893 of iter(names).slice()) {
        n = it1893;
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
      for (const it1907 of iter(at(base, "polygons")).slice()) {
        poly = it1907;
        for (const it1908 of iter(range(iter(poly).length)).slice()) {
          i = it1908;
          call(edges, "append", [at(poly, i), at(poly, mod(add(i, 1), iter(poly).length))]);
        }
      }
      put(base, "segments", iter(at(base, "segments")).slice());
      for (const it1911 of iter(edges).slice()) {
        [a, b] = iter(it1911);
        if (((has(to, a)) && (has(to, b)) && (!eq(new PySet([at(to, a), at(to, b)]), new PySet([a, b]))))) {
          call(at(base, "segments"), "append", [at(to, a), at(to, b), "d"]);
        }
      }
      return base;
    }
    function build(prompt) {
      let figure_more, text, names, folded, builder, scene;
      figure_more = M;
      if (truthy(call(figure_more, "beyond", prompt))) {
        return _transform(prompt);
      }
      [text, names] = iter(_encode(prompt));
      folded = _fold(text);
      for (const it1924 of iter([function (t, _f) { return call(figure_more, "solid", t); }, function (t, _f) { return call(figure_more, "early", t); }, _triangle, _quad, _circle, function (t, _f) { return call(figure_more, "basic", t); }]).slice()) {
        builder = it1924;
        try {
          scene = builder(text, folded);
        } catch (err) {
          if (!(err instanceof Error)) throw err;
          scene = null;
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
    exports._amount = _amount;
    exports._rect_sizes = _rect_sizes;
    exports._quad = _quad;
    exports._circle = _circle;
    exports._encode = _encode;
    exports._decode = _decode;
    exports._IMAGE = _IMAGE;
    exports._transform = _transform;
    exports.build = build;
  })(R);

  /* ================ services/figure_more.py ================ */
  (function (exports) {
    let INK, STROKE, SHADE, _NUM, NOTE_PARAM, _LOW_NAMES, _NO_NAME, _BEYOND, _NAMES, _FUNCS, _TOKEN, _RELS, _POINT_XY, _PLOT, _SHAPES, _AFFINE;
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
      corner = re.search("g\\u00f3c\\s+(?:c\\u00f3\\s+s\\u1ed1\\s+\\u0111o\\s+|b\\u1eb1ng\\s+)?(\\d+(?:[.,]\\d+)?)\\s*(?:\\u00b0|\\u0111\\u1ed9)", t, "i");
      if (truthy(and(corner, () => !truthy(re.search("tam\\s+gi\\u00e1c|h\\u00ecnh|\\u0111\\u01b0\\u1eddng", t, "i"))))) {
        return add(add(add(add(slice(t, null, call(corner, "start")), "g\u00f3c xOy = "), call(corner, "group", 1)), "\u00b0"), slice(t, call(corner, "end"), null));
      }
      corner = re.search("g\\u00f3c\\s+(nh\\u1ecdn|vu\\u00f4ng|t\\u00f9|b\\u1eb9t)\\b", t, "i");
      if (truthy(and(corner, () => !truthy(re.search("tam\\s+gi\\u00e1c|h\\u00ecnh|\\u0111\\u01b0\\u1eddng", t, "i"))))) {
        return add(add(slice(t, null, call(corner, "end")), " xOy"), slice(t, call(corner, "end"), null));
      }
      for (const it92 of iter(_NO_NAME).slice()) {
        [rx_, name] = iter(it92);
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
        if (truthy(and(long, () => and(wide, () => (has(call(m, "group", 0), "nh\u1eadt")))))) {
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
      for (const it145 of iter(range(5)).slice()) {
        _ = it145;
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
      for (const it159 of iter([["\u2212", "-"], ["\u2013", "-"], ["\u2014", "-"], ["\u00a0", " "], ["\u00b2", "^2"], ["\u00b3", "^3"], ["\u2074", "^4"], ["\u207f", "^n"], ["\u02e3", "^x"], ["\u00b7", "*"], ["\u00d7", "*"], ["\u00f7", "/"], ["\u221a", "sqrt"], ["\u221b", "cbrt"], ["\u03c0", "pi"], ["\u2264", "<="], ["\u2265", ">="], ["&lt;", "<"], ["&gt;", ">"], ["{", "("], ["}", ")"], ["tg ", "tan "]]).slice()) {
        [old, new_] = iter(it159);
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
      for (const it358 of iter(range(iter(toks).length, 0, (-1))).slice()) {
        n = it358;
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
      let op, a, c, b;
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
      for (const it430 of iter(slice(node, 1, null)).slice()) {
        k = it430;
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
      for (const it448 of iter(range(1, add(steps, 1))).slice()) {
        i = it448;
        x = add(lo, mul(step_, i));
        cur = f(x);
        if (((prev !== null) && (cur !== null))) {
          if ((num(Math.abs(num(prev))) < num(1e-12))) {
            push(sub(x, step_));
          } else {
            if ((num(mul(prev, cur)) < num(0))) {
              [a, b, fa] = iter([sub(x, step_), x, prev]);
              for (const it456 of iter(range(50)).slice()) {
                _ = it456;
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
      for (const it480 of iter(range(80)).slice()) {
        _ = it480;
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
      for (const it496 of iter(range(1, steps)).slice()) {
        i = it496;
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
      for (const it515 of iter(_find(node, ["/"], [])).slice()) {
        k = it515;
        if (Array.isArray(spots)) spots.push(...iter(_roots(((k) => function (x) { return value(at(k, 2), x); })(k), lo, hi)));
        else spots = add(spots, _roots(((k) => function (x) { return value(at(k, 2), x); })(k), lo, hi));
      }
      for (const it517 of iter(_find(node, ["^"], [])).slice()) {
        k = it517;
        if (truthy(and(uses(at(k, 1), ["x"]), () => (at(at(k, 2), 0) === "neg")))) {
          if (Array.isArray(spots)) spots.push(...iter(_roots(((k) => function (x) { return value(at(k, 1), x); })(k), lo, hi)));
          else spots = add(spots, _roots(((k) => function (x) { return value(at(k, 1), x); })(k), lo, hi));
        }
      }
      for (const it520 of iter(_find(node, ["ln", "log"], [])).slice()) {
        k = it520;
        if (Array.isArray(spots)) spots.push(...iter(_roots(((k) => function (x) { return value(at(k, 1), x); })(k), lo, hi)));
        else spots = add(spots, _roots(((k) => function (x) { return value(at(k, 1), x); })(k), lo, hi));
      }
      for (const it522 of iter(_find(node, ["tan"], [])).slice()) {
        k = it522;
        if (Array.isArray(spots)) spots.push(...iter(_roots(((k) => function (x) { return math.cos(or(value(at(k, 1), x), () => 0.0)); })(k), lo, hi)));
        else spots = add(spots, _roots(((k) => function (x) { return math.cos(or(value(at(k, 1), x), () => 0.0)); })(k), lo, hi));
      }
      for (const it524 of iter(_find(node, ["cot"], [])).slice()) {
        k = it524;
        if (Array.isArray(spots)) spots.push(...iter(_roots(((k) => function (x) { return math.sin(or(value(at(k, 1), x), () => 0.0)); })(k), lo, hi)));
        else spots = add(spots, _roots(((k) => function (x) { return math.sin(or(value(at(k, 1), x), () => 0.0)); })(k), lo, hi));
      }
      out_ = [];
      for (const it527 of iter(sorted(spots, null)).slice()) {
        p = it527;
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
      for (const it539 of iter([1.0, (-1.0)]).slice()) {
        side = it539;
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
      for (const it557 of iter(out_).slice()) {
        [m, b] = iter(it557);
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
      for (const it583 of iter(call(_POINT_XY, "findall", t)).slice()) {
        [n, a, _sep, b] = iter(it583);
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
    function _relations(text) {
      let funcs, verts, others, skipped, last, toks, along, at_, k, i, start, stop, left, right, rel, b, a, cut, p;
      [funcs, verts, others] = iter([[], [], []]);
      [skipped, last] = iter([0, null]);
      if (truthy(re.search("\\\\begin\\s*\\{(?:aligned|cases|array)\\}.*\\b(?:khi|n\\u1ebfu)\\b", call(str(or(text, () => "")), "replace", "\n", " ")))) {
        return [funcs, verts, others, 1];
      }
      for (const it608 of iter(runs(text)).slice()) {
        toks = it608;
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
        for (const it628 of iter(iter(at_).map((v, i) => [i, v])).slice()) {
          [k, i] = iter(it628);
          start = (truthy(k) ? add(at(at_, sub(k, 1)), 1) : 0);
          stop = ((num(add(k, 1)) < num(iter(at_).length)) ? at(at_, add(k, 1)) : iter(toks).length);
          [left, right, rel] = iter([slice(toks, start, i), slice(toks, add(i, 1), stop), at(toks, i)]);
          if ((!truthy(left) || !truthy(right))) {
            continue;
          }
          b = parse(right);
          a = null;
          for (const it636 of iter(range(iter(left).length)).slice()) {
            cut = it636;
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
      for (const it667 of iter([[2.0, 3.0], [(-1.5), 2.5], [3.0, (-1.0)], [0.7, 0.3]]).slice()) {
        [x, y] = iter(it667);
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
      for (const it676 of iter(range(add(steps, 1))).slice()) {
        i = it676;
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
          for (const it697 of iter([1, (-1)]).slice()) {
            s = it697;
            run = [];
            for (const it699 of iter(range((-30), 31)).slice()) {
              i = it699;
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
        for (const it708 of iter(range((-40), 41)).slice()) {
          i = it708;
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
        for (const it729 of iter(names).slice()) {
          n = it729;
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
      for (const it737 of iter(re.finditer("([A-Z](?:\\s*(?:,|va)\\s*[A-Z])*)\\s+(?:lan luot\\s+)?la\\s+(?:cac\\s+|hai\\s+|toa do\\s+)*(giao\\s*diem|dinh|diem cuc|cuc tri)((?:(?!\\b[A-Z]\\s+la\\b)[^.;?]){0,90})", t)).slice()) {
        m = it737;
        names = re.findall("[A-Z]", re.sub("\\bva\\b", ",", call(m, "group", 1)));
        if ((call(m, "group", 2) !== "giao diem")) {
          put_("dinh", names);
          continue;
        }
        roles = axis(call(m, "group", 3));
        if (((num(iter(roles).length) >= num(2)) && (num(iter(names).length) >= num(2)))) {
          for (const it745 of iter(zip(names, roles)).slice()) {
            [n, r] = iter(it745);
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
      for (const it751 of iter(re.finditer("\\b(?:cat|giao)\\b([^.;?]{0,60}?)\\b(?:tai|o)\\b(?=([^.;?]{0,40}))", t)).slice()) {
        m = it751;
        [roles, names] = iter([axis(call(m, "group", 1)), _names_after(call(m, "group", 2))]);
        if (truthy(names)) {
          put_((truthy(roles) ? at(roles, 0) : "giao"), names);
        }
      }
      for (const it755 of iter(re.finditer("\\b(?:dinh|cuc dai|cuc tieu)\\b\\s*(?:la\\s+)?", t)).slice()) {
        m = it755;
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
        for (const it771 of iter(range(40)).slice()) {
          _ = it771;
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
      for (const it780 of iter(range(add(steps, 1))).slice()) {
        i = it780;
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
      for (const it830 of iter(range(iter(poly).length)).slice()) {
        i = it830;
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
      let low, funcs, verts, others, skipped, plot, points, conics, region, want_region, rel, node, con, f, v;
      low = call(plain(text), "lower");
      if (truthy(re.search("o\\s*x\\s*y\\s*z", low))) {
        return [[], [], [], [], [], low, 0];
      }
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
      for (const it864 of iter(others).slice()) {
        [rel, node] = iter(it864);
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
          if (truthy(and(want_region, () => !truthy(or(at(con, 0), () => at(con, 1)))))) {
            call(region, "append", [((at(rel, 0) === "<") ? con : iter(comp(con, function (v, out) { out.push(add((-num(v)), 0.0)); })).slice()), (iter(rel).length === 1)]);
          }
        }
      }
      return [funcs, verts, conics, region, points, low, skipped];
    }
    function _half(funcs, verts, conics, points, region) {
      let need, i, f, h, con, got, _strict, k;
      if (iter(comp(funcs, function (f, out) { out.push(uses(f, ["sin", "cos", "tan", "cot"])); })).some(truthy)) {
        return [mul(2, math.pi), true];
      }
      need = [2.4];
      for (const it891 of iter(iter(funcs).map((v, i) => [i, v])).slice()) {
        [i, f] = iter(it891);
        const g = ((f) => function (x) {
          return value(f, x);
        })(f);
        if (Array.isArray(need)) need.push(...iter(comp(slice(_roots(g, (-10.0), 10.0), null, 6), function (r, out) { out.push(add(Math.abs(num(r)), 1)); })));
        else need = add(need, comp(slice(_roots(g, (-10.0), 10.0), null, 6), function (r, out) { out.push(add(Math.abs(num(r)), 1)); }));
        if (Array.isArray(need)) need.push(...iter(comp(slice(_extrema(g, (-10.0), 10.0), null, 6), function (p, out) { out.push(add(Math.abs(num(at(p, 0))), 1)); })));
        else need = add(need, comp(slice(_extrema(g, (-10.0), 10.0), null, 6), function (p, out) { out.push(add(Math.abs(num(at(p, 0))), 1)); }));
        if (Array.isArray(need)) need.push(...iter(comp(_poles(f, (-10.0), 10.0), function (p, out) { out.push(add(Math.abs(num(p)), 2)); })));
        else need = add(need, comp(_poles(f, (-10.0), 10.0), function (p, out) { out.push(add(Math.abs(num(p)), 2)); }));
        for (const it897 of iter(slice(funcs, add(i, 1), null)).slice()) {
          h = it897;
          if (Array.isArray(need)) need.push(...iter(comp(_roots(_minus(f, h), (-10.0), 10.0), function (r, out) { out.push(add(Math.abs(num(r)), 0.8)); })));
          else need = add(need, comp(_roots(_minus(f, h), (-10.0), 10.0), function (r, out) { out.push(add(Math.abs(num(r)), 0.8)); }));
        }
        if (truthy(uses(f, ["ln", "log", "sqrt"]))) {
          call(need, "append", 5.0);
        }
      }
      for (const it901 of iter(conics).slice()) {
        con = it901;
        got = _conic_curves(con, 4.0);
        if (truthy(got)) {
          call(need, "append", add(add(pick([Math.abs(num(at(at(got, 1), 0))), Math.abs(num(at(at(got, 1), 1)))], null, 1, undefined), at(got, 2)), 0.8));
        }
      }
      for (const it905 of iter(region).slice()) {
        [con, _strict] = iter(it905);
        for (const it906 of iter([at(con, 2), at(con, 3)]).slice()) {
          k = it906;
          if ((num(Math.abs(num(k))) > num(1e-12))) {
            call(need, "append", pick([10.0, add(Math.abs(num(div(at(con, 4), k))), 1.5)], null, -1, undefined));
          }
        }
      }
      if (Array.isArray(need)) need.push(...iter(add(comp(verts, function (v, out) { out.push(add(Math.abs(num(v)), 1)); }), comp(points, function (p, out) { out.push(add(Math.abs(num(at(p, 1))), 0.8)); }))));
      else need = add(need, add(comp(verts, function (v, out) { out.push(add(Math.abs(num(v)), 1)); }), comp(points, function (p, out) { out.push(add(Math.abs(num(at(p, 1))), 0.8)); })));
      return [pick([3.0, pick([12.0, mul(pick(need, null, 1, undefined), 1.15)], null, -1, undefined)], null, 1, undefined), false];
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
    function _domain(text) {
      let t, m, got;
      t = plain(text);
      m = re.search("(?:\\(|\\bvoi|\\btren|\\bkhi)\\s*(?:moi\\s+)?(?:nua\\s+)?(?:doan|khoang)?\\s*(\\(?\\[?\\s*(?:-?\\d+(?:[.,]\\d+)?\\s*(?:<=|<|\\u2264|\\\\leq?)\\s*x|x\\s*(?:<=|>=|<|>|\\u2264|\\u2265|\\\\[lg]eq?)|-?\\d+(?:[.,]\\d+)?\\s*;).{0,24})", t);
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
      for (const it941 of iter(at(scene, "curves")).slice()) {
        run = it941;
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
      for (const it954 of iter(["dots", "dashes"]).slice()) {
        key_ = it954;
        put(scene, key_, comp(at(scene, key_), function (p, out) { if (!(num(lo) <= num(((key_ === "dots") ? at(p, 0) : div(add(at(at(p, 0), 0), at(at(p, 1), 0)), 2.0))) && num(((key_ === "dots") ? at(p, 0) : div(add(at(at(p, 0), 0), at(at(p, 1), 0)), 2.0))) <= num(hi))) return; out.push(p); }));
      }
      put(scene, "texts", comp(at(scene, "texts"), function (p, out) { if (!(num(lo) <= num(at(p, "x")) && num(at(p, "x")) <= num(hi))) return; out.push(p); }));
      for (const it957 of iter([[lo, at(span, 2)], [hi, at(span, 3)]]).slice()) {
        [v, closed] = iter(it957);
        y = ((num(Math.abs(num(v))) < num(100000000.0)) ? value(f, v) : null);
        if (((y === null) || !(iter(comp(runs, function (run, out) { iter([at(run, 0), at(run, (-1))]).forEach(function (q) { out.push((num(Math.abs(num(sub(at(q, 0), v)))) < num(1e-09))); }); })).some(truthy)))) {
          continue;
        }
        if (truthy(closed)) {
          call(at(scene, "dots"), "append", [v, y]);
        } else {
          call(at(scene, "texts"), "append", new Map([["x", v], ["y", y], ["t", ((eq(v, lo)) ? "(" : ")")], ["dx", 0.0], ["dy", 5.0]]));
        }
      }
      return null;
    }
    function graph(text) {
      let funcs, verts, conics, region, points, low, skipped, half, trig, span, ends, scene, slants, poles, tops, marks, peak, crossings, i, k, r, y, v, f, y0, hot, p, limit, con, got, run, steps, wide, names, top, low_y, pad, xs, left, right, extra;
      [funcs, verts, conics, region, points, low, skipped] = iter(_read_graph(text));
      if (!truthy(or(funcs, () => or(conics, () => or(region, () => or((num(iter(points).length) > num(1)), () => and(or(verts, () => points), () => !truthy(skipped)))))))) {
        return null;
      }
      if (truthy(and(points, () => re.search("[A-Z]\\s*\\([^()]*[;,][^()]*[;,][^()]*\\)", str(or(text, () => "")))))) {
        return null;
      }
      [funcs, conics] = iter([slice(funcs, null, 5), slice(conics, null, 3)]);
      [half, trig] = iter(_half(funcs, verts, conics, points, region));
      span = (((iter(funcs).length === 1) && !truthy(or(verts, () => or(conics, () => region)))) ? _domain(text) : null);
      ends = (truthy(span) ? comp([at(span, 0), at(span, 1)], function (v, out) { if (!(num(Math.abs(num(v))) <= num(12))) return; out.push(v); }) : []);
      half = pick(add([half], comp(ends, function (v, out) { out.push(add(Math.abs(num(v)), 0.8)); })), null, 1, undefined);
      scene = new Map([["points", new Map([])], ["segments", []], ["polygons", []], ["circles", []], ["right_angles", []], ["labels", []], ["arcs", []], ["curves", []], ["axes", null], ["parallel", []], ["equal", []], ["exact", true], ["dashes", []], ["dots", []], ["fills", []], ["texts", []], ["arrows", []], ["dcurves", []]]);
      slants = comp(funcs, function (f, out) { out.push(_slants(f)); });
      poles = comp(funcs, function (f, out) { out.push(_poles(f, (-num(half)), half)); });
      tops = comp(funcs, function (f, out) { out.push(_extrema(((f) => function (x) { return value(f, x); })(f), (-num(half)), half)); });
      [marks, peak] = iter([[], 0.0]);
      crossings = [];
      for (const it987 of iter(range(iter(funcs).length)).slice()) {
        i = it987;
        for (const it988 of iter(range(add(i, 1), iter(funcs).length)).slice()) {
          k = it988;
          for (const it989 of iter(slice(_roots(_minus(at(funcs, i), at(funcs, k)), (-num(half)), half), null, 6)).slice()) {
            r = it989;
            y = value(at(funcs, i), r);
            if ((y !== null)) {
              call(crossings, "append", [r, _snap(y)]);
            }
          }
        }
        for (const it993 of iter(verts).slice()) {
          v = it993;
          y = value(at(funcs, i), v);
          if (((y !== null) && (num(Math.abs(num(v))) <= num(half)))) {
            call(crossings, "append", [v, _snap(y)]);
          }
        }
      }
      for (const it997 of iter(iter(funcs).map((v, i) => [i, v])).slice()) {
        [i, f] = iter(it997);
        y0 = value(f, 0.0);
        hot = add(comp(at(tops, i), function (p, out) { out.push(at(p, 1)); }), ((y0 !== null) ? [y0] : []));
        if (Array.isArray(hot)) hot.push(...iter(comp(at(slants, i), function ([m, b], out) { out.push(add(mul(mul(m, half), 0.6), b)); })));
        else hot = add(hot, comp(at(slants, i), function ([m, b], out) { out.push(add(mul(mul(m, half), 0.6), b)); }));
        if (Array.isArray(hot)) hot.push(...iter(comp(ends, function (v, out) { if (!(value(f, v) !== null)) return; out.push(value(f, v)); })));
        else hot = add(hot, comp(ends, function (v, out) { if (!(value(f, v) !== null)) return; out.push(value(f, v)); }));
        for (const it1002 of iter(at(poles, i)).slice()) {
          p = it1002;
          if (Array.isArray(hot)) hot.push(...iter(comp([value(f, sub(p, 1.0)), value(f, add(p, 1.0))], function (v, out) { if (!((v !== null) && !truthy(trig))) return; out.push(v); })));
          else hot = add(hot, comp([value(f, sub(p, 1.0)), value(f, add(p, 1.0))], function (v, out) { if (!((v !== null) && !truthy(trig))) return; out.push(v); }));
        }
        peak = pick(add([peak], comp(hot, function (v, out) { if (!(num(Math.abs(num(v))) < num(40))) return; out.push(Math.abs(num(v))); })), null, 1, undefined);
      }
      peak = pick(add(add([peak], comp(crossings, function (p, out) { if (!(num(Math.abs(num(at(p, 1)))) < num(40))) return; out.push(Math.abs(num(at(p, 1)))); })), comp(points, function (p, out) { out.push(Math.abs(num(at(p, 2)))); })), null, 1, undefined);
      limit = (truthy(trig) ? pick([3.0, mul(1.35, peak)], null, 1, undefined) : pick([half, mul(1.35, peak)], null, 1, undefined));
      for (const it1007 of iter(conics).slice()) {
        con = it1007;
        got = _conic_curves(con, half);
        if (!truthy(got)) {
          continue;
        }
        for (const it1011 of iter(at(got, 0)).slice()) {
          run = it1011;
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
      for (const it1018 of iter(iter(funcs).map((v, i) => [i, v])).slice()) {
        [i, f] = iter(it1018);
        for (const it1019 of iter(_clip_runs(((f) => function (x) { return value(f, x); })(f), (-num(half)), half, limit, at(poles, i), steps)).slice()) {
          run = it1019;
          call(at(scene, "curves"), "append", run);
        }
      }
      for (const it1021 of iter(verts).slice()) {
        v = it1021;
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
      if (!truthy(or(at(scene, "curves"), () => or(at(scene, "points"), () => at(scene, "fills"))))) {
        return null;
      }
      if (truthy(span)) {
        _limit_to(scene, at(funcs, 0), span);
        if (!truthy(at(scene, "curves"))) {
          return null;
        }
      }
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
      put(scene, "axes", new Map([["xmin", left], ["xmax", right], ["ymin", sub(low_y, pad)], ["ymax", add(top, pad)]]));
      put(scene, "dashes", comp(at(scene, "dashes"), function (d, out) { if (!(((num(pick([at(at(d, 0), 0), at(at(d, 1), 0)], null, -1, undefined)) >= num(sub(left, 1e-06))) && (num(pick([at(at(d, 0), 0), at(at(d, 1), 0)], null, 1, undefined)) <= num(add(right, 1e-06)))) || (num(Math.abs(num(sub(at(at(d, 0), 0), at(at(d, 1), 0))))) > num(mul(1.5, half))))) return; out.push(d); }));
      if (truthy(trig)) {
        put(at(scene, "axes"), "pi", 1);
      }
      if (truthy(and(funcs, () => !truthy(or(conics, () => or(points, () => region)))))) {
        put(at(scene, "axes"), "free", 1);
      }
      if (truthy(skipped)) {
        put(scene, "note", NOTE_PARAM);
      }
      put(scene, "labels", comp(at(scene, "points"), function (n, out) { out.push(new Map([["at", n], ["text", n]])); }));
      return scene;
    }
    function unreadable(text) {
      let funcs, _v, conics, region, points, _low, skipped;
      [funcs, _v, conics, region, points, _low, skipped] = iter(_read_graph(text));
      return truthy(and(skipped, () => !truthy(or(funcs, () => or(conics, () => or(region, () => (num(iter(points).length) > num(1))))))));
    }
    function wants(text) {
      let low, funcs, verts, conics, region, points, _low, _skipped;
      low = call(plain(text), "lower");
      if (truthy(re.search("luong\\s*giac|truc\\s*so", low))) {
        return false;
      }
      [funcs, verts, conics, region, points, _low, _skipped] = iter(_read_graph(text));
      return truthy(or(funcs, () => or(verts, () => or(conics, () => or(region, () => or((num(iter(points).length) > num(1)), () => and(points, () => re.search("oxy|toa do|vec\\s*to|mat phang", low))))))));
    }
    function _asymptotes(scene, poles, slants, half, limit) {
      let seen, group, p, m, b, a, c, xs, lo, hi;
      seen = [];
      for (const it1082 of iter(poles).slice()) {
        group = it1082;
        for (const it1083 of iter(group).slice()) {
          p = it1083;
          if (((num(Math.abs(num(p))) > num(1e-09)) && iter(comp(seen, function (q, out) { out.push((num(Math.abs(num(sub(p, q)))) > num(1e-06))); })).every(truthy))) {
            call(seen, "append", p);
            call(at(scene, "dashes"), "append", [[p, (-num(limit))], [p, limit]]);
          }
        }
      }
      for (const it1087 of iter(slants).slice()) {
        group = it1087;
        for (const it1088 of iter(group).slice()) {
          [m, b] = iter(it1088);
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
    function _region(scene, funcs, verts, region, half, limit, low) {
      let poly, con, strict, line, rim, both, f, h, cuts, ends, near, lo, hi, up, down, i, x, a, b;
      if (truthy(region)) {
        poly = [[(-num(half)), (-num(half))], [half, (-num(half))], [half, half], [(-num(half)), half]];
        for (const it1104 of iter(region).slice()) {
          [con, strict] = iter(it1104);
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
      for (const it1135 of iter(range(81)).slice()) {
        i = it1135;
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
      for (const it1148 of iter(iter(funcs).map((v, i) => [i, v])).slice()) {
        [i, f] = iter(it1148);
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
      for (const it1156 of iter(["dinh", "giao", "ox", "oy"]).slice()) {
        role = it1156;
        free = comp(at(spots, role), function (p, out) { if (!(!has(used, p))) return; out.push(p); });
        for (const it1158 of iter(zip(at(names, role), free)).slice()) {
          [n, p] = iter(it1158);
          if ((!has(at(scene, "points"), n))) {
            put(at(scene, "points"), n, p);
            call(used, "append", p);
            _guide(scene, at(p, 0), at(p, 1));
          }
        }
      }
      if (!truthy(trig)) {
        for (const it1164 of iter(slice(add(at(spots, "dinh"), at(spots, "giao")), null, 6)).slice()) {
          p = it1164;
          if (((!has(used, p)) && (num(Math.abs(num(at(p, 1)))) <= num(limit)))) {
            call(used, "append", p);
            call(at(scene, "dots"), "append", p);
            _guide(scene, at(p, 0), at(p, 1));
          }
        }
      }
      for (const it1169 of iter(marks).slice()) {
        p = it1169;
        call(at(scene, "dots"), "append", p);
      }
      return null;
    }
    function _plot_named(scene, points, text) {
      let n, x, y, P, t, drawn, vec, a, b, word, i;
      for (const it1174 of iter(points).slice()) {
        [n, x, y] = iter(it1174);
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
        for (const it1187 of iter(add(vec, re.findall("\\b([A-Z])([A-Z])\\b", t))).slice()) {
          [a, b] = iter(it1187);
          if (((has(P, a)) && (has(P, b)) && (!eq(a, b)) && (!has(at(scene, "arrows"), [a, b])))) {
            call(at(scene, "arrows"), "append", [a, b]);
            call(drawn, "append", new PySet([a, b]));
          }
        }
      }
      for (const it1191 of iter(re.findall("(?:tam giac|tu giac|hinh [a-z ]{3,12}?)\\s+([A-Z]{3,4})\\b", t)).slice()) {
        word = it1191;
        if ((iter(comp(word, function (c, out) { out.push((has(P, c))); })).every(truthy) && (eq(iter(new PySet(word)).length, iter(word).length)))) {
          call(at(scene, "polygons"), "append", iter(word).slice());
          for (const it1194 of iter(range(iter(word).length)).slice()) {
            i = it1194;
            call(drawn, "append", new PySet([at(word, i), at(word, mod(add(i, 1), iter(word).length))]));
          }
        }
      }
      for (const it1196 of iter(re.findall("\\b([A-Z])([A-Z])\\b", t)).slice()) {
        [a, b] = iter(it1196);
        seg(a, b);
      }
      if (!truthy(drawn)) {
        for (const it1199 of iter(points).slice()) {
          [n, x, y] = iter(it1199);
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
      for (const it1239 of iter(re.finditer(add(add("tia\\s+", o), "([a-z]'?)\\s*,?\\s*(?:lay|co|ve|chon)\\s+(?:cac\\s+|hai\\s+|mot\\s+)*(?:diem\\s+)?([A-Z](?:\\s*(?:,|va)\\s*[A-Z])*)(?![A-Za-z])"), raw)).slice()) {
        m = it1239;
        if ((!has(rays, call(m, "group", 1)))) {
          continue;
        }
        key_ = at(rays, call(m, "group", 1));
        for (const it1244 of iter(iter(re.findall("[A-Z]", re.sub("\\bva\\b", ",", call(m, "group", 2)))).map((v, i) => [i, v])).slice()) {
          [k, n] = iter(it1244);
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
            for (const it1254 of iter(s.texts).slice()) {
              t = it1254;
              if ((eq([at(t, "x"), at(t, "y")], q))) {
                { const tmp1256 = iter(far);
                  put(t, "x", tmp1256[0]);
                  put(t, "y", tmp1256[1]);
                }
              }
            }
            const same1257 = far;
            put(s.points, key_, same1257);
            q = same1257;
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
          const same1287 = add(fmt(div(size, 2.0)), "\u00b0");
          put(at(s.angles, 0), "text", same1287);
          put(at(s.angles, 1), "text", same1287);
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
      for (const it1304 of iter(re.findall(add(add("(?:\\b[a-z]'?|\\b)", o), "([a-z]'?)(?![a-zA-Z])"), raw)).slice()) {
        w = it1304;
        if (((!has(rays, w)) && (!has(waiting, w)))) {
          call(waiting, "append", w);
        }
      }
      for (const it1307 of iter(range(3)).slice()) {
        _ = it1307;
        for (const it1308 of iter(iter(waiting).slice()).slice()) {
          w = it1308;
          [deg, by, body] = iter([null, "", ""]);
          for (const it1310 of iter(known).slice()) {
            k = it1310;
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
          { const tmp1328 = iter([deg, key_]);
            put(known, w, tmp1328[0]);
            put(rays, w, tmp1328[1]);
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
      for (const it1338 of iter(re.findall(add(add("\\b", o), "([a-z]'?)(?![a-zA-Z])"), raw)).slice()) {
        w = it1338;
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
      for (const it1347 of iter(iter(slice(names, null, 5)).map((v, i) => [i, v])).slice()) {
        [i, w] = iter(it1347);
        put(rays, w, add("r", str(add(i, 1))));
        _ray(s, o, at(rays, w), (truthy(line) ? mul(180.0, i) : mul(40.0, i)), ((num(iter(names).length) < num(3)) ? 6.0 : 5.0), w);
      }
      return rays;
    }
    function _crossing_lines(raw, text) {
      let m, s, one, two, at_, e1, e2, c, along, lean, a, b, n1, n2, both, names, n, k, right, hit, deg, t, d, o;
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
          { const tmp1366 = iter([p, q]);
            put(s.points, at(ends, 0), tmp1366[0]);
            put(s.points, at(ends, 1), tmp1366[1]);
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
          for (const it1393 of iter(zip(names, [a, b])).slice()) {
            [n, k] = iter(it1393);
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
          call(s.angles, "append", new Map([["at", o], ["from", at(a, 1)], ["to", at(b, 1)], ["n", 1], ["text", add(fmt(deg), "\u00b0")]]));
        }
      }
      return _done(s, text);
    }
    function _line_basic(raw, text) {
      let s, P, col, names, mid, rest, x, i, n, hit, w, ray, m, seg, ab, beam, size, tt, on;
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
        for (const it1432 of iter(iter(names).map((v, i) => [i, v])).slice()) {
          [i, n] = iter(it1432);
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
      { const tmp1458 = iter([[0.0, 0.0], [size, 0.0]]);
        put(P, at(ab, 0), tmp1458[0]);
        put(P, at(ab, 1), tmp1458[1]);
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
    function _polygon(raw, text) {
      let m, first, names, s, n, inside, regular, turn, L, r, name, t, o, p, k, cut, P;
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
        for (const it1512 of iter(zip(names, turn)).slice()) {
          [name, t] = iter(it1512);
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
          for (const it1528 of iter(zip(names, [[0.0, 0.0], [5.2, 0.0], [6.0, 3.4], [1.2, 4.4]])).slice()) {
            [name, p] = iter(it1528);
            put(s.points, name, p);
          }
        } else {
          for (const it1531 of iter(iter(names).map((v, i) => [i, v])).slice()) {
            [k, name] = iter(it1531);
            t = math.radians(add(sub(270.0, div(180.0, n)), div(mul(360.0, k), n)));
            put(s.points, name, [mul(3.4, math.cos(t)), mul((truthy(mod(k, 2)) ? 3.0 : 2.6), math.sin(t))]);
          }
        }
      }
      call(s.polygons, "append", names);
      if (truthy(and(re.search("duong\\s*cheo", raw), () => (n === 4)))) {
        call(s, "seg", at(names, 0), at(names, 2));
        call(s, "seg", at(names, 1), at(names, 3));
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
      { const tmp1570 = iter([[0.0, 0.0], [d, 0.0]]);
        put(s.points, o, tmp1570[0]);
        put(s.points, q, tmp1570[1]);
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
      let t, vals, a, b, v, label, s, parts, lo, hi, step_, w, k, ends, closed, opening, lo_, hi_, _c, _d, x1, x2, i;
      if (!truthy(re.search("truc\\s*so", raw))) {
        return null;
      }
      t = call(call(raw, "replace", "\u2212", "-"), "replace", "\u2013", "-");
      vals = [];
      for (const it1591 of iter(re.findall("(?<![A-Za-z0-9])(-?\\d+(?:[.,]\\d+)?)(?:\\s*/\\s*(\\d+))?(?![A-Za-z0-9])", t)).slice()) {
        [a, b] = iter(it1591);
        v = div(_f(a), (truthy(and(b, () => pyfloat(b))) ? pyfloat(b) : 1.0));
        label = add(call(a, "replace", ".", ","), (truthy(b) ? add("/", b) : ""));
        if (iter(comp(vals, function (q, out) { out.push((!eq(label, at(q, 1)))); })).every(truthy)) {
          call(vals, "append", [v, label]);
        }
      }
      if ((!truthy(vals) || (num(pick(comp(vals, function (v, out) { out.push(Math.abs(num(at(v, 0)))); }), null, 1, undefined)) > num(1000)))) {
        return null;
      }
      s = new (_rules()._Scene)();
      parts = _intervals(raw);
      [lo, hi] = iter([pick(add([0.0], comp(vals, function (v, out) { out.push(at(v, 0)); })), null, -1, undefined), pick(add([0.0], comp(vals, function (v, out) { out.push(at(v, 0)); })), null, 1, undefined)]);
      step_ = 1.0;
      while ((num(div(sub(hi, lo), step_)) > num(10))) {
        step_ = mul(step_, ((has([1.0, 10.0, 100.0], step_)) ? 2.0 : 5.0));
      }
      [a, b] = iter([mul(sub(math.floor(div(lo, step_)), 1), step_), mul(add(math.ceil(div(hi, step_)), 1), step_)]);
      w = sub(b, a);
      _far(s, "l1a", a, 0.0, "");
      _far(s, "l1b", add(b, mul(0.04, w)), 0.0, "");
      call(s.arrows, "append", ["l1a", "l1b"]);
      k = add(a, step_);
      while ((num(k) < num(sub(b, 1e-09)))) {
        call(s.curves, "append", [[k, mul((-0.012), w)], [k, mul(0.012, w)]]);
        if (iter(comp(vals, function (v, out) { out.push((num(Math.abs(num(sub(k, at(v, 0))))) > num(1e-09))); })).every(truthy)) {
          call(s.texts, "append", new Map([["x", k], ["y", 0.0], ["t", fmt(k)], ["dx", 0.0], ["dy", 24.0]]));
        }
        if (Array.isArray(k)) k.push(...iter(step_));
        else k = add(k, step_);
      }
      for (const it1615 of iter(vals).slice()) {
        [v, label] = iter(it1615);
        ends = comp(parts, function (p, out) { if (!(has([at(p, 0), at(p, 1)], v))) return; out.push([((eq(at(p, 0), v)) ? at(p, 2) : at(p, 3)), (eq(at(p, 0), v))]); });
        if (truthy(ends)) {
          [closed, opening] = iter(at(ends, 0));
          call(s.texts, "append", new Map([["x", v], ["y", 0.0], ["t", (truthy(opening) ? (truthy(closed) ? "[" : "(") : (truthy(closed) ? "]" : ")"))], ["dx", 0.0], ["dy", 5.0]]));
          call(s.texts, "append", new Map([["x", v], ["y", 0.0], ["t", label], ["dx", 0.0], ["dy", 24.0]]));
          continue;
        }
        call(s.dots, "append", [v, 0.0]);
        call(s.texts, "append", new Map([["x", v], ["y", 0.0], ["t", label], ["dx", 0.0], ["dy", (-12.0)]]));
      }
      for (const it1624 of iter(parts).slice()) {
        [lo_, hi_, _c, _d] = iter(it1624);
        [x1, x2] = iter([pick([lo_, a], null, 1, undefined), pick([hi_, b], null, -1, undefined)]);
        for (const it1626 of iter(range((-3), 4)).slice()) {
          i = it1626;
          call(s.curves, "append", [[x1, mul(mul(0.0025, w), i)], [x2, mul(mul(0.0025, w), i)]]);
        }
      }
      return call(s, "out");
    }
    function _intervals(raw) {
      let t, n, m, out_, op, v;
      t = call(call(call(call(call(call(raw, "replace", "\u2264", "<="), "replace", "\u2265", ">="), "replace", "\\leq", "<="), "replace", "\\geq", ">="), "replace", "\\le", "<="), "replace", "\\ge", ">=");
      t = call(call(t, "replace", "\\infty", "\u221e"), "replace", "\u2212", "-");
      n = "(-?\\d+(?:[.,]\\d+)?)";
      m = re.search(add(add(n, "\\s*(<=|<)\\s*x\\s*(<=|<)\\s*"), n), t);
      if (truthy(m)) {
        return [[_f(call(m, "group", 1)), _f(call(m, "group", 4)), (call(m, "group", 2) === "<="), (call(m, "group", 3) === "<=")]];
      }
      m = re.search(add(add(add(add("([\\[(])\\s*(?:", n), "|-\\s*\\u221e)\\s*;\\s*(?:"), n), "|\\+?\\s*\\u221e)\\s*([\\])])"), t);
      if (truthy(and(m, () => or(call(m, "group", 2), () => call(m, "group", 3))))) {
        return [[(truthy(call(m, "group", 2)) ? _f(call(m, "group", 2)) : (-1000000000.0)), (truthy(call(m, "group", 3)) ? _f(call(m, "group", 3)) : 1000000000.0), (call(m, "group", 1) === "["), (call(m, "group", 4) === "]")]];
      }
      out_ = [];
      for (const it1643 of iter(re.findall(add("x\\s*(<=|>=|<|>)\\s*", n), t)).slice()) {
        [op, v] = iter(it1643);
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
      for (const it1652 of iter([["O", 0.0, 0.0], ["A", 1.0, 0.0], ["B", 0.0, 1.0], ["A'", (-1.0), 0.0], ["B'", 0.0, (-1.0)]]).slice()) {
        [n, x, y] = iter(it1652);
        put(s.points, n, [x, y]);
      }
      call(s.circles, "append", new Map([["center", "O"], ["r", 1.0]]));
      for (const it1655 of iter([["l1a", "l1b", "x", [(-1.35), 0.0], [1.4, 0.0]], ["l2a", "l2b", "y", [0.0, (-1.35)], [0.0, 1.4]]]).slice()) {
        [a, b, t, p, q] = iter(it1655);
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
      for (const it1684 of iter(re.findall("\\b([A-Z])([A-Z])\\b", raw)).slice()) {
        [a, b] = iter(it1684);
        if (((!eq(a, b)) && (!has(got, [a, b])))) {
          call(got, "append", [a, b]);
        }
      }
      if (!truthy(got)) {
        return null;
      }
      s = new (_rules()._Scene)();
      spots = [[0.0, 0.0], [4.6, 0.9], [1.6, 3.4], [6.0, 4.0], [(-1.4), 1.8], [3.0, (-1.8)]];
      for (const it1691 of iter(comp(got, function (pair, out) { iter(pair).forEach(function (x) { out.push(x); }); })).slice()) {
        n = it1691;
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
      for (const it1709 of iter([function () { return _number_line(raw); }, function () { return _angle_basic(raw, text); }, function () { return _crossing_lines(raw, text); }, function () { return _vectors(raw, text); }, function () { return _line_basic(raw, text); }]).slice()) {
        build = it1709;
        got = build();
        if (truthy(got)) {
          return got;
        }
      }
      return null;
    }
    _AFFINE = ["mid", "on", "on2", "ext", "free", "free2", "cut", "cut2"];
    function _solid_done(s, text, faces, edges) {
      let R_, P, before_, fixed, i, seg, need, seen;
      R_ = _rules();
      P = s.points;
      before_ = iter(s.segments).length;
      call(R_, "_constructions", text, s, null, _AFFINE);
      function support(n) {
        let a, b, foot, t;
        if ((iter(comp(faces, function (f, out) { out.push((has(f, n))); })).some(truthy) || (!has(P, n)))) {
          return [n];
        }
        for (const it1734 of iter(edges).slice()) {
          [a, b] = iter(it1734);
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
      for (const it1741 of iter(iter(s.segments).map((v, i) => [i, v])).slice()) {
        [i, seg] = iter(it1741);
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
      let n, L, cube, side, base, w, dep, h, k, lean, s, flat, i, a, b, d, faces, edges;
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
      w = (truthy(cube) ? base : size(1, 2, size(3, 0, base)));
      dep = (truthy(cube) ? base : size(0, 1, size(2, 3, mul(base, 0.7))));
      h = (truthy(cube) ? base : size(0, 4, size(1, 5, mul(base, 0.75))));
      k = mul(0.42, dep);
      lean = (truthy(or(cube, () => re.search("chu\\s*nhat|dung|lang\\s*tru\\s+tu\\s*giac\\s+deu", raw))) ? 0.0 : mul(0.22, h));
      s = new (_rules()._Scene)();
      flat = [[k, mul(0.9, k)], [0.0, 0.0], [w, 0.0], [add(w, k), mul(0.9, k)]];
      for (const it1771 of iter(range(4)).slice()) {
        i = it1771;
        put(s.points, at(n, i), [pyfloat(at(at(flat, i), 0)), pyfloat(at(at(flat, i), 1))]);
        put(s.points, at(n, add(i, 4)), [add(at(at(flat, i), 0), lean), add(at(at(flat, i), 1), h)]);
      }
      for (const it1774 of iter([[0, 1, 1], [0, 3, 1], [0, 4, 1], [1, 2, 0], [2, 3, 0], [1, 5, 0], [2, 6, 0], [3, 7, 0], [4, 5, 0], [5, 6, 0], [6, 7, 0], [7, 4, 0]]).slice()) {
        [a, b, d] = iter(it1774);
        call(s, "seg", at(n, a), at(n, b), truthy(d));
      }
      faces = [[at(n, 1), at(n, 2), at(n, 6), at(n, 5)], [at(n, 2), at(n, 3), at(n, 7), at(n, 6)], [at(n, 4), at(n, 5), at(n, 6), at(n, 7)]];
      edges = comp(s.segments, function (x, out) { out.push([at(x, 0), at(x, 1)]); });
      return _solid_done(s, text, faces, edges);
    }
    function _prism(raw, text, m) {
      let n, s, flat, h, lean, i, a, b, d, faces;
      n = iter(call(call(call(m, "group", 0), "replace", ".", ""), "replace", " ", "")).slice();
      if ((num(iter(new PySet(n)).length) < num(6))) {
        return null;
      }
      s = new (_rules()._Scene)();
      [flat, h] = iter([[[0.0, 0.0], [1.9, (-1.5)], [5.2, 0.0]], 4.4]);
      lean = (truthy(re.search("\\bxien\\b", raw)) ? 1.1 : 0.0);
      for (const it1789 of iter(range(3)).slice()) {
        i = it1789;
        put(s.points, at(n, i), at(flat, i));
        put(s.points, at(n, add(i, 3)), [add(at(at(flat, i), 0), lean), add(at(at(flat, i), 1), h)]);
      }
      for (const it1792 of iter([[0, 1, 0], [1, 2, 0], [0, 2, 1], [0, 3, 0], [1, 4, 0], [2, 5, 0], [3, 4, 0], [4, 5, 0], [3, 5, 0]]).slice()) {
        [a, b, d] = iter(it1792);
        call(s, "seg", at(n, a), at(n, b), truthy(d));
      }
      faces = [[at(n, 0), at(n, 1), at(n, 4), at(n, 3)], [at(n, 1), at(n, 2), at(n, 5), at(n, 4)], [at(n, 3), at(n, 4), at(n, 5)]];
      return _solid_done(s, text, faces, comp(s.segments, function (x, out) { out.push([at(x, 0), at(x, 1)]); }));
    }
    function _pyramid(raw, text, top, base) {
      let s, P, n, flat, ab, cd, long_cd, name, p, up, foot, high, cx, cy, R_, even, o, center, on, at_, back, i, j, near, faces, edges;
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
      for (const it1815 of iter(zip(base, flat)).slice()) {
        [name, p] = iter(it1815);
        put(P, name, p);
      }
      up = re.search(add(add(add(add("\\b(?:", top), "([A-Z])|([A-Z])"), top), ")\\s+(?:vuong\\s*goc|\\u22a5)\\s*(?:voi\\s+)?(?:day|mat\\s*(?:phang\\s*)?(?:day)?\\s*\\(?|mp\\s*\\(?|\\()"), raw);
      foot = "";
      if (truthy(up)) {
        foot = or(call(up, "group", 1), () => call(up, "group", 2));
      }
      high = re.search(add(add("(?:duong\\s*cao|chieu\\s*cao)\\s+(?:la\\s+)?", top), "([A-Z])\\b"), raw);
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
      back = ((n === 3) ? [[0, 2]] : [[0, 1], [0, 3]]);
      for (const it1846 of iter(range(n)).slice()) {
        i = it1846;
        j = mod(add(i, 1), n);
        call(s, "seg", at(base, i), at(base, j), (has(back, [pick([i, j], null, -1, undefined), pick([i, j], null, 1, undefined)])));
      }
      for (const it1849 of iter(range(n)).slice()) {
        i = it1849;
        call(s, "seg", top, at(base, i), ((n === 4) && (i === 0)));
      }
      if (truthy(and(or(even, () => center), () => (n === 4)))) {
        call(s, "seg", at(base, 0), at(base, 2), true);
        call(s, "seg", at(base, 1), at(base, 3), true);
      }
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
      faces = ((n === 3) ? [[top, at(base, 0), at(base, 1)], [top, at(base, 1), at(base, 2)]] : [[top, at(base, 1), at(base, 2)], [top, at(base, 2), at(base, 3)]]);
      edges = add(comp(s.segments, function (x, out) { out.push([at(x, 0), at(x, 1)]); }), ((n === 4) ? [[at(base, 0), at(base, 2)], [at(base, 1), at(base, 3)]] : []));
      return _solid_done(s, text, faces, edges);
    }
    function _measure_of(raw, words) {
      let m;
      m = re.search(add(add(add(add("(?:", words), ")\\s*(?:[a-zA-Z]\\s*)?(?:day\\s*)?(?:bang|=|la)?\\s*("), _NUM), ")\\s*(cm|dm|mm|m)?\\b"), raw);
      return (truthy(m) ? [_f(call(m, "group", 1)), (truthy(call(m, "group", 2)) ? add(add(call(m, "group", 1), " "), call(m, "group", 2)) : call(m, "group", 1))] : [null, ""]);
    }
    function _round_solid(raw, text) {
      let kind, s, r, rt, d, _dt, h, ht, ratio, R_, k, o, a, H, h2, top, name, x, y;
      kind = re.search("(?:hinh|khoi)\\s+(tru|non|cau)\\b|\\b(mat)\\s+cau\\b", raw);
      if (truthy(or(!truthy(kind), () => re.search("lang\\s*tru", raw)))) {
        return null;
      }
      kind = or(call(kind, "group", 1), () => "cau");
      s = new (_rules()._Scene)();
      [r, rt] = iter(_measure_of(raw, "ban kinh(?: duong tron)?"));
      [d, _dt] = iter(_measure_of(raw, "duong kinh"));
      [h, ht] = iter(_measure_of(raw, "chieu cao|duong cao|cao"));
      r = or(r, () => (truthy(d) ? div(d, 2.0) : null));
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
        H = mul(R_, ratio);
        call(s.curves, "append", _ring(0.0, 0.0, R_, mul(R_, k), 180.0, 180.0, 40));
        call(s.dcurves, "append", _ring(0.0, 0.0, R_, mul(R_, k), 0.0, 180.0, 40));
        call(s, "seg", o, a, true);
        if (truthy(and((kind === "non"), () => re.search("non\\s+cut", raw)))) {
          [h2, top] = iter([mul(H, 0.75), add(o, "'")]);
          put(s.points, top, [0.0, h2]);
          put(s.points, ((a === "A") ? "B" : "C"), [mul(R_, 0.5), h2]);
          _far(s, "l1a", (-num(R_)), 0.0, "");
          _far(s, "l1b", mul((-num(R_)), 0.5), h2, "");
          call(s.curves, "append", _ring(0.0, h2, mul(R_, 0.5), mul(mul(R_, k), 0.5), 0.0, 360.0, 72));
          call(s, "seg", "l1a", "l1b");
          call(s, "seg", a, ((a === "A") ? "B" : "C"));
          call(s, "seg", top, ((a === "A") ? "B" : "C"));
        } else {
          if ((kind === "non")) {
            top = re.search("\\bdinh\\s+([A-Z])\\b", raw);
            top = (truthy(and(top, () => (!has(s.points, call(top, "group", 1))))) ? call(top, "group", 1) : "S");
            put(s.points, top, [0.0, H]);
            _far(s, "l1a", (-num(R_)), 0.0, "");
            call(s, "seg", top, a);
            call(s, "seg", top, "l1a");
          } else {
            top = add(o, "'");
            put(s.points, top, [0.0, H]);
            for (const it1924 of iter([["l1a", (-num(R_)), 0.0], ["l1b", (-num(R_)), H], ["l2b", R_, H]]).slice()) {
              [name, x, y] = iter(it1924);
              _far(s, name, x, y, "");
            }
            call(s.curves, "append", _ring(0.0, H, R_, mul(R_, k), 0.0, 360.0, 72));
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
      let raw, got, m;
      raw = plain(text);
      got = _round_solid(raw, text);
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
      for (const it1984 of iter(or(call(scene, "get", "dashes"), () => [])).slice()) {
        [a, b] = iter(it1984);
        for (const it1985 of iter([[a, b], [b, a]]).slice()) {
          [p, q] = iter(it1985);
          if ((num(add(Math.abs(num(sub(at(p, 0), x))), Math.abs(num(sub(at(p, 1), y))))) < num(1e-09))) {
            ray(to_px(at(q, 0), at(q, 1)));
          }
        }
      }
      return null;
    }
    function before(scene, to_px, parts) {
      let poly;
      for (const it1992 of iter(or(call(scene, "get", "fills"), () => [])).slice()) {
        poly = it1992;
        call(parts, "append", mod("<polygon points=\"%s\" fill=\"%s\" fill-opacity=\"0.75\" stroke=\"none\"/>", [call(" ", "join", comp(poly, function ([x, y], out) { out.push(_xy(to_px(x, y))); })), SHADE]));
      }
      return null;
    }
    function _text(x, y, size, body) {
      return mod("<text x=\"%s\" y=\"%s\" font-family=\"Arial, sans-serif\" font-size=\"%d\" fill=\"%s\" text-anchor=\"middle\">%s</text>", [fmt(x), fmt(y), size, INK, body]);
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
      for (const it2011 of iter(range(count)).slice()) {
        k = it2011;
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
      let a, b, p, q, run, g, names, cx, cy, body, m, d, n, s, gap, k, w, t, x, y;
      for (const it2036 of iter(or(call(scene, "get", "dashes"), () => [])).slice()) {
        [a, b] = iter(it2036);
        [p, q] = iter([to_px(at(a, 0), at(a, 1)), to_px(at(b, 0), at(b, 1))]);
        call(parts, "append", mod("<line x1=\"%s\" y1=\"%s\" x2=\"%s\" y2=\"%s\" stroke=\"%s\" stroke-width=\"1.2\" stroke-dasharray=\"5 4\"/>", [fmt(at(p, 0)), fmt(at(p, 1)), fmt(at(q, 0)), fmt(at(q, 1)), STROKE]));
      }
      for (const it2040 of iter(or(call(scene, "get", "dcurves"), () => [])).slice()) {
        run = it2040;
        call(parts, "append", mod("<polyline points=\"%s\" fill=\"none\" stroke=\"%s\" stroke-width=\"1.5\" stroke-dasharray=\"6 5\"/>", [call(" ", "join", comp(run, function ([x, y], out) { out.push(_xy(to_px(x, y))); })), STROKE]));
      }
      for (const it2043 of iter(or(call(scene, "get", "arrows"), () => [])).slice()) {
        [a, b] = iter(it2043);
        call(parts, "append", _arrow(px(a), px(b)));
      }
      for (const it2045 of iter(or(call(scene, "get", "angles"), () => [])).slice()) {
        g = it2045;
        call(parts, "append", _angle_mark(px(at(g, "from")), px(at(g, "at")), px(at(g, "to")), at(g, "n"), at(g, "text"), call(g, "get", "r", 0)));
      }
      names = iter(at(scene, "points")).slice();
      if (truthy(call(scene, "get", "lengths"))) {
        cx = div(iter(comp(names, function (n, out) { out.push(at(px(n), 0)); })).reduce((s, v) => s + num(v), 0), iter(names).length);
        cy = div(iter(comp(names, function (n, out) { out.push(at(px(n), 1)); })).reduce((s, v) => s + num(v), 0), iter(names).length);
        for (const it2051 of iter(at(scene, "lengths")).slice()) {
          [a, b, body] = iter(it2051);
          [p, q] = iter([px(a), px(b)]);
          m = [div(add(at(p, 0), at(q, 0)), 2.0), div(add(at(p, 1), at(q, 1)), 2.0)];
          d = or(math.sqrt(add(Math.pow(num(sub(at(q, 0), at(p, 0))), num(2)), Math.pow(num(sub(at(q, 1), at(p, 1))), num(2)))), () => 1.0);
          n = [div((-num(sub(at(q, 1), at(p, 1)))), d), div(sub(at(q, 0), at(p, 0)), d)];
          s = ((num(add(mul(at(n, 0), sub(at(m, 0), cx)), mul(at(n, 1), sub(at(m, 1), cy)))) >= num((-1e-09))) ? 1.0 : (-1.0));
          gap = add(11.0, mul(9.0, Math.abs(num(at(n, 0)))));
          if (iter(comp(or(call(scene, "get", "polygons"), () => []), function (poly, out) { out.push(((has(poly, a)) && (has(poly, b)) && (!has([1, sub(iter(poly).length, 1)], mod(sub(call(poly, "index", a), call(poly, "index", b)), iter(poly).length))))); })).some(truthy)) {
            m = [add(at(p, 0), mul(0.27, sub(at(q, 0), at(p, 0)))), add(at(p, 1), mul(0.27, sub(at(q, 1), at(p, 1))))];
          }
          for (const it2061 of iter(names).slice()) {
            k = it2061;
            w = px(k);
            t = div(add(mul(sub(at(w, 0), at(p, 0)), sub(at(q, 0), at(p, 0))), mul(sub(at(w, 1), at(p, 1)), sub(at(q, 1), at(p, 1)))), mul(d, d));
            if (((num(0.02) < num(t) && num(t) < num(0.98)) && (num(Math.abs(num(add(mul(sub(at(w, 0), at(p, 0)), at(n, 0)), mul(sub(at(w, 1), at(p, 1)), at(n, 1)))))) < num(0.5)))) {
              gap = add(gap, 13.0);
            }
          }
          call(parts, "append", _text(add(at(m, 0), mul(mul(s, at(n, 0)), gap)), add(add(at(m, 1), mul(mul(s, at(n, 1)), gap)), 4), 12, body));
        }
      }
      for (const it2067 of iter(or(call(scene, "get", "texts"), () => [])).slice()) {
        t = it2067;
        p = to_px(at(t, "x"), at(t, "y"));
        call(parts, "append", _text(add(at(p, 0), at(t, "dx")), add(at(p, 1), at(t, "dy")), 15, at(t, "t")));
      }
      for (const it2070 of iter(or(call(scene, "get", "dots"), () => [])).slice()) {
        [x, y] = iter(it2070);
        p = to_px(x, y);
        call(parts, "append", mod("<circle cx=\"%s\" cy=\"%s\" r=\"2.6\" fill=\"%s\"/>", [fmt(at(p, 0)), fmt(at(p, 1)), INK]));
      }
      return null;
    }
    function pi_ticks(meta, to_px) {
      let parts, texts, lo, hi, names, k, x, p;
      [parts, texts] = iter([[], []]);
      [lo, hi] = iter([at(meta, "min_x"), add(at(meta, "min_x"), at(meta, "span_x"))]);
      names = new Map([[1, "\u03c0/2"], [2, "\u03c0"], [3, "3\u03c0/2"], [4, "2\u03c0"]]);
      for (const it2080 of iter([(-4), (-3), (-2), (-1), 1, 2, 3, 4]).slice()) {
        k = it2080;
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
      for (const it2102 of iter(["fills", "dcurves", "dashes"]).slice()) {
        key_ = it2102;
        for (const it2103 of iter(or(call(scene, "get", key_), () => [])).slice()) {
          run = it2103;
          for (const it2104 of iter(run).slice()) {
            [x, y] = iter(it2104);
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
    exports._domain = _domain;
    exports._limit_to = _limit_to;
    exports.graph = graph;
    exports.unreadable = unreadable;
    exports.wants = wants;
    exports._asymptotes = _asymptotes;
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
    exports._crossing_lines = _crossing_lines;
    exports._line_basic = _line_basic;
    exports._SHAPES = _SHAPES;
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
    exports._angle_mark = _angle_mark;
    exports._arrow = _arrow;
    exports.after = after;
    exports.pi_ticks = pi_ticks;
    exports.unit_x = unit_x;
    exports.window = window;
  })(M);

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
    function _clean(text) {
      let figure_more, t;
      figure_more = M;
      t = re.sub("(\\d)\\s*\\\\,\\s*(\\d{3})(?!\\d)", "\\1\\2", str(or(text, () => "")));
      t = call(call(call(call(call(figure_more, "latex", t), "replace", "$", " "), "replace", "\\%", "%"), "replace", "\u2212", "-"), "replace", "\u2013", "-");
      t = re.sub("(\\d)\\{,\\}(\\d)", "\\1,\\2", t);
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
      let t;
      t = re.sub("^(?:\\s*(?:v\u00e0|g\u1ed3m|c\u00f3|l\u00e0|v\u1edbi|trong \u0111\u00f3|[-:=|,.])(?=\\s|$)\\s*)+", "", call(name, "strip"), "i");
      t = re.sub("(?:\\s*(?:\\s(?:l\u00e0|c\u00f3|\u0111\u01b0\u1ee3c|\u0111\u1ea1t|b\u00e1n \u0111\u01b0\u1ee3c|chi\u1ebfm|b\u1eb1ng|th\u00edch|v\u1edbi)|[-:=|,]))+$", "", t, "i");
      return call(t, "strip");
    }
    function _pair(seg) {
      let m, name, unit, v, glued;
      m = re.match(add(add("^(.*\\S)\\s*(?<![\\d.,])(", _VAL), ")\\s*(%|[^\\d%:|]*)$"), seg);
      if (!truthy(m)) {
        return null;
      }
      [name, unit] = iter([_tidy(call(m, "group", 1)), call(call(m, "group", 3), "strip", " .)")]);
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
      for (const it88 of iter(segs).slice()) {
        seg = it88;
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
      if ((iter(comp(rows, function ([n, _v], out) { out.push((!truthy(n) || (num(iter(n).length) > num(40)))); })).some(truthy) || (num(iter(new PySet(comp(rows, function ([n, _v], out) { out.push(call(n, "lower")); }))).length) < num(iter(rows).length)))) {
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
      for (const it122 of iter(_cut(text, "[;\\n]|\\.(?=\\s|$)")).slice()) {
        line = it122;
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
        { const tmp133 = iter([add(add(lead, " "), slice(at(at(rows, 0), 0), null, k)), call(slice(at(at(rows, 0), 0), add(k, 1), null), "strip")]);
          lead = tmp133[0];
          put(at(rows, 0), 0, tmp133[1]);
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
    function _in_turn(text) {
      let m, unit, values, chunk, rx_, part, v, names, n, lead, last, first;
      m = re.search("^(.*?)\\s(?:l\u1ea7n\\s*l\u01b0\u1ee3t|t\u01b0\u01a1ng\\s*\u1ee9ng)\\s*((?:l\u00e0|c\u00f3|b\u1eb1ng|\u0111\u1ea1t|\u0111\u01b0\u1ee3c|b\u00e1n \u0111\u01b0\u1ee3c|:)?\\s*:?)\\s*(-?\\d.*)$", call(text, "replace", "\n", " "), "i");
      if (!truthy(m)) {
        return null;
      }
      [unit, values] = iter(["", []]);
      chunk = at(_cut(call(m, "group", 3), "\\.(?=\\s|$)"), 0);
      for (const it168 of iter([",(?!\\d)|;|\\sv\u00e0\\s", "[,;]|\\sv\u00e0\\s"]).slice()) {
        rx_ = it168;
        [values, unit] = iter([[], ""]);
        for (const it170 of iter(_cut(chunk, rx_)).slice()) {
          part = it170;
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
      { const tmp190 = iter(_tail(at(names, 0), iter(_words(at(names, 1))).length));
        first = tmp190[0];
        put(names, 0, tmp190[1]);
      }
      if (iter(comp(names, function (x, out) { out.push((!truthy(x) || (num(iter(x).length) > num(40)))); })).some(truthy)) {
        return null;
      }
      return new Map([["cats", names], ["series", [["", values]]], ["lead", call(add(add(lead, " "), first), "strip")], ["unit", unit]]);
    }
    function _nested(text) {
      let groups, lead, unit, outer, hit, k, ch, rows, keys, low, first, head, names, series, i, g, turned;
      [groups, lead, unit] = iter([[], "", ""]);
      for (const it199 of iter(_cut(text, ";|\\n|\\.(?=\\s|$)")).slice()) {
        outer = it199;
        hit = null;
        for (const it201 of iter(iter(outer).map((v, i) => [i, v])).slice()) {
          [k, ch] = iter(it201);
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
      for (const it219 of iter(iter(groups).map((v, i) => [i, v])).slice()) {
        [i, g] = iter(it219);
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
      t = re.sub("^(?:(?:h\u00ecnh|d\u1ea1ng|c\u1ed9t|k\u00e9p|\u0111\u01a1n|qu\u1ea1t|tr\u00f2n|\u0111o\u1ea1n|th\u1eb3ng|tranh|t\u1ea7n s\u1ed1|t\u01b0\u01a1ng \u0111\u1ed1i|gh\u00e9p nh\u00f3m|bi\u1ec3u di\u1ec5n|th\u1ec3 hi\u1ec7n|cho bi\u1ebft|minh ho\u1ea1|minh h\u1ecda|v\u1ec1|c\u1ee7a|sau|g\u1ed3m|s\u1ed1 li\u1ec7u|b\u1ea3ng|d\u1eef li\u1ec7u|v\u1edbi|cho)(?=\\s|$|[:,.])[\\s:,.]*)+", "", t, "i");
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
      for (const it265 of iter([["qu\u1ea1t|bi\u1ec3u \u0111\u1ed3 (?:h\u00ecnh )?tr\u00f2n", "pie"], ["\u0111o\u1ea1n th\u1eb3ng|g\u1ea5p kh\u00fac|bi\u1ec3u \u0111\u1ed3 \u0111\u01b0\u1eddng", "line"], ["bi\u1ec3u \u0111\u1ed3 (?:h\u00ecnh )?c\u1ed9t|\\sc\u1ed9t", "bar"], ["bi\u1ec3u \u0111\u1ed3 tranh", "icon"]]).slice()) {
        [rx_, form] = iter(it265);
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
      let t, each, data, cats, series, form, values, unit, chart, spans, scene;
      if (!truthy(re.search("bi\u1ec3u\\s*\u0111\u1ed3", str(or(text, () => "")), "i"))) {
        return null;
      }
      t = _clean(text);
      each = re.search(add(add("\\(?\\s*m\u1ed7i\\s[^,.;()|\\d]{0,40}(", _VAL), ")\\s*([^,.;()|\\d]{0,24})\\)?"), t, "i");
      if (truthy(and(each, () => re.search("bi\u1ec3u\\s*\u0111\u1ed3\\s*tranh", t, "i")))) {
        t = call(t, "replace", call(each, "group", 0), " ");
      } else {
        each = null;
      }
      data = ((has(t, "|")) ? _table(t) : or(_in_turn(t), () => or(_nested(t), () => _flat(t))));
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
      }
      if (((form === "pie") && (unit === "%") && (num(Math.abs(num(sub(iter(values).reduce((s, v) => s + num(v), 0), 100)))) > num(0.6)))) {
        put(scene, "note", add(add("C\u00e1c ph\u1ea7n tr\u0103m trong \u0111\u1ec1 c\u1ed9ng l\u1ea1i \u0111\u01b0\u1ee3c ", _vn(iter(values).reduce((s, v) => s + num(v), 0))), "%, kh\u00f4ng ph\u1ea3i 100%. H\u00ecnh v\u1eabn v\u1ebd, nh\u01b0ng em ki\u1ec3m tra l\u1ea1i s\u1ed1 li\u1ec7u nh\u00e9."));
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
      for (const it356 of iter(_words(text)).slice()) {
        w = it356;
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
      for (const it380 of iter(slice(_wrap(at(chart, "title"), 48), null, 2)).slice()) {
        row = it380;
        y = add(y, 17.0);
        call(parts, "append", _t(200, y, 14, row, "middle", INK, " font-weight=\"bold\""));
      }
      if (((num(iter(at(chart, "names")).length) > num(1)) && (has(["bar", "line"], at(chart, "form"))))) {
        [x, y] = iter([24.0, add(y, 20.0)]);
        for (const it385 of iter(iter(at(chart, "names")).map((v, i) => [i, v])).slice()) {
          [i, name] = iter(it385);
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
        for (const it413 of iter(zip(centers, at(chart, "cats"))).slice()) {
          [x, c] = iter(it413);
          call(parts, "append", _t(add(x, 4), add(y, 13), 11, _short(c, 15), "end", INK, mod(" transform=\"rotate(-38 %s %s)\"", [_fmt(add(x, 4)), _fmt(add(y, 13))])));
        }
        return null;
      }
      for (const it416 of iter(zip(centers, rows)).slice()) {
        [x, r] = iter(it416);
        for (const it417 of iter(iter(r).map((v, i) => [i, v])).slice()) {
          [i, line] = iter(it417);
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
        call(parts, "append", _t(6, sub(top, 18), 11, add(add("(", _short(at(chart, "unit"), 38)), ")"), "start", SOFT));
      }
      for (const it436 of iter(ticks).slice()) {
        t = it436;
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
        for (const it454 of iter(iter(at(chart, "rows")).map((v, i) => [i, v])).slice()) {
          [s, row] = iter(it454);
          for (const it455 of iter(iter(row).map((v, i) => [i, v])).slice()) {
            [i, v] = iter(it455);
            [a, b] = iter((truthy(edges) ? [at(xs, i), at(xs, add(i, 1))] : [add(at(centers, i), mul(sub(s, div(count, 2.0)), wide)), add(at(centers, i), mul(sub(add(s, 1), div(count, 2.0)), wide))]));
            call(parts, "append", _box(add(a, 1), pick([at_(v), zero], null, -1, undefined), sub(sub(b, a), 2), Math.abs(num(sub(at_(v), zero))), at(COLORS, s)));
            if (truthy(shown)) {
              call(parts, "append", _t(div(add(a, b), 2.0), ((num(v) >= num(0)) ? sub(at_(v), 5) : add(at_(v), 13)), size, _vn(v)));
            }
          }
        }
      } else {
        for (const it461 of iter(iter(at(chart, "rows")).map((v, i) => [i, v])).slice()) {
          [s, row] = iter(it461);
          spots = comp(iter(row).map((v, i) => [i, v]), function ([i, v], out) { out.push([at(centers, i), at_(v)]); });
          call(parts, "append", mod("<polyline points=\"%s\" fill=\"none\" stroke=\"%s\" stroke-width=\"2\"/>", [call(" ", "join", comp(spots, function (p, out) { out.push(mod("%s,%s", [_fmt(at(p, 0)), _fmt(at(p, 1))])); })), at(COLORS, s)]));
          for (const it465 of iter(iter(spots).map((v, i) => [i, v])).slice()) {
            [i, p] = iter(it465);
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
        for (const it475 of iter(zip(xs, edges)).slice()) {
          [x, e] = iter(it475);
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
      let top, row, percent, total, long, lines, foot, r, cx, cy, a, i, v, b, body, m, inside, k, c, x, y;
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
      for (const it501 of iter(iter(row).map((v, i) => [i, v])).slice()) {
        [i, v] = iter(it501);
        b = add(a, div(mul(mul(2, math.pi), v), total));
        if ((num(v) > num(0))) {
          call(parts, "append", _sector(cx, cy, r, a, b, at(COLORS, i)));
          body = add(_vn(div(math.floor(add(div(mul(1000.0, v), total), 0.5)), 10.0)), "%");
          m = div(add(a, b), 2.0);
          inside = (num(div(v, total)) >= num(0.07));
          k = (truthy(inside) ? mul(r, 0.66) : add(r, 15.0));
          call(parts, "append", _t(add(cx, mul(k, math.cos(m))), add(add(cy, mul(k, math.sin(m))), 4), 12, body, "middle", (truthy(inside) ? ((i === 3) ? "#0b0b0b" : "#ffffff") : INK), (truthy(inside) ? " font-weight=\"bold\"" : "")));
        }
        a = b;
      }
      for (const it512 of iter(iter(at(chart, "cats")).map((v, i) => [i, v])).slice()) {
        [i, c] = iter(it512);
        x = (truthy(long) ? 60.0 : ((mod(i, 2) === 0) ? 40.0 : 220.0));
        y = add(add(foot, 16.0), mul(18.0, (truthy(long) ? i : Math.floor(div(i, 2)))));
        call(parts, "append", _box(x, sub(y, 10), 11, 11, at(COLORS, i)));
        call(parts, "append", _t(add(x, 17), y, 12, add(_short(c, (truthy(long) ? 38 : 14)), (truthy(percent) ? "" : add(": ", _vn(at(row, i))))), "start"));
      }
      return null;
    }
    function _icons(chart, parts) {
      let top, row, each, n, step_, left, most, gap, r, i, v, y, full, k, rest;
      top = add(_head(chart, parts), 14.0);
      [row, each] = iter([at(at(chart, "rows"), 0), at(chart, "each")]);
      n = iter(row).length;
      step_ = pick([40.0, div(sub(362.0, top), n)], null, -1, undefined);
      left = pick([150.0, add(24.0, mul(6.6, pick(comp(at(chart, "cats"), function (c, out) { out.push(iter(_short(c, 18)).length); }), null, 1, undefined)))], null, -1, undefined);
      most = math.ceil(sub(div(pick(row, null, 1, undefined), each), 1e-09));
      gap = pick([26.0, div(sub(sub(388.0, left), 10.0), most)], null, -1, undefined);
      r = mul(pick([gap, step_], null, -1, undefined), 0.4);
      for (const it528 of iter(iter(row).map((v, i) => [i, v])).slice()) {
        [i, v] = iter(it528);
        y = add(top, mul(step_, add(i, 0.5)));
        call(parts, "append", _line(12, add(top, mul(step_, i)), 388, add(top, mul(step_, i)), GRID, 1.0));
        call(parts, "append", _t(16, add(y, 4), 12, _short(at(at(chart, "cats"), i), 18), "start"));
        full = Math.trunc(pyfloat(math.floor(add(div(v, each), 1e-09))));
        for (const it533 of iter(range(full)).slice()) {
          k = it533;
          call(parts, "append", _sector(add(add(left, 10), mul(gap, add(k, 0.5))), y, r, 0.0, mul(2, math.pi), at(COLORS, 0)));
        }
        rest = sub(div(v, each), full);
        if ((num(rest) > num(1e-06))) {
          call(parts, "append", _sector(add(add(left, 10), mul(gap, add(full, 0.5))), y, r, div(math.pi, 2), add(div(math.pi, 2), mul(mul(2, math.pi), rest)), at(COLORS, 0)));
        }
      }
      call(parts, "append", _line(12, add(top, mul(step_, n)), 388, add(top, mul(step_, n)), GRID, 1.0));
      call(parts, "append", _line(left, top, left, add(top, mul(step_, n)), GRID, 1.0));
      y = add(add(top, mul(step_, n)), 20.0);
      call(parts, "append", _sector(24, sub(y, 4), r, 0.0, mul(2, math.pi), at(COLORS, 0)));
      call(parts, "append", _t(add(add(24, r), 6), y, 12, add(add("= ", _vn(each)), (truthy(at(chart, "unit")) ? add(" ", at(chart, "unit")) : "")), "start"));
      return null;
    }
    function svg(chart) {
      let figure_diagram, parts;
      if ((at(chart, "form") === "table")) {
        return _table_svg(chart);
      }
      if ((at(chart, "form") === "diagram")) {
        figure_diagram = D;
        return call(figure_diagram, "svg", chart);
      }
      parts = ["<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 400 400\" width=\"400\" height=\"400\" role=\"img\">", "<rect width=\"400\" height=\"400\" fill=\"#ffffff\"/>"];
      if ((at(chart, "form") === "pie")) {
        _pie(chart, parts);
      } else {
        if ((at(chart, "form") === "icon")) {
          _icons(chart, parts);
        } else {
          _plot(chart, parts);
        }
      }
      return add(call("", "join", parts), "</svg>");
    }
    function wants_table(text) {
      let t;
      t = call(str(or(text, () => "")), "lower");
      return (truthy(re.search("b\u1ea3ng\\s+(?:bi\u1ebfn\\s*thi\u00ean|x\u00e9t\\s*d\u1ea5u)", t)) && !truthy(re.search("v\u1ebd[^.;]{0,30}\u0111\u1ed3\\s*th\u1ecb|\u0111\u1ed3\\s*th\u1ecb[^.;]{0,20}v\u00e0\\s+b\u1ea3ng", t)));
    }
    function _nice(v) {
      let sign, a, root, w, q, p, top;
      if ((num(Math.abs(num(v))) < num(1e-07))) {
        return "0";
      }
      [sign, a] = iter([((num(v) < num(0)) ? "-" : ""), Math.abs(num(v))]);
      for (const it575 of iter([1, 2, 3, 5, 6, 7, 10, 11, 13, 14, 15]).slice()) {
        root = it575;
        w = div(a, math.sqrt(root));
        for (const it577 of iter(range(1, ((root === 1) ? 28 : 10))).slice()) {
          q = it577;
          p = math.floor(add(mul(w, q), 0.5));
          if (((num(p) > num(0)) && (num(Math.abs(num(sub(mul(w, q), p)))) < num(mul(2e-05, q))))) {
            top = ((root === 1) ? str(Math.trunc(pyfloat(p))) : add(add(((p === 1) ? "" : str(Math.trunc(pyfloat(p)))), "\u221a"), str(root)));
            return add(add(sign, top), ((num(q) > num(1)) ? add("/", str(q)) : ""));
          }
        }
      }
      return add("\u2248 ", call(mod("%.2f", v), "replace", ".", ","));
    }
    function table(text) {
      let figure_more, funcs, verts, conics, _region, _points, _low, skipped, f, poles, stops, r, ends, signs, i, lo, hi, v, first, last, cols, x, kind, a, b, y, chart;
      figure_more = M;
      [funcs, verts, conics, _region, _points, _low, skipped] = iter(call(figure_more, "_read_graph", text));
      if (truthy(or((iter(funcs).length !== 1), () => or(conics, () => skipped)))) {
        return null;
      }
      f = at(funcs, 0);
      if (truthy(call(figure_more, "uses", f, ["sin", "cos", "tan", "cot", "abs", "sqrt", "cbrt", "ln", "log"]))) {
        return null;
      }
      function d(x) {
        let a, b;
        [a, b] = iter([call(figure_more, "value", f, add(x, 0.0001)), call(figure_more, "value", f, sub(x, 0.0001))]);
        return (((a === null) || (b === null)) ? null : div(sub(a, b), 0.0002));
      }
      poles = call(figure_more, "_poles", f, (-40.0), 40.0);
      stops = comp(poles, function (p, out) { out.push([p, "pole"]); });
      for (const it600 of iter(call(figure_more, "_roots", d, (-40.0), 40.0, 4000)).slice()) {
        r = it600;
        if (iter(comp(poles, function (p, out) { out.push((num(Math.abs(num(sub(r, p)))) > num(0.01))); })).every(truthy)) {
          call(stops, "append", [call(figure_more, "_snap", r), "zero"]);
        }
      }
      (stops).sort((a, b) => cmp((function (s) { return at(s, 0); })(a), (function (s) { return at(s, 0); })(b)));
      if ((num(iter(stops).length) > num(5))) {
        return null;
      }
      ends = add(add([(-100000.0)], comp(stops, function (s, out) { out.push(at(s, 0)); })), [100000.0]);
      signs = [];
      for (const it608 of iter(range(sub(iter(ends).length, 1))).slice()) {
        i = it608;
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
        let a, b;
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
      cols = [new Map([["x", "-\u221e"], ["kind", "end"], ["left", ""], ["right", first]])];
      for (const it632 of iter(stops).slice()) {
        [x, kind] = iter(it632);
        if ((kind === "pole")) {
          [a, b] = iter([call(figure_more, "value", f, sub(x, 1e-05)), call(figure_more, "value", f, add(x, 1e-05))]);
          if (((a === null) || (b === null))) {
            return null;
          }
          call(cols, "append", new Map([["x", _nice(x)], ["kind", "pole"], ["left", ((num(a) > num(0)) ? "+\u221e" : "-\u221e")], ["right", ((num(b) > num(0)) ? "+\u221e" : "-\u221e")]]));
        } else {
          y = call(figure_more, "value", f, x);
          call(cols, "append", new Map([["x", _nice(x)], ["kind", "zero"], ["left", _nice(call(figure_more, "_snap", y))], ["right", ""]]));
        }
      }
      call(cols, "append", new Map([["x", "+\u221e"], ["kind", "end"], ["left", last], ["right", ""]]));
      chart = new Map([["form", "table"], ["title", ""], ["unit", ""], ["cats", []], ["names", []], ["rows", []], ["edges", []], ["each", 0], ["cols", cols], ["signs", signs]]);
      return new Map([["points", new Map([])], ["segments", []], ["polygons", []], ["circles", []], ["right_angles", []], ["labels", []], ["arcs", []], ["curves", []], ["axes", null], ["parallel", []], ["equal", []], ["exact", true], ["solid", true], ["chart", chart]]);
    }
    function _table_svg(chart) {
      let cols, signs, gap, w, x0, ys, out_, y, x, name, at_, high, low, i, c, s, a, b, p, q, size, u;
      [cols, signs] = iter([at(chart, "cols"), at(chart, "signs")]);
      gap = pick([76.0, pick([130.0, div(420.0, sub(iter(cols).length, 1))], null, -1, undefined)], null, 1, undefined);
      w = add(add(62.0, mul(gap, sub(iter(cols).length, 1))), 56.0);
      [x0, ys] = iter([46.0, [8.0, 42.0, 76.0, 192.0]]);
      out_ = [mod("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 %s 200\" width=\"%s\" height=\"200\" role=\"img\">", [_fmt(w), _fmt(w)]), mod("<rect width=\"%s\" height=\"200\" fill=\"#ffffff\"/>", _fmt(w))];
      for (const it654 of iter(ys).slice()) {
        y = it654;
        call(out_, "append", _line(8, y, sub(w, 8), y, INK, 1.2));
      }
      for (const it656 of iter([8.0, x0, sub(w, 8.0)]).slice()) {
        x = it656;
        call(out_, "append", _line(x, at(ys, 0), x, at(ys, 3), INK, 1.2));
      }
      for (const it658 of iter([[30.0, "x"], [64.0, "y'"], [139.0, "y"]]).slice()) {
        [y, name] = iter(it658);
        call(out_, "append", _t(27, y, 15, name));
      }
      at_ = comp(range(iter(cols).length), function (i, out) { out.push(add(add(x0, 28.0), mul(gap, i))); });
      [high, low] = iter([96.0, 182.0]);
      for (const it662 of iter(iter(cols).map((v, i) => [i, v])).slice()) {
        [i, c] = iter(it662);
        x = at(at_, i);
        call(out_, "append", _t(x, 30, 14, at(c, "x")));
        if ((at(c, "kind") === "zero")) {
          call(out_, "append", _t(x, 64, 14, "0"));
          call(out_, "append", _t(x, ((num(at(signs, sub(i, 1))) > num(0)) ? high : low), 14, at(c, "left")));
        } else {
          if ((at(c, "kind") === "pole")) {
            call(out_, "append", _line(sub(x, 2), at(ys, 1), sub(x, 2), at(ys, 3), INK, 1.2));
            call(out_, "append", _line(add(x, 2), at(ys, 1), add(x, 2), at(ys, 3), INK, 1.2));
            call(out_, "append", _t(sub(x, 7), ((num(at(signs, sub(i, 1))) > num(0)) ? high : low), 14, at(c, "left"), "end"));
            call(out_, "append", _t(add(x, 7), ((num(at(signs, i)) > num(0)) ? low : high), 14, at(c, "right"), "start"));
          } else {
            if ((i === 0)) {
              call(out_, "append", _t(x, ((num(at(signs, 0)) > num(0)) ? low : high), 14, at(c, "right")));
            } else {
              call(out_, "append", _t(x, ((num(at(signs, sub(i, 1))) > num(0)) ? high : low), 14, at(c, "left")));
            }
          }
        }
      }
      for (const it677 of iter(iter(signs).map((v, i) => [i, v])).slice()) {
        [i, s] = iter(it677);
        call(out_, "append", _t(div(add(at(at_, i), at(at_, add(i, 1))), 2.0), 64, 15, ((num(s) > num(0)) ? "+" : "\u2212")));
        a = add(at(at_, i), ((at(at(cols, i), "kind") === "pole") ? 34.0 : add(6.0, mul(3.6, iter(or(at(at(cols, i), "right"), () => at(at(cols, i), "left"))).length))));
        b = sub(at(at_, add(i, 1)), ((at(at(cols, add(i, 1)), "kind") === "pole") ? 34.0 : add(6.0, mul(3.6, iter(at(at(cols, add(i, 1)), "left")).length))));
        [p, q] = iter([[a, ((num(s) > num(0)) ? sub(low, 12.0) : add(high, 6.0))], [b, ((num(s) > num(0)) ? add(high, 4.0) : sub(low, 14.0))]]);
        size = math.sqrt(add(Math.pow(num(sub(at(q, 0), at(p, 0))), num(2)), Math.pow(num(sub(at(q, 1), at(p, 1))), num(2))));
        u = [div(sub(at(q, 0), at(p, 0)), size), div(sub(at(q, 1), at(p, 1)), size)];
        call(out_, "append", _line(at(p, 0), at(p, 1), at(q, 0), at(q, 1), INK, 1.3));
        call(out_, "append", mod("<polygon points=\"%s,%s %s,%s %s,%s\" fill=\"%s\"/>", [_fmt(at(q, 0)), _fmt(at(q, 1)), _fmt(sub(sub(at(q, 0), mul(9, at(u, 0))), mul(3.5, at(u, 1)))), _fmt(add(sub(at(q, 1), mul(9, at(u, 1))), mul(3.5, at(u, 0)))), _fmt(add(sub(at(q, 0), mul(9, at(u, 0))), mul(3.5, at(u, 1)))), _fmt(sub(sub(at(q, 1), mul(9, at(u, 1))), mul(3.5, at(u, 0)))), INK]));
      }
      return add(call("", "join", out_), "</svg>");
    }
    exports.INK = INK;
    exports.SOFT = SOFT;
    exports.GRID = GRID;
    exports.COLORS = COLORS;
    exports._VAL = _VAL;
    exports._LEFT = _LEFT;
    exports._MID = _MID;
    exports._RIGHT = _RIGHT;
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
    exports._icons = _icons;
    exports.svg = svg;
    exports.wants_table = wants_table;
    exports._nice = _nice;
    exports.table = table;
    exports._table_svg = _table_svg;
  })(C);

  /* ================ services/figure_diagram.py ================ */
  (function (exports) {
    let INK, SOFT, BLUE, ORANGE, _N, _W, _COUNT;
    INK = "#1f2a44";
    SOFT = "#5b6780";
    BLUE = "#257de0";
    ORANGE = "#f47230";
    _N = "\\d+(?:[.,]\\d+)?";
    _W = "[^\\d,.;:()?!]";
    _COUNT = new Map([["\u0111\u00f4i", 2], ["hai", 2], ["ba", 3], ["b\u1ed1n", 4], ["n\u0103m", 5], ["s\u00e1u", 6]]);
    function kind(text) {
      let figure_chart, t;
      figure_chart = C;
      t = call(str(or(text, () => "")), "lower");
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
      return "";
    }
    function build(text) {
      let figure_chart, k;
      figure_chart = C;
      k = kind(text);
      if ((k === "table")) {
        return call(figure_chart, "table", text);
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
      let figure_rules, k;
      figure_rules = R;
      k = kind(text);
      if ((k === "table")) {
        return "Ch\u01b0a l\u1eadp \u0111\u01b0\u1ee3c b\u1ea3ng bi\u1ebfn thi\u00ean cho h\u00e0m s\u1ed1 n\u00e0y. Em ghi m\u1ed9t h\u00e0m s\u1ed1 c\u00f3 s\u1ed1 c\u1ee5 th\u1ec3, \u0111a th\u1ee9c ho\u1eb7c ph\u00e2n th\u1ee9c, v\u00ed d\u1ee5: B\u1ea3ng bi\u1ebfn thi\u00ean y = x^3 - 3x + 1.";
      }
      if ((k === "bars")) {
        return "Em ghi r\u00f5 s\u1ed1 li\u1ec7u cho s\u01a1 \u0111\u1ed3 \u0111o\u1ea1n th\u1eb3ng, v\u00ed d\u1ee5: S\u01a1 \u0111\u1ed3 \u0111o\u1ea1n th\u1eb3ng: s\u1ed1 l\u1edbn g\u1ea5p 3 l\u1ea7n s\u1ed1 b\u00e9, t\u1ed5ng l\u00e0 48.";
      }
      if ((k === "venn")) {
        return "Ch\u01b0a \u0111\u1ecdc \u0111\u01b0\u1ee3c s\u1ed1 li\u1ec7u, ho\u1eb7c s\u1ed1 li\u1ec7u m\u00e2u thu\u1eabn. Em ghi v\u00ed d\u1ee5: S\u01a1 \u0111\u1ed3 Ven l\u1edbp 40 b\u1ea1n: 25 b\u1ea1n th\u00edch To\u00e1n, 20 b\u1ea1n th\u00edch V\u0103n, 10 b\u1ea1n th\u00edch c\u1ea3 hai.";
      }
      if ((k === "tree")) {
        return "Em ghi r\u00f5 cho s\u01a1 \u0111\u1ed3 c\u00e2y, v\u00ed d\u1ee5: S\u01a1 \u0111\u1ed3 c\u00e2y gieo \u0111\u1ed3ng xu 3 l\u1ea7n; S\u01a1 \u0111\u1ed3 c\u00e2y ch\u1ecdn 3 \u00e1o v\u00e0 2 qu\u1ea7n; S\u01a1 \u0111\u1ed3 c\u00e2y ph\u00e2n t\u00edch 60 ra th\u1eeba s\u1ed1 nguy\u00ean t\u1ed1.";
      }
      return call(figure_rules, "impossible", text);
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
      for (const it89 of iter(at(chart, "items")).slice()) {
        it = it89;
        if ((at(it, 0) === "line")) {
          call(out_, "append", mod("<line x1=\"%s\" y1=\"%s\" x2=\"%s\" y2=\"%s\" stroke=\"%s\" stroke-width=\"%s\" stroke-linecap=\"round\"%s/>", [fmt(at(it, 1)), fmt(at(it, 2)), fmt(at(it, 3)), fmt(at(it, 4)), at(it, 5), fmt(at(it, 6)), (truthy(at(it, 7)) ? " stroke-dasharray=\"5 4\"" : "")]));
        } else {
          if ((at(it, 0) === "text")) {
            call(out_, "append", mod("<text x=\"%s\" y=\"%s\" font-size=\"%s\" text-anchor=\"%s\" fill=\"%s\" font-family=\"Arial, sans-serif\">%s</text>", [fmt(at(it, 1)), fmt(at(it, 2)), fmt(at(it, 3)), at(it, 5), at(it, 6), esc(at(it, 4))]));
          } else {
            call(out_, "append", mod("<circle cx=\"%s\" cy=\"%s\" r=\"%s\" fill=\"%s\" fill-opacity=\"%s\" stroke=\"%s\" stroke-width=\"2\"/>", [fmt(at(it, 1)), fmt(at(it, 2)), fmt(at(it, 3)), at(it, 4), fmt(at(it, 5)), at(it, 6)]));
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
      let figure_chart, t, total, diff, big, small, a, b, gap, times, part, ratio, more, word, items, direct, low, is_big, k, width, u, lo, hi, x;
      figure_chart = C;
      t = re.sub("^.*?s\u01a1\\s*\u0111\u1ed3\\s*(?:\u0111o\u1ea1n\\s*th\u1eb3ng)?\\s*(?:cho\\s+b\u00e0i\\s+to\u00e1n|b\u00e0i\\s+to\u00e1n|bi\u1ec3u\\s+di\u1ec5n)?\\s*[:,]?\\s*", "", call(figure_chart, "_clean", text), "i");
      total = re.search(add(add(add("(?:t\u1ed5ng|c\u1ea3 hai|t\u1ea5t c\u1ea3|n\u1eeda chu vi|hai\\s+\\S+\\s+c\u00f3)", "[^\\d.;?]{0,45}?("), _N), ")(?!\\s*[/:]\\s*\\d)"), t, "i");
      diff = re.search(add(add("hi\u1ec7u[^\\d.;?]{0,45}?(", _N), ")(?!\\s*[/:]\\s*\\d)"), t, "i");
      [big, small, a, b, gap] = iter(["S\u1ed1 l\u1edbn", "S\u1ed1 b\u00e9", 0.0, 0.0, 0.0]);
      times = re.search(add(add(add(add("(", _W), "{1,40}?)\\s+(?:g\u1ea5p|b\u1eb1ng)\\s+(\\d+|\u0111\u00f4i|hai|ba|b\u1ed1n|n\u0103m|s\u00e1u)\\s*(?:l\u1ea7n\\s+)?(?!/)("), _W), "{2,40})"), t, "i");
      part = re.search(add(add(add(add("(", _W), "{1,40}?)\\s+b\u1eb1ng\\s+(\\d+)\\s*/\\s*(\\d+)\\s+("), _W), "{2,40})"), t, "i");
      ratio = re.search("t[\u1ec9\u1ef7]\\s*s\u1ed1[^\\d]{0,60}(\\d+)\\s*[/:]\\s*(\\d+)", t, "i");
      more = re.search(add(add(add(add(add(add("(", _W), "{1,40}?)\\s+(?:nhi\u1ec1u\\s+h\u01a1n|l\u1edbn\\s+h\u01a1n|d\u00e0i\\s+h\u01a1n|n\u1eb7ng\\s+h\u01a1n|cao\\s+h\u01a1n|h\u01a1n)\\s+("), _W), "{2,30}?)\\s+(?:l\u00e0\\s+)?("), _N), ")"), t, "i");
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
      if (truthy(and(a, () => and(b, () => ((num(a) > num(12)) || (num(b) > num(12)) || (!eq(a, math.floor(a)))))))) {
        return null;
      }
      if (truthy(more)) {
        gap = _num(call(more, "group", 3));
        if (!truthy(a)) {
          [big, small] = iter([_who(call(more, "group", 1), big), _who(call(more, "group", 2), small)]);
        }
      } else {
        if (truthy(diff)) {
          gap = _num(call(diff, "group", 1));
        }
      }
      items = [];
      if (!truthy(a)) {
        direct = re.findall(add(add(add(add("(", _W), "{2,30}?)\\s+(?:c\u00f3\\s+|l\u00e0\\s+|\u0111\u01b0\u1ee3c\\s+|:\\s*)("), _N), ")"), t);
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
      for (const it190 of iter(range(add(parts, 1))).slice()) {
        i = it190;
        x = add(130, div(mul(size, i), parts));
        call(out_, "append", _line(x, sub(y, 3), x, add(y, 11), INK, 1.6, false));
      }
      return out_;
    }
    function _dim(x1, x2, y) {
      return [_line(x1, y, x2, y, SOFT, 1.2, false), _line(x1, sub(y, 4), x1, add(y, 4), SOFT, 1.2, false), _line(x2, sub(y, 4), x2, add(y, 4), SOFT, 1.2, false)];
    }
    function _venn(text) {
      let figure_chart, t, sets, got, left, right, both, likes, na, nb, none, whole, al, bl, n, k, rest, note;
      figure_chart = C;
      t = call(call(call(figure_chart, "_clean", text), "replace", "\\{", "{"), "replace", "\\}", "}");
      sets = re.findall("([A-Z])\\s*=\\s*\\{([^{}]+)\\}", t);
      if (((iter(sets).length === 2) && !truthy(re.search("\\.\\.\\.|\u2026|\\|", add(at(at(sets, 0), 1), at(at(sets, 1), 1)))))) {
        got = comp(sets, function (s, out) { out.push(comp(call(call(at(s, 1), "replace", ",", ";"), "split", ";"), function (x, out) { if (!truthy(call(x, "strip"))) return; out.push(call(x, "strip")); })); });
        [left, right] = iter([comp(at(got, 0), function (x, out) { if (!(!has(at(got, 1), x))) return; out.push(x); }), comp(at(got, 1), function (x, out) { if (!(!has(at(got, 0), x))) return; out.push(x); })]);
        both = comp(at(got, 0), function (x, out) { if (!(has(at(got, 1), x))) return; out.push(x); });
        if ((num(pick([iter(left).length, iter(right).length, iter(both).length], null, 1, undefined)) > num(10))) {
          return null;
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
    function _two_rings(la, lb, left, both, right, note) {
      let items, x, rows, i;
      items = [["circle", 165.0, 140.0, 95.0, BLUE, 0.16, BLUE], ["circle", 275.0, 140.0, 95.0, ORANGE, 0.16, ORANGE], _text(130, 30, 15, la), _text(310, 30, 15, lb)];
      for (const it240 of iter([[120.0, left], [220.0, both], [320.0, right]]).slice()) {
        [x, rows] = iter(it240);
        for (const it241 of iter(range(iter(rows).length)).slice()) {
          i = it241;
          call(items, "append", _text(x, add(145, mul(20, sub(i, div(sub(iter(rows).length, 1), 2.0)))), 16, at(rows, i)));
        }
      }
      if (truthy(note)) {
        call(items, "append", _text(220, 260, 14, note));
      }
      return _scene(440.0, (truthy(note) ? 270.0 : 246.0), items);
    }
    function _tree(text) {
      let figure_chart, t, m, levels, n, word, k, c, noun, name, leaves, lv, step_, high, items, rows, d, size, nxt, i, parent, x, y;
      figure_chart = C;
      t = call(figure_chart, "_clean", text);
      m = re.search("(?:ph\u00e2n t\u00edch|s\u1ed1)\\s+(?:s\u1ed1\\s+)?(\\d{1,5})\\b.*(?:th\u1eeba s\u1ed1|nguy\u00ean t\u1ed1)", t, "i");
      if (truthy(m)) {
        return _factor_tree(Math.trunc(pyfloat(call(m, "group", 1))));
      }
      levels = [];
      if (truthy(re.search("\u0111\u1ed3ng xu", t, "i"))) {
        n = re.search("(\\d|hai|ba|b\u1ed1n)\\s+(?:l\u1ea7n|\u0111\u1ed3ng)", t, "i");
        word = (truthy(n) ? call(call(n, "group", 1), "lower") : "1");
        k = ((has(_COUNT, word)) ? at(_COUNT, word) : Math.trunc(pyfloat(word)));
        if (!((num(1) <= num(k) && num(k) <= num(4)))) {
          return null;
        }
        levels = comp(range(k), function (_i, out) { out.push(["S", "N"]); });
      } else {
        for (const it265 of iter(re.findall(add(add("(\\d+)\\s+(?:c\u00e1i\\s+|chi\u1ebfc\\s+|lo\u1ea1i\\s+|m\u00f3n\\s+|con\\s+\u0111\u01b0\u1eddng\\s+)?(", _W), "{2,18}?)(?=\\s+(?:v\u00e0|kh\u00e1c|\u0111\u1ec3|v\u1edbi|t\u1eeb)\\b|[,.;:?!]|$)"), t)).slice()) {
          [c, noun] = iter(it265);
          name = call(noun, "strip");
          call(levels, "append", comp(range(Math.trunc(pyfloat(c))), function (i, out) { out.push(mod("%s %d", [name, add(i, 1)])); }));
        }
      }
      leaves = 1;
      for (const it269 of iter(levels).slice()) {
        lv = it269;
        leaves = mul(leaves, iter(lv).length);
      }
      if ((!truthy(levels) || (num(leaves) < num(2)) || (num(leaves) > num(24)) || (num(pick(comp(levels, function (lv, out) { out.push(iter(lv).length); }), null, -1, undefined)) < num(1)) || (num(iter(levels).length) > num(4)))) {
        return null;
      }
      [step_, high] = iter([div(420.0, iter(levels).length), pick([26.0, pick([40.0, div(200.0, leaves)], null, -1, undefined)], null, 1, undefined)]);
      [items, rows] = iter([[], [[20.0, add(div(mul(high, leaves), 2.0), 10)]]]);
      for (const it275 of iter(range(iter(levels).length)).slice()) {
        d = it275;
        [size, nxt] = iter([1, []]);
        for (const it277 of iter(slice(levels, add(d, 1), null)).slice()) {
          lv = it277;
          size = mul(size, iter(lv).length);
        }
        for (const it279 of iter(range(mul(iter(rows).length, iter(at(levels, d)).length))).slice()) {
          i = it279;
          parent = at(rows, Math.trunc(pyfloat(math.floor(div(i, iter(at(levels, d)).length)))));
          [x, y] = iter([add(20.0, mul(step_, add(d, 1))), add(10, mul(mul(high, size), add(i, 0.5)))]);
          call(items, "append", _line(at(parent, 0), at(parent, 1), sub(x, 36), y, SOFT, 1.3, false));
          call(items, "append", _text(sub(x, 32), add(y, 5), 14, at(at(levels, d), mod(i, iter(at(levels, d)).length)), "start"));
          call(nxt, "append", [((num(d) < num(sub(iter(levels).length, 1))) ? add(x, 28) : x), y]);
        }
        rows = nxt;
      }
      return _scene(add(add(20.0, mul(step_, iter(levels).length)), 60), add(mul(high, leaves), 20), items);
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
      let m, mins, v;
      m = re.search("(\\d{1,2})\\s*(?:gi\u1edd|h|:)\\s*(?:(k\u00e9m)\\s*)?(\\d{1,2}|r\u01b0\u1ee1i)?", low);
      if ((!truthy(m) || (num(Math.trunc(pyfloat(call(m, "group", 1)))) > num(24)))) {
        return null;
      }
      mins = call(m, "group", 3);
      v = (!truthy(mins) ? 0 : ((mins === "r\u01b0\u1ee1i") ? 30 : Math.trunc(pyfloat(mins))));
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
      for (const it330 of iter(range(60)).slice()) {
        i = it330;
        a = math.radians(mul(6.0, i));
        k = ((mod(i, 5) === 0) ? 12.0 : 6.0);
        call(items, "append", _line(add(c, mul(sub(r, k), math.sin(a))), sub(c, mul(sub(r, k), math.cos(a))), add(c, mul(sub(r, 1), math.sin(a))), sub(c, mul(sub(r, 1), math.cos(a))), INK, ((mod(i, 5) === 0) ? 2 : 1), false));
      }
      for (const it334 of iter(range(1, 13)).slice()) {
        i = it334;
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
    exports._two_rings = _two_rings;
    exports._tree = _tree;
    exports._factor_tree = _factor_tree;
    exports._time = _time;
    exports._clock = _clock;
  })(D);

  /* ================ services/answer_check.py ================ */
  (function (exports) {
    let PREFIX, _CHAIN, _MAX_NOTES;
    PREFIX = "M\u00e1y t\u00ednh ki\u1ec3m l\u1ea1i:";
    _CHAIN = re.compile("[\\d\\s.,+\\-*/^()=]*=[\\d\\s.,+\\-*/^()=]*");
    _MAX_NOTES = 3;
    function _flat(text) {
      let t, _, a, b;
      t = call(call(call(re.sub("^\\s*[-\\u2022]\\s+(?=\\d)", "", call(str(or(text, () => "")), "replace", "$", " ")), "replace", "\\,", " "), "replace", "~", " "), "replace", "\u00a0", " ");
      t = re.sub("^\\s*(?:[-\\u2022]\\s+)?\\**\\s*(?:(?:C\\u00e2u|B\\u00e0i|B\\u01b0\\u1edbc|\\u00dd)\\s*\\d+\\s*[:.)]|\\d{1,2}\\s*[.)](?=\\s)|[a-h]\\))", " ", t);
      t = re.sub("\\\\(?:left|right|displaystyle)(?![a-zA-Z])", " ", t);
      t = re.sub("\\\\(?:text|mathrm)\\s*\\{([^{}]*)\\}", " \\1 ", t);
      t = re.sub("\\d\\s*\\\\[dt]?frac", " ? \\\\frac", t);
      for (const it26 of iter(range(4)).slice()) {
        _ = it26;
        t = re.sub("\\\\[dt]?frac\\s*\\{([^{}]*)\\}\\s*\\{([^{}]*)\\}", "((\\1)/(\\2))", t);
        t = re.sub("\\^\\s*\\{([^{}]*)\\}", "^(\\1)", t);
      }
      t = call(call(call(t, "replace", "\\times", "*"), "replace", "\\cdot", "*"), "replace", "\\div", "/");
      for (const it30 of iter([["\u00d7", "*"], ["\u00b7", "*"], ["\u22c5", "*"], ["\u00f7", "/"], [":", "/"], ["\u2212", "-"], ["\u2013", "-"], ["\u00b2", "^2"], ["\u00b3", "^3"]]).slice()) {
        [a, b] = iter(it30);
        t = call(t, "replace", a, b);
      }
      t = re.sub("\\\\[a-zA-Z]+|[{}\\\\]", " ? ", t);
      for (const it34 of iter(range(3)).slice()) {
        _ = it34;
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
      slack = pick([_slack(a), _slack(b)], null, 1, undefined);
      for (const it81 of iter(left).slice()) {
        x = it81;
        for (const it82 of iter(right).slice()) {
          y = it82;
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
      let out_, line, t, m, before, after, sides, unit, a, b, one, two, text;
      out_ = [];
      for (const it111 of iter(call(str(or(answer, () => "")), "split", "\n")).slice()) {
        line = it111;
        t = _flat(line);
        for (const it113 of iter(call(_CHAIN, "finditer", t)).slice()) {
          m = it113;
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
          if (truthy(and(after, () => and(!truthy(unit), () => and(re.match("^[A-Za-z?\\u221a\\u03c0%\\u00b0]", after), () => !truthy(re.search("\\s$", call(m, "group", 0)))))))) {
            put(sides, (-1), "");
          }
          if (truthy(re.match("^\\s*(?:[xyzab?\\u221a\\u03c0%]|\\u00b0)(?![a-z\\u00c0-\\u1ef9])", after))) {
            put(sides, (-1), "");
          }
          for (const it135 of iter(zip(sides, slice(sides, 1, null))).slice()) {
            [a, b] = iter(it135);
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
    function _roots_said(answer) {
      let figure_more, lines, line, t, vals, toks, at_, i, stop, node, v;
      figure_more = M;
      lines = comp(call(str(or(answer, () => "")), "split", "\n"), function (x, out) { if (!truthy(re.search("x[^a-z]{0,8}=", x))) return; out.push(x); });
      for (const it156 of iter(iter(slice(lines, pick([0, sub(iter(lines).length, 3)], null, 1, undefined), null)).slice().reverse()).slice()) {
        line = it156;
        t = re.sub("x\\s*_\\s*\\{?\\s*\\d\\s*\\}?|x[\\u2081\\u2082\\u2083]", "x", line);
        vals = [];
        for (const it159 of iter(call(figure_more, "runs", t)).slice()) {
          toks = it159;
          at_ = comp(iter(toks).map((v, i) => [i, v]), function ([i, k], out) { if (!(k === "=")) return; out.push(i); });
          for (const it161 of iter(at_).slice()) {
            i = it161;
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
          return [vals, _slack(line)];
        }
      }
      return [[], 0.0];
    }
    function equation(question, answer) {
      let figure_more, q, found, toks, at_, left, right, values, slack, bad, v, a, b, ends, move;
      figure_more = M;
      q = str(or(question, () => ""));
      if (truthy(or(!truthy(re.search("gi\\u1ea3i|t\\u00ecm\\s+\\$?\\s*x|nghi\\u1ec7m|ph\\u01b0\\u01a1ng tr\\u00ecnh", q, "i")), () => re.search("h\\u1ec7 ph\\u01b0\\u01a1ng|b\\u1ea5t ph\\u01b0\\u01a1ng|tham s\\u1ed1|h\\u00e0m s\\u1ed1", q, "i")))) {
        return [];
      }
      found = [];
      for (const it183 of iter(call(figure_more, "runs", q)).slice()) {
        toks = it183;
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
      [values, slack] = iter(_roots_said(answer));
      if (!truthy(values)) {
        return [];
      }
      bad = [];
      for (const it197 of iter(values).slice()) {
        v = it197;
        [a, b] = iter([call(figure_more, "value", left, v), call(figure_more, "value", right, v)]);
        if (((a === null) || (b === null))) {
          call(bad, "append", v);
          continue;
        }
        ends = add(comp([(-num(slack)), slack], function (d, out) { out.push(call(figure_more, "value", left, add(v, d))); }), comp([(-num(slack)), slack], function (d, out) { out.push(call(figure_more, "value", right, add(v, d))); }));
        move = iter(comp(iter(ends).map((v, i) => [i, v]), function ([i, e], out) { if (!(e !== null)) return; out.push(Math.abs(num(sub(e, ((num(i) < num(2)) ? a : b))))); })).reduce((s, v) => s + num(v), 0);
        if ((num(Math.abs(num(sub(a, b)))) <= num(add(mul(2, move), mul(1e-06, pick([1.0, Math.abs(num(a)), Math.abs(num(b))], null, 1, undefined)))))) {
          return [];
        }
        call(bad, "append", v);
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
    exports._slack = _slack;
    exports._same = _same;
    exports._pretty = _pretty;
    exports._number = _number;
    exports._short = _short;
    exports.arithmetic = arithmetic;
    exports._roots_said = _roots_said;
    exports.equation = equation;
    exports.check = check;
    exports.note = note;
  })(A);

  window.FigureRules = {
    build: function (text) { return toScene(R.build(String(text === null || text === undefined ? "" : text))); },
    internals: {fold: R._fold, foldKeepCase: R._fold_keep_case}
  };
  window.AnswerCheck = {
    note: function (question, answer) {
      try { return A.note(String(question || ""), String(answer || "")); } catch (e) { return ""; }
    }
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
  window.FigureMore = {
    graph: function (text) { return toScene(M.graph(String(text === null || text === undefined ? "" : text))); },
    wants: function (text) { return M.wants(String(text === null || text === undefined ? "" : text)); },
    unreadable: function (text) { return M.unreadable(String(text === null || text === undefined ? "" : text)); },
    unitX: M.unit_x, raysAt: M.rays_at, window: M.window, before: M.before, after: M.after, piTicks: M.pi_ticks
  };
})();
